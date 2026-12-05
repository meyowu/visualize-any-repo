// Real-world fixtures (examples/): the first screen names every part, the chrome keeps its shape with long
// taglines, and the inspector never breaks a name inside a word. Seating, links and wiring for these maps run
// in the layout, page and wiring suites.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

/* the names in rows that a line break splits inside a word */
const brokenNames = (page, sel) => page.evaluate((s) => {
  const out = [];
  for (const span of document.querySelectorAll(s)) {
    const text = span.firstChild;
    if (!text || text.nodeType !== 3) continue;
    const re = /\S+/g; let m;
    while ((m = re.exec(text.data))) {
      const r = document.createRange(); r.setStart(text, m.index); r.setEnd(text, m.index + m[0].length);
      const tops = new Set([...r.getClientRects()].map((b) => Math.round(b.top)));
      if (tops.size > 1) out.push(span.textContent.trim());
    }
  }
  return out;
}, sel);

for (const name of H.EXAMPLES) {
  for (const theme of H.THEMES) {
    test(`${name}: the first screen names every top-level part and outside system, ${theme}`, async () => {
      const map = H.loadMap(name);
      const t = await H.open(browser, name, 'theme=' + theme);
      try {
        const lm = await H.hook(t.page, 'labelMetrics');
        const want = map.nodes.map((n) => n.id).concat((map.externals || []).map((n) => n.id));
        const missing = want.map((id) => lm.items.find((i) => i.id === id) || { id, visible: false, why: 'no label made' }).filter((i) => !i.visible);
        assert.deepEqual(missing.map((i) => `${i.id}: ${i.why}`), [], 'labels that could not be placed, and why');
        /* and none of them covers another, or the chrome */
        const boxes = lm.items.filter((i) => i.visible).map((i) => [i.id, i.box]);
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i][1], b = boxes[j][1];
          assert.ok(!H.boxesOverlap([a[0] + 1, a[1] + 1, a[2] - 1, a[3] - 1], [b[0] + 1, b[1] + 1, b[2] - 1, b[3] - 1]), `${boxes[i][0]} covers ${boxes[j][0]}`);
        }
        assert.deepEqual(t.errors, []); assert.deepEqual(t.requests, []);
        await H.shot(t.page, `real-${name}-${theme}`);
      } finally { await t.close(); }
    });

    test(`${name}: one row of controls at 1440 px, and the overview does not repeat the tagline, ${theme}`, async () => {
      const map = H.loadMap(name);
      const t = await H.open(browser, name, 'theme=' + theme);
      try {
        const tops = await t.page.$$eval('.r3-controls > *', (els) => els.filter((e) => e.offsetWidth).map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)));
        assert.ok(tops.length > 4);
        assert.ok(Math.max(...tops) - Math.min(...tops) <= 3, `the controls wrap: ${tops}`);
        const brand = await t.page.evaluate(() => { const b = document.querySelector('.r3-brand').getBoundingClientRect(), c = document.querySelector('.r3-controls').getBoundingClientRect(); return { right: b.right, left: c.left }; });
        assert.ok(brand.right <= brand.left, 'the brand stays beside the controls');
        const head = await t.page.textContent('.r3-inspector h2');
        assert.notEqual(head.trim(), (map.repo.tagline || '').trim(), 'the overview headline repeats the tagline');
        const text = await t.page.textContent('.r3-inspector');
        if (map.repo.tagline) assert.ok(!text.includes(map.repo.tagline), 'the tagline is shown once, at the top left');
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });
  }

  test(`${name}: names in the inspector never break inside a word`, async () => {
    const map = H.loadMap(name);
    const t = await H.open(browser, name, '');
    try {
      for (const n of map.nodes) {
        await H.setHash(t.page, 'select=' + n.id);
        assert.deepEqual(await brokenNames(t.page, '.r3-inspector .r3-row > span'), [], `select=${n.id}`);
        /* a note cut short carries the whole of it on hover */
        const cut = await t.page.$$eval('.r3-inspector .r3-row em', (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 && e.title !== e.textContent).length);
        assert.equal(cut, 0, `select=${n.id}: a cut note without its tooltip`);
      }
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });
}
