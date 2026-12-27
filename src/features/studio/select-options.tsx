import { useCommand } from '../../app/commands.ts';
import { useTexts } from '../../i18n/index.ts';
import { useEditor } from '../../store/editor.ts';
import { setSettings, useSettings } from '../../store/settings.ts';
import { IconButton } from '../../ui/button.tsx';
import { Segmented, Switch } from '../../ui/choice.tsx';
import type { IconName } from '../../ui/icon.tsx';
import { Select } from '../../ui/menu.tsx';
import { SliderField } from '../../ui/slider.tsx';
import { setStudio, useStrokes, useStudio } from './state.ts';
import { texts } from './texts.ts';

const EDGES = [['left', 'alLinks'], ['centerX', 'alMitteH'], ['right', 'alRechts'], ['top', 'alOben'], ['centerY', 'alMitteV'], ['bottom', 'alUnten']] as const;

/** Optionen des Auswahlwerkzeugs. */
export default function SelectOptions() {
  const t = useTexts(texts);
  const snap = useSettings((s) => s.snap);
  const guides = useSettings((s) => s.guides);
  const pick = useStudio((s) => s.pick);
  return (
    <>
      <span className="ui-quiet ui-wide pl-3">{t.pickWhat}</span>
      <Segmented label={t.pickWhat} value={pick} onChange={(v) => setStudio({ pick: v })} options={[{ value: 'layer', label: t.pickLayer }, { value: 'stroke', label: t.pickStroke }]} />
      <span className="ui-sep" />
      {pick === 'layer' ? <LayerOptions /> : <StrokeOptions />}
      <span className="ui-sep" />
      <Switch inline checked={snap} onChange={(v) => setSettings({ snap: v })}>
        {t.snap}
      </Switch>
      {/* Hochkant reicht der Platz nicht; der Schalter steht auch im Menü „Ansicht“. */}
      <span className="max-[900px]:hidden">
        <Switch inline checked={guides} onChange={(v) => setSettings({ guides: v })}>
          {t.guides}
        </Switch>
      </span>
    </>
  );
}

function LayerOptions() {
  const t = useTexts(texts);
  const several = useEditor((s) => s.selection.length > 1);
  const alignTo = useStudio((s) => s.alignTo);
  return (
    <>
      <div className="ui-group" role="group" aria-label={t.alignGroup}>
        {EDGES.map(([edge, icon]) => (
          <CommandButton key={edge} id={`studio.align-${edge}`} icon={icon} />
        ))}
      </div>
      <span className="ui-quiet ui-wide">{t.alignTo}</span>
      <Select className="ui-wide" label={t.alignTarget} value={several ? alignTo : 'sheet'} onChange={(v) => setStudio({ alignTo: v })} options={[{ value: 'sheet', label: t.toSheet }, { value: 'selection', label: t.toSelection, disabled: !several }]} />
      <span className="ui-sep" />
      <div className="ui-group">
        <CommandButton id="studio.flip-vertical" icon="spiegelH" />
        <CommandButton id="studio.flip-horizontal" icon="spiegelV" />
        <CommandButton id="studio.turn" icon="drehen" />
      </div>
    </>
  );
}

function StrokeOptions() {
  const t = useTexts(texts);
  const layer = useEditor((s) => (s.selection.length === 1 ? s.doc.layers.find((l) => l.id === s.selection[0]) : undefined));
  const strokes = useStrokes();
  const n = layer?.type === 'path' && strokes.layer === layer.id ? strokes.picked.length : 0;
  const smooth = useStudio((s) => s.smooth);
  const remove = useCommand('studio.delete');
  if (layer && layer.type !== 'path')
    return (
      <>
        <span className="ui-quiet">{t.notStrokes}</span>
        <CommandButton id="studio.to-strokes" icon="tausch" wide />
      </>
    );
  return (
    <>
      <span className="ui-quiet ui-num" role="status">{n ? t.strokesPicked(n) : t.pickAStroke}</span>
      <div className="ui-group">
        <CommandButton id="studio.smooth-strokes" icon="wellen" />
        <CommandButton id="studio.join-strokes" icon="kette" />
        <IconButton icon="papierkorb" {...remove} label={t.deleteStrokes} disabled={!n} />
      </div>
      <div className="w-44 flex-none">
        <SliderField label={t.smooth} value={smooth} min={0.05} max={2} step={0.05} unit="mm" onChange={(v) => setStudio({ smooth: v })} />
      </div>
    </>
  );
}

export function CommandButton({ id, icon, wide }: { id: string; icon: IconName; wide?: boolean }) {
  const c = useCommand(id);
  return wide ? (
    <button type="button" className="ui-btn" data-variant="outline" disabled={c.disabled} onClick={c.onClick}>
      {c.label}
    </button>
  ) : (
    <IconButton icon={icon} {...c} />
  );
}
