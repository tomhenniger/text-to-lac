import './guard.ts';
import './ui/theme.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { countVisit } from './store/count.ts';

countVisit('/app/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main>
      <h1>Handschrift</h1>
    </main>
  </StrictMode>,
);
