import type { ProposalAttachment } from './types';

export const MAX_PROPOSAL_ATTACHMENTS = 8;
export const ATTACHMENT_TITLE_LIMIT = 100;
export const ATTACHMENT_FILE_MB = 20;
const ATTACHMENT_FORMATS = ['image/jpeg', 'image/png', 'image/webp'];

export function readProposalAttachments(value: unknown): ProposalAttachment[] {
  if (!Array.isArray(value)) return [];

  return value.filter((entry): entry is ProposalAttachment =>
    typeof entry?.id === 'string' &&
    typeof entry.title === 'string' &&
    typeof entry.image === 'string' &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(entry.image) &&
    Number.isInteger(entry.width) && entry.width > 0 &&
    Number.isInteger(entry.height) && entry.height > 0
  ).slice(0, MAX_PROPOSAL_ATTACHMENTS);
}

export async function createProposalAttachment(file: File): Promise<ProposalAttachment> {
  if (!ATTACHMENT_FORMATS.includes(file.type)) {
    throw new Error('PNG, JPG veya WebP formatında bir çizim seçin.');
  }
  if (file.size > ATTACHMENT_FILE_MB * 1024 * 1024) {
    throw new Error(`Dosya boyutu en fazla ${ATTACHMENT_FILE_MB} MB olabilir.`);
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Çizim işlenemedi.');

    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return {
      id: crypto.randomUUID(),
      title: file.name.replace(/\.[^.]+$/, '').slice(0, ATTACHMENT_TITLE_LIMIT),
      image: canvas.toDataURL('image/jpeg', 0.92),
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
