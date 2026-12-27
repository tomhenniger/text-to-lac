import './plate.css';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { DocName } from '../../app/doc-name.tsx';
import { notify, report } from '../../app/notify.ts';
import { isPhoto, useObjectUrl } from '../../app/photo.ts';
import { PhotoDrop } from '../../app/photo-drop.tsx';
import { UndoRedo } from '../../app/parts.tsx';
import { go, useRoute } from '../../app/route.ts';
import { SimpleFrame } from '../../app/simple-frame.tsx';
import { useSummary } from '../../app/summary.ts';
import { sheet as view } from '../../app/ui-state.ts';
import { UnderlayImage } from '../../app/underlay.tsx';
import { useDead } from '../../app/use-dead.ts';
import { sheetToMat } from '../../engine/geometry.ts';
import { AREA } from '../../engine/machine/a2l.ts';
import { PAPERS } from '../../engine/papers.ts';
import { PLATE } from '../../engine/plate/mat.ts';
import { type Place, PLATE_QUESTIONS, type PlateReading, type PlateSheet, SHEET_DOUBTS, sheetCorners, type SheetPose, type Turn } from '../../engine/plate/index.ts';
import { boxPoly } from '../../engine/reach.ts';
import type { Point } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { useEditor } from '../../store/editor.ts';
import { addImage } from '../../store/imports.ts';
import { start } from '../../store/start.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { ACTUAL, Anchored, useZoom } from '../../ui/canvas/index.ts';
import { TextArea } from '../../ui/field.tsx';
import { Icon } from '../../ui/icon.tsx';
import { Segmented } from '../../ui/choice.tsx';
import { Menu, Select } from '../../ui/menu.tsx';
import { Corners, type Quad, Zoomer } from '../../ui/parts.tsx';
import { Busy, Notice, Progress } from '../../ui/status.tsx';
import { tasks } from '../../workers/client.ts';
import { leave, settled, toEditor } from './arrive.ts';
import { onPhoto, PlateGuide, PlateSketch } from './plate-art.tsx';
import { MAT_SPOT, onSheet, toPaper } from './reading.ts';
import { dragSheet, dropSheet, layerFor, loadPlates, type Plate, sizeSheet, takePlate, turnSheet, usePlate, writeOn } from './session.ts';
import { texts } from './texts.ts';

const EDGE: Quad = [[0.12, 0.12], [0.88, 0.12], [0.88, 0.88], [0.12, 0.88]];
/** Was gerade am Foto selbst geklärt wird. */
type Ask = { kind: 'corners'; reading: PlateReading } | { kind: 'turn'; reading: PlateReading } | { kind: 'loose'; corners: Quad } | { kind: 'sheet'; i: number; corners: Quad };
interface Work {
  imageId: string;
  ask: Ask | null;
  /** Fortschritt, solange gelesen wird. */
  busy: number | null;
}

/** Papier auf der Platte fotografieren: Lage übernehmen und gleich darauf schreiben. */
export default function PlateView() {
  const t = useTexts(texts);
  const plate = usePlate();
  const [ready, setReady] = useState(false);
  const [work, setWork] = useState<Work | null>(null);
  const [fresh, setFresh] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const docId = useEditor((s) => s.doc.id);
  useEffect(() => {
    let live = true;
    void start().then(loadPlates).catch(report).finally(() => live && setReady(true));
    return () => void (live = false);
  }, [docId]);
  useEffect(() => () => stop.current?.abort(), []);
  // Wer sofort zurückkommt, trifft noch denselben, gerade ausblendenden Bildschirm: Er zeigt dann das Ergebnis.
  useEffect(() => useRoute.subscribe((now, was) => {
    if (now.view !== 'platte' || was.view === 'platte') return;
    setWork(null);
    setFresh(false);
  }), []);

  const run = async (imageId: string, input: { corners?: Quad; turn?: Turn } = {}): Promise<void> => {
    stop.current?.abort();
    const { signal } = (stop.current = new AbortController());
    setWork({ imageId, ask: null, busy: 0 });
    try {
      const reading = await tasks.run('plate', { imageId, ...input }, { signal, onProgress: (busy) => setWork({ imageId, ask: null, busy }) });
      if (!reading.lens || reading.ask.includes('corners')) return setWork({ imageId, ask: { kind: 'corners', reading }, busy: null });
      if (reading.ask.includes('turn')) return setWork({ imageId, ask: { kind: 'turn', reading }, busy: null });
      await takePlate(imageId, reading);
      await done();
    } catch (e) {
      if (signal.aborted) return;
      setWork(null);
      throw e;
    }
  };
  /** Ein sicheres Papier führt gleich in den Editor, alles andere zeigt das Foto mit den Papieren. */
  const done = async (): Promise<void> => {
    if (await settled()) return;
    setWork(null);
    setFresh(false);
  };
  const take = async (files: readonly File[]): Promise<void> => {
    const [file] = files;
    if (!file) return;
    if (!isPhoto(file)) return notify({ tone: 'warning', title: { de: texts.notImage.de(file.name), en: texts.notImage.en(file.name) } });
    await run(await addImage(file));
  };
  const loose = async (imageId: string): Promise<void> => {
    const found = await tasks.run('detectSheet', { imageId });
    setWork({ imageId, ask: { kind: 'loose', corners: found ?? EDGE }, busy: null });
  };
  const cancel = (): void => {
    stop.current?.abort();
    setWork(null);
  };

  if (!ready)
    return (
      <SimpleFrame back="back" middle={<DocName />}>
        <div className="grid h-full place-items-center">
          <Busy label={t.photo} />
        </div>
      </SimpleFrame>
    );
  if (work?.ask) return <Clarify key={work.ask.kind} work={work} ask={work.ask} onBack={cancel} onLoose={() => void loose(work.imageId).catch(report)} onRead={(input) => void run(work.imageId, input).catch(report)} onDone={done} />;
  if (work)
    return (
      <SimpleFrame back="back" middle={<DocName />}>
        <div className="plate-start">
          <RawPhoto id={work.imageId} label={t.photo} busy />
          <div className="plate-busy" role="status">
            <strong>{t.reading}</strong>
            <span className="ui-quiet">{t.readingText}</span>
            <Progress label={t.reading} value={work.busy ?? 0} />
            <Button variant="ghost" size="md" onClick={cancel}>
              {t.back}
            </Button>
          </div>
        </div>
      </SimpleFrame>
    );
  if (plate && !fresh) return <Ready plate={plate} onFresh={() => setFresh(true)} onAsk={(ask) => setWork({ imageId: plate.imageId, ask, busy: null })} />;
  return (
    <SimpleFrame back={plate ? 'back' : 'start'} middle={<DocName />}>
      <div className="plate-start">
        <PlateArt />
        <div className="plate-ask">
          <h1>{t.title}</h1>
          <p className="ui-quiet">{t.intro}</p>
          <PhotoDrop shoot={t.shoot} drop={t.drop} hint={t.types} many={false} onFiles={(f) => void take(f).catch(report)} />
          <ul className="plate-tips">
            {t.tips.split('|').map((x) => (
              <li key={x}>
                <Icon name="haken" size={16} />
                {x}
              </li>
            ))}
          </ul>
          <p className="ui-hint plate-private">
            <Icon name="schloss" size={14} />
            {t.privacy}
          </p>
          {plate && (
            <Button variant="ghost" size="md" onClick={() => setFresh(false)}>
              {t.back}
            </Button>
          )}
        </div>
      </div>
    </SimpleFrame>
  );
}

/** Skizze: Platte von oben mit Papier, Kamera darüber. */
const PlateArt = () => (
  <PlateSketch className="plate-art">
    <g transform="translate(64 58) rotate(-4)">
      <rect width="148" height="198" fill="var(--color-papier)" />
      <path d={Array.from({ length: 9 }, (_, i) => `M18 ${46 + i * 15}h112`).join('')} stroke="var(--color-papier-linie)" strokeWidth="1.4" fill="none" />
    </g>
    <path d="M-26 6V-30H10M290 -30H326V6M326 297V333H290M10 333H-26V297" fill="none" stroke="var(--color-akzent)" strokeWidth="5" strokeLinejoin="round" />
  </PlateSketch>
);

/** Das Foto, wie die Engine es sieht: aufgerichtet und auch dort sichtbar, wo der Browser das Format nicht kennt. */
function useRawPhoto(id: string): { url: string | null; ratio: number; gone: boolean } {
  const [found, setFound] = useState<{ id: string; blob: Blob | null; ratio: number } | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    const load = async (): Promise<void> => {
      const { w, h, data } = await tasks.run('preview', { imageId: id, longest: 2000 }, { signal: stop.signal });
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
      if (!stop.signal.aborted) setFound({ id, blob, ratio: w / h });
    };
    load().catch(() => !stop.signal.aborted && setFound({ id, blob: null, ratio: 1 }));
    return () => stop.abort();
  }, [id]);
  const own = found?.id === id ? found : null;
  return { url: useObjectUrl(own?.blob ?? null), ratio: own?.ratio ?? 1, gone: own !== null && !own.blob };
}
function RawPhoto({ id, label, busy }: { id: string; label: string; busy?: boolean }) {
  const { url, ratio } = useRawPhoto(id);
  return <div className="plate-raw" style={{ '--ratio': ratio } as CSSProperties} data-busy={busy || undefined}>{url && <img src={url} alt={label} />}</div>;
}

const papers = (label: (l: { de: string; en: string }) => string, size: (w: number, h: number) => string) => PAPERS.filter((p) => p.id !== 'none' && p.w <= 300 && p.h <= 300).map((p) => ({ value: p.id, label: label(p.label), detail: size(p.w, p.h) }));

/** Ecken ziehen und die Rückseite antippen, alles auf dem Foto selbst. */
function Clarify({ work, ask, onBack, onLoose, onRead, onDone }: { work: Work; ask: Ask; onBack: () => void; onLoose: () => void; onRead: (input?: { corners?: Quad; turn?: Turn }) => void; onDone: () => Promise<void> }) {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const { url, ratio, gone } = useRawPhoto(work.imageId);
  const paper = useEditor((s) => s.doc.paper);
  const options = papers(label, (w, h) => t.size(f.number(w, 0), f.number(h, 0)));
  const [size, setSize] = useState(options.some((o) => o.value === paper.preset) ? paper.preset : 'A4P');
  const [quad, setQuad] = useState<Quad>(ask.kind === 'corners' || ask.kind === 'turn' ? ((ask.reading.corners as Quad | null) ?? EDGE) : ask.corners);
  // Hinten steht erst fest, wenn das Foto es zeigt oder jemand es sagt; bis dahin fehlen Stiftlinie und Schild.
  const seen = ask.kind === 'corners' && ask.reading.lens && !ask.reading.ask.includes('turn') ? ask.reading.turn : null;
  const [told, setTold] = useState<Turn | null>(null);
  const rear = told ?? seen;
  const [busy, setBusy] = useState(false);
  const finish = async (): Promise<void> => {
    if (ask.kind === 'corners') return onRead({ corners: quad, ...(told !== null && { turn: told }) });
    setBusy(true);
    try {
      if (ask.kind === 'sheet') await dragSheet(ask.i, quad);
      else {
        const p = PAPERS.find((x) => x.id === size)!;
        const { doc } = useEditor.getState();
        const own = doc.paper.preset === size ? doc.paper : { ...doc.paper, preset: p.id, w: p.w, h: p.h, matX: (300 - p.w) / 2, matY: (300 - p.h) / 2, rotation: 0 };
        const found = await tasks.run('looseSheet', { imageId: work.imageId, corners: quad, paper: own });
        if (!found) return notify({ tone: 'warning', title: { de: texts.unreadable.de, en: texts.unreadable.en } });
        await takePlate(work.imageId, { ask: [], corners: null, turn: 0, lens: found.lens, error: null, sheets: [found.sheet] }, true);
      }
      await onDone();
    } finally {
      setBusy(false);
    }
  };
  const turn = ask.kind === 'turn';
  const title = { corners: t.corners, turn: t.turn, sheet: t.sheetCorners, loose: t.onlySheet }[ask.kind];
  const text = { corners: t.cornersText, turn: t.turnText, sheet: t.sheetCornersText, loose: t.onlySheetText }[ask.kind];
  const at = ask.kind === 'corners' ? onPhoto(quad, rear ?? 0, ask.reading.lens) : null;
  const mid = (i: number): Point => [(quad[i]![0] + quad[(i + 1) % 4]![0]) / 2, (quad[i]![1] + quad[(i + 1) % 4]![1]) / 2];
  const side = (i: number): Turn => {
    // Die Kante im Bild, der diese Seite der Platte am nächsten liegt.
    const [x, y] = mid(i);
    return [y, 1 - x, 1 - y, x].reduce((m, v, k, all) => (v < all[m]! ? k : m), 0) as Turn;
  };
  return (
    <SimpleFrame
      back="back"
      middle={<DocName />}
      side={
        <>
          <div className="plate-head">
            <IconButton icon="pfeilL" size="md" label={t.back} onClick={onBack} />
            <h1>{title}</h1>
          </div>
          {ask.kind === 'corners' && ask.reading.ask.includes('corners') && <p>{t.cornersLost}</p>}
          <p>{text}</p>
          {(turn || ask.kind === 'corners') && <PlateSketch marks={turn ? 'back' : 'corners'} />}
          {ask.kind === 'corners' && (
            <>
              <p>{t.guide}</p>
              <div>
                <span className="ui-label">{t.backIs}</span>
                <Segmented full size="md" label={t.backIs} value={rear === null ? '' : `${rear}`} onChange={(v) => setTold(Number(v) as Turn)} options={t.sides.split('|').map((side, i) => ({ value: `${i}`, label: side }))} />
              </div>
            </>
          )}
          {gone && <Notice tone="warning" title={t.gone} />}
          {ask.kind === 'loose' && <Select label={t.paper} value={size} onChange={setSize} options={options} />}
          {ask.kind === 'corners' && (
            <Button size="md" icon="erkennen" onClick={() => onRead()}>
              {t.search}
            </Button>
          )}
          {ask.kind === 'corners' && (
            <Button variant="ghost" size="md" onClick={onLoose}>
              {t.noPlate}
            </Button>
          )}
        </>
      }
      foot={
        !turn && (
          <Button variant="primary" size="lg" full disabled={busy || !url} onClick={() => void finish().catch(report)}>
            {t.takeCorners}
          </Button>
        )
      }
    >
      <div className="plate-photo">
        {url && (
          <div className="plate-raw" style={{ '--ratio': ratio } as CSSProperties}>
            {turn ? (
              <>
                <img src={url} alt={t.photo} />
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <path d={`M${quad.map(([x, y]) => `${x * 100} ${y * 100}`).join('L')}Z`} vectorEffect="non-scaling-stroke" />
                </svg>
                {[0, 1, 2, 3].map((i) => {
                  const [x, y] = mid(i);
                  return (
                    <Button key={i} size="md" className="plate-edge" style={{ left: `${Math.min(0.86, Math.max(0.14, x)) * 100}%`, top: `${Math.min(0.95, Math.max(0.05, y)) * 100}%` }} onClick={() => onRead({ corners: quad, turn: side(i) })}>
                      {t.edges.split('|')[side(i)]}
                    </Button>
                  );
                })}
              </>
            ) : (
              <>
                <Corners src={url} ratio={ratio} value={quad} onChange={setQuad} label={t.photo} className="h-full" over={at && <PlateGuide at={at} pen={rear !== null} />} />
                {at && rear !== null && [{ word: t.behind, p: at([150, PLATE.minY]) }, { word: t.penLine, p: at([150, AREA.draw.minY]) }].map(({ word, p: [x, y] }) => (
                  <span key={word} className="plate-guide-word" style={{ left: `${x}%`, top: `${y}%` }} aria-hidden="true">
                    {word}
                  </span>
                ))}
              </>
            )}
          </div>
        )}
        {!turn && <p className="ui-hint">{t.arrows}</p>}
      </div>
    </SimpleFrame>
  );
}

/** Die Platte mit ihren Papieren; geschrieben wird gleich hier. */
function Ready({ plate, onFresh, onAsk }: { plate: Plate; onFresh: () => void; onAsk: (ask: Ask) => void }) {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const paper = useEditor((s) => s.doc.paper);
  const layers = useEditor((s) => s.doc.layers);
  const underlay = useEditor((s) => s.doc.underlay)!;
  const summary = useSummary();
  const { reading, loose } = plate;
  const { sheets } = reading;
  const first = Math.max(0, sheets.findIndex((s) => !s.doubts.length));
  const [picked, setPicked] = useState(first);
  const [place, setPlace] = useState<number | null>(null);
  const dead = useDead();
  const at = Math.min(picked, sheets.length - 1);
  const sheet = sheets[at];
  const unsure = sheet !== undefined && sheet.doubts.length > 0;
  const texted = Object.keys(plate.texts).filter((k) => layerFor(plate, k, layers)?.text.trim());
  const known = new Set(Object.values(plate.texts));
  const wanted = useRoute((s) => s.params.felder !== undefined);
  // Der Hauptweg geht in den Editor; im Foto schreibt, wer es will oder schon damit angefangen hat.
  const [writing, setWriting] = useState(wanted || texted.length > 0);
  const own = layers.some((l) => !known.has(l.id));

  const spot = (pose: SheetPose): SheetPose => (loose ? { ...pose, ...MAT_SPOT } : pose);
  const frame = useMemo(() => {
    const map = toPaper(loose ? { ...paper, ...MAT_SPOT } : paper);
    const box = loose ? { minX: -8, minY: -8, maxX: paper.w + 8, maxY: paper.h + 8 } : PLATE;
    // Ein Papier darf über die Platte hinausragen; auch dann ist es ganz zu sehen.
    const p = [...boxPoly(box), ...(loose ? [] : sheets.flatMap((s) => around(0, 0, s.pose.w, s.pose.h).map(sheetToMat(s.pose))))].map(map);
    const [xs, ys] = [p.map((q) => q[0]), p.map((q) => q[1])];
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  }, [paper, loose, sheets]);
  const areas = useMemo(() => {
    const map = toPaper(paper);
    return [boxPoly(PLATE), ...sheets.map((s) => around(0, 0, s.pose.w, s.pose.h).map(sheetToMat(s.pose)))].map((a) => a.map(map));
  }, [paper, sheets]);
  const under = useMemo(() => (
    <>
    <UnderlayImage underlay={{ ...underlay, visible: true, opacity: 1 }} whole>
      <svg className="plate-lines" viewBox={`${PLATE.minX} ${PLATE.minY} ${PLATE.maxX - PLATE.minX} ${PLATE.maxY - PLATE.minY}`} aria-hidden="true">
        {sheets.map((s, i) => (
          <SheetLines key={i} sheet={{ ...s, pose: loose ? { ...s.pose, ...MAT_SPOT } : s.pose }} on={i === at} />
        ))}
      </svg>
    </UnderlayImage>
    {dead && !loose && <dead.DeadZones paper={paper} on={areas} />}
    </>
  ), [underlay, sheets, at, loose, dead, paper, areas]);
  const title = (s: PlateSheet): string => {
    if (s.doubts.length) return t.doubtful;
    if (s.places.length) return t.form(s.places.length);
    if (s.ruling) return s.ruling.ruling === 'lined' ? t.lined : t.grid;
    const p = PAPERS.find((x) => x.id === s.pose.preset);
    return p ? label(p.label) : t.sheet;
  };
  const stage = {
    tool: null,
    frame,
    under,
    over: !writing ? sheets.map((s, n) => <Pick key={n} pose={spot(s.pose)} loose={loose} on={n === at} label={s.doubts.length ? t.doubtful : t.open(title(s))} onPick={() => pick(n)} />) : sheets.map((s, n) => s.places.length > 0 && !s.doubts.length && <Places key={n} sheet={{ ...s, pose: spot(s.pose) }} loose={loose} texts={s.places.map((_, i) => layerFor(plate, `${n}:${i}`, layers)?.text ?? '')} active={n === at ? place : null} onPick={(i) => { setPicked(n); setPlace(i); }} />),
  };

  const detail = (s: PlateSheet): string => {
    if (s.doubts.length) return t.faint;
    const { w, h, rotation: r } = s.pose;
    const size = t.size(f.number(w, 0), f.number(h, 0));
    if (loose) return size;
    return `${size}, ${Math.abs(r) < 0.05 ? t.straight : (r < 0 ? t.left : t.right)(f.number(Math.abs(r), 1))}`;
  };
  const adjust = (): void => onAsk({ kind: 'corners', reading: { ...reading, ask: [] } });
  const trace = (): void => onAsk({ kind: 'sheet', i: at, corners: sheetCorners(reading.lens!, sheet!) as Quad });
  const run = (p: Promise<unknown>): void => void p.catch(report);
  /** Wer aufs Papier zeigt, will darauf arbeiten; im Foto geschrieben wird auf dem gewählten. */
  function pick(i: number): void {
    setPicked(i);
    setPlace(null);
    if (!writing && !sheets[i]!.doubts.length) run(toEditor(i));
  }
  const drop = (): void => {
    setPicked(0);
    setPlace(null);
    run(dropSheet(at).then(settled));
  };
  // Steht schon auf mehreren Papieren etwas, bleibt die ganze Matte das Blatt.
  const onward = (): void => (sheet && new Set(texted.map((k) => k.split(':')[0])).size < 2 ? run(toEditor(at)) : leave());

  const list = sheets.length > 0 && (
    <ul className="plate-list" aria-label={t.sheets}>
      {sheets.map((s, i) => (
        <li key={i}>
          <button type="button" aria-pressed={i === at} onClick={() => pick(i)}>
            <Mini pose={s.pose} unsure={s.doubts.length > 0} />
            <span className="min-w-0">
              <strong>{title(s)}</strong>
              <span className="ui-hint block">{detail(s)}</span>
            </span>
            {s.doubts.length > 0 && <Icon name="warnung" size={18} className="text-warnung" />}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <SimpleFrame
      back="start"
      middle={<DocName />}
      end={<UndoRedo />}
      stage={stage}
      below={<Below />}
      side={
        <>
          <h1>{unsure ? t.isSheet : sheets.length ? t.found(sheets.length) : t.noneFound}</h1>
          {!writing && !unsure && sheets.length > 1 && <p>{t.choose}</p>}
          {list}
          {!sheets.length && <p>{t.noneText}</p>}
          {sheet && unsure && (
            <>
              <p>{label(SHEET_DOUBTS[sheet.doubts[0]!])}</p>
              <div className="plate-question">
                <Fact icon="warnung" title={sheet.doubts.includes('outline') ? t.poor : t.poorMm(f.unit(f.number(sheet.error, 0), 'mm'))} text={t.poorText} />
                <Button size="lg" full icon="ziehen" onClick={trace}>
                  {t.trace}
                </Button>
                <Menu
                  fit
                  items={papers(label, (w, h) => t.size(f.number(w, 0), f.number(h, 0))).map((p) => ({ id: p.value, label: `${p.label}, ${p.detail}`, run: () => { const x = PAPERS.find((q) => q.id === p.value)!; run(sizeSheet(at, x.w, x.h).then(settled)); } }))}
                >
                  <Button size="lg" full iconEnd="runter">
                    {t.giveSize}
                  </Button>
                </Menu>
                <Button variant="ghost" size="lg" full onClick={drop}>
                  {t.nothing}
                </Button>
              </div>
              <p className="ui-hint">{t.brighter}</p>
            </>
          )}
          {sheet && !unsure && (
            <>
              {!writing ? (
                <>
                  {!loose && own && onSheet(paper, sheet.pose) && <p>{t.isHere}</p>}
                  <Button size="md" icon="text" className="plate-in" onClick={() => setWriting(true)}>
                    {sheets.length === 1 && sheet.places.length ? t.fillIn : t.inPhoto}
                  </Button>
                </>
              ) : (
                <>
                  <Words key={`${at}:${place}`} plate={plate} id={place === null ? `${at}` : `${at}:${place}`} name={place === null ? t.textOn : t.textIn(place + 1)} title={title(sheet)} />
                  {sheet.places.length > 0 && (place === null ? <p className="ui-hint">{t.hint}</p> : <Button variant="ghost" size="md" className="plate-left" onClick={() => setPlace(null)}>{t.whole}</Button>)}
                </>
              )}
            </>
          )}
          {!unsure && (
            <div className="plate-facts">
              {loose ? <Fact icon="info" title={t.looseTitle} text={t.looseText} /> : (sheet ?? reading).error !== null && <Fact icon={reading.ask.includes('mat') ? 'warnung' : 'ort'} title={t.accurate(f.unit(f.number(Math.max((sheet ?? reading).error!, 0.1), 1), 'mm'))} text={reading.ask.includes('mat') ? label(PLATE_QUESTIONS.mat) : t.from} />}
              <div className="plate-ways">
                {!loose && (
                  <div>
                    <Button size="md" onClick={adjust}>
                      {t.adjust}
                    </Button>
                    {sheet && !texted.length && <IconButton icon="drehen" size="md" label={t.turnSheet} onClick={() => run(turnSheet(at))} />}
                  </div>
                )}
                <div>
                  {!loose && (
                    <Button variant="ghost" size="md" onClick={() => onAsk({ kind: 'sheet', i: sheets.length, corners: EDGE })}>
                      {t.missing}
                    </Button>
                  )}
                  <Button variant="ghost" size="md" onClick={onFresh}>
                    {t.fresh}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      }
      foot={
        unsure ? (
          <Button variant="primary" size="lg" full onClick={drop}>
            {t.without}
          </Button>
        ) : (
          <>
            <span className="ui-hint ui-num flex justify-between">
              <span>{texted.length ? t.written(texted.length) : ''}</span>
              <span>{summary && summary.seconds > 0 ? t.about(f.duration(summary.seconds)) : ''}</span>
            </span>
            <Button variant="primary" size="lg" full onClick={onward}>
              {t.onward}
            </Button>
            {writing && (
              <Button size="lg" full disabled={!layers.length} onClick={() => go('export')}>
                {t.output}
              </Button>
            )}
          </>
        )
      }
    />
  );
}

function Below() {
  const t = useTexts(texts);
  const zoom = useZoom(view);
  return (
    <>
      <span className="ui-hint plate-under">{t.under}</span>
      <Zoomer zoom={zoom} onIn={() => view.zoomStep(true)} onOut={() => view.zoomStep(false)} onFit={() => view.fit()} />
    </>
  );
}

const Fact = ({ icon, title, text }: { icon: 'ort' | 'warnung' | 'info'; title: string; text: string }) => (
  <div className="plate-fact" data-icon={icon}>
    <Icon name={icon} size={18} />
    <div>
      <span>{title}</span>
      <p className="ui-hint">{text}</p>
    </div>
  </div>
);

function Mini({ pose, unsure }: { pose: SheetPose; unsure: boolean }) {
  const k = 38 / Math.hypot(pose.w, pose.h);
  return (
    <svg width={38} height={44} viewBox="-19 -22 38 44" aria-hidden="true" data-unsure={unsure || undefined}>
      <rect x={(-pose.w * k) / 2} y={(-pose.h * k) / 2} width={pose.w * k} height={pose.h * k} transform={`rotate(${pose.rotation})`} />
    </svg>
  );
}

const points = (pose: SheetPose, list: readonly Point[]): string => list.map(sheetToMat(pose)).map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L');
const around = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

function SheetLines({ sheet, on }: { sheet: PlateSheet; on: boolean }) {
  const { pose, ruling, places } = sheet;
  const rules = useMemo(() => {
    if (!ruling) return '';
    const out: string[] = [];
    for (let y = ruling.rulingTop; y < pose.h - 2; y += ruling.rulingSpacing) out.push(`M${points(pose, [[4, y], [pose.w - 4, y]])}`);
    return out.join('');
  }, [ruling, pose]);
  return (
    <g data-on={on || undefined} data-unsure={sheet.doubts.length > 0 || undefined}>
      {rules && ruling?.ruling === 'lined' && <path className="plate-rule" d={rules} />}
      {places.map((p, i) => (
        <path key={i} className="plate-place" data-kind={p.kind} d={p.kind === 'box' ? `M${points(pose, around(p.x, p.y, p.w, p.h))}Z` : `M${points(pose, [[p.x, p.baseline ?? p.y], [p.x + p.w, p.baseline ?? p.y]])}`} />
      ))}
      <path className="plate-sheet" d={`M${points(pose, around(0, 0, pose.w, pose.h))}Z`} />
      {on && around(0, 0, pose.w, pose.h).map(sheetToMat(pose)).map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.4} />)}
    </g>
  );
}

/** Ein Papier im Foto zum Antippen. */
function Pick({ pose, loose, on, label, onPick }: { pose: SheetPose; loose: boolean; on: boolean; label: string; onPick: () => void }) {
  const paper = useEditor((s) => s.doc.paper);
  const scale = useZoom(view) * ACTUAL;
  const spot = loose ? { ...paper, ...MAT_SPOT } : paper;
  return (
    <Anchored at={toPaper(spot)(sheetToMat(pose)([pose.w / 2, pose.h / 2]))} shift={[-0.5, -0.5]}>
      <button type="button" className="plate-pick" aria-label={label} data-on={on || undefined} style={{ width: pose.w * scale, height: pose.h * scale, transform: `rotate(${pose.rotation - spot.rotation}deg)` }} onClick={onPick} />
    </Anchored>
  );
}

/** Die Felder eines Formulars zum Antippen. Leere tragen ein Plus. */
function Places({ sheet, loose, texts: filled, active, onPick }: { sheet: PlateSheet; loose: boolean; texts: readonly string[]; active: number | null; onPick: (i: number) => void }) {
  const t = useTexts(texts);
  const paper = useEditor((s) => s.doc.paper);
  const scale = useZoom(view) * ACTUAL;
  const map = toPaper(loose ? { ...paper, ...MAT_SPOT } : paper);
  const own = sheetToMat(sheet.pose);
  const turned = sheet.pose.rotation - (loose ? 0 : paper.rotation);
  const box = (p: Place): { x: number; y: number; w: number; h: number } => (p.kind === 'box' ? p : { x: p.x, y: (p.baseline ?? p.y) - Math.max(5, Math.min(9, p.h)), w: p.w, h: Math.max(5, Math.min(9, p.h)) });
  return sheet.places.map((p, i) => {
    const b = box(p);
    return (
      <Anchored key={i} at={map(own([b.x + b.w / 2, b.y + b.h / 2]))} shift={[-0.5, -0.5]}>
        <button type="button" className="plate-field" aria-pressed={i === active} aria-label={t.field(i + 1, filled[i]!)} data-empty={!filled[i]?.trim() || undefined} style={{ width: b.w * scale, height: b.h * scale, transform: `rotate(${turned}deg)` }} onClick={() => onPick(i)}>
          {!filled[i]?.trim() && <Icon name="plus" size={14} />}
        </button>
      </Anchored>
    );
  });
}

function Words({ plate, id, name, title }: { plate: Plate; id: string; name: string; title: string }) {
  const t = useTexts(texts);
  const text = useEditor((s) => layerFor(plate, id, s.doc.layers)?.text ?? null);
  const [draft, setDraft] = useState('');
  const field = id.includes(':');
  return (
    <div>
      <label className="mb-2 block font-medium" htmlFor="plate-words">
        {name}
      </label>
      <TextArea
        id="plate-words"
        rows={field ? 3 : 6}
        autoFocus={field}
        value={text ?? draft}
        placeholder={t.placeholder}
        onChange={(e) => {
          setDraft(e.target.value);
          void writeOn(id, title, e.target.value).catch(report);
        }}
      />
    </div>
  );
}
