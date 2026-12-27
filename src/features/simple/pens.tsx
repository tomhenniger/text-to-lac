import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { INKS, penName, penSort } from '../../app/pens.ts';
import type { FontFace } from '../../engine/font/face.ts';
import { PEN_PRESETS, penFrom, penId, presetFor } from '../../engine/pens.ts';
import { newTextLayer } from '../../engine/text/defaults.ts';
import { layoutText } from '../../engine/text/layout.ts';
import { markPen, textChars } from '../../engine/text/marks.ts';
import type { Pen, PenCycle, TextPens } from '../../engine/types.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { Button } from '../../ui/button.tsx';
import { OptionList, Segmented } from '../../ui/choice.tsx';
import { Icon } from '../../ui/icon.tsx';
import { Ink, StrokeChip } from '../../ui/ink.tsx';
import { Popover } from '../../ui/overlay.tsx';
import { Select } from '../../ui/menu.tsx';
import { ReorderList } from '../../ui/reorder.tsx';
import { changeLayer, type Text } from './text-model.ts';
import { texts } from './texts.ts';

/** Farbe und Sorte eines Stifts. Alles gilt sofort. */
export function PenPicker({ pen, onChange, onRemove }: { pen: Pen; onChange: (pen: Pen) => void; onRemove?: () => void }) {
  const t = useTexts(texts);
  const label = useLabel();
  const custom = !INKS.some((i) => i.hex === pen.color.toLowerCase());
  return (
    <div className="pen-picker">
      <div>
        <span className="font-medium">{t.ink}</span>
        <div className="pen-inks" role="group" aria-label={t.ink}>
          {INKS.map((i) => (
            <button key={i.hex} type="button" aria-pressed={i.hex === pen.color.toLowerCase()} aria-label={label(i.label)} title={label(i.label)} style={{ '--ink': i.hex } as React.CSSProperties} onClick={() => onChange({ ...pen, color: i.hex, name: undefined })}>
              <span />
            </button>
          ))}
          <label data-on={custom || undefined} title={t.ownInk} style={{ '--ink': custom ? pen.color : 'transparent' } as React.CSSProperties}>
            <input type="color" aria-label={t.ownInk} value={pen.color} onChange={(e) => onChange({ ...pen, color: e.target.value, name: undefined })} />
            <span>{!custom && <Icon name="plus" size={14} />}</span>
          </label>
        </div>
      </div>
      <div>
        <span className="font-medium">{t.tip}</span>
        <Select label={t.tip} size="md" value={presetFor(pen).id} onChange={(id) => onChange({ ...penFrom(PEN_PRESETS.find((p) => p.id === id)!, pen.color), ...(pen.speed && { speed: pen.speed }) })} options={PEN_PRESETS.map((p) => ({ value: p.id, label: label(p.label) }))} />
        <p className="ui-quiet text-small">{t.tipHint}</p>
      </div>
      {onRemove && (
        <Button variant="ghost" icon="papierkorb" onClick={onRemove}>
          {t.removePen}
        </Button>
      )}
    </div>
  );
}
export const PenPopover = ({ children, ...p }: Parameters<typeof PenPicker>[0] & { children: ReactElement }) => {
  const t = useTexts(texts);
  return (
    <Popover label={t.tip} trigger={children} width={296}>
      <PenPicker {...p} />
    </Popover>
  );
};

function PenRow({ pen, onChange, onRemove }: { pen: Pen; onChange: (pen: Pen) => void; onRemove?: () => void }) {
  const label = useLabel();
  return (
    <PenPopover pen={pen} onChange={onChange} {...(onRemove && { onRemove })}>
      <button type="button" className="pen-row">
        <StrokeChip color={pen.color} width={pen.width} />
        <span className="ui-truncate">{label(penName(pen))}</span>
        <span className="ui-quiet text-small ui-num">{label(penSort(pen))}</span>
        <Icon name="runter" size={14} />
      </button>
    </PenPopover>
  );
}

type Split = 'one' | PenCycle['by'] | 'marks';
export const splitOf = (l: Text): Split => l.pens?.auto?.by ?? (l.pens?.marks.length ? 'marks' : 'one');
/** Nächste Tinte, die noch nicht dabei ist. */
const another = (pens: readonly Pen[]): Pen => {
  const last = pens[pens.length - 1]!;
  const order = ['#23408f', '#a63a26', '#2c6a4a', '#24272b', '#1a6d7f', '#93600f', '#b03d66'];
  return { ...last, name: undefined, color: order.find((c) => !pens.some((p) => p.color.toLowerCase() === c)) ?? order[0]! };
};
const uniq = (pens: readonly Pen[]): Pen[] => [...new Map(pens.map((p) => [penId(p), p])).values()];
/** Stifte, die nur an markierten Stellen gelten. */
const markPens = (l: Text): Pen[] => uniq(l.pens?.marks.map((m) => m.pen) ?? []);

export interface Marking {
  /** Stift für das nächste angetippte Wort; null, solange nicht markiert wird. */
  pen: Pen | null;
}
/** Setzt den Stift auf ein Wort oder nimmt ihn wieder weg. */
export const markWord = (l: Text, from: number, to: number, pen: Pen): void => {
  const mark = l.pens?.marks.find((m) => m.from <= from && m.to >= to);
  const off = mark && penId(mark.pen) === penId(pen);
  changeLayer(l, 'Wort markiert', 'Marked a word', (x) => markPen(x, from, to, off ? null : pen));
};

export function PensPage({ layer, face, onMarking }: { layer: Text; face: FontFace | null; onMarking: (pen: Pen | null) => void }) {
  const t = useTexts(texts);
  const now = splitOf(layer);
  const [wanted, setWanted] = useState<Split | null>(null);
  const split = now === 'one' && wanted === 'marks' ? 'marks' : now;
  const [extra, setExtra] = useState<Pen[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const forMarks = uniq([...markPens(layer), ...extra]);
  const marker = split === 'marks' ? (forMarks.find((p) => penId(p) === active) ?? forMarks[0] ?? another([layer.pen])) : null;
  const key = marker && penId(marker);
  useEffect(() => {
    onMarking(marker);
    return () => onMarking(null);
    // Der Stift wird bei jedem Zeichnen neu gebaut; es zählt, welcher es ist.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const setPens = (pens: TextPens | undefined, merge = ''): void => changeLayer(layer, 'Stifte im Text geändert', 'Changed pens in the text', (l) => ({ ...l, pens }), merge);
  const choose = (next: Split): void => {
    setWanted(next);
    if (next === now) return;
    if (next === 'one') setPens(undefined);
    else if (next === 'marks') setPens(layer.pens?.marks.length ? { marks: layer.pens.marks, auto: null } : undefined);
    else setPens({ marks: [], auto: { by: next, order: layer.pens?.auto?.order ?? 'cycle', pens: layer.pens?.auto?.pens ?? [layer.pen, another([layer.pen])] } });
  };
  const basePen = (pen: Pen): void => changeLayer(layer, 'Stift gewechselt', 'Changed pen', (l) => ({ ...l, pen }), 'stift');

  const auto = layer.pens?.auto;
  const seen = new Map<string, number>();
  const rows = (auto?.pens ?? []).map((pen, at) => {
    const id = penId(pen);
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    return { id: `${id}#${n}`, pen, at };
  });
  const setAuto = (pens: Pen[], merge = ''): void => setPens({ marks: layer.pens?.marks ?? [], auto: { ...auto!, pens } }, merge);

  const list = split === 'one' ? (
    <div className="pen-list">
      <PenRow pen={layer.pen} onChange={basePen} />
    </div>
  ) : split === 'marks' ? (
    <div className="pen-list" role="radiogroup" aria-label={t.markWords}>
      <div className="pen-line">
        <span />
        <PenRow pen={layer.pen} onChange={basePen} />
      </div>
      {(forMarks.length ? forMarks : [marker!]).map((p, i) => (
        <MarkPen
          key={i}
          pen={p}
          on={penId(p) === key}
          onPick={() => setActive(penId(p))}
          onChange={(next) => {
            const id = penId(p);
            setExtra((x) => (markPens(layer).some((m) => penId(m) === id) ? x : [...x.filter((e) => penId(e) !== id), next]));
            setActive(penId(next));
            if (layer.pens?.marks.length) setPens({ ...layer.pens, marks: layer.pens.marks.map((m) => (penId(m.pen) === id ? { ...m, pen: next } : m)) }, 'stifte');
          }}
          {...(forMarks.length > 1 && {
            onRemove: () => {
              setExtra((x) => x.filter((e) => penId(e) !== penId(p)));
              if (layer.pens?.marks.length) {
                const marks = layer.pens.marks.filter((m) => penId(m.pen) !== penId(p));
                setPens(marks.length ? { ...layer.pens, marks } : undefined);
              }
            },
          })}
        />
      ))}
    </div>
  ) : (
    <ReorderList
      className="pen-list"
      label={t.pens}
      tall
      items={rows}
      onReorder={(ids) => setAuto(ids.map((id) => rows.find((r) => r.id === id)!.pen))}
      render={(r) => (
        <>
          <Icon name="griff" size={16} />
          <PenRow pen={r.pen} onChange={(pen) => setAuto(auto!.pens.with(r.at, pen), 'stifte')} {...(rows.length > 1 && { onRemove: () => setAuto(auto!.pens.toSpliced(r.at, 1)) })} />
        </>
      )}
    />
  );

  return (
    <>
      <div>
        <span className="text-head">{t.split}</span>
        <OptionList
          className="split-list"
          label={t.split}
          value={split}
          onChange={choose}
          options={([['one', t.onePen], ['line', t.perLine], ['word', t.perWord], ['letter', t.perLetter], ['marks', t.marked]] as const).map(([value, label]) => ({ value, label }))}
        >
          {(o) => (
            <>
              <span>{o.label}</span>
              <SplitSample split={o.value} text={t.sampleText} face={face} pens={uniq([layer.pen, ...(auto?.pens ?? forMarks), ...(auto || forMarks.length ? [] : [another([layer.pen])])])} />
            </>
          )}
        </OptionList>
      </div>
      <div className="pens-more">
        {split === 'marks' && marker && <Words layer={layer} pen={marker} />}
        {auto && <Segmented label={t.order} full value={auto.order} onChange={(order) => setPens({ marks: layer.pens!.marks, auto: { ...auto, order } })} options={[{ value: 'cycle', label: t.inTurn }, { value: 'random', label: t.random }]} />}
        {list}
        {split !== 'one' && (
          <Button
            variant="ghost"
            icon="plus"
            onClick={() => {
              if (auto) setAuto([...auto.pens, another(auto.pens)]);
              else {
                const pen = another([layer.pen, ...(forMarks.length ? forMarks : [marker!])]);
                setExtra([...(forMarks.length ? extra : [marker!]), pen]);
                setActive(penId(pen));
              }
            }}
          >
            {t.addPen}
          </Button>
        )}
      </div>
    </>
  );
}

function MarkPen({ pen, on, onPick, ...row }: { pen: Pen; on: boolean; onPick: () => void; onChange: (pen: Pen) => void; onRemove?: () => void }) {
  const t = useTexts(texts);
  const label = useLabel();
  return (
    <div className="pen-line">
      <button type="button" className="pen-dot" role="radio" aria-checked={on} aria-label={t.markWith(label(penName(pen)))} onClick={onPick}>
        <span className="ui-dot" />
      </button>
      <PenRow pen={pen} {...row} />
    </div>
  );
}

function SplitSample({ split, text, face, pens }: { split: Split; text: string; face: FontFace | null; pens: readonly Pen[] }) {
  const groups = useMemo(() => {
    if (!face) return null;
    const auto: PenCycle | null = split === 'one' || split === 'marks' ? null : { by: split, order: 'cycle', pens: [...pens] };
    const chars = textChars(text);
    const from = chars.indexOf(' ') + 1;
    const marks = split === 'marks' ? [{ from, to: chars.indexOf('\n'), pen: pens[1] ?? pens[0]! }] : [];
    const l = layoutText({ ...newTextLayer(text, face, { size: 5, lineHeight: 1.8, seed: 5 }), pens: { marks, auto } }, face);
    return l.groups.map((g) => ({ strokes: g.strokes, color: g.pen?.color ?? pens[0]!.color, width: 0.75 }));
  }, [split, text, face, pens]);
  return <span className="split-sample">{groups && <Ink groups={groups} />}</span>;
}

/** Wörter und Leerraum mit ihren Stellen im Text. */
function split(text: string): { s: string; from: number; to: number; word: number }[] {
  let [at, n] = [0, 0];
  return (textChars(text).join('').match(/\s+|\S+/gu) ?? []).map((s) => {
    const from = at;
    at += [...s].length;
    return { s, from, to: at, word: /\S/u.test(s) ? n++ : -1 };
  });
}

/** Text zum Antippen: ein Wort je Tipp, wer darüberzieht, nimmt mehrere. */
function Words({ layer, pen }: { layer: Text; pen: Pen }) {
  const t = useTexts(texts);
  const [focus, setFocus] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const parts = useMemo(() => split(layer.text), [layer.text]);
  const count = parts.filter((p) => p.word >= 0).length;
  if (!count) return <p className="ui-quiet">{t.nothingToMark}</p>;
  const tab = Math.min(focus, count - 1);
  return (
    <div>
      <span className="text-head">{t.markWords}</span>
      <div
        ref={root}
        className="mark-words"
        role="group"
        aria-label={t.markWords}
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const next = Math.min(count - 1, Math.max(0, tab + step));
          setFocus(next);
          root.current!.querySelectorAll('button')[next]!.focus();
        }}
      >
        {parts.map((p) => {
          if (p.word < 0) return p.s;
          const mark = layer.pens?.marks.find((m) => m.from < p.to && m.to > p.from);
          return (
            <button key={p.from} type="button" tabIndex={p.word === tab ? 0 : -1} aria-pressed={!!mark} style={mark && ({ '--ink': mark.pen.color } as React.CSSProperties)} onFocus={() => setFocus(p.word)} onClick={() => markWord(layer, p.from, p.to, pen)}>
              {p.s}
            </button>
          );
        })}
      </div>
      <p className="ui-quiet text-small mt-2">{t.markHint}</p>
    </div>
  );
}
