/* DXF round-trip test (lossless CAD link, PR 4): a real-world drawing goes CAD → web → CAD three times.
   Round 1 makes the edits a designer makes on the web (move a door, raise a wall, add furniture, move walls);
   rounds 2 and 3 change nothing and must give back the round-1 file byte for byte, with the same model.
   Fixture: a residential floor plan with its title block removed and every free text replaced by placeholders,
   so no project, client or company data is in this public repo. Layer and block names are kept as drawn. */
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
const SRC = read('tests/fixtures/cad-roundtrip.dxf');
const CAT = { beam: { id: 'beam', name: 'Beam', k: 'rect', w: 100, d: 30, h: 50 } };

function imp(text) { let n = 0; return api.dxfToProject(text, { uid: () => 'i' + (++n), catalog: CAT }).project; }
const r1 = v => Math.round(v * 10) / 10;
const key = w => [w.a.x, w.a.y, w.b.x, w.b.y].map(Math.round).join(',');
const findWall = (f, k) => f.walls.find(w => key(w) === k);
// move a wall sideways; walls that meet it at an end follow (as dragging a wall does in the editor)
function moveWall(f, w, dx, dy) {
  const A = { ...w.a }, B = { ...w.b }, near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1;
  for (const x of f.walls) for (const k of ['a', 'b']) if (near(x[k], A) || near(x[k], B)) x[k] = { x: r1(x[k].x + dx), y: r1(x[k].y + dy) };
}
// model summary in source-file coordinates (the import origin can shift when the drawing's extents change)
function summary(f) {
  const X = x => r1(x + f.cad.ox), Y = y => r1(y + f.cad.oy), P = p => X(p.x) + ',' + Y(p.y);
  return {
    walls: f.walls.map(w => [P(w.a), P(w.b), w.t, w.h].join(' ')).sort(),
    ops: f.ops.map(o => [o.type, r1(o.d), o.w].join(' ')).sort(),
    furn: f.furn.map(o => [o.type, P(o), o.w, o.d, o.h].join(' ')).sort(),
    rooms: f.rooms.length,
  };
}

test('1: the de-framed fixture imports fully, every entity linked to a part', () => {
  const f = imp(SRC).floors[0];
  assert.equal(f.walls.length, 33); assert.equal(f.ops.length, 15); assert.equal(f.rooms.length, 9);
  assert.equal(f.cad.v, 2); assert.equal(Object.keys(f.cad.base).length, 85); assert.deepEqual(f.cad.lost, []);
});

test('2: no change → the source file comes back byte for byte', () => {
  const P = imp(SRC), f = P.floors[0], r = api.dxfCadWriteBack(SRC, P, f, { geo });
  assert.equal(r.text, SRC); assert.equal(r.stats.patched + r.stats.redrawn + r.stats.added + r.stats.xdata, 0);
});

test('3: a wall that shares one outline edge with walls in line moves alone (the edge is split)', () => {
  const P = imp(SRC), f = P.floors[0], w = findWall(f, '1058,14,1209,14'); assert.ok(w);
  moveWall(f, w, 0, 15);
  const r = api.dxfCadWriteBack(SRC, P, f, { geo });
  assert.equal(r.stats.redrawn, 0); assert.ok(r.stats.patched > 0);
  const f2 = imp(r.text).floors[0];
  assert.equal(f2.walls.length, 33); assert.equal(f2.ops.length, 15);
  const s = summary(f2).walls.join('\n'), X = x => r1(x + f.cad.ox), Y = y => r1(y + f.cad.oy);
  assert.ok(s.includes(X(w.a.x) + ',' + Y(w.a.y)) && s.includes(X(w.b.x) + ',' + Y(w.b.y)), 'moved wall is where the web put it');
});

test('4: three rounds CAD → web → CAD: edits survive, rounds 2 and 3 change nothing', () => {
  // round 1: edits on the web
  const P = imp(SRC), f = P.floors[0];
  const op = f.ops.find(o => o.type === 'door' && o.w <= 100); op.d = r1(op.d - 10);
  const tall = findWall(f, '766,767,766,949'); tall.h = 300;
  moveWall(f, tall, 15, 0);
  moveWall(f, findWall(f, '1058,14,1209,14'), 0, 15);
  f.furn.push({ id: 'nf', type: 'sofa', name: 'Sofa', k: 'rect', w: 200, d: 90, h: 80, x: 900, y: 500, rot: 0, color: '#888888' });
  const R1 = api.dxfCadWriteBack(SRC, P, f, { geo });
  assert.ok(R1.stats.patched > 0); assert.equal(R1.stats.redrawn, R1.stats.added, 'only the new sofa is drawn; walls are patched in place');
  assert.equal(R1.stats.added, 1);
  const want = summary(f);

  // round 2 and 3: import what CAD got, change nothing, export again
  let text = R1.text; const seen = [];
  for (let round = 2; round <= 3; round++) {
    const Q = imp(text), g = Q.floors[0]; seen.push(summary(g));
    assert.deepEqual(g.cad.lost, [], 'round ' + round + ': every entity linked');
    const R = api.dxfCadWriteBack(text, Q, g, { geo });
    assert.equal(R.text, text, 'round ' + round + ': unchanged → same file');
    text = R.text;
  }
  assert.deepEqual(seen[1], seen[0], 'rounds 2 and 3 import the same model');
  const got = seen[0];
  assert.equal(got.walls.length, 33); assert.equal(got.ops.length, 15);
  assert.deepEqual(got.furn, want.furn, 'furniture comes back with its 3D data');
  // same as edited, within 0.1 cm (vertex rounding of re-intersected corners and door jambs)
  const close = (a, b) => { const A = a.split(/[ ,]/), B = b.split(/[ ,]/); return A.length === B.length && A.every((v, i) => v === B[i] || Math.abs(+v - +B[i]) <= 0.11); };
  for (const o of want.ops) assert.ok(got.ops.some(g => close(g, o)), 'door/window ' + o);
  for (const w of want.walls) assert.ok(got.walls.some(g => close(g, w)), 'wall ' + w);
  assert.ok(got.walls.some(w => / 300$/.test(w)), 'wall height from XDATA');
});
