/*
 * What you take on. Four cards arrive one at a time, each with one small move in its picture:
 *   operations  six small files are compacted into one (buoy: rewritten)
 *   governance  a request goes through the locked catalog; a second one goes straight to the files
 *   tuning      three sliders move to their settings
 *   skills      a magnifier lands on a stack of parts
 */
Deck.register('costs', {
  steps: ['operations', 'governance', 'tuning', 'skills'],
  auto: { delay: 1.4, hold: 0.9 },   // plays by itself; see engine.js

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function all(s) { return el.querySelectorAll(s); }
    function pop(tl, target, pos) {
      tl.fromTo(target, { autoAlpha: 0, scale: 0.6, transformOrigin: '50% 50%' },
        { autoAlpha: 1, scale: 1, duration: 0.35, ease: 'back.out(2)' }, pos);
    }
    function card(tl, n) {
      tl.fromTo(one('.tk-card-' + n), { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power2.out' });
    }
    function go(tl, n) {
      Kit.draw(tl, all('.tk-card-' + n + ' .tk-go'), { duration: 0.35 }, '-=0.1');
      Kit.fade(tl, all('.tk-card-' + n + ' .tk-go-head'), { duration: 0.2 }, '-=0.1');
    }

    var tl = gsap.timeline({ paused: true });

    card(tl, 1);
    go(tl, 1);
    pop(tl, one('.tk-big'), '-=0.05');
    tl.addLabel('operations');

    card(tl, 2);
    go(tl, 2);
    pop(tl, one('.tk-lock'), '-=0.1');
    Kit.fade(tl, one('.tk-bypass'), { duration: 0.4 });
    tl.addLabel('governance');

    card(tl, 3);
    [[1, -150], [2, 120], [3, -90]].forEach(function (k, i) {
      var pos = i ? '<0.08' : '-=0.15';
      tl.fromTo(one('.tk-knob-' + k[0]), { x: k[1] }, { x: 0, duration: 0.6, ease: 'power2.inOut' }, pos);
      tl.fromTo(one('.tk-level-' + k[0]), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, ease: 'power2.inOut' }, '<');
    });
    tl.addLabel('tuning');

    card(tl, 4);
    pop(tl, one('.tk-lens'), '-=0.1');
    Kit.enter(tl, one('.bottom-line'), { duration: 0.4 }, '+=0.1');
    tl.addLabel('skills');
    return tl;
  }
});
