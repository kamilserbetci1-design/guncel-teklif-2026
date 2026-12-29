import { useState } from 'react';
import { Check, ChevronDown, Pencil, Plus, X } from 'lucide-react';
import { formatCurrency } from '@/lib/helpers';
import type { ProposalExpense } from '@/lib/types';

interface Props {
  sales: number;
  productCost: number;
  symbol: string;
  rate: number;
  expenses: ProposalExpense[];
  onChange: (rows: ProposalExpense[]) => void;
}

// Birim fiyatlar gibi giderleri de TL sakla, teklifte seçilen para biriminde göster.
export default function ProposalProfitPanel({ sales, productCost, symbol, rate, expenses, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [activeRow, setActiveRow] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const toCents = (amountTry: number) => rate > 0 ? Math.round(amountTry * 100 / rate) : 0;
  const expenseCents = expenses.reduce((sum, row) => sum + toCents(row.amount_try), 0);
  const salesCents = Math.round(sales * 100);
  const costCents = toCents(productCost);
  const profitCents = salesCents - costCents - expenseCents;
  const margin = salesCents > 0 ? 100 * profitCents / salesCents : 0;
  const money = (cents: number) => formatCurrency(cents / 100, symbol);

  const update = (id: string, patch: Partial<ProposalExpense>) => {
    onChange(expenses.map(row => row.id === id ? { ...row, ...patch } : row));
  };

  const addExpense = () => {
    const id = crypto.randomUUID();
    setActiveRow(id);
    onChange([...expenses, { id, label: '', amount_try: 0 }]);
  };

  const editAmount = (id: string, text: string) => {
    const raw = text.trim();
    if (!/^(?:\d{1,3}(?:\.\d{3})+|\d*)(?:[,.]\d{0,2})?$/.test(raw)) return;
    const amount = Number(raw.replace(/\.(?=\d{3}(?:[.,]|$))/g, '').replace(',', '.')) || 0;
    if (!Number.isSafeInteger(Math.round(amount * rate * 100))) return;
    setEditing({ id, text: raw });
    update(id, { amount_try: Math.round(amount * 100) / 100 * rate });
  };

  return (
    <div className="no-print w-full lg:w-[22rem] max-w-full self-start overflow-hidden rounded-xl border border-orange-200 bg-orange-50 shadow-sm">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-orange-100/70">
        <span className="text-sm font-bold text-orange-800">Kâr Analizi</span>
        <ChevronDown className={`h-4 w-4 text-orange-700 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-orange-200 px-4 pb-4 pt-3 text-sm tabular-nums">
          <div className="flex justify-between gap-2"><span className="text-gray-600">Satış Toplamı:</span><b>{money(salesCents)}</b></div>
          <div className="flex justify-between gap-2"><span className="text-gray-600">Maliyet:</span><b>{money(costCents)}</b></div>
          <div role="group" aria-label="Ek giderler" className="space-y-2 border-t border-orange-200/70 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-orange-900">Ek Giderler</span>
              <button type="button" disabled={rate <= 0}
                onClick={addExpense}
                className="inline-flex items-center gap-1 text-xs font-bold text-orange-800 hover:underline disabled:opacity-50">
                <Plus size={14} aria-hidden="true" /> Gider ekle
              </button>
            </div>
            {expenses.map((row, index) => {
              const amount = toCents(row.amount_try) / 100;
              const complete = !!row.label.trim() && row.amount_try > 0;
              const editable = activeRow === row.id || !complete;
              return (
                <div key={row.id} className="flex items-center gap-1"
                  onBlur={e => {
                    if (!e.currentTarget.contains(e.relatedTarget)) setActiveRow(null);
                  }}>
                  {editable ? (
                    <>
                      <input type="text" autoFocus={activeRow === row.id}
                        onFocus={() => setActiveRow(row.id)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.currentTarget.parentElement?.querySelector<HTMLInputElement>('input[inputmode="decimal"]')?.focus();
                          }
                        }} aria-label={`${index + 1}. gider adı`} maxLength={120}
                        placeholder={index === 0 ? 'Kargo' : index === 1 ? 'Banka kesintisi' : 'Gider adı'}
                        value={row.label} onChange={e => update(row.id, { label: e.target.value })}
                        className="h-9 w-0 min-w-0 flex-1 rounded-md border border-orange-200 bg-white px-2 text-gray-900 outline-none focus:border-orange-500" />
                      <label className="flex h-9 w-[40%] items-center gap-1 rounded-md border border-orange-200 bg-white px-2 focus-within:border-orange-500">
                      <span className="text-xs text-gray-500">{symbol}</span>
                      <input type="text" inputMode="decimal" placeholder="0,00" disabled={rate <= 0}
                          aria-label={`${index + 1}. gider tutarı (${symbol})`}
                          value={editing?.id === row.id ? editing.text : amount ? amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 }) : ''}
                          onFocus={e => { setActiveRow(row.id); e.currentTarget.select(); }}
                          onChange={e => editAmount(row.id, e.target.value)}
                          onBlur={() => setEditing(null)}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
                          className="min-w-0 flex-1 bg-transparent text-right font-semibold text-gray-900 outline-none" />
                      </label>
                      <button type="button" aria-label={`${index + 1}. gideri onayla`} title="Onayla" disabled={!complete}
                        onClick={() => setActiveRow(null)}
                        className="rounded p-1 text-emerald-700 hover:bg-emerald-50 disabled:opacity-30">
                        <Check size={15} />
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setActiveRow(row.id)}
                      aria-label={`${index + 1}. gideri düzenle: ${row.label}`} title="Gideri düzenle"
                      className="group flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left text-gray-700 hover:bg-orange-100/80">
                      <span className="min-w-0 flex-1 break-words">{row.label}</span>
                      <b className="shrink-0 text-gray-900">{money(toCents(row.amount_try))}</b>
                      <Pencil size={13} className="mx-1 shrink-0 text-gray-400 group-hover:text-orange-700" />
                    </button>
                  )}
                  <button type="button" aria-label={`${index + 1}. gideri sil`} title="Gideri sil"
                    onClick={() => onChange(expenses.filter(item => item.id !== row.id))}
                    className="rounded p-1 text-gray-500 hover:bg-red-50 hover:text-red-600">
                    <X size={15} />
                  </button>
                </div>
              );
            })}
            {expenses.length > 0 && (
              <div className="flex justify-between gap-2 text-xs text-orange-900">
                <span>Ek gider toplamı</span><b>{money(expenseCents)}</b>
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg bg-orange-100 p-2">
            <span className="font-bold text-orange-900">Net Kâr:</span>
            <span className={`text-lg font-bold ${profitCents > 0 ? 'text-green-700' : 'text-red-700'}`}>{money(profitCents)}</span>
          </div>
          <div className="flex justify-between"><span className="text-gray-500">Marj:</span>
            <span className={`font-bold ${margin < 0 ? 'text-red-700' : margin >= 20 ? 'text-green-600' : 'text-orange-600'}`}>%{margin.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
          </div>
        </div>
      )}
    </div>
  );
}
