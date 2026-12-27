import { type ReactElement, type ReactNode, useEffect, useState } from 'react';
import { report } from '../../app/notify.ts';
import { historyLabel } from '../../app/layers.ts';
import type { Box } from '../../engine/geometry.ts';
import { PEN_SPEED, penId } from '../../engine/pens.ts';
import { newTextLayer } from '../../engine/text/defaults.ts';
import { layoutText } from '../../engine/text/layout.ts';
import type { Pen, Stroke } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { useEditor } from '../../store/editor.ts';
import { loadFont } from '../../store/fonts.ts';
import { addPen, copyInk, dropPen, pasteInk, pickInk, replaceEverywhere, useInk } from '../../store/pens.ts';
import { Button, IconButton, Kbd } from '../../ui/button.tsx';
import { moveFocus } from '../../ui/context.tsx';
import { Field, NumberField } from '../../ui/field.tsx';
import { Icon, type IconName } from '../../ui/icon.tsx';
import { Ink, InkChip } from '../../ui/ink.tsx';
import { Popover } from '../../ui/overlay.tsx';
import { SliderField } from '../../ui/slider.tsx';
import { inkLabel, INKS, KINDS, penWidth, takePen, useShownPen } from './pens.ts';
import { setStudio } from './state.ts';
import { penTexts } from './texts.ts';

/** Stiftwahl nach §6b: Sorte, Breite, Farbe, Tempo, und wohin der Stift noch soll. */

/** Feld, das den Stift zeigt und die Wahl daneben öffnet. */
export function PenField({ pen, onPick, transfer = false, disabled }: { pen: Pen; onPick: (pen: Pen) => void; transfer?: boolean; disabled?: boolean }) {
  const t = useTexts(penTexts);
  const f = useFormat();
  const label = useLabel();
  const name = pen.name ?? label(inkLabel(pen.color));
  return (
    <PenPopover pen={pen} onPick={onPick} transfer={transfer}>
      <button type="button" className="ui-field" data-size="sm" disabled={disabled} aria-label={`${t.pen}: ${name} ${penWidth(pen, f)}`}>
        <InkChip color={pen.color} />
        <span className="ui-truncate">{name}</span> <span className="ui-quiet ui-num">{penWidth(pen, f)}</span>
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

export function PenPopover({ pen, onPick, transfer, side = 'left', children }: { pen: Pen; onPick: (pen: Pen) => void; transfer: boolean; side?: 'left' | 'right'; children: ReactElement }) {
  const t = useTexts(penTexts);
  const [open, setOpen] = useState(false);
  return (
    <Popover label={t.choose} trigger={children} open={open} onOpenChange={setOpen} side={side} width={296} flush>
      <Picker pen={pen} onPick={onPick} transfer={transfer} close={() => setOpen(false)} />
    </Popover>
  );
}

function Picker({ pen, onPick, transfer, close }: { pen: Pen; onPick: (pen: Pen) => void; transfer: boolean; close: () => void }) {
  const t = useTexts(penTexts);
  const f = useFormat();
  const label = useLabel();
  const own = useEditor((s) => s.doc.pens);
  /** Solange gesetzt, ersetzt jede Wahl diesen Stift im ganzen Projekt. */
  const [replacing, setReplacing] = useState<Pen | null>(null);
  const [custom, setCustom] = useState(false);
  const pick = (next: Pen): void => {
    if (replacing) {
      replaceEverywhere(replacing, next, { de: 'Stift überall ersetzt', en: 'Replaced pen everywhere' });
      setReplacing(next);
    } else onPick(next);
  };
  const shown = replacing ?? pen;
  const plain = ({ color, speed }: Pen): Pen => ({ color, width: 0.5, ...(speed !== undefined && { speed }) });
  return (
    <div className="pen-picker">
      <div className="pen-body">
        <Sample pen={shown} />
        {replacing && (
          <p className="ui-hint flex items-start gap-2" role="status">
            <span className="flex-1">{t.replacing}</span>
            <Button onClick={() => setReplacing(null)}>{t.done}</Button>
          </p>
        )}
        <div role="radiogroup" aria-label={t.kindAndWidth} className="grid gap-2" onKeyDown={(e) => moveFocus(e)}>
          {KINDS.map((k) => (
            <div key={k.kind} className="pen-kind">
              <span>{k.name}</span>
              <div>
                {k.widths.map((width) => {
                  const on = shown.kind === k.kind && shown.width === width && !shown.name;
                  return (
                    <button key={width} type="button" role="radio" aria-checked={on} aria-label={`${k.name} ${f.mm(width)}`} onClick={() => pick({ ...plain(shown), width, kind: k.kind })}>
                      <i style={{ height: Math.max(1, width * 3.2) }} />
                      {f.number(width, 1)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="pen-inks" role="radiogroup" aria-label={t.color} onKeyDown={(e) => moveFocus(e)?.click()}>
          {INKS.map((color, i) => {
            const on = shown.color === color;
            return (
              <button key={color} type="button" role="radio" aria-checked={on} aria-label={label(inkLabel(color))} title={label(inkLabel(color))} tabIndex={on || (i === 0 && !(INKS as readonly string[]).includes(shown.color)) ? 0 : -1} onClick={() => pick({ ...shown, color })}>
                <InkChip color={color} />
              </button>
            );
          })}
        </div>
        <SliderField label={t.speed} value={shown.speed ?? 50} min={PEN_SPEED.min} max={PEN_SPEED.max} step={5} unit="mm/s" onChange={(speed) => pick({ ...shown, speed })} />
        {own?.map((p) => (
          <div key={penId(p)} className="flex items-center gap-1">
            <button type="button" className="pen-own" aria-pressed={penId(p) === penId(shown)} onClick={() => pick(p)}>
              <InkChip color={p.color} />
              <span className="ui-truncate">{p.name}</span>
              <span className="ui-quiet ui-num">{penWidth(p, f)}</span>
            </button>
            <IconButton icon="papierkorb" label={t.forget(p.name ?? '')} onClick={() => dropPen(p, { de: 'Eigenen Stift entfernt', en: 'Removed custom pen' })} />
          </div>
        ))}
      </div>
      {transfer && !replacing && <Transfer pen={pen} close={close} onReplace={() => setReplacing(pen)} />}
      <div className="pen-section">
        {custom ? (
          <Custom from={shown} onDone={(p) => {
            setCustom(false);
            if (!p) return;
            addPen(p, { de: 'Eigenen Stift angelegt', en: 'Added custom pen' });
            pick(p);
          }} />
        ) : (
          <Row onClick={() => setCustom(true)}>{t.custom}</Row>
        )}
      </div>
    </div>
  );
}

const Row = ({ icon, keys, disabled, onClick, children }: { icon?: IconName; keys?: string; disabled?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" className="ui-item pen-row" disabled={disabled} onClick={onClick}>
    <span className="ui-head">{icon && <Icon name={icon} size={14} />}</span>
    {children}
    {keys && <Kbd keys={keys} />}
  </button>
);

function Transfer({ pen, close, onReplace }: { pen: Pen; close: () => void; onReplace: () => void }) {
  const t = useTexts(penTexts);
  const selection = useEditor((s) => s.selection);
  const others = useEditor((s) => s.doc.layers.length > 1);
  const copied = useInk((s) => s.copied);
  const first = selection[0];
  const then = (run: () => void) => (): void => {
    run();
    close();
  };
  return (
    <div className="pen-section">
      <h3 className="ui-group-title">{t.transfer}</h3>
      <Row icon="kopie" keys="Alt+Mod+C" disabled={!first} onClick={then(() => copyInk(first!))}>{t.copy}</Row>
      <Row icon="einfuegen" keys="Alt+Mod+V" disabled={!copied || !first} onClick={then(() => pasteInk(selection, historyLabel(selection, 'mit kopiertem Stift', 'Pasted pen to')))}>{t.paste}</Row>
      <Row icon="pipette" keys="I" disabled={!first || !others} onClick={then(() => setStudio({ pipette: true }))}>{t.pickUp}</Row>
      <Row icon="pfeilR" disabled={selection.length < 2} onClick={then(() => pickInk(first!, selection, { de: 'Stift auf markierte Ebenen', en: 'Pen to selected layers' }))}>{t.toSelected}</Row>
      <Row icon="alleKopie" disabled={!first || !others} onClick={then(() => pickInk(first!, null, { de: 'Stift auf alle Ebenen', en: 'Pen to all layers' }))}>{t.toAll}</Row>
      <Row icon="ersetzen" disabled={!pen} onClick={onReplace}>{t.replace}</Row>
    </div>
  );
}

function Custom({ from, onDone }: { from: Pen; onDone: (pen: Pen | null) => void }) {
  const t = useTexts(penTexts);
  const [name, setName] = useState('');
  const [width, setWidth] = useState(from.width);
  const [color, setColor] = useState(from.color);
  return (
    <form
      className="grid gap-2 px-2 py-1"
      onSubmit={(e) => {
        e.preventDefault();
        onDone({ name: name.trim() || t.customName, width, color, ...(from.speed !== undefined && { speed: from.speed }) });
      }}
    >
      <Field label={t.name} autoFocus maxLength={60} value={name} placeholder={t.customName} onChange={(e) => setName(e.target.value)} />
      <div className="grid grid-cols-2 gap-1.5">
        <NumberField label={t.width} value={width} min={0.05} max={20} step={0.05} digits={2} unit="mm" onChange={setWidth} />
        <label className="ui-field" data-size="sm">
          <span className="ui-name">{t.color}</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
      </div>
      <div className="flex justify-end gap-1.5">
        <Button variant="ghost" onClick={() => onDone(null)}>{t.cancel}</Button>
        <Button type="submit">{t.add}</Button>
      </div>
    </form>
  );
}

const BOX_H = 12;
/** Name und Breite, geschrieben mit genau diesem Stift; ein Millimeter ist hier rund vier Pixel. */
function Sample({ pen }: { pen: Pen }) {
  const label = useLabel();
  const f = useFormat();
  const text = `${pen.name ?? label(inkLabel(pen.color))}, ${penWidth(pen, f).replace(/\s/g, ' ')}`;
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  useEffect(() => {
    let live = true;
    void loadFont('EMSFelix').then((face) => {
      if (!live || !face) return;
      const size = 5;
      const line = layoutText(newTextLayer(text, face, { size, seed: 3 }), face);
      const x = (68 - (line.lines[0]?.width ?? 0)) / 2;
      setStrokes(line.strokes.map((s) => s.map(([a, b]) => [a + x, b + 3])));
    }, report);
    return () => void (live = false);
  }, [text]);
  return <Ink className="pen-sample" box={SAMPLE} pad={0} groups={[{ strokes, color: pen.color, width: pen.width }]} />;
}
const SAMPLE: Box = { minX: 0, minY: 0, maxX: 68, maxY: BOX_H };
