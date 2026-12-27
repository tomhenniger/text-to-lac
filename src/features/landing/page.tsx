import { useEffect } from 'react';
import { useTexts } from '../../i18n/index.ts';
import { DensityProvider } from '../../ui/context.tsx';
import { Wordmark } from '../../ui/ink.tsx';
import { BRAND } from '../../ui/wordmark.ts';
import { texts } from './texts.ts';

/** Platz der Startseite. Sie lädt nichts aus `src/app/`, damit sie klein bleibt. */
export function Landing() {
  const t = useTexts(texts);
  useEffect(() => void (document.title = `${BRAND} – ${t.title}`), [t]);
  return (
    <DensityProvider value="simple">
      <main className="mx-auto grid h-full max-w-xl content-center gap-4 p-6">
        <Wordmark height={52} width={1.7} />
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p>{t.text}</p>
        <a className="ui-btn justify-self-start" data-variant="primary" data-size="lg" href="/app/">
          {t.open}
        </a>
      </main>
    </DensityProvider>
  );
}
