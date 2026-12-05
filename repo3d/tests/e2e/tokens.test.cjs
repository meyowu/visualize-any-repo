// The card must be complete in itself, so it carries its own copy of the colour tokens (in the style's
// card skin) and the role glyphs (PROMPT.md section 8). This test keeps those copies equal to the style's,
// for every style offered. No browser needed.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { styles } = require('./assemble.cjs');

const TPL = path.join(__dirname, '..', '..', 'src', 'repo3d', 'templates');
const card = fs.readFileSync(path.join(TPL, 'card.html'), 'utf8');
const read = (id, ext) => fs.readFileSync(path.join(TPL, 'styles', id + ext), 'utf8');

function block(text, start) {
  const i = text.indexOf(start);
  assert.ok(i >= 0, 'cannot find ' + start);
  let depth = 0;
  for (let j = text.indexOf('{', i); j < text.length; j++) {
    if (text[j] === '{') depth++;
    else if (text[j] === '}' && --depth === 0) return text.slice(i, j + 1);
  }
  throw new Error('unbalanced block after ' + start);
}

function styleTokens(style, theme) {
  const tokens = block(style, 'var TOKENS = {');
  const t = block(tokens, theme + ': {');
  const out = {};
  for (const m of t.matchAll(/'?([A-Za-z0-9]+)'?:\s*'(#[0-9a-f]{6})'/gi)) out[m[1]] = m[2].toLowerCase();
  return out;
}

function cardTokens(css) {
  const out = {};
  for (const m of css.matchAll(/--([a-z0-9]+):\s*(#[0-9a-f]{6})/gi)) out[m[1]] = m[2].toLowerCase();
  return out;
}

// card variable -> style token
const PAIRS = { base: 'base', ink: 'ink', ink2: 'ink2', accent: 'accentChrome', wire: 'wire', 'static': 'static', signal: 'signal', shadow: 'shadow', highlight: 'highlight' };

test('every style offered has a page script and a card skin', () => {
  assert.ok(styles().length >= 2, styles().join(', '));
  for (const id of styles()) assert.ok(fs.existsSync(path.join(TPL, 'styles', id + '.card.css')), `${id}.card.css`);
});

for (const id of styles()) {
  const style = read(id, '.js'), skin = read(id, '.card.css');

  /* the card's colours are the style's: the shared names in PAIRS, and any other card variable named after
     one of the style's tokens */
  test(`${id}: the card carries the same colour tokens as the style, in both themes`, () => {
    const light = cardTokens(block(skin, ':root {'));
    const darkAt = skin.indexOf('@media (prefers-color-scheme: dark)');
    assert.ok(darkAt >= 0, 'the card skin has no dark scheme');
    const dark = cardTokens(block(skin.slice(darkAt), ':root {'));
    for (const [theme, got] of [['light', light], ['dark', dark]]) {
      const want = styleTokens(style, theme);
      for (const [cv, st] of Object.entries(PAIRS)) {
        assert.ok(want[st], `${id}.js has no ${theme} token ${st}`);
        assert.strictEqual(got[cv], want[st], `card --${cv} (${theme}) differs from style ${st}`);
      }
      for (const [cv, value] of Object.entries(got)) {
        if (PAIRS[cv] || !want[cv]) continue;
        assert.strictEqual(value, want[cv], `card --${cv} (${theme}) differs from style ${cv}`);
      }
    }
    assert.deepStrictEqual(Object.keys(dark).sort(), Object.keys(light).sort(), 'both schemes set the same variables');
  });

  /* the card has one glyph table, so every style draws the same role glyphs */
  test(`${id}: the card draws the same role glyphs as the style`, () => {
    assert.strictEqual(block(card, 'var GLYPH = {'), block(style, 'var GLYPH = {'));
  });
}
