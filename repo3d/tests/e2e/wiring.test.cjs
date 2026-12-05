// Wiring (PROMPT.md sections 7.2, 8.6 and 9): buses on stress and dense, lit lengths, picking a run.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');
const G = require('./geom.cjs');

function onPolyline(p, route) {
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], d = b.map((x, k) => x - a[k]), l2 = d.reduce((s, x) => s + x * x, 0);
    const t = l2 ? Math.max(0, Math.min(1, d.reduce((s, x, k) => s + x * (p[k] - a[k]), 0) / l2)) : 0;
    if (Math.hypot(...p.map((x, k) => x - a[k] - d[k] * t)) < 2e-3) return true;
  }
  return false;
}

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

for (const name of ['stress', 'dense'].concat(H.EXAMPLES)) {
  for (const theme of H.THEMES) {
    test(`wiring: ${name}, ${theme}`, async () => {
      const t = await H.open(browser, name, 'theme=' + theme);
      try {
        const W = await H.hook(t.page, 'wiring');
        const links = await H.hook(t.page, 'links');
        const seats = Object.fromEntries((await H.hook(t.page, 'seating')).map((s) => [s.id, s]));
        const trays = await H.hook(t.page, 'trays');
        const trayIndex = Object.fromEntries(trays.map((tr) => [tr.id, tr.index]));
        const frame = await H.hook(t.page, 'frame'), axes = (a, c) => G.axesMoved(frame, a, c, G.axisTol(frame));

        /* one bus per (upper, lower, kind) and no more; every non-direct link is on the bus of its trays */
        const keys = W.buses.map((b) => b.upper + '|' + b.lower + '|' + b.kind);
        assert.equal(new Set(keys).size, keys.length, 'two buses share a key');
        const busById = Object.fromEntries(W.buses.map((b) => [b.id, b]));
        for (const l of links) {
          if (l.direct) { assert.equal(l.bus, null); continue; }
          const b = busById[l.bus], ia = trayIndex[seats[l.from].tray], ib = trayIndex[seats[l.to].tray];
          assert.ok(b, `${l.id} has no bus`);
          assert.equal(b.kind, l.kind);
          assert.deepEqual([trayIndex[b.upper], trayIndex[b.lower]], [Math.min(ia, ib), Math.max(ia, ib)]);
          assert.ok(b.links.includes(l.id));
        }
        /* a part taps a bus once */
        for (const b of W.buses) {
          const parts = b.taps.map((x) => x.part);
          assert.equal(new Set(parts).size, parts.length, `a part taps ${b.id} twice`);
        }
        /* no two buses whose trays overlap share a slot */
        for (let i = 0; i < W.buses.length; i++) for (let j = i + 1; j < W.buses.length; j++) {
          const a = W.buses[i], b = W.buses[j];
          const [a0, a1, b0, b1] = [trayIndex[a.upper], trayIndex[a.lower], trayIndex[b.upper], trayIndex[b.lower]];
          if (a0 <= b1 && b0 <= a1) assert.notEqual(a.slot, b.slot, `${a.id} and ${b.id} share slot ${a.slot}`);
        }
        /* every run on a scene axis, apart from the quarter turns of taps */
        for (const r of W.runs) {
          for (let i = 1; i < r.pts.length; i++) {
            const ax = axes(r.pts[i - 1], r.pts[i]);
            if (r.type !== 'tap' || i === 1 || i === r.pts.length - 1) assert.equal(ax.length, 1, `${r.id} (${r.type}) leaves the axes`);
            else assert.ok(!ax.includes(0), `${r.id} turns sideways`);
          }
        }
        /* wiring grows with layers, not links */
        const taps = W.buses.reduce((s, b) => s + b.taps.length, 0);
        assert.ok(W.lengths < 3 * W.buses.length + 2 * taps + W.direct, `${W.lengths} runs for ${W.buses.length} buses, ${taps} taps, ${W.direct} direct`);
        assert.equal(W.lengths, W.runs.length);

        /* nothing selected: nothing lit */
        assert.deepEqual(W.lit, []);
        /* selecting a part lights exactly the runs on the routes of its links */
        const routes = Object.fromEntries(links.map((l) => [l.id, l.route]));
        const busiest = () => Object.keys(seats).map((id) => [id, links.filter((l) => l.from === id || l.to === id).length]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3).map((x) => x[0]);
        const pick = name === 'dense' ? ['orders', 'log', 'graph'] : name === 'stress' ? ['orders', 'apigw', 'x0'] : busiest();
        for (const id of pick) {
          await H.setHash(t.page, 'theme=' + theme + '&select=' + id);
          const lit = (await H.hook(t.page, 'wiring')).lit.sort();
          const mine = new Set(links.filter((l) => l.from === id || l.to === id).map((l) => l.id));
          const want = W.runs.filter((r) => r.members.some((m) => mine.has(m))).map((r) => r.id).sort();
          assert.deepEqual(lit, want, `selecting ${id}`);
          assert.ok(lit.length > 0);
          for (const rid of lit) {
            const r = W.runs.find((x) => x.id === rid);
            const along = r.members.filter((m) => mine.has(m)).some((m) => r.pts.every((p) => onPolyline(p, routes[m])));
            assert.ok(along, `${rid} is lit but off the routes of ${id}`);
          }
        }
        await H.setHash(t.page, 'theme=' + theme);
        assert.deepEqual((await H.hook(t.page, 'wiring')).lit, []);
        await H.shot(t.page, `wiring-${name}-${theme}`);
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });
  }
}

test('clicking a run selects its link, or its bus when it carries several', async () => {
  const t = await H.open(browser, 'dense', '');
  try {
    const W = await H.hook(t.page, 'wiring');
    /* a run's middle: half way along it, so that it lies on the run whether the run is straight or an arc */
    const middle = (pts) => {
      const seg = pts.slice(1).map((p, i) => Math.hypot(...p.map((x, k) => x - pts[i][k])));
      let d = seg.reduce((s, x) => s + x, 0) / 2, i = 0;
      while (i < seg.length - 1 && d > seg[i]) d -= seg[i++];
      const t = seg[i] ? d / seg[i] : 0;
      return pts[i].map((x, k) => x + (pts[i + 1][k] - x) * t);
    };
    const visible = async (r) => {
      const a = await t.page.evaluate((p) => window.__r3d.project(p), r.pts[0]);
      const b = await t.page.evaluate((p) => window.__r3d.project(p), r.pts[r.pts.length - 1]);
      const m = await t.page.evaluate((p) => window.__r3d.project(p), middle(r.pts));
      const top = await t.page.evaluate(([x, y]) => { const c = document.querySelector('canvas').getBoundingClientRect(); const e = document.elementFromPoint(c.left + x, c.top + y); return e && e.tagName; }, m);
      return top === 'CANVAS' && Math.hypot(a[0] - b[0], a[1] - b[1]) > 30 ? m : null;
    };
    const click = async (m) => {
      const c = await t.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left, r.top]; });
      await t.page.mouse.click(c[0] + m[0], c[1] + m[1]);
      await H.settled(t.page);
      return (await H.hook(t.page, 'state')).selection;
    };
    let busDone = false, linkDone = false;
    for (const r of W.runs.filter((x) => x.type === 'riser' || x.type === 'rail' || x.type === 'direct')) {
      if ((r.members.length > 1 && busDone) || (r.members.length === 1 && linkDone)) continue;
      const m = await visible(r); if (!m) continue;
      const sel = await click(m);
      if (!sel || sel.type === 'part') { await H.setHash(t.page, ''); continue; }
      if (r.members.length > 1) { assert.deepEqual(sel, { type: 'bus', id: r.bus }); busDone = true; }
      else { assert.deepEqual(sel, { type: 'link', id: r.members[0] }); linkDone = true; }
      const lit = (await H.hook(t.page, 'wiring')).lit;
      assert.ok(lit.includes(r.id), 'the clicked run is lit');
      const text = await t.page.textContent('.r3-inspector');
      assert.match(text, sel.type === 'bus' ? /Links on this bus/ : /Evidence|Links behind this one/);
      await t.page.keyboard.press('Escape'); await H.settled(t.page);
      assert.equal((await H.hook(t.page, 'state')).selection, null);
      if (busDone && linkDone) break;
    }
    assert.ok(busDone, 'found and clicked a run that carries several links');
    assert.ok(linkDone, 'found and clicked a run that carries one link');
  } finally { await t.close(); }
});

test('static links are capped to the heaviest, with a toggle to show all', async () => {
  const map = H.loadMap('stress');
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
    const a = map.nodes[i].id, b = map.nodes[j].id;
    if (Math.floor(i / 2) < Math.floor(j / 2) && !map.edges.some((e) => e.from === a && e.to === b && e.kind === 'static')) map.edges.push({ from: a, to: b, kind: 'static', weight: 1 + (i + j) % 5 });
  }
  const t = await H.open(browser, 'stress', '', { map, tag: 'stress-allstatic' });
  try {
    const tun = await H.hook(t.page, 'tuning');
    let W = await H.hook(t.page, 'wiring');
    assert.ok(W.staticTotal > tun.wiring.staticCap);
    assert.equal(W.staticShown, tun.wiring.staticCap);
    const shownStatic = (await H.hook(t.page, 'links')).filter((l) => l.kind === 'static');
    assert.equal(shownStatic.length, tun.wiring.staticCap);
    await t.page.click('.r3-legend .r3-link');
    await H.settled(t.page);
    W = await H.hook(t.page, 'wiring');
    assert.equal(W.staticShown, W.staticTotal);
    assert.ok((await H.hook(t.page, 'seating')).every((s) => s.ok));
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});
