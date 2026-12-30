/* Hardware of the system cabinets (CAB-HW, Gary, 2026-12-29): hinges by door height and by the board they sit on, angle
   limiters next to a wall, slides, hanging rods, shelf pins, connectors, cam fittings and feet per body; cabinet numbers;
   thick doors (special hinges) and the cabinets per room (CAB-SUM) for the totals in the project panel (2026-12-30). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { read, markerBlock } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const line = re => { const m = appJs.match(re); assert.ok(m, 'missing ' + re); return m[0]; };
// eslint-disable-next-line no-new-func
const E = new Function(['PARTS-ENGINE', 'CAB-PARAM', 'CAB-CUT', 'CAB-HW', 'CAB-SUM'].map(n => markerBlock(appJs, n)).join('') + '\n' + line(/^function polyArea.*$/m) + '\n' + line(/^function pointInPoly.*$/m) + '\n' + line(/^const CAT_CAB = .*$/m) + '\n' + line(/^const cabDefault = .*$/m)
  + '\nreturn { CAT_CAB, cabLayout, cabBoards, cabCut, cabDefault, cleanCab, cabHinges, cabHw, cabNearWall, cabSides, cabNo, cabNumbers, cabRoom, cabByRoom, CAB_HW_IDS, CAB_HW_SPECIAL };')();
const card = (id, w, d, h, extra) => Object.assign({ w, d, h, cab: E.cabDefault(id) }, extra || {});
const cab = (w, d, h, bays, extra) => ({ w, d, h, cab: Object.assign({ v: 2, bays }, extra || {}) });
// { item: n } of the whole cabinet; sizes as item@size
const list = (o, sides) => { const m = {}; for (const r of E.cabHw(o, sides).rows) { const k = r.id + (r.size ? '@' + r.size : ''); m[k] = (m[k] || 0) + r.n; } return m; };

test('hinges by door height', () => {
  assert.deepStrictEqual([600, 1000, 1001, 1500, 1501, 2400].map(E.cabHinges), [2, 2, 3, 3, 4, 4]);
  assert.deepStrictEqual(E.cabHw(card('sysWard', 90, 60, 250)).warn, []);
  assert.deepStrictEqual(E.cabHw(card('sysWard', 90, 60, 260)).warn, [{ body: 0, k: 'door', v: 2500 }], 'no rule above 2400');
});

test('drawer wardrobe 135 × 60 × 250 (3 doors): the example Gary saw', () => {
  assert.deepStrictEqual(list(card('sysWardD', 135, 60, 250)), { hinge6: 8, hinge3: 4, 'slide@500': 2, 'rod@859': 1, socket: 2, pin: 24, fix: 8, kd: 18, dowel: 18, foot: 6 });
});

test('a door on the middle board takes half-overlay hinges, on a side board full-overlay ones', () => {
  const o = cab(135, 60, 250, [{ t: 'shelf' }, { t: 'shelf' }]);
  assert.deepStrictEqual([list(o).hinge6, list(o).hinge3], [8, 4]);
  o.cab.bays[1].hg = 'L';
  assert.deepStrictEqual([list(o).hinge6, list(o).hinge3], [4, 8], 'the single door turned to the middle board');
  assert.strictEqual(list(card('sysWard', 270, 60, 250)).hinge3, 8, 'one in each of two bodies');
  assert.strictEqual(list(card('sysWard', 180, 60, 250)).hinge3, undefined, 'two bodies side by side have side boards of their own');
});

test('thick doors take thick-door hinges, one more from 2400 mm up', () => {
  const thick = (id, w, d, h) => { const o = card(id, w, d, h); o.cab.thick = 1; return o; };
  assert.strictEqual(list(card('sysWard', 90, 60, 250)).hinge6, 8);
  const a = list(thick('sysWard', 90, 60, 250));
  assert.deepStrictEqual([a.hingeT, a.hinge6, a.hinge3], [10, undefined, undefined], '2 doors of 2400: 5 each');
  const b = list(thick('sysWard', 135, 60, 250));
  assert.deepStrictEqual([b.hingeT, b.hingeT3, b.hinge6, b.hinge3], [10, 5, undefined, undefined], 'the door on the middle board is kept apart');
  assert.strictEqual(list(thick('sysWard', 90, 60, 249)).hingeT, 8, 'below 2400 as usual');
  assert.strictEqual(list(thick('sysWard', 90, 60, 250), { L: true }).limiter, 2, 'half of 5, 2 at most');
  assert.deepStrictEqual(E.cabHw(thick('sysWard', 90, 60, 260)).warn, [{ body: 0, k: 'door', v: 2500, n: 5 }]);
  for (const [id, w, d, h] of [['sysWard', 90, 60, 250], ['sysWard', 135, 60, 250], ['sysWardD', 135, 60, 250], ['sysLow', 90, 40, 100]]) {
    const a = thick(id, w, d, h), b = card(id, w, d, h); b.cab.thick = 2;
    assert.deepStrictEqual(list(b, { L: true, R: true }), list(a, { L: true, R: true }), `${id}: 18 + 5 mirror takes the same hardware as a 25 board`);
  }
  assert.deepStrictEqual(E.CAB_HW_SPECIAL, E.CAB_HW_IDS.filter(id => id.startsWith('hinge') && id !== 'hinge6'), 'every hinge but the 六分 one is special');
  for (const [v, want] of [[1, 1], [true, 1], [2, 2], [0, undefined], ['1', undefined], ['2', undefined], [3, undefined]]) assert.strictEqual(E.cleanCab({ cab: { v: 2, bays: [], thick: v } }).cab.thick, want, String(v));
});

test('angle limiters: half the hinges, 2 at most, only for a door hinged at a wall', () => {
  const w = card('sysWard', 90, 60, 250);
  assert.strictEqual(list(w).limiter, undefined);
  assert.deepStrictEqual([list(w, { L: true, R: false }).limiter, list(w, { L: true, R: true }).limiter], [2, 4]);
  assert.strictEqual(list(card('sysLow', 90, 40, 100), { L: true }).limiter, 1);
  const one = cab(45, 60, 150, [{ t: 'shelf', hg: 'L' }]);
  assert.strictEqual(E.cabLayout(one).bays[0].fronts[0].z1 - 100, 1400);
  assert.deepStrictEqual([list(one).hinge6, list(one, { L: true }).limiter, list(one, { R: true }).limiter], [3, 1, undefined], '3 hinges = 1; not on the handle side');
  assert.strictEqual(list(card('sysDresser', 90, 50, 100), { L: true, R: true }).limiter, undefined, 'drawers have none');
});

test('slides: one pair per drawer, 1 cm room, steps of 5 cm, the same length as the drawer box', () => {
  const len = o => Object.keys(list(o)).filter(k => k.startsWith('slide')).join();
  assert.deepStrictEqual([60, 50, 40].map(d => len(card('sysWardD', 90, d, 250))), ['slide@500', 'slide@400', 'slide@300']);
  assert.strictEqual(len(cab(90, 60, 250, [{ t: 'hang', dr: 'in' }])), 'slide@450', 'behind the doors');
  assert.deepStrictEqual(E.cabHw(card('sysDresser', 90, 25, 100)).warn, [{ body: 0, k: 'slide', v: 150 }]);
  for (const id of ['sysWardD', 'sysEntry', 'sysLowD', 'sysDresser', 'sysTV']) for (const d of [35, 45, 58, 60, 63]) for (const dr of ['out', 'in']) {
    const o = card(id, 90, d, 250); if (id === 'sysWardD') o.cab.bays[0].dr = dr; else if (dr === 'in') continue;
    const box = [...new Set(E.cabBoards(o, true).filter(b => b.kind === 'box' && b.x1 - b.x0 === 15).map(b => b.L))], S = E.cabHw(o).rows.filter(r => r.id === 'slide');
    assert.deepStrictEqual([...new Set(S.map(r => r.size))], box, `${id} ${d} ${dr}`);
    assert.strictEqual(S.reduce((s, r) => s + r.n, 0), E.cabBoards(o).filter(b => b.kind === 'drawer').length);
  }
});

test('hanging rod = cabinet width − 50 (side board 20, socket 5 on each side), two sockets each', () => {
  for (const w of [60, 70, 80, 90]) assert.strictEqual(list(card('sysWardD', w, 60, 250))[`rod@${w * 10 - 50}`], 1, w + ' cm');
  assert.deepStrictEqual([list(card('sysWard', 90, 60, 250))['rod@850'], list(card('sysWard', 90, 60, 250)).socket], [2, 4]);
});

test('shelves: 4 per shelf, 6 when deeper than 65 cm; the crosspiece of a drawer frame is none', () => {
  const o = d => cab(90, d, 210, [{ t: 'open', ns: 5 }]);
  assert.deepStrictEqual([60, 69, 70].map(d => list(o(d)).pin), [20, 20, 30], 'shelf depth = cabinet depth − 48');
  const fix = d => list(card('sysWard', 90, d, 250)).fix;
  assert.deepStrictEqual([fix(60), fix(70)], [8, 12], 'two fixed shelves');
  const w = card('sysWardD', 90, 60, 250);
  assert.strictEqual(list(w).fix, 8, 'outer drawers: no frame, hat shelf and the board above the drawers');
  w.cab.bays[0].dr = 'in';
  assert.strictEqual(list(w).fix, 4, 'inner drawers: only the hat shelf');
  assert.strictEqual(list(card('sysEntry', 45, 40, 250)).fix, 12, 'fixed boards between the sections');
});

test('KD and dowels: 2 per joint, 3 above 70 cm depth, back rails 1 at each end', () => {
  const n = o => { const x = list(o); assert.strictEqual(x.kd, x.dowel); return x.kd; };
  assert.strictEqual(n(card('sysOpen', 90, 35, 210)), 4 * 2 + 3 * 2);
  assert.strictEqual(n(card('sysOpen', 90, 35, 60)), 4 * 2, 'a 50 carcass has no back rail');
  assert.deepStrictEqual([70, 71].map(d => n(card('sysOpen', 90, d, 210))), [14, 18]);
  const w = card('sysWardD', 90, 60, 250);
  assert.strictEqual(n(w), 14, 'outer drawers have no frame');
  w.cab.bays[0].dr = 'in';
  assert.strictEqual(n(w), 14 + 2 * 2, 'two corners of the frame of inner drawers');
  assert.strictEqual(n(card('sysWard', 270, 60, 250)), 2 * (4 * 2 + 2 * 2 + 3 * 2), 'two bodies with a middle board');
});

test('feet: 4 per body, 2 more under a middle board, none without a kick board', () => {
  assert.deepStrictEqual([90, 135, 180, 270].map(w => list(card('sysWard', w, 60, 250)).foot), [4, 6, 8, 12]);
  assert.strictEqual(list(card('sysWall', 80, 35, 70)).foot, undefined);
});

test('every card, old and new rules: whole positive counts, bodies kept apart', () => {
  for (const id of Object.keys(E.CAT_CAB)) for (const w of [45, 90, 135, 200, 270]) for (const v of [1, 2]) {
    if (v === 1 && id === 'sysEntry') continue;
    const o = card(id, w, 60, 250); o.cab.v = v; E.cleanCab(o);
    const H = E.cabHw(o, { L: true, R: true }), Y = E.cabLayout(o);
    assert.ok(H.rows.every(r => Number.isInteger(r.n) && r.n > 0 && Number.isInteger(r.size)), `${id} ${w} v${v}`);
    assert.strictEqual(new Set(H.rows.map(r => r.body)).size, Y.nb);
    const C = E.cabCut(o), pcs = k => C.filter(r => r.kind === k).reduce((s, r) => s + r.n, 0), n = i => H.rows.filter(r => r.id === i).reduce((s, r) => s + r.n, 0);
    assert.strictEqual(n('pin'), 4 * pcs('shelf'), `${id} ${w} v${v}: shelves of the board list`);
    assert.strictEqual(n('fix'), 4 * (pcs('hat') + pcs('divider')), `${id} ${w} v${v}: fixed shelves of the board list`);
  }
});

test('against a wall: found within 5 cm beside the doors, in any direction; set by hand wins', () => {
  const o = { x: 100, y: 100, w: 90, d: 60, h: 250, rot: 0, cab: E.cabDefault('sysWard') }, wall = (x, y0, y1, wt) => ({ a: { x, y: y0 }, b: { x, y: y1 }, t: 20, wt });
  assert.deepStrictEqual(E.cabNearWall(o, [wall(45, 0, 300)]), { L: true, R: false }, 'touching');
  assert.deepStrictEqual(E.cabNearWall(o, [wall(40, 0, 300), wall(161, 0, 300)]), { L: true, R: false }, '5 cm yes, 6 cm no');
  assert.deepStrictEqual(E.cabNearWall(o, [wall(45, 0, 90)]), { L: false, R: false }, 'the wall ends behind the doors');
  assert.deepStrictEqual(E.cabNearWall(o, [wall(45, 0, 300, 'railing')]), { L: false, R: false });
  assert.deepStrictEqual(E.cabNearWall(Object.assign({}, o, { rot: 180 }), [wall(45, 0, 300)]), { L: false, R: true }, 'turned round');
  assert.deepStrictEqual(E.cabNearWall(Object.assign({}, o, { rot: 90 }), [{ a: { x: 0, y: 45 }, b: { x: 300, y: 45 }, t: 20 }]), { L: true, R: false });
  o.cab.wall = { L: 0, R: 1 };
  assert.deepStrictEqual(E.cabSides(o, [wall(45, 0, 300)]), { L: false, R: true });
  assert.deepStrictEqual(E.cleanCab({ cab: { v: 2, bays: [], wall: { L: 1, R: 'x' } } }).cab.wall, { L: 1 });
  assert.ok(!('wall' in E.cleanCab({ cab: { v: 2, bays: [], wall: { R: 5 } } }).cab));
});

test('cabinet numbers: one letter per body, across floors, Z then AA', () => {
  assert.deepStrictEqual([0, 25, 26, 27, 701, 702].map(E.cabNo), ['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  const m = E.cabNumbers([{ furn: [card('sysWard', 270, 60, 250, { id: 'a' }), { id: 'chair' }] }, { furn: [card('sysLow', 90, 40, 100, { id: 'b' })] }]);
  assert.deepStrictEqual([...m], [['a', ['A', 'B']], ['b', ['C']]]);
});

test('cabinets per room: centre, else in front of the doors; smallest room; outside last; hidden ones left out', () => {
  const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], at = (id, x, y, rot, extra) => card('sysWard', 90, 60, 250, Object.assign({ id, x, y, rot }, extra || {}));
  const hall = { id: 'hall', pts: box(0, 0, 400, 400) }, bed = { id: 'bed', pts: box(400, 0, 800, 400) }, niche = { id: 'niche', pts: box(600, 200, 800, 400).reverse() }, rooms = [hall, bed, niche];
  assert.strictEqual(E.cabRoom(at('a', 200, 30, 0), rooms), hall);
  assert.strictEqual(E.cabRoom(at('b', 700, 300, 0), rooms), niche, 'a room inside a room');
  assert.strictEqual(E.cabRoom(at('c', 200, -25, 0), rooms), hall, 'built into the wall, doors towards the room');
  assert.strictEqual(E.cabRoom(at('d', 200, -25, 180), rooms), null, 'its doors look away from the room');
  assert.strictEqual(E.cabRoom(at('e', -25, 200, 270), rooms), hall, 'turned: the front looks to +x');
  const out = E.cabByRoom([{ rooms, furn: [at('x', 0, 900, 0), at('p', 500, 30, 0), { id: 'chair', x: 200, y: 200 }, at('q', 200, 30, 0), at('r', 550, 30, 0), at('h', 200, 30, 0, { hidden: true })] }, { rooms: [], furn: [at('up', 10, 10, 0)] }, {}]);
  assert.deepStrictEqual(out.map(g => [g.fi, g.room && g.room.id, g.items.map(o => o.id).join()]), [[0, 'hall', 'q'], [0, 'bed', 'p,r'], [0, null, 'x'], [1, null, 'up']]);
});
