import { lazy, type ReactElement, Suspense, useState } from 'react';
import type { Pen } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { Icon } from '../../ui/icon.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { Popover } from '../../ui/overlay.tsx';
import { inkLabel, penWidth, takePen, useShownPen } from './pens.ts';
import { penTexts } from './texts.ts';

const Picker = lazy(() => import('./pen-choice.tsx'));

/** Stiftwahl nach §6b: Sorte, Breite, Farbe, Tempo, und wohin der Stift noch soll. */

/** Lässt sich der Stift von hier aus übertragen? `dims`: Es ist der Stift der Maße. */
export type Transfer = boolean | 'dims';

/** Feld, das den Stift zeigt und die Wahl daneben öffnet. */
export function PenField({ pen, onPick, transfer = false, disabled, mixed = false }: { pen: Pen; onPick: (pen: Pen) => void; transfer?: boolean; disabled?: boolean; mixed?: boolean }) {
  const t = useTexts(penTexts);
  const f = useFormat();
  const label = useLabel();
  const name = mixed ? t.mixed : (pen.name ?? label(inkLabel(pen.color)));
  const width = mixed ? '' : penWidth(pen, f);
  return (
    <PenPopover pen={pen} onPick={onPick} transfer={transfer}>
      <button type="button" className="ui-field" data-size="sm" disabled={disabled} aria-label={`${t.pen}: ${name} ${width}`.trim()}>
        {!mixed && <InkChip color={pen.color} />}
        <span className="ui-truncate">{name}</span> <span className="ui-quiet ui-num">{width}</span>
        <Icon name="runter" size={14} className="ui-chevron" />
      </button>
    </PenPopover>
  );
}

/** Unten in der Werkzeugleiste: der Stift der Auswahl oder der für Neues. */
export default function ToolPen() {
  const t = useTexts(penTexts);
  const f = useFormat();
  const label = useLabel();
  const pen = useShownPen();
  return (
    <PenPopover pen={pen} onPick={takePen} transfer side="right">
      <button type="button" className="tool-pen" aria-label={t.active(`${label(inkLabel(pen.color))}, ${penWidth(pen, f)}`)}>
        <i style={{ background: pen.color }} />
        <span className="ui-quiet ui-num">{f.number(pen.width, 1)}</span>
      </button>
    </PenPopover>
  );
}

export function PenPopover({ pen, onPick, transfer, side = 'left', children }: { pen: Pen; onPick: (pen: Pen) => void; transfer: Transfer; side?: 'left' | 'right'; children: ReactElement }) {
  const t = useTexts(penTexts);
  const [open, setOpen] = useState(false);
  return (
    <Popover label={t.choose} trigger={children} open={open} onOpenChange={setOpen} side={side} width={296} flush>
      <Suspense fallback={<div className="pen-wait" />}>
        <Picker pen={pen} onPick={onPick} transfer={transfer} close={() => setOpen(false)} />
      </Suspense>
    </Popover>
  );
}
