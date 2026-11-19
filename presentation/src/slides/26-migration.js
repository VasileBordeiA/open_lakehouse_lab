/*
 * Slide 26, getting existing tables into Iceberg. Both halves start with the same existing table:
 * four data files under a local waterline. Steps:
 *   in-place  the in-place procedures are typed (labelled: they need a Hive catalog, so they
 *             don't run in this lab); new Iceberg metadata (buoy: new) appears over the existing
 *             files and points at them: the files are reused
 *   copy      CREATE TABLE … AS SELECT and REPLACE TABLE … AS SELECT are typed; every row is
 *             written to new files (buoy), and new metadata points at those; the existing files
 *             are left alone
 */
(function () {
  var STEPS = ['in-place', 'copy'];

  var G = {
    water: { y: 356, h: 300 },
    split: { x: 960, y1: 384, y2: 646 },
    file: { y: 530, w: 52, h: 66, pitch: 66, n: 4 },
    oldX: [160, 1040],                                  // left edge of the existing files, per half
    newX: 1440,                                         // left edge of the copy's new files
    meta: { y: 388, w: 250, h: 84 },
    noCopy: { x: 560, y: 518, w: 276, h: 90 },          // the in-place half: where a copy's files would be
    arrow: { x1: 1310, x2: 1416 },
    labelY: 634
  };

  Deck.register('migration', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var waterG = one('.mi-water'), filesG = one('.mi-files'), linesG = one('.mi-lines');
      var F = G.file, groupW = F.pitch * (F.n - 1) + F.w;

      // ---- Local waterline: the files and metadata sit under the water.
      Kit.svg(waterG, 'rect', { x: 0, y: G.water.y, width: 1920, height: G.water.h, fill: 'url(#g-water-fade)' });
      Kit.svg(waterG, 'line', { 'class': 'waterline-line', x1: 0, y1: G.water.y, x2: 1920, y2: G.water.y });
      Kit.svg(waterG, 'path', { 'class': 'mi-split', d: 'M' + G.split.x + ',' + G.split.y1 + ' V' + G.split.y2 });

      function fileGroup(x0, cls) {
        var g = Kit.svg(filesG, 'g');
        var tops = [];
        for (var i = 0; i < F.n; i++) {
          var x = x0 + i * F.pitch;
          Kit.use(g, 'g-file', x, F.y, F.w, F.h, 'file' + (cls ? ' ' + cls : ''));
          tops.push({ x: x + F.w / 2 - 4, y: F.y });       // land left of the fold
        }
        g.tops = tops;
        g.cx = x0 + groupW / 2;
        return g;
      }
      function label(cx, text) {
        return Kit.svg(filesG, 'text', { 'class': 'd-label is-quiet is-middle', x: cx, y: G.labelY }, text);
      }
      // New Iceberg metadata over a file group, with a pointer to each file (buoy: new).
      function metadata(group) {
        var x = group.cx - G.meta.w / 2;
        var g = Kit.svg(linesG, 'g');
        Kit.page(g, x, G.meta.y, G.meta.w, G.meta.h, 'is-new');
        Kit.svg(g, 'text', { 'class': 'd-label is-middle', x: group.cx - 8, y: G.meta.y + G.meta.h / 2 + 8 }, 'Iceberg metadata');
        var from = { x: group.cx, y: G.meta.y + G.meta.h };
        var ptrs = group.tops.map(function (t) { return Kit.pointer(linesG, from, t, 'is-change'); });
        return { page: g, lines: ptrs.map(function (p) { return p.line; }), dots: ptrs.map(function (p) { return p.dot; }) };
      }

      // ---- In place: the existing files, then metadata that points at them.
      var oldL = fileGroup(G.oldX[0]);
      label(oldL.cx, 'existing files');
      var metaL = metadata(oldL);
      var N = G.noCopy;
      var noCopy = Kit.svg(filesG, 'g');
      Kit.svg(noCopy, 'rect', { 'class': 'mi-none', x: N.x, y: N.y, width: N.w, height: N.h, rx: 12 });
      Kit.svg(noCopy, 'text', { 'class': 'd-label is-quiet is-middle', x: N.x + N.w / 2, y: N.y + N.h / 2 + 8 }, 'no new files');

      // ---- Copy: the existing files, every row written to new files, metadata for those.
      var oldR = fileGroup(G.oldX[1]);
      label(oldR.cx, 'existing files');
      var ay = F.y + F.h / 2;
      var arrow = Kit.svg(linesG, 'path', { 'class': 'arrow', d: 'M' + G.arrow.x1 + ',' + ay + ' H' + (G.arrow.x2 - 10) });
      var head = Kit.svg(linesG, 'path', { 'class': 'arrow-head', d: 'M-16,-9 L0,0 L-16,9 Z', transform: 'translate(' + G.arrow.x2 + ' ' + ay + ')' });
      var newR = fileGroup(G.newX, 'is-new');
      var newLabel = label(newR.cx, 'new files');
      var metaR = metadata(newR);

      var place = Array.prototype.slice.call(el.querySelectorAll('.mi-code-place .code-line'));
      var copy = Array.prototype.slice.call(el.querySelectorAll('.mi-code-copy .code-line'));
      var typing = { duration: 0.3, stagger: 0.12 };

      var tl = gsap.timeline({ paused: true });
      function meta(m, pos) {
        Kit.enter(tl, m.page, { y: -12, duration: 0.45 }, pos);
        Kit.draw(tl, m.lines, { duration: 0.4, stagger: 0.06 }, '-=0.1');
        Kit.fade(tl, m.dots, { duration: 0.15, stagger: 0.06 }, '-=0.25');
      }

      // 1. In place: only new metadata, over the files that are already there.
      Kit.fade(tl, one('.mi-code-place'), { duration: 0.3 });
      Kit.type(tl, place, typing, '-=0.1');
      meta(metaL, '+=0.05');
      Kit.fade(tl, noCopy, { duration: 0.35 }, '-=0.1');
      tl.addLabel('in-place');

      // 2. Copy: every row is read and written again, then metadata for the new files.
      Kit.fade(tl, one('.mi-code-copy'), { duration: 0.3 });
      Kit.type(tl, copy, typing, '-=0.1');
      Kit.draw(tl, arrow, { duration: 0.35 }, '+=0.05');
      Kit.fade(tl, head, { duration: 0.15 }, '-=0.1');
      Kit.enter(tl, newR.querySelectorAll('use'), { y: 12, duration: 0.4, stagger: 0.06 }, '-=0.05');
      Kit.fade(tl, newLabel, { duration: 0.3 }, '-=0.2');
      meta(metaR, '-=0.05');
      tl.addLabel('copy');
      return tl;
    }
  });
})();
