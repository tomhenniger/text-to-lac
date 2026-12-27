import house from '../../docs/design/_bau/foto-haus.jpg';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { defaults, type Param, type ParamValues } from '../engine/params.ts';
import type { Stroke } from '../engine/types.ts';
import { Button, IconButton, TipProvider } from '../ui/button.tsx';
import { Checkbox, OptionList, RadioGroup, Segmented, Switch, Tools } from '../ui/choice.tsx';
import { DensityProvider } from '../ui/context.tsx';
import { NumberField, TextArea } from '../ui/field.tsx';
import { Icon, ICON_NAMES } from '../ui/icon.tsx';
import { DrawnCheck, InkChip, InkReveal, StrokeChip, Wordmark, WrittenInk } from '../ui/ink.tsx';
import { ContextMenu, Menu, MenuBar, type MenuEntry, Select } from '../ui/menu.tsx';
import { Dialog, Popover } from '../ui/overlay.tsx';
import { Panel } from '../ui/panel.tsx';
import { ParamControls } from '../ui/params.tsx';
import { NineGrid } from '../ui/nine-grid.tsx';
import { Compare, Corners, type Quad, Steps, Timeline, Zoomer } from '../ui/parts.tsx';
import { ReorderList } from '../ui/reorder.tsx';
import { Slider, SliderField } from '../ui/slider.tsx';
import { Busy, Notice, SavedMark } from '../ui/status.tsx';
import type { Place } from '../ui/texts.ts';

const Part = ({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) => (
  <section className={wide ? 'col-span-2' : ''} aria-label={title}>
    <h3 className="mb-2 font-semibold">{title}</h3>
    {children}
  </section>
);

const wave: Stroke = Array.from({ length: 80 }, (_, i) => [i * 1.2, 20 + 12 * Math.sin(i / 5)]);
const many = [{ strokes: Array.from({ length: 220 }, (_, i): Stroke => Array.from({ length: 24 }, (_, j) => [10 + (i % 20) * 9 + j * 0.3, 8 + Math.floor(i / 20) * 8 + 3 * Math.sin(j / 3 + i)])), color: 'var(--color-schrift)', width: 0.5 }];
const box = { minX: 0, minY: 0, maxX: 200, maxY: 100 };
const PARAMS: Param[] = [
  { key: 'n', kind: 'number', label: { de: 'Drehungen', en: 'Turns' }, min: 1, max: 80, step: 1, default: 24 },
  { key: 'art', kind: 'select', label: { de: 'Art', en: 'Kind' }, default: 'a', options: [{ value: 'a', label: { de: 'Rund', en: 'Round' } }, { value: 'b', label: { de: 'Eckig', en: 'Square' } }] },
  { key: 'zu', kind: 'bool', label: { de: 'Geschlossen', en: 'Closed' }, default: true, hint: { de: 'Anfang und Ende treffen sich', en: 'Start and end meet' } },
  { key: 'text', kind: 'text', label: { de: 'Text', en: 'Text' }, default: 'Oma', maxLength: 40 },
];

const ENTRIES: MenuEntry[] = [
  { id: 'a', label: 'Duplizieren', shortcut: 'Mod+J', run: () => undefined },
  { id: 'b', label: 'Nach vorn', shortcut: 'Mod+]', run: () => undefined },
  null,
  { id: 'c', label: 'Lineale', shortcut: 'Mod+R', checked: true, run: () => undefined },
  { id: 'd', label: 'Wiederholen', shortcut: 'Shift+Mod+Z', disabled: true },
  { id: 'e', label: 'Ausrichten', items: [{ id: 'e1', label: 'Links', icon: 'alLinks', run: () => undefined }] },
];

function Motion() {
  const [play, setPlay] = useState(0);
  const [at, setAt] = useState(() => new Date(2026, 11, 27, 14, 32).getTime());
  const [state, setState] = useState<'saved' | 'pending'>('saved');
  useEffect(() => {
    if (state !== 'pending') return;
    const t = setTimeout(() => {
      setState('saved');
      setAt((a) => a + 60_000);
    }, 400);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <div className="flex items-center gap-6">
      <Button onClick={() => setPlay(play + 1)}>Noch einmal</Button>
      <DrawnCheck key={play} size={24} />
      <svg viewBox="-2 0 100 40" width={200} height={80} aria-hidden="true">
        <WrittenInk strokes={useMemo(() => [wave], [])} width={0.8} color="var(--color-schrift)" play={play} />
      </svg>
      <InkReveal key={`r${play}`} groups={many} box={box} className="h-[100px] w-[200px]" />
      <Button onClick={() => setState('pending')}>Sichern</Button>
      <SavedMark state={state} at={at} />
      <SavedMark state="failed" at={null} />
    </div>
  );
}

function Both() {
  const [tool, setTool] = useState('auswahl');
  const [text, setText] = useState('Liebe Oma,\ndanke für das Paket.');
  const [v, setV] = useState({ x: 146.7, glatt: 35, an: true, kasten: true, wahl: 'a', seg: 'links', liste: 'a4', ort: 'middleCenter' as Place });
  const set = (c: Partial<typeof v>): void => setV((o) => ({ ...o, ...c }));
  const [values, setValues] = useState<ParamValues>(() => defaults(PARAMS));
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(['Brief', 'Haus', 'Unterschrift', 'Rahmen', 'Foto'].map((id) => ({ id })));
  const [picked, setPicked] = useState(['Brief']);
  const [tab, setTab] = useState('ebenen');
  const [time, setTime] = useState(80);
  const [corners, setCorners] = useState<Quad>([[0.1, 0.12], [0.9, 0.08], [0.94, 0.92], [0.06, 0.88]]);
  return (
    <div className="grid grid-cols-2 gap-x-10 gap-y-7">
      <Part title="Regler">
        <div className="grid gap-2">
          <NumberField label="X" value={v.x} onChange={(x) => set({ x })} step={0.1} unit="mm" min={0} max={300} />
          <SliderField label="Glätten" value={v.glatt} onChange={(glatt) => set({ glatt })} min={0} max={100} unit="%" />
          <Slider label="Glätten" value={v.glatt} onChange={(glatt) => set({ glatt })} min={0} max={100} unit="%" ends={['roh', 'glatt']} />
          <Switch checked={v.an} onChange={(an) => set({ an })}>Zweiter Strich als Schatten</Switch>
          <Checkbox checked={v.kasten} onChange={(kasten) => set({ kasten })}>Lineatur mitzeichnen</Checkbox>
          <RadioGroup label="Gerät" value={v.wahl} onChange={(wahl) => set({ wahl })} options={[{ value: 'a', label: 'Mit dem Finger' }, { value: 'b', label: 'Auf Papier' }]} />
          <Segmented label="Ausrichtung" value={v.seg} onChange={(seg) => set({ seg })} options={[{ value: 'links', label: 'Links' }, { value: 'mitte', label: 'Mitte' }, { value: 'rechts', label: 'Rechts' }]} />
          <Select label="Papier" value={v.liste} onChange={(liste) => set({ liste })} options={[{ value: 'a4', label: 'A4 hoch', detail: '210 × 297' }, { value: 'a5', label: 'A5 hoch', detail: '148 × 210' }, { value: 'post', label: 'Postkarte', detail: '148 × 105' }]} />
          <TextArea aria-label="Text" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      </Part>
      <Part title="Bereich mit Ebenen">
        <div className="flex h-[300px] flex-col shadow-[0_0_0_1px_var(--color-rahmen)]">
          <Panel
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'ebenen', title: 'Ebenen', content: <ReorderList label="Ebenen" tree items={rows} selected={picked} onSelect={(id) => setPicked([id])} onReorder={(ids) => setRows(ids.map((id) => ({ id })))} render={(r) => <span className="ui-truncate">{r.id}</span>} /> },
              { id: 'verlauf', title: 'Verlauf', content: <p className="p-3">Text geändert</p> },
            ]}
            foot={<IconButton icon="plus" label="Neue Ebene" />}
          />
        </div>
      </Part>
      <Part title="Regler aus der Engine">
        <div className="grid gap-2">
          <ParamControls params={PARAMS} values={values} onChange={(k, x) => setValues((o) => ({ ...o, [k]: x }))} />
        </div>
      </Part>
      <Part title="Menüs, Fläche, Dialog">
        <div className="flex flex-wrap items-center gap-2">
          <Menu items={ENTRIES}>
            <Button iconEnd="runter">Menü</Button>
          </Menu>
          <ContextMenu items={ENTRIES}>
            <div className="ui-quiet px-3 py-2 shadow-[inset_0_0_0_1px_var(--color-linie-stark)]">Rechtsklick</div>
          </ContextMenu>
          <Popover label="Stift" width={240} trigger={<Button><StrokeChip color="var(--color-tinte-blau)" width={0.5} /> Stift</Button>}>
            <div className="p-3">
              <InkChip color="var(--color-tinte-blau)" />
              <Slider label="Breite" value={5} onChange={() => undefined} min={1} max={20} />
            </div>
          </Popover>
          <Button onClick={() => setOpen(true)}>Dialog</Button>
          <Dialog title="Dokument ersetzen?" open={open} onClose={() => setOpen(false)} actions={<><Button variant="ghost" onClick={() => setOpen(false)}>Abbrechen</Button><Button variant="primary" onClick={() => setOpen(false)}>Ersetzen</Button></>}>
            <p>„Brief an Oma“ ist noch nicht gesichert.</p>
          </Dialog>
          <MenuBar label="Menü" menus={[{ id: 'd', label: 'Datei', items: ENTRIES }, { id: 'b', label: 'Bearbeiten', items: ENTRIES }]} />
        </div>
        <div className="mt-4 flex gap-4">
          <div className="bg-flaeche">
            <Tools label="Werkzeuge" value={tool} onChange={setTool} items={[{ value: 'auswahl', label: 'Auswahl', icon: 'auswahl', shortcut: 'V' }, { value: 'text', label: 'Text', icon: 'text', shortcut: 'T' }, null, { value: 'stift', label: 'Zeichnen', icon: 'stift', shortcut: 'B' }]} />
          </div>
          <div className="grid flex-1 content-start gap-3">
            <OptionList label="Schrift" value={v.wahl} onChange={(wahl) => set({ wahl })} options={[{ value: 'a', label: 'Meine Handschrift' }, { value: 'b', label: 'Schreibschrift' }]} />
            <Notice tone="warning" title="Linie trifft nicht">Die Schrift ist größer als der Zeilenabstand.</Notice>
            <Busy label="Striche werden verfolgt" value={0.4} onCancel={() => undefined} />
          </div>
        </div>
      </Part>
      <Part title="Schritte, Zoom, Platz">
        <Steps steps={['Foto', 'Ecken', 'Linien']} current={1} />
        <div className="mt-4 flex items-start gap-6">
          <Zoomer zoom={1.25} onIn={() => undefined} onOut={() => undefined} onFit={() => undefined} />
          <div className="w-24">
            <NineGrid value={v.ort} onChange={(ort) => set({ ort })} ratio={0.8} />
          </div>
        </div>
        <div className="mt-4">
          <Timeline parts={[{ color: 'var(--color-tinte-blau)', label: 'Blau', from: 0, to: 150 }, { color: 'var(--color-tinte-rot)', label: 'Rot', from: 170, to: 279 }]} duration={279} value={time} onChange={setTime} />
        </div>
      </Part>
      <Part title="Vorher und nachher, Ecken">
        <div className="grid grid-cols-2 gap-4">
          <Compare ratio={1.5} beforeLabel="Foto" afterLabel="Striche" before={<div className="h-full w-full bg-fuellung" />} after={<div className="h-full w-full bg-papier" />} />
          <Corners src={house} ratio={1.5} value={corners} onChange={setCorners} label="Ecken des Blatts" />
        </div>
      </Part>
    </div>
  );
}

/** Was im Entwurf der Bausteine nicht vorkommt: echt bedienbar, in beiden Dichten. */
export const More = () => (
  <>
    <h2 className="mt-10 mb-4 text-lg font-semibold">Bewegung</h2>
    <Motion />
    <h2 className="mt-10 mb-4 text-lg font-semibold" id="pro">Pro</h2>
    <Both />
    <h2 className="mt-10 mb-4 text-lg font-semibold" id="einfach">Einfach</h2>
    <DensityProvider value="simple">
      <TipProvider>
        <div className="text-base">
          <Both />
        </div>
      </TipProvider>
    </DensityProvider>
    <h2 className="mt-10 mb-4 text-lg font-semibold">Wortmarke und Symbole</h2>
    <Wordmark />
    <div className="mt-4 grid grid-cols-12 gap-3">
      {ICON_NAMES.map((name) => (
        <div key={name} className="text-2xs text-leise">
          <Icon name={name} size={18} />
          {name}
        </div>
      ))}
    </div>
  </>
);
