import { useMemo, useRef } from 'react';
import { runId } from '../../app/commands.ts';
import { redraw, useDrawings } from '../../app/drawings.ts';
import { duplicateLayers, historyLabel, rename, removeLayers, reorder, setLocked, setVisible } from '../../app/layers.ts';
import { sceneItem } from '../../app/scene.ts';
import { useSummary } from '../../app/summary.ts';
import { Thumb } from '../../app/thumb.tsx';
import { useRenaming } from '../../app/ui-state.ts';
import type { Layer, Transform } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { editLayer, select, travel, useEditor } from '../../store/editor.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { localBox, sheetBox } from '../../ui/canvas/index.ts';
import { NumberField } from '../../ui/field.tsx';
import { Icon } from '../../ui/icon.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { ReorderList } from '../../ui/reorder.tsx';
import { Empty } from '../../ui/status.tsx';
import './panels.css';
import { inkTexts, texts } from './texts.ts';

/** Ebenen, Eigenschaften, Stifte, Verlauf: die Bereiche rechts im Pro-Modus. */

export const LayerCount = () => {
  const n = useEditor((s) => s.doc.layers.length);
  return <span className="ui-quiet pr-2">{n || ''}</span>;
};

export function Layers() {
  const t = useTexts(texts);
  const layers = useEditor((s) => s.doc.layers);
  const selection = useEditor((s) => s.selection);
  // Das Oberste steht oben, im Dokument steht es zuletzt.
  const shown = useMemo(() => [...layers].reverse(), [layers]);
  const anchor = useRef<string | null>(null);
  if (!layers.length)
    return (
      <Empty text={t.noLayers}>
        <Button onClick={() => runId('app.open')}>{t.open}</Button>
      </Empty>
    );
  const pick = (id: string, how: 'only' | 'add' | 'range'): void => {
    const order = shown.map((l) => l.id);
    if (how === 'add') select(selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id]);
    else if (how === 'range' && anchor.current !== null) {
      const [a, b] = [order.indexOf(anchor.current), order.indexOf(id)].sort((x, y) => x - y) as [number, number];
      select(order.slice(Math.max(0, a), b + 1));
      return;
    } else select([id]);
    anchor.current = id;
  };
  return <ReorderList tree label={t.layers} items={shown} selected={selection} onSelect={pick} onReorder={(ids) => reorder([...ids].reverse())} onActivate={(id) => useRenaming.setState({ id })} render={(l) => <LayerRow layer={l} />} />;
}

function LayerRow({ layer }: { layer: Layer }) {
  const t = useTexts(texts);
  const drawn = useDrawings((s) => s.byLayer.get(layer.id));
  const renaming = useRenaming((s) => s.id === layer.id);
  const items = useMemo(() => [sceneItem(layer, drawn)], [layer, drawn]);
  const done = (): void => useRenaming.setState({ id: null });
  return (
    <>
      <button type="button" className="ui-row-btn" aria-label={layer.visible ? t.hide : t.show} aria-pressed={!layer.visible} onClick={() => setVisible([layer.id], !layer.visible)}>
        <Icon name={layer.visible ? 'auge' : 'augeZu'} />
      </button>
      <span className="ui-thumb" data-off={!layer.visible || undefined}>
        <Thumb items={items} width={36} height={25} />
      </span>
      {renaming ? (
        <input
          className="layer-name"
          aria-label={t.layerName}
          defaultValue={layer.name}
          maxLength={100}
          ref={(el) => el?.select()}
          onBlur={(e) => {
            rename(layer.id, e.target.value);
            done();
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') e.currentTarget.value = layer.name;
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }}
        />
      ) : (
        <span className={`ui-truncate flex-1 ${layer.visible ? '' : 'ui-quiet'}`}>{layer.name}</span>
      )}
      {drawn?.state === 'busy' && !renaming && <span className="ui-quiet text-xs">{t.busy}</span>}
      {drawn?.state === 'failed' && <IconButton icon="fehler" label={t.retry} onClick={() => redraw(layer.id)} />}
      <InkChip color={drawn?.drawing?.groups[0]?.color ?? layer.pen.color} />
      <button type="button" className="ui-row-btn" data-quiet={!layer.locked || undefined} aria-label={layer.locked ? t.unlock : t.lock} aria-pressed={layer.locked} onClick={() => setLocked([layer.id], !layer.locked)}>
        <Icon name={layer.locked ? 'schloss' : 'schlossAuf'} size={13} />
      </button>
    </>
  );
}

export function LayerFoot() {
  const t = useTexts(texts);
  const selection = useEditor((s) => s.selection);
  const none = !selection.length;
  return (
    <>
      <IconButton icon="plus" label={t.add} onClick={() => runId('app.place')} />
      <IconButton icon="kopie" label={t.duplicate} shortcut="Mod+J" disabled={none} onClick={() => duplicateLayers(selection)} />
      <span className="ml-auto">
        <IconButton icon="papierkorb" label={t.remove} shortcut="Backspace" disabled={none} onClick={() => removeLayers(selection)} />
      </span>
    </>
  );
}

export function Properties() {
  const t = useTexts(texts);
  const selection = useEditor((s) => s.selection);
  const layer = useEditor((s) => (s.selection.length === 1 ? s.doc.layers.find((l) => l.id === s.selection[0]) : undefined));
  if (!layer) return <p className="ui-quiet p-3">{selection.length ? t.several(selection.length) : t.nothing}</p>;
  return <Geometry layer={layer} />;
}

function Geometry({ layer }: { layer: Layer }) {
  const t = useTexts(texts);
  const drawn = useDrawings((s) => s.byLayer.get(layer.id));
  const item = sceneItem(layer, drawn);
  const [local, box] = [localBox(item), sheetBox(item)];
  const set = (change: (t: Transform) => Partial<Transform>, de: string, en: string, merge: string): void => editLayer(layer.id, historyLabel([layer.id], de, en), (l) => ({ ...l, transform: { ...l.transform, ...change(l.transform) } }), merge);
  const { scale, rotation, x, y } = layer.transform;
  const [w, h] = local ? [(local.maxX - local.minX) * scale, (local.maxY - local.minY) * scale] : [0, 0];
  const off = layer.locked;
  const resize = (to: number, from: number): void => {
    if (from > 0) set(({ scale: s }) => ({ scale: (s * to) / from }), 'skaliert', 'Resized', 'scale');
  };
  return (
    <div className="props">
      <h2 className="ui-truncate font-semibold">{layer.name}</h2>
      <div className="props-two">
        <NumberField label={t.x} value={box?.minX ?? x} unit="mm" step={0.1} disabled={off} onChange={(v) => set((o) => ({ x: o.x + v - (box?.minX ?? o.x) }), 'verschoben', 'Moved', 'x')} />
        <NumberField label={t.y} value={box?.minY ?? y} unit="mm" step={0.1} disabled={off} onChange={(v) => set((o) => ({ y: o.y + v - (box?.minY ?? o.y) }), 'verschoben', 'Moved', 'y')} />
        <NumberField label={t.width} short={t.widthShort} value={w} unit="mm" min={0.1} step={0.1} disabled={off || !w} onChange={(v) => resize(v, w)} />
        <NumberField label={t.height} short={t.heightShort} value={h} unit="mm" min={0.1} step={0.1} disabled={off || !h} onChange={(v) => resize(v, h)} />
        <NumberField label={t.angle} value={rotation} unit="°" step={1} min={-360} max={360} disabled={off} onChange={(v) => set(() => ({ rotation: v }), 'gedreht', 'Rotated', 'rotation')} />
        <NumberField label={t.size} value={scale * 100} unit="%" digits={0} min={1} max={10000} disabled={off} onChange={(v) => set(() => ({ scale: v / 100 }), 'skaliert', 'Resized', 'scale')} />
      </div>
    </div>
  );
}

export function Pens() {
  const t = useTexts(texts);
  const label = useLabel();
  const f = useFormat();
  const pens = useSummary()?.pens ?? [];
  if (!pens.length) return <p className="ui-quiet p-3">{t.noPens}</p>;
  return (
    <ul className="pen-list ui-num">
      {pens.map((p) => (
        <li key={`${p.color}/${p.width}`}>
          <InkChip color={p.color} />
          <span>
            {p.color in inkTexts ? label(inkTexts[p.color as keyof typeof inkTexts]) : t.pen} <span className="ui-quiet">{f.mm(p.width)}</span>
          </span>
          <span className="ui-quiet">{f.meters(p.length)}</span>
          <span className="ui-quiet text-right">{f.duration(p.seconds)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Verlauf: ein Klick springt dorthin. Was nach dem jetzigen Stand kommt, ist blass. */
export function History() {
  const t = useTexts(texts);
  const label = useLabel();
  const f = useFormat();
  const past = useEditor((s) => s.past);
  const future = useEditor((s) => s.future);
  const rows = [{ label: { de: t.opened, en: t.opened }, time: null }, ...past, ...future];
  return (
    <ul className="step-list ui-num" aria-label={t.history}>
      {rows.map((s, i) => (
        <li key={i}>
            <button type="button" aria-current={i === past.length ? 'step' : undefined} data-later={i > past.length || undefined} onClick={() => travel(i - past.length)}>
              <span className="ui-truncate">{label(s.label)}</span>
              {s.time !== null && <span className="ui-quiet">{f.time(s.time)}</span>}
            </button>
          </li>
      ))}
    </ul>
  );
}
