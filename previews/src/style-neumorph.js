/* Neumorph: a stack of soft trays moulded from a single material. Each layer is a tray floating above the
   next (surface on top, foundation at the bottom), and every part is a control standing on its own raised
   key: dials, pills, stacks. Nothing is told apart by colour; shape is read from a highlight on the side
   facing the light and a soft shadow on the other. Links between layers are cables that leave a key, drop
   over the front edge of its tray and come in over the front edge of another, so the third dimension
   carries the flow instead of one crowded plane. Cables are quiet until something is in focus: the one
   accent marks what is active, one signal colour marks where to start. Parts that are out of focus do not
   fade: they stay solid and lose their accent, like a disabled control. */
(function () {
  'use strict';
  var R3 = window.Repo3D, T = window.THREE, U = R3.util;
  var DIM = .22, AZ = -30, EL = 30;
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
  /* The eight controls. `P(tone, geometry, x, y, z, rx, ry, rz, parent)` adds a piece; `G(x, y, z, rx)` adds a
     tilted sub-group. Every control stands with its foot at y = 0; 'accent' pieces carry the one colour. */
  function form(role, P, G) {
    switch (role) {
      case 'interface': { /* a screen on a stalk */
        P('body', rcyl(.3, .08, .03), 0, 0, 0);
        P('body', rcyl(.07, .2, .02), 0, .06, -.02);
        var head = G(0, .57, 0, -.16);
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
        var gem = G(0, .5, 0, 0); gem.rotation.z = Math.PI / 4;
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
    id: 'neumorph', name: 'Neumorph', signature: 'light', dim: DIM, label: { gap: 7 },
    camera: { ortho: true, az: AZ, el: EL, margin: 1.03, minPolar: 20, maxPolar: 88 },
    /* amb + key * sin(48deg) + rim * sin(15deg) = 1, so a flat top renders as exactly the base colour and the
       page and every tray are one surface. Faces turned to the light go brighter, faces turned away darker. */
    palette: {
      light: { base: '#e4e8ee', accent: '#3b63d9', mute: '#a7b0c2', wire: '#7f8ca6', stat: '#a3adc0', signal: '#f0824f', signalE: .35,
        amb: .68, key: .26, rim: .50, haloLt: '#ffffff', haloLtA: 1, haloDk: '#9aa4b6', haloDkA: .8 },
      dark: { base: '#2b2e35', accent: '#7da2ff', mute: '#59606f', wire: '#7c869a', stat: '#555d6c', signal: '#ff9a6b', signalE: .6,
        amb: .56, key: .32, rim: .8, haloLt: '#434852', haloLtA: .9, haloDk: '#121418', haloDkA: .85 }
    },
    css: [
      ':root{--r3-bg:#e4e8ee;--r3-stage:#e4e8ee;--r3-ink:#39445d;--r3-ink-2:#5a667e;--r3-line:rgba(57,68,93,.12);--r3-panel:#e4e8ee;--r3-panel-line:transparent;',
      '--r3-accent:#3257c7;--r3-accent-ink:#fff;--r3-call:#7f8ca6;--r3-data:#7f8ca6;--r3-static:#a3adc0;--r3-entry:#f0824f;',
      '--r3-label-bg:#e4e8ee;--r3-label-line:transparent;--r3-radius:14px;--r3-label-radius:999px;--r3-caps:.08em;',
      '--nm-dk:#c3c8d1;--nm-lt:#ffffff;--nm-out:6px 6px 14px var(--nm-dk),-6px -6px 14px var(--nm-lt);--nm-out-s:3px 3px 7px var(--nm-dk),-3px -3px 7px var(--nm-lt);',
      '--nm-in:inset 3px 3px 6px var(--nm-dk),inset -3px -3px 6px var(--nm-lt);--nm-in-s:inset 2px 2px 4px var(--nm-dk),inset -2px -2px 4px var(--nm-lt);',
      '--r3-shadow:var(--nm-out);--r3-font-display:' + FONT + ';--r3-font-body:' + FONT + '}',
      ':root[data-theme="dark"]{color-scheme:dark;--r3-bg:#2b2e35;--r3-stage:#2b2e35;--r3-ink:#e1e6ef;--r3-ink-2:#a0a9bb;--r3-line:rgba(225,230,239,.1);--r3-panel:#2b2e35;',
      '--r3-accent:#8fb0ff;--r3-accent-ink:#11141b;--r3-call:#7c869a;--r3-data:#7c869a;--r3-static:#555d6c;--r3-entry:#ff9a6b;--r3-label-bg:#2b2e35;--nm-dk:#1c1e23;--nm-lt:#3a3e47}',
      '.r3-app{background:var(--r3-bg)}',
      '.r3-inspector{position:relative;z-index:1;margin:14px 14px 14px 4px;border:0;border-radius:26px;box-shadow:var(--nm-out);padding:22px 20px 26px;gap:20px}',
      '.r3-brand h1{font-weight:800;font-size:25px;letter-spacing:-.02em}',
      '.r3-seg{border:0;border-radius:16px;background:var(--r3-bg);box-shadow:var(--nm-in);padding:4px;gap:2px;overflow:visible}',
      '.r3-seg button{border:0;border-radius:12px;padding:6px 11px;font-weight:600}',
      '.r3-seg button[aria-pressed="true"]{background:var(--r3-bg);color:var(--r3-accent);box-shadow:var(--nm-out-s)}',
      '.r3-btn{border:0;border-radius:14px;background:var(--r3-bg);box-shadow:var(--nm-out-s);padding:8px 14px;font-weight:600;transition:box-shadow .12s}',
      '.r3-btn:active,.r3-btn[aria-pressed="true"]{background:var(--r3-bg);color:var(--r3-accent);box-shadow:var(--nm-in)}',
      '.r3-btn:disabled{opacity:.45;box-shadow:none}',
      '.r3-label{border:0;font-weight:600;padding:.33em .92em .33em .67em;box-shadow:var(--nm-out-s)}',
      '.r3-label.is-ext{background:transparent;box-shadow:none;border:1.5px dashed var(--r3-call)}',
      '.r3-label.is-hot{color:var(--r3-accent)}',
      '.r3-label.is-selected{background:var(--r3-bg);color:var(--r3-accent);box-shadow:var(--nm-in)}',
      '.r3-layer b{font-weight:700;color:var(--r3-ink-2)}',
      '.r3-inspector h2{font-weight:800;letter-spacing:-.01em}',
      '.r3-back{padding:6px 12px;border-radius:999px;box-shadow:var(--nm-out-s);font-weight:600}.r3-back:active{box-shadow:var(--nm-in-s)}',
      '.r3-stats{border:0;border-radius:18px;box-shadow:var(--nm-in);padding:4px 6px}.r3-stats div{border:0}.r3-stats b{font-weight:800}',
      '.r3-langbar{height:12px;border-radius:999px;box-shadow:var(--nm-in-s);padding:3px;gap:3px;overflow:visible}.r3-langbar i{border-radius:999px;background:var(--r3-accent)}',
      '.r3-chip,.r3-chips span{border:0;box-shadow:var(--nm-in-s);padding:4px 10px}',
      '.r3-cta{background:var(--r3-bg);color:var(--r3-accent);border-radius:16px;box-shadow:var(--nm-out);font-weight:700;padding:12px 14px}.r3-cta:active{box-shadow:var(--nm-in)}',
      '.r3-tour{border:0;border-radius:20px;box-shadow:var(--nm-out);background:var(--r3-bg)}.r3-tour h3{font-weight:800}',
      '.r3-tour nav i u{height:6px;border-radius:999px;background:transparent;box-shadow:inset 1px 1px 2px var(--nm-dk),inset -1px -1px 2px var(--nm-lt)}',
      '.r3-tour nav i u.on{background:var(--r3-accent);box-shadow:none}',
      '@media (max-width:880px){.r3-inspector{margin:4px 12px 12px;border-top:0}.r3-layer i{display:none}}'
    ].join(''),

    build: function (ctx) {
      var pal = ctx.pal, model = ctx.model, scene = ctx.scene, L = model.layers, nL = L.length;
      var PITCH = 2.35, D = 2.7, RIMW = .26, RIMH = .12, THICK = .22, PEDH = .23, LY = .17, PAD = .14, SIZE = 1.28, Z0 = -.14;
      /* trays are spaced so that, from the default view, there is a clear band between one tray and the parts on
         the next, and that band is where the cables hang */
      var G = D * Math.tan(U.rad(EL)) + 2.35, floorY = function (k) { return (nL - 1 - k) * G; };
      var soft = function (color, o) { return new T.MeshLambertMaterial(Object.assign({ color: color || pal.base }, o || {})); };

      /* ---- rows: order each tray so parts stand above and below what they talk to, which keeps cables short */
      var P = {}, maxN = 1;
      L.forEach(function (layer, k) {
        maxN = Math.max(maxN, layer.nodes.length);
        layer.nodes.forEach(function (nd, i) { P[nd.id] = { k: k, x: (i - (layer.nodes.length - 1) / 2) * PITCH }; });
      });
      var rowHalf = (maxN - 1) * PITCH / 2, WX = rowHalf + 1.1;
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
      var X0 = -WX - RIMW, X1 = WX + RIMW, extCount = {}, extMax = 0;
      var near = function (x) { return x.anchorTo && P[x.anchorTo.id] && P[x.anchorTo.id].k === x.layerIndex ? P[x.anchorTo.id].x : -1e3; };
      model.externals.slice().sort(function (a, b) { return near(b) - near(a); }).forEach(function (x) {
        var k = x.layerIndex, i = extCount[k] || 0; extCount[k] = i + 1; extMax = Math.max(extMax, i + 1);
        P[x.id] = { k: k, x: X1 + 1.25 + i * 1.9, ext: true };
      });

      /* ---- light: from the top-left of the default view, as the style always assumes. No cast shadows: one tray
         would darken the next. The soft shadow and highlight around each key are painted on the tray instead. */
      /* the stack is a slanted shape, so the camera is fitted to its silhouette (captions and labels included)
         rather than to a box around it; `du` moves a point along the screen's horizontal in the default view */
      var az = U.rad(AZ), seen = [], see = function (x, y, z, du) { seen.push(new T.Vector3(x + (du || 0) * Math.cos(az), y, z - (du || 0) * Math.sin(az))); };
      var hx = -Math.cos(az) - Math.sin(az), hz = Math.sin(az) - Math.cos(az), hl = Math.hypot(hx, hz); hx /= hl; hz /= hl;
      var aim = function (light, elev) {
        var e = U.rad(elev); light.position.set(hx * Math.cos(e) * 40, Math.sin(e) * 40, hz * Math.cos(e) * 40); scene.add(light); scene.add(light.target);
      };
      scene.add(new T.AmbientLight(0xffffff, pal.amb * Math.PI));
      aim(new T.DirectionalLight(0xffffff, pal.rim * Math.PI), 15);
      aim(new T.DirectionalLight(0xffffff, pal.key * Math.PI), 48);
      var halo = function (w, d, r) { /* dark blur away from the light, light blur toward it: the two shadows of a raised shape */
        var m = .5, sc = 64, c = document.createElement('canvas'), far = 4096, o = .12 * sc;
        c.width = Math.ceil((w + 2 * m) * sc); c.height = Math.ceil((d + 2 * m) * sc);
        var g = c.getContext('2d'), x = m * sc - far, y = m * sc, ww = w * sc, hh = d * sc, rr = r * sc;
        [[pal.haloDk, pal.haloDkA, -1], [pal.haloLt, pal.haloLtA, 1]].forEach(function (q) {
          g.globalAlpha = q[1]; g.shadowColor = q[0]; g.shadowBlur = .3 * sc; g.shadowOffsetX = far + hx * o * q[2]; g.shadowOffsetY = hz * o * q[2];
          g.beginPath(); g.moveTo(x + rr, y); g.arcTo(x + ww, y, x + ww, y + hh, rr); g.arcTo(x + ww, y + hh, x, y + hh, rr); g.arcTo(x, y + hh, x, y, rr); g.arcTo(x, y, x + ww, y, rr); g.closePath(); g.fill();
        });
        var tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
        var pl = new T.Mesh(new T.PlaneGeometry(w + 2 * m, d + 2 * m), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
        pl.rotation.x = -Math.PI / 2; pl.userData.keep = true; return pl;
      };

      /* ---- the trays: a slab with soft edges, and a rim around the floor the parts stand on */
      var plate = function (outer, holes, y0, y1, bevel) {
        var shape = rrect(new T.Shape(), outer[0], -outer[3], outer[2], -outer[1], outer[4]);
        holes.forEach(function (q) { shape.holes.push(rrect(new T.Path(), q[0], -q[3], q[2], -q[1], q[4])); });
        var geo = new T.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 6, curveSegments: 16 });
        geo.rotateX(-Math.PI / 2);
        var m = new T.Mesh(geo, soft()); m.position.y = y0 + bevel; scene.add(m); return m;
      };
      var outline = [X0, -D / 2, X1, D / 2, .62], well = [-WX, -D / 2 + RIMW, WX, D / 2 - RIMW, .34];
      L.forEach(function (layer, k) {
        var y = floorY(k);
        plate(outline, [], y - THICK, y, .07); plate(outline, [well], y - .1, y + RIMH, .06);
        ctx.layer(layer, new T.Vector3(X0 - .5, y - THICK / 2, D / 2), 'right');
        see(X0, y - THICK, D / 2); see(X1, y - THICK, D / 2); see(X0, y, -D / 2); see(X1, y, -D / 2); see(X0 - .5, y - THICK / 2 - .5, D / 2, -3.1);
      });

      /* ---- parts: a control on a raised key; outside systems float on their own buttons beside the tray they serve */
      var regs = [], rings = ctx.rings = [], zfMax = 0;
      function stand(n) {
        var p = P[n.id], ghost = n.isExternal, y = floorY(p.k);
        var grp = new T.Group(), body = new T.Group(), acc = [], ledMat = null;
        grp.position.set(p.x, y, Z0); body.scale.setScalar(n.scale * SIZE); body.position.y = PEDH; grp.add(body);
        /* `keep` tells the engine not to fade these by opacity; the ticker below takes the accent away instead */
        var piece = function (tone, geo, x, yy, z, rx, ry, rz, parent) {
          var lit = tone === 'accent' && !ghost, m = new T.Mesh(geo, soft(tone === 'accent' ? (ghost ? pal.mute : pal.accent) : pal.base));
          m.position.set(x, yy, z); m.rotation.set(rx || 0, ry || 0, rz || 0); m.userData.keep = true;
          if (lit) acc.push(m.material); (parent || body).add(m); return m;
        };
        var sub = function (x, yy, z, rx) { var g = new T.Group(); g.position.set(x, yy, z); g.rotation.x = rx || 0; body.add(g); return g; };
        form(n.role, piece, sub);
        var bb = new T.Box3().setFromObject(body), lx0, lx1, lz0, lz1, base, ring;
        if (ghost) {
          var R = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2 + .2; lx0 = lz0 = -R; lx1 = lz1 = R;
          base = new T.Mesh(rcyl(R, PEDH + THICK, .1, 56), soft()); base.position.y = -THICK;
          ring = U.line2(U.arc(R + .14, PEDH * .4, 0, Math.PI * 2, 64), pal.accent, 2.6, 1);
        } else {
          lx0 = bb.min.x - PAD - (n.hasEntry ? .26 : 0); lx1 = bb.max.x + PAD; lz0 = bb.min.z - PAD; lz1 = bb.max.z + PAD;
          base = new T.Mesh(rbox(lx1 - lx0, PEDH + .1, lz1 - lz0, .1), soft()); base.position.set((lx0 + lx1) / 2, PEDH - (PEDH + .1) / 2, (lz0 + lz1) / 2);
          var glow = halo(lx1 - lx0, lz1 - lz0, .16); glow.position.set((lx0 + lx1) / 2, .004, (lz0 + lz1) / 2); grp.add(glow);
          var flat = []; rrect(new T.Path(), lx0 - .1, lz0 - .1, lx1 + .1, lz1 + .1, .2).getPoints(10).forEach(function (q) { flat.push(q.x, .012, q.y); }); flat.push(flat[0], flat[1], flat[2]);
          ring = U.line2(flat, pal.accent, 2.6, 1);
        }
        base.userData.keep = true; grp.add(base);
        ring.visible = false; ring.userData.keep = true; grp.add(ring);
        if (n.hasEntry) { /* a lit indicator on the key: start here */
          var led = new T.Mesh(new T.SphereGeometry(.085, 20, 12), soft(pal.signal, { emissive: new T.Color(pal.signal), emissiveIntensity: pal.signalE }));
          led.scale.y = .55; led.position.set(lx0 + .2, PEDH, lz1 - .2); led.userData.keep = true; ledMat = led.material; grp.add(led);
        }
        p.y = y + LY; p.x0 = p.x + lx0; p.x1 = p.x + lx1; p.cx = (p.x0 + p.x1) / 2; p.zb = Z0 + lz0; p.zf = Z0 + lz1; if (!ghost) zfMax = Math.max(zfMax, p.zf);
        var top = PEDH + bb.max.y; see(p.cx, y + top + .95, Z0, -1.3); see(p.cx, y + top + .95, Z0, 1.3); see(p.x1 + .15, y, Z0);
        var reg = ctx.node(n, grp, { top: top + .05, radius: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2, height: top });
        reg.ring = ring; reg.acc = acc; reg.led = ledMat; regs.push(reg); rings.push(ring);
      }
      model.nodes.forEach(stand); model.externals.forEach(stand); ctx.frame(seen);

      /* ---- links. Every run follows one of the scene's three axes, so the wiring reads as tidy rather than
         tangled. Neighbours on one tray are joined key to key. Parts further apart on one tray use a lane on its
         floor in front of the keys. Links between trays are cables: out over the front edge, sideways in a duct
         under the upper tray (one lane each), then straight down, or up, to the other key. */
      var rowsOf = L.map(function () { return []; }), ports = {}, pairSeen = {}, group = {}, lanes = {}, ducts = {};
      Object.keys(P).forEach(function (id) { ports[id] = []; rowsOf[P[id].k].push(P[id]); });
      var routes = model.edges.map(function (e) {
        var A = P[e.from], B = P[e.to], r = { e: e, A: A, B: B };
        if (A.k === B.k) {
          var lo = Math.min(A.x, B.x), hi = Math.max(A.x, B.x);
          if (!rowsOf[A.k].some(function (q) { return q.x > lo + .01 && q.x < hi - .01; })) {
            var pk = [e.from, e.to].sort().join('|'); r.direct = true; r.lane = pairSeen[pk] || 0; pairSeen[pk] = r.lane + 1; return r;
          }
          var li = lanes[A.k] || 0; lanes[A.k] = li + 1; r.zc = zfMax + .17 + .15 * (li % 2); r.rr = .13;
        } else { /* longer drops hang further out and no two cables share a depth, so crossings read as over and under */
          var span = Math.abs(A.k - B.k), gk = Math.min(A.k, B.k) + ':' + span, gi = group[gk] || 0; group[gk] = gi + 1;
          r.zc = D / 2 + .3 + .16 * (span - 1) + .055 * (gi % 5);
        }
        ports[e.from].push({ r: r, end: 'a', ox: B.x, oy: B.y }); ports[e.to].push({ r: r, end: 'b', ox: A.x, oy: A.y });
        return r;
      });
      Object.keys(ports).forEach(function (id) {
        var p = P[id], list = ports[id].sort(function (a, b) { return a.ox - b.ox || a.oy - b.oy || a.r.e.index - b.r.e.index; });
        var m = list.length, span = Math.min(.24, (p.x1 - p.x0 - .4) / Math.max(1, m));
        list.forEach(function (pt, i) { var px = p.cx + (i - (m - 1) / 2) * span; if (pt.end === 'a') pt.r.ax = px; else pt.r.bx = px; });
      });
      routes.filter(function (r) { return !r.direct && r.A.k !== r.B.k; }).sort(function (p, q) { return Math.min(p.ax, p.bx) - Math.min(q.ax, q.bx); }).forEach(function (r) {
        var up = r.A.k < r.B.k ? r.A : r.B, lo = Math.min(r.ax, r.bx), hi = Math.max(r.ax, r.bx), y = floorY(up.k) - THICK;
        var list = ducts[up.k] || (ducts[up.k] = []), i = 0;
        while (list[i] != null && list[i] > lo - .3) i++;
        list[i] = hi; r.yl = y - .2 - .17 * i;
      });
      var quarter = function (fn) { for (var i = 1; i <= 6; i++) fn(i / 6 * Math.PI / 2); };
      function cable(r, inset) { /* sample points of a lane or a cable, stopping `inset` short of the far key for the arrowhead */
        var A = r.A, B = r.B, zc = r.zc, rr = r.rr || .22, pts = [];
        var add = function (x, y, z) { pts.push(new T.Vector3(x, y, z)); };
        if (A.k === B.k) { /* a lane lying on the tray floor, under the cables that leave the keys */
          var a = r.ax, b = r.bx, y = A.y - LY + .08, dir = b > a ? 1 : -1, rx = Math.min(rr, Math.abs(b - a) / 2);
          add(a, y, A.zf); add(a, y, zc - rr);
          quarter(function (t) { add(a + dir * rx * (1 - Math.cos(t)), y, zc - rr + rr * Math.sin(t)); });
          quarter(function (t) { add(b - dir * rx * (1 - Math.sin(t)), y, zc - rr * (1 - Math.cos(t))); });
          add(b, y, B.zf + inset);
        } else { /* traced from the upper key to the lower one, then turned round if the link runs upward */
          var down = A.k < B.k, Up = down ? A : B, Lo = down ? B : A, xu = down ? r.ax : r.bx, xw = down ? r.bx : r.ax;
          var yu = Up.y, yw = Lo.y, yl = r.yl, d = xw > xu ? 1 : -1, rc = Math.min(.2, Math.abs(xw - xu) / 2);
          add(xu, yu, Up.zf + (down ? 0 : inset)); add(xu, yu, zc - rr);
          quarter(function (t) { add(xu, yu - rr * (1 - Math.cos(t)), zc - rr + rr * Math.sin(t)); });
          if (rc > .005) {
            add(xu, yl + rc, zc);
            quarter(function (t) { add(xu + d * rc * (1 - Math.cos(t)), yl + rc * (1 - Math.sin(t)), zc); });
            quarter(function (t) { add(xw - d * rc * (1 - Math.sin(t)), yl - rc * (1 - Math.cos(t)), zc); });
          }
          add(xw, yw + rr, zc);
          quarter(function (t) { add(xw, yw + rr * (1 - Math.sin(t)), zc - rr * (1 - Math.cos(t))); });
          add(xw, yw, Lo.zf + (down ? inset : 0));
          if (!down) pts.reverse();
        }
        var end = pts[pts.length - 1];
        return { pts: pts, tip: new T.Vector3(r.bx, end.y, B.zf), dir: new T.Vector3(0, 0, -1) };
      }
      var UP = new T.Vector3(0, 1, 0), beadGeo = new T.SphereGeometry(.07, 14, 10), dotGeo = new T.SphereGeometry(.03, 12, 8), plugGeo = new T.SphereGeometry(.052, 14, 10), wires = [];
      routes.forEach(function (r) {
        var e = r.e, A = r.A, B = r.B, isStatic = e.kind === 'static', al = isStatic ? .17 : .23, path;
        if (r.direct) {
          var right = B.x > A.x, zo = (r.lane === 0 ? 0 : (r.lane % 2 ? 1 : -1) * .22 * Math.ceil(r.lane / 2)), xa = right ? A.x1 : A.x0, xb = right ? B.x0 : B.x1, sx = right ? 1 : -1;
          path = { pts: [new T.Vector3(xa, A.y, zo), new T.Vector3((xa + xb) / 2, A.y, zo), new T.Vector3(xb - sx * Math.min(al * .8, Math.abs(xb - xa) * .6), A.y, zo)], tip: new T.Vector3(xb, A.y, zo), dir: new T.Vector3(sx, 0, 0) };
        } else path = cable(r, al * .8);
        var curve = new T.CatmullRomCurve3(path.pts, false, 'catmullrom', 0), color = isStatic ? pal.stat : pal.wire, objs = [];
        if (e.kind === 'data') { /* data: a string of beads */
          var clen = curve.getLength(), count = Math.max(3, Math.floor(clen / .13)), dots = new T.InstancedMesh(dotGeo, soft(color), count), mtx = new T.Matrix4();
          for (var i = 0; i < count; i++) { var q = curve.getPointAt((i + .5) / count); mtx.makeTranslation(q.x, q.y, q.z); dots.setMatrixAt(i, mtx); }
          objs.push(dots);
        } else objs.push(new T.Mesh(new T.TubeGeometry(curve, Math.min(480, Math.ceil(curve.getLength() / .045)), isStatic ? .013 : .026, 8, false), soft(color)));
        var head = new T.Mesh(new T.ConeGeometry(isStatic ? .055 : .08, al, 18), soft(color));
        head.quaternion.setFromUnitVectors(UP, path.dir); head.position.copy(path.tip).addScaledVector(path.dir, -al / 2); objs.push(head);
        if (!isStatic) { var plug = new T.Mesh(plugGeo, soft(color)); plug.position.copy(path.pts[0]); objs.push(plug); }
        var er = ctx.edge(e, objs, { curve: curve, bead: new T.Mesh(beadGeo, new T.MeshBasicMaterial({ color: pal.accent })), speed: 1.5 });
        wires.push({ reg: er, off: new T.Color(color) });
      });

      /* focus is shown with the accent alone: parts out of focus lose it, cables in focus gain it */
      var cOn = new T.Color(pal.accent), cOff = new T.Color(pal.mute), sOn = new T.Color(pal.signal);
      ctx.tick(function () {
        var changed = false;
        regs.forEach(function (r) {
          if (r.e === r.seen) return; r.seen = r.e; changed = true;
          var t = U.clamp((r.e - DIM) / (1 - DIM), 0, 1);
          r.acc.forEach(function (m) { m.color.copy(cOff).lerp(cOn, t); });
          if (r.led) { r.led.color.copy(cOff).lerp(sOn, t); r.led.emissiveIntensity = pal.signalE * t; }
        });
        wires.forEach(function (w) {
          if (w.reg.hot === w.seen) return; w.seen = w.reg.hot; changed = true;
          w.reg.mats.forEach(function (m) { m.color.copy(w.off).lerp(cOn, w.reg.hot); });
        });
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
