import '../ui/theme.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applySettings, setSettings } from '../store/settings.ts';
import { TipProvider } from '../ui/button.tsx';
import { CanvasPage } from './canvas.tsx';
import { Gallery } from './gallery.tsx';

// Bausteinseite, nur für die Entwicklung: `pnpm dev`, dann /bausteine.html. Thema und Sprache per Adresse:
// ?thema=dunkel&sprache=en, die Zeichenfläche allein mit ?punkte=50000
const query = new URLSearchParams(location.search);
setSettings({ theme: query.get('thema') === 'dunkel' ? 'dunkel' : 'hell', lang: query.get('sprache') === 'en' ? 'en' : 'de' });
applySettings();
// Die Seite scrollt, die Anwendung nicht.
if (!query.has('punkte')) document.documentElement.style.height = document.body.style.height = 'auto';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TipProvider>
      {query.has('punkte') ? <CanvasPage points={Number(query.get('punkte'))} pro={!query.has('einfach')} /> : <Gallery />}
    </TipProvider>
  </StrictMode>,
);
