import { type ReactNode, useState } from 'react';
import { Button, IconButton } from '../ui/button.tsx';
import { OptionList, Segmented, Switch } from '../ui/choice.tsx';
import { DensityProvider } from '../ui/context.tsx';
import { NumberField } from '../ui/field.tsx';
import { Icon } from '../ui/icon.tsx';
import { Kbd } from '../ui/button.tsx';
import { Select } from '../ui/menu.tsx';
import { Slider, SliderField } from '../ui/slider.tsx';
import { Empty, Notice, Progress, Skeleton } from '../ui/status.tsx';
import { More } from './more.tsx';

const STATES = ['Ruhe', 'Zeiger darüber', 'Gedrückt', 'Fokus', 'Deaktiviert'];
const FORCE = [undefined, 'hover', 'active', 'focus'] as const;
const COLORS = ['tisch', 'rahmen', 'flaeche', 'flaeche-hoch', 'feld', 'fuellung', 'linie', 'linie-stark', 'schwebe', 'gedrueckt', 'schrift', 'leise', 'aus', 'akzent', 'akzent-text', 'akzent-sanft', 'auf-akzent', 'warnung', 'fehler', 'fehler-sanft', 'papier', 'tinte-blau', 'tinte-schwarz', 'tinte-rot', 'tinte-gruen', 'tinte-tuerkis', 'tinte-ocker', 'tinte-rosa', 'flaeche-einfach', 'tisch-einfach'];
const none = (): void => undefined;

function Row({ name, cells }: { name: ReactNode; cells: ReactNode[] }) {
  return (
    <tr className="border-t border-linie">
      <th scope="row" className="h-[38px] py-[5px] pr-3.5 text-left align-middle font-medium text-leise">
        {name}
      </th>
      {cells.map((c, i) => (
        <td key={i} className="py-[5px] pr-3.5 align-middle">
          {c}
        </td>
      ))}
    </tr>
  );
}
const Box = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="mb-4 bg-flaeche shadow-[0_0_0_1px_var(--color-rahmen)]">
    <h3 className="border-b border-linie px-3 py-[5px] font-semibold">{title}</h3>
    {children}
  </div>
);

/** Aufbau wie docs/design/bausteine.html, damit sich beide Bilder übereinanderlegen lassen. */
export function Gallery() {
  const [size, setSize] = useState(3.92);
  const [option, setOption] = useState('c');
  const tool = (attrs: object, on = false): ReactNode => (
    <button type="button" className="ui-tool" role="checkbox" data-solo aria-label="Stift" aria-checked={on} {...attrs}>
      <Icon name="stift" size={18} />
    </button>
  );
  const x = (more: object = {}): ReactNode => <NumberField label="X" value={146.7} onChange={none} step={0.1} unit="mm" {...more} />;
  const smooth = (more: object = {}): ReactNode => <SliderField label="Glätten" value={35} onChange={none} min={0} max={100} unit="%" {...more} />;
  const sheet = (more: object = {}): ReactNode => <Select label="Ausrichten an" value="blatt" onChange={none} options={[{ value: 'blatt', label: 'Blatt' }, { value: 'auswahl', label: 'Auswahl' }]} {...more} />;
  const seg = (value: 'e' | 's', second: object = {}, all: object = {}): ReactNode => (
    <Segmented label="Auswählen" value={value} onChange={none} options={[{ value: 'e', label: 'Ebene', ...all }, { value: 's', label: 'Strich', ...all, ...second }]} />
  );
  const sw = (on: boolean, more: object = {}): ReactNode => (
    <Switch checked={on} onChange={none} {...more}>
      {on ? 'An' : 'Aus'}
    </Switch>
  );
  const dot = (on: boolean, more: object = {}): ReactNode => (
    <button type="button" className="ui-check" role="radio" aria-label="Auswahlpunkt" aria-checked={on} {...more}>
      <span className="ui-dot" />
    </button>
  );
  const row = (attrs: object): ReactNode => (
    <div className="ui-row pl-2!" {...attrs}>
      <Icon name="auge" size={16} />
      <span className="ui-truncate">Brief</span>
    </div>
  );
  return (
    <main className="px-8 pt-7 pb-9">
      <h1 className="mb-4 text-xl font-semibold">Bausteine und Zustände</h1>
      <div className="grid grid-cols-[minmax(0,1fr)_340px] gap-10" id="zustaende">
        <div>
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr>
                <th className="w-[122px]" aria-label="Baustein" />
                {STATES.map((s) => (
                  <th key={s} scope="col" className="h-[38px] py-[5px] pr-3.5 text-left align-middle text-xs font-medium text-leise">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Row name="Hauptknopf" cells={[...FORCE.map((force, i) => <Button key={i} variant="primary" force={force}>Exportieren</Button>), <Button key="d" variant="primary" disabled>Exportieren</Button>]} />
              <Row name="Nebenknopf" cells={[...FORCE.map((force, i) => <Button key={i} icon="nachzeichnen" force={force}>Neu erkennen</Button>), <Button key="d" icon="nachzeichnen" disabled>Neu erkennen</Button>]} />
              <Row name="Ohne Rand" cells={[...FORCE.map((force, i) => <Button key={i} variant="ghost" force={force}>Abbrechen</Button>), <Button key="d" variant="ghost" disabled>Abbrechen</Button>]} />
              <Row name="Symbolknopf" cells={[...FORCE.map((force, i) => <IconButton key={i} icon="alLinks" label="Links ausrichten" force={force} />), <IconButton key="d" icon="alLinks" label="Links ausrichten" disabled />]} />
              <Row name="Werkzeug" cells={[tool({}), tool({ 'data-force': 'hover' }), tool({}, true), tool({ 'data-force': 'focus' }, true), tool({ disabled: true })]} />
              <Row name="Feld" cells={[x(), x({ force: 'hover' }), x({ force: 'active' }), x({ force: 'active focus' }), x({ disabled: true })]} />
              <Row name="Feld mit Fehler" cells={[<div key="f" className="ui-field" data-align="right" data-invalid=""><span className="ui-name">B</span><input aria-label="Breite" aria-invalid="true" value="412 mm" readOnly /></div>, <span key="e" className="text-fehler">Höchstens 300 mm</span>, '', '', '']} />
              <Row name="Reglerfeld" cells={[smooth(), smooth({ force: 'hover' }), smooth({ force: 'active', value: 48 }), smooth({ force: 'focus' }), smooth({ disabled: true })]} />
              <Row name="Auswahlliste" cells={[sheet(), sheet({ force: 'hover' }), sheet({ force: 'active' }), sheet({ force: 'active focus' }), sheet({ disabled: true })]} />
              <Row name="Schalter" cells={[sw(true), '', '', sw(true, { force: 'focus' }), sw(true, { disabled: true })]} />
              <Row name="Schalter, aus" cells={[sw(false), '', '', sw(false, { force: 'focus' }), sw(false, { disabled: true })]} />
              <Row name="Umschalter" cells={[seg('e'), seg('e', { force: 'hover' }), seg('s'), seg('e', { force: 'focus' }), seg('' as 'e', {}, { disabled: true })]} />
              <Row name="Auswahlpunkt" cells={[dot(false), dot(false, { 'data-row': '', 'data-force': 'hover', style: { height: 31, paddingLeft: 8 } }), dot(true, { 'data-row': '', style: { height: 31, paddingLeft: 8 } }), dot(true, { 'data-force': 'focus', style: { minHeight: 0, borderRadius: 9 } }), dot(false, { disabled: true })]} />
              <Row name={<>Ebenenzeile<br /><span className="text-xs font-normal">4: zieht, 5: Einfügestelle</span></>} cells={[row({}), row({ 'data-force': 'hover' }), <div key="s" role="listbox" aria-label="Ebenen">{row({ role: 'option', 'aria-selected': true })}</div>, row({ 'data-lifted': '', style: { transform: 'translate(6px, 2px)' } }), <div key="g" className="relative h-0.5"><i className="ui-gap" /></div>]} />
            </tbody>
          </table>
          <h2 className="mt-[22px] mb-2.5 text-lg font-semibold">Farben</h2>
          <div className="mt-1.5 grid grid-cols-11 gap-2">
            {COLORS.map((c) => (
              <div key={c}>
                <i className="block h-7 rounded-sm shadow-[inset_0_0_0_1px_var(--color-linie-stark)]" style={{ background: `var(--color-${c})` }} />
                <span className="mt-[3px] block text-2xs wrap-anywhere text-leise">{c}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <Box title="Ebenen: leer">
            <Empty text="Noch nichts auf dem Blatt. Tipp einen Text oder zieh ein Bild hinein.">
              <Button icon="text">Text hinzufügen</Button>
            </Empty>
          </Box>
          <Box title="Ebenen: lädt">
            <Skeleton />
          </Box>
          <Box title="Nachzeichnen: läuft">
            <div className="ui-empty">
              <p>
                Striche werden verfolgt <span className="ui-quiet ui-num">62&nbsp;%</span>
              </p>
              <Progress label="Striche werden verfolgt" value={0.62} />
              <Button>Abbrechen</Button>
            </div>
          </Box>
          <Box title="Nachzeichnen: Fehler">
            <div className="px-3 py-3.5">
              <Notice title="Keine Linien gefunden">Das Foto ist zu dunkel. Versuch es bei Tageslicht oder stell die Empfindlichkeit höher.</Notice>
            </div>
          </Box>
          <Box title="Schieberegler im einfachen Modus">
            <div className="px-3 py-3.5">
              <DensityProvider value="simple">
                <Slider label="Größe" value={size} onChange={setSize} min={2} max={8} step={0.1} digits={0} unit="mm" ends={['klein', 'groß']} />
              </DensityProvider>
            </div>
          </Box>
          <Box title="Auswahl im einfachen Modus">
            <div className="px-3 py-3.5">
              <OptionList label="Auswahl" value={option} onChange={setOption} options={[{ value: 'a', label: 'Ruhe' }, { value: 'b', label: 'Zeiger darüber', force: 'hover' }, { value: 'c', label: 'Ausgewählt' }]} />
            </div>
          </Box>
          <Box title="Menü">
            <div className="p-3">
              <div className="ui-menu w-max" aria-hidden="true">
                <div className="ui-item"><span className="ui-head" />Duplizieren<Kbd keys="Mod+J" /></div>
                <div className="ui-item" data-force="hover"><span className="ui-head" />Nach vorn<Kbd keys="Mod+]" /></div>
                <hr />
                <div className="ui-item"><span className="ui-head"><Icon name="haken" size={14} /></span>Lineale<Kbd keys="Mod+R" /></div>
                <div className="ui-item" data-disabled aria-disabled="true"><span className="ui-head" />Wiederholen<Kbd keys="Shift+Mod+Z" /></div>
              </div>
            </div>
          </Box>
        </div>
      </div>
      <More />
    </main>
  );
}
