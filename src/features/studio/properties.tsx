import { lazy, type ReactNode, Suspense, useState } from 'react';
import { commandsFor, menuEntries, runId, useCommandContext } from '../../app/commands.ts';
import { cancelDrawing, redraw, useDrawings } from '../../app/drawings.ts';
import { historyLabel } from '../../app/layers.ts';
import { sceneItem } from '../../app/scene.ts';
import { report } from '../../app/notify.ts';
import { chooseTool } from '../../app/tool.ts';
import { passes } from '../../engine/bold.ts';
import { MACHINE_ROTATIONS as ROTATIONS, PLACE_CELLS } from './place-cells.ts';
import { alignShift, placePaper, writableArea } from '../../engine/place.ts';
import { newPaper, PAPERS } from '../../engine/papers.ts';
import { defaults, type ParamValue } from '../../engine/params.ts';
import { SVG_PARAMS } from '../../engine/svg/index.ts';
import { textChars } from '../../engine/text/marks.ts';
import { TRACE_PARAMS } from '../../engine/trace/auto.ts';
import { PHOTO_STYLES, photoStyle, type PhotoStyle } from '../../engine/trace/styles.ts';
import type { Layer, Paper, Pen, PenCycle, SecondStroke, TextLayer, Transform } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { edit, editLayer, useEditor } from '../../store/editor.ts';
import { printerOffset } from '../../store/printers.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { localBox, sheetBox, union } from '../../ui/canvas/index.ts';
import { Segmented, Switch } from '../../ui/choice.tsx';
import { NumberField } from '../../ui/field.tsx';
import { Icon, type IconName } from '../../ui/icon.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { Menu, Select } from '../../ui/menu.tsx';
import { Popover } from '../../ui/overlay.tsx';
import { ParamControls } from '../../ui/params.tsx';
import { NineGrid } from '../../ui/parts.tsx';
import { SliderField } from '../../ui/slider.tsx';
import { Busy, Notice } from '../../ui/status.tsx';
import { tasks } from '../../workers/client.ts';
import { useAssetName } from './photo.ts';
import { PenField } from './pen-picker.tsx';
import { inkLabel, markText, penWidth, spots, takePen, useShownPen } from './pens.ts';
import { stretchPath } from './edit.ts';
import { photoContent } from './place-tool.ts';
import { markedRange, setStudio, useStudio, useTextEdit } from './state.ts';
import { layoutOf, useFaces } from './text-layout.ts';
import { props as propTexts, texts } from './texts.ts';
import { useFonts } from './tool-options.tsx';

const GeneratorProps = lazy(() => import('./generator-props.tsx'));

type Of<T extends Layer['type']> = Extract<Layer, { type: T }>;
/** Ändert eine Ebene; gleiche `merge` kurz hintereinander sind ein Schritt. */
export const change = <T extends Layer['type']>(layer: Of<T>, part: Partial<Of<T>>, de: string, en: string, merge = ''): void => editLayer(layer.id, { de, en }, (l) => ({ ...l, ...part }) as Layer, merge);
export const setParam = (layer: Of<'trace' | 'image' | 'svg' | 'generator'>) => (key: string, value: ParamValue): void => {
  editLayer(layer.id, historyLabel([layer.id], 'angepasst', 'Adjusted'), (l) => (l.type === 'text' || l.type === 'path' ? l : ({ ...l, params: { ...l.params, [key]: value } } as Layer)), `param/${key}`);
};

const SIGNS = new Map<Layer['type'], IconName>([['text', 'text'], ['trace', 'nachzeichnen'], ['image', 'bild'], ['path', 'stift'], ['svg', 'bezier'], ['generator', 'formen']]);

/** Menü „⋯“ im Kopf: dieselben Befehle wie „Ebene“. */
export function PropertiesMenu() {
  const t = useTexts(propTexts);
  const c = useCommandContext();
  if (!c.layers.length) return null;
  return (
    <Menu align="end" items={menuEntries('layer', commandsFor(c), c)}>
      <IconButton icon="mehr" label={t.more} />
    </Menu>
  );
}

export const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="group" aria-label={title} className="grid gap-1.5">
    <h3 className="ui-group-title pt-1">{title}</h3>
    {children}
  </div>
);

export function Properties() {
  const t = useTexts(texts);
  const selection = useEditor((s) => s.selection);
  const layer = useEditor((s) => (s.selection.length === 1 ? s.doc.layers.find((l) => l.id === s.selection[0]) : undefined));
  const writing = useTextEdit((s) => s.id === layer?.id);
  if (!selection.length) return <PaperProps />;
  if (!layer)
    return (
      <div className="ui-props">
        <h2 className="font-semibold">{t.several(selection.length)}</h2>
        <PenRow />
        <PlaceButton full />
      </div>
    );
  return (
    <div className="ui-props" key={layer.id}>
      <Head layer={layer} />
      <Trouble layer={layer} />
      {!writing && <Geometry layer={layer} />}
      {!writing && <PenRow />}
      {layer.locked ? <Locked /> : <Kind layer={layer} />}
      {!layer.locked && <Stroke layer={layer} />}
    </div>
  );
}

const Locked = () => {
  const t = useTexts(propTexts);
  return (
    <p className="ui-hint flex items-center gap-2">
      <span className="flex-1">{t.locked}</span>
      <Button onClick={() => runId('studio.lock')}>{t.unlock}</Button>
    </p>
  );
};

function Head({ layer }: { layer: Layer }) {
  const t = useTexts(propTexts);
  const f = useFormat();
  useFaces();
  const asset = useAssetName(layer.type === 'trace' || layer.type === 'image' ? layer.imageId : layer.type === 'generator' ? layer.assetId : null);
  const n = layer.type === 'text' ? (layoutOf(layer)?.layout.lines.length ?? 0) : layer.type === 'path' ? layer.paths.length : 0;
  const detail = layer.type === 'text' ? (n ? t.lines(n) : '') : layer.type === 'path' ? t.strokes(f.number(n), n === 1) : asset && !asset.startsWith('spotify:') ? t.from(asset) : '';
  return (
    <div className="flex min-h-5 items-center gap-2">
      <Icon name={SIGNS.get(layer.type)!} size={16} />
      <h2 className="ui-truncate font-semibold">{layer.name}</h2>
      <span className="ui-quiet ui-truncate ui-num ml-auto max-w-[55%] text-xs">{detail}</span>
    </div>
  );
}

/** Was an der Zeichnung nicht stimmt, mit dem Ausweg daneben. */
function Trouble({ layer }: { layer: Layer }) {
  const t = useTexts(propTexts);
  const label = useLabel();
  const f = useFormat();
  const drawn = useDrawings((s) => s.byLayer.get(layer.id));
  if (!drawn) return null;
  const d = drawn.drawing;
  if (drawn.state === 'failed')
    return (
      <Notice title={t.failed} actions={<Button onClick={() => redraw(layer.id)}>{t.again}</Button>}>
        {drawn.error && label(drawn.error)}
      </Notice>
    );
  if (drawn.state === 'busy') return <Busy label={t.drawing} value={drawn.progress} onCancel={() => cancelDrawing(layer.id)} placeholder={null} />;
  if (d?.unavailable) return <Notice tone="warning" title={{ font: t.noFont, image: t.noImage, asset: t.noAsset }[d.unavailable]} />;
  if (d?.frame && (d.frame.overflow || d.frame.cut > 0) && layer.type === 'text')
    return (
      <Notice tone="warning" title={d.frame.cut ? t.cut(f.number(d.frame.cut)) : t.overflow} actions={!layer.frame!.fit && <Button onClick={() => change(layer, { frame: { ...layer.frame!, fit: true } }, 'Text eingepasst', 'Fitted text')}>{t.fitNow}</Button>} />
    );
  if (d?.missing.length) return <Notice tone="warning" title={t.missing(d.missing.slice(0, 12).join(' '))} actions={<Button onClick={() => runId('capture.open')}>{t.addGlyphs}</Button>} />;
  if (d && !d.groups.some((g) => g.strokes.length) && layer.type !== 'text' && layer.type !== 'generator') return <Notice tone="info" title={t.nothingFound} />;
  return null;
}

function Geometry({ layer }: { layer: Layer }) {
  const t = useTexts(texts);
  const p = useTexts(propTexts);
  const drawn = useDrawings((s) => s.byLayer.get(layer.id));
  const keep = useStudio((s) => s.keepRatio);
  const item = sceneItem(layer, drawn);
  const [local, box] = [localBox(item), sheetBox(item)];
  const set = (by: (t: Transform) => Partial<Transform>, de: string, en: string, merge: string): void => editLayer(layer.id, historyLabel([layer.id], de, en), (l) => ({ ...l, transform: { ...l.transform, ...by(l.transform) } }), merge);
  const { scale, rotation, x, y } = layer.transform;
  const [w, h] = local ? [(local.maxX - local.minX) * scale, (local.maxY - local.minY) * scale] : [0, 0];
  const off = layer.locked;
  const loose = layer.type === 'path' || (layer.type === 'text' && layer.width !== null && layer.arrange === 'lines');
  const held = keep || !loose;
  /** Mit Kette wächst alles gemeinsam, ohne nur die eine Seite: beim Text der Umbruch, beim Pfad die Form. */
  const resize = (axis: 'w' | 'h', to: number): void => {
    const from = axis === 'w' ? w : h;
    if (!(from > 0)) return;
    const k = to / from;
    if (held) set(({ scale: s }) => ({ scale: s * k }), 'skaliert', 'Resized', 'scale');
    else
      editLayer(layer.id, historyLabel([layer.id], 'skaliert', 'Resized'), (l) => {
        if (l.type === 'path') {
          const next = stretchPath(l, axis === 'w' ? k : 1, axis === 'h' ? k : 1);
          // Die linke obere Ecke bleibt stehen, auch wenn der Pfad nicht im Ursprung beginnt.
          const [ox, oy] = [local!.minX * (axis === 'w' ? 1 - k : 0) * l.transform.scale, local!.minY * (axis === 'h' ? 1 - k : 0) * l.transform.scale];
          const a = (l.transform.rotation * Math.PI) / 180;
          return { ...next, transform: { ...l.transform, x: l.transform.x + ox * Math.cos(a) - oy * Math.sin(a), y: l.transform.y + ox * Math.sin(a) + oy * Math.cos(a) } };
        }
        if (l.type !== 'text' || l.width === null) return l;
        if (axis === 'w') return { ...l, width: to / l.transform.scale };
        return { ...l, frame: { fit: false, maxSize: 40, align: 'top', ...l.frame, height: to / l.transform.scale } };
      }, `stretch-${axis}`);
  };
  return (
    <div className="ui-pair">
      <NumberField label={t.x} value={box?.minX ?? x} unit="mm" step={0.1} disabled={off} onChange={(v) => set((o) => ({ x: o.x + v - (box?.minX ?? o.x) }), 'verschoben', 'Moved', 'x')} />
      <NumberField label={t.y} value={box?.minY ?? y} unit="mm" step={0.1} disabled={off} onChange={(v) => set((o) => ({ y: o.y + v - (box?.minY ?? o.y) }), 'verschoben', 'Moved', 'y')} />
      <PlaceButton />
      <NumberField label={t.width} short={t.widthShort} value={w} unit="mm" min={0.1} step={0.1} disabled={off || !w} onChange={(v) => resize('w', v)} />
      <NumberField label={t.height} short={t.heightShort} value={h} unit="mm" min={0.1} step={0.1} disabled={off || !h} onChange={(v) => resize('h', v)} />
      <IconButton icon="kette" label={p.keepRatio} pressed={held} disabled={off || !loose} onClick={() => setStudio({ keepRatio: !keep })} />
      <NumberField label={t.angle} value={rotation} unit="°" step={1} min={-360} max={360} disabled={off} onChange={(v) => set(() => ({ rotation: v }), 'gedreht', 'Rotated', 'rotation')} />
      <NumberField label={t.size} value={scale * 100} unit="%" digits={0} min={1} max={10000} disabled={off} onChange={(v) => set(() => ({ scale: v / 100 }), 'skaliert', 'Resized', 'scale')} />
    </div>
  );
}

/** Neun Felder auf dem Blatt, wahlweise mit Abstand zum Rand. */
function PlaceButton({ full }: { full?: boolean }) {
  const t = useTexts(propTexts);
  const paper = useEditor((s) => s.doc.paper);
  const selection = useEditor((s) => s.selection);
  const free = useEditor((s) => s.doc.layers.some((l) => s.selection.includes(l.id) && !l.locked));
  const [gap, setGap] = useState<number | null>(null);
  const area = gap === null ? writableArea(paper, printerOffset()) : writableArea(paper, printerOffset(), { left: gap, top: gap, right: gap, bottom: gap });
  const place = (cell: keyof typeof PLACE_CELLS): void => {
    const drawn = useDrawings.getState().byLayer;
    const layers = useEditor.getState().doc.layers.filter((l) => selection.includes(l.id) && !l.locked);
    const box = union(layers.flatMap((l) => sheetBox(sceneItem(l, drawn.get(l.id))) ?? []));
    if (!box) return;
    const [dx, dy] = alignShift(box, area, PLACE_CELLS[cell]);
    edit(historyLabel(layers.map((l) => l.id), 'platziert', 'Placed'), (d) => ({ ...d, layers: d.layers.map((l) => (layers.includes(l) ? { ...l, transform: { ...l.transform, x: l.transform.x + dx, y: l.transform.y + dy } } : l)) }));
  };
  const trigger = full ? <Button full disabled={!free}>{t.place}</Button> : <IconButton icon="gitter" label={t.place} disabled={!free} />;
  return (
    <Popover label={t.place} side="left" width={200} trigger={trigger}>
      <div className="grid gap-2">
        <NineGrid value={null} ratio={paper.w / paper.h} onChange={place} />
        <NumberField label={t.edge} value={gap ?? area.minX} unit="mm" min={0} max={Math.min(paper.w, paper.h) / 2 - 1} step={1} digits={0} onChange={setGap} />
        <p className="ui-hint">{t.placeHint}</p>
      </div>
    </Popover>
  );
}

function PenRow() {
  const pen = useShownPen();
  const free = useEditor((s) => s.doc.layers.some((l) => s.selection.includes(l.id) && !l.locked));
  return <PenField pen={pen} onPick={takePen} transfer disabled={!free} />;
}

function Kind({ layer }: { layer: Layer }) {
  switch (layer.type) {
    case 'text':
      return <TextProps layer={layer} />;
    case 'trace':
    case 'image':
      return <PhotoProps layer={layer} />;
    case 'svg':
      return <SvgProps layer={layer} />;
    case 'path':
      return <PathProps layer={layer} />;
    case 'generator':
      return (
        <Suspense fallback={null}>
          <GeneratorProps layer={layer} />
        </Suspense>
      );
  }
}

const SvgProps = ({ layer }: { layer: Of<'svg'> }) => {
  const t = useTexts(propTexts);
  return (
    <Group title={t.svg}>
      <ParamControls params={SVG_PARAMS} values={{ ...defaults(SVG_PARAMS), ...layer.params }} onChange={setParam(layer)} />
    </Group>
  );
};
const PathProps = ({ layer }: { layer: Of<'path'> }) => {
  const t = useTexts(propTexts);
  return (
    <Group title={t.sketch}>
      <div className="grid grid-cols-2 gap-1.5">
        <Button icon="knoten" onClick={() => chooseTool('nodes')}>{t.editNodes}</Button>
        <Button icon="stift" onClick={() => chooseTool('pen')} disabled={!layer.visible}>{t.drawOn}</Button>
      </div>
    </Group>
  );
};

// --- Text ----------------------------------------------------------------------------------------------------------

/** Schwankung wie beim Schreiben: 100 % ist, was die Schrift mitbringt. */
const VARY = ['rotation', 'size', 'baseline', 'spacing', 'wobble', 'drift', 'slant'] as const;
const FULL = { rotation: 2.5, size: 0.06, baseline: 0.06, spacing: 0.05, wobble: 0.02, drift: 0.012, slant: 2 } as const;
const liveliness = (l: TextLayer): number => Math.round(Math.min(1.5, VARY.reduce((n, k) => n + l.variation[k] / FULL[k], 0) / VARY.length) * 100);
/** Skaliert, was da ist, und fängt bei null mit den Vorgaben an. */
const varied = (l: TextLayer, percent: number): TextLayer['variation'] => {
  const now = liveliness(l);
  return Object.fromEntries(VARY.map((k) => [k, now > 0 ? (l.variation[k] * percent) / now : (FULL[k] * percent) / 100])) as unknown as TextLayer['variation'];
};

function TextProps({ layer }: { layer: Of<'text'> }) {
  const t = useTexts(propTexts);
  const f = useFormat();
  const fonts = useFonts();
  const paper = useEditor((s) => s.doc.paper);
  const [last, setLast] = useState(layer.variation);
  const fit = layer.frame?.fit === true;
  const drawn = useDrawings((s) => s.byLayer.get(layer.id)?.drawing?.frame?.size);
  const lively = liveliness(layer);
  const ruled = paper.ruling !== 'none';
  return (
    <>
      <Select label={t.font} value={layer.fontId} options={fonts} onChange={(fontId) => { change(layer, { fontId }, 'Schrift gewechselt', 'Changed handwriting'); setStudio({ fontId }); }} />
      <div className="grid grid-cols-2 gap-1.5">
        <NumberField label={t.size} value={fit ? (drawn ?? layer.size) : layer.size} unit="mm" min={1} max={100} step={0.1} disabled={fit} onChange={(size) => change(layer, { size }, 'Schriftgröße geändert', 'Changed text size', 'size')} />
        <NumberField label={t.spacing} value={layer.size * layer.lineHeight} unit="mm" min={layer.size * 0.8} max={layer.size * 6} step={0.1} disabled={layer.onRuling && ruled} onChange={(v) => change(layer, { lineHeight: v / layer.size }, 'Zeilenabstand geändert', 'Changed line spacing', 'line')} />
      </div>
      <SliderField label={t.variation} value={lively} min={0} max={150} step={5} unit="%" onChange={(v) => { if (lively > 0) setLast(layer.variation); change(layer, { variation: lively === 0 && v > 0 ? varied({ ...layer, variation: last }, v) : varied(layer, v) }, 'Lebendigkeit geändert', 'Changed variation', 'variation'); }} />
      <div className="flex items-center gap-1.5">
        <Segmented label={t.align} value={layer.align} onChange={(align) => change(layer, { align }, 'Text ausgerichtet', 'Aligned text')} options={[{ value: 'left', label: t.left, icon: 'alLinksT', iconOnly: true }, { value: 'center', label: t.center, icon: 'alMitteT', iconOnly: true }, { value: 'right', label: t.right, icon: 'alRechtsT', iconOnly: true }]} />
        <span className="ml-auto" />
        <IconButton icon="wuerfel" label={t.reroll} onClick={() => change(layer, { seed: 1 + Math.floor(Math.random() * 9998) }, 'Neu gewürfelt', 'Rerolled')} />
        <Button icon="cursor" onClick={() => runId('studio.edit')}>{t.write}</Button>
      </div>
      {ruled && <Switch checked={layer.onRuling} onChange={(onRuling) => change(layer, { onRuling }, 'Auf Linien gesetzt', 'Snapped to ruling')}>{t.onRuling}</Switch>}
      <Switch checked={fit} disabled={layer.width === null || layer.arrange !== 'lines'} onChange={(on) => change(layer, { frame: { height: layer.frame?.height ?? Math.max(20, layer.size * layer.lineHeight * 3), maxSize: 40, align: 'top', ...layer.frame, fit: on } }, on ? 'Text eingepasst' : 'Feste Größe', on ? 'Fitted text' : 'Fixed size')}>{t.fit}</Switch>
      <PensInText layer={layer} f={f} />
    </>
  );
}

type Auto = 'marks' | 'line' | 'word' | 'letter' | 'random';
const CYCLE: readonly Pen[] = [{ color: '#23408f', width: 0.5 }, { color: '#a63a26', width: 0.5 }];
function PensInText({ layer, f }: { layer: Of<'text'>; f: ReturnType<typeof useFormat> }) {
  const t = useTexts(propTexts);
  const label = useLabel();
  const range = markedRange(useTextEdit(), layer.id);
  const auto = layer.pens?.auto ?? null;
  const marks = layer.pens?.marks ?? [];
  const mode: Auto = !auto ? 'marks' : auto.order === 'random' ? 'random' : auto.by;
  const set = (next: PenCycle | null, merge = ''): void => change(layer, { pens: next || marks.length ? { marks, auto: next } : undefined }, 'Stifte im Text geändert', 'Changed pens in text', merge);
  const own = [...new Map(marks.map((m) => [JSON.stringify(m.pen), m.pen])).values()];
  const line = (pen: Pen, end: ReactNode) => (
    <>
      <InkChip color={pen.color} />
      <span className="ui-truncate">{pen.name ?? label(inkLabel(pen.color))} <span className="ui-quiet ui-num">{penWidth(pen, f)}</span></span>
      <span className="ui-quiet ml-auto flex items-center gap-1">{end}</span>
    </>
  );
  return (
    <Group title={t.pensInText}>
      <Select
        label={t.pensInText}
        value={mode}
        onChange={(v) => set(v === 'marks' ? null : { by: v === 'random' ? 'word' : v, order: v === 'random' ? 'random' : 'cycle', pens: auto?.pens ?? [layer.pen, CYCLE.find((p) => p.color !== layer.pen.color)!] })}
        options={[{ value: 'marks', label: t.marked }, { value: 'line', label: t.byLine }, { value: 'word', label: t.byWord }, { value: 'letter', label: t.byLetter }, { value: 'random', label: t.random }]}
      />
      {auto ? (
        <div className="grid gap-1.5">
          {auto.pens.map((pen, i) => (
            <div key={i} className="flex items-center gap-1">
              <div className="min-w-0 flex-1"><PenField pen={pen} onPick={(next) => set({ ...auto, pens: auto.pens.with(i, next) }, 'auto')} /></div>
              <IconButton icon="minus" label={t.dropPen} disabled={auto.pens.length < 2} onClick={() => set({ ...auto, pens: auto.pens.toSpliced(i, 1) })} />
            </div>
          ))}
          <Button icon="plus" disabled={auto.pens.length > 7} onClick={() => set({ ...auto, pens: [...auto.pens, { ...auto.pens.at(-1)!, color: ['#23408f', '#a63a26', '#2c6a4a', '#1a6d7f', '#93600f', '#b03d66', '#24272b'].find((c) => !auto.pens.some((p) => p.color === c)) ?? '#24272b' }] })}>{t.addPen}</Button>
        </div>
      ) : (
        <ul className="mark-list">
          <li>{line(layer.pen, own.length ? t.rest : t.wholeText)}</li>
          {own.map((pen) => (
            <li key={JSON.stringify(pen)}>
              {line(pen, <>{t.spots(spots(layer, pen))}<IconButton icon="x" label={t.unmark(label(inkLabel(pen.color)))} onClick={() => markText(layer.id, { from: 0, to: textChars(layer.text).length }, null)} /></>)}
            </li>
          ))}
        </ul>
      )}
      {range ? <PenField pen={marks.find((m) => m.from <= range.from && m.to > range.from)?.pen ?? layer.pen} onPick={(pen) => markText(layer.id, range, pen)} /> : !auto && <p className="ui-hint">{t.markHint}</p>}
    </Group>
  );
}

// --- Strich --------------------------------------------------------------------------------------------------------

function Stroke({ layer }: { layer: Layer }) {
  const t = useTexts(propTexts);
  const f = useFormat();
  const { pen, second } = layer;
  const width = Math.max(pen.width, layer.lineWidth ?? 0);
  const set = (part: Partial<Pick<Layer, 'lineWidth' | 'second'>>, de: string, en: string, merge = ''): void => editLayer(layer.id, { de, en }, (l) => ({ ...l, ...part }), merge);
  const paint = (part: Partial<SecondStroke>, merge = ''): void => set({ second: { ...second!, ...part } }, 'Zweiten Strich geändert', 'Changed second stroke', merge);
  return (
    <Group title={t.stroke}>
      <SliderField label={t.lineWidth} value={width} min={pen.width} max={Math.max(3, pen.width * 6)} step={0.1} format={(v) => t.passes(f.mm(v, 1), passes(v, pen.width))} onChange={(v) => set({ lineWidth: v <= pen.width * 1.05 ? undefined : v }, 'Strichstärke geändert', 'Changed stroke width', 'line-width')} />
      <Switch checked={second !== undefined} onChange={(on) => set({ second: on ? { kind: 'shadow', pen: { color: '#24272b', width: pen.width }, dx: 0.8, dy: 0.8, distance: 0.5 } : undefined }, on ? 'Zweiter Strich' : 'Ohne zweiten Strich', on ? 'Added second stroke' : 'Removed second stroke')}>{second?.kind === 'outline' ? t.outline : t.shadow}</Switch>
      {second && (
        <>
          <div className="flex items-center gap-1.5">
            <Segmented label={t.secondKind} value={second.kind} onChange={(kind) => paint({ kind })} options={[{ value: 'shadow', label: t.shadowShort }, { value: 'outline', label: t.outlineShort }]} />
            <div className="min-w-0 flex-1"><PenField pen={second.pen} onPick={(p) => paint({ pen: p })} /></div>
          </div>
          {second.kind === 'shadow' ? (
            <div className="grid grid-cols-2 gap-1.5">
              <NumberField label={t.rightward} value={second.dx} unit="mm" min={-20} max={20} step={0.1} onChange={(dx) => paint({ dx }, 'dx')} />
              <NumberField label={t.down} value={second.dy} unit="mm" min={-20} max={20} step={0.1} onChange={(dy) => paint({ dy }, 'dy')} />
            </div>
          ) : (
            <SliderField label={t.distance} value={second.distance} min={0} max={5} step={0.1} unit="mm" onChange={(distance) => paint({ distance }, 'distance')} />
          )}
        </>
      )}
    </Group>
  );
}

// --- Foto ----------------------------------------------------------------------------------------------------------

function PhotoProps({ layer }: { layer: Of<'trace' | 'image'> }) {
  const t = useTexts(propTexts);
  const label = useLabel();
  const underlay = useEditor((s) => s.doc.underlay);
  const style = layer.type === 'trace' ? 'lines' : layer.style;
  const params = layer.type === 'trace' ? TRACE_PARAMS : photoStyle(layer.style).params;
  const under = underlay?.visible === true && underlay.imageId === layer.imageId;
  const swap = (next: string): void =>
    editLayer(layer.id, { de: 'Art der Zeichnung geändert', en: 'Changed drawing style' }, (l) => {
      if (l.type !== 'trace' && l.type !== 'image') return l;
      const { id, name, visible, locked, transform, pen, process, lineWidth, second, mirrored } = l;
      return { id, name, visible, locked, transform, pen, process, lineWidth, second, mirrored, ...photoContent(l.imageId, next as PhotoStyle, l.width) } as Layer;
    });
  return (
    <Group title={layer.type === 'trace' ? t.tracing : t.photo}>
      <Select label={t.style} value={style} onChange={swap} options={[{ value: 'lines', label: t.traceLines }, ...PHOTO_STYLES.map((s) => ({ value: s.id as string, label: label(s.label) }))]} />
      <ParamControls params={params} values={{ ...defaults(params), ...layer.params }} onChange={setParam(layer)} />
      {layer.type === 'image' && <Palette layer={layer} />}
      <Switch checked={under} onChange={(visible) => edit(visible ? { de: 'Foto darunter gezeigt', en: 'Showed photo underneath' } : { de: 'Foto darunter ausgeblendet', en: 'Hid photo underneath' }, (d) => ({ ...d, underlay: { imageId: layer.imageId, x: layer.transform.x, y: layer.transform.y, width: layer.width * layer.transform.scale, rotation: layer.transform.rotation, opacity: d.underlay?.opacity ?? 0.35, visible } }))}>{t.under}</Switch>
      {under && <SliderField label={t.opacity} value={Math.round(underlay!.opacity * 100)} min={5} max={100} step={5} unit="%" onChange={(v) => edit({ de: 'Foto darunter angepasst', en: 'Adjusted photo underneath' }, (d) => ({ ...d, underlay: d.underlay && { ...d.underlay, opacity: v / 100 } }), 'underlay')} />}
      <div className="grid grid-cols-2 gap-1.5">
        <Button onClick={() => setStudio({ traceView: 'compare' })}>{t.compare}</Button>
        {layer.type === 'trace' && <Button onClick={() => setStudio({ traceView: 'corners' })}>{t.corners}</Button>}
      </div>
    </Group>
  );
}

/** Mehrere Stifte für ein Foto: Die Farben schlägt das Bild vor, ändern kann man jede. */
function Palette({ layer }: { layer: Of<'image'> }) {
  const t = useTexts(propTexts);
  const [busy, setBusy] = useState(false);
  const n = layer.palette.length || 1;
  const take = async (count: number): Promise<void> => {
    if (count < 2) {
      change(layer, { palette: [] }, 'Ein Stift', 'One pen');
      return;
    }
    setBusy(true);
    try {
      change(layer, { palette: await tasks.run('palette', { imageId: layer.imageId, count }) }, 'Stifte aus dem Bild', 'Pens from the image');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Select label={t.pens} value={String(n)} disabled={busy} onChange={(v) => void take(Number(v)).catch(report)} options={[1, 2, 3, 4, 5, 6].map((k) => ({ value: String(k), label: t.penCount(k) }))} />
      {layer.palette.length > 1 && (
        <div className="flex gap-1.5">
          {layer.palette.map((color, i) => (
            <label key={i} className="palette-ink">
              <InkChip color={color} />
              <input type="color" aria-label={t.colorN(i + 1)} value={color} onChange={(e) => change(layer, { palette: layer.palette.with(i, e.target.value) }, 'Farbe geändert', 'Changed color', `palette-${i}`)} />
            </label>
          ))}
        </div>
      )}
    </>
  );
}

// --- Papier --------------------------------------------------------------------------------------------------------

const setPaper = (part: Partial<Paper> | ((p: Paper) => Paper), merge = ''): void => edit({ de: 'Papier geändert', en: 'Changed paper' }, (d) => ({ ...d, paper: typeof part === 'function' ? part(d.paper) : { ...d.paper, ...part } }), merge);

/** Nichts gewählt: Dann geht es um das Blatt. */
function PaperProps() {
  const t = useTexts(propTexts);
  const label = useLabel();
  const paper = useEditor((s) => s.doc.paper);
  const known = PAPERS.some((p) => p.id === paper.preset);
  const resize = (w: number, h: number): void => setPaper((p) => ({ ...p, preset: 'custom', w, h, matX: p.matX + (p.w - w) / 2, matY: p.matY + (p.h - h) / 2 }), 'paper-size');
  const quarter = ((Math.round(paper.rotation / 90) % 4) + 4) % 4;
  return (
    <div className="ui-props">
      <div className="flex min-h-5 items-center gap-2">
        <Icon name="blatt" size={16} />
        <h2 className="font-semibold">{t.paper}</h2>
        <span className="ui-quiet ml-auto text-xs">{t.nothingSelected}</span>
      </div>
      <Select label={t.format} value={known ? paper.preset : 'custom'} onChange={(id) => id !== 'custom' && setPaper((p) => ({ ...newPaper(id), ruling: p.ruling, rulingSpacing: p.rulingSpacing, rulingTop: p.rulingTop }))} options={[...PAPERS.map((p) => ({ value: p.id, label: label(p.label) })), ...(known ? [] : [{ value: 'custom', label: t.custom }])]} />
      <div className="ui-pair">
        <NumberField label={t.width} short={t.widthShort} value={paper.w} unit="mm" min={20} max={400} step={0.1} onChange={(w) => resize(w, paper.h)} />
        <NumberField label={t.height} short={t.heightShort} value={paper.h} unit="mm" min={20} max={400} step={0.1} onChange={(h) => resize(paper.w, h)} />
        <IconButton icon="tausch" label={t.swap} onClick={() => resize(paper.h, paper.w)} />
      </div>
      <Group title={t.ruling}>
        <Select label={t.ruling} value={paper.ruling} onChange={(ruling) => setPaper({ ruling })} options={[{ value: 'none', label: t.blank }, { value: 'lined', label: t.lined }, { value: 'grid', label: t.grid }, { value: 'dots', label: t.dots }]} />
        {paper.ruling !== 'none' && (
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField label={t.pitch} value={paper.rulingSpacing} unit="mm" min={2} max={50} step={0.1} onChange={(rulingSpacing) => setPaper({ rulingSpacing }, 'ruling')} />
            <NumberField label={t.firstLine} value={paper.rulingTop} unit="mm" min={0} max={200} step={0.5} onChange={(rulingTop) => setPaper({ rulingTop }, 'ruling-top')} />
          </div>
        )}
        <p className="ui-hint">{t.rulingHint}</p>
      </Group>
      <Group title={t.onMat}>
        <div className="flex gap-3">
          <div className="w-36 flex-none"><NineGrid value={null} ratio={1.1} onChange={(cell) => setPaper((p) => placePaper(p, PLACE_CELLS[cell]))} /></div>
          <div className="grid flex-1 content-start gap-1.5">
            <NumberField label={t.fromLeft} value={paper.matX} unit="mm" step={0.5} onChange={(matX) => setPaper({ matX }, 'mat-x')} />
            <NumberField label={t.fromTop} value={paper.matY} unit="mm" step={0.5} onChange={(matY) => setPaper({ matY }, 'mat-y')} />
            <Select label={t.rotation} value={String(quarter)} onChange={(v) => setPaper((p) => placePaper({ ...p, rotation: Number(v) * 90 }, { h: 'center', v: 'center' }))} options={ROTATIONS.map((r) => ({ value: String(r / 90), label: t.degrees(r) }))} />
          </div>
        </div>
      </Group>
    </div>
  );
}
