import { describe, expect, it } from 'vitest';
import { calibrationSheet, crossAt, measuredOffset } from '../../src/engine/calibration.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { bbox, inverseTransformer, sheetToMat } from '../../src/engine/geometry.ts';
import { applyOffset, clipToMachine, ExportBlockedError, findViolations, type PlotGroup, shiftIntoMachine } from '../../src/engine/output/guard.ts';
import { buildLac } from '../../src/engine/output/lac.ts';
import { fillOccasion, letterDate, OCCASIONS, occasionPaper, reachableFields } from '../../src/engine/occasions.ts';
import { newDoc, newPaper, PAPERS } from '../../src/engine/papers.ts';
import { alignShift, frameText, layerBox, pageText, placePaper, pointText, snap, snapLines, writableArea } from '../../src/engine/place.ts';
import { drawLayer, inkWidth, layoutLayer, placeLayers, type Sources } from '../../src/engine/plot/document.ts';
import { readableSize } from '../../src/engine/text/frame.ts';
import type { Lang, Layer, LayerBase, Paper, Pen, TextLayer, Transform } from '../../src/engine/types.ts';

const pen: Pen = { color: '#000000', width: 0.5, kind: 'fine' };
const base = (id: string, transform: Transform): LayerBase => ({ id, name: id, visible: true, locked: false, transform, pen, process: 'draw' });
const fonts = await Promise.all(['EMSAllure', 'HersheySans1', 'EMSFelix'].map((id) => loadBuiltinFont(id)!));
const face = fonts[0]!;
const source = (f = face): Sources => ({ font: () => f, image: () => undefined, asset: () => undefined });

const WORD = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft';
const TEXTS: Record<string, string> = {
  kurz: 'Ja',
  'eine Zeile': 'Alles Gute zum Geburtstag!',
  Umlaute: 'Äpfel, Öl, Übung\nÄÖÜ gjpqy',
  'langes Wort': WORD,
  englisch: 'Dear Jane,\n\nThank you for the lovely days at your place. We think of them often.\n\nLove, John',
  lang: 'Liebe Erika, vielen Dank für die schönen Tage bei euch. '.repeat(12),
  'viel zu lang': 'Liebe Erika, vielen Dank für die schönen Tage bei euch. '.repeat(120),
};

describe('Einpassen', () => {
  const paper = newPaper('A4P');
  const lined: Paper = { ...paper, ruling: 'lined', rulingSpacing: 9 };
  it.each(Object.entries(TEXTS))('%s ragt nie über den Rahmen', (_, text) => {
    for (const f of fonts)
      for (const [w, h] of [[80, 60], [160, 25], [30, 90]] as const)
        for (const p of [paper, lined])
          for (const align of ['left', 'right'] as const) {
            const { content, transform } = frameText(text, f, p, { minX: 30, minY: 70, maxX: 30 + w, maxY: 70 + h }, true, { align, frame: { align: align === 'left' ? 'top' : 'middle' } });
            const layer = { ...base('t', transform), ...content, connect: 0.5 } as LayerBase & TextLayer;
            const d = drawLayer(layer, p, source(f));
            const b = bbox(d.groups.flatMap((g) => g.strokes));
            if (!b) {
              expect(d.frame!.cut).toBeGreaterThan(0);
              continue;
            }
            const e = pen.width / 2 - 1e-6;
            expect(Math.min(b.minX - e, b.minY - e, w - e - b.maxX, h - e - b.maxY)).toBeGreaterThanOrEqual(0);
            expect(d.frame!.size).toBeGreaterThanOrEqual(readableSize(pen.width));
            expect(d.frame!.overflow).toBe(d.frame!.cut > 0);
          }
  });
  const fit = (text: string, w: number, h: number, over: Partial<LayerBase & TextLayer> = {}, p = paper) => {
    const { content, transform } = frameText(text, face, p, { minX: 30, minY: 70, maxX: 30 + w, maxY: 70 + h }, true, { frame: { maxSize: 60 } });
    const layer = { ...base('t', transform), ...content, ...over } as LayerBase & TextLayer;
    return { layer, ...drawLayer(layer, p, source()) };
  };
  it('füllt den Rahmen in Breite oder Höhe', () => {
    for (const t of ['kurz', 'eine Zeile', 'englisch', 'lang']) {
      const d = fit(TEXTS[t]!, 120, 80);
      const b = bbox(d.groups.flatMap((g) => g.strokes))!;
      expect(Math.max((b.maxX - b.minX) / 120, (b.maxY - b.minY) / 80)).toBeGreaterThan(0.75);
      expect(d.frame!.cut).toBe(0);
    }
  });
  it('macht ein langes Wort erst kleiner und teilt es nur, wenn es sonst unlesbar wäre', () => {
    const whole = fit(WORD, 150, 40);
    expect(bbox(whole.groups.flatMap((g) => g.strokes))!.maxY).toBeLessThan(20);
    const split = fit(WORD, 40, 60);
    expect(split.frame).toMatchObject({ cut: 0, overflow: false });
    expect(split.frame!.size).toBeGreaterThanOrEqual(2);
  });
  it('zerteilt neben einem zu langen Wort kein anderes', () => {
    const { layer, frame } = fit(`Hallo ${WORD} Geburtstag`, 40, 90);
    expect(frame!.cut).toBe(0);
    const { glyphs } = layoutLayer(layer, face, paper);
    const line = (from: number, n: number): number => new Set(glyphs.filter((g) => g.index >= from && g.index < from + n).map((g) => g.line)).size;
    expect([line(0, 5), line(6 + WORD.length + 1, 10)]).toEqual([1, 1]);
  });
  it('hält Zeilen ganz, solange sie lesbar bleiben', () => {
    const lines = (w: number, keepLines: boolean): number => {
      const { layer } = fit('Erika Mustermann\nMusterstraße 12\n12345 Musterstadt', w, 50, {});
      return layoutLayer({ ...layer, frame: { ...layer.frame!, keepLines } }, face, paper).lines.length;
    };
    expect([lines(80, false) > 3, lines(80, true), lines(20, true) > 3]).toEqual([true, 3, true]);
  });
  it('lässt weg und meldet, was selbst klein nicht passt', () => {
    const d = fit(TEXTS['viel zu lang']!, 60, 30);
    expect(d.frame).toMatchObject({ overflow: true, size: 2 });
    expect(d.frame!.cut).toBeGreaterThan(1000);
  });
  it('sitzt auf den Linien und rechnet Strichstärke, Kontur und Größe der Ebene mit', () => {
    const d = fit('Liebe Oma,\nalles Gute', 120, 60, {}, lined);
    expect(d.frame!.size).toBeLessThanOrEqual(lined.rulingSpacing * 0.65);
    const fat = { lineWidth: 2, second: { kind: 'outline' as const, pen: { ...pen, width: 1 }, dx: 0, dy: 0, distance: 1 }, transform: { x: 30, y: 70, scale: 2, rotation: 0 } };
    const o = fit('Alles Gute', 60, 30, fat);
    expect(inkWidth(o.layer)).toBe(3);
    const b = bbox(o.groups.flatMap((g) => g.strokes))!;
    // Konturstift 1 mm auf dem Papier, in der doppelt großen Ebene also 0,5 mm.
    expect(Math.min(b.minX, b.minY, 60 - b.maxX, 30 - b.maxY)).toBeGreaterThanOrEqual(0.25 - 0.02);
  });
  it('ohne Einpassen bleibt die Größe, Überlauf wird gemeldet', () => {
    const { content, transform } = frameText(TEXTS.lang!, face, paper, { minX: 30, minY: 70, maxX: 90, maxY: 90 }, false);
    const d = drawLayer({ ...base('t', transform), ...content }, paper, source());
    expect(d.frame).toEqual({ size: content.size, overflow: true, cut: 0 });
  });
});

describe('Blatt und Ränder', () => {
  it.each(PAPERS.map((p) => p.id))('%s: lostippen ergibt Text, den der Drucker erreicht', (id) => {
    for (const ruling of ['none', 'lined'] as const) {
      const paper: Paper = { ...newPaper(id), ruling };
      const { content, transform } = pageText('Liebe Oma,\nich wünsche dir alles Gute zum Geburtstag! Bis bald.', face, paper);
      const layer: Layer = { ...base('t', transform), ...content };
      const d = drawLayer(layer, paper, source());
      expect(findViolations(placeLayers({ ...newDoc('d', '', paper), layers: [layer] }, new Map([['t', d]])))).toEqual([]);
      const b = layerBox(transform, d)!;
      expect(b.minX).toBeGreaterThan(0);
      expect(b.maxX).toBeLessThan(paper.w);
      if (ruling === 'lined') for (const l of drawLayer({ ...layer, variation: { ...content.variation, baseline: 0, drift: 0, rotation: 0 } }, paper, source()).groups) expect(l.strokes.length).toBeGreaterThan(0);
    }
  });
  it('A4 hat DIN-Ränder, oben begrenzt der Drucker', () => {
    expect(writableArea(newPaper('A4P'))).toEqual({ minX: 25, minY: 43.5, maxX: 190, maxY: 277 });
    const down = placePaper(newPaper('Letter'), { h: 'start', v: 'end' });
    expect([down.matX, down.matY]).toEqual([0, 300 - 279.4]);
    expect(writableArea(down).minY).toBe(25.4);
  });
  // Solche Lagen kommen aus dem Plattenfoto.
  it.each([1, -7, 45, 90, 180, 270])('um %s° gedrehtes Blatt: Der Text bleibt auf dem Blatt und erreichbar', (rotation) => {
    const mid = sheetToMat({ matX: 0, matY: 0, rotation })([105, 148.5]);
    const paper: Paper = { ...newPaper('A4P'), rotation, matX: 165 - mid[0], matY: 165 - mid[1] };
    const area = writableArea(paper);
    expect((area.maxX - area.minX) * (area.maxY - area.minY)).toBeGreaterThan(210 * 297 * 0.3);
    const { content, transform } = pageText('Liebe Oma,\nich wünsche dir alles Gute zum Geburtstag! Bis bald.', face, paper);
    const layer: Layer = { ...base('t', transform), ...content };
    expect(findViolations(placeLayers({ ...newDoc('d', '', paper), layers: [layer] }, new Map([['t', drawLayer(layer, paper, source())]])))).toEqual([]);
  });
  it('Anlegen richtet ein schiefes Blatt gerade aus, eine Vierteldrehung bleibt', () => {
    expect(placePaper({ ...newPaper('A5P'), rotation: 3 }, { h: 'start', v: 'start' })).toMatchObject({ rotation: 0, matX: 0, matY: 0 });
    const turned = placePaper({ ...newPaper('A5P'), rotation: 91 }, { h: 'start', v: 'start' });
    expect(turned.rotation).toBe(90);
    expect(turned.matX).toBeCloseTo(210, 6);
    expect(turned.matY).toBeCloseTo(0, 6);
  });
  it('Klick setzt die Schreibstelle, der Text läuft bis zum rechten Rand', () => {
    const p = pointText('Hallo', face, newPaper('A4P'), [60, 100]);
    expect(p.transform).toMatchObject({ x: 60, y: 100 });
    expect(p.content.width).toBe(130);
  });
});

describe('Ausrichten', () => {
  const area = { minX: 10, minY: 10, maxX: 110, maxY: 210 };
  const box = { minX: 40, minY: 40, maxX: 60, maxY: 50 };
  it('kennt neun Felder', () => {
    const sides = ['start', 'center', 'end'] as const;
    expect(sides.map((h) => alignShift(box, area, { h, v: 'start' })[0] + box.minX)).toEqual([10, 50, 90]);
    expect(sides.map((v) => alignShift(box, area, { h: 'start', v })[1] + box.minY)).toEqual([10, 105, 200]);
  });
  it('rastet an Rand, Mitte, Linien und Ebenen ein, aber nur in der Nähe', () => {
    const paper: Paper = { ...newPaper('A5P'), ruling: 'lined', rulingSpacing: 10, rulingTop: 20 };
    const lines = snapLines(paper, [{ minX: 30, minY: 100, maxX: 70, maxY: 120 }]);
    expect(snap({ minX: 29, minY: 150, maxX: 55, maxY: 156 }, lines, 2, 159)).toEqual({ dx: 1, dy: 1, x: { at: 30, from: 'layer' }, y: { at: 160, from: 'ruling' } });
    expect(snap({ minX: 64, minY: 63, maxX: 85, maxY: 67 }, lines, 1, 65)).toMatchObject({ dx: -0.5, dy: 0, x: { from: 'center' }, y: null });
  });
});

describe('Anlässe', () => {
  it.each(OCCASIONS.map((o) => o.id))('%s: Felder liegen auf dem Blatt, überschneiden sich nicht und passen in beiden Sprachen', (id) => {
    const o = OCCASIONS.find((x) => x.id === id)!;
    const paper = occasionPaper(o);
    expect(PAPERS.some((p) => p.id === o.paper)).toBe(true);
    const ok = reachableFields(o, paper);
    // Nur Etikettenbögen haben oben Plätze, die der Stift nicht erreicht.
    if (!id.startsWith('labels')) expect(ok.size).toBe(o.fields.length);
    for (const a of o.fields) {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= paper.w && a.y + a.h <= paper.h).toBe(true);
      for (const b of o.fields) if (a !== b) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }
    for (const lang of ['de', 'en'] as Lang[]) {
      const values = Object.fromEntries(o.fields.filter((f) => ok.has(f.id)).map((f) => [f.id, f.sample[lang]]));
      const layers: Layer[] = fillOccasion(o, values, face, paper).map((p) => ({ ...base(p.field.id, p.transform), ...p.content }));
      expect(layers).toHaveLength(ok.size);
      const drawings = new Map(layers.map((l) => [l.id, drawLayer(l, paper, source())]));
      for (const [k, d] of drawings) expect([k, d.frame!.cut, d.missing]).toEqual([k, 0, []]);
      // Anschriften stehen Zeile für Zeile so da, wie man sie schreibt.
      for (const l of layers) if (l.type === 'text' && l.frame!.keepLines) expect([l.id, layoutLayer(l, face, paper).lines.length]).toEqual([l.id, l.text.split('\n').length]);
      expect(findViolations(placeLayers({ ...newDoc('d', '', paper), layers }, drawings))).toEqual([]);
    }
  });
  it('gefalteter Brief zeigt die Anschrift im Fenster des Umschlags', () => {
    const to = OCCASIONS.find((o) => o.id === 'letter-din')!.fields.find((f) => f.id === 'to')!;
    // Fenster 90 × 45, 20 von links, 15 von unten; das Blatt ist bei 105 mm gefaltet und liegt unten an.
    expect([to.x >= 20, to.x + to.w <= 110, to.y >= 105 - 15 - 45, to.y + to.h <= 105 - 15 + 1e-9]).toEqual([true, true, true, true]);
  });
  it('lässt leere Felder weg und schreibt das Datum der Sprache', () => {
    expect(fillOccasion(OCCASIONS[0]!, { to: ' ', body: 'Hallo', fremd: 'x' }, face).map((f) => f.field.id)).toEqual(['body']);
    const d = new Date(2026, 11, 27);
    expect([letterDate(d, 'de'), letterDate(d, 'en')]).toEqual(['27. Dezember 2026', 'December 27, 2026']);
  });
});

describe('Lage einmessen', () => {
  const paper = newPaper('A4P');
  /** Drucker, der alles 2 mm zu weit rechts und 1 mm zu weit oben zeichnet. */
  const printed = (groups: PlotGroup[]): PlotGroup[] => applyOffset(groups, { dx: 2, dy: -1 });
  const measure = (groups: PlotGroup[]) => {
    const b = bbox(groups[0]!.strokes)!;
    return { left: (b.minX + b.maxX) / 2 - paper.matX, top: (b.minY + b.maxY) / 2 - paper.matY };
  };
  it('rechnet Fehler in den Versatz um: 2 mm zu weit rechts, 1 mm zu hoch → −2 / +1', () => {
    expect(crossAt(paper)).toEqual([40, 60]);
    const sheet = calibrationSheet(paper, pen);
    expect(() => buildLac(sheet)).not.toThrow();
    const measured = measure(printed(sheet));
    expect(measured).toEqual({ left: 42, top: 59 });
    const offset = measuredOffset(paper, measured);
    expect(offset).toEqual({ dx: -2, dy: 1 });
    // Mit dem Versatz landet das Kreuz auf der Sollstelle, ein zweites Einmessen ändert nichts mehr.
    const again = measure(printed(applyOffset(sheet, offset)));
    expect(again).toEqual({ left: 40, top: 60 });
    expect(measuredOffset(paper, again, offset)).toEqual(offset);
    expect(measuredOffset(paper, { left: 40.5, top: 60 }, offset)).toEqual({ dx: -2.5, dy: 1 });
    expect(() => measuredOffset(paper, { left: 70, top: 60 })).toThrow('20 mm');
    expect(() => measuredOffset(paper, { left: NaN, top: 60 })).toThrow();
  });
  it.each([90, 180, -4])('misst auch auf einem um %s° gedrehten Blatt', (rotation) => {
    const turned = { ...placePaper({ ...paper, rotation }, { h: 'center', v: 'end' }), ...(rotation % 90 ? { rotation } : {}) };
    const b = bbox(printed(calibrationSheet(turned, pen))[0]!.strokes)!;
    const [left, top] = inverseTransformer({ x: turned.matX, y: turned.matY, scale: 1, rotation: turned.rotation })([(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]);
    const offset = measuredOffset(turned, { left, top });
    expect(offset.dx).toBeCloseTo(-2, 2);
    expect(offset.dy).toBeCloseTo(1, 2);
  });
  it('die Sperre prüft, wo wirklich gezeichnet wird', () => {
    const g: PlotGroup = { layerId: 'a', name: 'a', color: '#000000', penWidth: 0.5, process: 'draw', strokes: [[[1, 100], [50, 100]]] };
    const left = { dx: -2, dy: 0 };
    expect(() => buildLac([g])).not.toThrow();
    expect(() => buildLac([g], null, left)).toThrow(ExportBlockedError);
    expect(findViolations([g], left)).toMatchObject([{ shift: [1, 0], area: { minX: 2 } }]);
    expect(() => buildLac(shiftIntoMachine([g], left)!, null, left)).not.toThrow();
    expect(clipToMachine([g], left)[0]!.strokes[0]![0]).toEqual([2, 100]);
    // Umgekehrt darf hinein, was erst der Versatz in den Bereich bringt.
    const high = { ...g, strokes: [[[10, 44.5], [50, 44.5]]] as PlotGroup['strokes'] };
    expect(() => buildLac([high])).toThrow(ExportBlockedError);
    expect(() => buildLac([high], null, { dx: 0, dy: 1 })).not.toThrow();
    expect(new TextDecoder().decode(buildLac([g], null, { dx: 5, dy: 1 }))).toContain('1 0 0 1 30.5 101');
  });
});
