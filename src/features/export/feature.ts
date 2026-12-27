import { lazy } from 'react';
import { defineFeature } from '../../app/feature.ts';
import { go } from '../../app/route.ts';

export const feature = defineFeature({
  id: 'export',
  commands: [
    { id: 'export.open', menu: 'file', group: 30, icon: 'runterladen', label: { de: 'Exportieren …', en: 'Export…' }, words: 'svg gcode 3mf png drucken plotten print download', shortcut: 'Mod+E', enabled: (c) => c.doc.layers.length > 0, run: () => go('export') },
  ],
  views: [{ id: 'export', title: { de: 'Exportieren', en: 'Export' }, component: lazy(() => import('./export.tsx')) }],
});
