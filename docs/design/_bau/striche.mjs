// Ein-Linien-Pfade aus v1 (tests/fixtures/v1/fonts.js), in Millimetern (Ursprung oben links, y nach unten).
import fs from 'node:fs';
import vm from 'node:vm';
import { EN } from './sprache.mjs';
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL('../../../tests/fixtures/v1/fonts.js', import.meta.url), 'utf8'), ctx);
export const FONTS = ctx.window.SL_FONTS;

export const zufall = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// glattes Rauschen: 1-D, -1..1
export const rauschen = saat => { const r = zufall(saat), g = Array.from({ length: 256 }, () => r() * 2 - 1); return x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return g[i & 255] * (1 - u) + g[i + 1 & 255] * u; }; };

/** Winzige geschlossene Umrisse (Raute, Quadrat als Punkt) und kurze Tupfer werden ein kleiner Kreis, den der Stift wirklich fährt. */
export const rund = (s, cap) => {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of s) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  const gr = Math.max(c - a, d - b), zu = Math.hypot(s[0][0] - s.at(-1)[0], s[0][1] - s.at(-1)[1]) < cap * .02;
  if (!(zu && gr < cap * .21) && gr >= cap * .12) return s;
  const r = cap * .018, x = (a + c) / 2, y = (b + d) / 2; return Array.from({ length: 25 }, (_, i) => [x + r * Math.cos(i * Math.PI / 12), y + r * Math.sin(i * Math.PI / 12)]);
};
/** Für große Schrift: Spline durch die Stützpunkte (echte Ecken bleiben), dann leicht mitteln und ausdünnen. Punkte und Enden bleiben fest. */
export const glaette = (st, schritt = .3, runden = 6) => st.map(s => {
  const H = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), e = s[s.length - 1];
  if (s.length < 3 || (s.length === 25 && H(s[0], e) < .02)) return s;
  const v = [s[0]]; for (let i = 1; i < s.length - 1; i++) if (H(s[i], v[v.length - 1]) > schritt * 3 && H(s[i], e) > schritt * 3) v.push(s[i]); v.push(e);
  const ecke = i => { if (i <= 0 || i >= v.length - 1) return true; const a = v[i - 1], b = v[i], c = v[i + 1]; return ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (H(a, b) * H(b, c) || 1) < .1; };
  const o = [v[0]];
  for (let i = 1; i < v.length; i++) {
    const p1 = v[i - 1], p2 = v[i], p0 = ecke(i - 1) ? p1 : v[i - 2], p3 = ecke(i) ? p2 : v[i + 1];
    const d1 = Math.sqrt(H(p0, p1)), d2 = Math.sqrt(H(p1, p2)) || 1e-6, d3 = Math.sqrt(H(p2, p3)), n = Math.max(1, Math.round(d2 * d2 / schritt));
    const m = k => { const g = (p2[k] - p1[k]) / d2; return [d1 ? ((p1[k] - p0[k]) / d1 * d2 + g * d1) / (d1 + d2) * d2 : g * d2, d3 ? ((p3[k] - p2[k]) / d3 * d2 + g * d3) / (d2 + d3) * d2 : g * d2]; }, X = m(0), Y = m(1);
    for (let j = 1; j <= n; j++) { const t = j / n, a = 2 * t * t * t - 3 * t * t + 1, b = t * t * t - 2 * t * t + t, c = 1 - a, d = t * t * t - t * t; o.push([a * p1[0] + b * X[0] + c * p2[0] + d * X[1], a * p1[1] + b * Y[0] + c * p2[1] + d * Y[1]]); }
  }
  let q = o; for (let r = 0; r < runden * 3; r++) q = q.map((p, i) => i === 0 || i === q.length - 1 ? p : [(q[i - 1][0] + 2 * p[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * p[1] + q[i + 1][1]) / 4]);
  return Object.assign(q.filter((p, i) => i % 2 === 0 || i === q.length - 1), { wort: s.wort, zeile: s.zeile, buchstabe: s.buchstabe, zeichen: s.zeichen });
});
/** Text setzen. leben 0..1 streut Grundlinie, Größe, Neigung und verformt jeden Buchstaben ein wenig. */
export function setze(text, { font = 'EMSFelix', versal = 5, x = 0, y = 0, breite = Infinity, zeile = 9, leben = .5, saat = 1, richten = 'links', wort = 1 } = {}) {
  const f = FONTS[font], k = versal / f.capheight, r = zufall(saat), n1 = rauschen(saat + 7), n2 = rauschen(saat + 13);
  const adv = c => { const g = f.glyphs[c]; if (!g) throw new Error(`Glyphe „${c}“ fehlt in ${font}`); return g.adv * k * (c === ' ' ? wort : 1) + leben * .05 * versal; };
  const weite = s => [...s].reduce((a, c) => a + adv(c), 0);
  const zeilen = [];
  for (const absatz of text.split('\n')) {
    let akt = '';
    for (const w of absatz.split(' ')) { const v = akt ? akt + ' ' + w : w; if (weite(v) > breite && akt) { zeilen.push(akt); akt = w; } else akt = v; }
    zeilen.push(akt);
  }
  const strokes = []; let maxB = 0, wi = 0, bi = 0;
  zeilen.forEach((z, zi) => {
    const w = weite(z); maxB = Math.max(maxB, w);
    let cx = x + (richten === 'mitte' ? (breite - w) / 2 : richten === 'rechts' ? breite - w : 0) + (richten === 'links' ? leben * r() * versal * .25 : 0);
    const grund = y + versal + zi * zeile, drift = (r() - .5) * leben * .006;
    for (const c of z) {
      if (c === ' ') wi++; else bi++;
      const g = f.glyphs[c], gr = 1 + (r() - .5) * .13 * leben, dy = (r() - .5) * .16 * leben * versal, nei = (r() - .5) * .12 * leben, ab = (r() - .5) * .07 * leben * versal, ph = r() * 200;
      for (const s of g.strokes) strokes.push(Object.assign(rund(s, f.capheight).map(([px, py]) => {
        const u = px * k * gr, v = py * k * gr, am = .034 * leben * versal;
        const xx = cx + u + v * nei + n1(ph + py / 210 + px / 400) * am, yy = grund - v + dy + (cx - x) * drift + n2(ph + px / 210) * am;
        return [xx, yy];
      }), { wort: wi, zeile: zi, buchstabe: bi - 1, zeichen: c }));
      cx += adv(c) + ab;
    }
    wi++;
  });
  strokes.zeilen = zeilen; strokes.breite = maxB; strokes.hoehe = versal + (zeilen.length - 1) * zeile;
  return strokes;
}
const F = n => +n.toFixed(2);
/** weicher Pfad (Catmull-Rom als Bézier); Ecken bleiben Ecken. */
export function pfad(strokes, { weich = true, stellen = 2 } = {}) {
  const f = n => +n.toFixed(stellen);
  return strokes.map(s => {
    if (!weich || s.length < 3) return 'M' + s.map(p => f(p[0]) + ' ' + f(p[1])).join('L');
    let d = `M${f(s[0][0])} ${f(s[0][1])}`;
    const spitz = i => { if (i <= 0 || i >= s.length - 1) return true; const a = [s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]], b = [s[i + 1][0] - s[i][0], s[i + 1][1] - s[i][1]]; const l = Math.hypot(...a) * Math.hypot(...b) || 1; return (a[0] * b[0] + a[1] * b[1]) / l < .35; };
    for (let i = 0; i < s.length - 1; i++) {
      const p0 = s[i - 1] || s[i], p1 = s[i], p2 = s[i + 1], p3 = s[i + 2] || p2, len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const t = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m = Math.min(l / 6, len / 3); return [(b[0] - a[0]) / l * m, (b[1] - a[1]) / l * m]; };
      const a = spitz(i) ? [0, 0] : t(p0, p2), b = spitz(i + 1) ? [0, 0] : t(p1, p3);
      d += `C${f(p1[0] + a[0])} ${f(p1[1] + a[1])} ${f(p2[0] - b[0])} ${f(p2[1] - b[1])} ${f(p2[0])} ${f(p2[1])}`;
    }
    return d;
  }).join('');
}
export const verschiebe = (st, dx, dy, s = 1) => st.map(q => q.map(([a, b]) => [a * s + dx, b * s + dy]));
export const huelle = st => { let a = [1e9, 1e9, -1e9, -1e9]; for (const s of st) for (const [x, y] of s) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; return { x: a[0], y: a[1], w: a[2] - a[0], h: a[3] - a[1] }; };
export const laenge = st => st.reduce((n, s) => n + s.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - s[i][0], p[1] - s[i][1]), 0), 0);
/** Annahmen: 50 mm/s zeichnen, 100 mm/s Leerfahrt (Werte aus app/configs.js), 0,35 s je Heben/Senken (geschätzt). */
export function zahlen(st) {
  const l = laenge(st); let leer = 0;
  for (let i = 1; i < st.length; i++) { const a = st[i - 1].at(-1), b = st[i][0]; leer += Math.hypot(a[0] - b[0], a[1] - b[1]); }
  return { striche: st.length, laenge: l, leer, dauer: l / 50 + leer / 100 + st.length * .35 };
}
/** kurze Leerfahrten: immer das nächste freie Ende, Striche umkehrbar */
export function ordne(st) {
  const rest = [...st], out = []; let p = [0, 0];
  while (rest.length) { let b = 0, bd = 1e9, um = false; rest.forEach((s, i) => { const e = s.at(-1), d1 = Math.hypot(s[0][0] - p[0], s[0][1] - p[1]), d2 = Math.hypot(e[0] - p[0], e[1] - p[1]); if (d1 < bd) { bd = d1; b = i; um = false; } if (d2 < bd) { bd = d2; b = i; um = true; } }); let s = rest.splice(b, 1)[0]; if (um) s = [...s].reverse(); out.push(s); p = s.at(-1); }
  return out;
}
export const zahl = (n, d = 0) => n.toLocaleString(EN ? 'en-US' : 'de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const zeit = s => s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`;
export const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
