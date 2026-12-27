// Striche der Startseite aus dem abgenommenen Entwurf als Listen ganzer Zahlen (1/20 mm, erst Lage, dann Schritte).
import fs from 'node:fs';
import { simplify } from '/Users/tomhenniger/Documents/handschrift-einfach/src/engine/geometry.ts';
const num = (s) => s.match(/-?\d*\.?\d+(?:e-?\d+)?/g)?.map(Number) ?? [];
function strokes(d) {
  const out = []; let cur = [], p = [0, 0];
  for (const [, c, a] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const v = num(a);
    if (c === 'M') { cur = [[v[0], v[1]]]; out.push(cur); p = [v[0], v[1]]; for (let i = 2; i < v.length; i += 2) cur.push(p = [v[i], v[i + 1]]); }
    else if (c === 'L') for (let i = 0; i < v.length; i += 2) cur.push(p = [v[i], v[i + 1]]);
    else if (c === 'C') for (let i = 0; i < v.length; i += 6) { const [x1, y1, x2, y2, x, y] = v.slice(i, i + 6); for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; cur.push([u ** 3 * p[0] + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x, u ** 3 * p[1] + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y]); } p = [x, y]; }
    else if (c === 'l') for (let i = 0; i < v.length; i += 2) cur.push(p = [p[0] + v[i], p[1] + v[i + 1]]);
    else if (c === 'h') cur.push(p = [p[0] + v[0], p[1]]); else if (c === 'v') cur.push(p = [p[0], p[1] + v[0]]);
    else if (c === 'z') cur.push(p = [...cur[0]]);
    else throw new Error(c);
  }
  return out;
}
const INK = { blau: 0, schwarz: 1, rot: 2, gruen: 3, tuerkis: 4, ocker: 5, rosa: 6 };
const Q = 20;
const pack = (s, eps) => { const r = simplify(s, eps).map(([x, y]) => [Math.round(x * Q), Math.round(y * Q)]); const o = [...r[0]]; for (let i = 1; i < r.length; i++) o.push(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); return o; };
const res = {};
for (const [lang, f] of [['de', 'startseite'], ['en', 'startseite-en']]) {
  const h = fs.readFileSync(`/Users/tomhenniger/Documents/handschrift-einfach/docs/design/${f}.html`, 'utf8');
  const svgs = [...h.matchAll(/<svg class="papier[^"]*" viewBox="([^"]+)" role="img" aria-label="([^"]+)">([\s\S]*?)<\/svg>/g)].map((m) => {
    const cut = m[3].indexOf('<g class="zieht">');
    const read = (t, eps) => { const g = []; for (const [tag] of t.matchAll(/<path[^>]*>/g)) { const d = / d="([^"]+)"/.exec(tag)[1], ink = /tinte-(\w+)/.exec(tag)?.[1] ?? 'linie', w = Number(/stroke-width="([^"]+)"/.exec(tag)[1]); if (ink === 'linie') continue; const last = g.at(-1); const s = strokes(d).map((x) => pack(x, eps)); if (last && last.ink === INK[ink] && last.w === w) last.s.push(...s); else g.push({ ink: INK[ink], w, s }); } return g; };
    const small = m[1].startsWith('-5');
    return cut < 0 ? { still: read(m[3], small ? 0.05 : 0.03), drawn: [] } : { still: read(m[3].slice(0, cut), 0.03), drawn: read(m[3].slice(cut), 0.03) };
  });
  const [hand, house, pot, edges, cross, dots, year] = svgs;
  if (lang === 'de') Object.assign(res, { letters: hand.still, house: house.drawn, pot: pot.drawn, edges: edges.still, cross: cross.still, dots: dots.still, sparks: year.still, note: {}, year: {} });
  res.note[lang] = hand.drawn; res.year[lang] = year.drawn;
}
const json = JSON.stringify(res);
fs.writeFileSync('/Users/tomhenniger/Documents/handschrift-einfach/src/features/landing/art.json', json + '\n');
console.log(json.length, (await import('node:zlib')).gzipSync(json).length, Object.entries(res).map(([k, v]) => k + ' ' + JSON.stringify(v).length).join(', '));
