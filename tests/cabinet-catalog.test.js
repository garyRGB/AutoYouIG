/* System cabinets, round 3 (Gary, 2026-12-15): a 「系統櫃」 catalogue category with nine parametric cards (wardrobe with
   two hanging rods and two fixed shelves, since 2026-12-29 also one with drawers, entry cabinet in sections, wall cabinet at 145 cm with no kick board, open shelving, low cabinet with doors,
   low cabinet with a full-width drawer on top, TV unit with one drawer, dresser with three drawers), and drawers that
   pull all the way out in 3D when the cabinet is opened (2D / DXF / cut list stay closed). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { read, markerBlock, mcpClient } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const serverJs = read('mcp/server.js').replace(/\r\n/g, '\n');
const lineOf = (src, re) => { const m = src.match(re); assert.ok(m, 'missing ' + re); return m[0]; };
const catCab = src => lineOf(src, /^const CAT_CAB = .*$/m);
const cabDef = src => lineOf(src, /^const cabDefault = .*$/m);
// eslint-disable-next-line no-new-func
const E = new Function(markerBlock(appJs, 'PARTS-ENGINE') + markerBlock(appJs, 'CAB-PARAM') + '\n' + catCab(appJs) + '\n' + cabDef(appJs)
  + '\nreturn { CAB_SPEC2, CAB_BOX, cleanCab, cabLayout, cabBoards, cabParts, cabSync, cabNew, validateParts, CAT_CAB, cabDefault };')();
const S = E.CAB_SPEC2;
const arr = (src, name) => { const m = src.match(new RegExp('^const ' + name + ' = (\\[.*\\]);', 'm')); assert.ok(m, name); return JSON.parse(m[1].replace(/'/g, '"')); };
const appCards = () => [...appJs.matchAll(/^  \['(\w+)', (\d+), '[^']*', (\d+), (\d+), (\d+), '[^']*', '\w+', '#\w+', '([^']*)'\],/gm)].map(m => ({ id: m[1], cat: +m[2], w: +m[3], d: +m[4], h: +m[5], en: m[6] }));
const serverCards = () => [...serverJs.matchAll(/^  \{ id: '(\w+)', cat: (\d+), name: '[^']*', en: '([^']*)', w: (\d+), d: (\d+), h: (\d+),/gm)].map(m => ({ id: m[1], cat: +m[2], w: +m[4], d: +m[5], h: +m[6], en: m[3] }));
const SYS = { sysWard: [90, 60, 250], sysWardD: [90, 60, 250], sysEntry: [45, 40, 250], sysWall: [80, 35, 70], sysOpen: [100, 35, 210], sysLow: [90, 40, 100], sysLowD: [90, 40, 100], sysTV: [90, 40, 50], sysDresser: [90, 50, 100] }; // outside height: carcass + 10 cm feet and kick board
const card = id => { const [w, d, h] = SYS[id]; return { w, d, h, color: '#b08968', cab: E.cabDefault(id) }; };

test('catalogue: a 系統櫃 category at the end holds the nine parametric cards, and only those', () => {
  const tr = arr(appJs, 'CATS'), en = arr(appJs, 'CATS_EN'), sv = arr(serverJs, 'CATS');
  assert.strictEqual(tr.length, 8); assert.strictEqual(en[7], 'System cabinets'); assert.deepStrictEqual(sv, en, 'server categories = app categories');
  const cards = appCards(), sys = cards.filter(c => c.cat === 7);
  assert.deepStrictEqual(sys.map(c => c.id), Object.keys(SYS), 'the nine cards, wardrobes first');
  for (const c of sys) assert.deepStrictEqual([c.w, c.d, c.h], SYS[c.id], c.id + ' default size');
  assert.strictEqual(cards.filter(c => c.id === 'sysWard').length, 1, 'the wardrobe is not also left in Bedroom');
  for (const id of ['wardrobe', 'dresser', 'tv', 'cabU', 'shelf']) assert.ok(cards.find(c => c.id === id && c.cat !== 7), 'the old ' + id + ' stays where it was');
  assert.deepStrictEqual(Object.keys(E.CAT_CAB), Object.keys(SYS), 'every card in the category is parametric');
  assert.deepStrictEqual(serverCards().filter(c => c.cat === 7), sys, 'MCP catalogue = app catalogue');
  assert.strictEqual(catCab(serverJs), catCab(appJs), 'CAT_CAB is the same in both files');
  assert.strictEqual(cabDef(serverJs), cabDef(appJs));
  for (const src of [appJs, serverJs]) assert.match(src, /const CAT_ELEV = \{ sysWall: 145,/, 'wall cabinet 145 cm up');
  assert.deepStrictEqual(Object.keys(SYS).map(id => E.cabLayout(card(id)).cH), [2400, 2400, 2400, 700, 2000, 900, 900, 400, 900], 'carcass heights: the feet come on top');
  const zh = read('i18n-zh.js');
  assert.ok(zh.includes('"System Wardrobe (two rods)": "雙桿衣櫃"') && zh.includes('"System Wardrobe (drawers)": "抽屜衣櫃"'));
  for (const s of ['System cabinets', ...sys.map(c => c.en)]) assert.ok(zh.includes(JSON.stringify(s) + ':'), 'zh entry for ' + s);
});

test('wardrobe card: two fixed shelves (hat + middle), two equal hanging zones, each rod 5 cm under its shelf', () => {
  const o = card('sysWard'), Y = E.cabLayout(o), q = Y.bays[0];
  assert.strictEqual(Y.n, 1); assert.strictEqual(q.t, 'hang'); assert.strictEqual(q.nr, 2); assert.strictEqual(q.door, 2);
  const zb = Y.K + S.t, lower = q.fix[0] - zb, upper = q.hat - (q.fix[0] + S.shelf);
  assert.ok(Math.abs(lower - upper) < 1e-6 && lower > 900, 'two equal zones of ≈ 98 cm (' + lower + ')');
  assert.strictEqual(q.hat, 2500 - S.t - S.hat - S.shelf, 'hat shelf stays 35 cm under the top');
  assert.deepStrictEqual(q.rods, [q.hat - 50, q.fix[0] - 50], 'rods 50 mm under each fixed shelf');
  const B = E.cabBoards(o);
  assert.strictEqual(B.filter(b => b.kind === 'hat').length, 2); assert.strictEqual(B.filter(b => b.kind === 'rod').length, 2);
  assert.strictEqual(B.filter(b => b.kind === 'shelf').length, 0, 'no adjustable shelves in a hanging bay');
  o.w = 180; const Y2 = E.cabLayout(o);
  assert.deepStrictEqual(Y2.bays.map(b => b.t + (b.nr || '')), ['hang2', 'shelf'], 'widened: the second bay is a plain shelf bay, the first keeps its two rods');
});

test('the other cards: wall cabinet, open shelving, two low cabinets, TV unit, dresser', () => {
  let Y = E.cabLayout(card('sysWall'));
  assert.strictEqual(Y.K, 0, 'wall cabinet: no kick board'); assert.strictEqual(Y.bays[0].door, 2); assert.strictEqual(Y.bays[0].ns, 1);
  Y = E.cabLayout(card('sysOpen'));
  assert.strictEqual(Y.bays[0].fronts.length, 0, 'open: no doors'); assert.strictEqual(Y.bays[0].ns, 5); assert.strictEqual(Y.K, S.kick);
  Y = E.cabLayout(card('sysLow'));
  assert.deepStrictEqual(Y.bays[0].fronts.map(f => f.kind), ['door', 'door']); assert.strictEqual(Y.bays[0].ns, 1);
  const lo = card('sysLowD'); Y = E.cabLayout(lo); const q = Y.bays[0];
  const dr = q.fronts.filter(f => f.kind === 'drawer'), dd = q.fronts.filter(f => f.kind === 'door');
  assert.strictEqual(dr.length, 1, 'one drawer'); assert.strictEqual(dd.length, 2, 'two doors');
  assert.ok(Math.abs(dr[0].z1 - dr[0].z0 - 300) < 1e-6, 'drawer front 30 cm high'); assert.strictEqual(dr[0].z1, 1000, 'drawer at the top');
  assert.strictEqual(dr[0].x0, dd[0].x0); assert.strictEqual(dr[0].x1, dd[1].x1, 'drawer is the full width of the doors');
  assert.ok(dd.every(f => f.z0 === Y.K && Math.abs(dr[0].z0 - f.z1 - S.finger) < 1e-6), 'doors below, the 2 cm finger gap under the drawer');
  const div = E.cabBoards(lo).find(b => b.kind === 'divider');
  assert.ok(div && div.z0 === dd[0].z1 && q.shelves.every(z => z + S.shelf < div.z0), 'fixed board under the drawer, shelves below it');
  assert.strictEqual(q.ns, 1, 'one shelf under the drawer');
  Y = E.cabLayout(card('sysTV'));
  assert.deepStrictEqual(Y.bays[0].fronts.map(f => f.kind), ['drawer'], 'TV unit: one drawer, no doors');
  Y = E.cabLayout(card('sysDresser'));
  assert.strictEqual(Y.bays[0].fronts.filter(f => f.kind === 'drawer').length, 3, 'dresser, carcass 90 high: 3 drawers');
});

test('cleanCab: nr only for hanging bays (1 or 2), dtop only for drawer bays; junk is dropped', () => {
  const c = E.cleanCab({ cab: { bays: [{ t: 'hang', nr: 2 }, { t: 'shelf', nr: 2, dtop: true }, { t: 'drawer', dtop: true }, { t: 'hang', nr: 'x' }, { t: 'hang', nr: 1 }, { t: 'hang', nr: 7 }, { t: 'drawer', dtop: 'yes' }] } }).cab;
  assert.deepStrictEqual(c.bays, [{ t: 'hang', nr: 2 }, { t: 'shelf' }, { t: 'drawer', dtop: true }, { t: 'hang' }, { t: 'hang' }, { t: 'hang', nr: 2 }, { t: 'drawer' }], 'nr 7 is held to 2');
  const o = { w: 90, d: 60, h: 240, cab: { v: 1, bays: [] } };
  assert.strictEqual(E.cabLayout(o).bays[0].nr, 1, 'a plain hanging bay of a saved cabinet keeps one rod');
  assert.strictEqual(E.cabBoards(o).filter(b => b.kind === 'rod').length, 1);
});

test('open: drawers pull all the way out with a box behind each front; closed boards and cut sizes do not change', () => {
  for (const id of ['sysDresser', 'sysLowD', 'sysTV']) {
    const o = card(id); E.cabSync(o);
    const closed = E.cabBoards(o), open = E.cabBoards(o, true);
    assert.ok(!closed.some(b => b.kind === 'box'), id + ': no drawer boxes when closed');
    const fc = closed.filter(b => b.kind === 'drawer'), fo = open.filter(b => b.kind === 'drawer');
    assert.strictEqual(fo.length, fc.length); assert.strictEqual(open.filter(b => b.kind === 'box').length, 4 * fc.length, id + ': sides, back and bottom per drawer');
    const Y = E.cabLayout(o), yf = -Y.D / 2 + Y.cD, ys = -Y.D / 2 + S.backIn + S.back, bd = Math.floor((yf - ys - E.CAB_BOX.back) / 50) * 50;
    fo.forEach((f, k) => {
      assert.ok(Math.abs(f.y0 - fc[k].y0 - bd) < 1e-6, id + ': front moved out by the full box depth (' + bd + ' mm)');
      assert.deepStrictEqual([f.L, f.B, f.T, f.z0, f.z1, f.x0, f.x1], [fc[k].L, fc[k].B, fc[k].T, fc[k].z0, fc[k].z1, fc[k].x0, fc[k].x1], id + ': same front, same cut size');
    });
    for (const b of open.filter(x => x.kind === 'box')) assert.ok(b.y0 >= yf - 1e-6 && b.x0 >= -Y.W / 2 && b.x1 <= Y.W / 2, id + ': box outside the carcass front, inside the width');
    const v = E.validateParts(Object.assign({}, o, { parts: E.cabParts(o, true).parts }));
    assert.ok(v.errors.every(m => /(door|drawer|box) .*sticks out/.test(m)), id + ': open parts only reach past the front: ' + v.errors.join('; '));
  }
  const w = card('sysWard'); w.w = 180; w.cab.n = 2; w.cab.bays.push({ t: 'drawer' }); E.cabSync(w);
  assert.ok(E.cabBoards(w, true).some(b => b.kind === 'box') && E.cabBoards(w, true).filter(b => b.kind === 'door').every(b => b.x1 - b.x0 === S.t), 'doors and drawers open together');
});

test('app wiring: cards start with their own cab, panel controls, open button for drawer-only cabinets, zh texts', () => {
  assert.match(appJs, /if \(CAT_CAB\[def\.id\] && o\.cab == null\) o\.cab = cabDefault\(def\.id\);/);
  assert.match(appJs, /o\.cab = cabDefault\('sysWard'\)/, 'an old system wardrobe becomes parametric with the card layout');
  assert.match(appJs, /data-p="nr"/); assert.match(appJs, /data-p="dtop"/);
  assert.match(appJs, /else if \(p === 'nr'\)/); assert.match(appJs, /else if \(p === 'dtop'\)/);
  assert.match(appJs, /const cabHasDoors = o => [^\n]*q\.fronts\.length > 0/, 'drawer-only cabinets can be opened too');
  const zh = read('i18n-zh.js');
  for (const s of ['Hanging rods', 'Drawers on top', 'Open the drawers', 'Close the drawers', 'Drawers opened', 'Drawers closed']) assert.ok(zh.includes(JSON.stringify(s) + ':'), 'zh entry for ' + s);
});

test('MCP: each system card starts with its own layout; the wall cabinet is 145 cm up with no kick board', async () => {
  const c = mcpClient();
  try {
    await c.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    await c.tool('new_project', { name: 'Cards' });
    const ids = {};
    for (const id of Object.keys(SYS)) {
      const r = await c.tool('add_furniture', { catalogId: id, x: 100, y: 100 });
      assert.ok(!r.err, r.text); assert.match(r.text, /parametric cabinet/);
      ids[id] = r.text.match(/ ([a-z0-9]{6,}) \(/)[1];
    }
    const furn = JSON.parse((await c.tool('get_project')).text).floors[0].furn, get = id => furn.find(o => o.id === ids[id]);
    for (const id of Object.keys(SYS)) assert.deepStrictEqual(get(id).cab, E.cabDefault(id), id);
    assert.strictEqual(get('sysWall').elev, 145);
    assert.strictEqual(get('sysWard').parts.filter(p => p.name.startsWith('rod')).length, 2);
    assert.ok(get('sysLowD').cab.bays[0].dtop);
  } finally { c.stop(); }
});
