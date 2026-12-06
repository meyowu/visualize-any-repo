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
      gapBase: 2.05, gapPerRail: .15, captionOff: .5, bracketAt: .45, probeClear: .5, probeRim: .35,
      rowMax: 6, minRow: 5, spread: 2.6, aspect: .7, riserGap: .42, riserSkew: .8, riserMargin: .45
    },
    drill: {
      child: .72, pitch: 1.7, tab: .5, tabPad: .16, wellGap: .3, wellEnd: .3, wellInset: .06, nestInset: .14, lip: .05, lipW: .09,
      wellTaps: .9, markerR: .042, markerStep: .13, markerMax: 6, markerInset: .075, markerDepth: .012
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
    /* a change of scope: the old wiring is gone by this share of the glide, the new one starts after this share */
    morphWires: { outBy: .25, inFrom: .55 },
    camera: {
      projection: 'orthographic', az: -30, el: 30, secondAz: 0, secondEl: 10, minEl: 2, maxEl: 70, margin: 1.03,
      glide: 700, fitMaxScale: 1.2, minZoom: .2, maxZoom: 8, frameMinSpan: 6, tourSpan: 1.6, near: .01, far: 600, distance: 120,
      damping: .09, rotateSpeed: .6, zoomSpeed: .7, padTop: 84, padBottom: 44, narrow: 880, maxPadTop: .45, maxPadBottom: .2,
      lightKey: 48, lightRim: 15, lightTurn: 45, lightDistance: 40, labelAllow: [.95, 1.3], captionAllow: [.5, 3.1]
    },
    labels: {
      gap: 7, size: 12, fullAt: 56, floor: .7, ceil: 1.2, step: .05, captionFloor: .8, far: .72, settle: 140,
      slots: [[0, 0], [0, -1.1], [-.5, .95], [.5, .95], [0, -2.2]], farSlots: 2, slotPadX: 22, slotPadY: 5,
      box: [3, 2], edge: 4, hoverSlop: 22, revealPx: 12, dim: .3, runSlop: 7
    },
    flat: {
      wire: { call: 2, data: 2.6, 'static': 1.1 }, per: .35, joint: 1.3, head: 1.15, shadow: .07, blur: .07, shelfRound: .1, keyRound: .14,
      extRound: .5, ring: .07, glyph: .5, entry: .07, markY: .1, markScale: 1, wellMin: 1, wellHead: .25, wellSink: .03, wheel: .0015, results: 8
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

  /* input: { layers: [{id}], parts: [{id, tray (the layer's index), role, weight, hasEntry, isExternal, children (a count),
     parent (the open part it stands in, or null), open}], links: [{id, from, to, kind}], measure(role) -> {x0, x1, z0, z1, top} }.
     Parts are given in authored order, parents before their children. */
  function plan(input) {
    var S = TUNING.stack, PT = TUNING.parts, W = TUNING.wiring, C = TUNING.camera, D = TUNING.drill;
    var measure = input.measure || measureFallback, layers = input.layers;
    var P = {}, all = [];
    input.parts.forEach(function (p, i) {
      if (P[p.id]) return;
      all.push(P[p.id] = { id: p.id, layer: p.tray, role: p.role, isExternal: !!p.isExternal, hasEntry: !!p.hasEntry, weight: p.weight,
        children: p.children || 0, parentId: p.parent || null, open: !!p.open && !p.isExternal, auth: i, kids: [], m: measure(p.role) });
    });
    all.forEach(function (q) {
      var par = q.parentId ? P[q.parentId] : null;
      q.par = par && !q.isExternal && !par.isExternal ? par : null;
      if (q.par) q.par.kids.push(q);
    });
    all.forEach(function (q) { var d = 0, r = q; while (r.par) { r = r.par; d++; } q.depth = d; q.root = r; });
    var links = input.links.filter(function (l) { return P[l.from] && P[l.to] && l.from !== l.to; });
    var adj = {}, degree = {};
    all.forEach(function (q) { adj[q.id] = []; degree[q.id] = 0; });
    links.forEach(function (l) {
      var a = P[l.from].root, b = P[l.to].root;
      degree[a.id]++; degree[b.id]++;
      if (a !== b) { adj[a.id].push(b.id); adj[b.id].push(a.id); }
    });

    /* trays: one per layer, or shelves. A row seats at most six parts; a layer with more is drawn on two (or more)
       trays, the parts with more links toward the surface on the upper one. */
    var trays = [];
    layers.forEach(function (layer, L) {
      var tops = all.filter(function (q) { return !q.par && !q.isExternal && q.layer === L; });
      var k = tops.length > S.rowMax ? Math.ceil(tops.length / S.rowMax) : 1, per = Math.ceil(tops.length / k);
      var ranked = tops.slice().sort(function (a, b) { return degree[b.id] - degree[a.id] || a.auth - b.auth; });
      for (var sh = 0; sh < k; sh++) {
        var t = { index: trays.length, layer: L, shelf: sh, shelves: k, id: sh ? layer.id + '/' + (sh + 1) : layer.id, row: [] };
        ranked.slice(sh * per, (sh + 1) * per).sort(function (a, b) { return a.auth - b.auth; }).forEach(function (q) { q.tray = t.index; t.row.push(q); });
        trays.push(t);
      }
    });
    var firstShelf = function (L) { for (var i = 0; i < trays.length; i++) if (trays[i].layer === L) return i; return 0; };
    all.forEach(function (q) { if (q.par) q.tray = q.root.tray; });
    all.forEach(function (q) { /* an outside system serves the shelf of the first part it is linked to */
      if (!q.isExternal) return;
      var first = adj[q.id].map(function (id) { return P[id]; }).filter(function (o) { return !o.isExternal && o.layer === q.layer; })[0];
      q.tray = first ? first.tray : firstShelf(q.layer);
    });
    var nT = trays.length;

    /* opened parts: one per tray, and inside a well one per well; a part is shown only if every part around it is open */
    var openSeen = {};
    all.slice().sort(function (a, b) { return a.depth - b.depth || a.auth - b.auth; }).forEach(function (q) {
      q.shown = !q.par || (q.par.shown && q.par.open);
      if (!q.shown) { q.open = false; return; }
      q.open = q.open && q.kids.length > 0;
      if (!q.open) return;
      var key = q.par ? 'p' + q.par.id : 't' + q.tray;
      if (openSeen[key]) q.open = false; else openSeen[key] = true;
    });
    all = all.filter(function (q) { return q.shown; });
    all.forEach(function (q) { q.kids = q.kids.filter(function (k) { return k.shown; }); });
    trays.forEach(function (t) { t.row = t.row.filter(function (q) { return q.shown; }); });
    links = links.filter(function (l) { return P[l.from].shown && P[l.to].shown; });

    /* sizes: sqrt(files / largest sibling), clamped; a child at 72 % of the size it would have one level up; an
       open part keeps only a tab of its control */
    all.forEach(function (q) {
      var full = q.isExternal ? PT.extScale * PT.size : (PT.scale0 + PT.scale1 * clamp(q.weight, 0, 1)) * PT.size * Math.pow(D.child, q.depth);
      var s = q.scale = q.open ? full * D.tab : full, m = q.m;
      q.bb = { x0: m.x0 * s, x1: m.x1 * s, z0: m.z0 * s, z1: m.z1 * s, top: m.top * s };
      q.lx0 = q.bb.x0 - PT.pad - (q.hasEntry ? PT.entryRoom : 0); q.lx1 = q.bb.x1 + PT.pad;
      q.lz0 = q.bb.z0 - PT.pad; q.lz1 = q.bb.z1 + PT.pad;
      q.x = 0; q.z = S.rowZ;
    });
    /* how much of a row a part takes: a pitch, or its well and a margin either side */
    function wellLen(q) {
      if (q.wl != null) return q.wl;
      var len = q.lx1 - q.lx0 + 2 * D.tabPad + D.wellEnd;
      q.kids.forEach(function (k) { len += slotLen(k, D.pitch); });
      return (q.wl = len);
    }
    function slotLen(q, pitch) { return q.open ? wellLen(q) + 2 * D.wellGap : pitch; }
    /* a short row spreads out over the tray (up to `spread` pitches apart) so that its parts, their labels and
       the risers that serve them have room beside each other instead of bunching in the middle */
    /* a tall stack gets wider trays, so that a map of many thin layers reads across the page rather than as a
       column: the floor is at least `aspect` times the stack's height (estimated from the rails it will need) */
    var railGuess = trays.map(function () { return {}; });
    links.forEach(function (l) {
      var a = P[l.from].tray, b = P[l.to].tray, key = Math.min(a, b) + ':' + Math.max(a, b) + ':' + l.kind;
      railGuess[a][key] = true; railGuess[b][key] = true;
    });
    var guessRails = railGuess.reduce(function (m, o) { return Math.max(m, Object.keys(o).length); }, 0);
    var tallHalf = S.aspect * (trays.length - 1) * (S.depth * Math.tan(rad(C.el)) + S.gapBase + S.gapPerRail * guessRails) / 2 - S.floorReach;
    var minHalf = Math.max((S.minRow - 1) * S.pitch / 2, tallHalf);
    var rowPitch = function (r) { return r.length > 1 ? clamp(2 * minHalf / (r.length - 1), S.pitch, S.pitch * S.spread) : S.pitch; };
    var rowLen = function (r) { var p = rowPitch(r); return r.reduce(function (s, q) { return s + slotLen(q, p); }, 0); };
    var rows = trays.map(function (t) { return t.row; });
    function placeRow(r, order, shift) {
      var x = -rowLen(r) / 2 + shift, p = rowPitch(r);
      order.forEach(function (i) { var L = slotLen(r[i], p); r[i].x = x + L / 2; x += L; });
    }

    /* rows: order each tray so parts stand above and below what they talk to. Six alternating sweeps, each
       ordering a row by the mean position of what its parts link to on other trays (ties keep the authored
       order), then sliding the row toward that mean as far as the tray allows. Every tray is at least five
       pitches long, so the risers between trays have room beside each other. */
    var rowHalf = 0;
    rows.forEach(function (r) { if (r.length) rowHalf = Math.max(rowHalf, (rowLen(r) - rowPitch(r)) / 2); });
    /* rows slide only as far as the widest row allows, so parts stay central on a tray that is long for the risers */
    var WX0 = Math.max(rowHalf, minHalf) + S.floorReach;
    rows.forEach(function (r) { placeRow(r, r.map(function (_, i) { return i; }), 0); });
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
            if (!o.shown) return;
            if (o.isExternal) { sum += WX0 + S.extWant; c++; } else if (o.tray !== k) { sum += o.x; c++; }
          });
          return c ? sum / c : q.x;
        });
        var idx = r.map(function (_, i) { return i; }).sort(function (a, b) { return want[a] - want[b] || a - b; });
        var mean = want.reduce(function (s, w) { return s + w; }, 0) / n, slack = Math.max(0, rowHalf - (rowLen(r) - rowPitch(r)) / 2);
        placeRow(r, idx, clamp(mean, -slack, slack));
      });
    }

    /* wells: an opened part's base stretches along the row into a recess; its control shrinks to a tab at the back
       left, and its children stand in the well on bases of their own, ordered like a row */
    function placeWell(q) {
      var L = wellLen(q), x0 = q.x - L / 2, inset = S.depth / 2 - S.rimW - D.wellInset - D.nestInset * q.depth;
      q.well = { x0: x0, x1: x0 + L, z0: -inset, z1: inset };
      q.tabX = x0 + D.tabPad - q.lx0; q.tabZ = q.well.z0 + D.tabPad - q.lz0;
      var want = q.kids.map(function (k, i) {
        var sum = 0, c = 0;
        links.forEach(function (l) {
          var a = P[l.from], b = P[l.to], mine = within(a, k) ? b : within(b, k) ? a : null;
          if (mine && !within(mine, q)) { sum += mine.root.x; c++; }
        });
        return c ? sum / c : null;
      });
      var start = x0 + q.lx1 - q.lx0 + 2 * D.tabPad, x = start;
      var guess = q.kids.map(function (k) { var L2 = slotLen(k, D.pitch), at = x + L2 / 2; x += L2; return at; });
      var order = q.kids.map(function (_, i) { return i; }).sort(function (a, b) {
        var wa = want[a] == null ? guess[a] : want[a], wb = want[b] == null ? guess[b] : want[b];
        return wa - wb || a - b;
      });
      x = start;
      order.forEach(function (i) {
        var k = q.kids[i], L2 = slotLen(k, D.pitch);
        k.x = x + L2 / 2; k.z = S.rowZ; x += L2;
        if (k.open) placeWell(k);
      });
    }
    function within(a, q) { for (var o = a; o; o = o.par) if (o === q) return true; return false; }
    all.forEach(function (q) { if (!q.par && q.open) placeWell(q); });

    /* footprints in the scene: a closed part's raised base, or an open part's well */
    var own = all.filter(function (q) { return !q.isExternal; });
    own.forEach(function (q) {
      if (q.open) { q.x0 = q.well.x0; q.x1 = q.well.x1; q.cx = q.x; q.zb = q.well.z0; q.zf = q.well.z1; }
      else { q.x0 = q.x + q.lx0; q.x1 = q.x + q.lx1; q.cx = (q.x0 + q.x1) / 2; q.zb = q.z + q.lz0; q.zf = q.z + q.lz1; }
    });

    /* every tray has the same width: the floor reaches 1.1 beyond the outermost centres of the widest row, or
       further if a base or a well would touch the rim, or if the risers between trays need the room */
    var WX = WX0, keys = {}, spans = [];
    own.forEach(function (q) { WX = Math.max(WX, -q.x0 + S.enclose, q.x1 + S.enclose); });
    links.forEach(function (l) {
      var a = P[l.from].tray, b = P[l.to].tray, key = Math.min(a, b) + ':' + Math.max(a, b) + ':' + l.kind;
      if (a !== b && !keys[key]) { keys[key] = true; spans.push([Math.min(a, b), Math.max(a, b)]); }
    });
    var clique = 0;
    for (var k0 = 0; k0 < nT; k0++) clique = Math.max(clique, spans.filter(function (sp) { return sp[0] <= k0 && k0 <= sp[1]; }).length);
    WX = Math.max(WX, clique * S.riserGap / 2 + S.riserMargin);
    var X0 = -WX - S.rimW, X1 = WX + S.rimW;

    /* outside systems float on round bases beside the tray they serve: the one whose partner stands furthest
       right nearest the tray */
    var near = function (q) {
      var best = -1e3;
      adj[q.id].forEach(function (oid) { var o = P[oid]; if (o.shown && !o.isExternal && o.tray === q.tray) best = Math.max(best, o.x); });
      return best;
    };
    var extCount = {};
    all.filter(function (q) { return q.isExternal; }).sort(function (a, b) { return near(b) - near(a) || a.auth - b.auth; }).forEach(function (q) {
      var i = extCount[q.tray] || 0; extCount[q.tray] = i + 1;
      q.x = X1 + S.extFirst + i * S.extStep;
      var R = Math.max(q.bb.x1 - q.bb.x0, q.bb.z1 - q.bb.z0) / 2 + PT.extPad;
      q.lx0 = q.lz0 = -R; q.lx1 = q.lz1 = R; q.radius = R;
      q.x0 = q.x - R; q.x1 = q.x + R; q.cx = q.x; q.zb = q.z - R; q.zf = q.z + R;
    });
    /* what stands on each tray, for deciding whether two parts are neighbours: bases, tabs and outside systems */
    var standing = trays.map(function () { return []; });
    all.forEach(function (q) { standing[q.tray].push(q.open ? q.tabX : q.x); });

    /* links, planned before anything is placed in height, because the wiring decides how far apart the trays
       must be. Neighbours on one tray (and in one well) with nothing between them are joined directly; every other link joins the
       bus of its two trays and its kind. A link to an open part leaves from the middle of its well's front edge. */
    var direct = [], buses = [], busOf = {}, laneOf = {}, linkOut = [];
    links.forEach(function (l) {
      var A = P[l.from], B = P[l.to];
      var rec = { id: l.id, kind: l.kind, from: l.from, to: l.to, direct: false, bus: null, lane: 0 };
      linkOut.push(rec);
      if (A.tray === B.tray && !A.open && !B.open && (A.par || null) === (B.par || null)) {
        var lo = Math.min(A.x, B.x), hi = Math.max(A.x, B.x);
        if (!standing[A.tray].some(function (x) { return x > lo + 1e-3 && x < hi - 1e-3; })) {
          var pk = [l.from, l.to].sort().join('\u0000'), lane = laneOf[pk] || 0; laneOf[pk] = lane + 1;
          rec.direct = true; rec.lane = lane; direct.push({ rec: rec, A: A, B: B }); return;
        }
      }
      var st = Math.min(A.tray, B.tray), en = Math.max(A.tray, B.tray), key = st + ':' + en + ':' + l.kind, bus = busOf[key];
      if (!bus) {
        bus = busOf[key] = { id: 'bus:' + trays[st].id + '~' + trays[en].id + '~' + l.kind, upper: trays[st].id, lower: trays[en].id,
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
    var railsOn = trays.map(function () { return []; }), maxRails = 0;
    buses.forEach(function (bus) { railsOn[bus.s].push(bus); if (bus.t !== bus.s) railsOn[bus.t].push(bus); });
    railsOn.forEach(function (list) { list.sort(function (a, b) { return a.slot - b.slot; }); maxRails = Math.max(maxRails, list.length); });

    /* risers: each wants the lower median of where its links leave their parts, each link counted at both ends.
       Risers whose trays overlap stand at least a riser gap apart, along the row and on screen from the default
       view, so many buses between the same trays read as a comb rather than a thicket. Longest risers first. */
    var cosA = Math.cos(rad(C.az)), sinA = Math.sin(rad(C.az)), step = S.riserGap / 2, lim = WX - S.riserMargin;
    var lattice = [];
    for (var c = -Math.ceil(lim / step) - 400; c <= Math.ceil(lim / step) + 400; c++) lattice.push(c * step);
    var risen = [];
    buses.filter(function (b) { return b.t !== b.s; }).sort(function (a, b) { return (b.t - b.s) - (a.t - a.s) || a.slot - b.slot; }).forEach(function (bus) {
      var xs = [];
      bus.links.forEach(function (l) { xs.push(P[l.from].cx, P[l.to].cx); });
      xs.sort(function (a, b) { return a - b; });
      var ideal = clamp(xs[(xs.length - 1) >> 1], -lim, lim);
      var free = function (x) {
        return risen.every(function (o) {
          if (!(o.s <= bus.t && bus.s <= o.t)) return true;
          return Math.abs(o.x - x) >= S.riserGap - 1e-9 && Math.abs((o.x - x) * cosA - (o.z - bus.z) * sinA) >= S.riserGap * S.riserSkew - 1e-9;
        });
      };
      var cand = lattice.slice().sort(function (a, b) { return (Math.abs(a) > lim + 1e-9) - (Math.abs(b) > lim + 1e-9) || Math.abs(a - ideal) - Math.abs(b - ideal) || a - b; });
      for (var i = 0; i < cand.length; i++) if (free(cand[i])) { bus.x = cand[i]; break; }
      if (bus.x == null) bus.x = ideal;
      risen.push(bus);
    });

    /* trays are spaced so that, from the default view, the rails under one tray clear the parts on the next */
    var G = S.depth * Math.tan(rad(C.el)) + S.gapBase + S.gapPerRail * maxRails;
    var floorY = function (k) { return (nT - 1 - k) * G; };
    var railY = function (bus, k) { return floorY(k) - S.thick - W.rail0 - W.railStep * railsOn[k].indexOf(bus); };
    all.forEach(function (q) { q.floor = floorY(q.tray); q.y = q.floor + W.linkY; q.top = q.floor + PT.pedestal + q.bb.top; });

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
      bus.mid = bus.t !== bus.s ? bus.x : xs[(xs.length - 1) >> 1];
      bus.tapList.forEach(function (t) { (tapsOf[t.part] || (tapsOf[t.part] = [])).push(t); });
    });
    Object.keys(tapsOf).sort().forEach(function (id) {
      var q = P[id], list = tapsOf[id].sort(function (a, b) { return (a.bus.mid - q.cx) - (b.bus.mid - q.cx) || a.bus.slot - b.bus.slot; });
      var m = list.length, room = q.open ? D.wellTaps : q.x1 - q.x0 - W.tapInset;
      var st = Math.min(W.tapStep, Math.max(0, room) / Math.max(1, m));
      list.forEach(function (t, i) { t.x = q.cx + (i - (m - 1) / 2) * st; });
    });

    buses.forEach(function (bus) {
      var kind = bus.kind, z = bus.z, cross = bus.t !== bus.s, RR = W.turn;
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
        var ry = railY(bus, k), spans2 = [], cuts = cross ? [bus.x] : [];
        bus.links.forEach(function (l) {
          var a = cross ? bus.taps[P[l.from].tray === k ? l.from : l.to].x : bus.taps[l.from].x, b = cross ? bus.x : bus.taps[l.to].x;
          spans2.push({ id: l.id, lo: Math.min(a, b), hi: Math.max(a, b) }); cuts.push(a, b);
        });
        cuts = cuts.sort(function (a, b) { return a - b; }).filter(function (x, i, list) { return !i || x - list[i - 1] > 1e-3; });
        bus.rails.push({ tray: trays[k].id, trayIndex: k, y: ry, x0: cuts[0], x1: cuts[cuts.length - 1] });
        for (var i = 0; i + 1 < cuts.length; i++) {
          var x0 = cuts[i], x1 = cuts[i + 1];
          addRun('rail', kind, [V3(x0, ry, z), V3(x1, ry, z)], spans2.filter(function (q) { return q.lo <= x0 + 1e-3 && q.hi >= x1 - 1e-3; }).map(function (q) { return q.id; }),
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
    var trayOut = trays.map(function (t, k) {
      var y = floorY(k);
      see(X0, y - S.thick, S.depth / 2); see(X1, y - S.thick, S.depth / 2); see(X0, y, -S.depth / 2); see(X1, y, -S.depth / 2);
      var parts = all.filter(function (q) { return q.tray === k && !q.isExternal; });
      /* points on the bare floor, well clear of every base, well and the rim: where the tray shows its own colour */
      var probes = [], lim2 = WX - S.probeRim;
      for (var x = -lim2; x <= lim2 + 1e-6; x += .05) {
        if (parts.every(function (q) { return x < q.x0 - S.probeClear || x > q.x1 + S.probeClear; })) probes.push(V3(x, y, S.rowZ));
      }
      return {
        index: k, id: t.id, layer: layers[t.layer].id, layerIndex: t.layer, shelf: t.shelf, shelves: t.shelves, floor: y, gap: G,
        extent: { x0: X0, x1: X1, y0: y - S.thick, y1: y + S.rimH, z0: -S.depth / 2, z1: S.depth / 2 },
        well: { x0: -WX, x1: WX, z0: -S.depth / 2 + S.rimW, z1: S.depth / 2 - S.rimW },
        caption: V3(X0 - S.captionOff, y - S.thick / 2, S.depth / 2),
        rails: railsOn[k].map(function (b) { return b.id; }),
        parts: parts.filter(function (q) { return !q.par; }).sort(function (a, b) { return a.x - b.x; }).map(function (q) { return q.id; }),
        externals: all.filter(function (q) { return q.tray === k && q.isExternal; }).sort(function (a, b) { return a.x - b.x; }).map(function (q) { return q.id; }),
        probes: probes
      };
    });
    /* one caption per layer, at the front left corner; a layer on shelves gets one caption bracketing both */
    var captions = layers.map(function (layer, L) {
      var ks = trayOut.filter(function (t) { return t.layerIndex === L; });
      if (!ks.length) return null;
      var top = ks[0], bot = ks[ks.length - 1], y = (top.floor + bot.floor) / 2 - S.thick / 2, xb = X0 - S.captionOff * S.bracketAt;
      see(X0 - S.captionOff, y - CA[0], S.depth / 2, -CA[1]);
      return { layer: layer.id, index: L, trays: ks.map(function (t) { return t.id; }), at: V3(X0 - S.captionOff, y, S.depth / 2),
        bracket: ks.length > 1 ? [V3(xb, top.floor + S.rimH, S.depth / 2), V3(xb, bot.floor - S.thick, S.depth / 2)] : null };
    }).filter(Boolean);

    var parts = {}, PD = TUNING.drill;
    all.forEach(function (q) {
      var id = q.id, ext = q.isExternal, baseY0 = ext ? q.floor - S.thick : q.floor;
      var cx = q.open ? q.tabX : q.x, cz = q.open ? q.tabZ : q.z;
      var tabBase = { x0: cx + q.lx0, x1: cx + q.lx1, z0: cz + q.lz0, z1: cz + q.lz1, y0: q.floor, y1: q.floor + PT.pedestal };
      var body = { x0: cx + q.bb.x0, x1: cx + q.bb.x1, z0: cz + q.bb.z0, z1: cz + q.bb.z1, y0: q.floor + PT.pedestal, y1: q.top };
      var base = q.open ? { x0: q.x0, x1: q.x1, z0: q.zb, z1: q.zf, y0: q.floor, y1: q.floor + PD.lip } : { x0: q.x0, x1: q.x1, z0: q.zb, z1: q.zf, y0: baseY0, y1: q.floor + PT.pedestal };
      var ax = (tabBase.x0 + tabBase.x1) / 2;
      see(ax, q.top + LA[0], cz, -LA[1]); see(ax, q.top + LA[0], cz, LA[1]); see(q.x1 + .15, q.floor, cz);
      var markers = [];
      if (!q.open && !ext && q.children > 0) {
        var nm = Math.min(q.children, PD.markerMax);
        for (var i = 0; i < nm; i++) markers.push(V3(q.cx + (i - (nm - 1) / 2) * PD.markerStep, q.floor + PT.pedestal, q.zf - PD.markerInset));
      }
      parts[id] = {
        id: id, tray: q.tray, trayId: trays[q.tray].id, layer: layers[trays[q.tray].layer].id, role: q.role, isExternal: ext, hasEntry: q.hasEntry, scale: q.scale,
        x: cx, z: cz, floor: q.floor, linkY: q.y, top: q.top, children: q.children, round: ext,
        parent: q.par ? q.par.id : null, depth: q.depth, open: q.open, well: q.open ? q.well : null,
        base: base, tab: q.open ? tabBase : null,
        local: { x0: q.lx0, x1: q.lx1, z0: q.lz0, z1: q.lz1 }, body: body,
        pick: { x0: Math.min(tabBase.x0, body.x0), x1: Math.max(tabBase.x1, body.x1), z0: Math.min(tabBase.z0, body.z0), z1: Math.max(tabBase.z1, body.z1), y0: ext ? baseY0 : q.floor, y1: q.top },
        anchor: V3(ax, q.top + PT.labelLift, cz),
        centre: V3(cx, q.floor + (q.top - q.floor) / 2, cz),
        entry: q.hasEntry ? V3(cx + q.lx0 + PT.ledInset, q.floor + PT.pedestal, cz + q.lz1 - PT.ledInset) : null,
        markers: markers
      };
    });
    return {
      gap: G, rails: maxRails, width: [X0, X1], trays: trayOut, captions: captions, parts: parts,
      open: all.filter(function (q) { return q.open; }).map(function (q) { return q.id; }),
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
  /* vertices in a geometry, as merge() will count them */
  function vcount(g) { return g.index ? g.index.count : g.attributes.position.count; }
  /* v on [a0, a1] carried onto [b0, b1]: the first and last r of the span move rigidly (so round corners stay
     round), what lies between is stretched. Used to grow a tray or a well from one size to another. */
  function stretch(v, a0, a1, b0, b1, R) {
    var r = Math.max(0, Math.min(R, (a1 - a0) / 2, (b1 - b0) / 2)), m0 = a0 + r, m1 = a1 - r;
    if (v <= m0) return v + (b0 - a0);
    if (v >= m1) return v + (b1 - a1);
    return b0 + r + (v - m0) / (m1 - m0) * (b1 - b0 - 2 * r);
  }
  var smooth = function (t) { return t * t * (3 - 2 * t); };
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
    var scene = ctx.scene, S = TUNING.stack, PT = TUNING.parts, W = TUNING.wiring, C = TUNING.camera, F = TUNING.focus, D = TUNING.drill;
    var theme = ctx.theme, tok = TOKENS[theme], lit = LIGHT[theme];
    var col = function (hex) { return new T.Color(hex); };
    var matBase = new T.MeshLambertMaterial({ color: tok.base });
    var disposables = [matBase];
    var morphing = false; /* true while a change of scope is being animated: flows rest and the ring waits */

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
      var g = h.canvas.getContext('2d'), sc = PT.haloRes, m = h.inset ? 0 : PT.haloMargin, far = 4096, o = PT.haloShift * sc * (h.inset ? .6 : 1), L = LIGHT[theme];
      var x = m * sc - far, y = m * sc, ww = h.w * sc, hh = h.d * sc, rr = h.r * sc;
      var outline = function () { g.moveTo(x + rr, y); g.arcTo(x + ww, y, x + ww, y + hh, rr); g.arcTo(x + ww, y + hh, x, y + hh, rr); g.arcTo(x, y + hh, x, y, rr); g.arcTo(x, y, x + ww, y, rr); g.closePath(); };
      g.clearRect(0, 0, h.canvas.width, h.canvas.height);
      g.save();
      if (h.inset) { /* pressed: the frame around the recess casts its shadow inward */
        g.beginPath(); g.moveTo(rr, 0); g.arcTo(ww, 0, ww, hh, rr); g.arcTo(ww, hh, 0, hh, rr); g.arcTo(0, hh, 0, 0, rr); g.arcTo(0, 0, ww, 0, rr); g.closePath(); g.clip();
      }
      [[L.haloDk, L.haloDkA, -1], [L.haloLt, L.haloLtA, 1]].forEach(function (q) {
        g.globalAlpha = q[1]; g.shadowColor = q[0]; g.shadowBlur = PT.haloBlur * sc * (h.inset ? .7 : 1); g.shadowOffsetX = far + hx * o * q[2]; g.shadowOffsetY = hz * o * q[2];
        g.beginPath();
        if (h.inset) { g.rect(x - ww, y - hh, 3 * ww, 3 * hh); outline(); g.fill('evenodd'); } else { outline(); g.fill(); }
      });
      g.restore();
      h.tex.needsUpdate = true;
    }
    /* `bag`, when given, collects what a passing object needs disposed; it is not repainted on a theme change */
    function halo(w, d, r, inset, bag) {
      var m = inset ? 0 : PT.haloMargin, sc = PT.haloRes, c = document.createElement('canvas');
      c.width = Math.ceil((w + 2 * m) * sc); c.height = Math.ceil((d + 2 * m) * sc);
      var tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      var h = { canvas: c, tex: tex, w: w, d: d, r: r, inset: !!inset }; if (!bag) halos.push(h); paintHalo(h);
      var mat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }); (bag || disposables).push(mat, tex);
      var pl2 = new T.Mesh(new T.PlaneGeometry(w + 2 * m, d + 2 * m), mat); pl2.rotation.x = -Math.PI / 2; return pl2;
    }

    /* trays: a slab with soft edges, and a rim around the floor the parts stand on. All trays are one mesh;
       the vertices of each tray are kept as a range, so a change of scope can stretch each tray on its own. */
    function plate(outer, holes, y0, y1, bevel) {
      var shape = rrect(new T.Shape(), outer[0], -outer[3], outer[2], -outer[1], outer[4]);
      holes.forEach(function (q) { shape.holes.push(rrect(new T.Path(), q[0], -q[3], q[2], -q[1], q[4])); });
      var geo = new T.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 6, curveSegments: 16 });
      geo.rotateX(-Math.PI / 2); geo.translate(0, y0 + bevel, 0); return geo;
    }
    var trayGeos = [], trayRanges = [], nTray = 0;
    pl.trays.forEach(function (tr) {
      var e = tr.extent, w = tr.well, y = tr.floor, at = nTray;
      var outline = [e.x0, e.z0, e.x1, e.z1, S.corner], well = [w.x0, w.z0, w.x1, w.z1, S.wellCorner];
      [plate(outline, [], y - S.thick, y, .07), plate(outline, [well], y - .1, y + S.rimH, .06)].forEach(function (g) { trayGeos.push(g); nTray += vcount(g); });
      trayRanges.push({ tr: tr, a: at, b: nTray });
    });
    var trayMesh = new T.Mesh(merge(trayGeos), matBase); scene.add(trayMesh);
    trayGeos.forEach(function (g) { g.dispose(); });
    /* an opened part: its base stretched into a recess pressed into the tray, a low lip around a shaded floor */
    function makeWell(q, into, bag) {
      var w = q.well;
      var mesh = new T.Mesh(plate([w.x0, w.z0, w.x1, w.z1, S.wellCorner], [[w.x0 + D.lipW, w.z0 + D.lipW, w.x1 - D.lipW, w.z1 - D.lipW, S.wellCorner - D.lipW]], q.floor - .02, q.floor + D.lip, .015), matBase);
      into.add(mesh);
      var paint = halo(w.x1 - w.x0 - 2 * D.lipW, w.z1 - w.z0 - 2 * D.lipW, S.wellCorner - D.lipW, true, bag);
      paint.position.set((w.x0 + w.x1) / 2, q.floor + .003, (w.z0 + w.z1) / 2); into.add(paint);
      return { mesh: mesh, paint: paint };
    }
    var wells = {};
    Object.keys(pl.parts).forEach(function (id) { if (pl.parts[id].well) wells[id] = makeWell(pl.parts[id], scene); });

    /* parts: a control on its raised base; outside systems on round bases beside the tray they serve */
    function line(flat, bag) {
      var g = new T.LineGeometry(); g.setPositions(flat);
      var m = new T.LineMaterial({ color: tok.accent, linewidth: PT.ringWidth, transparent: true, depthWrite: false }); (bag || disposables).push(m);
      return new T.Line2(g, m);
    }
    function makePart(q, into, bag, accent) {
      var sol = solid(q.role), grp = new T.Group(), s = q.scale, ghost = q.isExternal;
      grp.position.set(q.x, q.floor, q.z); into.add(grp);
      var lc = q.local, base, ring, glow = null;
      if (ghost) {
        var R = lc.x1, bg = rcyl(R, PT.pedestal + S.thick, .1, 56); bg.translate(0, -S.thick, 0); base = bg;
        var pts = []; for (var i = 0; i <= 64; i++) { var a = i / 64 * Math.PI * 2; pts.push((R + PT.pad) * Math.cos(a), PT.pedestal * .4, (R + PT.pad) * Math.sin(a)); }
        ring = line(pts, bag);
      } else {
        base = rbox(lc.x1 - lc.x0, PT.pedestal + PT.sink, lc.z1 - lc.z0, PT.baseRound);
        base.translate((lc.x0 + lc.x1) / 2, PT.pedestal - (PT.pedestal + PT.sink) / 2, (lc.z0 + lc.z1) / 2);
        glow = halo(lc.x1 - lc.x0, lc.z1 - lc.z0, PT.haloCorner, false, bag); glow.position.set((lc.x0 + lc.x1) / 2, .004, (lc.z0 + lc.z1) / 2); grp.add(glow);
        var flat = []; rrect(new T.Path(), lc.x0 - PT.haloGrow, lc.z0 - PT.haloGrow, lc.x1 + PT.haloGrow, lc.z1 + PT.haloGrow, PT.haloRound).getPoints(10).forEach(function (p) { flat.push(p.x, .012, p.y); });
        flat.push(flat[0], flat[1], flat[2]); ring = line(flat, bag);
      }
      var bodyGeo = sol.body.clone().scale(s, s, s).translate(0, PT.pedestal, 0), nb = vcount(bodyGeo);
      var bodyMesh = new T.Mesh(merge([bodyGeo, base]), matBase); grp.add(bodyMesh); bodyGeo.dispose(); base.dispose();
      var accMat = new T.MeshLambertMaterial({ color: ghost ? tok.mute : accent || tok.accent }); (bag || disposables).push(accMat);
      var accMesh = new T.Mesh(sol.accent.clone().scale(s, s, s).translate(0, PT.pedestal, 0), accMat); grp.add(accMesh);
      ring.visible = false; grp.add(ring);
      var led = null, dot = null;
      if (q.entry) {
        led = new T.MeshLambertMaterial({ color: tok.signal, emissive: col(tok.signal), emissiveIntensity: lit.signalE }); (bag || disposables).push(led);
        dot = new T.Mesh(new T.SphereGeometry(PT.ledR, 20, 12), led); dot.scale.y = PT.ledFlat;
        dot.position.set(q.entry[0] - q.x, PT.pedestal, q.entry[2] - q.z); grp.add(dot);
      }
      return { grp: grp, body: bodyMesh, nb: nb, acc: accMesh, accMat: accMat, glow: glow, ring: ring, led: led, ledDot: dot, ghost: ghost };
    }
    var regs = {}, pick = [], dots = [], dotRanges = {}, nDot = 0;
    Object.keys(pl.parts).forEach(function (id) {
      var q = pl.parts[id], P = makePart(q, scene);
      /* an invisible stand-in the pointer is tested against */
      var b = q.pick, proxy = new T.Mesh(new T.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0));
      proxy.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); proxy.visible = false; proxy.userData.id = id;
      scene.add(proxy); pick.push(proxy);
      if (q.markers.length) {
        var at = nDot;
        q.markers.forEach(function (m) {
          var g = rcyl(TUNING.drill.markerR, .02, .006, 16); g.translate(m[0], m[1] - .02 + TUNING.drill.markerDepth, m[2]); dots.push(g); nDot += vcount(g);
        });
        dotRanges[id] = { a: at, b: nDot };
      }
      regs[id] = { id: id, ghost: P.ghost, acc: P.accMat, led: P.led, ring: P.ring, e: 1, eT: 1, seen: -1, scope: true, P: P };
    });
    /* "can be opened": a row of small pressed dots along the front of a base, one per child, all in one mesh */
    var matDot = new T.MeshLambertMaterial({ color: tok.shadow }), dotMesh = null; disposables.push(matDot);
    if (dots.length) { dotMesh = new T.Mesh(merge(dots), matDot); scene.add(dotMesh); dots.forEach(function (g) { g.dispose(); }); }
    /* while a part is open, everything outside its well loses its accent */
    var anyOpen = pl.open.length > 0;
    Object.keys(regs).forEach(function (id) { var q = pl.parts[id]; regs[id].scope = !anyOpen || q.open || !!(q.parent && pl.parts[q.parent] && pl.parts[q.parent].open); });

    /* wiring: instanced per kind (rods, balls, cones), with per-instance colour and opacity. A piece is a
       run, a joint or an arrowhead; it lights when any link it carries is in focus. */
    var UP = new T.Vector3(0, 1, 0), mtx = new T.Matrix4(), qt = new T.Quaternion(), va = new T.Vector3(), vb = new T.Vector3(), vs = new T.Vector3();
    var KINDS = ['call', 'data', 'static'];
    var protos = { rod: new T.CylinderGeometry(1, 1, 1, 10, 1, true), ball: new T.SphereGeometry(1, 14, 10), cone: new T.ConeGeometry(1, 1, 18) };
    disposables.push(protos.rod, protos.ball, protos.cone);
    function fadeable(mat) { /* per-instance opacity on top of three.js's per-instance colour */
      mat.onBeforeCompile = function (sh) {
        sh.vertexShader = 'attribute float aOp;\nvarying float vOp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = aOp;');
        sh.fragmentShader = 'varying float vOp;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vOp;');
      };
      mat.customProgramCacheKey = function () { return 'r3-fadeable'; };
      return mat;
    }
    /* the wiring of a plan: its pieces and its meshes */
    function wire(p, bag) {
      var bins = {}, pieces = [], meshes = [];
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
      p.runs.forEach(function (r) {
        var pc = piece(r.kind, r.members, r.id);
        if (r.kind === 'data') beadsAlong(pc, r.pts, r.radius);
        else for (var i = 1; i < r.pts.length; i++) rod(pc, r.pts[i - 1], r.pts[i], r.radius);
      });
      p.joints.forEach(function (j) { ball(piece(j.kind, j.members, null), j.at, j.radius); });
      p.heads.forEach(function (hd) {
        var pc = piece(hd.kind, hd.members, null), dir = new T.Vector3().fromArray(hd.dir), tip = new T.Vector3().fromArray(hd.tip);
        bins[hd.kind].cone.push({ pc: pc, m: new T.Matrix4().compose(tip.addScaledVector(dir, -hd.length / 2), new T.Quaternion().setFromUnitVectors(UP, dir), new T.Vector3(hd.radius, hd.length, hd.radius)) });
      });
      KINDS.forEach(function (k) {
        ['rod', 'ball', 'cone'].forEach(function (shape) {
          var list = bins[k][shape]; if (!list.length) return;
          var geo = protos[shape].clone(), op = new T.InstancedBufferAttribute(new Float32Array(list.length).fill(1), 1);
          geo.setAttribute('aOp', op);
          var mat = fadeable(new T.MeshLambertMaterial({ color: 0xffffff, transparent: true })); (bag || disposables).push(mat, geo);
          var im = new T.InstancedMesh(geo, mat, list.length);
          list.forEach(function (it, i) { im.setMatrixAt(i, it.m); im.setColorAt(i, col(k === 'static' ? tok['static'] : tok.wire)); it.pc.inst.push({ im: im, i: i, op: op }); });
          im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.computeBoundingSphere();
          im.userData.kind = k; scene.add(im); meshes.push(im);
        });
      });
      return { pieces: pieces, meshes: meshes };
    }
    var wiring = wire(pl), pieces = wiring.pieces, wireMeshes = wiring.meshes;

    /* flow beads travel each call and data link's route through the bus */
    var flows = [];
    pl.links.forEach(function (l) {
      if (l.kind === 'static' || !l.route) return;
      var segs = [], total = 0;
      for (var i = 1; i < l.route.length; i++) { var d = Math.hypot(l.route[i][0] - l.route[i - 1][0], l.route[i][1] - l.route[i - 1][1], l.route[i][2] - l.route[i - 1][2]); segs.push(d); total += d; }
      var n = clamp(Math.round(total / TUNING.flow.per), 1, TUNING.flow.max);
      for (var j = 0; j < n; j++) flows.push({ link: l.id, kind: l.kind, pts: l.route, segs: segs, len: total, t: j / n, on: 1 });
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
        var r = regs[id]; r.eT = r.scope && (!focus || (focus.parts && focus.parts.has(id))) ? 1 : 0; if (instant) r.e = r.eT;
        r.ring.visible = id === selected && !morphing;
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
        var flowing = opt.flow && !morphing, FL = TUNING.flow;
        flows.forEach(function (b, i) {
          if (!flowing || !b.on || !kindsOn[b.kind]) { flowMesh.setMatrixAt(i, mtx.makeScale(0, 0, 0)); return; }
          b.t = (b.t + dt * FL.speed / b.len) % 1;
          var p = pointAt(b.pts, b.segs, b.t * b.len), f = Math.min(1, b.t * FL.edge, (1 - b.t) * FL.edge);
          flowMesh.setMatrixAt(i, mtx.makeScale(f, f, f).setPosition(p[0], p[1], p[2]));
        });
        flowMesh.instanceMatrix.needsUpdate = true;
        if (flowing && flows.some(function (b) { return b.on; })) busy = true;
      }
      return busy;
    }
    var kindsOn = { call: true, data: true, 'static': true };
    function setKinds(k) {
      kindsOn = k;
      wireMeshes.forEach(function (im) { im.visible = !!kindsOn[im.userData.kind]; });
    }
    function setTheme(name) {
      theme = name; tok = TOKENS[name]; lit = LIGHT[name]; loadColours();
      matBase.color.set(tok.base); matDot.color.set(tok.shadow);
      amb.intensity = lit.amb * Math.PI; key.intensity = lit.key * Math.PI; rim.intensity = lit.rim * Math.PI;
      halos.forEach(paintHalo); flowMat.color.set(tok.accent);
      Object.keys(regs).forEach(function (id) { var r = regs[id]; r.ring.material.color.set(tok.accent); applyPart(r); });
      pieces.forEach(applyPiece);
    }
    function resize(w, h) { Object.keys(regs).forEach(function (id) { regs[id].ring.material.resolution.set(w, h); }); }

    /* ---------- a change of scope, animated (section 7.3). This scene is drawn from the new plan; `morph`
       carries it from where the previous plan had everything, so nothing jumps:
       - a part in both plans slides from its old seat to its new one, and changes size (a part that opens
         shrinks into its tab, a part that closes grows back out of it);
       - an opened part's well grows out of the base it had, and the parts inside ride on it: they start
         small within that base and grow as it widens. Closing plays the same in reverse, with the old well
         and its parts drawn for the length of the change only;
       - each tray stretches from its old width to its new one, corners kept round;
       - the old wiring fades out before the parts have moved and the new wiring fades in once they have
         nearly arrived, both by the clock rather than by k, so no wire is seen hanging off a part that left
         it; flow rests until the end.
       step(k, t) poses everything at k (0 = the previous plan, 1 = this plan), t being the uneased share of
       the time gone (k when not given); at(id, which, out) says where
       a part's label anchor or centre is now; end() poses k = 1 and drops what was only passing through. */
    function morph(from, old) {
      if (!from || !from.parts || !from.trays) return null;
      var P0 = from.parts, P1 = pl.parts, k0acc = old && old.accents ? old.accents() : {};
      var jobs = [], movers = [], objs = [], rides = [], rideOf = {}, passing = [], bag = [], unculled = [], kNow = 0;
      var lerp = function (a, b, k) { return a + (b - a) * k; };
      var boxOf = function (b) { return { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 }; };
      var lerpBox = function (A, B, k) { return { x0: lerp(A.x0, B.x0, k), x1: lerp(A.x1, B.x1, k), z0: lerp(A.z0, B.z0, k), z1: lerp(A.z1, B.z1, k) }; };
      var sameBox = function (A, B) { return Math.abs(A.x0 - B.x0) + Math.abs(A.x1 - B.x1) + Math.abs(A.z0 - B.z0) + Math.abs(A.z1 - B.z1) < 1e-6; };
      var stretchTo = function (v, a, b, R) { v[0] = stretch(v[0], a.x0, a.x1, b.x0, b.x1, R); v[2] = stretch(v[2], a.z0, a.z1, b.z0, b.z1, R); };
      var noCull = function (o) { if (o.frustumCulled) { o.frustumCulled = false; unculled.push(o); } };
      /* a geometry whose vertices move between map(vertex) at k = 0 and where they are at k = 1 (or, with
         `back`, from where they are to map(vertex)) */
      function vjob(mesh, map, back) {
        var attr = mesh.geometry.attributes.position, b = attr.array.slice(), a = new Float32Array(b.length), v = [0, 0, 0];
        for (var i = 0; i < b.length; i += 3) { v[0] = b[i]; v[1] = b[i + 1]; v[2] = b[i + 2]; map(v, i / 3); a[i] = v[0]; a[i + 1] = v[1]; a[i + 2] = v[2]; }
        jobs.push(back ? { attr: attr, a: b, b: a } : { attr: attr, a: a, b: b }); noCull(mesh);
      }
      /* a flat object (a painted shadow) carried from one box to another */
      function carry(o, A, B, y0, y1) {
        var cx = function (q) { return (q.x0 + q.x1) / 2; }, cz = function (q) { return (q.z0 + q.z1) / 2; };
        objs.push({ o: o, p0: [cx(A), y0, cz(A)], p1: [cx(B), y1, cz(B)], s0: [(A.x1 - A.x0) / (B.x1 - B.x0), (A.z1 - A.z0) / (B.z1 - B.z0)], s1: [1, 1], ref: [B.x1 - B.x0, B.z1 - B.z0] });
      }
      /* the box a part's base covers in a plan, and the box its well covers */
      var baseBox = function (q) { return boxOf(q.base); };

      /* trays */
      var T0 = {}; from.trays.forEach(function (t) { T0[t.id] = t; });
      vjob(trayMesh, function (v, i) {
        for (var r = 0; r < trayRanges.length; r++) {
          var R = trayRanges[r]; if (i < R.a || i >= R.b) continue;
          var o = T0[R.tr.id]; if (o) { stretchTo(v, R.tr.extent, o.extent, S.corner + .02); v[1] += o.floor - R.tr.floor; }
          return;
        }
      });

      /* rides: what stands inside a well that opens or closes, posed as one group */
      function ride(id, ref, A, B, y0, y1, yRef) {
        var g = new T.Group(); scene.add(g);
        var rd = { id: id, grp: g, ref: ref, A: A, B: B, y0: y0, y1: y1, yRef: yRef }; rides.push(rd); return rd;
      }
      function poseRide(rd, k) {
        var Bk = lerpBox(rd.A, rd.B, k), ref = rd.ref;
        var u = Math.max(1e-3, Math.min((Bk.x1 - Bk.x0) / (ref.x1 - ref.x0), (Bk.z1 - Bk.z0) / (ref.z1 - ref.z0)));
        rd.grp.position.set((Bk.x0 + Bk.x1) / 2 - u * (ref.x0 + ref.x1) / 2, lerp(rd.y0, rd.y1, k) - u * rd.yRef, (Bk.z0 + Bk.z1) / 2 - u * (ref.z0 + ref.z1) / 2);
        rd.grp.scale.set(u, u, u); rd.grp.updateMatrixWorld(true);
      }
      /* the nearest ancestor of a part that both plans show */
      var shownIn = function (id, A, B) { for (var p = A[id] && A[id].parent; p; p = A[p] && A[p].parent) if (B[p]) return p; return null; };

      Object.keys(P1).forEach(function (id) {
        var q1 = P1[id], q0 = P0[id], Pr = regs[id].P;
        if (!q0) return; /* a part coming in: it rides its well, below */
        if (k0acc[id] != null) regs[id].e = k0acc[id];
        var r = q0.scale / q1.scale, L0 = q0.local, L1 = q1.local;
        movers.push({ grp: Pr.grp, p0: [q0.x, q0.floor, q0.z], p1: [q1.x, q1.floor, q1.z], led: Pr.ledDot,
          l0: q0.entry ? [q0.entry[0] - q0.x, PT.pedestal, q0.entry[2] - q0.z] : null, l1: q1.entry ? [q1.entry[0] - q1.x, PT.pedestal, q1.entry[2] - q1.z] : null });
        if (Math.abs(r - 1) > 1e-6 || !sameBox(L0, L1)) {
          var body = function (v) { v[0] *= r; v[1] = PT.pedestal + (v[1] - PT.pedestal) * r; v[2] *= r; };
          vjob(Pr.body, function (v, i) { if (i < Pr.nb) body(v); else stretchTo(v, L1, L0, PT.baseRound + .01); });
          vjob(Pr.acc, body);
          if (Pr.glow) carry(Pr.glow, boxOf(L0), boxOf(L1), Pr.glow.position.y, Pr.glow.position.y);
        }
        /* its well: grown out of its base when it opens, resized when it stays open, shrunk into its base when it closes */
        if (q1.open && !q0.open) {
          var Wl = wells[id], W1 = boxOf(q1.well), B0 = baseBox(q0);
          vjob(Wl.mesh, function (v) { stretchTo(v, W1, B0, S.wellCorner + .01); v[1] += q0.floor - q1.floor; });
          carry(Wl.paint, B0, W1, q0.floor + .003, q1.floor + .003);
          rideOf[id] = ride(id, W1, B0, W1, q0.floor, q1.floor, q1.floor);
        } else if (q1.open && q0.open && !sameBox(q0.well, q1.well)) {
          vjob(wells[id].mesh, function (v) { stretchTo(v, q1.well, q0.well, S.wellCorner + .01); v[1] += q0.floor - q1.floor; });
          carry(wells[id].paint, boxOf(q0.well), boxOf(q1.well), q0.floor + .003, q1.floor + .003);
        } else if (q0.open && !q1.open) {
          var W0 = boxOf(q0.well), B1 = baseBox(q1), gone = makeWell(q0, scene, bag);
          passing.push(gone.mesh, gone.paint);
          vjob(gone.mesh, function (v) { stretchTo(v, W0, B1, S.wellCorner + .01); v[1] += q1.floor - q0.floor; }, true);
          carry(gone.paint, W0, B1, q0.floor + .003, q1.floor + .003);
          rideOf[id] = ride(id, W0, W0, B1, q0.floor, q1.floor, q0.floor);
        }
      });
      /* parts coming in ride the well of the part that opened; their own wells ride with them */
      Object.keys(P1).forEach(function (id) {
        if (P0[id]) return;
        var rd = rideOf[shownIn(id, P1, P0)]; if (!rd) return;
        rideOf[id] = rd; rd.grp.add(regs[id].P.grp);
        if (wells[id]) { rd.grp.add(wells[id].mesh); rd.grp.add(wells[id].paint); }
      });
      /* parts going out ride the well of the part that closed, drawn from the previous plan */
      var accentOf = function (id) { var e = k0acc[id] != null ? k0acc[id] : 1; return '#' + col(tok.mute).lerp(col(tok.accent), e).getHexString(); };
      Object.keys(P0).forEach(function (id) {
        if (P1[id]) return;
        var rd = rideOf[shownIn(id, P0, P1)]; if (!rd) return;
        var q0 = P0[id], P = makePart(q0, rd.grp, bag, accentOf(id));
        if (q0.well) makeWell(q0, rd.grp, bag);
        P.ring.visible = false;
      });
      rides.forEach(function (rd) { passing.push(rd.grp); });

      /* the dots on closed parts that can be opened travel with their part */
      var dotJob = null;
      if (dotMesh) {
        var dAttr = dotMesh.geometry.attributes.position, dB = dAttr.array.slice(), dA = dB.slice(), dRide = [], v3 = [0, 0, 0];
        Object.keys(dotRanges).forEach(function (id) {
          var R = dotRanges[id], q0 = P0[id], q1 = P1[id];
          if (rideOf[id] && !q0) { dRide.push({ R: R, rd: rideOf[id] }); return; }
          if (!q0) return;
          for (var i = R.a * 3; i < R.b * 3; i += 3) {
            v3[0] = dB[i] - q1.x; v3[1] = dB[i + 1] - q1.floor; v3[2] = dB[i + 2] - q1.z;
            stretchTo(v3, q1.local, q0.local, PT.baseRound + .01);
            dA[i] = v3[0] + q0.x; dA[i + 1] = v3[1] + q0.floor; dA[i + 2] = v3[2] + q0.z;
          }
        });
        dotJob = { attr: dAttr, a: dA, b: dB, ride: dRide }; noCull(dotMesh);
      }

      /* the wiring: the old plan's fades out, this plan's fades in */
      var oldWires = wire(from, bag).meshes;
      oldWires.forEach(function (im) { passing.push(im); });
      var MW = TUNING.morphWires;
      var wireIn = function (t) { return smooth(clamp((t - MW.inFrom) / (1 - MW.inFrom), 0, 1)); }, wireOut = function (t) { return 1 - smooth(clamp(t / MW.outBy, 0, 1)); };

      morphing = true;
      Object.keys(regs).forEach(function (id) { regs[id].ring.visible = false; });
      var v = new T.Vector3();
      function step(k, t) {
        kNow = k; if (t == null) t = k;
        jobs.forEach(function (j) { var o = j.attr.array; for (var i = 0; i < o.length; i++) o[i] = j.a[i] + (j.b[i] - j.a[i]) * k; j.attr.needsUpdate = true; });
        movers.forEach(function (m) {
          m.grp.position.set(lerp(m.p0[0], m.p1[0], k), lerp(m.p0[1], m.p1[1], k), lerp(m.p0[2], m.p1[2], k));
          if (m.led && m.l0 && m.l1) m.led.position.set(lerp(m.l0[0], m.l1[0], k), m.l1[1], lerp(m.l0[2], m.l1[2], k));
        });
        objs.forEach(function (c) {
          c.o.position.set(lerp(c.p0[0], c.p1[0], k), lerp(c.p0[1], c.p1[1], k), lerp(c.p0[2], c.p1[2], k));
          c.o.scale.set(lerp(c.s0[0], c.s1[0], k), lerp(c.s0[1], c.s1[1], k), 1);
        });
        rides.forEach(function (rd) { poseRide(rd, k); });
        if (dotJob) {
          var o = dotJob.attr.array, a = dotJob.a, b = dotJob.b;
          for (var i = 0; i < o.length; i++) o[i] = a[i] + (b[i] - a[i]) * k;
          dotJob.ride.forEach(function (d) {
            for (var j = d.R.a * 3; j < d.R.b * 3; j += 3) { v.set(b[j], b[j + 1], b[j + 2]).applyMatrix4(d.rd.grp.matrixWorld); o[j] = v.x; o[j + 1] = v.y; o[j + 2] = v.z; }
          });
          dotJob.attr.needsUpdate = true;
        }
        /* a wire at no opacity is hidden outright, or it would still hide what lies behind it */
        var wi = wireIn(t), wo = wireOut(t);
        wireMeshes.forEach(function (im) { im.material.opacity = wi; im.visible = wi > .001 && !!kindsOn[im.userData.kind]; });
        oldWires.forEach(function (im) { im.material.opacity = wo; im.visible = wo > .001 && !!kindsOn[im.userData.kind]; });
      }
      function at(id, which, out) {
        var q1 = P1[id], p = q1 && q1[which]; if (!p) return null;
        var rd = rideOf[id];
        if (rd && !P0[id]) { v.set(p[0], p[1], p[2]).applyMatrix4(rd.grp.matrixWorld); out[0] = v.x; out[1] = v.y; out[2] = v.z; return out; }
        var q0 = P0[id], p0 = q0 && q0[which]; if (!p0) return null;
        for (var i = 0; i < 3; i++) out[i] = p0[i] + (p[i] - p0[i]) * kNow;
        return out;
      }
      function end() {
        if (!morphing) return;
        step(1); morphing = false;
        /* what came in leaves its ride for the scene, as it stands; what was passing through goes */
        rides.forEach(function (rd) { rd.grp.children.slice().forEach(function (o) { if (regs[o.userData.id] || o.userData.keep) scene.attach(o); }); });
        passing.forEach(function (o) {
          if (o.parent) o.parent.remove(o);
          o.traverse(function (n) { if (n.geometry) n.geometry.dispose(); });
        });
        bag.forEach(function (d) { if (d.dispose) d.dispose(); });
        unculled.forEach(function (o) { o.frustumCulled = true; });
        wireMeshes.forEach(function (im) { im.material.opacity = 1; im.visible = !!kindsOn[im.userData.kind]; });
        Object.keys(regs).forEach(function (id) { regs[id].ring.visible = id === selected; });
      }
      /* the ride carries the incoming parts' groups and wells; mark them so end() hands them back */
      Object.keys(regs).forEach(function (id) { regs[id].P.grp.userData.id = id; });
      Object.keys(wells).forEach(function (id) { wells[id].mesh.userData.keep = true; wells[id].paint.userData.keep = true; });
      step(0);
      return { step: step, at: at, end: end };
    }

    function dispose() {
      scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      disposables.forEach(function (d) { if (d.dispose) d.dispose(); });
    }
    return {
      kind: 'webgl', pickables: pick, setFocus: setFocus, tick: tick, setTheme: setTheme, resize: resize, dispose: dispose, setKinds: setKinds, morph: morph,
      lit: function () { return pieces.filter(function (pc) { return pc.run && pc.hT === 1 && kindsOn[pc.kind]; }).map(function (pc) { return pc.run; }); },
      accents: function () { var o = {}; Object.keys(regs).forEach(function (id) { if (!regs[id].ghost) o[id] = regs[id].eT; }); return o; },
      markers: function () { return dots.length; },
      flowing: function () { return flows.length > 0; },
      baseColour: function () { return tok.base; }
    };
  }

  /* ================================================================ the flat view: the same plan as a front elevation in SVG

     Used without WebGL. Each tray is a shelf, each part a flat raised key carrying its role glyph, rails hang
     under each shelf, risers stand between them and taps drop from the keys. Every position comes from the plan,
     so a link lights the same path here as in the 3D view. Built with createElementNS only; colours are the
     style's CSS variables, so a theme switch costs nothing. */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function drawFlat(ctx, pl) {
    var root = ctx.root, FL = TUNING.flat, PT = TUNING.parts, D = TUNING.drill, S = TUNING.stack;
    var mk = function (tag, attrs, parent) {
      var e = document.createElementNS(SVGNS, tag);
      Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] != null) e.setAttribute(k, attrs[k]); });
      if (parent) parent.append(e);
      return e;
    };
    var f2 = function (x) { return Math.round(x * 1000) / 1000; };
    var defs = mk('defs', null, root);
    /* raised: a dark shadow away from the light and a light one toward it; pressed: the same, inside */
    var up = mk('filter', { id: 'r3f-up', x: '-40%', y: '-40%', width: '180%', height: '180%' }, defs);
    mk('feDropShadow', { dx: FL.shadow, dy: -FL.shadow, stdDeviation: FL.blur, 'class': 'r3f-dk' }, up);
    mk('feDropShadow', { dx: -FL.shadow, dy: FL.shadow, stdDeviation: FL.blur, 'class': 'r3f-lt' }, up);
    var down = mk('filter', { id: 'r3f-in', x: '-20%', y: '-20%', width: '140%', height: '140%' }, defs);
    mk('feComponentTransfer', { 'in': 'SourceAlpha', result: 'inv' }, down).append(mk('feFuncA', { type: 'table', tableValues: '1 0' }));
    [['dk', 1, 'a'], ['lt', -1, 'b']].forEach(function (q) {
      mk('feOffset', { 'in': 'inv', dx: q[1] * FL.shadow * .7, dy: -q[1] * FL.shadow * .7, result: 'o' + q[2] }, down);
      mk('feGaussianBlur', { 'in': 'o' + q[2], stdDeviation: FL.blur * .7, result: 'g' + q[2] }, down);
      mk('feFlood', { 'class': 'r3f-' + q[0] + 'f', result: 'c' + q[2] }, down);
      mk('feComposite', { 'in': 'c' + q[2], in2: 'g' + q[2], operator: 'in', result: 's' + q[2] }, down);
      mk('feComposite', { 'in': 's' + q[2], in2: 'SourceAlpha', operator: 'in', result: 'i' + q[2] }, down);
    });
    var merge2 = mk('feMerge', null, down);
    ['SourceGraphic', 'ia', 'ib'].forEach(function (n) { mk('feMergeNode', { 'in': n }, merge2); });

    var gShelf = mk('g', { 'class': 'r3f-shelves' }, root), gWell = mk('g', { 'class': 'r3f-wells' }, root);
    var gKey = mk('g', { 'class': 'r3f-keys' }, root), gWire = mk('g', { 'class': 'r3f-wires' }, root);
    var rrect = function (x0, y0, x1, y1, r, attrs, parent) {
      return mk('rect', Object.assign({ x: f2(x0), y: f2(y0), width: f2(Math.max(0, x1 - x0)), height: f2(Math.max(0, y1 - y0)), rx: f2(r) }, attrs), parent);
    };
    pl.trays.forEach(function (tr) {
      var e = tr.extent;
      rrect(e.x0, e.y0, e.x1, e.y1, FL.shelfRound, { 'class': 'r3f-shelf', filter: 'url(#r3f-up)' }, gShelf);
    });

    /* wells first, deepest last, then the keys standing in them */
    var ids = Object.keys(pl.parts).sort(function (a, b) { return pl.parts[a].depth - pl.parts[b].depth || (a < b ? -1 : 1); });
    var keys = {};
    ids.forEach(function (id) {
      var q = pl.parts[id]; if (!q.open) return;
      var top = q.floor + FL.wellMin;
      ids.forEach(function (k) { var c = pl.parts[k]; for (var o = c; o && o.parent; o = pl.parts[o.parent]) if (o.parent === id) { top = Math.max(top, c.top + FL.wellHead); break; } });
      rrect(q.base.x0, q.floor - FL.wellSink, q.base.x1, top, FL.keyRound, { 'class': 'r3f-well', filter: 'url(#r3f-in)', 'data-id': id }, gWell);
    });
    ids.forEach(function (id) {
      var q = pl.parts[id], b = q.tab || q.base, g = mk('g', { 'class': 'r3f-part' + (q.isExternal ? ' is-ext' : ''), 'data-id': id }, gKey);
      var y0 = q.isExternal ? q.floor : q.floor, y1 = q.top;
      rrect(b.x0, y0, b.x1, y1, q.isExternal ? Math.min(FL.extRound, (b.x1 - b.x0) / 2) : FL.keyRound, { 'class': 'r3f-key', filter: q.isExternal ? null : 'url(#r3f-up)' }, g);
      var ring = rrect(b.x0 - FL.ring, y0 - FL.ring, b.x1 + FL.ring, y1 + FL.ring, FL.keyRound + FL.ring, { 'class': 'r3f-ring' }, g);
      var cx = (q.body.x0 + q.body.x1) / 2, cy = (y0 + PT.pedestal + y1) / 2, k = Math.min(b.x1 - b.x0, y1 - y0) * FL.glyph / 16;
      var gl = mk('g', { 'class': 'r3f-glyph', transform: 'translate(' + f2(cx) + ' ' + f2(cy) + ') scale(' + f2(k) + ' ' + f2(-k) + ') translate(-8 -8)' }, g);
      mk('path', { d: GLYPH[roleOf(q.role)] }, gl);
      if (q.entry) mk('circle', { 'class': 'r3f-entry', cx: f2(q.entry[0]), cy: f2(q.floor + PT.pedestal / 2), r: FL.entry }, g);
      q.markers.forEach(function (m) { mk('circle', { 'class': 'r3f-mark', cx: f2(m[0]), cy: f2(q.floor + FL.markY), r: D.markerR * FL.markScale }, g); });
      keys[id] = { g: g, ring: ring, scope: true, e: 1 };
    });
    var anyOpen = pl.open.length > 0;
    Object.keys(keys).forEach(function (id) { var q = pl.parts[id]; keys[id].scope = !anyOpen || q.open || !!(q.parent && pl.parts[q.parent] && pl.parts[q.parent].open); });

    /* wiring: one path per run, then joints and arrowheads, each knowing which links pass through it */
    var pieces = [];
    var poly = function (pts) {
      var out = [];
      pts.forEach(function (p) { var o = out[out.length - 1]; if (!o || Math.abs(o[0] - p[0]) + Math.abs(o[1] - p[1]) > 1e-4) out.push([p[0], p[1]]); });
      return out;
    };
    pl.runs.forEach(function (r) {
      var pts = poly(r.pts); if (pts.length < 2) return;
      var w = FL.wire[r.kind] + FL.per * Math.min(r.members.length - 1, TUNING.wiring.boreCap);
      var e = mk('path', { 'class': 'r3f-run k-' + r.kind, 'data-run': r.id, d: 'M' + pts.map(function (p) { return f2(p[0]) + ' ' + f2(p[1]); }).join('L'),
        'stroke-width': w, 'vector-effect': 'non-scaling-stroke' }, gWire);
      pieces.push({ el: e, members: r.members, run: r.id, kind: r.kind, on: false });
    });
    pl.joints.forEach(function (j) {
      var e = mk('path', { 'class': 'r3f-joint k-' + j.kind, d: 'M' + f2(j.at[0]) + ' ' + f2(j.at[1]) + 'h0', 'stroke-width': f2(FL.joint * j.radius / TUNING.wiring.bore[j.kind] * FL.wire[j.kind] / 2), 'vector-effect': 'non-scaling-stroke' }, gWire);
      pieces.push({ el: e, members: j.members, run: null, kind: j.kind, on: false });
    });
    pl.heads.forEach(function (hd) {
      var dx = Math.abs(hd.dir[0]) > .5 ? hd.dir[0] : 0, dy = dx ? 0 : 1, L = hd.length * FL.head, R = hd.radius * FL.head;
      var tx = hd.tip[0], ty = hd.tip[1], bx = tx - dx * L, by = ty - dy * L;
      var e = mk('path', { 'class': 'r3f-head k-' + hd.kind, d: 'M' + f2(tx) + ' ' + f2(ty) + 'L' + f2(bx - dy * R) + ' ' + f2(by + dx * R) + 'L' + f2(bx + dy * R) + ' ' + f2(by - dx * R) + 'Z' }, gWire);
      pieces.push({ el: e, members: hd.members, run: null, kind: hd.kind, on: false });
    });

    var kindsOn = { call: true, data: true, 'static': true };
    function setFocus(f) {
      var focus = f && (f.parts || f.links) ? f : null, selected = f && f.selected || null;
      Object.keys(keys).forEach(function (id) {
        var k = keys[id]; k.e = k.scope && (!focus || (focus.parts && focus.parts.has(id))) ? 1 : 0;
        k.g.classList.toggle('is-dim', !k.e); k.ring.classList.toggle('is-on', id === selected);
      });
      pieces.forEach(function (pc) {
        pc.on = !!(focus && focus.links && pc.members.some(function (m) { return focus.links.has(m); }));
        pc.el.classList.toggle('is-on', pc.on); pc.el.classList.toggle('is-off', !!focus && !pc.on);
      });
    }
    function setKinds(k) {
      kindsOn = k;
      ['call', 'data', 'static'].forEach(function (kind) { root.classList.toggle('r3f-no-' + kind, !kindsOn[kind]); });
    }
    return {
      kind: 'svg', pickables: [], setFocus: setFocus, setKinds: setKinds,
      tick: function () { return false; }, setTheme: function () {}, resize: function () {},
      dispose: function () { root.replaceChildren(); },
      lit: function () { return pieces.filter(function (pc) { return pc.run && pc.on && kindsOn[pc.kind]; }).map(function (pc) { return pc.run; }); },
      accents: function () { var o = {}; Object.keys(keys).forEach(function (id) { if (!pl.parts[id].isExternal) o[id] = keys[id].e; }); return o; },
      markers: function () { return root.querySelectorAll('.r3f-mark').length; },
      runElement: function (id) { return root.querySelector('[data-run="' + id + '"]'); },
      flowing: function () { return false; }, baseColour: function () { return TOKENS[ctx.theme].base; }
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
      viewNames: { 'default': 'Stack', second: 'Front' },
      flat: { projection: 'front elevation', name: 'Flat' }
    },
    footprint: FOOTPRINT,
    measure: measure, measureFallback: measureFallback,
    plan: plan, draw: draw, drawFlat: drawFlat
  });
})();
