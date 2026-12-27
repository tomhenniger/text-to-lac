// 3D als Striche: Strahlen gegen ein Distanzfeld geben Tiefe, Fläche und Schatten je Bildpunkt.
// Daraus: sichtbare Kanten (Sprünge in Tiefe oder Richtung), Schraffur als Höhenlinien, nach Ton beschnitten.
// `node drei.mjs` rechnet neu und schreibt drei.json (Einheit: mm auf dem Blatt).
import fs from 'node:fs';
const { sqrt, sin, cos, min, max, abs, hypot, floor, PI } = Math;
const v = { a: (p, q) => [p[0] + q[0], p[1] + q[1], p[2] + q[2]], m: (p, s) => [p[0] * s, p[1] * s, p[2] * s], d: (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], n: p => { const l = hypot(...p); return [p[0] / l, p[1] / l, p[2] / l]; } };
export function strahlen({ sdf, az, el, mitte = [0, 0, 0], einheit, W, H, licht = [-.5, .8, .45], boden = null, schritt = .8, weit = 400 }) {
  const a = az * PI / 180, e = el * PI / 180, blick = [-sin(a) * cos(e), -sin(e), -cos(a) * cos(e)], re = [cos(a), 0, -sin(a)], ob = [-sin(a) * sin(e), cos(e), -cos(a) * sin(e)], L = v.n(licht), N = W * H;
  const T = new Float32Array(N).fill(1e9), nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N), ton = new Float32Array(N), art = new Uint8Array(N), px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N), eps = einheit * .02;
  const lauf = (o, d, tmax) => { let t = 0; for (let i = 0; i < 220 && t < tmax; i++) { const s = sdf(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (s < eps) return t; t += s * schritt; } return -1; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = (i - W / 2 + .5) * einheit, w = (H / 2 - j - .5) * einheit, k = j * W + i, D = weit / 2;
    const o = [mitte[0] + re[0] * u + ob[0] * w - blick[0] * D, mitte[1] + ob[1] * w - blick[1] * D, mitte[2] + re[2] * u + ob[2] * w - blick[2] * D];
    let t = lauf(o, blick, weit), p, n;
    if (t >= 0) { p = v.a(o, v.m(blick, t)); const h = einheit * .15; n = v.n([sdf(p[0] + h, p[1], p[2]) - sdf(p[0] - h, p[1], p[2]), sdf(p[0], p[1] + h, p[2]) - sdf(p[0], p[1] - h, p[2]), sdf(p[0], p[1], p[2] + h) - sdf(p[0], p[1], p[2] - h)]); art[k] = 1; }
    else if (boden !== null && blick[1] < 0) { t = (boden - o[1]) / blick[1]; p = v.a(o, v.m(blick, t)); n = [0, 1, 0]; art[k] = 2; } else continue;
    T[k] = t; nx[k] = n[0]; ny[k] = n[1]; nz[k] = n[2]; px[k] = p[0]; py[k] = p[1]; pz[k] = p[2];
    const s = lauf(v.a(p, v.m(n, einheit * .9)), L, weit * .6) >= 0; const hell = max(0, v.d(n, L));
    ton[k] = art[k] === 2 ? (s ? .8 : 0) : s ? .86 - .12 * max(0, n[1]) : 1 - (.12 + .88 * hell) ;
  }
  return { W, H, T, nx, ny, nz, ton, art, px, py, pz, einheit, W, blick, re, ob, mitte };
}
const zeichenkette = segs => { // Strecken [schlüsselA, schlüsselB] mit Punkten zu langen Linien verbinden
  const an = new Map(), P = new Map(); segs.forEach(([a, b, pa, pb], i) => { P.set(a, pa); P.set(b, pb); for (const [x, y] of [[a, b], [b, a]]) { if (!an.has(x)) an.set(x, []); an.get(x).push([y, i]); } });
  const weg = new Uint8Array(segs.length), out = [], geh = st => { const l = [P.get(st)]; let c = st; for (;;) { const n = (an.get(c) || []).find(([, i]) => !weg[i]); if (!n) break; weg[n[1]] = 1; c = n[0]; l.push(P.get(c)); if (an.get(c).length !== 2) break; } return l; };
  for (const [k, l] of an) if (l.length !== 2) while (l.some(([, i]) => !weg[i])) out.push(geh(k)); for (const [k, l] of an) while (l.some(([, i]) => !weg[i])) out.push(geh(k)); return out;
};
export const weich = (l, r) => { const zu = l.length > 6 && l[0][0] === l.at(-1)[0] && l[0][1] === l.at(-1)[1]; for (let k = 0; k < r; k++) { const n = l.length; l = l.map((p, i) => { const a = i ? l[i - 1] : zu ? l[n - 2] : null, b = i < n - 1 ? l[i + 1] : zu ? l[1] : null; return a && b ? [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] : p; }); } return l; };
export const duenn = (l, tol) => { if (l.length < 3) return l; const h = new Uint8Array(l.length); h[0] = h[l.length - 1] = 1; const S = [[0, l.length - 1]]; if (hypot(l[0][0] - l.at(-1)[0], l[0][1] - l.at(-1)[1]) < tol) { const m = l.length >> 1; h[m] = 1; S.splice(0, 1, [0, m], [m, l.length - 1]); } while (S.length) { const [a, b] = S.pop(), A = l[a], B = l[b], L = hypot(B[0] - A[0], B[1] - A[1]); let m = tol, x = -1; for (let i = a + 1; i < b; i++) { const d = L < 1e-6 ? hypot(l[i][0] - A[0], l[i][1] - A[1]) : abs((B[0] - A[0]) * (A[1] - l[i][1]) - (A[0] - l[i][0]) * (B[1] - A[1])) / L; if (d > m) { m = d; x = i; } } if (x > 0) { h[x] = 1; S.push([a, x], [x, b]); } } return l.filter((_, i) => h[i]); };
export function kanten(R, { tiefe = 3, winkel = .82, glatt = 4, tol = .55, kurz = 7 } = {}) {
  const { W, H, T, nx, ny, nz, art, einheit, blick } = R, segs = [], naht = (a, b) => {
    const A = art[a] === 1, B = art[b] === 1; if (!A && !B) return false; if (A !== B) return true;
    const flach = 1 / max(.12, min(abs(nx[a] * blick[0] + ny[a] * blick[1] + nz[a] * blick[2]), abs(nx[b] * blick[0] + ny[b] * blick[1] + nz[b] * blick[2])));
    return abs(T[a] - T[b]) > tiefe * einheit * flach || nx[a] * nx[b] + ny[a] * ny[b] + nz[a] * nz[b] < winkel; };
  const K = (x, y) => y * (W + 1) + x;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (i + 1 < W && naht(k, k + 1)) segs.push([K(i + 1, j), K(i + 1, j + 1), [i + 1, j], [i + 1, j + 1]]); if (j + 1 < H && naht(k, k + W)) segs.push([K(i, j + 1), K(i + 1, j + 1), [i, j + 1], [i + 1, j + 1]]); }
  return zeichenkette(segs).filter(l => l.length > kurz).map(l => duenn(weich(l, glatt), tol));
}
/** Höhenlinien eines Feldes f(k) im Bild; zeig(k, stufe) entscheidet je Punkt, ob gezeichnet wird. */
export function schraffur(R, f, zeig, { raster = 2, glatt = 1, tol = .25, kurz = 6 } = {}) {
  const { W, H, T, art, einheit } = R, je = new Map();
  for (let j = 0; j + raster < H; j += raster) for (let i = 0; i + raster < W; i += raster) {
    const c = [j * W + i, j * W + i + raster, (j + raster) * W + i + raster, (j + raster) * W + i], q = c.map(f); if (q.some(Number.isNaN)) continue;
    if (c.some(k => art[k] !== art[c[0]]) || max(...c.map(k => T[k])) - min(...c.map(k => T[k])) > einheit * raster * 9) continue;
    const lo = Math.ceil(min(...q)), hi = floor(max(...q)); if (hi - lo > 8) continue;
    for (let n = lo; n <= hi; n++) { const P = []; for (let e = 0; e < 4; e++) { const a = q[e] - n, b = q[(e + 1) % 4] - n; if ((a > 0) === (b > 0)) continue; const t = a / (a - b), [x0, y0] = [[i, j], [i + raster, j], [i + raster, j + raster], [i, j + raster]][e], [x1, y1] = [[i + raster, j], [i + raster, j + raster], [i, j + raster], [i, j]][e]; const key = e === 0 ? `h${i},${j}` : e === 2 ? `h${i},${j + raster}` : e === 3 ? `v${i},${j}` : `v${i + raster},${j}`; P.push([key, [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]]); }
      if (!je.has(n)) je.set(n, []); for (let m = 0; m + 1 < P.length; m += 2) je.get(n).push([P[m][0], P[m + 1][0], P[m][1], P[m + 1][1]]); }
  }
  const out = [];
  for (const [n, segs] of je) for (const l0 of zeichenkette(segs)) { let akt = []; const ab = () => { if (akt.length > 2) { let s = 0; for (let i = 1; i < akt.length; i++) s += hypot(akt[i][0] - akt[i - 1][0], akt[i][1] - akt[i - 1][1]); if (s > kurz) out.push(duenn(akt, tol)); } akt = []; };
    for (const p of weich(l0, glatt)) { const k = min(H - 1, Math.round(p[1])) * W + min(W - 1, Math.round(p[0])); if (zeig(k, n, p)) akt.push(p); else ab(); } ab(); }
  return out;
}
// ---- Formen
const kugel = (x, y, z, r) => hypot(x, y, z) - r, kapsel = (x, y, z, a, b, ra, rb) => { const p = [x - a[0], y - a[1], z - a[2]], q = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = max(0, min(1, v.d(p, q) / v.d(q, q))); return hypot(p[0] - q[0] * t, p[1] - q[1] * t, p[2] - q[2] * t) - (ra + (rb - ra) * t); };
const sm = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
const bez = (P, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, s = 1 - t; return P[0].map((_, c) => s * s * s * P[0][c] + 3 * s * s * t * P[1][c] + 3 * s * t * t * P[2][c] + t * t * t * P[3][c]); });
const tuelle = bez([[21, -7, 0], [40, -7, 0], [33, 15, 0], [48, 21, 0]], 12), henkel = bez([[-20, 13, 0], [-46, 23, 0], [-46, -16, 0], [-23, -14, 0]], 14);
export const kanne = (x, y, z) => {
  const r = hypot(x, z); let k = (hypot(r / 30, y / 23) - 1) * 21; k = max(k, -y - 19);
  const fuss = hypot(max(0, r - 17), max(0, abs(y + 19.5) - 1)) - 1.2; k = sm(k, fuss, 2);
  let t = 1e9; for (let i = 0; i < 12; i++) t = min(t, kapsel(x, y, z, tuelle[i], tuelle[i + 1], 8.4 - i * .44, 8.4 - (i + 1) * .44)); t = max(t, y - 20.5); const hohl = kapsel(x, y, z, [42, 15, 0], [50, 27, 0], 1.9, 2.4); t = max(t, -hohl); k = sm(k, t, 6);
  let h = 1e9; for (let i = 0; i < 14; i++) h = min(h, kapsel(x, y, z, henkel[i], henkel[i + 1], 2.7, 2.7)); k = sm(k, h, 3);
  const rand = hypot(r - 15.5, y - 20) - 1.25, deckel = max((hypot(r / 15, (y - 19.5) / 6.5) - 1) * 6, 19.5 - y), knauf = sm(kugel(x, y - 30, z, 3.3), hypot(max(0, r - 1.2), max(0, abs(y - 27) - 1)) - .6, 1.6);
  return min(k, rand, deckel, knauf);
};
const box = (x, y, z, a, b, c) => { const p = [abs(x) - a, abs(y) - b, abs(z) - c]; return hypot(max(p[0], 0), max(p[1], 0), max(p[2], 0)) + min(max(...p), 0); };
/** Haltewinkel 80 x 50 x 60, Plattenstärke 8: x Breite, y Höhe, z Tiefe (vorn = +z) */
export const winkel = (x, y, z) => {
  let d = min(box(x, y - 4, z, 40, 4, 25), box(x, y - 30, z + 21, 40, 30, 4));
  d = min(d, max(hypot(x, y - 34) - 17, abs(z + 13.5) - 4.5)); // Auge
  d = min(d, max(box(x, y - 14, z + 2, 4, 8, 16), ((y - 8) + (z + 13) * .62 - 14) * .85));
  d = max(d, -(hypot(x, y - 34) - 11)); for (const s of [-1, 1]) d = max(d, -(hypot(x - s * 27, z - 10) - 4.5)); return d;
};
// Kanten des Haltewinkels im Raum: Strecken und Kreise, dazu Umrisslinien der Zylinder je nach Blick
const strecke = (p, q) => Array.from({ length: 161 }, (_, i) => p.map((c, k) => c + (q[k] - c) * i / 160)), kreis = (f, n = 180) => Array.from({ length: n + 1 }, (_, i) => f(i / n * 2 * PI));
export function technisch(az, el, mitte) {
  const a = az * PI / 180, e = el * PI / 180, blick = [-sin(a) * cos(e), -sin(e), -cos(a) * cos(e)], re = [cos(a), 0, -sin(a)], ob = [-sin(a) * sin(e), cos(e), -cos(a) * sin(e)];
  const pr = [[25, 0], [25, 8], [-17, 8], [-17, 60], [-25, 60], [-25, 0]], K = [];
  pr.forEach(([z, y], i) => { const [z2, y2] = pr[(i + 1) % 6]; K.push(strecke([-40, y, z], [40, y, z])); for (const x of [-40, 40]) K.push(strecke([x, y, z], [x, y2, z2])); });
  for (const [r, zs] of [[17, [-9, -17]], [11, [-9, -25]]]) for (const z of zs) K.push(kreis(t => [r * cos(t), 34 + r * sin(t), z]));
  for (const x of [-27, 27]) for (const y of [8, 0]) K.push(kreis(t => [x + 4.5 * cos(t), y, 10 + 4.5 * sin(t)]));
  const yb = 34 - sqrt(17 * 17 - 16); for (const x of [-4, 4]) K.push(strecke([x, 19.52, -9], [x, 8, 9.58]), strecke([x, 8, -17], [x, 8, 9.58]), strecke([x, 8, -17], [x, yb, -17]), strecke([x, yb, -17], [x, yb, -9]), strecke([x, yb, -9], [x, 19.52, -9]));
  K.push(strecke([-4, 8, 9.58], [4, 8, 9.58]), strecke([-4, 19.52, -9], [4, 19.52, -9]));
  if (hypot(blick[0], blick[1]) > .01) { const t = Math.atan2(-blick[0], blick[1]); for (const w of [t, t + PI]) for (const [r, z1] of [[17, -17], [11, -25]]) K.push(strecke([r * cos(w), 34 + r * sin(w), -9], [r * cos(w), 34 + r * sin(w), z1])); }
  if (hypot(blick[0], blick[2]) > .01) { const t = Math.atan2(-blick[0], blick[2]); for (const w of [t, t + PI]) for (const x of [-27, 27]) K.push(strecke([x + 4.5 * cos(w), 8, 10 + 4.5 * sin(w)], [x + 4.5 * cos(w), 0, 10 + 4.5 * sin(w)])); }
  const auf = p => { const q = [p[0] - mitte[0], p[1] - mitte[1], p[2] - mitte[2]]; return [v.d(q, re), -v.d(q, ob)]; }, W = (...p) => winkel(...p);
  const art = p => { if (W(...p) < -.12) return 0; const o = v.a(p, v.m(blick, -.12)); for (let t = 0; t < 160;) { const s = W(o[0] - blick[0] * t, o[1] - blick[1] * t, o[2] - blick[2] * t); if (s < -.06) return 2; t += max(.25, s * .9); } return 1; };
  const sicht = [], hinten = [], belegt = new Set(), Z = p => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`, teile = K.map(k => { const t = k.map(p => [auf(p), art(p)]); if (k.length !== 181) return t;
    const sx = t.map(q => q[0][0]), sy = t.map(q => q[0][1]), wx = max(...sx) - min(...sx), wy = max(...sy) - min(...sy); if (min(wx, wy) > .01) return t; // Kreis von der Kante gesehen: eine Strecke
    const s = wx > wy ? sx : sy, i = s.indexOf(max(...s)), j = s.indexOf(min(...s)), [a, b] = [min(i, j), max(i, j)], A = t.slice(a, b + 1), B = [...t.slice(b), ...t.slice(1, a + 1)], n = l => l.filter(q => q[1] === 1).length; return n(A) >= n(B) ? A : B; });
  // gleiche Linie nur einmal zeichnen
  const einmal = (soll, ziel) => { for (const k of teile) { const neu = new Set(); let l = []; const ab = () => { if (l.length > 1) { let g = 0; for (let i = 1; i < l.length; i++) g += hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); if (g > 1.6) ziel.push(duenn(l, .04)); } l = []; }; k.forEach(([q, w], i) => { if (w === soll && !belegt.has(Z(q))) { if (!l.length && i && k[i - 1][1]) l.push(k[i - 1][0]); l.push(q); neu.add(Z(q)); } else { if (l.length && w) l.push(q); ab(); } }); ab(); neu.forEach(z => belegt.add(z)); } };
  einmal(1, sicht); einmal(2, hinten); return { sicht, hinten };
}
export const drei = fs.existsSync(new URL('drei.json', import.meta.url)) ? JSON.parse(fs.readFileSync(new URL('drei.json', import.meta.url), 'utf8')) : {};
if (process.argv[1]?.endsWith('drei.mjs')) {
  const nur = process.argv[2], aus = { ...(nur ? drei : {}) }, r2 = n => +n.toFixed(2), mm = (st, s, ox = 0, oy = 0) => st.map(l => l.map(p => [r2(p[0] * s + ox), r2(p[1] * s + oy)]));
  const feld = (R, winkel, abstand) => { const a = winkel * PI / 180; return k => { const x = k % R.W, y = floor(k / R.W); return (x * sin(a) + y * cos(a)) / abstand; }; };
  // Kanne: 0.1 mm je Bildpunkt auf dem Blatt
  if (nur !== 'teil') { const W = 1040, H = 720, einheit = .115, R = strahlen({ sdf: kanne, az: 24, el: 24, mitte: [2, 3, 0], einheit, W, H, boden: -21.6, licht: [-.62, .78, .5], schritt: .72 });
    const kan = kanten(R, { winkel: .72, tiefe: 5, glatt: 9, tol: .35, kurz: 24 }), n = (k, m) => .035 * sin(k * .013 + m * 2.4), O = k => R.art[k] === 1;
    const entlang = (dir, ab) => k => O(k) ? (R.px[k] * dir[0] + R.py[k] * dir[1] + R.pz[k] * dir[2]) / ab : NaN;
    const boden = schraffur(R, (f => k => R.art[k] === 2 ? f(k) : NaN)(feld(R, 0, 9)), k => R.ton[k] > .5, { kurz: 12 });
    aus.kanne = { w: 104, h: 72, kanten: mm(kan, .1), schatten: mm(boden, .1),
      flaeche: mm([...schraffur(R, entlang([.18, 1, .1], 1.15), (k, m) => R.ton[k] > .3 + n(k, m)), ...schraffur(R, entlang([.78, .2, -.6], 1.35), (k, m) => R.ton[k] > .6 + n(k, m)), ...schraffur(R, entlang([.62, .75, .4], 1.35), (k, m) => R.ton[k] > .8 + n(k, m))], .1),
      parallel: mm(schraffur(R, (f => k => O(k) ? f(k) : NaN)(feld(R, 45, 11)), (k, m) => R.ton[k] > .42 + n(k, m)), .1),
      kreuz: mm([[45, .36], [-45, .56], [0, .74], [90, .88]].flatMap(([w, s]) => schraffur(R, (f => k => O(k) ? f(k) : NaN)(feld(R, w, 11)), (k, m) => R.ton[k] > s + n(k, m))), .1) };
    // Tonwerte klein, für Punktbild und Fadenbild
    const tw = 208, th = 144; aus.kanneTon = { w: tw, h: th, t: Array.from({ length: tw * th }, (_, i) => { const x = (i % tw) * 5 + 2, y = floor(i / tw) * 5 + 2, k = y * W + x; return Math.round((R.art[k] ? R.ton[k] : 0) * 99); }).join(',') };
    // Drehfolge
    aus.folge = [-50, -10, 30, 70, 110, 150].map(az => { const q = strahlen({ sdf: kanne, az, el: 24, mitte: [2, 3, 0], einheit: .23, W: 520, H: 360, licht: [-.62, .78, .5], schritt: .72 }); return { kanten: mm(kanten(q, { winkel: .72, tiefe: 5, glatt: 7, tol: .3, kurz: 14 }), .1), flaeche: mm(schraffur(q, k => q.art[k] === 1 ? (q.py[k] + q.px[k] * .18) / 2.1 : NaN, k => q.ton[k] > .42, { kurz: 5 }), .1) }; }); }
  // Haltewinkel: Ansichten nach Projektionsmethode 1, Einheit = mm am Werkstück, Ursprung Bildmitte
  if (nur !== 'kanne') { for (const [n, az, el, m] of [['vorn', 0, 0, [0, 30, 0]], ['links', -90, 0, [0, 30, 0]], ['oben', 0, 90, [0, 30, 0]], ['iso', -38, 28, [0, 24, 0]]]) { const t = technisch(az, el, m); aus[n] = { sicht: mm(t.sicht, 1), hinten: mm(t.hinten, 1) }; }
    const R = strahlen({ sdf: winkel, az: -38, el: 28, mitte: [0, 24, 0], einheit: .1, W: 1080, H: 960, licht: [-.45, .8, .6], schritt: .95 }), bild = (w, d) => (f => k => R.art[k] === 1 ? f(k) : NaN)(feld(R, w, d));
    aus.iso.schraff = mm([...schraffur(R, bild(45, 14), k => R.ton[k] > .5), ...schraffur(R, bild(-45, 14), k => R.ton[k] > .8)], .1, -54, -48); }
  fs.writeFileSync(new URL('drei.json', import.meta.url), JSON.stringify(aus)); console.log(Object.entries(aus).map(([k, a]) => k + ' ' + (a.kanten?.length || '')).join(', '), fs.statSync(new URL('drei.json', import.meta.url)).size >> 10, 'KB');
}
