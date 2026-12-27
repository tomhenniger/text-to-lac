import { type CSSProperties, Suspense, useRef, useState } from 'react';
import { PAPERS } from '../engine/papers.ts';
import { useFormat } from '../i18n/format.ts';
import { useLabel, useTexts } from '../i18n/index.ts';
import { useEditor } from '../store/editor.ts';
import { setSettings, useSettings } from '../store/settings.ts';
import { Button, IconButton, Kbd } from '../ui/button.tsx';
import { ACTUAL, usePointer, useZoom } from '../ui/canvas/index.ts';
import { Tools } from '../ui/choice.tsx';
import { DensityProvider, useDrag } from '../ui/context.tsx';
import { Icon } from '../ui/icon.tsx';
import { Wordmark } from '../ui/ink.tsx';
import { useMedia } from '../ui/media.ts';
import { Menu, MenuBar } from '../ui/menu.tsx';
import { Popover } from '../ui/overlay.tsx';
import { Panel } from '../ui/panel.tsx';
import { SavedMark } from '../ui/status.tsx';
import { Boundary } from './boundary.tsx';
import { commandsFor, menuEntries, runId, useCommandContext } from './commands.ts';
import { useDrawings } from './drawings.ts';
import type { Context, PanelDef } from './feature.ts';
import { FEATURES, PANELS, TOOLS } from './features.ts';
import { type MenuId, MENUS } from './menus.ts';
import { DocName } from './doc-name.tsx';
import { ModeSwitch, UndoRedo } from './parts.tsx';
import { go } from './route.ts';
import { useFreeArea, useOptionsBar, useStage, useStageParts } from './stage.ts';
import { useSummary } from './summary.ts';
import { texts } from './texts.ts';
import { chooseTool, useTool } from './tool.ts';
import { sheet } from './ui-state.ts';

/** Arbeitsfenster im Pro-Modus. Menüs, Werkzeuge und Bereiche bringen die Ordner unter `src/features/` mit. */
export function ProFrame() {
  const t = useTexts(texts);
  const free = useRef<HTMLElement>(null);
  const insets = useFreeArea(free);
  const rulers = useSettings((s) => s.rulers);
  const area = useSettings((s) => s.machineArea);
  const width = useSettings((s) => s.panelWidth);
  const parts = useStageParts();
  useStage(insets && { ...parts, insets, rulers, guides: true, area, onActivate: activate });
  return (
    <DensityProvider value="pro">
      <div className="ui-pro" style={{ '--breite': `${width}px` } as CSSProperties}>
        <MenuRow />
        <OptionsRow />
        <ToolColumn />
        <main ref={free} className="ui-free" aria-label={t.sheet} />
        <Docks />
        <StatusRow />
      </div>
    </DensityProvider>
  );
}
const activate = (): void => runId('studio.edit');

/** Vor der ersten Änderung zählt, wann das Projekt zuletzt gesichert wurde, sofern das heute war. */
function savedBefore(c: Context): number | null {
  const at = c.docs.find((d) => d.id === c.doc.id)?.updatedAt;
  return at && new Date(at).toDateString() === new Date().toDateString() ? Date.parse(at) : null;
}

function MenuRow() {
  const t = useTexts(texts);
  const label = useLabel();
  const c = useCommandContext();
  const commands = commandsFor(c);
  const saving = useEditor((s) => s.saving);
  const savedAt = useEditor((s) => s.savedAt) ?? savedBefore(c);
  const menus = (Object.keys(MENUS) as MenuId[]).map((id) => ({ id, label: label(MENUS[id]), items: menuEntries(id, commands, c) }));
  return (
    <header className="ui-pro-menu ui-edge" data-side="top">
      <Wordmark height={19} width={1.9} />
      <MenuBar label={t.menu} menus={menus} />
      <div className="ui-mid">
        <DocName />
        <SavedMark state={saving} at={savedAt} />
      </div>
      <div className="ui-end">
        <button type="button" className="ui-field ui-find" data-size="sm" onClick={() => runId('app.search')}>
          <Icon name="suche" size={14} />
          <span>{t.find}</span>
          <Kbd keys="Mod+K" />
        </button>
        <ModeSwitch />
        <Button variant="primary" onClick={() => go('export')}>
          {t.export}
        </Button>
      </div>
    </header>
  );
}

function OptionsRow() {
  const t = useTexts(texts);
  const label = useLabel();
  const id = useTool((s) => s.id);
  const tool = TOOLS.find((x) => x.id === id);
  // Die alten Optionen blenden aus, während die neuen schon bedienbar sind.
  const [shown, setShown] = useState([id]);
  if (shown[0] !== id) setShown([id, shown[0]!]);
  const { bar } = useOptionsBar();
  if (bar)
    return (
      <div className="ui-pro-options ui-edge" data-side="top" role="toolbar" aria-label={t.options(bar.label)}>
        <span className="ui-tool-sign"><Icon name={bar.icon} size={18} /></span>
        <div className="ui-opts ui-swap flex-1">{bar.content}</div>
      </div>
    );
  return (
    <div className="ui-pro-options ui-edge" data-side="top" role="toolbar" aria-label={t.options(tool ? label(tool.label) : '')}>
      <span className="ui-tool-sign">{tool && <Icon name={tool.icon} size={18} />}</span>
      {shown.map((one, i) => {
        const Options = TOOLS.find((x) => x.id === one)?.options;
        const old = i > 0;
        return (
          <div key={one} className="ui-opts ui-swap" data-old={old || undefined} inert={old} onAnimationEnd={() => old && setShown((s) => s.slice(0, 1))}>
            {Options && (
              <Boundary small>
                <Suspense fallback={null}>
                  <Options />
                </Suspense>
              </Boundary>
            )}
          </div>
        );
      })}
      <div className="ui-end">
        <UndoRedo />
      </div>
    </div>
  );
}

const Foot = FEATURES.find((f) => f.toolFoot)?.toolFoot;
function ToolColumn() {
  const t = useTexts(texts);
  const label = useLabel();
  const id = useTool((s) => s.id);
  const items = TOOLS.flatMap((x, i) => {
    const item = { value: x.id, label: label(x.label), icon: x.icon, ...(x.shortcut && { shortcut: x.shortcut }), ...(x.more && { more: true }) };
    return i && TOOLS[i - 1]!.group !== x.group ? [null, item] : [item];
  });
  return (
    <div className="ui-pro-tools ui-edge" data-side="left">
      <Tools label={t.tools} value={id} onChange={chooseTool} items={items} />
      {Foot && (
        <div className="ui-foot">
          <Suspense fallback={null}>
            <Foot />
          </Suspense>
        </div>
      )}
    </div>
  );
}

const DOCKS = ['top', 'middle', 'bottom'] as const;
function Docks() {
  const t = useTexts(texts);
  const hidden = useSettings((s) => s.hiddenPanels);
  const narrow = useMedia('(max-width: 999px)');
  const panels = PANELS.filter((p) => !hidden.includes(p.id));
  if (narrow) return <DockColumn panels={panels} />;
  const docks = DOCKS.map((dock) => ({ dock, own: panels.filter((p) => p.dock === dock) })).filter((d) => d.own.length);
  return (
    <aside className="ui-pro-docks ui-edge" data-side="right" aria-label={t.panels}>
      <WidthHandle />
      {docks.map(({ dock, own }) => (
        <Dock key={dock} dock={dock} panels={own} />
      ))}
      {!docks.some((d) => d.dock === 'middle') && <div className="ui-rest" />}
    </aside>
  );
}
/** Unter 1000 px Breite: eine Spalte mit Symbolen, jeder Bereich klappt über dem Blatt auf. */
function DockColumn({ panels }: { panels: readonly PanelDef[] }) {
  const t = useTexts(texts);
  const label = useLabel();
  return (
    <aside className="ui-pro-docks ui-edge" data-side="right" data-narrow aria-label={t.panels}>
      {panels.map((p) => (
        <Popover key={p.id} label={label(p.label)} side="left" width={304} flush trigger={<IconButton icon={p.icon} label={label(p.label)} tipSide="left" />}>
          <Dock dock={p.dock} panels={[p]} open />
        </Popover>
      ))}
    </aside>
  );
}
function Dock({ dock, panels, open }: { dock: string; panels: readonly PanelDef[]; open?: boolean }) {
  const label = useLabel();
  const touch = useMedia('(pointer: coarse)');
  // Auf dem Tablet beginnt der unterste Kasten zugeklappt, sonst bliebe für die Ebenen kein Platz.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const id = chosen === undefined ? (touch && !open && dock === 'bottom' ? null : panels[0]!.id) : chosen;
  const active = id === null ? null : (panels.find((p) => p.id === id) ?? panels[0]!);
  const [End, PanelFoot] = [active?.end, active?.foot];
  return (
    <Panel
      dock={dock}
      tabs={panels.map((p) => ({ id: p.id, title: label(p.label), content: p === active && <Boundary small><Suspense fallback={null}><p.component /></Suspense></Boundary> }))}
      value={active?.id ?? null}
      onChange={(next) => setChosen(next === active?.id && panels.length > 1 && touch ? null : next)}
      {...(End && { end: <Suspense fallback={null}><End /></Suspense> })}
      {...(PanelFoot && { foot: <Suspense fallback={null}><PanelFoot /></Suspense> })}
    />
  );
}
const limit = (w: number): number => Math.max(256, Math.min(400, Math.round(w)));
function WidthHandle() {
  const t = useTexts(texts);
  const width = useSettings((s) => s.panelWidth);
  const drag = useDrag<{ x: number; width: number }>({
    start: (e) => ({ x: e.clientX, width }),
    move: (e, from) => setSettings({ panelWidth: limit(from.width + from.x - e.clientX) }),
    end: (from, cancelled) => cancelled && setSettings({ panelWidth: from.width }),
  });
  return (
    <div
      className="ui-width"
      role="separator"
      aria-orientation="vertical"
      aria-label={t.panelWidth}
      aria-valuemin={256}
      aria-valuemax={400}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={drag}
      onDoubleClick={() => setSettings({ panelWidth: 288 })}
      onKeyDown={(e) => {
        const by = { ArrowLeft: 8, ArrowRight: -8 }[e.key];
        if (!by) return;
        e.preventDefault();
        setSettings({ panelWidth: limit(width + by) });
      }}
    />
  );
}

const ZOOMS = [0.25, 0.5, 1, 2, 4, 8];
function StatusRow() {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const c = useCommandContext();
  const zoom = useZoom(sheet);
  const pointer = usePointer(sheet);
  const summary = useSummary();
  const busy = useDrawings((s) => [...s.byLayer.values()].filter((d) => d.state === 'busy').length);
  const failed = useDrawings((s) => [...s.byLayer.values()].some((d) => d.state === 'failed'));
  const { paper, machine } = c.doc;
  const preset = PAPERS.find((p) => p.id === paper.preset && Math.abs(p.w - paper.w) < 0.1 && Math.abs(p.h - paper.h) < 0.1);
  const size = `${f.number(paper.w, paper.w % 1 ? 1 : 0)} × ${f.mm(paper.h, paper.h % 1 ? 1 : 0)}`;
  const items = [...commandsFor(c).filter((x) => x.menu === 'view' && (x.group ?? 0) === 0 && !x.sub).map((x) => ({ id: x.id, label: label(x.label as never), shortcut: x.shortcut, run: () => runId(x.id) })), null, ...ZOOMS.map((z) => ({ id: String(z), label: f.percent(z), run: () => sheet.zoomTo(z * ACTUAL) }))];
  return (
    <footer className="ui-pro-status ui-edge" data-side="bottom" aria-label={t.status}>
      <Menu items={items}>
        <button type="button" aria-label={t.zoom(f.percent(zoom))} style={{ width: 62 }}>
          {f.percent(zoom)}
          <Icon name="runter" size={12} />
        </button>
      </Menu>
      <span>{preset ? `${label(preset.label)}, ${size}` : size}</span>
      <span className="ui-spare" style={{ minWidth: 128 }}>
        {pointer ? `X ${f.number(pointer[0], 1)}\u2002Y ${f.mm(pointer[1])}` : 'X –\u2002Y –'}
      </span>
      {summary && summary.strokes > 0 && (
        <>
          <span className="ui-spare">{t.strokes(f.number(summary.strokes), summary.strokes === 1)}</span>
          <span className="ui-spare">{t.travel(f.meters(summary.length))}</span>
          <span>{f.aboutDuration(summary.seconds)}</span>
        </>
      )}
      <span className={`ui-end ${failed || summary?.violations.length ? 'ui-bad' : 'ui-ok'}`} role="status">
        {failed ? <><Icon name="fehler" size={14} />{t.failed}</> : busy ? t.drawing(busy) : summary?.violations.length ? <><Icon name="warnung" size={14} />{t.outside}</> : summary?.strokes ? <><Icon name="haken" size={14} />{t.inside}</> : null}
      </span>
      <span>{machine}</span>
    </footer>
  );
}
