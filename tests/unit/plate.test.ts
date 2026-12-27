import { beforeAll, describe, expect, it } from 'vitest';
import { newDoc, newPaper } from '../../src/engine/papers.ts';
import { paperFrom, PLATE_QUESTIONS, placeOn, plateImage, type PlateReading, plateUnderlay, readLooseSheet, readPlate, SHEET_DOUBTS, sheetCorners, sheetFromCorners, turnSheet } from '../../src/engine/plate/index.ts';
import { toMat } from '../../src/engine/plate/lens.ts';
import { PLATE } from '../../src/engine/plate/mat.ts';
import { sheetToMat } from '../../src/engine/geometry.ts';
import { placeLayers } from '../../src/engine/plot/document.ts';
import { transformer } from '../../src/engine/geometry.ts';
import type { Rgba } from '../../src/engine/imaging/raster.ts';
import type { Point } from '../../src/engine/types.ts';
import { formEn } from '../support/plate-scenes.ts';
import { photographPlate } from '../support/plate.ts';

const near = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('Umrechnung', () => {
  it('Platte in Matten-mm folgt der Voreinstellung der Suite', () => {
    // Arbeitsfläche 14,8–314,8 × 5,5–305,5, Platte −2,7–332,3 × −19,3–327,2; die Suite zählt von vorn, wir von hinten.
    expect([PLATE.minX, PLATE.minY, PLATE.maxX, PLATE.maxY].map((v) => Math.round(v * 10) / 10)).toEqual([-17.5, -21.7, 317.5, 324.8]);
  });

  it('Gedrehtes Blatt: Striche landen dort, wo das Blatt liegt', () => {
    const paper = { ...newPaper('A5P'), matX: 100, matY: 50, rotation: 90 };
    const layer = { id: 'l', name: '', visible: true, locked: false, transform: { x: 10, y: 20, scale: 1, rotation: 0 }, pen: { color: '#000000', width: 0.5 }, process: 'draw' as const, type: 'path' as const, source: 'drawn' as const, paths: [], width: 1 };
    const doc = { ...newDoc('d', '', paper), layers: [layer] } as unknown as Parameters<typeof placeLayers>[0];
    const [g] = placeLayers(doc, new Map([['l', { groups: [{ strokes: [[[0, 0], [30, 0]]] }] }]]) as unknown as Parameters<typeof placeLayers>[1]);
    const [a, b] = g!.strokes[0]!;
    expect(near(a!, [80, 60])).toBeLessThan(1e-6);
    expect(near(b!, [80, 90])).toBeLessThan(1e-6);
  });

  it('Alle Rückfragen gibt es auf Deutsch und Englisch', () => {
    for (const l of [...Object.values(PLATE_QUESTIONS), ...Object.values(SHEET_DOUBTS)]) {
      expect(l.de.length).toBeGreaterThan(20);
      expect(l.en.length).toBeGreaterThan(20);
      expect(l.en).not.toBe(l.de);
    }
  });
});

describe('Foto mit englischem Formular, quer aufgenommen', () => {
  let image: Rgba;
  let toImage: (p: Point) => Point;
  let r: PlateReading;
  beforeAll(() => {
    ({ image, toImage } = photographPlate({ width: 1300, roll: 90, k1: -0.02, sheets: [{ w: 165, h: 215.9, x: 140, y: 150, rotation: -6, rgb: [242, 240, 234], print: formEn }] }));
    r = readPlate(image);
  });

  it('weiß, wo hinten ist, und kommt mit seinen eigenen Antworten zum selben Ergebnis', () => {
    expect(r).toMatchObject({ ask: [], turn: 3 });
    const again = readPlate(image, { corners: r.corners!, turn: 3 });
    for (const p of [[0, 0], [300, 300]] as Point[]) {
      expect(near(toMat(r.lens!, toImage(p)), p)).toBeLessThan(0.5);
      expect(near(toMat(again.lens!, toImage(p)), p)).toBeLessThan(0.5);
    }
  });

  it('Blatt, Unterlage und Plätze liegen im Dokument deckungsgleich', () => {
    const sheet = r.sheets[0]!;
    const paper = paperFrom(sheet, newPaper());
    expect(paper.ruling).toBe('none');
    // Kein genormtes Format: Es gilt das gemessene Maß, bei diesem Foto (0,3 mm je Pixel) auf wenige Zehntel genau.
    expect(near([paper.w, paper.h], [165, 215.9])).toBeLessThan(0.4);
    const onMat = transformer({ x: paper.matX, y: paper.matY, scale: 1, rotation: paper.rotation });
    const at = (t: Parameters<typeof transformer>[0], p: Point): Point => onMat(transformer(t)(p));
    const under = plateUnderlay('bild', paper);
    // Ein Punkt der Unterlage, in mm ab ihrer Ecke, liegt auf der Matte an seiner wahren Stelle.
    expect(near(at({ ...under, scale: 1 }, [100, 60]), [PLATE.minX + 100, PLATE.minY + 60])).toBeLessThan(1e-6);
    // Auch auf einem Dokument mit ganz anderem Blatt.
    const line = sheet.places.find((p) => p.kind === 'line')!;
    const spot: Point = [line.x, line.baseline!];
    expect(near(at(placeOn(sheet.pose, spot, paper), [0, 0]), sheetToMat(sheet.pose)(spot))).toBeLessThan(1e-6);
    const picture = plateImage(image, r.lens!, 2);
    expect([picture.w, picture.h]).toEqual([670, 693]);
  });

  it('Ecken von Hand: Grobes rastet an der Blattkante ein, Drehen führt im Kreis', () => {
    const sheet = r.sheets[0]!;
    const rough = sheetCorners(r.lens!, sheet).map(([x, y], i): Point => [x + (i % 2 ? 2 : -2) / image.w, y + 2 / image.h]) as Parameters<typeof sheetFromCorners>[2];
    const snapped = sheetFromCorners(image, r.lens!, rough);
    sheet.corners.forEach((c, i) => expect(near(snapped.corners[i]!, c)).toBeLessThan(0.3));
    expect(snapped.places).toHaveLength(5);
    const side = turnSheet(image, r.lens!, sheet, 1);
    expect([side.pose.w, side.pose.h]).toEqual([sheet.pose.h, sheet.pose.w]);
    expect(near([side.pose.matX, side.pose.matY], sheet.corners[1])).toBeLessThan(0.5);
    const back = turnSheet(image, r.lens!, side, 3);
    expect(near([back.pose.matX, back.pose.matY], [sheet.pose.matX, sheet.pose.matY])).toBeLessThan(1e-6);
  });

  it('Nur das Blatt im Bild: Plätze stimmen, die Lage kommt vom Papier', () => {
    const corners = sheetCorners(r.lens!, r.sheets[0]!);
    const loose = readLooseSheet(image, corners, { ...newPaper(), preset: 'custom', w: 165, h: 215.9, matX: 15, matY: 45 })!;
    expect(loose.sheet.pose).toMatchObject({ matX: 15, matY: 45, rotation: 0 });
    expect(loose.sheet.places).toHaveLength(5);
    const lines = loose.sheet.places.filter((p) => p.kind === 'line').map((p) => p.baseline!);
    [45, 61, 121].forEach((y, i) => expect(Math.abs(lines[i]! - y)).toBeLessThan(0.8));
  });
});
