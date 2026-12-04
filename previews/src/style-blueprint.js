/* Blueprint: a technical drawing lying on a drafting table. One sheet, seen in orthographic axonometric.
   Layers are bands across the sheet (surface at the back, foundation at the front) with a caption column
   down the left edge; parts are hidden-line solids; links are orthogonal runs in the gutters between bands.
   Systems outside the repo stand dashed in the right margin, the drafting convention for "by others". */
(function () {
  'use strict';
  var R3 = window.Repo3D, T = window.THREE, U = R3.util, h = R3.h;
  var MONO = 'ui-monospace,"SF Mono","JetBrains Mono",Menlo,Consolas,monospace';
  function mix(a, b, t) { return '#' + new T.Color(a).lerp(new T.Color(b), t).getHexString(); }
  function fmt(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); }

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
  function segments(flat, color, opacity) {
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(flat, 3));
    return new T.LineSegments(g, new T.LineBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false }));
  }
  function flatRect(x0, z0, x1, z1, y, color, opacity) {
    var m = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), new T.MeshBasicMaterial({ color: color, transparent: opacity < 1, opacity: opacity, depthWrite: opacity >= 1 }));
    m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); return m;
  }
  function loop(x0, z0, x1, z1, y) { return [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1, x0, y, z0]; }

  R3.style({
    id: 'blueprint', name: 'Blueprint', signature: 'dark', dim: .13, label: { gap: 6, full: 61 },
    camera: { ortho: true, az: -38, el: 41, margin: 1.02, minPolar: 12, maxPolar: 80 },
    palette: {
      dark: { sheet: '#113c6b', line: '#e9f1ff', fill: '#184a80', toneMix: .3, red: '#ff6a48', grid: .075, shadow: '#061a33', shadowA: .55 },
      light: { sheet: '#fcfdff', line: '#1c418f', fill: '#ffffff', toneMix: .2, red: '#e2442a', grid: .1, shadow: '#b9c3d4', shadowA: .5 }
    },
    css: [
      ':root{--r3-bg:#eceff4;--r3-stage:radial-gradient(120% 100% at 45% 40%,#f7f9fc 0%,#eceff4 60%,#dfe5ee 100%);',
      '--r3-ink:#1c418f;--r3-ink-2:#5a73a8;--r3-line:rgba(28,65,143,.26);--r3-panel:#fbfcfe;--r3-panel-line:rgba(28,65,143,.3);',
      '--r3-accent:#e2442a;--r3-accent-ink:#fff;--r3-call:#1c418f;--r3-data:#1c418f;--r3-static:rgba(28,65,143,.5);--r3-entry:#e2442a;',
      '--r3-label-bg:rgba(255,255,255,.93);--r3-label-line:rgba(28,65,143,.55);--r3-radius:0px;--r3-label-radius:0px;--r3-shadow:none;--r3-caps:.1em;',
      '--r3-font-display:' + MONO + ';--r3-font-body:' + MONO + ';--r3-font-mono:' + MONO + '}',
      ':root[data-theme="dark"]{color-scheme:dark;--r3-bg:#0b2748;--r3-stage:radial-gradient(120% 100% at 45% 40%,#113a6b 0%,#0c2c52 58%,#081f3c 100%);',
      '--r3-ink:#e9f1ff;--r3-ink-2:#a4bcdd;--r3-line:rgba(233,241,255,.24);--r3-panel:#0c2d54;--r3-panel-line:rgba(233,241,255,.28);',
      '--r3-accent:#ff6a48;--r3-accent-ink:#0a2343;--r3-call:#e9f1ff;--r3-data:#e9f1ff;--r3-static:rgba(233,241,255,.5);--r3-entry:#ff6a48;',
      '--r3-label-bg:rgba(13,48,90,.93);--r3-label-line:rgba(233,241,255,.5)}',
      'body{font-size:12.5px}',
      '.r3-brand h1{font:600 22px/1.1 ' + MONO + ';letter-spacing:.04em;text-transform:uppercase}',
      '.r3-brand p{font-size:12px}',
      '.r3-btn,.r3-seg button{font-size:11px;letter-spacing:.06em;text-transform:uppercase;padding:7px 11px}',
      '.r3-label{font:500 10px/1.3 ' + MONO + ';font-size:calc(10px * var(--r3-ls,1));letter-spacing:.06em;text-transform:uppercase;padding:.2em .6em .2em .5em;gap:.5em}',
      '.r3-label .r3-glyph{width:1.1em;height:1.1em}','.r3-label:not([style*="translate3d"]){visibility:hidden}',
      '.r3-label.has-entry::after{border-radius:0;width:.6em;height:.7em;clip-path:polygon(0 0,100% 50%,0 100%)}',
      '.r3-label.is-selected.has-entry::after{background:currentColor}',
      '.r3-overlay{counter-reset:bp}.r3-layer{counter-increment:bp;gap:2px}',
      '.r3-layer b{--r3-layer-size:10.5px}.r3-layer b::before{content:counter(bp,decimal-leading-zero) "  ";opacity:.55}',
      '.r3-layer i{--r3-hint-size:10px;opacity:.8}',
      '.r3-legend{font-size:10.5px;letter-spacing:.05em;text-transform:uppercase}.r3-legend em{text-transform:none;letter-spacing:0}',
      '.r3-inspector{gap:16px}.r3-inspector h2{font:600 16px/1.3 ' + MONO + ';letter-spacing:.03em;text-transform:uppercase}',
      '.r3-inspector p{font-size:12.5px;line-height:1.6}',
      '.r3-inspector h4{padding-bottom:6px;border-bottom:2px solid var(--r3-ink);color:var(--r3-ink)}',
      '.r3-inspector section{gap:0}.r3-inspector section>h2,.r3-inspector section>p,.r3-inspector section>.r3-chips,.r3-inspector section>.r3-langs{margin-top:8px}',
      '.r3-list li:first-child{border-top:0}.r3-row{font-size:12px}.r3-stats b{font-size:15px}',
      '.r3-cta{font-size:12px}.r3-tour h3{font:600 14px/1.3 ' + MONO + ';letter-spacing:.03em;text-transform:uppercase}.r3-tour p{font-size:12px;line-height:1.55}',
      '.r3-styletag{display:none}',
      '.r3-deco::before{content:"";position:absolute;inset:9px;border:1px solid var(--r3-line)}',
      '.bp-title{position:absolute;right:9px;bottom:9px;width:292px;display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--r3-ink);background:var(--r3-label-bg);color:var(--r3-ink)}',
      '.bp-cell{padding:5px 8px 6px;border-left:1px solid var(--r3-panel-line);border-top:1px solid var(--r3-panel-line);min-width:0}',
      '.bp-cell small{display:block;font:500 8.5px/1.2 ' + MONO + ';letter-spacing:.12em;text-transform:uppercase;color:var(--r3-ink-2)}',
      '.bp-cell b{display:block;font:600 12px/1.3 ' + MONO + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.bp-wide{grid-column:span 3}.bp-full{grid-column:span 4}.bp-big b{font-size:15px;letter-spacing:.04em;text-transform:uppercase}',
      '.bp-foot{font:500 9px/1.2 ' + MONO + ';letter-spacing:.12em;text-transform:uppercase;color:var(--r3-ink-2);display:flex;justify-content:space-between}',
      '@media (max-width:880px){.bp-title,.r3-deco::before{display:none}}'
    ].join(''),

    layerInk: function (layer, ctx) { return ctx.pal.line; },

    decorate: function (deco, ctx) {
      var r = ctx.model.repo;
      var cell = function (k, v, cls) { return h('div', { 'class': 'bp-cell' + (cls ? ' ' + cls : '') }, h('small', { text: k }), h('b', { text: v })); };
      deco.append(h('div', { 'class': 'bp-title', 'aria-hidden': 'true' },
        cell('Project', r.name, 'bp-wide bp-big'), cell('Rev', r.revision),
        cell('Drawing', 'System architecture', 'bp-full'),
        cell('Files', fmt(r.stats.files)), cell('Lines', fmt(r.stats.loc)), cell('Scale', 'NTS'), cell('Sheet', '1 / 1'),
        h('div', { 'class': 'bp-cell bp-full bp-foot' }, h('span', { text: 'repo3d · Blueprint' }), h('span', { text: 'Dashed = by others' }))));
    },

    build: function (ctx) {
      var pal = ctx.pal, model = ctx.model, scene = ctx.scene, L = model.layers, nL = L.length;
      var tone = mix(pal.fill, pal.line, pal.toneMix);
      var PITCH = 2.2, BD = 2.75, CAPW = 2.6, LY = .04, PAD = .13, SIZE = 1.18;
      var z0 = -nL * BD / 2, bandZ = function (k) { return z0 + (k + .5) * BD; };
      var gutZ = function (g) { return g === 0 ? z0 + .26 : g === nL ? z0 + nL * BD - .26 : z0 + g * BD; };

      /* ---- rows: order each band so parts stand under what they talk to */
      var P = {}, maxN = 1;
      L.forEach(function (layer, k) {
        maxN = Math.max(maxN, layer.nodes.length);
        layer.nodes.forEach(function (nd, i) { P[nd.id] = { k: k, x: (i - (layer.nodes.length - 1) / 2) * PITCH }; });
      });
      var rowHalf = (maxN - 1) * PITCH / 2, halfW = rowHalf + 1.55;
      for (var sweep = 0; sweep < 6; sweep++) {
        (sweep % 2 ? L.slice().reverse() : L).forEach(function (layer) {
          var ns = layer.nodes, n = ns.length;
          var want = ns.map(function (nd) {
            var sum = 0, c = 0;
            model.adj[nd.id].forEach(function (e) {
              var o = e.from === nd.id ? e.b : e.a;
              if (o.isExternal) { sum += halfW + 1.4; c++; } else if (P[o.id].k !== layer.index) { sum += P[o.id].x; c++; }
            });
            return c ? sum / c : P[nd.id].x;
          });
          var order = ns.map(function (_, i) { return i; }).sort(function (a, b) { return want[a] - want[b] || a - b; });
          var mean = want.reduce(function (s, w) { return s + w; }, 0) / Math.max(1, n), slack = rowHalf - (n - 1) * PITCH / 2;
          var shift = U.clamp(mean, -slack, slack);
          order.forEach(function (idx, slot) { P[ns[idx].id].x = (slot - (n - 1) / 2) * PITCH + shift; });
        });
      }
      var extCount = {}, extMax = 0;
      model.externals.forEach(function (x) {
        var k = x.layerIndex, i = extCount[k] || 0; extCount[k] = i + 1; extMax = Math.max(extMax, i + 1);
        P[x.id] = { k: k, x: halfW + 1.3 + i * 1.65, ext: true };
      });

      /* ---- the sheet and its furniture */
      var SX0 = -halfW - CAPW, SX1 = halfW, SZ0 = z0 - .5, SZ1 = z0 + nL * BD + .5, IN = .2;
      scene.add(flatRect(SX0 + .16, SZ0 + .16, SX1 + .16, SZ1 + .16, -.012, pal.shadow, pal.shadowA));
      scene.add(flatRect(SX0, SZ0, SX1, SZ1, 0, pal.sheet, 1));
      scene.add(U.line2(loop(SX0, SZ0, SX1, SZ1, .003), pal.line, 1, .6));
      scene.add(U.line2(loop(SX0 + IN, SZ0 + IN, SX1 - IN, SZ1 - IN, .003), pal.line, 2, 1));
      scene.add(U.line2([-halfW, .003, SZ0 + IN, -halfW, .003, SZ1 - IN], pal.line, 1.2, .9));
      var grid = [], ticks = [], gx, gz;
      for (gx = Math.ceil(-halfW + .5); gx <= halfW - IN - .3; gx++) grid.push(gx, .002, SZ0 + IN, gx, .002, SZ1 - IN);
      for (gz = Math.ceil(SZ0 + IN + .3); gz <= SZ1 - IN - .3; gz++) grid.push(-halfW, .002, gz, SX1 - IN, .002, gz);
      scene.add(segments(grid, pal.line, pal.grid));
      for (gx = Math.ceil(SX0 * 2) / 2; gx <= SX1; gx += .5) { var tl = gx % 1 === 0 ? IN : IN * .5; ticks.push(gx, .003, SZ0, gx, .003, SZ0 + tl, gx, .003, SZ1, gx, .003, SZ1 - tl); }
      for (gz = Math.ceil(SZ0 * 2) / 2; gz <= SZ1; gz += .5) { var tz = gz % 1 === 0 ? IN : IN * .5; ticks.push(SX0, .003, gz, SX0 + tz, .003, gz, SX1, .003, gz, SX1 - tz, .003, gz); }
      scene.add(segments(ticks, pal.line, .7));
      for (var g = 1; g < nL; g++) scene.add(U.line2([SX0 + IN, .003, z0 + g * BD, SX1 - IN, .003, z0 + g * BD], pal.line, 1, .42, [.22, .16]));
      var reg = [];
      [[SX0 - .5, SZ0 - .5], [SX1 + .5, SZ0 - .5], [SX0 - .5, SZ1 + .5], [SX1 + .5, SZ1 + .5]].forEach(function (c) {
        reg.push(c[0] - .24, 0, c[1], c[0] + .24, 0, c[1], c[0], 0, c[1] - .24, c[0], 0, c[1] + .24);
        var ring = U.line2(U.arc(.13, 0, 0, Math.PI * 2, 28), pal.line, 1, .55); ring.position.set(c[0], 0, c[1]); scene.add(ring);
      });
      scene.add(segments(reg, pal.line, .55));
      L.forEach(function (layer, k) { ctx.layer(layer, new T.Vector3(SX0 + IN + .22, 0, bandZ(k)), 'left'); });
      ctx.frame(new T.Box3(new T.Vector3(SX0 - .75, 0, SZ0 - .75), new T.Vector3(SX1 + Math.max(.75, extMax * 1.65 + .9), 1.3, SZ1 + .75)));

      /* ---- parts: hidden-line solids on a drawn footprint */
      function hull(geo) { /* a hair-thick back-face shell gives round bodies their silhouette line */
        var gg = geo.clone(), p = gg.attributes.position, nr = gg.attributes.normal, t = .016;
        for (var i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + nr.getX(i) * t, p.getY(i) + nr.getY(i) * t, p.getZ(i) + nr.getZ(i) * t);
        return new T.Mesh(gg, new T.MeshBasicMaterial({ color: pal.line, side: T.BackSide, transparent: true }));
      }
      function stand(n) {
        var p = P[n.id], ghost = n.isExternal, zc = bandZ(p.k);
        var mk = function (toneName, geo) {
          var torus = geo.type === 'TorusGeometry', round = torus || (geo.type === 'CylinderGeometry' && geo.parameters.radialSegments > 8);
          var eg = new T.EdgesGeometry(geo, torus ? 60 : 24);
          if (ghost) {
            var ls = new T.LineSegments(eg, new T.LineDashedMaterial({ color: pal.line, dashSize: .15, gapSize: .09, transparent: true, opacity: .72 }));
            ls.computeLineDistances(); return ls;
          }
          /* every material starts transparent: the opaque shader variant would ignore the engine's fade */
          var mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ color: toneName === 'accent' ? tone : pal.fill, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
          mesh.add(new T.LineSegments(eg, new T.LineBasicMaterial({ color: pal.line, transparent: true })));
          if (round) mesh.add(hull(geo));
          return mesh;
        };
        var body = R3.sculpt(n.role, mk); body.scale.setScalar(n.scale * SIZE);
        var bb = new T.Box3().setFromObject(body);
        var lx0 = bb.min.x - PAD, lx1 = bb.max.x + PAD, lz0 = bb.min.z - PAD, lz1 = bb.max.z + PAD;
        p.z = zc; p.x0 = p.x + lx0; p.x1 = p.x + lx1; p.cx = (p.x0 + p.x1) / 2; p.zb = zc + lz0; p.zf = zc + lz1; p.top = bb.max.y;
        var grp = new T.Group(); grp.position.set(p.x, 0, zc); grp.add(body);
        if (!ghost) grp.add(flatRect(lx0, lz0, lx1, lz1, .004, pal.line, .07));
        grp.add(U.line2(loop(lx0, lz0, lx1, lz1, .006), pal.line, 1, ghost ? .7 : .62, ghost ? [.13, .1] : null));
        if (n.hasEntry) { /* entry flag: a redline pointer at the back-left corner of the footprint */
          var tg = new T.BufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute([lx0 - .34, .008, lz0 - .03, lx0 - .34, .008, lz0 + .29, lx0 - .06, .008, lz0 + .13], 3));
          grp.add(new T.Mesh(tg, new T.MeshBasicMaterial({ color: pal.red, side: T.DoubleSide, transparent: true })));
        }
        ctx.node(n, grp, { top: p.top + .05, radius: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2, height: Math.max(.35, p.top) });
      }
      model.nodes.forEach(stand); model.externals.forEach(stand);

      /* ---- links: plan each route, hand out ports and gutter lanes, then draw */
      var ports = {}, bandParts = L.map(function () { return []; }), load = [], pairSeen = {};
      Object.keys(P).forEach(function (id) { ports[id] = { f: [], b: [] }; bandParts[P[id].k].push(P[id]); });
      var routes = model.edges.map(function (e) {
        var A = P[e.from], B = P[e.to], r = { e: e, A: A, B: B };
        if (A.k === B.k) {
          var lo = Math.min(A.x, B.x), hi = Math.max(A.x, B.x);
          if (!bandParts[A.k].some(function (q) { return q.x > lo + .01 && q.x < hi - .01; })) {
            var key = [e.from, e.to].sort().join('|'); r.direct = true; r.lane = pairSeen[key] || 0; pairSeen[key] = r.lane + 1; return r;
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
          var m = list.length, span = Math.min(.2, (p.x1 - p.x0 - .34) / Math.max(1, m));
          list.forEach(function (pt, i) { var px = p.cx + (i - (m - 1) / 2) * span; if (pt.end === 'a') pt.r.ax = px; else pt.r.bx = px; });
        });
      });
      var gut = [], usedCh = []; for (var gi = 0; gi <= nL; gi++) gut.push([]);
      routes.forEach(function (r) {
        if (r.direct) return;
        if (r.g1 === r.g2) { r.run1 = { x0: r.ax, x1: r.bx }; gut[r.g1].push(r.run1); return; }
        /* crossing more than one band: find a clear channel between the parts in the way */
        var ka = Math.min(r.A.k, r.B.k) + 1, kb = Math.max(r.A.k, r.B.k) - 1, cands = [r.bx, r.ax], k;
        for (k = ka; k <= kb; k++) {
          var row = bandParts[k].filter(function (q) { return !q.ext; }).sort(function (a, b) { return a.x - b.x; });
          row.forEach(function (q, i) { if (i) cands.push((row[i - 1].x1 + q.x0) / 2); });
          if (row.length) cands.push(row[0].x0 - .5, row[row.length - 1].x1 + .5);
        }
        var clear = function (x) { for (var kk = ka; kk <= kb; kk++) if (bandParts[kk].some(function (q) { return x > q.x0 - .2 && x < q.x1 + .2; })) return false; return true; };
        var best = null, bestCost = Infinity;
        cands.forEach(function (c) { if (!clear(c)) return; var cost = Math.abs(c - r.ax) + Math.abs(c - r.bx); if (cost < bestCost - 1e-6) { bestCost = cost; best = c; } });
        if (best == null) best = r.bx;
        while (usedCh.some(function (u) { return Math.abs(u - best) < .14; })) best += .16;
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
        var nl = Math.max(1, ends.length), step = Math.min(.2, 1.0 / nl), edge = gIdx === 0 || gIdx === nL;
        /* interior gutters share their centre with the dashed band rule, so lanes straddle it */
        runs.forEach(function (run) { run.z = gutZ(gIdx) + (run.lane - (nl - 1) / 2) * step + (!edge && nl % 2 ? step / 2 : 0); });
      });

      var beadGeo = new T.BoxGeometry(.1, .014, .1), dotGeo = new T.CircleGeometry(.048, 14);
      routes.forEach(function (r) {
        var e = r.e, A = r.A, B = r.B, pts;
        if (r.direct) {
          var right = B.x > A.x, zo = A.z + (r.lane === 0 ? 0 : (r.lane % 2 ? 1 : -1) * .2 * Math.ceil(r.lane / 2));
          pts = [[right ? A.x1 : A.x0, zo], [right ? B.x0 : B.x1, zo]];
        } else {
          pts = [[r.ax, r.sa === 'f' ? A.zf : A.zb], [r.ax, r.run1.z]];
          if (r.run2) pts.push([r.xc, r.run1.z], [r.xc, r.run2.z], [r.bx, r.run2.z]); else pts.push([r.bx, r.run1.z]);
          pts.push([r.bx, r.sb === 'f' ? B.zf : B.zb]);
        }
        pts = pts.filter(function (q, i) { return !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > .02; });
        var isStatic = e.kind === 'static', n = pts.length, end = pts[n - 1], prev = pts[n - 2];
        var dx = end[0] - prev[0], dz = end[1] - prev[1], dl = Math.hypot(dx, dz) || 1, al = isStatic ? .17 : .25, aw = isStatic ? .12 : .18;
        dx /= dl; dz /= dl;
        var start = pts[0], tip = end.slice();
        pts[n - 1] = [end[0] - dx * Math.min(al * .8, dl * .6), end[1] - dz * Math.min(al * .8, dl * .6)];
        var path = fillet(pts, .16), flat = [], v3 = [];
        path.forEach(function (q, i) {
          if (i) { var a = path[i - 1], len = Math.hypot(q[0] - a[0], q[1] - a[1]), cuts = Math.floor(len / .45);
            for (var c = 1; c <= cuts; c++) v3.push(new T.Vector3(a[0] + (q[0] - a[0]) * c / (cuts + 1), LY, a[1] + (q[1] - a[1]) * c / (cuts + 1))); }
          flat.push(q[0], LY, q[1]); v3.push(new T.Vector3(q[0], LY, q[1]));
        });
        var ln = U.line2(flat, pal.line, e.kind === 'call' ? 2.3 : e.kind === 'data' ? 1.7 : 1, isStatic ? .5 : .96, e.kind === 'data' ? [.17, .11] : null);
        var hg = new T.BufferGeometry(); hg.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, -aw / 2, 0, -al, aw / 2, 0, -al], 3));
        var head = new T.Mesh(hg, new T.MeshBasicMaterial({ color: pal.line, side: T.DoubleSide, transparent: true, opacity: isStatic ? .6 : 1 }));
        head.position.set(tip[0], LY, tip[1]); head.rotation.y = Math.atan2(dx, dz);
        var dot = new T.Mesh(dotGeo, new T.MeshBasicMaterial({ color: pal.line, transparent: true, opacity: isStatic ? .55 : 1 }));
        dot.rotation.x = -Math.PI / 2; dot.position.set(start[0], LY, start[1]);
        ctx.edge(e, [ln, head, dot], { curve: new T.CatmullRomCurve3(v3, false, 'catmullrom', 0), bead: new T.Mesh(beadGeo, new T.MeshBasicMaterial({ color: pal.line })), speed: 1.35 });
      });
    },

    /* redline pick-up: corner brackets around the footprint */
    marker: function (ctx) {
      var g = new T.Group(), s = 1.34, a = .46, y = .02;
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (c) {
        g.add(U.line2([c[0] * (s - a), y, c[1] * s, c[0] * s, y, c[1] * s, c[0] * s, y, c[1] * (s - a)], ctx.pal.red, 2.6, 1));
      });
      g.add(U.line2(loop(-s, -s, s, s, y), ctx.pal.red, 1, .45, [.12, .1]));
      return g;
    }
  });
})();
