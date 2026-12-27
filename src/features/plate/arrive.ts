import { notify, useNotice } from '../../app/notify.ts';
import { backToSheet, go } from '../../app/route.ts';
import { layerBox } from '../../app/scene.ts';
import { sheet as view } from '../../app/ui-state.ts';
import { fillsPaper } from '../../engine/plot/fill.ts';
import { PAPERS } from '../../engine/papers.ts';
import type { PlateSheet } from '../../engine/plate/index.ts';
import type { Label, Lang, Layer, Paper } from '../../engine/types.ts';
import { formatOf } from '../../i18n/format.ts';
import { useEditor } from '../../store/editor.ts';
import { current, moveOnto } from './session.ts';
import { texts } from './texts.ts';

/** Vom Foto zurück in den Editor: Das Papier liegt, wie es fotografiert ist, und eine Meldung sagt, was erkannt wurde. */

const both = (say: (lang: Lang) => string): Label => ({ de: say('de'), en: say('en') });
/** „A4“, ohne die Lage dazu: Ob hoch oder quer, sieht man. */
export function paperName({ pose: { preset, w, h } }: PlateSheet, lang: Lang): string {
  const known = PAPERS.find((p) => p.id === preset)?.label[lang].replace(/ (hoch|quer|portrait|landscape)$/, '');
  const f = formatOf(lang);
  return known ?? `${texts.sheet[lang]} ${texts.size[lang](f.number(w, 0), f.number(h, 0))}`;
}
const said = (sheet: PlateSheet, loose: boolean): Label =>
  both((lang) => {
    const r = Math.abs(sheet.pose.rotation) % 90;
    const tilt = Math.min(r, 90 - r);
    if (loose) return texts.gotLoose[lang](paperName(sheet, lang));
    return texts.got[lang](paperName(sheet, lang), tilt < 0.05 ? texts.straight[lang] : texts.turned[lang](formatOf(lang).number(tilt, 1)));
  });
/** Ebenen, die über das neue Papier hinausragen. */
const sticking = (layers: readonly Layer[], { w, h }: Paper): Layer[] =>
  layers.filter((l) => {
    const b = l.visible && !fillsPaper(l) ? layerBox(l) : null;
    return b && (b.minX < -0.5 || b.minY < -0.5 || b.maxX > w + 0.5 || b.maxY > h + 0.5);
  });

/** Auf dieses Papier und in den Editor, aus dem man kam. */
export async function toEditor(i: number, tell = false): Promise<void> {
  await moveOnto(i);
  leave();
  if (tell) announce(i);
}
export function leave(): void {
  view.fit('sheet', false);
  backToSheet();
}
function announce(i: number): void {
  const { reading, loose } = current();
  const sheet = reading.sheets[i]!;
  const { doc } = useEditor.getState();
  const over = sticking(doc.layers, doc.paper);
  const notes = [
    over.length && both((lang) => texts.sticks[lang](over.length, over[0]!.name)),
    loose && texts.looseNote,
    reading.ask.includes('mat') && texts.roughNote,
  ].filter((x): x is Label => Boolean(x));
  notify({
    tone: over.length ? 'warning' : 'info',
    title: said(sheet, loose),
    ...(notes.length && { text: both((lang) => notes.map((n) => n[lang]).join(' ')) }),
    actions: [
      { label: texts.seePhoto, run: () => go('platte') },
      ...(sheet.places.length ? [{ label: texts.fillIn, run: () => go('platte', { felder: '1' }) }] : []),
    ],
    seconds: over.length ? 0 : 12,
  });
  // Wer das Foto widerruft, braucht auch die Meldung dazu nicht mehr.
  const { id } = useNotice.getState();
  const stop = useEditor.subscribe((s) => {
    if (useNotice.getState().id !== id) stop();
    else if (s.doc.underlay?.imageId !== doc.underlay?.imageId) {
      stop();
      notify(null);
    }
  });
}
/** Alles geklärt und nur ein Papier: gleich weiter. Sonst bleibt die Auswahl stehen. */
export async function settled(): Promise<boolean> {
  const { sheets } = current().reading;
  if (sheets.length !== 1 || sheets[0]!.doubts.length) return false;
  await toEditor(0, true);
  return true;
}
