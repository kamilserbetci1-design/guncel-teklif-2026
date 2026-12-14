'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { OrderTracking } from '@/components/OrderTracking';
import { stripHtml } from '@/components/RichEditor';
import { foldedIncludes } from '@/lib/product-search';
import { paymentTotal, readProposalPayments } from '@/lib/proposal-payments';
import { readProposalProjectTerms } from '@/lib/proposal-project-terms';
import { JOB_PAYMENT_METHODS } from '@/lib/job-payment-methods';
import { formatCurrency, getCurrencySymbol } from '@/lib/helpers';
import { useAppStore } from '@/lib/store';
import { PAYMENT_TYPES, Proposal, STATUS_LABELS } from '@/lib/types';

const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm';
const button = 'rounded-lg bg-[#040023] px-4 py-2 text-sm font-medium text-white disabled:opacity-50';

type Expense = {
  id: string;
  recipient: string;
  method: keyof typeof JOB_PAYMENT_METHODS;
  payment_date: string;
  amount: number;
  currency: string;
  note: string;
};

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
              return (
                <button key={job.id} type="button" onClick={() => { setSelectedId(job.id); setTab('orders'); }}
                  className={`flex h-60 w-60 flex-col rounded-lg border bg-[#faf7f4] p-4 text-left shadow-sm ${open ? 'border-[#f97316] ring-2 ring-[#f97316]' : 'border-[#eee6de] hover:border-[#fdba74]'}`}
                  style={{ borderLeftWidth: 3, borderLeftColor: '#f97316' }}>
                  <span className="text-[10px] font-bold tracking-[0.14em] text-[#f97316]">{job.proposal_no || 'TEKLİF'}</span>
                  <span className="mt-2 line-clamp-3 text-sm font-bold leading-snug text-[#040023]">{project}</span>
                  <span className="mt-auto pt-3 text-lg font-bold leading-none text-[#040023]">{formatCurrency(Number(job.total) || 0, getCurrencySymbol(job.currency || 'TRY'))}</span>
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

function JobFinance({ proposal }: { proposal: Proposal }) {
  const currency = proposal.currency || 'TRY';
  const endpoint = `/api/mutpro/job-payments?proposal=${encodeURIComponent(proposal.id)}`;
  const [expenses, setExpenses] = useState<Expense[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [requestId, setRequestId] = useState<string>();
  const receipts = readProposalPayments(proposal).filter((payment) => payment.amount > 0);
  const collected = paymentTotal(receipts);
  const total = Number(proposal.total) || 0;
  const spent = expenses?.filter((expense) => expense.currency === currency)
    .reduce((sum, expense) => sum + Number(expense.amount), 0);
  const otherCurrency = expenses?.some((expense) => expense.currency !== currency);
  const money = (amount: number, code = currency) => new Intl.NumberFormat('tr-TR', {
    style: 'currency', currency: code,
  }).format(amount);

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setExpenses(data);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      });
    return () => controller.abort();
  }, [endpoint, reload]);

  async function changeExpense(url: string, options: RequestInit) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(url, options);
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error);
      }
      setExpenses(undefined);
      setReload((value) => value + 1);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'İşlem tamamlanamadı.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const id = requestId || crypto.randomUUID();
    setRequestId(id);
    const saved = await changeExpense(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...Object.fromEntries(fields), id, currency, amount: Number(fields.get('amount')) }),
    });
    if (saved) {
      setRequestId(undefined);
      form.reset();
    }
  }

  const profit = spent === undefined || otherCurrency ? undefined : total - spent;
  const cashLeft = spent === undefined || otherCurrency ? undefined : collected - spent;
  const analyses = [
    { label: 'Alınan ödeme', hint: 'Müşteriden tahsil edilen', value: money(collected), className: 'border-teal-200 bg-teal-50' },
    { label: 'Yapılan ödeme', hint: 'Tedarikçi ve diğer giderler', value: spent === undefined ? '—' : money(spent), className: 'border-orange-200 bg-orange-50' },
    { label: 'Kalan kâr', hint: 'Teklif toplamı − yapılan ödeme', value: profit === undefined ? '—' : money(profit), className: 'border-[#040023] bg-[#040023] text-white' },
  ];
  const context = [
    ['Teklif toplamı', money(total)],
    ['Kalan alacak', money(total - collected)],
    ['Kasada kalan', cashLeft === undefined ? '—' : money(cashLeft)],
  ];

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <h2 className="text-sm font-bold tracking-[0.08em] text-[#040023]">İŞ ANALİZİ</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          {analyses.map((item) => (
            <div key={item.label} className={`rounded-xl border p-5 ${item.className}`}>
              <p className={`text-sm font-medium ${item.label === 'Kalan kâr' ? 'text-white/80' : 'text-gray-700'}`}>{item.label}</p>
              <p className="mt-2 text-2xl font-bold">{item.value}</p>
              <p className={`mt-1 text-xs ${item.label === 'Kalan kâr' ? 'text-white/70' : 'text-gray-500'}`}>{item.hint}</p>
            </div>
          ))}
        </div>
        <dl className="grid gap-3 sm:grid-cols-3">
          {context.map(([label, value]) => (
            <div key={label} className="rounded-xl border bg-white px-4 py-3">
              <dt className="text-xs text-gray-500">{label}</dt>
              <dd className="mt-1 text-base font-semibold text-gray-900">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {otherCurrency && <p className="text-sm text-amber-800">Farklı para birimindeki ödemeler aşağıda kendi para biriminde gösterilir. Kalan kâr bu yüzden tek sayıda birleşmez.</p>}
      <section className="rounded-xl border bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Alınan ödemeler</h2>
          <Link className="text-sm font-medium text-blue-700" href={`/mutpro/teklif/yeni?id=${encodeURIComponent(proposal.id)}`}>
            Teklifte tahsilatları düzenle
          </Link>
        </div>
        {receipts.length ? (
          <ul className="mt-3 divide-y text-sm">
            {receipts.map((payment) => (
              <li key={payment.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{payment.date || 'Tarih girilmemiş'} · {payment.type ? PAYMENT_TYPES[payment.type] : 'Yöntem girilmemiş'}</span>
                <span className="font-medium">{money(payment.amount)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-gray-600">Teklifte kayıtlı tahsilat yok.</p>}
      </section>

      <section className="space-y-4 rounded-xl border bg-white p-4">
        <h2 className="font-semibold">Yapılan ödemeler</h2>
        <form onSubmit={addExpense}>
          <fieldset disabled={busy || !expenses} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-sm">Alıcı<input className={field} name="recipient" maxLength={200} required /></label>
            <label className="text-sm">Ödeme tarihi<input className={field} type="date" name="payment_date" required /></label>
            <label className="text-sm">Tutar ({currency})<input className={field} type="number" min="0.01" step="0.01" name="amount" required /></label>
            <label className="text-sm">Ödeme yöntemi
              <select className={field} name="method" required defaultValue="">
                <option value="" disabled>Yöntem seçin</option>
                {Object.entries(JOB_PAYMENT_METHODS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="text-sm sm:col-span-2 xl:col-span-3">Açıklama<input className={field} name="note" maxLength={500} /></label>
            <button className={`${button} self-end`} type="submit">Ödeme ekle</button>
          </fieldset>
        </form>
        {error && <div role="alert" className="text-sm text-red-700">{error} {!expenses && (
          <button className="underline" onClick={() => { setError(''); setReload((value) => value + 1); }}>Tekrar dene</button>
        )}</div>}
        {!expenses && !error && <p className="text-sm text-gray-600">Ödemeler yükleniyor…</p>}
        {expenses?.length === 0 && <p className="text-sm text-gray-600">Bu iş için gider ödemesi kaydedilmemiş.</p>}
        {Boolean(expenses?.length) && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-gray-600"><tr>
                {['Tarih', 'Alıcı', 'Yöntem', 'Açıklama', 'Tutar', 'İşlem'].map((label) => <th key={label} className="px-2 py-2">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y">
                {expenses?.map((expense) => (
                  <tr key={expense.id}>
                    <td className="p-2">{expense.payment_date}</td>
                    <td className="p-2">{expense.recipient}</td>
                    <td className="p-2">{JOB_PAYMENT_METHODS[expense.method]}</td>
                    <td className="p-2">{expense.note}</td>
                    <td className="whitespace-nowrap p-2 font-medium">{money(Number(expense.amount), expense.currency)}</td>
                    <td className="p-2"><button type="button" disabled={busy} className="text-red-700 disabled:opacity-50"
                      onClick={() => {
                        if (window.confirm('Bu ödeme kaydı silinsin mi?')) {
                          void changeExpense(`${endpoint}&id=${encodeURIComponent(expense.id)}`, { method: 'DELETE' });
                        }
                      }}>Sil</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
