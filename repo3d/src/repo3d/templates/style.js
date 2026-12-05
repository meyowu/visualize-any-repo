/* repo3d style: Neumorph, a stack of soft trays wired with buses (PROMPT.md section 8).
   This file is the only one that knows the look: the tokens of both themes, the TUNING table, the solid for
   each role, the arrangement of layers in space and where wiring runs. It knows nothing about any
   particular repository.

   It has two halves that never mix:
   - plan(input) is a pure function from the parts and links in scope to plain data: tray spacing, row
     order, part positions, direct links, buses, slots, rails, risers, taps and each link's route. No three.js.
     The 3D view draws it; the flat view (front elevation, still to come) is meant to draw the very same data.
   - draw(ctx, plan) turns a plan into three.js objects and returns a handle the engine drives (focus,
     theme, flow, picking). Everything is moulded from one material in one colour; shape is read from a
     highlight on the side facing the light and a painted shadow on the other. */
(function () {
  'use strict';
  var R3 = window.Repo3D;

  /* ---------- the one table of constants. Lengths in scene units (two neighbouring parts are 2.35 apart),
     times in milliseconds, label sizes in CSS pixels. The engine reads its timings and label rules here too. */
  var TUNING = {
    stack: {
      pitch: 2.35, depth: 2.7, thick: .22, corner: .62, rimW: .26, rimH: .12, wellCorner: .34,
      floorReach: 1.1, enclose: .12, rowZ: -.14, sweeps: 6, extFirst: 1.25, extStep: 1.9, extWant: 1.4,
      gapBase: 2.05, gapPerRail: .15, captionOff: .5, probeClear: .5, probeRim: .35
    },
    parts: {
      pedestal: .23, sink: .1, pad: .14, unknownWeight: .5, entryRoom: .26, size: 1.28, scale0: .74, scale1: .46, extScale: .7,
      extPad: .2, ledR: .085, ledFlat: .55, ledInset: .2, baseRound: .1, haloGrow: .1, haloRound: .2,
      haloShift: .12, haloBlur: .3, haloMargin: .5, haloRes: 64, haloCorner: .16, ringWidth: 2.6, labelLift: .05
    },
    wiring: {
      linkY: .17, lane: .22, slot0: .3, slotStep: .07, rail0: .22, railStep: .15, turn: .22, turnSteps: 6,
      tapStep: .24, tapInset: .4, bore: { call: .023, data: .029, 'static': .012 }, borePer: .005, boreCap: 6,
      beadGrid: .13, beadEdge: .06, joint: 1.75, leave: 2.1, headInset: .8,
      head: { call: [.23, .08], data: [.23, .08], 'static': [.17, .055] }, staticCap: 12
    },
    focus: { fade: .07, ease: 11, settle: .003 },
    flow: { radius: .058, speed: 1.5, per: 3.2, max: 3, edge: 8 },
    camera: {
      projection: 'orthographic', az: -30, el: 30, secondAz: 0, secondEl: 10, minEl: 2, maxEl: 70, margin: 1.03,
      glide: 700, fitMaxScale: 1.2, minZoom: .2, maxZoom: 8, frameMinSpan: 6, near: .01, far: 600, distance: 120,
      damping: .09, rotateSpeed: .6, zoomSpeed: .7, padTop: 84, padBottom: 44, narrow: 880, maxPadTop: .45, maxPadBottom: .2,
      lightKey: 48, lightRim: 15, lightTurn: 45, lightDistance: 40, labelAllow: [.95, 1.3], captionAllow: [.5, 3.1]
    },
    labels: {
      gap: 7, size: 12, fullAt: 56, floor: .7, ceil: 1.2, step: .05, captionFloor: .8, far: .72, settle: 140,
      slots: [[0, 0], [0, -1.1], [-.5, .95], [.5, .95], [0, -2.2]], farSlots: 2, slotPadX: 22, slotPadY: 5,
      box: [3, 2], edge: 4, hoverSlop: 22, revealPx: 12, dim: .3, runSlop: 7
    },
    pixelRatioCap: 2
  };

  /* ---------- tokens (section 8.2). Every colour of the page and the scene comes from here. */
  var TOKENS = {
    light: {
      base: '#e4e8ee', ink: '#39445d', ink2: '#5a667e', accentChrome: '#3257c7', accent: '#3b63d9', mute: '#a7b0c2',
      wire: '#77849e', 'static': '#a3adc0', signal: '#f0824f', shadow: '#c3c8d1', highlight: '#ffffff'
    },
    dark: {
      base: '#2b2e35', ink: '#e1e6ef', ink2: '#a0a9bb', accentChrome: '#8fb0ff', accent: '#7da2ff', mute: '#59606f',
      wire: '#7c869a', 'static': '#555d6c', signal: '#ff9a6b', shadow: '#1c1e23', highlight: '#3a3e47'
    }
  };
  /* light and painted shadows (section 8.3): ambient + key sin 48 + rim sin 15 = 1, so a flat top renders as
     exactly the base colour and the page and every tray are one surface */
  var LIGHT = {
    light: { amb: .68, key: .26, rim: .50, signalE: .35, haloLt: '#ffffff', haloLtA: 1, haloDk: '#9aa4b6', haloDkA: .8 },
    dark: { amb: .56, key: .32, rim: .80, signalE: .6, haloLt: '#434852', haloLtA: .9, haloDk: '#121418', haloDkA: .85 }
  };
  var CSSVAR = { base: '--r3-base', ink: '--r3-ink', ink2: '--r3-ink-2', accentChrome: '--r3-accent', accent: '--r3-accent-scene',
    mute: '--r3-mute', wire: '--r3-wire', 'static': '--r3-static', signal: '--r3-signal', shadow: '--r3-shadow', highlight: '--r3-highlight' };
  var FONT = 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", "Arial Rounded MT Bold", "Segoe UI", system-ui, sans-serif';
  var MONO = 'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, "Liberation Mono", monospace';

  function cssText() {
    var block = function (t) { return Object.keys(CSSVAR).map(function (k) { return CSSVAR[k] + ':' + t[k]; }).join(';'); };
    return ':root{color-scheme:light;' + block(TOKENS.light) + ';--r3-font:' + FONT + ';--r3-mono:' + MONO + '}' +
      ':root[data-theme="dark"]{color-scheme:dark;' + block(TOKENS.dark) + '}';
  }

  /* role glyphs for the chrome, 16 by 16 */
  var GLYPH = {
    'interface': 'M2.5 3.5h11v7h-11z M5.5 13.5h5 M8 10.5v3',
    service: 'M8 1.8l5.4 3.1v6.2L8 14.2l-5.4-3.1V4.9z M8 6.2a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6z',
    library: 'M8 1.8l5.4 3.1v6.2L8 14.2l-5.4-3.1V4.9z M2.6 4.9L8 8l5.4-3.1 M8 8v6.2',
    contract: 'M8 1.5l4.5 6.5L8 14.5 3.5 8z M3.5 8h9',
    pipeline: 'M2.5 5h11v6h-11z M5.5 3.5v9 M10.5 3.5v9',
    storage: 'M3 4.5c0-1.4 2.2-2.5 5-2.5s5 1.1 5 2.5v7c0 1.4-2.2 2.5-5 2.5s-5-1.1-5-2.5z M3 4.5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5 M3 8c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5',
    tooling: 'M3 4.5l4 3.5-4 3.5 M8.5 12h4.5',
    platform: 'M2.5 3h11v3.5h-11z M2.5 9.5h11V13h-11z M5 4.75h.01 M5 11.25h.01'
  };
  /* the kinds of link as legend marks: a solid line, a beaded line, a thin line */
  var KINDMARK = { call: { width: 2.2, dash: null }, data: { width: 2.4, dash: '0.1 4.2', round: true }, 'static': { width: 1.2, dash: null } };

  /* Extents of each control at scale 1, foot at the origin, as measured from its geometry. Used only where
     three.js is absent (the flat view); with three.js every extent is measured from the solid itself and a
     test checks that the two agree. */
  var FOOTPRINT = {
    'interface': [-.5, .5, -.3, .3, .898], service: [-.44, .44, -.44, .44, .54], library: [-.47, .481, -.375, .375, .54],
    contract: [-.335, .335, -.3, .3, .835], pipeline: [-.59, .59, -.245, .245, .705], storage: [-.41, .41, -.41, .41, .63],
    tooling: [-.46, .46, -.29, .29, .423], platform: [-.52, .52, -.39, .39, .32]
  };

  /* ================================================================ the plan: pure data, no three.js */

  var V3 = function (x, y, z) { return [x, y, z]; };
  var clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  var rad = function (d) { return d * Math.PI / 180; };
  var KINDORDER = { call: 0, data: 1, 'static': 2 };

  function bore(kind, n) { var W = TUNING.wiring; return W.bore[kind] + W.borePer * Math.min(Math.max(0, n - 1), W.boreCap); }

  /* input: { layers: [{id}], parts: [{id, tray, role, weight, hasEntry, isExternal, children}], links:
     [{id, from, to, kind}], measure(role) -> {x0, x1, z0, z1, top} }. Parts are given in authored order. */
  function plan(input) {
    var S = TUNING.stack, PT = TUNING.parts, W = TUNING.wiring, C = TUNING.camera;
    var measure = input.measure || measureFallback;
    var nL = Math.max(1, input.layers.length), P = {}, own = [], ext = [];
    var rows = input.layers.map(function () { return []; });
    input.parts.forEach(function (p) {
      var m = measure(p.role), s = (p.isExternal ? PT.extScale : PT.scale0 + PT.scale1 * clamp(p.weight, 0, 1)) * PT.size;
      var q = P[p.id] = { id: p.id, tray: p.tray, role: p.role, isExternal: !!p.isExternal, hasEntry: !!p.hasEntry, scale: s,
        children: p.children || 0, x: 0, z: S.rowZ, bb: { x0: m.x0 * s, x1: m.x1 * s, z0: m.z0 * s, z1: m.z1 * s, top: m.top * s } };
      if (q.isExternal) ext.push(q); else { own.push(q); rows[q.tray].push(q); }
    });
    var adj = {};
    Object.keys(P).forEach(function (id) { adj[id] = []; });
    input.links.forEach(function (l) { if (P[l.from] && P[l.to]) { adj[l.from].push(l.to); adj[l.to].push(l.from); } });

    /* rows: order each tray so parts stand above and below what they talk to. Six alternating sweeps, each
       ordering a row by the mean position of what its parts link to on other trays (ties keep the authored
       order), then sliding the row toward that mean as far as the tray allows. */
    var maxN = Math.max(1, Math.max.apply(null, rows.map(function (r) { return r.length; })));
    var rowHalf = (maxN - 1) * S.pitch / 2, WX0 = rowHalf + S.floorReach;
    rows.forEach(function (r) { r.forEach(function (q, i) { q.x = (i - (r.length - 1) / 2) * S.pitch; }); });
    for (var sweep = 0; sweep < S.sweeps; sweep++) {
      var ks = rows.map(function (_, k) { return k; });
      if (sweep % 2) ks.reverse();
      ks.forEach(function (k) {
        var r = rows[k], n = r.length;
        if (!n) return;
        var want = r.map(function (q) {
          var sum = 0, c = 0;
          adj[q.id].forEach(function (oid) {
            var o = P[oid];
            if (o.isExternal) { sum += WX0 + S.extWant; c++; } else if (o.tray !== k) { sum += o.x; c++; }
          });
          return c ? sum / c : q.x;
        });
        var idx = r.map(function (_, i) { return i; }).sort(function (a, b) { return want[a] - want[b] || a - b; });
        var mean = want.reduce(function (s, w) { return s + w; }, 0) / n, slack = rowHalf - (n - 1) * S.pitch / 2;
        var shift = clamp(mean, -slack, slack);
        idx.forEach(function (i, slot) { r[i].x = (slot - (n - 1) / 2) * S.pitch + shift; });
      });
    }

    /* bases: a control on its own raised key, 0.14 wider than its footprint, with room for the indicator */
    own.forEach(function (q) {
      q.lx0 = q.bb.x0 - PT.pad - (q.hasEntry ? PT.entryRoom : 0); q.lx1 = q.bb.x1 + PT.pad;
      q.lz0 = q.bb.z0 - PT.pad; q.lz1 = q.bb.z1 + PT.pad;
    });
    /* every tray has the same width: the floor reaches 1.1 beyond the outermost centres of the widest row, or
       further if a large part with an indicator would otherwise touch the rim */
    var WX = WX0;
    own.forEach(function (q) { WX = Math.max(WX, -(q.x + q.lx0) + S.enclose, q.x + q.lx1 + S.enclose); });
    var X0 = -WX - S.rimW, X1 = WX + S.rimW;

    /* outside systems float on round bases beside the tray they serve: the one whose partner stands furthest
       right nearest the tray */
    var near = function (q) {
      var best = -1e3;
      adj[q.id].forEach(function (oid) { var o = P[oid]; if (!o.isExternal && o.tray === q.tray) best = Math.max(best, o.x); });
      return best;
    };
    var extCount = {};
    ext.slice().sort(function (a, b) { return near(b) - near(a); }).forEach(function (q) {
      var i = extCount[q.tray] || 0; extCount[q.tray] = i + 1;
      q.x = X1 + S.extFirst + i * S.extStep;
      var R = Math.max(q.bb.x1 - q.bb.x0, q.bb.z1 - q.bb.z0) / 2 + PT.extPad;
      q.lx0 = q.lz0 = -R; q.lx1 = q.lz1 = R; q.radius = R;
    });
    Object.keys(P).forEach(function (id) {
      var q = P[id]; q.x0 = q.x + q.lx0; q.x1 = q.x + q.lx1; q.cx = (q.x0 + q.x1) / 2; q.zb = q.z + q.lz0; q.zf = q.z + q.lz1;
    });
    var onTray = input.layers.map(function () { return []; });
    Object.keys(P).forEach(function (id) { onTray[P[id].tray].push(P[id]); });

    /* links, planned before anything is placed in height, because the wiring decides how far apart the
       trays must be. Neighbours on one tray with nothing between them are joined directly; every other
       link joins the bus of its two trays and its kind. */
    var direct = [], buses = [], busOf = {}, laneOf = {}, linkOut = [];
    input.links.forEach(function (l) {
      var A = P[l.from], B = P[l.to];
      if (!A || !B) return;
      var rec = { id: l.id, kind: l.kind, from: l.from, to: l.to, direct: false, bus: null, lane: 0 };
      linkOut.push(rec);
      if (A.tray === B.tray) {
        var lo = Math.min(A.x, B.x), hi = Math.max(A.x, B.x);
        if (!onTray[A.tray].some(function (q) { return q.x > lo + 1e-3 && q.x < hi - 1e-3; })) {
          var pk = [l.from, l.to].sort().join('\u0000'), lane = laneOf[pk] || 0; laneOf[pk] = lane + 1;
          rec.direct = true; rec.lane = lane; direct.push({ rec: rec, A: A, B: B }); return;
        }
      }
      var st = Math.min(A.tray, B.tray), en = Math.max(A.tray, B.tray), key = st + ':' + en + ':' + l.kind, bus = busOf[key];
      if (!bus) {
        bus = busOf[key] = { id: 'bus:' + input.layers[st].id + '~' + input.layers[en].id + '~' + l.kind, upper: input.layers[st].id, lower: input.layers[en].id,
          s: st, t: en, kind: l.kind, links: [], taps: {}, tapList: [] };
        buses.push(bus);
      }
      rec.bus = bus.id; bus.links.push(rec);
      [l.from, l.to].forEach(function (id, end) {
        var tap = bus.taps[id];
        if (!tap) { tap = bus.taps[id] = { part: id, p: P[id], bus: bus, links: [], into: [] }; bus.tapList.push(tap); }
        tap.links.push(rec.id); if (end) tap.into.push(rec.id);
      });
    });

    /* slots: fewest trays spanned first, then upper tray, then kind; each takes the lowest slot no earlier
       overlapping bus holds, so a riser passes in front of the rails it does not belong to */
    buses.sort(function (a, b) { return (a.t - a.s) - (b.t - b.s) || a.s - b.s || KINDORDER[a.kind] - KINDORDER[b.kind]; });
    buses.forEach(function (bus, i) {
      var used = {};
      for (var j = 0; j < i; j++) { var o = buses[j]; if (o.s <= bus.t && bus.s <= o.t) used[o.slot] = true; }
      bus.slot = 0; while (used[bus.slot]) bus.slot++;
      bus.z = S.depth / 2 + W.slot0 + W.slotStep * bus.slot;
    });
    var railsOn = input.layers.map(function () { return []; }), maxRails = 0;
    buses.forEach(function (bus) { railsOn[bus.s].push(bus); if (bus.t !== bus.s) railsOn[bus.t].push(bus); });
    railsOn.forEach(function (list) { list.sort(function (a, b) { return a.slot - b.slot; }); maxRails = Math.max(maxRails, list.length); });

    /* trays are spaced so that, from the default view, the rails under one tray clear the parts on the next */
    var G = S.depth * Math.tan(rad(C.el)) + S.gapBase + S.gapPerRail * maxRails;
    var floorY = function (k) { return (nL - 1 - k) * G; };
    var railY = function (bus, k) { return floorY(k) - S.thick - W.rail0 - W.railStep * railsOn[k].indexOf(bus); };
    Object.keys(P).forEach(function (id) {
      var q = P[id]; q.floor = floorY(q.tray); q.y = q.floor + W.linkY; q.top = q.floor + PT.pedestal + q.bb.top;
    });

    var runs = [], joints = [], heads = [], routes = {}, sil = [];
    var see = function (x, y, z, du) { sil.push([x, y, z, du || 0]); };
    var addRun = function (type, kind, pts, members, extra) {
      if (!members.length || pts.length < 2) return null;
      var r = { id: 'run' + runs.length, type: type, kind: kind, pts: pts, members: members.slice(), radius: bore(kind, members.length), bus: null, part: null, tray: null };
      for (var k in extra) r[k] = extra[k];
      runs.push(r); return r;
    };
    var addJoint = function (kind, at, members, k, where) {
      if (!members.length) return;
      joints.push({ kind: kind, at: at, members: members.slice(), radius: bore(kind, members.length) * k, where: where });
    };
    var addHead = function (kind, tip, dir, members) {
      var h = W.head[kind]; heads.push({ kind: kind, tip: tip, dir: dir, length: h[0], radius: h[1], members: members.slice() });
      return h[0] * W.headInset;
    };

    /* direct links: one straight run from base to base along the row, a second lane nearer the front, a third
       nearer the back */
    direct.forEach(function (d) {
      var rec = d.rec, A = d.A, B = d.B, right = B.x > A.x, sx = right ? 1 : -1, xa = right ? A.x1 : A.x0, xb = right ? B.x0 : B.x1;
      var z = S.rowZ + (rec.lane === 0 ? 0 : (rec.lane % 2 ? 1 : -1) * W.lane * Math.ceil(rec.lane / 2)), y = A.y;
      var inset = addHead(rec.kind, V3(xb, y, z), V3(sx, 0, 0), [rec.id]);
      addRun('direct', rec.kind, [V3(xa, y, z), V3(xb - sx * Math.min(inset, Math.abs(xb - xa) * .6), y, z)], [rec.id], { tray: A.tray, link: rec.id });
      if (rec.kind !== 'static') addJoint(rec.kind, V3(xa, y, z), [rec.id], W.leave, 'leave');
      routes[rec.id] = [V3(xa, y, z), V3(xb, y, z)];
    });

    /* where each tap leaves its base: ordered by which way its rail runs, so taps on one base never cross */
    var tapsOf = {};
    buses.forEach(function (bus) {
      var xs = bus.tapList.map(function (t) { return t.p.cx; }).sort(function (a, b) { return a - b; });
      bus.mid = xs[(xs.length - 1) >> 1];
      bus.tapList.forEach(function (t) { (tapsOf[t.part] || (tapsOf[t.part] = [])).push(t); });
    });
    Object.keys(tapsOf).sort().forEach(function (id) {
      var q = P[id], list = tapsOf[id].sort(function (a, b) { return (a.bus.mid - q.cx) - (b.bus.mid - q.cx) || a.bus.slot - b.bus.slot; });
      var m = list.length, step = Math.min(W.tapStep, Math.max(0, q.x1 - q.x0 - W.tapInset) / Math.max(1, m));
      list.forEach(function (t, i) { t.x = q.cx + (i - (m - 1) / 2) * step; });
    });

    buses.forEach(function (bus) {
      var kind = bus.kind, z = bus.z, cross = bus.t !== bus.s, RR = W.turn;
      if (cross) { /* the riser stands at the lower median of its taps, each link counted at both ends */
        var all = [];
        bus.links.forEach(function (l) { all.push(bus.taps[l.from].x, bus.taps[l.to].x); });
        all.sort(function (a, b) { return a - b; });
        bus.x = all[(all.length - 1) >> 1];
      }
      /* taps: out of the front of the base at link height, forward to the bus, a quarter turn, plumb down */
      bus.tapList.forEach(function (tap) {
        var q = tap.p, y = q.y, ry = railY(bus, q.tray), pts = [V3(tap.x, y, q.zf), V3(tap.x, y, z - RR)];
        for (var i = 1; i <= W.turnSteps; i++) {
          var a = i / W.turnSteps * Math.PI / 2; pts.push(V3(tap.x, y - RR * (1 - Math.cos(a)), z - RR + RR * Math.sin(a)));
        }
        pts.push(V3(tap.x, ry, z)); tap.pts = pts; tap.ry = ry;
        var drawn = pts.slice();
        if (tap.into.length) drawn[0] = V3(tap.x, y, q.zf + addHead(kind, pts[0], V3(0, 0, -1), tap.into));
        else if (kind !== 'static') addJoint(kind, pts[0], tap.links, W.leave, 'leave');
        addRun('tap', kind, drawn, tap.links, { bus: bus.id, part: tap.part, tray: q.tray });
        addJoint(kind, pts[pts.length - 1], tap.links, W.joint, 'tap');
        see(tap.x, ry - .1, z);
      });
      /* rails: one under each tray, cut at every junction so each length knows which links pass through it */
      bus.rails = [];
      (cross ? [bus.s, bus.t] : [bus.s]).forEach(function (k) {
        var ry = railY(bus, k), spans = [], cuts = cross ? [bus.x] : [];
        bus.links.forEach(function (l) {
          var a = cross ? bus.taps[P[l.from].tray === k ? l.from : l.to].x : bus.taps[l.from].x, b = cross ? bus.x : bus.taps[l.to].x;
          spans.push({ id: l.id, lo: Math.min(a, b), hi: Math.max(a, b) }); cuts.push(a, b);
        });
        cuts = cuts.sort(function (a, b) { return a - b; }).filter(function (x, i, list) { return !i || x - list[i - 1] > 1e-3; });
        bus.rails.push({ tray: input.layers[k].id, trayIndex: k, y: ry, x0: cuts[0], x1: cuts[cuts.length - 1] });
        for (var i = 0; i + 1 < cuts.length; i++) {
          var x0 = cuts[i], x1 = cuts[i + 1];
          addRun('rail', kind, [V3(x0, ry, z), V3(x1, ry, z)], spans.filter(function (q) { return q.lo <= x0 + 1e-3 && q.hi >= x1 - 1e-3; }).map(function (q) { return q.id; }),
            { bus: bus.id, tray: k });
        }
      });
      var ids = bus.links.map(function (l) { return l.id; });
      if (cross) {
        var y0 = railY(bus, bus.s), y1 = railY(bus, bus.t);
        addRun('riser', kind, [V3(bus.x, y0, z), V3(bus.x, y1, z)], ids, { bus: bus.id });
        addJoint(kind, V3(bus.x, y0, z), ids, W.joint, 'riser'); addJoint(kind, V3(bus.x, y1, z), ids, W.joint, 'riser');
        bus.riser = { x: bus.x, y0: y0, y1: y1, z: z };
      } else bus.riser = null;
      /* the route of each link: its tap, the rail to the riser, the riser, the other rail, the other tap */
      bus.links.forEach(function (l) {
        var A = bus.taps[l.from], B = bus.taps[l.to], pts = A.pts.slice();
        if (cross) pts.push(V3(bus.x, A.ry, z), V3(bus.x, B.ry, z));
        routes[l.id] = pts.concat(B.pts.slice().reverse()).filter(function (q, i, list) {
          if (!i) return true; var o = list[i - 1]; return Math.abs(q[0] - o[0]) + Math.abs(q[1] - o[1]) + Math.abs(q[2] - o[2]) > 1e-6;
        });
      });
    });
    linkOut.forEach(function (rec) { rec.route = routes[rec.id]; });

    /* trays, captions and the silhouette the camera is fitted to (captions and labels included) */
    var LA = C.labelAllow, CA = C.captionAllow;
    var trays = input.layers.map(function (layer, k) {
      var y = floorY(k);
      see(X0, y - S.thick, S.depth / 2); see(X1, y - S.thick, S.depth / 2); see(X0, y, -S.depth / 2); see(X1, y, -S.depth / 2);
      see(X0 - S.captionOff, y - S.thick / 2 - CA[0], S.depth / 2, -CA[1]);
      var parts = onTray[k].filter(function (q) { return !q.isExternal; }).sort(function (a, b) { return a.x - b.x; });
      /* points on the bare floor, well clear of every base and the rim: where the tray shows its own colour */
      var probes = [], lim = WX - S.probeRim;
      for (var x = -lim; x <= lim + 1e-6; x += .05) {
        if (parts.every(function (q) { return x < q.x0 - S.probeClear || x > q.x1 + S.probeClear; })) probes.push(V3(x, y, S.rowZ));
      }
      return {
        index: k, id: layer.id, floor: y, gap: G,
        extent: { x0: X0, x1: X1, y0: y - S.thick, y1: y + S.rimH, z0: -S.depth / 2, z1: S.depth / 2 },
        well: { x0: -WX, x1: WX, z0: -S.depth / 2 + S.rimW, z1: S.depth / 2 - S.rimW },
        caption: V3(X0 - S.captionOff, y - S.thick / 2, S.depth / 2),
        rails: railsOn[k].map(function (b) { return b.id; }),
        parts: parts.map(function (q) { return q.id; }),
        externals: onTray[k].filter(function (q) { return q.isExternal; }).sort(function (a, b) { return a.x - b.x; }).map(function (q) { return q.id; }),
        probes: probes
      };
    });
    var parts = {};
    Object.keys(P).forEach(function (id) {
      var q = P[id], baseY0 = q.isExternal ? q.floor - S.thick : q.floor;
      see(q.cx, q.top + LA[0], q.z, -LA[1]); see(q.cx, q.top + LA[0], q.z, LA[1]); see(q.x1 + .15, q.floor, q.z);
      parts[id] = {
        id: id, tray: q.tray, trayId: input.layers[q.tray].id, role: q.role, isExternal: q.isExternal, hasEntry: q.hasEntry, scale: q.scale,
        x: q.x, z: q.z, floor: q.floor, linkY: q.y, top: q.top, children: q.children, round: q.isExternal,
        base: { x0: q.x0, x1: q.x1, z0: q.zb, z1: q.zf, y0: baseY0, y1: q.floor + PT.pedestal },
        local: { x0: q.lx0, x1: q.lx1, z0: q.lz0, z1: q.lz1 },
        body: { x0: q.x + q.bb.x0, x1: q.x + q.bb.x1, z0: q.z + q.bb.z0, z1: q.z + q.bb.z1, y0: q.floor + PT.pedestal, y1: q.top },
        anchor: V3(q.cx, q.top + PT.labelLift, q.z),
        centre: V3(q.x, q.floor + (q.top - q.floor) / 2, q.z),
        entry: q.hasEntry ? V3(q.x + q.lx0 + PT.ledInset, q.floor + PT.pedestal, q.z + q.lz1 - PT.ledInset) : null
      };
    });
    return {
      gap: G, rails: maxRails, width: [X0, X1], trays: trays, parts: parts,
      links: linkOut, routes: routes, runs: runs, joints: joints, heads: heads, silhouette: sil,
      buses: buses.map(function (b) {
        return { id: b.id, upper: b.upper, lower: b.lower, upperIndex: b.s, lowerIndex: b.t, kind: b.kind, slot: b.slot, z: b.z, riser: b.riser, rails: b.rails,
          links: b.links.map(function (l) { return l.id; }),
          taps: b.tapList.map(function (t) { return { part: t.part, x: t.x, railY: t.ry, links: t.links.slice(), into: t.into.slice() }; }) };
      })
    };
  }

  /* ================================================================ the solids */

  var T = window.THREE || null; /* three.js, when present */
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
     tilted sub-group. Every control stands with its foot at y = 0; the 'accent' piece carries the one colour. */
  function form(role, P, G) {
    switch (role) {
      case 'interface': { /* a screen tilted back on a short stalk and a round foot */
        P('body', rcyl(.3, .08, .03), 0, 0, 0);
        P('body', rcyl(.07, .2, .02), 0, .06, -.02);
        var head = G(0, .57, 0, -.16);
        P('body', rbox(1.0, .66, .16, .07), 0, 0, 0, 0, 0, 0, head);
        P('accent', rbox(.78, .44, .04, .018), 0, 0, .07, 0, 0, 0, head);
        break;
      }
      case 'service': { /* a dial with a centre boss */
        P('body', rcyl(.44, .46, .12), 0, 0, 0);
        P('accent', new T.TorusGeometry(.25, .03, 10, 48), 0, .465, 0, Math.PI / 2);
        P('body', rcyl(.11, .1, .04), 0, .44, 0);
        break;
      }
      case 'library': { /* three slabs stacked, each turned a little */
        P('body', rbox(.94, .18, .68, .07), 0, .09, 0);
        P('body', rbox(.84, .18, .62, .07), .02, .26, 0, 0, .2);
        P('body', rbox(.74, .18, .56, .07), -.02, .43, 0, 0, -.12);
        P('accent', rbox(.16, .03, .5, .012), -.12, .525, 0, 0, -.12);
        break;
      }
      case 'contract': { /* a seal: a square plate stood on its corner over a small puck */
        P('body', rcyl(.3, .1, .04), 0, 0, 0);
        var gem = G(0, .5, 0, 0); gem.rotation.z = Math.PI / 4;
        P('body', rbox(.52, .52, .2, .08), 0, 0, 0, 0, 0, 0, gem);
        P('accent', rbox(.26, .26, .04, .018), 0, 0, .09, 0, 0, 0, gem);
        break;
      }
      case 'pipeline': { /* a pill lying across two cradles */
        P('body', rbox(.14, .28, .38, .05), -.3, .14, 0);
        P('body', rbox(.14, .28, .38, .05), .3, .14, 0);
        P('body', new T.CapsuleGeometry(.2, .78, 8, 28), 0, .46, 0, 0, 0, Math.PI / 2);
        P('accent', new T.TorusGeometry(.205, .04, 10, 36), 0, .46, 0, 0, Math.PI / 2);
        break;
      }
      case 'storage': { /* three discs stacked */
        [0, 1, 2].forEach(function (i) { P('body', rcyl(.41, .21, .075), 0, i * .2, 0); });
        P('accent', rcyl(.25, .03, .012), 0, .6, 0);
        break;
      }
      case 'tooling': { /* a chunky key cap with a prompt on its face */
        P('body', rbox(.92, .4, .58, .12), 0, .2, 0);
        P('accent', rbox(.22, .035, .05, .014), -.21, .405, -.06, 0, -.588);
        P('accent', rbox(.22, .035, .05, .014), -.21, .405, .06, 0, .588);
        P('accent', rbox(.2, .035, .05, .014), .14, .405, .11);
        break;
      }
      default: { /* platform: a two-step plinth with two slots */
        P('body', rbox(1.04, .16, .78, .07), 0, .08, 0);
        P('body', rbox(.86, .16, .62, .07), 0, .22, 0);
        P('accent', rbox(.26, .03, .08, .014), -.2, .305, .12);
        P('accent', rbox(.26, .03, .08, .014), .2, .305, .12);
      }
    }
  }
  var ROLES = ['interface', 'service', 'library', 'contract', 'pipeline', 'storage', 'tooling', 'platform'];
  var roleOf = function (role) { return ROLES.indexOf(role) >= 0 ? role : 'library'; };

  /* one control as merged geometry per tone, at scale 1, foot at the origin */
  var solidCache = {};
  function solid(role) {
    role = roleOf(role);
    if (solidCache[role]) return solidCache[role];
    var root = new T.Group(), pieces = [];
    form(role, function (tone, geo, x, y, z, rx, ry, rz, parent) {
      var m = new T.Mesh(geo); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); m.userData.tone = tone;
      (parent || root).add(m); pieces.push(m); return m;
    }, function (x, y, z, rx) { var g = new T.Group(); g.position.set(x, y, z); g.rotation.x = rx || 0; root.add(g); return g; });
    root.updateMatrixWorld(true);
    var body = [], accent = [];
    pieces.forEach(function (m) { (m.userData.tone === 'accent' ? accent : body).push(m.geometry.clone().applyMatrix4(m.matrixWorld)); m.geometry.dispose(); });
    var out = { body: merge(body), accent: merge(accent) };
    var bb = new T.Box3().setFromBufferAttribute(out.body.attributes.position).union(new T.Box3().setFromBufferAttribute(out.accent.attributes.position));
    out.box = { x0: bb.min.x, x1: bb.max.x, z0: bb.min.z, z1: bb.max.z, top: bb.max.y };
    return (solidCache[role] = out);
  }
  function merge(geos) {
    var list = geos.map(function (g) { return g.index ? g.toNonIndexed() : g; }), n = 0, o = 0;
    list.forEach(function (g) { n += g.attributes.position.count; });
    var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    list.forEach(function (g) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; });
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3)); out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.computeBoundingSphere(); return out;
  }
  function measureFallback(role) { var f = FOOTPRINT[roleOf(role)]; return { x0: f[0], x1: f[1], z0: f[2], z1: f[3], top: f[4] }; }
  /* the extents of a control: measured from its geometry when three.js is here, from the table otherwise */
  function measure(role) { return T ? solid(role).box : measureFallback(role); }

  /* ================================================================ drawing a plan */

  function draw(ctx, pl) {
    var scene = ctx.scene, S = TUNING.stack, PT = TUNING.parts, W = TUNING.wiring, C = TUNING.camera, F = TUNING.focus;
    var theme = ctx.theme, tok = TOKENS[theme], lit = LIGHT[theme];
    var col = function (hex) { return new T.Color(hex); };
    var matBase = new T.MeshLambertMaterial({ color: tok.base });
    var disposables = [matBase];

    /* light from the upper left of the default view: both directional lights share one compass direction,
       45 degrees to the left of the default line of sight on the far side of the scene */
    var az = rad(C.az), hx = -Math.cos(az) - Math.sin(az), hz = Math.sin(az) - Math.cos(az), hl = Math.hypot(hx, hz); hx /= hl; hz /= hl;
    var amb = new T.AmbientLight(0xffffff, lit.amb * Math.PI), rim = new T.DirectionalLight(0xffffff, lit.rim * Math.PI), key = new T.DirectionalLight(0xffffff, lit.key * Math.PI);
    [[rim, C.lightRim], [key, C.lightKey]].forEach(function (q) {
      var e = rad(q[1]), d = C.lightDistance; q[0].position.set(hx * Math.cos(e) * d, Math.sin(e) * d, hz * Math.cos(e) * d); scene.add(q[0]); scene.add(q[0].target);
    });
    scene.add(amb);

    /* painted shadows: a dark blur away from the light and a light blur toward it, on the tray under a base */
    var halos = [];
    function paintHalo(h) {
      var g = h.canvas.getContext('2d'), sc = PT.haloRes, m = PT.haloMargin, far = 4096, o = PT.haloShift * sc, L = LIGHT[theme];
      var x = m * sc - far, y = m * sc, ww = h.w * sc, hh = h.d * sc, rr = h.r * sc;
      g.clearRect(0, 0, h.canvas.width, h.canvas.height);
      [[L.haloDk, L.haloDkA, -1], [L.haloLt, L.haloLtA, 1]].forEach(function (q) {
        g.globalAlpha = q[1]; g.shadowColor = q[0]; g.shadowBlur = PT.haloBlur * sc; g.shadowOffsetX = far + hx * o * q[2]; g.shadowOffsetY = hz * o * q[2];
        g.beginPath(); g.moveTo(x + rr, y); g.arcTo(x + ww, y, x + ww, y + hh, rr); g.arcTo(x + ww, y + hh, x, y + hh, rr); g.arcTo(x, y + hh, x, y, rr); g.arcTo(x, y, x + ww, y, rr); g.closePath(); g.fill();
      });
      h.tex.needsUpdate = true;
    }
    function halo(w, d, r) {
      var m = PT.haloMargin, sc = PT.haloRes, c = document.createElement('canvas');
      c.width = Math.ceil((w + 2 * m) * sc); c.height = Math.ceil((d + 2 * m) * sc);
      var tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      var h = { canvas: c, tex: tex, w: w, d: d, r: r }; halos.push(h); paintHalo(h);
      var mat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }); disposables.push(mat, tex);
      var pl2 = new T.Mesh(new T.PlaneGeometry(w + 2 * m, d + 2 * m), mat); pl2.rotation.x = -Math.PI / 2; return pl2;
    }

    /* trays: a slab with soft edges, and a rim around the floor the parts stand on. All trays are one mesh. */
    var trayGeos = [];
    function plate(outer, holes, y0, y1, bevel) {
      var shape = rrect(new T.Shape(), outer[0], -outer[3], outer[2], -outer[1], outer[4]);
      holes.forEach(function (q) { shape.holes.push(rrect(new T.Path(), q[0], -q[3], q[2], -q[1], q[4])); });
      var geo = new T.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 6, curveSegments: 16 });
      geo.rotateX(-Math.PI / 2); geo.translate(0, y0 + bevel, 0); trayGeos.push(geo);
    }
    pl.trays.forEach(function (tr) {
      var e = tr.extent, w = tr.well, y = tr.floor;
      var outline = [e.x0, e.z0, e.x1, e.z1, S.corner], well = [w.x0, w.z0, w.x1, w.z1, S.wellCorner];
      plate(outline, [], y - S.thick, y, .07); plate(outline, [well], y - .1, y + S.rimH, .06);
    });
    var trayMesh = new T.Mesh(merge(trayGeos), matBase); scene.add(trayMesh);
    trayGeos.forEach(function (g) { g.dispose(); });

    /* parts: a control on its raised base; outside systems on round bases beside the tray they serve */
    var regs = {}, pick = [];
    Object.keys(pl.parts).forEach(function (id) {
      var q = pl.parts[id], sol = solid(q.role), grp = new T.Group(), s = q.scale, ghost = q.isExternal;
      grp.position.set(q.x, q.floor, q.z); scene.add(grp);
      var lc = q.local, base, ring;
      if (ghost) {
        var R = lc.x1, bg = rcyl(R, PT.pedestal + S.thick, .1, 56); bg.translate(0, -S.thick, 0); base = bg;
        var pts = []; for (var i = 0; i <= 64; i++) { var a = i / 64 * Math.PI * 2; pts.push((R + PT.pad) * Math.cos(a), PT.pedestal * .4, (R + PT.pad) * Math.sin(a)); }
        ring = line(pts);
      } else {
        base = rbox(lc.x1 - lc.x0, PT.pedestal + PT.sink, lc.z1 - lc.z0, PT.baseRound);
        base.translate((lc.x0 + lc.x1) / 2, PT.pedestal - (PT.pedestal + PT.sink) / 2, (lc.z0 + lc.z1) / 2);
        var glow = halo(lc.x1 - lc.x0, lc.z1 - lc.z0, PT.haloCorner); glow.position.set((lc.x0 + lc.x1) / 2, .004, (lc.z0 + lc.z1) / 2); grp.add(glow);
        var flat = []; rrect(new T.Path(), lc.x0 - PT.haloGrow, lc.z0 - PT.haloGrow, lc.x1 + PT.haloGrow, lc.z1 + PT.haloGrow, PT.haloRound).getPoints(10).forEach(function (p) { flat.push(p.x, .012, p.y); });
        flat.push(flat[0], flat[1], flat[2]); ring = line(flat);
      }
      var bodyGeo = sol.body.clone().scale(s, s, s).translate(0, PT.pedestal, 0);
      var bodyMesh = new T.Mesh(merge([bodyGeo, base]), matBase); grp.add(bodyMesh); bodyGeo.dispose(); base.dispose();
      var accMat = new T.MeshLambertMaterial({ color: ghost ? tok.mute : tok.accent }); disposables.push(accMat);
      var accMesh = new T.Mesh(sol.accent.clone().scale(s, s, s).translate(0, PT.pedestal, 0), accMat); grp.add(accMesh);
      ring.visible = false; grp.add(ring);
      var led = null;
      if (q.entry) {
        led = new T.MeshLambertMaterial({ color: tok.signal, emissive: col(tok.signal), emissiveIntensity: lit.signalE }); disposables.push(led);
        var dot = new T.Mesh(new T.SphereGeometry(PT.ledR, 20, 12), led); dot.scale.y = PT.ledFlat;
        dot.position.set(q.entry[0] - q.x, PT.pedestal, q.entry[2] - q.z); grp.add(dot);
      }
      /* an invisible stand-in the pointer is tested against */
      var b = q.base, proxy = new T.Mesh(new T.BoxGeometry(b.x1 - b.x0, q.top - b.y0, b.z1 - b.z0));
      proxy.position.set((b.x0 + b.x1) / 2, (q.top + b.y0) / 2, (b.z0 + b.z1) / 2); proxy.visible = false; proxy.userData.id = id;
      scene.add(proxy); pick.push(proxy);
      regs[id] = { id: id, ghost: ghost, acc: accMat, led: led, ring: ring, e: 1, eT: 1, seen: -1 };
    });
    function line(flat) {
      var g = new T.LineGeometry(); g.setPositions(flat);
      var m = new T.LineMaterial({ color: tok.accent, linewidth: PT.ringWidth, transparent: true, depthWrite: false }); disposables.push(m);
      return new T.Line2(g, m);
    }

    /* wiring: instanced per kind (rods, balls, cones), with per-instance colour and opacity. A piece is a
       run, a joint or an arrowhead; it lights when any link it carries is in focus. */
    var UP = new T.Vector3(0, 1, 0), mtx = new T.Matrix4(), qt = new T.Quaternion(), va = new T.Vector3(), vb = new T.Vector3(), vs = new T.Vector3();
    var KINDS = ['call', 'data', 'static'], bins = {}, pieces = [];
    KINDS.forEach(function (k) { bins[k] = { rod: [], ball: [], cone: [] }; });
    function piece(kind, members, runId) { var pc = { kind: kind, members: members, run: runId, inst: [], h: 0, hT: 0, o: 1, oT: 1, dirty: true }; pieces.push(pc); return pc; }
    function rod(pc, a, b, r) {
      va.fromArray(a); vb.fromArray(b); var len = va.distanceTo(vb); if (len < 1e-4) return;
      qt.setFromUnitVectors(UP, vs.copy(vb).sub(va).normalize());
      bins[pc.kind].rod.push({ pc: pc, m: new T.Matrix4().compose(va.clone().add(vb).multiplyScalar(.5), qt.clone(), new T.Vector3(r, len, r)) });
    }
    function ball(pc, at, r) { bins[pc.kind].ball.push({ pc: pc, m: new T.Matrix4().compose(new T.Vector3().fromArray(at), new T.Quaternion(), new T.Vector3(r, r, r)) }); }
    function beadsAlong(pc, pts, r) { /* data: beads on one grid along each axis, so adjoining lengths read as one line */
      var step = W.beadGrid, edge = W.beadEdge;
      if (pts.length === 2) {
        var a = pts[0], b = pts[1], ax = Math.abs(b[0] - a[0]) > 1e-3 ? 0 : Math.abs(b[1] - a[1]) > 1e-3 ? 1 : 2, lo = Math.min(a[ax], b[ax]), hi = Math.max(a[ax], b[ax]);
        for (var g = Math.ceil((lo + edge) / step); g * step < hi - edge; g++) { var q = a.slice(); q[ax] = g * step; ball(pc, q, r); }
        return;
      }
      var segs = [], total = 0;
      for (var i = 1; i < pts.length; i++) { var l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); segs.push(l); total += l; }
      for (var d = total - step; d > edge; d -= step) ball(pc, pointAt(pts, segs, d), r);
    }
    pl.runs.forEach(function (r) {
      var pc = piece(r.kind, r.members, r.id);
      if (r.kind === 'data') beadsAlong(pc, r.pts, r.radius);
      else for (var i = 1; i < r.pts.length; i++) rod(pc, r.pts[i - 1], r.pts[i], r.radius);
    });
    pl.joints.forEach(function (j) { ball(piece(j.kind, j.members, null), j.at, j.radius); });
    pl.heads.forEach(function (hd) {
      var pc = piece(hd.kind, hd.members, null), dir = new T.Vector3().fromArray(hd.dir), tip = new T.Vector3().fromArray(hd.tip);
      bins[hd.kind].cone.push({ pc: pc, m: new T.Matrix4().compose(tip.addScaledVector(dir, -hd.length / 2), new T.Quaternion().setFromUnitVectors(UP, dir), new T.Vector3(hd.radius, hd.length, hd.radius)) });
    });
    var protos = { rod: new T.CylinderGeometry(1, 1, 1, 10, 1, true), ball: new T.SphereGeometry(1, 14, 10), cone: new T.ConeGeometry(1, 1, 18) };
    var wireMeshes = [];
    function fadeable(mat) { /* per-instance opacity on top of three.js's per-instance colour */
      mat.onBeforeCompile = function (sh) {
        sh.vertexShader = 'attribute float aOp;\nvarying float vOp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = aOp;');
        sh.fragmentShader = 'varying float vOp;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vOp;');
      };
      mat.customProgramCacheKey = function () { return 'r3-fadeable'; };
      return mat;
    }
    KINDS.forEach(function (k) {
      ['rod', 'ball', 'cone'].forEach(function (shape) {
        var list = bins[k][shape]; if (!list.length) return;
        var geo = protos[shape].clone(), op = new T.InstancedBufferAttribute(new Float32Array(list.length).fill(1), 1);
        geo.setAttribute('aOp', op);
        var mat = fadeable(new T.MeshLambertMaterial({ color: 0xffffff, transparent: true })); disposables.push(mat, geo);
        var im = new T.InstancedMesh(geo, mat, list.length);
        list.forEach(function (it, i) { im.setMatrixAt(i, it.m); im.setColorAt(i, col(k === 'static' ? tok['static'] : tok.wire)); it.pc.inst.push({ im: im, i: i, op: op }); });
        im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.computeBoundingSphere();
        scene.add(im); wireMeshes.push(im);
      });
    });

    /* flow beads travel each call and data link's route through the bus */
    var flows = [];
    pl.links.forEach(function (l) {
      if (l.kind === 'static' || !l.route) return;
      var segs = [], total = 0;
      for (var i = 1; i < l.route.length; i++) { var d = Math.hypot(l.route[i][0] - l.route[i - 1][0], l.route[i][1] - l.route[i - 1][1], l.route[i][2] - l.route[i - 1][2]); segs.push(d); total += d; }
      var n = clamp(Math.round(total / TUNING.flow.per), 1, TUNING.flow.max);
      for (var j = 0; j < n; j++) flows.push({ link: l.id, pts: l.route, segs: segs, len: total, t: j / n, on: 1 });
    });
    var flowMat = new T.MeshBasicMaterial({ color: tok.accent }), flowMesh = null; disposables.push(flowMat);
    if (flows.length) {
      flowMesh = new T.InstancedMesh(new T.SphereGeometry(TUNING.flow.radius, 14, 10), flowMat, flows.length);
      flowMesh.frustumCulled = false; disposables.push(flowMesh.geometry);
      mtx.makeScale(0, 0, 0); for (var fi = 0; fi < flows.length; fi++) flowMesh.setMatrixAt(fi, mtx);
      scene.add(flowMesh);
    }

    /* ---------- focus: parts out of focus lose their accent; wiring in focus gains it and the rest thins out */
    var focus = null, selected = null;
    function setFocus(f, instant) {
      focus = f && (f.parts || f.links) ? f : null; selected = f && f.selected || null;
      Object.keys(regs).forEach(function (id) {
        var r = regs[id]; r.eT = !focus || (focus.parts && focus.parts.has(id)) ? 1 : 0; if (instant) r.e = r.eT;
        r.ring.visible = id === selected;
      });
      pieces.forEach(function (pc) {
        var on = !!(focus && focus.links && pc.members.some(function (m) { return focus.links.has(m); }));
        pc.hT = on ? 1 : 0; pc.oT = !focus || on ? 1 : F.fade; if (instant) { pc.h = pc.hT; pc.o = pc.oT; } pc.dirty = true;
      });
      flows.forEach(function (b) { b.on = !focus || (focus.links && focus.links.has(b.link)) ? 1 : 0; });
    }
    var cOn = new T.Color(), cMute = new T.Color(), cSig = new T.Color(), cWire = new T.Color(), cStat = new T.Color(), tmp = new T.Color();
    function loadColours() { cOn.set(tok.accent); cMute.set(tok.mute); cSig.set(tok.signal); cWire.set(tok.wire); cStat.set(tok['static']); }
    loadColours();
    function applyPart(r) {
      if (r.ghost) { r.acc.color.copy(cMute); return; }
      r.acc.color.copy(cMute).lerp(cOn, r.e);
      if (r.led) { r.led.color.copy(cMute).lerp(cSig, r.e); r.led.emissive.copy(cSig); r.led.emissiveIntensity = LIGHT[theme].signalE * r.e; }
    }
    function applyPiece(pc) {
      tmp.copy(pc.kind === 'static' ? cStat : cWire).lerp(cOn, pc.h);
      pc.inst.forEach(function (it) { it.im.setColorAt(it.i, tmp); it.op.setX(it.i, pc.o); it.im.instanceColor.needsUpdate = true; it.op.needsUpdate = true; });
    }
    function tick(dt, opt) {
      var k = opt.instant ? 1 : 1 - Math.exp(-dt * F.ease), busy = false, eps = F.settle;
      Object.keys(regs).forEach(function (id) {
        var r = regs[id];
        if (Math.abs(r.eT - r.e) > eps) { r.e += (r.eT - r.e) * k; busy = true; } else r.e = r.eT;
        if (r.e !== r.seen) { r.seen = r.e; applyPart(r); }
      });
      pieces.forEach(function (pc) {
        var moved = false;
        if (Math.abs(pc.hT - pc.h) > eps) { pc.h += (pc.hT - pc.h) * k; moved = busy = true; } else if (pc.h !== pc.hT) { pc.h = pc.hT; moved = true; }
        if (Math.abs(pc.oT - pc.o) > eps) { pc.o += (pc.oT - pc.o) * k; moved = busy = true; } else if (pc.o !== pc.oT) { pc.o = pc.oT; moved = true; }
        if (moved || pc.dirty) { pc.dirty = false; applyPiece(pc); }
      });
      if (flowMesh) {
        var flowing = opt.flow, FL = TUNING.flow;
        flows.forEach(function (b, i) {
          if (!flowing || !b.on) { flowMesh.setMatrixAt(i, mtx.makeScale(0, 0, 0)); return; }
          b.t = (b.t + dt * FL.speed / b.len) % 1;
          var p = pointAt(b.pts, b.segs, b.t * b.len), f = Math.min(1, b.t * FL.edge, (1 - b.t) * FL.edge);
          flowMesh.setMatrixAt(i, mtx.makeScale(f, f, f).setPosition(p[0], p[1], p[2]));
        });
        flowMesh.instanceMatrix.needsUpdate = true;
        if (flowing && flows.some(function (b) { return b.on; })) busy = true;
      }
      return busy;
    }
    function setTheme(name) {
      theme = name; tok = TOKENS[name]; lit = LIGHT[name]; loadColours();
      matBase.color.set(tok.base);
      amb.intensity = lit.amb * Math.PI; key.intensity = lit.key * Math.PI; rim.intensity = lit.rim * Math.PI;
      halos.forEach(paintHalo); flowMat.color.set(tok.accent);
      Object.keys(regs).forEach(function (id) { var r = regs[id]; r.ring.material.color.set(tok.accent); applyPart(r); });
      pieces.forEach(applyPiece);
    }
    function resize(w, h) { Object.keys(regs).forEach(function (id) { regs[id].ring.material.resolution.set(w, h); }); }
    function dispose() {
      scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      disposables.forEach(function (d) { if (d.dispose) d.dispose(); });
    }
    return {
      pickables: pick, setFocus: setFocus, tick: tick, setTheme: setTheme, resize: resize, dispose: dispose,
      lit: function () { return pieces.filter(function (pc) { return pc.run && pc.hT === 1; }).map(function (pc) { return pc.run; }); },
      flowing: function () { return flows.length > 0; },
      baseColour: function () { return tok.base; }
    };
  }

  function pointAt(pts, segs, d) {
    for (var i = 0; i < segs.length; i++) {
      if (d <= segs[i] || i === segs.length - 1) {
        var t = segs[i] ? clamp(d / segs[i], 0, 1) : 0, a = pts[i], b = pts[i + 1];
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      }
      d -= segs[i];
    }
    return pts[pts.length - 1].slice();
  }

  R3.style({
    id: 'neumorph', name: 'Neumorph',
    TUNING: TUNING, tokens: TOKENS, light: LIGHT, cssVars: CSSVAR, cssText: cssText,
    glyphs: GLYPH, kindMarks: KINDMARK, roles: ROLES,
    camera: {
      projection: TUNING.camera.projection,
      views: { 'default': { az: TUNING.camera.az, el: TUNING.camera.el }, second: { az: TUNING.camera.secondAz, el: TUNING.camera.secondEl } },
      viewNames: { 'default': 'Stack', second: 'Front' }
    },
    footprint: FOOTPRINT,
    measure: measure, measureFallback: measureFallback,
    plan: plan, draw: draw
  });
})();
