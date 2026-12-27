import { lazy, Suspense, useEffect, useMemo } from 'react';
import { useOptionsBar, useStageParts } from '../../app/stage.ts';
import { chooseTool, SELECT, useTool } from '../../app/tool.ts';
import { sheet } from '../../app/ui-state.ts';
import { useEditor } from '../../store/editor.ts';
import { useSettings } from '../../store/settings.ts';
import { useTexts } from '../../i18n/index.ts';
import { Button } from '../../ui/button.tsx';
import { DensityProvider } from '../../ui/context.tsx';
import { layerOf } from './edit.ts';
import ToolPen from './pen-picker.tsx';
import { usePenUp } from './pen-up.ts';
import { pipetteTool } from './pipette.ts';
import { setStudio, useDraft, useNodes, useStrokes, useStudio, useTextEdit } from './state.ts';
import { strokeTool } from './stroke-tool.ts';
import { penTexts } from './texts.ts';
import { UnderlayImage } from './underlay.tsx';

const TextEditor = lazy(() => import('./text-editor.tsx'));
const TraceStage = lazy(() => import('./trace-stage.tsx'));

/** Beides lädt erst, wer es gebraucht hat: Ohne offenen Text und ohne angefangenen Pfad gibt es nichts aufzuräumen. */
const leaveText = (): void => void (useTextEdit.getState().id && import('./text-tool.ts').then((m) => m.leaveText()));
const finishDraft = (): void => void (useDraft.getState().count && import('./bezier-tool.ts').then((m) => m.finishDraft()));

/** Die Werkzeuge laden mit der ersten Bewegung, damit der erste Klick schon dem neuen gehört. */
const warmUp = (): void => void Promise.allSettled([import('./text-tool.ts'), import('./pen-tool.ts'), import('./bezier-tool.ts'), import('./node-tool.ts'), import('./tool-options.tsx')]);

/** Steht unten in der Werkzeugleiste und bestellt nebenbei, was der Pro-Modus über und unter der Tinte braucht. */
export default function StudioFoot() {
  const toolId = useTool((s) => s.id);
  const { pipette, pick, traceView } = useStudio();
  const editing = useTextEdit((s) => s.id);
  const selection = useEditor((s) => s.selection);
  const underlay = useEditor((s) => s.doc.underlay?.visible === true);
  const only = useEditor((s) => (s.selection.length === 1 ? s.doc.layers.find((l) => l.id === s.selection[0]) : undefined));
  const photo = only?.type === 'trace' || only?.type === 'image';
  const penUp = usePenUp(useSettings((s) => s.penUpMoves));

  const over = useMemo(
    () =>
      editing || (photo && traceView !== 'sheet') ? (
        <DensityProvider value="pro">
          <Suspense fallback={null}>{editing ? <TextEditor /> : <TraceStage />}</Suspense>
        </DensityProvider>
      ) : undefined,
    [editing, photo, traceView],
  );
  const under = useMemo(() => (underlay ? <UnderlayImage /> : undefined), [underlay]);
  const tool = pipette ? pipetteTool : pick === 'stroke' && toolId === SELECT ? strokeTool : undefined;
  useEffect(() => useStageParts.setState({ tool, over, under, overlays: penUp }), [tool, over, under, penUp]);
  useEffect(
    () => () => {
      useStageParts.setState({ tool: undefined, over: undefined, under: undefined, overlays: undefined });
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
    if (id && (!layerOf(id) || selection[0] !== id)) leaveText();
  }, [selection]);
  useEffect(() => {
    if (toolId !== 'text') leaveText();
    if (toolId !== 'bezier') finishDraft();
    if (toolId !== SELECT && toolId !== 'text') setStudio({ target: null, pipette: false });
  }, [toolId]);
  useEffect(() => {
    if (!photo) setStudio({ traceView: 'sheet' });
  }, [photo]);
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
