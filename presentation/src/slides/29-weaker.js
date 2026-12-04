/*
 * Where a lakehouse is weaker. Four cards arrive one at a time, each with one small move:
 *   small-writes  tiny files pile up, the newest in buoy
 *   serving       a request goes out to storage and comes back; the clock shows the wait
 *   multi-table   each table gets its own tick; the link between them gets a cross
 *   small-data    four parts on one side, one database with a tick on the other
 */
Deck.register('weaker', {
  steps: ['small-writes', 'serving', 'multi-table', 'small-data'],
  auto: { delay: 1.4, hold: 0.9 },   // plays by itself; see engine.js

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function all(s) { return el.querySelectorAll(s); }
    function pop(tl, target, vars, pos) {
      var to = { autoAlpha: 1, scale: 1, duration: 0.35, ease: 'back.out(2)' };
      for (var k in vars) to[k] = vars[k];
      tl.fromTo(target, { autoAlpha: 0, scale: 0.6, transformOrigin: '50% 50%' }, to, pos);
    }
    function card(tl, n) {
      tl.fromTo(one('.wk-card-' + n), { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power2.out' });
    }
    function trip(tl, sel, pos) {
      Kit.draw(tl, one(sel + ' .wk-line'), { duration: 0.35 }, pos);
      Kit.fade(tl, one(sel + ' .arrow-head'), { duration: 0.15 }, '-=0.05');
    }

    var tl = gsap.timeline({ paused: true });

    card(tl, 1);
    pop(tl, all('.wk-tiny'), { duration: 0.25, stagger: 0.02 }, '-=0.25');
    tl.addLabel('small-writes');

    card(tl, 2);
    trip(tl, '.wk-out', '-=0.1');
    pop(tl, one('.wk-clock'), {}, '-=0.1');
    trip(tl, '.wk-back', '+=0.15');
    tl.addLabel('serving');

    card(tl, 3);
    pop(tl, all('.wk-own'), { stagger: 0.12 }, '-=0.1');
    Kit.fade(tl, one('.wk-link'), { duration: 0.3 });
    pop(tl, one('.wk-both'), {}, '-=0.1');
    tl.addLabel('multi-table');

    card(tl, 4);
    Kit.enter(tl, all('.wk-part'), { duration: 0.3, stagger: 0.06 }, '-=0.2');
    pop(tl, one('.wk-db'), {}, '-=0.05');
    Kit.enter(tl, one('.bottom-line'), { duration: 0.4 }, '+=0.1');
    tl.addLabel('small-data');
    return tl;
  }
});
