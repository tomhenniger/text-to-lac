import type { ReactNode } from 'react';
import { DensityProvider } from '../ui/context.tsx';
import { Button } from '../ui/button.tsx';
import { Wordmark } from '../ui/ink.tsx';

/**
 * Gerüst für geführte Abläufe (Erfassen, Platte, Einmessen): Kopf ohne Umschalter, Inhalt, Fußzeile mit dem nächsten
 * Schritt. `leave` steht rechts oben und heißt je nach Ablauf „Abbrechen“ oder „Später weiter“.
 */
export function WizardFrame({ start, middle, end, leave, foot, className = '', children }: { start?: ReactNode; middle?: ReactNode; end?: ReactNode; leave?: { label: string; run: () => void }; foot?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <DensityProvider value="simple">
      <div className={`ui-simple ui-wizard ${className}`}>
        <header className="ui-edge" data-side="top">
          {start ?? (
            <span className="ui-wide">
              <Wordmark height={26} width={1.7} />
            </span>
          )}
          {middle && <div className="ui-mid">{middle}</div>}
          <div className="ui-end">
            {end}
            {leave && (
              <Button variant="ghost" size="md" icon="x" onClick={leave.run}>
                {leave.label}
              </Button>
            )}
          </div>
        </header>
        <main className="ui-page">{children}</main>
        {foot && (
          <footer className="ui-edge" data-side="bottom">
            {foot}
          </footer>
        )}
      </div>
    </DensityProvider>
  );
}
