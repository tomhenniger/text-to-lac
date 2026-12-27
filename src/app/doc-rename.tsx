import { type FormEvent, type ReactElement, useState } from 'react';
import { useTexts } from '../i18n/index.ts';
import { edit, useEditor } from '../store/editor.ts';
import { Field } from '../ui/field.tsx';
import { Popover } from '../ui/overlay.tsx';
import { texts } from './texts.ts';

/** Das Feld zum Umbenennen unter seinem Knopf. Kommt erst mit dem ersten Klick und ist dann offen. */
export default function DocRename({ trigger }: { trigger: ReactElement }) {
  const t = useTexts(texts);
  const name = useEditor((s) => s.doc.name);
  const [open, setOpen] = useState(true);
  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const next = (new FormData(e.currentTarget).get('name') as string).trim().slice(0, 200);
    if (next && next !== name) edit({ de: `Projekt in „${next}“ umbenannt`, en: `Renamed project to “${next}”` }, (d) => ({ ...d, name: next }));
    setOpen(false);
  };
  return (
    <Popover label={t.docName} open={open} onOpenChange={setOpen} align="center" width={280} trigger={trigger}>
      <form onSubmit={submit}>
        <Field label={t.docName} name="name" defaultValue={name} maxLength={200} autoComplete="off" onFocus={(e) => e.currentTarget.select()} />
      </form>
    </Popover>
  );
}
