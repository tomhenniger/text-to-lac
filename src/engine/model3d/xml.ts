import { EngineError } from '../errors.ts';
import type { Job } from '../job.ts';
import { isSpace, parseNumber } from './bytes.ts';

const broken = (): EngineError => new EngineError('xml-broken', { de: 'Das Modell in der 3MF-Datei ist beschädigt.', en: 'The model inside the 3MF file is damaged.' });

const MAX_ATTRIBUTES = 64;
const MAX_DEPTH = 64;
const LT = 60;
const GT = 62;
const EQ = 61;
const QUOTE = 34;
const APOS = 39;

export interface Element {
  /** Name ohne Namensraum-Präfix. */
  name: string;
  num(attribute: string): number;
  text(attribute: string): string | null;
}

/**
 * Lesender XML-Durchlauf über die Bytes, ohne Baum, ohne DOM. DTDs werden abgelehnt und Entitäten nie ersetzt,
 * damit scheiden XXE und „Billion Laughs“ aus. `open` und `close` sehen jedes Element.
 */
export function* scanXml(b: Uint8Array, open: (e: Element) => void, close: (name: string) => void): Job<void> {
  const n = b.length;
  // UTF-16 beginnt mit FF FE oder FE FF; 3MF schreibt UTF-8 vor, alles andere wäre nicht geprüft.
  if (b[0] === 0xff || b[0] === 0xfe) throw broken();
  const at = new Int32Array(MAX_ATTRIBUTES * 4);
  let count = 0;
  const words = new Map<number, string>();
  const dec = new TextDecoder();
  const local = (from: number, to: number): string => {
    let start = from;
    for (let k = from; k < to; k++) if (b[k] === 58) start = k + 1;
    const len = to - start;
    // Elementnamen wiederholen sich millionenfach; ein kleiner Speicher spart das Dekodieren.
    if (len > 0 && len <= 8) {
      let key = len;
      for (let k = start; k < to; k++) key = key * 64 + (b[k]! & 63);
      const known = words.get(key);
      if (known !== undefined && known.length === len && known.charCodeAt(0) === b[start]) return known;
      const w = dec.decode(b.subarray(start, to));
      words.set(key, w);
      return w;
    }
    return dec.decode(b.subarray(start, Math.min(to, start + 200)));
  };
  const find = (name: string): number => {
    for (let k = 0; k < count; k++) {
      const from = at[k * 4]!;
      if (at[k * 4 + 1]! - from !== name.length) continue;
      let same = true;
      for (let c = 0; c < name.length && same; c++) same = b[from + c] === name.charCodeAt(c);
      if (same) return k;
    }
    return -1;
  };
  const element: Element = {
    name: '',
    num: (a) => {
      const k = find(a);
      return k < 0 ? NaN : parseNumber(b, at[k * 4 + 2]!, at[k * 4 + 3]!);
    },
    text: (a) => {
      const k = find(a);
      return k < 0 ? null : dec.decode(b.subarray(at[k * 4 + 2]!, Math.min(at[k * 4 + 3]!, at[k * 4 + 2]! + 2000)));
    },
  };
  const skipTo = (from: number, end: string): number => {
    outer: for (let k = from; k <= n - end.length; k++) {
      for (let c = 0; c < end.length; c++) if (b[k + c] !== end.charCodeAt(c)) continue outer;
      return k + end.length;
    }
    throw broken();
  };
  let depth = 0;
  let checked = 0;
  let i = 0;
  while (i < n) {
    if (i - checked > 1 << 19) {
      checked = i;
      yield i / n;
    }
    i = b.indexOf(LT, i);
    if (i < 0) break;
    const c = b[i + 1];
    if (c === 63) {
      i = skipTo(i + 2, '?>');
      continue;
    }
    if (c === 33) {
      if (b[i + 2] === 45 && b[i + 3] === 45) i = skipTo(i + 4, '-->');
      else if (b[i + 2] === 91) i = skipTo(i + 3, ']]>');
      else throw broken();
      continue;
    }
    if (c === 47) {
      const from = i + 2;
      i = b.indexOf(GT, from);
      if (i < 0) throw broken();
      let to = i;
      while (to > from && isSpace(b[to - 1]!)) to--;
      if (--depth < 0) throw broken();
      close(local(from, to));
      i++;
      continue;
    }
    let k = i + 1;
    while (k < n && !isSpace(b[k]!) && b[k] !== GT && b[k] !== 47) k++;
    element.name = local(i + 1, k);
    count = 0;
    let self = false;
    for (;;) {
      while (k < n && isSpace(b[k]!)) k++;
      if (k >= n) throw broken();
      if (b[k] === GT) break;
      if (b[k] === 47) {
        self = true;
        k++;
        continue;
      }
      const nameFrom = k;
      while (k < n && b[k] !== EQ && !isSpace(b[k]!) && b[k] !== GT) k++;
      const nameTo = k;
      while (k < n && isSpace(b[k]!)) k++;
      if (b[k] !== EQ) throw broken();
      k++;
      while (k < n && isSpace(b[k]!)) k++;
      const q = b[k];
      if (q !== QUOTE && q !== APOS) throw broken();
      const from = k + 1;
      k = b.indexOf(q, from);
      if (k < 0) throw broken();
      if (count < MAX_ATTRIBUTES) at.set([nameFrom, nameTo, from, k], 4 * count++);
      k++;
    }
    open(element);
    if (self) close(element.name);
    else if (++depth > MAX_DEPTH) throw broken();
    i = k + 1;
  }
  if (depth) throw broken();
}
