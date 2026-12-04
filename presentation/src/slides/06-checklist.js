/*
 * The lakehouse checklist: the six lines of the Part 3 scorecard. Every item is readable from the start; each step ticks one:
 * the box fills, the check draws itself and the item's text goes from secondary to full colour.
 */
(function () {
  var STEPS = ['any-data', 'open-files', 'transactions', 'schema', 'fast-sql', 'low-upkeep'];

  Deck.register('checklist', {
    steps: STEPS,
    auto: { hold: 0.6 },   // plays by itself; see engine.js

    build: function (el, gsap) {
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var tl = gsap.timeline({ paused: true });

      Array.prototype.forEach.call(el.querySelectorAll('.checklist li'), function (li, i) {
        var box = li.querySelector('.check-box');
        var text = li.querySelector('span');   // the item's text; the "from" chip keeps its colour
        tl.fromTo(box,
          { fill: token('--ice'), stroke: token('--abyss-40') },
          { fill: token('--glacier-35'), stroke: token('--current'), duration: 0.3, ease: 'power2.out' });
        Kit.draw(tl, li.querySelector('.check-mark'), { duration: 0.4, ease: 'power2.out' }, '<0.1');
        tl.fromTo(text, { color: token('--text-2') }, { color: token('--abyss'), duration: 0.3, ease: 'power2.out' }, '<');
        tl.addLabel(STEPS[i]);
      });
      return tl;
    }
  });
})();
