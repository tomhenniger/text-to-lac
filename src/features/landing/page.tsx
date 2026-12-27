import './landing.css';
import { type ReactNode, useEffect } from 'react';
import { useLang, useTexts } from '../../i18n/index.ts';
import { isDark, setSettings, useSettings } from '../../store/settings.ts';
import { IconButton, TipProvider } from '../../ui/button.tsx';
import { DensityProvider } from '../../ui/context.tsx';
import house from '../../ui/foto-haus.jpg';
import { Icon } from '../../ui/icon.tsx';
import { Wordmark } from '../../ui/ink.tsx';
import { Menu } from '../../ui/menu.tsx';
import { BRAND } from '../../ui/wordmark.ts';
import { Drawing } from './art.tsx';
import { appLink, Stage } from './stage.tsx';
import { texts } from './texts.ts';

const LETTERS = Array.from({ length: 19 }, (_, i) => 10 + i * 15.9);

/** Startseite. Sie lädt nichts aus `src/app/`, damit sie klein bleibt. */
export function Landing() {
  const t = useTexts(texts);
  useEffect(() => {
    document.title = `${BRAND} – ${t.title}`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.description);
  }, [t]);
  return (
    <DensityProvider value="simple">
      <TipProvider>
        <div className="land">
          <Head />
          <main>
            <div className="land-in land-hero">
              <h1>{t.headline}</h1>
              <p>{t.lead}</p>
            </div>
            <Stage />
            <div id="wege" className="land-ways">
              <section className="land-in land-wide">
                <Words title={t.own} text={t.ownText} href={appLink('erfassen')} go={t.ownGo} />
                <Drawing className="land-bleed" box={[0, 0, 320, 92]} written pick={(a, lang) => [...a.letters, ...a.note[lang]]} label={t.ownArt}>
                  <svg viewBox="0 0 320 92" aria-hidden="true">
                    <path className="ui-line" d={LETTERS.map((x) => `M${x} 9h14.400v19h-14.400zM${x + 1.5} 22.500h11.400`).join('')} stroke="var(--color-papier-linie)" strokeWidth={0.35} />
                  </svg>
                </Drawing>
              </section>
              <section className="land-in land-left">
                <Words title={t.trace} text={t.traceText} href={appLink('nachzeichnen')} go={t.traceGo} />
                <div className="land-pair land-bleed">
                  <img src={house} alt={t.tracePhoto} width={960} height={720} loading="lazy" />
                  <Drawing box={[150.6, 0, 149.4, 113]} pick={(a) => a.house} label={t.traceArt} />
                </div>
              </section>
              <section className="land-in land-right">
                <Drawing box={[-7, -5, 184, 126]} pick={(a) => a.pot} label={t.modelArt} />
                <div>
                  <Words title={t.model} text={t.modelText} href={appLink('werkzeuge', { art: 'model' })} go={t.modelGo} />
                  <div className="land-kinds">
                    {([['edges', t.edges], ['cross', t.cross], ['dots', t.dots]] as const).map(([kind, name]) => (
                      <figure key={kind}>
                        <Drawing box={[-5, -4, 70, 52]} pick={(a) => a[kind]} label={name} />
                        <figcaption aria-hidden="true">{name}</figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
              </section>
              <section className="land-in land-wide">
                <Words title={t.colors} text={t.colorsText} href={appLink('text', { text: '' })} go={t.colorsGo} />
                <Drawing className="land-bleed" box={[0, 0, 320, 88]} written pick={(a, lang) => [...a.year[lang], ...a.sparks]} label={t.colorsArt} />
              </section>
            </div>
            <Facts />
          </main>
          <footer>
            <div className="land-in">
              <span>{t.unofficial}</span>
              <span>{t.fonts}</span>
            </div>
          </footer>
        </div>
      </TipProvider>
    </DensityProvider>
  );
}

function Head() {
  const t = useTexts(texts);
  const lang = useLang();
  const dark = isDark(useSettings((s) => s.theme));
  return (
    <header className="land-in land-head">
      <a href="/" aria-label={t.home}>
        <Wordmark height={34} width={1.5} />
      </a>
      <nav aria-label={t.nav}>
        <a href="#wege">{t.ways}</a>
        <a href="#brauchst">{t.needs}</a>
      </nav>
      <Menu align="end" items={LANGS.map(({ id, name }) => ({ id, label: name, checked: id === lang, run: () => setSettings({ lang: id }) }))}>
        <IconButton icon="sprache" label={t.language} size="lg" />
      </Menu>
      <IconButton icon={dark ? 'sonne' : 'mond'} label={dark ? t.light : t.dark} size="lg" onClick={() => setSettings({ theme: dark ? 'hell' : 'dunkel' })} />
      <a className="ui-btn" data-variant="outline" data-size="lg" href="/app/">
        {t.open}
      </a>
    </header>
  );
}
/** Jede Sprache steht in sich selbst da, wer sie sucht, findet sie so. */
const LANGS = [{ id: 'de', name: 'Deutsch' }, { id: 'en', name: 'English' }] as const;

const Words = ({ title, text, href, go }: { title: string; text: string; href: string; go: ReactNode }) => (
  <div className="land-words">
    <div>
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
    <a className="ui-btn" data-variant="ghost" data-size="lg" href={href}>
      {go}
      <Icon name="pfeilR" size={18} />
    </a>
  </div>
);

function Facts() {
  const t = useTexts(texts);
  return (
    <section className="land-facts" id="brauchst">
      <div className="land-in">
        <div>
          <h2>{t.needs}</h2>
          <dl>
            {[[t.printer, t.printerText], [t.software, t.softwareText], [t.paper, t.paperText], [t.pen, t.penText]].map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h2>{t.data}</h2>
          <p>{t.dataText}</p>
        </div>
      </div>
    </section>
  );
}
