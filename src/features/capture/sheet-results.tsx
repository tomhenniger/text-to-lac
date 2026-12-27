import { useMemo, useState } from 'react';
import { notify, report } from '../../app/notify.ts';
import { faceOf } from '../../engine/font/face.ts';
import { bbox } from '../../engine/geometry.ts';
import { applyReview, type ChangeKind, type ProofChange, type ProofGlyph } from '../../engine/proof/review.ts';
import type { ProofPlan } from '../../engine/proof/sheet.ts';
import type { HandFont, Stroke } from '../../engine/types.ts';
import { type Formatter, useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { now } from '../../store/ids.ts';
import { changeFont } from '../../store/library.ts';
import { Button } from '../../ui/button.tsx';
import { Switch } from '../../ui/choice.tsx';
import { Icon } from '../../ui/icon.tsx';
import { pathData } from '../../ui/ink.tsx';
import { Empty, Notice } from '../../ui/status.tsx';
import { ProofView, useProof } from './proof.tsx';
import type { ProofFile, StoredReview } from './sheet-store.ts';
import { withTaken } from './sheet-store.ts';
import { texts } from './sheet-texts.ts';

interface Props {
  font: HandFont;
  file: ProofFile;
  change: (f: (old: ProofFile) => ProofFile) => Promise<void>;
  onSheet: () => void;
}
export function Results(props: Props) {
  const t = useTexts(texts);
  const last = props.file.reviews[0];
  return last ? (
    <Review key={last.id} {...props} stored={last} />
  ) : (
    <div className="grid h-full place-items-center">
      <Empty text={t.noReview}>
        <Button onClick={props.onSheet}>{t.toSheet}</Button>
      </Empty>
    </div>
  );
}

/** So viele Buchstabenpaare auf einen Blick, der Rest auf Wunsch. */
const FIRST = 8;

function Review({ font, file, change, onSheet, stored }: Props & { stored: StoredReview }) {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const { review, plan, taken } = stored;
  const sure = review.changes.filter((c) => c.sure);
  const glyphs = review.glyphs.filter((g) => g.sure);
  const [on, setOn] = useState<readonly ChangeKind[]>(() => taken?.changes ?? sure.filter((c) => c.suggested).map((c) => c.kind));
  const [picked, setPicked] = useState<readonly string[]>(() => taken?.glyphs ?? []);
  const [busy, setBusy] = useState(false);
  const few = !review.changes.length;
  const pick = useMemo(() => ({ changes: on, glyphs: picked }), [on, picked]);
  const after = useMemo(() => (taken ? font : applyReview(font, review, pick, font.updatedAt)), [taken, font, review, pick]);
  const proof = useProof(after, t.sample, review.size, null, SEED);
  const toggle = <T,>(list: readonly T[], x: T): readonly T[] => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

  const apply = async (): Promise<void> => {
    setBusy(true);
    try {
      await changeFont(font.id, (old) => applyReview(old, review, pick, now()));
      await change((old) => withTaken(old, stored.id, pick));
      const undo = async (): Promise<void> => {
        await changeFont(font.id, (x) => ({ ...font, name: x.name }));
        await change((old) => withTaken(old, stored.id, null));
      };
      notify({ tone: 'info', title: { de: texts.appliedNote.de, en: texts.appliedNote.en }, actions: [{ label: texts.undo, run: () => void undo().catch(report) }] });
    } finally {
      setBusy(false);
    }
  };
  const earlier = file.reviews.slice(1);

  return (
    <div className="cap-test cap-results">
      <div className="cap-stage cap-evidence">
        {plan && stored.lines.length > 0 && <Photo plan={plan} lines={stored.lines} />}
        <figure>
          <h2>{taken || !(on.length + picked.length) ? t.now : t.after}</h2>
          <ProofView proof={proof} color="var(--color-tinte-schwarz)" x={6} y={5} w={Math.max(120, (proof?.w ?? 0) + 14)} h={(proof?.h ?? 6) + 9} pen={0.35} label={`${t.after}: ${t.sample}`} />
        </figure>
      </div>
      <aside className="ui-side">
        <div className="ui-scroll">
          <div>
            <h1>{few ? t.tooFew : sure.length || glyphs.length ? t.different : t.same}</h1>
            <p className="ui-quiet mt-1">{few ? t.tooFewText : sure.length || glyphs.length ? t.measured(review.letters) : t.sameText(review.letters)}</p>
          </div>
          {review.lines.map((l, i) => l.status !== 'scored' && <Notice key={i} tone="warning" title={t.line(i + 1, l.status)} />)}
          {sure.length > 0 && (
            <div className="cap-changes">
              {sure.map((c) => (
                <Switch key={c.kind} checked={on.includes(c.kind)} disabled={!!taken} onChange={() => setOn(toggle(on, c.kind))} hint={c.kind === 'rise' ? t.riseHint : range(c, f, t.range)}>
                  {label(c.label)}
                </Switch>
              ))}
            </div>
          )}
          <Glyphs title={t.letters} list={glyphs.filter((g) => g.kind === 'replace')} {...{ font, picked }} locked={!!taken} onPick={(c) => setPicked(toggle(picked, c))} />
          <Glyphs title={t.fresh} list={glyphs.filter((g) => g.kind === 'add')} {...{ font, picked }} locked={!!taken} onPick={(c) => setPicked(toggle(picked, c))} />
          {earlier.length > 0 && (
            <div className="cap-content">
              <h2>{t.earlier}</h2>
              <ul className="cap-earlier">
                {earlier.map((r) => (
                  <li key={r.id}>
                    <span className="ui-quiet">{f.date(Date.parse(r.at))}</span>
                    <span>{r.review.changes.filter((c) => c.sure).slice(0, 2).map((c) => label(c.label)).join('. ') || t.nothingBig}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <footer>
          {taken || few ? (
            <>
              {taken && <p className="ui-hint">{t.again}</p>}
              <Button size="lg" full onClick={onSheet}>{t.toSheet}</Button>
            </>
          ) : (
            <Button variant="primary" size="lg" full disabled={busy || !(on.length + picked.length)} onClick={() => void apply().catch(report)}>{t.apply}</Button>
          )}
        </footer>
      </aside>
    </div>
  );
}
const SEED = { seed: 5 };

/** Der gemessene Bereich in Worten, in derselben Größe, die auch der Satz darüber nennt. */
function range({ kind, from, low, high }: ProofChange, f: Formatter, say: (a: string, b: string) => string): string | undefined {
  const pair = (v: (x: number) => number, unit: string, digits: number): string => {
    const [a, b] = [v(low), v(high)].sort((x, y) => x - y);
    return say(f.unit(f.number(a!, digits), unit), f.unit(f.number(b!, digits), unit));
  };
  if (kind === 'slant') return pair((x) => Math.abs(x - from), '°', 0);
  if (kind === 'size') return pair((x) => x, 'mm', 1);
  if (kind === 'width' || kind === 'words') return pair((x) => Math.abs(x / from - 1) * 100, '%', 0);
  return undefined;
}

/** Abschnitt 1 des Fotos: Gedrucktes schwarz, eigene Zeilen blau. */
function Photo({ plan, lines }: { plan: ProofPlan; lines: readonly Stroke[][] }) {
  const t = useTexts(texts);
  const [x0, x1] = [plan.lines[0]!.x0 - 4, plan.lines[0]!.x1 + 4];
  const [y0, y1] = [plan.lines[0]!.printed - plan.size - 5, plan.lines.at(-1)!.baseline + 5];
  const printed = useMemo(() => pathData([...plan.ink, ...plan.dashes].filter((s) => s.every(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1))), [plan, x0, x1, y0, y1]);
  const written = useMemo(() => pathData(lines.flat()), [lines]);
  return (
    <figure>
      <h2>{t.photo}</h2>
      <svg className="ui-paper" viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} role="img" aria-label={t.photoAlt}>
        <path className="ui-line" d={printed} stroke="var(--color-tinte-schwarz)" strokeWidth={0.32} />
        <path className="ui-line" d={written} stroke="var(--color-tinte-blau)" strokeWidth={0.42} />
      </svg>
      <figcaption className="cap-key-line">
        <span><i />{t.byPen}</span>
        <span><i data-own="" />{t.byYou}</span>
      </figcaption>
    </figure>
  );
}

function Glyphs({ title, list, font, picked, locked, onPick }: { title: string; list: readonly ProofGlyph[]; font: HandFont; picked: readonly string[]; locked: boolean; onPick: (char: string) => void }) {
  const t = useTexts(texts);
  const [all, setAll] = useState(false);
  const face = useMemo(() => faceOf(font), [font]);
  if (!list.length) return null;
  return (
    <div className="cap-content">
      <h2>{title}</h2>
      <ul className="cap-swaps">
        {(all ? list : list.slice(0, FIRST)).map(({ char, kind, variants }) => {
          const on = picked.includes(char);
          const add = kind === 'add';
          return (
            <li key={char} data-on={on || undefined}>
              {add ? <span className="cap-char">{char}</span> : <One strokes={face.glyphs.get(char)?.[0]?.strokes ?? []} />}
              <Icon name="pfeilR" size={14} />
              <One strokes={variants[0]!.strokes} own />
              <Button size="md" aria-pressed={on} disabled={locked} aria-label={add ? t.addLabel(char) : t.replaceLabel(char)} onClick={() => onPick(char)}>
                {on ? (add ? t.added : t.replaced) : add ? t.add : t.replace}
              </Button>
            </li>
          );
        })}
      </ul>
      {!all && list.length > FIRST && (
        <Button variant="ghost" size="md" className="self-start" onClick={() => setAll(true)}>
          {t.all(list.length)}
        </Button>
      )}
    </div>
  );
}
function One({ strokes, own }: { strokes: readonly Stroke[]; own?: boolean }) {
  const b = bbox(strokes);
  const mid = b ? (b.minX + b.maxX) / 2 : 0;
  return (
    <svg viewBox={`${mid - 800} -1100 1600 1600`} aria-hidden="true" data-own={own || undefined}>
      <path className="ui-line" d={pathData(strokes.map((s) => s.map(([x, y]) => [x, -y])))} strokeWidth={36} />
    </svg>
  );
}
