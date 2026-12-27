// Das Prüfblatt: ein A4-Blatt in einem einzigen Stift, immer gleich aufgebaut. Alles in mm, alles echte Striche.
import { FONTS, setze, verschiebe, huelle } from './teile.mjs';
import { ordne, zahlen, laenge } from './striche.mjs';
import { herkunft } from './leiter.mjs';
export const SAETZE = ['Falsches Üben von Xylophonmusik quält jeden größeren Zwerg.', 'Am Samstag bringe ich frisches Brot und ein Glas Honig mit.', 'Hast du gehört, dass Jule und Max im Mai heiraten?'];
{ const fehlt = [...'abcdefghijklmnopqrstuvwxyzäöüß'].filter(c => !SAETZE[0].toLowerCase().includes(c)); if (fehlt.length) throw new Error('Im ersten Satz fehlt: ' + fehlt); }
/** So schreibt der Mensch wirklich: zwei andere Buchstaben, dazu Lage und Maß (siehe LAGE) */
const L = f => FONTS[f].glyphs; FONTS.Eigen = { ...FONTS.EMSFelix, glyphs: { ...L('EMSFelix'), g: L('EMSAllure').g, k: L('EMSAllure').k, z: L('EMSAllure').z } };
export const LAGE = { enger: 6, steiler: 5, hoeher: 8, steigt: 1 };
const tan = Math.tan(LAGE.steiler * Math.PI / 180);
/** Matrix um den Zeilenanfang (x, Grundlinie): [a b c d e f] */
export const matrix = (x, y, { enger = true, steiler = true, hoeher = true, steigt = true } = {}) => { const a = enger ? 1 - LAGE.enger / 100 : 1, b = steigt ? -LAGE.steigt / 100 : 0, c = steiler ? tan : 0, d = hoeher ? 1 + LAGE.hoeher / 100 : 1; return [a, b, c, d, x - a * x - c * y, y - b * x - d * y]; };
export const wende = (st, [a, b, c, d, e, f]) => st.map(s => Object.assign(s.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]), { zeichen: s.zeichen, wort: s.wort }));
// In den Hershey-Daten schweben Punkt, Komma und Doppelpunkt über der Grundlinie: auf die Linie setzen
{ const g = FONTS.HersheySans1.glyphs, ab = l => l.map(p => p.map(([x, y]) => [x, y - 94.5])); for (const c of ['.', ',', ':']) g[c] = { ...g[c], strokes: ab(g[c].strokes) }; }
const X = 49, R = 197, W = R - X, TXT = { font: 'EMSFelix', leben: .75 }, V = 3.25;
export const HAT = new Set([...'abcdefghijklmnopqrstuvwxyzßABDEFGHIJKLMNOPRSTUVWZ0123456789.,:!?-€']); // Beispiel: ein paar Zeichen sind noch ergänzt
export function pruefblatt({ hand = false, saat = 40, marken = true } = {}) {
  const st = [], eigen = [], teile = []; let y = 0;
  const klein = (t, x, yy, v = 2.1, o = {}) => { const s = setze(t, { font: 'HersheySans1', leben: 0, versal: v, x, y: yy - v, zeile: v * 1.9, ...o }); const q = huelle(s); if (o.rechts) st.push(...verschiebe(s, x - q.x - q.w, 0)); else st.push(...s); if (!o.rechts && x === 19 && q.x + q.w > X - 1.5) throw new Error('Beschriftung zu breit: ' + t); return q; };
  const zeile = (t, x, g, v, o = {}) => { const s = setze(t, { ...TXT, versal: v, x, y: g - v, saat: saat++, ...o }), q = huelle(s); if (q.x + q.w > R + 1) throw new Error(`Zu breit (${(q.x + q.w).toFixed(0)}): ${t}`); st.push(...s); return s; };
  const linie = (x1, y1, x2, y2) => st.push([[x1, y1], [x2, y2]]);
  const teil = (n, titel, text, h) => { linie(14, y, R, y); klein(`${n}`, 14, y + 8, 2.05); klein(titel, 19, y + 8, 2.05); klein(text, 19, y + 12.4, 1.55); teile.push({ n, titel, y, h }); };
  const strichel = (x1, x2, yy) => { for (let x = x1; x < x2; x += 3) st.push([[x, yy], [x + .7, yy]]); };
  // Kopf
  zeile('Prüfblatt', 13, 24, 8.5); klein('Fine Point 0,3, Schwarz', R, 18, 2, { rechts: true }); klein('27. Dezember 2026', R, 23, 2, { rechts: true });
  // 1 Vergleich
  y = 31; teil(1, 'Vergleich', 'Schreib jeden\nSatz darunter\nselbst.', 60);
  SAETZE.forEach((s, i) => { const g = y + 8 + i * 18.6; zeile(s, X, g, V); strichel(X, R, g + 9.6); if (hand) eigen.push(...wende(setze(s, { ...TXT, font: 'Eigen', leben: 1, versal: V, x: X, y: g + 9.6 - V, saat: 900 + i * 7 }), matrix(X, g + 9.6))); });
  // 2 Alphabet
  y = 93; teil(2, 'Alphabet', 'Punkt darunter:\nnoch ergänzt', 35);
  [[...'abcdefghijklmnopqrstuvwxyzäöüß'], [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ'], [...'0123456789.,;:!?-()"/&+=%@€']].forEach((l, r) => l.forEach((c, i) => { const g = y + 8 + r * 11.3, s = setze(c, { ...TXT, leben: .4, versal: V, y: g - V, saat: saat++ }), q = huelle(s), m = X + (i + .5) * W / 30; st.push(...verschiebe(s, m - q.x - q.w / 2, 0)); if (herkunft(c, HAT) !== 'eigen') st.push(Array.from({ length: 9 }, (_, k) => [m + .16 * Math.cos(k * Math.PI / 4), g + 2.7 + .16 * Math.sin(k * Math.PI / 4)])); }));
  // 3 Wiederholung
  y = 130; teil(3, 'Wiederholung', 'Gleich und doch\nverschieden?', 18);
  const reihe = (l, g, v, x0 = X) => { const b = l.map(w => huelle(setze(w, { ...TXT, versal: v })).w), sp = (R - x0 - b.reduce((a, c) => a + c, 0)) / (l.length - 1); let x = x0; l.forEach((w, i) => { zeile(w, x, g, v); x += b[i] + sp * .97; }); };
  reihe(['nennen', 'Kaffeesatz', 'Mississippi', 'Teller', 'nebeneinander'], y + 8, V);
  // 4 Verbindungen
  y = 148.5; teil(4, 'Verbindungen', 'Zuerst allein,\ndann im Wort', 26);
  reihe(['sch', 'ch', 'ck', 'tt', 'ei', 'st'], y + 8, V); reihe(['Schnee', 'Licht', 'Brücke', 'Mitte', 'Reise', 'Fenster'], y + 18.5, V);
  // 5 Alltag
  y = 173; teil(5, 'Alltag', 'Datum, Adresse,\nUhrzeit, Betrag', 35);
  reihe(['27. Dezember 2026', '14:35 Uhr', '48,90 €'], y + 8, V); zeile('Jonas Brandt, Hafenstraße 2, 20359 Hamburg', X, y + 18, V); zeile('Viele Grüße und bis bald!', X, y + 27.5, V);
  // 6 Größen, 7 Maß
  y = 208; teil(6, 'Größen', 'In Millimetern', 62);
  [[3, 8], [4, 18], [6, 31], [9, 49]].forEach(([v, d]) => { klein(String(v), X, y + d, 2.1); zeile('Gute Reise!', X + 7, y + d, v); });
  klein('7', 153, y + 14, 2.05); klein('Maß', 158, y + 14, 2.05); klein('Beide Schenkel sind\ngenau 50 mm lang.', 158, y + 18.4, 1.55);
  const wx = 147, wy = y + 57; st.push([[wx, wy - 50], [wx, wy], [wx + 50, wy]]); for (let i = 0; i <= 50; i += 5) { const l = i % 10 ? 1.4 : 2.6; if (i) { linie(wx + i, wy, wx + i, wy - l); linie(wx, wy - i, wx + l, wy - i); } }
  y = 271; linie(14, y, R, y); klein('Meine Handschrift, 27.12.2026', 14, y + 5, 1.8); klein('Startwert 4711', 74, y + 5, 1.8); klein('Größe 3,25 mm, Lebendigkeit 75 %', 106, y + 5, 1.8); klein('Aufbau 1', R, y + 5, 1.8, { rechts: true });
  if (marken) for (const [mx, my] of [[8, 8], [202, 8], [8, 289], [202, 289]]) { const z = []; for (let i = 0; i <= 12; i++) { const a = mx - 1.8 + i * .3; z.push(i % 2 ? [a, my + 1.8] : [a, my - 1.8], i % 2 ? [a, my - 1.8] : [a, my + 1.8]); } st.push(z); }
  const gross = huelle(st); if (gross.x < 5 || gross.y < 5 || gross.x + gross.w > 205 || gross.y + gross.h > 292) throw new Error('Prüfblatt ragt über: ' + JSON.stringify(gross));
  return { st, eigen, teile, zahlen: { ...zahlen(ordne(st)), laenge: laenge(st) } };
}
