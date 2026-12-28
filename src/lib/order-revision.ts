import { normalizeCurrency } from './helpers';
import { proposalPricing, roundMoney } from './job-figures';
import { isReady, statusFromItems } from './job-progress';
import type { Order, OrderItem, Proposal, ProposalItem } from './types';

const key = (value?: string) => (value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
const products = (quote: Proposal) => (quote.items || []).filter(item => item && item.type !== 'section');
const equalMoney = (a: number, b: number) => Math.abs(a - b) < 0.005;
export const orderTotal = (items: OrderItem[]) => roundMoney(items.reduce((sum, row) => sum + Number(row.total), 0));

// Revize kaydında teklif satırlarının kimliği yenilenebilir. Bir sipariş satırını
// iki kez kullanma, aynı kodlu farklı ürünlerde durumu rastgele taşıma.
function matchRows(rows: OrderItem[], lines: ProposalItem[]) {
  const remaining = new Set(rows);
  const matches = new Map<ProposalItem, OrderItem>();
  const assign = (test: (row: OrderItem, line: ProposalItem) => boolean) => {
    for (const line of lines) {
      if (!remaining.size) break;
      if (matches.has(line)) continue;
      const candidates = Array.from(remaining).filter(row => test(row, line));
      if (candidates.length !== 1) continue;
      matches.set(line, candidates[0]);
      remaining.delete(candidates[0]);
    }
  };
  // Benzersiz olmayan eşleşmelerde yalnızca güçlü bir ölçü/kod eşleşmesiyle ilerle.
  const sameName = (row: OrderItem, line: ProposalItem) => key(row.name) === key(line.name);
  const sameSku = (row: OrderItem, line: ProposalItem) => !!key(row.sku) && key(row.sku) === key(line.sku);
  const compatible = (row: OrderItem, line: ProposalItem) =>
    sameName(row, line) && (!key(row.sku) || !key(line.sku) || sameSku(row, line));
  assign((row, line) => !!line.id && row.product_id === line.id &&
    (!key(row.sku) || !key(line.sku) || sameSku(row, line)));
  const sameSpec = (row: OrderItem, line: ProposalItem) => compatible(row, line) && key(row.description) === key(line.description);
  assign((row, line) => sameSpec(row, line) && Number(row.quantity) === Number(line.quantity));
  assign(sameSpec);
  assign((row, line) => compatible(row, line) && lines.filter(other => compatible(row, other)).length === 1);
  assign((row, line) => sameSku(row, line) && lines.filter(other => key(other.sku) === key(line.sku)).length === 1);
  return { matches, remaining };
}

export function linkedProposal(order: Order, quotes: Proposal[]) {
  if (order.proposal_id) return quotes.find(p => p.id === order.proposal_id && p.brand_id === order.brand_id);
  if (!order.proposal_no) return;
  const candidates = quotes.filter(p => p.brand_id === order.brand_id && p.proposal_no === order.proposal_no);
  return candidates.length === 1 ? candidates[0] : undefined;
}

// Mali hareketler ilk işte kalır. Son uygulanan teklif, sipariş satırlarıyla
// aynı JSON kaydında tutulur ve tek bir güncellemeyle değişir.
export function orderSource(order: Order, anchor: Proposal, quotes: Proposal[]) {
  const id = order.items.find(row => row.source_proposal_id)?.source_proposal_id;
  if (!id || id === anchor.id) return anchor;
  return quotes.find(q => q.id === id && q.brand_id === anchor.brand_id &&
    normalizeCurrency(q.currency) === normalizeCurrency(anchor.currency)) ?? anchor;
}

function pricedRow(line: ProposalItem, quote: Proposal, pricing: ReturnType<typeof proposalPricing>) {
  const gross = pricing.unitPrice(line);
  if (gross == null || !Number.isFinite(gross)) return null;
  const quantity = Number(line.quantity);
  const net = gross * (1 - (Number(line.item_discount) || 0) / 100);
  return {
    product_id: line.id, source_proposal_id: quote.id, price_currency: pricing.currency,
    sku: line.sku || '', name: line.name, description: line.description || '',
    quantity, unit_price: roundMoney(net), total: roundMoney(net * quantity),
  };
}

export function readOrderPrices(order: Order, quote?: Proposal) {
  const original = {
    items: order.items, total: order.total, currency: normalizeCurrency(order.currency),
    corrected: false, missingRate: false,
  };
  if (!quote || quote.brand_id !== order.brand_id || !order.items.length || order.items.every(row => row.price_currency)) return original;
  const pricing = proposalPricing(quote);
  if (pricing.currency === 'TRY' || (original.currency !== pricing.currency && original.currency !== 'TRY')) return original;
  const lines = products(quote);
  const sections = new Set((quote.items || []).filter(item => item?.type === 'section').map(item => item.id));
  const rows = order.items.filter(row => row.price_currency || !row.product_id || !sections.has(row.product_id) || Number(row.total) !== 0);
  const { matches, remaining } = matchRows(rows, lines);
  // Aynı ürün iki kez girildiyse fiyatı yalnızca bütün adaylar için
  // aynıysa dönüştür. Durum eşleştirmesi bu kestirimi kullanmaz.
  const sources = new Map<OrderItem, ProposalItem>();
  matches.forEach((row, line) => sources.set(row, line));
  remaining.forEach(row => {
    if (row.price_currency || !row.product_id) return;
    const same = lines.filter(line => key(line.name) === key(row.name) && key(line.sku) === key(row.sku) &&
      equalMoney(line.price, row.unit_price));
    if (same.length && same.every(line => line.item_discount === same[0].item_discount &&
        pricing.unitPrice(line) === pricing.unitPrice(same[0]))) sources.set(row, same[0]);
  });
  const converted = new Map<OrderItem, OrderItem>();
  let missingRate = false;
  for (const [row, line] of Array.from(sources)) {
    // Eski aktarım TL liste fiyatını ve adet çarpımını kaydediyordu.
    if (row.price_currency || !equalMoney(row.total, row.quantity * row.unit_price)) continue;
    const discount = Number(line.item_discount) || 0;
    const grossTry = equalMoney(row.unit_price, line.price);
    const netTry = discount > 0 && equalMoney(row.unit_price, line.price * (1 - discount / 100));
    if (!grossTry && !netTry) continue;
    const next = pricedRow({ ...line, quantity: row.quantity }, quote, pricing);
    if (!next) { missingRate = true; continue; }
    if (!equalMoney(next.unit_price, row.unit_price) || !equalMoney(next.total, row.total)) {
      converted.set(row, { ...row, unit_price: next.unit_price, total: next.total, price_currency: pricing.currency });
    }
  }
  // TL etiketli bir siparişte elle eklenen TL satırları dövizle toplama.
  if (original.currency === 'TRY' && rows.some(row => !converted.has(row) && Number(row.total) !== 0)) return original;
  if (missingRate) return { ...original, missingRate };
  if (!converted.size && rows.length === order.items.length) return original;
  const items = rows.map(row => converted.get(row) ?? row);
  return { items, total: orderTotal(items), currency: pricing.currency, corrected: true, missingRate };
}

export function proposalRows(quote: Proposal) {
  const pricing = proposalPricing(quote);
  return products(quote).map(line => {
    if (line.price != null && !Number.isFinite(Number(line.price))) throw new Error(line.name + ' için fiyatı kontrol edin.');
    const row = pricedRow(line, quote, pricing);
    if (!row) throw new Error('Kur eksik. Önce teklifin kayıtlı kurunu kontrol edin.');
    if (!Number.isFinite(row.quantity) || row.quantity <= 0 || !Number.isFinite(row.total)) {
      throw new Error(line.name + ' için adet ve fiyatı kontrol edin.');
    }
    return row;
  });
}

export function planRevision(order: Order, quote: Proposal, nextId: () => string) {
  if (order.brand_id !== quote.brand_id) throw new Error('Teklif farklı bir markaya ait.');
  const lines = products(quote);
  if (!lines.length) throw new Error('Bu teklifte siparişe aktarılacak ürün yok.');
  const { matches, remaining } = matchRows(order.items, lines);
  const added: OrderItem[] = [];
  const changed: { before: OrderItem; after: OrderItem }[] = [];
  const items = proposalRows(quote).map((row, index): OrderItem => {
    const before = matches.get(lines[index]);
    if (!before) {
      const item: OrderItem = { ...row, id: nextId(), status: 'siparis_alindi', unit: 'Adet' };
      added.push(item);
      return item;
    }
    const after = { ...before, ...row };
    const delta = row.quantity - before.quantity;
    if (delta > 0 && isReady(before.status)) {
      after.status = 'eksik_urun';
      after.missing_qty = delta;
    } else if (delta && before.status === 'eksik_urun' && before.missing_qty) {
      after.missing_qty = Math.max(0, Math.min(row.quantity, before.missing_qty + delta));
      if (!after.missing_qty) after.status = 'urunler_hazir';
    }
    if (delta || !equalMoney(before.unit_price, after.unit_price) || !equalMoney(before.total, after.total) ||
        before.name !== after.name || (before.sku || '') !== after.sku || (before.description || '') !== after.description) {
      changed.push({ before, after });
    }
    return after;
  });
  const removed = Array.from(remaining);
  const recalculate = added.length || removed.length || changed.some(({ before, after }) => before.status !== after.status);
  return {
    items, added, changed, removed, total: orderTotal(items), currency: normalizeCurrency(quote.currency),
    status: recalculate ? statusFromItems(items, order.status) : order.status,
  };
}
