'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LockKeyhole, Plus, StickyNote, X } from 'lucide-react';
import { stripHtml } from '@/components/RichEditor';
import { ITEM_NOTE_LIMIT, type ProposalItemNote, type ProposalItemNotes } from '@/lib/proposal-item-notes';

const dateTime = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });

async function readResponse<T>(response: Response): Promise<T> {
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'İşlem tamamlanamadı. Lütfen tekrar deneyin.');
  return payload as T;
}

const errorText = (error: unknown) =>
  error instanceof Error && error.name === 'Error' ? error.message : 'Bağlantı kurulamadı. Lütfen tekrar deneyin.';

export default function ProposalItemNotesPanel({ proposalId, itemId, productName, onClose }: {
  proposalId: string;
  itemId: string;
  productName: string;
  onClose: () => void;
}) {
  const endpoint = `/api/mutpro/proposal-item-notes?${new URLSearchParams({ teklif: proposalId, satir: itemId })}`;
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<ProposalItemNotes | null>(null);
  const [body, setBody] = useState('');
  const [loadError, setLoadError] = useState('');
  const [addError, setAddError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState(false);
  const pendingNote = useRef<{ id: string; body: string }>();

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
      if (pendingNote.current?.body !== value) pendingNote.current = { id: crypto.randomUUID(), body: value };
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pendingNote.current),
      });
      const note = await readResponse<ProposalItemNote>(response);
      setData(current => current && { ...current, notes: [note, ...current.notes.filter(entry => entry.id !== note.id)] });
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
      className="no-print w-[calc(100%-2rem)] max-w-xl max-h-[90dvh] overflow-hidden rounded-2xl bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-black/50 print:hidden">
      <div className="flex max-h-[90dvh] flex-col">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 bg-gray-50 px-5 py-4">
          <div className="min-w-0">
            <h2 id="product-notes-title" className="font-extrabold text-gray-900">Ürün Notları</h2>
            <p className="mt-0.5 break-words text-sm text-gray-600">{stripHtml(productName || data?.productName || '') || 'Ürün'}</p>
          </div>
          <button type="button" aria-label="Kapat" disabled={saving} onClick={() => dialog.current?.close()}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200 disabled:opacity-50">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
            <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" /> Yalnızca sana görünür
          </p>

          {loadError && (
            <div className="rounded-xl border border-red-200 bg-white p-5">
              <p role="alert" className="text-sm text-red-700">{loadError}</p>
              <button type="button" onClick={() => setRetry(value => value + 1)} className="mt-3 text-sm font-semibold text-gray-700 underline">Tekrar dene</button>
            </div>
          )}
          {!data && !loadError && <p role="status" className="text-sm text-gray-600">Notlar yükleniyor…</p>}
          {data && (
            <>
              <form onSubmit={addNote} aria-busy={saving}>
                <label htmlFor="proposal-item-note" className="mb-2 block text-sm font-bold text-gray-800">Yeni not</label>
                <textarea id="proposal-item-note" value={body} onChange={event => { setBody(event.target.value); setAdded(false); }}
                  rows={4} maxLength={ITEM_NOTE_LIMIT} disabled={saving} required
                  placeholder="Örn. Tedarikçiye 10.000 TL kapora gönderdim. Kalan ödeme teslimatta."
                  className="block w-full resize-y rounded-lg border border-gray-300 px-3 py-2.5 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500 disabled:bg-gray-50" />
                <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                  {added && <p role="status" className="mr-auto text-sm font-semibold text-green-700">Not eklendi.</p>}
                  {addError && <p role="alert" className="mr-auto text-sm text-red-700">{addError}</p>}
                  <button type="submit" disabled={saving || !body.trim()} className="inline-flex items-center gap-2 rounded-lg bg-[#040023] px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
                    <Plus className="h-4 w-4" aria-hidden="true" /> {saving ? 'Kaydediliyor…' : 'Not ekle'}
                  </button>
                </div>
              </form>

              <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm" aria-labelledby="saved-item-notes">
                <h2 id="saved-item-notes" className="flex items-center gap-2 px-5 py-4 text-sm font-bold text-gray-800">
                  <StickyNote className="h-4 w-4 text-orange-600" aria-hidden="true" /> Eklenen notlar
                </h2>
                {data.notes.length ? (
                  <ol className="divide-y divide-gray-100 border-t border-gray-100">
                    {data.notes.map(note => (
                      <li key={note.id} className="space-y-1.5 px-5 py-4">
                        <time dateTime={note.created_at} className="text-xs text-gray-600">{dateTime.format(new Date(note.created_at))}</time>
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-900">{note.body}</p>
                      </li>
                    ))}
                  </ol>
                ) : <p className="border-t border-gray-100 px-5 py-4 text-sm text-gray-600">Bu ürün için henüz not yok.</p>}
              </section>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
