import type { PaymentType, ProposalPayment, ProposalProjectTerms } from '@/lib/types';
import { PAYMENT_TYPES } from '@/lib/types';
import { readProposalProjectTerms } from '@/lib/proposal-project-terms';

function asIsoDate(value: unknown) {
  if (typeof value !== 'string') return '';
  const iso = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const tr = value.trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!tr) return '';
  return `${tr[3]}-${tr[2].padStart(2, '0')}-${tr[1].padStart(2, '0')}`;
}

function asPaymentType(value: unknown): PaymentType | '' {
  return typeof value === 'string' && value in PAYMENT_TYPES ? (value as PaymentType) : '';
}

function normalizePayments(value: unknown): ProposalPayment[] {
  if (!Array.isArray(value)) return [];
  const out: ProposalPayment[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const raw = row as Record<string, unknown>;
    const amount = Number(raw.amount);
    const date = asIsoDate(raw.date);
    if (!date && !(amount > 0)) continue;
    out.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : `pay-${out.length + 1}`,
      date,
      amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0,
      type: asPaymentType(raw.type),
    });
  }
  return out;
}

/** Kayıtlı liste, yoksa eski tek ödenen tutar. */
export function readProposalPayments(source: {
  payments?: unknown;
  project_terms?: unknown;
  paid_amount?: number;
  payment_type?: string;
  proposal_date?: string;
}): ProposalPayment[] {
  const direct = normalizePayments(source.payments);
  if (direct.length) return direct;
  const terms = source.project_terms;
  if (terms && typeof terms === 'object' && !Array.isArray(terms)) {
    const nested = normalizePayments((terms as { payments?: unknown }).payments);
    if (nested.length) return nested;
  }
  const amount = Number(source.paid_amount) || 0;
  if (amount > 0) {
    const date = asIsoDate(source.proposal_date);
    return [{ id: 'pay-legacy', date, amount: Math.round(amount * 100) / 100, type: asPaymentType(source.payment_type) }];
  }
  return [];
}

export function paymentTotal(payments: ProposalPayment[]) {
  return payments.reduce((sum, payment) => sum + (Number(payment.amount) > 0 ? Number(payment.amount) : 0), 0);
}

export function sharedPaymentType(payments: ProposalPayment[]): PaymentType | '' {
  const typed = payments.filter((payment) => payment.amount > 0 && payment.type);
  if (!typed.length) return '';
  const type = typed[0].type || '';
  return typed.every((payment) => payment.type === type) ? type : '';
}

/** Tarihli ödemeler proje alanının içinde durur; ayrı kolon olmasa da kaybolmaz. */
export function projectTermsForSave(terms: ProposalProjectTerms | undefined, payments: ProposalPayment[] | undefined) {
  const base = { ...(readProposalProjectTerms(terms) || {}) } as Record<string, unknown>;
  const clean = normalizePayments(payments);
  if (clean.length) base.payments = clean;
  return Object.keys(base).length ? base : null;
}
