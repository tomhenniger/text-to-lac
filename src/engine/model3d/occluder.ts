import type { Job } from '../job.ts';

export type Interval = [from: number, to: number];

/**
 * Exakte Verdeckung im Bildraum: Jedes Dreieck deckt auf einer Strecke höchstens einen Abschnitt zu, nämlich dort,
 * wo die Strecke im Umriss des Dreiecks und hinter seiner Ebene liegt. Beides ist linear, also ein Schnitt von
 * Halbgeraden statt einer Abtastung. Ein Raster über das Bild hält die Zahl der Kandidaten klein.
 */
export class Occluder {
  readonly #p: Float64Array;
  readonly #tri: Uint32Array;
  readonly #eps: number;
  readonly #n: number;
  readonly #x0: number;
  readonly #y0: number;
  readonly #cell: number;
  readonly #start: Uint32Array;
  readonly #list: Uint32Array;
  readonly #stamp: Uint32Array;
  #turn = 0;

  private constructor(p: Float64Array, tri: Uint32Array, eps: number, grid: { n: number; x0: number; y0: number; cell: number }, start: Uint32Array, list: Uint32Array) {
    this.#p = p;
    this.#tri = tri;
    this.#eps = eps;
    this.#n = grid.n;
    this.#x0 = grid.x0;
    this.#y0 = grid.y0;
    this.#cell = grid.cell;
    this.#start = start;
    this.#list = list;
    this.#stamp = new Uint32Array(tri.length / 3);
  }

  /** `p` sind projizierte Ecken (x, y, Tiefe zum Betrachter), `eps` die Toleranz der Tiefe in denselben Einheiten. */
  static *build(p: Float64Array, tri: Uint32Array, eps: number): Job<Occluder> {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i]! < minX) minX = p[i]!;
      if (p[i]! > maxX) maxX = p[i]!;
      if (p[i + 1]! < minY) minY = p[i + 1]!;
      if (p[i + 1]! > maxY) maxY = p[i + 1]!;
    }
    const n = Math.max(8, Math.min(512, Math.ceil(Math.sqrt(tri.length / 3))));
    const cell = (Math.max(maxX - minX, maxY - minY) || 1) / (n - 1);
    const x0 = minX - cell / 2;
    const y0 = minY - cell / 2;
    const start = new Uint32Array(n * n + 1);
    let list = new Uint32Array(0);
    for (let pass = 0; pass < 2; pass++) {
      for (let t = 0; t < tri.length; t += 3) {
        if ((t & 0xffff) === 0) yield (pass + t / tri.length) / 2;
        const a = tri[t]! * 3;
        const b = tri[t + 1]! * 3;
        const c = tri[t + 2]! * 3;
        const area = (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
        if (Math.abs(area) <= eps * eps) continue;
        const cx0 = Math.floor((Math.min(p[a]!, p[b]!, p[c]!) - x0) / cell - 1e-6);
        const cx1 = Math.floor((Math.max(p[a]!, p[b]!, p[c]!) - x0) / cell + 1e-6);
        const cy0 = Math.floor((Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!) - y0) / cell - 1e-6);
        const cy1 = Math.floor((Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!) - y0) / cell + 1e-6);
        for (let y = cy0; y <= cy1; y++)
          for (let x = cx0; x <= cx1; x++) {
            const at = y * n + x;
            if (pass) list[--start[at]!] = t / 3;
            else start[at]!++;
          }
      }
      if (!pass) {
        let sum = 0;
        for (let i = 0; i < start.length; i++) start[i] = sum += start[i]!;
        list = new Uint32Array(sum);
      }
    }
    return new Occluder(p, tri, eps, { n, x0, y0, cell }, start, list);
  }

  #nextTurn(): number {
    if (++this.#turn === 0xffffffff) {
      this.#stamp.fill(0);
      this.#turn = 1;
    }
    return this.#turn;
  }

  /**
   * Verdeckte Abschnitte der Strecke a–b als Anteile 0..1, sortiert und verschmolzen. Dreiecke, zu denen die Strecke
   * gehört, müssen ausgenommen werden: über beide Eckennummern (`va`, `vb`) oder die Nummer des Dreiecks (`own`).
   */
  hidden(ax: number, ay: number, ad: number, bx: number, by: number, bd: number, va = -1, vb = -1, own = -1): Interval[] {
    const out: Interval[] = [];
    const turn = this.#nextTurn();
    const n = this.#n;
    const gx = (ax - this.#x0) / this.#cell;
    const gy = (ay - this.#y0) / this.#cell;
    const hx = (bx - this.#x0) / this.#cell;
    const hy = (by - this.#y0) / this.#cell;
    // Zeilenweise durch die berührten Zellen, mit einer Spur Überstand an den Zellgrenzen.
    const y0 = Math.max(0, Math.floor(Math.min(gy, hy) - 1e-6));
    const y1 = Math.min(n - 1, Math.floor(Math.max(gy, hy) + 1e-6));
    for (let y = y0; y <= y1; y++) {
      let xa = gx;
      let xb = hx;
      if (y1 > y0) {
        const at = (yy: number): number => gx + (hx - gx) * Math.max(0, Math.min(1, (yy - gy) / (hy - gy)));
        xa = at(y);
        xb = at(y + 1);
      }
      const x0 = Math.max(0, Math.floor(Math.min(xa, xb) - 1e-6));
      const x1 = Math.min(n - 1, Math.floor(Math.max(xa, xb) + 1e-6));
      for (let x = x0; x <= x1; x++) {
        const cell = y * n + x;
        for (let k = this.#start[cell]!; k < this.#start[cell + 1]!; k++) {
          const t = this.#list[k]!;
          if (this.#stamp[t] === turn) continue;
          this.#stamp[t] = turn;
          if (t !== own) this.#cover(t, ax, ay, ad, bx, by, bd, va, vb, out);
        }
      }
    }
    return out.length > 1 ? merge(out) : out;
  }

  #cover(t: number, ax: number, ay: number, ad: number, bx: number, by: number, bd: number, va: number, vb: number, out: Interval[]): void {
    const p = this.#p;
    const i0 = this.#tri[t * 3]!;
    const i1 = this.#tri[t * 3 + 1]!;
    const i2 = this.#tri[t * 3 + 2]!;
    if (va >= 0 && (i0 === va || i1 === va || i2 === va) && (i0 === vb || i1 === vb || i2 === vb)) return;
    const d0 = p[i0 * 3 + 2]!;
    const d1 = p[i1 * 3 + 2]!;
    const d2 = p[i2 * 3 + 2]!;
    const eps = this.#eps;
    if (Math.max(d0, d1, d2) <= Math.min(ad, bd) + eps) return;
    const x0 = p[i0 * 3]!;
    const y0 = p[i0 * 3 + 1]!;
    const x1 = p[i1 * 3]!;
    const y1 = p[i1 * 3 + 1]!;
    const x2 = p[i2 * 3]!;
    const y2 = p[i2 * 3 + 1]!;
    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    // Baryzentrische Anteile an beiden Enden; sie ändern sich entlang der Strecke linear.
    const a1 = ((ax - x0) * (y2 - y0) - (ay - y0) * (x2 - x0)) / area;
    const a2 = ((x1 - x0) * (ay - y0) - (y1 - y0) * (ax - x0)) / area;
    const b1 = ((bx - x0) * (y2 - y0) - (by - y0) * (x2 - x0)) / area;
    const b2 = ((x1 - x0) * (by - y0) - (y1 - y0) * (bx - x0)) / area;
    let lo = 0;
    let hi = 1;
    const SLACK = 1e-7;
    for (let k = 0; k < 4; k++) {
      let f: number;
      let g: number;
      if (k === 0) {
        f = 1 - a1 - a2 + SLACK;
        g = 1 - b1 - b2 + SLACK;
      } else if (k === 1) {
        f = a1 + SLACK;
        g = b1 + SLACK;
      } else if (k === 2) {
        f = a2 + SLACK;
        g = b2 + SLACK;
      } else {
        f = d0 + a1 * (d1 - d0) + a2 * (d2 - d0) - ad - eps;
        g = d0 + b1 * (d1 - d0) + b2 * (d2 - d0) - bd - eps;
      }
      if (f < 0 && g < 0) return;
      if (f < 0) lo = Math.max(lo, f / (f - g));
      else if (g < 0) hi = Math.min(hi, f / (f - g));
      if (hi <= lo) return;
    }
    out.push([lo, hi]);
  }

  /** Tiefe der vordersten Fläche über einem Bildpunkt, -Infinity ohne Fläche. */
  frontAt(x: number, y: number): number {
    const cx = Math.floor((x - this.#x0) / this.#cell);
    const cy = Math.floor((y - this.#y0) / this.#cell);
    let best = -Infinity;
    if (cx < 0 || cy < 0 || cx >= this.#n || cy >= this.#n) return best;
    const cell = cy * this.#n + cx;
    for (let k = this.#start[cell]!; k < this.#start[cell + 1]!; k++) {
      const d = this.#depthOn(this.#list[k]!, x, y);
      if (d > best) best = d;
    }
    return best;
  }

  /** Liegt etwas mehr als `gap` vor dem Punkt? Für Schatten: bricht beim ersten Treffer ab. */
  blocked(x: number, y: number, d: number, gap: number): boolean {
    const cx = Math.floor((x - this.#x0) / this.#cell);
    const cy = Math.floor((y - this.#y0) / this.#cell);
    if (cx < 0 || cy < 0 || cx >= this.#n || cy >= this.#n) return false;
    const cell = cy * this.#n + cx;
    for (let k = this.#start[cell]!; k < this.#start[cell + 1]!; k++) if (this.#depthOn(this.#list[k]!, x, y) > d + gap) return true;
    return false;
  }

  #depthOn(t: number, x: number, y: number): number {
    const p = this.#p;
    const i0 = this.#tri[t * 3]! * 3;
    const i1 = this.#tri[t * 3 + 1]! * 3;
    const i2 = this.#tri[t * 3 + 2]! * 3;
    const x0 = p[i0]!;
    const y0 = p[i0 + 1]!;
    const ux = p[i1]! - x0;
    const uy = p[i1 + 1]! - y0;
    const vx = p[i2]! - x0;
    const vy = p[i2 + 1]! - y0;
    const area = ux * vy - uy * vx;
    const a = ((x - x0) * vy - (y - y0) * vx) / area;
    const b = (ux * (y - y0) - uy * (x - x0)) / area;
    if (a < 0 || b < 0 || a + b > 1) return -Infinity;
    return p[i0 + 2]! + a * (p[i1 + 2]! - p[i0 + 2]!) + b * (p[i2 + 2]! - p[i0 + 2]!);
  }
}

export function merge(list: Interval[]): Interval[] {
  list.sort((a, b) => a[0] - b[0]);
  const out: Interval[] = [list[0]!];
  for (const [from, to] of list) {
    const last = out[out.length - 1]!;
    if (from <= last[1] + 1e-9) {
      if (to > last[1]) last[1] = to;
    } else out.push([from, to]);
  }
  return out;
}

/** Die sichtbaren Abschnitte zwischen den verdeckten. */
export function visibleParts(hidden: readonly Interval[]): Interval[] {
  const out: Interval[] = [];
  let at = 0;
  for (const [from, to] of hidden) {
    if (from > at) out.push([at, from]);
    at = to;
  }
  if (at < 1) out.push([at, 1]);
  return out;
}
