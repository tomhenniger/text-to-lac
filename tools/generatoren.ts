/**
 * Zeichnet alle Generatoren und 3D-Stile mit echter Stiftbreite, legt Kontaktbögen nach docs/design/generatoren/
 * und druckt die Tabelle für docs/ENGINE-GENERATOREN.md. Aufruf: node tools/generatoren.ts (braucht ImageMagick).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GENERATORS, type Generator, runGenerator } from '../src/engine/generators/index.ts';
import { runSync } from '../src/engine/job.ts';
import { plainLettering } from '../src/engine/lettering.ts';
import { loadModel } from '../src/engine/model3d/load.ts';
import { buildMesh, type Mesh } from '../src/engine/model3d/mesh.ts';
import type { ParamValues } from '../src/engine/params.ts';
import { dog, lantern, vase, wreck } from '../tests/support/models.ts';
import { plot } from '../tests/support/plot.ts';

const PEN = 0.4;
const out = new URL('../docs/design/generatoren/', import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), 'generatoren-'));
const models: Record<string, Mesh> = {
  winkel: await loadModel(new Uint8Array(readFileSync(new URL('../tests/fixtures/winkel.3mf', import.meta.url))), 'winkel.3mf'),
  vase: runSync(buildMesh(vase())),
  hund: runSync(buildMesh(dog())),
  laterne: runSync(buildMesh(lantern())),
  kaputt: runSync(buildMesh(wreck(dog()))),
};

async function render(g: Generator, name: string, values: ParamValues, mesh?: Mesh): Promise<string> {
  const start = performance.now();
  const d = runSync(runGenerator(g, values, { pen: PEN, lang: 'de', lettering: plainLettering, quality: 'full', ...(mesh && { model: mesh }) }));
  const ms = Math.round(performance.now() - start);
  const file = join(tmp, `${g.id}-${name.replaceAll(/\W+/g, '-')}.png`);
  const s = await plot(file, d.groups.flatMap((q) => q.strokes), PEN, 6);
  const m = (mm: number): string => (mm / 1000).toFixed(1).replace('.', ',');
  console.log(`| ${g.label.de} | ${name} | ${Math.round(d.w)} × ${Math.round(d.h)} | ${s.strokes} | ${m(s.drawn)} | ${m(s.travel)} | ${ms} |`);
  return file;
}
const sheet = (name: string, files: string[], columns: number, tile: number): void => {
  execFileSync('magick', ['montage', ...files, '-tile', `${columns}x`, '-geometry', `${tile}x${tile}+18+18`, join(out, name)]);
  // Erst im zweiten Schritt, montage selbst schreibt immer 16 Bit.
  execFileSync('magick', ['mogrify', '-colorspace', 'Gray', '-depth', '4', '-define', 'png:compression-level=9', join(out, name)]);
};

console.log('| Generator | Voreinstellung | Blatt in mm | Striche | Tinte in m | Leerweg in m | Rechenzeit in ms |\n|---|---|---|---|---|---|---|');
const flat: string[] = [];
for (const g of GENERATORS.filter((x) => !x.needs)) for (const p of g.presets) flat.push(await render(g, p.label.de, p.values));
sheet('generatoren.png', flat, 5, 420);

const model = GENERATORS.find((g) => g.id === 'model')!;
const solid: string[] = [];
for (const p of model.presets) solid.push(await render(model, p.label.de, p.values, models.winkel));
const styles = model.params.find((p) => p.key === 'shading');
if (styles?.kind === 'select') for (const o of styles.options) for (const [name, mesh] of Object.entries(models)) solid.push(await render(model, `${o.label.de}, ${name}`, { shading: o.value }, mesh));
sheet('modell-ansichten.png', solid.slice(0, model.presets.length), 2, 900);
sheet('modell-stile.png', solid.slice(model.presets.length), Object.keys(models).length, 420);
rmSync(tmp, { recursive: true });
