import type { ReactNode } from 'react';

/** Überschrift und Felder darunter. */
export const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="group" aria-label={title} className="grid grid-cols-1 gap-1.5">
    <h3 className="ui-group-title pt-1">{title}</h3>
    {children}
  </div>
);
