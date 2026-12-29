/* 玄關高櫃 (Gary, 2026-12-29): a bay in sections from the top down: upper door 80, open, drawer 20, lower door 60 cm.
   Every section has its own height and position; the automatic one takes the difference, the total never changes. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { read, markerBlock, mcpClient } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const line = re => { const m = appJs.match(re); assert.ok(m, 'missing ' + re); return m[0]; };
// eslint-disable-next-line no-new-func
const E = new Function(markerBlock(appJs, 'PARTS-ENGINE') + markerBlock(appJs, 'CAB-PARAM') + '\n' + line(/^const CAT_CAB = .*$/m) + '\n' + line(/^const cabDefault = .*$/m)
  + '\nreturn { cleanCab, cabLayout, cabBoards, cabParts, cabSync, cabSegMove, cabDefault, validateParts };')();
const r1 = v => Math.round(v * 10) / 10;
const cab = (segs, w = 45, h = 240, bay) => ({ w, d: 40, h, color: '#b08968', cab: { v: 2, bays: [Object.assign({ t: 'seg', segs }, bay)] } });
const entry = () => ({ w: 45, d: 40, h: 250, color: '#b08968', cab: E.cabDefault('sysEntry') });
const secs = o => E.cabLayout(o).bays[0].segs.list.map(g => [g.k, r1(g.h), r1(g.z0)]);
const DEF = [['door', 800, 1700], ['open', 800, 900], ['drawer', 200, 700], ['door', 600, 100]];

test('the card: heights and positions, doors hinged on the right, fixed boards behind the fronts', () => {
  const o = entry(), q = E.cabLayout(o).bays[0];
  assert.deepStrictEqual(secs(o), DEF);
  assert.deepStrictEqual(q.fronts.map(f => [f.kind, f.hinge, r1(f.x1 - f.x0), r1(f.z0), r1(f.z1)]), [['door', 'R', 450, 1700, 2500], ['drawer', undefined, 450, 700, 900], ['door', 'R', 450, 100, 697]], '3 mm between drawer and lower door, off the door');
  assert.deepStrictEqual(q.segs.divs, [1700, 882, 697]);
  const op = q.segs.list[1]; assert.deepStrictEqual([op.lo, op.hi], [900, 1700], 'the open height is clear height');
  assert.deepStrictEqual(q.segs.list.map(g => g.ns), [1, 1, 0, 1], 'shelves every ≈ 35 cm');
  E.cabSync(o); const v = E.validateParts(o); assert.ok(v.ok, v.errors.join('; ')); assert.strictEqual(o.parts.filter(p => p.name === 'divider 1').length, 3);
  const box = E.cabBoards(o, true).filter(b => b.kind === 'box'); assert.ok(box.length === 4 && box.every(b => b.z0 >= 715 && b.z1 <= 882), 'the open drawer box runs between its boards');
});

test('heights: the automatic section takes the difference, also when the cabinet changes', () => {
  const o = entry(); o.cab.bays[0].segs[0].h = 1000; assert.deepStrictEqual(secs(o).map(s => s[1]), [1000, 600, 200, 600]);
  o.h = 230; assert.deepStrictEqual(secs(o).map(s => s[1]), [1000, 400, 200, 600]);
  const two = cab([{ k: 'door' }, { k: 'open' }, { k: 'door', h: 700 }]); assert.deepStrictEqual(secs(two).map(s => s[1]), [800, 800, 700], 'two automatic ones share it');
  const over = cab([{ k: 'door', h: 1200 }, { k: 'open' }, { k: 'drawer', h: 600 }, { k: 'door', h: 600 }]), q = E.cabLayout(over).bays[0];
  assert.ok(q.over === 180 && q.segs.need === 2480 && q.segs.room === 2300); assert.ok(Math.abs(q.segs.list[3].z0 - 100) < 1e-6, 'drawn smaller, still inside');
  assert.deepStrictEqual(over.cab.bays[0].segs.map(s => s.h), [1200, undefined, 600, 600], 'the typed numbers stay');
  const under = E.cabLayout(cab([{ k: 'door', h: 800 }, { k: 'drawer', h: 200 }, { k: 'door', h: 600 }])).bays[0];
  assert.strictEqual(under.under, 700); assert.deepStrictEqual([under.segs.list[0].i, under.segs.list[0].z0], [-1, 1700], 'the strip at the top stays open');
});

test('position: moving a section, its neighbours give way, never under 8 cm', () => {
  const mv = (m, z, o = entry()) => { E.cabSync(o); E.cabSegMove(o.cab.bays[0], E.cabLayout(o).bays[0].segs, m, z); return secs(o); };
  assert.deepStrictEqual(mv(2, 900), [['door', 800, 1700], ['open', 600, 1100], ['drawer', 200, 900], ['door', 800, 100]], 'drawer up: lower door higher, open section smaller');
  assert.deepStrictEqual(mv(0, 1500), [['door', 1000, 1500], ['open', 600, 900], ['drawer', 200, 700], ['door', 600, 100]], 'the top door reaches the top, so it gets higher');
  assert.deepStrictEqual(mv(2, 5000)[1], ['open', 80, 1620]); assert.deepStrictEqual(mv(2, 0)[3], ['door', 80, 100]);
  assert.deepStrictEqual(mv(3, 500), DEF, 'the lowest one stands on the kick board');
  const full = cab([{ k: 'door', h: 1500 }, { k: 'drawer', h: 200 }, { k: 'door', h: 600 }]);
  assert.deepStrictEqual(mv(1, 800, full).map(s => s[1]), [1400, 200, 700], 'no automatic section: the one above gives way');
});

test('gaps: finger gap only where the drawer needs it; no board between two drawers', () => {
  const f = segs => E.cabLayout(cab(segs)).bays[0];
  let q = f([{ k: 'door' }, { k: 'drawer', h: 200 }, { k: 'door', h: 600 }]);
  assert.deepStrictEqual(q.fronts.map(x => [r1(x.z0), r1(x.z1)]), [[920, 2400], [700, 900], [100, 697]], 'doors on both sides: 2 cm above the drawer');
  q = f([{ k: 'open' }, { k: 'drawer', h: 200 }, { k: 'drawer', h: 200 }, { k: 'door', h: 600 }]);
  assert.deepStrictEqual(q.fronts.map(x => [r1(x.z0), r1(x.z1)]), [[920, 1120], [700, 900], [100, 697]]); assert.strictEqual(q.segs.divs.length, 2);
});

test('hinge per section, two doors over 45 cm, wider cabinets repeat the sections', () => {
  const o = entry(); delete o.cab.bays[0].segs[3].hg;
  assert.deepStrictEqual(E.cabLayout(o).bays[0].fronts.filter(f => f.kind === 'door').map(f => f.hinge), ['R', 'L']);
  o.w = 60; assert.deepStrictEqual(E.cabLayout(o).bays[0].fronts.filter(f => f.kind === 'door').map(f => f.hinge), ['L', 'R', 'L', 'R']);
  o.w = 135; const Y = E.cabLayout(o); assert.deepStrictEqual(Y.bays.map(q => [q.t, q.fronts.map(f => f.hinge || '-').join('')]), [['seg', 'LR-LR'], ['seg', 'R-R']], 'three doors: the pair, then the single door');
});

test('cleanCab: sections held to their limits, default sections, not in a saved (v 1) cabinet', () => {
  const b = (s, v = 2, h = 240) => E.cleanCab({ h, cab: { v, bays: [s] } }).cab.bays[0];
  assert.deepStrictEqual(b({ t: 'seg', segs: [{ k: 'x', h: 5, junk: 1 }, { k: 'drawer', h: '200', ns: 3, hg: 'R' }, { k: 'door', hg: 'R', ns: 2 }] }).segs, [{ k: 'open', h: 80 }, { k: 'drawer', h: 200 }, { k: 'door', hg: 'R', ns: 2 }]);
  assert.strictEqual(b({ t: 'seg' }).segs.length, 4); assert.deepStrictEqual(b({ t: 'seg' }, 2, 90).segs.map(s => s.k), ['open', 'drawer', 'door']);
  assert.ok(E.cabLayout(E.cabSync(cab(undefined, 45, 90))).bays[0].over === 0, 'the default fits a low cabinet too');
  assert.deepStrictEqual(b({ t: 'seg' }, 1), { t: 'shelf' });
});

test('app wiring and zh name', () => {
  assert.match(appJs, /\['sk', 'sh', 'sz', 'sg', 'sn'\]\.includes\(p\)/); assert.match(appJs, /if \(a === 'cabseg'\) \{/); assert.match(appJs, /if \(q\.segs\) h \+= segHtml\(q, b\);/);
  assert.match(read('i18n-zh.js'), /"System Entry Cabinet": "玄關高櫃"/);
});

test('MCP: the entry cabinet and its sections', async () => {
  const c = mcpClient();
  try {
    await c.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    await c.tool('new_project', { name: 'Entry' });
    let r = await c.tool('add_furniture', { catalogId: 'sysEntry', x: 100, y: 100 }); assert.ok(!r.err, r.text);
    const get = async () => JSON.parse((await c.tool('get_project')).text).floors[0].furn[0], o = await get();
    assert.strictEqual(o.parts.filter(p => p.name.startsWith('door')).length, 2);
    r = await c.tool('update_object', { id: o.id, props: { cab: { bays: [{ t: 'seg', segs: [{ k: 'door', h: 900 }, { k: 'open' }, { k: 'drawer', h: 250 }, { k: 'door', h: 600 }] }] } } }); assert.ok(!r.err, r.text);
    assert.strictEqual((await get()).parts.find(p => p.name === 'drawer 1').h, 25);
  } finally { c.stop(); }
});
