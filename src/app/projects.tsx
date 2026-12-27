import { useState } from 'react';
import { useFormat } from '../i18n/format.ts';
import { defineTexts, useTexts } from '../i18n/index.ts';
import { useEditor } from '../store/editor.ts';
import { deleteDoc, loadDoc, saveDoc, useLibrary } from '../store/library.ts';
import { Button, IconButton } from '../ui/button.tsx';
import { Dialog } from '../ui/overlay.tsx';
import { newDocument, openSaved } from './files.ts';
import { notify, report } from './notify.ts';
import { showSheet } from './route.ts';
import { DocThumb } from './thumb.tsx';
import { openOverlay } from './ui-state.ts';
import './projects.css';

const texts = defineTexts({
  title: { de: 'Alle Projekte', en: 'All projects' },
  none: { de: 'Hier stehen deine Projekte, sobald du etwas geschrieben oder gezeichnet hast.', en: 'Your projects appear here once you have written or drawn something.' },
  more: { de: 'Ältere zeigen', en: 'Show older' },
  close: { de: 'Schließen', en: 'Close' },
  remove: { de: (name: string) => `„${name}“ löschen`, en: (name: string) => `Delete “${name}”` },
  removed: { de: (name: string) => `„${name}“ ist gelöscht.`, en: (name: string) => `“${name}” was deleted.` },
  restore: { de: 'Wiederherstellen', en: 'Restore' },
});
const PAGE = 12;

async function remove(id: string): Promise<void> {
  // Ein offenes Projekt schreibt sich beim Wechsel noch einmal: erst wechseln, dann löschen.
  if (useEditor.getState().doc.id === id) await newDocument();
  const doc = await loadDoc(id);
  if (!doc) return;
  await deleteDoc(id);
  notify({ tone: 'info', title: { de: texts.removed.de(doc.name), en: texts.removed.en(doc.name) }, actions: [{ label: texts.restore, run: () => void saveDoc(doc).catch(report) }] });
}

/** Alle gespeicherten Projekte zum Öffnen und Löschen. Start und Menü zeigen nur die letzten. */
export default function Projects() {
  const t = useTexts(texts);
  const f = useFormat();
  const docs = useLibrary((s) => s.docs);
  const [count, setCount] = useState(PAGE);
  const close = (): void => openOverlay(null);
  return (
    <Dialog title={t.title} open onClose={close} width={560} actions={<Button onClick={close}>{t.close}</Button>}>
      {docs.length ? (
        <ul className="projects">
          {docs.slice(0, count).map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => void openSaved(d.id).then(() => { close(); showSheet(); }).catch(report)}>
                <span className="projects-thumb">
                  <DocThumb id={d.id} version={d.updatedAt} landscape={36} portrait={48} />
                </span>
                <span className="min-w-0">
                  <span className="ui-truncate block font-semibold">{d.name}</span>
                  <span className="ui-quiet block">{f.date(new Date(d.updatedAt))}</span>
                </span>
              </button>
              <IconButton icon="papierkorb" size="md" label={t.remove(d.name)} onClick={() => void remove(d.id).catch(report)} />
            </li>
          ))}
        </ul>
      ) : (
        <p>{t.none}</p>
      )}
      {docs.length > count && <Button variant="ghost" onClick={() => setCount((n) => n + PAGE)}>{t.more}</Button>}
    </Dialog>
  );
}
