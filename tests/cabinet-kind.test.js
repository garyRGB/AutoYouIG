/* The short type menu of the cabinet panel (Gary, 2026-12-30): hanging rod or shelves. Drawers and doors have their own fields,
   the dresser and the sections come from their catalogue cards. The stored types do not change. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { read, markerBlock } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const line = re => { const m = appJs.match(re); assert.ok(m, 'missing ' + re); return m[0]; };
// eslint-disable-next-line no-new-func
const E = new Function(markerBlock(appJs, 'PARTS-ENGINE') + markerBlock(appJs, 'CAB-PARAM') + markerBlock(appJs, 'CAB-KIND') + '\n' + line(/^const CAT_CAB = .*$/m) + '\n' + line(/^const cabDefault = .*$/m)
  + '\nreturn { CAB_TYPES, CAB_KINDS, CAT_CAB, cleanCab, cabLayout, cabBoards, cabSync, cabBay, cabDefault, validateParts, cabKind, cabSetKind, cabSetDrawers, cabSetDoors };')();
const mk = (w, h, bays, d = 60, v = 2) => E.cleanCab({ w, d, h, color: '#b08968', cab: { v, bays: JSON.parse(JSON.stringify(bays)) } });
const kinds = o => E.cabLayout(o).bays.map(q => q.t + q.door + (q.dr ? ':' + q.dr : '')).join(' ');
const boards = o => JSON.stringify([E.cabBoards(o), E.cabBoards(o, true)]);

test('every stored type shows as one of the two kinds, or as the name of its card', () => {
  assert.deepStrictEqual(E.CAB_TYPES.map(E.cabKind), ['hang', 'shelf', 'shelf', 'shelf', 'dresser', 'seg']);
  assert.deepStrictEqual(E.CAB_KINDS, ['hang', 'shelf']); assert.match(appJs, /CAB_KINDS\.map\(t => `<option value="\$\{t\}" \$\{t === kind/);
  for (const t of ['dresser', 'seg']) { const o = mk(90, 100, [{ t }]), s = JSON.stringify(o.cab); E.cabSetKind(o, 0, 'hang'); E.cabSetDrawers(o, 0, 'in'); assert.strictEqual(JSON.stringify(o.cab), s, t + ' stays'); }
});

test('the two fields reach every type that left the menu, board for board', () => {
  for (const [w, d, h] of [[90, 40, 100], [45, 35, 210], [90, 60, 250]]) {
    const low = () => mk(w, h, [{ t: 'shelf' }], d);
    let o = low(); E.cabSetDrawers(o, 0, 'out'); assert.strictEqual(boards(o), boards(mk(w, h, [{ t: 'drawer' }], d)), 'shelves + outer drawers = drawers + doors');
    o = low(); E.cabSetDrawers(o, 0, 'in'); assert.strictEqual(boards(o), boards(mk(w, h, [{ t: 'drawer', dr: 'in' }], d)));
    E.cabSetDrawers(o, 0, ''); assert.strictEqual(boards(o), boards(low()), 'and back');
    o = low(); E.cabSetDoors(o, 0, 0, true); assert.deepStrictEqual(o.cab.bays, [{ t: 'open' }], '0 doors = open shelves');
    assert.strictEqual(boards(o), boards(mk(w, h, [{ t: 'shelf', door: 0 }], d)));
    E.cabSetDoors(o, 0, null); assert.strictEqual(boards(o), boards(low()), 'automatic doors again');
  }
  const o = mk(180, 210, [{ t: 'shelf' }], 35); E.cabSetDoors(o, 0, 0, true); o.w = 90; assert.strictEqual(kinds(o), 'open0');
});

test('right side of a 135 wardrobe: rods, shelves, drawers; inner drawers get the 25 board on the hinge side', () => {
  const o = mk(135, 250, [{ t: 'hang' }]); assert.strictEqual(kinds(o), 'hang2 shelf1');
  const fill = () => E.cabBoards(o).filter(b => b.kind === 'filler').map(b => [b.bay, b.T, b.x0 > 500 ? 'right' : 'middle']);
  E.cabSetDrawers(o, 1, 'in'); assert.strictEqual(kinds(o), 'hang2 drawer1:in'); assert.deepStrictEqual(fill(), [[1, 25, 'right']]);
  o.cab.bays[1].hg = 'L'; assert.deepStrictEqual(fill(), [[1, 25, 'middle']]);
  E.cabSetDrawers(o, 1, 'out'); assert.strictEqual(kinds(o), 'hang2 drawer1:out'); assert.deepStrictEqual(fill(), []);
  E.cabSetKind(o, 1, 'hang'); assert.strictEqual(kinds(o), 'hang2 hang1:out', 'the drawers stay'); assert.strictEqual(o.cab.bays[1].hg, 'L', 'so does the hinge side');
  E.cabSetKind(o, 1, 'shelf'); assert.strictEqual(kinds(o), 'hang2 drawer1:out');
  E.cabSetDrawers(o, 1, ''); E.cabSetKind(o, 1, 'hang'); assert.strictEqual(kinds(o), 'hang2 hang1');
});

test('one bay changes, the others keep what they show', () => {
  let o = mk(135, 250, [{ t: 'shelf' }]); E.cabSetDrawers(o, 0, 'out'); assert.strictEqual(kinds(o), 'drawer2:out shelf1');
  o = mk(180, 100, [{ t: 'drawer', dtop: true }], 40); E.cabSetKind(o, 0, 'hang'); assert.strictEqual(kinds(o), 'hang2:out drawer2:out');
  o = mk(180, 210, [{ t: 'open' }], 35); E.cabSetDoors(o, 0, 2, true); assert.strictEqual(kinds(o), 'shelf2 open0');
  o = mk(200, 210, [{ t: 'open' }], 35); E.cabSetDoors(o, 0, 2, true); assert.strictEqual(kinds(o), 'shelf2 shelf1 shelf2', 'doors divide it into other bodies: doors everywhere');
  o = mk(135, 250, [{ t: 'shelf' }]); E.cabSetDoors(o, 0, 0, false); assert.strictEqual(o.cab.bays[0].t, 'shelf', 'while typing'); E.cabSetDoors(o, 0, 0, true); assert.strictEqual(kinds(o), 'open0 shelf1');
  o = mk(90, 210, [{ t: 'open' }], 35); E.cabSetDrawers(o, 0, 'out'); assert.strictEqual(kinds(o), 'drawer0:out'); E.cabSetDrawers(o, 0, 'in'); assert.strictEqual(kinds(o), 'drawer2:in', 'inner drawers need a door');
});

test('any order of changes gives a valid cabinet that survives saving, old rules included', () => {
  let seed = 7; const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
  for (let k = 0; k < 400; k++) {
    const v = k % 4 ? 2 : 1, o = mk(30 + rnd(27) * 10, [70, 100, 210, 250][rnd(4)], [{ t: E.CAB_TYPES[rnd(v === 2 ? 6 : 5)] }, { t: E.CAB_TYPES[rnd(4)] }].slice(0, 1 + rnd(2)), [35, 60][rnd(2)], v);
    for (let j = 0; j < 6; j++) {
      const i = rnd(E.cabLayout(o).n), show = () => E.cabLayout(o).bays.map(q => q.t), was = show(), a = rnd(3);
      if (a === 0) E.cabSetKind(o, i, ['hang', 'shelf'][rnd(2)]); else if (a === 1) E.cabSetDrawers(o, i, ['', 'out', 'in'][rnd(v === 2 ? 3 : 2)]); else E.cabSetDoors(o, i, [0, 1, 2, null][rnd(4)], true);
      const now = show(); if (now.length === was.length) now.forEach((x, m) => { if (m !== i) assert.strictEqual(x, was[m], 'bay ' + m + ' of ' + JSON.stringify(o.cab)); });
      E.cabSync(o); const r = E.validateParts(o); assert.ok(r.ok, r.errors.join('; ') + JSON.stringify(o.cab));
      const c = E.cleanCab(JSON.parse(JSON.stringify(o))); assert.strictEqual(boards(c), boards(o), 'saved = drawn ' + JSON.stringify(o.cab));
    }
  }
});
