// Labels (PROMPT.md sections 7.4 and 9): motion, distance, hover.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

async function zoomTo(page, ratio, out) {
  const spot = await H.emptySpot(page);
  await page.mouse.move(spot[0], spot[1]);
  for (let i = 0; i < 40; i++) {
    const z = (await H.hook(page, 'labelMetrics')).zoomRatio;
    if (out ? z <= ratio : z >= ratio) return z;
    await page.mouse.wheel(0, out ? 300 : -300);
    await H.settled(page);
  }
  return (await H.hook(page, 'labelMetrics')).zoomRatio;
}
function overlaps(items) {
  const v = items.filter((i) => i.visible), out = [];
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) if (H.boxesOverlap(v[i].box, v[j].box)) out.push(v[i].id + '/' + v[j].id);
  return out;
}

for (const theme of H.THEMES) {
  test(`motion: a real orbit and wheel zoom move labels without changing them, ${theme}`, async () => {
    const t = await H.open(browser, 'dense', 'theme=' + theme);
    try {
      const before = await H.hook(t.page, 'labelMetrics');
      const cam0 = await H.hook(t.page, 'cameraState');
      const [x, y] = await H.emptySpot(t.page);
      await t.page.mouse.move(x, y);
      await t.page.mouse.down();
      for (let i = 1; i <= 12; i++) await t.page.mouse.move(x - i * 14, y - i * 4);
      await t.page.mouse.up();
      for (let i = 0; i < 4; i++) { await t.page.mouse.wheel(0, 120); await t.page.waitForTimeout(16); }
      for (let i = 0; i < 4; i++) { await t.page.mouse.wheel(0, -90); await t.page.waitForTimeout(16); }
      await H.settled(t.page);
      const after = await H.hook(t.page, 'labelMetrics');
      const cam1 = await H.hook(t.page, 'cameraState');
      assert.ok(after.moveFrames > before.moveFrames, 'the camera moved');
      assert.ok(Math.abs(cam1.az - cam0.az) > 1, 'the orbit turned the view');
      assert.equal(after.slotChangesDuringMove, 0);
      assert.equal(after.shapeChangesDuringMove, 0);
      assert.equal(after.collapsesDuringMove, 0);
      assert.deepEqual(overlaps(after.items), []);
      const st = await H.hook(t.page, 'state');
      assert.match(st.hash, /az=-?\d+/, 'the view is written to the URL');
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });

  test(`distance: far away labels sit at the floor, thin out by priority and come back, ${theme}`, async () => {
    const t = await H.open(browser, 'dense', 'theme=' + theme + '&select=orders');
    try {
      const tun = await H.hook(t.page, 'tuning');
      const near = await H.hook(t.page, 'labelMetrics');
      const z = await zoomTo(t.page, 0.4, true);
      assert.ok(z <= 0.4, `zoomed out to ${z}`);
      const far = await H.hook(t.page, 'labelMetrics');
      assert.equal(far.scale, tun.labels.floor, 'labels rest at the floor');
      for (const it of far.items) if (it.visible) assert.equal(it.scale, tun.labels.floor);
      assert.deepEqual(overlaps(far.items), [], 'no two labels overlap');
      assert.ok(far.items.find((i) => i.id === 'orders').visible, 'the selected label stays');
      assert.equal(far.captionsVisible, far.captions, 'every layer caption stays');
      assert.ok(far.collapsed > 0, 'some labels gave way');
      const hints = await t.page.$$eval('.r3-caption i', (els) => els.map((e) => getComputedStyle(e).display));
      assert.ok(hints.every((d) => d === 'none'), 'caption hints are dropped far away');
      await H.shot(t.page, `distance-far-${theme}`);

      /* hovering an unlabelled part reveals its name at a readable size */
      const visibleBoxes = far.items.filter((i) => i.visible).map((i) => i.box);
      const target = far.items.find((i) => !i.visible && i.centre.every(Number.isFinite) && !visibleBoxes.some((b) => i.centre[0] > b[0] - 4 && i.centre[0] < b[2] + 4 && i.centre[1] > b[1] - 4 && i.centre[1] < b[3] + 4));
      assert.ok(target, 'an unlabelled part to hover');
      const c = await t.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left, r.top]; });
      await t.page.mouse.move(c[0] + target.centre[0], c[1] + target.centre[1]);
      await t.page.waitForTimeout(120);
      const hov = await H.hook(t.page, 'labelMetrics');
      const st = await H.hook(t.page, 'state');
      assert.ok(st.hover && st.hover.type === 'part', 'the part is hovered');
      assert.ok(hov.reveal, 'its label is revealed');
      assert.equal(hov.reveal.id, st.hover.id);
      assert.ok(hov.reveal.fontPx >= 11, `revealed at ${hov.reveal.fontPx}px`);
      await H.shot(t.page, `distance-reveal-${theme}`);
      await t.page.mouse.move(c[0] + 5, c[1] + 300);

      /* zooming back in restores every label */
      await zoomTo(t.page, near.zoomRatio, false);
      const back = await H.hook(t.page, 'labelMetrics');
      assert.equal(back.collapsed, near.collapsed, 'every label is back');
      assert.equal(back.scale, near.scale);
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });

  test(`distance: the labels of a tour step stay far away, ${theme}`, async () => {
    const t = await H.open(browser, 'dense', 'theme=' + theme + '&tour=2');
    try {
      await zoomTo(t.page, 0.4, true);
      const far = await H.hook(t.page, 'labelMetrics');
      const st = await H.hook(t.page, 'state');
      for (const id of st.tour.focus) assert.ok(far.items.find((i) => i.id === id).visible, `${id} is shown`);
      assert.deepEqual(overlaps(far.items), []);
    } finally { await t.close(); }
  });

  test(`hover: hovering each visible label moves no other label, ${theme}`, async () => {
    for (const name of ['dense', 'saas']) {
      const t = await H.open(browser, name, 'theme=' + theme);
      try {
        const base = await H.hook(t.page, 'labelMetrics');
        const boxes = Object.fromEntries(base.items.map((i) => [i.id, i.box.join(',') + '|' + i.visible + '|' + i.slot]));
        const stage = await t.page.evaluate(() => { const r = document.querySelector('.r3-stage').getBoundingClientRect(); return [r.left, r.top]; });
        for (const it of base.items.filter((i) => i.visible)) {
          await t.page.mouse.move(stage[0] + (it.box[0] + it.box[2]) / 2, stage[1] + (it.box[1] + it.box[3]) / 2);
          await t.page.waitForTimeout(40);
          const now = await H.hook(t.page, 'labelMetrics');
          const st = await H.hook(t.page, 'state');
          assert.deepEqual(st.hover, { type: 'part', id: it.id }, `hovering ${it.id}`);
          for (const o of now.items) if (o.id !== it.id) assert.equal(o.box.join(',') + '|' + o.visible + '|' + o.slot, boxes[o.id], `hovering ${it.id} moved ${o.id}`);
        }
        assert.deepEqual(t.errors, []);
      } finally { await t.close(); }
    }
  });
}

test('labels follow the scene: full size at the design scale, never beyond the ceiling', async () => {
  const t = await H.open(browser, 'minimal', '');
  try {
    const tun = await H.hook(t.page, 'tuning');
    const m = await H.hook(t.page, 'labelMetrics');
    assert.ok(m.scale <= tun.labels.ceil && m.scale >= tun.labels.floor);
    assert.ok(Math.abs(m.scale * 20 - Math.round(m.scale * 20)) < 1e-6, 'size moves in 5 % steps');
    assert.ok(m.items[0].visible);
    await H.shot(t.page, 'minimal');
  } finally { await t.close(); }
});
