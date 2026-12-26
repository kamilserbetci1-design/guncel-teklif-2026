'use client';

import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  BYM_GIRIS, EVYE, EVYE_YON, POLI_CM, SAC_MM, TEZGAH_GROUPS, TEZGAH_KINDS,
  defaultTezgahInput, kutuFiltreAdet, quoteTezgah, tezgahImage, tezgahLineDescription, tezgahLineName,
  type Door, type SteelGrade, type Stone, type TezgahGroup, type TezgahInput, type TezgahKind, type YesNo,
} from '@/lib/tezgah-pricing';

const euro = (value: number) => value.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kgText = (value: number) => value.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function TezgahHesap({
  eurRate,
  onAdd,
  standalone = false,
}: {
  eurRate: number;
  onAdd?: (line: { name: string; description: string; priceEur: number; costEur: number; image: string }) => void;
  standalone?: boolean;
}) {
  const [open, setOpen] = useState(true);
  const [group, setGroup] = useState<TezgahGroup>('paslanmaz');
  const [kind, setKind] = useState<TezgahKind>('pas-calisma');
  const [grade, setGrade] = useState<SteelGrade>('430');
  const [marginText, setMarginText] = useState('70');
  const [input, setInput] = useState<TezgahInput>(() => defaultTezgahInput('pas-calisma'));

  const kinds = TEZGAH_KINDS.filter((item) => item.group === group);
  const calcInput = useMemo(() => ({
    ...input,
    islem: input.islem + (grade === '304' ? 1.5 : 0),
  }), [input, grade]);
  const quote = useMemo(() => quoteTezgah(kind, calcInput), [kind, calcInput]);
  const lineName = useMemo(() => tezgahLineName(kind, input), [kind, input]);
  const margin = Math.max(0, parseFloat(marginText.replace(',', '.')) || 0);
  const saleEur = quote.euro * (1 + margin / 100);
  const costTry = eurRate > 0 ? quote.euro * eurRate : 0;
  const tryAmount = eurRate > 0 ? saleEur * eurRate : 0;

  const pickGroup = (next: TezgahGroup) => {
    const first = TEZGAH_KINDS.find((item) => item.group === next)!;
    setGroup(next);
    setKind(first.id);
    setInput(defaultTezgahInput(first.id));
    setMarginText('70');
  };

  const pickKind = (next: TezgahKind) => {
    setKind(next);
    setInput(defaultTezgahInput(next));
    setMarginText('70');
  };

  const setNum = (key: keyof TezgahInput, value: string) => {
    setInput((current) => ({ ...current, [key]: parseFloat(value.replace(',', '.')) || 0 }));
  };

  const isBym = kind === 'pas-bym';
  const needs = {
    yukseklik: kind !== 'raf-duvar',
    ayak: !['raf-duvar', 'dolap-duvar', 'dolap-duvar-acik', 'dav-duvar', 'dav-kutu', 'dav-orta'].includes(kind),
    raf: kind === 'raf-istif' || kind === 'raf-duvar',
    ara: ['pas-taban', 'pas-dolap', 'pas-evye-dolap', 'poli-taban', 'poli-dolap', 'tas-taban', 'tas-dolap'].includes(kind),
    taban: isBym || kind === 'pas-evye' || kind === 'pas-sebze',
    kapi: ['pas-dolap', 'pas-evye-dolap', 'poli-dolap', 'tas-dolap'].includes(kind),
    tas: kind.startsWith('tas-'),
    evye: isBym || kind === 'pas-evye' || kind === 'pas-evye-dolap',
    filtre: kind === 'dav-duvar' || kind === 'dav-kutu',
    filtreAdet: kind === 'dav-duvar',
  };

  const add = () => {
    onAdd?.({
      name: lineName,
      description: tezgahLineDescription(kind, input, grade),
      priceEur: saleEur,
      costEur: quote.euro,
      image: quote.image,
    });
  };

  const shown = standalone || open;

  return (
    <div className={standalone ? '' : 'mb-4 border border-slate-200 rounded-xl overflow-hidden'}>
      {!standalone && (
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left bg-slate-50 hover:bg-slate-100 transition"
      >
        <span className="text-xs font-bold text-slate-700">Tezgah Ekle · {TEZGAH_KINDS.length} çeşit</span>
        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      )}
      {shown && (
        <div className={standalone ? 'space-y-3' : 'p-3 space-y-3'}>
          <div className="flex flex-wrap gap-1.5">
            {TEZGAH_GROUPS.map((item) => {
              const count = TEZGAH_KINDS.filter((kindItem) => kindItem.group === item.id).length;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => pickGroup(item.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition ${group === item.id ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                >
                  {item.label} · {count}
                </button>
              );
            })}
          </div>

          <div className={`grid grid-cols-2 sm:grid-cols-3 gap-2 ${group === 'paslanmaz' ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
            {kinds.map((item) => {
              const photo = tezgahImage(item.id, item.id === 'pas-evye' || item.id !== kind ? defaultTezgahInput(item.id) : input);
              const active = item.id === kind;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => pickKind(item.id)}
                  className={`flex flex-col text-left rounded-xl border overflow-hidden bg-white transition h-full ${active ? 'border-slate-800 ring-2 ring-slate-800' : 'border-slate-200 hover:border-slate-400'}`}
                >
                  <div className="h-28 shrink-0 bg-slate-50 flex items-center justify-center">
                    {photo ? (
                      <img src={photo} alt="" className="h-full w-full object-contain" />
                    ) : (
                      <span className="text-[10px] font-bold text-slate-400 px-2 text-center">Görsel yok</span>
                    )}
                  </div>
                  <div className="px-2.5 py-2 min-h-[2.75rem] text-[11px] font-semibold leading-4 text-slate-800">{item.label}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-3 pt-1">
            <div className="rounded-xl border border-slate-200 bg-slate-50 h-52 lg:h-full min-h-52 flex items-center justify-center overflow-hidden">
              {quote.image ? (
                <img src={quote.image} alt={lineName} className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="text-xs font-bold text-slate-400 px-4 text-center">{lineName}</span>
              )}
            </div>
            <div className="space-y-3 min-w-0">
              <div>
                <div className="text-sm font-extrabold leading-snug text-slate-900">{lineName}</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isBym ? 'Evyeli çalışma tezgahı maliyetine %5 BYM giriş işçiliği eklenir.' : materialNote(group, input.poliCm)}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Field label="Boy (cm)" value={input.boy} onChange={(value) => setNum('boy', value)} />
                <Field label="En (cm)" value={input.en} onChange={(value) => setNum('en', value)} />
                {needs.yukseklik && <Field label={kind === 'pas-kazan' ? 'Havuz yüksekliği (cm)' : 'Yükseklik (cm)'} value={input.yukseklik} onChange={(value) => setNum('yukseklik', value)} />}
                {needs.ayak && <Field label="Ayak adedi" value={input.ayak} onChange={(value) => setNum('ayak', value)} />}
                {needs.raf && <Field label="Raf adedi" value={input.rafAdet} onChange={(value) => setNum('rafAdet', value)} />}
                <Field
                  label="İşleme €/kg"
                  value={calcInput.islem}
                  onChange={(value) => {
                    const typed = parseFloat(value.replace(',', '.')) || 0;
                    setNum('islem', String(grade === '304' ? Math.max(0, typed - 1.5) : typed));
                  }}
                />
                <Field label="Özgül ağırlık" value={input.ozgul} onChange={(value) => setNum('ozgul', value)} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600 mr-1">Paslanmaz kalite</span>
                  {(['430', '304'] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setGrade(item)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition ${grade === item ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                    >
                      {item} Kalite
                    </button>
                  ))}
                  {grade === '304' && (
                    <span className="text-[11px] font-bold text-amber-700">+1,50 €/kg</span>
                  )}
                </div>
                <label className="flex items-center gap-2 h-9 px-2.5 border border-emerald-600 rounded-lg bg-emerald-600 shadow-sm">
                  <span className="text-[11px] font-bold text-white whitespace-nowrap">Kâr oranı</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={marginText}
                    onChange={(e) => setMarginText(e.target.value)}
                    className="w-16 h-7 text-sm font-bold text-center border border-emerald-200 rounded-md bg-white text-emerald-800"
                  />
                  <span className="text-xs font-bold text-emerald-50">%</span>
                </label>
              </div>
              {needs.evye && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600 mr-1">{isBym ? 'Makine girişi' : 'Evye yönü'}</span>
                  {(isBym ? BYM_GIRIS : EVYE_YON).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={input.evyeYon === item.id}
                      onClick={() => setInput({ ...input, evyeYon: item.id })}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition ${input.evyeYon === item.id ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
              {kind.startsWith('poli-') && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600 mr-1">Polietilen kalınlığı</span>
                  {POLI_CM.map((cm) => (
                    <button
                      key={cm}
                      type="button"
                      onClick={() => setInput({ ...input, poliCm: cm })}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition ${input.poliCm === cm ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                    >
                      {cm} cm
                    </button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {needs.ara && <Choice label={kind === 'pas-evye-dolap' ? 'Ara raf ekle' : 'Ara raf'} value={input.araRaf} options={['VAR', 'YOK']} onChange={(value) => setInput({ ...input, araRaf: value as YesNo })} />}
                {needs.taban && <Choice label="Taban rafı" value={input.tabanRaf} options={['VAR', 'YOK']} onChange={(value) => setInput({ ...input, tabanRaf: value as YesNo })} />}
                {needs.kapi && <Choice label="Kapı" value={input.kapi} options={['SÜRGÜ', 'ÇARPMA', 'YOK']} onChange={(value) => setInput({ ...input, kapi: value as Door })} />}
                {needs.tas && <Choice label="Tabla" value={input.tas} options={['GRANİT', 'MERMER']} onChange={(value) => setInput({ ...input, tas: value as Stone })} />}
                {needs.filtre && <Choice label="Filtre" value={input.filtre} options={['VAR', 'YOK']} onChange={(value) => setInput({ ...input, filtre: value as YesNo })} />}
              </div>
              {needs.filtreAdet && input.filtre === 'VAR' && (
                <Field label="Filtre adedi" value={input.filtreAdet} onChange={(value) => setNum('filtreAdet', value)} />
              )}
              {kind === 'dav-kutu' && input.filtre === 'VAR' && (
                <p className="text-[11px] text-slate-500">Filtre adedi boy / 50 = {kutuFiltreAdet(input.boy).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}</p>
              )}
              {kind === 'dav-orta' && (
                <p className="text-[11px] text-slate-500">Bu tipte filtre bedeli hesaba katılmaz.</p>
              )}
              {needs.evye && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {EVYE.map((sink) => (
                    <Field key={sink.key} label={`Evye ${sink.label} · ${sink.price} €`} value={input[sink.key]} onChange={(value) => setNum(sink.key, value)} />
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-left font-bold px-2 py-1.5">Parça</th>
                  <th className="text-left font-bold px-2 py-1.5">Sac</th>
                  <th className="text-right font-bold px-2 py-1.5">Kg</th>
                  <th className="text-right font-bold px-2 py-1.5">Maliyet</th>
                </tr>
              </thead>
              <tbody>
                {quote.lines.map((line) => (
                  <tr key={line.label} className="border-t border-slate-100">
                    <td className="px-2 py-1.5 text-slate-700">{line.label}</td>
                    <td className="px-2 py-1">
                      {line.sacKey ? (
                        <select
                          value={String(input.sac[line.sacKey])}
                          onChange={(e) => setInput({ ...input, sac: { ...input.sac, [line.sacKey!]: parseFloat(e.target.value) } })}
                          className="border border-slate-200 rounded-md px-1.5 py-1 bg-white text-xs"
                        >
                          {SAC_MM.map((mm) => (
                            <option key={mm} value={mm}>{String(mm).replace('.', ',')} mm</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{line.kg > 0 ? kgText(line.kg) : '—'}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-800">{euro(line.euro)} €</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold text-slate-500">
                Maliyet {euro(quote.euro)} €
                {costTry > 0 && <span className="text-[10px] font-medium text-slate-400"> — {costTry.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺</span>}
              </div>
              <div className="text-lg font-extrabold text-slate-900">Satış {euro(saleEur)} €</div>
              <div className="text-[11px] text-slate-500">
                %{margin.toLocaleString('tr-TR')} kâr
                {' · '}{kgText(quote.kg)} kg
                {quote.m2 > 0 ? ` · ${kgText(quote.m2)} m²` : ''}
                {tryAmount > 0 ? ` · ${tryAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺` : ''}
                {' · KDV hariç'}
              </div>
            </div>
            {onAdd && (
            <button
              type="button"
              onClick={add}
              className="px-3 py-2 rounded-lg bg-slate-800 text-white text-xs font-bold hover:bg-slate-700"
            >
              Teklife ekle
            </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function materialNote(group: TezgahGroup, poliCm: number) {
  if (group === 'polietilen') return `Üst tabla polietilen, ${poliCm} cm, özgül ağırlık 0,96, 5 €/kg. Gövde paslanmaz, özgül ağırlık 0,80.`;
  if (group === 'tas') return 'Granit 250 €/m², mermer 200 €/m². Gövde paslanmaz, özgül ağırlık 0,80.';
  if (group === 'raf') return 'Paslanmaz, özgül ağırlık 0,80. Sac kalınlığı parça satırında. İşleme 6,50 €/kg.';
  return 'Paslanmaz ürünler 100×70×85 cm ile açılır. Sac kalınlığı parça satırından seçilir, kg ve fiyat yenilenir.';
}

function Field({ label, value, onChange }: { label: string; value: number; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="block text-[10px] font-bold text-slate-500 mb-0.5">{label}</span>
      <input
        type="number"
        step="any"
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-sm"
      />
    </label>
  );
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <label className="text-[11px] text-slate-600 flex items-center gap-1.5">
      <span className="font-bold">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="border border-slate-200 rounded-md px-1.5 py-1 bg-white text-xs">
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}
