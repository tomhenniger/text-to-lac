import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { report } from '../../app/notify.ts';
import { go, useRoute } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import type { Edit } from '../../engine/align/align.ts';
import { strokesOf } from '../../engine/align/pieces.ts';
import { harvest } from '../../engine/align/harvest.ts';
import type { AlignedWord, AlignResult } from '../../engine/align/types.ts';
import { newFont } from '../../engine/font/build.ts';
import { bbox } from '../../engine/geometry.ts';
import type { HandFont, Point, Stroke } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { now } from '../../store/ids.ts';
import { changeFont } from '../../store/library.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { announce } from '../../ui/context.tsx';
import { Ink, pathData } from '../../ui/ink.tsx';
import { Steps } from '../../ui/parts.tsx';
import { Busy, Empty, Notice, Progress } from '../../ui/status.tsx';
import { useMatch } from './match-state.ts';
import { crossing, doubt, goodLetters, inkOf, joinsOf, lacking, moved, nextWords, open } from './matching.ts';
import { useSize } from './parts.tsx';
import { ProofView, useProof } from './proof.tsx';
import { dropSample, loadSample, type StoredSample } from './sample.ts';
import { texts } from './sample-texts.ts';
import { keepWords } from './sheet-store.ts';
import { createFont, type Session, step } from './session.ts';
import { texts as frame } from './texts.ts';

/** Zuordnung der Textprobe: Sicheres gilt schon, gefragt wird nur nach Wörtern, die sonst fehlende Zeichen bringen. */
export default function SampleReview({ font }: Session) {
  const t = useTexts(texts);
  const f = useTexts(frame);
  const source = useRoute((s) => s.params.quelle) === 'paper' ? 'paper' : 'screen';
  const [sample, setSample] = useState<StoredSample | null | undefined>();
  useEffect(() => {
    let live = true;
    loadSample(source).then((s) => live && setSample(s), report);
    return () => void (live = false);
  }, [source]);
  if (sample?.strokes.length) return <Matching key={sample.id} sample={sample} font={font} />;
  return (
    <WizardFrame leave={{ label: f.cancel, run: () => go('') }}>
      <div className="grid h-full place-items-center">
        {sample === undefined ? (
          <Busy label={t.loading} />
        ) : (
          <Empty text={`${t.nothing}. ${t.nothingText}`}>
            <Button onClick={() => step('wahl', { umfang: 'sample' }, true)}>{t.toChoice}</Button>
          </Empty>
        )}
      </div>
    </WizardFrame>
  );
}

function Matching({ sample, font }: { sample: StoredSample; font: HandFont | null }) {
  const t = useTexts(texts);
  const f = useTexts(frame);
  const label = useLabel();
  const match = useMatch(sample, font);
  const { state } = match;
  const back = (): void => step(sample.source === 'screen' ? 'textprobe' : 'papier', { quelle: null });
  const page = useMemo(() => {
    const strokes = sample.strokes.map((s) => s.points);
    const b = bbox(strokes)!;
    return { groups: [{ strokes, width: 0.6 }], box: { ...b, maxY: Math.min(b.maxY, b.minY + (b.maxX - b.minX) * 0.55) } };
  }, [sample]);
  if (state.kind === 'ready') return <Ready {...{ sample, font, match }} result={state.result} />;
  return (
    <WizardFrame className="cap-match" middle={<Steps steps={t.steps.split('|')} current={2} />} leave={{ label: f.later, run: () => go('') }}>
      <div className="cap-waiting">
        <Ink groups={page.groups} box={page.box} pad={4} className="cap-whole" />
        {state.kind === 'running' ? (
          <>
            <h1>{t.matching}</h1>
            <p className="ui-quiet">{t.matchingText}</p>
            <Progress label={t.matching} value={state.done} />
            <Button size="lg" onClick={() => { match.cancel(); back(); }}>
              {t.stop}
            </Button>
          </>
        ) : (
          <>
            <h1>{t.failed}</h1>
            <p className="ui-quiet">{label(state.label)}</p>
            <span className="cap-pair">
              <Button variant="primary" size="lg" onClick={() => void match.restart()}>{t.again}</Button>
              <Button size="lg" onClick={back}>{t.keepWriting}</Button>
            </span>
          </>
        )}
      </div>
    </WizardFrame>
  );
}

function Ready({ sample, font, match, result }: { sample: StoredSample; font: HandFont | null; match: ReturnType<typeof useMatch>; result: AlignResult }) {
  const t = useTexts(texts);
  const f = useTexts(frame);
  const n = useFormat();
  const [queue, setQueue] = useState<readonly number[]>(() => nextWords(result, NONE, false));
  const [picked, setPicked] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const { edits, change } = match;
  const touched = useMemo(() => new Set(edits.map((e) => e.word)), [edits]);
  // Was bestätigt ist, hilft den übrigen Wörtern: Ist eines dadurch sicher geworden, braucht es niemanden mehr.
  const list = queue.filter((i) => touched.has(i) || open(result.words[i]!));
  const at = list.find((i) => i === picked) ?? list[0];
  const word = at === undefined ? null : result.words[at]!;

  const decide = (next: readonly Edit[]): void => {
    setQueue(list.filter((i) => i !== at));
    setPicked(null);
    change([...edits, ...next]);
  };
  const fits = (): void => {
    const next = word!.letters.flatMap((l, letter): Edit[] => (l.status === 'check' && l.pieces.length ? [{ type: 'confirm', word: at!, letter }] : []));
    announce(t.confirmed(word!.text));
    decide(next);
  };
  const skip = (): void => {
    announce(t.rejected(word!.text));
    decide(word!.letters.map((_, letter): Edit => ({ type: 'reject', word: at!, letter })));
  };
  const undo = (): void => {
    match.undo();
    // Das Wort, um das es ging, kommt zurück auf die Liste.
    const last = edits.at(-1)?.word;
    if (last === undefined) return;
    if (!queue.includes(last)) setQueue([...queue, last].sort((a, b) => a - b));
    setPicked(last);
  };

  const without = useMemo(() => lacking(result), [result]);
  const good = goodLetters(result);
  const base = useMemo(() => font ?? newFont('neu', '', 'basic', now()), [font]);
  const options = { lang: sample.lang, source: sample.source, id: `probe-${sample.id}`, now: now() };
  const over = word === null;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `options` ändert nur die Uhrzeit
  const taken = useMemo(() => (over ? harvest(result, sample.strokes, base, options) : null), [over, result, sample, base]);
  const adopt = async (): Promise<void> => {
    setSaving(true);
    try {
      const to = font ?? (await createFont('sample'));
      await changeFont(to.id, (old) => harvest(result, sample.strokes, old, options).font);
      await keepWords(to.id, result, sample.strokes, to.metrics.cap / to.metrics.xHeight);
      await dropSample(sample.source);
      step('pruefen', { font: to.id, quelle: null, laenge: null });
    } finally {
      setSaving(false);
    }
  };
  const all = result.words.reduce((s, w) => s + w.letters.length, 0);
  const others = result.words.filter(open).length;

  return (
    <WizardFrame
      className="cap-match"
      middle={<Steps steps={t.steps.split('|')} current={2} />}
      end={match.canUndo && <IconButton icon="zurueck" size="md" label={t.undo} onClick={undo} />}
      leave={{ label: f.later, run: () => go('') }}
    >
      <div className="cap-matching">
        {word ? (
          <div className="cap-desk">
            <LineView {...{ result, sample, word }} />
            <Editor key={at} {...{ result, sample, word }} at={at!} edits={edits} change={change} />
            <Letters {...{ result, sample, word }} />
          </div>
        ) : (
          <div className="cap-desk cap-outcome">
            <Outcome font={taken!.font} />
            {good < all * 0.25 && <Notice tone="warning" title={t.fewTitle}>{t.few}</Notice>}
          </div>
        )}
        <aside className="cap-ask">
          <div className="cap-asking">
            <h1>{word ? t.look(list.length) : t.done}</h1>
            {word ? (
              <>
                <p className="ui-quiet">{t.taken(n.number(good))}</p>
                <ul className="cap-words" aria-label={t.list}>
                  {list.map((i) => (
                    <li key={i}>
                      <button type="button" aria-pressed={i === at} onClick={() => setPicked(i)}>
                        <Ink groups={[{ strokes: inkOf(result.words[i]!.letters, sample.strokes), width: result.xHeight * 0.14 }]} pad={result.xHeight * 0.3} label={result.words[i]!.text} />
                        <Reason word={result.words[i]!} />
                      </button>
                    </li>
                  ))}
                </ul>
                <Question word={word} />
                {list.length > 1 && <Button variant="ghost" size="md" className="cap-enough" onClick={() => setQueue([])}>{t.finishNow}</Button>}
              </>
            ) : (
              <>
                <p>{t.adopts(n.number(good), n.number(taken!.added.length))}</p>
                <p className="ui-quiet">{without.length ? t.without(without.join(' ')) : t.complete}</p>
                {others > 0 && (
                  <>
                    <p className="ui-quiet">{t.others(n.number(others))}</p>
                    <Button size="md" className="self-start" onClick={() => setQueue(nextWords(result, touched, true))}>
                      {t.more}
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
          <div className="cap-answer">
            {word ? (
              <>
                <Button variant="primary" size="lg" full onClick={fits}>{list.length > 1 ? t.fits : t.fitsLast}</Button>
                <Button variant="ghost" size="lg" full onClick={skip}>{t.skip}</Button>
                <p className="ui-hint">{t.skipText}</p>
              </>
            ) : (
              <Button variant="primary" size="lg" full disabled={saving || !good} onClick={() => void adopt().catch(report)}>{saving ? t.adopting : t.adopt}</Button>
            )}
          </div>
        </aside>
      </div>
    </WizardFrame>
  );
}

const NONE: ReadonlySet<number> = new Set();

function Reason({ word }: { word: AlignedWord }) {
  const t = useTexts(texts);
  const d = doubt(word);
  const gone = word.letters.find((l) => l.status === 'missing');
  return <span>{d?.edge != null ? t.edgeOf(word.letters[d.edge]!.char, word.letters[d.edge + 1]!.char) : d ? t.unsureOf(word.letters[d.letter]!.char) : gone ? t.missingOf(gone.char) : word.text}</span>;
}
function Question({ word }: { word: AlignedWord }) {
  const t = useTexts(texts);
  const d = doubt(word);
  return (
    <div className="cap-question">
      <h2>{!d ? t.allGood : d.edge !== null ? t.whereEnds(word.letters[d.edge]!.char) : t.isIt(word.letters[d.letter]!.char)}</h2>
      <p className="ui-quiet">{d && d.edge !== null ? t.drag : t.dragAny}</p>
    </div>
  );
}

function Outcome({ font }: { font: HandFont }) {
  const t = useTexts(texts);
  const proof = useProof(font, t.trialText, 7, 120, OUTCOME);
  return (
    <figure>
      <ProofView proof={proof} x={10} y={10} w={140} h={Math.max(40, (proof?.h ?? 0) + 14)} pen={0.6} label={`${t.trial}: ${t.trialText}`} />
      <figcaption className="ui-quiet">{t.trial}</figcaption>
    </figure>
  );
}
const OUTCOME = { lineHeight: 2.2, seed: 4 };

/** Die geschriebene Zeile, damit klar ist, woher das Wort stammt. */
function LineView({ result, sample, word }: { result: AlignResult; sample: StoredSample; word: AlignedWord }) {
  const t = useTexts(texts);
  const line = useMemo(() => inkOf(result.words.filter((w) => w.line === word.line).flatMap((w) => w.letters), sample.strokes), [result, word.line, sample]);
  const [b, own] = [bbox(line)!, bbox(inkOf(word.letters, sample.strokes))!];
  const p = result.xHeight * 0.5;
  return (
    <svg className="cap-line-view" viewBox={`${b.minX - p} ${b.minY - p} ${b.maxX - b.minX + 2 * p} ${b.maxY - b.minY + 2 * p}`} role="img" aria-label={t.lineLabel(word.text)}>
      <rect x={own.minX - p / 2} y={b.minY - p / 2} width={own.maxX - own.minX + p} height={b.maxY - b.minY + p} />
      <path className="ui-line" d={pathData(line)} strokeWidth={result.xHeight * 0.13} />
    </svg>
  );
}

/** Platz über dem Wort für die Buchstaben, darunter für die Griffe; so schrumpft eine starke Neigung nicht das Wort. */
const [HEAD, FOOT, STEP, HIT] = [62, 72, 3, 44];

/** Das Wort groß, dazwischen die Grenzen in Schreibneigung. */
function Editor({ result, sample, word, at, edits, change }: { result: AlignResult; sample: StoredSample; word: AlignedWord; at: number; edits: readonly Edit[]; change: ReturnType<typeof useMatch>['change'] }) {
  const t = useTexts(texts);
  const [{ w, h }, ref] = useSize();
  const [drag, setDrag] = useState<{ letter: number; dx: number } | null>(null);
  const hold = useRef<{ letter: number; x: number; result: AlignResult; word: AlignedWord; last: Point | null } | null>(null);
  /** Wohin die Pfeiltasten wollen: Die Grenze springt von Tinte zu Tinte, kleine Schritte sammeln sich hier. */
  const wish = useRef<{ letter: number; at: Point } | null>(null);

  const strokes = useMemo(() => word.letters.map((l) => inkOf([l], sample.strokes)), [word, sample]);
  /** Tinte des Worts, die keinem Buchstaben mehr gehört, etwa ein abgeschnittener Rest. Blass, damit sie nicht verschwindet. */
  const loose = useMemo(() => {
    const own = new Set(word.letters.flatMap((l) => l.pieces.map((p) => p.stroke)));
    return strokesOf(result.unused.filter((p) => own.has(p.stroke)), sample.strokes);
  }, [result, word, sample]);
  const b = bbox([...strokes.flat(), ...loose])!;
  const line = result.lines[word.line]!;
  const xh = result.xHeight;
  const base = (x: number): number => line.y + line.slope * x;
  const [top, bottom] = [Math.min(b.minY, base(b.minX) - 2 * xh), Math.max(b.maxY, base(b.minX) + 0.6 * xh)];
  const tan = Math.tan((result.slantDeg * Math.PI) / 180);
  const s = Math.max(1, Math.min((w - 56 - Math.abs(tan) * (HEAD + FOOT)) / (b.maxX - b.minX + Math.abs(tan) * (bottom - top)), (h - HEAD - FOOT - 24) / (bottom - top)));
  const x0 = (w - (b.maxX - b.minX) * s) / 2 - b.minX * s;
  const y0 = HEAD + 6 + (h - HEAD - FOOT - 12 - (bottom - top) * s) / 2 - top * s;
  const label = y0 + top * s - 34;
  const px = ([x, y]: Point): Point => [x0 + x * s, y0 + y * s];
  const end = (x: number): [Point, Point] => [[x - tan * (top - (top + bottom) / 2), top], [x - tan * (bottom - (top + bottom) / 2), bottom]];
  const edgeOf = (i: number): [Point, Point] | null => {
    if (i < 0) return end(b.minX - xh * 0.15);
    const l = word.letters[i]!;
    const e = l.edge ?? (i === word.letters.length - 1 ? end(b.maxX + xh * 0.15) : null);
    const by = drag?.letter === i ? drag.dx : 0;
    return e && [[e[0][0] + by, e[0][1]], [e[1][0] + by, e[1][1]]];
  };
  const across = (i: number, y: number): number | null => {
    const e = edgeOf(i);
    return e && x0 + crossing(e, (y - y0) / s) * s;
  };
  const topY = label + 12;
  const bandY = label - 28;
  const bottomY = y0 + bottom * s + 22;
  const last = word.letters.length - 1;
  const d = doubt(word);
  const focus = d?.edge ?? null;

  /** Zwischen den Nachbargrenzen bleiben: Dahinter gäbe es für einen der beiden Buchstaben keine Tinte mehr. */
  const within = (letter: number, [x, y]: Point): Point => {
    const [a, c] = [edgeOf(letter - 1), edgeOf(letter + 1)];
    const room = xh * 0.2;
    return [Math.max(a ? crossing(a, y) + room : -Infinity, Math.min(c ? crossing(c, y) - room : Infinity, x)), y];
  };
  const place = (letter: number, to: Point, keep: 'step' | 'draft' | 'same'): void => {
    // Wer weiterschiebt, ersetzt den letzten Eingriff an dieser Grenze.
    const before = edits.filter((e) => !(e.type === 'boundary' && e.word === at && e.letter === letter));
    change([...before, { type: 'boundary', word: at, letter, at: to }], keep);
  };
  const down = (letter: number, e: ReactPointerEvent<SVGGElement>): void => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    hold.current = { letter, x: e.clientX, result, word, last: null };
    wish.current = null;
    setDrag({ letter, dx: 0 });
  };
  const move = (e: ReactPointerEvent<SVGGElement>): void => {
    const g = hold.current;
    if (!g) return;
    const dx = (e.clientX - g.x) / s;
    setDrag({ letter: g.letter, dx });
    if (Math.abs(dx * s) < 2 && !g.last) return;
    g.last = within(g.letter, moved(g.result, g.word, g.letter, dx));
    place(g.letter, g.last, 'draft');
  };
  const up = (keep: boolean): void => {
    const g = hold.current;
    hold.current = null;
    setDrag(null);
    if (!g?.last) return;
    if (keep) place(g.letter, g.last, 'step');
    else change(edits, 'same');
  };
  const nudge = (letter: number, by: number): void => {
    const again = wish.current?.letter === letter;
    const from = again ? wish.current!.at : moved(result, word, letter, 0);
    wish.current = { letter, at: within(letter, [from[0] + by / s, from[1]]) };
    place(letter, wish.current.at, again ? 'same' : 'step');
  };

  return (
    <div className="cap-editor" ref={ref} role="group" aria-label={t.editor(word.text)}>
      {w > 0 && (
        <svg width={w} height={h}>
          {word.letters.map((l, i) => {
            const [a, c, e, g] = [across(i - 1, bandY), across(i, bandY), across(i, bottomY), across(i - 1, bottomY)];
            const box = bbox(strokes[i]!);
            const mid = a !== null && c !== null ? (across(i - 1, label - 8)! + across(i, label - 8)!) / 2 : box ? x0 + ((box.minX + box.maxX) / 2) * s : null;
            return (
              <g key={i}>
                {a !== null && c !== null && (l.status === 'check' || i % 2 === 1) && <polygon className="cap-band" data-unsure={l.status === 'check' || undefined} points={`${a},${bandY} ${c},${bandY} ${e},${bottomY} ${g},${bottomY}`} />}
                {mid !== null && <text x={mid} y={label} textAnchor="middle" data-unsure={l.status === 'check' || undefined}>{l.char}</text>}
              </g>
            );
          })}
          <path className="cap-base" d={`M20 ${y0 + base(b.minX) * s}H${w - 20}`} />
          <path className="cap-guide" d={`M20 ${y0 + (base(b.minX) - xh) * s}H${w - 20}`} />
          <path className="ui-line cap-loose" d={pathData(loose.map((q) => q.map(px)))} strokeWidth={Math.max(2.4, Math.min(7, xh * s * 0.06))} />
          {strokes.map((st, i) => (
            <path key={i} className="ui-line cap-letter" data-odd={i % 2 || undefined} data-off={word.letters[i]!.status === 'rejected' || undefined} d={pathData(st.map((q: Stroke) => q.map(px)))} strokeWidth={Math.max(2.4, Math.min(7, xh * s * 0.06))} />
          ))}
          {[-1, last].map((i) => (
            <path key={i} className="cap-edge" d={`M${across(i, topY)} ${topY}L${across(i, bottomY)} ${bottomY}`} />
          ))}
          {word.letters
            .map((_, i) => i)
            .filter((i) => i < last && word.letters[i]!.edge)
            .map((i) => {
              const [xt, xb] = [across(i, topY)!, across(i, bottomY)!];
              return (
                <g
                  key={i}
                  className="cap-grip"
                  data-focus={i === focus || undefined}
                  data-drag={drag?.letter === i || undefined}
                  role="slider"
                  tabIndex={0}
                  aria-label={t.edgeOf(word.letters[i]!.char, word.letters[i + 1]!.char)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(Math.max(0, Math.min(1, (crossing(edgeOf(i)!, base(b.minX) - xh / 2) - b.minX) / (b.maxX - b.minX))) * 100)}
                  onPointerDown={(e) => down(i, e)}
                  onPointerMove={move}
                  onPointerUp={() => up(true)}
                  onPointerCancel={() => up(false)}
                  onBlur={() => void (wish.current = null)}
                  onKeyDown={(e) => {
                    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                    if (!by) return;
                    e.preventDefault();
                    nudge(i, by * STEP * (e.shiftKey ? 5 : 1));
                  }}
                >
                  <path className="cap-edge" d={`M${xt} ${topY}L${xb} ${bottomY}`} />
                  <path className="cap-hit" d={`M${xt} ${topY}L${xb} ${bottomY}`} />
                  <rect className="cap-hit-box" x={xb - HIT / 2} y={bottomY - 6} width={HIT} height={HIT} />
                  <rect className="cap-knob" x={xb - 9} y={bottomY} width={18} height={34} rx={4} />
                  <path className="cap-knob-lines" d={`M${xb - 2.5} ${bottomY + 11}v12M${xb + 2.5} ${bottomY + 11}v12`} />
                </g>
              );
            })}
        </svg>
      )}
    </div>
  );
}

/** Jeder Buchstabe für sich, so wie er in die Schrift käme. */
function Letters({ result, sample, word }: { result: AlignResult; sample: StoredSample; word: AlignedWord }) {
  const t = useTexts(texts);
  const line = result.lines[word.line]!;
  const xh = result.xHeight;
  const cells = [
    ...word.letters.map((l, i) => ({ key: `${i}`, ink: inkOf([l], sample.strokes), status: l.status, name: t[l.status](l.char) })),
    ...joinsOf(word, sample.lang).map(({ key, at }) => ({ key: `${key}${at}`, ink: inkOf(word.letters.slice(at, at + key.length), sample.strokes), status: 'sure' as const, name: t.join(key) })),
  ];
  return (
    <ul className="cap-letters" aria-label={t.results} tabIndex={0}>
      {cells.map(({ key, ink, status, name }) => {
        const b = bbox(ink);
        const mid = b ? (b.minX + b.maxX) / 2 : 0;
        const y = line.y + line.slope * mid;
        const wide = Math.max(xh * 3.6, b ? b.maxX - b.minX + xh * 0.6 : 0);
        return (
          <li key={key} data-status={status}>
            <svg viewBox={`${mid - wide / 2} ${y - 2.5 * xh} ${wide} ${xh * 3.8}`} aria-hidden="true">
              <path className="ui-line" d={pathData(ink)} strokeWidth={xh * 0.12} />
            </svg>
            <span>{name}</span>
          </li>
        );
      })}
    </ul>
  );
}
