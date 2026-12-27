import { lazy, Suspense, useEffect, useState } from 'react';
import { useLabel, useTexts } from '../i18n/index.ts';
import { Button, IconButton } from '../ui/button.tsx';
import { Notice } from '../ui/status.tsx';
import { dropTarget, handlerFor, openFiles } from './files.ts';
import { notify, report, useNotice } from './notify.ts';
import { showSheet, useRoute } from './route.ts';
import { texts } from './texts.ts';
import { sheet, useOverlay } from './ui-state.ts';

const load = () => import('./dialogs.tsx');
const Dialogs = lazy(load);

/** Was über allem liegt: Dialoge, Meldungen, Ablage für gezogene Dateien. */
export function Overlays() {
  const open = useOverlay((s) => s.open);
  const [used, setUsed] = useState(false);
  if (open && !used) setUsed(true);
  useEffect(() => {
    // Gehört nicht zum Start, soll beim ersten ⌘K aber sofort da sein.
    const timer = setTimeout(() => void load().catch(() => undefined), 1000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      {used && (
        <Suspense>
          <Dialogs />
        </Suspense>
      )}
      <Toast />
      <DropZone />
    </>
  );
}

function Toast() {
  const t = useTexts(texts);
  const label = useLabel();
  const notice = useNotice((s) => s.notice);
  const id = useNotice((s) => s.id);
  useEffect(() => {
    const seconds = notice?.seconds ?? (notice?.tone === 'info' && !notice.actions ? 5 : 0);
    if (!seconds) return;
    // Wer gerade darauf zeigt oder mit der Tastatur darin steht, dem verschwindet er nicht.
    const timer = setInterval(() => document.querySelector('.ui-toast:is(:hover, :focus-within)') || notify(null), seconds * 1000);
    return () => clearInterval(timer);
  }, [notice, id]);
  if (!notice) return null;
  return (
    <div className="ui-toast" key={id}>
      <Notice tone={notice.tone} title={label(notice.title)} {...(notice.actions && { actions: notice.actions.map((a) => <Button key={a.label.en} onClick={() => { notify(null); a.run(); }}>{label(a.label)}</Button>) })}>
        {notice.text && label(notice.text)}
      </Notice>
      <IconButton icon="x" label={t.close} onClick={() => notify(null)} />
    </div>
  );
}

const hasFiles = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') ?? false;
function DropZone() {
  const t = useTexts(texts);
  const [over, setOver] = useState(false);
  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    // dragenter und dragleave zählen, denn sie kommen für jedes Element unterwegs.
    let depth = 0;
    addEventListener('dragenter', (e) => { if (hasFiles(e)) setOver(++depth > 0 && !dropTarget.take); }, { signal });
    addEventListener('dragleave', (e) => { if (hasFiles(e)) setOver(--depth > 0 && !dropTarget.take); }, { signal });
    addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); }, { signal });
    addEventListener('drop', (e) => {
      depth = 0;
      setOver(false);
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (dropTarget.take) {
        dropTarget.take([...(e.dataTransfer?.files ?? [])]);
        return;
      }
      const seen = sheet.host.isConnected && (document.documentElement.dataset.mode === 'pro' || useRoute.getState().view !== '');
      const box = sheet.host.getBoundingClientRect();
      const files = [...(e.dataTransfer?.files ?? [])];
      if (!seen && !files.every((f) => handlerFor(f.name, f.type)?.own)) showSheet();
      void openFiles(files, seen ? sheet.toSheet([e.clientX - box.left, e.clientY - box.top]) : null).catch(report);
    }, { signal });
    return () => stop.abort();
  }, []);
  return over ? <div className="ui-drop">{t.drop}</div> : null;
}
