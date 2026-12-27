import { deflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EngineError } from '../../src/engine/errors.ts';
import { loadModel } from '../../src/engine/model3d/load.ts';
import { parseNumber } from '../../src/engine/model3d/bytes.ts';
import type { Mesh } from '../../src/engine/model3d/mesh.ts';
import { Unzipper } from '../../src/engine/model3d/unzip.ts';
import { crc32, makeZip } from '../../src/engine/output/zip.ts';
import { box, dog, toStl, wreck } from '../support/models.ts';
import { buildMesh } from '../../src/engine/model3d/mesh.ts';
import { runSync } from '../../src/engine/job.ts';

const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
const load = (b: Uint8Array | string, name = 'a.stl'): Promise<Mesh> => loadModel(typeof b === 'string' ? bytes(b) : b, name, { timeout: 10_000 });
const code = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (e) {
    return e instanceof EngineError ? e.code : `unerwartet: ${String(e)}`;
  }
  return 'ohne Fehler';
};
const size = (m: Mesh): number[] => m.max.map((v, k) => +(v - m.min[k]!).toFixed(3));

const textStl = (s: ReturnType<typeof box>): string => {
  let out = 'solid test\n';
  for (let t = 0; t < s.tri.length; t += 3) {
    out += 'facet normal 0 0 0\n outer loop\n';
    for (let k = 0; k < 3; k++) out += `  vertex ${[0, 1, 2].map((c) => s.pos[s.tri[t + k]! * 3 + c]!.toExponential(6)).join(' ')}\n`;
    out += ' endloop\nendfacet\n';
  }
  return `${out}endsolid`;
};

/** ZIP mit gepackten Einträgen und frei wählbaren Lügen in den Köpfen. */
function deflated(files: Record<string, Uint8Array>, claim?: number): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const packed = new Uint8Array(deflateRawSync(data));
    const n = bytes(name);
    const local = new Uint8Array(30 + n.length);
    const dir = new Uint8Array(46 + n.length);
    const [l, d] = [new DataView(local.buffer), new DataView(dir.buffer)];
    l.setUint32(0, 0x04034b50, true);
    d.setUint32(0, 0x02014b50, true);
    for (const [v, o] of [
      [l, 4],
      [d, 6],
    ] as const) {
      v.setUint16(o + 4, 8, true);
      v.setUint32(o + 10, crc32(data), true);
      v.setUint32(o + 14, packed.length, true);
      v.setUint32(o + 18, claim ?? data.length, true);
      v.setUint16(o + 22, n.length, true);
    }
    d.setUint32(42, at, true);
    local.set(n, 30);
    dir.set(n, 46);
    parts.push(local, packed);
    central.push(dir);
    at += local.length + packed.length;
  }
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, central.length, true);
  e.setUint16(10, central.length, true);
  e.setUint32(12, central.reduce((s, c) => s + c.length, 0), true);
  e.setUint32(16, at, true);
  return new Uint8Array(Buffer.concat([...parts, ...central, end]));
}

const cubeXml = (() => {
  const c = box(10, 20, 30);
  const v = Array.from({ length: 8 }, (_, i) => `<vertex x="${c.pos[i * 3]}" y="${c.pos[i * 3 + 1]}" z="${c.pos[i * 3 + 2]}"/>`).join('');
  const t = Array.from({ length: 12 }, (_, i) => `<triangle v1="${c.tri[i * 3]}" v2="${c.tri[i * 3 + 1]}" v3="${c.tri[i * 3 + 2]}"/>`).join('');
  return `<mesh><vertices>${v}</vertices><triangles>${t}</triangles></mesh>`;
})();
const modelXml = (resources: string, build: string, head = ''): Uint8Array =>
  bytes(`<?xml version="1.0"?>${head}<model unit="millimeter" xmlns:p="x"><resources>${resources}</resources><build>${build}</build></model>`);
const threemf = (resources: string, build: string, more: Record<string, Uint8Array> = {}, head = ''): Uint8Array =>
  deflated({ '3D/3dmodel.model': modelXml(resources, build, head), ...more });

describe('Zahlen aus Bytes', () => {
  it('liest wie Number()', () => {
    for (const s of ['0', '-1.5', '+3.25e2', '1e-7', '12345678901234567890', '0.000123456789', '.5', '5.', '1E+3']) {
      const b = bytes(s);
      expect(parseNumber(b, 0, b.length)).toBeCloseTo(Number(s), 10);
    }
    for (const s of ['', 'nan', 'inf', '1.2.3', '0x10', '1e', '--1']) {
      const b = bytes(s);
      expect(parseNumber(b, 0, b.length)).toBeNaN();
    }
  });
});

describe('STL', () => {
  it('binär und Text ergeben dasselbe Netz', async () => {
    const s = box(10, 20, 30, 5, -3, 100);
    for (const m of [await load(toStl(s)), await load(textStl(s))]) {
      expect(size(m)).toEqual([10, 20, 30]);
      expect(m.tri.length / 3).toBe(12);
      expect(m.pos.length / 3).toBe(8);
      expect(m.report).toEqual({ read: 12, dropped: 0, openEdges: 0, nonManifoldEdges: 0 });
    }
  });
  it('erkennt binäre Dateien, die mit „solid“ beginnen', async () => {
    const b = toStl(box(1, 1, 1));
    b.set(bytes('solid cube'));
    expect((await load(b)).tri.length).toBe(36);
  });
  it('lehnt gelogene Dreieckszahlen, NaN, Unendlich und riesige Koordinaten ab', async () => {
    const lie = toStl(box(1, 1, 1));
    new DataView(lie.buffer).setUint32(80, 0xfffffff0, true);
    expect(await code(load(lie))).toBe('stl-length');
    for (const v of [NaN, Infinity, 1e30]) {
      const b = toStl(box(1, 1, 1));
      new DataView(b.buffer).setFloat32(96, v, true);
      expect(await code(load(b))).toBe('model-numbers');
    }
    expect(await code(load('solid x\nvertex 1 nan 3\nendsolid'))).toBe('model-numbers');
    expect(await code(load(''))).toBe('model-empty');
    expect(await code(load('solid leer\nendsolid leer'))).toBe('model-empty');
    expect(await code(load(new Uint8Array(500)))).toBe('model-empty');
  });
  it('übersteht ein kaputtes Netz', () => {
    const m = runSync(buildMesh(wreck(dog(3))));
    expect(m.report.dropped).toBeGreaterThan(0);
    expect(m.report.openEdges).toBeGreaterThan(0);
  });
});

describe('OBJ', () => {
  const cube = 'v 0 0 0\nv 10 0 0\nv 10 20 0\nv 0 20 0\nv 0 0 30\nv 10 0 30\nv 10 20 30\nv 0 20 30\n';
  it('liest Vierecke, negative Verweise, v/vt/vn und umbrochene Zeilen', async () => {
    const m = await load(`mtllib ../../etc/passwd\n${cube}f 1/1/1 4//2 3/1 2\nf 5 6 \\\n 7 8\nf -8 -7 -3 -4\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8`, 'a.obj');
    expect(size(m)).toEqual([10, 20, 30]);
    expect(m.report).toEqual({ read: 12, dropped: 0, openEdges: 0, nonManifoldEdges: 0 });
  });
  it('lehnt Verweise ins Leere und kaputte Zahlen ab', async () => {
    expect(await code(load(`${cube}f 1 2 99`, 'a.obj'))).toBe('obj-index');
    expect(await code(load(`${cube}f 1 2 0`, 'a.obj'))).toBe('obj-index');
    expect(await code(load(`${cube}f 1 2 1.5`, 'a.obj'))).toBe('obj-index');
    expect(await code(load(`v 1 2\nf 1 1 1`, 'a.obj'))).toBe('model-numbers');
    expect(await code(load(cube, 'a.obj'))).toBe('model-empty');
  });
  it('hängt nicht an einem riesigen Punkt, den keine Fläche benutzt', async () => {
    expect(await code(load(`${cube}v 1e300 0 0\nf 1 2 3`, 'a.obj'))).toBe('model-numbers');
  });
});

describe('3MF', () => {
  it('liest eine echte CAD-Datei', async () => {
    const m = await load(new Uint8Array(readFileSync(resolve(import.meta.dirname, '../fixtures/winkel.3mf'))));
    expect(size(m)).toEqual([80, 50, 52]);
    expect(m.report.openEdges).toBe(0);
  });
  it('setzt Bambu-Projekte aus verwiesenen Dateien zusammen und lässt Hilfskörper weg', async () => {
    const part = modelXml(`<object id="1" type="model">${cubeXml}</object><object id="2" type="model">${cubeXml}</object>`, '');
    const b = threemf(
      `<object id="5" type="model"><components><component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 100 0 0"/><component p:path="/3D/Objects/object_1.model" objectid="2" transform="1 0 0 0 1 0 0 0 1 500 0 0"/></components></object>`,
      `<item objectid="5" transform="0 1 0 -1 0 0 0 0 1 0 0 7"/>`,
      { '3D/Objects/object_1.model': part, 'Metadata/model_settings.config': bytes('<config><object id="5"><part id="2" subtype="negative_part"></part></object></config>') },
    );
    const m = await load(b);
    expect(size(m)).toEqual([20, 10, 30]);
    expect(m.min[1]).toBeCloseTo(100, 3);
    expect(m.min[2]).toBeCloseTo(7, 3);
  });
  it('rechnet Einheiten um', async () => {
    const xml = new TextDecoder().decode(modelXml(`<object id="1">${cubeXml}</object>`, '<item objectid="1"/>')).replace('millimeter', 'inch');
    expect(size(await load(makeZip([{ name: '3D/3dmodel.model', data: bytes(xml) }])))).toEqual([254, 508, 762]);
  });
  it('bricht Zip-Bomben beim Entpacken ab, egal was der Kopf behauptet', async () => {
    const bomb = deflated({ 'a.model': new Uint8Array(30_000_000) }, 10);
    expect(bomb.length).toBeLessThan(100_000);
    expect(await code(new Unzipper(bomb, 1_000_000).read('a.model'))).toBe('zip-too-large');
  });
  it('lehnt beschädigte Archive und falsche Lagen ab', async () => {
    const good = threemf(`<object id="1">${cubeXml}</object>`, '<item objectid="1"/>');
    expect(await code(load(good.slice(0, good.length - 30)))).toBe('zip-broken');
    const moved = good.slice();
    new DataView(moved.buffer).setUint32(moved.length - 6, 0xfffffff0, true);
    expect(await code(load(moved))).toBe('zip-broken');
    const cut = good.slice();
    cut.fill(0xff, 60, 200);
    expect(['zip-broken', 'xml-broken']).toContain(await code(load(cut)));
  });
  it('lehnt DTD und Entitäten, Kreise, tiefe Schachtelung und falsche Verweise ab', async () => {
    const one = `<object id="1">${cubeXml}</object>`;
    expect(await code(load(threemf(one, '<item objectid="1"/>', {}, '<!DOCTYPE lolz [<!ENTITY a "aaaa">]>')))).toBe('xml-broken');
    expect(await code(load(threemf('<object id="1"><components><component objectid="1"/></components></object>', '<item objectid="1"/>')))).toBe('3mf-broken');
    expect(await code(load(threemf(one, '<item objectid="9"/>')))).toBe('3mf-broken');
    expect(await code(load(threemf(one.replace('v1="0"', 'v1="88"'), '<item objectid="1"/>')))).toBe('3mf-broken');
    expect(await code(load(threemf(one.replace('v1="0"', 'v1="-1"'), '<item objectid="1"/>')))).toBe('3mf-broken');
    expect(await code(load(threemf(one, '<item objectid="1" transform="1 0 0 0 1 0 0 0 1 NaN 0 0"/>')))).toBe('model-numbers');
    expect(await code(load(threemf('<a>'.repeat(200), '')))).toBe('xml-broken');
    // Exponentielles Wachstum über Bauteile: 10 Ebenen zu je 10 Kopien.
    const levels = Array.from({ length: 10 }, (_, i) => `<object id="${i + 2}"><components>${`<component objectid="${i + 1}"/>`.repeat(10)}</components></object>`).join('');
    expect(await code(load(threemf(one + levels, '<item objectid="11"/>')))).toBe('3mf-broken');
    expect(await code(load(threemf('<object id="1"><mesh></mesh></object>'.repeat(20_000), '')))).toBe('3mf-broken');
  });
  it('fasst `__proto__` als gewöhnliche Kennung auf', async () => {
    expect(size(await load(threemf(`<object id="__proto__">${cubeXml}</object>`, '<item objectid="__proto__"/>')))).toEqual([10, 20, 30]);
  });
});

describe('Abbruch und Zeitgrenze', () => {
  it('hört zwischen zwei Schritten auf', async () => {
    const big = toStl(dog(1.1));
    const signal = { aborted: false };
    setTimeout(() => (signal.aborted = true), 5);
    expect(await code(loadModel(big, 'a.stl', { signal, slice: 1 }))).toBe('aborted');
    expect(await code(loadModel(big, 'a.stl', { timeout: 1 }))).toBe('timeout');
  });
});
