// Zeichnung „Fachwerkhaus“ aus Strichen, 128 x 104 mm. Hand gezeichnet wirkend: verwackelt, leicht überstehend.
import { zufall, rauschen } from './striche.mjs';
export function haus(saat = 5) {
  const r = zufall(saat); let nr = 0;
  const w = (pts, am = .32, ueber = .5) => { // verwackelte Linie durch pts
    const n1 = rauschen(saat * 31 + nr), n2 = rauschen(saat * 57 + nr++), out = []; let t = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      let [a, b] = [pts[i], pts[i + 1]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      if (i === 0) a = [a[0] - u[0] * ueber * r(), a[1] - u[1] * ueber * r()];
      if (i === pts.length - 2) b = [b[0] + u[0] * ueber * r(), b[1] + u[1] * ueber * r()];
      const st = Math.max(1, Math.round(l / 2.6));
      for (let j = i ? 1 : 0; j <= st; j++) { const q = j / st; t += .42; out.push([a[0] + (b[0] - a[0]) * q + n1(t) * am, a[1] + (b[1] - a[1]) * q + n2(t) * am]); }
    }
    return out;
  };
  const L = (...p) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push([p[i], p[i + 1]]); return o; };
  const A = [], D = [], B = [];
  const z = (...p) => A.push(w(L(...p)));
  // Giebelseite: Grund y=92, Traufe y=54, First (30,17); lange Seite nach rechts
  z(9, 92, 9, 54); z(51, 92, 51, 54); z(11.4, 88, 11.4, 55.5); z(48.8, 88, 48.8, 55.5);
  z(5, 57.5, 30, 17, 55, 57.5); z(8.2, 57, 30, 21.6, 51.8, 57);
  z(9, 88, 51, 88); z(9, 92, 51, 92); z(11, 54.6, 49, 54.6); z(10.6, 57, 49.4, 57); z(11.4, 71, 48.8, 71); z(11.4, 73.2, 48.8, 73.2);
  // Pfosten, Streben
  z(23.4, 57, 23.4, 71); z(25.4, 57, 25.4, 71); z(35.2, 57, 35.2, 71); z(37.2, 57, 37.2, 71);
  z(23.4, 73.2, 23.4, 88); z(25.4, 73.2, 25.4, 88); z(35.2, 73.2, 35.2, 88); z(37.2, 73.2, 37.2, 88);
  z(11.4, 86.5, 22, 73.2); z(13, 88, 23.4, 75); z(48.8, 86.5, 38.4, 73.2); z(47.2, 88, 37.2, 75);
  z(11.4, 69.6, 21.6, 57); z(48.8, 69.6, 39, 57); z(12.8, 71, 23.4, 58.4); z(47.4, 71, 37.2, 58.4);
  // Andreaskreuz im Giebel
  z(20.5, 40, 39.5, 40); z(19.4, 42, 40.6, 42); z(24, 42, 36.4, 54.6); z(36, 42, 23.6, 54.6); z(30, 24, 30, 40); z(17, 46, 17, 54.6); z(43, 46, 43, 54.6);
  // Giebelfenster und zwei untere
  const fenster = (x, y, b, h) => { A.push(w(L(x, y, x + b, y, x + b, y + h, x, y + h, x, y), .22)); z(x + b / 2, y, x + b / 2, y + h); z(x, y + h * .42, x + b, y + h * .42); };
  fenster(27, 59.6, 6.4, 9.2); fenster(26.8, 75.6, 7, 9.6);
  z(26, 86, 34.6, 86); z(26.2, 87, 34.4, 87);
  // Blumenkasten
  for (let i = 0; i < 5; i++) { const x = 27 + i * 1.7; A.push(w(L(x, 86, x + .5, 84.4, x + 1.1, 86), .15, 0)); }
  // lange Seite
  z(51, 92, 104, 88.5); z(51, 88, 104, 84.7); z(104, 88.5, 104, 56.5); z(102, 84.6, 102, 57); z(51, 60, 104, 57.4); z(51, 62, 102, 59.4);
  z(64, 87.2, 64, 61.4); z(66, 87, 66, 61.2); z(78, 86.4, 78, 60.6); z(80, 86.2, 80, 60.4); z(91, 85.6, 91, 60); z(93, 85.4, 93, 59.8);
  z(51, 75, 64, 74.2); z(80, 73.4, 91, 72.7); z(80, 71.4, 91, 70.8); z(93, 72.6, 102, 72); z(93, 83.6, 102, 72.2); z(66, 73.8, 78, 73);
  z(53, 86.6, 63.6, 75.6); z(53, 73.6, 63, 62.4);
  // Seitenfenster
  const sf = (x, y, b, h) => { const s = -.062; A.push(w(L(x, y, x + b, y + b * s, x + b, y + b * s + h, x, y + h, x, y), .2)); z(x + b / 2, y + b * s / 2, x + b / 2, y + b * s / 2 + h); z(x, y + h * .4, x + b, y + b * s + h * .4); };
  sf(82, 62.4, 7, 7.6); sf(82, 75, 7, 7.6); sf(68, 64, 8, 7.4);
  // Tür
  A.push(w(L(68, 87, 68, 76.6, 70, 74.8, 74.6, 74.6, 76.4, 76.2, 76.4, 86.4), .2)); z(72.2, 75, 72.2, 86.8); A.push(w(L(70.8, 81, 71.4, 80.6, 71.4, 81.6, 70.8, 81), .08, 0));
  z(66.6, 88.8, 78, 88); z(66, 90.6, 78.8, 89.8);
  // Dach
  z(30, 17, 86, 14.6); z(55, 57.5, 108, 54.6); z(86, 14.6, 108, 54.6); z(55.4, 59.2, 108.2, 56.2);
  // Ziegel: Reihen mit Bögen
  for (let i = 1; i < 10; i++) {
    const q = i / 10, a = [30 + 25 * q, 17 + 40.5 * q], b = [86 + 22 * q, 14.6 + 40 * q], n = 17, s = [];
    const von = r() < .3 ? 1 + Math.floor(r() * 3) : 0, bis = n - (r() < .3 ? 1 + Math.floor(r() * 4) : 0);
    for (let j = von; j < bis; j++) { const x0 = a[0] + (b[0] - a[0]) * (j + (i % 2) * .5) / (n + .5), y0 = a[1] + (b[1] - a[1]) * j / n, br = (b[0] - a[0]) / n; for (let m = 0; m <= 4; m++) { if (m === 0 && j > von) continue; s.push([x0 + br * m / 4 + (r() - .5) * .16, y0 + Math.sin(Math.PI * m / 4) * 1.7 + (r() - .5) * .2]); } }
    D.push(s);
  }
  // Schornstein und Rauch
  z(70, 15.2, 70, 5.6); z(77.4, 14.8, 77.4, 5.4); A.push(w(L(69, 5.8, 78.4, 5.4, 78.4, 3.4, 69, 3.8, 69, 5.8), .15)); z(70, 9.4, 77.4, 9.2); z(73.6, 9.3, 73.6, 5.6); z(72, 12.4, 72, 9.4); z(70, 12.4, 77.4, 12.2);
  { const s = []; for (let t = 0; t < 1; t += .012) { const a = t * 23, R = 1.1 + t * 3.1; s.push([74 + t * 27 + Math.cos(a) * R, 1.2 - t * 8 + Math.sin(a) * R * .75]); } A.push(s); }
  // kahler Baum
  const ast = (x, y, a, l, t) => {
    const s = [[x, y]]; let ax = x, ay = y, aa = a; const n = Math.max(3, Math.round(l / 1.6));
    const kinder = [];
    for (let i = 0; i < n; i++) { aa += (r() - .5) * .26; ax += Math.cos(aa) * l / n; ay += Math.sin(aa) * l / n; s.push([ax, ay]); if (ax < 112.5) break; if (t > 0 && i > n * .3 && r() < .55) kinder.push([ax, ay, aa + (r() < .5 ? -1 : 1) * (.5 + r() * .35), l * (.38 + r() * .2)]); }
    B.push(s);
    if (t > 0) { kinder.slice(0, 2).forEach(k => ast(...k, t - 1)); ast(ax, ay, aa - .3 - r() * .25, l * .5, t - 1); ast(ax, ay, aa + .3 + r() * .25, l * .55, t - 1); }
  };
  B.push(w(L(120.4, 91, 120.2, 80, 119.6, 70), .5, 0)); B.push(w(L(124, 91, 123.2, 80, 122.4, 70), .5, 0)); ast(119.6, 70, -1.8, 17, 2); ast(121, 71, -1.5, 21, 2); ast(122.4, 70, -1.05, 17, 2);
  // Zaun, Boden, Weg
  for (let i = 0; i < 6; i++) { const x = 84 + i * 5.2; A.push(w(L(x, 97, x, 91.4, x + .9, 90.2, x + 1.8, 91.4, x + 1.8, 97), .16, 0)); }
  z(82, 92.8, 115, 92.6); z(82, 95.2, 115, 95);
  A.push(w(L(-2, 93, 9, 92.6), .3)); A.push(w(L(67, 91, 63, 95, 55, 98.6, 44, 101), .5)); A.push(w(L(78, 90.2, 76, 95, 70, 99, 62, 102), .5));
  A.push(w(L(114, 97.4, 128, 96.6), .4));
  for (let i = 0; i < 16; i++) { const x = [-1, 3, 6, 14, 18, 24, 30, 36, 40, 81, 88, 96, 104, 112, 118, 126][i], y = 94.5 + r() * 5; A.push([[x, y], [x + .5, y - 1.8], [x + .8, y], [x + 1.5, y - 2.4], [x + 1.7, y], [x + 2.5, y - 1.5]].map(p => [p[0] + r() * .2, p[1] + r() * .2])); }
  // Vögel
  for (const [x, y, g] of [[8, 22, 1], [14, 16, .8], [2, 13, .7]]) A.push([[-3, -.6], [-1.7, -1.6], [-.5, -.9], [0, 0], [.6, -1.1], [2, -1.8], [3.4, -.9]].map(p => [x + p[0] * g, y + p[1] * g]));
  return { haus: A, dach: D, baum: B };
}
