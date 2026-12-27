// Das gefüllte Dokument „Brief an Oma“: A4 quer, alle Zahlen aus der Geometrie.
import { setze, verschiebe, huelle, zahlen, ordne, laenge } from './striche.mjs';
import { H, BRIEF, schriftart, tr } from './teile.mjs';
export const blatt = { w: 297, h: 210 };
const hx = 149, hy = 76, hs = .97;
export const E = {
  gruss: { name: tr('Unterschrift', 'Signature'), art: 'text', stift: 1, st: setze(tr('Dein Jonas', 'Love, Jonas'), { ...schriftart, versal: 6.4, x: 22, y: 186, saat: 44 }) },
  dach: { name: tr('Dachziegel', 'Roof tiles'), art: 'nachzeichnen', stift: 3, st: verschiebe(H.dach, hx, hy, hs) },
  haus: { name: tr('Fachwerkhaus', 'Timber house'), art: 'nachzeichnen', stift: 2, st: verschiebe([...H.haus, ...H.baum], hx, hy, hs) },
  brief: { name: tr('Brief', 'Letter'), art: 'text', stift: 1, st: setze(BRIEF, { ...schriftart, versal: 4.3, x: 22, y: 30, breite: 120, zeile: 9.6, saat: 3 }) },
  datum: { name: tr('Datum', 'Date'), art: 'text', stift: 1, st: setze(tr('Freiburg, 27. Dezember', 'Boston, December 27'), { ...schriftart, versal: 3.6, x: 196, y: 22, breite: 80, richten: 'rechts', saat: 21 }) },
};
for (const e of Object.values(E)) { e.h = huelle(e.st); e.z = zahlen(ordne(e.st)); }
export const STIFTE = { 1: [tr('Blau', 'Blue'), 'blau', .5, 'Fine Point'], 2: [tr('Schwarz', 'Black'), 'schwarz', .3, 'Fine Point'], 3: [tr('Rot', 'Red'), 'rot', .5, 'Gel'] };
export const jeStift = n => { const st = ordne(Object.values(E).filter(e => e.stift === n).flatMap(e => e.st)); return { st, ...zahlen(st) }; };
export const alle = [1, 2, 3].map(jeStift);
// Ablauf: jeder Strich mit Anfangs- und Endzeit, 20 s je Stiftwechsel
let t = 0;
export const plan = [], abschnitte = []; let p = [0, blatt.h];
alle.forEach((a, n) => { if (n) t += 20; const von = t; for (const s of a.st) { const leer = Math.hypot(s[0][0] - p[0], s[0][1] - p[1]) / 100 + .175; const l = laenge([s]); plan.push([+(t + leer).toFixed(2), +(t + leer + l / 50).toFixed(2), s]); t += leer + l / 50 + .175; p = s.at(-1); } abschnitte.push([von, t, n + 1]); });


export const GES = t;
export const summe = { striche: plan.length, laenge: alle.reduce((a, b) => a + b.laenge, 0), dauer: GES };
