/*
 * Why folders of files are not enough. The folder tree is on screen from the start; each step
 * marks one problem on its row of the drawing and names it on the same row, top to bottom:
 * listing folders, a lost old file, partitioning fixed in folder names, a half-written batch.
 * A lead line under the headline says what the drawing is. After a two-second pause on the plain
 * tree, the steps are short: the four problems play in about five seconds.
 */
Deck.register('limits', {
  steps: ['listing', 'history', 'layout', 'writes'],
  auto: { delay: 2.2, hold: 0.8 },   // a pause on the plain folder tree first; see engine.js

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function all(s) { return el.querySelectorAll(s); }
    var tl = gsap.timeline({ paused: true });
    function note(n, pos) {
      var box = one('.fold-note-' + n);
      Kit.enter(tl, box, { y: 10, duration: 0.35 }, pos);
      Kit.draw(tl, box.querySelector('.check-cross'), { duration: 0.25, ease: 'power2.out' }, '<0.1');
    }

    // 1. Slow to plan: a band sweeps down the three folders, the way a listing visits them.
    var scan = one('.fold-scan');
    tl.fromTo(scan, { opacity: 0, y: 0 }, { opacity: 1, duration: 0.15 });
    tl.to(scan, { y: 260, duration: 0.55, ease: 'power1.inOut' });
    tl.to(scan, { opacity: 0, duration: 0.15 });
    Kit.fade(tl, one('.fold-list'), { duration: 0.3 }, '<-0.5');
    note(1, '<');
    tl.addLabel('listing');

    // 2. No history: a file is replaced and the old one is gone.
    Kit.fade(tl, one('.fold-history > .file'), { duration: 0.25 });
    tl.fromTo(one('.fold-ghost'), { opacity: 0, x: -78 }, { opacity: 1, x: 0, duration: 0.4, ease: 'power2.out' }, '<');
    Kit.draw(tl, one('.fold-x'), { duration: 0.25 }, '-=0.1');
    Kit.fade(tl, one('.fold-history > text'), { duration: 0.3 }, '<');
    note(2, '<-0.2');
    tl.addLabel('history');

    // 3. Rigid layout: the folder names are the partitioning.
    Kit.draw(tl, all('.fold-under'), { duration: 0.3, stagger: 0.06 });
    Kit.fade(tl, one('.fold-layout > text'), { duration: 0.3 }, '<');
    note(3, '<');
    tl.addLabel('layout');

    // 4. Unsafe writes: two files of a batch have landed, two have not; then the takeaway.
    Kit.enter(tl, all('.fold-write > .file'), { y: 10, duration: 0.3, stagger: 0.08 });
    Kit.fade(tl, one('.fold-write > text'), { duration: 0.3 }, '<0.2');
    note(4, '<');
    Kit.enter(tl, one('.bottom-line'), { duration: 0.4 }, '+=0.15');
    tl.addLabel('writes');
    return tl;
  }
});
