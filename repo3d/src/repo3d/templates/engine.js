/* repo3d studio engine (PROMPT.md section 7). It reads the one embedded map, keeps the state, owns the
   camera, the labels, the inspector, the URL and the QA hooks, and asks the style for everything that has a
   look: the plan (where things stand and where wiring runs) and the drawing of that plan. This file holds no
   colours, no shapes and no layout numbers; every constant it uses comes from the style's TUNING table.

   Flow of data, one way:  map -> model -> view(scope) -> plan (style, plain data) -> drawing (style)
   and, beside it:         state -> focus -> drawing, labels, inspector, URL. */
(function () {
  'use strict';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var R3 = window.Repo3D = { def: null, boot: boot };
  R3.style = function (def) { R3.def = def; };

  /* ================================================================ small helpers */
  var clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  var rad = function (d) { return d * Math.PI / 180; };
  var deg = function (r) { return r * 180 / Math.PI; };
  var arr = function (x) { return Array.isArray(x) ? x : []; };
  var str = function (x) { return x == null ? '' : String(x); };
  function fill(e, attrs, kids) {
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    kids.forEach(function add(kid) { if (Array.isArray(kid)) kid.forEach(add); else if (kid != null && kid !== false) e.append(kid); });
    return e;
  }
  function h(tag, attrs) { return fill(document.createElement(tag), attrs, [].slice.call(arguments, 2)); }
  function s(tag, attrs) { return fill(document.createElementNS(SVGNS, tag), attrs, [].slice.call(arguments, 2)); }
  var fmt = function (n) { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); };
  var ROLE = { 'interface': 'Interface', service: 'Service', library: 'Library', contract: 'Contract', pipeline: 'Pipeline', storage: 'Storage', tooling: 'Tooling', platform: 'Platform' };
  var KIND = { call: 'Call', data: 'Data flow', 'static': 'Import' };
  var KINDS = { call: 'Calls', data: 'Data flow', 'static': 'Imports' };

  /* ================================================================ the map, read once */
  function readMap() {
    var el = document.getElementById('repo-map');
    try { return JSON.parse(el ? el.textContent : 'null') || {}; } catch (err) { return { _error: String(err && err.message || err) }; }
  }

  /* map -> model: structure only, no positions, colours or sizes. Every derived field may be missing. */
  function normalize(map, roles, unknownWeight) {
    var repo = map.repo || {};
    var layers = arr(map.layers).map(function (l, i) { return { id: str(l.id), label: str(l.label || l.id), hint: str(l.hint), index: i }; });
    if (!layers.length) layers.push({ id: 'all', label: 'Repository', hint: '', index: 0 });
    var li = {}; layers.forEach(function (l) { li[l.id] = l.index; });
    var all = {}, tops = [];
    function node(n, parent, depth) {
      var o = {
        id: str(n.id), label: str(n.label || n.id), role: roles.indexOf(n.role) >= 0 ? n.role : 'library', roleInferred: !!n.role_inferred,
        summary: str(n.summary), responsibilities: arr(n.responsibilities).map(str), paths: arr(n.paths).map(str),
        entryPoints: arr(n.entry_points), keyFiles: arr(n.key_files), stats: n.stats || null,
        parent: parent ? parent.id : null, depth: depth, children: [], isExternal: false,
        layerIndex: parent ? parent.layerIndex : (li[n.layer] != null ? li[n.layer] : 0)
      };
      o.hasEntry = o.entryPoints.length > 0;
      if (!o.id || all[o.id]) return null;
      all[o.id] = o;
      arr(n.children).forEach(function (c) { var k = node(c, o, depth + 1); if (k) o.children.push(k.id); });
      return o;
    }
    arr(map.nodes).forEach(function (n) { var o = node(n, null, 0); if (o) tops.push(o); });
    var maxFiles = 0;
    tops.forEach(function (n) { if (n.stats && n.stats.files > maxFiles) maxFiles = n.stats.files; });
    tops.forEach(function (n) { n.weight = maxFiles > 0 ? Math.sqrt(((n.stats && n.stats.files) || 0) / maxFiles) : unknownWeight; });
    var externals = [];
    arr(map.externals).forEach(function (x) {
      var id = str(x.id); if (!id || all[id]) return;
      var o = all[id] = { id: id, label: str(x.label || id), role: roles.indexOf(x.role) >= 0 ? x.role : 'service', summary: str(x.summary), location: str(x.location),
        isExternal: true, hasEntry: false, children: [], parent: null, depth: 0, weight: 0, entryPoints: [], keyFiles: [], responsibilities: [], paths: [], stats: null };
      externals.push(o);
    });
    var edges = [], seen = {};
    arr(map.edges).forEach(function (e) {
      var f = str(e.from), t = str(e.to), kind = e.kind === 'data' || e.kind === 'static' ? e.kind : 'call', id = f + '>' + t + ':' + kind;
      if (!all[f] || !all[t] || f === t || seen[id]) return;
      seen[id] = true;
      edges.push({ index: edges.length, id: id, from: f, to: t, kind: kind, label: str(e.label), weight: +e.weight || 0, evidence: e.evidence || null });
    });
    var topOf = function (id) { var n = all[id]; while (n && n.parent) n = all[n.parent]; return n; };
    externals.forEach(function (x) { /* an outside system stands by the layer of the first part it is linked to */
      var e = edges.filter(function (q) { return q.from === x.id || q.to === x.id; }).map(function (q) { return topOf(q.from === x.id ? q.to : q.from); }).filter(function (o) { return o && !o.isExternal; })[0];
      x.layerIndex = e ? e.layerIndex : 0;
    });
    var tours = arr(map.tours).map(function (t) {
      return { title: str(t.title), steps: arr(t.steps).map(function (q) { return { title: str(q.title), body: str(q.body), focus: arr(q.focus).map(str).filter(function (id) { return all[id]; }) }; }) };
    }).filter(function (t) { return t.steps.length; });
    return { repo: repo, layers: layers, tops: tops, externals: externals, all: all, edges: edges, tours: tours, topOf: topOf };
  }

  /* model + scope -> what is shown: parts, and links merged onto what is visible. While a part is closed, links
     to anything inside it are drawn to the part itself, merged per (from, to, kind). `scope.open` lists opened
     parts; opening is drawn by a later milestone, the merging here already honours it. */
  function viewOf(model, scope, cap) {
    var shown = {};
    model.tops.forEach(function (n) { shown[n.id] = true; });
    model.externals.forEach(function (n) { shown[n.id] = true; });
    var vis = function (id) { var n = model.all[id]; while (n && !shown[n.id]) n = model.all[n.parent]; return n ? n.id : null; };
    var merged = {}, links = [];
    model.edges.forEach(function (e) {
      var f = vis(e.from), t = vis(e.to); if (!f || !t || f === t) return;
      var id = f + '>' + t + ':' + e.kind, l = merged[id];
      if (!l) { l = merged[id] = { id: id, from: f, to: t, kind: e.kind, members: [], weight: 0 }; links.push(l); }
      l.members.push(e.index); l.weight += e.weight || 0;
    });
    var stat = links.filter(function (l) { return l.kind === 'static'; });
    var keep = {};
    stat.slice().sort(function (a, b) { return b.weight - a.weight || (a.id < b.id ? -1 : 1); }).forEach(function (l, i) { keep[l.id] = scope.allStatic || i < cap; });
    var out = links.filter(function (l) { return l.kind !== 'static' || keep[l.id]; });
    var parts = model.tops.map(function (n) { return n.id; }).concat(model.externals.map(function (n) { return n.id; }));
    return { parts: parts, links: out, byId: index(out), staticTotal: stat.length, staticShown: stat.filter(function (l) { return keep[l.id]; }).length, vis: vis };
  }
  function index(list) { var o = {}; list.forEach(function (x) { o[x.id] = x; }); return o; }

  /* ================================================================ URL state: read the query and the hash, write the hash */
  var PARAMS = ['theme', 'motion', 'webgl', 'az', 'el', 'open', 'select', 'tour', 'panel'];
  function readParams() {
    var out = {};
    [location.search.replace(/^\?/, ''), location.hash.replace(/^#/, '')].forEach(function (q) {
      q.split('&').forEach(function (kv) {
        if (!kv) return;
        var i = kv.indexOf('='), k = i < 0 ? kv : kv.slice(0, i), v = i < 0 ? '' : kv.slice(i + 1);
        try { out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (err) { /* a malformed pair is ignored */ }
      });
    });
    return out;
  }

  /* ================================================================ boot */
  function boot() {
    var style = R3.def, TUNING = style.TUNING, LB = TUNING.labels, CAM = TUNING.camera;
    var THREE = window.THREE;
    var map = readMap(), model = normalize(map, style.roles, TUNING.parts.unknownWeight), P = readParams();
    var counters = { sceneBuilds: 0, framesWhileIdle: 0, drawCalls: 0, frames: 0, renders: 0 };
    var mqDark = window.matchMedia('(prefers-color-scheme: dark)'), mqCalm = window.matchMedia('(prefers-reduced-motion: reduce)');

    var st = {
      theme: P.theme === 'dark' || P.theme === 'light' ? P.theme : (mqDark.matches ? 'dark' : 'light'),
      themeExplicit: P.theme === 'dark' || P.theme === 'light',
      motionParam: P.motion === '0' ? false : P.motion === '1' ? true : null,
      flowPaused: false, webgl: P.webgl !== '0', panel: P.panel !== '0',
      sel: null, hover: null, tour: null, open: P.open ? P.open.split(',').filter(Boolean) : [], allStatic: false,
      view: 'default', ready: false
    };
    var motionOn = function () { return st.motionParam != null ? st.motionParam : !mqCalm.matches; };
    var flowOn = function () { return motionOn() && !st.flowPaused; };

    document.documentElement.dataset.theme = st.theme;
    document.head.append(h('style', { text: style.cssText() }));

    /* ---------- the plan: a pure function of the map and the scope */
    var V, plan;
    function replan() {
      V = viewOf(model, { open: st.open, allStatic: st.allStatic }, TUNING.wiring.staticCap);
      var parts = V.parts.map(function (id) {
        var n = model.all[id];
        return { id: id, tray: n.layerIndex, role: n.role, weight: n.weight, hasEntry: n.hasEntry, isExternal: n.isExternal, children: n.children.length };
      });
      plan = style.plan({ layers: model.layers, parts: parts, links: V.links.map(function (l) { return { id: l.id, from: l.from, to: l.to, kind: l.kind }; }), measure: THREE && st.webgl ? style.measure : style.measureFallback });
      plan.linkById = index(plan.links); plan.busById = index(plan.buses); plan.runById = index(plan.runs);
    }
    replan();

    /* ---------- chrome */
    var glyph = function (role) { return s('svg', { viewBox: '0 0 16 16', 'class': 'r3-glyph', 'aria-hidden': 'true' }, s('path', { d: style.glyphs[role] || style.glyphs.library })); };
    var kindMark = function (kind, w) {
      var k = style.kindMarks[kind];
      return s('svg', { viewBox: '0 0 ' + (w || 24) + ' 8', 'class': 'r3-kind r3-kind--' + kind, 'aria-hidden': 'true' },
        s('line', { x1: 1, y1: 4, x2: (w || 24) - 1, y2: 4, 'stroke-width': k.width, 'stroke-dasharray': k.dash, 'stroke-linecap': k.round ? 'round' : 'butt' }));
    };
    var canvas = h('canvas', { 'class': 'r3-canvas', tabindex: '0', 'aria-label': 'Architecture scene. Drag to orbit, scroll to zoom, click a part to inspect it.' });
    var leaders = s('svg', { 'class': 'r3-leaders', 'aria-hidden': 'true' });
    var overlay = h('div', { 'class': 'r3-overlay' }, leaders);
    var reveal = h('div', { 'class': 'r3-label r3-reveal', 'aria-hidden': 'true', hidden: true });
    var brand = h('div', { 'class': 'r3-brand' });
    var btn = function (text, onclick, extra) { return h('button', Object.assign({ 'class': 'r3-btn', type: 'button', text: text, onclick: onclick }, extra || {})); };
    var tourBtn = btn('Tour', function () { if (st.tour) dispatch({ type: 'tour', tour: null }); else dispatch({ type: 'tour', tour: { t: 0, s: 0 } }); }, { 'aria-pressed': 'false' });
    var viewSeg = h('div', { 'class': 'r3-seg', role: 'group', 'aria-label': 'View' },
      ['default', 'second'].map(function (v) { return h('button', { type: 'button', 'data-view': v, text: style.camera.viewNames[v], onclick: function () { goView(v); } }); }));
    var flowBtn = btn('Pause flow', function () { dispatch({ type: 'flow' }); }, { 'aria-pressed': 'false', title: 'P' });
    var themeBtn = btn('', function () { dispatch({ type: 'theme', theme: st.theme === 'dark' ? 'light' : 'dark' }); });
    var resetBtn = btn('Reset view', function () { resetView(); }, { title: 'R' });
    var panelBtn = btn('Inspector', function () { dispatch({ type: 'panel' }); }, { 'aria-pressed': 'true', title: 'I' });
    var controlsBar = h('div', { 'class': 'r3-controls' }, model.tours.length ? tourBtn : null, viewSeg, flowBtn, themeBtn, resetBtn, panelBtn);
    var topBar = h('header', { 'class': 'r3-top' }, brand, controlsBar);
    var staticBtn = h('button', { 'class': 'r3-link', type: 'button', onclick: function () { dispatch({ type: 'allStatic' }); } });
    var legend = h('footer', { 'class': 'r3-legend' },
      ['call', 'data', 'static'].map(function (k) { return h('span', null, kindMark(k, 26), KINDS[k]); }),
      staticBtn,
      h('span', null, h('i', { 'class': 'r3-entry-dot', 'aria-hidden': 'true' }), 'Entry point'),
      h('em', { text: 'Drag to orbit · scroll to zoom · click a part' }));
    var notice = h('div', { 'class': 'r3-notice', hidden: true });
    var stage = h('main', { 'class': 'r3-stage' }, canvas, overlay, reveal, topBar, legend, notice);
    var inspector = h('aside', { 'class': 'r3-inspector', 'aria-label': 'Inspector', tabindex: '-1' });
    var app = h('div', { 'class': 'r3-app' }, stage, inspector);
    document.body.append(app);

    /* ---------- the 3D view */
    var renderer = null, camera = null, controls = null, scene = null, handle = null, ray = null;
    if (THREE && st.webgl) {
      try {
        renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
      } catch (err) { renderer = null; }
    }
    if (renderer) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, TUNING.pixelRatioCap));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      camera = new THREE.OrthographicCamera(-1, 1, 1, -1, CAM.near, CAM.far);
      controls = new THREE.OrbitControls(camera, canvas);
      controls.enableDamping = motionOn(); controls.dampingFactor = CAM.damping; controls.rotateSpeed = CAM.rotateSpeed; controls.zoomSpeed = CAM.zoomSpeed;
      controls.minPolarAngle = rad(90 - CAM.maxEl); controls.maxPolarAngle = rad(90 - CAM.minEl);
      controls.enablePan = true; controls.screenSpacePanning = true;
      ray = new THREE.Raycaster();
      buildScene();
    } else {
      canvas.hidden = true; notice.hidden = false;
      notice.textContent = !THREE ? 'This page was built without its 3D renderer.' : !st.webgl ? 'The 3D view is switched off (webgl=0).' : 'WebGL is not available in this browser.';
    }
    function buildScene() {
      if (handle) handle.dispose();
      scene = new THREE.Scene();
      handle = style.draw({ scene: scene, theme: st.theme }, plan);
      counters.sceneBuilds++;
    }

    /* ================================================================ state machine */
    function stepOf(tour) { var t = model.tours[tour.t]; return t ? t.steps[tour.s] : null; }
    /* focus: the hovered or selected part with its links and the parts at their other ends; a link and its
       ends; a bus and everything on it; or the parts of the current tour step and the links between them */
    function focusOf() {
      var parts = new Set(), links = new Set(), selected = null;
      if (st.tour) {
        var step = stepOf(st.tour);
        (step ? step.focus : []).forEach(function (id) { var v = V.vis(id); if (v) parts.add(v); });
        plan.links.forEach(function (l) { if (parts.has(l.from) && parts.has(l.to)) links.add(l.id); });
        return { parts: parts, links: links, selected: null, tour: true };
      }
      var f = st.sel || (st.hover && st.hover.type === 'part' ? st.hover : null);
      if (!f) return null;
      if (f.type === 'part') {
        parts.add(f.id); selected = st.sel ? f.id : null;
        plan.links.forEach(function (l) { if (l.from === f.id || l.to === f.id) { links.add(l.id); parts.add(l.from); parts.add(l.to); } });
      } else if (f.type === 'link') {
        var l = plan.linkById[f.id]; if (l) { links.add(l.id); parts.add(l.from); parts.add(l.to); }
      } else if (f.type === 'bus') {
        var b = plan.busById[f.id]; if (b) b.links.forEach(function (id) { var q = plan.linkById[id]; links.add(id); parts.add(q.from); parts.add(q.to); });
      }
      return { parts: parts, links: links, selected: selected };
    }
    function validSel(sel) {
      if (!sel) return null;
      if (sel.type === 'part') return plan.parts[sel.id] ? sel : null;
      if (sel.type === 'link') return plan.linkById[sel.id] ? sel : null;
      if (sel.type === 'bus') return plan.busById[sel.id] ? sel : null;
      return null;
    }
    function dispatch(a) {
      var prev = { sel: st.sel, tour: st.tour, hover: st.hover };
      switch (a.type) {
        case 'select': st.sel = validSel(a.sel); if (st.sel) st.tour = null; break;
        case 'hover': if (sameSel(st.hover, a.hover)) return; st.hover = a.hover; break;
        case 'tour':
          if (a.tour && model.tours[a.tour.t]) {
            var steps = model.tours[a.tour.t].steps; st.tour = { t: a.tour.t, s: clamp(a.tour.s, 0, steps.length - 1) }; st.sel = null;
          } else st.tour = null;
          break;
        case 'theme': st.theme = a.theme; st.themeExplicit = a.explicit !== false; applyTheme(); break;
        case 'flow': st.flowPaused = !st.flowPaused; break;
        case 'panel': st.panel = a.panel != null ? a.panel : !st.panel; break;
        case 'allStatic': st.allStatic = !st.allStatic; replan(); st.sel = validSel(st.sel); if (renderer) { buildScene(); sizeRenderer(); } makeLabels(); break;
      }
      var focusChanged = !sameSel(prev.sel, st.sel) || !sameTour(prev.tour, st.tour) || !sameSel(prev.hover, st.hover) || a.type === 'allStatic';
      if (handle && focusChanged) handle.setFocus(focusOf(), !motionOn());
      if (a.type !== 'hover') { renderChrome(); if (!sameSel(prev.sel, st.sel) || !sameTour(prev.tour, st.tour) || a.type !== 'select') renderInspector(); writeURL(); }
      if (a.type === 'panel') { app.classList.toggle('is-panel-hidden', !st.panel); }
      labelClasses(); updateReveal();
      if (a.type !== 'hover' && a.type !== 'theme' && a.type !== 'flow') settlePending = true;
      if (a.type === 'flow') flowBtn.setAttribute('aria-pressed', String(st.flowPaused));
      wake();
    }
    var sameSel = function (a, b) { return a === b || !!(a && b && a.type === b.type && a.id === b.id); };
    var sameTour = function (a, b) { return a === b || !!(a && b && a.t === b.t && a.s === b.s); };

    /* ---------- theme: recolour, never rebuild */
    function applyTheme() {
      document.documentElement.dataset.theme = st.theme;
      if (handle) handle.setTheme(st.theme);
      needsRender = true;
    }
    mqDark.addEventListener('change', function () { if (!st.themeExplicit) dispatch({ type: 'theme', theme: mqDark.matches ? 'dark' : 'light', explicit: false }); });
    mqCalm.addEventListener('change', function () { if (controls) controls.enableDamping = motionOn(); if (handle) handle.setFocus(focusOf(), true); renderChrome(); wake(); });

    /* ---------- URL: every change is written to the hash; nothing is added to history */
    function selToParam(sel) { return !sel ? '' : sel.type === 'part' ? sel.id : sel.type + ':' + sel.id; }
    function paramToSel(v) {
      if (!v) return null;
      if (plan.parts[v]) return { type: 'part', id: v };
      if (v.indexOf('link:') === 0) return validSel({ type: 'link', id: v.slice(5) });
      if (v.indexOf('bus:') === 0) return validSel({ type: 'bus', id: v });
      var top = model.all[v] ? model.topOf(v) : null; /* a child id selects its visible part */
      return top && plan.parts[V.vis(v)] ? { type: 'part', id: V.vis(v) } : null;
    }
    var urlView = { az: P.az, el: P.el };
    function writeURL() {
      var kv = [];
      var put = function (k, v) { if (v != null && v !== '') kv.push(encodeURIComponent(k) + '=' + encodeURIComponent(v).replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%3E/g, '>').replace(/%7E/g, '~')); };
      if (st.themeExplicit) put('theme', st.theme);
      if (st.motionParam != null) put('motion', st.motionParam ? '1' : '0');
      if (!st.webgl) put('webgl', '0');
      put('az', urlView.az); put('el', urlView.el);
      if (st.open.length) put('open', st.open.join(','));
      put('select', selToParam(st.sel));
      if (st.tour) put('tour', (st.tour.t ? (st.tour.t + 1) + '.' : '') + (st.tour.s + 1));
      if (!st.panel) put('panel', '0');
      var hash = kv.length ? '#' + kv.join('&') : '';
      if (hash !== location.hash && !(hash === '' && location.hash === '#')) {
        try { history.replaceState(history.state, '', location.pathname + location.search + (hash || '#')); } catch (err) { /* some hosts forbid it; state stays in the page */ }
      }
    }
    function applyParams(Q, first) {
      if (Q.theme === 'dark' || Q.theme === 'light') { if (Q.theme !== st.theme || !st.themeExplicit) { st.theme = Q.theme; st.themeExplicit = true; applyTheme(); } }
      st.motionParam = Q.motion === '0' ? false : Q.motion === '1' ? true : null;
      if (controls) controls.enableDamping = motionOn();
      st.panel = Q.panel !== '0'; app.classList.toggle('is-panel-hidden', !st.panel);
      st.open = Q.open ? Q.open.split(',').filter(Boolean) : [];
      var tour = null;
      if (Q.tour) {
        var m = /^(?:(\d+)\.)?(\d+)$/.exec(Q.tour);
        if (m && model.tours[(+m[1] || 1) - 1]) tour = { t: (+m[1] || 1) - 1, s: +m[2] - 1 };
      }
      if (tour) dispatch({ type: 'tour', tour: tour });
      else { if (st.tour) dispatch({ type: 'tour', tour: null }); dispatch({ type: 'select', sel: paramToSel(Q.select) }); }
      if (!first && camera && (Q.az != null || Q.el != null)) { urlView = { az: Q.az, el: Q.el }; setCamera(fitView(viewAngles()), false); }
    }
    window.addEventListener('hashchange', function () { applyParams(readParams(), false); });

    /* ================================================================ camera: the style declares it, one function writes it */
    var cameraWrites = 0, glide = null, userMoved = !!(P.az != null || P.el != null), lastMove = -1e9, moving = false;
    function basis(az, el) {
      var a = rad(az), e = rad(el);
      var dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
      var right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right);
      return { dir: dir, right: right, up: up };
    }
    function viewAngles() {
      var v = style.camera.views[st.view === 'second' ? 'second' : 'default'];
      var az = urlView.az != null && isFinite(+urlView.az) ? +urlView.az : v.az, el = urlView.el != null && isFinite(+urlView.el) ? +urlView.el : v.el;
      return { az: az, el: clamp(el, CAM.minEl, CAM.maxEl) };
    }
    /* fit to the silhouette of what is seen (the stack, its captions and labels), not to a box around it */
    function fitView(ang, points, minSpan) {
      var W = stage.clientWidth || 1, H = stage.clientHeight || 1, aspect = W / H, B = basis(ang.az, ang.el);
      var u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity, v = new THREE.Vector3();
      (points || plan.silhouette).forEach(function (q) {
        v.set(q[0], q[1], q[2]); var u = v.dot(B.right) + (q[3] || 0), w = v.dot(B.up);
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w);
      });
      if (!isFinite(u0)) { u0 = w0 = -1; u1 = w1 = 1; }
      var hw = Math.max((u1 - u0) / 2, (minSpan || 0) / 2), hh = Math.max((w1 - w0) / 2, (minSpan || 0) / 2);
      var c = B.right.clone().multiplyScalar((u0 + u1) / 2).addScaledVector(B.up, (w0 + w1) / 2);
      /* keep clear of the top bar and the legend; on a narrow screen the bar stacks and is much taller */
      var narrow = W <= CAM.narrow, padTop = Math.min(CAM.maxPadTop, (narrow ? topBar.offsetHeight + 4 : CAM.padTop) / H);
      var padBot = Math.min(CAM.maxPadBottom, (narrow ? legend.offsetHeight + 22 : CAM.padBottom) / H), usable = 1 - padTop - padBot;
      hh = hh / usable; c.addScaledVector(B.up, hh * (padTop - padBot));
      var zoom = 1 / (Math.max(hh, hw / aspect) * CAM.margin);
      /* a small map is drawn at the size the style was designed for, not blown up to fill the screen */
      if (!points) zoom = Math.min(zoom, CAM.fitMaxScale * LB.fullAt * 2 / (H * partSize));
      return { az: ang.az, el: ang.el, zoom: zoom, target: c.toArray() };
    }
    function currentView() {
      var off = camera.position.clone().sub(controls.target), len = off.length() || 1;
      return { az: deg(Math.atan2(off.x, off.z)), el: deg(Math.asin(clamp(off.y / len, -1, 1))), zoom: camera.zoom, target: controls.target.toArray() };
    }
    function applyView(v) {
      var B = basis(v.az, v.el), t = new THREE.Vector3().fromArray(v.target);
      controls.target.copy(t); camera.position.copy(t).addScaledVector(B.dir, CAM.distance); camera.up.set(0, 1, 0);
      camera.zoom = v.zoom; camera.lookAt(t); camera.updateProjectionMatrix(); controls.update();
    }
    /* the one function through which every programmatic camera change goes */
    function setCamera(v, smooth) {
      cameraWrites++;
      var fitZoom = fitView(viewAngles()).zoom;
      controls.minZoom = fitZoom * CAM.minZoom; controls.maxZoom = fitZoom * CAM.maxZoom;
      v.zoom = clamp(v.zoom, controls.minZoom, controls.maxZoom);
      if (smooth && motionOn()) { glide = { from: currentView(), to: v, t0: performance.now() }; }
      else { glide = null; applyView(v); markMoved(); }
      wake();
    }
    function stepGlide(now) {
      var g = glide, t = clamp((now - g.t0) / CAM.glide, 0, 1), k = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      var daz = ((g.to.az - g.from.az + 540) % 360) - 180;
      applyView({
        az: g.from.az + daz * k, el: g.from.el + (g.to.el - g.from.el) * k,
        zoom: Math.exp(Math.log(g.from.zoom) + (Math.log(g.to.zoom) - Math.log(g.from.zoom)) * k),
        target: g.from.target.map(function (x, i) { return x + (g.to.target[i] - x) * k; })
      });
      if (t >= 1) glide = null;
    }
    function cancelGlide() { glide = null; }
    function resetView() { if (!camera) return; userMoved = false; urlView = { az: null, el: null }; st.view = 'default'; setCamera(fitView(viewAngles()), true); renderChrome(); writeURL(); }
    function goView(v) { if (!camera) return; userMoved = false; urlView = { az: null, el: null }; st.view = v; setCamera(fitView(viewAngles()), true); renderChrome(); writeURL(); }
    function framePoints(ids) {
      var pts = [], LA = CAM.labelAllow;
      ids.forEach(function (id) {
        var q = plan.parts[id]; if (!q) return;
        pts.push([q.base.x0, q.base.y0, q.base.z0], [q.base.x1, q.base.y0, q.base.z1], [q.base.x0, q.top, q.base.z1], [q.base.x1, q.top, q.base.z0],
          [q.anchor[0], q.top + LA[0], q.z, -LA[1]], [q.anchor[0], q.top + LA[0], q.z, LA[1]]);
      });
      return pts;
    }
    /* F, and "Frame this step": fit what is in focus, at the current angle */
    function frameFocus() {
      if (!camera) return;
      var f = focusOf(), ids = f ? Array.from(f.parts) : Object.keys(plan.parts);
      var cur = currentView(), v = fitView({ az: cur.az, el: cur.el }, framePoints(ids), CAM.frameMinSpan);
      userMoved = true; setCamera(v, true);
    }

    /* ================================================================ labels: track while the camera moves, re-solve once it rests */
    var labels = {}, captions = [], labelQ = 0, viewScale = 1, partSize = 1, settlePending = true, settleTimer = 0;
    var LM = { moveFrames: 0, slotChangesDuringMove: 0, shapeChangesDuringMove: 0, collapsesDuringMove: 0 };
    function makeLabels() {
      Object.keys(labels).forEach(function (id) { labels[id].el.remove(); labels[id].line.remove(); });
      captions.forEach(function (c) { c.el.remove(); });
      labels = {}; captions = [];
      Object.keys(plan.parts).forEach(function (id) {
        var n = model.all[id], q = plan.parts[id];
        var el = h('button', { 'class': 'r3-label is-hidden' + (n.isExternal ? ' is-ext' : '') + (n.hasEntry ? ' has-entry' : ''), type: 'button', 'data-id': id, tabindex: '-1',
          'aria-label': n.label + (n.isExternal ? ', outside the repository' : '') + (n.hasEntry ? ', entry point' : ''),
          onpointerenter: function () { dispatch({ type: 'hover', hover: { type: 'part', id: id } }); },
          onpointerleave: function () { dispatch({ type: 'hover', hover: null }); },
          onclick: function () { dispatch({ type: 'select', sel: sameSel(st.sel, { type: 'part', id: id }) ? null : { type: 'part', id: id } }); } },
          glyph(n.role), h('span', { text: n.label }), n.hasEntry ? h('i', { 'class': 'r3-entry-dot', 'aria-hidden': 'true' }) : null);
        var line = s('line', { 'class': 'r3-leader' });
        overlay.append(el); leaders.append(line);
        labels[id] = { id: id, el: el, line: line, q: q, slot: 0, dx: 0, dy: 0, w: 0, h: 0, hidden: true, sx: NaN, sy: NaN, cx: NaN, cy: NaN };
      });
      plan.trays.forEach(function (tr) {
        var layer = model.layers[tr.index];
        var el = h('div', { 'class': 'r3-caption' }, h('b', { text: layer.label }), layer.hint ? h('i', { text: layer.hint }) : null);
        overlay.append(el); captions.push({ el: el, at: tr.caption, w: 0, h: 0 });
      });
      var own = Object.keys(plan.parts).filter(function (id) { return !plan.parts[id].isExternal; });
      partSize = own.reduce(function (sum, id) { var b = plan.parts[id].body; return sum + Math.max(b.x1 - b.x0, b.z1 - b.z0); }, 0) / Math.max(1, own.length);
      labelQ = 0; settlePending = true;
    }
    var v3 = THREE ? new THREE.Vector3() : null;
    function project(p, out) {
      v3.set(p[0], p[1], p[2]).project(camera);
      out[0] = (v3.x * .5 + .5) * stage.clientWidth; out[1] = (-v3.y * .5 + .5) * stage.clientHeight; out[2] = v3.z;
      return out;
    }
    var pp = [0, 0, 0];
    function measureView() { viewScale = (stage.clientHeight * camera.zoom / 2) * partSize / LB.fullAt; return viewScale; }
    /* every frame: labels keep their slot and shape and follow their anchors */
    function placeLabels(duringMove) {
      var lift = LB.gap * labelQ;
      Object.keys(labels).forEach(function (id) {
        var r = labels[id];
        project(r.q.anchor, pp); r.sx = pp[0]; r.sy = pp[1]; r.off = pp[2] > 1;
        project(r.q.centre, pp); r.cx = pp[0]; r.cy = pp[1];
        var x = r.sx - r.w / 2 + r.dx, y = r.sy - r.h - lift + r.dy;
        r.box = [x, y, x + r.w, y + r.h];
        r.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
        if (!r.hidden && r.slot !== 0) {
          var below = r.dy > 0, lx = clamp(r.sx, x + 6, x + r.w - 6), ly = below ? y : y + r.h;
          r.line.setAttribute('x1', r.sx.toFixed(1)); r.line.setAttribute('y1', (r.sy - 1).toFixed(1)); r.line.setAttribute('x2', lx.toFixed(1)); r.line.setAttribute('y2', ly.toFixed(1));
          r.line.classList.add('is-on');
        } else r.line.classList.remove('is-on');
        if (duringMove) {
          if (r.mSlot !== r.slot) LM.slotChangesDuringMove++;
          if (r.mW !== r.w || r.mH !== r.h) LM.shapeChangesDuringMove++;
          if (r.mHidden !== r.hidden) LM.collapsesDuringMove++;
        }
        r.mSlot = r.slot; r.mW = r.w; r.mH = r.h; r.mHidden = r.hidden;
      });
      captions.forEach(function (c) {
        project(c.at, pp); var x = pp[0] - c.w, y = pp[1] - c.h / 2; c.box = [x, y, x + c.w, y + c.h];
        c.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
      });
      updateReveal();
    }
    function focusIds() {
      var tourIds = {}, step = st.tour ? stepOf(st.tour) : null;
      if (step) step.focus.forEach(function (id) { var v = V.vis(id); if (v) tourIds[v] = true; });
      return tourIds;
    }
    /* once the camera rests: solve overlaps once, with hysteresis, and thin labels out by priority */
    function settle() {
      settlePending = false;
      if (!camera) return;
      measureView();
      var q = clamp(Math.round(viewScale / LB.step) * LB.step, LB.floor, LB.ceil); q = Math.round(q * 100) / 100;
      var far = viewScale < LB.far;
      if (q !== labelQ) {
        labelQ = q;
        overlay.style.setProperty('--r3-ls', q); overlay.style.setProperty('--r3-cs', Math.max(q, LB.captionFloor));
        Object.keys(labels).forEach(function (id) { var r = labels[id]; r.w = r.el.offsetWidth; r.h = r.el.offsetHeight; });
      }
      overlay.classList.toggle('is-far', far);
      captions.forEach(function (c) { c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; });
      placeLabels(false);
      var W = stage.clientWidth, H = stage.clientHeight, E = LB.edge, sr = stage.getBoundingClientRect();
      var placed = captions.map(function (c) { return c.box; });
      [brand, controlsBar, legend].forEach(function (el) { var b = el.getBoundingClientRect(); if (b.width) placed.push([b.left - sr.left, b.top - sr.top, b.right - sr.left, b.bottom - sr.top]); });
      var f = focusOf(), tourIds = focusIds(), selId = st.sel && st.sel.type === 'part' ? st.sel.id : null;
      var prio = function (r) {
        var n = model.all[r.id];
        return (r.id === selId ? 100 : 0) + (tourIds[r.id] ? 40 : 0) + (f && f.parts.has(r.id) ? 20 : f ? -20 : 0) + (n.hasEntry ? 6 : 0) + (n.weight || 0) * 5 - (n.isExternal ? 2 : 0);
      };
      var lift = LB.gap * labelQ, SL = LB.slots;
      Object.keys(labels).map(function (id) { return labels[id]; }).sort(function (a, b) { return prio(b) - prio(a) || (a.id < b.id ? -1 : 1); }).forEach(function (r) {
        var pinned = r.id === selId || !!tourIds[r.id], found = null, cur = r.slot || 0;
        var order = [cur].concat(SL.map(function (_, i) { return i; }).filter(function (i) { return i !== cur; }));
        if (far && !pinned) order = order.filter(function (i) { return i < LB.farSlots; });
        for (var i = 0; i < order.length && !found; i++) {
          var sl = SL[order[i]], dx = sl[0] * (r.w + LB.slotPadX), dy = sl[1] * (r.h + LB.slotPadY);
          var x0 = r.sx - r.w / 2 + dx - LB.box[0], y0 = r.sy - r.h - lift + dy - LB.box[1], box = [x0, y0, x0 + r.w + 2 * LB.box[0], y0 + r.h + 2 * LB.box[1]];
          var clash = box[0] < E || box[2] > W - E || box[1] < E || box[3] > H - E || placed.some(function (b) { return box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]; });
          if (!clash) found = { slot: order[i], dx: dx, dy: dy, box: box };
        }
        if (!found && pinned) found = { slot: 0, dx: 0, dy: 0, box: null };
        r.hidden = !found || r.off;
        if (found) { r.slot = found.slot; r.dx = found.dx; r.dy = found.dy; if (!r.hidden && found.box) placed.push(found.box); }
        r.el.classList.toggle('is-hidden', r.hidden);
      });
      placeLabels(false); labelClasses(); needsRender = true;
    }
    function labelClasses() {
      var f = focusOf(), hov = st.hover && st.hover.type === 'part' ? st.hover.id : null, selId = st.sel && st.sel.type === 'part' ? st.sel.id : null;
      Object.keys(labels).forEach(function (id) {
        var r = labels[id];
        r.el.classList.toggle('is-dim', !!(f && !f.parts.has(id)));
        r.el.classList.toggle('is-selected', id === selId);
        r.el.classList.toggle('is-hot', id === hov && id !== selId);
        r.el.setAttribute('aria-pressed', String(id === selId));
      });
    }
    /* at far zoom, or when a part's label has given way, hovering the part shows its name at readable size */
    function updateReveal() {
      var hov = st.hover && st.hover.type === 'part' ? labels[st.hover.id] : null;
      if (!hov || !camera || (!hov.hidden && labelQ > LB.floor + 1e-6)) { if (!reveal.hidden) reveal.hidden = true; return; }
      if (reveal.dataset.id !== hov.id) {
        var n = model.all[hov.id];
        reveal.replaceChildren(glyph(n.role), h('span', { text: n.label }), n.hasEntry ? h('i', { 'class': 'r3-entry-dot' }) : null);
        reveal.dataset.id = hov.id; reveal.classList.toggle('is-ext', n.isExternal);
      }
      reveal.hidden = false;
      var w = reveal.offsetWidth, hh = reveal.offsetHeight;
      reveal.style.transform = 'translate3d(' + (hov.sx - w / 2).toFixed(1) + 'px,' + (hov.sy - hh - LB.gap).toFixed(1) + 'px,0)';
    }

    /* ================================================================ pointer: parts by ray, then by a generous screen radius; runs by distance */
    var ptr = null, down = null;
    function pickAt(x, y) {
      if (!camera) return null;
      var W = stage.clientWidth, H = stage.clientHeight;
      ray.setFromCamera(new THREE.Vector2(x / W * 2 - 1, -(y / H) * 2 + 1), camera);
      var hit = ray.intersectObjects(handle.pickables, false)[0];
      if (hit) return { type: 'part', id: hit.object.userData.id };
      var best = null, bd = LB.hoverSlop;
      Object.keys(labels).forEach(function (id) {
        var r = labels[id], d = Math.min(Math.hypot(r.cx - x, r.cy - y), Math.hypot(r.sx - x, r.sy - y));
        if (!r.off && d < bd) { bd = d; best = id; }
      });
      if (best) return { type: 'part', id: best };
      var run = null, rd = LB.runSlop, a = [0, 0, 0], b = [0, 0, 0];
      plan.runs.forEach(function (r) {
        for (var i = 1; i < r.pts.length; i++) {
          project(r.pts[i - 1], a); project(r.pts[i], b);
          var d = segDist(x, y, a[0], a[1], b[0], b[1]); if (d < rd) { rd = d; run = r; }
        }
      });
      return run ? { type: 'run', run: run } : null;
    }
    function segDist(px, py, ax, ay, bx, by) {
      var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
      return Math.hypot(px - ax - dx * t, py - ay - dy * t);
    }
    function local(ev) { var r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
    canvas.addEventListener('pointermove', function (ev) {
      if (ev.buttons) return;
      var p = local(ev), hit = pickAt(p[0], p[1]);
      canvas.style.cursor = hit ? 'pointer' : '';
      dispatch({ type: 'hover', hover: hit && hit.type === 'part' ? hit : null });
    });
    canvas.addEventListener('pointerleave', function () { canvas.style.cursor = ''; dispatch({ type: 'hover', hover: null }); });
    canvas.addEventListener('pointerdown', function (ev) { down = [ev.clientX, ev.clientY]; cancelGlide(); });
    canvas.addEventListener('pointerup', function (ev) {
      if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) { down = null; return; }
      down = null;
      var p = local(ev), hit = pickAt(p[0], p[1]), sel = null;
      if (hit && hit.type === 'part') sel = sameSel(st.sel, hit) ? null : hit;
      else if (hit && hit.type === 'run') sel = hit.run.members.length === 1 ? { type: 'link', id: hit.run.members[0] } : { type: 'bus', id: hit.run.bus };
      dispatch({ type: 'select', sel: sel });
    });
    canvas.addEventListener('wheel', function () { cancelGlide(); }, { passive: true, capture: true });
    /* scrolling over a label zooms the scene like scrolling anywhere else */
    overlay.addEventListener('wheel', function (ev) { ev.preventDefault(); canvas.dispatchEvent(new WheelEvent('wheel', ev)); }, { passive: false });
    if (controls) {
      controls.addEventListener('start', function () { cancelGlide(); userMoved = true; st.view = 'user'; wake(); });
      controls.addEventListener('change', function () { markMoved(); wake(); });
      controls.addEventListener('end', function () { wake(); });
    }
    function markMoved() { lastMove = performance.now(); moving = true; settlePending = true; needsRender = true; }

    /* ================================================================ keys that belong to this milestone */
    window.addEventListener('keydown', function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var tag = ev.target && ev.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      var k = ev.key;
      if (camera && glide && k !== 'Shift') cancelGlide();
      if (k === 'Escape') { if (st.sel) dispatch({ type: 'select', sel: null }); else if (st.tour) dispatch({ type: 'tour', tour: null }); }
      else if (k === 'r' || k === 'R') resetView();
      else if (k === 't' || k === 'T') goView(st.view === 'second' ? 'default' : 'second');
      else if (k === 'f' || k === 'F') frameFocus();
      else if (k === 'p' || k === 'P') dispatch({ type: 'flow' });
      else if (k === 'i' || k === 'I') dispatch({ type: 'panel' });
      else if (st.tour && k === 'ArrowRight') dispatch({ type: 'tour', tour: { t: st.tour.t, s: st.tour.s + 1 } });
      else if (st.tour && k === 'ArrowLeft') dispatch({ type: 'tour', tour: { t: st.tour.t, s: st.tour.s - 1 } });
      else return;
      ev.preventDefault();
    });

    /* ================================================================ chrome and inspector */
    function renderChrome() {
      var repo = model.repo;
      var eyebrow = [repo.archetype, repo.revision ? 'rev ' + repo.revision : ''].filter(Boolean).join(' · ');
      brand.replaceChildren(eyebrow ? h('small', { text: eyebrow }) : null, h('h1', { text: str(repo.name) || 'Repository' }), repo.tagline ? h('p', { text: repo.tagline }) : null);
      tourBtn.setAttribute('aria-pressed', String(!!st.tour));
      [].forEach.call(viewSeg.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === st.view)); b.disabled = !camera; });
      themeBtn.textContent = st.theme === 'dark' ? 'Light' : 'Dark';
      themeBtn.setAttribute('aria-label', 'Switch to ' + (st.theme === 'dark' ? 'light' : 'dark') + ' theme');
      flowBtn.hidden = !handle || !handle.flowing() || !motionOn();
      flowBtn.textContent = st.flowPaused ? 'Play flow' : 'Pause flow'; flowBtn.setAttribute('aria-pressed', String(st.flowPaused));
      resetBtn.disabled = !camera;
      panelBtn.setAttribute('aria-pressed', String(st.panel));
      staticBtn.hidden = V.staticTotal <= V.staticShown && !st.allStatic;
      staticBtn.textContent = st.allStatic ? 'Show the heaviest ' + TUNING.wiring.staticCap : 'Show all ' + V.staticTotal + ' imports';
    }
    var copyBtn = function (text) {
      return h('button', { 'class': 'r3-copy', type: 'button', text: 'Copy', 'aria-label': 'Copy ' + text, onclick: function (ev) {
        var b = ev.currentTarget, done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1200); };
        var fallback = function () {
          var ta = h('textarea', { 'class': 'r3-offscreen', readonly: true }); ta.value = text; document.body.append(ta); ta.select();
          try { document.execCommand('copy'); done(); } catch (err) { /* nothing more to try */ } ta.remove();
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
      } });
    };
    var section = function (title) { return h('section', null, title ? h('h4', { text: title }) : null, [].slice.call(arguments, 1)); };
    var stats = function (cells) { return h('div', { 'class': 'r3-stats', style: 'grid-template-columns:repeat(' + cells.length + ',minmax(0,1fr))' }, cells.map(function (c) { return h('div', null, h('b', { text: c[0] }), h('span', { text: c[1] })); })); };
    var linkName = function (l) { return model.all[l.from].label + ' → ' + model.all[l.to].label; };
    function linkTitle(l) {
      l = V.byId[l.id];
      var es = l.members.map(function (i) { return model.edges[i]; });
      if (es.length === 1) return es[0].label || (es[0].weight ? es[0].weight + ' references' : KIND[l.kind]);
      return es.length + ' links';
    }
    function linkRow(l, arrow, other) {
      return h('li', null, h('button', { 'class': 'r3-row', type: 'button', onclick: function () { dispatch({ type: 'select', sel: { type: 'link', id: l.id } }); } },
        kindMark(l.kind, 20), h('span', { text: arrow + ' ' + model.all[other].label }), h('em', { text: linkTitle(l) })));
    }
    function fileRow(path, line, note, match) {
      var where = path + (line ? ':' + line : '');
      return h('li', null, h('div', { 'class': 'r3-file' },
        h('div', { 'class': 'r3-file-top' }, h('span', { 'class': 'r3-mono', text: where }), copyBtn(where)),
        match ? h('code', { 'class': 'r3-match', text: match }) : null,
        note ? h('span', { 'class': 'r3-note', text: note }) : null));
    }
    function tourCard() {
      var tour = model.tours[st.tour.t], steps = tour.steps, i = st.tour.s, step = steps[i];
      var go = function (k) { return function () { dispatch({ type: 'tour', tour: { t: st.tour.t, s: k } }); }; };
      return h('div', { 'class': 'r3-tour', role: 'region', 'aria-label': 'Guided tour', 'aria-live': 'polite' },
        h('small', { text: tour.title + ' · ' + (i + 1) + ' / ' + steps.length }),
        h('h3', { text: step.title }), h('p', { text: step.body }),
        h('nav', null,
          h('button', { 'class': 'r3-btn', type: 'button', text: 'Back', disabled: i === 0, onclick: go(i - 1) }),
          h('i', { 'class': 'r3-pips' }, steps.map(function (_, k) { return h('button', { type: 'button', 'class': k === i ? 'on' : k < i ? 'done' : '', 'aria-label': 'Step ' + (k + 1), 'aria-current': k === i ? 'step' : null, onclick: go(k) }); })),
          i < steps.length - 1 ? h('button', { 'class': 'r3-btn is-on', type: 'button', text: 'Next', onclick: go(i + 1) })
            : h('button', { 'class': 'r3-btn is-on', type: 'button', text: 'Finish', onclick: function () { dispatch({ type: 'tour', tour: null }); } })),
        h('div', { 'class': 'r3-tour-foot' },
          camera ? h('button', { 'class': 'r3-frame', type: 'button', text: 'Frame this step', onclick: frameFocus }) : null,
          h('button', { 'class': 'r3-frame r3-leave', type: 'button', text: 'Leave tour', onclick: function () { dispatch({ type: 'tour', tour: null }); } })));
    }
    function back() { return h('button', { 'class': 'r3-back', type: 'button', text: '← ' + (str(model.repo.name) || 'Repository') + ' overview', onclick: function () { dispatch({ type: 'select', sel: null }); } }); }
    function renderInspector() {
      var kids = [], repo = model.repo, sel = st.sel;
      if (st.tour) kids.push(tourCard());
      if (sel && sel.type === 'part') kids = kids.concat(partView(model.all[sel.id]));
      else if (sel && sel.type === 'link') kids = kids.concat(linkView(V.byId[sel.id]));
      else if (sel && sel.type === 'bus') kids = kids.concat(busView(plan.busById[sel.id]));
      else {
        var rs = repo.stats, langs = rs ? arr(rs.languages) : [];
        kids.push(section(null, h('div', { 'class': 'r3-eyebrow', text: str(repo.archetype) || 'Repository' }), h('h2', { text: str(repo.tagline) || str(repo.name) }), repo.purpose ? h('p', { text: repo.purpose }) : null));
        var cells = []; if (rs) cells.push([fmt(rs.files), 'files'], [fmt(rs.lines), 'lines']);
        cells.push([String(model.tops.length), 'parts'], [String(model.edges.length), 'links']);
        kids.push(stats(cells));
        if (langs.length) kids.push(h('section', null,
          h('div', { 'class': 'r3-langbar', role: 'img', 'aria-label': 'Languages by share of lines' }, langs.map(function (l) { return h('i', { style: 'flex:' + Math.max(.001, +l.share || 0) }); })),
          h('div', { 'class': 'r3-langs' }, langs.map(function (l) { return h('span', null, h('b', { text: str(l.name) }), ' ' + Math.round((+l.share || 0) * 100) + '%'); }))));
        if (model.tours.length && !st.tour) kids.push(h('div', { 'class': 'r3-tours' }, model.tours.map(function (t, i) {
          return h('button', { 'class': 'r3-cta' + (i ? ' is-minor' : ''), type: 'button', onclick: function () { dispatch({ type: 'tour', tour: { t: i, s: 0 } }); } },
            h('span', { text: (i ? '' : 'Tour: ') + t.title }), h('span', { text: t.steps.length + ' steps' }));
        })));
        kids.push(section('Layers, surface to foundation', h('ul', { 'class': 'r3-list' }, model.layers.map(function (l, i) {
          var n = model.tops.filter(function (q) { return q.layerIndex === i; }).length;
          return h('li', null, h('div', { 'class': 'r3-row' }, h('span', { 'class': 'r3-n', text: String(i + 1).padStart(2, '0') }), h('span', { text: l.label }), h('em', { text: n + (n === 1 ? ' part' : ' parts') })));
        }))));
        var entries = [];
        model.tops.forEach(function (n) { n.entryPoints.forEach(function (p) { entries.push({ n: n, p: p }); }); });
        if (entries.length) kids.push(section('Entry points', h('ul', { 'class': 'r3-list' }, entries.map(function (x) {
          return h('li', null, h('button', { 'class': 'r3-row', type: 'button', onclick: function () { dispatch({ type: 'select', sel: { type: 'part', id: x.n.id } }); } },
            glyph(x.n.role), h('span', { 'class': 'r3-mono', text: str(x.p.path) + (x.p.line ? ':' + x.p.line : '') }), h('em', { text: str(x.p.label) || x.n.label })));
        }))));
        if (V.staticTotal > TUNING.wiring.staticCap) kids.push(section('Imports', h('p', { 'class': 'r3-small', text: 'Showing ' + V.staticShown + ' of ' + V.staticTotal + ' static dependencies, heaviest first.' }),
          h('button', { 'class': 'r3-btn', type: 'button', 'aria-pressed': String(st.allStatic), text: st.allStatic ? 'Show the heaviest only' : 'Show all', onclick: function () { dispatch({ type: 'allStatic' }); } })));
      }
      inspector.replaceChildren.apply(inspector, kids.filter(Boolean));
      inspector.scrollTop = 0;
    }
    function partView(n) {
      var out = [], inc = [], kids = [], layer = model.layers[n.layerIndex];
      plan.links.forEach(function (l) { if (l.from === n.id) out.push(l); else if (l.to === n.id) inc.push(l); });
      kids.push(back(), section(null,
        h('div', { 'class': 'r3-eyebrow' }, h('span', { 'class': 'r3-chip' }, glyph(n.role), ROLE[n.role]), n.isExternal ? 'Outside the repository' : layer.label + ' layer'),
        h('h2', { text: n.label }), n.summary ? h('p', { text: n.summary }) : null,
        n.roleInferred ? h('p', { 'class': 'r3-small', text: 'Role inferred from paths; not yet reviewed.' }) : null,
        n.location ? h('p', { 'class': 'r3-small', text: n.location }) : null));
      var cells = [];
      if (n.stats) cells.push([fmt(n.stats.files), 'files'], [fmt(n.stats.lines), 'lines']);
      cells.push([String(out.length + inc.length), 'links']);
      kids.push(stats(cells));
      if (n.hasEntry) kids.push(h('div', { 'class': 'r3-flag' }, h('i', { 'class': 'r3-entry-dot', 'aria-hidden': 'true' }), 'Entry point: start reading here'));
      if (n.responsibilities.length) kids.push(section('Responsibilities', h('ul', { 'class': 'r3-bullets' }, n.responsibilities.map(function (t) { return h('li', { text: t }); }))));
      if (n.children.length) kids.push(section('Inside (' + n.children.length + ')', h('ul', { 'class': 'r3-list' }, n.children.map(function (id) {
        var c = model.all[id];
        return h('li', null, h('div', { 'class': 'r3-row' }, glyph(c.role), h('span', { text: c.label }), h('em', { text: c.children.length ? c.children.length + ' inside' : ROLE[c.role] })));
      }))));
      if (n.entryPoints.length) kids.push(section('Entry points', h('ul', { 'class': 'r3-files' }, n.entryPoints.map(function (p) { return fileRow(str(p.path), p.line, str(p.label), str(p.match)); }))));
      if (n.keyFiles.length) kids.push(section('Key files', h('ul', { 'class': 'r3-files' }, n.keyFiles.map(function (p) { return typeof p === 'string' ? fileRow(p) : fileRow(str(p.path), p.line, str(p.why)); }))));
      if (n.paths.length) kids.push(section('Paths', h('div', { 'class': 'r3-chips' }, n.paths.map(function (p) { return h('span', { 'class': 'r3-mono', text: p }); }))));
      if (out.length) kids.push(section('Reaches', h('ul', { 'class': 'r3-list' }, out.map(function (l) { return linkRow(l, '→', l.to); }))));
      if (inc.length) kids.push(section('Reached by', h('ul', { 'class': 'r3-list' }, inc.map(function (l) { return linkRow(l, '←', l.from); }))));
      return kids;
    }
    function linkView(l) {
      var es = l.members.map(function (i) { return model.edges[i]; }), pl = plan.linkById[l.id], bus = pl && pl.bus ? plan.busById[pl.bus] : null;
      var kids = [back(), section(null,
        h('div', { 'class': 'r3-eyebrow' }, h('span', { 'class': 'r3-chip' }, kindMark(l.kind, 18), KIND[l.kind]), es.length > 1 ? es.length + ' links merged' : 'Link'),
        h('h2', { text: linkName(l) }), h('p', { text: linkTitle(l) }))];
      var ends = h('div', { 'class': 'r3-ends' },
        [l.from, l.to].map(function (id, i) { return h('button', { 'class': 'r3-btn', type: 'button', onclick: function () { dispatch({ type: 'select', sel: { type: 'part', id: id } }); } }, (i ? 'To ' : 'From ') + model.all[id].label); }));
      kids.push(ends);
      kids.push(section(es.length > 1 ? 'Links behind this one' : 'Evidence', h('ul', { 'class': 'r3-files' }, es.map(function (e) {
        var ev = e.evidence;
        var head = es.length > 1 ? h('span', { 'class': 'r3-small', text: model.all[e.from].label + ' → ' + model.all[e.to].label + (e.label ? ': ' + e.label : '') }) : null;
        if (!ev) return h('li', null, head, h('span', { 'class': 'r3-note', text: e.kind === 'static' ? (e.weight || 0) + ' file-to-file references found by the scanner' : 'No evidence recorded' }));
        var row = fileRow(str(ev.path), ev.line, str(ev.note), str(ev.match)); if (head) row.prepend(head); return row;
      }))));
      if (bus) kids.push(h('button', { 'class': 'r3-btn', type: 'button', text: 'Show its bus', onclick: function () { dispatch({ type: 'select', sel: { type: 'bus', id: bus.id } }); } }));
      return kids;
    }
    function busView(b) {
      var up = model.layers[b.upperIndex].label, lo = model.layers[b.lowerIndex].label, same = b.upperIndex === b.lowerIndex;
      return [back(), section(null,
        h('div', { 'class': 'r3-eyebrow' }, h('span', { 'class': 'r3-chip' }, kindMark(b.kind, 18), KIND[b.kind]), 'Bus'),
        h('h2', { text: same ? 'Along ' + up : up + ' ↔ ' + lo }),
        h('p', { text: b.links.length + ' ' + KINDS[b.kind].toLowerCase() + (b.links.length === 1 ? ' link' : ' links') + (same ? ' along this layer' : ' between these two layers') + ', sharing one rail' + (same ? '' : ' under each and one riser') + '.' })),
        section('Links on this bus', h('ul', { 'class': 'r3-list' }, b.links.map(function (id) {
          var l = V.byId[id];
          return h('li', null, h('button', { 'class': 'r3-row', type: 'button', onclick: function () { dispatch({ type: 'select', sel: { type: 'link', id: id } }); } },
            kindMark(l.kind, 20), h('span', { text: linkName(l) }), h('em', { text: linkTitle(l) })));
        })))];
    }

    /* ================================================================ the loop: frames only while something moves */
    var raf = 0, last = 0, needsRender = true;
    function wake() { if (!raf) raf = requestAnimationFrame(frame); }
    function frame(now) {
      raf = 0; counters.frames++;
      var dt = last ? clamp((now - last) / 1000, 0, .05) : 0; last = now;
      var busy = false, moved = false;
      if (camera) {
        if (glide) { stepGlide(now); moved = true; }
        if (controls.update()) moved = true;
        if (moved) { markMoved(); LM.moveFrames++; } else if (moving && now - lastMove > 0) moving = false;
        busy = handle.tick(dt, { flow: flowOn(), instant: !motionOn() }) || busy;
        if (busy || moved || needsRender) {
          needsRender = false; renderer.render(scene, camera); counters.renders++; counters.drawCalls = renderer.info.render.calls;
          placeLabels(moved);
        } else counters.framesWhileIdle++;
      }
      if (settlePending) {
        var wait = (camera ? lastMove + LB.settle - now : 0);
        if (glide || moved) { /* wait for rest */ } else if (wait <= 0) { settle(); if (camera) { renderer.render(scene, camera); counters.drawCalls = renderer.info.render.calls; } if (userMoved && camera) rememberView(); }
        else if (!settleTimer) settleTimer = setTimeout(function () { settleTimer = 0; wake(); }, wait + 1);
      }
      if (busy || moved || glide) wake(); else last = 0;
    }
    function rememberView() {
      var cv = currentView(), az = String(Math.round(cv.az)), el = String(Math.round(cv.el));
      if (urlView.az !== az || urlView.el !== el) { urlView = { az: az, el: el }; writeURL(); }
    }

    /* ================================================================ size */
    function sizeRenderer() {
      if (!camera) return;
      var W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return;
      renderer.setSize(W, H, false);
      var aspect = W / H; camera.left = -aspect; camera.right = aspect; camera.top = 1; camera.bottom = -1; camera.updateProjectionMatrix();
      handle.resize(W, H);
    }
    var sized = false;
    new ResizeObserver(function () {
      if (!camera) return;
      sizeRenderer();
      if (!sized) return;
      if (!userMoved) setCamera(fitView(viewAngles()), false); else { needsRender = true; settlePending = true; wake(); }
    }).observe(stage);

    /* ================================================================ start */
    app.classList.toggle('is-panel-hidden', !st.panel);
    makeLabels(); renderChrome(); renderInspector();
    if (camera) { sizeRenderer(); sized = true; handle.setFocus(null, true); setCamera(fitView(viewAngles()), false); }
    applyParams(P, true);
    st.ready = true; wake();

    /* ================================================================ QA hooks: read-only, and reading never changes state */
    var r4 = function (x) { return Math.round(x * 1e4) / 1e4; };
    var round = function (p) { return p.map(r4); };
    function seating() {
      return Object.keys(plan.parts).map(function (id) {
        var q = plan.parts[id], tr = plan.trays[q.tray], above = q.tray > 0 ? plan.trays[q.tray - 1] : null;
        var hang = above ? lowestUnder(above) : null, ceilingY = above ? hang : null;
        var b = q.base, w = tr.well, e = tr.extent;
        var enclosed = !q.isExternal && b.x0 >= w.x0 - 1e-6 && b.x1 <= w.x1 + 1e-6 && b.z0 >= w.z0 - 1e-6 && b.z1 <= w.z1 + 1e-6;
        var outside = q.isExternal && b.x0 > e.x1;
        var headroom = ceilingY == null ? null : ceilingY - q.top;
        return { id: id, layer: q.trayId, surfaceY: r4(q.floor), footY: r4(q.isExternal ? q.floor : b.y0), topY: r4(q.top), ceilingY: ceilingY == null ? null : r4(ceilingY),
          gap: r4(tr.gap), headroom: headroom == null ? null : r4(headroom), enclosed: enclosed, outside: outside, isExternal: q.isExternal,
          box: { x0: r4(b.x0), x1: r4(b.x1), y0: r4(b.y0), y1: r4(q.top), z0: r4(b.z0), z1: r4(b.z1) },
          ok: Math.abs(q.floor - (q.isExternal ? q.floor : b.y0)) < 1e-6 && (headroom == null || headroom > 0) && (q.isExternal ? outside : enclosed) };
      });
    }
    function lowestUnder(tr) { /* the underside of a tray and the wiring that hangs under it */
      var y = tr.extent.y0;
      plan.runs.forEach(function (r) { if (r.type === 'rail' && r.tray === tr.index) y = Math.min(y, r.pts[0][1] - r.radius); });
      plan.joints.forEach(function (j) { if (j.where !== 'leave' && Math.abs(j.at[1] - y) < 1 && j.at[1] < tr.extent.y0) y = Math.min(y, j.at[1] - j.radius); });
      return y;
    }
    function links() {
      var boxes = Object.keys(plan.parts).map(function (id) { var q = plan.parts[id]; return { id: id, b: [q.base.x0, q.base.y0, q.base.z0, q.base.x1, q.top, q.base.z1] }; });
      return plan.links.map(function (l) {
        var route = l.route || [], clears = true, axis = true;
        for (var i = 1; i < route.length; i++) {
          var a = route[i - 1], c = route[i], diff = [0, 1, 2].filter(function (k) { return Math.abs(a[k] - c[k]) > 1e-6; }).length;
          if (diff > 1 && !(Math.abs(a[0] - c[0]) < 1e-6)) axis = false;
          boxes.forEach(function (bx) { if (segHitsBox(a, c, bx.b)) clears = false; });
        }
        return { id: l.id, kind: l.kind, from: l.from, to: l.to, members: V.byId[l.id].members.map(function (k) { return model.edges[k].id; }),
          direct: l.direct, bus: l.bus, lane: l.lane, route: route.map(round), clearsParts: clears, onAxis: axis };
      });
    }
    function segHitsBox(a, b, bx) { /* does the open segment pass through the inside of the box (shrunk a hair)? */
      var t0 = 0, t1 = 1, e = 1e-4;
      for (var k = 0; k < 3; k++) {
        var lo = bx[k] + e, hi = bx[k + 3] - e, d = b[k] - a[k];
        if (Math.abs(d) < 1e-12) { if (a[k] <= lo || a[k] >= hi) return false; continue; }
        var ta = (lo - a[k]) / d, tb = (hi - a[k]) / d; if (ta > tb) { var tt = ta; ta = tb; tb = tt; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 >= t1) return false;
      }
      return t1 - t0 > 1e-6;
    }
    function wiring() {
      return {
        buses: plan.buses.map(function (b) { return { id: b.id, upper: b.upper, lower: b.lower, kind: b.kind, slot: b.slot, z: r4(b.z), links: b.links.slice(), taps: b.taps.map(function (t) { return { part: t.part, x: r4(t.x), links: t.links.slice(), into: t.into.slice() }; }), riser: b.riser ? { x: r4(b.riser.x), y0: r4(b.riser.y0), y1: r4(b.riser.y1) } : null }; }),
        lengths: plan.runs.length, direct: plan.links.filter(function (l) { return l.direct; }).length,
        lit: handle ? handle.lit() : [],
        runs: plan.runs.map(function (r) { return { id: r.id, type: r.type, kind: r.kind, bus: r.bus, part: r.part, members: r.members.slice(), radius: r4(r.radius), pts: r.pts.map(round) }; }),
        staticShown: V.staticShown, staticTotal: V.staticTotal
      };
    }
    function labelMetrics() {
      var items = Object.keys(labels).map(function (id) {
        var r = labels[id];
        return { id: id, visible: !r.hidden, dim: r.el.classList.contains('is-dim'), slot: r.slot, leader: !r.hidden && r.slot !== 0, scale: labelQ,
          fontPx: r4(parseFloat(getComputedStyle(r.el).fontSize)), box: r.box ? r.box.map(r4) : null, anchor: [r4(r.sx), r4(r.sy)], centre: [r4(r.cx), r4(r.cy)] };
      });
      return { zoomRatio: r4(viewScale), scale: labelQ, visible: items.filter(function (i) { return i.visible; }).length, faded: items.filter(function (i) { return i.visible && i.dim; }).length,
        collapsed: items.filter(function (i) { return !i.visible; }).length, captionsVisible: captions.filter(function (c) { return c.el.offsetWidth > 0; }).length, captions: captions.length,
        moveFrames: LM.moveFrames, slotChangesDuringMove: LM.slotChangesDuringMove, shapeChangesDuringMove: LM.shapeChangesDuringMove, collapsesDuringMove: LM.collapsesDuringMove,
        settlePending: settlePending, reveal: reveal.hidden ? null : { id: reveal.dataset.id, fontPx: r4(parseFloat(getComputedStyle(reveal).fontSize)), box: boxOf(reveal) }, items: items };
    }
    function boxOf(el) { var a = el.getBoundingClientRect(), b = stage.getBoundingClientRect(); return [r4(a.left - b.left), r4(a.top - b.top), r4(a.right - b.left), r4(a.bottom - b.top)]; }
    function trays() {
      var a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
      return plan.trays.map(function (tr) {
        var probe = null;
        if (camera) tr.probes.some(function (p) {
          project(p, c);
          var clear = plan.runs.every(function (r) {
            for (var i = 1; i < r.pts.length; i++) { project(r.pts[i - 1], a); project(r.pts[i], b); if (segDist(c[0], c[1], a[0], a[1], b[0], b[1]) < 8) return false; }
            return true;
          }) && Object.keys(plan.parts).every(function (id) { var q = plan.parts[id]; project(q.centre, a); return Math.hypot(a[0] - c[0], a[1] - c[1]) > 40; });
          if (clear) probe = [r4(c[0]), r4(c[1])];
          return clear;
        });
        return { id: tr.id, index: tr.index, floor: r4(tr.floor), gap: r4(tr.gap), extent: tr.extent, well: tr.well, rails: tr.rails.slice(), parts: tr.parts.slice(), externals: tr.externals.slice(), probe: probe };
      });
    }
    function state() {
      var step = st.tour ? stepOf(st.tour) : null;
      return { ready: st.ready, theme: st.theme, motion: motionOn(), flow: flowOn(), flowPaused: st.flowPaused, webgl: st.webgl, renderer: camera ? 'webgl' : 'none',
        selection: st.sel ? { type: st.sel.type, id: st.sel.id } : null, hover: st.hover ? { type: st.hover.type, id: st.hover.id } : null,
        tour: st.tour ? { index: st.tour.t, step: st.tour.s, title: model.tours[st.tour.t].title, focus: step.focus.slice() } : null,
        focus: (function () { var f = focusOf(); return f ? { parts: Array.from(f.parts).sort(), links: Array.from(f.links).sort() } : null; })(),
        open: st.open.slice(), panel: st.panel, allStatic: st.allStatic, view: st.view, hash: location.hash, parts: Object.keys(plan.parts).length, links: plan.links.length };
    }
    function cameraState() {
      if (!camera) return { projection: style.camera.projection, available: false };
      var v = currentView();
      return { projection: style.camera.projection, available: true, az: r4(v.az), el: r4(v.el), zoom: r4(v.zoom), target: round(v.target), view: st.view, gliding: !!glide, userMoved: userMoved,
        fitZoom: r4(fitView(viewAngles()).zoom), labelScale: labelQ };
    }
    function outline() {
      return model.layers.map(function (l) {
        return { id: l.id, label: l.label, parts: plan.trays[l.index].parts.map(function tree(id) { var n = model.all[id]; return { id: id, label: n.label, role: n.role, children: n.children.map(tree) }; }),
          externals: plan.trays[l.index].externals.slice() };
      });
    }
    var hooks = {
      seating: seating, links: links, wiring: wiring, labelMetrics: labelMetrics, trays: trays, outline: outline, state: state, cameraState: cameraState,
      cameraWrites: function () { return cameraWrites; },
      project: function (p) { if (!camera) return null; var o = project(p, [0, 0, 0]); return [r4(o[0]), r4(o[1])]; },
      counters: function () { return { sceneBuilds: counters.sceneBuilds, framesWhileIdle: counters.framesWhileIdle, drawCalls: counters.drawCalls, frames: counters.frames, renders: counters.renders }; },
      tuning: function () { return JSON.parse(JSON.stringify(TUNING)); },
      tokens: function () { return JSON.parse(JSON.stringify(style.tokens)); },
      footprints: function () {
        var o = {}; style.roles.forEach(function (r) { o[r] = { measured: THREE ? style.measure(r) : null, table: style.measureFallback(r) }; }); return o;
      }
    };
    Object.defineProperty(window, '__r3d', { value: Object.freeze(hooks), writable: false, configurable: false, enumerable: false });
  }
})();
