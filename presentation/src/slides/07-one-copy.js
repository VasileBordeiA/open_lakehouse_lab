/*
 * One copy, many workloads. One table sits in the middle (on screen from the start): a table
 * above its own waterline, its files below. Three steps:
 *   writers      streaming and batch cards arrive on the left; two new files land (buoy: new)
 *   readers      three reading cards arrive on the right; the new files are now ordinary data
 *   maintenance  the maintenance card arrives; three small files are rewritten into one (buoy)
 */
Deck.register('one-copy', {
  steps: ['writers', 'readers', 'maintenance'],
  auto: { delay: 1.4, hold: 1.4 },   // plays by itself; see engine.js

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function parts(n, sel) { return Array.prototype.slice.call(el.querySelectorAll('.oc-link-' + n + ' ' + sel)); }

    // The second row of files continues the three in the markup (44x56 glyphs, 66px apart).
    var group = one('.oc-files');
    var X0 = 772, DX = 66, ROW_B = 646, W = 44, H = 56;
    var settled = [], fresh = [], small = [];
    [3, 4].forEach(function (i) {
      settled.push(Kit.use(group, 'g-file', X0 + i * DX, ROW_B, W, H, 'file'));
      fresh.push(Kit.use(group, 'g-file', X0 + i * DX, ROW_B, W, H, 'file is-new'));
    });
    // Three small files in the last slot, and the one file they are rewritten into.
    var SLOT = X0 + 5 * DX, SMALL_W = 22, SMALL_H = 28;
    var SMALL_X = [SLOT - 14, SLOT + 11, SLOT + 36];
    SMALL_X.forEach(function (x) { small.push(Kit.use(group, 'g-file', x, ROW_B + H - SMALL_H, SMALL_W, SMALL_H, 'file')); });
    var merged = Kit.use(group, 'g-file', SLOT, ROW_B, W, H, 'file is-new');

    // A card slides in from its own side, then its arrow is drawn and its label appears.
    function arrive(tl, ns, fromX, pos) {
      var cards = ns.map(function (n) { return one('.oc-card-' + n); });
      tl.fromTo(cards, { autoAlpha: 0, x: fromX }, { autoAlpha: 1, x: 0, duration: 0.45, ease: 'power2.out', stagger: 0.1 }, pos);
      var lines = [], rest = [];
      ns.forEach(function (n) {
        lines = lines.concat(parts(n, '.arrow'));
        rest = rest.concat(parts(n, '.arrow-head'), [one('.oc-tag-' + n)]);
      });
      Kit.draw(tl, lines, { duration: 0.4, stagger: 0.1 }, '-=0.25');
      Kit.fade(tl, rest, { duration: 0.25 }, '-=0.15');
    }

    var tl = gsap.timeline({ paused: true });

    // 1. Writers: streaming and batch jobs add new files.
    arrive(tl, [1, 2], -40);
    Kit.enter(tl, fresh, { y: -14, stagger: 0.1, duration: 0.4 }, '-=0.1');
    tl.addLabel('writers');

    // 2. Readers: three kinds of work read the same files; the new files are now ordinary data.
    arrive(tl, [4, 5, 6], 40);
    Kit.fade(tl, settled, { duration: 0.4 }, '<');
    tl.to(fresh, { autoAlpha: 0, duration: 0.4, ease: 'power1.inOut' }, '<');
    tl.addLabel('readers');

    // 3. Maintenance: three small files are rewritten into one; then the takeaway.
    arrive(tl, [3], -40);
    tl.to(small, {
      x: function (k) { return SLOT + W / 2 - (SMALL_X[k] + SMALL_W / 2); },
      autoAlpha: 0, duration: 0.45, ease: 'power1.inOut'
    });
    Kit.fade(tl, merged, { duration: 0.35 }, '-=0.15');
    Kit.enter(tl, one('.bottom-line'), { duration: 0.4 }, '-=0.1');
    tl.addLabel('maintenance');
    return tl;
  }
});
