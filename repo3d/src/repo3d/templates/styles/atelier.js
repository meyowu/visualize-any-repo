/* repo3d style: Atelier, a tower of glass floors (PROMPT.md section 8A).
   This file is the only one that knows the look: the tokens of both themes, the TUNING table, the solid for
   each role, the arrangement of layers in space and where wiring runs. It knows nothing about any
   particular repository.

   The scene is built around one vertical axis, the datum. Each layer is a round glass floor on it; its parts
   stand on a ring near the rim, and outside systems stand on pads beyond it, on the right. Wiring follows the
   tower's three axes: around it (rails, as arcs hung just outside a floor's rim), up it (risers, standing outside
   the rims between floors) and out from it (taps, from each part out over the rim to its rail).

   It has two halves that never mix:
   - plan(input) is a pure function from the parts and links in scope to plain data: floor spacing, ring order,
     part positions, buses, slots, rails, risers, taps and each link's route. No three.js. The 3D view and the
     flat view (an axonometric drawing at the default angle) both draw this very data.
   - draw(ctx, plan) turns a plan into three.js objects and returns a handle the engine drives (focus, theme,
     flow, picking). Parts are white ceramic drawn with ink edges; each floor, and the one coloured piece of
     each part on it, carries its layer's hue. */
(function () {
  'use strict';
  var R3 = window.Repo3D;

  /* ---------- the one table of constants. Lengths in scene units (a part is about one unit across), angles in
     degrees, times in milliseconds, label sizes in CSS pixels. The engine reads its timings and label rules here too. */
  var TUNING = {
    tower: {
      floorMin: 3.2, ringMin: 2.1, gap: .8, rim: .5, rimIn: .12, thick: .08, edge: .02,
      gapBase: 2.3, headroom: .3, captionOff: .55,
      sweeps: 6, turns: 72, labelW: 2.4, labelH: .5, labelLift: .25,
      extGap: .6, extSpacing: .8, extSpan: 80, extLoose: [1, 1.35, 1.7], extTurns: 40, riserGap: .42, riserSkew: .8, riserClear: .25,
      datumOver: 1.25, dialDrop: .55, dialR: .64, dialTicks: 36, ticks: 72, tickLong: .16, tickShort: .07, dashR: .5
    },
    drill: {
      child: .72, pitch: 1.75, tab: .5, tabPad: .16, wellGap: .3, wellEnd: .3, nestInset: .12, lip: .02, wellTaps: .9,
      markerR: .04, markerStep: .13, markerMax: 6, markerInset: .11
    },
    parts: {
      size: 1.12, scale0: .74, scale1: .46, extScale: .72, pad: .14, padH: .05, unknownWeight: .5, entryRoom: .14,
      entryGap: .075, labelLift: .05, selectGrow: .13, ringWidth: 2.4, entryWidth: 2, shadow: 1.45
    },
    wiring: {
      linkY: .15, slot0: .3, slotStep: .1, rail0: .14, turn: .17, turnSteps: 6, arcStep: 3, arcSnap: .004,
      tapStep: .22, tapInset: .3, bore: { call: .02, data: .026, 'static': .01 }, borePer: .004, boreCap: 6,
      beadGrid: .11, beadEdge: .05, joint: 1.7, leave: 2, headInset: .8,
      head: { call: [.2, .07], data: [.2, .07], 'static': [.15, .05] }, staticCap: 12
    },
    focus: { fade: .07, edgeDim: .25, ease: 11, settle: .003 },
    flow: { radius: .05, speed: 1.5, per: 3.2, max: 3, edge: 8 },
    camera: {
      projection: 'orthographic', az: -30, el: 18, secondAz: 0, secondEl: 5, minEl: 2, maxEl: 70, margin: 1.03,
      glide: 700, fitMaxScale: 1.2, minZoom: .2, maxZoom: 8, frameMinSpan: 6, tourSpan: 1.6, near: .01, far: 600, distance: 120,
      damping: .09, rotateSpeed: .6, zoomSpeed: .7, padTop: 84, padBottom: 76, narrow: 880, maxPadTop: .45, maxPadBottom: .2,
      lightEl: 52, lightTurn: 40, lightDistance: 40, labelAllow: [.95, 1.3], captionAllow: [.5, 3.1]
    },
    labels: {
      gap: 7, size: 12, fullAt: 56, floor: .7, ceil: 1.2, step: .05, captionFloor: .8, far: .72, settle: 140,
      slots: [[0, 0], [0, -1.1], [-.5, .95], [.5, .95], [0, -2.2], [-.55, -1.1], [.55, -1.1], [-1.05, 0], [1.05, 0], [0, 1.9]], farSlots: 2, slotPadX: 22, slotPadY: 5,
      box: [3, 2], edge: 4, hoverSlop: 22, revealPx: 12, dim: .3, runSlop: 7
    },
    flat: {
      wire: { call: 1.7, data: 2.3, 'static': 1 }, per: .3, joint: 1.2, head: 1.15, glyph: .46, body: .62, entry: .06,
      circle: 72, wheel: .0015, results: 8
    },
    pixelRatioCap: 2
  };

  /* ---------- tokens (section 8A.2). Every colour of the page and the scene comes from here. The six floor hues
     colour the floors and the coloured piece of each part; the six caption inks are the same hues made dark (or
     light) enough to read as text. */
  var TOKENS = {
    light: {
      base: '#f4f0e8', ink: '#2b3038', ink2: '#5b6069', accentChrome: '#2a4fc4', accent: '#2f55d4', mute: '#b8b1a3',
      wire: '#5c6c8c', data: '#25756f', 'static': '#a49e91', signal: '#d98a1f', shadow: '#d6cebf', highlight: '#ffffff',
      ceramic: '#fbfaf6', line: '#d3ccbe', wash: '#ebe5d9',
      floor0: '#35507a', floor1: '#3f7d75', floor2: '#b08326', floor3: '#a8553d', floor4: '#6f4a73', floor5: '#66763a',
      caption0: '#35507a', caption1: '#2f6a63', caption2: '#80600f', caption3: '#94452f', caption4: '#6f4a73', caption5: '#4f5c26'
    },
    dark: {
      base: '#121822', ink: '#dbe6fa', ink2: '#97a3b8', accentChrome: '#8fb0ff', accent: '#7ea2ff', mute: '#3d485b',
      wire: '#7d8fb3', data: '#5fc4b9', 'static': '#4f5a6d', signal: '#f0b24a', shadow: '#06080c', highlight: '#2a3444',
      ceramic: '#1d2635', line: '#2c3647', wash: '#19212e',
      floor0: '#8fb0e6', floor1: '#7fd1c3', floor2: '#e3bd68', floor3: '#ef9a7c', floor4: '#c59bd0', floor5: '#b6c77a',
      caption0: '#8fb0e6', caption1: '#7fd1c3', caption2: '#e3bd68', caption3: '#ef9a7c', caption4: '#c59bd0', caption5: '#b6c77a'
    }
  };
  var HUES = 6;
  /* light and material (section 8A.3): a sky and ground light, and a sun from the upper left of the default view */
  var LIGHT = {
    light: { sky: '#ffffff', ground: '#d9d2c4', hemi: 1.9, sun: 1.5, glass: .13, wall: .3, rim: .85, edge: .75, ghost: .28, ghostEdge: .7, shadow: .22, datum: .45 },
    dark: { sky: '#9db4e0', ground: '#0a0e16', hemi: 1.5, sun: 1.3, glass: .16, wall: .34, rim: .9, edge: .85, ghost: .3, ghostEdge: .75, shadow: 0, datum: .5 }
  };
  var CSSVAR = { base: '--r3-base', ink: '--r3-ink', ink2: '--r3-ink-2', accentChrome: '--r3-accent', accent: '--r3-accent-scene',
    mute: '--r3-mute', wire: '--r3-wire', data: '--r3-data', 'static': '--r3-static', signal: '--r3-signal', shadow: '--r3-shadow',
    highlight: '--r3-highlight', ceramic: '--r3-ceramic', line: '--r3-line', wash: '--r3-wash' };
  for (var hi = 0; hi < HUES; hi++) { CSSVAR['floor' + hi] = '--r3-floor-' + hi; CSSVAR['caption' + hi] = '--r3-caption-' + hi; }
  var FONT = '"Avenir Next", Avenir, "Segoe UI", Inter, system-ui, sans-serif';
  var SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Charter, "Bitstream Charter", Georgia, serif';
  var MONO = 'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, "Liberation Mono", monospace';

  /* the chrome: paper, ink hairlines instead of soft shadows, a serif for titles. studio.css says where things
     are; these rules say how they are drawn in this style. */
  function cssText() {
    var block = function (t) { return Object.keys(CSSVAR).map(function (k) { return CSSVAR[k] + ':' + t[k]; }).join(';'); };
    var hues = '';
    for (var i = 0; i < 4 * HUES; i++) {
      hues += '.r3-caption[data-index="' + i + '"] b{color:var(--r3-caption-' + (i % HUES) + ')}' +
        '.r3f-floor[data-hue="' + i + '"]{fill:var(--r3-floor-' + (i % HUES) + ');stroke:var(--r3-floor-' + (i % HUES) + ')}' +
        '.r3f-part[data-hue="' + i + '"] .r3f-foot{stroke:var(--r3-floor-' + (i % HUES) + ')}' +
        '.r3f-part[data-hue="' + i + '"] .r3f-glyph path{stroke:var(--r3-floor-' + (i % HUES) + ')}';
    }
    return ':root{color-scheme:light;' + block(TOKENS.light) + ';--r3-font:' + FONT + ';--r3-serif:' + SERIF + ';--r3-mono:' + MONO +
      ';--r3-caps:.14em;--r3-raised:0 0 0 1px var(--r3-line),0 8px 22px -16px var(--r3-shadow);--r3-raised-s:0 0 0 1px var(--r3-line)' +
      ';--r3-pressed:inset 0 0 0 1px var(--r3-line),inset 0 0 0 99px var(--r3-wash);--r3-pressed-s:inset 0 0 0 1px var(--r3-line),inset 0 0 0 99px var(--r3-wash)}' +
      ':root[data-theme="dark"]{color-scheme:dark;' + block(TOKENS.dark) + '}' +
      '.r3-brand h1{font:italic 500 30px/1.05 var(--r3-serif);letter-spacing:0}.r3-brand small{letter-spacing:.08em}' +
      '.r3-inspector{margin:0;border-radius:0;box-shadow:-1px 0 0 var(--r3-line)}' +
      '.r3-inspector h2{font:600 23px/1.18 var(--r3-serif);letter-spacing:0}' +
      '.r3-tour h3{font:600 18px/1.2 var(--r3-serif)}.r3-stats b{font:600 17px/1.1 var(--r3-serif)}' +
      '.r3-help h2,.r3-outline h2{font:600 17px/1.2 var(--r3-serif)}' +
      '.r3-btn,.r3-seg,.r3-search-input,.r3-kinds{border-radius:8px}.r3-seg button,.r3-kindbtn,.r3-crumb{border-radius:6px}.r3-scope{border-radius:9px}' +
      '.r3-stats,.r3-tour,.r3-cta,.r3-results,.r3-help,.r3-outline:focus-within{border-radius:10px}' +
      '.r3-label{box-shadow:0 0 0 1px var(--r3-line),0 2px 5px -3px var(--r3-shadow);font-weight:500}' +
      /* an outside system's label is paper, so the wiring passing behind it never strikes through its name */
      '.r3-label.is-ext{border:1px dashed var(--r3-ink-2);box-shadow:none;background:var(--r3-base)}' +
      '.r3-caption b{font-weight:600;letter-spacing:.14em}.r3-caption i{white-space:normal;max-width:16em}' +
      '.r3-kind--data line{stroke:var(--r3-data)}.r3-langbar i{background:var(--r3-ink)}' +
      /* the flat view */
      '.r3f-floor{fill-opacity:.1;stroke-width:1.2px;vector-effect:non-scaling-stroke}' +
      '.r3f-well{fill:var(--r3-ceramic);stroke:var(--r3-ink-2);stroke-width:.8px;vector-effect:non-scaling-stroke}' +
      '.r3f-datum{fill:none;stroke:var(--r3-ink-2);stroke-width:.8px;stroke-dasharray:4 4;vector-effect:non-scaling-stroke;opacity:.6}' +
      '.r3f-foot{fill:var(--r3-ceramic);stroke-width:1.2px;vector-effect:non-scaling-stroke}' +
      '.r3f-key{fill:var(--r3-ceramic);stroke:var(--r3-ink);stroke-width:.9px;vector-effect:non-scaling-stroke}' +
      '.r3f-part.is-ext .r3f-key,.r3f-part.is-ext .r3f-foot{fill:none;stroke:var(--r3-ink-2);stroke-dasharray:3 3}' +
      '.r3f-part.is-dim .r3f-key{stroke:var(--r3-mute)}.r3f-run.k-data,.r3f-joint.k-data{stroke:var(--r3-data)}.r3f-head.k-data{fill:var(--r3-data)}' +
      '.r3f-run.k-data{stroke-dasharray:0.1 4}' +
      '.r3f-run.is-on,.r3f-joint.is-on{stroke:var(--r3-accent-scene)}.r3f-head.is-on{fill:var(--r3-accent-scene)}' + hues;
  }

  /* role glyphs for the chrome, 16 by 16 (the card draws the same table) */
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
  var KINDMARK = { call: { width: 2, dash: null }, data: { width: 2.4, dash: '0.1 4.2', round: true }, 'static': { width: 1.1, dash: null } };

  /* Extents of each control at scale 1, foot at the origin, before it is turned to face the viewer, and r, the
     radius of the least circle round its foot that holds it. Used only where three.js is absent (the flat view);
     with three.js every extent is measured from the solid itself and a test checks that the two agree. */
  var FOOTPRINT = {
    'interface': [-.49, .49, -.3, .3, .951, .496], service: [-.46, .46, -.398, .398, .722, .46], library: [-.45, .45, -.33, .33, .82, .558],
    contract: [-.283, .283, -.283, .283, 1.228, .4], pipeline: [-.52, .52, -.28, .28, .65, .554], storage: [-.42, .42, -.42, .42, .637, .42],
    tooling: [-.46, .46, -.23, .23, .73, .514], platform: [-.53, .53, -.4, .4, .54, .664]
  };

  /* ================================================================ the plan: pure data, no three.js */

  var V3 = function (x, y, z) { return [x, y, z]; };
  var clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  var rad = function (d) { return d * Math.PI / 180; };
  var TAU = Math.PI * 2;
  var KINDORDER = { call: 0, data: 1, 'static': 2 };
  var norm = function (a) { return ((a % TAU) + TAU) % TAU; };
  /* the signed turn from a to b, in (-pi, pi] */
  var turn = function (a, b) { var d = norm(b - a); return d > Math.PI ? d - TAU : d; };
  var polar = function (r, a, y) { return [r * Math.cos(a), y, r * Math.sin(a)]; };
  /* the circular mean of some angles, or null when they cancel out */
  function meanAngle(list) {
    var x = 0, z = 0; list.forEach(function (a) { x += Math.cos(a); z += Math.sin(a); });
    return list.length && Math.hypot(x, z) > 1e-6 * list.length ? Math.atan2(z, x) : null;
  }
  function bore(kind, n) { var W = TUNING.wiring; return W.bore[kind] + W.borePer * Math.min(Math.max(0, n - 1), W.boreCap); }

  /* the default view: which way is across the screen, up it, and toward the viewer */
  function viewBasis(az, el) {
    var a = rad(az), e = rad(el);
    return { right: [Math.cos(a), 0, -Math.sin(a)], up: [-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a)],
      dir: [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)] };
  }
  var VIEW = viewBasis(TUNING.camera.az, TUNING.camera.el);
  var dot = function (p, v) { return p[0] * v[0] + p[1] * v[1] + p[2] * v[2]; };
  /* the flat view's projection: the default view, drawn flat. [across, up, toward the viewer] */
  function flatProject(p, out) { out = out || [0, 0, 0]; out[0] = dot(p, VIEW.right); out[1] = dot(p, VIEW.up); out[2] = dot(p, VIEW.dir); return out; }
  var TH_RIGHT = Math.atan2(VIEW.right[2], VIEW.right[0]), TH_FRONT = Math.atan2(VIEW.dir[2], VIEW.dir[0]);

  /* input: { layers: [{id}], parts: [{id, tray (the layer's index), role, weight, hasEntry, isExternal, children (a count),
     parent (the open part it stands in, or null), open}], links: [{id, from, to, kind}], measure(role) -> {x0, x1, z0, z1, top, r} }.
     Parts are given in authored order, parents before their children. */
  function plan(input) {
    var TW = TUNING.tower, PT = TUNING.parts, W = TUNING.wiring, D = TUNING.drill;
    var measure = input.measure || measureFallback, layers = input.layers, nT = layers.length;
    var P = {}, all = [];
    input.parts.forEach(function (p, i) {
      if (P[p.id]) return;
      all.push(P[p.id] = { id: p.id, layer: p.tray, tray: p.tray, role: p.role, isExternal: !!p.isExternal, hasEntry: !!p.hasEntry, weight: p.weight,
        children: p.children || 0, parentId: p.parent || null, open: !!p.open && !p.isExternal, auth: i, kids: [], m: measure(p.role) });
    });
    all.forEach(function (q) {
      var par = q.parentId ? P[q.parentId] : null;
      q.par = par && !q.isExternal && !par.isExternal ? par : null;
      if (q.par) q.par.kids.push(q);
    });
    all.forEach(function (q) { var d = 0, r = q; while (r.par) { r = r.par; d++; } q.depth = d; q.root = r; q.tray = r.tray; });
    var links = input.links.filter(function (l) { return P[l.from] && P[l.to] && l.from !== l.to; });

    /* opened parts: one per floor, and inside a well one per well; a part is shown only if every part around it is open */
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
    links = links.filter(function (l) { return P[l.from].shown && P[l.to].shown; });
    var adj = {};
    all.forEach(function (q) { adj[q.id] = []; });
    links.forEach(function (l) { var a = P[l.from], b = P[l.to]; adj[a.id].push(b.id); adj[b.id].push(a.id); });

    /* sizes: sqrt(files / largest sibling), clamped; a child at 72 % of the size it would have one level up; an
       open part keeps only a tab of its control. A part stands on a round pad that holds it whichever way it turns. */
    all.forEach(function (q) {
      var full = q.isExternal ? PT.extScale * PT.size : (PT.scale0 + PT.scale1 * clamp(q.weight, 0, 1)) * PT.size * Math.pow(D.child, q.depth);
      var s = q.scale = q.open ? full * D.tab : full;
      q.rb = q.m.r * s + PT.pad + (q.hasEntry ? PT.entryRoom : 0);
      q.height = PT.padH + q.m.top * s;
    });
    /* a well: an arc of the ring, as wide as its tallest guest; its tab at the start, then its children */
    function wellHalf(q) { var h = q.rb; q.kids.forEach(function (k) { h = Math.max(h, k.open ? wellHalf(k) + D.nestInset : k.rb); }); return h + D.tabPad; }
    function wellLen(q) { var len = 2 * q.rb + 2 * D.tabPad + D.wellEnd; q.kids.forEach(function (k) { len += slotLen(k); }); return len; }
    function slotLen(k) { return k.open ? wellLen(k) + 2 * D.wellGap : D.pitch; }

    /* floors: one per layer. Its parts stand on a ring near the rim; a lone closed part stands in the middle */
    var floors = layers.map(function (layer, k) {
      var items = all.filter(function (q) { return !q.par && !q.isExternal && q.tray === k; });
      var rbMax = items.reduce(function (m, q) { return q.open ? m : Math.max(m, q.rb); }, 0);
      var reach = items.reduce(function (m, q) { return Math.max(m, q.open ? wellHalf(q) : q.rb); }, 0);
      var need = items.map(function (q) { return q.open ? wellLen(q) + 2 * D.wellGap : 2 * rbMax + TW.gap; });
      return { k: k, id: layer.id, items: items, reach: reach, need: need, centre: items.length === 1 && !items[0].open };
    });
    var R = TW.floorMin;
    floors.forEach(function (f) {
      if (!f.items.length) return;
      if (f.centre) R = Math.max(R, f.items[0].rb + TW.rim);
      else R = Math.max(R, Math.max(TW.ringMin, f.need.reduce(function (s, x) { return s + x; }, 0) / TAU) + f.reach + TW.rim);
    });
    floors.forEach(function (f) { f.rho = f.centre || !f.items.length ? 0 : R - TW.rim - f.reach; });

    /* the floors stand one gap apart: room for the tallest part and the rails that hang under the floor above */
    var heightMax = all.reduce(function (m, q) { return Math.max(m, q.height); }, 0);
    /* buses, planned before anything is placed in height: every link joins the bus of its two floors and its
       kind, links along one floor included. A link to an open part leaves from the middle of its well's outer edge. */
    var buses = [], busOf = {}, linkOut = [];
    links.forEach(function (l) {
      var A = P[l.from], B = P[l.to];
      var rec = { id: l.id, kind: l.kind, from: l.from, to: l.to, direct: false, bus: null, lane: 0 };
      linkOut.push(rec);
      var st = Math.min(A.tray, B.tray), en = Math.max(A.tray, B.tray), key = st + ':' + en + ':' + l.kind, bus = busOf[key];
      if (!bus) {
        bus = busOf[key] = { id: 'bus:' + layers[st].id + '~' + layers[en].id + '~' + l.kind, upper: layers[st].id, lower: layers[en].id,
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
    /* slots: fewest floors spanned first, then upper floor, then kind; each takes the lowest slot no earlier
       overlapping bus holds. A bus's slot is how far out from the rim it runs, so a riser passes outside the rails
       it does not belong to. */
    buses.sort(function (a, b) { return (a.t - a.s) - (b.t - b.s) || a.s - b.s || KINDORDER[a.kind] - KINDORDER[b.kind]; });
    buses.forEach(function (bus, i) {
      var used = {};
      for (var j = 0; j < i; j++) { var o = buses[j]; if (o.s <= bus.t && bus.s <= o.t) used[o.slot] = true; }
      bus.slot = 0; while (used[bus.slot]) bus.slot++;
      bus.r = R + W.slot0 + W.slotStep * bus.slot;
    });
    var railsOn = floors.map(function () { return []; }), maxRails = 0;
    buses.forEach(function (bus) { railsOn[bus.s].push(bus); if (bus.t !== bus.s) railsOn[bus.t].push(bus); });
    railsOn.forEach(function (list) { list.sort(function (a, b) { return a.slot - b.slot; }); maxRails = Math.max(maxRails, list.length); });
    /* every rail under a floor hangs at one height: their slots already keep them apart, each at its own radius */
    var G = Math.max(TW.gapBase, heightMax + TW.thick + W.rail0 + W.bore.data * 2 + TW.headroom);
    var floorY = function (k) { return (nT - 1 - k) * G; };
    var railY = function (bus, k) { return floorY(k) - TW.thick - W.rail0; };
    all.forEach(function (q) { q.floor = floorY(q.tray); q.y = q.floor + W.linkY; q.top = q.floor + q.height; });

    /* where a point stands across the default view and up it: for ordering a ring so that labels have room */
    var screenOf = function (r, a, y) { var p = polar(r, a, y); return [dot(p, VIEW.right), dot(p, VIEW.up)]; };
    /* where a part standing at (r, a) would put its label and its body on screen, in the default view: the
       centre and half size of each, in scene units */
    var CE = Math.cos(rad(TUNING.camera.el)), SE = Math.sin(rad(TUNING.camera.el));
    var marksOf = function (q, r, a, k) {
      var foot = screenOf(r, a, floorY(k)), top = foot[1] + q.height * CE;
      return { L: [foot[0], top + TW.labelH / 2 + TW.labelLift], Lh: [TW.labelW / 2, TW.labelH / 2],
        B: [foot[0], foot[1] + q.height * CE / 2], Bh: [q.rb, q.height * CE / 2 + q.rb * SE] };
    };
    var cover = function (c1, h1, c2, h2) { return Math.max(0, 1 - Math.abs(c1[0] - c2[0]) / (h1[0] + h2[0])) * Math.max(0, 1 - Math.abs(c1[1] - c2[1]) / (h1[1] + h2[1])); };
    /* how much two parts would get in each other's way on screen: label over label, or a label over the other's body */
    var clashOf = function (m, o) { return cover(m.L, m.Lh, o.L, o.Lh) + cover(m.L, m.Lh, o.B, o.Bh) + cover(o.L, o.Lh, m.B, m.Bh); };
    function placeRing(f, order, phi) {
      var n = f.items.length, alpha = f.need.map(function (L) { return L / f.rho; }), slack = TAU - alpha.reduce(function (s, x) { return s + x; }, 0), a = phi;
      order.forEach(function (i) { var q = f.items[i], span = alpha[i] + slack / n; q.th0 = a; q.th = a + span / 2; q.th1 = a + span; a += span; });
    }
    floors.forEach(function (f) {
      f.items.forEach(function (q) { q.ringR = f.rho; q.th = 0; });
      if (f.rho) placeRing(f, f.items.map(function (_, i) { return i; }), 0);
    });
    /* rings: order each floor so parts stand near what they talk to. Six alternating sweeps, each ordering a ring
       by the mean direction of what its parts link to on other floors (outside systems stand on the right), then
       turning it to the first of 72 positions where labels crowd least, nearest those directions. */
    var partnerAngles = function (q) {
      var out = [];
      adj[q.id].forEach(function (oid) {
        var o = P[oid].root;
        if (o === q) return;
        if (o.isExternal) out.push(TH_RIGHT); else if (o.tray !== q.tray && o.ringR) out.push(o.th);
      });
      return out;
    };
    for (var sweep = 0; sweep < TW.sweeps; sweep++) {
      var ks = floors.map(function (_, k) { return k; });
      if (sweep % 2) ks.reverse();
      ks.forEach(function (k) {
        var f = floors[k], n = f.items.length;
        if (!f.rho) return;
        var want = f.items.map(function (q) { var ang = []; q.kids.forEach(function (c) { ang = ang.concat(partnerAngles(c)); }); return meanAngle(partnerAngles(q).concat(ang)); });
        var order = f.items.map(function (_, i) { return i; }).sort(function (a, b) {
          var wa = want[a] == null ? f.items[a].th : want[a], wb = want[b] == null ? f.items[b].th : want[b];
          return norm(wa) - norm(wb) || a - b;
        });
        /* the parts of the floors above and below, as they stand now */
        var others = [];
        [k - 1, k + 1].forEach(function (j) {
          if (j >= 0 && j < nT) floors[j].items.forEach(function (o) { others.push(marksOf(o, o.ringR || 0, o.th, j)); });
        });
        var best = null;
        for (var j = 0; j < TW.turns; j++) {
          placeRing(f, order, j * TAU / TW.turns);
          var clash = 0, cost = 0, at = f.items.map(function (q) { return marksOf(q, f.rho, q.th, k); });
          for (var a = 0; a < n; a++) {
            for (var b = a + 1; b < n; b++) clash += clashOf(at[a], at[b]);
            for (var o = 0; o < others.length; o++) clash += clashOf(at[a], others[o]);
          }
          f.items.forEach(function (q, i) { if (want[i] != null) cost += Math.pow(turn(want[i], q.th), 2); });
          var c = { j: j, clash: Math.round(clash * 1000), cost: cost };
          if (!best || c.clash < best.clash || (c.clash === best.clash && c.cost < best.cost - 1e-9)) best = c;
        }
        placeRing(f, order, best.j * TAU / TW.turns);
      });
    }

    /* wells: an opened part's pad stretches along its ring into an arc; its control shrinks to a tab at the start,
       and its children stand after it on pads of their own, ordered by where what they talk to stands */
    function placeWell(q, a0) {
      var rho = q.ringR, L = wellLen(q), h = wellHalf(q);
      q.wellShape = { kind: 'sector', x: 0, z: 0, r0: rho - h, r1: rho + h, a0: a0, a1: a0 + L / rho };
      q.tabTh = a0 + (D.tabPad + q.rb) / rho;
      var start = a0 + (2 * q.rb + 2 * D.tabPad) / rho, mid = a0 + L / (2 * rho);
      var want = q.kids.map(function (k) {
        var ang = [];
        links.forEach(function (l) {
          var a = P[l.from], b = P[l.to], other = within(a, k) ? b : within(b, k) ? a : null;
          if (other && !within(other, q)) ang.push(other.root.isExternal ? TH_RIGHT : other.root.th);
        });
        var m = meanAngle(ang);
        return m == null ? null : turn(mid, m);
      });
      var s = start, guess = q.kids.map(function (k) { var L2 = slotLen(k), at = s + L2 / (2 * rho); s += L2 / rho; return turn(mid, at); });
      var order = q.kids.map(function (_, i) { return i; }).sort(function (a, b) {
        var wa = want[a] == null ? guess[a] : want[a], wb = want[b] == null ? guess[b] : want[b];
        return wa - wb || a - b;
      });
      s = start;
      order.forEach(function (i) {
        var k = q.kids[i], L2 = slotLen(k);
        k.ringR = rho;
        if (k.open) { placeWell(k, s + D.wellGap / rho); k.th = s + L2 / (2 * rho); } else k.th = s + L2 / (2 * rho);
        s += L2 / rho;
      });
    }
    function within(a, q) { for (var o = a; o; o = o.par) if (o === q) return true; return false; }
    all.forEach(function (q) { if (!q.par && q.open) placeWell(q, q.th - wellLen(q) / (2 * q.ringR)); });
    /* where each part's control stands: on its ring, at its tab when open, in the middle when alone */
    all.forEach(function (q) {
      if (q.isExternal) return;
      var a = q.open ? q.tabTh : q.th, r = q.ringR || 0;
      q.cx = r * Math.cos(a); q.cz = r * Math.sin(a); q.at = a;
    });

    /* outside systems stand on pads beyond the rim and every bus that passes their floor, on the right of the
       default view, each as near the direction of what it talks to as the others allow */
    floors.forEach(function (f) {
      var ex = all.filter(function (q) { return q.isExternal && q.tray === f.k; });
      if (!ex.length) return;
      var reach = R + W.slot0;
      buses.forEach(function (b) { if (b.s <= f.k && f.k <= b.t) reach = Math.max(reach, b.r); });
      var rbMax = ex.reduce(function (m, q) { return Math.max(m, q.rb); }, 0), rho = reach + TW.extGap + rbMax, span = rad(TW.extSpan);
      ex.forEach(function (q) {
        var ang = [];
        adj[q.id].forEach(function (oid) { var o = P[oid].root; if (!o.isExternal && o.ringR) ang.push(o.th); });
        var m = meanAngle(ang);
        q.want = m == null ? 0 : clamp(turn(TH_RIGHT, m), -span, span);
      });
      ex.sort(function (a, b) { return a.want - b.want || a.auth - b.auth; });
      /* one after another along the arc, no closer than their pads allow (or a little further apart), the group
         turned along the arc to where its labels crowd least, then nearest what it wants */
      var labelsNear = [];
      all.forEach(function (o) {
        if (o.par || Math.abs(o.tray - f.k) > 1 || o.cx == null) return;
        labelsNear.push(marksOf(o, Math.hypot(o.cx, o.cz), Math.atan2(o.cz, o.cx), o.tray));
      });
      var best = null;
      TW.extLoose.forEach(function (loose) {
        var pos = [];
        ex.forEach(function (q, i) {
          var lo = i ? pos[i - 1] + loose * (ex[i - 1].rb + q.rb + TW.extSpacing) / rho : -Infinity;
          pos.push(Math.max(q.want, lo));
        });
        var ideal = ex.reduce(function (s2, q, i) { return s2 + q.want - pos[i]; }, 0) / ex.length;
        var lo = -span - pos[0], hi = span - pos[pos.length - 1];
        if (lo > hi) { if (loose > 1) return; lo = hi = (lo + hi) / 2; }
        for (var j = 0; j <= TW.extTurns; j++) {
          var shift = j === TW.extTurns ? clamp(ideal, lo, hi) : lo + (hi - lo) * j / Math.max(1, TW.extTurns - 1);
          var at = ex.map(function (q, i) { return marksOf(q, rho, TH_RIGHT + pos[i] + shift, f.k); }), clash = 0, cost = 0;
          at.forEach(function (p2, i) {
            for (var o = 0; o < labelsNear.length; o++) clash += clashOf(p2, labelsNear[o]);
            for (var o2 = i + 1; o2 < at.length; o2++) clash += clashOf(p2, at[o2]);
            cost += Math.pow(ex[i].want - pos[i] - shift, 2);
          });
          var c = { pos: pos, shift: shift, clash: Math.round(clash * 1000), cost: cost + (loose - 1) * 1e-3 };
          if (!best || c.clash < best.clash || (c.clash === best.clash && c.cost < best.cost - 1e-9)) best = c;
        }
      });
      ex.forEach(function (q, i) {
        q.ringR = rho; q.th = TH_RIGHT + best.pos[i] + best.shift; q.at = q.th;
        q.cx = rho * Math.cos(q.th); q.cz = rho * Math.sin(q.th);
      });
    });

    /* risers: each wants the mean direction of the parts it serves. Risers whose floors overlap stand at least a
       riser gap apart, around the tower and across the screen, and keep clear of the taps of floors they pass.
       Longest risers first. */
    var shadowOf = function (q) { return { a: q.at, half: q.ringR ? Math.asin(Math.min(1, (q.rb + TW.riserClear) / Math.max(q.ringR, q.rb + TW.riserClear))) : Math.PI } ; };
    var risen = [];
    buses.filter(function (b) { return b.t !== b.s; }).sort(function (a, b) { return (b.t - b.s) - (a.t - a.s) || a.slot - b.slot; }).forEach(function (bus) {
      var ends = [];
      bus.links.forEach(function (l) { [P[l.from], P[l.to]].forEach(function (q) { if (q.at != null && (q.ringR || q.isExternal)) ends.push(q.at); }); });
      var ideal = meanAngle(ends); if (ideal == null) ideal = ends.length ? ends[0] : TH_RIGHT + Math.PI;
      var step = TW.riserGap / 2 / bus.r, n = Math.floor(TAU / step), cand = [];
      for (var c = 0; c < n; c++) cand.push(ideal + (c % 2 ? -1 : 1) * Math.ceil(c / 2) * step);
      var u = function (a) { return dot(polar(bus.r, a, 0), VIEW.right); };
      var free = function (a) {
        return risen.every(function (o) {
          if (!(o.s <= bus.t && bus.s <= o.t)) return true;
          var p = polar(bus.r, a, 0), q = polar(o.r, o.th, 0);
          return Math.hypot(p[0] - q[0], p[2] - q[2]) >= TW.riserGap - 1e-9 && Math.abs(u(a) - dot(q, VIEW.right)) >= TW.riserGap * TW.riserSkew - 1e-9;
        });
      };
      var shadows = all.filter(function (q) { return q.tray > bus.s && q.tray <= bus.t && !(q.tray === bus.t && bus.taps[q.id]) && q.at != null; }).map(shadowOf);
      var clear = function (a) { return shadows.every(function (s) { return Math.abs(turn(s.a, a)) >= s.half; }); };
      var pick = null, loose = null;
      for (var i = 0; i < cand.length && pick == null; i++) if (free(cand[i])) { if (loose == null) loose = cand[i]; if (clear(cand[i])) pick = cand[i]; }
      bus.th = norm(pick != null ? pick : loose != null ? loose : ideal);
      risen.push(bus);
    });

    var runs = [], joints = [], heads = [], routes = {}, sil = [];
    var see = function (p, du) { sil.push([p[0], p[1], p[2], du || 0]); };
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

    /* where each tap leaves its part: ordered by which way its rail runs, so taps on one part never cross */
    var tapsOf = {};
    buses.forEach(function (bus) {
      bus.mid = bus.t !== bus.s ? bus.th : meanAngle(bus.tapList.map(function (t) { return t.p.at; }));
      if (bus.mid == null) bus.mid = bus.tapList[0].p.at;
      bus.tapList.forEach(function (t) { (tapsOf[t.part] || (tapsOf[t.part] = [])).push(t); });
    });
    Object.keys(tapsOf).sort().forEach(function (id) {
      var q = P[id], list = tapsOf[id].sort(function (a, b) { return turn(q.at, a.bus.mid) - turn(q.at, b.bus.mid) || a.bus.slot - b.bus.slot; }), m = list.length;
      if (q.open) { /* from the middle of the well's outer edge */
        var w = q.wellShape, mid = (w.a0 + w.a1) / 2, st = Math.min(W.tapStep, D.wellTaps / m);
        list.forEach(function (t, i) { t.a = mid + (i - (m - 1) / 2) * st / w.r1; t.r0 = w.r1; });
      } else if (!q.ringR) { /* a lone part in the middle: straight toward each rail, never two the same way */
        var last = -Infinity, gapA = W.tapStep / q.rb;
        list.slice().sort(function (a, b) { return norm(a.bus.mid) - norm(b.bus.mid); }).forEach(function (t) {
          t.a = Math.max(norm(t.bus.mid), last + gapA); last = t.a; t.r0 = q.rb;
        });
      } else {
        var room = Math.max(0, 2 * q.rb - W.tapInset), step = Math.min(W.tapStep, room / Math.max(1, m)), inward = q.isExternal;
        list.forEach(function (t, i) {
          var d = (i - (m - 1) / 2) * step, da = Math.asin(clamp(d / q.ringR, -1, 1)), s = q.ringR * Math.sin(da), root = Math.sqrt(Math.max(0, q.rb * q.rb - s * s));
          t.a = q.at + da; t.r0 = q.ringR * Math.cos(da) + (inward ? -root : root);
        });
      }
    });

    /* the angles a rail is drawn through: its cuts, and a common grid between them, so that a link's route and
       the runs it passes are drawn through the very same points */
    function railPlan(bus, k) {
      var cuts = bus.tapList.filter(function (t) { return t.p.tray === k; }).map(function (t) { return norm(t.a); });
      if (bus.t !== bus.s) cuts.push(norm(bus.th));
      cuts.sort(function (a, b) { return a - b; });
      /* the rail covers the circle but for its widest empty stretch */
      var start = cuts[0], gapMax = -1;
      cuts.forEach(function (a, i) { var g = i ? a - cuts[i - 1] : a + TAU - cuts[cuts.length - 1]; if (g > gapMax) { gapMax = g; start = a; } });
      var un = function (a) { return start + norm(a - start + 1e-9) - 1e-9; };
      var u = cuts.map(un).sort(function (a, b) { return a - b; }).filter(function (a, i, l) { return !i || a - l[i - 1] > 1e-6; });
      var grid = rad(W.arcStep), snap = W.arcSnap / bus.r, verts = u.slice();
      for (var g = Math.ceil(u[0] / grid) * grid; g < u[u.length - 1]; g += grid) if (u.every(function (c) { return Math.abs(c - g) > snap; })) verts.push(g);
      verts.sort(function (a, b) { return a - b; });
      return { un: un, cuts: u, verts: verts, y: railY(bus, k), r: bus.r };
    }
    var between = function (rp, a, b) { /* the rail's points strictly between two of its angles, in order from a to b */
      var lo = Math.min(a, b), hi = Math.max(a, b), out = rp.verts.filter(function (v) { return v > lo + 1e-9 && v < hi - 1e-9; });
      if (a > b) out.reverse();
      return out.map(function (v) { return polar(rp.r, v, rp.y); });
    };

    buses.forEach(function (bus) {
      var kind = bus.kind, cross = bus.t !== bus.s, RR = W.turn;
      var rp = {}; rp[bus.s] = railPlan(bus, bus.s); if (cross) rp[bus.t] = railPlan(bus, bus.t);
      /* taps: out from the part at link height to the rail's radius, a quarter turn, plumb down. An outside
         system's taps run inward. */
      bus.tapList.forEach(function (tap) {
        var q = tap.p, y = q.y, ry = railY(bus, q.tray), a = tap.a, sgn = q.isExternal ? -1 : 1, rr = bus.r - sgn * RR;
        var pts = [polar(tap.r0, a, y), polar(rr, a, y)];
        for (var i = 1; i <= W.turnSteps; i++) { var t = i / W.turnSteps * Math.PI / 2; pts.push(polar(rr + sgn * RR * Math.sin(t), a, y - RR * (1 - Math.cos(t)))); }
        pts.push(polar(bus.r, a, ry)); tap.pts = pts; tap.ry = ry; tap.un = rp[q.tray].un(a);
        var drawn = pts.slice();
        if (tap.into.length) drawn[0] = polar(tap.r0 + sgn * addHead(kind, pts[0], [-sgn * Math.cos(a), 0, -sgn * Math.sin(a)], tap.into), a, y);
        else if (kind !== 'static') addJoint(kind, pts[0], tap.links, W.leave, 'leave');
        addRun('tap', kind, drawn, tap.links, { bus: bus.id, part: tap.part, tray: q.tray });
        addJoint(kind, pts[pts.length - 1], tap.links, W.joint, 'tap');
      });
      /* rails: one under each floor, cut at every junction so each length knows which links pass through it */
      bus.rails = [];
      (cross ? [bus.s, bus.t] : [bus.s]).forEach(function (k) {
        var plan2 = rp[k], spans = [], riserAt = cross ? plan2.un(bus.th) : null;
        bus.links.forEach(function (l) {
          var a = cross ? bus.taps[P[l.from].tray === k ? l.from : l.to].un : bus.taps[l.from].un, b = cross ? riserAt : bus.taps[l.to].un;
          spans.push({ id: l.id, lo: Math.min(a, b), hi: Math.max(a, b) });
        });
        var cuts = plan2.cuts;
        bus.rails.push({ tray: layers[k].id, trayIndex: k, y: plan2.y, a0: cuts[0], a1: cuts[cuts.length - 1] });
        for (var i = 0; i + 1 < cuts.length; i++) {
          var a0 = cuts[i], a1 = cuts[i + 1];
          var pts = [polar(bus.r, a0, plan2.y)].concat(between(plan2, a0, a1), [polar(bus.r, a1, plan2.y)]);
          addRun('rail', kind, pts, spans.filter(function (q) { return q.lo <= a0 + 1e-6 && q.hi >= a1 - 1e-6; }).map(function (q) { return q.id; }), { bus: bus.id, tray: k });
          /* the whole arc, not its ends: an arc that swings round the front of the tower hangs lowest there */
          for (var si = 0; si < pts.length; si += 4) see(pts[si]);
          see(pts[pts.length - 1]);
        }
      });
      var ids = bus.links.map(function (l) { return l.id; });
      if (cross) {
        var y0 = railY(bus, bus.s), y1 = railY(bus, bus.t), top = polar(bus.r, bus.th, y0), bot = polar(bus.r, bus.th, y1);
        addRun('riser', kind, [top, bot], ids, { bus: bus.id });
        addJoint(kind, top, ids, W.joint, 'riser'); addJoint(kind, bot, ids, W.joint, 'riser');
        bus.riser = { x: top[0], y0: y0, y1: y1, z: top[2], angle: bus.th };
        see(top); see(bot);
      } else bus.riser = null;
      /* the route of each link: its tap, the rail to the riser, the riser, the other rail, the other tap */
      bus.links.forEach(function (l) {
        var A = bus.taps[l.from], B = bus.taps[l.to], pts = A.pts.slice(), pa = rp[A.p.tray], pb = rp[B.p.tray];
        if (cross) {
          var ra = pa.un(bus.th), rb = pb.un(bus.th);
          pts = pts.concat(between(pa, A.un, ra), [polar(bus.r, bus.th, A.ry), polar(bus.r, bus.th, B.ry)], between(pb, rb, B.un));
        } else pts = pts.concat(between(pa, A.un, B.un));
        routes[l.id] = pts.concat(B.pts.slice().reverse()).filter(function (q, i, list) {
          if (!i) return true; var o = list[i - 1]; return Math.abs(q[0] - o[0]) + Math.abs(q[1] - o[1]) + Math.abs(q[2] - o[2]) > 1e-6;
        });
      });
    });
    linkOut.forEach(function (rec) { rec.route = routes[rec.id]; });

    /* floors, captions and the silhouette the camera is fitted to (captions and labels included) */
    var LA = TUNING.camera.labelAllow, CA = TUNING.camera.captionAllow, left = [-VIEW.right[0], 0, -VIEW.right[2]];
    /* captions stand on the left of the default view, beyond the rim and every rail hung under it */
    var reachOf = function (k) { return railsOn[k].reduce(function (m, b) { return Math.max(m, b.r); }, R); };
    var trayOut = floors.map(function (f, k) {
      var y = floorY(k);
      for (var i = 0; i < 24; i++) { see(polar(R, i / 24 * TAU, y)); see(polar(R, i / 24 * TAU, y - TW.thick)); }
      var parts = all.filter(function (q) { return q.tray === k && !q.isExternal && !q.par; });
      var across = function (q) { return dot([q.cx, 0, q.cz], VIEW.right); };
      return {
        index: k, id: f.id, layer: f.id, layerIndex: k, shelf: 0, shelves: 1, floor: y, gap: G, radius: R,
        extent: { x0: -R, x1: R, y0: y - TW.thick, y1: y + TW.edge, z0: -R, z1: R },
        well: { x0: -(R - TW.rimIn), x1: R - TW.rimIn, z0: -(R - TW.rimIn), z1: R - TW.rimIn },
        slab: { kind: 'cyl', x: 0, z: 0, r: R, y0: y - TW.thick, y1: y + TW.edge },
        floorShape: { kind: 'disc', x: 0, z: 0, r: R - TW.rimIn },
        caption: [left[0] * (reachOf(k) + TW.captionOff), y - TW.thick / 2, left[2] * (reachOf(k) + TW.captionOff)],
        rails: railsOn[k].map(function (b) { return b.id; }),
        parts: parts.sort(function (a, b) { return across(a) - across(b); }).map(function (q) { return q.id; }),
        externals: all.filter(function (q) { return q.tray === k && q.isExternal; }).sort(function (a, b) { return across(a) - across(b); }).map(function (q) { return q.id; }),
        probes: []
      };
    });
    /* one caption per floor, beside its rim on the left of the default view */
    var captions = trayOut.map(function (t) {
      var at = t.caption;
      see([at[0], at[1] - CA[0], at[2]], -CA[1]);
      return { layer: t.layer, index: t.index, trays: [t.id], at: at, bracket: null };
    });
    /* the datum: a dashed axis through the tower, and a dial under it */
    var datumTop = floorY(0) + heightMax + TW.datumOver, dialY = floorY(nT - 1) - TW.thick - W.rail0 - TW.dialDrop;
    see([0, datumTop, 0]); for (var di = 0; di < 12; di++) see(polar(R * TW.dialR, di / 12 * TAU, dialY));

    var parts = {}, PD = TUNING.drill;
    var aabb = function (cx, cz, r) { return { x0: cx - r, x1: cx + r, z0: cz - r, z1: cz + r }; };
    var withY = function (b, y0, y1) { b.y0 = y0; b.y1 = y1; return b; };
    all.forEach(function (q) {
      var id = q.id, ext = q.isExternal, cx = q.cx, cz = q.cz, rb = q.rb, solids, foot, base, wellBox = null, back = null;
      var disc = { kind: 'disc', x: cx, z: cz, r: rb };
      if (q.open) {
        var w = q.wellShape, b2 = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
        for (var i = 0; i <= 48; i++) {
          var a = w.a0 + (w.a1 - w.a0) * i / 48;
          [w.r0, w.r1].forEach(function (r) { b2.x0 = Math.min(b2.x0, r * Math.cos(a)); b2.x1 = Math.max(b2.x1, r * Math.cos(a)); b2.z0 = Math.min(b2.z0, r * Math.sin(a)); b2.z1 = Math.max(b2.z1, r * Math.sin(a)); });
        }
        wellBox = b2; foot = w; base = withY({ x0: b2.x0, x1: b2.x1, z0: b2.z0, z1: b2.z1 }, q.floor, q.floor + PD.lip);
        solids = [{ kind: 'sector', x: 0, z: 0, r0: w.r0, r1: w.r1, a0: w.a0, a1: w.a1, y0: q.floor, y1: q.floor + PD.lip },
          { kind: 'cyl', x: cx, z: cz, r: rb, y0: q.floor, y1: q.top }];
        back = polar(w.r1, w.a0, q.floor);
      } else {
        foot = disc; base = withY(aabb(cx, cz, rb), q.floor, q.floor + PT.padH);
        solids = [{ kind: 'cyl', x: cx, z: cz, r: rb, y0: q.floor, y1: q.top }];
      }
      var bodyR = q.m.r * q.scale, anchor = V3(cx, q.top + PT.labelLift, cz);
      see(anchor, -LA[1]); see([cx, q.top + LA[0], cz], -LA[1]); see([cx, q.top + LA[0], cz], LA[1]); see(polar(Math.hypot(cx, cz) + rb, q.at || 0, q.floor));
      var markers = [];
      if (!q.open && !ext && q.children > 0) {
        var nm = Math.min(q.children, PD.markerMax), mr = rb - PD.markerInset;
        for (var j = 0; j < nm; j++) { var ma = TH_FRONT + (j - (nm - 1) / 2) * PD.markerStep / mr; markers.push(V3(cx + mr * Math.cos(ma), q.floor + PT.padH, cz + mr * Math.sin(ma))); }
      }
      parts[id] = {
        id: id, tray: q.tray, trayId: layers[q.tray].id, layer: layers[q.tray].id, layerIndex: q.tray, role: q.role, isExternal: ext, hasEntry: q.hasEntry, scale: q.scale,
        x: dot([cx, 0, cz], VIEW.right), z: cz, cx: cx, cz: cz, angle: q.at || 0, ring: q.ringR || 0, rb: rb, face: rad(TUNING.camera.az),
        floor: q.floor, linkY: q.y, top: q.top, children: q.children, round: true,
        parent: q.par ? q.par.id : null, depth: q.depth, open: q.open, well: wellBox, wellShape: q.open ? q.wellShape : null, back: back,
        base: base, tab: q.open ? withY(aabb(cx, cz, rb), q.floor, q.floor + PT.padH) : null, foot: foot, solids: solids,
        body: withY(aabb(cx, cz, bodyR), q.floor + PT.padH, q.top),
        pick: withY(aabb(cx, cz, rb), q.floor, q.top),
        anchor: anchor, centre: V3(cx, q.floor + (q.top - q.floor) / 2, cz),
        entry: q.hasEntry ? V3(cx, q.floor + PT.padH, cz) : null,
        markers: markers
      };
    });
    return {
      frame: { kind: 'cylindrical', x: 0, z: 0 }, radius: R, gap: G, rails: maxRails, datum: { top: datumTop, dial: dialY },
      trays: trayOut, captions: captions, parts: parts,
      open: all.filter(function (q) { return q.open; }).map(function (q) { return q.id; }),
      links: linkOut, routes: routes, runs: runs, joints: joints, heads: heads, silhouette: sil,
      buses: buses.map(function (b) {
        return { id: b.id, upper: b.upper, lower: b.lower, upperIndex: b.s, lowerIndex: b.t, kind: b.kind, slot: b.slot, z: b.r * Math.sin(b.riser ? b.th : b.mid), radius: b.r, riser: b.riser, rails: b.rails,
          links: b.links.map(function (l) { return l.id; }),
          taps: b.tapList.map(function (t) { var e = t.pts[t.pts.length - 1]; return { part: t.part, x: e[0], z: e[2], angle: t.a, railY: t.ry, links: t.links.slice(), into: t.into.slice() }; }) };
      })
    };
  }

  /* ================================================================ the solids */

  var T = window.THREE || null; /* three.js, when present */
  var box = function (w, hh, d) { return new T.BoxGeometry(w, hh, d); };
  var cyl = function (r, hh, seg, r2) { return new T.CylinderGeometry(r2 == null ? r : r2, r, hh, seg || 40); };
  /* The eight controls, cut square and drawn with ink edges. `P(tone, geometry, x, y, z, rx, ry, rz, parent)` adds a
     piece; `G(x, y, z, rx)` adds a tilted sub-group. Every control stands with its foot at y = 0 and faces +z; the
     'accent' piece carries its layer's hue. */
  function form(role, P, G) {
    switch (role) {
      case 'interface': { /* a screen tilted back on a stalk and a round foot */
        P('body', cyl(.3, .05, 32), 0, .025, 0);
        P('body', box(.08, .3, .08), 0, .2, -.03);
        var tilt = G(0, .64, 0, -.16);
        P('body', box(.98, .62, .06), 0, 0, 0, 0, 0, 0, tilt);
        P('accent', box(.86, .5, .014), 0, 0, .034, 0, 0, 0, tilt);
        break;
      }
      case 'service': { /* a hexagonal block with a capstone and a ring */
        P('body', cyl(.46, .6, 6), 0, .3, 0, 0, Math.PI / 6);
        P('body', cyl(.36, .07, 6), 0, .635, 0, 0, Math.PI / 6);
        P('accent', new T.TorusGeometry(.19, .034, 10, 40), 0, .69, 0, Math.PI / 2);
        break;
      }
      case 'library': { /* three volumes on a shelf, the middle one standing out */
        P('body', box(.9, .06, .66), 0, .03, 0);
        P('body', box(.2, .6, .54), -.27, .36, 0);
        P('accent', box(.2, .76, .54), -.02, .44, 0);
        P('body', box(.2, .5, .54), .23, .31, 0);
        break;
      }
      case 'contract': { /* a gem on a disc */
        P('body', cyl(.27, .04, 32), 0, .02, 0);
        var gem = G(0, .66, 0, 0); gem.rotation.y = Math.PI / 4; gem.scale.set(1, 1.42, 1);
        P('accent', new T.OctahedronGeometry(.4, 0), 0, 0, 0, 0, 0, 0, gem);
        break;
      }
      case 'pipeline': { /* a drum lying across two cradles, banded */
        P('body', box(.1, .18, .34), -.26, .09, 0);
        P('body', box(.1, .18, .34), .26, .09, 0);
        P('body', cyl(.19, 1.04, 28), 0, .37, 0, 0, 0, Math.PI / 2);
        [-.44, 0, .44].forEach(function (x, i) { P(i === 1 ? 'accent' : 'body', cyl(.28, .06, 28), x, .37, 0, 0, 0, Math.PI / 2); });
        break;
      }
      case 'storage': { /* three discs stacked, a coloured lid */
        [0, 1, 2].forEach(function (i) { P('body', cyl(.42, .17, 40), 0, .085 + i * .22, 0); });
        P('accent', cyl(.3, .025, 40), 0, .625, 0);
        break;
      }
      case 'tooling': { /* a terminal face with a prompt */
        P('body', box(.92, .06, .46), 0, .03, 0);
        var face = G(0, .4, -.04, -.24);
        P('body', box(.92, .66, .08), 0, 0, 0, 0, 0, 0, face);
        P('accent', box(.27, .055, .03), -.2, .08, .05, 0, 0, -.62, face);
        P('accent', box(.27, .055, .03), -.2, -.07, .05, 0, 0, .62, face);
        P('accent', box(.22, .055, .03), .16, -.14, .05, 0, 0, 0, face);
        break;
      }
      default: { /* platform: two slabs on four posts, the top one coloured */
        P('body', box(1.06, .12, .8), 0, .06, 0);
        P('body', box(.88, .1, .64), 0, .17, 0);
        [[-.36, -.24], [.36, -.24], [-.36, .24], [.36, .24]].forEach(function (p) { P('body', box(.07, .26, .07), p[0], .35, p[1]); });
        P('accent', box(.88, .06, .64), 0, .51, 0);
      }
    }
  }
  var ROLES = ['interface', 'service', 'library', 'contract', 'pipeline', 'storage', 'tooling', 'platform'];
  var roleOf = function (role) { return ROLES.indexOf(role) >= 0 ? role : 'library'; };

  /* one control as merged geometry per tone, and its ink edges, at scale 1, foot at the origin */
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
    var body = [], accent = [], edges = [];
    pieces.forEach(function (m) {
      var g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      (m.userData.tone === 'accent' ? accent : body).push(g);
      var e = new T.EdgesGeometry(m.geometry, 24); e.applyMatrix4(m.matrixWorld); edges.push(e);
      m.geometry.dispose();
    });
    var out = { body: merge(body), accent: merge(accent), edges: mergeLines(edges) };
    edges.forEach(function (e) { e.dispose(); });
    var bb = new T.Box3().setFromBufferAttribute(out.body.attributes.position).union(new T.Box3().setFromBufferAttribute(out.accent.attributes.position));
    var r = 0;
    [out.body, out.accent].forEach(function (g) { var p = g.attributes.position; for (var i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); });
    out.box = { x0: bb.min.x, x1: bb.max.x, z0: bb.min.z, z1: bb.max.z, top: bb.max.y, r: r };
    return (solidCache[role] = out);
  }
  /* merge meshes into one geometry: positions, normals and, where all have them, texture coordinates */
  function merge(geos) {
    var list = geos.map(function (g) { return g.index ? g.toNonIndexed() : g; }), n = 0, o = 0, uv = list.length > 0 && list.every(function (g) { return g.attributes.uv; });
    list.forEach(function (g) { n += g.attributes.position.count; });
    var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), tex = uv ? new Float32Array(n * 2) : null;
    list.forEach(function (g) {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      if (tex) tex.set(g.attributes.uv.array, o * 2);
      o += g.attributes.position.count;
    });
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3)); out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    if (tex) out.setAttribute('uv', new T.BufferAttribute(tex, 2));
    out.computeBoundingSphere(); return out;
  }
  function mergeLines(geos) {
    var n = 0, o = 0; geos.forEach(function (g) { n += g.attributes.position.count; });
    var pos = new Float32Array(n * 3);
    geos.forEach(function (g) { pos.set(g.attributes.position.array, o * 3); o += g.attributes.position.count; });
    var out = new T.BufferGeometry(); out.setAttribute('position', new T.BufferAttribute(pos, 3)); out.computeBoundingSphere(); return out;
  }
  function measureFallback(role) { var f = FOOTPRINT[roleOf(role)]; return { x0: f[0], x1: f[1], z0: f[2], z1: f[3], top: f[4], r: f[5] }; }
  /* the extents of a control: measured from its geometry when three.js is here, from the table otherwise */
  function measure(role) { return T ? solid(role).box : measureFallback(role); }

  /* ================================================================ drawing a plan */

  function circlePts(cx, y, cz, r, n, a0, a1) {
    var out = []; a0 = a0 || 0; a1 = a1 == null ? TAU : a1;
    for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; out.push([cx + r * Math.cos(a), y, cz + r * Math.sin(a)]); }
    return out;
  }
  function hueOf(tok, i) { return tok['floor' + (i % HUES)]; }

  function draw(ctx, pl) {
    var scene = ctx.scene, TW = TUNING.tower, PT = TUNING.parts, W = TUNING.wiring, C = TUNING.camera, F = TUNING.focus, D = TUNING.drill;
    var theme = ctx.theme, tok = TOKENS[theme], lit = LIGHT[theme], R = pl.radius;
    var col = function (hex) { return new T.Color(hex); };
    var disposables = [];
    var keep = function (x) { disposables.push(x); return x; };

    /* light: a sky and ground light, and a sun from the upper left of the default view */
    var hemi = new T.HemisphereLight(lit.sky, lit.ground, lit.hemi), sun = new T.DirectionalLight(0xffffff, lit.sun);
    /* from the left of the default view, turned toward the viewer, and high */
    var lt = rad(C.lightTurn), le = rad(C.lightEl), ld = C.lightDistance, az = rad(C.az);
    var hx = -VIEW.right[0] * Math.cos(lt) + Math.sin(az) * Math.sin(lt), hz = -VIEW.right[2] * Math.cos(lt) + Math.cos(az) * Math.sin(lt);
    sun.position.set(hx * Math.cos(le) * ld, Math.sin(le) * ld, hz * Math.cos(le) * ld);
    scene.add(hemi); scene.add(sun); scene.add(sun.target);

    /* floors: a glass disc with a thin wall, ruled with a rim, an inner ring, a dashed circle and ticks */
    var floorMats = [], lineSets = [];
    function lineMat(hex, opacity, dashed) {
      var m = dashed ? new T.LineDashedMaterial({ color: hex, transparent: true, opacity: opacity, dashSize: .09, gapSize: .07, depthWrite: false })
        : new T.LineBasicMaterial({ color: hex, transparent: true, opacity: opacity, depthWrite: false });
      return keep(m);
    }
    function segs(list) { /* a list of polylines as one set of line segments */
      var flat = [];
      list.forEach(function (pts) { for (var i = 1; i < pts.length; i++) flat.push(pts[i - 1][0], pts[i - 1][1], pts[i - 1][2], pts[i][0], pts[i][1], pts[i][2]); });
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(flat, 3)); return g;
    }
    pl.trays.forEach(function (tr) {
      var y = tr.floor, hue = hueOf(tok, tr.layerIndex);
      var glass = keep(new T.MeshBasicMaterial({ color: hue, transparent: true, opacity: lit.glass, depthWrite: false, side: T.DoubleSide }));
      var wall = keep(new T.MeshBasicMaterial({ color: hue, transparent: true, opacity: lit.wall, depthWrite: false, side: T.DoubleSide }));
      var g = new T.CylinderGeometry(R, R, TW.thick, 120, 1, false);
      var m = new T.Mesh(g, [wall, glass, glass]); m.position.set(0, y - TW.thick / 2, 0); m.renderOrder = 1; scene.add(m);
      var rules = [circlePts(0, y + .002, 0, R, 120), circlePts(0, y - TW.thick, 0, R, 120), circlePts(0, y + .002, 0, R - TW.rimIn, 120)];
      for (var i = 0; i < TW.ticks; i++) {
        var a = i / TW.ticks * TAU, len = i % 6 ? TW.tickShort : TW.tickLong;
        rules.push([[(R - TW.rimIn) * Math.cos(a), y + .002, (R - TW.rimIn) * Math.sin(a)], [(R - TW.rimIn - len) * Math.cos(a), y + .002, (R - TW.rimIn - len) * Math.sin(a)]]);
      }
      /* each part's pad is ringed in the floor's hue, and a well is outlined */
      Object.keys(pl.parts).forEach(function (id) {
        var q = pl.parts[id]; if (q.tray !== tr.index || q.isExternal) return;
        if (q.open) {
          var w = q.wellShape, n = Math.max(8, Math.ceil((w.a1 - w.a0) / rad(3)));
          rules.push(circlePts(0, y + D.lip + .002, 0, w.r0, n, w.a0, w.a1), circlePts(0, y + D.lip + .002, 0, w.r1, n, w.a0, w.a1),
            [polar(w.r0, w.a0, y + D.lip + .002), polar(w.r1, w.a0, y + D.lip + .002)], [polar(w.r0, w.a1, y + D.lip + .002), polar(w.r1, w.a1, y + D.lip + .002)]);
        }
        if (!q.entry) rules.push(circlePts(q.cx, q.floor + .003, q.cz, q.rb, 48));
      });
      var lines = new T.LineSegments(segs(rules), lineMat(hue, lit.rim)); lines.renderOrder = 2; scene.add(lines);
      var dash = new T.LineSegments(segs([circlePts(0, y + .002, 0, R * TW.dashR, 96)]), lineMat(hue, lit.rim * .7, true)); dash.computeLineDistances(); scene.add(dash);
      floorMats.push({ index: tr.layerIndex, glass: glass, wall: wall, lines: lines.material, dash: dash.material });
    });

    /* the datum: a dashed axis through the tower, broken where a lone part stands on it, and a dial under it */
    var datum = [], yTop = pl.datum.top, yBot = pl.datum.dial, blocks = [];
    Object.keys(pl.parts).forEach(function (id) { var q = pl.parts[id]; if (!q.isExternal && Math.hypot(q.cx, q.cz) < q.rb) blocks.push([q.floor - TW.thick, q.top + .15]); });
    pl.trays.forEach(function (tr) { blocks.push([tr.floor - TW.thick, tr.floor]); });
    blocks.sort(function (a, b) { return b[1] - a[1]; });
    var yy = yTop;
    blocks.forEach(function (b) { if (b[1] < yy) datum.push([[0, yy, 0], [0, b[1], 0]]); yy = Math.min(yy, b[0]); });
    if (yy > yBot) datum.push([[0, yy, 0], [0, yBot, 0]]);
    var dial = [circlePts(0, yBot, 0, R * TW.dialR, 96), circlePts(0, yBot, 0, R * TW.dialR * 1.07, 96)];
    for (var dt = 0; dt < TW.dialTicks; dt++) { var da = dt / TW.dialTicks * TAU; dial.push([polar(R * TW.dialR * 1.07, da, yBot), polar(R * TW.dialR * (dt % 9 ? 1.12 : 1.18), da, yBot)]); }
    var datumLines = new T.LineSegments(segs(datum), lineMat(tok.ink2, lit.datum, true)); datumLines.computeLineDistances(); scene.add(datumLines);
    var dialLines = new T.LineSegments(segs(dial), lineMat(tok.ink2, lit.datum * .8)); scene.add(dialLines);

    /* parts: a control on a round pad, turned to face the viewer. Every white piece in the scene is one mesh;
       each part keeps its coloured piece and its ink edges, which carry focus. */
    var whites = [], ghosts = [], ghostEdges = [], shadowsG = [], dots = [], regs = {}, pick = [];
    var matWhite = keep(new T.MeshStandardMaterial({ color: tok.ceramic, roughness: .94, metalness: 0 }));
    var matGhost = keep(new T.MeshStandardMaterial({ color: tok.ceramic, roughness: .94, metalness: 0, transparent: true, opacity: lit.ghost, depthWrite: false }));
    var placeM = new T.Matrix4(), rotM = new T.Matrix4(), scaleM = new T.Matrix4();
    var shadowTex = (function () {
      var c = document.createElement('canvas'); c.width = c.height = 64;
      var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.55, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return keep(t);
    })();
    Object.keys(pl.parts).forEach(function (id) {
      var q = pl.parts[id], sol = solid(q.role), s = q.scale, ghost = q.isExternal, hue = hueOf(tok, q.layerIndex);
      placeM.makeTranslation(q.cx, q.floor + PT.padH, q.cz); rotM.makeRotationY(q.face); scaleM.makeScale(s, s, s);
      var M = new T.Matrix4().multiply(placeM).multiply(rotM).multiply(scaleM);
      var bodyG = sol.body.clone().applyMatrix4(M), accG = sol.accent.clone().applyMatrix4(M), edgeG = sol.edges.clone().applyMatrix4(M);
      var pad = new T.CylinderGeometry(q.rb, q.rb, PT.padH, 56); pad.translate(q.cx, q.floor + PT.padH / 2, q.cz);
      if (q.open) {
        var w = q.wellShape, sh = new T.Shape(), n = Math.max(8, Math.ceil((w.a1 - w.a0) / rad(2)));
        for (var i = 0; i <= n; i++) { var a = w.a0 + (w.a1 - w.a0) * i / n; if (i) sh.lineTo(w.r1 * Math.cos(a), -w.r1 * Math.sin(a)); else sh.moveTo(w.r1 * Math.cos(a), -w.r1 * Math.sin(a)); }
        for (var j = n; j >= 0; j--) { var b = w.a0 + (w.a1 - w.a0) * j / n; sh.lineTo(w.r0 * Math.cos(b), -w.r0 * Math.sin(b)); }
        var plate = new T.ExtrudeGeometry(sh, { depth: D.lip, bevelEnabled: false, curveSegments: 1 }); plate.rotateX(-Math.PI / 2); plate.translate(0, q.floor, 0);
        plate.deleteAttribute('uv'); whites.push(plate);
      }
      if (ghost) { ghosts.push(bodyG, accG, pad); ghostEdges.push(edgeG); accG = null; }
      else {
        whites.push(bodyG, pad);
        var sg = new T.PlaneGeometry(q.rb * PT.shadow * 2, q.rb * PT.shadow * 2); sg.rotateX(-Math.PI / 2); sg.translate(q.cx + .06, q.floor + .004, q.cz + .06); shadowsG.push(sg);
      }
      var accMat = null, accMesh = null, edgeMat = null;
      if (accG) { accMat = keep(new T.MeshStandardMaterial({ color: hue, roughness: .7, metalness: 0 })); accMesh = new T.Mesh(accG, accMat); scene.add(accMesh); }
      if (!ghost) { edgeMat = keep(new T.LineBasicMaterial({ color: tok.ink, transparent: true, opacity: lit.edge })); scene.add(new T.LineSegments(edgeG, edgeMat)); }
      /* the selection ring, and an entry point's double ring in the signal colour */
      var ring = fatLine([circlePts(q.cx, q.floor + .006, q.cz, q.rb + PT.selectGrow, 64)], tok.accent, PT.ringWidth); ring.visible = false; scene.add(ring);
      var entry = null;
      if (q.entry) { entry = fatLine([circlePts(q.cx, q.floor + .006, q.cz, q.rb - .01, 64), circlePts(q.cx, q.floor + .006, q.cz, q.rb - .01 - PT.entryGap, 64)], tok.signal, PT.entryWidth); scene.add(entry); }
      /* an invisible stand-in the pointer is tested against */
      var proxy = new T.Mesh(new T.CylinderGeometry(q.rb, q.rb, q.top - q.floor, 16));
      proxy.position.set(q.cx, (q.floor + q.top) / 2, q.cz); proxy.visible = false; proxy.userData.id = id;
      scene.add(proxy); pick.push(proxy);
      q.markers.forEach(function (mk) { var g = new T.CylinderGeometry(D.markerR, D.markerR, .012, 12); g.translate(mk[0], mk[1] + .006, mk[2]); dots.push(g); });
      regs[id] = { id: id, ghost: ghost, layer: q.layerIndex, acc: accMat, edge: edgeMat, entry: entry, ring: ring, e: 1, eT: 1, seen: -1, scope: true };
    });
    var whiteMesh = new T.Mesh(merge(whites), matWhite); scene.add(whiteMesh); whites.forEach(function (g) { g.dispose(); });
    if (ghosts.length) { var gm = new T.Mesh(merge(ghosts), matGhost); gm.renderOrder = 3; scene.add(gm); ghosts.forEach(function (g) { g.dispose(); }); }
    var ghostLine = null;
    if (ghostEdges.length) { ghostLine = new T.LineSegments(mergeLines(ghostEdges), lineMat(tok.ink2, lit.ghostEdge, true)); ghostLine.computeLineDistances(); scene.add(ghostLine); ghostEdges.forEach(function (g) { g.dispose(); }); }
    var matShadow = keep(new T.MeshBasicMaterial({ map: shadowTex, color: tok.shadow, transparent: true, opacity: lit.shadow, depthWrite: false }));
    var shadowMesh = null;
    if (shadowsG.length) { shadowMesh = new T.Mesh(merge(shadowsG), matShadow); shadowMesh.visible = lit.shadow > 0; shadowMesh.renderOrder = 0; scene.add(shadowMesh); shadowsG.forEach(function (g) { g.dispose(); }); }
    /* "can be opened": a row of small ink dots on the front of a pad, one per child, all in one mesh */
    var matDot = keep(new T.MeshBasicMaterial({ color: tok.ink2 }));
    if (dots.length) { scene.add(new T.Mesh(merge(dots), matDot)); dots.forEach(function (g) { g.dispose(); }); }
    /* while a part is open, everything outside its well loses its colour */
    var anyOpen = pl.open.length > 0;
    Object.keys(regs).forEach(function (id) { var q = pl.parts[id]; regs[id].scope = !anyOpen || q.open || !!(q.parent && pl.parts[q.parent] && pl.parts[q.parent].open); });
    function fatLine(polys, hex, width) {
      var flat = [];
      polys.forEach(function (pts) { for (var i = 1; i < pts.length; i++) flat.push(pts[i - 1][0], pts[i - 1][1], pts[i - 1][2], pts[i][0], pts[i][1], pts[i][2]); });
      var g = new T.LineSegmentsGeometry(); g.setPositions(flat);
      var m = keep(new T.LineMaterial({ color: hex, linewidth: width, transparent: true, depthWrite: false }));
      return new T.LineSegments2(g, m);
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
    function beadsAlong(pc, pts, r) { /* data: beads at an even step along the run */
      var segsL = [], total = 0;
      for (var i = 1; i < pts.length; i++) { var l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); segsL.push(l); total += l; }
      var n = Math.max(1, Math.round((total - 2 * W.beadEdge) / W.beadGrid)), step = (total - 2 * W.beadEdge) / n;
      for (var k = 0; k <= n; k++) ball(pc, pointAt(pts, segsL, W.beadEdge + k * step), r);
    }
    pl.runs.forEach(function (r) {
      var pc = piece(r.kind, r.members, r.id);
      if (r.kind === 'data') beadsAlong(pc, r.pts, r.radius * 1.25);
      else for (var i = 1; i < r.pts.length; i++) rod(pc, r.pts[i - 1], r.pts[i], r.radius);
      if (r.kind !== 'data') for (var j = 1; j + 1 < r.pts.length; j++) ball(pc, r.pts[j], r.radius); /* round the bends of an arc */
    });
    pl.joints.forEach(function (j) { ball(piece(j.kind, j.members, null), j.at, j.radius); });
    pl.heads.forEach(function (hd) {
      var pc = piece(hd.kind, hd.members, null), dir = new T.Vector3().fromArray(hd.dir), tip = new T.Vector3().fromArray(hd.tip);
      bins[hd.kind].cone.push({ pc: pc, m: new T.Matrix4().compose(tip.addScaledVector(dir, -hd.length / 2), new T.Quaternion().setFromUnitVectors(UP, dir), new T.Vector3(hd.radius, hd.length, hd.radius)) });
    });
    var protos = { rod: new T.CylinderGeometry(1, 1, 1, 8, 1, true), ball: new T.SphereGeometry(1, 12, 8), cone: new T.ConeGeometry(1, 1, 16) };
    var wireMeshes = [];
    function fadeable(mat) { /* per-instance opacity on top of three.js's per-instance colour */
      mat.onBeforeCompile = function (sh) {
        sh.vertexShader = 'attribute float aOp;\nvarying float vOp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = aOp;');
        sh.fragmentShader = 'varying float vOp;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vOp;');
      };
      mat.customProgramCacheKey = function () { return 'r3-fadeable-atelier'; };
      return mat;
    }
    var restOf = function (k) { return k === 'static' ? tok['static'] : k === 'data' ? tok.data : tok.wire; };
    KINDS.forEach(function (k) {
      ['rod', 'ball', 'cone'].forEach(function (shape) {
        var list = bins[k][shape]; if (!list.length) return;
        var geo = protos[shape].clone(), op = new T.InstancedBufferAttribute(new Float32Array(list.length).fill(1), 1);
        geo.setAttribute('aOp', op);
        var mat = fadeable(new T.MeshBasicMaterial({ color: 0xffffff, transparent: true })); disposables.push(mat, geo);
        var im = new T.InstancedMesh(geo, mat, list.length);
        list.forEach(function (it, i) { im.setMatrixAt(i, it.m); im.setColorAt(i, col(restOf(k))); it.pc.inst.push({ im: im, i: i, op: op }); });
        im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.computeBoundingSphere();
        im.userData.kind = k; im.renderOrder = 4; scene.add(im); wireMeshes.push(im);
      });
    });
    Object.keys(protos).forEach(function (k) { protos[k].dispose(); });

    /* flow beads travel each call and data link's route through the bus */
    var flows = [];
    pl.links.forEach(function (l) {
      if (l.kind === 'static' || !l.route) return;
      var segsL = [], total = 0;
      for (var i = 1; i < l.route.length; i++) { var d = Math.hypot(l.route[i][0] - l.route[i - 1][0], l.route[i][1] - l.route[i - 1][1], l.route[i][2] - l.route[i - 1][2]); segsL.push(d); total += d; }
      var n = clamp(Math.round(total / TUNING.flow.per), 1, TUNING.flow.max);
      for (var j = 0; j < n; j++) flows.push({ link: l.id, kind: l.kind, pts: l.route, segs: segsL, len: total, t: j / n, on: 1 });
    });
    var flowMat = keep(new T.MeshBasicMaterial({ color: tok.accent })), flowMesh = null;
    if (flows.length) {
      flowMesh = new T.InstancedMesh(keep(new T.SphereGeometry(TUNING.flow.radius, 12, 8)), flowMat, flows.length);
      flowMesh.frustumCulled = false; flowMesh.renderOrder = 5;
      mtx.makeScale(0, 0, 0); for (var fi = 0; fi < flows.length; fi++) flowMesh.setMatrixAt(fi, mtx);
      scene.add(flowMesh);
    }

    /* ---------- focus: parts out of focus lose their colour and fade their ink; wiring in focus gains the accent
       and the rest thins out */
    var focus = null, selected = null;
    function setFocus(f, instant) {
      focus = f && (f.parts || f.links) ? f : null; selected = f && f.selected || null;
      Object.keys(regs).forEach(function (id) {
        var r = regs[id]; r.eT = r.scope && (!focus || (focus.parts && focus.parts.has(id))) ? 1 : 0; if (instant) r.e = r.eT;
        r.ring.visible = id === selected;
      });
      pieces.forEach(function (pc) {
        var on = !!(focus && focus.links && pc.members.some(function (m) { return focus.links.has(m); }));
        pc.hT = on ? 1 : 0; pc.oT = !focus || on ? 1 : F.fade; if (instant) { pc.h = pc.hT; pc.o = pc.oT; } pc.dirty = true;
      });
      flows.forEach(function (b) { b.on = !focus || (focus.links && focus.links.has(b.link)) ? 1 : 0; });
    }
    var cOn = new T.Color(), cMute = new T.Color(), cSig = new T.Color(), tmp = new T.Color(), cHue = new T.Color();
    function loadColours() { cOn.set(tok.accent); cMute.set(tok.mute); cSig.set(tok.signal); }
    loadColours();
    function applyPart(r) {
      if (r.ghost) return;
      cHue.set(hueOf(tok, r.layer));
      r.acc.color.copy(cMute).lerp(cHue, r.e);
      r.edge.opacity = lit.edge * (F.edgeDim + (1 - F.edgeDim) * r.e);
      if (r.entry) r.entry.material.color.copy(cMute).lerp(cSig, r.e);
    }
    function applyPiece(pc) {
      tmp.set(restOf(pc.kind)).lerp(cOn, pc.h);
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
      hemi.color.set(lit.sky); hemi.groundColor.set(lit.ground); hemi.intensity = lit.hemi; sun.intensity = lit.sun;
      floorMats.forEach(function (f) {
        var hue = hueOf(tok, f.index);
        f.glass.color.set(hue); f.glass.opacity = lit.glass; f.wall.color.set(hue); f.wall.opacity = lit.wall;
        f.lines.color.set(hue); f.lines.opacity = lit.rim; f.dash.color.set(hue); f.dash.opacity = lit.rim * .7;
      });
      datumLines.material.color.set(tok.ink2); datumLines.material.opacity = lit.datum; dialLines.material.color.set(tok.ink2); dialLines.material.opacity = lit.datum * .8;
      matWhite.color.set(tok.ceramic); matGhost.color.set(tok.ceramic); matGhost.opacity = lit.ghost;
      if (ghostLine) { ghostLine.material.color.set(tok.ink2); ghostLine.material.opacity = lit.ghostEdge; }
      matShadow.color.set(tok.shadow); matShadow.opacity = lit.shadow; if (shadowMesh) shadowMesh.visible = lit.shadow > 0;
      matDot.color.set(tok.ink2); flowMat.color.set(tok.accent);
      Object.keys(regs).forEach(function (id) { var r = regs[id]; r.ring.material.color.set(tok.accent); if (r.edge) r.edge.color.set(tok.ink); applyPart(r); });
      pieces.forEach(applyPiece);
    }
    function resize(w, h) {
      Object.keys(regs).forEach(function (id) { regs[id].ring.material.resolution.set(w, h); if (regs[id].entry) regs[id].entry.material.resolution.set(w, h); });
    }
    function dispose() {
      scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      disposables.forEach(function (d) { if (d.dispose) d.dispose(); });
    }
    return {
      kind: 'webgl', pickables: pick, setFocus: setFocus, tick: tick, setTheme: setTheme, resize: resize, dispose: dispose, setKinds: setKinds,
      lit: function () { return pieces.filter(function (pc) { return pc.run && pc.hT === 1 && kindsOn[pc.kind]; }).map(function (pc) { return pc.run; }); },
      accents: function () { var o = {}; Object.keys(regs).forEach(function (id) { if (!regs[id].ghost) o[id] = regs[id].eT; }); return o; },
      markers: function () { return dots.length; },
      flowing: function () { return flows.length > 0; },
      baseColour: function () { return tok.base; }
    };
  }

  /* ================================================================ the flat view: the same plan in SVG, drawn
     flat at the default angle

     Used without WebGL. Each floor is an ellipse in its hue, each part a white plaque on its pad carrying its role
     glyph, and the wiring is the plan's own runs, projected. Every position comes from the plan, so a link lights
     the same path here as in the 3D view. Built with createElementNS only; colours are the style's CSS variables,
     so a theme switch costs nothing. */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function drawFlat(ctx, pl) {
    var root = ctx.root, FL = TUNING.flat, PT = TUNING.parts, D = TUNING.drill, TW = TUNING.tower, R = pl.radius;
    var mk = function (tag, attrs, parent) {
      var e = document.createElementNS(SVGNS, tag);
      Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] != null) e.setAttribute(k, attrs[k]); });
      if (parent) parent.append(e);
      return e;
    };
    var f2 = function (x) { return Math.round(x * 1000) / 1000; };
    var fp = [0, 0, 0];
    var pathOf = function (pts, close) {
      return pts.map(function (p, i) { flatProject(p, fp); return (i ? 'L' : 'M') + f2(fp[0]) + ' ' + f2(fp[1]); }).join('') + (close ? 'Z' : '');
    };
    var gFloor = mk('g', { 'class': 'r3f-floors' }, root), gWire = mk('g', { 'class': 'r3f-wires' }, root), gKey = mk('g', { 'class': 'r3f-keys' }, root);
    /* floors from the foundation up, so a higher floor's glass lies over a lower one */
    pl.trays.slice().reverse().forEach(function (tr) {
      mk('path', { 'class': 'r3f-floor', 'data-hue': tr.layerIndex, d: pathOf(circlePts(0, tr.floor, 0, R, FL.circle), true) }, gFloor);
    });
    var datum = [[0, pl.datum.top, 0], [0, pl.datum.dial, 0]];
    mk('path', { 'class': 'r3f-datum', d: pathOf(datum) + pathOf(circlePts(0, pl.datum.dial, 0, R * TW.dialR, FL.circle), true) }, gFloor);

    /* wiring: one path per run, then joints and arrowheads, each knowing which links pass through it */
    var pieces = [];
    pl.runs.forEach(function (r) {
      var w = FL.wire[r.kind] + FL.per * Math.min(r.members.length - 1, TUNING.wiring.boreCap);
      var e = mk('path', { 'class': 'r3f-run k-' + r.kind, 'data-run': r.id, d: pathOf(r.pts), 'stroke-width': w, 'vector-effect': 'non-scaling-stroke' }, gWire);
      pieces.push({ el: e, members: r.members, run: r.id, kind: r.kind, on: false });
    });
    pl.joints.forEach(function (j) {
      flatProject(j.at, fp);
      var e = mk('path', { 'class': 'r3f-joint k-' + j.kind, d: 'M' + f2(fp[0]) + ' ' + f2(fp[1]) + 'h0', 'stroke-width': f2(FL.joint * j.radius / TUNING.wiring.bore[j.kind] * FL.wire[j.kind] / 2), 'vector-effect': 'non-scaling-stroke' }, gWire);
      pieces.push({ el: e, members: j.members, run: null, kind: j.kind, on: false });
    });
    pl.heads.forEach(function (hd) {
      var tip = flatProject(hd.tip, [0, 0, 0]), back = flatProject([hd.tip[0] - hd.dir[0] * hd.length * FL.head, hd.tip[1] - hd.dir[1] * hd.length * FL.head, hd.tip[2] - hd.dir[2] * hd.length * FL.head], [0, 0, 0]);
      var dx = tip[0] - back[0], dy = tip[1] - back[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * hd.radius * FL.head, ny = dx / L * hd.radius * FL.head;
      var e = mk('path', { 'class': 'r3f-head k-' + hd.kind, d: 'M' + f2(tip[0]) + ' ' + f2(tip[1]) + 'L' + f2(back[0] + nx) + ' ' + f2(back[1] + ny) + 'L' + f2(back[0] - nx) + ' ' + f2(back[1] - ny) + 'Z' }, gWire);
      pieces.push({ el: e, members: hd.members, run: null, kind: hd.kind, on: false });
    });

    /* parts, from the foundation up and from the back to the front: a pad, a plaque with its glyph, marks */
    var keys = {};
    var ids = Object.keys(pl.parts).sort(function (a, b) {
      var p = pl.parts[a], q = pl.parts[b];
      return q.tray - p.tray || p.depth - q.depth || flatProject(p.centre, [0, 0, 0])[2] - flatProject(q.centre, [0, 0, 0])[2] || (a < b ? -1 : 1);
    });
    ids.forEach(function (id) {
      var q = pl.parts[id]; if (!q.open) return;
      var w = q.wellShape, n = Math.max(8, Math.ceil((w.a1 - w.a0) / rad(3)));
      mk('path', { 'class': 'r3f-well', 'data-id': id, d: pathOf(circlePts(0, q.floor, 0, w.r1, n, w.a0, w.a1).concat(circlePts(0, q.floor, 0, w.r0, n, w.a0, w.a1).reverse()), true) }, gKey);
    });
    ids.forEach(function (id) {
      var q = pl.parts[id], g = mk('g', { 'class': 'r3f-part' + (q.isExternal ? ' is-ext' : ''), 'data-id': id, 'data-hue': q.layerIndex }, gKey);
      mk('path', { 'class': 'r3f-foot', d: pathOf(circlePts(q.cx, q.floor, q.cz, q.rb, 48), true) }, g);
      var c = flatProject([q.cx, q.floor + PT.padH, q.cz], [0, 0, 0]), t = flatProject([q.cx, q.top, q.cz], [0, 0, 0]);
      var bw = (q.body.x1 - q.body.x0) * FL.body, x0 = c[0] - bw / 2, y0 = c[1], hgt = Math.max(bw * .6, t[1] - c[1]);
      mk('rect', { 'class': 'r3f-key', x: f2(x0), y: f2(y0), width: f2(bw), height: f2(hgt), rx: f2(bw * .12) }, g);
      var k = Math.min(bw, hgt) * FL.glyph / 16;
      var gl = mk('g', { 'class': 'r3f-glyph', transform: 'translate(' + f2(c[0]) + ' ' + f2(y0 + hgt / 2) + ') scale(' + f2(k) + ' ' + f2(-k) + ') translate(-8 -8)' }, g);
      mk('path', { d: GLYPH[roleOf(q.role)] }, gl);
      if (q.entry) { var en = flatProject([q.cx, q.floor, q.cz], [0, 0, 0]); mk('circle', { 'class': 'r3f-entry', cx: f2(en[0] + bw / 2 + FL.entry * 2), cy: f2(en[1]), r: FL.entry * 1.6 }, g); }
      q.markers.forEach(function (m) { var mp = flatProject(m, [0, 0, 0]); mk('circle', { 'class': 'r3f-mark', cx: f2(mp[0]), cy: f2(mp[1]), r: D.markerR }, g); });
      var ring = mk('path', { 'class': 'r3f-ring', d: pathOf(circlePts(q.cx, q.floor, q.cz, q.rb + PT.selectGrow, 48), true) }, g);
      keys[id] = { g: g, ring: ring, scope: true, e: 1 };
    });
    var anyOpen = pl.open.length > 0;
    Object.keys(keys).forEach(function (id) { var q = pl.parts[id]; keys[id].scope = !anyOpen || q.open || !!(q.parent && pl.parts[q.parent] && pl.parts[q.parent].open); });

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
    id: 'atelier', name: 'Atelier',
    TUNING: TUNING, tokens: TOKENS, light: LIGHT, cssVars: CSSVAR, cssText: cssText,
    glyphs: GLYPH, kindMarks: KINDMARK, roles: ROLES,
    camera: {
      projection: TUNING.camera.projection,
      views: { 'default': { az: TUNING.camera.az, el: TUNING.camera.el }, second: { az: TUNING.camera.secondAz, el: TUNING.camera.secondEl } },
      viewNames: { 'default': 'Tower', second: 'Elevation' },
      flat: { projection: 'axonometric', name: 'Flat', project: flatProject }
    },
    footprint: FOOTPRINT,
    measure: measure, measureFallback: measureFallback,
    plan: plan, draw: draw, drawFlat: drawFlat
  });
})();
