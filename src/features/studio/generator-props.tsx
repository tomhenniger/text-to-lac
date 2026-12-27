import { lazy, Suspense, useMemo, useState } from 'react';
import { report } from '../../app/notify.ts';
import { withLayout } from '../../app/model-layout.ts';
import { SheetScale } from '../../app/sheet-scale.tsx';
import { historyLabel } from '../../app/layers.ts';
import { Thumb } from '../../app/thumb.tsx';
import { useDrawings } from '../../app/drawings.ts';
import { generator } from '../../engine/generators/index.ts';
import { dimInk } from '../../engine/plot/fill.ts';
import { formatViews, parseViews } from '../../engine/generators/model.ts';
import { orbit, VIEWS } from '../../engine/model3d/camera.ts';
import { type Param, type ParamValues, resolveParams } from '../../engine/params.ts';
import type { GeneratorLayer, Layer } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { editLayer, useEditor } from '../../store/editor.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { OptionList, Segmented, Switch } from '../../ui/choice.tsx';
import { useDrag, useGesture } from '../../ui/context.tsx';
import { Icon } from '../../ui/icon.tsx';
import { Ink } from '../../ui/ink.tsx';
import { Select } from '../../ui/menu.tsx';
import { ParamControls } from '../../ui/params.tsx';
import { SliderField } from '../../ui/slider.tsx';
import { Skeleton } from '../../ui/status.tsx';
import { Group } from './group.tsx';
import { askFile } from './place-tool.ts';
import { usePreview } from './previews.ts';
import { change, setParam } from './layer-props.tsx';
import { modelTexts } from './layer-texts.ts';
import { useFonts } from './tool-options.tsx';

/** Rechnet mit den Fangzielen des Modells und lädt deshalb erst mit dem ersten Ansichtenblatt. */
const Dims = lazy(() => import('./dims-props.tsx'));

type Gen = Extract<Layer, { type: 'generator' }>;
const setValues = (id: string, values: ParamValues, merge = ''): void => editLayer(id, historyLabel([id], 'angepasst', 'Adjusted'), (l) => (l.type === 'generator' ? { ...l, params: { ...l.params, ...values } } : l), merge);
/** Generatoren, die Wörter schreiben. */
const LETTERS = ['model', 'fxplot', 'pentest', 'paper'];

export default function GeneratorProps({ layer }: { layer: Gen }) {
  const t = useTexts(modelTexts);
  const label = useLabel();
  const fonts = useFonts();
  const g = generator(layer.generator);
  const values = useMemo(() => resolveParams(g.params, g.upgrade?.(layer.params) ?? layer.params), [g, layer.params]);
  const same = (p: (typeof g.presets)[number]): boolean => Object.entries(p.values).every(([k, v]) => values[k] === v);
  const preset = g.presets.find(same)?.id ?? '';
  const file = g.needs && g.needs.kind !== 'code';
  const model = g.id === 'model';
  const written = LETTERS.includes(g.id) && (!model || values.layout !== 'single');
  return (
    <Group title={label(g.label)}>
      {file && (
        <Button icon="datei" onClick={() => void askFile(g.id).then((assetId) => assetId && change(layer, { assetId }, 'Datei gewechselt', 'Changed file'), report)}>{t.otherFile}</Button>
      )}
      {!model && g.presets.length > 1 && (
        <Select
          label={t.preset}
          value={preset}
          onChange={(id) => id && setValues(layer.id, g.presets.find((p) => p.id === id)!.values)}
          options={[...g.presets.map((p) => ({ value: p.id, label: label(p.label) })), ...(preset ? [] : [{ value: '', label: t.ownValues }])]}
        />
      )}
      {model ? <Model layer={layer} values={values} /> : <ParamControls params={g.params} values={values} onChange={setParam(layer)} />}
      {!model && g.params.some((p) => p.key === 'seed') && <Button icon="wuerfel" onClick={() => setParam(layer)('seed', 1 + Math.floor(Math.random() * 9998))}>{t.reroll}</Button>}
      {written && <Select label={t.font} value={layer.fontId ?? ''} onChange={(id) => change(layer, { fontId: id || undefined } as Partial<GeneratorLayer> as Partial<Gen>, 'Schrift gewechselt', 'Changed handwriting')} options={[{ value: '', label: t.plain }, ...fonts]} />}
    </Group>
  );
}

const POINTS = { iso: VIEWS.iso, front: VIEWS.front, right: VIEWS.right, top: VIEWS.top } as const;
const SHADES = ['none', 'hatch', 'cross', 'surface', 'stipple'] as const;
/** Diese Werte haben im Feld einen eigenen Platz. */
const SHOWN = new Set(['layout', 'yaw', 'pitch', 'shading', 'lightYaw', 'lightPitch', 'density', 'shadow', 'views', 'scale', 'dimensions']);
const named = (key: string): Param['label'] => generator('model').params.find((p) => p.key === key)!.label;

function Model({ layer, values }: { layer: Gen; values: ParamValues }) {
  const t = useTexts(modelTexts);
  const label = useLabel();
  const [open, setOpen] = useState(false);
  const layout = values.layout as 'single' | 'technical' | 'grid';
  const now = (Object.keys(POINTS) as (keyof typeof POINTS)[]).find((k) => Math.abs(POINTS[k][0] - Number(values.yaw)) < 0.2 && Math.abs(POINTS[k][1] - Number(values.pitch)) < 0.2 && !values.roll);
  const rest = useMemo(() => (generator('model').params as Param[]).filter((p) => !SHOWN.has(p.key)), []);
  const shaded = values.shading !== 'none';
  const sheet = useDrawings((s) => s.byLayer.get(layer.id)?.drawing?.sheet);
  return (
    <>
      <Segmented full label={t.layout} value={layout} onChange={(v) => editLayer(layer.id, historyLabel([layer.id], 'angepasst', 'Adjusted'), (l) => withLayout(l, v, useEditor.getState().doc.paper))} options={[{ value: 'single', label: t.single }, { value: 'technical', label: t.technical }, { value: 'grid', label: t.grid }]} />
      {layout === 'technical' && <SheetScale value={String(values.scale)} sheet={sheet} onChange={(scale) => setValues(layer.id, { scale })} />}
      {layout === 'technical' && <Suspense fallback={<Skeleton rows={2} />}><Dims layer={layer} /></Suspense>}
      <Turn layer={layer} values={values} />
      {layout !== 'technical' && <Segmented full label={t.view} value={now ?? ''} onChange={(v) => v && setValues(layer.id, { yaw: POINTS[v][0], pitch: POINTS[v][1], roll: 0 })} options={(['iso', 'front', 'right', 'top'] as const).map((v) => ({ value: v, label: t[v] }))} />}
      {layout === 'grid' && <Views layer={layer} values={values} />}
      <h3 className="ui-group-title pt-1">{t.shading}</h3>
      <OptionList className="shade-list" label={t.shading} value={values.shading as (typeof SHADES)[number]} onChange={(shading) => setValues(layer.id, { shading })} options={SHADES.map((value) => ({ value, label: t[value] }))}>
        {(o) => (
          <>
            <ShadeThumb layer={layer} values={values} shading={o.value} />
            <span>
              {o.label}
              <span className="ui-hint block">{t[`${o.value}Hint`]}</span>
            </span>
          </>
        )}
      </OptionList>
      {shaded && (
        <>
          <Light layer={layer} values={values} />
          <SliderField label={label(named('density'))} value={Number(values.density)} min={0.4} max={2} step={0.1} unit="×" onChange={(v) => setParam(layer)('density', v)} />
          <Switch checked={values.shadow === true} onChange={(v) => setParam(layer)('shadow', v)}>{label(named('shadow'))}</Switch>
        </>
      )}
      <button type="button" className="disclose" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="runter" size={14} className={open ? '' : '-rotate-90'} />
        {t.details}
      </button>
      {open && <ParamControls params={rest} values={values} onChange={setParam(layer)} />}
    </>
  );
}

/** Drehen am Modell: Ein Bildschirmpunkt ist ein halbes Grad. Auf dem Blatt dreht es sich mit. */
function Turn({ layer, values }: { layer: Gen; values: ParamValues }) {
  const t = useTexts(modelTexts);
  const f = useFormat();
  const gesture = useGesture();
  const drawing = useDrawings((s) => s.byLayer.get(layer.id)?.drawing);
  const view = { yaw: Number(values.yaw), pitch: Number(values.pitch), roll: Number(values.roll) };
  const turn = (from: typeof view, dx: number, dy: number): void => {
    const to = orbit(from, dx, dy);
    setValues(layer.id, { yaw: Math.round(to.yaw * 10) / 10, pitch: Math.round(to.pitch * 10) / 10, roll: Math.round(to.roll * 10) / 10 }, 'orbit');
  };
  const drag = useDrag<{ x: number; y: number; from: typeof view }>({
    start(e) {
      e.currentTarget.focus({ preventScroll: true });
      return { x: e.clientX, y: e.clientY, from: view };
    },
    move: (e, s) => turn(s.from, (s.x - e.clientX) / 2, (e.clientY - s.y) / 2),
  });
  const groups = useMemo(() => dimInk(layer, drawing?.groups ?? []).map((g) => ({ strokes: g.strokes, width: 0.5 })), [layer, drawing]);
  const still = values.layout === 'technical';
  return (
    <>
      <div
        className="orbit"
        {...(!still && {
          role: 'slider',
          tabIndex: 0,
          'aria-label': t.turn,
          'aria-valuemin': -180,
          'aria-valuemax': 180,
          'aria-valuenow': Math.round(view.yaw),
          'aria-valuetext': t.angles(f.number(view.yaw, 0), f.number(view.pitch, 0)),
          onPointerDown: drag,
          onKeyUp: (e) => void (e.key.startsWith('Arrow') && gesture(false)),
          onKeyDown: (e) => {
            const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
            if (!d) return;
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) gesture(true);
            const by = e.shiftKey ? 15 : 5;
            turn(view, d[0]! * by, d[1]! * by);
          },
        } satisfies React.ComponentProps<'div'>)}
      >
        {groups.length ? <Ink groups={groups} /> : <Skeleton rows={1} />}
      </div>
      {!still && <p className="ui-hint flex items-center gap-1.5"><Icon name="drehen3d" />{t.turnHint}</p>}
    </>
  );
}

/** Kleine fertige Zeichnung des eigenen Modells in jeder Schattierung. Sie liegt nur im Vorrat der Vorschauen. */
function ShadeThumb({ layer, values, shading }: { layer: Gen; values: ParamValues; shading: string }) {
  const { yaw, pitch, roll, zUp } = values;
  const content = useMemo(
    () => (layer.assetId ? { type: 'generator' as const, generator: 'model', assetId: layer.assetId, params: { layout: 'single', size: 40, yaw: yaw!, pitch: pitch!, roll: roll!, zUp: zUp!, shading, density: 0.8, shadow: false, outlineWeight: 1 } } : null),
    [layer.assetId, yaw, pitch, roll, zUp, shading],
  );
  const items = usePreview(content, THUMB_PEN);
  return <span className="shade-thumb">{items && <Thumb items={items} width={58} height={38} />}</span>;
}
const THUMB_PEN = { color: '#24272b', width: 0.3 };

/** Himmel von vorn gesehen: Mitte ist die Lampe beim Betrachter, der Rand ringsum. Hinten zählt wie der Rand. */
function Light({ layer, values }: { layer: Gen; values: ParamValues }) {
  const t = useTexts(modelTexts);
  const gesture = useGesture();
  const [yaw, pitch] = [Number(values.lightYaw), Number(values.lightPitch)];
  const set = (y: number, p: number): void => setValues(layer.id, { lightYaw: Math.max(-180, Math.min(180, Math.round(y / 5) * 5)), lightPitch: Math.max(5, Math.min(90, Math.round(p / 5) * 5)) }, 'light');
  const at = (e: { clientX: number; clientY: number }, box: DOMRect): void => {
    let [x, y] = [((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2];
    const far = Math.hypot(x, y);
    if (far > 1) [x, y] = [x / far, y / far];
    const up = Math.asin(Math.max(0, y));
    set((Math.asin(Math.max(-1, Math.min(1, x / Math.max(0.01, Math.cos(up))))) * 180) / Math.PI, (up * 180) / Math.PI);
  };
  const drag = useDrag<DOMRect>({
    start(e) {
      const box = e.currentTarget.getBoundingClientRect();
      e.currentTarget.focus({ preventScroll: true });
      at(e, box);
      return box;
    },
    move: at,
  });
  const [a, b] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180];
  const [x, y] = [Math.sin(a) * Math.cos(b) * 34, -Math.sin(b) * 34];
  const side = Math.abs(yaw) < 15 || pitch > 80 ? '' : Math.abs(yaw) > 165 ? t.behind : yaw < 0 ? t.leftWord : t.rightWord;
  const from = t.lightFrom(side, pitch >= 25 ? t.topWord : '');
  return (
    <div className="light">
      <div
        className="light-dial"
        role="slider"
        tabIndex={0}
        aria-label={t.light}
        aria-valuemin={-180}
        aria-valuemax={180}
        aria-valuenow={yaw}
        aria-valuetext={from}
        onPointerDown={drag}
        onKeyUp={(e) => e.key.startsWith('Arrow') && gesture(false)}
        onKeyDown={(e) => {
          const d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
          if (!d) return;
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) gesture(true);
          set(yaw + d[0]!, pitch + d[1]!);
        }}
      >
        <svg viewBox="-42 -42 84 84" aria-hidden="true">
          <path d="M-38 0H38M0-38V38" stroke="var(--color-linie)" />
          <circle r={21} fill="none" stroke="var(--color-linie)" />
          <path d={`M${x * 0.72} ${y * 0.72}L${x * 0.12} ${y * 0.12}`} stroke="var(--color-schrift)" strokeWidth={1.5} />
          <circle cx={x} cy={y} r={7} fill="var(--color-akzent)" />
        </svg>
      </div>
      <div>
        <p className="font-semibold" role="status">{from}</p>
        <p className="ui-hint">{t.lightHint}</p>
      </div>
    </div>
  );
}

/** Eigene Ansichten der Drehfolge: Modell drehen, hinzufügen, wieder anwählen. */
function Views({ layer, values }: { layer: Gen; values: ParamValues }) {
  const t = useTexts(modelTexts);
  const f = useFormat();
  const views = parseViews(String(values.views));
  const save = (next: typeof views): void => setValues(layer.id, { views: formatViews(next) });
  return (
    <div className="grid gap-1" role="group" aria-label={t.views}>
      {views.length ? (
        <ul className="mark-list">
          {views.map((v, i) => (
            <li key={i}>
              <button type="button" className="flex min-w-0 flex-1 gap-2" aria-label={t.showView(i + 1)} onClick={() => setValues(layer.id, { yaw: v.yaw, pitch: v.pitch, roll: 0 })}>
                <span className="ui-truncate">{v.caption || t.viewN(i + 1)}</span>
                <span className="ui-quiet ui-num ml-auto">{f.number(v.yaw, 0)}° / {f.number(v.pitch, 0)}°</span>
              </button>
              <IconButton icon="x" label={t.removeView(i + 1)} onClick={() => save(views.toSpliced(i, 1))} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="ui-hint">{t.allAround}</p>
      )}
      <Button icon="plus" disabled={views.length > 23} onClick={() => save([...views, { yaw: Math.round(Number(values.yaw)), pitch: Math.round(Number(values.pitch)), shading: null, caption: '' }])}>{t.addView}</Button>
    </div>
  );
}
