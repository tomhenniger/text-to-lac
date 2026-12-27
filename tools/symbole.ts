// Macht aus den Lucide-Symbolen der Entwürfe Daten für src/ui/icon.tsx: [Element, Attribute] je Form.
// Aufruf: node tools/symbole.ts
import { readFileSync, writeFileSync } from 'node:fs';

const source = JSON.parse(readFileSync(new URL('../docs/design/_bau/symbole.json', import.meta.url), 'utf8')) as Record<string, string>;
const out = Object.fromEntries(
  Object.entries(source).map(([name, svg]) => [
    name,
    [...svg.matchAll(/<(\w+)([^>]*?)\/?>(?:<\/\w+>)?/g)].map(([, tag, attrs]) => [tag, Object.fromEntries([...attrs!.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]))]),
  ]),
);
writeFileSync(new URL('../src/ui/icons.json', import.meta.url), `{\n${Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
