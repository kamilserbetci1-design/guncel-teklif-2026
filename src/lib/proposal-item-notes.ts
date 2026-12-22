export const ITEM_NOTE_LIMIT = 2000;

export const ITEM_NOTE_CATEGORIES = {
  general: 'Genel',
  payment: 'Ödeme',
  supplier: 'Tedarik',
  delivery: 'Teslimat',
} as const;

export type ItemNoteCategory = keyof typeof ITEM_NOTE_CATEGORIES;

export function isItemNoteCategory(value: unknown): value is ItemNoteCategory {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ITEM_NOTE_CATEGORIES, value);
}

export type ProposalItemNote = {
  id: string;
  body: string;
  created_at: string;
  category?: ItemNoteCategory;
  note_date?: string;
  updated_at?: string;
};

const noteCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function itemNoteDay(date = new Date()) {
  const parts = noteCalendar.formatToParts(date);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value.padStart(type === 'year' ? 4 : 2, '0')).join('-');
}

export function isItemNoteDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function itemNoteDate(note: ProposalItemNote) {
  return note.note_date ?? itemNoteDay(new Date(note.created_at));
}

export function sortItemNotes(notes: ProposalItemNote[]) {
  return notes.sort((a, b) => itemNoteDate(b).localeCompare(itemNoteDate(a))
    || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
}

export type ProposalItemNotes = {
  proposalNo: string;
  productName: string;
  sku: string;
  notes: ProposalItemNote[];
};

export type ProposalItemNoteCounts = { itemId: string; count: number }[];

export function proposalItemNotesUrl(proposalId: string, itemId?: string) {
  const params = new URLSearchParams({ teklif: proposalId });
  if (itemId) params.set('satir', itemId);
  return `/api/mutpro/proposal-item-notes?${params}`;
}

export async function readItemNotesResponse<T>(response: Response): Promise<T> {
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'İşlem tamamlanamadı. Lütfen tekrar deneyin.');
  return payload as T;
}

type CachedNotes = {
  data?: ProposalItemNotes;
  loadedAt: number;
  pending?: Promise<ProposalItemNotes>;
};

export function createProposalItemNotesCache(proposalId: string | null) {
  const entries = new Map<string, CachedNotes>();
  return {
    peek: (itemId: string) => entries.get(itemId)?.data,
    load(itemId: string, refresh = false): Promise<ProposalItemNotes> {
      const entry = entries.get(itemId) ?? { loadedAt: 0 };
      if (entry.pending) return entry.pending;
      if (entry.data && !refresh && Date.now() - entry.loadedAt < 60_000) return Promise.resolve(entry.data);
      if (!proposalId) return Promise.reject(new Error('Teklif bilgisi gerekli.'));
      const previous = entry.data;
      entry.pending = fetch(proposalItemNotesUrl(proposalId, itemId), { cache: 'no-store' })
        .then(readItemNotesResponse<ProposalItemNotes>)
        .then(data => {
          // A slower response can finish after a new note has already been saved.
          if (entry.data !== previous && entry.data) return entry.data;
          entry.data = data;
          entry.loadedAt = Date.now();
          return data;
        })
        .finally(() => { entry.pending = undefined; });
      entries.set(itemId, entry);
      return entry.pending;
    },
    store(itemId: string, data: ProposalItemNotes) {
      const entry = entries.get(itemId) ?? { loadedAt: 0 };
      entry.data = data;
      entry.loadedAt = Date.now();
      entries.set(itemId, entry);
    },
  };
}
