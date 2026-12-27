import type { Doc, HandFont, Layer } from '../engine/types.ts';
import { plainName } from './check.ts';
import type { Asset } from './db.ts';
import { now } from './ids.ts';

/** Inhalt einer gelesenen Datei, geprüft und mit eigenen Kennungen. */
export interface Bundle {
  kind: 'font' | 'project' | 'backup';
  fonts: HandFont[];
  docs: Doc[];
  assets: Asset[];
}

export const MAX_ASSET_BYTES = 60e6;
const toBase64 = (data: ArrayBuffer): string => {
  const bytes = new Uint8Array(data);
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
};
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
