// Übungsvorlage „Einfach“ (A4) mit ausgefüllter Handschrift, dazu Bilder von Papier als JPG.
import fs from 'node:fs'; import os from 'node:os'; import { createRequire } from 'node:module';
import { setze, pfad, verschiebe, huelle, zufall, rauschen } from './striche.mjs';
import { H } from './teile.mjs';

export const ZEICHEN = [...'aabcddeefghiijklmnnopqrrssttuuvwxyzäöüß', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ', ...'0123456789', ...'.,;:!?-–\'"()/&+=%@€'];
/** ein Zeichen in ein Kästchen (Breite b, Höhe h, Grundlinie g von oben, Versalhöhe v) */
export function zeichen(c, saat, { b, g, v, font = 'EMSFelix', leben = 1 }) {
  const st = setze(c, { font, versal: v, leben, saat }), h = huelle(st);
  return verschiebe(st, b / 2 - (h.x + h.w / 2), g - v);
}
export function vorlage({ seite = '1 von 1', zeichen: Z = ZEICHEN, spalten = 10, saat = 9 } = {}) {
  const rand = 15, oben = 34, b = 18, reihen = Math.ceil(Z.length / spalten), h = Math.min(24.4, 236 / reihen);
  const hilfe = [], tinte = [], text = []; const v = Math.min(9, h * .37);
  Z.forEach((c, i) => {
    const x = rand + (i % spalten) * b, y = oben + Math.floor(i / spalten) * h, g = y + h * .68;
    hilfe.push(`M${x} ${y}h${b}v${h}h${-b}z`, `M${x + 1.5} ${g}h${b - 3}`, `M${x + 1.5} ${g - v * .6}h${b - 3}`);
    text.push([c, x + 1.4, y + 3.6]); tinte.push(...verschiebe(zeichen(c, saat + i * 17, { b, g: h * .68, v }), x, y));
  });
  return { hilfe: hilfe.join(''), tinte, text, seite, marken: [[8, 8], [202, 8], [8, 289], [202, 289]] };
}
/** Homographie: Einheitsblatt (w,h) auf vier Ecken lo, ro, ru, lu */
export function abbild(w, h, [p0, p1, p2, p3]) {
  const [x0, y0] = p0, [x1, y1] = p1, [x2, y2] = p2, [x3, y3] = p3, dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, D = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / D, hh = (dx1 * sy - sx * dy1) / D, a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3;
  return ([X, Y]) => { const u = X / w, v = Y / h, q = g * u + hh * v + 1; return [(a * u + b * v + x0) / q, (d * u + e * v + y0) / q]; };
}
const dicht = st => st.map(s => { const o = [s[0]]; for (let i = 1; i < s.length; i++) { const n = Math.ceil(Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]) / 3); for (let j = 1; j <= n; j++) o.push([s[i - 1][0] + (s[i][0] - s[i - 1][0]) * j / n, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * j / n]); } return o; });
export const ECKEN_BOGEN4 = [[58, 40], [566, 74], [660, 806], [28, 762]];
export const ECKEN_HAUS = [[128, 74], [848, 112], [900, 652], [66, 606]]; // im Foto 960 x 720
const tisch = (w, h, saat) => { const r = zufall(saat); let o = `<rect width="${w}" height="${h}" fill="#6b5442"/>`; for (let i = 0; i < 90; i++) { const y = r() * h, n = rauschen(saat + i); let d = `M0 ${y}`; for (let x = 0; x <= w; x += 40) d += `L${x} ${(y + n(x / 160) * 9).toFixed(1)}`; o += `<path d="${d}" stroke="${r() < .5 ? '#5a4535' : '#7a6250'}" stroke-width="${(r() * 3 + .5).toFixed(1)}" fill="none" opacity=".6"/>`; } return o; };
function foto(w, h, ecken, bw, bh, inhalt, saat, vor = '') {
  const m = abbild(bw, bh, ecken), poly = ecken.map(p => p.join(' ')).join('L');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><radialGradient id="l" cx=".32" cy=".2" r="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#000" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient><filter id="s"><feGaussianBlur stdDeviation="7"/></filter><filter id="u"><feGaussianBlur stdDeviation=".45"/></filter><filter id="k" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="${saat}"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .55 -.12"/></filter></defs>
${tisch(w, h, saat)}<path d="M${poly}z" transform="translate(6 10)" fill="#1c120a" opacity=".6" filter="url(#s)"/><path d="M${poly}z" fill="#e9e5da"/><g filter="url(#u)">${inhalt(st => dicht(st).map(s => s.map(m)), m)}</g>${vor}<rect width="${w}" height="${h}" fill="url(#l)"/><rect width="${w}" height="${h}" filter="url(#k)" opacity=".28" style="mix-blend-mode:overlay"/></svg>`;
}
const strich = (st, c, b, o = 1) => `<path d="${pfad(st, { stellen: 1 })}" fill="none" stroke="${c}" stroke-width="${b}" stroke-linecap="round" stroke-linejoin="round" opacity="${o}"/>`;
const bogen = (V, k) => (P, m) => {
  const box = V.hilfe.split('M').filter(Boolean).map(t => { const n = t.match(/-?[\d.]+/g).map(Number); return t.includes('v') ? [[n[0], n[1]], [n[0] + n[2], n[1]], [n[0] + n[2], n[1] + n[3]], [n[0], n[1] + n[3]], [n[0], n[1]]] : [[n[0], n[1]], [n[0] + n[2], n[1]]]; });
  return `<path d="${box.map(s => 'M' + s.map(p => m(p).map(z => z.toFixed(1)).join(' ')).join('L')).join('')}" fill="none" stroke="#a9c3d6" stroke-width="${1.1 * k}"/>` + V.marken.map(([x, y]) => `<path d="M${[[x - 3.5, y - 3.5], [x + 3.5, y - 3.5], [x + 3.5, y + 3.5], [x - 3.5, y + 3.5]].map(p => m(p).map(z => z.toFixed(1)).join(' ')).join('L')}z" fill="#26282b"/>`).join('') + strich(P(V.tinte), '#2a3f7c', 2.1 * k);
};
if (process.argv[1]?.endsWith('vorlagen.mjs')) {
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || os.homedir() + '/node_modules/playwright-core');
  const satz = (von, wie) => ZEICHEN.slice(von, von + wie), viele = l => [...l].flatMap(c => [c, c, c, c]);
  const S = [viele('abcdefghijklmnopqrstuvwxyz'), viele('ABCDEFGHIJKLMNOPQRSTUVWXYZ'), viele('äöüßÄÖÜ0123456789.,!?'), viele('nehrstdluaomgbkfvwpzcjxyqß')];
  const bilder = {
    haus: [960, 720, foto(960, 720, ECKEN_HAUS, 170, 125, P => strich(P(verschiebe([...H.haus, ...H.baum], 14, 14)), '#3a3d42', 2.3, .92) + strich(P(verschiebe(H.dach, 14, 14)), '#8d3f30', 2.5, .9), 4, '<g transform="rotate(-14 700 690)"><rect x="560" y="668" width="330" height="15" fill="#c9962f"/><rect x="560" y="672" width="330" height="4" fill="#dcae4c"/><path d="M560 668L522 675.500 560 683z" fill="#d9b98e"/><path d="M534 673.200L522 675.500 534 677.800z" fill="#2c2c2e"/></g>')],
    'haus-flach': [1360, 1000, foto(1360, 1000, [[-6, -6], [1366, -6], [1366, 1006], [-6, 1006]], 170, 125, P => strich(P(verschiebe([...H.haus, ...H.baum], 14, 14)), '#3a3d42', 4.2, .9) + strich(P(verschiebe(H.dach, 14, 14)), '#8d3f30', 4.5, .88), 4)],
  };
  const ecken = [[[52, 44], [553, 58], [566, 760], [36, 752]], [[70, 36], [560, 62], [534, 772], [40, 742]], [[34, 62], [548, 40], [572, 752], [58, 774]], [[58, 40], [566, 74], [660, 806], [28, 762]]];
  S.forEach((z, i) => { const V = vorlage({ zeichen: z, spalten: 10, saat: 20 + i * 300 }); bilder['bogen' + (i + 1)] = [600, 800, foto(600, 800, ecken[i], 210, 297, bogen(V, .62), 11 + i)]; });
  const b = await chromium.launch(), p = await b.newPage();
  for (const [n, [w, h, svg]] of Object.entries(bilder)) { await p.setViewportSize({ width: w, height: h }); await p.setContent(`<body style="margin:0">${svg}`); await p.screenshot({ path: new URL(`./foto-${n}.jpg`, import.meta.url).pathname, type: 'jpeg', quality: 72 }); }
  await b.close();
}
