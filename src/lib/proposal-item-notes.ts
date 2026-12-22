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
