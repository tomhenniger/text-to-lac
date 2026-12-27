import { type KeyboardEvent, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { GENERATORS_VIEW, go, useRoute } from '../../app/route.ts';
import { PlateButton } from '../../app/plate-button.tsx';
import { SheetScale } from '../../app/sheet-scale.tsx';
import { centeredBox } from '../../app/model-layout.ts';
import { SimpleFrame } from '../../app/simple-frame.tsx';
import { useDead } from '../../app/use-dead.ts';
import { orbit } from '../../engine/model3d/camera.ts';
import { type ParamValues, resolveParams } from '../../engine/params.ts';
import type { Host } from '../../app/dims/controller.ts';
import { model } from '../../engine/generators/model.ts';
import { dimInk } from '../../engine/plot/fill.ts';
import type { GeneratorLayer, Paper, SheetInfo } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { OptionList, Segmented, Switch } from '../../ui/choice.tsx';
import { useDrag, useGesture } from '../../ui/context.tsx';
import { Icon } from '../../ui/icon.tsx';
import { InkReveal } from '../../ui/ink.tsx';
import { useMedia } from '../../ui/media.ts';
import { Select } from '../../ui/menu.tsx';
import { Zoomer } from '../../ui/parts.tsx';
import { Slider } from '../../ui/slider.tsx';
import { Busy, Progress } from '../../ui/status.tsx';
import { tileOf } from './catalog.ts';
import { changeParams, type Draft, type Form, setDraft, type Shown, type Turn, turnOf, turnParams, useDraft, useDrawn, useReading, useTarget } from './generator-model.ts';
import { texts } from './generator-texts.ts';
import { Controls, FileRow, Foot, More, Trouble } from './generators.tsx';
import { TileArt } from '../../app/tile-art.tsx';

const DimPen = lazy(() => import('./dims-pen.tsx'));
const DimsList = lazy(() => import('../../app/dims/list.tsx'));
const DimsOverlay = lazy(() => import('../../app/dims/overlay.tsx'));

const TILE = tileOf('model')!;
type Set = (values: ParamValues) => void;

/** 3D-Modell: am Blatt drehen, Licht und Schattierung wählen, oder gleich ein ganzes Blatt mit Ansichten. */
export default function ModelView({ form }: { form: Form }) {
  const t = useTexts(texts);
  const params = useRoute((s) => s.params);
  const label = useLabel();
  const narrow = useMedia('(max-width: 1000px)');
  const target = useTarget('model', form);
  const draft = useDraft(TILE, form, target)!;
  const shown = useDrawn(draft, target.paper);
  const set: Set = (values) => changeParams('model', form, draft, values);
  const change = (next: string): void => {
    const rest = Object.fromEntries(Object.entries(params).filter(([key]) => key !== 'form'));
    go(GENERATORS_VIEW, { ...rest, art: 'model', ...(next && { form: next }) }, true);
  };
  const v = draft.content.params;
  const { drawing } = shown;
  const host = useMemo((): Host | null => {
    if (form !== 'blatt' || !drawing?.sheet || !drawing.place || draft.content.type !== 'generator' || draft.content.dimsHidden || !draft.content.assetId) return null;
    return { key: 'entwurf', assetId: draft.content.assetId, params: resolveParams(model.params, model.upgrade!(draft.content.params)), sheet: drawing.sheet, place: drawing.place, set: (values) => changeParams('model', form, draft, values) };
  }, [form, drawing, draft]);
  const forms = <Segmented label={t.form} full={narrow} value={form} onChange={change} options={[{ value: '', label: t.single }, { value: 'blatt', label: t.sheet }, { value: 'folge', label: t.turns }]} />;
  return (
    <SimpleFrame
      back="back"
      {...(!narrow && { middle: forms })}
      end={<PlateButton />}
      lead={
        <div className="gen-part">
          <h1 className="ui-sr">{label(TILE.label)}</h1>
          {narrow && forms}
          <Trouble shown={shown} />
          <FileRow tile={TILE} draft={draft} paper={target.paper} />
          {form === '' && <Shades v={v} set={set} />}
        </div>
      }
      side={<div className="gen-part">{form === 'blatt' ? <SheetSide draft={draft} set={set} sheet={shown.drawing?.sheet} host={host} /> : form === 'folge' ? <TurnSide v={v} set={set} /> : <SingleSide v={v} set={set} />}</div>}
      foot={<Foot tile={TILE} form={form} target={target} draft={draft} shown={shown} />}
    >
      <Sheet key={`${form}${draft.content.type === 'generator' ? draft.content.assetId : ''}`} form={form} draft={draft} paper={target.paper} shown={shown} set={set} host={host} />
    </SimpleFrame>
  );
}

/* --- Das Blatt --- */

const VIEWS = { schraeg: [35, 25], vorn: [0, 0], seite: [90, 0], oben: [0, 90] } as const;
const ZOOM = 1.25;
const PX_PER_MM = 96 / 25.4;
function Sheet({ form, draft, paper, shown, set, host }: { form: Form; draft: Draft; paper: Paper; shown: Shown & { cancel: () => void }; set: Set; host: Host | null }) {
  const t = useTexts(texts);
  const reading = useReading((s) => s.tile === 'model');
  const [zoom, setZoom] = useState(1);
  const dead = useDead();
  const [fit, setFit] = useState(0);
  const [built, setBuilt] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = holder.current!;
    const watch = new ResizeObserver(() => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      setFit(Math.max(80, Math.min(w, h * (paper.w / paper.h))));
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [paper.w, paper.h]);
  const v = draft.content.params;
  const single = form === '';
  const gesture = useGesture();
  const { drawing } = shown;
  const ready = drawing !== null && drawing.groups.length > 0;
  const angles = { yaw: Number(v.yaw), pitch: Number(v.pitch), roll: Number(v.roll) };
  const turn = (dx: number, dy: number, from = angles): void => {
    const next = orbit(from, dx, dy);
    set({ yaw: round(next.yaw), pitch: round(next.pitch), roll: round(next.roll) });
  };
  const drag = useDrag<{ x: number; y: number; from: typeof angles }>({
    start: (e) => (single && ready ? { x: e.clientX, y: e.clientY, from: angles } : null),
    // Eine Blattbreite sind drei Viertel einer Umdrehung.
    move: (e, s) => turn(((e.clientX - s.x) / fit) * 270, ((e.clientY - s.y) / fit) * 270, s.from),
    end: (s, cancelled) => cancelled && set(s.from),
  });
  const keys = (e: KeyboardEvent): void => {
    const by = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (!by || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    if (!e.repeat) gesture(true);
    turn(by[0]!, by[1]!);
  };
  const box = useMemo(() => {
    if (!drawing) return null;
    const at = drawing.place ?? centeredBox(paper, drawing);
    return { minX: -at.x / at.scale, minY: -at.y / at.scale, maxX: (paper.w - at.x) / at.scale, maxY: (paper.h - at.y) / at.scale };
  }, [drawing, paper]);
  const groups = useMemo(() => (drawing ? dimInk(draft.content, drawing.groups).map((g) => ({ strokes: g.strokes, color: g.color ?? g.pen?.color ?? draft.pen.color, width: g.pen?.width ?? draft.pen.width })) : []), [drawing, draft.content, draft.pen]);
  const seen = (Object.keys(VIEWS) as (keyof typeof VIEWS)[]).find((k) => Math.abs(VIEWS[k][0] - angles.yaw) < 0.5 && Math.abs(VIEWS[k][1] - angles.pitch) < 0.5 && Math.abs(angles.roll) < 0.5);
  return (
    <div className="gen-stage">
      {shown.busy && ready && shown.progress !== null && (
        <div className="gen-line">
          <Progress label={t.drawing} value={shown.progress} />
        </div>
      )}
      <div ref={holder} className="gen-hold" data-zoomed={zoom > 1 || undefined}>
        {fit > 0 && (
          <div
            className="gen-sheet"
            style={{ width: fit * zoom, aspectRatio: paper.w / paper.h }}
            data-turn={single || undefined}
            aria-busy={shown.busy}
            {...(single && ready && { role: 'group', tabIndex: 0, 'aria-label': t.turnLabel(draft.file), onPointerDown: drag, onKeyDown: keys, onKeyUp: (e: KeyboardEvent) => e.key.startsWith('Arrow') && gesture(false) })}
          >
            {dead && <dead.DeadZones paper={paper} mm={(fit * zoom) / paper.w} />}
            {ready && box && <InkReveal groups={groups} box={box} still={built} onDone={() => setBuilt(true)} label={draft.file || t.preview} />}
            {host && <Suspense fallback={null}><DimsOverlay host={host} paper={paper} /></Suspense>}
          </div>
        )}
      </div>
      {!ready && (shown.busy || reading) && (
        <div className="gen-wait">
          <Busy label={t.drawing} value={shown.progress} onCancel={shown.cancel} placeholder={<span />} />
        </div>
      )}
      <div className="ui-below">
        {single ? (
          <>
            <Segmented label={t.view} value={seen ?? ''} onChange={(k) => k && set({ yaw: VIEWS[k][0], pitch: VIEWS[k][1], roll: 0 })} options={[{ value: 'schraeg', label: t.vIso }, { value: 'vorn', label: t.vFront }, { value: 'seite', label: t.vSide }, { value: 'oben', label: t.vTop }]} />
            <span className="gen-tip gen-small">
              <Icon name="drehen3d" size={18} />
              {t.turnHint}
            </span>
          </>
        ) : (
          <span className="gen-tip gen-small">{form === 'blatt' ? (v.method === 'third' ? t.sheetThird : t.sheetFirst) : <TurnsText turn={turnOf(v)} />}</span>
        )}
        <Zoomer zoom={(fit * zoom) / (paper.w * PX_PER_MM)} onIn={() => setZoom(Math.min(2, zoom * ZOOM))} onOut={() => setZoom(Math.max(0.5, zoom / ZOOM))} onFit={() => setZoom(1)} />
      </div>
    </div>
  );
}
const round = (x: number): number => Math.round(x * 10) / 10;
function TurnsText({ turn }: { turn: Turn }) {
  const t = useTexts(texts);
  const f = useFormat();
  return t.turnsText(f.number(turn.count, 0), f.number(turn.step, 0));
}

/* --- Eine Ansicht --- */

const SHADINGS = ['none', 'hatch', 'cross', 'surface', 'stipple'] as const;
type Shading = (typeof SHADINGS)[number];
const SHADING_TEXT = { none: ['sNone', 'sNoneText'], hatch: ['sHatch', 'sHatchText'], cross: ['sCross', 'sCrossText'], surface: ['sSurface', 'sSurfaceText'], stipple: ['sStipple', 'sStippleText'] } as const;
const SINGLE_MORE = ['size', 'perspective', 'zUp', 'contrast', 'hatchAngle', 'crease', 'outline', 'outlineWeight', 'hidden', 'section', 'sectionAt'];
const extra = (keys: readonly string[]) => model.params.filter((p) => keys.includes(p.key));

function Shades({ v, set }: { v: ParamValues; set: Set }) {
  const t = useTexts(texts);
  return (
    <div>
      <span className="ui-label">{t.shading}</span>
      <OptionList label={t.shading} className="gen-shades" value={v.shading as Shading} onChange={(shading) => set({ shading })} options={SHADINGS.map((s) => ({ value: s, label: t[SHADING_TEXT[s][0]] }))}>
        {(o) => (
          <>
            <TileArt id={`s-${o.value}`} />
            <span>
              <span className="font-medium">{o.label}</span>
              <span className="ui-quiet gen-small">{t[SHADING_TEXT[o.value][1]]}</span>
            </span>
          </>
        )}
      </OptionList>
    </div>
  );
}
function SingleSide({ v, set }: { v: ParamValues; set: Set }) {
  const t = useTexts(texts);
  const f = useFormat();
  const shaded = v.shading !== 'none';
  return (
    <>
      {shaded && (
        <>
          <Light yaw={Number(v.lightYaw)} pitch={Number(v.lightPitch)} onChange={(lightYaw, lightPitch) => set({ lightYaw, lightPitch })} />
          <Slider label={t.density} value={Number(v.density)} min={0.4} max={2} step={0.1} format={(x) => f.percent(x)} ends={[t.sparse, t.dense]} onChange={(density) => set({ density })} />
          <Switch checked={v.shadow === true} onChange={(shadow) => set({ shadow })}>
            {t.shadow}
          </Switch>
        </>
      )}
      <More>
        <Controls params={extra(SINGLE_MORE)} values={v} onChange={(k, x) => set({ [k]: x })} />
      </More>
    </>
  );
}

const RAD = Math.PI / 180;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
/** Lampe auf der Halbkugel vor dem Modell, vom Betrachter aus gesehen. Unter dem Boden steht sie nie. */
function Light({ yaw, pitch, onChange }: { yaw: number; pitch: number; onChange: (yaw: number, pitch: number) => void }) {
  const t = useTexts(texts);
  const x = Math.cos(pitch * RAD) * Math.sin(clamp(yaw, -90, 90) * RAD);
  const y = Math.sin(pitch * RAD);
  const put = (px: number, py: number): void => {
    const far = Math.max(1, Math.hypot(px, py) / 0.98);
    const p = clamp(Math.asin(clamp(py / far, 0, 1)) / RAD, 5, 85);
    const s = clamp(px / far / Math.cos(p * RAD), -1, 1);
    onChange(Math.round(Math.asin(s) / RAD / 5) * 5, Math.round(p / 5) * 5);
  };
  const drag = useDrag<DOMRect>({
    start(e) {
      const b = e.currentTarget.getBoundingClientRect();
      e.currentTarget.focus({ preventScroll: true });
      put(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2);
      return b;
    },
    move: (e, b) => put(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2),
    end: (_, cancelled) => cancelled && onChange(yaw, pitch),
  });
  const keys = (e: KeyboardEvent): void => {
    const by = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
    if (!by) return;
    e.preventDefault();
    onChange(clamp(yaw + by[0]!, -90, 90), clamp(pitch + by[1]!, 5, 90));
  };
  const above = y > 0.4;
  const from = x < -0.2 ? (above ? t.fromLeftAbove : t.fromLeft) : x > 0.2 ? (above ? t.fromRightAbove : t.fromRight) : above ? t.fromAbove : t.fromFront;
  const [cx, cy] = [52 + x * 44, 52 - y * 44];
  return (
    <div className="gen-light">
      <div role="slider" tabIndex={0} aria-label={t.lightName} aria-valuemin={-90} aria-valuemax={90} aria-valuenow={yaw} aria-valuetext={from} onPointerDown={drag} onKeyDown={keys}>
        <svg viewBox="0 0 104 104" aria-hidden="true">
          <circle cx="52" cy="52" r="50" fill="var(--color-feld)" stroke="var(--color-linie-stark)" />
          <path d="M2 52a50 50 0 0 0 100 0z" fill="var(--color-linie)" opacity="0.6" />
          <path d="M52 2v100M2 52h100" stroke="var(--color-linie)" />
          <circle cx="52" cy="52" r="25" fill="none" stroke="var(--color-linie)" />
          <path d={`M${cx} ${cy}L52 52`} stroke="var(--color-schrift)" strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r="9" fill="var(--color-akzent)" stroke="var(--color-feld)" strokeWidth="2" />
        </svg>
      </div>
      <div>
        <span className="font-medium">{t.light(from)}</span>
        <p className="ui-quiet gen-small">{t.lightHint}</p>
      </div>
    </div>
  );
}

/* --- Ansichtenblatt --- */

const SHEET_MORE = ['method', 'zUp', 'crease'];
function SheetSide({ draft, set, sheet, host }: { draft: Draft; set: Set; sheet: SheetInfo | undefined; host: Host | null }) {
  const t = useTexts(texts);
  const content = draft.content as GeneratorLayer;
  const v = content.params;
  const dims = (next: Pick<GeneratorLayer, 'dimPen' | 'dimsHidden'>): void => setDraft('model', 'blatt', { ...draft, content: { ...content, ...next } });
  const toggle = (key: string, name: string) => (
    <Switch checked={v[key] === true} onChange={(on) => set({ [key]: on })}>
      {name}
    </Switch>
  );
  return (
    <>
      <div>
        <span className="ui-label">{t.scale}</span>
        <SheetScale value={String(v.scale ?? 'auto')} sheet={sheet} onChange={(scale) => set({ scale })} />
      </div>
      <div>
        <span className="ui-label">{t.dimensions}</span>
        <Suspense fallback={null}>
          <DimsList host={host} raw={v} hidden={content.dimsHidden === true} onChange={set} onShow={() => dims({ dimsHidden: undefined })}>
            <DimPen own={content.dimPen} base={draft.pen} onChange={(dimPen) => dims({ dimPen })} />
          </DimsList>
        </Suspense>
      </div>
      <div className="grid gap-3">
        <Switch checked={v.hidden === 'dashed'} onChange={(on) => set({ hidden: on ? 'dashed' : 'visible' })}>
          {t.hidden}
        </Switch>
        {toggle('sheetSection', t.section)}
        {v.sheetSection === true && <Slider label={t.sectionAt} value={Number(v.sectionAt)} min={2} max={98} unit="%" onChange={(sectionAt) => set({ sectionAt })} />}
        {toggle('frame', t.frame)}
        {toggle('titleBlock', t.titleBlock)}
      </div>
      {v.titleBlock === true && <Controls params={extra(['title', 'author', 'date', 'lang'])} values={v} onChange={(k, x) => set({ [k]: x })} />}
      <div>
        <span className="ui-label">{t.isoShading}</span>
        <Select label={t.isoShading} value={v.shading as Shading} onChange={(shading) => set({ shading })} options={SHADINGS.map((s) => ({ value: s, label: t[SHADING_TEXT[s][0]] }))} />
      </div>
      <More>
        <Controls params={extra(SHEET_MORE)} values={v} onChange={(k, x) => set({ [k]: x })} />
      </More>
    </>
  );
}

/* --- Drehfolge --- */

const TURN_MORE = ['density', 'lightYaw', 'lightPitch', 'perspective', 'zUp', 'outlineWeight', 'columns', 'gap', 'w', 'h'];
function TurnSide({ v, set }: { v: ParamValues; set: Set }) {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const now = turnOf(v);
  const change = (next: Partial<Turn>): void => set(turnParams({ ...now, ...next }));
  const degrees = (x: number): string => t.degrees(f.number(x, 0));
  const shading = model.params.find((p) => p.key === 'shading')!;
  return (
    <>
      <Slider label={t.count} value={now.count} min={2} max={12} ends={['2', '12']} onChange={(count) => change({ count })} />
      <Slider label={t.step} value={now.step} min={10} max={90} step={5} format={degrees} ends={['10', '90']} onChange={(step) => change({ step })} />
      <Slider label={t.tilt} value={now.tilt} min={0} max={90} format={degrees} ends={[t.flat, t.steep]} onChange={(tilt) => change({ tilt })} />
      <Switch checked={now.captions} onChange={(captions) => change({ captions })}>
        {t.captions}
      </Switch>
      <div>
        <span className="ui-label">{label(shading.label)}</span>
        <Select label={t.shading} value={v.shading as Shading} onChange={(s) => set({ shading: s })} options={SHADINGS.map((s) => ({ value: s, label: t[SHADING_TEXT[s][0]] }))} />
      </div>
      <More>
        <Controls params={extra(TURN_MORE)} values={v} onChange={(k, x) => set({ [k]: x })} />
      </More>
    </>
  );
}
