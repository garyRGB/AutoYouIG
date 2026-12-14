'use strict';
/* Collects every English UI string in app.js that the 中文 (zh) dictionary in i18n-zh.js must cover.
   Sources: L(tr, en) second arguments, `isEN() ? en : tr` branches, [tr, en] pair arrays (used as L(...pair)),
   the *_EN tables, `en: '…'` catalog properties and the TOOLS / CAT_DEFS rows.
   A template literal or `'a' + x + 'b'` becomes a pattern key with {0}, {1}… where the runtime values go,
   the same form zhT() in app.js matches at runtime. Zero dependencies; used by tests/i18n-zh.test.js. */

const QUOTES = new Set(["'", '"', '`']);

/* If src[j] is the '/' of a regex literal (it stands where a value is expected), returns the index just past
   the regex and its flags; otherwise -1. Keeps quotes inside /["'`]/ from being read as strings. */
function regexEnd(src, j) {
  if (src[j] !== '/' || src[j + 1] === '/' || src[j + 1] === '*') return -1;
  let k = j - 1; while (k >= 0 && /\s/.test(src[k])) k--;
  const prev = k < 0 ? '' : src[k];
  if (prev && !/[(,=:[!&|?{};+\-*%<>~^]/.test(prev) && !/\b(return|typeof|case|in|of|void|delete|throw)$/.test(src.slice(Math.max(0, k - 7), k + 1))) return -1;
  let i = j + 1, cls = false;
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') return -1;
    if (c === '\\') { i += 2; continue; }
    if (cls) { if (c === ']') cls = false; }
    else if (c === '[') cls = true;
    else if (c === '/') { i++; while (/[a-z]/.test(src[i] || '')) i++; return i; }
    i++;
  }
  return -1;
}

function unescapeJs(s) {
  return s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r?\n|.)/g, (m, e) => {
    if (e[0] === 'u') return String.fromCodePoint(parseInt(e[1] === '{' ? e.slice(2, -1) : e.slice(1), 16));
    if (e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e === '\n' || e === '\r\n') return '';
    return { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' }[e] ?? e;
  });
}

/* Reads the string / template literal starting at src[i]; returns { end, pieces } where pieces alternate
   cooked text and null (a ${…} expression). end is the index just past the closing quote. */
function readLiteral(src, i) {
  const q = src[i]; let j = i + 1, raw = '';
  const pieces = [];
  while (j < src.length) {
    const c = src[j];
    if (c === '\\') { raw += c + src[j + 1]; j += 2; continue; }
    if (c === q) { pieces.push(unescapeJs(raw)); return { end: j + 1, pieces }; }
    if (q === '`' && c === '$' && src[j + 1] === '{') {
      pieces.push(unescapeJs(raw)); raw = '';
      j = skipBalanced(src, j + 1); pieces.push(null); continue;
    }
    if (q !== '`' && c === '\n') return null; // not a real string (regex, comment…)
    raw += c; j++;
  }
  return null;
}

/* src[i] is an opening bracket; returns the index just past its partner, skipping strings and comments. */
function skipBalanced(src, i) {
  const open = src[i], close = { '(': ')', '[': ']', '{': '}' }[open];
  let depth = 0, j = i;
  while (j < src.length) {
    const c = src[j];
    if (QUOTES.has(c)) { const r = readLiteral(src, j); j = r ? r.end : j + 1; continue; }
    if (c === '/') { const re = regexEnd(src, j); if (re > 0) { j = re; continue; } }
    if (c === '/' && src[j + 1] === '/') { j = src.indexOf('\n', j); if (j < 0) return src.length; continue; }
    if (c === '/' && src[j + 1] === '*') { j = src.indexOf('*/', j + 2) + 2; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return j + 1; }
    j++;
  }
  return src.length;
}

/* Reads one expression from src[i] up to a top-level stop char (default , or ) or ]); returns { end, text }. */
function readExpr(src, i, stops = ',)]}') {
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (QUOTES.has(c)) { const r = readLiteral(src, j); j = r ? r.end : j + 1; continue; }
    if (c === '/') { const re = regexEnd(src, j); if (re > 0) { j = re; continue; } }
    if (c === '(' || c === '[' || c === '{') { j = skipBalanced(src, j); continue; }
    if (c === '/' && src[j + 1] === '/') { j = src.indexOf('\n', j); continue; }
    if (stops.includes(c)) break;
    if (c === ';') break;
    j++;
  }
  return { end: j, text: src.slice(i, j) };
}

/* Splits an expression at top-level occurrences of the single char sep. */
function splitTop(text, sep) {
  const out = []; let j = 0, last = 0;
  while (j < text.length) {
    const c = text[j];
    if (QUOTES.has(c)) { const r = readLiteral(text, j); j = r ? r.end : j + 1; continue; }
    if (c === '(' || c === '[' || c === '{') { j = skipBalanced(text, j); continue; }
    if (c === sep) { out.push(text.slice(last, j)); last = j + 1; }
    j++;
  }
  out.push(text.slice(last));
  return out;
}

/* A whole token that is exactly one literal → its pieces; otherwise null. */
function asLiteral(tok) {
  const t = tok.trim();
  if (!t || !QUOTES.has(t[0])) return null;
  const r = readLiteral(t, 0);
  return r && r.end === t.length ? r.pieces : null;
}

/* Turns an expression into keys: a concatenation of literals and values → one pattern key; a ternary or
   anything else → every literal found inside, each as its own key. */
function keysOfExpr(text) {
  const t = text.trim();
  if (!t) return [];
  const hasTernary = splitTop(t, '?').length > 1;
  if (!hasTernary) {
    const toks = splitTop(t, '+');
    let pat = '', n = 0, anyLit = false;
    for (const tok of toks) {
      const lit = asLiteral(tok);
      if (lit) { anyLit = true; for (const p of lit) pat += p === null ? `{${n++}}` : p.replace(/[{}]/g, m => m + m); }
      else pat += `{${n++}}`;
    }
    if (anyLit) return [pat];
  }
  return allLiterals(t);
}

function allLiterals(text) {
  const out = []; let j = 0;
  while (j < text.length) {
    const c = text[j];
    if (QUOTES.has(c)) {
      const r = readLiteral(text, j);
      if (r) { let n = 0, pat = ''; for (const p of r.pieces) pat += p === null ? `{${n++}}` : p.replace(/[{}]/g, m => m + m); out.push(pat); j = r.end; continue; }
    }
    if (c === '/' && text[j + 1] === '/') { const k = text.indexOf('\n', j); j = k < 0 ? text.length : k; continue; }
    j++;
  }
  return out;
}

const isId = c => /[A-Za-z0-9_$.]/.test(c || '');

function extract(src) {
  const keys = new Map(); // key -> first line
  const lineOf = i => src.slice(0, i).split('\n').length;
  const add = (k, i) => {
    if (typeof k !== 'string') return;
    if (!/[A-Za-z]{2}/.test(k.replace(/\{\d+\}/g, ''))) return; // nothing to translate
    if (/^(en|tr)(-[A-Z]{2})?$/.test(k)) return;
    if (/;\s*$|^\s|^#|^AcDb|\{\{\s*$|^(HEADER|DATA|ENDSEC|FILE_|END-ISO)/.test(k)) return; // shader / IFC / DXF code, not UI text
    if (!keys.has(k)) keys.set(k, lineOf(i));
  };
  let m;
  // 1) L(tr, en)
  const reL = /(^|[^A-Za-z0-9_$.])L\(/g;
  while ((m = reL.exec(src))) {
    const s = m.index + m[0].length;
    if (src.startsWith('...', s)) continue;
    const a = readExpr(src, s);
    if (src[a.end] !== ',') continue;
    const b = readExpr(src, a.end + 1);
    for (const k of keysOfExpr(b.text)) add(k, s);
  }
  // 2) isEN() ? en : tr
  const reE = /isEN\(\)\s*\?/g;
  while ((m = reE.exec(src))) {
    const s = m.index + m[0].length;
    const e = readExpr(src, s, ':,)]}');
    for (const k of keysOfExpr(e.text)) add(k, s);
  }
  // 3) [tr, en] pairs (two string literals), used as L(...pair)
  const reP = /\[\s*(['"`])/g;
  while ((m = reP.exec(src))) {
    const s = m.index;
    if (isId(src[s - 1]) && src[s - 1] !== ' ') continue; // indexing like a['x'] → skip
    const end = skipBalanced(src, s);
    const parts = splitTop(src.slice(s + 1, end - 1), ',');
    if (parts.length !== 2 && !(parts.length === 3 && !parts[2].trim())) continue;
    const a = asLiteral(parts[0]), b = asLiteral(parts[1]);
    if (!a || !b) continue;
    const ta = a.join(''), tb = b.join('');
    if (ta === tb) continue;
    for (const k of keysOfExpr(parts[1])) add(k, s);
  }
  // 4) *_EN tables and DEFAULT_MAP_TR_EN values
  const reT = /const ([A-Z0-9_]+_EN|DEFAULT_MAP_TR_EN) = /g;
  while ((m = reT.exec(src))) {
    const s = m.index + m[0].length;
    if (!/[[{]/.test(src[s])) continue;
    const body = src.slice(s, skipBalanced(src, s));
    if (m[1] === 'DEFAULT_MAP_TR_EN') {
      const re2 = /:\s*(['"])((?:\\.|(?!\1).)*)\1/g; let q;
      while ((q = re2.exec(body))) add(unescapeJs(q[2]), s);
    } else if (body[0] === '{') {
      const re2 = /:\s*(?=['"`])/g; let q;
      while ((q = re2.exec(body))) { const e = readExpr(body, q.index + q[0].length, ',}'); for (const k of keysOfExpr(e.text)) add(k, s); }
    } else for (const k of allLiterals(body)) add(k, s);
  }
  // 5) en: '…' properties (openings, templates, presets)
  const reN = /(^|[^A-Za-z0-9_$.])en:\s*(?=['"`])/g;
  while ((m = reN.exec(src))) {
    const s = m.index + m[0].length;
    const e = readExpr(src, s, ',}');
    for (const k of keysOfExpr(e.text)) add(k, s);
  }
  // 6) TOOLS rows [id, icon, tr, key, en] and CAT_DEFS rows [… , ad_en]
  for (const [name, idx] of [['TOOLS', 4], ['CAT_DEFS', 9]]) {
    const s = src.indexOf(`const ${name} = [`); if (s < 0) continue;
    const st = src.indexOf('[', s), body = src.slice(st, skipBalanced(src, st));
    const reR = /\[\s*'/g; let q;
    while ((q = reR.exec(body))) {
      if (q.index === 0) continue;
      const end = skipBalanced(body, q.index);
      const parts = splitTop(body.slice(q.index + 1, end - 1), ',');
      const lit = parts[idx] && asLiteral(parts[idx]);
      if (lit) add(lit.join(''), st + q.index);
      reR.lastIndex = end;
    }
  }
  // 7) a Turkish text followed by its English text in any list or call ('Geri al', 'Undo'), e.g. table rows
  //    [id, tr, en] or helper calls bt('undo', '↶', 'Geri al', 'Undo') that end in L(tr, en) at runtime
  const lits = [];
  for (let j = 0; j < src.length;) {
    const c = src[j];
    if (c === '/' && src[j + 1] === '/') { const k = src.indexOf('\n', j); j = k < 0 ? src.length : k; continue; }
    if (c === '/' && src[j + 1] === '*') { j = src.indexOf('*/', j + 2) + 2; continue; }
    if (c === '/') { const re = regexEnd(src, j); if (re > 0) { j = re; continue; } }
    if (QUOTES.has(c)) { const r = readLiteral(src, j); if (r) { lits.push({ s: j, e: r.end, p: r.pieces }); j = r.end; continue; } }
    j++;
  }
  const txt = p => { let n = 0; return p.map(x => (x === null ? `{${n++}}` : x.replace(/[{}]/g, q => q + q))).join(''); };
  const TR = /[çğıöşüÇĞİÖŞÜ]/;
  for (let k = 0; k + 1 < lits.length; k++) {
    const a = lits[k], b = lits[k + 1];
    if (!/^\s*,\s*$/.test(src.slice(a.e, b.s))) continue;
    const A = txt(a.p), B = txt(b.p);
    if (A === B || TR.test(B) || /^[a-z0-9_-]+$/.test(B) || /^[A-Z0-9_]+$/.test(B)) continue;
    if (!(TR.test(A) || (/ /.test(A) && / /.test(B)) || (/^[A-ZÇĞİÖŞÜ]/.test(A) && /^[^a-z]/.test(B)))) continue;
    add(B, a.s);
  }
  return keys;
}

module.exports = { extract, readLiteral, keysOfExpr };
