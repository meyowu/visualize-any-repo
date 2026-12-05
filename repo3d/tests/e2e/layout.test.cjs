// Seating and links (PROMPT.md section 9): every map, both themes.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');

const EPS = 1e-3;
const inside = (p, b, e = EPS) => p[0] >= b.x0 - e && p[0] <= b.x1 + e && p[1] >= b.y0 - e && p[1] <= b.y1 + e && p[2] >= b.z0 - e && p[2] <= b.z1 + e;
/* does the segment a-b pass through the inside of box b (shrunk by e)? */
function segHitsBox(a, c, b, e = 1e-3) {
  const lo = [b.x0 + e, b.y0 + e, b.z0 + e], hi = [b.x1 - e, b.y1 - e, b.z1 - e];
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = c[k] - a[k];
    if (Math.abs(d) < 1e-12) { if (a[k] <= lo[k] || a[k] >= hi[k]) return false; continue; }
    let ta = (lo[k] - a[k]) / d, tb = (hi[k] - a[k]) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 >= t1) return false;
  }
  return t1 - t0 > 1e-6;
}
const axes = (a, c) => [0, 1, 2].filter((k) => Math.abs(a[k] - c[k]) > 1e-6);

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

for (const theme of H.THEMES) {
  for (const name of H.MAPS) {
    test(`seating and links: ${name}, ${theme}`, async () => {
      const t = await H.open(browser, name, 'theme=' + theme);
      try {
        const seats = await H.hook(t.page, 'seating');
        const trays = await H.hook(t.page, 'trays');
        const links = await H.hook(t.page, 'links');
        const byId = Object.fromEntries(seats.map((s) => [s.id, s]));
        const trayOf = Object.fromEntries(trays.map((tr) => [tr.id, tr]));
        assert.ok(seats.length > 0);

        /* seating: on the surface, headroom, enclosed, externals outside */
        for (const s of seats) {
          assert.ok(s.ok, `${s.id} not ok: ${JSON.stringify(s)}`);
          assert.ok(Math.abs(s.footY - s.surfaceY) < 1e-6, `${s.id} floats or sinks`);
          if (s.headroom !== null) assert.ok(s.headroom > 0, `${s.id} touches the layer above`);
          if (s.isExternal) assert.ok(s.box.x0 > trayOf[s.layer].extent.x1, `${s.id} is not outside its tray`);
          else {
            const w = trayOf[s.layer].well;
            assert.ok(s.box.x0 >= w.x0 - EPS && s.box.x1 <= w.x1 + EPS && s.box.z0 >= w.z0 - EPS && s.box.z1 <= w.z1 + EPS, `${s.id} not enclosed`);
          }
        }
        /* one gap for the whole stack, and trays in order surface to foundation */
        for (let i = 1; i < trays.length; i++) assert.ok(trays[i].floor < trays[i - 1].floor);

        /* links: routes from the right base to the right base, unbroken, on axis, through nothing */
        const lanes = {};
        for (const l of links) {
          const r = l.route;
          assert.ok(r.length >= 2, `${l.id} has no route`);
          assert.ok(inside(r[0], byId[l.from].box, 1e-2), `${l.id} does not start at ${l.from}`);
          assert.ok(inside(r[r.length - 1], byId[l.to].box, 1e-2), `${l.id} does not end at ${l.to}`);
          for (let i = 1; i < r.length; i++) {
            assert.ok(r[i].every(Number.isFinite), `${l.id} broken`);
            const ax = axes(r[i - 1], r[i]);
            assert.ok(ax.length >= 1, `${l.id} repeats a point`);
            if (ax.length > 1) assert.ok(!ax.includes(0), `${l.id} leaves the axes outside a tap's quarter turn`);
            for (const s of seats) assert.ok(!segHitsBox(r[i - 1], r[i], s.box), `${l.id} passes through ${s.id}`);
            for (const tr of trays) {
              const slab = { x0: tr.extent.x0, x1: tr.extent.x1, y0: tr.extent.y0, y1: tr.extent.y1, z0: tr.extent.z0, z1: tr.extent.z1 };
              assert.ok(!segHitsBox(r[i - 1], r[i], slab), `${l.id} passes through tray ${tr.id}`);
            }
          }
          assert.equal(l.onAxis, true, `${l.id} off axis`);
          assert.equal(l.clearsParts, true, `${l.id} reported through a part`);
          const a = byId[l.from], b = byId[l.to];
          if (l.direct) {
            assert.equal(a.layer, b.layer);
            const floor = trayOf[a.layer].floor;
            for (const p of r) assert.ok(p[1] > floor + EPS && p[1] > trayOf[a.layer].extent.y1 - 1e-6 + 0, `${l.id} dips under the surface`);
            const key = [l.from, l.to].sort().join('|');
            (lanes[key] = lanes[key] || []).push(l.lane);
          } else if (a.layer === b.layer) {
            /* a link along one tray with parts between: above the surface on the tray, outside it below */
            const tr = trayOf[a.layer];
            for (const p of r) assert.ok(p[1] >= tr.floor - EPS || p[2] > tr.extent.z1 + EPS, `${l.id} goes under its tray`);
          } else {
            for (const p of r) {
              const onTray = trays.some((tr) => p[1] < tr.floor - EPS && p[1] > tr.extent.y0 - 0.5 && p[2] <= tr.extent.z1 && p[0] >= tr.extent.x0 && p[0] <= tr.extent.x1);
              assert.ok(!onTray, `${l.id} runs under a tray instead of outside it`);
            }
          }
        }
        for (const key of Object.keys(lanes)) assert.equal(new Set(lanes[key]).size, lanes[key].length, `direct links ${key} share a lane`);
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    });
  }
}

test('positions are a pure function of the map', async () => {
  const a = await H.open(browser, 'dense', 'theme=light');
  const b = await H.open(browser, 'dense', 'theme=dark&select=orders');
  try {
    const wa = await H.hook(a.page, 'wiring'), wb = await H.hook(b.page, 'wiring');
    assert.deepEqual(wa.runs, wb.runs);
    assert.deepEqual(await H.hook(a.page, 'seating'), await H.hook(b.page, 'seating'));
  } finally { await a.close(); await b.close(); }
});
