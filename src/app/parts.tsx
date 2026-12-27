import { type FormEvent, useState } from 'react';
import { useTexts } from '../i18n/index.ts';
import { edit, useEditor } from '../store/editor.ts';
import { type Mode, useSettings } from '../store/settings.ts';
import { Button, IconButton } from '../ui/button.tsx';
import { Segmented } from '../ui/choice.tsx';
import { useDensity } from '../ui/context.tsx';
import { Field } from '../ui/field.tsx';
import { Popover } from '../ui/overlay.tsx';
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

/** Name des Dokuments; ein Klick öffnet das Feld zum Umbenennen. */
export function DocName({ chevron }: { chevron?: boolean }) {
  const t = useTexts(texts);
  const name = useEditor((s) => s.doc.name);
  const [open, setOpen] = useState(false);
  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const next = (new FormData(e.currentTarget).get('name') as string).trim().slice(0, 200);
    if (next && next !== name) edit({ de: `Projekt in „${next}“ umbenannt`, en: `Renamed project to “${next}”` }, (d) => ({ ...d, name: next }));
    setOpen(false);
  };
  return (
    <Popover label={t.docName} open={open} onOpenChange={setOpen} align="center" width={280} trigger={<Button variant="ghost" className="min-w-0" {...(chevron && { iconEnd: 'runter' as const })}><span className={`ui-truncate ${chevron ? '' : 'font-semibold'}`}>{name}</span></Button>}>
      <form onSubmit={submit}>
        <Field label={t.docName} name="name" defaultValue={name} maxLength={200} autoComplete="off" onFocus={(e) => e.currentTarget.select()} />
      </form>
    </Popover>
  );
}

export const HelpButton = () => {
  const t = useTexts(texts);
  return <IconButton icon="hilfe" label={t.help} onClick={() => runId('app.search')} />;
};
