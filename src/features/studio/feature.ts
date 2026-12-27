import { lazy } from 'react';
import { defineFeature } from '../../app/feature.ts';
import { createZoomTool, handTool } from '../../ui/canvas/index.ts';
import { SELECT } from '../../app/tool.ts';
import { layerCommands } from './commands.ts';

const panel = (name: 'Properties' | 'Layers' | 'LayerCount' | 'LayerFoot' | 'Pens' | 'History') => lazy(() => import('./panels.tsx').then((m) => ({ default: m[name] })));

export const feature = defineFeature({
  id: 'studio',
  commands: layerCommands,
  tools: [
    { id: SELECT, label: { de: 'Auswahl', en: 'Select' }, icon: 'auswahl', shortcut: 'V', group: 0, order: 0, load: () => { throw new Error('immer geladen'); }, options: lazy(() => import('./select-options.tsx')) },
    // Plätze der übrigen: Text 10/0, Stift 10/10, Bézier 10/20, Knoten 10/30, Radierer 10/40, Nachzeichnen 20/0, Formen 20/10.
    { id: 'hand', label: { de: 'Hand', en: 'Hand' }, icon: 'hand', shortcut: 'H', group: 30, order: 0, load: () => handTool },
    { id: 'zoom', label: { de: 'Zoom', en: 'Zoom' }, icon: 'zoom', shortcut: 'Z', group: 30, order: 10, load: createZoomTool },
  ],
  panels: [
    { id: 'properties', label: { de: 'Eigenschaften', en: 'Properties' }, dock: 'top', order: 0, component: panel('Properties') },
    { id: 'layers', label: { de: 'Ebenen', en: 'Layers' }, dock: 'middle', order: 0, component: panel('Layers'), end: panel('LayerCount'), foot: panel('LayerFoot') },
    { id: 'pens', label: { de: 'Stifte', en: 'Pens' }, dock: 'bottom', order: 0, component: panel('Pens') },
    { id: 'history', label: { de: 'Verlauf', en: 'History' }, dock: 'bottom', order: 10, component: panel('History') },
  ],
});
