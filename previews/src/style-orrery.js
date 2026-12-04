/* Orrery: a brass astronomical instrument. Layers are concentric rings engraved on one plate, the
   foundation innermost, so dependencies point inward. Parts are small enamel pieces on stems; links
   are arcs that rise over the plate. An index arm carries the ring names. Dark-first, no glow. */
(function () {
  'use strict';
  var R3 = window.Repo3D, T = window.THREE, U = R3.util, TAU = Math.PI * 2;
  var SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Charter,"Bitstream Charter",Georgia,serif';
  var angd = function (a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); };

  /* a quiet, repeatable dusting of stars for the dark stage */
  function seeded(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var STARS = (function () {
    var rnd = seeded(1543), out = [];
    for (var i = 0; i < 46; i++) {
      var x = (rnd() * 100).toFixed(2), y = (rnd() * 100).toFixed(2), s = rnd() < .16 ? 1.4 : .9, a = (.16 + rnd() * .4).toFixed(2), c = rnd() < .3 ? '190,206,255' : '240,230,205';
      out.push('radial-gradient(' + s + 'px ' + s + 'px at ' + x + '% ' + y + '%,rgba(' + c + ',' + a + ') 55%,transparent 100%)');
    }
    return out.join(',');
  })();

  /* one piece per role, foot at the local origin; `mk(tone, geometry)` decides enamel or brass */
  function form(role, mk) {
    var g = new T.Group();
    function add(tone, geo, x, y, z, rx, ry, rz, parent) { var m = mk(tone, geo); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); (parent || g).add(m); return m; }
    var cyl = function (rt, rb, hh, seg) { return new T.CylinderGeometry(rt, rb, hh, seg); };
    var box = function (w, hh, d) { return new T.BoxGeometry(w, hh, d); };
    switch (role) {
      case 'interface': { /* sighting vane */
        add('brass', box(.36, .06, .22), 0, .03, 0);
        var v = new T.Group(); v.position.set(0, .41, 0); v.rotation.x = -.2; g.add(v);
        add('enamel', box(.94, .62, .06), 0, 0, 0, 0, 0, 0, v);
        add('enamel', box(.76, .44, .02), 0, 0, .036, 0, 0, 0, v);
        break;
      }
      case 'service': { /* hexagonal drum with a finial */
        add('enamel', cyl(.42, .42, .5, 6), 0, .25, 0, 0, Math.PI / 6);
        add('brass', cyl(.31, .31, .06, 6), 0, .53, 0, 0, Math.PI / 6);
        add('brass', new T.ConeGeometry(.1, .18, 6), 0, .65, 0);
        break;
      }
      case 'library': { /* obelisk */
        add('brass', box(.62, .06, .62), 0, .03, 0);
        add('enamel', cyl(.3, .36, .5, 4), 0, .31, 0, 0, Math.PI / 4);
        add('enamel', new T.ConeGeometry(.3, .3, 4), 0, .71, 0, 0, Math.PI / 4);
        break;
      }
      case 'contract': { /* long crystal */
        add('brass', cyl(.2, .24, .05, 8), 0, .025, 0);
        var o = add('enamel', new T.OctahedronGeometry(.36, 0), 0, .6, 0, 0, Math.PI / 4); o.scale.set(1, 1.5, 1);
        break;
      }
      case 'pipeline': { /* spyglass tube on a fork */
        add('brass', box(.12, .2, .12), 0, .1, 0);
        add('enamel', cyl(.17, .17, .96, 20), 0, .33, 0, 0, 0, Math.PI / 2);
        add('brass', cyl(.23, .23, .07, 20), -.34, .33, 0, 0, 0, Math.PI / 2);
        add('brass', cyl(.23, .23, .07, 20), .34, .33, 0, 0, 0, Math.PI / 2);
        break;
      }
      case 'storage': { /* stacked weights */
        [0, 1, 2].forEach(function (i) { add('enamel', cyl(.42 - i * .04, .42 - i * .04, .14, 32), 0, .07 + i * .17, 0); });
        add('brass', cyl(.1, .1, .08, 12), 0, .52, 0);
        break;
      }
      case 'tooling': { /* cog on an axle */
        add('brass', cyl(.08, .08, .4, 8), 0, .2, 0);
        add('enamel', cyl(.34, .34, .16, 8), 0, .3, 0, 0, Math.PI / 8);
        for (var i = 0; i < 8; i++) { var a = i / 8 * TAU; add('enamel', box(.15, .16, .13), Math.cos(a) * .4, .3, Math.sin(a) * .4, 0, -a, 0); }
        break;
      }
      default: { /* platform: stepped plinth */
        add('enamel', cyl(.4, .52, .18, 4), 0, .09, 0, 0, Math.PI / 4);
        add('enamel', cyl(.26, .36, .16, 4), 0, .26, 0, 0, Math.PI / 4);
        add('brass', box(.44, .05, .44), 0, .365, 0);
      }
    }
    var bb = new T.Box3().setFromObject(g);
    g.userData.top = bb.max.y; g.userData.radius = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2;
    return g;
  }

  R3.style({
    id: 'orrery', name: 'Orrery', signature: 'dark', dim: .12,
    camera: { fov: 16, az: -18, el: 38, margin: .88, depth: .1, maxPolar: 86 },
    label: { gap: 6, full: 48 },
    palette: {
      dark: { plate: '#0f1730', limb: '#8f7537', limbTick: '#141a30', band: '#b8924a', bandOp: .3, ring: '#a88a4c', ringOp: .62, brass: '#c9a45c', brassHi: '#ecd08a', body: '#b3904a',
        edge: '#ecd49a', edgeOp: .8, call: '#ffe3a3', data: '#9fc4f0', stat: '#6c7390', entry: '#fff0c2', accent: '#ffe3a3', spoke: .09,
        hues: ['#3f66c0', '#2e978a', '#b64f62', '#7d62bd', '#aab2c8', '#5a9a52'], inks: ['#a3baf5', '#84d6c9', '#f2a0ae', '#c3aef4', '#dfe4f0', '#aadba3'],
        sky: '#dfe6ff', ground: '#1a2038', hemi: 2.0, sun: 1.9, sunColor: '#fff0d4' },
      light: { plate: '#f9f4e7', limb: '#dccfb0', limbTick: '#6b5335', band: '#b89a62', bandOp: .26, ring: '#7d6646', ringOp: .6, brass: '#6b5335', brassHi: '#3f2f1c', body: '#c6a565',
        edge: '#3f2f1c', edgeOp: .78, call: '#3f2d1a', data: '#2d5d8c', stat: '#a3977f', entry: '#b07a12', accent: '#7a1f2b', spoke: .12,
        hues: ['#3557a3', '#237e71', '#9b3349', '#6249a0', '#838899', '#44793e'], inks: ['#2f4f95', '#1f6f64', '#8a2b40', '#553e90', '#5d6272', '#386a33'],
        sky: '#ffffff', ground: '#d6c9ab', hemi: 2.2, sun: 1.5, sunColor: '#fff6e6' }
    },
    css: [
      ':root{--r3-bg:#efe7d4;--r3-stage:radial-gradient(120% 100% at 50% 44%,#f8f2e3 0%,#efe7d4 55%,#e1d5ba 100%);',
      '--r3-ink:#33291c;--r3-ink-2:#7a6a53;--r3-line:rgba(92,70,44,.3);--r3-panel:#f5efe0;',
      '--r3-accent:#7a1f2b;--r3-accent-ink:#fbf5e6;--r3-call:#3f2d1a;--r3-data:#2d5d8c;--r3-static:#a3977f;--r3-entry:#b07a12;',
      '--r3-label-bg:rgba(249,244,231,.9);--r3-label-line:rgba(92,70,44,.5);--r3-label-radius:1px;--r3-radius:2px;--r3-caps:.16em;',
      '--r3-font-display:' + SERIF + ';--r3-font-body:' + SERIF + '}',
      ':root[data-theme="dark"]{color-scheme:dark;--r3-bg:#0a0f1e;--r3-stage:' + STARS + ',radial-gradient(120% 100% at 50% 44%,#141c38 0%,#0a0f1e 56%,#05070e 100%);',
      '--r3-ink:#ece3cc;--r3-ink-2:#a69c85;--r3-line:rgba(201,164,92,.3);--r3-panel:#0c1224;',
      '--r3-accent:#ffe3a3;--r3-accent-ink:#0a0f1e;--r3-call:#ffe3a3;--r3-data:#9fc4f0;--r3-static:#6c7390;--r3-entry:#fff0c2;',
      '--r3-label-bg:rgba(10,15,30,.84);--r3-label-line:rgba(201,164,92,.55)}',
      '.r3-brand h1{font-style:italic;font-weight:500;font-size:32px}',
      '.r3-label{border:0;border-bottom:1px solid var(--r3-label-line);font:italic 500 12.5px/1.3 var(--r3-font-display);font-size:calc(12.5px * var(--r3-ls,1));padding:.08em .56em .16em .4em}',
      '.r3-label.is-hot{border-bottom-color:var(--r3-accent)}',
      '.r3-layer--left{margin-left:13px;padding:2px 8px 3px 7px;background:var(--r3-label-bg);border-left:2px solid var(--r3-layer-ink)}',
      '.r3-layer b{--r3-layer-size:10px}',
      '.r3-layer i{font:italic 400 11.5px/1.25 var(--r3-font-display);font-size:calc(11.5px * var(--r3-cs,1))}',
      '.r3-seg button,.r3-btn{font-size:13px}',
      '.r3-inspector h2{font-weight:500}',
      '.r3-styletag{font:italic 400 12px/1.2 var(--r3-font-display)}'
    ].join(''),

    layerInk: function (layer, ctx) { return ctx.pal.inks[layer.index % ctx.pal.inks.length]; },

    build: function (ctx) {
      var pal = ctx.pal, model = ctx.model, scene = ctx.scene, L = model.layers, K = L.length, cam = this.camera;
      scene.add(new T.HemisphereLight(pal.sky, pal.ground, pal.hemi));
      var sun = new T.DirectionalLight(pal.sunColor, pal.sun); sun.position.set(-7, 12, 6); scene.add(sun);

      /* ---- geometry of the plate: surface layer outermost, foundation innermost */
      var dr = K <= 4 ? 1.95 : K === 5 ? 1.72 : 1.55, r0 = 1.75, rr = [], prev = 0;
      var foot = function (n) { return .5 * n.scale * 1.1; };
      for (var jj = 0; jj < K; jj++) { /* a crowded layer widens its own ring, and every ring outside it follows */
        var lay = L[K - 1 - jj], girth = 0; lay.nodes.forEach(function (nd) { girth += 2 * foot(nd) + .9; });
        prev = rr[lay.index] = Math.max(jj === 0 ? r0 : prev + dr, girth / TAU);
      }
      var ringR = function (k) { return rr[k]; };
      var rOuter = ringR(0), rExt = rOuter + 1.6, Rp = rExt + 1.1;

      /* the default view, used to keep parts out from under the ring captions */
      var az = U.rad(cam.az), sinEl = Math.sin(U.rad(cam.el)), cosEl = Math.cos(U.rad(cam.el));
      var RX = Math.cos(az), RZ = -Math.sin(az), DX = Math.sin(az), DZ = Math.cos(az);
      var scr = function (x, z) { return [x * RX + z * RZ, (x * DX + z * DZ) * sinEl]; };
      var beta = U.rad(43), armX = Math.cos(beta) * RX + Math.sin(beta) * DX, armZ = Math.cos(beta) * RZ + Math.sin(beta) * DZ, armAng = Math.atan2(armZ, armX);
      var ppu = 900 / (2 * Rp);
      var caps = L.map(function (layer) {
        var r = ringR(layer.index), p = scr(r * armX, r * armZ), w = (Math.max(layer.label.length * 8.6, (layer.hint || '').length * 5.6) + 24) / ppu;
        return [p[0] - .3, p[1] - 17 / ppu, p[0] + w, p[1] + 17 / ppu];
      });
      var clash = function (x, z, half, top) {
        var p = scr(x, z), b = [p[0] - half, p[1] - top * cosEl - 24 / ppu, p[0] + half, p[1] + .22], c = 0;
        caps.forEach(function (q) { if (b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]) c++; });
        return c;
      };

      /* ---- bearings: ring by ring from the centre, each part turned toward what it already talks to */
      var place = {};
      var pref = Math.atan2(-RZ * .55 - DZ * .8, -RX * .55 - DX * .8);
      for (var j = 0; j < K; j++) {
        (function (layer) {
          var ns = layer.nodes, n = ns.length, r = ringR(layer.index); if (!n) return;
          var want = ns.map(function (nd) {
            var sx = 0, sz = 0, c = 0;
            model.adj[nd.id].forEach(function (e) { var o = e.from === nd.id ? e.b : e.a, p = place[o.id]; if (p) { sx += Math.cos(p.ang); sz += Math.sin(p.ang); c++; } });
            return c && Math.hypot(sx, sz) > .2 ? Math.atan2(sz, sx) : null;
          });
          var key = function (i) { return want[i] == null ? (i / n) * TAU - Math.PI : want[i]; };
          var order = ns.map(function (_, i) { return i; }).sort(function (a, b) { return key(a) - key(b) || a - b; });
          var step = Math.min(TAU / n, U.rad(100)), best = pref, bestCost = Infinity;
          for (var q = 0; q < 180; q++) {
            var phi = q / 180 * TAU, cost = .02 * Math.pow(angd(phi, pref), 2);
            order.forEach(function (idx, slot) {
              var a = phi + (slot - (n - 1) / 2) * step;
              if (want[idx] != null) { var d = angd(a, want[idx]); cost += d * d; }
              cost += 30 * clash(r * Math.cos(a), r * Math.sin(a), foot(ns[idx]) + .45, 1.25);
            });
            if (cost < bestCost - 1e-9) { bestCost = cost; best = phi; }
          }
          order.forEach(function (idx, slot) {
            var a = best + (slot - (n - 1) / 2) * step;
            place[ns[idx].id] = { ang: a, rho: r, x: r * Math.cos(a), z: r * Math.sin(a), layer: layer.index };
          });
        })(L[K - 1 - j]);
      }
      /* outside systems ride the dashed outer orbit, at the bearing of what they serve */
      var xs = model.externals.map(function (x) { var p = x.anchorTo && place[x.anchorTo.id]; return { x: x, ang: p ? p.ang : pref }; }).sort(function (a, b) { return a.ang - b.ang; });
      var minSep = 2 * Math.asin(Math.min(1, 1.25 / rExt));
      for (var pass = 0; pass < 4; pass++) for (var i = 1; i < xs.length; i++) if (xs[i].ang - xs[i - 1].ang < minSep) xs[i].ang = xs[i - 1].ang + minSep;
      xs.forEach(function (o) {
        for (var t = 0; t < 40 && clash(rExt * Math.cos(o.ang), rExt * Math.sin(o.ang), .95, 1.1); t++) o.ang -= .07;
        place[o.x.id] = { ang: o.ang, rho: rExt, x: rExt * Math.cos(o.ang), z: rExt * Math.sin(o.ang), layer: o.x.layerIndex, ext: true };
      });

      /* ---- drawing helpers */
      function flat(geo, color, opacity, y) {
        var m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: color, transparent: opacity < 1, opacity: opacity, depthWrite: opacity >= 1, side: T.DoubleSide }));
        m.rotation.x = -Math.PI / 2; m.position.y = y; return m;
      }
      function ticks(r, count, y, lenAt, color, opacity) {
        var a = [];
        for (var i = 0; i < count; i++) { var t = i / count * TAU, len = lenAt(i), c = Math.cos(t), s = Math.sin(t); a.push(r * c, y, r * s, (r + len) * c, y, (r + len) * s); }
        var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(a, 3));
        return new T.LineSegments(g, new T.LineBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false }));
      }
      function segs(a, color, opacity) {
        var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(a, 3));
        return new T.LineSegments(g, new T.LineBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false }));
      }

      /* ---- the plate, its raised limb and degree scale */
      scene.add(flat(new T.CircleGeometry(Rp, 180), pal.plate, 1, -.004));
      var wall = new T.Mesh(new T.CylinderGeometry(Rp, Rp, .5, 180, 1, true), new T.MeshBasicMaterial({ color: pal.limb, side: T.DoubleSide }));
      wall.position.y = -.09; scene.add(wall);
      scene.add(U.line2(U.arc(Rp, .16, 0, TAU, 220), pal.brassHi, 1.6, .95));
      scene.add(U.line2(U.arc(Rp, -.34, 0, TAU, 220), pal.brass, 1, .5));
      var wt = [];
      for (var w = 0; w < 180; w++) { var wa = w / 180 * TAU, wr = Rp + .006, y0 = w % 5 === 0 ? -.3 : -.02; wt.push(wr * Math.cos(wa), y0, wr * Math.sin(wa), wr * Math.cos(wa), .13, wr * Math.sin(wa)); }
      scene.add(segs(wt, pal.limbTick, .55));
      scene.add(U.line2(U.arc(Rp - .36, .016, 0, TAU, 220), pal.brass, 1, .55));
      scene.add(ticks(Rp - .36, 180, .016, function (i) { return i % 15 === 0 ? .27 : i % 5 === 0 ? .17 : .08; }, pal.brass, .5));
      scene.add(U.line2(U.arc(rExt, .018, 0, TAU, 220), pal.brass, 1.1, .6, [.17, .15]));
      var sp = [];
      for (var q = 0; q < 24; q++) { var qa = q / 24 * TAU, q0 = q % 6 === 0 ? .62 : r0 + .2; sp.push(q0 * Math.cos(qa), .014, q0 * Math.sin(qa), (rOuter + .32) * Math.cos(qa), .014, (rOuter + .32) * Math.sin(qa)); }
      scene.add(segs(sp, pal.brass, pal.spoke));

      /* ---- one engraved ring per layer, with an enamel inlay in the layer's hue */
      L.forEach(function (layer) {
        var r = ringR(layer.index), ink = pal.inks[layer.index % pal.inks.length], m = Math.max(2, Math.round(r * 1.15));
        scene.add(flat(new T.RingGeometry(r - .065, r + .065, 180), pal.band, pal.bandOp, .015));
        scene.add(U.line2(U.arc(r + .065, .018, 0, TAU, 200), pal.ring, 1, pal.ringOp));
        scene.add(U.line2(U.arc(r - .065, .018, 0, TAU, 200), pal.ring, 1, pal.ringOp * .7));
        scene.add(U.line2(U.arc(r - .16, .018, 0, TAU, 200), ink, 1.3, .62));
        scene.add(ticks(r + .065, 12 * m, .018, function (i) { return i % m === 0 ? .14 : .06; }, pal.ring, .4));
        ctx.layer(layer, new T.Vector3(r * armX, .03, r * armZ), 'left');
      });

      /* ---- the index arm: a ruled alidade from the hub, with a lozenge where it crosses each ring */
      var rA = .62, rB = rOuter + .78, px = -armZ * .075, pz = armX * .075;
      var edge = function (sgn) { return [armX * rA + sgn * px, .024, armZ * rA + sgn * pz, armX * rB + sgn * px, .024, armZ * rB + sgn * pz, armX * (rB + .34), .024, armZ * (rB + .34)]; };
      scene.add(U.line2(edge(1), pal.brass, 1, .7)); scene.add(U.line2(edge(-1), pal.brass, 1, .7));
      var armFill = new T.Group(); armFill.rotation.y = -armAng;
      var strip = flat(new T.PlaneGeometry(rB - rA, .15), pal.band, pal.bandOp * .9, .02); strip.position.x = (rA + rB) / 2; armFill.add(strip); scene.add(armFill);
      var rule = [];
      for (var d = rA + .2, c = 0; d < rB - .05; d += .2, c++) { var hw = c % 5 === 0 ? 1 : .5; rule.push(armX * d + px * hw, .026, armZ * d + pz * hw, armX * d - px * hw, .026, armZ * d - pz * hw); }
      scene.add(segs(rule, pal.brass, .5));
      L.forEach(function (layer) {
        var r = ringR(layer.index), loz = flat(new T.CircleGeometry(.14, 4), pal.inks[layer.index % pal.inks.length], 1, .03);
        loz.position.set(r * armX, .03, r * armZ); loz.rotation.z = armAng; loz.material.depthWrite = false; scene.add(loz);
      });

      /* ---- hub: a boss carrying a small armillary */
      var hubMat = new T.MeshStandardMaterial({ color: pal.body, roughness: .5, metalness: 0 });
      var boss = new T.Mesh(new T.CylinderGeometry(.34, .42, .1, 40), hubMat); boss.position.y = .05; scene.add(boss);
      boss.add(new T.LineSegments(new T.EdgesGeometry(boss.geometry, 24), new T.LineBasicMaterial({ color: pal.edge, transparent: true, opacity: pal.edgeOp })));
      scene.add(U.line2([0, .1, 0, 0, 1.42, 0], pal.brassHi, 1.2, .9));
      [[0, 0, 1.5], [Math.PI / 2, 0, 1.1], [Math.PI / 2, Math.PI / 2, 1.1], [U.rad(23.4), 0, 1.1]].forEach(function (h) {
        var hoop = U.line2(U.arc(.5, 0, 0, TAU, 56), pal.brassHi, h[2], .85); hoop.position.y = .8; hoop.rotation.set(h[0], 0, h[1]); scene.add(hoop);
      });
      var tip = new T.Mesh(new T.ConeGeometry(.045, .14, 8), new T.MeshBasicMaterial({ color: pal.brassHi })); tip.position.y = 1.47; scene.add(tip);
      ctx.frame(new T.Box3(new T.Vector3(-Rp, -.27 * Rp, -Rp), new T.Vector3(Rp, .2, Rp)));

      /* ---- parts */
      function seat(n) {
        var p = place[n.id], hue = pal.hues[p.layer % pal.hues.length], ink = pal.inks[p.layer % pal.inks.length], ghost = n.isExternal;
        /* faces are flagged transparent from the start so the engine can fade them later without a shader rebuild */
        var mk = function (tone, geo) {
          var faceted = (geo.type === 'CylinderGeometry' || geo.type === 'ConeGeometry') && geo.parameters.radialSegments <= 8;
          var mesh = new T.Mesh(geo, ghost
            ? new T.MeshBasicMaterial({ color: pal.plate, transparent: true, opacity: .45, depthWrite: false })
            : new T.MeshStandardMaterial({ color: tone === 'enamel' ? hue : pal.body, roughness: tone === 'enamel' ? .6 : .45, metalness: 0, flatShading: faceted, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
          var ls = new T.LineSegments(new T.EdgesGeometry(geo, 24), ghost
            ? new T.LineDashedMaterial({ color: ink, dashSize: .05, gapSize: .035, transparent: true, opacity: .95 })
            : new T.LineBasicMaterial({ color: pal.edge, transparent: true, opacity: pal.edgeOp }));
          if (ghost) ls.computeLineDistances();
          mesh.add(ls); return mesh;
        };
        var s = n.scale * 1.1, H = .3, g = new T.Group(); g.position.set(p.x, 0, p.z);
        var collar = mk('brass', new T.CylinderGeometry(.2, .26, .05, 24)); collar.position.y = .045; g.add(collar);
        var stem = mk('brass', new T.CylinderGeometry(.035, .035, H, 6)); stem.position.y = H / 2 + .04; g.add(stem);
        var body = form(n.role, mk); body.scale.setScalar(s); body.position.y = H + .04; body.rotation.y = Math.PI / 2 - p.ang; g.add(body);
        var top = H + .04 + body.userData.top * s, rad = Math.max(.38, body.userData.radius * s);
        p.top = top; p.r = rad;
        g.add(U.line2(U.arc(rad * 1.12, .03, 0, TAU, 56), ghost ? ink : pal.brass, 1, ghost ? .7 : .5, ghost ? [.07, .06] : null));
        if (n.hasEntry) { /* entry mark: a bright ring at the foot and an index pointer on the outer side */
          g.add(U.line2(U.arc(rad * 1.3, .034, 0, TAU, 56), pal.entry, 1.7, 1));
          var ptr = new T.Mesh(new T.ConeGeometry(.085, .26, 4), new T.MeshBasicMaterial({ color: pal.entry }));
          var out = new T.Vector3(Math.cos(p.ang), 0, Math.sin(p.ang));
          ptr.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), out.clone().negate()); ptr.position.copy(out).multiplyScalar(rad * 1.3 + .24).setY(.06); ptr.scale.z = .35; g.add(ptr);
        }
        ctx.node(n, g, { top: top + .08, radius: rad, height: top });
      }
      model.nodes.forEach(seat); model.externals.forEach(seat);

      /* ---- links: arcs over the plate, higher the farther they travel, curling the same way round */
      var beadGeo = new T.OctahedronGeometry(.06, 0), UP = new T.Vector3(0, 1, 0), seen = {};
      model.edges.forEach(function (e) {
        var A = place[e.from], B = place[e.to], pairKey = [e.from, e.to].sort().join('|'), lane = seen[pairKey] || 0; seen[pairKey] = lane + 1;
        var dir = new T.Vector3(B.x - A.x, 0, B.z - A.z), dist = dir.length(); dir.multiplyScalar(1 / Math.max(dist, 1e-3));
        var side = new T.Vector3(-dir.z, 0, dir.x);
        var p0 = new T.Vector3(A.x, A.top * .74, A.z).addScaledVector(dir, A.r * .5);
        var p3 = new T.Vector3(B.x, B.top + .16, B.z).addScaledVector(dir, -B.r * .12);
        var mid = p0.clone().lerp(p3, .5); mid.y = Math.max(p0.y, p3.y) + .75 + dist * .3; mid.addScaledVector(side, dist * .09 + lane * .7);
        var pts = new T.QuadraticBezierCurve3(p0, mid, p3).getPoints(48), curve = new T.CatmullRomCurve3(pts, false, 'centripetal');
        var arr = []; pts.forEach(function (pt) { arr.push(pt.x, pt.y, pt.z); });
        var isStatic = e.kind === 'static', color = e.kind === 'call' ? pal.call : e.kind === 'data' ? pal.data : pal.stat;
        var ln = U.line2(arr, color, isStatic ? 1.1 : 2.3, isStatic ? .62 : .97, e.kind === 'data' ? [.17, .12] : null);
        var end = pts[pts.length - 1], tan = end.clone().sub(pts[pts.length - 2]).normalize();
        var head = new T.Mesh(new T.ConeGeometry(isStatic ? .045 : .062, isStatic ? .14 : .19, 12), new T.MeshBasicMaterial({ color: color, transparent: true, opacity: isStatic ? .75 : 1 }));
        head.quaternion.setFromUnitVectors(UP, tan); head.position.copy(end).addScaledVector(tan, -.07);
        ctx.edge(e, [ln, head], { curve: curve, bead: new T.Mesh(beadGeo, new T.MeshBasicMaterial({ color: color })), speed: 1.3 });
      });
    },

    /* selection: an engraved reticle at the foot of the part */
    marker: function (ctx) {
      var g = new T.Group(), c = ctx.pal.accent, t = [];
      g.add(U.line2(U.arc(1.5, .04, 0, TAU, 72), c, 2.2, 1));
      g.add(U.line2(U.arc(1.72, .04, 0, TAU, 72), c, 1, .7, [.14, .12]));
      for (var i = 0; i < 4; i++) { var a = i / 4 * TAU + Math.PI / 4; t.push(1.5 * Math.cos(a), .04, 1.5 * Math.sin(a), 2.05 * Math.cos(a), .04, 2.05 * Math.sin(a)); }
      var tg = new T.BufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute(t, 3));
      g.add(new T.LineSegments(tg, new T.LineBasicMaterial({ color: c, transparent: true, opacity: .95, depthWrite: false })));
      var fill = new T.Mesh(new T.CircleGeometry(1.5, 48), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .1, depthWrite: false }));
      fill.rotation.x = -Math.PI / 2; fill.position.y = .036; g.add(fill);
      return g;
    }
  });
})();
