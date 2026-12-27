import { describe, expect, it } from 'vitest';
import { bbox, strokeLength } from '../../src/engine/geometry.ts';
import { svgStrokes } from '../../src/engine/svg/index.ts';
import { parsePath, parseTransform, apply } from '../../src/engine/svg/path.ts';
import { readSvg } from '../../src/engine/svg/shapes.ts';
import type { Stroke } from '../../src/engine/types.ts';

const wrap = (body: string, head = 'viewBox="0 0 100 100"'): string => `<svg xmlns="http://www.w3.org/2000/svg" ${head}>${body}</svg>`;
const path = (d: string): Stroke[] => parsePath(d, 0.01, { points: 1e6 });

describe('Pfade', () => {
  it.each([
    ['M0 0L10 0', 10], ['m0,0 10,0 0,10', 20], ['M0 0h10v10h-10z', 40], ['M10-5L.5.5', Math.hypot(9.5, 5.5)],
    ['M0 0A5 5 0 0 1 10 0', 5 * Math.PI], ['M0 0a5 5 0 0110 0', 5 * Math.PI], ['M0 0A1 1 0 0 1 10 0', 5 * Math.PI],
    ['M0 0A5 5 0 1 0 5 5', 7.5 * Math.PI],
    ['M0 0C0 0 10 0 10 0', 10], ['M0 0Q5 0 10 0T20 0', 20],
  ])('%s', (d, length) => expect(path(d).reduce((s, l) => s + strokeLength(l), 0)).toBeCloseTo(length, 1));
  it('behält bei Fehlern alles davor', () => {
    expect(path('M0 0L10 0L5')).toEqual([[[0, 0], [10, 0]]]);
    expect(path('L')).toEqual([]);
    expect(path('M0 0 L1e999 5')).toEqual([]);
  });
  it('verkettet Transformationen in der richtigen Reihenfolge', () => {
    const [x, y] = apply(parseTransform('translate(10 20) rotate(90) scale(2)'), [1, 0]);
    expect([x, y].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([10, 22]);
    expect(apply(parseTransform('rotate(180, 5, 5)'), [0, 0]).map(Math.round)).toEqual([10, 10]);
  });
});

describe('Dateien', () => {
  it('liest Klassen, Vererbung, <use> und display', () => {
    const { shapes } = readSvg(wrap('<style>/* x */ .a{fill:#f00;stroke:none} #b{fill:rgb(0,0,255)}</style><g fill="lime"><rect class="a" width="9" height="9"/><rect id="b" width="9" height="9"/><rect width="9" height="9"/></g><defs><circle id="c" r="4"/></defs><use href="#c" x="50"/><g display="none"><rect width="5" height="5"/></g>'));
    expect(shapes.map((s) => s.fill)).toEqual(['#ff0000', '#0000ff', '#00ff00', '#000000']);
    expect(bbox(shapes[3]!.lines)!.minX).toBeCloseTo(46, 5);
  });
  it('bringt den Inhalt auf die gewünschte Breite', () => {
    const d = svgStrokes(wrap('<rect x="20" y="30" width="40" height="20"/>'), 80, {});
    expect([d.w, d.h]).toEqual([80, 40]);
    expect(bbox(d.groups[0]!.strokes)).toEqual({ minX: 0, minY: 0, maxX: 80, maxY: 40 });
  });
  it('füllt nur, was oben liegt', () => {
    const d = svgStrokes(wrap('<rect width="100" height="100"/><rect x="25" y="25" width="50" height="50" fill="#fff"/>'), 100, { mode: 'fill', angle: 0, spacing: 1, outline: false });
    const total = d.groups[0]!.strokes.reduce((s, l) => s + strokeLength(l), 0);
    expect(total).toBeCloseTo(100 * 100 - 50 * 50, -1);
  });
  it('findet die Mittellinie eines Balkens', () => {
    const d = svgStrokes(wrap('<rect x="0" y="0" width="100" height="4"/>'), 100, { mode: 'centerline' });
    expect(d.groups[0]!.strokes).toHaveLength(1);
    for (const [, y] of d.groups[0]!.strokes[0]!) expect(y).toBeCloseTo(2, 0);
  });
  it('erklärt leere und reine Textdateien', () => {
    expect(() => svgStrokes(wrap('<text>Hallo</text>'), 100, {})).toThrow(/Pfade/);
    expect(() => svgStrokes(wrap(''), 100, {})).toThrow(/nichts/);
  });
});

describe('böse Dateien', () => {
  it.each(['', 'kein xml', '<svg', '<svg><g></svg>', '<html></html>', '<svg><!--', '<svg><path d="M0 0'])('lehnt „%s“ ab', (s) => expect(() => readSvg(s)).toThrow());
  it('lässt Skripte, Bilder und fremdes HTML liegen', () => {
    const { shapes } = readSvg(wrap('<script>alert(1)</script><image href="https://x.example/a.png"/><foreignObject><div><path d="M0 0h1"/></div></foreignObject><rect width="1" height="1" onload="alert(1)"/>'));
    expect(shapes).toHaveLength(1);
  });
  it('sprengt weder Zeit noch Speicher', () => {
    const start = Date.now();
    const bomb = `${Array.from({ length: 12 }, (_, i) => `<g id="g${i}">${`<use href="#g${i + 1}"/>`.repeat(10)}</g>`).join('')}<g id="g12"><rect width="1" height="1"/></g>`;
    expect(() => readSvg(wrap(`${bomb}<use href="#g0"/>`))).toThrow(/umfangreich|nichts/);
    expect(() => readSvg('<svg>'.repeat(200))).toThrow();
    expect(() => readSvg(wrap(`<style>${'a,'.repeat(6000)}b{fill:red}</style>`))).toThrow();
    expect(() => readSvg(wrap(Array.from({ length: 3000 }, () => '<circle r="1e9"/>').join(''), 'viewBox="0 0 1e-9 1e-9"'))).toThrow();
    expect(() => readSvg(wrap(`<path d="M0 0${'C1e9 1e9 -1e9 1e9 0 0'.repeat(500)}"/>`, 'viewBox="0 0 .001 .001"'))).toThrow();
    readSvg(wrap(`<rect width="1" height="1" ${'a'.repeat(1e6)}/><style>${'/*'.repeat(1e5)}</style>`));
    readSvg(wrap(`<!DOCTYPE x [<!ENTITY a "&a;&a;">]><rect width="1" height="1"/>`));
    const thin = svgStrokes(wrap('<rect width=".0001" height="100000"/>'), 200, { mode: 'fill' });
    expect(thin.h).toBeLessThanOrEqual(1000);
    expect(Date.now() - start).toBeLessThan(6000);
  });
  it('macht aus nicht endlichen Zahlen keine Striche', () => {
    expect(() => svgStrokes(wrap('<rect width="NaN" height="1"/><path d="M0 0L5 5" fill="none" stroke="#000" transform="scale(1e308) scale(1e308)"/>'), 100, {})).toThrow(/nichts/);
  });
});
