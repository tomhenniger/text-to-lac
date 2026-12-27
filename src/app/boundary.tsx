import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTexts } from '../i18n/index.ts';
import { flush } from '../store/editor.ts';
import { Button } from '../ui/button.tsx';
import { Notice } from '../ui/status.tsx';
import { saveCopy } from './files.ts';
import { report } from './notify.ts';
import { texts } from './texts.ts';

/** Fängt Fehler der Oberfläche ab, damit das Projekt sicher bleibt. `small` umgibt einen einzelnen Bereich. */
export class Boundary extends Component<{ small?: boolean; children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = (): { broken: boolean } => ({ broken: true });
  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(error, info.componentStack);
    void flush();
  }
  override render(): ReactNode {
    if (!this.state.broken) return this.props.children;
    return <Broken small={this.props.small ?? false} onRetry={() => this.setState({ broken: false })} />;
  }
}

function Broken({ small, onRetry }: { small: boolean; onRetry: () => void }) {
  const t = useTexts(texts);
  if (small)
    return (
      <div className="p-3">
        <Notice title={t.crashed} actions={<Button onClick={onRetry}>{t.retry}</Button>}>
          {t.crashedPart}
        </Notice>
      </div>
    );
  return (
    <main className="ui-broken" data-density="simple">
      <h1 className="text-xl font-semibold">{t.crashed}</h1>
      <p className="mt-2 mb-6 text-base">{t.crashedText}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="md" onClick={() => void flush().then(() => location.reload())}>
          {t.reload}
        </Button>
        <Button size="md" onClick={() => void saveCopy().catch(report)}>
          {t.saveWork}
        </Button>
      </div>
    </main>
  );
}
