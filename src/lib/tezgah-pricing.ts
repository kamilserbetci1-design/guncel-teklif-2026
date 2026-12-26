/** Tezgah Fiyat Hesaplama.xlsx formülleri. Sonuç euro, KDV hariç. */

export type TezgahGroup = 'paslanmaz' | 'polietilen' | 'tas' | 'raf';
export type YesNo = 'VAR' | 'YOK';
export type Door = 'SÜRGÜ' | 'ÇARPMA' | 'YOK';
export type Stone = 'GRANİT' | 'MERMER';
export type SteelGrade = '430' | '304';
export type EvyeYon = 'SOL' | 'SAG' | 'ORTA';
// BYM görsellerinin dosya adları makine girişinin tarafını belirtir.
export const BYM_GIRIS = [
  { id: 'SAG', label: 'Solda', detail: 'Makine girişi solda, evye sağda', image: '/tezgah/pas-bym-sol.png' },
  { id: 'SOL', label: 'Sağda', detail: 'Makine girişi sağda, evye solda', image: '/tezgah/pas-bym-sag.png' },
] as const;
export const EVYE_YON: { id: EvyeYon; label: string }[] = [
  { id: 'SOL', label: 'Sol Yönde' },
  { id: 'SAG', label: 'Sağ Yönde' },
  { id: 'ORTA', label: 'Evye Ortada' },
];
export type SacKey = 'ust' | 'perde' | 'konsol' | 'taban' | 'govde' | 'kapi' | 'havuz' | 'raf' | 'takviye';
export type SacMap = Record<SacKey, number>;
export const SAC_MM = [0.5, 0.6, 0.8, 1, 1.2, 1.5, 2] as const;
export const POLI_CM = [2, 4, 8] as const;
export type TezgahKind =
  | 'pas-calisma'
  | 'pas-taban'
  | 'pas-dolap'
  | 'pas-evye'
  | 'pas-evye-dolap'
  | 'pas-sebze'
  | 'pas-kazan'
  | 'pas-cop-siyirma'
  | 'pas-bym'
  | 'poli-calisma'
  | 'poli-taban'
  | 'poli-dolap'
  | 'tas-calisma'
  | 'tas-taban'
  | 'tas-dolap'
  | 'raf-istif'
  | 'raf-duvar'
  | 'dolap-duvar'
  | 'dolap-duvar-acik'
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
  evyeYon: EvyeYon;
  islem: number;
  ozgul: number;
  sac: SacMap;
  poliCm: number;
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
  { id: 'pas-calisma', group: 'paslanmaz', label: 'Çalışma Tezgahı' },
  { id: 'pas-taban', group: 'paslanmaz', label: 'Taban Raflı Çalışma Tezgahı' },
  { id: 'pas-dolap', group: 'paslanmaz', label: 'Dolaplı Çalışma Tezgahı' },
  { id: 'pas-evye', group: 'paslanmaz', label: 'Evyeli Çalışma Tezgahı' },
  { id: 'pas-evye-dolap', group: 'paslanmaz', label: 'Evyeli Dolaplı Tezgah' },
  { id: 'pas-sebze', group: 'paslanmaz', label: 'Sebze Yıkama Tezgahı' },
  { id: 'pas-kazan', group: 'paslanmaz', label: 'Kazan Yıkama Tezgahı' },
  { id: 'pas-cop-siyirma', group: 'paslanmaz', label: 'Çöp Sıyırma Tezgahı' },
  { id: 'pas-bym', group: 'paslanmaz', label: 'BYM Girişli Evyeli Tezgah' },
  { id: 'poli-calisma', group: 'polietilen', label: 'Polietilen Tablalı Çalışma Tezgahı' },
  { id: 'poli-taban', group: 'polietilen', label: 'Polietilen Tablalı Taban Raflı' },
  { id: 'poli-dolap', group: 'polietilen', label: 'Polietilen Tablalı Dolaplı Tezgah' },
  { id: 'tas-calisma', group: 'tas', label: 'Tablalı Çalışma Tezgahı' },
  { id: 'tas-taban', group: 'tas', label: 'Tablalı Taban Raflı Çalışma Tezgahı' },
  { id: 'tas-dolap', group: 'tas', label: 'Tablalı Dolaplı Çalışma Tezgahı' },
  { id: 'raf-istif', group: 'raf', label: 'İstif Rafı' },
  { id: 'raf-duvar', group: 'raf', label: 'Duvar Rafı' },
  { id: 'dolap-duvar', group: 'raf', label: 'Sürgü Kapaklı Duvar Dolabı' },
  { id: 'dolap-duvar-acik', group: 'raf', label: 'Duvar Dolabı' },
  { id: 'dav-duvar', group: 'raf', label: 'Duvar Tip Davlumbaz' },
  { id: 'dav-kutu', group: 'raf', label: 'Kutu Tip Davlumbaz' },
  { id: 'dav-orta', group: 'raf', label: 'Orta Tip Davlumbaz' },
];

export function defaultSac(kind: TezgahKind): SacMap {
  const sac: SacMap = { ust: 0.8, perde: 0.8, konsol: 0.8, taban: 0.8, govde: 0.8, kapi: 0.8, havuz: 0.8, raf: 0.8, takviye: 0.8 };
  if (kind === 'pas-dolap' || kind === 'pas-evye' || kind === 'pas-bym' || kind === 'pas-sebze') sac.ust = 1;
  if (kind === 'pas-evye-dolap') {
    sac.taban = 0.6;
    sac.perde = 0.6;
    sac.govde = 0.6;
    sac.kapi = 0.6;
  }
  if (kind === 'poli-calisma' || kind === 'tas-calisma') sac.konsol = 1;
  if (kind === 'raf-istif') {
    sac.raf = 0.6;
    sac.takviye = 0.6;
  }
  if (kind === 'dav-duvar') sac.govde = 1;
  return sac;
}

export function defaultTezgahInput(kind: TezgahKind): TezgahInput {
  const group = TEZGAH_KINDS.find((item) => item.id === kind)?.group || 'paslanmaz';
  const base: TezgahInput = {
    boy: 100, en: 70, yukseklik: 85, ayak: 4, rafAdet: 2,
    araRaf: 'YOK', tabanRaf: 'YOK', kapi: 'YOK', tas: 'GRANİT',
    filtre: 'VAR', filtreAdet: 5,
    evye4040: 0, evye4050: 0, evye5050: 0, evye5060: 0, evyeYon: 'SOL',
    islem: ISLEM[group],
    ozgul: 0.8,
    sac: defaultSac(kind),
    poliCm: 4,
  };
  if (kind === 'pas-dolap') return { ...base, araRaf: 'VAR', kapi: 'SÜRGÜ' };
  if (kind === 'pas-evye') return { ...base, evye4050: 1 };
  if (kind === 'pas-bym') return { ...base, boy: 120, yukseklik: 90, evye4050: 1 };
  if (kind === 'pas-evye-dolap') return { ...base, evye4050: 1, kapi: 'SÜRGÜ' };
  if (kind === 'tas-calisma') return { ...base, tas: 'MERMER' };
  if (kind === 'tas-taban' || kind === 'tas-dolap') return { ...base, boy: 120, en: 50 };
  if (kind === 'raf-istif') return { ...base, boy: 130, en: 65, yukseklik: 150, rafAdet: 4 };
  if (kind === 'raf-duvar') return { ...base, boy: 80, en: 40, rafAdet: 2 };
  if (kind === 'dolap-duvar' || kind === 'dolap-duvar-acik') return { ...base, boy: 100, en: 30, yukseklik: 60 };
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

type Part = { label: string; kg: number; euro: number; sacKey?: SacKey };
type MathResult = { kg: number; euro: number; m2: number; lines: Part[]; rawKg: number; rawEuro: number };

function pack(lines: Part[], m2 = 0): MathResult {
  const rawKg = lines.reduce((sum, line) => sum + line.kg, 0);
  const rawEuro = lines.reduce((sum, line) => sum + line.euro, 0);
  return {
    kg: round2(rawKg),
    euro: round2(rawEuro),
    rawKg,
    rawEuro,
    m2,
    lines: lines
      .filter((line) => Math.abs(line.kg) > 0.0001 || Math.abs(line.euro) > 0.001)
      .map((line) => ({ label: line.label, kg: round2(line.kg), euro: round2(line.euro), sacKey: line.sacKey })),
  };
}

const sheet = (i: TezgahInput, a: number, b: number, key: SacKey) => kg(a, b, i.ozgul, i.sac[key]);
const piece = (label: string, weight: number, islem: number, sacKey?: SacKey, factor = 1): Part => ({
  label, kg: weight, euro: weight * islem * factor, sacKey,
});

function pasCalisma(i: TezgahInput) {
  const ust = sheet(i, i.boy + 14, i.en + 14, 'ust');
  const perde = sheet(i, (i.boy - 8) * 2 + (i.en - 8) * 2, 16, 'perde');
  const konsol = sheet(i, i.boy + i.en * 2, 13, 'konsol');
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  return pack([
    piece('Üst tabla', ust, i.islem, 'ust'),
    piece('Perde', perde, i.islem, 'perde'),
    piece('Konsol', konsol, i.islem, 'konsol'),
    piece('Ayak', ayak, i.islem),
  ]);
}

function withExtraLabor(base: MathResult, label: string): MathResult {
  // Standart tezgâhın kuruşa yuvarlanmış maliyetine işçilik bir kez eklenir.
  const labor = Math.round(Math.round(base.euro * 100) * 5 / 100) / 100;
  return {
    ...base,
    rawEuro: base.rawEuro + labor,
    euro: round2(base.euro + labor),
    lines: [...base.lines, { label, kg: 0, euro: labor }],
  };
}

function pasTaban(i: TezgahInput) {
  const ust = sheet(i, i.boy + 14, i.en + 14, 'ust');
  const taban = sheet(i, i.boy + 14, i.en + 10, 'taban');
  const perde = sheet(i, i.boy * 3 + i.en * 2, 13, 'perde');
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban + perde * 0.3 : 0;
  return pack([
    piece('Üst tabla', ust, i.islem, 'ust'),
    piece('Taban rafı', taban, i.islem, 'taban'),
    piece('Perde ve takviye', perde, i.islem, 'perde'),
    piece('Ayak', ayak, i.islem),
    piece('Ara raf', ara, i.islem),
  ]);
}

function pasDolap(i: TezgahInput) {
  const ust = sheet(i, i.boy + 14, i.en + 14, 'ust');
  const taban = sheet(i, i.boy + 14 - 3, i.en + 14 - 4, 'taban');
  const perde = sheet(i, i.boy, 60, 'perde');
  const govde = sheet(i, i.boy + i.en * 2 + 14, i.yukseklik - 5, 'govde');
  const ayak = ayakDolap(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban : 0;
  const kapi = kapiKg(i.boy, i.yukseklik, i.ozgul, i.sac.kapi, i.kapi);
  return pack([
    piece('Üst tabla', ust, i.islem, 'ust'),
    piece('Taban rafı', taban, i.islem, 'taban'),
    piece('Perde ve takviye', perde, i.islem, 'perde'),
    piece('Gövde', govde, i.islem, 'govde'),
    piece('Ayak', ayak, i.islem),
    piece('Ara raf', ara, i.islem),
    piece(i.kapi === 'YOK' ? 'Kapı yok' : `Kapı · ${i.kapi.toLocaleLowerCase('tr-TR')}`, kapi, i.islem, 'kapi'),
  ]);
}

function pasEvye(i: TezgahInput) {
  const ust = sheet(i, i.boy + 14, i.en + 14, 'ust');
  const perdeLen = (i.boy - 8) + (i.en - 8) * 2;
  const perde = i.tabanRaf === 'VAR'
    ? (perdeLen * 40 * i.ozgul * i.sac.perde) / 700
    : sheet(i, perdeLen, 40, 'perde');
  const konsol = sheet(i, i.boy - 8 + i.en * 2, 13, 'konsol');
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const taban = i.tabanRaf === 'VAR' ? sheet(i, i.boy + 14, i.en + 10, 'taban') : 0;
  const body = ust + perde + konsol + ayak + taban;
  return pack([
    piece('Üst tabla', ust, i.islem, 'ust'),
    piece('Perde ve takviye', perde, i.islem, 'perde'),
    piece('Konsol', konsol, i.islem, 'konsol'),
    piece('Ayak', ayak, i.islem),
    piece('Taban rafı', taban, i.islem, 'taban'),
    { label: 'İşçilik %5', kg: 0, euro: body * 0.05 * i.islem },
    ...sinkLines(i),
  ]);
}

function pasEvyeDolap(i: TezgahInput) {
  const ust = sheet(i, i.boy + 14, i.en + 14, 'ust');
  const taban = sheet(i, i.boy + 14, i.en + 10, 'taban');
  const perde = sheet(i, i.boy, 60, 'perde');
  const govde = sheet(i, i.boy + i.en * 2 + 14, i.yukseklik - 5, 'govde');
  const ayak = ayakDolap(i.yukseklik, i.ayak);
  const kapi = kapiKg(i.boy, i.yukseklik, i.ozgul, i.sac.kapi, i.kapi);
  const ara = i.araRaf === 'VAR' ? taban : 0;
  const body = ust + taban + perde + govde + ayak + kapi + ara;
  return pack([
    piece('Üst tabla', ust, i.islem, 'ust'),
    piece('Taban rafı', taban, i.islem, 'taban'),
    piece('Perde ve takviye', perde, i.islem, 'perde'),
    piece('Gövde', govde, i.islem, 'govde'),
    piece('Ayak', ayak, i.islem),
    piece('Ara raf', ara, i.islem, 'taban'),
    piece(i.kapi === 'YOK' ? 'Kapı yok' : `Kapı · ${i.kapi.toLocaleLowerCase('tr-TR')}`, kapi, i.islem, 'kapi'),
    { label: 'İşçilik %5', kg: 0, euro: body * 0.05 * i.islem },
    ...sinkLines(i),
  ]);
}

function sinkLines(i: TezgahInput): Part[] {
  return EVYE.flatMap((sink) => {
    const qty = i[sink.key];
    if (!(qty > 0)) return [];
    return [{ label: `Evye ${sink.label} × ${qty}`, kg: 0, euro: qty * sink.price }];
  });
}

function pasSebze(i: TezgahInput) {
  const ust = sheet(i, i.boy + 14, i.en + 14, 'ust');
  const perde = sheet(i, i.boy + i.en * 2, 70, 'perde');
  const havuz = sheet(i, i.boy + 20, i.en + 40, 'havuz');
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const taban = i.tabanRaf === 'VAR' ? ust * 0.9 : 0;
  const body = ust + perde + havuz + ayak;
  return pack([
    piece('Üst tabla', ust, i.islem, 'ust'),
    piece('Perde, süzme sacı, konsol', perde, i.islem, 'perde'),
    piece('Havuz', havuz, i.islem, 'havuz'),
    piece('Ayak', ayak, i.islem),
    piece('Taban rafı', taban, i.islem),
    { label: 'İşçilik %5', kg: body * 0.05, euro: body * 0.05 * i.islem },
  ]);
}

function pasKazan(i: TezgahInput) {
  const ust = sheet(i, i.boy + 14, i.en + 41, 'ust');
  const mazgal = sheet(i, i.boy + i.en * 2, 70, 'perde');
  const havuz = sheet(i, i.boy + 10, i.en + 10, 'havuz');
  const konsol = sheet(i, i.boy, 13, 'konsol');
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  return pack([
    piece('Üst tabla', ust, i.islem, 'ust'),
    piece('Mazgal, perde, konsol', mazgal, i.islem, 'perde'),
    piece('Havuz', havuz, i.islem, 'havuz'),
    piece('Konsol', konsol, i.islem, 'konsol'),
    piece('Ayak', ayak, i.islem),
  ]);
}

function poliThickness(i: TezgahInput) {
  return (POLI_CM as readonly number[]).includes(i.poliCm) ? i.poliCm : 4;
}

function poliTablaKg(i: TezgahInput) {
  return kg(i.boy, i.en + 6, 0.96, poliThickness(i));
}

function poliSteelParts(i: TezgahInput) {
  const perde = sheet(i, (i.boy - 8) * 2 + (i.en - 8) * 2, 16, 'perde');
  const konsol = sheet(i, i.boy + i.en * 2, 13, 'konsol');
  const adet = takviyeAdet(i.boy);
  const takviye = sheet(i, i.en - 15.1, 19, 'takviye') * adet;
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  return [
    piece('Perde', perde, i.islem, 'perde'),
    piece('Konsol', konsol, i.islem, 'konsol'),
    piece('Takviye', takviye, i.islem, 'takviye'),
    piece('Ayak', ayak, i.islem),
  ];
}

function poliCalisma(i: TezgahInput) {
  const tabla = poliTablaKg(i);
  return pack([
    { label: `Üst tabla · polietilen ${poliThickness(i)} cm`, kg: tabla, euro: tabla * POLI_KG },
    ...poliSteelParts(i),
  ]);
}

function poliTaban(i: TezgahInput) {
  const tabla = poliTablaKg(i);
  const taban = sheet(i, i.boy + 14, i.en + 14, 'taban');
  const perde = sheet(i, i.boy * 3 + i.en * 4, 16, 'perde');
  const adet = takviyeAdet(i.boy);
  const takviyeKg = (i.en - 15.1) * 19 * i.ozgul * i.sac.takviye * adet;
  const takviye = i.araRaf === 'VAR' ? takviyeKg / 500 : takviyeKg / 1000;
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban : 0;
  return pack([
    { label: `Üst tabla · polietilen ${poliThickness(i)} cm`, kg: tabla, euro: tabla * POLI_KG },
    piece('Taban rafı', taban, i.islem, 'taban'),
    piece('Perde ve konsol', perde, i.islem, 'perde'),
    piece('Takviye', takviye, i.islem, 'takviye'),
    piece('Ayak', ayak, i.islem),
    piece('Ara raf', ara, i.islem),
  ]);
}

function poliDolap(i: TezgahInput) {
  const tabla = poliTablaKg(i);
  const taban = sheet(i, i.boy + 14, i.en + 14, 'taban');
  const perde = sheet(i, i.boy, 20, 'perde') * takviyeAdet(i.boy);
  const govde = sheet(i, i.boy + i.en * 2 + 14, i.yukseklik - 5, 'govde');
  const ayak = ayakDolap(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban : 0;
  const kapi = kapiKg(i.boy, i.yukseklik, i.ozgul, i.sac.kapi, i.kapi);
  return pack([
    { label: `Üst tabla · polietilen ${poliThickness(i)} cm`, kg: tabla, euro: tabla * POLI_KG },
    piece('Taban rafı', taban, i.islem, 'taban'),
    piece('Perde ve takviye', perde, i.islem, 'perde'),
    piece('Gövde', govde, i.islem, 'govde'),
    piece('Ayak', ayak, i.islem),
    piece('Ara raf', ara, i.islem),
    piece(i.kapi === 'YOK' ? 'Kapı yok' : `Kapı · ${i.kapi.toLocaleLowerCase('tr-TR')}`, kapi, i.islem, 'kapi'),
  ]);
}

function stoneM2(i: TezgahInput) {
  return (i.boy * (i.en + 6)) / 10000;
}

function tasCalisma(i: TezgahInput) {
  const m2 = stoneM2(i);
  const tablaEuro = m2 * (i.tas === 'GRANİT' ? GRANIT_M2 : MERMER_M2);
  return pack([
    { label: `Üst tabla · ${i.tas.toLocaleLowerCase('tr-TR')} ${round2(m2)} m²`, kg: 0, euro: tablaEuro },
    ...poliSteelParts(i),
  ], round2(m2));
}

function tasTaban(i: TezgahInput) {
  const m2 = stoneM2(i);
  const body = poliTaban(i);
  const tablaKg = poliTablaKg(i);
  const tablaEuro = m2 * (i.tas === 'GRANİT' ? GRANIT_M2 : MERMER_M2);
  const steelEuro = body.rawEuro - tablaKg * POLI_KG;
  const steelKg = body.rawKg - tablaKg;
  return pack([
    { label: `Üst tabla · ${i.tas.toLocaleLowerCase('tr-TR')} ${round2(m2)} m²`, kg: 0, euro: tablaEuro },
    { label: 'Paslanmaz gövde', kg: steelKg, euro: steelEuro },
  ], round2(m2));
}

function tasDolap(i: TezgahInput) {
  const m2 = stoneM2(i);
  const body = poliDolap(i);
  const tablaKg = poliTablaKg(i);
  const tablaEuro = m2 * (i.tas === 'GRANİT' ? GRANIT_M2 : MERMER_M2);
  return pack([
    { label: `Üst tabla · ${i.tas.toLocaleLowerCase('tr-TR')} ${round2(m2)} m²`, kg: 0, euro: tablaEuro },
    { label: 'Paslanmaz gövde', kg: body.rawKg - tablaKg, euro: body.rawEuro - tablaKg * POLI_KG },
  ], round2(m2));
}

function rafIstif(i: TezgahInput) {
  const raflar = sheet(i, i.boy + 10, i.en + 10, 'raf') * i.rafAdet;
  const takviye = sheet(i, i.boy, 20, 'takviye') * i.rafAdet;
  const ayak = (i.yukseklik * (i.ayak / 100) - 0.6) * AYAK_KG;
  return pack([
    piece('Raflar', raflar, i.islem, 'raf'),
    piece('Takviye', takviye, i.islem, 'takviye'),
    piece('Ayak', ayak, i.islem),
  ]);
}

function rafDuvar(i: TezgahInput) {
  const raf = sheet(i, i.boy + 10, i.en + 15, 'raf');
  const konsol = i.boy < 200 ? 2 : 3;
  return pack([
    piece(`Raf × ${i.rafAdet}`, raf * i.rafAdet, i.islem, 'raf'),
    piece(`Konsol × ${i.rafAdet}`, konsol * i.rafAdet, i.islem),
  ]);
}

function dolapDuvar(i: TezgahInput, withDoor: boolean) {
  const ust = sheet(i, i.boy + 10, i.en + 10, 'ust');
  const govde = sheet(i, i.boy + i.en * 2 + 10, i.yukseklik + 10, 'govde');
  const taban = sheet(i, i.boy + 10, i.en + 5, 'taban') * 2;
  const kapi = withDoor ? sheet(i, i.boy, i.yukseklik, 'kapi') * 2 : 0;
  return pack([
    piece('Üst', ust, i.islem, 'ust'),
    piece('Gövde', govde, i.islem, 'govde'),
    piece('Taban ve ara raf', taban, i.islem, 'taban'),
    piece(withDoor ? 'Sürgü kapı' : 'Kapı', kapi, i.islem, withDoor ? 'kapi' : undefined),
  ]);
}

function davDuvar(i: TezgahInput) {
  const boyKg = sheet(i, i.en - 40 + 134, i.boy, 'govde');
  const yan = sheet(i, i.yukseklik + 10, i.en, 'govde') * 2;
  const body = boyKg + yan;
  const filtreEuro = i.filtre === 'VAR' ? (36 * i.boy * i.ozgul) / 1000 + i.filtreAdet * 10 : 0;
  return pack([
    piece('Gövde', body, i.islem, 'govde'),
    { label: i.filtre === 'VAR' ? `Filtre × ${i.filtreAdet}` : 'Filtresiz', kg: 0, euro: filtreEuro },
  ]);
}

export function kutuFiltreAdet(boy: number) {
  return n(boy) / 50;
}

function davKutu(i: TezgahInput) {
  const boyKg = sheet(i, i.en + 130, i.boy, 'govde');
  const yan = sheet(i, i.yukseklik + 10, i.en, 'govde') * 2;
  const body = boyKg + yan;
  const adet = kutuFiltreAdet(i.boy);
  const filtreEuro = i.filtre === 'VAR' ? (35 * i.boy * i.ozgul * i.sac.govde) / 1000 + adet * 10 : 0;
  return pack([
    piece('Gövde', body, i.islem, 'govde'),
    { label: i.filtre === 'VAR' ? `Filtre × ${round2(adet)}` : 'Filtresiz', kg: 0, euro: filtreEuro },
  ]);
}

function davOrta(i: TezgahInput) {
  const boyKg = sheet(i, i.en - 40 + 152, i.boy, 'govde');
  const yan = sheet(i, i.yukseklik + 10, i.en, 'govde') * 2;
  return pack([piece('Gövde', boyKg + yan, i.islem, 'govde')]);
}

const CALC: Record<TezgahKind, (input: TezgahInput) => MathResult> = {
  'pas-calisma': pasCalisma,
  'pas-taban': pasTaban,
  'pas-dolap': pasDolap,
  'pas-evye': pasEvye,
  'pas-evye-dolap': pasEvyeDolap,
  'pas-sebze': pasSebze,
  'pas-kazan': pasKazan,
  'pas-cop-siyirma': (i) => withExtraLabor(pasCalisma(i), 'Çöp sıyırma işçiliği (%5)'),
  'pas-bym': (i) => withExtraLabor(pasEvye(i), 'BYM giriş işçiliği (%5)'),
  'poli-calisma': poliCalisma,
  'poli-taban': poliTaban,
  'poli-dolap': poliDolap,
  'tas-calisma': tasCalisma,
  'tas-taban': tasTaban,
  'tas-dolap': tasDolap,
  'raf-istif': rafIstif,
  'raf-duvar': rafDuvar,
  'dolap-duvar': (input) => dolapDuvar(input, true),
  'dolap-duvar-acik': (input) => dolapDuvar(input, false),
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
  lines: Part[];
  image: string;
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
    evyeYon: raw.evyeYon === 'SAG' || raw.evyeYon === 'ORTA' ? raw.evyeYon : 'SOL',
    ozgul: n(raw.ozgul) || 0.8,
    sac: { ...defaultSac(kind), ...raw.sac },
    poliCm: (POLI_CM as readonly number[]).includes(raw.poliCm) ? raw.poliCm : 4,
  };
  const meta = TEZGAH_KINDS.find((item) => item.id === kind)!;
  const result = CALC[kind](input);
  const bits = [`${cm(input.boy)} × ${cm(input.en)} cm`];
  if (!['raf-duvar'].includes(kind)) bits[0] = `${cm(input.boy)} × ${cm(input.en)} × ${cm(input.yukseklik)} cm`;
  if (['pas-calisma', 'pas-taban', 'pas-dolap', 'pas-evye', 'pas-bym', 'pas-evye-dolap', 'pas-sebze', 'pas-kazan', 'pas-cop-siyirma', 'poli-calisma', 'poli-taban', 'poli-dolap', 'tas-calisma', 'tas-taban', 'tas-dolap', 'raf-istif'].includes(kind)) {
    bits.push(`${cm(input.ayak)} ayak`);
  }
  if (['raf-istif', 'raf-duvar'].includes(kind)) bits.push(`${cm(input.rafAdet)} raf`);
  if (['pas-taban', 'pas-dolap', 'poli-taban', 'poli-dolap', 'tas-taban', 'tas-dolap'].includes(kind)) bits.push(input.araRaf === 'VAR' ? 'ara raf var' : 'ara raf yok');
  if (['pas-evye', 'pas-bym', 'pas-sebze'].includes(kind)) bits.push(input.tabanRaf === 'VAR' ? 'taban rafı var' : 'taban rafı yok');
  if (kind === 'pas-bym') bits.push(bymDirection(input.evyeYon).detail);
  if (['pas-dolap', 'pas-evye-dolap', 'poli-dolap', 'tas-dolap'].includes(kind) && input.kapi !== 'YOK') bits.push(`${input.kapi.toLocaleLowerCase('tr-TR')} kapı`);
  if (kind.startsWith('tas-')) bits.push(input.tas.toLocaleLowerCase('tr-TR'));
  for (const sink of EVYE) {
    const qty = input[sink.key];
    if (qty > 0) bits.push(`${cm(qty)} × evye ${sink.label}`);
  }
  if (kind === 'dav-duvar' || kind === 'dav-kutu') {
    bits.push(input.filtre === 'VAR' ? `filtre var${kind === 'dav-duvar' ? `, ${cm(input.filtreAdet)} adet` : ''}` : 'filtresiz');
  }
  const title = productBaseName(kind, input, meta);
  return {
    euro: result.euro,
    kg: result.kg,
    m2: result.m2,
    lines: result.lines,
    title,
    detail: bits.join(', '),
    image: tezgahImage(kind, input),
  };
}

function bymDirection(evyeYon: EvyeYon) {
  return BYM_GIRIS.find((option) => option.id === evyeYon) ?? BYM_GIRIS[1];
}

export function tezgahImage(kind: TezgahKind, i: TezgahInput) {
  const sinks = n(i.evye4040) + n(i.evye4050) + n(i.evye5050) + n(i.evye5060);
  if (kind === 'pas-calisma') return '/tezgah/pas-calisma.png';
  if (kind === 'pas-taban') return i.araRaf === 'VAR' ? '/tezgah/pas-taban-ara.png' : '/tezgah/pas-taban.png';
  if (kind === 'pas-dolap') {
    if (i.kapi === 'YOK') return i.araRaf === 'VAR' ? '/tezgah/pas-dolap-acik-ara.png' : '/tezgah/pas-dolap-acik.png';
    if (i.kapi === 'ÇARPMA') return '/tezgah/pas-dolap-carpma.png';
    return '/tezgah/pas-dolap.png';
  }
  if (kind === 'pas-bym') {
    return bymDirection(i.evyeYon).image;
  }
  if (kind === 'pas-evye') {
    const side = i.evyeYon === 'SAG' ? '-sag' : i.evyeYon === 'ORTA' ? '-orta' : '';
    if (sinks >= 2 && i.tabanRaf === 'VAR') return `/tezgah/pas-evye-cift-taban${side}.png`;
    if (sinks >= 2) return `/tezgah/pas-evye-cift${side}.png`;
    if (i.tabanRaf === 'VAR') return `/tezgah/pas-evye-taban${side}.png`;
    return `/tezgah/pas-evye${side}.png`;
  }
  if (kind === 'pas-evye-dolap') {
    const side = i.evyeYon === 'SAG' ? '-sag' : i.evyeYon === 'ORTA' ? '-orta' : '';
    const cift = sinks >= 2 ? '-cift' : '';
    const door = i.kapi === 'ÇARPMA' ? '-carpma' : i.kapi === 'YOK' ? '-acik' : '';
    const ara = i.araRaf === 'VAR' && !(i.evyeYon === 'ORTA' && i.kapi !== 'YOK') ? '-ara' : '';
    return `/tezgah/pas-evye-dolap${door}${cift}${ara}${side}.png`;
  }
  if (kind === 'pas-kazan') return '/tezgah/pas-kazan.png';
  if (kind === 'pas-cop-siyirma') return '/tezgah/pas-cop-siyirma.png';
  if (kind === 'pas-sebze') return '/tezgah/pas-sebze.png';
  if (kind === 'poli-calisma') return '/tezgah/poli-calisma.png';
  if (kind === 'poli-taban') return '/tezgah/poli-taban.jpg';
  if (kind === 'poli-dolap') return '/tezgah/poli-dolap.png';
  if (kind === 'tas-calisma') return i.tas === 'GRANİT' ? '/tezgah/granit-taban.jpg' : '/tezgah/mermer-calisma.png';
  if (kind === 'tas-taban') return i.tas === 'GRANİT' ? '/tezgah/granit-taban.jpg' : '/tezgah/mermer-taban.png';
  if (kind === 'tas-dolap') return i.tas === 'GRANİT' ? '/tezgah/granit-dolap.jpg' : '/tezgah/mermer-dolap.png';
  if (kind === 'raf-istif') return '/tezgah/raf-istif.png';
  if (kind === 'raf-duvar') return i.rafAdet >= 2 ? '/tezgah/raf-duvar-2.png' : '/tezgah/raf-duvar-1.png';
  if (kind === 'dolap-duvar') return '/tezgah/dolap-duvar.png';
  if (kind === 'dolap-duvar-acik') return '/tezgah/dolap-duvar-acik.png';
  if (kind === 'dav-duvar') return '/tezgah/dav-duvar.png';
  if (kind === 'dav-kutu') return '/tezgah/dav-kutu.png';
  if (kind === 'dav-orta') return '/tezgah/dav-orta.png';
  return '';
}

const ARA_RAF_KINDS = new Set<TezgahKind>(['pas-taban', 'pas-dolap', 'pas-evye-dolap', 'poli-taban', 'poli-dolap', 'tas-taban', 'tas-dolap']);
const DOLAP_KINDS = new Set<TezgahKind>(['pas-dolap', 'poli-dolap', 'tas-dolap']);
const DOOR_KINDS = new Set<TezgahKind>(['pas-dolap', 'pas-evye-dolap', 'poli-dolap', 'tas-dolap']);

function productBaseName(kind: TezgahKind, input: TezgahInput, meta = TEZGAH_KINDS.find((item) => item.id === kind)!) {
  if (kind === 'dolap-duvar' || kind === 'dolap-duvar-acik') return 'Paslanmaz Duvar Dolabı';
  if (meta.group === 'paslanmaz' || kind === 'raf-istif' || kind === 'raf-duvar' || kind.startsWith('dav-')) {
    return `Paslanmaz ${meta.label}`;
  }
  if (meta.group === 'tas') return `${input.tas === 'GRANİT' ? 'Granit' : 'Mermer'} ${meta.label}`;
  return meta.label;
}

export function tezgahLineName(kind: TezgahKind, raw: TezgahInput) {
  const input = { ...raw, boy: n(raw.boy) };
  const sinks = n(input.evye4040) + n(input.evye4050) + n(input.evye5050) + n(input.evye5060);
  const baseName = productBaseName(kind, input);
  const bits = [(kind === 'pas-evye' || kind === 'pas-bym') && sinks >= 2 ? baseName.replace('Evyeli', 'İki Evyeli') : baseName];
  if (ARA_RAF_KINDS.has(kind) && input.araRaf === 'VAR') bits.push('Ara Raflı');
  else if (DOLAP_KINDS.has(kind)) bits.push('Ara Rafsız');
  if (DOOR_KINDS.has(kind) && input.kapi === 'SÜRGÜ') bits.push('Sürgü Kapılı');
  if (DOOR_KINDS.has(kind) && input.kapi === 'ÇARPMA') bits.push('Çarpma Kapılı');
  if (kind === 'dolap-duvar') bits.push('Sürgü Kapaklı');
  if (kind === 'pas-bym') bits.push(`Makine Girişi ${bymDirection(input.evyeYon).label}`);
  if (kind === 'pas-evye' || kind === 'pas-evye-dolap') {
    bits.push(input.evyeYon === 'SAG' ? 'Sağ Yönde' : input.evyeYon === 'ORTA' ? 'Evye Ortada' : 'Sol Yönde');
  }
  return `${bits.join(', ')} (${cm(input.boy)} cm)`;
}

export function tezgahLineDescription(kind: TezgahKind, raw: TezgahInput, grade: SteelGrade) {
  const boy = cm(n(raw.boy));
  const en = cm(n(raw.en));
  const yukseklik = cm(n(raw.yukseklik));
  const size = kind === 'raf-duvar' ? `${boy}*${en} cm` : `${boy}*${en}*${yukseklik} cm`;
  const items = [
    `<li><strong>${size}</strong></li>`,
    `<li><strong>${grade} Kalite</strong></li>`,
  ];
  if (kind.startsWith('poli-')) {
    const thickness = (POLI_CM as readonly number[]).includes(raw.poliCm) ? raw.poliCm : 4;
    items.push(`<li><strong style="color:#dc2626">Polietilen Kalınlığı : ${thickness} cm</strong></li>`);
  }
  if (kind === 'pas-evye' || kind === 'pas-evye-dolap' || kind === 'pas-bym') {
    const sizes = EVYE.flatMap((sink) => {
      const qty = n(raw[sink.key]);
      if (qty <= 0) return [];
      return [qty > 1 ? `${sink.label} cm × ${cm(qty)}` : `${sink.label} cm`];
    });
    if (sizes.length) items.push(`<li><strong style="color:#dc2626">Evye Ölçüsü: ${sizes.join(', ')}</strong></li>`);
  }
  return `<ul>${items.join('')}</ul>`;
}
