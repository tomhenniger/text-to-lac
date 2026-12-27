import './guard.ts';
import './ui/theme.css';
import './app/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/shell.tsx';
import { watchUpdate } from './app/update.ts';
import { countVisit } from './store/count.ts';
import { applySettings } from './store/settings.ts';

watchUpdate(import.meta.url);
countVisit('/app/');
applySettings();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
