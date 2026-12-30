/* Boards of the system cabinets for a rough budget (CAB-CUT, Gary, 2026-12-29): finished sizes and counts per body, edge
   banding on all four edges with a few exceptions, adjustable shelves 2 mm narrower, a wooden box behind every drawer
   front, 才 (303 × 303 mm) per price class. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { read, markerBlock } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const line = re => { const m = appJs.match(re); assert.ok(m, 'missing ' + re); return m[0]; };
// eslint-disable-next-line no-new-func
const E = new Function(markerBlock(appJs, 'PARTS-ENGINE') + markerBlock(appJs, 'CAB-PARAM') + markerBlock(appJs, 'CAB-CUT') + '\n' + line(/^const CAT_CAB = .*$/m) + '\n' + line(/^const cabDefault = .*$/m)
  + '\nreturn { CAB_CUT, CAT_CAB, cabLayout, cabBoards, cabDefault, cabCut, cabCai, cabBand, cabCaiSum, cabMirrors, cabParts };')();
const card = (id, w, d, h, extra) => Object.assign({ w, d, h, cab: E.cabDefault(id) }, extra || {});
const r1 = v => Math.round(v * 10) / 10, of = (rows, kind) => rows.filter(r => r.kind === kind).map(r => [r.L, r.W, r.n]);
const pcs = rows => rows.reduce((s, r) => s + r.n, 0);

test('drawer wardrobe 90 × 60 × 250: every board, long side first', () => {
  const R = E.cabCut(card('sysWardD', 90, 60, 250));
  assert.deepStrictEqual(of(R, 'side'), [[2400, 580, 2]]);
  assert.deepStrictEqual([of(R, 'top'), of(R, 'bottom')], [[[864, 580, 1]], [[864, 580, 1]]]);
  assert.deepStrictEqual(of(R, 'back'), [[2380, 880, 1]]);
  assert.deepStrictEqual(of(R, 'rail'), [[864, 80, 3]]);
  assert.deepStrictEqual([of(R, 'divider'), of(R, 'hat')], [[[864, 552, 1]], [[864, 552, 1]]]);
  assert.ok(!R.some(r => r.kind === 'filler'), 'no drawer frame for outer drawers');
  assert.deepStrictEqual(of(R, 'door'), [[1777, 448.5, 2]]);
  assert.deepStrictEqual(of(R, 'drawer'), [[900, 300, 2]]);
  assert.deepStrictEqual(of(R, 'kick'), [[900, 100, 1]]);
  assert.ok(!R.some(r => r.kind === 'rod'), 'the hanging rod is hardware');
  assert.strictEqual(R.find(r => r.kind === 'kick').body, -1, 'one kick board for the whole cabinet');
});

test('every drawer has a box: two sides, two ends and a bottom behind the front', () => {
  const R = E.cabCut(card('sysWardD', 90, 60, 250)), q = E.cabLayout(card('sysWardD', 90, 60, 250)).bays[0];
  assert.deepStrictEqual(of(R, 'boxSide'), [[500, 260, 2], [500, 242, 2]]);
  assert.deepStrictEqual(of(R, 'boxEnd'), [[802, 260, 2], [802, 242, 2]]);
  assert.strictEqual(802 + 2 * 18 + 2 * 13, q.z - q.a, 'the box and 13 for a slide on each side fill the clear width');
  assert.deepStrictEqual(R.filter(r => r.kind === 'boxBottom').map(r => [r.T, r.L, r.W, r.n]), [[8, 818, 480, 2]]);
  for (const [id, w, d, h] of [['sysDresser', 90, 50, 100], ['sysTV', 90, 40, 50], ['sysLowD', 180, 40, 100], ['sysEntry', 45, 40, 250]]) {
    const o = card(id, w, d, h), C = E.cabCut(o), n = E.cabBoards(o).filter(b => b.kind === 'drawer').length;
    assert.ok(n > 0 && pcs(C.filter(r => r.kind === 'boxSide')) === 2 * n && pcs(C.filter(r => r.kind === 'boxEnd')) === 2 * n && pcs(C.filter(r => r.kind === 'boxBottom')) === n, id + ': one box per front');
  }
});

test('inner drawers behind doors: two 25 frame boards, banded all round, the boxes 50 narrower', () => {
  const o = card('sysWardD', 90, 60, 250); o.cab.bays[0].dr = 'in';
  const R = E.cabCut(o), q = E.cabLayout(o).bays[0];
  assert.deepStrictEqual(R.filter(r => r.kind === 'filler').map(r => [r.T, r.L, r.W, r.n, r.el, r.ew]), [[25, q.div - 118, 487, 2, 2, 2]]);
  assert.deepStrictEqual(R.filter(r => r.kind === 'frameTop').map(r => [r.T, r.L, r.W, r.n, r.el, r.ew]), [[18, 864, 552, 1, 2, 2]], 'the crosspiece is no fixed shelf: four edges');
  assert.deepStrictEqual([...new Set(of(R, 'boxEnd').map(r => r[0]))], [752]);
});

test('a drawer box is as deep as its slides: at least 10 left at the back, then down to the next 50', () => {
  const d = (D, dr) => { const o = card('sysWardD', 90, D, 250); o.cab.bays[0].dr = dr; return E.cabCut(o).find(r => r.kind === 'boxSide').L; };
  assert.deepStrictEqual([60, 50, 40, 36].map(D => d(D, 'out')), [500, 400, 300, 300]);
  assert.strictEqual(d(60, 'in'), 450);
});

test('edge banding: four edges; back rails and kick boards not on the ends, fixed shelves not left / right, backs none', () => {
  const R = E.cabCut(card('sysWardD', 135, 60, 250)), e = kind => [...new Set(R.filter(r => r.kind === kind).map(r => `${r.el}${r.ew}`))].join();
  for (const k of ['side', 'mid', 'top', 'bottom', 'shelf', 'door', 'drawer', 'boxSide', 'boxEnd']) assert.strictEqual(e(k), '22', k);
  assert.deepStrictEqual(['rail', 'kick', 'hat', 'divider', 'back', 'boxBottom'].map(e), ['20', '20', '20', '20', '00', '00']);
  // a fixed shelf deeper than wide: its long sides are the left and right ones, so only the short ones are banded
  const n = E.cabCut(card('sysEntry', 30, 40, 250)).find(r => r.kind === 'divider');
  assert.deepStrictEqual([n.L, n.W, n.el, n.ew], [352, 264, 0, 2]);
  assert.strictEqual(r1(E.cabBand({ L: 1000, W: 500, n: 2, el: 2, ew: 0 })), 4);
});

test('adjustable shelves are 2 mm narrower than the clear width', () => {
  const o = card('sysOpen', 90, 35, 210), R = E.cabCut(o), q = E.cabLayout(o).bays[0];
  assert.strictEqual(q.z - q.a, 864);
  assert.ok(q.ns > 0);
  assert.deepStrictEqual(R.filter(r => r.kind === 'shelf').map(r => [r.L, r.n]), [[862, q.ns]]);
});

test('才: 303 × 303 mm, small boards at the minimum, summed per class', () => {
  assert.strictEqual(E.cabCai({ cls: 'body18', L: 3030, W: 303, n: 2 }), 20);
  assert.strictEqual(E.cabCai({ cls: 'body18', L: 864, W: 80, n: 3 }), 3, 'a back rail counts as one 才');
  assert.strictEqual(E.cabCai({ cls: 'front18', L: 303, W: 303, n: 2 }), 3, 'a small front as one and a half');
  const s = E.cabCaiSum(E.cabCut(card('sysWardD', 90, 60, 250)));
  assert.deepStrictEqual(s.map(x => [x.cls, r1(x.cai)]), [['body8', 31.4], ['body18', 64.7], ['body25', 5.2], ['front18', 23.2]]);
});

test('bodies are kept apart; nothing gets lost; a board larger than a raw board is flagged', () => {
  for (const id of Object.keys(E.CAT_CAB)) for (const w of [45, 90, 180, 270]) for (const v of [1, 2]) {
    if (v === 1 && id === 'sysEntry') continue;
    const o = card(id, w, 50, 220); o.cab.v = v;
    const R = E.cabCut(o), B = E.cabBoards(o).filter(b => b.kind !== 'rod');
    assert.strictEqual(pcs(R.filter(r => !/^box/.test(r.kind))), B.length, `${id} ${w} v${v}: every board once`);
    assert.ok(R.every(r => r.L >= r.W && r.W > 0 && Number.isFinite(E.cabCai(r))), `${id} ${w} v${v}: sizes`);
  }
  const wide = E.cabCut(card('sysWard', 270, 60, 250));
  assert.deepStrictEqual([...new Set(wide.map(r => r.body))].sort(), [-1, 0, 1]);
  assert.ok(!wide.some(r => r.big), 'a 270 kick board comes out of one 280 board');
  assert.deepStrictEqual(E.cabCut(card('sysWard', 300, 60, 250)).filter(r => r.big).map(r => r.kind), ['kick']);
});

test('thick doors (cab.thick): 25 boards, the carcass 7 shallower, the item as deep as before; drawer fronts stay 18', () => {
  const pair = id => [false, true].map(on => { const o = { w: 90, d: 60, h: 250, cab: E.cabDefault(id) }; if (on) o.cab.thick = 1; return o; });
  const [a, b] = pair('sysWard'), rows = (o, k) => E.cabCut(o).filter(r => r.kind === k).map(r => [r.L, r.W, r.T, r.n, r.cls].join(' '));
  assert.deepStrictEqual([rows(a, 'door'), rows(b, 'door')], [['2400 448.5 18 2 front18'], ['2400 448.5 25 2 front25']]);
  assert.deepStrictEqual([rows(a, 'side'), rows(b, 'side')], [['2400 580 18 2 body18'], ['2400 573 18 2 body18']]);
  const front = (o, open) => Math.max(...E.cabBoards(o, open).filter(x => x.kind === 'door').map(x => open ? x.x1 - x.x0 : x.y1));
  assert.deepStrictEqual([front(a), front(b), front(a, true), front(b, true)], [300, 300, 18, 25], 'the same outer face, 25 thick when open');
  const [c, d] = pair('sysWardD');
  assert.deepStrictEqual([rows(d, 'drawer'), rows(c, 'drawer')].map(x => x.every(s => s.endsWith('front18'))), [true, true]);
  assert.deepStrictEqual(E.cabCaiSum(E.cabCut(d)).map(x => x.cls), ['body8', 'body18', 'body25', 'front18', 'front25']);
  const [e, f] = pair('sysDresser');
  assert.deepStrictEqual(E.cabCut(f), E.cabCut(e), 'no doors, nothing changes');
});

test('thick doors with a mirror (cab.thick = 2): 18 boards, the 5 mm mirror listed apart, the carcass 5 shallower', () => {
  const mk = (id, thick, w = 90) => { const o = { w, d: 60, h: 250, cab: E.cabDefault(id) }; if (thick) o.cab.thick = thick; return o; };
  const a = mk('sysWard'), b = mk('sysWard', 2), rows = (o, k) => E.cabCut(o).filter(r => r.kind === k).map(r => [r.L, r.W, r.T, r.n, r.cls].join(' ')), mir = o => E.cabMirrors(o).map(r => [r.body, r.L, r.W, r.T, r.n].join(' '));
  assert.deepStrictEqual([rows(b, 'door'), rows(b, 'side'), rows(b, 'mirror')], [['2400 448.5 18 2 front18'], ['2400 575 18 2 body18'], []]);
  assert.deepStrictEqual([mir(a), mir(mk('sysWard', 1)), mir(b)], [[], [], ['0 2400 448.5 5 2']], 'as large as the door');
  assert.strictEqual(Math.round(E.cabMirrors(b).reduce((s, r) => s + E.cabCai(r), 0) * 10) / 10, 23.4);
  assert.deepStrictEqual(mir(mk('sysWard', 2, 270)), ['0 2400 447.5 5 3', '1 2400 447.5 5 3'], 'per body');
  assert.deepStrictEqual([mir(mk('sysDresser', 2)), E.cabCut(mk('sysDresser', 2))], [[], E.cabCut(mk('sysDresser'))], 'drawer fronts have no mirror');
  for (const open of [false, true]) {
    const B = E.cabBoards(b, open), D = B.filter(x => x.kind === 'door'), M = B.filter(x => x.kind === 'mirror');
    assert.deepStrictEqual([D.length, M.length], [2, 2]);
    if (!open) assert.ok(M.every((m, i) => m.y1 === 300 && m.y0 === D[i].y1 && m.x0 === D[i].x0 && m.x1 === D[i].x1), 'on the outer face, inside the depth of the item');
    else assert.ok(M.every((m, i) => (m.x1 === D[i].x0 || m.x0 === D[i].x1) && Math.abs(m.x0 + m.x1) > Math.abs(D[i].x0 + D[i].x1) && m.y0 === D[i].y0 && m.y1 === D[i].y1), 'an open door shows it on the side away from the bay');
  }
  const p = E.cabParts(b).parts.filter(x => x.mat === 'mirror');
  assert.deepStrictEqual(p.map(x => [x.name, x.d]), [['mirror 1', 0.5], ['mirror 1', 0.5]]);
});
