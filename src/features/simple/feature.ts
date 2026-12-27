import { lazy } from 'react';
import { defineFeature, type FileHandler } from '../../app/feature.ts';

/** Dateien für einen Generator: Im einfachen Modus öffnen sie ihn, sonst kommen sie gleich aufs Blatt. */
const own = (extensions: readonly string[], tile: string): FileHandler => ({ extensions, order: 90, own: true, open: async (file, at) => (await import('./photo-in.ts')).bringIn(tile, file, at) });

export const feature = defineFeature({
  id: 'simple',
  views: [
    { id: '', mode: 'simple', title: { de: 'Start', en: 'Home' }, component: lazy(() => import('./start.tsx')) },
    { id: 'text', mode: 'simple', canvas: true, title: { de: 'Text schreiben', en: 'Write text' }, component: lazy(() => import('./text.tsx')) },
    { id: 'anlass', mode: 'simple', canvas: true, title: { de: 'Brief, Karte, Etiketten', en: 'Letters, cards, labels' }, component: lazy(() => import('./occasion.tsx')) },
    // Im Pro-Modus übernehmen Werkzeug und Bereich.
    { id: 'nachzeichnen', mode: 'simple', title: { de: 'Zeichnung nachzeichnen', en: 'Trace a drawing' }, component: lazy(() => import('./trace.tsx')) },
    { id: 'werkzeuge', title: { de: 'Generatoren', en: 'Generators' }, component: lazy(() => import('./generators.tsx')) },
  ],
  // Ein Foto im einfachen Modus wird nachgezeichnet, wo immer es hereinkommt.
  files: [{ extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif'], order: 90, own: true, open: async (file, at) => (await import('./photo-in.ts')).photoIn(file, at) }, own(['stl', 'obj', '3mf'], 'model'), own(['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'], 'wave')],
});
