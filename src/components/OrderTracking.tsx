'use client';

import { useState, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { useAppStore } from '@/lib/store';
import { getBrand } from '@/lib/brands';
import { getCurrencySymbol, normalizeCurrency, rateToTry, lockedRatesFromProposal } from '@/lib/helpers';
import { isReady, statusFromItems } from '@/lib/job-progress';
import { linkedProposal, orderSource, orderTotal, proposalRows, readOrderPrices } from '@/lib/order-revision';
import { OrderRevision } from '@/components/OrderRevision';
import { stripHtml } from '@/components/RichEditor';
import { rankProducts, foldedIncludes } from '@/lib/product-search';
import {
  Order, OrderItem, OrderStatus, Proposal,
  ORDER_STATUS_LABELS, ORDER_STATUS_COLORS, ORDER_STATUS_ROW_COLORS,
} from '@/lib/types';
import {
  Plus, Search, Trash2, ChevronDown, ChevronUp, X, Package,
  Clock, AlertTriangle, CheckCircle, Truck, XCircle, Filter,
  ClipboardList, Calendar, FileText, Send, Banknote,
} from 'lucide-react';

const ALL_STATUSES: OrderStatus[] = [
  'siparis_alindi', 'tedarikciye_siparis', 'odeme_yapildi', 'hazirlaniyor', 'urunler_hazir', 'eksik_urun',
  'tamamlandi', 'teslimata_hazir', 'teslim_edildi', 'iptal',
];

const STATUS_ICONS: Record<OrderStatus, typeof Package> = {
  siparis_alindi: ClipboardList,
  tedarikciye_siparis: Send,
  odeme_yapildi: Banknote,
  hazirlaniyor: Clock,
  urunler_hazir: Package,
  eksik_urun: AlertTriangle,
  tamamlandi: CheckCircle,
  teslimata_hazir: Truck,
  teslim_edildi: CheckCircle,
  iptal: XCircle,
};

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function todayStr() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

function parseDate(s: string) {
  if (!s) return null;
  if (s.includes('.')) {
    const [d, m, y] = s.split('.');
    return new Date(+y, +m - 1, +d);
  }
  return new Date(s);
}

function isThisWeek(dateStr: string) {
  const d = parseDate(dateStr);
  if (!d) return false;
  const now = new Date();
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - now.getDay());
  startOfWeek.setHours(0, 0, 0, 0);
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 7);
  return d >= startOfWeek && d < endOfWeek;
}

function isToday(dateStr: string) {
  const d = parseDate(dateStr);
  if (!d) return false;
  const now = new Date();
  return d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
}

export function OrderTracking({ proposal }: { proposal?: Proposal }) {
  const params = useParams();
  const brandId = params.brand as string;
  const brand = getBrand(brandId);

  const { orders, addOrder, updateOrder, removeOrder, products, proposals, customers } = useAppStore();
  const allBrandOrders = useMemo(() => orders.filter((o) => o.brand_id === brandId), [orders, brandId]);
  const brandOrders = useMemo(() => allBrandOrders.filter((order) => !proposal ||
    (order.proposal_id ? order.proposal_id === proposal.id : linkedProposal(order, proposals)?.id === proposal.id)),
    [allBrandOrders, proposal, proposals]);
  const brandProducts = products;
  const orderPrices = useMemo(() => {
    const prices = new Map<string, ReturnType<typeof readOrderPrices>>();
    for (const order of brandOrders) {
      const anchor = proposal || linkedProposal(order, proposals);
      prices.set(order.id, readOrderPrices(order, anchor && orderSource(order, anchor, proposals)));
    }
    return prices;
  }, [brandOrders, proposals, proposal]);

  // UI state
  const [showForm, setShowForm] = useState(false);
  const [expandedOrder, setExpandedOrder] = useState<string | null>();
  const [editingOrder, setEditingOrder] = useState<string | null>(null);

  // Filter state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [pickedItems, setPickedItems] = useState<Record<string, string[]>>({});
  const [bulkStatus, setBulkStatus] = useState<OrderStatus>('tedarikciye_siparis');
  const [missingFilter, setMissingFilter] = useState(false);
  const [deliveryDateFilter, setDeliveryDateFilter] = useState('');

  // New order form state
  const [formOrderNo, setFormOrderNo] = useState('');
  const [formProposalNo, setFormProposalNo] = useState('');
  const [formProposalId, setFormProposalId] = useState<string>();
  const [formCustomerName, setFormCustomerName] = useState('');
  const [formCustomerPhone, setFormCustomerPhone] = useState('');
  const [formCustomerCity, setFormCustomerCity] = useState('');
  const [formCustomerAddress, setFormCustomerAddress] = useState('');
  const [formOrderDate, setFormOrderDate] = useState(todayStr());
  const [formDeliveryDate, setFormDeliveryDate] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formAssignedTo, setFormAssignedTo] = useState('');
  const [formCurrency, setFormCurrency] = useState('TRY');
  const formAnchor = proposals.find(row => row.brand_id === brandId && row.id === formProposalId);
  const edited = orders.find(o => o.id === editingOrder);
  const linkedQuote = formAnchor && edited && edited.proposal_id === formAnchor.id
    ? orderSource(edited, formAnchor, proposals) : formAnchor;
  const [formItems, setFormItems] = useState<OrderItem[]>([]);

  // Product search for adding items
  const [productSearch, setProductSearch] = useState('');
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [proposalSearch, setProposalSearch] = useState('');
  const [showProposalDropdown, setShowProposalDropdown] = useState(false);

  // Filtered products for dropdown
  const filteredProducts = useMemo(() => {
    if (!productSearch.trim()) return brandProducts.slice(0, 20);
    return rankProducts(brandProducts, productSearch, 40);
  }, [productSearch, brandProducts]);

  // Filtered customers
  const brandCustomers = customers.filter((c) => c.brand_id === brandId);
  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return brandCustomers.slice(0, 10);
    return brandCustomers.filter((c) => foldedIncludes(c.name, customerSearch)).slice(0, 10);
  }, [customerSearch, brandCustomers]);

  // Filtered proposals for linking
  const brandProposals = proposals.filter((p) => p.brand_id === brandId && (!proposal || p.id === proposal.id));
  const filteredProposals = useMemo(() => {
    if (!proposalSearch.trim()) return brandProposals.slice(0, 10);
    return brandProposals
      .filter((p) => foldedIncludes(`${p.proposal_no} ${stripHtml(p.customer_name || '')} ${p.project_name}`, proposalSearch))
      .slice(0, 10);
  }, [proposalSearch, brandProposals]);

  // Filtered orders
  const filteredOrders = useMemo(() => {
    return brandOrders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (missingFilter && o.status !== 'eksik_urun' && !o.items.some(i => i.status === 'eksik_urun')) return false;
      if (deliveryDateFilter && (o.delivery_date || '') !== deliveryDateFilter) return false;
      if (!search) return true;
      return foldedIncludes(`${o.order_no} ${stripHtml(o.customer_name || '')} ${o.proposal_no} ${o.assigned_to}`, search);
    });
  }, [brandOrders, search, statusFilter, missingFilter, deliveryDateFilter]);

  // Dashboard stats
  const stats = useMemo(() => {
    const total = brandOrders.length;
    const preparing = brandOrders.filter((o) => o.status === 'hazirlaniyor').length;
    const missing = brandOrders.filter((o) => o.status === 'eksik_urun' || o.items.some((i) => i.status === 'eksik_urun')).length;
    const delivered = brandOrders.filter((o) => o.status === 'teslim_edildi').length;
    const pending = brandOrders.filter((o) => ['siparis_alindi', 'tedarikciye_siparis', 'odeme_yapildi'].includes(o.status)).length;
    const todayDelivery = brandOrders.filter((o) => o.delivery_date && isToday(o.delivery_date) && o.status !== 'teslim_edildi' && o.status !== 'iptal').length;
    const weekDelivery = brandOrders.filter((o) => o.delivery_date && isThisWeek(o.delivery_date) && o.status !== 'teslim_edildi' && o.status !== 'iptal').length;
    return { total, preparing, missing, delivered, pending, todayDelivery, weekDelivery };
  }, [brandOrders]);

  const linkedRates = useMemo(() => linkedQuote ? lockedRatesFromProposal(linkedQuote) : { usd: 0, eur: 0, gbp: 0 }, [linkedQuote]);
  const catalogPrice = (product: typeof brandProducts[0]) => {
    if (!linkedQuote) return product.price;
    const rate = rateToTry(formCurrency, linkedRates);
    const source = normalizeCurrency(product.currency);
    if (source === formCurrency) return product.price;
    const from = rateToTry(source, linkedRates);
    return from > 0 && rate > 0 ? Math.round(product.price * from / rate * 100) / 100 : null;
  };

  // Add product to form items
  const addProductToForm = (product: typeof brandProducts[0]) => {
    const price = catalogPrice(product);
    if (price == null) return alert('Bu ürün için teklif kuru eksik. Birim fiyatı elle girebilirsin.');
    const newItem: OrderItem = {
      id: genId(),
      product_id: product.id,
      price_currency: formCurrency,
      sku: product.sku || '',
      name: product.name,
      description: product.description || '',
      quantity: 1,
      unit: 'Adet',
      unit_price: price,
      total: price,
      status: 'siparis_alindi',
    };
    setFormItems((prev) => [...prev, newItem]);
    setProductSearch('');
    setShowProductDropdown(false);
  };

  // Add manual item
  const addManualItem = () => {
    setFormItems((prev) => [
      ...prev,
      {
        id: genId(),
        name: '',
        quantity: 1,
        unit: 'Adet',
        price_currency: formCurrency,
        unit_price: 0,
        total: 0,
        status: 'siparis_alindi',
      },
    ]);
  };

  // Update form item
  const updateFormItem = (id: string, field: string, value: any) => {
    setFormItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };
        if (field === 'quantity' || field === 'unit_price') {
          updated.total = Math.round((updated.quantity || 0) * (updated.unit_price || 0) * 100) / 100;
          updated.price_currency = formCurrency;
        }
        return updated;
      })
    );
  };

  // Remove form item
  const removeFormItem = (id: string) => {
    setFormItems((prev) => prev.filter((i) => i.id !== id));
  };

  // Select customer
  const selectCustomer = (c: typeof brandCustomers[0]) => {
    setFormCustomerName(c.name);
    setFormCustomerPhone(c.phone || '');
    setFormCustomerCity(c.city || '');
    setFormCustomerAddress(c.address || '');
    setCustomerSearch('');
    setShowCustomerDropdown(false);
  };

  // Select proposal to import
  const selectProposal = (p: typeof brandProposals[0]) => {
    const currency = normalizeCurrency(p.currency);
    let importedItems: OrderItem[];
    try {
      importedItems = proposalRows(p).map(row => ({
        ...row, id: genId(), unit: 'Adet', status: 'siparis_alindi',
      }));
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Ürünler aktarılamadı.');
      return;
    }
    setFormProposalNo(p.proposal_no);
    setFormProposalId(p.id);
    setFormCustomerName(stripHtml(p.customer_name));
    setFormCustomerPhone(p.customer_phone || '');
    setFormCustomerCity(p.customer_city || '');
    setFormCustomerAddress(p.customer_address || '');
    setFormCurrency(currency);
    setFormItems(importedItems);
    setProposalSearch('');
    setShowProposalDropdown(false);
    return true;
  };

  // Generate order number
  const generateOrderNo = () => {
    const prefix = brandId === 'mutpro' ? 'MP' : brandId === 'guclumutfak' ? 'GM' : 'IN';
    const num = String(allBrandOrders.length + 1).padStart(4, '0');
    return `${prefix}-SIP-${num}`;
  };

  // Reset form
  const resetForm = () => {
    setFormOrderNo('');
    setFormProposalNo('');
    setFormProposalId(undefined);
    setFormCustomerName('');
    setFormCustomerPhone('');
    setFormCustomerCity('');
    setFormCustomerAddress('');
    setFormOrderDate(todayStr());
    setFormDeliveryDate('');
    setFormNotes('');
    setFormAssignedTo('');
    setFormCurrency('TRY');
    setFormItems([]);
    setShowForm(false);
    setEditingOrder(null);
  };

  // Submit new order
  const handleSubmit = async () => {
    if (!formCustomerName.trim()) return alert('Müşteri adı giriniz.');
    if (formItems.length === 0) return alert('En az bir ürün ekleyiniz.');

    const orderNo = formOrderNo || generateOrderNo();
    if (!editingOrder && proposal && brandOrders.length) {
      return alert('Bu teklife ait bir sipariş zaten var. Mevcut siparişi düzenleyebilirsin.');
    }
    const total = orderTotal(formItems);

    const previous = brandOrders.find(row => row.id === editingOrder);
    const sameStatuses = previous && previous.items.length === formItems.length &&
      previous.items.every((item, index) => item.id === formItems[index].id && item.status === formItems[index].status);
    const autoStatus = sameStatuses ? previous.status : statusFromItems(formItems, previous?.status);

    const order: Order = {
      id: editingOrder || genId(),
      brand_id: brandId,
      order_no: orderNo,
      proposal_id: formProposalId || (editingOrder ? null : undefined),
      proposal_no: formProposalNo || undefined,
      customer_name: formCustomerName,
      customer_phone: formCustomerPhone || undefined,
      customer_city: formCustomerCity || undefined,
      customer_address: formCustomerAddress || undefined,
      order_date: formOrderDate,
      delivery_date: formDeliveryDate || undefined,
      items: formItems.map(item => ({
        ...item, price_currency: formCurrency,
        source_proposal_id: formProposalId ? item.source_proposal_id : undefined,
      })),
      status: autoStatus,
      notes: formNotes || undefined,
      assigned_to: formAssignedTo || undefined,
      total,
      currency: formCurrency,
    };

    if (editingOrder) {
      try {
        await updateOrder(editingOrder, order, previous);
      } catch (error) {
        alert(error instanceof Error ? error.message : 'Sipariş kaydedilemedi.');
        return;
      }
    } else {
      await addOrder(order);
    }
    setExpandedOrder(order.id);
    resetForm();
  };

  // Edit existing order
  const startEdit = (o: Order) => {
    setEditingOrder(o.id);
    setFormOrderNo(o.order_no);
    setFormProposalNo(o.proposal_no || '');
    setFormProposalId(o.proposal_id ?? undefined);
    setFormCustomerName(stripHtml(o.customer_name));
    setFormCustomerPhone(o.customer_phone || '');
    setFormCustomerCity(o.customer_city || '');
    setFormCustomerAddress(o.customer_address || '');
    setFormOrderDate(o.order_date);
    setFormDeliveryDate(o.delivery_date || '');
    setFormNotes(o.notes || '');
    setFormAssignedTo(o.assigned_to || '');
    setFormCurrency(normalizeCurrency(o.currency));
    setFormItems(o.items.map((i) => ({ ...i })));
    setShowForm(true);
    requestAnimationFrame(() => document.getElementById('order-editor')?.scrollIntoView({ block: 'start' }));
  };

  // Quick status update
  const quickStatusUpdate = async (orderId: string, newStatus: OrderStatus) => {
    const current = brandOrders.find(row => row.id === orderId);
    if (!current || current.status === newStatus) return;
    if (newStatus === 'iptal' && !window.confirm('Bu siparişi iptal etmek istiyor musun?')) return;
    await updateOrder(orderId, { status: newStatus });
  };

  // Quick item status update
  const applyItemStatuses = async (orderId: string, nextStatus: (item: OrderItem) => OrderStatus | undefined) => {
    const order = brandOrders.find((o) => o.id === orderId);
    if (!order) return;
    const updatedItems = order.items.map((item) => {
      const status = nextStatus(item);
      return status ? { ...item, status } : item;
    });
    await updateOrder(orderId, {
      items: updatedItems, status: statusFromItems(updatedItems, order.status),
    });
  };

  const quickItemStatusUpdate = async (orderId: string, itemId: string, newStatus: OrderStatus) => {
    await applyItemStatuses(orderId, (item) => (item.id === itemId ? newStatus : undefined));
  };

  const togglePickedItem = (orderId: string, itemId: string) => {
    setPickedItems((current) => {
      const picked = current[orderId] || [];
      return { ...current, [orderId]: picked.includes(itemId) ? picked.filter((id) => id !== itemId) : [...picked, itemId] };
    });
  };

  const applyBulkStatus = async (order: Order) => {
    const picked = new Set(pickedItems[order.id] || []);
    if (!picked.size) return;
    await applyItemStatuses(order.id, (item) => (picked.has(item.id) ? bulkStatus : undefined));
    setPickedItems((current) => ({ ...current, [order.id]: [] }));
  };

  // Format currency
  const fmt = (n: number) => {
    return new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  };

  const currencySymbol = getCurrencySymbol(formCurrency);

  const generateIrsaliye = (order: Order) => {
    const now = new Date();
    const todayFormatted = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;
    const timeFormatted = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const accent = brand.accentColor;

    const statusColors: Record<string, { bg: string; text: string; label: string }> = {
      siparis_alindi: { bg: '#f3e8ff', text: '#7c3aed', label: 'Sipariş Alındı' },
      tedarikciye_siparis: { bg: '#ffedd5', text: '#c2410c', label: 'Tedarikçiye Sipariş Geçildi' },
      odeme_yapildi: { bg: '#ccfbf1', text: '#0f766e', label: 'Ödeme Yapıldı' },
      hazirlaniyor: { bg: '#fef9c3', text: '#a16207', label: 'Hazırlanıyor' },
      urunler_hazir: { bg: '#dbeafe', text: '#1d4ed8', label: 'Ürünler Hazır' },
      eksik_urun: { bg: '#fee2e2', text: '#dc2626', label: 'Eksik Ürün' },
      tamamlandi: { bg: '#d1fae5', text: '#059669', label: 'Tamamlandı' },
      teslimata_hazir: { bg: '#cffafe', text: '#0891b2', label: 'Teslimata Hazır' },
      teslim_edildi: { bg: '#dcfce7', text: '#16a34a', label: 'Teslim Edildi' },
      iptal: { bg: '#f3f4f6', text: '#6b7280', label: 'İptal' },
    };

    const logoUrls: Record<string, string> = {
      guclumutfak: 'https://cdn.myikas.com/images/theme-images/4036443e-0fdf-43fc-9903-6a4ba22635d4/image_1080.webp',
      mutpro: '/logos/mutpro-mavi-logo.jpeg',
      inoks: '/logos/inoks-logo.png',
    };
    const logoUrl = logoUrls[brand.id] || brand.logo;

    const itemRows = order.items.map((item, i) => {
      const sc = statusColors[item.status] || statusColors.siparis_alindi;
      return `
      <tr style="${i % 2 === 1 ? 'background-color: #f9f9f9;' : ''}">
        <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; border-left: 1px solid #e5e7eb; border-right: 1px solid #e5e7eb; font-size: 13px;">
          <div style="font-weight: 600;">${item.name}</div>
          ${item.sku ? `<div style="font-size: 11px; color: #9ca3af; margin-top: 2px;">${item.sku}</div>` : ''}
          ${item.description ? `<div style="font-size: 11px; color: #6b7280; margin-top: 2px;">${item.description}</div>` : ''}
        </td>
        <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; border-right: 1px solid #e5e7eb; text-align: center; font-size: 13px; font-weight: 500;">${item.quantity} ${item.unit}</td>
        <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; border-right: 1px solid #e5e7eb; text-align: center;">
          <span style="display: inline-block; padding: 3px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; background: ${sc.bg}; color: ${sc.text};">${sc.label}</span>
          ${item.status === 'eksik_urun' && item.missing_qty ? `<div style="font-size: 10px; color: #dc2626; margin-top: 3px;">${item.missing_qty} adet eksik</div>` : ''}
          ${item.status === 'eksik_urun' && item.missing_note ? `<div style="font-size: 10px; color: #6b7280; margin-top: 1px;">${item.missing_note}</div>` : ''}
        </td>
      </tr>`;
    }).join('');

    const blankRows = Math.max(0, 6 - order.items.length);
    const blankRowsHtml = Array(blankRows).fill(`
      <tr><td style="height: 40px; border-bottom: 1px solid #e5e7eb; border-left: 1px solid #e5e7eb; border-right: 1px solid #e5e7eb;"></td><td style="border-bottom: 1px solid #e5e7eb; border-right: 1px solid #e5e7eb;"></td><td style="border-bottom: 1px solid #e5e7eb; border-right: 1px solid #e5e7eb;"></td></tr>
    `).join('');

    const overallSc = statusColors[order.status] || statusColors.siparis_alindi;

    const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>Teslimat Belgesi - ${order.order_no}</title>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700&display=swap" />
    <style>
      @page { size: portrait; margin: 0; }
      * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; -webkit-font-smoothing: antialiased; }
      body { padding: 0; background: #fff; color: #333; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .invoice-box { max-width: 800px; margin: auto; padding: 35px 40px; position: relative; min-height: 100vh; }
      .mono { font-family: 'JetBrains Mono', 'Consolas', monospace; }
      @media print {
        body { padding: 0; }
        .invoice-box { padding: 25px 30px; }
        .no-print { display: none !important; }
      }
    </style></head><body>

    <div class="no-print" style="text-align: center; padding: 15px;">
      <button onclick="window.print()" style="padding: 10px 30px; background: ${accent}; color: white; border: none; border-radius: 6px; font-weight: 700; font-size: 14px; cursor: pointer; font-family: Inter, sans-serif;">Yazdır / PDF İndir</button>
    </div>

    <div class="invoice-box">
      <!-- HEADER -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 28px;">
        <tr>
          <td style="vertical-align: middle; width: 50%;">
            <img src="${logoUrl}" alt="${brand.fullName}" style="max-height: 60px; max-width: 220px; object-fit: contain;" crossorigin="anonymous" />
            <div style="font-size: 11px; font-weight: 600; color: #6b7280; margin-top: 6px; border-top: 2px solid #111; padding-top: 4px; display: inline-block; letter-spacing: 1.5px; text-transform: uppercase;">${brand.slogan}</div>
          </td>
          <td style="vertical-align: top; width: 50%; text-align: right;">
            <div style="font-size: 24px; font-weight: 800; color: ${accent}; letter-spacing: 0.5px;">TESLİMAT BELGESİ</div>
            <div style="font-size: 12px; color: #6b7280; line-height: 1.8; margin-top: 4px;">
              <strong style="color: #374151;">Belge No:</strong> <span class="mono">${order.order_no}</span><br>
              ${order.proposal_no ? `<strong style="color: #374151;">Teklif No:</strong> <span class="mono">${order.proposal_no}</span><br>` : ''}
            </div>
            <div style="display: inline-block; margin-top: 6px; padding: 4px 14px; border-radius: 14px; font-size: 12px; font-weight: 700; background: ${overallSc.bg}; color: ${overallSc.text};">${overallSc.label}</div>
          </td>
        </tr>
      </table>

      <!-- MÜŞTERİ + TARİH -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 28px;">
        <tr>
          <td style="vertical-align: top; width: 55%; border: 1.5px solid ${accent}; padding: 16px; border-radius: 4px;">
            <div style="font-size: 10px; color: ${accent}; font-weight: 700; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 2px;">Sayın (Alıcı Bilgileri)</div>
            <div style="font-size: 14px; line-height: 1.7;">
              <strong style="font-size: 15px;">${stripHtml(order.customer_name)}</strong><br>
              ${order.customer_address ? `${order.customer_address}<br>` : ''}
              ${order.customer_city || ''}
            </div>
            ${order.customer_phone ? `<div style="margin-top: 10px; font-size: 12px; border-top: 1px dashed #e5e7eb; padding-top: 8px;"><strong>Tel:</strong> <span class="mono" style="font-size: 13px;">${order.customer_phone}</span></div>` : ''}
          </td>
          <td style="vertical-align: top; width: 40%; padding-left: 5%;">
            <table style="width: 100%; border-collapse: collapse;">
              <tr><td style="padding: 9px 0; font-size: 13px; border-bottom: 1px solid #f3f4f6; font-weight: 600; color: #6b7280; width: 50%;">Düzenleme Tarihi</td><td style="padding: 9px 0; font-size: 13px; border-bottom: 1px solid #f3f4f6; text-align: right; font-weight: 500;" class="mono">${todayFormatted}</td></tr>
              <tr><td style="padding: 9px 0; font-size: 13px; border-bottom: 1px solid #f3f4f6; font-weight: 600; color: #6b7280;">Fiili Sevk Tarihi</td><td style="padding: 9px 0; font-size: 13px; border-bottom: 1px solid #f3f4f6; text-align: right; font-weight: 500;" class="mono">${todayFormatted}</td></tr>
              <tr><td style="padding: 9px 0; font-size: 13px; border-bottom: 1px solid #f3f4f6; font-weight: 600; color: #6b7280;">Sevk Saati</td><td style="padding: 9px 0; font-size: 13px; border-bottom: 1px solid #f3f4f6; text-align: right; font-weight: 500;" class="mono">${timeFormatted}</td></tr>
              <tr><td style="padding: 9px 0; font-size: 13px; border-bottom: 1px solid #f3f4f6; font-weight: 600; color: #6b7280;">Sipariş Tarihi</td><td style="padding: 9px 0; font-size: 13px; border-bottom: 1px solid #f3f4f6; text-align: right; font-weight: 500;" class="mono">${order.order_date}</td></tr>
              ${order.delivery_date ? `<tr><td style="padding: 9px 0; font-size: 13px; font-weight: 600; color: #6b7280;">Teslim Tarihi</td><td style="padding: 9px 0; font-size: 13px; text-align: right; font-weight: 500;" class="mono">${order.delivery_date}</td></tr>` : ''}
            </table>
          </td>
        </tr>
      </table>

      <!-- ÜRÜN TABLOSU -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 30px;">
        <thead>
          <tr>
            <th style="background: ${accent}; color: #fff; font-weight: 700; text-align: left; padding: 11px 12px; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; border: 1px solid ${accent}; width: 55%;">Ürün / Açıklama</th>
            <th style="background: ${accent}; color: #fff; font-weight: 700; text-align: center; padding: 11px 12px; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; border: 1px solid ${accent}; width: 20%;">Miktar</th>
            <th style="background: ${accent}; color: #fff; font-weight: 700; text-align: center; padding: 11px 12px; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; border: 1px solid ${accent}; width: 25%;">Durum</th>
          </tr>
        </thead>
        <tbody>
          ${itemRows}
          ${blankRowsHtml}
          <tr>
            <td colspan="2" style="text-align: right; font-weight: 700; padding: 14px 12px; background: #f9fafb; border: 1px solid #e5e7eb; font-size: 13px;">TOPLAM</td>
            <td style="text-align: center; font-weight: 800; padding: 14px 12px; background: #f9fafb; border: 1px solid #e5e7eb; font-size: 15px;">${order.items.length} Kalem</td>
          </tr>
        </tbody>
      </table>

      ${order.notes ? `<div style="margin-bottom: 24px; padding: 12px 16px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 4px; font-size: 12px; color: #6b7280;"><strong style="color: #374151;">Not:</strong> ${order.notes}</div>` : ''}

      <!-- İMZA ALANLARI -->
      <table style="width: 100%; border-collapse: collapse; margin-top: 40px;">
        <tr>
          <td style="width: 50%; border: 1px solid #e5e7eb; padding: 18px; text-align: center; height: 110px; vertical-align: top; font-size: 12px; font-weight: 700; color: #6b7280; background: #fafafa; letter-spacing: 1px; text-transform: uppercase;">
            Teslim Eden
            <div style="margin-top: 55px; border-top: 1px dashed #d1d5db; width: 60%; margin-left: auto; margin-right: auto; padding-top: 6px; font-size: 11px; font-weight: 500; color: #9ca3af;">İmza / Kaşe</div>
          </td>
          <td style="width: 50%; border: 1px solid #e5e7eb; padding: 18px; text-align: center; height: 110px; vertical-align: top; font-size: 12px; font-weight: 700; color: #6b7280; background: #fafafa; letter-spacing: 1px; text-transform: uppercase;">
            Teslim Alan
            <div style="margin-top: 55px; border-top: 1px dashed #d1d5db; width: 60%; margin-left: auto; margin-right: auto; padding-top: 6px; font-size: 11px; font-weight: 500; color: #9ca3af;">İmza / Kaşe</div>
          </td>
        </tr>
      </table>

      <!-- ALT BİLGİ -->
      <div style="position: absolute; bottom: 20px; left: 40px; right: 40px; text-align: center; font-size: 10px; color: #9ca3af; border-top: 1px solid #f3f4f6; padding-top: 10px; line-height: 1.6;">
        <div style="font-weight: 600; color: #6b7280;">${brand.fullName}</div>
        <div>${brand.address.join(' • ')} | ${brand.phone} | ${brand.email}</div>
        <div style="margin-top: 3px;">Bu belge dijital ortamda oluşturulmuştur.</div>
      </div>
    </div>
    </body></html>`;

    const w = window.open('', '_blank');
    if (w) {
      w.document.write(html);
      w.document.close();
    }
  };

  return (
    <div className={proposal ? "min-w-0 space-y-3" : "space-y-6"}>
      {(!proposal || (!showForm && brandOrders.length === 0)) && <div className="flex flex-wrap items-center justify-between gap-3">
        {!proposal ? <div>
          <h1 className="text-2xl font-bold text-gray-900">Sipariş Takip</h1>
          <p className="text-sm text-gray-500 mt-1">Siparişlerinizi takip edin ve yönetin</p>
        </div> : <div>
          <h3 className="font-semibold">Henüz sipariş yok</h3>
          <p className="mt-1 text-sm text-slate-500">Teklifteki ürünleri siparişe aktarabilirsin.</p>
        </div>}
        <button
          onClick={() => {
            if (showForm) resetForm();
            else {
              if (proposal && !selectProposal(proposal)) return;
              setFormOrderNo(generateOrderNo());
              setShowForm(true);
            }
          }}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-white font-medium transition-colors ${proposal ? 'bg-[#040023]' : brand.buttonColor} hover:opacity-90 disabled:hidden`}
        >
          {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showForm ? 'Vazgeç' : proposal ? 'Sipariş oluştur' : 'Yeni Sipariş'}
        </button>
      </div>}

      {/* Dashboard Stats */}
      {!proposal && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: 'Toplam', value: stats.total, color: 'bg-gray-100 text-gray-700', icon: ClipboardList },
            { label: 'Bekleyen', value: stats.pending, color: 'bg-orange-100 text-orange-700', icon: Clock },
            { label: 'Hazırlanan', value: stats.preparing, color: 'bg-yellow-100 text-yellow-700', icon: Package },
            { label: 'Eksik Ürün', value: stats.missing, color: 'bg-red-100 text-red-700', icon: AlertTriangle },
            { label: 'Teslim Edilen', value: stats.delivered, color: 'bg-green-100 text-green-700', icon: CheckCircle },
            { label: 'Bugün Teslim', value: stats.todayDelivery, color: 'bg-blue-100 text-blue-700', icon: Calendar },
            { label: 'Bu Hafta', value: stats.weekDelivery, color: 'bg-purple-100 text-purple-700', icon: Truck },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className={`rounded-xl p-3 ${s.color}`}>
                <div className="flex items-center gap-2 mb-1">
                  <Icon className="w-4 h-4" />
                  <span className="text-xs font-medium">{s.label}</span>
                </div>
                <div className="text-2xl font-bold">{s.value}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Order Form */}
      {showForm && (
        <div id="order-editor" className="scroll-mt-16 rounded-xl border border-gray-200 bg-white p-3 sm:p-5 space-y-5">
          <h2 className="text-lg font-semibold text-gray-900">
            {editingOrder ? 'Siparişi düzenle' : 'Yeni sipariş'}
          </h2>

          {!proposal && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <label className="text-sm font-medium text-blue-700 mb-2 block">Tekliften Aktar (Opsiyonel)</label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Teklif no veya müşteri adı ile ara..."
                  value={proposalSearch}
                  onChange={(e) => { setProposalSearch(e.target.value); setShowProposalDropdown(true); }}
                  onFocus={() => setShowProposalDropdown(true)}
                  className="w-full border border-blue-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
                />
                {showProposalDropdown && filteredProposals.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                    {filteredProposals.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => selectProposal(p)}
                        className="w-full text-left px-3 py-2 hover:bg-blue-50 text-sm border-b border-gray-100 last:border-0"
                      >
                        <span className="font-medium">{p.proposal_no}</span>
                        <span className="text-gray-500"> — {stripHtml(p.customer_name)}</span>
                        {p.project_name && <span className="text-gray-400"> ({p.project_name})</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Basic Info Grid */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Sipariş No</label>
              <input
                type="text"
                value={formOrderNo}
                onChange={(e) => setFormOrderNo(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Teklif No</label>
              <input
                type="text"
                value={formProposalNo}
                readOnly={Boolean(proposal)}
                onChange={(e) => {
                  setFormProposalNo(e.target.value);
                  setFormProposalId(undefined);
                }}
                placeholder="Opsiyonel"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Para Birimi</label>
              <select
                disabled={!!linkedQuote && !!formItems.length}
                value={formCurrency}
                onChange={(e) => setFormCurrency(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              >
                <option value="TRY">₺ TRY</option>
                <option value="EUR">€ EUR</option>
                <option value="USD">$ USD</option>
                <option value="GBP">£ GBP</option>
              </select>
            </div>
          </div>

          {/* Customer Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="relative">
              <label className="text-sm font-medium text-gray-700 mb-1 block">Müşteri Adı *</label>
              <input
                type="text"
                value={formCustomerName}
                onChange={(e) => {
                  setFormCustomerName(e.target.value);
                  setCustomerSearch(e.target.value);
                  setShowCustomerDropdown(true);
                }}
                onFocus={() => { setCustomerSearch(formCustomerName); setShowCustomerDropdown(true); }}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
              {showCustomerDropdown && filteredCustomers.length > 0 && formCustomerName && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-40 overflow-y-auto">
                  {filteredCustomers.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => selectCustomer(c)}
                      className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm border-b border-gray-100 last:border-0"
                    >
                      <span className="font-medium">{c.name}</span>
                      {c.city && <span className="text-gray-400"> — {c.city}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Telefon</label>
              <input type="text" value={formCustomerPhone} onChange={(e) => setFormCustomerPhone(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Şehir</label>
              <input type="text" value={formCustomerCity} onChange={(e) => setFormCustomerCity(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Adres</label>
              <input type="text" value={formCustomerAddress} onChange={(e) => setFormCustomerAddress(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
            </div>
          </div>

          {/* Dates & Assignment */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Sipariş Tarihi</label>
              <input
                type="date"
                value={formOrderDate.split('.').reverse().join('-')}
                onChange={(e) => {
                  const [y, m, d] = e.target.value.split('-');
                  setFormOrderDate(`${d}.${m}.${y}`);
                }}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Teslim Tarihi</label>
              <input
                type="date"
                value={formDeliveryDate ? formDeliveryDate.split('.').reverse().join('-') : ''}
                onChange={(e) => {
                  if (e.target.value) {
                    const [y, m, d] = e.target.value.split('-');
                    setFormDeliveryDate(`${d}.${m}.${y}`);
                  } else {
                    setFormDeliveryDate('');
                  }
                }}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Sorumlu Kişi</label>
              <input type="text" value={formAssignedTo} onChange={(e) => setFormAssignedTo(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
            </div>
          </div>

          {/* Items */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="text-sm font-medium text-gray-700">Ürünler *</label>
              <div className="flex gap-2">
                <button onClick={addManualItem} className="text-xs px-3 py-1.5 border border-gray-300 rounded-lg hover:bg-gray-50">
                  + Manuel Ekle
                </button>
              </div>
            </div>

            {/* Product search */}
            <div className="relative mb-3">
              <input
                type="text"
                placeholder="Ürün ara (ad veya kod)..."
                value={productSearch}
                onChange={(e) => { setProductSearch(e.target.value); setShowProductDropdown(true); }}
                onFocus={() => setShowProductDropdown(true)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
              {showProductDropdown && productSearch && filteredProducts.length > 0 && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                  {filteredProducts.map((p) => {
                    const price = catalogPrice(p);
                    return (
                      <button
                        key={p.id}
                        disabled={price == null}
                        onClick={() => addProductToForm(p)}
                        className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm border-b border-gray-100 last:border-0 flex justify-between items-center"
                      >
                        <div>
                          {p.sku && <span className="text-gray-400 mr-2">[{p.sku}]</span>}
                          <span>{p.name}</span>
                        </div>
                        <span className="text-gray-500 font-medium">{price == null ? 'Kur eksik' : fmt(price) + ' ' + currencySymbol}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Items table */}
            {formItems.length > 0 && (
              <div className="border border-gray-200 rounded-lg overflow-x-auto">
                <table className="w-full min-w-[700px] text-sm">
                  <thead className="bg-gray-50 text-gray-600">
                    <tr>
                      <th className="text-left px-3 py-2 font-medium">Ürün</th>
                      <th className="text-center px-2 py-2 font-medium w-20">Adet</th>
                      <th className="text-center px-2 py-2 font-medium w-20">Birim</th>
                      <th className="text-right px-2 py-2 font-medium w-28">B. Fiyat</th>
                      <th className="text-right px-2 py-2 font-medium w-28">Toplam</th>
                      <th className="text-center px-2 py-2 font-medium w-36">Durum</th>
                      <th className="w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {formItems.map((item) => (
                      <tr key={item.id} className={`border-t border-gray-100 ${ORDER_STATUS_ROW_COLORS[item.status]}`}>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => updateFormItem(item.id, 'name', e.target.value)}
                            className="w-full border-0 bg-transparent text-sm focus:ring-0 outline-none"
                            placeholder="Ürün adı"
                          />
                          {item.sku && <div className="text-xs text-gray-400">{item.sku}</div>}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            value={item.quantity}
                            onChange={(e) => updateFormItem(item.id, 'quantity', +e.target.value)}
                            className="w-full text-center border border-gray-200 rounded px-1 py-1 text-sm"
                            min={1}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={item.unit}
                            onChange={(e) => updateFormItem(item.id, 'unit', e.target.value)}
                            className="w-full border border-gray-200 rounded px-1 py-1 text-sm"
                          >
                            <option>Adet</option>
                            <option>Takım</option>
                            <option>Set</option>
                            <option>Paket</option>
                            <option>Kg</option>
                            <option>Mt</option>
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            value={item.unit_price}
                            onChange={(e) => updateFormItem(item.id, 'unit_price', +e.target.value)}
                            className="w-full text-right border border-gray-200 rounded px-1 py-1 text-sm"
                            min={0}
                            step={0.01}
                          />
                        </td>
                        <td className="px-2 py-2 text-right font-medium">{fmt(item.total)} {currencySymbol}</td>
                        <td className="px-2 py-2">
                          <select
                            value={item.status}
                            onChange={(e) => updateFormItem(item.id, 'status', e.target.value)}
                            className={`w-full rounded px-1 py-1 text-xs border-0 font-medium ${ORDER_STATUS_COLORS[item.status]}`}
                          >
                            {ALL_STATUSES.map((s) => (
                              <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <button onClick={() => removeFormItem(item.id)} className="text-red-400 hover:text-red-600">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-200 bg-gray-50">
                      <td colSpan={4} className="px-3 py-2 text-right font-semibold">Genel Toplam:</td>
                      <td className="px-2 py-2 text-right font-bold">
                        {fmt(formItems.reduce((s, i) => s + i.total, 0))} {currencySymbol}
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {/* Missing product fields (shown for items with eksik_urun status) */}
            {formItems.some((i) => i.status === 'eksik_urun') && (
              <div className="mt-3 bg-red-50 border border-red-200 rounded-lg p-4">
                <h4 className="text-sm font-semibold text-red-700 mb-2">Eksik Ürün Detayları</h4>
                {formItems.filter((i) => i.status === 'eksik_urun').map((item) => (
                  <div key={item.id} className="flex flex-col md:flex-row gap-3 mb-2 last:mb-0">
                    <span className="text-sm font-medium text-red-600 min-w-[150px]">{item.name}</span>
                    <input
                      type="number"
                      placeholder="Eksik adet"
                      value={item.missing_qty || ''}
                      onChange={(e) => updateFormItem(item.id, 'missing_qty', +e.target.value)}
                      className="border border-red-300 rounded px-2 py-1 text-sm w-28"
                      min={0}
                    />
                    <input
                      type="text"
                      placeholder="Tedarik / tamamlanma notu"
                      value={item.missing_note || ''}
                      onChange={(e) => updateFormItem(item.id, 'missing_note', e.target.value)}
                      className="border border-red-300 rounded px-2 py-1 text-sm flex-1"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="text-sm font-medium text-gray-700 mb-1 block">Notlar</label>
            <textarea
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              rows={2}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none resize-none"
              placeholder="Sipariş ile ilgili notlar..."
            />
          </div>

          {/* Submit */}
          <div className="flex flex-wrap justify-end gap-3">
            <button onClick={resetForm} className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">
              İptal
            </button>
            <button
              onClick={handleSubmit}
              className={`px-6 py-2 rounded-lg text-white font-medium text-sm ${proposal ? 'bg-[#040023]' : brand.buttonColor} hover:opacity-90`}
            >
              {editingOrder ? 'Güncelle' : 'Siparişi Kaydet'}
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      {(!proposal || brandOrders.length > 1 || !!search || missingFilter || !!deliveryDateFilter || statusFilter !== 'all') && <div className="bg-white rounded-xl border border-gray-200 p-4">
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-2.5 text-gray-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Sipariş no, müşteri, teklif no veya sorumlu ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-400 outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value="all">Tüm Durumlar</option>
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>
            ))}
          </select>
          <input
            type="date"
            value={deliveryDateFilter ? deliveryDateFilter.split('.').reverse().join('-') : ''}
            onChange={(e) => {
              if (e.target.value) {
                const [y, m, d] = e.target.value.split('-');
                setDeliveryDateFilter(`${d}.${m}.${y}`);
              } else {
                setDeliveryDateFilter('');
              }
            }}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
            title="Teslim tarihi filtresi"
          />
          <button
            onClick={() => setMissingFilter(!missingFilter)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm border transition-colors ${
              missingFilter ? 'bg-red-100 border-red-300 text-red-700' : 'border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Eksik Ürün
          </button>
          {(search || statusFilter !== 'all' || missingFilter || deliveryDateFilter) && (
            <button
              onClick={() => { setSearch(''); setStatusFilter('all'); setMissingFilter(false); setDeliveryDateFilter(''); }}
              className="text-xs text-gray-500 hover:text-gray-700 underline"
            >
              Filtreleri Temizle
            </button>
          )}
        </div>
      </div>}

      {/* Orders List */}
      {(!proposal || brandOrders.length > 0) && <div className="space-y-3">
        {filteredOrders.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">
              {brandOrders.length === 0
                ? 'Henüz sipariş kaydı bulunmuyor. "Yeni Sipariş" butonuyla ilk siparişinizi oluşturun.'
                : 'Filtrelere uygun sipariş bulunamadı.'}
            </p>
          </div>
        ) : (
          filteredOrders.map((order) => {
            const linked = proposal || linkedProposal(order, proposals);
            const source = linked && orderSource(order, linked, proposals);
            const prices = orderPrices.get(order.id)!;
            const displayOrder = { ...order, currency: prices.currency, items: prices.items, total: prices.total };
            const isExpanded = expandedOrder === undefined ? Boolean(proposal && order.id === brandOrders[0]?.id) : expandedOrder === order.id;
            const StatusIcon = STATUS_ICONS[order.status];
            const readyCount = prices.items.filter(item => isReady(item.status)).length;
            const missingCount = prices.items.filter((i) => i.status === 'eksik_urun').length;
            const preparingCount = prices.items.filter((i) => i.status === 'hazirlaniyor').length;
            const sym = getCurrencySymbol(prices.currency);
            const money = (value: number) => prices.missingRate ? 'Kur eksik' : sym + fmt(value);

            return (
              <div
                key={order.id}
                className={`bg-white rounded-xl border border-gray-200 overflow-hidden transition-all ${ORDER_STATUS_ROW_COLORS[order.status]}`}
              >
                {/* Order header row */}
                <div
                  role="button" tabIndex={0} aria-expanded={isExpanded}
                  onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedOrder(isExpanded ? null : order.id); } }}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 cursor-pointer hover:bg-gray-50/50"
                  onClick={() => setExpandedOrder(isExpanded ? null : order.id)}
                >
                  <div className="flex items-center gap-2 min-w-[120px]">
                    {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                    <span className="font-semibold text-sm">{order.order_no}</span>
                  </div>
                  <div className="min-w-20 flex-1">
                    <span className="text-sm font-medium text-gray-800 truncate block">{proposal ? prices.items.length + " kalem" : stripHtml(order.customer_name)}</span>
                  </div>
                  {!proposal && order.proposal_no && (
                    <span className="text-xs text-gray-400 hidden md:block">Teklif: {order.proposal_no}</span>
                  )}
                  <div className="text-xs text-slate-500">{order.order_date}</div>
                  {order.delivery_date && (
                    <div className={`text-xs ${
                      isToday(order.delivery_date) ? 'text-red-600 font-bold' : 'text-gray-500'
                    }`}>
                      Teslim: {order.delivery_date}
                    </div>
                  )}
                  {/* Item status summary */}
                  <div className="hidden items-center gap-1 text-xs lg:flex">
                    {readyCount > 0 && <span className="bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">{readyCount} hazır</span>}
                    {preparingCount > 0 && <span className="bg-yellow-100 text-yellow-700 px-1.5 py-0.5 rounded">{preparingCount} hazırlanıyor</span>}
                    {missingCount > 0 && <span className="bg-red-100 text-red-700 px-1.5 py-0.5 rounded">{missingCount} eksik</span>}
                  </div>
                  <div className="min-w-[100px] text-right text-sm font-bold tabular-nums text-gray-800">
                    {proposal && <span className="mr-2 text-xs font-normal text-slate-500">Ürün toplamı · KDV hariç</span>}
                    {money(prices.total)}
                  </div>
                  {(!proposal || !isExpanded || brandOrders.length > 1) && (
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${ORDER_STATUS_COLORS[order.status]}`}>
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                  )}
                </div>

                {/* Expanded detail */}
                {isExpanded && (
                  <div className="space-y-4 border-t border-gray-200 px-2 py-4 sm:px-4">
                    {prices.missingRate ? (
                      <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Teklifin döviz kuru eksik. Kuru kaydedip işi revize edin.</p>
                    ) : prices.corrected && (
                      <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                        Fiyatlar teklifin kayıtlı kuruyla {prices.currency} olarak gösteriliyor. Kaydetmek için revizyonu onaylayın.
                        <button type="button" className="ml-2 font-semibold underline" onClick={() => startEdit(displayOrder)}>Düzeltmeyi incele</button>
                      </div>
                    )}
                    {linked && source && order.status !== 'iptal' && !showForm && (
                      <div className="flex flex-wrap items-center gap-2">
                        <OrderRevision order={order} anchor={linked} source={source} prices={prices}
                          onSaved={() => setPickedItems(current => ({ ...current, [order.id]: [] }))} />
                        <span className="text-xs text-slate-500">Bağlı teklif · {source.proposal_no}</span>
                      </div>
                    )}
                    {/* Info row */}
                    <div className="flex flex-wrap gap-4 text-sm text-gray-600 empty:hidden">
                      {order.customer_phone && <span>Tel: {order.customer_phone}</span>}
                      {order.customer_city && <span>Şehir: {order.customer_city}</span>}
                      {order.assigned_to && <span>Sorumlu: <b>{order.assigned_to}</b></span>}
                      {order.notes && <span>Not: {order.notes}</span>}
                    </div>

                    <label className="flex flex-wrap items-center gap-3 text-sm font-medium text-slate-700">
                      Sipariş durumu
                      <select className="max-w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        value={order.status} onChange={e => void quickStatusUpdate(order.id, e.target.value as OrderStatus)}>
                        {ALL_STATUSES.map(status => <option key={status} value={status}>{ORDER_STATUS_LABELS[status]}</option>)}
                      </select>
                    </label>

                    {/* Items table */}
                    {(pickedItems[order.id]?.length || 0) > 0 && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                        <span className="text-sm font-medium text-gray-700">{pickedItems[order.id].length} satır seçili</span>
                        <select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value as OrderStatus)} className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm">
                          {ALL_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>)}
                        </select>
                        <button type="button" onClick={() => { void applyBulkStatus(order); }} className="rounded-lg bg-[#040023] px-3 py-1.5 text-sm font-medium text-white">Seçilenlere uygula</button>
                      </div>
                    )}
                    <div className="border border-gray-200 rounded-lg overflow-x-auto">
                      <table className="w-full min-w-[640px] text-sm">
                        <thead className="bg-gray-50 text-gray-600">
                          <tr>
                            <th className="w-10 px-3 py-2">
                              <input type="checkbox" aria-label="Tüm satırları seç" checked={prices.items.length > 0 && prices.items.every((item) => pickedItems[order.id]?.includes(item.id))} onChange={() => {
                                const allPicked = prices.items.every((item) => pickedItems[order.id]?.includes(item.id));
                                setPickedItems((current) => ({ ...current, [order.id]: allPicked ? [] : prices.items.map((item) => item.id) }));
                              }} />
                            </th>
                            <th className="text-left px-3 py-2 font-medium">Ürün</th>
                            <th className="text-center px-2 py-2 font-medium w-16">Adet</th>
                            <th className="text-center px-2 py-2 font-medium w-16">Birim</th>
                            <th className="text-right px-2 py-2 font-medium w-24">Birim fiyat</th>
                            <th className="text-right px-2 py-2 font-medium w-24">Toplam</th>
                            <th className="text-center px-2 py-2 font-medium w-40">Durum</th>
                            {missingCount > 0 && <th className="text-left px-2 py-2 font-medium">Eksik bilgisi</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {prices.items.map((item) => (
                            <tr key={item.id} className={`border-t border-gray-100 ${ORDER_STATUS_ROW_COLORS[item.status]}`}>
                              <td className="px-3 py-2">
                                <input type="checkbox" aria-label={`${item.name} seç`} checked={pickedItems[order.id]?.includes(item.id) || false} onChange={() => togglePickedItem(order.id, item.id)} />
                              </td>
                              <td className="px-3 py-2">
                                <div className="font-medium">{item.name}</div>
                                {item.sku && <div className="text-xs text-gray-400">{item.sku}</div>}
                              </td>
                              <td className="px-2 py-2 text-center">{item.quantity}</td>
                              <td className="px-2 py-2 text-center">{item.unit}</td>
                              <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{money(item.unit_price)}</td>
                              <td className="whitespace-nowrap px-2 py-2 text-right font-medium tabular-nums">{money(item.total)}</td>
                              <td className="px-2 py-2">
                                <select
                                  value={item.status}
                                  onChange={(e) => quickItemStatusUpdate(order.id, item.id, e.target.value as OrderStatus)}
                                  className={`w-full text-xs rounded-lg px-2 py-1 border-0 ${ORDER_STATUS_COLORS[item.status]}`}
                                >
                                  {ALL_STATUSES.map((s) => (
                                    <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>
                                  ))}
                                </select>
                              </td>
                              {missingCount > 0 && <td className="px-2 py-2 text-xs text-gray-500">
                                {item.status === 'eksik_urun' && (
                                  <div>
                                    {item.missing_qty ? <span className="text-red-600 font-medium">{item.missing_qty} adet eksik</span> : null}
                                    {item.missing_note && <div className="text-gray-400">{item.missing_note}</div>}
                                  </div>
                                )}
                              </td>}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap gap-2 justify-end">
                      <button
                        onClick={() => generateIrsaliye(displayOrder)}
                        className={`px-3 py-1.5 text-sm border rounded-lg flex items-center gap-1.5 font-medium text-white ${proposal ? 'bg-[#040023]' : brand.buttonColor} hover:opacity-90`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Teslimat Belgesi
                      </button>
                      <button
                        disabled={prices.missingRate} onClick={() => startEdit(displayOrder)}
                        className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50"
                      >
                        Düzenle
                      </button>
                      <button
                        onClick={() => {
                          if (confirm('Bu siparişi silmek istediğinize emin misiniz?')) {
                            removeOrder(order.id);
                          }
                        }}
                        className="px-3 py-1.5 text-sm border border-red-300 rounded-lg text-red-600 hover:bg-red-50"
                      >
                        Sil
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>}
    </div>
  );
}
