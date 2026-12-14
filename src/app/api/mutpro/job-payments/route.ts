import { NextRequest, NextResponse } from 'next/server';
import { cariDb, getAuthUser, isCariConfigured, notConfigured, unauthorized } from '@/lib/cari-auth';
import { JOB_PAYMENT_METHODS } from '@/lib/job-payment-methods';

export const dynamic = 'force-dynamic';

const badRequest = () => NextResponse.json({ error: 'Ödeme bilgilerini kontrol edin.' }, { status: 400 });
const databaseError = () => NextResponse.json({ error: 'Ödeme kaydına erişilemedi.' }, { status: 500 });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function paymentTable(req: NextRequest) {
  if (!isCariConfigured()) return notConfigured();
  if (!getAuthUser(req)) return unauthorized();
  const proposalId = req.nextUrl.searchParams.get('proposal');
  if (!proposalId || proposalId.length > 128) return badRequest();
  const db = cariDb();
  const { data, error } = await db.from('proposals').select('currency')
    .eq('id', proposalId).eq('brand_id', 'mutpro').maybeSingle();
  if (error) return databaseError();
  if (!data) return NextResponse.json({ error: 'MutPro teklifi bulunamadı.' }, { status: 404 });
  return { table: db.from('mutpro_job_payments'), proposalId, currency: data.currency || 'TRY' };
}

export async function GET(req: NextRequest) {
  const job = await paymentTable(req);
  if (!('table' in job)) return job;
  const { data, error } = await job.table.select('*').eq('proposal_id', job.proposalId)
    .order('payment_date', { ascending: false }).order('id');
  return error ? databaseError() : NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const job = await paymentTable(req);
  if (!('table' in job)) return job;
  const input = await req.json().catch(() => null);
  if (!input || typeof input.id !== 'string' || !uuid.test(input.id) ||
      typeof input.recipient !== 'string' || !input.recipient.trim() || input.recipient.length > 200 ||
      typeof input.method !== 'string' || !Object.prototype.hasOwnProperty.call(JOB_PAYMENT_METHODS, input.method) ||
      typeof input.payment_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.payment_date) ||
      typeof input.amount !== 'number' || !Number.isFinite(input.amount) || input.amount <= 0 || input.amount >= 1e12 ||
      typeof input.note !== 'string' || input.note.length > 500 ||
      input.currency !== job.currency) return badRequest();
  const date = new Date(input.payment_date);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.payment_date) return badRequest();
  const amount = Math.round(input.amount * 100) / 100;
  if (amount <= 0) return badRequest();
  const { error } = await job.table.upsert({
    id: input.id,
    proposal_id: job.proposalId,
    recipient: input.recipient.trim(),
    method: input.method,
    payment_date: input.payment_date,
    amount,
    currency: job.currency,
    note: input.note.trim(),
  }, { ignoreDuplicates: true });
  return error ? databaseError() : NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const job = await paymentTable(req);
  if (!('table' in job)) return job;
  const id = req.nextUrl.searchParams.get('id');
  if (!id || !uuid.test(id)) return badRequest();
  const { error } = await job.table.delete().eq('proposal_id', job.proposalId).eq('id', id);
  return error ? databaseError() : NextResponse.json({ ok: true });
}
