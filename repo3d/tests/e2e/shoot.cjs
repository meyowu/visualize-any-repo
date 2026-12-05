// Review screenshots: node tests/e2e/shoot.cjs <map> [hash] [out.png] [width] [height]
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { assemble } = require('./assemble.cjs');
const [name, hash = '', out, w = '1440', h = '900'] = process.argv.slice(2);
(async () => {
  const file = path.join(__dirname, 'out', name + '.repo3d.html');
  fs.writeFileSync(file, assemble(JSON.parse(fs.readFileSync(path.join(__dirname, 'maps', name + '.json'), 'utf8'))));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + e.stack));
  await page.goto('file://' + file + (hash ? '#' + hash : ''));
  await page.waitForFunction(() => window.__r3d && window.__r3d.state().ready, null, { timeout: 15000 }).catch((e) => errors.push('not ready ' + e.message));
  await page.waitForTimeout(1500);
  const dest = out || path.join(__dirname, 'out', (name + '_' + hash).replace(/[^a-z0-9_.-]+/gi, '_') + '.png');
  await page.screenshot({ path: dest });
  if (errors.length) console.log(errors.slice(0, 10).join('\n'));
  console.log(dest, JSON.stringify(await page.evaluate(() => window.__r3d && { s: window.__r3d.state(), c: window.__r3d.counters(), l: (({ items, ...r }) => r)(window.__r3d.labelMetrics()) }).catch((e) => String(e))));
  await browser.close();
})();
