import { useEffect, useState } from 'react';
import { sceneItem } from '../../app/scene.ts';
import { newLayer } from '../../app/layers.ts';
import type { LayerDrawing } from '../../engine/plot/document.ts';
import type { LayerContent, Pen } from '../../engine/types.ts';
import { useEditor } from '../../store/editor.ts';
import type { SceneItem } from '../../ui/canvas/index.ts';
import { tasks } from '../../workers/client.ts';

/**
 * Kleine Bilder von Generatoren und Schattierungen. Sie sind grob gerechnet und liegen deshalb in einem eigenen
 * Vorrat, nie bei den fertigen Zeichnungen der Ebenen (`app/drawings.ts`).
 */
const MOST = 60;
const shelf = new Map<string, SceneItem[]>();

export function usePreview(content: LayerContent | null, pen: Pen, exact = false): readonly SceneItem[] | null {
  const key = content && JSON.stringify([content, pen.color, pen.width, exact]);
  const [, wake] = useState(0);
  useEffect(() => {
    if (!key || !content || shelf.has(key)) return;
    const stop = new AbortController();
    const layer = newLayer(content, 'preview', { x: 0, y: 0 }, pen);
    void tasks.run('draw', { layer, paper: useEditor.getState().doc.paper, ...(!exact && { preview: true }) }, { signal: stop.signal, limit: 20 }).then(
      (drawing: LayerDrawing) => {
        shelf.set(key, [sceneItem(layer, { drawing, state: 'ready', progress: null, error: null })]);
        for (const old of shelf.keys()) if (shelf.size > MOST) shelf.delete(old);
        wake((n) => n + 1);
      },
      () => undefined,
    );
    return () => stop.abort();
    // Der Schlüssel enthält Inhalt und Stift.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return key ? (shelf.get(key) ?? null) : null;
}
