import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { go, useRoute } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import { applyStyle, captureGlyph, type CaptureTask, dropGlyph, newFont, putGlyph } from '../../engine/font/build.ts';
import { nextStep } from '../../engine/font/next.ts';
import { V1_METRICS } from '../../engine/font/face.ts';
import type { StyleSample } from '../../engine/font/style.ts';
import { mapStrokes } from '../../engine/geometry.ts';
import type { HandFont, Point, Stroke } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { newId, now } from '../../store/ids.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import { Progress } from '../../ui/status.tsx';
import { type CellInk, type CellSize, cellSize, filledCells, pagesOf, type Shape, shapeOf, slotsOf } from './cells.ts';
import { inkContext, listenPen, usePen } from './pen.ts';
import { ProofView, useProof } from './proof.tsx';
import { type Choice, type Session, step } from './session.ts';
import { createSaver } from './saver.ts';
import { texts as frame } from './texts.ts';
import { texts } from './write-texts.ts';

const INK = 2.4;
/** So lange nach dem Absetzen gehört ein Punkt knapp neben dem Kästchen noch dazu. */
const SAME_LETTER = 900;

interface Change {
  cell: number;
  before: CellInk | undefined;
  after: CellInk | undefined;
}

/** Übungsblatt am Bildschirm. Jeder abgesetzte Strich ist gespeichert, darum gibt es keinen Sichern-Knopf. */
export default function Write({ font, choice, text, lang }: Session) {
  const t = useTexts(texts);
  const f = useTexts(frame);
  const n = useFormat();
  const label = useLabel();
  const extent = choice === 'sample' ? 'minimum' : choice;
  /** Der nächste kleine Schritt nach dem gewählten Umfang, sonst der Umfang selbst. */
  const [round, setRound] = useState<readonly CaptureTask[] | null>(() => (font && useRoute.getState().params.runde ? (nextStep(font, lang, text)?.tasks ?? null) : null));
  const slots = useMemo(() => {
    if (round) return round;
    const all = slotsOf(extent, lang, text);
    // Sätze misst das Stilprofil; ist es gemessen, gibt es nichts mehr zu schreiben.
    return font?.style.measured ? all.filter((s) => s.kind !== 'sentence') : all;
    // Nur beim Betreten: Beim Schreiben wächst die Schrift, das Blatt bleibt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, extent, lang, text]);
  const [own, setOwn] = useState<HandFont>(() => font ?? newFont('neu', '', 'basic', now()));
  const [saver] = useState(() => createSaver(font?.id ?? null, choice as Choice));
  const failed = saver.useFailed();
  useEffect(() => () => void saver.close(), [saver]);

  const [area, areaRef] = useSize();
  const size = useCallback((s: Shape): CellSize => cellSize(s, Math.max(area.w, 100), Math.max(area.h, 100)), [area]);
  const pages = useMemo(() => pagesOf(slots, size), [slots, size]);
  const [ink, setInk] = useState<ReadonlyMap<number, CellInk>>(() => filledCells(font, slots, (s) => cellSize(s, 800, 600)));
  const firstOpen = (from: ReadonlyMap<number, CellInk>): number => Math.max(0, slots.findIndex((_, i) => !from.has(i)));
  const [at, setAt] = useState(() => firstOpen(ink));
  const [last, setLast] = useState<number | null>(null);
  const [past, setPast] = useState<readonly Change[]>([]);
  const [future, setFuture] = useState<readonly Change[]>([]);
  const pageAt = Math.max(0, pages.findIndex((p) => at >= p.from && at < p.to));
  const page = pages[pageAt]!;
  const cell = useMemo(() => size(page.shape), [size, page.shape]);
  const done = slots.filter((_, i) => ink.has(i)).length;
  const open = slots.length - done;

  const apply = (cellAt: number, after: CellInk | undefined, before: CellInk | undefined): void => {
    const next = new Map(ink);
    if (after) next.set(cellAt, after);
    else next.delete(cellAt);
    setInk(next);
    const task = slots[cellAt]!;
    const change = (old: HandFont): HandFont => {
      if (task.kind === 'sentence') return applyStyle(old, sentences(slots, next), now());
      const glyph = after && captureGlyph({ strokes: after.strokes as Stroke[], baseline: 0, cap: 1 }, after.id, task.position);
      return glyph ? putGlyph(old, task.key, glyph, now()) : before ? dropGlyph(old, task.key.normalize('NFC'), before.id, now()) : old;
    };
    setOwn(change);
    saver.push(change);
  };
  const write = (cellAt: number, strokes: readonly Stroke[]): void => {
    const before = ink.get(cellAt);
    const after = { id: before?.id ?? newId(), strokes: [...(before?.strokes ?? []), ...strokes] };
    setPast([...past, { cell: cellAt, before, after }]);
    setFuture([]);
    setLast(cellAt);
    setAt(cellAt);
    apply(cellAt, after, before);
  };
  const clear = (cellAt: number): void => {
    const before = ink.get(cellAt);
    setPast([...past, { cell: cellAt, before, after: undefined }]);
    setFuture([]);
    setLast(null);
    setAt(cellAt);
    apply(cellAt, undefined, before);
  };
  const travel = (back: boolean): void => {
    const c = back ? past.at(-1) : future.at(-1);
    if (!c) return;
    setPast(back ? past.slice(0, -1) : [...past, c]);
    setFuture(back ? [...future, c] : future.slice(0, -1));
    const [from, to] = back ? [c.after, c.before] : [c.before, c.after];
    setAt(c.cell);
    setLast(to ? c.cell : null);
    apply(c.cell, to, from);
  };
  const turn = (by: 1 | -1): void => {
    const p = pages[pageAt + by];
    if (!p) return;
    const free = slots.findIndex((_, i) => i >= p.from && i < p.to && !ink.has(i));
    setAt(free < 0 ? p.from : free);
    setLast(null);
  };
  /** Weiter zum nächsten leeren Kästchen dieses Blatts, sobald der Buchstabe fertig scheint. */
  const advance = (from: number): void => {
    const free = [...slots.keys()].filter((i) => i >= page.from && i < page.to && !ink.has(i));
    setAt((now) => (now === from ? (free.find((i) => i > from) ?? free[0] ?? from) : now));
  };
  const full = slots.slice(page.from, page.to).every((_, i) => ink.has(page.from + i));

  const next = useMemo(() => (open ? null : nextStep(own, lang, text)), [open, own, lang, text]);
  const goOn = (): void => {
    if (!next) return;
    setRound(next.tasks);
    setInk(new Map());
    setPast([]);
    setFuture([]);
    setAt(0);
    setLast(null);
  };
  const leave = async (to: () => void): Promise<void> => {
    await saver.close();
    to();
  };
  const review = (): Promise<void> => leave(() => (saver.fontId() ? step('pruefen', { font: saver.fontId(), umfang: choice, runde: null }) : step('wahl', { runde: null }, true)));

  // Vor den Kürzeln der Anwendung: Hier widerruft ⌘Z einen Strich, nicht das Dokument.
  const keys = useRef<(e: KeyboardEvent) => void>(null);
  useLayoutEffect(() => {
    keys.current = (e) => {
      const z = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z';
      const y = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y';
      if (z || y) travel(z && !e.shiftKey);
      else if (e.key === 'PageDown' || e.key === 'PageUp') turn(e.key === 'PageDown' ? 1 : -1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
  });
  useEffect(() => {
    const key = (e: KeyboardEvent): void => keys.current!(e);
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);

  const title = round ? t.further : f[extent === 'text' ? 'only' : extent];
  const minutes = n.aboutDuration(slots.reduce((s, x, i) => s + (ink.has(i) ? 0 : x.kind === 'sentence' ? 20 : 3), 0));
  const about = minutes[0]!.toUpperCase() + minutes.slice(1);
  const proof = useProof(own, t.proof, 5, null, PROOF);
  const pale = proof?.groups.some((g) => g.origin !== 'own' && g.strokes.length) ?? true;

  return (
    <WizardFrame
      className="cap-write"
      start={
        <>
          <Button variant="ghost" size="lg" icon="x" className="ui-back" onClick={() => void leave(() => go(''))}>
            {f.later}
          </Button>
          <span className="ui-rule ui-wide" />
          <h1 className="ui-truncate">{title}</h1>
        </>
      }
      end={
        <>
          <PenState />
          <span className="flex">
            <IconButton icon="zurueck" label={t.undo} shortcut="Mod+Z" size="lg" disabled={!past.length} onClick={() => travel(true)} />
            <IconButton icon="vor" label={t.redo} shortcut="Shift+Mod+Z" size="lg" disabled={!future.length} onClick={() => travel(false)} />
          </span>
        </>
      }
      foot={
        <>
          <span className="cap-bar">
            <Progress label={t.progress} value={slots.length ? done / slots.length : 1} />
          </span>
          <span className="ui-quiet ui-num">{t.of(done, slots.length)}</span>
          {pages.length > 1 ? (
            <span className="cap-pages">
              <IconButton icon="links" label={t.prevSheet} size="lg" disabled={pageAt === 0} onClick={() => turn(-1)} />
              <span className="ui-quiet ui-num">{t.onSheet(pageAt + 1, pages.length)}</span>
              <IconButton icon="rechts" label={t.nextSheet} size="lg" disabled={pageAt === pages.length - 1} onClick={() => turn(1)} />
            </span>
          ) : (
            <span className="ui-quiet cap-hint">{failed ? t.notSaved : t.autosave}</span>
          )}
          <span className="ui-end">
            <Button variant={open ? 'outline' : 'primary'} size="lg" onClick={() => void review()}>
              {open ? t.stop : t.finish}
            </Button>
          </span>
        </>
      }
    >
      <div className="cap-writing">
        <div className="cap-paper" ref={areaRef}>
          {area.w > 0 && <Sheet {...{ slots, page, cell, ink, at, last }} onWrite={write} onClear={clear} onIdle={advance} />}
        </div>
        <aside className="cap-side" aria-label={t.aside}>
          <ProofView proof={proof} x={7} y={7} w={74} h={66} pen={0.55} label={t.proofLabel(t.proof.replaceAll('\n', ' '))} />
          <p className="ui-hint">{!own.glyphs.length ? t.noneYet : pale ? t.pale : t.allOwn}</p>
          <div className="cap-next" aria-live="polite">
            {open > 0 ? (
              full && pageAt < pages.length - 1 ? (
                <>
                  <h2>{t.sheetDone}</h2>
                  <p className="ui-quiet">{t.left(open)}</p>
                  <Button variant="primary" size="lg" full onClick={() => turn(1)}>
                    {t.nextSheet}
                  </Button>
                </>
              ) : (
                <>
                  <h2>{extent === 'minimum' && !round ? t.leftMinimum(open) : t.left(open)}</h2>
                  <p className="ui-quiet">{round ? t.soon(about) : extent === 'minimum' ? t.soonMinimum(about) : extent === 'text' ? t.soonText(about) : t.soon(about)}</p>
                </>
              )
            ) : next ? (
              <>
                <h2>{label(next.label)}</h2>
                <p className="ui-quiet">{label(next.duration).replace(/^./, (c) => c.toUpperCase())}.</p>
                <Button size="lg" full onClick={goOn}>
                  {t.goOn}
                </Button>
              </>
            ) : (
              <h2>{t.allDone}</h2>
            )}
          </div>
        </aside>
      </div>
    </WizardFrame>
  );
}
const PROOF = { lineHeight: 2.28, seed: 6 };

/** Was von einer Handschrift ein ganzer Satz verrät, in Font-Einheiten. */
const sentences = (slots: readonly CaptureTask[], ink: ReadonlyMap<number, CellInk>): StyleSample[] =>
  slots.flatMap((s, i) => (s.kind === 'sentence' && ink.has(i) ? [{ text: s.key, strokes: mapStrokes(ink.get(i)!.strokes, ([x, y]): Point => [x * V1_METRICS.cap, -y * V1_METRICS.cap]) }] : []));

function PenState() {
  const t = useTexts(texts);
  const seen = usePen((s) => s.seen);
  return (
    <span className="ui-quiet cap-pen" role="status">
      <Icon name="stift" size={18} />
      {seen ? t.penSeen : t.anyPen}
    </span>
  );
}

function useSize(): [{ w: number; h: number }, (el: HTMLElement | null) => void] {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const watch = useRef<ResizeObserver>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    watch.current?.disconnect();
    if (!el) return;
    const measure = (): void => {
      const s = getComputedStyle(el);
      const next = { w: el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), h: el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) };
      setSize((old) => (old.w === next.w && old.h === next.h ? old : next));
    };
    watch.current = new ResizeObserver(measure);
    watch.current.observe(el);
    measure();
  }, []);
  return [size, ref];
}

interface SheetProps {
  slots: readonly CaptureTask[];
  page: { shape: Shape; from: number; to: number };
  cell: CellSize;
  ink: ReadonlyMap<number, CellInk>;
  at: number;
  last: number | null;
  onWrite: (cell: number, strokes: readonly Stroke[]) => void;
  onClear: (cell: number) => void;
  /** Eine Weile nichts geschrieben: weiter zum nächsten leeren Kästchen. */
  onIdle: (cell: number) => void;
}

function Sheet({ slots, page, cell, ink, at, last, onWrite, onClear, onIdle }: SheetProps) {
  const t = useTexts(texts);
  const list = useRef<HTMLUListElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ page, cell, ink, onWrite, onIdle });
  const here = slots.slice(page.from, page.to);
  const cols = Math.min(cell.cols, Math.max(1, here.length));
  const [w, h] = [cols * cell.w, Math.ceil(here.length / cols) * (cell.h + ROW) - ROW];
  const corner = useCallback((i: number): Point => [((i - page.from) % cols) * cell.w, Math.floor((i - page.from) / cols) * (cell.h + ROW)], [page, cols, cell]);
  // Ragt Tinte über den Rand des Blatts, soll sie nicht abgeschnitten sein.
  const M = 40;

  const stroke = useRef<Point[]>([]);
  const paint = useCallback((): void => {
    const { page: p, cell: c, ink: all } = live.current;
    const ctx = inkContext(canvas.current!, w + 2 * M, h + 2 * M);
    ctx.clearRect(0, 0, w + 2 * M, h + 2 * M);
    ctx.strokeStyle = getComputedStyle(list.current!).color;
    ctx.lineWidth = INK;
    ctx.beginPath();
    const draw = (s: Stroke, x0: number, y0: number, k: number): void => {
      s.forEach(([x, y], i) => {
        if (i) ctx.lineTo(M + x0 + x * k, M + y0 + y * k);
        else ctx.moveTo(M + x0 + x * k, M + y0 + y * k);
      });
      if (s.length === 1) ctx.lineTo(M + x0 + s[0]![0] * k, M + y0 + s[0]![1] * k);
    };
    for (let i = p.from; i < p.to; i++) {
      const [x0, y0] = corner(i);
      for (const s of all.get(i)?.strokes ?? []) draw(s, x0, y0 + c.base, c.cap);
    }
    // Der Strich, der gerade entsteht: Ein neues Bild der Seite darf ihn nicht löschen.
    draw(stroke.current, 0, 0, 1);
    ctx.stroke();
  }, [corner, w, h]);
  useLayoutEffect(() => {
    live.current = { page, cell, ink, onWrite, onIdle };
    paint();
  });

  useEffect(() => {
    const el = list.current!;
    let target = -1;
    let origin: Point = [0, 0];
    let quiet = -Infinity;
    let current = -1;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const ctx = (): CanvasRenderingContext2D => canvas.current!.getContext('2d')!;
    const inside = (i: number, x: number, y: number, room: number): boolean => {
      const [x0, y0] = corner(i);
      const { cell: c } = live.current;
      return x >= x0 - room && x <= x0 + c.w + room && y >= y0 - room && y <= y0 + c.h + room;
    };
    const line = (from: Point, to: Point): void => {
      const c = ctx();
      c.beginPath();
      c.moveTo(from[0] + M, from[1] + M);
      c.lineTo(to[0] + M, to[1] + M);
      c.stroke();
    };
    const off = listenPen(el, {
      down({ x, y, t: time }) {
        const { page: p, cell: c } = live.current;
        const hit = Array.from({ length: p.to - p.from }, (_, i) => p.from + i).find((i) => inside(i, x, y, 0)) ?? -1;
        target = current >= p.from && current < p.to && time - quiet < SAME_LETTER && inside(current, x, y, c.h * 0.12) ? current : hit;
        if (target < 0) return false;
        clearTimeout(idle);
        origin = corner(target);
        stroke.current = [[x, y]];
        line([x, y], [x, y]);
        return true;
      },
      move(points) {
        for (const { x, y } of points) {
          const before = stroke.current.at(-1)!;
          if (Math.abs(x - before[0]) + Math.abs(y - before[1]) < 0.3) continue;
          line(before, [x, y]);
          stroke.current.push([x, y]);
        }
      },
      up() {
        const { cell: c, onWrite: done } = live.current;
        quiet = performance.now();
        current = target;
        const raw = stroke.current;
        stroke.current = [];
        done(target, [raw.map(([x, y]): Point => [(x - origin[0]) / c.cap, (y - origin[1] - c.base) / c.cap])]);
        idle = setTimeout(() => live.current.onIdle(current), SAME_LETTER);
      },
      cancel() {
        stroke.current = [];
        paint();
      },
    });
    return () => {
      off();
      clearTimeout(idle);
    };
  }, [corner, paint]);

  return (
    <div className="cap-sheet" style={{ width: w, height: h }}>
      <ul ref={list} aria-label={t.sheet} style={{ gridTemplateColumns: `repeat(${cols}, ${cell.w}px)`, rowGap: ROW }}>
        {here.map((s, k) => {
          const i = page.from + k;
          const has = ink.has(i);
          const small = /^[\p{Ll}\s]+$/u.test(s.key) || shapeOf(s) !== 'narrow';
          const top = cell.base - cell.cap * (small ? V1_METRICS.xHeight / V1_METRICS.cap : 1);
          return (
            <li key={i} data-at={i === at || undefined} aria-label={i === at && !has ? t.writing(s.key) : has ? t.saved(s.key) : t.empty(s.key)}>
              <svg width={cell.w} height={cell.h} aria-hidden="true">
                <path className="cap-base" d={`M9 ${cell.base + 0.5}H${cell.w - 9}`} />
                <path className="cap-guide" d={`M9 ${Math.round(top) + 0.5}H${cell.w - 9}`} />
              </svg>
              <span className="cap-key">{s.key}</span>
              {has && <IconButton icon="zurueck" size="lg" label={t.again(s.key)} className="cap-again" data-last={i === last || undefined} onClick={() => onClear(i)} />}
            </li>
          );
        })}
      </ul>
      <canvas ref={canvas} aria-hidden="true" style={{ left: -M, top: -M, width: w + 2 * M, height: h + 2 * M }} />
    </div>
  );
}
const ROW = 14;
