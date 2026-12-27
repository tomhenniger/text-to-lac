/**
 * Rechnet die Bilder der Generator-Kacheln (`src/app/tiles.json`) und der Startseite (`src/features/landing/art.json`) neu.
 * Aufruf: node tools/kacheln.mjs. Muster kommen aus der Engine; 3D-Modell, Punktbild und die Startseite aus den Entwürfen
 * in `docs/design`, weil dafür eine Datei fehlt. `start-art.json` stammt ebenfalls aus den Entwürfen, hat aber kein Skript.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { generatoren, kanneSatz } from '../docs/design/_bau/muster.mjs';
import { generate } from '../src/engine/generators/index.ts';
import { bbox, simplify } from '../src/engine/geometry.ts';

const root = new URL('../', import.meta.url);
const save = (file, data) => {
  const json = JSON.stringify(data);
  writeFileSync(new URL(file, root), `${json}\n`);
  console.log(`${file}: ${json.length} Zeichen, ${gzipSync(json).length} gzip`);
};
/** Zwanzigstelmillimeter als ganze Zahlen: klein und genau genug. */
const Q = 20;
const whole = (stroke, eps) => simplify(stroke, eps).map(([x, y]) => [Math.round(x * Q), Math.round(y * Q)]);

/* --- Kacheln --- */

const INK = { schwarz: '#24272b', blau: '#23408f', rot: '#a63a26', gruen: '#2c6a4a', tuerkis: '#1a6d7f', ocker: '#93600f' };

function path(strokes, eps) {
  return strokes
    .map((stroke) => {
      const [first, ...rest] = whole(stroke, eps);
      let [x, y] = first;
      const steps = [];
      for (const [nx, ny] of rest) {
        const [dx, dy] = [nx - x, ny - y];
        [x, y] = [nx, ny];
        if (dx || dy) steps.push(dx + (dy < 0 ? '' : ' ') + dy);
      }
      return `M${first.join(' ')}l${steps.length ? steps.join(' ').replace(/ -/g, '-') : '0 0'}`;
    })
    .join('');
}
function frame(strokes, margin) {
  const b = bbox(strokes);
  return [b.minX - margin, b.minY - margin, b.maxX - b.minX + 2 * margin, b.maxY - b.minY + 2 * margin].map((v) => Math.round(v * Q)).join(' ');
}
function engine(id, params, inks, { width = 0.3, eps = 0.03, margin = 0.5, input = null } = {}) {
  const groups = generate(id, params, { penWidth: 0.3, input }).groups.filter((g) => g.strokes.length);
  return { box: frame(groups.flatMap((g) => g.strokes), margin), g: groups.map((g, i) => [inks[i % inks.length], Math.round(width * Q * 10) / 10, path(g.strokes, eps)]) };
}
const design = (layers, eps = 0.05) => ({ box: frame(layers.flatMap((l) => l.st), 1), g: layers.map((l) => [INK[l.farbe], l.b * Q, path(l.st, eps)]) });
const teapot = (style) => design(kanneSatz(76, 50, style, { schatten: false, k: 0.7, f: 0.4 }), 0.12);
const peaks = Float32Array.from({ length: 400 }, (_, i) => Math.abs(Math.sin(i / 9) * Math.sin(i / 47) * 0.8) + 0.08 + 0.1 * Math.abs(Math.sin(i * 7.3)));

save('src/app/tiles.json', {
  model: design(kanneSatz(96, 54)),
  punkte: design(generatoren.punkte(96, 54)),
  contours: engine('contours', { w: 48, h: 36, terrain: 'mountains', scale: 34, levels: 14, major: 0, frame: false, seed: 4 }, [INK.schwarz]),
  flow: engine('flow', { w: 48, h: 36, field: 'curl', scale: 40, spacing: 1.3, variation: 0, least: 6, seed: 3 }, [INK.tuerkis]),
  ridges: engine('ridges', { w: 40, h: 34, shape: 'pulsar', rows: 26, height: 11, detail: 3.5, seed: 2 }, [INK.schwarz], { width: 0.25 }),
  truchet: engine('truchet', { w: 48, h: 36, tile: 'waves', size: 9, lines: 4, order: 0, frame: false, seed: 2 }, [INK.blau]),
  voronoi: engine('voronoi', { w: 48, h: 36, style: 'stones', cells: 60, even: 4, gradient: 30, gap: 1.2, spacing: 1.2, frame: false, seed: 3 }, [INK.gruen]),
  spacefill: engine('spacefill', { type: 'Hilbert', size: 34, order: 5, round: true }, [INK.tuerkis]),
  spiro: engine('spiro', { type: 'spiro', size: 36, a: 96, b: 53, c: 36, turns: 60, detail: 2500 }, [INK.blau], { width: 0.2 }),
  harmonograph: engine('harmonograph', { size: 40, ratio: 'fifth', turns: 34, detune: 5, damping: 70, sway: 35, seed: 3 }, [INK.blau], { width: 0.22 }),
  mandala: engine('mandala', { size: 40, folds: 12, rings: 6, mood: 'flower', lines: true, seed: 3 }, [INK.rot, INK.blau]),
  plant: engine('plant', { h: 42, species: 'branch', count: 1, wild: 35, lean: 5, seed: 4 }, [INK.gruen]),
  shapes: engine('shapes', { shape: 'star', width: 34, height: 34, corners: 8, inner: 62, rotation: 0, fill: true, spacing: 1.2 }, [INK.rot]),
  letter: engine('letter', { format: 'dl', to: 'Käthe Brandt\nAhornweg 7\n79104 Freiburg', from: 'J. Brandt', cap: 6, outline: true, decor: 'none' }, [INK.blau], { width: 0.9, eps: 0.1 }),
  paper: engine('paper', { type: 'dots', size: 40, height: 28, spacing: 5 }, [INK.schwarz], { width: 0.5 }),
  qr: engine('qr', { type: 'text', text: 'handschrift', size: 34 }, [INK.schwarz]),
  maze: engine('maze', { size: 40, height: 30, columns: 13, seed: 3, solution: false }, [INK.schwarz], { width: 0.4 }),
  wave: engine('wave', { style: 'bars', size: 46, height: 22, bars: 46 }, [INK.rot], { width: 0.4, margin: 1, input: { kind: 'audio', peaks } }),
  fxplot: engine('fxplot', { formula: '3sin(x)', from: -7, to: 7, size: 46, axes: true, numbers: false, weight: 1 }, [INK.schwarz, INK.rot]),
  pentest: engine('pentest', { size: 60, square: 10, scale: 50, rings: 4, gap: 4, marks: false }, [INK.schwarz, INK.blau, INK.rot], { width: 0.35 }),
  's-none': teapot('keine'),
  's-hatch': teapot('parallel'),
  's-cross': teapot('kreuz'),
  's-surface': teapot('flaeche'),
  's-stipple': design(generatoren.punkte(76, 50), 0.12),
});

/* --- Startseite: Striche aus dem Entwurf als Listen, erst die Lage, dann Schritte --- */

const COLORS = ['blau', 'schwarz', 'rot', 'gruen', 'tuerkis', 'ocker', 'rosa'];
const numbers = (s) => s.match(/-?\d*\.?\d+(?:e-?\d+)?/g)?.map(Number) ?? [];
const pairs = (v) => Array.from({ length: v.length / 2 }, (_, i) => [v[2 * i], v[2 * i + 1]]);

function strokes(d) {
  const out = [];
  let [cur, p] = [[], [0, 0]];
  const to = (q) => cur.push((p = q));
  for (const [, command, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const v = numbers(rest);
    if (command === 'M') {
      out.push((cur = []));
      pairs(v).forEach(to);
    } else if (command === 'L') pairs(v).forEach(to);
    else if (command === 'l') for (const [x, y] of pairs(v)) to([p[0] + x, p[1] + y]);
    else if (command === 'h') to([p[0] + v[0], p[1]]);
    else if (command === 'v') to([p[0], p[1] + v[0]]);
    else if (command === 'z') to([...cur[0]]);
    else if (command === 'C')
      for (let i = 0; i < v.length; i += 6) {
        const [a, [x1, y1, x2, y2, x, y]] = [p, v.slice(i, i + 6)];
        for (let k = 1; k <= 8; k++) {
          const [t, u] = [k / 8, 1 - k / 8];
          cur.push([u ** 3 * a[0] + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x, u ** 3 * a[1] + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y]);
        }
        p = [x, y];
      }
    else throw new Error(`Unbekannter Befehl ${command}`);
  }
  return out;
}
const pack = (stroke, eps) => {
  const points = whole(stroke, eps);
  return points.flatMap(([x, y], i) => (i ? [x - points[i - 1][0], y - points[i - 1][1]] : [x, y]));
};
/** Pfade eines Entwurfs, aufeinanderfolgende mit demselben Stift zusammengefasst. */
function groups(svg, eps) {
  const out = [];
  for (const [tag] of svg.matchAll(/<path[^>]*>/g)) {
    const ink = COLORS.indexOf(/tinte-(\w+)/.exec(tag)?.[1]);
    if (ink < 0) continue;
    const w = Number(/stroke-width="([^"]+)"/.exec(tag)[1]);
    const s = strokes(/ d="([^"]+)"/.exec(tag)[1]).map((x) => pack(x, eps));
    const last = out.at(-1);
    if (last?.ink === ink && last.w === w) last.s.push(...s);
    else out.push({ ink, w, s });
  }
  return out;
}
/** Bilder einer Seite; was in `zieht` steckt, zeichnet sich dort auf. */
const pictures = (file) =>
  [...readFileSync(new URL(`docs/design/${file}.html`, root), 'utf8').matchAll(/<svg class="papier[^"]*" viewBox="([^"]+)" role="img" aria-label="[^"]+">([\s\S]*?)<\/svg>/g)].map(([, view, body]) => {
    const cut = body.indexOf('<g class="zieht">');
    if (cut < 0) return { still: groups(body, view.startsWith('-5') ? 0.05 : 0.03), drawn: [] };
    return { still: groups(body.slice(0, cut), 0.03), drawn: groups(body.slice(cut), 0.03) };
  });

const [hand, house, pot, edges, cross, dots, year] = pictures('startseite');
const english = pictures('startseite-en');
save('src/features/landing/art.json', {
  letters: hand.still,
  house: house.drawn,
  pot: pot.drawn,
  edges: edges.still,
  cross: cross.still,
  dots: dots.still,
  sparks: year.still,
  note: { de: hand.drawn, en: english[0].drawn },
  year: { de: year.drawn, en: english.at(-1).drawn },
});
