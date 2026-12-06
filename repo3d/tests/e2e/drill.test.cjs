// Drill-down (PROMPT.md sections 7.3, 8.5 and 8.9): ways in, the well, the four ways out, the animated change of
// scope and the camera that follows the user into a well, in both views and themes.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');
const G = require('./geom.cjs');

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

/* the camera itself: angles, zoom and target (what is fitted to the plan may change; the camera must not) */
const cam = (c) => JSON.stringify([c.az, c.el, c.zoom, c.target]);
const same = (a, b) => cam(a) === cam(b);
const openParam = (hash) => new URLSearchParams(hash.replace(/^#/, '')).get('open');
/* state and URL agree: the open list in the state is the open list in the hash */
function isIn(map, id, anc) {
  const walk = (ns, chain) => { for (const n of ns) { if (n.id === id) return chain; const r = walk(n.children || [], chain.concat(n.id)); if (r) return r; } return null; };
  return (walk(map.nodes, []) || []).includes(anc);
}
async function agree(t, want, what) {
  const st = await H.hook(t.page, 'state');
  assert.deepEqual(st.open, want, what + ': state');
  assert.equal(openParam(st.hash), want.length ? want.join(',') : null, what + ': URL');
  const sc = await H.hook(t.page, 'scope');
  assert.deepEqual(sc.wells.map((w) => w.id).sort(), want.slice().sort(), what + ': wells drawn');
  return st;
}
async function partPoint(t, id) {
  const s = (await H.hook(t.page, 'seating')).find((x) => x.id === id);
  return H.screenOf(t.page, [s.tab ? (s.tab.x0 + s.tab.x1) / 2 : (s.box.x0 + s.box.x1) / 2, (s.box.y0 + (s.tab ? s.tab.y1 : s.box.y1)) / 2, s.tab ? (s.tab.z0 + s.tab.z1) / 2 : (s.box.z0 + s.box.z1) / 2]);
}

for (const [rname, rhash] of H.RENDERERS) {
  for (const theme of H.THEMES) {
    const base = 'theme=' + theme + (rhash ? '&' + rhash : '');

    test(`drill-down, four ways in: the URL leaves the camera be, the user's ways glide into the well and back: ${rname}, ${theme}`, async () => {
      const t = await H.open(browser, 'saas', base);
      try {
        assert.equal((await H.hook(t.page, 'state')).renderer, rname);
        const w0 = await H.hook(t.page, 'cameraWrites'), cam0 = await H.hook(t.page, 'cameraState');
        const still = async (what) => {
          assert.equal(await H.hook(t.page, 'cameraWrites'), w0, what + ' wrote to the camera');
          assert.ok(same(await H.hook(t.page, 'cameraState'), cam0), what + ' moved the camera');
        };
        /* a way in the user takes: one glide, which comes closer and frames the opened well, all of it on screen */
        let writes = w0;
        const into = async (what) => {
          writes++;
          assert.equal(await H.hook(t.page, 'cameraWrites'), writes, what + ': one glide into the well');
          const c = await H.hook(t.page, 'cameraState');
          assert.ok(c.zoom > cam0.zoom * 1.05, `${what}: the camera came closer (${cam0.zoom} to ${c.zoom})`);
          const box = await t.page.evaluate(() => { const r = document.querySelector('.r3-stage').getBoundingClientRect(); return [r.width, r.height]; });
          const seat = (await H.hook(t.page, 'seating')).find((x) => x.id === 'tracking');
          const w = (await H.hook(t.page, 'scope')).wells.find((x) => x.id === 'tracking');
          for (const [x, z] of [[w.well.x0, w.well.z0], [w.well.x1, w.well.z0], [w.well.x0, w.well.z1], [w.well.x1, w.well.z1]]) {
            const [sx, sy] = await H.hook(t.page, 'project', [x, seat.box.y0, z]);
            assert.ok(sx >= 0 && sx <= box[0] && sy >= 0 && sy <= box[1], `${what}: the well's corner ${x},${z} is on screen (${sx}, ${sy})`);
          }
        };
        /* and the way back out: one glide, to where the camera was */
        const back = async (what) => {
          writes++;
          assert.equal(await H.hook(t.page, 'cameraWrites'), writes, what + ': one glide back');
          assert.ok(same(await H.hook(t.page, 'cameraState'), cam0), what + ': the camera is back where it was');
        };
        /* the URL */
        await H.setHash(t.page, base + '&open=tracking');
        await agree(t, ['tracking'], 'open= in the URL'); await still('opening from the URL');
        await H.setHash(t.page, base);
        await agree(t, [], 'open= removed'); await still('closing from the URL');
        /* the inspector button */
        await H.setHash(t.page, base + '&select=tracking');
        await t.page.click('.r3-inspector .r3-openbtn'); await H.settled(t.page);
        let st = await agree(t, ['tracking'], 'the inspector button');
        assert.deepEqual(st.selection, { type: 'part', id: 'tracking' });
        assert.deepEqual(st.scope, ['tracking']);
        await into('the inspector button');
        await t.page.click('.r3-inspector .r3-openbtn'); await H.settled(t.page);
        await agree(t, [], 'the inspector button again'); await back('the inspector button again');
        /* Enter on the selected part */
        await t.page.focus('.r3-canvas:not([hidden]), .r3-flat');
        await t.page.keyboard.press('Enter'); await H.settled(t.page);
        await agree(t, ['tracking'], 'Enter'); await into('Enter');
        await t.page.keyboard.press('Escape'); await H.settled(t.page);
        st = await agree(t, [], 'Esc on the opened part'); await back('Esc');
        assert.deepEqual(st.selection, { type: 'part', id: 'tracking' }, 'back out, the part stays selected');
        /* double-click on the part */
        const [x, y] = await partPoint(t, 'tracking');
        await t.page.mouse.dblclick(x, y); await H.settled(t.page);
        await agree(t, ['tracking'], 'double-click'); await into('double-click');
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });

    test(`drill-down with reduced motion: no morph, and the camera never moves: ${rname}, ${theme}`, async () => {
      const t = await H.open(browser, 'saas', base + '&select=tracking', { reducedMotion: 'reduce' });
      try {
        const w0 = await H.hook(t.page, 'cameraWrites'), cam0 = await H.hook(t.page, 'cameraState'), m0 = (await H.hook(t.page, 'counters')).morphs;
        await t.page.click('.r3-inspector .r3-openbtn'); await H.settled(t.page);
        await agree(t, ['tracking'], 'the inspector button');
        await t.page.keyboard.press('Escape'); await H.settled(t.page);
        await agree(t, [], 'Esc');
        assert.equal(await H.hook(t.page, 'cameraWrites'), w0, 'the camera was written');
        assert.ok(same(await H.hook(t.page, 'cameraState'), cam0), 'the camera moved');
        assert.equal((await H.hook(t.page, 'counters')).morphs, m0, 'a change of scope was animated');
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });

    test(`a change of scope is animated once, keeps the labels it can, then rests: ${rname}, ${theme}`, async () => {
      const t = await H.open(browser, 'saas', base + '&select=tracking');
      try {
        await t.page.keyboard.press('p'); await t.page.mouse.move(2, 890); /* flow beads would keep frames coming */
        const c0 = await H.hook(t.page, 'counters');
        /* a part shown before and after: its label is the same element throughout, never taken down */
        const keep = (await H.hook(t.page, 'seating')).find((x) => x.id !== 'tracking' && !x.parent && !x.isExternal).id;
        await t.page.evaluate((id) => { document.querySelector(`.r3-label[data-id="${id}"]`).dataset.mark = 'kept'; }, keep);
        await t.page.click('.r3-inspector .r3-openbtn');
        await H.settled(t.page);
        const c1 = await H.hook(t.page, 'counters');
        assert.equal(c1.morphs - c0.morphs, 1, 'one change, one morph');
        assert.equal(c1.sceneBuilds - c0.sceneBuilds, 1, 'one change, one scene');
        assert.equal(await t.page.evaluate((id) => document.querySelector(`.r3-label[data-id="${id}"]`).dataset.mark || null, keep), 'kept', 'the label of a part in both scopes was rebuilt');
        assert.equal((await H.hook(t.page, 'state')).morphing, false);
        /* once there, it comes to rest (colours may still ease for a few frames on a slow renderer) and then
           draws nothing: no frames while idle */
        assert.ok(await H.rested(t.page), 'the page never came to rest after the morph');
        const ca = await H.hook(t.page, 'counters');
        await t.page.waitForTimeout(500);
        assert.equal((await H.hook(t.page, 'counters')).frames, ca.frames, 'frames after the morph came to rest');
        /* and the scene is the scene a fresh page draws for the same scope */
        const fresh = await H.open(browser, 'saas', base + '&open=tracking&select=tracking');
        try {
          assert.deepEqual(await H.hook(t.page, 'scope'), await H.hook(fresh.page, 'scope'));
          assert.deepEqual(await H.hook(t.page, 'seating'), await H.hook(fresh.page, 'seating'));
        } finally { await fresh.close(); }
        /* a URL change animates as well, without the camera */
        const w = await H.hook(t.page, 'cameraWrites');
        await H.setHash(t.page, base + '&select=tracking');
        assert.equal((await H.hook(t.page, 'counters')).morphs - c1.morphs, 1, 'closing from the URL is animated');
        assert.equal(await H.hook(t.page, 'cameraWrites'), w, 'closing from the URL wrote to the camera');
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });

    test(`drill-down, the well: children, links, accents and marker dots: ${rname}, ${theme}`, async () => {
      const t = await H.open(browser, 'stress', base + '&open=orders-checkout');
      try {
        const tun = await H.hook(t.page, 'tuning'), D = tun.drill, PT = tun.parts;
        await agree(t, ['orders', 'orders-checkout'], 'a nested part opens its parent too');
        const sc = await H.hook(t.page, 'scope'), seats = Object.fromEntries((await H.hook(t.page, 'seating')).map((s) => [s.id, s]));
        const outer = sc.wells.find((w) => w.id === 'orders'), inner = sc.wells.find((w) => w.id === 'orders-checkout');
        assert.deepEqual(outer.children.slice().sort(), ['orders-cart', 'orders-checkout', 'orders-fulfilment', 'orders-refunds']);
        assert.deepEqual(inner.children.slice().sort(), ['orders-checkout-charge', 'orders-checkout-quote']);
        assert.equal(inner.parent, 'orders');
        /* the inner well lies inside the outer one (inside its shape, when the style gives one) */
        assert.ok(inner.well.x0 >= outer.well.x0 && inner.well.x1 <= outer.well.x1 && inner.well.z0 >= outer.well.z0 && inner.well.z1 <= outer.well.z1);
        if (outer.shape) assert.ok(G.within(outer.shape, inner.shape), 'the inner well lies inside the outer one');
        for (const w of sc.wells) {
          for (const c of w.children) {
            const s = seats[c];
            assert.ok(s.ok && s.inWell, `${c} is seated in its well`);
            const size = s.scale / (PT.size * Math.pow(D.child, s.depth) * (s.open ? D.tab : 1));
            assert.ok(size >= PT.scale0 - 1e-3 && size <= PT.scale0 + PT.scale1 + 1e-3, `${c} is drawn at ${D.child * 100} % per level`);
          }
        }
        /* everything outside the wells loses its accent; what stands in them keeps it */
        for (const [id, on] of Object.entries(sc.accents)) {
          const s = seats[id], inside = s.open || (s.parent && seats[s.parent].open);
          assert.equal(on, inside ? 1 : 0, `${id} accent`);
        }
        /* a child's links tap from its own base; the layout suite checks every route end to end */
        const links = await H.hook(t.page, 'links');
        const childLinks = links.filter((l) => seats[l.from].parent || seats[l.to].parent);
        assert.ok(childLinks.length > 0, 'children carry links of their own');
        for (const l of childLinks) {
          const end = seats[l.from].parent ? seats[l.from] : seats[l.to], p = seats[l.from].parent ? l.route[0] : l.route[l.route.length - 1];
          if (end.foot) {
            /* the edge of its pad, or of its well's outer edge when it is open itself */
            const f = end.foot, edge = f.kind === 'sector' ? f.r1 : f.r;
            assert.ok(G.onFoot(f, p[0], p[2], 1e-2) && Math.abs(Math.hypot(p[0] - f.x, p[2] - f.z) - edge) < 1e-2, `${l.id} taps from the edge of ${end.id}'s own base`);
          }
          else assert.ok(p[0] >= end.box.x0 - 1e-2 && p[0] <= end.box.x1 + 1e-2 && Math.abs(p[2] - end.box.z1) < 1e-2, `${l.id} taps from ${end.id}'s own base`);
        }
        await H.shot(t.page, `drill-nested-${rname}-${theme}`);
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
      /* closed: links to anything inside a part are merged onto it, and the inspector lists what is behind them */
      const c = await H.open(browser, 'stress', base);
      try {
        const map = H.loadMap('stress'), seats = Object.fromEntries((await H.hook(c.page, 'seating')).map((s) => [s.id, s]));
        const links = await H.hook(c.page, 'links');
        const merged = links.find((l) => l.members.some((m) => { const [f, rest] = m.split('>'); const to = rest.split(':')[0]; return !seats[f] || !seats[to]; }));
        assert.ok(merged, 'a link drawn to a part stands for a link to something inside it');
        await H.setHash(c.page, base + '&select=link:' + encodeURIComponent(merged.id));
        const text = await c.page.textContent('.r3-inspector');
        for (const m of merged.members) { const e = map.edges.find((x) => x.from + '>' + x.to + ':' + x.kind === m); if (e && e.evidence) assert.ok(text.includes(e.evidence.path), `the inspector lists ${m}`); }
        /* marker dots: one per child, up to six, on every closed part that can be opened */
        const most = (await H.hook(c.page, 'tuning')).drill.markerMax;
        const want = map.nodes.reduce((s, n) => s + Math.min((n.children || []).length, most), 0);
        assert.equal((await H.hook(c.page, 'scope')).markers, want);
      } finally { await c.close(); }
    });

    test(`drill-down, four ways out, each back to the parent scope: ${rname}, ${theme}`, async () => {
      const exits = {
        'the scope bar': async (t, parent) => t.page.click(`.r3-scope .r3-crumb[data-scope="${parent || ''}"]`),
        'the inspector back button': async (t) => t.page.click('.r3-inspector .r3-scopeback'),
        'the back control by the container': async (t, parent, inner) => t.page.click(`.r3-wellback[data-id="${inner}"]`),
        /* Esc goes back one step at a time: a selection first, if there is one, then out of the part */
        'Esc': async (t) => {
          await t.page.focus('.r3-canvas:not([hidden]), .r3-flat');
          const n = (await H.hook(t.page, 'state')).open.length;
          for (let i = 0; i < 3 && (await H.hook(t.page, 'state')).open.length === n; i++) { await t.page.keyboard.press('Escape'); await H.settled(t.page); }
        },
        'double-click on empty space': async (t) => { const [x, y] = await H.emptySpot(t.page); await t.page.mouse.dblclick(x, y); }
      };
      for (const [name, exit] of Object.entries(exits)) {
        const t = await H.open(browser, 'stress', base + '&open=orders-checkout');
        try {
          await agree(t, ['orders', 'orders-checkout'], name + ', before');
          await exit(t, 'orders', 'orders-checkout'); await H.settled(t.page);
          let st = await agree(t, ['orders'], name + ', out of the nested part');
          assert.deepEqual(st.scope, ['orders']);
          await exit(t, null, 'orders'); await H.settled(t.page);
          st = await agree(t, [], name + ', out to the whole map');
          assert.deepEqual(st.scope, []);
          /* opened from the URL, there is no view to go back to: the camera, left alone, refits the whole map */
          const c = await H.hook(t.page, 'cameraState');
          assert.ok(!c.userMoved && c.zoom === c.fitZoom, `${name}: the camera rests on the fitted view (${c.zoom}, fitted ${c.fitZoom})`);
          assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
      }
    });
  }
}

/* where a well puts its tab and its children: Neumorph's well is a box, its tab at the back left, its children in
   a row one pitch apart */
for (const [rname, rhash] of H.RENDERERS) for (const theme of H.THEMES) {
test(`the well, laid out: tab at the back left, children one pitch apart in a row: ${rname}, ${theme}`, H.onlyIn('neumorph'), async () => {
  const t = await H.open(browser, 'stress', 'theme=' + theme + (rhash ? '&' + rhash : '') + '&open=orders-checkout');
  try {
    const D = (await H.hook(t.page, 'tuning')).drill;
    const sc = await H.hook(t.page, 'scope'), seats = Object.fromEntries((await H.hook(t.page, 'seating')).map((s) => [s.id, s]));
    assert.equal(sc.wells.length, 2);
    for (const w of sc.wells) {
      assert.ok(w.tab.x0 >= w.well.x0 && w.tab.x1 < (w.well.x0 + w.well.x1) / 2, `${w.id}: the tab is at the left`);
      assert.ok(w.tab.z0 >= w.well.z0 && (w.tab.z0 + w.tab.z1) / 2 < (w.well.z0 + w.well.z1) / 2, `${w.id}: the tab is at the back`);
      for (const c of w.children) assert.ok(seats[c].box.x0 > w.tab.x1, `${c} stands clear of the tab`);
      /* closed neighbours stand one child pitch apart */
      const kids = w.children.map((c) => seats[c]);
      for (let i = 1; i < kids.length; i++) if (!kids[i].open && !kids[i - 1].open) assert.ok(Math.abs(kids[i].x - kids[i - 1].x - D.pitch) < 1e-3, `${w.id}: ${kids[i - 1].id} and ${kids[i].id} are ${D.pitch} apart`);
      assert.ok(kids.some((k) => !k.open));
    }
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});
}

/* Atelier's well is an arc of its floor's ring: its tab at the start of the arc, its children after it, closed
   neighbours one pitch apart along the ring */
for (const [rname, rhash] of H.RENDERERS) for (const theme of H.THEMES) {
test(`the well, laid out: an arc of the ring, tab first, children one pitch apart along it: ${rname}, ${theme}`, H.onlyIn('atelier'), async () => {
  const t = await H.open(browser, 'stress', 'theme=' + theme + (rhash ? '&' + rhash : '') + '&open=orders-checkout');
  try {
    const D = (await H.hook(t.page, 'tuning')).drill;
    const sc = await H.hook(t.page, 'scope'), seats = Object.fromEntries((await H.hook(t.page, 'seating')).map((s) => [s.id, s]));
    assert.equal(sc.wells.length, 2);
    const along = (w, x, z) => G.turnFrom(Math.atan2(z - w.shape.z, x - w.shape.x), w.shape.a0);
    for (const w of sc.wells) {
      assert.equal(w.shape.kind, 'sector', `${w.id}: the well is a sector of a ring`);
      const tab = { kind: 'disc', x: (w.tab.x0 + w.tab.x1) / 2, z: (w.tab.z0 + w.tab.z1) / 2, r: (w.tab.x1 - w.tab.x0) / 2 };
      assert.ok(G.within(w.shape, tab), `${w.id}: the tab stands in its well`);
      const tabAt = along(w, tab.x, tab.z), ring = Math.hypot(tab.x - w.shape.x, tab.z - w.shape.z);
      for (const c of w.children) {
        const s = seats[c];
        assert.ok(G.apart(tab, s.foot), `${c} stands clear of the tab`);
        const f = s.foot.kind === 'disc' ? s.foot : null, at = f ? along(w, f.x, f.z) : G.turnFrom(s.foot.a0, w.shape.a0);
        assert.ok(at > tabAt, `${c} stands after the tab`);
      }
      /* closed neighbours stand one child pitch apart along the ring */
      const kids = w.children.map((c) => seats[c]).filter((k) => !k.open).map((k) => ({ id: k.id, at: along(w, k.foot.x, k.foot.z) })).sort((a, b) => a.at - b.at);
      const all = w.children.map((c) => seats[c]).map((k) => ({ id: k.id, open: k.open, at: k.foot.kind === 'disc' ? along(w, k.foot.x, k.foot.z) : G.turnFrom(k.foot.a0, w.shape.a0) })).sort((a, b) => a.at - b.at);
      for (let i = 1; i < all.length; i++) if (!all[i].open && !all[i - 1].open) assert.ok(Math.abs((all[i].at - all[i - 1].at) * ring - D.pitch) < 1e-3, `${w.id}: ${all[i - 1].id} and ${all[i].id} are ${D.pitch} apart along the ring`);
      assert.ok(kids.length > 0);
    }
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});
}

test('one open part per tray, and one per well: opening a rival closes the first', async () => {
  const map = H.loadMap('stress');
  map.nodes.find((n) => n.id === 'console').children = [{ id: 'console-a', label: 'Panels', role: 'interface' }, { id: 'console-b', label: 'Shell', role: 'tooling' }];
  const t = await H.open(browser, 'stress', 'open=portal', { map, tag: 'stress-rivals' });
  try {
    await agree(t, ['portal'], 'portal');
    await H.setHash(t.page, 'select=console');
    await t.page.click('.r3-inspector .r3-openbtn'); await H.settled(t.page);
    await agree(t, ['console'], 'console replaces portal on the same tray');
    await H.setHash(t.page, 'open=console,model');
    await agree(t, ['console', 'model'], 'two trays, two wells');
    await H.setHash(t.page, 'open=orders-checkout,orders-refunds');
    assert.deepEqual((await H.hook(t.page, 'state')).open, ['orders', 'orders-checkout'], 'refunds has nothing inside, checkout stays open');
  } finally { await t.close(); }
  const u = await H.open(browser, 'stress', 'open=orders,orders-checkout');
  try {
    const before = (await H.hook(u.page, 'state')).open;
    assert.deepEqual(before, ['orders', 'orders-checkout']);
  } finally { await u.close(); }
});

test('an opened part in focus lights everything in its well, at any depth, and all of their links', async () => {
  const inside = ['orders-cart', 'orders-checkout', 'orders-refunds', 'orders-fulfilment', 'orders-checkout-quote', 'orders-checkout-charge'];
  for (const [rname, rhash] of H.RENDERERS) {
    const t = await H.open(browser, 'stress', 'open=orders,orders-checkout&select=orders' + (rhash ? '&' + rhash : ''));
    try {
      const st = await H.hook(t.page, 'state');
      for (const id of ['orders', ...inside]) assert.ok(st.focus.parts.includes(id), `${rname}: ${id} is in focus`);
      const acc = (await H.hook(t.page, 'scope')).accents;
      for (const id of inside) assert.equal(acc[id], 1, `${rname}: ${id} keeps its accent`);
      const dim = (await H.hook(t.page, 'labelMetrics')).items.filter((l) => inside.includes(l.id) && l.dim).map((l) => l.id);
      assert.deepEqual(dim, [], `${rname}: no label in the well is dimmed`);
      const links = await H.hook(t.page, 'links');
      const theirs = links.filter((l) => inside.includes(l.from) || inside.includes(l.to)).map((l) => l.id);
      assert.ok(theirs.length > 0, `${rname}: the well has links`);
      for (const id of theirs) assert.ok(st.focus.links.includes(id), `${rname}: ${id} is lit`);
      /* a child in focus is a part like any other: its own links only */
      await H.setHash(t.page, 'open=orders,orders-checkout&select=orders-cart');
      const one = await H.hook(t.page, 'state');
      const mine = links.filter((l) => l.from === 'orders-cart' || l.to === 'orders-cart');
      assert.deepEqual(one.focus.links, mine.map((l) => l.id).sort(), `${rname}: a child lights its own links`);
    } finally { await t.close(); }
  }
});

test('a tour opens one scope for all its steps, and gives back the scope from before it', async () => {
  const map = H.loadMap('stress');
  const ti = map.tours.findIndex((tour) => tour.steps.some((s) => s.focus.includes('orders-checkout')));
  assert.ok(ti >= 0);
  const t = await H.open(browser, 'stress', 'open=model');
  try {
    const builds = (await H.hook(t.page, 'counters')).sceneBuilds;
    await H.setHash(t.page, 'tour=' + (ti + 1) + '.1');
    const first = await H.hook(t.page, 'state');
    assert.deepEqual(first.open, first.tour.scope, 'the tour opens its scope');
    assert.ok(first.open.includes('orders'), 'the container of a child it names');
    for (let s = 1; s < map.tours[ti].steps.length; s++) {
      await t.page.click('.r3-tour >> text=Next'); await H.settled(t.page);
      const st = await H.hook(t.page, 'state');
      assert.deepEqual(st.open, first.open, `step ${s + 1}: the same scope`);
      for (const id of st.tour.focus) {
        const lit = st.focus.parts.includes(id) || st.focus.parts.some((p) => st.tour.parts.includes(p) && isIn(map, id, p));
        assert.ok(lit, `step ${s + 1}: ${id} is lit, or the closed part it is in`);
      }
    }
    assert.equal((await H.hook(t.page, 'counters')).sceneBuilds, builds + 1, 'one scene build for the whole tour');
    await t.page.click('.r3-tour >> text=Finish');
    await agree(t, ['model'], 'after the tour');
  } finally { await t.close(); }
});

test('two containers on one layer: the tour opens the one its steps name most, and lights the other closed', async () => {
  const map = H.loadMap('stress');
  map.nodes.find((n) => n.id === 'model').layer = 'services';
  map.tours = [{ title: 'Two rivals', steps: [
    { title: 'One', body: 'One.', focus: ['orders-cart', 'model-entities'] },
    { title: 'Two', body: 'Two.', focus: ['orders-checkout', 'model-policies'] },
    { title: 'Three', body: 'Three.', focus: ['orders-refunds', 'notify'] }] }];
  const t = await H.open(browser, 'stress', '', { map, tag: 'stress-rivals' });
  try {
    await t.page.click('.r3-cta'); await H.settled(t.page);
    for (let s = 0; s < 3; s++) {
      if (s) { await t.page.click('.r3-tour >> text=Next'); await H.settled(t.page); }
      const st = await H.hook(t.page, 'state');
      assert.deepEqual(st.open, ['orders'], `step ${s + 1}: only the container named most is open`);
      if (s < 2) assert.ok(st.focus.parts.includes('model'), `step ${s + 1}: the other is lit, closed`);
    }
    const st = await H.hook(t.page, 'state');
    assert.deepEqual(st.tour.arrive, ['orders-refunds', 'notify'], 'the parts the step has just reached');
    const marked = await t.page.$$eval('.r3-label.is-arriving', (ls) => ls.map((l) => l.dataset.id).sort());
    assert.deepEqual(marked, ['notify', 'orders-refunds'], 'and their labels are marked');
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});
