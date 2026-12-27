import { useRef } from 'react';
import { dimTexts } from '../../app/dims/texts.ts';
import { another, penName, penSort } from '../../app/pens.ts';
import type { Pen } from '../../engine/types.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { IconButton } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import { StrokeChip } from '../../ui/ink.tsx';
import { PenPopover } from './pens.tsx';
import './text.css';

/** Stift der Maße. Der erste Klick schlägt gleich eine Farbe vor, die sich von der Zeichnung abhebt. */
export default function DimPen({ own, base, onChange }: { own: Pen | undefined; base: Pen; onChange: (pen: Pen | undefined) => void }) {
  const t = useTexts(dimTexts);
  const label = useLabel();
  const field = useRef<HTMLButtonElement>(null);
  const pen = own ?? base;
  const [name, sort] = own ? [label(penName(own)), label(penSort(own))] : [t.same, ''];
  return (
    <div>
      <span className="ui-quiet text-small">{t.pen}</span>
      <div className="dims-pen">
        <PenPopover pen={pen} onChange={onChange}>
          <button ref={field} type="button" className="pen-row" aria-label={`${t.pen}: ${name} ${sort}`.trim()} onClick={() => own ?? onChange(another([base]))}>
            <StrokeChip color={pen.color} width={pen.width} />
            <span className="ui-truncate">{name}</span>{' '}
            <span className="ui-quiet text-small ui-num ui-truncate">{sort}</span>
            <Icon name="runter" size={14} />
          </button>
        </PenPopover>
        {own && (
          <IconButton icon="zurueck" label={t.reset} onClick={() => {
            field.current?.focus();
            onChange(undefined);
          }} />
        )}
      </div>
    </div>
  );
}
