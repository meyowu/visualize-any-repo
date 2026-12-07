// Shared harness for the browser suite: builds pages with the dev assembler, opens them in headless
// Chromium with WebGL on SwiftShader, and records every network request and console error.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { assemble, styles, DEFAULT_STYLE } = require('./assemble.cjs');

const OUT = path.join(__dirname, 'out');
const PAGES = path.join(OUT, 'pages');
const SHOTS = path.join(OUT, 'shots');
/* the dev maps, then real-world fixtures: maps of four public repositories, validated, under examples/ */
const EXAMPLES = ['typst', 'poetry', 'excalidraw', 'sglang'];
const MAPS = ['saas', 'compiler', 'ml', 'firmware', 'dense', 'stress', 'minimal', 'shelves'].concat(EXAMPLES);
const THEMES = ['light', 'dark'];
/* the 3D view, and the flat view that takes over without WebGL; the second element joins the URL state */
const RENDERERS = [['webgl', ''], ['svg', 'webgl=0']];
/* the style every page of this run is drawn in: R3_STYLE=<id> runs the whole suite in another style.
   A test that checks something only one style has (Neumorph's trays and buses, its tokens) says so with
   onlyIn(), and is skipped in the others. */
const STYLE = process.env.R3_STYLE || DEFAULT_STYLE;
if (!styles().includes(STYLE)) throw new Error(`R3_STYLE: there is no style '${STYLE}'; offered: ${styles().join(', ')}`);
const STYLES = styles();
function onlyIn(...ids) { return ids.includes(STYLE) ? {} : { skip: `${ids.join(', ')} only; this run draws ${STYLE}` }; }

function loadMap(name) {
  const file = EXAMPLES.includes(name) ? path.join(__dirname, '..', '..', 'examples', name, 'repo_map.json') : path.join(__dirname, 'maps', name + '.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/* write a page for a map (optionally changed first) and return its file path */
function pageFor(name, opts = {}) {
  fs.mkdirSync(PAGES, { recursive: true });
  const map = opts.map || loadMap(name);
  const style = opts.style || STYLE;
  const file = path.join(PAGES, (opts.tag || name) + (style === DEFAULT_STYLE ? '' : '.' + style) + '.html');
  fs.writeFileSync(file, assemble(map, { noThree: !!opts.noThree, style }));
  return file;
}

async function launch() {
  return chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
}

/* open a page; `hash` is the URL state; resolves once the studio is ready and its labels have settled */
async function open(browser, name, hash = '', opts = {}) {
  const file = opts.file || pageFor(name, opts);
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1440, height: 900 },
    colorScheme: opts.colorScheme || 'light',
    reducedMotion: opts.reducedMotion || 'no-preference',
    locale: opts.locale || 'en-US'
  });
  const page = await context.newPage();
  const url = 'file://' + file;
  const requests = [];
  const errors = [];
  page.on('request', (r) => { if (r.url().split(/[?#]/)[0] !== url) requests.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  if (opts.clock) {
    /* a page on a fake clock, which runs as usual until freeze() stops it */
    await page.clock.install();
    /* the fake clock's animation frames carry a time on another base than performance.now(): pass the page's own */
    await page.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf(() => cb(performance.now())); });
  }
  await page.goto(url + (opts.query ? '?' + opts.query : '') + (hash ? '#' + hash : ''));
  await page.waitForFunction(() => window.__r3d && window.__r3d.state().ready, null, { timeout: 20000 });
  await settled(page);
  return { page, context, requests, errors, close: () => context.close() };
}

/* stop a page opened with { clock: true }: from here its time moves only by page.clock.runFor(ms), so an
   animation reaches the same point however slowly the frames are drawn */
async function freeze(page) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
  await page.clock.runFor(500);
}

/* wait until the page stops drawing: no frame for `still` ms. Under software rendering every animation is
   stretched (a frame advances it by at most 50 ms), so a fixed wait is not enough. False if it never rests. */
async function rested(page, still = 400, max = 12000) {
  let a = await hook(page, 'counters');
  for (let waited = 0; waited < max; waited += still) {
    await page.waitForTimeout(still);
    const b = await hook(page, 'counters');
    if (b.frames === a.frames) return true;
    a = b;
  }
  return false;
}

/* wait until the camera rests and the labels have been solved */
async function settled(page, extra = 60) {
  await page.waitForFunction(() => {
    const r = window.__r3d;
    return r && !r.labelMetrics().settlePending && !r.cameraState().gliding && !r.state().morphing;
  }, null, { timeout: 15000, polling: 50 });
  await page.waitForTimeout(extra);
}

const hook = (page, name, ...args) => page.evaluate(([n, a]) => window.__r3d[n](...a), [name, args]);

async function setHash(page, hash) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForTimeout(80);
  await settled(page);
}

async function shot(page, name) {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}

/* a point of the scene with nothing on it (no part, label or run under it): used to start drags and clicks on empty space */
async function emptySpot(page) {
  return page.evaluate(() => {
    const st = document.querySelector('.r3-stage').getBoundingClientRect();
    const surface = document.querySelector('canvas:not([hidden])') || document.querySelector('.r3-flat');
    const sr = surface.getBoundingClientRect();
    for (let y = st.bottom - 90; y > st.top + 120; y -= 17) {
      for (let x = st.right - 60; x > st.left + 40; x -= 23) {
        const el = document.elementFromPoint(x, y);
        if (el === surface && !window.__r3d.pickAt(x - sr.left, y - sr.top)) return [x, y];
      }
    }
    return [st.left + st.width * 0.85, st.top + st.height * 0.6];
  });
}
/* where a point of the scene is on the page */
async function screenOf(page, p) {
  return page.evaluate((q) => { const r = (document.querySelector('canvas:not([hidden])') || document.querySelector('.r3-flat')).getBoundingClientRect(); const o = window.__r3d.project(q); return [r.left + o[0], r.top + o[1]]; }, p);
}

function boxesOverlap(a, b) { return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; }

module.exports = { MAPS, EXAMPLES, THEMES, RENDERERS, STYLE, STYLES, onlyIn, loadMap, pageFor, launch, open, settled, freeze, rested, hook, setHash, shot, emptySpot, screenOf, boxesOverlap, OUT };
