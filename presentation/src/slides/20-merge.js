/*
 * Slide 20, MERGE sorts changes into updates and inserts: notebook 03's MERGE INTO on the lab
 * table. The target sits beside the statement; below it, the source in the middle, the update lane
 * on the left and the insert lane on the right. Steps:
 *   statement    the statement types out; the target table appears with its 1,200 rows
 *   source       the source, event_changes, appears: its 15 rows in file order (the real ids of
 *                data/corrections/corrections.json); the USING line is highlighted
 *   matched      WHEN MATCHED: the 8 rows whose event_id is already in the table move left into
 *                the update lane; the count stays 1,200 (they replace rows)
 *   not-matched  WHEN NOT MATCHED: the 7 late events move right into the insert lane; the count
 *                rolls to 1,207 (buoy: a changed number)
 *   commit       one statement, one commit
 *
 * No row crosses another. In file order every grid row holds its corrections to the left of its
 * late events (the third row is the only mixed one), so each group moves as one rigid block
 * sideways, away from the rows that stay: a row never passes a parked or a flying row. Inside a
 * block the leading column starts first (a 60 ms stagger), so the gaps between rows only widen.
 * A dimmed copy of each row fades in where it was once its block has left: the source is read,
 * not used up. Moves are attribute transforms (translate strings), so seeks stay exact.
 */
(function () {
  var STEPS = ['statement', 'source', 'matched', 'not-matched', 'commit'];

  // The 15 rows of data/corrections/corrections.json, in file order (also event_id order).
  var IDS = ['e0060', 'e0306', 'e0416', 'e0474', 'e0482', 'e0562', 'e0721', 'e1063',
    'late_01', 'late_02', 'late_03', 'late_04', 'late_05', 'late_06', 'late_07'];

  var G = {
    tok: { w: 126, h: 44, rx: 10 },
    pitch: { x: 138, y: 56 },
    cols: 3,
    top: 706,                                          // first row of every grid
    x: { update: 120, source: 722, insert: 1326 },     // left edge of each grid (same rows)
    table: { x: 1110, y: 312, w: 220, h: 104 },        // the target table glyph
    stagger: 0.06,                                     // between columns of a moving block
    move: 0.75                                         // one row's move
  };

  Deck.register('merge', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var tokG = one('.mg-tokens');
      var T = G.tok, P = G.pitch;

      // ---- Code panel: the highlight band, placed on a line by the module.
      var code = one('.mg-code');
      var lines = Array.prototype.slice.call(code.querySelectorAll('.code-line'));
      var band = document.createElement('span');
      band.className = 'code-band';
      band.style.left = '22px';
      band.style.width = (code.clientWidth - 44) + 'px';
      band.style.height = (lines[0].offsetHeight + 4) + 'px';
      band.style.top = (lines[1].offsetTop - 2) + 'px';
      code.insertBefore(band, lines[0]);
      function bandTop(i) { return lines[i].offsetTop - 2; }

      // ---- The target: name, table glyph, row count.
      var target = Kit.svg(one('.mg-table'), 'g');
      Kit.use(target, 'g-table', G.table.x, G.table.y, G.table.w, G.table.h);
      var num = Kit.odometer(one('.mg-num'), '1,200');

      // ---- Source rows: a dimmed copy (below) and the moving token (above) in each grid cell.
      var ghostG = Kit.svg(tokG, 'g', { 'class': 'mg-ghosts' });
      function box(parent, cls, x, y, id) {
        var g = Kit.svg(parent, 'g', cls ? { 'class': cls } : {});
        Kit.svg(g, 'rect', { x: x, y: y, width: T.w, height: T.h, rx: T.rx });
        Kit.svg(g, 'text', { x: x + T.w / 2, y: y + T.h / 2 + 8 }, id);
        return g;
      }
      var rows = IDS.map(function (id, i) {
        var col = i % G.cols, x = G.x.source + col * P.x, y = G.top + Math.floor(i / G.cols) * P.y;
        var insert = id.indexOf('late') === 0;
        var ghost = box(ghostG, 'mg-ghost', x, y, id);
        var g = Kit.svg(tokG, 'g', { 'class': 'mg-token' });           // enters (GSAP y)
        var mover = Kit.svg(g, 'g', { transform: 'translate(0 0)' });  // moves (attribute transform)
        box(mover, '', x, y, id);
        return { g: g, mover: mover, ghost: ghost, col: col, insert: insert,
          to: 'translate(' + ((insert ? G.x.insert : G.x.update) - G.x.source) + ' 0)' };
      });
      var updates = rows.filter(function (r) { return !r.insert; });
      var inserts = rows.filter(function (r) { return r.insert; });

      // A block moves sideways from the label `at`; the column nearest its lane starts first.
      // The dimmed copies appear once the whole block has left the source.
      function move(tl, list, leftward, at) {
        list.forEach(function (r) {
          var rank = leftward ? r.col : (G.cols - 1 - r.col);
          tl.fromTo(r.mover, { attr: { transform: 'translate(0 0)' } },
            { attr: { transform: r.to }, duration: G.move, ease: 'power1.inOut', immediateRender: false },
            at + '+=' + (rank * G.stagger));
        });
        Kit.fade(tl, list.map(function (r) { return r.ghost; }), { duration: 0.3 },
          at + '+=' + (G.move + (G.cols - 1) * G.stagger - 0.1));
      }

      var tl = gsap.timeline({ paused: true });

      // 1. The statement: target, source, the key, and what to do in each case.
      Kit.type(tl, lines, { duration: 0.32, stagger: 0.16 });
      Kit.enter(tl, [one('.mg-target'), target, one('.mg-counter')], { stagger: 0.06 }, '-=0.1');
      tl.addLabel('statement');

      // 2. The source: event_changes, 15 rows.
      Kit.fade(tl, band, { duration: 0.3 });
      Kit.enter(tl, one('.mg-source'), {}, '<');
      Kit.enter(tl, rows.map(function (r) { return r.g; }), { y: 10, duration: 0.35, stagger: 0.04 }, '<0.1');
      tl.addLabel('source');

      // 3. WHEN MATCHED: the 8 corrections move left and replace their rows; the count stays.
      tl.fromTo(band, { top: bandTop(1) }, { top: bandTop(3), duration: 0.4, ease: 'power1.inOut', immediateRender: false });
      Kit.enter(tl, one('.mg-lane-1'), {}, '<');
      tl.addLabel('go-update', '-=0.15');
      move(tl, updates, true, 'go-update');
      tl.addLabel('matched');

      // 4. WHEN NOT MATCHED: the 7 late events move right and are added; 1,200 becomes 1,207.
      tl.fromTo(band, { top: bandTop(3) }, { top: bandTop(4), duration: 0.4, ease: 'power1.inOut', immediateRender: false });
      Kit.enter(tl, one('.mg-lane-2'), {}, '<');
      tl.addLabel('go-insert', '-=0.15');
      move(tl, inserts, false, 'go-insert');
      tl.fromTo(num, { color: token('--abyss') }, { color: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, 'go-insert+=0.6');
      Kit.roll(tl, num, '1,207', {}, 'go-insert+=0.6');
      tl.addLabel('not-matched');

      // 5. One commit: all 15 changes, or none.
      Kit.enter(tl, one('.mg-commit'));
      tl.addLabel('commit');
      return tl;
    }
  });
})();
