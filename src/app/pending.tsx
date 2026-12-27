import { useTexts } from '../i18n/index.ts';
import { Empty } from '../ui/status.tsx';
import { SimpleFrame } from './simple-frame.tsx';
import { texts } from './texts.ts';

/** Platzhalter für Bildschirme, die noch gebaut werden. Verschwindet mit dem letzten von ihnen. */
export function Pending() {
  const t = useTexts(texts);
  return (
    <SimpleFrame back="back">
      <div className="grid h-full place-items-center">
        <Empty text={t.pending} />
      </div>
    </SimpleFrame>
  );
}
