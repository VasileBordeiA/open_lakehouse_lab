/*
 * Warehouse, lake and lakehouse side by side: a scorecard. The pictures, the six questions and
 * the rules are on screen from the start; each step fills in one column of marks, top to bottom.
 * The last step also tints the lakehouse column and shows the notes beside its marks.
 */
Deck.register('compare', {
  steps: ['warehouse', 'lake', 'lakehouse'],
  auto: { delay: 1.2, hold: 1 },   // plays by itself; see engine.js

  build: function (el, gsap) {
    function all(s) { return el.querySelectorAll(s); }
    var tl = gsap.timeline({ paused: true });
    function column(n, pos) {
      tl.fromTo(all('.cmp-col-' + n + ' > svg'), { autoAlpha: 0, scale: 0.6, transformOrigin: '50% 50%' },
        { autoAlpha: 1, scale: 1, duration: 0.3, ease: 'back.out(2)', stagger: 0.07 }, pos);
    }

    column(1);
    tl.addLabel('warehouse');

    column(2);
    tl.addLabel('lake');

    Kit.fade(tl, el.querySelector('.cmp-house'), { duration: 0.4 });
    column(3, '<0.1');
    Kit.fade(tl, all('.cmp-note'), { duration: 0.3, stagger: 0.08 }, '-=0.2');
    tl.addLabel('lakehouse');
    return tl;
  }
});
