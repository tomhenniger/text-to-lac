import { type ReactNode, useId } from 'react';
import { moveFocus } from './context.tsx';

export interface PanelTab {
  id: string;
  title: string;
  content: ReactNode;
}

/** Bereich mit einem oder mehreren Reitern. `foot` ist die Fußleiste mit Knöpfen. */
export function Panel({ tabs, value, onChange, end, foot, dock, className = '' }: { tabs: readonly PanelTab[]; value?: string | null; onChange?: (id: string) => void; end?: ReactNode; foot?: ReactNode; /** Platz in der Spalte, für Stile. */ dock?: string; className?: string }) {
  const id = useId();
  const active = value === null ? null : (tabs.find((t) => t.id === value) ?? tabs[0]);
  return (
    <section className={`ui-panel ${className}`} data-dock={dock} aria-label={active?.title ?? tabs.map((t) => t.title).join(', ')}>
      <div className="ui-panel-head">
        <div role="tablist" onKeyDown={(e) => moveFocus(e)?.click()}>
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" className="ui-tab" id={`${id}-${t.id}`} aria-selected={t === active} aria-controls={t === active ? `${id}-body` : undefined} tabIndex={t === active || (!active && t === tabs[0]) ? 0 : -1} onClick={() => onChange?.(t.id)}>
              {t.title}
            </button>
          ))}
        </div>
        {end && <div className="ui-end">{end}</div>}
      </div>
      {active && (
        <div className="ui-panel-body" role="tabpanel" id={`${id}-body`} aria-labelledby={`${id}-${active.id}`} tabIndex={-1}>
          {active.content}
        </div>
      )}
      {active && foot && <div className="ui-panel-foot">{foot}</div>}
    </section>
  );
}
