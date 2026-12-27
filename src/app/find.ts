import type { Label, Lang, Layer } from '../engine/types.ts';
import { labelOf } from './commands.ts';
import type { Command, Context } from './feature.ts';

/** Befehlssuche: findet Befehle, Einstellungen und Ebenen, in beiden Sprachen. */
export interface Hit {
  id: string;
  kind: 'command' | 'setting' | 'layer';
  label: Label;
  command?: Command;
  layer?: Layer;
}

export const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss');

/** 0 heißt kein Treffer. Wortanfang im sichtbaren Namen zählt mehr als Mitte, die andere Sprache weniger als beide. */
function score(words: readonly string[], shown: string, other: string, more: string): number {
  let least = Infinity;
  for (const w of words) {
    const at = (s: string): number => (s.startsWith(w) ? 3 : s.includes(` ${w}`) ? 2 : s.includes(w) ? 1 : 0);
    const s = at(shown) ? at(shown) + 3 : at(other) ? at(other) + 0.5 : at(more) ? 0.25 : 0;
    if (!s) return 0;
    least = Math.min(least, s);
  }
  return least;
}

export function find(query: string, commands: readonly Command[], c: Context): Hit[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const { lang } = c.settings;
  const other: Lang = lang === 'de' ? 'en' : 'de';
  const all: { hit: Hit; more: string }[] = [
    ...commands.filter((x) => x.id !== 'app.search').map((command): { hit: Hit; more: string } => ({ hit: { id: command.id, kind: command.setting ? 'setting' : 'command', label: labelOf(command, c), command }, more: command.words ?? '' })),
    ...(c.mode === 'pro' && words.length ? c.doc.layers.map((layer): { hit: Hit; more: string } => ({ hit: { id: `layer.${layer.id}`, kind: 'layer', label: { de: layer.name, en: layer.name }, layer }, more: 'ebene layer' })) : []),
  ];
  if (!words.length) return all.map((x) => x.hit);
  const kinds = ['command', 'setting', 'layer'];
  return all
    .map(({ hit, more }, i) => ({ hit, i, score: score(words, plain(hit.label[lang]), plain(hit.label[other]), plain(more)) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => kinds.indexOf(a.hit.kind) - kinds.indexOf(b.hit.kind) || Number(b.score >= 4) - Number(a.score >= 4) || a.i - b.i)
    .map((x) => x.hit);
}

/** Zerlegt einen Namen in Stücke, das Gesuchte markiert. */
export function marked(text: string, query: string): { text: string; hit: boolean }[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  // Je Zeichen ein vereinfachtes, damit die Stellen auch bei Umlauten stimmen.
  const chars = [...text];
  const flat = chars.map((ch) => plain(ch));
  const on = chars.map(() => false);
  for (const w of words)
    for (let i = 0; i < chars.length; i++) {
      let [s, k] = ['', i];
      while (k < chars.length && s.length < w.length) s += flat[k++];
      if (s.startsWith(w)) {
        on.fill(true, i, k);
        break;
      }
    }
  const out: { text: string; hit: boolean }[] = [];
  chars.forEach((ch, i) => {
    const last = out.at(-1);
    if (last && last.hit === on[i]) last.text += ch;
    else out.push({ text: ch, hit: on[i]! });
  });
  return out;
}
