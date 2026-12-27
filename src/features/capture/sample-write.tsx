import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { report } from '../../app/notify.ts';
import { go, useRoute } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import { WORTHWHILE } from '../../engine/align/texts.ts';
import type { PenStroke } from '../../engine/align/types.ts';
import { simplify } from '../../engine/geometry.ts';
import type { Point } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useTexts } from '../../i18n/index.ts';
import { newId } from '../../store/ids.ts';
import { keepData } from '../../store/start.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { Busy, Progress } from '../../ui/status.tsx';
import { BASE, breakLines, lineOf, MID, MM, ROW, written } from './lines.ts';
import { PenState, useSize } from './parts.tsx';
import { inkContext, listenPen, type Sample } from './pen.ts';
import { enoughForShort, loadSample, sampleTextFor, saveSample, type StoredSample } from './sample.ts';
import { texts } from './sample-texts.ts';
import { type Session, step } from './session.ts';
import { texts as frame } from './texts.ts';
import { texts as write } from './write-texts.ts';

const TOP = 24;
const LEFT = 56;
const QUIET = 400;
/** Zügig abgeschrieben sind es rund 100 Zeichen in der Minute. */
const PER_SECOND = 100 / 60;

/** Textprobe am Bildschirm: ein vorgegebener Text, Zeile für Zeile nachgeschrieben. */
export default function SampleWrite(session: Session) {
  const [stored, setStored] = useState<StoredSample | null | undefined>();
  const t = useTexts(texts);
  const length = useRoute((s) => s.params.laenge) === 'kurz' && enoughForShort(session.font) ? 'short' : 'long';
  const text = sampleTextFor(session.lang, length);
  useEffect(() => {
    let live = true;
    loadSample('screen').then((s) => live && setStored(s?.sheet && s.sheet.lines.join(' ') === text.replaceAll('\n', ' ') ? s : null), report);
    return () => void (live = false);
  }, [text]);
  if (stored === undefined) return <Busy label={t.loading} />;
  return <Writing key={text} {...session} stored={stored} sample={text} />;
}

function Writing({ font, lang, stored, sample }: Session & { stored: StoredSample | null; sample: string }) {
  const t = useTexts(texts);
  const f = useTexts(frame);
  const w = useTexts(write);
  const n = useFormat();
  const [area, areaRef] = useSize();
  const [sheet, setSheet] = useState(stored?.sheet ?? null);
  // Der Umbruch entsteht einmal mit der ersten Breite; danach passt sich nur noch der Maßstab an.
  if (!sheet && area.w) setSheet({ width: Math.max(300, area.w - 2 * edge(area.w)), lines: breakLines(sample, Math.max(300, area.w - 2 * edge(area.w))) });
  const [id] = useState(() => stored?.id ?? newId());
  const [all, setAll] = useState<{ strokes: readonly PenStroke[]; undone: readonly PenStroke[] }>({ strokes: stored?.strokes ?? [], undone: [] });
  const { strokes, undone } = all;
  const lines = useMemo(() => sheet?.lines ?? [], [sheet]);
  const state = useMemo(() => written(lines, strokes), [lines, strokes]);
  const total = lines.reduce((s, l) => s + l.length, 0);

  const k = sheet && area.w ? Math.min(1.25, (area.w - 2 * edge(area.w)) / sheet.width) : 1;
  const rows = Math.max(1, Math.floor((area.h / k - TOP - 8) / ROW));
  const pages = Math.max(1, Math.ceil(lines.length / rows));
  /** Oberste Zeile statt Seitenzahl: So bleibt die Stelle beim Drehen stehen. */
  const [first, setFirst] = useState<number | null>(null);
  const page = Math.min(pages - 1, Math.floor(Math.max(0, first ?? state.last) / rows));
  const from = page * rows;
  const here = lines.slice(from, from + rows);
  const full = here.every((l, i) => state.reach[from + i]! > l.length * 2.2 || from + i < state.last);

  const failed = useAutosave(
    useMemo(
      () => (sheet && (strokes.length || stored) ? { id, text: sample, lang, source: 'screen', strokes, baselines: [], edits: stored && strokes === stored.strokes ? stored.edits : [], sheet } : null),
      [id, sample, lang, strokes, stored, sheet],
    ),
  );
  const add = (s: PenStroke): void => setAll((old) => ({ strokes: [...old.strokes, s], undone: [] }));
  const travel = useCallback((back: boolean): void => setAll((old) => (back ? (old.strokes.length ? { strokes: old.strokes.slice(0, -1), undone: [...old.undone, old.strokes.at(-1)!] } : old) : old.undone.length ? { strokes: [...old.strokes, old.undone.at(-1)!], undone: old.undone.slice(0, -1) } : old)), []);
  const turn = (by: 1 | -1): void => setFirst(Math.max(0, Math.min(pages - 1, page + by)) * rows);

  const keys = useRef<(e: KeyboardEvent) => void>(null);
  useLayoutEffect(() => {
    keys.current = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const z = mod && e.key.toLowerCase() === 'z';
      if (z || (mod && e.key.toLowerCase() === 'y')) travel(z && !e.shiftKey);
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

  const last = page === pages - 1;
  const match = async (): Promise<void> => {
    await failed.flush();
    step('zuordnen', { quelle: 'screen' });
  };
  const enough = state.chars >= WORTHWHILE.joined;
  return (
    <WizardFrame
      className="cap-write cap-copy"
      start={
        <>
          <IconButton icon="x" size="lg" label={f.later} onClick={() => void failed.flush().then(() => go(''))} />
          <h1 className="ui-truncate">
            {t.title} <span className="ui-quiet ui-num">{t.page(page + 1, pages)}</span>
          </h1>
        </>
      }
      end={
        <>
          <PenState />
          <span className="flex">
            <IconButton icon="zurueck" label={w.undo} shortcut="Mod+Z" size="lg" disabled={!strokes.length} onClick={() => travel(true)} />
            <IconButton icon="vor" label={w.redo} shortcut="Shift+Mod+Z" size="lg" disabled={!undone.length} onClick={() => travel(false)} />
          </span>
        </>
      }
      foot={
        <>
          <span className="cap-bar">
            <Progress label={w.progress} value={total ? state.chars / total : 0} />
          </span>
          <span className="ui-quiet ui-num cap-left">{t.leftOver(n.aboutDuration(Math.max(0, total - state.chars) / PER_SECOND))}</span>
          <span className="ui-quiet cap-hint">{failed.failed ? w.notSaved : t.hint}</span>
          <span className="ui-end">
            {!last && enough && (
              <Button variant="ghost" size="lg" onClick={() => void match().catch(report)}>
                {t.enough}
              </Button>
            )}
            {page > 0 && <IconButton icon="links" size="lg" label={t.prevPage} onClick={() => turn(-1)} />}
            {last ? (
              <Button variant={full ? 'primary' : 'outline'} size="lg" disabled={state.chars < 20} onClick={() => void match().catch(report)}>
                {t.finish}
              </Button>
            ) : (
              <Button variant={full ? 'primary' : 'outline'} size="lg" onClick={() => turn(1)}>
                {t.nextPage}
              </Button>
            )}
          </span>
        </>
      }
    >
      <div className="cap-paper cap-ruled" ref={areaRef}>
        {sheet && area.w > 0 && (
          <Ruled {...{ here, from, k, strokes, state }} count={lines.length} left={(area.w - sheet.width * k) / 2} width={sheet.width} area={area} onStroke={add} label={font ? t.sheetFor(font.name) : t.sheet} />
        )}
      </div>
    </WizardFrame>
  );
}
const edge = (w: number): number => (w < 640 ? 18 : LEFT);

interface RuledProps {
  here: readonly string[];
  from: number;
  count: number;
  k: number;
  left: number;
  width: number;
  area: { w: number; h: number };
  strokes: readonly PenStroke[];
  state: ReturnType<typeof written>;
  label: string;
  onStroke: (s: PenStroke) => void;
}

function Ruled({ here, from, count, k, left, width, area, strokes, state, label, onStroke }: RuledProps) {
  const t = useTexts(texts);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<Sample[]>([]);
  const live = useRef({ onStroke, from, k, left, paint: (): void => undefined });

  const paint = useCallback(() => {
    const c = inkContext(canvas.current!, area.w, area.h);
    c.clearRect(0, 0, area.w, area.h);
    c.strokeStyle = getComputedStyle(box.current!).color;
    c.lineWidth = 2.4 * k;
    c.beginPath();
    const px = k / MM;
    const y0 = (TOP - from * ROW) * k;
    for (const s of strokes) {
      const l = lineOf(s, count);
      if (l < from || l >= from + here.length) continue;
      s.points.forEach(([x, y], i) => (i ? c.lineTo(left + x * px, y0 + y * px) : c.moveTo(left + x * px, y0 + y * px)));
      if (s.points.length === 1) c.lineTo(left + s.points[0]![0] * px, y0 + s.points[0]![1] * px);
    }
    // Ein neues Bild der Seite darf den Strich nicht löschen, der gerade entsteht.
    stroke.current.forEach(({ x, y }, i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  }, [strokes, from, count, here.length, k, left, area]);
  useLayoutEffect(() => {
    live.current = { onStroke, from, k, left, paint };
  });
  useLayoutEffect(paint, [paint]);

  useEffect(() => {
    const line = (a: Sample, b: Sample): void => {
      const c = canvas.current!.getContext('2d')!;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    };
    return listenPen(box.current!, {
        down(p) {
          stroke.current = [p];
          line(p, p);
          return true;
        },
        move(points) {
          for (const p of points) {
            const before = stroke.current.at(-1)!;
            if (Math.abs(p.x - before.x) + Math.abs(p.y - before.y) < 0.3) continue;
            line(before, p);
            stroke.current.push(p);
          }
        },
        up() {
          const { onStroke: done, from: top, k: scale, left: x0 } = live.current;
          const raw = stroke.current;
          stroke.current = [];
          const f = MM / scale;
          const at = ({ x, y }: Sample): Point => [(x - x0) * f, (y - (TOP - top * ROW) * scale) * f];
          const points = raw.map(at);
          // Ein Tupfer bleibt ein Punkt, die Zuordnung braucht dafür eine kleine Länge.
          done({ points: points.length === 1 ? [points[0]!, [points[0]![0] + 0.15, points[0]![1] + 0.05]] : simplify(points, 0.02) });
        },
        cancel() {
          stroke.current = [];
          live.current.paint();
        },
    });
  }, []);

  return (
    <div className="cap-rules" ref={box} role="group" aria-label={label}>
      <ol style={{ transform: `translate(${left}px, ${TOP * k}px) scale(${k})`, width }}>
        {here.map((text, i) => {
          const on = from + i === state.at.line;
          const words = text.split(' ');
          return (
            <li key={from + i} data-on={on || undefined} data-done={(!on && state.reach[from + i]! > 0) || undefined} style={{ height: ROW }}>
              <p>
                {words.map((x, j) => (
                  <span key={j}>
                    {on && j === state.at.word ? <strong aria-label={t.now(x)}>{x}</strong> : x}{' '}
                  </span>
                ))}
              </p>
              <svg width={width + 16} height={MID + 2} aria-hidden="true" style={{ top: BASE - MID }}>
                <path className="cap-guide" d={`M0 0.5H${width + 16}`} />
                <path className="cap-base" d={`M0 ${MID + 0.5}H${width + 16}`} />
              </svg>
            </li>
          );
        })}
      </ol>
      <canvas ref={canvas} aria-hidden="true" style={{ width: area.w, height: area.h }} />
    </div>
  );
}

/** Speichert in jeder kurzen Pause und beim Verlassen. */
function useAutosave(sample: StoredSample | null): { failed: boolean; flush: () => Promise<void> } {
  const [failed, setFailed] = useState(false);
  const box = useRef({ sample, saved: sample });
  const flush = useCallback(async (): Promise<void> => {
    const { sample: now, saved } = box.current;
    if (!now || now === saved) return;
    try {
      await saveSample(now);
      if (!saved) void keepData().catch(() => undefined);
      box.current.saved = now;
      setFailed(false);
    } catch (e) {
      setFailed(true);
      throw e;
    }
  }, []);
  useEffect(() => {
    box.current.sample = sample;
    const id = setTimeout(() => void flush().catch(() => undefined), QUIET);
    return () => clearTimeout(id);
  }, [sample, flush]);
  useEffect(() => {
    const hide = (): void => void (document.visibilityState === 'hidden' && flush().catch(() => undefined));
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      void flush().catch(() => undefined);
    };
  }, [flush]);
  return { failed, flush };
}
