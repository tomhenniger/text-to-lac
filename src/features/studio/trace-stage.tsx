import { useState } from 'react';
import { report } from '../../app/notify.ts';
import { usePhoto } from '../../app/photo-view.ts';
import { cancelDrawing, useDrawings } from '../../app/drawings.ts';
import { useStageStore } from '../../app/stage.ts';
import { FULL_QUAD, type Quad } from '../../engine/trace/sheet.ts';
import type { Layer } from '../../engine/types.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { editLayer, useEditor } from '../../store/editor.ts';
import { Button } from '../../ui/button.tsx';
import { Segmented } from '../../ui/choice.tsx';
import { Ink } from '../../ui/ink.tsx';
import { Compare, Corners } from '../../ui/parts.tsx';
import { Busy, Notice } from '../../ui/status.tsx';
import { tasks } from '../../workers/client.ts';
import { setStudio, useStudio } from './state.ts';
import { traceTexts } from './layer-texts.ts';
import './layers.css';

export const setCorners = (id: string, corners: Quad | null): void => editLayer(id, { de: 'Blattecken verschoben', en: 'Moved sheet corners' }, (l) => (l.type === 'trace' ? { ...l, corners } : l), 'corners');

/** Foto und Ergebnis nebeneinander, oder das Foto mit den vier Ecken des Blatts. Liegt über dem freien Teil der Zeichenfläche. */
export default function TraceStage() {
  const t = useTexts(traceTexts);
  const layer = useEditor((s) => (s.selection.length === 1 ? s.doc.layers.find((l) => l.id === s.selection[0]) : undefined));
  const insets = useStageStore((s) => s.stage?.insets);
  const { traceView } = useStudio();
  if (!insets || (layer?.type !== 'trace' && layer?.type !== 'image')) return null;
  const view = layer.type === 'trace' ? traceView : 'compare';
  const back = (): void => setStudio({ traceView: 'sheet' });
  return (
    <section
      className="trace-stage"
      style={insets}
      aria-label={t.compareTitle(layer.name)}
      tabIndex={-1}
      ref={(el) => el?.focus({ preventScroll: true })}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.stopPropagation();
        back();
      }}
    >
      <header>
        {layer.type === 'trace' && <Segmented label={t.view} value={view} onChange={(v) => setStudio({ traceView: v })} options={[{ value: 'compare', label: t.compare }, { value: 'corners', label: t.corners }]} />}
        {view === 'corners' && layer.type === 'trace' && <CornerTools layer={layer} />}
        <span className="ml-auto">
          <Button onClick={back}>{t.toSheet}</Button>
        </span>
      </header>
      <div className="trace-room">{view === 'corners' && layer.type === 'trace' ? <CornerView layer={layer} /> : <CompareView layer={layer} />}</div>
    </section>
  );
}

function CornerTools({ layer }: { layer: Extract<Layer, { type: 'trace' }> }) {
  const t = useTexts(traceTexts);
  const [state, setState] = useState<'idle' | 'busy' | 'none'>('idle');
  const detect = async (): Promise<void> => {
    setState('busy');
    const quad = await tasks.run('detectSheet', { imageId: layer.imageId });
    if (quad) setCorners(layer.id, quad);
    setState(quad ? 'idle' : 'none');
  };
  return (
    <>
      <Button icon="erkennen" disabled={state === 'busy' || layer.locked} onClick={() => void detect().catch((e: unknown) => { setState('idle'); report(e); })}>{t.detect}</Button>
      <Button disabled={!layer.corners || layer.locked} onClick={() => setCorners(layer.id, null)}>{t.whole}</Button>
      <span className="ui-quiet" role="status">{state === 'none' ? t.noSheet : t.cornerHint}</span>
    </>
  );
}

function CornerView({ layer }: { layer: Extract<Layer, { type: 'trace' }> }) {
  const t = useTexts(traceTexts);
  const label = useLabel();
  const { photo, error } = usePhoto(layer.imageId, null);
  if (error) return <Notice title={t.photoFailed}>{label(error)}</Notice>;
  if (!photo) return <Busy label={t.loading} />;
  return (
    <div className="trace-fit" style={{ '--ratio': photo.ratio } as React.CSSProperties}>
      <Corners src={photo.src} ratio={photo.ratio} label={t.photo} value={layer.corners ?? FULL_QUAD} onChange={(corners) => setCorners(layer.id, corners)} />
    </div>
  );
}

function CompareView({ layer }: { layer: Extract<Layer, { type: 'trace' | 'image' }> }) {
  const t = useTexts(traceTexts);
  const label = useLabel();
  const { photo, error } = usePhoto(layer.imageId, layer.type === 'trace' ? layer.corners : null);
  const drawn = useDrawings((s) => s.byLayer.get(layer.id));
  if (error) return <Notice title={t.photoFailed}>{label(error)}</Notice>;
  if (!photo) return <Busy label={t.loading} />;
  const d = drawn?.drawing;
  const h = d?.h || layer.width / photo.ratio;
  const width = layer.pen.width / layer.transform.scale;
  return (
    <div className="trace-fit" style={{ '--ratio': photo.ratio } as React.CSSProperties}>
      <Compare
        ratio={photo.ratio}
        beforeLabel={t.photo}
        afterLabel={t.result}
        before={<img src={photo.src} alt="" draggable={false} style={layer.mirrored ? { transform: 'scaleX(-1)' } : undefined} />}
        after={<Ink className="trace-ink" pad={0} box={{ minX: 0, minY: 0, maxX: layer.width, maxY: h }} groups={(d?.groups ?? []).map((g) => ({ strokes: g.strokes, color: g.pen?.color ?? g.color ?? layer.pen.color, width: g.pen ? g.pen.width / layer.transform.scale : width }))} />}
      />
      {drawn?.state === 'busy' && (
        <div className="trace-busy">
          <Busy label={t.tracing} value={drawn.progress} onCancel={() => cancelDrawing(layer.id)} placeholder={null} />
        </div>
      )}
    </div>
  );
}
