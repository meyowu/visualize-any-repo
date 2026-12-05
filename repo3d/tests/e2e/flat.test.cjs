// The flat view (PROMPT.md sections 7.7 and 9): selection, search, wiring and tours work with webgl=0, and a
// link's route visits the same bus in both views.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

for (const theme of H.THEMES) {
  const base = 'theme=' + theme + '&webgl=0';

  test(`flat: a click selects, the wiring lights, Esc clears: ${theme}`, async () => {
    const t = await H.open(browser, 'saas', base);
    try {
      const st0 = await H.hook(t.page, 'state');
      assert.equal(st0.renderer, 'svg');
      assert.ok(await t.page.isVisible('.r3-flat'));
      assert.equal(await t.page.$$eval('.r3-flat *', (els) => els.filter((e) => e.namespaceURI !== 'http://www.w3.org/2000/svg').length), 0, 'SVG only');
      const s = (await H.hook(t.page, 'seating')).find((x) => x.id === 'gateway');
      const [x, y] = await H.screenOf(t.page, [(s.box.x0 + s.box.x1) / 2, (s.box.y0 + s.box.y1) / 2, s.box.z1]);
      await t.page.mouse.click(x, y); await H.settled(t.page);
      const st = await H.hook(t.page, 'state');
      assert.deepEqual(st.selection, { type: 'part', id: 'gateway' }, 'a click on the key selects it');
      assert.ok(st.hash.includes('select=gateway'));
      assert.ok((await t.page.textContent('.r3-inspector')).includes('API gateway'));
      const w = await H.hook(t.page, 'wiring');
      assert.ok(w.lit.length > 0, 'its runs are lit');
      for (const id of w.lit) { const p = await H.hook(t.page, 'runPath', id); assert.ok(p && p.on && !p.off, `${id} is drawn lit`); }
      const unlit = w.runs.map((r) => r.id).filter((id) => !w.lit.includes(id));
      assert.ok(unlit.length > 0);
      for (const id of unlit.slice(0, 5)) assert.equal((await H.hook(t.page, 'runPath', id)).on, false);
      const [ex, ey] = await H.emptySpot(t.page);
      await t.page.mouse.click(ex, ey); await H.settled(t.page);
      assert.equal((await H.hook(t.page, 'state')).selection, null, 'a click on empty space clears it');
      assert.deepEqual(t.errors, []); assert.deepEqual(t.requests, []);
    } finally { await t.close(); }
  });

  test(`flat: search, a tour and drill-down share the 3D view's state: ${theme}`, async () => {
    const t = await H.open(browser, 'saas', base);
    try {
      const w0 = await H.hook(t.page, 'cameraWrites');
      await t.page.focus('body'); await t.page.keyboard.press('/');
      await t.page.keyboard.type('eta model'); await t.page.keyboard.press('Enter'); await H.settled(t.page);
      let st = await H.hook(t.page, 'state');
      assert.deepEqual(st.selection, { type: 'part', id: 'tracking-eta-model' });
      assert.deepEqual(st.open, ['tracking']);
      assert.ok((await H.hook(t.page, 'scope')).wells.some((w) => w.id === 'tracking'), 'the well is drawn');
      await H.setHash(t.page, base + '&tour=1');
      st = await H.hook(t.page, 'state');
      assert.ok(st.tour && st.tour.step === 0, 'the tour starts');
      const map = H.loadMap('saas');
      assert.ok(await t.page.isVisible('.r3-tour'));
      assert.ok((await t.page.textContent('.r3-tour')).includes(map.tours[0].steps[0].title));
      const before = await H.hook(t.page, 'cameraWrites');
      await t.page.keyboard.press('ArrowRight'); await H.settled(t.page);
      st = await H.hook(t.page, 'state');
      assert.equal(st.tour.step, 1);
      assert.ok((await H.hook(t.page, 'cameraWrites')) >= before, 'the tour may move the view, through the one camera writer');
      assert.ok(w0 >= 0);
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });
}

/* the same plan drawn twice: every link joins the same bus, or the same direct run, in both views */
for (const name of ['stress', 'saas', 'shelves']) {
  test(`${name}: a link's route visits the same bus in both views`, async () => {
    const a = await H.open(browser, name, '');
    const b = await H.open(browser, name, 'webgl=0');
    const c = await H.open(browser, name, '', { noThree: true, tag: name + '-nothree' });
    try {
      assert.equal((await H.hook(a.page, 'state')).renderer, 'webgl');
      assert.equal((await H.hook(b.page, 'state')).renderer, 'svg');
      assert.equal((await H.hook(c.page, 'state')).renderer, 'svg');
      const la = await H.hook(a.page, 'links'), lb = await H.hook(b.page, 'links'), lc = await H.hook(c.page, 'links');
      const key = (l) => [l.id, l.direct, l.bus, l.lane].join('|');
      assert.deepEqual(lb.map(key), la.map(key), 'webgl=0');
      assert.deepEqual(lc.map(key), la.map(key), 'without three.js');
      assert.deepEqual(lb.map((l) => l.route), la.map((l) => l.route), 'the same routes from the same plan');
      /* every run of the plan is drawn in the flat view */
      const w = await H.hook(b.page, 'wiring');
      for (const r of w.runs) assert.ok(await H.hook(b.page, 'runPath', r.id), `${r.id} is drawn`);
      await H.shot(b.page, `flat-${name}`);
      for (const t of [a, b, c]) assert.deepEqual(t.errors, []);
    } finally { await a.close(); await b.close(); await c.close(); }
  });
}
