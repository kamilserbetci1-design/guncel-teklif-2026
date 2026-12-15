import { NextRequest, NextResponse } from 'next/server';
import { fetchMutproProductSku, searchMutproProducts } from '@/lib/mutpro-catalog';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const link = (url.searchParams.get('link') || '').trim();
  if (link) {
    try {
      const sku = await fetchMutproProductSku(link);
      return NextResponse.json({ sku });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ürün kodu alınamadı';
      return NextResponse.json({ error: message, sku: '' }, { status: 502 });
    }
  }

  const q = (url.searchParams.get('q') || '').trim();
  const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);

  try {
    const data = await searchMutproProducts(q, page);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'MutPro kataloğu alınamadı';
    return NextResponse.json({ error: message, products: [], hasMore: false, total: 0 }, { status: 502 });
  }
}
