import { type CSSProperties, lazy, type ReactNode, Suspense, useCallback, useEffect, useLayoutEffect, useMemo } from 'react';
import { transformer } from '../engine/geometry.ts';
import type { Doc, Layer, Transform } from '../engine/types.ts';
import { useTexts } from '../i18n/index.ts';
import { dropStep, edit, select, useEditor } from '../store/editor.ts';
import { useSettings } from '../store/settings.ts';
import { type Box, type CanvasTool, handTool, type Phase, SheetCanvas, type TransformKind } from '../ui/canvas/index.ts';
import { useDead } from './use-dead.ts';
import { gesture, gesturing, useGesturing } from './drawings.ts';
import { setGuides, useGuides } from './guides.ts';
import { historyLabel } from './layers.ts';
import { useScene } from './scene.ts';
import { type Stage, useStageStore } from './stage.ts';
import { texts } from './texts.ts';
import { useTool } from './tool.ts';
import { sheet } from './ui-state.ts';

const WORDS: Record<TransformKind | 'frame', readonly [string, string]> = { move: ['verschoben', 'Moved'], scale: ['skaliert', 'Resized'], rotate: ['gedreht', 'Rotated'], frame: ['neu umbrochen', 'Reflowed'] };

/** Eine Geste auf dem Blatt ist ein Schritt; Escape lässt keine Spur. */
let open: { edited: boolean } | null = null;
export function gestureStep(ids: readonly string[], kind: TransformKind | 'frame', phase: Phase, change: (l: Layer) => Layer): void {
  if (phase === 'cancel') {
    if (open?.edited) dropStep();
    if (open) gesture(false);
    open = null;
    return;
  }
  if (!open) {
    open = { edited: false };
    gesture(true);
  }
  const before = useEditor.getState().doc;
  edit(historyLabel(ids, ...WORDS[kind]), (d) => ({ ...d, layers: d.layers.map((l) => (ids.includes(l.id) && !l.locked ? change(l) : l)) }), `blatt/${kind}/${ids.join()}`);
  open.edited ||= useEditor.getState().doc !== before;
  if (phase === 'end') {
    open = null;
    gesture(false);
  }
}

const onTransform = (next: ReadonlyMap<string, Transform>, kind: TransformKind, phase: Phase): void => gestureStep([...next.keys()], kind, phase, (l) => ({ ...l, transform: next.get(l.id)! }));
/** Seitlicher Griff eines Textes: neue Breite, und links gezogen rückt der Ursprung mit. Ein Rahmen ändert auch seine Höhe. */
const onResize = (id: string, frame: Box, phase: Phase): void =>
  gestureStep([id], 'frame', phase, (l) => {
    if (l.type !== 'text') return l;
    const [x, y] = transformer(l.transform)([frame.minX, l.frame ? frame.minY : 0]);
    const round = (v: number): number => Math.round(v * 10) / 10;
    return { ...l, width: round(frame.maxX - frame.minX), ...(l.frame && { frame: { ...l.frame, height: round(frame.maxY - frame.minY) } }), transform: { ...l.transform, x, y } };
  });

/** Was sich beim Widerrufen und Wiederholen geändert hat, samt alter Lage. */
let flash: { ids: string[]; from: Transform | undefined } | null = null;
export function changedLayers(before: Doc, after: Doc): { ids: string[]; from: Transform | undefined } {
  const old = new Map(before.layers.map((l) => [l.id, l]));
  const changed = after.layers.filter((l) => old.get(l.id) !== l);
  const only = changed.length === 1 ? old.get(changed[0]!.id) : undefined;
  return { ids: changed.map((l) => l.id), from: only && only.transform !== changed[0]!.transform ? only.transform : undefined };
}
export function watchTravel(): () => void {
  return useEditor.subscribe((s, old) => {
    if (s.doc === old.doc || s.doc.id !== old.doc.id || gesturing()) return;
    const undone = s.future[0]?.doc === old.doc && s.past.length < old.past.length;
    const redone = old.future[0]?.doc === s.doc && s.future.length < old.future.length;
    if (undone || redone) flash = changedLayers(old.doc, s.doc);
  });
}

const UnderlayImage = lazy(() => import('./underlay.tsx').then((m) => ({ default: m.UnderlayImage })));
const NONE: readonly string[] = [];
const viewOnly: CanvasTool = { ...handTool, id: 'view' };

/** Die Zeichenfläche mit dem offenen Dokument. Es gibt sie einmal; Ansichten bestellen über `useStage`, was sie zeigen soll. */
export function AppSheet({ children }: { children?: ReactNode }) {
  const stage = useStageStore((s) => s.stage);
  return stage && <Sheet stage={stage}>{children}</Sheet>;
}
function Sheet({ stage, children }: { stage: Stage; children?: ReactNode }) {
  const t = useTexts(texts);
  const paper = useEditor((s) => s.doc.paper);
  const docId = useEditor((s) => s.doc.id);
  const underlay = useEditor((s) => s.doc.underlay);
  const selection = useEditor((s) => s.selection);
  const scene = useScene();
  const guides = useGuides((s) => s.guides);
  const snap = useSettings((s) => s.snap);
  const showGuides = useSettings((s) => s.guides);
  const tool = useTool((s) => s.canvas);
  const busy = useGesturing((s) => s.active);
  const { hide, frame } = stage;
  const items = useMemo(() => (hide === 'all' ? [] : hide ? scene.filter((i) => !hide.includes(i.id)) : scene), [scene, hide]);
  const dead = useDead();
  const overlays = useMemo(() => [...(dead ? [dead.redInk] : []), ...(stage.overlays ?? [])], [dead, stage.overlays]);
  const { left, right, bottom } = stage.insets;
  const guide = useCallback((next: Parameters<typeof setGuides>[0], phase: Phase) => setGuides(next, phase !== 'move'), []);

  useLayoutEffect(() => {
    if (!flash) return;
    const { ids, from } = flash;
    flash = null;
    if (ids.length) sheet.flash(ids, from);
  }, [scene]);
  // Ein anderes Dokument beginnt eingepasst, eine andere Ansicht mit ihrem Ausschnitt.
  useEffect(() => void sheet.fit(frame ?? (sheet.whole ? 'whole' : 'sheet'), false), [docId, frame]);

  return (
    <SheetCanvas
      view={sheet}
      label={t.sheet}
      paper={paper}
      items={items}
      selection={stage.tool === null ? NONE : selection}
      tool={stage.tool === null ? viewOnly : (stage.tool ?? tool)}
      readOnly={stage.tool === null}
      insets={stage.insets}
      fillWidth={stage.fillWidth ?? false}
      lifted={busy ? selection : NONE}
      guides={guides}
      showGuides={stage.guides ?? false ? showGuides : false}
      snap={snap}
      rulers={stage.rulers ?? false}
      overlays={overlays}
      under={
        stage.under !== undefined ? stage.under : (
          <>
            {underlay?.visible && <Suspense fallback={null}><UnderlayImage underlay={underlay} /></Suspense>}
            {dead && <dead.DeadZones paper={paper} />}
          </>
        )
      }
      {...(stage.onActivate && { onActivate: stage.onActivate })}
      onSelect={select}
      onTransform={onTransform}
      onResize={onResize}
      onGuides={guide}
    >
      {stage.over}
      {dead && stage.under === undefined && <div style={{ '--links': `${left}px`, '--rechts': `${right}px`, '--unten': `${bottom}px` } as CSSProperties}><dead.DeadHint /></div>}
      {children}
    </SheetCanvas>
  );
}
