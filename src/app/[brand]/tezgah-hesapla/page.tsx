'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Calculator } from 'lucide-react';
import TezgahHesap from '@/components/TezgahHesap';
import { fetchExchangeRates } from '@/lib/helpers';

export default function TezgahHesaplaPage() {
  const params = useParams();
  const router = useRouter();
  const brandId = params.brand as string;
  const [eurRate, setEurRate] = useState(0);

  useEffect(() => {
    if (brandId !== 'mutpro') {
      router.replace(`/${brandId}/dashboard`);
      return;
    }
    let alive = true;
    fetchExchangeRates()
      .then((rates) => { if (alive) setEurRate(rates.eur || 0); })
      .catch(() => { if (alive) setEurRate(0); });
    return () => { alive = false; };
  }, [brandId, router]);

  if (brandId !== 'mutpro') return null;

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Calculator className="w-6 h-6" /> Tezgah Hesapla
          </h1>
          <p className="text-sm text-gray-500 mt-1">Hızlı maliyet hesabı. Sonuç teklife yazılmaz.</p>
        </div>
        <div className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
          TCMB €1 = {eurRate > 0 ? eurRate.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : '…'} ₺
        </div>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
        <TezgahHesap eurRate={eurRate} standalone />
      </div>
    </div>
  );
}
