import { useMemo, useRef } from 'react';
import { runId } from '../../app/commands.ts';
import { redraw, useDrawings } from '../../app/drawings.ts';
import { duplicateLayers, rename, removeLayers, reorder, setLocked, setVisible } from '../../app/layers.ts';
import { sceneItem } from '../../app/scene.ts';
import { useSummary } from '../../app/summary.ts';
import { Thumb } from '../../app/thumb.tsx';
import { useRenaming } from '../../app/ui-state.ts';
import type { Layer } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { edit, select, travel, useEditor } from '../../store/editor.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { ReorderList } from '../../ui/reorder.tsx';
import { Empty } from '../../ui/status.tsx';
import './panels.css';
import { useAssetName } from './asset-name.ts';
import { useStudio } from './state.ts';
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
    if (useStudio.getState().pipette) {
      void import('./pipette.ts').then((m) => m.dropper(id, how === 'range'));
      return;
    }
    const order = shown.map((l) => l.id);
    if (how === 'add') select(selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id]);
    else if (how === 'range' && anchor.current !== null) {
      const [a, b] = [order.indexOf(anchor.current), order.indexOf(id)].sort((x, y) => x - y) as [number, number];
      select(order.slice(Math.max(0, a), b + 1));
      return;
    } else select([id]);
    anchor.current = id;
  };
  return (
    <>
      <ReorderList tree label={t.layers} items={shown} selected={selection} onSelect={pick} onReorder={(ids) => reorder([...ids].reverse())} onActivate={(id) => useRenaming.setState({ id })} render={(l) => <LayerRow layer={l} />} />
      <UnderlayRow />
    </>
  );
}

/** Das Foto unter der Tinte: keine Ebene, der Drucker zeichnet es nie. */
function UnderlayRow() {
  const t = useTexts(texts);
  const underlay = useEditor((s) => s.doc.underlay);
  const name = useAssetName(underlay?.imageId ?? null);
  if (!underlay) return null;
  const { visible } = underlay;
  return (
    <div className="underlay-row">
      <button type="button" className="ui-row-btn" aria-label={visible ? t.hideTemplate : t.showTemplate} aria-pressed={!visible} onClick={() => edit(visible ? { de: 'Vorlage ausgeblendet', en: 'Hid template' } : { de: 'Vorlage eingeblendet', en: 'Showed template' }, (d) => ({ ...d, underlay: d.underlay && { ...d.underlay, visible: !visible } }))}>
        <Icon name={visible ? 'auge' : 'augeZu'} />
      </button>
      <span className="ui-thumb">
        <Icon name="bild" size={14} />
      </span>
      <span className="ui-truncate flex-1">{name}</span>
      <span className="text-xs">{t.template}</span>
      <button type="button" className="ui-row-btn" aria-label={t.removeTemplate} onClick={() => edit({ de: 'Vorlage entfernt', en: 'Removed template' }, (d) => ({ ...d, underlay: null }))}>
        <Icon name="x" size={13} />
      </button>
    </div>
  );
}

function LayerRow({ layer }: { layer: Layer }) {
  const t = useTexts(texts);
  const drawn = useDrawings((s) => s.byLayer.get(layer.id));
  const target = useStudio((s) => s.pipette && s.target === layer.id);
  const renaming = useRenaming((s) => s.id === layer.id);
  const items = useMemo(() => [sceneItem(layer, drawn)], [layer, drawn]);
  const done = (): void => useRenaming.setState({ id: null });
  return (
    <>
      <button type="button" className="ui-row-btn" aria-label={layer.visible ? t.hide : t.show} aria-pressed={!layer.visible} onClick={() => setVisible([layer.id], !layer.visible)}>
        <Icon name={layer.visible ? 'auge' : 'augeZu'} />
      </button>
      <span className="ui-thumb" data-target={target || undefined} data-off={!layer.visible || undefined}>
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
