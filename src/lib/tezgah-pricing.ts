/** Tezgah Fiyat Hesaplama.xlsx formülleri. Sonuç euro, KDV hariç. */

export type TezgahGroup = 'paslanmaz' | 'polietilen' | 'tas' | 'raf';
export type YesNo = 'VAR' | 'YOK';
export type Door = 'SÜRGÜ' | 'ÇARPMA' | 'YOK';
export type Stone = 'GRANİT' | 'MERMER';
export type SteelGrade = '430' | '304';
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
  { id: 'pas-calisma', group: 'paslanmaz', label: 'Çalışma Tezgahı' },
  { id: 'pas-taban', group: 'paslanmaz', label: 'Taban Raflı Çalışma Tezgahı' },
  { id: 'pas-dolap', group: 'paslanmaz', label: 'Dolaplı Çalışma Tezgahı' },
  { id: 'pas-evye', group: 'paslanmaz', label: 'Evyeli Çalışma Tezgahı' },
  { id: 'pas-evye-dolap', group: 'paslanmaz', label: 'Evyeli Dolaplı Tezgah' },
  { id: 'pas-sebze', group: 'paslanmaz', label: 'Sebze Yıkama Tezgahı' },
  { id: 'pas-kazan', group: 'paslanmaz', label: 'Kazan Yıkama Tezgahı' },
  { id: 'poli-calisma', group: 'polietilen', label: 'Polietilen Tablalı Çalışma Tezgahı' },
  { id: 'poli-taban', group: 'polietilen', label: 'Polietilen Tablalı Taban Raflı' },
  { id: 'poli-dolap', group: 'polietilen', label: 'Polietilen Tablalı Dolaplı Tezgah' },
  { id: 'tas-calisma', group: 'tas', label: 'Tablalı Çalışma Tezgahı' },
  { id: 'tas-taban', group: 'tas', label: 'Tablalı Taban Raflı Çalışma Tezgahı' },
  { id: 'tas-dolap', group: 'tas', label: 'Tablalı Dolaplı Çalışma Tezgahı' },
  { id: 'raf-istif', group: 'raf', label: 'İstif Rafı' },
  { id: 'raf-duvar', group: 'raf', label: 'Duvar Rafı' },
  { id: 'dolap-duvar', group: 'raf', label: 'Duvar Dolabı' },
  { id: 'dav-duvar', group: 'raf', label: 'Duvar Tip Davlumbaz' },
  { id: 'dav-kutu', group: 'raf', label: 'Kutu Tip Davlumbaz' },
  { id: 'dav-orta', group: 'raf', label: 'Orta Tip Davlumbaz' },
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

type Part = { label: string; kg: number; euro: number };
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
      .map((line) => ({ label: line.label, kg: round2(line.kg), euro: round2(line.euro) })),
  };
}

const weighed = (label: string, weight: number, islem: number, factor = 1): Part => ({
  label, kg: weight, euro: weight * islem * factor,
});

function pasCalisma(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 0.8);
  const perde = kg((i.boy - 8) * 2 + (i.en - 8) * 2, 16, 0.8, 0.8);
  const konsol = kg(i.boy + i.en * 2, 13, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  return pack([
    weighed('Üst tabla · 0,8 mm', ust, i.islem),
    weighed('Perde · 0,8 mm', perde, i.islem),
    weighed('Konsol · 0,8 mm', konsol, i.islem),
    weighed('Ayak', ayak, i.islem),
  ]);
}

function pasTaban(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 0.8);
  const taban = kg(i.boy + 14, i.en + 10, 0.8, 0.8);
  const perde = kg(i.boy * 3 + i.en * 2, 13, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban + perde * 0.3 : 0;
  return pack([
    weighed('Üst tabla · 0,8 mm', ust, i.islem),
    weighed('Taban rafı · 0,8 mm', taban, i.islem),
    weighed('Perde ve takviye · 0,8 mm', perde, i.islem),
    weighed('Ayak', ayak, i.islem),
    weighed('Ara raf', ara, i.islem),
  ]);
}

function pasDolap(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 1);
  const taban = kg(i.boy + 14 - 3, i.en + 14 - 4, 0.8, 0.8);
  const perde = kg(i.boy, 60, 0.8, 0.8);
  const govde = kg(i.boy + i.en * 2 + 14, i.yukseklik - 5, 0.8, 0.8);
  const ayak = ayakDolap(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban : 0;
  const kapi = kapiKg(i.boy, i.yukseklik, 0.8, 0.8, i.kapi);
  return pack([
    weighed('Üst tabla · 1 mm', ust, i.islem),
    weighed('Taban rafı · 0,8 mm', taban, i.islem),
    weighed('Perde ve takviye · 0,8 mm', perde, i.islem),
    weighed('Gövde · 0,8 mm', govde, i.islem),
    weighed('Ayak', ayak, i.islem),
    weighed('Ara raf', ara, i.islem),
    weighed(i.kapi === 'YOK' ? 'Kapı yok' : `Kapı · ${i.kapi.toLocaleLowerCase('tr-TR')}`, kapi, i.islem),
  ]);
}

function pasEvye(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 1);
  const perdeLen = (i.boy - 8) + (i.en - 8) * 2;
  const perde = i.tabanRaf === 'VAR' ? (perdeLen * 40 * 0.8 * 0.8) / 700 : kg(perdeLen, 40, 0.8, 0.8);
  const konsol = kg(i.boy - 8 + i.en * 2, 13, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const taban = i.tabanRaf === 'VAR' ? kg(i.boy + 14, i.en + 14 - 4, 0.8, 0.8) : 0;
  const body = ust + perde + konsol + ayak + taban;
  return pack([
    weighed('Üst tabla · 1 mm', ust, i.islem),
    weighed('Perde ve takviye · 0,8 mm', perde, i.islem),
    weighed('Konsol · 0,8 mm', konsol, i.islem),
    weighed('Ayak', ayak, i.islem),
    weighed('Taban rafı · 0,8 mm', taban, i.islem),
    { label: 'İşçilik %5', kg: 0, euro: body * 0.05 * i.islem },
    ...sinkLines(i),
  ]);
}

function pasEvyeDolap(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 0.8);
  const taban = kg(i.boy + 14, i.en + 14 - 4, 0.8, 0.6);
  const perde = kg(i.boy, 60, 0.8, 0.6);
  const govde = kg(i.boy + i.en * 2 + 14, i.yukseklik - 5, 0.8, 0.6);
  const ayak = ayakDolap(i.yukseklik, i.ayak);
  const kapi = kapiKg(i.boy, i.yukseklik, 0.8, 0.6, i.kapi);
  const body = ust + taban + perde + govde + ayak + kapi;
  return pack([
    weighed('Üst tabla · 0,8 mm', ust, i.islem),
    weighed('Taban rafı · 0,6 mm', taban, i.islem),
    weighed('Perde ve takviye · 0,6 mm', perde, i.islem),
    weighed('Gövde · 0,6 mm', govde, i.islem),
    weighed('Ayak', ayak, i.islem),
    weighed(i.kapi === 'YOK' ? 'Kapı yok' : `Kapı · ${i.kapi.toLocaleLowerCase('tr-TR')}`, kapi, i.islem),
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
  const ust = kg(i.boy + 14, i.en + 14, 0.8, 1);
  const perde = kg(i.boy + i.en * 2, 70, 0.8, 0.8);
  const havuz = kg(i.boy + 20, i.en + 40, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  const taban = i.tabanRaf === 'VAR' ? ust * 0.9 : 0;
  const body = ust + perde + havuz + ayak;
  return pack([
    weighed('Üst tabla · 1 mm', ust, i.islem),
    weighed('Perde, süzme sacı, konsol · 0,8 mm', perde, i.islem),
    weighed('Havuz · 0,8 mm', havuz, i.islem),
    weighed('Ayak', ayak, i.islem),
    weighed('Taban rafı', taban, i.islem),
    { label: 'İşçilik %5', kg: body * 0.05, euro: body * 0.05 * i.islem },
  ]);
}

function pasKazan(i: TezgahInput) {
  const ust = kg(i.boy + 14, i.en + 41, 0.8, 0.8);
  const mazgal = kg(i.boy + i.en * 2, 70, 0.8, 0.8);
  const havuz = kg(i.boy + 10, i.en + 10, 0.8, 0.8);
  const konsol = kg(i.boy, 13, 0.8, 0.8);
  const ayak = ayakBasit(i.yukseklik, i.ayak);
  return pack([
    weighed('Üst tabla · 0,8 mm', ust, i.islem),
    weighed('Mazgal, perde, konsol · 0,8 mm', mazgal, i.islem),
    weighed('Havuz · 0,8 mm', havuz, i.islem),
    weighed('Konsol · 0,8 mm', konsol, i.islem),
    weighed('Ayak', ayak, i.islem),
  ]);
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
  return pack([
    { label: 'Üst tabla · polietilen 4 cm', kg: tabla, euro: tabla * POLI_KG },
    weighed('Perde, konsol, takviye, ayak', steel, i.islem),
  ]);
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
  return pack([
    { label: 'Üst tabla · polietilen 4 cm', kg: tabla, euro: tabla * POLI_KG },
    weighed('Taban rafı · 0,8 mm', taban, i.islem),
    weighed('Perde ve konsol · 0,8 mm', perde, i.islem),
    weighed('Takviye · 0,8 mm', takviye, i.islem),
    weighed('Ayak', ayak, i.islem),
    weighed('Ara raf', ara, i.islem),
  ]);
}

function poliDolap(i: TezgahInput) {
  const tabla = kg(i.boy, i.en + 6, 0.96, 4);
  const taban = kg(i.boy + 14, i.en + 14, 0.8, 0.8);
  const perde = kg(i.boy, 20, 0.8, 0.8) * takviyeAdet(i.boy);
  const govde = kg(i.boy + i.en * 2 + 14, i.yukseklik - 5, 0.8, 0.8);
  const ayak = ayakDolap(i.yukseklik, i.ayak);
  const ara = i.araRaf === 'VAR' ? taban : 0;
  const kapi = kapiKg(i.boy, i.yukseklik, 0.8, 0.8, i.kapi);
  return pack([
    { label: 'Üst tabla · polietilen 4 cm', kg: tabla, euro: tabla * POLI_KG },
    weighed('Taban rafı · 0,8 mm', taban, i.islem),
    weighed('Perde ve takviye · 0,8 mm', perde, i.islem),
    weighed('Gövde · 0,8 mm', govde, i.islem),
    weighed('Ayak', ayak, i.islem),
    weighed('Ara raf', ara, i.islem),
    weighed(i.kapi === 'YOK' ? 'Kapı yok' : `Kapı · ${i.kapi.toLocaleLowerCase('tr-TR')}`, kapi, i.islem),
  ]);
}

function stoneM2(i: TezgahInput) {
  return (i.boy * (i.en + 6)) / 10000;
}

function tasCalisma(i: TezgahInput) {
  const m2 = stoneM2(i);
  const steel = poliSteel(i);
  const tablaEuro = m2 * (i.tas === 'GRANİT' ? GRANIT_M2 : MERMER_M2);
  return pack([
    { label: `Üst tabla · ${i.tas.toLocaleLowerCase('tr-TR')} ${round2(m2)} m²`, kg: 0, euro: tablaEuro },
    weighed('Perde, konsol, takviye, ayak', steel, i.islem),
  ], round2(m2));
}

function tasTaban(i: TezgahInput) {
  const m2 = stoneM2(i);
  const body = poliTaban(i);
  const tablaKg = kg(i.boy, i.en + 6, 0.96, 4);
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
  const tablaKg = kg(i.boy, i.en + 6, 0.96, 4);
  const tablaEuro = m2 * (i.tas === 'GRANİT' ? GRANIT_M2 : MERMER_M2);
  return pack([
    { label: `Üst tabla · ${i.tas.toLocaleLowerCase('tr-TR')} ${round2(m2)} m²`, kg: 0, euro: tablaEuro },
    { label: 'Paslanmaz gövde', kg: body.rawKg - tablaKg, euro: body.rawEuro - tablaKg * POLI_KG },
  ], round2(m2));
}

function rafIstif(i: TezgahInput) {
  const raflar = kg(i.boy + 10, i.en + 10, 0.8, 0.6) * i.rafAdet;
  const takviye = kg(i.boy, 20, 0.8, 0.6) * i.rafAdet;
  const ayak = (i.yukseklik * (i.ayak / 100) - 0.6) * AYAK_KG;
  return pack([
    weighed('Raflar · 0,6 mm', raflar, i.islem),
    weighed('Takviye · 0,6 mm', takviye, i.islem),
    weighed('Ayak', ayak, i.islem),
  ]);
}

function rafDuvar(i: TezgahInput) {
  const raf = kg(i.boy + 10, i.en + 15, 0.8, 0.8);
  const konsol = i.boy < 200 ? 2 : 3;
  return pack([
    weighed(`Raf · 0,8 mm × ${i.rafAdet}`, raf * i.rafAdet, i.islem),
    weighed(`Konsol × ${i.rafAdet}`, konsol * i.rafAdet, i.islem),
  ]);
}

function dolapDuvar(i: TezgahInput) {
  const ust = kg(i.boy + 10, i.en + 10, 0.8, 0.8);
  const govde = kg(i.boy + i.en * 2 + 10, i.yukseklik + 10, 0.8, 0.8);
  const taban = kg(i.boy + 10, i.en + 5, 0.8, 0.8) * 2;
  const kapi = kg(i.boy, i.yukseklik, 0.8, 0.8) * 2;
  return pack([
    weighed('Üst · 0,8 mm', ust, i.islem),
    weighed('Gövde · 0,8 mm', govde, i.islem),
    weighed('Taban ve ara raf · 0,8 mm', taban, i.islem),
    weighed('Kapı · 0,8 mm', kapi, i.islem),
  ]);
}

function davDuvar(i: TezgahInput) {
  const boyKg = kg(i.en - 40 + 134, i.boy, 0.8, 1);
  const yan = kg(i.yukseklik + 10, i.en, 0.8, 1) * 2;
  const body = boyKg + yan;
  const filtreEuro = i.filtre === 'VAR' ? (36 * i.boy * 0.8) / 1000 + i.filtreAdet * 10 : 0;
  return pack([
    weighed('Gövde · 1 mm', body, i.islem),
    { label: i.filtre === 'VAR' ? `Filtre × ${i.filtreAdet}` : 'Filtresiz', kg: 0, euro: filtreEuro },
  ]);
}

export function kutuFiltreAdet(boy: number) {
  return n(boy) / 50;
}

function davKutu(i: TezgahInput) {
  const boyKg = kg(i.en + 130, i.boy, 0.8, 0.8);
  const yan = kg(i.yukseklik + 10, i.en, 0.8, 0.8) * 2;
  const body = boyKg + yan;
  const adet = kutuFiltreAdet(i.boy);
  const filtreEuro = i.filtre === 'VAR' ? (35 * i.boy * 0.8 * 0.8) / 1000 + adet * 10 : 0;
  return pack([
    weighed('Gövde · 0,8 mm', body, i.islem),
    { label: i.filtre === 'VAR' ? `Filtre × ${round2(adet)}` : 'Filtresiz', kg: 0, euro: filtreEuro },
  ]);
}

function davOrta(i: TezgahInput) {
  const boyKg = kg(i.en - 40 + 152, i.boy, 0.8, 0.8);
  const yan = kg(i.yukseklik + 10, i.en, 0.8, 0.8) * 2;
  return pack([weighed('Gövde · 0,8 mm', boyKg + yan, i.islem)]);
}

const CALC: Record<TezgahKind, (input: TezgahInput) => MathResult> = {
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

export function tezgahImage(kind: TezgahKind, i: TezgahInput) {
  const sinks = n(i.evye4040) + n(i.evye4050) + n(i.evye5050) + n(i.evye5060);
  if (kind === 'pas-calisma') return '/tezgah/pas-calisma.png';
  if (kind === 'pas-taban') return i.araRaf === 'VAR' ? '/tezgah/pas-taban-ara.png' : '/tezgah/pas-taban.png';
  if (kind === 'pas-dolap') return i.kapi === 'YOK' ? '/tezgah/pas-dolap-acik.png' : '/tezgah/pas-dolap.png';
  if (kind === 'pas-evye') {
    if (sinks >= 2 && i.tabanRaf === 'VAR') return '/tezgah/pas-evye-cift-taban.png';
    if (sinks >= 2) return '/tezgah/pas-evye-cift.png';
    if (i.tabanRaf === 'VAR') return '/tezgah/pas-evye-taban.png';
    return '/tezgah/pas-evye.png';
  }
  if (kind === 'pas-evye-dolap') return '/tezgah/pas-evye-dolap.png';
  if (kind === 'pas-kazan') return '/tezgah/pas-kazan.png';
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
  if (kind === 'dav-duvar') return '/tezgah/dav-duvar.png';
  if (kind === 'dav-kutu') return '/tezgah/dav-kutu.png';
  if (kind === 'dav-orta') return '/tezgah/dav-orta.png';
  return '';
}

const ARA_RAF_KINDS = new Set<TezgahKind>(['pas-taban', 'pas-dolap', 'poli-taban', 'poli-dolap', 'tas-taban', 'tas-dolap']);

function productBaseName(kind: TezgahKind, input: TezgahInput, meta = TEZGAH_KINDS.find((item) => item.id === kind)!) {
  if (meta.group === 'paslanmaz' || kind === 'raf-istif' || kind === 'raf-duvar' || kind === 'dolap-duvar' || kind.startsWith('dav-')) {
    return `Paslanmaz ${meta.label}`;
  }
  if (meta.group === 'tas') return `${input.tas === 'GRANİT' ? 'Granit' : 'Mermer'} ${meta.label}`;
  return meta.label;
}

export function tezgahLineName(kind: TezgahKind, raw: TezgahInput, grade: SteelGrade) {
  const input = { ...raw, boy: n(raw.boy) };
  const bits = [productBaseName(kind, input)];
  if (ARA_RAF_KINDS.has(kind) && input.araRaf === 'VAR') bits.push('Ara Raflı');
  bits.push(`${grade} Kalite`);
  return `${bits.join(', ')} (${cm(input.boy)} cm)`;
}

export function tezgahLineDescription(kind: TezgahKind, raw: TezgahInput, grade: SteelGrade) {
  const boy = cm(n(raw.boy));
  const en = cm(n(raw.en));
  const yukseklik = cm(n(raw.yukseklik));
  const size = kind === 'raf-duvar' ? `${boy}*${en} cm` : `${boy}*${en}*${yukseklik} cm`;
  return `- ${size}\n- ${grade} Kalite`;
}
