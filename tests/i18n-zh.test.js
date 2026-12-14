/* 中文 (zh) UI language: every English UI text in app.js has an entry in i18n-zh.js, the placeholders
   of pattern keys survive translation, and the real zhT / L / tz functions of app.js behave
   (exact hit, pattern hit, fallback to English, TR untouched). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { read } = require('./helpers/repo');
const { extract } = require('./helpers/i18n-extract');

const src = read('app.js');
const dictSrc = read('i18n-zh.js');
const D = (() => { const ctx = { globalThis: {} }; vm.runInNewContext(dictSrc, ctx); return ctx.globalThis.I18N_ZH; })();

// Strings the extractor finds that are not UI text: key names, file-format records, shader code,
// Turkish/sample data names and city names that the app keeps as they are.
const SKIP = new Set([
  'IFC (IFC4)', 'Revit', 'quantities', 'Floor Planner', 'Shift+H / Shift+V', 'Ctrl+] / Ctrl+[', 'Shift',
  'Ctrl+Z / Ctrl+Y (3D)', 'WASD / Q / E (3D)', 'Ctrl+C/V/D', 'Ctrl+Z / Ctrl+Y', 'Ctrl+A', 'Ctrl+S', 'Del', 'Ctrl+G / Ctrl+Shift+G',
  'ry', 'rot', 'alt', 'pointercancel', 'Ctrl+Z', 'Ctrl+Y', 'Curve2D', 'SweptSolid', 'data-actid="{0}"',
  'IFCDOORSTANDARDCASE', 'IFCWINDOWSTANDARDCASE', 'IFCOPENINGSTANDARDCASE', 'IFCCOLUMNSTANDARDCASE', 'IFCRAMP',
  'Mutfak', 'Banyo', 'Ofis', 'Daire 2+1', 'Zemin Kat', 'Salon & Mutfak', 'Dinlenme',
  'Istanbul', 'Izmir', 'Diyarbakir', 'London', 'Sydney',
]);
const isCode = k => /^float |\{\{ return /.test(k);

test('i18n-zh.js defines a plain string → string dictionary', () => {
  assert.ok(D && typeof D === 'object');
  assert.ok(Object.keys(D).length > 1500);
  for (const [k, v] of Object.entries(D)) {
    assert.strictEqual(typeof v, 'string', k);
    assert.ok(v.length > 0, 'empty translation for ' + k);
  }
});

test('every English UI text of app.js has a 中文 entry', () => {
  const keys = [...extract(src).keys()];
  assert.ok(keys.length > 1500, 'extractor found ' + keys.length);
  const missing = keys.filter(k => !(k in D) && !SKIP.has(k) && !isCode(k));
  assert.deepStrictEqual(missing, [], 'add these to i18n-zh.js');
});

test('pattern keys keep their placeholders', () => {
  const ph = s => (s.replace(/\{\{|\}\}/g, '').match(/\{\d+\}/g) || []).sort().join(',');
  for (const [k, v] of Object.entries(D)) {
    if (!/\{\d+\}/.test(k)) continue;
    assert.strictEqual(ph(v), ph(k), 'placeholders differ: ' + k + ' → ' + v);
  }
});

test('i18n-zh.js is shipped: index.html, service worker and deploy list', () => {
  assert.match(read('index.html'), /<script src="i18n-zh\.js"><\/script>\s*\n?\s*<script src="app\.js"/);
  assert.match(read('sw.js'), /'i18n-zh\.js'/);
  assert.match(read('.github/workflows/deploy.yml'), /i18n-zh\.js/);
});

/* ---------- the real language functions, cut out of app.js ---------- */
function langBlock() {
  const a = src.indexOf('/* ---------- Dil (i18n');
  const b = src.indexOf('/* ---------- Katalog');
  assert.ok(a > 0 && b > a);
  return src.slice(a, b).replace(/^units = .*$/m, '');
}
function sandbox(langCode, dict) {
  const store = new Map([['fp_lang', langCode]]);
  const ctx = {
    globalThis: { I18N_ZH: dict },
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null) },
    navigator: { language: 'en-US' },
  };
  vm.runInNewContext(langBlock() + '\nthis.api = { L, tz, zhT, isEN, isZH, itemName, langLocale, tzMap };', ctx);
  return ctx.api;
}

test('zh: exact hits, pattern hits, English fallback', () => {
  const z = sandbox('zh', D);
  assert.strictEqual(z.isEN(), true);
  assert.strictEqual(z.isZH(), true);
  assert.strictEqual(z.langLocale(), 'zh-TW');
  assert.strictEqual(z.L('Duvar', 'Wall'), D.Wall);
  assert.strictEqual(z.L('x', 'No such text 123'), 'No such text 123');
  const pat = Object.keys(D).find(k => /^[^{]*\{0\}[^{]*$/.test(k) && !/\{\{/.test(k));
  const filled = pat.replace('{0}', '42');
  assert.strictEqual(z.zhT(filled), D[pat].replace('{0}', '42'));
  assert.strictEqual(z.itemName({ name: 'Berjer', en: 'Armchair' }), D.Armchair);
  assert.deepStrictEqual(Array.from(z.tzMap(['Living', 'Bedroom'])), [D.Living, D.Bedroom]);
});

test('en and tr are untouched by the dictionary', () => {
  const e = sandbox('en', D);
  assert.strictEqual(e.L('Duvar', 'Wall'), 'Wall');
  assert.strictEqual(e.tz('Wall'), 'Wall');
  const t = sandbox('tr', D);
  assert.strictEqual(t.isEN(), false);
  assert.strictEqual(t.L('Duvar', 'Wall'), 'Duvar');
  assert.strictEqual(t.itemName({ name: 'Berjer', en: 'Armchair' }), 'Berjer');
});

test('zh without i18n-zh.js shows English', () => {
  const z = sandbox('zh', undefined);
  assert.strictEqual(z.L('Duvar', 'Wall'), 'Wall');
});

test('DXF import block stays identical with mcp/server.js and calls no 中文 helper directly', () => {
  const { markerBlock } = require('./helpers/repo');
  assert.strictEqual(markerBlock(src, 'DXF-IMPORT'), markerBlock(read('mcp/server.js'), 'DXF-IMPORT'));
  for (const m of ['DXF-IMPORT', 'DXF-EXPORT']) assert.doesNotMatch(markerBlock(src, m), /zhT|tzMap|\btz\(/, m);
});

test('a trailing " (unit)" stays half-width, so the unit box and the ft-in switch still find it', () => {
  for (const [k, v] of Object.entries(D)) {
    const m = / \(([^()]*)\)$/.exec(k);
    if (m && m[1] === 'cm') assert.match(v, / \(cm\)$/, k + ' → ' + v);
    if (m) assert.doesNotMatch(v, /[（）]$/, k + ' → ' + v);
  }
});
