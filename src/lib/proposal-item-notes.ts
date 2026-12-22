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
};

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
