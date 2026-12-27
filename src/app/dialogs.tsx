import { Dialog as Di } from 'radix-ui';
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLabel, useTexts } from '../i18n/index.ts';
import { select } from '../store/editor.ts';
import { Button, Kbd } from '../ui/button.tsx';
import { Icon } from '../ui/icon.tsx';
import { Dialog } from '../ui/overlay.tsx';
import { commandsFor, labelOf, run, useCommandContext } from './commands.ts';
import { find, type Hit, marked } from './find.ts';
import { MENUS } from './menus.ts';
import { showSheet } from './route.ts';
import { texts } from './texts.ts';
import { openOverlay, useOverlay } from './ui-state.ts';

const Projects = lazy(() => import('./projects.tsx'));

/** Befehlssuche, Kürzelliste, alle Projekte und „Über“. */
export default function Dialogs() {
  const open = useOverlay((s) => s.open);
  return (
    <>
      <Di.Root open={open === 'search'} onOpenChange={(o) => !o && openOverlay(null)}>
        <Di.Portal>
          <Di.Overlay className="ui-shade" data-clear />
          <Search />
        </Di.Portal>
      </Di.Root>
      <Shortcuts open={open === 'shortcuts'} />
      <About open={open === 'about'} />
      {open === 'projects' && <Suspense fallback={null}><Projects /></Suspense>}
    </>
  );
}

function Search() {
  const t = useTexts(texts);
  const label = useLabel();
  const id = useId();
  const c = useCommandContext();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const opener = useRef<Element | null>(null);
  const hits = useMemo(() => find(query, commandsFor(c), c), [query, c]);
  const list = useRef<HTMLDivElement>(null);
  const index = Math.min(at, hits.length - 1);
  useEffect(() => void list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }), [index, query]);

  const enabled = (h: Hit): boolean => h.command?.enabled?.(c) ?? true;
  const go = (h: Hit | undefined): void => {
    if (!h || !enabled(h)) return;
    openOverlay(null);
    // Erst schließen: Der Befehl darf selbst etwas öffnen oder den Fokus setzen.
    setTimeout(() => {
      if (h.layer) {
        select([h.layer.id]);
        showSheet();
      } else if (h.command) run(h.command);
    });
  };
  const kinds = [['command', t.commands], ['setting', t.settings], ['layer', t.layers]] as const;
  return (
    <Di.Content
      className="ui-search"
      aria-describedby={undefined}
      onOpenAutoFocus={() => void (opener.current = document.activeElement)}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        (opener.current as HTMLElement | null)?.focus();
      }}
    >
      <Di.Title className="ui-sr">{t.find}</Di.Title>
      <div className="ui-entry">
        <Icon name="suche" size={18} />
        <input
          role="combobox"
          aria-label={t.find}
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={hits.length ? `${id}-${index}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (step && hits.length) {
              e.preventDefault();
              setAt((index + step + hits.length) % hits.length);
            } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              go(hits[index]);
            }
          }}
        />
        <Kbd keys="Escape" />
      </div>
      <div className="ui-hits ui-scroll" role="listbox" id={`${id}-list`} aria-label={t.commands} ref={list}>
        {kinds.map(([kind, title]) => {
          const own = hits.map((h, i) => ({ h, i })).filter((x) => x.h.kind === kind);
          return own.length ? (
            <div key={kind} role="group" aria-labelledby={`${id}-${kind}`}>
              <h3 id={`${id}-${kind}`} role="presentation">{title}</h3>
              {own.map(({ h, i }) => (
                <div key={h.id} id={`${id}-${i}`} role="option" aria-selected={i === index} aria-disabled={!enabled(h) || undefined} onPointerMove={() => i !== index && setAt(i)} onClick={() => go(h)}>
                  {h.command?.icon ? <Icon name={h.command.icon} size={16} /> : <span className="ui-gap" />}
                  <span className="ui-truncate">{marked(label(h.label), query).map((p, k) => (p.hit ? <mark key={k}>{p.text}</mark> : p.text))}</span>
                  <span className="ui-where">{h.layer ? t.layer : h.command?.menu ? label(MENUS[h.command.menu]) : ''}</span>
                  {h.command?.shortcut && <Kbd keys={h.command.shortcut} />}
                </div>
              ))}
            </div>
          ) : null;
        })}
        {!hits.length && <p className="ui-quiet px-3.5 pt-3 pb-2">{t.noHits}</p>}
      </div>
      <footer>
        <span aria-hidden="true">↑↓ {t.choose}</span>
        <span aria-hidden="true">⏎ {t.execute}</span>
        <span role="status">{t.hits(hits.length)}</span>
      </footer>
    </Di.Content>
  );
}

function Shortcuts({ open }: { open: boolean }) {
  const t = useTexts(texts);
  const label = useLabel();
  const c = useCommandContext();
  const all = open ? commandsFor(c).filter((x) => x.shortcut) : [];
  const groups = [
    ...Object.entries(MENUS).map(([id, title]) => ({ title: label(title), rows: all.filter((x) => x.menu === id) })),
    { title: t.tools, rows: all.filter((x) => x.id.startsWith('app.tool-')) },
    { title: t.other, rows: all.filter((x) => !x.menu && !x.id.startsWith('app.tool-')) },
  ].filter((g) => g.rows.length);
  return (
    <Dialog title={t.shortcuts} open={open} onClose={() => openOverlay(null)} actions={<Button onClick={() => openOverlay(null)}>{t.close}</Button>} width={640}>
      <div className="ui-shortcuts">
        {groups.map((g) => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            <ul>
              {g.rows.map((x) => (
                <li key={x.id}>
                  <span>{label(x.id === 'app.undo' ? { de: texts.undo.de, en: texts.undo.en } : x.id === 'app.redo' ? { de: texts.redo.de, en: texts.redo.en } : labelOf(x, c))}</span>
                  <Kbd keys={x.shortcut!} />
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section>
          <h3>{t.canvasKeys}</h3>
          <ul>
            <li><span>{t.keyNudge}</span><Kbd keys="ArrowRight" /></li>
            <li><span>{t.keyNudgeFar}</span><Kbd keys="Shift+ArrowRight" /></li>
            <li><span>{t.keyPan}</span><Kbd keys="Space" /></li>
          </ul>
        </section>
      </div>
    </Dialog>
  );
}

function About({ open }: { open: boolean }) {
  const t = useTexts(texts);
  return (
    <Dialog title={t.about} open={open} onClose={() => openOverlay(null)} actions={<Button onClick={() => openOverlay(null)}>{t.close}</Button>}>
      <p>{t.aboutText}</p>
      <p className="mt-3">
        <a href="/lizenzen.txt" target="_blank" rel="noreferrer">
          {t.licenses}
        </a>
      </p>
    </Dialog>
  );
}
