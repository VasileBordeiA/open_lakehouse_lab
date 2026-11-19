/*
 * Slide 19, two ways to change a few rows (row-level changes, format v2). The same data file of
 * six rows on both sides of the slide, and the same change to two of its rows. Steps:
 *   change         the two rows that change are picked out in both files
 *   copy-on-write  left: a new copy of the whole file is written (buoy: new) with the two rows
 *                  changed; the old file fades but stays, for older snapshots
 *   merge-on-read  right: the file stays as it is; a small delete file (buoy) marks the two old
 *                  rows as deleted (pointers, strike-through) and a small data file (buoy) holds
 *                  their new versions
 *   read           a reader on each side: one file on the left, three files merged on the right;
 *                  the trade-offs appear under each side
 *   uses           the bottom line: what row-level changes are for
 * Everything is drawn from the geometry table G; reader pointers start under the measured chips.
 */
(function () {
  var STEPS = ['change', 'copy-on-write', 'merge-on-read', 'read', 'uses'];

  var G = {
    top: 470, w: 180, h: 228,                         // a full data file (the #g-file page, x3)
    row: { x: 24, w: 132, h: 14, top: 64, pitch: 26, n: 6 },
    picked: [1, 4],                                    // the two rows that change
    cowOld: 220, cowNew: 540,                          // left edges, copy-on-write side
    morOld: 1100,                                      // left edge, merge-on-read side
    small: { w: 90, h: 114, del: 1390, add: 1560 },    // delete file and new-rows file (left edges)
    smallRows: [50, 74],                               // entry offsets inside a small file
    labelY: 746,                                       // baseline of the labels under the files
    split: { x: 990, y1: 462, y2: 880 },
    chipGap: 10
  };

  Deck.register('cow-mor', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var filesG = one('.cm-files'), linesG = one('.cm-lines'), labelsG = one('.cm-labels');
      var R = G.row, smallTop = G.top + G.h - G.small.h;

      function rowY(k) { return G.top + R.top + k * R.pitch; }
      function rowCy(k) { return rowY(k) + R.h / 2; }

      // A full data file with its six rows; changed: rows that hold new values (buoy).
      function dataFile(x, cls, changed) {
        var g = Kit.svg(filesG, 'g', { 'class': 'cm-file' });
        Kit.use(g, 'g-file', x, G.top, G.w, G.h, 'file' + (cls ? ' ' + cls : ''));
        var rows = [];
        for (var k = 0; k < R.n; k++) {
          var isNew = changed && G.picked.indexOf(k) !== -1;
          rows.push(Kit.svg(g, 'rect', { 'class': 'cm-row' + (isNew ? ' is-new' : ''),
            x: x + R.x, y: rowY(k), width: R.w, height: R.h, rx: 3 }));
        }
        g.rows = rows;
        return g;
      }
      // Outlines around the rows that are about to change.
      function picks(x) {
        return G.picked.map(function (k) {
          return Kit.svg(filesG, 'rect', { 'class': 'cm-pick', x: x + R.x - 6, y: rowY(k) - 5,
            width: R.w + 12, height: R.h + 10, rx: 6 });
        });
      }
      function label(cx, text) {
        return Kit.svg(labelsG, 'text', { 'class': 'd-label is-quiet is-middle', x: cx, y: G.labelY }, text);
      }

      // ---- Copy-on-write (left).
      var cowOld = dataFile(G.cowOld, '', false);
      var cowPicks = picks(G.cowOld);
      var cowNew = dataFile(G.cowNew, 'is-new', true);
      var arrowY = G.top + G.h / 2;
      var cowArrow = Kit.svg(linesG, 'path', { 'class': 'arrow', d: 'M' + (G.cowOld + G.w + 18) + ',' + arrowY +
        ' H' + (G.cowNew - 22) });
      var cowHead = Kit.svg(linesG, 'path', { 'class': 'arrow-head', d: 'M-16,-9 L0,0 L-16,9 Z',
        transform: 'translate(' + (G.cowNew - 12) + ' ' + arrowY + ')' });
      var cowOldCx = G.cowOld + G.w / 2, cowNewCx = G.cowNew + G.w / 2;
      var cowLabelPick = label(cowOldCx, '2 of 6 rows change');
      var cowLabelKept = label(cowOldCx, 'kept for older snapshots');
      var cowLabelNew = label(cowNewCx, 'new copy, all 6 rows');

      // ---- Merge-on-read (right).
      var morOld = dataFile(G.morOld, '', false);
      var morPicks = picks(G.morOld);
      var S = G.small;
      var del = Kit.svg(filesG, 'g', { 'class': 'cm-small' });
      Kit.use(del, 'g-file', S.del, smallTop, S.w, S.h, 'file is-new cm-del');
      var entries = G.smallRows.map(function (dy) {
        return Kit.svg(del, 'path', { 'class': 'cm-entry', d: 'M' + (S.del + 16) + ',' + (smallTop + dy) + ' H' + (S.del + 60) });
      });
      var add = Kit.svg(filesG, 'g', { 'class': 'cm-small' });
      Kit.use(add, 'g-file', S.add, smallTop, S.w, S.h, 'file is-new');
      G.smallRows.forEach(function (dy) {
        Kit.svg(add, 'rect', { 'class': 'cm-row is-new', x: S.add + 14, y: smallTop + dy - 7, width: 52, height: R.h, rx: 3 });
      });
      // The delete file points at the old rows it hides; those rows are struck through.
      var rowEnd = G.morOld + R.x + R.w + 8;
      var delPtrs = G.picked.map(function (k, i) {
        var a = { x: S.del - 6, y: smallTop + G.smallRows[i] }, b = { x: rowEnd, y: rowCy(k) };
        var mid = (a.x + b.x) / 2;
        var line = Kit.svg(linesG, 'path', { 'class': 'pointer is-change',
          d: 'M' + a.x + ',' + a.y + ' C' + mid + ',' + a.y + ' ' + mid + ',' + b.y + ' ' + b.x + ',' + b.y });
        var dot = Kit.svg(linesG, 'circle', { 'class': 'pointer-dot is-change', cx: b.x, cy: b.y, r: 5 });
        return { line: line, dot: dot };
      });
      var strikes = G.picked.map(function (k) {
        return Kit.svg(filesG, 'path', { 'class': 'cm-strike',
          d: 'M' + (G.morOld + R.x - 4) + ',' + rowCy(k) + ' H' + (G.morOld + R.x + R.w + 4) });
      });
      var struckRows = G.picked.map(function (k) { return morOld.rows[k]; });
      var morOldCx = G.morOld + G.w / 2;
      var morLabelPick = label(morOldCx, '2 of 6 rows change');
      var morLabelKept = label(morOldCx, 'file stays as it is');
      var delLabel = label(S.del + S.w / 2, 'delete file');
      var addLabel = label(S.add + S.w / 2, '2 new rows');

      var split = Kit.svg(linesG, 'path', { 'class': 'cm-split', d: 'M' + G.split.x + ',' + G.split.y1 + ' V' + G.split.y2 });
      linesG.insertBefore(split, linesG.firstChild);

      // ---- Readers (above the water): one file on the left, three merged on the right.
      function readerPointers(chipSel, targets) {
        var chip = one(chipSel), b = Kit.box(chip);
        var start = { x: b.cx, y: b.b + G.chipGap };
        return { chip: chip, ptrs: targets.map(function (t) { return Kit.pointer(linesG, start, t); }) };
      }
      var cowRead = readerPointers('.cm-reader-cow', [{ x: cowNewCx, y: G.top }]);
      var morRead = readerPointers('.cm-reader-mor', [
        { x: morOldCx - 16, y: G.top }, { x: S.del + S.w / 2 - 6, y: smallTop }, { x: S.add + S.w / 2 - 6, y: smallTop }]);

      function strokes(r) { return r.ptrs.map(function (p) { return p.line; }); }
      function heads(r) { return r.ptrs.map(function (p) { return p.dot; }); }

      var tl = gsap.timeline({ paused: true });

      // 1. The change: two of the six rows, in the same file on both sides.
      Kit.draw(tl, cowPicks.concat(morPicks), { duration: 0.5, stagger: 0.06 });
      Kit.fade(tl, [cowLabelPick, morLabelPick], {}, '-=0.2');
      tl.addLabel('change');

      // 2. Copy-on-write: a new copy of the whole file, with the two rows changed. The old file
      //    leaves the current snapshot but stays in storage.
      Kit.draw(tl, cowArrow, { duration: 0.4 });
      Kit.fade(tl, cowHead, { duration: 0.15 }, '-=0.1');
      Kit.enter(tl, cowNew, { y: 12, duration: 0.5 }, '-=0.1');
      Kit.enter(tl, cowNew.rows, { y: 6, duration: 0.3, stagger: 0.05 }, '<0.1');
      tl.fromTo(cowOld, { opacity: 1 }, { opacity: 0.35, duration: 0.5, ease: 'power1.inOut' }, '-=0.1');
      tl.to(cowPicks, { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut' }, '<');
      tl.to(cowLabelPick, { autoAlpha: 0, duration: 0.25, ease: 'power1.inOut' }, '<');
      Kit.fade(tl, [cowLabelKept, cowLabelNew], { duration: 0.35 }, '-=0.05');
      tl.addLabel('copy-on-write');

      // 3. Merge-on-read: the file stays; a delete file marks the old rows, a small file holds
      //    the new ones.
      Kit.enter(tl, del, { y: 12, duration: 0.45 });
      Kit.draw(tl, entries, { duration: 0.25, stagger: 0.08 }, '-=0.15');
      Kit.draw(tl, delPtrs.map(function (p) { return p.line; }), { duration: 0.4, stagger: 0.1 }, '-=0.05');
      Kit.fade(tl, delPtrs.map(function (p) { return p.dot; }), { duration: 0.15, stagger: 0.1 }, '-=0.15');
      Kit.draw(tl, strikes, { duration: 0.3, stagger: 0.1, ease: 'power2.out' }, '-=0.1');
      tl.fromTo(struckRows, { opacity: 1 }, { opacity: 0.4, duration: 0.3, ease: 'power1.inOut' }, '<');
      tl.to(morPicks, { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut' }, '<');
      Kit.enter(tl, add, { y: 12, duration: 0.45 }, '-=0.05');
      tl.to(morLabelPick, { autoAlpha: 0, duration: 0.25, ease: 'power1.inOut' }, '<');
      Kit.fade(tl, [morLabelKept, delLabel, addLabel], { duration: 0.35, stagger: 0.06 }, '-=0.2');
      tl.addLabel('merge-on-read');

      // 4. Reading: one file on the left; the file, its delete file and the new rows on the right.
      Kit.fade(tl, [cowRead.chip, morRead.chip], { duration: 0.35, stagger: 0.1 });
      Kit.draw(tl, strokes(cowRead), { duration: 0.4 }, '-=0.15');
      Kit.fade(tl, heads(cowRead), { duration: 0.2 }, '-=0.1');
      Kit.draw(tl, strokes(morRead), { duration: 0.45, stagger: 0.12 }, '<-0.05');
      Kit.fade(tl, heads(morRead), { duration: 0.2, stagger: 0.12 }, '-=0.2');
      Kit.enter(tl, [one('.cm-trade-cow'), one('.cm-trade-mor')], { stagger: 0.12 }, '-=0.1');
      tl.addLabel('read');

      // 5. What it is for.
      Kit.enter(tl, one('.cm-uses'));
      tl.addLabel('uses');
      return tl;
    }
  });
})();
