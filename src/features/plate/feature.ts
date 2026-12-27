import { lazy } from 'react';
import { defineFeature } from '../../app/feature.ts';

export const feature = defineFeature({
  id: 'plate',
  views: [{ id: 'platte', title: { de: 'Foto der Platte', en: 'Photo of the plate' }, component: lazy(() => import('./plate.tsx')) }],
});
