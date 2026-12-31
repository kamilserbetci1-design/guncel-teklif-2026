'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { History, Trash2 } from 'lucide-react';

export const DraftOwner = createContext('');

type Form = {
  newItem: { name: string; price: string; description: string; cost: string };
  attachments: unknown[];
  customerPhone: string;
  customerAddress: string;
  customerCity: string;
  items: { type?: string }[];
  customerName: string;
  projectName: string;
  proposalNo: string;
  brandId: string;
};

type Draft<T> = { id: string; scope: string; updated: number; data: T };
const retention = 7 * 86400000;
const table = 'drafts';
let connection: Promise<IDBDatabase> | undefined;

// Ayrı depoda tut: taslaklar teklif geçmişine veya ortak kayıtlara karışmasın.
function openDatabase() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('teklif-taslaklari-v1', 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(table, { keyPath: 'id' });
        store.createIndex('scope', 'scope');
        store.createIndex('updated', 'updated');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = undefined; };
        resolve(db);
      };
    }).catch(error => { connection = undefined; throw error; });
  }
  return connection;
}

async function readDrafts<T>(scope: string): Promise<Draft<T>[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(table, 'readwrite');
    const store = tx.objectStore(table);
    const expired = store.index('updated').openKeyCursor(IDBKeyRange.upperBound(Date.now() - retention));
    expired.onsuccess = () => {
      const cursor = expired.result;
      if (!cursor) return;
      store.delete(cursor.primaryKey);
      cursor.continue();
    };
    const rows = store.index('scope').getAll(scope);
    tx.oncomplete = () => resolve(rows.result.filter(row => row.updated > Date.now() - retention)
      .sort((a, b) => b.updated - a.updated));
    tx.onabort = () => reject(tx.error);
  });
}

async function writeDraft<T>(id: string, entry?: Draft<T>) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(table, 'readwrite');
    const records = tx.objectStore(table);
    if (entry) records.put(entry);
    else records.delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

type Status = 'idle' | 'pending' | 'saved' | 'error';

export function useProposalDraft<T extends Form>(data: T, ready: boolean, editId: string | null, customerId: string | null) {
  const owner = useContext(DraftOwner);
  const scope = JSON.stringify([data.brandId, owner, editId, editId ? null : customerId]);
  const [options, setOptions] = useState<Draft<T>[] | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const previous = useRef<T | undefined>(undefined);
  const pending = useRef<Draft<T> | undefined>(undefined);
  const id = useRef('');
  const revision = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const active = useRef(false);

  useEffect(() => {
    let cancelled = false;
    active.current = true;
    readDrafts<T>(scope).then(rows => {
      if (!cancelled) setOptions(rows);
    }).catch(() => {
      if (cancelled) return;
      setOptions([]);
      setStatus('error');
    });
    return () => { cancelled = true; active.current = false; };
  }, [scope]);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const draft = pending.current;
    if (!draft) return;
    pending.current = undefined;
    const seq = revision.current;
    void writeDraft(draft.id, draft).then(() => {
      if (active.current && seq === revision.current) setStatus('saved');
    }).catch(() => {
      if (active.current && seq === revision.current) setStatus('error');
    });
  }, []);

  useEffect(() => {
    const hide = () => { if (document.hidden) flush(); };
    const warn = (event: BeforeUnloadEvent) => {
      flush();
      if (id.current && (status === 'error' || status === 'pending')) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', warn);
    };
  }, [flush, status]);

  // Next.js geri/ileri gezinmesinde pagehide çalışmayabilir.
  useEffect(() => () => flush(), [flush]);

  useEffect(() => {
    if (!ready || !options || options.length) return;
    const old = previous.current;
    previous.current = data;
    if (!old || !Object.keys(data).some(key => data[key as keyof T] !== old[key as keyof T])) return;
    // Yeni boş formdaki otomatik kur ve hazırlayan güncellemeleri taslak açmaz.
    const started = editId || id.current || data.items.length || data.customerName || data.customerPhone ||
      data.customerAddress || data.customerCity || data.projectName || data.attachments.length ||
      data.newItem.name || data.newItem.description || data.newItem.price || data.newItem.cost;
    if (!started) return;
    if (!id.current) id.current = crypto.randomUUID();
    revision.current++;
    pending.current = { id: id.current, scope, data, updated: Date.now() };
    setStatus('pending');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 350);
  });

  // Kaydet tıklandıktan sonra girilen değişiklikleri silme.
  const submittedRevision = revision.current;
  const saved = async () => {
    if (submittedRevision !== revision.current) return;
    const key = id.current;
    revision.current++;
    window.clearTimeout(timer.current);
    pending.current = undefined;
    if (!key) return;
    try {
      await writeDraft(key);
      if (key === id.current && revision.current === submittedRevision + 1) {
        id.current = '';
        setStatus('idle');
      }
    } catch {
      setStatus('error');
    }
  };

  const choose = (restore: (value: T) => void) => {
    if (!options) return <p role="status" className="p-5 text-sm text-slate-500">Taslaklar kontrol ediliyor…</p>;
    if (!options.length) return null;
    return (
      <section className="mx-auto my-12 max-w-xl rounded-2xl border bg-white p-6 shadow-sm">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><History className="h-5 w-5 text-orange-500" /> Yarım kalan teklifin var</h1>
        <p className="mt-2 text-sm text-slate-600">Bu tarayıcıdaki taslaklar son değişiklikten itibaren 7 gün saklanır.</p>
        {editId && <p className="mt-2 text-sm text-slate-600">Devam edersen taslağı açarsın. Kayıtlı teklif ancak kaydettiğinde güncellenir.</p>}
        {options.map(entry => (
          <div key={entry.id} className="mt-4 rounded-xl border border-orange-200 bg-orange-50/50 p-4">
            <div className="break-words font-bold">{entry.data.customerName || entry.data.projectName || entry.data.proposalNo}</div>
            <p className="mt-1 text-sm text-slate-600">{entry.data.items.filter(row => row.type !== 'section').length} ürün satırı · {new Date(entry.updated).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <button type="button" className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700" onClick={() => {
                id.current = entry.id;
                restore(entry.data);
                setOptions([]);
                setStatus('saved');
              }}>Kaldığım yerden devam et</button>
              <button type="button" className="flex items-center gap-1 text-sm text-red-700" onClick={async () => {
                if (!confirm('Bu cihazdaki taslak silinsin mi?')) return;
                try {
                  await writeDraft(entry.id);
                  setOptions(list => list?.filter(row => row.id !== entry.id) ?? []);
                } catch { alert('Taslak silinemedi. Tekrar deneyin.'); }
              }}><Trash2 className="h-4 w-4"/> Taslağı sil</button>
            </div>
          </div>
        ))}
        <button type="button" className="mt-5 text-sm font-semibold text-slate-700 underline underline-offset-4" onClick={() => setOptions([])}>
          {editId ? 'Kayıtlı teklifi aç' : 'Yeni teklif oluştur'}
        </button>
      </section>
    );
  };

  const indicator = status !== 'idle' && (
    <p role="status" className={status === 'error' ? 'text-sm font-medium text-red-700' : 'text-xs font-medium text-slate-500'}>
      {status === 'error' ? 'Bu tarayıcıda taslak saklanamadı. Ayrılmadan önce teklifi kaydet.'
        : status === 'pending' ? 'Taslak kaydediliyor…' : 'Taslak bu tarayıcıda kaydedildi'}
    </p>
  );

  return { choose, indicator, saved };
}
