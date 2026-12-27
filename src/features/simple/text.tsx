import './text.css';
import { type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { DocName } from '../../app/doc-name.tsx';
import { useDrawings } from '../../app/drawings.ts';
import { report } from '../../app/notify.ts';
import { addPageText, firstFont } from '../../app/page-text.ts';
import { UndoRedo } from '../../app/parts.tsx';
import { penName } from '../../app/pens.ts';
import { plateWaits } from '../../app/plate.ts';
import { PlateButton } from '../../app/plate-button.tsx';
import { GENERATORS_VIEW, go, TRACE, useRoute } from '../../app/route.ts';
import { SimpleFrame } from '../../app/simple-frame.tsx';
import { useSummary } from '../../app/summary.ts';
import { sheet } from '../../app/ui-state.ts';
import { transformer } from '../../engine/geometry.ts';
import { PAPERS } from '../../engine/papers.ts';
import { frameText, pointText } from '../../engine/place.ts';
import { layoutLayer } from '../../engine/plot/document.ts';
import { changeText, charIndex, wordAt } from '../../engine/text/marks.ts';
import type { TextLayout } from '../../engine/text/layout.ts';
import type { FontFace } from '../../engine/font/face.ts';
import type { Pen, Point } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { select, useEditor } from '../../store/editor.ts';
import { printerOffset } from '../../store/printers.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { type Box, createSelectTool, type Overlay, useZoom } from '../../ui/canvas/index.ts';
import { TextArea } from '../../ui/field.tsx';
import { Icon } from '../../ui/icon.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { useMedia } from '../../ui/media.ts';
import { Select } from '../../ui/menu.tsx';
import { Zoomer } from '../../ui/parts.tsx';
import { Slider } from '../../ui/slider.tsx';
import { Empty, Notice } from '../../ui/status.tsx';
import { Caret } from './caret.tsx';
import { FontList } from './fonts.tsx';
import { markWord, PensPage } from './pens.tsx';
import { PiecePanel } from './piece.tsx';
import { FloatingBar, PlacePage, setFont, setSize } from './place.tsx';
import { changeLayer, changePaper, indexAt, isPiece, isText, liveliness, needFace, onLines, type Piece, placeText, readyFace, renamed, type Text, useFace, useLayout, useText, utf16, vary } from './text-model.ts';
import { texts } from './texts.ts';

type Page = 'stifte' | 'platz' | '';
const PARAM = 'bereich';
/** Unterseiten sind keine eigenen Schritte im Verlauf des Browsers. */
const show = (page: Page): void => go('text', page ? { [PARAM]: page } : {}, true);

/** Worum es gerade geht, für das Werkzeug. Es gibt nur ein Blatt und darauf nur einen Text in Arbeit. */
let now: { page: Page; piece: boolean; layer: Text | undefined; layout: TextLayout | null; marker: Pen | null; field: HTMLTextAreaElement | null } = { page: '', piece: false, layer: undefined, layout: null, marker: null, field: null };

const focus = (index: number): void => {
  const el = now.field;
  if (!el?.isConnected) return;
  el.focus({ preventScroll: true });
  const at = utf16(el.value, index);
  el.setSelectionRange(at, at);
};
function write(box: Box | null, point: Point, face: FontFace): void {
  const { layer } = now;
  const { paper } = useEditor.getState().doc;
  const placed = box ? frameText('', face, paper, box, false) : pointText('', face, paper, point, printerOffset());
  if (layer?.text) placed.content.size = layer.size;
  // Noch im Klick: Nur dann öffnet ein Telefon die Tastatur.
  flushSync(() => {
    placeText(placed.content, placed.transform, layer && !layer.text && !layer.locked ? layer : undefined, layer?.pen);
    show('platz');
  });
  focus(0);
}
/** Klick auf freie Stelle schreibt dort los, Ziehen macht einen Rahmen, Klick in einen Text setzt die Schreibmarke. */
const tool = createSelectTool({
  isQuiet: () => now.page !== 'platz' && !now.piece,
  isBlank(id, point) {
    if (now.marker) return false;
    const l = useEditor.getState().doc.layers.find((x) => x.id === id);
    if (!l || !isText(l) || !l.frame) return false;
    if (!l.text) return true;
    // Ein Rahmen über das ganze Blatt soll beim Platzieren nicht alles verdecken: Frei ist, wo keine Schrift steht.
    const face = readyFace(l.fontId);
    return now.page === 'platz' && face !== undefined && !onLines(l, id === now.layer?.id && now.layout ? now.layout : layoutLayer(l, face, useEditor.getState().doc.paper), point);
  },
  onBlank(box, point) {
    if (now.marker) return;
    // Neben etwas Erzeugtes tippen heißt loslassen, nicht losschreiben.
    if (now.piece) {
      select([]);
      return;
    }
    const id = now.layer?.fontId ?? firstFont();
    const ready = readyFace(id);
    if (ready) write(box, point, ready);
    else void needFace(id).then((face) => write(box, point, face), report);
  },
  onClick(id, point) {
    const { layer, layout, marker } = now;
    if (!layer || layer.id !== id || !layout) {
      const hit = useEditor.getState().doc.layers.find((l) => l.id === id);
      flushSync(() => select([id]));
      if (hit && isText(hit)) focus(Infinity);
      return;
    }
    const { caret, char } = indexAt(layer, layout, point);
    if (!marker) focus(caret);
    else if (char >= 0) {
      const { from, to } = wordAt(layer.text, char);
      if (to > from) markWord(layer, from, to, marker);
    }
  },
});

/** Erzeugtes, um das es geht: das gewählte, ohne Text auf dem Blatt sonst das oberste. */
function usePiece(hasText: boolean): Piece | undefined {
  const layers = useEditor((s) => s.doc.layers);
  const selection = useEditor((s) => s.selection);
  const pieces = layers.filter(isPiece);
  return pieces.find((l) => selection.includes(l.id)) ?? (hasText ? undefined : pieces.at(-1));
}

/** Text schreiben: links das Blatt, auf das man überall tippen kann, rechts Text, Stifte oder Platz. */
export default function WriteText() {
  const t = useTexts(texts);
  const params = useRoute((s) => s.params);
  const text = useText();
  const piece = usePiece(text !== undefined);
  const layer = piece ? undefined : text;
  const page = layer ? ((params[PARAM] ?? '') as Page) : '';
  const face = useFace(layer?.fontId ?? firstFont());
  const layout = useLayout(layer, face);
  const phone = useMedia('(max-width: 640px)');
  const field = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [marker, setMarker] = useState<Pen | null>(null);

  useEffect(() => {
    now = { page, piece: piece !== undefined, layer, layout, marker, field: field.current };
  });

  const marks = useMemo(() => (page === 'stifte' && layer && layout ? markOverlay(layer, layout) : null), [page, layer, layout]);
  const over = layer && layout && caret !== null && <Caret layer={layer} layout={layout} index={caret} />;

  const words = layer && (
    <Words layer={layer} field={field} rows={phone ? 5 : page === 'platz' ? 5 : 7} onCaret={setCaret} />
  );
  return (
    <SimpleFrame
      back="start"
      middle={<DocName chevron />}
      end={<><PlateButton /><UndoRedo /></>}
      stage={{ tool, over, ...(marks && { overlays: marks }) }}
      {...(layer && page === 'platz' && !phone && { above: <FloatingBar layer={layer} layout={layout} /> })}
      below={<Below layer={layer} page={page} />}
      {...(layer && { lead: page === 'stifte' ? <Heading title={t.pens} /> : page === 'platz' ? <><Heading title={t.placeTitle} />{words}</> : words })}
      side={
        piece ? (
          <PiecePanel key={piece.id} layer={piece} />
        ) : !layer ? (
          <Blank />
        ) : page === 'stifte' ? (
          <PensPage key={layer.id} layer={layer} face={face} onMarking={setMarker} />
        ) : page === 'platz' ? (
          <PlacePage key={layer.id} layer={layer} layout={layout} />
        ) : (
          <Look layer={layer} face={face} layout={layout} />
        )
      }
      foot={<Foot page={page} />}
    />
  );
}

/** Noch kein Text. Auf einem fotografierten Papier steht jeder Weg offen. */
function Blank() {
  const t = useTexts(texts);
  const waits = useEditor((s) => plateWaits(s.doc));
  const write = (): void => void addPageText().catch(report);
  if (!waits)
    return (
      <Empty text={t.noText}>
        <Button onClick={write}>{t.addText}</Button>
      </Empty>
    );
  return (
    <div className="grid gap-2">
      <p className="mb-1">{t.blankText}</p>
      <Button size="lg" full icon="text" onClick={write}>{t.addText}</Button>
      <Button size="lg" full icon="bild" onClick={() => go(TRACE)}>{t.blankTrace}</Button>
      <Button size="lg" full icon="kacheln" onClick={() => go(GENERATORS_VIEW, { dazu: '1' })}>{t.blankMore}</Button>
    </div>
  );
}

function Heading({ title }: { title: string }) {
  const t = useTexts(texts);
  return (
    <div className="text-title">
      <IconButton icon="pfeilL" label={t.backToText} onClick={() => show('')} />
      <h1>{title}</h1>
    </div>
  );
}

function Below({ layer, page }: { layer: Text | undefined; page: Page }) {
  const t = useTexts(texts);
  const label = useLabel();
  const f = useFormat();
  const zoom = useZoom(sheet);
  const paper = useEditor((s) => s.doc.paper);
  const pens = layer ? new Set([...(layer.pens?.auto?.pens ?? [layer.pen, ...(layer.pens?.marks.map((m) => m.pen) ?? [])])].map((p) => `${p.color}${p.width}`)).size : 0;
  const name = layer && (pens > 1 ? t.penCount(pens) : `${label(penName(layer.pen))} ${f.number(layer.pen.width, 1)}`);
  return (
    <>
      <Select label={t.paper} lead={<Icon name="blatt" size={18} />} value={paper.preset} onChange={changePaper} options={PAPERS.map((p) => ({ value: p.id, label: label(p.label) }))} />
      {layer && name && (
        <button type="button" className="ui-field" data-size="lg" aria-pressed={page === 'stifte'} aria-label={t.penButton(name)} onClick={() => show(page === 'stifte' ? '' : 'stifte')}>
          <InkChip color={layer.pen.color} />
          <span className="ui-truncate">{name}</span>
          <Icon name="runter" size={16} className="ui-chevron" />
        </button>
      )}
      {layer && (
        <button type="button" className="ui-field text-place" data-size="lg" aria-pressed={page === 'platz'} aria-label={t.placeTitle} onClick={() => show(page === 'platz' ? '' : 'platz')}>
          <Icon name="ziehen" size={18} />
          <span className="ui-truncate">{t.place}</span>
        </button>
      )}
      {page === 'platz' && <span className="text-hint text-small">{t.tapHint}</span>}
      <Zoomer zoom={zoom} onIn={() => sheet.zoomStep(true)} onOut={() => sheet.zoomStep(false)} onFit={() => sheet.fit()} />
    </>
  );
}

function Words({ layer, field, rows, onCaret }: { layer: Text; field: RefObject<HTMLTextAreaElement | null>; rows: number; onCaret: (index: number | null) => void }) {
  const t = useTexts(texts);
  const id = useId();
  const note = (el: HTMLTextAreaElement): void => onCaret(el.selectionStart === el.selectionEnd ? charIndex(el.value, el.selectionStart) : null);
  // Neuer Wert oder andere Ebene: Die Marke folgt dem Feld, auch nach Rückgängig.
  useEffect(() => {
    if (field.current === document.activeElement && field.current) note(field.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer.text, layer.id]);
  useEffect(() => () => onCaret(null), [onCaret]);
  return (
    <div className="text-words">
      <label className="text-head" htmlFor={id}>
        {t.yourText}
      </label>
      <TextArea data-doc
        ref={field}
        id={id}
        rows={rows}
        value={layer.text}
        disabled={layer.locked}
        onChange={(e) => {
          const { value, selectionStart } = e.target;
          changeLayer(layer, 'Text geändert', 'Edited text', (l) => changeText(renamed(l, value), value, selectionStart), 'text');
        }}
        onSelect={(e) => note(e.currentTarget)}
        onFocus={(e) => note(e.currentTarget)}
        onBlur={() => onCaret(null)}
      />
    </div>
  );
}

function Look({ layer, face, layout }: { layer: Text; face: FontFace | null; layout: TextLayout | null }) {
  const t = useTexts(texts);
  const drawing = useDrawings((s) => s.byLayer.get(layer.id)?.drawing);
  const fit = layer.frame?.fit === true;
  const size = fit && layout ? layout.size : layer.size;
  const k = face ? Math.max(0, liveliness(layer, face)) : 1;
  const word = (v: number): string => (v < 0.15 ? t.even : v < 0.7 ? t.calm : v <= 1.15 ? t.byHand : t.lively);
  const squeezed = drawing?.frame && (drawing.frame.overflow || drawing.frame.cut > 0);
  return (
    <>
      {squeezed && (
        <Notice
          tone="warning"
          title={t.tooMuch}
          {...(!fit && { actions: <Button onClick={() => changeLayer(layer, 'Text eingepasst', 'Fitted text', (l) => ({ ...l, frame: { ...l.frame!, fit: true, maxSize: l.size } }))}>{t.fitSize}</Button> })}
        />
      )}
      {drawing && drawing.missing.length > 0 && (
        <Notice tone="warning" title={t.missing}>
          {t.missingHint(drawing.missing.slice(0, 12).join(' '))}
        </Notice>
      )}
      <FontList value={layer.fontId} onChange={(id) => setFont(layer, id)} />
      <div className="grid gap-4">
        <Slider label={t.size} value={size} min={2} max={Math.max(12, Math.ceil(size))} step={0.1} unit="mm" digits={1} ends={[t.small, t.large]} onChange={(v) => setSize(layer, v)} />
        <Slider label={t.liveliness} value={Math.min(1.5, k)} min={0} max={1.5} step={0.05} format={word} ends={[t.even, t.lively]} disabled={!face} onChange={(v) => face && changeLayer(layer, 'Lebendigkeit geändert', 'Changed variation', (l) => ({ ...l, variation: vary(face, v) }), 'leben')} />
      </div>
    </>
  );
}

function Foot({ page }: { page: Page }) {
  const t = useTexts(texts);
  const f = useFormat();
  const s = useSummary();
  const layers = useEditor((e) => e.doc.layers.length);
  const n = s?.pens.length ?? 0;
  return (
    <>
      <div className="text-foot text-small ui-quiet ui-num" role="status">
        {s && s.strokes > 0 && (
          <>
            <span>{s.violations.length ? t.outside : n > 1 ? t.penChanges(n) : page === 'platz' ? t.fits : t.noChange}</span>
            <span>{f.aboutDuration(s.seconds)}</span>
          </>
        )}
      </div>
      <Button variant="primary" size="lg" full disabled={!layers} onClick={() => go('export')}>
        {t.export}
      </Button>
    </>
  );
}

/** Grüne Felder hinter den Wörtern mit eigenem Stift. */
function markOverlay(layer: Text, layout: TextLayout): readonly Overlay[] {
  const place = transformer(layer.transform);
  const boxes = (layer.pens?.marks ?? []).flatMap((m) => {
    const lines = new Map<number, Box>();
    for (const g of layout.glyphs) {
      if (g.index < m.from || g.index >= m.to) continue;
      const b = lines.get(g.line);
      const y = layout.lines[g.line]!.baseline;
      lines.set(g.line, { minX: Math.min(b?.minX ?? Infinity, g.box.minX), maxX: Math.max(b?.maxX ?? -Infinity, g.box.maxX), minY: y - layout.size * 1.25, maxY: y + layout.size * 0.45 });
    }
    return [...lines.values()];
  });
  return [
    ({ ctx, px, color }) => {
      ctx.fillStyle = ctx.strokeStyle = color('akzent');
      ctx.lineWidth = 1;
      for (const b of boxes) {
        const pts = ([[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]] as Point[]).map((p) => px(place(p)));
        ctx.beginPath();
        pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...p));
        ctx.closePath();
        ctx.globalAlpha = 0.12;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.stroke();
      }
    },
  ];
}
