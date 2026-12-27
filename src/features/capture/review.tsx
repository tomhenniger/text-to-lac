import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { download, newDocument } from '../../app/files.ts';
import { textContent } from '../../app/insert.ts';
import { addLayers, margin, newLayer } from '../../app/layers.ts';
import { report } from '../../app/notify.ts';
import { go, showSheet } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import { captureGlyph, dropGlyph, joinTouching, openTasks, putGlyph } from '../../engine/font/build.ts';
import { LSB } from '../../engine/font/face.ts';
import { nextStep } from '../../engine/font/next.ts';
import { bbox } from '../../engine/geometry.ts';
import { slotList } from '../../engine/template/charset.ts';
import type { Glyph, HandFont, Lang, Point, Stroke } from '../../engine/types.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { useEditor } from '../../store/editor.ts';
import { fileName, fontFile } from '../../store/files.ts';
import { newId, now } from '../../store/ids.ts';
import { changeFont } from '../../store/library.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { announce } from '../../ui/context.tsx';
import { Field } from '../../ui/field.tsx';
import { pathData } from '../../ui/ink.tsx';
import { Dialog } from '../../ui/overlay.tsx';
import { Steps } from '../../ui/parts.tsx';
import { loadNotes, type Note, saveNotes } from './notes.ts';
import { Pad, padOffset } from './pad.tsx';
import { ProofView, useProof } from './proof.tsx';
import { texts } from './review-texts.ts';
import { type Session, step } from './session.ts';
import { texts as frame } from './texts.ts';

type Filled = { origin: 'derived' | 'borrowed'; strokes: Stroke[]; advance: number };
/** Dieselbe Ablage für alle: Striche in Font-Einheiten, waagerecht mittig, Grundlinie auf `base`. */
const placed = (strokes: readonly Stroke[], w: number, base: number, cap: number): string => {
  const b = bbox(strokes);
  if (!b) return '';
  const k = Math.min(cap / 700, (w - 8) / Math.max(1, b.maxX - b.minX));
  const dx = (w - (b.maxX - b.minX) * k) / 2 - b.minX * k;
  return pathData(strokes.map((s) => s.map(([x, y]): Point => [x * k + dx, base - y * k])));
};

const sections = (lang: Lang, own: ReadonlySet<string>): Record<'lower' | 'upper' | 'other' | 'joined', string[]> => {
  const all = [...new Set([...slotList('basic', lang).map((s) => s.key), ...own])];
  const single = all.filter((k) => [...k].length === 1);
  const sort = (l: string[]): string[] => l.sort((a, b) => Number(a > '~') - Number(b > '~') || a.localeCompare(b, lang));
  return { lower: sort(single.filter((k) => /\p{Ll}/u.test(k))), upper: sort(single.filter((k) => /\p{Lu}/u.test(k))), other: single.filter((k) => !/\p{L}/u.test(k)), joined: all.filter((k) => [...k].length > 1) };
};

/** Prüfen: was gelesen ist, was ergänzt ist und was Hilfe braucht. Jede Änderung gilt sofort. */
export default function Review({ font: maybe, lang, choice }: Session) {
  const font = maybe!;
  const t = useTexts(texts);
  const f = useTexts(frame);
  const label = useLabel();
  const [notes, setNotes] = useState<readonly Note[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [form, setForm] = useState(0);
  const [pad, setPad] = useState<'new' | 'edit' | 'more' | null>(null);
  const [past, setPast] = useState<readonly { key: string; variants: readonly Glyph[]; notes: readonly Note[] }[]>([]);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    void loadNotes(font.id).then((n) => live && setNotes(n), report);
    return () => void (live = false);
  }, [font.id]);

  const proof = useProof(font, text || t.proof, 6, 128, PROOF);
  const own = useMemo(() => new Map(font.glyphs.filter((g) => g.variants.length).map((g) => [g.key, g.variants])), [font]);
  const filled = useMemo(() => new Map<string, Filled>((proof?.filled ?? []).filter((x) => !own.has(x.key)).map((x) => [x.key, x])), [proof, own]);
  const groups = useMemo(() => sections(lang, new Set(own.keys())), [lang, own]);
  const flags = notes.filter((n) => own.get(n.key)?.some((v) => v.id === n.id));
  const flagged = new Set(flags.map((n) => n.key));
  const missing = openTasks(font, 'minimum', lang, false).length;
  const next = useMemo(() => nextStep(font, lang), [font, lang]);

  const key = picked ?? flags[0]?.key ?? groups.lower[0]!;
  const variants = own.get(key) ?? [];
  const at = picked === null && flags[0] ? Math.max(0, variants.findIndex((v) => v.id === flags[0]!.id)) : Math.min(form, Math.max(0, variants.length - 1));
  const glyph = variants[at];
  const note = flags.find((n) => n.id === glyph?.id);
  const extra = filled.get(key);

  const choose = (k: string, id?: string): void => {
    setPicked(k);
    setForm(id ? Math.max(0, (own.get(k) ?? []).findIndex((v) => v.id === id)) : 0);
    setPad(null);
  };
  const change = (to: (f: HandFont) => HandFont, solved?: string): void => {
    setPast([...past, { key, variants, notes }]);
    const left = solved ? notes.filter((n) => n.id !== solved) : notes;
    setNotes(left);
    setPicked(key);
    setForm(at);
    void Promise.all([changeFont(font.id, to), solved ? saveNotes(font.id, left) : null]).catch(report);
  };
  const undo = (): void => {
    const last = past.at(-1);
    if (!last) return;
    setPast(past.slice(0, -1));
    setNotes(last.notes);
    choose(last.key);
    const restore = (x: HandFont): HandFont => ({ ...x, glyphs: [...x.glyphs.filter((g) => g.key !== last.key), ...(last.variants.length ? [{ key: last.key, variants: [...last.variants] }] : [])] });
    void Promise.all([changeFont(font.id, restore), saveNotes(font.id, last.notes)]).catch(report);
  };
  const written = (strokes: Stroke[]): void => {
    const id = pad === 'more' || !glyph ? newId() : glyph.id;
    const made = captureGlyph({ strokes, baseline: 0, cap: 1, smoothing: pad === 'edit' ? 0 : 0.4 }, id, glyph?.position ?? 'any');
    setPad(null);
    if (!made) return;
    change((x) => putGlyph(x, key, made, now()), glyph && pad !== 'more' ? glyph.id : undefined);
    if (pad === 'more') setForm(variants.length);
  };
  const joined = glyph && glyph.strokes.length > 1 ? closeGap(glyph.strokes) : null;

  const cell = (k: string): React.ReactNode => {
    const mine = own.get(k);
    const x = mine?.[0] ?? filled.get(k);
    const wide = [...k].length > 1;
    const w = wide ? 105 : 52;
    const from = mine ? 'own' : (filled.get(k)?.origin ?? 'none');
    return (
      <button key={k} type="button" className="cap-glyph" data-from={from} data-wide={wide || undefined} data-flag={flagged.has(k) || undefined} aria-pressed={k === key} aria-label={(mine ? t.cellOwn(k, mine.length) : from === 'derived' ? t.cellDerived(k) : t.cellBorrowed(k)) + (flagged.has(k) ? t.cellFlagged : '')} onClick={() => choose(k, flags.find((n) => n.key === k)?.id)}>
        <svg width={w} height={52} viewBox={`0 0 ${w} 52`} aria-hidden="true">
          {x && <path className="ui-line" d={placed(x.strokes, w, 38, 20)} strokeWidth={1.6} />}
        </svg>
        {mine && mine.length > 1 && <span className="ui-num">{mine.length}</span>}
      </button>
    );
  };

  const shown = Object.values(groups).flat().flatMap((k) => filled.get(k) ?? []);
  const counts = { own: own.size, derived: shown.filter((x) => x.origin === 'derived').length, borrowed: shown.filter((x) => x.origin === 'borrowed').length };
  const padStart = pad === 'edit' && glyph ? glyph.strokes.map((s) => s.map(([x, y]): Point => [(x - LSB) / 700 + (padOffset - glyph.advance / 700) / 2, -y / 700])) : [];

  return (
    <WizardFrame
      className="cap-review"
      middle={<Steps steps={f.steps.split('|')} current={2} />}
      end={past.length > 0 && <IconButton icon="zurueck" size="md" label={t.undo} onClick={undo} />}
      leave={{ label: f.later, run: () => go('') }}
      foot={
        <>
          <span className="ui-quiet ui-wide">{flags.length ? t.footFlagged : t.footReady}</span>
          <span className="ui-end">
            <Button variant="ghost" size="lg" icon="blatt" onClick={() => step('pruefblatt', { font: font.id })}>
              {t.testSheet}
            </Button>
            <Button variant="primary" size="lg" onClick={() => setSaving(true)}>
              {t.save}
            </Button>
          </span>
        </>
      }
    >
      <div className="cap-checking">
        <div className="cap-all">
          <h1>{flags.length ? t.look(flags.length) : missing ? t.almost(missing) : t.ready}</h1>
          <p className="ui-quiet">{flags.length ? t.lookText : missing ? t.almostText : t.wrote(own.size, !filled.size)}</p>
          {flags.length > 0 && (
            <div className="cap-flags" role="group" aria-label={t.flagged}>
              {flags.map((n) => (
                <button key={n.id} type="button" aria-pressed={n.id === glyph?.id} onClick={() => choose(n.key, n.id)}>
                  <Scan note={n} strokes={own.get(n.key)!.find((v) => v.id === n.id)!.strokes} />
                  <span className="min-w-0">
                    <strong>{n.key}</strong>
                    <span className="ui-hint block">{t[n.issue]}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {!flags.length && filled.size > 0 && (
            <ul className="cap-legend">
              {(['own', 'derived', 'borrowed'] as const).filter((k) => counts[k]).map((k) => (
                <li key={k}>
                  <i data-from={k} aria-hidden="true" />
                  {t[k](counts[k])}
                </li>
              ))}
            </ul>
          )}
          {(['lower', 'upper', 'other', 'joined'] as const).filter((g) => groups[g].length).map((g) => (
            <section key={g} aria-label={t[g]}>
              <h2>{t[g]}</h2>
              <div className="cap-glyphs">{groups[g].map(cell)}</div>
            </section>
          ))}
        </div>
        <aside className="cap-detail">
          <div className="cap-one">
            <div className="cap-title">
              <h2>{key}</h2>
              <span>{note ? t[note.issue] : !glyph && extra ? (extra.origin === 'derived' ? t.isDerived : t.isBorrowed) : ''}</span>
              {variants.length > 0 && <span className="ui-quiet ui-num ml-auto">{t.form(at + 1, variants.length)}</span>}
            </div>
            {pad ? (
              <Pad key={`${key}${at}${pad}`} char={key} start={padStart} onDone={written} onCancel={() => setPad(null)} />
            ) : (
              <>
                {note && glyph ? (
                  <Scan note={note} strokes={glyph.strokes} big />
                ) : (
                  <svg className="cap-big" viewBox="0 0 376 230" role="img" aria-label={t.glyphLabel(key)}>
                    <path className="cap-base" d="M40 158H336" />
                    <path className="ui-line" data-from={glyph ? 'own' : extra?.origin} d={placed(glyph?.strokes ?? extra?.strokes ?? [], 376, 158, 116)} strokeWidth={4.4} />
                  </svg>
                )}
                {variants.length > 0 && (
                  <div className="cap-forms" role="group" aria-label={t.forms}>
                    {variants.map((v, i) => (
                      <button key={v.id} type="button" aria-pressed={i === at} aria-label={t.form(i + 1, variants.length)} onClick={() => { setPicked(key); setForm(i); }}>
                        <svg width={52} height={52} viewBox="0 0 52 52" aria-hidden="true">
                          <path className="ui-line" d={placed(v.strokes, 52, 38, 20)} strokeWidth={1.6} />
                        </svg>
                      </button>
                    ))}
                    <IconButton icon="plus" size="lg" label={t.add} onClick={() => { setPicked(key); setPad('more'); }} />
                  </div>
                )}
                {note && <p className="ui-hint">{t.underlay}</p>}
                <div className="cap-pair">
                  {glyph ? (
                    <>
                      {note && <Button size="md" onClick={() => change((x) => x, note.id)}>{t.keep}</Button>}
                      {joined && <Button size="md" onClick={() => change((x) => putGlyph(x, key, { ...glyph, strokes: joined }, now()), glyph.id)}>{t.close}</Button>}
                      <Button size="md" onClick={() => { setPicked(key); setForm(at); setPad('new'); }}>{t.rewrite}</Button>
                      <Button size="md" onClick={() => { setPicked(key); setForm(at); setPad('edit'); }}>{t.edit}</Button>
                      <Button variant="ghost" tone="danger" size="md" onClick={() => { change((x) => dropGlyph(x, key, glyph.id, now()), glyph.id); announce(t.dropped(key)); }}>{t.drop}</Button>
                    </>
                  ) : (
                    <Button size="md" onClick={() => { setPicked(key); setPad('new'); }}>{t.writeOwn}</Button>
                  )}
                </div>
              </>
            )}
            {next && !flags.length && !pad && (
              <div className="cap-further">
                <strong>{label(next.label)}</strong>
                <span className="ui-quiet">{label(next.duration).replace(/^./, (c) => c.toUpperCase())}.</span>
                <Button size="md" onClick={() => step('schreiben', { font: font.id, umfang: next.kind === 'minimum' ? 'minimum' : choice === 'sample' || choice === 'text' ? 'basic' : choice, runde: '1' })}>
                  {t.goOn}
                </Button>
              </div>
            )}
          </div>
          <div className="cap-try">
            <ProofView proof={proof} x={9} y={9} w={150} h={Math.max(41, (proof?.h ?? 0) + 12)} pen={0.6} label={t.proofLabel(text || t.proof)} />
            <Field aria-label={t.proofField} size="md" value={text} placeholder={t.proof} maxLength={120} onChange={(e) => setText(e.target.value)} />
          </div>
        </aside>
      </div>
      <SaveDialog key={font.id} font={font} open={saving} onClose={() => setSaving(false)} />
    </WizardFrame>
  );
}
const PROOF = { lineHeight: 2.5, seed: 6 };

/** Verbindet Enden, die sich fast berühren; null, wenn es keine solche Lücke gibt. */
function closeGap(strokes: readonly Stroke[]): Stroke[] | null {
  for (const gap of [40, 80, 130]) {
    const out = joinTouching(strokes, gap);
    if (out.length < strokes.length) return out;
  }
  return null;
}

/** Foto des Kästchens mit den gelesenen Strichen darüber. */
function Scan({ note, strokes, big }: { note: Note; strokes: readonly Stroke[]; big?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w, h, data } = note.snippet;
  useEffect(() => canvas.current!.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0), [data, w, h]);
  const d = useMemo(() => pathData(strokes.map((s) => s.map(([x, y]): Point => [((x - LSB) / 100 + note.left) * 8, (note.base - y / 100) * 8]))), [strokes, note]);
  const dots = big ? strokes.flat() : [];
  return (
    <span className="cap-scan" data-big={big || undefined} style={{ '--w': w, '--h': h } as CSSProperties}>
      <canvas ref={canvas} width={w} height={h} aria-hidden="true" />
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <path className="ui-line" d={d} strokeWidth={big ? 1.4 : 3} />
        {dots.length < 160 && dots.map(([x, y], i) => <circle key={i} cx={((x - LSB) / 100 + note.left) * 8} cy={(note.base - y / 100) * 8} r={1.5} />)}
      </svg>
    </span>
  );
}

/** Öffnet ein neues Blatt mit einer leeren Textebene in dieser Schrift. */
export async function writeWith(font: HandFont, name: string): Promise<void> {
  await newDocument();
  const { paper } = useEditor.getState().doc;
  addLayers([newLayer(await textContent('', font.id, { width: paper.w - 2 * margin(paper) }), name)]);
  showSheet();
}
export const saveFont = (font: HandFont): void => download(fontFile(font), fileName(font.name, 'handschrift.json'));

function SaveDialog({ font, open, onClose }: { font: HandFont; open: boolean; onClose: () => void }) {
  const t = useTexts(texts);
  const [name, setName] = useState(font.name);
  const named = async (): Promise<HandFont> => (name.trim() && name.trim() !== font.name ? changeFont(font.id, (x) => ({ ...x, name: name.trim().slice(0, 100) })) : font);
  return (
    <Dialog
      title={t.saveTitle}
      open={open}
      onClose={() => {
        void named().catch(report);
        onClose();
      }}
      width={460}
      actions={
        <>
          <Button size="lg" icon="runterladen" onClick={() => void named().then(saveFont, report)}>
            {t.toFile}
          </Button>
          <Button variant="primary" size="lg" onClick={() => void named().then((x) => writeWith(x, t.textLayer)).catch(report)}>
            {t.use}
          </Button>
        </>
      }
    >
      <Field label={t.name} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      <p className="ui-quiet mt-3">{t.saveText}</p>
    </Dialog>
  );
}
