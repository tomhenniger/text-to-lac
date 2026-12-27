import { useTexts } from '../i18n/index.ts';
import { type Mode, useSettings } from '../store/settings.ts';
import { IconButton } from '../ui/button.tsx';
import { Segmented } from '../ui/choice.tsx';
import { useDensity } from '../ui/context.tsx';
import { runId, useCommand } from './commands.ts';
import { setMode } from './route.ts';
import { texts } from './texts.ts';

/** Teile, die in den Leisten beider Modi vorkommen. */

export function ModeSwitch() {
  const t = useTexts(texts);
  const mode = useSettings((s) => s.mode);
  const size = useDensity() === 'pro' ? 'sm' : 'md';
  return <Segmented<Mode> size={size} label={t.mode} value={mode} onChange={setMode} options={[{ value: 'simple', label: t.simple }, { value: 'pro', label: t.pro }]} />;
}

export function UndoRedo() {
  const t = useTexts(texts);
  const undo = useCommand('app.undo');
  const redo = useCommand('app.redo');
  return (
    <div className="ui-group">
      <IconButton icon="zurueck" label={undo.disabled ? t.undo : undo.label} shortcut={undo.shortcut} disabled={undo.disabled} onClick={undo.onClick} />
      <IconButton icon="vor" label={redo.disabled ? t.redo : redo.label} shortcut={redo.shortcut} disabled={redo.disabled} onClick={redo.onClick} />
    </div>
  );
}

export const HelpButton = () => {
  const t = useTexts(texts);
  return <IconButton icon="hilfe" label={t.help} onClick={() => runId('app.search')} />;
};
