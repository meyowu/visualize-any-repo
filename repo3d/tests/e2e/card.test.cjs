// The card (PROMPT.md 7.9 and 8.9), built through the real CLI: small, offline, every layer and part named,
// one riser per bus with its count, both colour schemes, and no sideways scrolling on a narrow screen.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const H = require('./harness.cjs');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(H.OUT, 'cards');
/* dense has 21 top-level parts and the CLI refuses it (budget.top_nodes): it is not a buildable map */
const NAMES = ['saas', 'stress', 'minimal'].concat(H.EXAMPLES);

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

/* the page colour of each scheme: the style's own base token */
const STYLE_JS = fs.readFileSync(path.join(ROOT, 'src', 'repo3d', 'templates', 'styles', H.STYLE + '.js'), 'utf8');
const BASE = Object.fromEntries(['light', 'dark'].map((theme) => {
  const at = STYLE_JS.indexOf('var TOKENS = {'), from = STYLE_JS.indexOf(theme + ': {', at);
  const hex = /base:\s*'#([0-9a-f]{6})'/i.exec(STYLE_JS.slice(from))[1];
  return [theme, `rgb(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)})`];
}));

function build(name) {
  const dir = path.join(OUT, name), src = path.join(OUT, name + '.json');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(src, JSON.stringify(H.loadMap(name), null, 1));
  const r = spawnSync('python3', ['-m', 'repo3d', 'build', src, '--card', '--style', H.STYLE, '--out', dir], { cwd: ROOT, env: { ...process.env, PYTHONPATH: path.join(ROOT, 'src') }, encoding: 'utf8' });
  const res = JSON.parse(r.stdout);
  assert.equal(res.ok, true, `${name}: ${JSON.stringify(res.errors)}`);
  return res.outputs;
}
/* what the card must draw, worked out from the map: layers, top-level parts, and buses between layers */
function expected(map) {
  const top = {}, layerOf = {};
  map.nodes.forEach((n) => { const walk = (c) => { top[c.id] = n.id; (c.children || []).forEach(walk); }; walk(n); layerOf[n.id] = n.layer; });
  (map.externals || []).forEach((x) => { top[x.id] = x.id; });
  const kindOf = (k) => (k === 'data' || k === 'static' ? k : 'call');
  const seen = new Set(), edges = [];
  for (const e of map.edges) {
    const key = e.from + '>' + e.to + ':' + kindOf(e.kind);
    if (!top[e.from] || !top[e.to] || e.from === e.to || seen.has(key)) continue;
    seen.add(key); edges.push({ a: top[e.from], b: top[e.to], kind: kindOf(e.kind) });
  }
  (map.externals || []).forEach((x) => {
    const e = edges.find((q) => (q.a === x.id && layerOf[q.b]) || (q.b === x.id && layerOf[q.a]));
    layerOf[x.id] = e ? layerOf[e.a === x.id ? e.b : e.a] : map.layers[0].id;
  });
  const idx = Object.fromEntries(map.layers.map((l, i) => [l.id, i]));
  const buses = {};
  for (const e of edges) {
    const la = idx[layerOf[e.a]], lb = idx[layerOf[e.b]];
    if (la === lb) continue;
    const key = map.layers[Math.min(la, lb)].id + '|' + map.layers[Math.max(la, lb)].id + '|' + e.kind;
    buses[key] = (buses[key] || 0) + 1;
  }
  return { buses };
}

for (const name of NAMES) {
  test(`card: ${name}`, async () => {
    const out = build(name), map = H.loadMap(name), want = expected(map);
    assert.ok(out.card_bytes < 150 * 1024, `${out.card_bytes} bytes`);
    const text = fs.readFileSync(out.card, 'utf8');
    assert.ok(!text.includes('THREE') && !text.includes('Repo3D'), 'the card never carries the studio or three.js');
    for (const [scheme, width] of [['light', 1200], ['dark', 1200], ['light', 400], ['dark', 400]]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
      const page = await context.newPage(), errors = [], requests = [], url = 'file://' + out.card;
      page.on('request', (r) => { if (r.url() !== url) requests.push(r.url()); });
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await page.goto(url); await page.waitForTimeout(100);
        assert.deepEqual(errors, [], `${scheme} ${width}: console errors`);
        assert.deepEqual(requests, [], `${scheme} ${width}: network`);
        /* every layer and top-level part is named */
        for (const l of map.layers) assert.equal(await page.getAttribute(`[data-caption="${l.id}"]`, 'aria-label'), l.label || l.id, `layer ${l.id}`);
        for (const n of map.nodes) {
          const g = await page.$(`[data-part="${n.id}"]`);
          assert.ok(g, `part ${n.id}`);
          assert.equal(await g.$eval('title', (t) => t.textContent), n.label || n.id);
          assert.ok((await g.$eval('text', (t) => t.textContent)).length > 0);
        }
        assert.equal(await page.textContent('h1'), map.repo.name);
        /* one riser per bus, with its count */
        const drawn = await page.$$eval('[data-bus]', (els) => els.map((e) => [e.dataset.bus, +e.dataset.count, e.querySelectorAll('line').length]));
        assert.deepEqual(Object.fromEntries(drawn.map((d) => [d[0], d[1]])), want.buses);
        assert.ok(drawn.every((d) => d[2] === 1), 'one riser each');
        const labels = await page.$$eval('[data-bus]', (els) => els.length);
        assert.equal(labels, await page.$$eval('.rlabel', (els) => els.length), 'each riser is labelled');
        /* the scheme is followed, and nothing scrolls sideways */
        const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        assert.equal(bg, BASE[scheme]);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width} px: horizontal overflow`);
        await page.screenshot({ path: path.join(OUT, `${name}-${scheme}-${width}.png`), fullPage: true });
      } finally { await context.close(); }
    }
  });
}
