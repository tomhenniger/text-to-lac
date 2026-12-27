import { flush, useEditor } from '../store/editor.ts';

/**
 * Läuft die Seite noch, während eine neue Fassung ausgerollt wird, fehlen die alten Dateien, die erst bei Bedarf geladen
 * werden. Dann sichern und neu laden, aber nur, wenn wirklich eine neue Fassung da ist: Ohne Netz wäre die Seite weg.
 */
export function watchUpdate(entry: string): void {
  const own = entry.slice(entry.lastIndexOf('/') + 1);
  addEventListener('vite:preloadError', () => void renew(own).catch(() => undefined));
}
async function renew(own: string): Promise<void> {
  const page = await fetch(location.pathname, { cache: 'no-cache' });
  if (!page.ok || (await page.text()).includes(own)) return;
  await flush();
  if (useEditor.getState().saving === 'saved') location.reload();
}
