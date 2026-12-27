import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { dropTarget } from './files.ts';

/** Fotos für Erfassen und Platte. Sie gehen nur in den Worker dieser Seite, nie ins Netz. */
export const PHOTO_TYPES = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'avif'] as const;
export const isPhoto = (f: File): boolean => f.type.startsWith('image/') || PHOTO_TYPES.some((x) => f.name.toLowerCase().endsWith(`.${x}`));

/** Öffnet auf Telefon und Tablet gleich die Kamera; ohne Kamera kommt die Dateiauswahl. */
export function takePhoto(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
    input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    document.body.append(input);
    const done = (f: File | null): void => {
      input.remove();
      resolve(f);
    };
    input.addEventListener('change', () => done(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => done(null));
    input.click();
  });
}

/** Adresse eines Bilds für `<img>`, die mit ihm wieder verschwindet. */
export function useObjectUrl(file: Blob | null): string | null {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

/** Nimmt auf dieser Ansicht fallen gelassene Dateien an. Wahr, solange welche darüber schweben. */
export function useDrop(take: (files: File[]) => void): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(take);
  useLayoutEffect(() => void (latest.current = take));
  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    dropTarget.take = (files) => {
      setOver(false);
      latest.current(files);
    };
    addEventListener('dragover', (e) => setOver(e.dataTransfer?.types.includes('Files') ?? false), { signal });
    addEventListener('dragleave', (e) => !e.relatedTarget && setOver(false), { signal });
    return () => {
      dropTarget.take = null;
      stop.abort();
    };
  }, []);
  return over;
}
