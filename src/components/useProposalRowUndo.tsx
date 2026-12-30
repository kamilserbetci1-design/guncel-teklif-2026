'use client';

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Undo2, X } from 'lucide-react';
import type { ProposalItem } from '@/lib/types';

type DeletedRow = {
  item: ProposalItem;
  index: number;
  nextId?: string;
  previousId?: string;
};

export function useProposalRowUndo(items: ProposalItem[], setItems: Dispatch<SetStateAction<ProposalItem[]>>) {
  const [history, setHistory] = useState<DeletedRow[]>([]);
  const last = history[history.length - 1];
  const clearUndo = useCallback(() => setHistory([]), []);

  useEffect(() => {
    if (!last) return;
    const timer = window.setTimeout(clearUndo, 8000);
    return () => window.clearTimeout(timer);
  }, [last, clearUndo]);

  const removeItem = (id: string) => {
    const index = items.findIndex(item => item.id === id);
    if (index < 0) return;
    const deleted = { item: items[index], index, nextId: items[index + 1]?.id, previousId: items[index - 1]?.id };
    setHistory(previous => [...previous.slice(-9), deleted]);
    setItems(rows => rows.filter(row => row.id !== id));
  };

  const restore = () => {
    if (!last) return;
    setItems(rows => {
      if (rows.some(row => row.id === last.item.id)) return rows;
      // Arada düzenlenen satırları koru. Mümkünse eski komşusunun yanına dön.
      const next = rows.findIndex(row => row.id === last.nextId);
      const previous = rows.findIndex(row => row.id === last.previousId);
      const index = next >= 0 ? next : previous >= 0 ? previous + 1 : Math.min(last.index, rows.length);
      return [...rows.slice(0, index), last.item, ...rows.slice(index)];
    });
    setHistory(previous => previous.slice(0, -1));
  };

  const notice = last && (
    <div className="fixed bottom-5 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3 rounded-xl bg-slate-900 py-2 pl-4 pr-2 text-sm text-white shadow-xl print:hidden">
      <div role="status" aria-atomic="true" className="min-w-0 flex-1">
        <div className="font-semibold">{last.item.type === 'section' ? 'Ara başlık silindi' : 'Ürün silindi'}</div>
        <div className="truncate text-xs text-slate-300">{last.item.name}</div>
      </div>
      <button type="button" onClick={restore} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-2 font-semibold text-slate-900 hover:bg-orange-50 focus-visible:ring-2 focus-visible:ring-orange-400">
        <Undo2 className="h-4 w-4" aria-hidden="true" /> Geri al
      </button>
      <button type="button" onClick={clearUndo} aria-label="Bildirimi kapat" className="rounded-lg p-2 text-slate-300 hover:bg-slate-700 hover:text-white">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );

  return { removeItem, clearUndo, notice };
}
