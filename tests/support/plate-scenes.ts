import { rngAt } from '../../src/engine/rng.ts';
import type { Rgb } from '../../src/engine/template/sheet.ts';
import type { Quad } from '../../src/engine/trace/sheet.ts';
import type { PlateQuestion } from '../../src/engine/plate/index.ts';
import { type PaperPrint, type PlateShot, rect, rule, ruled, type SheetPose, squared } from './plate.ts';

/** Erwartete Plätze: Kästchen und Linien in Blatt-mm (x, y, w, h; bei Linien h = 0). */
export interface Expected {
  boxes: [number, number, number, number][];
  lines: [number, number, number][];
}
export interface Scene {
  id: string;
  title: string;
  shot: PlateShot;
  /** Fragen, die kommen müssen; ohne Angabe muss die Lage ohne Nachfrage stimmen. */
  ask?: PlateQuestion[];
  /** Blätter, die mit einem Vorbehalt gemeldet werden müssen, weil sie nicht zu vermessen sind. */
  doubtful?: boolean;
  /** Plattenecken von Hand gesetzt: Fehler je Ecke in mm, oder aus Versehen die Ecken der Klebefläche. */
  byHand?: number | 'adhesive';
  expected?: (Expected | null)[];
  ruling?: ([ruling: 'lined' | 'grid', spacing: number, top: number] | null)[];
}

const WHITE: Rgb = [242, 240, 234];
const a4 = (x: number, y: number, rotation: number, more: Partial<SheetPose> = {}): SheetPose => ({ w: 210, h: 297, x, y, rotation, rgb: WHITE, wave: 1, ...more });
const NONE: Expected = { boxes: [], lines: [] };

/** Formular mit Titel, Schreiblinien, beschrifteten Kästchen, Ankreuzfeldern und einer Tabelle. */
export const formDe: PaperPrint = {
  texts: [
    { x: 20, y: 25, size: 6, text: 'Anmeldung' },
    { x: 20, y: 45, size: 3, text: 'Name' },
    { x: 20, y: 60, size: 3, text: 'Straße' },
    { x: 20, y: 75, size: 3, text: 'Ort' },
    { x: 22, y: 94, size: 2.2, text: 'Geburtsdatum' },
    { x: 107, y: 94, size: 2.2, text: 'Telefon' },
    { x: 29, y: 124, size: 3, text: 'Ich komme gern' },
    { x: 29, y: 134, size: 3, text: 'Ich kann leider nicht' },
    { x: 20, y: 230, size: 3, text: 'Mit freundlichen Grüßen aus der Schule, bitte bis Freitag zurückgeben.' },
    { x: 122, y: 255, size: 2.5, text: 'Unterschrift' },
  ],
  lines: [rule(20, 27, 45), rule(40, 46, 140), rule(40, 61, 140), rule(40, 76, 140, 1.4), ...rect(20, 90, 80, 14), ...rect(105, 90, 75, 14), ...rect(20, 120, 5, 5), ...rect(20, 130, 5, 5), ...rect(20, 150, 160, 48), rule(20, 162, 160), rule(20, 174, 160), rule(20, 186, 160), { a: [100, 150], b: [100, 198], width: 0.3, rgb: [70, 70, 70] }, rule(120, 250, 60)],
};
const formExpected: Expected = {
  lines: [[40, 46, 140], [40, 61, 140], [40, 76, 140], [120, 250, 60]],
  boxes: [[20, 90, 80, 14], [105, 90, 75, 14], [20, 120, 5, 5], [20, 130, 5, 5], ...[150, 162, 174, 186].flatMap((y): [number, number, number, number][] => [[20, y, 80, 12], [100, y, 80, 12]])],
};
export const formEn: PaperPrint = {
  texts: [
    { x: 18, y: 24, size: 5, text: 'Permission slip' },
    { x: 18, y: 44, size: 3, text: 'Child' },
    { x: 18, y: 60, size: 3, text: 'Phone' },
    { x: 27, y: 84, size: 3, text: 'May go on the trip' },
    { x: 18, y: 120, size: 2.5, text: 'Signature' },
  ],
  lines: [rule(35, 45, 110), rule(35, 61, 110), ...rect(18, 80, 5, 5), ...rect(18, 95, 127, 18), rule(40, 121, 105)],
};
const formEnExpected: Expected = { lines: [[35, 45, 110], [35, 61, 110], [40, 121, 105]], boxes: [[18, 80, 5, 5], [18, 95, 127, 18]] };

/** Voller Textblock mit gleichmäßigem Zeilenabstand, die Verwechslungsgefahr für Liniatur. */
const letter: PaperPrint = {
  texts: Array.from({ length: 30 }, (_, i) => ({ x: 20, y: 35 + i * 7, size: 2.8, text: ['Mit diesem Schreiben laden wir Sie herzlich zu unserem Sommerfest ein, das in', 'The quick brown fox jumps over the lazy dog while seven quiet zebras watch us', 'diesem Jahr am ersten Samstag im Juli stattfindet. Für Essen und Getränke ist'][i % 3]! })),
};

/** Graubraunes Sofa, wie auf den echten Fotos. */
const SOFA = { desk: [138, 120, 100] as Rgb, weave: { kind: 'cloth', amount: 24 }, light: [0.95, 0.9, 1, 1], eye: [150, 175, 640], view: 0.38, k1: -0.015 } satisfies Partial<PlateShot>;

export const SCENES: Scene[] = [
  { id: 'gerade', title: 'A4 weiß, gerade von oben', shot: { sheets: [a4(110, 150, 0, { wave: 0 })] }, expected: [NONE] },
  { id: 'gedreht', title: 'A4 um 7° gedreht, Tonne 3 %, Schatten', shot: { sheets: [a4(140, 152, 7)], k1: -0.03, k2: 0.01, shadow: { x: 70, y: 240, r: 60, dim: 0.5 } }, expected: [NONE] },
  { id: 'schraeg', title: 'A4 schräg fotografiert, Kissen 2 %, gewellt 2 mm', shot: { sheets: [a4(120, 150, -4, { wave: 2 })], eye: [230, 300, 520], view: 0.42, k1: 0.02, roll: -6 }, expected: [NONE] },
  { id: 'steil', title: 'Sehr schräg von vorn, 12 % näher', shot: { sheets: [a4(110, 150, 2)], eye: [150, 430, 520], view: 0.4, k1: -0.02 }, expected: [NONE] },
  { id: 'kopf', title: 'Foto auf dem Kopf', shot: { sheets: [a4(115, 150, 3)], roll: 180, k1: -0.02 }, expected: [NONE] },
  { id: 'quer', title: 'Foto quer', shot: { sheets: [a4(115, 150, -3)], roll: 90, eye: [150, 160, 690], k1: -0.02 }, expected: [NONE] },
  { id: 'holz', title: 'Dunkler Holztisch, Schatten über der Plattenkante', shot: { sheets: [a4(150, 150, -5)], desk: [120, 92, 66], shadow: { x: 20, y: 20, r: 70, dim: 0.5 }, k1: -0.02 }, expected: [NONE] },
  { id: 'letter', title: 'US Letter, 3° gedreht, gelbes Licht', shot: { sheets: [a4(120, 150, 3, { w: 215.9, h: 279.4, rgb: [240, 222, 178] })], k1: -0.025 }, expected: [NONE] },
  { id: 'rot', title: 'Rotes Papier A5', shot: { sheets: [a4(130, 140, -12, { w: 148, h: 210, rgb: [176, 42, 40] })], k1: -0.02 }, expected: [NONE] },
  { id: 'blau', title: 'Dunkelblaues Papier A5', shot: { sheets: [a4(150, 150, 5, { w: 148, h: 210, rgb: [38, 58, 118] })], k1: 0.02 }, expected: [NONE] },
  { id: 'mehrere', title: 'Vier Blätter: A5, zwei Postkarten, Umschlag', shot: { sheets: [a4(82, 110, 4, { w: 148, h: 210 }), a4(228, 80, -8, { w: 105, h: 148, rgb: [120, 170, 90] }), a4(235, 230, 12, { w: 105, h: 105, rgb: [230, 190, 60] }), a4(82, 262, -2, { w: 162, h: 50 })], k1: -0.025 }, expected: [NONE, NONE, NONE, NONE] },
  { id: 'spiegelung', title: 'Lampe spiegelt sich auf der Folie', shot: { sheets: [a4(110, 150, 2)], glare: { x: 262, y: 110, r: 90, add: 70 }, k1: -0.02 }, expected: [NONE] },
  { id: 'dunkel', title: 'Dunkel und verrauscht', shot: { sheets: [a4(115, 148, -5)], light: [0.5, 0.42, 0.35, 0.45], noise: 6, blur: 1.4, k1: -0.02 }, expected: [NONE] },
  { id: 'gross', title: '12 Megapixel', shot: { sheets: [a4(115, 148, -5)], width: 3000, k1: -0.02 }, expected: [NONE] },
  { id: 'formular', title: 'Formular A4, schief, Lichtverlauf', shot: { sheets: [a4(112, 150, 4, { print: formDe })], light: [1, 0.7, 0.55, 0.8], k1: -0.02 }, expected: [formExpected] },
  { id: 'karte', title: 'Paketkarte mit großem Kästchen neben liniertem A5', shot: { width: 1300, k1: -0.02, sheets: [{ w: 148, h: 210, x: 85, y: 118, rotation: -3.2, rgb: WHITE, print: ruled(148, 210, 9.5, 30) }, { w: 105, h: 148, x: 232, y: 105, rotation: 2.4, rgb: WHITE, print: { lines: [...rect(12, 34, 81, 13), ...rect(12, 78, 81, 50)] } }] }, expected: [NONE, { lines: [], boxes: [[12, 34, 81, 13], [12, 78, 81, 50]] }], ruling: [['lined', 9.5, 30], null] },
  { id: 'form-en', title: 'Formular US Half Letter, Schatten quer darüber', shot: { sheets: [a4(140, 150, -6, { w: 165, h: 215.9, print: formEn })], shadow: { x: 190, y: 160, r: 60, dim: 0.5 }, k1: 0.02 }, expected: [formEnExpected] },
  { id: 'brief', title: 'Eng bedruckter Brief: Textzeilen sind keine Linien', shot: { sheets: [a4(112, 150, 2, { print: letter })], k1: -0.02 }, expected: [NONE] },
  { id: 'liniert', title: 'Liniert 9 mm, gewellt', shot: { sheets: [a4(112, 150, -3, { wave: 1.5, print: ruled(210, 297, 9, 28) })], light: [1, 0.75, 0.6, 0.85], k1: -0.02 }, expected: [NONE], ruling: [['lined', 9, 28]] },
  { id: 'liniert-quer', title: 'Liniert, quer auf der Matte', shot: { sheets: [a4(150, 110, -87, { print: ruled(210, 297, 8.5, 25) })], k1: -0.02 }, expected: [NONE], ruling: [['lined', 8.5, 25]] },
  { id: 'kariert', title: 'Kariert 5 mm', shot: { sheets: [a4(112, 150, 5, { print: squared(210, 297, 5) })], light: [0.8, 1, 0.9, 0.7], k1: -0.02 }, expected: [NONE], ruling: [['grid', 5, 5]] },
  { id: 'falz', title: 'Leerer Brief mit zwei Falzen und Schattenkante', shot: { sheets: [a4(112, 150, 3, { print: { lines: [{ a: [0, 99], b: [210, 99], width: 0.5, rgb: [205, 205, 205] }, { a: [0, 198], b: [210, 198], width: 0.5, rgb: [205, 205, 205] }] } })], shadow: { x: 60, y: 60, r: 90, dim: 0.45 } }, expected: [NONE] },
  { id: 'hand', title: 'Dunkler Tisch, Ecken von Hand (4 mm daneben)', shot: { sheets: [a4(112, 150, 3)], desk: [34, 30, 28], k1: -0.02 }, byHand: 4, expected: [NONE] },
  { id: 'fremd', title: 'Matte ohne Raster und Aufdruck', shot: { sheets: [a4(112, 150, 3)], look: { marks: 'none', labels: false } }, ask: ['corners', 'turn'] },
  { id: 'raster-10', title: 'Fremde Matte, Raster 12,7 mm', shot: { sheets: [a4(112, 150, 3)], look: { pitch: 12.7, labels: false } }, ask: ['corners', 'turn'] },
  { id: 'gitter', title: 'Durchgezogenes Raster statt Kreuzen', shot: { sheets: [a4(112, 150, 3)], look: { marks: 'lines' }, k1: -0.02 }, expected: [NONE] },
  { id: 'verdeckt', title: 'Platte und Blatt links abgeschnitten', shot: { sheets: [a4(112, 150, 3)], aim: [205, 190], eye: [205, 200, 470] }, doubtful: true },
  { id: 'dunkler-tisch', title: 'Dunkler Tisch, ohne Hilfe', shot: { sheets: [a4(112, 150, 3)], desk: [34, 30, 28] }, expected: [NONE] },
  { id: 'folie-magnete', title: 'Schutzfolie, zwei Magnete, Blatt ragt vorn über, Sofa', shot: { ...SOFA, sheets: [a4(146, 178, -0.5, { wave: 0.5, magnets: [{ x: 9, y: 8, r: 5 }, { x: 197, y: 272, r: 5, dark: true }] })], film: { seed: 3, strength: 125 } }, expected: [NONE] },
  { id: 'leiste', title: 'LIGHT-GRIP, auf dem Kopf, Blatt stößt an die Griffleiste', shot: { ...SOFA, look: { kind: 'light' }, sheets: [a4(160, 171, -0.7, { wave: 0.5 })], roll: 181 }, expected: [NONE] },
  { id: 'magnet-ecke', title: 'Magnete auf einer Blattecke und halb über dem Rand', shot: { ...SOFA, sheets: [a4(150, 150, 4, { w: 148, h: 210, magnets: [{ x: 1, y: 1, r: 5 }, { x: 148, y: 120, r: 6 }, { x: 60, y: 209, r: 5, dark: true }] })], film: { seed: 8, strength: 90 } }, expected: [NONE] },
  { id: 'magnet-formular', title: 'Formular unter Folie mit Magneten', shot: { ...SOFA, sheets: [a4(140, 165, 2, { print: formDe, magnets: [{ x: 10, y: 12, r: 5 }, { x: 200, y: 284, r: 5 }] })], film: { seed: 5, strength: 110 } }, expected: [formExpected] },
  { id: 'ueberstand-hell', title: 'Weißes Blatt ragt vorn 25 mm über, heller Tisch', shot: { sheets: [a4(150, 201, 2)], desk: [212, 210, 204], weave: { kind: 'wood', amount: 5 } }, expected: [NONE] },
  { id: 'ueberstand-seite', title: 'Blatt ragt links über, kariertes Tuch', shot: { sheets: [a4(70, 150, -3)], desk: [150, 130, 120], weave: { kind: 'check', amount: 22 }, look: { kind: 'light' } }, expected: [NONE] },
  { id: 'hand-8', title: 'Ecken von Hand 8 mm daneben, Folie', shot: { ...SOFA, sheets: [a4(150, 170, 2)], film: { seed: 9, strength: 130 } }, byHand: 8, expected: [NONE] },
  { id: 'hand-klebeflaeche', title: 'Aus Versehen die Ecken der Klebefläche', shot: { ...SOFA, sheets: [a4(130, 160, -2)], look: { kind: 'light' } }, byHand: 'adhesive', expected: [NONE] },
  { id: 'ohne-platte', title: 'Nur ein Blatt auf dem Tisch', shot: { sheets: [a4(112, 150, 3)], look: { base: [196, 197, 200], print: [196, 197, 200] } }, ask: ['corners'] },
  { id: 'unscharf', title: 'Stark verwackelt', shot: { sheets: [a4(112, 150, 3)], blur: 7 }, ask: ['corners'] },
  { id: 'ueberlappt', title: 'Zwei überlappende Blätter', shot: { sheets: [a4(110, 130, 0, { w: 148, h: 210 }), a4(190, 200, 10, { w: 148, h: 105 })] }, doubtful: true },
];

export const handCorners = (toImage: (p: [number, number]) => [number, number], w: number, h: number, by: number | 'adhesive'): Quad => {
  const off = by === 'adhesive' ? 0 : by * Math.SQRT1_2;
  const rect: [number, number][] = by === 'adhesive' ? [[-5, -4.5], [305, -4.5], [305, 304], [-5, 304]] : [[-17.5, -21.7], [317.5, -21.7], [317.5, 324.8], [-17.5, 324.8]];
  return rect.map(([x, y], i) => {
    const [u, v] = toImage([x + (i % 2 ? off : -off), y + (i < 2 ? off : -off)]);
    return [u / w, v / h];
  }) as Quad;
};

/**
 * Ausgeloste Aufnahme: Papier, Lage, Kamera, Licht und Linse im Rahmen dessen, was ein Handy über der Platte liefert.
 * Diese Szenen sind nicht zum Einstellen da, sondern zeigen, ob die Erkennung nur die benannten auswendig kann.
 */
export function randomScene(i: number): Scene {
  const rng = rngAt(9001, i);
  const span = (a: number, b: number): number => a + (b - a) * rng();
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
  const kind = pick([
    { name: 'A4 leer', w: 210, h: 297, expected: NONE },
    { name: 'Letter leer', w: 215.9, h: 279.4, expected: NONE },
    { name: 'A5 leer', w: 148, h: 210, expected: NONE },
    { name: 'Postkarte leer', w: 148, h: 105, expected: NONE },
    { name: 'Formular de', w: 210, h: 297, print: formDe, expected: formExpected },
    { name: 'Formular en', w: 165, h: 215.9, print: formEn, expected: formEnExpected },
    { name: 'liniert', w: 210, h: 297, print: ruled(210, 297, 8, 24), expected: NONE, ruling: ['lined', 8, 24] as const },
    { name: 'kariert', w: 148, h: 210, print: squared(148, 210, 5), expected: NONE, ruling: ['grid', 5, 5] as const },
  ]);
  const rgb = 'print' in kind ? WHITE : pick<Rgb>([WHITE, WHITE, [228, 214, 180], [176, 60, 50], [60, 110, 80], [240, 200, 70]]);
  const rotation = span(-10, 10);
  // So weit an den Rand, wie die Drehung zulässt.
  const a = (Math.abs(rotation) * Math.PI) / 180;
  const [hw, hh] = [(kind.w * Math.cos(a) + kind.h * Math.sin(a)) / 2, (kind.h * Math.cos(a) + kind.w * Math.sin(a)) / 2];
  const [x, y] = [span(hw - 8, 308 - hw), hh > 154 ? 150 : span(hh - 8, 308 - hh)];
  const roll = pick([0, 0, 0, 90, 180, 270]) + span(-7, 7);
  const film = rng() < 0.4 ? { seed: 700 + i, strength: span(50, 140) } : undefined;
  // Magnete in den Blattrand, wo die Formulare nichts tragen, manchmal halb über die Kante oder auf die Ecke.
  const magnet = (cx: number, cy: number): { x: number; y: number; r: number; dark: boolean } => {
    const [u, v] = [span(-2, 11), span(-2, 11)];
    return { x: cx ? kind.w - u : u, y: cy ? kind.h - v : v, r: span(4, 6), dark: rng() < 0.4 };
  };
  const magnets = rng() < (film ? 0.7 : 0.15) ? [magnet(0, 0), magnet(1, 1), ...(rng() < 0.4 ? [magnet(1, 0), magnet(0, 1)] : [])] : undefined;
  // Große Blätter ragen oft vorn über die Griffleiste hinaus.
  const over = kind.h > 270 && rng() < 0.45 ? span(8, 35) : 0;
  const ground = pick<{ desk: Rgb; weave?: PlateShot['weave'] }>([{ desk: [196, 178, 150] }, { desk: [150, 120, 90], weave: { kind: 'wood', amount: 12 } }, { desk: [225, 225, 225] }, { desk: [138, 120, 100], weave: { kind: 'cloth', amount: span(10, 28) } }, { desk: [150, 130, 120], weave: { kind: 'check', amount: span(8, 25) } }]);
  return {
    id: `zufall-${i}`,
    title: `${kind.name}, ${Math.round(rotation)}°`,
    shot: {
      look: { kind: pick(['light', 'strong'] as const) },
      ...(film && { film }),
      sheets: [a4(x, y + over, rotation, { w: kind.w, h: kind.h, rgb, wave: span(0, 1.5), ...(magnets && { magnets }), ...('print' in kind ? { print: kind.print } : {}) })],
      eye: [span(60, 240), span(80, 330), span(610, 700)],
      view: 0.38,
      roll,
      k1: span(-0.03, 0.025),
      k2: span(-0.008, 0.008),
      light: [span(0.6, 1), span(0.6, 1), span(0.6, 1), span(0.6, 1)],
      ...(rng() < 0.4 ? { shadow: { x: span(0, 300), y: span(0, 300), r: span(40, 100), dim: span(0.45, 0.7) } } : {}),
      ...(rng() < 0.2 ? { glare: { x: span(0, 300), y: span(0, 300), r: span(40, 90), add: span(30, 70) } } : {}),
      ...ground,
      blur: span(0.6, 1.6),
      noise: span(1, 5),
      seed: i,
    },
    expected: [kind.expected],
    ...('ruling' in kind ? { ruling: [[...kind.ruling!]] } : {}),
  };
}

/** Wie `randomScene`, aber mit einer Matte oder Aufnahme, der nicht ohne Weiteres zu trauen ist. */
export function strangeScene(i: number): Scene {
  const base = randomScene(5000 + i);
  const kinds: [string, Partial<PlateShot>][] = [
    ['Raster 13 mm', { look: { pitch: 13 } }],
    ['Raster 14 mm', { look: { pitch: 14 } }],
    ['Raster 15,24 mm', { look: { pitch: 15.24 } }],
    ['Raster 16 mm', { look: { pitch: 16, labels: false } }],
    ['Raster 17 mm', { look: { pitch: 17 } }],
    ['15 mm ohne Schriftfelder', { look: { labels: false } }],
    ['Schriftfelder an allen vier Seiten', { look: { front: true } }],
    ['dunkler Tisch', { desk: [30, 28, 27], weave: undefined }],
    ['dunkler Tisch, 15 mm ohne Schriftfelder', { desk: [30, 28, 27], weave: undefined, look: { labels: false } }],
    ['Plattenecke abgeschnitten', { aim: [215, 200], eye: [215, 210, 480] }],
  ];
  const [name, change] = kinds[i % kinds.length]!;
  return { ...base, id: `fremd-${i}`, title: `${name}: ${base.title}`, shot: { ...base.shot, ...change, look: { ...base.shot.look, ...change.look } } };
}

/** Dieselben Fotos wie `randomScene`, aber auf jedem Blatt stehen große Kästchen, die selbst wie Blätter aussehen. */
export function boxedScene(i: number): Scene {
  const scene = randomScene(i);
  const sheet = scene.shot.sheets[0]!;
  const rng = rngAt(9201, i);
  const [m, gap] = [14, 10];
  const split = rng() < 0.5 ? sheet.h * (0.3 + 0.4 * rng()) : sheet.h - m;
  const boxes: [number, number, number, number][] = [[m, m, sheet.w - 2 * m, split - m]];
  if (split < sheet.h - m) boxes.push([m, split + gap, sheet.w - 2 * m, sheet.h - m - split - gap]);
  const print = { lines: boxes.flatMap((b) => rect(...b)) };
  return { ...scene, id: `kasten-${i}`, title: `${scene.title}, große Kästchen`, shot: { ...scene.shot, sheets: [{ ...sheet, print }] }, expected: [null], ruling: [null] };
}
