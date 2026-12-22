import type { NextRequest } from 'next/server';
import { cariDb, getAuthUser, isCariConfigured, notConfigured, unauthorized } from '@/lib/cari-auth';
import { ITEM_NOTE_LIMIT, isItemNoteCategory, type ProposalItemNote, type ProposalItemNoteCounts, type ProposalItemNotes } from '@/lib/proposal-item-notes';
import type { ProposalItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

const notesBucket = 'mutpro-proposal-item-notes';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isNoteFile = (name: string) => name.endsWith('.json') && uuid.test(name.slice(0, -5));
const folderKey = (id: string) => Buffer.from(id).toString('base64url');
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'private, no-store' },
});
const databaseError = () => json({ error: 'Notlara erişilemedi. Lütfen tekrar deneyin.' }, 500);

async function proposalContext(req: NextRequest) {
  if (!isCariConfigured()) return notConfigured();
  const username = getAuthUser(req);
  if (!username) return unauthorized();

  const proposalId = req.nextUrl.searchParams.get('teklif');
  if (!proposalId || proposalId.length > 128) {
    return json({ error: 'Teklif bilgisi gerekli.' }, 400);
  }

  const db = cariDb();
  const [account, proposal] = await Promise.all([
    db.from('cari_users').select('id').eq('username', username).maybeSingle(),
    db.from('proposals').select('proposal_no, items').eq('id', proposalId).eq('brand_id', 'mutpro').maybeSingle(),
  ]);
  if (account.error || proposal.error) return databaseError();
  if (!account.data) return unauthorized();
  if (!proposal.data) return json({ error: 'Teklif bulunamadı.' }, 404);
  const items: ProposalItem[] = Array.isArray(proposal.data.items) ? proposal.data.items : [];

  return {
    bucket: db.storage.from(notesBucket),
    directory: `${account.data.id}/${folderKey(proposalId)}`,
    items: items.filter(row => row && row.type !== 'section' && row.id != null && String(row.id) !== ''),
    proposalNo: String(proposal.data.proposal_no || ''),
  };
}

type ProposalContext = Exclude<Awaited<ReturnType<typeof proposalContext>>, Response>;

function itemContext(context: ProposalContext, itemId: string | null) {
  if (!itemId || itemId.length > 128) return json({ error: 'Ürün satırı gerekli.' }, 400);
  const item = context.items.find(row => String(row.id) === itemId);
  if (!item) return json({ error: 'Ürün satırı bulunamadı. Teklifi kaydedip notları tekrar açın.' }, 404);

  return {
    bucket: context.bucket,
    directory: `${context.directory}/${folderKey(itemId)}`,
    item,
    proposalNo: context.proposalNo,
  };
}

type ItemContext = Exclude<ReturnType<typeof itemContext>, Response>;

async function readCounts(context: ProposalContext) {
  const ids = new Map(context.items.map(item => [folderKey(String(item.id)), String(item.id)]));
  const counts = new Map<string, number>();
  const prefix = `${context.directory}/`;
  let cursor: string | undefined;
  if (ids.size === 0) return json({ counts: [] });

  for (;;) {
    const { data, error } = await context.bucket.listV2({ prefix, cursor, with_delimiter: false, limit: 500 });
    if (error) return databaseError();
    for (const file of data.objects) {
      const path = file.key ?? file.name;
      if (!path.startsWith(prefix)) continue;
      const [folder, name, nested] = path.slice(prefix.length).split('/');
      const itemId = ids.get(folder);
      if (itemId && name && nested === undefined && isNoteFile(name)) counts.set(itemId, (counts.get(itemId) ?? 0) + 1);
    }
    if (!data.hasNext) break;
    if (!data.nextCursor || data.nextCursor === cursor) return databaseError();
    cursor = data.nextCursor;
  }

  const result: ProposalItemNoteCounts = Array.from(counts, ([itemId, count]) => ({ itemId, count }));
  return json({ counts: result });
}

async function readNote(context: ItemContext, file: string): Promise<ProposalItemNote> {
  const { data, error } = await context.bucket.download(`${context.directory}/${file}`, {}, { cache: 'no-store' });
  if (error) throw error;
  return JSON.parse(await data.text()) as ProposalItemNote;
}

export async function GET(req: NextRequest) {
  const proposal = await proposalContext(req);
  if (proposal instanceof Response) return proposal;
  const itemId = req.nextUrl.searchParams.get('satir');
  if (itemId === null) return readCounts(proposal);
  const context = itemContext(proposal, itemId);
  if (context instanceof Response) return context;

  const notes = new Map<string, ProposalItemNote>();
  const pageSize = 25;
  try {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await context.bucket.list(context.directory, {
        limit: pageSize, offset, sortBy: { column: 'name', order: 'asc' },
      });
      if (error) return databaseError();
      const batch = await Promise.all(data
        .filter(file => isNoteFile(file.name))
        .map(file => readNote(context, file.name)));
      for (const note of batch) notes.set(note.id, note);
      if (data.length < pageSize) break;
    }
  } catch {
    return databaseError();
  }
  const result: ProposalItemNotes = {
    proposalNo: context.proposalNo,
    productName: String(context.item.name || 'Ürün'),
    sku: String(context.item.sku || ''),
    notes: Array.from(notes.values()).sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)),
  };
  return json(result);
}

export async function POST(req: NextRequest) {
  const proposal = await proposalContext(req);
  if (proposal instanceof Response) return proposal;
  const context = itemContext(proposal, req.nextUrl.searchParams.get('satir'));
  if (context instanceof Response) return context;
  if (!req.headers.get('content-type')?.startsWith('application/json')) {
    return json({ error: 'Not gönderilemedi.' }, 415);
  }

  const input = await req.json().catch(() => null);
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  const category: unknown = input?.category ?? 'general';
  if (typeof input?.id !== 'string' || !uuid.test(input.id) || !body || body.length > ITEM_NOTE_LIMIT || !isItemNoteCategory(category)) {
    return json({ error: 'Not metnini kontrol edin.' }, 400);
  }

  const note: ProposalItemNote = { id: input.id.toLowerCase(), body, created_at: new Date().toISOString(), category };
  const filename = `${note.id}.json`;
  const { error } = await context.bucket.upload(`${context.directory}/${filename}`, JSON.stringify(note), {
    contentType: 'application/json', cacheControl: '0', upsert: false,
  });
  if (!error) return json(note);

  // A retry after a lost response can return the original note without creating a second copy.
  try {
    const existing = await readNote(context, filename);
    return existing.body === note.body && (existing.category ?? 'general') === category ? json(existing) : databaseError();
  } catch {
    return databaseError();
  }
}
