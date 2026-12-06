/* repo3d studio engine (PROMPT.md section 7). It reads the one embedded map, keeps the state, owns the
   camera, the labels, the inspector, the URL and the QA hooks, and asks the style for everything that has a
   look: the plan (where things stand and where wiring runs) and the drawing of that plan, in 3D or flat. This
   file holds no colours, no shapes and no layout numbers; every constant it uses comes from the style's TUNING
   table.

   Flow of data, one way:  map -> model -> view(scope) -> plan (style, plain data) -> drawing (style, 3D or SVG)
   and, beside it:         state -> focus -> drawing, labels, inspector, outline, URL. */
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

  /* ================================================================ shapes on the ground, for the QA hooks
     A style says what stands where. A footprint is a box {x0, x1, z0, z1}, a disc {x, z, r} or a ring sector
     {x, z, r0, r1, a0, a1} (angles in radians from +x toward +z, a0 < a1); a solid is a footprint with a height
     (y0, y1), 'cyl' being a disc with a height. A style that gives none is read as boxes, from the plan's base,
     well and extent boxes. */
  var TAU = Math.PI * 2;
  var boxShape = function (b) { return { kind: 'box', x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 }; };
  var turnFrom = function (a, a0) { return ((a - a0) % TAU + TAU) % TAU; };
  /* is the footprint `i` inside the footprint `o`, to within e? */
  function within(o, i, e) {
    e = e == null ? 1e-6 : e;
    var ik = i.kind === 'cyl' ? 'disc' : i.kind, ok = o.kind === 'cyl' ? 'disc' : o.kind;
    if (ok === 'box' && ik === 'box') return i.x0 >= o.x0 - e && i.x1 <= o.x1 + e && i.z0 >= o.z0 - e && i.z1 <= o.z1 + e;
    if (ok === 'box' && ik === 'disc') return i.x - i.r >= o.x0 - e && i.x + i.r <= o.x1 + e && i.z - i.r >= o.z0 - e && i.z + i.r <= o.z1 + e;
    if (ok === 'disc' && ik === 'disc') return Math.hypot(i.x - o.x, i.z - o.z) + i.r <= o.r + e;
    if (ok === 'disc' && ik === 'sector') return Math.hypot(i.x - o.x, i.z - o.z) + i.r1 <= o.r + e;
    if (ok === 'sector' && ik === 'disc') {
      var d = Math.hypot(i.x - o.x, i.z - o.z), a = Math.atan2(i.z - o.z, i.x - o.x), half = d > i.r ? Math.asin(i.r / d) : Math.PI;
      return d - i.r >= o.r0 - e && d + i.r <= o.r1 + e && turnFrom(a - half, o.a0) <= o.a1 - o.a0 + e && turnFrom(a + half, o.a0) <= o.a1 - o.a0 + e &&
        turnFrom(a, o.a0) <= o.a1 - o.a0 + e;
    }
    if (ok === 'sector' && ik === 'sector') {
      return Math.hypot(i.x - o.x, i.z - o.z) < e && i.r0 >= o.r0 - e && i.r1 <= o.r1 + e && turnFrom(i.a0, o.a0) + (i.a1 - i.a0) <= o.a1 - o.a0 + e;
    }
    return false;
  }
  /* do two footprints stand apart? */
  function apart(a, b) {
    var ak = a.kind === 'cyl' ? 'disc' : a.kind, bk = b.kind === 'cyl' ? 'disc' : b.kind;
    if (ak === 'disc' && bk === 'disc') return Math.hypot(a.x - b.x, a.z - b.z) >= a.r + b.r - 1e-6;
    if (ak === 'box' && bk === 'box') return a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0;
    if (ak === 'disc' && bk === 'box') return apart(b, a);
    if (ak === 'box' && bk === 'disc') return Math.hypot(b.x - clamp(b.x, a.x0, a.x1), b.z - clamp(b.z, a.z0, a.z1)) >= b.r - 1e-6;
    return false;
  }
  /* does the open segment a-c pass through the inside of a solid (shrunk a hair)? */
  function segHitsBox(a, b, bx) {
    var t0 = 0, t1 = 1, e = 1e-4;
    for (var k = 0; k < 3; k++) {
      var lo = bx[k] + e, hi = bx[k + 3] - e, d = b[k] - a[k];
      if (Math.abs(d) < 1e-12) { if (a[k] <= lo || a[k] >= hi) return false; continue; }
      var ta = (lo - a[k]) / d, tb = (hi - a[k]) / d; if (ta > tb) { var tt = ta; ta = tb; tb = tt; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 >= t1) return false;
    }
    return t1 - t0 > 1e-6;
  }
  function segHitsSolid(a, c, sol) {
    if (sol.kind === 'box') return segHitsBox(a, c, [sol.x0, sol.y0, sol.z0, sol.x1, sol.y1, sol.z1]);
    var e = 1e-4, t0 = 0, t1 = 1, dy = c[1] - a[1];
    /* the part of the segment within the solid's height */
    if (Math.abs(dy) < 1e-12) { if (a[1] <= sol.y0 + e || a[1] >= sol.y1 - e) return false; }
    else {
      var ya = (sol.y0 + e - a[1]) / dy, yb = (sol.y1 - e - a[1]) / dy;
      t0 = Math.max(t0, Math.min(ya, yb)); t1 = Math.min(t1, Math.max(ya, yb)); if (t1 - t0 <= 1e-6) return false;
    }
    var px = function (t) { return a[0] + (c[0] - a[0]) * t; }, pz = function (t) { return a[2] + (c[2] - a[2]) * t; };
    if (sol.kind === 'cyl') {
      var dx = c[0] - a[0], dz = c[2] - a[2], fx = a[0] - sol.x, fz = a[2] - sol.z, r = sol.r - e;
      var A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), Cc = fx * fx + fz * fz - r * r;
      if (A < 1e-18) return Cc < 0;
      var disc = B * B - 4 * A * Cc; if (disc <= 0) return false;
      var s = Math.sqrt(disc), u0 = (-B - s) / (2 * A), u1 = (-B + s) / (2 * A);
      return Math.min(t1, u1) - Math.max(t0, u0) > 1e-6;
    }
    if (sol.kind === 'sector') { /* sampled: a sector is drawn low, so only a few segments ever reach its height */
      for (var i = 0; i <= 64; i++) {
        var t = t0 + (t1 - t0) * i / 64, x = px(t) - sol.x, z = pz(t) - sol.z, d = Math.hypot(x, z), m = e / Math.max(d, e);
        if (d > sol.r0 + e && d < sol.r1 - e && turnFrom(Math.atan2(z, x), sol.a0 + m) < sol.a1 - sol.a0 - 2 * m) return true;
      }
      return false;
    }
    return false;
  }
  /* how a step from a to c moves along the scene's three axes: x, y and z, or for a style built around a
     vertical axis, the turn around it, the height and the distance out from it. Returns which of them change. */
  function axesMoved(frame, a, c, tol) {
    if (!frame || frame.kind !== 'cylindrical') return [0, 1, 2].filter(function (k) { return Math.abs(a[k] - c[k]) > tol; });
    var ra = Math.hypot(a[0] - frame.x, a[2] - frame.z), rc = Math.hypot(c[0] - frame.x, c[2] - frame.z);
    var turn = Math.abs(((Math.atan2(c[2] - frame.z, c[0] - frame.x) - Math.atan2(a[2] - frame.z, a[0] - frame.x)) % TAU + TAU + Math.PI) % TAU - Math.PI);
    var out = [];
    if (turn * Math.max(ra, rc) > tol && Math.min(ra, rc) > tol) out.push(0);
    if (Math.abs(a[1] - c[1]) > tol) out.push(1);
    if (Math.abs(ra - rc) > tol) out.push(2);
    return out;
  }
  function s(tag, attrs) { return fill(document.createElementNS(SVGNS, tag), attrs, [].slice.call(arguments, 2)); }
  var fmt = function (n) { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); };
  var ROLE = { 'interface': 'Interface', service: 'Service', library: 'Library', contract: 'Contract', pipeline: 'Pipeline', storage: 'Storage', tooling: 'Tooling', platform: 'Platform' };
  var KIND = { call: 'Call', data: 'Data flow', 'static': 'Import' };
  var KINDS = { call: 'Calls', data: 'Data flow', 'static': 'Imports' };
  var KIND_IDS = ['call', 'data', 'static'];

  /* ================================================================ the map, read once */
  function readMap() {
    var el = document.getElementById('repo-map');
    try { return JSON.parse(el ? el.textContent : 'null') || {}; } catch (err) { return { _error: String(err && err.message || err) }; }
  }

  /* map -> model: structure only, no positions, colours or sizes. Every derived field may be missing. */
  function normalize(map, roles, unknownWeight) {
    var repo = Object.assign({}, map.repo || {});
    var own = function (list) { return arr(list).map(function (x) { return x && typeof x === 'object' ? Object.assign({}, x) : x; }); };
    var layers = arr(map.layers).map(function (l, i) { return { id: str(l.id), label: str(l.label || l.id), hint: str(l.hint), index: i }; });
    if (!layers.length) layers.push({ id: 'all', label: 'Repository', hint: '', index: 0 });
    var li = {}; layers.forEach(function (l) { li[l.id] = l.index; });
    var all = {}, tops = [];
    function node(n, parent, depth) {
      var o = {
        id: str(n.id), label: str(n.label || n.id), role: roles.indexOf(n.role) >= 0 ? n.role : 'library', roleInferred: !!n.role_inferred,
        summary: str(n.summary), responsibilities: arr(n.responsibilities).map(str), paths: arr(n.paths).map(str),
        entryPoints: own(n.entry_points), keyFiles: own(n.key_files), stats: n.stats || null,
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
    /* size encodes one thing: sqrt(files / largest sibling) */
    var weigh = function (list) {
      var max = 0;
      list.forEach(function (n) { if (n.stats && n.stats.files > max) max = n.stats.files; });
      list.forEach(function (n) { n.weight = max > 0 ? Math.sqrt(((n.stats && n.stats.files) || 0) / max) : unknownWeight; });
    };
    weigh(tops);
    Object.keys(all).forEach(function (id) { if (all[id].children.length) weigh(all[id].children.map(function (c) { return all[c]; })); });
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
      edges.push({ index: edges.length, id: id, from: f, to: t, kind: kind, label: str(e.label), weight: +e.weight || 0, evidence: e.evidence ? Object.assign({}, e.evidence) : null, src: e });
    });
    var topOf = function (id) { var n = all[id]; while (n && n.parent) n = all[n.parent]; return n; };
    externals.forEach(function (x) { /* an outside system stands by the layer of the first part it is linked to */
      var e = edges.filter(function (q) { return q.from === x.id || q.to === x.id; }).map(function (q) { return topOf(q.from === x.id ? q.to : q.from); }).filter(function (o) { return o && !o.isExternal; })[0];
      x.layerIndex = e ? e.layerIndex : 0;
    });
    var tours = arr(map.tours).map(function (t, i) {
      return { src: i, title: str(t.title), steps: arr(t.steps).map(function (q) { return { title: str(q.title), body: str(q.body), focus: arr(q.focus).map(str).filter(function (id) { return all[id]; }) }; }) };
    }).filter(function (t) { return t.steps.length; });
    /* the languages the map's text can be read in: its own first, then each translation it carries */
    var primary = LANG_RX.test(str(repo.lang)) ? str(repo.lang) : 'en', langs = [primary];
    Object.keys(map.translations && typeof map.translations === 'object' ? map.translations : {}).forEach(function (l) {
      if (LANG_RX.test(l) && map.translations[l] && typeof map.translations[l] === 'object' && langs.every(function (o) { return o.toLowerCase() !== l.toLowerCase(); })) langs.push(l);
    });
    return { repo: repo, layers: layers, tops: tops, externals: externals, all: all, edges: edges, tours: tours, topOf: topOf, primary: primary, langs: langs };
  }
  var LANG_RX = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/;
  /* put the map's text in one of its languages into the model: a translation over the map's own text, which
     stays wherever the translation is silent. Only text changes; ids, structure and evidence never do. */
  function localize(model, map, lang) {
    var T = lang !== model.primary && map.translations && map.translations[lang] || {};
    var text = function (v) { return typeof v === 'string' && v.trim() ? v : null; };
    var pick = function (t, key, base) { return (t && text(t[key])) || base; };
    var item = function (t, key, i, base) { var a = t && Array.isArray(t[key]) ? t[key] : null; return (a && text(a[i])) || base; };
    var group = function (key) { var g = T[key]; return g && typeof g === 'object' ? g : {}; };
    var R = map.repo || {}, tr = group('repo');
    ['name', 'tagline', 'purpose'].forEach(function (k) { model.repo[k] = pick(tr, k, R[k]); });
    var TL = group('layers');
    arr(map.layers).forEach(function (l, i) {
      var L = model.layers[i]; if (!L || L.id !== str(l.id)) return;
      L.label = pick(TL[L.id], 'label', str(l.label || l.id)); L.hint = pick(TL[L.id], 'hint', str(l.hint));
    });
    var TN = group('nodes');
    var walk = function (list) {
      arr(list).forEach(function (n) {
        var o = model.all[str(n.id)]; if (!o || o.isExternal) return;
        var t = TN[o.id];
        o.label = pick(t, 'label', str(n.label || n.id)); o.summary = pick(t, 'summary', str(n.summary));
        o.responsibilities = arr(n.responsibilities).map(function (x, i) { return item(t, 'responsibilities', i, str(x)); });
        arr(n.entry_points).forEach(function (e, i) { var c = o.entryPoints[i]; if (c && typeof c === 'object') c.label = item(t, 'entry_points', i, e && e.label); });
        arr(n.key_files).forEach(function (e, i) { var c = o.keyFiles[i]; if (c && typeof c === 'object') c.why = item(t, 'key_files', i, e && e.why); });
        walk(n.children);
      });
    };
    walk(map.nodes);
    arr(map.externals).forEach(function (x) {
      var o = model.all[str(x.id)]; if (!o || !o.isExternal) return;
      var t = TN[o.id];
      o.label = pick(t, 'label', str(x.label || x.id)); o.summary = pick(t, 'summary', str(x.summary)); o.location = pick(t, 'location', str(x.location));
    });
    var TE = group('edges');
    model.edges.forEach(function (e) {
      var t = TE[e.id];
      e.label = pick(t, 'label', str(e.src.label));
      if (e.evidence) e.evidence.note = pick(t, 'note', e.src.evidence && e.src.evidence.note);
    });
    var TT = Array.isArray(T.tours) ? T.tours : [];
    model.tours.forEach(function (tour) {
      var t = TT[tour.src], src = arr(map.tours)[tour.src] || {};
      tour.title = pick(t, 'title', str(src.title));
      var ts = t && Array.isArray(t.steps) ? t.steps : [];
      tour.steps.forEach(function (q, j) { var o = arr(src.steps)[j] || {}; q.title = pick(ts[j], 'title', str(o.title)); q.body = pick(ts[j], 'body', str(o.body)); });
    });
  }
  /* the ids around a node, outermost first */
  function chainOf(model, id) { var out = []; for (var n = model.all[id] && model.all[model.all[id].parent]; n; n = model.all[n.parent]) out.unshift(n.id); return out; }
  function isUnder(model, id, anc) { for (var n = model.all[id] && model.all[model.all[id].parent]; n; n = model.all[n.parent]) if (n.id === anc) return true; return false; }

  /* model + scope -> what is shown: parts, and links merged onto what is visible. While a part is closed, links
     to anything inside it are drawn to the part itself, merged per (from, to, kind). An open part shows its
     children; a child that is open shows its own. */
  function viewOf(model, scope, cap) {
    var shown = {}, parentOf = {}, order = [];
    model.tops.forEach(function (n) { shown[n.id] = true; order.push(n.id); });
    var openSet = {}; scope.open.forEach(function (id) { openSet[id] = true; });
    (function walk(ids) {
      ids.forEach(function (id) {
        var n = model.all[id];
        if (openSet[id] && shown[id]) n.children.forEach(function (c) { shown[c] = true; parentOf[c] = id; order.push(c); walk([c]); });
      });
    })(model.tops.map(function (n) { return n.id; }));
    model.externals.forEach(function (n) { shown[n.id] = true; order.push(n.id); });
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
    return { parts: order, parentOf: parentOf, links: out, byId: index(out), staticTotal: stat.length, staticShown: stat.filter(function (l) { return keep[l.id]; }).length, vis: vis,
      edgeLink: function (e) { var f = vis(e.from), t = vis(e.to); return f && t && f !== t ? f + '>' + t + ':' + e.kind : null; } };
  }
  function index(list) { var o = {}; list.forEach(function (x) { o[x.id] = x; }); return o; }

  /* ================================================================ URL state: read the query and the hash, write the hash */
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
    var style = R3.def, TUNING = style.TUNING, LB = TUNING.labels, CAM = TUNING.camera, FLAT = TUNING.flat;
    var THREE = window.THREE;
    var map = readMap(), model = normalize(map, style.roles, TUNING.parts.unknownWeight), P = readParams();
    /* the language the text is read in: the one the URL names, else the reader's own when the map offers it
       (exactly, or by its first part: zh-CN reads zh), else the map's own */
    var langOf = function (tag) { tag = str(tag).toLowerCase(); return model.langs.filter(function (l) { return l.toLowerCase() === tag; })[0] || null; };
    var readerLang = function () {
      var want = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]).map(function (l) { return str(l).toLowerCase(); });
      for (var i = 0; i < want.length; i++) {
        var hit = langOf(want[i]) || model.langs.filter(function (l) { return l.toLowerCase().split('-')[0] === want[i].split('-')[0]; })[0];
        if (hit) return hit;
      }
      return model.primary;
    };
    var baseNames = {}; Object.keys(model.all).forEach(function (id) { baseNames[id] = model.all[id].label; });
    var counters = { sceneBuilds: 0, framesWhileIdle: 0, drawCalls: 0, frames: 0, renders: 0, morphs: 0 };
    var mqDark = window.matchMedia('(prefers-color-scheme: dark)'), mqCalm = window.matchMedia('(prefers-reduced-motion: reduce)');

    var st = {
      theme: P.theme === 'dark' || P.theme === 'light' ? P.theme : (mqDark.matches ? 'dark' : 'light'),
      themeExplicit: P.theme === 'dark' || P.theme === 'light',
      motionParam: P.motion === '0' ? false : P.motion === '1' ? true : null,
      flowPaused: false, webgl: P.webgl !== '0', panel: P.panel !== '0',
      sel: null, hover: null, tour: null, open: [], allStatic: false, trace: null,
      /* paused: the tour step to go back to after the user stepped aside to look at something; tourFrom: the
         scope and view from before the tour, given back when it ends; arrive: the parts the current step adds
         to the one shown before it, which is where the story has just gone */
      paused: null, tourFrom: null, arrive: [],
      kinds: { call: true, data: true, 'static': true }, help: false,
      view: 'default', ready: false,
      lang: langOf(P.lang) || readerLang(), langExplicit: !!langOf(P.lang)
    };
    localize(model, map, st.lang); document.documentElement.lang = st.lang;
    var motionOn = function () { return st.motionParam != null ? st.motionParam : !mqCalm.matches; };
    var flowOn = function () { return motionOn() && !st.flowPaused; };

    document.documentElement.dataset.theme = st.theme;
    document.head.append(h('style', { text: style.cssText() }));

    /* ---------- the plan: a pure function of the map and the scope */
    var V, plan;
    var trayOfRoot = function (id) { return plan && plan.parts[id] ? plan.parts[id].tray : model.all[id].layerIndex; };
    /* the open list, made consistent: ancestors before descendants, one open part per tray and one per well. A
       later entry wins over an earlier one it conflicts with, so opening a part closes its rival. */
    function normOpen(list) {
      var out = [];
      list.forEach(function (id) {
        var n = model.all[id]; if (!n || n.isExternal || !n.children.length) return;
        chainOf(model, id).concat([id]).forEach(function (cid) {
          if (out.indexOf(cid) >= 0) return;
          var cn = model.all[cid];
          out = out.filter(function (o) { var on = model.all[o]; return cn.parent ? on.parent !== cn.parent : !!on.parent || trayOfRoot(o) !== trayOfRoot(cid); });
          out = out.filter(function (o, i) { var p = model.all[o].parent; return !p || out.slice(0, i).indexOf(p) >= 0; });
          out.push(cid);
        });
      });
      return out;
    }
    function replan() {
      for (var pass = 0; pass < 2; pass++) {
        V = viewOf(model, { open: st.open, allStatic: st.allStatic }, TUNING.wiring.staticCap);
        var parts = V.parts.map(function (id) {
          var n = model.all[id];
          return { id: id, tray: n.layerIndex, role: n.role, weight: n.weight, hasEntry: n.hasEntry, isExternal: n.isExternal, children: n.children.length,
            parent: V.parentOf[id] || null, open: st.open.indexOf(id) >= 0 };
        });
        plan = style.plan({ layers: model.layers, parts: parts, links: V.links.map(function (l) { return { id: l.id, from: l.from, to: l.to, kind: l.kind }; }), measure: THREE ? style.measure : style.measureFallback });
        var kept = st.open.filter(function (id) { return plan.open.indexOf(id) >= 0; });
        if (kept.length === st.open.length) break;
        st.open = kept;
      }
      plan.linkById = index(plan.links); plan.busById = index(plan.buses); plan.runById = index(plan.runs);
    }
    replan();
    st.open = normOpen(P.open ? P.open.split(',').filter(Boolean) : []);
    if (st.open.length) replan();

    /* ---------- chrome */
    var glyph = function (role) { return s('svg', { viewBox: '0 0 16 16', 'class': 'r3-glyph', 'aria-hidden': 'true' }, s('path', { d: style.glyphs[role] || style.glyphs.library })); };
    var kindMark = function (kind, w) {
      var k = style.kindMarks[kind];
      return s('svg', { viewBox: '0 0 ' + (w || 24) + ' 8', 'class': 'r3-kind r3-kind--' + kind, 'aria-hidden': 'true' },
        s('line', { x1: 1, y1: 4, x2: (w || 24) - 1, y2: 4, 'stroke-width': k.width, 'stroke-dasharray': k.dash, 'stroke-linecap': k.round ? 'round' : 'butt' }));
    };
    var canvas = h('canvas', { 'class': 'r3-canvas', tabindex: '0', 'aria-label': 'Architecture scene. Drag to orbit, scroll to zoom, click a part to inspect it. The outline lists the same map.' });
    var flatSvg = s('svg', { 'class': 'r3-flat', tabindex: '0', role: 'img', 'aria-label': 'Architecture, drawn flat. Drag to pan, scroll to zoom, click a part to inspect it. The outline lists the same map.', hidden: true });
    var flatRoot = s('g', { 'class': 'r3-flat-root' }); flatSvg.append(flatRoot);
    var leaders = s('svg', { 'class': 'r3-leaders', 'aria-hidden': 'true' });
    var overlay = h('div', { 'class': 'r3-overlay' }, leaders);
    var reveal = h('div', { 'class': 'r3-label r3-reveal', 'aria-hidden': 'true', hidden: true });
    var brand = h('div', { 'class': 'r3-brand' });
    var scopeBar = h('nav', { 'class': 'r3-scope', 'aria-label': 'Scope', hidden: true });
    var btn = function (text, onclick, extra) { return h('button', Object.assign({ 'class': 'r3-btn', type: 'button', text: text, onclick: onclick }, extra || {})); };
    var tourBtn = btn('Tour', function () { dispatch({ type: 'tour', tour: st.tour ? null : st.paused || { t: 0, s: 0 } }); }, { 'aria-pressed': 'false' });
    var viewSeg = h('div', { 'class': 'r3-seg', role: 'group', 'aria-label': 'View' },
      ['default', 'second'].map(function (v) { return h('button', { type: 'button', 'data-view': v, text: style.camera.viewNames[v], onclick: function () { goView(v); } }); }));
    var flowBtn = btn('Pause flow', function () { dispatch({ type: 'flow' }); }, { 'aria-pressed': 'false', title: 'P' });
    var themeBtn = btn('', function () { dispatch({ type: 'theme', theme: st.theme === 'dark' ? 'light' : 'dark' }); });
    /* each language by its own name: 中文, English, 日本語 */
    var langName = function (tag) {
      try { var n = new Intl.DisplayNames([tag], { type: 'language' }).of(tag); if (n && n.toLowerCase() !== tag.toLowerCase()) return n.charAt(0).toLocaleUpperCase(tag) + n.slice(1); } catch (err) { /* an old browser: the tag itself */ }
      return tag.toUpperCase();
    };
    var langSeg = model.langs.length > 1 ? h('div', { 'class': 'r3-seg r3-langswitch', role: 'group', 'aria-label': 'Language', title: 'L' },
      model.langs.map(function (l) { return h('button', { type: 'button', 'data-lang': l, lang: l, text: langName(l), onclick: function () { if (l !== st.lang) dispatch({ type: 'lang', lang: l }); } }); })) : null;
    var resetBtn = btn('Reset view', function () { resetView(); }, { title: 'R' });
    var panelBtn = btn('Inspector', function () { dispatch({ type: 'panel' }); }, { 'aria-pressed': 'true', title: 'I' });
    var helpBtn = btn('?', function () { dispatch({ type: 'help' }); }, { 'aria-label': 'Keyboard help', title: '?', 'aria-pressed': 'false' });
    /* search over part names, paths and entry points */
    var searchInput = h('input', { 'class': 'r3-search-input', type: 'search', placeholder: 'Search  /', 'aria-label': 'Search parts, paths and entry points', autocomplete: 'off', spellcheck: 'false',
      role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'r3-results', 'aria-autocomplete': 'list' });
    var searchList = h('ul', { 'class': 'r3-results', id: 'r3-results', role: 'listbox', 'aria-label': 'Search results', hidden: true });
    var searchBox = h('div', { 'class': 'r3-search' }, searchInput, searchList);
    var controlsBar = h('div', { 'class': 'r3-controls' }, searchBox, model.tours.length ? tourBtn : null, viewSeg, flowBtn, langSeg, themeBtn, resetBtn, panelBtn, helpBtn);
    var topBar = h('header', { 'class': 'r3-top' }, h('div', { 'class': 'r3-head' }, brand, scopeBar), controlsBar);
    var kindBtns = {};
    KIND_IDS.forEach(function (k) {
      kindBtns[k] = h('button', { 'class': 'r3-kindbtn', type: 'button', 'aria-pressed': 'true', 'data-kind': k, title: 'Show or hide ' + KINDS[k].toLowerCase(), onclick: function () { dispatch({ type: 'kinds', kind: k }); } }, kindMark(k, 26), KINDS[k]);
    });
    var staticBtn = h('button', { 'class': 'r3-link', type: 'button', onclick: function () { dispatch({ type: 'allStatic' }); } });
    var flatNote = h('span', { 'class': 'r3-flatnote', hidden: true });
    var legend = h('footer', { 'class': 'r3-legend' },
      h('div', { 'class': 'r3-kinds', role: 'group', 'aria-label': 'Link kinds' }, KIND_IDS.map(function (k) { return kindBtns[k]; })),
      staticBtn,
      h('span', null, h('i', { 'class': 'r3-entry-dot', 'aria-hidden': 'true' }), 'Entry point'),
      flatNote,
      h('em', { 'class': 'r3-hint', text: 'Drag to orbit · scroll to zoom · double-click to open · ? for keys' }));
    var outlineNav = h('nav', { 'class': 'r3-outline', 'aria-label': 'Map outline' });
    var helpBox = h('div', { 'class': 'r3-help', role: 'dialog', 'aria-label': 'Keyboard', hidden: true });
    var notice = h('div', { 'class': 'r3-notice', hidden: true });
    var stage = h('main', { 'class': 'r3-stage' }, topBar, outlineNav, canvas, flatSvg, overlay, reveal, legend, helpBox, notice);
    var inspector = h('aside', { 'class': 'r3-inspector', 'aria-label': 'Inspector', tabindex: '-1' });
    var app = h('div', { 'class': 'r3-app' }, stage, inspector);
    document.body.append(app);

    /* ---------- the renderer: WebGL when it can be had, else the flat view of the same plan */
    var renderer = null, camera = null, controls = null, scene = null, handle = null, ray = null, mode = 'svg', flatWhy = '';
    if (THREE && st.webgl) {
      try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true }); } catch (err) { renderer = null; }
    }
    if (renderer) {
      mode = 'webgl';
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, TUNING.pixelRatioCap));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      camera = new THREE.OrthographicCamera(-1, 1, 1, -1, CAM.near, CAM.far);
      controls = new THREE.OrbitControls(camera, canvas);
      controls.enableDamping = motionOn(); controls.dampingFactor = CAM.damping; controls.rotateSpeed = CAM.rotateSpeed; controls.zoomSpeed = CAM.zoomSpeed;
      controls.minPolarAngle = rad(90 - CAM.maxEl); controls.maxPolarAngle = rad(90 - CAM.minEl);
      controls.enablePan = true; controls.screenSpacePanning = true;
      ray = new THREE.Raycaster();
    } else {
      canvas.hidden = true; flatSvg.removeAttribute('hidden');
      flatWhy = !THREE ? 'built without its 3D renderer' : !st.webgl ? 'the 3D view is switched off' : 'WebGL is not available here';
      flatNote.hidden = false; flatNote.textContent = 'Flat view: ' + flatWhy;
      legend.querySelector('.r3-hint').textContent = 'Drag to pan · scroll to zoom · double-click to open · ? for keys';
    }
    var surface = renderer ? canvas : flatSvg;
    var flat = { cx: 0, cy: 0, s: 1 };
    /* the flat view's projection, named by the style: a point of the scene to [across, up, toward the viewer].
       Without one, the front elevation: x across, y up. */
    var flatProject = style.camera.flat && style.camera.flat.project, fq = [0, 0, 0];
    function flatOf(p, out) { if (flatProject) return flatProject(p, out); out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; return out; }
    /* ---------- a change of scope, animated. `from` is the plan being left; while motion is on, the new scene
       is carried from it to the new plan over the camera's glide time instead of replacing it at once:
       - a style that offers handle.morph(from, old) moves its own pieces (Neumorph slides, grows and shrinks
         every part and well, and stretches the trays);
       - a WebGL style without one is cross-faded: both scenes are drawn, each into a target, and mixed;
       - the flat view cross-fades the old drawing into the new one.
       Labels of parts in both plans stay up and follow their part; the rest fade. */
    var morph = null, dz = null;
    function buildView(from) {
      finishMorph();
      var old = handle, oldScene = scene, animate = !!(from && old && st.ready && motionOn()), ghost = null;
      var dissolve = animate && !!renderer && !old.morph, acc = animate && old.accents ? old.accents() : null;
      if (animate && !renderer) { /* the old drawing moves aside (before its handle clears the root) and fades out over the new one */
        ghost = s('g', { 'class': 'r3-flat-ghost', 'aria-hidden': 'true' });
        while (flatRoot.firstChild) ghost.append(flatRoot.firstChild);
        flatSvg.insertBefore(ghost, flatRoot); ghost.setAttribute('transform', flatRoot.getAttribute('transform') || '');
      }
      if (old && !dissolve) old.dispose();
      if (renderer) { scene = new THREE.Scene(); handle = style.draw({ scene: scene, theme: st.theme }, plan); }
      else handle = style.drawFlat({ root: flatRoot, theme: st.theme }, plan);
      handle.setKinds(st.kinds);
      counters.sceneBuilds++;
      if (!animate) return;
      counters.morphs++;
      morph = { from: from, t0: performance.now(), dur: CAM.glide, k: 0, ghost: ghost, old: dissolve ? old : null, oldScene: dissolve ? oldScene : null,
        m: renderer && handle.morph ? handle.morph(from, { accents: function () { return acc || {}; } }) : null };
      overlay.classList.add('is-morphing');
      if (ghost) flatRoot.style.opacity = '0';
    }
    /* advance the change of scope to now; true once it has arrived */
    function stepMorph(now) {
      var M = morph, t = clamp((now - M.t0) / M.dur, 0, 1);
      M.k = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      if (M.m) M.m.step(M.k, t);
      if (M.ghost) { flatRoot.style.opacity = String(M.k); M.ghost.style.opacity = String(1 - M.k); }
      return t >= 1;
    }
    function finishMorph() {
      var M = morph; if (!M) return;
      morph = null;
      if (M.m) M.m.end();
      if (M.old) M.old.dispose();
      if (M.ghost) M.ghost.remove();
      if (dz && dz.a) { dz.a.dispose(); dz.b.dispose(); dz.a = dz.b = null; dz.w = 0; }
      flatRoot.style.opacity = '';
      overlay.classList.remove('is-morphing');
      settlePending = true; needsRender = true;
    }
    /* the cross-fade for a style without a morph: each scene into its own target, mixed onto the canvas */
    function renderDissolve(k) {
      var w = renderer.domElement.width, hh = renderer.domElement.height;
      if (!dz) {
        var mat = new THREE.ShaderMaterial({
          uniforms: { tA: { value: null }, tB: { value: null }, k: { value: 0 } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
          vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          /* the targets hold linear, premultiplied colour; the canvas wants sRGB, premultiplied */
          fragmentShader: 'uniform sampler2D tA;\nuniform sampler2D tB;\nuniform float k;\nvarying vec2 vUv;\n' +
            'vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }\n' +
            'void main() { vec4 m = mix(texture2D(tA, vUv), texture2D(tB, vUv), k); gl_FragColor = m.a > 0.0 ? vec4(enc(clamp(m.rgb / m.a, 0.0, 1.0)) * m.a, m.a) : vec4(0.0); }'
        });
        var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
        dz = { scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), mat: mat, a: null, b: null, w: 0, h: 0 };
        dz.scene.add(quad);
      }
      if (!dz.a || dz.w !== w || dz.h !== hh) {
        if (dz.a) { dz.a.dispose(); dz.b.dispose(); }
        var target = function () { var t = new THREE.WebGLRenderTarget(w, hh, { samples: 4 }); t.texture.colorSpace = THREE.SRGBColorSpace; return t; };
        dz.a = target(); dz.b = target(); dz.w = w; dz.h = hh;
      }
      renderer.setRenderTarget(dz.a); renderer.render(morph.oldScene, camera);
      renderer.setRenderTarget(dz.b); renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      dz.mat.uniforms.tA.value = dz.a.texture; dz.mat.uniforms.tB.value = dz.b.texture; dz.mat.uniforms.k.value = k;
      renderer.render(dz.scene, dz.cam);
    }
    buildView(null);

    /* ================================================================ state machine */
    function stepOf(tour) { var t = model.tours[tour.t]; return t ? t.steps[tour.s] : null; }
    /* upstream: everything that reaches the part; downstream: everything it reaches, link by visible link */
    function traceOf(id, dir) {
      var parts = new Set([id]), links = new Set(), todo = [id];
      while (todo.length) {
        var cur = todo.shift();
        plan.links.forEach(function (l) {
          if (!st.kinds[l.kind]) return;
          var near = dir === 'down' ? l.from : l.to, far = dir === 'down' ? l.to : l.from;
          if (near === cur) { links.add(l.id); if (!parts.has(far)) { parts.add(far); todo.push(far); } }
        });
      }
      return { parts: parts, links: links };
    }
    /* an opened part stands for what is in its well: the parts shown inside it, at any depth */
    function insideOf(id) { return Object.keys(plan.parts).filter(function (c) { return isUnder(model, c, id); }); }
    /* focus: the hovered or selected part with its links and the parts at their other ends (an opened part
       with everything in its well and all of their links); a link and its ends; a bus and everything on it;
       a trace; or the parts of the current tour step and the links between them */
    function focusOf() {
      var parts = new Set(), links = new Set(), selected = null;
      if (st.tour) {
        var step = stepOf(st.tour);
        (step ? step.focus : []).forEach(function (id) { var v = V.vis(id); if (v) parts.add(v); });
        plan.links.forEach(function (l) { if (parts.has(l.from) && parts.has(l.to)) links.add(l.id); });
        return { parts: parts, links: links, selected: null, tour: true };
      }
      if (st.trace && plan.parts[st.trace.id]) {
        var tr = traceOf(st.trace.id, st.trace.dir);
        return { parts: tr.parts, links: tr.links, selected: st.sel && st.sel.type === 'part' ? st.sel.id : null, trace: true };
      }
      var f = st.sel || (st.hover && st.hover.type === 'part' ? st.hover : null);
      if (!f) return null;
      if (f.type === 'part') {
        var group = new Set([f.id].concat(insideOf(f.id)));
        group.forEach(function (id) { parts.add(id); }); selected = st.sel ? f.id : null;
        plan.links.forEach(function (l) { if (st.kinds[l.kind] && (group.has(l.from) || group.has(l.to))) { links.add(l.id); parts.add(l.from); parts.add(l.to); } });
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
    /* a tour keeps one scope from its first step to its last, so nothing moves under the reader while the story
       goes on. On each layer it opens the part whose insides its steps name most often (the first one named
       wins a tie), inside that the child named most often, and so on, within the rule of one open part per
       layer and per container. A step that names a part inside a part left closed lights the closed part. */
    function tourScope(t) {
      var score = {}, first = {}, order = 0;
      model.tours[t].steps.forEach(function (step) {
        step.focus.forEach(function (id) {
          chainOf(model, id).forEach(function (c) { score[c] = (score[c] || 0) + 1; if (first[c] == null) first[c] = order++; });
        });
      });
      var ids = Object.keys(score).filter(function (c) { var n = model.all[c]; return n && !n.isExternal && n.children.length; });
      ids.sort(function (a, b) { return model.all[a].depth - model.all[b].depth || score[b] - score[a] || first[a] - first[b]; });
      var out = [];
      ids.forEach(function (c) {
        var n = model.all[c];
        if (n.parent && out.indexOf(n.parent) < 0) return;
        var rival = out.some(function (o) { var on = model.all[o]; return n.parent ? on.parent === n.parent : !on.parent && trayOfRoot(o) === trayOfRoot(c); });
        if (!rival) out.push(c);
      });
      return normOpen(out);
    }
    /* the parts a step lights, as drawn: a part inside a closed part is its closed part; in the step's order */
    function stepParts(step) {
      var out = [];
      (step ? step.focus : []).forEach(function (id) { var v = V.vis(id); if (v && out.indexOf(v) < 0) out.push(v); });
      return out;
    }
    function pauseTour() { if (st.tour) { st.paused = { t: st.tour.t, s: st.tour.s }; st.tour = null; st.arrive = []; } }
    function dispatch(a) {
      var prev = { sel: st.sel, tour: st.tour, hover: st.hover, trace: st.trace, open: st.open.join(',') }, rebuild = false, fromPlan = plan, openBefore = st.open.slice();
      switch (a.type) {
        case 'select':
          /* looking at something during a tour steps aside from it: the tour waits at its step */
          st.sel = validSel(a.sel); if (st.sel) pauseTour();
          if (!sameSel(prev.sel, st.sel)) st.trace = null;
          break;
        case 'hover': if (sameSel(st.hover, a.hover)) return; st.hover = a.hover; break;
        case 'tour':
          if (a.tour && model.tours[a.tour.t]) {
            var steps = model.tours[a.tour.t].steps, was = st.tour, resuming = !!st.paused;
            if (!was && !st.paused) st.tourFrom = { open: st.open.slice(), view: glide ? glide.to : currentView(), userMoved: userMoved, urlView: urlView, named: st.view };
            st.tour = { t: a.tour.t, s: clamp(a.tour.s, 0, steps.length - 1) }; st.sel = null; st.trace = null; st.paused = null;
            var scope = tourScope(st.tour.t);
            if (scope.join(',') !== st.open.join(',')) {
              st.open = scope; rebuild = true;
              /* what the user opened while the tour waited has no way back of its own once the tour takes over */
              if (resuming) while (zoomStack.length && zoomStack[zoomStack.length - 1].depth >= scope.length) zoomStack.pop();
            }
            /* where the story has just gone: the parts this step adds to the step shown before it in the same tour */
            if (!sameTour(was, st.tour)) {
              var before = was && was.t === st.tour.t && !rebuild ? stepParts(stepOf(was)) : null;
              st.arrive = before ? stepParts(stepOf(st.tour)).filter(function (id) { return before.indexOf(id) < 0; }) : [];
            }
          } else if (st.tour || st.paused) {
            /* the end of a tour gives back the scope and the view from before it; stepping out of a paused tour, or a
               URL without one, leaves things as they are */
            var back = st.tour && !a.keep ? st.tourFrom : null;
            if (back && normOpen(back.open).join(',') !== st.open.join(',')) { st.open = normOpen(back.open); rebuild = true; }
            st.tour = null; st.paused = null; st.tourFrom = null; st.arrive = []; a.back = back;
          }
          break;
        case 'open':
          pauseTour();
          st.open = normOpen(a.open); rebuild = true;
          if (a.sel !== undefined) { st.pendingSel = a.sel; }
          break;
        case 'trace': st.trace = a.trace && plan.parts[a.trace.id] ? a.trace : null; break;
        case 'kinds': finishMorph(); st.kinds[a.kind] = !st.kinds[a.kind]; handle.setKinds(st.kinds); break;
        case 'theme': st.theme = a.theme; st.themeExplicit = a.explicit !== false; applyTheme(); break;
        case 'lang': if (!langOf(a.lang)) return; st.lang = langOf(a.lang); st.langExplicit = a.explicit !== false; applyLang(); break;
        case 'flow': st.flowPaused = !st.flowPaused; break;
        case 'panel': st.panel = a.panel != null ? a.panel : !st.panel; break;
        case 'help': st.help = a.help != null ? a.help : !st.help; break;
        case 'allStatic': st.allStatic = !st.allStatic; rebuild = true; break;
      }
      if (rebuild) {
        replan(); buildView(fromPlan); sizeView(); makeLabels(); placeLabels(!!morph);
        if (st.pendingSel !== undefined) { st.sel = st.pendingSel; delete st.pendingSel; }
        st.sel = validSel(st.sel); st.hover = validSel(st.hover && st.hover.type === 'part' ? st.hover : null);
        if (st.trace && !plan.parts[st.trace.id]) st.trace = null;
        if (a.zoom) zoomScope(openBefore);
      }
      if (a.type === 'tour') tourCamera(prev.tour, a);
      var focusChanged = rebuild || a.type === 'kinds' || !sameSel(prev.sel, st.sel) || !sameTour(prev.tour, st.tour) || !sameSel(prev.hover, st.hover) || prev.trace !== st.trace;
      /* a rebuilt scene starts at its final colours, unless it is being carried there: then they ease too */
      if (handle && focusChanged) handle.setFocus(focusOf(), !motionOn() || (rebuild && !morph));
      if (a.type !== 'hover') {
        renderChrome();
        if (rebuild || !sameSel(prev.sel, st.sel) || !sameTour(prev.tour, st.tour) || a.type !== 'select') renderInspector();
        renderOutlineState(); writeURL();
      }
      if (a.type === 'panel') app.classList.toggle('is-panel-hidden', !st.panel);
      labelClasses(); updateReveal();
      if (a.type !== 'hover' && a.type !== 'theme' && a.type !== 'flow' && a.type !== 'help') settlePending = true;
      if (rebuild) needsRender = true;
      wake();
    }
    var sameSel = function (a, b) { return a === b || !!(a && b && a.type === b.type && a.id === b.id); };
    var sameTour = function (a, b) { return a === b || !!(a && b && a.t === b.t && a.s === b.s); };

    /* ---------- opening and closing parts. When the user opens a part (double-click, Enter, a button), the
       layout morphs and the camera glides into the part's well at the same time; closing glides back out.
       A change of scope from the URL or a tour morphs the layout and leaves the camera where it is. */
    function openPart(id) {
      var n = model.all[id]; if (!n || !n.children.length || n.isExternal || !plan.parts[id] || plan.parts[id].open) return;
      dispatch({ type: 'open', open: st.open.concat([id]), sel: { type: 'part', id: id }, zoom: true });
    }
    function closePart(id) {
      if (st.open.indexOf(id) < 0) return;
      dispatch({ type: 'open', open: st.open.filter(function (o) { return o !== id && !isUnder(model, o, id); }), sel: { type: 'part', id: id }, zoom: true });
    }
    function closeInnermost() { if (st.open.length) closePart(st.open[st.open.length - 1]); }
    /* show a part wherever it is: open what it stands in, then select it */
    function revealPart(id) {
      var n = model.all[id]; if (!n) return;
      var chain = chainOf(model, id);
      if (chain.some(function (c) { return st.open.indexOf(c) < 0; })) dispatch({ type: 'open', open: st.open.concat(chain), sel: { type: 'part', id: id }, zoom: true });
      else dispatch({ type: 'select', sel: { type: 'part', id: id } });
    }
    function revealEdge(e) {
      var id = V.edgeLink(e);
      if (id && !V.byId[id] && e.kind === 'static' && !st.allStatic) { dispatch({ type: 'allStatic' }); id = V.edgeLink(e); }
      if (id && V.byId[id]) dispatch({ type: 'select', sel: { type: 'link', id: id } });
    }
    /* the scope: the chain of the most recently opened part */
    function scopeChain() { var last = st.open[st.open.length - 1]; return last ? chainOf(model, last).concat([last]) : []; }

    /* ---------- theme: recolour, never rebuild */
    function applyTheme() {
      document.documentElement.dataset.theme = st.theme;
      finishMorph();
      if (handle) handle.setTheme(st.theme);
      needsRender = true;
    }
    /* ---------- language: new words in the same scene; nothing is rebuilt and the camera stays */
    function applyLang() {
      finishMorph();
      localize(model, map, st.lang); document.documentElement.lang = st.lang;
      makeLabels(); placeLabels(false);
      makeOutline(); indexSearch();
      if (search.q) { runSearch(search.q); renderSearch(); }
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
      return model.all[v] && plan.parts[V.vis(v)] ? { type: 'part', id: V.vis(v) } : null; /* a hidden child selects its visible part */
    }
    var urlView = { az: P.az, el: P.el };
    function writeURL() {
      var kv = [];
      var put = function (k, v) { if (v != null && v !== '') kv.push(encodeURIComponent(k) + '=' + encodeURIComponent(v).replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%3E/g, '>').replace(/%7E/g, '~').replace(/%2F/g, '/')); };
      if (st.themeExplicit) put('theme', st.theme);
      if (st.langExplicit) put('lang', st.lang);
      if (st.motionParam != null) put('motion', st.motionParam ? '1' : '0');
      if (!st.webgl) put('webgl', '0');
      put('az', urlView.az); put('el', urlView.el);
      if (st.open.length && !st.tour) put('open', st.open.join(',')); /* a tour stands for its own scope */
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
      if (langOf(Q.lang) && (langOf(Q.lang) !== st.lang || !st.langExplicit)) dispatch({ type: 'lang', lang: Q.lang });
      st.motionParam = Q.motion === '0' ? false : Q.motion === '1' ? true : null;
      if (controls) controls.enableDamping = motionOn();
      st.panel = Q.panel !== '0'; app.classList.toggle('is-panel-hidden', !st.panel);
      var tour = null;
      if (Q.tour) {
        var m = /^(?:(\d+)\.)?(\d+)$/.exec(Q.tour);
        if (m && model.tours[(+m[1] || 1) - 1]) tour = { t: (+m[1] || 1) - 1, s: +m[2] - 1 };
      }
      /* a tour brings its own scope; without one, the URL's scope and selection */
      if (tour) dispatch({ type: 'tour', tour: tour });
      else {
        if (st.tour || st.paused) dispatch({ type: 'tour', tour: null, keep: true });
        var open = normOpen(Q.open ? Q.open.split(',').filter(Boolean) : []);
        if (open.join(',') !== st.open.join(',')) dispatch({ type: 'open', open: open });
        dispatch({ type: 'select', sel: paramToSel(Q.select) });
      }
      if (!first && camera && (Q.az != null || Q.el != null)) { urlView = { az: Q.az, el: Q.el }; if (st.tour) tourView(false, viewAngles()); else setCamera(fitAll(), false); }
    }
    window.addEventListener('hashchange', function () { applyParams(readParams(), false); });

    /* ================================================================ the view: one camera, 3D or flat; one function writes it */
    var cameraWrites = 0, glide = null, userMoved = !!(P.az != null || P.el != null), lastMove = -1e9, moving = false, flatMoved = false;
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
    /* keep clear of the top bar and the legend; on a narrow screen the bar stacks and is much taller */
    function pads(H) {
      var narrow = (stage.clientWidth || 1) <= CAM.narrow;
      var top = Math.min(CAM.maxPadTop, (narrow ? topBar.offsetHeight + 4 : CAM.padTop) / H), bot = Math.min(CAM.maxPadBottom, (narrow ? legend.offsetHeight + 22 : CAM.padBottom) / H);
      return { top: top, bot: bot, usable: 1 - top - bot };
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
      var c = B.right.clone().multiplyScalar((u0 + u1) / 2).addScaledVector(B.up, (w0 + w1) / 2), pd = pads(H);
      hh = hh / pd.usable; c.addScaledVector(B.up, hh * (pd.top - pd.bot));
      var zoom = 1 / (Math.max(hh, hw / aspect) * CAM.margin);
      /* a small map is drawn at the size the style was designed for, not blown up to fill the screen */
      if (!points) zoom = Math.min(zoom, CAM.fitMaxScale * LB.fullAt * 2 / (H * partSize));
      return { az: ang.az, el: ang.el, zoom: zoom, target: c.toArray() };
    }
    /* the flat view, in the style's flat projection, fitted the same way */
    function fitFlat(points, minSpan) {
      var W = stage.clientWidth || 1, H = stage.clientHeight || 1, u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
      (points || plan.silhouette).forEach(function (q) { flatOf(q, fq); var u = fq[0] + (q[3] || 0); u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, fq[1]); w1 = Math.max(w1, fq[1]); });
      if (!isFinite(u0)) { u0 = w0 = -1; u1 = w1 = 1; }
      var hw = Math.max((u1 - u0) / 2, (minSpan || 0) / 2), hh = Math.max((w1 - w0) / 2, (minSpan || 0) / 2), pd = pads(H);
      var sc = Math.min(W / (2 * hw), H * pd.usable / (2 * hh)) / CAM.margin;
      if (!points) sc = Math.min(sc, CAM.fitMaxScale * LB.fullAt / partSize);
      var want = H * (pd.top + pd.usable / 2);
      return { cx: (u0 + u1) / 2, cy: (w0 + w1) / 2 + (want - H / 2) / sc, s: sc };
    }
    function fitAll() { return camera ? fitView(viewAngles()) : fitFlat(); }
    function currentView() {
      if (!camera) return { cx: flat.cx, cy: flat.cy, s: flat.s };
      var off = camera.position.clone().sub(controls.target), len = off.length() || 1;
      return { az: deg(Math.atan2(off.x, off.z)), el: deg(Math.asin(clamp(off.y / len, -1, 1))), zoom: camera.zoom, target: controls.target.toArray() };
    }
    function applyView(v) {
      if (!camera) {
        flat.cx = v.cx; flat.cy = v.cy; flat.s = v.s;
        var W = stage.clientWidth || 1, H = stage.clientHeight || 1;
        flatRoot.setAttribute('transform', 'matrix(' + [v.s, 0, 0, -v.s, W / 2 - v.cx * v.s, H / 2 + v.cy * v.s].map(function (x) { return +x.toFixed(4); }).join(' ') + ')');
        if (morph && morph.ghost) morph.ghost.setAttribute('transform', flatRoot.getAttribute('transform'));
        return;
      }
      var B = basis(v.az, v.el), t = new THREE.Vector3().fromArray(v.target);
      controls.target.copy(t); camera.position.copy(t).addScaledVector(B.dir, CAM.distance); camera.up.set(0, 1, 0);
      camera.zoom = v.zoom; camera.lookAt(t); camera.updateProjectionMatrix(); controls.update();
    }
    var zoomOf = function (v) { return camera ? v.zoom : v.s; };
    function zoomLimits() { var z = zoomOf(fitAll()); return [z * CAM.minZoom, z * CAM.maxZoom]; }
    /* the one function through which every programmatic camera change goes */
    function setCamera(v, smooth) {
      cameraWrites++;
      var lim = zoomLimits();
      if (camera) { controls.minZoom = lim[0]; controls.maxZoom = lim[1]; v.zoom = clamp(v.zoom, lim[0], lim[1]); } else v.s = clamp(v.s, lim[0], lim[1]);
      if (smooth && motionOn()) { glide = { from: currentView(), to: v, t0: performance.now() }; }
      else { glide = null; applyView(v); markMoved(); }
      wake();
    }
    function stepGlide(now) {
      var g = glide, t = clamp((now - g.t0) / CAM.glide, 0, 1), k = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      var lz = function (a, b) { return Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * k); };
      if (!camera) applyView({ cx: g.from.cx + (g.to.cx - g.from.cx) * k, cy: g.from.cy + (g.to.cy - g.from.cy) * k, s: lz(g.from.s, g.to.s) });
      else {
        var daz = ((g.to.az - g.from.az + 540) % 360) - 180;
        applyView({
          az: g.from.az + daz * k, el: g.from.el + (g.to.el - g.from.el) * k, zoom: lz(g.from.zoom, g.to.zoom),
          target: g.from.target.map(function (x, i) { return x + (g.to.target[i] - x) * k; })
        });
      }
      if (t >= 1) glide = null;
    }
    function cancelGlide() { glide = null; }
    function resetView() { userMoved = false; urlView = { az: null, el: null }; st.view = 'default'; setCamera(fitAll(), true); renderChrome(); writeURL(); }
    function goView(v) { if (!camera) return; userMoved = false; urlView = { az: null, el: null }; st.view = v; setCamera(fitAll(), true); renderChrome(); writeURL(); }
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
      if (st.tour) { tourView(true); return; } /* a tour step is framed as the tour frames it */
      var f = focusOf(), ids = f ? Array.from(f.parts) : Object.keys(plan.parts), v;
      if (camera) { var cur = currentView(); v = fitView({ az: cur.az, el: cur.el }, framePoints(ids), CAM.frameMinSpan); }
      else v = fitFlat(framePoints(ids), CAM.frameMinSpan);
      userMoved = true; setCamera(v, true);
    }

    /* the camera follows a tour: each step glides to frame what it lights, at the angle the view has, so the
       move itself shows where the story goes next; the layout morphs into the tour's scope during the first
       glide. The end of a tour glides back to the view from before it (refitted to the whole map if the user
       had not moved it). Loading a page into a tour step frames it at once. */
    function tourView(smooth, ang) {
      var ids = stepParts(stepOf(st.tour)), cur = glide ? glide.to : currentView(), span = CAM.frameMinSpan * (CAM.tourSpan || 1);
      if (!ids.length) return;
      setCamera(camera ? fitView(ang || { az: cur.az, el: cur.el }, framePoints(ids), span) : fitFlat(framePoints(ids), span), smooth);
    }
    function tourCamera(was, a) {
      if (st.tour) { if (!sameTour(was, st.tour) || a.frame) tourView(st.ready); }
      else if (a.back) {
        userMoved = a.back.userMoved; urlView = a.back.urlView; st.view = a.back.named;
        setCamera(userMoved ? a.back.view : fitAll(), true);
      }
      else return;
      if (glide && morph) glide.t0 = morph.t0; /* the camera and the layout arrive together */
    }

    /* the camera on a change of scope the user asked for: into the part just opened, framing its well and
       what stands in it; back to where it was before when the part closes. A part opened some other way
       (the URL, a tour) has no "before": closing it refits the whole map, unless the user has moved the
       camera, which then stays. Without motion the camera stays, as the layout changes in one step. */
    var zoomStack = [];
    function zoomScope(prev) {
      var last = st.open[st.open.length - 1];
      if (last && prev.indexOf(last) < 0) {
        if (!motionOn()) return;
        var cur = glide ? glide.to : currentView();
        zoomStack.push({ depth: prev.length, view: cur, userMoved: userMoved, urlView: urlView, named: st.view });
        var ids = [last].concat(Object.keys(plan.parts).filter(function (id) { return plan.parts[id].parent === last; }));
        setCamera(camera ? fitView({ az: cur.az, el: cur.el }, framePoints(ids), CAM.frameMinSpan) : fitFlat(framePoints(ids), CAM.frameMinSpan), true);
      } else {
        var back = null;
        while (zoomStack.length && zoomStack[zoomStack.length - 1].depth >= st.open.length) back = zoomStack.pop();
        if (back) { userMoved = back.userMoved; urlView = back.urlView; st.view = back.named; setCamera(userMoved ? back.view : fitAll(), true); }
        else if (!userMoved && motionOn()) setCamera(fitAll(), true);
      }
      if (glide && morph) glide.t0 = morph.t0; /* the camera and the layout arrive together */
    }

    /* ================================================================ labels: track while the view moves, re-solve once it rests */
    var labels = {}, captions = [], backs = {}, labelQ = 0, viewScale = 1, partSize = 1, settlePending = true, settleTimer = 0;
    var LM = { moveFrames: 0, slotChangesDuringMove: 0, shapeChangesDuringMove: 0, collapsesDuringMove: 0 };
    /* while the scope is being morphed, a part in both plans keeps its label, which follows the part; a label
       whose part goes away fades out where it stands */
    function makeLabels() {
      var keep = {};
      Object.keys(labels).forEach(function (id) {
        var r = labels[id];
        if (morph && plan.parts[id]) { keep[id] = r; return; }
        r.line.remove();
        if (morph && !r.hidden) { r.el.classList.add('is-hidden'); setTimeout(function () { r.el.remove(); }, 260); } else r.el.remove();
      });
      captions.forEach(function (c) { c.el.remove(); if (c.line) c.line.remove(); });
      Object.keys(backs).forEach(function (id) { backs[id].el.remove(); });
      labels = {}; captions = []; backs = {};
      Object.keys(plan.parts).forEach(function (id) {
        var n = model.all[id], q = plan.parts[id], cls = 'r3-label' + (n.isExternal ? ' is-ext' : '') + (n.hasEntry ? ' has-entry' : '') + (q.parent ? ' is-child' : '');
        if (keep[id]) { var kr = keep[id]; kr.q = q; kr.el.className = cls + (kr.hidden ? ' is-hidden' : ''); labels[id] = kr; }
        else {
        var el = h('button', { 'class': cls + ' is-hidden', type: 'button', 'data-id': id, tabindex: '-1',
          'aria-label': n.label + (n.isExternal ? ', outside the repository' : '') + (n.hasEntry ? ', entry point' : ''),
          onpointerenter: function () { dispatch({ type: 'hover', hover: { type: 'part', id: id } }); },
          onpointerleave: function () { dispatch({ type: 'hover', hover: null }); },
          onclick: function () { dispatch({ type: 'select', sel: sameSel(st.sel, { type: 'part', id: id }) ? null : { type: 'part', id: id } }); },
          ondblclick: function () { if (plan.parts[id] && plan.parts[id].open) closePart(id); else openPart(id); } },
          glyph(n.role), h('span', { text: n.label }), n.hasEntry ? h('i', { 'class': 'r3-entry-dot', 'aria-hidden': 'true' }) : null);
        var line = s('line', { 'class': 'r3-leader' });
        overlay.append(el); leaders.append(line);
        labels[id] = { id: id, el: el, line: line, q: q, slot: 0, dx: 0, dy: 0, w: 0, h: 0, hidden: true, sx: NaN, sy: NaN, cx: NaN, cy: NaN, mSlot: 0, mW: 0, mH: 0, mHidden: true };
        }
        /* a back control next to an opened container */
        if (q.open) {
          var b = h('button', { 'class': 'r3-wellback', type: 'button', text: '← Close', 'aria-label': 'Close ' + n.label, 'data-id': id, onclick: function () { closePart(id); } });
          overlay.append(b); backs[id] = { el: b, at: q.back || [q.well.x0, q.floor, q.well.z1] };
        }
      });
      plan.captions.forEach(function (cp) {
        var layer = model.layers[cp.index];
        var el = h('div', { 'class': 'r3-caption' + (cp.bracket ? ' is-shelved' : ''), 'data-index': cp.index }, h('b', { text: layer.label }), layer.hint ? h('i', { text: layer.hint }) : null);
        overlay.append(el);
        var line = cp.bracket ? s('line', { 'class': 'r3-bracket' }) : null; if (line) leaders.append(line);
        var was = morph ? morph.from.captions.filter(function (o) { return o.index === cp.index; })[0] : null;
        captions.push({ el: el, at: cp.at, bracket: cp.bracket, line: line, w: el.offsetWidth, h: el.offsetHeight, from: was || null });
      });
      var own = Object.keys(plan.parts).filter(function (id) { return !plan.parts[id].isExternal && !plan.parts[id].parent && !plan.parts[id].open; });
      if (!own.length) own = Object.keys(plan.parts).filter(function (id) { return !plan.parts[id].isExternal; });
      if (!makeLabels.sized) partSize = own.reduce(function (sum, id) { var b = plan.parts[id].body; return sum + Math.max(b.x1 - b.x0, b.z1 - b.z0); }, 0) / Math.max(1, own.length);
      makeLabels.sized = true; /* the design scale is the closed map's, so opening a part does not resize every label */
      if (!morph) labelQ = 0; /* re-measure everything; a morph keeps the size its labels are shown at */
      settlePending = true;
    }
    var v3 = THREE ? new THREE.Vector3() : null;
    function project(p, out) {
      if (!camera) { flatOf(p, fq); out[0] = (fq[0] - flat.cx) * flat.s + stage.clientWidth / 2; out[1] = (flat.cy - fq[1]) * flat.s + stage.clientHeight / 2; out[2] = 0; return out; }
      v3.set(p[0], p[1], p[2]).project(camera);
      out[0] = (v3.x * .5 + .5) * stage.clientWidth; out[1] = (-v3.y * .5 + .5) * stage.clientHeight; out[2] = v3.z;
      return out;
    }
    var pp = [0, 0, 0], pq = [0, 0, 0], ma = [0, 0, 0];
    /* where a label's point is now: during a morph, carried with its part */
    var mix3 = function (a, b, k, out) { for (var i = 0; i < 3; i++) out[i] = a[i] + (b[i] - a[i]) * k; return out; };
    function morphPoint(r, which) {
      var p = r.q[which]; if (!morph) return p;
      if (morph.m && morph.m.at) { var o = morph.m.at(r.id, which, ma); if (o) return o; }
      var q0 = morph.from.parts[r.id], p0 = q0 && q0[which];
      return p0 ? mix3(p0, p, morph.k, ma) : p;
    }
    var pxPerUnit = function () { return camera ? stage.clientHeight * camera.zoom / 2 : flat.s; };
    function measureView() { viewScale = pxPerUnit() * partSize / LB.fullAt; return viewScale; }
    var tf = function (x, y) { return 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)'; };
    /* every frame: labels keep their slot and shape and follow their anchors */
    function placeLabels(duringMove) {
      var lift = LB.gap * labelQ;
      Object.keys(labels).forEach(function (id) {
        var r = labels[id];
        project(morphPoint(r, 'anchor'), pp); r.sx = pp[0]; r.sy = pp[1]; r.off = pp[2] > 1;
        project(morphPoint(r, 'centre'), pp); r.cx = pp[0]; r.cy = pp[1];
        var x = r.sx - r.w / 2 + r.dx, y = r.sy - r.h - lift + r.dy;
        r.box = [x, y, x + r.w, y + r.h];
        r.el.style.transform = tf(x, y);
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
        var cm = morph && c.from;
        project(cm ? mix3(c.from.at, c.at, morph.k, ma) : c.at, pp); var x = pp[0] - c.w, y = pp[1] - c.h / 2; c.box = [x, y, x + c.w, y + c.h];
        c.el.style.transform = tf(x, y);
        if (c.line) {
          var bm = cm && c.from.bracket;
          project(bm ? mix3(c.from.bracket[0], c.bracket[0], morph.k, ma) : c.bracket[0], pp); project(bm ? mix3(c.from.bracket[1], c.bracket[1], morph.k, ma) : c.bracket[1], pq);
          c.line.setAttribute('x1', pp[0].toFixed(1)); c.line.setAttribute('y1', pp[1].toFixed(1)); c.line.setAttribute('x2', pq[0].toFixed(1)); c.line.setAttribute('y2', pq[1].toFixed(1));
        }
      });
      Object.keys(backs).forEach(function (id) { var b = backs[id]; project(b.at, pp); b.el.style.transform = tf(pp[0], pp[1] + LB.gap); });
      updateReveal();
    }
    function focusIds() {
      var tourIds = {}, step = st.tour ? stepOf(st.tour) : null;
      if (step) step.focus.forEach(function (id) { var v = V.vis(id); if (v) tourIds[v] = true; });
      return tourIds;
    }
    /* once the view rests: solve overlaps once, with hysteresis, and thin labels out by priority */
    function settle() {
      settlePending = false;
      measureView();
      var q = clamp(Math.round(viewScale / LB.step) * LB.step, LB.floor, LB.ceil); q = Math.round(q * 100) / 100;
      /* labels thin out with distance: once the view is pulled back past the fitted view, at the floor, a label
         that does not fit on or just above its part is dropped by priority. At the fitted view itself, every
         label that can be placed somewhere is placed, so the first screen names every part it can. */
      var far = viewScale < LB.far, fitNow = fitAll(), curV = currentView();
      var thin = far && (camera ? curV.zoom < fitNow.zoom * .98 : curV.s < fitNow.s * .98);
      if (q !== labelQ) {
        labelQ = q;
        overlay.style.setProperty('--r3-ls', q); overlay.style.setProperty('--r3-cs', Math.max(q, LB.captionFloor));
        Object.keys(labels).forEach(function (id) { var r = labels[id]; r.w = r.el.offsetWidth; r.h = r.el.offsetHeight; });
      } else Object.keys(labels).forEach(function (id) { var r = labels[id]; if (!r.w) { r.w = r.el.offsetWidth; r.h = r.el.offsetHeight; } });
      overlay.classList.toggle('is-far', far);
      captions.forEach(function (c) { c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; });
      placeLabels(false);
      var W = stage.clientWidth, H = stage.clientHeight, E = LB.edge, sr = stage.getBoundingClientRect();
      /* what a label must not cover, each with a name so that a label that gives way can say why */
      var placed = captions.map(function (c, i) { var b = c.box.slice(); b.what = 'caption ' + model.layers[plan.captions[i].index].id; return b; });
      [[brand, 'title'], [scopeBar, 'scope bar'], [controlsBar, 'controls'], [legend, 'legend']].forEach(function (e) {
        [].forEach.call(e[0].children.length ? e[0].children : [e[0]], function (el) {
          var b = el.getBoundingClientRect(); if (!b.width) return;
          var box = [b.left - sr.left, b.top - sr.top, b.right - sr.left, b.bottom - sr.top]; box.what = e[1]; placed.push(box);
        });
      });
      Object.keys(backs).forEach(function (id) { var b = backs[id].el.getBoundingClientRect(); if (b.width) { var box = [b.left - sr.left, b.top - sr.top, b.right - sr.left, b.bottom - sr.top]; box.what = 'back control'; placed.push(box); } });
      var f = focusOf(), tourIds = focusIds(), selId = st.sel && st.sel.type === 'part' ? st.sel.id : null;
      var prio = function (r) {
        var n = model.all[r.id];
        return (r.id === selId ? 100 : 0) + (tourIds[r.id] ? 40 : 0) + (f && f.parts.has(r.id) ? 20 : f ? -20 : 0) + (n.hasEntry ? 6 : 0) + (n.weight || 0) * 5 - (n.isExternal ? 2 : 0) - (r.q.depth || 0);
      };
      var lift = LB.gap * labelQ, SL = LB.slots;
      var boxAt = function (r, k) {
        var sl = SL[k], dx = sl[0] * (r.w + LB.slotPadX), dy = sl[1] * (r.h + LB.slotPadY);
        var x0 = r.sx - r.w / 2 + dx - LB.box[0], y0 = r.sy - r.h - lift + dy - LB.box[1], box = [x0, y0, x0 + r.w + 2 * LB.box[0], y0 + r.h + 2 * LB.box[1]];
        box.slot = k; box.dx = dx; box.dy = dy; box.id = r.id; box.what = 'label ' + r.id;
        return box;
      };
      var blocker = function (box) {
        if (box[0] < E || box[2] > W - E || box[1] < E || box[3] > H - E) return 'the edge of the view';
        for (var i = 0; i < placed.length; i++) { var b = placed[i]; if (box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]) return b.what; }
        return null;
      };
      var put = function (r, box) { r.slot = box.slot; r.dx = box.dx; r.dy = box.dy; r.hidden = false; r.why = null; r.box0 = box; placed.push(box); };
      var all = Object.keys(labels).map(function (id) { return labels[id]; }).sort(function (a, b) { return prio(b) - prio(a) || (a.id < b.id ? -1 : 1); });
      /* first pass, by priority: the label's current slot, then the others (only the near ones when far out) */
      var left = [];
      all.forEach(function (r) {
        var pinned = r.id === selId || !!tourIds[r.id], cur = r.slot || 0, found = null;
        r.hidden = true; r.why = null; r.box0 = null;
        if (r.off) { r.why = 'behind the camera'; return; }
        var order = [cur].concat(SL.map(function (_, i) { return i; }).filter(function (i) { return i !== cur; }));
        if (thin && !pinned) order = order.filter(function (i) { return i < LB.farSlots; });
        for (var i = 0; i < order.length && !found; i++) { var bx = boxAt(r, order[i]); if (!blocker(bx)) found = bx; }
        if (found) put(r, found);
        else if (pinned) { r.slot = 0; r.dx = 0; r.dy = 0; r.hidden = false; }
        else if (thin) r.why = 'dropped by priority at this distance';
        else left.push(r);
      });
      /* second pass: a label that found no room tries every slot, then asks one placed label of lower priority
         to step to another free slot. Only a label that truly cannot be placed gives way, and it says why. */
      left.forEach(function (r) {
        var k, bx, why = null;
        for (k = 0; k < SL.length; k++) { bx = boxAt(r, k); if (!blocker(bx)) { put(r, bx); return; } }
        for (k = 0; k < SL.length; k++) {
          bx = boxAt(r, k);
          var hits = placed.filter(function (b) { return bx[0] < b[2] && bx[2] > b[0] && bx[1] < b[3] && bx[3] > b[1]; });
          if (bx[0] < E || bx[2] > W - E || bx[1] < E || bx[3] > H - E) { why = why || 'the edge of the view'; continue; }
          if (hits.length !== 1 || !hits[0].id || hits[0].id === selId || tourIds[hits[0].id]) { why = why || (hits[0] ? hits[0].what : null); continue; }
          var o = labels[hits[0].id], oi = placed.indexOf(hits[0]);
          placed.splice(oi, 1); placed.push(bx);
          var moved = null;
          for (var j = 0; j < SL.length && !moved; j++) { if (j === hits[0].slot) continue; var ob = boxAt(o, j); if (!blocker(ob)) moved = ob; }
          placed.pop();
          if (moved) { placed.splice(oi, 0, moved); o.slot = moved.slot; o.dx = moved.dx; o.dy = moved.dy; o.box0 = moved; put(r, bx); return; }
          placed.splice(oi, 0, hits[0]);
          why = why || hits[0].what;
        }
        r.why = why || 'no room';
      });
      all.forEach(function (r) { r.el.classList.toggle('is-hidden', r.hidden); });
      placeLabels(false); labelClasses(); needsRender = true;
    }
    function labelClasses() {
      var f = focusOf(), hov = st.hover && st.hover.type === 'part' ? st.hover.id : null, selId = st.sel && st.sel.type === 'part' ? st.sel.id : null;
      Object.keys(labels).forEach(function (id) {
        var r = labels[id];
        r.el.classList.toggle('is-dim', !!(f && !f.parts.has(id)));
        r.el.classList.toggle('is-selected', id === selId);
        r.el.classList.toggle('is-hot', id === hov && id !== selId);
        var arriving = !!st.tour && st.arrive.indexOf(id) >= 0;
        r.el.classList.toggle('is-arriving', arriving);
        r.el.classList.toggle('is-pulse', arriving && motionOn());
        r.el.setAttribute('aria-pressed', String(id === selId));
      });
    }
    /* at far zoom, or when a part's label has given way, hovering the part shows its name at readable size */
    function updateReveal() {
      var hov = st.hover && st.hover.type === 'part' ? labels[st.hover.id] : null;
      if (!hov || (!hov.hidden && labelQ > LB.floor + 1e-6)) { if (!reveal.hidden) reveal.hidden = true; return; }
      if (reveal.dataset.id !== hov.id) {
        var n = model.all[hov.id];
        reveal.replaceChildren(glyph(n.role), h('span', { text: n.label }), n.hasEntry ? h('i', { 'class': 'r3-entry-dot' }) : null);
        reveal.dataset.id = hov.id; reveal.classList.toggle('is-ext', n.isExternal);
      }
      reveal.hidden = false;
      var w = reveal.offsetWidth, hh = reveal.offsetHeight;
      reveal.style.transform = tf(hov.sx - w / 2, hov.sy - hh - LB.gap);
    }

    /* ================================================================ pointer: parts by ray (or by key in the flat view), then by a generous screen radius; runs by distance */
    var down = null, drag = null;
    function pickAt(x, y) {
      var W = stage.clientWidth, H = stage.clientHeight;
      if (camera) {
        ray.setFromCamera(new THREE.Vector2(x / W * 2 - 1, -(y / H) * 2 + 1), camera);
        var hit = ray.intersectObjects(handle.pickables, false)[0];
        if (hit) return { type: 'part', id: hit.object.userData.id };
      } else {
        /* the box each part covers on screen (or, where the style describes its solids, the upright cylinders
           among them exactly); where two overlap, the one standing inside the other, then the one whose middle is
           nearer the pointer */
        var found = null, fd = Infinity, fdepth = -1;
        Object.keys(plan.parts).forEach(function (id) {
          var q = plan.parts[id], b = q.pick, u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
          [b.x0, b.x1].forEach(function (cx) { [b.y0, b.y1].forEach(function (cy) { [b.z0, b.z1].forEach(function (cz) {
            project([cx, cy, cz], pp); u0 = Math.min(u0, pp[0]); u1 = Math.max(u1, pp[0]); v0 = Math.min(v0, pp[1]); v1 = Math.max(v1, pp[1]);
          }); }); });
          if (x < u0 || x > u1 || y < v0 || y > v1) return;
          if (q.solids && !q.solids.some(function (sol) { return sol.kind !== 'cyl' || onCylinder(sol, x, y); })) return;
          project(q.centre, pq); var d = Math.hypot(pq[0] - x, pq[1] - y);
          if (q.depth > fdepth || (q.depth === fdepth && d < fd)) { found = id; fd = d; fdepth = q.depth; }
        });
        if (found) return { type: 'part', id: found };
      }
      var best = null, bd = LB.hoverSlop;
      Object.keys(labels).forEach(function (id) {
        var r = labels[id], d = Math.min(Math.hypot(r.cx - x, r.cy - y), Math.hypot(r.sx - x, r.sy - y));
        if (!r.off && d < bd) { bd = d; best = id; }
      });
      if (best) return { type: 'part', id: best };
      var run = null, rd = LB.runSlop, a = [0, 0, 0], c = [0, 0, 0];
      plan.runs.forEach(function (r) {
        if (!st.kinds[r.kind]) return;
        for (var i = 1; i < r.pts.length; i++) {
          project(r.pts[i - 1], a); project(r.pts[i], c);
          var d = segDist(x, y, a[0], a[1], c[0], c[1]); if (d < rd) { rd = d; run = r; }
        }
      });
      return run ? { type: 'run', run: run } : null;
    }
    /* is the screen point (x, y) on an upright cylinder as the flat view draws it? Under a linear projection its
       outline is an ellipse swept along a segment: solve for the nearest ellipse and measure in its own terms. */
    var cq = [0, 0, 0], cx_ = [0, 0, 0], cz_ = [0, 0, 0], cy_ = [0, 0, 0];
    function onCylinder(sol, x, y) {
      project([sol.x, sol.y0, sol.z], cq); project([sol.x + 1, sol.y0, sol.z], cx_); project([sol.x, sol.y0, sol.z + 1], cz_); project([sol.x, sol.y1, sol.z], cy_);
      var ax = cx_[0] - cq[0], ay = cx_[1] - cq[1], bx = cz_[0] - cq[0], by = cz_[1] - cq[1], det = ax * by - ay * bx;
      if (Math.abs(det) < 1e-9) return true; /* seen edge on: the box decides */
      var inv = function (u, v) { return [(u * by - v * bx) / det, (ax * v - ay * u) / det]; };
      var w = inv(x - cq[0], y - cq[1]), d = inv(cy_[0] - cq[0], cy_[1] - cq[1]), dd = d[0] * d[0] + d[1] * d[1];
      var t = dd > 1e-12 ? clamp((w[0] * d[0] + w[1] * d[1]) / dd, 0, 1) : 0;
      return Math.hypot(w[0] - t * d[0], w[1] - t * d[1]) <= sol.r;
    }
    function segDist(px, py, ax, ay, bx, by) {
      var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
      return Math.hypot(px - ax - dx * t, py - ay - dy * t);
    }
    function local(ev) { var r = surface.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
    surface.addEventListener('pointermove', function (ev) {
      if (drag && !camera) { /* the flat view pans */
        var p = local(ev);
        if (Math.hypot(p[0] - drag.x, p[1] - drag.y) > 3) drag.moved = true;
        if (drag.moved) { applyView({ cx: drag.cx - (p[0] - drag.x) / flat.s, cy: drag.cy + (p[1] - drag.y) / flat.s, s: flat.s }); userMoved = true; flatMoved = true; wake(); }
        return;
      }
      if (ev.buttons) return;
      var q = local(ev), hit = pickAt(q[0], q[1]);
      surface.style.cursor = hit ? 'pointer' : '';
      dispatch({ type: 'hover', hover: hit && hit.type === 'part' ? hit : null });
    });
    surface.addEventListener('pointerleave', function () { surface.style.cursor = ''; if (!drag) dispatch({ type: 'hover', hover: null }); });
    surface.addEventListener('pointerdown', function (ev) {
      down = [ev.clientX, ev.clientY]; cancelGlide();
      if (!camera) { var p = local(ev); drag = { x: p[0], y: p[1], cx: flat.cx, cy: flat.cy, moved: false }; try { surface.setPointerCapture(ev.pointerId); } catch (err) { /* not captured */ } }
    });
    surface.addEventListener('pointerup', function (ev) {
      drag = null;
      if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) { down = null; return; }
      down = null;
      var p = local(ev), hit = pickAt(p[0], p[1]), sel = null;
      if (hit && hit.type === 'part') sel = sameSel(st.sel, hit) ? null : hit;
      else if (hit && hit.type === 'run') sel = hit.run.members.length === 1 ? { type: 'link', id: hit.run.members[0] } : { type: 'bus', id: hit.run.bus };
      dispatch({ type: 'select', sel: sel });
    });
    /* double-click opens a part, closes an open one, and on empty space goes back out: out of a tour, as Esc
       does, or out of the innermost opened part */
    surface.addEventListener('dblclick', function (ev) {
      var p = local(ev), hit = pickAt(p[0], p[1]);
      if (hit && hit.type === 'part') { if (plan.parts[hit.id].open) closePart(hit.id); else openPart(hit.id); }
      else if (!hit) { if (st.tour) dispatch({ type: 'tour', tour: null }); else closeInnermost(); }
    });
    surface.addEventListener('wheel', function (ev) {
      cancelGlide();
      if (camera) return;
      ev.preventDefault();
      var p = local(ev), lim = zoomLimits(), s1 = clamp(flat.s * Math.exp(-ev.deltaY * FLAT.wheel), lim[0], lim[1]), W = stage.clientWidth, H = stage.clientHeight;
      var ux = flat.cx + (p[0] - W / 2) / flat.s, uy = flat.cy - (p[1] - H / 2) / flat.s;
      applyView({ cx: ux - (p[0] - W / 2) / s1, cy: uy + (p[1] - H / 2) / s1, s: s1 });
      userMoved = true; flatMoved = true; wake();
    }, { passive: false, capture: true });
    /* scrolling over a label zooms the scene like scrolling anywhere else */
    overlay.addEventListener('wheel', function (ev) { ev.preventDefault(); surface.dispatchEvent(new WheelEvent('wheel', ev)); }, { passive: false });
    if (controls) {
      /* a press stops a glide; only a drag or a scroll that turns, pans or zooms makes the view the user's own, so
         a click or a double-click on a part leaves the camera fitted (and a later close may refit it) */
      var handling = false;
      controls.addEventListener('start', function () { cancelGlide(); handling = true; wake(); });
      controls.addEventListener('change', function () { if (handling) { userMoved = true; st.view = 'user'; } markMoved(); wake(); });
      controls.addEventListener('end', function () { handling = false; wake(); });
    }
    function markMoved() { lastMove = performance.now(); moving = true; settlePending = true; needsRender = true; }

    /* ================================================================ keys: every action has one */
    function partsOnTray(k) { return Object.keys(plan.parts).filter(function (id) { return plan.parts[id].tray === k; }).sort(function (a, b) { return plan.parts[a].x - plan.parts[b].x || (a < b ? -1 : 1); }); }
    function moveSel(key) {
      var cur = st.sel && st.sel.type === 'part' ? plan.parts[st.sel.id] : null;
      if (!cur) { var first = null; for (var k = 0; k < plan.trays.length && !first; k++) first = partsOnTray(k)[0]; if (first) dispatch({ type: 'select', sel: { type: 'part', id: first } }); return; }
      var next = null;
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        var row = partsOnTray(cur.tray), i = row.indexOf(cur.id) + (key === 'ArrowRight' ? 1 : -1);
        next = row[clamp(i, 0, row.length - 1)];
      } else {
        for (var t = cur.tray + (key === 'ArrowDown' ? 1 : -1); t >= 0 && t < plan.trays.length && !next; t += key === 'ArrowDown' ? 1 : -1) {
          var list = partsOnTray(t);
          if (list.length) next = list.slice().sort(function (a, b) { return Math.abs(plan.parts[a].x - cur.x) - Math.abs(plan.parts[b].x - cur.x) || (a < b ? -1 : 1); })[0];
        }
      }
      if (next && next !== cur.id) dispatch({ type: 'select', sel: { type: 'part', id: next } });
    }
    /* Esc goes back one step: help; out of a tour, or back into a tour that is waiting while the user looks
       at something; then a trace, then out of an opened part that is selected, then the selection, then out
       of the innermost opened part */
    function goBack() {
      if (st.help) dispatch({ type: 'help', help: false });
      else if (st.tour) dispatch({ type: 'tour', tour: null });
      else if (st.paused) dispatch({ type: 'tour', tour: st.paused });
      else if (st.trace) dispatch({ type: 'trace', trace: null });
      else if (st.sel && st.sel.type === 'part' && st.open.length && st.sel.id === st.open[st.open.length - 1]) closeInnermost();
      else if (st.sel) dispatch({ type: 'select', sel: null });
      else if (st.open.length) closeInnermost();
      else return false;
      return true;
    }
    window.addEventListener('keydown', function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var tag = ev.target && ev.target.tagName, k = ev.key;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (glide && k !== 'Shift') cancelGlide();
      var onButton = tag === 'BUTTON' || tag === 'A';
      if (k === '/') { searchInput.focus(); searchInput.select(); }
      else if (k === '?') dispatch({ type: 'help' });
      else if (k === 'Escape') { if (!goBack()) return; }
      else if (k === 'Enter') {
        if (onButton) return;
        var q = st.sel && st.sel.type === 'part' ? plan.parts[st.sel.id] : null;
        if (q && !q.open && q.children) openPart(q.id); else return;
      }
      else if (st.help) return;
      else if (k === 'r' || k === 'R') resetView();
      else if (k === 't' || k === 'T') goView(st.view === 'second' ? 'default' : 'second');
      else if (k === 'f' || k === 'F') frameFocus();
      else if (k === 'p' || k === 'P') dispatch({ type: 'flow' });
      else if ((k === 'l' || k === 'L') && model.langs.length > 1) dispatch({ type: 'lang', lang: model.langs[(model.langs.indexOf(st.lang) + 1) % model.langs.length] });
      else if (k === 'i' || k === 'I') dispatch({ type: 'panel' });
      else if (st.tour && !st.sel && k === 'ArrowRight') dispatch({ type: 'tour', tour: { t: st.tour.t, s: st.tour.s + 1 } });
      else if (st.tour && !st.sel && k === 'ArrowLeft') dispatch({ type: 'tour', tour: { t: st.tour.t, s: st.tour.s - 1 } });
      else if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') moveSel(k);
      else return;
      ev.preventDefault();
    });

    /* ---------- search over part names, paths and entry points */
    var search = { q: '', results: [], active: 0 };
    var searchIndex = [];
    /* a part is found by its name in the language shown, and by its name in the map's other languages */
    function indexSearch() {
      searchIndex = Object.keys(model.all).map(function (id) {
        var n = model.all[id], others = [];
        model.langs.forEach(function (l) {
          if (l === st.lang) return;
          var t = l !== model.primary && map.translations[l].nodes, o = t && t[id] && typeof t[id].label === 'string' && t[id].label.trim() ? t[id].label : baseNames[id];
          if (o && o !== n.label && others.indexOf(o) < 0) others.push(o);
        });
        return { id: id, n: n, label: n.label.toLowerCase(), others: others, othersLow: others.map(function (o) { return o.toLowerCase(); }),
          paths: n.paths.map(function (p) { return p.toLowerCase(); }),
          entries: n.entryPoints.map(function (e) { return (str(e.path) + ' ' + str(e.label)).toLowerCase(); }) };
      });
    }
    indexSearch();
    function runSearch(q) {
      q = q.trim().toLowerCase(); search.q = q; search.active = 0;
      if (!q) { search.results = []; return; }
      var out = [];
      searchIndex.forEach(function (x) {
        var score = x.label.indexOf(q) === 0 ? 0 : x.label.indexOf(q) > 0 ? 1 : -1, why = '';
        if (score < 0) { var o = x.othersLow.filter(function (t) { return t.indexOf(q) >= 0; })[0]; if (o != null) { score = 1; why = x.others[x.othersLow.indexOf(o)]; } }
        if (score < 0) { var p = x.paths.filter(function (t) { return t.indexOf(q) >= 0; })[0]; if (p != null) { score = 2; why = x.n.paths[x.paths.indexOf(p)]; } }
        if (score < 0) { var e = x.entries.filter(function (t) { return t.indexOf(q) >= 0; })[0]; if (e != null) { score = 3; var ep = x.n.entryPoints[x.entries.indexOf(e)]; why = str(ep.path) + (ep.line ? ':' + ep.line : ''); } }
        if (score >= 0) out.push({ id: x.id, score: score, why: why || (x.n.paths[0] || (x.n.isExternal ? 'outside the repository' : '')), depth: x.n.depth });
      });
      search.results = out.sort(function (a, b) { return a.score - b.score || a.depth - b.depth || (model.all[a.id].label < model.all[b.id].label ? -1 : 1); }).slice(0, FLAT.results);
    }
    function renderSearch() {
      searchList.replaceChildren.apply(searchList, search.results.map(function (r, i) {
        var n = model.all[r.id], where = chainOf(model, r.id).map(function (c) { return model.all[c].label; }).join(' › ');
        return h('li', { role: 'option', id: 'r3-opt-' + i, 'aria-selected': String(i === search.active), 'data-id': r.id, onpointerdown: function (ev) { ev.preventDefault(); chooseResult(i); } },
          glyph(n.role), h('span', null, h('b', { text: n.label }), where ? h('small', { text: ' in ' + where }) : null), h('em', { 'class': 'r3-mono', text: r.why }));
      }));
      if (search.q && !search.results.length) searchList.append(h('li', { 'class': 'r3-none', text: 'Nothing matches' }));
      searchList.hidden = !search.q;
      searchInput.setAttribute('aria-expanded', String(!!search.q));
      if (search.results.length) searchInput.setAttribute('aria-activedescendant', 'r3-opt-' + search.active); else searchInput.removeAttribute('aria-activedescendant');
    }
    function chooseResult(i) {
      var r = search.results[i]; if (!r) return;
      searchInput.value = ''; runSearch(''); renderSearch();
      surface.focus({ preventScroll: true });
      revealPart(r.id);
    }
    searchInput.addEventListener('input', function () { runSearch(searchInput.value); renderSearch(); });
    searchInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { search.active = clamp(search.active + (ev.key === 'ArrowDown' ? 1 : -1), 0, Math.max(0, search.results.length - 1)); renderSearch(); ev.preventDefault(); }
      else if (ev.key === 'Enter') { chooseResult(search.active); ev.preventDefault(); }
      else if (ev.key === 'Escape') { if (searchInput.value) { searchInput.value = ''; runSearch(''); renderSearch(); } else { searchInput.blur(); surface.focus({ preventScroll: true }); } ev.preventDefault(); ev.stopPropagation(); }
    });
    searchInput.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== searchInput) { searchList.hidden = true; searchInput.setAttribute('aria-expanded', 'false'); } }, 0); });
    searchInput.addEventListener('focus', function () { if (search.q) renderSearch(); });

    /* ---------- help */
    var KEYS = [['/', 'Search parts, paths and entry points'], ['← → ↑ ↓', 'Move between parts'], ['Enter', 'Open the selected part'], ['Esc', 'Go back: out of a part, a selection or a tour, or back to a paused tour'],
      ['R', 'Reset the view'], ['T', 'Switch to the ' + style.camera.viewNames.second.toLowerCase() + ' view and back'], ['F', 'Frame the selection'], ['P', 'Pause or play flow'],
      ['I', 'Show or hide the inspector']].concat(model.langs.length > 1 ? [['L', 'Read the map in its next language']] : [], [['?', 'This help'], ['Tab', 'Walk the outline of the map, then the controls']]);
    function renderHelp() {
      helpBox.hidden = !st.help; helpBtn.setAttribute('aria-pressed', String(st.help));
      if (!st.help) return;
      helpBox.replaceChildren(h('h2', { text: 'Keyboard' }),
        h('dl', null, KEYS.map(function (k) { return [h('dt', null, h('kbd', { text: k[0] })), h('dd', { text: k[1] })]; })),
        h('button', { 'class': 'r3-btn', type: 'button', text: 'Close', onclick: function () { dispatch({ type: 'help', help: false }); } }));
    }

    /* ---------- the outline: the whole map as a real list, for screen readers and the keyboard */
    var outlineItems = {}, outlineOpeners = {};
    function makeOutline() {
      var item = function (id) {
        var n = model.all[id], li = h('li', { role: 'none' });
        var b = h('button', { 'class': 'r3-ol-item', type: 'button', 'data-id': id, 'aria-label': n.label + ', ' + (n.isExternal ? 'outside the repository' : ROLE[n.role].toLowerCase()) + (n.hasEntry ? ', entry point' : '') + (n.children.length ? ', ' + n.children.length + ' inside' : ''),
          onclick: function () { revealPart(id); } }, glyph(n.role), h('span', { text: n.label }));
        outlineItems[id] = b; li.append(b);
        if (n.children.length) {
          var o = h('button', { 'class': 'r3-ol-open', type: 'button', 'data-open': id, 'aria-expanded': 'false', onclick: function () { if (st.open.indexOf(id) >= 0) closePart(id); else revealOpen(id); } });
          outlineOpeners[id] = o; li.append(o, h('ul', null, n.children.map(item)));
        }
        return li;
      };
      var groups = model.layers.map(function (l, i) {
        var ids = model.tops.filter(function (n) { return n.layerIndex === i; }).map(function (n) { return n.id; }).concat(model.externals.filter(function (n) { return n.layerIndex === i; }).map(function (n) { return n.id; }));
        return h('li', null, h('span', { 'class': 'r3-ol-layer', text: l.label }), h('ul', null, ids.map(item)));
      });
      var linkList = h('ul', { 'class': 'r3-ol-links' }, model.edges.map(function (e) {
        return h('li', null, h('button', { 'class': 'r3-ol-link', type: 'button', 'data-link': e.id, onclick: function () { revealEdge(e); } },
          model.all[e.from].label + ' → ' + model.all[e.to].label + ' · ' + KIND[e.kind] + (e.label ? ': ' + e.label : '')));
      }));
      outlineNav.replaceChildren(h('h2', { text: 'Outline of ' + (str(model.repo.name) || 'the repository') }), h('ul', { 'class': 'r3-ol' }, groups), h('h3', { text: 'Links' }), linkList);
    }
    function revealOpen(id) { var chain = chainOf(model, id); dispatch({ type: 'open', open: st.open.concat(chain, [id]), sel: { type: 'part', id: id }, zoom: true }); }
    function renderOutlineState() {
      var selId = st.sel && st.sel.type === 'part' ? st.sel.id : null;
      Object.keys(outlineItems).forEach(function (id) { if (id === selId) outlineItems[id].setAttribute('aria-current', 'true'); else outlineItems[id].removeAttribute('aria-current'); });
      Object.keys(outlineOpeners).forEach(function (id) {
        var on = st.open.indexOf(id) >= 0, o = outlineOpeners[id];
        o.setAttribute('aria-expanded', String(on)); o.textContent = on ? 'Close' : 'Open'; o.setAttribute('aria-label', (on ? 'Close ' : 'Open ') + model.all[id].label);
      });
    }

    /* ================================================================ chrome and inspector */
    function renderChrome() {
      var repo = model.repo;
      var eyebrow = [repo.archetype, repo.revision ? 'rev ' + repo.revision : ''].filter(Boolean).join(' · ');
      brand.replaceChildren(eyebrow ? h('small', { text: eyebrow }) : null, h('h1', { text: str(repo.name) || 'Repository' }), repo.tagline ? h('p', { text: repo.tagline, title: repo.tagline }) : null);
      tourBtn.setAttribute('aria-pressed', String(!!st.tour));
      viewSeg.hidden = !camera;
      [].forEach.call(viewSeg.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === st.view)); });
      if (langSeg) [].forEach.call(langSeg.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.lang === st.lang)); });
      themeBtn.textContent = st.theme === 'dark' ? 'Light' : 'Dark';
      themeBtn.setAttribute('aria-label', 'Switch to ' + (st.theme === 'dark' ? 'light' : 'dark') + ' theme');
      flowBtn.hidden = !handle || !handle.flowing() || !motionOn();
      flowBtn.textContent = st.flowPaused ? 'Play flow' : 'Pause flow'; flowBtn.setAttribute('aria-pressed', String(st.flowPaused));
      panelBtn.setAttribute('aria-pressed', String(st.panel));
      KIND_IDS.forEach(function (k) { kindBtns[k].setAttribute('aria-pressed', String(st.kinds[k])); });
      staticBtn.hidden = V.staticTotal <= V.staticShown && !st.allStatic;
      staticBtn.textContent = st.allStatic ? 'Show the heaviest ' + TUNING.wiring.staticCap : 'Show all ' + V.staticTotal + ' imports';
      /* the scope bar: breadcrumbs from the whole map to the innermost opened part */
      var chain = scopeChain();
      scopeBar.hidden = !chain.length;
      scopeBar.replaceChildren.apply(scopeBar, chain.length ? [h('button', { 'class': 'r3-crumb', type: 'button', text: 'Whole map', 'data-scope': '', onclick: function () { dispatch({ type: 'open', open: [], sel: { type: 'part', id: chain[0] }, zoom: true }); } })].concat(
        chain.map(function (id, i) {
          var last = i === chain.length - 1;
          return h('button', { 'class': 'r3-crumb', type: 'button', text: model.all[id].label, 'data-scope': id, 'aria-current': last ? 'location' : null,
            onclick: function () { if (last) dispatch({ type: 'select', sel: { type: 'part', id: id } }); else dispatch({ type: 'open', open: st.open.filter(function (o) { return !isUnder(model, o, id); }), sel: { type: 'part', id: chain[i + 1] }, zoom: true }); } });
        })) : []);
      renderHelp();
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
        h('h3', { text: step.title }), h('p', { text: step.body }), routeList(),
        h('nav', null,
          h('button', { 'class': 'r3-btn', type: 'button', text: 'Back', disabled: i === 0, onclick: go(i - 1) }),
          h('i', { 'class': 'r3-pips' }, steps.map(function (_, k) { return h('button', { type: 'button', 'class': k === i ? 'on' : k < i ? 'done' : '', 'aria-label': 'Step ' + (k + 1), 'aria-current': k === i ? 'step' : null, onclick: go(k) }); })),
          i < steps.length - 1 ? h('button', { 'class': 'r3-btn is-on', type: 'button', text: 'Next', onclick: go(i + 1) })
            : h('button', { 'class': 'r3-btn is-on', type: 'button', text: 'Finish', onclick: function () { dispatch({ type: 'tour', tour: null }); } })),
        h('div', { 'class': 'r3-tour-foot' },
          h('button', { 'class': 'r3-frame', type: 'button', text: 'Frame this step', onclick: frameFocus }),
          h('button', { 'class': 'r3-frame r3-leave', type: 'button', text: 'Leave tour', onclick: function () { dispatch({ type: 'tour', tour: null }); } })));
    }
    /* where the step goes: its calls and data flows between the parts it lights, in the step's order, the parts
       it has just reached in the accent; each opens its evidence, and the tour waits */
    function routeList() {
      var f = focusOf(), order = stepParts(stepOf(st.tour)), max = 6;
      var ls = plan.links.filter(function (l) { return f && f.links.has(l.id) && l.kind !== 'static' && st.kinds[l.kind]; });
      if (!ls.length) return null;
      ls.sort(function (a, b) { return order.indexOf(a.from) - order.indexOf(b.from) || order.indexOf(a.to) - order.indexOf(b.to) || (a.id < b.id ? -1 : 1); });
      var name = function (id) { return h('b', { 'class': st.arrive.indexOf(id) >= 0 ? 'is-arriving' : null, text: model.all[id].label }); };
      return h('ul', { 'class': 'r3-route', 'aria-label': 'Where this step goes' }, ls.slice(0, max).map(function (l) {
        return h('li', null, h('button', { 'class': 'r3-row', type: 'button', 'data-link': l.id, title: linkTitle(l), onclick: function () { dispatch({ type: 'select', sel: { type: 'link', id: l.id } }); } },
          kindMark(l.kind, 20), h('span', null, name(l.from), ' → ', name(l.to))));
      }).concat(ls.length > max ? [h('li', { 'class': 'r3-small', text: '+ ' + (ls.length - max) + ' more' })] : []));
    }
    /* a tour waiting while the user looks at something: one click (or Esc) goes back to its step */
    function pausedCard() {
      var tour = model.tours[st.paused.t], step = tour.steps[st.paused.s];
      return h('div', { 'class': 'r3-tour is-paused', role: 'region', 'aria-label': 'Guided tour, paused' },
        h('small', { text: tour.title + ' · ' + (st.paused.s + 1) + ' / ' + tour.steps.length + ' · paused' }),
        h('b', { 'class': 'r3-tour-title', text: step.title }),
        h('div', { 'class': 'r3-tour-foot' },
          h('button', { 'class': 'r3-btn is-on r3-resume', type: 'button', text: '← Back to the tour', onclick: function () { dispatch({ type: 'tour', tour: st.paused }); } }),
          h('button', { 'class': 'r3-frame r3-leave', type: 'button', text: 'Leave tour', onclick: function () { dispatch({ type: 'tour', tour: null }); } })));
    }
    function back() { return h('button', { 'class': 'r3-back', type: 'button', text: '← ' + (str(model.repo.name) || 'Repository') + ' overview', onclick: function () { dispatch({ type: 'select', sel: null }); } }); }
    /* the back button at the top of the inspector while a part is open: out to the scope around it */
    function scopeBack() {
      var last = st.open[st.open.length - 1]; if (!last) return null;
      var par = model.all[last].parent;
      return h('button', { 'class': 'r3-scopeback', type: 'button', text: '← Back to ' + (par ? model.all[par].label : 'the whole map'), 'aria-label': 'Close ' + model.all[last].label + ' and go back to ' + (par ? model.all[par].label : 'the whole map'), onclick: closeInnermost });
    }
    function renderInspector() {
      var kids = [], repo = model.repo, sel = st.sel;
      if (st.paused) kids.push(pausedCard());
      /* a tour's own scope is left with the tour, not part by part */
      if (st.open.length && !st.tour && !(st.paused && st.open.join(',') === tourScope(st.paused.t).join(','))) kids.push(scopeBack());
      if (st.tour) kids.push(tourCard());
      if (sel && sel.type === 'part') kids = kids.concat(partView(model.all[sel.id]));
      else if (sel && sel.type === 'link') kids = kids.concat(linkView(V.byId[sel.id]));
      else if (sel && sel.type === 'bus') kids = kids.concat(busView(plan.busById[sel.id]));
      else {
        var rs = repo.stats, langs = rs ? arr(rs.languages) : [];
        /* the tagline already stands under the name at the top left: the overview leads with the purpose */
        kids.push(section(null, h('div', { 'class': 'r3-eyebrow', text: 'Overview' }), h('h2', { text: str(repo.name) || 'Repository' }), repo.purpose ? h('p', { text: repo.purpose }) : repo.tagline ? h('p', { text: repo.tagline }) : null));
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
      /* a row's note gives way to the name beside it: cut short, with the whole of it on hover */
      [].forEach.call(inspector.querySelectorAll('.r3-row em'), function (e) { e.title = e.textContent; });
      inspector.scrollTop = 0;
    }
    function partView(n) {
      var out = [], inc = [], kids = [], layer = model.layers[n.layerIndex], q = plan.parts[n.id];
      plan.links.forEach(function (l) { if (l.from === n.id) out.push(l); else if (l.to === n.id) inc.push(l); });
      var where = chainOf(model, n.id).map(function (c) { return model.all[c].label; }).join(' › ');
      kids.push(back(), section(null,
        h('div', { 'class': 'r3-eyebrow' }, h('span', { 'class': 'r3-chip' }, glyph(n.role), ROLE[n.role]), n.isExternal ? 'Outside the repository' : layer.label + ' layer' + (where ? ' · in ' + where : '')),
        h('h2', { text: n.label }), n.summary ? h('p', { text: n.summary }) : null,
        n.roleInferred ? h('p', { 'class': 'r3-small', text: 'Role inferred from paths; not yet reviewed.' }) : null,
        n.location ? h('p', { 'class': 'r3-small', text: n.location }) : null));
      var acts = [];
      if (n.children.length && q) acts.push(h('button', { 'class': 'r3-btn r3-openbtn', type: 'button', text: q.open ? 'Close ' + n.label : 'Open ' + n.label + ' (' + n.children.length + ' inside)', 'aria-pressed': String(!!q.open),
        onclick: function () { if (q.open) closePart(n.id); else openPart(n.id); } }));
      [['up', 'Trace upstream'], ['down', 'Trace downstream']].forEach(function (t) {
        var on = !!(st.trace && st.trace.id === n.id && st.trace.dir === t[0]);
        acts.push(h('button', { 'class': 'r3-btn r3-trace', type: 'button', 'data-dir': t[0], text: t[1], 'aria-pressed': String(on), onclick: function () { dispatch({ type: 'trace', trace: on ? null : { id: n.id, dir: t[0] } }); renderInspector(); } }));
      });
      kids.push(h('div', { 'class': 'r3-actions' }, acts));
      if (st.trace && st.trace.id === n.id) {
        var tr = traceOf(n.id, st.trace.dir), others = Array.from(tr.parts).filter(function (id) { return id !== n.id; });
        kids.push(section(st.trace.dir === 'up' ? 'Upstream: what reaches it (' + others.length + ')' : 'Downstream: what it reaches (' + others.length + ')',
          others.length ? h('ul', { 'class': 'r3-list' }, others.map(function (id) { return h('li', null, h('button', { 'class': 'r3-row', type: 'button', onclick: function () { dispatch({ type: 'select', sel: { type: 'part', id: id } }); } }, glyph(model.all[id].role), h('span', { text: model.all[id].label }), h('em', { text: model.all[id].isExternal ? 'outside' : model.layers[model.all[id].layerIndex].label }))); }))
            : h('p', { 'class': 'r3-small', text: 'Nothing, among the links shown.' })));
      }
      var cells = [];
      if (n.stats) cells.push([fmt(n.stats.files), 'files'], [fmt(n.stats.lines), 'lines']);
      cells.push([String(out.length + inc.length), 'links']);
      kids.push(stats(cells));
      if (n.hasEntry) kids.push(h('div', { 'class': 'r3-flag' }, h('i', { 'class': 'r3-entry-dot', 'aria-hidden': 'true' }), 'Entry point: start reading here'));
      if (n.responsibilities.length) kids.push(section('Responsibilities', h('ul', { 'class': 'r3-bullets' }, n.responsibilities.map(function (t) { return h('li', { text: t }); }))));
      if (n.children.length) kids.push(section('Inside (' + n.children.length + ')', h('ul', { 'class': 'r3-list' }, n.children.map(function (id) {
        var c = model.all[id];
        return h('li', null, h('button', { 'class': 'r3-row', type: 'button', onclick: function () { revealPart(id); } }, glyph(c.role), h('span', { text: c.label }), h('em', { text: c.children.length ? c.children.length + ' inside' : ROLE[c.role] })));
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
      var trayName = function (i) { var t = plan.trays[i]; return model.layers[t.layerIndex].label + (t.shelves > 1 ? ' (shelf ' + (t.shelf + 1) + ')' : ''); };
      var up = trayName(b.upperIndex), lo = trayName(b.lowerIndex), same = b.upperIndex === b.lowerIndex;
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
      var busy = false, moved = false, arrived = false;
      if (morph) { arrived = stepMorph(now); moved = true; }
      if (glide) { stepGlide(now); moved = true; }
      if (controls && controls.update()) moved = true;
      if (flatMoved) { flatMoved = false; moved = true; }
      if (moved) { markMoved(); LM.moveFrames++; } else if (moving && now - lastMove > 0) moving = false;
      busy = handle.tick(dt, { flow: flowOn(), instant: !motionOn() }) || busy;
      if (busy || moved || needsRender) {
        needsRender = false;
        if (renderer) { if (morph && morph.old) renderDissolve(morph.k); else renderer.render(scene, camera); counters.drawCalls = renderer.info.render.calls; }
        counters.renders++;
        placeLabels(moved);
      } else counters.framesWhileIdle++;
      if (arrived) finishMorph();
      if (settlePending) {
        var wait = lastMove + LB.settle - now;
        if (glide || moved) { /* wait for rest */ } else if (wait <= 0) { settle(); if (renderer) { renderer.render(scene, camera); counters.drawCalls = renderer.info.render.calls; } if (userMoved && camera) rememberView(); }
        else if (!settleTimer) settleTimer = setTimeout(function () { settleTimer = 0; wake(); }, wait + 1);
      }
      if (busy || moved || glide) wake(); else last = 0;
    }
    function rememberView() {
      var cv = currentView(), az = String(Math.round(cv.az)), el = String(Math.round(cv.el));
      if (urlView.az !== az || urlView.el !== el) { urlView = { az: az, el: el }; writeURL(); }
    }

    /* ================================================================ size */
    function sizeView() {
      var W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return;
      if (renderer) {
        renderer.setSize(W, H, false);
        var aspect = W / H; camera.left = -aspect; camera.right = aspect; camera.top = 1; camera.bottom = -1; camera.updateProjectionMatrix();
      } else flatSvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      handle.resize(W, H);
      if (!camera) applyView(flat);
    }
    var sized = false;
    new ResizeObserver(function () {
      sizeView();
      if (!sized) return;
      if (st.tour) tourView(false);
      else if (!userMoved && !zoomStack.length) setCamera(fitAll(), false); else { needsRender = true; settlePending = true; wake(); }
    }).observe(stage);

    /* ================================================================ start */
    app.classList.toggle('is-panel-hidden', !st.panel);
    app.style.setProperty('--r3-glide', CAM.glide + 'ms');
    makeLabels(); makeOutline(); renderChrome(); renderInspector(); renderOutlineState();
    sizeView(); sized = true; handle.setFocus(null, true); setCamera(fitAll(), false);
    applyParams(P, true);
    st.ready = true; wake();

    /* ================================================================ QA hooks: read-only, and reading never changes state */
    var r4 = function (x) { return Math.round(x * 1e4) / 1e4; };
    var round = function (p) { return p.map(r4); };
    /* a shape for a hook: lengths to 1e-4, angles to 1e-6 */
    var roundShape = function (sh) { var o = {}; Object.keys(sh).forEach(function (k) { o[k] = typeof sh[k] !== 'number' ? sh[k] : k === 'a0' || k === 'a1' ? Math.round(sh[k] * 1e6) / 1e6 : r4(sh[k]); }); return o; };
    var boxOfPart = function (q) { return { x0: r4(q.base.x0), x1: r4(q.base.x1), y0: r4(q.base.y0), y1: r4(q.open ? q.base.y1 : q.top), z0: r4(q.base.z0), z1: r4(q.base.z1) }; };
    function seating() {
      return Object.keys(plan.parts).map(function (id) {
        var q = plan.parts[id], tr = plan.trays[q.tray], above = q.tray > 0 ? plan.trays[q.tray - 1] : null;
        var ceilingY = above ? lowestUnder(above) : null;
        var b = q.base, e = tr.extent, fp = q.foot || boxShape(b);
        var enclosed = !q.isExternal && within(tr.floorShape || boxShape(tr.well), fp);
        var par = q.parent ? plan.parts[q.parent] : null, inWell = !par || within(par.wellShape || boxShape(par.well), fp);
        var outside = q.isExternal && (tr.slab ? apart(tr.slab, fp) : b.x0 > e.x1);
        var headroom = ceilingY == null ? null : ceilingY - q.top;
        var foot = q.isExternal ? q.floor : b.y0;
        return { id: id, layer: q.layer, tray: q.trayId, parent: q.parent, open: q.open, depth: q.depth, scale: r4(q.scale), x: r4(q.x), z: r4(q.z), surfaceY: r4(q.floor), footY: r4(foot), topY: r4(q.top), ceilingY: ceilingY == null ? null : r4(ceilingY),
          gap: r4(tr.gap), headroom: headroom == null ? null : r4(headroom), enclosed: enclosed, inWell: inWell, outside: outside, isExternal: q.isExternal,
          box: boxOfPart(q), tab: q.tab ? { x0: r4(q.tab.x0), x1: r4(q.tab.x1), y0: r4(q.tab.y0), y1: r4(q.top), z0: r4(q.tab.z0), z1: r4(q.tab.z1) } : null,
          foot: q.foot ? roundShape(q.foot) : null, solids: q.solids ? q.solids.map(roundShape) : null,
          ok: Math.abs(q.floor - foot) < 1e-6 && (headroom == null || headroom > 0) && (q.isExternal ? outside : enclosed && inWell) };
      });
    }
    function lowestUnder(tr) { /* the underside of a tray and the wiring that hangs under it */
      var y = tr.extent.y0;
      plan.runs.forEach(function (r) { if (r.type === 'rail' && r.tray === tr.index) y = Math.min(y, r.pts[0][1] - r.radius); });
      plan.joints.forEach(function (j) { if (j.where !== 'leave' && Math.abs(j.at[1] - y) < 1 && j.at[1] < tr.extent.y0) y = Math.min(y, j.at[1] - j.radius); });
      return y;
    }
    /* every solid a link must clear: the style's own description of them, or boxes from the plan */
    function solidsOf() {
      var out = [];
      Object.keys(plan.parts).forEach(function (id) {
        var q = plan.parts[id], b = q.base;
        if (q.solids) { q.solids.forEach(function (sol, i) { out.push({ id: id + '#' + i, s: sol }); }); return; }
        out.push({ id: id, s: { kind: 'box', x0: b.x0, y0: b.y0, z0: b.z0, x1: b.x1, y1: q.open ? b.y1 : q.top, z1: b.z1 } });
        if (q.tab) out.push({ id: id + '#tab', s: { kind: 'box', x0: q.tab.x0, y0: q.tab.y0, z0: q.tab.z0, x1: q.tab.x1, y1: q.top, z1: q.tab.z1 } });
      });
      return out;
    }
    function links() {
      var solids = solidsOf();
      return plan.links.map(function (l) {
        var route = l.route || [], clears = true, axis = true;
        for (var i = 1; i < route.length; i++) {
          var a = route[i - 1], c = route[i], moved = axesMoved(plan.frame, a, c, 1e-6);
          /* a step moves along one axis; only a tap's quarter turn moves along two, and never sideways */
          if (moved.length > 1 && moved.indexOf(0) >= 0) axis = false;
          solids.forEach(function (sd) { if (segHitsSolid(a, c, sd.s)) clears = false; });
        }
        return { id: l.id, kind: l.kind, from: l.from, to: l.to, members: V.byId[l.id].members.map(function (k) { return model.edges[k].id; }),
          direct: l.direct, bus: l.bus, lane: l.lane, route: route.map(round), clearsParts: clears, onAxis: axis };
      });
    }
    function wiring() {
      return {
        buses: plan.buses.map(function (b) { return { id: b.id, upper: b.upper, lower: b.lower, kind: b.kind, slot: b.slot, z: r4(b.z), radius: b.radius == null ? null : r4(b.radius), links: b.links.slice(), taps: b.taps.map(function (t) { return { part: t.part, x: r4(t.x), links: t.links.slice(), into: t.into.slice() }; }), riser: b.riser ? { x: r4(b.riser.x), y0: r4(b.riser.y0), y1: r4(b.riser.y1), z: r4(b.riser.z) } : null }; }),
        lengths: plan.runs.length, direct: plan.links.filter(function (l) { return l.direct; }).length,
        lit: handle ? handle.lit() : [],
        runs: plan.runs.map(function (r) { return { id: r.id, type: r.type, kind: r.kind, bus: r.bus, part: r.part, members: r.members.slice(), radius: r4(r.radius), pts: r.pts.map(round) }; }),
        staticShown: V.staticShown, staticTotal: V.staticTotal, kinds: Object.assign({}, st.kinds)
      };
    }
    function labelMetrics() {
      var items = Object.keys(labels).map(function (id) {
        var r = labels[id];
        return { id: id, visible: !r.hidden, why: r.hidden ? r.why || null : null, dim: r.el.classList.contains('is-dim'), slot: r.slot, leader: !r.hidden && r.slot !== 0, scale: labelQ,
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
        return { id: tr.id, index: tr.index, layer: tr.layer, shelf: tr.shelf, shelves: tr.shelves, floor: r4(tr.floor), gap: r4(tr.gap), extent: tr.extent, well: tr.well,
          slab: tr.slab ? roundShape(tr.slab) : null, floorShape: tr.floorShape ? roundShape(tr.floorShape) : null,
          rails: tr.rails.slice(), parts: tr.parts.slice(), externals: tr.externals.slice(), probe: probe };
      });
    }
    function state() {
      var step = st.tour ? stepOf(st.tour) : null;
      return { ready: st.ready, theme: st.theme, lang: st.lang, langs: model.langs.slice(), motion: motionOn(), flow: flowOn(), flowPaused: st.flowPaused, webgl: st.webgl, renderer: mode,
        selection: st.sel ? { type: st.sel.type, id: st.sel.id } : null, hover: st.hover ? { type: st.hover.type, id: st.hover.id } : null,
        tour: st.tour ? { index: st.tour.t, step: st.tour.s, title: model.tours[st.tour.t].title, focus: step.focus.slice(), parts: stepParts(step), arrive: st.arrive.slice(), scope: tourScope(st.tour.t) } : null,
        paused: st.paused ? { index: st.paused.t, step: st.paused.s } : null,
        focus: (function () { var f = focusOf(); return f ? { parts: Array.from(f.parts).sort(), links: Array.from(f.links).sort() } : null; })(),
        open: st.open.slice(), scope: scopeChain(), trace: st.trace ? { id: st.trace.id, dir: st.trace.dir } : null, kinds: Object.assign({}, st.kinds),
        help: st.help, search: { query: search.q, results: search.results.map(function (r) { return r.id; }) },
        panel: st.panel, allStatic: st.allStatic, view: st.view, hash: location.hash, parts: Object.keys(plan.parts).length, links: plan.links.length, morphing: !!morph };
    }
    function cameraState() {
      var v = currentView();
      if (!camera) return { projection: style.camera.flat.projection, available: true, zoom: r4(v.s), target: [r4(v.cx), r4(v.cy)], view: 'flat', gliding: !!glide, userMoved: userMoved, fitZoom: r4(fitFlat().s), labelScale: labelQ };
      return { projection: style.camera.projection, available: true, az: r4(v.az), el: r4(v.el), zoom: r4(v.zoom), target: round(v.target), view: st.view, gliding: !!glide, userMoved: userMoved,
        fitZoom: r4(fitView(viewAngles()).zoom), labelScale: labelQ };
    }
    /* the outline as it stands in the page: its tree, and the order keyboard focus walks it */
    function outline() {
      var tree = function (li) {
        var b = li.querySelector(':scope > .r3-ol-item'), sub = li.querySelector(':scope > ul');
        return { id: b.dataset.id, label: model.all[b.dataset.id].label, role: model.all[b.dataset.id].role, current: b.getAttribute('aria-current') === 'true',
          open: li.querySelector(':scope > .r3-ol-open') ? li.querySelector(':scope > .r3-ol-open').getAttribute('aria-expanded') === 'true' : null,
          children: sub ? [].map.call(sub.children, tree) : [] };
      };
      var layers = [].map.call(outlineNav.querySelectorAll('.r3-ol > li'), function (li, i) {
        var items = [].map.call(li.querySelectorAll(':scope > ul > li'), tree);
        return { id: model.layers[i].id, label: model.layers[i].label, parts: items.filter(function (x) { return !model.all[x.id].isExternal; }), externals: items.filter(function (x) { return model.all[x.id].isExternal; }).map(function (x) { return x.id; }) };
      });
      var linksOut = [].map.call(outlineNav.querySelectorAll('.r3-ol-link'), function (b) { return b.dataset.link; });
      var order = [].filter.call(outlineNav.querySelectorAll('button'), function (b) { return b.tabIndex >= 0; }).map(function (b) { return b.dataset.id ? 'part:' + b.dataset.id : b.dataset.open ? 'open:' + b.dataset.open : 'link:' + b.dataset.link; });
      return { layers: layers, links: linksOut, order: order };
    }
    function scope() {
      return { open: st.open.slice(), chain: scopeChain(), crumbs: [].map.call(scopeBar.querySelectorAll('.r3-crumb'), function (b) { return b.dataset.scope; }),
        wells: plan.open.map(function (id) {
          var q = plan.parts[id];
          return { id: id, tray: q.trayId, parent: q.parent, well: { x0: r4(q.well.x0), x1: r4(q.well.x1), z0: r4(q.well.z0), z1: r4(q.well.z1) },
            tab: { x0: r4(q.tab.x0), x1: r4(q.tab.x1), z0: r4(q.tab.z0), z1: r4(q.tab.z1) }, shape: q.wellShape ? roundShape(q.wellShape) : null,
            children: Object.keys(plan.parts).filter(function (k) { return plan.parts[k].parent === id; }).sort(function (a, b) { return plan.parts[a].x - plan.parts[b].x; }) };
        }),
        accents: handle.accents(), markers: handle.markers(), back: Object.keys(backs) };
    }
    var hooks = {
      seating: seating, links: links, wiring: wiring, labelMetrics: labelMetrics, trays: trays, outline: outline, state: state, cameraState: cameraState, scope: scope,
      frame: function () { var f = plan.frame || {}; return { kind: f.kind || 'cartesian', x: r4(f.x || 0), z: r4(f.z || 0) }; },
      captions: function () { return plan.captions.map(function (c) { return { layer: c.layer, trays: c.trays.slice(), bracket: !!c.bracket }; }); },
      cameraWrites: function () { return cameraWrites; },
      pickAt: function (x, y) { var hit = pickAt(x, y); return !hit ? null : hit.type === 'part' ? { type: 'part', id: hit.id } : { type: 'run', id: hit.run.id, members: hit.run.members.slice(), bus: hit.run.bus }; },
      project: function (p) { var o = project(p, [0, 0, 0]); return [r4(o[0]), r4(o[1])]; },
      runPath: function (id) { if (!handle.runElement) return null; var e = handle.runElement(id); return e ? { d: e.getAttribute('d'), on: e.classList.contains('is-on'), off: e.classList.contains('is-off') } : null; },
      counters: function () { return { sceneBuilds: counters.sceneBuilds, framesWhileIdle: counters.framesWhileIdle, drawCalls: counters.drawCalls, frames: counters.frames, renders: counters.renders, morphs: counters.morphs }; },
      tuning: function () { return JSON.parse(JSON.stringify(TUNING)); },
      tokens: function () { return JSON.parse(JSON.stringify(style.tokens)); },
      footprints: function () {
        var o = {}; style.roles.forEach(function (r) { o[r] = { measured: THREE ? style.measure(r) : null, table: style.measureFallback(r) }; }); return o;
      }
    };
    Object.defineProperty(window, '__r3d', { value: Object.freeze(hooks), writable: false, configurable: false, enumerable: false });
  }
})();
