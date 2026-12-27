import type { Rgba } from '../imaging/raster.ts';
import type { Quad } from '../trace/sheet.ts';
import type { Label, Paper, Point, Transform, Underlay } from '../types.ts';
import { imager, type Lens, lensFrom, toMat } from './lens.ts';
import { cornerGap, detectPlate, locateCorners, locateGrid, type Turn } from './locate.ts';
import { PLATE } from './mat.ts';
import { type Place, PLACE_SCALE, readPlaces, type Ruling } from './places.ts';
import { findSheets, flatten, type FoundSheet, measure, poseFrom, type SheetPose, turnQuad } from './sheets.ts';
import { sheetToMat } from '../geometry.ts';

export type { Place, Ruling } from './places.ts';
export type { SheetPose } from './sheets.ts';
export type { Turn } from './locate.ts';

export interface PlateSheet extends FoundSheet {
  places: Place[];
  ruling: Ruling | null;
}

/** Was die Oberfläche fragen muss, bevor sie der Lage traut. */
export type PlateQuestion = 'corners' | 'turn' | 'mat';
export const PLATE_QUESTIONS: Record<PlateQuestion, Label> = {
  corners: { de: 'Zieh die vier äußeren Ecken der ganzen Platte nach, vorn samt der schwarzen Griffleiste, nicht die der Klebefläche. Automatisch waren sie nicht sicher zu finden.', en: 'Drag the four outer corners of the whole plate, including the black handle bar at the front, not those of the adhesive area. They could not be found reliably.' },
  turn: { de: 'Wo ist die Rückseite der Platte? Tippe die Kante an, die im Drucker hinten liegt.', en: 'Where is the back of the plate? Tap the edge that faces the rear of the printer.' },
  mat: { de: 'Das Raster der Matte ist nicht zu erkennen. Die Lage stimmt nur ungefähr; prüfe sie mit „Lage einmessen“.', en: 'The mat’s grid is not visible. The position is only approximate; check it with “Calibrate position”.' },
};
export const SHEET_DOUBTS: Record<PlateSheet['doubts'][number], Label> = {
  outline: { de: 'Der Umriss ist nicht eindeutig, vielleicht überlappen sich Blätter. Zieh die Ecken nach.', en: 'The outline is unclear, sheets may overlap. Drag the corners.' },
  edge: { de: 'Wo das Blatt endet, ist nicht sicher zu erkennen. Zieh die Ecken nach.', en: 'It is not clear where the sheet ends. Drag the corners.' },
  accuracy: { de: 'Die Lage ist hier ungenau. Fotografiere gerade von oben oder zieh die Ecken nach.', en: 'The position is imprecise here. Photograph straight from above or drag the corners.' },
};

export interface PlateReading {
  /** Offene Fragen; leer heißt: Die Lage ist sicher. */
  ask: PlateQuestion[];
  /** Plattenecken im Bild (0..1), zum Nachziehen: ab der oberen linken Bildecke im Uhrzeigersinn. */
  corners: Quad | null;
  /** Bildkante, an der die Rückseite der Platte liegt: 0 oben, 1 rechts, 2 unten, 3 links. */
  turn: Turn;
  lens: Lens | null;
  /** Voraussichtliche Abweichung auf der Platte in mm. */
  error: number | null;
  sheets: PlateSheet[];
}

export interface PlateOptions {
  /** Von Hand gesetzte äußere Ecken der ganzen Platte samt Griffleiste im Bild (0..1), reihum im Uhrzeigersinn. */
  corners?: Quad | undefined;
  /** Antwort auf die Frage nach der Rückseite, wie `PlateReading.turn`. Zählt nur, solange der Aufdruck sie nicht eindeutig zeigt. */
  turn?: Turn | undefined;
  onProgress?: (done: number) => void;
}

/** Liest ein Foto der Platte: Lage in Maschinenkoordinaten, Blätter, Linien und Kästchen darauf. */
export function readPlate(img: Rgba, opt: PlateOptions = {}): PlateReading {
  const hand = opt.corners ? fromTopLeft(opt.corners) : null;
  let found = locateGrid(img, hand, opt.turn ?? null);
  let corners = hand;
  if (!found?.gridKnown) {
    corners ??= detectPlate(img).map(fromTopLeft)[0] ?? null;
    // Ein Raster, das nicht zum Umriss passt, gehört zu einer fremden Matte; dann zählen die Ecken.
    if (corners && (!found || cornerGap(found.fit.lens, corners.map(([x, y]) => [x * img.w, y * img.h])) > 6)) found = locateCorners(img, corners, opt.turn ?? null);
  }
  if (!found) return { ask: ['corners'], corners, turn: opt.turn ?? 0, lens: null, error: null, sheets: [] };
  opt.onProgress?.(0.4);
  const { fit, turn } = found;
  const at = imager(fit.lens);
  const outline = fromTopLeft(([[PLATE.minX, PLATE.minY], [PLATE.maxX, PLATE.minY], [PLATE.maxX, PLATE.maxY], [PLATE.minX, PLATE.maxY]] as const).map((p): Point => {
    const q = at([...p]);
    return [q[0] / img.w, q[1] / img.h];
  }) as Quad);
  const ask: PlateQuestion[] = [];
  // Ohne bestätigtes Raster stammt alles aus den Ecken; automatisch gefundene Ecken reichen dafür nicht.
  if (!found.gridKnown) ask.push(opt.corners ? 'mat' : 'corners');
  if (!found.turnKnown) ask.push('turn');
  const sheets = findSheets(img, fit, found.marks, found.gridKnown).map((s) => withPlaces(img, fit.lens, s));
  opt.onProgress?.(1);
  const worst = Math.max(...[[0, 0], [300, 0], [300, 300], [0, 300]].map((p) => fit.errorAt(p as Point)));
  return { ask, corners: outline, turn, lens: fit.lens, error: Math.round(Math.max(0.2, worst * 1.5) * 10) / 10, sheets };
}

const fromTopLeft = (q: Quad): Quad => turnQuad(q, q.reduce((m, p, i) => (p[0] + p[1] < q[m]![0] + q[m]![1] ? i : m), 0));

/** Liest Linien und Kästchen und dreht das Blatt so, dass seine Linien waagerecht liegen. */
function withPlaces(img: Rgba, lens: Lens, sheet: FoundSheet): PlateSheet {
  const printed = readPlaces(sheetImage(img, lens, sheet.pose));
  if (!printed.quarter) return { ...sheet, places: printed.places, ruling: printed.ruling };
  // Oben ist, wo der breitere Rand liegt.
  const [a, b] = [1, 3].map((quarter) => turnSheet(img, lens, sheet, quarter)) as [PlateSheet, PlateSheet];
  return (b.ruling?.rulingTop ?? 0) > (a.ruling?.rulingTop ?? 0) ? b : a;
}

/** Dreht ein Blatt um Vierteldrehungen im Uhrzeigersinn weiter, wenn es auf dem Kopf oder quer gelesen wurde. */
export function turnSheet(img: Rgba, lens: Lens, sheet: FoundSheet, quarter: number): PlateSheet {
  const corners = turnQuad(sheet.corners, quarter);
  const { pose } = poseFrom(corners);
  const { places, ruling } = readPlaces(sheetImage(img, lens, pose));
  return { ...sheet, corners, pose, places, ruling };
}

/** Das Blatt gerade und maßstäblich, `scale` Pixel je mm. */
export function sheetImage(img: Rgba, lens: Lens, pose: SheetPose, scale = PLACE_SCALE): Rgba {
  const map = sheetToMat(pose);
  return flatten(img, lens, Math.round(pose.w * scale), Math.round(pose.h * scale), (x, y) => map([x / scale, y / scale]));
}

/** Blatt mit von Hand gezogenen Ecken (0..1 im Foto); `snap` misst die Kanten in der Nähe nach. */
export function sheetFromCorners(img: Rgba, lens: Lens, corners: Quad, snap = true): PlateSheet {
  const q = corners.map(([x, y]) => toMat(lens, [x * img.w, y * img.h])) as Quad;
  const found = snap ? measure(img, { lens, spread: 1, errorAt: () => 0.5 }, q) : null;
  return withPlaces(img, lens, found ?? { corners: q, pose: poseFrom(q).pose, error: 1.5, doubts: [] });
}

/** Ecken eines Blatts im Foto (0..1), zum Nachziehen. */
export const sheetCorners = (lens: Lens, sheet: FoundSheet): Quad =>
  sheet.corners.map((p): Point => {
    const [x, y] = imager(lens)(p);
    return [x / lens.w, y / lens.h];
  }) as Quad;

/**
 * Foto ohne Platte: nur ein Blatt bekannter Größe. Linien und Kästchen stimmen auf dem Blatt; wo es auf der Matte liegt,
 * weiß das Foto nicht, darum übernimmt die Lage `paper` (Anlegeecke).
 */
export function readLooseSheet(img: Rgba, corners: Quad, paper: Pick<Paper, 'preset' | 'w' | 'h' | 'matX' | 'matY' | 'rotation'>): { lens: Lens; sheet: PlateSheet } | null {
  const { preset, w, h, matX, matY, rotation } = paper;
  const px = corners.map(([x, y]): Point => [x * img.w, y * img.h]) as Quad;
  const side = (i: number): number => Math.hypot(px[i]![0] - px[(i + 1) % 4]![0], px[i]![1] - px[(i + 1) % 4]![1]);
  const own: Quad = [[0, 0], [w, 0], [w, h], [0, h]];
  const wide = side(0) + side(2) > side(1) + side(3);
  const lens = lensFrom(turnQuad(px, wide === w > h ? 0 : 1), own, img.w, img.h);
  if (!lens) return null;
  const pose: SheetPose = { preset, w, h, matX: 0, matY: 0, rotation: 0 };
  const { places, ruling } = readPlaces(sheetImage(img, lens, pose));
  return { lens, sheet: { corners: own, error: 1.5, doubts: [], places, ruling, pose: { ...pose, matX, matY, rotation } } };
}

/** Die Platte von oben, maßstäblich in Matten-mm, als Bild unter dem Entwurf. */
export const plateImage = (img: Rgba, lens: Lens, scale = 4): Rgba =>
  flatten(img, lens, Math.round((PLATE.maxX - PLATE.minX) * scale), Math.round((PLATE.maxY - PLATE.minY) * scale), (x, y) => [PLATE.minX + x / scale, PLATE.minY + y / scale]);

/** Blatt eines Dokuments aus einem gefundenen Blatt. */
export const paperFrom = (s: PlateSheet, old: Paper): Paper => ({
  ...old,
  preset: s.pose.preset,
  w: s.pose.w,
  h: s.pose.h,
  matX: s.pose.matX,
  matY: s.pose.matY,
  rotation: s.pose.rotation,
  ...(s.ruling ?? { ruling: 'none' }),
});

/** Unterlage für das Dokument: das Bild aus `plateImage` liegt deckungsgleich auf der Matte. */
export function plateUnderlay(imageId: string, paper: Paper): Underlay {
  const { x, y, rotation } = onPaper(paper, [PLATE.minX, PLATE.minY], 0);
  return { imageId, x, y, rotation, width: PLATE.maxX - PLATE.minX, opacity: 0.6, visible: true };
}

/** Lage einer Ebene, deren Ursprung auf dem gefundenen Blatt bei `at` liegen soll, auch wenn das Dokument ein anderes Blatt zeigt. */
export function placeOn(sheet: SheetPose, at: Point, paper: Paper): Transform {
  return onPaper(paper, sheetToMat(sheet)(at), sheet.rotation);
}

function onPaper(paper: Paper, mat: Point, rotation: number): Transform {
  const a = (-paper.rotation * Math.PI) / 180;
  const [dx, dy] = [mat[0] - paper.matX, mat[1] - paper.matY];
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a), scale: 1, rotation: rotation - paper.rotation };
}
