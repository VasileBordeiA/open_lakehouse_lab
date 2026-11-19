/*
 * Slide 7, one copy, many workloads. Five kinds of work meet one Iceberg table at the waterline.
 * Steps: the table's files appear; writers add new files (buoy: new); readers read the same files
 * (the new files are now ordinary data); maintenance rewrites four small files into one (buoy:
 * rewritten).
 */
Deck.register('one-copy', {
  steps: ['table', 'writers', 'readers', 'maintenance'],

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function all(s) { return el.querySelectorAll(s); }
    // Parts of link n, e.g. link(3, '.arrow-head, text') = the heads and the label of link 3.
    function link(n, parts) {
      var sel = parts.split(',').map(function (p) { return '.oc-link-' + n + ' ' + p.trim(); }).join(', ');
      return Array.prototype.slice.call(el.querySelectorAll(sel));
    }

    // The table's files: two rows under the waterline, from the 120px margin (glyph 44x56, 96px apart).
    var group = one('.oc-files');
    var X0 = 120, DX = 96, ROW_A = 600, ROW_B = 690, W = 44, H = 56;
    var base = [], settled = [], fresh = [], small = [];
    var i;
    for (i = 0; i < 15; i++) base.push(Kit.use(group, 'g-file', X0 + i * DX, ROW_A, W, H, 'file'));
    for (i = 0; i < 10; i++) base.push(Kit.use(group, 'g-file', X0 + i * DX, ROW_B, W, H, 'file'));
    // Files the writers add: buoy while new, plain once they are just part of the table.
    for (i = 10; i < 13; i++) {
      settled.push(Kit.use(group, 'g-file', X0 + i * DX, ROW_B, W, H, 'file'));
      fresh.push(Kit.use(group, 'g-file', X0 + i * DX, ROW_B, W, H, 'file is-new'));
    }
    // Four small files at the end of the first row, centred under the maintenance arrow (x 1640),
    // and the one file it rewrites them into, centred under the same arrow.
    var ARROW_X = 1640;
    var SMALL_X = [ARROW_X - 68, ARROW_X - 32, ARROW_X + 4, ARROW_X + 40], MERGED_X = ARROW_X - W / 2;
    SMALL_X.forEach(function (x) { small.push(Kit.use(group, 'g-file', x, ROW_A + 20, 28, 36, 'file')); });
    var merged = Kit.use(group, 'g-file', MERGED_X, ROW_A, W, H, 'file is-new');

    var tl = gsap.timeline({ paused: true });

    // 1. The table: one copy of the data, as files.
    Kit.enter(tl, base.concat(small), { y: 10, stagger: 0.012, duration: 0.35 });
    Kit.enter(tl, one('.oc-copy'), {}, '-=0.25');
    tl.addLabel('table');

    // 2. Writers: streaming and batch jobs add new files.
    Kit.enter(tl, [one('.workload-1'), one('.workload-2')], { stagger: 0.08 });
    Kit.draw(tl, [link(1, '.arrow')[0], link(2, '.arrow')[0]], { duration: 0.45 }, '-=0.2');
    Kit.fade(tl, link(1, '.arrow-head, text').concat(link(2, '.arrow-head, text')), { duration: 0.25 }, '-=0.1');
    Kit.enter(tl, fresh, { y: -14, stagger: 0.08, duration: 0.4 }, '-=0.1');
    tl.addLabel('writers');

    // 3. Readers: SQL and ML read the same files; the new files are now ordinary data.
    Kit.enter(tl, [one('.workload-3'), one('.workload-4')], { stagger: 0.08 });
    Kit.draw(tl, [link(3, '.arrow')[0], link(4, '.arrow')[0]], { duration: 0.45 }, '-=0.2');
    Kit.fade(tl, link(3, '.arrow-head, text').concat(link(4, '.arrow-head, text')), { duration: 0.25 }, '-=0.1');
    Kit.fade(tl, settled, { duration: 0.4 }, '<');
    tl.to(fresh, { autoAlpha: 0, duration: 0.4, ease: 'power1.inOut' }, '<');
    tl.addLabel('readers');

    // 4. Maintenance: four small files are rewritten into one.
    Kit.enter(tl, one('.workload-5'));
    Kit.draw(tl, link(5, '.arrow'), { duration: 0.45 }, '-=0.2');
    Kit.fade(tl, link(5, '.arrow-head, text'), { duration: 0.25 }, '-=0.1');
    tl.to(small, {
      x: function (k) { return MERGED_X + W / 2 - (SMALL_X[k] + 14); },
      autoAlpha: 0, duration: 0.45, ease: 'power1.inOut'
    });
    Kit.fade(tl, merged, { duration: 0.35 }, '-=0.15');
    tl.addLabel('maintenance');
    return tl;
  }
});
