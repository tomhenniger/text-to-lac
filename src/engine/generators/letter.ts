import { bbox, mapStrokes } from '../geometry.ts';
import { bool, flag, label, num, number, select, str, text } from '../params.ts';
import type { Stroke } from '../types.ts';
import { drawing, rectangle, seedParam } from './common.ts';
import { plant } from './plant.ts';
import type { Generator, GeneratorEnv } from './types.ts';

type Env = Required<GeneratorEnv>;

const FORMATS: Record<string, readonly [w: number, h: number, kind: 'envelope' | 'postcard' | 'card']> = {
  dl: [220, 110, 'envelope'],
  c6: [162, 114, 'envelope'],
  c5: [229, 162, 'envelope'],
  postcard: [148, 105, 'postcard'],
  place: [90, 50, 'card'],
  greeting: [148, 105, 'card'],
};

/** Mehrzeiliger Text im Kasten; ist er zu breit oder zu hoch, wird er kleiner statt abgeschnitten. */
function block(content: string, c: Env, box: { x: number; y: number; w: number; h: number }, cap: number, place: { center?: boolean; bottom?: boolean } = {}): Stroke[] {
  const lines = content.split('\n').map((s) => s.trim());
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  if (!lines.length) return [];
  const LEADING = 1.95;
  const widest = Math.max(...lines.map((s) => c.lettering(s, cap).width));
  const tall = cap * (1 + LEADING * (lines.length - 1) + 0.4);
  const size = cap * Math.min(1, box.w / Math.max(1, widest), box.h / tall);
  const height = size * (1 + LEADING * (lines.length - 1));
  const y = place.bottom ? box.y + box.h - height - size * 0.4 : place.center ? box.y + (box.h - height) / 2 : box.y;
  return lines.flatMap((s, i) => {
    const set = c.lettering(s, size);
    const x = place.center ? box.x + (box.w - set.width) / 2 : box.x;
    return mapStrokes(set.strokes, ([px, py]) => [x + px, y + i * size * LEADING + py]);
  });
}

export const letter: Generator = {
  id: 'letter',
  label: label('Umschläge und Karten', 'Envelopes and cards'),
  hint: label('Anschrift und Gruß in der eigenen Handschrift, an der Stelle, an der die Post sie erwartet.', 'Address and greeting in your own handwriting, placed where the post office expects them.'),
  category: 'paper',
  params: [
    select(
      'format',
      label('Format', 'Format'),
      [
        ['dl', 'Umschlag DIN lang (220 × 110)', 'Envelope DL (220 × 110)'],
        ['c6', 'Umschlag C6 (162 × 114)', 'Envelope C6 (162 × 114)'],
        ['c5', 'Umschlag C5 (229 × 162)', 'Envelope C5 (229 × 162)'],
        ['postcard', 'Postkarte A6 (148 × 105)', 'Postcard A6 (148 × 105)'],
        ['greeting', 'Karte A6 (148 × 105)', 'Card A6 (148 × 105)'],
        ['place', 'Tischkarte (90 × 50)', 'Place card (90 × 50)'],
      ],
      'dl',
    ),
    text('to', label('Empfänger oder Name', 'Recipient or name'), 'Erika Mustermann\nMusterstraße 12\n12345 Musterstadt', { multiline: true, maxLength: 300 }),
    text('from', label('Absender', 'Sender'), '', { multiline: true, maxLength: 200, visibleIf: { key: 'format', in: ['dl', 'c6', 'c5'] } }),
    text('message', label('Nachricht', 'Message'), '', { multiline: true, maxLength: 800, visibleIf: { key: 'format', in: ['postcard', 'greeting'] } }),
    number('cap', label('Schrifthöhe', 'Letter height'), 2, 20, 0.5, 5, 'mm'),
    select(
      'decor',
      label('Verzierung', 'Decoration'),
      [
        ['none', 'Keine', 'None'],
        ['twig', 'Zweig', 'Twig'],
        ['border', 'Doppelter Rand', 'Double border'],
      ],
      'none',
    ),
    bool('outline', label('Papierkante mitzeichnen (zum Ausrichten)', 'Draw paper edge (for alignment)'), false),
    seedParam,
  ],
  presets: [
    { id: 'envelope', label: label('Brief', 'Letter'), values: { format: 'dl', cap: 5, from: 'Max Muster, Beispielweg 3, 54321 Beispielort' } },
    { id: 'postcard', label: label('Postkarte', 'Postcard'), values: { format: 'postcard', cap: 3.5, message: 'Liebe Erika,\n\nviele Grüße vom Meer!\nDas Wetter ist herrlich\nund wir denken an dich.\n\nDein Max' } },
    { id: 'greeting', label: label('Grußkarte', 'Greeting card'), values: { format: 'greeting', cap: 11, to: 'Danke', message: 'für alles', decor: 'twig', seed: 4 } },
    { id: 'place', label: label('Tischkarte', 'Place card'), values: { format: 'place', cap: 9, to: 'Erika', decor: 'twig', seed: 6 } },
  ],
  run(v, c) {
    const [w, h, kind] = FORMATS[str(v, 'format')]!;
    const cap = num(v, 'cap');
    const decor = str(v, 'decor');
    const strokes: Stroke[] = [];
    const border = decor === 'border' ? 7 : 0;
    const edge = 10 + border * 0.6;
    if (kind === 'envelope') {
      // Oben rechts bleiben 74 × 40 mm für die Marke frei, unten 15 mm für den Strichcode der Sortieranlage.
      strokes.push(...block(str(v, 'from'), c, { x: edge, y: edge, w: w - 74 - edge - 4, h: 26 }, Math.min(3, cap * 0.6)));
      const left = w * 0.46;
      strokes.push(...block(str(v, 'to'), c, { x: left, y: 44, w: w - left - 15, h: h - 44 - 17 }, cap));
      if (decor === 'twig') strokes.push(...twig(c, num(v, 'seed'), { x: edge, y: 38, w: w * 0.3, h: h - 38 - 17 }, 24));
    } else if (kind === 'postcard') {
      const mid = w * 0.52;
      strokes.push([
        [mid, 12],
        [mid, h - 17],
      ]);
      // Briefmarkenfeld und drei bis vier Zeilen für die Anschrift.
      strokes.push(rectangle(w - 8 - 23, 8, 23, 27));
      const lines = str(v, 'to').split('\n').filter((s) => s.trim());
      const gap = 10;
      const size = Math.min(cap * 1.1, 5);
      for (let i = 0; i < Math.max(3, Math.min(4, lines.length)); i++) {
        const y = 52 + i * gap;
        strokes.push([
          [mid + 7, y],
          [w - 8, y],
        ]);
        if (lines[i]) strokes.push(...block(lines[i]!, c, { x: mid + 8, y: y - size - 1.2, w: w - mid - 17, h: size * 1.4 }, size));
      }
      strokes.push(...block(str(v, 'message'), c, { x: 9, y: 12, w: mid - 16, h: h - 24 }, cap));
    } else {
      const inner = { x: edge, y: edge, w: w - 2 * edge, h: h - 2 * edge };
      const message = str(v, 'format') === 'greeting' ? str(v, 'message') : '';
      if (decor === 'twig') {
        // Zweig links, Text im freien Raum daneben.
        const part = w * 0.34;
        strokes.push(...twig(c, num(v, 'seed'), { x: 5, y: 5, w: part, h: h - 10 }, 14));
        inner.x = part + 8;
        inner.w = w - inner.x - 8;
      }
      const split = message ? 0.55 : 1;
      strokes.push(...block(str(v, 'to'), c, { ...inner, h: inner.h * split }, cap, message ? { center: true, bottom: true } : { center: true }));
      if (message) strokes.push(...block(message, c, { ...inner, y: inner.y + inner.h * 0.66, h: inner.h * 0.34 }, cap * 0.45, { center: true }));
    }
    if (border) for (const d of [border * 0.6, border * 0.6 + Math.max(1.2, c.penWidth * 3)]) strokes.push(rectangle(d, d, w - 2 * d, h - 2 * d));
    if (flag(v, 'outline')) strokes.push(rectangle(0, 0, w, h));
    return drawing(strokes, w, h);
  },
};

function twig(c: Env, seed: number, box: { x: number; y: number; w: number; h: number }, lean: number): Stroke[] {
  const values = { h: 100, species: 'branch', count: 1, wild: 40, lean, seed };
  const d = plant.run(values, { ...c, penWidth: c.penWidth * (100 / box.h) });
  if (!('groups' in d)) return [];
  const raw = d.groups[0]!.strokes;
  const b = bbox(raw);
  if (!b) return [];
  const k = Math.min(box.w / (b.maxX - b.minX), box.h / (b.maxY - b.minY));
  const dx = box.x + (box.w - (b.maxX - b.minX) * k) / 2;
  const dy = box.y + (box.h - (b.maxY - b.minY) * k) / 2;
  return mapStrokes(raw, ([x, y]) => [dx + (x - b.minX) * k, dy + (y - b.minY) * k]);
}
