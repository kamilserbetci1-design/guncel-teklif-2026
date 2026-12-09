// Cari Takip — istemci tarafı tipler
export interface CariAccount {
  id: number;
  name: string;
  phone?: string | null;
  tax_info?: string | null;
  address?: string | null;
}

// borc: Alış Fat. (+Borç) | satis: Satış Fat. (+Alacak)
// alacak: Ödeme Yap (biz ödedik, net düşer) | odeme_al: Ödeme Al (tahsilat aldık, net artar)
export type CariType = 'borc' | 'satis' | 'alacak' | 'odeme_al';

// Borç yönü (net +): alış faturası ve alınan ödeme
export const isDebtType = (t: string) => t === 'borc' || t === 'odeme_al';
// Ödeme yöntemi girilen tipler (ödeme yap / ödeme al)
export const isPaymentType = (t: string) => t === 'alacak' || t === 'odeme_al';

export interface CariAttachment {
  path: string;
  name: string;
  type: string;
}

export interface CariTransaction {
  id: number;
  account_id: number;
  date: string;
  description: string;
  type: CariType;
  amount: number;
  payment_method?: string | null;
  installments?: string | null;
  due_date?: string | null;
  /** Faturası kesilmeden verilen ürün. Bakiyeye dahildir, listede ayrı süzülür. */
  faturasiz?: boolean | null;
  attachments?: CariAttachment[];
}

/** Kayıtlı işaret, yoksa açıklamadaki "faturasız" yazısı. false ise açıklama yok sayılır. */
export function isFaturasizTx(t: { faturasiz?: boolean | null; description?: string | null }): boolean {
  if (t.faturasiz === true) return true;
  if (t.faturasiz === false) return false;
  return /faturas[ıi]z/i.test(t.description || '');
}

/** Vade/çek tarihi bugünden önceyse gecikmiş sayılır. */
export function isOverdueDueDate(due?: string | null): boolean {
  if (!due) return false;
  const d = new Date(due);
  if (Number.isNaN(d.getTime())) return false;
  d.setHours(0, 0, 0, 0);
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return d < t;
}

export interface CariUser {
  id: number;
  username: string;
  created_at?: string;
}

export const PAYMENT_METHODS: Record<string, string> = {
  havale: 'Havale / EFT',
  'kart-tek': 'Kredi Kartı (Tek Çekim)',
  'kart-taksit': 'Kredi Kartı (Taksitli)',
  cek: 'Çek / Senet',
  nakit: 'Nakit Kasa',
};

export const PAYMENT_METHOD_SHORT: Record<string, string> = {
  havale: 'Havale',
  'kart-tek': 'KK Tek',
  'kart-taksit': 'KK Taksit',
  cek: 'Çek/Senet',
  nakit: 'Nakit',
};

export const currencyFmt = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  minimumFractionDigits: 2,
});

export const dateFmt = (d: string | Date) =>
  new Date(d).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
