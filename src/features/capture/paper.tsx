import { useEffect, useRef, useState } from 'react';
import { pickFiles } from '../../app/files.ts';
import { errorLabel, notify, report } from '../../app/notify.ts';
import { isPhoto, PHOTO_TYPES, takePhoto, useDrop, useObjectUrl } from '../../app/photo.ts';
import { go, useRoute } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import { EngineError } from '../../engine/errors.ts';
import { mergeScan } from '../../engine/font/build.ts';
import type { ScannedPage } from '../../engine/scan/index.ts';
import type { SamplePage } from '../../engine/scan/sample.ts';
import type { Label } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { newId, now } from '../../store/ids.ts';
import { changeFont } from '../../store/library.ts';
import { keepData } from '../../store/start.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { DrawnCheck } from '../../ui/ink.tsx';
import { Icon } from '../../ui/icon.tsx';
import { useMedia } from '../../ui/media.ts';
import { Steps } from '../../ui/parts.tsx';
import { Notice, Progress } from '../../ui/status.tsx';
import { tasks } from '../../workers/client.ts';
import { addNotes } from './notes.ts';
import { savePages } from './sample.ts';
import { texts } from './paper-texts.ts';
import { createFont, type Session, step } from './session.ts';
import { texts as frame } from './texts.ts';

type State = { kind: 'waiting' } | { kind: 'reading'; done: number } | { kind: 'page'; page: ScannedPage } | { kind: 'sample'; page: SamplePage } | { kind: 'failed'; label: Label; corner: number | null };
interface Item {
  id: string;
  file: File;
  state: State;
}
const CORNERS = ['top left', 'top right', 'bottom right', 'bottom left'];
const fitting = (p: ScannedPage): number => p.cells.filter((c) => c.glyph).length;
const flagged = (p: ScannedPage): number => p.cells.filter((c) => c.glyph && c.issues.length).length;

/** Ausgefüllte Blätter einlesen, eines nach dem anderen. Ein misslungenes hält die anderen nicht auf. */
export default function Paper({ font, choice }: Session) {
  const t = useTexts(texts);
  const f = useTexts(frame);
  const label = useLabel();
  const fresh = useRoute((s) => s.params.geladen);
  const touch = useMedia('(pointer: coarse)');
  const [items, setItems] = useState<readonly Item[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const running = useRef<{ id: string; stop: AbortController } | null>(null);
  const change = (id: string, state: State): void => setItems((l) => l.map((x) => (x.id === id ? { ...x, state } : x)));

  const next = items.find((x) => x.state.kind === 'waiting');
  useEffect(() => {
    if (running.current || !next) return;
    const { id, file } = next;
    const stop = new AbortController();
    running.current = { id, stop };
    const onProgress = (done: number): void => change(id, { kind: 'reading', done });
    onProgress(0);
    const read = async (): Promise<State> => {
      try {
        return { kind: 'page', page: await tasks.run('scan', { file }, { signal: stop.signal, onProgress }) };
      } catch (e) {
        if (!(e instanceof EngineError) || e.code !== 'scan-is-sample') throw e;
        return { kind: 'sample', page: await tasks.run('scanSample', { file }, { signal: stop.signal, onProgress }) };
      }
    };
    read().then(
      (state) => {
        running.current = null;
        change(id, state);
      },
      (e: unknown) => {
        running.current = null;
        if (stop.signal.aborted) return setItems((l) => l.filter((x) => x.id !== id));
        if (!(e instanceof EngineError)) console.error(e);
        const corner = e instanceof EngineError && e.code === 'scan-corner-missing' ? CORNERS.findIndex((c) => e.label.en.includes(c)) : -1;
        change(id, { kind: 'failed', label: errorLabel(e), corner: corner < 0 ? null : corner });
      },
    );
  });
  useEffect(() => () => running.current?.stop.abort(), []);

  const add = (files: readonly File[]): void => {
    const photos = files.filter(isPhoto);
    const other = files.find((x) => !isPhoto(x));
    if (other) notify({ tone: 'warning', title: { de: texts.notImage.de(other.name), en: texts.notImage.en(other.name) } });
    setItems((l) => [...l, ...photos.map((file): Item => ({ id: newId(), file, state: { kind: 'waiting' } }))]);
  };
  const drop = (id: string): void => {
    if (running.current?.id === id) running.current.stop.abort();
    else setItems((l) => l.filter((x) => x.id !== id));
    if (picked === id) setPicked(null);
  };
  const choose = (): Promise<void> => pickFiles(PHOTO_TYPES).then(add, report);
  const shoot = (): Promise<void> => takePhoto().then((x) => (x ? add([x]) : undefined), report);
  const replace = async (id: string): Promise<void> => {
    const file = touch ? await takePhoto() : (await pickFiles(PHOTO_TYPES, false))[0];
    if (file) setItems((l) => l.map((x) => (x.id === id ? { ...x, file, state: { kind: 'waiting' } } : x)));
  };

  const over = useDrop(add);

  const failed = items.filter((x) => x.state.kind === 'failed');
  const busy = items.filter((x) => x.state.kind === 'waiting' || x.state.kind === 'reading');
  const done = items.filter((x) => x.state.kind === 'page' || x.state.kind === 'sample');
  const pages = items.flatMap((x) => (x.state.kind === 'page' ? [x.state.page] : []));
  const samples = items.flatMap((x) => (x.state.kind === 'sample' ? [x.state.page] : []));
  const shown = items.find((x) => x.id === picked) ?? failed[0] ?? busy[0] ?? done.at(-1);

  const finish = async (): Promise<void> => {
    setSaving(true);
    try {
      if (pages.length) {
        const target = font ?? (await createFont(choice));
        await changeFont(target.id, (old) => mergeScan(old, pages, now()).font);
        await addNotes(target.id, pages);
        void keepData().catch(() => undefined);
        if (samples.length) await savePages(samples);
        step('pruefen', { font: target.id, geladen: null });
      } else {
        await savePages(samples);
        step('zuordnen', { geladen: null });
      }
    } finally {
      setSaving(false);
    }
  };

  const row = (x: Item): React.ReactNode => <Row key={x.id} item={x} on={x === shown} onPick={() => setPicked(x.id)} onDrop={() => drop(x.id)} />;
  return (
    <WizardFrame
      className="cap-scanning"
      middle={<Steps steps={f.steps.split('|')} current={1} />}
      leave={{ label: f.later, run: () => go('') }}
      foot={
        <>
          <span className="ui-quiet ui-num" role="status">
            {items.length ? t.progress(done.length, items.length) : t.nothing}
          </span>
          <span className="ui-end">
            <Button variant="primary" size="lg" disabled={!done.length || busy.length > 0 || saving} onClick={() => void finish().catch(report)}>
              {saving ? t.saving : pages.length || !samples.length ? t.next : t.nextSample}
            </Button>
          </span>
        </>
      }
    >
      <div className="cap-sheets" data-empty={!items.length || undefined}>
        <div className="cap-list-side">
          <h1>{t.title}</h1>
          {fresh && !items.length && (
            <Notice tone="info" title={t.ready}>
              {t.readyText}
            </Notice>
          )}
          <div className="cap-drop" data-over={over || undefined}>
            {touch ? (
              <span className="cap-shoot">
                <Button size="lg" full icon="kamera" onClick={() => void shoot()}>
                  {t.shoot}
                </Button>
                <IconButton variant="outline" size="lg" icon="bild" label={t.pick} onClick={() => void choose()} />
              </span>
            ) : (
              <>
                <Icon name="hochladen" size={22} />
                <span>
                  <strong>{t.drop}</strong> {t.or}{' '}
                  <button type="button" onClick={() => void choose()}>
                    {t.choose}
                  </button>
                  <span className="ui-hint block">{t.types}</span>
                </span>
              </>
            )}
          </div>
          {([['needsYou', failed], ['reading', busy], ['done', done]] as const).map(([k, list]) => list.length > 0 && (
            <section key={k} data-group={k}>
              <h2>{t[k]}</h2>
              <ul>{list.map(row)}</ul>
            </section>
          ))}
          <p className="ui-hint cap-privacy">
            <Icon name="schloss" size={14} />
            {t.privacy}
          </p>
        </div>
        <div className="cap-photo">{shown ? <Photo key={shown.id} item={shown} /> : <p className="ui-quiet">{t.tip}</p>}</div>
        {shown?.state.kind === 'failed' && (
          <Explain state={shown.state} title={label(shown.state.label)}>
            <Button size="lg" icon="kamera" onClick={() => void replace(shown.id).catch(report)}>
              {t.replace}
            </Button>
            <Button variant="ghost" size="lg" onClick={() => drop(shown.id)}>
              {t.leaveOut}
            </Button>
          </Explain>
        )}
      </div>
    </WizardFrame>
  );
}

const useTitle = (item: Item): string => {
  const t = useTexts(texts);
  const { state } = item;
  return state.kind === 'page' ? t.sheet(state.page.sheet.page + 1) : state.kind === 'sample' ? t.sampleSheet(state.page.sheet.page + 1) : item.file.name;
};

function Row({ item, on, onPick, onDrop }: { item: Item; on: boolean; onPick: () => void; onDrop: () => void }) {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const url = useObjectUrl(item.file);
  const title = useTitle(item);
  const { state } = item;
  const text = state.kind === 'waiting' ? t.waiting : state.kind === 'reading' ? t.tracing(f.percent(state.done)) : state.kind === 'page' ? t.read(fitting(state.page), flagged(state.page)) : state.kind === 'sample' ? t.readSample(state.page.strokes.length) : state.corner === null ? label(state.label) : t.cornerMissing(t.corners.split('|')[state.corner]!);
  return (
    <li className="cap-row" data-on={on || undefined} data-state={state.kind}>
      <button type="button" aria-pressed={on} onClick={onPick}>
        <span className="cap-mini">{url && <img src={url} alt="" />}</span>
        <span className="min-w-0">
          <strong className="ui-truncate block">{title}</strong>
          <span className="cap-line">{text}</span>
          {state.kind === 'reading' && <Progress label={title} value={state.done} />}
        </span>
      </button>
      {(state.kind === 'page' || state.kind === 'sample') && <DrawnCheck size={18} className="text-akzent-text" />}
      <IconButton icon="x" size="md" label={state.kind === 'reading' ? t.cancel : t.remove(title)} onClick={onDrop} />
    </li>
  );
}

function Photo({ item }: { item: Item }) {
  const t = useTexts(texts);
  const url = useObjectUrl(item.file);
  const [broken, setBroken] = useState(false);
  return broken ? <p className="ui-quiet">{t.noPreview}</p> : url && <img src={url} alt={t.photoOf(item.file.name)} data-reading={item.state.kind === 'reading' || undefined} onError={() => setBroken(true)} />;
}

function Explain({ state, title, children }: { state: Extract<State, { kind: 'failed' }>; title: string; children: React.ReactNode }) {
  const t = useTexts(texts);
  const names = t.corners.split('|');
  return (
    <aside className="cap-explain">
      <h2>{state.corner === null ? title : t.cornerTitle(names[state.corner]!)}</h2>
      {state.corner !== null && <p className="ui-quiet">{t.cornerWhy}</p>}
      {state.corner !== null && (
        <ul>
          {names.map((n, i) => (
            <li key={n} data-missing={i === state.corner || undefined}>
              <Icon name={i === state.corner ? 'x' : 'haken'} size={16} />
              {n.replace(/^./, (c) => c.toUpperCase())}
              <span className="ui-sr">{i === state.corner ? t.missing : t.there}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="cap-ways">{children}</div>
      <p className="ui-hint">{state.corner === null ? t.tip : t.later}</p>
    </aside>
  );
}
