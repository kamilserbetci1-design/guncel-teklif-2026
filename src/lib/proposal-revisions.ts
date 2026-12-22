import type { Proposal, ProposalItem } from '@/lib/types';
import { foldSearchText } from '@/lib/product-search';
import { compareProposalHistory } from '@/lib/proposal-history-order';

export function baseProposalNo(no: string) {
  return String(no || '').trim().replace(/\/R\d*$/i, '').trim();
}

export function proposalRevision(no: string) {
  const m = String(no || '').trim().match(/\/R(\d+)$/i);
  return m ? Math.max(1, Number(m[1]) || 1) : 1;
}

export function formatRevisionNo(base: string, revision: number) {
  const b = baseProposalNo(base);
  if (!b) return b;
  return revision > 1 ? `${b}/R${revision}` : b;
}

export function nextRevisionNo(currentNo: string, proposals: Proposal[]) {
  const base = baseProposalNo(currentNo);
  let max = 1;
  for (const p of proposals) {
    if (baseProposalNo(p.proposal_no) === base) {
      max = Math.max(max, proposalRevision(p.proposal_no));
    }
  }
  return formatRevisionNo(base, max + 1);
}

export function cloneProposalItems(items: ProposalItem[] | undefined): ProposalItem[] {
  return (items || []).map((item) => ({
    ...item,
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  }));
}

const plainName = (value: string) =>
  String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function proposalMatchesCustomer(p: Proposal, c: { name: string; phone?: string }) {
  const aName = foldSearchText(plainName(p.customer_name || ''));
  const bName = foldSearchText(plainName(c.name || ''));
  const aPhone = String(p.customer_phone || '').replace(/\D/g, '');
  const bPhone = String(c.phone || '').replace(/\D/g, '');
  if (bName && aName === bName) return true;
  if (bPhone.length >= 7 && aPhone === bPhone) return true;
  return false;
}

export function lastProposalForCustomer(
  proposals: Proposal[],
  brandId: string,
  c: { name: string; phone?: string }
) {
  return (
    proposals
      .filter((p) => p.brand_id === brandId && proposalMatchesCustomer(p, c))
      .sort((a, b) => {
        const da = a.updated_at || a.created_at || a.proposal_date || '';
        const db = b.updated_at || b.created_at || b.proposal_date || '';
        if (da !== db) return db.localeCompare(da);
        return String(b.id).localeCompare(String(a.id));
      })[0] || null
  );
}

function revisionGroupKey(proposal: Proposal) {
  const number = baseProposalNo(proposal.proposal_no).toUpperCase();
  const customer = foldSearchText(plainName(proposal.customer_name));
  const phone = String(proposal.customer_phone || '').replace(/\D/g, '');
  const project = foldSearchText(plainName(proposal.project_name));
  // Older records only have a short offer number, which can be reused.
  const identity = customer ? ['customer', customer]
    : phone.length >= 7 ? ['phone', phone.slice(-10)]
    : project ? ['project', project]
    : ['id', proposal.id];
  return JSON.stringify(number ? [proposal.brand_id, number, ...identity] : [proposal.brand_id, proposal.id]);
}

function splitAmbiguousRevisions(items: Proposal[]) {
  const hasUniqueRevisions = (proposals: Proposal[]) =>
    new Set(proposals.map(p => proposalRevision(p.proposal_no))).size === proposals.length;
  if (hasUniqueRevisions(items)) return [items];

  const projects = new Map<string, Proposal[]>();
  for (const item of items) {
    const project = foldSearchText(plainName(item.project_name));
    const group = projects.get(project) ?? [];
    group.push(item);
    projects.set(project, group);
  }
  return Array.from(projects, ([project, group]) =>
    project && hasUniqueRevisions(group) ? [group] : group.map(item => [item])
  ).flat();
}

export function groupProposalsByRevision(list: Proposal[], includes?: (proposal: Proposal) => boolean) {
  const matches = new Map<string, Proposal[]>();
  for (const proposal of list) {
    const key = revisionGroupKey(proposal);
    const group = matches.get(key) ?? [];
    group.push(proposal);
    matches.set(key, group);
  }
  return Array.from(matches, ([key, items]) =>
    splitAmbiguousRevisions(items).flatMap((group) => {
      // Resolve duplicate numbers before filters hide the records that distinguish them.
      const visible = includes ? group.filter(includes) : group;
      if (visible.length === 0) return [];
      const revisions = [...visible].sort((a, b) =>
        proposalRevision(b.proposal_no) - proposalRevision(a.proposal_no) || compareProposalHistory(a, b)
      );
      // A separated record needs its own key so opening a group affects only that card.
      const groupKey = group.length === items.length ? key : JSON.stringify([key, group[0].id]);
      return [{ key: groupKey, latest: revisions[0], revisions }];
    })
  ).flat().sort((a, b) => compareProposalHistory(a.latest, b.latest));
}
