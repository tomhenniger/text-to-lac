import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SCENES } from '../../tests/support/plate-scenes.ts';
import type { PlateScore } from './plate-one.ts';
import { PARTS, PHOTOS, type PhotoScore } from './plate-photos.ts';
import { head, line, n, one, pool } from './pool.ts';

/**
 * `pnpm platte [erste] [Anzahl]`: benannte Szenen und danach ausgeloste ab der angegebenen Nummer.
 * `pnpm platte --fotos <ordner> [bilder-ordner]`: echte Fotos samt Abwandlungen; Bilder entstehen nur auf Wunsch und nie im Repo.
 */
if (process.argv[2] === '--fotos') {
  const dir = resolve(process.argv[3] ?? '.');
  const images = process.argv[4] ? [pathToFileURL(`${resolve(process.argv[4])}/`).href] : [];
  const rows = (await pool(Array.from({ length: PHOTOS.length * PARTS }, (_, i) => () => one<PhotoScore[]>('plate-photos.ts', dir, i, ...images)))).flat();
  if (!rows.length) throw new Error(`Keine der bekannten Aufnahmen (${PHOTOS.map((p) => p.file).join(', ')}) in ${dir}`);
  console.log([
    ...head(['Foto', 'Abwandlung', 'Ecken ab hinten links (mm)', 'selbst geschätzt (mm)', 'Rückfrage oder Vorbehalt', 'Rechenzeit (s)', 'richtig']),
    ...rows.map((s) => line([s.file, s.name, s.off?.map((v) => n(v, 2)).join(' · ') ?? '–', s.estimate === null ? '–' : n(s.estimate, 1), [...s.asked, ...s.doubts, ...(s.turnOk ? [] : ['Rückseite falsch']), ...(s.sheets > 1 ? [`${s.sheets} Blätter`] : [])].join(', ') || '–', n(s.ms / 1000, 1), s.ok ? 'ja' : '**nein**'])),
    `\n${rows.filter((s) => s.ok).length} von ${rows.length} richtig, schlechteste Ecke ${n(Math.max(...rows.filter((s) => s.ok).flatMap((s) => s.off!)), 2)} mm, sicher gemeldet und falsch: ${rows.filter((s) => !s.ok && !s.asked.length && !s.doubts.length).length}.`,
  ].join('\n'));
  process.exit();
}
const first = Number(process.argv[2] ?? 100);
const count = Number(process.argv[3] ?? 30);
const STRANGE = 30;
const BOXED = 30;
const scores = await pool([...SCENES.map((_, i) => i), ...Array.from({ length: count }, (_, i) => SCENES.length + first + i), ...Array.from({ length: STRANGE }, (_, i) => -1 - i), ...Array.from({ length: BOXED }, (_, i) => -1000 - first - i)].map((i) => () => one<PlateScore>('plate-one.ts', i)));
const named = scores.slice(0, SCENES.length);
const drawn = scores.slice(SCENES.length, SCENES.length + count);
const strange = scores.slice(SCENES.length + count, SCENES.length + count + STRANGE);
const boxed = scores.slice(SCENES.length + count + STRANGE);

const mm = (list: readonly (number | null)[]): string => list.map((v) => (v === null ? '–' : n(v, 2))).join(' · ') || '–';
/** Ohne Frage und ohne Vorbehalt ausgegeben: Darauf verlässt sich, wer nicht nachmisst. */
const sure = (list: readonly PlateScore[]): PlateScore[] => list.filter((s) => !s.asked.length && !s.doubts.length);
const summary = (title: string, list: readonly PlateScore[]): string => {
  const trusted = sure(list);
  const worst = trusted.flatMap((s) => s.worst.filter((v) => v !== null));
  const mean = trusted.flatMap((s) => s.mean.filter((v) => v !== null));
  const missing = trusted.flatMap((s) => s.worst.filter((v) => v === null)).length;
  const places = list.reduce((a, s) => ({ found: a.found + s.places.found, expected: a.expected + s.places.expected, invented: a.invented + s.places.invented }), { found: 0, expected: 0, invented: 0 });
  return line([title, String(list.length), String(trusted.length), n(mean.reduce((a, b) => a + b, 0) / Math.max(1, mean.length), 2), `**${n(Math.max(0, ...worst), 2)}**`, `**${worst.filter((v) => v >= 2).length}**`, String(missing), `${places.found}/${places.expected}`, String(places.invented)]);
};
const md = [
  ...head(['Fotos', 'Anzahl', 'ohne Rückfrage', 'Fehler Mittel (mm)', 'schlechteste Ecke (mm)', 'sicher gemeldet, aber ≥ 2 mm', 'Blatt übersehen', 'Plätze gefunden', 'Plätze erfunden']),
  summary('Benannt', named),
  summary(`Ausgelost (${first}–${first + count - 1})`, drawn),
  summary('Fremde Matte oder schlechte Aufnahme', strange),
  summary('Große Kästchen auf dem Blatt', boxed),
  '',
  ...head(['Szene', 'Mittel (mm)', 'schlechteste Ecke (mm)', 'selbst geschätzt (mm)', 'Rückfrage oder Vorbehalt', 'Plätze', 'wie erwartet']),
  ...named.map((s) => line([s.title, mm(s.mean), mm(s.worst), mm(s.estimate), [...s.asked, ...new Set(s.doubts)].join(', ') || '–', s.ruling.trim() || (s.places.expected ? `${s.places.found}/${s.places.expected}` : '–'), s.ok ? 'ja' : '**nein**'])),
  '',
  `Rechenzeit je Foto (sechs zugleich): ${n(scores.reduce((a, s) => a + s.ms, 0) / scores.length / 1000, 1)} s.`,
].join('\n');
console.log(md);
const odd = [...named, ...drawn, ...boxed].filter((s) => !s.ok);
console.log(`\nNicht wie erwartet: ${odd.length}\n${odd.map((s) => JSON.stringify(s)).join('\n')}`);
console.log(`\nFremde Matte:\n${strange.map((s) => `${s.title} | ${[...s.asked, ...s.doubts].join(', ') || 'sicher'} | ${mm(s.worst)}`).join('\n')}`);
const out = new URL('../../.pruefstand/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('platte.md', out), `${md}\n`);
