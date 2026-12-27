import type { Layer } from '../engine/types.ts';
import { useEditor } from '../store/editor.ts';
import { newDoc } from '../engine/papers.ts';
import { openFiles } from './files.ts';
import { addLayers, copies, namedLabel, removeLayers } from './layers.ts';
import { report } from './notify.ts';

/** Zwischenablage für Ebenen. Der eigene Typ trägt sie von Fenster zu Fenster, als Text steht der Inhalt daneben. */
const TYPE = 'application/x-handschrift';
let own: { text: string; layers: readonly Layer[] } | null = null;
/** Wie oft dasselbe schon eingesetzt wurde: Jede Kopie rückt ein Stück weiter. */
let times = 0;

const chosen = (): Layer[] => {
  const { doc, selection } = useEditor.getState();
  return doc.layers.filter((l) => selection.includes(l.id));
};
const plain = (layers: readonly Layer[]): string => layers.flatMap((l) => (l.type === 'text' ? [l.text] : [])).join('\n\n');

/** Fremdes aus der Zwischenablage geht durch dieselbe Prüfung wie eine Projektdatei. */
export async function readLayers(json: string): Promise<Layer[]> {
  const [{ check }, { document }] = await Promise.all([import('../store/check.ts'), import('../store/schema.ts')]);
  const layers: unknown = JSON.parse(json);
  return check(document, { ...newDoc('ablage', '-'), layers }).layers;
}

const elsewhere = (e: ClipboardEvent): boolean => {
  const el = e.target instanceof Element ? e.target : null;
  return el?.closest('input, textarea, [contenteditable="true"], [role="dialog"], [role="textbox"]') != null || (e.type !== 'paste' && !(getSelection()?.isCollapsed ?? true));
};

function take(data: DataTransfer | null): Layer[] {
  const layers = chosen();
  if (!layers.length) return layers;
  own = { text: plain(layers), layers };
  times = 0;
  data?.setData(TYPE, JSON.stringify(layers));
  data?.setData('text/plain', own.text);
  return layers;
}
function put(layers: readonly Layer[]): void {
  times++;
  const next = copies(layers, times * 5);
  addLayers(next, namedLabel(next, 'eingesetzt', 'Pasted'));
}
/** Beginnt der Text mit einem SVG? Jeder Kommentar endet beim ersten `-->`; sonst probiert der Browser bei vielen davon ewig. */
export const isSvg = (text: string): boolean => /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--(?:(?!-->)[\s\S])*-->\s*)*<svg[\s>]/i.test(text);
async function putText(text: string): Promise<void> {
  if (!text.trim()) return;
  if (isSvg(text)) await openFiles([new File([text], 'SVG.svg', { type: 'image/svg+xml' })]);
  else await (await import('./insert.ts')).insertText(text);
}

export function listenClipboard(): () => void {
  const stop = new AbortController();
  const { signal } = stop;
  for (const type of ['copy', 'cut'] as const)
    addEventListener(type, (e) => {
      if (elsewhere(e)) return;
      const layers = take(e.clipboardData);
      if (!layers.length) return;
      e.preventDefault();
      if (type === 'cut') removeLayers(layers.map((l) => l.id));
    }, { signal });
  addEventListener('paste', (e) => {
    if (elsewhere(e)) return;
    const data = e.clipboardData;
    if (!data) return;
    e.preventDefault();
    const files = [...data.files];
    const json = data.getData(TYPE);
    const text = data.getData('text/plain');
    void (json ? readLayers(json).then(put) : files.length ? openFiles(files) : putText(text)).catch(report);
  }, { signal });
  return () => stop.abort();
}

/** Aus dem Menü: Der Browser löst dabei dieselben Ereignisse aus wie das Kürzel. */
export function copy(cut = false): void {
  // Veraltet, aber die einzige Art, aus einem Menü eigene Typen abzulegen
  if (document.execCommand(cut ? 'cut' : 'copy') && own) return;
  const layers = take(null);
  if (cut) removeLayers(layers.map((l) => l.id));
}
/** Einsetzen aus dem Menü darf nur Text lesen. Ist er unser letzter, kommen die Ebenen aus dem Gedächtnis. */
export async function paste(): Promise<void> {
  const text = await navigator.clipboard?.readText().catch(() => null);
  if (own && (text == null || text === '' || text === own.text)) put(own.layers);
  else if (text) await putText(text);
}
