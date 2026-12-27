import { EngineError } from '../engine/errors.ts';
import { checkImage, checkPixels } from '../engine/imaging/header.ts';
import type { Rgba } from '../engine/imaging/raster.ts';

/** Entpackt ein Bild, richtig herum gedreht. Die Größe wird vorher am Dateikopf geprüft. */
export async function decodeImage(data: ArrayBuffer): Promise<Rgba> {
  const { type } = checkImage(new Uint8Array(data));
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([data], { type: `image/${type}` }), { imageOrientation: 'from-image' });
  } catch {
    throw type === 'heic'
      ? new EngineError('image-heic', { de: 'HEIC kann dieser Browser nicht lesen. Öffne die Seite in Safari oder speichere das Foto als JPEG.', en: 'This browser cannot read HEIC. Open the page in Safari or save the photo as JPEG.' })
      : new EngineError('image-broken', { de: 'Das Bild ist beschädigt.', en: 'The image is damaged.' });
  }
  try {
    const { width: w, height: h } = bitmap;
    checkPixels(w, h);
    const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new EngineError('image-memory', { de: 'Für dieses Bild reicht der Speicher nicht.', en: 'Not enough memory for this image.' });
    ctx.drawImage(bitmap, 0, 0);
    return { w, h, data: ctx.getImageData(0, 0, w, h).data };
  } finally {
    bitmap.close();
  }
}
