import type { Proposal } from '@/lib/types';

export function proposalDateKey(value: string) {
  const date = String(value || '').trim();
  const local = date.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  const iso = local
    ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}`
    : date.match(/^\d{4}-\d{2}-\d{2}(?=$|T|\s)/)?.[0];
  if (!iso) return '';
  const timestamp = Date.parse(iso);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().startsWith(iso) ? iso : '';
}

function creationTime(proposal: Proposal) {
  const createdAt = Date.parse(proposal.created_at || '');
  if (Number.isFinite(createdAt)) return createdAt;
  return Number(String(proposal.id).match(/(?:^|-)(\d{13})(?:-|$)/)?.[1]) || 0;
}

function historyDate(proposal: Proposal) {
  const date = proposalDateKey(proposal.proposal_date);
  const created = creationTime(proposal);
  return date || (created ? new Date(created).toISOString().slice(0, 10) : '');
}

export function compareProposalHistory(a: Proposal, b: Proposal) {
  return historyDate(b).localeCompare(historyDate(a))
    || creationTime(b) - creationTime(a)
    || String(b.id).localeCompare(String(a.id));
}
