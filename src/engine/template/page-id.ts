import type { Lang } from '../types.ts';
import type { Extent } from './charset.ts';
import type { PaperFormat } from './sheet.ts';

/** Inhalt der gedruckten Seitenkennung. Sie beschreibt die Seite vollständig: Der Scan braucht keine Layout-Datei. */
export interface PageId {
  format: PaperFormat;
  lang: Lang;
  /** `sample`: linierte Seite der Textprobe, ohne Kästchen. */
  extent: Extent | 'sample';
  page: number;
  /** Erster Platz der Zeichenliste auf dieser Seite und die gedruckten Plätze relativ dazu. */
  start: number;
  mask: number[];
}

export const MASK_BITS = 128;
export const ID_COLUMNS = 84;
const VERSION = 2;
/** Reihenfolge steckt in gedruckten Seiten. Das letzte Bit des Kopfs trennt Vorlagen mit Kästchen von allem anderen. */
const EXTENTS = [['basic', 'detailed'], ['sample']] as const;
/** Version, Papier, Sprache, Umfang, Seite, Start, ohne Kästchen. */
const WIDTHS = [4, 1, 1, 2, 5, 10, 1] as const;
export const ID_BITS = WIDTHS.reduce((a, b) => a + b, 0) + MASK_BITS + 16;

function crc16(bits: readonly boolean[]): number {
  let crc = 0xffff;
  for (const b of bits) {
    const top = ((crc >> 15) & 1) !== (b ? 1 : 0);
    crc = (crc << 1) & 0xffff;
    if (top) crc ^= 0x1021;
  }
  return crc;
}
/** Wechselmuster darüber: Sonst entstünden lange schwarze Balken, neben denen die Belichtung kippt. */
const whiten = (bits: readonly boolean[]): boolean[] => bits.map((b, i) => b !== ((Math.floor(i / ID_COLUMNS) + i) % 2 === 0));
const toBits = (v: number, n: number): boolean[] => Array.from({ length: n }, (_, i) => ((v >> (n - 1 - i)) & 1) === 1);
const fromBits = (b: readonly boolean[]): number => b.reduce((v, x) => v * 2 + (x ? 1 : 0), 0);

export function encodePageId(id: PageId): boolean[] {
  const other = id.extent === 'sample' ? 1 : 0;
  const head = [VERSION, id.format === 'Letter' ? 1 : 0, id.lang === 'en' ? 1 : 0, EXTENTS[other]!.indexOf(id.extent as never), id.page, id.start, other];
  const on = new Set(id.mask);
  const bits = [...head.flatMap((v, i) => toBits(v, WIDTHS[i]!)), ...Array.from({ length: MASK_BITS }, (_, i) => on.has(i))];
  return whiten([...bits, ...toBits(crc16(bits), 16)]);
}

export function decodePageId(printed: readonly boolean[]): PageId | null {
  if (printed.length !== ID_BITS) return null;
  const bits = whiten(printed);
  const body = bits.slice(0, -16);
  if (crc16(body) !== fromBits(bits.slice(-16))) return null;
  let at = 0;
  const [version, format, lang, extent, page, start, other] = WIDTHS.map((n) => fromBits(body.slice(at, (at += n)))) as [number, number, number, number, number, number, 0 | 1];
  const kind = EXTENTS[other][extent];
  if (version !== VERSION || !kind) return null;
  const mask = body.slice(-MASK_BITS).flatMap((b, i) => (b ? [i] : []));
  return { format: format ? 'Letter' : 'A4', lang: lang ? 'en' : 'de', extent: kind, page, start, mask };
}
