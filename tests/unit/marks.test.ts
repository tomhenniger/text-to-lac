import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, type FontFace, makeFace, V1_METRICS } from '../../src/engine/font/face.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import { layoutText } from '../../src/engine/text/layout.ts';
import { changeText, charIndex, markPen, textChars, wordAt } from '../../src/engine/text/marks.ts';
import type { Glyph, Pen, TextLayer } from '../../src/engine/types.ts';

const R: Pen = { color: '#ff0000', width: 0.5 };
const B: Pen = { color: '#0000ff', width: 1 };
const glyph = (id: string): Glyph => ({ id, advance: 500, position: 'any', source: 'screen', strokes: [[[50, 0], [250, 480], [450, 0]]] });
const face = (keys: string[]): FontFace => makeFace({ id: 't', name: { de: 't', en: 't' }, kind: 'hand', metrics: V1_METRICS, spaceWidth: 280, glyphs: new Map(keys.map((k) => [k, [glyph(k)]])), style: DEFAULT_STYLE });
const abc = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZäöüß.,-!'];
const full = face([...abc, 'sch', 'ch', 'th', 'und']);

/** „Hallo [Oma]r und {Opa}b“: eckig = rot, geschweift = blau. */
function read(marked: string): TextLayer {
  let t = newTextLayer(marked.replace(/[[\]{}]/g, ''), full);
  let at = 0;
  let from = 0;
  for (const c of textChars(marked)) {
    if (c === '[' || c === '{') from = at;
    else if (c === ']' || c === '}') t = markPen(t, from, at, c === ']' ? R : B);
    else at++;
  }
  return t;
}
const show = (t: TextLayer): string => {
  const chars: string[] = textChars(t.text);
  for (const m of [...(t.pens?.marks ?? [])].reverse()) {
    const [open, close] = m.pen.color === R.color ? ['[', ']'] : ['{', '}'];
    chars.splice(m.to, 0, close!);
    chars.splice(m.from, 0, open!);
  }
  return chars.join('');
};

describe('Stellen bleiben an ihren Wörtern', () => {
  it.each([
    // Einfügen
    ['Hallo [Oma] und {Opa}', 'Hallo liebe Oma und Opa', 'Hallo liebe [Oma] und {Opa}'],
    ['[Oma]', 'Omas', '[Omas]'],
    ['[Oma]', 'Oma ruft', '[Oma] ruft'],
    ['[Oma]', 'Uroma', '[Uroma]'],
    ['[H]allo', 'Hiallo', '[H]iallo'],
    ['[liebe Oma]', 'liebe gute Oma', '[liebe gute Oma]'],
    // Löschen
    ['Hallo [Oma] und {Opa}', 'Oma und Opa', '[Oma] und {Opa}'],
    ['Hallo [Oma] und {Opa}', 'Hallo und Opa', 'Hallo und {Opa}'],
    ['Hallo [Oma]', 'Hallo Om', 'Hallo [Om]'],
    ['[Oma]', '', ''],
    // Ersetzen
    ['Hallo [Oma] und {Opa}', 'Servus Mama und Papa', 'Servus [Mama] und {Papa}'],
    ['[H]allo Welt', 'Moin Welt', '[M]oin Welt'],
    ['[der] Hund', 'den roten Hund', '[den] roten Hund'],
    ['Eins [zwei] drei {vier}', 'vier drei', '{vier} drei'],
    // Umlaute, zerlegt eingetippt, und Emoji
    ['[Schöne] {Grüße} 👋 [Jörg]', 'Ganz schöne Grüße 👋 dein Jörg'.normalize('NFD'), 'Ganz [schöne] {Grüße} 👋 dein [Jörg]'],
    ['schö{n}', 'schöner', 'schö{ner}'],
    // Mehrere Zeilen, englisch
    ['Dear [Grandma],\n{love}', 'Dear sweet Grandma,\r\nwith love, Lena', 'Dear sweet [Grandma],\nwith {love}, Lena'],
  ])('%s → %s', (before, after, expected) => {
    const n = changeText(read(before), after);
    expect(show(n)).toBe(expected);
    expect(n.text).toBe(after);
  });
  it('die Schreibmarke entscheidet zwischen gleichen Wörtern', () => {
    expect(show(changeText(read('[Oma]'), 'Oma Oma', 4))).toBe('Oma [Oma]');
    expect(show(changeText(read('[Oma]'), 'Oma Oma', 7))).toBe('[Oma] Oma');
    // Passt sie nicht zur Änderung, zählt der Vergleich.
    expect(show(changeText(read('a [b] c'), 'x a b c', 6))).toBe('x a [b] c');
  });
  it('nimmt von Hand verschobene Zeichen mit', () => {
    const t = { ...read('Hallo Oma'), glyphOverrides: [{ index: 6, char: 'O', dx: 1, dy: 0, variant: null }, { index: 0, char: 'H', dx: 2, dy: 0, variant: null }] };
    expect(changeText(t, 'Na, liebe Oma').glyphOverrides).toEqual([{ index: 10, char: 'O', dx: 1, dy: 0, variant: null }]);
  });
  it('markiert, überschreibt und nimmt zurück', () => {
    const t = markPen(read('[Hallo Oma]'), 3, 7, B);
    expect(show(t)).toBe('[Hal]{lo O}[ma]');
    expect(show(markPen(t, 3, 7, R))).toBe('[Hallo Oma]');
    expect(markPen(t, 0, 99, null).pens).toBeUndefined();
    expect(charIndex('👋 ä'.normalize('NFD'), 5)).toBe(3);
    expect(wordAt('Hallo Oma!', 7)).toEqual({ from: 6, to: 10 });
  });
  it('bleibt auch bei langem Text schnell', () => {
    const word = (i: number): string => `Wort${i % 97}`;
    const long = Array.from({ length: 20_000 }, (_, i) => word(i)).join(' ');
    const t = markPen(newTextLayer(long, full), 60_000, 60_010, R);
    const start = Date.now();
    changeText(t, `Neu ${long.replaceAll('Wort5 ', 'Satz5 ')} Ende`);
    expect(Date.now() - start).toBeLessThan(1500);
  });
});

describe('Stifte im Satz', () => {
  const set = (t: TextLayer, f = full): [string, string][] => layoutText(t, f).glyphs.map((g) => [g.key, g.pen === null ? '' : g.pen.color === R.color ? 'r' : 'b']);
  it('trennt „sch“ an der Stiftgrenze, sonst nicht', () => {
    expect(set(read('schön')).map((g) => g[0])).toEqual(['sch', 'ö', 'n']);
    expect(set(read('[sch]ön'))).toEqual([['sch', 'r'], ['ö', ''], ['n', '']]);
    expect(set(read('[s]chön'))).toEqual([['s', 'r'], ['ch', ''], ['ö', ''], ['n', '']]);
    expect(set(read('[sc]{h}ön'))).toEqual([['s', 'r'], ['c', 'r'], ['h', 'b'], ['ö', ''], ['n', '']]);
    expect(set(read('[u]nd'))).toEqual([['u', 'r'], ['n', ''], ['d', '']]);
    // Kennt die Schrift die Teile nicht, bleibt das Ganze.
    expect(set(read('[s]chön'), face(['sch', 'ö', 'n']))).toEqual([['sch', 'r'], ['ö', ''], ['n', '']]);
  });
  it('verbindet nicht über eine Stiftgrenze', () => {
    const lay = (s: string) => layoutText({ ...read(s), connect: 1 }, full);
    expect(lay('nun').strokes).toHaveLength(1);
    const l = lay('[nu]n');
    expect(l.groups.map((g) => [g.pen, g.strokes.length])).toEqual([[R, 1], [null, 1]]);
    expect(l.strokes).toHaveLength(2);
  });
  it('wechselt je Zeile, Wort und Buchstabe; Markiertes geht vor', () => {
    const auto = (by: 'line' | 'word' | 'letter', s: string, order: 'cycle' | 'random' = 'cycle') => {
      const t = read(s);
      return set({ ...t, pens: { marks: t.pens?.marks ?? [], auto: { by, order, pens: [R, B] } } }).map((g) => g[1]).join('');
    };
    expect(auto('line', 'ab\ncd\nef')).toBe('rrbbrr');
    expect(auto('word', 'ab, cd ef')).toBe('rrrbbrr');
    expect(auto('letter', 'ab cd')).toBe('rbrb');
    expect(auto('word', 'ab [cd] ef')).toBe('rrrrrr');
    expect(auto('letter', 'abcdef', 'random')).toMatch(/^(rb){3}$|^(br){3}$/);
  });
  it('die Automatik ändert keine Form und keine Lage', () => {
    const t = read('schöne Grüße und mehr');
    const strokes = (x: TextLayer) => layoutText(x, full).glyphs.map((g) => g.strokes);
    expect(strokes({ ...t, pens: { marks: [], auto: { by: 'letter', order: 'random', pens: [R, B] } } })).toEqual(strokes(t));
  });
});
