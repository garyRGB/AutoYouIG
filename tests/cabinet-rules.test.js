/* System cabinets, v 2 rules (Gary, 2026-12-29) for newly placed cabinets: one hinged door 20–45 cm wide, drawers 30 cm
   with a height each, a 2 cm finger gap, wardrobes with outer or inner drawers, horizontal back rails.
   Cabinets saved earlier (v 1) keep every board they had. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { read, markerBlock, mcpClient } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const line = re => { const m = appJs.match(re); assert.ok(m, 'missing ' + re); return m[0]; };
// eslint-disable-next-line no-new-func
const E = new Function(markerBlock(appJs, 'PARTS-ENGINE') + markerBlock(appJs, 'CAB-PARAM') + '\n' + line(/^const CAT_CAB = .*$/m) + '\n' + line(/^const cabDefault = .*$/m)
  + '\nreturn { CAB_SPEC2, PARTS_MAX, cleanCab, cabLayout, cabBoards, cabParts, cabSync, cabNew, cabFill, cabDefault, validateParts };')();
const S = E.CAB_SPEC2, r1 = v => Math.round(v * 10) / 10;
const cab = (w, d, h, bays, extra) => Object.assign({ w, d, h, color: '#b08968', cab: { v: 2, bays } }, extra || {});
const card = (id, w, d, h, extra) => Object.assign({ w, d, h, color: '#b08968', cab: E.cabDefault(id) }, extra || {});
const fr = (q, kind) => q.fronts.filter(f => f.kind === kind).map(f => [r1(f.x1 - f.x0), r1(f.z1 - f.z0), r1(f.z0)]);

test('saved cabinets (v 1) keep every board: fingerprint of ten old cabinets taken before the new rules', () => {
  const OLD = [[90, 60, 240, { bays: [{ t: 'hang', nr: 2 }] }], [240, 60, 240, { bays: [] }], [80, 35, 70, { kick: 0, bays: [{ t: 'shelf' }] }, 145], [200, 35, 200, { bays: [{ t: 'open' }] }],
    [90, 40, 90, { bays: [{ t: 'shelf', door: 1, ds: 'R' }] }], [90, 40, 90, { bays: [{ t: 'drawer', dtop: true }] }], [180, 60, 240, { bays: [{ t: 'drawer' }, { t: 'drawer', nd: 4, dz: 900 }] }],
    [90, 40, 50, { bays: [{ t: 'dresser' }] }], [90, 50, 90, { bays: [{ t: 'dresser' }] }], [50, 60, 240, { bays: [{ t: 'hang' }] }]];
  const all = OLD.map(([w, d, h, c, elev]) => { const o = E.cabSync({ w, d, h, color: '#b08968', elev, cab: { v: 1, ...JSON.parse(JSON.stringify(c)) } }); return [o.cab, o.parts, E.cabBoards(o, true)]; });
  assert.strictEqual(crypto.createHash('sha256').update(JSON.stringify(all)).digest('hex').slice(0, 16), '66eb407f860771c4');
  assert.strictEqual(E.cleanCab({ cab: { bays: [] } }).cab.v, 1, 'no version = an old file');
  assert.strictEqual(E.cabNew().v, 2, 'new cabinets use the new rules');
});

test('doors: one leaf 20–45 cm; bays with doors ≤ 90 cm, open ones ≤ 100 cm', () => {
  for (const [w, n, doors, dw] of [[20, 1, 1, 200], [45, 1, 1, 450], [46, 1, 2, 228.5], [90, 1, 2, 448.5], [91, 2, 4, 225.3], [100, 2, 4, 247.8], [180, 2, 4, 447.8], [200, 3, 6, 330.8], [240, 3, 6, 397.5]]) {
    const Y = E.cabLayout(cab(w, 60, 240, [{ t: 'shelf' }])), d = Y.bays.flatMap(q => fr(q, 'door'));
    assert.deepStrictEqual([Y.n, d.length, d[0][0]], [n, doors, dw], w + ' cm');
    assert.ok(Y.bays.every(q => q.doorW >= S.doorMin && q.doorW <= S.doorMax), w + ' cm: every leaf 20–45 before the gaps');
  }
  const open = E.cabLayout(cab(200, 35, 200, [{ t: 'open' }]));
  assert.deepStrictEqual([open.n, open.bays.map(q => q.t)], [2, ['open', 'open']], 'open shelving stays open and splits at 100');
  assert.strictEqual(E.cabLayout(cab(100, 35, 200, [{ t: 'open' }])).n, 1);
  assert.deepStrictEqual(E.cabLayout(cab(180, 60, 240, [{ t: 'hang' }])).bays.map(q => q.t), ['hang', 'shelf'], 'wardrobes: shelves beside the rod, as before');
  const lo = E.cabLayout(card('sysLowD', 100, 40, 90));
  assert.ok(lo.n === 2 && lo.bays.every(q => q.top && q.nd === 1 && q.door === 2), 'a low cabinet with drawer: 1 drawer + 2 doors in every bay');
  assert.strictEqual(E.cabLayout(card('sysLowD', 45, 40, 90)).bays[0].door, 1);
  assert.strictEqual(E.cabLayout(cab(90, 40, 90, [{ t: 'shelf', door: 4 }])).bays[0].doorW, 225, 'a typed count stays');
});

test('outer drawers under the rod: 2 × 30 cm, 2 cm between them, doors above, one rod', () => {
  const o = card('sysWardO', 90, 60, 240), Y = E.cabLayout(o), q = Y.bays[0];
  assert.deepStrictEqual(fr(q, 'drawer'), [[900, 300, 420], [900, 300, 100]], 'top drawer first, 20 mm apart');
  assert.deepStrictEqual(fr(q, 'door'), [[448.5, 1677, 723], [448.5, 1677, 723]], '3 mm above the drawers, up to the top');
  assert.strictEqual(q.div + S.t, 723, 'fixed board on the drawers');
  assert.deepStrictEqual([q.nr, r1(q.clear), q.rods.length], [1, 1284, 1], 'two rods would leave less than 90 cm each');
  assert.ok(E.validateParts(E.cabSync(o)).ok);
  const tall = card('sysWardO', 90, 60, 300); assert.strictEqual(E.cabLayout(tall).bays[0].nr, 2, '300 cm high: both zones keep 90 cm');
  const forced = cab(90, 60, 240, [{ t: 'hang', dr: 'out', nr: 2 }]); assert.strictEqual(E.cabLayout(forced).bays[0].nr, 2, 'a typed rod count stays');
  assert.strictEqual(E.cabLayout(card('sysWard', 90, 60, 240)).bays[0].nr, 2, 'the plain wardrobe keeps two rods');
  assert.strictEqual(E.cabLayout(card('sysWard', 90, 60, 200)).bays[0].nr, 1);
});

test('inner drawers: only doors outside; fronts set back 85 with a 25 fixed board on each side', () => {
  const o = card('sysWardI', 90, 60, 240), Y = E.cabLayout(o), q = Y.bays[0], B = E.cabBoards(o);
  assert.deepStrictEqual(fr(q, 'door'), [[448.5, 2300, 100], [448.5, 2300, 100]], 'doors over the full height');
  assert.deepStrictEqual(fr(q, 'drawer'), [[808, 300, 441], [808, 300, 121]], '900 − 2 × 18 − 2 × 25 − 2 × 3');
  const door = B.find(b => b.kind === 'door'), dr = B.filter(b => b.kind === 'drawer'), fx = B.filter(b => b.kind === 'filler');
  assert.ok(dr.every(b => door.y1 - b.y1 === 85), '85 behind the outer face of the doors');
  assert.deepStrictEqual(fx.map(b => [b.T, b.x0, b.x1]), [[25, -432, -407], [25, 407, 432]]);
  assert.ok(fx.every(b => b.z0 === 118 && b.z1 === q.div && b.y1 === dr[0].y1), 'from the bottom board to the fixed board, clear of the hinges in front');
  assert.strictEqual(r1(q.clear), 1245);
  E.cabSync(o); assert.ok(E.validateParts(o).ok);
  const open = E.cabBoards(o, true), box = open.filter(b => b.kind === 'box'), od = open.filter(b => b.kind === 'drawer');
  assert.strictEqual(box.length, 8); assert.ok(od.every((b, i) => b.y0 - dr[i].y0 === 400), 'pulled out 400');
  assert.ok(box.every(b => b.x0 >= -407 && b.x1 <= 407) && open.filter(b => b.kind === 'door').every(b => b.x1 <= -432 || b.x0 >= 432), 'the boxes pass between the open doors');
  const top = E.cabLayout(cab(90, 40, 90, [{ t: 'drawer', dtop: true, dr: 'in' }])).bays[0];
  assert.ok(fr(top, 'door').every(f => f[1] === 800) && top.fronts.find(f => f.in).z1 === 879, 'also for drawers on top of a low cabinet');
});

test('drawer heights one by one, finger gap or flat fronts, too much = drawn smaller and reported', () => {
  const st = (bay, h) => E.cabLayout(cab(90, 60, h || 240, [Object.assign({ t: 'hang', dr: 'out' }, bay)])).bays[0];
  assert.deepStrictEqual(fr(st({ nd: 3, dh: [180, null, 250] }), 'drawer'), [[900, 180, 690], [900, 300, 370], [900, 250, 100]], 'top one first, empty = 30 cm');
  assert.deepStrictEqual(fr(st({ hd: 'flat' }), 'drawer').map(f => f[2]), [403, 100], 'flat: 3 mm');
  assert.deepStrictEqual(fr(st({ fg: 25 }), 'drawer').map(f => f[2]), [425, 100]);
  const one = st({ nd: 1 }); assert.strictEqual(fr(one, 'door')[0][2] - 400, 20, 'a single drawer: the finger gap is under the door');
  const big = st({ nd: 4, dh: [600, 600, 600, 600] });
  assert.ok(big.over > 0 && big.stack.need > big.stack.room); assert.ok(big.fronts.every(f => f.z1 > f.z0) && big.div + S.t < big.hat - 90, 'still inside the cabinet');
  const low = E.cabLayout(cab(90, 40, 90, [{ t: 'drawer', nd: 3 }])).bays[0]; assert.ok(low.over === 0 && low.stack.low > 0 && low.stack.low < 300, 'automatic heights shrink to fit');
  const ds = E.cabLayout(cab(90, 50, 90, [{ t: 'dresser', dh: [150] }])).bays[0];
  assert.deepStrictEqual(fr(ds, 'drawer'), [[900, 150, 750], [900, 305, 425], [900, 305, 100]], 'dresser: the others share the rest');
  assert.strictEqual(E.cabLayout(cab(90, 50, 90, [{ t: 'dresser', nd: 1, dh: [500] }])).bays[0].under, 300);
  assert.deepStrictEqual(fr(E.cabLayout(card('sysTV', 90, 40, 50)).bays[0], 'drawer'), [[900, 400, 100]], 'TV unit: one full front');
});

test('back rails: horizontal, 80 × 18, by height and wall / floor cabinet', () => {
  const z = (h, extra, kick) => { const o = cab(90, 40, h, [{ t: 'shelf' }], extra); if (kick === 0) o.cab.kick = 0; return E.cabLayout(o).rails.map(r1); };
  assert.deepStrictEqual(z(50), []); assert.deepStrictEqual(z(51).length, 1);
  assert.deepStrictEqual(z(90), [460], 'one, centred on the inner height (118 … 882)');
  assert.strictEqual(z(150).length, 1); assert.deepStrictEqual(z(240), [2302, 1210, 118], 'top, middle, bottom');
  assert.deepStrictEqual(z(50, { elev: 145 }, 0), [402, 18], 'wall cabinet: tight against the top and the bottom board');
  assert.deepStrictEqual(z(70, { elev: 145 }, 0), [602, 18]); assert.strictEqual(z(200, { elev: 60 }, 0).length, 3);
  const up = cab(90, 40, 70, [{ t: 'shelf' }], { elev: 90 }); up.cab.on = 'a'; assert.strictEqual(E.cabLayout(up).rails.length, 1, 'stacked on another cabinet: not a wall cabinet');
  const B = E.cabBoards(cab(180, 60, 240, [{ t: 'shelf' }])), rails = B.filter(b => b.kind === 'rail'), back = B.find(b => b.kind === 'back');
  assert.strictEqual(rails.length, 6, 'per bay');
  assert.ok(rails.every(b => b.L === 864 && b.B === 80 && b.T === 18 && b.y0 === -300 && b.y1 <= back.y0), 'in the channel behind the back panel');
  const wide = E.cabParts(cab(400, 60, 240, [{ t: 'shelf' }]));
  assert.ok(wide.dropped > 0 && wide.parts.length <= E.PARTS_MAX && wide.parts.some(p => p.name.startsWith('back')), 'over 64 parts the hidden rails go first');
});

test('a full-width single door: hinges on the left or on the right, also in a saved cabinet; closed boards do not change', () => {
  const o = (v, w, bay) => ({ w, d: 40, h: 90, color: '#b08968', cab: { v, bays: [Object.assign({ t: 'shelf' }, bay)] } });
  const open = x => { const b = E.cabBoards(x, true).find(k => k.kind === 'door'); return [b.x0, b.x1]; };
  for (const v of [1, 2]) {
    assert.strictEqual(E.cabLayout(o(v, 40)).bays[0].hinge, 'L', 'left unless chosen');
    assert.deepStrictEqual(open(o(v, 40)), [-200, -182]); assert.deepStrictEqual(open(o(v, 40, { hg: 'R' })), [182, 200], 'turns on the right edge');
    assert.deepStrictEqual(E.cabSync(o(v, 40, { hg: 'R' })).parts, E.cabSync(o(v, 40)).parts, 'closed: the same boards');
    assert.deepStrictEqual(E.cleanCab(o(v, 40, { hg: 'R' })).cab.bays[0], { t: 'shelf', hg: 'R' });
    assert.strictEqual(E.cabLayout(o(v, 90, { hg: 'R' })).bays[0].hinge, null, 'two doors: each on its outer side');
    const half = E.cabLayout(o(v, 90, { door: 1, hg: 'R' })).bays[0]; assert.deepStrictEqual([half.hinge, half.fronts[0].hinge], [null, 'L'], 'a half door hinges on its outer side');
  }
  assert.deepStrictEqual(E.cleanCab(o(2, 40, { t: 'open', hg: 'R' })).cab.bays[0], { t: 'open' }); assert.deepStrictEqual(E.cleanCab(o(2, 40, { hg: 'L' })).cab.bays[0], { t: 'shelf' });
  assert.match(appJs, /if \(q\.hinge\) h \+= [^\n]*data-p="hg"/); assert.match(appJs, /else if \(p === 'hg'\) \{ if \(v === 'R'\) b\.hg = 'R'; else delete b\.hg; \}/);
});

test('cleanCab: the new fields only in v 2, held to their limits; a bay gets its own settings before it is changed', () => {
  const b = (s, v) => E.cleanCab({ cab: { v, bays: [s] } }).cab.bays[0];
  assert.deepStrictEqual(b({ t: 'hang', dr: 'in', nd: 3, dh: [200, 'x', 9999, null], hd: 'flat', fg: 99, nr: 1 }, 2), { t: 'hang', nd: 3, nr: 1, dr: 'in', dh: [200, null, 1500], hd: 'flat', fg: 60 });
  assert.deepStrictEqual(b({ t: 'hang', dr: 'in', dh: [200], hd: 'flat', fg: 9, nr: 1 }, 1), { t: 'hang' });
  assert.deepStrictEqual(b({ t: 'drawer', dr: 'out', dz: 600, dh: [null] }, 2), { t: 'drawer' }); assert.deepStrictEqual(b({ t: 'shelf', dr: 'in' }, 2), { t: 'shelf' });
  const c = { v: 2, bays: [{ t: 'drawer', dtop: true }] }; E.cabFill(c, 2); c.bays[1].nd = 2;
  assert.deepStrictEqual(c.bays, [{ t: 'drawer', dtop: true }, { t: 'drawer', dtop: true, nd: 2 }]);
});

test('app wiring: panel fields, apply, automatic again, old cabinets can switch, CAD cross for every wardrobe', () => {
  for (const p of ['dr', 'hd']) assert.match(appJs, new RegExp('data-k="cab" data-p="' + p + '"'));
  assert.match(appJs, /'dh', q\.i, own\(m\)/); assert.match(appJs, /'fg', q\.i, st\.g/);
  assert.match(appJs, /else if \(p === 'dh'\) \{ const m = [^\n]*t\.dataset\.m/);
  assert.match(appJs, /if \(a === 'cabv2'\) \{/); assert.match(appJs, /if \(!v2\) h \+= [^\n]*data-act="cabv2"/);
  assert.match(appJs, /if \(\/\^sysWard\/\.test\(o\.type\)\) \{ bw\.pline/);
});

test('MCP: the two wardrobes, a new cab without v uses the new rules, an old one keeps its own', async () => {
  const c = mcpClient();
  try {
    await c.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    await c.tool('new_project', { name: 'Rules' });
    const add = async a => { const r = await c.tool('add_furniture', Object.assign({ x: 100, y: 100 }, a)); assert.ok(!r.err, r.text); return r.text.match(/ ([a-z0-9]{6,}) \(/)[1]; };
    const get = async id => JSON.parse((await c.tool('get_project')).text).floors[0].furn.find(o => o.id === id);
    const out = await add({ catalogId: 'sysWardO' }), inn = await add({ catalogId: 'sysWardI' }), own = await add({ catalogId: 'sysLow', cab: { bays: [{ t: 'shelf' }] } });
    assert.strictEqual((await get(out)).parts.filter(p => p.name === 'drawer 1').length, 2);
    assert.strictEqual((await get(inn)).parts.filter(p => p.name === 'filler 1').length, 2);
    assert.strictEqual((await get(own)).cab.v, 2);
    let r = await c.tool('update_object', { id: inn, props: { cab: { bays: [{ t: 'hang', dr: 'in', nd: 3, dh: [200] }] } } }); assert.ok(!r.err, r.text);
    assert.deepStrictEqual((await get(inn)).cab, { v: 2, bays: [{ t: 'hang', nd: 3, dr: 'in', dh: [200] }] });
    const old = await add({ catalogId: 'sysLow', cab: { v: 1, bays: [{ t: 'shelf' }] } });
    r = await c.tool('update_object', { id: old, props: { cab: { bays: [{ t: 'shelf', ns: 2 }] } } }); assert.ok(!r.err, r.text);
    assert.strictEqual((await get(old)).cab.v, 1);
  } finally { c.stop(); }
});
