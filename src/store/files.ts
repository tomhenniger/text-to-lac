import { EngineError } from '../engine/errors.ts';
import { BUILTIN_FONTS } from '../engine/font/builtin.ts';
import type { Doc, HandFont, Layer } from '../engine/types.ts';
import type { Asset, AssetKind } from './db.ts';
import { contentId, newId, now } from './ids.ts';
import { check, type Check, document, FormatError, handFont, isRecord, isV1Font, isV1Layout, list, name, object, oneOf, plainName, text } from './schema.ts';
import type { FontLookup } from './v1.ts';

/** Inhalt einer gelesenen Datei, geprüft und mit eigenen Kennungen. */
export interface Bundle {
  kind: 'font' | 'project' | 'backup';
  fonts: HandFont[];
  docs: Doc[];
  assets: Asset[];
}

export const MAX_FILE_BYTES = 300e6;
export const MAX_ASSET_BYTES = 60e6;
const ASSET_KINDS: readonly AssetKind[] = ['image', 'font', 'mesh', 'audio', 'code'];

const base64: Check<ArrayBuffer> = (v, at) => {
  if (typeof v !== 'string' || v.length > (MAX_ASSET_BYTES * 4) / 3 + 4) throw new FormatError(at, 'Datei zu groß');
  try {
    return Uint8Array.from(atob(v), (c) => c.charCodeAt(0)).buffer;
  } catch {
    throw new FormatError(at, 'unlesbarer Anhang');
  }
};
const toBase64 = (data: ArrayBuffer): string => {
  const bytes = new Uint8Array(data);
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
};
const asset = object<Asset>({ id: text(100), kind: oneOf(...ASSET_KINDS), name, mime: text(100), data: base64 });
const bundle = object<{ docs: Doc[]; fonts: HandFont[]; assets: Asset[] }>({ docs: list(document, 5000), fonts: list(handFont, 1000), assets: list(asset, 5000) });

const encode = (kind: 'project' | 'backup', b: Omit<Bundle, 'kind'>): Blob =>
  new Blob([JSON.stringify({ format: `handschrift-${kind}`, version: 2, savedAt: now(), docs: b.docs, fonts: b.fonts, assets: b.assets.map((a) => ({ ...a, data: toBase64(a.data) })) })], { type: 'application/json' });

/** Schrift als Datei `.handschrift.json`. */
export const fontFile = (font: HandFont): Blob => new Blob([JSON.stringify(font)], { type: 'application/json' });
/** Projekt als Datei `.handschrift`, mit allem, was es braucht. */
export const projectFile = (doc: Doc, fonts: HandFont[], assets: Asset[]): Blob => encode('project', { docs: [doc], fonts, assets });
export const backupFile = (docs: Doc[], fonts: HandFont[], assets: Asset[]): Blob => encode('backup', { docs, fonts, assets });

/** Dateiname ohne Zeichen, an denen Betriebssysteme scheitern. */
export const fileName = (name: string, extension: string): string => {
  const safe = [...plainName(name).replace(/[\\/:*?"<>|\s]+/g, ' ').replace(/^[. ]+/, '')].slice(0, 80).join('').replace(/[. ]+$/, '');
  // Unter Windows sind das Geräte, keine Dateien.
  return `${/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(safe) ? '_' : ''}${safe || 'Handschrift'}.${extension}`;
};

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

const TTF = 'ttf:';
/** Kennung einer eingebetteten TTF-Schrift in `fontId`. */
export const outlineFontId = (assetId: string): string => TTF + assetId;
export const outlineAsset = (fontId: string): string | null => (fontId.startsWith(TTF) ? fontId.slice(TTF.length) : null);

/** Dateien und Schriften, die ein Dokument braucht. */
export function references(doc: Doc): { assets: Set<string>; fonts: Set<string> } {
  const assets = new Set<string>();
  const fonts = new Set<string>();
  renameRefs(doc, (id) => (assets.add(id), id), (id) => (fonts.add(id), id));
  return { assets, fonts };
}

export function renameRefs(doc: Doc, asset: (id: string) => string, font: (id: string) => string): Doc {
  const face = (id: string): string => {
    const a = outlineAsset(id);
    return a === null ? font(id) : outlineFontId(asset(a));
  };
  const layer = (l: Layer): Layer => {
    switch (l.type) {
      case 'text':
        return { ...l, fontId: face(l.fontId) };
      case 'trace':
        return { ...l, imageId: asset(l.imageId) };
      case 'image':
        return { ...l, imageId: asset(l.imageId), fontId: l.fontId === null ? null : face(l.fontId) };
      case 'generator':
        return { ...l, assetId: l.assetId === null ? null : asset(l.assetId), ...(l.fontId !== undefined && { fontId: face(l.fontId) }) };
      default:
        return l;
    }
  };
  return { ...doc, layers: doc.layers.map(layer), underlay: doc.underlay && { ...doc.underlay, imageId: asset(doc.underlay.imageId) } };
}

/**
 * Vergibt neue Kennungen, wo der Import sonst Vorhandenes überschriebe. Ist eine Schrift schon genau so da,
 * wird sie weiterbenutzt statt verdoppelt.
 */
export function resolveConflicts(b: Bundle, existing: readonly HandFont[], docIds: ReadonlySet<string>): Bundle {
  const same = (f: HandFont): string => JSON.stringify([f.name, f.metrics, f.spaceWidth, f.glyphs, f.style]);
  const known = new Map(existing.map((f) => [f.id, f]));
  // Eigene Schriften gehen beim Laden vor. Mit einer eingebauten Kennung änderte eine fremde Datei vorhandene Projekte.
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
