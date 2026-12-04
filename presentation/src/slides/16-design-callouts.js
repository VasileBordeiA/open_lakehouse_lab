/*
 * Slide 16, what the design buys you. A compact version of slide 14's tree (same layers, same
 * heights) is there from the start; each step lands one callout on its layer:
 *   pointer     the catalog keeps one pointer per table
 *   snapshots   the metadata file holds the snapshots: snapshot isolation
 *   partitions  the manifest list summarises each manifest's partitions: a query skips the
 *               manifest that can't match (the right one; it and its files go quiet)
 *   stats       manifests keep column stats per file: the query skips one more file unopened
 *   parquet     underneath, plain Parquet files
 * The callouts sit in the left column, where slide 14 names its layers, and the tree on the right.
 * Leaders run level from a shared column after the callouts to the left edge of each layer; the
 * callouts are placed in index.html so that each name sits at its layer's height.
 */
(function () {
  var STEPS = ['pointer', 'snapshots', 'partitions', 'stats', 'parquet'];

  var G = {
    x: 1300,                                          // centre of the catalog and the metadata file
    cat: { top: 196, w: 280, h: 150 },
    meta: { top: 462, w: 290, h: 126, snap: 52, snaps: [1234, 1300, 1366] },
    list: { top: 636, w: 56, h: 71, x: 1366 },         // under S2, the current snapshot
    man: { top: 800, w: 56, h: 71, xs: [1246, 1486] },
    data: { top: 932, w: 48, h: 61, pitch: 68 },
    leaderGap: 48,                                     // between the longest callout and the leaders
    skipped: 0.28                                      // opacity of what a query skips
  };

  Deck.register('design-callouts', {
    steps: STEPS,
    auto: { delay: 1.4, hold: 2.2 },   // plays by itself; see engine.js

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var nodes = one('.dc-nodes'), lines = one('.dc-lines'), dots = one('.dc-dots'), leaders = one('.dc-leaders');
      var M = G.meta, L = G.list, N = G.man, D = G.data;
      var snapCy = M.top + 56 + M.snap / 2;
      function point(x, y) { return { x: x, y: y }; }
      function pointer(a, b) {
        var p = Kit.pointer(lines, a, b);
        dots.appendChild(p.dot);
        return p;
      }

      // ---- The compact tree: one snapshot's path from the catalog to its files.
      var catBottom = G.cat.top + G.cat.h * 94 / 96;
      Kit.use(nodes, 'g-catalog', G.x - G.cat.w / 2, G.cat.top, G.cat.w, G.cat.h, 'catalog');
      Kit.svg(nodes, 'text', { 'class': 'd-label is-big mono is-middle', x: G.x, y: G.cat.top + 88 }, 'db.orders');
      Kit.svg(nodes, 'text', { 'class': 'd-label is-quiet is-middle', x: G.x, y: G.cat.top + 120 }, 'current metadata');
      Kit.page(nodes, G.x - M.w / 2, M.top, M.w, M.h);
      Kit.svg(nodes, 'text', { 'class': 'd-label mono is-middle', x: G.x, y: M.top + 38 }, 'v3.metadata.json');
      M.snaps.forEach(function (x, i) {
        // S0 to S2: v3.metadata.json continues slide 14's numbering (v1 held S0, v2 added S1).
        Kit.snap(nodes, x, snapCy, 'S' + i, { size: M.snap, cls: i === M.snaps.length - 1 ? 'is-current' : '' });
      });
      Kit.use(nodes, 'g-meta', L.x - L.w / 2, L.top, L.w, L.h, 'file is-meta');
      var mans = N.xs.map(function (x) { return Kit.use(nodes, 'g-meta', x - N.w / 2, N.top, N.w, N.h, 'file is-meta'); });
      var files = N.xs.map(function (mx) {
        return [-1, 0, 1].map(function (k) { return Kit.use(nodes, 'g-file', mx + k * D.pitch - D.w / 2, D.top, D.w, D.h, 'file'); });
      });

      pointer(point(G.x, catBottom), point(G.x, M.top));
      pointer(point(L.x, snapCy + M.snap / 2), point(L.x, L.top));
      var toMan = N.xs.map(function (x) { return pointer(point(L.x, L.top + L.h), point(x, N.top)); });
      var toFile = N.xs.map(function (mx) {
        return [-1, 0, 1].map(function (k) { return pointer(point(mx, N.top + N.h), point(mx + k * D.pitch, D.top)); });
      });

      // ---- Leaders: level, from a column after the longest callout to the left edge of its layer.
      var targetX = {
        catalog: G.x - G.cat.w / 2,
        metadata: G.x - M.w / 2,
        list: L.x - L.w / 2,
        manifests: N.xs[0] - N.w / 2,
        data: N.xs[0] - D.pitch - D.w / 2
      };
      var callouts = Array.prototype.slice.call(el.querySelectorAll('.dc-callout'));
      var x0 = Math.round(Math.max.apply(null, callouts.map(function (c) { return Kit.box(c).r; })) + G.leaderGap);
      var leads = callouts.map(function (c) {
        var y = Math.round(Kit.box(c.querySelector('.item-name')).cy);
        var x1 = targetX[c.getAttribute('data-layer')];
        return {
          line: Kit.svg(leaders, 'path', { 'class': 'dc-leader', d: 'M' + x0 + ',' + y + ' H' + x1 }),
          dot: Kit.svg(leaders, 'circle', { 'class': 'dc-leader-dot', cx: x1, cy: y, r: 5 })
        };
      });

      var tl = gsap.timeline({ paused: true });
      function land(i) {
        Kit.enter(tl, callouts[i], { y: 12 });
        Kit.draw(tl, leads[i].line, { duration: 0.45 }, '<0.05');
        Kit.fade(tl, leads[i].dot, { duration: 0.2 }, '-=0.1');
      }
      function skip(targets) {
        tl.to(targets, { opacity: G.skipped, duration: 0.4, ease: 'power1.inOut' }, '-=0.05');
      }
      function strokes(list) { return list.map(function (p) { return [p.line, p.dot]; }).reduce(function (a, b) { return a.concat(b); }, []); }

      // 1. The catalog: one pointer per table, nothing else to keep in sync.
      land(0);
      tl.addLabel('pointer');
      // 2. The metadata file: snapshots, so each reader keeps one whole version.
      land(1);
      tl.addLabel('snapshots');
      // 3. The manifest list: partition summaries let a query skip a whole manifest.
      land(2);
      skip([mans[1]].concat(files[1], strokes([toMan[1]].concat(toFile[1]))));
      tl.addLabel('partitions');
      // 4. Manifests: per-file column stats let it skip a file without opening it.
      land(3);
      skip([files[0][2]].concat(strokes([toFile[0][2]])));
      tl.addLabel('stats');
      // 5. Underneath: plain Parquet.
      land(4);
      tl.addLabel('parquet');
      return tl;
    }
  });
})();
