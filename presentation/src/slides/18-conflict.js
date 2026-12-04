/*
 * Two writers, one commit at a time (optimistic concurrency), told as four numbered steps on the
 * left and one drawing on the right. Drafts sit above a local waterline; the table's committed
 * snapshots sit below it, S1 current at step 0. A draft drops into the chain when it commits.
 *   start       both writers appear with a dashed draft, each tagged "based on S1"
 *   w1-commits  Writer 1's draft drops into the chain as S2; "current" moves to S2
 *   w2-refused  Writer 2's draft dips towards the table and bounces back, marked "refused"
 *   retry       its tag becomes "based on S2", the draft drops in as S3; "current" moves to S3
 */
(function () {
  var STEPS = ['start', 'w1-commits', 'w2-refused', 'retry'];

  var G = {
    size: 72,
    draftY: 430, chainY: 700,                          // centres of a draft and of a committed snapshot
    s1: 900, a: 1200, b: 1500,                         // S1, Writer 1's column, Writer 2's column
    tagY: 782,                                         // baseline of "current" under the ring
    chipGap: 10
  };

  Deck.register('conflict', {
    steps: STEPS,
    auto: { delay: 1.6, hold: 2.2, replay: 5 },   // plays by itself; see engine.js

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var linksG = one('.cf-links'), nodesG = one('.cf-nodes'), ptrG = one('.cf-pointers'), marksG = one('.cf-marks');
      var half = G.size / 2, drop = G.chainY - G.draftY;

      // The chain: S1, and the links that S2 and S3 add when they commit.
      Kit.snap(nodesG, G.s1, G.chainY, 'S1');
      var linkA = Kit.svg(linksG, 'path', { 'class': 'snap-link', d: 'M' + (G.s1 + half) + ',' + G.chainY + ' H' + (G.a - half) });
      var linkB = Kit.svg(linksG, 'path', { 'class': 'snap-link', d: 'M' + (G.a + half) + ',' + G.chainY + ' H' + (G.b - half) });

      // A writer's change: a dashed draft that becomes a committed snapshot. Both are drawn at
      // the draft position inside one group, which moves down by `drop` on commit.
      function change(x, label) {
        var g = Kit.svg(nodesG, 'g', { 'class': 'cf-change' });
        var draft = Kit.snap(g, x, G.draftY, 'new', { cls: 'is-pending' });
        var done = Kit.snap(g, x, G.draftY, label, { cls: 'is-new' });
        return { g: g, draft: draft, done: done };
      }
      var a = change(G.a, 'S2');
      var b = change(G.b, 'S3');

      // Each writer's pointer to the snapshot it committed, drawn when the draft lands.
      function reach(chipSel, x) {
        var chip = one(chipSel);
        var p = Kit.pointer(ptrG, { x: x, y: Kit.box(chip).b + G.chipGap }, { x: x, y: G.chainY - half });
        return { chip: chip, line: p.line, dot: p.dot };
      }
      var w1 = reach('.cf-chip-w1', G.a);
      var w2 = reach('.cf-chip-w2', G.b);

      // The current marker (ring + "current"), moved from S1 to S2 to S3.
      var marker = Kit.svg(marksG, 'g', { 'class': 'cf-marker', transform: 'translate(0 0)' });
      var ringHolder = Kit.svg(marker, 'g', { 'class': 'snap is-current' });
      Kit.svg(ringHolder, 'rect', { 'class': 'snap-ring', x: G.s1 - half - 8, y: G.chainY - half - 8, width: G.size + 16, height: G.size + 16, rx: 16 });
      Kit.svg(marker, 'text', { 'class': 'd-label is-quiet is-middle', x: G.s1, y: G.tagY }, 'current');
      function moveMarker(tl, toX, pos) {
        tl.to(marker, { attr: { transform: 'translate(' + (toX - G.s1) + ' 0)' }, duration: 0.6, ease: 'power1.inOut' }, pos);
      }

      // The refusal: a buoy cross beside Writer 2's draft (the word "refused" is in the markup).
      var mark = Kit.svg(marksG, 'svg', { 'class': 'check is-conflict', x: G.b + half + 14, y: G.draftY - 22, width: 44, height: 44, viewBox: '0 0 56 56' });
      var markBox = Kit.svg(mark, 'rect', { 'class': 'check-box', x: 2, y: 2, width: 52, height: 52, rx: 12 });
      var markCross = Kit.svg(mark, 'path', { 'class': 'check-cross', d: 'M18,18 L38,38 M38,18 L18,38' });
      var refused = one('.cf-refused');

      var tagA = one('.cf-tag-w1'), tagB = one('.cf-tag-w2'), tagB2 = one('.cf-tag-w2b');

      // A draft drops into the chain: the group moves, dashed turns solid, its link and the
      // writer's pointer are drawn.
      function commit(tl, c, link, w, pos) {
        tl.to(c.g, { y: drop, duration: 0.7, ease: 'power2.inOut' }, pos);
        tl.to(c.draft, { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut' }, '<0.3');
        Kit.fade(tl, c.done, { duration: 0.3 }, '<');
        Kit.draw(tl, link, { duration: 0.4 }, '-=0.25');
        Kit.draw(tl, w.line, { duration: 0.4 }, '<');
        Kit.fade(tl, w.dot, { duration: 0.2 }, '-=0.1');
      }
      function story(tl, n, pos) { Kit.enter(tl, one('.cf-step-' + n), { y: 10, duration: 0.4 }, pos); }

      gsap.set([a.done, b.done], { autoAlpha: 0 });   // only the dashed drafts show until a commit

      var tl = gsap.timeline({ paused: true });

      // 1. Both writers start from S1 and prepare a change on the side.
      story(tl, 1);
      Kit.fade(tl, [w1.chip, w2.chip], { duration: 0.35, stagger: 0.12 }, '<');
      Kit.enter(tl, [a.draft, b.draft], { y: -10, duration: 0.4, stagger: 0.12 }, '-=0.2');
      Kit.fade(tl, [tagA, tagB], { duration: 0.3, stagger: 0.12 }, '-=0.25');
      tl.addLabel('start');

      // 2. Writer 1 commits first: its draft becomes S2 and the table moves on.
      story(tl, 2);
      tl.to(tagA, { autoAlpha: 0, duration: 0.25, ease: 'power1.inOut' }, '<');
      commit(tl, a, linkA, w1, '<0.1');
      moveMarker(tl, G.a, '-=0.3');
      tl.addLabel('w1-commits');

      // 3. Writer 2 tries to commit on top of S1 and is refused: the draft dips and comes back.
      story(tl, 3);
      tl.to(b.g, { y: 46, duration: 0.3, ease: 'power2.in' }, '<0.1');
      tl.to(b.g, { y: 0, duration: 0.45, ease: 'back.out(2.5)' });
      Kit.fade(tl, markBox, { duration: 0.25 }, '<');
      Kit.draw(tl, markCross, { duration: 0.3, ease: 'power2.out' }, '<0.1');
      Kit.fade(tl, refused, { duration: 0.3 }, '<');
      tl.addLabel('w2-refused');

      // 4. Writer 2 re-applies its change on top of S2 and commits it as S3; then the takeaway.
      story(tl, 4);
      tl.to([mark, refused, tagB], { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut' }, '<');
      Kit.fade(tl, tagB2, { duration: 0.3 }, '-=0.05');
      tl.to(tagB2, { autoAlpha: 0, duration: 0.25, ease: 'power1.inOut' }, '+=0.6');
      commit(tl, b, linkB, w2, '<0.1');
      moveMarker(tl, G.b, '-=0.3');
      Kit.enter(tl, one('.cf-rule'), { duration: 0.4 }, '-=0.1');
      tl.addLabel('retry');
      return tl;
    }
  });
})();
