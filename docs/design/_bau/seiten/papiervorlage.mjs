import { seite, kopf, knopf, ic, zoomer } from '../teile.mjs';
import { vorlagenblatt } from '../leiter.mjs';
export default () => seite({ einfach: true, titel: 'Papiervorlage', stil: `
body{display:grid;grid-template-rows:auto minmax(0,1fr);font-size:var(--text-base);line-height:var(--lh-base)}
main{background:var(--color-tisch);position:relative;display:grid;place-items:center;min-height:0}
.pap{height:min(1123px,100vh - 124px);width:auto}.aus{display:none}[data-zustand~=voll] .aus{display:block}[data-zustand~=voll] .leer{display:none}
@media print{@page{size:A4;margin:0}.kopf{display:none}body,main{display:block;height:auto;background:none}.pap{width:210mm;height:297mm;box-shadow:none;background:#fff!important}}`,
  inhalt: kopf({ zurueck: 'Zurück', mitte: '<span class="stark">Papiervorlage</span>', rechts: knopf('Drucken', { art: 'haupt', extra: 'mittel', sym: 'druck', attr: 'onclick="print()"' }) }) + `<main data-darf>${vorlagenblatt({ klasse: 'pap leer' })}${vorlagenblatt({ klasse: 'pap aus', voll: 31 })}</main>` });
