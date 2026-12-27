import { crc16, fromBits, toBits } from '../template/page-id.ts';
import type { PaperFormat } from '../template/sheet.ts';
import type { Lang, Point } from '../types.ts';

/**
 * Kennung des Prüfblatts. Kleiner als die der Vorlagen, denn der Stift muss jedes Feld ausmalen. Sie sagt nur, welches
 * Blatt es ist; was darauf steht, weiß der gespeicherte Bauplan.
 */
export interface ProofCode {
  format: PaperFormat;
  lang: Lang;
  /** Fingerabdruck des Blatts, 24 Bit. */
  stamp: number;
}

export const CODE = { columns: 24, rows: 2, module: 1.5 } as const;
const VERSION = 1;
const WIDTHS = [6, 1, 1, 24] as const;
const BITS = CODE.columns * CODE.rows;

/** Wechselmuster gegen lange dunkle Balken. */
const mix = (bits: readonly boolean[]): boolean[] => bits.map((b, i) => b !== ((Math.floor(i / CODE.columns) + i) % 2 === 0));

export function encodeProof({ format, lang, stamp }: ProofCode): boolean[] {
  const body = [VERSION, format === 'Letter' ? 1 : 0, lang === 'en' ? 1 : 0, stamp].flatMap((v, i) => toBits(v, WIDTHS[i]!));
  return mix([...body, ...toBits(crc16(body), 16)]);
}

export function decodeProof(printed: readonly boolean[]): ProofCode | null {
  if (printed.length !== BITS) return null;
  const bits = mix(printed);
  const body = bits.slice(0, -16);
  if (crc16(body) !== fromBits(bits.slice(-16))) return null;
  let at = 0;
  const [version, format, lang, stamp] = WIDTHS.map((n) => fromBits(body.slice(at, (at += n)))) as [number, number, number, number];
  return version === VERSION ? { format: format ? 'Letter' : 'A4', lang: lang ? 'en' : 'de', stamp } : null;
}

/** Mittig zwischen den unteren Eckmarken. */
export const codeOrigin = (w: number, h: number): Point => [(w - CODE.columns * CODE.module) / 2, h - 10];
