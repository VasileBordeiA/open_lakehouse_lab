/*
 * Slide 14, a table is a tree of files: the deck's waterline tree. One step per layer, top down,
 * in the order an engine reads the table:
 *   catalog        above the water: the catalog holds db.orders and its current-metadata pointer
 *   metadata       v1.metadata.json appears where the pointer lands, holding snapshot S0 (current)
 *   manifest-list  S0 points to its manifest list
 *   manifests      the manifest list points to two manifests
 *   data-files     each manifest lists three Parquet data files
 *   commit         a second commit, written bottom up in buoy (new data files, a new manifest, a
 *                  manifest list that reuses the two old manifests, v2.metadata.json with S0 and
 *                  S1); then the catalog pointer swings from v1 to v2 and S1 becomes current.
 *                  The old tree stays: it is the table's history.
 * Everything is drawn from the geometry table G, so moving a layer keeps the pointers attached.
 */
(function () {
  var STEPS = ['catalog', 'metadata', 'manifest-list', 'manifests', 'data-files', 'commit'];

  // Geometry, in stage px. Rows are layers (tops); x values are centres.
  var G = {
    labelX: 120,
    cat: { top: 196, w: 280, h: 150 },              // cylinder; its centre x sits between v1 and v2
    meta: { top: 462, w: 290, h: 126, snap: 52, snapGap: 14 },
    list: { top: 636, w: 56, h: 71 },
    man: { top: 800, w: 56, h: 71 },
    data: { top: 932, w: 48, h: 61, pitch: 68 },
    v1: { snaps: [860], list: 860, mans: [700, 1020] },          // the first commit
    v2: { snaps: [1494, 1560], list: 1560, man: 1560 }           // the second commit
  };

  Deck.register('waterline-tree', {
    steps: STEPS,
    auto: { delay: 1.6, hold: 1.4, replay: 7 },   // plays by itself; see engine.js

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }

      var labels = one('.wt-labels'), nodes = one('.wt-nodes'), lines = one('.wt-lines'), dots = one('.wt-dots');
      var M = G.meta, L = G.list, N = G.man, D = G.data;
      var v1x = G.v1.snaps[0];
      var v2x = (G.v2.snaps[0] + G.v2.snaps[1]) / 2;
      var catX = (v1x + v2x) / 2;                          // halfway: the pointer swings symmetrically
      var snapCy = M.top + 56 + M.snap / 2;               // snapshot row inside a metadata file
      var listBottom = L.top + L.h, manBottom = N.top + N.h;
      var LAND = 12;                                       // second pointer into a node lands beside the first

      function point(x, y) { return { x: x, y: y }; }
      function pointer(a, b, cls) {
        var p = Kit.pointer(lines, a, b, cls);
        dots.appendChild(p.dot);                           // dots paint over every line and glyph
        return p;
      }
      // A layer's name with one line under it saying what that layer holds.
      // HTML, not SVG text, so the deck's overflow audit measures it correctly.
      function label(text, what, cy) {
        var d = document.createElement('div');
        d.className = 'wt-layer at';
        d.style.left = G.labelX + 'px';
        d.style.top = (cy - 32) + 'px';
        var name = document.createElement('p'), line = document.createElement('p');
        name.className = 'wt-layer-name';
        name.textContent = text;
        line.className = 'open-note';
        line.textContent = what;
        d.appendChild(name);
        d.appendChild(line);
        el.insertBefore(d, one('.notes'));
        return d;
      }
      // A metadata file holding snapshot nodes; returns { g, ring (of the last node) }.
      function metaFile(cx, name, snaps, cls) {
        var g = Kit.svg(nodes, 'g', { 'class': 'wt-meta' });
        Kit.page(g, cx - M.w / 2, M.top, M.w, M.h, cls);
        Kit.svg(g, 'text', { 'class': 'd-label mono is-middle', x: cx, y: M.top + 38 }, name);
        var last = null;
        snaps.forEach(function (s) { last = Kit.snap(g, s.x, snapCy, s.label, { size: M.snap, cls: s.cls || '' }); });
        return { g: g, ring: last.ring };
      }
      function files(cx, cls) {
        return [-1, 0, 1].map(function (k) {
          return Kit.use(nodes, 'g-file', cx + k * D.pitch - D.w / 2, D.top, D.w, D.h, cls);
        });
      }
      function fileTargets(cx) { return [-1, 0, 1].map(function (k) { return cx + k * D.pitch; }); }

      // ---- Layer labels on the margin.
      var lab = {
        catalog: label('catalog', 'points to the current metadata file', G.cat.top + G.cat.h / 2 + 44),
        metadata: label('metadata file', 'schema, partitioning, snapshots', M.top + M.h / 2),
        list: label('manifest list', 'one per snapshot (a table version)', L.top + L.h / 2),
        mans: label('manifests', 'list the data files, with stats', N.top + N.h / 2),
        data: label('data files', 'plain Parquet', D.top + D.h / 2)
      };

      // ---- First commit: catalog, v1 metadata file, its manifest list, two manifests, six files.
      var cat = Kit.svg(nodes, 'g', { 'class': 'wt-catalog' });
      Kit.use(cat, 'g-catalog', catX - G.cat.w / 2, G.cat.top, G.cat.w, G.cat.h, 'catalog');
      Kit.svg(cat, 'text', { 'class': 'd-label is-big mono is-middle', x: catX, y: G.cat.top + 88 }, 'db.orders');
      Kit.svg(cat, 'text', { 'class': 'd-label is-quiet is-middle', x: catX, y: G.cat.top + 120 }, 'current metadata');
      var catBottom = G.cat.top + G.cat.h * 94 / 96;      // lowest point of the cylinder's bottom arc

      var v1 = metaFile(v1x, 'v1.metadata.json', [{ x: v1x, label: 'S0' }]);
      var list1 = Kit.use(nodes, 'g-meta', G.v1.list - L.w / 2, L.top, L.w, L.h, 'file is-meta');
      var mans1 = G.v1.mans.map(function (x) { return Kit.use(nodes, 'g-meta', x - N.w / 2, N.top, N.w, N.h, 'file is-meta'); });
      var files1 = files(G.v1.mans[0]).concat(files(G.v1.mans[1]));

      // The catalog pointer: drawn to v1, later re-shaped (same command shape) to land on v2.
      var toV1 = Kit.curve(point(catX, catBottom), point(v1x, M.top));
      var toV2 = Kit.curve(point(catX, catBottom), point(v2x, M.top));
      var catPtr = pointer(point(catX, catBottom), point(v1x, M.top));
      var p1List = pointer(point(v1x, snapCy + M.snap / 2), point(G.v1.list, L.top));
      var p1Mans = G.v1.mans.map(function (x) { return pointer(point(G.v1.list, listBottom), point(x, N.top)); });
      var p1Files = [];
      G.v1.mans.forEach(function (mx) {
        fileTargets(mx).forEach(function (fx) { p1Files.push(pointer(point(mx, manBottom), point(fx, D.top))); });
      });

      // ---- Second commit (buoy: new), written bottom up.
      var files2 = files(G.v2.man, 'file is-new');
      var man2 = Kit.use(nodes, 'g-meta', G.v2.man - N.w / 2, N.top, N.w, N.h, 'file is-meta is-new');
      var list2 = Kit.use(nodes, 'g-meta', G.v2.list - L.w / 2, L.top, L.w, L.h, 'file is-meta is-new');
      var v2 = metaFile(v2x, 'v2.metadata.json',
        [{ x: G.v2.snaps[0], label: 'S0' }, { x: G.v2.snaps[1], label: 'S1', cls: 'is-new' }], 'is-new');
      var p2Files = fileTargets(G.v2.man).map(function (fx) {
        return pointer(point(G.v2.man, manBottom), point(fx, D.top), 'is-change');
      });
      // The new manifest list reuses the two old manifests and adds the new one.
      var p2Mans = G.v1.mans.map(function (x) {
        return pointer(point(G.v2.list, listBottom), point(x + LAND, N.top), 'is-change');
      }).concat([pointer(point(G.v2.list, listBottom), point(G.v2.man, N.top), 'is-change')]);
      // v2 still knows S0 (it points to the old manifest list); S1 points to the new one.
      var p2Lists = [
        pointer(point(G.v2.snaps[0], snapCy + M.snap / 2), point(G.v1.list + LAND, L.top), 'is-change'),
        pointer(point(G.v2.snaps[1], snapCy + M.snap / 2), point(G.v2.list, L.top), 'is-change')
      ];

      // The catalog pointer's dash must cover both of its shapes.
      var catLen = Math.max(Kit.length(catPtr.line), (function () {
        catPtr.line.setAttribute('d', toV2);
        var n = Kit.length(catPtr.line);
        catPtr.line.setAttribute('d', toV1);
        return n;
      })()) + 2;
      catPtr.line.style.strokeDasharray = catLen + ' ' + catLen;

      function strokes(list) { return list.map(function (p) { return p.line; }); }
      function heads(list) { return list.map(function (p) { return p.dot; }); }

      var tl = gsap.timeline({ paused: true });

      // 1. The catalog: one entry, db.orders, and a pointer to its current metadata file.
      Kit.enter(tl, cat);
      Kit.fade(tl, lab.catalog, {}, '<0.1');
      tl.fromTo(catPtr.line, { opacity: 0 }, { opacity: 1, duration: 0.01, ease: 'none' }, '-=0.1');
      tl.fromTo(catPtr.line, { strokeDashoffset: catLen }, { strokeDashoffset: 0, duration: 0.6, ease: 'power1.inOut' }, '<');
      Kit.fade(tl, catPtr.dot, { duration: 0.2 }, '-=0.1');
      tl.addLabel('catalog');

      // 2. The metadata file: schema, partitioning and snapshots; S0 is the current snapshot.
      Kit.enter(tl, v1.g, { y: 12 });
      Kit.fade(tl, lab.metadata, {}, '<0.1');
      Kit.fade(tl, v1.ring, { duration: 0.3 }, '-=0.15');
      tl.addLabel('metadata');

      // 3. The manifest list of snapshot S0.
      Kit.draw(tl, p1List.line, { duration: 0.35 });
      Kit.fade(tl, p1List.dot, { duration: 0.2 }, '-=0.05');
      Kit.enter(tl, list1, { y: 12 }, '<');
      Kit.fade(tl, lab.list, {}, '<0.1');
      tl.addLabel('manifest-list');

      // 4. The manifests it names.
      Kit.draw(tl, strokes(p1Mans), { duration: 0.4, stagger: 0.06 });
      Kit.fade(tl, heads(p1Mans), { duration: 0.2, stagger: 0.06 }, '-=0.1');
      Kit.enter(tl, mans1, { y: 12, stagger: 0.06 }, '<');
      Kit.fade(tl, lab.mans, {}, '<0.1');
      tl.addLabel('manifests');

      // 5. The Parquet data files each manifest lists.
      Kit.draw(tl, strokes(p1Files), { duration: 0.35, stagger: 0.04 });
      Kit.fade(tl, heads(p1Files), { duration: 0.2, stagger: 0.04 }, '-=0.25');
      Kit.enter(tl, files1, { y: 12, stagger: 0.05, duration: 0.4 }, '<');
      Kit.fade(tl, lab.data, {}, '<0.1');
      tl.addLabel('data-files');

      // 6. A second commit, bottom up: data files, manifest, manifest list, metadata file...
      Kit.enter(tl, files2, { y: 16, stagger: 0.07, duration: 0.4 });
      Kit.enter(tl, man2, { y: 12, duration: 0.35 }, '-=0.15');
      Kit.draw(tl, strokes(p2Files), { duration: 0.3, stagger: 0.04 }, '<0.1');
      Kit.fade(tl, heads(p2Files), { duration: 0.15, stagger: 0.04 }, '-=0.15');
      Kit.enter(tl, list2, { y: 12, duration: 0.35 }, '-=0.05');
      Kit.draw(tl, strokes(p2Mans), { duration: 0.45, stagger: 0.06 }, '<0.1');
      Kit.fade(tl, heads(p2Mans), { duration: 0.15, stagger: 0.06 }, '-=0.15');
      Kit.enter(tl, v2.g, { y: 12, duration: 0.4 }, '-=0.05');
      Kit.draw(tl, strokes(p2Lists), { duration: 0.4, stagger: 0.06 }, '<0.15');
      Kit.fade(tl, heads(p2Lists), { duration: 0.15, stagger: 0.06 }, '-=0.15');
      // ...and only then the commit itself: the catalog pointer turns buoy (it is changing), swings
      // to v2, and the current snapshot is now S1. The colour changes first and quickly, so the
      // swing itself stays in palette colours.
      tl.addLabel('swing', '+=0.15');
      tl.fromTo(catPtr.line, { stroke: token('--current') },
        { stroke: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'swing');
      tl.fromTo(catPtr.dot, { fill: token('--current') },
        { fill: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'swing');
      tl.fromTo(catPtr.line, { attr: { d: toV1 } },
        { attr: { d: toV2 }, duration: 0.7, ease: 'power1.inOut', immediateRender: false }, 'swing+=0.15');
      tl.fromTo(catPtr.dot, { attr: { cx: v1x } },
        { attr: { cx: v2x }, duration: 0.7, ease: 'power1.inOut', immediateRender: false }, 'swing+=0.15');
      tl.to(v1.ring, { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut' }, 'swing+=0.35');
      Kit.fade(tl, v2.ring, { duration: 0.3 }, 'swing+=0.65');
      tl.addLabel('commit');
      return tl;
    }
  });
})();
