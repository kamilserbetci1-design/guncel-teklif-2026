'use client';

import { FormEvent, useMemo, useRef, useState } from 'react';
import { OrderTracking } from '@/components/OrderTracking';
import { stripHtml } from '@/components/RichEditor';
import { foldedIncludes } from '@/lib/product-search';
import { readProposalProjectTerms } from '@/lib/proposal-project-terms';
import { JOB_PAYMENT_METHODS } from '@/lib/job-payment-methods';
import { formatCurrency, getCurrencySymbol } from '@/lib/helpers';
import { useAppStore } from '@/lib/store';
import { JobLedgerEntry, ORDER_STATUS_COLORS, ORDER_STATUS_LABELS, Order, OrderStatus, Proposal, STATUS_LABELS } from '@/lib/types';

const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm';
const button = 'rounded-lg bg-[#040023] px-4 py-2 text-sm font-medium text-white disabled:opacity-50';

function quoteFigures(job: Proposal) {
  const lines = (job.items || []).filter((item) => item && item.type !== 'section');
  const sub = lines.reduce((sum, item) => sum + (Number(item.total) || 0), 0);
  const percent = job.discount_type === 'percent' ? Math.min(Math.max(Number(job.discount_percent) || 0, 0), 100) : 0;
  const discount = percent > 0
    ? sub * percent / 100
    : Math.min(Math.max(sub, 0), Math.max(Number(job.discount_value) || 0, 0));
  const net = Math.max(0, sub - discount);
  const fromLines = job.include_vat === false ? net : net * 1.2;
  const stored = Number(job.total) || 0;
  const beforeDiscount = job.include_vat === false ? sub : sub * 1.2;
  const close = (left: number, right: number) => Math.abs(left - right) < 1;
  let charge = stored;
  if (!(stored > 0)) charge = fromLines;
  else if (discount > 0 && close(stored, beforeDiscount) && !close(stored, fromLines)) charge = fromLines;
  else if (stored + 1 < fromLines) charge = fromLines;
  return {
    discount: Math.round(discount * 100) / 100,
    charge: Math.round(charge * 100) / 100,
  };
}

function chargedTotal(job: Proposal) {
  return quoteFigures(job).charge;
}

function vatNote(job: Proposal) {
  const vat = job.include_vat === false ? 'KDV hariç' : 'KDV dahil';
  return quoteFigures(job).discount > 0 ? `${vat} · iskonto düşüldü` : vat;
}

const JOB_PROGRESS: OrderStatus[] = [
  'siparis_alindi',
  'tedarikciye_siparis',
  'odeme_yapildi',
  'hazirlaniyor',
  'urunler_hazir',
  'teslimata_hazir',
  'teslim_edildi',
  'tamamlandi',
];

function jobStateLabel(status: OrderStatus) {
  if (status === 'teslim_edildi') return 'Gönderildi';
  if (status === 'tamamlandi') return 'İş bitti';
  return ORDER_STATUS_LABELS[status];
}

function jobOrders(job: Proposal, orders: Order[]) {
  return orders.filter((order) => order.brand_id === 'mutpro' &&
    (order.proposal_id ? order.proposal_id === job.id : order.proposal_no === job.proposal_no));
}

function jobState(job: Proposal, orders: Order[]) {
  const linked = jobOrders(job, orders).filter((order) => order.status !== 'iptal');
  if (linked.length === 0) return { label: 'Sipariş yok', className: 'bg-gray-100 text-gray-600' };
  if (linked.some((order) => order.status === 'eksik_urun')) {
    return { label: 'Eksik ürün', className: ORDER_STATUS_COLORS.eksik_urun };
  }
  const status = linked.reduce((least, order) => (
    JOB_PROGRESS.indexOf(order.status) < JOB_PROGRESS.indexOf(least) ? order.status : least
  ), linked[0].status);
  return { label: jobStateLabel(status), className: ORDER_STATUS_COLORS[status] || 'bg-gray-100 text-gray-600' };
}

function jobSnapshot(job: Proposal, orders: Order[]) {
  const items = jobOrders(job, orders).filter((order) => order.status !== 'iptal').flatMap((order) => order.items || []);
  const ready = items.filter((item) => ['urunler_hazir', 'teslimata_hazir', 'teslim_edildi', 'tamamlandi'].includes(item.status)).length;
  const collected = (job.project_terms?.job_ledger || []).filter((entry) => entry.direction === 'in').reduce((sum, entry) => sum + entry.amount, 0);
  return { lines: items.length, ready, collected, remaining: chargedTotal(job) - collected };
}

function proposalLabel(job: Proposal) {
  return [job.proposal_no, stripHtml(job.customer_name), stripHtml(job.project_name || '')].filter(Boolean).join(' · ');
}

export function MutproJobs({ initialProposalId }: { initialProposalId?: string }) {
  const proposals = useAppStore((state) => state.proposals);
  const orders = useAppStore((state) => state.orders);
  const updateProposal = useAppStore((state) => state.updateProposal);
  const [selectedId, setSelectedId] = useState(initialProposalId || '');
  const [tab, setTab] = useState<'orders' | 'finance'>('orders');
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  const [bringingId, setBringingId] = useState('');
  const jobs = proposals.filter((proposal) => proposal.brand_id === 'mutpro' &&
    (proposal.status === 'approved' || proposal.id === selectedId || proposal.id === initialProposalId ||
      orders.some((order) => order.brand_id === 'mutpro' &&
        (order.proposal_id ? order.proposal_id === proposal.id : order.proposal_no === proposal.proposal_no))));
  const proposal = jobs.find((job) => job.id === selectedId) || proposals.find((job) => job.brand_id === 'mutpro' && job.id === selectedId);
  const pinned = proposals.filter((job) => job.brand_id === 'mutpro' && job.project_terms?.job_tracked);
  const results = useMemo(() => {
    const term = searched.trim();
    if (!term) return [];
    return proposals
      .filter((job) => job.brand_id === 'mutpro' && foldedIncludes(`${job.proposal_no} ${stripHtml(job.customer_name)} ${stripHtml(job.project_name || '')} ${job.proposal_date || ''}`, term))
      .slice(0, 20);
  }, [proposals, searched]);

  function searchQuotes(event: FormEvent) {
    event.preventDefault();
    setSearched(query.trim());
  }

  async function bringQuote(job: Proposal) {
    setBringingId(job.id);
    try {
      const terms = { ...(readProposalProjectTerms(job.project_terms) || {}), job_tracked: true };
      await updateProposal(job.id, {
        ...(job.status === 'approved' ? {} : { status: 'approved' as const }),
        project_terms: terms,
      });
      setSelectedId(job.id);
      setTab('orders');
    } finally {
      setBringingId('');
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">İş Takip</h1>
        <p className="mt-1 text-sm text-gray-600">Teklife bağlı siparişleri, tahsilatları ve ödemeleri takip edin.</p>
      </header>
      <div className="rounded-xl border bg-white p-4">
        <form onSubmit={searchQuotes}>
          <label className="mb-2 block text-sm font-medium" htmlFor="job-search">Teklifi onayla / getir</label>
          <div className="flex gap-2">
            <input id="job-search" className={field} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Teklif no, müşteri veya proje" />
            <button className={`${button} shrink-0`} type="submit">Ara</button>
          </div>
        </form>
        {searched && results.length === 0 && <p className="mt-3 text-sm text-gray-600">Bu aramaya uygun teklif yok.</p>}
        {results.length > 0 && (
          <ul className="mt-3 divide-y rounded-lg border">
            {results.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>
                  <span className="font-medium text-gray-900">{proposalLabel(job)}</span>
                  <span className="ml-2 text-gray-500">{STATUS_LABELS[job.status]}</span>
                </span>
                <button type="button" className={button} disabled={bringingId === job.id} onClick={() => { void bringQuote(job); }}>
                  {job.status === 'approved' ? 'Getir' : 'Onayla ve getir'}
                </button>
              </li>
            ))}
          </ul>
        )}
        {proposal && <p className="mt-3 text-sm text-gray-700">Açık iş: <span className="font-medium">{proposalLabel(proposal)}</span></p>}
      </div>
      {pinned.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-bold tracking-[0.08em] text-[#040023]">ONAYLANAN İŞLER / TAKİP</h2>
          <div className="flex flex-wrap gap-3">
            {pinned.map((job) => {
              const open = job.id === proposal?.id;
              const project = stripHtml(job.project_name || '') || 'Proje adı yok';
              const customer = stripHtml(job.customer_name) || '—';
              const state = jobState(job, orders);
              const snap = jobSnapshot(job, orders);
              const symbol = getCurrencySymbol(job.currency || 'TRY');
              return (
                <button key={job.id} type="button" onClick={() => { setSelectedId(job.id); setTab('orders'); }}
                  className={`flex min-h-64 w-60 flex-col rounded-lg border bg-[#f6eee4] p-4 text-left shadow-sm ${open ? 'border-[#f97316] ring-2 ring-[#f97316]' : 'border-[#eee6de] hover:border-[#fdba74]'}`}
                  style={{ borderLeftWidth: 3, borderLeftColor: '#f97316' }}>
                  <span className="text-[10px] font-bold tracking-[0.14em] text-[#f97316]">{job.proposal_no || 'TEKLİF'}</span>
                  <span className={`mt-2 inline-flex w-fit rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ring-black/10 ${state.className}`}>{state.label}</span>
                  <span className="mt-2 line-clamp-2 text-sm font-bold leading-snug text-[#040023]">{project}</span>
                  <span className="mt-2 text-[11px] font-medium text-gray-600">{snap.lines ? `${snap.ready}/${snap.lines} ürün hazır` : 'Sipariş satırı yok'}</span>
                  <span className="mt-auto pt-3 text-lg font-bold leading-none text-[#040023]">{formatCurrency(chargedTotal(job), symbol)}</span>
                  <span className="mt-1 text-[10px] font-semibold tracking-wide text-[#f97316]">{vatNote(job)}</span>
                  <span className="mt-1 text-[11px] text-gray-600">Alınan {formatCurrency(snap.collected, symbol)} · Kalan {formatCurrency(snap.remaining, symbol)}</span>
                  <span className="mt-3 border-t border-[#eee6de] pt-2 text-xs leading-snug text-gray-600">{customer}</span>
                  <span className="mt-0.5 text-[11px] text-gray-400">{job.proposal_date || '—'}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {proposal && (
        <>
          <nav aria-label="İş ayrıntıları" className="flex gap-2 border-b">
            {(['orders', 'finance'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}
                className={`border-b-2 px-4 py-3 text-sm font-medium ${tab === value ? 'border-orange-500 text-gray-900' : 'border-transparent text-gray-600'}`}>
                {value === 'orders' ? 'Sipariş Takip' : 'Ödemeler / Mali Durum'}
              </button>
            ))}
          </nav>
          <div hidden={tab !== 'orders'}>
            <OrderTracking key={proposal.id} proposal={proposal} />
          </div>
          {tab === 'finance' && <JobFinance key={proposal.id} proposal={proposal} />}
        </>
      )}
    </div>
  );
}

function methodLabel(method: string) {
  return JOB_PAYMENT_METHODS[method as keyof typeof JOB_PAYMENT_METHODS] || method || 'Yöntem yok';
}

type LedgerDraft = { party: string; date: string; amount: string; method: string; note: string };
const emptyDraft: LedgerDraft = { party: '', date: '', amount: '', method: '', note: '' };

function JobFinance({ proposal }: { proposal: Proposal }) {
  const updateProposal = useAppStore((state) => state.updateProposal);
  const currency = proposal.currency || 'TRY';
  const formRef = useRef<HTMLFormElement>(null);
  const [direction, setDirection] = useState<'in' | 'out' | 'expense'>('in');
  const [draft, setDraft] = useState<LedgerDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ledger = proposal.project_terms?.job_ledger || [];
  const received = ledger.filter((entry) => entry.direction === 'in');
  const spentRows = ledger.filter((entry) => entry.direction === 'out');
  const expenseRows = ledger.filter((entry) => entry.direction === 'expense');
  const collected = received.reduce((sum, entry) => sum + entry.amount, 0);
  const spent = spentRows.reduce((sum, entry) => sum + entry.amount, 0);
  const expenses = expenseRows.reduce((sum, entry) => sum + entry.amount, 0);
  const figures = quoteFigures(proposal);
  const total = figures.charge;
  const money = (amount: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(amount);

  async function saveLedger(next: JobLedgerEntry[]) {
    const terms = { ...(readProposalProjectTerms(proposal.project_terms) || {}), job_tracked: true, job_ledger: next };
    await updateProposal(proposal.id, { project_terms: terms });
  }

  function clearDraft() {
    setDraft(emptyDraft);
    setEditingId(null);
    setCopying(false);
  }

  function loadEntry(entry: JobLedgerEntry, mode: 'edit' | 'copy') {
    setDirection(entry.direction);
    setEditingId(mode === 'edit' ? entry.id : null);
    setCopying(mode === 'copy');
    setDraft({
      party: entry.party,
      date: entry.date,
      amount: String(entry.amount),
      method: entry.method,
      note: entry.note,
    });
    setError('');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function addMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(draft.amount);
    const party = draft.party.trim();
    const date = draft.date;
    const method = draft.method;
    const note = draft.note.trim();
    if (!party || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !(amount > 0) || !method) {
      setError(direction === 'expense' ? 'Masraf, tarih, tutar ve yöntemi doldur.' : 'Taraf, tarih, tutar ve yöntemi doldur.');
      return;
    }
    const exists = editingId != null && ledger.some((row) => row.id === editingId);
    const nextEntry: JobLedgerEntry = {
      id: exists && editingId ? editingId : crypto.randomUUID(),
      direction,
      date,
      amount: Math.round(amount * 100) / 100,
      method,
      party,
      note,
    };
    setBusy(true);
    setError('');
    try {
      await saveLedger(exists ? ledger.map((row) => (row.id === nextEntry.id ? nextEntry : row)) : [...ledger, nextEntry]);
      clearDraft();
    } catch {
      setError(exists ? 'Kayıt güncellenemedi.' : 'Kayıt kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function removeMovement(id: string) {
    if (!window.confirm('Bu kayıt silinsin mi?')) return;
    setBusy(true);
    setError('');
    try {
      await saveLedger(ledger.filter((entry) => entry.id !== id));
      if (editingId === id) clearDraft();
    } catch {
      setError('Kayıt silinemedi.');
    } finally {
      setBusy(false);
    }
  }

  const profit = total - spent - expenses;
  const cashLeft = collected - spent - expenses;
  const analyses = [
    { label: 'Alınan ödeme', hint: 'Bu işe giren para', value: money(collected), className: 'border-teal-200 bg-teal-50' },
    { label: 'Yapılan ödeme', hint: 'Tedarikçi ve iş ödemesi', value: money(spent), className: 'border-orange-200 bg-orange-50' },
    { label: 'Masraf', hint: 'Komisyon ve diğer gider', value: money(expenses), className: 'border-rose-200 bg-rose-50' },
    { label: 'Kalan kâr', hint: 'Teklif toplamı − ödeme − masraf', value: money(profit), className: 'border-[#040023] bg-[#040023] text-white' },
  ];
  const context = [
    [`Teklif toplamı (${vatNote(proposal)})`, money(total)],
    ...(figures.discount > 0 ? [['Genel iskonto', `−${money(figures.discount)}`] as [string, string]] : []),
    ['Kalan alacak', money(total - collected)],
    ['Kasada kalan', money(cashLeft)],
  ];

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <h2 className="text-sm font-bold tracking-[0.08em] text-[#040023]">İŞ ANALİZİ</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {analyses.map((item) => (
            <div key={item.label} className={`rounded-xl border p-5 ${item.className}`}>
              <p className={`text-sm font-medium ${item.label === 'Kalan kâr' ? 'text-white/80' : 'text-gray-700'}`}>{item.label}</p>
              <p className="mt-2 text-2xl font-bold">{item.value}</p>
              <p className={`mt-1 text-xs ${item.label === 'Kalan kâr' ? 'text-white/70' : 'text-gray-500'}`}>{item.hint}</p>
            </div>
          ))}
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {context.map(([label, value]) => (
            <div key={label} className="rounded-xl border bg-white px-4 py-3">
              <dt className="text-xs text-gray-500">{label}</dt>
              <dd className="mt-1 text-base font-semibold text-gray-900">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="space-y-4 rounded-xl border bg-white p-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setDirection('in')} className={`rounded-lg px-4 py-2 text-sm font-medium ${direction === 'in' ? 'bg-teal-700 text-white' : 'border border-gray-300 text-gray-700'}`}>Ödeme al</button>
          <button type="button" onClick={() => setDirection('out')} className={`rounded-lg px-4 py-2 text-sm font-medium ${direction === 'out' ? 'bg-orange-600 text-white' : 'border border-gray-300 text-gray-700'}`}>Ödeme yap</button>
          <button type="button" onClick={() => setDirection('expense')} className={`rounded-lg px-4 py-2 text-sm font-medium ${direction === 'expense' ? 'bg-rose-700 text-white' : 'border border-gray-300 text-gray-700'}`}>Masraf ekle</button>
        </div>
        {(editingId || copying) && (
          <p className="text-sm font-medium text-[#040023]">{editingId ? 'Bu kaydı düzenliyorsun.' : 'Kopya hazır. Tutarı veya tarihi değiştirip kaydet.'}</p>
        )}
        <form ref={formRef} onSubmit={addMovement}>
          <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-sm">{direction === 'in' ? 'Kimden' : direction === 'expense' ? 'Masraf' : 'Kime'}
              <input className={field} name="party" maxLength={200} placeholder={direction === 'expense' ? 'Kredi kartı komisyonu' : undefined} value={draft.party} onChange={(event) => setDraft((current) => ({ ...current, party: event.target.value }))} required />
            </label>
            <label className="text-sm">Tarih
              <input className={field} type="date" name="date" value={draft.date} onChange={(event) => setDraft((current) => ({ ...current, date: event.target.value }))} required />
            </label>
            <label className="text-sm">Tutar ({currency})
              <input className={field} type="number" min="0.01" step="0.01" name="amount" value={draft.amount} onChange={(event) => setDraft((current) => ({ ...current, amount: event.target.value }))} required />
            </label>
            <label className="text-sm">Yöntem
              <select className={field} name="method" required value={draft.method} onChange={(event) => setDraft((current) => ({ ...current, method: event.target.value }))}>
                <option value="" disabled>Yöntem seçin</option>
                {Object.entries(JOB_PAYMENT_METHODS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="text-sm sm:col-span-2 xl:col-span-3">Açıklama
              <input className={field} name="note" maxLength={500} value={draft.note} onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))} />
            </label>
            <div className="flex items-end gap-2">
              <button className={`${button} self-end`} type="submit">{editingId ? 'Güncelle' : copying ? 'Kopyayı kaydet' : direction === 'in' ? 'Ödemeyi al' : direction === 'expense' ? 'Masrafı kaydet' : 'Ödemeyi kaydet'}</button>
              {(editingId || copying) && <button type="button" className="self-end rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700" onClick={clearDraft}>Vazgeç</button>}
            </div>
          </fieldset>
        </form>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="space-y-4">
          <MovementList title="Alınan ödemeler" tone="bg-teal-50 text-teal-900" rows={received} empty="Henüz alınan ödeme yok." money={money} busy={busy} activeId={editingId} onEdit={(entry) => loadEntry(entry, 'edit')} onCopy={(entry) => loadEntry(entry, 'copy')} onRemove={removeMovement} />
          <MovementList title="Yapılan ödemeler" tone="bg-orange-50 text-orange-900" rows={spentRows} empty="Henüz yapılan ödeme yok." money={money} busy={busy} activeId={editingId} onEdit={(entry) => loadEntry(entry, 'edit')} onCopy={(entry) => loadEntry(entry, 'copy')} onRemove={removeMovement} />
          <MovementList title="Masraflar" tone="bg-rose-50 text-rose-900" rows={expenseRows} empty="Henüz masraf yok." money={money} busy={busy} activeId={editingId} onEdit={(entry) => loadEntry(entry, 'edit')} onCopy={(entry) => loadEntry(entry, 'copy')} onRemove={removeMovement} />
        </div>
      </section>
    </div>
  );
}

function ledgerDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value;
}

function MovementList({ title, tone, rows, empty, money, busy, activeId, onEdit, onCopy, onRemove }: {
  title: string;
  tone: string;
  rows: JobLedgerEntry[];
  empty: string;
  money: (amount: number) => string;
  busy: boolean;
  activeId: string | null;
  onEdit: (entry: JobLedgerEntry) => void;
  onCopy: (entry: JobLedgerEntry) => void;
  onRemove: (id: string) => void;
}) {
  const total = rows.reduce((sum, entry) => sum + entry.amount, 0);
  return (
    <div className="overflow-hidden rounded-xl border border-[#eee6de]">
      <div className={`flex items-center justify-between gap-4 px-4 py-2.5 ${tone}`}>
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-right">
          <span className="block text-base font-bold tabular-nums">{money(total)}</span>
          <span className="text-[11px] opacity-70">{rows.length ? `${rows.length} kayıt` : 'Kayıt yok'}</span>
        </span>
      </div>
      {rows.length === 0 ? <p className="px-4 py-3 text-sm text-gray-500">{empty}</p> : (
        <ul className="text-sm">
          {rows.map((entry) => (
            <li key={entry.id} className={`grid grid-cols-1 gap-2 border-t border-[#eee6de] px-4 py-3 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_9rem_auto] sm:items-center ${activeId === entry.id ? 'bg-[#f6eee4]' : 'bg-white'}`}>
              <div className="min-w-0">
                <p className="truncate font-medium text-gray-900">{entry.party}</p>
                <p className="mt-0.5 text-xs text-gray-500">{ledgerDate(entry.date)} · {methodLabel(entry.method)}</p>
              </div>
              <p className="truncate text-gray-600">{entry.note || '—'}</p>
              <p className="font-semibold tabular-nums text-gray-900 sm:text-right">{money(entry.amount)}</p>
              <div className="flex gap-3 whitespace-nowrap text-xs sm:justify-end">
                <button type="button" disabled={busy} className="font-medium text-[#040023] disabled:opacity-50" onClick={() => onEdit(entry)}>Düzenle</button>
                <button type="button" disabled={busy} className="font-medium text-[#040023] disabled:opacity-50" onClick={() => onCopy(entry)}>Kopyala</button>
                <button type="button" disabled={busy} className="font-medium text-red-700 disabled:opacity-50" onClick={() => onRemove(entry.id)}>Sil</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
