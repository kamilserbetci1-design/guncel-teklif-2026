'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Package, Pencil, Plus, Search, Trash2, Wallet, X } from 'lucide-react';
import { JOB_PROGRESS, isReady } from '@/lib/job-progress';
import { OrderTracking } from '@/components/OrderTracking';
import { stripHtml } from '@/components/RichEditor';
import { foldedIncludes } from '@/lib/product-search';
import { readProposalProjectTerms } from '@/lib/proposal-project-terms';
import { JOB_PAYMENT_METHODS } from '@/lib/job-payment-methods';
import { formatCurrency, getCurrencySymbol, normalizeCurrency } from '@/lib/helpers';
import { quoteFigures } from '@/lib/job-figures';
import { linkedProposal, orderSource } from '@/lib/order-revision';
import { useAppStore } from '@/lib/store';
import { JobLedgerEntry, ORDER_STATUS_COLORS, ORDER_STATUS_LABELS, Order, OrderStatus, Proposal, STATUS_LABELS } from '@/lib/types';

const field = 'block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const button = 'rounded-lg bg-[#040023] px-4 py-2 text-sm font-medium text-white disabled:opacity-50';

function vatNote(job: Proposal, discount: number) {
  const vat = job.include_vat === false ? 'KDV hariç' : 'KDV dahil';
  return discount > 0 ? `${vat} · iskonto düşüldü` : vat;
}

function proposalLabel(job: Proposal) {
  return [job.proposal_no, stripHtml(job.customer_name), stripHtml(job.project_name || '')].filter(Boolean).join(' · ');
}

function jobSummary(job: Proposal, orders: Order[], quote: Proposal) {
  const linked = orders.filter(order => order.status !== 'iptal');
  const rows = linked.flatMap(order => order.items || []).filter(row => row.status !== 'iptal');
  const ready = rows.filter(row => isReady(row.status)).length;
  const missing = linked.some(order => order.status === 'eksik_urun') || rows.some(row => row.status === 'eksik_urun');
  let status: OrderStatus | undefined;
  if (missing) status = 'eksik_urun';
  else if (orders.length && !linked.length) status = 'iptal';
  else {
    status = linked.reduce<OrderStatus | undefined>((first, order) =>
      !first || JOB_PROGRESS.indexOf(order.status) < JOB_PROGRESS.indexOf(first) ? order.status : first, undefined);
  }
  const label = status ? ORDER_STATUS_LABELS[status] : 'Sipariş bekliyor';
  const tone = status ? ORDER_STATUS_COLORS[status] : 'bg-slate-100 text-slate-600';
  const ledger = job.project_terms?.job_ledger || [];
  const cash = { in: 0, out: 0, expense: 0 };
  for (const row of ledger) cash[row.direction] += Math.round(row.amount * 100);
  const figures = quoteFigures(quote);
  const balance = figures ? (Math.round(figures.charge * 100) - cash.in) / 100 : null;
  return {
    job, quote, figures, balance, status, label, tone, ready, lines: rows.length,
    collected: cash.in / 100, spent: cash.out / 100, expenses: cash.expense / 100,
    customer: stripHtml(quote.customer_name || ''), project: stripHtml(quote.project_name || ''),
    symbol: getCurrencySymbol(normalizeCurrency(job.currency)),
  };
}

type JobSummary = ReturnType<typeof jobSummary>;

function JobHeader({ summary }: { summary: JobSummary }) {
  const { quote: job, customer, project, figures, collected, balance, symbol } = summary;
  const total = figures?.charge;
  const paid = total && total > 0 ? Math.min(100, collected / total * 100) : 0;
  return (
    <header className="space-y-5 px-5 pt-5 sm:px-6">
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500">
          <span className="font-semibold text-slate-700">{job.proposal_no}</span>
          <span className={'rounded-md px-2 py-1 font-semibold ' + summary.tone}>{summary.label}</span>
          {job.proposal_date && <span>{job.proposal_date}</span>}
          {job.prepared_by && <span>{job.prepared_by}</span>}
        </div>
        <h2 className="mt-1.5 break-words text-xl font-bold tracking-tight text-[#040023]">{project || customer || 'İsimsiz iş'}</h2>
        {customer && customer !== project && project && <p className="mt-1 break-words text-sm text-slate-600">{customer}</p>}
      </div>
      <div className="rounded-xl bg-slate-50 p-4">
        <dl className="grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-slate-600">Teklif toplamı</dt>
            <dd className="mt-1 break-words text-lg font-bold tabular-nums">{total == null ? 'Kur eksik' : formatCurrency(total, symbol)}</dd>
            <dd className="text-xs text-slate-500">{vatNote(job, figures?.discount || 0)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-600">Tahsil edilen</dt>
            <dd className="mt-1 break-words text-lg font-bold tabular-nums text-teal-700">{formatCurrency(collected, symbol)}</dd>
            {total != null && total > 0 && <dd className="text-xs text-teal-700">%{paid.toLocaleString('tr-TR', {maximumFractionDigits:1})} tahsil edildi</dd>}
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-600">{balance != null && balance < 0 ? 'Fazla tahsilat' : 'Kalan alacak'}</dt>
            <dd className="mt-1 break-words text-lg font-bold tabular-nums text-[#040023]">{balance == null ? '—' : formatCurrency(Math.abs(balance), symbol)}</dd>
          </div>
        </dl>
        {total == null ? <p className="mt-2 text-sm text-amber-800">Teklifte {normalizeCurrency(job.currency)} kurunu kontrol edin.</p> : total > 0 && (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Tahsilat oranı" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(paid)}>
            <div className="h-full bg-teal-600" style={{ width: paid + '%' }} />
          </div>
        )}
      </div>
    </header>
  );
}

export function MutproJobs({ initialProposalId }: { initialProposalId?: string }) {
  const proposals = useAppStore((state) => state.proposals);
  const orders = useAppStore((state) => state.orders);
  const updateProposal = useAppStore((state) => state.updateProposal);
  const [selectedId, setSelectedId] = useState(initialProposalId || '');
  const [tab, setTab] = useState<'orders' | 'finance'>('orders');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const detail = useRef<HTMLElement>(null);
  useEffect(() => {
    if (initialProposalId) {
      setSelectedId(initialProposalId);
      setQuery('');
      setFilter('all');
    }
  }, [initialProposalId]);

  const quotes = useMemo(() => proposals.filter(p => p.brand_id === 'mutpro'), [proposals]);
  const jobs = useMemo(() => {
    const byId = new Map<string, Order[]>();
    const applied = new Set<string>();
    for (const order of orders) {
      if (order.brand_id !== 'mutpro') continue;
      const key = order.proposal_id || linkedProposal(order, quotes)?.id;
      if (!key) continue;
      if (!byId.has(key)) byId.set(key, []);
      byId.get(key)!.push(order);
      if (order.status === 'iptal') continue;
      const sourceId = order.items.find(row => row.source_proposal_id)?.source_proposal_id;
      if (sourceId && sourceId !== key) applied.add(sourceId);
    }
    return quotes.flatMap(job => {
      const linked = byId.get(job.id) || [];
      // Revize edilmiş işin mali kaydı asıl teklifte kalır.
      if (applied.has(job.id) && !linked.length && !job.project_terms?.job_ledger?.length) return [];
      if (!job.project_terms?.job_tracked && !linked.length && !job.project_terms?.job_ledger?.length && job.id !== initialProposalId) return [];
      const active = linked.filter(o => o.status !== 'iptal');
      const source = active.length === 1 ? orderSource(active[0], job, quotes) : job;
      return [jobSummary(job, linked, source)];
    });
  }, [quotes, orders, initialProposalId]);

  const matches = jobs.filter(({ job, quote, project, customer, balance, status }) => {
    if (filter === 'waiting' && status !== undefined) return false;
    if (filter === 'active' && (!status || ['iptal', 'teslim_edildi', 'tamamlandi'].includes(status))) return false;
    if (filter === 'missing' && status !== 'eksik_urun') return false;
    if (filter === 'paid' && (balance == null || balance > 0)) return false;
    if (filter === 'due' && (balance == null || balance <= 0)) return false;
    if (filter === 'closed' && status !== 'tamamlandi' && status !== 'teslim_edildi') return false;
    return !query.trim() || foldedIncludes([job.proposal_no, quote.proposal_no, project, customer, quote.proposal_date].join(' '), query.trim());
  });
  const selected = matches.find(row => row.job.id === selectedId || row.quote.id === selectedId) || matches[0];
  const tracked = new Map(jobs.map(row => [row.job.id, row.job.id]));
  for (const { job, quote } of jobs) tracked.set(quote.id, job.id);
  const candidates = adding && search.trim() ? quotes.filter(job =>
    foldedIncludes(proposalLabel(job) + ' ' + job.proposal_date, search.trim())).slice(0, 20) : [];

  function openJob(id: string) {
    setSelectedId(id);
    setAdding(false);
    setSearch('');
    setError('');
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'start' }));
    }
  }

  async function bringQuote(job: Proposal) {
    if (pending) return;
    if (tracked.has(job.id)) {
      setFilter('all');
      setQuery('');
      openJob(tracked.get(job.id)!);
      return;
    }
    setPending(job.id);
    setError('');
    try {
      const terms = { ...(readProposalProjectTerms(job.project_terms) || {}), job_tracked: true };
      await updateProposal(job.id, {
        ...(job.status === 'approved' ? {} : { status: 'approved' as const }),
        project_terms: terms,
      }, { requireSync: true });
      setFilter('all');
      setQuery('');
      openJob(job.id);
    } catch {
      setError('Teklif takibe eklenemedi. Lütfen tekrar deneyin.');
    } finally {
      setPending('');
    }
  }

  return (
    <div className="space-y-5 text-slate-900">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-[#040023]">İş Takip</h1>
        <button type="button" className={button + ' inline-flex items-center gap-2'} aria-expanded={adding}
          onClick={() => { setAdding(!adding); setSearch(''); setError(''); }}>
          {adding ? <X size={16}/> : <Plus size={16}/>}{adding ? 'Kapat' : 'Teklif ekle'}
        </button>
      </header>
      {adding && (
        <section className="space-y-3 rounded-xl border bg-white p-4">
          <label className="block text-sm font-semibold" htmlFor="quote-search">Takibe eklenecek teklif</label>
          <input autoFocus type="search" id="quote-search" className={field} placeholder="Teklif numarası, müşteri veya proje ara" value={search} onChange={event => setSearch(event.target.value)} />
          {search.trim() && !candidates.length && <p className="text-sm text-slate-500">Teklif bulunamadı.</p>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <ul className="max-h-72 divide-y overflow-auto">
            {candidates.map(job => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0 break-words"><p className="font-medium">{proposalLabel(job)}</p>
                  <span className="text-xs text-slate-500">{job.proposal_date} · {STATUS_LABELS[job.status]}</span></div>
                <button type="button" className={button} disabled={!!pending} onClick={() => void bringQuote(job)}>
                  {tracked.has(job.id) ? 'Aç' : job.status === 'approved' ? 'Takibe ekle' : 'Onayla ve ekle'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(270px,29%)_minmax(0,1fr)]">
        <aside aria-label="Takipteki işler" className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="space-y-3 border-b border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold">İşler ({matches.length})</h2>
              <select aria-label="İş filtresi" value={filter} className="min-w-0 max-w-[70%] rounded-lg border border-slate-200 bg-white p-1.5 text-xs" onChange={e => setFilter(e.target.value)}>
                <option value="all">Tümü</option>
                <option value="active">Devam eden</option>
                <option value="waiting">Sipariş bekleyen</option>
                <option value="missing">Eksik ürün</option>
                <option value="due">Alacak var</option>
                <option value="paid">Tahsil edildi</option>
                <option value="closed">Teslim edilen</option>
              </select>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-3 text-slate-400" size={16}/>
              <input aria-label="İş ara" type="search" placeholder="Müşteri, proje, teklif no" className={field + ' pl-9'} value={query} onChange={e => setQuery(e.target.value)} />
            </div>
          </div>
          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto lg:max-h-[69vh]">
            {matches.map(({job, quote, project, customer, label, tone, ready, lines, balance, symbol}) => {
              const open = selected?.job.id === job.id;
              return (
                <button key={job.id} type="button" aria-pressed={open} onClick={() => openJob(job.id)}
                  className={'block w-full border-l-[3px] p-4 text-left transition-colors ' + (open ? 'border-l-orange-500 bg-orange-50/60' : 'border-l-transparent hover:bg-slate-50')}>
                  <span className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{quote.proposal_no}</span>{quote.proposal_date}
                  </span>
                  <span className="mt-2 block break-words text-sm font-bold leading-snug text-[#040023]">{project || customer || 'İsimsiz iş'}</span>
                  {project && customer && project !== customer && <span className="mt-1 block truncate text-xs text-slate-600">{customer}</span>}
                  <span className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className={'rounded-md px-2 py-1 font-medium ' + tone}>{label}</span>
                    {!!lines && <span className="text-slate-600">{ready}/{lines} kalem hazır</span>}
                  </span>
                  <span className="mt-2 flex flex-wrap justify-between gap-1 text-xs font-medium text-slate-600">
                    {balance == null ? 'Kur eksik' : balance === 0 ? <span className="text-teal-700">Tahsil edildi</span> :
                      <><span>{balance < 0 ? 'Fazla tahsilat' : 'Kalan'}</span><strong className="tabular-nums text-slate-900">{formatCurrency(Math.abs(balance),symbol)}</strong></>}
                  </span>
                </button>
              );
            })}
            {!!jobs.length && !matches.length && (
              <div className="p-5 text-sm text-slate-500">
                Aramaya uygun iş bulunamadı.
                <button type="button" className="mt-2 block font-medium text-indigo-700" onClick={() => { setFilter('all'); setQuery(''); }}>Filtreleri temizle</button>
              </div>
            )}
          </div>
        </aside>
        {!selected && <section className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-8 text-center">
          <Package aria-hidden="true" className="text-slate-400" size={32}/>
          <h2 className="text-base font-bold">{jobs.length ? 'Eşleşen iş yok' : 'İlk işini takibe al'}</h2>
          <p className="text-sm text-slate-500">{jobs.length ? 'Farklı bir müşteri veya proje adı deneyebilirsin.' : 'Teklif ekle ile müşteri veya proje adına göre arama yapabilirsin.'}</p>
        </section>}
        {selected && (
          <section ref={detail} className="min-w-0 scroll-mt-16 rounded-xl border border-slate-200 bg-white shadow-sm">
            <JobHeader summary={selected}/>
            <nav aria-label="İş ayrıntıları" className="mt-2 flex gap-5 border-b border-slate-200 px-5 sm:px-6">
              {(['orders', 'finance'] as const).map(value => (
                <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}
                  className={'flex items-center gap-2 border-b-2 py-3 text-sm font-semibold ' + (tab === value ? 'border-orange-500 text-[#040023]' : 'border-transparent text-slate-500 hover:text-slate-800')}>
                  {value === 'orders' ? <><Package size={16}/>Siparişler</> : <><Wallet size={16}/>Mali durum</>}
                </button>
              ))}
            </nav>
            <div key={selected.job.id} className="min-w-0 p-4 sm:p-5">
              <div hidden={tab !== 'orders'}><OrderTracking proposal={selected.job} /></div>
              <div hidden={tab !== 'finance'}><JobFinance summary={selected} /></div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function methodLabel(method: string) {
  return JOB_PAYMENT_METHODS[method as keyof typeof JOB_PAYMENT_METHODS] || method || 'Yöntem yok';
}

type LedgerDraft = { party: string; date: string; amount: string; method: string; note: string };
const emptyDraft: LedgerDraft = { party: '', date: '', amount: '', method: '', note: '' };

const emptyLedger: JobLedgerEntry[] = [];
const directions = ['in', 'out', 'expense'] as const;
const movementNames = { in: 'Tahsilat', out: 'Ödeme', expense: 'Masraf' };
const movementTones = { in: 'bg-teal-50 text-teal-800', out: 'bg-indigo-50 text-indigo-800', expense: 'bg-rose-50 text-rose-800' };

function JobFinance({ summary }: { summary: JobSummary }) {
  const { job: proposal, spent, expenses, figures, symbol } = summary;
  const total = figures?.charge;
  const money = (value: number) => formatCurrency(value, symbol);
  const [formOpen, setFormOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | JobLedgerEntry['direction']>('all');
  const updateProposal = useAppStore((state) => state.updateProposal);
  const currency = normalizeCurrency(proposal.currency);
  const formRef = useRef<HTMLFormElement>(null);
  const [direction, setDirection] = useState<JobLedgerEntry['direction']>('in');
  const [draft, setDraft] = useState<LedgerDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ledger = proposal.project_terms?.job_ledger ?? emptyLedger;
  async function saveLedger(next: JobLedgerEntry[]) {
    const terms = { ...(readProposalProjectTerms(proposal.project_terms) || {}), job_tracked: true, job_ledger: next };
    await updateProposal(proposal.id, { project_terms: terms }, { requireSync: true });
  }

  function clearDraft() {
    setDraft(emptyDraft);
    setFormOpen(false);
    setError('');
    setEditingId(null);
    setCopying(false);
  }

  function loadEntry(entry: JobLedgerEntry, mode: 'edit' | 'copy') {
    setFormOpen(true);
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
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ block: 'nearest' }));
  }

  async function addMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(draft.amount);
    const party = draft.party.trim();
    const date = draft.date;
    const method = draft.method;
    const note = draft.note.trim();
    if (busy) return;
    if (!party || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (!Number.isFinite(amount) || amount < 0.01) || !method) {
      setError(direction === 'expense' ? 'Masraf, tarih, tutar ve yöntemi doldur.' : 'Taraf, tarih, tutar ve yöntemi doldur.');
      return;
    }
    const exists = editingId != null && ledger.some((row) => row.id === editingId);
    if (editingId && !exists) {
      setError('Kayıt artık mevcut değil. Formu kapatıp tekrar deneyin.');
      return;
    }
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
      setFilter('all');
    } catch {
      setError(exists ? 'Kayıt güncellenemedi.' : 'Kayıt kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function removeMovement(id: string) {
    const entry = ledger.find(row => row.id === id);
    if (!entry || !window.confirm(entry.party + ' · ' + money(entry.amount) + ' tutarındaki hareket silinsin mi?')) return;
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

  const payouts = Math.round((spent + expenses) * 100);
  const cashLeft = (Math.round(summary.collected * 100) - payouts) / 100;
  const sorted = useMemo(() => [...ledger].reverse().sort((a, b) => b.date.localeCompare(a.date)), [ledger]);
  const rows = sorted.filter(row => filter === 'all' || row.direction === filter);
  const metrics = [
    ['Yapılan ödemeler', money(spent)],
    ['Masraflar', money(expenses)],
    ['Net nakit', money(cashLeft)],
    ['Öngörülen bakiye', total == null ? '—' : money((Math.round(total * 100) - payouts) / 100)],
  ];

  return (
    <div className="space-y-5">
      <section aria-label="Mali özet">
        <dl className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {metrics.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-medium text-slate-600">{label}</dt>
              <dd className="mt-1 break-words text-base font-bold tabular-nums text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-slate-500">Net nakit = tahsilat − ödemeler − masraflar. Öngörülen bakiye = teklif toplamı − ödemeler − masraflar.</p>
      </section>
      <section className="space-y-3 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold">Hesap hareketleri</h3>
          <button type="button" disabled={busy} className={button + ' items-center gap-2 disabled:opacity-50 ' + (formOpen ? 'hidden' : 'inline-flex')} onClick={() => {
            clearDraft();
            setDirection('in');
            setDraft({ ...emptyDraft, date: new Date().toLocaleDateString('sv-SE') });
            setFormOpen(true);
          }}><Plus size={15}/>Hareket ekle</button>
        </div>
        {formOpen && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap gap-1.5">
              {directions.map(key => (
                <button type="button" key={key} aria-pressed={direction === key} disabled={busy} onClick={() => {setDirection(key); setError('');}}
                  className={'rounded-lg px-3 py-2 text-sm font-semibold ' + (direction === key ? 'bg-[#040023] text-white' : 'border bg-white text-slate-600')}>
                  {movementNames[key]}
                </button>
              ))}
            </div>
            {(editingId || copying) && (
              <p className="text-sm font-medium text-[#040023]">{editingId ? 'Bu kaydı düzenliyorsun.' : 'Kopya hazır. Tutarı veya tarihi değiştirip kaydet.'}</p>
            )}
            <form ref={formRef} onSubmit={addMovement}>
              <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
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
                <label className="text-sm sm:col-span-2 2xl:col-span-4">Açıklama
                  <input className={field} name="note" maxLength={500} value={draft.note} onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))} />
                </label>
                <div className="flex flex-wrap items-end gap-2 sm:col-span-2 2xl:col-span-4 2xl:justify-end">
                  <button className={`${button} self-end`} type="submit">{editingId ? 'Güncelle' : copying ? 'Kopyayı kaydet' : direction === 'in' ? 'Tahsilatı kaydet' : direction === 'expense' ? 'Masrafı kaydet' : 'Ödemeyi kaydet'}</button>
                  <button type="button" className="self-end rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700" onClick={clearDraft}>Vazgeç</button>
                </div>
              </fieldset>
            </form>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', ...directions] as const).map(value => (
            <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}
              className={'rounded-md px-3 py-1.5 text-xs font-semibold ' + (filter === value ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:bg-slate-50')}>
              {value === 'all' ? 'Tümü' : movementNames[value]}
            </button>
          ))}
        </div>
        {rows.length ? (
          <ul className="divide-y border-t">
            {rows.map(entry => (
              <li key={entry.id} className={'flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm ' + (editingId === entry.id ? 'bg-orange-50' : '')}>
                <div className="min-w-0 flex-1 basis-40">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={'rounded-md px-2 py-1 text-xs font-semibold ' + movementTones[entry.direction]}>{movementNames[entry.direction]}</span>
                    <span className="break-words font-semibold">{entry.party}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{ledgerDate(entry.date)} · {methodLabel(entry.method)}</p>
                  {entry.note && <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-600">{entry.note}</p>}
                </div>
                <p className={'font-bold tabular-nums ' + (entry.direction === 'in' ? 'text-teal-700' : 'text-slate-900')}>
                  {entry.direction === 'in' ? '+' : '−'}{money(entry.amount)}
                </p>
                <div className="flex items-center gap-1">
                  <button type="button" disabled={busy} aria-label={entry.party + ' düzenle'} title="Düzenle" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" onClick={() => loadEntry(entry,'edit')}><Pencil size={16}/></button>
                  <button type="button" disabled={busy} aria-label={entry.party + ' kopyala'} title="Kopyala" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" onClick={() => loadEntry(entry,'copy')}><Copy size={16}/></button>
                  <button type="button" disabled={busy} aria-label={entry.party + ' sil'} title="Sil" className="rounded-lg p-2 text-red-600 hover:bg-red-50" onClick={() => void removeMovement(entry.id)}><Trash2 size={16}/></button>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">{ledger.length ? 'Bu türde kayıt yok.' : 'Henüz hesap hareketi yok.'}</p>}
      </section>
    </div>
  );
}

function ledgerDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value;
}
