// Source audit of the studio templates and the card (PROMPT.md section 8), and the footprint table against the geometry.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.cjs');

const DIR = path.join(__dirname, '..', '..', 'src', 'repo3d', 'templates');
const STYLE_FILES = fs.readdirSync(path.join(DIR, 'styles')).filter((f) => /\.(js|card\.css)$/.test(f)).sort().map((f) => 'styles/' + f);
const FILES = ['engine.js', 'studio.css', 'card.html'].concat(STYLE_FILES);
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');

const BANNED = [
  ['@import', /@import/i], ['fetch(', /fetch\s*\(/], ['XMLHttpRequest', /XMLHttpRequest/], ['WebSocket', /WebSocket/],
  ['EventSource', /EventSource/], ['sendBeacon', /sendBeacon/], ['<iframe>', /<iframe/i], ['<object>', /<object/i],
  ['<embed>', /<embed/i], ['<base>', /<base[\s>]/i], ['eval', /eval/], ['new Function', /new\s+Function/],
  ['innerHTML', /innerHTML/], ['outerHTML', /outerHTML/], ['insertAdjacentHTML', /insertAdjacentHTML/],
  ['document.write', /document\.write/], ['Math.random', /Math\.random/], ['protocol-relative URL', /["'(\s]\/\/[a-z0-9-]+\.[a-z]/i],
];
const ALLOWED_URLS = new Set(['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml']);

for (const f of FILES) {
  test(`audit: ${f} holds no banned construct and no outside URL`, () => {
    const src = read(f);
    for (const [name, re] of BANNED) assert.ok(!re.test(src), `${f} contains ${name}`);
    const urls = src.match(/[a-z][a-z0-9+.-]*:\/\/[^\s'"`)<>]*/gi) || [];
    for (const u of urls) assert.ok(ALLOWED_URLS.has(u), `${f} contains the URL ${u}`);
  });
}

test('audit: the engine knows no colours, and every style registers a look', () => {
  const src = read('engine.js');
  assert.ok(!/#[0-9a-f]{3,8}\b(?![-\w])/i.test(src.replace(/'#'|"#"/g, '')), 'a hex colour in engine.js');
  assert.ok(!/rgba?\(/.test(src), 'an rgb() colour in engine.js');
  for (const f of STYLE_FILES.filter((f) => f.endsWith('.js'))) assert.ok(/R3\.style\(/.test(read(f)), f + ' registers no style');
  assert.ok(!/R3\.style\(/.test(src), 'the engine registers a style');
});

test('the footprint table matches the measured geometry', async () => {
  const browser = await H.launch();
  try {
    const t = await H.open(browser, 'saas', '');
    try {
      const fp = await H.hook(t.page, 'footprints');
      for (const [role, { measured, table }] of Object.entries(fp)) {
        assert.ok(measured, `${role} was not measured`);
        /* every extent the table gives (a style may give more than the box: Atelier gives the radius round the foot) */
        for (const k of ['x0', 'x1', 'z0', 'z1', 'top']) assert.ok(k in table, `${role}: the table has no ${k}`);
        assert.deepEqual(Object.keys(measured).sort(), Object.keys(table).sort(), `${role}: the table and the measure give the same extents`);
        for (const k of Object.keys(table)) assert.ok(Math.abs(measured[k] - table[k]) < 0.006, `${role}.${k}: table ${table[k]}, measured ${measured[k]}`);
      }
    } finally { await t.close(); }
  } finally { await browser.close(); }
});
