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
  const none = useEditor((s) => !s.doc.layers.length);
  return (
    <>
      {none ? (
        <Empty text={t.noLayers}>
          <Button onClick={() => runId('app.open')}>{t.open}</Button>
        </Empty>
      ) : (
        <Suspense fallback={null}><LayerList /></Suspense>
      )}
      <UnderlayRow />
    </>
  );
}
const LayerList = lazy(() => import('./layer-list.tsx').then((m) => ({ default: m.LayerList })));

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
