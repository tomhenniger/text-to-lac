import './plate.css';
import { useId, useMemo, useState } from 'react';
import { download } from '../../app/files.ts';
import { errorLabel, notify, report } from '../../app/notify.ts';
import { back, go, useRoute } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import { calibrationSheet, crossAt, measuredOffset } from '../../engine/calibration.ts';
import { NO_OFFSET, type Offset } from '../../engine/output/guard.ts';
import { newPaper } from '../../engine/papers.ts';
import { placePaper } from '../../engine/place.ts';
import type { Label, Lang, Paper } from '../../engine/types.ts';
import { formatOf, useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { now } from '../../store/ids.ts';
import { activePrinter, printerOffset, putPrinter, usePrinters } from '../../store/printers.ts';
import { useSettings } from '../../store/settings.ts';
import { Button } from '../../ui/button.tsx';
import { Field } from '../../ui/field.tsx';
import { Steps } from '../../ui/parts.tsx';
import { tasks } from '../../workers/client.ts';
import { texts } from './calibrate-texts.ts';

const STEPS = ['anlegen', 'zeichnen', 'messen'] as const;
type Step = (typeof STEPS)[number];
const goStep = (schritt: Step): void => go('einmessen', { schritt });

/** Verschiebung in Worten, etwa „0,8 mm nach links und 0,6 mm nach oben“. Null, wenn sie nicht der Rede wert ist. */
function words(lang: Lang, { dx, dy }: Offset): string | null {
  const f = formatOf(lang);
  const part = (v: number, yes: Label, no: Label): string[] => (Math.abs(v) < 0.05 ? [] : [`${f.unit(f.number(Math.abs(v), 1), 'mm')} ${(v > 0 ? yes : no)[lang]}`]);
  const all = [...part(dx, texts.right, texts.left), ...part(dy, texts.down, texts.up)];
  return all.length ? all.join(` ${texts.and[lang]} `) : null;
}

/** Lage einmessen: Blatt an die Ecke legen, Kreuz zeichnen lassen, zwei Abstände ablesen. */
export default function Calibrate() {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const lang = useSettings((s) => s.lang);
  const letter = useSettings((s) => s.writingLang) === 'en';
  const printer = usePrinters(activePrinter);
  const raw = useRoute((s) => s.params.schritt);
  const step: Step = STEPS.find((s) => s === raw) ?? 'anlegen';
  const at = STEPS.indexOf(step);
  const paper = useMemo(() => placePaper(newPaper(letter ? 'HalfLetterL' : 'A5L'), { h: 'start', v: 'end' }), [letter]);
  const [x, y] = crossAt(paper);
  const [left, setLeft] = useState('');
  const [top, setTop] = useState('');
  const [busy, setBusy] = useState(false);
  const measured = { left: f.parse(left), top: f.parse(top) };
  const next = useMemo((): { offset: Offset } | { error: Label } | null => {
    if (measured.left === null || measured.top === null) return null;
    try {
      return { offset: measuredOffset(paper, { left: measured.left, top: measured.top }, printer.offset) };
    } catch (e) {
      return { error: errorLabel(e) };
    }
  }, [measured.left, measured.top, paper, printer.offset]);
  const by = next && 'offset' in next ? { dx: next.offset.dx - printer.offset.dx, dy: next.offset.dy - printer.offset.dy } : null;

  const cross = async (): Promise<void> => {
    setBusy(true);
    try {
      const lac = await tasks.run('lac', { groups: calibrationSheet(paper, { color: '#1a1a1a', width: 0.5 }), offset: printerOffset() });
      download(new Blob([lac]), `${t.file}.lac`);
      goStep('messen');
    } finally {
      setBusy(false);
    }
  };
  const put = async (offset: Offset, title: { de: string; en: string }): Promise<void> => {
    const old = activePrinter();
    await putPrinter({ ...old, offset, measuredAt: offset === NO_OFFSET ? null : now() });
    notify({ tone: 'info', title, actions: [{ label: texts.undo, run: () => void putPrinter(old).catch(report) }] });
  };
  const take = async (): Promise<void> => {
    if (!next || !('offset' in next)) return;
    await put(next.offset, { de: texts.taken.de, en: texts.taken.en });
    back();
  };
  const known = words(lang, printer.offset);

  return (
    <WizardFrame className="cal" middle={<Steps steps={t.steps.split('|')} current={at} />} leave={{ label: t.cancel, run: () => go('') }}>
      <div className="cal-body">
        <figure>
          <Drawing paper={paper} step={step} left={measured.left ?? x} top={measured.top ?? y} label={t.pictures.split('|')[at]!} />
          <figcaption className="ui-hint">{t.corner}</figcaption>
        </figure>
        <aside className="ui-side">
          <div className="ui-scroll">
            {step === 'anlegen' && (
              <>
                <h1>{t.place}</h1>
                <p>{t.placeText(label(letter ? texts.half : texts.a5))}</p>
                <p className="ui-quiet">{t.why}</p>
                {printer.measuredAt && (
                  <div className="cal-known">
                    <span className="font-medium">{t.last(f.date(Date.parse(printer.measuredAt)))}</span>
                    <p className="ui-hint">{known ? t.now(known) : t.nowNone}</p>
                    <Button variant="ghost" size="md" onClick={() => void put(NO_OFFSET, { de: texts.cleared.de, en: texts.cleared.en }).catch(report)}>
                      {t.reset}
                    </Button>
                  </div>
                )}
              </>
            )}
            {step === 'zeichnen' && (
              <>
                <h1>{t.draw}</h1>
                <ol className="cal-how">
                  {t.drawSteps.split('|').map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
                <Button variant="ghost" size="md" onClick={() => goStep('messen')}>
                  {t.drawn}
                </Button>
              </>
            )}
            {step === 'messen' && (
              <>
                <h1>{t.measure}</h1>
                <p>{t.measureText(f.number(x, 0), f.number(y, 0))}</p>
                <div>
                  <Value n={1} label={t.fromLeft} value={left} hint={f.number(x, 0)} onChange={setLeft} />
                  <Value n={2} label={t.fromTop} value={top} hint={f.number(y, 0)} onChange={setTop} />
                </div>
                <div className="cal-result" aria-live="polite">
                  {next && 'error' in next ? (
                    <p className="ui-error">{label(next.error)}</p>
                  ) : (
                    by && (
                      <>
                        <span className="font-medium">{words(lang, by) ? t.moves(words(lang, by)!) : t.fits}</span>
                        <p className="ui-hint">{t.scope}</p>
                      </>
                    )
                  )}
                </div>
                <Button variant="ghost" size="md" icon="wiederholen" onClick={() => goStep('zeichnen')}>
                  {t.again}
                </Button>
              </>
            )}
          </div>
          <footer>
            {step === 'anlegen' && (
              <Button variant="primary" size="lg" full onClick={() => goStep('zeichnen')}>
                {t.lies}
              </Button>
            )}
            {step === 'zeichnen' && (
              <Button variant="primary" size="lg" full icon="runterladen" disabled={busy} onClick={() => void cross().catch(report)}>
                {t.load}
              </Button>
            )}
            {step === 'messen' && (
              <Button variant="primary" size="lg" full disabled={!by} onClick={() => void take().catch(report)}>
                {t.take}
              </Button>
            )}
          </footer>
        </aside>
      </div>
    </WizardFrame>
  );
}

function Value({ n, label, value, hint, onChange }: { n: number; label: string; value: string; hint: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="cal-value">
      <span className="cal-nr" aria-hidden="true">
        {n}
      </span>
      <label htmlFor={id}>{label}</label>
      <Field id={id} inputMode="decimal" value={value} placeholder={hint} end="mm" onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const TICKS = (n: number, across: boolean): string => range(n + 1).map((i) => { const h = i % 10 === 0 ? 5.5 : i % 5 === 0 ? 4 : 2.6; return across ? `M${i} 0v${h}` : `M0 ${i}h${h}`; }).join('');

/** Blatt an der Ecke der Matte, mit Kreuz und angelegten Linealen. */
function Drawing({ paper: { w, h }, step, left, top, label }: { paper: Paper; step: Step; left: number; top: number; label: string }) {
  const f = useFormat();
  const [x, y] = [Math.min(w - 8, Math.max(8, left)), Math.min(h - 8, Math.max(8, top))];
  const ruler = (n: number, across: boolean): React.ReactNode => (
    <>
      <rect className="cal-wood" x={across ? -3 : 0} y={across ? 0 : -3} width={across ? n + 6 : 13} height={across ? 13 : n + 6} rx={0.8} />
      <path className="cal-ticks" d={TICKS(n, across)} />
      {range(n / 10).map((i) => (
        <text key={i} className="cal-digits" x={across ? (i + 1) * 10 : 8} y={across ? 9.3 : (i + 1) * 10 + 1.2} textAnchor="middle">
          {f.number(i + 1, 0)}
        </text>
      ))}
    </>
  );
  return (
    <svg className="cal-sheet" viewBox={`-30 -14 ${w + 52} ${h + 42}`} role="img" aria-label={label}>
      <path className="cal-mat" d={range(Math.ceil((w + 52) / 10)).map((i) => `M${-30 + i * 10} -14V${h + 28}`).join('') + range(Math.floor((h + 28 - ((h % 10) - 10)) / 10) + 1).map((i) => `M-30 ${(h % 10) - 10 + i * 10}H${w + 22}`).join('')} />
      <rect className="cal-paper" width={w} height={h} data-step={step} />
      <path className="cal-angle" d={`M-1.2 ${h - 34}V${h + 1.2}H34`} />
      {step === 'anlegen' && <path className="cal-arrow" d={`M${w * 0.42} ${h * 0.42}L${w * 0.17} ${h * 0.75}m0 -13v13h13`} />}
      {step !== 'anlegen' && <path className="cal-cross" d={`M${x - 8} ${y}h16M${x} ${y - 8}v16`} pathLength={1} data-draw={step === 'zeichnen' || undefined} />}
      {step === 'messen' && (
        <>
          <g transform={`translate(0 ${y + 14})`}>{ruler(60, true)}</g>
          <g transform={`translate(${x + 24} 0)`}>{ruler(80, false)}</g>
          <path className="cal-span" d={`M0 ${y + 34}H${x}M0 ${y + 31}v6M${x} ${y + 37}V${y + 11}M${x + 42} 0V${y}M${x + 39} 0h6M${x + 11} ${y}H${x + 45}`} />
          {[[x / 2, y + 34], [x + 42, y / 2]].map(([cx, cy], i) => (
            <g key={i} transform={`translate(${cx} ${cy})`}>
              <circle className="cal-dot" r={5} />
              <text className="cal-dot-text" y={2.2} textAnchor="middle">
                {i + 1}
              </text>
            </g>
          ))}
        </>
      )}
    </svg>
  );
}
