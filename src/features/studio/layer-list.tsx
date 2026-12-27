import { useMemo, useRef } from 'react';
import { dimTexts } from '../../app/dims/texts.ts';
import { redraw, useDrawings } from '../../app/drawings.ts';
import { rename, reorder, setLocked, setVisible } from '../../app/layers.ts';
import { sceneItem } from '../../app/scene.ts';
import { Thumb } from '../../app/thumb.tsx';
import { useRenaming } from '../../app/ui-state.ts';
import type { GeneratorLayer, Layer } from '../../engine/types.ts';
import { useTexts } from '../../i18n/index.ts';
import { select, useEditor } from '../../store/editor.ts';
import { IconButton } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { ReorderList, type SubRow } from '../../ui/reorder.tsx';
import { dimPenOf, hasDims, pickDims, showDims } from './dims-pen.ts';
import { useStudio } from './state.ts';
import { texts } from './texts.ts';
import './layers.css';

/** Liste der Ebenen; kommt erst mit der ersten Ebene. */
export function LayerList() {
  const t = useTexts(texts);
  const layers = useEditor((s) => s.doc.layers);
  const selection = useEditor((s) => s.selection);
  // Das Oberste steht oben, im Dokument steht es zuletzt.
  const shown = useMemo(() => [...layers].reverse(), [layers]);
  const anchor = useRef<string | null>(null);
  const pick = (id: string, how: 'only' | 'add' | 'range'): void => {
    if (useStudio.getState().pipette) {
      void import('./pen-moves.ts').then((m) => m.dropper(id, how === 'range'));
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
  const dims = useStudio((s) => s.dims);
  const pickPart = (id: string, give: boolean): void => {
    if (useStudio.getState().pipette) void import('./pen-moves.ts').then((m) => m.dropper(id, give, true));
    else pickDims(id);
  };
  const part = (l: Layer): SubRow | null => (hasDims(l) ? { selected: dims === l.id, onSelect: (how) => pickPart(l.id, how === 'range'), content: <DimsRow layer={l} /> } : null);
  return <ReorderList tree sub={part} label={t.layers} items={shown} selected={selection} onSelect={pick} onReorder={(ids) => reorder([...ids].reverse())} onActivate={(id) => useRenaming.setState({ id })} render={(l) => <LayerRow layer={l} />} />;
}

/** Die Maße unter ihrem Ansichtenblatt: eigenes Auge, eigener Stift, sonst alles mit der Ebene. */
function DimsRow({ layer }: { layer: Layer & GeneratorLayer }) {
  const t = useTexts(dimTexts);
  const shown = !layer.dimsHidden;
  return (
    <>
      <span className="ui-row-btn" />
      <span className="dims-eye">
        <button type="button" className="ui-row-btn" aria-label={shown ? t.hide : t.show} aria-pressed={!shown} onClick={() => showDims(layer.id, !shown)}>
          <Icon name={shown ? 'auge' : 'augeZu'} />
        </button>
      </span>
      <span className={`ui-truncate flex-1 ${shown && layer.visible ? '' : 'ui-quiet'}`}>{t.dims}</span>
      <InkChip color={dimPenOf(layer).color} />
      <span className="ui-row-btn" />
    </>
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
