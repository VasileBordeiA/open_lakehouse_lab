/*
 * Slide 24, filter on the timestamp, skip the days (hidden partitioning). Step 0: the headline and
 * the empty water. Steps:
 *   create  the CREATE TABLE … PARTITIONED BY (days(event_ts)) is typed; the seven day partitions
 *           of a copy of the lab table appear, one data file each, with their real row counts
 *   query   the query, which filters on event_ts only, is typed; its pointer reads the 2026-10-03
 *           partition and the other six fade (1 of 7 files read, 325 rows: verified)
 *   hive    the bottom line: what a Hive-style table would need instead
 * The pointer starts under the measured query panel, so moving the panel keeps it attached.
 */
(function () {
  var STEPS = ['create', 'query', 'hive'];

  var G = {
    part: { x0: 120, pitch: 240, w: 200, y: 586, h: 196, rx: 14 },
    dayY: 622,                                          // baseline of the day inside a partition
    file: { y: 642, w: 60, h: 76 },
    rowsY: 762,                                         // baseline of the row count
    read: 2,                                            // 2026-10-03
    rows: [150, 93, 325, 162, 156, 192, 129],           // per day, on a copy of the lab table
    ptrInset: 90, ptrGap: 10                            // where the pointer leaves the query panel
  };

  Deck.register('hidden-partitioning', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var partsG = one('.hp-parts'), linesG = one('.hp-lines');
      var P = G.part;

      // ---- One partition per day, each holding that day's data file.
      var parts = G.rows.map(function (n, k) {
        var x = P.x0 + k * P.pitch, cx = x + P.w / 2;
        var g = Kit.svg(partsG, 'g', { 'class': 'hp-part' });
        var box = Kit.svg(g, 'rect', { 'class': 'hp-box', x: x, y: P.y, width: P.w, height: P.h, rx: P.rx });
        Kit.svg(g, 'text', { 'class': 'd-label mono is-middle', x: cx, y: G.dayY }, '2026-10-0' + (k + 1));
        Kit.use(g, 'g-file', cx - G.file.w / 2, G.file.y, G.file.w, G.file.h, 'file');
        var rows = Kit.svg(g, 'text', { 'class': 'd-label is-quiet is-middle', x: cx, y: G.rowsY }, n + ' rows');
        return { g: g, box: box, rows: rows, cx: cx };
      });
      var hit = parts[G.read];
      var skipped = parts.filter(function (p, k) { return k !== G.read; }).map(function (p) { return p.g; });

      // ---- The query reads the one partition its filter can match.
      var qb = Kit.box(one('.hp-code-query'));
      var ptr = Kit.pointer(linesG, { x: qb.x + G.ptrInset, y: qb.b + G.ptrGap }, { x: hit.cx, y: P.y });

      var ddl = Array.prototype.slice.call(el.querySelectorAll('.hp-code-ddl .code-line'));
      var query = Array.prototype.slice.call(el.querySelectorAll('.hp-code-query .code-line'));
      var typing = { duration: 0.3, stagger: 0.14 };

      // A band behind the two WHERE lines: the only filter is on event_ts.
      var qcode = one('.hp-code-query');
      var band = document.createElement('span');
      band.className = 'code-band';
      band.style.left = '22px';
      band.style.width = (qcode.clientWidth - 44) + 'px';
      band.style.top = (query[2].offsetTop - 2) + 'px';
      band.style.height = (query[3].offsetTop + query[3].offsetHeight - query[2].offsetTop + 4) + 'px';
      qcode.insertBefore(band, query[0]);

      var tl = gsap.timeline({ paused: true });

      // 1. CREATE TABLE … PARTITIONED BY (days(event_ts)): Iceberg sorts the rows into days.
      Kit.fade(tl, one('.hp-code-ddl'), { duration: 0.3 });
      Kit.type(tl, ddl, typing, '-=0.1');
      Kit.enter(tl, parts.map(function (p) { return p.g; }), { y: 12, duration: 0.45, stagger: 0.07 }, '+=0.05');
      tl.addLabel('create');

      // 2. The query filters on event_ts only; only the 2026-10-03 file is read.
      Kit.fade(tl, one('.hp-code-query'), { duration: 0.3 });
      Kit.type(tl, query, typing, '-=0.1');
      Kit.fade(tl, band, { duration: 0.3 }, '+=0.05');
      Kit.draw(tl, ptr.line, { duration: 0.5 }, '-=0.1');
      Kit.fade(tl, ptr.dot, { duration: 0.15 }, '-=0.05');
      tl.fromTo(skipped, { opacity: 1 }, { opacity: 0.28, duration: 0.45, ease: 'power1.inOut', immediateRender: false }, '-=0.1');
      tl.fromTo(hit.box, { stroke: token('--abyss-40') }, { stroke: token('--current'), duration: 0.3, ease: 'power1.inOut', immediateRender: false }, '<');
      tl.fromTo(hit.rows, { fill: token('--text-2') }, { fill: token('--abyss'), duration: 0.3, ease: 'power1.inOut', immediateRender: false }, '<');
      Kit.enter(tl, one('.hp-read'), {}, '-=0.1');
      tl.addLabel('query');

      // 3. What a Hive-style table would need instead.
      Kit.enter(tl, one('.hp-hive'));
      tl.addLabel('hive');
      return tl;
    }
  });
})();
