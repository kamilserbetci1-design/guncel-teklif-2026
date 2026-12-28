'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';
import type { Product, Customer, Proposal, PackageTemplate, ProposalItem, Order } from './types';
import { baseProposalNo, groupProposalsByRevision } from './proposal-revisions';
import { supabase, isSupabaseConfigured } from './supabase';
import { mergeRegisteredWithWebsite } from './guclu-mutfak-catalog';
import { readProposalProjectTerms } from './proposal-project-terms';
import { projectTermsForSave, readProposalPayments } from './proposal-payments';

// Önizleme için yalnızca bağlı teklifin revizyonlarını oku. Genel senkronizasyon
// yerel taslakları da sunucuya yazabildiğinden burada çalıştırılmaz.
export async function latestJobProposal(source: Proposal, proposals: Proposal[]) {
  const base = baseProposalNo(source.proposal_no);
  let family = proposals.filter(p => p.brand_id === source.brand_id &&
    (p.id === source.id || (base && baseProposalNo(p.proposal_no).toUpperCase() === base.toUpperCase())));
  if (isSupabaseConfigured()) {
    let request = supabase.from('proposals').select('*').eq('brand_id', source.brand_id);
    request = base ? request.ilike('proposal_no', base.replace(/[\\%_]/g, c => '\\' + c) + '%') : request.eq('id', source.id);
    const { data, error } = await request;
    if (error || !data) throw new Error('Güncel teklif alınamadı. Bağlantıyı kontrol edip tekrar dene.');
    const local = new Map(family.map(p => [p.id, p]));
    family = data.map(row => proposalFromRemoteRow(row, local.get(row.id)));
  }
  const group = groupProposalsByRevision(family).find(g => g.revisions.some(p => p.id === source.id));
  if (!group) throw new Error('Bağlı teklif bulunamadı. İş takibini yenileyin.');
  return group.latest;
}

function proposalColumnFromError(message: string): string | null {
  const match =
    message.match(/Could not find the '([^']+)' column/i) ||
    message.match(/column (?:public\.)?proposals\.([a-z0-9_]+) does not exist/i);
  return match?.[1] || null;
}

function proposalDbRow(proposal: Proposal): Record<string, unknown> {
  return {
    id: proposal.id,
    brand_id: proposal.brand_id,
    proposal_no: proposal.proposal_no,
    proposal_date: proposal.proposal_date,
    project_name: proposal.project_name,
    project_terms: projectTermsForSave(proposal.project_terms, proposal.payments),
    payments: readProposalPayments(proposal),
    customer_name: proposal.customer_name,
    customer_phone: proposal.customer_phone,
    customer_city: proposal.customer_city,
    customer_address: proposal.customer_address,
    prepared_by: proposal.prepared_by,
    items: proposal.items,
    discount_value: proposal.discount_value,
    currency: proposal.currency,
    include_vat: proposal.include_vat,
    conditions: proposal.conditions,
    global_hide_prices: proposal.global_hide_prices,
    status: proposal.status,
    total: proposal.total,
    paid_amount: proposal.paid_amount || 0,
    payment_type: proposal.payment_type || '',
    discount_type: proposal.discount_type,
    discount_percent: proposal.discount_percent,
    custom_header_name: proposal.custom_header_name || '',
    custom_header_logo: proposal.custom_header_logo || '',
    show_stamp: proposal.show_stamp || false,
    fx_eur: proposal.fx_eur,
    fx_usd: proposal.fx_usd,
    fx_gbp: proposal.fx_gbp,
  };
}

function proposalFromRemoteRow(row: Proposal, local?: Proposal): Proposal {
  return {
    id: row.id,
    brand_id: row.brand_id,
    proposal_no: row.proposal_no || '',
    proposal_date: row.proposal_date || '',
    created_at: row.created_at,
    project_name: row.project_name || '',
    project_terms: readProposalProjectTerms(row.project_terms) ?? local?.project_terms,
    customer_name: row.customer_name || '',
    customer_phone: row.customer_phone || '',
    customer_city: row.customer_city || '',
    customer_address: row.customer_address || '',
    prepared_by: row.prepared_by || '',
    items: row.items || [],
    attachments: local?.attachments,
    discount_value: row.discount_value || 0,
    discount_type: row.discount_type || undefined,
    discount_percent: row.discount_percent || undefined,
    paid_amount: row.paid_amount || 0,
    payment_type: row.payment_type || '',
    payments: readProposalPayments(row),
    currency: row.currency || 'TRY',
    include_vat: row.include_vat ?? true,
    conditions: row.conditions || '',
    global_hide_prices: row.global_hide_prices || false,
    status: row.status || 'draft',
    total: row.total || 0,
    custom_header_name: row.custom_header_name || '',
    custom_header_logo: row.custom_header_logo || '',
    show_stamp: !!row.show_stamp,
    fx_eur: row.fx_eur ? Number(row.fx_eur) : undefined,
    fx_usd: row.fx_usd ? Number(row.fx_usd) : undefined,
    fx_gbp: row.fx_gbp ? Number(row.fx_gbp) : undefined,
  };
}

async function supabaseSaveProposal(
  kind: 'upsert' | 'update',
  payload: Record<string, unknown>,
  id?: string
) {
  const row: Record<string, unknown> = { ...payload };
  for (let i = 0; i < 12; i++) {
    const query =
      kind === 'upsert'
        ? supabase.from('proposals').upsert(row)
        : supabase.from('proposals').update(row).eq('id', id as string);
    const { error } = await query;
    if (!error) return;
    const column = proposalColumnFromError(error.message || '');
    if (column && Object.prototype.hasOwnProperty.call(row, column)) {
      delete row[column];
      continue;
    }
    console.error(`Supabase ${kind}Proposal error:`, error);
    return;
  }
}

// ---------- IndexedDB storage (localStorage 5 MB limitini kaldırır) ----------
const DB_NAME = 'teklif-yonetim-db';
const STORE_NAME = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
  }
  return dbPromise;
}

const indexedDBStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    if (typeof window === 'undefined') return null;
    try {
      // Tek seferlik localStorage → IndexedDB göçü
      const local = localStorage.getItem(name);
      if (local) {
        try {
          const db = await getDB();
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(local, name);
          await new Promise<void>((r) => { tx.oncomplete = () => r(); });
          localStorage.removeItem(name);
        } catch { /* göç başarısız, local veriyle devam */ }
        return local;
      }
      const db = await getDB();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(name);
      return new Promise((resolve) => {
        req.onsuccess = () => resolve((req.result as string) ?? null);
        req.onerror = () => resolve(null);
      });
    } catch { return null; }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (typeof window === 'undefined') return;
    try {
      const db = await getDB();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, name);
      await new Promise<void>((r) => { tx.oncomplete = () => r(); tx.onerror = () => r(); });
    } catch (err) { console.error('IndexedDB setItem error:', err); }
  },
  removeItem: async (name: string): Promise<void> => {
    if (typeof window === 'undefined') return;
    try {
      const db = await getDB();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(name);
      await new Promise<void>((r) => { tx.oncomplete = () => r(); tx.onerror = () => r(); });
    } catch (err) { console.error('IndexedDB removeItem error:', err); }
  },
};
// ---------- end IndexedDB storage ----------

interface AppState {
  _hasHydrated: boolean;
  setHasHydrated: (v: boolean) => void;

  currentBrand: string;
  setCurrentBrand: (brand: string) => void;

  // Products (synced with Supabase)
  products: Product[];
  catalogLoading: boolean;
  websiteCatalog: { loading: boolean; fetched: number; total: number };
  setProducts: (products: Product[]) => void;
  addProduct: (product: Product) => Promise<void>;
  updateProduct: (id: string, data: Partial<Product>) => Promise<void>;
  removeProduct: (id: string) => Promise<void>;
  fetchProducts: () => Promise<void>;

  // Customers (synced with Supabase)
  customers: Customer[];
  setCustomers: (customers: Customer[]) => void;
  addCustomer: (customer: Customer) => Promise<void>;
  updateCustomer: (id: string, data: Partial<Customer>) => Promise<void>;
  removeCustomer: (id: string) => Promise<void>;
  fetchCustomers: () => Promise<void>;

  // Proposals (synced with Supabase)
  proposals: Proposal[];
  setProposals: (proposals: Proposal[]) => void;
  addProposal: (proposal: Proposal) => Promise<void>;
  updateProposal: (id: string, data: Partial<Proposal>, options?: { requireSync: boolean }) => Promise<void>;
  removeProposal: (id: string) => Promise<void>;
  fetchProposal: (id: string, signal: AbortSignal) => Promise<Proposal | null>;
  fetchProposals: () => Promise<void>;

  // Packages (synced with Supabase)
  packages: PackageTemplate[];
  setPackages: (packages: PackageTemplate[]) => void;
  addPackage: (pkg: PackageTemplate) => Promise<void>;
  updatePackage: (id: string, data: Partial<PackageTemplate>) => Promise<void>;
  removePackage: (id: string) => Promise<void>;
  fetchPackages: () => Promise<void>;
  deletedPackageIds: string[];

  // Orders (synced with Supabase)
  orders: Order[];
  setOrders: (orders: Order[]) => void;
  addOrder: (order: Order) => Promise<void>;
  updateOrder: (id: string, data: Partial<Order>, expected?: Order) => Promise<void>;
  removeOrder: (id: string) => Promise<void>;
  fetchOrders: () => Promise<void>;


  // Fetch all data from Supabase at once
  fetchAllData: () => Promise<void>;

  // Current proposal being edited
  currentItems: ProposalItem[];
  setCurrentItems: (items: ProposalItem[]) => void;
  addCurrentItem: (item: ProposalItem) => void;
  removeCurrentItem: (id: string) => void;
  updateCurrentItem: (id: string, data: Partial<ProposalItem>) => void;

  // Exchange rates
  rates: { usd: number; eur: number; gbp: number };
  setRates: (rates: { usd: number; eur: number; gbp: number }) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      _hasHydrated: false,
      setHasHydrated: (v) => set({ _hasHydrated: v }),

      currentBrand: '',
      setCurrentBrand: (brand) => set({ currentBrand: brand }),

      products: [],
      catalogLoading: true,
      websiteCatalog: { loading: false, fetched: 0, total: 0 },
      setProducts: (products) => set({ products }),
      addProduct: async (product) => {
        set((s) => ({ products: [...s.products, product] }));
        if (isSupabaseConfigured() && product.origin !== 'website' && product.origin !== 'cafemarkt') {
          (async () => { try { const { error } = await supabase.from('products').upsert(product); if (error) console.error('Supabase addProduct error:', error); } catch (e: unknown) { console.error('Supabase addProduct network error:', e); } })();
        }
      },
      updateProduct: async (id, data) => {
        set((s) => ({ products: s.products.map((p) => (p.id === id ? { ...p, ...data } : p)) }));
        const current = get().products.find((p) => p.id === id);
        if (isSupabaseConfigured() && current?.origin !== 'website' && current?.origin !== 'cafemarkt' && data.origin !== 'website' && data.origin !== 'cafemarkt') {
          (async () => { try { const { error } = await supabase.from('products').update({ ...data, updated_at: new Date().toISOString() }).eq('id', id); if (error) console.error('Supabase updateProduct error:', error); } catch (e: unknown) { console.error('Supabase updateProduct network error:', e); } })();
        }
      },
      removeProduct: async (id) => {
        const current = get().products.find((p) => p.id === id);
        set((s) => ({ products: s.products.filter((p) => p.id !== id) }));
        if (isSupabaseConfigured() && current?.origin !== 'website' && current?.origin !== 'cafemarkt') {
          (async () => { try { const { error } = await supabase.from('products').delete().eq('id', id); if (error) console.error('Supabase removeProduct error:', error); } catch (e: unknown) { console.error('Supabase removeProduct network error:', e); } })();
        }
      },
      fetchProducts: async () => {
        if (!isSupabaseConfigured()) return;
        try {
          // Tüm ürünleri çek (1000 limit aşımı için pagination)
          let allProducts: Product[] = [];
          let page = 0;
          const PAGE_SIZE = 1000;
          while (true) {
            const { data, error } = await supabase.from('products').select('*').range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
            if (error) { console.error('Supabase fetchProducts error:', error); break; }
            if (!data || data.length === 0) break;
            allProducts = allProducts.concat(data as Product[]);
            if (data.length < PAGE_SIZE) break;
            page++;
          }
          if (allProducts.length > 0) {
            const website = get().products.filter((p) => p.origin === 'website' || p.origin === 'cafemarkt');
            set({ products: mergeRegisteredWithWebsite(allProducts, website) });
          }
        } catch (e) { console.error('Supabase fetchProducts network error:', e); }
      },

      customers: [],
      setCustomers: (customers) => set({ customers }),
      addCustomer: async (customer) => {
        set((s) => ({ customers: [...s.customers, customer] }));
        if (isSupabaseConfigured()) {
          (async () => { try { const { error } = await supabase.from('customers').upsert(customer); if (error) console.error('Supabase addCustomer error:', error); } catch (e: unknown) { console.error('Supabase addCustomer network error:', e); } })();
        }
      },
      updateCustomer: async (id, data) => {
        set((s) => ({ customers: s.customers.map((c) => (c.id === id ? { ...c, ...data } : c)) }));
        if (isSupabaseConfigured()) {
          (async () => { try { const { error } = await supabase.from('customers').update(data).eq('id', id); if (error) console.error('Supabase updateCustomer error:', error); } catch (e: unknown) { console.error('Supabase updateCustomer network error:', e); } })();
        }
      },
      removeCustomer: async (id) => {
        set((s) => ({ customers: s.customers.filter((c) => c.id !== id) }));
        if (isSupabaseConfigured()) {
          (async () => { try { const { error } = await supabase.from('customers').delete().eq('id', id); if (error) console.error('Supabase removeCustomer error:', error); } catch (e: unknown) { console.error('Supabase removeCustomer network error:', e); } })();
        }
      },
      fetchCustomers: async () => {
        if (!isSupabaseConfigured()) return;
        try {
          const { data, error } = await supabase.from('customers').select('*').order('created_at', { ascending: false });
          if (error) { console.error('Supabase fetchCustomers error:', error); return; }
          if (data && data.length > 0) {
            // Supabase = tek kaynak (source of truth)
            set({ customers: data as Customer[] });
          } else {
            // Supabase boşsa local müşterileri koru ve Supabase'e yaz
            const localCustomers = get().customers;
            if (localCustomers.length > 0) {
              console.log(`📤 ${localCustomers.length} local müşteri Supabase'e aktarılıyor...`);
              supabase.from('customers').upsert(localCustomers).then(({ error: uErr }) => {
                if (uErr) console.error('Supabase müşteri aktarım hatası:', uErr);
                else console.log('✅ Müşteriler Supabase\'e aktarıldı.');
              });
            }
          }
        } catch (e) { console.error('Supabase fetchCustomers network error:', e); }
      },

      proposals: [],
      setProposals: (proposals) => set({ proposals }),

      addProposal: async (proposal) => {
        set((s) => ({ proposals: [proposal, ...s.proposals] }));
        if (isSupabaseConfigured()) {
          try {
            await supabaseSaveProposal('upsert', proposalDbRow(proposal));
          } catch (e: unknown) { console.error('Supabase addProposal network error:', e); }
        }
      },

      updateProposal: async (id, data, options) => {
        const next: Partial<Proposal> = { ...data };
        if ('payments' in data || 'project_terms' in data) {
          const current = get().proposals.find((proposal) => proposal.id === id);
          const project_terms = projectTermsForSave(
            'project_terms' in data ? data.project_terms : current?.project_terms,
            'payments' in data ? data.payments : current?.payments,
          );
          next.project_terms = (project_terms || undefined) as Proposal['project_terms'];
          next.payments = readProposalPayments({
            payments: 'payments' in data ? data.payments : current?.payments,
            project_terms,
            paid_amount: data.paid_amount ?? current?.paid_amount,
            payment_type: data.payment_type ?? current?.payment_type,
            proposal_date: data.proposal_date || current?.proposal_date,
          });
        }
        // İş takibinde hata olursa form açık kalmalı, bakiye değişmemeli.
        if (options?.requireSync && isSupabaseConfigured()) {
          const changes = { ...next };
          delete changes.payments;
          delete changes.attachments;
          const { error, data: saved } = await supabase.from('proposals')
            .update({ ...changes, updated_at: new Date().toISOString() })
            .eq('id', id).select('id').single();
          if (error || !saved) throw error || new Error('Teklif güncellenemedi.');
        }
        set((s) => ({
          proposals: s.proposals.map((p) => (p.id === id ? { ...p, ...next } : p)),
        }));
        if (!options?.requireSync && isSupabaseConfigured()) {
          // Drawings stay in IndexedDB. The shared proposals table is accessible with the anon key.
          const remoteData = { ...next };
          delete remoteData.attachments;
          try {
            await supabaseSaveProposal('update', { ...remoteData, updated_at: new Date().toISOString() }, id);
          } catch (e: unknown) { console.error('Supabase updateProposal network error:', e); }
        }
      },

      removeProposal: async (id) => {
        set((s) => ({ proposals: s.proposals.filter((p) => p.id !== id) }));
        // Supabase arka planda senkronize
        if (isSupabaseConfigured()) {
          (async () => { try { const { error } = await supabase.from('proposals').delete().eq('id', id); if (error) console.error('Supabase removeProposal error:', error); } catch (e: unknown) { console.error('Supabase removeProposal network error:', e); } })();
        }
      },

      fetchProposal: async (id, signal) => {
        if (!isSupabaseConfigured()) return null;
        try {
          const { data, error } = await supabase
            .from('proposals')
            .select('*')
            .eq('id', id)
            .abortSignal(signal)
            .maybeSingle();
          if (error) throw error;
          if (!data || signal.aborted) return null;
          const proposal = proposalFromRemoteRow(data, get().proposals.find((entry) => entry.id === id));
          set((state) => ({
            proposals: state.proposals.some((entry) => entry.id === id)
              ? state.proposals.map((entry) => entry.id === id ? proposal : entry)
              : [...state.proposals, proposal],
          }));
          return proposal;
        } catch (error) {
          if (!signal.aborted) console.error('Supabase fetchProposal error:', error);
          return null;
        }
      },

      fetchProposals: async () => {
        if (!isSupabaseConfigured()) return;
        try {
        const { data, error } = await supabase
          .from('proposals')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) {
          console.error('Supabase fetchProposals error:', error);
          return;
        }
        if (data) {
          const localProposals = get().proposals;
          const localById = new Map(localProposals.map((proposal) => [proposal.id, proposal]));
          const supabaseProposals = data.map((row) => proposalFromRemoteRow(row, localById.get(row.id)));
          const remoteIds = new Set(supabaseProposals.map((p) => p.id));
          const unsynced = localProposals.filter((p) => !remoteIds.has(p.id));
          set({ proposals: [...unsynced, ...supabaseProposals] });
          if (unsynced.length > 0) {
            unsynced.forEach((p) => {
              supabaseSaveProposal('upsert', proposalDbRow(p)).catch((e: unknown) => {
                console.error('Supabase unsynced proposal retry error:', e);
              });
            });
          }
          const probe = await supabase.from('proposals').select('project_terms').limit(1);
          if (!probe.error) {
            data.forEach((row: { id: string }) => {
              const local = localById.get(row.id);
              const remoteTerms = readProposalProjectTerms((row as { project_terms?: unknown }).project_terms);
              const localTerms = local?.project_terms;
              if (remoteTerms) return;
              if (!localTerms?.job_tracked && !(localTerms?.job_ledger?.length)) return;
              const project_terms = projectTermsForSave(localTerms, local?.payments);
              if (!project_terms) return;
              supabaseSaveProposal('update', { project_terms, updated_at: new Date().toISOString() }, row.id).catch((e: unknown) => {
                console.error('Supabase job terms sync error:', e);
              });
            });
          }
        }
        } catch (e) { console.error('Supabase fetchProposals network error:', e); }
      },

      packages: [],
      deletedPackageIds: [],
      setPackages: (packages) => set({ packages: packages.map((p) => ({ ...p, id: String(p.id) })) }),
      addPackage: async (pkg) => {
        const id = String(pkg.id);
        const normalized = { ...pkg, id };
        set((s) => ({
          packages: s.packages.some((p) => String(p.id) === id)
            ? s.packages.map((p) => (String(p.id) === id ? normalized : p))
            : [...s.packages, normalized],
          deletedPackageIds: (s.deletedPackageIds || []).filter((d) => d !== id),
        }));
        if (isSupabaseConfigured()) {
          try {
            const { error } = await supabase.from('packages').upsert({ id, brand_id: pkg.brand_id, name: pkg.name, items: pkg.items });
            if (error) console.error('Supabase addPackage error:', error);
          } catch (e: unknown) { console.error('Supabase addPackage network error:', e); }
        }
      },
      updatePackage: async (id, data) => {
        const nid = String(id);
        set((s) => ({
          packages: s.packages.map((p) => (String(p.id) === nid ? { ...p, ...data, id: nid } : p)),
        }));
        if (isSupabaseConfigured()) {
          try {
            const { error } = await supabase.from('packages').upsert({
              id: nid,
              ...(data.brand_id ? { brand_id: data.brand_id } : {}),
              ...(data.name != null ? { name: data.name } : {}),
              ...(data.items ? { items: data.items } : {}),
            });
            if (error) console.error('Supabase updatePackage error:', error);
          } catch (e: unknown) { console.error('Supabase updatePackage network error:', e); }
        }
      },
      removePackage: async (id) => {
        const nid = String(id);
        set((s) => ({
          packages: s.packages.filter((p) => String(p.id) !== nid),
          deletedPackageIds: Array.from(new Set([...(s.deletedPackageIds || []), nid])),
        }));
        if (isSupabaseConfigured()) {
          try {
            const { error } = await supabase.from('packages').delete().eq('id', nid);
            if (error) console.error('Supabase removePackage error:', error);
          } catch (e: unknown) { console.error('Supabase removePackage network error:', e); }
        }
      },
      fetchPackages: async () => {
        if (!isSupabaseConfigured()) return;
        try {
          const { data, error } = await supabase.from('packages').select('*').order('created_at', { ascending: false });
          if (error) { console.error('Supabase fetchPackages error:', error); return; }
          if (data) {
            const deleted = new Set((get().deletedPackageIds || []).map(String));
            const current = get().packages || [];
            const currentById = new Map(current.map((p) => [String(p.id), p]));
            data.forEach((row: any) => {
              const id = String(row.id);
              if (deleted.has(id)) return;
              if (!currentById.has(id)) {
                currentById.set(id, { id, brand_id: row.brand_id, name: row.name, items: row.items || [] });
              }
            });
            set({ packages: Array.from(currentById.values()) });
          }
        } catch (e) { console.error('Supabase fetchPackages network error:', e); }
      },

      orders: [],
      setOrders: (orders) => set({ orders }),
      addOrder: async (order) => {
        const created = { ...order, updated_at: new Date().toISOString() };
        set((s) => ({ orders: [created, ...s.orders] }));
        if (isSupabaseConfigured()) {
          try {
            const { error } = await supabase.from('orders').upsert(created);
            if (error) console.error('Supabase addOrder error:', error);
          } catch (e: unknown) { console.error('Supabase addOrder network error:', e); }
        }
      },
      updateOrder: async (id, data, expected) => {
        const updated_at = new Date().toISOString();
        // Önizleme açıkken başka bir cihaz durumu değiştirmişse revizyonu durdur.
        if (expected) {
          const current = get().orders.find(o => o.id === id);
          if (current !== expected) throw new Error('Sipariş değişti. Önizlemeyi yeniden açın.');
          if (isSupabaseConfigured()) {
            let query = supabase.from('orders').update({ ...data, updated_at }).eq('id', id).eq('brand_id', expected.brand_id);
            if (expected.updated_at) query = query.eq('updated_at', expected.updated_at);
            else query = query.eq('items', JSON.stringify(expected.items)).eq('status', expected.status);
            const { data: saved, error } = await query.select('*').single();
            if (error || !saved) throw new Error('Sipariş kaydedilemedi. Sayfayı yenileyip son durumu kontrol edin.');
            set(s => ({ orders: s.orders.map(o => o.id === id ? saved as Order : o) }));
            return;
          }
        }
        set((s) => ({ orders: s.orders.map((o) => (o.id === id ? { ...o, ...data, updated_at } : o)) }));
        if (isSupabaseConfigured()) {
          try {
            const { error } = await supabase.from('orders').update({ ...data, updated_at }).eq('id', id);
            if (error) console.error('Supabase updateOrder error:', error);
          } catch (e: unknown) { console.error('Supabase updateOrder network error:', e); }
        }
      },
      removeOrder: async (id) => {
        set((s) => ({ orders: s.orders.filter((o) => o.id !== id) }));
        if (isSupabaseConfigured()) {
          try {
            const { error } = await supabase.from('orders').delete().eq('id', id);
            if (error) console.error('Supabase removeOrder error:', error);
          } catch (e: unknown) { console.error('Supabase removeOrder network error:', e); }
        }
      },
      fetchOrders: async () => {
        if (!isSupabaseConfigured()) return;
        try {
          const { data, error } = await supabase.from('orders').select('*').order('created_at', { ascending: false });
          if (error) { console.error('Supabase fetchOrders error:', error); return; }
          if (data) {
            set({ orders: data as Order[] });
          }
        } catch (e) { console.error('Supabase fetchOrders network error:', e); }
      },

      fetchAllData: async () => {
        if (!isSupabaseConfigured()) return;
        const store = get() as AppState;
        await Promise.all([store.fetchProducts(), store.fetchCustomers(), store.fetchProposals(), store.fetchPackages(), store.fetchOrders()]);
      },

      currentItems: [],
      setCurrentItems: (items) => set({ currentItems: items }),
      addCurrentItem: (item) => set((s) => ({ currentItems: [...s.currentItems, item] })),
      removeCurrentItem: (id) => set((s) => ({ currentItems: s.currentItems.filter((i) => i.id !== id) })),
      updateCurrentItem: (id, data) =>
        set((s) => ({
          currentItems: s.currentItems.map((i) => (i.id === id ? { ...i, ...data } : i)),
        })),

      rates: { usd: 46.8, eur: 53.5, gbp: 62.5 },
      setRates: (rates) => set({ rates }),
    }),
    {
      name: 'teklif-yonetim-store',
      storage: createJSONStorage(() => indexedDBStorage),
      partialize: (state) => ({
        currentBrand: state.currentBrand,
        customers: state.customers,
        proposals: state.proposals,
        packages: state.packages,
        deletedPackageIds: state.deletedPackageIds,
        orders: state.orders,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
