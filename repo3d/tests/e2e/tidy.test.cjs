// A busy map stays tidy, and a crowded layer goes on shelves (PROMPT.md sections 8.4 and 9).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

/* the least horizontal distance on screen between two risers whose spans overlap, in the default view */
async function riserSpacing(t) {
  const W = await H.hook(t.page, 'wiring'), idx = Object.fromEntries((await H.hook(t.page, 'trays')).map((q) => [q.id, q.index]));
  const rs = [];
  for (const b of W.buses.filter((x) => x.riser)) {
    const [u] = await H.hook(t.page, 'project', [b.riser.x, (b.riser.y0 + b.riser.y1) / 2, b.riser.z]);
    rs.push({ id: b.id, a: idx[b.upper], c: idx[b.lower], u });
  }
  let min = Infinity, pair = null;
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
    const p = rs[i], q = rs[j];
    if (p.a <= q.c && q.a <= p.c) { const d = Math.abs(p.u - q.u); if (d < min) { min = d; pair = [p.id, q.id]; } }
  }
  return { min, pair, count: rs.length };
}

for (const name of ['stress', 'dense'].concat(H.EXAMPLES)) {
  test(`${name}: risers stand apart on screen, and most labels are shown`, async () => {
    const t = await H.open(browser, name, '');
    try {
      const sp = await riserSpacing(t);
      assert.ok(sp.count > 2, 'the map has risers');
      assert.ok(sp.min >= 6, `overlapping risers ${sp.pair} are ${sp.min.toFixed(1)} px apart in the default view`);
      /* the map still reads at the default view: most of its labels are shown */
      const lm = await H.hook(t.page, 'labelMetrics');
      assert.ok(lm.collapsed <= Math.ceil(lm.items.length * 0.1), `${lm.collapsed} of ${lm.items.length} labels collapsed`);
      await H.shot(t.page, `tidy-${name}`);
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });
}

/* Neumorph's trays are rows of parts: none is narrower than its minimum row */
for (const name of ['stress', 'dense'].concat(H.EXAMPLES)) {
  test(`${name}: no tray is narrower than the minimum row`, H.onlyIn('neumorph'), async () => {
    const t = await H.open(browser, name, '');
    try {
      const S = (await H.hook(t.page, 'tuning')).stack;
      for (const tr of await H.hook(t.page, 'trays')) {
        const w = tr.extent.x1 - tr.extent.x0;
        assert.ok(w >= (S.minRow - 1) * S.pitch - 1e-6, `${tr.id} is ${w.toFixed(2)} wide, less than ${S.minRow} pitches`);
      }
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });
}

/* Neumorph puts a crowded layer on shelves; a style without shelves seats it on one floor (see atelier.test.cjs) */
test('shelves: a layer of seven to twelve parts is drawn on two trays under one caption', H.onlyIn('neumorph'), async () => {
  const map = H.loadMap('shelves');
  const t = await H.open(browser, 'shelves', '');
  try {
    const trays = await H.hook(t.page, 'trays'), caps = await H.hook(t.page, 'captions');
    const crowded = map.layers.filter((l) => map.nodes.filter((n) => n.layer === l.id).length > 6);
    assert.ok(crowded.length >= 1, 'the dev map has a crowded layer');
    for (const L of map.layers) {
      const own = map.nodes.filter((n) => n.layer === L.id), mine = trays.filter((q) => q.layer === L.id);
      const want = own.length > 6 ? Math.ceil(own.length / 6) : 1;
      assert.equal(mine.length, want, `${L.id}: ${want} tray(s)`);
      mine.forEach((q, i) => { assert.equal(q.shelf, i); assert.equal(q.shelves, want); });
      for (const q of mine) assert.ok(q.parts.length <= 6, `${q.id} seats at most six`);
      assert.deepEqual(mine.flatMap((q) => q.parts).sort(), own.map((n) => n.id).sort(), `${L.id}: every part on one of its shelves`);
      /* shelves are neighbours in the stack */
      for (let i = 1; i < mine.length; i++) assert.equal(mine[i].index, mine[i - 1].index + 1);
      const cap = caps.filter((c) => c.layer === L.id);
      assert.equal(cap.length, 1, `${L.id}: one caption`);
      assert.deepEqual(cap[0].trays, mine.map((q) => q.id));
      assert.equal(cap[0].bracket, want > 1, `${L.id}: a bracket only across shelves`);
    }
    /* the parts with more links sit on the upper shelf */
    const root = {}; const walk = (n, r) => { root[n.id] = r; (n.children || []).forEach((c) => walk(c, r)); };
    map.nodes.forEach((n) => walk(n, n.id)); (map.externals || []).forEach((n) => { root[n.id] = n.id; });
    const degree = {};
    for (const e of map.edges) { if (e.from === e.to || !root[e.from] || !root[e.to]) continue; for (const k of [root[e.from], root[e.to]]) degree[k] = (degree[k] || 0) + 1; }
    for (const L of crowded) {
      const [upper, lower] = trays.filter((q) => q.layer === L.id);
      const lo = Math.min(...upper.parts.map((id) => degree[id] || 0)), hi = Math.max(...lower.parts.map((id) => degree[id] || 0));
      assert.ok(lo >= hi, `${L.id}: the upper shelf holds the busier parts (${lo} >= ${hi})`);
    }
    /* parts on the two shelves of one layer talk over a bus between them, never a direct run */
    const seats = Object.fromEntries((await H.hook(t.page, 'seating')).map((s) => [s.id, s]));
    const between = (await H.hook(t.page, 'links')).filter((l) => seats[l.from].layer === seats[l.to].layer && seats[l.from].tray !== seats[l.to].tray);
    assert.ok(between.length > 0, 'links between shelves');
    for (const l of between) { assert.equal(l.direct, false); assert.ok(l.bus, `${l.id} runs on a bus`); }
    /* the caption's bracket is drawn and on screen */
    const br = await t.page.$$eval('.r3-bracket', (els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.height > 4; }).length);
    assert.ok(br >= 1, 'the bracket is drawn');
    await H.shot(t.page, 'shelves');
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});
