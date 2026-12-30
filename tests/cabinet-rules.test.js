/* System cabinets, v 2 rules (Gary, 2026-12-29) for newly placed cabinets: one hinged door 20–45 cm wide, drawers 30 cm
   with a height each, a 2 cm finger gap, wardrobes with outer or inner drawers, horizontal back rails; three doors per
   body at most, feet and kick board on top of the carcass height, dresser fronts in whole cm.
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
  + '\nreturn { CAB_SPEC2, PARTS_MAX, cleanCab, cabLayout, cabBoards, cabParts, cabSync, cabNew, cabFill, cabTurn, cabKick, cabDefault, validateParts };')();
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

test('doors: one leaf 20–45 cm, equal, three in a body at most; open bodies ≤ 100 cm', () => {
  for (const [w, nb, split, dw] of [[20, 1, '1', 200], [45, 1, '1', 450], [46, 1, '2', 228.5], [90, 1, '2', 448.5], [91, 1, '2 1', 301.3], [135, 1, '2 1', 448], [136, 2, '2|2', 337.8], [180, 2, '2|2', 447.8], [200, 2, '2 1|2', 397.6], [240, 2, '2 1|2 1', 397.5], [300, 3, '2 1|2|2', 426]]) {
    const Y = E.cabLayout(cab(w, 60, 240, [{ t: 'shelf' }])), d = Y.bays.flatMap(q => fr(q, 'door'));
    assert.strictEqual(Y.nb, nb, w + ' cm: bodies'); assert.strictEqual(Y.bays.map((q, i) => (i ? (q.first ? '|' : ' ') : '') + q.door).join(''), split, w + ' cm: doors');
    assert.ok(d.length === Y.bays.reduce((s, q) => s + q.door, 0) && d.every(f => f[0] === dw), w + ' cm: equal leaves');
    assert.ok(Y.bays.every(q => q.doorW >= S.doorMin && q.doorW <= S.doorMax), w + ' cm: every leaf 20–45 before the gaps');
  }
  const open = E.cabLayout(cab(200, 35, 200, [{ t: 'open' }]));
  assert.deepStrictEqual([open.n, open.bays.map(q => q.t)], [2, ['open', 'open']], 'open shelving stays open and splits at 100');
  assert.strictEqual(E.cabLayout(cab(100, 35, 200, [{ t: 'open' }])).n, 1);
  assert.deepStrictEqual(E.cabLayout(cab(180, 60, 240, [{ t: 'hang' }])).bays.map(q => q.t), ['hang', 'shelf'], 'wardrobes: shelves beside the rod, as before');
  const lo = E.cabLayout(card('sysLowD', 180, 40, 100));
  assert.ok(lo.n === 2 && lo.bays.every(q => q.top && q.nd === 1 && q.door === 2), 'a low cabinet with drawer: 1 drawer + 2 doors in every body');
  assert.strictEqual(E.cabLayout(card('sysLowD', 45, 40, 90)).bays[0].door, 1);
  assert.strictEqual(E.cabLayout(cab(90, 40, 90, [{ t: 'shelf', door: 4 }])).bays[0].doorW, 225, 'a typed count stays');
});

test('outer drawers under the rod: 2 × 30 cm, 2 cm between them, doors above, one rod', () => {
  const o = card('sysWardD', 90, 60, 250), Y = E.cabLayout(o), q = Y.bays[0];
  assert.deepStrictEqual(fr(q, 'drawer'), [[900, 300, 420], [900, 300, 100]], 'top drawer first, 20 mm apart');
  assert.deepStrictEqual(fr(q, 'door'), [[448.5, 1777, 723], [448.5, 1777, 723]], '3 mm above the drawers, up to the top');
  assert.strictEqual(q.div + S.t, 723, 'fixed board on the drawers');
  assert.deepStrictEqual([q.nr, r1(q.clear), q.rods.length], [1, 1384, 1], 'two rods would leave less than 90 cm each');
  assert.ok(E.validateParts(E.cabSync(o)).ok);
  const tall = card('sysWardD', 90, 60, 300); assert.strictEqual(E.cabLayout(tall).bays[0].nr, 2, '300 cm high: both zones keep 90 cm');
  const forced = cab(90, 60, 240, [{ t: 'hang', dr: 'out', nr: 2 }]); assert.strictEqual(E.cabLayout(forced).bays[0].nr, 2, 'a typed rod count stays');
  assert.strictEqual(E.cabLayout(card('sysWard', 90, 60, 240)).bays[0].nr, 2, 'the plain wardrobe keeps two rods');
  assert.strictEqual(E.cabLayout(card('sysWard', 90, 60, 200)).bays[0].nr, 1);
});

test('inner drawers: only doors outside; fronts set back 85 with a 25 fixed board on each side', () => {
  const o = card('sysWardD', 90, 60, 250); o.cab.bays[0].dr = 'in'; const Y = E.cabLayout(o), q = Y.bays[0], B = E.cabBoards(o);
  assert.deepStrictEqual(fr(q, 'door'), [[448.5, 2400, 100], [448.5, 2400, 100]], 'doors over the full height');
  assert.deepStrictEqual(fr(q, 'drawer'), [[808, 300, 441], [808, 300, 121]], '900 − 2 × 18 − 2 × 25 − 2 × 3');
  const door = B.find(b => b.kind === 'door'), dr = B.filter(b => b.kind === 'drawer'), fx = B.filter(b => b.kind === 'filler');
  assert.ok(dr.every(b => door.y1 - b.y1 === 85), '85 behind the outer face of the doors');
  assert.deepStrictEqual(fx.map(b => [b.T, b.x0, b.x1]), [[25, -432, -407], [25, 407, 432]]);
  assert.ok(fx.every(b => b.z0 === 118 && b.z1 === q.div && b.y1 === dr[0].y1), 'from the bottom board to the fixed board, clear of the hinges in front');
  assert.strictEqual(r1(q.clear), 1345);
  E.cabSync(o); assert.ok(E.validateParts(o).ok);
  const open = E.cabBoards(o, true), box = open.filter(b => b.kind === 'box'), od = open.filter(b => b.kind === 'drawer');
  assert.strictEqual(box.length, 8); assert.ok(od.every((b, i) => b.y0 - dr[i].y0 === 450), 'pulled out 450');
  assert.ok(box.every(b => b.x0 >= -407 && b.x1 <= 407) && open.filter(b => b.kind === 'door').every(b => b.x1 <= -432 || b.x0 >= 432), 'the boxes pass between the open doors');
  const top = E.cabLayout(cab(90, 40, 90, [{ t: 'drawer', dtop: true, dr: 'in' }])).bays[0];
  assert.ok(fr(top, 'door').every(f => f[1] === 800) && top.fronts.find(f => f.in).z1 === 879, 'also for drawers on top of a low cabinet');
});

test('drawer frame: a 25 board where the hinges are and an 18 board across, only for inner drawers behind doors', () => {
  const o = cab(90, 60, 250, [{ t: 'hang', dr: 'in' }]), q = E.cabLayout(o).bays[0], B = E.cabBoards(o), fx = B.filter(b => b.kind === 'filler'), top = B.find(b => b.kind === 'frameTop');
  assert.deepStrictEqual(q.frame, q.in);
  assert.deepStrictEqual(fx.map(b => [b.T, b.x0, b.x1, b.z0, b.z1]), [[25, -432, -407, 118, q.div], [25, 407, 432, 118, q.div]], 'from the bottom board to the crosspiece');
  assert.ok(top.T === 18 && top.z0 === q.div && fx.every(b => b.y0 === top.y0 && b.y1 === 215), 'set back 85 with the drawers');
  assert.ok(!B.some(b => b.kind === 'divider') && top.x0 === -432 && top.x1 === 432, 'it lies on both, in place of a fixed board');
  assert.ok(E.cabBoards(o, true).filter(b => b.kind === 'box').every(b => b.x0 >= -407 && b.x1 <= 407), 'the boxes run inside the frame');
  E.cabSync(o); assert.ok(E.validateParts(o).ok);
  const n = (id, w, d, h) => E.cabBoards(card(id, w, d, h)).filter(b => b.kind === 'filler').length;
  assert.deepStrictEqual([n('sysWardD', 90, 60, 250), n('sysWard', 90, 60, 250), n('sysDresser', 90, 50, 100), n('sysTV', 90, 40, 50), n('sysLowD', 90, 40, 100), n('sysEntry', 45, 40, 250)], [0, 0, 0, 0, 0, 0], 'none for outer drawers');
  const one = (w, b) => { const o = cab(w, 60, 250, [Object.assign({ t: 'hang', dr: 'in' }, b)]), q = E.cabLayout(o).bays[0], f = q.fronts.find(f => f.in), x = E.cabBoards(o, true).filter(b => b.kind === 'box'); E.cabSync(o); assert.ok(E.validateParts(o).ok); return [E.cabBoards(o).filter(b => b.kind === 'filler').map(b => b.x0 < 0 ? 'L' : 'R').join(''), f.x0 - q.a, q.z - f.x1, x[0].x0 - q.a, q.z - x[1].x1]; };
  assert.deepStrictEqual([one(45, { hg: 'L' }), one(45, { hg: 'R' })], [['L', 28, 3, 38, 13], ['R', 3, 28, 13, 38]], 'single door: only on the hinge side (Gary, 2026-12-30)');
  assert.deepStrictEqual([one(90, { door: 1 }), one(90, { door: 1, ds: 'R' })], [['L', 28, 3, 38, 13], ['R', 3, 28, 13, 38]], 'a half door too');
  const bare = E.cabLayout(cab(90, 60, 250, [{ t: 'hang', dr: 'in', door: 0 }])).bays[0];
  assert.strictEqual(bare.frame, null, 'no door, no hinges');
  assert.ok(bare.fronts.every(f => f.kind === 'drawer' && f.x0 === -429 && f.x1 === 429), 'the fronts take the whole width then');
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
  assert.deepStrictEqual(fr(ds, 'drawer'), [[900, 150, 750], [900, 300, 425], [900, 300, 100]], 'dresser: the others share the rest in whole cm, 25 mm in each gap');
  const dc = E.cabLayout(card('sysDresser', 90, 50, 100)).bays[0]; assert.deepStrictEqual(fr(dc, 'drawer').map(f => [f[1], f[2]]), [[280, 720], [280, 410], [280, 100]], 'carcass 90: 3 × 28, the other 6 cm = 2 gaps of 3');
  for (const h of [70, 85.5, 110, 137, 180]) { const q = E.cabLayout(card('sysDresser', 90, 50, h)).bays[0]; assert.ok(q.stack.h.every(x => x % 10 === 0) && q.stack.g >= 20 && !q.under && !q.over, h + ' cm: whole cm, gaps ≥ 2'); assert.ok(Math.abs(q.fronts[0].z1 - h * 10) < 1e-6 && Math.abs(q.fronts[q.nd - 1].z0 - 100) < 1e-6, 'top to bottom'); }
  assert.deepStrictEqual(E.cabLayout(cab(90, 50, 100, [{ t: 'dresser', hd: 'flat' }])).bays[0].stack.h, [298, 298, 298], 'flat fronts keep 3 mm gaps and exact heights');
  assert.strictEqual(E.cabLayout(cab(90, 50, 90, [{ t: 'dresser', nd: 1, dh: [500] }])).bays[0].under, 300);
  assert.deepStrictEqual(fr(E.cabLayout(card('sysTV', 90, 40, 50)).bays[0], 'drawer'), [[900, 400, 100]], 'TV unit: one full front');
});

test('back rails: horizontal, 80 × 18, by height and wall / floor cabinet', () => {
  const z = (h, extra, kick) => { const o = cab(90, 40, h, [{ t: 'shelf' }], extra); if (kick === 0) o.cab.kick = 0; return E.cabLayout(o).rails.map(r1); };
  assert.deepStrictEqual(z(60), [], 'carcass 50'); assert.deepStrictEqual(z(61).length, 1);
  assert.deepStrictEqual(z(90), [460], 'one, centred on the inner height (118 … 882)');
  assert.strictEqual(z(160).length, 1, 'carcass 150'); assert.deepStrictEqual(z(240), [2302, 1210, 118], 'top, middle, bottom');
  assert.deepStrictEqual(z(50, { elev: 145 }, 0), [402, 18], 'wall cabinet: tight against the top and the bottom board');
  assert.deepStrictEqual(z(70, { elev: 145 }, 0), [602, 18]); assert.strictEqual(z(200, { elev: 60 }, 0).length, 3);
  const up = cab(90, 40, 70, [{ t: 'shelf' }], { elev: 90 }); up.cab.on = 'a'; assert.strictEqual(E.cabLayout(up).rails.length, 1, 'stacked on another cabinet: not a wall cabinet');
  const B = E.cabBoards(cab(180, 60, 240, [{ t: 'shelf' }])), rails = B.filter(b => b.kind === 'rail'), back = B.find(b => b.kind === 'back');
  assert.strictEqual(rails.length, 6, 'per body');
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
  assert.deepStrictEqual(E.cleanCab(o(2, 40, { t: 'open', hg: 'R' })).cab.bays[0], { t: 'open' }); assert.deepStrictEqual(E.cleanCab(o(1, 40, { hg: 'L' })).cab.bays[0], { t: 'shelf' });
  assert.match(appJs, /if \(q\.hinge\) h \+= [^\n]*data-p="hg"/); assert.match(appJs, /else if \(p === 'hg'\) \{ if \(v === 'R' \|\| c\.v === 2\)/);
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

test('a body with three doors: a pair and a single door, a middle board between them, one top, bottom and rail', () => {
  const o = cab(135, 60, 250, [{ t: 'hang' }]), Y = E.cabLayout(o), B = E.cabBoards(o), k = n => B.filter(b => b.kind === n);
  assert.deepStrictEqual(Y.bays.map(q => [r1(q.w), r1(q.z - q.a), q.first, q.last]), [[900, 873, true, false], [450, 423, false, true]]);
  assert.deepStrictEqual([k('side').length, k('top').length, k('bottom').length, k('mid').length, k('back').length, k('rail').length], [2, 1, 1, 1, 2, 3]);
  const m = k('mid')[0]; assert.deepStrictEqual([m.L, m.B, m.T, m.x0, m.x1], [2364, 552, 18, 216, 234], 'between top and bottom, in front of the back');
  assert.ok(k('back')[0].x1 === 225 && k('back')[1].x0 === 225 && k('back').every(b => b.B <= 1220), 'the backs meet behind it and fit a 122 cm sheet');
  assert.strictEqual(k('top')[0].L, 1314); assert.ok(k('shelf').every(b => b.x0 === 234), 'shelves only beside the board');
  assert.deepStrictEqual(Y.bays.flatMap(q => q.fronts.map(f => f.hinge)), ['L', 'R', 'R'], 'the single door hinges on the outer side');
  assert.ok(E.validateParts(E.cabSync(o)).ok);
  E.cabTurn(o); assert.deepStrictEqual(o.cab, { v: 2, one: 'L', bays: [{ t: 'shelf' }, { t: 'hang' }] }, 'single door on the left, with its settings');
  const T = E.cabLayout(o); assert.deepStrictEqual(T.bays.map(q => [r1(q.w), q.t, q.door]), [[450, 'shelf', 1], [900, 'hang', 2]]); assert.strictEqual(T.bays[0].hinge, 'L');
  E.cabTurn(o); assert.strictEqual(o.cab.one, undefined);
  const n = (w, x) => { const c = cab(w, 60, 250, [{ t: 'shelf' }]); c.cab.n = x; const L = E.cabLayout(c); return [L.nb, L.bays.map(q => q.door).join('')]; };
  assert.deepStrictEqual([n(90, 2), n(135, 2), n(240, 1), n(240, 3), n(90, 3)], [[2, '11'], [2, '21'], [2, '2121'], [3, '222'], [3, '111']], 'typed bodies: never fewer than the doors need');
  assert.strictEqual(E.cleanCab({ cab: { v: 1, one: 'L' } }).cab.one, undefined); assert.strictEqual(E.cleanCab({ cab: { v: 2, bays: Array(40).fill({ t: 'shelf' }) } }).cab.bays.length, 24);
});

test('feet and kick board come on top of the carcass: switching them changes the outside height (v 2 only)', () => {
  const o = card('sysWard', 90, 60, 250); assert.strictEqual(E.cabLayout(o).cH, 2400);
  E.cabKick(o, false); assert.deepStrictEqual([o.h, o.cab.kick, E.cabLayout(o).cH], [240, 0, 2400]); E.cabKick(o, false); assert.strictEqual(o.h, 240);
  E.cabKick(o, true); assert.deepStrictEqual([o.h, o.cab.kick], [250, undefined]);
  const old = { w: 90, d: 60, h: 240, cab: { v: 1, bays: [] } }; E.cabKick(old, false); assert.deepStrictEqual([old.h, old.cab.kick], [240, 0]);
  assert.match(appJs, /else if \(p === 'kick'\) cabKick\(o, v\);/); assert.match(appJs, /else if \(p === 'ch'\) \{/); assert.match(appJs, /else if \(p === 'one'\)/);
});

test('MCP: the two wardrobes, a new cab without v uses the new rules, an old one keeps its own', async () => {
  const c = mcpClient();
  try {
    await c.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    await c.tool('new_project', { name: 'Rules' });
    const add = async a => { const r = await c.tool('add_furniture', Object.assign({ x: 100, y: 100 }, a)); assert.ok(!r.err, r.text); return r.text.match(/ ([a-z0-9]{6,}) \(/)[1]; };
    const get = async id => JSON.parse((await c.tool('get_project')).text).floors[0].furn.find(o => o.id === id);
    const out = await add({ catalogId: 'sysWardD' }), inn = await add({ catalogId: 'sysWardD', cab: { bays: [{ t: 'hang', dr: 'in' }] } }), own = await add({ catalogId: 'sysLow', cab: { bays: [{ t: 'shelf' }] } });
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
