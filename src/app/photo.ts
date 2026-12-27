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

const urls = new Map<Blob, { url: string; users: number }>();
/** Adresse eines Bilds für `<img>`. Sie verfällt, sobald niemand sie mehr zeigt. */
export function useObjectUrl(file: Blob | null): string | null {
  const url = useMemo(() => {
    if (!file) return null;
    if (!urls.has(file)) urls.set(file, { url: URL.createObjectURL(file), users: 0 });
    return urls.get(file)!.url;
  }, [file]);
  useEffect(() => {
    if (!file) return;
    const entry = urls.get(file)!;
    entry.users++;
    return () => {
      entry.users--;
      // Beim Umhängen meldet sich der Nächste noch im selben Atemzug an.
      setTimeout(() => {
        if (entry.users || urls.get(file) !== entry) return;
        URL.revokeObjectURL(entry.url);
        urls.delete(file);
      });
    };
  }, [file]);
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
