/*
 * Slide 22, branches and tags give snapshots names (a git-like graph). Step 0: main, S1 to S4, S4
 * current, and an empty Spark SQL panel. Each step types the statement that makes it happen:
 *   branch  CREATE BRANCH audit RETAIN 7 DAYS: a new name, "audit", pointing at S4 (no new data)
 *   write   DELETE FROM ….branch_audit: a snapshot on the branch only (buoy: new); the audit name
 *           moves to it (its pointer turns buoy while it moves); main stays on S4. The name
 *           drops first and then slides across, so it passes below the fork link and S5
 *   tag     CREATE TAG `eom-2026-10` AS OF VERSION … RETAIN 180 DAYS: a fixed name on S2
 * A ref is a mono name plus its retention, joined to its snapshot by a pointer: from above for
 * main and the tag, from below for the branch.
 */
(function () {
  var STEPS = ['branch', 'write', 'tag'];

  var G = {
    size: 72,
    main: { cy: 360, xs: [156, 436, 716, 996] },      // S1..S4 on main (S1 on the 120px margin)
    branch: { cx: 1276, cy: 500 },                     // the audit branch's own snapshot
    tagged: 1,                                         // the tag sits on S2
    refAbove: 268,                                     // baseline of names above the main row
    refBelowGap: 66,                                   // node bottom to the baseline of a name below
    gap: 14                                            // between a name and its retention
  };

  Deck.register('branches-tags', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var linksG = one('.bt-links'), nodesG = one('.bt-nodes'), refsG = one('.bt-refs');
      var half = G.size / 2, M = G.main, B = G.branch;
      var mainTop = M.cy - half, s4 = M.xs[3];

      // ---- Main: S1..S4, S4 current.
      M.xs.forEach(function (x, i) {
        if (i > 0) Kit.svg(linksG, 'path', { 'class': 'snap-link', d: 'M' + (M.xs[i - 1] + half) + ',' + M.cy + ' H' + (x - half) });
        Kit.snap(nodesG, x, M.cy, 'S' + (i + 1), { cls: i === 3 ? 'is-current' : '' });
      });

      // A ref: name (+ retention) centred on x, on one baseline.
      function ref(parent, x, baseline, name, keep) {
        var g = Kit.svg(parent, 'g', { 'class': 'bt-ref' });
        var n = Kit.svg(g, 'text', { 'class': 'bt-ref-name', x: 0, y: baseline }, name);
        var k = keep ? Kit.svg(g, 'text', { 'class': 'd-label is-quiet', x: 0, y: baseline }, keep) : null;
        var wn = n.getComputedTextLength(), wk = k ? k.getComputedTextLength() + G.gap : 0;
        var x0 = x - (wn + wk) / 2;
        n.setAttribute('x', x0);
        if (k) k.setAttribute('x', x0 + wn + G.gap);
        return g;
      }
      // A pointer from a name above down to a node's top, or from a name below up to its bottom.
      function down(parent, x, baseline, cls) {
        return Kit.pointer(parent, { x: x, y: baseline + 12 }, { x: x, y: mainTop }, cls);
      }

      // ---- main, named above S4.
      ref(refsG, s4, G.refAbove, 'main');
      down(refsG, s4, G.refAbove);

      // ---- The audit branch: a name under S4, which later moves under its own snapshot.
      var nodeBottom = M.cy + half;
      // Two groups: the outer one moves down, the inner one across (each an attribute transform).
      var audit = Kit.svg(refsG, 'g', { 'class': 'bt-audit', transform: 'translate(0 0)' });
      var auditX = Kit.svg(audit, 'g', { transform: 'translate(0 0)' });
      var auditName = ref(auditX, s4, nodeBottom + G.refBelowGap, 'audit', 'kept 7 days');
      var auditPtr = Kit.pointer(auditX, { x: s4, y: nodeBottom + G.refBelowGap - 30 }, { x: s4, y: nodeBottom });
      var drop = 'translate(0 ' + (B.cy - M.cy) + ')', across = 'translate(' + (B.cx - s4) + ' 0)';

      // Its own snapshot, forked from S4: the table's fifth snapshot, seen only by the branch.
      var fork = Kit.svg(linksG, 'path', { 'class': 'snap-link', d: 'M' + (s4 + half) + ',' + M.cy +
        ' C' + (s4 + half + 90) + ',' + M.cy + ' ' + (B.cx - half - 90) + ',' + B.cy + ' ' + (B.cx - half) + ',' + B.cy });
      var s5 = Kit.snap(nodesG, B.cx, B.cy, 'S5', { cls: 'is-new' });

      // ---- The tag on S2.
      var tagX = M.xs[G.tagged];
      var tag = Kit.svg(refsG, 'g', { 'class': 'bt-tag' });
      ref(tag, tagX, G.refAbove, 'eom-2026-10', 'kept 180 days');
      var tagPtr = down(tag, tagX, G.refAbove);

      // ---- Code: each step types its own statement.
      var lines = Array.prototype.slice.call(el.querySelectorAll('.bt-code .code-line'));
      var typing = { duration: 0.32, stagger: 0.16 };

      var tl = gsap.timeline({ paused: true });

      // 1. CREATE BRANCH: a second name for the current snapshot. No data is written.
      Kit.type(tl, lines.slice(0, 2), typing);
      Kit.fade(tl, auditName, { duration: 0.35 }, '-=0.05');
      Kit.draw(tl, auditPtr.line, { duration: 0.3 }, '<');
      Kit.fade(tl, auditPtr.dot, { duration: 0.15 }, '-=0.05');
      Kit.enter(tl, one('.bt-def-branch'), {}, '<');
      tl.addLabel('branch');

      // 2. A write to the branch commits a snapshot that only the branch sees; the name moves on.
      Kit.type(tl, lines.slice(2, 4), typing);
      Kit.draw(tl, fork, { duration: 0.45 }, '-=0.05');
      Kit.enter(tl, s5, { y: 10, duration: 0.4 }, '-=0.15');
      tl.addLabel('move', '-=0.1');
      tl.fromTo(auditPtr.line, { stroke: token('--current') }, { stroke: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'move');
      tl.fromTo(auditPtr.dot, { fill: token('--current') }, { fill: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'move');
      // Down first, across 0.25 s later: the name stays below the fork link and clear of S5.
      tl.fromTo(audit, { attr: { transform: 'translate(0 0)' } },
        { attr: { transform: drop }, duration: 0.6, ease: 'power1.inOut', immediateRender: false }, 'move+=0.15');
      tl.fromTo(auditX, { attr: { transform: 'translate(0 0)' } },
        { attr: { transform: across }, duration: 0.6, ease: 'power1.inOut', immediateRender: false }, 'move+=0.4');
      tl.addLabel('write');

      // 3. CREATE TAG: a fixed name for an older snapshot, kept for 180 days.
      Kit.type(tl, lines.slice(4), typing);
      Kit.fade(tl, tag.querySelectorAll('text'), { duration: 0.35 }, '-=0.05');
      Kit.draw(tl, tagPtr.line, { duration: 0.3 }, '<');
      Kit.fade(tl, tagPtr.dot, { duration: 0.15 }, '-=0.05');
      Kit.enter(tl, one('.bt-def-tag'), {}, '<');
      tl.addLabel('tag');
      return tl;
    }
  });
})();
