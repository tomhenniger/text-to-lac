import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { report } from '../../app/notify.ts';
import { useOptionsBar, useStageParts } from '../../app/stage.ts';
import { chooseTool, SELECT, useTool } from '../../app/tool.ts';
import { stopDims } from '../../app/dims/state.ts';
import { sheet } from '../../app/ui-state.ts';
import { fillsPaper } from '../../engine/plot/fill.ts';
import { useEditor } from '../../store/editor.ts';
import { useSettings } from '../../store/settings.ts';
import { useTexts } from '../../i18n/index.ts';
import { Button } from '../../ui/button.tsx';
import type { CanvasTool } from '../../ui/canvas/index.ts';
import { DensityProvider } from '../../ui/context.tsx';
// Auch hier: Unter 1000 px Breite sind die Bereiche zu, Stiftwahl und Schreibmarke brauchen die Regeln trotzdem.
import './panels.css';
import ToolPen from './pen-picker.tsx';
import { usePenUp } from './pen-up.ts';
import { setStudio, useDraft, useNodes, useStrokes, useStudio, useTextEdit } from './state.ts';
import { penTexts } from './texts.ts';

const TextEditor = lazy(() => import('./text-editor.tsx'));
const TraceStage = lazy(() => import('./trace-stage.tsx'));

/** Beides lädt erst, wer es gebraucht hat: Ohne offenen Text und ohne angefangenen Pfad gibt es nichts aufzuräumen. */
const leaveText = (): void => void (useTextEdit.getState().id && import('./text-tool.ts').then((m) => m.leaveText()));
const finishDraft = (): void => void (useDraft.getState().count && import('./bezier-tool.ts').then((m) => m.finishDraft()));

/** Die Werkzeuge laden mit der ersten Bewegung, damit der erste Klick schon dem neuen gehört. */
const warmUp = (): void => void Promise.allSettled([import('./text-tool.ts'), import('./pen-tool.ts'), import('./bezier-tool.ts'), import('./node-tool.ts'), import('./tool-options.tsx'), import('./stroke-tool.ts'), import('./pipette.ts'), import('./layer-props.tsx'), import('./pen-choice.tsx')]);

const toSheet = (): void => setStudio({ traceView: 'sheet' });
/** Gilt, solange das Foto das Blatt verdeckt: Escape führt zurück, die Ebene bleibt ausgewählt. */
const coveredTool: CanvasTool = { id: 'compare', key: (e) => e.key === 'Escape' && (toSheet(), true) };

/** Steht unten in der Werkzeugleiste und bestellt nebenbei, was der Pro-Modus über der Tinte braucht. */
export default function StudioFoot() {
  const toolId = useTool((s) => s.id);
  const { pipette, pick, traceView } = useStudio();
  const editing = useTextEdit((s) => s.id);
  const selection = useEditor((s) => s.selection);
  const only = useEditor((s) => (s.selection.length === 1 ? s.doc.layers.find((l) => l.id === s.selection[0]) : undefined));
  const photo = only?.type === 'trace' || only?.type === 'image';
  const penUp = usePenUp(useSettings((s) => s.penUpMoves));

  const covered = photo && traceView !== 'sheet';
  const over = useMemo(
    () =>
      editing || covered ? (
        <DensityProvider value="pro">
          <Suspense fallback={null}>{editing ? <TextEditor /> : <TraceStage />}</Suspense>
        </DensityProvider>
      ) : undefined,
    [editing, covered],
  );
  const measured = toolId === SELECT && only !== undefined && fillsPaper(only);
  const special = pipette ? 'pipette' : pick === 'stroke' && toolId === SELECT ? 'stroke' : measured ? 'dims' : null;
  const [tools, setTools] = useState<{ pipette?: CanvasTool; stroke?: CanvasTool; dims?: CanvasTool }>({});
  const tool = covered && !editing ? coveredTool : special ? tools[special] : undefined;
  useEffect(() => {
    if (special === 'pipette') void import('./pipette.ts').then((m) => setTools((t) => ({ ...t, pipette: m.pipetteTool })), report);
    if (special === 'stroke') void import('./stroke-tool.ts').then((m) => setTools((t) => ({ ...t, stroke: m.strokeTool })), report);
    if (special !== 'dims') return;
    void import('./dims-tool.ts').then((m) => setTools((t) => ({ ...t, dims: m.dimsTool })), report);
    return stopDims;
  }, [special, only?.id]);
  useEffect(() => useStageParts.setState({ tool, over, overlays: penUp }), [tool, over, penUp]);
  useEffect(
    () => () => {
      useStageParts.setState({ tool: undefined, over: undefined, overlays: undefined });
      leaveText();
      finishDraft();
      setStudio({ target: null, pipette: false, traceView: 'sheet' });
      chooseTool(SELECT);
    },
    [],
  );
  // Ohne Ziel ist die Pipette sinnlos; wer ein anderes Werkzeug nimmt, ist mit Text und Pipette fertig.
  useEffect(() => {
    if (!selection.length) setStudio({ target: null, pipette: false });
    const id = useTextEdit.getState().id;
    if (id && selection[0] !== id) leaveText();
  }, [selection]);
  useEffect(() => {
    if (toolId !== 'text') leaveText();
    if (toolId !== 'bezier') finishDraft();
    if (toolId !== SELECT && toolId !== 'text') setStudio({ target: null, pipette: false });
  }, [toolId]);
  useEffect(() => {
    if (!photo) toSheet();
  }, [photo]);
  useEffect(() => useTool.subscribe(toSheet), []);
  useEffect(() => {
    const stop = new AbortController();
    const go = (): void => {
      stop.abort();
      warmUp();
    };
    for (const type of ['pointermove', 'keydown'] as const) addEventListener(type, go, { signal: stop.signal, passive: true });
    return () => stop.abort();
  }, []);
  // Marken, Knoten und Auswahl liegen auf der Zeichenfläche und nicht in React.
  useEffect(() => {
    const stops = [useStrokes, useNodes, useTextEdit, useStudio].map((store) => store.subscribe(() => sheet.schedule()));
    return () => stops.forEach((stop) => stop());
  }, []);
  const t = useTexts(penTexts);
  const names = useEditor((s) => (s.selection.length === 1 ? (s.doc.layers.find((l) => l.id === s.selection[0])?.name ?? '') : ''));
  const several = selection.length;
  useEffect(() => {
    if (!pipette) return;
    const content = (
      <>
        <span className="pl-3">{names ? <>{t.dropper} <b className="font-semibold">{names}</b> {t.dropperEnd}</> : t.dropperSeveral(several)}</span>
        <span className="ui-quiet">{t.dropperShift}</span>
        <span className="ml-auto">
          <Button variant="ghost" onClick={() => setStudio({ target: null, pipette: false })}>{t.cancel}</Button>
        </span>
      </>
    );
    useOptionsBar.setState({ bar: { icon: 'pipette', label: t.pipette, content } });
    return () => useOptionsBar.setState({ bar: null });
  }, [pipette, names, several, t]);
  return <ToolPen />;
}
