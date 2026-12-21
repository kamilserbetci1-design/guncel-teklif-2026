'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { ArrowLeft, ChevronRight, Package, Plus, Search, X } from 'lucide-react';
import { stripHtml } from '@/components/RichEditor';
import { getBrand } from '@/lib/brands';
import { cafeMarktProxiedImage } from '@/lib/cafemarkt-catalog';
import { foldedIncludes } from '@/lib/product-search';
import { compareProposalHistory } from '@/lib/proposal-history-order';
import type { Proposal, ProposalItem } from '@/lib/types';

type Props = {
  proposals: Proposal[];
  currentId: string | null;
  onAdd: (items: ProposalItem[], sourceQuoteCurrency: string) => void;
  onClose: () => void;
};

type Source = { id: string; title: string; detail: string; currency: string; items: ProposalItem[] };

export default function ProposalItemPicker({ proposals, currentId, onAdd, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<Source | null>(null);
  const [selected, setSelected] = useState<number[]>([]);

  const sources = useMemo(() => proposals
    .filter(p => String(p.id) !== currentId && Array.isArray(p.items))
    .sort(compareProposalHistory)
    .flatMap(p => {
      const items = p.items.filter(item => item && item.type !== 'section' && String(item.name ?? '').trim());
      if (!items.length) return [];
      const project = stripHtml(String(p.project_name || ''));
      const customer = stripHtml(String(p.customer_name || ''));
      const detail = [customer !== project && customer, p.proposal_no, p.proposal_date, getBrand(p.brand_id).name].filter(Boolean).join(' · ');
      return [{ id: String(p.id), title: project || customer || p.proposal_no || 'İsimsiz teklif', detail, currency: p.currency, items }];
    }), [proposals, currentId]);
  const visibleSources = useMemo(() => sources.filter(p => foldedIncludes(`${p.title} ${p.detail}`, query)), [sources, query]);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
    if (source) backButton.current?.focus();
    else searchInput.current?.focus();
  }, [source]);

  const openSource = (next: Source | null) => {
    setSource(next);
    setSelected([]);
  };

  const addSelected = () => {
    if (!source) return;
    const items = source.items.filter((_, index) => selected.includes(index));
    if (!items.length) return;
    onAdd(items, source.currency);
    dialog.current?.close();
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="proposal-item-picker-title"
      className="w-[calc(100%-2rem)] max-w-2xl max-h-[85dvh] overflow-hidden rounded-2xl border border-gray-200 bg-white text-gray-900 shadow-2xl backdrop:bg-slate-950/50">
      <div className="flex max-h-[85dvh] flex-col">
        <header className="shrink-0 border-b border-gray-200 px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <h2 id="proposal-item-picker-title" className="text-lg font-bold">Tekliften Ürün Ekle</h2>
            <button type="button" aria-label="Kapat" onClick={() => dialog.current?.close()}
              className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900">
              <X className="h-5 w-5" />
            </button>
          </div>
          {source ? (
            <div className="mt-3">
              <button ref={backButton} type="button" onClick={() => openSource(null)}
                className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline">
                <ArrowLeft className="h-4 w-4" /> Tekliflere dön
              </button>
              <p className="break-words font-bold">{source.title}</p>
              <p className="mt-0.5 break-words text-xs text-gray-600">{source.detail}</p>
            </div>
          ) : (
            <label className="mt-3 flex items-center gap-2 rounded-lg border border-gray-300 px-3 text-gray-500 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500">
              <Search className="h-4 w-4 shrink-0" />
              <input ref={searchInput} value={query} onChange={e => {
                setQuery(e.target.value);
                if (list.current) list.current.scrollTop = 0;
              }} aria-label="Teklif ara" placeholder="Teklif no, müşteri veya proje ara" className="min-w-0 flex-1 py-2.5 text-sm text-gray-900 outline-none" />
            </label>
          )}
        </header>

        <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
          {source ? (
            <fieldset>
              <legend className="sr-only">Aktarılacak ürünler</legend>
              <label className="mb-3 flex cursor-pointer items-center gap-3 text-sm font-semibold text-gray-700">
                <input type="checkbox" checked={selected.length === source.items.length} ref={input => {
                  if (input) input.indeterminate = selected.length > 0 && selected.length < source.items.length;
                }} onChange={e => setSelected(e.target.checked ? source.items.map((_, index) => index) : [])} className="h-4 w-4 accent-blue-700" /> Tüm ürünleri seç
              </label>
              <div className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                {source.items.map((item, index) => (
                  <label key={index} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-gray-50">
                    <input type="checkbox" checked={selected.includes(index)} onChange={e => {
                      const checked = e.target.checked;
                      setSelected(prev => checked ? [...prev, index] : prev.filter(value => value !== index));
                    }} className="h-4 w-4 shrink-0 accent-blue-700" />
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-gray-200 bg-white text-gray-400">
                      {item.image ? <Image src={cafeMarktProxiedImage(item.image)} alt="" width={40} height={40} unoptimized className="h-full w-full object-contain" /> : <Package className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 flex-1 break-words text-sm font-semibold">
                      {stripHtml(String(item.name)) || String(item.name)}
                      {item.sku && <span className="mt-0.5 block text-xs font-normal text-gray-500">{item.sku}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-gray-600">{Number(item.quantity) || 1} adet</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : visibleSources.length ? (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
              {visibleSources.map(p => (
                <li key={p.id}>
                  <button type="button" onClick={() => openSource(p)} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-gray-50">
                    <span className="min-w-0 flex-1 break-words">
                      <span className="block text-sm font-bold">{p.title}</span>
                      <span className="mt-0.5 block text-xs text-gray-600">{p.detail}</span>
                    </span>
                    <span className="shrink-0 text-xs text-gray-600">{p.items.length} ürün</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-gray-600">{query.trim() ? 'Aramana uygun teklif bulunamadı.' : 'Ürün içeren başka bir teklif bulunamadı.'}</p>
          )}
        </div>

        {source && (
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-3 sm:px-6">
            <p role="status" className="text-sm text-gray-600">{selected.length} ürün seçildi</p>
            <button type="button" onClick={addSelected} disabled={!selected.length}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
              <Plus className="h-4 w-4" /> Seçilenleri Ekle
            </button>
          </footer>
        )}
      </div>
    </dialog>
  );
}
