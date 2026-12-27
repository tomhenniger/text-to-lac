import type { Doc, HandFont } from '../engine/types.ts';
import { getMeta, ids, setMeta } from './db.ts';
import { bringBack, catchUp, flush, leave, openDoc, useEditor } from './editor.ts';
import { loadFont } from './fonts.ts';
import { loadDoc, refresh, store, useLibrary } from './library.ts';
import { loadPrinters } from './printers.ts';
import { isRecord } from './check.ts';

export interface Taken {
  fonts: string[];
  layout: boolean;
  /** Namen der Schriften, die sich nicht lesen ließen. */
  failed: string[];
}

/** Liest die v1-Daten aus dem localStorage. Sie bleiben dort liegen. */
export async function takeOverV1(storage: Pick<Storage, 'getItem'>): Promise<Taken | null> {
  if (await getMeta('v1')) return null;
  const parse = (key: string): unknown => {
    try {
      return JSON.parse(storage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  };
  const taken: Taken = { fonts: [], layout: false, failed: [] };
  const old = parse('hw_fonts');
  const layout = parse('ttl_studio_layout');
  if (!isRecord(old) && !isRecord(layout)) return null;
  // Außerhalb der Fehlerfänger: Lädt der Umbau nicht, bleibt die Übernahme für den nächsten Start offen.
  const { docFromV1, fontFromV1 } = await import('./v1.ts');
  const known = new Set(await ids('fonts'));
  const fonts: HandFont[] = [];
  for (const [id, raw] of isRecord(old) ? Object.entries(old) : []) {
    if (known.has(id)) continue;
    try {
      // Die alte Kennung bleibt, weil alte Layouts auf sie verweisen.
      const font = fontFromV1(raw, id);
      fonts.push(font);
      taken.fonts.push(font.name);
    } catch {
      taken.failed.push(isRecord(raw) && typeof raw.name === 'string' ? raw.name : id);
    }
  }
  await store({ fonts, docs: [], assets: [] });
  let doc: Doc | null = null;
  if (isRecord(layout)) {
    try {
      doc = await docFromV1(layout, loadFont);
      if (!doc.layers.length) doc = null;
    } catch {
      taken.failed.push('Studio');
    }
  }
  if (doc) {
    await store({ fonts: [], docs: [doc], assets: [] });
    taken.layout = true;
  }
  await setMeta('v1', { at: new Date().toISOString(), ...taken });
  return taken.fonts.length || taken.layout || taken.failed.length ? taken : null;
}

/** Kennung des offenen Projekts, solange das Fenster lebt. Steht sie beim Start noch da, ist die Seite damit abgestürzt oder hängen geblieben. */
const OPEN = 'handschrift-offen';
async function crashedWith(id: string): Promise<boolean> {
  try {
    if (localStorage.getItem(OPEN) !== id) return false;
    // Ein zweites Fenster, das noch läuft, hält die Sperre; nach einem Absturz ist sie frei.
    return !(await navigator.locks.query()).held?.some((l) => l.name === OPEN);
  } catch {
    return false;
  }
}
function markOpen(): void {
  const mark = (open: boolean): void => {
    try {
      if (open) localStorage.setItem(OPEN, useEditor.getState().doc.id);
      else localStorage.removeItem(OPEN);
    } catch {
      // Ohne Speicher gibt es auch kein letztes Projekt.
    }
  };
  void navigator.locks?.request(OPEN, { mode: 'shared' }, () => new Promise(() => undefined)).catch(() => undefined);
  const follow = (): void => mark(document.visibilityState === 'visible');
  follow();
  useEditor.subscribe((s, old) => s.doc.id !== old.doc.id && follow());
  document.addEventListener('visibilitychange', follow);
  addEventListener('pagehide', () => mark(false));
  addEventListener('pageshow', follow);
}

export interface Started {
  /** Was aus v1 kam. */
  taken: Taken | null;
  /** Name des letzten Projekts, wenn es nach einem Absturz zu blieb. */
  skipped: string | null;
}
let started: Promise<Started> | null = null;

/** Einmal beim Laden der App aufrufen: übernimmt v1, öffnet das letzte Projekt und speichert beim Verlassen. */
export function start(): Promise<Started> {
  started ??= (async () => {
    const empty = useEditor.getState().doc;
    addEventListener('pagehide', leave);
    addEventListener('pageshow', (e) => e.persisted && void flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flush();
      else void Promise.all([catchUp(), refresh()]).catch(() => undefined);
    });
    const taken = await takeOverV1({ getItem: (key) => localStorage.getItem(key) });
    await bringBack();
    await Promise.all([refresh(), loadPrinters()]);
    const last = useLibrary.getState().docs[0];
    const skipped = last && (await crashedWith(last.id)) ? last.name : null;
    markOpen();
    const doc = last && !skipped && (await loadDoc(last.id));
    // Wer schneller war und schon etwas geöffnet oder gezeichnet hat, behält es samt Auswahl.
    if (doc) await openDoc(doc, () => useEditor.getState().doc === empty);
    return { taken, skipped };
  })();
  return started;
}

/** Bittet den Browser, die Daten nicht von sich aus zu löschen. Erst nach der ersten eigenen Arbeit fragen. */
export const keepData = async (): Promise<boolean> => (await navigator.storage?.persist?.()) ?? false;
