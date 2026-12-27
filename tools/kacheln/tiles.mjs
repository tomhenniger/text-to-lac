// Kacheln der Generatoren: aus der Engine selbst; 3D, Foto und Ton aus dem Entwurf (dort fehlt eine Datei).
import fs from 'node:fs';
import zlib from 'node:zlib';
const R = '/Users/tomhenniger/Documents/handschrift-einfach/';
const { generate } = await import(R + 'src/engine/generators/index.ts');
const { simplify, bbox } = await import(R + 'src/engine/geometry.ts');
const { kanneSatz, generatoren: G } = await import('/tmp/hs-e/bau/docs/design/_bau/muster.mjs');
const INK = { schwarz: '#24272b', blau: '#23408f', rot: '#a63a26', gruen: '#2c6a4a', tuerkis: '#1a6d7f', ocker: '#93600f' };
const Q = 20;
const path = (strokes, eps) => strokes.map((s) => { const p = simplify(s, eps).map(([x, y]) => [Math.round(x * Q), Math.round(y * Q)]); let [x, y] = p[0], o = `M${x} ${y}l`; const parts = []; for (const q of p.slice(1)) { const [dx, dy] = [q[0] - x, q[1] - y]; [x, y] = q; if (dx || dy) parts.push(dx + (dy < 0 ? '' : ' ') + dy); } return o + (parts.length ? parts.join(' ').replace(/ -/g, '-') : '0 0'); }).join('');
const gen = (id, params, ink, w = 0.3, eps = 0.03) => { const d = generate(id, params, { penWidth: 0.3, input: null }); const b = bbox(d.groups.flatMap((g) => g.strokes)); const m = 0.5; return { box: [b.minX - m, b.minY - m, b.maxX - b.minX + 2 * m, b.maxY - b.minY + 2 * m].map((v) => Math.round(v * Q)).join(' '), g: d.groups.filter((g) => g.strokes.length).map((g, i) => [ink ? (Array.isArray(ink) ? ink[i % ink.length] : ink) : g.color ?? INK.schwarz, Math.round(w * Q * 10) / 10, path(g.strokes, eps)]) }; };
const des = (lagen, w, h, eps = 0.05) => ({ box: (() => { const b = bbox(lagen.flatMap((t) => t.st)), m = 1; return [b.minX - m, b.minY - m, b.maxX - b.minX + 2 * m, b.maxY - b.minY + 2 * m].map((v) => Math.round(v * Q)).join(' '); })(), g: lagen.map((t) => [INK[t.farbe], t.b * Q, path(t.st, eps)]) });
const T = {
  model: des(kanneSatz(96, 54), 96, 54), punkte: des(G.punkte(96, 54), 96, 54),
  contours: gen('contours', { w: 48, h: 36, terrain: 'mountains', scale: 34, levels: 14, major: 0, frame: false, seed: 4 }, INK.schwarz),
  flow: gen('flow', { w: 48, h: 36, field: 'curl', scale: 40, spacing: 1.3, variation: 0, least: 6, seed: 3 }, INK.tuerkis),
  ridges: gen('ridges', { w: 40, h: 34, shape: 'pulsar', rows: 26, height: 11, detail: 3.5, seed: 2 }, INK.schwarz, 0.25),
  truchet: gen('truchet', { w: 48, h: 36, tile: 'waves', size: 9, lines: 4, order: 0, frame: false, seed: 2 }, INK.blau),
  voronoi: gen('voronoi', { w: 48, h: 36, style: 'stones', cells: 60, even: 4, gradient: 30, gap: 1.2, spacing: 1.2, frame: false, seed: 3 }, INK.gruen),
  spacefill: gen('spacefill', { type: 'Hilbert', size: 34, order: 5, round: true }, INK.tuerkis),
  spiro: gen('spiro', { type: 'spiro', size: 36, a: 96, b: 53, c: 36, turns: 60, detail: 2500 }, INK.blau, 0.2),
  harmonograph: gen('harmonograph', { size: 40, ratio: 'fifth', turns: 34, detune: 5, damping: 70, sway: 35, seed: 3 }, INK.blau, 0.22),
  mandala: gen('mandala', { size: 40, folds: 12, rings: 6, mood: 'flower', lines: true, seed: 3 }, [INK.rot, INK.blau]),
  plant: gen('plant', { h: 42, species: 'branch', count: 1, wild: 35, lean: 5, seed: 4 }, INK.gruen),
  shapes: gen('shapes', { shape: 'star', width: 34, height: 34, corners: 8, inner: 62, rotation: 0, fill: true, spacing: 1.2 }, INK.rot),
  letter: gen('letter', { format: 'dl', to: 'Käthe Brandt\nAhornweg 7\n79104 Freiburg', from: 'J. Brandt', cap: 6, outline: true, decor: 'none' }, [INK.blau], 0.9, 0.1),
  paper: gen('paper', { type: 'dots', size: 40, height: 28, spacing: 5 }, INK.schwarz, 0.5),
  qr: gen('qr', { type: 'text', text: 'handschrift', size: 34 }, INK.schwarz),
  maze: gen('maze', { size: 40, height: 30, columns: 13, seed: 3, solution: false }, INK.schwarz, 0.4),
  wave: gen0(), fxplot: gen('fxplot', { formula: '3sin(x)', from: -7, to: 7, size: 46, axes: true, numbers: false, weight: 1 }, [INK.schwarz, INK.rot]),
  pentest: gen('pentest', { size: 60, square: 10, scale: 50, rings: 4, gap: 4, marks: false }, [INK.schwarz, INK.blau, INK.rot], 0.35),
};
function gen0() { const peaks = Float32Array.from({ length: 400 }, (_, i) => Math.abs(Math.sin(i / 9) * Math.sin(i / 47) * 0.8) + 0.08 + 0.1 * Math.abs(Math.sin(i * 7.3))); const d = generate('wave', { style: 'bars', size: 46, height: 22, bars: 46 }, { penWidth: 0.3, input: { kind: 'audio', peaks } }); const b = bbox(d.groups.flatMap((g) => g.strokes)); return { box: [b.minX - 1, b.minY - 1, b.maxX - b.minX + 2, b.maxY - b.minY + 2].map((v) => Math.round(v * Q)).join(' '), g: d.groups.map((g) => [INK.rot, 8, path(g.strokes, 0.03)]) }; }
for (const [k, s] of [['none', 'keine'], ['hatch', 'parallel'], ['cross', 'kreuz'], ['surface', 'flaeche']]) T['s-' + k] = des(kanneSatz(76, 50, s, { schatten: false, k: 0.7, f: 0.4 }), 76, 50, 0.12);
T['s-stipple'] = des(G.punkte(76, 50), 76, 50, 0.12);
const json = JSON.stringify(T);
fs.writeFileSync(R + 'src/features/simple/tiles.json', json + '\n');
console.log(json.length, zlib.gzipSync(json).length, Object.entries(T).map(([k, v]) => `${k} ${JSON.stringify(v).length} [${v.box}] ${v.g.map((g) => g[0]).join()}`).join('\n'));
fs.writeFileSync('/tmp/hs-e/tiles.html', `<body style="display:flex;flex-wrap:wrap;gap:10px;margin:10px;background:#fcfcfa;font:12px sans-serif">${Object.entries(T).map(([k, v]) => `<div><svg width="220" height="150" viewBox="${v.box}" fill="none" stroke-linecap="round" stroke-linejoin="round">${v.g.map(([c, w, d]) => `<path d="${d}" stroke="${c}" stroke-width="${w}"/>`).join('')}</svg><br>${k}</div>`).join('')}`);
const { chromium } = await import(R + 'node_modules/@playwright/test/index.mjs');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } }); await p.goto('file:///tmp/hs-e/tiles.html'); await p.screenshot({ path: '/tmp/hs-e/tiles.png' }); await b.close();
