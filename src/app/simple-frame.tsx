import { type ReactNode, useRef } from 'react';
import { useTexts } from '../i18n/index.ts';
import { DensityProvider } from '../ui/context.tsx';
import { Button } from '../ui/button.tsx';
import { Wordmark } from '../ui/ink.tsx';
import { useMedia } from '../ui/media.ts';
import { ModeSwitch } from './parts.tsx';
import { back as goBack, go } from './route.ts';
import { type Stage, useFreeArea, useStage } from './stage.ts';
import { texts } from './texts.ts';

interface SimpleFrameProps {
  /** Links: zum Start, einen Schritt zurück oder nichts. */
  back?: 'start' | 'back';
  /** Mitte des Kopfes: Name des Projekts, Schritte, Titel. */
  middle?: ReactNode;
  /** Rechts vor dem Umschalter. */
  end?: ReactNode;
  /** Spalte rechts mit Einstellungen, `foot` steht fest an ihrem unteren Rand. */
  side?: ReactNode;
  /** Oben in der Spalte; auf dem iPad hochkant links neben dem Rest. */
  lead?: ReactNode;
  foot?: ReactNode;
  /** Schwebt oben über der Zeichenfläche. */
  above?: ReactNode;
  /** Über dem unteren Rand der Zeichenfläche: Papier, Stift, Zoom. */
  below?: ReactNode;
  /** Leiste unter der Zeichenfläche, etwa die Zeitleiste. */
  bar?: ReactNode;
  /** Bestellt die Zeichenfläche. Fehlt es, füllt `children` den Platz als eigene Seite. */
  stage?: Omit<Stage, 'insets'>;
  children?: ReactNode;
}

/** Gerüst im einfachen Modus: Kopf, dann Zeichenfläche mit Spalte oder eine ganze Seite. */
export function SimpleFrame({ back, middle, end, side, lead, foot, above, below, bar, stage, children }: SimpleFrameProps) {
  const t = useTexts(texts);
  return (
    <DensityProvider value="simple">
      <div className="ui-simple" data-side={side ? '' : undefined}>
        <header className="ui-edge" data-side="top">
          {back && (
            <>
              <Button variant="ghost" icon="pfeilL" className="ui-back" onClick={() => (back === 'start' ? go('') : goBack())}>
                {back === 'start' ? t.start : t.back}
              </Button>
              <span className="ui-rule ui-wide" />
            </>
          )}
          <span className={back ? 'ui-wide' : ''}>
            <Wordmark height={26} width={1.7} />
          </span>
          {middle && <div className="ui-mid">{middle}</div>}
          <div className="ui-end">
            {end}
            <span className="ui-wide">
              <ModeSwitch />
            </span>
          </div>
        </header>
        {stage ? <Free stage={stage} above={above} below={below} bar={bar} /> : <main className="ui-page">{children}</main>}
        {side && (
          <aside className="ui-side ui-edge" data-side="right">
            <div className="ui-scroll">
              {lead ? (
                <>
                  <div className="ui-lead">{lead}</div>
                  <div>{side}</div>
                </>
              ) : (
                side
              )}
            </div>
            {foot && <footer>{foot}</footer>}
          </aside>
        )}
      </div>
    </DensityProvider>
  );
}

function Free({ stage, above, below, bar }: { stage: Omit<Stage, 'insets'>; above: ReactNode; below: ReactNode; bar: ReactNode }) {
  const free = useRef<HTMLDivElement>(null);
  const insets = useFreeArea(free);
  const phone = useMedia('(max-width: 640px)');
  useStage(insets && { ...stage, insets, ...(phone && { fillWidth: true }) });
  return (
    <div className="flex min-h-0 min-w-0 flex-col" style={{ gridArea: 'v', pointerEvents: 'none' }}>
      <main className="ui-free relative min-h-0 flex-1">
        {/* Gemessen wird ohne das, was am Rand darüber schwebt. */}
        <div ref={free} className="absolute inset-x-0" style={{ top: above ? 48 : 0, bottom: below ? 60 : 0, pointerEvents: 'none' }} />
        {above}
        {below && <div className="ui-below ui-edge" data-side="bottom">{below}</div>}
      </main>
      {bar && <div className="ui-edge" data-side="bottom" style={{ pointerEvents: 'auto' }}>{bar}</div>}
    </div>
  );
}
