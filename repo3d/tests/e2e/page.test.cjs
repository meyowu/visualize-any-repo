// Theme, style, offline and URL state (PROMPT.md sections 7.5, 7.6, 7.7, 8.2 and 9).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const parseRgb = (s) => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);

test('theme: the toggle, the URL and prefers-color-scheme switch without rebuilding the scene', async () => {
  const t = await H.open(browser, 'compiler', '', { colorScheme: 'dark' });
  try {
    assert.equal((await H.hook(t.page, 'state')).theme, 'dark', 'follows prefers-color-scheme');
    const tokens = await H.hook(t.page, 'tokens');
    const bg = async () => parseRgb(await t.page.evaluate(() => getComputedStyle(document.body).backgroundColor));
    assert.deepEqual(await bg(), rgb(tokens.dark.base));
    const builds = (await H.hook(t.page, 'counters')).sceneBuilds;
    assert.equal(builds, 1);
    await t.page.click('.r3-controls >> text=Light');
    await H.settled(t.page);
    assert.equal((await H.hook(t.page, 'state')).theme, 'light');
    assert.deepEqual(await bg(), rgb(tokens.light.base));
    assert.match((await H.hook(t.page, 'state')).hash, /theme=light/);
    await t.page.click('.r3-controls >> text=Dark');
    await H.settled(t.page);
    assert.equal((await H.hook(t.page, 'state')).theme, 'dark');
    assert.equal((await H.hook(t.page, 'counters')).sceneBuilds, 1, 'switching theme never rebuilds the scene');
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
  const u = await H.open(browser, 'compiler', 'theme=light', { colorScheme: 'dark' });
  try { assert.equal((await H.hook(u.page, 'state')).theme, 'light', 'the URL wins over the system'); } finally { await u.close(); }
});

for (const theme of H.THEMES) {
  test(`style: contrast and one surface, ${theme}`, async () => {
    const t = await H.open(browser, 'saas', 'theme=' + theme + '&motion=0');
    try {
      const tok = (await H.hook(t.page, 'tokens'))[theme];
      const vars = await t.page.evaluate(() => { const c = getComputedStyle(document.documentElement); return ['--r3-base', '--r3-ink', '--r3-ink-2', '--r3-accent', '--r3-wire'].map((v) => c.getPropertyValue(v).trim()); });
      assert.deepEqual(vars, [tok.base, tok.ink, tok.ink2, tok.accentChrome, tok.wire], 'the page uses the style tokens');
      const base = rgb(tok.base);
      for (const k of ['ink', 'ink2', 'accentChrome']) assert.ok(contrast(rgb(tok[k]), base) >= 4.5, `${k} ${contrast(rgb(tok[k]), base).toFixed(2)}:1`);
      assert.ok(contrast(rgb(tok.wire), base) >= 3, `wire ${contrast(rgb(tok.wire), base).toFixed(2)}:1`);
      /* panels, labels and the page are one surface */
      const bgs = await t.page.evaluate(() => ['.r3-inspector', '.r3-label:not(.is-ext):not(.r3-reveal)', '.r3-app', '.r3-btn'].map((s) => getComputedStyle(document.querySelector(s)).backgroundColor));
      for (const c of bgs) assert.deepEqual(parseRgb(c), base);
      /* text actually drawn in the ink tokens */
      const inks = await t.page.evaluate(() => [getComputedStyle(document.querySelector('.r3-inspector h2')).color, getComputedStyle(document.querySelector('.r3-caption')).color]);
      assert.deepEqual(parseRgb(inks[0]), rgb(tok.ink)); assert.deepEqual(parseRgb(inks[1]), rgb(tok.ink2));
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });

  /* Neumorph's trays are made of the page's own material */
  test(`style: a tray floor of the base colour, ${theme}`, H.onlyIn('neumorph'), async () => {
    const t = await H.open(browser, 'saas', 'theme=' + theme + '&motion=0');
    try {
      const base = rgb((await H.hook(t.page, 'tokens'))[theme].base);
      /* a pixel from a bare tray floor is within 3 % of the base colour */
      const probe = (await H.hook(t.page, 'trays')).map((tr) => tr.probe).find(Boolean);
      assert.ok(probe, 'a bare stretch of floor to sample');
      await t.page.addStyleTag({ content: '.r3-overlay{visibility:hidden}' });
      const st = await t.page.evaluate(() => { const r = document.querySelector('.r3-stage').getBoundingClientRect(); return [r.left, r.top]; });
      const png = await t.page.screenshot({ clip: { x: st[0] + probe[0] - 1, y: st[1] + probe[1] - 1, width: 3, height: 3 } });
      const px = await t.page.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = document.createElement('canvas'); c.width = 3; c.height = 3; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, 3, 3).data; const s = [0, 0, 0]; for (let i = 0; i < 36; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k] / 9; return s;
      }, png.toString('base64'));
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(px[k] - base[k]) / 255 <= 0.03, `floor ${px.map(Math.round)} vs base ${base}`);
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });
}

test('offline: no request, no console error, on every map, with and without derived fields', async () => {
  const runs = H.MAPS.map((m) => [m, {}]);
  /* a map that was never derived: no stats, no revision, no static links, no roles */
  const raw = H.loadMap('saas');
  delete raw.repo.stats; delete raw.repo.revision;
  raw.edges = raw.edges.filter((e) => e.kind !== 'static');
  raw.nodes.forEach((n) => { delete n.stats; delete n.role; (n.children || []).forEach((c) => delete c.stats); });
  runs.push(['saas', { map: raw, tag: 'underived' }]);
  /* hostile strings stay text */
  const hostile = H.loadMap('minimal');
  hostile.repo.name = '</script><script>window.__pwned=1</script>';
  hostile.nodes[0].label = '<img src=x onerror=1> &amp;';
  hostile.repo.purpose = '<!--   -->';
  runs.push(['minimal', { map: hostile, tag: 'hostile' }]);
  for (const [name, opts] of runs) {
    for (const theme of H.THEMES) {
      const t = await H.open(browser, name, 'theme=' + theme, opts);
      try {
        assert.deepEqual(t.requests, [], `${opts.tag || name}: network requests`);
        assert.deepEqual(t.errors, [], `${opts.tag || name}: console errors`);
        const st = await H.hook(t.page, 'state');
        assert.equal(st.renderer, 'webgl');
        assert.ok((await H.hook(t.page, 'seating')).every((s) => s.ok));
        if (theme === 'light') await H.shot(t.page, `page-${opts.tag || name}-${theme}`);
        else await H.shot(t.page, `page-${opts.tag || name}-${theme}`);
        if (opts.tag === 'underived') {
          const sizes = (await H.hook(t.page, 'seating')).filter((s) => !s.isExternal).map((s) => +(s.box.y1 - s.box.y0).toFixed(3));
          assert.ok(sizes.length > 0);
        }
        if (opts.tag === 'hostile') {
          assert.equal(await t.page.evaluate(() => window.__pwned), undefined);
          assert.match(await t.page.textContent('.r3-brand h1'), /<\/script>/);
          assert.match(await t.page.textContent('.r3-label[data-id=lib]'), /<img src=x/);
        }
      } finally { await t.close(); }
    }
  }
});

test('without three.js or with webgl=0 the flat view takes over and says why', async () => {
  for (const [opts, hash] of [[{ noThree: true, tag: 'nothree' }, ''], [{}, 'webgl=0&select=gateway']]) {
    const t = await H.open(browser, 'saas', hash, opts);
    try {
      const st = await H.hook(t.page, 'state');
      assert.equal(st.renderer, 'svg');
      assert.ok(await t.page.isVisible('.r3-flat'));
      assert.equal(await t.page.isVisible('canvas'), false);
      assert.match(await t.page.textContent('.r3-flatnote'), /Flat view/);
      assert.ok((await H.hook(t.page, 'seating')).every((s) => s.ok), 'the plan is built without three.js');
      assert.ok((await H.hook(t.page, 'links')).every((l) => l.onAxis && l.clearsParts));
      assert.deepEqual(t.errors, []);
      assert.deepEqual(t.requests, []);
      if (hash) { assert.equal(st.selection.id, 'gateway'); assert.match(st.hash, /webgl=0/); }
    } finally { await t.close(); }
  }
});

test('URL state round-trips, from the hash and from the query string', async () => {
  const hash = 'theme=dark&motion=0&az=-41&el=24&open=orders&select=orders&panel=0';
  const t = await H.open(browser, 'stress', hash);
  try {
    const st = await H.hook(t.page, 'state');
    assert.equal(st.theme, 'dark'); assert.equal(st.motion, false); assert.deepEqual(st.open, ['orders']);
    assert.deepEqual(st.selection, { type: 'part', id: 'orders' }); assert.equal(st.panel, false);
    const cam = await H.hook(t.page, 'cameraState');
    assert.ok(Math.abs(cam.az + 41) < 0.01 && Math.abs(cam.el - 24) < 0.01);
    const written = new URLSearchParams(st.hash.slice(1));
    for (const [k, v] of new URLSearchParams(hash)) assert.equal(written.get(k), v, `${k} written back`);
    /* a link, a bus and a tour */
    const W = await H.hook(t.page, 'wiring');
    const link = (await H.hook(t.page, 'links'))[0].id, bus = W.buses[0].id;
    await H.setHash(t.page, 'select=link:' + encodeURIComponent(link));
    assert.deepEqual((await H.hook(t.page, 'state')).selection, { type: 'link', id: link });
    assert.match(await t.page.textContent('.r3-inspector'), /Evidence|Links behind this one/);
    await H.setHash(t.page, 'select=' + encodeURIComponent(bus));
    assert.deepEqual((await H.hook(t.page, 'state')).selection, { type: 'bus', id: bus });
    await H.setHash(t.page, 'tour=3');
    const s3 = await H.hook(t.page, 'state');
    assert.equal(s3.tour.step, 2); assert.equal(s3.selection, null);
    assert.equal(new URLSearchParams(s3.hash.slice(1)).get('tour'), '3');
  } finally { await t.close(); }
  const q = await H.open(browser, 'dense', '', { query: 'select=graph&theme=dark' });
  try {
    const st = await H.hook(q.page, 'state');
    assert.deepEqual(st.selection, { type: 'part', id: 'graph' });
    assert.equal(st.theme, 'dark');
    assert.match(st.hash, /select=graph/);
  } finally { await q.close(); }
});

test('inspector: overview, part, link and bus views carry what the specification lists', async () => {
  const t = await H.open(browser, 'saas', '');
  try {
    let text = await t.page.textContent('.r3-inspector');
    for (const s of ['A monorepo for a multi-tenant SaaS', 'TypeScript', 'Layers, surface to foundation', 'Entry points', 'A ping becomes a notification']) assert.ok(text.includes(s), s);
    assert.ok(await t.page.$('.r3-langbar i'));
    await H.setHash(t.page, 'select=tracking');
    text = await t.page.textContent('.r3-inspector');
    for (const s of ['Service', 'Services layer', 'Owns shipments and legs', 'Responsibilities', 'Inside (3)', 'ETA model', 'Entry points', 'services/tracking/cmd/trackingd/main.go:30', 'Key files', 'Reaches', 'Reached by', 'Copy']) assert.ok(text.includes(s), s);
    await t.page.click('.r3-inspector >> text=→ Notifier');
    await H.settled(t.page);
    assert.deepEqual((await H.hook(t.page, 'state')).selection, { type: 'link', id: 'tracking>notifier:data' });
    text = await t.page.textContent('.r3-inspector');
    for (const s of ['Tracking → Notifier', 'shipment.events', 'services/tracking/internal/events/publish.go:34', 'Evidence']) assert.ok(text.includes(s), s);
    await t.page.click('.r3-inspector >> text=Show its bus');
    await H.settled(t.page);
    const sel = (await H.hook(t.page, 'state')).selection;
    assert.equal(sel.type, 'bus');
    text = await t.page.textContent('.r3-inspector');
    for (const s of ['Services', 'Links on this bus', 'Data flow']) assert.ok(text.includes(s), s);
    await t.page.click('.r3-inspector .r3-back');
    await H.settled(t.page);
    assert.equal((await H.hook(t.page, 'state')).selection, null);
  } finally { await t.close(); }
  /* a bottom sheet under 880 px */
  const n = await H.open(browser, 'saas', 'select=gateway', { viewport: { width: 760, height: 1000 } });
  try {
    const box = await n.page.evaluate(() => { const r = document.querySelector('.r3-inspector').getBoundingClientRect(); return [r.top, r.width]; });
    assert.ok(box[0] > 400 && box[1] > 600, 'the inspector sits under the scene');
    assert.ok((await H.hook(n.page, 'seating')).every((s) => s.ok));
    await H.shot(n.page, 'narrow');
  } finally { await n.close(); }
});

test('device pixel ratio is capped and draw calls stay within budget on stress', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  try {
    await page.goto('file://' + H.pageFor('stress'));
    await page.waitForFunction(() => window.__r3d && window.__r3d.state().ready);
    await page.waitForTimeout(400);
    const [w, cw] = await page.evaluate(() => { const c = document.querySelector('canvas'); return [c.clientWidth, c.width]; });
    const tun = await page.evaluate(() => window.__r3d.tuning());
    assert.ok(cw <= w * tun.pixelRatioCap + 1, `canvas ${cw}px for ${w} css px`);
    const c = await page.evaluate(() => window.__r3d.counters());
    assert.ok(c.drawCalls > 0 && c.drawCalls <= 300, `${c.drawCalls} draw calls`);
  } finally { await ctx.close(); }
});
