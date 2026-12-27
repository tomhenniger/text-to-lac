import { useRoute } from './route.ts';

/**
 * Was jemand mitbringt: Text und Schrift von der Startseite im Anker, `?font=` aus Version 1. Beides beginnt ein neues
 * Blatt, das offene bleibt, wie es ist. Danach steht es nicht mehr in der Adresse, sonst käme es beim Neuladen wieder.
 */
export async function arrive(): Promise<void> {
  const { view, params } = useRoute.getState();
  if (view !== '' && view !== 'text') return;
  const taken = new URLSearchParams(location.hash.slice(1));
  const text = taken.get('text');
  const { font = taken.get('font'), ...rest } = params;
  if (text === null && !font) return;
  const query = new URLSearchParams({ ansicht: 'text', ...rest }).toString();
  history.replaceState(history.state, '', `${location.pathname}?${query}`);
  useRoute.setState({ view: 'text', params: rest }, true);
  await (await import('./page-text.ts')).startText(text ?? '', font || undefined);
}
