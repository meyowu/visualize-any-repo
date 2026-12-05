// Seating and links (PROMPT.md section 9): every map, both themes.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');
const G = require('./geom.cjs');

const EPS = 1e-3;
const inside = (p, b, e = EPS) => p[0] >= b.x0 - e && p[0] <= b.x1 + e && p[1] >= b.y0 - e && p[1] <= b.y1 + e && p[2] >= b.z0 - e && p[2] <= b.z1 + e;
/* a route ends on a part's base (on its footprint, when the style gives one); for an opened part, on the
   front edge of its well (on the outer edge of its ring sector, when it is one), at link height */
function atBase(p, seat) {
  if (!seat.open) return inside(p, seat.box, 1e-2) && (!seat.foot || G.onFoot(seat.foot, p[0], p[2], 1e-2));
  const b = seat.box, f = seat.foot, rise = p[1] > seat.surfaceY && p[1] < seat.surfaceY + 0.4;
  if (f && f.kind === 'sector') return Math.abs(Math.hypot(p[0] - f.x, p[2] - f.z) - f.r1) < 1e-2 && G.onFoot(f, p[0], p[2], 1e-2) && rise;
  return Math.abs(p[2] - b.z1) < 1e-2 && p[0] >= b.x0 && p[0] <= b.x1 && rise;
}
/* how far a route's first point is from the middle of an opened part's well: along x, or along its arc */
function offMiddle(p, seat) {
  const f = seat.foot;
  if (f && f.kind === 'sector') return Math.abs(G.turn((f.a0 + f.a1) / 2, Math.atan2(p[2] - f.z, p[0] - f.x))) * f.r1;
  return Math.abs(p[0] - (seat.box.x0 + seat.box.x1) / 2);
}
/* is a point below a tray's floor also under the tray itself (over its slab, or not in front of it)? */
const overSlab = (p, tr) => (tr.slab ? G.onFoot(tr.slab, p[0], p[2], 0) : p[2] <= tr.extent.z1 && p[0] >= tr.extent.x0 && p[0] <= tr.extent.x1);

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

/* every map closed, and a few with parts opened (wells, nested wells) */
const CASES = H.MAPS.map((m) => [m, '']).concat([['saas', 'open=tracking'], ['stress', 'open=orders-checkout'], ['stress', 'open=portal,model'], ['shelves', 'open=orders']]);
for (const theme of H.THEMES) {
  for (const [name, extra] of CASES) {
    test(`seating and links: ${name}${extra ? ' ' + extra : ''}, ${theme}`, async () => {
      const t = await H.open(browser, name, 'theme=' + theme + (extra ? '&' + extra : ''));
      try {
        const seats = await H.hook(t.page, 'seating');
        const trays = await H.hook(t.page, 'trays');
        const links = await H.hook(t.page, 'links');
        const frame = await H.hook(t.page, 'frame'), tol = G.axisTol(frame);
        const byId = Object.fromEntries(seats.map((s) => [s.id, s]));
        const trayOf = Object.fromEntries(trays.map((tr) => [tr.id, tr]));
        assert.ok(seats.length > 0);
        if (extra) assert.ok((await H.hook(t.page, 'state')).open.length > 0, 'something is open');
        /* every solid a link must clear: bases, controls, the tabs of open parts; or the style's own solids */
        const solids = [];
        for (const s of seats) {
          if (s.solids) s.solids.forEach((sol, i) => solids.push({ id: s.id + '#' + i, box: sol }));
          else { solids.push({ id: s.id, box: s.box }); if (s.tab) solids.push({ id: s.id + ' tab', box: s.tab }); }
        }

        /* seating: on the surface, headroom, enclosed, externals outside */
        for (const s of seats) {
          assert.ok(s.ok, `${s.id} not ok: ${JSON.stringify(s)}`);
          assert.ok(Math.abs(s.footY - s.surfaceY) < 1e-6, `${s.id} floats or sinks`);
          if (s.headroom !== null) assert.ok(s.headroom > 0, `${s.id} touches the layer above`);
          const tr = trayOf[s.tray];
          if (s.isExternal) assert.ok(tr.slab ? G.apart(tr.slab, s.foot || G.box(s.box)) : s.box.x0 > tr.extent.x1, `${s.id} is not outside its tray`);
          else {
            const w = tr.well;
            assert.ok(s.box.x0 >= w.x0 - EPS && s.box.x1 <= w.x1 + EPS && s.box.z0 >= w.z0 - EPS && s.box.z1 <= w.z1 + EPS, `${s.id} not enclosed`);
            if (tr.floorShape) assert.ok(G.within(tr.floorShape, s.foot || G.box(s.box)), `${s.id} not enclosed by its floor`);
          }
        }
        /* one gap for the whole stack, and trays in order surface to foundation */
        for (let i = 1; i < trays.length; i++) assert.ok(trays[i].floor < trays[i - 1].floor);

        /* links: routes from the right base to the right base, unbroken, on axis, through nothing */
        const lanes = {};
        for (const l of links) {
          const r = l.route;
          assert.ok(r.length >= 2, `${l.id} has no route`);
          assert.ok(atBase(r[0], byId[l.from]), `${l.id} does not start at ${l.from}`);
          assert.ok(atBase(r[r.length - 1], byId[l.to]), `${l.id} does not end at ${l.to}`);
          if (byId[l.from].open) assert.ok(offMiddle(r[0], byId[l.from]) < 1, `${l.id} leaves ${l.from} away from the middle of its well`);
          for (let i = 1; i < r.length; i++) {
            assert.ok(r[i].every(Number.isFinite), `${l.id} broken`);
            const ax = G.axesMoved(frame, r[i - 1], r[i], tol);
            assert.ok(ax.length >= 1, `${l.id} repeats a point`);
            if (ax.length > 1) assert.ok(!ax.includes(0), `${l.id} leaves the axes outside a tap's quarter turn`);
            for (const s of solids) assert.ok(!G.segHitsSolid(r[i - 1], r[i], s.box), `${l.id} passes through ${s.id}`);
            for (const tr of trays) {
              const slab = tr.slab || { x0: tr.extent.x0, x1: tr.extent.x1, y0: tr.extent.y0, y1: tr.extent.y1, z0: tr.extent.z0, z1: tr.extent.z1 };
              assert.ok(!G.segHitsSolid(r[i - 1], r[i], slab), `${l.id} passes through tray ${tr.id}`);
            }
          }
          assert.equal(l.onAxis, true, `${l.id} off axis`);
          assert.equal(l.clearsParts, true, `${l.id} reported through a part`);
          const a = byId[l.from], b = byId[l.to];
          if (l.direct) {
            assert.equal(a.tray, b.tray);
            const floor = trayOf[a.tray].floor;
            for (const p of r) assert.ok(p[1] > floor + EPS && p[1] > trayOf[a.tray].extent.y1 - 1e-6 + 0, `${l.id} dips under the surface`);
            const key = [l.from, l.to].sort().join('|');
            (lanes[key] = lanes[key] || []).push(l.lane);
          } else if (a.tray === b.tray) {
            /* a link along one tray with parts between: above the surface on the tray, outside it below */
            const tr = trayOf[a.tray];
            for (const p of r) assert.ok(p[1] >= tr.floor - EPS || (tr.slab ? !G.onFoot(tr.slab, p[0], p[2], EPS) : p[2] > tr.extent.z1 + EPS), `${l.id} goes under its tray`);
          } else {
            for (const p of r) {
              const onTray = trays.some((tr) => p[1] < tr.floor - EPS && p[1] > tr.extent.y0 - 0.5 && overSlab(p, tr));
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
