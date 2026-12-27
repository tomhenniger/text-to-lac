import { useTexts } from '../i18n/index.ts';
import { type Place, placeTexts, texts } from './texts.ts';

const PLACES = Object.keys(placeTexts) as Place[];
const ALIGN = ['start', 'center', 'end'] as const;

/** Neun Felder auf einem Blatt im echten Seitenverhältnis. Pfeiltasten gehen in beide Richtungen. */
export function NineGrid({ value, onChange, ratio }: { value: Place | null; onChange: (place: Place) => void; ratio: number }) {
  const t = useTexts(texts);
  const names = useTexts(placeTexts);
  const at = value ? PLACES.indexOf(value) : 0;
  return (
    <div
      className="ui-nine"
      role="radiogroup"
      aria-label={t.place}
      style={{ aspectRatio: ratio }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = at + step;
        if (next < 0 || next > 8 || (Math.abs(step) === 1 && Math.floor(next / 3) !== Math.floor(at / 3))) return;
        onChange(PLACES[next]!);
        (e.currentTarget.children[next] as HTMLElement).focus();
      }}
    >
      {PLACES.map((p, i) => (
        <button key={p} type="button" role="radio" aria-checked={p === value} aria-label={names[p]} title={names[p]} tabIndex={i === at ? 0 : -1} style={{ justifyItems: ALIGN[i % 3], alignContent: ALIGN[Math.floor(i / 3)] }} onClick={() => onChange(p)}>
          <i />
          <i />
          <i />
        </button>
      ))}
    </div>
  );
}
