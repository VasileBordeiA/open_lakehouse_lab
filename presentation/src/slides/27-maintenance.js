/*
 * Slide 27, three jobs keep a table healthy. Three small mechanisms side by side; each step types
 * its procedure into the shared Spark SQL panel and runs one of them:
 *   rollback  main points at S3, a bad delete; it swings back to S2 (its pointer turns buoy while it
 *             changes) and the current ring follows; S3 stays in the history
 *   compact   six small files under S1; copies of them gather into one file (buoy: new) under a
 *             new snapshot S2 (buoy), which becomes current; S1 keeps its small files (quiet)
 *   expire    each snapshot lists every file in the table (as on slides 14 and 17): S1 load lists
 *             f1; S2 append lists f1 and f2; S3 compact lists f3, which replaced f1 and f2; S4 append
 *             lists f3 and f4. A cut-off between S2 and S3: S1, S2 and the files no remaining
 *             snapshot lists (f1, f2) turn buoy (this is the change) and are deleted; S3, S4, f3 and
 *             f4 stay. On a table that only appends, expiry would delete no data files at all
 * Moving groups (the main ref, current rings, file copies) move by attribute transforms.
 */
(function () {
  var STEPS = ['rollback', 'compact', 'expire'];

  var G = {
    cy: 450, size: 64,
    back: { xs: [152, 322, 492], ops: ['load', 'update', 'bad delete'], opY: 524, refY: 380 },
    compact: { s1: 732, s2: 982, small: { w: 32, h: 41, xs: [672, 716, 760], ys: [512, 566] },
               big: { w: 64, h: 81, y: 506 }, labelY: 640 },
    expire: { xs: [1312, 1440, 1568, 1696], old: 2, file: { w: 44, h: 56, y: 548 },
              ops: ['load', 'append', 'compact', 'append'],
              lists: [[0], [0, 1], [2], [2, 3]],             // the files each snapshot lists
              land: 7,                                       // two pointers into one file land apart
              cut: { x: 1504, y1: 400, y2: 604, labelY: 390 }, labelY: 640 },
    ring: 8
  };

  Deck.register('maintenance', {
    steps: STEPS,
    auto: { hold: 2.4 },   // plays by itself; see engine.js

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var linksG = one('.mt-links'), filesG = one('.mt-files'), nodesG = one('.mt-nodes'), marksG = one('.mt-marks');
      var half = G.size / 2, top = G.cy - half, bottom = G.cy + half;

      function link(parent, x1, x2, cls) {
        return Kit.svg(parent, 'path', { 'class': 'snap-link' + (cls ? ' ' + cls : ''), d: 'M' + (x1 + half) + ',' + G.cy + ' H' + (x2 - half) });
      }
      function row(xs, labels) {
        return xs.map(function (x, i) {
          if (i > 0) link(linksG, xs[i - 1], x);
          return Kit.snap(nodesG, x, G.cy, labels ? labels[i] : 'S' + (i + 1), { size: G.size });
        });
      }
      // The buoy current ring, as its own group so it can move.
      function ring(x) {
        var g = Kit.svg(marksG, 'g', { 'class': 'snap is-current', transform: 'translate(0 0)' });
        var r = G.ring;
        Kit.svg(g, 'rect', { 'class': 'snap-ring', x: x - half - r, y: top - r, width: G.size + 2 * r, height: G.size + 2 * r, rx: 14 });
        return g;
      }
      function move(target, dx, dur, pos) {
        tl.fromTo(target, { attr: { transform: 'translate(0 0)' } },
          { attr: { transform: 'translate(' + dx + ' 0)' }, duration: dur, ease: 'power1.inOut', immediateRender: false }, pos);
      }

      // ---- Roll back: main points at S3, a bad delete.
      var B = G.back;
      row(B.xs);
      B.xs.forEach(function (x, i) {
        Kit.svg(nodesG, 'text', { 'class': 'd-label is-quiet is-middle', x: x, y: B.opY }, B.ops[i]);
      });
      var backRing = ring(B.xs[2]);
      var main = Kit.svg(marksG, 'g', { transform: 'translate(0 0)' });
      Kit.svg(main, 'text', { 'class': 'mt-ref is-middle', x: B.xs[2], y: B.refY }, 'main');
      var mainPtr = Kit.pointer(main, { x: B.xs[2], y: B.refY + 12 }, { x: B.xs[2], y: top });

      // ---- Compact: six small files under S1; one file under a new S2.
      var C = G.compact;
      Kit.snap(nodesG, C.s1, G.cy, 'S1', { size: G.size });
      var compactRing = ring(C.s1);
      var smalls = [], copies = Kit.svg(filesG, 'g');
      C.small.ys.forEach(function (y) {
        C.small.xs.forEach(function (x) { smalls.push(Kit.use(filesG, 'g-file', x, y, C.small.w, C.small.h, 'file')); });
      });
      var bigX = C.s2 - C.big.w / 2, bigCx = C.s2, bigCy = C.big.y + C.big.h / 2;
      var gather = smalls.map(function (f) {
        var x = Number(f.getAttribute('x')), y = Number(f.getAttribute('y'));
        var g = Kit.svg(copies, 'g', { transform: 'translate(0 0)' });
        Kit.use(g, 'g-file', x, y, C.small.w, C.small.h, 'file is-new');
        return { g: g, dx: bigCx - (x + C.small.w / 2), dy: bigCy - (y + C.small.h / 2) };
      });
      var compLink = link(linksG, C.s1, C.s2);
      var s2 = Kit.snap(nodesG, C.s2, G.cy, 'S2', { size: G.size, cls: 'is-new' });
      var big = Kit.use(filesG, 'g-file', bigX, C.big.y, C.big.w, C.big.h, 'file is-new');
      var smallLabel = Kit.svg(filesG, 'text', { 'class': 'd-label is-quiet is-middle', x: C.s1, y: C.labelY }, '6 small files');
      var bigLabel = Kit.svg(filesG, 'text', { 'class': 'd-label is-quiet is-middle', x: C.s2, y: C.labelY }, '1 file');
      Kit.pointer(linksG, { x: C.s1, y: bottom }, { x: C.s1, y: C.small.ys[0] });
      var s2Ptr = Kit.pointer(linksG, { x: C.s2, y: bottom }, { x: C.s2 - 6, y: C.big.y }, 'is-change');

      // ---- Expire: S1..S4; each snapshot lists every file in the table at that moment. f1 and f2
      //      are listed only by S1 and S2 (S3's compaction replaced them), so they are quiet.
      var E = G.expire, EF = E.file;
      var exLinks = [];
      var exNodes = E.xs.map(function (x, i) {
        if (i > 0) exLinks.push(link(linksG, E.xs[i - 1], x));
        return Kit.snap(nodesG, x, G.cy, 'S' + (i + 1), { size: G.size });
      });
      ring(E.xs[3]);
      var exFiles = [], exOps = [], overlays = [];
      E.xs.forEach(function (x, i) {
        var isOld = i < E.old;
        exFiles.push(Kit.use(filesG, 'g-file', x - EF.w / 2, EF.y, EF.w, EF.h, 'file' + (isOld ? ' mt-old' : '')));
        exOps.push(Kit.svg(filesG, 'text', { 'class': 'd-label is-quiet is-middle', x: x, y: E.labelY }, E.ops[i]));
        if (isOld) {
          overlays.push(Kit.snap(nodesG, x, G.cy, 'S' + (i + 1), { size: G.size, cls: 'mt-expiring' }));
          overlays.push(Kit.use(filesG, 'g-file', x - EF.w / 2, EF.y, EF.w, EF.h, 'file mt-expiring'));
        }
      });
      // Pointers from each snapshot to the files it lists; a file listed twice gets two landings.
      var listedBy = E.xs.map(function () { return []; });
      E.lists.forEach(function (fs, i) { fs.forEach(function (f) { listedBy[f].push(i); }); });
      var oldPtrs = [];
      E.lists.forEach(function (fs, i) {
        fs.forEach(function (f) {
          var by = listedBy[f], dx = by.length > 1 ? (by.indexOf(i) === 0 ? -E.land : E.land) : 0;
          var p = Kit.pointer(linksG, { x: E.xs[i], y: bottom }, { x: E.xs[f] + dx, y: EF.y }, i < E.old ? 'mt-quiet' : '');
          if (i < E.old) oldPtrs.push(p.line, p.dot);
        });
      });
      var deleted = Kit.svg(filesG, 'text', { 'class': 'd-label is-quiet is-middle', x: (E.xs[0] + E.xs[1]) / 2, y: G.cy + 8 }, 'deleted');
      var cut = Kit.svg(linksG, 'path', { 'class': 'mt-cut', d: 'M' + E.cut.x + ',' + E.cut.y1 + ' V' + E.cut.y2 });
      var cutLabel = Kit.svg(linksG, 'text', { 'class': 'd-label is-quiet is-middle', x: E.cut.x, y: E.cut.labelY }, 'cut-off');
      var going = exNodes.slice(0, E.old)
        .concat(exFiles.slice(0, E.old))
        .concat(exOps.slice(0, E.old))
        .concat(oldPtrs)
        .concat(exLinks.slice(0, E.old));

      var lines = Array.prototype.slice.call(el.querySelectorAll('.mt-code .code-line'));
      var typing = { duration: 0.45 };

      var tl = gsap.timeline({ paused: true });
      // (Kit.draw hides strokes with opacity until they draw; never give them autoAlpha 0 here, or they stay
      // invisible after the draw.)
      tl.set([s2, big, bigLabel, overlays, cut, cutLabel, deleted, s2Ptr.dot], { autoAlpha: 0 }, 0);
      tl.set(gather.map(function (c) { return c.g; }), { autoAlpha: 0 }, 0);

      // 1. Roll back: the main pointer swings from S3 back to S2. Nothing is deleted.
      Kit.fade(tl, one('.mt-code'), { duration: 0.3 });
      Kit.type(tl, lines[0], typing, '-=0.1');
      tl.addLabel('swing', '+=0.05');
      tl.fromTo(mainPtr.line, { stroke: token('--current') }, { stroke: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'swing');
      tl.fromTo(mainPtr.dot, { fill: token('--current') }, { fill: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'swing');
      move(main, B.xs[1] - B.xs[2], 0.6, 'swing+=0.15');
      move(backRing, B.xs[1] - B.xs[2], 0.6, 'swing+=0.15');
      tl.addLabel('rollback');

      // 2. Compact: the small files' rows are written into one file, in a new snapshot.
      Kit.type(tl, lines[1], typing);
      tl.addLabel('merge', '+=0.05');
      tl.fromTo(gather.map(function (c) { return c.g; }), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01, immediateRender: false }, 'merge');
      gather.forEach(function (c) {
        tl.fromTo(c.g, { attr: { transform: 'translate(0 0)' } },
          { attr: { transform: 'translate(' + c.dx + ' ' + c.dy + ')' }, duration: 0.65, ease: 'power1.inOut', immediateRender: false }, 'merge');
      });
      tl.fromTo(smalls, { opacity: 1 }, { opacity: 0.4, duration: 0.4, ease: 'power1.inOut', immediateRender: false }, 'merge+=0.1');
      Kit.fade(tl, big, { duration: 0.25 }, 'merge+=0.5');
      tl.fromTo(gather.map(function (c) { return c.g; }), { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'merge+=0.6');
      Kit.draw(tl, compLink, { duration: 0.35 }, 'merge+=0.55');
      Kit.enter(tl, s2, { y: 10, duration: 0.4 }, 'merge+=0.7');
      Kit.draw(tl, s2Ptr.line, { duration: 0.25 }, 'merge+=0.85');
      Kit.fade(tl, s2Ptr.dot, { duration: 0.15 }, 'merge+=1.05');
      Kit.fade(tl, bigLabel, { duration: 0.3 }, '<');
      move(compactRing, C.s2 - C.s1, 0.6, 'merge+=1.0');
      tl.addLabel('compact');

      // 3. Expire: snapshots older than the cut-off go, then the files no remaining snapshot lists.
      Kit.type(tl, lines[2], typing);
      Kit.fade(tl, [cut, cutLabel], { duration: 0.35 }, '+=0.05');
      tl.fromTo(overlays, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, ease: 'power1.inOut', immediateRender: false }, '+=0.1');
      tl.fromTo(going.concat(overlays), { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.5, ease: 'power1.inOut', immediateRender: false }, '+=0.25');
      Kit.fade(tl, deleted, { duration: 0.35 }, '-=0.1');
      tl.addLabel('expire');
      return tl;
    }
  });
})();
