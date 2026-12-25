import type { OrderItem, OrderStatus } from './types';

export const JOB_PROGRESS: OrderStatus[] = [
  'siparis_alindi',
  'tedarikciye_siparis',
  'odeme_yapildi',
  'hazirlaniyor',
  'urunler_hazir',
  'teslimata_hazir',
  'teslim_edildi',
  'tamamlandi',
];

export function isReady(status: OrderStatus) {
  return JOB_PROGRESS.indexOf(status) >= JOB_PROGRESS.indexOf('urunler_hazir');
}

// Durumu elle değiştirilmiş siparişleri sıradan form düzenlemelerinde geri alma.
export function statusFromItems(items: OrderItem[], current: OrderStatus = 'siparis_alindi'): OrderStatus {
  if (current === 'iptal') return current;
  const active = items.filter(item => item.status !== 'iptal');
  if (!active.length) return items.length ? 'iptal' : current;
  if (active.some(item => item.status === 'eksik_urun')) return 'eksik_urun';
  if (active.every(item => item.status === 'tamamlandi')) return 'tamamlandi';
  if (active.every(item => ['teslim_edildi', 'tamamlandi'].includes(item.status))) return 'teslim_edildi';
  if (active.every(item => item.status === 'teslimata_hazir')) return 'teslimata_hazir';
  if (active.every(item => isReady(item.status))) return 'urunler_hazir';
  if (current === 'eksik_urun' || isReady(current)) return 'hazirlaniyor';
  return current;
}
