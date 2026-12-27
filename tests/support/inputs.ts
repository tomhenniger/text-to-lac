import { readFileSync } from 'node:fs';
import type { GeneratorInput, InputKind } from '../../src/engine/generators/index.ts';
import type { Rgba } from '../../src/engine/imaging/raster.ts';
import { loadModel } from '../../src/engine/model3d/load.ts';
import { rngAt } from '../../src/engine/rng.ts';

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));

export const winkel = await loadModel(fixture('winkel.3mf'), 'winkel.3mf');

/** Johannes Vermeer, „Das Mädchen mit dem Perlenohrgehänge“ (um 1665), gemeinfrei, über Wikimedia Commons. */
export function perle(): Rgba {
  const bytes = fixture('perle.pgm');
  const [, w, h] = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 40)))!.map(Number) as [number, number, number];
  const gray = bytes.subarray(bytes.length - w * h);
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  gray.forEach((v, i) => data.fill(v, i * 4, i * 4 + 3));
  return { w, h, data };
}

/** Erfundene Tonspur: Silben mit An- und Abklingen, dazwischen Pausen. */
export function peaks(): Float32Array {
  const r = rngAt(5, 1);
  const out = new Float32Array(4000);
  for (let at = 60; at < 3900; ) {
    const long = 60 + Math.floor(r() * 260);
    const loud = 0.25 + 0.75 * r();
    for (let i = 0; i < long && at + i < 4000; i++) out[at + i] = loud * Math.sin((Math.PI * i) / long) ** 0.7 * (0.55 + 0.45 * r());
    at += long + (r() < 0.25 ? 120 : 12);
  }
  return out;
}

/** Aufbau wie die Codes von scannables.scdn.co: weißer Grund, rundes Logo, 23 Balken in acht Höhen. */
export const SPOTIFY_LEVELS = [0, 5, 3, 7, 2, 4, 6, 1, 5, 3, 0, 7, 4, 2, 6, 5, 1, 3, 7, 2, 4, 6, 0];
export function spotifySvg(levels: readonly number[] = SPOTIFY_LEVELS): string {
  const bars = levels.map((l, i) => {
    const h = 8 + l * 8;
    return `<rect x="${(100 + i * 12.36).toFixed(2)}" y="${50 - h / 2}" width="6.69" height="${h}" rx="3.345" ry="3.345" fill="#000000"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100"><rect x="0" y="0" width="400" height="100" fill="#ffffff"/><g transform="translate(20,20)"><path fill="#000000" d="M30 0a30 30 0 1 0 0 60a30 30 0 1 0 0-60zM14 20c12-4 26-2 34 4l-3 4c-8-5-20-6-30-3zM16 31c10-3 21-2 28 3l-2 4c-7-4-16-5-25-2zM18 42c8-2 16-1 22 2l-2 3c-5-3-12-3-19-1z"/></g>${bars.join('')}</svg>`;
}

const inputs: Record<InputKind, () => GeneratorInput> = {
  mesh: () => ({ kind: 'mesh', mesh: winkel }),
  audio: () => ({ kind: 'audio', peaks: peaks() }),
  image: () => ({ kind: 'image', image: perle() }),
  code: () => ({ kind: 'code', svg: spotifySvg() }),
};
export const inputFor = (kind: InputKind | undefined): GeneratorInput | null => (kind ? inputs[kind]() : null);
