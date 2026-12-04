// Screenshot helper: node previews/shoot.cjs <style> [hash] [out.png] [width] [height] [scale]
const { chromium } = require('playwright');
const path = require('node:path');
const [style, hash = '', out = `shots/${style}.png`, w = '1440', h = '900', scale = '1'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +scale });
  const errors = [];
  page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message + ' @ ' + String(e.stack).split('\n').slice(1, 4).map(s => s.trim().replace(/file:.*dist\//, '')).join(' < ')));
  await page.goto('file://' + path.join(__dirname, 'dist', `${style}.html`) + (hash ? '#' + hash : ''));
  await page.waitForFunction(() => window.__r3d && window.__r3d.state().nodes > 0, null, { timeout: 15000 }).catch(e => errors.push('not ready: ' + e.message));
  await page.waitForTimeout(1200);
  await page.screenshot(/\.jpe?g$/.test(out) ? { path: path.resolve(__dirname, out), type: 'jpeg', quality: 88 } : { path: path.resolve(__dirname, out) });
  if (errors.length) console.log(errors.slice(0, 12).join('\n'));
  console.log('saved', out, JSON.stringify(await page.evaluate(() => (window.__r3d ? window.__r3d.state() : null))));
  await browser.close();
})();
