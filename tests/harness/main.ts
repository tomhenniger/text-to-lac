import * as generators from '../../src/engine/generators/index.ts';
import * as occasions from '../../src/engine/occasions.ts';
import * as tools from '../../src/engine/output/tools.ts';
import * as papers from '../../src/engine/papers.ts';
import * as plate from '../../src/engine/plate/index.ts';
import * as document_ from '../../src/engine/plot/document.ts';
import * as defaults from '../../src/engine/text/defaults.ts';
import * as build from '../../src/engine/font/build.ts';
import * as editor from '../../src/store/editor.ts';
import * as fonts from '../../src/store/fonts.ts';
import * as imports from '../../src/store/imports.ts';
import * as library from '../../src/store/library.ts';
import * as db from '../../src/store/db.ts';
import * as pens from '../../src/store/pens.ts';
import * as printers from '../../src/store/printers.ts';
import * as start from '../../src/store/start.ts';
import * as guess from '../../src/engine/proof/guess.ts';
import * as review from '../../src/engine/proof/review.ts';
import * as align from '../../src/engine/align/types.ts';
import * as sample from '../../src/engine/scan/sample.ts';
import * as client from '../../src/workers/client.ts';

/** Alles, was die Oberfläche später benutzt, von den Browser-Tests aus aufrufbar. */
const hs = {
  align,
  build,
  client,
  db,
  defaults,
  document: document_,
  editor,
  fonts,
  generators,
  guess,
  imports,
  library,
  occasions,
  papers,
  pens,
  plate,
  printers,
  review,
  sample,
  start,
  tools,
};
export type Harness = typeof hs;
Object.assign(window, { hs });
