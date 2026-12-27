import { lazy } from 'react';
import { defineFeature } from '../../app/feature.ts';

const pending = lazy(() => import('../../app/pending.tsx').then((m) => ({ default: m.Pending })));

export const feature = defineFeature({
  id: 'simple',
  views: [
    { id: '', mode: 'simple', title: { de: 'Start', en: 'Home' }, component: lazy(() => import('./start.tsx')) },
    { id: 'text', mode: 'simple', canvas: true, title: { de: 'Text schreiben', en: 'Write text' }, component: lazy(() => import('./text.tsx')) },
    { id: 'anlass', mode: 'simple', canvas: true, title: { de: 'Brief, Karte, Etiketten', en: 'Letters, cards, labels' }, component: lazy(() => import('./occasion.tsx')) },
    // Gehört dem Lauf für den einfachen Modus; im Pro-Modus übernehmen Werkzeug und Bereich.
    { id: 'nachzeichnen', title: { de: 'Zeichnung nachzeichnen', en: 'Trace a drawing' }, component: pending },
    { id: 'werkzeuge', title: { de: 'Generatoren', en: 'Generators' }, component: pending },
  ],
});
