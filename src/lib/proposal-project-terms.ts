import type { ProposalProjectTerms } from './types';

export const PROPOSAL_SERVICES = [
  { key: 'installation', label: 'Montaj' },
  { key: 'shipping', label: 'Nakliye' },
  { key: 'setup', label: 'Kurulum' },
] as const;

export const DELIVERY_TIME_LIMIT = 80;

export function proposalConditionLines(terms: ProposalProjectTerms, issueDate: string, validityDate: string) {
  const validThrough = Date.parse(`${validityDate}T00:00:00Z`);
  const issuedOn = Date.parse(`${issueDate}T00:00:00Z`);
  const days = (validThrough - issuedOn) / 86_400_000;
  const lines: string[] = [];

  if (Number.isInteger(days) && days >= 0) {
    lines.push(days === 0
      ? 'Bu teklif yalnızca düzenlendiği gün geçerlidir.'
      : `Bu teklif ${days} gün süreyle geçerlidir.`);
  }
  for (const { key, label } of PROPOSAL_SERVICES) {
    const coverage = terms[key];
    if (coverage) lines.push(`${label} ${coverage === 'included' ? 'dahildir' : 'hariçtir'}.`);
  }
  return lines;
}

export function readProposalProjectTerms(value: unknown): ProposalProjectTerms | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;

  const raw = value as Record<string, unknown>;
  const terms: ProposalProjectTerms = {};
  if (typeof raw.delivery_time === 'string') {
    terms.delivery_time = raw.delivery_time.trim().slice(0, DELIVERY_TIME_LIMIT);
  }
  if (typeof raw.validity_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.validity_date)) {
    const date = new Date(`${raw.validity_date}T00:00:00Z`);
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === raw.validity_date) {
      terms.validity_date = raw.validity_date;
    }
  }
  for (const { key } of PROPOSAL_SERVICES) {
    const coverage = raw[key];
    if (coverage === 'included' || coverage === 'excluded') terms[key] = coverage;
  }
  if (raw.job_tracked === true) terms.job_tracked = true;
  return terms;
}

// Old drafts can still contain the former preset. The project card now provides the date.
export function removePresetValidityCondition(conditions: string) {
  return conditions.replace(/<li>\s*Bu teklif 3 gün süreyle geçerlidir\.\s*<\/li>/gi, '');
}
