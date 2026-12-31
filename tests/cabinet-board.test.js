/* Loose board (層板 / 檯面, item.board; Gary, 2026-12-30): a tenth card in the 「系統櫃」 category. Over a cabinet (or within 10 cm of it) it
   locks to the top as a worktop: as long as the cabinet, as deep as the cabinet with its doors (2 cm in front of the carcass, also on an open
   cabinet), 25 or 18 mm on top of it, the cabinet keeps its height. It runs over several cabinets of one height and the gap between them, fills
   a gap between two cabinets as a shelf, follows its cabinet, and is counted in 才 in a class of its own. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { read, markerBlock, mcpClient } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const serverJs = read('mcp/server.js').replace(/\r\n/g, '\n');
const names = ['cabNew', 'cabSync', 'cabFollow', 'cabOverlap', 'cabKick', 'cabLayout', 'cleanBoard', 'boardSync', 'boardBox', 'boardPut', 'boardRow', 'boardFit', 'boardFollow', 'boardCabs', 'boardLid', 'cabTop', 'BOARD_T', 'BOARD_OVER',
  'boardCut', 'cabCutOf', 'cabCut', 'cabCai', 'cabCaiSum', 'cabBand', 'boardNumbers', 'validateParts', 'boardGap', 'boardOnWall', 'boardScrews', 'boardWallSize', 'boardLink', 'BOARD_WALL'];
// eslint-disable-next-line no-new-func
const E = new Function(markerBlock(appJs, 'PARTS-ENGINE') + ['CAB-PARAM', 'CAB-CUT', 'CAB-HW'].map(b => markerBlock(appJs, b)).join('\n') + '\nreturn { ' + names.join(', ') + ' };')();
const snapSrc = appJs.slice(appJs.indexOf('const CAB_SNAP ='), appJs.indexOf('/* ---------- Merdiven hizalama'));
const ui = { snap: true };
let floor = { furn: [] };
const dep = ['cabOverlap', 'cabKick', 'cabTop', 'boardBox', 'boardPut', 'boardRow', 'boardFit', 'boardLid', 'BOARD_OVER', 'BOARD_WALL', 'boardWallSize', 'boardGap'];
// eslint-disable-next-line no-new-func
const S = new Function('ui', 'F', ...dep, 'const clamp = (v, a, b) => Math.max(a, Math.min(b, v));\n'
  + "const FURN_ELEV_MAX = 500, furnElev = o => (o && +o.elev ? Math.max(-FURN_ELEV_MAX, Math.min(FURN_ELEV_MAX, +o.elev)) : 0), furnTilted = o => !!(+o.rx || +o.ry);\n"
  + snapSrc + '\nreturn { cabSnap, boardSnap, boardResize, boardSize };')(ui, () => floor, ...dep.map(n => E[n]));
const copy = o => JSON.parse(JSON.stringify(o));
const cab = (id, x, extra) => Object.assign({ id, x, y: 30, w: 90, d: 40, h: 100, rot: 0, cab: E.cabNew() }, extra || {});
const board = (x, y, extra) => E.boardSync(Object.assign({ id: 'b', x, y, w: 90, d: 40, h: 2.5, rot: 0, elev: 150, board: {} }, extra || {}));
const at = o => [o.x, o.y, o.w, o.d, o.elev || 0];
const setup = (...furn) => { floor = { furn }; ui.snap = true; return furn; };
const follow = () => { E.boardFollow(floor.furn); E.cabFollow(floor.furn); };

test('card: tenth in 系統櫃, 60 × 30 × 2.5 cm, 150 cm up, the same in both files, 層板 in Chinese; placing it makes a parametric board', () => {
  assert.match(appJs, /\['sysDresser',[^\n]*\n  \['sysBoard', 7, '[^']*', 60, 30, 2\.5, /);
  assert.match(serverJs, /id: 'sysBoard', cat: 7, [^\n]*w: 60, d: 30, h: 2\.5,/);
  for (const src of [appJs, serverJs]) assert.match(src, /const CAT_ELEV = \{[^}]*sysBoard: 150/);
  assert.ok(read('i18n-zh.js').includes('"Worktop / Loose Shelf": "層板"'));
});

test('one board: 25 mm by default, 18 on request, junk repaired; never on an item that is a cabinet', () => {
  const o = board(0, 0); assert.deepStrictEqual([o.board.T, o.h, o.parts.length], [25, 2.5, 1]); assert.ok(E.validateParts(o).ok);
  o.board = { T: 18, ol: -3, or: 999, ow: 'x', on: 7, at: [1] }; E.boardSync(o); assert.deepStrictEqual([o.board, o.h], [{ T: 18, or: 60 }, 1.8]);
  o.board = { T: 40 }; E.boardSync(o); assert.strictEqual(o.board.T, 25);
  assert.strictEqual(E.cleanBoard({ cab: {}, board: {} }).board, undefined);
});

test('dropped over a cabinet or within 10 cm of it: length and depth of the cabinet, on its top; the cabinet keeps its height', () => {
  const [c, b] = setup(cab('c', 100), board(120, 45)); S.boardSnap(b, null, false);
  assert.deepStrictEqual(at(b), [100, 30, 90, 40, 100]); assert.strictEqual(b.board.on, 'c'); assert.strictEqual(c.h, 100);
  Object.assign(b, { x: 100, y: 59, elev: 150, board: { T: 25 } }); S.boardSnap(b, null, false); assert.strictEqual(b.board.on, 'c', 'centre 9 cm in front of the doors');
  Object.assign(b, { x: 100, y: 75, elev: 150, board: { T: 25 } }); S.boardSnap(b, null, false); assert.strictEqual(b.board.on, undefined, '25 cm in front: free');
  Object.assign(b, { x: 100, y: 30, elev: 150, board: { T: 25 } }); S.boardSnap(b, null, true); assert.deepStrictEqual([b.board.on, b.elev], [undefined, 150], 'Shift: no snap');
});

test('depth is flush with the doors, and 2 cm in front of the carcass on an open cabinet too', () => {
  for (const door of [2, 0]) {
    const c = cab('c', 100); c.cab.bays = [{ t: 'shelf', door }]; const b = board(100, 30); setup(c, b); S.boardSnap(b, null, false);
    assert.strictEqual(b.d, 40); assert.strictEqual(b.d * 10 - E.cabLayout(c).cD, 20, 'doors: ' + door);
  }
});

test('any direction: the board turns with the cabinet and lies exactly over it', () => {
  for (const rot of [90, 180, 270]) { const [c, b] = setup(cab('c', 100, { rot }), board(103, 34)); S.boardSnap(b, null, false); assert.deepStrictEqual([b.rot, b.x, b.y, b.w, b.d], [rot, c.x, c.y, 90, 40]); }
});

test('pulled over the next cabinet of the same height: one board over both and the gap, the end goes to the side board', () => {
  const [, , b] = setup(cab('a', 95), cab('c', 245), board(95, 30)); S.boardSnap(b, null, false);
  const b0 = copy(b); Object.assign(b, { x: 167.5, w: 235 }); S.boardResize(b, b0, false, 'w+');
  assert.deepStrictEqual(at(b), [170, 30, 240, 40, 100]); assert.strictEqual(b.board.ow, true);
  assert.deepStrictEqual(E.boardCabs(b, floor.furn).map(c => c.id), ['a', 'c']);
  const b1 = copy(b); Object.assign(b, { x: 96, w: 92 }); S.boardResize(b, b1, false, 'w+'); assert.deepStrictEqual([b.w, b.board.ow], [90, undefined], 'back to the length of the cabinet = automatic again');
  const b2 = copy(b); Object.assign(b, { w: 95, x: 97.5 }); S.boardResize(b, b2, true, 'w+'); assert.strictEqual(b.w, 95, 'Shift: any length');
});

test('it follows its cabinets: height, move, a row that moves together, one that goes away; a moved board finds the cabinet under it', () => {
  const [a, c, b] = setup(cab('a', 95), cab('c', 245), board(95, 30)); S.boardSnap(b, null, false);
  a.h = 85; follow(); assert.strictEqual(b.elev, 85); a.h = 100; a.x = 65; a.y = 50; follow(); assert.deepStrictEqual(at(b), [65, 50, 90, 40, 100]);
  a.w = 120; follow(); assert.strictEqual(b.w, 120); a.w = 90; a.x = 95; a.y = 30; follow();
  const b0 = copy(b); Object.assign(b, { x: 170, w: 240 }); S.boardResize(b, b0, false, 'w+');
  a.h = c.h = 90; follow(); assert.deepStrictEqual(at(b), [170, 30, 240, 40, 90]);
  a.y = c.y = 60; follow(); assert.deepStrictEqual(at(b), [170, 60, 240, 40, 90]); a.x += 20; c.x += 20; follow(); assert.deepStrictEqual(at(b), [190, 60, 240, 40, 90]);
  a.x -= 60; follow(); assert.deepStrictEqual([at(b), b.board.on], [[190, 60, 240, 40, 90], 'c'], 'one cabinet pulled out: the board stays on the other');
  floor.furn = [b]; follow(); assert.deepStrictEqual([b.board.on, b.elev], [undefined, 90], 'no cabinet left: it stays where it is');
  const [p, q, z] = setup(cab('p', 95), cab('q', 400), board(95, 30)); S.boardSnap(z, null, false); z.x = 400; follow(); assert.deepStrictEqual([z.board.on, z.x], ['q', 400]); assert.strictEqual(p.h, q.h);
});

test('overhang: typed per side, 0 by default, kept when the cabinet changes, mirrored with the plan', () => {
  const [c, b] = setup(cab('c', 100), board(100, 30)); S.boardSnap(b, null, false);
  S.boardSize(b, 'ol', 3); S.boardSize(b, 'or', 5); assert.deepStrictEqual(at(b), [101, 30, 98, 40, 100]);
  c.w = 80; follow(); assert.strictEqual(b.w, 88); S.boardSize(b, 'ol', 0); S.boardSize(b, 'or', 0); assert.deepStrictEqual([b.w, b.x], [80, 100]);
  assert.match(appJs, /\.board[^\n]*\bol\b[^\n]*\bor\b/);
});

test('between two cabinets: with a typed height it fills the gap from side board to side board, and stays there', () => {
  const [, , b] = setup(cab('a', 95), cab('c', 245), board(172, 40, { elev: 40, board: { oz: true } })); S.boardSnap(b, null, false);
  assert.deepStrictEqual(at(b), [170, 30, 60, 40, 40]); assert.strictEqual(b.board.on, undefined);
});

test('on the wall (Gary, 2026-12-31): 60 × 30 by itself, at most that; typed sizes stay; hidden screws at most 30 apart, 2 at least', () => {
  const [c, b] = setup(cab('c', 100), board(100, 30)); S.boardSnap(b, null, false); assert.deepStrictEqual([b.w, b.d], [90, 40]);
  const g = copy(b); b.y = 130; S.boardSnap(b, g, false); assert.deepStrictEqual(at(b), [100, 125, 60, 30, 150], 'taken off the cabinet: 60 × 30, the back edge stays'); assert.strictEqual(E.boardOnWall(b, floor.furn), true);
  const n = w => E.boardScrews({ w }); assert.deepStrictEqual([20, 30, 45, 60, 61, 90, 91].map(n), [2, 2, 2, 2, 3, 3, 4]);
  const b0 = copy(b); Object.assign(b, { x: 120, w: 100 }); S.boardResize(b, b0, false, 'w+'); assert.deepStrictEqual([b.w, b.x, b.board.ow], [60, 100, undefined], 'the handle stops at 60');
  Object.assign(b, { x: 90, w: 40 }); S.boardResize(b, b0, false, 'w+'); assert.deepStrictEqual([b.w, b.x, b.board.ow], [40, 90, true], 'shorter is fine');
  const b1 = copy(b); Object.assign(b, { y: 135, d: 50 }); S.boardResize(b, b1, false, 'd+'); assert.deepStrictEqual([b.d, b.y, b.board.od], [30, 125, undefined]);
  S.boardSize(b, 'w', 80); assert.deepStrictEqual([b.w, b.board.ow], [80, true], 'typed: kept, the panel warns'); const g2 = copy(b); b.y += 20; S.boardSnap(b, g2, false); assert.strictEqual(b.w, 80);
  delete b.board.ow; E.boardWallSize(b); assert.strictEqual(b.w, 60); assert.strictEqual(c.h, 100);
  const [, z] = setup(cab('c', 100), board(100, 30)); S.boardSnap(z, null, false); floor.furn = [z]; follow(); assert.deepStrictEqual(at(z), [100, 25, 60, 30, 100], 'its cabinet is gone: it hangs there');
});

test('between two cabinets or on them the 60 × 30 does not apply and there are no hidden screws; one end free = on the wall', () => {
  const [a, c, b] = setup(cab('a', 95), cab('c', 275), board(180, 40, { elev: 40, board: { oz: true } })); S.boardSnap(b, null, false);
  assert.deepStrictEqual(at(b), [185, 30, 90, 40, 40]); assert.strictEqual(E.boardOnWall(b, floor.furn), false);
  c.rot = 180; assert.strictEqual(E.boardGap(b, floor.furn), true, 'the neighbour may face the other way'); c.h = 30; assert.strictEqual(E.boardGap(b, floor.furn), false, 'too low'); c.h = 100; c.x += 5; assert.strictEqual(E.boardOnWall(b, floor.furn), true, 'moved away'); assert.ok(a);
  const [, w] = setup(cab('x', 100), board(100, 30)); S.boardSnap(w, null, false); assert.strictEqual(E.boardOnWall(w, floor.furn), false);
});

test('a typed height that is the top of the cabinet under it puts the board on it', () => {
  const [, b] = setup(cab('c', 100), board(103, 28, { elev: 100, w: 60, d: 30, board: { oz: true } })); assert.strictEqual(E.boardLink(b, floor.furn), true); assert.deepStrictEqual([at(b), b.board.on, b.board.oz], [[100, 30, 90, 40, 100], 'c', undefined]);
  b.elev = 99; delete b.board.on; assert.strictEqual(E.boardLink(b, floor.furn), false);
});

test('a low and a wall cabinet above each other: the low one gets the worktop, and a cabinet standing on it goes up by its thickness', () => {
  const low = cab('l', 100), wall = cab('w', 100, { h: 70, d: 35, elev: 145 }), b = board(100, 30); setup(wall, low, b); S.boardSnap(b, null, false); assert.strictEqual(b.board.on, 'l');
  const up = cab('u', 100, { h: 140 }); up.cab.on = 'l'; floor.furn.push(up); follow(); assert.strictEqual(up.elev, 102.5); b.board.T = 18; E.boardSync(b); follow(); assert.strictEqual(up.elev, 101.8);
  const u2 = cab('n', 103, { h: 140 }); floor.furn = [low, b, u2]; S.cabSnap(u2, null, false); assert.strictEqual(u2.elev, 101.8, 'a new cabinet stands on the board');
});

test('才: a class of its own, all four edges banded, minimum 2 (25) and 1 (18); longer than 2800 = needs a joint', () => {
  const b = board(0, 0, { w: 240 }), [r] = E.boardCut(b);
  assert.deepStrictEqual([r.kind, r.cls, r.L, r.W, r.n, r.el, r.ew, r.big], ['worktop', 'top25', 2400, 400, 1, 2, 2, false]);
  assert.strictEqual(E.cabCai(r).toFixed(1), '10.5'); assert.strictEqual(E.cabBand(r).toFixed(1), '5.6');
  assert.strictEqual(E.cabCai(E.boardCut(board(0, 0, { w: 30, d: 20 }))[0]), 2); assert.strictEqual(E.cabCai(E.boardCut(board(0, 0, { w: 30, d: 20, board: { T: 18 } }))[0]), 1);
  assert.strictEqual(E.boardCut(board(0, 0, { w: 280 }))[0].big, false); assert.strictEqual(E.boardCut(board(0, 0, { w: 281 }))[0].big, true);
  const c = cab('c', 0), sum = E.cabCaiSum([...E.cabCut(c), ...E.cabCutOf(b)]).map(x => x.cls); assert.ok(sum.indexOf('top25') > sum.findIndex(x => x.startsWith('body')) && sum.indexOf('top25') < sum.findIndex(x => x.startsWith('front')), sum.join());
  assert.deepStrictEqual([...E.boardNumbers([{ furn: [c, b] }, { furn: [board(0, 0, { id: 'd' })] }])], [['b', 1], ['d', 2]]);
});

test('app wiring: snapping while placing, dragging and pulling (2D and 3D), commit, panel, lists and totals; no 5 mm lift in 3D', () => {
  assert.strictEqual((appJs.match(/\bboardSnap\(/g) || []).length, 5); assert.strictEqual((appJs.match(/\bboardResize\(/g) || []).length, 3);
  assert.match(appJs, /boardFollow\(/); assert.match(appJs, /if \(k === 'board'\) \{/); assert.match(appJs, /a === 'boardauto' \|\| a === 'boardtop'/); assert.match(appJs, /PRESET_FURN_EXTRA = \[[^\]]*'board'/);
  const src = appJs.match(/function stackLevels\([\s\S]*?\n\}/)[0];
  // eslint-disable-next-line no-new-func
  const lv = new Function('bboxOf', 'bbOverlap', src + '\nreturn stackLevels;')(() => 0, () => true);
  assert.deepStrictEqual(lv([cab('c', 0), board(0, 30, { elev: 100 }), cab('u', 0, { elev: 102.5 })], 'furn'), [0, 0, 0]); assert.deepStrictEqual(lv([cab('c', 0), cab('d', 0)], 'furn'), [0, 1]);
});

test('MCP: add_furniture makes the board, a new height is a new thickness, the size stays parametric', async () => {
  const c = mcpClient();
  try {
    await c.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    await c.tool('new_project', { name: 'Board' });
    const r = await c.tool('add_furniture', { catalogId: 'sysBoard', x: 100, y: 100, w: 240 }); assert.ok(!r.err, r.text);
    const get = async () => JSON.parse((await c.tool('get_project')).text).floors[0].furn[0]; let o = await get();
    assert.deepStrictEqual([o.board, o.w, o.d, o.h, o.elev, o.parts.length], [{ T: 25, ow: true }, 240, 30, 2.5, 150, 1]);
    const u = await c.tool('update_object', { id: o.id, props: { h: 1.8, w: 200 } }); assert.ok(!u.err, u.text); o = await get();
    assert.deepStrictEqual([o.board, o.w, o.h, o.parts[0].w, o.parts[0].h], [{ T: 18, ow: true }, 200, 1.8, 200, 1.8]);
    const cb = (await c.tool('add_furniture', { catalogId: 'sysLow', x: 400, y: 100 })).text.match(/ ([a-z0-9]{6,}) \(/)[1]; await c.tool('add_furniture', { catalogId: 'sysBoard', x: 405, y: 100, elev: 100 });
    await c.tool('update_object', { id: cb, props: { h: 90, x: 420 } }); const wt = JSON.parse((await c.tool('get_project')).text).floors[0].furn[2];
    assert.deepStrictEqual([wt.board.on, wt.x, wt.w, wt.d, wt.elev], [cb, 420, 90, 40, 90], 'a worktop on the cabinet, it follows');
  } finally { c.stop(); }
});
