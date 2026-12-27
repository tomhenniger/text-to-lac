import './trace.css';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { cancelDrawing, redraw, useDrawings } from '../../app/drawings.ts';
import { handlerFor, pickFiles } from '../../app/files.ts';
import { report } from '../../app/notify.ts';
import { HelpButton, UndoRedo } from '../../app/parts.tsx';
import { penName } from '../../app/pens.ts';
import { go, LINES, setMode, TRACE, useRoute } from '../../app/route.ts';
import { onPlate } from '../../app/plate.ts';
import { PlateButton } from '../../app/plate-button.tsx';
import { SimpleFrame } from '../../app/simple-frame.tsx';
import { useSummary } from '../../app/summary.ts';
import type { Rgba } from '../../engine/imaging/raster.ts';
import type { LayerDrawing } from '../../engine/plot/document.ts';
import { FULL_QUAD, type Quad } from '../../engine/trace/sheet.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { select, useEditor } from '../../store/editor.ts';
import { Button } from '../../ui/button.tsx';
import { Segmented, Switch } from '../../ui/choice.tsx';
import house from '../../ui/foto-haus.jpg';
import { Icon } from '../../ui/icon.tsx';
import { InkChip, InkReveal } from '../../ui/ink.tsx';
import { useMedia } from '../../ui/media.ts';
import { Select } from '../../ui/menu.tsx';
import { Compare, Corners, Steps } from '../../ui/parts.tsx';
import { Slider } from '../../ui/slider.tsx';
import { Busy, Notice, Progress } from '../../ui/status.tsx';
import { tasks } from '../../workers/client.ts';
import art from './start-art.json';
import { PenPopover } from './pens.tsx';
import { texts } from './texts.ts';
import { flatten, forgetPhoto, FREE, gridPath, imageCorners, loadPhoto, ORIGINALS, originalOf, paintPhoto, type Photo, rotated, setParam, setPen, setSheet, shownCorners, takePhoto, type Trace, turnOf, useIncoming, useTrace } from './trace-model.ts';

const IMAGES = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif'];

/** Vom Foto zu Linien in drei Schritten; der vierte ist das Ausgeben. */
export default function TraceView() {
  const step = useRoute((s) => s.params.schritt);
  const layer = useTrace();
  if (!layer || !step) return <PhotoStep />;
  return <WithPhoto key={layer.imageId} layer={layer} step={step} />;
}

function useSteps(current: number): ReactNode {
  const t = useTexts(texts);
  const steps = [t.stepPhoto, t.stepSheet, t.stepLines, t.stepExport];
  return <Steps steps={steps} current={current} onGo={(i) => go(TRACE, i ? { schritt: 'blatt' } : {})} />;
}

/* --- 1: Foto --- */

function PhotoStep() {
  const t = useTexts(texts);
  const label = useLabel();
  const { busy, error } = useIncoming();
  const camera = useMedia('(pointer: coarse)');
  const steps = useSteps(0);
  useEffect(() => forgetPhoto, []);
  const pick = async (): Promise<void> => {
    const [file] = await pickFiles(IMAGES, false);
    if (file) await (handlerFor(file.name, file.type)?.own ? takePhoto(file) : Promise.resolve());
  };
  return (
    <SimpleFrame back="start" middle={steps} end={<><PlateButton /><HelpButton /></>}>
      <div className="trace-start">
        <div>
          {busy ? (
            <Busy label={t.reading} onCancel={forgetPhoto} placeholder={<p className="ui-quiet">{t.reading}</p>} />
          ) : (
            <>
              <svg viewBox="0 0 148 58" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <rect width="148" height="58" fill="var(--color-papier)" />
                <image href={house} x="-1" y="0" width="77.5" height="58" />
                <path className="ui-line" d={art.house} stroke="var(--color-tinte-schwarz)" strokeWidth={0.32} />
                <path className="ui-line" d={art.roof} stroke="var(--color-tinte-rot)" strokeWidth={0.36} />
              </svg>
              <h1>{t.photoTitle}</h1>
              <p className="ui-quiet">{t.photoText}</p>
              {error && (
                <div className="w-full text-left">
                  <Notice title={t.unreadable}>{label(error)}</Notice>
                </div>
              )}
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" size="lg" icon="bild" onClick={() => void pick().catch(report)}>
                  {t.pick}
                </Button>
                {camera && <CameraButton />}
              </div>
              <p className="ui-quiet text-small">
                {!camera && `${t.dropHint} `}
                {t.staysHere}
              </p>
            </>
          )}
        </div>
      </div>
    </SimpleFrame>
  );
}
function CameraButton() {
  const t = useTexts(texts);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && void takePhoto(e.target.files[0])} />
      <Button size="lg" icon="kamera" onClick={() => input.current!.click()}>
        {t.shoot}
      </Button>
    </>
  );
}

function WithPhoto({ layer, step }: { layer: Trace; step: string }) {
  const t = useTexts(texts);
  const [photo, setPhoto] = useState<Photo | 'gone' | null>(null);
  useEffect(() => {
    let live = true;
    loadPhoto(layer.imageId).then((p) => live && setPhoto(p), () => live && setPhoto('gone'));
    return () => void (live = false);
  }, [layer.imageId]);
  const steps = useSteps(step === LINES.schritt ? 2 : 1);
  if (photo === null || photo === 'gone')
    return (
      <SimpleFrame back="start" middle={steps}>
        <div className="trace-start">
          <div>
            {photo ? (
              <>
                <Notice title={t.imageGone} />
                <Button onClick={() => go(TRACE)}>{t.pick}</Button>
              </>
            ) : (
              <Busy label={t.reading} />
            )}
          </div>
        </div>
      </SimpleFrame>
    );
  return step === LINES.schritt ? <LinesStep key={layer.id} layer={layer} photo={photo} steps={steps} /> : <SheetStep key={layer.id} layer={layer} photo={photo} steps={steps} />;
}

/* --- 2: Blatt ausrichten --- */

function SheetStep({ layer, photo, steps }: { layer: Trace; photo: Photo; steps: ReactNode }) {
  const t = useTexts(texts);
  const f = useFormat();
  const phone = useMedia('(max-width: 640px)');
  const [corners, setCorners] = useState<Quad>(layer.corners ?? FULL_QUAD);
  const [found, setFound] = useState(layer.corners !== null);
  const fixed = useEditor((s) => onPlate(s.doc));
  const [original, setOriginal] = useState(() => originalOf(useEditor.getState().doc, layer));
  // Beim Ziehen darf das Bild nicht kippen, auch wenn eine Ecke an der anderen vorbeigeht.
  const [turn, setTurn] = useState(() => turnOf(corners));
  const src = usePhotoUrl(photo.image, turn);
  const shown = shownCorners(corners, turn);
  const ratio = turn % 2 ? photo.image.h / photo.image.w : photo.image.w / photo.image.h;
  const detect = async (): Promise<void> => {
    const q = await tasks.run('detectSheet', { imageId: photo.imageId });
    setFound(q !== null);
    setCorners(rotated(q ?? FULL_QUAD, turn));
  };
  const name = (id: string): string => (id === 'HalfLetterL' ? t.halfLetter : id === 'Letter' ? 'US Letter' : id.slice(0, 2));
  return (
    <SimpleFrame
      back={phone ? 'back' : 'start'}
      middle={steps}
      end={<><PlateButton /><HelpButton /></>}
      side={
        <>
          <div>
            <h1>{t.cornersTitle}</h1>
            <p className="ui-quiet mt-1.5" role="status">
              {found ? t.cornersFound : t.cornersNone}
            </p>
          </div>
          {/* Liegt das Papier fotografiert auf der Platte, passt sich die Zeichnung ihm an. */}
          {!fixed && (
            <div>
              <span className="ui-label">{t.original}</span>
              <Select label={t.original} value={original} onChange={setOriginal} options={[{ value: FREE, label: t.originalFree }, ...ORIGINALS.map((id) => ({ value: id, label: name(id) }))]} />
            </div>
          )}
          <div className="grid gap-2">
            <Button full icon="erkennen" onClick={() => void detect().catch(report)}>
              {t.detect}
            </Button>
            <Button
              full
              icon="drehen"
              onClick={() => {
                setCorners(rotated(corners));
                setTurn((turn + 1) % 4);
              }}
            >
              {t.turn90}
            </Button>
            <Button full icon="bild" onClick={() => setCorners(rotated(FULL_QUAD, turn))}>
              {t.whole}
            </Button>
          </div>
        </>
      }
      foot={
        <>
          <span className="ui-quiet text-small ui-num ui-truncate">{t.pixels(photo.name, f.number(photo.full[0], 0), f.number(photo.full[1], 0))}</span>
          <Button
            variant="primary"
            size="lg"
            full
            onClick={() => {
              setSheet(layer, photo, corners, original);
              go(TRACE, LINES);
            }}
          >
            {t.findLines}
          </Button>
        </>
      }
    >
      <div className="trace-page">
        <div className="trace-fit" style={{ '--ratio': ratio } as React.CSSProperties}>
          {src && <Corners src={src} ratio={ratio} value={shown} onChange={(q) => setCorners(imageCorners(q, turn))} grid={gridPath(shown)} label={t.drawingPhoto} />}
        </div>
      </div>
    </SimpleFrame>
  );
}
function usePhotoUrl(img: Rgba, turn: number): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let made = '';
    const el = document.createElement('canvas');
    paintPhoto(el, img, turn);
    el.toBlob((b) => {
      if (live && b) setUrl((made = URL.createObjectURL(b)));
    }, 'image/jpeg', 0.92);
    return () => {
      live = false;
      if (made) setTimeout(() => URL.revokeObjectURL(made), 1000);
    };
  }, [img, turn]);
  return url;
}

/* --- 3: Linien --- */

type Shown = 'vergleich' | 'ueber' | 'linien';
function LinesStep({ layer, photo, steps }: { layer: Trace; photo: Photo; steps: ReactNode }) {
  const t = useTexts(texts);
  const label = useLabel();
  const f = useFormat();
  const phone = useMedia('(max-width: 640px)');
  const [view, setView] = useState<Shown>('vergleich');
  const [shown, setShown] = useState(false);
  const drawn = useDrawings((s) => s.byLayer.get(layer.id));
  const summary = useSummary();
  const drawing = drawn?.drawing ?? null;
  const flat = useMemo(() => flatten(photo, layer.corners ?? FULL_QUAD), [photo, layer.corners]);
  const ratio = flat ? flat.w / flat.h : 1;
  const p = layer.params as { sensitivity: number; despeckle: number; smoothing: number; pens: number; invert: boolean };
  const busy = !drawn || drawn.state === 'busy';
  const failed = drawn?.state === 'failed';
  const groups = drawing?.groups ?? [];
  const nothing = drawing !== null && !busy && !failed && !groups.length;
  const stopped = !busy && !failed && !drawing;
  const paper = (faint: boolean): ReactNode => (
    <div className="trace-paper h-full">
      {faint && flat && <Flat image={flat} flipped={layer.mirrored} className="trace-faint" />}
      {drawing && <Lines drawing={drawing} layer={layer} still={shown} onDone={() => setShown(true)} label={t.lines} />}
    </div>
  );
  return (
    <SimpleFrame
      back={phone ? 'back' : 'start'}
      middle={steps}
      end={<><PlateButton /><UndoRedo /></>}
      side={
        <>
          <h1>{t.linesTitle}</h1>
          {failed && (
            <Notice title={t.failed} actions={<Button size="sm" onClick={() => redraw(layer.id)}>{t.again}</Button>}>
              {drawn.error && label(drawn.error)}
            </Notice>
          )}
          {stopped && <Notice tone="info" title={t.stopped} actions={<Button size="sm" onClick={() => redraw(layer.id)}>{t.findLines}</Button>} />}
          {nothing && (
            <Notice tone="warning" title={t.noLines}>
              {t.noLinesHint}
            </Notice>
          )}
          <Slider label={t.sensitivity} value={p.sensitivity} onChange={(v) => setParam(layer, 'sensitivity', v)} min={0} max={100} step={1} unit="%" ends={[t.onlyStrong, t.alsoFaint]} />
          <Slider label={t.despeckle} value={p.despeckle} onChange={(v) => setParam(layer, 'despeckle', v)} min={0} max={5} step={0.1} unit="mm" format={(v) => t.below(f.mm(v))} ends={[t.keepAll, t.tidy]} />
          <Slider label={t.smoothing} value={p.smoothing} onChange={(v) => setParam(layer, 'smoothing', v)} min={0} max={100} step={1} unit="%" ends={[t.asDrawn, t.evenLines]} />
          <div>
            <span className="font-medium">{t.pensTitle}</span>
            <ul className="trace-pens">
              {(groups.length ? groups : [{ color: null, strokes: [] }]).map((g, i) => {
                const pen = g.color ? { ...layer.pen, color: g.color, name: undefined } : layer.pen;
                const inside = (
                  <>
                    <InkChip color={pen.color} />
                    <span className="ui-truncate">{label(penName(pen))}</span>
                  </>
                );
                return (
                  <li key={i}>
                    {g.color ? (
                      <span>{inside}</span>
                    ) : (
                      <PenPopover pen={layer.pen} onChange={(next) => setPen(layer, next)}>
                        <button type="button">
                          {inside}
                          <Icon name="runter" size={16} className="ui-chevron" />
                        </button>
                      </PenPopover>
                    )}
                    <span className="ui-quiet ui-num">{t.strokes(g.strokes.length, f.number(g.strokes.length, 0))}</span>
                  </li>
                );
              })}
            </ul>
            <Switch checked={p.pens > 1} onChange={(on) => setParam(layer, 'pens', on ? 2 : 1)}>
              {t.splitColors}
            </Switch>
            {p.pens > 1 && (
              <div className="mt-2">
                <Segmented label={t.penNumber} full value={String(p.pens)} onChange={(n) => setParam(layer, 'pens', Number(n))} options={['2', '3', '4'].map((n) => ({ value: n, label: n }))} />
              </div>
            )}
          </div>
          {(nothing || p.invert) && (
            <Switch checked={p.invert} onChange={(on) => setParam(layer, 'invert', on)}>
              {t.invert}
            </Switch>
          )}
        </>
      }
      foot={
        <>
          <span className="ui-quiet text-small ui-num" role="status">
            {summary && summary.strokes > 0 ? t.path(f.meters(summary.length), f.aboutDuration(summary.seconds)) : '\u00a0'}
          </span>
          <div className="grid gap-2">
            <Button variant="primary" size="lg" full disabled={!groups.length} onClick={() => go('export')}>
              {t.useLines}
            </Button>
            <Button
              variant="ghost"
              full
              disabled={!groups.length}
              onClick={() => {
                select([layer.id]);
                setMode('pro');
              }}
            >
              {t.editStrokes}
            </Button>
          </div>
        </>
      }
    >
      <div className="trace-page trace-result">
        {busy && drawing && (
          <div className="trace-quiet">
            <Progress label={t.finding} value={drawn?.progress ?? 0} />
          </div>
        )}
        <div className="trace-fit" style={{ '--ratio': ratio } as React.CSSProperties}>
          {!drawing || !flat ? (
            <div className="trace-paper" style={{ aspectRatio: ratio }}>
              {flat && <Flat image={flat} flipped={layer.mirrored} label={t.drawingPhoto} />}
            </div>
          ) : view === 'vergleich' ? (
            <Compare ratio={ratio} before={<Flat image={flat} flipped={layer.mirrored} label={t.drawingPhoto} />} after={paper(false)} beforeLabel={t.stepPhoto} afterLabel={t.lines} />
          ) : (
            <div style={{ aspectRatio: ratio }}>{paper(view === 'ueber')}</div>
          )}
        </div>
        {busy && !drawing && (
          <div className="trace-wait">
            <Busy label={t.finding} value={drawn?.progress ?? null} onCancel={() => cancelDrawing(layer.id)} placeholder={<span />} />
          </div>
        )}
        <div className="trace-views">
          <Segmented label={t.view} value={view} onChange={setView} options={[{ value: 'vergleich', label: t.viewCompare }, { value: 'ueber', label: t.viewOver }, { value: 'linien', label: t.viewLines }]} />
        </div>
      </div>
    </SimpleFrame>
  );
}

function Flat({ image, flipped, label, className = '' }: { image: Rgba; /** Wie die Ebene, sonst passen Foto und Linien nicht zueinander. */ flipped?: boolean | undefined; label?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => paintPhoto(canvas.current!, image, 0), [image]);
  return <canvas ref={canvas} className={className} style={flipped ? { transform: 'scaleX(-1)' } : undefined} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

/** Beim Erscheinen zieht sich die Zeichnung auf, danach folgt sie Reglern und Ansicht ohne Aufführung. */
function Lines({ drawing, layer, still, onDone, label }: { drawing: LayerDrawing; layer: Trace; still: boolean; onDone: () => void; label: string }) {
  const { pen, transform } = layer;
  const groups = useMemo(() => drawing.groups.map((g) => ({ strokes: g.strokes, color: g.color ?? pen.color, width: pen.width / transform.scale })), [drawing, pen, transform.scale]);
  const box = useMemo(() => ({ minX: 0, minY: 0, maxX: drawing.w, maxY: drawing.h }), [drawing]);
  return <InkReveal groups={groups} box={box} still={still} onDone={onDone} label={label} />;
}
