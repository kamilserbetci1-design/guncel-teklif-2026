export const formatCurrency = (amount: number, symbol: string = '₺'): string => {
  if (isNaN(amount)) return `${symbol}0,00`;
  return `${symbol}${amount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const getCurrencySymbol = (currency: string): string => {
  const symbols: Record<string, string> = { TRY: '₺', USD: '$', EUR: '€', GBP: '£' };
  return symbols[currency] || '₺';
};

export type FxRates = { usd: number; eur: number; gbp: number };

export const normalizeCurrency = (currency?: string) => {
  const cur = (currency || 'TRY').toString().trim().toUpperCase();
  if (cur === 'TL' || cur === 'TRY₺') return 'TRY';
  if (cur === 'EURO' || cur === '€') return 'EUR';
  if (cur === '$') return 'USD';
  if (cur === '£') return 'GBP';
  return cur || 'TRY';
};

export const rateToTry = (currency: string | undefined, rates: FxRates) => {
  const cur = normalizeCurrency(currency);
  if (cur === 'EUR') return rates.eur || 0;
  if (cur === 'USD') return rates.usd || 0;
  if (cur === 'GBP') return rates.gbp || 0;
  return 1;
};

/** Katalog/döviz tutarını TL'ye çevirir (1 EUR/USD/GBP = rates.* TL). */
export const toTry = (amount: number, fromCurrency: string | undefined, rates: FxRates) => {
  const n = Number(amount) || 0;
  const rate = rateToTry(fromCurrency, rates);
  if (!rate) return n;
  return Math.round(n * rate * 100) / 100;
};

const medianRate = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** Kayıtlı teklifin o günkü kuru; yoksa satırdaki exchange_rate veya source_price oranı. */
export const lockedRatesFromProposal = (
  p: {
    fx_eur?: number;
    fx_usd?: number;
    fx_gbp?: number;
    items?: {
      type?: string;
      input_currency?: string;
      exchange_rate?: number;
      price?: number;
      source_price?: number;
    }[];
  },
  fallback: FxRates = { usd: 0, eur: 0, gbp: 0 }
): FxRates => {
  const fromItems = (cur: string) => {
    const rows = (p.items || []).filter((i) => i.type !== 'section');
    const byRate = rows
      .filter((i) => normalizeCurrency(i.input_currency) === cur && Number(i.exchange_rate) > 1)
      .map((i) => Number(i.exchange_rate));
    const bySource = rows
      .filter((i) => normalizeCurrency(i.input_currency) === cur && Number(i.source_price) > 0 && Number(i.price) > 0)
      .map((i) => Number(i.price) / Number(i.source_price));
    return medianRate(byRate) || medianRate(bySource);
  };
  return {
    eur: Number(p.fx_eur) > 0 ? Number(p.fx_eur) : fromItems('EUR') || fallback.eur,
    usd: Number(p.fx_usd) > 0 ? Number(p.fx_usd) : fromItems('USD') || fallback.usd,
    gbp: Number(p.fx_gbp) > 0 ? Number(p.fx_gbp) : fromItems('GBP') || fallback.gbp,
  };
};

export const fetchQuoteRates = async (dateLabel?: string): Promise<FxRates> => {
  const q = dateLabel ? `?date=${encodeURIComponent(dateLabel)}` : '';
  const res = await fetch(`/api/tcmb-kur${q}`);
  if (!res.ok) throw new Error('API error');
  const data = await res.json();
  return {
    usd: data.usd || 0,
    eur: data.eur || 0,
    gbp: data.gbp || 0,
  };
};

export const numberToText = (num: number, currency: string = 'TRY', lang: string = 'tr'): string => {
  if (isNaN(num) || num === 0) return '';
  const ones = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
  const tens = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
  const scales = ['', 'bin', 'milyon', 'milyar'];

  const currNames: Record<string, string> = { TRY: 'türk lirası', USD: 'amerikan doları', EUR: 'euro', GBP: 'ingiliz sterlini' };
  const intPart = Math.floor(num);
  const decPart = Math.round((num - intPart) * 100);

  const convertHundreds = (n: number): string => {
    const parts: string[] = [];
    if (n >= 100) {
      const hundreds = Math.floor(n / 100);
      parts.push(hundreds >= 2 ? `${ones[hundreds]} yüz` : 'yüz');
      n %= 100;
    }
    if (n >= 10) { parts.push(tens[Math.floor(n / 10)]); n %= 10; }
    if (n > 0) parts.push(ones[n]);
    return parts.join(' ');
  };

  const cap = (value: string) => value ? value.charAt(0).toLocaleUpperCase('tr-TR') + value.slice(1) : '';

  if (intPart === 0) {
    const zero = `sıfır ${currNames[currency] || 'tl'}${decPart > 0 ? ` ${convertHundreds(decPart)} kuruş` : ''}`;
    return cap(zero);
  }

  const chunks: string[] = [];
  let remaining = intPart;
  let scaleIndex = 0;
  while (remaining > 0 && scaleIndex < scales.length) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const chunkText = (scaleIndex === 1 && chunk === 1) ? '' : convertHundreds(chunk);
      chunks.unshift([chunkText, scales[scaleIndex]].filter(Boolean).join(' '));
    }
    remaining = Math.floor(remaining / 1000);
    scaleIndex++;
  }

  let text = `${chunks.join(' ')} ${currNames[currency] || 'tl'}`;
  if (decPart > 0) text += ` ${convertHundreds(decPart)} kuruş`;
  return cap(text);
};

export const generateProposalNo = (brandId: string): string => {
  const prefix = brandId === 'mutpro' ? 'MP' : brandId === 'inoks' ? 'IN' : brandId === 'markasiz' ? 'TK' : 'GM';
  const now = new Date();
  const year = now.getFullYear().toString().slice(-2);
  const month = (now.getMonth() + 1).toString().padStart(2, '0');
  const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  return `${prefix}-${year}${month}-${rand}`;
};

export const getValidityDate = (): string => {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  return d.toLocaleDateString('tr-TR');
};

export const getValidityText = (): string => {
  const today = new Date().toLocaleDateString('tr-TR');
  const expiry = getValidityDate();
  return `İşbu teklif ${today} tarihinde hazırlanmış olup, 3 gün (Sona Erme: ${expiry}) süreyle geçerlidir.`;
};

export const getTodayDate = (): string => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

export const trDateToIso = (value: string) => {
  const m = String(value || '').trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const isoToTrDate = (value: string) => {
  const m = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return getTodayDate();
  return `${m[3]}.${m[2]}.${m[1]}`;
};

export const shiftTrDate = (value: string, days: number) => {
  const iso = trDateToIso(value);
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return getTodayDate();
  d.setDate(d.getDate() + days);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

export const fetchExchangeRates = async (): Promise<{ usd: number; eur: number; gbp: number }> => {
  try {
    // TCMB XML API - güncel döviz kurları
    const res = await fetch('/api/tcmb-kur');
    if (!res.ok) throw new Error('API error');
    const data = await res.json();
    return {
      usd: data.usd || 46.8,
      eur: data.eur || 53.5,
      gbp: data.gbp || 62.5,
    };
  } catch {
    // Fallback: alternatif API
    try {
      const res2 = await fetch('https://api.exchangerate-data.com/latest?base=USD');
      if (!res2.ok) throw new Error('Fallback API error');
      const data2 = await res2.json();
      const tryRate = data2.rates?.TRY || 46.8;
      const eurRate = data2.rates?.EUR || 0.92;
      return {
        usd: tryRate,
        eur: tryRate / eurRate,
        gbp: tryRate / (data2.rates?.GBP || 0.78),
      };
    } catch {
      return { usd: 46.8, eur: 53.5, gbp: 62.5 };
    }
  }
};
