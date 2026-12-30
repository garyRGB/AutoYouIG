/* Parametric system cabinets (CAB-PARAM): the shared block, Gary's build rules (boards 18 / back 8 in a groove
   20 from the back / shelves 25, depth includes the doors, 3 mm door gaps, 10 cm kick board), the auto layout
   (bays ≤ 1000, doors ≤ 500, drawer fronts ≈ 250, shelves every ≈ 350), locked values, the app wiring and MCP.
   The layout numbers here are the v 1 rules of saved cabinets; tests/cabinet-rules.test.js has the v 2 ones (2026-12-29). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { read, markerBlock, mcpClient } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const serverJs = read('mcp/server.js').replace(/\r\n/g, '\n');
// eslint-disable-next-line no-new-func
const E = new Function(markerBlock(appJs, 'PARTS-ENGINE') + markerBlock(appJs, 'CAB-PARAM')
  + '\nreturn { CAB_SPEC, CAB_TYPES, PARTS_MAX, cleanCab, cabLayout, cabBoards, cabParts, cabSync, cabNew, validateParts };')();
const cab = (w, d, h, c) => ({ w, d, h, color: '#b08968', cab: c || { v: 1, bays: [] } });
const doorWidths = Y => Y.bays.flatMap(q => q.fronts.filter(f => f.kind === 'door').map(f => Math.round((f.x1 - f.x0) * 100) / 100));

test('the CAB-PARAM block is identical in app.js and mcp/server.js', () => {
  assert.strictEqual(markerBlock(serverJs, 'CAB-PARAM'), markerBlock(appJs, 'CAB-PARAM'), 'copy the CAB-PARAM block from app.js to mcp/server.js');
});

test('auto layout: bays ≤ 1000 mm split equally, doors ≤ 500 mm with 3 mm gaps', () => {
  for (const [w, n, bw, doors, dw] of [[240, 3, 800, 6, 397.5], [300, 3, 1000, 6, 497.5], [180, 2, 900, 4, 447.75], [90, 1, 900, 2, 448.5], [45, 1, 450, 1, 450]]) {
    const Y = E.cabLayout(cab(w, 60, 240));
    assert.strictEqual(Y.n, n, w + ' cm → bays');
    assert.ok(Y.bays.every(q => Math.abs(q.w - bw) < 1e-6), w + ' cm → bay width ' + bw);
    const ds = doorWidths(Y);
    assert.strictEqual(ds.length, doors, w + ' cm → doors');
    assert.ok(ds.every(x => Math.abs(x - dw) < 0.01), w + ' cm → door width ' + dw + ' (got ' + ds + ')');
    assert.ok(ds.every(x => x <= E.CAB_SPEC.doorMax), 'no door wider than 500 mm');
  }
});

test('build rules: carcass height and depth, side panel, back panel set in, shelves, kick board', () => {
  const o = cab(240, 60, 240), Y = E.cabLayout(o), B = E.cabBoards(o);
  assert.strictEqual(Y.cH, 2300, 'carcass = 2400 − 100 kick board');
  assert.strictEqual(Y.cD, 580, 'carcass depth = 600 − 18 door − 2 gap');
  const side = B.find(b => b.kind === 'side');
  assert.deepStrictEqual([side.L, side.B, side.T], [2300, 580, 18], 'side panel 2300 × 580 × 18');
  const back = B.find(b => b.kind === 'back');
  assert.strictEqual(back.T, 8); assert.strictEqual(back.y0 - (-300), 20, 'back panel 20 mm in from the back');
  const shelf = B.find(b => b.kind === 'shelf');
  assert.strictEqual(shelf.T, 25); assert.strictEqual(shelf.B, 552, 'shelf depth = 580 − 28 (back + channel)');
  const kick = B.find(b => b.kind === 'kick');
  assert.deepStrictEqual([kick.L, kick.B, kick.T, kick.z0], [2400, 100, 18, 0], 'one 100 mm kick board along the front');
  const door = B.find(b => b.kind === 'door');
  assert.deepStrictEqual([door.z0, door.z1, door.y0 - (-300 + 580)], [100, 2400, 2], 'doors cover the carcass, 2 mm off it');
});

test('bay types: hanging rod, drawers with doors above, shelves every ≈ 350 mm, open bay', () => {
  const o = cab(240, 60, 240, { v: 1, bays: [{ t: 'hang' }, { t: 'drawer' }, { t: 'shelf' }] }), Y = E.cabLayout(o);
  assert.ok(Y.bays[0].hat > 0 && Y.bays[0].rodZ < Y.bays[0].hat, 'hanging bay: hat shelf with a rod under it');
  const d = Y.bays[1];
  assert.strictEqual(d.dz, 750); assert.strictEqual(d.nd, 3, '750 ÷ 250 → 3 drawers');
  assert.strictEqual(d.fronts.filter(f => f.kind === 'drawer').length, 3);
  assert.strictEqual(d.fronts.filter(f => f.kind === 'door').length, 2);
  assert.strictEqual(d.fronts.find(f => f.kind === 'door').z1 - d.fronts.find(f => f.kind === 'door').z0, 1550, 'upper door 1550');
  assert.strictEqual(d.ns, 3, 'shelves above the drawers');
  assert.strictEqual(Y.bays[2].ns, 5, '2264 ÷ 350 → 6 spaces → 5 shelves');
  const op = E.cabLayout(cab(80, 40, 200, { v: 1, bays: [{ t: 'open' }] })).bays[0];
  assert.strictEqual(op.fronts.length, 0, 'open bay: no doors');
  assert.ok(op.ns > 0);
});

test('locked values survive a resize; automatic ones follow it', () => {
  const o = cab(240, 60, 240, { v: 1, n: 2, bays: [{ t: 'shelf', ns: 8, door: 3 }] });
  for (const w of [240, 160, 300]) {
    o.w = w; const Y = E.cabLayout(o);
    assert.strictEqual(Y.n, 2, 'bay count locked');
    assert.strictEqual(Y.bays[0].ns, 8, 'shelf count locked');
    assert.strictEqual(Y.bays[0].door, 3, 'door count locked');
  }
  o.w = 300; assert.strictEqual(E.cabLayout(o).bays[1].door, 3, 'second bay 1500 mm wide → 3 doors of ≤ 500');
  o.w = 100; assert.strictEqual(E.cabLayout(o).bays[1].door, 1, 'second bay 500 mm wide → 1 door');
});

test('cleanCab: lenient with bad input; unknown fields dropped, numbers clamped', () => {
  assert.deepStrictEqual(E.cleanCab({ cab: 'x' }).cab, { v: 1, bays: [] });
  const o = E.cleanCab({ cab: { n: 99, bays: [null, { t: 'warp', door: 9, ns: -1, nd: 'x', dz: 50, junk: 1 }, { t: 'drawer', nd: '4' }] } });
  assert.strictEqual(o.cab.n, 12);
  assert.deepStrictEqual(o.cab.bays, [{ t: 'shelf' }, { t: 'shelf', door: 4, ns: 0, dz: 200 }, { t: 'drawer', nd: 4 }]);
  const plain = { w: 80, d: 40, h: 70 };
  assert.deepStrictEqual(E.cabSync(Object.assign({}, plain)), plain, 'no cab field → untouched');
});

test('cabSync: parts are the real boards at the item size (no stretching), valid, at most 64', () => {
  const o = E.cabSync(cab(240, 60, 240));
  assert.deepStrictEqual(o.pbase, { w: 240, d: 60, h: 240 });
  const v = E.validateParts(o);
  assert.ok(v.ok, JSON.stringify(v.errors));
  assert.ok(o.parts.some(p => p.name === 'side 1' && p.w === 1.8 && p.d === 58 && p.h === 230));
  assert.ok(o.parts.some(p => p.type === 'cyl' && p.axis === 'x'), 'hanging rod');
  const big = cab(600, 60, 240), r = E.cabParts(big);
  assert.ok(r.parts.length <= E.PARTS_MAX);
  assert.ok(r.dropped > 0 && !r.parts.some(p => p.name.startsWith('back')), 'over 64: backs left out of 3D first');
  assert.ok(r.parts.some(p => p.name.startsWith('door')), 'doors stay');
});

test('app wiring: catalogue, commit, panel, studio confirm, presets, dresser drawers every 30 cm', () => {
  assert.match(appJs, /const CAT_CAB = \{ sysWard: \{ bays: \[\{ t: 'hang' \}\] \}/);
  assert.match(appJs, /if \(CAT_CAB\[def\.id\] && o\.cab == null\) o\.cab = cabDefault\(def\.id\);/);
  assert.match(appJs, /for \(const o of fl\.furn\) if \(o\.cab \|\| o\.board\) cabSync\(o\);[^\n]*\n  const s = JSON\.stringify\(P\);/, 'commit reworks cabinets before the snapshot');
  assert.match(appJs, /if \(o\.cab && n === 1\) h \+= cabPanelHtml\(o\);/);
  assert.match(appJs, /if \(k === 'cab'\) \{/);
  assert.match(appJs, /if \(a === 'cabauto' \|\| a === 'cabon'\)/);
  assert.match(appJs, /if \(o\.cab\) \{ \/\/ stüdyo[^\n]*\n\s+askConfirm\(/, 'studio asks before leaving parametric mode');
  assert.match(appJs, /PRESET_FURN_EXTRA = \[[^\]]*'cab'/);
  assert.match(appJs, /n\.classList\.contains\('cabp'\)/, 'the cabinet panel stays out of “More settings”');
  assert.match(appJs, /const nd = Math\.max\(2, Math\.round\(h \/ 30\)\);/);
  assert.match(appJs, /cleanParts\(o\); cabSync\(o\); cleanRoof\(o\);/, 'loading a project reworks cabinets');
  assert.match(serverJs, /cleanParts\(o\); cabSync\(o\); cleanRoof\(o\);/);
});

test('MCP: add_furniture sysWard is a parametric cabinet; update_object reworks and locks; own parts end it', async () => {
  const c = mcpClient();
  try {
    await c.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    await c.tool('new_project', { name: 'Cabinet' });
    let r = await c.tool('add_furniture', { catalogId: 'sysWard', x: 100, y: 100, w: 240 });
    assert.ok(!r.err, r.text); assert.match(r.text, /parametric cabinet: 2 bodies, 4 bays, \d+ parts/);
    const id = r.text.match(/ ([a-z0-9]{6,}) \(/)[1];
    const get = async () => JSON.parse((await c.tool('get_project')).text).floors[0].furn.find(o => o.id === id);
    let o = await get();
    assert.deepStrictEqual(o.cab, { v: 2, bays: [{ t: 'hang' }] }, 'a new cabinet uses the v 2 rules');
    assert.strictEqual(o.parts.filter(p => p.name === 'rod 1').length, 2, 'the wardrobe card starts with two hanging rods');
    assert.deepStrictEqual(o.pbase, { w: 240, d: 60, h: 250 });
    r = await c.tool('update_object', { id, props: { w: 180, cab: { v: 1, bays: [{ t: 'hang' }, { t: 'drawer', nd: 4 }] } } });
    assert.ok(!r.err, r.text);
    o = await get();
    assert.strictEqual(o.pbase.w, 180);
    assert.strictEqual(o.parts.filter(p => p.name === 'drawer 2').length, 4, 'locked drawer count');
    r = await c.tool('add_furniture', { catalogId: 'sysWard', x: 400, y: 100, cab: { n: 1, bays: [{ t: 'open', ns: 6 }] } });
    assert.ok(!r.err, r.text); assert.match(r.text, /1 bays/);
    r = await c.tool('update_object', { id, props: { parts: [{ type: 'box', w: 10, d: 10, h: 10 }] } });
    o = await get();
    assert.ok(!('cab' in o) && o.parts.length === 1, 'own parts end the parametric cabinet');
  } finally { c.stop(); }
});
