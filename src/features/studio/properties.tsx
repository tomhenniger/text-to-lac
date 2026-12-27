import { lazy, Suspense } from 'react';
import { commandsFor, menuEntries, runId, useCommandContext } from '../../app/commands.ts';
import { newPaper, PAPERS } from '../../engine/papers.ts';
import { placePaper } from '../../engine/place.ts';
import type { Paper } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { edit, useEditor } from '../../store/editor.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { NumberField } from '../../ui/field.tsx';
import { Icon } from '../../ui/icon.tsx';
import { Menu, Select } from '../../ui/menu.tsx';
import { NineGrid } from '../../ui/nine-grid.tsx';
import { Group } from './group.tsx';
import { MACHINE_ROTATIONS as ROTATIONS, PLACE_CELLS } from './place-cells.ts';
import { paperTexts } from './texts.ts';

// Die Felder der Ebenen brauchen Generatoren und Nachzeichnen; ein leeres Blatt kommt ohne aus.
const LayerProps = lazy(() => import('./layer-props.tsx'));
const Drawing = lazy(() => import('./layer-props.tsx').then((m) => ({ default: m.Drawing })));

/** Menü „⋯“ im Kopf: dieselben Befehle wie „Ebene“. */
export function PropertiesMenu() {
  const t = useTexts(paperTexts);
  const c = useCommandContext();
  if (!c.layers.length) return null;
  return (
    <>
      <Suspense fallback={null}>{c.layers.length === 1 && <Drawing key={c.layers[0]!.id} id={c.layers[0]!.id} />}</Suspense>
      <Menu align="end" items={menuEntries('layer', commandsFor(c), c)}>
        <IconButton icon="mehr" label={t.more} />
      </Menu>
    </>
  );
}

export function Properties() {
  const none = useEditor((s) => !s.selection.length);
  if (none) return <PaperProps />;
  return (
    // Bis die Felder da sind, bleibt das Papier stehen: Fällt der Bereich zusammen, springt die Ebenenliste unter dem Zeiger weg.
    <Suspense fallback={<PaperProps />}>
      <LayerProps />
    </Suspense>
  );
}

const setPaper = (part: Partial<Paper> | ((p: Paper) => Paper), merge = ''): void => edit({ de: 'Papier geändert', en: 'Changed paper' }, (d) => ({ ...d, paper: typeof part === 'function' ? part(d.paper) : { ...d.paper, ...part } }), merge);

/** Nichts gewählt: Dann geht es um das Blatt. */
function PaperProps() {
  const t = useTexts(paperTexts);
  const label = useLabel();
  const paper = useEditor((s) => s.doc.paper);
  const known = PAPERS.some((p) => p.id === paper.preset);
  const resize = (w: number, h: number): void => setPaper((p) => ({ ...p, preset: 'custom', w, h, matX: p.matX + (p.w - w) / 2, matY: p.matY + (p.h - h) / 2 }), 'paper-size');
  const quarter = ((Math.round(paper.rotation / 90) % 4) + 4) % 4;
  const f = useFormat();
  // So liegt es im Foto der Platte.
  const askew = Math.abs(paper.rotation - Math.round(paper.rotation / 90) * 90) > 0.04;
  return (
    <div className="ui-props">
      <div className="flex min-h-5 items-center gap-2">
        <Icon name="blatt" size={16} />
        <h2 className="font-semibold">{t.paper}</h2>
        <span className="ui-quiet ml-auto text-xs">{t.nothingSelected}</span>
      </div>
      <Select label={t.format} value={known ? paper.preset : 'custom'} onChange={(id) => id !== 'custom' && setPaper((p) => ({ ...newPaper(id), ruling: p.ruling, rulingSpacing: p.rulingSpacing, rulingTop: p.rulingTop }))} options={[...PAPERS.map((p) => ({ value: p.id, label: label(p.label) })), ...(known ? [] : [{ value: 'custom', label: t.custom }])]} />
      <div className="ui-pair">
        <NumberField label={t.width} short={t.widthShort} value={paper.w} unit="mm" min={20} max={400} step={0.1} onChange={(w) => resize(w, paper.h)} />
        <NumberField label={t.height} short={t.heightShort} value={paper.h} unit="mm" min={20} max={400} step={0.1} onChange={(h) => resize(paper.w, h)} />
        <IconButton icon="tausch" label={t.swap} onClick={() => resize(paper.h, paper.w)} />
      </div>
      <Group title={t.ruling}>
        <Select label={t.ruling} value={paper.ruling} onChange={(ruling) => setPaper({ ruling })} options={[{ value: 'none', label: t.blank }, { value: 'lined', label: t.lined }, { value: 'grid', label: t.grid }, { value: 'dots', label: t.dots }]} />
        {paper.ruling !== 'none' && (
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField label={t.pitch} value={paper.rulingSpacing} unit="mm" min={2} max={50} step={0.1} onChange={(rulingSpacing) => setPaper({ rulingSpacing }, 'ruling')} />
            <NumberField label={t.firstLine} value={paper.rulingTop} unit="mm" min={0} max={200} step={0.5} onChange={(rulingTop) => setPaper({ rulingTop }, 'ruling-top')} />
          </div>
        )}
        <p className="ui-hint">{t.rulingHint}</p>
      </Group>
      <Group title={t.onMat}>
        <Button full icon="kamera" onClick={() => runId('plate.photo')}>{t.platePhoto}</Button>
        <div className="flex gap-3">
          <div className="w-[44%] max-w-36 flex-none"><NineGrid value={null} ratio={1.1} onChange={(cell) => setPaper((p) => placePaper(p, PLACE_CELLS[cell]))} /></div>
          <div className="grid flex-1 grid-cols-1 content-start gap-1.5">
            <NumberField label={t.fromLeft} value={paper.matX} unit="mm" step={0.5} onChange={(matX) => setPaper({ matX }, 'mat-x')} />
            <NumberField label={t.fromTop} value={paper.matY} unit="mm" step={0.5} onChange={(matY) => setPaper({ matY }, 'mat-y')} />
            <Select label={t.rotation} value={askew ? 'schief' : String(quarter)} onChange={(v) => v !== 'schief' && setPaper((p) => placePaper({ ...p, rotation: Number(v) * 90 }, { h: 'center', v: 'center' }))} options={[...(askew ? [{ value: 'schief', label: t.askew(f.number(paper.rotation, 1)) }] : []), ...ROTATIONS.map((r) => ({ value: String(r / 90), label: t.degrees(r) }))]} />
          </div>
        </div>
      </Group>
    </div>
  );
}
