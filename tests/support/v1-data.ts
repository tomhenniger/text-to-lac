/** Daten, wie v1 sie im localStorage und in Dateien ablegte (Aufbau aus legacy/app/handschrift.html und studio.html). */
export const v1Font = {
  name: 'Meine Schrift', upem: 1000, ascent: 750, descent: -250, capheight: 700, xheight: 480,
  glyphsVar: {
    ' ': [{ adv: 300, strokes: [] }],
    a: [{ adv: 420, strokes: [[[20, 0], [200, 480], [380, 0]]] }, { adv: 400, strokes: [[[20, 10], [200, 470], [360, 0]]] }],
    H: [{ adv: 600, strokes: [[[20, 0], [20, 700]], [[540, 0], [540, 700]], [[20, 350], [540, 350]]] }],
    ß: [{ adv: 400, strokes: [[[20, 0], [20, 600], [300, 300], [20, 20]]] }],
  },
};

const layer = (over: object): object => ({ type: 'misc', tool: null, name: 'Layer 1', visible: true, transform: { x: 50, y: 60, scale: 1, rot: 0 }, params: null, cw: 0, ch: 0, color: null, mode: 'KCPenDraw', modelEuler: null, font: null, pen: null, groups: null, strokes: null, ...over });

export const v1Layout = {
  format: 'handschrift-studio', version: 1, matW: 300, matH: 300, paper: 'A4P', bg: '#ffffff', quality: 4, fname: 'Karte',
  layers: [
    layer({ type: 'text', name: 'Gruß', font: 'hw_meine_schrift', cw: 13.4, ch: 10, params: { inpText: 'aH', inpFont: 'hw_meine_schrift', inpSize: '10', inpLineH: '1.5', inpTrack: '0', inpWordSp: '1', inpAlign: 'left', inpArrange: 'lines', inpVarOn: false, inpPenW: '0.5' }, groups: [{ name: 'Text', color: null, polylines: [[[0, 0], [13.4, 10]]] }] }),
    layer({ tool: 'shapes', name: 'Kasten', color: '200 30 30 255', transform: { x: 100, y: 100, scale: 2, rot: Math.PI / 2 }, cw: 80, ch: 40, params: { inpShape: 'rect', inpShapeW: '80', inpShapeH: '40', inpShapeRot: '0', inpShapeFill: false }, groups: [{ name: 'misc', color: null, polylines: [[[0, 0], [80, 0], [80, 40], [0, 40], [0, 0]]] }] }),
    layer({ tool: 'model', name: 'Modell', cw: 50, ch: 50, params: {}, modelEuler: { x: 1, y: 2, z: 3 }, groups: [{ name: 'misc', color: null, polylines: [[[0, 0], [50, 50]], [[1, NaN], [2, 2]]] }] }),
    layer({ type: 'image', name: 'Foto', mode: 'KCBasicCut', cw: 30, ch: 30, groups: [{ name: '1', color: '255 0 0 255', polylines: [[[0, 0], [30, 30]]] }, { name: '2', color: '0 0 255 255', polylines: [[[30, 0], [0, 30]]] }] }),
    layer({ type: 'pen', name: 'Pfad', transform: { x: 0, y: 0, scale: 1, rot: 0 }, cw: 100, ch: 100, pen: { kind: 'bezier', closed: false, anchors: [{ x: 50, y: 50, hIn: null, hOut: [10, 0] }, { x: 100, y: 100, hIn: [0, -10], hOut: null }] }, strokes: [[[50, 50], [100, 100]]] }),
  ],
};
