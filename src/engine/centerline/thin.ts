import { type Mask, neighbours } from './mask.ts';

const bit = (code: number, k: number): number => (code >> (k & 7)) & 1;

/** Zhang-Suen, beide Teilschritte als Tabelle über die acht Nachbarn. */
const ZHANG_SUEN = [0, 1].map((step) =>
  Uint8Array.from({ length: 256 }, (_, c) => {
    let count = 0;
    let rises = 0;
    for (let k = 0; k < 8; k++) {
      count += bit(c, k);
      if (!bit(c, k) && bit(c, k + 1)) rises++;
    }
    if (count < 2 || count > 6 || rises !== 1) return 0;
    const [n, e, s, w] = [bit(c, 0), bit(c, 2), bit(c, 4), bit(c, 6)];
    return (step === 0 ? n * e * s || e * s * w : n * e * w || n * s * w) ? 0 : 1;
  }),
);

/** Überflüssige Eckpixel: Nachbarn bleiben ohne den Pixel verbunden, und er ist kein Linienende. */
const REDUNDANT = Uint8Array.from({ length: 256 }, (_, c) => {
  let count = 0;
  for (let k = 0; k < 8; k++) count += bit(c, k);
  if (count < 2 || (bit(c, 0) && bit(c, 2) && bit(c, 4) && bit(c, 6))) return 0;
  const seen = new Set<number>();
  let parts = 0;
  for (let k = 0; k < 8; k++) {
    if (!bit(c, k) || seen.has(k)) continue;
    parts++;
    const stack = [k];
    seen.add(k);
    while (stack.length) {
      const a = stack.pop()!;
      // Auf dem Ring berühren sich Nachbarfelder; gerade Felder (N, O, S, W) auch über die Ecke hinweg.
      for (const b of a % 2 === 0 ? [a + 1, a + 7, a + 2, a + 6] : [a + 1, a + 7]) {
        const n = b & 7;
        if (bit(c, n) && !seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
  }
  return parts === 1 ? 1 : 0;
});

const code = (d: Uint8Array, i: number, N: readonly number[]): number => {
  let c = 0;
  for (let k = 0; k < 8; k++) if (d[i + N[k]!]) c |= 1 << k;
  return c;
};

/** Verdünnt auf ein Pixel breite, achtfach verbundene Linien. Verändert `m`. */
export function thin(m: Mask): void {
  const { data } = m;
  const N = neighbours(m.w);
  const stamp = new Int32Array(data.length);
  let active: number[] = [];
  for (let i = 0; i < data.length; i++) if (data[i] && code(data, i, N) !== 255) active.push(i);
  let idle = 0;
  for (let round = 1; idle < 2; round++) {
    const table = ZHANG_SUEN[(round - 1) % 2]!;
    const kill = active.filter((i) => table[code(data, i, N)]);
    idle = kill.length ? 0 : idle + 1;
    for (const i of kill) data[i] = 0;
    const next: number[] = [];
    const add = (i: number): void => {
      if (data[i] && stamp[i] !== round) {
        stamp[i] = round;
        next.push(i);
      }
    };
    active.forEach(add);
    for (const i of kill) for (const n of N) add(i + n);
    active = next;
  }
  for (const i of active.sort((a, b) => a - b)) if (REDUNDANT[code(data, i, N)]) data[i] = 0;
}
