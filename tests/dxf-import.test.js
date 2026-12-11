/* DXF importer tests: block parity, decoder, string/MTEXT/bulge/OCS helpers,
   unit guessing, wall pairing & merging, plan.dxf fixture and the MCP tool (app wiring: the smoke check). */
'use strict';
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { ROOT, read, markerBlock, mcpClient, fnSrcOf, constLineOf } = require('./helpers/repo');

const appJs = read('app.js').replace(/\r\n/g, '\n');
const serverJs = read('mcp/server.js').replace(/\r\n/g, '\n');

const api = new Function(
  markerBlock(appJs, 'IFC-IMPORT') + '\n' + markerBlock(appJs, 'DXF-IMPORT') +
  '\n;return { dxfToProject, dxfDecode, dxfRecords, dxfStr, dxfMtext, dxfBulgePts, dxfSpline, dxfOcs, dxfPairWalls, dxfMergeWalls, DXF_ACI, dxfInk, ifcJoinWalls, ifcRooms, dxfCadDiff, dxfCadSig, dxfCadRebase, DXF_CAD_KINDS };'
)();

const miniCatalog = {
  bed1: { id: 'bed1', name: 'Tek Yatak', en: 'Single Bed', w: 90, d: 200, h: 50, icon: '🛏', k: 'bed', color: '#a5b4fc' },
  bed2: { id: 'bed2', name: 'Çift Yatak', en: 'Double Bed', w: 160, d: 200, h: 50, icon: '🛏', k: 'bed', color: '#818cf8' },
  chair: { id: 'chair', name: 'Sandalye', en: 'Chair', w: 45, d: 45, h: 80, icon: '🪑', k: 'rect', color: '#fcd34d' },
};

function makeUid() {
  let n = 0;
  return () => 'id' + (++n);
}

/** Build ASCII DXF text from group-code pairs for synthetic test cases. */
function dxf(entities = [], { header = [], layers = [], blocks = [] } = {}) {
  const out = [];
  const g = (...kv) => {
    for (let i = 0; i < kv.length; i += 2) out.push(String(kv[i]), String(kv[i + 1]));
  };
  g(0, 'SECTION', 2, 'HEADER', ...header, 0, 'ENDSEC');
  if (layers.length) {
    g(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, layers.length);
    for (const l of layers) g(...l);
    g(0, 'ENDTAB', 0, 'ENDSEC');
  }
  if (blocks.length) {
    g(0, 'SECTION', 2, 'BLOCKS');
    for (const b of blocks) {
      g(0, 'BLOCK', 8, '0', 2, b.name, 70, 0, 10, b.bx || 0, 20, b.by || 0, 30, 0, 3, b.name);
      for (const e of b.entities || []) g(...e);
      g(0, 'ENDBLK', 8, '0');
    }
    g(0, 'ENDSEC');
  }
  g(0, 'SECTION', 2, 'ENTITIES');
  for (const e of entities) g(...e);
  g(0, 'ENDSEC', 0, 'EOF');
  return out.join('\n');
}

test('1: DXF-IMPORT block is identical in app.js and mcp/server.js', () => {
  assert.strictEqual(
    markerBlock(serverJs, 'DXF-IMPORT'),
    markerBlock(appJs, 'DXF-IMPORT'),
    'copy the DXF-IMPORT block from app.js to mcp/server.js'
  );
});

test('2: plan.dxf fixture: stats, walls, ops, room, furniture, texts, dims, drafts, layers, paper space', () => {
  const bytes = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'plan.dxf'));
  const text = api.dxfDecode(bytes);
  const { project, stats } = api.dxfToProject(text, { uid: makeUid(), catalog: miniCatalog });
  const f = project.floors[0];

  assert.strictEqual(stats.units, 'mm');
  assert.strictEqual(stats.unitsGuessed, false);
  assert.strictEqual(stats.version, 'AC1015');

  // 6 walls: one with t 10, MLINE wall length 300 t 20
  assert.strictEqual(f.walls.length, 6);
  assert.ok(f.walls.some(w => w.t === 10), 'wall with t 10');
  const wallLen = w => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  assert.ok(
    f.walls.some(w => w.t === 20 && Math.abs(wallLen(w) - 300) < 0.5),
    'MLINE wall length 300, t 20'
  );

  // 3 ops: one window (w 120, sill 90), one arc door (w 90, type door) and one block door (w 90)
  assert.strictEqual(f.ops.length, 3);
  const win = f.ops.find(o => o.type === 'window');
  assert.ok(win, 'window op present');
  assert.strictEqual(win.w, 120);
  assert.strictEqual(win.sill, 90);
  const doors = f.ops.filter(o => o.type === 'door');
  assert.strictEqual(doors.length, 2, 'two door ops (arc door and block door)');
  assert.ok(doors.every(d => d.w === 90), 'both doors have w 90');

  // exactly 1 room named SALON and no text "SALON" left in texts
  assert.strictEqual(f.rooms.length, 1);
  assert.strictEqual(f.rooms[0].name, 'SALON');
  assert.ok(!f.texts.some(t => t.text === 'SALON'), 'SALON text consumed by room');

  // furniture: one bed2 (w 160, d 200) and three chairs spaced 60 cm apart in x
  const beds = f.furn.filter(o => o.type === 'bed2');
  assert.strictEqual(beds.length, 1);
  assert.strictEqual(beds[0].w, 160);
  assert.strictEqual(beds[0].d, 200);
  const chairs = f.furn.filter(o => o.type === 'chair').sort((a, b) => a.x - b.x);
  assert.strictEqual(chairs.length, 3);
  assert.ok(Math.abs((chairs[1].x - chairs[0].x) - 60) < 0.1, 'chair 2 spaced 60 cm from chair 1');
  assert.ok(Math.abs((chairs[2].x - chairs[1].x) - 60) < 0.1, 'chair 3 spaced 60 cm from chair 2');

  // texts include "Mutfak", "Yatak", "Odası" and a text starting with "ÇALIŞMA" containing "⌀50" with rot 270
  const txtVals = f.texts.map(t => t.text);
  assert.ok(txtVals.includes('Mutfak'), 'text Mutfak');
  assert.ok(txtVals.includes('Yatak'), 'text Yatak');
  assert.ok(txtVals.includes('Odası'), 'text Odası');
  const calisma = f.texts.find(t => t.text.startsWith('ÇALIŞMA'));
  assert.ok(calisma, 'text starting with ÇALIŞMA');
  assert.ok(calisma.text.includes('⌀50'), 'ÇALIŞMA text contains ⌀50');
  assert.strictEqual(calisma.rot, 270);

  // 2 dims whose |a-b| lengths are 620 and 420 and off 60
  assert.strictEqual(f.dims.length, 2);
  const dimLens = f.dims.map(d => Math.round(Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y))).sort((a, b) => a - b);
  assert.deepStrictEqual(dimLens, [420, 620]);
  assert.ok(f.dims.every(d => d.off === 60), 'both dims have off 60');

  // drafts include a circle, an arc, a closed pline ellipse, a pline with w 5, fills solid and hatch
  assert.ok(f.drafts.some(d => d.shape === 'circle'), 'draft circle');
  assert.ok(f.drafts.some(d => d.shape === 'arc'), 'draft arc');
  assert.ok(f.drafts.some(d => d.shape === 'pline' && d.closed && d.pts.length >= 16), 'closed pline ellipse');
  assert.ok(f.drafts.some(d => d.shape === 'pline' && d.w === 5), 'pline with w 5');
  assert.ok(f.drafts.some(d => d.fill === 'solid'), 'solid fill');
  assert.ok(f.drafts.some(d => d.fill === 'hatch'), 'hatch fill');

  // layer HIDDENLAYER has vis false
  const hiddenLayer = project.layers.find(l => l.name === 'HIDDENLAYER');
  assert.ok(hiddenLayer, 'HIDDENLAYER exists');
  assert.strictEqual(hiddenLayer.vis, false);

  // a MISC draft has dash "dashed"
  const miscLayer = project.layers.find(l => l.name === 'MISC');
  assert.ok(miscLayer, 'MISC layer exists');
  assert.ok(f.drafts.some(d => d.layer === miscLayer.id && d.dash === 'dashed'), 'MISC draft has dash "dashed"');

  // a circle draft with color "#ff0000" and radius 20 (block LOGO scaled x2, BYBLOCK colour)
  const logoCirc = f.drafts.find(d => d.shape === 'circle' && d.color === '#ff0000');
  assert.ok(logoCirc, 'red circle draft from LOGO block');
  const logoR = Math.hypot(logoCirc.pts[1].x - logoCirc.pts[0].x, logoCirc.pts[1].y - logoCirc.pts[0].y);
  assert.ok(Math.abs(logoR - 20) < 0.1, `LOGO radius expected 20, got ${logoR}`);

  // paper-space line (67=1) is skipped, so every wall/draft point lies within -100..2000 cm
  for (const w of f.walls) {
    for (const p of [w.a, w.b]) {
      assert.ok(p.x >= -100 && p.x <= 2000 && p.y >= -100 && p.y <= 2000, `wall pt out of bounds: (${p.x},${p.y})`);
    }
  }
  for (const d of f.drafts) {
    for (const p of d.pts) {
      assert.ok(p.x >= -100 && p.x <= 2000 && p.y >= -100 && p.y <= 2000, `draft pt out of bounds: (${p.x},${p.y})`);
    }
  }
});

test('3: units guessing without $INSUNITS and opts.units override', () => {
  const rect = (w, h) => dxf([
    [0, 'LINE', 8, '0', 10, 0, 20, 0, 11, w, 21, 0],
    [0, 'LINE', 8, '0', 10, w, 20, 0, 11, w, 21, h],
    [0, 'LINE', 8, '0', 10, w, 20, h, 11, 0, 21, h],
    [0, 'LINE', 8, '0', 10, 0, 20, h, 11, 0, 21, 0],
  ]);

  const mmRes = api.dxfToProject(rect(15000, 10000), { uid: makeUid() });
  assert.strictEqual(mmRes.stats.units, 'mm');
  assert.strictEqual(mmRes.stats.unitsGuessed, true);

  const mRes = api.dxfToProject(rect(15, 10), { uid: makeUid() });
  assert.strictEqual(mRes.stats.units, 'm');
  assert.strictEqual(mRes.stats.unitsGuessed, true);

  const cmRes = api.dxfToProject(rect(15000, 10000), { uid: makeUid(), units: 'cm' });
  assert.strictEqual(cmRes.stats.units, 'cm');
  assert.strictEqual(cmRes.stats.unitsGuessed, false);
});

test('4: error handling for DWG, binary DXF, and invalid text', () => {
  assert.throws(() => api.dxfToProject('AC1032\x00\x00'), /DWG/);
  assert.throws(() => api.dxfToProject('AutoCAD Binary DXF\r\n\x1a\x00'), /binary/i);
  assert.throws(() => api.dxfToProject('hello'));
  assert.throws(() => api.dxfDecode(Buffer.from('AC1027\x00\x00', 'latin1')), /DWG/);
});

test('5: dxfDecode: UTF-8, BOM stripping, and ANSI_1254 codepage (0xDE -> Ş)', () => {
  const utf8 = api.dxfDecode(Buffer.from('TÜRKÇE', 'utf8'));
  assert.strictEqual(utf8, 'TÜRKÇE');

  const bom = Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from('0\nSECTION\n', 'utf8')]);
  assert.strictEqual(api.dxfDecode(bom), '0\nSECTION\n');

  const pre = Buffer.from(
    '0\nSECTION\n2\nHEADER\n9\n$DWGCODEPAGE\n3\nANSI_1254\n0\nENDSEC\n' +
    '0\nSECTION\n2\nENTITIES\n0\nTEXT\n8\n0\n10\n0\n20\n0\n40\n10\n1\n',
    'latin1'
  );
  const post = Buffer.from('\n0\nENDSEC\n0\nEOF\n', 'latin1');
  const bytes = Buffer.concat([pre, Buffer.from([0xDE]), post]);
  const decoded = api.dxfDecode(bytes);
  assert.ok(decoded.includes('\nŞ\n'), 'byte 0xDE under ANSI_1254 decodes to Ş');
  const { project } = api.dxfToProject(decoded, { uid: makeUid(), units: 'cm' });
  assert.strictEqual(project.floors[0].texts[0].text, 'Ş');
});

test('6: dxfStr and dxfMtext formatting / control codes', () => {
  assert.strictEqual(api.dxfStr('\\U+00C7'), 'Ç');
  assert.strictEqual(api.dxfStr('%%d'), '°');
  assert.strictEqual(api.dxfStr('%%p'), '±');
  assert.strictEqual(api.dxfStr('%%c'), '⌀');

  assert.deepStrictEqual(api.dxfMtext('{\\fArial|b1;A}\\PB'), ['A', 'B']);
  assert.deepStrictEqual(api.dxfMtext('\\S1^2;'), ['1/2']);
});

test('7: dxfBulgePts open semicircle', () => {
  const pts = api.dxfBulgePts([[0, 0, 1], [2, 0, 0]], false);
  assert.ok(pts.length > 2, 'arc is sampled into intermediate points');
  assert.deepStrictEqual(pts[0], [0, 0]);
  const last = pts[pts.length - 1];
  assert.ok(Math.hypot(last[0] - 2, last[1] - 0) < 1e-9, `last point (${last[0]},${last[1]}) near (2,0)`);
  for (const [x, y] of pts) {
    assert.ok(Math.abs(Math.hypot(x - 1, y) - 1) < 1e-6, `point (${x},${y}) at distance 1 from (1,0)`);
  }
});

test('8: dxfPairWalls and dxfMergeWalls', () => {
  const p1 = api.dxfPairWalls([
    { a: { x: 0, y: 0 }, b: { x: 300, y: 0 }, src: 's1' },
    { a: { x: 0, y: 20 }, b: { x: 300, y: 20 }, src: 's2' },
  ]);
  assert.strictEqual(p1.walls.length, 1);
  assert.strictEqual(p1.walls[0].t, 20);
  assert.strictEqual(p1.walls[0].a.x, 0);
  assert.strictEqual(p1.walls[0].a.y, 10);
  assert.strictEqual(p1.walls[0].b.x, 300);
  assert.strictEqual(p1.walls[0].b.y, 10);

  const p2 = api.dxfPairWalls([
    { a: { x: 0, y: 0 }, b: { x: 300, y: 0 }, src: 's1' },
    { a: { x: 0, y: 100 }, b: { x: 300, y: 100 }, src: 's2' },
  ]);
  assert.strictEqual(p2.walls.length, 0);

  const m1 = api.dxfMergeWalls([
    { id: 'w1', a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, t: 20 },
    { id: 'w2', a: { x: 120, y: 0 }, b: { x: 250, y: 0 }, t: 20 },
  ], { gap: 40 });
  assert.strictEqual(m1.walls.length, 1);
  assert.strictEqual(m1.walls[0].a.x, 0);
  assert.strictEqual(m1.walls[0].b.x, 250);

  const m2 = api.dxfMergeWalls([
    { id: 'w1', a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, t: 20 },
    { id: 'w2', a: { x: 200, y: 0 }, b: { x: 350, y: 0 }, t: 20 },
  ], { gap: 40, open: [50, 320], evid: () => ({ kind: 'window' }) });
  assert.strictEqual(m2.walls.length, 1);
  assert.strictEqual(m2.gaps.length, 1);
  assert.strictEqual(m2.gaps[0].s0, 100);
  assert.strictEqual(m2.gaps[0].s1, 200);
  assert.strictEqual(m2.gaps[0].ev.kind, 'window');
});

test('9: opts.walls false on plan.dxf produces 0 walls, 0 ops, and more drafts', () => {
  const text = api.dxfDecode(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'plan.dxf')));
  const on = api.dxfToProject(text, { uid: makeUid(), catalog: miniCatalog });
  const off = api.dxfToProject(text, { uid: makeUid(), catalog: miniCatalog, walls: false });
  assert.strictEqual(off.project.floors[0].walls.length, 0);
  assert.strictEqual(off.project.floors[0].ops.length, 0);
  assert.ok(off.project.floors[0].drafts.length > on.project.floors[0].drafts.length);
});

test('10: mirrored ARC (extrusion 0,0,-1) and rotated/scaled block INSERT', () => {
  // Reference line at (0,0)-(10,0) reveals the exact world->plan shift (sx0, sy0)
  const r = 20;
  const arcText = dxf([
    [0, 'LINE', 8, '0', 10, 0, 20, 0, 11, 10, 21, 0],
    [0, 'ARC', 8, '0', 10, 100, 20, 0, 30, 0, 40, r, 50, 0, 51, 90, 210, 0, 220, 0, 230, -1],
  ]);
  const arcRes = api.dxfToProject(arcText, { uid: makeUid(), units: 'cm', walls: false });
  const refLine = arcRes.project.floors[0].drafts.find(d => d.shape === 'pline');
  const draftArc = arcRes.project.floors[0].drafts.find(d => d.shape === 'arc');
  assert.ok(refLine && draftArc, 'reference line and mirrored arc imported');
  const shiftX = -refLine.pts[0].x;
  const shiftY = -refLine.pts[0].y;
  const cx = -100 - shiftX, cy = 0 - shiftY;
  for (const pt of draftArc.pts) {
    assert.ok(
      Math.abs(Math.hypot(pt.x - cx, pt.y - cy) - r) < 0.2,
      `arc point (${pt.x},${pt.y}) at distance ${r} from (${cx},${cy})`
    );
  }

  const insText = dxf(
    [[0, 'INSERT', 8, '0', 2, 'SEG', 10, 0, 20, 0, 30, 0, 41, 2, 42, 2, 50, 90]],
    { blocks: [{ name: 'SEG', entities: [[0, 'LINE', 8, '0', 10, 0, 20, 0, 11, 10, 21, 0]] }] }
  );
  const insRes = api.dxfToProject(insText, { uid: makeUid(), units: 'cm', walls: false });
  const vDraft = insRes.project.floors[0].drafts[0];
  assert.strictEqual(vDraft.shape, 'pline');
  assert.strictEqual(vDraft.pts.length, 2);
  assert.ok(Math.abs(vDraft.pts[1].x - vDraft.pts[0].x) < 0.1, 'vertical line (dx ~ 0)');
  assert.ok(Math.abs(Math.abs(vDraft.pts[1].y - vDraft.pts[0].y) - 20) < 0.1, 'length 20 cm');
});

test('11: MCP import_dxf tool imports plan.dxf and updates working project', async () => {
  const c = mcpClient();
  try {
    await c.call('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'dxf-test', version: '1' },
    });

    const list = await c.call('tools/list');
    assert.ok(list.result.tools.some(t => t.name === 'import_dxf'), 'tools/list contains import_dxf');

    const res = await c.tool('import_dxf', { path: 'tests/fixtures/plan.dxf' });
    assert.ok(!res.err, 'import_dxf should succeed: ' + res.text);
    assert.match(res.text, /6 walls/);

    const projRes = await c.tool('get_project', {});
    assert.ok(!projRes.err);
    const proj = JSON.parse(projRes.text);
    assert.ok(proj.floors[0].drafts.length > 5, 'drafts length > 5');
    assert.ok(proj.layers.length > 1, 'layers length > 1');
  } finally {
    c.stop();
  }
});

// Catalogue entries the Chinese block names map to (dxfGaryCatalog: 雙人床 → bed, 三人沙發 → sofa, 冰箱 → fridge)
const garyCatalog = Object.assign({}, miniCatalog, {
  sofa3: { id: 'sofa3', name: 'Üçlü Kanepe', en: '3 Seat Sofa', w: 210, d: 90, h: 80, icon: '🛋', k: 'sofa', color: '#94a3b8' },
  sofa2: { id: 'sofa2', name: 'İkili Kanepe', en: '2 Seat Sofa', w: 150, d: 90, h: 80, icon: '🛋', k: 'sofa', color: '#94a3b8' },
  armchair: { id: 'armchair', name: 'Koltuk', en: 'Armchair', w: 90, d: 90, h: 80, icon: '🛋', k: 'sofa', color: '#94a3b8' },
  fridge: { id: 'fridge', name: 'Buzdolabı', en: 'Refrigerator', w: 70, d: 70, h: 180, icon: '🧊', k: 'rect', color: '#e2e8f0' },
});

test('12: gary-plan.dxf (cm, Chinese layers): walls per layer, block openings, catalogue furniture, one 2D group, no stray pieces', () => {
  const text = api.dxfDecode(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'gary-plan.dxf')));
  const { project, stats } = api.dxfToProject(text, { uid: makeUid(), L: (a, b) => b, catalog: garyCatalog, colors: ['#eeeeee'] });
  const f = project.floors[0], name = new Map(project.layers.map(l => [l.id, l.name]));
  assert.equal(stats.units, 'cm');
  // 4 existing walls + the new partition. The bedroom window's jamb is 80 cm from the right wall's outer face:
  // it is the end of the top wall, not one face of a 15 cm long, 80 cm thick wall.
  assert.deepEqual(f.walls.map(w => name.get(w.layer) + ' ' + w.t).sort(),
    ['原有隔間牆結構 15', '原有隔間牆結構 15', '原有隔間牆結構 15', '原有隔間牆結構 15', '新作隔間牆 10']);
  assert.deepEqual(f.ops.map(o => o.type + ' ' + o.w).sort(), ['door 90', 'door 90', 'window 120', 'window 120']);
  assert.ok(f.ops.every(o => name.get(o.layer) === '門組窗戶'));
  assert.deepEqual(f.furn.map(o => o.type).sort(), ['bed2', 'fridge', 'sofa3']);
  assert.ok(f.furn.every(o => name.get(o.layer) === '新作傢俱' && o.color === '#ffffff'), 'unassigned finishes stay white');
  // the wardrobe has no catalogue match → one movable 2D group; the door blocks leave no loose leaf rectangle behind
  assert.equal(f.groups.length, 1);
  assert.equal(f.drafts.length, 3);
  assert.ok(f.drafts.every(d => d.grp === f.groups[0].id && name.get(d.layer) === '新作傢俱'));
  assert.equal(f.texts.length, 0, 'the 文字說明 note is skipped');
  // CAD position: plan (x, y) + cadOrigin = (X, −Y); the top wall's centre line is at Y = −4321.99 + 442.5
  const cad = q => ({ x: q.x + f.cadOrigin.x, y: -(q.y + f.cadOrigin.y) });
  const top = f.walls.map(w => [cad(w.a), cad(w.b)]).find(([a, b]) => Math.abs(a.y - b.y) < 0.01 && a.y > -6600);
  assert.ok(top, 'top wall found');
  assert.ok(Math.abs(top[0].y - (-4321.987654 + 442.5)) < 0.06, 'top wall Y ' + top[0].y);
  assert.ok(Math.abs(Math.min(top[0].x, top[1].x) - (5123.456789 + 7.5)) < 0.06 && Math.abs(Math.abs(top[1].x - top[0].x) - 585) < 0.06);
});

test('13: dxfPairWalls: an end cap (jamb) near a parallel wall face does not become a wall, a pier stays one wall', () => {
  const S = (ax, ay, bx, by) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, src: {} });
  // the piece of a 15 cm wall between a window jamb (x = 520) and the corner of the perpendicular wall (outer face x = 600):
  // the jamb and the free end of that outer face are 80 cm apart, but the jamb is the wall's end, not a wall face
  const capCase = api.dxfPairWalls([S(520, 0, 600, 0), S(520, 15, 585, 15), S(520, 0, 520, 15), S(600, 0, 600, 300), S(585, 15, 585, 300)]);
  assert.deepEqual(capCase.walls.map(w => w.t).sort((a, b) => a - b), [15, 15]);
  // a 30 cm long pier of a 15 cm wall: its faces are one wall, its two end caps (30 cm apart) are not a second one
  const pier = api.dxfPairWalls([S(0, 0, 30, 0), S(0, 15, 30, 15), S(30, 0, 30, 15), S(0, 0, 0, 15)]);
  assert.deepEqual(pier.walls.map(w => w.t), [15]);
});

test('14: a $INSUNITS that does not fit the walls (header mm, drawing cm) falls back to the guess; a fitting one is kept', () => {
  // two closed outlines on the wall layer: an 800 × 600 room with 12-unit walls
  const room = (k) => {
    const box = (x0, y0, x1, y1) => [0, 'LWPOLYLINE', 8, 'wall', 90, 4, 70, 1, 10, x0 * k, 20, y0 * k, 10, x1 * k, 20, y0 * k, 10, x1 * k, 20, y1 * k, 10, x0 * k, 20, y1 * k];
    return [box(0, 0, 824, 624), box(12, 12, 812, 612)];
  };
  const mmHeader = [9, '$INSUNITS', 70, 4];
  // drawn in cm, header says mm: as mm the walls would span 1 m and be 1.2 cm thick
  const wrong = api.dxfToProject(dxf(room(1), { header: mmHeader }), { uid: makeUid() });
  assert.equal(wrong.stats.units, 'cm');
  assert.equal(wrong.stats.unitsGuessed, true);
  assert.equal(wrong.stats.unitsHeader, 'mm');
  assert.ok(wrong.project.floors[0].walls.length >= 4 && wrong.project.floors[0].walls.every(w => w.t === 12), 'walls are 12 cm');
  // drawn in mm with a mm header: the header stays
  const right = api.dxfToProject(dxf(room(10), { header: mmHeader }), { uid: makeUid() });
  assert.equal(right.stats.units, 'mm');
  assert.equal(right.stats.unitsGuessed, false);
  assert.equal(right.stats.unitsHeader, '');
  assert.ok(right.project.floors[0].walls.every(w => w.t === 12));
  // an explicit unit always wins, the header is not second-guessed
  const forced = api.dxfToProject(dxf(room(1), { header: mmHeader }), { uid: makeUid(), units: 'mm' });
  assert.equal(forced.stats.units, 'mm');
  assert.equal(forced.stats.unitsHeader, '');
});

test('15: dxfPairWalls: a pair wider than twice its length is not a wall; a thin wall inside a thicker one is part of it', () => {
  const S = (ax, ay, bx, by) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, src: {} });
  // the 12.5 cm end of a window recess and the outer face of the wall around the corner, 68 apart: not a 68 cm thick wall
  assert.deepEqual(api.dxfPairWalls([S(0, 0, 0, 12.5), S(68, 0, 68, 12.5)]).walls, []);
  // a 26 cm wall with a window recess drawn inside it (lines 6.7 and 19.5 from one face): one 26 cm wall, no 6.7 / 6.5 cm walls
  const recess = api.dxfPairWalls([S(0, 0, 200, 0), S(0, 26, 200, 26), S(80, 6.7, 160, 6.7), S(80, 19.5, 160, 19.5)]);
  assert.ok(recess.walls.length >= 1 && recess.walls.every(w => w.t === 26), JSON.stringify(recess.walls.map(w => w.t)));
});

test('16: a door block named 雙開門 on the wall layer is a double door, not wall lines', () => {
  const W = '原有隔間牆結構';
  const ln = (x0, y0, x1, y1) => [0, 'LINE', 8, W, 10, x0, 20, y0, 11, x1, 21, y1];
  const pl = pts => [0, 'LWPOLYLINE', 8, W, 90, pts.length, 70, 1, ...pts.flatMap(([x, y]) => [10, x, 20, y])];
  // a 400 × 300 room with 12 cm walls; the bottom wall has a 172 cm gap at x = 100…272 for the double door
  const ents = [
    pl([[0, 300], [400, 300], [400, 0], [272, 0], [272, 12], [388, 12], [388, 288], [12, 288], [12, 12], [100, 12], [100, 0], [0, 0]]),
    [0, 'INSERT', 8, W, 2, '雙開門', 10, 100, 20, 0],
  ];
  // jambs in the wall thickness, two 84 cm leaves and swing arcs (on layer 0: they take the insert's layer)
  const block = { name: '雙開門', entities: [
    [0, 'LWPOLYLINE', 8, '0', 90, 4, 70, 1, 10, 0, 20, 0, 10, 5, 20, 0, 10, 5, 20, 12, 10, 0, 20, 12],
    [0, 'LWPOLYLINE', 8, '0', 90, 4, 70, 1, 10, 167, 20, 0, 10, 172, 20, 0, 10, 172, 20, 12, 10, 167, 20, 12],
    [0, 'LWPOLYLINE', 8, '0', 90, 4, 70, 1, 10, 2, 20, 12, 10, 5, 20, 12, 10, 5, 20, 96, 10, 2, 20, 96],
    [0, 'LWPOLYLINE', 8, '0', 90, 4, 70, 1, 10, 167, 20, 12, 10, 170, 20, 12, 10, 170, 20, 96, 10, 167, 20, 96],
    [0, 'ARC', 8, '0', 10, 2, 20, 12, 40, 84, 50, 0, 51, 90],
    [0, 'ARC', 8, '0', 10, 170, 20, 12, 40, 84, 50, 90, 51, 180],
  ] };
  const { project } = api.dxfToProject(dxf(ents, { header: [9, '$INSUNITS', 70, 5], layers: [[0, 'LAYER', 2, W, 70, 0, 62, 6]], blocks: [block] }), { uid: makeUid() });
  const f = project.floors[0];
  assert.equal(f.ops.length, 1, JSON.stringify(f.ops));
  assert.ok(['double', 'door'].includes(f.ops[0].type) && Math.abs(f.ops[0].w - 172) <= 6, JSON.stringify(f.ops[0]));
  assert.equal(f.walls.length, 4, 'leaves and jambs do not become walls: ' + JSON.stringify(f.walls.map(w => w.t)));
  assert.ok(f.walls.every(w => w.t === 12));
  void ln;
});

test('17: a wall ending in a thicker column (axes offset) stays straight and still closes the room', () => {
  const w = (ax, ay, bx, by, t) => ({ id: 'w' + ax + ay + bx + by, a: { x: ax, y: ay }, b: { x: bx, y: by }, t });
  // left side: a 12 cm wall (axis x = 6) up to y = 250, then a 40 cm column (axis x = 20, body x 0…40) up to the bottom wall
  const walls = [w(6, 6, 394, 6, 12), w(394, 6, 394, 294, 12), w(394, 294, 20, 294, 12), w(6, 6, 6, 250, 12), w(20, 250, 20, 294, 40)];
  api.ifcJoinWalls(walls);
  const left = walls[3], col = walls[4];
  assert.ok(left.a.x === left.b.x && col.a.x === col.b.x, 'no slanted walls: ' + JSON.stringify([left, col]));
  assert.equal(api.ifcRooms(walls).length, 1);
});

/* Gary plans: a 400 × 300 room (12 cm walls on 原有隔間牆結構) with outlines on 新作傢俱 and beams on 樑 */
const GW = '原有隔間牆結構', GC = '新作傢俱', GB = '樑';
const gLayers = [[0, 'LAYER', 2, GW, 70, 0, 62, 8], [0, 'LAYER', 2, GC, 70, 0, 62, 30], [0, 'LAYER', 2, GB, 70, 0, 62, 8]];
const gPl = (layer, pts, closed = true) => [0, 'LWPOLYLINE', 8, layer, 90, pts.length, 70, closed ? 1 : 0, ...pts.flatMap(([x, y]) => [10, x, 20, y])];
const gLn = (layer, x0, y0, x1, y1) => [0, 'LINE', 8, layer, 10, x0, 20, y0, 11, x1, 21, y1];
const gRoom = () => [gPl(GW, [[0, 0], [400, 0], [400, 300], [0, 300]]), gPl(GW, [[12, 12], [388, 12], [388, 288], [12, 288]])];
const gBox = (x0, y0, x1, y1) => gPl(GC, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);

test('18: Gary plan: 新作傢俱 stays 2D lines (furniture is placed in the web app, not taken from CAD), X or not', () => {
  const ents = [
    ...gRoom(),
    gBox(12, 50, 72, 250), gLn(GC, 12, 50, 72, 250), gLn(GC, 72, 50, 12, 250),   // X
    gBox(300, 200, 388, 260), gLn(GC, 300, 200, 388, 260),                        // one diagonal
    gBox(150, 12, 200, 60),                                                       // no diagonal
  ];
  const { project, stats } = api.dxfToProject(dxf(ents, { layers: gLayers, header: [9, '$INSUNITS', 70, 5] }), { uid: makeUid(), catalog: miniCatalog });
  const f = project.floors[0], name = new Map(project.layers.map(l => [l.id, l.name]));
  assert.equal(f.furn.length, 0);
  assert.equal(stats.beams, 0);
  const cabDrafts = f.drafts.filter(d => name.get(d.layer) === GC);
  assert.equal(cabDrafts.filter(d => d.closed).length, 3);
  assert.equal(cabDrafts.length, 6, 'three outlines and three diagonals');
});

test('19: Gary plan: 樑 line pairs become ceiling beams (joined across the crossing); a closed rectangle is one beam, other shapes stay 2D', () => {
  const ents = [
    ...gRoom(),
    // two crossing 25 cm beams drawn as four L-shaped edge lines (how they are drawn around the crossing)
    gPl(GB, [[12, 140], [190, 140], [190, 12]], false), gPl(GB, [[215, 12], [215, 140], [388, 140]], false),
    gPl(GB, [[12, 165], [190, 165], [190, 288]], false), gPl(GB, [[215, 288], [215, 165], [388, 165]], false),
    gPl(GB, [[300, 200], [330, 200], [330, 288], [300, 288]]),                          // a 30 cm beam drawn as a rectangle
    gPl(GB, [[20, 200], [60, 200], [60, 260], [40, 260], [40, 240], [20, 240]]),     // L shape: not a beam we can read
  ];
  const { project, stats } = api.dxfToProject(dxf(ents, { layers: gLayers }), { uid: makeUid(), catalog: miniCatalog });
  const f = project.floors[0], name = new Map(project.layers.map(l => [l.id, l.name]));
  assert.equal(stats.beams, 3);
  const beams = f.furn.filter(o => o.type === 'beam');
  assert.equal(beams.length, 3);
  assert.deepEqual(beams.map(b => [b.w, b.d]).sort((a, b) => b[0] - a[0]), [[376, 25], [276, 25], [88, 30]]);
  assert.ok(beams.every(b => b.mount === 'ceil' && b.h === 50 && b.elev === project.wallH - 50 && name.get(b.layer) === GB), JSON.stringify(beams));
  // beams never become walls, and only the L shape is left as a 2D line
  assert.equal(f.walls.length, 4);
  assert.deepEqual(f.drafts.filter(d => name.get(d.layer) === GB).map(d => d.pts.length), [6]);
});

// --- CAD link (無損互轉 PR 2): each web object remembers the DXF entities (handles) it came from
const withH = (h, e) => [e[0], e[1], 5, h, ...e.slice(2)];
const linkScene = () => [
  withH('A1', gPl(GW, [[0, 0], [400, 0], [400, 300], [0, 300]])), withH('A2', gPl(GW, [[12, 12], [388, 12], [388, 288], [12, 288]])),
  withH('B1', gPl(GB, [[12, 140], [190, 140], [190, 12]], false)), withH('B2', gPl(GB, [[215, 12], [215, 140], [388, 140]], false)),
  withH('B3', gPl(GB, [[12, 165], [190, 165], [190, 288]], false)), withH('B4', gPl(GB, [[215, 288], [215, 165], [388, 165]], false)),
  withH('C1', gBox(300, 200, 388, 260)),
  withH('R1', [0, 'TEXT', 8, '0', 10, 150, 20, 60, 40, 20, 1, 'KITCHEN']),               // inside the room: becomes its name
  withH('M1', [0, 'MTEXT', 8, '0', 10, 600, 20, 100, 40, 10, 1, 'NOTE ONE\\PNOTE TWO']),   // two lines → two texts, one entity
  withH('F1', [0, 'LINE', 8, '0', 10, 500, 20, -50, 11, 900, 21, -50]),                  // title frame line
  withH('D1', [0, 'LWPOLYLINE', 8, '尺寸標註', 90, 2, 70, 0, 10, 0, 20, -30, 10, 400, 20, -30]), // Gary's dimension layer: not imported
  [0, 'LINE', 8, '0', 10, 500, 20, -80, 11, 900, 21, -80],                              // an entity without a handle
];
const linkImport = () => api.dxfToProject(dxf(linkScene(), { layers: gLayers, header: [9, '$INSUNITS', 70, 5] }), { uid: makeUid(), catalog: miniCatalog });

test('20: CAD link: every web object knows its source DXF handles; untouched entities (frame, Gary dimensions) belong to nobody', () => {
  const { project } = linkImport();
  const f = project.floors[0], cad = f.cad, owners = new Map();
  assert.equal(cad.v, 1);
  assert.equal(cad.n, 12);
  assert.equal(cad.units, 'cm');
  assert.deepEqual([cad.ox, cad.oy], [f.cadOrigin.x, f.cadOrigin.y]);
  for (const k of api.DXF_CAD_KINDS) for (const o of f[k]) {
    assert.ok(!('_src' in o), 'working field left on ' + k);
    const b = cad.base[o.id]; assert.ok(b, k + ' ' + o.id + ' has no CAD link'); assert.equal(b.k, k);
    for (const h of b.h) { if (!owners.has(h)) owners.set(h, new Set()); owners.get(h).add(k); }
  }
  const kinds = h => [...(owners.get(h) || [])].sort().join('+');
  assert.equal(kinds('A1'), 'walls'); assert.equal(kinds('A2'), 'walls');
  assert.ok(f.walls.every(w => cad.base[w.id].h.length), 'each wall points at the polylines it came from');
  for (const h of ['B1', 'B2', 'B3', 'B4']) assert.equal(kinds(h), 'furn', h);
  assert.equal(f.furn.length, 2);
  assert.equal(kinds('C1'), 'drafts');
  assert.equal(kinds('R1'), 'rooms', 'the room name text belongs to the room');
  assert.equal(f.rooms.find(r => r.name === 'KITCHEN') && cad.base[f.rooms[0].id].h.join(), 'R1');
  assert.equal(kinds('M1'), 'texts');
  assert.equal(f.texts.filter(t => cad.base[t.id].h.join() === 'M1').length, 2, 'both MTEXT lines point at the one MTEXT');
  assert.equal(kinds('F1'), 'drafts');
  assert.equal(kinds('#11'), 'drafts', 'an entity without a handle is named by its place in ENTITIES');
  assert.equal(kinds('D1'), '', 'the dimension layer is not imported, so the CAD entity stays as it is');
  assert.deepEqual(cad.lost, []);
});

test('21: CAD link: dxfCadDiff names only what changed since the import, and everything that shares a CAD entity with it', () => {
  const fresh = () => linkImport().project.floors[0];
  let f = fresh(), d = api.dxfCadDiff(f);
  assert.equal(d.rewrite.length, 0);
  assert.equal(d.keep.length, Object.keys(f.cad.base).length);
  // one cabinet outline edited: only its polyline goes
  f = fresh(); const cab = f.drafts.find(o => f.cad.base[o.id].h.join() === 'C1'); cab.pts[0].x += 10;
  d = api.dxfCadDiff(f);
  assert.deepEqual(d.changed, [cab.id]); assert.deepEqual(d.rewrite, [cab.id]); assert.deepEqual(d.dropH, ['C1']);
  // one MTEXT line edited: the other line shares the entity, so both are written again
  f = fresh(); const notes = f.texts.filter(t => f.cad.base[t.id].h.join() === 'M1'); notes[0].text = 'NOTE 1';
  d = api.dxfCadDiff(f);
  assert.deepEqual(d.rewrite.sort(), notes.map(t => t.id).sort()); assert.deepEqual(d.dropH, ['M1']);
  // a wall moved: both outline polylines go, with every wall drawn by them; beams, texts and the frame stay
  f = fresh(); f.walls[0].a.x += 20;
  d = api.dxfCadDiff(f);
  assert.deepEqual(d.dropH.sort(), ['A1', 'A2']);
  assert.deepEqual(d.rewrite.sort(), f.walls.map(w => w.id).sort());
  assert.ok(d.keep.length > 0 && d.keep.every(id => f.cad.base[id].k !== 'walls'));
  // deleted and added objects
  f = fresh(); const gone = f.drafts.find(o => f.cad.base[o.id].h.join() === 'F1'); f.drafts = f.drafts.filter(o => o !== gone);
  f.drafts.push({ id: 'new1', shape: 'pline', pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }], w: 1 });
  d = api.dxfCadDiff(f);
  assert.deepEqual(d.removed, [gone.id]); assert.deepEqual(d.added, ['new1']); assert.deepEqual(d.dropH, ['F1']); assert.deepEqual(d.rewrite, ['new1']);
  // a 3D-only change (wall height) still counts: the wall is written again with its new height
  f = fresh(); f.walls[1].h = 300;
  assert.ok(api.dxfCadDiff(f).rewrite.includes(f.walls[1].id));
});

test('22: CAD link: a door is written again when its wall changes; a file without handles is linked by entity order', () => {
  const text = api.dxfDecode(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'plan.dxf')));
  const f = api.dxfToProject(text, { uid: makeUid(), catalog: miniCatalog }).project.floors[0];
  assert.ok(Object.values(f.cad.base).flatMap(b => b.h).every(h => /^#\d+$/.test(h)));
  const op = f.ops[0], host = f.walls.find(w => w.id === op.wall);
  host.t += 5;
  const d = api.dxfCadDiff(f);
  assert.ok(d.rewrite.includes(op.id), 'the opening on the changed wall is rewritten');
  assert.ok(!d.changed.includes(op.id), 'but it did not change itself');
});

test('23: CAD link: the signature ignores ids and key order; rebase accepts the current state', () => {
  assert.equal(api.dxfCadSig({ id: 'a', x: 1, p: { y: 2, x: 1 } }), api.dxfCadSig({ p: { x: 1, y: 2 }, x: 1, id: 'b' }));
  assert.notEqual(api.dxfCadSig({ x: 1 }), api.dxfCadSig({ x: 1.1 }));
  assert.notEqual(api.dxfCadSig({ x: 1 }), api.dxfCadSig({ x: 1, hidden: true }));
  const f = linkImport().project.floors[0];
  f.walls.forEach(w => { w.wt = w.wt || 'solid'; w.extra = 0; }); // what the app adds when it opens a project
  assert.ok(api.dxfCadDiff(f).rewrite.length > 0);
  assert.equal(api.dxfCadRebase(f), true);
  assert.equal(api.dxfCadDiff(f).rewrite.length, 0);
  assert.equal(api.dxfCadRebase({ walls: [] }), false);
});

test('24: CAD link: the original DXF text is kept outside the project; ⬇ JSON carries it as cadData and 📂 open takes it back', () => {
  const box = new Function(`
    const TEX = new Map(), puts = [];
    const dbPut = (store, value) => { puts.push({ store, value }); return Promise.resolve(); };
    const cacheTex = () => {}, bgInline = b => b;
    ${fnSrcOf(appJs, 'strHash')}
    ${constLineOf(appJs, 'CADSRC')}
    ${fnSrcOf(appJs, 'cadPut')}
    ${constLineOf(appJs, 'cadRefIds')}
    ${fnSrcOf(appJs, 'bundleTextures')}
    ${fnSrcOf(appJs, 'absorbTextures')}
    return { CADSRC, puts, cadPut, cadRefIds, bundleTextures, absorbTextures };
  `)();
  const text = '  0\nSECTION\n  2\nENTITIES\n  0\nENDSEC\n  0\nEOF\n';
  const id = box.cadPut(text);
  assert.match(id, /^cad[\w-]+$/);
  assert.equal(box.cadPut(text), id, 'same file, same id');
  assert.deepEqual(box.puts.map(p => [p.store, p.value.id]), [['textures', id]], 'stored once in IndexedDB');
  const proj = { name: 'x', textures: [], floors: [{ walls: [], cad: { src: id } }, { walls: [] }] };
  assert.deepEqual(box.cadRefIds(proj), [id]);
  const file = JSON.parse(JSON.stringify(box.bundleTextures(proj)));
  assert.equal(file.cadData[id], text);
  assert.ok(!('cadData' in proj), 'the live project is not changed');
  box.CADSRC.clear();
  const opened = box.absorbTextures(Object.assign(file, { cadData: Object.assign(file.cadData, { 'bad id': text, cadX: 'not a dxf' }) }));
  assert.ok(!('cadData' in opened));
  assert.equal(box.CADSRC.get(id), text);
  assert.ok(!box.CADSRC.has('bad id') && !box.CADSRC.has('cadX'));
  // the app: import stores the text and re-signs after the project is normalised; ensureTextures loads it back
  assert.match(fnSrcOf(appJs, 'importDxfText'), /cadPut\(text\)[\s\S]*loadProject\(project\)[\s\S]*dxfCadRebase\(P\.floors\[0\]\)/);
  assert.match(fnSrcOf(appJs, 'ensureTextures'), /cadRefIds\(proj\)[\s\S]*CADSRC\.set/);
});

