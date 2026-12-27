import { createElement, type ReactElement } from 'react';
import icons from './icons.json';

export type IconName = keyof typeof icons;
export const ICON_NAMES = Object.keys(icons) as IconName[];

/** Lucide-Symbol mit den Namen aus den Entwürfen. Die Linie ist immer 1,5 px stark, egal wie groß. */
export function Icon({ name, size = 16, className = '' }: { name: IconName; size?: number; className?: string }): ReactElement {
  return (
    <svg className={`ui-icon ${className}`} width={size} height={size} viewBox="0 0 24 24" strokeWidth={36 / size} aria-hidden="true">
      {(icons[name] as [string, Record<string, string>][]).map(([tag, attrs], key) => createElement(tag, { key, ...attrs }))}
    </svg>
  );
}
