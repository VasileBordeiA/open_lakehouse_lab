/*
 * Slide 28, what we gained. Slide 11's four themes as rows: the problem with folders of files on
 * the left (crossed, as on slide 11) is on screen from the start; each step answers one theme on
 * the right, ticking it as slide 6 ticks its checklist.
 */
(function () {
  var STEPS = ['correctness', 'performance', 'flexibility', 'history'];

  Deck.register('gained', {
    steps: STEPS,

    build: function (el, gsap) {
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var tl = gsap.timeline({ paused: true });

      Array.prototype.forEach.call(el.querySelectorAll('.gn-rows li'), function (li, i) {
        var cell = li.querySelector('.gn-new');
        var box = cell.querySelector('.check-box');
        tl.fromTo(box,
          { fill: token('--ice'), stroke: token('--abyss-40') },
          { fill: token('--glacier-35'), stroke: token('--current'), duration: 0.3, ease: 'power2.out' });
        Kit.draw(tl, cell.querySelector('.check-mark'), { duration: 0.4, ease: 'power2.out' }, '<0.1');
        Kit.enter(tl, cell.querySelector('span'), { y: 10, duration: 0.4 }, '<');
        tl.addLabel(STEPS[i]);
      });
      return tl;
    }
  });
})();
