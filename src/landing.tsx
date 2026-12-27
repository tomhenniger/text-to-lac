import './guard.ts';
import './ui/theme.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Landing } from './features/landing/page.tsx';
import { countVisit } from './store/count.ts';
import { applySettings } from './store/settings.ts';

countVisit('/');
applySettings();
document.documentElement.dataset.mode = 'simple';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
