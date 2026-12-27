import { EngineError } from '../engine/errors.ts';
import type { Doc, HandFont } from '../engine/types.ts';

export type AssetKind = 'image' | 'font' | 'mesh' | 'audio' | 'code';
/** Datei, auf die Ebenen verweisen. `id` ist der Hash des Inhalts. */
export interface Asset {
  id: string;
  kind: AssetKind;
  name: string;
  mime: string;
  data: ArrayBuffer;
}
export interface StoredDoc {
  id: string;
  updatedAt: string;
  doc: Doc;
}
interface Tables {
  fonts: HandFont;
  docs: StoredDoc;
  assets: Asset;
  meta: { id: string; value: unknown };
}
export type Table = keyof Tables;
const TABLES: readonly Table[] = ['fonts', 'docs', 'assets', 'meta'];

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open('handschrift', 1);
    } catch (e) {
      // Sind Websitedaten gesperrt, wirft schon der Aufruf.
      reject(storageError(e instanceof DOMException ? e : null));
      return;
    }
    req.onupgradeneeded = () => {
      for (const t of TABLES) req.result.createObjectStore(t, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      // Ein zweites Fenster mit neuerer Fassung darf aktualisieren; hier wird beim nächsten Zugriff neu geöffnet.
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      db.onclose = () => (opening = null);
      resolve(db);
    };
    req.onerror = () => reject(storageError(req.error));
    req.onblocked = () => reject(storageError(null));
  }).catch((e: unknown) => {
    opening = null;
    throw e;
  });
  return opening;
}

/** Falsch, wenn der Browser gar keine Ablage öffnet. */
export const available = (): Promise<boolean> => open().then(() => true, () => false);

function storageError(cause: DOMException | null): EngineError {
  const full = cause?.name === 'QuotaExceededError';
  const e = full
    ? new EngineError('storage-full', { de: 'Der Speicher des Browsers ist voll. Sichere deine Arbeit als Datei und lösche alte Projekte.', en: 'The browser storage is full. Save your work as a file and delete old projects.' })
    : new EngineError('storage', { de: 'Der Browser lässt das Speichern nicht zu, zum Beispiel im privaten Fenster. Sichere deine Arbeit als Datei.', en: 'The browser does not allow saving, for example in a private window. Save your work as a file.' });
  e.cause = cause;
  return e;
}

/**
 * Führt `work` in einer Transaktion aus und wartet, bis sie gespeichert ist. `work` darf nur Anfragen an diese
 * Tabellen stellen; ein Warten auf anderes beendet die Transaktion vorzeitig.
 */
async function transaction<T>(tables: readonly Table[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => T): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(tables, mode);
    const out = work(tx);
    tx.oncomplete = () => resolve(out);
    tx.onabort = () => reject(storageError(tx.error));
  });
}

export async function read<K extends Table>(table: K, id: string): Promise<Tables[K] | undefined> {
  const req = await transaction([table], 'readonly', (tx) => tx.objectStore(table).get(id) as IDBRequest<Tables[K] | undefined>);
  return req.result;
}

export async function readAll<K extends Table>(table: K): Promise<Tables[K][]> {
  const req = await transaction([table], 'readonly', (tx) => tx.objectStore(table).getAll() as IDBRequest<Tables[K][]>);
  return req.result;
}

export async function ids(table: Table): Promise<string[]> {
  const req = await transaction([table], 'readonly', (tx) => tx.objectStore(table).getAllKeys());
  return req.result as string[];
}

/** Schreibt alles oder nichts. */
export async function write(rows: { [K in Table]?: readonly Tables[K][] }): Promise<void> {
  const tables = TABLES.filter((t) => rows[t]?.length);
  if (!tables.length) return;
  await transaction(tables, 'readwrite', (tx) => {
    for (const t of tables) for (const row of rows[t]!) tx.objectStore(t).put(row);
  });
}

export async function remove(table: Table, keys: readonly string[]): Promise<void> {
  if (keys.length) await transaction([table], 'readwrite', (tx) => keys.forEach((k) => tx.objectStore(table).delete(k)));
}

/** Liest und schreibt in einem Zug, damit zwei Fenster einander nichts überschreiben. */
export async function update<K extends Table>(table: K, id: string, change: (old: Tables[K] | undefined) => Tables[K]): Promise<Tables[K]> {
  let next: Tables[K] | undefined;
  let failure: unknown;
  await transaction([table], 'readwrite', (tx) => {
    const store = tx.objectStore(table);
    const req = store.get(id) as IDBRequest<Tables[K] | undefined>;
    req.onsuccess = () => {
      try {
        next = change(req.result);
        store.put(next);
      } catch (e) {
        failure = e;
        tx.abort();
      }
    };
  }).catch((e: unknown) => {
    throw failure ?? e;
  });
  return next!;
}

export const getMeta = async (id: string): Promise<unknown> => (await read('meta', id))?.value;
export const setMeta = (id: string, value: unknown): Promise<void> => write({ meta: [{ id, value }] });
