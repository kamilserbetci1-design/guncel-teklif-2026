'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useContext, useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { useAppStore } from '@/lib/store';
import { getBrand } from '@/lib/brands';
import { formatCurrency, getCurrencySymbol, numberToText, generateProposalNo, getTodayDate, fetchExchangeRates, toTry, rateToTry, normalizeCurrency, lockedRatesFromProposal, fetchQuoteRates, trDateToIso, isoToTrDate, shiftTrDate } from '@/lib/helpers';
import type { ProposalItem, Proposal, ProposalAttachment, ProposalProjectTerms, ProposalPayment, PackageTemplate, PackageItem, PaymentType, Customer, Product } from '@/lib/types';
import { ATTACHMENT_FILE_MB, ATTACHMENT_TITLE_LIMIT, MAX_PROPOSAL_ATTACHMENTS, createProposalAttachment } from '@/lib/proposal-attachments';
import { DELIVERY_TIME_LIMIT, PROPOSAL_SERVICES, proposalConditionLines, readProposalProjectTerms, removePresetValidityCondition } from '@/lib/proposal-project-terms';
import { nextRevisionNo, cloneProposalItems, lastProposalForCustomer, proposalRevision } from '@/lib/proposal-revisions';
import { PAYMENT_TYPES } from '@/lib/types';
import { paymentTotal, readProposalPayments, sharedPaymentType } from '@/lib/proposal-payments';
import { downloadProposalExcel } from '@/lib/proposal-excel';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import RichEditor, { renderRichHtml } from '@/components/RichEditor';
import AutoTextarea from '@/components/AutoTextarea';
import ListImportModal from '@/components/ListImportModal';
import type { ImportPick } from '@/components/ListImportModal';
import ProposalItemPicker from '@/components/ProposalItemPicker';
import ProposalItemNotesPanel from '@/components/ProposalItemNotesPanel';
import ProposalProfitPanel from '@/components/ProposalProfitPanel';
import { DraftOwner, useProposalDraft } from '@/components/ProposalDraft';
import { useProposalRowUndo } from '@/components/useProposalRowUndo';
import { createProposalItemNotesCache, proposalItemNotesUrl, type ProposalItemNoteCounts } from '@/lib/proposal-item-notes';
import {
  Plus, Trash2, Copy, GripVertical, Eye, EyeOff, Truck, Save, FileDown,
  Printer, ArrowLeft, Search, Users, ChevronDown, RefreshCw, Package, UserCheck, AlertCircle, Boxes, X,
  List, LayoutGrid, ImagePlus, Type, StickyNote, ChevronUp, Check, FileSpreadsheet, Calculator, Globe, PenLine, ClipboardList, Paperclip
} from 'lucide-react';
import { openSevkIrsaliyesi, itemsFromProposal } from '@/lib/sevk-irsaliyesi';
import TezgahHesap from '@/components/TezgahHesap';
import { mergeRegisteredWithWebsite, ensureWebsiteNetPrice } from '@/lib/guclu-mutfak-catalog';
import { cafeMarktProxiedImage } from '@/lib/cafemarkt-catalog';
import { normalizeQuotePhoto } from '@/lib/quote-photo';
import { rankProducts, foldedIncludes, foldSearchText, compareProductRank, isSkuLikeQuery } from '@/lib/product-search';

const PREPARED_BY_STORAGE = 'teklif-prepared-by';
const MUTPRO_QUOTE_LOGO_WIDTH = 238;
const MUTPRO_QUOTE_LOGO_HEIGHT = 101;

function savedSourcePrice(item: ProposalItem, quoteCurrency: string): number | undefined {
  if (item.source_price != null && Number.isFinite(Number(item.source_price))) return Number(item.source_price);
  const price = Number(item.price);
  const rate = Number(item.exchange_rate);
  if (quoteCurrency !== 'TRY' && normalizeCurrency(item.input_currency) === quoteCurrency && rate > 1 && price > 0) {
    return Math.round((price / rate) * 100) / 100;
  }
}

function FilledQuotePhoto({ src, size }: { src: string; size: number }) {
  const proxied = cafeMarktProxiedImage(src);
  const [shown, setShown] = useState(proxied);
  useEffect(() => {
    let live = true;
    setShown(proxied);
    normalizeQuotePhoto(proxied).then((url) => {
      if (live && url) setShown(url);
    });
    return () => { live = false; };
  }, [proxied]);
  return (
    <img
      src={shown}
      alt=""
      data-pdf-photo={size}
      width={size}
      height={size}
      crossOrigin="anonymous"
      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
      style={{ width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'center', display: 'block' }}
    />
  );
}

function rememberPreparedBy(name: string) {
  const n = name.trim();
  if (!n) return;
  try { localStorage.setItem(PREPARED_BY_STORAGE, n); } catch { /* ignore */ }
}

function lastRememberedPreparedBy() {
  try { return localStorage.getItem(PREPARED_BY_STORAGE)?.trim() || ''; } catch { return ''; }
}

function fileToProductImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const max = 900;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(src); return; }
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

async function readMutproSkus(variants: number[], signal?: AbortSignal): Promise<Record<number, string>> {
  const batchSize = 40;
  const batches = await Promise.all(Array.from({ length: Math.ceil(variants.length / batchSize) }, async (_, batch) => {
    const ids = variants.slice(batch * batchSize, (batch + 1) * batchSize);
    const res = await fetch(`/api/mutpro/products?variants=${ids.join(',')}`, { signal });
    if (!res.ok) return {};
    const data = await res.json() as { skus?: Record<number, string> };
    return data.skus || {};
  }));
  return Object.assign({}, ...batches);
}

function showEarlyMutproResults(query: string, signal: AbortSignal, onResults: (products: Product[]) => void) {
  const preview = new AbortController();
  const timer = setTimeout(async () => {
    try {
      const params = new URLSearchParams({ q: query, preview: '1' });
      const response = await fetch(`/api/mutpro/products?${params}`, { signal: preview.signal });
      if (!response.ok) return;
      const data = await response.json() as { products?: Product[] };
      if (!preview.signal.aborted && Array.isArray(data.products) && data.products.length) onResults(data.products);
    } catch { /* Canlı aramanın tamamlanmasını bekle. */ }
  }, 250);

  const stop = () => {
    clearTimeout(timer);
    preview.abort();
    signal.removeEventListener('abort', stop);
  };
  signal.addEventListener('abort', stop, { once: true });
  return stop;
}

async function searchWebsiteCatalog(
  query: string,
  source: 'mutpro' | 'cafemarkt',
  signal: AbortSignal,
  onResults: (results: Product[], total: number, changed: Product[]) => void,
) {
  let results: Product[] = [];
  let total = 0;
  let earlyResults: Product[] = [];
  const publishResults = (products: Product[], count: number, changed: Product[]) => {
    if (!earlyResults.length) {
      onResults(products, count, changed);
      return;
    }
    const current = new Map(products.map((product) => [product.id, product]));
    const first = earlyResults.map((product) => {
      const latest = current.get(product.id) || product;
      current.delete(product.id);
      return latest;
    });
    const displayed = [...first, ...Array.from(current.values())];
    onResults(displayed, Math.max(count, displayed.length), changed);
  };
  const stopPreview = source === 'mutpro' && query.length >= 4 && !/^\d+$/.test(query) && !isSkuLikeQuery(query)
    ? showEarlyMutproResults(query, signal, (products) => {
      earlyResults = products;
      onResults(products, 0, []);
    })
    : undefined;
  try {
    for (let page = 1; page <= 40 && results.length <= 4000; page += 1) {
      const params = new URLSearchParams({ q: query, page: String(page) });
      if (source === 'mutpro') params.set('fast', '1');
      const res = await fetch(`/api/${source}/products?${params}`, { signal });
      if (!res.ok) {
        if (!results.length && !earlyResults.length && !signal.aborted) onResults([], 0, []);
        return;
      }
      const data = await res.json() as { products?: Product[]; total?: number; hasMore?: boolean };
      if (signal.aborted) return;
      stopPreview?.();
      const products = Array.isArray(data.products) ? data.products : [];
      results = [...results, ...products];
      if (source === 'mutpro') results.sort((a, b) => compareProductRank(a, b, query));
      total = Number(data.total) || total;
      publishResults(results, total || results.length, products);
      if (!data.hasMore || products.length === 0) break;
    }
  } catch (error) {
    if (!earlyResults.length) throw error;
  } finally {
    stopPreview?.();
  }

  if (source !== 'mutpro') return;
  const variants = Array.from(new Set(results.flatMap((product) => (
    product.mutpro_variant_id && !product.sku ? [product.mutpro_variant_id] : []
  ))));
  if (!variants.length) return;
  void readMutproSkus(variants, signal).then((skus) => {
    if (signal.aborted) return;
    const changed: Product[] = [];
    const enriched = results.map((product) => {
      const sku = product.mutpro_variant_id ? skus[product.mutpro_variant_id] : '';
      if (product.sku || !sku) return product;
      const updated = { ...product, sku };
      changed.push(updated);
      return updated;
    });
    if (changed.length) publishResults(enriched, total || enriched.length, changed);
  }).catch(() => { /* Arama sonuçları stok kodu isteğinden bağımsız kalır. */ });
}

function editorProjectTerms(proposal: Proposal): ProposalProjectTerms {
  const terms = readProposalProjectTerms(proposal.project_terms) ?? {};
  // Eski tekliflerde fiyat görünürlüğü yalnızca üst alanda saklanıyordu.
  return {
    ...terms,
    hide_prices: terms.hide_prices ?? !!proposal.global_hide_prices,
    show_stamp: terms.show_stamp ?? !!proposal.show_stamp,
  };
}

export default function YeniTeklifPage() {
  const params = useParams();
  const query = useSearchParams();
  const owner = useContext(DraftOwner);
  const key = JSON.stringify([params.brand, owner, query.get('id'), query.get('musteri')]);
  return <ProposalEditor key={key} />;
}

function ProposalEditor() {
  const params = useParams();
  const router = useRouter();
  const brandId = params.brand as string;
  const brand = getBrand(brandId);
  const { products, customers, proposals, addProposal, updateProposal, addCustomer, addProduct, updateProduct, removeProduct, setProducts, rates, setRates, packages, addPackage, removePackage, setPackages, catalogLoading } = useAppStore();
  const searchParams = useSearchParams();
  const editId = searchParams.get('id');
  const restoredDraft = useRef(false);
  const editingProposal = editId ? proposals.find(p => p.id === editId) : null;
  const fetchProposal = useAppStore((state) => state.fetchProposal);
  const hasHydrated = useAppStore((state) => state._hasHydrated);
  const quoteToOpen = useMemo(() => ({ id: editId }), [editId]);
  const [openedQuote, setOpenedQuote] = useState<{
    request: typeof quoteToOpen;
    proposal: Proposal | null;
  } | null>(null);
  const waitingForQuote = Boolean(editId && isSupabaseConfigured() && openedQuote?.request !== quoteToOpen);
  const initialEditingProposal = waitingForQuote ? null
    : (openedQuote?.request === quoteToOpen ? openedQuote.proposal : null) ?? editingProposal;
  const printRef = useRef<HTMLDivElement>(null);
  const loadedEmptyQuote = useRef(false);
  const attachmentPagesRef = useRef<HTMLDivElement>(null);

  // Editable exchange rate (TCMB'den gelir, kullanıcı değiştirebilir)
  const [eurRate, setEurRate] = useState(editId ? 0 : (rates.eur || 53.5));
  const [usdRate, setUsdRate] = useState(editId ? 0 : (rates.usd || 46.8));
  const [gbpRate, setGbpRate] = useState(editId ? 0 : (rates.gbp || 62.5));

  // Yeni teklifte canlı kur; kayıtlı teklifte o günkü kur kilitli kalır
  useEffect(() => {
    if (editId || restoredDraft.current) return;
    if (rates.eur > 0) setEurRate(rates.eur);
    if (rates.usd > 0) setUsdRate(rates.usd);
    if (rates.gbp > 0) setGbpRate(rates.gbp);
  }, [rates, editId]);

  useEffect(() => {
    if (editId || restoredDraft.current) return;
    let cancelled = false;
    (async () => {
      try {
        const live = await fetchExchangeRates();
        if (cancelled || restoredDraft.current) return;
        setEurRate(live.eur);
        setUsdRate(live.usd);
        setGbpRate(live.gbp);
        setRates(live);
      } catch { /* TCMB gelmezse mevcut kur kalır */ }
    })();
    return () => { cancelled = true; };
  }, [editId, setRates]);

  const brandProducts = products;
  const isBlankBrand = brandId === 'markasiz';
  const useRedRowLines = brandId === 'guclumutfak' || brandId === 'inoks';
  const isMutproLook = brandId === 'mutpro';
  const allowSiteCatalog = brandId === 'mutpro';
  const mutNavy = '#040023';
  const mutOrange = '#f97316';
  const mutCream = '#fdfaf7';
  const mutHair = '#eee6de';
  const mutFrame = '#d1d5db';
  const mutRowLine = '#f0c4a0';
  const thStyle = {
        backgroundColor: isMutproLook ? 'transparent' : brand.tableHeaderBgHex,
        color: isMutproLook ? '#111827' : brand.tableHeaderTextHex,
        verticalAlign: 'middle' as const,
        borderBottom: isMutproLook ? `1px solid ${mutFrame}` : `2px solid ${brand.tableBorderHex}`,
        ...(isMutproLook ? { padding: '8px 12px 16px' } : {}),
      };
  const listThumb = Math.round(80 * 1.1 * 1.1);
  const catalogThumb = Math.round((isMutproLook ? 158 : 144) * 1.1);
  const brandCustomers = customers.filter((c) => c.brand_id === brandId);

  const [proposalNo, setProposalNo] = useState(generateProposalNo(brandId));
  const [proposalDate, setProposalDate] = useState(getTodayDate());
  const [projectName, setProjectName] = useState('');
  const [projectTerms, setProjectTerms] = useState<ProposalProjectTerms>({});
  const proposalTitle = projectTerms.document_type === 'proforma' ? 'PROFORMA FATURA' : 'FİYAT TEKLİFİ';
  const isCompactMode = projectTerms.compact_mode ?? false;
  const globalHidePrices = projectTerms.hide_prices ?? false;
  const showInstallment = projectTerms.show_installment ?? false;
  const installment = showInstallment ? (projectTerms.installment_count ?? 0) : 0;
  const showIban = projectTerms.show_iban ?? false;
  const selectedIban = projectTerms.selected_iban ?? 0;
  const showStamp = projectTerms.show_stamp ?? false;
  const validityDate = projectTerms.validity_date || trDateToIso(shiftTrDate(proposalDate, 3));
  const automaticConditions = proposalConditionLines(projectTerms, trDateToIso(proposalDate), validityDate);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerCity, setCustomerCity] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [items, setItems] = useState<ProposalItem[]>([]);
  const { removeItem, clearUndo, notice } = useProposalRowUndo(items, setItems);
  const [attachments, setAttachments] = useState<ProposalAttachment[]>([]);
  const [attachmentsBusy, setAttachmentsBusy] = useState(false);
  const [attachmentError, setAttachmentError] = useState('');
  const [currency, setCurrency] = useState('TRY');
  const [discountValue, setDiscountValue] = useState(0);
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [shippingCost, setShippingCost] = useState(0);
  const [roundTarget, setRoundTarget] = useState('');
  const [payments, setPayments] = useState<ProposalPayment[]>([]);
  const [showVAT, setShowVAT] = useState(true);
  const [preparedBy, setPreparedBy] = useState('');
  const [preparedByCustom, setPreparedByCustom] = useState(false);
  const preparedByAutoFilled = useRef(false);
  const [customHeaderName, setCustomHeaderName] = useState('');
  const [customHeaderLogo, setCustomHeaderLogo] = useState('');
  const [conditions, setConditions] = useState(
    `<ul><li>Stok durumuna göre tarafınıza bilgilendirilmektedir.</li><li>Fiyatlarımıza KDV hariçtir (Listede hariç gösterilir, toplamda eklenir).</li></ul>`
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [isPrintMode, setIsPrintMode] = useState(false);
  const [showLineProfit, setShowLineProfit] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem('teklif-line-profit') === '0') setShowLineProfit(false);
    } catch { /* depolama kapalıysa açık kalsın */ }
  }, []);
  const toggleLineProfit = () => {
    setShowLineProfit((open) => {
      const next = !open;
      try { localStorage.setItem('teklif-line-profit', next ? '1' : '0'); } catch { /* yoksay */ }
      return next;
    });
  };
  const [viewMode, setViewMode] = useState<'liste' | 'katalog'>('liste');
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [showCustomerPicker, setShowCustomerPicker] = useState(false);
  const [lastQuoteBanner, setLastQuoteBanner] = useState('');
  const [pendingLastQuote, setPendingLastQuote] = useState<Proposal | null>(null);
  const customerQuoteApplied = useRef(false);

  // New item form
  const [newItem, setNewItem] = useState({ name: '', manufacturer: '', description: '', price: '', cost: '', quantity: '1', image: '', product_link: '' });

  // New product form (kataloga kaydetme)
  const [showNewProductForm, setShowNewProductForm] = useState(false);
  const [showProposalItemPicker, setShowProposalItemPicker] = useState(false);
  const [transferredItemCount, setTransferredItemCount] = useState(0);
  const [newProduct, setNewProduct] = useState({ name: '', category: '', price: '', cost: '', image: '', product_link: '', sku: '' });
  const [newPriceList, setNewPriceList] = useState(''); // liste fiyatı (fiyat için)
  const [newPriceDiscount, setNewPriceDiscount] = useState(''); // iskonto % (fiyat için)
  const [newCostList, setNewCostList] = useState(''); // liste fiyatı (maliyet için)
  const [newCostDiscount, setNewCostDiscount] = useState(''); // iskonto % (maliyet için)
  const [newProductCurrency, setNewProductCurrency] = useState<'EUR' | 'TRY' | 'USD' | 'GBP'>('EUR');
  const [priceDetailId, setPriceDetailId] = useState<string | null>(null);
  const [notesItemId, setNotesItemId] = useState<string | null>(null);
  const [itemNoteCounts, setItemNoteCounts] = useState<{ proposalId: string; counts: Map<string, number> }>();
  const notesCache = useMemo(() => createProposalItemNotesCache(editId), [editId]);
  const [productDetailId, setProductDetailId] = useState<string | null>(null);
  const [detailAddName, setDetailAddName] = useState('');
  const [detailAddQty, setDetailAddQty] = useState('1');
  const [detailAddHits, setDetailAddHits] = useState<typeof products>([]);
  const [detailAddOpen, setDetailAddOpen] = useState(false);
  const [detailSiteQ, setDetailSiteQ] = useState('');
  const [detailSiteHits, setDetailSiteHits] = useState<typeof products>([]);
  const [detailSiteTotal, setDetailSiteTotal] = useState(0);
  const [detailSiteLoading, setDetailSiteLoading] = useState(false);
  const [detailSiteOpen, setDetailSiteOpen] = useState(false);
  const [detailSiteSource, setDetailSiteSource] = useState<'mutpro' | 'cafemarkt'>('mutpro');
  const detailSiteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detailSiteRequest = useRef<AbortController | null>(null);
  const [detailForm, setDetailForm] = useState({
    currency: 'EUR' as '' | 'TRY' | 'EUR' | 'USD' | 'GBP',
    sale: '',
    cost: '',
    saleList: '',
    saleDisc: '',
    costList: '',
    costDisc: '',
    quantity: '1',
    lineDisc: '0',
  });

  // Livesearch state for product name input
  const [nameSuggestions, setNameSuggestions] = useState<typeof brandProducts>([]);
  const [showNameSuggestions, setShowNameSuggestions] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [siteSearch, setSiteSearch] = useState('');
  const [siteResults, setSiteResults] = useState<typeof brandProducts>([]);
  const [siteSearchTotal, setSiteSearchTotal] = useState(0);
  const [siteSearchLoading, setSiteSearchLoading] = useState(false);
  const [showSiteSearch, setShowSiteSearch] = useState(false);
  const siteSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const siteSearchRequest = useRef<AbortController | null>(null);
  const [siteSearchSource, setSiteSearchSource] = useState<'mutpro' | 'cafemarkt'>('mutpro');

  useEffect(() => () => {
    if (siteSearchTimer.current) clearTimeout(siteSearchTimer.current);
    if (detailSiteTimer.current) clearTimeout(detailSiteTimer.current);
    siteSearchRequest.current?.abort();
    detailSiteRequest.current?.abort();
  }, []);

  // Package management
  const [showPackageManager, setShowPackageManager] = useState(false);
  const [showPackageDropdown, setShowPackageDropdown] = useState(false);
  const [showListImport, setShowListImport] = useState(false);
  const [showTezgah, setShowTezgah] = useState(false);
  const [quoteTool, setQuoteTool] = useState<'taksit' | 'iban' | 'kase' | null>(null);
  const [editingPackage, setEditingPackage] = useState<PackageTemplate | null>(null);
  const [newPackageName, setNewPackageName] = useState('');
  const [pkgListSearch, setPkgListSearch] = useState('');
  const [pkgSaveNote, setPkgSaveNote] = useState('');
  const [newPkgItem, setNewPkgItem] = useState({ name: '', description: '', price: '', cost: '', quantity: '1', image: '', product_link: '' });
  const [newPkgItemCurrency, setNewPkgItemCurrency] = useState<'TRY' | 'EUR' | 'USD' | 'GBP'>('TRY');
  const [pkgProductSearch, setPkgProductSearch] = useState('');
  const [showPkgProductSearch, setShowPkgProductSearch] = useState(false);
  const brandPackages = packages.filter((p, i, arr) => arr.findIndex((x) => String(x.id) === String(p.id)) === i);

  const markPkgSaved = () => {
    setPkgSaveNote('Kaydedildi');
    window.setTimeout(() => setPkgSaveNote(''), 1600);
  };

  const persistEditingPackage = (updated: PackageTemplate) => {
    const nid = String(updated.id);
    const normalized = { ...updated, id: nid };
    const current = useAppStore.getState().packages;
    const exists = current.some((p) => String(p.id) === nid);
    const newPkgs = exists
      ? current.map((p) => (String(p.id) === nid ? normalized : p))
      : [...current, normalized];
    setPackages(newPkgs);
    setEditingPackage(normalized);
    syncPackagesToFile(newPkgs);
    if (isSupabaseConfigured()) {
      supabase.from('packages').upsert({ id: nid, brand_id: normalized.brand_id, name: normalized.name, items: normalized.items });
    }
    markPkgSaved();
  };

  // Load existing proposal for editing
  useEffect(() => {
    if (!quoteToOpen.id || !hasHydrated || !isSupabaseConfigured()) return;
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    void fetchProposal(quoteToOpen.id, controller.signal).then((proposal) => {
      window.clearTimeout(timeout);
      if (active) setOpenedQuote({ request: quoteToOpen, proposal });
    });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [quoteToOpen, hasHydrated, fetchProposal]);

  useEffect(() => {
    loadedEmptyQuote.current = false;
    setIsLoaded(false);
    setAttachments([]);
    setAttachmentError('');
    setProjectTerms({});
    clearUndo();
  }, [editId, clearUndo]);

  useEffect(() => {
    const editingProposal = initialEditingProposal;
    if (!editingProposal || restoredDraft.current) return;
    const incomingCount = Array.isArray(editingProposal.items) ? editingProposal.items.filter(Boolean).length : 0;
    if (isLoaded) {
      if (loadedEmptyQuote.current && items.length === 0 && incomingCount > 0) {
        loadedEmptyQuote.current = false;
        setIsLoaded(false);
      }
      return;
    }
    let cancelled = false;
    (async () => {
      setProposalNo(editingProposal.proposal_no || '');
      setProposalDate(editingProposal.proposal_date || '');
      setProjectName(editingProposal.project_name || '');
      setProjectTerms(editorProjectTerms(editingProposal));
      setCustomerName(typeof editingProposal.customer_name === 'string' ? editingProposal.customer_name : '');
      setCustomerPhone(editingProposal.customer_phone || '');
      setCustomerCity(editingProposal.customer_city || '');
      setCustomerAddress(editingProposal.customer_address || '');
      setPreparedBy(editingProposal.prepared_by || '');
      setAttachments(editingProposal.attachments ?? []);
      const rawItems = Array.isArray(editingProposal.items) ? editingProposal.items : [];
      const quoteCur = normalizeCurrency(editingProposal.currency || 'TRY');
      clearUndo();
      setItems(rawItems.filter(Boolean).map((item) => {
        const price = Number(item.price) || 0;
        return {
          ...item,
          id: item.id || `item-${Math.random().toString(36).slice(2, 8)}`,
          name: item.name == null ? '' : String(item.name),
          description: typeof item.description === 'string' ? item.description : '',
          sku: item.sku == null ? '' : String(item.sku),
          price,
          cost: Number(item.cost) || 0,
          quantity: Number(item.quantity) || (item.type === 'section' ? 0 : 1),
          item_discount: Number(item.item_discount) || 0,
          total: Number.isFinite(Number(item.total)) ? Number(item.total) : price * (Number(item.quantity) || 1),
          source_price: savedSourcePrice(item, quoteCur),
        };
      }));
      setCurrency(editingProposal.currency || 'TRY');
      if (editingProposal.discount_type === 'percent' && (editingProposal.discount_percent ?? 0) > 0) {
        setDiscountMode('percent');
        setDiscountValue(editingProposal.discount_percent || 0);
      } else {
        setDiscountMode('amount');
        setDiscountValue(Number(editingProposal.discount_value) || 0);
      }
      setShowVAT(editingProposal.include_vat ?? true);
      setConditions(removePresetValidityCondition(typeof editingProposal.conditions === 'string' ? editingProposal.conditions : ''));
      setPayments(readProposalPayments(editingProposal));
      if (editingProposal.custom_header_name) setCustomHeaderName(editingProposal.custom_header_name);
      if (editingProposal.custom_header_logo) setCustomHeaderLogo(editingProposal.custom_header_logo);

      let locked = lockedRatesFromProposal(editingProposal, { usd: 0, eur: 0, gbp: 0 });
      const needsDateRate =
        (editingProposal.currency === 'EUR' && !(locked.eur > 0)) ||
        (editingProposal.currency === 'USD' && !(locked.usd > 0)) ||
        (editingProposal.currency === 'GBP' && !(locked.gbp > 0)) ||
        (editingProposal.currency === 'TRY' && !(locked.eur > 0 && locked.usd > 0));
      if (needsDateRate || !(locked.eur > 0 && locked.usd > 0 && locked.gbp > 0)) {
        try {
          const hist = await fetchQuoteRates(editingProposal.proposal_date);
          locked = {
            eur: locked.eur > 0 ? locked.eur : hist.eur,
            usd: locked.usd > 0 ? locked.usd : hist.usd,
            gbp: locked.gbp > 0 ? locked.gbp : hist.gbp,
          };
        } catch { /* tarihi kur yoksa satır kuru kalır */ }
      }
      if (cancelled) return;
      if (locked.eur > 0) setEurRate(locked.eur);
      if (locked.usd > 0) setUsdRate(locked.usd);
      if (locked.gbp > 0) setGbpRate(locked.gbp);
      loadedEmptyQuote.current = rawItems.filter(Boolean).length === 0;
      setIsLoaded(true);
      if (
        editingProposal.id &&
        (!editingProposal.fx_eur || !editingProposal.fx_usd || !editingProposal.fx_gbp) &&
        locked.eur > 0
      ) {
        updateProposal(editingProposal.id, {
          fx_eur: locked.eur,
          fx_usd: locked.usd,
          fx_gbp: locked.gbp,
        });
      }
    })();
    return () => { cancelled = true; };
  }, [initialEditingProposal, isLoaded, items.length, updateProposal, clearUndo]);

  useEffect(() => {
    if (brandId !== 'markasiz' || restoredDraft.current || editingProposal) return;
    try {
      const raw = localStorage.getItem('markasiz-header');
      if (!raw) return;
      const parsed = JSON.parse(raw) as { name?: string; logo?: string };
      if (parsed.name) setCustomHeaderName(parsed.name);
      if (parsed.logo) setCustomHeaderLogo(parsed.logo);
    } catch { /* ignore */ }
  }, [brandId, editingProposal]);

  useEffect(() => {
    if (brandId !== 'markasiz') return;
    try {
      localStorage.setItem('markasiz-header', JSON.stringify({ name: customHeaderName, logo: customHeaderLogo }));
    } catch { /* ignore */ }
  }, [brandId, customHeaderName, customHeaderLogo]);

  const preparedByOptions = (() => {
    const seen = new Set<string>();
    const names: string[] = [];
    const sorted = [...proposals].sort((a, b) => {
      const da = a.updated_at || a.created_at || a.proposal_date || '';
      const db = b.updated_at || b.created_at || b.proposal_date || '';
      return db.localeCompare(da);
    });
    const saved = lastRememberedPreparedBy();
    if (saved) {
      seen.add(saved.toLocaleLowerCase('tr-TR'));
      names.push(saved);
    }
    for (const p of sorted) {
      const n = (p.prepared_by || '').trim();
      if (!n) continue;
      const key = n.toLocaleLowerCase('tr-TR');
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(n);
    }
    return names;
  })();

  useEffect(() => {
    if (editId || restoredDraft.current || preparedByAutoFilled.current) return;
    const pick = lastRememberedPreparedBy()
      || proposals.map((p) => (p.prepared_by || '').trim()).find(Boolean)
      || '';
    if (!pick) {
      if (proposals.length === 0) setPreparedByCustom(true);
      return;
    }
    preparedByAutoFilled.current = true;
    setPreparedBy(pick);
    setPreparedByCustom(false);
  }, [editId, proposals]);

  // Drag state
  const dragItem = useRef<number | null>(null);
  const dragOverItem = useRef<number | null>(null);

  const addItem = useCallback((item?: Partial<ProposalItem>, skipCatalog?: boolean) => {
    const newEntry: ProposalItem = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
      name: item?.name || newItem.name || '',
      description: item?.description || newItem.description || '',
      manufacturer: item ? (item.manufacturer || '') : (newItem.manufacturer || ''),
      sku: item?.sku || '',
      price: item?.price ?? parseFloat(newItem.price) ?? 0,
      cost: item?.cost ?? parseFloat(newItem.cost) ?? 0,
      quantity: item?.quantity || parseInt(newItem.quantity) || 1,
      image: item?.image || newItem.image || '',
      product_link: item?.product_link || newItem.product_link || '',
      item_discount: item?.item_discount || 0,
      total: 0,
      input_currency: item?.input_currency || 'TRY',
      exchange_rate: item?.exchange_rate ?? 1,
      source_price: item?.source_price,
      source_cost: item?.source_cost,
      hide_price: false,
      shipped: false,
    };
    if (!newEntry.name) return '';
    newEntry.total = newEntry.price * (1 - newEntry.item_discount / 100) * newEntry.quantity;
    setItems((prev) => [...prev, newEntry]);
    setNewItem({ name: '', manufacturer: '', description: '', price: '', cost: '', quantity: '1', image: '', product_link: '' });
    return newEntry.id;
  }, [newItem, currency]);

  const fillMutproSku = async (id: string, link: string, sku: string, variantId?: number) => {
    const sizeSku = /^\d+(?:[x×]\d+){1,3}$/i.test(String(sku || '').replace(/\s+/g, ''));
    if (!id || (sku && !sizeSku) || !/https:\/\/mutpro\.com\//i.test(link)) return;
    try {
      let code = variantId ? await readMutproSkus([variantId]).then((skus) => skus[variantId]).catch(() => '') : '';
      if (!code) {
        const res = await fetch(`/api/mutpro/products?link=${encodeURIComponent(link)}`);
        const data = await res.json();
        code = String(data?.sku || '').trim();
      }
      if (code) setItems((rows) => rows.map((item) => (
        item.id === id && item.product_link === link && (item.sku || '') === sku ? { ...item, sku: code } : item
      )));
    } catch { /* Stok kodu alınamazsa mevcut satır korunur. */ }
  };

  const updateItem = (id: string, field: string, value: any) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };
        if (['price', 'quantity', 'item_discount'].includes(field)) {
          const p = field === 'price' ? parseFloat(value) || 0 : updated.price;
          const q = field === 'quantity' ? parseInt(value) || 1 : updated.quantity;
          const d = field === 'item_discount' ? parseFloat(value) || 0 : updated.item_discount;
          updated.total = p * (1 - d / 100) * q;
        }
        if (field === 'price') {
          updated.source_price = undefined;
          updated.source_cost = undefined;
        }
        return updated;
      })
    );
  };

  const addSectionDivider = () => {
    const section: ProposalItem = {
      id: 'section-' + Date.now().toString() + Math.random().toString(36).substr(2, 5),
      name: 'ARA BÖLME',
      description: '',
      sku: '',
      price: 0,
      cost: 0,
      quantity: 0,
      image: '',
      product_link: '',
      item_discount: 0,
      total: 0,
      input_currency: 'TRY',
      exchange_rate: 1,
      hide_price: false,
      shipped: false,
      type: 'section',
    };
    setItems((prev) => [...prev, section]);
  };
  const duplicateItem = (index: number) => {
    const item = items[index];
    const dup = { ...item, id: Date.now().toString() + Math.random().toString(36).substr(2, 5) };
    setItems((prev) => [...prev.slice(0, index + 1), dup, ...prev.slice(index + 1)]);
  };

  const handleDragStart = (index: number) => { dragItem.current = index; };
  const handleDragEnter = (index: number) => { dragOverItem.current = index; };
  const handleDrop = () => {
    if (dragItem.current === null || dragOverItem.current === null) return;
    const copy = [...items];
    const dragged = copy.splice(dragItem.current, 1)[0];
    copy.splice(dragOverItem.current, 0, dragged);
    setItems(copy);
    dragItem.current = null;
    dragOverItem.current = null;
  };

  // Numaralı alana yazarak ürünü o ürün sırasına taşı (ara başlıklar hariç sayılır)
  const moveItemToPosition = (itemId: string, targetPos: number) => {
    setItems((prev) => {
      const arr = [...prev];
      const from = arr.findIndex((i) => i.id === itemId);
      if (from === -1) return prev;
      const [moved] = arr.splice(from, 1);
      const productCount = arr.filter((i) => i.type !== 'section').length;
      const pos = Math.max(1, Math.min(targetPos, productCount + 1));
      let count = 0, insertAt = arr.length;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i].type !== 'section') {
          count++;
          if (count === pos) { insertAt = i; break; }
        }
      }
      arr.splice(insertAt, 0, moved);
      return arr;
    });
  };

  // Ürün fiyatını TRY'ye çevir (ürün currency'sine göre — güncel TCMB)
  const fxRates = { usd: usdRate, eur: eurRate, gbp: gbpRate };
  const productPriceToTry = (amount: number, productCurrency?: string) => toTry(amount, productCurrency, fxRates);

  const transferProposalItems = (selected: ProposalItem[], sourceQuoteCurrency: string) => {
    const quoteCurrency = normalizeCurrency(sourceQuoteCurrency);
    const copied = cloneProposalItems(selected).map(item => {
      const sourceCurrency = normalizeCurrency(item.input_currency);
      const sourcePrice = savedSourcePrice(item, quoteCurrency);
      const rate = rateToTry(sourceCurrency, fxRates);
      const quantity = Number(item.quantity) || 1;
      const discount = Number(item.item_discount) || 0;
      const useForeignAmount = sourceCurrency !== 'TRY' && rate > 0;
      const price = useForeignAmount && sourcePrice != null
        ? toTry(sourcePrice, sourceCurrency, fxRates) : Number(item.price) || 0;
      const cost = useForeignAmount && item.source_cost != null
        ? toTry(item.source_cost, sourceCurrency, fxRates) : Number(item.cost) || 0;
      return {
        ...item,
        name: String(item.name),
        description: typeof item.description === 'string' ? item.description : '',
        input_currency: sourceCurrency,
        exchange_rate: useForeignAmount && sourcePrice != null ? rate : item.exchange_rate,
        source_price: sourcePrice,
        price,
        cost,
        quantity,
        item_discount: discount,
        total: price * (1 - discount / 100) * quantity,
        shipped: false,
      };
    });
    setItems(prev => [...prev, ...copied]);
    setTransferredItemCount(copied.length);
  };

  const catalogQuoteFields = (price: number, cost: number, productCurrency?: string) => {
    const src = normalizeCurrency(productCurrency);
    const rate = rateToTry(src, fxRates);
    return {
      price: productPriceToTry(price, src),
      cost: productPriceToTry(cost || 0, src),
      input_currency: src,
      exchange_rate: src === 'TRY' ? 1 : rate,
      source_price: src === 'TRY' ? undefined : price,
      source_cost: src === 'TRY' ? undefined : (cost || 0),
    };
  };

  const recastFxItems = (next = fxRates) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.type === 'section') return item;
        const src = normalizeCurrency(item.input_currency);
        if (src === 'TRY' || item.source_price == null) return item;
        const rate = rateToTry(src, next);
        if (!rate) return item;
        const price = toTry(item.source_price, src, next);
        const cost = item.source_cost != null ? toTry(item.source_cost, src, next) : item.cost;
        return {
          ...item,
          price,
          cost,
          exchange_rate: rate,
          total: price * (1 - (item.item_discount || 0) / 100) * (item.quantity || 1),
        };
      })
    );
  };

  const applyLiveRates = (live: { usd: number; eur: number; gbp: number }, recast = true) => {
    setEurRate(live.eur);
    setUsdRate(live.usd);
    setGbpRate(live.gbp);
    setRates(live);
    if (recast) recastFxItems(live);
  };

  const addFromProduct = (p: any) => {
    const product = ensureWebsiteNetPrice(p);
    const id = addItem({
      name: product.name,
      description: '',
      manufacturer: product.manufacturer || '',
      sku: product.sku || '',
      image: product.image,
      product_link: product.product_link,
      quantity: 1,
      ...catalogQuoteFields(product.price, product.cost || 0, product.currency),
    });
    fillMutproSku(id || '', product.product_link || '', product.sku || '', product.mutpro_variant_id);
    setShowProductSearch(false);
    setProductSearch('');
    setShowNameSuggestions(false);
    setNameSuggestions([]);
    setNewItem({ name: '', manufacturer: '', description: '', price: '', cost: '', quantity: '1', image: '', product_link: '' });
  };

  const importListRows = (picks: ImportPick[]) => {
    const extra: ProposalItem[] = picks.map((pick, i) => {
      const p = pick.product ? ensureWebsiteNetPrice(pick.product) : pick.product;
      const fx = p
        ? catalogQuoteFields(p.price, p.cost || 0, p.currency)
        : { price: 0, cost: 0, input_currency: 'TRY' as const, exchange_rate: 1, source_price: undefined, source_cost: undefined };
      const qty = pick.quantity || 1;
      return {
        id: `imp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        name: p?.name || pick.name,
        description: '',
        manufacturer: p?.manufacturer || '',
        sku: p?.sku || '',
        price: fx.price,
        cost: fx.cost,
        quantity: qty,
        image: p?.image || '',
        product_link: p?.product_link || '',
        item_discount: 0,
        total: fx.price * qty,
        input_currency: fx.input_currency,
        exchange_rate: fx.exchange_rate,
        source_price: fx.source_price,
        source_cost: fx.source_cost,
        hide_price: false,
        shipped: false,
      };
    });
    setItems((prev) => [...prev, ...extra]);
  };

  const handleNameInput = (value: string) => {
    setNewItem({ ...newItem, name: value });
    if (value.length >= 2 && brandProducts.length > 0) {
      const matches = rankProducts(brandProducts, value, 80);
      setNameSuggestions(matches);
      setShowNameSuggestions(true);
    } else {
      setNameSuggestions([]);
      setShowNameSuggestions(value.length >= 2);
    }
  };

  const selectSuggestion = (p: any) => {
    const product = ensureWebsiteNetPrice(p);
    const id = addItem({
      name: product.name,
      description: '',
      manufacturer: product.manufacturer || '',
      sku: product.sku || '',
      image: product.image,
      product_link: product.product_link,
      quantity: 1,
      ...catalogQuoteFields(product.price, product.cost || 0, product.currency),
    });
    fillMutproSku(id || '', product.product_link || '', product.sku || '', product.mutpro_variant_id);
    setShowNameSuggestions(false);
    setNameSuggestions([]);
    setShowSiteSearch(false);
    setSiteSearch('');
    setSiteResults([]);
    siteSearchRequest.current?.abort();
    if (siteSearchTimer.current) clearTimeout(siteSearchTimer.current);
    setSiteSearchLoading(false);
    setNewItem({ name: '', manufacturer: '', description: '', price: '', cost: '', quantity: '1', image: '', product_link: '' });
  };

  const replaceLineProduct = (id: string, p: { name?: string; image?: string; sku?: string; product_link?: string; quantity?: number }) => {
    const name = String(p.name || '').trim();
    if (!name) return;
    setItems((prev) => prev.map((row) => {
      if (row.id !== id) return row;
      const qty = p.quantity != null && Number(p.quantity) > 0 ? Number(p.quantity) : (Number(row.quantity) || 1);
      const next = {
        ...row,
        name,
        sku: p.sku != null ? p.sku : row.sku,
        product_link: p.product_link != null ? p.product_link : row.product_link,
        image: p.image != null ? p.image : row.image,
        quantity: qty,
      };
      next.total = next.price * (1 - (Number(next.item_discount) || 0) / 100) * qty;
      return next;
    }));
    setDetailAddName(name);
  };

  const openProductDetail = (item: ProposalItem) => {
    detailSiteRequest.current?.abort();
    if (detailSiteTimer.current) clearTimeout(detailSiteTimer.current);
    setProductDetailId(item.id);
    setDetailAddName(item.name || '');
    setDetailAddQty(String(item.quantity || 1));
    setDetailAddHits([]);
    setDetailAddOpen(false);
    setDetailSiteQ('');
    setDetailSiteHits([]);
    setDetailSiteTotal(0);
    setDetailSiteOpen(false);
    setDetailSiteLoading(false);
  };

  const runDetailSiteSearch = useCallback(async (query: string, source: 'mutpro' | 'cafemarkt') => {
    if (brandId !== 'mutpro') return;
    const request = new AbortController();
    detailSiteRequest.current = request;
    try {
      await searchWebsiteCatalog(query, source, request.signal, (results, total) => {
        setDetailSiteHits(results);
        setDetailSiteTotal(total);
      });
    } catch {
      if (!request.signal.aborted) setDetailSiteHits([]);
    } finally {
      if (!request.signal.aborted) setDetailSiteLoading(false);
    }
  }, [brandId]);

  const handleDetailSiteInput = (value: string, source: 'mutpro' | 'cafemarkt' = detailSiteSource) => {
    const query = value.trim();
    setDetailSiteQ(value);
    setDetailSiteOpen(query.length >= 2);
    detailSiteRequest.current?.abort();
    if (detailSiteTimer.current) clearTimeout(detailSiteTimer.current);
    setDetailSiteHits([]);
    setDetailSiteTotal(0);
    setDetailSiteLoading(query.length >= 2);
    if (query.length >= 2) {
      detailSiteTimer.current = setTimeout(() => runDetailSiteSearch(query, source), 280);
    }
  };

  const runSiteSearch = useCallback(async (query: string, source: 'mutpro' | 'cafemarkt') => {
    if (brandId !== 'mutpro') return;
    const request = new AbortController();
    siteSearchRequest.current = request;
    try {
      await searchWebsiteCatalog(query, source, request.signal, (results, total, changed) => {
        setSiteResults(results);
        setSiteSearchTotal(total);
        if (changed.length) {
          const registered = useAppStore.getState().products;
          const known = new Map(registered.map((product) => [product.id, product]));
          const updates = changed.map((product) => {
            const previous = known.get(product.id);
            return !product.sku && product.mutpro_variant_id && previous?.mutpro_variant_id === product.mutpro_variant_id
              ? { ...product, sku: previous.sku }
              : product;
          });
          setProducts(mergeRegisteredWithWebsite(registered, updates));
        }
      });
    } catch {
      if (!request.signal.aborted) setSiteResults([]);
    } finally {
      if (!request.signal.aborted) setSiteSearchLoading(false);
    }
  }, [setProducts, brandId]);

  const resetSiteSearch = (query: string) => {
    siteSearchRequest.current?.abort();
    if (siteSearchTimer.current) clearTimeout(siteSearchTimer.current);
    setShowSiteSearch(query.length >= 2);
    setSiteResults([]);
    setSiteSearchTotal(0);
    setSiteSearchLoading(query.length >= 2);
  };

  const handleSiteSearchInput = (value: string) => {
    const query = value.trim();
    setSiteSearch(value);
    resetSiteSearch(query);
    if (query.length >= 2) {
      siteSearchTimer.current = setTimeout(() => runSiteSearch(query, siteSearchSource), 220);
    }
  };

  const pickSiteSearchSource = (source: 'mutpro' | 'cafemarkt') => {
    if (source === siteSearchSource) return;
    setSiteSearchSource(source);
    const query = siteSearch.trim();
    resetSiteSearch(query);
    if (query.length >= 2) void runSiteSearch(query, source);
  };

  const applyProposalContent = useCallback((p: Proposal) => {
    setProjectName(p.project_name || '');
    setProjectTerms({ ...editorProjectTerms(p), validity_date: undefined });
    clearUndo();
    setItems(cloneProposalItems(p.items));
    setCurrency(p.currency || 'TRY');
    if (p.discount_type === 'percent' && (p.discount_percent ?? 0) > 0) {
      setDiscountMode('percent');
      setDiscountValue(p.discount_percent || 0);
    } else {
      setDiscountMode('amount');
      setDiscountValue(p.discount_value || 0);
    }
    setShowVAT(p.include_vat ?? true);
    if (p.conditions) setConditions(removePresetValidityCondition(p.conditions));
    setPayments(readProposalPayments(p));
    if (p.fx_eur) setEurRate(p.fx_eur);
    if (p.fx_usd) setUsdRate(p.fx_usd);
    if (p.fx_gbp) setGbpRate(p.fx_gbp);
    if (isBlankBrand) {
      if (p.custom_header_name) setCustomHeaderName(p.custom_header_name);
      if (p.custom_header_logo) setCustomHeaderLogo(p.custom_header_logo);
    }
  }, [isBlankBrand, clearUndo]);

  const selectCustomer = (c: Customer, loadQuote = true) => {
    setCustomerName(c.name);
    setCustomerPhone(c.phone);
    setCustomerCity(c.city);
    setCustomerAddress(c.address);
    setShowCustomerPicker(false);
    setPendingLastQuote(null);
    if (editId || !loadQuote) return;
    const last = lastProposalForCustomer(proposals, brandId, c);
    if (!last) {
      setLastQuoteBanner('');
      return;
    }
    if (items.length > 0) {
      setPendingLastQuote(last);
      setLastQuoteBanner('');
      return;
    }
    applyProposalContent(last);
    setLastQuoteBanner(`${last.proposal_no} • ${(last.items || []).filter((i) => i.type !== 'section').length} kalem`);
  };

  const musteriId = searchParams.get('musteri');
  useEffect(() => {
    if (editId || restoredDraft.current || customerQuoteApplied.current || !musteriId) return;
    const c = customers.find((x) => x.id === musteriId);
    if (!c) return;
    customerQuoteApplied.current = true;
    selectCustomer(c, true);
  }, [editId, musteriId, customers, selectCustomer]);

  const convertToTry = (amount: number, fromCurrency: string) => toTry(amount, fromCurrency, fxRates);

  // Yeni ürün oluştur ve kataloga kaydet
  const saveNewProduct = () => {
    if (!newProduct.name.trim()) return alert('Ürün adı zorunludur');
    const price = parseFloat(newProduct.price) || 0;
    const cost = parseFloat(newProduct.cost) || 0;
    const product = {
      id: `custom-${Date.now()}`,
      brand_id: brandId,
      name: newProduct.name.trim(),
      description: '',
      price,
      cost,
      image: newProduct.image.trim(),
      product_link: newProduct.product_link.trim(),
      category: newProduct.category.trim(),
      currency: newProductCurrency,
      sku: newProduct.sku.trim(),
    };
    addProduct(product);
    addItem({
      name: product.name,
      description: '',
      sku: product.sku,
      image: product.image,
      product_link: product.product_link,
      quantity: 1,
      ...catalogQuoteFields(price, cost, newProductCurrency),
    });
    setNewProduct({ name: '', category: '', price: '', cost: '', image: '', product_link: '', sku: '' });
    setNewPriceList(''); setNewPriceDiscount(''); setNewCostList(''); setNewCostDiscount('');
    setShowNewProductForm(false);
  };

  // Sadece kataloga kaydet (teklife ekleme)
  const saveNewProductOnly = () => {
    if (!newProduct.name.trim()) return alert('Ürün adı zorunludur');
    const price = parseFloat(newProduct.price) || 0;
    const cost = parseFloat(newProduct.cost) || 0;
    const product = {
      id: `custom-${Date.now()}`,
      brand_id: brandId,
      name: newProduct.name.trim(),
      description: '',
      price,
      cost,
      image: newProduct.image.trim(),
      product_link: newProduct.product_link.trim(),
      category: newProduct.category.trim(),
      currency: newProductCurrency,
      sku: newProduct.sku.trim(),
    };
    addProduct(product);
    setNewProduct({ name: '', category: '', price: '', cost: '', image: '', product_link: '', sku: '' });
    setNewPriceList(''); setNewPriceDiscount(''); setNewCostList(''); setNewCostDiscount('');
    alert('Ürün kataloga kaydedildi!');
  };

  // Hazır paketi teklife yükle (kataloga eklemez)
  const loadPackageToProposal = (pkg: PackageTemplate) => {
    for (const item of pkg.items) {
      addItem({
        name: item.name,
        description: item.description || '',
        image: item.image,
        product_link: item.product_link,
        quantity: item.quantity || 1,
        ...catalogQuoteFields(item.price, item.cost || 0, item.currency),
      }, true);
    }
    setShowPackageDropdown(false);
  };

  // Paketleri JSON dosyasına kaydet (cihazlar arası senkronizasyon) — debounced
  const syncTimerRef = useRef<NodeJS.Timeout | null>(null);
  const syncPackagesToFile = useCallback((updatedPackages: PackageTemplate[]) => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      const unique = updatedPackages.filter((p, i, arr) => arr.findIndex((x) => String(x.id) === String(p.id)) === i);
      ['mutpro', 'guclumutfak', 'inoks', 'markasiz'].forEach((bid) => {
        fetch('/api/packages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ brand_id: bid, packages: unique }),
        }).catch((err) => console.warn('Paket senkronizasyon hatası:', err));
      });
    }, 400);
  }, []);

  const createNewPackage = () => {
    if (!newPackageName.trim()) return alert('Paket adı giriniz.');
    const pkg: PackageTemplate = {
      id: `pkg-${Date.now()}`,
      brand_id: brandId,
      name: newPackageName.trim(),
      items: [],
    };
    addPackage(pkg);
    setEditingPackage(pkg);
    setNewPackageName('');
    const next = useAppStore.getState().packages;
    syncPackagesToFile(next);
    markPkgSaved();
  };

  const addItemToPackage = () => {
    if (!editingPackage || !newPkgItem.name.trim()) return;
    const item: PackageItem = {
      id: `pi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: newPkgItem.name.trim(),
      description: newPkgItem.description,
      price: parseFloat(newPkgItem.price) || 0,
      cost: parseFloat(newPkgItem.cost) || 0,
      quantity: parseInt(newPkgItem.quantity) || 1,
      image: newPkgItem.image,
      product_link: newPkgItem.product_link,
      currency: newPkgItemCurrency,
    };
    persistEditingPackage({ ...editingPackage, items: [...editingPackage.items, item] });
    setNewPkgItem({ name: '', description: '', price: '', cost: '', quantity: '1', image: '', product_link: '' });
    setNewPkgItemCurrency('TRY');
    setPkgProductSearch('');
    setShowPkgProductSearch(false);
  };

  const updatePackageItem = (idx: number, field: string, value: any) => {
    if (!editingPackage) return;
    const updatedItems = editingPackage.items.map((item, i) => {
      if (i !== idx) return item;
      return { ...item, [field]: field === 'price' || field === 'cost' ? (parseFloat(value) || 0) : field === 'quantity' ? (parseInt(value) || 1) : value };
    });
    persistEditingPackage({ ...editingPackage, items: updatedItems });
  };

  const renamePackage = (newName: string) => {
    if (!editingPackage) return;
    persistEditingPackage({ ...editingPackage, name: newName });
  };

  const duplicatePackage = (pkg: PackageTemplate) => {
    const dup: PackageTemplate = {
      ...pkg,
      id: `pkg-${Date.now()}`,
      name: pkg.name.replace(/ \(Kopya\)$/, '') + ' (Kopya)',
      items: pkg.items.map((i) => ({ ...i, id: `pi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` })),
    };
    addPackage(dup);
    setEditingPackage(dup);
    syncPackagesToFile(useAppStore.getState().packages);
    markPkgSaved();
  };

  const addProductToPackage = (product: any) => {
    if (!editingPackage) return;
    const p = ensureWebsiteNetPrice(product);
    const item: PackageItem = {
      id: `pi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: p.name,
      description: '',
      price: p.price || 0,
      cost: p.cost || 0,
      quantity: 1,
      image: p.image || '',
      product_link: p.product_link || '',
      currency: (['TRY', 'EUR', 'USD', 'GBP'].includes(String(p.currency)) ? p.currency : 'TRY') as PackageItem['currency'],
    };
    persistEditingPackage({ ...editingPackage, items: [...editingPackage.items, item] });
    setPkgProductSearch('');
    setShowPkgProductSearch(false);
  };

  const removeItemFromPackage = (idx: number) => {
    if (!editingPackage) return;
    persistEditingPackage({ ...editingPackage, items: editingPackage.items.filter((_, i) => i !== idx) });
  };

  const movePackageItem = (idx: number, dir: -1 | 1) => {
    if (!editingPackage) return;
    const next = idx + dir;
    if (next < 0 || next >= editingPackage.items.length) return;
    const items = [...editingPackage.items];
    const [row] = items.splice(idx, 1);
    items.splice(next, 0, row);
    persistEditingPackage({ ...editingPackage, items });
  };

  const deletePackageById = (id: string) => {
    if (!confirm('Bu paketi silmek istediğinize emin misiniz? Bu işlem geri alınmaz.')) return;
    const nid = String(id);
    setEditingPackage((cur) => (cur && String(cur.id) === nid ? null : cur));
    void removePackage(nid).then(() => {
      syncPackagesToFile(useAppStore.getState().packages);
      markPkgSaved();
    });
  };

  // Paket yönetimi: paketi teklife yükle
  const loadEditingPackageToProposal = () => {
    if (!editingPackage) return;
    loadPackageToProposal(editingPackage);
    setShowPackageManager(false);
  };

  // Calculations — Girilen fiyatlar KDV hariç (net)
  const KDV_RATE = 0.20;
  const showItemNotes = brandId === 'mutpro' && (!editingProposal || editingProposal.brand_id === 'mutpro');
  const savedItemIds = new Set(Array.isArray(editingProposal?.items) ? editingProposal.items.map(item => String(item?.id || '')) : []);
  const notesItem = notesItemId && items.find(item => item.id === notesItemId);
  const visibleNoteCounts = itemNoteCounts?.proposalId === editId ? itemNoteCounts?.counts : undefined;
  const productItems = items.filter(i => i.type !== 'section');

  const mergeItemNoteCounts = useCallback((proposalId: string, updates: ProposalItemNoteCounts, replace = false) => {
    setItemNoteCounts(current => {
      const counts = new Map(current?.proposalId === proposalId ? current.counts : undefined);
      for (const { itemId, count } of updates) {
        if (replace || !counts.has(itemId)) counts.set(itemId, count);
      }
      return { proposalId, counts };
    });
  }, []);

  const prefetchItemNotes = useCallback((itemId: string) => {
    void notesCache.load(itemId).catch(() => { /* Pencere açılınca yeniden denenir. */ });
  }, [notesCache]);

  useEffect(() => {
    if (brandId !== 'mutpro' || !editId || editingProposal?.brand_id !== 'mutpro') return;
    const controller = new AbortController();
    fetch(proposalItemNotesUrl(editId), { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const { counts }: { counts: ProposalItemNoteCounts } = await response.json();
        if (controller.signal.aborted || !Array.isArray(counts)) return;
        mergeItemNoteCounts(editId, counts);
        for (const { itemId } of counts.slice(0, 3)) prefetchItemNotes(itemId);
      })
      .catch(() => { /* Notlar penceresi bağlantı hatalarını ayrıca gösterir. */ });
    return () => controller.abort();
  }, [brandId, editId, editingProposal?.brand_id, mergeItemNoteCounts, prefetchItemNotes]);
  const subTotal = productItems.reduce((sum, i) => sum + i.total, 0); // KDV hariç ara toplam
  const discountAmount = discountMode === 'percent'
    ? subTotal * Math.min(Math.max(discountValue, 0), 100) / 100
    : Math.max(discountValue, 0);
  const discountedSubTotal = subTotal - discountAmount;
  const kdvTotal = showVAT ? discountedSubTotal * KDV_RATE : 0;
  const installmentRate = installment > 0 ? installment * 0.03 : 0; // taksit sayısı × %3
  const installmentExtra = (discountedSubTotal + kdvTotal + shippingCost) * installmentRate;
  const finalTotal = discountedSubTotal + kdvTotal + shippingCost + installmentExtra; // Genel Toplam (KDV dahil + kargo + taksit farkı)
  const paidAmount = paymentTotal(payments);
  const paymentType = sharedPaymentType(payments);
  const remainingAmount = finalTotal - paidAmount;
  const totalCost = productItems.reduce((sum, i) => sum + i.cost * i.quantity, 0);
  const sym = getCurrencySymbol(currency);

  const convertCurrency = (amount: number) => {
    if (currency === 'TRY') return amount;
    const rate = currency === 'USD' ? usdRate : currency === 'EUR' ? eurRate : currency === 'GBP' ? gbpRate : 0;
    if (!rate || rate <= 0) return 0;
    return amount / rate;
  };

  const fromDisplayToTRY = (amount: number) => {
    if (currency === 'TRY') return amount;
    if (currency === 'USD') return amount * usdRate;
    if (currency === 'EUR') return amount * eurRate;
    if (currency === 'GBP') return amount * gbpRate;
    return amount;
  };

  const moneyIn = (code: 'TRY' | 'EUR' | 'USD' | 'GBP', amount: number) => {
    if (code === 'TRY') return amount;
    const rate = code === 'EUR' ? eurRate : code === 'USD' ? usdRate : gbpRate;
    return rate > 0 ? amount * rate : amount;
  };
  const frozenGross = (item: ProposalItem): number | null => {
    if (currency === 'TRY') return null;
    const src = normalizeCurrency(item.input_currency);
    if (src !== currency || item.source_price == null || !Number.isFinite(Number(item.source_price))) return null;
    return Number(item.source_price);
  };
  const quoteUnitNet = (item: ProposalItem) => {
    const disc = 1 - (Number(item.item_discount) || 0) / 100;
    const gross = frozenGross(item);
    if (gross != null) return gross * disc;
    return convertCurrency((Number(item.price) || 0) * disc);
  };
  const quoteLineNet = (item: ProposalItem) => {
    const qty = Number(item.quantity) || 0;
    const gross = frozenGross(item);
    if (gross != null) return gross * (1 - (Number(item.item_discount) || 0) / 100) * qty;
    return convertCurrency(Number(item.total) || 0);
  };
  const viewSubTotal = productItems.reduce((sum, item) => sum + quoteLineNet(item), 0);
  const viewDiscount = discountMode === 'percent'
    ? viewSubTotal * Math.min(Math.max(discountValue, 0), 100) / 100
    : convertCurrency(discountAmount);
  const viewDiscounted = viewSubTotal - viewDiscount;
  const viewKdv = showVAT ? viewDiscounted * KDV_RATE : 0;
  const viewShip = convertCurrency(shippingCost);
  const viewInstall = (viewDiscounted + viewKdv + viewShip) * (installment > 0 ? installment * 0.03 : 0);
  const viewFinal = viewDiscounted + viewKdv + viewShip + viewInstall;
  const viewRemaining = viewFinal - convertCurrency(paidAmount);

  const moneyText = (n: number) => String(Math.round((Number(n) || 0) * 100) / 100);

  const openPriceDetail = (item: ProposalItem) => {
    const codes = ['TRY', 'EUR', 'USD', 'GBP'] as const;
    const src = normalizeCurrency(item.input_currency);
    const hasForeignSource = item.source_price != null && Number.isFinite(Number(item.source_price)) && src !== 'TRY' && (codes as readonly string[]).includes(src);
    const quoteCode = (codes as readonly string[]).includes(currency) ? currency as typeof codes[number] : 'TRY';
    const hasRowAmount = (Number(item.price) || 0) > 0 || (Number(item.cost) || 0) > 0;
    let code: typeof codes[number] = 'EUR';
    let sale = '';
    let cost = '';
    if (hasForeignSource) {
      code = src as typeof codes[number];
      sale = moneyText(Number(item.source_price));
      cost = moneyText(item.source_cost != null ? Number(item.source_cost) : 0);
    } else if (hasRowAmount) {
      code = quoteCode;
      const unit = quoteCode === 'TRY' ? Number(item.price) || 0 : convertCurrency(Number(item.price) || 0);
      const unitCost = quoteCode === 'TRY' ? Number(item.cost) || 0 : convertCurrency(Number(item.cost) || 0);
      sale = moneyText(unit);
      cost = moneyText(unitCost);
    }
    setDetailForm({
      currency: code,
      sale,
      cost,
      saleList: item.price_list || '',
      saleDisc: item.price_list_discount || '',
      costList: item.cost_list || '',
      costDisc: item.cost_list_discount || '',
      quantity: String(item.quantity || 1),
      lineDisc: String(item.item_discount || 0),
    });
    setPriceDetailId(item.id);
  };

  const savePriceDetail = () => {
    if (!priceDetailId || !detailForm.currency) return;
    const sale = parseFloat(detailForm.sale) || 0;
    const cost = parseFloat(detailForm.cost) || 0;
    const qty = Math.max(1, parseInt(detailForm.quantity, 10) || 1);
    const disc = Math.min(100, Math.max(0, parseFloat(detailForm.lineDisc) || 0));
    const fx = catalogQuoteFields(sale, cost, detailForm.currency);
    setItems((prev) => prev.map((item) => {
      if (item.id !== priceDetailId) return item;
      return {
        ...item,
        ...fx,
        quantity: qty,
        item_discount: disc,
        total: fx.price * (1 - disc / 100) * qty,
        price_list: detailForm.saleList,
        price_list_discount: detailForm.saleDisc,
        cost_list: detailForm.costList,
        cost_list_discount: detailForm.costDisc,
      };
    }));
    setPriceDetailId(null);
  };

  const totalEquivalents = (
    [
      { code: 'TRY', amount: finalTotal },
      { code: 'EUR', amount: eurRate > 0 ? finalTotal / eurRate : 0 },
      { code: 'USD', amount: usdRate > 0 ? finalTotal / usdRate : 0 },
      { code: 'GBP', amount: gbpRate > 0 ? finalTotal / gbpRate : 0 },
    ] as const
  ).filter((c) => c.code !== currency && c.amount > 0);

  const parseMoneyInput = (raw: string) => {
    const s = raw.trim().replace(/\s/g, '').replace(/[₺$€£]/g, '');
    if (!s) return NaN;
    if (s.includes(',')) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) return parseFloat(s.replace(/\./g, ''));
    return parseFloat(s);
  };

  const switchDiscountMode = (mode: 'amount' | 'percent') => {
    if (mode === discountMode) return;
    if (mode === 'percent') {
      const pct = subTotal > 0 ? (discountAmount / subTotal) * 100 : 0;
      setDiscountValue(Math.round(pct * 100) / 100);
    } else {
      setDiscountValue(Math.round(discountAmount * 100) / 100);
    }
    setDiscountMode(mode);
  };

  const applyRoundedTotal = () => {
    const parsed = parseMoneyInput(roundTarget);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      alert('Hedef genel toplam girin. Örn: 470000');
      return;
    }

    const productLines = items.filter((i) => i.type !== 'section' && (i.quantity || 0) > 0);
    if (productLines.length === 0) {
      alert('Yuvarlamak için teklifte ürün olmalı.');
      return;
    }

    const targetTRY = fromDisplayToTRY(parsed);
    const vatMul = showVAT ? 1 + KDV_RATE : 1;
    const instMul = 1 + installmentRate;
    const desiredDiscountedSub = (targetTRY / instMul - shippingCost) / vatMul;
    const desiredSubTotal = desiredDiscountedSub + discountAmount;
    if (desiredSubTotal <= 0) {
      alert('Hedef toplam, kargo ve KDV düşüldükten sonra sıfırın altında kalıyor.');
      return;
    }

    const desiredSubCents = Math.round(desiredSubTotal * 100);
    const currentSubCents = productLines.reduce((sum, i) => sum + Math.round(i.total * 100), 0);
    const deltaCents = desiredSubCents - currentSubCents;
    if (deltaCents === 0) return;

    const weightSum = productLines.reduce((sum, item) => sum + Math.max(0, Math.round(item.total * 100)), 0);
    if (weightSum <= 0) {
      alert('Ürün tutarları sıfır olduğu için yüzde dağıtılamıyor.');
      return;
    }
    let allocated = 0;
    const shareById: Record<string, number> = {};
    productLines.forEach((item, index) => {
      const weight = Math.max(0, Math.round(item.total * 100));
      const isLast = index === productLines.length - 1;
      const share = isLast ? deltaCents - allocated : Math.round(deltaCents * (weight / weightSum));
      allocated += share;
      shareById[item.id] = share;
    });

    setItems((prev) =>
      prev.map((item) => {
        const share = shareById[item.id];
        if (share == null) return item;
        const newTotal = (Math.round(item.total * 100) + share) / 100;
        const factor = (1 - (Number(item.item_discount) || 0) / 100) * (item.quantity || 1);
        const oldPrice = Number(item.price) || 0;
        const newPrice = factor > 0 ? newTotal / factor : 0;
        const ratio = oldPrice > 0 ? newPrice / oldPrice : 1;
        return {
          ...item,
          price: newPrice,
          total: newTotal,
          source_price: item.source_price != null ? Math.round(Number(item.source_price) * ratio * 100) / 100 : item.source_price,
        };
      })
    );
    setRoundTarget('');
  };

  const isFormValid = preparedBy.trim().length > 0;

  const [saving, setSaving] = useState(false);
  const [custDismissed, setCustDismissed] = useState(false);
  useEffect(() => { setCustDismissed(false); }, [customerName, customerPhone]);

  // Hazır açıklama/not kütüphanesi
  const [snippets, setSnippets] = useState<{ id: number; text: string }[]>([]);
  const [snippetTargetId, setSnippetTargetId] = useState<string | null>(null); // notu ekleyecek kalem
  const [newSnippet, setNewSnippet] = useState('');
  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.from('teklif_snippets').select('id, text').eq('brand_id', brandId).order('created_at');
        if (data) setSnippets(data as { id: number; text: string }[]);
      } catch { /* tablo yoksa boş kalır */ }
    })();
  }, [brandId]);
  const addSnippet = async () => {
    const html = newSnippet.trim();
    if (!stripHtml(html)) return; // görünür içerik yoksa ekleme
    const id = Date.now();
    setSnippets((s) => [...s, { id, text: html }]);
    setNewSnippet('');
    try { await supabase.from('teklif_snippets').insert({ id, brand_id: brandId, text: html }); } catch {}
  };
  const deleteSnippet = async (id: number) => {
    setSnippets((s) => s.filter((x) => x.id !== id));
    try { await supabase.from('teklif_snippets').delete().eq('id', id); } catch {}
  };
  const insertSnippet = (text: string) => {
    if (!snippetTargetId) return;
    const item = items.find((i) => i.id === snippetTargetId);
    const cur = (item?.description || '').trim();
    updateItem(snippetTargetId, 'description', cur ? cur + text : text);
  };

  // Müşteri adını (HTML olabilir) düz metne çevirir
  const stripHtml = (h: string) => (h || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

  // Teklifteki müşteriyi Müşteriler'e kaydeder (yoksa)
  const saveCustomerFromProposal = async () => {
    const plainName = stripHtml(customerName);
    if (!plainName) return;
    const key = foldSearchText(plainName);
    const exists = customers.some((c) => c.brand_id === brandId && foldSearchText((c.name || '').trim()) === key);
    if (exists) return;
    try {
      await addCustomer({
        id: `cust-${Date.now()}`,
        brand_id: brandId,
        name: plainName,
        phone: customerPhone || '',
        city: customerCity || '',
        address: customerAddress || '',
      });
    } catch (e) {
      console.error('Müşteri otomatik kaydı hatası:', e);
    }
  };

  const fxSnapshot = { fx_eur: eurRate, fx_usd: usdRate, fx_gbp: gbpRate };

  const addAttachments = async (files: File[]) => {
    if (attachmentsBusy || files.length === 0) return;
    setAttachmentsBusy(true);
    const available = MAX_PROPOSAL_ATTACHMENTS - attachments.length;
    const errors: string[] = [];
    if (files.length > available) errors.push(`Bir teklife en fazla ${MAX_PROPOSAL_ATTACHMENTS} çizim eklenebilir.`);
    const added: ProposalAttachment[] = [];

    for (const file of files.slice(0, available)) {
      try {
        added.push(await createProposalAttachment(file));
      } catch (error) {
        const message = error instanceof Error && !(error instanceof DOMException)
          ? error.message
          : 'Görsel açılamadı.';
        errors.push(`${file.name} · ${message}`);
      }
    }

    setAttachments((current) => [...current, ...added]);
    setAttachmentError(errors.join(' '));
    setAttachmentsBusy(false);
  };

  const draft = useProposalDraft({
    brandId, proposalNo, proposalDate, projectName, projectTerms,
    customerName, customerPhone, customerCity, customerAddress,
    items, attachments, currency, eurRate, usdRate, gbpRate,
    discountValue, discountMode, shippingCost, roundTarget, payments, showVAT,
    preparedBy, preparedByCustom, conditions, customHeaderName, customHeaderLogo,
    newItem, productSearch, newPriceList, newPriceDiscount, newCostList, newCostDiscount, newProductCurrency,
  }, !editId || isLoaded, editId, musteriId);

  const buildSavedProposal = (id: string, no: string, status: Proposal['status']): Proposal => ({
    id,
    brand_id: brandId,
    proposal_no: no,
    proposal_date: proposalDate,
    project_name: projectName,
    project_terms: readProposalProjectTerms(projectTerms),
    customer_name: customerName,
    customer_phone: customerPhone,
    customer_city: customerCity,
    customer_address: customerAddress,
    prepared_by: preparedBy.trim(),
    items: cloneProposalItems(items),
    attachments,
    discount_value: discountAmount,
    discount_type: discountMode,
    discount_percent: discountMode === 'percent' ? discountValue : undefined,
    paid_amount: paidAmount,
    payment_type: paymentType,
    payments,
    currency,
    include_vat: showVAT,
    conditions,
    global_hide_prices: globalHidePrices,
    status,
    total: finalTotal,
    custom_header_name: isBlankBrand ? customHeaderName.trim() : undefined,
    custom_header_logo: isBlankBrand ? customHeaderLogo : undefined,
    show_stamp: showStamp,
    ...fxSnapshot,
  });

  const handleSave = async () => {
    if (attachmentsBusy) return alert('Çizimler yükleniyor. İşlemin bitmesini bekleyin.');
    if (!isFormValid) return alert('Teklifi Hazırlayan alanı zorunludur!');
    rememberPreparedBy(preparedBy);
    if (saving) return;
    setSaving(true);
    try {
      if (editId) {
        const current = buildSavedProposal(editId, proposalNo, editingProposal?.status || 'draft');
        await updateProposal(editId, { ...current, id: editId, proposal_no: proposalNo, proposal_date: proposalDate, items });
      } else {
        await addProposal(buildSavedProposal(`${Date.now()}`, proposalNo, 'draft'));
      }
      await saveCustomerFromProposal();
      await draft.saved();
      await new Promise((r) => setTimeout(r, 300));
      router.push(`/${brandId}/teklifler`);
    } catch (err) {
      console.error('handleSave error:', err);
      alert('Kaydetme sırasında bir hata oluştu. Lütfen tekrar deneyin.');
      setSaving(false);
    }
  };

  const handleRevise = async () => {
    if (attachmentsBusy) return alert('Çizimler yükleniyor. İşlemin bitmesini bekleyin.');
    if (!editId) return handleSave();
    if (!isFormValid) return alert('Teklifi Hazırlayan alanı zorunludur!');
    rememberPreparedBy(preparedBy);
    if (saving) return;
    setSaving(true);
    try {
      const no = nextRevisionNo(proposalNo, proposals);
      await addProposal({ ...buildSavedProposal(`${Date.now()}`, no, 'draft'), proposal_date: proposalDate });
      await saveCustomerFromProposal();
      await draft.saved();
      await new Promise((r) => setTimeout(r, 300));
      router.push(`/${brandId}/teklifler`);
    } catch (err) {
      console.error('handleRevise error:', err);
      alert('Revize kaydı sırasında bir hata oluştu. Lütfen tekrar deneyin.');
      setSaving(false);
    }
  };

  const handlePrint = () => window.print();

  const applyProposalDate = async (next: string) => {
    setProposalDate(next);
    if (editId) return;
    try {
      const hist = await fetchQuoteRates(next);
      if (hist.eur > 0) setEurRate(hist.eur);
      if (hist.usd > 0) setUsdRate(hist.usd);
      if (hist.gbp > 0) setGbpRate(hist.gbp);
    } catch { /* tarihi kur yoksa mevcut kur kalır */ }
  };

  // Tekliften kargo etiketi oluştur: alıcı bilgileri + ürün adları (maddeli) kargo sayfasına taşınır
  const createLabel = () => {
    const esc = (s: string) => (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const productItems = items.filter((i) => i.type !== 'section' && (i.name || '').trim());
    const productHtml = productItems.length
      ? `<ul>${productItems.map((i) => `<li>${esc(i.name)}</li>`).join('')}</ul>`
      : '';
    const prefill = {
      recipientName: stripHtml(customerName),
      phone: customerPhone || '',
      address: customerCity || customerAddress || '',
      product: productHtml,
    };
    try { sessionStorage.setItem('kargoPrefill', JSON.stringify(prefill)); } catch {}
    router.push(`/${brandId}/kargo-etiket`);
  };

  /** Teklifteki ürünlerden tek tuşla sevk irsaliyesi açar */
  const createSevkIrsaliyesi = () => {
    const productItems = itemsFromProposal(items);
    if (productItems.length === 0) {
      alert('Sevk irsaliyesi için teklifte en az bir ürün olmalı.');
      return;
    }
    openSevkIrsaliyesi({
      brand,
      belgeNo: `SI-${proposalNo}`,
      teklifNo: proposalNo,
      projectName: projectName.trim(),
      customerName: stripHtml(customerName),
      customerAddress: customerAddress || '',
      customerCity: customerCity || '',
      customerPhone: customerPhone || '',
      items: productItems,
      orderDate: proposalDate,
    });
  };

  const [excelBusy, setExcelBusy] = useState(false);

  // Yeni teklifte: girilen ad/telefon mevcut müşteriyle eşleşirse öneri göster
  const custNameQ = foldSearchText(stripHtml(customerName));
  const custPhoneQ = (customerPhone || '').replace(/\s/g, '');
  const custExactApplied = customers.some((c) => c.brand_id === brandId && custNameQ.length > 0 && foldSearchText((c.name || '').trim()) === custNameQ && (c.phone || '').replace(/\s/g, '') === custPhoneQ);
  const custSuggestions = (!editId && !custDismissed && !custExactApplied && (custNameQ.length >= 2 || custPhoneQ.length >= 3))
    ? customers.filter((c) => c.brand_id === brandId).filter((c) => {
        const cn = foldSearchText((c.name || '').trim());
        const cp = (c.phone || '').replace(/\s/g, '');
        const nameHit = custNameQ.length >= 2 && cn.includes(custNameQ);
        const phoneHit = custPhoneQ.length >= 3 && cp.length > 0 && cp.includes(custPhoneQ);
        return nameHit || phoneHit;
      }).slice(0, 4)
    : [];

  const handleDownloadPDF = async () => {
    if (!printRef.current) return;
    if (attachmentsBusy) return alert('Çizimler yükleniyor. İşlemin bitmesini bekleyin.');
    if (!isFormValid) return alert('PDF oluşturmak için "Teklifi Hazırlayan" alanı zorunludur!');
    rememberPreparedBy(preparedBy);
    const source = printRef.current;
    const pushed: HTMLElement[] = [];
    const spacers: HTMLElement[] = [];
    const y = window.scrollY;
    const savedWidth = source.style.width;
    const savedMaxWidth = source.style.maxWidth;
    const savedMinWidth = source.style.minWidth;
    try {
      const html2canvas = (await import('html2canvas')).default;
      const { jsPDF } = await import('jspdf');
      window.scrollTo(0, 0);
      const width = source.offsetWidth;
      const height = source.scrollHeight;
      const marginX = 7;
      const marginTop = 7;
      const innerW = 196;
      const pageCssHeight = width * ((297 - marginTop * 2) / innerW);
      source.querySelectorAll<HTMLImageElement>('img[data-pdf-photo]').forEach((img) => {
        const box = Number(img.getAttribute('data-pdf-photo')) || 0;
        const nw = img.naturalWidth;
        const nh = img.naturalHeight;
        if (!box || !nw || !nh) return;
        const fit = Math.min(box / nw, box / nh);
        img.setAttribute('data-pdf-fitw', String(Math.max(1, Math.round(nw * fit))));
        img.setAttribute('data-pdf-fith', String(Math.max(1, Math.round(nh * fit))));
      });
      const pushClearOfPageEnd = () => {
        const blocks = Array.from(source.querySelectorAll<HTMLElement>('.pdf-row, .print-keep')).filter(
          (node) => !node.parentElement?.closest('.pdf-row, .print-keep')
        );
        const gap = 8;
        blocks.forEach((node) => {
          const rootTop = source.getBoundingClientRect().top;
          const parts = node.tagName === 'TR'
            ? Array.from(node.children).filter((el): el is HTMLElement => el instanceof HTMLElement)
            : [node];
          const rects = parts.map((el) => el.getBoundingClientRect());
          const top = Math.min(...rects.map((rect) => rect.top)) - rootTop;
          const bottom = Math.max(...rects.map((rect) => rect.bottom)) - rootTop;
          const height = bottom - top;
          if (height <= 0 || height >= pageCssHeight - gap) return;
          const pageStart = Math.floor(top / pageCssHeight) * pageCssHeight;
          const pageEnd = pageStart + pageCssHeight;
          if (top + height <= pageEnd - gap || top <= pageStart + 4) return;
          const shift = pageEnd - top + 1;
          if (node.tagName === 'TR' && node.parentElement) {
            const existing = node.previousElementSibling instanceof HTMLTableRowElement && node.previousElementSibling.classList.contains('pdf-page-gap')
              ? node.previousElementSibling
              : null;
            const table = node.closest('table') as HTMLElement | null;
            const extraSpacing = !existing && table?.style.borderCollapse === 'separate' ? 10 : 0;
            const add = Math.max(1, Math.ceil(shift - extraSpacing));
            let row = existing;
            if (!row) {
              row = document.createElement('tr');
              row.className = 'pdf-page-gap';
              const cell = document.createElement('td');
              const span = Array.from(node.children).reduce((sum, child) => sum + ((child as HTMLTableCellElement).colSpan || 1), 0);
              cell.colSpan = Math.max(1, span);
              cell.style.padding = '0';
              cell.style.border = 'none';
              cell.style.background = 'transparent';
              cell.style.lineHeight = '0';
              cell.style.fontSize = '0';
              row.appendChild(cell);
              node.parentElement.insertBefore(row, node);
              spacers.push(row);
            }
            const cell = row.querySelector('td');
            const already = Number(row.dataset.pdfPush || 0);
            const next = already + add;
            row.dataset.pdfPush = String(next);
            if (cell) cell.style.height = `${next}px`;
            return;
          }
          const current = parseFloat(node.style.marginTop || '0') || 0;
          const already = Number(node.dataset.pdfPush || 0);
          node.dataset.pdfPush = String(already + shift);
          node.style.marginTop = `${current + shift}px`;
          if (!pushed.includes(node)) pushed.push(node);
        });
      };
      pushClearOfPageEnd();
      pushClearOfPageEnd();
      pushClearOfPageEnd();
      const captureHeight = source.scrollHeight + 24;
      const headRow = source.querySelector('table.pdf-list-head tr');
      if (headRow) {
        const widths = Array.from(headRow.children).map((cell) => Math.round((cell as HTMLElement).getBoundingClientRect().width));
        const tableW = Math.round((headRow.closest('table') as HTMLElement).getBoundingClientRect().width);
        source.querySelectorAll<HTMLTableElement>('table.pdf-list').forEach((table) => {
          table.setAttribute('data-pdf-table-w', String(tableW));
          table.querySelectorAll('tr').forEach((row) => {
            const cells = Array.from(row.children).filter((cell) => (cell as HTMLTableCellElement).colSpan <= 1);
            cells.forEach((cell, i) => {
              if (widths[i]) (cell as HTMLElement).setAttribute('data-pdf-w', String(widths[i]));
            });
          });
        });
      }
      const canvas = await html2canvas(source, {
        scale: 3,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        scrollX: 0,
        scrollY: 0,
        windowWidth: Math.max(document.documentElement.clientWidth, width),
        windowHeight: Math.max(document.documentElement.clientHeight, captureHeight),
        width,
        height: captureHeight,
        onclone: (doc: Document) => {
          const el = doc.querySelector('.page-container') as HTMLElement | null;
          if (!el) return;
          el.style.boxShadow = 'none';
          el.style.borderRadius = '0';
          el.style.margin = '0';
          el.style.width = `${width}px`;
          el.style.minWidth = `${width}px`;
          el.style.maxWidth = `${width}px`;
          el.style.overflow = 'visible';
          doc.querySelectorAll<HTMLElement>('table.print-keep').forEach((table) => {
            table.style.overflow = 'visible';
          });
          doc.querySelectorAll<HTMLElement>('[data-mut-footer-stripe]').forEach((bar) => {
            bar.style.display = 'block';
            bar.style.width = '100%';
            bar.style.height = '8px';
            bar.style.minHeight = '8px';
            bar.style.backgroundColor = '#f97316';
            bar.style.backgroundImage = 'none';
            const box = bar.parentElement;
            if (!box) return;
            box.style.overflow = 'visible';
            box.style.backgroundImage = 'none';
            box.style.backgroundColor = '#fdfaf7';
          });
          doc.querySelectorAll('img').forEach((img) => {
            const node = img as HTMLImageElement;
            node.style.breakInside = 'auto';
            node.style.pageBreakInside = 'auto';
            if (node.hasAttribute('data-mutpro-quote-logo')) {
              node.style.height = `${MUTPRO_QUOTE_LOGO_HEIGHT}px`;
              node.style.width = `${MUTPRO_QUOTE_LOGO_WIDTH}px`;
              node.style.maxHeight = `${MUTPRO_QUOTE_LOGO_HEIGHT}px`;
              node.style.maxWidth = `${MUTPRO_QUOTE_LOGO_WIDTH}px`;
            }
            if (node.src.includes('myikas.com')) {
              node.style.height = '52px';
              node.style.maxHeight = '52px';
              node.style.maxWidth = '110px';
              node.style.objectFit = 'contain';
            }
            const photo = node.getAttribute('data-pdf-photo');
            if (photo) {
              const box = Number(photo) || 0;
              const fitW = Number(node.getAttribute('data-pdf-fitw')) || box;
              const fitH = Number(node.getAttribute('data-pdf-fith')) || box;
              node.setAttribute('width', String(fitW));
              node.setAttribute('height', String(fitH));
              node.style.width = `${fitW}px`;
              node.style.height = `${fitH}px`;
              node.style.maxWidth = `${fitW}px`;
              node.style.maxHeight = `${fitH}px`;
              node.style.objectFit = 'contain';
              node.style.display = 'block';
              const closestFrame = node.closest('.pdf-photo-frame') as HTMLElement | null;
              const frame = closestFrame || (node.parentElement && node.parentElement.tagName !== 'TD' ? node.parentElement : null);
              if (frame && box) {
                const left = Math.max(0, (box - fitW) / 2);
                const top = Math.max(0, (box - fitH) / 2);
                frame.style.position = 'relative';
                frame.style.width = `${box}px`;
                frame.style.height = `${box}px`;
                frame.style.maxWidth = `${box}px`;
                frame.style.maxHeight = `${box}px`;
                frame.style.overflow = 'hidden';
                frame.style.display = 'block';
                frame.style.boxSizing = 'border-box';
                node.style.position = 'absolute';
                node.style.left = `${left}px`;
                node.style.top = `${top}px`;
              }
            }
          });
          const liveStripes = Array.from(source.querySelectorAll<HTMLElement>('[data-row-stripe]'));
          doc.querySelectorAll<HTMLElement>('[data-row-stripe]').forEach((stripe, i) => {
            const h = liveStripes[i]?.parentElement?.offsetHeight || stripe.parentElement?.offsetHeight || 0;
            if (!h) return;
            stripe.style.top = '0px';
            stripe.style.bottom = 'auto';
            stripe.style.left = '0px';
            stripe.style.width = '3px';
            stripe.style.height = `${h}px`;
            stripe.style.zIndex = '2';
            stripe.style.backgroundColor = '#f97316';
          });
          doc.querySelectorAll<HTMLTableElement>('table.pdf-list').forEach((table) => {
            const tableW = table.getAttribute('data-pdf-table-w');
            table.style.tableLayout = 'fixed';
            if (table.style.borderCollapse !== 'separate') table.style.borderCollapse = 'collapse';
            if (tableW) {
              table.style.width = `${tableW}px`;
              table.style.maxWidth = `${tableW}px`;
            }
          });
          doc.querySelectorAll<HTMLElement>('[data-pdf-w]').forEach((cell) => {
            const w = cell.getAttribute('data-pdf-w');
            if (!w) return;
            cell.style.boxSizing = 'border-box';
            cell.style.width = `${w}px`;
            cell.style.maxWidth = `${w}px`;
            if (!cell.style.verticalAlign) cell.style.verticalAlign = 'middle';
          });
          doc.querySelectorAll<HTMLElement>('table.pdf-list-head th').forEach((cell) => {
            const align = cell.getAttribute('data-pdf-align');
            if (align) cell.style.textAlign = align;
          });
          const liveListRows = Array.from(source.querySelectorAll<HTMLTableRowElement>('table.pdf-list tbody tr'));
          doc.querySelectorAll<HTMLTableRowElement>('table.pdf-list tbody tr').forEach((cloneRow, rowIndex) => {
            const liveRow = liveListRows[rowIndex];
            if (!liveRow) return;
            const liveCells = Array.from(liveRow.children) as HTMLTableCellElement[];
            const cloneCells = Array.from(cloneRow.children) as HTMLTableCellElement[];
            if (liveCells.some((cell) => cell.colSpan > 1)) return;
            liveCells.forEach((liveCell, cellIndex) => {
              const cloneCell = cloneCells[cellIndex];
              if (!cloneCell) return;
              const cellRect = liveCell.getBoundingClientRect();
              const range = source.ownerDocument.createRange();
              range.selectNodeContents(liveCell);
              const contentRect = range.getBoundingClientRect();
              range.detach?.();
              if (!contentRect.height || !cellRect.height) return;
              const padTop = Math.max(0, contentRect.top - cellRect.top);
              const padBottom = Math.max(0, cellRect.bottom - contentRect.bottom);
              cloneCell.style.verticalAlign = 'top';
              cloneCell.style.paddingTop = `${padTop}px`;
              cloneCell.style.paddingBottom = `${padBottom}px`;
            });
          });
          doc.querySelectorAll<HTMLTableElement>('table.pdf-catalog').forEach((table) => {
            const col = table.querySelector('col');
            const colW = col ? parseFloat(col.style.width || '0') : 0;
            table.style.tableLayout = 'fixed';
            table.style.width = '100%';
            const cell = table.querySelector('td');
            if (cell && colW) {
              (cell as HTMLElement).style.width = `${colW}px`;
              (cell as HTMLElement).style.maxWidth = `${colW}px`;
              (cell as HTMLElement).style.overflow = 'hidden';
            }
          });
        },
      });
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      const sliceH = Math.floor(pageCssHeight * (canvas.width / width));
      const pageCanvas = document.createElement('canvas');
      const ctx = pageCanvas.getContext('2d');
      const srcCtx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      pageCanvas.width = canvas.width;
      ctx.imageSmoothingEnabled = false;
      const paintScale = canvas.width / width;
      const hangingRule = (startY: number) => {
        if (!srcCtx) return 0;
        const scan = Math.min(Math.round(paintScale * 28), canvas.height - startY);
        if (scan < 2) return 0;
        let pixels: Uint8ClampedArray;
        try {
          pixels = srcCtx.getImageData(0, startY, canvas.width, scan).data;
        } catch {
          return 0;
        }
        let ruleStart = -1;
        let ruleEnd = -1;
        for (let y = 0; y < scan; y++) {
          let peach = 0;
          let samples = 0;
          for (let x = 0; x < canvas.width; x += 2) {
            const i = (y * canvas.width + x) * 4;
            const r = pixels[i];
            const g = pixels[i + 1];
            const b = pixels[i + 2];
            samples++;
            if (r > 230 && g > 165 && g < 235 && b > 120 && b < 215 && r > g && g > b) peach++;
          }
          if (samples && peach / samples > 0.28) {
            if (ruleStart < 0) ruleStart = y;
            ruleEnd = y;
          } else if (ruleStart >= 0 && y > ruleStart + Math.max(2, Math.round(paintScale))) {
            break;
          }
        }
        if (ruleStart < 0 || ruleStart > Math.round(paintScale * 22)) return 0;
        return ruleEnd + 1;
      };
      let offset = 0;
      let page = 0;
      while (offset < canvas.height - 1) {
        let h = Math.min(sliceH, canvas.height - offset);
        if (offset + h < canvas.height - 1) {
          const hang = hangingRule(offset + h);
          if (hang > 0) h = Math.min(canvas.height - offset, h + hang);
        }
        pageCanvas.height = h;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, h);
        ctx.drawImage(canvas, 0, offset, canvas.width, h, 0, 0, canvas.width, h);
        if (page) pdf.addPage();
        const pageMm = (h / canvas.width) * innerW;
        pdf.addImage(pageCanvas.toDataURL('image/jpeg', 0.92), 'JPEG', marginX, marginTop, innerW, pageMm);
        offset += h;
        page += 1;
      }

      const attachmentPages = attachmentPagesRef.current?.querySelectorAll<HTMLElement>('.quote-attachment-page') ?? [];
      for (const section of Array.from(attachmentPages)) {
        const appendix = await html2canvas(section, { scale: 3, backgroundColor: '#ffffff', logging: false });
        const scale = Math.min(innerW / appendix.width, 279 / appendix.height);
        const appendixWidth = appendix.width * scale;
        pdf.addPage();
        pdf.addImage(appendix.toDataURL('image/jpeg', 0.92), 'JPEG', (210 - appendixWidth) / 2, marginTop, appendixWidth, appendix.height * scale);
      }

      pdf.save(`${proposalNo}_${projectName || 'Teklif'}.pdf`);

      if (editId) {
        const current = buildSavedProposal(editId, proposalNo, 'sent');
        await updateProposal(editId, { ...current, id: editId, proposal_no: proposalNo, proposal_date: proposalDate, items, status: 'sent' });
      } else {
        await addProposal(buildSavedProposal(`${Date.now()}`, proposalNo, 'sent'));
      }
      await draft.saved();
    } catch {
      alert('PDF oluşturulurken hata oluştu.');
    } finally {
      pushed.forEach((node) => {
        const shift = Number(node.dataset.pdfPush || 0);
        const current = parseFloat(node.style.marginTop || '0') || 0;
        const next = current - shift;
        node.style.marginTop = next > 0.5 ? `${next}px` : '';
        delete node.dataset.pdfPush;
      });
      spacers.forEach((node) => node.remove());
      source.style.width = savedWidth;
      source.style.maxWidth = savedMaxWidth;
      source.style.minWidth = savedMinWidth;
      window.scrollTo(0, y);
    }
  };

  const handleDownloadExcel = async () => {
    if (!isFormValid) return alert('Excel için "Teklifi Hazırlayan" alanı zorunludur!');
    rememberPreparedBy(preparedBy);
    if (excelBusy) return;
    setExcelBusy(true);
    try {
      await downloadProposalExcel({
        brand,
        isBlankBrand,
        customHeaderName,
        title: proposalTitle,
        proposalNo,
        proposalDate,
        validityDate: isoToTrDate(validityDate),
        projectName,
        customerName,
        customerPhone,
        customerCity,
        customerAddress,
        preparedBy: preparedBy.trim(),
        items,
        currency,
        convert: convertCurrency,
        hidePrices: globalHidePrices,
        showVat: showVAT,
        kdvRate: KDV_RATE,
        discountMode,
        discountValue,
        shippingCostTry: shippingCost,
        installmentCount: installment,
        paidAmountTry: paidAmount,
        paymentTypeLabel: paymentType ? PAYMENT_TYPES[paymentType] : '',
        payments: payments.filter((payment) => payment.amount > 0).map((payment) => ({
          dateLabel: /^\d{4}-\d{2}-\d{2}$/.test(payment.date) ? isoToTrDate(payment.date) : '',
          typeLabel: payment.type ? PAYMENT_TYPES[payment.type] : '',
          amountTry: payment.amount,
        })),
        conditions,
        automaticConditions,
        showIban,
        selectedIban,
        eurRate,
        usdRate,
        gbpRate,
      });
    } catch (err) {
      console.error(err);
      alert('Excel oluşturulurken hata oluştu.');
    } finally {
      setExcelBusy(false);
    }
  };

  const handleDownloadJSON = () => {
    const data = {
      id: editId || Date.now().toString(),
      brand_id: brandId,
      proposal_no: proposalNo,
      proposal_date: proposalDate,
      project_name: projectName,
      project_terms: readProposalProjectTerms(projectTerms),
      customer_name: customerName,
      customer_phone: customerPhone,
      customer_city: customerCity,
      customer_address: customerAddress,
      prepared_by: preparedBy.trim(),
      items,
      attachments,
      discount_value: discountAmount,
      discount_type: discountMode,
      discount_percent: discountMode === 'percent' ? discountValue : undefined,
      paid_amount: paidAmount,
      payment_type: paymentType,
      payments,
      currency,
      include_vat: showVAT,
      conditions,
      global_hide_prices: globalHidePrices,
      status: 'sent',
      total: finalTotal,
      custom_header_name: isBlankBrand ? customHeaderName.trim() : undefined,
      custom_header_logo: isBlankBrand ? customHeaderLogo : undefined,
      show_stamp: showStamp,
      ...fxSnapshot,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proposalNo}_${projectName || 'Teklif'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const previewTotalsTable = (
              <>
              <table className={isMutproLook ? 'mut-totals' : undefined} style={{ width: isMutproLook ? 'auto' : '100%', marginLeft: isMutproLook ? 'auto' : undefined, borderCollapse: 'collapse', fontSize: isMutproLook ? '13px' : '14px', fontVariantNumeric: 'tabular-nums' }}>
                <tbody>
                  <tr>
                    <td style={{ padding: isMutproLook ? '4px 14px 4px 0' : '3px 16px 3px 0', color: '#4b5563', whiteSpace: 'nowrap' }}>{isMutproLook ? 'Ara Toplam (KDV Hariç)' : 'Ara Toplam (KDV Hariç):'}</td>
                    <td style={{ padding: isMutproLook ? '4px 0' : '3px 0', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600, color: isMutproLook ? mutNavy : undefined }}>{formatCurrency(viewSubTotal, sym)}</td>
                  </tr>
                  {discountAmount > 0 && (
                    <tr style={{ color: '#dc2626' }}>
                      <td style={{ padding: '3px 16px 3px 0' }}>İndirim{discountMode === 'percent' ? ` (%${discountValue})` : ''}{isMutproLook ? '' : ':'}</td>
                      <td style={{ padding: '3px 0', textAlign: 'right', whiteSpace: 'nowrap' }}>-{formatCurrency(viewDiscount, sym)}</td>
                    </tr>
                  )}
                  {discountAmount > 0 && (
                    <tr>
                      <td style={{ padding: '6px 16px 3px 0', borderTop: `1px solid ${isMutproLook ? '#e7dfd6' : '#e5e7eb'}`, color: '#4b5563' }}>{isMutproLook ? 'İndirimli Toplam' : 'İndirimli Toplam:'}</td>
                      <td style={{ padding: '6px 0 3px', borderTop: `1px solid ${isMutproLook ? '#e7dfd6' : '#e5e7eb'}`, textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600 }}>{formatCurrency(viewDiscounted, sym)}</td>
                    </tr>
                  )}
                  {showVAT && (
                    <tr>
                      <td style={{ padding: isMutproLook ? '4px 14px 4px 0' : '3px 16px 3px 0', color: '#4b5563', whiteSpace: 'nowrap' }}>{isMutproLook ? 'KDV (%20)' : 'KDV (%20):'}</td>
                      <td style={{ padding: isMutproLook ? '4px 0' : '3px 0', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: isMutproLook ? 600 : undefined, color: isMutproLook ? mutNavy : undefined }}>{formatCurrency(viewKdv, sym)}</td>
                    </tr>
                  )}
                  {shippingCost > 0 && (
                    <tr>
                      <td style={{ padding: '3px 16px 3px 0', color: '#4b5563' }}>{isMutproLook ? 'Kargo / Taşıma Bedeli' : 'Kargo / Taşıma Bedeli:'}</td>
                      <td style={{ padding: '3px 0', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: isMutproLook ? 600 : undefined, color: isMutproLook ? mutNavy : undefined }}>{formatCurrency(viewShip, sym)}</td>
                    </tr>
                  )}
                  {installment > 0 && (
                    <tr style={{ color: '#ea580c' }}>
                      <td style={{ padding: '3px 16px 3px 0' }}>Taksit Farkı ({installment} taksit, %{installment * 3}){isMutproLook ? '' : ':'}</td>
                      <td style={{ padding: '3px 0', textAlign: 'right', whiteSpace: 'nowrap' }}>+{formatCurrency(viewInstall, sym)}</td>
                    </tr>
                  )}
                  <tr aria-hidden>
                    <td colSpan={2} style={isMutproLook ? { padding: 0, height: '8px', borderBottom: '1px solid #e7dfd6', fontSize: 0, lineHeight: 0, color: 'transparent' } : { height: '16px', padding: 0, borderBottom: '2px solid #1f2937', lineHeight: '16px', fontSize: '12px', color: 'transparent' }}>{isMutproLook ? '' : '.'}</td>
                  </tr>
                  <tr style={{ color: isMutproLook ? mutNavy : undefined }}>
                    <td style={{ padding: isMutproLook ? '8px 14px 2px 0' : '12px 16px 3px 0', fontSize: isMutproLook ? '15px' : '18px', fontWeight: isMutproLook ? 700 : 800, whiteSpace: 'nowrap' }}>{isMutproLook ? 'Genel Toplam' : 'GENEL TOPLAM:'}</td>
                    <td style={{ padding: isMutproLook ? '8px 0 2px' : '12px 0 3px', textAlign: 'right', whiteSpace: 'nowrap', fontSize: '18px', fontWeight: isMutproLook ? 700 : 800 }}>{formatCurrency(viewFinal, sym)}</td>
                  </tr>
                  {!isMutproLook && (
                  <tr>
                    <td colSpan={2} style={{ padding: '2px 0 0', textAlign: 'right', fontSize: '12px', fontStyle: 'italic', color: '#6b7280' }}>{numberToText(viewFinal, currency)}</td>
                  </tr>
                  )}
                  {!isMutproLook && totalEquivalents.length > 0 && (
                    <tr>
                      <td colSpan={2} style={{ padding: '6px 0 0', textAlign: 'right', fontSize: '11px', color: '#6b7280', whiteSpace: 'nowrap' }}>
                        {totalEquivalents.map((c, i) => (
                          <span key={c.code}>
                            {i > 0 && <span style={{ color: '#d1d5db' }}> | </span>}
                            {formatCurrency(c.amount, getCurrencySymbol(c.code))}
                          </span>
                        ))}
                      </td>
                    </tr>
                  )}
                  {payments.filter((payment) => payment.amount > 0).map((payment) => {
                    const dateLabel = /^\d{4}-\d{2}-\d{2}$/.test(payment.date) ? isoToTrDate(payment.date) : '';
                    const typeLabel = payment.type ? PAYMENT_TYPES[payment.type] : '';
                    return (
                      <tr key={payment.id} style={{ color: '#047857' }}>
                        <td style={{ padding: '4px 16px 3px 0' }}>Ödeme{dateLabel ? ` ${dateLabel}` : ''}{typeLabel ? ` · ${typeLabel}` : ''}</td>
                        <td style={{ padding: '4px 0 3px', textAlign: 'right', whiteSpace: 'nowrap' }}>-{formatCurrency(convertCurrency(payment.amount), sym)}</td>
                      </tr>
                    );
                  })}
                  {paidAmount > 0 && (
                    <tr style={{ color: remainingAmount > 0.009 ? '#ea580c' : '#047857', fontWeight: 700 }}>
                      <td style={{ padding: '3px 16px 3px 0' }}>{isMutproLook ? 'Kalan' : 'Kalan:'}</td>
                      <td style={{ padding: '3px 0', textAlign: 'right', whiteSpace: 'nowrap' }}>{formatCurrency(Math.max(0, viewRemaining), sym)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
              {isMutproLook && (
                <div>
                  <div style={{ marginTop: '14px', textAlign: 'right', fontSize: '12px', fontStyle: 'italic', color: '#6b7280', lineHeight: 1.35, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{numberToText(viewFinal, currency)}</div>
                  {totalEquivalents.length > 0 && (
                    <div style={{ marginTop: '6px', textAlign: 'right', fontSize: '11px', color: '#6b7280' }}>
                      {totalEquivalents.map((c, i) => (
                        <span key={c.code}>
                          {i > 0 && <span style={{ color: '#d1d5db' }}> | </span>}
                          {formatCurrency(c.amount, getCurrencySymbol(c.code))}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
              </>
  );

  const previewTotalsInner = !globalHidePrices ? previewTotalsTable : null;

  const previewStamp = showStamp ? (
                <img
                  src="/stamps/inoks-kase.png"
                  alt="Kaşe"
                  className="print-keep ml-auto"
                  style={{ width: 210, height: 'auto', mixBlendMode: 'multiply' }}
                  crossOrigin="anonymous"
                />
  ) : null;

  const previewProjectTerms = projectTerms.delivery_time?.trim() ? (
    <dl aria-label="Teslim" className="mt-2 space-y-1 text-xs leading-snug text-gray-600">
      <div><dt className="inline font-semibold">Teslim süresi:</dt>{' '}<dd className="inline break-words">{projectTerms.delivery_time.trim()}</dd></div>
    </dl>
  ) : null;

  const automaticConditionList = automaticConditions.length > 0 && (
    <div aria-label="Otomatik teklif şartları" style={{ textAlign: 'left' }}>
      {automaticConditions.map((line) => (
        <div key={line} style={{ textAlign: 'left', lineHeight: 1.45 }}>• {line}</div>
      ))}
    </div>
  );

  const resume = draft.choose(form => {
    restoredDraft.current = true;
    setIsLoaded(true);
    clearUndo();
    setPendingLastQuote(null);
    setProposalNo(form.proposalNo);
    setProposalDate(form.proposalDate);
    setProjectName(form.projectName);
    setProjectTerms(form.projectTerms);
    setCustomerName(form.customerName);
    setCustomerPhone(form.customerPhone);
    setCustomerCity(form.customerCity);
    setCustomerAddress(form.customerAddress);
    setItems(form.items);
    setAttachments(form.attachments);
    setCurrency(form.currency);
    setEurRate(form.eurRate);
    setUsdRate(form.usdRate);
    setGbpRate(form.gbpRate);
    setDiscountValue(form.discountValue);
    setDiscountMode(form.discountMode);
    setShippingCost(form.shippingCost);
    setRoundTarget(form.roundTarget);
    setPayments(form.payments);
    setShowVAT(form.showVAT);
    setPreparedBy(form.preparedBy);
    setPreparedByCustom(form.preparedByCustom);
    setConditions(form.conditions);
    setCustomHeaderName(form.customHeaderName);
    setCustomHeaderLogo(form.customHeaderLogo);
    setNewItem(form.newItem);
    setProductSearch(form.productSearch);
    setNewPriceList(form.newPriceList);
    setNewPriceDiscount(form.newPriceDiscount);
    setNewCostList(form.newCostList);
    setNewCostDiscount(form.newCostDiscount);
    setNewProductCurrency(form.newProductCurrency);
  });
  if (resume) return resume;

  if (isPrintMode) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="no-print mb-4 p-2 bg-white rounded-xl border shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button onClick={() => setIsPrintMode(false)} className="h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 text-gray-600 hover:bg-gray-100 transition"><ArrowLeft className="w-3.5 h-3.5" /> Geri</button>
              <button
                onClick={() => setViewMode(viewMode === 'liste' ? 'katalog' : 'liste')}
                className={`h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition ${viewMode === 'katalog' ? 'bg-green-600 text-white' : 'bg-gray-700 text-white'}`}
              >
                {viewMode === 'liste' ? <><List className="w-3.5 h-3.5" /> Liste</> : <><LayoutGrid className="w-3.5 h-3.5" /> Katalog</>}
              </button>
              <select value={proposalTitle} onChange={(e) => {
                const document_type = e.target.value === 'PROFORMA FATURA' ? 'proforma' : 'quote';
                setProjectTerms(current => ({ ...current, document_type }));
              }} className="h-8 px-2 rounded-lg text-xs font-bold border border-gray-300 bg-white text-gray-700">
                <option value="FİYAT TEKLİFİ">Fiyat Teklifi</option>
                <option value="PROFORMA FATURA">Proforma Fatura</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button onClick={handlePrint} className="h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 bg-gray-800 text-white hover:bg-gray-900 transition"><Printer className="w-3.5 h-3.5" /> Yazdır</button>
              <button onClick={createSevkIrsaliyesi} className="h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 bg-rose-700 text-white hover:bg-rose-800 transition" title="Teklifteki ürünlerden sevk irsaliyesi"><ClipboardList className="w-3.5 h-3.5" /> Sevk İrsaliyesi</button>
              <button onClick={handleDownloadPDF} disabled={!isFormValid} className={`h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition ${isFormValid ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-gray-300 text-gray-500 cursor-not-allowed'}`}><FileDown className="w-3.5 h-3.5" /> PDF</button>
              <button onClick={handleDownloadExcel} disabled={!isFormValid || excelBusy} className={`h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition ${isFormValid && !excelBusy ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-gray-300 text-gray-500 cursor-not-allowed'}`} title="Müşteriye gönderilebilir, düzenlenebilir Excel"><FileSpreadsheet className="w-3.5 h-3.5" /> {excelBusy ? '…' : 'Excel'}</button>
              <button onClick={handleDownloadJSON} className="h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 bg-orange-500 text-white hover:bg-orange-600 transition"><FileDown className="w-3.5 h-3.5" /> JSON</button>
              {editId && (
                <button onClick={handleRevise} disabled={!isFormValid} className={`h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition ${isFormValid ? 'bg-amber-600 text-white hover:bg-amber-700' : 'bg-gray-300 text-gray-500 cursor-not-allowed'}`}><Copy className="w-3.5 h-3.5" /> Revize</button>
              )}
              <button onClick={handleSave} disabled={!isFormValid} className={`h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition ${isFormValid ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-gray-300 text-gray-500 cursor-not-allowed'}`}><Save className="w-3.5 h-3.5" /> Kaydet</button>
              {!isFormValid && <span className="text-[11px] text-red-500 inline-flex items-center gap-1"><AlertCircle className="w-3 h-3" /> Hazırlayan gerekli</span>}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto -mx-1 sm:mx-0 print:overflow-visible">
        <div ref={printRef} className="bg-white p-4 sm:p-6 rounded-xl shadow-lg page-container min-w-[720px]">
          {/* Header */}
          {isMutproLook ? (
            <div style={{ marginBottom: '14px' }}>
              <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' }}>
                <colgroup>
                  <col />
                  <col style={{ width: '24px' }} />
                  <col />
                </colgroup>
                <tbody>
                  <tr>
                    <td style={{ verticalAlign: 'top', padding: 0 }}>
                      <img
                        src={brand.logo}
                        alt={brand.name}
                        data-mutpro-quote-logo=""
                        width={MUTPRO_QUOTE_LOGO_WIDTH}
                        height={MUTPRO_QUOTE_LOGO_HEIGHT}
                        style={{ objectFit: 'contain', objectPosition: 'left top', display: 'block' }}
                        crossOrigin="anonymous"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                      />
                    </td>
                    <td style={{ padding: 0 }} />
                    <td style={{ verticalAlign: 'top', padding: '22px 0 0', textAlign: 'right' }}>
                      <div style={{ margin: '0 -0.06em 0 0', fontSize: '15px', fontWeight: 800, letterSpacing: '0.06em', color: mutNavy, lineHeight: 1 }}>{proposalTitle}</div>
                      <div style={{ marginTop: '3px', fontSize: '16px', fontWeight: 700, color: mutNavy, lineHeight: 1 }}>{proposalNo}</div>
                    </td>
                  </tr>
                </tbody>
              </table>
              <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0, marginTop: '6px' }}>
                <colgroup>
                  <col />
                  <col style={{ width: '24px' }} />
                  <col />
                </colgroup>
                <tbody>
                  <tr>
                    <td style={{ verticalAlign: 'top', padding: 0 }}>
                      <div style={{ fontSize: '13px', lineHeight: 1.55, color: '#4b5563' }}>
                        {(brand.phone || brand.email) && <div>{[brand.phone, brand.email].filter(Boolean).join(' • ')}</div>}
                        {brand.website && <div style={{ marginTop: '2px', fontWeight: 700, color: mutNavy }}>{brand.website}</div>}
                      </div>
                    </td>
                    <td style={{ padding: 0 }} />
                    <td style={{ verticalAlign: 'top', padding: 0, textAlign: 'right' }}>
                      <table style={{ display: 'inline-table', width: 'auto', borderCollapse: 'collapse', textAlign: 'left' }}>
                        <tbody>
                          <tr>
                            {[
                              ['TARİH', proposalDate],
                              ['GEÇERLİLİK', isoToTrDate(validityDate)],
                              ...(preparedBy ? [['HAZIRLAYAN', preparedBy] as [string, string]] : []),
                            ].map(([label, value], index, list) => (
                              <td key={label} style={{ padding: index === list.length - 1 ? 0 : '0 28px 0 0', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                                <div style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.14em', color: '#9ca3af', lineHeight: 1.2, marginRight: index === list.length - 1 ? '-0.14em' : 0 }}>{label}</div>
                                <div style={{ marginTop: '5px', fontSize: '14px', fontWeight: 700, color: mutNavy, lineHeight: 1.2 }}>{value}</div>
                              </td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
          <div style={{ marginBottom: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ maxWidth: '55%' }}>
                {isBlankBrand ? (
                  <div>
                    {customHeaderLogo ? (
                      <img src={customHeaderLogo} alt={customHeaderName || 'Logo'} style={{ maxHeight: '88px', maxWidth: '340px', width: 'auto', height: 'auto', objectFit: 'contain', display: 'block' }} crossOrigin="anonymous" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                    ) : null}
                    {customHeaderName.trim() ? (
                      <div style={{ fontSize: customHeaderLogo ? '18px' : '28px', fontWeight: 800, color: '#111827', marginTop: customHeaderLogo ? '8px' : 0, lineHeight: 1.15 }}>{customHeaderName.trim()}</div>
                    ) : null}
                  </div>
                ) : (
                  <img src={brand.logo} alt={brand.name} style={{ maxHeight: '88px', maxWidth: '340px', width: 'auto', height: 'auto', objectFit: 'contain', display: 'block' }} crossOrigin="anonymous" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                )}
              </div>
              <div style={{ textAlign: 'right', paddingTop: 0, marginTop: 0 }}>
                <h1 className="text-lg font-extrabold" style={{ margin: 0, padding: 0, lineHeight: 1, color: brand.accentColor }}>{proposalTitle}</h1>
                <div className="text-xs text-gray-600" style={{ marginTop: '6px' }}>
                  <div><span className="font-bold">Teklif No:</span> {proposalNo}</div>
                  <div><span className="font-bold">Tarih:</span> {proposalDate}</div>
                  <div><span className="font-bold">Geçerlilik Tarihi:</span> {isoToTrDate(validityDate)}</div>
                  {preparedBy && <div><span className="font-bold">Hazırlayan:</span> {preparedBy}</div>}
                </div>
              </div>
            </div>
            {!isBlankBrand && (brand.address.length > 0 || brand.phone || brand.email || brand.website) && (
            <div className="text-[10px] text-gray-500 leading-tight" style={{ marginTop: '6px' }}>
              {brand.address.map((line, i) => <div key={i}>{line}</div>)}
              {(brand.phone || brand.email) && <div>{[brand.phone, brand.email].filter(Boolean).join(' • ')}</div>}
              {brand.website && <div className="font-semibold">{brand.website}</div>}
            </div>
            )}
          </div>
          )}

          {/* Customer + Project */}
          <div className="grid grid-cols-2 gap-6 mb-4">
            <div className={isMutproLook ? '' : 'rounded-lg p-4 bg-gray-50'} style={isMutproLook ? { backgroundColor: mutCream, borderTop: `4px solid ${mutOrange}`, borderRadius: '8px', padding: '14px 16px 16px' } : undefined}>
              <h3 className={`text-xs font-extrabold mb-2 ${isMutproLook ? 'text-black' : 'text-gray-500'}`}>MÜŞTERİ BİLGİLERİ</h3>
              {customerName ? <div className="text-sm font-bold text-gray-900" dangerouslySetInnerHTML={{ __html: renderRichHtml(customerName) }} /> : <div className="text-sm font-bold text-gray-900">-</div>}
              {customerPhone && <div className="text-xs text-gray-600">{customerPhone}</div>}
              {customerCity && <div className="text-xs text-gray-600" style={{ whiteSpace: 'pre-line' }}>{customerCity}</div>}
              {customerAddress && <div className="text-xs text-gray-500 mt-1">{customerAddress}</div>}
            </div>
            <div className={isMutproLook ? '' : 'rounded-lg p-4 bg-gray-50'} style={isMutproLook ? { backgroundColor: mutCream, borderTop: `4px solid ${mutOrange}`, borderRadius: '8px', padding: '14px 16px 16px' } : undefined}>
              <h3 className={`text-xs font-extrabold mb-2 ${isMutproLook ? 'text-black' : 'text-gray-500'}`}>PROJE</h3>
              <div className="text-sm font-bold text-gray-900">{projectName || '-'}</div>
              {previewProjectTerms}
            </div>
          </div>

          {/* Items — Liste */}
          {items.length > 0 && viewMode === 'liste' && (
            <table className="pdf-list pdf-list-head w-full text-sm" style={{ width: '100%', tableLayout: 'fixed', borderCollapse: isMutproLook ? 'separate' : 'collapse', borderSpacing: 0, boxSizing: 'border-box' }}>
              <colgroup>
                <col style={{ width: '40px' }} />
                {!isCompactMode && <col style={{ width: `${listThumb + 24}px` }} />}
                <col />
                <col style={{ width: '56px' }} />
                {!globalHidePrices && <col style={{ width: '128px' }} />}
                {!globalHidePrices && <col style={{ width: '128px' }} />}
              </colgroup>
              <thead>
                <tr>
                  <th data-pdf-align="center" style={{ ...thStyle, textAlign: 'center' }} className={`${isMutproLook ? 'text-[12px]' : 'text-[11px] py-4'} font-extrabold px-3 text-center`}>#</th>
                  {!isCompactMode && <th data-pdf-align="center" style={{ ...thStyle, textAlign: 'center' }} className={`${isMutproLook ? 'text-[12px]' : 'text-[11px] py-4'} font-extrabold px-3 text-center`}>GÖRSEL</th>}
                  <th data-pdf-align={isMutproLook ? 'left' : 'center'} style={{ ...thStyle, textAlign: isMutproLook ? 'left' : 'center' }} className={`${isMutproLook ? 'text-[12px]' : 'text-[11px] py-4'} font-extrabold px-3 ${isMutproLook ? 'text-left' : 'text-center'}`}>ÜRÜN ADI / AÇIKLAMA (OPSİYONEL)</th>
                  <th data-pdf-align="center" style={{ ...thStyle, textAlign: 'center' }} className={`${isMutproLook ? 'text-[12px]' : 'text-[11px] py-4'} font-extrabold px-3 text-center`}>ADET</th>
                  {!globalHidePrices && <th data-pdf-align={isMutproLook ? 'right' : 'center'} style={{ ...thStyle, textAlign: isMutproLook ? 'right' : 'center' }} className={`${isMutproLook ? 'text-[12px]' : 'text-[11px] py-4'} font-extrabold px-3 ${isMutproLook ? 'text-right' : 'text-center'}`}>BİRİM FİYAT</th>}
                  {!globalHidePrices && <th data-pdf-align={isMutproLook ? 'right' : 'center'} style={{ ...thStyle, textAlign: isMutproLook ? 'right' : 'center' }} className={`${isMutproLook ? 'text-[12px]' : 'text-[11px] py-4'} font-extrabold px-3 ${isMutproLook ? 'text-right' : 'text-center'}`}>TOPLAM FİYAT</th>}
                </tr>
              </thead>
              <tbody>
                {(() => { let pIdx = 0; return items.map((item, idx) => {
                  if (item.type === 'section') {
                    const colCount = (!isCompactMode ? 1 : 0) + (!globalHidePrices ? 2 : 0) + 3;
                    return (
                      <tr key={item.id} className="pdf-row" style={{ borderBottom: `1px solid ${isMutproLook ? mutFrame : brand.tableBorderHex}`, backgroundColor: (isMutproLook ? mutOrange : brand.tableHeaderBgHex) + '22' }}>
                        <td colSpan={colCount} className="py-3 px-4 text-center font-bold text-sm tracking-wide" style={{ color: '#374151' }}>{item.name.toLocaleUpperCase('tr-TR')}</td>
                      </tr>
                    );
                  }
                  pIdx++;
                  const netUnitPrice = item.price * (1 - item.item_discount / 100);
                  const netLineTotal = item.total;
                  const isHidden = globalHidePrices || item.hide_price;
                  const thumb = listThumb;
                  const noteText = String(item.description || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').trim();
                  const hasNotes = noteText.length > 0;
                  const rowLine = isMutproLook ? `1px solid ${mutFrame}` : useRedRowLines ? `1px solid ${brand.accentColor}4d` : `1px solid ${brand.tableBorderHex}`;
                  const lineBg = isMutproLook ? { borderBottom: rowLine } : {};
                  return (
                    <tr key={item.id} className={`pdf-row ${item.shipped ? 'line-through opacity-50' : ''}`} style={{ borderBottom: isMutproLook ? undefined : rowLine, backgroundColor: '#ffffff', breakInside: 'avoid', pageBreakInside: 'avoid' }}>
                      <td className="py-5 px-3 text-center font-medium text-sm" style={{ verticalAlign: 'middle', ...lineBg }}>
                        {pIdx}
                      </td>
                      {!isCompactMode && (
                        <td className="py-4 px-3" style={{ verticalAlign: 'middle', ...lineBg }}>
                          <div style={{ width: `${thumb}px`, height: `${thumb}px`, margin: '0 auto', border: `1px solid ${isMutproLook ? mutFrame : '#e5e7eb'}`, borderRadius: isMutproLook ? '12px' : '4px', backgroundColor: '#fff', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>
                            {item.image ? (isMutproLook ? <FilledQuotePhoto src={item.image} size={thumb} /> : <img src={cafeMarktProxiedImage(item.image)} data-pdf-photo={thumb} width={thumb} height={thumb} crossOrigin="anonymous" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} style={{ width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'center', display: 'block' }} />) : <div style={{ width: '100%', height: '100%', backgroundColor: '#f3f4f6' }} />}
                          </div>
                        </td>
                      )}
                      <td className="py-5 px-3" style={{ verticalAlign: 'middle', ...lineBg }}>
                        {isMutproLook ? (
                          <>
                            <div className="font-semibold" style={{ fontSize: '15px', lineHeight: 1.35 }}>{item.name}</div>
                            {item.sku && <div style={{ marginTop: '3px', fontSize: '12px', lineHeight: 1.3, color: mutOrange }}>Ürün Kodu: {item.sku}</div>}
                            {hasNotes && <div className="mut-notes rich-content" style={{ marginTop: '8px' }}><div dangerouslySetInnerHTML={{ __html: renderRichHtml(item.description) }} /></div>}
                          </>
                        ) : (
                          <>
                            {item.sku && <div className="text-[10px] text-gray-400" style={{ marginBottom: '2px' }}>Ürün Kodu: {item.sku}</div>}
                            <div className="font-semibold text-sm">{item.name}</div>
                            {hasNotes && <div className="quote-notes rich-content" style={{ marginTop: '8px', paddingTop: '6px', borderTop: '1px solid #e5e7eb' }}><div style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.14em', color: '#9ca3af', marginBottom: '4px' }}>NOTLAR</div><div dangerouslySetInnerHTML={{ __html: renderRichHtml(item.description) }} /></div>}
                          </>
                        )}
                      </td>
                      <td className={`py-5 px-3 text-center font-semibold ${isMutproLook ? '' : 'text-sm'}`} style={{ verticalAlign: 'middle', ...lineBg, ...(isMutproLook ? { fontSize: '15px' } : {}) }}>{item.quantity}</td>
                      {!isHidden && <td className={`py-5 px-3 text-right font-bold ${isMutproLook ? '' : 'text-sm'}`} style={{ verticalAlign: 'middle', ...lineBg, ...(isMutproLook ? { fontSize: '15px' } : {}) }}>{formatCurrency(quoteUnitNet(item), sym)}</td>}
                      {!isHidden && <td className={`py-5 px-3 text-right font-bold ${isMutproLook ? '' : 'text-sm'}`} style={{ verticalAlign: 'middle', ...lineBg, ...(isMutproLook ? { fontSize: '15px' } : {}) }}>{formatCurrency(quoteLineNet(item), sym)}</td>}
                      {isHidden && !globalHidePrices && <td className="py-3 px-2 text-center text-gray-400" style={{ verticalAlign: 'middle', ...lineBg }}>-</td>}
                      {isHidden && !globalHidePrices && <td className="py-3 px-2 text-center text-gray-400" style={{ verticalAlign: 'middle', ...lineBg }}>-</td>}
                    </tr>
                  );
                }); })()}
              </tbody>
            </table>
          )}

          {/* Katalog — MutPro: ürün önde, numara görselde */}
          {items.length > 0 && viewMode === 'katalog' && isMutproLook && (
            <div style={{ width: '100%' }}>
              {(() => { let pIdx = 0; return items.map((item) => {
                if (item.type === 'section') {
                  return (
                    <div key={item.id} style={{ padding: '12px 16px', backgroundColor: mutCream, borderRadius: '6px', color: mutNavy, fontWeight: 700, fontSize: '12px', letterSpacing: '0.08em', textAlign: 'center', pageBreakInside: 'avoid' }}>{item.name.toLocaleUpperCase('tr-TR')}</div>
                  );
                }
                pIdx += 1;
                const netUnitPrice = item.price * (1 - item.item_discount / 100);
                const netLineTotal = item.total;
                const isHidden = globalHidePrices || item.hide_price;
                const no = String(pIdx).padStart(2, '0');
                const photoCol = catalogThumb + 28;
                return (
                  <table key={item.id} className={`pdf-catalog pdf-row print-keep ${item.shipped ? 'opacity-50 line-through' : ''}`} style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', marginBottom: '10px', pageBreakInside: 'avoid', breakInside: 'avoid' }}>
                    <colgroup>
                      <col style={{ width: `${photoCol}px` }} />
                      <col />
                    </colgroup>
                    <tbody>
                      <tr>
                        <td style={{ width: `${photoCol}px`, verticalAlign: 'middle', textAlign: 'center', backgroundColor: '#fff', borderRight: `1px solid ${mutRowLine}`, padding: '14px' }}>
                          <div className="pdf-photo-frame" style={{ position: 'relative', width: `${catalogThumb}px`, height: `${catalogThumb}px`, margin: '0 auto', overflow: 'hidden' }}>
                            {item.image ? <FilledQuotePhoto src={item.image} size={catalogThumb} /> : null}
                            <div style={{ position: 'absolute', left: 0, bottom: 0, backgroundColor: mutNavy, color: '#fff', fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', fontVariantNumeric: 'tabular-nums', padding: '3px 7px', borderRadius: '4px' }}>{no}</div>
                          </div>
                        </td>
                        <td style={{ verticalAlign: 'middle', backgroundColor: mutCream, padding: '14px 16px' }}>
                          <div className="font-bold text-base" style={{ color: mutNavy, lineHeight: 1.35 }}>{item.name}</div>
                          {item.sku && <div className="text-[11px] mt-1" style={{ color: mutOrange }}>Ürün Kodu: {item.sku}</div>}
                          {item.description && <div className="quote-notes rich-content" style={{ marginTop: '10px', paddingTop: '8px', borderTop: `1px solid ${mutHair}` }}><div style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.14em', color: '#9ca3af', marginBottom: '4px' }}>NOTLAR</div><div dangerouslySetInnerHTML={{ __html: renderRichHtml(item.description) }} /></div>}
                          <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: `1px solid ${mutHair}`, fontSize: '14px', color: '#6b7280', fontVariantNumeric: 'tabular-nums' }}>
                            {item.quantity} Adet{!isHidden ? ` × ${formatCurrency(quoteUnitNet(item), sym)}` : ''}
                            {!isHidden && <span style={{ float: 'right', fontSize: '18px', fontWeight: 800, color: mutNavy }}>{formatCurrency(quoteLineNet(item), sym)}</span>}
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                );
              }); })()}
            </div>
          )}

          {/* Katalog Görünüm — diğer markalar */}
          {items.length > 0 && viewMode === 'katalog' && !isMutproLook && (
            <div className="space-y-4">
              {(() => { let pIdx = 0; return items.map((item) => {
                if (item.type === 'section') {
                  return (
                    <div key={item.id} className="py-3 px-4 text-center font-bold text-sm tracking-wide text-gray-700 border-b-2" style={{ borderColor: brand.tableBorderHex, backgroundColor: brand.tableHeaderBgHex + '22', pageBreakInside: 'avoid' }}>{item.name.toLocaleUpperCase('tr-TR')}</div>
                  );
                }
                pIdx += 1;
                const netUnitPrice = item.price * (1 - item.item_discount / 100);
                const netLineTotal = item.total;
                const isHidden = globalHidePrices || item.hide_price;
                return (
                  <div key={item.id} className={`pdf-row print-keep flex gap-5 p-4 ${isMutproLook ? '' : 'rounded-xl border'} ${item.shipped ? 'opacity-50 line-through' : ''}`} style={{ border: isMutproLook ? `1px solid ${mutHair}` : undefined, borderRadius: isMutproLook ? '8px' : undefined, borderColor: isMutproLook ? mutHair : brand.tableBorderHex, pageBreakInside: 'avoid', breakInside: 'avoid' }}>
                    <div style={{ width: `${catalogThumb}px`, height: `${catalogThumb}px`, flexShrink: 0, border: isMutproLook ? `1px solid ${mutHair}` : '1px solid #e5e7eb', borderRadius: isMutproLook ? '6px' : '8px', backgroundColor: '#fff', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {item.image ? <img src={cafeMarktProxiedImage(item.image)} data-pdf-photo={catalogThumb} width={catalogThumb} height={catalogThumb} crossOrigin="anonymous" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} style={{ width: `${catalogThumb}px`, height: `${catalogThumb}px`, objectFit: 'contain', display: 'block' }} /> : <div style={{ width: '100%', height: '100%', backgroundColor: '#f3f4f6' }} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      {isMutproLook && <div style={{ fontSize: '11px', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: mutNavy, marginBottom: '4px' }}>{String(pIdx).padStart(2, '0')}</div>}
                      <div className="font-bold text-base" style={{ color: isMutproLook ? mutNavy : undefined }}>{item.name}</div>
                      {item.sku && <div className="text-xs text-gray-400 mt-0.5">Ürün Kodu: {item.sku}</div>}
                      {item.description && <div className="quote-notes rich-content" style={{ marginTop: '10px', paddingTop: '8px', borderTop: `1px solid ${isMutproLook ? mutHair : '#e5e7eb'}` }}><div style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.14em', color: '#9ca3af', marginBottom: '4px' }}>NOTLAR</div><div dangerouslySetInnerHTML={{ __html: renderRichHtml(item.description) }} /></div>}
                      <div className="mt-3 flex items-baseline gap-2">
                        <span className="text-sm text-gray-500">{item.quantity} Adet x {!isHidden ? formatCurrency(quoteUnitNet(item), sym) : '-'}</span>
                        {!isHidden && <span className="text-lg font-extrabold ml-auto" style={{ color: isMutproLook ? mutNavy : undefined }}>{formatCurrency(quoteLineNet(item), sym)}</span>}
                      </div>
                    </div>
                  </div>
                );
              }); })()}
            </div>
          )}

          <div style={{ marginTop: 20, paddingTop: 4 }}>
          {!isMutproLook && !globalHidePrices && (
            <div className="pdf-row print-keep" style={{ display: 'flex', justifyContent: 'flex-end', pageBreakInside: 'avoid', breakInside: 'avoid' }}>
              <table style={{ width: '24rem', marginLeft: 'auto', maxWidth: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  <tr>
                    <td style={{ padding: 0 }}>
                      {previewTotalsInner}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {showIban && (
            <div className="mt-5 border border-gray-200 rounded-lg p-4">
              <h4 className="font-bold text-gray-900 mb-3 text-xs">ÖDEME BİLGİLERİ</h4>
              <div className="space-y-3 text-xs">
                {(selectedIban === 0 || selectedIban === 1) && (
                  <div className="border-l-4 border-blue-500 pl-3">
                    <p className="font-bold text-gray-800">GÜÇLÜ REKLAM METAL ENDÜSTRİYEL TİCARET LİMİTED ŞİRKETİ</p>
                    <p className="font-mono text-gray-600 mt-0.5">TR43 0006 7010 0000 0011 6944 20</p>
                    <p className="text-gray-500">Yapı Kredi Bankası</p>
                  </div>
                )}
                {(selectedIban === 0 || selectedIban === 2) && (
                  <div className="border-l-4 border-green-500 pl-3">
                    <p className="font-bold text-gray-800">Buse Turancı</p>
                    <p className="font-mono text-gray-600 mt-0.5">TR37 0006 7010 0000 0021 0036 18</p>
                    <p className="text-gray-500">Yapı Kredi Bankası</p>
                  </div>
                )}
                {(selectedIban === 0 || selectedIban === 3) && (
                  <div className="border-l-4 border-orange-500 pl-3">
                    <p className="font-bold text-gray-800">GÜÇLÜ İNOKS ENDÜSTRİYEL MUTFAK SANAYİ VE TİCARET LİMİTED ŞİRKETİ</p>
                    <p className="font-mono text-gray-600 mt-0.5">TR57 0001 2001 8160 0010 1006 91</p>
                    <p className="text-gray-500">Halkbank</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {showStamp && (
            <div className="mt-5 flex justify-end">
              {previewStamp}
            </div>
          )}

          {isMutproLook ? (
            <div className="print-keep pdf-row" style={{ marginTop: '16px', backgroundColor: mutCream, border: '1px solid #f0e6dc', borderBottom: 'none', borderTopLeftRadius: '10px', borderTopRightRadius: '10px', overflow: 'visible', pageBreakInside: 'avoid', breakInside: 'avoid' }}>
            <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0, backgroundColor: 'transparent' }}>
              <colgroup>
                <col style={{ width: globalHidePrices ? '100%' : '50%' }} />
                {!globalHidePrices && <col style={{ width: '50%' }} />}
              </colgroup>
              <tbody>
                <tr>
                  <td style={{ verticalAlign: 'top', padding: '16px 18px 18px', fontSize: '10px', color: '#6b7280', lineHeight: 1.45, backgroundColor: 'transparent', backgroundImage: !globalHidePrices ? `linear-gradient(${mutOrange}66, ${mutOrange}66)` : undefined, backgroundRepeat: 'no-repeat', backgroundPosition: 'right center', backgroundSize: !globalHidePrices ? '1px 68%' : undefined }}>
                    <div style={{ fontSize: '10px', fontWeight: 800, letterSpacing: '0.14em', color: '#000', marginBottom: '8px' }}>ŞARTLAR VE KOŞULLAR</div>
                    <div style={{ textAlign: 'left' }}>
                      {[...conditions.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean), ...automaticConditions].map((line, index) => (
                        <div key={`${index}-${line}`} style={{ textAlign: 'left', lineHeight: 1.45 }}>• {line}</div>
                      ))}
                    </div>
                    <div style={{ marginTop: '18px', textAlign: 'left' }}>
                      <p className="font-bold text-sm" style={{ margin: 0, color: mutNavy }}>{brand.fullName}</p>
                      <p className="text-[10px]" style={{ margin: '2px 0 0', color: '#6b7280' }}>{brand.slogan}</p>
                      {brand.qrUrl && <img src={brand.qrUrl} alt="QR" width={48} height={48} style={{ width: '48px', height: '48px', display: 'block', marginTop: '8px' }} crossOrigin="anonymous" />}
                    </div>
                  </td>
                  {!globalHidePrices && (
                    <td style={{ verticalAlign: 'top', padding: '14px 18px 18px', backgroundColor: 'transparent' }}>
                      {previewTotalsInner}
                    </td>
                  )}
                </tr>
              </tbody>
            </table>
            <div data-mut-footer-stripe style={{ display: 'block', height: '8px', backgroundColor: '#f97316', lineHeight: '8px', fontSize: '8px', color: '#f97316' }}>&nbsp;</div>
            </div>
          ) : (
          <table className="print-keep pdf-row" style={{ width: '100%', borderCollapse: 'collapse', marginTop: '16px', pageBreakInside: 'avoid', breakInside: 'avoid' }}>
            <tbody>
              <tr>
                <td style={{ width: '58%', verticalAlign: 'top', borderTop: '1px solid #e5e7eb', padding: '16px 24px 0 0', fontSize: '10px', color: '#6b7280', lineHeight: 1.45 }}>
                  <h4 className="font-bold text-gray-900 mb-1 text-xs">ŞARTLAR VE KOŞULLAR</h4>
                  <div className="leading-relaxed rich-content">
                    <div dangerouslySetInnerHTML={{ __html: renderRichHtml(conditions) }} />
                    {automaticConditionList}
                  </div>
                </td>
                <td style={{ width: '42%', verticalAlign: 'top', textAlign: 'right', borderTop: '1px solid #e5e7eb', padding: '16px 0 0', fontSize: '10px', color: '#6b7280' }}>
                  {preparedBy && (
                    <div style={{ marginBottom: '12px', paddingBottom: '8px', borderBottom: '1px solid #e5e7eb' }}>
                      <p className="text-[10px] text-gray-400">TEKLİFİ HAZIRLAYAN</p>
                      <p className="text-xs font-bold" style={{ color: '#1f2937' }}>{preparedBy}</p>
                    </div>
                  )}
                  {!isBlankBrand ? (
                    <>
                      <p className="font-bold text-gray-900 text-sm">{brand.fullName}</p>
                      <p className="text-[10px]">{brand.slogan}</p>
                      {brand.qrUrl && <div style={{ marginTop: '8px' }}><img src={brand.qrUrl} alt="QR" width={48} height={48} style={{ width: '48px', height: '48px', display: 'inline-block' }} crossOrigin="anonymous" /></div>}
                    </>
                  ) : customHeaderName.trim() ? (
                    <p className="font-bold text-gray-900 text-sm">{customHeaderName.trim()}</p>
                  ) : null}
                </td>
              </tr>
            </tbody>
          </table>
          )}

          {!isMutproLook && brand.brandLogos.length > 0 && (
            <table className="print-keep pdf-row" style={{ width: '100%', borderCollapse: 'collapse', marginTop: '16px', pageBreakInside: 'avoid', breakInside: 'avoid' }}>
              <tbody>
                {Array.from({ length: Math.ceil(brand.brandLogos.length / 5) }, (_, row) => (
                  <tr key={row}>
                    {brand.brandLogos.slice(row * 5, row * 5 + 5).map((logo, i) => (
                      <td key={`${row}-${i}`} style={{ width: '20%', height: '76px', textAlign: 'center', verticalAlign: 'middle', padding: '8px', borderTop: row === 0 ? '1px solid #e5e7eb' : undefined, overflow: 'hidden' }}>
                        <img src={logo} alt="" height={52} style={{ height: '52px', width: 'auto', maxWidth: '110px', maxHeight: '52px', objectFit: 'contain', display: 'inline-block', opacity: 0.7 }} crossOrigin="anonymous" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          </div>
        </div>
        {attachments.length > 0 && (
          <div ref={attachmentPagesRef} className="mt-5 min-w-[720px] space-y-5 print:mt-0 print:min-w-0 print:space-y-0">
            {attachments.map((attachment, index) => {
              const fitWidth = Math.min(100, 115 * attachment.width / attachment.height);
              const title = attachment.title.trim() || `Çizim ${index + 1}`;

              return (
                <section key={attachment.id} className="quote-attachment-page bg-white p-6 rounded-xl shadow-lg print:rounded-none print:shadow-none">
                  <div className="flex items-start justify-between gap-6 border-b pb-3" style={{ borderColor: brand.accentColor }}>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-gray-700">EK DOKÜMANLAR</h2>
                      <p className="mt-1 break-words text-xl font-bold text-gray-900">{title}</p>
                    </div>
                    <div className="shrink-0 text-right text-xs text-gray-600">
                      <p className="font-semibold">{proposalNo}</p>
                      <p className="mt-1">Ek {index + 1} / {attachments.length}</p>
                    </div>
                  </div>
                  <img
                    src={attachment.image}
                    alt={title}
                    width={attachment.width}
                    height={attachment.height}
                    className="quote-attachment-image mx-auto mt-5 block h-auto"
                    style={{ width: `${fitWidth}%` }}
                  />
                </section>
              );
            })}
          </div>
        )}
        </div>
      </div>
    );
  }

  if (waitingForQuote || (editId && initialEditingProposal && !isLoaded)) {
    return <p role="status" className="py-12 text-center text-sm text-gray-500">Teklif yükleniyor…</p>;
  }

  // Edit Mode
  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {notice}
      {/* Top bar */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{editId ? 'Teklifi Düzenle' : 'Yeni Teklif Oluştur'}</h1>
          {draft.indicator}
          <div className="flex items-center gap-2 mt-1">
            <span className="text-sm text-gray-500">{brand.fullName} •</span>
            <input
              type="text"
              value={proposalNo}
              onChange={(e) => setProposalNo(e.target.value)}
              className="text-sm text-gray-500 bg-transparent outline-none border-b border-transparent hover:border-gray-300 focus:border-blue-500 font-medium min-w-[12ch]"
              style={{ width: `${Math.max(proposalNo.length + 2, 14)}ch` }}
            />
            {editId && proposalRevision(proposalNo) > 1 && (
              <span className="text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full whitespace-nowrap">
                Revizyon {proposalRevision(proposalNo)}
              </span>
            )}
          </div>
        </div>
        <div className="flex gap-2 w-full sm:w-auto flex-wrap [&>button]:flex-1 sm:[&>button]:flex-none [&>button]:justify-center">
          {brandId === 'mutpro' && editingProposal?.brand_id === 'mutpro' && (
            <button onClick={() => router.push(`/mutpro/is-takip?teklif=${encodeURIComponent(editingProposal.id)}`)}
              className="bg-[#040023] px-4 py-2 rounded-lg text-sm font-bold text-white flex items-center gap-2">
              <ClipboardList className="w-4 h-4" /> İş Takip
            </button>
          )}
          <button onClick={createLabel} className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-purple-700"><Truck className="w-4 h-4" /> Etiket Oluştur</button>
          <button onClick={createSevkIrsaliyesi} className="bg-rose-700 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-rose-800" title="Teklifteki ürünlerden sevk irsaliyesi oluştur"><ClipboardList className="w-4 h-4" /> Sevk İrsaliyesi</button>
          <button onClick={() => setIsPrintMode(true)} className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-gray-900"><Eye className="w-4 h-4" /> Önizle</button>
          <button onClick={handleDownloadJSON} className="bg-orange-500 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-orange-600"><FileDown className="w-4 h-4" /> JSON</button>
          {editId && (
            <button onClick={handleRevise} disabled={!isFormValid || saving} className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 ${isFormValid && !saving ? 'bg-amber-600 text-white hover:bg-amber-700' : 'bg-gray-300 text-gray-500 cursor-not-allowed'}`} title="Önceki teklifi korur, yeni revizyon açar"><Copy className="w-4 h-4" /> Teklifi Revize Et</button>
          )}
          <button onClick={handleSave} disabled={!isFormValid || saving} className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 ${isFormValid && !saving ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-gray-300 text-gray-500 cursor-not-allowed'}`}><Save className="w-4 h-4" /> {saving ? 'Kaydediliyor...' : 'Teklifi Kaydet'}</button>
        </div>
      </div>

      {isBlankBrand && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-gray-700 uppercase mb-1">Teklif Başlığı</h3>
          <p className="text-xs text-gray-400 mb-4">Bu girişte marka logosu, adres ve iletişim PDF’e yazılmaz. İsterseniz manuel isim veya logo ekleyin.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-500 mb-1">Firma / İsim</label>
              <input
                type="text"
                value={customHeaderName}
                onChange={(e) => setCustomHeaderName(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                placeholder="PDF üstünde görünecek isim"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 mb-1">Logo URL</label>
              <input
                type="text"
                value={customHeaderLogo.startsWith('data:') ? '' : customHeaderLogo}
                onChange={(e) => setCustomHeaderLogo(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                placeholder="https://... veya dosya yükleyin"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-gray-300 text-sm font-bold text-gray-600 hover:bg-gray-50 cursor-pointer">
              <ImagePlus className="w-4 h-4" /> Logo yükle
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setCustomHeaderLogo(String(reader.result || ''));
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            {customHeaderLogo && (
              <button type="button" onClick={() => setCustomHeaderLogo('')} className="text-xs font-bold text-red-500 hover:underline">Logoyu kaldır</button>
            )}
            {(customHeaderLogo || customHeaderName.trim()) && (
              <div className="flex items-center gap-3 border border-gray-100 rounded-lg px-3 py-2 bg-slate-50">
                {customHeaderLogo && <img src={customHeaderLogo} alt="" className="h-10 max-w-[160px] object-contain" />}
                {customHeaderName.trim() && <span className="text-sm font-bold text-gray-800">{customHeaderName.trim()}</span>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Customer & Project Info */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-gray-700 uppercase">Müşteri & Proje Bilgileri</h3>
          <button onClick={() => setShowCustomerPicker(!showCustomerPicker)} className="text-xs bg-blue-50 text-blue-600 px-3 py-1.5 rounded-lg font-bold hover:bg-blue-100 flex items-center gap-1">
            <Users className="w-3 h-3" /> Kayıtlı Müşteri Seç
          </button>
        </div>

        {showCustomerPicker && brandCustomers.length > 0 && (
          <div className="mb-4 bg-blue-50 border border-blue-200 rounded-lg p-3 max-h-40 overflow-y-auto">
            {brandCustomers.map((c) => (
              <button key={c.id} onClick={() => selectCustomer(c)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-blue-100 text-sm transition">
                <span className="font-semibold">{c.name}</span>
                {c.phone && <span className="text-gray-500 ml-2">{c.phone}</span>}
                {c.city && <span className="text-gray-500 ml-2">• {c.city}</span>}
              </button>
            ))}
          </div>
        )}

        {lastQuoteBanner && !editId && (
          <div className="mb-4 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            Son teklif yüklendi: {lastQuoteBanner}. Kalemleri, kuru ve koşulları değiştirebilirsiniz.
          </div>
        )}
        {pendingLastQuote && !editId && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
            <span>Bu müşterinin son teklifi var: {pendingLastQuote.proposal_no}</span>
            <button
              type="button"
              onClick={() => {
                applyProposalContent(pendingLastQuote);
                setLastQuoteBanner(`${pendingLastQuote.proposal_no} • ${(pendingLastQuote.items || []).filter((i) => i.type !== 'section').length} kalem`);
                setPendingLastQuote(null);
              }}
              className="px-2 py-1 rounded-md bg-blue-600 text-white font-bold"
            >
              Son teklifi yükle
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1 flex items-center gap-1">
              <UserCheck className="w-3.5 h-3.5" /> Teklifi Hazırlayan *
            </label>
            <div className="relative space-y-2">
              <div className="relative w-full">
                <select
                  value={preparedByCustom || (preparedBy && !preparedByOptions.includes(preparedBy)) ? '__custom__' : preparedBy}
                  onChange={(e) => {
                    const v = e.target.value;
                    preparedByAutoFilled.current = true;
                    if (v === '__custom__') {
                      setPreparedByCustom(true);
                      setPreparedBy('');
                      return;
                    }
                    setPreparedByCustom(false);
                    setPreparedBy(v);
                    rememberPreparedBy(v);
                  }}
                  className={`w-full appearance-none p-2 pr-8 border rounded-lg text-sm font-semibold ${!preparedBy.trim() ? 'border-red-400 bg-red-50' : 'border-green-400 bg-green-50'}`}
                >
                  <option value="" disabled>
                    {preparedByOptions.length ? 'Hazırlayan seçin' : 'Kayıtlı isim yok — yeni yazın'}
                  </option>
                  {preparedByOptions.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                  <option value="__custom__">Yeni isim yaz...</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              </div>
              {(preparedByCustom || (preparedBy && !preparedByOptions.includes(preparedBy))) && (
                <input
                  type="text"
                  value={preparedBy}
                  autoFocus
                  onChange={(e) => {
                    preparedByAutoFilled.current = true;
                    setPreparedBy(e.target.value);
                    rememberPreparedBy(e.target.value);
                  }}
                  className={`w-full p-2 border rounded-lg text-sm font-semibold ${!preparedBy.trim() ? 'border-red-400 bg-red-50' : 'border-green-400 bg-green-50'}`}
                  placeholder="Adınızı yazın"
                />
              )}
              {!preparedBy.trim() && (
                <div className="flex items-center gap-1 mt-1 text-red-500 text-xs">
                  <AlertCircle className="w-3 h-3" /> Bu alan zorunludur — listeden seçin veya yeni isim yazın
                </div>
              )}
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1">Teklif Tarihi</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={trDateToIso(proposalDate)}
                onChange={(e) => applyProposalDate(isoToTrDate(e.target.value))}
                className="flex-1 min-w-[10rem] p-2 border border-gray-300 rounded-lg text-sm font-semibold"
              />
              <button type="button" onClick={() => applyProposalDate(getTodayDate())} className="px-3 py-2 rounded-lg text-xs font-bold border border-gray-200 text-gray-600 hover:bg-gray-50">Bugün</button>
              <button type="button" onClick={() => applyProposalDate(shiftTrDate(getTodayDate(), 1))} className="px-3 py-2 rounded-lg text-xs font-bold border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100">Yarın</button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1">Müşteri Adı</label>
            <RichEditor value={customerName} onChange={setCustomerName} placeholder="Firma / Kişi (yazmak için tıklayın)" toolbarOnFocus />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1">Proje Adı</label>
            <input type="text" value={projectName} onChange={(e) => setProjectName(e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="Proje Adı" />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1">Telefon</label>
            <input type="text" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="Telefon" />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1">Adres</label>
            <AutoTextarea value={customerCity} onChange={setCustomerCity} className="w-full p-2 border border-gray-300 rounded-lg text-sm block" placeholder="Adres" />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block text-xs font-bold text-gray-500">
            Teslim Süresi
            <input
              type="text"
              value={projectTerms.delivery_time ?? ''}
              onChange={(e) => {
                const deliveryTime = e.currentTarget.value;
                setProjectTerms((current) => ({ ...current, delivery_time: deliveryTime }));
              }}
              maxLength={DELIVERY_TIME_LIMIT}
              placeholder="Örn. 10–15 iş günü"
              className="mt-1 block w-full rounded-lg border border-gray-300 p-2 text-sm font-normal text-gray-900"
            />
          </label>
          <label className="block text-xs font-bold text-gray-500">
            Geçerlilik Tarihi
            <input
              type="date"
              min={trDateToIso(proposalDate)}
              value={validityDate}
              onChange={(e) => {
                const date = e.currentTarget.value;
                setProjectTerms((current) => ({ ...current, validity_date: date || undefined }));
              }}
              className="mt-1 block w-full rounded-lg border border-gray-300 p-2 text-sm font-normal text-gray-900"
            />
          </label>
        </div>

        <fieldset className="mt-4 border-t border-gray-100 pt-4" aria-labelledby="project-scope-heading">
          <h4 id="project-scope-heading" className="mb-2 text-sm font-bold text-gray-700">Teklif Kapsamı</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {PROPOSAL_SERVICES.map(({ key, label }) => (
              <div key={key}>
                <label htmlFor={`project-scope-${key}`} className="block text-xs font-bold text-gray-500">{label}</label>
                <select
                  id={`project-scope-${key}`}
                  value={projectTerms[key] ?? ''}
                  onChange={(e) => {
                    const coverage = e.currentTarget.value;
                    setProjectTerms((current) => ({
                      ...current,
                      [key]: coverage === 'included' || coverage === 'excluded' ? coverage : undefined,
                    }));
                  }}
                  className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2 text-sm font-normal text-gray-900"
                >
                  <option value="">Belirtilmedi</option>
                  <option value="included">Dahil</option>
                  <option value="excluded">Hariç</option>
                </select>
              </div>
            ))}
          </div>
        </fieldset>

        {custSuggestions.length > 0 && (
          <div className="mt-3 bg-blue-50 border border-blue-200 rounded-xl p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-blue-700 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4" /> Kayıtlı müşteriniz olabilir — bilgileri doldurmak için seçin
              </span>
              <button onClick={() => setCustDismissed(true)} className="text-blue-400 hover:text-blue-700" title="Kapat"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              {custSuggestions.map((c) => (
                <button
                  key={c.id}
                  onClick={() => { selectCustomer(c); setCustDismissed(true); }}
                  className="text-left bg-white border border-blue-200 rounded-lg px-3 py-1.5 hover:border-blue-400 hover:bg-blue-50 transition"
                >
                  <div className="text-sm font-semibold text-gray-800">{c.name}</div>
                  {(c.phone || c.city) && <div className="text-[10px] text-gray-500">{[c.phone, c.city].filter(Boolean).join(' • ')}</div>}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Settings Row + Exchange Rates */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <label htmlFor="quote-currency" className="text-xs font-bold text-gray-500">Para Birimi</label>
            <select id="quote-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-9 px-2 border border-gray-300 rounded-lg text-sm bg-white">
              <option value="TRY">TL (₺)</option><option value="USD">USD ($)</option><option value="EUR">EUR (€)</option><option value="GBP">GBP (£)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 h-9 cursor-pointer">
            <input type="checkbox" checked={isCompactMode} onChange={(e) => {
              const checked = e.target.checked;
              setProjectTerms(current => ({ ...current, compact_mode: checked }));
            }} className="accent-blue-600" />
            <span className="text-xs font-bold text-gray-500">Kompakt Görünüm</span>
          </label>
          <label className="flex items-center gap-2 h-9 cursor-pointer">
            <input type="checkbox" checked={globalHidePrices} onChange={(e) => {
              const checked = e.target.checked;
              setProjectTerms(current => ({ ...current, hide_prices: checked }));
            }} className="accent-orange-600" />
            <span className="text-xs font-bold text-orange-600">Fiyatları Gizle</span>
          </label>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 lg:shrink-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <button
              type="button"
              disabled={!!editId}
              onClick={async () => {
                if (editId) return;
                try {
                  const live = await fetchExchangeRates();
                  applyLiveRates(live, true);
                } catch {}
              }}
              className="inline-flex items-center gap-1.5 h-8 text-[10px] font-bold text-blue-700 uppercase disabled:opacity-50"
              title={editId ? 'Kayıtlı teklifin kuru kilitli' : 'TCMB kurunu yenile'}
            >
              <RefreshCw className="w-3 h-3" />
              TCMB Kur
            </button>
            {([
              ['€', eurRate, setEurRate],
              ['$', usdRate, setUsdRate],
              ['£', gbpRate, setGbpRate],
            ] as const).map(([sign, rate, setRate]) => (
              <label key={sign} className="flex items-center gap-1">
                <span className="text-[11px] font-bold text-gray-500 w-7 text-right">{sign}1</span>
                <input
                  type="number"
                  step="0.01"
                  value={rate}
                  readOnly={!!editId}
                  onChange={(e) => setRate(parseFloat(e.target.value) || 0)}
                  className={`w-20 h-8 text-xs font-bold text-center border border-blue-300 rounded-md px-1 ${editId ? 'bg-blue-50 text-blue-900' : 'bg-white'}`}
                />
                <span className="text-[11px] text-gray-400">₺</span>
              </label>
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-[10px] text-blue-700">{editId ? 'Kayıtlı teklifin kuru kilitli. Euro ve dolar tutarı değişmez.' : 'Euro, dolar ve sterlin satırları bu kurla TL’ye çevrilir.'}</span>
            {!editId && (
              <button
                type="button"
                onClick={() => recastFxItems()}
                className="text-[10px] font-bold text-blue-700 underline underline-offset-2 hover:text-blue-900 whitespace-nowrap"
              >
                Döviz satırlarını güncelle
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Add Item Section */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
        <div className="mb-4">
          <div className={`flex items-center gap-2 ${allowSiteCatalog ? 'mb-1.5' : 'justify-between'}`}>
            <h3 className="text-sm font-bold text-gray-700 uppercase shrink-0">Ürün Ekle</h3>
            {allowSiteCatalog && (
              <>
                <button
                  type="button"
                  onClick={() => pickSiteSearchSource('mutpro')}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wide border transition ${
                    siteSearchSource === 'mutpro'
                      ? 'bg-indigo-700 text-white border-indigo-700'
                      : 'bg-white text-indigo-800 border-indigo-200 hover:bg-indigo-50'
                  }`}
                >
                  MutPro
                </button>
                <button
                  type="button"
                  onClick={() => pickSiteSearchSource('cafemarkt')}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wide border transition ${
                    siteSearchSource === 'cafemarkt'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50'
                  }`}
                >
                  CafeMarkt
                </button>
              </>
            )}
            {!allowSiteCatalog && (
              <div className="flex items-center gap-2 shrink-0">
                <button onClick={() => setShowPackageManager(true)} className="flex items-center gap-1.5 h-10 px-3 border border-gray-300 rounded-lg text-xs font-bold text-gray-600 hover:bg-gray-50 transition">
                  <Boxes className="w-3.5 h-3.5" /> Paketleri Yönet
                </button>
                <div className="relative">
                  <button onClick={() => setShowPackageDropdown(!showPackageDropdown)} className="flex items-center gap-1.5 h-10 px-3 bg-yellow-50 border border-yellow-300 rounded-lg text-xs font-bold text-yellow-700 hover:bg-yellow-100 transition">
                    <Package className="w-3.5 h-3.5" /> Hazır Paket Yükle
                  </button>
                  {showPackageDropdown && (
                    <div className="absolute right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-50 min-w-[240px]">
                      {brandPackages.length === 0 ? (
                        <div className="px-4 py-3 text-xs text-gray-400">Henüz paket yok</div>
                      ) : (
                        brandPackages.map(pkg => (
                          <button key={pkg.id} onClick={() => loadPackageToProposal(pkg)} className="w-full text-left px-4 py-3 hover:bg-blue-50 border-b border-gray-50 transition">
                            <div className="font-semibold text-sm text-gray-900">{pkg.name}</div>
                            <div className="text-[10px] text-gray-400">{pkg.items.length} Ürün</div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          {allowSiteCatalog && (
          <div className="flex items-end gap-2">
          <div className="relative flex-1 min-w-0">
            <Globe className={`absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 ${siteSearchSource === 'cafemarkt' ? 'text-amber-600' : 'text-indigo-600'}`} />
            <input
              type="text"
              value={siteSearch}
              onChange={(e) => handleSiteSearchInput(e.target.value)}
              onFocus={() => { if (siteSearch.trim().length >= 2) setShowSiteSearch(true); }}
              onBlur={() => { setTimeout(() => setShowSiteSearch(false), 200); }}
              placeholder={siteSearchSource === 'cafemarkt' ? 'Sadece cafemarkt.com’da ara...' : 'Sadece mutpro.com’da ara...'}
              className={`w-full h-10 pl-8 pr-3 rounded-lg text-sm outline-none focus:ring-1 ${
                siteSearchSource === 'cafemarkt'
                  ? 'border border-amber-300 bg-amber-50 text-amber-900 placeholder:text-amber-500/80 focus:border-amber-500 focus:ring-amber-500'
                  : 'border border-indigo-300 bg-indigo-50 text-indigo-950 placeholder:text-indigo-400 focus:border-indigo-500 focus:ring-indigo-500'
              }`}
            />
            {showSiteSearch && siteSearch.trim().length >= 2 && (
              <div className={`absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl z-50 max-h-[28rem] overflow-y-auto ${siteSearchSource === 'cafemarkt' ? 'border border-amber-200' : 'border border-indigo-200'}`}>
                <div className={`px-3 py-1.5 border-b text-[10px] font-bold uppercase sticky top-0 ${siteSearchSource === 'cafemarkt' ? 'bg-amber-50 border-amber-100 text-amber-700' : 'bg-indigo-50 border-indigo-100 text-indigo-700'}`}>
                  {siteSearchLoading
                    ? `Sitede aranıyor... ${siteResults.length}${siteSearchTotal ? ` / ${siteSearchTotal}` : ''} ürün`
                    : `${siteResults.length} ürün${siteSearchTotal > siteResults.length ? ` / ${siteSearchTotal}` : ''} — ${siteSearchSource === 'cafemarkt' ? 'cafemarkt.com' : 'mutpro.com'}`}
                </div>
                {siteSearchLoading && siteResults.length === 0 ? (
                  <div className={`px-3 py-3 text-xs ${siteSearchSource === 'cafemarkt' ? 'text-amber-600' : 'text-indigo-600'}`}>Sitedeki ürünler taranıyor...</div>
                ) : siteResults.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-gray-400">Sitede bu aramaya uygun ürün yok</div>
                ) : (
                  siteResults.map((p) => (
                    <button
                      key={p.id}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectSuggestion(p)}
                      className={`w-full text-left px-3 py-2.5 border-b last:border-0 transition flex items-center gap-3 ${
                        siteSearchSource === 'cafemarkt'
                          ? 'bg-amber-50 hover:bg-amber-100 border-amber-100'
                          : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-100'
                      }`}
                    >
                      <div className="w-10 h-10 rounded border bg-white overflow-hidden flex-shrink-0 flex items-center justify-center">
                        {p.image ? (
                          <img src={cafeMarktProxiedImage(p.image)} alt="" className="w-full h-full object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                        ) : (
                          <Globe className={`w-4 h-4 ${siteSearchSource === 'cafemarkt' ? 'text-amber-300' : 'text-indigo-300'}`} />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className={`font-semibold text-sm line-clamp-1 ${siteSearchSource === 'cafemarkt' ? 'text-amber-900' : 'text-indigo-950'}`}>{p.name}</div>
                        <div className="flex items-center gap-2 mt-0.5">
                          {p.sku && <span className={`text-[11px] font-bold font-mono ${siteSearchSource === 'cafemarkt' ? 'text-amber-950' : 'text-indigo-950'}`}>{p.sku}</span>}
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${siteSearchSource === 'cafemarkt' ? 'bg-amber-200 text-amber-800' : 'bg-indigo-200 text-indigo-800'}`}>
                            {siteSearchSource === 'cafemarkt' ? 'CafeMarkt' : 'MutPro'}
                          </span>
                          {p.manufacturer && <span className={`text-[10px] ${siteSearchSource === 'cafemarkt' ? 'text-amber-700' : 'text-indigo-700'}`}>{p.manufacturer}</span>}
                        </div>
                      </div>
                      <div className={`text-sm font-bold whitespace-nowrap ${siteSearchSource === 'cafemarkt' ? 'text-amber-900' : 'text-indigo-950'}`}>
                        ₺{productPriceToTry(ensureWebsiteNetPrice(p).price, p.currency).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {allowSiteCatalog && (
            <button
              type="button"
              onClick={() => setShowTezgah((open) => !open)}
              className={`flex items-center gap-1.5 h-10 px-3 border rounded-lg text-xs font-bold transition ${showTezgah ? 'bg-slate-800 border-slate-800 text-white' : 'bg-blue-50 border-blue-300 text-blue-700 hover:bg-blue-100'}`}
            >
              <Calculator className="w-3.5 h-3.5" /> Tezgah Ekle
            </button>
            )}
            <button onClick={() => setShowPackageManager(true)} className="flex items-center gap-1.5 h-10 px-3 border border-gray-300 rounded-lg text-xs font-bold text-gray-600 hover:bg-gray-50 transition">
              <Boxes className="w-3.5 h-3.5" /> Paketleri Yönet
            </button>
            <div className="relative">
              <button onClick={() => setShowPackageDropdown(!showPackageDropdown)} className="flex items-center gap-1.5 h-10 px-3 bg-yellow-50 border border-yellow-300 rounded-lg text-xs font-bold text-yellow-700 hover:bg-yellow-100 transition">
                <Package className="w-3.5 h-3.5" /> Hazır Paket Yükle
              </button>
              {showPackageDropdown && (
                <div className="absolute right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-50 min-w-[240px]">
                  {brandPackages.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-gray-400">Henüz paket yok</div>
                  ) : (
                    brandPackages.map(pkg => (
                      <button key={pkg.id} onClick={() => loadPackageToProposal(pkg)} className="w-full text-left px-4 py-3 hover:bg-blue-50 border-b border-gray-50 transition">
                        <div className="font-semibold text-sm text-gray-900">{pkg.name}</div>
                        <div className="text-[10px] text-gray-400">{pkg.items.length} Ürün</div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
          </div>
          )}
        </div>

        {allowSiteCatalog && showTezgah && (
          <TezgahHesap
            eurRate={eurRate}
            onAdd={({ name, description, priceEur, costEur, image }) => addItem({
              name,
              description,
              image,
              quantity: 1,
              ...catalogQuoteFields(priceEur, costEur, 'EUR'),
            })}
          />
        )}

        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-2 relative">
            <label className="block text-xs font-bold text-gray-500 mb-1">Ürün Adı *</label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 text-gray-400 w-3.5 h-3.5" />
              <input
                ref={nameInputRef}
                type="text"
                value={newItem.name}
                onChange={(e) => handleNameInput(e.target.value)}
                onFocus={() => { if (newItem.name.length >= 2 && nameSuggestions.length > 0) setShowNameSuggestions(true); }}
                onBlur={() => { setTimeout(() => setShowNameSuggestions(false), 200); }}
                className="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                placeholder="Ürün adı veya marka yazın..."
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !showNameSuggestions) addItem();
                  if (e.key === 'Escape') setShowNameSuggestions(false);
                }}
              />
            </div>

            {/* Livesearch Dropdown */}
            {showNameSuggestions && (nameSuggestions.length > 0 || catalogLoading || (newItem.name.length >= 2 && brandProducts.length === 0)) && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-50 max-h-72 overflow-y-auto">
                {catalogLoading && brandProducts.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-gray-500">Katalog yükleniyor...</div>
                ) : nameSuggestions.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-gray-400">Ürün bulunamadı</div>
                ) : (
                  <>
                <div className="px-3 py-1.5 bg-gray-50 border-b text-[10px] font-bold text-gray-400 uppercase sticky top-0">
                  {nameSuggestions.length} ürün bulundu — seçmek için tıklayın
                </div>
                {nameSuggestions.map((p) => (
                  <button
                    key={p.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectSuggestion(p)}
                    className={`w-full text-left px-3 py-2.5 border-b border-gray-50 transition flex items-center gap-3 group ${
                      p.origin === 'website' ? 'bg-sky-50 hover:bg-sky-100' : 'hover:bg-blue-50'
                    }`}
                  >
                    <div className="w-10 h-10 rounded border bg-gray-50 overflow-hidden flex-shrink-0 flex items-center justify-center">
                      {p.image ? (
                        <img src={cafeMarktProxiedImage(p.image)} alt="" className="w-full h-full object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                      ) : (
                        <div className="w-full h-full bg-gray-100" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className={`font-semibold text-sm line-clamp-1 ${p.origin === 'website' ? 'text-sky-800' : 'text-gray-900 group-hover:text-blue-700'}`}>{p.name}</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {p.origin === 'website' && (
                          <span className="text-[10px] bg-sky-200 text-sky-800 px-1.5 py-0.5 rounded font-bold">Site</span>
                        )}
                        {p.manufacturer && (
                          <span className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded font-medium">{p.manufacturer}</span>
                        )}
                        {p.category && (
                          <span className="text-[10px] text-gray-400 line-clamp-1">{p.category.split('>').pop()?.trim()}</span>
                        )}
                        {p.sku && (
                          <span className="text-[10px] text-gray-400 font-mono">{p.sku}</span>
                        )}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="text-sm font-bold text-gray-900">₺{productPriceToTry(ensureWebsiteNetPrice(p).price, p.currency).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}</div>
                      {normalizeCurrency(p.currency) !== 'TRY' && (
                        <div className="text-[10px] text-blue-600 font-semibold">{getCurrencySymbol(normalizeCurrency(p.currency))}{Number(ensureWebsiteNetPrice(p).price).toLocaleString('tr-TR')} × {rateToTry(p.currency, fxRates).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}</div>
                      )}
                      <div className="text-[10px] text-green-600 font-bold opacity-0 group-hover:opacity-100 transition">+ Ekle</div>
                    </div>
                  </button>
                ))}
                  </>
                )}
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1">Fiyat (₺)</label>
            <input type="number" value={newItem.price} onChange={(e) => setNewItem({ ...newItem, price: e.target.value })} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="0" />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1">Maliyet (₺)</label>
            <input type="number" value={newItem.cost} onChange={(e) => setNewItem({ ...newItem, cost: e.target.value })} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="0" />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1">Adet</label>
            <input type="number" value={newItem.quantity} onChange={(e) => setNewItem({ ...newItem, quantity: e.target.value })} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="1" min="1" />
          </div>
          <div className="flex flex-col gap-1.5">
            <button onClick={() => addItem()} className={`w-full py-2 rounded-lg text-white text-sm font-bold flex items-center justify-center gap-2 ${brand.buttonColor} hover:opacity-90`}>
              <Plus className="w-4 h-4" /> Ekle
            </button>
            <button onClick={addSectionDivider} className="w-full py-1.5 rounded-lg text-gray-600 text-xs font-bold flex items-center justify-center gap-1.5 border border-gray-300 bg-gray-50 hover:bg-gray-100">
              <Type className="w-3.5 h-3.5" /> Ara Başlık
            </button>
          </div>
        </div>
      </div>

      {/* Ürün oluşturma ve tekliften ürün aktarma */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="grid divide-y divide-gray-200 overflow-hidden rounded-xl md:grid-cols-2 md:divide-x md:divide-y-0">
          <button type="button" onClick={() => setShowNewProductForm(prev => !prev)} aria-expanded={showNewProductForm}
            className="flex min-w-0 items-center gap-3 p-4 text-left transition hover:bg-gray-50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-700"><Package className="h-4 w-4" /></span>
            <span className="flex-1">
              <span className="block text-sm font-bold uppercase text-gray-700">Yeni Ürün Oluştur ve Kaydet</span>
              <span className="mt-0.5 block text-xs text-gray-500">Katalogda olmayan ürünleri sisteme kaydedin</span>
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${showNewProductForm ? 'rotate-180' : ''}`} />
          </button>
          <button type="button" aria-haspopup="dialog" onClick={() => { setTransferredItemCount(0); setShowProposalItemPicker(true); }}
            className="flex min-w-0 items-center gap-3 p-4 text-left transition hover:bg-blue-50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><Copy className="h-4 w-4" /></span>
            <span className="flex-1">
              <span className="block text-sm font-bold uppercase text-gray-700">Tekliften Ürün Ekle</span>
              <span className="mt-0.5 block text-xs text-gray-500">Eski bir teklifi açıp ürünlerini seçin</span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-gray-400" />
          </button>
        </div>
        {transferredItemCount > 0 && (
          <p role="status" className="border-t border-gray-100 px-4 py-2 text-sm font-medium text-green-700">{transferredItemCount} ürün teklife eklendi.</p>
        )}
        {showNewProductForm && (
          <div className="px-5 pb-5 border-t border-gray-100">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-gray-500 mb-1">Ürün Adı *</label>
                <input type="text" value={newProduct.name} onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="Ürün adı" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">Ürün Kodu</label>
                <input type="text" value={newProduct.sku} onChange={(e) => setNewProduct({ ...newProduct, sku: e.target.value })} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="SKU / Ürün Kodu" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">Kategori</label>
                <input type="text" value={newProduct.category} onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="Ör: Fırınlar" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">Para Birimi</label>
                <select value={newProductCurrency} onChange={(e) => setNewProductCurrency(e.target.value as any)} className="w-full p-2 border border-gray-300 rounded-lg text-sm font-bold">
                  <option value="TRY">₺ TRY</option>
                  <option value="EUR">€ EUR</option>
                  <option value="USD">$ USD</option>
                  <option value="GBP">£ GBP</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">Fiyat ({getCurrencySymbol(newProductCurrency)} {newProductCurrency})</label>
                <div className="flex gap-1 items-center">
                  <input type="number" value={newProduct.price} onChange={(e) => { setNewProduct({ ...newProduct, price: e.target.value }); setNewPriceList(''); setNewPriceDiscount(''); }} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="0" />
                </div>
                <div className="flex gap-1 mt-1 items-center">
                  <input type="number" value={newPriceList} onChange={(e) => { const liste = e.target.value; setNewPriceList(liste); const l = parseFloat(liste) || 0; const d = parseFloat(newPriceDiscount) || 0; setNewProduct({ ...newProduct, price: l > 0 ? (l * (1 - d / 100)).toFixed(2) : '' }); }} className="flex-1 p-1.5 border border-blue-200 rounded text-xs bg-blue-50" placeholder="Liste fiyatı" />
                  <input type="number" value={newPriceDiscount} onChange={(e) => { const disc = e.target.value; setNewPriceDiscount(disc); const l = parseFloat(newPriceList) || 0; const d = parseFloat(disc) || 0; setNewProduct({ ...newProduct, price: l > 0 ? (l * (1 - d / 100)).toFixed(2) : '' }); }} className="w-16 p-1.5 border border-blue-200 rounded text-xs bg-blue-50 text-center" placeholder="%" />
                  <span className="text-xs text-blue-500 font-bold">%</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">Maliyet ({getCurrencySymbol(newProductCurrency)} {newProductCurrency})</label>
                <div className="flex gap-1 items-center">
                  <input type="number" value={newProduct.cost} onChange={(e) => { setNewProduct({ ...newProduct, cost: e.target.value }); setNewCostList(''); setNewCostDiscount(''); }} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="0" />
                </div>
                <div className="flex gap-1 mt-1 items-center">
                  <input type="number" value={newCostList} onChange={(e) => { const liste = e.target.value; setNewCostList(liste); const l = parseFloat(liste) || 0; const d = parseFloat(newCostDiscount) || 0; setNewProduct({ ...newProduct, cost: l > 0 ? (l * (1 - d / 100)).toFixed(2) : '' }); }} className="flex-1 p-1.5 border border-orange-200 rounded text-xs bg-orange-50" placeholder="Liste fiyatı" />
                  <input type="number" value={newCostDiscount} onChange={(e) => { const disc = e.target.value; setNewCostDiscount(disc); const l = parseFloat(newCostList) || 0; const d = parseFloat(disc) || 0; setNewProduct({ ...newProduct, cost: l > 0 ? (l * (1 - d / 100)).toFixed(2) : '' }); }} className="w-16 p-1.5 border border-orange-200 rounded text-xs bg-orange-50 text-center" placeholder="%" />
                  <span className="text-xs text-orange-500 font-bold">%</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">Görsel URL</label>
                <input type="text" value={newProduct.image} onChange={(e) => setNewProduct({ ...newProduct, image: e.target.value })} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="https://..." />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-gray-500 mb-1">Ürün Linki</label>
                <input type="text" value={newProduct.product_link} onChange={(e) => setNewProduct({ ...newProduct, product_link: e.target.value })} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="https://..." />
              </div>
              <div className="flex items-end gap-2">
                <button onClick={saveNewProductOnly} className="flex-1 py-2 rounded-lg text-white text-sm font-bold flex items-center justify-center gap-2 bg-gray-600 hover:bg-gray-700">
                  <Save className="w-4 h-4" /> Kaydet
                </button>
                <button onClick={saveNewProduct} className="flex-1 py-2 rounded-lg text-white text-sm font-bold flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700">
                  <Plus className="w-4 h-4" /> Ekle
                </button>
              </div>
            </div>
            {newProduct.price && newProductCurrency !== 'TRY' && (
              <div className="mt-3 text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
                {getCurrencySymbol(newProductCurrency)}{parseFloat(newProduct.price).toLocaleString('tr-TR')} × {newProductCurrency === 'EUR' ? eurRate : newProductCurrency === 'USD' ? usdRate : gbpRate} = <span className="font-bold text-gray-900">₺{convertToTry(parseFloat(newProduct.price) || 0, newProductCurrency).toLocaleString('tr-TR')}</span> (TL karşılığı)
              </div>
            )}
          </div>
        )}
      </div>
      {showProposalItemPicker && (
        <ProposalItemPicker proposals={proposals} currentId={editId} onAdd={transferProposalItems} onClose={() => setShowProposalItemPicker(false)} />
      )}

      {/* Items Table */}
      {items.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-xs font-bold text-gray-500 uppercase text-left">
                <th className="py-2 px-2 w-8"></th>
                <th className="py-2 px-2 w-16">Görsel</th>
                <th className="py-2 px-2">Ürün</th>
                <th className="py-2 px-1 w-px text-center">Adet</th>
                <th className="py-2 pl-2 pr-3 w-px text-right">Fiyat ({sym})</th>
                <th className={`py-1.5 px-1.5 text-left bg-orange-50/50 ${showLineProfit ? 'w-44' : 'w-px'}`}>
                  <button type="button" onClick={toggleLineProfit} title={showLineProfit ? 'Kârı gizle' : 'Kârı göster'} className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-orange-100 hover:text-orange-800">
                    Kâr
                    {showLineProfit ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                </th>
                <th className="py-2 px-4 w-36 text-center bg-gray-50">Toplam</th>
              </tr>
            </thead>
            <tbody>
              {(() => { let pIdx = 0; return items.map((item, idx) => {
                if (item.type === 'section') {
                  return (
                    <tr key={item.id} onDragEnter={() => handleDragEnter(idx)} onDragOver={(e) => e.preventDefault()} className="bg-gray-100 border-b border-gray-200">
                      <td colSpan={7} className="py-2 px-4 relative cursor-move" draggable onDragStart={() => handleDragStart(idx)} onDragEnd={handleDrop}>
                        <input type="text" value={item.name} onChange={(e) => updateItem(item.id, 'name', e.target.value)} className="w-full text-center font-bold text-sm uppercase tracking-wide text-gray-700 bg-transparent outline-none" />
                        <button onClick={() => removeItem(item.id)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-red-400 hover:text-red-600"><Trash2 className="w-3 h-3" /></button>
                      </td>
                    </tr>
                  );
                }
                pIdx++;
                const netUnitPrice = item.price * (1 - item.item_discount / 100);
                const displayUnitPrice = frozenGross(item) != null ? quoteUnitNet(item) : convertCurrency(netUnitPrice);
                const displayLineTotal = quoteLineNet(item);
                const itemCostTotal = item.cost * item.quantity;
                const itemProfit = item.total - itemCostTotal;
                const itemProfitPercent = itemCostTotal > 0 ? (itemProfit / itemCostTotal) * 100 : 0;
                const noteCount = visibleNoteCounts?.get(String(item.id)) ?? 0;
                return (
                  <tr key={item.id} onDragEnter={() => handleDragEnter(idx)} onDragOver={(e) => e.preventDefault()} className={`border-b border-gray-100 hover:bg-blue-50/30 transition ${item.shipped ? 'opacity-40 line-through' : ''}`}>
                    <td className="py-3 px-2 cursor-move text-center" draggable onDragStart={(e) => { e.stopPropagation(); handleDragStart(idx); }} onDragEnd={handleDrop}>
                      <GripVertical className="w-3.5 h-3.5 text-gray-300 inline" />
                      <input
                        key={`pos-${item.id}-${pIdx}`}
                        type="number" min={1}
                        defaultValue={pIdx}
                        draggable={false}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                        onBlur={(e) => { const v = parseInt(e.target.value); if (v && v !== pIdx) moveItemToPosition(item.id, v); else e.target.value = String(pIdx); }}
                        title="Sıra numarası — yazıp Enter'a basınca bu sıraya taşınır"
                        className="mt-0.5 w-8 text-[11px] text-center text-gray-500 font-bold bg-transparent border border-transparent hover:border-gray-300 focus:border-blue-500 rounded outline-none"
                      />
                    </td>
                    <td className="py-3 px-2">
                      <div className="relative w-12 h-12 border rounded bg-white overflow-hidden group">
                        {item.image ? <img src={cafeMarktProxiedImage(item.image)} className="w-full h-full object-contain" /> : <div className="w-full h-full bg-gray-100" />}
                        <button onClick={() => { const url = prompt('Görsel URL:', item.image); if (url !== null) updateItem(item.id, 'image', url); }} className="absolute inset-0 bg-black/40 text-white text-[8px] font-bold opacity-0 group-hover:opacity-100 transition flex items-center justify-center">Görseli değiştir</button>
                      </div>
                    </td>
                    <td className="py-3 px-2">
                      <div className="flex items-center gap-1">
                        <input type="text" value={item.name} onChange={(e) => updateItem(item.id, 'name', e.target.value)} className="flex-1 min-w-0 font-bold text-sm text-gray-900 bg-transparent border-b border-transparent hover:border-gray-300 focus:border-blue-500 outline-none" />
                        {(() => {
                          const matchedProduct = products.find(p => (item.sku && p.sku === item.sku) || p.name === item.name);
                          const nameChanged = item.sku ? products.find(p => p.sku === item.sku && p.name !== item.name) : null;
                          if (nameChanged) return (
                            <button onClick={() => { updateProduct(nameChanged.id, { name: item.name }); }} className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-500 text-white hover:bg-blue-600 transition" title="Ürün adını güncelle">✓ Kaydet</button>
                          );
                          if (!matchedProduct && String(item.name || '').trim()) return (
                            <button onClick={() => { addProduct({ id: `prod-${Date.now()}-${Math.random().toString(36).substr(2,5)}`, brand_id: brandId, name: item.name, description: item.description || '', sku: item.sku || '', price: parseFloat(String(item.price)) || 0, cost: parseFloat(String(item.cost)) || 0, currency: item.input_currency || 'TRY', category: '', manufacturer: item.manufacturer || '', image: item.image || '', product_link: item.product_link || '' }); }} className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold bg-green-500 text-white hover:bg-green-600 transition" title="Ürünü veritabanına kaydet">✓ Kaydet</button>
                          );
                          return null;
                        })()}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-gray-400">Ürün kodu:</span>
                        <input type="text" value={item.sku || ''} onChange={(e) => updateItem(item.id, 'sku', e.target.value)} className="text-[10px] text-gray-500 bg-transparent border-b border-transparent hover:border-gray-300 focus:border-blue-500 outline-none w-32" placeholder="SKU girin" />
                      </div>
                      <div className="mt-1">
                        <RichEditor value={item.description || ''} onChange={(html) => updateItem(item.id, 'description', html)} placeholder="Teknik özellikler (yazmak için tıklayın)" minHeight={44} toolbarOnFocus onSnippetClick={() => setSnippetTargetId(item.id)} />
                      </div>
                    </td>
                    <td className="py-2 px-1 w-px text-center align-middle">
                      <input type="number" value={item.quantity} onChange={(e) => updateItem(item.id, 'quantity', e.target.value)} className="w-11 text-center text-sm font-bold bg-gray-50 border border-gray-200 rounded [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" min="1" />
                    </td>
                    <td className="py-2 pl-2 pr-3 w-px text-right align-middle">
                      <div className="w-40 rounded-lg border border-gray-200 overflow-hidden bg-white text-right">
                        <label className="mx-2 mt-1.5 flex items-center gap-1 rounded-md border border-gray-300 bg-gray-50 px-2 py-0.5 focus-within:border-blue-500">
                          <span className="text-xs font-bold text-gray-400">{sym}</span>
                          <input
                            type="number"
                            value={Math.round(displayUnitPrice * 100) / 100}
                            onChange={(e) => {
                              const displayVal = parseFloat(e.target.value) || 0;
                              const rate = currency === 'EUR' ? eurRate : currency === 'USD' ? usdRate : currency === 'GBP' ? gbpRate : 1;
                              const disc = 1 - (Number(item.item_discount) || 0) / 100;
                              const gross = currency === 'TRY' ? displayVal : (disc > 0 ? displayVal / disc : displayVal);
                              const tryVal = currency === 'TRY' ? gross : gross * (rate || 1);
                              setItems((prev) => prev.map((row) => {
                                if (row.id !== item.id) return row;
                                const price = Math.round(tryVal * 100) / 100;
                                const d = Number(row.item_discount) || 0;
                                const q = Number(row.quantity) || 1;
                                return {
                                  ...row,
                                  price,
                                  total: price * (1 - d / 100) * q,
                                  ...(currency === 'TRY'
                                    ? { source_price: undefined }
                                    : { input_currency: currency, exchange_rate: rate, source_price: Math.round(gross * 100) / 100 }),
                                };
                              }));
                            }}
                            className="w-full min-w-0 text-right text-sm font-semibold text-gray-900 bg-transparent outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          />
                        </label>
                        <div className="px-2 pb-1 text-[9px] text-gray-400 whitespace-nowrap">KDV Dahil: {formatCurrency(displayUnitPrice * (1 + KDV_RATE), sym)}</div>
                        <div className="flex justify-end border-t border-gray-100 bg-gray-50 px-2 py-1">
                          <label className="flex items-center gap-1 rounded-md border border-gray-300 bg-white px-1.5 py-0.5 focus-within:border-red-400">
                            <span className="text-[10px] font-bold text-red-400">İnd%</span>
                            <input type="number" value={item.item_discount} onChange={(e) => updateItem(item.id, 'item_discount', e.target.value)} className="w-10 text-right text-xs bg-transparent outline-none text-red-500 font-bold" placeholder="0" />
                          </label>
                        </div>
                      </div>
                    </td>
                    <td className={`py-2 align-middle ${showLineProfit ? 'px-1 bg-orange-50/50' : 'px-0'}`}>
                      {showLineProfit && <div className="rounded-lg border border-orange-200 overflow-hidden">
                        <label className="flex items-center gap-1 bg-white px-1.5 py-0.5">
                          <span className="text-[9px] font-bold text-gray-400 shrink-0">Maliyet</span>
                          <input type="number" value={Math.round(convertCurrency(item.cost) * 100) / 100} onChange={(e) => {
                            const displayCost = parseFloat(e.target.value) || 0;
                            const tryCost = currency === 'TRY' ? displayCost
                              : currency === 'EUR' ? displayCost * eurRate
                              : currency === 'USD' ? displayCost * usdRate
                              : currency === 'GBP' ? displayCost * gbpRate
                              : displayCost;
                            updateItem(item.id, 'cost', tryCost.toFixed(2));
                          }} className="w-full min-w-0 text-right text-base font-bold text-gray-800 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" placeholder="0" />
                        </label>
                        <div className="grid grid-cols-2">
                          <button type="button" onClick={() => openPriceDetail(item)} className="whitespace-nowrap text-[10px] font-bold text-orange-800 bg-orange-100 hover:bg-orange-200 px-1 py-1 border-r border-orange-200">
                            Detaylı Fiyat
                          </button>
                          <button type="button" onClick={() => openProductDetail(item)} className="whitespace-nowrap text-[10px] font-bold text-sky-900 bg-sky-100 hover:bg-sky-200 px-1 py-1">
                            Detaylı Ürün
                          </button>
                        </div>
                      </div>}
                      {showLineProfit && <div className="mt-1 flex items-center justify-end gap-1">
                        <div className={`text-sm font-bold whitespace-nowrap ${itemProfit > 0 ? 'text-green-600' : 'text-red-600'}`}>{formatCurrency(convertCurrency(itemProfit), sym)}</div>
                        <div className={`text-[10px] px-1.5 py-0.5 rounded font-bold whitespace-nowrap ${itemProfitPercent >= 20 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>%{itemProfitPercent.toFixed(1)}</div>
                      </div>}
                    </td>
                    <td className="py-2 px-4 text-center align-middle">
                      <div className="inline-flex flex-col items-center gap-1.5">
                        <div className="text-base font-bold text-gray-900 whitespace-nowrap">{formatCurrency(displayLineTotal, sym)}</div>
                        <div className="flex overflow-hidden rounded-md border border-gray-200 bg-white">
                          <button onClick={() => updateItem(item.id, 'hide_price', !item.hide_price)} className={`w-7 h-7 flex items-center justify-center border-r border-gray-200 ${item.hide_price ? 'bg-orange-100 text-orange-600' : 'text-gray-400 hover:bg-gray-50 hover:text-gray-600'}`} title="Fiyatı Gizle">
                            {item.hide_price ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                          <button onClick={() => updateItem(item.id, 'shipped', !item.shipped)} className={`w-7 h-7 flex items-center justify-center border-r border-gray-200 ${item.shipped ? 'bg-red-100 text-red-600' : 'text-gray-400 hover:bg-gray-50 hover:text-gray-600'}`} title="Sevk Edildi">
                            <Truck className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => duplicateItem(idx)} className="w-7 h-7 flex items-center justify-center border-r border-gray-200 text-blue-500 hover:bg-blue-50" title="Kopyala"><Copy className="w-3.5 h-3.5" /></button>
                          <button onClick={() => removeItem(item.id)} className="w-7 h-7 flex items-center justify-center text-rose-500 hover:bg-rose-50" title="Sil"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                        {showItemNotes && (editId && savedItemIds.has(String(item.id)) ? (
                          <button type="button" aria-haspopup="dialog" title={noteCount ? `${noteCount} kayıtlı not` : 'Ürün notlarını aç'}
                            aria-label={`${item.name} için notları aç${noteCount ? `, ${noteCount} kayıtlı not` : ''}`} onClick={() => setNotesItemId(item.id)}
                            onPointerEnter={() => prefetchItemNotes(item.id)} onFocus={() => prefetchItemNotes(item.id)}
                            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-bold ${noteCount ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-100'}`}>
                            <StickyNote className="h-3.5 w-3.5" aria-hidden="true" /> Notlar
                            {noteCount > 0 && <span aria-hidden="true" className="rounded bg-amber-800 px-1.5 text-[10px] leading-4 tabular-nums text-white">{noteCount}</span>}
                          </button>
                        ) : (
                          <span title="Not eklemek için önce teklif ve ürün satırını kaydedin."
                            className="inline-flex cursor-help items-center gap-1 rounded-md border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-500">
                            <StickyNote className="h-3.5 w-3.5" aria-hidden="true" /> Notlar
                            <span className="sr-only">. Not eklemek için önce teklif ve ürün satırını kaydedin.</span>
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              }); })()}
            </tbody>
          </table>
        </div>
      )}

      {/* Totals + Profit */}
      {items.length > 0 && (
        <div className="flex flex-col lg:flex-row gap-6 justify-end items-start">
          <ProposalProfitPanel
            sales={viewDiscounted}
            productCost={totalCost}
            symbol={sym}
            rate={rateToTry(currency, fxRates)}
            expenses={projectTerms.internal_expenses ?? []}
            onChange={(internal_expenses) => setProjectTerms(current => ({ ...current, internal_expenses }))}
          />

          {/* Totals Box */}
          <div className="w-full max-w-sm space-y-3">
            <div className="flex justify-between text-sm text-gray-600"><span>Ara Toplam:</span><span className="font-semibold">{formatCurrency(viewSubTotal, sym)}</span></div>
            <div className="flex justify-between text-sm items-center">
              <span className="text-gray-600">Genel İskonto:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => switchDiscountMode('amount')}
                  className={`px-2 py-0.5 rounded text-xs font-bold transition ${discountMode === 'amount' ? 'bg-slate-800 text-white' : 'bg-gray-200 text-gray-500'}`}
                >
                  ₺
                </button>
                <button
                  type="button"
                  onClick={() => switchDiscountMode('percent')}
                  className={`px-2 py-0.5 rounded text-xs font-bold transition ${discountMode === 'percent' ? 'bg-slate-800 text-white' : 'bg-gray-200 text-gray-500'}`}
                >
                  %
                </button>
                <input
                  type="number"
                  min="0"
                  max={discountMode === 'percent' ? 100 : undefined}
                  step="any"
                  value={
                    discountMode === 'percent'
                      ? discountValue
                      : (discountValue ? Math.round(convertCurrency(discountValue) * 100) / 100 : 0)
                  }
                  onChange={(e) => {
                    const n = parseFloat(e.target.value) || 0;
                    setDiscountValue(discountMode === 'percent' ? n : fromDisplayToTRY(n));
                  }}
                  className="w-16 text-right border-b border-gray-300 outline-none bg-transparent text-sm font-semibold"
                />
                <span className="text-red-500 font-semibold text-sm">-{formatCurrency(viewDiscount, sym)}</span>
              </div>
            </div>
            {discountAmount > 0 && <div className="flex justify-between text-sm border-t border-dashed pt-2"><span className="text-gray-600">İndirimli Ara Toplam:</span><span className="font-semibold">{formatCurrency(viewDiscounted, sym)}</span></div>}
            <div className="flex justify-between text-sm items-center">
              <span className="text-gray-600">KDV (%20):</span>
              <div className="flex items-center gap-2">
                <button onClick={() => setShowVAT(true)} className={`px-2 py-0.5 rounded text-xs font-bold transition ${showVAT ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-500'}`}>Göster</button>
                <button onClick={() => setShowVAT(false)} className={`px-2 py-0.5 rounded text-xs font-bold transition ${!showVAT ? 'bg-red-600 text-white' : 'bg-gray-200 text-gray-500'}`}>Gizle</button>
                <span className="font-semibold">{formatCurrency(viewKdv, sym)}</span>
              </div>
            </div>
            <div className="flex justify-between text-sm items-center">
              <span className="text-gray-600">Kargo / Taşıma Bedeli:</span>
              <div className="flex items-center gap-1">
                <span className="text-xs text-gray-400">{sym}</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={shippingCost ? Math.round(convertCurrency(shippingCost) * 100) / 100 : 0}
                  onChange={(e) => setShippingCost(fromDisplayToTRY(parseFloat(e.target.value) || 0))}
                  className="w-24 text-right border-b border-gray-300 outline-none bg-transparent text-sm font-semibold"
                />
              </div>
            </div>
            {installment > 0 && (
              <div className="flex justify-between text-sm text-orange-600 items-center">
                <span>Taksit Farkı ({installment} taksit, %{installment * 3}):</span>
                <span className="font-semibold">+{formatCurrency(viewInstall, sym)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm items-center">
              <span className="text-gray-600">Yuvarla:</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="decimal"
                  value={roundTarget}
                  onChange={(e) => setRoundTarget(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') applyRoundedTotal(); }}
                  placeholder={Math.round(viewFinal).toLocaleString('tr-TR')}
                  className="w-28 text-right border-b border-gray-300 outline-none bg-transparent text-sm font-semibold"
                />
                <button
                  type="button"
                  onClick={applyRoundedTotal}
                  className="px-2 py-0.5 rounded text-xs font-bold bg-slate-800 text-white hover:bg-slate-700 transition"
                >
                  Uygula
                </button>
              </div>
            </div>
            <p className="text-[10px] text-gray-400 text-right -mt-1">Fark, her ürünün tutarına göre yüzdeyle dağılır.</p>
            <div className="flex justify-between text-xl font-extrabold text-gray-900 border-t-2 border-gray-800 pt-3 mt-2"><span>GENEL TOPLAM:</span><span>{formatCurrency(viewFinal, sym)}</span></div>
            <div className="text-right text-xs text-gray-500 italic">{numberToText(viewFinal, currency)}</div>
            <div className="pt-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Ödemeler</span>
                <button
                  type="button"
                  onClick={() => setPayments((list) => [...list, {
                    id: `pay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                    date: trDateToIso(getTodayDate()),
                    amount: 0,
                    type: 'nakit_havale',
                  }])}
                  className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900"
                >
                  + Ödeme ekle
                </button>
              </div>
              {payments.map((payment) => (
                <div key={payment.id} className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={payment.date}
                    onChange={(e) => setPayments((list) => list.map((row) => row.id === payment.id ? { ...row, date: e.target.value } : row))}
                    className="w-[7.4rem] shrink-0 bg-transparent border-b border-gray-200 text-[11px] text-gray-700 outline-none"
                  />
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={payment.amount ? Math.round(convertCurrency(payment.amount) * 100) / 100 : ''}
                    onChange={(e) => {
                      const amount = fromDisplayToTRY(parseFloat(e.target.value) || 0);
                      setPayments((list) => list.map((row) => row.id === payment.id ? { ...row, amount } : row));
                    }}
                    className="w-[4.8rem] text-right border-b border-gray-300 outline-none bg-transparent text-sm font-semibold"
                  />
                  <select
                    value={payment.type || ''}
                    onChange={(e) => setPayments((list) => list.map((row) => row.id === payment.id ? { ...row, type: e.target.value as PaymentType | '' } : row))}
                    className="min-w-0 flex-1 text-[10px] font-semibold border-b border-gray-200 outline-none bg-transparent py-0.5"
                  >
                    <option value="">Tip</option>
                    {(Object.keys(PAYMENT_TYPES) as PaymentType[]).map((key) => (
                      <option key={key} value={key}>{PAYMENT_TYPES[key]}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setPayments((list) => list.filter((row) => row.id !== payment.id))}
                    className="text-gray-300 hover:text-red-500 text-sm leading-none px-0.5"
                    aria-label="Ödemeyi sil"
                  >
                    ×
                  </button>
                </div>
              ))}
              {payments.filter((payment) => payment.amount > 0).length > 1 && (
                <div className="flex justify-between text-xs text-emerald-700">
                  <span>Ödenen</span>
                  <span className="font-semibold">{formatCurrency(convertCurrency(paidAmount), sym)}</span>
                </div>
              )}
            </div>
            <div className={`flex justify-between text-sm font-bold ${remainingAmount > 0.009 ? 'text-orange-600' : 'text-emerald-700'}`}>
              <span>Kalan:</span>
              <span>{formatCurrency(Math.max(0, viewRemaining), sym)}</span>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 p-3 shadow-sm">
        <div className="grid grid-cols-3 gap-2">
          {([
            ['taksit', 'Taksitli Ödeme (Kredi Kartı)', showInstallment],
            ['iban', 'Ödeme Bilgileri (IBAN)', showIban],
            ['kase', 'Kaşe', showStamp],
          ] as const).map(([id, label, on]) => (
            <button
              key={id}
              type="button"
              onClick={() => setQuoteTool(id)}
              className={`rounded-lg border px-3 py-3 text-left text-xs font-bold uppercase leading-snug transition ${quoteTool === id ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}
            >
              <span className="block">{label}</span>
              {on && <span className={`mt-1 block text-[10px] font-bold normal-case ${quoteTool === id ? 'text-emerald-200' : 'text-emerald-600'}`}>Teklifte açık</span>}
            </button>
          ))}
        </div>

        {quoteTool === 'taksit' && (
          <div className="mt-3 pt-3 border-t border-gray-100">
            <label className="inline-flex items-center gap-2 mb-3">
              <input type="checkbox" checked={showInstallment} onChange={(e) => {
                const checked = e.target.checked;
                setProjectTerms(current => ({
                  ...current, show_installment: checked, installment_count: checked ? current.installment_count : 0,
                }));
              }} className="accent-blue-600" />
              <span className="text-xs font-bold text-gray-500">Teklifte Göster</span>
            </label>
            {showInstallment && (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setProjectTerms(current => ({ ...current, installment_count: 0 }))} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${installment === 0 ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>Peşin</button>
                {[2,3,4,5,6,7,8,9,10,11,12].map(n => (
                  <button key={n} onClick={() => setProjectTerms(current => ({ ...current, installment_count: n }))} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${installment === n ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>
                    {n} Taksit <span className="text-[10px] opacity-75">(%{n*3})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {quoteTool === 'iban' && (
          <div className="mt-3 pt-3 border-t border-gray-100">
            <label className="inline-flex items-center gap-2 mb-3">
              <input type="checkbox" checked={showIban} onChange={(e) => {
                const checked = e.target.checked;
                setProjectTerms(current => ({ ...current, show_iban: checked }));
              }} className="accent-blue-600" />
              <span className="text-xs font-bold text-gray-500">Teklifte Göster</span>
            </label>
            {showIban && (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setProjectTerms(current => ({ ...current, selected_iban: 0 }))} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${selectedIban === 0 ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>Tümü</button>
                <button onClick={() => setProjectTerms(current => ({ ...current, selected_iban: 1 }))} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${selectedIban === 1 ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>Kurumsal (Güçlü Reklam)</button>
                <button onClick={() => setProjectTerms(current => ({ ...current, selected_iban: 2 }))} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${selectedIban === 2 ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>Bireysel (Buse Turancı)</button>
                <button onClick={() => setProjectTerms(current => ({ ...current, selected_iban: 3 }))} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${selectedIban === 3 ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>Kurumsal (Güçlü İnoks)</button>
              </div>
            )}
          </div>
        )}

        {quoteTool === 'kase' && (
          <div className="mt-3 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setProjectTerms(current => ({ ...current, show_stamp: !current.show_stamp }))}
              className={`h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${showStamp ? 'bg-indigo-700 text-white' : 'border border-gray-300 text-gray-600 hover:bg-gray-50'}`}
            >
              <PenLine className="w-3.5 h-3.5" />
              {showStamp ? 'Kaşe Eklendi' : 'Kaşe Ekle'}
            </button>
            {showStamp && (
              <div className="mt-3">
                <img src="/stamps/inoks-kase.png" alt="Kaşe önizleme" className="h-28 w-auto" style={{ mixBlendMode: 'multiply' }} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Conditions */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
        <h3 className="text-sm font-bold text-gray-700 uppercase mb-3">Şartlar ve Koşullar</h3>
        <RichEditor
          value={conditions}
          onChange={setConditions}
          placeholder="Şartlar ve koşullar (yazmak için tıklayın)"
          minHeight={45}
          toolbarOnFocus
          footer={automaticConditionList && (
            <div className="rich-content px-2 pb-2 text-sm">{automaticConditionList}</div>
          )}
        />
      </div>

      <section aria-labelledby="attachments-heading" className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="attachments-heading" className="flex items-center gap-2 text-sm font-bold text-gray-800">
              <Paperclip className="h-4 w-4" aria-hidden /> Ek Dokümanlar
            </h3>
            <p className="mt-1 text-xs text-gray-600">Her çizim PDF’in sonunda ayrı bir sayfada görünür.</p>
          </div>
          <label className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-blue-500 ${attachmentsBusy || attachments.length >= MAX_PROPOSAL_ATTACHMENTS ? 'border-gray-200 text-gray-400' : 'cursor-pointer border-gray-300 text-gray-800 hover:bg-gray-50'}`}>
            <ImagePlus className="h-4 w-4" aria-hidden />
            {attachmentsBusy ? 'Çizimler yükleniyor…' : 'Çizim Ekle'}
            <input
              type="file"
              aria-label="Çizim ekle"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={attachmentsBusy || attachments.length >= MAX_PROPOSAL_ATTACHMENTS}
              className="sr-only"
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = '';
                void addAttachments(files);
              }}
            />
          </label>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          PNG, JPG veya WebP · Dosya başına en fazla {ATTACHMENT_FILE_MB} MB · {attachments.length}/{MAX_PROPOSAL_ATTACHMENTS} çizim
        </p>
        <p className="mt-1 text-xs text-gray-500">Çizimler teklifle birlikte bu tarayıcıda saklanır.</p>
        {attachmentError && <p role="alert" className="mt-2 text-sm text-red-700">{attachmentError}</p>}
        {attachments.length > 0 && (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {attachments.map((attachment, index) => (
              <li key={attachment.id} className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 p-2">
                <img src={attachment.image} alt="" className="h-16 w-20 shrink-0 rounded border bg-white object-contain" />
                <label className="min-w-0 flex-1 text-xs font-medium text-gray-600">
                  Çizim {index + 1} başlığı
                  <input
                    type="text"
                    maxLength={ATTACHMENT_TITLE_LIMIT}
                    value={attachment.title}
                    onChange={(event) => {
                      const title = event.currentTarget.value;
                      setAttachments((current) => current.map((entry) => entry.id === attachment.id ? { ...entry, title } : entry));
                    }}
                    className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900"
                  />
                </label>
                <button
                  type="button"
                  aria-label={`Çizim ${index + 1} kaldır`}
                  onClick={() => {
                    setAttachments((current) => current.filter((entry) => entry.id !== attachment.id));
                    setAttachmentError('');
                  }}
                  className="rounded p-2 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Bottom Actions */}
      <div className="flex justify-between items-center">
        <div className="text-sm text-gray-500">{items.length} kalem ürün</div>
        <div className="flex gap-2">
          <button onClick={() => setIsPrintMode(true)} className="bg-gray-800 text-white px-6 py-3 rounded-lg font-bold flex items-center gap-2 hover:bg-gray-900"><Eye className="w-5 h-5" /> Önizle ve Yazdır</button>
        </div>
      </div>

      {/* Paketleri Yönet Modal */}
      <ListImportModal
        open={showListImport}
        products={brandProducts}
        onClose={() => setShowListImport(false)}
        onImport={importListRows}
      />

      {showPackageManager && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2"><Boxes className="w-5 h-5" /> Paketleri Yönet</h2>
                <p className="text-xs text-gray-400 mt-0.5">Ekleme ve silme tarayıcıda kalıcı kaydedilir.</p>
              </div>
              <div className="flex items-center gap-3">
                {pkgSaveNote && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">
                    <Check className="w-3.5 h-3.5" /> {pkgSaveNote}
                  </span>
                )}
                <button onClick={() => { setShowPackageManager(false); setEditingPackage(null); setPkgListSearch(''); }} className="p-2 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <div className="flex flex-1 min-h-0">
              <div className="w-80 border-r p-4 space-y-3 overflow-y-auto bg-gray-50/60">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2.5" />
                  <input type="text" value={pkgListSearch} onChange={(e) => setPkgListSearch(e.target.value)} placeholder="Paket ara..." className="w-full pl-8 p-2 border border-gray-300 rounded-lg text-sm bg-white" />
                </div>
                <div className="flex gap-2">
                  <input type="text" value={newPackageName} onChange={(e) => setNewPackageName(e.target.value)} placeholder="Yeni paket adı" className="flex-1 p-2 border border-gray-300 rounded-lg text-sm bg-white" onKeyDown={(e) => e.key === 'Enter' && createNewPackage()} />
                </div>
                <button onClick={createNewPackage} className="w-full py-2 bg-blue-600 text-white rounded-lg text-sm font-bold hover:bg-blue-700 flex items-center justify-center gap-1.5">
                  <Plus className="w-4 h-4" /> Yeni Paket
                </button>
                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wide pt-1">{brandPackages.length} paket</div>
                {brandPackages.filter((pkg) => !pkgListSearch.trim() || foldedIncludes(pkg.name, pkgListSearch)).map((pkg) => (
                  <div key={String(pkg.id)} className={`p-3 rounded-xl border bg-white transition ${String(editingPackage?.id) === String(pkg.id) ? 'border-blue-500 ring-2 ring-blue-200' : 'border-gray-200 hover:border-gray-300'}`}>
                    <button type="button" className="w-full text-left" onClick={() => setEditingPackage({ ...pkg, id: String(pkg.id) })}>
                      <div className="font-bold text-sm text-gray-900">{pkg.name}</div>
                      <div className="text-[10px] text-gray-400 mt-0.5">{pkg.items.length} ürün</div>
                    </button>
                    <div className="flex items-center gap-1 mt-2">
                      <button onClick={() => { loadPackageToProposal(pkg); setShowPackageManager(false); }} className="text-[10px] text-blue-600 font-bold hover:underline">Teklife yükle</button>
                      <span className="flex-1" />
                      <button onClick={() => duplicatePackage(pkg)} className="p-1 rounded hover:bg-blue-50" title="Çoğalt"><Copy className="w-3 h-3 text-blue-400" /></button>
                      <button onClick={() => deletePackageById(String(pkg.id))} className="p-1 rounded hover:bg-red-50" title="Sil"><Trash2 className="w-3 h-3 text-red-400" /></button>
                    </div>
                  </div>
                ))}
                {brandPackages.length === 0 && <p className="text-xs text-gray-400 text-center py-6">Henüz paket yok. Yukarıdan oluşturun.</p>}
              </div>

              <div className="flex-1 p-5 overflow-y-auto">
                {editingPackage ? (
                  <>
                    <input
                      type="text"
                      value={editingPackage.name}
                      onChange={(e) => renamePackage(e.target.value)}
                      className="text-lg font-bold text-gray-900 mb-4 w-full bg-transparent border-b border-transparent hover:border-gray-300 focus:border-blue-500 focus:outline-none pb-1"
                    />

                    <div className="border border-dashed border-gray-300 rounded-xl p-4 mb-4">
                      <h4 className="text-xs font-bold text-gray-500 mb-3 flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Pakete Ürün Ekle</h4>
                      <div className="relative mb-3">
                        <div className="flex items-center gap-2">
                          <Search className="w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            value={pkgProductSearch}
                            onChange={(e) => { setPkgProductSearch(e.target.value); setShowPkgProductSearch(e.target.value.length >= 2); }}
                            placeholder="Katalogdan ürün ara (isim, SKU, kategori)..."
                            className="flex-1 p-2 border border-gray-200 rounded-lg text-sm"
                          />
                        </div>
                        {showPkgProductSearch && pkgProductSearch.length >= 2 && (
                          <div className="absolute z-10 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                            {(() => {
                              const results = rankProducts(brandProducts, pkgProductSearch, 20);
                              return results.length > 0 ? results.map((p) => (
                                <button key={p.id} onClick={() => addProductToPackage(p)} className={`w-full text-left p-2 border-b border-gray-100 last:border-0 text-sm ${p.origin === 'website' ? 'bg-sky-50 hover:bg-sky-100' : 'hover:bg-blue-50'}`}>
                                  <div className={`font-medium ${p.origin === 'website' ? 'text-sky-800' : 'text-gray-900'}`}>{p.name}</div>
                                  <div className="text-[10px] text-gray-400">{p.origin === 'website' ? 'Site · ' : ''}{p.manufacturer} • {p.sku} • {p.currency} {ensureWebsiteNetPrice(p).price?.toLocaleString('tr-TR')}</div>
                                </button>
                              )) : <div className="p-3 text-xs text-gray-400 text-center">Ürün bulunamadı</div>;
                            })()}
                          </div>
                        )}
                      </div>
                      <details className="mb-1">
                        <summary className="text-xs text-gray-400 cursor-pointer hover:text-gray-600">Manuel ürün ekle</summary>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2 mb-3">
                          <input type="text" value={newPkgItem.product_link} onChange={(e) => setNewPkgItem({ ...newPkgItem, product_link: e.target.value })} placeholder="Link" className="p-2 border border-gray-200 rounded-lg text-sm" />
                          <input type="text" value={newPkgItem.name} onChange={(e) => setNewPkgItem({ ...newPkgItem, name: e.target.value })} placeholder="Ürün Adı" className="p-2 border border-gray-200 rounded-lg text-sm col-span-full" />
                          <input type="text" value={newPkgItem.image} onChange={(e) => setNewPkgItem({ ...newPkgItem, image: e.target.value })} placeholder="Görsel URL" className="p-2 border border-gray-200 rounded-lg text-sm" />
                          <input type="text" value={newPkgItem.description} onChange={(e) => setNewPkgItem({ ...newPkgItem, description: e.target.value })} placeholder="Açıklama" className="p-2 border border-gray-200 rounded-lg text-sm" />
                        </div>
                        <div className="grid grid-cols-4 gap-2 mb-3">
                          <input type="number" value={newPkgItem.price} onChange={(e) => setNewPkgItem({ ...newPkgItem, price: e.target.value })} placeholder="Fiyat" className="p-2 border border-gray-200 rounded-lg text-sm" />
                          <input type="number" value={newPkgItem.cost} onChange={(e) => setNewPkgItem({ ...newPkgItem, cost: e.target.value })} placeholder="Maliyet" className="p-2 border border-gray-200 rounded-lg text-sm" />
                          <input type="number" value={newPkgItem.quantity} onChange={(e) => setNewPkgItem({ ...newPkgItem, quantity: e.target.value })} placeholder="Adet" className="p-2 border border-gray-200 rounded-lg text-sm" min="1" />
                          <select value={newPkgItemCurrency} onChange={(e) => setNewPkgItemCurrency(e.target.value as any)} className="p-2 border border-gray-200 rounded-lg text-sm">
                            <option value="TRY">₺ TRY</option>
                            <option value="EUR">€ EUR</option>
                            <option value="USD">$ USD</option>
                            <option value="GBP">£ GBP</option>
                          </select>
                        </div>
                        <button onClick={addItemToPackage} className="w-full py-2 bg-green-600 text-white rounded-lg text-sm font-bold hover:bg-green-700">Pakete Ekle</button>
                      </details>
                    </div>

                    <div className="space-y-2">
                      {editingPackage.items.length === 0 && (
                        <div className="text-center text-sm text-gray-400 py-10 border border-dashed rounded-xl">Bu pakette henüz ürün yok. Yukarıdan ekleyin.</div>
                      )}
                      {editingPackage.items.map((item, idx) => (
                        <div key={item.id || `${idx}-${item.name}`} className="border border-gray-200 rounded-lg p-3">
                          <div className="flex items-start gap-3">
                            <div className="flex flex-col gap-0.5 pt-1">
                              <button type="button" onClick={() => movePackageItem(idx, -1)} disabled={idx === 0} className="p-0.5 rounded hover:bg-gray-100 disabled:opacity-30" title="Yukarı"><ChevronUp className="w-3.5 h-3.5 text-gray-400" /></button>
                              <button type="button" onClick={() => movePackageItem(idx, 1)} disabled={idx === editingPackage.items.length - 1} className="p-0.5 rounded hover:bg-gray-100 disabled:opacity-30" title="Aşağı"><ChevronDown className="w-3.5 h-3.5 text-gray-400" /></button>
                            </div>
                            <div className="relative w-12 h-12 flex-shrink-0 border rounded bg-white overflow-hidden group">
                              {item.image ? <img src={cafeMarktProxiedImage(item.image)} className="w-full h-full object-contain" /> : <div className="w-full h-full bg-gray-100" />}
                              <button
                                onClick={() => { const url = prompt('Yeni görsel URL:', item.image || ''); if (url !== null) updatePackageItem(idx, 'image', url); }}
                                className="absolute inset-0 bg-black/30 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                              ><ImagePlus className="w-3.5 h-3.5" /></button>
                            </div>
                            <div className="flex-1 min-w-0">
                              <input type="text" value={item.name} onChange={(e) => updatePackageItem(idx, 'name', e.target.value)} className="font-bold text-sm text-gray-900 w-full bg-transparent border-b border-transparent hover:border-gray-200 focus:border-blue-400 focus:outline-none" />
                              <div className="flex gap-2 mt-1.5 items-center flex-wrap">
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-gray-400">Adet:</span>
                                  <input type="number" value={item.quantity} onChange={(e) => updatePackageItem(idx, 'quantity', e.target.value)} className="w-10 text-xs text-center bg-gray-50 border border-gray-200 rounded" min="1" />
                                </div>
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-gray-400">Fiyat:</span>
                                  <input type="number" value={item.price} onChange={(e) => updatePackageItem(idx, 'price', e.target.value)} className="w-20 text-xs text-center bg-gray-50 border border-gray-200 rounded font-bold text-green-600" />
                                </div>
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-gray-400">Mal:</span>
                                  <input type="number" value={item.cost} onChange={(e) => updatePackageItem(idx, 'cost', e.target.value)} className="w-20 text-xs text-center bg-gray-50 border border-gray-200 rounded" />
                                </div>
                                <select value={item.currency || 'TRY'} onChange={(e) => updatePackageItem(idx, 'currency', e.target.value)} className="text-[10px] bg-gray-50 border border-gray-200 rounded px-1 py-0.5">
                                  <option value="TRY">₺</option>
                                  <option value="EUR">€</option>
                                  <option value="USD">$</option>
                                  <option value="GBP">£</option>
                                </select>
                              </div>
                            </div>
                            <button onClick={() => removeItemFromPackage(idx)} className="p-1.5 hover:bg-red-50 rounded flex-shrink-0" title="Ürünü paketten çıkar"><Trash2 className="w-3.5 h-3.5 text-red-400" /></button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {editingPackage.items.length > 0 && (
                      <button onClick={loadEditingPackageToProposal} className="w-full mt-4 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-bold hover:bg-blue-700 flex items-center justify-center gap-2">
                        <Package className="w-4 h-4" /> Teklife Yükle ({editingPackage.items.length} ürün)
                      </button>
                    )}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-gray-400 text-sm gap-2">
                    <Boxes className="w-10 h-10 text-gray-200" />
                    <p>Sol taraftan bir paket seçin veya yeni paket oluşturun.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hazır Açıklama/Not kartı */}
      {snippetTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSnippetTargetId(null)} />
          <div className="relative bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50 shrink-0">
              <h3 className="font-extrabold text-gray-800 flex items-center gap-2"><StickyNote className="w-4 h-4 text-blue-600" /> Hazır Açıklamalar</h3>
              <button onClick={() => setSnippetTargetId(null)} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-5 py-4 overflow-auto space-y-2">
              <p className="text-xs text-gray-400 mb-1">Bir nota tıkla → seçili ürünün açıklamasına eklenir.</p>
              {snippets.length === 0 && <p className="text-sm text-gray-400 italic py-2">Henüz kayıtlı not yok. Aşağıdan ekleyebilirsin.</p>}
              {snippets.map((s) => (
                <div key={s.id} className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 hover:border-blue-300 transition">
                  <button onClick={() => insertSnippet(s.text)} className="flex-1 text-left text-sm text-gray-700 rich-content" dangerouslySetInnerHTML={{ __html: renderRichHtml(s.text) }} />
                  <button onClick={() => insertSnippet(s.text)} className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded shrink-0 hover:bg-blue-100">+ Ekle</button>
                  <button onClick={() => deleteSnippet(s.id)} className="text-gray-300 hover:text-red-500 shrink-0" title="Notu sil"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
            <div className="px-5 py-4 border-t border-gray-100 bg-gray-50 shrink-0">
              <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1.5">Yeni Not Ekle (biçimlendirebilirsin)</label>
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0"><RichEditor value={newSnippet} onChange={setNewSnippet} placeholder="Örn: Deterjan pompası hariçtir." minHeight={44} /></div>
                <button onClick={addSnippet} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 shrink-0">Kaydet</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {productDetailId && (() => {
        const line = items.find((i) => i.id === productDetailId && i.type !== 'section');
        if (!line) return null;
        const setLine = (field: 'name' | 'image' | 'sku', value: string) => updateItem(line.id, field, value);
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={() => setProductDetailId(null)} />
            <div className="relative bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50 shrink-0">
                <div className="min-w-0">
                  <h3 className="font-extrabold text-gray-900">Ürün Detaylandır</h3>
                  <p className="text-xs text-gray-500 truncate">İsim ve görsel bu satıra yazılır. Fiyat aynı kalır.</p>
                </div>
                <button onClick={() => setProductDetailId(null)} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-400"><X className="w-5 h-5" /></button>
              </div>
              <div className="px-5 py-4 overflow-auto space-y-4">
                <div className="flex gap-4 items-start">
                  <div className="w-28 h-28 rounded-xl border bg-gray-50 overflow-hidden flex items-center justify-center shrink-0">
                    {line.image ? <img src={cafeMarktProxiedImage(line.image)} alt="" className="w-full h-full object-contain" /> : <ImagePlus className="w-8 h-8 text-gray-300" />}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 mb-1">Ürün adı</label>
                      <input type="text" value={line.name} onChange={(e) => setLine('name', e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg text-sm font-semibold" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 mb-1">Ürün kodu</label>
                      <input type="text" value={line.sku || ''} onChange={(e) => setLine('sku', e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="SKU" />
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-end">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">Görsel adresi</label>
                    <input type="text" value={line.image || ''} onChange={(e) => setLine('image', e.target.value)} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="https://..." />
                  </div>
                  <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gray-900 text-white text-sm font-bold cursor-pointer hover:bg-gray-800">
                    <ImagePlus className="w-4 h-4" /> Dosyadan seç
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        const url = await fileToProductImage(file);
                        if (url) setLine('image', url);
                      }}
                    />
                  </label>
                </div>
                {line.image && (
                  <button type="button" onClick={() => setLine('image', '')} className="text-xs font-bold text-red-500 hover:underline">Görseli kaldır</button>
                )}

                <div className="border-t border-gray-100 pt-4">
                  <h4 className="text-sm font-bold text-gray-700 uppercase mb-3">Ürünü değiştir</h4>
                  {allowSiteCatalog && (
                    <div className="mb-3">
                      <div className="flex items-center gap-1 mb-1.5">
                        <button type="button" onClick={() => { setDetailSiteSource('mutpro'); if (detailSiteQ.trim().length >= 2) handleDetailSiteInput(detailSiteQ, 'mutpro'); }} className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wide border ${detailSiteSource === 'mutpro' ? 'bg-indigo-700 text-white border-indigo-700' : 'bg-white text-indigo-800 border-indigo-200'}`}>MutPro</button>
                        <button type="button" onClick={() => { setDetailSiteSource('cafemarkt'); if (detailSiteQ.trim().length >= 2) handleDetailSiteInput(detailSiteQ, 'cafemarkt'); }} className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wide border ${detailSiteSource === 'cafemarkt' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-amber-700 border-amber-200'}`}>CafeMarkt</button>
                      </div>
                      <div className="relative">
                        <Globe className={`absolute left-2.5 top-2.5 w-3.5 h-3.5 ${detailSiteSource === 'cafemarkt' ? 'text-amber-600' : 'text-indigo-600'}`} />
                        <input
                          type="text"
                          value={detailSiteQ}
                          onChange={(e) => handleDetailSiteInput(e.target.value)}
                          onFocus={() => { if (detailSiteQ.trim().length >= 2) setDetailSiteOpen(true); }}
                          placeholder={detailSiteSource === 'cafemarkt' ? 'Sadece cafemarkt.com’da ara...' : 'Sadece mutpro.com’da ara...'}
                          className={`w-full pl-8 pr-3 py-2 rounded-lg text-sm outline-none ${detailSiteSource === 'cafemarkt' ? 'border border-amber-300 bg-amber-50' : 'border border-indigo-300 bg-indigo-50'}`}
                        />
                        {detailSiteOpen && detailSiteQ.trim().length >= 2 && (
                          <div className="mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-20 max-h-80 overflow-y-auto">
                            {detailSiteLoading && detailSiteHits.length === 0 ? (
                              <div className="px-3 py-3 text-xs text-gray-500">Aranıyor...</div>
                            ) : detailSiteHits.length === 0 ? (
                              <div className="px-3 py-3 text-xs text-gray-400">Ürün yok</div>
                            ) : detailSiteHits.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  replaceLineProduct(line.id, { name: p.name, image: p.image || '', sku: p.sku || '', product_link: p.product_link || '' });
                                  fillMutproSku(line.id, p.product_link || '', p.sku || '', p.mutpro_variant_id);
                                  detailSiteRequest.current?.abort();
                                  setDetailSiteLoading(false);
                                  setDetailSiteOpen(false);
                                  setDetailSiteQ('');
                                }}
                                className="w-full text-left px-3 py-2 border-b border-gray-50 hover:bg-sky-50 flex items-center gap-3"
                              >
                                <div className="w-10 h-10 rounded border bg-white overflow-hidden shrink-0">
                                  {p.image ? <img src={cafeMarktProxiedImage(p.image)} alt="" className="w-full h-full object-contain" /> : null}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-gray-900 line-clamp-1">{p.name}</div>
                                  {p.sku && <div className="text-[11px] font-bold text-gray-800 font-mono">{p.sku}</div>}
                                </div>
                              </button>
                            ))}
                            {detailSiteTotal > detailSiteHits.length && (
                              <div className="px-3 py-1.5 text-[10px] text-gray-400">{detailSiteHits.length} / {detailSiteTotal}</div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_88px_auto] gap-2 items-end">
                    <div className="relative">
                      <label className="block text-xs font-bold text-gray-500 mb-1">Ürün adı</label>
                      <input
                        type="text"
                        value={line.name}
                        onChange={(e) => {
                          const value = e.target.value;
                          setDetailAddName(value);
                          updateItem(line.id, 'name', value);
                          if (value.trim().length >= 2) {
                            setDetailAddHits(rankProducts(brandProducts, value, 40));
                            setDetailAddOpen(true);
                          } else {
                            setDetailAddHits([]);
                            setDetailAddOpen(false);
                          }
                        }}
                        onFocus={() => { if (line.name.trim().length >= 2 && detailAddHits.length) setDetailAddOpen(true); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') setDetailAddOpen(false); }}
                        className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                        placeholder="Ürün adı veya marka yazın..."
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 mb-1">Adet</label>
                      <input type="number" min={1} value={detailAddQty} onChange={(e) => { setDetailAddQty(e.target.value); updateItem(line.id, 'quantity', e.target.value); }} className="w-full p-2 border border-gray-300 rounded-lg text-sm" />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        replaceLineProduct(line.id, { name: line.name, quantity: parseInt(detailAddQty, 10) || 1 });
                        setDetailAddOpen(false);
                      }}
                      className={`py-2 px-4 rounded-lg text-white text-sm font-bold flex items-center justify-center gap-2 ${brand.buttonColor}`}
                    >
                      <Check className="w-4 h-4" /> Satıra yaz
                    </button>
                  </div>
                  {detailAddOpen && (
                    <div className="mt-2 bg-white border border-gray-200 rounded-xl shadow-sm max-h-80 overflow-y-auto">
                      {detailAddHits.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-gray-400">Ürün bulunamadı</div>
                      ) : detailAddHits.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            replaceLineProduct(line.id, { name: p.name, image: p.image || '', sku: p.sku || '', product_link: p.product_link || '' });
                            setDetailAddOpen(false);
                            setDetailAddHits([]);
                          }}
                          className="w-full text-left px-3 py-2.5 border-b border-gray-50 hover:bg-blue-50 flex items-center gap-3"
                        >
                          <div className="w-12 h-12 rounded border bg-gray-50 overflow-hidden shrink-0">
                            {p.image ? <img src={cafeMarktProxiedImage(p.image)} alt="" className="w-full h-full object-contain" /> : null}
                          </div>
                          <div className="min-w-0 text-sm font-semibold text-gray-900 line-clamp-2">{p.name}</div>
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="mt-2 text-[11px] text-gray-400">Seçtiğin ürün bu satırın adı ve görseli olur. Fiyat aynı kalır.</p>
                </div>
              </div>
              <div className="px-5 py-3 border-t border-gray-100 bg-gray-50 flex justify-end shrink-0">
                <button onClick={() => setProductDetailId(null)} className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-gray-900 hover:bg-gray-800">Kapat</button>
              </div>
            </div>
          </div>
        );
      })()}

      {showItemNotes && editId && notesItem && (
        <ProposalItemNotesPanel key={JSON.stringify([editId, notesItem.id])} proposalId={editId} itemId={notesItem.id}
          productName={notesItem.name} sku={notesItem.sku || ''} proposalNo={proposalNo} notesCache={notesCache}
          onClose={() => setNotesItemId(null)}
          onNoteCountChanged={count => mergeItemNoteCounts(editId, [{ itemId: String(notesItem.id), count }], true)} />
      )}

      {priceDetailId && (() => {
        const line = items.find((i) => i.id === priceDetailId);
        if (!line) return null;
        const picked = detailForm.currency;
        const symD = picked ? getCurrencySymbol(picked) : '';
        const saleN = parseFloat(detailForm.sale) || 0;
        const costN = parseFloat(detailForm.cost) || 0;
        const qtyN = Math.max(1, parseInt(detailForm.quantity, 10) || 1);
        const discN = Math.min(100, Math.max(0, parseFloat(detailForm.lineDisc) || 0));
        const saleTry = picked ? moneyIn(picked, saleN) : 0;
        const costTry = picked ? moneyIn(picked, costN) : 0;
        const profitTry = (saleTry * (1 - discN / 100) - costTry) * qtyN;
        const margin = costTry > 0 ? ((saleTry * (1 - discN / 100) - costTry) / costTry) * 100 : 0;
        const applyList = (kind: 'sale' | 'cost', listRaw: string, discRaw: string) => {
          const l = parseFloat(listRaw) || 0;
          const d = parseFloat(discRaw) || 0;
          const next = l > 0 ? (l * (1 - d / 100)).toFixed(2) : '';
          if (kind === 'sale') setDetailForm((f) => ({ ...f, saleList: listRaw, saleDisc: discRaw, sale: next }));
          else setDetailForm((f) => ({ ...f, costList: listRaw, costDisc: discRaw, cost: next }));
        };
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={() => setPriceDetailId(null)} />
            <div className="relative bg-white w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50 shrink-0">
                <div className="min-w-0">
                  <h3 className="font-extrabold text-gray-900">Detaylı Fiyat</h3>
                  <p className="text-xs text-gray-500 truncate">{line.name}</p>
                </div>
                <button onClick={() => setPriceDetailId(null)} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-400"><X className="w-5 h-5" /></button>
              </div>
              <div className="px-5 py-4 overflow-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">Fiyatın para birimi</label>
                    <select
                      value={detailForm.currency}
                      onChange={(e) => {
                        const next = e.target.value as '' | 'TRY' | 'EUR' | 'USD' | 'GBP';
                        setDetailForm((f) => {
                          if (!next || !f.currency || next === f.currency) return { ...f, currency: next };
                          const out = (amount: number) => {
                            const asTry = moneyIn(f.currency as 'TRY' | 'EUR' | 'USD' | 'GBP', amount);
                            if (next === 'TRY') return asTry;
                            const rate = next === 'EUR' ? eurRate : next === 'USD' ? usdRate : gbpRate;
                            return rate > 0 ? asTry / rate : asTry;
                          };
                          return {
                            ...f,
                            currency: next,
                            sale: moneyText(out(parseFloat(f.sale) || 0)),
                            cost: moneyText(out(parseFloat(f.cost) || 0)),
                            saleList: '',
                            saleDisc: '',
                            costList: '',
                            costDisc: '',
                          };
                        });
                      }}
                      className="w-full p-2 border border-gray-300 rounded-lg text-sm font-bold"
                    >
                      <option value="">Seçiniz</option>
                      <option value="TRY">₺ TRY</option>
                      <option value="EUR">€ EUR</option>
                      <option value="USD">$ USD</option>
                      <option value="GBP">£ GBP</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">Adet</label>
                    <input type="number" min={1} value={detailForm.quantity} onChange={(e) => setDetailForm((f) => ({ ...f, quantity: e.target.value }))} className="w-full p-2 border border-gray-300 rounded-lg text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">Satış{symD ? ` (${symD})` : ''}</label>
                    <input type="number" value={detailForm.sale} disabled={!picked} onChange={(e) => setDetailForm((f) => ({ ...f, sale: e.target.value, saleList: '', saleDisc: '' }))} className="w-full p-2 border border-gray-300 rounded-lg text-sm disabled:bg-gray-50" placeholder={picked ? '0' : 'Önce para birimi seç'} />
                    <div className="flex gap-1 mt-1 items-center">
                      <input type="number" value={detailForm.saleList} onChange={(e) => applyList('sale', e.target.value, detailForm.saleDisc)} className="flex-1 p-1.5 border border-blue-200 rounded text-xs bg-blue-50" placeholder="Liste fiyatı" />
                      <input type="number" value={detailForm.saleDisc} onChange={(e) => applyList('sale', detailForm.saleList, e.target.value)} className="w-16 p-1.5 border border-blue-200 rounded text-xs bg-blue-50 text-center" placeholder="%" />
                      <span className="text-xs text-blue-500 font-bold">%</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">Alış Maliyeti{symD ? ` (${symD})` : ''}</label>
                    <input type="number" value={detailForm.cost} disabled={!picked} onChange={(e) => setDetailForm((f) => ({ ...f, cost: e.target.value, costList: '', costDisc: '' }))} className="w-full p-2 border border-gray-300 rounded-lg text-sm disabled:bg-gray-50" placeholder={picked ? '0' : 'Önce para birimi seç'} />
                    <div className="flex gap-1 mt-1 items-center">
                      <input type="number" value={detailForm.costList} onChange={(e) => applyList('cost', e.target.value, detailForm.costDisc)} className="flex-1 p-1.5 border border-orange-200 rounded text-xs bg-orange-50" placeholder="Liste fiyatı" />
                      <input type="number" value={detailForm.costDisc} onChange={(e) => applyList('cost', detailForm.costList, e.target.value)} className="w-16 p-1.5 border border-orange-200 rounded text-xs bg-orange-50 text-center" placeholder="%" />
                      <span className="text-xs text-orange-500 font-bold">%</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">Satır İndirimi %</label>
                    <input type="number" value={detailForm.lineDisc} onChange={(e) => setDetailForm((f) => ({ ...f, lineDisc: e.target.value }))} className="w-full p-2 border border-gray-300 rounded-lg text-sm" placeholder="0" />
                  </div>
                </div>
                <div className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 space-y-1">
                  <div className="flex justify-between"><span>Satış TL</span><span className="font-bold text-gray-900">₺{saleTry.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                  <div className="flex justify-between"><span>Alış TL</span><span className="font-bold text-gray-900">₺{costTry.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                  <div className="flex justify-between"><span>Kâr</span><span className={`font-bold ${profitTry >= 0 ? 'text-green-700' : 'text-red-600'}`}>₺{profitTry.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · %{margin.toFixed(0)}</span></div>
                </div>
              </div>
              <div className="px-5 py-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-2 shrink-0">
                <button onClick={() => setPriceDetailId(null)} className="px-4 py-2 rounded-lg text-sm font-bold text-gray-600 hover:bg-gray-100">Vazgeç</button>
                <button onClick={savePriceDetail} disabled={!picked} className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-green-600 hover:bg-green-700 disabled:bg-gray-300">Satıra Yaz</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
