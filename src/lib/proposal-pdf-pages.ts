import type html2canvas from 'html2canvas';
import type { jsPDF } from 'jspdf';

type Block = { top: number; bottom: number };
type Options = {
  marginX: number;
  marginTop: number;
  scale: number;
  quality: number;
  prepare: (doc: Document, root: HTMLElement) => void;
};

// Tüm konumlar, görseller ve yazı tipleri yerleştikten sonraki PDF kopyasına aittir.
function measure(root: HTMLElement, scale: number, capacity: number) {
  const origin = root.getBoundingClientRect().top;
  const bounds = (rect: DOMRect) => ({
    top: Math.round((rect.top - origin) * scale),
    bottom: Math.round((rect.bottom - origin) * scale),
  });
  const blocks: Block[] = [];
  const selector = '.pdf-row, .print-keep, thead';
  const rows = Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(node =>
    !node.parentElement?.closest(selector) && node.getBoundingClientRect().height > 0
  );
  const boxes = rows.map(row => bounds(row.getBoundingClientRect()));
  rows.forEach((row, i) => {
    const box = boxes[i];
    if (box.bottom - box.top <= capacity) {
      // Sütun başlığını ve ara başlığı ilk üründen ayrı bırakma.
      let bottom = box.bottom;
      if (row.matches('thead, [data-pdf-heading]')) {
        for (let j = i + 1; j < rows.length && boxes[j].bottom - box.top <= capacity; j++) {
          bottom = boxes[j].bottom;
          if (!rows[j].hasAttribute('data-pdf-heading')) break;
        }
      }
      blocks.push({ top: box.top, bottom });
      return;
    }
    // Tek başına bir sayfayı aşan açıklamada yalnızca satır aralarında böl.
    const range = row.ownerDocument.createRange();
    range.selectNodeContents(row);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.height && rect.height * scale < capacity) blocks.push(bounds(rect));
    }
  });
  const last = root.lastElementChild?.getBoundingClientRect().bottom ?? origin;
  const padding = parseFloat(getComputedStyle(root).paddingBottom) || 0;
  const height = Math.ceil(Math.max(last - origin, root.scrollHeight - padding) * scale);
  return { blocks: blocks.sort((a, b) => a.top - b.top), height };
}

// Her sayfa bir öncekinin bittiği pikselde başlar. Boşluk sonraki kesimi kaydırmaz.
export function pageEnd(start: number, capacity: number, height: number, blocks: Block[]) {
  let end = Math.min(start + capacity, height);
  for (let i = blocks.length - 1; i >= 0; i--) {
    const { top, bottom } = blocks[i];
    if (top <= start) break;
    if (top < end && bottom > end) end = top;
  }
  return end;
}

export async function addProposalPages(
  pdf: jsPDF, render: typeof html2canvas, source: HTMLElement,
  { marginX, marginTop, scale, quality, prepare }: Options,
) {
  await source.ownerDocument.fonts?.ready;
  const width = source.offsetWidth;
  if (!width) throw new Error('Teklif genişliği ölçülemedi.');
  const innerW = pdf.internal.pageSize.getWidth() - 2 * marginX;
  const innerH = pdf.internal.pageSize.getHeight() - 2 * marginTop;
  const capacity = Math.floor(innerH * width * scale / innerW);
  // Çok uzun tekliflerde tarayıcının tek tuval boyut sınırına takılma.
  const batch = Math.max(capacity, Math.min(8192, Math.floor(14_000_000 / (width * scale))));
  const page = document.createElement('canvas');
  page.width = width * scale;
  const ctx = page.getContext('2d');
  if (!ctx) throw new Error('PDF sayfası hazırlanamadı.');

  let offset = 0;
  let layout = { height: source.scrollHeight * scale, blocks: [] as Block[] };
  while (offset < layout.height) {
    const height = Math.ceil(Math.min(batch, Math.max(capacity, layout.height - offset + 8 * scale)) / scale);
    const canvas = await render(source, {
      scale, width, height, y: offset / scale,
      useCORS: true, logging: false, backgroundColor: '#fff', scrollX: 0, scrollY: 0,
      windowWidth: Math.max(document.documentElement.clientWidth, width),
      windowHeight: Math.max(document.documentElement.clientHeight, source.scrollHeight),
      onclone: async (doc, root) => {
        Object.assign(root.style, {
          boxShadow: 'none', borderRadius: '0', margin: '0', overflow: 'visible',
          width: width + 'px', minWidth: width + 'px', maxWidth: width + 'px',
        });
        prepare(doc, root);
        await doc.fonts?.ready;
        layout = measure(root, scale, capacity);
      },
    });
    const start = offset;
    while (offset < layout.height) {
      const end = pageEnd(offset, capacity, layout.height, layout.blocks);
      if (end > start + canvas.height) break;
      const h = end - offset;
      if (h <= 0) throw new Error('Geçersiz PDF satır yüksekliği.');
      page.height = h;
      ctx.drawImage(canvas, 0, offset - start, canvas.width, h, 0, 0, canvas.width, h);
      if (offset) pdf.addPage();
      pdf.addImage(page.toDataURL('image/jpeg', quality), 'JPEG', marginX, marginTop, innerW, h * innerW / canvas.width);
      offset = end;
    }
    canvas.width = 0;
    if (offset === start) throw new Error('PDF sayfası oluşturulamadı.');
  }
  page.width = 0;
}
