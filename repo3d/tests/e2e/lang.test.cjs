// Languages (PROMPT.md sections 5 and 7.10): a map that carries a translation can be read in each of its
// languages, switched in place. The words change; the scene, the camera and the selection do not.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

const walk = (nodes) => nodes.flatMap((n) => [n, ...walk(n.children || [])]);
/* a stand-in German: every text with its first letter swapped, so it keeps its width and can be told apart */
const mk = (s) => 'Ü' + s.slice(1);
function translated() {
  const map = H.loadMap('saas');
  const t = { repo: { tagline: mk(map.repo.tagline), purpose: mk(map.repo.purpose) }, layers: {}, nodes: {}, edges: {}, tours: [] };
  map.layers.forEach((l) => { t.layers[l.id] = { label: mk(l.label) }; });
  walk(map.nodes).concat(map.externals || []).forEach((n) => { t.nodes[n.id] = { label: mk(n.label) }; if (n.summary) t.nodes[n.id].summary = mk(n.summary); });
  map.edges.filter((e) => e.label).forEach((e) => { t.edges[`${e.from}>${e.to}:${e.kind}`] = { label: mk(e.label) }; });
  map.tours.forEach((tour) => t.tours.push({ title: mk(tour.title), steps: tour.steps.map((s) => ({ title: mk(s.title), body: mk(s.body) })) }));
  map.translations = { de: t };
  return { map, names: Object.fromEntries(walk(map.nodes).concat(map.externals || []).map((n) => [n.id, n.label])) };
}
const shown = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.r3-overlay .r3-label[data-id]')].map((e) => [e.dataset.id, e.querySelector('span').textContent])));
const text = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);

test('a map in one language offers no switch', async () => {
  const t = await H.open(browser, 'saas');
  try {
    assert.equal(await t.page.$('.r3-langswitch') === null, true, 'no language switch');
    const st = await H.hook(t.page, 'state');
    assert.deepEqual(st.langs, ['en']);
    assert.equal(st.lang, 'en');
  } finally { await t.close(); }
});

for (const [rname, rhash] of H.RENDERERS) {
  test(`switching language changes the words, not the scene: ${rname}`, async () => {
    const { map, names } = translated();
    const t = await H.open(browser, 'saas', 'select=tracking' + (rhash ? '&' + rhash : ''), { map, tag: 'saas-de' });
    try {
      const st0 = await H.hook(t.page, 'state');
      assert.deepEqual(st0.langs, ['en', 'de']);
      assert.equal(st0.lang, 'en', 'an English reader gets the map\'s own language');
      assert.deepEqual(await t.page.$$eval('.r3-langswitch button', (bs) => bs.map((b) => [b.dataset.lang, b.textContent, b.getAttribute('aria-pressed')])),
        [['en', 'English', 'true'], ['de', 'Deutsch', 'false']]);
      for (const [id, s] of Object.entries(await shown(t.page))) assert.equal(s, names[id], `${id} is labelled in English`);
      const builds = (await H.hook(t.page, 'counters')).sceneBuilds, writes = await H.hook(t.page, 'cameraWrites'), cam = await H.hook(t.page, 'cameraState');

      await t.page.click('.r3-langswitch button[data-lang="de"]');
      await H.settled(t.page);
      const st = await H.hook(t.page, 'state');
      assert.equal(st.lang, 'de');
      assert.match(st.hash, /(^#|&)lang=de(&|$)/);
      assert.equal(await t.page.evaluate(() => document.documentElement.lang), 'de');
      const labels = await shown(t.page);
      assert.ok(Object.keys(labels).length > 5);
      for (const [id, s] of Object.entries(labels)) assert.equal(s, mk(names[id]), `${id} is labelled in German`);
      const lm = await H.hook(t.page, 'labelMetrics');
      assert.ok(lm.visible > 5 && !lm.settlePending, 'the labels were measured and placed again');
      assert.equal(await text(t.page, '.r3-inspector h2'), mk(names.tracking), 'the inspector speaks German');
      assert.equal(await text(t.page, '.r3-brand p'), mk(map.repo.tagline));
      assert.equal(await text(t.page, '.r3-caption b'), mk(map.layers[0].label));
      assert.equal(await text(t.page, '.r3-ol-item[data-id="tracking"] span'), mk(names.tracking), 'the outline too');
      assert.deepEqual(st.selection, { type: 'part', id: 'tracking' }, 'the selection stays');
      assert.equal((await H.hook(t.page, 'counters')).sceneBuilds, builds, 'nothing was rebuilt');
      assert.equal(await H.hook(t.page, 'cameraWrites'), writes, 'the camera was not touched');
      assert.deepEqual(await H.hook(t.page, 'cameraState'), cam);

      /* search finds a part by its name in either language */
      await t.page.fill('.r3-search-input', names.billing.toLowerCase());
      assert.ok((await H.hook(t.page, 'state')).search.results.includes('billing'), 'by its English name');
      await t.page.fill('.r3-search-input', mk(names.billing).slice(0, 5).toLowerCase());
      assert.ok((await H.hook(t.page, 'state')).search.results.includes('billing'), 'by its German name');
      await t.page.fill('.r3-search-input', '');

      /* the tour is told in German too, and L reads the map in its next language */
      await H.setHash(t.page, 'lang=de&tour=1' + (rhash ? '&' + rhash : ''));
      assert.equal(await text(t.page, '.r3-inspector h3'), mk(map.tours[0].steps[0].title));
      await t.page.focus('.r3-canvas:not([hidden]), .r3-flat');
      await t.page.keyboard.press('l');
      await H.settled(t.page);
      assert.equal((await H.hook(t.page, 'state')).lang, 'en');
      assert.equal(await text(t.page, '.r3-inspector h3'), map.tours[0].steps[0].title);
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });
}

test('a page opens in the URL\'s language, else the reader\'s when the map has it, else its own', async () => {
  const { map } = translated();
  const file = H.pageFor('saas', { map, tag: 'saas-de' });
  for (const [locale, hash, want, inUrl] of [['de-AT', '', 'de', false], ['fr-FR', '', 'en', false], ['en-US', 'lang=de', 'de', true], ['de-DE', 'lang=en', 'en', true], ['en-US', 'lang=xx', 'en', false]]) {
    const t = await H.open(browser, 'saas', hash, { file, locale });
    try {
      const st = await H.hook(t.page, 'state');
      assert.equal(st.lang, want, `${locale} ${hash}`);
      assert.equal(/lang=/.test(st.hash), inUrl, `${locale} ${hash}: the URL names a language only when one was chosen`);
    } finally { await t.close(); }
  }
});
