/** Binärbild: 1 = Tinte. Der äußerste Rand muss 0 sein, damit Nachbarzugriffe ohne Prüfung auskommen. */
export interface Mask {
  data: Uint8Array;
  w: number;
  h: number;
}

export function clearBorder(m: Mask): void {
  const { data, w, h } = m;
  data.fill(0, 0, w);
  data.fill(0, (h - 1) * w);
  for (let y = 0; y < h; y++) data[y * w] = data[y * w + w - 1] = 0;
}

/** Nachbarn im Uhrzeigersinn ab Norden. */
export const neighbours = (w: number): readonly number[] => [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];

export interface Component {
  pixels: Int32Array;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Zusammenhängende Gebiete mit dem Wert `value`. */
export function components(m: Mask, value: 0 | 1 = 1, connectivity: 4 | 8 = 8): Component[] {
  const { data, w, h } = m;
  const seen = new Uint8Array(data.length);
  const out: Component[] = [];
  const stack: number[] = [];
  const step = connectivity === 8 ? 1 : 2;
  const N = neighbours(w);
  for (let i = 0; i < data.length; i++) {
    if (seen[i] || data[i] !== value) continue;
    const px: number[] = [];
    const c = { minX: w, minY: h, maxX: -1, maxY: -1 };
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      px.push(j);
      const x = j % w;
      const y = (j - x) / w;
      if (x < c.minX) c.minX = x;
      if (x > c.maxX) c.maxX = x;
      if (y < c.minY) c.minY = y;
      if (y > c.maxY) c.maxY = y;
      for (let k = 0; k < 8; k += step) {
        const n = j + N[k]!;
        if (n < 0 || n >= data.length || seen[n] || data[n] !== value) continue;
        const nx = n % w;
        if (nx - x > 1 || x - nx > 1) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
    out.push({ pixels: Int32Array.from(px), ...c });
  }
  return out;
}

/** Schließt Löcher bis `maxArea` Pixel; Rauschen im Strich würde sonst zu Schleifen. */
export function fillHoles(m: Mask, maxArea: number): void {
  for (const c of components(m, 0, 4)) {
    if (c.pixels.length > maxArea || c.minX === 0 || c.minY === 0 || c.maxX === m.w - 1 || c.maxY === m.h - 1) continue;
    for (const p of c.pixels) m.data[p] = 1;
  }
}

/** Abstand jedes Tintenpixels zum nächsten Papierpixel (exakt, nach Felzenszwalb und Huttenlocher). */
export function distanceTransform(m: Mask): Float32Array {
  const { data, w, h } = m;
  const INF = 1e12;
  const g = new Float64Array(data.length);
  for (let i = 0; i < g.length; i++) g[i] = data[i] ? INF : 0;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const pass = (start: number, stride: number, len: number): void => {
    for (let q = 0; q < len; q++) f[q] = g[start + q * stride]!;
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s: number;
      for (;;) {
        const p = v[k]!;
        s = (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
        if (s > z[k]! || k === 0) break;
        k--;
      }
      if (s <= z[k]!) s = z[k]!;
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1]! < q) k++;
      const p = v[k]!;
      g[start + q * stride] = (q - p) * (q - p) + f[p]!;
    }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
  return Float32Array.from(g, Math.sqrt);
}
