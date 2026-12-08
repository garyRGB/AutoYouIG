// Builds tests/fixtures/gary-plan.dxf: a Taiwanese interior-fit-out plan in Gary's CAD style (cm, Chinese layer names,
// openings and furniture as blocks, drawn far from the origin like a plan block placed in a big model space).
// Run: node tests/fixtures/make-gary-dxf.js   (the .dxf is committed; rerun only when changing this script)
'use strict';
const fs = require('fs'), path = require('path');
const OX = 5123.456789, OY = -4321.987654; // an arbitrary insertion point far from the origin (not a real project's)
const out = [];
const g = (...kv) => { for (let i = 0; i < kv.length; i += 2) out.push(String(kv[i]), String(kv[i + 1])); };
const W0 = '原有隔間牆結構', W1 = '新作隔間牆', OP = '門組窗戶', FU = '新作傢俱', TX = '文字說明';
const line = (layer, x1, y1, x2, y2, off = true) => g(0, 'LINE', 8, layer, 10, x1 + (off ? OX : 0), 20, y1 + (off ? OY : 0), 30, 0, 11, x2 + (off ? OX : 0), 21, y2 + (off ? OY : 0), 31, 0);
const bline = (x1, y1, x2, y2) => line('0', x1, y1, x2, y2, false);
const rect = (x0, y0, x1, y1) => g(0, 'LWPOLYLINE', 8, '0', 90, 4, 70, 1, 10, x0, 20, y0, 10, x1, 20, y0, 10, x1, 20, y1, 10, x0, 20, y1);
const insert = (layer, name, x, y, rot = 0) => g(0, 'INSERT', 8, layer, 2, name, 10, x + OX, 20, y + OY, 30, 0, 50, rot);

g(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1027', 9, '$DWGCODEPAGE', 3, 'ANSI_950', 9, '$INSUNITS', 70, 5, 9, '$MEASUREMENT', 70, 1, 0, 'ENDSEC');
g(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 7);
for (const [n, c] of [['0', 7], [W0, 8], [W1, 1], [OP, 3], [FU, 30], [TX, 7], ['尺寸標註', 5]]) g(0, 'LAYER', 2, n, 70, 0, 62, c, 6, 'CONTINUOUS');
g(0, 'ENDTAB', 0, 'ENDSEC');

g(0, 'SECTION', 2, 'BLOCKS');
// 90 cm door: leaf rectangle + swing arc (hinge at the origin, leaf along +Y)
g(0, 'BLOCK', 8, '0', 2, '門90', 70, 0, 10, 0, 20, 0, 30, 0, 3, '門90');
rect(0, 0, 4, 90); g(0, 'ARC', 8, '0', 10, 0, 20, 0, 30, 0, 40, 90, 50, 0, 51, 90); g(0, 'ENDBLK', 8, '0');
// 120 cm window: three parallel lines across a 15 cm wall + end caps
g(0, 'BLOCK', 8, '0', 2, '窗120', 70, 0, 10, 0, 20, 0, 30, 0, 3, '窗120');
bline(0, 0, 120, 0); bline(0, 7.5, 120, 7.5); bline(0, 15, 120, 15); bline(0, 0, 0, 15); bline(120, 0, 120, 15); g(0, 'ENDBLK', 8, '0');
// furniture: double bed 150×186, 3-seat sofa 210×85, fridge 70×70, wardrobe (no catalogue match → 2D reference group)
g(0, 'BLOCK', 8, '0', 2, '雙人床', 70, 0, 10, 0, 20, 0, 30, 0, 3, '雙人床');
rect(0, 0, 150, 186); rect(10, 146, 70, 176); rect(80, 146, 140, 176); bline(0, 130, 150, 130); g(0, 'ENDBLK', 8, '0');
g(0, 'BLOCK', 8, '0', 2, '三人沙發', 70, 0, 10, 0, 20, 0, 30, 0, 3, '三人沙發');
rect(0, 0, 210, 85); bline(0, 65, 210, 65); bline(20, 0, 20, 65); bline(190, 0, 190, 65); g(0, 'ENDBLK', 8, '0');
g(0, 'BLOCK', 8, '0', 2, '冰箱', 70, 0, 10, 0, 20, 0, 30, 0, 3, '冰箱');
rect(0, 0, 70, 70); bline(0, 60, 70, 60); g(0, 'ENDBLK', 8, '0');
g(0, 'BLOCK', 8, '0', 2, '衣櫃', 70, 0, 10, 0, 20, 0, 30, 0, 3, '衣櫃');
rect(0, 0, 60, 150); bline(0, 75, 60, 75); bline(30, 0, 30, 150); g(0, 'ENDBLK', 8, '0');
g(0, 'ENDSEC');

g(0, 'SECTION', 2, 'ENTITIES');
// existing outer walls (15 cm): outline 0..600 × 0..450
// bottom wall: entrance door gap x 100..190
line(W0, 0, 0, 100, 0); line(W0, 190, 0, 600, 0); line(W0, 15, 15, 100, 15); line(W0, 190, 15, 585, 15); line(W0, 100, 0, 100, 15); line(W0, 190, 0, 190, 15);
// top wall: bedroom window x 400..520; its right jamb is 80 cm from the right wall face (must not become a wall)
line(W0, 0, 450, 400, 450); line(W0, 520, 450, 600, 450); line(W0, 15, 435, 400, 435); line(W0, 520, 435, 585, 435); line(W0, 400, 435, 400, 450); line(W0, 520, 435, 520, 450);
// left wall: living-room window y 180..300
line(W0, 0, 0, 0, 180); line(W0, 0, 300, 0, 450); line(W0, 15, 15, 15, 180); line(W0, 15, 300, 15, 435); line(W0, 0, 180, 15, 180); line(W0, 0, 300, 15, 300);
// right wall
line(W0, 600, 0, 600, 450); line(W0, 585, 15, 585, 435);
// new partition (10 cm) x 350..360, door gap y 300..390
line(W1, 350, 15, 350, 300); line(W1, 350, 390, 350, 435); line(W1, 360, 15, 360, 300); line(W1, 360, 390, 360, 435); line(W1, 350, 300, 360, 300); line(W1, 350, 390, 360, 390);
// openings
insert(OP, '門90', 100, 15, 0);     // entrance door
insert(OP, '門90', 360, 300, 90);   // bedroom door (hinge on the bedroom face of the partition)
insert(OP, '窗120', 400, 435, 0);   // bedroom window
insert(OP, '窗120', 15, 180, 90);   // living-room window
// furniture
insert(FU, '雙人床', 400, 200, 0);
insert(FU, '三人沙發', 80, 340, 0);
insert(FU, '冰箱', 20, 20, 0);
insert(FU, '衣櫃', 523, 20, 0);
// a note on the notes layer (skipped by the importer for these plans)
g(0, 'TEXT', 8, TX, 10, 150 + OX, 20, 200 + OY, 30, 0, 40, 20, 1, '客廳');
g(0, 'ENDSEC', 0, 'EOF');
fs.writeFileSync(path.join(__dirname, 'gary-plan.dxf'), out.join('\r\n') + '\r\n', 'utf8');

