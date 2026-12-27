import './export.css';
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { redraw, useDrawings } from '../../app/drawings.ts';
import { download } from '../../app/files.ts';
import { errorLabel } from '../../app/notify.ts';
import { penName, penSort } from '../../app/pens.ts';
import { back, showSheet } from '../../app/route.ts';
import { SimpleFrame } from '../../app/simple-frame.tsx';
import { clipToMachine, findViolations, reachable } from '../../engine/output/guard.ts';
import { PAPERS } from '../../engine/papers.ts';
import type { Label } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { edit, flush, markCopied, useEditor } from '../../store/editor.ts';
import { fileName } from '../../store/files.ts';
import { exportProject } from '../../store/library.ts';
import { activePrinter, usePrinters } from '../../store/printers.ts';
import { Button } from '../../ui/button.tsx';
import { OptionList, Switch } from '../../ui/choice.tsx';
import { Field } from '../../ui/field.tsx';
import { Icon, type IconName } from '../../ui/icon.tsx';
import { DrawnCheck, InkChip } from '../../ui/ink.tsx';
import { ReorderList } from '../../ui/reorder.tsx';
import { Busy, Empty, Notice } from '../../ui/status.tsx';
import { type Format, type Routed, useChoice, useRouted } from './job.ts';
import { arrange, besideSheet, type Fix, fixes, type Step, strokesOutside } from './plan.ts';
import { build } from './save.ts';
import { Simulation } from './simulation.tsx';
import { texts } from './texts.ts';

const NO_CLIP = { de: 'Blatt für die Maschine angepasst', en: 'Adjusted the sheet for the machine' } as const;

export default function Export() {
  const t = useTexts(texts);
  const doc = useEditor((s) => s.doc);
  const { routed, waiting, failed } = useRouted();
  const middle = <h1 className="ui-truncate font-semibold">{t.title(doc.name)}</h1>;
  const nothing = !doc.layers.some((l) => l.visible) || (!waiting && routed !== null && !routed.groups.length && !failed.length);
  if (nothing || !routed)
    return (
      <SimpleFrame back="back" middle={middle}>
        <div className="grid h-full place-items-center">
          {nothing ? (
            <Empty text={t.empty}>
              <Button onClick={() => showSheet()}>{t.emptyAction}</Button>
            </Empty>
          ) : (
            <Busy label={t.waiting} onCancel={back} />
          )}
        </div>
      </SimpleFrame>
    );
  return <Ready routed={routed} waiting={waiting} failed={failed} middle={middle} />;
}

type Saving = { state: 'idle' } | { state: 'busy' } | { state: 'done'; file: string; zip: boolean; format: Format } | { state: 'failed'; error: Label };

function Ready({ routed, waiting, failed, middle }: { routed: Routed; waiting: boolean; failed: ReturnType<typeof useRouted>['failed']; middle: ReactNode }) {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const id = useId();
  const { doc, paper } = routed;
  const { offset } = usePrinters(activePrinter);
  const [choice, choose] = useChoice();
  const { format, order, split, clip } = choice;
  const machine = format === 'lac';
  const errors = useDrawings((s) => s.byLayer);

  const found = useMemo(() => findViolations(routed.groups, offset), [routed, offset]);
  const cut = strokesOutside(found);
  const plan = useMemo(() => arrange(clip && found.length ? clipToMachine(routed.groups, offset) : routed.groups, order), [routed, offset, clip, found, order]);
  const violations = useMemo(() => (machine ? findViolations(plan.groups, offset) : []), [machine, plan, offset]);
  const ways = useMemo(() => (violations.length ? fixes(doc, routed.groups, offset) : []), [violations, doc, routed, offset]);
  const beside = useMemo(() => besideSheet(plan.groups, paper), [plan, paper]);
  const area = useMemo(() => reachable('draw', offset), [offset]);
  const locked = violations.length > 0;

  const nameOf = (s: Step): string => (s.pen ? label(penName(s.pen)) : t.blade);
  const title = choice.name ?? doc.name;
  const parts = split && plan.steps.length > 1 && (format === 'lac' || format === 'svg') ? plan.steps : null;
  const extension = parts ? 'zip' : format;

  const [saving, setSaving] = useState<Saving>({ state: 'idle' });
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  // Was gebaut ist, gilt nur, solange sich nichts mehr ändert.
  const [built, setBuilt] = useState<unknown[]>([]);
  const state: Saving = saving.state === 'done' && [plan, format, split, title].some((v, i) => v !== built[i]) ? { state: 'idle' } : saving;

  const save = async (): Promise<void> => {
    const mine = (stop.current = new AbortController());
    setSaving({ state: 'busy' });
    setBuilt([plan, format, split, title]);
    try {
      let file = fileName(title, extension);
      if (format === 'handschrift') {
        await flush();
        download(await exportProject(doc), file);
        markCopied(doc);
      } else {
        const made = await build(format, title, parts ? parts.map((s) => ({ name: nameOf(s), groups: s.groups })) : [{ name: '', groups: plan.groups }], paper, offset, mine.signal);
        file = made.name;
        download(made.blob, file);
      }
      setSaving({ state: 'done', file, zip: parts !== null, format });
    } catch (e) {
      if (mine.signal.aborted) setSaving({ state: 'idle' });
      else {
        if (!(e instanceof Error && 'label' in e)) console.error(e);
        setSaving({ state: 'failed', error: errorLabel(e) });
      }
    }
  };

  const formats = (
    <div>
      <span className="ex-name" id={`${id}f`}>
        {locked ? t.otherFormats : t.format}
      </span>
      <OptionList
        className="ex-formats"
        label={t.format}
        value={format}
        onChange={(next) => choose({ format: next })}
        options={([['lac', t.suite], ['svg', t.vector], ['png', t.image], ['handschrift', t.project]] as const).map(([value, text]) => ({ value, label: text }))}
      >
        {(o) => (
          <>
            <span>{o.label}</span>
            <span className="ui-quiet">.{o.value}</span>
          </>
        )}
      </OptionList>
    </div>
  );

  const taller = Math.round(paper.h - (area.maxY - area.minY));
  const paperName = PAPERS.find((p) => p.id === paper.preset);
  const trouble = locked && (
    <>
      <Notice title={t.outside(strokesOutside(violations))}>{paper.rotation % 180 === 0 && taller > 0 ? t.taller(paperName ? label(paperName.label) : t.customPaper, f.mm(taller, 0)) : t.beyond}</Notice>
      <div>
        <span className="ex-name">{t.waysOn}</span>
        <ul className="ex-ways">
          {ways.map((w) => (
            <Way key={w.kind} {...wayText(w)} onClick={() => edit(NO_CLIP, w.apply)} />
          ))}
          <Way icon="schere" title={t.cut} hint={t.cutHint(cut)} onClick={() => choose({ clip: true })} />
        </ul>
      </div>
    </>
  );
  function wayText(w: Fix): { icon: IconName; title: string; hint: string } {
    if (w.kind === 'turn') return { icon: 'drehen', title: t.turn, hint: t.turnHint };
    if (w.kind === 'lay') return { icon: 'ziehen', title: t.lay, hint: t.layHint };
    if (w.kind === 'shift') {
      const vertical = Math.abs(w.dy) >= Math.abs(w.dx);
      return {
        icon: vertical ? (w.dy > 0 ? 'pfeilRunter' : 'ziehen') : w.dx > 0 ? 'pfeilR' : 'pfeilL',
        title: vertical ? (w.dy > 0 ? t.shiftDown : t.shiftUp) : w.dx > 0 ? t.shiftRight : t.shiftLeft,
        hint: t.shiftHint(f.mm(Math.ceil(Math.hypot(w.dx, w.dy)), 0)),
      };
    }
    return { icon: 'verkleinern', title: t.shrink(f.percent(w.by)), hint: w.size ? t.shrinkText(f.mm(w.size * w.by), f.mm(w.size)) : t.shrinkHint };
  }

  const lead = (
    <>
      {failed.map((l) => (
        <Notice
          key={l.id}
          tone="warning"
          title={t.missing(l.name)}
          actions={
            <Button size="md" onClick={() => redraw(l.id)}>
              {t.retry}
            </Button>
          }
        >
          {errors.get(l.id)?.error && label(errors.get(l.id)!.error!)}
        </Notice>
      ))}
      {formats}
      <div>
        <label className="ex-name" htmlFor={`${id}n`}>
          {t.fileName}
        </label>
        <Field id={`${id}n`} value={title} maxLength={80} onChange={(e) => choose({ name: e.target.value })} end={`.${extension}`} />
      </div>
    </>
  );
  const settings = (
    <>
      {(format === 'lac' || format === 'svg') && (
        <div>
          <div className="ex-name">
            {t.pens}
            <span className="ui-quiet">{t.changes(plan.steps.length - 1)}</span>
          </div>
          <ReorderList
            className="ex-pens"
            label={t.pens}
            items={plan.steps}
            tall
            onReorder={(ids) => choose({ order: ids })}
            render={(s) => (
              <>
                <Icon name="griff" size={16} />
                {s.pen ? <InkChip color={s.pen.color} /> : <Icon name="schere" size={16} />}
                <span className="ui-grow">
                  <span className="font-medium">{nameOf(s)}</span>
                  {s.pen && (
                    <small>
                      {label(penSort(s.pen))}
                      {machine && !s.exact && s.preset && ` · ${t.nearest(label(s.preset.label))}`}
                    </small>
                  )}
                </span>
                <span className="ui-quiet ui-num">{f.duration(s.to - s.from)}</span>
              </>
            )}
          />
          {plan.steps.length > 1 && (
            <Switch checked={split} onChange={(v) => choose({ split: v })}>
              {t.split}
            </Switch>
          )}
        </div>
      )}
      {machine && !split && plan.steps.some((s) => s.sameInSuite) && (
        <Notice
          tone="warning"
          title={t.same}
          actions={
            <Button size="md" onClick={() => choose({ split: true })}>
              {t.split}
            </Button>
          }
        >
          {t.sameHint}
        </Notice>
      )}
      {beside > 0 && machine && (
        <Notice tone="warning" title={t.beside(beside)}>
          {t.besideHint}
        </Notice>
      )}
      <dl className="ex-facts">
        {machine ? (
          <>
            <Fact name={t.machine}>{t.machineName}</Fact>
            {(offset.dx !== 0 || offset.dy !== 0) && <Fact name={t.offset}>{`${f.number(offset.dx, 1)} / ${f.mm(offset.dy)}`}</Fact>}
          </>
        ) : (
          <Fact name={t.sheet}>{`${f.number(paper.w, paper.w % 1 ? 1 : 0)} × ${f.mm(paper.h, paper.h % 1 ? 1 : 0)}`}</Fact>
        )}
        {format === 'png' && <Fact name={t.resolution}>{f.unit(f.number(300), 'dpi')}</Fact>}
        <Fact name={t.path}>{t.pathValue(f.meters(plan.line.drawLength), f.number(plan.strokes))}</Fact>
        {machine && <Fact name={t.duration}>{f.aboutDuration(plan.line.duration)}</Fact>}
      </dl>
      {machine && <p>{t.durationHint}</p>}
      {machine && plan.steps.length > 1 && !split && <p>{t.changeHint}</p>}
    </>
  );

  const foot = (
    <>
      <div className="ex-state" role="status">
        {state.state === 'done' ? (
          <>
            <DrawnCheck key={state.file} size={18} />
            <span>
              {t.saved(state.file)}. {state.format === 'lac' && (state.zip ? t.savedZip : t.savedLac)}
            </span>
          </>
        ) : state.state === 'failed' ? (
          <span className="text-fehler">{label(state.error)}</span>
        ) : state.state === 'busy' ? (
          <span className="ui-quiet">{t.saving}</span>
        ) : waiting ? (
          <span className="ui-quiet">{t.waiting}</span>
        ) : locked ? (
          <span className="ui-quiet">{t.locked}</span>
        ) : !machine ? null : clip && cut ? (
          <>
            <Icon name="schere" size={16} />
            {t.cutOff(cut)}
            <Button variant="ghost" size="sm" onClick={() => choose({ clip: false })}>
              {t.undoCut}
            </Button>
          </>
        ) : (
          <>
            <Icon name="haken" size={16} />
            {t.allInside}
          </>
        )}
      </div>
      {state.state === 'busy' ? (
        <Button size="lg" full onClick={() => stop.current?.abort()}>
          {t.cancel}
        </Button>
      ) : (
        <Button variant="primary" size="lg" full icon="runterladen" disabled={locked || waiting || !plan.groups.length} onClick={() => void save()}>
          {parts ? t.saveMany(parts.length) : t.save}
        </Button>
      )}
    </>
  );

  return (
    <SimpleFrame
      back="back"
      middle={middle}
      {...(!locked && { lead })}
      side={
        locked ? (
          <>
            {trouble}
            {formats}
          </>
        ) : (
          settings
        )
      }
      foot={foot}
    >
      <Simulation key={doc.id} plan={plan} paper={paper} area={area} violations={violations} nameOf={nameOf} />
    </SimpleFrame>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

const Way = ({ icon, title, hint, onClick }: { icon: IconName; title: string; hint: string; onClick: () => void }) => (
  <li>
    <button type="button" onClick={onClick}>
      <Icon name={icon} size={20} />
      <span>
        <strong>{title}</strong>
        <small>{hint}</small>
      </span>
    </button>
  </li>
);
