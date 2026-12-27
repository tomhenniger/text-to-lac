import { writeFileSync } from 'node:fs';
import { createTemplatePdf } from '../src/engine/template/pdf.ts';

/** Feste Vorlage unter der alten Adresse /vorlage.pdf; der Assistent erzeugt passendere im Browser. */
writeFileSync(new URL('../public/vorlage.pdf', import.meta.url), createTemplatePdf({ extent: 'basic', lang: 'de', format: 'A4', positions: false }));
