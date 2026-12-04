/* Neumorph: a stack of soft trays moulded from a single material. Each layer is a tray floating above the
   next (surface on top, foundation at the bottom), and every part is a control standing on its own raised
   key: dials, pills, stacks. Nothing is told apart by colour; shape is read from a highlight on the side
   facing the light and a soft shadow on the other. Links are wired like a rack rather than strung point to
   point: all links of one kind between two trays share a rail under each tray's front edge and one riser
   between them, and a part taps that rail once. The amount of wiring therefore grows with the number of
   layer pairs, not the number of links, so a dense repository stays as tidy as a small one. Wiring is quiet
   until something is in focus; then the exact route of each link lights up end to end in the one accent.
   One signal colour marks where to start. Parts that are out of focus do not fade: they stay solid and lose
   their accent, like a disabled control. */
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

      /* ---- links, planned before anything is built because the wiring decides how far apart the trays must be.
         Neighbours on one tray are joined key to key. Every other link joins a bus: all links of one kind between
         the same two trays (or along one tray) share a rail under each tray's front edge and one riser between
         the two. A part taps a rail once, however many links it has there. So the number of lines grows with the
         number of layer pairs, not with the number of links, and every run follows one of the scene's axes.
         Which part talks to which is shown on focus, when the exact route lights up end to end. */
      var rowsOf = L.map(function () { return []; }), pairSeen = {}, nets = {}, netList = [], direct = [];
      Object.keys(P).forEach(function (id) { rowsOf[P[id].k].push(P[id]); });
      model.edges.forEach(function (e) {
        var A = P[e.from], B = P[e.to];
        if (A.k === B.k) {
          var lo = Math.min(A.x, B.x), hi = Math.max(A.x, B.x);
          if (!rowsOf[A.k].some(function (q) { return q.x > lo + .01 && q.x < hi - .01; })) {
            var pk = [e.from, e.to].sort().join('|'), lane = pairSeen[pk] || 0; pairSeen[pk] = lane + 1; direct.push({ e: e, A: A, B: B, lane: lane }); return;
          }
        }
        var st = Math.min(A.k, B.k), en = Math.max(A.k, B.k), key = st + ':' + en + ':' + e.kind, net = nets[key];
        if (!net) { net = nets[key] = { s: st, t: en, kind: e.kind, edges: [], taps: {} }; netList.push(net); }
        net.edges.push(e);
        [e.from, e.to].forEach(function (id, end) {
          var tap = net.taps[id] || (net.taps[id] = { id: id, p: P[id], net: net, edges: [], into: [] });
          tap.edges.push(e); if (end) tap.into.push(e);
        });
      });
      /* a bus gets a depth of its own among the buses whose trays overlap, so a riser passes in front of rails it
         does not belong to; under each tray the rails hang in that same order, nearest first */
      var KIND = { call: 0, data: 1, 'static': 2 };
      netList.sort(function (a, b) { return (a.t - a.s) - (b.t - b.s) || a.s - b.s || KIND[a.kind] - KIND[b.kind]; });
      netList.forEach(function (net, i) {
        var used = {}; for (var j = 0; j < i; j++) { var o = netList[j]; if (o.s <= net.t && net.s <= o.t) used[o.slot] = true; }
        net.slot = 0; while (used[net.slot]) net.slot++;
      });
      var railsOn = L.map(function () { return []; }), maxLanes = 0;
      netList.forEach(function (net) { railsOn[net.s].push(net); if (net.t !== net.s) railsOn[net.t].push(net); });
      railsOn.forEach(function (list) { list.sort(function (a, b) { return a.slot - b.slot; }); maxLanes = Math.max(maxLanes, list.length); });
      /* trays are spaced so that, from the default view, the rails under one tray clear the parts on the next */
      var G = D * Math.tan(U.rad(EL)) + 2.05 + .15 * maxLanes, floorY = function (k) { return (nL - 1 - k) * G; };
      var railY = function (net, k) { return floorY(k) - THICK - .22 - .15 * railsOn[k].indexOf(net); };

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
      var regs = [], rings = ctx.rings = [];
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
        p.y = y + LY; p.x0 = p.x + lx0; p.x1 = p.x + lx1; p.cx = (p.x0 + p.x1) / 2; p.zb = Z0 + lz0; p.zf = Z0 + lz1;
        var top = PEDH + bb.max.y; see(p.cx, y + top + .95, Z0, -1.3); see(p.cx, y + top + .95, Z0, 1.3); see(p.x1 + .15, y, Z0);
        var reg = ctx.node(n, grp, { top: top + .05, radius: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2, height: top });
        reg.ring = ring; reg.acc = acc; reg.led = ledMat; regs.push(reg); rings.push(ring);
      }
      model.nodes.forEach(stand); model.externals.forEach(stand);

      /* ---- links, built. A piece of wiring is drawn once and remembers which links run through it: it is as thick
         as the number it carries, and it lights when any of them is in focus. */
      var UP = new T.Vector3(0, 1, 0), ball = new T.SphereGeometry(1, 16, 12), beadGeo = new T.SphereGeometry(.058, 14, 10), mtx = new T.Matrix4();
      var pieces = [], routeOf = {}, STEP = .13, RR = .22;
      var V = function (x, y, z) { return new T.Vector3(x, y, z); };
      var bore = function (n, kind) { return (kind === 'static' ? .012 : kind === 'data' ? .029 : .023) + .005 * Math.min(n - 1, 6); };
      function piece(kind, members, obj) { obj.userData.keep = true; scene.add(obj); pieces.push({ mat: obj.material, members: members, off: new T.Color(kind === 'static' ? pal.stat : pal.wire) }); return obj; }
      function run(kind, pts, members) { /* a length of wiring along a polyline: a tube, or for data a string of beads */
        if (!members.length) return;
        var color = kind === 'static' ? pal.stat : pal.wire, r = bore(members.length, kind), straight = pts.length === 2;
        if (kind === 'data') {
          var at = [];
          if (straight) { /* beads sit on one grid along each axis, so neighbouring lengths read as one line */
            var a = pts[0], b = pts[1], ax = Math.abs(b.x - a.x) > .001 ? 'x' : Math.abs(b.y - a.y) > .001 ? 'y' : 'z', lo = Math.min(a[ax], b[ax]), hi = Math.max(a[ax], b[ax]);
            for (var g = Math.ceil((lo + .06) / STEP); g * STEP < hi - .06; g++) { var q = a.clone(); q[ax] = g * STEP; at.push(q); }
          } else {
            var c = new T.CatmullRomCurve3(pts, false, 'catmullrom', 0), len = c.getLength();
            for (var d = len - STEP; d > .05; d -= STEP) at.push(c.getPointAt(d / len));
          }
          if (!at.length) return;
          var dots = new T.InstancedMesh(ball, soft(color), at.length);
          at.forEach(function (q, i) { dots.setMatrixAt(i, mtx.makeScale(r, r, r).setPosition(q)); });
          return piece(kind, members, dots);
        }
        if (straight) {
          var rod = new T.Mesh(new T.CylinderGeometry(r, r, pts[0].distanceTo(pts[1]), 10, 1, true), soft(color));
          rod.position.copy(pts[0]).add(pts[1]).multiplyScalar(.5); rod.quaternion.setFromUnitVectors(UP, pts[1].clone().sub(pts[0]).normalize());
          return piece(kind, members, rod);
        }
        var curve = new T.CatmullRomCurve3(pts, false, 'catmullrom', 0);
        return piece(kind, members, new T.Mesh(new T.TubeGeometry(curve, Math.min(240, Math.ceil(curve.getLength() / .04)), r, 10, false), soft(color)));
      }
      function knot(kind, at, members, k) { /* a round joint: where it sits, the lines that meet are connected */
        if (!members.length) return;
        var m = new T.Mesh(ball, soft(kind === 'static' ? pal.stat : pal.wire)); m.position.copy(at); m.scale.setScalar(bore(members.length, kind) * (k || 1.75)); return piece(kind, members, m);
      }
      function head(kind, tip, dir, members) { /* an arrowhead at the key a link arrives at */
        var al = kind === 'static' ? .17 : .23, m = new T.Mesh(new T.ConeGeometry(kind === 'static' ? .055 : .08, al, 18), soft(kind === 'static' ? pal.stat : pal.wire));
        m.quaternion.setFromUnitVectors(UP, dir); m.position.copy(tip).addScaledVector(dir, -al / 2); piece(kind, members, m); return al * .8;
      }

      /* neighbours: key to key along the row */
      direct.forEach(function (r) {
        var e = r.e, A = r.A, B = r.B, right = B.x > A.x, sx = right ? 1 : -1, xa = right ? A.x1 : A.x0, xb = right ? B.x0 : B.x1;
        var z = Z0 + (r.lane === 0 ? 0 : (r.lane % 2 ? 1 : -1) * .22 * Math.ceil(r.lane / 2)), inset = head(e.kind, V(xb, A.y, z), V(sx, 0, 0), [e]);
        run(e.kind, [V(xa, A.y, z), V(xb - sx * Math.min(inset, Math.abs(xb - xa) * .6), A.y, z)], [e]);
        if (e.kind !== 'static') knot(e.kind, V(xa, A.y, z), [e], 2.1);
        routeOf[e.index] = [V(xa, A.y, z), V((xa + xb) / 2, A.y, z), V(xb, A.y, z)];
      });

      /* where each tap leaves its key: ordered by which way its rail runs, so taps from one key do not cross */
      var tapsOf = {};
      netList.forEach(function (net) {
        var ids = Object.keys(net.taps), xs = ids.map(function (id) { return P[id].cx; }).sort(function (a, b) { return a - b; });
        net.mid = xs[(xs.length - 1) >> 1]; net.z = D / 2 + .3 + .07 * net.slot;
        ids.forEach(function (id) { (tapsOf[id] || (tapsOf[id] = [])).push(net.taps[id]); });
      });
      Object.keys(tapsOf).forEach(function (id) {
        var p = P[id], list = tapsOf[id].sort(function (a, b) { return (a.net.mid - p.cx) - (b.net.mid - p.cx) || a.net.slot - b.net.slot; });
        var m = list.length, step = Math.min(.24, (p.x1 - p.x0 - .4) / Math.max(1, m));
        list.forEach(function (tap, i) { tap.x = p.cx + (i - (m - 1) / 2) * step; });
      });
      netList.forEach(function (net) {
        var kind = net.kind, z = net.z, cross = net.t !== net.s;
        if (cross) { /* the riser stands where it keeps the rails shortest: at the middle tap */
          var all = []; net.edges.forEach(function (e) { all.push(net.taps[e.from].x, net.taps[e.to].x); }); all.sort(function (a, b) { return a - b; });
          net.x = all[(all.length - 1) >> 1];
        }
        /* taps: out of the key's front, over the edge of the tray, down to the rail */
        Object.keys(net.taps).forEach(function (id) {
          var tap = net.taps[id], p = tap.p, y = p.y, ry = railY(net, p.k), pts = [V(tap.x, y, p.zf), V(tap.x, y, z - RR)];
          for (var i = 1; i <= 6; i++) { var t = i / 6 * Math.PI / 2; pts.push(V(tap.x, y - RR * (1 - Math.cos(t)), z - RR + RR * Math.sin(t))); }
          pts.push(V(tap.x, ry, z)); tap.pts = pts; tap.ry = ry;
          var drawn = pts.slice();
          if (tap.into.length) drawn[0] = V(tap.x, y, p.zf + head(kind, pts[0], V(0, 0, -1), tap.into));
          else if (kind !== 'static') knot(kind, pts[0], tap.edges, 2.1);
          run(kind, drawn, tap.edges); knot(kind, pts[pts.length - 1], tap.edges);
          see(tap.x, ry - .1, z);
        });
        /* rails: one under each tray, cut at every junction so each length knows what flows through it */
        (cross ? [net.s, net.t] : [net.s]).forEach(function (k) {
          var ry = railY(net, k), spans = [], cuts = cross ? [net.x] : [];
          net.edges.forEach(function (e) {
            var a = cross ? net.taps[P[e.from].k === k ? e.from : e.to].x : net.taps[e.from].x, b = cross ? net.x : net.taps[e.to].x;
            spans.push({ e: e, lo: Math.min(a, b), hi: Math.max(a, b) }); cuts.push(a, b);
          });
          cuts = cuts.sort(function (a, b) { return a - b; }).filter(function (x, i, list) { return !i || x - list[i - 1] > .001; });
          for (var i = 0; i + 1 < cuts.length; i++) {
            var x0 = cuts[i], x1 = cuts[i + 1];
            run(kind, [V(x0, ry, z), V(x1, ry, z)], spans.filter(function (q) { return q.lo <= x0 + .001 && q.hi >= x1 - .001; }).map(function (q) { return q.e; }));
          }
        });
        if (cross) {
          var y0 = railY(net, net.s), y1 = railY(net, net.t);
          run(kind, [V(net.x, y0, z), V(net.x, y1, z)], net.edges); knot(kind, V(net.x, y0, z), net.edges); knot(kind, V(net.x, y1, z), net.edges);
        }
        /* the route of each link through the bus, for its flow beads */
        net.edges.forEach(function (e) {
          var A = net.taps[e.from], B = net.taps[e.to], pts = A.pts.slice();
          if (cross) pts.push(V(net.x, A.ry, z), V(net.x, B.ry, z));
          routeOf[e.index] = pts.concat(B.pts.slice().reverse()).filter(function (q, i, list) { return !i || q.distanceTo(list[i - 1]) > .001; });
        });
      });
      ctx.frame(seen);
      var regOf = {};
      model.edges.forEach(function (e) {
        regOf[e.index] = ctx.edge(e, [], { curve: new T.CatmullRomCurve3(routeOf[e.index], false, 'catmullrom', 0), bead: new T.Mesh(beadGeo, new T.MeshBasicMaterial({ color: pal.accent })), speed: 1.5 });
      });
      pieces.forEach(function (pc) { pc.regs = pc.members.map(function (e) { return regOf[e.index]; }); });

      /* focus is shown with the accent alone: parts out of focus lose it, wiring in focus gains it and the rest thins out */
      var cOn = new T.Color(pal.accent), cOff = new T.Color(pal.mute), sOn = new T.Color(pal.signal);
      ctx.tick(function () {
        var changed = false;
        regs.forEach(function (r) {
          if (r.e === r.seen) return; r.seen = r.e; changed = true;
          var t = U.clamp((r.e - DIM) / (1 - DIM), 0, 1);
          r.acc.forEach(function (m) { m.color.copy(cOff).lerp(cOn, t); });
          if (r.led) { r.led.color.copy(cOff).lerp(sOn, t); r.led.emissiveIntensity = pal.signalE * t; }
        });
        pieces.forEach(function (pc) {
          var hot = 0, e = 0; pc.regs.forEach(function (r) { hot = Math.max(hot, r.hot); e = Math.max(e, r.e); });
          if (hot === pc.hot && e === pc.e) return; pc.hot = hot; pc.e = e; changed = true;
          var o = Math.min(1, e * (1 + .5 * hot)), m = pc.mat;
          m.color.copy(pc.off).lerp(cOn, hot); m.opacity = o; if (m.transparent !== (o < .995)) { m.transparent = o < .995; m.needsUpdate = true; }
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
