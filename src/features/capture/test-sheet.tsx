import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { pickFiles } from '../../app/files.ts';
import { errorLabel, notify, report } from '../../app/notify.ts';
import { PHOTO_TYPES, isPhoto, takePhoto, useDrop } from '../../app/photo.ts';
import { go, useRoute } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import { START_FONTS } from '../../engine/align/types.ts';
import { PEN_PRESETS, penFrom, penId, penLabel } from '../../engine/pens.ts';
import { timeline } from '../../engine/plot/timeline.ts';
import type { ProofSheet } from '../../engine/proof/sheet.ts';
import type { Label, Pen, Stroke } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { openDoc } from '../../store/editor.ts';
import { newId, now } from '../../store/ids.ts';
import { saveDoc } from '../../store/library.ts';
import { setSettings } from '../../store/settings.ts';
import { ACTUAL } from '../../ui/canvas/index.ts';
import { Button } from '../../ui/button.tsx';
import { Segmented } from '../../ui/choice.tsx';
import { pathData, Wordmark } from '../../ui/ink.tsx';
import { useMedia } from '../../ui/media.ts';
import { Select } from '../../ui/menu.tsx';
import { Zoomer } from '../../ui/parts.tsx';
import { Busy, Notice, Progress } from '../../ui/status.tsx';
import { sampling } from '../../workers/client.ts';
import { useSize } from './parts.tsx';
import { type Session, step } from './session.ts';
import { changeProof, loadProof, type ProofFile, withPlan, withReview } from './sheet-store.ts';
import { Guessing } from './sheet-guess.tsx';
import { Results } from './sheet-results.tsx';
import { texts } from './sheet-texts.ts';

type Part = 'blatt' | 'auswertung' | 'raten';
const show = (teil: Part): void => step('pruefblatt', { teil: teil === 'blatt' ? null : teil }, true);
/** Immer derselbe Startwert: Nur so lassen sich zwei Fassungen der Schrift Blatt für Blatt vergleichen. */
const SEED = 4711;
/** Dunkel und fein genug, damit das Foto Druck und Hand trennt. */
const PENS: readonly Pen[] = PEN_PRESETS.filter((p) => (p.kind === 'fine' || p.kind === 'gel') && p.width <= 0.7).flatMap((p) => ['#000000', '#19237e', '#304fff'].filter((hex) => p.colors.some((c) => c.hex === hex)).map((hex) => penFrom(p, hex)));

/** Der Tag vor Ort, nicht der in Greenwich. */
const today = (): string => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v) => String(v).padStart(2, '0')).join('-');
};

/** Prüfblatt: vom Stift schreiben lassen, selbst darunter schreiben, Foto auswerten, übernehmen. */
export default function TestSheet({ font: own, lang, format }: Session) {
  const font = own!;
  const t = useTexts(texts);
  const raw = useRoute((s) => s.params.teil);
  const part: Part = raw === 'auswertung' || raw === 'raten' ? raw : 'blatt';
  const [file, setFile] = useState<ProofFile | null>(null);
  useEffect(() => {
    let live = true;
    loadProof(font.id).then((f) => live && setFile(f), report);
    return () => void (live = false);
  }, [font.id]);
  const change = async (f: (old: ProofFile) => ProofFile): Promise<void> => setFile(await changeProof(font.id, f));

  return (
    <WizardFrame
      className={part === 'raten' ? 'cap-proofing cap-solo' : 'cap-proofing'}
      start={
        <>
          <Button variant="ghost" size="lg" icon="pfeilL" className="ui-back" onClick={() => step('pruefen', { teil: null })}>
            {t.back}
          </Button>
          <span className="ui-rule ui-wide" />
          <span className="ui-wide">
            <Wordmark height={26} width={1.7} />
          </span>
        </>
      }
      middle={
        <Segmented
          size="md"
          label={t.view}
          value={part}
          onChange={show}
          options={[
            { value: 'blatt', label: t.sheet },
            { value: 'auswertung', label: t.review },
            { value: 'raten', label: t.guess },
          ]}
        />
      }
    >
      {!file ? (
        <Busy label={t.loading} />
      ) : part === 'blatt' ? (
        <SheetPart {...{ font, lang, format, file, change }} />
      ) : part === 'auswertung' ? (
        <Results {...{ font, file, change }} onSheet={() => show('blatt')} />
      ) : (
        <Guessing font={font} file={file} onSheet={() => show('blatt')} onResults={() => show('auswertung')} />
      )}
    </WizardFrame>
  );
}

type Reading = { kind: 'idle' } | { kind: 'running'; done: number } | { kind: 'failed'; label: Label };

function SheetPart({ font, lang, format, file, change }: Pick<Session, 'lang' | 'format'> & { font: NonNullable<Session['font']>; file: ProofFile; change: (f: (old: ProofFile) => ProofFile) => Promise<void> }) {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const touch = useMedia('(pointer: coarse)');
  const pen = PENS.find((p) => file.pen && penId(p) === penId(file.pen)) ?? PENS[0]!;
  const date = today();
  const [made, setMade] = useState<{ key: string; sheet: ProofSheet } | { key: string; error: Label } | null>(null);
  const [reading, setReading] = useState<Reading>({ kind: 'idle' });
  const stop = useRef<AbortController>(null);
  const key = `${penId(pen)}/${lang}/${format}/${font.updatedAt}`;

  useEffect(() => {
    let live = true;
    sampling.run('proofSheet', { fontId: font.id, lang, format, seed: SEED, pen, date }, { key: 'blatt' }).then(
      (sheet) => live && setMade({ key, sheet }),
      (e: unknown) => live && setMade({ key, error: errorLabel(e) }),
    );
    return () => void (live = false);
  }, [key, font.id, lang, format, pen, date]);
  useEffect(() => () => stop.current?.abort(), []);
  const sheet = made && 'sheet' in made ? made.sheet : null;
  const ready = made?.key === key;

  const strokes = useMemo(() => (sheet ? inkOf(sheet) : []), [sheet]);
  const time = useMemo(() => (strokes.length ? timeline([{ layerId: 'blatt', name: '', color: pen.color, penWidth: pen.width, process: 'draw', strokes }]) : null), [strokes, pen]);

  const save = async (): Promise<void> => {
    if (!sheet) return;
    await change((old) => withPlan(old, sheet.plan));
    // Dasselbe Blatt behält seine Kennung und damit auch sein Projekt.
    await saveDoc(sheet.doc);
    await openDoc(sheet.doc);
    go('export');
  };
  const read = async (photo: File): Promise<void> => {
    const own = new AbortController();
    stop.current = own;
    setReading({ kind: 'running', done: 0 });
    try {
      const { plan, lines, review } = await sampling.run('proofReview', { file: photo, plans: file.plans, fonts: START_FONTS }, { signal: own.signal, onProgress: (done) => setReading({ kind: 'running', done }) });
      await change((old) => withReview(old, { id: newId(), at: now(), plan, lines, review, taken: null }));
      show('auswertung');
    } catch (e) {
      setReading(own.signal.aborted ? { kind: 'idle' } : { kind: 'failed', label: errorLabel(e) });
    }
  };
  const over = useDrop((files) => {
    const photo = files.find(isPhoto);
    if (!photo || reading.kind === 'running') return;
    if (file.plans.length) void read(photo);
    else notify({ tone: 'info', title: { de: texts.noPlan.de, en: texts.noPlan.en } });
  });
  const choose = async (): Promise<void> => {
    const photo = touch ? await takePhoto() : (await pickFiles(PHOTO_TYPES, false))[0];
    if (photo) await read(photo);
  };

  return (
    <div className="cap-test" data-over={over || undefined}>
      {sheet ? <Paper sheet={sheet} strokes={strokes} busy={!ready} label={t.alt} /> : <div className="cap-stage">{made && 'error' in made ? <Notice title={label(made.error)} /> : <Busy label={t.making} />}</div>}
      <aside className="ui-side">
        <div className="ui-scroll">
          {reading.kind === 'running' ? (
            <div className="cap-reading">
              <h1>{t.reading}</h1>
              <p className="ui-quiet">{t.readingText}</p>
              <Progress label={t.reading} value={reading.done} />
              <Button size="md" className="self-start" onClick={() => stop.current?.abort()}>
                {t.stop}
              </Button>
            </div>
          ) : (
            <>
              <div>
                <h1>{t.title}</h1>
                <p className="ui-quiet mt-1">{t.intro}</p>
              </div>
              {reading.kind === 'failed' && <Notice title={t.failed}>{label(reading.label)}</Notice>}
              <div className="cap-two">
                <Labelled text={t.paper}>
                  <Select label={t.paper} value={format} onChange={(v) => step('pruefblatt', { format: v }, true)} options={[{ value: 'A4', label: t.a4 }, { value: 'Letter', label: t.letter }]} />
                </Labelled>
                <Labelled text={t.language}>
                  <Select label={t.language} value={lang} onChange={(writingLang) => setSettings({ writingLang })} options={[{ value: 'de', label: t.german }, { value: 'en', label: t.english }]} />
                </Labelled>
              </div>
              <Labelled text={t.pen}>
                <Select
                  label={t.pen}
                  lead={<i className="cap-ink" style={{ background: pen.color }} />}
                  value={penId(pen)}
                  onChange={(v) => void change((old) => ({ ...old, pen: PENS.find((p) => penId(p) === v)! })).catch(report)}
                  options={PENS.map((p) => ({ value: penId(p), label: label(penLabel(p)) }))}
                />
              </Labelled>
              {sheet && !sheet.readable && <Notice tone="warning" title={t.unreadable} />}
              {sheet && sheet.missing.length > 0 && <p className="ui-hint">{t.missing(sheet.missing.join(' '))}</p>}
              <div className="cap-content">
                <h2>{t.contents}</h2>
                <ol>
                  {t.parts.split('|').map((x, i) => (
                    <li key={x}>
                      <span className="ui-quiet ui-num">{i + 1}</span>
                      <span>{x}</span>
                      <span className="ui-hint">{t.about.split('|')[i]}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}
        </div>
        <footer>
          <p className="ui-hint ui-num flex justify-between">
            <span>{time ? t.numbers(f.meters(time.drawLength)) : '\u00a0'}</span>
            <span>{time && f.aboutDuration(time.duration)}</span>
          </p>
          <Button variant="primary" size="lg" full disabled={!sheet || !ready || reading.kind === 'running'} onClick={() => void save().catch(report)}>
            {t.export}
          </Button>
          <Button size="lg" full icon="kamera" disabled={!file.plans.length || reading.kind === 'running'} onClick={() => void choose().catch(report)}>
            {t.read}
          </Button>
          <p className="ui-hint">{file.plans.length ? t.privacy : t.noPlan}</p>
        </footer>
      </aside>
    </div>
  );
}

const Labelled = ({ text, children }: { text: string; children: ReactNode }) => (
  <div className="min-w-0">
    <span className="cap-label" aria-hidden="true">
      {text}
    </span>
    {children}
  </div>
);

const inkOf = (s: ProofSheet): Stroke[] => s.doc.layers.flatMap((l) => (l.type === 'path' ? l.paths.flatMap((p) => (p.kind === 'line' ? [p.points] : [])) : []));

function Paper({ sheet, strokes, busy, label }: { sheet: ProofSheet; strokes: readonly Stroke[]; busy: boolean; label: string }) {
  const [{ w, h }, ref] = useSize();
  const [zoom, setZoom] = useState<number | null>(null);
  const { plan } = sheet;
  const d = useMemo(() => pathData(strokes), [strokes]);
  const fit = Math.max(0.1, Math.min(w / (plan.w * ACTUAL), h / (plan.h * ACTUAL)));
  const at = zoom ?? fit;
  const turn = (by: number): void => setZoom(Math.max(fit * 0.6, Math.min(4, at * by)));
  return (
    <div className="cap-stage">
      <div className="cap-view" ref={ref} tabIndex={zoom && zoom > fit ? 0 : undefined}>
        {w > 0 && (
          <svg className="ui-paper" role="img" aria-label={label} data-busy={busy || undefined} viewBox={`0 0 ${plan.w} ${plan.h}`} style={{ width: plan.w * ACTUAL * at, height: plan.h * ACTUAL * at }}>
            <path className="ui-line" d={d} stroke={sheet.doc.layers[0]!.pen.color} strokeWidth={plan.penWidth} />
          </svg>
        )}
      </div>
      <Zoomer zoom={at} onIn={() => turn(1.25)} onOut={() => turn(0.8)} onFit={() => setZoom(null)} />
    </div>
  );
}
