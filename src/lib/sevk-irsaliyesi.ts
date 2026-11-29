import type { BrandConfig } from '@/lib/brands';
import type { Proposal, ProposalItem } from '@/lib/types';

export type SevkIrsaliyeItem = {
  name: string;
  quantity: number;
  unit?: string;
  sku?: string;
  description?: string;
};

export type SevkIrsaliyeInput = {
  brand: BrandConfig;
  belgeNo: string;
  teklifNo?: string;
  projectName?: string;
  customerName: string;
  customerAddress?: string;
  customerCity?: string;
  customerPhone?: string;
  customerTaxOffice?: string;
  customerTaxNumber?: string;
  items: SevkIrsaliyeItem[];
  notes?: string;
  orderDate?: string;
};

function esc(s: string): string {
  return (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function absoluteAssetUrl(path: string): string {
  if (!path) return '';
  if (/^https?:\/\//i.test(path) || path.startsWith('data:')) return path;
  if (typeof window === 'undefined') return path;
  const origin = window.location.origin;
  return path.startsWith('/') ? `${origin}${path}` : `${origin}/${path}`;
}

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

/** Teklif kalemlerinden (başlık satırları hariç) irsaliye listesi üretir. */
export function itemsFromProposal(items: ProposalItem[]): SevkIrsaliyeItem[] {
  return (items || [])
    .filter((i) => i.type !== 'section' && (i.name || '').trim())
    .map((i) => ({
      name: (i.name || '').trim(),
      quantity: Number(i.quantity) > 0 ? Number(i.quantity) : 1,
      unit: 'Adet',
    }));
}

export function sevkInputFromProposal(
  brand: BrandConfig,
  proposal: Pick<
    Proposal,
    | 'proposal_no'
    | 'proposal_date'
    | 'project_name'
    | 'customer_name'
    | 'customer_phone'
    | 'customer_city'
    | 'customer_address'
    | 'items'
  >,
  stripHtml: (v: string) => string
): SevkIrsaliyeInput {
  return {
    brand,
    belgeNo: `SI-${proposal.proposal_no}`,
    teklifNo: proposal.proposal_no,
    projectName: (proposal.project_name || '').trim(),
    customerName: stripHtml(proposal.customer_name || ''),
    customerAddress: proposal.customer_address || '',
    customerCity: proposal.customer_city || '',
    customerPhone: proposal.customer_phone || '',
    items: itemsFromProposal(proposal.items || []),
    orderDate: proposal.proposal_date,
  };
}

/** Yazdırılabilir sevk irsaliyesi penceresi açar. */
export function openSevkIrsaliyesi(input: SevkIrsaliyeInput): boolean {
  const items = input.items.filter((i) => (i.name || '').trim());
  if (items.length === 0) {
    if (typeof window !== 'undefined') {
      window.alert('Sevk irsaliyesi için teklifte en az bir ürün olmalı.');
    }
    return false;
  }

  const now = new Date();
  const todayFormatted = `${pad2(now.getDate())}.${pad2(now.getMonth() + 1)}.${now.getFullYear()}`;
  const timeFormatted = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const accent = input.brand.accentColor || '#111111';
  const logoUrl = absoluteAssetUrl(input.brand.logo);
  const senderName = (input.brand.legalName || input.brand.fullName || '').trim();
  const projectNote = (input.projectName || '').trim();
  const totalAdet = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);

  const itemRows = items
    .map((item, i) => {
      const qty = Number(item.quantity) || 0;
      const unit = item.unit || 'Adet';
      return `
      <tr class="item">
        <td class="no" style="padding:2px 6px;border:1px solid #e5e7eb;font-size:11px;text-align:center;color:#6b7280;">${i + 1}</td>
        <td style="padding:2px 8px;border:1px solid #e5e7eb;font-size:12px;"><div class="name" contenteditable="true" style="font-weight:600;color:#111;outline:none;">${esc(item.name)}</div><div class="line-note" contenteditable="true" data-ph="Satır notu"></div></td>
        <td style="padding:2px 6px;border:1px solid #e5e7eb;"><div class="qty" contenteditable="true" style="font-size:12px;text-align:center;font-weight:700;outline:none;">${qty}</div></td>
        <td style="padding:2px 6px;border:1px solid #e5e7eb;"><div class="unit" contenteditable="true" style="font-size:10px;text-align:center;color:#6b7280;outline:none;">${esc(unit)}</div></td>
        <td class="no-print" contenteditable="false" style="padding:4px;border:1px solid #e5e7eb;text-align:center;width:52px;"><button type="button" onclick="removeRow(this)" style="border:none;background:#fee2e2;color:#b91c1c;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;">Sil</button></td>
      </tr>`;
    })
    .join('');

  const senderTax =
    input.brand.taxOffice || input.brand.taxNumber
      ? `<div style="margin-top:2px;font-size:10px;line-height:1.35;color:#4b5563;">
          ${input.brand.taxOffice ? `${esc(input.brand.taxOffice)}` : ''}${input.brand.taxOffice && input.brand.taxNumber ? ' · ' : ''}${input.brand.taxNumber ? `VN ${esc(input.brand.taxNumber)}` : ''}
        </div>`
      : '';

  const customerTax =
    input.customerTaxOffice || input.customerTaxNumber
      ? `<div style="margin-top:2px;font-size:10px;line-height:1.35;color:#4b5563;">
          ${input.customerTaxOffice ? `${esc(input.customerTaxOffice)}` : ''}${input.customerTaxOffice && input.customerTaxNumber ? ' · ' : ''}${input.customerTaxNumber ? `VN ${esc(input.customerTaxNumber)}` : ''}
        </div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<title>Sevk İrsaliyesi - ${esc(input.belgeNo)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" />
<style>
  @page { size: A4; margin: 7mm 8mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: Inter, Helvetica Neue, Arial, sans-serif; }
  body { background: #fff; color: #333; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .box { max-width: 900px; margin: auto; padding: 16px 22px; }
  .mono { font-family: 'JetBrains Mono', Consolas, monospace; }
  [contenteditable="true"]:focus { outline: 1px dashed #93c5fd; background: #f8fbff; }
  .parties { display: flex; gap: 18px; padding: 6px 0; margin-bottom: 4px; border-top: 1px solid #e5e7eb; border-bottom: 1px solid #e5e7eb; }
  .party { flex: 1; min-width: 0; }
  .kicker { font-size: 9px; font-weight: 700; letter-spacing: 1.1px; text-transform: uppercase; color: #9ca3af; margin-bottom: 2px; }
  .party-body { font-size: 11px; line-height: 1.35; color: #111; outline: none; }
  .party-tel { margin-top: 2px; font-size: 11px; color: #111; }
  .project { margin-top: 2px; font-size: 12px; font-weight: 800; color: #c41e3a; outline: none; }
  .dates { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 2px 14px; font-size: 10px; color: #6b7280; margin: 4px 0 8px; }
  .dates b { font-weight: 600; color: #111; outline: none; }
  .line-note { margin-top: 1px; font-size: 10px; font-weight: 500; color: #4b5563; line-height: 1.3; outline: none; }
  .line-note:empty { display: none; }
  tr.item:hover .line-note:empty, .line-note:focus { display: block; }
  .line-note:empty:before, #note:empty:before { content: attr(data-ph); color: #c4c7ce; font-weight: 500; }
  #note ul { list-style: disc; padding-left: 18px; margin: 2px 0; }
  #note ol { list-style: decimal; padding-left: 18px; margin: 2px 0; }
  .ntb { width: 24px; height: 24px; border: none; background: transparent; border-radius: 4px; cursor: pointer; font-size: 12px; color: #4b5563; }
  .ntb:hover { background: #e5e7eb; }
  @media print {
    .no-print { display: none !important; }
    .box { padding: 0; max-width: none; }
    [contenteditable="true"] { outline: none !important; background: transparent !important; }
    .line-note:empty { display: none !important; }
    #note:empty:before { content: none !important; }
    .parties { padding: 4px 0; }
    .dates { margin-bottom: 4px; }
  }
</style>
</head>
<body>
<div class="no-print" style="text-align:center;padding:16px;background:#f9fafb;border-bottom:1px solid #e5e7eb;position:sticky;top:0;z-index:10;">
  <button type="button" onclick="addRow()" style="padding:12px 18px;background:#fff;color:#111;border:1px solid #d1d5db;border-radius:8px;font-weight:700;font-size:14px;cursor:pointer;margin-right:8px;">Satır Ekle</button>
  <button type="button" onclick="window.print()" style="padding:12px 28px;background:${accent};color:#fff;border:none;border-radius:8px;font-weight:700;font-size:14px;cursor:pointer;">Yazdır / PDF İndir</button>
  <div id="summary" style="margin-top:8px;font-size:12px;color:#6b7280;">${items.length} kalem · toplam ${totalAdet} adet · sayfadaki her yazı düzenlenebilir</div>
</div>

<div class="box" contenteditable="true">
  <table style="width:100%;border-collapse:collapse;margin-bottom:6px;">
    <tr>
      <td style="vertical-align:middle;width:55%;">
        ${logoUrl ? `<img id="logo" src="${esc(logoUrl)}" alt="${esc(input.brand.fullName)}" style="max-height:40px;max-width:200px;object-fit:contain;" />` : `<div id="logo" style="font-size:16px;font-weight:800;color:#111;">${esc(input.brand.fullName)}</div>`}
        <label class="no-print" contenteditable="false" style="display:inline-block;margin-top:4px;font-size:10px;font-weight:700;color:#2563eb;cursor:pointer;">Logo değiştir<input type="file" accept="image/*" onchange="setLogo(this)" style="display:none;" /></label>
        ${input.brand.slogan ? `<div style="font-size:9px;font-weight:600;color:#9ca3af;margin-top:2px;letter-spacing:1px;text-transform:uppercase;">${esc(input.brand.slogan)}</div>` : ''}
      </td>
      <td style="vertical-align:middle;width:45%;text-align:right;">
        <div style="font-size:15px;font-weight:800;color:${accent};letter-spacing:0.4px;">SEVK İRSALİYESİ</div>
        <div style="font-size:10px;color:#6b7280;line-height:1.45;margin-top:2px;">
          <strong style="color:#374151;">Belge</strong> <span class="mono" contenteditable="true" style="outline:none;">${esc(input.belgeNo)}</span>
          · <strong style="color:#374151;">Teklif</strong> <span class="mono" contenteditable="true" style="outline:none;">${esc(input.teklifNo || '')}</span>
        </div>
      </td>
    </tr>
  </table>

  <div class="parties">
    <div class="party">
      <div class="kicker" style="color:${accent};">Gönderen</div>
      <div contenteditable="true" class="party-body">
        <strong>${esc(senderName)}</strong><br/>
        ${input.brand.address.map((line) => esc(line)).join('<br/>')}
      </div>
      ${senderTax}
      <div class="party-tel"><strong>Tel</strong> <span class="mono" contenteditable="true" style="outline:none;">${esc(input.brand.phone || '')}</span></div>
    </div>
    <div class="party">
      <div class="kicker">Alıcı</div>
      <div contenteditable="true" class="party-body">
        <strong>${esc(input.customerName || 'Alıcı belirtilmedi')}</strong>${input.customerCity ? ` · ${esc(input.customerCity)}` : ''}<br/>
        ${input.customerAddress ? esc(input.customerAddress) : ''}
      </div>
      ${projectNote ? `<div contenteditable="true" class="project">${esc(projectNote)}</div>` : ''}
      ${customerTax}
      <div class="party-tel"><strong>Tel</strong> <span class="mono" contenteditable="true" style="outline:none;">${esc(input.customerPhone || '')}</span></div>
    </div>
  </div>
  <div class="dates">
    <span>Düzenleme <b contenteditable="true" class="mono">${todayFormatted}</b></span>
    <span>Fiili sevk <b contenteditable="true" class="mono">${todayFormatted}</b></span>
    <span>Saat <b contenteditable="true" class="mono">${timeFormatted}</b></span>
    <span>Teklif tarihi <b contenteditable="true" class="mono">${esc(input.orderDate || '')}</b></span>
  </div>

  <table style="width:100%;border-collapse:collapse;margin-bottom:6px;">
    <thead>
      <tr>
        <th style="background:${accent};color:#fff;padding:4px 6px;font-size:10px;text-align:center;border:1px solid ${accent};width:6%;">No</th>
        <th style="background:${accent};color:#fff;padding:4px 8px;font-size:10px;text-align:left;border:1px solid ${accent};width:68%;letter-spacing:0.6px;">ÜRÜN</th>
        <th style="background:${accent};color:#fff;padding:4px 6px;font-size:10px;text-align:center;border:1px solid ${accent};width:13%;">ADET</th>
        <th style="background:${accent};color:#fff;padding:4px 6px;font-size:10px;text-align:center;border:1px solid ${accent};width:13%;">BİRİM</th>
        <th class="no-print" style="background:${accent};color:#fff;padding:4px;border:1px solid ${accent};width:40px;"></th>
      </tr>
    </thead>
    <tbody id="lines">
      ${itemRows}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="2" style="text-align:right;font-weight:700;padding:3px 8px;background:#f9fafb;border:1px solid #e5e7eb;font-size:11px;">TOPLAM (<span id="kalem">${items.length}</span> Kalem)</td>
        <td id="adet" style="text-align:center;font-weight:800;padding:3px 6px;background:#f9fafb;border:1px solid #e5e7eb;font-size:12px;">${totalAdet}</td>
        <td style="text-align:center;font-weight:600;padding:3px 6px;background:#f9fafb;border:1px solid #e5e7eb;font-size:10px;color:#6b7280;">Adet</td>
        <td class="no-print" style="background:#f9fafb;border:1px solid #e5e7eb;"></td>
      </tr>
    </tfoot>
  </table>

  <div style="margin:8px 0 8px;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
      <div style="font-size:10px;font-weight:800;letter-spacing:1px;color:#374151;">GENEL NOT</div>
      <div class="no-print" contenteditable="false" style="display:flex;align-items:center;gap:1px;flex-wrap:wrap;">
        <button type="button" class="ntb" title="Kalın" onmousedown="event.preventDefault()" onclick="noteExec('bold')"><b>B</b></button>
        <button type="button" class="ntb" title="İtalik" onmousedown="event.preventDefault()" onclick="noteExec('italic')"><i>I</i></button>
        <button type="button" class="ntb" title="Altı çizili" onmousedown="event.preventDefault()" onclick="noteExec('underline')"><u>U</u></button>
        <span style="width:1px;height:14px;background:#e5e7eb;margin:0 2px;"></span>
        <button type="button" class="ntb" title="Küçük" onmousedown="event.preventDefault()" onclick="noteExec('fontSize','2')"><b>S</b></button>
        <button type="button" class="ntb" title="Orta" onmousedown="event.preventDefault()" onclick="noteExec('fontSize','3')"><b>M</b></button>
        <button type="button" class="ntb" title="Büyük" onmousedown="event.preventDefault()" onclick="noteExec('fontSize','5')"><b>L</b></button>
        <span style="width:1px;height:14px;background:#e5e7eb;margin:0 2px;"></span>
        <span style="position:relative;">
          <button type="button" class="ntb" title="Yazı rengi" onmousedown="event.preventDefault()" onclick="toggleNoteColors()">
            <span style="display:inline-block;width:14px;height:14px;border-radius:50%;border:1px solid #d1d5db;background:conic-gradient(#dc2626,#ea580c,#ca8a04,#16a34a,#2563eb,#7c3aed,#dc2626);"></span>
          </button>
          <span id="note-colors" style="display:none;position:absolute;right:0;top:26px;z-index:20;background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:6px;box-shadow:0 8px 20px rgba(0,0,0,.08);">
            ${['#111827', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#2563eb', '#7c3aed'].map((c) => `<button type="button" onmousedown="event.preventDefault()" onclick="noteExec('foreColor','${c}');toggleNoteColors(true)" title="${c}" style="width:16px;height:16px;border-radius:50%;border:1px solid #e5e7eb;background:${c};margin:2px;cursor:pointer;"></button>`).join('')}
          </span>
        </span>
        <span style="width:1px;height:14px;background:#e5e7eb;margin:0 2px;"></span>
        <button type="button" class="ntb" title="Madde işaretli liste" onmousedown="event.preventDefault()" onclick="noteExec('insertUnorderedList')">•</button>
        <button type="button" class="ntb" title="Numaralı liste" onmousedown="event.preventDefault()" onclick="noteExec('insertOrderedList')">1.</button>
        <button type="button" class="ntb" title="Biçimi temizle" onmousedown="event.preventDefault()" onclick="noteExec('removeFormat')">✕</button>
      </div>
    </div>
    <div id="note" contenteditable="true" data-ph="Genel notu buraya yazın" style="min-height:44px;border:1px solid #e5e7eb;border-radius:6px;padding:6px 8px;font-size:12px;line-height:1.4;color:#111;outline:none;">${esc(input.notes || '')}</div>
  </div>

  <table style="width:100%;border-collapse:collapse;margin-top:8px;">
    <tr>
      <td style="width:50%;border:1px solid #e5e7eb;padding:6px 8px 4px;text-align:center;height:63px;vertical-align:top;font-size:10px;font-weight:700;color:#6b7280;letter-spacing:0.8px;text-transform:uppercase;">
        Teslim Eden
        <div style="margin-top:22px;border-top:1px dashed #d1d5db;width:55%;margin-left:auto;margin-right:auto;padding-top:3px;font-size:9px;font-weight:500;color:#9ca3af;">İmza / Kaşe</div>
      </td>
      <td style="width:50%;border:1px solid #e5e7eb;padding:6px 8px 4px;text-align:center;height:63px;vertical-align:top;font-size:10px;font-weight:700;color:#6b7280;letter-spacing:0.8px;text-transform:uppercase;">
        Teslim Alan
        <div style="margin-top:22px;border-top:1px dashed #d1d5db;width:55%;margin-left:auto;margin-right:auto;padding-top:3px;font-size:9px;font-weight:500;color:#9ca3af;">İmza / Kaşe</div>
      </td>
    </tr>
  </table>

  <div style="margin-top:8px;text-align:center;font-size:9px;color:#9ca3af;border-top:1px solid #f3f4f6;padding-top:4px;line-height:1.4;">
    <div style="font-weight:700;color:#111;">${esc(senderName)}</div>
    <div>${input.brand.address.map((l) => esc(l)).join(' • ')}${input.brand.phone ? ` | ${esc(input.brand.phone)}` : ''}${input.brand.email ? ` | ${esc(input.brand.email)}` : ''}</div>
    ${input.brand.taxOffice || input.brand.taxNumber ? `<div>${input.brand.taxOffice ? `Vergi Dairesi: ${esc(input.brand.taxOffice)}` : ''}${input.brand.taxOffice && input.brand.taxNumber ? ' · ' : ''}${input.brand.taxNumber ? `VN: ${esc(input.brand.taxNumber)}` : ''}</div>` : ''}
    <div style="margin-top:3px;">Bu belge dijital ortamda oluşturulmuştur.</div>
  </div>
</div>
<script>
function renumber() {
  var rows = document.querySelectorAll('#lines tr.item');
  var total = 0;
  rows.forEach(function (tr, i) {
    var no = tr.querySelector('.no');
    if (no) no.textContent = String(i + 1);
    var qtyEl = tr.querySelector('.qty');
    var q = parseFloat(String(qtyEl ? qtyEl.textContent : '0').replace(',', '.')) || 0;
    total += q;
  });
  var kalem = document.getElementById('kalem');
  var adet = document.getElementById('adet');
  var summary = document.getElementById('summary');
  if (kalem) kalem.textContent = String(rows.length);
  if (adet) adet.textContent = String(total);
  if (summary) summary.textContent = rows.length + ' kalem · toplam ' + total + ' adet · sayfadaki her yazı düzenlenebilir';
}
function removeRow(btn) {
  var tr = btn.closest('tr');
  if (tr) tr.remove();
  renumber();
}
function addRow() {
  var tr = document.createElement('tr');
  tr.className = 'item';
  tr.innerHTML = '<td class="no" style="padding:2px 6px;border:1px solid #e5e7eb;font-size:11px;text-align:center;color:#6b7280;"></td>'
    + '<td style="padding:2px 8px;border:1px solid #e5e7eb;"><div class="name" contenteditable="true" style="font-weight:600;color:#111;outline:none;"></div><div class="line-note" contenteditable="true" data-ph="Satır notu"></div></td>'
    + '<td style="padding:2px 6px;border:1px solid #e5e7eb;"><div class="qty" contenteditable="true" style="font-size:12px;text-align:center;font-weight:700;outline:none;">1</div></td>'
    + '<td style="padding:2px 6px;border:1px solid #e5e7eb;"><div class="unit" contenteditable="true" style="font-size:10px;text-align:center;color:#6b7280;outline:none;">Adet</div></td>'
    + '<td class="no-print" contenteditable="false" style="padding:4px;border:1px solid #e5e7eb;text-align:center;"><button type="button" onclick="removeRow(this)" style="border:none;background:#fee2e2;color:#b91c1c;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;">Sil</button></td>';
  document.getElementById('lines').appendChild(tr);
  renumber();
  var name = tr.querySelector('.name');
  if (name) name.focus();
}
document.getElementById('lines').addEventListener('input', renumber);
function noteExec(cmd, val) {
  var note = document.getElementById('note');
  if (!note) return;
  note.focus();
  document.execCommand(cmd, false, val || null);
}
function toggleNoteColors(forceHide) {
  var box = document.getElementById('note-colors');
  if (!box) return;
  box.style.display = forceHide || box.style.display === 'inline' ? 'none' : 'inline';
}
function setLogo(input) {
  var file = input.files && input.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function () {
    var logo = document.getElementById('logo');
    if (!logo) return;
    if (logo.tagName === 'IMG') logo.src = reader.result;
    else {
      var img = document.createElement('img');
      img.id = 'logo';
      img.src = reader.result;
      img.alt = '';
      img.style.maxHeight = '40px';
      img.style.maxWidth = '200px';
      img.style.objectFit = 'contain';
      logo.replaceWith(img);
    }
  };
  reader.readAsDataURL(file);
  input.value = '';
}
</script>
</body>
</html>`;

  const w = window.open('', '_blank');
  if (!w) {
    window.alert('Açılır pencere engellendi. Lütfen bu site için pop-up izni verin.');
    return false;
  }
  w.document.write(html);
  w.document.close();
  return true;
}
