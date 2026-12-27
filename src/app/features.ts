import type { Feature } from './feature.ts';

/** Alle Ordner unter `src/features/`, die eine `feature.ts` haben. Ein neuer Ordner braucht keine Änderung hier. */
const found = import.meta.glob<{ feature: Feature }>('../features/*/feature.ts', { eager: true });
export const FEATURES: readonly Feature[] = Object.values(found).map((m) => m.feature);

const place = (x: { group?: number; order?: number }): number => (x.group ?? 0) * 1000 + (x.order ?? 0);
export const VIEWS = FEATURES.flatMap((f) => f.views ?? []);
export const TOOLS = FEATURES.flatMap((f) => f.tools ?? []).sort((a, b) => place(a) - place(b));
export const PANELS = FEATURES.flatMap((f) => f.panels ?? []).sort((a, b) => a.order - b.order);
