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
  test(`tours light things up, and the camera follows each step through the one writer, ${theme}`, async () => {
    const t = await H.open(browser, 'saas', 'theme=' + theme);
    try {
      let w = await H.hook(t.page, 'cameraWrites');
      const cam0 = await H.hook(t.page, 'cameraState');
      const views = {};
      const check = async (what, step) => {
        await H.settled(t.page);
        const w1 = await H.hook(t.page, 'cameraWrites');
        assert.equal(w1 - w, 1, `${what}: one camera write`); w = w1;
        const cam = await H.hook(t.page, 'cameraState');
        const st = await H.hook(t.page, 'state');
        if (step == null) {
          assert.equal(st.tour, null);
          assert.ok(same(cam, cam0), `${what}: back to the view from before the tour`);
          return;
        }
        assert.equal(st.tour.step, step, what);
        assert.deepEqual(st.focus.parts, [...st.tour.parts].sort(), `${what}: the step's parts are lit`);
        assert.ok(!same(cam, cam0), `${what}: the camera frames the step`);
        if (views[step]) assert.ok(same(cam, views[step]), `${what}: a step is framed the same way each time`);
        views[step] = cam;
        const card = await t.page.$('.r3-inspector .r3-tour');
        assert.ok(card, 'the step is shown in the inspector');
        assert.equal(await t.page.$('.r3-stage .r3-tour'), null, 'never as a card over the scene');
      };
      await t.page.click('.r3-controls >> text=Tour'); await check('start', 0);
      await t.page.click('.r3-tour >> text=Next'); await check('next', 1);
      await t.page.click('.r3-tour >> text=Back'); await check('previous', 0);
      await t.page.click('.r3-pips button >> nth=3'); await check('jump', 3);
      await t.page.keyboard.press('ArrowLeft'); await check('arrow key', 2);
      assert.match((await H.hook(t.page, 'state')).hash, /tour=3/);
      await t.page.click('.r3-tour >> text=Leave tour'); await check('exit', null);
      await t.page.click('.r3-cta'); await check('start from the overview', 0);
      /* a view the user moved is brought back to the step by "Frame this step" */
      await H.setHash(t.page, 'theme=' + theme + '&tour=1&az=10&el=40'); await H.settled(t.page); w = await H.hook(t.page, 'cameraWrites');
      await t.page.click('.r3-tour >> text=Frame this step'); await H.settled(t.page);
      assert.equal(await H.hook(t.page, 'cameraWrites'), w + 1, 'framing writes once');
      await t.page.keyboard.press('Escape'); await H.settled(t.page);
      assert.equal((await H.hook(t.page, 'state')).tour, null, 'Esc leaves the tour');
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });

  test(`a tour waits while the user looks at something, then goes back to the same step and view, ${theme}`, async () => {
    const t = await H.open(browser, 'stress', 'theme=' + theme);
    try {
      await t.page.click('.r3-cta'); await H.settled(t.page);
      await t.page.click('.r3-tour >> text=Next'); await t.page.click('.r3-tour >> text=Next'); await H.settled(t.page);
      const at = await H.hook(t.page, 'state'), camAt = await H.hook(t.page, 'cameraState');
      assert.equal(at.tour.step, 2);
      const backAt = async (what) => {
        await H.settled(t.page);
        const st = await H.hook(t.page, 'state');
        assert.ok(st.tour && st.tour.step === 2 && st.paused === null && st.selection === null, `${what}: the tour is back at its step`);
        assert.deepEqual(st.open, at.open, `${what}: in the tour's scope`);
        assert.ok(same(await H.hook(t.page, 'cameraState'), camAt), `${what}: with the step framed as before`);
        assert.equal(await t.page.$('.r3-tour.is-paused'), null);
      };
      const paused = async (what, sel) => {
        await H.settled(t.page);
        const st = await H.hook(t.page, 'state');
        assert.equal(st.tour, null, `${what}: the tour steps aside`);
        assert.deepEqual(st.paused, { index: 0, step: 2 }, `${what}: and waits at its step`);
        if (sel) assert.deepEqual(st.selection, sel, `${what}: the selection`);
        assert.ok(await t.page.isVisible('.r3-tour.is-paused .r3-resume'), `${what}: a way back is offered`);
        assert.equal(new URLSearchParams(st.hash.slice(1)).get('tour'), null, `${what}: the URL shows what is looked at`);
        return st;
      };
      /* a part: click it, then open another part */
      await t.page.click('.r3-label[data-id="model"]'); await paused('a click', { type: 'part', id: 'model' });
      await t.page.dblclick('.r3-label[data-id="model"]');
      const opened = await paused('opening a part');
      assert.ok(opened.open.includes('model'), 'the part is opened');
      await t.page.click('.r3-resume'); await backAt('Back to the tour');
      /* a link of the step: its evidence, then Esc */
      const route = await t.page.$$eval('.r3-tour .r3-route button', (bs) => bs.map((b) => b.dataset.link));
      assert.ok(route.length > 0, 'the step lists where it goes');
      await t.page.click('.r3-tour .r3-route button >> nth=0'); await paused('a link of the step', { type: 'link', id: route[0] });
      assert.match(await t.page.textContent('.r3-inspector'), /Evidence|Links behind this one/);
      await t.page.keyboard.press('Escape'); await backAt('Esc');
      /* the toolbar's Tour button picks the tour up where it waits */
      await t.page.click('.r3-label[data-id="model"]'); await paused('another click');
      await t.page.click('.r3-controls >> text=Tour'); await backAt('the Tour button');
      /* leaving a waiting tour leaves the user where they are */
      await t.page.click('.r3-label[data-id="model"]'); await paused('a third click');
      await t.page.click('.r3-tour.is-paused .r3-leave'); await H.settled(t.page);
      const left = await H.hook(t.page, 'state');
      assert.equal(left.tour, null); assert.equal(left.paused, null);
      assert.deepEqual(left.selection, { type: 'part', id: 'model' }, 'the selection stays');
      assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
  });
}

test('with reduced motion a tour step is framed in one step, without a glide or a morph', async () => {
  const t = await H.open(browser, 'stress', 'motion=0');
  try {
    const w = await H.hook(t.page, 'cameraWrites'), m = (await H.hook(t.page, 'counters')).morphs;
    await t.page.click('.r3-cta');
    const cam = await H.hook(t.page, 'cameraState');
    assert.equal(cam.gliding, false, 'no glide');
    assert.equal(await H.hook(t.page, 'cameraWrites'), w + 1);
    await t.page.click('.r3-tour >> text=Next');
    assert.equal((await H.hook(t.page, 'cameraState')).gliding, false);
    assert.equal((await H.hook(t.page, 'counters')).morphs, m, 'no morph');
    assert.equal(await t.page.$('.r3-label.is-pulse'), null, 'no pulse');
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});

test('any user input cancels a glide at once, without a snap', async () => {
  /* on a fake clock, so that the input lands at the same point of the glide however slow the frames are */
  const t = await H.open(browser, 'dense', '', { clock: true });
  try {
    const before = await H.hook(t.page, 'cameraState');
    const [x, y] = await H.emptySpot(t.page);
    await H.freeze(t.page);
    const glide = await H.hook(t.page, 'tuning').then((u) => u.camera.glide);
    /* starting a tour glides to its first step */
    await t.page.$eval('.r3-controls', (el) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Tour').click());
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
