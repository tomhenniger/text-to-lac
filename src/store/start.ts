import type { Doc, HandFont } from '../engine/types.ts';
import { getMeta, ids, setMeta } from './db.ts';
import { flush, openDoc, useEditor } from './editor.ts';
import { loadFont } from './fonts.ts';
import { loadDoc, refresh, store, useLibrary } from './library.ts';
import { loadPrinters } from './printers.ts';
import { isRecord } from './schema.ts';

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

let started: Promise<Taken | null> | null = null;

/**
 * Einmal beim Laden der App aufrufen: übernimmt v1, öffnet das letzte Projekt und speichert beim Verlassen.
 * Das Ergebnis sagt, was aus v1 kam.
 */
export function start(): Promise<Taken | null> {
  started ??= (async () => {
    addEventListener('pagehide', () => void flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flush();
    });
    const taken = await takeOverV1(localStorage);
    await Promise.all([refresh(), loadPrinters()]);
    const last = useLibrary.getState().docs[0];
    const doc = last && (await loadDoc(last.id));
    if (doc && useEditor.getState().past.length === 0) await openDoc(doc);
    return taken;
  })();
  return started;
}

/** Bittet den Browser, die Daten nicht von sich aus zu löschen. Erst nach der ersten eigenen Arbeit fragen. */
export const keepData = async (): Promise<boolean> => (await navigator.storage?.persist?.()) ?? false;
