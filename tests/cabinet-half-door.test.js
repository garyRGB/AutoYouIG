/* System cabinets: one door set by hand in a bay wide enough for two covers half of the bay (Gary, 2026-12-24): as wide
   as each door of a pair, on the left or the right half, hinged on the outer side; the other half stays open.
   A bay whose automatic layout is one door (≤ 500 mm; v 2 cabinets ≤ 450) keeps its full-width door. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { read, markerBlock, mcpClient } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
// eslint-disable-next-line no-new-func
const E = new Function(markerBlock(appJs, 'PARTS-ENGINE') + markerBlock(appJs, 'CAB-PARAM')
  + '\nreturn { CAB_SPEC, cleanCab, cabLayout, cabBoards, cabSync, validateParts };')();
const cab = (w, bays, extra) => ({ w, d: 40, h: 90, color: '#b08968', cab: Object.assign({ v: 1, bays }, extra || {}) });
const doors = (o, i) => E.cabLayout(o).bays[i || 0].fronts.filter(f => f.kind === 'door').map(f => [f.x0, f.x1, f.hinge]);

test('90 cm bay, one door: the same leaf as with two doors, left or right, hinged on the outer side', () => {
  const pair = doors(cab(90, [{ t: 'shelf' }]));
  assert.deepStrictEqual(pair, [[-450, -1.5, 'L'], [1.5, 450, 'R']]);
  assert.deepStrictEqual(doors(cab(90, [{ t: 'shelf', door: 1 }])), [pair[0]], 'left half by default');
  assert.deepStrictEqual(doors(cab(90, [{ t: 'shelf', door: 1, ds: 'R' }])), [pair[1]], 'right half');
  const o = E.cabSync(cab(90, [{ t: 'shelf', door: 1, ds: 'R' }])), d = o.parts.filter(p => p.name.startsWith('door'));
  assert.deepStrictEqual(d.map(p => p.w), [44.85], 'one 448.5 mm board in the model');
  assert.ok(E.validateParts(o).ok);
  const two = E.cabBoards(cab(90, [{ t: 'shelf' }])), one = E.cabBoards(cab(90, [{ t: 'shelf', door: 1 }]));
  assert.strictEqual(JSON.stringify(one.filter(b => b.kind !== 'door')), JSON.stringify(two.filter(b => b.kind !== 'door')), 'carcass, shelves and kick board unchanged');
  assert.strictEqual(one.find(b => b.kind === 'door').B, 448.5, 'cut width');
});

test('open in 3D: the half door swings on the outer side of its half', () => {
  const at = ds => { const b = E.cabBoards(cab(90, [{ t: 'shelf', door: 1, ds }]), true).find(x => x.kind === 'door'); return [b.x0, b.x1, b.y1 - b.y0]; };
  assert.deepStrictEqual(at(undefined), [-450, -432, 448.5]);
  assert.deepStrictEqual(at('R'), [432, 450, 448.5]);
});

test('a bay of 500 mm or less keeps its full-width door; the side only matters once it is wide enough', () => {
  for (const c of [{ t: 'shelf' }, { t: 'shelf', door: 1 }, { t: 'shelf', door: 1, ds: 'R' }]) assert.deepStrictEqual(doors(cab(50, [c])), [[-250, 250, 'L']]);
  const o = cab(50, [{ t: 'shelf', door: 1, ds: 'R' }]); o.w = 60;
  assert.deepStrictEqual(doors(o), [[1.5, 300, 'R']], 'widened to 60 cm: half');
});

test('several bays: equal fronts across the run, only the one leaf is missing', () => {
  const all = E.cabLayout(cab(240, [{ t: 'shelf' }, { t: 'shelf' }, { t: 'shelf' }])).bays.map(q => q.fronts.map(f => [f.x0, f.x1]));
  const o = cab(240, [{ t: 'shelf' }, { t: 'shelf', door: 1, ds: 'R' }, { t: 'shelf' }]), got = E.cabLayout(o).bays.map(q => q.fronts.map(f => [f.x0, f.x1]));
  assert.deepStrictEqual(got, [all[0], [all[1][1]], all[2]]);
});

test('drawers with doors: the drawer fronts still cover the whole bay, the door half of it', () => {
  for (const dtop of [true, undefined]) {
    const o = Object.assign(cab(90, [{ t: 'drawer', door: 1, dtop }]), { h: 200 }), fr = E.cabLayout(o).bays[0].fronts;
    assert.ok(fr.filter(f => f.kind === 'drawer').every(f => f.x0 === -450 && f.x1 === 450));
    assert.deepStrictEqual(doors(o), [[-450, -1.5, 'L']]);
  }
});

test('cleanCab keeps ds only as "R" with one door', () => {
  const b = s => E.cleanCab({ cab: { bays: [s] } }).cab.bays[0];
  assert.deepStrictEqual(b({ t: 'shelf', door: 1, ds: 'R' }), { t: 'shelf', door: 1, ds: 'R' });
  for (const s of [{ t: 'shelf', door: 1, ds: 'L' }, { t: 'shelf', door: 1, ds: 1 }]) assert.deepStrictEqual(b(s), { t: 'shelf', door: 1 });
  assert.deepStrictEqual(b({ t: 'shelf', door: 2, ds: 'R' }), { t: 'shelf', door: 2 });
  assert.deepStrictEqual(b({ t: 'shelf', ds: 'R' }), { t: 'shelf' });
});

test('app wiring: Door side select only for a half door, apply, mirror swaps the side', () => {
  assert.match(appJs, /if \(q\.half\) h \+= [^\n]*data-p="ds"/);
  assert.match(appJs, /else if \(p === 'ds'\) \{ if \(v === 'R'\) b\.ds = 'R'; else delete b\.ds; \}/);
  assert.match(appJs, /if \(m\.cab\) for \(const q of cabLayout\(m\)\.bays\) if \(q\.half \|\| q\.hinge\)/);
});

test('MCP: door 1 + ds on a wide bay', async () => {
  const c = mcpClient();
  try {
    await c.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    await c.tool('new_project', { name: 'Half' });
    const r = await c.tool('add_furniture', { catalogId: 'sysLow', x: 100, y: 100, cab: { bays: [{ t: 'shelf', door: 1, ds: 'R' }] } });
    assert.ok(!r.err, r.text);
    const o = JSON.parse((await c.tool('get_project')).text).floors[0].furn[0], d = o.parts.filter(p => p.name.startsWith('door'));
    assert.deepStrictEqual(o.cab.bays, [{ t: 'shelf', door: 1, ds: 'R' }]);
    assert.strictEqual(d.length, 1); assert.ok(d[0].x > 0 && d[0].w < 45);
  } finally { c.stop(); }
});
