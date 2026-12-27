import { type CSSProperties, type ReactNode, useDeferredValue, useEffect, useId, useMemo, useState } from 'react';
import { download } from '../../app/files.ts';
import { report } from '../../app/notify.ts';
import { back, useRoute } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import { coverage } from '../../engine/font/build.ts';
import type { Trial } from '../../engine/font/trial.ts';
import { type Extent, isPrintable } from '../../engine/template/charset.ts';
import { charsOf, createSampleSheets, createSheets, type PaperFormat, sampleArt, sheetArt } from '../../engine/template/sheet.ts';
import { useFormat } from '../../i18n/format.ts';
import { textsOf, useLang, useTexts } from '../../i18n/index.ts';
import { fileName } from '../../store/files.ts';
import { useLibrary } from '../../store/library.ts';
import { setSettings } from '../../store/settings.ts';
import { Button } from '../../ui/button.tsx';
import { OptionList, Segmented } from '../../ui/choice.tsx';
import { Icon } from '../../ui/icon.tsx';
import { useMedia } from '../../ui/media.ts';
import { Select } from '../../ui/menu.tsx';
import { Steps } from '../../ui/parts.tsx';
import { tasks } from '../../workers/client.ts';
import { demoStrips } from './demo.ts';
import { PageView } from './page-art.tsx';
import { ProofView } from './proof.tsx';
import { type Choice, type Session, step } from './session.ts';
import { minutesOf, openOf, slotsOf } from './cells.ts';
import { texts } from './texts.ts';
import { enoughForShort, type Length, loadSample, notePrinted, sampleTextFor } from './sample.ts';

const LADDER = ['minimum', 'basic', 'detailed', 'sample'] as const;
type Rung = (typeof LADDER)[number];
/** Das Minimum steht oben auf derselben Seite wie der Rest; wer nur so weit schreibt, lässt den Rest leer. */
const printed = (choice: Exclude<Choice, 'sample'>): Extent => (choice === 'minimum' ? 'basic' : choice);

/** Wie viel und womit: die Leiter vom Minimum bis zur Textprobe, daneben das Blatt, das dabei herauskommt. */
export default function Choose({ font, choice: asked, text, lang, format }: Session) {
  const t = useTexts(texts);
  const example = textsOf(texts, lang);
  const f = useFormat();
  const ui = useLang();
  const fonts = useLibrary((s) => s.fonts);
  const touch = useMedia('(pointer: coarse)');
  const [medium, setMedium] = useState<'screen' | 'paper' | null>(null);
  const [own, setOwn] = useState(text || null);
  const typed = own ?? example.onlyExample;
  const [busy, setBusy] = useState(false);
  const [length, setLength] = useState<Length>('short');
  const [begun, setBegun] = useState<readonly ('screen' | 'paper')[]>([]);
  const [strips, setStrips] = useState<Partial<Record<Rung, Trial>>>({});
  const id = useId();
  const on = medium ?? (touch ? 'screen' : 'paper');
  const pick = (umfang: Choice): void => step('wahl', { umfang, ...(umfang !== 'text' && { text: null }) }, true);

  useEffect(() => {
    let live = true;
    void demoStrips(lang, example.strip).then((s) => live && setStrips(s), () => undefined);
    return () => void (live = false);
  }, [lang, example.strip]);

  useEffect(() => {
    let live = true;
    const sources = ['screen', 'paper'] as const;
    void Promise.all(sources.map(loadSample)).then((l) => live && setBegun(sources.filter((_, i) => l[i]?.strokes.length)), () => undefined);
    return () => void (live = false);
  }, []);
  const short = enoughForShort(font);
  const sampleLength: Length = short ? length : 'long';
  const letters = f.number([...sampleTextFor(lang, sampleLength)].length);

  const all = useMemo(() => ({ minimum: slotsOf('minimum', lang, ''), basic: slotsOf('basic', lang, ''), detailed: slotsOf('detailed', lang, '') }), [lang]);
  const open = useMemo(() => ({ minimum: openOf(font, 'minimum', lang, ''), basic: openOf(font, 'basic', lang, ''), detailed: openOf(font, 'detailed', lang, '') }), [font, lang]);
  // Ohne eigene Wahl steht die erste Stufe bereit, auf der noch etwas fehlt.
  const chosen = useRoute((r) => 'umfang' in r.params);
  const choice: Choice = chosen ? asked : ((['minimum', 'basic', 'detailed'] as const).find((c) => open[c].length) ?? 'sample');
  const needed = useMemo(() => openOf(font, 'text', lang, typed), [font, lang, typed]);
  const unprintable = needed.filter((x) => !isPrintable(x.key)).map((x) => x.key);

  const rungs = LADDER.map((value) => {
    if (value === 'sample') return { value, label: t.sample, count: Math.ceil([...sampleTextFor(lang, sampleLength)].length / 100), left: 1, lines: [short ? t.sampleShort : t.sampleText] };
    const left = open[value].length;
    const extra = all.basic.length - all.minimum.length;
    const about = value === 'minimum' ? t.minimumText(all.minimum.length, lang === 'de') : value === 'basic' ? t.basicText(extra) : t.detailedText(example.joins);
    const have = all[value].length - left;
    return { value, label: t[value], count: minutesOf(open[value]), left, lines: [about, ...(font && have && left ? [t.some(have, all[value].length)] : [])] };
  });

  const tasksLeft = choice === 'sample' ? 1 : choice === 'text' ? needed.length : open[choice].length;
  const begin = async (): Promise<void> => {
    if (on === 'screen') return step(choice === 'sample' ? 'textprobe' : 'schreiben', { umfang: choice, format, ...(choice === 'text' && { text: typed }), laenge: choice === 'sample' && sampleLength === 'short' ? 'kurz' : null });
    setBusy(true);
    try {
      const pdf = choice === 'sample' ? await tasks.run('sampleTemplate', { text: sampleTextFor(lang, sampleLength), lang, format, pages: sampleLength === 'short' ? 1 : 2 }) : await tasks.run('template', { extent: printed(choice), lang, format, positions: false, ...(font && { have: coverage(font) }), ...(choice === 'text' && { text: needed.map((x) => x.key).join('') }) });
      if (choice === 'sample') await notePrinted(lang, sampleLength);
      download(new Blob([pdf], { type: 'application/pdf' }), fileName(choice === 'sample' ? t.sampleFile : t.sheetFile, 'pdf'));
      step('papier', { umfang: choice, format, geladen: '1' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <WizardFrame
      className="cap-choose"
      middle={<Steps steps={t.steps.split('|')} current={0} />}
      leave={{ label: t.cancel, run: back }}
      foot={
        <>
          <span className="ui-quiet ui-wide">{t.how}</span>
          <Segmented
            size="lg"
            label={t.how}
            value={on}
            onChange={setMedium}
            options={[
              { value: 'screen', label: t.screen, icon: 'tablet' },
              { value: 'paper', label: t.paper, icon: 'blatt' },
            ]}
          />
          <span className="ui-end">
            {on === 'paper' && (
              <Button variant="ghost" size="lg" onClick={() => step('papier', { umfang: choice, format, geladen: null })}>
                {t.haveSheets}
              </Button>
            )}
            <Button variant="primary" size="lg" disabled={busy || !tasksLeft || (on === 'paper' && choice === 'text' && unprintable.length === needed.length)} onClick={() => void begin().catch(report)}>
              {busy ? t.making : on === 'paper' ? t.getSheets : t.start}
            </Button>
          </span>
        </>
      }
    >
      <div className="cap-choice">
        <div className="cap-list">
          <h1>{t.howMuch}</h1>
          <p className="ui-quiet">{t.anytime}</p>
          <div className="cap-for">
            {fonts.length > 0 && <Select label={t.forFont} size="md" lead={<Icon name="handschrift" size={18} />} value={font?.id ?? ''} onChange={(v) => step('wahl', { font: v || null }, true)} options={[{ value: '', label: t.newFont }, ...fonts.map((x) => ({ value: x.id, label: x.name }))]} />}
            <Select label={t.written} size="md" lead={<Icon name="sprache" size={18} />} value={lang} onChange={(writingLang) => setSettings({ writingLang })} options={[{ value: 'de', label: t.german }, { value: 'en', label: t.english }]} />
            {fonts.length > 0 && (
              <Button variant="ghost" size="md" onClick={() => step('schriften')}>
                {t.manage}
              </Button>
            )}
          </div>
          <OptionList label={t.extent} className="cap-ladder" value={choice as Rung} onChange={pick} options={rungs}>
            {(o) => (
              <Row value={o.value} choice={choice}>
                <span className="cap-time">
                  <b className="ui-num">{o.left ? `${o.value === 'sample' ? '+' : ''}${f.number(o.count)}` : <Icon name="haken" size={20} />}</b>
                  <span>{o.left ? t.minute(o.count) : t.finished}</span>
                </span>
                <span className="cap-track" />
                <span className="cap-what">
                  <strong>{o.label}</strong>
                  {o.lines.map((x) => (
                    <span key={x}>{x}</span>
                  ))}
                </span>
                <ProofView proof={strips[o.value] ?? null} x={4} y={3.5} w={(strips[o.value]?.w ?? 78) + 8} h={16} pen={0.62} label={t.stripLabel(example.strip)} className="cap-strip" />
              </Row>
            )}
          </OptionList>
          <div className="cap-only" data-on={choice === 'text' || undefined} onClick={() => pick('text')}>
            <span className="cap-time">
              <b className="ui-num">{needed.length ? f.number(minutesOf(needed)) : <Icon name="haken" size={20} />}</b>
              <span>{needed.length ? t.minute(minutesOf(needed)) : t.finished}</span>
            </span>
            <label className="cap-what" htmlFor={id}>
              <strong>{t.only}</strong>
              <span>{t.onlyText}</span>
            </label>
            <span className="ui-field cap-input" data-size="md">
              <input id={id} value={typed} maxLength={60} aria-label={t.onlyLabel} onChange={(e) => { setOwn(e.target.value); if (choice !== 'text') pick('text'); }} />
            </span>
            <span className="cap-chars" aria-live="polite">
              {charsOf(typed).map((c) => (
                <i key={c} data-have={needed.some((x) => x.key === c) ? undefined : ''}>
                  {c}
                </i>
              ))}
              <span className="ui-quiet">{needed.length || !charsOf(typed).length ? t.chars(needed.length) : t.charsDone}</span>
              {on === 'paper' && unprintable.length > 0 && <span className="ui-quiet">{t.unprintable(new Intl.ListFormat(ui).format(unprintable))}</span>}
            </span>
          </div>
        </div>
        <Preview {...{ font, choice, lang, format }} text={typed} paper={on === 'paper'} length={sampleLength}>
          {choice === 'sample' && short && <Segmented label={t.length} size="md" value={length} onChange={setLength} options={[{ value: 'short', label: t.shortText }, { value: 'long', label: t.longText }]} />}
          {choice === 'sample' && <p className="ui-hint">{t.letters(letters)}</p>}
          {choice === 'sample' && begun.map((source) => (
            <Button key={source} variant="ghost" size="md" onClick={() => step('zuordnen', { quelle: source })}>
              {source === 'paper' ? t.resumePaper : t.resumeScreen}
            </Button>
          ))}
        </Preview>
      </div>
    </WizardFrame>
  );
}

const Row = ({ value, choice, children }: { value: Rung; choice: Choice; children: ReactNode }) => {
  const [at, i] = [LADDER.indexOf(choice as Rung), LADDER.indexOf(value)];
  return (
    <span className="cap-rung" data-in={i <= at || undefined} data-top={i === at || undefined} style={{ '--i': i } as CSSProperties}>
      {children}
    </span>
  );
};

function Preview({ font, choice, text, lang, format, paper, length, children }: Pick<Session, 'font' | 'choice' | 'text' | 'lang' | 'format'> & { paper: boolean; length: Length; children: ReactNode }) {
  const t = useTexts(texts);
  const wanted = useDeferredValue(text);
  const pages = useMemo(() => {
    if (choice === 'sample') return createSampleSheets(lang, format, length === 'short' ? 1 : 2);
    try {
      return createSheets({ extent: printed(choice), lang, format, positions: false, ...(font && { have: coverage(font) }), text: choice === 'text' ? openOf(font, 'text', lang, wanted).map((x) => x.key).join('') : '' });
    } catch {
      return [];
    }
  }, [font, choice, wanted, lang, format, length]);
  const [first] = pages;
  const count = pages.reduce((n, p) => n + p.cells.length, 0);
  const art = useMemo(() => first && (choice === 'sample' ? sampleArt(first, pages.length) : sheetArt(first, pages.length)), [first, pages, choice]);
  const name = t.formatName(format);
  return (
    <aside className="cap-preview">
      {art ? (
        <figure>
          <div className="cap-stack" data-many={pages.length > 1 || undefined}>
            <PageView art={art} label={choice === 'sample' ? t.sampleAlt : t.sheetAlt(count)} />
          </div>
          <figcaption>{choice === 'sample' ? t.captionSample(pages.length) : choice === 'text' ? t.captionText : choice === 'minimum' && pages.length === 1 ? t.captionMinimum(name) : pages.length === 1 ? t.captionOne(count, name) : t.captionMany(pages.length, count)}</figcaption>
        </figure>
      ) : (
        <p className="ui-quiet">{t.captionNone}</p>
      )}
      {children}
      {paper && <Segmented label={t.format} size="md" value={format} onChange={(v: PaperFormat) => step('wahl', { format: v }, true)} options={(['A4', 'Letter'] as const).map((value) => ({ value, label: t.formatName(value) }))} />}
    </aside>
  );
}
