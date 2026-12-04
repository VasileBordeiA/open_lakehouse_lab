/*
 * The fix: a list of the table's files. The drawing from the "limits" slide with a metadata file
 * at the root; each step answers the problem that sat on the same row there, top to bottom:
 * the list itself, the old file that is kept, partitioning recorded in the list, one commit.
 * A lead line under the headline says what changed. Same pace as that slide: a short pause on
 * the folders, then about five seconds for the four answers.
 */
Deck.register('table-format', {
  steps: ['list', 'history', 'layout', 'writes'],
  auto: { delay: 1.6, hold: 0.8 },   // a pause on the familiar folders first; see engine.js

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function all(s) { return el.querySelectorAll(s); }
    var tl = gsap.timeline({ paused: true });
    function note(n, pos) {
      var box = one('.fold-note-' + n);
      Kit.enter(tl, box, { y: 10, duration: 0.35 }, pos);
      Kit.draw(tl, box.querySelector('.check-mark'), { duration: 0.25, ease: 'power2.out' }, '<0.1');
    }

    // 1. Fast to plan: the metadata file arrives and its pointers reach every folder.
    Kit.enter(tl, all('.tf-root > *'), { y: -12, duration: 0.35 });
    Kit.draw(tl, all('.fold-tree .pointer'), { duration: 0.4, stagger: 0.05 }, '-=0.1');
    Kit.fade(tl, one('.fold-list'), { duration: 0.3 }, '<');
    note(1, '<');
    tl.addLabel('list');

    // 2. History kept: a new file is written and the old one stays.
    Kit.fade(tl, one('.fold-history > .is-new'), { duration: 0.25 });
    tl.fromTo(one('.tf-old'), { opacity: 0, x: -78 }, { opacity: 1, x: 0, duration: 0.4, ease: 'power2.out' }, '<');
    Kit.fade(tl, one('.fold-history > text'), { duration: 0.3 }, '-=0.1');
    note(2, '<-0.2');
    tl.addLabel('history');

    // 3. Flexible layout: the folder names fade back; the list holds the partitioning.
    tl.to(all('.fold-tree text'), { opacity: 0.45, duration: 0.3 });
    Kit.fade(tl, one('.fold-layout > text'), { duration: 0.3 }, '<');
    note(3, '<');
    tl.addLabel('layout');

    // 4. Safe writes: four files land together inside one commit; then the takeaway.
    Kit.fade(tl, one('.tf-batch'), { duration: 0.25 });
    Kit.enter(tl, all('.fold-write > .file'), { y: 10, duration: 0.3 }, '<');
    Kit.fade(tl, one('.fold-write > text'), { duration: 0.3 }, '<0.1');
    note(4, '<');
    Kit.enter(tl, one('.bottom-line'), { duration: 0.4 }, '+=0.15');
    tl.addLabel('writes');
    return tl;
  }
});
