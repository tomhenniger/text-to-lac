import { type ComponentType, lazy, Suspense, useEffect, useState } from 'react';
import { report } from '../../app/notify.ts';
import { go, useRoute } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import { useTexts } from '../../i18n/index.ts';
import { start } from '../../store/start.ts';
import { Button } from '../../ui/button.tsx';
import { Busy, Empty } from '../../ui/status.tsx';
import './capture.css';
import { type Session, type Step, step, useSession } from './session.ts';
import { texts } from './texts.ts';

const STEPS: Record<Step, ComponentType<Session>> = {
  wahl: lazy(() => import('./choose.tsx')),
  schreiben: lazy(() => import('./write.tsx')),
  papier: lazy(() => import('./paper.tsx')),
  pruefen: lazy(() => import('./review.tsx')),
  textprobe: lazy(() => import('./sample-write.tsx')),
  zuordnen: lazy(() => import('./sample-review.tsx')),
  pruefblatt: lazy(() => import('./test-sheet.tsx')),
  schriften: lazy(() => import('./fonts.tsx')),
};
/** Ohne Schrift haben diese Stationen nichts zu zeigen. */
const NEEDS_FONT: readonly Step[] = ['pruefen', 'pruefblatt'];

/** Handschrift erfassen: von der Auswahl über Bildschirm oder Papier bis zur fertigen Schrift. */
export default function Capture() {
  const t = useTexts(texts);
  const session = useSession();
  const wanted = useRoute((s) => s.params.font);
  const [ready, setReady] = useState(false);
  useEffect(() => void start().catch(report).finally(() => setReady(true)), []);
  const View = STEPS[session.step] ?? STEPS.wahl;
  if (!ready || (session.font === null && (wanted || NEEDS_FONT.includes(session.step))))
    return (
      <WizardFrame leave={{ label: t.cancel, run: () => go('') }}>
        <div className="grid h-full place-items-center">
          {ready ? (
            <Empty text={t.gone}>
              <Button onClick={() => step('wahl', { font: null }, true)}>{t.toChoice}</Button>
            </Empty>
          ) : (
            <Busy label={t.loading} />
          )}
        </div>
      </WizardFrame>
    );
  return (
    <Suspense fallback={<div aria-busy="true" />}>
      <div className="cap-step" key={session.step}>
        <View {...session} />
      </div>
    </Suspense>
  );
}
