import { crc32 } from '../output/zip.ts';
import type { Rgba } from './raster.ts';

async function deflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** PNG in 8 Bit RGB ohne Metadaten. Durchsichtigkeit wird vorher auf Weiß gerechnet. */
export async function encodePng(img: Rgba): Promise<Uint8Array<ArrayBuffer>> {
  const { w, h, data } = img;
  const raw = new Uint8Array(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) {
    let o = y * (w * 3 + 1) + 1;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = data[i + 3]! / 255;
      for (let c = 0; c < 3; c++) raw[o++] = Math.round(data[i + c]! * a + 255 * (1 - a));
    }
  }
  const head = new Uint8Array(13);
  const hv = new DataView(head.buffer);
  hv.setUint32(0, w);
  hv.setUint32(4, h);
  head.set([8, 2, 0, 0, 0], 8);
  const chunks: [string, Uint8Array][] = [
    ['IHDR', head],
    ['IDAT', await deflate(raw)],
    ['IEND', new Uint8Array(0)],
  ];
  const out = new Uint8Array(8 + chunks.reduce((s, [, d]) => s + 12 + d.length, 0));
  out.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const v = new DataView(out.buffer);
  let p = 8;
  for (const [type, d] of chunks) {
    v.setUint32(p, d.length);
    for (let i = 0; i < 4; i++) out[p + 4 + i] = type.charCodeAt(i);
    out.set(d, p + 8);
    v.setUint32(p + 8 + d.length, crc32(out.subarray(p + 4, p + 8 + d.length)));
    p += 12 + d.length;
  }
  return out;
}
