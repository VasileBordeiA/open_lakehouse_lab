/*
 * Slide 32, from raw JSON to a model: the course as one path of eight stages, with the notebook
 * for each stage bracketed under it. Step 0 shows the whole path, quiet: the map. Each step draws
 * the path on to the stages it reaches (current), and the table's event count under it says what
 * happened (a Kit.odometer: buoy while the number changes, abyss again once it has):
 *   raw      raw JSON (01): 1,212 events from three raw JSON files
 *   clean    clean (01): the count rolls to 1,200; 12 rejected (4 bots, 4 tests, 4 negative
 *            quantities)
 *   table    Iceberg table (01) and Trino (02): saved as one table, and Trino counts the same rows
 *   merge    MERGE and new columns (03): the count rolls to 1,207 (8 corrections, 7 late events),
 *            then 2 new columns
 *   history  time travel (03): the first snapshot still reads 1,200
 *   ml       ML (04): 300 sessions to learn from, AUC 0.845 (new numbers, not changed ones: no buoy)
 * The numbers are the notebooks' checkpoints and the executed solutions (see the notes).
 * Notes under the counter crossfade in one place; every show or hide is an explicit fromTo, so
 * seeks restore each step exactly.
 */
(function () {
  var STEPS = ['raw', 'clean', 'table', 'merge', 'history', 'ml'];

  var G = {
    y: 380, x0: 190, pitch: 220, r: 12,                          // the path and its stops
    stages: ['raw JSON', 'clean', 'Iceberg table', 'Trino', 'MERGE', 'new columns', 'time travel', 'ML'],
    labelY: 438,                                                  // stage names (baseline)
    books: [{ n: '01', from: 0, to: 2 }, { n: '02', from: 3, to: 3 },
      { n: '03', from: 4, to: 6 }, { n: '04', from: 7, to: 7 }],
    book: { y: 470, tick: 10, pad: 60, labelY: 508 }              // notebook brackets under the names
  };

  Deck.register('journey', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var pathG = one('.jr-path'), booksG = one('.jr-books');
      function sx(i) { return G.x0 + i * G.pitch; }
      var last = G.stages.length - 1;

      // ---- The map: a quiet line through quiet stops, the stage names, the notebook brackets.
      Kit.svg(pathG, 'path', { 'class': 'jr-base', d: 'M' + sx(0) + ',' + G.y + ' H' + sx(last) });
      var segs = [], lit = [];
      G.stages.forEach(function (name, i) {
        if (i > 0) segs.push(Kit.svg(pathG, 'path', { 'class': 'jr-seg', d: 'M' + sx(i - 1) + ',' + G.y + ' H' + sx(i) }));
      });
      G.stages.forEach(function (name, i) {
        Kit.svg(pathG, 'circle', { 'class': 'jr-stop', cx: sx(i), cy: G.y, r: G.r });
        lit.push(Kit.svg(pathG, 'circle', { 'class': 'jr-stop-lit', cx: sx(i), cy: G.y, r: G.r }));
        Kit.svg(pathG, 'text', { 'class': 'd-label is-big is-middle', x: sx(i), y: G.labelY }, name);
      });
      G.books.forEach(function (b) {
        var x1 = sx(b.from) - G.book.pad, x2 = sx(b.to) + G.book.pad, y = G.book.y, t = G.book.tick;
        Kit.svg(booksG, 'path', { 'class': 'jr-book', d: 'M' + x1 + ',' + (y - t) + ' V' + y + ' H' + x2 + ' V' + (y - t) });
        Kit.svg(booksG, 'text', { 'class': 'd-label is-quiet is-middle', x: (x1 + x2) / 2, y: G.book.labelY }, 'notebook ' + b.n);
      });

      // ---- The count, its notes and the model's numbers.
      var counter = one('.jr-counter');
      var num = Kit.odometer(one('.jr-num'), '1,212');
      var notes = Array.prototype.slice.call(el.querySelectorAll('.jr-note'));
      var stats = [one('.jr-stat-1'), one('.jr-stat-2')];

      // Reach stop i: draw the path's segment into it, then light it.
      function reach(tl, i, pos) {
        if (i > 0) Kit.draw(tl, segs[i - 1], { duration: 0.35 }, pos);
        Kit.fade(tl, lit[i], { duration: 0.2 }, i > 0 ? '-=0.05' : pos);
      }
      // Swap the note under the counter: k-1 out, k in (1-based, as in the markup).
      function note(tl, k, pos) {
        tl.fromTo(notes[k - 2], { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.25, ease: 'power1.inOut', immediateRender: false }, pos);
        Kit.fade(tl, notes[k - 1], { duration: 0.35 }, '<0.15');
      }
      function tint(tl, from, to, pos) {
        tl.fromTo(num, { color: token(from) }, { color: token(to), duration: 0.2, ease: 'power1.inOut', immediateRender: false }, pos);
      }

      // Hidden at step 0, because each first fromTo renders its start state at once: the lit stops
      // and path segments, the counter, the notes and the model's numbers.
      var tl = gsap.timeline({ paused: true });

      // 1. Raw JSON: 1,212 events.
      reach(tl, 0, 0);
      Kit.enter(tl, counter, {}, '<0.1');
      Kit.fade(tl, notes[0], { duration: 0.35 }, '-=0.2');
      tl.addLabel('raw');

      // 2. Clean: 12 events rejected, 1,200 left.
      reach(tl, 1);
      tint(tl, '--abyss', '--buoy', '-=0.1');
      Kit.roll(tl, num, '1,200', {}, '<');
      note(tl, 2, '<');
      tl.addLabel('clean');

      // 3. One Iceberg table; Trino reads the same rows.
      tint(tl, '--buoy', '--abyss');
      reach(tl, 2, '<');
      reach(tl, 3);
      note(tl, 3, '-=0.3');
      tl.addLabel('table');

      // 4. MERGE: 8 corrections and 7 late events make 1,207; then two new columns.
      reach(tl, 4);
      tint(tl, '--abyss', '--buoy', '-=0.1');
      Kit.roll(tl, num, '1,207', {}, '<');
      reach(tl, 5, '-=0.2');
      note(tl, 4, '<');
      tl.addLabel('merge');

      // 5. Time travel: the first snapshot still reads 1,200.
      tint(tl, '--buoy', '--abyss');
      reach(tl, 6, '<');
      note(tl, 5, '-=0.2');
      tl.addLabel('history');

      // 6. ML: 300 sessions to learn from, AUC 0.845.
      reach(tl, 7);
      Kit.enter(tl, stats, { stagger: 0.12 }, '-=0.1');
      note(tl, 6, '<');
      tl.addLabel('ml');
      return tl;
    }
  });
})();
