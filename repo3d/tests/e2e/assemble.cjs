// Dev assembler: follows the Template contract of docs/schema.md, as `repo3d build` does, without Python.
// node tests/e2e/assemble.cjs <map.json> [out.html] [--no-three] [--style=<id>]
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const TPL = path.join(ROOT, 'src', 'repo3d', 'templates');
const THREE_JS = path.join(ROOT, 'src', 'repo3d', 'vendor', 'three', 'three.r170.iife.min.js');

function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = sortKeys(v[k]);
    return o;
  }
  return v;
}

function mapJson(map) {
  return JSON.stringify(sortKeys(map))
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const script = (s) => s.replace(/<\/script/gi, '<\\/script');
const read = (f) => fs.readFileSync(f, 'utf8');

const DEFAULT_STYLE = 'neumorph';
/* the styles offered: every templates/styles/<id>.js, default first */
function styles() {
  const ids = fs.readdirSync(path.join(TPL, 'styles')).filter((f) => /^[a-z][a-z0-9-]*\.js$/.test(f)).map((f) => f.slice(0, -3)).sort();
  return ids.sort((a, b) => (b === DEFAULT_STYLE) - (a === DEFAULT_STYLE));
}

function assemble(map, opts = {}) {
  const repo = map.repo || {};
  const style = opts.style || DEFAULT_STYLE;
  if (!styles().includes(style)) throw new Error(`there is no style '${style}'; offered: ${styles().join(', ')}`);
  const parts = {
    __LANG__: escHtml(repo.lang || 'en'),
    __TITLE__: escHtml((repo.name || 'repository') + ' · repo3d'),
    '/*__CSS__*/': read(path.join(TPL, 'studio.css')),
    __REPO_MAP__: mapJson(map),
    '/*__THREE__*/': opts.noThree ? '' : script(read(THREE_JS)),
    '/*__ENGINE__*/': script(read(path.join(TPL, 'engine.js'))),
    '/*__STYLE__*/': script(read(path.join(TPL, 'styles', style + '.js')))
  };
  // one pass over the shell, so text inside an inlined file is never taken for a marker
  const re = /__LANG__|__TITLE__|\/\*__CSS__\*\/|__REPO_MAP__|\/\*__THREE__\*\/|\/\*__ENGINE__\*\/|\/\*__STYLE__\*\//g;
  return read(path.join(TPL, 'shell.html')).replace(re, (m) => parts[m]);
}

module.exports = { assemble, mapJson, styles, DEFAULT_STYLE };

if (require.main === module) {
  const args = process.argv.slice(2);
  const noThree = args.includes('--no-three');
  const style = (args.find((a) => a.startsWith('--style=')) || '').slice(8) || undefined;
  const [mapFile, outFile] = args.filter((a) => !a.startsWith('--'));
  const html = assemble(JSON.parse(read(mapFile)), { noThree, style });
  const dest = outFile || path.join(__dirname, 'out', path.basename(mapFile, '.json') + '.repo3d.html');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, html);
  process.stdout.write(dest + '\n');
}
