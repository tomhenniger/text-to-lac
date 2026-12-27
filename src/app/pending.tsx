import { useState } from 'react';
import { useLabel, useTexts } from '../i18n/index.ts';
import { settings } from '../store/settings.ts';
import { Empty } from '../ui/status.tsx';
import { PRO, resolve, useRoute } from './route.ts';
import { SimpleFrame } from './simple-frame.tsx';
import { texts } from './texts.ts';

/** Platzhalter für Bildschirme, die noch gebaut werden. Verschwindet mit dem letzten von ihnen. */
export function Pending() {
  const t = useTexts(texts);
  const label = useLabel();
  // Beim Gehen gehört die Adresse schon dem nächsten.
  const [view] = useState(() => resolve(useRoute.getState().view, settings.getState().mode));
  return (
    <SimpleFrame back="back">
      <h1 className="ui-sr">{view !== PRO && label(view.title)}</h1>
      <div className="grid h-full place-items-center">
        <Empty text={t.pending} />
      </div>
    </SimpleFrame>
  );
}
