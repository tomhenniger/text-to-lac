// Zieht die benutzten Lucide-Symbole (ISC) aus einem entpackten lucide-static in symbole.json.
// Aufruf: node symbole-holen.mjs <ordner/icons>
import fs from 'node:fs';
if (!process.argv[2]) { console.error('Ordner mit den Symbolen fehlt, symbole.json bleibt unverändert'); process.exit(1); }
const S = { auswahl:'mouse-pointer-2', text:'type', stift:'pencil', bezier:'pen-tool', knoten:'spline', radierer:'eraser', nachzeichnen:'scan-line', formen:'shapes', hand:'hand', zoom:'search', suche:'search',
 auge:'eye', augeZu:'eye-off', schloss:'lock', schlossAuf:'lock-open', plus:'plus', minus:'minus', x:'x', haken:'check', papierkorb:'trash-2', ordner:'folder', kopie:'copy', mehr:'ellipsis',
 runter:'chevron-down', rechts:'chevron-right', links:'chevron-left', hoch:'chevron-up', pfeilR:'arrow-right', pfeilL:'arrow-left', pfeilRunter:'arrow-down', zurueck:'undo-2', vor:'redo-2',
 alLinks:'align-start-vertical', alMitteH:'align-center-vertical', alRechts:'align-end-vertical', alOben:'align-start-horizontal', alMitteV:'align-center-horizontal', alUnten:'align-end-horizontal',
 spiegelH:'flip-horizontal-2', spiegelV:'flip-vertical-2', drehen:'rotate-cw', bild:'image', datei:'file', druck:'printer', hochladen:'upload', runterladen:'download', teilen:'share', kamera:'camera', tablet:'tablet', maus:'mouse', blatt:'file-text',
 play:'play', pause:'pause', start:'skip-back', ende:'skip-forward', warnung:'triangle-alert', fehler:'circle-alert', info:'info', okKreis:'circle-check', uhr:'clock', sonne:'sun', mond:'moon', menue:'menu', stern:'star', schere:'scissors', verkleinern:'shrink', ausrichten:'move-down', kette:'link-2', griff:'grip-vertical', handschrift:'signature', regler:'sliders-horizontal', gitter:'grid-3x3', lupePlus:'zoom-in', lupeMinus:'zoom-out', einpassen:'maximize', wellen:'waves', sprache:'languages', hilfe:'circle-question-mark', alLinksT:'text-align-start', alMitteT:'text-align-center', alRechtsT:'text-align-end',
 pipette:'pipette', eimer:'paint-bucket', pinsel:'brush', wuerfel:'box', wuerfel3:'boxes', qr:'qr-code', brief:'mail', etikett:'sticker', ort:'map-pin', ziehen:'move', kreuz:'crosshair', lineal:'ruler', erkennen:'scan', textrahmen:'text-cursor-input', cursor:'text-cursor', mischen:'shuffle', wiederholen:'repeat', palette:'palette', zufall:'dices', kacheln:'layout-grid', drehen3d:'rotate-3d', teilenLinie:'separator-vertical', einfuegen:'clipboard-paste', alleKopie:'copy-check', ersetzen:'replace-all', punktkreis:'circle-dashed', wort:'whole-word', tausch:'arrow-down-up', licht:'sun-medium', beschneiden:'crop' };
const out = {};
for (const [k, n] of Object.entries(S)) {
  const p = process.argv[2] + '/' + n + '.svg';
  if (!fs.existsSync(p)) { console.error('fehlt', k, n); continue; }
  out[k] = fs.readFileSync(p, 'utf8').replace(/<!--.*?-->/s, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace('</svg>', '').replace(/\s*\n\s*/g, '');
}
fs.writeFileSync(new URL('symbole.json', import.meta.url), JSON.stringify(out, null, 1));
