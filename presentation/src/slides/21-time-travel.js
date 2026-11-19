/*
 * Slide 21, read the table as it was (time travel). The lab table's three snapshots at the end of
 * notebook 03 sit under a local waterline: S1 (create, 1,200 rows), S2 (MERGE) and S3 (UPDATE,
 * current, 1,207 rows). Step 0: the live table reads S3. Steps:
 *   as-of  a "read as of" reader appears, reading S3 too: 1,207 rows
 *   back   it moves back to S1 (its pointer turns buoy: it is changing) and its result rolls to
 *          1,200 (buoy); the live table still reads S3 and still has 1,207 rows
 *   sql    the same query in Trino and in Spark SQL, by snapshot id or by time
 *   uses   what time travel is for
 * The "read as of" reader is one HTML box, chip then result (moved with GSAP x), plus one SVG
 * pointer group (moved with an attribute transform) over the same distance and ease.
 */
(function () {
  var STEPS = ['as-of', 'back', 'sql', 'uses'];

  var G = {
    xs: [520, 900, 1280], cy: 450, size: 72,           // S1..S3
    ops: ['create', 'MERGE', 'UPDATE'],
    opY: 530,                                          // baseline of the labels under the nodes
    water: { y: 360, h: 230 },                         // local waterline and its fading water
    land: 14,                                          // two pointers into one node land apart
    chipGap: 10
  };

  Deck.register('time-travel', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var waterG = one('.tt-water'), linksG = one('.tt-links'), nodesG = one('.tt-nodes'), ptrG = one('.tt-pointers');
      var half = G.size / 2, top = G.cy - half;

      // ---- The local waterline: readers above it, snapshots (metadata) below it.
      Kit.svg(waterG, 'rect', { x: 0, y: G.water.y, width: 1920, height: G.water.h, fill: 'url(#g-water-fade)' });
      Kit.svg(waterG, 'line', { 'class': 'waterline-line', x1: 0, y1: G.water.y, x2: 1920, y2: G.water.y });

      // ---- Snapshots S1..S3, S3 current.
      G.xs.forEach(function (x, i) {
        if (i > 0) Kit.svg(linksG, 'path', { 'class': 'snap-link', d: 'M' + (G.xs[i - 1] + half) + ',' + G.cy + ' H' + (x - half) });
        var s = Kit.snap(nodesG, x, G.cy, 'S' + (i + 1), { cls: i === 2 ? 'is-current' : '' });
        Kit.svg(nodesG, 'text', { 'class': 'd-label is-quiet is-middle', x: x, y: G.opY }, G.ops[i]);
        return s;
      });

      // ---- Readers: the live table reads S3; "read as of" starts on S3 and moves to S1.
      function reader(sel, landX) {
        var box = one(sel), chip = box.querySelector('.tt-chip'), b = Kit.box(chip);
        var g = Kit.svg(ptrG, 'g', { transform: 'translate(0 0)' });
        var a = { x: b.cx, y: b.b + G.chipGap };
        var line = Kit.svg(g, 'path', { 'class': 'pointer', d: Kit.curve(a, { x: landX, y: top }) });
        var dot = Kit.svg(g, 'circle', { 'class': 'pointer-dot', cx: landX, cy: top, r: 6 });
        return { box: box, g: g, line: line, dot: dot, num: box.querySelector('.tt-num') };
      }
      var live = reader('.tt-live', G.xs[2] + G.land);
      var asof = reader('.tt-asof', G.xs[2] - G.land);
      Kit.odometer(live.num, '1,207');
      Kit.odometer(asof.num, '1,207');
      var dx = G.xs[0] - G.xs[2];

      var tl = gsap.timeline({ paused: true });
      // Step 0 shows the live table on S3; its pointer is drawn from the start.

      // 1. A query that reads as of a snapshot: on S3, it sees what the live table sees.
      Kit.enter(tl, asof.box, { y: -16 });
      Kit.draw(tl, asof.line, { duration: 0.45 }, '-=0.15');
      Kit.fade(tl, asof.dot, { duration: 0.2 }, '-=0.1');
      tl.addLabel('as-of');

      // 2. Back to S1: the pointer turns buoy (it is changing) and moves; the result changes.
      tl.addLabel('move', '+=0.05');
      tl.fromTo(asof.line, { stroke: token('--current') }, { stroke: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'move');
      tl.fromTo(asof.dot, { fill: token('--current') }, { fill: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'move');
      tl.fromTo(asof.g, { attr: { transform: 'translate(0 0)' } },
        { attr: { transform: 'translate(' + dx + ' 0)' }, duration: 0.8, ease: 'power1.inOut', immediateRender: false }, 'move+=0.15');
      tl.fromTo(asof.box, { x: 0 }, { x: dx, duration: 0.8, ease: 'power1.inOut', immediateRender: false }, 'move+=0.15');
      tl.fromTo(asof.num, { color: token('--abyss') }, { color: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'move+=0.85');
      Kit.roll(tl, asof.num, '1,200', { duration: 0.6 }, 'move+=0.85');
      tl.addLabel('back');

      // 3. The same query in both engines: by snapshot id, or by time.
      Kit.enter(tl, [one('.tt-code-trino'), one('.tt-code-spark')], { stagger: 0.12 });
      tl.addLabel('sql');

      // 4. What it is for.
      Kit.enter(tl, one('.tt-uses'));
      tl.addLabel('uses');
      return tl;
    }
  });
})();
