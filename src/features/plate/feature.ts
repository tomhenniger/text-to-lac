import { lazy } from 'react';
import { defineFeature } from '../../app/feature.ts';
import { go } from '../../app/route.ts';

export const feature = defineFeature({
  id: 'plate',
  commands: [
    { id: 'plate.photo', menu: 'file', group: 20, order: 20, icon: 'kamera', label: { de: 'Foto der Platte …', en: 'Photo of the plate…' }, words: 'papier formular lage kamera druckbett form bed camera', run: () => go('platte') },
    { id: 'plate.calibrate', menu: 'file', group: 20, order: 30, icon: 'ausrichten', label: { de: 'Lage einmessen …', en: 'Calibrate position…' }, words: 'versatz drucker kreuz lineal offset printer ruler', run: () => go('einmessen') },
  ],
  views: [
    { id: 'platte', title: { de: 'Foto der Platte', en: 'Photo of the plate' }, component: lazy(() => import('./plate.tsx')) },
    { id: 'einmessen', title: { de: 'Lage einmessen', en: 'Calibrate position' }, component: lazy(() => import('./calibrate.tsx')) },
  ],
});
