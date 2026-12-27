import { type ReactNode, useEffect, useState } from 'react';
import { localText } from '../../engine/model3d/measures.ts';
import type { ParamValues } from '../../engine/params.ts';
import type { SheetDim } from '../../engine/types.ts';
import { defineTexts, useLang, useTexts } from '../../i18n/index.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { Checkbox, Segmented } from '../../ui/choice.tsx';
import { useDensity } from '../../ui/context.tsx';
import { Notice } from '../../ui/status.tsx';
import { autoPlace, dimParams, type Host, isOwn, isPlaced, ownOf, removeDim, setOff, switchOwn, targetsOf } from './controller.ts';
import { startAdding, stopDims, useDims } from './state.ts';
import { dimTexts } from './texts.ts';
import './dims.css';

const texts = defineTexts({
  dims: { de: 'Maße', en: 'Dimensions' },
  none: { de: 'Keine', en: 'None' },
  outer: { de: 'Außenmaße', en: 'Overall' },
  all: { de: 'Alle', en: 'All' },
  list: { de: 'Maße auf dem Blatt', en: 'Dimensions on the sheet' },
  allOn: { de: 'Alle an', en: 'All on' },
  allOff: { de: 'Alle aus', en: 'All off' },
  add: { de: 'Maß hinzufügen', en: 'Add dimension' },
  done: { de: 'Fertig', en: 'Done' },
  first: { de: 'Klick auf dem Blatt auf einen Kreis, eine Kante oder eine Ecke. Mit den Pfeiltasten springst du von Stelle zu Stelle, Eingabe wählt.', en: 'Click a circle, an edge or a corner on the sheet. Arrow keys jump from spot to spot, Enter picks.' },
  second: { de: 'Jetzt das andere Ende: noch eine Kante oder Ecke in derselben Ansicht.', en: 'Now the other end: another edge or corner in the same view.' },
  loading: { de: 'Kanten und Kreise werden gesucht …', en: 'Finding edges and circles…' },
  crowded: { de: (n: number) => (n === 1 ? 'Ein Maß hat keinen Platz. Nimm ein größeres Papier oder schalte andere aus.' : `${n} Maße haben keinen Platz. Nimm ein größeres Papier oder schalte andere aus.`), en: (n: number) => (n === 1 ? 'One dimension does not fit. Use larger paper or hide others.' : `${n} dimensions do not fit. Use larger paper or hide others.`) },
  noRoom: { de: 'kein Platz', en: 'no room' },
  lost: { de: 'passt nicht mehr zum Modell', en: 'no longer matches the model' },
  remove: { de: (n: string) => `Eigenes Maß ${n} löschen`, en: (n: string) => `Delete custom dimension ${n}` },
  toRadius: { de: 'Als Radius angeben', en: 'Show as radius' },
  toDiameter: { de: 'Als Durchmesser angeben', en: 'Show as diameter' },
  back: { de: 'Lage wieder automatisch', en: 'Place automatically again' },
  handHint: { de: 'Maße lassen sich auf dem Blatt an ihrer Linie verschieben.', en: 'Drag a dimension on the sheet by its line to move it.' },
  outerKind: { de: 'Außenmaße', en: 'Overall' },
  diameterKind: { de: 'Durchmesser', en: 'Diameters' },
  radiusKind: { de: 'Radien', en: 'Radii' },
  distanceKind: { de: 'Abstände', en: 'Distances' },
  depthKind: { de: 'Tiefen', en: 'Depths' },
  angleKind: { de: 'Winkel und Fasen', en: 'Angles and chamfers' },
  width: { de: 'Breite', en: 'Width' },
  length: { de: 'Tiefe', en: 'Depth' },
  height: { de: 'Höhe', en: 'Height' },
  hole: { de: 'Bohrung', en: 'Hole' },
  boss: { de: 'Zapfen', en: 'Boss' },
  bore: { de: 'Ansenkung', en: 'Counterbore' },
  sink: { de: 'Senkung', en: 'Countersink' },
  cone: { de: 'Kegel', en: 'Cone' },
  ring: { de: 'Lochkreis', en: 'Bolt circle' },
  outside: { de: 'Rundung außen', en: 'Outer radius' },
  inside: { de: 'Rundung innen', en: 'Inner radius' },
  ball: { de: 'Kugel', en: 'Sphere' },
  place: { de: 'Lage', en: 'Position' },
  step: { de: 'Absatz', en: 'Step' },
  blind: { de: 'Tiefe der Bohrung', en: 'Hole depth' },
  boreDepth: { de: 'Tiefe der Ansenkung', en: 'Counterbore depth' },
  chamfer: { de: 'Fase', en: 'Chamfer' },
  slope: { de: 'Schräge', en: 'Slope' },
  own: { de: 'Eigenes Maß', en: 'Custom' },
  front: { de: 'vorn', en: 'front' },
  side: { de: 'Seite', en: 'side' },
  top: { de: 'oben', en: 'top' },
});
const KINDS = ['outer', 'diameter', 'radius', 'distance', 'depth', 'angle'] as const;
type Mode = 'none' | 'outer' | 'all';

/** Welche Maße aufs Ansichtenblatt kommen: Umfang, jedes einzeln und eigene. `children`: ihr Stift. */
export default function DimsList({ host, raw, hidden, onChange, onShow, children }: { host: Host | null; raw: ParamValues; hidden: boolean; onChange: (values: ParamValues) => void; onShow: () => void; children: ReactNode }) {
  const t = useTexts(texts);
  const d = useTexts(dimTexts);
  const mode = dimParams(raw).dimensions as Mode;
  useEffect(() => stopDims, [hidden]);
  return (
    <div className="dims">
      <Segmented full label={t.dims} value={mode} onChange={(dimensions) => { stopDims(); onChange({ dimensions }); }} options={[{ value: 'none', label: t.none }, { value: 'outer', label: t.outer }, { value: 'all', label: t.all }]} />
      {mode !== 'none' && children}
      {mode !== 'none' && (hidden ? (
        <>
          <Button icon="auge" onClick={onShow}>{d.show}</Button>
          <p className="ui-hint">{d.hidden}</p>
        </>
      ) : host && <Choice host={host} />)}
    </div>
  );
}

function Choice({ host }: { host: Host }) {
  const t = useTexts(texts);
  const { adding, first } = useDims();
  const { dims } = host.sheet;
  const crowded = dims.filter((d) => d.state === 'crowded').length;
  const active = adding === host.key;
  const ready = active && targetsOf(host) !== null;
  return (
    <>
      <Button icon={active ? 'haken' : 'lineal'} variant={active ? 'primary' : undefined} onClick={() => startAdding(active ? null : host.key)}>{active ? t.done : t.add}</Button>
      <p className="ui-hint" role="status">{active ? (!ready ? t.loading : first ? t.second : t.first) : t.handHint}</p>
      {crowded > 0 && <Notice tone="warning" title={t.crowded(crowded)} />}
      <div className="dims-list" data-long={dims.length > 40 || undefined} role="group" aria-label={t.list}>
        {KINDS.map((kind) => {
          const list = dims.filter((d) => d.kind === kind);
          const on = list.some((d) => d.state !== 'off');
          return (
            list.length > 0 && (
              <section key={kind} aria-label={t[`${kind}Kind`]}>
                <header>
                  <h4 className="ui-group-title">{t[`${kind}Kind`]}</h4>
                  {list.length > 1 && <Button variant="ghost" size="sm" onClick={() => setOff(host, list.map((d) => d.id), on)}>{on ? t.allOff : t.allOn}</Button>}
                </header>
                {list.map((d) => <Row key={d.id} host={host} d={d} />)}
              </section>
            )
          );
        })}
      </div>
    </>
  );
}

function Row({ host, d }: { host: Host; d: SheetDim }) {
  const t = useTexts(texts);
  const lang = useLang();
  const density = useDensity();
  const picked = useDims((s) => s.picked === d.id || s.lit === d.id);
  const [over, setOver] = useState(false);
  const light = (on: boolean): void => {
    setOver(on);
    useDims.setState({ lit: on ? d.id : null });
  };
  const own = isOwn(d) ? ownOf(host, d.id) : undefined;
  const text = `${d.count > 1 ? `${d.count}× ` : ''}${localText(d.text, lang)}`;
  const size = density === 'pro' ? 'sm' : 'md';
  return (
    <div className="dims-row" data-lit={(picked && !over) || undefined} onPointerEnter={(e) => e.pointerType !== 'touch' && light(true)} onPointerLeave={() => light(false)} onFocus={() => light(true)} onBlur={() => light(false)}>
      <Checkbox checked={d.state !== 'off'} disabled={d.state === 'lost'} onChange={(on) => setOff(host, [d.id], !on)}>
        <span className="dims-name">
          <b>{text}</b> <span>{d.state === 'lost' ? t.lost : `${t[d.what as 'hole']}, ${t[d.view]}`}{d.state === 'crowded' && `, ${t.noRoom}`}</span>
        </span>
      </Checkbox>
      {own && own.type !== 'between' && d.state !== 'lost' && <IconButton size={size} icon="tausch" label={own.type === 'diameter' ? t.toRadius : t.toDiameter} onClick={() => switchOwn(host, d.id, own.type === 'diameter' ? 'radius' : 'diameter')} />}
      {d.state === 'shown' && isPlaced(host, d) && <IconButton size={size} icon="zurueck" label={t.back} onClick={() => autoPlace(host, d)} />}
      {isOwn(d) && <IconButton size={size} icon="papierkorb" label={t.remove(text)} onClick={() => removeDim(host, d)} />}
    </div>
  );
}
