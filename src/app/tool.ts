import { create } from 'zustand';
import type { CanvasTool } from '../ui/canvas/index.ts';
import { createSelectTool } from '../ui/canvas/index.ts';
import { TOOLS } from './features.ts';
import { report } from './notify.ts';

export const SELECT = 'select';
const select = createSelectTool();
const loaded = new Map<string, CanvasTool>([[SELECT, select]]);

/** Aktives Werkzeug. `canvas` ist erst das neue, wenn es geladen ist; bis dahin wirkt das alte weiter. */
export const useTool = create<{ id: string; canvas: CanvasTool; before: string }>(() => ({ id: SELECT, canvas: select, before: SELECT }));

export function chooseTool(id: string): void {
  const now = useTool.getState();
  if (now.id === id) {
    // Auch wer das aktive Werkzeug noch einmal nimmt, will zurück aufs Blatt: Wer zuhört, erfährt davon.
    useTool.setState({});
    return;
  }
  const canvas = loaded.get(id);
  useTool.setState({ id, before: now.id, ...(canvas && { canvas }) });
  if (canvas) return;
  const def = TOOLS.find((t) => t.id === id);
  if (!def) return;
  void Promise.resolve(def.load()).then((tool) => {
    loaded.set(id, tool);
    if (useTool.getState().id === id) useTool.setState({ canvas: tool });
  }, report);
}
