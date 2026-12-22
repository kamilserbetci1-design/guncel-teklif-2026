import type { Product } from '@/lib/types';
import { websiteNetPrice } from '@/lib/guclu-mutfak-catalog';
import { asciiSearchQuery, compareProductRank, foldSearchText, isSkuLikeQuery, searchTokens, tokenInHay } from '@/lib/product-search';

export const MUTPRO_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
const BASE = 'https://mutpro.com';

export function isMutproCdnUrl(src: string) {
  return /^https:\/\/cdn\.exripe\.dev\/s74\/uploads\/products\//i.test(src.trim());
}

/** cdn.exripe.dev teklif sayfasından CORS kapalı; PDF crossOrigin görseli düşürüyor. */
export function mutproProxiedImage(src: string) {
  const raw = String(src || '').trim();
  if (!raw || raw.startsWith('/api/mutpro/image')) return raw;
  const abs = raw.startsWith('//') ? `https:${raw}` : raw;
  if (!isMutproCdnUrl(abs)) return abs;
  return `/api/mutpro/image?u=${encodeURIComponent(abs)}`;
}

const decodeAttr = (value: string) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

const parseTrPrice = (raw: string) => {
  const s = raw.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

function isDimensionCode(value: string) {
  const compact = value.replace(/\s+/g, '').replace(/×/gi, 'x');
  return /^\d+(?:x\d+){1,3}(?:cm|mm)?$/i.test(compact);
}

function looksLikeMoney(value: string) {
  const s = value.trim();
  if (s.includes(',')) return true;
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return true;
  if (/^\d+\.\d{1,2}$/.test(s)) return true;
  return false;
}

function isStockCode(value: string) {
  const code = value.replace(/\\\//g, '/').trim();
  if (!code || code.length < 2 || code.length > 48) return '';
  if (isDimensionCode(code) || looksLikeMoney(code)) return '';
  if (!/[A-Za-z0-9]/.test(code)) return '';
  return code;
}

function firstStockCode(html: string, pattern: RegExp) {
  pattern.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    const code = isStockCode(match[1].replace(/\\u002f/gi, '/'));
    if (code) return code;
  }
  return '';
}

/** Ürün sayfasındaki stok kodu. Fiyat satırındaki 278.761 gibi sayıları kod sanmaz. */
export function readMutproStockCode(html: string) {
  const fromJson = firstStockCode(html, /"sku"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/gi)
    || firstStockCode(html, /&quot;sku&quot;:&quot;([^&]+)&quot;/gi);
  if (fromJson) return fromJson;

  const plain = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ');
  return firstStockCode(plain, /(?:Stok Kodu|Ürün kodu)\s*:\s*([A-Za-z0-9][A-Za-z0-9.\-/_]*(?:\s+[A-Za-z0-9.\-/_]+)?)/gi);
}

export async function fetchMutproProductSku(link: string) {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' || url.hostname !== 'mutpro.com') return '';
  const res = await fetch(url.toString(), {
    headers: { 'user-agent': MUTPRO_UA, accept: 'text/html,application/xhtml+xml', referer: `${BASE}/` },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok || !res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  try {
    while (html.length < 1_100_000) {
      const chunk = await reader.read();
      if (chunk.done) break;
      html += decoder.decode(chunk.value, { stream: true });
      const code = readMutproStockCode(html);
      if (code) {
        void reader.cancel();
        return code;
      }
    }
  } finally {
    reader.releaseLock();
  }
  return readMutproStockCode(html);
}

type MutproSearchPayload = {
  products: Product[];
  total: number;
  page: number;
  pageCount: number;
  hasMore: boolean;
  query: string;
};

const searchCache = new Map<string, { at: number; products: Product[] }>();
const pendingSearches = new Map<string, Promise<Product[]>>();
const SEARCH_CACHE_MS = 30 * 1000;
const SKU_CACHE_MS = 2 * 60 * 1000;

/** Sitede stok kodu ürün adının sonundaki parantezde durur: (CS.TEZ.2.700.IHR.OTV) */
function skuFromProductName(name: string) {
  const re = /\(([A-Za-z0-9][A-Za-z0-9.\-/_]{4,})\)/g;
  const codes: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(name))) {
    const code = m[1].trim();
    if (/[A-Za-z]/.test(code) && /\d/.test(code) && /[.\-/_]/.test(code) && !isDimensionCode(code)) codes.push(code);
  }
  if (codes.length) return codes[codes.length - 1];
  const models = name
    .split(/[\s,;]+/)
    .map((part) => part.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.\-/_]+$/g, ''))
    .filter((part) => isSkuLikeQuery(part) && /[A-Za-z]/.test(part) && /\d/.test(part) && part.length >= 6 && !isDimensionCode(part));
  const withSep = models.filter((part) => /[.\-/_]/.test(part));
  return (withSep[0] || models[0] || '');
}

export function parseMutproSearchHtml(html: string): Product[] {
  const re = /x-data="productListCardQuick\((\{[\s\S]*?\})\)"[\s\S]{0,4000}?data-ga4-item="([^"]+)"([\s\S]*?)(?=x-data="productListCardQuick|search-pagination|$)/g;
  const products: Product[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    const seg = match[3] || '';
    let ga: { item_id?: string; item_name?: string; price?: number } = {};
    let quick: { productId?: number; initialImage?: string; productName?: string; slug?: string } = {};
    try {
      ga = JSON.parse(decodeAttr(match[2]));
    } catch {
      ga = {};
    }
    try {
      quick = JSON.parse(decodeAttr(match[1]));
    } catch {
      quick = {};
    }
    const name = String(ga.item_name || quick.productName || seg.match(/class="product-list-card-name">([^<]+)</)?.[1] || '').trim();
    const slug = String(quick.slug || '').trim();
    if (!name || !slug || seen.has(slug)) continue;
    seen.add(slug);
    const netFromBadge = parseTrPrice(seg.match(/KDV Hariç\s*<strong>([^<]+)<\/strong>/i)?.[1] || '');
    const gross = parseTrPrice(seg.match(/class="product-price">([^<]+)</)?.[1] || '');
    const net = netFromBadge > 0 ? netFromBadge : Number(ga.price) > 0 ? Number(ga.price) : websiteNetPrice(gross);
    const image = String(quick.initialImage || seg.match(/src="(https:\/\/cdn\.exripe\.dev\/s74\/uploads\/products\/[^"]+)"/)?.[1] || '').trim();
    const manufacturer = (seg.match(/class="mp-product-brand-logo"[^>]*alt="([^"]+)"/)?.[1] || seg.match(/alt="([^"]+)"[^>]*class="mp-product-brand-logo"/)?.[1] || '').trim();
    const sku = skuFromProductName(name);
    products.push({
      id: `web-mp-${ga.item_id || quick.productId || slug}`.slice(0, 120),
      brand_id: 'mutpro',
      name,
      description: '',
      price: Math.round(net * 100) / 100,
      cost: 0,
      image: image ? mutproProxiedImage(image) : '',
      product_link: `${BASE}/${slug}`,
      category: 'MutPro',
      currency: 'TRY',
      manufacturer: manufacturer || undefined,
      sku: sku || undefined,
      origin: 'website',
      vat_included: false,
    });
  }
  return products;
}

type MutproApiRow = {
  id?: number | string;
  name?: string;
  slug?: string;
  href?: string;
  image?: string;
  image_s?: string;
  exact_sku?: string;
  card_variant_id?: number | string | null;
  list_variant_id?: number | string | null;
  price?: number | string;
  min_price?: number | string;
  base_price?: number | string;
};

function variantIdOf(row: MutproApiRow) {
  const id = Number(row.card_variant_id || row.list_variant_id || 0);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

const variantSkuCache = new Map<number, { at: number; sku: string }>();
const pendingVariantSkus = new Map<number, Promise<string>>();

function cachedVariantSku(id?: number) {
  if (!id) return '';
  const hit = variantSkuCache.get(id);
  return hit && Date.now() - hit.at < SKU_CACHE_MS ? hit.sku : '';
}

async function loadVariantSku(id: number) {
  const response = await fetch(`${BASE}/api/variant/${id}`, {
    headers: { 'user-agent': MUTPRO_UA, accept: 'application/json', referer: `${BASE}/` },
    cache: 'no-store',
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return '';
  const data = await response.json() as { sku?: string };
  const sku = isStockCode(String(data.sku || '').replace(/\\\//g, '/'));
  if (sku) {
    if (variantSkuCache.size >= 2000) variantSkuCache.delete(variantSkuCache.keys().next().value!);
    variantSkuCache.set(id, { at: Date.now(), sku });
  }
  return sku;
}

function fetchVariantSku(id: number) {
  const cached = cachedVariantSku(id);
  if (cached) return Promise.resolve(cached);
  const inFlight = pendingVariantSkus.get(id);
  if (inFlight) return inFlight;
  const request = loadVariantSku(id).catch(() => '').finally(() => pendingVariantSkus.delete(id));
  pendingVariantSkus.set(id, request);
  return request;
}

export async function lookupMutproVariantSkus(variantIds: number[]) {
  const ids = Array.from(new Set(variantIds)).filter((id) => Number.isSafeInteger(id) && id > 0);
  const skus: Record<number, string> = {};
  let cursor = 0;
  const worker = async () => {
    while (cursor < ids.length) {
      const id = ids[cursor];
      cursor += 1;
      const sku = await fetchVariantSku(id);
      if (sku) skus[id] = sku;
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, ids.length) }, worker));
  return skus;
}

function mapApiProduct(row: MutproApiRow): Product | null {
  const name = String(row.name || '').trim();
  const slug = String(row.slug || '').trim();
  if (!name || !slug) return null;
  const href = String(row.href || '').trim();
  const link = href.startsWith('https://mutpro.com/') ? href.split('?')[0] : `${BASE}/${slug}`;
  const price = Number(row.price) || Number(row.min_price) || Number(row.base_price) || 0;
  const image = String(row.image || row.image_s || '').trim();
  const sku = isStockCode(String(row.exact_sku || ''));
  return {
    id: `web-mp-${row.id || slug}`.slice(0, 120),
    brand_id: 'mutpro',
    name,
    description: '',
    price: Math.round(price * 100) / 100,
    cost: 0,
    image: image ? mutproProxiedImage(image) : '',
    product_link: link,
    category: 'MutPro',
    currency: 'TRY',
    sku: sku || undefined,
    mutpro_variant_id: sku ? undefined : variantIdOf(row),
    origin: 'website',
    vat_included: false,
  };
}

async function loadMutproSearchApi(q: string) {
  const url = `${BASE}/api/search?${new URLSearchParams({ q }).toString()}`;
  const res = await fetch(url, {
    headers: { 'user-agent': MUTPRO_UA, accept: 'application/json', referer: `${BASE}/` },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`MutPro araması alınamadı (${res.status})`);
  const data = await res.json() as { products?: MutproApiRow[] };
  const rows = Array.isArray(data.products) ? data.products : [];
  const products: Product[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const product = mapApiProduct(row);
    if (!product) continue;
    const key = product.product_link || product.id;
    if (seen.has(key)) continue;
    seen.add(key);
    products.push(product);
  }
  return products;
}

async function loadMutproSearchHtml(q: string) {
  const url = `${BASE}/search?${new URLSearchParams({ q, sayfa: '1' }).toString()}`;
  const res = await fetch(url, {
    headers: { 'user-agent': MUTPRO_UA, accept: 'text/html,application/xhtml+xml', referer: `${BASE}/` },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`MutPro araması alınamadı (${res.status})`);
  return parseMutproSearchHtml(await res.text());
}

function loadSearchResults(original: string, htmlQuery: string) {
  const cached = searchCache.get(original);
  if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) return Promise.resolve(cached.products);
  const inFlight = pendingSearches.get(original);
  if (inFlight) return inFlight;
  const request = loadMutproSearchApi(original)
    .catch(() => loadMutproSearchHtml(htmlQuery))
    .then((products) => {
      if (searchCache.size >= 200) searchCache.delete(searchCache.keys().next().value!);
      searchCache.set(original, { at: Date.now(), products });
      return products;
    })
    .finally(() => pendingSearches.delete(original));
  pendingSearches.set(original, request);
  return request;
}

export async function searchMutproProducts(query: string, page = 1, fast = false): Promise<MutproSearchPayload> {
  const original = query.trim();
  const skuQuery = isSkuLikeQuery(original) || /^\d+$/.test(original);
  const q = skuQuery ? original : (asciiSearchQuery(original) || original);
  if (q.length < 2 || page > 1) {
    return { products: [] as Product[], total: 0, page: 1, pageCount: 1, hasMore: false, query: original };
  }
  const results = await loadSearchResults(original, q);
  const variantIds = results.flatMap((product) => product.mutpro_variant_id ? [product.mutpro_variant_id] : []);
  const skus = !fast || skuQuery ? await lookupMutproVariantSkus(variantIds) : {};
  const products = results.map((product) => {
    const id = product.mutpro_variant_id;
    const sku = id ? skus[id] || cachedVariantSku(id) : '';
    return sku ? { ...product, sku } : product;
  });
  products.sort((a, b) => compareProductRank(a, b, original));
  return {
    products,
    total: products.length,
    page: 1,
    pageCount: 1,
    hasMore: false,
    query: original,
  };
}

type CatalogLink = { slug: string; titleWords: string };
const MAX_PREVIEW_PRODUCTS = 3;
const NET_PRICE_BADGE = /<span\b[^>]*>\s*KDV Hariç Fiyat\s*<\/span>\s*<strong>\s*([^<]+)<\/strong>/i;
let sitemapCache: { links: CatalogLink[]; expires: number } | undefined;
let pendingSitemap: Promise<CatalogLink[]> | undefined;
const pendingProductPreviews = new Map<string, Promise<Product | null>>();

function loadCatalogLinks() {
  if (sitemapCache && sitemapCache.expires > Date.now()) return Promise.resolve(sitemapCache.links);
  if (pendingSitemap) return pendingSitemap;
  pendingSitemap = (async () => {
    const response = await fetch(`${BASE}/sitemap.xml`, {
      headers: { 'user-agent': MUTPRO_UA, accept: 'application/xml,text/xml' },
      cache: 'no-store',
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error('MutPro site haritası alınamadı');
    const xml = await response.text();
    const slugs = new Set(Array.from(
      xml.matchAll(/<loc>https:\/\/mutpro\.com\/([a-z0-9]+(?:-[a-z0-9]+){4,})<\/loc>/g),
      ([, slug]) => slug,
    ));
    const links = Array.from(slugs, (slug) => ({ slug, titleWords: slug.replace(/-/g, ' ') }));
    sitemapCache = { links, expires: Date.now() + 10 * 60 * 1000 };
    return links;
  })().finally(() => { pendingSitemap = undefined; });
  return pendingSitemap;
}

export function parseMutproPreviewProduct(html: string, slug: string): Product | null {
  const price = parseTrPrice(html.match(NET_PRICE_BADGE)?.[1] || '');
  const id = html.match(/x-init="init\(\{&quot;product&quot;:\{&quot;id&quot;:\s*(\d+),/)?.[1];
  if (!id || price <= 0) return null;

  for (const [, json] of Array.from(html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi))) {
    try {
      const data = JSON.parse(json);
      const graph: unknown[] = Array.isArray(data?.['@graph']) ? data['@graph'] : [data];
      const entry = graph.find((item): item is {
        '@type': 'Product';
        name?: string;
        sku?: string;
        image?: string | string[];
        offers?: { '@type'?: string; priceCurrency?: string };
        brand?: { name?: string };
      } => Boolean(item && typeof item === 'object' && '@type' in item && item['@type'] === 'Product'));
      if (!entry || entry.offers?.['@type'] !== 'Offer' || entry.offers.priceCurrency !== 'TRY') continue;
      const name = String(entry.name || '').trim();
      const sku = isStockCode(String(entry.sku || ''));
      const image = Array.isArray(entry.image) ? entry.image[0] : entry.image;
      if (!name || !sku || typeof image !== 'string' || !isMutproCdnUrl(image)) continue;
      return {
        id: `web-mp-${id}`,
        brand_id: 'mutpro',
        name,
        description: '',
        sku,
        price,
        cost: 0,
        image: mutproProxiedImage(image),
        product_link: `${BASE}/${slug}`,
        category: 'MutPro',
        currency: 'TRY',
        manufacturer: entry.brand?.name,
        origin: 'website',
        vat_included: false,
      };
    } catch { /* Diğer ürün verilerini kontrol et. */ }
  }
  return null;
}

function loadProductPreview(slug: string) {
  const pending = pendingProductPreviews.get(slug);
  if (pending) return pending;
  const request = (async () => {
    const response = await fetch(`${BASE}/${slug}`, {
      headers: { 'user-agent': MUTPRO_UA, accept: 'text/html,application/xhtml+xml', referer: `${BASE}/` },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok || !response.body) return null;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = '';
    try {
      while (html.length < 1_450_000) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const start = Math.max(0, html.length - 300);
        html += decoder.decode(chunk.value, { stream: true });
        if (NET_PRICE_BADGE.test(html.slice(start))) return parseMutproPreviewProduct(html, slug);
      }
      return null;
    } finally {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  })().catch(() => null).finally(() => pendingProductPreviews.delete(slug));
  pendingProductPreviews.set(slug, request);
  return request;
}

export async function searchMutproPreview(query: string) {
  const text = query.trim();
  const tokens = searchTokens(text);
  if (text.length < 4 || text.length > 100 || !tokens.length || isSkuLikeQuery(text) || /^\d+$/.test(text)) return [];
  const links = await loadCatalogLinks();
  const phrase = tokens.join(' ');
  const matches = links.filter(({ titleWords }) => tokens.every((token) => tokenInHay(titleWords, token)));
  matches.sort((a, b) => Number(b.titleWords.includes(phrase)) - Number(a.titleWords.includes(phrase)) ||
    a.titleWords.length - b.titleWords.length);
  const products = await Promise.all(matches.slice(0, MAX_PREVIEW_PRODUCTS).map(({ slug }) => loadProductPreview(slug)));
  return products.filter((product): product is Product => Boolean(product &&
    tokens.every((token) => tokenInHay(foldSearchText(product.name), token))));
}
