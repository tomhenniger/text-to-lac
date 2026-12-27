import { runId } from './commands.ts';
import { notify } from './notify.ts';
import { go, setMode, useRoute } from './route.ts';
import { chooseTool } from './tool.ts';

/**
 * Was jemand mitbringt: Text und Schrift von der Startseite im Anker, `?font=` aus Version 1. Beides beginnt ein neues
 * Blatt, das offene bleibt, wie es ist. Danach steht es nicht mehr in der Adresse, sonst käme es beim Neuladen wieder.
 *
 * `?tool=pen` und `?tool=svg` waren in Version 1 Werkzeuge: Der Stift liegt jetzt im Pro-Modus, eine SVG braucht einen
 * Klick, weil der Browser die Dateiauswahl sonst nicht öffnet.
 */
export async function arrive(): Promise<void> {
  const { view, params } = useRoute.getState();
  if (view !== '' && view !== 'text') return;
  if (params.tool === 'pen' || params.tool === 'svg') {
    go('', {}, true);
    if (params.tool === 'pen') {
      setMode('pro');
      chooseTool('pen');
    } else notify({ tone: 'info', title: { de: 'SVG aufs Blatt legen', en: 'Put an SVG on the sheet' }, actions: [{ label: { de: 'SVG öffnen', en: 'Open SVG' }, run: () => runId('app.place') }] });
    return;
  }
  const taken = new URLSearchParams(location.hash.slice(1));
  const text = taken.get('text');
  const { font = taken.get('font'), ...rest } = params;
  if (text === null && !font) return;
  const query = new URLSearchParams({ ansicht: 'text', ...rest }).toString();
  history.replaceState(history.state, '', `${location.pathname}?${query}`);
  useRoute.setState({ view: 'text', params: rest }, true);
  await (await import('./page-text.ts')).startText(text ?? '', font || undefined);
}
