import { hatchPolygons } from '../geometry.ts';
import { bool, flag, label as L, num, number, select, str } from '../params.ts';
import type { Point, Stroke } from '../types.ts';
import { fit } from './common.ts';
import type { Generator } from './types.ts';

const TAU = 2 * Math.PI;

export const shapes: Generator = {
  id: 'shapes',
  label: L('Formen', 'Shapes'),
  hint: L('Rechteck, Kreis, Vieleck, Stern, Herz oder Linie, auf Wunsch gefüllt.', 'Rectangle, circle, polygon, star, heart or line, filled if you like.'),
  category: 'paper',
  params: [
    select('shape', L('Form', 'Shape'), [['rect', 'Rechteck', 'Rectangle'], ['roundrect', 'Rechteck (abgerundet)', 'Rounded rectangle'], ['ellipse', 'Ellipse / Kreis', 'Ellipse / circle'], ['polygon', 'Vieleck', 'Polygon'], ['star', 'Stern', 'Star'], ['heart', 'Herz', 'Heart'], ['line', 'Linie', 'Line']], 'rect', { v1: 'inpShape' }),
    number('width', L('Breite', 'Width'), 1, 600, 1, 80, 'mm', { v1: 'inpShapeW' }),
    number('height', L('Höhe', 'Height'), 1, 600, 1, 60, 'mm', { v1: 'inpShapeH', visibleIf: { key: 'shape', in: ['rect', 'roundrect', 'ellipse', 'polygon', 'star', 'heart'] } }),
    number('radius', L('Eckradius', 'Corner radius'), 0, 80, 1, 10, 'mm', { v1: 'inpShapeR', visibleIf: { key: 'shape', in: ['roundrect'] } }),
    number('corners', L('Ecken / Zacken', 'Corners / points'), 3, 60, 1, 5, '', { v1: 'inpShapeN', visibleIf: { key: 'shape', in: ['polygon', 'star', 'heart'] } }),
    number('inner', L('Innenradius', 'Inner radius'), 5, 95, 1, 50, '%', { v1: 'inpShapeInner', visibleIf: { key: 'shape', in: ['star'] } }),
    number('rotation', L('Drehung', 'Rotation'), 0, 360, 1, 0, '°', { v1: 'inpShapeRot' }),
    bool('fill', L('Füllen (Schraffur)', 'Fill (hatching)'), false, { v1: 'inpShapeFill', visibleIf: { key: 'shape', in: ['rect', 'roundrect', 'ellipse', 'polygon', 'star', 'heart'] } }),
    number('spacing', L('Linienabstand', 'Line spacing'), 0.2, 5, 0.05, 0.45, 'mm', { visibleIf: { key: 'fill', in: [true] } }),
    number('angle', L('Füllwinkel', 'Fill angle'), 0, 180, 5, 45, '°', { v1: 'inpShapeFillAng', visibleIf: { key: 'fill', in: [true] } }),
  ],
  presets: [
    { id: 'label', label: L('Etikett', 'Label'), values: { shape: 'roundrect', width: 90, height: 50, radius: 8 } },
    { id: 'star', label: L('Stern', 'Star'), values: { shape: 'star', width: 80, height: 80, corners: 5, inner: 42 } },
    { id: 'heart', label: L('Herz, schraffiert', 'Hatched heart'), values: { shape: 'heart', width: 70, height: 64, fill: true, spacing: 1.2 } },
    { id: 'seal', label: L('Siegel', 'Seal'), values: { shape: 'star', width: 70, height: 70, corners: 24, inner: 88 } },
  ],
  run(p, { penWidth }) {
    const kind = str(p, 'shape');
    const rx = num(p, 'width') / 2;
    const ry = num(p, 'height') / 2;
    const ring = (n: number, r: (i: number) => number, from: number): Stroke => Array.from({ length: n }, (_, i): Point => [rx * r(i) * Math.cos(from + (i / n) * TAU), ry * r(i) * Math.sin(from + (i / n) * TAU)]);
    const corners = Math.round(num(p, 'corners'));
    let poly: Stroke;
    if (kind === 'line') poly = [[-rx, 0], [rx, 0]];
    else if (kind === 'ellipse') poly = ring(180, () => 1, 0);
    else if (kind === 'heart')
      // Bekannte Herzkurve, auf den Kasten -1..1 gebracht.
      poly = Array.from({ length: 160 }, (_, i): Point => {
        const t = (i / 160) * TAU;
        return [rx * Math.sin(t) ** 3, (ry * (-13 * Math.cos(t) + 5 * Math.cos(2 * t) + 2 * Math.cos(3 * t) + Math.cos(4 * t) - 2.54)) / 14.46];
      });
    else if (kind === 'polygon') poly = ring(corners, () => 1, -Math.PI / 2);
    else if (kind === 'star') poly = ring(corners * 2, (i) => (i % 2 ? num(p, 'inner') / 100 : 1), -Math.PI / 2);
    else {
      const r = kind === 'roundrect' ? Math.min(num(p, 'radius'), rx, ry) : 0;
      const steps = r > 0 ? Math.max(8, Math.ceil(r * 1.5)) : 0;
      poly = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sy], q) =>
        Array.from({ length: steps + 1 }, (_, i): Point => {
          const a = (q + (steps ? i / steps : 0)) * (Math.PI / 2);
          return [sx! * (rx - r) + r * Math.cos(a), sy! * (ry - r) + r * Math.sin(a)];
        }),
      );
    }
    const a = (num(p, 'rotation') / 360) * TAU;
    const turned = poly.map(([x, y]): Point => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
    if (kind === 'line') return fit([turned]);
    return fit([[...turned, turned[0]!], ...(flag(p, 'fill') ? hatchPolygons([turned], Math.max(penWidth * 0.9, num(p, 'spacing')), num(p, 'angle')) : [])]);
  },
};
