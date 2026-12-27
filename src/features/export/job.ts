import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { useDrawings } from '../../app/drawings.ts';
import { report } from '../../app/notify.ts';
import type { PlotGroup } from '../../engine/output/guard.ts';
import { placeLayers } from '../../engine/plot/document.ts';
import type { Doc, Layer, Paper } from '../../engine/types.ts';
import { useEditor } from '../../store/editor.ts';
import { tasks } from '../../workers/client.ts';

export type Format = 'lac' | 'svg' | 'png' | 'handschrift';
interface Choice {
  doc: string;
  format: Format;
  /** null = der Name des Projekts. */
  name: string | null;
  /** Kennungen der Stifte; leer = wie sie auf dem Blatt vorkommen. */
  order: string[];
  split: boolean;
  /** Überstehendes in der Datei abschneiden; das Projekt bleibt ganz. */
  clip: boolean;
}
const fresh = (doc: string): Choice => ({ doc, format: 'lac', name: null, order: [], split: false, clip: false });
/** Wahl beim Ausgeben. Bleibt beim Hin und Her zwischen Blatt und Ausgabe, gilt nur für dieses Dokument. */
const useChoices = create<Choice>(() => fresh(''));
export function useChoice(): [Choice, (change: Partial<Choice>) => void] {
  const doc = useEditor((s) => s.doc.id);
  const now = useChoices();
  const choice = useMemo(() => (now.doc === doc ? now : fresh(doc)), [now, doc]);
  return [choice, (change) => useChoices.setState({ ...choice, ...change })];
}

export interface Routed {
  doc: Doc;
  paper: Paper;
  groups: PlotGroup[];
}
/** Alle Striche des Blatts mit kurzen Wegen. Der alte Stand bleibt, bis der neue da ist; `waiting` sagt, dass gerechnet wird. */
export function useRouted(): { routed: Routed | null; waiting: boolean; failed: Layer[] } {
  const doc = useEditor((s) => s.doc);
  const drawn = useDrawings((s) => s.byLayer);
  const [routed, setRouted] = useState<Routed | null>(null);
  const visible = doc.layers.filter((l) => l.visible);
  const drawing = visible.some((l) => (drawn.get(l.id)?.state ?? 'busy') === 'busy');
  useEffect(() => {
    if (drawing) return;
    const stop = new AbortController();
    const drawings = new Map([...drawn].flatMap(([id, d]) => (d.drawing ? [[id, d.drawing] as const] : [])));
    const groups = placeLayers(doc, drawings);
    tasks.run('route', { groups }, { key: 'route', signal: stop.signal }).then((next) => setRouted({ doc, paper: doc.paper, groups: next }), report);
    return () => stop.abort();
  }, [doc, drawn, drawing]);
  return { routed, waiting: drawing || routed?.doc !== doc, failed: visible.filter((l) => drawn.get(l.id)?.state === 'failed') };
}
