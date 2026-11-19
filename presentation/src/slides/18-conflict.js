/*
 * Slide 18, two writers, one commit at a time (optimistic concurrency). Step 0: S1, current.
 *   baseline  Writer 1 and Writer 2 both build a snapshot on top of S1: two dashed "S2" nodes,
 *             forking from S1 (Writer 2's link swoops under Writer 1's node)
 *   w1-wins   Writer 1 commits first: its S2 is a real snapshot (buoy: new) and becomes current
 *   w2-fails  Writer 2's compare-and-swap fails: a buoy conflict mark lands on its link to S1,
 *             "expected S1, found S2", and the one-line rule appears
 *   retry     Writer 2 re-applies its changes on top of S2: its stale link to S1 is cut (a quiet
 *             stub from S1 to the conflict mark stays), a new dashed link joins it to S2, and its
 *             snapshot is now S3
 *   commit    S3 is committed (buoy: new) and becomes current
 * Writer 2's node never moves: its data files are reused; only its parent (the base) changes.
 */
(function () {
  var STEPS = ['baseline', 'w1-wins', 'w2-fails', 'retry', 'commit'];

  var G = {
    cy: 660, size: 72,
    s1: 420, a: 820, b: 1220,                          // S1, Writer 1's node, Writer 2's node
    swoopY: 820,                                       // lowest point of Writer 2's link to S1
    tagY: 742,                                         // baseline of "current" under the ring
    chipGap: 10
  };

  Deck.register('conflict', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var linksG = one('.cf-links'), nodesG = one('.cf-nodes'), ptrG = one('.cf-pointers'), marksG = one('.cf-marks');
      var half = G.size / 2, top = G.cy - half, y = G.cy;

      // Links. Writer 1's runs straight from S1; Writer 2's swoops under Writer 1's node.
      var linkA = Kit.svg(linksG, 'path', { 'class': 'snap-link is-pending', d: 'M' + (G.s1 + half) + ',' + y + ' H' + (G.a - half) });
      var linkASolid = Kit.svg(linksG, 'path', { 'class': 'snap-link', d: linkA.getAttribute('d') });
      // It is two paths that meet under the conflict mark: after the retry the part that reaches
      // Writer 2's node is cut, and the part from S1 stays as a quiet stub ending at the mark.
      var sy = G.swoopY;
      var swoopFrom = Kit.svg(linksG, 'path', { 'class': 'snap-link is-pending', d:
        'M' + (G.s1 + half) + ',' + y + ' C' + (G.s1 + 180) + ',' + y + ' ' + (G.a - 220) + ',' + sy + ' ' + (G.a - 60) + ',' + sy +
        ' H' + G.a });
      var swoopTo = Kit.svg(linksG, 'path', { 'class': 'snap-link is-pending', d:
        'M' + G.a + ',' + sy + ' H' + (G.a + 60) + ' C' + (G.b - 120) + ',' + sy + ' ' + G.b + ',' + (sy - 30) + ' ' + G.b + ',' + (y + half) });
      var linkB = Kit.svg(linksG, 'path', { 'class': 'snap-link is-pending', d: 'M' + (G.a + half) + ',' + y + ' H' + (G.b - half) });
      var linkBSolid = Kit.svg(linksG, 'path', { 'class': 'snap-link', d: linkB.getAttribute('d') });

      // Snapshots: S1, and each writer's node as pending, then committed.
      Kit.snap(nodesG, G.s1, y, 'S1');
      var aPending = Kit.snap(nodesG, G.a, y, 'S2', { cls: 'is-pending' });
      var aDone = Kit.snap(nodesG, G.a, y, 'S2', { cls: 'is-new' });
      var bPending = Kit.snap(nodesG, G.b, y, 'S2', { cls: 'is-pending' });
      var bLabel3 = Kit.svg(bPending, 'text', { x: G.b, y: y + 8.5 }, 'S3');   // after the retry
      gsap.set(bLabel3, { autoAlpha: 0 });   // hidden until the retry; the retry's .to starts from here
      var bDone = Kit.snap(nodesG, G.b, y, 'S3', { cls: 'is-new' });

      // The current marker (ring + "current"), moved from S1 to S2 to S3.
      var marker = Kit.svg(marksG, 'g', { 'class': 'cf-marker', transform: 'translate(0 0)' });
      var ringHolder = Kit.svg(marker, 'g', { 'class': 'snap is-current' });
      Kit.svg(ringHolder, 'rect', { 'class': 'snap-ring', x: G.s1 - half - 8, y: top - 8, width: G.size + 16, height: G.size + 16, rx: 16 });
      Kit.svg(marker, 'text', { 'class': 'd-label is-quiet is-middle', x: G.s1, y: G.tagY }, 'current');

      // The conflict: a buoy cross on Writer 2's stale link, and what the swap found.
      var mark = Kit.svg(marksG, 'svg', { 'class': 'check is-conflict', x: G.a - 28, y: sy - 28, width: 56, height: 56, viewBox: '0 0 56 56' });
      var markBox = Kit.svg(mark, 'rect', { 'class': 'check-box', x: 2, y: 2, width: 52, height: 52, rx: 12 });
      var markCross = Kit.svg(mark, 'path', { 'class': 'check-cross', d: 'M18,18 L38,38 M38,18 L18,38' });
      var found = Kit.svg(marksG, 'text', { 'class': 'd-label is-big is-middle', x: G.a, y: sy + 74 }, 'expected S1, found S2');

      // Each writer points at the snapshot it is building.
      function attach(chipSel, x) {
        var chip = one(chipSel);
        var p = Kit.pointer(ptrG, { x: x, y: Kit.box(chip).b + G.chipGap }, { x: x, y: top });
        return { chip: chip, line: p.line, dot: p.dot };
      }
      var w1 = attach('.cf-chip-w1', G.a);
      var w2 = attach('.cf-chip-w2', G.b);
      var rule = one('.cf-rule');
      var labelS2 = bPending.label;

      function moveMarker(tl, toX, pos) {
        tl.to(marker, { attr: { transform: 'translate(' + (toX - G.s1) + ' 0)' }, duration: 0.6, ease: 'power1.inOut' }, pos);
      }

      var tl = gsap.timeline({ paused: true });

      // 1. Both writers start from S1, the current snapshot, and each builds its own S2.
      Kit.fade(tl, [w1.chip, w2.chip], { duration: 0.35, stagger: 0.12 });
      Kit.draw(tl, [w1.line, w2.line], { duration: 0.4, stagger: 0.12 }, '-=0.2');
      Kit.fade(tl, [w1.dot, w2.dot], { duration: 0.2, stagger: 0.12 }, '-=0.15');
      Kit.fade(tl, [linkA, swoopFrom, swoopTo], { duration: 0.35, stagger: 0.06 }, '-=0.1');   // dashed: fade, not draw
      Kit.enter(tl, [aPending, bPending], { y: 10, duration: 0.4, stagger: 0.12 }, '<');
      tl.addLabel('baseline');

      // 2. Writer 1 commits first: the catalog's pointer swaps from S1 to its S2.
      Kit.fade(tl, [aDone, linkASolid], { duration: 0.35 });
      tl.to([aPending, linkA], { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut' }, '<');
      moveMarker(tl, G.a, '-=0.1');
      tl.addLabel('w1-wins');

      // 3. Writer 2 tries to swap S1 for its S2, but the pointer now says S2: the swap fails.
      Kit.fade(tl, markBox, { duration: 0.3 });
      Kit.draw(tl, markCross, { duration: 0.4, ease: 'power2.out' }, '<0.1');
      Kit.enter(tl, found, { y: 10 }, '<');
      Kit.enter(tl, rule, {}, '-=0.2');
      tl.addLabel('w2-fails');

      // 4. Writer 2 re-applies its changes on top of S2: same node, new parent, now S3.
      tl.to(swoopTo, { autoAlpha: 0, duration: 0.35, ease: 'power1.inOut' });
      tl.to(swoopFrom, { stroke: token('--abyss-40'), duration: 0.4, ease: 'power1.inOut' }, '<');
      Kit.fade(tl, linkB, { duration: 0.4 }, '<0.1');
      tl.to(labelS2, { autoAlpha: 0, duration: 0.25, ease: 'power1.inOut' }, '<0.1');
      tl.to(bLabel3, { autoAlpha: 1, duration: 0.25, ease: 'power2.out' }, '>');
      tl.addLabel('retry');

      // 5. This time the swap succeeds: S3 is committed and current.
      Kit.fade(tl, [bDone, linkBSolid], { duration: 0.35 });
      tl.to([bPending, linkB], { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut' }, '<');
      moveMarker(tl, G.b, '-=0.1');
      tl.addLabel('commit');
      return tl;
    }
  });
})();
