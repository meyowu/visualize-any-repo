/* repo3d preview engine. One engine, many style packs; a style only decides how things look and
   where they stand. Nothing is fetched, DOM is built node by node, and nothing is random: the same map
   always draws the same scene. */
(function () {
  'use strict';
  var T = window.THREE;
  var R3 = window.Repo3D = { styles: {}, samples: [] };
  R3.style = function (def) { R3.styles[def.id] = def; };

  var clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  var rad = function (d) { return d * Math.PI / 180; };
  R3.util = {
    clamp: clamp, rad: rad,
    /* flat [x,y,z,...] points of an arc of radius r at height y, in the XZ plane */
    arc: function (r, y, a0, a1, seg) { var out = []; for (var i = 0; i <= seg; i++) { var a = a0 + (a1 - a0) * i / seg; out.push(r * Math.cos(a), y, r * Math.sin(a)); } return out; },
    /* a screen-space-width polyline; `dash` is [dashSize, gapSize] in world units */
    line2: function (flat, color, width, opacity, dash) {
      var g = new T.LineGeometry(); g.setPositions(flat);
      var m = new T.LineMaterial({ color: color, linewidth: width, transparent: true, opacity: opacity == null ? 1 : opacity, dashed: !!dash, dashSize: dash ? dash[0] : 1, gapSize: dash ? dash[1] : 0, depthWrite: false });
      var l = new T.Line2(g, m); if (dash) l.computeLineDistances(); return l;
    }
  };

  var SVGNS = 'http://www.w3.org/2000/svg';
  function fill(e, attrs, kids) {
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    kids.forEach(function add(kid) { if (Array.isArray(kid)) kid.forEach(add); else if (kid != null && kid !== false) e.append(kid); });
    return e;
  }
  function h(tag, attrs) { return fill(document.createElement(tag), attrs, [].slice.call(arguments, 2)); }
  function s(tag, attrs) { return fill(document.createElementNS(SVGNS, tag), attrs, [].slice.call(arguments, 2)); }
  R3.h = h; R3.s = s;

  /* ---------- the eight repo-agnostic roles: a 2D glyph for chrome, a solid for the scene */
  var GLYPH = {
    interface: 'M2.5 3.5h11v7h-11z M5.5 13.5h5 M8 10.5v3',
    service: 'M8 1.8l5.4 3.1v6.2L8 14.2l-5.4-3.1V4.9z M8 6.2a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6z',
    library: 'M8 1.8l5.4 3.1v6.2L8 14.2l-5.4-3.1V4.9z M2.6 4.9L8 8l5.4-3.1 M8 8v6.2',
    contract: 'M8 1.5l4.5 6.5L8 14.5 3.5 8z M3.5 8h9',
    pipeline: 'M2.5 5h11v6h-11z M5.5 3.5v9 M10.5 3.5v9',
    storage: 'M3 4.5c0-1.4 2.2-2.5 5-2.5s5 1.1 5 2.5v7c0 1.4-2.2 2.5-5 2.5s-5-1.1-5-2.5z M3 4.5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5 M3 8c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5',
    tooling: 'M3 4.5l4 3.5-4 3.5 M8.5 12h4.5',
    platform: 'M2.5 3h11v3.5h-11z M2.5 9.5h11V13h-11z M5 4.75h.01 M5 11.25h.01'
  };
  var ROLE = { interface: 'Interface', service: 'Service', library: 'Library', contract: 'Contract', pipeline: 'Pipeline', storage: 'Storage', tooling: 'Tooling', platform: 'Platform' };
  function glyph(role) { return s('svg', { viewBox: '0 0 16 16', 'class': 'r3-glyph', 'aria-hidden': 'true' }, s('path', { d: GLYPH[role] || GLYPH.library })); }
  R3.glyph = glyph; R3.ROLE = ROLE;

  /* Solids are authored with the foot centre at the local origin, so seating a part on a floor is
     `y = floorY` with no per-role offset table. `mk(tone, geometry)` is the style's material policy. */
  R3.sculpt = function (role, mk) {
    var g = new T.Group();
    function add(tone, geo, x, y, z, rx, ry, rz, parent) {
      var m = mk(tone, geo); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); (parent || g).add(m); return m;
    }
    var box = function (w, hh, d) { return new T.BoxGeometry(w, hh, d); };
    var cyl = function (r, hh, seg, r2) { return new T.CylinderGeometry(r2 == null ? r : r2, r, hh, seg || 40); };
    switch (role) {
      case 'interface': {
        add('body', cyl(.3, .05, 32), 0, .025, 0);
        add('body', box(.08, .3, .08), 0, .2, -.03);
        var tilt = new T.Group(); tilt.position.set(0, .64, 0); tilt.rotation.x = -.16; g.add(tilt);
        add('body', box(.98, .62, .06), 0, 0, 0, 0, 0, 0, tilt);
        add('accent', box(.86, .5, .014), 0, 0, .034, 0, 0, 0, tilt);
        break;
      }
      case 'service': {
        add('body', cyl(.46, .6, 6), 0, .3, 0, 0, Math.PI / 6);
        add('body', cyl(.36, .07, 6), 0, .635, 0, 0, Math.PI / 6);
        add('accent', new T.TorusGeometry(.19, .034, 10, 40), 0, .69, 0, Math.PI / 2);
        break;
      }
      case 'library': {
        add('body', box(.9, .06, .66), 0, .03, 0);
        add('body', box(.2, .6, .54), -.27, .36, 0);
        add('accent', box(.2, .76, .54), -.02, .44, 0);
        add('body', box(.2, .5, .54), .23, .31, 0, 0, 0, 0);
        break;
      }
      case 'contract': {
        add('body', cyl(.27, .04, 32), 0, .02, 0);
        var oct = add('accent', new T.OctahedronGeometry(.4, 0), 0, .66, 0, 0, Math.PI / 4);
        oct.scale.set(1, 1.42, 1);
        break;
      }
      case 'pipeline': {
        add('body', box(.1, .18, .34), -.26, .09, 0);
        add('body', box(.1, .18, .34), .26, .09, 0);
        add('body', cyl(.19, 1.04, 28), 0, .37, 0, 0, 0, Math.PI / 2);
        [-.44, 0, .44].forEach(function (x, i) { add(i === 1 ? 'accent' : 'body', cyl(.28, .06, 28), x, .37, 0, 0, 0, Math.PI / 2); });
        break;
      }
      case 'storage': {
        [0, 1, 2].forEach(function (i) { add('body', cyl(.42, .17, 40), 0, .085 + i * .22, 0); });
        add('accent', cyl(.3, .025, 40), 0, .625, 0);
        break;
      }
      case 'tooling': {
        add('body', box(.92, .06, .46), 0, .03, 0);
        var face = new T.Group(); face.position.set(0, .4, -.04); face.rotation.x = -.24; g.add(face);
        add('body', box(.92, .66, .08), 0, 0, 0, 0, 0, 0, face);
        add('accent', box(.27, .055, .03), -.2, .08, .05, 0, 0, -.62, face);
        add('accent', box(.27, .055, .03), -.2, -.07, .05, 0, 0, .62, face);
        add('accent', box(.22, .055, .03), .16, -.14, .05, 0, 0, 0, face);
        break;
      }
      default: { /* platform */
        add('body', box(1.06, .12, .8), 0, .06, 0);
        add('body', box(.88, .1, .64), 0, .17, 0);
        [[-.36, -.24], [.36, -.24], [-.36, .24], [.36, .24]].forEach(function (p) { add('body', box(.07, .26, .07), p[0], .35, p[1]); });
        add('accent', box(.88, .06, .64), 0, .51, 0);
      }
    }
    var bb = new T.Box3().setFromObject(g);
    g.userData.top = bb.max.y;
    g.userData.radius = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2;
    return g;
  };

  /* ---------- map -> render model (structure only; no positions, no colours) */
  function normalize(map) {
    var layers = map.layers.map(function (l, i) { return Object.assign({ index: i, nodes: [], externals: [] }, l); });
    var li = {}; layers.forEach(function (l) { li[l.id] = l.index; });
    var all = {}, maxFiles = 1;
    map.nodes.forEach(function (n) { maxFiles = Math.max(maxFiles, (n.stats && n.stats.files) || 1); });
    var nodes = map.nodes.map(function (n) {
      var o = Object.assign({}, n, { isExternal: false, layerIndex: li[n.layer], hasEntry: !!(n.entry_points && n.entry_points.length) });
      o.weight = Math.sqrt(((n.stats && n.stats.files) || 1) / maxFiles);
      o.scale = .74 + .46 * o.weight;
      all[o.id] = o; layers[o.layerIndex].nodes.push(o); return o;
    });
    var externals = (map.externals || []).map(function (n) {
      var o = Object.assign({}, n, { isExternal: true, hasEntry: false, weight: .35, scale: .7 }); all[o.id] = o; return o;
    });
    var edges = map.edges.map(function (e, i) { return Object.assign({ index: i }, e, { a: all[e.from], b: all[e.to] }); });
    var adj = {}; Object.keys(all).forEach(function (id) { adj[id] = []; });
    edges.forEach(function (e) { adj[e.from].push(e); adj[e.to].push(e); });
    externals.forEach(function (x) {
      var e = adj[x.id][0], other = e ? (e.from === x.id ? e.b : e.a) : null;
      x.layerIndex = x.layer != null ? li[x.layer] : (other ? other.layerIndex : 0);
      x.anchorTo = other; layers[x.layerIndex].externals.push(x);
    });
    return { repo: map.repo, layers: layers, nodes: nodes, externals: externals, all: all, edges: edges, adj: adj, tours: map.tours || [] };
  }

  function parseHash() {
    var out = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) out[p[0]] = decodeURIComponent(p[1] || ''); });
    return out;
  }
  var fmt = function (n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); };

  R3.boot = function (styleId) {
    var style = R3.styles[styleId];
    var P = parseHash();
    var mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var st = {
      theme: P.theme || style.signature || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
      sample: Math.max(0, R3.samples.findIndex(function (x) { return x.key === P.sample; })),
      selected: null, hovered: null, tour: -1,
      motion: P.motion === '0' ? false : !mqMotion.matches, userMoved: false
    };
    document.documentElement.dataset.theme = st.theme;
    document.body.dataset.style = style.id;

    /* ---------- chrome */
    var canvas = h('canvas', { tabindex: '0', 'aria-label': 'Architecture scene. Drag to orbit, scroll to zoom.' });
    var overlay = h('div', { 'class': 'r3-overlay' });
    var brand = h('div', { 'class': 'r3-brand' });
    var segs = h('div', { 'class': 'r3-seg', role: 'group', 'aria-label': 'Sample repository' },
      R3.samples.map(function (smp, i) { return h('button', { type: 'button', text: smp.short, onclick: function () { load(i); } }); }));
    var tourBtn = h('button', { 'class': 'r3-btn', type: 'button', text: 'Tour', onclick: function () { setTour(st.tour >= 0 ? -1 : 0); } });
    var themeBtn = h('button', { 'class': 'r3-btn', type: 'button', onclick: function () { setTheme(st.theme === 'dark' ? 'light' : 'dark'); } });
    var resetBtn = h('button', { 'class': 'r3-btn', type: 'button', text: 'Reset view', onclick: function () { st.userMoved = false; fit(true); } });
    var legend = h('div', { 'class': 'r3-legend' },
      h('span', null, s('svg', { viewBox: '0 0 26 8' }, s('line', { 'class': 'k-call', x1: 0, y1: 4, x2: 26, y2: 4 })), 'Calls'),
      h('span', null, s('svg', { viewBox: '0 0 26 8' }, s('line', { 'class': 'k-data', x1: 0, y1: 4, x2: 26, y2: 4 })), 'Data flow'),
      h('span', null, s('svg', { viewBox: '0 0 26 8' }, s('line', { 'class': 'k-static', x1: 0, y1: 4, x2: 26, y2: 4 })), 'Imports'),
      h('span', null, s('svg', { viewBox: '0 0 8 8', style: 'width:8px' }, s('circle', { 'class': 'k-entry', cx: 4, cy: 4, r: 3.2 })), 'Entry point'),
      h('em', { text: 'Drag to orbit · scroll to zoom · click a part' }));
    var tourCard = h('div', { 'class': 'r3-tour', hidden: true, role: 'region', 'aria-label': 'Guided tour' });
    var styleTag = h('div', { 'class': 'r3-styletag', text: 'repo3d · ' + style.name });
    var deco = h('div', { 'class': 'r3-deco' });
    var topBar = h('header', { 'class': 'r3-top' }, brand, h('div', { 'class': 'r3-controls' }, segs, tourBtn, themeBtn, resetBtn));
    var stage = h('div', { 'class': 'r3-stage' }, canvas, deco, overlay, topBar, legend, styleTag);
    var inspector = h('aside', { 'class': 'r3-inspector', 'aria-label': 'Inspector' });
    document.body.append(h('div', { 'class': 'r3-app' }, stage, inspector));
    if (style.css) document.head.append(h('style', { text: style.css }));

    var renderer;
    try { renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true }); }
    catch (err) { stage.append(h('div', { 'class': 'r3-fail', text: 'WebGL is unavailable here. The full tool falls back to an interactive 2D plan.' })); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = T.SRGBColorSpace;
    if (style.shadows) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; }

    var cd = Object.assign({ fov: 30, az: -28, el: 16, margin: 1.12, ortho: false, minPolar: 6, maxPolar: 100 }, style.camera);
    var camera = cd.ortho ? new T.OrthographicCamera(-1, 1, 1, -1, .01, 600) : new T.PerspectiveCamera(cd.fov, 1, .1, 600);
    var controls = new T.OrbitControls(camera, canvas);
    controls.enableDamping = true; controls.dampingFactor = .09; controls.rotateSpeed = .6; controls.zoomSpeed = .7;
    controls.minPolarAngle = rad(cd.minPolar); controls.maxPolarAngle = rad(cd.maxPolar);
    var lastMove = 0, settlePending = true, needs = true;
    controls.addEventListener('start', function () { st.userMoved = true; });
    controls.addEventListener('change', function () { lastMove = performance.now(); settlePending = true; needs = true; });
    /* a label sits above the canvas: scrolling over one should still zoom the scene */
    overlay.addEventListener('wheel', function (e) { e.preventDefault(); canvas.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false });

    var scene, ctx, model, nodes = {}, edgeRegs = [], badges = [], beads = [], proxies = [], tickers = [], marker = null;
    var PROXY = new T.MeshBasicMaterial();
    var v3 = new T.Vector3();

    function ownMaterials(root) {
      var out = [];
      root.traverse(function (o) {
        if (!o.material || o.userData.keep) return;
        o.material = o.material.clone();
        o.material.userData.o = o.material.opacity; o.material.userData.t = o.material.transparent;
        if (o.material.isLineMaterial) o.material.userData.w = o.material.linewidth;
        out.push(o.material);
      });
      return out;
    }

    function build(keepCam) {
      if (scene) scene.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) [].concat(o.material).forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); });
      });
      scene = new T.Scene(); nodes = {}; edgeRegs = []; badges = []; beads = []; proxies = []; tickers = []; marker = null;
      overlay.replaceChildren();
      model = normalize(R3.samples[st.sample]);
      ctx = {
        T: T, scene: scene, camera: camera, renderer: renderer, model: model, theme: st.theme, pal: style.palette[st.theme],
        bounds: new T.Box3(),
        /* a part of the repo: `group` stands with its foot at group.position */
        node: function (n, group, o) {
          scene.add(group); group.updateMatrixWorld(true);
          var mats = ownMaterials(group);
          var hgt = o.height || o.top, proxy = new T.Mesh(new T.CylinderGeometry(o.radius * 1.1, o.radius * 1.1, hgt, 10), PROXY);
          proxy.position.copy(group.position); proxy.position.y += hgt / 2; proxy.visible = false; proxy.userData.id = n.id; proxy.userData.keep = true;
          scene.add(proxy); proxies.push(proxy);
          var base = group.position.clone();
          nodes[n.id] = { node: n, group: group, mats: mats, base: base, anchor: base.clone().setY(base.y + o.top), top: o.top, radius: o.radius, e: 1, eT: 1 };
          ctx.bounds.expandByPoint(v3.set(base.x - o.radius, base.y, base.z - o.radius)).expandByPoint(v3.set(base.x + o.radius, base.y + o.top, base.z + o.radius));
          return nodes[n.id];
        },
        /* a link: `objs` are its drawables; `curve` (optional) carries the flow beads */
        edge: function (e, objs, o) {
          var mats = [];
          objs.forEach(function (ob) { scene.add(ob); mats = mats.concat(ownMaterials(ob)); });
          var reg = { edge: e, objs: objs, mats: mats, e: 1, eT: 1, hot: 0, hotT: 0 };
          edgeRegs.push(reg);
          if (o && o.curve && o.bead && e.kind !== 'static') {
            var len = o.curve.getLength(), count = clamp(Math.round(len / 3.2), 1, 3);
            for (var i = 0; i < count; i++) {
              var m = o.bead.clone(); m.material = o.bead.material.clone(); m.userData.keep = true; scene.add(m);
              beads.push({ mesh: m, curve: o.curve, t: i / count, speed: (o.speed || 1.1) / len, reg: reg });
            }
          }
          return reg;
        },
        /* a layer caption pinned to a world point, or to a point that follows the camera */
        layer: function (layer, anchor, align) { badges.push({ layer: layer, anchor: anchor, align: align || 'left' }); },
        tick: function (fn) { tickers.push(fn); },
        /* a box to keep in view, or, for a scene that is far from box-shaped, the points of its silhouette */
        frame: function (box) { if (box.isBox3) ctx.bounds.union(box); else { ctx.outline = (ctx.outline || []).concat(box); box.forEach(function (q) { ctx.bounds.expandByPoint(q); }); } }
      };
      style.build(ctx);
      deco.replaceChildren(); if (style.decorate) style.decorate(deco, ctx);
      if (style.marker) { marker = style.marker(ctx); marker.visible = false; marker.traverse(function (o) { o.userData.keep = true; }); scene.add(marker); }
      makeLabels(); renderChrome(); fit(!keepCam); emphasise(true); needs = true; settlePending = true;
    }

    /* ---------- labels: track while the camera moves, re-solve overlaps only once it rests */
    function makeLabels() {
      Object.keys(nodes).forEach(function (id) {
        var r = nodes[id], n = r.node;
        r.label = h('button', { 'class': 'r3-label is-hidden' + (n.isExternal ? ' is-ext' : '') + (n.hasEntry ? ' has-entry' : ''), type: 'button', 'data-role': n.role,
          onpointerenter: function () { hover(id); }, onpointerleave: function () { hover(null); }, onclick: function () { select(id); } },
          glyph(n.role), h('span', { text: n.label }));
        overlay.append(r.label);
      });
      badges.forEach(function (b) {
        b.el = h('div', { 'class': 'r3-layer r3-layer--' + b.align }, h('b', { text: b.layer.label }), h('i', { text: b.layer.hint || '' }));
        if (style.layerInk) b.el.style.setProperty('--r3-layer-ink', style.layerInk(b.layer, ctx));
        overlay.append(b.el);
      });
      var own = Object.keys(nodes).filter(function (id) { return !nodes[id].node.isExternal; });
      partSize = 2 * own.reduce(function (sum, id) { return sum + nodes[id].radius; }, 0) / Math.max(1, own.length);
      labelScale = 0; sizeLabels();
    }
    /* Labels belong to the scene, so they follow its size: full size when an average part is drawn about
       `label.full` pixels wide, smaller as the view pulls back, a little larger close up. Below the smallest
       readable size they stop shrinking and the less important ones give way instead (see settle). */
    var gap = (style.label && style.label.gap) || 7, fullAt = (style.label && style.label.full) || 56, partSize = 1, labelScale = 0, viewScale = 1;
    function sizeLabels() {
      var H = stage.clientHeight;
      var ppu = camera.isPerspectiveCamera ? H / (2 * Math.tan(rad(camera.fov) / 2) * Math.max(.001, camera.position.distanceTo(controls.target))) : H * camera.zoom / 2;
      viewScale = ppu * partSize / fullAt;
      var q = clamp(Math.round(viewScale * 20) / 20, .7, 1.2);
      if (q === labelScale) return;
      labelScale = q;
      overlay.style.setProperty('--r3-ls', q); overlay.style.setProperty('--r3-cs', Math.max(q, .8)); overlay.classList.toggle('is-far', viewScale < .72);
      Object.keys(nodes).forEach(function (id) { var r = nodes[id]; r.lw = r.label.offsetWidth; r.lh = r.label.offsetHeight; });
      badges.forEach(function (b) { b.w = b.el.offsetWidth; b.h = b.el.offsetHeight; });
      settlePending = true;
    }
    function placeLabels() {
      sizeLabels();
      var W = stage.clientWidth, H = stage.clientHeight, lift = gap * labelScale;
      Object.keys(nodes).forEach(function (id) {
        var r = nodes[id]; v3.copy(r.anchor).project(camera);
        r.sx = (v3.x * .5 + .5) * W; r.sy = (-v3.y * .5 + .5) * H; r.off = v3.z > 1;
        r.label.style.transform = 'translate3d(' + (r.sx - r.lw / 2 + (r.dx || 0)).toFixed(1) + 'px,' + (r.sy - r.lh - lift + (r.dy || 0)).toFixed(1) + 'px,0)';
      });
      badges.forEach(function (b) {
        var a = typeof b.anchor === 'function' ? b.anchor(camera) : b.anchor; v3.copy(a).project(camera);
        var x = (v3.x * .5 + .5) * W, y = (-v3.y * .5 + .5) * H;
        b.el.style.transform = 'translate3d(' + (b.align === 'right' ? x - b.w : x).toFixed(1) + 'px,' + (y - b.h / 2).toFixed(1) + 'px,0)';
      });
    }
    function settle() {
      settlePending = false;
      var focus = st.tour >= 0 ? model.tours[0].steps[st.tour].focus : [];
      var prio = function (r) { var id = r.node.id; return (id === st.selected ? 100 : 0) + (id === st.hovered ? 90 : 0) + (focus.indexOf(id) >= 0 ? 40 : 0) + (r.eT < 1 ? -20 : 0) + (r.node.hasEntry ? 6 : 0) + r.node.weight * 5 - (r.node.isExternal ? 2 : 0); };
      var placed = [];
      badges.forEach(function (b) { var m = b.el.style.transform.match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px/); if (m) placed.push([+m[1], +m[2], +m[1] + b.w, +m[2] + b.h]); });
      var W = stage.clientWidth, H = stage.clientHeight;
      /* slots in label widths / heights: above, one row up, left, right, two rows up. Seen from far away a label
         that cannot sit on or just above its part is dropped rather than scattered. */
      var SLOTS = [[0, 0], [0, -1.1], [-.5, .95], [.5, .95], [0, -2.2]], far = viewScale < .72, lift = gap * labelScale;
      Object.keys(nodes).map(function (id) { return nodes[id]; }).sort(function (a, b) { return prio(b) - prio(a); }).forEach(function (r) {
        var pinned = r.node.id === st.selected || r.node.id === st.hovered, found = null;
        var order = [r.slot || 0].concat([0, 1, 2, 3, 4].filter(function (i) { return i !== (r.slot || 0); }));
        if (far) order = order.filter(function (i) { return i < 2; });
        for (var i = 0; i < order.length && !found; i++) {
          var sl = SLOTS[order[i]], dx = sl[0] * (r.lw + 22), dy = sl[1] * (r.lh + 5);
          var x0 = r.sx - r.lw / 2 + dx - 3, y0 = r.sy - r.lh - lift + dy - 2, box = [x0, y0, x0 + r.lw + 6, y0 + r.lh + 4];
          var clash = box[0] < 4 || box[2] > W - 4 || box[1] < 4 || box[3] > H - 4 || placed.some(function (q) { return box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1]; });
          if (!clash || (pinned && i === order.length - 1)) found = { slot: order[i], dx: dx, dy: dy, box: box };
        }
        r.hidden = !found || r.off;
        if (found) { r.slot = found.slot; r.dx = found.dx; r.dy = found.dy; if (!r.hidden) placed.push(found.box); }
        r.label.classList.toggle('is-hidden', r.hidden);
      });
      needs = true;
    }

    /* ---------- state */
    function emphasise(now) {
      var lit = null, litEdge = function () { return true; };
      if (st.tour >= 0) {
        var f = model.tours[0].steps[st.tour].focus; lit = {}; f.forEach(function (id) { lit[id] = 1; });
        litEdge = function (e) { return lit[e.from] && lit[e.to]; };
      } else if (st.selected) {
        lit = {}; lit[st.selected] = 1;
        model.adj[st.selected].forEach(function (e) { lit[e.from] = 1; lit[e.to] = 1; });
        litEdge = function (e) { return e.from === st.selected || e.to === st.selected; };
      }
      Object.keys(nodes).forEach(function (id) {
        var r = nodes[id]; r.eT = !lit || lit[id] ? 1 : (style.dim || .14); if (now) r.e = r.eT;
        r.label.classList.toggle('is-dim', r.eT < 1);
        r.label.classList.toggle('is-selected', id === st.selected);
        r.label.classList.toggle('is-hot', id === st.hovered && id !== st.selected);
      });
      edgeRegs.forEach(function (er) {
        var on = litEdge(er.edge);
        er.eT = !lit ? 1 : on ? 1 : .07;
        er.hotT = (lit && on) || (st.hovered && (er.edge.from === st.hovered || er.edge.to === st.hovered)) ? 1 : 0;
        if (now) { er.e = er.eT; er.hot = er.hotT; }
      });
      if (marker) {
        var sr = st.selected && nodes[st.selected];
        marker.visible = !!sr; if (sr) { marker.position.copy(sr.base); marker.scale.setScalar(sr.radius); }
      }
      /* a style that marks the selection on the part itself, rather than with one shared marker */
      if (style.onSelect) style.onSelect(st.selected ? nodes[st.selected] : null, ctx);
      if (now) applyMats();
      needs = true; settlePending = true;
    }
    function applyMats() {
      Object.keys(nodes).forEach(function (id) { var r = nodes[id]; r.mats.forEach(function (m) { var tr = m.userData.t || r.e < .995; m.opacity = m.userData.o * r.e; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } }); });
      edgeRegs.forEach(function (er) {
        er.mats.forEach(function (m) {
          m.opacity = Math.min(1, m.userData.o * er.e * (1 + .5 * er.hot)); if (!m.transparent) { m.transparent = true; m.needsUpdate = true; }
          if (m.userData.w) m.linewidth = m.userData.w * (1 + .45 * er.hot);
        });
      });
    }
    function select(id) { if (st.tour >= 0) setTour(-1, true); st.selected = id === st.selected ? null : id; emphasise(); renderInspector(); }
    function hover(id) { if (st.hovered === id) return; st.hovered = id; canvas.style.cursor = id ? 'pointer' : ''; emphasise(); }
    function setTour(i, quiet) {
      var steps = model.tours[0] ? model.tours[0].steps : [];
      st.tour = i < 0 || !steps.length ? -1 : clamp(i, 0, steps.length - 1);
      if (st.tour >= 0) st.selected = null;
      tourBtn.setAttribute('aria-pressed', String(st.tour >= 0));
      tourCard.hidden = st.tour < 0; tourCard.replaceChildren();
      if (st.tour >= 0) {
        var step = steps[st.tour];
        tourCard.append(
          h('small', { text: model.tours[0].title + ' · ' + (st.tour + 1) + ' / ' + steps.length }),
          h('h3', { text: step.title }), h('p', { text: step.body }),
          h('nav', null,
            h('button', { 'class': 'r3-btn', type: 'button', text: 'Back', disabled: st.tour === 0, onclick: function () { setTour(st.tour - 1); } }),
            h('i', null, steps.map(function (_, k) { return h('u', { 'class': k <= st.tour ? 'on' : '' }); })),
            st.tour < steps.length - 1
              ? h('button', { 'class': 'r3-btn', type: 'button', 'aria-pressed': 'true', text: 'Next', onclick: function () { setTour(st.tour + 1); } })
              : h('button', { 'class': 'r3-btn', type: 'button', 'aria-pressed': 'true', text: 'Finish', onclick: function () { setTour(-1); } })));
      }
      if (!quiet) { emphasise(); renderInspector(); }
    }
    function setTheme(t) { st.theme = t; document.documentElement.dataset.theme = t; build(true); }
    function load(i) { st.sample = i; st.selected = null; st.hovered = null; st.tour = -1; st.userMoved = false; tourCard.hidden = true; tourBtn.setAttribute('aria-pressed', 'false'); build(false); }

    /* ---------- inspector */
    function kindSwatch(kind) { return s('svg', { viewBox: '0 0 20 8', 'class': 'r3-kind' }, s('line', { 'class': 'k-' + kind, x1: 0, y1: 4, x2: 20, y2: 4 })); }
    function renderChrome() {
      var repo = model.repo;
      brand.replaceChildren(h('small', { text: repo.archetype + ' · rev ' + repo.revision }), h('h1', { text: repo.name }), h('p', { text: repo.tagline }));
      [].forEach.call(segs.children, function (b, i) { b.setAttribute('aria-pressed', String(i === st.sample)); });
      themeBtn.textContent = st.theme === 'dark' ? 'Light' : 'Dark';
      renderInspector();
    }
    function renderInspector() {
      var repo = model.repo, kids = [];
      if (st.selected) {
        var n = model.all[st.selected], out = [], inc = [];
        model.adj[n.id].forEach(function (e) { (e.from === n.id ? out : inc).push(e); });
        var linkRow = function (e, other, arrow) {
          return h('li', null, h('button', { 'class': 'r3-row', type: 'button', onclick: function () { select(other.id); } },
            kindSwatch(e.kind), h('span', null, arrow + ' ' + other.label), h('em', { text: e.label || (e.weight ? e.weight + ' imports' : '') })));
        };
        kids.push(
          h('button', { 'class': 'r3-back', type: 'button', text: '← ' + repo.name + ' overview', onclick: function () { select(n.id); } }),
          h('section', null,
            h('div', { 'class': 'r3-eyebrow' }, h('span', { 'class': 'r3-chip' }, glyph(n.role), ROLE[n.role]), n.isExternal ? 'Outside the repo' : model.layers[n.layerIndex].label + ' layer'),
            h('h2', { text: n.label }), h('p', { text: n.summary })));
        if (n.stats) kids.push(h('div', { 'class': 'r3-stats', style: 'grid-template-columns:repeat(3,minmax(0,1fr))' },
          h('div', null, h('b', { text: fmt(n.stats.files) }), h('span', { text: 'files' })),
          h('div', null, h('b', { text: fmt(n.stats.loc) }), h('span', { text: 'lines' })),
          h('div', null, h('b', { text: String(out.length + inc.length) }), h('span', { text: 'links' }))));
        if (n.children) kids.push(h('section', null, h('h4', { text: 'Inside' }), h('div', { 'class': 'r3-chips' }, n.children.map(function (c) { return h('span', { text: c }); }))));
        if (n.entry_points) kids.push(h('section', null, h('h4', { text: 'Entry points' }), h('ul', { 'class': 'r3-list' }, n.entry_points.map(function (p) {
          return h('li', null, h('div', { 'class': 'r3-row' }, h('span', { 'class': 'r3-n', text: '▸' }), h('span', { 'class': 'r3-mono', text: p.path + ':' + p.line }), h('em', { text: p.label })));
        }))));
        if (n.key_files) kids.push(h('section', null, h('h4', { text: 'Key files' }), h('ul', { 'class': 'r3-list' }, n.key_files.map(function (p) {
          return h('li', null, h('div', { 'class': 'r3-row' }, h('span', { 'class': 'r3-n', text: '·' }), h('span', { 'class': 'r3-mono', text: p })));
        }))));
        if (out.length) kids.push(h('section', null, h('h4', { text: 'Reaches' }), h('ul', { 'class': 'r3-list' }, out.map(function (e) { return linkRow(e, e.b, '→'); }))));
        if (inc.length) kids.push(h('section', null, h('h4', { text: 'Reached by' }), h('ul', { 'class': 'r3-list' }, inc.map(function (e) { return linkRow(e, e.a, '←'); }))));
      } else {
        var entries = [];
        model.nodes.forEach(function (nd) { (nd.entry_points || []).forEach(function (p) { entries.push({ n: nd, p: p }); }); });
        kids.push(
          h('section', null, h('div', { 'class': 'r3-eyebrow', text: repo.archetype }), h('h2', { text: repo.tagline }), h('p', { text: repo.purpose })),
          h('div', { 'class': 'r3-stats' },
            h('div', null, h('b', { text: fmt(repo.stats.files) }), h('span', { text: 'files' })),
            h('div', null, h('b', { text: fmt(repo.stats.loc) }), h('span', { text: 'lines' })),
            h('div', null, h('b', { text: String(model.nodes.length) }), h('span', { text: 'parts' })),
            h('div', null, h('b', { text: String(model.edges.length) }), h('span', { text: 'links' }))),
          h('section', null,
            h('div', { 'class': 'r3-langbar' }, repo.stats.languages.map(function (l) { return h('i', { style: 'flex:' + l[1] }); })),
            h('div', { 'class': 'r3-langs' }, repo.stats.languages.map(function (l) { return h('span', null, h('b', { text: l[0] }), ' ' + l[1] + '%'); }))),
          model.tours[0] && st.tour < 0 ? h('button', { 'class': 'r3-cta', type: 'button', onclick: function () { setTour(0); } }, h('span', { text: 'Tour: ' + model.tours[0].title }), h('span', { text: model.tours[0].steps.length + ' steps' })) : null,
          h('section', null, h('h4', { text: 'Layers, surface to foundation' }), h('ul', { 'class': 'r3-list' }, model.layers.map(function (l, i) {
            return h('li', null, h('div', { 'class': 'r3-row' }, h('span', { 'class': 'r3-n', text: String(i + 1).padStart(2, '0') }), h('span', null, l.label), h('em', { text: l.nodes.length + (l.nodes.length === 1 ? ' part' : ' parts') })));
          }))),
          h('section', null, h('h4', { text: 'Entry points' }), h('ul', { 'class': 'r3-list' }, entries.map(function (x) {
            return h('li', null, h('button', { 'class': 'r3-row', type: 'button', onclick: function () { select(x.n.id); } }, glyph(x.n.role), h('span', { 'class': 'r3-mono', text: x.p.path + ':' + x.p.line }), h('em', { text: x.p.label })));
          }))));
      }
      inspector.replaceChildren.apply(inspector, [st.tour >= 0 ? tourCard : null].concat(kids).filter(Boolean));
      inspector.scrollTop = 0;
    }

    /* ---------- camera */
    function fit(reframe) {
      var W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return;
      renderer.setSize(W, H, false);
      var aspect = W / H;
      if (camera.isPerspectiveCamera) camera.aspect = aspect; else { camera.left = -aspect; camera.right = aspect; camera.top = 1; camera.bottom = -1; }
      if (reframe || !st.userMoved) {
        var b = ctx.bounds, c = b.getCenter(new T.Vector3());
        var az = rad(P.az != null ? +P.az : cd.az), el = rad(P.el != null ? +P.el : cd.el);
        var dir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
        var right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), dir).normalize(), up = new T.Vector3().crossVectors(dir, right);
        var hw = 0, hh = 0, hd = 0;
        for (var i = 0; i < 8; i++) {
          v3.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c);
          hw = Math.max(hw, Math.abs(v3.dot(right))); hh = Math.max(hh, Math.abs(v3.dot(up))); hd = Math.max(hd, Math.abs(v3.dot(dir)));
        }
        if (ctx.outline) { /* fit what is actually seen from this side, and centre on it */
          var u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
          ctx.outline.forEach(function (q) {
            var u = v3.copy(q).sub(c).dot(right), w = v3.dot(up);
            u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w);
          });
          hw = (u1 - u0) / 2; hh = (w1 - w0) / 2; c.addScaledVector(right, (u0 + u1) / 2).addScaledVector(up, (w0 + w1) / 2);
        }
        /* keep the scene clear of the top bar and the legend; on a narrow screen the bar stacks and is much taller */
        var narrow = W <= 880, padTop = Math.min(.45, (narrow ? topBar.offsetHeight + 4 : 84) / H), padBot = Math.min(.2, (narrow ? legend.offsetHeight + 22 : 44) / H), usable = 1 - padTop - padBot;
        hh = hh / usable; c.addScaledVector(up, hh * (padTop - padBot));
        if (camera.isPerspectiveCamera) {
          var tv = Math.tan(rad(cd.fov) / 2), dist = Math.max(hh / tv, hw / (tv * aspect)) * cd.margin + hd * (cd.depth == null ? .3 : cd.depth);
          camera.position.copy(c).addScaledVector(dir, dist);
        } else {
          camera.zoom = 1 / (Math.max(hh, hw / aspect) * cd.margin);
          camera.position.copy(c).addScaledVector(dir, 120);
        }
        controls.target.copy(c); controls.update();
      }
      camera.updateProjectionMatrix(); needs = true; settlePending = true;
    }

    /* ---------- pointer */
    var ray = new T.Raycaster(), ptr = new T.Vector2(), ptrDirty = false, down = null;
    canvas.addEventListener('pointermove', function (ev) { var r = canvas.getBoundingClientRect(); ptr.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ptrDirty = true; });
    canvas.addEventListener('pointerleave', function () { ptrDirty = false; hover(null); });
    canvas.addEventListener('pointerdown', function (ev) { down = [ev.clientX, ev.clientY]; });
    canvas.addEventListener('pointerup', function (ev) {
      if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) return;
      var id = pick(); if (id) select(id); else if (st.selected) select(st.selected);
    });
    function pick() { ray.setFromCamera(ptr, camera); var hit = ray.intersectObjects(proxies, false)[0]; return hit ? hit.object.userData.id : null; }
    window.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { if (st.tour >= 0) setTour(-1); else if (st.selected) select(st.selected); }
      else if (st.tour >= 0 && ev.key === 'ArrowRight') setTour(st.tour + 1);
      else if (st.tour >= 0 && ev.key === 'ArrowLeft') setTour(st.tour - 1);
    });
    new ResizeObserver(function () { fit(false); }).observe(stage);

    /* ---------- loop */
    var last = performance.now();
    function frame(t) {
      requestAnimationFrame(frame);
      var dt = clamp((t - last) / 1000, 0, .05); last = t;
      controls.update();
      var anim = false, k = 1 - Math.exp(-dt * 11);
      Object.keys(nodes).forEach(function (id) { var r = nodes[id]; if (Math.abs(r.eT - r.e) > .003) { r.e += (r.eT - r.e) * k; anim = true; } else r.e = r.eT; });
      edgeRegs.forEach(function (er) {
        if (Math.abs(er.eT - er.e) > .003) { er.e += (er.eT - er.e) * k; anim = true; } else er.e = er.eT;
        if (Math.abs(er.hotT - er.hot) > .003) { er.hot += (er.hotT - er.hot) * k; anim = true; } else er.hot = er.hotT;
      });
      if (anim) applyMats();
      if (st.motion && beads.length) {
        beads.forEach(function (b) {
          b.t = (b.t + dt * b.speed) % 1; b.curve.getPointAt(b.t, b.mesh.position);
          var fade = Math.min(1, b.t * 8, (1 - b.t) * 8) * (b.reg.e > .5 ? 1 : 0);
          b.mesh.visible = fade > .02; b.mesh.material.opacity = fade; b.mesh.material.transparent = true;
        });
        anim = true;
      } else beads.forEach(function (b) { b.mesh.visible = false; });
      tickers.forEach(function (fn) { if (fn(dt, t / 1000) !== false) anim = true; });
      if (ptrDirty) { ptrDirty = false; hover(pick()); }
      if (anim || needs) { needs = false; renderer.render(scene, camera); placeLabels(); }
      if (settlePending && t - lastMove > 140) settle();
    }

    build(false);
    if (P.select && model.all[P.select]) select(P.select);
    if (P.tour) setTour(+P.tour - 1);
    requestAnimationFrame(frame);
    window.__r3d = Object.freeze({ state: function () { return { style: style.id, theme: st.theme, sample: R3.samples[st.sample].key, selected: st.selected, tour: st.tour, nodes: Object.keys(nodes).length, edges: edgeRegs.length, view: Math.round(viewScale * 100) / 100, labelScale: labelScale, labelsShown: Object.keys(nodes).filter(function (id) { return !nodes[id].hidden; }).length }; } });
  };
})();
