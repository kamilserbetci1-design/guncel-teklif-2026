import { NextRequest, NextResponse } from 'next/server';
import { fetchMutproProductSku, lookupMutproVariantSkus, searchMutproPreview, searchMutproProducts } from '@/lib/mutpro-catalog';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const variants = url.searchParams.get('variants');
  if (variants !== null) {
    const ids = variants.split(',');
    if (ids.length > 40 || ids.some((id) => !/^\d{1,15}$/.test(id) || Number(id) === 0)) {
      return NextResponse.json({ skus: {} }, { status: 400 });
    }
    return NextResponse.json({ skus: await lookupMutproVariantSkus(ids.map(Number)) });
  }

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
  const fast = url.searchParams.get('fast') === '1';

  try {
    if (url.searchParams.get('preview') === '1') {
      const products = await searchMutproPreview(q);
      return NextResponse.json({ products }, {
        headers: products.length ? {
          'Cache-Control': 'public, max-age=5',
          'Vercel-CDN-Cache-Control': 'public, s-maxage=20',
        } : undefined,
      });
    }

    const data = await searchMutproProducts(q, page, fast);
    return NextResponse.json(data, {
      headers: fast && data.products.length ? {
        'Cache-Control': 'public, max-age=15',
        'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30',
      } : undefined,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'MutPro kataloğu alınamadı';
    return NextResponse.json({ error: message, products: [], hasMore: false, total: 0 }, { status: 502 });
  }
}
