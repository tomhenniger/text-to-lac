import { lazy, Suspense, useDeferredValue, useEffect, useLayoutEffect } from 'react';
import { useLabel, useTexts } from '../i18n/index.ts';
import { keepData, start } from '../store/start.ts';
import { useEditor } from '../store/editor.ts';
import { useSettings } from '../store/settings.ts';
import { TipProvider } from '../ui/button.tsx';
import { GestureProvider } from '../ui/context.tsx';
import { useMedia } from '../ui/media.ts';
import { BRAND } from '../ui/wordmark.ts';
import { arrive } from './arrive.ts';
import { Boundary } from './boundary.tsx';
import { listenClipboard } from './clipboard.ts';
import { listenKeys } from './commands.ts';
import { gesture, watchDrawings } from './drawings.ts';
import { watchGuides } from './guides.ts';
import { notify, report } from './notify.ts';
import { Overlays } from './overlays.tsx';
import { PRO, resolve, setMode, useRoute } from './route.ts';
import { Screens } from './screens.tsx';
import { AppSheet, watchTravel } from './sheet.tsx';
import { watchSummary } from './summary.ts';
import { texts } from './texts.ts';

/** Verbindet Speicher, Worker, Tasten und Zwischenablage mit der Seite. */
function connect(): () => void {
  const off = [watchDrawings(), watchGuides(), watchTravel(), watchSummary(), listenKeys(), listenClipboard()];
  start().then(({ taken, skipped }) => {
    if (skipped) notify({ tone: 'warning', title: { de: texts.skipped.de(skipped), en: texts.skipped.en(skipped) } });
    if (taken) notify({ tone: taken.failed.length ? 'warning' : 'info', title: { de: texts.taken.de(taken.fonts.length), en: texts.taken.en(taken.fonts.length) }, ...(taken.failed.length && { text: { de: texts.takenFailed.de(taken.failed.join(', ')), en: texts.takenFailed.en(taken.failed.join(', ')) } }) });
  }, report).then(arrive).catch(report);
  // Nach der ersten eigenen Arbeit bitten, die Daten zu behalten. Vorher wäre die Frage grundlos.
  const once = useEditor.subscribe((s, old) => {
    if (s.savedAt === null || s.savedAt === old.savedAt) return;
    once();
    void keepData().catch(() => undefined);
  });
  const branched = useEditor.subscribe((s, old) => {
    if (s.branched && s.branched !== old.branched) notify({ tone: 'warning', title: { de: texts.branched.de(s.branched), en: texts.branched.en(s.branched) } });
  });
  return () => [once, branched, ...off].forEach((f) => f());
}

export function App() {
  useEffect(connect, []);
  return (
    <Boundary>
      <TipProvider>
        <GestureProvider value={gesture}>
          <Shell />
        </GestureProvider>
      </TipProvider>
    </Boundary>
  );
}

const ProFrame = lazy(() => import('./pro-frame.tsx').then((m) => ({ default: m.ProFrame })));

function Shell() {
  const t = useTexts(texts);
  const label = useLabel();
  // Aufgeschoben bleibt der alte Bildschirm stehen, bis der neue geladen ist; erst dann beginnt der Wechsel.
  const mode = useDeferredValue(useSettings((s) => s.mode));
  const view = useDeferredValue(useRoute((s) => s.view));
  const name = useEditor((s) => s.doc.name);
  // Auf dem Telefon gibt es nur den einfachen Modus; das Dokument bleibt offen.
  const phone = useMedia('(max-width: 640px)');
  useLayoutEffect(() => void (phone && setMode('simple')), [phone, mode]);
  const now = resolve(view, phone ? 'simple' : mode);
  const pro = now === PRO;
  const look = pro ? 'pro' : 'simple';
  const title = pro ? name : now.id === '' ? '' : label(now.title);
  useLayoutEffect(() => void (document.documentElement.dataset.mode = look), [look]);
  useLayoutEffect(() => void (document.title = title ? `${title} – ${BRAND}` : BRAND), [title]);
  const View = pro ? ProFrame : now.component;
  return (
    <div className="ui-app">
      <AppSheet />
      <Suspense fallback={<div aria-busy="true" aria-label={t.sheet} role="status" />}>
        <Screens
          screen={{
            key: pro ? PRO : now.id || 'start',
            look,
            canvas: pro || (now.canvas ?? false),
            node: (
              <Boundary>
                <View />
              </Boundary>
            ),
          }}
        />
      </Suspense>
      <Overlays />
    </div>
  );
}
