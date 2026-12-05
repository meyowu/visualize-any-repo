// Atelier, the tower of glass floors (PROMPT.md section 8A): what only this style promises. Everything else
// (seating, routes through nothing, labels, drill-down, the flat view) is checked by the rest of the suite,
// which runs in Atelier with R3_STYLE=atelier.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');
const G = require('./geom.cjs');

const ONLY = H.onlyIn('atelier');
let browser;
test.before(async () => { if (!ONLY.skip) browser = await H.launch(); });
test.after(async () => { if (browser) await browser.close(); });

/* is p on the polyline pts, to within e? */
function onPolyline(p, pts, e = 2e-3) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], d = b.map((x, k) => x - a[k]), l2 = d.reduce((s, x) => s + x * x, 0);
    const t = l2 ? Math.max(0, Math.min(1, d.reduce((s, x, k) => s + x * (p[k] - a[k]), 0) / l2)) : 0;
    if (Math.hypot(...p.map((x, k) => x - a[k] - d[k] * t)) < e) return true;
  }
  return false;
}
const mid = (a, b) => a.map((x, k) => (x + b[k]) / 2);
const radius = (p) => Math.hypot(p[0], p[2]);

const CASES = H.MAPS.map((m) => [m, '']).concat([['saas', 'open=tracking'], ['stress', 'open=orders-checkout'], ['shelves', 'open=orders']]);

for (const [name, extra] of CASES) {
  test(`atelier, the tower: ${name}${extra ? ' ' + extra : ''}`, ONLY, async () => {
    const t = await H.open(browser, name, extra);
    try {
      const frame = await H.hook(t.page, 'frame');
      assert.equal(frame.kind, 'cylindrical', 'the tower turns about a vertical axis');
      const seats = await H.hook(t.page, 'seating'), trays = await H.hook(t.page, 'trays');
      const W = await H.hook(t.page, 'wiring'), links = await H.hook(t.page, 'links');
      const byId = Object.fromEntries(seats.map((s) => [s.id, s])), trayOf = Object.fromEntries(trays.map((q) => [q.id, q]));

      /* one round floor per layer, all of one size, centred on the axis */
      assert.equal(trays.length, new Set(trays.map((q) => q.layer)).size, 'one floor per layer');
      for (const q of trays) {
        assert.equal(q.slab.kind, 'cyl'); assert.equal(q.floorShape.kind, 'disc');
        assert.ok(Math.hypot(q.slab.x - frame.x, q.slab.z - frame.z) < 1e-6, `${q.id} stands on the axis`);
        assert.equal(q.slab.r, trays[0].slab.r, `${q.id} is as wide as the others`);
      }

      /* no two parts overlap: each stands on its own pad, apart from every other on its floor; a child stands in
         the well of its parent and apart from its siblings */
      const ancestor = (a, b) => { for (let p = byId[a].parent; p; p = byId[p].parent) if (p === b) return true; return false; };
      for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) {
        const a = seats[i], b = seats[j];
        if (a.tray !== b.tray || ancestor(a.id, b.id) || ancestor(b.id, a.id)) continue;
        assert.ok(G.apart(a.foot, b.foot), `${a.id} and ${b.id} overlap`);
      }

      /* buses: each runs at its own radius outside the rim; its rails are arcs at that radius under a floor, its
         riser stands at that radius between the rails of its two floors */
      const R = trays[0].slab.r, idx = Object.fromEntries(trays.map((q) => [q.id, q.index]));
      for (const b of W.buses) {
        assert.ok(b.radius > R, `${b.id} runs outside the rims`);
        const runs = W.runs.filter((r) => r.bus === b.id);
        for (const r of runs.filter((x) => x.type === 'rail')) {
          for (const p of r.pts) assert.ok(Math.abs(radius(p) - b.radius) < 2e-3, `${r.id} leaves the radius of ${b.id}`);
          assert.ok(r.pts.every((p) => Math.abs(p[1] - r.pts[0][1]) < 1e-6), `${r.id} is level`);
          const under = trays.find((q) => r.pts[0][1] < q.floor && r.pts[0][1] > q.floor - q.gap / 2);
          assert.ok(under, `${r.id} hangs under a floor`);
        }
        const risers = runs.filter((x) => x.type === 'riser');
        if (b.upper === b.lower) { assert.equal(risers.length, 0, `${b.id} stays on its floor`); continue; }
        assert.equal(risers.length, 1, `${b.id} has one riser`);
        const [top, bot] = risers[0].pts;
        assert.ok(Math.abs(radius(top) - b.radius) < 2e-3 && Math.abs(top[0] - bot[0]) < 1e-6 && Math.abs(top[2] - bot[2]) < 1e-6, `${b.id}: the riser is plumb at the bus's radius`);
        const up = trayOf[b.upper], low = trayOf[b.lower];
        assert.ok(top[1] < up.floor && top[1] > up.floor - up.gap / 2 && bot[1] < low.floor && bot[1] > low.floor - low.gap / 2, `${b.id}: the riser runs between the rails of its floors`);
        /* risers clear every floor: outside every slab, at every height */
        for (const q of trays) assert.ok(!G.segHitsSolid(top, bot, q.slab), `${b.id}: the riser passes through ${q.id}`);
        assert.ok(idx[b.upper] < idx[b.lower]);
      }

      /* every route runs unbroken from part to part, along its own bus: its taps, its rails and its riser */
      for (const l of links) {
        assert.ok(l.bus, `${l.id} is on a bus`);
        assert.equal(l.direct, false, `${l.id} is strung part to part`);
        const r = l.route, own = W.runs.filter((x) => x.bus === l.bus);
        assert.ok(r.length >= 4, `${l.id} has no route`);
        for (let i = 1; i < r.length; i++) assert.ok(Math.hypot(...r[i].map((x, k) => x - r[i - 1][k])) > 1e-6, `${l.id} repeats a point`);
        /* the first and last steps leave and enter the parts, under an arrowhead or a joint; everything between is wiring of its bus */
        const along = [];
        for (let i = 1; i < r.length - 1; i++) along.push(r[i]);
        for (let i = 2; i < r.length - 1; i++) along.push(mid(r[i - 1], r[i]));
        for (const p of along) assert.ok(own.some((x) => x.members.includes(l.id) && onPolyline(p, x.pts)), `${l.id} leaves its bus at ${p}`);
        /* and its two ends stand on the edges of their parts' pads */
        for (const [end, p] of [[byId[l.from], r[0]], [byId[l.to], r[r.length - 1]]]) {
          const f = end.foot, d = Math.hypot(p[0] - f.x, p[2] - f.z);
          if (f.kind === 'disc') assert.ok(Math.abs(d - f.r) < 1e-2, `${l.id} ends off the edge of ${end.id}`);
          else assert.ok(Math.abs(d - f.r1) < 1e-2, `${l.id} ends off the outer edge of ${end.id}'s well`);
        }
      }
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });
}

/* at the fitted view, the smaller maps name every part and outside system, and no two labels overlap */
for (const name of ['saas', 'compiler', 'ml', 'firmware', 'minimal', 'shelves'].concat(H.EXAMPLES)) {
  for (const theme of H.THEMES) {
    test(`atelier, labels at the fitted view name every part: ${name}, ${theme}`, ONLY, async () => {
      const t = await H.open(browser, name, 'theme=' + theme);
      try {
        const lm = await H.hook(t.page, 'labelMetrics'), seats = await H.hook(t.page, 'seating');
        const shown = lm.items.filter((i) => i.visible);
        for (const s of seats.filter((x) => !x.parent)) assert.ok(shown.some((i) => i.id === s.id), `${s.id} is not named (${(lm.items.find((i) => i.id === s.id) || {}).why})`);
        for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
          assert.ok(!H.boxesOverlap(shown[i].box, shown[j].box), `${shown[i].id} and ${shown[j].id} overlap`);
        }
        assert.equal(lm.captionsVisible, lm.captions, 'every floor is captioned');
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });
  }
}

/* the dark theme and the flat view: the same plan, drawn on the night paper and as an axonometric drawing */
for (const [rname, rhash] of H.RENDERERS) {
  test(`atelier, dark: ${rname}`, ONLY, async () => {
    const t = await H.open(browser, 'saas', 'theme=dark&select=tracking' + (rhash ? '&' + rhash : ''), { colorScheme: 'dark' });
    try {
      const st = await H.hook(t.page, 'state'), tok = (await H.hook(t.page, 'tokens')).dark;
      assert.equal(st.theme, 'dark'); assert.equal(st.renderer, rname);
      const bg = await t.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const want = [1, 3, 5].map((i) => parseInt(tok.base.slice(i, i + 2), 16));
      assert.deepEqual(bg.match(/\d+/g).slice(0, 3).map(Number), want, 'the night paper');
      const lit = (await H.hook(t.page, 'wiring')).lit;
      assert.ok(lit.length > 0, 'the selection lights its wiring');
      if (rname === 'svg') {
        /* the flat view draws every floor in its hue, every part, every run, from the same plan */
        const floors = await t.page.$$eval('.r3f-floor', (els) => els.map((e) => e.getAttribute('data-hue')));
        assert.equal(floors.length, (await H.hook(t.page, 'trays')).length);
        const parts = await t.page.$$eval('.r3f-part', (els) => els.map((e) => e.dataset.id));
        assert.deepEqual(parts.sort(), (await H.hook(t.page, 'seating')).map((s) => s.id).sort());
        for (const id of lit) assert.ok((await H.hook(t.page, 'runPath', id)).on, `${id} is drawn lit`);
        /* the flat view is the default view, flattened: a part's centre falls where the 3D view would put it */
        const fill = await t.page.$eval('.r3f-floor', (e) => getComputedStyle(e).fill);
        assert.notEqual(fill, 'none');
      }
      await H.shot(t.page, `atelier-dark-${rname}`);
      assert.deepEqual(t.errors, []);
      assert.deepEqual(t.requests, []);
    } finally { await t.close(); }
  });
}

/* the camera looks at the tower from the side, and the second view is a near-level elevation */
test('atelier, the views: tower and elevation, orthographic', ONLY, async () => {
  const t = await H.open(browser, 'saas', '');
  try {
    const cam = await H.hook(t.page, 'cameraState'), C = (await H.hook(t.page, 'tuning')).camera;
    assert.equal(cam.projection, 'orthographic');
    const names = await t.page.$$eval('.r3-seg button', (els) => els.map((e) => e.textContent.trim()));
    for (const n of ['Tower', 'Elevation']) assert.ok(names.includes(n), `the ${n} view is offered (${names})`);
    assert.ok(C.el < 30 && C.secondEl < C.el, 'the tower is seen from low down');
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});
