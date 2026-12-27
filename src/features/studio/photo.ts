import { useEffect, useState } from 'react';
import { errorLabel } from '../../app/notify.ts';
import { homography } from '../../engine/imaging/homography.ts';
import { unwarp } from '../../engine/imaging/image.ts';
import type { Rgba } from '../../engine/imaging/raster.ts';
import { FULL_QUAD, type Quad, quadAspect } from '../../engine/trace/sheet.ts';
import type { Label, Point } from '../../engine/types.ts';
import { read } from '../../store/db.ts';
import { tasks } from '../../workers/client.ts';

/** Fotos zum Anzeigen: verkleinert vom Worker, weil nicht jeder Browser jedes Format selbst zeigt. */
const SIDE = 1400;
const raw = new Map<string, Promise<Rgba>>();
function load(imageId: string): Promise<Rgba> {
  let job = raw.get(imageId);
  if (!job) {
    job = tasks.run('preview', { imageId, longest: SIDE });
    job.catch(() => raw.delete(imageId));
    raw.set(imageId, job);
    for (const key of raw.keys()) if (raw.size > 4) raw.delete(key);
  }
  return job;
}

/** Bild als Adresse für `<img>`. Der Aufrufer gibt sie wieder frei. */
async function toUrl(img: Rgba): Promise<string> {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: img.w, height: img.h });
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  return URL.createObjectURL(blob!);
}
/** Das Blatt aus dem Foto, gerade gerückt, so wie die Nachzeichnung es sieht. */
export function straighten(img: Rgba, corners: Quad | null): Rgba {
  if (!corners || corners === FULL_QUAD) return img;
  const w = Math.max(16, Math.round(((corners[1][0] - corners[0][0] + corners[2][0] - corners[3][0]) / 2) * img.w));
  const h = Math.max(16, Math.round(w * quadAspect(corners, img.w, img.h)));
  const map = homography([[0, 0], [w, 0], [w, h], [0, h]], corners.map(([x, y]): Point => [x * img.w, y * img.h]));
  return map && w < 4000 && h < 4000 ? unwarp(img, map, w, h) : img;
}

export interface Photo {
  src: string;
  /** Breite durch Höhe. */
  ratio: number;
}
/** `corners`: gerade gerückt; `null`: das ganze Foto. */
export function usePhoto(imageId: string | null, corners: Quad | null): { photo: Photo | null; error: Label | null } {
  const key = JSON.stringify([imageId, corners]);
  const [shown, setShown] = useState<{ key: string; photo: Photo | null; error: Label | null }>({ key: '', photo: null, error: null });
  useEffect(() => {
    let live = true;
    let url = '';
    const [id, quad] = JSON.parse(key) as [string | null, Quad | null];
    if (!id) return;
    void load(id)
      .then(async (img) => {
        const flat = straighten(img, quad);
        url = await toUrl(flat);
        if (live) setShown({ key, photo: { src: url, ratio: flat.w / flat.h }, error: null });
        else URL.revokeObjectURL(url);
      })
      .catch((e: unknown) => live && setShown({ key, photo: null, error: errorLabel(e) }));
    return () => {
      live = false;
      // Das alte Bild bleibt stehen, bis das neue da ist.
      if (url) setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
  }, [key]);
  return { photo: shown.photo, error: shown.key === key ? shown.error : null };
}

const names = new Map<string, string>();
/** Dateiname zu einer Kennung, für „aus haus.jpg“. */
export function useAssetName(id: string | null): string {
  const [name, setName] = useState({ id, text: id ? (names.get(id) ?? '') : '' });
  useEffect(() => {
    let live = true;
    if (id) void read('assets', id).then((a) => {
      if (a) names.set(id, a.name);
      if (live) setName({ id, text: a?.name ?? '' });
    }, () => undefined);
    return () => void (live = false);
  }, [id]);
  return name.id === id ? name.text : '';
}
