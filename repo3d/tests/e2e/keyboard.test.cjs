// Keyboard, search, trace, link filters and the outline (PROMPT.md sections 7.6, 7.7 and 9), in both views and themes.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

const press = async (t, key) => { await t.page.keyboard.press(key); await H.settled(t.page); };
const sel = async (t) => (await H.hook(t.page, 'state')).selection;
/* what keyboard focus is on, named the way outline().order names it */
const focused = (t) => t.page.evaluate(() => {
  const b = document.activeElement;
  if (!b || !b.closest('.r3-outline')) return null;
  return b.dataset.id ? 'part:' + b.dataset.id : b.dataset.open ? 'open:' + b.dataset.open : b.dataset.link ? 'link:' + b.dataset.link : null;
});
/* the closure of a part over the visible links, the way a reader would work it out from links() */
function closure(links, id, dir, kinds) {
  const seen = new Set([id]), todo = [id];
  while (todo.length) {
    const cur = todo.shift();
    for (const l of links) {
      if (kinds && !kinds[l.kind]) continue;
      const near = dir === 'down' ? l.from : l.to, far = dir === 'down' ? l.to : l.from;
      if (near === cur && !seen.has(far)) { seen.add(far); todo.push(far); }
    }
  }
  return [...seen].sort();
}

for (const [rname, rhash] of H.RENDERERS) {
  for (const theme of H.THEMES) {
    const base = 'theme=' + theme + (rhash ? '&' + rhash : '');

    test(`keys: arrows move, Enter opens, Esc goes back, ? helps: ${rname}, ${theme}`, async () => {
      const t = await H.open(browser, 'saas', base);
      try {
        await t.page.focus(rname === 'webgl' ? 'canvas' : '.r3-flat');
        const seats = Object.fromEntries((await H.hook(t.page, 'seating')).map((s) => [s.id, s]));
        await press(t, 'ArrowRight');
        const first = await sel(t);
        assert.equal(first.type, 'part', 'an arrow with nothing selected selects a part');
        const top = seats[first.id];
        await press(t, 'ArrowRight');
        const second = (await sel(t)).id;
        assert.notEqual(second, first.id);
        assert.equal(seats[second].tray, top.tray, 'left and right stay on the tray');
        assert.ok(seats[second].x > top.x, 'right moves right');
        await press(t, 'ArrowLeft');
        assert.equal((await sel(t)).id, first.id, 'left moves back');
        await press(t, 'ArrowDown');
        const down = (await sel(t)).id;
        assert.ok(seats[down].tray !== top.tray, 'down moves to another tray');
        await press(t, 'ArrowUp');
        assert.equal(seats[(await sel(t)).id].tray, top.tray, 'up comes back');
        /* Enter opens the selected part that has parts inside; Esc closes it, then clears the selection */
        await H.setHash(t.page, base + '&select=tracking');
        await t.page.focus(rname === 'webgl' ? 'canvas' : '.r3-flat');
        await press(t, 'Enter');
        assert.deepEqual((await H.hook(t.page, 'state')).open, ['tracking'], 'Enter opens');
        await press(t, 'Escape');
        let st = await H.hook(t.page, 'state');
        assert.deepEqual(st.open, [], 'Esc closes'); assert.deepEqual(st.selection, { type: 'part', id: 'tracking' });
        await press(t, 'Escape');
        assert.equal((await sel(t)), null, 'Esc again clears the selection');
        /* ? toggles the help, and Esc closes it before anything else */
        await H.setHash(t.page, base + '&select=billing');
        await press(t, '?');
        assert.equal((await H.hook(t.page, 'state')).help, true);
        assert.ok(await t.page.isVisible('.r3-help'), 'the help shows');
        assert.ok((await t.page.textContent('.r3-help')).includes('Esc'), 'the help lists the keys');
        await press(t, 'Escape');
        st = await H.hook(t.page, 'state');
        assert.equal(st.help, false); assert.deepEqual(st.selection, { type: 'part', id: 'billing' }, 'Esc closed the help only');
        assert.ok(!(await t.page.isVisible('.r3-help')));
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });

    test(`search: names, paths and entry points; Enter goes there: ${rname}, ${theme}`, async () => {
      const t = await H.open(browser, 'saas', base);
      try {
        const search = async (q) => {
          await t.page.keyboard.press('Escape');
          await t.page.focus('body'); await t.page.keyboard.press('/');
          assert.ok(await t.page.evaluate(() => document.activeElement.classList.contains('r3-search-input')), '/ focuses the search');
          await t.page.keyboard.type(q); await t.page.waitForTimeout(40);
          return (await H.hook(t.page, 'state')).search.results;
        };
        assert.equal((await search('billing'))[0], 'billing', 'by name');
        assert.ok(await t.page.isVisible('#r3-results'), 'the results list shows');
        await t.page.keyboard.press('Enter'); await H.settled(t.page);
        assert.deepEqual(await sel(t), { type: 'part', id: 'billing' }, 'Enter selects the first result');
        assert.equal((await H.hook(t.page, 'state')).search.query, '', 'and clears the search');
        assert.equal((await search('proto/'))[0], 'schema', 'by path');
        await t.page.keyboard.press('Enter'); await H.settled(t.page);
        assert.deepEqual(await sel(t), { type: 'part', id: 'schema' });
        assert.equal((await search('trackingd'))[0], 'tracking', 'by entry point');
        await t.page.keyboard.press('Escape'); await t.page.keyboard.press('Escape'); await H.settled(t.page);
        /* a part inside another: choosing it opens what holds it */
        const r = await search('geofenc');
        assert.equal(r[0], 'tracking-geofencing');
        await t.page.keyboard.press('Enter'); await H.settled(t.page);
        const st = await H.hook(t.page, 'state');
        assert.deepEqual(st.open, ['tracking'], 'the part that holds it opens');
        assert.deepEqual(st.selection, { type: 'part', id: 'tracking-geofencing' });
        assert.equal((await search('zzzz-nothing')).length, 0);
        assert.ok((await t.page.textContent('#r3-results')).includes('Nothing matches'));
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });

    test(`trace up and down from the inspector; link filters by kind: ${rname}, ${theme}`, async () => {
      const t = await H.open(browser, 'saas', base + '&select=gateway');
      try {
        const links = await H.hook(t.page, 'links');
        for (const dir of ['up', 'down']) {
          await t.page.click(`.r3-inspector .r3-trace[data-dir="${dir}"]`); await H.settled(t.page);
          const st = await H.hook(t.page, 'state');
          assert.deepEqual(st.trace, { id: 'gateway', dir });
          assert.deepEqual(st.focus.parts, closure(links, 'gateway', dir), `trace ${dir} lights the closure`);
          assert.equal(await t.page.getAttribute(`.r3-inspector .r3-trace[data-dir="${dir}"]`, 'aria-pressed'), 'true');
          assert.ok((await t.page.textContent('.r3-inspector')).includes(dir === 'up' ? 'Upstream' : 'Downstream'));
        }
        await press(t, 'Escape');
        let st = await H.hook(t.page, 'state');
        assert.equal(st.trace, null, 'Esc ends the trace first'); assert.deepEqual(st.selection, { type: 'part', id: 'gateway' });
        /* hide each kind in turn: its runs drop out of what is lit, and a trace no longer follows it */
        await t.page.click('.r3-inspector .r3-trace[data-dir="down"]'); await H.settled(t.page);
        for (const kind of ['call', 'data']) {
          await t.page.click(`.r3-kindbtn[data-kind="${kind}"]`); await H.settled(t.page);
          st = await H.hook(t.page, 'state');
          assert.equal(st.kinds[kind], false);
          assert.equal(await t.page.getAttribute(`.r3-kindbtn[data-kind="${kind}"]`, 'aria-pressed'), 'false');
          assert.deepEqual(st.focus.parts, closure(links, 'gateway', 'down', st.kinds), `the trace skips hidden ${kind} links`);
          const w = await H.hook(t.page, 'wiring'), kindOf = Object.fromEntries(w.runs.map((r) => [r.id, r.kind]));
          assert.ok(w.lit.every((id) => kindOf[id] !== kind), `no ${kind} run is lit while ${kind} is hidden`);
          await t.page.click(`.r3-kindbtn[data-kind="${kind}"]`); await H.settled(t.page);
          assert.equal((await H.hook(t.page, 'state')).kinds[kind], true);
        }
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });

    test(`the outline: a real list, walked by Tab, and selecting there selects in the scene: ${rname}, ${theme}`, async () => {
      const t = await H.open(browser, 'saas', base);
      try {
        const map = H.loadMap('saas'), ol = await H.hook(t.page, 'outline');
        assert.deepEqual(ol.layers.map((l) => l.id), map.layers.map((l) => l.id), 'one group per layer, in order');
        const ids = []; const walk = (x) => { ids.push(x.id); x.children.forEach(walk); };
        ol.layers.forEach((l) => l.parts.forEach(walk));
        const all = []; const walkMap = (n) => { all.push(n.id); (n.children || []).forEach(walkMap); };
        map.nodes.forEach(walkMap);
        assert.deepEqual(ids.slice().sort(), all.slice().sort(), 'every part, children included');
        assert.equal(ol.links.length, map.edges.length, 'every link');
        assert.ok(await t.page.$('.r3-outline[aria-label], .r3-outline h2'), 'the outline is named');
        /* Tab walks the outline first, in its own order */
        await t.page.evaluate(() => document.activeElement && document.activeElement.blur());
        await t.page.evaluate(() => { const s = document.querySelector('.r3-skip, a[href^="#"]'); if (s) s.focus(); });
        const seen = [];
        for (let i = 0; i < 40 && seen.length < 12; i++) {
          await t.page.keyboard.press('Tab');
          const f = await focused(t);
          if (f && seen[seen.length - 1] !== f) seen.push(f);
          else if (!f && seen.length) break;
        }
        assert.ok(seen.length >= 10, 'Tab reaches the outline');
        assert.deepEqual(seen, ol.order.slice(ol.order.indexOf(seen[0]), ol.order.indexOf(seen[0]) + seen.length), 'focus follows the outline order');
        assert.equal(seen[0], ol.order[0], 'the outline is the first thing Tab reaches in the map');
        assert.ok(await t.page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.width > 0 && r.height > 0; }), 'the focused item is on screen');
        /* Enter on an item selects it in the scene; the outline marks it */
        await t.page.focus('.r3-ol-item[data-id="billing"]'); await press(t, 'Enter');
        assert.deepEqual(await sel(t), { type: 'part', id: 'billing' });
        assert.equal(await t.page.getAttribute('.r3-ol-item[data-id="billing"]', 'aria-current'), 'true');
        /* the open button opens; a child selected there opens its container */
        await t.page.focus('.r3-ol-open[data-open="tracking"]'); await press(t, 'Enter');
        assert.deepEqual((await H.hook(t.page, 'state')).open, ['tracking']);
        assert.equal(await t.page.getAttribute('.r3-ol-open[data-open="tracking"]', 'aria-expanded'), 'true');
        await t.page.focus('.r3-ol-open[data-open="tracking"]'); await press(t, 'Enter');
        assert.deepEqual((await H.hook(t.page, 'state')).open, []);
        await t.page.focus('.r3-ol-item[data-id="web-inbox"]'); await press(t, 'Enter');
        let st = await H.hook(t.page, 'state');
        assert.deepEqual(st.open, ['web']); assert.deepEqual(st.selection, { type: 'part', id: 'web-inbox' });
        /* a link there selects the link */
        await t.page.focus('.r3-ol-link'); await press(t, 'Enter');
        st = await H.hook(t.page, 'state');
        assert.equal(st.selection.type, 'link');
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });

    test(`every action is reachable without a pointer: ${rname}, ${theme}`, async () => {
      const t = await H.open(browser, 'saas', base);
      try {
        /* every control of the chrome can take focus and has a name; the labels in the scene stay out of the
           Tab order because the outline carries every part they name */
        const labelled = await t.page.evaluate(() => [...document.querySelectorAll('.r3-label[data-id]')].map((b) => b.dataset.id));
        for (const id of labelled) assert.ok(await t.page.$(`.r3-ol-item[data-id="${id}"]`), `${id} is in the outline`);
        const bad = await t.page.evaluate(() => [...document.querySelectorAll('.r3-stage button, .r3-stage input')]
          .filter((b) => !b.classList.contains('r3-label'))
          .filter((b) => b.offsetParent !== null || b.closest('.r3-outline'))
          .filter((b) => b.tabIndex < 0 || b.disabled || !(b.getAttribute('aria-label') || b.textContent.trim() || b.getAttribute('placeholder')))
          .map((b) => b.className));
        assert.deepEqual(bad, []);
        const names = await t.page.evaluate(() => [...document.querySelectorAll('.r3-stage button')].map((b) => b.className + ' ' + (b.dataset.kind || b.dataset.view || '')));
        for (const want of ['r3-kindbtn', 'r3-ol-item', 'r3-ol-open', 'r3-ol-link']) assert.ok(names.some((n) => n.includes(want)), want + ' is a button');
        /* the scope bar and the inspector's back button are buttons too, once a part is open */
        await H.setHash(t.page, base + '&open=tracking');
        assert.ok(await t.page.$('.r3-crumb[data-scope=""]'));
        assert.ok(await t.page.$('.r3-inspector .r3-scopeback, .r3-wellback'));
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });
  }
}
