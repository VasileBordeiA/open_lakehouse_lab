/*
 * What makes it open. A closed product (left, static) beside an open lakehouse (right) with the
 * same three layers on the same rows. The open side builds from the bottom up, one layer and its
 * caption per step: open files, the open table format over them, then the engines that share it.
 */
Deck.register('open', {
  steps: ['files', 'format', 'engines'],
  auto: { hold: 1.8 },   // plays by itself; see engine.js

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function all(s) { return el.querySelectorAll(s); }
    var tl = gsap.timeline({ paused: true });

    // 1. Open files: Parquet in storage you own.
    Kit.enter(tl, all('.open-files > *'), { y: 10, stagger: 0.04, duration: 0.4 });
    Kit.enter(tl, one('.open-row-files'), null, '<0.1');
    tl.addLabel('files');

    // 2. Open table format: a public spec over those files.
    Kit.enter(tl, all('.open-format > :not(.pointer)'), { y: 10, duration: 0.4 });
    Kit.draw(tl, one('.open-format .pointer'), { duration: 0.4 }, '-=0.15');
    Kit.enter(tl, one('.open-row-format'), null, '<');
    tl.addLabel('format');

    // 3. Open engines: several engines on the same table, then the takeaway.
    Kit.fade(tl, all('.open-chip'), { stagger: 0.08 });
    Kit.draw(tl, all('.open-links .pointer'), { duration: 0.45, stagger: 0.04 }, '-=0.15');
    Kit.fade(tl, all('.open-links .pointer-dot'), { duration: 0.2 }, '-=0.1');
    Kit.enter(tl, one('.open-row-engines'), null, '<');
    Kit.enter(tl, one('.bottom-line'), null, '+=0.2');
    tl.addLabel('engines');
    return tl;
  }
});
