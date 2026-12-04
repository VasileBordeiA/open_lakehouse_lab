/*
 * Slide 17, readers keep the snapshot they started with. People and engines above the water,
 * snapshots below it. Step 0: snapshots S1 to S5, S5 current (buoy ring and "current").
 *   readers  Reader 1 reads S3 (an older snapshot), Reader 2 reads S5
 *   writer   a writer prepares S6: dashed, linked by a dashed line, "not visible yet"
 *   commit   S6 becomes a real snapshot (buoy: new) and the current marker moves from S5 to S6;
 *            both readers stay on the snapshots they started with
 * Pointers start under the measured chips, so moving a chip in index.html keeps them attached.
 */
(function () {
  var STEPS = ['readers', 'writer', 'commit'];

  var G = {
    cy: 720, size: 72,
    xs: [300, 560, 820, 1080, 1340, 1600],            // S1..S6
    current: 4,                                        // S5 is current at the start
    tagY: 802,                                         // baseline of "current" / "not visible yet"
    chipGap: 10                                        // between a chip and its pointer's start
  };

  Deck.register('snapshots', {
    steps: STEPS,
    auto: { delay: 1.6, hold: 1.8, replay: 5 },   // plays by itself; see engine.js

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var linksG = one('.sn-links'), nodesG = one('.sn-nodes'), ptrG = one('.sn-pointers'), marksG = one('.sn-marks');
      var half = G.size / 2, top = G.cy - half;

      // Snapshots and the links between them (S6 is drawn twice: pending, then committed).
      var links = [];
      G.xs.forEach(function (x, i) {
        if (i > 0) links.push(Kit.svg(linksG, 'path', { 'class': 'snap-link' + (i === 5 ? ' is-pending' : ''),
          d: 'M' + (G.xs[i - 1] + half) + ',' + G.cy + ' H' + (x - half) }));
        if (i < 5) Kit.snap(nodesG, x, G.cy, 'S' + (i + 1));
      });
      var pendingLink = links[4];
      var solidLink = Kit.svg(linksG, 'path', { 'class': 'snap-link', d: pendingLink.getAttribute('d') });
      var pending = Kit.snap(nodesG, G.xs[5], G.cy, 'S6', { cls: 'is-pending' });
      var committed = Kit.snap(nodesG, G.xs[5], G.cy, 'S6', { cls: 'is-new' });
      var hidden = Kit.svg(nodesG, 'text', { 'class': 'd-label is-quiet is-middle', x: G.xs[5], y: G.tagY }, 'not visible yet');

      // The current marker: the buoy ring plus its label, moved as one.
      var marker = Kit.svg(marksG, 'g', { 'class': 'sn-marker', transform: 'translate(0 0)' });
      var ringHolder = Kit.svg(marker, 'g', { 'class': 'snap is-current' });
      var cx = G.xs[G.current];
      Kit.svg(ringHolder, 'rect', { 'class': 'snap-ring', x: cx - half - 8, y: top - 8, width: G.size + 16, height: G.size + 16, rx: 16 });
      Kit.svg(marker, 'text', { 'class': 'd-label is-quiet is-middle', x: cx, y: G.tagY }, 'current');

      // Pointers from the chips down to the snapshot each one uses.
      function attach(chipSel, x, word) {
        var chip = one(chipSel);
        var p = Kit.pointer(ptrG, { x: x, y: Kit.box(chip).b + G.chipGap }, { x: x, y: top });
        var midY = (Kit.box(chip).b + top) / 2;
        var tag = Kit.svg(ptrG, 'text', { 'class': 'd-label is-quiet', x: x + 16, y: midY + 8 }, word);
        return { chip: chip, line: p.line, dot: p.dot, tag: tag };
      }
      var r1 = attach('.sn-chip-r1', G.xs[2], 'reads');
      var r2 = attach('.sn-chip-r2', G.xs[4], 'reads');
      var w = attach('.sn-chip-w', G.xs[5], 'writes');

      var tl = gsap.timeline({ paused: true });
      function arrive(a, pos) {
        Kit.fade(tl, a.chip, { duration: 0.35 }, pos);
        Kit.draw(tl, a.line, { duration: 0.4 }, '-=0.15');
        Kit.fade(tl, [a.dot, a.tag], { duration: 0.2 }, '-=0.1');
      }

      // 1. Readers: each one reads the snapshot that was current when it started.
      arrive(r1);
      arrive(r2, '-=0.3');
      tl.addLabel('readers');

      // 2. A writer prepares S6 out of sight: written, not committed.
      arrive(w);
      Kit.fade(tl, pendingLink, { duration: 0.35 }, '-=0.2');   // dashed: fade, Kit.draw would replace the dashes
      Kit.enter(tl, pending, { y: 10, duration: 0.4 }, '-=0.15');
      Kit.fade(tl, hidden, {}, '-=0.2');
      tl.addLabel('writer');

      // 3. The commit: S6 is now a snapshot and the current one. The readers don't move.
      Kit.fade(tl, [committed, solidLink], { duration: 0.35 });
      tl.to([pending, pendingLink, hidden], { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut' }, '<');
      tl.to(marker, { attr: { transform: 'translate(' + (G.xs[5] - cx) + ' 0)' }, duration: 0.6, ease: 'power1.inOut' }, '-=0.1');
      tl.addLabel('commit');
      return tl;
    }
  });
})();
