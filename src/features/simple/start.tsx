import type { ReactNode } from 'react';
import { runId } from '../../app/commands.ts';
import { openFiles, newDocument, openSaved, pickFiles } from '../../app/files.ts';
import { report } from '../../app/notify.ts';
import { HelpButton } from '../../app/parts.tsx';
import { go, showSheet } from '../../app/route.ts';
import { openOverlay } from '../../app/ui-state.ts';
import { SimpleFrame } from '../../app/simple-frame.tsx';
import { DocThumb } from '../../app/thumb.tsx';
import { useFormat } from '../../i18n/format.ts';
import { useLang, useTexts } from '../../i18n/index.ts';
import { useLibrary } from '../../store/library.ts';
import { Button } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import house from '../../ui/foto-haus.jpg';
import art from './start-art.json';
import './start.css';
import { texts } from './texts.ts';

const write = async (): Promise<void> => {
  await newDocument();
  await (await import('../../app/page-text.ts')).startText();
  go('text');
};

const occasion = async (): Promise<void> => {
  await newDocument();
  await (await import('./occasion-model.ts')).startOccasion();
};

/** Start des einfachen Modus: drei Bögen auf dem Tisch, darunter die letzten Projekte. */
export default function Start() {
  const t = useTexts(texts);
  const f = useFormat();
  const lang = useLang();
  const docs = useLibrary((s) => s.docs).slice(0, 3);
  return (
    <SimpleFrame end={<HelpButton />}>
      <div className="start">
        <h1>{t.question}</h1>
        <div className="start-tasks">
          <Task big title={t.write} text={t.writeText} onClick={() => void write().catch(report)}>
            <svg viewBox={art[lang].box} role="img" aria-label={t.writeArt}>
              <path className="ui-line" d={art[lang].d} stroke="var(--color-tinte-blau)" strokeWidth={0.75} />
            </svg>
          </Task>
          <Task title={t.trace} text={t.traceText} onClick={() => go('nachzeichnen')}>
            <svg viewBox="0 0 148 58" preserveAspectRatio="xMidYMid slice" role="img" aria-label={t.traceArt}>
              <image href={house} x="-1" y="0" width="77.5" height="58" />
              <path className="ui-line" d={art.house} stroke="var(--color-tinte-schwarz)" strokeWidth={0.32} />
              <path className="ui-line" d={art.roof} stroke="var(--color-tinte-rot)" strokeWidth={0.36} />
            </svg>
          </Task>
          <Task title={t.capture} text={t.captureText} onClick={() => go('erfassen')}>
            <svg viewBox="0 0 142 58" preserveAspectRatio="xMidYMid slice" role="img" aria-label={t.captureArt}>
              <path className="ui-line" d={art.boxes} stroke="var(--color-papier-linie)" strokeWidth={0.4} />
              <path className="ui-line" d={art.letters} stroke="var(--color-tinte-blau)" strokeWidth={0.6} />
            </svg>
          </Task>
        </div>
        <section className="start-recent" aria-label={t.recent}>
          {docs.length > 0 && <h2>{t.recent}</h2>}
          {docs.map((d) => (
            <button key={d.id} type="button" className="start-doc" onClick={() => void openSaved(d.id).then(() => showSheet()).catch(report)}>
              <span>
                <DocThumb id={d.id} version={d.updatedAt} landscape={58} portrait={76} />
              </span>
              <span className="min-w-0">
                <span className="ui-truncate block font-semibold">{d.name}</span>
                <span className="ui-quiet block">{f.date(new Date(d.updatedAt))}</span>
              </span>
            </button>
          ))}
          <div className="start-more">
            {docs.length > 0 && (
              <Button variant="ghost" onClick={() => openOverlay('projects')}>
                {t.allProjects}
              </Button>
            )}
            <Button variant="ghost" icon="brief" onClick={() => void occasion().catch(report)}>
              {t.occasions}
            </Button>
            <Button variant="ghost" icon="kacheln" onClick={() => go('werkzeuge')}>
              {t.generators}
            </Button>
            <Button variant="ghost" icon="kamera" onClick={() => runId('plate.photo')}>
              {t.photo}
            </Button>
            <Button variant="ghost" icon="ordner" onClick={() => void pickFiles().then((x) => openFiles(x)).catch(report)}>
              {t.open}
            </Button>
          </div>
        </section>
      </div>
    </SimpleFrame>
  );
}

const Task = ({ big, title, text, onClick, children }: { big?: boolean; title: string; text: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" className="start-task" data-big={big || undefined} onClick={onClick}>
    <span className="start-sheet">{children}</span>
    <span className="start-words">
      <span>
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
      <Icon name="pfeilR" size={20} />
    </span>
  </button>
);
