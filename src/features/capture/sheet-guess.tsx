import { useEffect, useState } from 'react';
import { report } from '../../app/notify.ts';
import { bbox } from '../../engine/geometry.ts';
import { type Guess, pickGuesses } from '../../engine/proof/guess.ts';
import type { HandFont } from '../../engine/types.ts';
import { useTexts } from '../../i18n/index.ts';
import { loadFont } from '../../store/fonts.ts';
import { Button } from '../../ui/button.tsx';
import { Ink } from '../../ui/ink.tsx';
import { Busy, Empty } from '../../ui/status.tsx';
import type { ProofFile } from './sheet-store.ts';
import { texts } from './sheet-texts.ts';

/** Zweimal dasselbe Wort, einmal von Hand, einmal vom Stift. Eine Gesamtnote gibt es nicht. */
export function Guessing({ font, file, onSheet, onResults }: { font: HandFont; file: ProofFile; onSheet: () => void; onResults: () => void }) {
  const t = useTexts(texts);
  const [game, setGame] = useState(1);
  const [rounds, setRounds] = useState<Guess[] | null>(null);
  const latest = file.reviews[0];
  useEffect(() => {
    let live = true;
    // Nach dem Übernehmen zählt die neue Schrift: `loadFont` liest sie frisch.
    loadFont(font.id).then((face) => live && setRounds(face ? pickGuesses([...(latest?.review.words ?? []), ...file.words], face, game) : []), report);
    return () => void (live = false);
  }, [font, file, latest, game]);
  if (!rounds) return <Busy label={t.loading} />;
  if (!rounds.length)
    return (
      <div className="grid h-full place-items-center">
        <Empty text={t.noWords}>
          <Button onClick={onSheet}>{t.toSheet}</Button>
        </Empty>
      </div>
    );
  return <Game key={game} rounds={rounds} results={!!latest} onAgain={() => { setRounds(null); setGame(game + 1); }} onResults={onResults} />;
}

function Game({ rounds, results, onAgain, onResults }: { rounds: readonly Guess[]; results: boolean; onAgain: () => void; onResults: () => void }) {
  const t = useTexts(texts);
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<readonly boolean[]>([]);
  const { text, size, cards, real } = rounds[at]!;
  const answered = answers.length > at;
  const over = answered && at === rounds.length - 1;
  const right = answers.filter(Boolean).length;
  // Beide Karten zeigen denselben Ausschnitt, sonst verriete die Größe das Original.
  const boxes = cards.map((c) => bbox(c)!);
  const w = Math.max(...boxes.map((b) => b.maxX - b.minX)) + size * 1.6;
  const h = Math.max(w * 0.39, Math.max(...boxes.map((b) => b.maxY - b.minY)) + size * 0.8);
  return (
    <div className="cap-guess">
      <div>
        <h1>{t.which}</h1>
        <p className="ui-quiet ui-num mt-1">{t.word(at + 1, rounds.length)}</p>
      </div>
      <div className="cap-cards">
        {([0, 1] as const).map((i) => {
          const b = boxes[i]!;
          const [cx, cy] = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
          return (
            <div key={`${at}${i}`}>
              <button type="button" className="ui-paper" aria-disabled={answered || undefined} data-real={(answered && i === real) || undefined} aria-label={(i ? t.second : t.first)(text)} onClick={() => !answered && setAnswers([...answers, i === real])}>
                <Ink groups={[{ strokes: cards[i], width: size * 0.085, color: 'var(--color-tinte-blau)' }]} pad={0} box={{ minX: cx - w / 2, maxX: cx + w / 2, minY: cy - h / 2, maxY: cy + h / 2 }} />
              </button>
              <span>{answered ? (i === real ? t.yours : t.pens) : '\u00a0'}</span>
            </div>
          );
        })}
      </div>
      <div className="cap-verdict">
        <span className="cap-dots" aria-hidden="true">
          {rounds.map((_, i) => (
            <i key={i} data-is={answers[i] === undefined ? undefined : answers[i] ? 'right' : 'wrong'} />
          ))}
        </span>
        <p aria-live="polite">{over ? `${t.knew(right, rounds.length)} ${right > rounds.length * 0.75 ? (results ? t.look : '') : t.close}` : !answered ? t.tap : answers[at] ? t.right : t.wrong}</p>
        <span className="flex gap-2">
          {over && results && (
            <Button variant="ghost" size="lg" onClick={onResults}>
              {t.review}
            </Button>
          )}
          <Button size="lg" className={answered ? '' : 'invisible'} onClick={() => (over ? onAgain() : setAt(at + 1))}>
            {over ? t.once : t.nextWord}
          </Button>
        </span>
      </div>
    </div>
  );
}
