import { expect, it } from 'vitest';
import { checkImage, readImageHeader } from '../../src/engine/imaging/header.ts';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { blankRgba } from '../../src/engine/imaging/raster.ts';

const bytes = (s: string, n = 64): Uint8Array => Uint8Array.from({ length: n }, (_, i) => s.charCodeAt(i) || 0);

it('liest Art und Größe aus dem Kopf', async () => {
  expect(readImageHeader(await encodePng(blankRgba(33, 21)))).toEqual({ type: 'png', size: { w: 33, h: 21 } });
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc4, 0, 3, 0, 0xff, 0xc2, 0, 17, 8, 0x0b, 0xd0, 0x0f, 0xc0, 3, ...new Array<number>(20).fill(0)]);
  expect(readImageHeader(jpeg)).toEqual({ type: 'jpeg', size: { w: 4032, h: 3024 } });
  expect(readImageHeader(bytes('\0\0\0\x18ftypheic\0\0\0\0mif1heic'))).toEqual({ type: 'heic', size: null });
  expect(readImageHeader(bytes('GIF89a\x10\0\x08\0'))).toEqual({ type: 'gif', size: { w: 16, h: 8 } });
});
it('lehnt Bildbomben, SVG und Bruchstücke ab', async () => {
  const bomb = await encodePng(blankRgba(2, 2));
  new DataView(bomb.buffer).setUint32(16, 60000);
  new DataView(bomb.buffer).setUint32(20, 60000);
  expect(() => checkImage(bomb)).toThrow(/Megapixel/);
  for (const s of ['<svg xmlns="http://www.w3.org/2000/svg">', '', '\xff\xd8', '%PDF-1.4']) expect(() => checkImage(bytes(s))).toThrow(/kein Bild/);
  expect(() => checkImage(new Uint8Array(3))).toThrow();
});
