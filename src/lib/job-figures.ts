import { lockedRatesFromProposal, normalizeCurrency, rateToTry } from './helpers';
import type { Order, Proposal, ProposalItem } from './types';

const roundMoney = (value: number) => Math.round(value * 100) / 100;

// Teklifin toplamı ve satır fiyatları TL, iş hareketleri ise teklif para birimindedir.
export function proposalPricing(job: Proposal) {
  const currency = normalizeCurrency(job.currency);
  const rate = rateToTry(currency, lockedRatesFromProposal(job));
  const hasRate = Number.isFinite(rate) && rate > 0;

  function unitPrice(item: ProposalItem) {
    const price = Number(item.price) || 0;
    if (currency !== 'TRY' && normalizeCurrency(item.input_currency) === currency) {
      if (item.source_price != null && Number.isFinite(Number(item.source_price))) return Number(item.source_price);
      if (item.exchange_rate > 1 && price > 0) return roundMoney(price / item.exchange_rate);
    }
    return hasRate ? price / rate : null;
  }

  return { currency, rate, hasRate, unitPrice };
}

export function quoteFigures(job: Proposal) {
  const { currency, rate, hasRate, unitPrice } = proposalPricing(job);
  const lines = (job.items || []).filter((item) => item && item.type !== 'section');
  const sub = lines.reduce((sum, item) => sum + (Number(item.total) || 0), 0);
  const percent = job.discount_type === 'percent' ? Math.min(Math.max(Number(job.discount_percent) || 0, 0), 100) : 0;
  const discount = percent > 0
    ? sub * percent / 100
    : Math.min(Math.max(sub, 0), Math.max(Number(job.discount_value) || 0, 0));
  const vatFactor = job.include_vat === false ? 1 : 1.2;
  const fromLines = Math.max(0, sub - discount) * vatFactor;
  const stored = Number(job.total) || 0;
  const beforeDiscount = sub * vatFactor;
  const close = (left: number, right: number) => Math.abs(left - right) < 1;
  let charge = stored;
  if (!(stored > 0)) charge = fromLines;
  else if (discount > 0 && close(stored, beforeDiscount) && !close(stored, fromLines)) charge = fromLines;
  else if (stored + 1 < fromLines) charge = fromLines;

  if (currency === 'TRY') return { currency, charge: roundMoney(charge), discount: roundMoney(discount) };

  // PDF ile aynı şekilde, özgün döviz fiyatını TL yuvarlamasından önce kullan.
  let subtotal = 0;
  for (const item of lines) {
    if (normalizeCurrency(item.input_currency) === currency) {
      const price = unitPrice(item);
      if (price == null) return null;
      subtotal += price * (1 - (Number(item.item_discount) || 0) / 100) * (Number(item.quantity) || 1);
    } else {
      if (!hasRate) return null;
      subtotal += (Number(item.total) || 0) / rate;
    }
  }

  // Kargo ve taksit farkı gibi sadece kayıtlı toplamda bulunan tutarları koru.
  const extra = roundMoney(Math.max(0, charge - fromLines));
  if (!hasRate && (extra > 0.005 || (percent === 0 && discount > 0))) return null;
  const viewDiscount = percent > 0 ? subtotal * percent / 100 : discount > 0 ? discount / rate : 0;
  const viewCharge = Math.max(0, subtotal - viewDiscount) * vatFactor + (hasRate ? extra / rate : 0);
  return { currency, charge: roundMoney(viewCharge), discount: roundMoney(viewDiscount) };
}

// Eski aktarımın imzası: teklife bağlı satırların tümünde TL birim fiyatı
// ve çarpımı birebir saklanmış. Kullanıcının düzenlediği fiyatları koru.
export function importedCurrencyCorrection(order: Order, proposal: Proposal) {
  const currency = normalizeCurrency(proposal.currency);
  if (currency === 'TRY' || normalizeCurrency(order.currency) !== currency ||
      !order.proposal_id || order.proposal_id !== proposal.id || !order.items.length) return null;

  const pricing = proposalPricing(proposal);
  if (!pricing.hasRate || pricing.rate <= 1) return null;
  const byId = new Map((proposal.items || []).filter(Boolean).map(item => [item.id, item]));
  const items: Order['items'] = [];
  for (const row of order.items) {
    const source = row.product_id && byId.get(row.product_id);
    if (!source || source.name !== row.name || Number(source.price) !== Number(row.unit_price) ||
        Math.abs(row.quantity * row.unit_price - row.total) > 0.005) return null;
    const converted = pricing.unitPrice(source);
    if (converted == null) return null;
    const price = roundMoney(converted);
    items.push({ ...row, unit_price: price, total: price * row.quantity });
  }
  const total = roundMoney(items.reduce((sum, item) => sum + item.total, 0));
  const original = roundMoney(order.items.reduce((sum, row) => sum + Number(row.total), 0));
  if (!Number.isFinite(total) || Math.abs(original - order.total) > 0.005) return null;
  return total === order.total ? null : { items, total };
}
