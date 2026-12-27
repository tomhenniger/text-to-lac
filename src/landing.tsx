import './guard.ts';
import './ui/theme.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { countVisit } from './store/count.ts';

countVisit('/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main>
      <h1>Handschrift</h1>
      <a href="/app/">Öffnen</a>
    </main>
  </StrictMode>,
);
