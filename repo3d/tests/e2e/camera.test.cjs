// Camera ownership, tours, keys and idle (PROMPT.md sections 7.5, 7.6 and 9).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.cjs');

let browser;
test.before(async () => { browser = await H.launch(); });
test.after(async () => { await browser.close(); });

const same = (a, b) => Math.abs(a.az - b.az) < 1e-3 && Math.abs(a.el - b.el) < 1e-3 && Math.abs(a.zoom - b.zoom) < 1e-6 && a.target.every((x, i) => Math.abs(x - b.target[i]) < 1e-4);

for (const theme of H.THEMES) {
  test(`tours light things up and never move the camera, ${theme}`, async () => {
    const t = await H.open(browser, 'saas', 'theme=' + theme);
    try {
      const w0 = await H.hook(t.page, 'cameraWrites');
      const cam0 = await H.hook(t.page, 'cameraState');
      const check = async (what, step) => {
        await H.settled(t.page);
        assert.equal(await H.hook(t.page, 'cameraWrites'), w0, `${what} wrote to the camera`);
        assert.ok(same(await H.hook(t.page, 'cameraState'), cam0), `${what} moved the camera`);
        const st = await H.hook(t.page, 'state');
        if (step == null) assert.equal(st.tour, null);
        else {
          assert.equal(st.tour.step, step, what);
          assert.deepEqual(st.focus.parts, [...new Set(st.tour.focus)].sort());
          const card = await t.page.$('.r3-inspector .r3-tour');
          assert.ok(card, 'the step is shown in the inspector');
          assert.equal(await t.page.$('.r3-stage .r3-tour'), null, 'never as a card over the scene');
        }
      };
      await t.page.click('.r3-controls >> text=Tour'); await check('start', 0);
      await t.page.click('.r3-tour >> text=Next'); await check('next', 1);
      await t.page.click('.r3-tour >> text=Back'); await check('previous', 0);
      await t.page.click('.r3-pips button >> nth=3'); await check('jump', 3);
      await t.page.keyboard.press('ArrowLeft'); await check('arrow key', 2);
      assert.match((await H.hook(t.page, 'state')).hash, /tour=3/);
      await t.page.click('.r3-tour >> text=Leave tour'); await check('exit', null);
      await t.page.click('.r3-cta'); await check('start from the overview', 0);

      /* only "Frame this step" moves the camera, through the one counted function */
      await t.page.click('.r3-tour >> text=Frame this step');
      assert.equal(await H.hook(t.page, 'cameraWrites'), w0 + 1);
      await H.settled(t.page);
      assert.ok(!same(await H.hook(t.page, 'cameraState'), cam0), 'framing moved the camera');
      await t.page.keyboard.press('Escape'); await H.settled(t.page);
      assert.equal((await H.hook(t.page, 'state')).tour, null, 'Esc leaves the tour');
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });
}

test('any user input cancels a glide at once, without a snap', async () => {
  /* on a fake clock, so that the input lands at the same point of the glide however slow the frames are */
  const t = await H.open(browser, 'dense', 'tour=2', { clock: true });
  try {
    const before = await H.hook(t.page, 'cameraState');
    const [x, y] = await H.emptySpot(t.page);
    await H.freeze(t.page);
    const glide = await H.hook(t.page, 'tuning').then((u) => u.camera.glide);
    await t.page.$eval('.r3-tour', (el) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Frame this step').click());
    await t.page.clock.runFor(Math.round(glide * 0.3));
    const mid = await H.hook(t.page, 'cameraState');
    assert.equal(mid.gliding, true, 'a glide is under way');
    await t.page.mouse.move(x, y); await t.page.mouse.down();
    const cut = await H.hook(t.page, 'cameraState');
    assert.equal(cut.gliding, false, 'pressing the pointer ends it');
    await t.page.mouse.up();
    await t.page.clock.runFor(glide * 3);
    const rest = await H.hook(t.page, 'cameraState');
    /* the uninterrupted glide, for comparison */
    await t.page.keyboard.press('f');
    await t.page.clock.runFor(glide * 3);
    const full = await H.hook(t.page, 'cameraState');
    assert.equal(full.gliding, false, 'the glide ends in its own time');
    const span = Math.abs(full.zoom - before.zoom);
    assert.ok(span > 1e-3, 'framing changes the zoom');
    assert.ok(Math.abs(rest.zoom - cut.zoom) < span * 0.05, 'the camera stays where the input caught it');
    assert.ok(Math.abs(rest.zoom - full.zoom) > span * 0.1, 'it did not snap to the end of the glide');

    /* the wheel cancels too */
    await t.page.keyboard.press('r');
    await t.page.clock.runFor(Math.round(glide * 0.3));
    assert.equal((await H.hook(t.page, 'cameraState')).gliding, true);
    await t.page.mouse.move(x, y); await t.page.mouse.wheel(0, 40);
    assert.equal((await H.hook(t.page, 'cameraState')).gliding, false);
  } finally { await t.close(); }
});

test('keys: R resets, T toggles the second view, F frames the selection, I and P toggle', async () => {
  const t = await H.open(browser, 'saas', 'select=tracking');
  try {
    const w0 = await H.hook(t.page, 'cameraWrites');
    const tun = await H.hook(t.page, 'tuning');
    const c0 = await H.hook(t.page, 'cameraState');
    assert.equal(c0.projection, 'orthographic');
    assert.ok(Math.abs(c0.az - tun.camera.az) < 0.01 && Math.abs(c0.el - tun.camera.el) < 0.01, 'the default view');
    await t.page.keyboard.press('t'); await H.settled(t.page);
    let c = await H.hook(t.page, 'cameraState');
    assert.equal(await H.hook(t.page, 'cameraWrites'), w0 + 1);
    assert.ok(Math.abs(c.el - tun.camera.secondEl) < 0.01 && Math.abs(c.az - tun.camera.secondAz) < 0.01, 'the front elevation');
    assert.equal(c.view, 'second');
    await H.shot(t.page, 'second-view');
    assert.ok((await H.hook(t.page, 'seating')).every((s) => s.ok));
    await t.page.keyboard.press('f'); await H.settled(t.page);
    assert.equal(await H.hook(t.page, 'cameraWrites'), w0 + 2);
    c = await H.hook(t.page, 'cameraState');
    assert.ok(c.zoom > c0.zoom, 'framing one part zooms in');
    await t.page.keyboard.press('r'); await H.settled(t.page);
    assert.equal(await H.hook(t.page, 'cameraWrites'), w0 + 3);
    assert.ok(same(await H.hook(t.page, 'cameraState'), c0), 'reset returns to the default view');
    await t.page.keyboard.press('i'); await H.settled(t.page);
    assert.equal((await H.hook(t.page, 'state')).panel, false);
    assert.equal(await t.page.isVisible('.r3-inspector'), false);
    assert.match((await H.hook(t.page, 'state')).hash, /panel=0/);
    await t.page.keyboard.press('i'); await H.settled(t.page);
    assert.equal(await t.page.isVisible('.r3-inspector'), true);
    await t.page.keyboard.press('p');
    assert.equal((await H.hook(t.page, 'state')).flowPaused, true);
    await t.page.keyboard.press('Escape'); await H.settled(t.page);
    assert.equal((await H.hook(t.page, 'state')).selection, null);
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});

for (const [label, hash, opts] of [['motion=0', 'motion=0', {}], ['reduced motion', '', { reducedMotion: 'reduce' }], ['flow paused', '', {}]]) {
  test(`idle: no frames while nothing moves (${label})`, async () => {
    const t = await H.open(browser, 'dense', hash, opts);
    try {
      if (label === 'flow paused') {
        assert.equal((await H.hook(t.page, 'state')).flow, true);
        await t.page.keyboard.press('p');
      } else assert.equal((await H.hook(t.page, 'state')).flow, false, 'no flow beads without motion');
      await t.page.mouse.move(2, 890);
      assert.ok(await H.rested(t.page), 'the page comes to rest');
      const a = await H.hook(t.page, 'counters');
      await t.page.waitForTimeout(2000);
      const b = await H.hook(t.page, 'counters');
      assert.equal(b.framesWhileIdle - a.framesWhileIdle, 0, 'idle frames');
      assert.equal(b.frames - a.frames, 0, 'frames scheduled while idle');
      /* a selection eases (or snaps, with motion off), then the page is idle again */
      await H.setHash(t.page, hash + '&select=orders');
      assert.ok(await H.rested(t.page), 'the page comes to rest after the selection');
      const c = await H.hook(t.page, 'counters');
      await t.page.waitForTimeout(1500);
      assert.equal((await H.hook(t.page, 'counters')).frames, c.frames);
    } finally { await t.close(); }
  });
}

test('with motion on, flow beads animate and the page keeps drawing', async () => {
  const t = await H.open(browser, 'saas', '');
  try {
    const a = await H.hook(t.page, 'counters');
    await t.page.waitForTimeout(500);
    const b = await H.hook(t.page, 'counters');
    assert.ok(b.renders > a.renders);
  } finally { await t.close(); }
});
