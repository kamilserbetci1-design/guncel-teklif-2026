'use client';

import { useMemo, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { getCurrencySymbol, formatCurrency, normalizeCurrency } from '@/lib/helpers';
import { quoteFigures } from '@/lib/job-figures';
import { planRevision, type readOrderPrices } from '@/lib/order-revision';
import { latestJobProposal, useAppStore } from '@/lib/store';
import { ORDER_STATUS_LABELS, type Order, type Proposal } from '@/lib/types';

type Props = {
  order: Order;
  anchor: Proposal;
  source: Proposal;
  prices: ReturnType<typeof readOrderPrices>;
  onSaved: () => void;
};

export function OrderRevision({ order, anchor, source, prices, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [snapshot, setSnapshot] = useState<{ quote: Proposal; order: Order } | null>(null);
  const orders = useAppStore(s => s.orders);
  const updateOrder = useAppStore(s => s.updateOrder);

  async function showRevision() {
    setError('');
    setSaved(false);
    setSnapshot(null);
    setLoading(true);
    dialog.current?.showModal();
    try {
      const quote = await latestJobProposal(source, useAppStore.getState().proposals);
      if (normalizeCurrency(quote.currency) !== normalizeCurrency(anchor.currency)) {
        throw new Error('Revizyonun para birimi değişmiş. Önce tahsilat ve ödeme para birimini kontrol edin.');
      }
      setSnapshot({ quote, order });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Güncel teklif alınamadı.');
    } finally {
      setLoading(false);
    }
  }

  const preview = useMemo(() => {
    if (!snapshot) return null;
    const { quote } = snapshot;
    if (snapshot.order !== order) return { error: 'Sipariş değişti. Önizlemeyi yeniden açın.' };
    if (quote.id !== anchor.id && quote.project_terms?.job_ledger?.length &&
        JSON.stringify(quote.project_terms.job_ledger) !== JSON.stringify(anchor.project_terms?.job_ledger)) {
      return { error: 'Revizyonda ayrı mali hareketler var. Önce iki işin kayıtlarını kontrol edin.' };
    }
    if (quote.id !== anchor.id && orders.some(o => o.id !== order.id && o.brand_id === quote.brand_id &&
        (o.proposal_id === quote.id || (!o.proposal_id && o.proposal_no === quote.proposal_no) ||
          o.items.some(row => row.source_proposal_id === quote.id)))) {
      return { error: 'Bu revizyon başka bir siparişe bağlı. Mevcut siparişi kontrol edin.' };
    }
    try {
      const plan = planRevision({ ...order, items: prices.items }, quote, () => crypto.randomUUID());
      return { plan, quote, figures: quoteFigures(quote) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Teklif okunamadı.' };
    }
  }, [snapshot, orders, anchor, order, prices.items]);
  const plan = preview?.plan;
  const quote = preview?.quote;
  const symbol = getCurrencySymbol(prices.currency);
  const money = (value: number) => formatCurrency(value, symbol);
  const nextMoney = (value: number) => formatCurrency(value, getCurrencySymbol(plan?.currency || prices.currency));
  const canSave = plan && quote && (plan.added.length || plan.removed.length || plan.changed.length ||
    plan.items.some((row, index) => row.id !== prices.items[index]?.id) ||
    prices.corrected || prices.missingRate || source.id !== quote.id || prices.currency !== plan.currency ||
    Math.abs(order.total - plan.total) > 0.005);

  async function apply() {
    if (!plan || !quote || saving || !canSave) return;
    setSaving(true);
    setError('');
    try {
      const state = useAppStore.getState();
      const latest = await latestJobProposal(source, state.proposals);
      if (JSON.stringify(latest) !== JSON.stringify(quote)) {
        setSnapshot(null);
        throw new Error('Teklif değişti. Güncel önizlemeyi yeniden açın.');
      }
      await updateOrder(order.id, {
        items: plan.items, total: plan.total, currency: plan.currency, status: plan.status,
        proposal_id: anchor.id, proposal_no: anchor.proposal_no,
      }, order);
      const current = useAppStore.getState();
      const existing = current.proposals.find(p => p.id === quote.id);
      if (!existing) current.setProposals([quote, ...current.proposals]);
      else if (existing === state.proposals.find(p => p.id === quote.id) && existing !== quote) {
        current.setProposals(current.proposals.map(p => p.id === quote.id ? quote : p));
      }
      onSaved();
      dialog.current?.close();
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sipariş kaydedilemedi. Lütfen tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" disabled={loading || saving} onClick={() => void showRevision()} className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100">
        <RefreshCw size={15}/> İşi güncel teklifle revize et
      </button>
      {saved && <span role="status" className="text-xs font-medium text-teal-700">Sipariş güncellendi.</span>}
      <dialog ref={dialog} aria-labelledby={'rev-' + order.id} onClose={() => setSnapshot(null)}
        onCancel={event => { if (saving) event.preventDefault(); }}
        className="m-auto w-[min(94vw,680px)] overflow-hidden rounded-2xl bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/45">
        <div className="flex max-h-[85dvh] flex-col text-sm">
          <header className="flex items-start justify-between gap-2 border-b px-5 py-4">
            <div>
              <h3 id={'rev-' + order.id} className="text-lg font-bold">İşi güncel teklifle revize et</h3>
              <p className="mt-1 text-xs text-slate-600">{order.order_no} · {quote?.proposal_no || source.proposal_no} · {quote?.proposal_date}{quote?.status === 'draft' && ' · Taslak'}</p>
            </div>
            <button type="button" aria-label="Kapat" disabled={saving} onClick={() => dialog.current?.close()} className="rounded p-1 hover:bg-slate-100"><X size={18}/></button>
          </header>
          {loading && <p role="status" className="p-5">Güncel teklif alınıyor…</p>}
          {plan && quote && preview && (
            <div className="min-h-0 space-y-4 overflow-y-auto p-5">
              <div className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
                <div>Mevcut · {prices.items.length} kalem<strong className="block text-base">{prices.missingRate ? 'Kur eksik' : money(prices.total)}</strong></div>
                <div>Güncel · {plan.items.length} kalem<strong className="block text-base text-indigo-800">{nextMoney(plan.total)}</strong></div>
              </div>
              <p className="text-xs text-slate-600">Ürün tutarları satır iskontosu sonrası, KDV ve genel iskonto öncesidir.
                {preview.figures && <strong> Teklif toplamı {nextMoney(preview.figures.charge)}.</strong>}
              </p>
              <p className="font-semibold">{plan.added.length} eklenecek · {plan.removed.length} çıkarılacak · {plan.changed.length} değişecek</p>
              <ul className="divide-y rounded-lg border px-3 text-sm empty:hidden">
                {plan.added.map(row => <li key={row.id} className="py-2"><b className="text-teal-700">Ekle</b> · {row.name} · {row.quantity} adet · {nextMoney(row.total)}</li>)}
                {plan.removed.map(row => <li key={row.id} className="py-2"><b className="text-red-700">Çıkar</b> · {row.name} · {row.quantity} adet · {ORDER_STATUS_LABELS[row.status]} {row.missing_note}</li>)}
                {plan.changed.map(({ before, after }) => (
                  <li key={after.id} className="py-2">
                    <b className="text-indigo-700">Güncelle</b> · {before.name !== after.name && before.name + ' → '}{after.name}
                    <div className="text-xs leading-5 text-slate-600">
                      {before.quantity} → {after.quantity} adet · {prices.missingRate ? 'Kur eksik' : money(before.total)} → {nextMoney(after.total)}
                      {before.status !== after.status && ' · ' + ORDER_STATUS_LABELS[after.status]}
                      {after.missing_qty && before.missing_qty !== after.missing_qty ? ' · ' + after.missing_qty + ' adet eksik' : null}
                      {before.description !== after.description && ' · Açıklama değişti'}
                    </div>
                  </li>
                ))}
              </ul>
              {prices.corrected && <p>Eski TL fiyatları {plan.currency} cinsinden kaydedilecek.</p>}
              {!canSave && <p role="status">Sipariş güncel teklifle zaten uyumlu.</p>}
              <p className="text-xs text-slate-600">Yeni ürünler “Sipariş Alındı” durumuyla başlar. Çıkarılan satırlar siparişten silinir. İşin ödeme ve masraf kayıtları korunur.</p>
            </div>
          )}
          {(error || preview?.error) && <p role="alert" className="px-5 py-3 text-red-700">{error || preview?.error}</p>}
          <footer className="flex justify-end gap-2 border-t p-4">
            <button type="button" disabled={saving} onClick={() => dialog.current?.close()} className="rounded-lg border px-4 py-2">Vazgeç</button>
            <button type="button" disabled={!canSave || saving} onClick={() => void apply()} className="rounded-lg bg-[#040023] px-4 py-2 font-semibold text-white disabled:opacity-40">
              {saving ? 'Kaydediliyor…' : 'Revizyonu uygula'}
            </button>
          </footer>
        </div>
      </dialog>
    </>
  );
}
