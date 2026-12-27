import { EngineError } from '../engine/errors.ts';
import { BUILTIN_FONTS } from '../engine/font/builtin.ts';
import type { Doc, HandFont } from '../engine/types.ts';
import { check, type Check, FormatError, isRecord, isV1Font, isV1Layout, list, name, object, oneOf, text } from './check.ts';
import type { Asset, AssetKind } from './db.ts';
import { type Bundle, MAX_ASSET_BYTES, outlineAsset, renameRefs } from './files.ts';
import { contentId, newId } from './ids.ts';
import { document, handFont } from './schema.ts';
import type { FontLookup } from './v1.ts';

export const MAX_FILE_BYTES = 300e6;
const ASSET_KINDS: readonly AssetKind[] = ['image', 'font', 'mesh', 'audio', 'code'];

const base64: Check<ArrayBuffer> = (v, at) => {
  if (typeof v !== 'string' || v.length > (MAX_ASSET_BYTES * 4) / 3 + 4) throw new FormatError(at, 'Datei zu groß');
  try {
    return Uint8Array.from(atob(v), (c) => c.charCodeAt(0)).buffer;
  } catch {
    throw new FormatError(at, 'unlesbarer Anhang');
  }
};
const asset = object<Asset>({ id: text(100), kind: oneOf(...ASSET_KINDS), name, mime: text(100), data: base64 });
const bundle = object<{ docs: Doc[]; fonts: HandFont[]; assets: Asset[] }>({ docs: list(document, 5000), fonts: list(handFont, 1000), assets: list(asset, 5000) });

/** Liest `.handschrift`, `.handschrift.json` und Sicherungen, auch die aus v1. */
export async function readFile(file: Blob, fonts: FontLookup): Promise<Bundle> {
  if (file.size > MAX_FILE_BYTES) throw new EngineError('file-too-large', { de: 'Die Datei ist größer als 300 MB.', en: 'The file is larger than 300 MB.' });
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new FormatError('Datei', 'kein lesbares JSON');
  }
  if (isV1Layout(raw)) return { kind: 'project', docs: [await (await import('./v1.ts')).docFromV1(raw, fonts)], fonts: [], assets: [] };
  if (isV1Font(raw)) return { kind: 'font', docs: [], fonts: [(await import('./v1.ts')).fontFromV1(raw)], assets: [] };
  const format = isRecord(raw) ? raw.format : undefined;
  if (format === 'handschrift-font') return { kind: 'font', docs: [], fonts: [check(handFont, raw, 'Schrift')], assets: [] };
  if (format !== 'handschrift-project' && format !== 'handschrift-backup') throw new FormatError('Datei', 'unbekanntes Format');
  const b = check(bundle, raw);
  // Die Kennung in der Datei ist nur eine Behauptung; es zählt der Hash des Inhalts.
  const names = new Map<string, string>();
  const assets = new Map<string, Asset>();
  for (const a of b.assets) {
    const id = await contentId(a.data);
    names.set(a.id, id);
    assets.set(id, { ...a, id });
  }
  return { kind: format === 'handschrift-project' ? 'project' : 'backup', fonts: b.fonts, docs: b.docs.map((d) => renameRefs(d, (id) => names.get(id) ?? id, (id) => id)), assets: [...assets.values()] };
}

/**
 * Vergibt neue Kennungen, wo der Import sonst Vorhandenes überschriebe. Ist eine Schrift schon genau so da,
 * wird sie weiterbenutzt statt verdoppelt.
 */
export function resolveConflicts(b: Bundle, existing: readonly HandFont[], docIds: ReadonlySet<string>): Bundle {
  const same = (f: HandFont): string => JSON.stringify([f.name, f.metrics, f.spaceWidth, f.glyphs, f.style]);
  const known = new Map(existing.map((f) => [f.id, f]));
  // Unter einer eingebauten Kennung wäre die Schrift nie zu sehen.
  const reserved = (id: string): boolean => outlineAsset(id) !== null || BUILTIN_FONTS.some((b) => b.id === id);
  const renamed = new Map<string, string>();
  const fonts: HandFont[] = [];
  for (const f of b.fonts) {
    const old = known.get(f.id);
    if (!old && !reserved(f.id)) {
      fonts.push(f);
      known.set(f.id, f);
    } else if (!old || same(old) !== same(f)) {
      const id = newId();
      renamed.set(f.id, id);
      fonts.push({ ...f, id });
    }
  }
  const taken = new Set(docIds);
  const docs = b.docs.map((d) => {
    const id = taken.has(d.id) ? newId() : d.id;
    taken.add(id);
    return { ...renameRefs(d, (x) => x, (x) => renamed.get(x) ?? x), id };
  });
  return { ...b, fonts, docs };
}
