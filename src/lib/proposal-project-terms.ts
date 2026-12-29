import type { JobLedgerEntry, ProposalExpense, ProposalProjectTerms } from './types';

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
  if (raw.document_type === 'quote' || raw.document_type === 'proforma') terms.document_type = raw.document_type;
  if (typeof raw.compact_mode === 'boolean') terms.compact_mode = raw.compact_mode;
  if (typeof raw.hide_prices === 'boolean') terms.hide_prices = raw.hide_prices;
  if (typeof raw.show_installment === 'boolean') terms.show_installment = raw.show_installment;
  if (typeof raw.installment_count === 'number' && Number.isInteger(raw.installment_count) &&
      (raw.installment_count === 0 || (raw.installment_count >= 2 && raw.installment_count <= 12))) {
    terms.installment_count = raw.installment_count;
  }
  if (typeof raw.show_iban === 'boolean') terms.show_iban = raw.show_iban;
  if (typeof raw.selected_iban === 'number' && Number.isInteger(raw.selected_iban) &&
      raw.selected_iban >= 0 && raw.selected_iban <= 3) {
    terms.selected_iban = raw.selected_iban;
  }
  if (typeof raw.show_stamp === 'boolean') terms.show_stamp = raw.show_stamp;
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
  // Açıkça boşaltılmış listeyi koru. Aksi halde eşitlemede eski yerel giderler geri gelebilir.
  if (Array.isArray(raw.internal_expenses)) terms.internal_expenses = readInternalExpenses(raw.internal_expenses);
  if (raw.job_tracked === true) terms.job_tracked = true;
  const ledger = readJobLedger(raw.job_ledger);
  if (ledger.length) terms.job_ledger = ledger;
  return Object.keys(terms).length ? terms : undefined;
}

function readInternalExpenses(value: unknown[]): ProposalExpense[] {
  const expenses: ProposalExpense[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const { id, label: name, amount_try: amount } = row as Partial<ProposalExpense>;
    if (!id || typeof id !== 'string' || typeof amount !== 'number') continue;
    const label = typeof name === 'string' ? name.trim().slice(0, 120) : '';
    if (!Number.isFinite(amount) || amount < 0 || (!label && !amount)) continue;
    expenses.push({ id, label, amount_try: amount });
  }
  return expenses;
}

function readJobLedger(value: unknown): JobLedgerEntry[] {
  if (!Array.isArray(value)) return [];
  const out: JobLedgerEntry[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const raw = row as Record<string, unknown>;
    const amount = Number(raw.amount);
    const date = typeof raw.date === 'string' ? raw.date : '';
    if (raw.direction !== 'in' && raw.direction !== 'out' && raw.direction !== 'expense') continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(amount > 0)) continue;
    if (typeof raw.party !== 'string' || !raw.party.trim()) continue;
    out.push({
      id: typeof raw.id === 'string' && raw.id ? raw.id : `ledger-${out.length + 1}`,
      direction: raw.direction,
      date,
      amount: Math.round(amount * 100) / 100,
      method: typeof raw.method === 'string' ? raw.method : '',
      party: raw.party.trim().slice(0, 200),
      note: typeof raw.note === 'string' ? raw.note.slice(0, 500) : '',
    });
  }
  return out;
}

// Old drafts can still contain the former preset. The project card now provides the date.
export function removePresetValidityCondition(conditions: string) {
  return conditions.replace(/<li>\s*Bu teklif 3 gün süreyle geçerlidir\.\s*<\/li>/gi, '');
}
