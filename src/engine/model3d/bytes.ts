/** Zahlen und Wörter direkt aus den Bytes einer Textdatei lesen: Modelle haben Millionen davon. */
const POW10 = Float64Array.from({ length: 309 }, (_, i) => Number(`1e${i}`));

const scale = (m: number, e: number): number => (e < 0 ? (e < -308 ? 0 : m / POW10[-e]!) : e > 308 ? (m ? Infinity : 0) : m * POW10[e]!);

export const isSpace = (c: number): boolean => c === 32 || (c >= 9 && c <= 13);

/** Dezimalzahl in [from, to); alles, was keine vollständige Zahl ist, wird NaN. */
export function parseNumber(b: Uint8Array, from: number, to: number): number {
  let i = from;
  while (i < to && isSpace(b[i]!)) i++;
  let end = to;
  while (end > i && isSpace(b[end - 1]!)) end--;
  let sign = 1;
  if (b[i] === 45) {
    sign = -1;
    i++;
  } else if (b[i] === 43) i++;
  let m = 0;
  let exp = 0;
  let digits = 0;
  for (; i < end; i++) {
    const d = b[i]! - 48;
    if (d < 0 || d > 9) break;
    digits++;
    if (m < 1e16) m = m * 10 + d;
    else exp++;
  }
  if (b[i] === 46 && i < end) {
    for (i++; i < end; i++) {
      const d = b[i]! - 48;
      if (d < 0 || d > 9) break;
      digits++;
      if (m < 1e16) {
        m = m * 10 + d;
        exp--;
      }
    }
  }
  if (!digits) return NaN;
  if (i < end && (b[i] === 101 || b[i] === 69)) {
    i++;
    let es = 1;
    if (b[i] === 45) {
      es = -1;
      i++;
    } else if (b[i] === 43) i++;
    let e = 0;
    let any = false;
    for (; i < end; i++) {
      const d = b[i]! - 48;
      if (d < 0 || d > 9) break;
      any = true;
      e = Math.min(9999, e * 10 + d);
    }
    if (!any) return NaN;
    exp += es * e;
  }
  return i === end ? sign * scale(m, exp) : NaN;
}

/** Wachsendes Zahlenfeld mit Obergrenze. */
export class Grow<T extends Float64Array | Uint32Array> {
  data: T;
  length = 0;
  readonly #make: (n: number) => T;
  constructor(make: (n: number) => T) {
    this.#make = make;
    this.data = make(4096);
  }
  push(v: number): void {
    if (this.length === this.data.length) {
      const bigger = this.#make(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    this.data[this.length++] = v;
  }
  done(): T {
    return this.data.slice(0, this.length) as T;
  }
}
export const floats = (): Grow<Float64Array> => new Grow((n) => new Float64Array(n));
export const ints = (): Grow<Uint32Array> => new Grow((n) => new Uint32Array(n));
