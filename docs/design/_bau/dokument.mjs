// Das gefüllte Dokument „Brief an Oma“: A4 quer, alle Zahlen aus der Geometrie.
import { setze, verschiebe, huelle, zahlen, ordne } from './striche.mjs';
import { H, BRIEF, schriftart } from './teile.mjs';
export const blatt = { w: 297, h: 210 };
const hx = 149, hy = 76, hs = .97;
export const E = {
  gruss: { name: 'Unterschrift', art: 'text', stift: 1, st: setze('Dein Jonas', { ...schriftart, versal: 6.4, x: 22, y: 186, saat: 44 }) },
  dach: { name: 'Dachziegel', art: 'nachzeichnen', stift: 3, st: verschiebe(H.dach, hx, hy, hs) },
  haus: { name: 'Fachwerkhaus', art: 'nachzeichnen', stift: 2, st: verschiebe([...H.haus, ...H.baum], hx, hy, hs) },
  brief: { name: 'Brief', art: 'text', stift: 1, st: setze(BRIEF, { ...schriftart, versal: 4.3, x: 22, y: 30, breite: 120, zeile: 9.6, saat: 3 }) },
  datum: { name: 'Datum', art: 'text', stift: 1, st: setze('Freiburg, 27. Dezember', { ...schriftart, versal: 3.6, x: 196, y: 22, breite: 80, richten: 'rechts', saat: 21 }) },
};
for (const e of Object.values(E)) { e.h = huelle(e.st); e.z = zahlen(ordne(e.st)); }
export const STIFTE = { 1: ['Tintenblau', 'blau', .5], 2: ['Schwarz', 'schwarz', .4], 3: ['Ziegelrot', 'rot', .5] };
export const jeStift = n => { const st = ordne(Object.values(E).filter(e => e.stift === n).flatMap(e => e.st)); return { st, ...zahlen(st) }; };
export const alle = [1, 2, 3].map(jeStift);
export const summe = alle.reduce((a, b) => ({ striche: a.striche + b.striche, laenge: a.laenge + b.laenge, dauer: a.dauer + b.dauer }), { striche: 0, laenge: 0, dauer: 40 }); // 2 Stiftwechsel zu je 20 s
