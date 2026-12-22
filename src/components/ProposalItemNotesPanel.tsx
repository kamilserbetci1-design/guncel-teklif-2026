'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, LockKeyhole, Plus, StickyNote, X } from 'lucide-react';
import { stripHtml } from '@/components/RichEditor';
import { ITEM_NOTE_CATEGORIES, ITEM_NOTE_LIMIT, isItemNoteCategory, type ItemNoteCategory, type ProposalItemNote, type ProposalItemNotes } from '@/lib/proposal-item-notes';

const dateTime = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const categoryStyles: Record<ItemNoteCategory, string> = {
  general: 'bg-slate-100 text-slate-700',
  payment: 'bg-amber-100 text-amber-900',
  supplier: 'bg-blue-50 text-blue-800',
  delivery: 'bg-emerald-50 text-emerald-800',
};

async function readResponse<T>(response: Response): Promise<T> {
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'İşlem tamamlanamadı. Lütfen tekrar deneyin.');
  return payload as T;
}

const errorText = (error: unknown) =>
  error instanceof Error && error.name === 'Error' ? error.message : 'Bağlantı kurulamadı. Lütfen tekrar deneyin.';

export default function ProposalItemNotesPanel({ proposalId, itemId, productName, onClose, onNoteSaved }: {
  proposalId: string;
  itemId: string;
  productName: string;
  onClose: () => void;
  onNoteSaved: (count: number) => void;
}) {
  const endpoint = `/api/mutpro/proposal-item-notes?${new URLSearchParams({ teklif: proposalId, satir: itemId })}`;
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<ProposalItemNotes | null>(null);
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<ItemNoteCategory>('general');
  const [loadError, setLoadError] = useState('');
  const [addError, setAddError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState(false);
  const pendingNote = useRef<{ id: string; body: string; category: ItemNoteCategory }>();

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(readResponse<ProposalItemNotes>)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(errorText(error)); });
    return () => controller.abort();
  }, [endpoint, retry]);

  async function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = body.trim();
    if (!data || saving || !value) return;
    setSaving(true);
    setAddError('');
    setAdded(false);
    try {
      if (pendingNote.current?.body !== value || pendingNote.current.category !== category) {
        pendingNote.current = { id: crypto.randomUUID(), body: value, category };
      }
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pendingNote.current),
      });
      const note = await readResponse<ProposalItemNote>(response);
      const notes = [note, ...data.notes.filter(entry => entry.id !== note.id)];
      setData({ ...data, notes });
      onNoteSaved(notes.length);
      setBody('');
      pendingNote.current = undefined;
      setAdded(true);
    } catch (error) {
      setAddError(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="product-notes-title" onClose={onClose}
      onCancel={event => { if (saving) event.preventDefault(); }}
      onClick={event => { if (event.target === event.currentTarget && !saving && !body.trim()) dialog.current?.close(); }}
      className="no-print fixed inset-0 !m-auto h-fit max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50 print:hidden">
      <div className="flex max-h-[90dvh] flex-col">
        <header className="flex shrink-0 items-start gap-3 border-b border-slate-200 bg-slate-50 px-4 py-4 sm:px-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            <StickyNote className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <h2 id="product-notes-title" className="text-lg font-bold leading-tight text-[#040023]">Ürün Notları</h2>
            <p className="break-words text-sm text-slate-700">{stripHtml(productName || data?.productName || '') || 'Ürün'}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-medium">
                <LockKeyhole className="h-3 w-3" aria-hidden="true" /> Yalnızca sana görünür
              </span>
              {data?.proposalNo && <span>{data.proposalNo}</span>}
              {data?.sku && <span>Ürün kodu {data.sku}</span>}
            </div>
          </div>
          <button type="button" aria-label="Kapat" disabled={saving} onClick={() => dialog.current?.close()}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200 disabled:opacity-50">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {loadError && (
            <div className="rounded-xl border border-red-200 bg-white p-5">
              <p role="alert" className="text-sm text-red-700">{loadError}</p>
              <button type="button" onClick={() => setRetry(value => value + 1)} className="mt-3 text-sm font-semibold text-gray-700 underline">Tekrar dene</button>
            </div>
          )}
          {!data && !loadError && <p role="status" className="text-sm text-gray-600">Notlar yükleniyor…</p>}
          {data && (
            <>
              <form onSubmit={addNote} aria-busy={saving} className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="proposal-item-note" className="text-sm font-bold text-slate-900">Yeni not</label>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    Konu
                    <select value={category} disabled={saving} onChange={event => {
                      if (isItemNoteCategory(event.target.value)) setCategory(event.target.value);
                    }} className="rounded-md border border-slate-300 bg-white py-1.5 pl-2 pr-7 text-xs font-semibold text-slate-800">
                      {Object.entries(ITEM_NOTE_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                </div>
                <textarea id="proposal-item-note" value={body} onChange={event => { setBody(event.target.value); setAdded(false); }}
                  rows={3} maxLength={ITEM_NOTE_LIMIT} disabled={saving} required
                  placeholder="Örn. Tedarikçiye 10.000 TL kapora gönderdim. Kalan ödeme teslimatta."
                  className="block w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500 disabled:bg-slate-50" />
                <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                  {added && <p role="status" className="mr-auto inline-flex items-center gap-1 text-sm font-semibold text-emerald-700"><Check className="h-4 w-4" aria-hidden="true" /> Not eklendi.</p>}
                  {addError && <p role="alert" className="mr-auto text-sm text-red-700">{addError}</p>}
                  <button type="submit" disabled={saving || !body.trim()} className="inline-flex items-center gap-2 rounded-lg bg-[#040023] px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
                    <Plus className="h-4 w-4" aria-hidden="true" /> {saving ? 'Kaydediliyor…' : 'Not ekle'}
                  </button>
                </div>
              </form>

              <section aria-labelledby="saved-item-notes">
                <div className="mb-2.5 flex items-center justify-between gap-3">
                  <h3 id="saved-item-notes" className="text-sm font-bold text-slate-900">Not geçmişi</h3>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">{data.notes.length} not</span>
                </div>
                {data.notes.length ? (
                  <ol className="space-y-2">
                    {data.notes.map(note => {
                      const kind = isItemNoteCategory(note.category) ? note.category : 'general';
                      return (
                        <li key={note.id} className="space-y-2 rounded-xl border border-slate-200 bg-white px-3 py-3 sm:px-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${categoryStyles[kind]}`}>{ITEM_NOTE_CATEGORIES[kind]}</span>
                            <time dateTime={note.created_at} className="text-xs tabular-nums text-slate-600">{dateTime.format(new Date(note.created_at))}</time>
                          </div>
                          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-900">{note.body}</p>
                        </li>
                      );
                    })}
                  </ol>
                ) : <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-600">Bu ürün için henüz not yok.</p>}
              </section>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
