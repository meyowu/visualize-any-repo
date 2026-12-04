/* Atelier: an architect's maquette. Layers are glass floor discs in a tower; parts are matte ceramic
   solids with drafted ink edges; links run outside the rims like risers. Calm, editorial, light-first. */
(function () {
  'use strict';
  var R3 = window.Repo3D, T = window.THREE, TAU = Math.PI * 2;

  R3.style({
    id: 'atelier', name: 'Atelier', signature: 'light', dim: .13, label: { full: 62 },
    camera: { fov: 26, az: -27, el: 19, margin: 1.0, depth: .2, maxPolar: 96 },
    palette: {
      light: { ink: '#2b3038', ceramic: '#f8f5ee', call: '#2f55d4', data: '#1f8a84', stat: '#8f897c', entry: '#d98a1f', accent: '#2f55d4',
        glass: .13, shadow: .2, sky: '#ffffff', ground: '#d9d2c4', hemi: 1.9, sun: 1.5, edge: .8,
        hues: ['#35507a', '#3f7d75', '#b08326', '#a8553d', '#6f4a73', '#66763a'] },
      dark: { ink: '#dbe6fa', ceramic: '#1c2534', call: '#7ea2ff', data: '#5fd0c5', stat: '#66728c', entry: '#f0b24a', accent: '#7ea2ff',
        glass: .16, shadow: 0, sky: '#9db4e0', ground: '#0a0e16', hemi: 1.5, sun: 1.3, edge: .9,
        hues: ['#8fb0e6', '#7fd1c3', '#e3bd68', '#ef9a7c', '#c59bd0', '#b6c77a'] }
    },
    css: [
      ':root{--r3-bg:#f3efe7;--r3-stage:radial-gradient(120% 95% at 50% 36%,#faf7f1 0%,#f3efe7 52%,#e7e0d3 100%);',
      '--r3-ink:#2b3038;--r3-ink-2:#6b7079;--r3-line:rgba(43,48,56,.17);--r3-panel:#fbf9f4;',
      '--r3-accent:#2f55d4;--r3-accent-ink:#fff;--r3-call:#2f55d4;--r3-data:#1f8a84;--r3-static:#8f897c;--r3-entry:#d98a1f;',
      '--r3-label-bg:rgba(251,249,244,.94);--r3-radius:7px;',
      '--r3-font-display:"Iowan Old Style","Palatino Linotype",Palatino,Charter,"Bitstream Charter",Georgia,serif;',
      '--r3-font-body:"Avenir Next","Segoe UI",system-ui,-apple-system,"Helvetica Neue",sans-serif}',
      ':root[data-theme="dark"]{color-scheme:dark;--r3-bg:#0d121b;--r3-stage:radial-gradient(120% 95% at 50% 34%,#151d2b 0%,#0d121b 58%,#080b12 100%);',
      '--r3-ink:#dbe6fa;--r3-ink-2:#8f9cb5;--r3-line:rgba(219,230,250,.17);--r3-panel:#111823;',
      '--r3-accent:#7ea2ff;--r3-accent-ink:#0b1020;--r3-call:#7ea2ff;--r3-data:#5fd0c5;--r3-static:#66728c;--r3-entry:#f0b24a;',
      '--r3-label-bg:rgba(17,24,35,.92)}',
      '.r3-brand h1{font-weight:500;font-size:30px;font-style:italic}',
      '.r3-label{--r3-label-size:11.5px;padding:.17em .7em .17em .52em;box-shadow:0 1px 0 rgba(0,0,0,.03),0 4px 14px rgba(20,24,32,.07)}',
      '.r3-layer b{letter-spacing:.14em}'
    ].join(''),

    layerInk: function (layer, ctx) { return ctx.pal.hues[layer.index % ctx.pal.hues.length]; },

    build: function (ctx) {
      var pal = ctx.pal, model = ctx.model, scene = ctx.scene, L = model.layers;
      scene.add(new T.HemisphereLight(pal.sky, pal.ground, pal.hemi));
      var sun = new T.DirectionalLight('#ffffff', pal.sun); sun.position.set(-5, 9, 7); scene.add(sun);

      /* ---- where everything stands */
      var place = {}, R = [], Y = [], GAP = 2.15;
      var foot = function (n) { return .56 * n.scale; };
      L.forEach(function (layer) {
        var ns = layer.nodes, n = ns.length;
        var want = ns.map(function (nd) {
          var sx = 0, sz = 0, c = 0;
          model.adj[nd.id].forEach(function (e) { var o = e.from === nd.id ? e.b : e.a, p = place[o.id]; if (p && p.rho > .01) { sx += Math.cos(p.ang); sz += Math.sin(p.ang); c++; } });
          return c ? Math.atan2(sz, sx) : null;
        });
        var order = ns.map(function (_, i) { return i; }).sort(function (a, b) {
          var wa = want[a] == null ? (a / n) * TAU - Math.PI : want[a], wb = want[b] == null ? (b / n) * TAU - Math.PI : want[b]; return wa - wb || a - b;
        });
        var circ = 0, maxFoot = 0; ns.forEach(function (nd) { circ += 2 * foot(nd) + 1.0; maxFoot = Math.max(maxFoot, foot(nd)); });
        var rho = n <= 1 ? 0 : Math.max(n === 2 ? 1.05 : 1.3, circ / TAU), step = TAU / Math.max(1, n);
        /* rotate the ring so parts sit near what they talk to in the layers already placed */
        var best = Math.PI / 2 - step * (n - 1) / 2, bestCost = Infinity;
        if (want.some(function (w) { return w != null; })) for (var q = 0; q < 72; q++) {
          var phi = q / 72 * TAU, cost = 0;
          order.forEach(function (idx, slot) { if (want[idx] == null) return; var d = Math.atan2(Math.sin(phi + slot * step - want[idx]), Math.cos(phi + slot * step - want[idx])); cost += d * d; });
          if (cost < bestCost - 1e-9) { bestCost = cost; best = phi; }
        }
        order.forEach(function (idx, slot) {
          var nd = ns[idx], ang = best + slot * step;
          place[nd.id] = { ang: ang, rho: rho, x: rho * Math.cos(ang), z: rho * Math.sin(ang), layer: layer.index, r: foot(nd) };
        });
        R.push(Math.max(2.0, rho + maxFoot + .78));
      });
      var Rmax = Math.max(3.25, Math.max.apply(null, R)); R = R.map(function (r) { return r + (Rmax - r) * .6; });
      L.forEach(function (layer, k) {
        var n = layer.nodes.length, maxFoot = 0; layer.nodes.forEach(function (nd) { maxFoot = Math.max(maxFoot, foot(nd)); });
        var rho = n <= 1 ? 0 : (R[k] - maxFoot - .72) * (n === 2 ? .62 : 1);
        layer.nodes.forEach(function (nd) { var q = place[nd.id]; q.rho = rho; q.x = rho * Math.cos(q.ang); q.z = rho * Math.sin(q.ang); });
      });
      L.forEach(function (layer, k) { Y[k] = (L.length - 1 - k) * GAP; });
      /* outside systems dock on a small pad just beyond the rim of the layer they serve */
      L.forEach(function (layer) {
        var xs = layer.externals.map(function (x) {
          var p = x.anchorTo && place[x.anchorTo.id], ang = p ? (p.rho > .01 ? p.ang : Math.PI * .5) : 0;
          return { x: x, ang: ang };
        }).sort(function (a, b) { return a.ang - b.ang; });
        var minSep = 2 * Math.asin(Math.min(1, .82 / (R[layer.index] + .62)));
        for (var pass = 0; pass < 4; pass++) for (var i = 1; i < xs.length; i++) if (xs[i].ang - xs[i - 1].ang < minSep) xs[i].ang = xs[i - 1].ang + minSep;
        xs.forEach(function (o) {
          var rho = R[layer.index] + .62;
          place[o.x.id] = { ang: o.ang, rho: rho, x: rho * Math.cos(o.ang), z: rho * Math.sin(o.ang), layer: layer.index, r: .5, ext: true };
        });
      });

      /* ---- drawing helpers */
      function circlePts(r, y, a0, a1, seg) { var out = []; for (var i = 0; i <= seg; i++) { var a = a0 + (a1 - a0) * i / seg; out.push(r * Math.cos(a), y, r * Math.sin(a)); } return out; }
      function line2(flat, color, width, opacity, dash) {
        var g = new T.LineGeometry(); g.setPositions(flat);
        var m = new T.LineMaterial({ color: color, linewidth: width, transparent: true, opacity: opacity, dashed: !!dash, dashSize: dash ? dash[0] : 1, gapSize: dash ? dash[1] : 0, depthWrite: false });
        var l = new T.Line2(g, m); if (dash) l.computeLineDistances(); return l;
      }
      var blob = (function () {
        var c = document.createElement('canvas'); c.width = c.height = 128; var g = c.getContext('2d');
        var grd = g.createRadialGradient(64, 64, 6, 64, 64, 62); grd.addColorStop(0, 'rgba(30,26,20,1)'); grd.addColorStop(.55, 'rgba(30,26,20,.42)'); grd.addColorStop(1, 'rgba(30,26,20,0)');
        g.fillStyle = grd; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c);
      })();

      /* ---- glass floors */
      L.forEach(function (layer, k) {
        var hue = pal.hues[k % pal.hues.length], y = Y[k], r = R[k], g = new T.Group(); g.position.y = y;
        var top = new T.Mesh(new T.CircleGeometry(r, 120), new T.MeshBasicMaterial({ color: hue, transparent: true, opacity: pal.glass, side: T.DoubleSide, depthWrite: false }));
        top.rotation.x = -Math.PI / 2; g.add(top);
        var wall = new T.Mesh(new T.CylinderGeometry(r, r, .06, 120, 1, true), new T.MeshBasicMaterial({ color: hue, transparent: true, opacity: pal.glass * 2.6, side: T.DoubleSide, depthWrite: false }));
        wall.position.y = -.03; g.add(wall);
        g.add(line2(circlePts(r, 0, 0, TAU, 160), hue, 1.7, .95));
        g.add(line2(circlePts(r, -.06, 0, TAU, 160), hue, 1, .45));
        g.add(line2(circlePts(r - .17, .002, 0, TAU, 160), hue, 1, .34));
        g.add(line2(circlePts(r * .46, .002, 0, TAU, 120), pal.ink, 1, .12, [.09, .09]));
        var ticks = [];
        for (var i = 0; i < 72; i++) { var a = i / 72 * TAU, len = i % 18 === 0 ? .2 : i % 6 === 0 ? .11 : .055, r0 = r - .17; ticks.push(r0 * Math.cos(a), .002, r0 * Math.sin(a), (r0 - len) * Math.cos(a), .002, (r0 - len) * Math.sin(a)); }
        var tg = new T.BufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute(ticks, 3));
        g.add(new T.LineSegments(tg, new T.LineBasicMaterial({ color: hue, transparent: true, opacity: .5, depthWrite: false })));
        scene.add(g);
        var off = r + (layer.externals.length ? 1.5 : .42), c = new T.Vector3(0, y, 0), right = new T.Vector3();
        ctx.layer(layer, function (cam) { right.setFromMatrixColumn(cam.matrixWorld, 0); return c.clone().addScaledVector(right, -off); }, 'right');
        ctx.frame(new T.Box3(new T.Vector3(-r - .2, y - .1, -r - .2), new T.Vector3(r + .2, y + .1, r + .2)));
      });
      /* datum: one plumb axis and a dial under the tower */
      var yBase = -1.05, axis = line2([0, Y[0] + 1.5, 0, 0, yBase, 0], pal.ink, 1, .2, [.07, .09]); scene.add(axis);
      scene.add(line2(circlePts(Rmax * .62, yBase, 0, TAU, 120), pal.ink, 1.1, .32));
      scene.add(line2(circlePts(Rmax * .62 + .12, yBase, 0, TAU, 120), pal.ink, 1, .14));
      var dial = [];
      for (var d = 0; d < 36; d++) { var da = d / 36 * TAU, r1 = Rmax * .62, dl = d % 9 === 0 ? .26 : .1; dial.push(r1 * Math.cos(da), yBase, r1 * Math.sin(da), (r1 - dl) * Math.cos(da), yBase, (r1 - dl) * Math.sin(da)); }
      var dg = new T.BufferGeometry(); dg.setAttribute('position', new T.Float32BufferAttribute(dial, 3));
      scene.add(new T.LineSegments(dg, new T.LineBasicMaterial({ color: pal.ink, transparent: true, opacity: .34 })));
      ctx.frame(new T.Box3(new T.Vector3(-1, yBase, -1), new T.Vector3(1, yBase, 1)));

      /* ---- parts */
      function seat(n) {
        var p = place[n.id], hue = pal.hues[p.layer % pal.hues.length], y = Y[p.layer], ghost = n.isExternal;
        var mk = function (tone, geo) {
          var faceted = geo.type === 'CylinderGeometry' && geo.parameters.radialSegments <= 8;
          var mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color: tone === 'accent' ? hue : pal.ceramic, roughness: .94, metalness: 0, flatShading: faceted,
            transparent: ghost, opacity: ghost ? .2 : 1, depthWrite: !ghost, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
          mesh.add(new T.LineSegments(new T.EdgesGeometry(geo, 24), new T.LineBasicMaterial({ color: ghost ? hue : pal.ink, transparent: true, opacity: ghost ? .62 : pal.edge })));
          return mesh;
        };
        var body = R3.sculpt(n.role, mk); body.scale.setScalar(n.scale);
        /* face the solid outward so screens and consoles read from outside the tower */
        body.rotation.y = Math.PI / 2 - (p.rho > .01 ? p.ang : Math.PI / 2);
        var g = new T.Group(); g.position.set(p.x, y, p.z); g.add(body);
        var top = body.userData.top * n.scale, rad = body.userData.radius * n.scale;
        p.top = top; p.r = rad; p.y = y;
        if (pal.shadow) {
          var sh = new T.Mesh(new T.CircleGeometry(rad * 1.5, 40), new T.MeshBasicMaterial({ map: blob, transparent: true, opacity: ghost ? pal.shadow * .4 : pal.shadow, depthWrite: false }));
          sh.rotation.x = -Math.PI / 2; sh.position.y = .006; g.add(sh);
        }
        g.add(line2(circlePts(rad * 1.16, .008, 0, TAU, 64), hue, 1.1, ghost ? .8 : .55, ghost ? [.08, .07] : null));
        if (ghost) { /* portal cradle: two crossed arches, never below the floor */
          var arch = circlePts(rad * 1.16, 0, 0, Math.PI, 40), a1 = [], a2 = [];
          for (var i = 0; i < arch.length; i += 3) { a1.push(arch[i], arch[i + 2] + .008, 0); a2.push(0, arch[i + 2] + .008, arch[i]); }
          g.add(line2(a1, hue, 1, .5, [.08, .07])); g.add(line2(a2, hue, 1, .5, [.08, .07]));
          top = Math.max(top, rad * 1.16);
        }
        if (n.hasEntry) { /* entry mark: an amber double ring on the floor; nothing floats over the part */
          g.add(line2(circlePts(rad * 1.3, .01, 0, TAU, 64), pal.entry, 2.2, 1));
          g.add(line2(circlePts(rad * 1.42, .01, 0, TAU, 64), pal.entry, 1, .55));
        }
        ctx.node(n, g, { top: top + .06, radius: rad, height: top });
      }
      model.nodes.forEach(seat); model.externals.forEach(seat);

      /* ---- links: on one floor they arc over the glass; between floors they drop as risers through a grommet */
      var beadGeo = new T.SphereGeometry(.05, 12, 10), UP = new T.Vector3(0, 1, 0);
      var pairSeen = {};
      model.edges.forEach(function (e) {
        var A = place[e.from], B = place[e.to], pts, rings = [];
        var key = [e.from, e.to].sort().join('|'), lane = pairSeen[key] || 0; pairSeen[key] = lane + 1;
        var flatDir = new T.Vector3(B.x - A.x, 0, B.z - A.z), dist = flatDir.length();
        if (dist > 1e-3) flatDir.multiplyScalar(1 / dist); else flatDir.set(Math.cos(A.ang), 0, Math.sin(A.ang));
        var side = new T.Vector3(-flatDir.z, 0, flatDir.x);
        if (A.layer === B.layer) {
          var p0 = new T.Vector3(A.x, A.y + A.top * .62, A.z).addScaledVector(flatDir, A.r * .8), p3 = new T.Vector3(B.x, B.y + B.top * .62, B.z).addScaledVector(flatDir, -B.r * .92);
          var mid = p0.clone().lerp(p3, .5); mid.y = Math.max(p0.y, p3.y) + .32 + dist * .09; mid.addScaledVector(side, lane * .5);
          pts = new T.QuadraticBezierCurve3(p0, mid, p3).getPoints(40);
        } else {
          var down = A.layer < B.layer, skip = Math.abs(A.layer - B.layer) - 1;
          var q0 = down ? new T.Vector3(A.x, A.y, A.z).addScaledVector(flatDir, A.r * .35) : new T.Vector3(A.x, A.y + A.top + .03, A.z);
          var q3 = down ? new T.Vector3(B.x, B.y + B.top + .1, B.z) : new T.Vector3(B.x, B.y - .012, B.z).addScaledVector(flatDir, -B.r * .35);
          q0.addScaledVector(side, lane * .16); q3.addScaledVector(side, lane * .16);
          var dy = Math.abs(q3.y - q0.y) * .48, sgn = down ? -1 : 1;
          var c1 = q0.clone().addScaledVector(UP, sgn * dy), c2 = q3.clone().addScaledVector(UP, -sgn * dy);
          if (skip > 0 || dist < .6) { /* long drops bow away from the axis so they clear the floors between */
            var out = new T.Vector3((q0.x + q3.x) / 2, 0, (q0.z + q3.z) / 2); if (out.length() < .2) out.copy(side); out.normalize();
            c1.addScaledVector(out, .55 + .35 * skip); c2.addScaledVector(out, .55 + .35 * skip);
          }
          pts = new T.CubicBezierCurve3(q0, c1, c2, q3).getPoints(56);
          rings.push(down ? q0 : q3);
          for (var i = 1; i < pts.length; i++) for (var k = Math.min(A.layer, B.layer) + 1; k < Math.max(A.layer, B.layer); k++) {
            var ya = pts[i - 1].y - Y[k], yb = pts[i].y - Y[k];
            if (ya * yb < 0) { var hit = pts[i - 1].clone().lerp(pts[i], ya / (ya - yb)); if (Math.hypot(hit.x, hit.z) < R[k] - .05) rings.push(hit); }
          }
        }
        var curve = new T.CatmullRomCurve3(pts, false, 'centripetal');
        var flat = []; pts.forEach(function (pt) { flat.push(pt.x, pt.y, pt.z); });
        var isStatic = e.kind === 'static', color = e.kind === 'call' ? pal.call : e.kind === 'data' ? pal.data : pal.stat;
        var objs = [line2(flat, color, isStatic ? 1.15 : 2.1, isStatic ? .62 : .94, e.kind === 'data' ? [.15, .1] : null)];
        var end = pts[pts.length - 1], tan = end.clone().sub(pts[pts.length - 2]).normalize();
        var head = new T.Mesh(new T.ConeGeometry(isStatic ? .045 : .064, isStatic ? .13 : .18, 16), new T.MeshBasicMaterial({ color: color, transparent: true, opacity: isStatic ? .75 : 1 }));
        head.quaternion.setFromUnitVectors(UP, tan); head.position.copy(end).addScaledVector(tan, -.07); objs.push(head);
        rings.forEach(function (c) {
          var ring = line2(circlePts(.085, 0, 0, TAU, 28), color, 1.2, isStatic ? .6 : .9); ring.position.set(c.x, c.y + .004, c.z); objs.push(ring);
        });
        ctx.edge(e, objs, { curve: curve, bead: new T.Mesh(beadGeo, new T.MeshBasicMaterial({ color: color })), speed: 1.15 });
      });
    },

    marker: function (ctx) {
      var g = new T.Group(), pts = [];
      for (var i = 0; i <= 72; i++) { var a = i / 72 * Math.PI * 2; pts.push(1.42 * Math.cos(a), .014, 1.42 * Math.sin(a)); }
      var geo = new T.LineGeometry(); geo.setPositions(pts);
      g.add(new T.Line2(geo, new T.LineMaterial({ color: ctx.pal.accent, linewidth: 2.4, transparent: true, opacity: .95, depthWrite: false })));
      var fill = new T.Mesh(new T.CircleGeometry(1.42, 48), new T.MeshBasicMaterial({ color: ctx.pal.accent, transparent: true, opacity: .1, depthWrite: false }));
      fill.rotation.x = -Math.PI / 2; fill.position.y = .012; g.add(fill);
      return g;
    }
  });
})();
