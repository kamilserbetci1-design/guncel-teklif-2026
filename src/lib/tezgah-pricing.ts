/** Tezgah Fiyat Hesaplama.xlsx formülleri. Sonuç euro, KDV hariç. */

export type TezgahGroup = 'paslanmaz' | 'polietilen' | 'tas' | 'raf';
export type YesNo = 'VAR' | 'YOK';
export type Door = 'SÜRGÜ' | 'ÇARPMA' | 'YOK';
export type Stone = 'GRANİT' | 'MERMER';
export type TezgahKind =
  | 'pas-calisma'
  | 'pas-taban'
  | 'pas-dolap'
  | 'pas-evye'
  | 'pas-evye-dolap'
  | 'pas-sebze'
  | 'pas-kazan'
  | 'poli-calisma'
  | 'poli-taban'
  | 'poli-dolap'
  | 'tas-calisma'
  | 'tas-taban'
  | 'tas-dolap'
  | 'raf-istif'
  | 'raf-duvar'
  | 'dolap-duvar'
  | 'dav-duvar'
  | 'dav-kutu'
  | 'dav-orta';

export type TezgahInput = {
  boy: number;
  en: number;
  yukseklik: number;
  ayak: number;
  rafAdet: number;
  araRaf: YesNo;
  tabanRaf: YesNo;
  kapi: Door;
  tas: Stone;
  filtre: YesNo;
  filtreAdet: number;
  evye4040: number;
  evye4050: number;
  evye5050: number;
  evye5060: number;
  islem: number;
};

export const ISLEM = { paslanmaz: 6, polietilen: 8.5, tas: 10, raf: 6.5 } as const;
const POLI_KG = 5;
const GRANIT_M2 = 250;
const MERMER_M2 = 200;
const AYAK_KG = 1.495;
export const EVYE = [
  { key: 'evye4040' as const, label: '40×40×25', price: 75 },
  { key: 'evye4050' as const, label: '40×50×25', price: 80 },
  { key: 'evye5050' as const, label: '50×50×25', price: 100 },
  { key: 'evye5060' as const, label: '50×60×25', price: 110 },
];

const n = (value: number) => (Number.isFinite(value) ? value : 0);
const kg = (a: number, b: number, density: number, thickness: number) => (a * b * density * thickness) / 1000;
const round2 = (value: number) => Math.round(value * 100) / 100;
const takviyeAdet = (boy: number) => (boy <= 150 ? 2 : 3);

export const TEZGAH_GROUPS: { id: TezgahGroup; label: string }[] = [
  { id: 'paslanmaz', label: 'Paslanmaz' },
  { id: 'polietilen', label: 'Polietilen' },
  { id: 'tas', label: 'Granit / Mermer' },
  { id: 'raf', label: 'Raf ve Davlumbaz' },
];

export const TEZGAH_KINDS: { id: TezgahKind; group: TezgahGroup; label: string }[] = [
  { id: 'pas-calisma', group: 'paslanmaz', label: 'Çalışma tezgahı' },
  { id: 'pas-taban', group: 'paslanmaz', label: 'Taban raflı çalışma tezgahı' },
  { id: 'pas-dolap', group: 'paslanmaz', label: 'Dolaplı çalışma tezgahı' },
  { id: 'pas-evye', group: 'paslanmaz', label: 'Evyeli çalışma tezgahı' },
  { id: 'pas-evye-dolap', group: 'paslanmaz', label: 'Evyeli dolaplı tezgah' },
  { id: 'pas-sebze', group: 'paslanmaz', label: 'Sebze yıkama tezgahı' },
  { id: 'pas-kazan', group: 'paslanmaz', label: 'Kazan yıkama tezgahı' },
  { id: 'poli-calisma', group: 'polietilen', label: 'Polietilen tablalı çalışma tezgahı' },
  { id: 'poli-taban', group: 'polietilen', label: 'Polietilen tablalı taban raflı' },
  { id: 'poli-dolap', group: 'polietilen', label: 'Dolaplı çalışma tezgahı, polietilen tablalı' },
  { id: 'tas-calisma', group: 'tas', label: 'Tablalı çalışma tezgahı' },
  { id: 'tas-taban', group: 'tas', label: 'Tablalı taban raflı çalışma tezgahı' },
  { id: 'tas-dolap', group: 'tas', label: 'Tablalı dolaplı çalışma tezgahı' },
  { id: 'raf-istif', group: 'raf', label: 'İstif rafı' },
  { id: 'raf-duvar', group: 'raf', label: 'Duvar rafı' },
  { id: 'dolap-duvar', group: 'raf', label: 'Duvar dolabı' },
  { id: 'dav-duvar', group: 'raf', label: 'Duvar tip davlumbaz' },
  { id: 'dav-kutu', group: 'raf', label: 'Kutu tip davlumbaz' },
  { id: 'dav-orta', group: 'raf', label: 'Orta tip davlumbaz' },
];

export function defaultTezgahInput(kind: TezgahKind): TezgahInput {
  const group = TEZGAH_KINDS.find((item) => item.id === kind)?.group || 'paslanmaz';
  const base: TezgahInput = {
    boy: 100, en: 70, yukseklik: 85, ayak: 4, rafAdet: 2,
    araRaf: 'YOK', tabanRaf: 'YOK', kapi: 'YOK', tas: 'GRANİT',
    filtre: 'VAR', filtreAdet: 5,
    evye4040: 0, evye4050: 0, evye5050: 0, evye5060: 0,
    islem: ISLEM[group],
  };
  if (kind === 'pas-calisma') return { ...base, boy: 155, en: 55 };
  if (kind === 'pas-taban') return { ...base, boy: 190 };
  if (kind === 'pas-dolap') return { ...base, boy: 140, araRaf: 'VAR', kapi: 'SÜRGÜ' };
  if (kind === 'pas-evye') return { ...base, boy: 120, evye4050: 2 };
  if (kind === 'pas-evye-dolap') return { ...base, boy: 150, en: 60, evye4050: 1 };
  if (kind === 'pas-sebze') return { ...base, boy: 100 };
  if (kind === 'pas-kazan') return { ...base, boy: 100, en: 80, yukseklik: 50 };
  if (kind === 'tas-calisma') return { ...base, tas: 'MERMER' };
  if (kind === 'tas-taban' || kind === 'tas-dolap') return { ...base, boy: 120, en: 50 };
  if (kind === 'raf-istif') return { ...base, boy: 130, en: 65, yukseklik: 150, rafAdet: 4 };
  if (kind === 'raf-duvar') return { ...base, boy: 80, en: 40, rafAdet: 2 };
  if (kind === 'dolap-duvar') return { ...base, boy: 100, en: 30, yukseklik: 60 };
  if (kind === 'dav-duvar') return { ...base, boy: 250, en: 90, yukseklik: 50, filtreAdet: 5 };
  if (kind === 'dav-kutu') return { ...base, boy: 380, en: 130, yukseklik: 50 };
  if (kind === 'dav-orta') return { ...base, boy: 350, en: 247, yukseklik: 50 };
  return base;
}

function ayakBasit(yukseklik: number, ayak: number, pay = 0.15) {
  return (yukseklik * (ayak / 100) - pay) * AYAK_KG;
}

function ayakDolap(yukseklik: number, ayak: number) {
  return (yukseklik * ((ayak / 10000) * 25) - 0.15) * AYAK_KG;
}

function kapiKg(boy: number, yukseklik: number, density: number, thickness: number, kapi: Door) {
  const face = boy * (yukseklik - 5) * density * thickness;
  if (kapi === 'SÜRGÜ') return face / 1000;
  if (kapi === 'ÇARPMA') return face / 500;
  return 0;
}

function sinkEuro(input: TezgahInput) {
  return input.evye4040 * 75 + input.evye4050 * 80 + input.evye5050 * 100 + input.evye5060 * 110;
}

function pasCalisma(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 0.8);
  const perde = kg((i.boy - 8) * 2 + (i.en - 8) * 2, 16, 0.8, 0.8);
  const konsol = kg(i.boy + i.en * 2, 13, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  return { kg: ust + perde + konsol + ayak, euro: (ust + perde + konsol + ayak) * i.islem, m2: 0 };
}

function pasTaban(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 0.8);
  const taban = kg(i.boy + 14, i.en + 10, 0.8, 0.8);
  const perde = kg(i.boy * 3 + i.en * 2, 13, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban + perde * 0.3 : 0;
  const total = ust + taban + perde + ayak + ara;
  return { kg: total, euro: total * i.islem, m2: 0 };
}

function pasDolap(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 1);
  const taban = kg(i.boy + 14 - 3, i.en + 14 - 4, 0.8, 0.8);
  const perde = kg(i.boy, 60, 0.8, 0.8);
  const govde = kg(i.boy + i.en * 2 + 14, i.yukseklik - 5, 0.8, 0.8);
  const ayak = ayakDolap(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban : 0;
  const kapi = kapiKg(i.boy, i.yukseklik, 0.8, 0.8, i.kapi);
  const total = ust + taban + perde + govde + ayak + ara + kapi;
  return { kg: total, euro: total * i.islem, m2: 0 };
}

function pasEvye(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 1);
  const perdeLen = (i.boy - 8) + (i.en - 8) * 2;
  const perde = i.tabanRaf === 'VAR' ? (perdeLen * 40 * 0.8 * 0.8) / 700 : kg(perdeLen, 40, 0.8, 0.8);
  const konsol = kg(i.boy - 8 + i.en * 2, 13, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const taban = i.tabanRaf === 'VAR' ? kg(i.boy + 14, i.en + 14 - 4, 0.8, 0.8) : 0;
  const total = ust + perde + konsol + ayak + taban;
  return { kg: total, euro: total * i.islem * 1.05 + sinkEuro(i), m2: 0 };
}

function pasEvyeDolap(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 0.8);
  const taban = kg(i.boy + 14, i.en + 14 - 4, 0.8, 0.6);
  const perde = kg(i.boy, 60, 0.8, 0.6);
  const govde = kg(i.boy + i.en * 2 + 14, i.yukseklik - 5, 0.8, 0.6);
  const ayak = ayakDolap(i.yukseklik, i.ayak);
  const kapi = kapiKg(i.boy, i.yukseklik, 0.8, 0.6, i.kapi);
  const total = ust + perde + govde + kapi + taban + ayak;
  return { kg: total, euro: total * i.islem * 1.05 + sinkEuro(i), m2: 0 };
}

function pasSebze(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 1);
  const perde = kg(i.boy + i.en * 2, 70, 0.8, 0.8);
  const havuz = kg(i.boy + 20, i.en + 40, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const taban = i.tabanRaf === 'VAR' ? ust * 0.9 : 0;
  const total = (ust + perde + havuz + ayak) * 1.05 + taban;
  return { kg: total, euro: total * i.islem, m2: 0 };
}

function pasKazan(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 41, 0.8, 0.8);
  const mazgal = kg(i.boy + i.en * 2, 70, 0.8, 0.8);
  const havuz = kg(i.boy + 10, i.en + 10, 0.8, 0.8);
  const konsol = kg(i.boy, 13, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const total = ust + havuz + konsol + ayak + mazgal;
  return { kg: total, euro: total * i.islem, m2: 0 };
}

function poliSteel(i: TezgahInput) {
  const perde = kg((i.boy - 8) * 2 + (i.en - 8) * 2, 16, 0.8, 0.8);
  const konsol = kg(i.boy + i.en * 2, 13, 0.8, 1);
  const adet = takviyeAdet(i.boy);
  const takviye = kg(i.en - 15.1, 19, 0.8, 0.8) * adet;
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  return perde + konsol + takviye + ayak;
}

function poliCalisma(i: TezgahInput) {
  const tabla = kg(i.boy, i.en + 6, 0.96, 4);
  const steel = poliSteel(i);
  return { kg: steel + tabla, euro: steel * i.islem + tabla * POLI_KG, m2: 0 };
}

function poliTaban(i: TezgahInput) {
  const tabla = kg(i.boy, i.en + 6, 0.96, 4);
  const taban = kg(i.boy + 14, i.en + 14, 0.8, 0.8);
  const perde = kg(i.boy * 3 + i.en * 4, 16, 0.8, 0.8);
  const adet = takviyeAdet(i.boy);
  const takviyeKg = (i.en - 15.1) * 19 * 0.8 * 0.8 * adet;
  const takviye = i.araRaf === 'VAR' ? takviyeKg / 500 : takviyeKg / 1000;
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban : 0;
  const steel = taban + perde + takviye + ayak + ara;
  return { kg: steel + tabla, euro: steel * i.islem + tabla * POLI_KG, m2: 0 };
}

function poliDolap(i: TezgahInput) {
  const tabla = kg(i.boy, i.en + 6, 0.96, 4);
  const taban = kg(i.boy + 14, i.en + 14, 0.8, 0.8);
  const perde = kg(i.boy, 20, 0.8, 0.8) * takviyeAdet(i.boy);
  const govde = kg(i.boy + i.en * 2 + 14, i.yukseklik - 5, 0.8, 0.8);
  const ayak = ayakDolap(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban : 0;
  const kapi = kapiKg(i.boy, i.yukseklik, 0.8, 0.8, i.kapi);
  const steel = taban + perde + govde + ayak + ara + kapi;
  return { kg: steel + tabla, euro: steel * i.islem + tabla * POLI_KG, m2: 0 };
}

function stoneM2(i: TezgahInput) {
  return (i.boy * (i.en + 6)) / 10000;
}

function stonePrice(m2: number, steel: number, tas: Stone, islem: number) {
  return m2 * (tas === 'GRANİT' ? GRANIT_M2 : MERMER_M2) + steel * islem;
}

function tasCalisma(i: TezgahInput) {
  const m2 = stoneM2(i);
  const steel = poliSteel(i);
  return { kg: steel, euro: stonePrice(m2, steel, i.tas, i.islem), m2 };
}

function tasTaban(i: TezgahInput) {
  const m2 = stoneM2(i);
  const body = poliTaban({ ...i, islem: 0 });
  const steel = body.kg - kg(i.boy, i.en + 6, 0.96, 4);
  return { kg: steel, euro: stonePrice(m2, steel, i.tas, i.islem), m2 };
}

function tasDolap(i: TezgahInput) {
  const m2 = stoneM2(i);
  const body = poliDolap({ ...i, islem: 0 });
  const steel = body.kg - kg(i.boy, i.en + 6, 0.96, 4);
  return { kg: steel, euro: stonePrice(m2, steel, i.tas, i.islem), m2 };
}

function rafIstif(i: TezgahInput) {
  const raflar = kg(i.boy + 10, i.en + 10, 0.8, 0.6) * i.rafAdet;
  const takviye = kg(i.boy, 20, 0.8, 0.6) * i.rafAdet;
  const ayak = (i.yukseklik * (i.ayak / 100) - 0.6) * AYAK_KG;
  const total = raflar + takviye + ayak;
  return { kg: total, euro: total * i.islem, m2: 0 };
}

function rafDuvar(i: TezgahInput) {
  const raf = kg(i.boy + 10, i.en + 15, 0.8, 0.8);
  const konsol = i.boy < 200 ? 2 : 3;
  const total = (raf + konsol) * i.rafAdet;
  return { kg: total, euro: total * i.islem, m2: 0 };
}

function dolapDuvar(i: TezgahInput) {
  const ust = kg(i.boy + 10, i.en + 10, 0.8, 0.8);
  const govde = kg(i.boy + i.en * 2 + 10, i.yukseklik + 10, 0.8, 0.8);
  const taban = kg(i.boy + 10, i.en + 5, 0.8, 0.8) * 2;
  const kapi = kg(i.boy, i.yukseklik, 0.8, 0.8) * 2;
  const total = ust + govde + taban + kapi;
  return { kg: total, euro: total * i.islem, m2: 0 };
}

function davDuvar(i: TezgahInput) {
  const boyKg = kg(i.en - 40 + 134, i.boy, 0.8, 1);
  const yan = kg(i.yukseklik + 10, i.en, 0.8, 1) * 2;
  const body = boyKg + yan;
  const filtre = i.filtre === 'VAR' ? (36 * i.boy * 0.8 * 1) / 1000 + i.filtreAdet * 10 : 0;
  return { kg: body, euro: body * i.islem + filtre, m2: 0 };
}

export function kutuFiltreAdet(boy: number) {
  return n(boy) / 50;
}

function davKutu(i: TezgahInput) {
  const boyKg = kg(i.en + 130, i.boy, 0.8, 0.8);
  const yan = kg(i.yukseklik + 10, i.en, 0.8, 0.8) * 2;
  const body = boyKg + yan;
  const adet = kutuFiltreAdet(i.boy);
  const filtre = i.filtre === 'VAR' ? (35 * i.boy * 0.8 * 0.8) / 1000 + adet * 10 : 0;
  return { kg: body, euro: body * i.islem + filtre, m2: 0 };
}

function davOrta(i: TezgahInput) {
  const boyKg = kg(i.en - 40 + 152, i.boy, 0.8, 0.8);
  const yan = kg(i.yukseklik + 10, i.en, 0.8, 0.8) * 2;
  const body = boyKg + yan;
  return { kg: body, euro: body * i.islem, m2: 0 };
}

const CALC: Record<TezgahKind, (input: TezgahInput) => { kg: number; euro: number; m2: number }> = {
  'pas-calisma': pasCalisma,
  'pas-taban': pasTaban,
  'pas-dolap': pasDolap,
  'pas-evye': pasEvye,
  'pas-evye-dolap': pasEvyeDolap,
  'pas-sebze': pasSebze,
  'pas-kazan': pasKazan,
  'poli-calisma': poliCalisma,
  'poli-taban': poliTaban,
  'poli-dolap': poliDolap,
  'tas-calisma': tasCalisma,
  'tas-taban': tasTaban,
  'tas-dolap': tasDolap,
  'raf-istif': rafIstif,
  'raf-duvar': rafDuvar,
  'dolap-duvar': dolapDuvar,
  'dav-duvar': davDuvar,
  'dav-kutu': davKutu,
  'dav-orta': davOrta,
};

export type TezgahQuote = {
  euro: number;
  kg: number;
  m2: number;
  title: string;
  detail: string;
};

function cm(value: number) {
  return String(Math.round(n(value) * 10) / 10).replace(/\.0$/, '');
}

export function quoteTezgah(kind: TezgahKind, raw: TezgahInput): TezgahQuote {
  const input: TezgahInput = {
    ...raw,
    boy: n(raw.boy), en: n(raw.en), yukseklik: n(raw.yukseklik), ayak: n(raw.ayak),
    rafAdet: n(raw.rafAdet), filtreAdet: n(raw.filtreAdet), islem: n(raw.islem),
    evye4040: n(raw.evye4040), evye4050: n(raw.evye4050), evye5050: n(raw.evye5050), evye5060: n(raw.evye5060),
  };
  const meta = TEZGAH_KINDS.find((item) => item.id === kind)!;
  const result = CALC[kind](input);
  const bits = [`${cm(input.boy)} × ${cm(input.en)} cm`];
  if (!['raf-duvar'].includes(kind)) bits[0] = `${cm(input.boy)} × ${cm(input.en)} × ${cm(input.yukseklik)} cm`;
  if (['pas-calisma', 'pas-taban', 'pas-dolap', 'pas-evye', 'pas-evye-dolap', 'pas-sebze', 'pas-kazan', 'poli-calisma', 'poli-taban', 'poli-dolap', 'tas-calisma', 'tas-taban', 'tas-dolap', 'raf-istif'].includes(kind)) {
    bits.push(`${cm(input.ayak)} ayak`);
  }
  if (['raf-istif', 'raf-duvar'].includes(kind)) bits.push(`${cm(input.rafAdet)} raf`);
  if (['pas-taban', 'pas-dolap', 'poli-taban', 'poli-dolap', 'tas-taban', 'tas-dolap'].includes(kind)) bits.push(input.araRaf === 'VAR' ? 'ara raf var' : 'ara raf yok');
  if (['pas-evye', 'pas-sebze'].includes(kind)) bits.push(input.tabanRaf === 'VAR' ? 'taban rafı var' : 'taban rafı yok');
  if (['pas-dolap', 'pas-evye-dolap', 'poli-dolap', 'tas-dolap'].includes(kind) && input.kapi !== 'YOK') bits.push(`${input.kapi.toLocaleLowerCase('tr-TR')} kapı`);
  if (kind.startsWith('tas-')) bits.push(input.tas.toLocaleLowerCase('tr-TR'));
  for (const sink of EVYE) {
    const qty = input[sink.key];
    if (qty > 0) bits.push(`${cm(qty)} × evye ${sink.label}`);
  }
  if (kind === 'dav-duvar' || kind === 'dav-kutu') {
    bits.push(input.filtre === 'VAR' ? `filtre var${kind === 'dav-duvar' ? `, ${cm(input.filtreAdet)} adet` : ''}` : 'filtresiz');
  }
  const title = meta.group === 'paslanmaz'
    ? `Paslanmaz ${meta.label}`
    : meta.group === 'tas'
      ? `${input.tas === 'GRANİT' ? 'Granit' : 'Mermer'} ${meta.label}`
      : meta.label;
  return {
    euro: round2(result.euro),
    kg: round2(result.kg),
    m2: round2(result.m2),
    title,
    detail: bits.join(', '),
  };
}
