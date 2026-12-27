import { lazy } from 'react';
import { defineFeature } from '../../app/feature.ts';
import { createZoomTool, handTool } from '../../ui/canvas/index.ts';
import { SELECT } from '../../app/tool.ts';
import { layerCommands } from './commands.ts';

const properties = (name: 'Properties' | 'PropertiesMenu') => lazy(() => import('./properties.tsx').then((m) => ({ default: m[name] })));
const panel = (name: 'Layers' | 'LayerCount' | 'LayerFoot' | 'Pens' | 'History') => lazy(() => import('./panels.tsx').then((m) => ({ default: m[name] })));
const options = (name: 'TextOptions' | 'PenOptions' | 'BezierOptions' | 'NodeOptions' | 'EraserOptions' | 'TraceOptions' | 'ShapeOptions') => lazy(() => import('./tool-options.tsx').then((m) => ({ default: m[name] })));

export const feature = defineFeature({
  id: 'studio',
  commands: layerCommands,
  tools: [
    { id: SELECT, label: { de: 'Auswahl', en: 'Select' }, icon: 'auswahl', shortcut: 'V', group: 0, order: 0, load: () => { throw new Error('immer geladen'); }, options: lazy(() => import('./select-options.tsx')) },
    { id: 'text', label: { de: 'Text', en: 'Text' }, icon: 'text', shortcut: 'T', group: 10, order: 0, load: async () => (await import('./text-tool.ts')).textTool, options: options('TextOptions') },
    { id: 'pen', label: { de: 'Stift', en: 'Pen' }, icon: 'stift', shortcut: 'B', group: 10, order: 10, load: async () => (await import('./pen-tool.ts')).penTool, options: options('PenOptions') },
    { id: 'bezier', label: { de: 'Kurven', en: 'Curves' }, icon: 'bezier', shortcut: 'P', group: 10, order: 20, load: async () => (await import('./bezier-tool.ts')).bezierTool, options: options('BezierOptions') },
    { id: 'nodes', label: { de: 'Knoten', en: 'Nodes' }, icon: 'knoten', shortcut: 'A', group: 10, order: 30, load: async () => (await import('./node-tool.ts')).nodeTool, options: options('NodeOptions') },
    { id: 'eraser', label: { de: 'Radierer', en: 'Eraser' }, icon: 'radierer', shortcut: 'E', group: 10, order: 40, load: async () => (await import('./pen-tool.ts')).eraserTool, options: options('EraserOptions') },
    { id: 'trace', label: { de: 'Nachzeichnen', en: 'Trace' }, icon: 'nachzeichnen', shortcut: 'N', group: 20, order: 0, load: async () => (await import('./place-tool.ts')).traceTool, options: options('TraceOptions') },
    { id: 'shapes', label: { de: 'Formen und Generatoren', en: 'Shapes and generators' }, icon: 'formen', shortcut: 'U', group: 20, order: 10, more: true, load: async () => (await import('./place-tool.ts')).shapeTool, options: options('ShapeOptions') },
    { id: 'hand', label: { de: 'Hand', en: 'Hand' }, icon: 'hand', shortcut: 'H', group: 30, order: 0, load: () => handTool },
    { id: 'zoom', label: { de: 'Zoom', en: 'Zoom' }, icon: 'zoom', shortcut: 'Z', group: 30, order: 10, load: createZoomTool },
  ],
  panels: [
    { id: 'properties', icon: 'regler', label: { de: 'Eigenschaften', en: 'Properties' }, dock: 'top', order: 0, component: properties('Properties'), end: properties('PropertiesMenu') },
    { id: 'layers', icon: 'alleKopie', label: { de: 'Ebenen', en: 'Layers' }, dock: 'middle', order: 0, component: panel('Layers'), end: panel('LayerCount'), foot: panel('LayerFoot') },
    { id: 'pens', icon: 'stift', label: { de: 'Stifte', en: 'Pens' }, dock: 'bottom', order: 0, component: panel('Pens') },
    { id: 'history', icon: 'uhr', label: { de: 'Verlauf', en: 'History' }, dock: 'bottom', order: 10, component: panel('History') },
  ],
  toolFoot: lazy(() => import('./stage.tsx')),
});
