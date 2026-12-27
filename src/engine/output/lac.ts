import { MAX_OFFSET } from '../calibration.ts';
import { EngineError } from '../errors.ts';
import { bbox } from '../geometry.ts';
import { A2L_CONFIG, PROCESS_TYPE } from '../machine/a2l.ts';
import { PEN_SPEED, presetFor } from '../pens.ts';
import type { Stroke } from '../types.ts';
import { applyOffset, ExportBlockedError, findViolations, NO_OFFSET, type Offset, type PlotGroup } from './guard.ts';
import { makeZip, type ZipEntry } from './zip.ts';

export const formatNumber = (n: number): string => (Math.round(n * 10000) / 10000).toString();

export const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function pathData(strokes: readonly Stroke[]): string {
  return strokes.map((s) => s.map(([x, y], i) => `${i ? 'L' : 'M'} ${formatNumber(x)} ${formatNumber(y)}`).join(' ')).join(' ');
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
 <Default Extension="png" ContentType="image/png"/>
 <Default Extension="gcode" ContentType="text/x.gcode"/>
</Types>`;
const RELS_WITH_THUMBNAIL = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/2D/design_thumbnail.png" Id="rel-1" Type=""></Relationship>
</Relationships>`;
const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`;
const APP = { Application: 'Bambu Suite', FileVersion: '01.03.00.00' };

/** Alles, was außer den Strichen aus dem Projekt in die Datei geht. Hier noch einmal geprüft, damit kein Weg an der Sperre vorbeiführt. */
function checkValues(groups: readonly PlotGroup[], { dx, dy }: Offset): void {
  const within = (v: number, min: number, max: number): boolean => v >= min && v <= max;
  const ok =
    within(dx, -MAX_OFFSET, MAX_OFFSET) &&
    within(dy, -MAX_OFFSET, MAX_OFFSET) &&
    groups.every((g) => /^#[0-9a-f]{6}$/i.test(g.color) && Object.hasOwn(PROCESS_TYPE, g.process) && (g.pen?.speed === undefined || within(g.pen.speed, PEN_SPEED.min, PEN_SPEED.max)));
  if (!ok) throw new EngineError('export-values', { de: 'Stift, Tempo oder Versatz liegen außerhalb der erlaubten Werte. Es wurde keine Datei erzeugt.', en: 'Pen, speed or offset are outside the allowed range. No file was created.' });
}

/**
 * Baut die `.lac`-Datei. Das ist die Sperre vor der Maschine: Liegt etwas außerhalb des Bereichs oder ist
 * eine Zahl nicht endlich, entsteht keine Datei. Vorher `clipToMachine` oder `shiftIntoMachine` anwenden.
 * `offset` ist der eingemessene Versatz des Druckers; er kommt hier dazu und zählt bei der Prüfung mit.
 */
export function buildLac(input: readonly PlotGroup[], thumbnailPng: Uint8Array | null = null, offset: Offset = NO_OFFSET): Uint8Array<ArrayBuffer> {
  const drawn = input.map((g) => ({ ...g, strokes: g.strokes.filter((s) => s.length >= 2) })).filter((g) => g.strokes.length);
  if (!drawn.length) throw new EngineError('export-empty', { de: 'Es gibt nichts zu zeichnen.', en: 'There is nothing to draw.' });
  checkValues(drawn, offset);
  const violations = findViolations(drawn, offset);
  if (violations.length) throw new ExportBlockedError(violations);
  const groups = applyOffset(drawn, offset);

  const placed = groups.map((g, i) => {
    const b = bbox(g.strokes)!;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    return { g, id: 16 + i, cx, cy, transform: `1 0 0 1 ${formatNumber(cx)} ${formatNumber(cy)}` };
  });
  // Bei mehreren Farben führt die Suite an der Platte die Reihenfolge der Stifte.
  const colors = [...new Set(groups.filter((g) => g.pen && g.process !== 'cut').map((g) => g.color.toUpperCase()))];
  // Reihenfolge der Schlüssel wie in den Dateien der Suite.
  const model = {
    ...APP,
    canvas_list: [
      {
        components: placed.map((p) => ({ obj_id: p.id, transform: p.transform })),
        index: 1,
        name: '',
        obj_list: placed.map(({ g, id, cx, cy }) => ({
          color: `${hexToRgb(g.color).join(' ')} 255`,
          flags: ['FreeAspectRatio'],
          is_closed: false,
          name: g.name,
          obj_id: id,
          path_data: pathData(g.strokes.map((s) => s.map(([x, y]) => [x - cx, y - cy]))),
          ...(g.pen && g.process !== 'cut' && { toolhead_setting: presetFor(g.pen).id }),
          type: 'PathObject',
        })),
        type_count: {},
      },
    ],
  };
  const settings = {
    canvas_settings: [
      {
        index: 1,
        making_batch_list: [
          {
            auto_arranged: false,
            batch_settings: { classVersion: 3, material_thickness: A2L_CONFIG.material_thickness, processing_mode: 'PLANE' },
            making_plate_list: [
              {
                components: placed.map((p) => ({ obj_id: p.id, transform: p.transform })),
                name: '',
                obj_id: 14,
                plate_mirror: false,
                plate_settings: { classVersion: 3, ...(colors.length > 1 && { drawing_colors: colors.join(';') }) },
              },
            ],
            material_id: A2L_CONFIG.material_id,
            material_name: A2L_CONFIG.material_name,
            material_settings_name: A2L_CONFIG.material_name,
            name: '',
            obj_id: 10,
            process_category: 4,
          },
        ],
        object_settings: placed.map(({ id, g }) => {
          const type = PROCESS_TYPE[g.process];
          return { ...(g.pen?.speed && g.process !== 'cut' && { [type]: { speed: g.pen.speed } }), obj_id: id, process_type: type };
        }),
      },
    ],
    project_settings: { classVersion: 3, machine_settings_name: A2L_CONFIG.machine_name, version: null },
  };

  const enc = new TextEncoder();
  const json = (name: string, value: unknown): ZipEntry => ({ name, data: enc.encode(JSON.stringify(value, null, 4)) });
  return makeZip([
    { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: enc.encode(thumbnailPng ? RELS_WITH_THUMBNAIL : RELS) },
    json('2D/entry.json', APP),
    json('2D/2dmodel.json', model),
    json('Metadata2D/project_settings.json', settings),
    ...(thumbnailPng ? [{ name: '2D/design_thumbnail.png', data: thumbnailPng }] : []),
    ...Object.entries(A2L_CONFIG.files).map(([name, cfg]) => json(`Metadata2D/${name}`, cfg)),
  ]);
}
