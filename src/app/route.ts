import { create } from 'zustand';
import { useEditor } from '../store/editor.ts';
import { type Mode, setSettings, settings } from '../store/settings.ts';
import type { View } from './feature.ts';
import { VIEWS } from './features.ts';

/** Adresse der Anwendung: `/app/?ansicht=<id>&…`. Ohne `ansicht` zeigt Einfach den Start und Pro das Blatt. */
interface Route {
  view: string;
  params: Readonly<Record<string, string>>;
}
const read = (): Route => {
  const all = Object.fromEntries(new URLSearchParams(typeof location === 'undefined' ? '' : location.search));
  const { ansicht: view = '', ...params } = all;
  return { view, params };
};
export const useRoute = create<Route>(read);

if (typeof window !== 'undefined') addEventListener('popstate', () => useRoute.setState(read(), true));

/** Wechselt die Ansicht. `replace` hinterlässt keinen Schritt für „Zurück“. */
export function go(view: string, params: Record<string, string> = {}, replace = false): void {
  const query = new URLSearchParams({ ...(view && { ansicht: view }), ...params }).toString();
  const now = useRoute.getState();
  if (now.view === view && new URLSearchParams(now.params).toString() === new URLSearchParams(params).toString()) return;
  history[replace ? 'replaceState' : 'pushState']({ here: true, from: replace ? state()?.from : now.view }, '', query ? `?${query}` : location.pathname);
  useRoute.setState({ view, params }, true);
}
/** `from` ist die Ansicht davor; fehlt sie, wurde die Adresse direkt aufgerufen. */
const state = (): { here?: boolean; from?: string } | null => history.state as { here?: boolean; from?: string } | null;
/** Zurück dorthin, wo man herkam; beim direkten Aufruf an den Anfang. */
export function back(): void {
  if (state()?.here) history.back();
  else go('', {}, true);
}

export const PRO = 'pro';
/** Die Ansicht, die gezeigt wird, oder `PRO` für das Arbeitsfenster. */
export function resolve(view: string, mode: Mode, views: readonly View[] = VIEWS): View | typeof PRO {
  const fits = (v: View): boolean => v.id === view && (v.mode ?? mode) === mode;
  return views.find(fits) ?? (mode === 'pro' ? PRO : views.find((v) => v.id === '')!);
}

/** Umschalten verliert nichts: Eine Ansicht, die es drüben nicht gibt, wird zum Blatt mit demselben Dokument. */
export function setMode(mode: Mode): void {
  if (settings.getState().mode === mode) return;
  const { view } = useRoute.getState();
  const stays = view !== '' && VIEWS.some((v) => v.id === view && (v.mode ?? mode) === mode);
  setSettings({ mode });
  if (stays) return;
  if (mode === 'simple' && useEditor.getState().doc.layers.length) go(...sheetView(), true);
  else go('', {}, true);
}

/** Ebenen eines Anlasses heißen `anlass:<anlass>:<feld>`. So findet das Blatt nach dem Pro-Modus oder aus einer Datei zu seinen Feldern zurück. */
export const OCCASION = 'anlass';
/** Nachgezogene Zeichnung im einfachen Modus. */
export const TRACE = 'nachzeichnen';
/** Generatoren. `art` wählt die Kachel, `form` ihre Spielart, `dazu` und `ebene` sagen, dass es zum offenen Blatt gehört. */
export const GENERATORS_VIEW = 'werkzeuge';
export const LINES = { schritt: 'linien' };
function sheetView(): [view: string, params: Record<string, string>] {
  const { layers } = useEditor.getState().doc;
  if (layers.some((l) => l.id.startsWith(`${OCCASION}:`))) return [OCCASION, {}];
  return layers.length && layers.every((l) => l.type === 'trace') ? [TRACE, LINES] : ['text', {}];
}

/** Zum Blatt mit dem offenen Dokument, in beiden Modi. */
export const showSheet = (replace = false): void => (settings.getState().mode === 'pro' ? go('', {}, replace) : go(...sheetView(), replace));
/** Zurück in den Editor, aus dem man kam, samt Aufgabe; vom Start oder direkt aufgerufen zum Blatt. */
export function backToSheet(): void {
  const from = state()?.from;
  const editor = from !== undefined && (settings.getState().mode === 'pro' ? resolve(from, 'pro') === PRO : ['text', TRACE, OCCASION, GENERATORS_VIEW].includes(from));
  if (editor) history.back();
  else showSheet(true);
}
