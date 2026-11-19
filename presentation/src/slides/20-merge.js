/*
 * Slide 20, MERGE sorts changes into updates and inserts: notebook 03's MERGE INTO on the lab
 * table. Steps:
 *   statement    the statement types out; the target table appears with its 1,200 rows
 *   source       the source, event_changes, appears: 15 rows (ids of the real corrections file,
 *                ordered by event time); the USING line is highlighted
 *   matched      WHEN MATCHED: the 8 rows whose event_id is already in the table move to the
 *                update lane and flow into the table; the count stays 1,200 (they replace rows)
 *   not-matched  WHEN NOT MATCHED: the 7 late events move to the insert lane; the count ticks
 *                to 1,207 (buoy: a changed number)
 *   commit       one statement, one commit
 * Tokens move with attribute transforms (translate strings), so seeks stay exact.
 */
(function () {
  var STEPS = ['statement', 'source', 'matched', 'not-matched', 'commit'];

  // The 15 changes in data/corrections/corrections.json, ordered by event_ts.
  var IDS = ['late_04', 'e0060', 'late_05', 'late_07', 'e0306', 'e0416', 'e0474', 'e0482',
    'e0562', 'e0721', 'late_06', 'late_02', 'late_01', 'e1063', 'late_03'];

  // With these positions every row's straight path clears the code panel, the labels and the
  // target (measured frame by frame during the moves).
  var G = {
    tok: { w: 126, h: 44, rx: 10 },
    pitch: { x: 138, y: 56 },
    source: { x: 1110, y: 346, cols: 5 },              // top-left of the source grid
    lanes: [{ x: 880, y: 640 }, { x: 880, y: 790 }],   // top-left of each lane grid (4 columns)
    laneCols: 4,
    table: { x: 1560, y: 730, w: 220, h: 104 }          // the target table glyph
  };

  Deck.register('merge', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var tokG = one('.mg-tokens'), arrowG = one('.mg-arrows');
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
      var target = Kit.svg(arrowG, 'g', { 'class': 'mg-table' });
      Kit.use(target, 'g-table', G.table.x, G.table.y, G.table.w, G.table.h);
      var num = Kit.odometer(one('.mg-num'), '1,200');

      // ---- Source tokens in a 5-column grid; each knows its lane cell.
      var laneFill = [0, 0];
      // Paint order: slots, then the late events, then the corrections, so the rows that move in a
      // step pass over the rows that stay (the corrections move first).
      var slotG = Kit.svg(tokG, 'g', { 'class': 'mg-slots' });
      var lateG = Kit.svg(tokG, 'g'), correctionG = Kit.svg(tokG, 'g');
      var laneG = [correctionG, lateG];                  // by lane: 0 update, 1 insert
      var tokens = IDS.map(function (id, i) {
        var sx = G.source.x + (i % G.source.cols) * P.x;
        var sy = G.source.y + Math.floor(i / G.source.cols) * P.y;
        var lane = id.indexOf('late') === 0 ? 1 : 0;
        var n = laneFill[lane]++;
        var lx = G.lanes[lane].x + (n % G.laneCols) * P.x;
        var ly = G.lanes[lane].y + Math.floor(n / G.laneCols) * P.y;
        var slot = Kit.svg(slotG, 'rect', { 'class': 'mg-slot', x: sx, y: sy, width: T.w, height: T.h, rx: T.rx });
        // The outer group enters (GSAP y); the inner one moves (attribute transform).
        var g = Kit.svg(laneG[lane], 'g', { 'class': 'mg-token' });
        var mover = Kit.svg(g, 'g', { transform: 'translate(0 0)' });
        Kit.svg(mover, 'rect', { x: sx, y: sy, width: T.w, height: T.h, rx: T.rx });
        Kit.svg(mover, 'text', { x: sx + T.w / 2, y: sy + T.h / 2 + 8 }, id);
        return { g: g, mover: mover, slot: slot, lane: lane, to: 'translate(' + (lx - sx) + ' ' + (ly - sy) + ')' };
      });
      function inLane(k) { return tokens.filter(function (t) { return t.lane === k; }); }

      // ---- Arrows from each lane into the table.
      function laneArrow(k, endY) {
        var cols = G.laneCols, rows = Math.ceil(inLane(k).length / cols);
        var a = { x: G.lanes[k].x + cols * P.x + 6, y: G.lanes[k].y + (rows * P.y - (P.y - T.h)) / 2 };
        var b = { x: G.table.x - 14, y: endY };
        var mid = (a.x + b.x) / 2;
        var line = Kit.svg(arrowG, 'path', { 'class': 'arrow',
          d: 'M' + a.x + ',' + a.y + ' C' + mid + ',' + a.y + ' ' + mid + ',' + b.y + ' ' + b.x + ',' + b.y });
        var head = Kit.svg(arrowG, 'path', { 'class': 'arrow-head', d: 'M-16,-9 L0,0 L-16,9 Z',
          transform: 'translate(' + (G.table.x - 2) + ' ' + endY + ')' });
        return { line: line, head: head };
      }
      var arrow1 = laneArrow(0, G.table.y + 36);
      var arrow2 = laneArrow(1, G.table.y + 76);

      function move(tl, list, pos) {
        list.forEach(function (t, i) {
          tl.fromTo(t.mover, { attr: { transform: 'translate(0 0)' } },
            { attr: { transform: t.to }, duration: 0.6, ease: 'power1.inOut', immediateRender: false },
            i === 0 ? pos : '<0.06');
        });
      }

      var tl = gsap.timeline({ paused: true });

      // 1. The statement: target, source, the key, and what to do in each case.
      Kit.type(tl, lines, { duration: 0.32, stagger: 0.16 });
      Kit.enter(tl, [one('.mg-target'), target, one('.mg-counter')], { stagger: 0.06 }, '-=0.1');
      tl.addLabel('statement');

      // 2. The source: event_changes, 15 rows.
      Kit.fade(tl, band, { duration: 0.3 });
      Kit.fade(tl, one('.mg-source'), { duration: 0.3 }, '<');
      Kit.enter(tl, tokens.map(function (t) { return t.g; }), { y: 10, duration: 0.35, stagger: 0.04 }, '<0.1');
      // The dashed slots behind the tokens show where each source row was once it has moved.
      Kit.fade(tl, tokens.map(function (t) { return t.slot; }), { duration: 0.2 }, '>');
      tl.addLabel('source');

      // 3. WHEN MATCHED: the 8 corrections replace their rows; the count doesn't change.
      tl.fromTo(band, { top: bandTop(1) }, { top: bandTop(3), duration: 0.4, ease: 'power1.inOut', immediateRender: false });
      Kit.enter(tl, one('.mg-lane-1'), {}, '<');
      move(tl, inLane(0), '-=0.1');
      Kit.draw(tl, arrow1.line, { duration: 0.4 }, '-=0.2');
      Kit.fade(tl, arrow1.head, { duration: 0.15 }, '-=0.1');
      tl.addLabel('matched');

      // 4. WHEN NOT MATCHED: the 7 late events are added; 1,200 becomes 1,207.
      tl.fromTo(band, { top: bandTop(3) }, { top: bandTop(4), duration: 0.4, ease: 'power1.inOut', immediateRender: false });
      Kit.enter(tl, one('.mg-lane-2'), {}, '<');
      move(tl, inLane(1), '-=0.1');
      Kit.draw(tl, arrow2.line, { duration: 0.4 }, '-=0.2');
      Kit.fade(tl, arrow2.head, { duration: 0.15 }, '-=0.1');
      tl.fromTo(num, { color: token('--abyss') }, { color: token('--buoy'), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, '-=0.05');
      Kit.roll(tl, num, '1,207', {}, '<');
      tl.addLabel('not-matched');

      // 5. One commit: all 15 changes, or none.
      Kit.enter(tl, one('.mg-commit'));
      tl.addLabel('commit');
      return tl;
    }
  });
})();
