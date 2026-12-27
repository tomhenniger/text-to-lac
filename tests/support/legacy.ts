import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import type { Rgba } from '../../src/engine/imaging/raster.ts';

const root = resolve(import.meta.dirname, '../../legacy');
type Strokes = [number, number][][];

export interface LegacyFont {
  name: string;
  name_en: string;
  upem: number;
  ascent: number;
  descent: number;
  xheight: number;
  capheight: number;
  glyphs: Record<string, { adv: number; strokes: Strokes }>;
}
export interface LegacyWindow {
  LAC_CONFIGS: { files: Record<string, unknown> };
  SL_FONTS: Record<string, LegacyFont>;
  VORLAGE_LAYOUT: LegacyLayout;
  LacExport: {
    makeLac(groups: { name: string; color?: string; processType?: string; strokes: Strokes }[], opts: object): Uint8Array;
    rdp(pts: Strokes[number], eps: number): Strokes[number];
    resampleEps(q: number): number;
  };
  ScanImport: {
    processFiles(files: { name: string; image: Rgba }[], layout: LegacyLayout): Promise<{ glyphsVar: Record<string, { adv: number; strokes: Strokes }[]>; log: string[] }>;
  };
}
export interface LegacyCell {
  page: number;
  char: string;
  variant: number;
  x: number;
  y: number;
  w: number;
  h: number;
  x0: number;
  cap_y: number;
  xh_y: number;
  base_y: number;
  desc_y: number;
}
export interface LegacyLayout {
  page_w: number;
  page_h: number;
  marker: { size: number; positions: [number, number][] };
  pageid: { x: number; y: number; box: number; gap: number; bits: number };
  units_per_mm: number;
  cells: LegacyCell[];
}

/**
 * Führt die unveränderten v1-Skripte aus. `Image` und Canvas reichen das Bild nur durch; bis 8000 px
 * Kantenlänge skaliert v1 beim Zeichnen nicht, der Durchgriff ist dort bitgenau.
 */
export function loadLegacy(...files: string[]): LegacyWindow {
  const urls = new Map<string, Rgba>();
  let n = 0;
  class FakeImage {
    src = '';
    get #img(): Rgba {
      return urls.get(this.src)!;
    }
    get naturalWidth(): number {
      return this.#img.w;
    }
    get naturalHeight(): number {
      return this.#img.h;
    }
    decode(): Promise<void> {
      return Promise.resolve();
    }
    pixels(w: number, h: number): Rgba {
      if (w !== this.#img.w || h !== this.#img.h) throw new Error('Der Durchgriff skaliert nicht.');
      return this.#img;
    }
  }
  const window: Record<string, unknown> = {};
  const context = vm.createContext({
    window,
    console,
    TextEncoder,
    Uint8Array,
    Uint8ClampedArray,
    Float32Array,
    setTimeout,
    Image: FakeImage,
    URL: {
      createObjectURL: (f: { image: Rgba }) => {
        const u = `mem:${n++}`;
        urls.set(u, f.image);
        return u;
      },
      revokeObjectURL: () => undefined,
    },
    document: {
      createElement: () => {
        let drawn: Rgba;
        return {
          getContext: () => ({
            drawImage: (img: FakeImage, _x: number, _y: number, w: number, h: number) => {
              drawn = img.pixels(w, h);
            },
            getImageData: () => ({ data: drawn.data }),
          }),
        };
      },
    },
  });
  for (const f of files) vm.runInContext(readFileSync(resolve(root, 'app', f), 'utf8'), context, { filename: f });
  return window as unknown as LegacyWindow;
}

/** „Strichzeichnung (Mittellinie)“ aus v1 `bild.html` mit den Vorgaben der Oberfläche; Ergebnis in mm. */
export function legacyLineart(img: Rgba, W: number, H: number): Strokes {
  const html = readFileSync(resolve(root, 'app/bild.html'), 'utf8');
  const from = html.indexOf('function lum(xMM');
  const to = html.indexOf('/* ============================== Berechnung');
  const values: Record<string, { value: string; checked?: boolean }> = { inpContrast: { value: '1' }, inpBright: { value: '0' }, inpInvert: { value: '', checked: false }, inpLRes: { value: '3' }, inpLAuto: { value: '', checked: true }, inpLMin: { value: '1' } };
  const S = { gray: Float32Array.from({ length: img.w * img.h }, (_, i) => 0.2126 * img.data[i * 4]! + 0.7152 * img.data[i * 4 + 1]! + 0.0722 * img.data[i * 4 + 2]!), gw: img.w, gh: img.h };
  const context = vm.createContext({ $: (id: string) => values[id], S, activeMask: null, W, H, out: null });
  vm.runInContext(`${html.slice(from, to)}\nout = styleLineart(W, H);`, context);
  return context.out as Strokes;
}
