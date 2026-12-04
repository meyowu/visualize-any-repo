/* Neumorph: one soft console moulded from a single material. The console is raised from the table, each
   layer is a tray pressed into it (surface at the back, foundation at the front), and every part is a
   control standing on its own raised key: dials, pills, stacks. Nothing is told apart by colour; shape is
   read from a highlight on the side facing the light and a soft shadow on the other. One accent marks what
   is active, one signal colour marks where to start. Links are wires strung just above the console.
   Parts that are out of focus do not fade: they stay solid and lose their accent, like a disabled control. */
(function () {
  'use strict';
  var R3 = window.Repo3D, T = window.THREE, U = R3.util;
  var DIM = .22;
  var FONT = 'ui-rounded,"SF Pro Rounded","Hiragino Maru Gothic ProN","Arial Rounded MT Bold","Segoe UI",system-ui,sans-serif';

  function rbox(w, hh, d, r) { return new T.RoundedBoxGeometry(w, hh, d, 5, Math.min(r, w / 2 - .002, hh / 2 - .002, d / 2 - .002)); }
  /* a cylinder with soft rims, foot at y = 0 */
  function rcyl(r, hh, b, seg) {
    b = Math.min(b, r * .9, hh / 2 - .001);
    var pts = [new T.Vector2(0, 0)], n = 6, i, a;
    for (i = 0; i <= n; i++) { a = -Math.PI / 2 + Math.PI / 2 * i / n; pts.push(new T.Vector2(r - b + b * Math.cos(a), b + b * Math.sin(a))); }
    for (i = 0; i <= n; i++) { a = Math.PI / 2 * i / n; pts.push(new T.Vector2(r - b + b * Math.cos(a), hh - b + b * Math.sin(a))); }
    pts.push(new T.Vector2(0, hh));
    return new T.LatheGeometry(pts, seg || 44);
  }
  /* a rounded rectangle traced on a Shape or Path */
  function rrect(p, x0, y0, x1, y1, r) {
    r = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
    p.moveTo(x0 + r, y0); p.lineTo(x1 - r, y0); p.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
    p.lineTo(x1, y1 - r); p.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
    p.lineTo(x0 + r, y1); p.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
    p.lineTo(x0, y0 + r); p.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
    return p;
  }
  /* round the corners of an orthogonal polyline given as [[x, z], ...] */
  function fillet(P, r) {
    var out = [P[0]];
    for (var i = 1; i < P.length - 1; i++) {
      var a = P[i - 1], b = P[i], c = P[i + 1];
      var d1 = [b[0] - a[0], b[1] - a[1]], l1 = Math.hypot(d1[0], d1[1]), d2 = [c[0] - b[0], c[1] - b[1]], l2 = Math.hypot(d2[0], d2[1]);
      var rr = Math.min(r, l1 / 2, l2 / 2);
      if (rr < .02) { out.push(b); continue; }
      var p1 = [b[0] - d1[0] / l1 * rr, b[1] - d1[1] / l1 * rr], p2 = [b[0] + d2[0] / l2 * rr, b[1] + d2[1] / l2 * rr];
      for (var s = 0; s <= 6; s++) { var t = s / 6, u = 1 - t; out.push([u * u * p1[0] + 2 * u * t * b[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * b[1] + t * t * p2[1]]); }
    }
    out.push(P[P.length - 1]); return out;
  }

  /* The eight controls. `P(tone, geometry, x, y, z, rx, ry, rz, parent)` adds a piece; `G(x, y, z, rx)` adds a
     tilted sub-group. Every control stands with its foot at y = 0; 'accent' pieces carry the one colour. */
  function form(role, P, G) {
    switch (role) {
      case 'interface': { /* a screen on a stalk */
        P('body', rcyl(.3, .08, .03), 0, 0, 0);
        P('body', rcyl(.07, .26, .02), 0, .06, -.02);
        var head = G(0, .64, 0, -.16);
        P('body', rbox(1.0, .66, .16, .07), 0, 0, 0, 0, 0, 0, head);
        P('accent', rbox(.78, .44, .04, .018), 0, 0, .07, 0, 0, 0, head);
        break;
      }
      case 'service': { /* a dial */
        P('body', rcyl(.44, .46, .12), 0, 0, 0);
        P('accent', new T.TorusGeometry(.25, .03, 10, 48), 0, .465, 0, Math.PI / 2);
        P('body', rcyl(.11, .1, .04), 0, .44, 0);
        break;
      }
      case 'library': { /* a stack of slabs */
        P('body', rbox(.94, .18, .68, .07), 0, .09, 0);
        P('body', rbox(.84, .18, .62, .07), .02, .26, 0, 0, .2);
        P('body', rbox(.74, .18, .56, .07), -.02, .43, 0, 0, -.12);
        P('accent', rbox(.16, .03, .5, .012), -.12, .525, 0, 0, -.12);
        break;
      }
      case 'contract': { /* a seal: a diamond plate on a puck */
        P('body', rcyl(.3, .1, .04), 0, 0, 0);
        var gem = G(0, .56, 0, 0); gem.rotation.z = Math.PI / 4;
        P('body', rbox(.52, .52, .2, .08), 0, 0, 0, 0, 0, 0, gem);
        P('accent', rbox(.26, .26, .04, .018), 0, 0, .09, 0, 0, 0, gem);
        break;
      }
      case 'pipeline': { /* a pill in two cradles */
        P('body', rbox(.14, .28, .38, .05), -.3, .14, 0);
        P('body', rbox(.14, .28, .38, .05), .3, .14, 0);
        P('body', new T.CapsuleGeometry(.2, .78, 8, 28), 0, .46, 0, 0, 0, Math.PI / 2);
        P('accent', new T.TorusGeometry(.205, .04, 10, 36), 0, .46, 0, 0, Math.PI / 2);
        break;
      }
      case 'storage': { /* three stacked discs */
        [0, 1, 2].forEach(function (i) { P('body', rcyl(.41, .21, .075), 0, i * .2, 0); });
        P('accent', rcyl(.25, .03, .012), 0, .6, 0);
        break;
      }
      case 'tooling': { /* a chunky key with a prompt on its face */
        P('body', rbox(.92, .4, .58, .12), 0, .2, 0);
        P('accent', rbox(.22, .035, .05, .014), -.21, .405, -.06, 0, -.588);
        P('accent', rbox(.22, .035, .05, .014), -.21, .405, .06, 0, .588);
        P('accent', rbox(.2, .035, .05, .014), .14, .405, .11);
        break;
      }
      default: { /* platform: a two-step plinth with slots */
        P('body', rbox(1.04, .16, .78, .07), 0, .08, 0);
        P('body', rbox(.86, .16, .62, .07), 0, .22, 0);
        P('accent', rbox(.26, .03, .08, .014), -.2, .305, .12);
        P('accent', rbox(.26, .03, .08, .014), .2, .305, .12);
      }
    }
  }

  R3.style({
    id: 'neumorph', name: 'Neumorph', signature: 'light', dim: DIM, shadows: true, label: { gap: 7 },
    camera: { ortho: true, az: -38, el: 42, margin: .9, minPolar: 12, maxPolar: 80 },
    /* amb + key * sin(48deg) + rim * sin(15deg) = 1, so a flat top renders as exactly the base colour and the
       page, the table and the console are one surface. Faces turned to the light go brighter, shadows darker. */
    palette: {
      light: { base: '#e4e8ee', accent: '#3b63d9', mute: '#a7b0c2', stat: '#8a96ad', signal: '#f0824f', signalE: .35, bead: '#ffffff',
        amb: .68, key: .26, rim: .50, haloLt: '#ffffff', haloLtA: .95, haloDk: '#a3acbc', haloDkA: .62 },
      dark: { base: '#2b2e35', accent: '#7da2ff', mute: '#59606f', stat: '#666f80', signal: '#ff9a6b', signalE: .6, bead: '#ffffff',
        amb: .56, key: .32, rim: .8, haloLt: '#3f444e', haloLtA: .85, haloDk: '#131519', haloDkA: .7 }
    },
    css: [
      ':root{--r3-bg:#e4e8ee;--r3-stage:#e4e8ee;--r3-ink:#39445d;--r3-ink-2:#5a667e;--r3-line:rgba(57,68,93,.12);--r3-panel:#e4e8ee;--r3-panel-line:transparent;',
      '--r3-accent:#3257c7;--r3-accent-ink:#fff;--r3-call:#3b63d9;--r3-data:#3b63d9;--r3-static:#8a96ad;--r3-entry:#f0824f;',
      '--r3-label-bg:#e4e8ee;--r3-label-line:transparent;--r3-radius:14px;--r3-label-radius:999px;--r3-caps:.08em;',
      '--nm-dk:#c3c8d1;--nm-lt:#ffffff;--nm-out:6px 6px 14px var(--nm-dk),-6px -6px 14px var(--nm-lt);--nm-out-s:3px 3px 7px var(--nm-dk),-3px -3px 7px var(--nm-lt);',
      '--nm-in:inset 3px 3px 6px var(--nm-dk),inset -3px -3px 6px var(--nm-lt);--nm-in-s:inset 2px 2px 4px var(--nm-dk),inset -2px -2px 4px var(--nm-lt);',
      '--r3-shadow:var(--nm-out);--r3-font-display:' + FONT + ';--r3-font-body:' + FONT + '}',
      ':root[data-theme="dark"]{color-scheme:dark;--r3-bg:#2b2e35;--r3-stage:#2b2e35;--r3-ink:#e1e6ef;--r3-ink-2:#a0a9bb;--r3-line:rgba(225,230,239,.1);--r3-panel:#2b2e35;',
      '--r3-accent:#8fb0ff;--r3-accent-ink:#11141b;--r3-call:#7da2ff;--r3-data:#7da2ff;--r3-static:#666f80;--r3-entry:#ff9a6b;--r3-label-bg:#2b2e35;--nm-dk:#1c1e23;--nm-lt:#3a3e47}',
      '.r3-app{background:var(--r3-bg)}',
      '.r3-inspector{position:relative;z-index:1;margin:14px 14px 14px 4px;border:0;border-radius:26px;box-shadow:var(--nm-out);padding:22px 20px 26px;gap:20px}',
      '.r3-brand h1{font-weight:800;font-size:25px;letter-spacing:-.02em}',
      '.r3-seg{border:0;border-radius:16px;background:var(--r3-bg);box-shadow:var(--nm-in);padding:4px;gap:2px;overflow:visible}',
      '.r3-seg button{border:0;border-radius:12px;padding:6px 11px;font-weight:600}',
      '.r3-seg button[aria-pressed="true"]{background:var(--r3-bg);color:var(--r3-accent);box-shadow:var(--nm-out-s)}',
      '.r3-btn{border:0;border-radius:14px;background:var(--r3-bg);box-shadow:var(--nm-out-s);padding:8px 14px;font-weight:600;transition:box-shadow .12s}',
      '.r3-btn:active,.r3-btn[aria-pressed="true"]{background:var(--r3-bg);color:var(--r3-accent);box-shadow:var(--nm-in)}',
      '.r3-btn:disabled{opacity:.45;box-shadow:none}',
      '.r3-label{border:0;font-weight:600;padding:4px 11px 4px 8px;box-shadow:var(--nm-out-s)}',
      '.r3-label.is-ext{background:transparent;box-shadow:none;border:1.5px dashed var(--r3-static)}',
      '.r3-label.is-hot{color:var(--r3-accent)}',
      '.r3-label.is-selected{background:var(--r3-bg);color:var(--r3-accent);box-shadow:var(--nm-in)}',
      '.r3-layer b{font-weight:700;color:var(--r3-ink-2)}',
      '.r3-inspector h2{font-weight:800;letter-spacing:-.01em}',
      '.r3-back{padding:6px 12px;border-radius:999px;box-shadow:var(--nm-out-s);font-weight:600}.r3-back:active{box-shadow:var(--nm-in-s)}',
      '.r3-stats{border:0;border-radius:18px;box-shadow:var(--nm-in);padding:4px 6px}.r3-stats div{border:0}.r3-stats b{font-weight:800}',
      '.r3-langbar{height:12px;border-radius:999px;box-shadow:var(--nm-in-s);padding:3px;gap:3px;overflow:visible}.r3-langbar i{border-radius:999px;background:var(--r3-call)}',
      '.r3-chip,.r3-chips span{border:0;box-shadow:var(--nm-in-s);padding:4px 10px}',
      '.r3-cta{background:var(--r3-bg);color:var(--r3-accent);border-radius:16px;box-shadow:var(--nm-out);font-weight:700;padding:12px 14px}.r3-cta:active{box-shadow:var(--nm-in)}',
      '.r3-tour{border:0;border-radius:20px;box-shadow:var(--nm-out);background:var(--r3-bg)}.r3-tour h3{font-weight:800}',
      '.r3-tour nav i u{height:6px;border-radius:999px;background:transparent;box-shadow:inset 1px 1px 2px var(--nm-dk),inset -1px -1px 2px var(--nm-lt)}',
      '.r3-tour nav i u.on{background:var(--r3-call);box-shadow:none}',
      '@media (max-width:880px){.r3-inspector{margin:4px 12px 12px;border-top:0}.r3-layer i{display:none}}'
    ].join(''),

    build: function (ctx) {
      var pal = ctx.pal, model = ctx.model, scene = ctx.scene, L = model.layers, nL = L.length;
      var PITCH = 2.2, BD = 2.75, RIM = .86, CAPW = 2.5, H = .3, FLOOR = .17, PEDH = .23, LY = H + .05, PAD = .14, SIZE = 1.1;
      var z0 = -nL * BD / 2, bandZ = function (k) { return z0 + (k + .5) * BD; }, gutZ = function (g) { return z0 + g * BD; };
      var soft = function (color, o) { return new T.MeshLambertMaterial(Object.assign({ color: color || pal.base }, o || {})); };

      /* ---- rows: order each tray so parts stand under what they talk to */
      var P = {}, maxN = 1;
      L.forEach(function (layer, k) {
        maxN = Math.max(maxN, layer.nodes.length);
        layer.nodes.forEach(function (nd, i) { P[nd.id] = { k: k, x: (i - (layer.nodes.length - 1) / 2) * PITCH }; });
      });
      var rowHalf = (maxN - 1) * PITCH / 2, WX = rowHalf + 1.25;
      for (var sweep = 0; sweep < 6; sweep++) {
        (sweep % 2 ? L.slice().reverse() : L).forEach(function (layer) {
          var ns = layer.nodes, n = ns.length;
          var want = ns.map(function (nd) {
            var sum = 0, c = 0;
            model.adj[nd.id].forEach(function (e) {
              var o = e.from === nd.id ? e.b : e.a;
              if (o.isExternal) { sum += WX + 1.4; c++; } else if (P[o.id].k !== layer.index) { sum += P[o.id].x; c++; }
            });
            return c ? sum / c : P[nd.id].x;
          });
          var order = ns.map(function (_, i) { return i; }).sort(function (a, b) { return want[a] - want[b] || a - b; });
          var mean = want.reduce(function (s, w) { return s + w; }, 0) / Math.max(1, n), slack = rowHalf - (n - 1) * PITCH / 2;
          var shift = U.clamp(mean, -slack, slack);
          order.forEach(function (idx, slot) { P[ns[idx].id].x = (slot - (n - 1) / 2) * PITCH + shift; });
        });
      }
      var SX0 = -WX - CAPW, SX1 = WX + RIM * .75, SZ0 = z0 - RIM / 2, SZ1 = z0 + nL * BD + RIM / 2;
      var extCount = {}, extMax = 0;
      model.externals.forEach(function (x) {
        var k = x.layerIndex, i = extCount[k] || 0; extCount[k] = i + 1; extMax = Math.max(extMax, i + 1);
        P[x.id] = { k: k, x: SX1 + 1.35 + i * 1.8, ext: true };
      });
      var cx = (SX0 + SX1) / 2, cz = (SZ0 + SZ1) / 2;

      /* ---- light: from the top-left of the default view, as the style always assumes */
      var az = U.rad(-38), hx = -Math.cos(az) - Math.sin(az), hz = Math.sin(az) - Math.cos(az), hl = Math.hypot(hx, hz); hx /= hl; hz /= hl;
      var aim = function (light, elev) {
        var e = U.rad(elev); light.position.set(cx + hx * Math.cos(e) * 40, Math.sin(e) * 40, cz + hz * Math.cos(e) * 40);
        light.target.position.set(cx, 0, cz); scene.add(light); scene.add(light.target); return light;
      };
      scene.add(new T.AmbientLight(0xffffff, pal.amb * Math.PI));
      aim(new T.DirectionalLight(0xffffff, pal.rim * Math.PI), 15);
      var key = aim(new T.DirectionalLight(0xffffff, pal.key * Math.PI), 48);
      var S = Math.max(SX1 - SX0 + extMax * 1.8 + 3, SZ1 - SZ0) / 2 + 2.5, sc = key.shadow.camera;
      key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0005; key.shadow.normalBias = .02; key.shadow.radius = 5; key.shadow.blurSamples = 12;
      sc.left = -S; sc.right = S; sc.top = S; sc.bottom = -S; sc.near = 1; sc.far = 90; sc.updateProjectionMatrix();
      ctx.renderer.shadowMap.type = T.VSMShadowMap; ctx.renderer.shadowMap.autoUpdate = false; ctx.renderer.shadowMap.needsUpdate = true;

      /* ---- the table, and the two soft halos that lift the console off it */
      var table = new T.Mesh(new T.PlaneGeometry(700, 700), soft()); table.rotation.x = -Math.PI / 2; table.position.set(cx, 0, cz); table.receiveShadow = true; scene.add(table);
      var halo = function (color, alpha, dir) {
        var w = SX1 - SX0, d = SZ1 - SZ0, m = 2.4, s = 384 / (w + 2 * m), c = document.createElement('canvas'), far = 4096;
        c.width = 384; c.height = Math.round((d + 2 * m) * s);
        var g = c.getContext('2d'); g.shadowColor = color; g.shadowBlur = .95 * s; g.shadowOffsetX = far;
        var x = m * s - far, y = m * s, ww = w * s, hh = d * s, r = .7 * s;
        g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); g.fill();
        var tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
        var pl = new T.Mesh(new T.PlaneGeometry(w + 2 * m, d + 2 * m), new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: alpha, depthWrite: false }));
        pl.rotation.x = -Math.PI / 2; pl.position.set(cx + hx * dir * .5, dir > 0 ? .006 : .004, cz + hz * dir * .5); scene.add(pl);
      };
      halo(pal.haloDk, pal.haloDkA, -1); halo(pal.haloLt, pal.haloLtA, 1);

      /* ---- the console: a solid base, and a rim with one tray cut out per layer */
      var plate = function (outer, holes, y0, y1, bevel) {
        var shape = rrect(new T.Shape(), outer[0], -outer[3], outer[2], -outer[1], outer[4]);
        holes.forEach(function (q) { shape.holes.push(rrect(new T.Path(), q[0], -q[3], q[2], -q[1], q[4])); });
        var geo = new T.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 6, curveSegments: 16 });
        geo.rotateX(-Math.PI / 2);
        var m = new T.Mesh(geo, soft()); m.position.y = y0 + bevel; m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
      };
      var trays = L.map(function (_, k) { return [-WX, z0 + k * BD + RIM / 2, WX, z0 + (k + 1) * BD - RIM / 2, .42]; });
      plate([SX0, SZ0, SX1, SZ1, .7], [], 0, FLOOR, 0);
      plate([SX0, SZ0, SX1, SZ1, .7], trays, FLOOR - .1, H, .06);
      L.forEach(function (layer, k) { ctx.layer(layer, new T.Vector3(SX0 + .5, H, bandZ(k)), 'left'); });
      ctx.frame(new T.Box3(new T.Vector3(SX0 - .9, 0, SZ0 - .9), new T.Vector3(SX1 + Math.max(.9, extMax * 1.8 + 1.2), 1.4, SZ1 + .9)));

      /* ---- parts: a control on a raised key; outside systems stand on their own buttons off the console */
      var regs = [], rings = ctx.rings = [];
      function stand(n) {
        var p = P[n.id], ghost = n.isExternal, zc = bandZ(p.k), seat = ghost ? FLOOR + PEDH : PEDH;
        var grp = new T.Group(), body = new T.Group(), acc = [], ledMat = null;
        grp.position.set(p.x, ghost ? 0 : FLOOR, zc); body.scale.setScalar(n.scale * SIZE); body.position.y = seat; grp.add(body);
        /* `keep` tells the engine not to fade these by opacity; the ticker below takes the accent away instead */
        var piece = function (tone, geo, x, y, z, rx, ry, rz, parent) {
          var lit = tone === 'accent' && !ghost, m = new T.Mesh(geo, soft(tone === 'accent' ? (ghost ? pal.mute : pal.accent) : pal.base));
          m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); m.castShadow = true; m.receiveShadow = true; m.userData.keep = true;
          if (lit) acc.push(m.material); (parent || body).add(m); return m;
        };
        var sub = function (x, y, z, rx) { var g = new T.Group(); g.position.set(x, y, z); g.rotation.x = rx || 0; body.add(g); return g; };
        form(n.role, piece, sub);
        var bb = new T.Box3().setFromObject(body), lx0, lx1, lz0, lz1, base, ring;
        if (ghost) {
          var R = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2 + .26; lx0 = lz0 = -R; lx1 = lz1 = R;
          base = new T.Mesh(rcyl(R, seat, .1, 56), soft());
          ring = U.line2(U.arc(R + .14, .012, 0, Math.PI * 2, 64), pal.accent, 2.6, 1);
        } else {
          lx0 = bb.min.x - PAD - (n.hasEntry ? .26 : 0); lx1 = bb.max.x + PAD; lz0 = bb.min.z - PAD; lz1 = bb.max.z + PAD;
          base = new T.Mesh(rbox(lx1 - lx0, PEDH + .1, lz1 - lz0, .1), soft()); base.position.set((lx0 + lx1) / 2, PEDH - (PEDH + .1) / 2, (lz0 + lz1) / 2);
          var flat = []; rrect(new T.Path(), lx0 - .1, lz0 - .1, lx1 + .1, lz1 + .1, .2).getPoints(10).forEach(function (q) { flat.push(q.x, .012, q.y); }); flat.push(flat[0], flat[1], flat[2]);
          ring = U.line2(flat, pal.accent, 2.6, 1);
        }
        base.castShadow = true; base.receiveShadow = true; base.userData.keep = true; grp.add(base);
        ring.visible = false; ring.userData.keep = true; grp.add(ring);
        if (n.hasEntry) { /* a lit indicator on the key: start here */
          var led = new T.Mesh(new T.SphereGeometry(.085, 20, 12), soft(pal.signal, { emissive: new T.Color(pal.signal), emissiveIntensity: pal.signalE }));
          led.scale.y = .55; led.position.set(lx0 + .2, PEDH, lz1 - .2); led.userData.keep = true; ledMat = led.material; grp.add(led);
        }
        p.z = zc; p.x0 = p.x + lx0; p.x1 = p.x + lx1; p.cx = (p.x0 + p.x1) / 2; p.zb = zc + lz0; p.zf = zc + lz1;
        var top = seat + bb.max.y;
        var reg = ctx.node(n, grp, { top: top + .05, radius: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2, height: top });
        reg.ring = ring; reg.acc = acc; reg.led = ledMat; regs.push(reg); rings.push(ring);
      }
      model.nodes.forEach(stand); model.externals.forEach(stand);

      /* ---- links: plan each route, hand out ports and lanes along the rims, then string the wires */
      var ports = {}, bandParts = L.map(function () { return []; }), load = [], pairSeen = {};
      Object.keys(P).forEach(function (id) { ports[id] = { f: [], b: [] }; bandParts[P[id].k].push(P[id]); });
      var routes = model.edges.map(function (e) {
        var A = P[e.from], B = P[e.to], r = { e: e, A: A, B: B };
        if (A.k === B.k) {
          var lo = Math.min(A.x, B.x), hi = Math.max(A.x, B.x);
          if (!bandParts[A.k].some(function (q) { return q.x > lo + .01 && q.x < hi - .01; })) {
            var pk = [e.from, e.to].sort().join('|'); r.direct = true; r.lane = pairSeen[pk] || 0; pairSeen[pk] = r.lane + 1; return r;
          }
          var front = (load[A.k + 1] || 0) <= (load[A.k] || 0);
          r.sa = r.sb = front ? 'f' : 'b'; r.g1 = r.g2 = front ? A.k + 1 : A.k;
        } else if (A.k < B.k) { r.sa = 'f'; r.sb = 'b'; r.g1 = A.k + 1; r.g2 = B.k; }
        else { r.sa = 'b'; r.sb = 'f'; r.g1 = A.k; r.g2 = B.k + 1; }
        load[r.g1] = (load[r.g1] || 0) + 1; if (r.g2 !== r.g1) load[r.g2] = (load[r.g2] || 0) + 1;
        ports[e.from][r.sa].push({ r: r, end: 'a', other: B.x }); ports[e.to][r.sb].push({ r: r, end: 'b', other: A.x });
        return r;
      });
      Object.keys(ports).forEach(function (id) {
        var p = P[id];
        ['f', 'b'].forEach(function (sd) {
          var list = ports[id][sd].sort(function (a, b) { return a.other - b.other || a.r.e.index - b.r.e.index; });
          var m = list.length, span = Math.min(.22, (p.x1 - p.x0 - .4) / Math.max(1, m));
          list.forEach(function (pt, i) { var px = p.cx + (i - (m - 1) / 2) * span; if (pt.end === 'a') pt.r.ax = px; else pt.r.bx = px; });
        });
      });
      var gut = [], usedCh = []; for (var gi = 0; gi <= nL; gi++) gut.push([]);
      routes.forEach(function (r) {
        if (r.direct) return;
        if (r.g1 === r.g2) { r.run1 = { x0: r.ax, x1: r.bx }; gut[r.g1].push(r.run1); return; }
        /* crossing more than one tray: find a clear channel between the keys in the way */
        var ka = Math.min(r.A.k, r.B.k) + 1, kb = Math.max(r.A.k, r.B.k) - 1, cands = [r.bx, r.ax], k;
        for (k = ka; k <= kb; k++) {
          var row = bandParts[k].filter(function (q) { return !q.ext; }).sort(function (a, b) { return a.x - b.x; });
          row.forEach(function (q, i) { if (i) cands.push((row[i - 1].x1 + q.x0) / 2); });
          if (row.length) cands.push(row[0].x0 - .45, row[row.length - 1].x1 + .45);
        }
        var clear = function (x) { for (var kk = ka; kk <= kb; kk++) if (bandParts[kk].some(function (q) { return x > q.x0 - .16 && x < q.x1 + .16; })) return false; return true; };
        var best = null, bestCost = Infinity;
        cands.forEach(function (c) { if (!clear(c)) return; var cost = Math.abs(c - r.ax) + Math.abs(c - r.bx); if (cost < bestCost - 1e-6) { bestCost = cost; best = c; } });
        if (best == null) best = r.bx;
        while (usedCh.some(function (u) { return Math.abs(u - best) < .15; })) best += .17;
        usedCh.push(best); r.xc = best;
        r.run1 = { x0: r.ax, x1: best }; gut[r.g1].push(r.run1);
        r.run2 = { x0: best, x1: r.bx }; gut[r.g2].push(r.run2);
      });
      gut.forEach(function (runs, gIdx) {
        var ends = [];
        runs.slice().sort(function (a, b) { return Math.min(a.x0, a.x1) - Math.min(b.x0, b.x1); }).forEach(function (run) {
          var lo = Math.min(run.x0, run.x1), hi = Math.max(run.x0, run.x1), i = 0;
          while (i < ends.length && ends[i] > lo - .3) i++;
          ends[i] = hi; run.lane = i;
        });
        var nl = Math.max(1, ends.length), step = Math.min(.17, (RIM - .16) / nl);
        runs.forEach(function (run) { run.z = gutZ(gIdx) + (run.lane - (nl - 1) / 2) * step; });
      });

      var UP = new T.Vector3(0, 1, 0), beadGeo = new T.SphereGeometry(.06, 14, 10), dotGeo = new T.SphereGeometry(.04, 12, 8), plugGeo = new T.SphereGeometry(.052, 14, 10), wires = [];
      routes.forEach(function (r) {
        var e = r.e, A = r.A, B = r.B, pts;
        if (r.direct) {
          var right = B.x > A.x, zo = A.z + (r.lane === 0 ? 0 : (r.lane % 2 ? 1 : -1) * .22 * Math.ceil(r.lane / 2));
          pts = [[right ? A.x1 : A.x0, zo], [right ? B.x0 : B.x1, zo]];
        } else {
          pts = [[r.ax, r.sa === 'f' ? A.zf : A.zb], [r.ax, r.run1.z]];
          if (r.run2) pts.push([r.xc, r.run1.z], [r.xc, r.run2.z], [r.bx, r.run2.z]); else pts.push([r.bx, r.run1.z]);
          pts.push([r.bx, r.sb === 'f' ? B.zf : B.zb]);
        }
        pts = pts.filter(function (q, i) { return !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > .02; });
        var isStatic = e.kind === 'static', n = pts.length, end = pts[n - 1], prev = pts[n - 2];
        var dx = end[0] - prev[0], dz = end[1] - prev[1], dl = Math.hypot(dx, dz) || 1, al = isStatic ? .17 : .23;
        dx /= dl; dz /= dl;
        var start = pts[0], tip = end.slice();
        pts[n - 1] = [end[0] - dx * Math.min(al * .8, dl * .6), end[1] - dz * Math.min(al * .8, dl * .6)];
        var path = fillet(pts, .2), v3 = [];
        path.forEach(function (q, i) {
          if (i) { var a = path[i - 1], len = Math.hypot(q[0] - a[0], q[1] - a[1]), cuts = Math.floor(len / .45);
            for (var c = 1; c <= cuts; c++) v3.push(new T.Vector3(a[0] + (q[0] - a[0]) * c / (cuts + 1), LY, a[1] + (q[1] - a[1]) * c / (cuts + 1))); }
          v3.push(new T.Vector3(q[0], LY, q[1]));
        });
        var curve = new T.CatmullRomCurve3(v3, false, 'catmullrom', 0), color = isStatic ? pal.stat : pal.accent, objs = [];
        if (e.kind === 'data') { /* data: a string of beads */
          var clen = curve.getLength(), count = Math.max(3, Math.floor(clen / .15)), dots = new T.InstancedMesh(dotGeo, soft(color), count), mtx = new T.Matrix4();
          for (var i = 0; i < count; i++) { var q = curve.getPointAt((i + .5) / count); mtx.makeTranslation(q.x, q.y, q.z); dots.setMatrixAt(i, mtx); }
          objs.push(dots);
        } else objs.push(new T.Mesh(new T.TubeGeometry(curve, v3.length * 3, isStatic ? .016 : .03, 8, false), soft(color)));
        var head = new T.Mesh(new T.ConeGeometry(isStatic ? .055 : .08, al, 18), soft(color));
        head.quaternion.setFromUnitVectors(UP, new T.Vector3(dx, 0, dz)); head.position.set(tip[0] - dx * al / 2, LY, tip[1] - dz * al / 2); objs.push(head);
        if (!isStatic) { var plug = new T.Mesh(plugGeo, soft(color)); plug.position.set(start[0], LY, start[1]); objs.push(plug); }
        if (!isStatic) objs.forEach(function (o) { o.castShadow = true; });
        var er = ctx.edge(e, objs, { curve: curve, bead: new T.Mesh(beadGeo, new T.MeshBasicMaterial({ color: pal.bead })), speed: 1.3 });
        wires.push({ reg: er, objs: objs });
      });

      /* out of focus: a part keeps its body and loses its accent; a wire fades and stops casting a shadow */
      var cOn = new T.Color(pal.accent), cOff = new T.Color(pal.mute), sOn = new T.Color(pal.signal);
      ctx.tick(function () {
        var changed = false, recast = false;
        regs.forEach(function (r) {
          if (r.e === r.seen) return; r.seen = r.e; changed = true;
          var t = U.clamp((r.e - DIM) / (1 - DIM), 0, 1);
          r.acc.forEach(function (m) { m.color.copy(cOff).lerp(cOn, t); });
          if (r.led) { r.led.color.copy(cOff).lerp(sOn, t); r.led.emissiveIntensity = pal.signalE * t; }
        });
        wires.forEach(function (w) {
          var faded = w.reg.e < .5; if (faded === w.faded) return; w.faded = faded; changed = true;
          if (w.reg.edge.kind !== 'static') { recast = true; w.objs.forEach(function (o) { o.castShadow = !faded; }); }
        });
        if (recast) ctx.renderer.shadowMap.needsUpdate = true;
        return changed;
      });
    },

    /* the chosen part gets an accent outline around its key */
    onSelect: function (reg, ctx) {
      ctx.rings.forEach(function (r) { r.visible = false; });
      if (reg && reg.ring) reg.ring.visible = true;
    }
  });
})();
