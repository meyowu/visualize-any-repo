/* Diorama: a clay miniature on a terraced hillside. Each layer is a rounded step; the surface layer is
   the highest step at the back and the foundation is the lowest at the front, so nothing hides anything.
   Parts are chunky toys coloured by role, links are soft ropes that hop from toy to toy. Friendly, light-first. */
(function () {
  'use strict';
  var R3 = window.Repo3D, T = window.THREE;

  var CLAY = { interface: '#f07a5f', service: '#57a0e6', library: '#f2b63c', contract: '#a58be0', pipeline: '#36ab9f', storage: '#4f6fae', tooling: '#a3c24b', platform: '#74859a' };
  var GLYPH_LIGHT = { interface: '#d4563a', service: '#2f7fcc', library: '#b98208', contract: '#7c5fcf', pipeline: '#1c877c', storage: '#3f5c9c', tooling: '#6c8c1e', platform: '#586a7e' };
  var FONT = 'ui-rounded,"SF Pro Rounded","Hiragino Maru Gothic ProN","Arial Rounded MT Bold","Segoe UI",system-ui,sans-serif';

  function rbox(w, hh, d, r) { return new T.RoundedBoxGeometry(w, hh, d, 4, Math.min(r, w / 2 - .002, hh / 2 - .002, d / 2 - .002)); }
  /* a cylinder with soft rims, foot at y = 0 */
  function rcyl(r, hh, b, seg) {
    b = Math.min(b, r * .9, hh / 2 - .001);
    var pts = [new T.Vector2(0, 0)], n = 5, i, a;
    for (i = 0; i <= n; i++) { a = -Math.PI / 2 + Math.PI / 2 * i / n; pts.push(new T.Vector2(r - b + b * Math.cos(a), b + b * Math.sin(a))); }
    for (i = 0; i <= n; i++) { a = Math.PI / 2 * i / n; pts.push(new T.Vector2(r - b + b * Math.cos(a), hh - b + b * Math.sin(a))); }
    pts.push(new T.Vector2(0, hh));
    return new T.LatheGeometry(pts, seg || 36);
  }

  /* Toys. `P(tone, geometry, x, y, z, rx, ry, rz, parent)` adds a piece; every toy stands with its foot at y = 0.
     Returns where a flag can be planted and how tall and wide the toy is. */
  function toy(role, P, G) {
    switch (role) {
      case 'interface': {
        P('cream', rcyl(.3, .1, .04), 0, 0, 0);
        P('cream', rcyl(.075, .24, .02), 0, .08, -.02);
        var head = G(0, .64, 0, -.15);
        P('main', rbox(1.0, .68, .2, .09), 0, 0, 0, 0, 0, 0, head);
        P('glow', rbox(.8, .48, .05, .022), 0, 0, .085, 0, 0, 0, head);
        return { top: .99, radius: .52, flag: [.38, .96, -.04] };
      }
      case 'service': {
        P('main', rbox(.76, .92, .76, .13), 0, .46, 0);
        P('glow', rbox(.79, .15, .79, .05), 0, .62, 0);
        P('glow', rbox(.79, .07, .79, .03), 0, .4, 0);
        P('cream', rbox(.5, .1, .5, .045), 0, .95, 0);
        return { top: 1.0, radius: .42, flag: [.12, .99, .1] };
      }
      case 'library': {
        P('main', rbox(.94, .2, .68, .07), 0, .1, 0);
        P('cream', rbox(.84, .2, .62, .07), .02, .3, 0, 0, .2);
        P('main', rbox(.74, .2, .56, .07), -.02, .5, 0, 0, -.12);
        P('glow', rbox(.2, .035, .58, .012), -.1, .612, 0, 0, -.12);
        return { top: .62, radius: .52, flag: [.2, .6, .08] };
      }
      case 'contract': {
        P('cream', rcyl(.33, .18, .05), 0, 0, 0);
        P('cream', rcyl(.22, .1, .03), 0, .17, 0);
        var gem = P('main', new T.OctahedronGeometry(.33, 0), 0, .74, 0, 0, Math.PI / 4); gem.scale.set(1, 1.36, 1);
        return { top: 1.2, radius: .36, flag: [.25, .17, .12] };
      }
      case 'pipeline': {
        P('cream', rbox(.15, .3, .38, .05), -.32, .15, 0);
        P('cream', rbox(.15, .3, .38, .05), .32, .15, 0);
        P('main', new T.CapsuleGeometry(.2, .8, 8, 24), 0, .47, 0, 0, 0, Math.PI / 2);
        P('cream', new T.TorusGeometry(.215, .055, 10, 28), -.32, .47, 0, 0, Math.PI / 2);
        P('cream', new T.TorusGeometry(.215, .055, 10, 28), .32, .47, 0, 0, Math.PI / 2);
        return { top: .74, radius: .6, flag: [0, .66, 0] };
      }
      case 'storage': {
        P('main', rcyl(.4, .72, .07), 0, 0, 0);
        P('cream', rcyl(.425, .075, .03), 0, .15, 0);
        P('cream', rcyl(.425, .075, .03), 0, .47, 0);
        var dome = P('main', new T.SphereGeometry(.34, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), 0, .7, 0); dome.scale.set(1, .6, 1);
        return { top: .92, radius: .44, flag: [0, .9, 0] };
      }
      case 'tooling': {
        P('main', rbox(.94, .42, .54, .1), 0, .21, 0);
        P('cream', rbox(.96, .09, .56, .04), 0, .32, 0);
        P('dark', new T.TorusGeometry(.16, .04, 10, 24, Math.PI), 0, .41, 0);
        P('glow', rbox(.13, .15, .05, .02), 0, .29, .275);
        return { top: .62, radius: .52, flag: [.34, .42, 0] };
      }
      default: { /* platform */
        P('main', rbox(1.12, .2, .86, .08), 0, .1, 0);
        [[-.38, -.27], [.38, -.27], [-.38, .27], [.38, .27]].forEach(function (p) { P('cream', rcyl(.085, .36, .02, 20), p[0], .19, p[1]); });
        P('main', rbox(1.0, .12, .76, .05), 0, .6, 0);
        P('cream', rbox(.3, .14, .26, .045), -.22, .73, .08);
        return { top: .8, radius: .6, flag: [.3, .66, .1] };
      }
    }
  }

  var roleCss = function (map, dark) {
    return Object.keys(map).map(function (r) {
      return (dark ? ':root[data-theme="dark"] ' : '') + '.r3-label[data-role="' + r + '"] .r3-glyph,' + (dark ? ':root[data-theme="dark"] ' : '') + '.r3-chip .r3-glyph{color:' + map[r] + '}';
    }).join('');
  };

  R3.style({
    id: 'diorama', name: 'Diorama', signature: 'light', dim: .16, shadows: true,
    camera: { fov: 20, az: -30, el: 31, margin: 1.03, depth: .12, maxPolar: 84 },
    label: { gap: 6, full: 68 },
    palette: {
      light: { clay: CLAY, cream: '#fffaf0', darkTone: '#3a4460', glow: '#fff3cf', glowE: '#000000', glowI: 0, entry: '#f5a524', entryE: '#000000', entryI: 0,
        call: '#3d52cc', data: '#e0486e', stat: '#9eadbc', accent: '#3d52cc', ghost: '#d3dde2', base: '#c4d3d4', pad: '#eef3f4', bead: '#ffffff',
        tops: ['#f7fbf8', '#ebf5f0', '#dff0e8', '#d2e9e0', '#c5e3d8', '#b9dcd0'], blocks: ['#dcebe5', '#cfe5dc', '#c1ded3', '#b4d7ca', '#a6d0c1', '#99c9b8'],
        sky: '#ffffff', bounce: '#bfd6e0', hemi: 1.55, sunColor: '#fff1d9', sun: 2.25, groundShadow: .15, blob: .2, layerInk: '#2f6f63' },
      dark: { clay: CLAY, cream: '#efe9fb', darkTone: '#171a36', glow: '#ffdf9a', glowE: '#ffb648', glowI: 1.15, entry: '#ffc65c', entryE: '#ffab2e', entryI: 1.2,
        call: '#8fa0ff', data: '#ff86a5', stat: '#5d6594', accent: '#aab6ff', ghost: '#6a71a8', base: '#262b5e', pad: '#474e8c', bead: '#ffffff',
        tops: ['#626ab3', '#5a62ab', '#535ba3', '#4c549b', '#454d93', '#3e468b'], blocks: ['#4a5296', '#434b8e', '#3d4586', '#373f7e', '#313976', '#2b336e'],
        sky: '#a9b2ff', bounce: '#322d6b', hemi: 1.95, sunColor: '#ffd3a3', sun: 1.55, groundShadow: .4, blob: .42, layerInk: '#c3ccff' }
    },
    css: [
      ':root{--r3-bg:#e6eef2;--r3-stage:radial-gradient(120% 105% at 42% 30%,#f6fafb 0%,#e7eff3 52%,#d5e2ea 100%);',
      '--r3-ink:#26304a;--r3-ink-2:#62708a;--r3-line:rgba(38,48,74,.13);--r3-panel:#ffffff;',
      '--r3-accent:#3d52cc;--r3-accent-ink:#fff;--r3-call:#3d52cc;--r3-data:#e0486e;--r3-static:#9eadbc;--r3-entry:#f5a524;',
      '--r3-label-bg:#ffffff;--r3-label-line:transparent;--r3-radius:14px;--r3-caps:.07em;',
      '--r3-shadow:0 2px 0 rgba(38,48,74,.05),0 14px 34px rgba(38,48,74,.12);',
      '--r3-font-display:' + FONT + ';--r3-font-body:' + FONT + '}',
      ':root[data-theme="dark"]{color-scheme:dark;--r3-bg:#12142e;--r3-stage:radial-gradient(120% 105% at 42% 28%,#272c5e 0%,#161938 55%,#0b0c20 100%);',
      '--r3-ink:#eceefd;--r3-ink-2:#a3a9d2;--r3-line:rgba(236,238,253,.14);--r3-panel:#1a1d40;',
      '--r3-accent:#aab6ff;--r3-accent-ink:#11132f;--r3-call:#8fa0ff;--r3-data:#ff86a5;--r3-static:#5d6594;--r3-entry:#ffc65c;',
      '--r3-label-bg:#262a57;--r3-shadow:0 2px 0 rgba(0,0,0,.2),0 14px 34px rgba(0,0,0,.35)}',
      '.r3-app{background:var(--r3-stage)}.r3-stage{background:none}',
      '.r3-inspector{margin:12px 12px 12px 0;border:1px solid var(--r3-panel-line);border-radius:22px;box-shadow:var(--r3-shadow)}',
      '.r3-brand h1{font-weight:700;font-size:29px;letter-spacing:-.015em}.r3-inspector h2{font-weight:700;font-size:21px}',
      '.r3-stats b{font-weight:700}.r3-tour h3{font-weight:700}.r3-tour{border-radius:20px}',
      '.r3-seg,.r3-btn{box-shadow:0 1px 0 rgba(38,48,74,.05),0 4px 12px rgba(38,48,74,.06)}.r3-seg button,.r3-btn{font-weight:600}',
      '.r3-label{font-weight:600;padding:.33em .92em .33em .67em;box-shadow:0 1.5px 0 rgba(38,48,74,.08),0 6px 16px rgba(38,48,74,.14)}',
      '.r3-label.is-ext{border:1.5px dashed var(--r3-line);box-shadow:none;background:transparent}',
      '.r3-label.is-hot{box-shadow:0 0 0 2px var(--r3-accent),0 6px 16px rgba(38,48,74,.14)}',
      '.r3-label .r3-glyph{stroke-width:1.6}.r3-label.is-selected .r3-glyph,.r3-label.is-ext .r3-glyph{color:inherit!important}',
      '.r3-layer{background:var(--r3-label-bg);padding:6px 11px;border-radius:12px;box-shadow:0 1.5px 0 rgba(38,48,74,.06),0 6px 16px rgba(38,48,74,.1)}.r3-layer b{font-weight:700;--r3-layer-size:11px}.r3-cta{border-radius:16px;font-weight:600}.r3-chip{font-weight:700}',
      '@media (max-width:880px){.r3-inspector{margin:0 10px 10px;border-radius:18px}}',
      roleCss(GLYPH_LIGHT, false), roleCss(CLAY, true)
    ].join(''),

    layerInk: function (layer, ctx) { return ctx.pal.layerInk; },

    build: function (ctx) {
      var pal = ctx.pal, model = ctx.model, scene = ctx.scene, L = model.layers, nL = L.length;

      /* ---- where everything stands: one row of slots per terrace, ordered to keep links short */
      var SLOT = 2.3, STEP = .84, D0 = 2.5, BIG = 1.3, maxN = 1;
      L.forEach(function (l) { maxN = Math.max(maxN, Math.min(5, l.nodes.length)); });
      var W = Math.max(7.4, maxN * SLOT + 1.0);
      var rowsOf = function (n) { return Math.max(1, Math.ceil(n / 5)); };
      var slotX = function (i, n) { var per = Math.min(n, 5), col = i % 5, sp = Math.min(3.3, (W - 1.5) / per); return (col - (Math.min(per, n - Math.floor(i / 5) * 5) - 1) / 2) * sp; };
      var Dk = L.map(function (l) { return D0 + (rowsOf(l.nodes.length) - 1) * 1.5; }), total = 0, Z = [], Y = [];
      Dk.forEach(function (d) { total += d; });
      var acc = -total / 2; L.forEach(function (l, k) { Z[k] = acc + Dk[k] / 2; acc += Dk[k]; Y[k] = .62 + (nL - 1 - k) * STEP + .05; });
      var X = {}, order = L.map(function (l) { return l.nodes.slice(); });
      order.forEach(function (ns) { ns.forEach(function (n, i) { X[n.id] = slotX(i, ns.length); }); });
      for (var pass = 0; pass < 6; pass++) {
        (pass % 2 ? L.slice().reverse() : L).forEach(function (layer) {
          var k = layer.index, ns = order[k]; if (ns.length < 2) return;
          var want = ns.map(function (n, i) {
            var sum = 0, c = 0;
            model.adj[n.id].forEach(function (e) { var o = e.from === n.id ? e.b : e.a; if (o.isExternal) { sum += W * .9; c++; } else if (o.layerIndex !== k) { sum += X[o.id]; c++; } });
            return { n: n, w: c ? sum / c : X[n.id], i: i };
          }).sort(function (a, b) { return a.w - b.w || a.i - b.i; });
          order[k] = want.map(function (o) { return o.n; });
          order[k].forEach(function (n, slot) { X[n.id] = slotX(slot, ns.length); });
        });
      }
      var place = {};
      order.forEach(function (ns, k) {
        ns.forEach(function (n, i) { var row = Math.floor(i / 5), rows = rowsOf(ns.length); place[n.id] = { x: X[n.id], y: Y[k], z: Z[k] - .12 + (row - (rows - 1) / 2) * 1.5, layer: k }; });
      });
      /* outside systems wait on small pads off the right-hand end of the terrace they serve */
      L.forEach(function (layer, k) {
        layer.externals.slice().sort(function (a, b) { return (b.anchorTo ? X[b.anchorTo.id] : 0) - (a.anchorTo ? X[a.anchorTo.id] : 0); }).forEach(function (x, i) {
          place[x.id] = { x: W / 2 + 1.45 + i * 1.95, y: Y[k] - .02 - i * .16, z: Z[k] + (i % 2 ? .5 : -.15), layer: k, ext: true };
        });
      });

      /* ---- light: a soft sun from the front-left, sky fill from above */
      scene.add(new T.HemisphereLight(pal.sky, pal.bounce, pal.hemi));
      var sun = new T.DirectionalLight(pal.sunColor, pal.sun), cy = nL * STEP / 2;
      sun.position.set(-13, cy + 17, 11); sun.target.position.set(0, cy, 0); scene.add(sun); scene.add(sun.target);
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .03;
      var S = Math.max(W, total) / 2 + 5.5, sc = sun.shadow.camera; sc.left = -S; sc.right = S; sc.top = S; sc.bottom = -S; sc.near = 1; sc.far = 80; sc.updateProjectionMatrix();
      ctx.renderer.shadowMap.autoUpdate = false; ctx.renderer.shadowMap.needsUpdate = true;

      var clay = function (color, o) { return new T.MeshStandardMaterial(Object.assign({ color: color, roughness: 1, metalness: 0 }, o || {})); };
      var solid = function (geo, mat, x, y, z) { var m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };

      /* ---- the hill: an island, a block per layer, a lighter plate on each block */
      solid(rbox(W + 1.2, .34, total + 1.2, .15), clay(pal.base), 0, -.17, 0);
      var catcher = new T.Mesh(new T.PlaneGeometry(90, 90), new T.ShadowMaterial({ opacity: pal.groundShadow })); catcher.rotation.x = -Math.PI / 2; catcher.position.y = -.34; catcher.receiveShadow = true; scene.add(catcher);
      L.forEach(function (layer, k) {
        var yb = Y[k] - .05, d = Dk[k];
        solid(rbox(W, yb, d, .17), clay(pal.blocks[Math.min(k, pal.blocks.length - 1)]), 0, yb / 2, Z[k]);
        solid(rbox(W - .34, .07, d - .34, .034), clay(pal.tops[Math.min(k, pal.tops.length - 1)]), 0, yb + .015, Z[k]);
        ctx.layer(layer, new T.Vector3(-W / 2 - .3, Y[k] - .1, Z[k] + d * .2), 'right');
        ctx.frame(new T.Box3(new T.Vector3(-W / 2 - .2, 0, Z[k] - d / 2), new T.Vector3(W / 2 + .2, Y[k], Z[k] + d / 2)));
      });
      ctx.frame(new T.Box3(new T.Vector3(-W / 2 - 2.6, -.3, -total / 2 - .6), new T.Vector3(W / 2 + .6, 0, total / 2 + .6)));

      /* ---- toys */
      var blob = (function () {
        var c = document.createElement('canvas'); c.width = c.height = 128; var g2 = c.getContext('2d');
        var grd = g2.createRadialGradient(64, 64, 4, 64, 64, 62); grd.addColorStop(0, 'rgba(20,28,48,1)'); grd.addColorStop(.6, 'rgba(20,28,48,.35)'); grd.addColorStop(1, 'rgba(20,28,48,0)');
        g2.fillStyle = grd; g2.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c);
      })();
      var grey = new T.Color(pal.ghost), regs = [];
      function seat(n) {
        var p = place[n.id], ghost = n.isExternal, g = new T.Group(); g.position.set(p.x, p.y, p.z);
        var tones = { main: pal.clay[n.role] || pal.clay.platform, cream: pal.cream, dark: pal.darkTone, glow: pal.glow };
        var mat = function (tone) {
          var c = new T.Color(tones[tone]); if (ghost) c.lerp(grey, .62);
          /* always blend-capable: three bakes an opaque shader variant otherwise, and the engine's fade-by-opacity would never show */
          var o = { transparent: true, opacity: ghost ? .62 : 1 };
          if (tone === 'glow' && pal.glowI && !ghost) { o.emissive = new T.Color(pal.glowE); o.emissiveIntensity = pal.glowI; }
          return clay(c, o);
        };
        var sc = n.scale * BIG, body = new T.Group(); body.scale.setScalar(sc); g.add(body);
        var P = function (tone, geo, x, y, z, rx, ry, rz, parent) {
          var m = new T.Mesh(geo, mat(tone)); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0);
          m.castShadow = !ghost; m.receiveShadow = !ghost; m.userData.cast = !ghost; (parent || body).add(m); return m;
        };
        var G = function (x, y, z, rx) { var gg = new T.Group(); gg.position.set(x, y, z); gg.rotation.x = rx || 0; body.add(gg); return gg; };
        var info = toy(n.role, P, G), top = info.top * sc, rad = info.radius * sc;
        if (ghost) { /* the pad it waits on, a touch below the terrace it serves */
          var pad = new T.Mesh(rcyl(.86, .16, .06, 40), clay(pal.pad, { transparent: true, opacity: .92 })); pad.position.y = -.16; pad.receiveShadow = true; g.add(pad);
          var sh = new T.Mesh(new T.CircleGeometry(1.25, 40), new T.MeshBasicMaterial({ map: blob, transparent: true, opacity: pal.blob, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.set(p.x + .25, -.335, p.z - .2); sh.userData.keep = true; scene.add(sh);
        }
        if (n.hasEntry) { /* a little flag planted on the toy: start here */
          var f = info.flag, fm = clay(pal.entry, pal.entryI ? { transparent: true, emissive: new T.Color(pal.entryE), emissiveIntensity: pal.entryI } : { transparent: true });
          var pole = new T.Mesh(new T.CylinderGeometry(.017, .017, .4, 10), clay(pal.cream, { transparent: true })); pole.position.set(f[0], f[1] + .2, f[2]); pole.castShadow = true; pole.userData.cast = true; body.add(pole);
          var flag = new T.Mesh(rbox(.2, .13, .03, .012), fm); flag.position.set(f[0] + .11, f[1] + .33, f[2]); flag.castShadow = true; flag.userData.cast = true; body.add(flag);
          top = Math.max(top, (f[1] + .42) * sc);
        }
        p.top = top; p.r = rad;
        var reg = ctx.node(n, g, { top: top + .05, radius: rad, height: top });
        reg._g = g; regs.push(reg);
      }
      model.nodes.forEach(seat); model.externals.forEach(seat);
      /* faded toys stop casting shadows, so a selection does not leave ghosts on the terraces */
      ctx.tick(function () {
        var changed = false;
        regs.forEach(function (r) {
          var faded = r.e < .6; if (faded === r._faded) return; r._faded = faded; changed = true;
          r._g.traverse(function (o) { if (o.isMesh && o.userData.cast != null) o.castShadow = o.userData.cast && !faded; });
        });
        if (changed) ctx.renderer.shadowMap.needsUpdate = true;
        return changed;
      });

      /* ---- links: ropes that hop from toy to toy */
      var UP = new T.Vector3(0, 1, 0), beadGeo = new T.SphereGeometry(.07, 14, 10), dotGeo = new T.SphereGeometry(.036, 10, 8), pairSeen = {};
      model.edges.forEach(function (e) {
        var A = place[e.from], B = place[e.to];
        var key = [e.from, e.to].sort().join('|'), lane = pairSeen[key] || 0; pairSeen[key] = lane + 1;
        var dir = new T.Vector3(B.x - A.x, 0, B.z - A.z), dist = dir.length(); dir.multiplyScalar(1 / Math.max(dist, 1e-3));
        var side = new T.Vector3(-dir.z, 0, dir.x);
        var p0 = new T.Vector3(A.x, A.y + A.top * .72, A.z).addScaledVector(dir, A.r * .62), p3 = new T.Vector3(B.x, B.y + B.top * .78, B.z).addScaledVector(dir, -B.r * .7);
        p0.addScaledVector(side, lane * .22); p3.addScaledVector(side, lane * .22);
        var lift = .36 + .13 * dist;
        var c1 = p0.clone().addScaledVector(dir, dist * .26).addScaledVector(UP, lift), c2 = p3.clone().addScaledVector(dir, -dist * .26).addScaledVector(UP, lift);
        var curve = new T.CubicBezierCurve3(p0, c1, c2, p3);
        var isStatic = e.kind === 'static', color = e.kind === 'call' ? pal.call : e.kind === 'data' ? pal.data : pal.stat, objs = [];
        var rope = function (o) { return new T.MeshStandardMaterial(Object.assign({ color: color, roughness: .85, metalness: 0, transparent: true, opacity: 1 }, o || {})); };
        if (e.kind === 'data') { /* data: a string of beads */
          var len = curve.getLength(), count = Math.max(4, Math.floor((len - .2) / .17)), dots = new T.InstancedMesh(dotGeo, rope(), count), mtx = new T.Matrix4();
          for (var i = 0; i < count; i++) { var q = curve.getPointAt(i / count * (1 - .22 / len)); mtx.makeTranslation(q.x, q.y, q.z); dots.setMatrixAt(i, mtx); }
          objs.push(dots);
        } else objs.push(new T.Mesh(new T.TubeGeometry(curve, 48, isStatic ? .015 : .032, 8, false), rope(isStatic ? { opacity: .85 } : null)));
        var tan = curve.getTangentAt(1), head = new T.Mesh(new T.ConeGeometry(isStatic ? .055 : .085, isStatic ? .15 : .21, 18), rope());
        head.quaternion.setFromUnitVectors(UP, tan); head.position.copy(p3).addScaledVector(tan, -.09); objs.push(head);
        ctx.edge(e, objs, { curve: curve, bead: new T.Mesh(beadGeo, new T.MeshBasicMaterial({ color: pal.bead })), speed: 1.25 });
      });
    },

    marker: function (ctx) {
      var g = new T.Group(), a = ctx.pal.accent;
      var ring = new T.Mesh(new T.RingGeometry(1.34, 1.56, 56), new T.MeshBasicMaterial({ color: a, transparent: true, opacity: .95, depthWrite: false, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = .022; g.add(ring);
      var halo = new T.Mesh(new T.CircleGeometry(1.34, 48), new T.MeshBasicMaterial({ color: a, transparent: true, opacity: .16, depthWrite: false }));
      halo.rotation.x = -Math.PI / 2; halo.position.y = .02; g.add(halo);
      return g;
    }
  });
})();
