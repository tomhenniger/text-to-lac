import type { Edit } from '../engine/align/align.ts';
import type { AlignInput, AlignResult } from '../engine/align/types.ts';
import type { Rgba } from '../engine/imaging/raster.ts';
import type { Offset, PlotGroup } from '../engine/output/guard.ts';
import type { Frame } from '../engine/output/picture.ts';
import type { LayerDrawing } from '../engine/plot/document.ts';
import type { MeshReport } from '../engine/model3d/mesh.ts';
import type { Target } from '../engine/model3d/own.ts';
import type { Lens } from '../engine/plate/lens.ts';
import type { PlateReading, PlateSheet, Turn } from '../engine/plate/index.ts';
import type { ProofReview } from '../engine/proof/review.ts';
import type { ProofPlan, ProofRequest, ProofSheet } from '../engine/proof/sheet.ts';
import type { ScannedPage } from '../engine/scan/index.ts';
import type { SamplePage } from '../engine/scan/sample.ts';
import type { SampleRequest } from '../engine/template/pdf.ts';
import type { Trial, TrialRequest } from '../engine/font/trial.ts';
import type { SheetRequest } from '../engine/template/sheet.ts';
import type { Quad } from '../engine/trace/sheet.ts';
import type { Layer, Paper, Stroke } from '../engine/types.ts';
import type { Bundle } from '../store/files.ts';

/** Aufträge an den Worker: Eingabe, Ergebnis. Bilder und Schriften holt er sich selbst aus der Datenbank. */
export interface Jobs {
  /** `preview` zeichnet große Modelle grob, solange gedreht wird. */
  draw: [{ layer: Layer; paper: Paper; preview?: boolean; offset?: Offset }, LayerDrawing];
  /** Ausgefüllte Vorlage lesen. */
  scan: [{ file: Blob }, ScannedPage];
  /** Probetext in einer Schrift, wie sie gerade ist, auch ungespeichert; sagt, was ergänzt ist. */
  trial: [TrialRequest, Trial];
  detectSheet: [{ imageId: string }, Quad | null];
  /** Foto der Platte lesen; `corners` und `turn` sind die Antworten auf `PlateReading.ask`. */
  plate: [{ imageId: string; corners?: Quad; turn?: Turn }, PlateReading];
  /** Blatt mit nachgezogenen Ecken (0..1 im Foto) neu lesen; `snap: false` nimmt sie genau so. */
  plateSheet: [{ imageId: string; lens: Lens; corners: Quad; snap?: boolean }, PlateSheet];
  turnSheet: [{ imageId: string; lens: Lens; sheet: PlateSheet; quarter: number }, PlateSheet];
  /** Die Platte entzerrt als PNG, für die Unterlage. */
  plateImage: [{ imageId: string; lens: Lens }, Uint8Array<ArrayBuffer>];
  /** Foto nur vom Blatt, ohne Platte: Plätze darauf, Lage aus dem Papier des Dokuments. */
  looseSheet: [{ imageId: string; corners: Quad; paper: Paper }, { lens: Lens; sheet: PlateSheet } | null];
  palette: [{ imageId: string; count: number }, string[]];
  /** Verkleinertes Bild für Vorschauen, auch wo der Browser das Original nicht zeigt. `full` sind die Pixel des Originals. */
  preview: [{ imageId: string; longest: number }, Rgba & { full: [w: number, h: number] }];
  route: [{ groups: PlotGroup[] }, PlotGroup[]];
  /** `offset` ist der Versatz des Druckers (`printerOffset()`), Pflicht, damit ihn niemand vergisst. */
  lac: [{ groups: PlotGroup[]; offset: Offset }, Uint8Array<ArrayBuffer>];
  png: [{ groups: PlotGroup[]; pxPerMm: number; frame: Frame }, Uint8Array<ArrayBuffer>];
  template: [SheetRequest, Uint8Array<ArrayBuffer>];
  sampleTemplate: [SampleRequest, Uint8Array<ArrayBuffer>];
  /** Linierte Seite der Textprobe lesen. */
  scanSample: [{ file: Blob }, SamplePage];
  /** Textprobe zuordnen; `fonts` sind die Kennungen der Startvorlagen. Der Worker behält den Stand für `alignEdit`. */
  align: [Omit<AlignInput, 'start'> & { fonts: readonly string[]; edits?: readonly Edit[] }, AlignResult];
  /** Eingriff aus der Prüfansicht; `refine` lernt aus Bestätigtem und ordnet alle Wörter neu. */
  alignEdit: [Edit | { type: 'refine' }, AlignResult];
  /** Prüfblatt setzen. `plan` gehört zum Dokument und muss gespeichert werden, ohne ihn lässt sich das Foto nicht auswerten. */
  proofSheet: [Omit<ProofRequest, 'face'> & { fontId: string }, ProofSheet];
  /**
   * Foto des ausgefüllten Prüfblatts auswerten, gegen den heutigen Stand der Schrift. `plans` sind alle gespeicherten
   * Baupläne, `fonts` die Kennungen der Startvorlagen.
   */
  proofReview: [{ file: Blob; plans: readonly ProofPlan[]; fonts: readonly string[] }, { plan: ProofPlan; lines: Stroke[][]; review: ProofReview }];
  /** Projekt, Schrift oder Sicherung lesen und prüfen. Im Worker, weil präparierte Dateien sehr lange rechnen lassen können. */
  readFile: [{ file: Blob }, Bundle];
  /** Prüft, ob sich eine SVG lesen lässt. */
  checkSvg: [{ source: string }, null];
  /** Prüft eine TTF oder OTF. */
  checkFont: [{ data: ArrayBuffer; name: string }, null];
  /** Ecken, Kanten und Kreise eines Modells, an denen ein eigenes Maß auf dem Ansichtenblatt einrastet. */
  dimTargets: [{ assetId: string; zUp: boolean; method: 'first' | 'third' }, Target[]];
  /** Prüft ein Modell (STL, OBJ, 3MF) vor dem Ablegen und nennt Dreiecke und Schäden. */
  checkMesh: [{ data: ArrayBuffer; name: string }, MeshReport];
}
export type JobKind = keyof Jobs;

/** Höchstdauer in Sekunden. */
export const TIME_LIMIT: Record<JobKind, number> = { readFile: 120, checkSvg: 15, checkFont: 15, draw: 60, scan: 90, trial: 20, detectSheet: 20, plate: 60, plateSheet: 20, turnSheet: 20, plateImage: 20, looseSheet: 20, palette: 20, preview: 20, route: 60, lac: 60, png: 60, template: 20, sampleTemplate: 20, scanSample: 90, align: 120, alignEdit: 30, proofSheet: 30, proofReview: 120, checkMesh: 30, dimTargets: 60 };

export type Request = { [K in JobKind]: { id: number; kind: K; input: Jobs[K][0] } }[JobKind];
export type Reply =
  | { id: number; type: 'progress'; done: number }
  | { id: number; type: 'done'; result: unknown }
  | { id: number; type: 'failed'; code: string | null; label: { de: string; en: string }; violations?: unknown };
