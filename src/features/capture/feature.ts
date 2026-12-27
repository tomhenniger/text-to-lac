import { lazy } from 'react';
import { defineFeature } from '../../app/feature.ts';
import { go } from '../../app/route.ts';

export const feature = defineFeature({
  id: 'capture',
  commands: [
    { id: 'capture.open', menu: 'file', group: 20, order: 10, icon: 'stift', label: { de: 'Handschrift erfassen …', en: 'Capture handwriting…' }, words: 'schrift eigene vorlage foto own font', run: () => go('erfassen') },
  ],
  views: [{ id: 'erfassen', title: { de: 'Handschrift erfassen', en: 'Capture handwriting' }, component: lazy(() => import('./capture.tsx')) }],
});
