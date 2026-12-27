import './text.css';
import './occasion.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDrawings } from '../../app/drawings.ts';
import { DEFAULT_PEN } from '../../app/layers.ts';
import { report } from '../../app/notify.ts';
import { UndoRedo } from '../../app/parts.tsx';
import { firstFont } from '../../app/page-text.ts';
import { penName } from '../../app/pens.ts';
import { go, useRoute } from '../../app/route.ts';
import { inkBox } from '../../app/scene.ts';
import { SimpleFrame } from '../../app/simple-frame.tsx';
import { useSummary } from '../../app/summary.ts';
import { sheet } from '../../app/ui-state.ts';
import type { Occasion, OccasionField } from '../../engine/occasions.ts';
import { PAPERS } from '../../engine/papers.ts';
import { charIndex } from '../../engine/text/marks.ts';
import type { Pen, Point } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { edit, useEditor } from '../../store/editor.ts';
import { useSettings } from '../../store/settings.ts';
import { Button } from '../../ui/button.tsx';
import { type Box, type CanvasTool, type Overlay, useZoom } from '../../ui/canvas/index.ts';
import { OptionList, Segmented } from '../../ui/choice.tsx';
import { TextArea } from '../../ui/field.tsx';
import { Icon } from '../../ui/icon.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { Select } from '../../ui/menu.tsx';
import { PlateButton } from '../../app/plate-button.tsx';
import { Zoomer } from '../../ui/parts.tsx';
import { Notice } from '../../ui/status.tsx';
import { Caret } from './caret.tsx';
import { useFonts } from './fonts.tsx';
import { closingTop, currentOccasion, fieldLayer, fieldLayers, firstLabel, flip, formats, isInner, type Kind, kindOf, KINDS, type Look, marksOf, otherSide, readLabels, setField, setLabels, settle, switchTo } from './occasion-model.ts';
import { PenPopover } from './pens.tsx';
import { needFace, readyFace, useFace, useLayout, withFont } from './text-model.ts';
import { texts } from './texts.ts';

const fieldId = (id: string): string => `feld-${id}`;
const LABELS = 'etiketten';
const within = (b: Box, [x, y]: Point): boolean => x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
/** Wie man es ausfüllt: der Empfänger vor dem Datum. */
const inOrder = (o: Occasion): OccasionField[] => o.fields.toSorted((a, b) => Number(a.id === 'date' && b.id === 'to') - Number(a.id === 'to' && b.id === 'date'));
const frameOf = (f: OccasionField): Box => ({ minX: f.x, minY: f.y, maxX: f.x + f.w, maxY: f.y + f.h });

/** Brief, Umschlag, Karte, Etiketten: Felder ausfüllen, die Plätze stimmen schon. */
export default function Occasions() {
  const t = useTexts(texts);
  const label = useLabel();
  const doc = useEditor((s) => s.doc);
  const wanted = useRoute((s) => s.params.art);
  const o = currentOccasion(doc, wanted);
  const known = fieldLayers(doc);
  const [chosen, setChosen] = useState<{ font: string; pen: Pen }>(() => ({ font: known[0]?.fontId ?? firstFont(), pen: known[0]?.pen ?? DEFAULT_PEN }));
  const face = useFace(chosen.font);
  const look = useMemo((): Look | null => (face ? { face, pen: chosen.pen } : null), [face, chosen.pen]);
  const [active, setActive] = useState<string | null>(null);
  const [caret, setCaret] = useState<number | null>(null);
  // Erstes Etikett, das gilt; ohne Wahl das erste beschriftete.
  const [picked, setPicked] = useState<number | null>(null);
  const start = picked ?? firstLabel(doc);
  const drawn = useDrawings((s) => s.byLayer);

  // Direkt aufgerufen oder mit fremdem Blatt: Es beginnt mit dem Brief.
  const lost = !o;
  useEffect(() => {
    if (lost && look) switchTo(formats('letter')[0]!, look);
  }, [lost, look]);

  const layer = o && active && active !== LABELS ? fieldLayer(doc, o, active) : undefined;
  const layerFace = useFace(layer?.fontId);
  const layout = useLayout(layer, layerFace);

  const boxes = useMemo(() => {
    const written = new Map<string, Box>();
    for (const f of o?.fields ?? []) {
      const l = o && fieldLayer(doc, o, f.id);
      const b = l && inkBox(l, drawn.get(l.id));
      if (b) written.set(f.id, { minX: b.minX - 2.5, minY: b.minY - 2.5, maxX: b.maxX + 2.5, maxY: b.maxY + 2.5 });
    }
    const all = new Map((o?.fields ?? []).map((f): [string, Box] => [f.id, written.get(f.id) ?? frameOf(face && o && f.id === 'closing' ? { ...f, y: closingTop(doc, o, face) } : f)]));
    if (written.size) all.set(LABELS, [...written.values()].reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) })));
    return all;
  }, [o, doc, drawn, face]);

  const labels = o && kindOf(o) === 'labels';
  const overlay = useMemo(() => (o ? [paint(o, boxes, active, labels ? null : new Set(o.fields.filter((f) => !fieldLayer(doc, o, f.id)).map((f) => f.id)))] : []), [o, boxes, active, labels, doc]);

  const hit = (point: Point): void => {
    if (!o) return;
    const f = o.fields.find((x) => within(boxes.get(x.id)!, point)) ?? o.fields.find((x) => within(frameOf(x), point));
    if (!f) return;
    if (!labels) {
      document.getElementById(fieldId(f.id))?.focus();
      return;
    }
    const n = Number(f.id.replace('label-', ''));
    const field = document.getElementById(fieldId(LABELS)) as HTMLTextAreaElement;
    const now = readLabels(doc, start);
    const line = n - now.start;
    field.focus();
    if (now.lines[line]) {
      const from = field.value.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0);
      field.setSelectionRange(from, from + now.lines[line].length);
    } else if (look) {
      setPicked(n);
      setLabels(o, now.lines, n, look);
    }
  };
  const latest = useRef(hit);
  useEffect(() => void (latest.current = hit));
  const [tool] = useState((): CanvasTool => ({
    id: 'anlass',
    cursor: 'text',
    down: (e) => e.pointer !== 'touch',
    up: (e) => latest.current(e.point),
    tap: (e) => latest.current(e.point),
  }));

  if (!o) return <SimpleFrame back="start" stage={{ tool: null }} />;
  const kind = kindOf(o);
  const tight = o.fields.filter((f) => {
    const l = fieldLayer(doc, o, f.id);
    const frame = l && drawn.get(l.id)?.drawing?.frame;
    return frame && (frame.overflow || frame.cut > 0);
  });
  const missing = [...new Set(known.filter((l) => l.visible).flatMap((l) => drawn.get(l.id)?.drawing?.missing ?? []))];
  const hint = { letter: t.letterHint, envelope: t.envelopeHint, postcard: t.postcardHint, card: isInner(o) ? t.innerHint : t.outerHint, labels: t.labelsHint }[kind];
  return (
    <SimpleFrame
      back="start"
      middle={<span className="font-semibold">{t[kind]}</span>}
      end={<><PlateButton /><UndoRedo /></>}
      stage={{ tool, overlays: overlay, over: layer && layout && caret !== null && <Caret layer={layer} layout={layout} index={caret} /> }}
      below={
        <Below
          o={o}
          font={chosen.font}
          pen={chosen.pen}
          onPaper={(next) => look && switchTo(next, look)}
          onFont={(font) => {
            setChosen((c) => ({ ...c, font }));
            void needFace(font).then((to) => edit({ de: 'Schrift gewechselt', en: 'Changed style' }, (d) => settle(d, { ...d, layers: d.layers.map((l) => (known.some((k) => k.id === l.id) && l.type === 'text' ? withFont(l, readyFace(l.fontId) ?? null, to) : l)) }, o, to))).catch(report);
          }}
          onPen={(pen) => {
            setChosen((c) => ({ ...c, pen }));
            edit({ de: 'Stift gewechselt', en: 'Changed pen' }, (d) => ({ ...d, layers: d.layers.map((l) => (known.some((k) => k.id === l.id) ? { ...l, pen } : l)) }), 'stift');
          }}
        />
      }
      lead={
        <div>
          <span className="text-head">{t.what}</span>
          <OptionList className="kind-list" label={t.what} value={kind} onChange={(k) => look && k !== kind && switchTo(formats(k)[0]!, look)} options={KINDS.map((k) => ({ value: k, label: t[k] }))}>
            {(k) => (
              <>
                <KindArt kind={k.value} />
                <span>{k.label}</span>
              </>
            )}
          </OptionList>
          {kind === 'card' && (
            <div className="mt-4">
              <Segmented label={t.side} full value={isInner(o) ? 'in' : 'out'} onChange={() => flip(o)} options={[{ value: 'out', label: t.outer }, { value: 'in', label: t.inner }]} />
            </div>
          )}
        </div>
      }
      side={
        <>
          {tight[0] && <Notice tone="warning" title={t.tight1(kind === 'labels' ? fieldLayer(doc, o, tight[0].id)!.text : label(tight[0].label))} />}
          {missing.length > 0 && (
            <Notice tone="warning" title={t.missing}>
              {t.missingHint(missing.slice(0, 12).join(' '))}
            </Notice>
          )}
          {kind === 'labels' ? (
            <LabelField key={doc.id} o={o} start={start} look={look} onStart={setPicked} onActive={setActive} />
          ) : (
            inOrder(o).map((f) => <Field key={f.id} o={o} f={f} text={fieldLayer(doc, o, f.id)?.text ?? ''} look={look} onActive={setActive} onCaret={setCaret} />)
          )}
          <p className="ui-quiet text-small">
            {hint} {t.guidesHint}
          </p>
        </>
      }
      foot={<Foot turned={doc.paper.rotation % 180 !== 0} />}
    />
  );
}

function Field({ o, f, text, look, onActive, onCaret }: { o: Occasion; f: OccasionField; text: string; look: Look | null; onActive: (id: string | null) => void; onCaret: (at: number | null) => void }) {
  const label = useLabel();
  const sample = label(f.sample);
  const note = (el: HTMLTextAreaElement): void => onCaret(el.selectionStart === el.selectionEnd ? charIndex(el.value, el.selectionStart) : null);
  return (
    <div>
      <label className="text-head" htmlFor={fieldId(f.id)}>
        {label(f.label)}
      </label>
      <TextArea
        data-doc
        id={fieldId(f.id)}
        className="field-area"
        rows={f.flow && f.id !== 'front' ? 6 : Math.max(sample.split('\n').length, text.split('\n').length)}
        value={text}
        placeholder={sample}
        readOnly={!look}
        onChange={(e) => look && setField(o, f, e.target.value, look)}
        onFocus={(e) => {
          onActive(f.id);
          note(e.currentTarget);
        }}
        onSelect={(e) => note(e.currentTarget)}
        onBlur={() => {
          onActive(null);
          onCaret(null);
        }}
      />
    </div>
  );
}

function LabelField({ o, start, look, onStart, onActive }: { o: Occasion; start: number; look: Look | null; onStart: (n: number) => void; onActive: (id: string | null) => void }) {
  const t = useTexts(texts);
  const doc = useEditor((s) => s.doc);
  const now = readLabels(doc, start);
  const text = now.lines.join('\n');
  // Leere Zeilen am Ende stehen nicht auf dem Blatt, beim Tippen braucht man sie trotzdem.
  const [draft, setDraft] = useState('');
  const room = o.fields.length - now.start + 1;
  const kept = draft.split('\n').slice(0, room).map((l) => l.trim()).join('\n').trimEnd();
  const value = kept === text.trimEnd() ? draft : text;
  return (
    <div>
      <label className="text-head" htmlFor={fieldId(LABELS)}>
        {t.perLabel}
      </label>
      <TextArea
        data-doc
        id={fieldId(LABELS)}
        rows={9}
        value={value}
        placeholder={t.labelSample}
        readOnly={!look}
        onChange={(e) => {
          setDraft(e.target.value);
          onStart(now.start);
          if (look) setLabels(o, e.target.value.split('\n'), now.start, look);
        }}
        onFocus={() => onActive(LABELS)}
        onBlur={() => onActive(null)}
      />
      {value.trimEnd().split('\n').length > room && <p className="ui-quiet text-small mt-2" role="status">{t.labelsLeft(room)}</p>}
    </div>
  );
}

function Below({ o, font, pen, onPaper, onFont, onPen }: { o: Occasion; font: string; pen: Pen; onPaper: (o: Occasion) => void; onFont: (id: string) => void; onPen: (pen: Pen) => void }) {
  const t = useTexts(texts);
  const label = useLabel();
  const f = useFormat();
  const zoom = useZoom(sheet);
  const fonts = useFonts(font);
  const kind = kindOf(o);
  // Die Reihenfolge hängt an der Sprache.
  useSettings((s) => s.lang);
  const outer = isInner(o) ? otherSide(o) : o;
  const name = (x: Occasion): string => {
    const paper = label(PAPERS.find((p) => p.id === x.paper)!.label);
    return kind === 'labels' ? label(x.label).replace(/^\S+ /, '') : kind === 'card' ? t.folded(paper) : paper.replace(/^(Umschlag|Postkarte|Envelope|Postcard) /, '');
  };
  const ink = `${label(penName(pen))} ${f.number(pen.width, 1)}`;
  return (
    <>
      <Select label={t.paper} lead={<Icon name="blatt" size={18} />} value={outer.id} onChange={(id) => onPaper(formats(kind).find((x) => x.id === id)!)} options={formats(kind).map((x) => ({ value: x.id, label: name(x) }))} />
      <Select label={t.font} value={font} onChange={onFont} options={fonts.map((x) => ({ value: x.value, label: x.label }))} />
      <PenPopover pen={pen} onChange={onPen}>
        <button type="button" className="ui-field" data-size="lg" aria-label={t.penButton(ink)}>
          <InkChip color={pen.color} />
          <span className="ui-truncate">{ink}</span>
          <Icon name="runter" size={16} className="ui-chevron" />
        </button>
      </PenPopover>
      <Zoomer zoom={zoom} onIn={() => sheet.zoomStep(true)} onOut={() => sheet.zoomStep(false)} onFit={() => sheet.fit()} />
    </>
  );
}

function Foot({ turned }: { turned: boolean }) {
  const t = useTexts(texts);
  const f = useFormat();
  const s = useSummary();
  return (
    <>
      <div className="text-foot text-small ui-quiet ui-num" role="status">
        {s && s.strokes > 0 && (
          <>
            <span>{s.violations.length ? t.outside : turned ? t.sideways : s.pens.length > 1 ? t.penChanges(s.pens.length) : t.oneInk}</span>
            <span>{f.aboutDuration(s.seconds)}</span>
          </>
        )}
      </div>
      <Button variant="primary" size="lg" full disabled={!s?.strokes} onClick={() => go('export')}>
        {t.export}
      </Button>
    </>
  );
}

/** Kleines Blatt mit angedeuteten Zeilen an den Stellen der Felder. */
function KindArt({ kind }: { kind: Kind }) {
  const [o] = useState(() => formats(kind)[0]!);
  const { w, h } = PAPERS.find((p) => p.id === o.paper)!;
  const k = Math.min(40 / h, 48 / w);
  const marks = marksOf(o, { w, h });
  const rows = o.fields.slice(0, kind === 'labels' ? 9 : undefined).flatMap((f) => {
    const n = kind === 'labels' ? 1 : Math.max(1, Math.min(6, Math.floor(f.h / 13)));
    const gap = f.h / (n + 0.5);
    return Array.from({ length: n }, (_, i) => `M${f.x} ${f.y + gap * (i + 0.7)}h${f.w * (i === n - 1 ? 0.55 : 0.85)}`);
  });
  return (
    <svg width={Math.round(w * k)} height={Math.round(h * k)} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path fill="none" stroke="#7d8b93" strokeWidth={0.7 / k} strokeDasharray={`${2 / k}`} d={marks.lines.map((s) => `M${s.map((p) => p.join(' ')).join('L')}`).join('') + (kind === 'labels' ? [] : marks.boxes).map((b) => `M${b.minX} ${b.minY}H${b.maxX}V${b.maxY}H${b.minX}Z`).join('')} />
      <path fill="none" stroke="var(--color-tinte-blau)" strokeWidth={1.3 / k} strokeLinecap="round" d={rows.join('')} />
    </svg>
  );
}

/** Falz, Fenster, Marke und die Plätze der Felder. Leere Felder sind gestrichelt, das aktive ist grün. */
function paint(o: Occasion, boxes: ReadonlyMap<string, Box>, active: string | null, empty: ReadonlySet<string> | null): Overlay {
  return ({ ctx, px, color, view }) => {
    const { paper } = view.props!;
    const marks = marksOf(o, paper);
    const rect = (b: Box): void => {
      const [a, z] = [px([b.minX, b.minY]), px([b.maxX, b.maxY])];
      ctx.beginPath();
      ctx.roundRect(a[0], a[1], z[0] - a[0], z[1] - a[1], 2);
    };
    ctx.save();
    ctx.strokeStyle = '#7d8b93';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    if (marks.window) {
      rect(marks.window);
      ctx.fillStyle = color('akzent');
      ctx.globalAlpha = 0.07;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
    }
    for (const b of marks.boxes) {
      rect(b);
      ctx.stroke();
    }
    ctx.beginPath();
    for (const [from, to] of marks.lines) {
      ctx.moveTo(...px(from!));
      ctx.lineTo(...px(to!));
    }
    ctx.stroke();
    ctx.setLineDash([2, 3]);
    ctx.globalAlpha = 0.7;
    for (const f of o.fields)
      if (empty?.has(f.id) && f.id !== active) {
        rect(boxes.get(f.id)!);
        ctx.stroke();
      }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    const on = active && boxes.get(active);
    if (on) {
      ctx.strokeStyle = color('akzent');
      ctx.lineWidth = 1.5;
      rect(on);
      ctx.stroke();
    }
    ctx.restore();
  };
}
