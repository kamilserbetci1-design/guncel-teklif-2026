'use client';

import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  EVYE, TEZGAH_GROUPS, TEZGAH_KINDS,
  defaultTezgahInput, kutuFiltreAdet, quoteTezgah,
  type Door, type Stone, type TezgahGroup, type TezgahInput, type TezgahKind, type YesNo,
} from '@/lib/tezgah-pricing';

const euro = (value: number) => value.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function TezgahHesap({
  eurRate,
  onAdd,
}: {
  eurRate: number;
  onAdd: (line: { name: string; description: string; priceEur: number }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<TezgahGroup>('paslanmaz');
  const [kind, setKind] = useState<TezgahKind>('pas-calisma');
  const [input, setInput] = useState<TezgahInput>(() => defaultTezgahInput('pas-calisma'));

  const kinds = TEZGAH_KINDS.filter((item) => item.group === group);
  const quote = useMemo(() => quoteTezgah(kind, input), [kind, input]);
  const tryAmount = eurRate > 0 ? quote.euro * eurRate : 0;

  const pickGroup = (next: TezgahGroup) => {
    const first = TEZGAH_KINDS.find((item) => item.group === next)!;
    setGroup(next);
    setKind(first.id);
    setInput(defaultTezgahInput(first.id));
  };

  const pickKind = (next: TezgahKind) => {
    setKind(next);
    setInput(defaultTezgahInput(next));
  };

  const setNum = (key: keyof TezgahInput, value: string) => {
    setInput((current) => ({ ...current, [key]: parseFloat(value.replace(',', '.')) || 0 }));
  };

  const needs = {
    yukseklik: kind !== 'raf-duvar',
    ayak: !['raf-duvar', 'dolap-duvar', 'dav-duvar', 'dav-kutu', 'dav-orta'].includes(kind),
    raf: kind === 'raf-istif' || kind === 'raf-duvar',
    ara: ['pas-taban', 'pas-dolap', 'poli-taban', 'poli-dolap', 'tas-taban', 'tas-dolap'].includes(kind),
    taban: kind === 'pas-evye' || kind === 'pas-sebze',
    kapi: ['pas-dolap', 'pas-evye-dolap', 'poli-dolap', 'tas-dolap'].includes(kind),
    tas: kind.startsWith('tas-'),
    evye: kind === 'pas-evye' || kind === 'pas-evye-dolap',
    filtre: kind === 'dav-duvar' || kind === 'dav-kutu',
    filtreAdet: kind === 'dav-duvar',
  };

  return (
    <div className="mb-4 border border-slate-200 rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left bg-slate-50 hover:bg-slate-100 transition"
      >
        <span className="text-xs font-bold text-slate-700">Tezgah hesapla</span>
        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="p-3 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {TEZGAH_GROUPS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => pickGroup(item.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition ${group === item.id ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <select
            value={kind}
            onChange={(e) => pickKind(e.target.value as TezgahKind)}
            className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white"
          >
            {kinds.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Field label="Boy (cm)" value={input.boy} onChange={(value) => setNum('boy', value)} />
            <Field label="En (cm)" value={input.en} onChange={(value) => setNum('en', value)} />
            {needs.yukseklik && <Field label="Yükseklik (cm)" value={input.yukseklik} onChange={(value) => setNum('yukseklik', value)} />}
            {needs.ayak && <Field label="Ayak" value={input.ayak} onChange={(value) => setNum('ayak', value)} />}
            {needs.raf && <Field label="Raf adedi" value={input.rafAdet} onChange={(value) => setNum('rafAdet', value)} />}
            <Field label="İşleme €/kg" value={input.islem} onChange={(value) => setNum('islem', value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            {needs.ara && <Choice label="Ara raf" value={input.araRaf} options={['VAR', 'YOK']} onChange={(value) => setInput({ ...input, araRaf: value as YesNo })} />}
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
                <Field key={sink.key} label={`${sink.label} · ${sink.price} €`} value={input[sink.key]} onChange={(value) => setNum(sink.key, value)} />
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div>
              <div className="text-lg font-extrabold text-slate-900">{euro(quote.euro)} €</div>
              <div className="text-[11px] text-slate-500">
                {quote.kg.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg
                {quote.m2 > 0 ? ` · ${quote.m2.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²` : ''}
                {tryAmount > 0 ? ` · ${tryAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺` : ''}
                {' · KDV hariç'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onAdd({ name: quote.title, description: quote.detail, priceEur: quote.euro })}
              className="px-3 py-2 rounded-lg bg-slate-800 text-white text-xs font-bold hover:bg-slate-700"
            >
              Teklife ekle
            </button>
          </div>
        </div>
      )}
    </div>
  );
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
