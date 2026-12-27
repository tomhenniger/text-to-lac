import { useMemo, useRef } from 'react';
import DimsList from '../../app/dims/list.tsx';
import { dimTexts } from '../../app/dims/texts.ts';
import { useDrawings } from '../../app/drawings.ts';
import { historyLabel } from '../../app/layers.ts';
import { another } from '../../app/pens.ts';
import type { ParamValues } from '../../engine/params.ts';
import type { Layer } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { editLayer } from '../../store/editor.ts';
import { IconButton } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { setDimPen, showDims } from './dims-pen.ts';
import { hostOf } from './dims-tool.ts';
import { PenPopover } from './pen-picker.tsx';
import { inkLabel, penWidth } from './pens.ts';

type Sheet = Extract<Layer, { type: 'generator' }>;

export default function DimsProps({ layer }: { layer: Sheet }) {
  const drawing = useDrawings((s) => s.byLayer.get(layer.id)?.drawing);
  const host = useMemo(() => hostOf(layer, drawing), [layer, drawing]);
  const set = (values: ParamValues): void => editLayer(layer.id, historyLabel([layer.id], 'neu bemaßt', 'Changed dimensions of'), (l) => (l.type === 'generator' ? { ...l, params: { ...l.params, ...values } } : l));
  if (layer.locked) return <DimPen layer={layer} />;
  return (
    <DimsList host={host} raw={layer.params} hidden={layer.dimsHidden === true} onChange={set} onShow={() => showDims(layer.id, true)}>
      <DimPen layer={layer} />
    </DimsList>
  );
}

/** Stift der Maße. Der erste Klick schlägt gleich eine Farbe vor, die sich von der Zeichnung abhebt. */
function DimPen({ layer }: { layer: Sheet }) {
  const t = useTexts(dimTexts);
  const f = useFormat();
  const label = useLabel();
  const field = useRef<HTMLButtonElement>(null);
  const own = layer.dimPen;
  const pen = own ?? layer.pen;
  const name = own ? (own.name ?? label(inkLabel(own.color))) : t.same;
  const width = own ? penWidth(own, f) : '';
  return (
    <div className="grid grid-cols-1 gap-1">
      <span className="ui-hint">{t.pen}</span>
      <div className="dims-pen">
        <PenPopover pen={pen} onPick={(p) => setDimPen(layer.id, p)} transfer="dims">
          <button ref={field} type="button" className="ui-field" data-size="sm" disabled={layer.locked} aria-label={`${t.pen}: ${name} ${width}`.trim()} onClick={() => own ?? setDimPen(layer.id, another([layer.pen]))}>
            <InkChip color={pen.color} />
            <span className="ui-truncate">{name}</span> <span className="ui-quiet ui-num">{width}</span>
            <Icon name="runter" size={14} className="ui-chevron" />
          </button>
        </PenPopover>
        {own && !layer.locked && (
          <IconButton icon="zurueck" label={t.reset} onClick={() => {
            field.current?.focus();
            setDimPen(layer.id, undefined);
          }} />
        )}
      </div>
    </div>
  );
}
