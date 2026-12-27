import { type Job, part } from '../job.ts';
import { cameraAt, center, viewFromEuler } from '../model3d/camera.ts';
import { coarsen, type Mesh, yUpToZUp } from '../model3d/mesh.ts';
import { renderView, type SectionPlane, type Shading, type ViewStyle } from '../model3d/render.ts';
import { gridSheet, type GridView, technicalSheet } from '../model3d/sheet.ts';
import { bool, flag, label, num, number, type ParamValues, select, str, text } from '../params.ts';
import type { Drawing, Lang } from '../types.ts';
import { bbox, mapStrokes } from '../geometry.ts';
import { drawing } from './common.ts';
import type { Generator } from './types.ts';

const SHADINGS = [
  ['none', 'Keine', 'None'],
  ['hatch', 'Schraffur', 'Hatching'],
  ['cross', 'Kreuzschraffur', 'Cross-hatching'],
  ['surface', 'Entlang der Oberfläche', 'Along the surface'],
  ['stipple', 'Punkte', 'Stippling'],
] as const satisfies readonly [Shading, string, string][];

const single = { visibleIf: { key: 'layout', in: ['single'] } };
const sheet = { visibleIf: { key: 'layout', in: ['technical'] } };
const grid = { visibleIf: { key: 'layout', in: ['grid'] } };
const turning = { visibleIf: { key: 'layout', in: ['single', 'grid'] } };
const NEVER = { key: 'layout', in: [] };
const shaded = { visibleIf: { key: 'shading', in: ['hatch', 'cross', 'surface', 'stipple'] } };

/** Eigene Ansichten: je Zeile „Drehung Neigung [Stil] [Beschriftung]“, etwa „45 30 cross von vorn“. */
export function parseViews(source: string): { yaw: number; pitch: number; shading: Shading | null; caption: string }[] {
  return source
    .split(/[\n;]/)
    .map((l) => /^\s*(-?\d{1,3}(?:\.\d+)?)[\s/]+(-?\d{1,2}(?:\.\d+)?)(?:\s+(none|hatch|cross|surface|stipple)\b)?\s*(.*)$/.exec(l))
    .filter((m) => m !== null)
    .slice(0, 24)
    .map((m) => ({ yaw: Number(m[1]), pitch: Number(m[2]), shading: (m[3] as Shading | undefined) ?? null, caption: m[4]!.trim().slice(0, 40) }));
}

/** Für eine Oberfläche, die Ansichten einzeln sammelt. */
export const formatViews = (views: readonly { yaw: number; pitch: number; shading: Shading | null; caption: string }[]): string =>
  views.map((v) => [v.yaw, v.pitch, v.shading ?? '', v.caption].filter((x) => x !== '').join(' ')).join('\n');

/** Lage einzelner Maße: je Maß „Kennung u v“, durch Strichpunkt getrennt. */
export function parsePlaces(source: string): Map<string, readonly [number, number]> {
  const out = new Map<string, readonly [number, number]>();
  for (const m of source.matchAll(/(\w{4,12}) (-?\d{1,2}(?:\.\d{1,4})?) (-?\d{1,2}(?:\.\d{1,4})?)(?:;|$)/g)) if (out.size < 200) out.set(m[1]!, [Number(m[2]), Number(m[3])]);
  return out;
}
export const formatPlaces = (places: ReadonlyMap<string, readonly [number, number]>): string => [...places].map(([id, [u, v]]) => `${id} ${+u.toFixed(3)} ${+v.toFixed(3)}`).join(';');

function styleOf(v: ParamValues): ViewStyle {
  return {
    outline: flag(v, 'outline'),
    outlineWeight: num(v, 'outlineWeight'),
    edges: flag(v, 'edges'),
    crease: num(v, 'crease'),
    hidden: str(v, 'hidden') as ViewStyle['hidden'],
    shading: str(v, 'shading') as Shading,
    light: { yaw: num(v, 'lightYaw'), pitch: num(v, 'lightPitch') },
    contrast: num(v, 'contrast'),
    density: num(v, 'density'),
    shadow: flag(v, 'shadow'),
    angle: num(v, 'hatchAngle'),
    seed: num(v, 'seed'),
  };
}

/** v1 speicherte die Drehung als Winkel um drei Achsen und zeichnete ohne Schattierung und mit einfachem Umriss. */
function upgrade(old: ParamValues): ParamValues {
  // Früher gab es nur Hauptmaße, an oder aus.
  const raw = typeof old.dimensions === 'boolean' ? { ...old, dimensions: old.dimensions ? 'all' : 'none' } : old;
  const angle = (key: string): number => (Number.isFinite(Number(raw[key])) ? Number(raw[key] ?? 0) : 0);
  if (!('rotX' in raw || 'rotY' in raw || 'rotZ' in raw) || 'yaw' in raw) return raw;
  return { shading: 'none', shadow: false, outlineWeight: 1, crease: 30, ...(raw.silhouette !== undefined && { outline: raw.silhouette }), ...raw, ...viewFromEuler(angle('rotX'), angle('rotY'), angle('rotZ')) };
}

const radii = new WeakMap<Mesh, number>();
function radius(m: Mesh): number {
  const known = radii.get(m);
  if (known) return known;
  const c = center(m);
  let r = 0;
  for (let i = 0; i < m.pos.length; i += 3) r = Math.max(r, Math.hypot(m.pos[i]! - c[0], m.pos[i + 1]! - c[1], m.pos[i + 2]! - c[2]));
  radii.set(m, r);
  return r;
}

const PREVIEW_TRIANGLES = 12_000;
const coarse = new WeakMap<Mesh, Mesh>();
const turned = new WeakMap<Mesh, Mesh>();

function* prepare(m: Mesh, zUp: boolean, preview: boolean): Job<Mesh> {
  let mesh = m;
  if (!zUp) {
    mesh = turned.get(m) ?? yUpToZUp(m);
    turned.set(m, mesh);
  }
  if (!preview) return mesh;
  const small = coarse.get(mesh) ?? (yield* coarsen(mesh, PREVIEW_TRIANGLES));
  coarse.set(mesh, small);
  return small;
}

export const model: Generator = {
  id: 'model',
  label: label('3D-Modell', '3D model'),
  hint: label(
    'STL, OBJ oder 3MF als Zeichnung: eine Ansicht, ein technisches Blatt oder mehrere Ansichten im Raster.',
    'STL, OBJ or 3MF as a drawing: one view, a technical sheet or several views in a grid.',
  ),
  category: 'model',
  needs: { kind: 'mesh', label: label('3D-Modell', '3D model'), accept: '.stl,.obj,.3mf,model/stl,model/obj,model/3mf' },
  params: [
    select(
      'layout',
      label('Blatt', 'Sheet'),
      [
        ['single', 'Eine Ansicht', 'Single view'],
        ['technical', 'Technische Zeichnung', 'Technical drawing'],
        ['grid', 'Mehrere Ansichten', 'Several views'],
      ],
      'single',
    ),
    number('size', label('Größe', 'Size'), 20, 280, 1, 120, 'mm', { v1: 'inpSize', ...single }),
    // Das Ansichtenblatt füllt das Papier; diese Maße gelten dort nur, wo es keins gibt.
    number('w', label('Blattbreite', 'Sheet width'), 60, 420, 1, 277, 'mm', grid),
    number('h', label('Blatthöhe', 'Sheet height'), 60, 420, 1, 190, 'mm', grid),
    number('yaw', label('Drehung', 'Rotation'), -180, 180, 0.1, 35, '°', turning),
    number('pitch', label('Neigung', 'Tilt'), -90, 90, 0.1, 25, '°', turning),
    number('roll', label('Rollen', 'Roll'), -180, 180, 0.1, 0, '°', turning),
    number('perspective', label('Perspektive', 'Perspective'), 0, 100, 1, 0, '%', {
      hint: label('0 = parallel, sonst je größer, desto näher steht der Betrachter.', '0 = parallel; the higher, the closer the viewer.'),
      ...turning,
    }),
    bool('zUp', label('Z zeigt nach oben', 'Z points up'), true, { v1: 'inpModelZup' }),

    bool('outline', label('Umriss', 'Outline'), true, { v1: 'inpModelSilhouette' }),
    number('outlineWeight', label('Außenkontur', 'Outer contour'), 1, 3, 1, 2, '×', { visibleIf: { key: 'outline', in: [true] } }),
    bool('edges', label('Kanten', 'Edges'), true),
    number('crease', label('Kanten ab Knick', 'Edges from angle'), 1, 90, 1, 35, '°', { v1: 'inpModelCrease' }),
    select(
      'hidden',
      label('Verdeckte Linien', 'Hidden lines'),
      [
        ['visible', 'Weglassen', 'Omit'],
        ['dashed', 'Gestrichelt', 'Dashed'],
        ['all', 'Alle zeichnen (Drahtgitter)', 'Draw all (wireframe)'],
      ],
      'visible',
      { v1: 'inpModelHidden' },
    ),

    select('shading', label('Schattierung', 'Shading'), SHADINGS, 'hatch'),
    number('lightYaw', label('Licht von links/rechts', 'Light from left/right'), -180, 180, 5, -40, '°', shaded),
    number('lightPitch', label('Licht von oben', 'Light from above'), 5, 90, 5, 45, '°', shaded),
    number('density', label('Dichte', 'Density'), 0.4, 2, 0.1, 1, '×', shaded),
    number('contrast', label('Kontrast', 'Contrast'), 0.4, 2.5, 0.1, 1, '×', shaded),
    number('hatchAngle', label('Richtung der Schraffur', 'Hatching angle'), -90, 90, 5, -45, '°', { visibleIf: { key: 'shading', in: ['hatch', 'cross'] } }),
    bool('shadow', label('Schlagschatten', 'Cast shadow'), true, shaded),
    number('seed', label('Startwert', 'Seed'), 1, 9999, 1, 1, '', { visibleIf: { key: 'shading', in: ['stipple'] } }),

    select(
      'section',
      label('Schnitt', 'Section'),
      [
        ['none', 'Kein Schnitt', 'None'],
        ['x', 'Längs, von der Seite gesehen', 'Lengthwise, seen from the side'],
        ['y', 'Quer, von vorn gesehen', 'Crosswise, seen from the front'],
        ['z', 'Waagerecht, von oben gesehen', 'Horizontal, seen from above'],
      ],
      'none',
      single,
    ),
    bool('sheetSection', label('Seitenansicht als Schnitt A–A', 'Side view as section A–A'), false, sheet),
    number('sectionAt', label('Lage des Schnitts', 'Position of the section'), 2, 98, 1, 50, '%'),

    select(
      'scale',
      label('Maßstab', 'Scale'),
      [
        ['auto', 'Größter passender', 'Largest that fits'],
        ...[10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01].map((s): [string, string, string] => {
          const t = s >= 1 ? `${s}:1` : `1:${1 / s}`;
          return [String(s), t, t];
        }),
      ],
      'auto',
      sheet,
    ),
    select(
      'method',
      label('Anordnung', 'Arrangement'),
      [
        ['first', 'Europa (Projektionsmethode 1)', 'Europe (first angle)'],
        ['third', 'USA (Projektionsmethode 3)', 'USA (third angle)'],
      ],
      'first',
      sheet,
    ),
    select(
      'dimensions',
      label('Maße', 'Dimensions'),
      [
        ['none', 'Keine', 'None'],
        ['outer', 'Außenmaße', 'Overall'],
        ['all', 'Alle', 'All'],
      ],
      'all',
      sheet,
    ),
    // Drei Listen, die nur die Oberfläche schreibt: ausgeschaltete Maße, eigene Maße und von Hand gesetzte Lagen.
    text('offDims', label('Ausgeschaltete Maße', 'Hidden dimensions'), '', { maxLength: 4900, visibleIf: NEVER }),
    text('ownDims', label('Eigene Maße', 'Custom dimensions'), '', { maxLength: 4900, visibleIf: NEVER }),
    text('dimPlaces', label('Lage der Maße', 'Positions of dimensions'), '', { maxLength: 4900, visibleIf: NEVER }),
    bool('frame', label('Rahmen', 'Frame'), true, sheet),
    bool('titleBlock', label('Schriftfeld', 'Title block'), true, sheet),
    text('title', label('Benennung', 'Title'), '', { maxLength: 60, visibleIf: { key: 'titleBlock', in: [true] } }),
    text('author', label('Gezeichnet von', 'Drawn by'), '', { maxLength: 40, visibleIf: { key: 'titleBlock', in: [true] } }),
    text('date', label('Datum', 'Date'), '', { maxLength: 20, visibleIf: { key: 'titleBlock', in: [true] } }),

    select(
      'lang',
      label('Sprache im Blatt', 'Language on the sheet'),
      [
        ['de', 'Deutsch', 'German'],
        ['en', 'Englisch', 'English'],
      ],
      'de',
      sheet,
    ),

    number('count', label('Ansichten', 'Views'), 1, 24, 1, 8, '', grid),
    number('columns', label('Spalten', 'Columns'), 1, 8, 1, 4, '', grid),
    number('gap', label('Abstand', 'Gap'), 0, 40, 1, 10, 'mm', grid),
    number('turn', label('Drehung insgesamt', 'Total rotation'), 0, 360, 5, 360, '°', grid),
    text('views', label('Eigene Ansichten', 'Custom views'), '', {
      maxLength: 1500,
      multiline: true,
      placeholder: '0 0 hatch\n90 0\n45 35 cross',
      hint: label(
        'Je Zeile: Drehung, Neigung, dann wahlweise Stil (none, hatch, cross, surface, stipple) und Beschriftung.',
        'Per line: rotation, tilt, then optionally a style (none, hatch, cross, surface, stipple) and a caption.',
      ),
      ...grid,
    }),
  ],
  presets: [
    { id: 'drawing', label: label('Schraffierte Zeichnung', 'Hatched drawing'), values: { layout: 'single', shading: 'hatch', shadow: true, hidden: 'visible' } },
    { id: 'engraving', label: label('Kupferstich', 'Engraving'), values: { layout: 'single', shading: 'surface', density: 1.2, shadow: true, hidden: 'visible' } },
    { id: 'blueprint', label: label('Technische Zeichnung', 'Technical drawing'), values: { layout: 'technical', hidden: 'dashed', shading: 'none', outlineWeight: 2, crease: 25 } },
    {
      id: 'turnaround',
      label: label('Drehfolge', 'Turnaround'),
      values: { layout: 'grid', count: 8, columns: 4, shading: 'cross', shadow: false, hidden: 'visible', pitch: 15, outlineWeight: 1 },
    },
  ],
  upgrade,
  *run(v, c): Job<Drawing> {
    if (c.input?.kind !== 'mesh') return drawing([], 0, 0);
    const preview = c.quality === 'preview';
    const mesh = yield* part(prepare(c.input.mesh, flag(v, 'zUp'), preview), 0, 0.05);
    const exact = flag(v, 'zUp') ? c.input.mesh : turned.get(c.input.mesh)!;
    let style = styleOf(v);
    // Beim Drehen zählt die Form: Punkte kommen erst mit dem fertigen Bild. Der Schlagschatten bestimmt die Lage auf dem Blatt mit.
    if (preview) style = { ...style, draft: true, crease: Math.max(60, style.crease), shading: style.shading === 'stipple' ? 'hatch' : style.shading };
    const pen = c.penWidth;
    const distance = num(v, 'perspective') > 0 ? 8 / (1 + num(v, 'perspective') * 0.06) : null;
    const [w, h] = [num(v, 'w'), num(v, 'h')];
    const layout = str(v, 'layout');
    if (layout === 'technical') {
      const plain: ViewStyle = { ...style, shading: 'none', shadow: false };
      const r = yield* part(
        technicalSheet(
          mesh,
          {
            w: c.room?.w ?? w,
            h: c.room?.h ?? h,
            scale: str(v, 'scale') === 'auto' ? null : Number(str(v, 'scale')),
            method: str(v, 'method') as 'first' | 'third',
            dimensions: str(v, 'dimensions') as 'none' | 'outer' | 'all',
            off: new Set(str(v, 'offDims').split(' ')),
            own: str(v, 'ownDims'),
            put: parsePlaces(str(v, 'dimPlaces')),
            exact,
            frame: flag(v, 'frame'),
            titleBlock: flag(v, 'titleBlock'),
            section: flag(v, 'sheetSection') ? num(v, 'sectionAt') / 100 : null,
            ortho: plain,
            iso: { ...style, hidden: 'visible', shadow: false },
            text: { title: str(v, 'title'), author: str(v, 'author'), date: str(v, 'date') },
            ...(c.dimPenWidth && { dimPen: c.dimPenWidth }),
          },
          pen,
          str(v, 'lang') as Lang,
          c.lettering,
        ),
        0.05,
        1,
      );
      const plan = drawing(r.strokes, c.room?.w ?? w, c.room?.h ?? h);
      if (r.dimStrokes.length) plan.groups.push({ name: str(v, 'lang') === 'de' ? 'Maße' : 'Dimensions', color: null, dims: true, strokes: r.dimStrokes });
      return { ...plan, sheet: { scale: r.scale, tooLarge: r.tooLarge, dims: r.dims, views: r.views.flatMap(({ name, x, y, half }) => (name === 'iso' ? [] : [{ name, x, y, half }])) } };
    }
    if (layout === 'grid') {
      const custom = parseViews(str(v, 'views'));
      const n = num(v, 'count');
      const total = num(v, 'turn');
      const views: GridView[] = custom.length
        ? custom.map((q) => ({ yaw: q.yaw, pitch: q.pitch, roll: 0, caption: q.caption, style: { ...style, shading: q.shading ?? style.shading } }))
        : Array.from({ length: n }, (_, i) => ({ yaw: num(v, 'yaw') + (total * i) / (total === 360 ? n : Math.max(1, n - 1)), pitch: num(v, 'pitch'), roll: num(v, 'roll'), caption: '', style }));
      const r = yield* part(gridSheet(mesh, { w, h, columns: num(v, 'columns'), gap: num(v, 'gap'), distance, views }, pen, c.lettering), 0.05, 1);
      return drawing(r.strokes, w, h);
    }
    const camera = cameraAt(num(v, 'yaw'), num(v, 'pitch'), num(v, 'roll'), distance);
    const size = num(v, 'size');
    // Umkugel statt Rahmen: Beim Drehen bleiben Größe und Lage ruhig.
    const scale = size / (2 * radius(mesh));
    const axis = 'xyz'.indexOf(str(v, 'section'));
    const plane: SectionPlane | null = axis >= 0 ? { axis: axis as 0 | 1 | 2, at: num(v, 'sectionAt') / 100 } : null;
    const r = yield* part(renderView(mesh, camera, scale, style, pen, plane), 0.05, 1);
    const ink = bbox(r.strokes) ?? r.box;
    const half = { x: Math.max(size / 2, -ink.minX, ink.maxX), y: Math.max(size / 2, -ink.minY, ink.maxY) };
    return drawing(
      mapStrokes(r.strokes, ([x, y]) => [x + half.x, y + half.y]),
      half.x * 2,
      half.y * 2,
    );
  },
};
