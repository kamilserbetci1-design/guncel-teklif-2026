export const ITEM_NOTE_LIMIT = 2000;

export type ProposalItemNote = {
  id: string;
  body: string;
  created_at: string;
};

export type ProposalItemNotes = {
  proposalNo: string;
  productName: string;
  sku: string;
  notes: ProposalItemNote[];
};
