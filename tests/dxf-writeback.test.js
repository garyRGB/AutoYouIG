/* DXF write-back tests (lossless CAD link, PR 3): an imported DXF goes back to CAD as the source file with only the
   changed entities rewritten. Unchanged entities keep their bytes and handles, wall polylines get only their vertices
   moved, doors move as a whole, 3D data rides in AUTOYOUIG XDATA and comes back on import. Synthetic fixture only:
   real project drawings never go into this public repo. App wiring: downloadDxf → downloadDxfCad. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { read, markerBlock, fnSrcOf } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const api = new Function(
  markerBlock(appJs, 'IFC-IMPORT') + '\n' + markerBlock(appJs, 'DXF-IMPORT') + '\n' + markerBlock(appJs, 'DXF-EXPORT') + '\n' +
  fnSrcOf(appJs, 'draftArc') +
  '\nreturn { dxfToProject, dxfCadWriteBack, draftArc };'
)();
const geo = { arc: api.draftArc, foot: () => null, steps: null };

const WALL = '原有隔間牆結構', DOOR = '門組窗戶', FURN2D = '新作傢俱';
function dxf(entities, { version = 'AC1027', layers = ['0', WALL, DOOR, FURN2D] } = {}) {
  const out = [];
  const g = (...kv) => { for (let i = 0; i < kv.length; i += 2) out.push(String(kv[i]), String(kv[i + 1])); };
  g(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, version, 9, '$INSUNITS', 70, 5, 9, '$HANDSEED', 5, 'FF', 0, 'ENDSEC');
  g(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, layers.length);
  for (const l of layers) g(0, 'LAYER', 2, l, 70, 0, 62, 7, 6, 'CONTINUOUS');
  g(0, 'ENDTAB', 0, 'ENDSEC');
  g(0, 'SECTION', 2, 'BLOCKS', 0, 'BLOCK', 8, '0', 2, 'DOOR80', 70, 0, 10, 0, 20, 0, 30, 0, 3, 'DOOR80',
    0, 'LINE', 8, '0', 10, -40, 20, -5, 11, -40, 21, 75, 0, 'ARC', 8, '0', 10, -40, 20, -5, 40, 80, 50, 0, 51, 90,
    0, 'LINE', 8, '0', 10, -40, 20, 5, 11, 40, 21, 5, 0, 'ENDBLK', 8, '0', 0, 'ENDSEC');
  g(0, 'SECTION', 2, 'ENTITIES'); for (const e of entities) g(...e); g(0, 'ENDSEC', 0, 'EOF');
  return out.join('\r\n') + '\r\n';
}
const lw = (h, pts) => [0, 'LWPOLYLINE', 5, h, 8, WALL, 90, pts.length, 70, 1, ...pts.flatMap(p => [10, p[0], 20, p[1]])];
// two rooms: outer outline + two inner outlines (one polyline carries several walls), a door block, a title text, a 2D cabinet line
const SRC = dxf([
  lw('A1', [[0, 0], [600, 0], [600, 400], [0, 400]]),
  lw('A2', [[10, 10], [295, 10], [295, 390], [10, 390]]),
  lw('A3', [[305, 10], [590, 10], [590, 390], [305, 390]]),
  [0, 'INSERT', 5, 'D1', 8, DOOR, 2, 'DOOR80', 10, 150, 20, 5, 41, 1, 42, 1, 50, 0],
  [0, 'TEXT', 5, 'B1', 8, '0', 10, 20, 20, -40, 40, 10, 1, 'TITLE'],
  [0, 'LINE', 5, 'B2', 8, FURN2D, 10, 320, 20, 20, 11, 400, 21, 20],
]);

function imp(text) { let n = 0; return api.dxfToProject(text, { uid: () => 'i' + (++n) }).project; }
function back(edit, src = SRC) { const P = imp(src), f = P.floors[0]; edit(f, P); const r = api.dxfCadWriteBack(src, P, f, { geo }); return { f, r, f2: imp(r.text).floors[0] }; }
const wk = w => [w.a.x, w.a.y, w.b.x, w.b.y, w.t].join(',');
const walls = f => f.walls.map(wk).sort();
// entity records by handle (group 5), as raw text
function byHandle(text) {
  const L = text.split(/\r?\n/), out = {}; let i = L.findIndex((v, k) => v === 'ENTITIES' && L[k - 1].trim() === '2');
  let cur = null;
  for (i++; i + 1 < L.length; i += 2) {
    const c = L[i].trim(), v = L[i + 1];
    if (c === '0') { if (v === 'ENDSEC') break; cur = { lines: [] }; }
    cur.lines.push(L[i], v); if (c === '5' && !cur.h) { cur.h = v; out[v] = cur; }
  }
  for (const k in out) out[k] = out[k].lines.join('\n');
  return out;
}

test('1: the fixture imports as 5 walls, 1 door, 2 rooms with a CAD link', () => {
  const f = imp(SRC).floors[0];
  assert.equal(f.walls.length, 5); assert.equal(f.ops.length, 1); assert.equal(f.rooms.length, 2);
  assert.ok(f.cad && f.cad.v === 2 && Object.keys(f.cad.base).length >= 6);
});

test('2: nothing changed → the source file comes back byte for byte', () => {
  const { r } = back(() => { });
  assert.equal(r.text, SRC);
  assert.equal(r.stats.kept, r.stats.entities);
});

test('3: wall height only → same geometry, AUTOYOUIG XDATA, height comes back on import', () => {
  const { r, f2 } = back(f => { f.walls.find(w => w.a.y === 5 && w.b.y === 5).h = 300; });
  assert.ok(r.stats.xdata > 0); assert.equal(r.stats.patched + r.stats.redrawn, 0);
  assert.match(r.text, /\n1001\r?\nAUTOYOUIG\r?\n/);
  assert.match(r.text, /\nAPPID\r?\n/);
  assert.equal(f2.walls.find(w => w.a.y === 5 && w.b.y === 5).h, 300);
  assert.equal(f2.walls.filter(w => w.h === 270).length, 4);
  const a = byHandle(SRC), b = byHandle(r.text);
  for (const h of ['D1', 'B1', 'B2']) assert.equal(b[h], a[h], h + ' untouched');
});

test('4: moving a wall moves only polyline vertices; handles and untouched entities stay', () => {
  const { r, f, f2 } = back(f => { const w = f.walls.find(w => w.a.x === 300); w.a = { x: 320, y: w.a.y }; w.b = { x: 320, y: w.b.y }; });
  assert.ok(r.stats.patched > 0); assert.equal(r.stats.redrawn, 0); assert.equal(r.stats.newEntities, 0);
  assert.deepEqual(walls(f2), walls(f));
  const a = byHandle(SRC), b = byHandle(r.text);
  assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort());
  for (const h of ['A1', 'D1', 'B1', 'B2']) assert.equal(b[h], a[h], h + ' untouched');
  assert.notEqual(b.A2, a.A2); assert.notEqual(b.A3, a.A3);
  // same number of vertices, only x of the inner faces moved by 20
  const xs = t => { const L = t.split('\n'), o = []; for (let i = 0; i + 1 < L.length; i += 2) if (L[i].trim() === '10') o.push(+L[i + 1]); return o; };
  assert.deepEqual(xs(b.A2), [10, 315, 315, 10]); assert.deepEqual(xs(b.A3), [325, 590, 590, 325]);
});

test('5: moving a door moves its block, nothing else', () => {
  const { r, f2 } = back(f => { f.ops[0].d += 100; });
  assert.equal(r.stats.patched, 1); assert.equal(r.stats.redrawn, 0);
  assert.equal(f2.ops.length, 1); assert.equal(f2.ops[0].d, 245);
  const a = byHandle(SRC), b = byHandle(r.text);
  for (const h of ['A1', 'A2', 'A3', 'B1', 'B2']) assert.equal(b[h], a[h], h + ' untouched');
});

test('6: furniture placed on the web → top-view outline on the furniture layer, with its 3D data in XDATA', () => {
  const { r, f2 } = back(f => { f.furn.push({ id: 'nf', type: 'sofa', name: 'Sofa', k: 'rect', w: 200, d: 90, h: 80, x: 450, y: 200, rot: 0, color: '#888888' }); });
  assert.equal(r.stats.added, 1); assert.equal(r.stats.kept, 6);
  assert.match(r.text, /\n *8\r?\n活動家具\r?\n/);
  assert.equal(f2.furn.length, 1);
  const o = f2.furn[0]; assert.deepEqual([o.x, o.y, o.w, o.d, o.h], [450, 200, 200, 90, 80]);
  assert.equal(f2.walls.length, 5);
});

test('7: a new wall goes on the new-wall layer and comes back as a wall; new handles are unique', () => {
  const { r, f2 } = back(f => { f.walls.push({ id: 'nw', a: { x: 300, y: 200 }, b: { x: 595, y: 200 }, t: 10, h: 270 }); });
  assert.equal(r.stats.added, 1); assert.equal(r.stats.kept, 6);
  assert.match(r.text, /\n *8\r?\n新作隔間牆\r?\n/);
  assert.equal(f2.walls.length, 6); assert.equal(f2.rooms.length, 3);
  const L = r.text.split(/\r?\n/), hs = []; let ent = false;
  for (let i = 0; i + 1 < L.length; i += 2) { if (L[i].trim() === '0') ent = L[i + 1] !== 'SECTION'; else if (ent && (L[i].trim() === '5' || L[i].trim() === '105')) hs.push(L[i + 1]); }
  assert.equal(new Set(hs).size, hs.length, 'handles unique');
  const seed = parseInt(r.text.match(/\$HANDSEED\r?\n *5\r?\n([0-9A-F]+)/)[1], 16);
  assert.ok(hs.every(h => parseInt(h, 16) < seed), 'HANDSEED above every handle');
});

test('8: deleting a wall redraws only the walls that shared its polylines, on their own layer', () => {
  const { r, f2 } = back(f => { f.walls = f.walls.filter(w => w.a.x !== 300); });
  assert.equal(r.stats.removed, 1); assert.ok(r.stats.dropped >= 2);
  const b = byHandle(r.text);
  assert.ok(!b.A2 && !b.A3); for (const h of ['D1', 'B1', 'B2']) assert.ok(b[h], h + ' kept');
  assert.ok(!/\n *8\r?\n新作隔間牆\r?\n/.test(r.text), 'existing walls stay on their layer');
  assert.equal(f2.walls.length, 4); assert.equal(f2.ops.length, 1); assert.equal(f2.rooms.length, 1);
});

test('9: write-back of a write-back is stable (3D data survives a second round)', () => {
  const one = back(f => { f.walls[0].h = 320; f.furn.push({ id: 'nf', type: 'sofa', name: 'Sofa', k: 'rect', w: 200, d: 90, h: 80, x: 450, y: 200, rot: 0 }); });
  const P = imp(one.r.text), f = P.floors[0];
  const two = api.dxfCadWriteBack(one.r.text, P, f, { geo });
  assert.equal(two.text, one.r.text);
});

test('10: an R2000 file stays ASCII: new text is written as \\U+ escapes', () => {
  const src = dxf([lw('A1', [[0, 0], [600, 0], [600, 400], [0, 400]]), lw('A2', [[10, 10], [590, 10], [590, 390], [10, 390]])], { version: 'AC1015' });
  const { r, f2 } = back(f => { f.walls.push({ id: 'nw', a: { x: 300, y: 10 }, b: { x: 300, y: 390 }, t: 10, h: 270 }); }, src);
  assert.ok(/^[\x00-\x7f]*$/.test(r.text.split('ENTITIES')[1]), 'entities are ASCII');
  assert.match(r.text, /\\U\+65B0/);
  assert.equal(f2.walls.length, 5);
});

test('11: app wiring: DXF export writes back into the source file of a CAD floor', () => {
  const dl = fnSrcOf(appJs, 'downloadDxf'), cad = fnSrcOf(appJs, 'downloadDxfCad');
  assert.match(dl, /CADSRC\.get\(fc\.cad\.src\)/);
  assert.match(dl, /downloadDxfCad\(fc, cadSrc\)/);
  assert.match(cad, /dxfCadWriteBack\(src, P, fc,/);
  assert.match(cad, /downloadDxf\(false, undefined, true\)/, 'toast offers a plain new DXF');
});
