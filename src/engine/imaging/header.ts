import { EngineError } from '../errors.ts';

export type ImageType = 'png' | 'jpeg' | 'webp' | 'gif' | 'heic' | 'avif';
export interface ImageHeader {
  type: ImageType;
  /** null bei HEIC und AVIF, dort steht die Größe tief in der Datei. */
  size: { w: number; h: number } | null;
}
export const MAX_IMAGE_PIXELS = 50e6;

/** Art und Größe aus dem Dateikopf, bevor irgendetwas entpackt wird. null = kein Bild, das wir lesen. */
export function readImageHeader(b: Uint8Array): ImageHeader | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (at: number, n = 4): string => String.fromCharCode(...b.subarray(at, at + n));
  if (b.length < 32) return null;
  if (v.getUint32(0) === 0x89504e47 && tag(12) === 'IHDR') return { type: 'png', size: { w: v.getUint32(16), h: v.getUint32(20) } };
  if (tag(0, 3) === 'GIF') return { type: 'gif', size: { w: v.getUint16(6, true), h: v.getUint16(8, true) } };
  if (tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const kind = tag(12);
    if (kind === 'VP8X') return { type: 'webp', size: { w: 1 + (v.getUint32(24, true) & 0xffffff), h: 1 + (v.getUint32(26, true) >>> 8) } };
    if (kind === 'VP8L') {
      const bits = v.getUint32(21, true);
      return { type: 'webp', size: { w: 1 + (bits & 0x3fff), h: 1 + ((bits >>> 14) & 0x3fff) } };
    }
    return kind === 'VP8 ' ? { type: 'webp', size: { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff } } : null;
  }
  if (tag(4) === 'ftyp') {
    const brands = tag(8, Math.min(v.getUint32(0), 64) - 8);
    if (/avi[fs]/.test(brands)) return { type: 'avif', size: null };
    return /hei[cxms]|hev[cx]|mif1|msf1/.test(brands) ? { type: 'heic', size: null } : null;
  }
  if (v.getUint16(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++;
      continue;
    }
    // SOF0 bis SOF15 ohne DHT, JPG und DAC tragen die Bildgröße.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { type: 'jpeg', size: { w: v.getUint16(i + 7), h: v.getUint16(i + 5) } };
    i += 2 + v.getUint16(i + 2);
  }
  return null;
}

/** Wirft mit einem Text für die Oberfläche, wenn das Bild nicht gelesen werden kann oder zu groß ist. */
export function checkImage(b: Uint8Array): ImageHeader {
  const head = readImageHeader(b);
  if (!head) throw new EngineError('image-type', { de: 'Das ist kein Bild, das sich lesen lässt. Möglich sind JPEG, PNG, WebP, GIF und auf Apple-Geräten HEIC.', en: 'This image format is not supported. Use JPEG, PNG, WebP, GIF or, on Apple devices, HEIC.' });
  if (head.size) checkPixels(head.size.w, head.size.h);
  return head;
}

export function checkPixels(w: number, h: number): void {
  if (!(w > 0) || !(h > 0)) throw new EngineError('image-broken', { de: 'Das Bild ist beschädigt.', en: 'The image is damaged.' });
  if (w * h > MAX_IMAGE_PIXELS) throw new EngineError('image-too-large', { de: 'Das Bild hat mehr als 50 Megapixel.', en: 'The image has more than 50 megapixels.' });
}
