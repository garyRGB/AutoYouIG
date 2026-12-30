/* System cabinets, round 2: kick board switch (off = stacked cabinets), the dresser bay (all drawers, one per ≈ 30 cm),
   doors that open in 3D to show the shelves (hinge on the outer side, 2D / DXF stay closed), and the upper / lower
   cabinet snap: edges and corners within 10 cm line up, more than half on top = stacked (elev = top of the lower one,
   kick board off), Shift = no snap, the cabinet size never changes. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { read, markerBlock } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
// eslint-disable-next-line no-new-func
const E = new Function(markerBlock(appJs, 'PARTS-ENGINE') + markerBlock(appJs, 'CAB-PARAM')
  + '\nreturn { CAB_SPEC, CAB_TYPES, cleanCab, cabLayout, cabBoards, cabParts, cabSync, cabNew, cabOverlap, cabFollow, cabKick, validateParts, boardLid };')();
const cab = (w, d, h, c) => ({ w, d, h, color: '#b08968', cab: c || E.cabNew() });

// cabSnap lives outside the shared block (it reads the floor and ui.snap): cut it out of app.js and run it with stubs
const snapSrc = appJs.slice(appJs.indexOf('const CAB_SNAP ='), appJs.indexOf('/* ---------- Merdiven hizalama'));
const ui = { snap: true };
let floor = { furn: [] };
// eslint-disable-next-line no-new-func
const cabSnap = new Function('ui', 'F', 'cabOverlap', 'cabKick', 'boardLid',
  'const clamp = (v, a, b) => Math.max(a, Math.min(b, v));\n'
  + "const FURN_ELEV_MAX = 500, furnElev = o => (o && +o.elev ? Math.max(-FURN_ELEV_MAX, Math.min(FURN_ELEV_MAX, +o.elev)) : 0);\n"
  + "const NO_TILT_K = new Set(['stairs', 'ramp', 'roof']), furnTilted = o => !!(o && !NO_TILT_K.has(o.k) && (+o.rx || +o.ry));\n"
  + snapSrc + '\nreturn cabSnap;')(ui, () => floor, E.cabOverlap, E.cabKick, E.boardLid);
const item = (id, x, y, w, d, h, extra) => Object.assign({ id, k: 'sysWard', x, y, w, d, h, rot: 0, cab: E.cabNew() }, extra || {});
const copy = o => JSON.parse(JSON.stringify(o));

test('kick board off: the carcass and the doors go down to the floor, no kick board; on again = same boards as before', () => {
  const o = cab(90, 60, 240), before = JSON.stringify(E.cabBoards(o));
  o.cab.kick = 0;
  const Y = E.cabLayout(o), B = E.cabBoards(o);
  assert.strictEqual(Y.cH, 2400, 'carcass = full height');
  assert.ok(!B.some(b => b.kind === 'kick'), 'no kick board');
  const bottom = B.find(b => b.kind === 'bottom');
  assert.strictEqual(bottom.z0, 0, 'bottom board on the floor');
  const doors = Y.bays.flatMap(q => q.fronts);
  assert.ok(doors.every(f => f.z0 <= E.CAB_SPEC.gap && f.z1 >= 2400 - E.CAB_SPEC.gap), 'doors run the full height');
  delete o.cab.kick;
  assert.strictEqual(JSON.stringify(E.cabBoards(o)), before, 'switching it back gives the same boards');
  assert.strictEqual(E.cleanCab({ cab: { kick: 0 } }).cab.kick, 0, 'cleanCab keeps kick 0');
  assert.strictEqual(E.cleanCab({ cab: { kick: 1 } }).cab.kick, undefined, 'kick on is the default, not stored');
});

test('dresser bay: all drawers, about one per 30 cm, fronts fill the bay from the kick board to the top', () => {
  assert.ok(E.CAB_TYPES.includes('dresser'));
  for (const [h, nd] of [[240, 8], [200, 6], [90, 3]]) {
    const o = cab(90, 50, h, { v: 1, bays: [{ t: 'dresser' }] }), q = E.cabLayout(o).bays[0];
    assert.strictEqual(q.nd, nd, h + ' cm → ' + nd + ' drawers');
    assert.strictEqual(q.door, 0, 'no doors'); assert.strictEqual(q.ns, 0, 'no shelves');
    const fr = q.fronts.filter(f => f.kind === 'drawer');
    assert.strictEqual(fr.length, nd);
    const zs = fr.map(f => [f.z0, f.z1]).sort((a, b) => a[0] - b[0]);
    assert.ok(Math.abs(zs[0][0] - E.CAB_SPEC.kick) < 1e-6, 'first front starts at the kick board');
    assert.ok(Math.abs(zs[zs.length - 1][1] - h * 10) < 1e-6, 'last front ends at the top');
  }
  const locked = E.cabLayout(cab(90, 50, 240, { v: 1, bays: [{ t: 'dresser', nd: 5 }] })).bays[0];
  assert.strictEqual(locked.nd, 5, 'a typed drawer count stays');
  assert.strictEqual(E.cleanCab({ cab: { bays: [{ t: 'dresser', nd: 99 }] } }).cab.bays[0].nd, 12, 'at most 12 drawers');
});

test('open doors: each door turns on its outer hinge, the closed boards (2D / DXF) do not change', () => {
  const o = cab(90, 60, 240); E.cabSync(o);
  const closed = JSON.stringify(o.parts);
  const Y = E.cabLayout(o), d = Y.bays[0].fronts.filter(f => f.kind === 'door');
  assert.deepStrictEqual(d.map(f => f.hinge), ['L', 'R'], 'two doors: left one hinged left, right one hinged right');
  const open = E.cabParts(o, true), shut = E.cabParts(o);
  const v = E.validateParts(Object.assign({}, o, { parts: open.parts }));
  assert.ok(v.errors.every(m => /door .*sticks out/.test(m)), 'open parts are valid apart from the open doors reaching past the front (3D only)');
  assert.notStrictEqual(JSON.stringify(open.parts), JSON.stringify(shut.parts), 'open parts differ');
  assert.strictEqual(JSON.stringify(o.parts), closed, 'stored parts stay closed');
  const B = E.cabBoards(o, true).filter(b => b.kind === 'door');
  assert.strictEqual(B.length, 2);
  for (const b of B) {
    assert.ok(Math.abs((b.x1 - b.x0) - E.CAB_SPEC.t) < 1e-6, 'an open door is seen edge-on (board thickness wide)');
    assert.ok(b.y1 - b.y0 > 400, 'and sticks out to the front');
  }
  assert.strictEqual(E.cleanCab({ cab: { doorsOpen: true } }).cab.doorsOpen, true);
});

test('cabOverlap / cabFollow: a stacked cabinet sits on the top of the lower one and lets go when moved away', () => {
  const low = item('a', 0, 0, 90, 60, 90), up = item('b', 0, 0, 90, 60, 90, { elev: 90 });
  assert.strictEqual(E.cabOverlap(up, low), 1);
  assert.strictEqual(E.cabOverlap(item('c', 0, 0, 90, 60, 90, { rot: 45 }), low), null, 'not parallel');
  up.cab.on = 'a'; up.cab.was = { elev: 0, kick: 1 };
  low.h = 100; E.cabFollow([low, up]);
  assert.strictEqual(up.elev, 100, 'follows the new top');
  low.x = 200; E.cabFollow([low, up]);
  assert.strictEqual(up.cab.on, undefined, 'link dropped'); assert.strictEqual(up.elev, 100, 'stays where it is');
  const c = E.cleanCab({ cab: { on: 'a', was: { elev: 999, kick: 0 } } }).cab;
  assert.strictEqual(c.on, 'a'); assert.deepStrictEqual(c.was, { elev: 500, kick: 0 });
});

test('cabSnap: edges within 10 cm line up, the size never changes, Shift = free', () => {
  const a = item('a', 0, 0, 90, 60, 240);
  const b = item('b', 96, 3, 90, 60, 240); floor = { furn: [a, b] };
  cabSnap(b, copy(b), false);
  assert.deepStrictEqual([b.x, b.y, b.w, b.d, b.h], [90, 0, 90, 60, 240], 'side by side, fronts lined up, same size');
  const c = item('c', 96, 3, 90, 60, 240); floor = { furn: [a, c] };
  cabSnap(c, copy(c), true);
  assert.deepStrictEqual([c.x, c.y], [96, 3], 'Shift: no snap');
  const far = item('d', 115, 0, 90, 60, 240); floor = { furn: [a, far] };
  cabSnap(far, copy(far), false);
  assert.strictEqual(far.x, 115, 'more than 10 cm away: no snap');
  ui.snap = false; const e = item('e', 96, 3, 90, 60, 240); floor = { furn: [a, e] };
  cabSnap(e, copy(e), false); assert.strictEqual(e.x, 96, 'snap switched off'); ui.snap = true;
});

test('cabSnap: a wall cabinet beside a tall one keeps its height; a cabinet beside a floor one lines up its bottom', () => {
  const a = item('a', 0, 0, 90, 60, 240), w = item('w', 88, 0, 80, 35, 70, { elev: 145 }); floor = { furn: [a, w] };
  cabSnap(w, copy(w), false);
  assert.strictEqual(w.elev, 145, 'bottoms 145 cm apart: no change');
  const s = item('s', 88, 0, 80, 60, 90, { elev: 4 }); floor = { furn: [a, s] };
  cabSnap(s, copy(s), false);
  assert.strictEqual(s.elev, undefined, 'bottoms 4 cm apart: lined up on the floor');
});

test('cabSnap: more than half on top = stacked, kick board off; dragged off again = back as it was', () => {
  const low = item('a', 0, 0, 90, 60, 90), up = item('b', 4, -3, 90, 60, 150); floor = { furn: [low, up] };
  const g = copy(up);
  cabSnap(up, g, false);
  assert.deepStrictEqual([up.x, up.y, up.w, up.d, up.h], [0, 0, 90, 60, 140], 'corners lined up, same carcass: only the feet and kick board come off');
  assert.strictEqual(up.elev, 90, 'sits on the top of the lower one');
  assert.strictEqual(up.cab.kick, 0, 'kick board switched off');
  assert.strictEqual(up.cab.on, 'a');
  const g2 = copy(up); up.x = 300; up.y = 0;
  cabSnap(up, g2, false);
  assert.strictEqual(up.elev, undefined, 'back on the floor');
  assert.strictEqual(up.cab.kick, undefined, 'kick board back on'); assert.strictEqual(up.h, 150, 'on its feet again');
  const old = item('c', 4, -3, 90, 60, 150, { cab: { v: 1, bays: [] } }); floor = { furn: [low, old] };
  cabSnap(old, copy(old), false); assert.deepStrictEqual([old.h, old.cab.kick], [150, 0], 'a saved (v 1) cabinet keeps its outside height, as before');
  assert.strictEqual(up.cab.on, undefined);
});

test('app wiring: snap hooks, kick switch in More settings, open-doors button and 3D click, manual height unlinks', () => {
  assert.match(appJs, /if \(o\.cab\) cabSnap\(o, g, e\.shiftKey \|\| !!c\);/, '2D drag');
  assert.match(appJs, /if \(o\.cab\) cabSnap\(o, g0, e\.shiftKey\);/, '3D drag');
  assert.match(appJs, /if \(f\.cab\) cabSnap\(f, null,/, 'placing from the catalogue');
  assert.match(appJs, /cabFollow\(fl\.furn\);/, 'commit keeps stacks on top');
  assert.match(appJs, /kick: 'pos'/, 'kick switch in More settings');
  assert.match(appJs, /data-k="cab" data-p="kick"/);
  assert.match(appJs, /data-act="cabopen"/);
  assert.match(appJs, /a === 'cabopen'/);
  assert.match(appJs, /o\.cab && o\.cab\.doorsOpen \? cabParts\(o, ?true\)\.parts : o\.parts/, '3D draws open doors');
});
