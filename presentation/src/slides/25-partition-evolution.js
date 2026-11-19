/*
 * Slide 25, change the partitioning without a rewrite (partition evolution). Step 0: older data,
 * July to September 2026, in month partitions (one file each). Steps:
 *   evolve    REPLACE PARTITION FIELD months(event_ts) WITH days(event_ts) is typed; a dashed line
 *             marks the change and the new spec is named; no existing file moves
 *   new-data  new data, 1 to 10 October, lands in day partitions (buoy: new files)
 *   query     a query from 15 September to 5 October is typed; its range is drawn under the
 *             partitions, and only the partitions it can match stay lit: September's whole month
 *             file and four day files, 5 of 13 (verified on a scratch table)
 */
(function () {
  var STEPS = ['evolve', 'new-data', 'query'];

  var G = {
    top: 578, h: 180, rx: 14,
    month: { x0: 120, pitch: 270, w: 250, names: ['2026-07', '2026-08', '2026-09'] },
    day: { x0: 990, pitch: 81, w: 69, n: 10 },
    labelY: 566,                                        // month names and "2026-10", above the blocks
    dayY: 612,                                          // day number, inside a day block
    monthFile: { w: 60, h: 76 }, dayFile: { w: 40, h: 51 },
    divider: { x: 950, y1: 548, y2: 772 },
    range: { y: 842, from: [2, 14 / 30], to: 4, tick: 9 },   // 15 Sep (into the 3rd month) to 5 Oct (4th day's start)
    specY: 794,                                         // baseline of the spec names, under the blocks
    lit: { months: [2], days: [0, 1, 2, 3] }
  };

  Deck.register('partition-evolution', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var blocksG = one('.pe-blocks'), linesG = one('.pe-lines');
      var M = G.month, D = G.day;

      function block(x, w, cls) {
        var g = Kit.svg(blocksG, 'g', { 'class': 'pe-part' + (cls ? ' ' + cls : '') });
        Kit.svg(g, 'rect', { 'class': 'pe-box', x: x, y: G.top, width: w, height: G.h, rx: cls ? 10 : G.rx });
        return g;
      }

      // ---- Old data: one partition per month.
      var months = M.names.map(function (name, k) {
        var x = M.x0 + k * M.pitch, cx = x + M.w / 2;
        var g = block(x, M.w);
        Kit.svg(g, 'text', { 'class': 'd-label mono is-middle', x: cx, y: G.labelY }, name);
        Kit.use(g, 'g-file', cx - G.monthFile.w / 2, G.top + (G.h - G.monthFile.h) / 2, G.monthFile.w, G.monthFile.h, 'file');
        return g;
      });
      var monthMid = M.x0 + (M.pitch * 2 + M.w) / 2;
      var monthSpec = Kit.svg(blocksG, 'text', { 'class': 'd-label mono is-quiet is-middle', x: monthMid, y: G.specY }, 'months(event_ts)');

      // ---- The change of spec, and new data: one partition per day.
      var divider = Kit.svg(linesG, 'path', { 'class': 'pe-divider', d: 'M' + G.divider.x + ',' + G.divider.y1 + ' V' + G.divider.y2 });
      var dayMid = D.x0 + (D.pitch * (D.n - 1) + D.w) / 2;
      var daySpec = Kit.svg(blocksG, 'text', { 'class': 'd-label mono is-quiet is-middle', x: dayMid, y: G.specY }, 'days(event_ts)');
      var october = Kit.svg(blocksG, 'text', { 'class': 'd-label mono', x: D.x0, y: G.labelY }, '2026-10');
      var days = [];
      for (var k = 0; k < D.n; k++) {
        var x = D.x0 + k * D.pitch, cx = x + D.w / 2;
        var g = block(x, D.w, 'is-day');
        Kit.svg(g, 'text', { 'class': 'd-label mono is-middle', x: cx, y: G.dayY }, (k < 9 ? '0' : '') + (k + 1));
        Kit.use(g, 'g-file', cx - G.dayFile.w / 2, G.dayY + 24, G.dayFile.w, G.dayFile.h, 'file is-new');
        days.push(g);
      }

      // ---- The query's range, under the partitions.
      var R = G.range;
      var x1 = M.x0 + R.from[0] * M.pitch + R.from[1] * M.w, x2 = D.x0 + R.to * D.pitch;
      var range = Kit.svg(linesG, 'path', { 'class': 'pe-range', d: 'M' + x1 + ',' + R.y + ' H' + x2 });
      var ticks = Kit.svg(linesG, 'path', { 'class': 'pe-range', d: 'M' + x1 + ',' + (R.y - R.tick) + ' V' + (R.y + R.tick) +
        ' M' + x2 + ',' + (R.y - R.tick) + ' V' + (R.y + R.tick) });
      var rangeLabel = Kit.svg(linesG, 'text', { 'class': 'd-label is-quiet is-end', x: x1 - 16, y: R.y + 8 }, 'query range');
      var dark = months.filter(function (g, i) { return G.lit.months.indexOf(i) === -1; })
        .concat(days.filter(function (g, i) { return G.lit.days.indexOf(i) === -1; }));

      var alter = Array.prototype.slice.call(el.querySelectorAll('.pe-code-alter .code-line'));
      var query = Array.prototype.slice.call(el.querySelectorAll('.pe-code-query .code-line'));
      var typing = { duration: 0.3, stagger: 0.14 };

      var tl = gsap.timeline({ paused: true });

      // 1. Replace the partition field: only the metadata changes; the month files stay.
      Kit.fade(tl, one('.pe-code-alter'), { duration: 0.3 });
      Kit.type(tl, alter, typing, '-=0.1');
      Kit.fade(tl, divider, { duration: 0.4 }, '+=0.05');      // dashed: fade (Kit.draw would replace the dashes)
      Kit.fade(tl, [daySpec, october], { duration: 0.4 }, '-=0.2');
      tl.addLabel('evolve');

      // 2. New data lands in day partitions.
      Kit.enter(tl, days, { y: 12, duration: 0.4, stagger: 0.06 });
      tl.addLabel('new-data');

      // 3. One query across both specs: September is read whole, October by day.
      Kit.fade(tl, one('.pe-code-query'), { duration: 0.3 });
      Kit.type(tl, query, typing, '-=0.1');
      Kit.draw(tl, range, { duration: 0.5, ease: 'power2.out' }, '+=0.05');
      Kit.fade(tl, [ticks, rangeLabel], { duration: 0.25 }, '-=0.3');
      tl.fromTo(dark, { opacity: 1 }, { opacity: 0.28, duration: 0.45, ease: 'power1.inOut', immediateRender: false }, '-=0.1');
      Kit.enter(tl, one('.pe-read'), {}, '-=0.15');
      tl.addLabel('query');
      return tl;
    }
  });
})();
