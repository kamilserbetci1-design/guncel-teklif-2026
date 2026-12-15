const cache = new Map<string, Promise<string>>();

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });
}

function isBackdrop(r: number, g: number, b: number, a: number) {
  if (a < 20) return true;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return min > 236 && max - min < 18;
}

/** Ürünü beyaz kenardan ayırıp kareye, eşit payla yerleştirir. */
export function normalizeQuotePhoto(src: string): Promise<string> {
  const key = String(src || '').trim();
  if (!key) return Promise.resolve(key);
  const hit = cache.get(key);
  if (hit) return hit;
  const job = frameProduct(key).catch(() => key);
  cache.set(key, job);
  return job;
}

async function frameProduct(src: string): Promise<string> {
  const img = await loadImage(src);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return src;

  const scanMax = 420;
  const scale = Math.min(1, scanMax / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * scale));
  const sh = Math.max(1, Math.round(h * scale));
  const scan = document.createElement('canvas');
  scan.width = sw;
  scan.height = sh;
  const sctx = scan.getContext('2d', { willReadFrequently: true });
  if (!sctx) return src;
  sctx.drawImage(img, 0, 0, sw, sh);

  let pixels: Uint8ClampedArray;
  try {
    pixels = sctx.getImageData(0, 0, sw, sh).data;
  } catch {
    return src;
  }

  let minX = sw;
  let minY = sh;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      if (isBackdrop(pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3])) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return src;

  const bx = minX / scale;
  const by = minY / scale;
  const bw = (maxX - minX + 1) / scale;
  const bh = (maxY - minY + 1) / scale;
  const content = Math.max(bw, bh);
  const margin = content * 0.11;
  const side = Math.max(1, Math.round(content + margin * 2));
  const out = document.createElement('canvas');
  out.width = side;
  out.height = side;
  const ctx = out.getContext('2d');
  if (!ctx) return src;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, side, side);
  ctx.drawImage(img, bx, by, bw, bh, (side - bw) / 2, (side - bh) / 2, bw, bh);
  return out.toDataURL('image/jpeg', 0.92);
}
