'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, LockKeyhole, PenLine, Plus, StickyNote, Trash2, X } from 'lucide-react';
import { stripHtml } from '@/components/RichEditor';
import { ITEM_NOTE_CATEGORIES, ITEM_NOTE_LIMIT, isItemNoteCategory, isItemNoteDay, itemNoteDate, itemNoteDay, proposalItemNotesUrl, readItemNotesResponse, sortItemNotes, type createProposalItemNotesCache, type ItemNoteCategory, type ProposalItemNote, type ProposalItemNotes } from '@/lib/proposal-item-notes';

const dateTime = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const calendarDate = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeZone: 'Europe/Istanbul' });
const categoryStyles: Record<ItemNoteCategory, string> = {
  general: 'bg-slate-100 text-slate-700',
  payment: 'bg-amber-100 text-amber-900',
  supplier: 'bg-blue-50 text-blue-800',
  delivery: 'bg-emerald-50 text-emerald-800',
};

const errorText = (error: unknown) =>
  error instanceof Error && error.name === 'Error' ? error.message : 'Bağlantı kurulamadı. Lütfen tekrar deneyin.';

export default function ProposalItemNotesPanel({ proposalId, itemId, productName, sku, proposalNo, notesCache, onClose, onNoteCountChanged }: {
  proposalId: string;
  itemId: string;
  productName: string;
  sku: string;
  proposalNo: string;
  notesCache: ReturnType<typeof createProposalItemNotesCache>;
  onClose: () => void;
  onNoteCountChanged: (count: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState(() => notesCache.peek(itemId));
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<ItemNoteCategory>('general');
  const [noteDate, setNoteDate] = useState(itemNoteDay);
  const [editingNote, setEditingNote] = useState<ProposalItemNote | null>(null);
  const [loadError, setLoadError] = useState('');
  const [addError, setAddError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');
  const pendingNote = useRef<{ id: string; body: string; category: ItemNoteCategory; date: string }>();
  const addDraft = useRef<{ body: string; category: ItemNoteCategory; date: string }>();
  const composer = useRef<HTMLTextAreaElement>(null);
  const busy = saving || deleting;
  const endpoint = proposalItemNotesUrl(proposalId, itemId);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    setLoadError('');
    notesCache.load(itemId, retry > 0)
      .then(result => { if (active) setData(result); })
      .catch(error => { if (active) setLoadError(errorText(error)); });
    return () => { active = false; };
  }, [itemId, notesCache, retry]);

  function startEdit(note: ProposalItemNote) {
    addDraft.current = { body, category, date: noteDate };
    setEditingNote(note);
    setBody(note.body);
    setCategory(note.category ?? 'general');
    setNoteDate(itemNoteDate(note));
    setAddError('');
    setSavedMessage('');
    composer.current?.scrollIntoView({ block: 'nearest' });
    composer.current?.focus({ preventScroll: true });
  }

  function resetComposer() {
    const draft = editingNote ? addDraft.current : undefined;
    setEditingNote(null);
    setBody(draft?.body ?? '');
    setCategory(draft?.category ?? category);
    setNoteDate(draft?.date ?? itemNoteDay());
    addDraft.current = undefined;
    setAddError('');
  }

  function storeNotes(updated: ProposalItemNotes) {
    notesCache.store(itemId, updated);
    setData(updated);
    onNoteCountChanged(updated.notes.length);
  }

  async function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = body.trim();
    if (!data || busy || !value || !isItemNoteDay(noteDate)) return;
    setSaving(true);
    setAddError('');
    setSavedMessage('');
    try {
      if (!editingNote && (pendingNote.current?.body !== value || pendingNote.current.category !== category || pendingNote.current.date !== noteDate)) {
        pendingNote.current = { id: crypto.randomUUID(), body: value, category, date: noteDate };
      }
      const response = await fetch(endpoint, {
        method: editingNote ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingNote?.id ?? pendingNote.current?.id,
          body: value, category, note_date: noteDate,
          expectedVersion: editingNote && (editingNote.updated_at ?? editingNote.created_at),
        }),
      });
      if (response.status === 409) {
        void notesCache.load(itemId, true).then(setData).catch(() => {});
      }
      const note = await readItemNotesResponse<ProposalItemNote>(response);
      const latest = notesCache.peek(itemId) ?? data;
      const notes = sortItemNotes([note, ...latest.notes.filter(entry => entry.id !== note.id)]);
      storeNotes({ ...latest, notes });
      if (!editingNote) pendingNote.current = undefined;
      setSavedMessage(editingNote ? 'Not güncellendi.' : 'Not eklendi.');
      resetComposer();
    } catch (error) {
      setAddError(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  async function deleteNote(note: ProposalItemNote) {
    if (!data || busy) return;
    setDeleting(true);
    setDeleteError('');
    setSavedMessage('');
    try {
      const response = await fetch(endpoint, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: note.id, expectedVersion: note.updated_at ?? note.created_at }),
      });
      if (response.status === 409) {
        void notesCache.load(itemId, true).then(storeNotes).catch(() => {});
      }
      await readItemNotesResponse<{ ok: true }>(response);
      const latest = notesCache.peek(itemId) ?? data;
      storeNotes({ ...latest, notes: latest.notes.filter(entry => entry.id !== note.id) });
      setDeleteId(null);
      setSavedMessage('Not silindi.');
    } catch (error) {
      setDeleteError(errorText(error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="product-notes-title" onClose={onClose}
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClick={event => { if (event.target === event.currentTarget && !busy && !body.trim()) dialog.current?.close(); }}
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
              {(proposalNo || data?.proposalNo) && <span>{proposalNo || data?.proposalNo}</span>}
              {(sku || data?.sku) && <span>Ürün kodu {sku || data?.sku}</span>}
            </div>
          </div>
          <button type="button" aria-label="Kapat" disabled={busy} onClick={() => dialog.current?.close()}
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
          <form onSubmit={saveNote} aria-busy={saving} className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="proposal-item-note" className="text-sm font-bold text-slate-900">{editingNote ? 'Notu düzenle' : 'Yeni not'}</label>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  Tarih
                  <input type="date" required max="9999-12-31" value={noteDate} disabled={saving}
                    onChange={event => { setNoteDate(event.target.value); setSavedMessage(''); }}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800" />
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  Konu
                  <select value={category} disabled={saving} onChange={event => {
                    if (isItemNoteCategory(event.target.value)) setCategory(event.target.value);
                  }} className="rounded-md border border-slate-300 bg-white py-1.5 pl-2 pr-7 text-xs font-semibold text-slate-800">
                    {Object.entries(ITEM_NOTE_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              </div>
            </div>
            <textarea ref={composer} id="proposal-item-note" value={body} onChange={event => { setBody(event.target.value); setSavedMessage(''); }}
              rows={3} maxLength={ITEM_NOTE_LIMIT} disabled={saving} required
              placeholder="Örn. Tedarikçiye 10.000 TL kapora gönderdim. Kalan ödeme teslimatta."
              className="block w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500 disabled:bg-slate-50" />
            <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
              {savedMessage && <p role="status" className="mr-auto inline-flex items-center gap-1 text-sm font-semibold text-emerald-700"><Check className="h-4 w-4" aria-hidden="true" /> {savedMessage}</p>}
              {addError && <p role="alert" className="mr-auto text-sm text-red-700">{addError}</p>}
              {editingNote && <button type="button" onClick={resetComposer} disabled={saving} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200">Vazgeç</button>}
              <button type="submit" disabled={busy || !data || !body.trim() || !isItemNoteDay(noteDate)} className="inline-flex items-center gap-2 rounded-lg bg-[#040023] px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
                {editingNote ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                {saving ? 'Kaydediliyor…' : editingNote ? 'Değişiklikleri kaydet' : 'Not ekle'}
              </button>
            </div>
          </form>

          {!data && !loadError && <p role="status" className="text-sm text-gray-600">Not geçmişi yükleniyor…</p>}
          {data && (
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
                          <div className="flex flex-wrap items-center gap-2">
                            <time dateTime={note.note_date ?? note.created_at} className="text-xs tabular-nums text-slate-600">
                              {note.note_date ? calendarDate.format(new Date(`${note.note_date}T12:00:00Z`)) : dateTime.format(new Date(note.created_at))}
                            </time>
                            <button type="button" onClick={() => startEdit(note)} disabled={busy || !!editingNote || deleteId !== null} title="Notu düzenle"
                              className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">
                              <PenLine className="h-3.5 w-3.5" aria-hidden="true" /> Düzenle
                            </button>
                            <button type="button" onClick={() => { setDeleteId(note.id); setDeleteError(''); }}
                              disabled={busy || !!editingNote} title="Notu sil"
                              className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Sil
                            </button>
                          </div>
                        </div>
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-900">{note.body}</p>
                        {deleteId === note.id && (
                          <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-medium text-red-900">Bu not silinsin mi?</p>
                              <div className="flex items-center gap-2">
                                <button type="button" onClick={() => setDeleteId(null)} disabled={deleting} className="rounded px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white">Vazgeç</button>
                                <button type="button" onClick={() => { void deleteNote(note); }} disabled={deleting} className="rounded bg-red-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50">
                                  {deleting ? 'Siliniyor…' : 'Notu sil'}
                                </button>
                              </div>
                            </div>
                            {deleteError && <p role="alert" className="text-xs text-red-800">{deleteError}</p>}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              ) : <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-600">Bu ürün için henüz not yok.</p>}
            </section>
          )}
        </div>
      </div>
    </dialog>
  );
}
