import './generators.css';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useState } from 'react';
import { pickFiles } from '../../app/files.ts';
import { errorLabel, report } from '../../app/notify.ts';
import { HelpButton } from '../../app/parts.tsx';
import { penName } from '../../app/pens.ts';
import { GENERATORS_VIEW, go, useRoute } from '../../app/route.ts';
import { PlateButton } from '../../app/plate-button.tsx';
import { SimpleFrame } from '../../app/simple-frame.tsx';
import { generator } from '../../engine/generators/index.ts';
import type { Param, ParamValues } from '../../engine/params.ts';
import { isVisible } from '../../engine/params.ts';
import { PHOTO_STYLES } from '../../engine/trace/styles.ts';
import type { Label, Paper } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { addSpotifyCode } from '../../store/imports.ts';
import { Button } from '../../ui/button.tsx';
import { Segmented } from '../../ui/choice.tsx';
import { moveFocus } from '../../ui/context.tsx';
import { Field } from '../../ui/field.tsx';
import { Icon } from '../../ui/icon.tsx';
import { InkChip, InkReveal } from '../../ui/ink.tsx';
import { Select } from '../../ui/menu.tsx';
import { ParamControls } from '../../ui/params.tsx';
import { Slider } from '../../ui/slider.tsx';
import { Busy, Notice, Progress } from '../../ui/status.tsx';
import { ENDS, fromOld, GROUPS, rolled, type Tile, tileOf, TILES } from './catalog.ts';
import { figure } from './figure.ts';
import { assetOf, changeParams, type Draft, dropEdits, FILES, type Form, generated, lay, paramsOf, photo, setDraft, type Shown, SINGLE_LINE, stopReading, takeFile, type Target, useDraft, useDrawn, useReading, useTarget } from './generator-model.ts';
import { texts } from './generator-texts.ts';
import ModelView from './model.tsx';
import { startOccasion } from './occasion-model.ts';
import { PenPopover } from './pens.tsx';
import { TileArt } from '../../app/tile-art.tsx';

const FIRST = 'contours';
/** Welche Kachel gemeint ist: aus der Adresse, von der Startseite im Anker oder aus Version 1 als `?tool=`. */
function wantedTile(params: Readonly<Record<string, string>>): string {
  return tileOf(params.art ?? new URLSearchParams(location.hash.slice(1)).get('art') ?? undefined)?.id ?? fromOld(params.tool ?? '') ?? FIRST;
}
function wantedForm(params: Readonly<Record<string, string>>): Form {
  return params.tool === 'spotify' ? 'spotify' : ((['blatt', 'folge', 'spotify'] as const).find((f) => f === params.form) ?? '');
}

/** Generatoren: ein Bogen voller Ergebnisse, daneben die Regler. Ein Modell bekommt seine eigene Ansicht. */
export default function Generators() {
  const params = useRoute((s) => s.params);
  const tile = tileOf(wantedTile(params))!;
  const form = wantedForm(params);
  useEffect(() => dropEdits, []);
  if (tile.id === 'model' && params.datei) return <ModelView form={form} />;
  return <Browser tile={tile} form={form} params={params} />;
}

function Browser({ tile, form, params }: { tile: Tile; form: Form; params: Readonly<Record<string, string>> }) {
  const t = useTexts(texts);
  const target = useTarget(tile.id, form);
  const draft = useDraft(tile, form, target);
  // Ein Modell zeigt seine eigene Ansicht; hier wird es nicht gerechnet.
  const shown = useDrawn(tile.id === 'model' ? null : draft, target.paper);
  useEffect(() => stopReading, []);
  const pick = (id: string): void => {
    stopReading();
    const { dazu, ebene } = params;
    go(GENERATORS_VIEW, { ...(dazu && { dazu }), ...(ebene && { dazu: '1' }), art: id }, true);
  };
  return (
    <SimpleFrame back={target.add ? 'back' : 'start'} middle={<span className="font-semibold">{t.title}</span>} end={<><PlateButton /><HelpButton /></>} lead={<Head key={`${tile.id}${form}`} tile={tile} form={form} target={target} draft={draft} shown={shown} />} side={<Body key={`${tile.id}${form}`} tile={tile} form={form} target={target} draft={draft} shown={shown} />} foot={<Foot tile={tile} form={form} target={target} draft={draft} shown={shown} />}>
      <div className="gen-desk">
        <Overview value={tile.id} onChange={pick} />
      </div>
    </SimpleFrame>
  );
}

/* --- Der Bogen --- */

function Overview({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const t = useTexts(texts);
  const label = useLabel();
  const id = useId();
  const keys = (e: KeyboardEvent<HTMLElement>): void => moveFocus(e)?.click();
  return (
    <div className="gen-paper" role="radiogroup" aria-label={t.title} onKeyDown={keys}>
      {GROUPS.map((g) => (
        <section key={g.id} aria-labelledby={id + g.id} data-big={g.id === 'picture' || undefined}>
          <h2 id={id + g.id}>{label(g.label)}</h2>
          <div>
            {TILES.filter((x) => x.group === g.id).map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={x.id === value} tabIndex={x.id === value ? 0 : -1} onClick={() => onChange(x.id)}>
                <TileArt id={x.id} />
                <span>{label(x.label)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/* --- Die Spalte --- */

interface PartProps {
  tile: Tile;
  form: Form;
  target: Target;
  draft: Draft | null;
  shown: ReturnType<typeof useDrawn>;
}
/** Was es ist und wie es gerade aussieht. */
function Head({ tile, form, draft, shown }: PartProps) {
  const t = useTexts(texts);
  const label = useLabel();
  const { params } = useRoute.getState();
  return (
    <div className="gen-part">
      <div>
        <h1>{label(tile.label)}</h1>
        <p className="ui-quiet mt-1.5">{label(form === 'spotify' ? generator('spotify').hint : (tile.hint ?? generator(tile.id).hint))}</p>
      </div>
      {tile.id === 'qr' && (
        <Segmented label={t.codeKind} full value={form === 'spotify' ? 'spotify' : 'qr'} onChange={(v) => go(GENERATORS_VIEW, { ...(params.dazu && { dazu: params.dazu }), art: 'qr', ...(v === 'spotify' && { form: v }) }, true)} options={[{ value: 'qr', label: label(generator('qr').label) }, { value: 'spotify', label: label(generator('spotify').label) }]} />
      )}
      {draft && tile.id !== 'model' ? (
        <Preview tile={tile} draft={draft} shown={shown} />
      ) : form === 'spotify' ? null : (
        <div className="gen-preview">
          <TileArt id={tile.id} />
        </div>
      )}
    </div>
  );
}
/** Womit man es verändert, oder was noch fehlt. */
function Body({ tile, form, target, draft }: PartProps) {
  const t = useTexts(texts);
  const { params } = useRoute.getState();
  return (
    <div className="gen-part">
      {form === 'spotify' && <SpotifyLink tile={tile} paper={target.paper} draft={draft} />}
      {FILES[tile.id] && (draft ? <FileRow tile={tile} draft={draft} paper={target.paper} /> : <Source tile={tile} paper={target.paper} />)}
      {tile.id === 'model' && draft && (
        <Button full size="lg" onClick={() => go(GENERATORS_VIEW, { ...params, art: 'model', datei: assetOf(draft.content)! })}>
          {t.openModel}
        </Button>
      )}
      {tile.id !== 'model' && draft && <Settings tile={tile} form={form} draft={draft} paper={target.paper} />}
    </div>
  );
}

const PICK = { model: ['pickModel', 'otherModel', 'wuerfel'], punkte: ['pickPhoto', 'otherPhoto', 'bild'], wave: ['pickAudio', 'otherAudio', 'wellen'] } as const;
const words = (tile: Tile): (typeof PICK)[keyof typeof PICK] => PICK[tile.id as keyof typeof PICK];
const choose = async (tile: Tile, paper: Paper): Promise<void> => {
  const [file] = await pickFiles(FILES[tile.id], false);
  if (file) await takeFile(tile, file, paper);
};

/** Noch keine Datei: was gebraucht wird, und ein Knopf dafür. */
function Source({ tile, paper }: { tile: Tile; paper: Paper }) {
  const t = useTexts(texts);
  const label = useLabel();
  const reading = useReading();
  const [pickLabel, , icon] = words(tile);
  if (reading.tile === tile.id) return <Busy label={t.reading} onCancel={stopReading} placeholder={<p className="ui-quiet">{t.reading}</p>} />;
  return (
    <>
      {reading.error?.tile === tile.id && <Notice title={t.unreadable}>{label(reading.error.label)}</Notice>}
      <div className="grid gap-2">
        <Button full size="lg" icon={icon} onClick={() => void choose(tile, paper).catch(report)}>
          {t[pickLabel]}
        </Button>
        {tile.id === 'model' && (
          <Button variant="ghost" full onClick={() => void takeFile(tile, figure(t.sampleFile), paper)}>
            {t.sample}
          </Button>
        )}
        <p className="ui-quiet gen-small">
          {t.drop} {t.local}
        </p>
      </div>
    </>
  );
}
export function FileRow({ tile, draft, paper }: { tile: Tile; draft: Draft; paper: Paper }) {
  const t = useTexts(texts);
  const label = useLabel();
  const reading = useReading();
  const [, other, icon] = words(tile);
  return (
    <div>
      <div className="gen-file">
        <Icon name={icon} size={20} />
        <span className="ui-truncate font-semibold">{draft.file}</span>
        <Button variant="ghost" disabled={reading.tile === tile.id} onClick={() => void choose(tile, paper).catch(report)}>
          {reading.tile === tile.id ? t.reading : t[other]}
        </Button>
      </div>
      {reading.error?.tile === tile.id && (
        <div className="mt-2">
          <Notice title={t.unreadable}>{label(reading.error.label)}</Notice>
        </div>
      )}
    </div>
  );
}

/** Was gerade nicht stimmt; sonst nichts. */
export function Trouble({ shown }: { shown: Shown & { retry: () => void } }) {
  const t = useTexts(texts);
  const label = useLabel();
  const retry = (
    <Button size="sm" onClick={shown.retry}>
      {t.again}
    </Button>
  );
  if (shown.error) return <Notice title={t.failed} actions={retry}>{label(shown.error)}</Notice>;
  if (shown.stopped) return <Notice tone="info" title={t.stopped} actions={retry} />;
  if (shown.busy || !shown.drawing) return null;
  if (shown.drawing.unavailable) return <Notice tone="warning" title={t.gone} />;
  return shown.drawing.groups.length ? null : <Notice tone="warning" title={t.nothing} />;
}

const RATIO = 4 / 3;
function Preview({ tile, draft, shown }: { tile: Tile; draft: Draft; shown: PartProps['shown'] }) {
  const t = useTexts(texts);
  const label = useLabel();
  const f = useFormat();
  const [built, setBuilt] = useState(false);
  const { drawing } = shown;
  const ready = drawing !== null && drawing.groups.length > 0;
  return (
    <div>
      <div className="gen-preview" aria-busy={shown.busy}>
        {ready && <Drawn drawing={drawing} draft={draft} ratio={RATIO} still={built} onDone={() => setBuilt(true)} label={`${label(tile.label)}, ${t.preview}`} />}
        {shown.busy && !ready && <Busy label={t.drawing} value={shown.progress} onCancel={shown.cancel} placeholder={<span />} />}
        {shown.busy && ready && shown.progress !== null && (
          <div className="gen-line">
            <Progress label={t.drawing} value={shown.progress} />
          </div>
        )}
      </div>
      {ready && <p className="ui-quiet gen-small ui-num mt-2">{t.size(f.number(drawing.w, 0), f.number(drawing.h, 0))}</p>}
      <Trouble shown={shown} />
    </div>
  );
}
/** Zeichnung mittig in einem Feld mit festem Seitenverhältnis. */
function Drawn({ drawing, draft, ratio, ...rest }: { drawing: NonNullable<Shown['drawing']>; draft: Draft; ratio: number; still: boolean; onDone: () => void; label: string }) {
  const pad = Math.max(drawing.w, drawing.h) * 0.05;
  const [w, h] = [drawing.w + 2 * pad, drawing.h + 2 * pad];
  const [bw, bh] = w / h > ratio ? [w, w / ratio] : [h * ratio, h];
  const box = { minX: drawing.w / 2 - bw / 2, maxX: drawing.w / 2 + bw / 2, minY: drawing.h / 2 - bh / 2, maxY: drawing.h / 2 + bh / 2 };
  // So klein würde ein echter Strich verschwinden.
  const least = bw / 420;
  const groups = drawing.groups.map((g) => ({ strokes: g.strokes, color: g.color ?? draft.pen.color, width: Math.max(least, draft.pen.width) }));
  return <InkReveal groups={groups} box={box} {...rest} />;
}

function Settings({ tile, form, draft, paper }: { tile: Tile; form: Form; draft: Draft; paper: Paper }) {
  const t = useTexts(texts);
  const label = useLabel();
  const { content } = draft;
  const all = paramsOf(content).filter((p) => p.key !== 'seed' && p.key !== 'matchPen' && !(form === 'spotify' && p.key === 'link'));
  const main = tile.main.flatMap((k) => all.find((p) => p.key === k) ?? []);
  const rest = all.filter((p) => !main.includes(p));
  const change = (key: string, value: ParamValues[string]): void => changeParams(tile.id, form, draft, { [key]: value });
  const presets = content.type === 'generator' && content.generator !== SINGLE_LINE ? generator(content.generator).presets : [];
  const imageId = content.type === 'image' ? content.imageId : content.generator === SINGLE_LINE ? content.assetId! : null;
  const again = tile.again;
  return (
    <>
      {imageId && (
        <div>
          <span className="ui-label">{t.photoStyle}</span>
          <Select label={t.photoStyle} value={content.type === 'image' ? content.style : SINGLE_LINE} onChange={(s) => setDraft(tile.id, form, { ...draft, content: photo(s, imageId, paper) })} options={[...PHOTO_STYLES.filter((s) => s.id !== 'lineart').map((s) => ({ value: s.id as string, label: label(s.label) })), { value: SINGLE_LINE, label: t.oneLine }]} />
        </div>
      )}
      {presets.length > 1 && (
        <div className="gen-presets" role="group" aria-label={t.presets}>
          {presets.map((p) => {
            const values = generated(tile.id === 'qr' && form ? form : tile.id, null, paper, p.values).params;
            const on = Object.keys(p.values).every((k) => content.params[k] === values[k]);
            return (
              <Button key={p.id} aria-pressed={on} onClick={() => changeParams(tile.id, form, draft, Object.fromEntries(Object.keys(p.values).map((k) => [k, values[k]!])))}>
                {label(p.label)}
              </Button>
            );
          })}
        </div>
      )}
      <Controls params={main} values={content.params} onChange={change} />
      {again && (
        <Button icon="zufall" className="justify-self-start self-start" onClick={() => changeParams(tile.id, form, draft, rolled(tile))}>
          {label(again)}
        </Button>
      )}
      <More>
        {content.type === 'image' && <Slider label={t.width} value={content.width} min={20} max={Math.round(paper.w)} unit="mm" onChange={(width) => setDraft(tile.id, form, { ...draft, content: { ...content, width } })} />}
        <Controls params={rest} values={content.params} onChange={change} />
      </More>
    </>
  );
}
export function Controls({ params, values, onChange }: { params: readonly Param[]; values: ParamValues; onChange: (key: string, value: ParamValues[string]) => void }) {
  return <ParamControls params={params.filter((p) => isVisible(p, values))} values={values} onChange={onChange} ends={ENDS} />;
}
export function More({ children }: { children: ReactNode }) {
  const t = useTexts(texts);
  return (
    <details className="gen-more">
      <summary>
        {t.more}
        <Icon name="runter" size={16} />
      </summary>
      <div>{children}</div>
    </details>
  );
}

const SPOTIFY = `https://open.spotify.com/track/\u2026`;
/** Den Code zeichnet Spotify; geholt wird er erst auf Klick. */
function SpotifyLink({ tile, paper, draft }: { tile: Tile; paper: Paper; draft: Draft | null }) {
  const t = useTexts(texts);
  const [link, setLink] = useState(() => String(draft?.content.params.link ?? ''));
  const [busy, setBusy] = useState<AbortController | null>(null);
  const [error, setError] = useState<Label | null>(null);
  const label = useLabel();
  const fetchCode = async (): Promise<void> => {
    const stop = new AbortController();
    setBusy(stop);
    setError(null);
    try {
      const id = await addSpotifyCode(link.trim(), stop.signal);
      const values = draft?.content.params ?? {};
      setDraft(tile.id, 'spotify', { content: generated('spotify', id, paper, { ...values, link: link.trim() }), pen: draft?.pen ?? { color: tile.ink, width: 0.3 }, file: '' });
    } catch (e) {
      if (!stop.signal.aborted) setError(errorLabel(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void fetchCode();
      }}
    >
      <label className="block">
        <span className="ui-label">{t.link}</span>
        <Field aria-label={t.link} inputMode="url" placeholder={SPOTIFY} value={link} onChange={(e) => setLink(e.target.value)} />
      </label>
      {error && <Notice title={label(error)} />}
      {busy ? (
        <Busy label={t.fetching} onCancel={() => busy.abort()} placeholder={<p className="ui-quiet">{t.fetching}</p>} />
      ) : (
        <Button type="submit" full disabled={!link.trim()}>
          {t.fetchCode}
        </Button>
      )}
      <p className="ui-quiet gen-small">{t.spotifyHint}</p>
    </form>
  );
}

/* --- Fuß --- */

export function Foot({ tile, form, target, draft, shown }: PartProps) {
  const t = useTexts(texts);
  const label = useLabel();
  const f = useFormat();
  const { summary, drawing } = shown;
  if (tile.id === 'letter')
    return (
      <Button variant="primary" size="lg" full className="gen-only" onClick={() => void envelope().catch(report)}>
        {t.envelope}
      </Button>
    );
  const pen = draft && `${label(penName(draft.pen))} ${f.number(draft.pen.width, 1)}`;
  return (
    <>
      <div className="gen-foot gen-small ui-num">
        {draft && pen ? (
          <PenPopover pen={draft.pen} onChange={(next) => setDraft(tile.id, form, { ...draft, pen: next })}>
            <button type="button" aria-label={t.penButton(pen)}>
              <InkChip color={draft.pen.color} />
              {pen}
              <Icon name="runter" size={14} />
            </button>
          </PenPopover>
        ) : (
          <span />
        )}
        <span className="ui-quiet" role="status">
          {summary && `${t.path(summary.strokes, f.number(summary.strokes, 0), f.meters(summary.length))}, ${f.aboutDuration(summary.seconds)}`}
        </span>
      </div>
      <Button variant="primary" size="lg" full disabled={!draft || shown.busy || !drawing?.groups.length} onClick={() => draft && drawing && void lay(draft, drawing, draft.file.replace(/\.[^.]+$/, '') || label(tile.label), target).catch(report)}>
        {target.layer ? t.apply : t.lay}
      </Button>
    </>
  );
}
async function envelope(): Promise<void> {
  const { newDocument } = await import('../../app/files.ts');
  await newDocument();
  await startOccasion('envelope');
}
