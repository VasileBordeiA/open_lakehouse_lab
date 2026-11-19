/*
 * Slide 11, where folders of files break. The original twelve limits, regrouped into four
 * clusters; each step draws a cluster's rule, crosses it off (the neutral cross, the counterpart
 * of slide 6's ticks), then shows its name and its two or three items.
 */
(function () {
  var STEPS = ['correctness', 'performance', 'flexibility', 'history'];

  Deck.register('limits', {
    steps: STEPS,

    build: function (el, gsap) {
      var tl = gsap.timeline({ paused: true });
      STEPS.forEach(function (label, i) {
        var cluster = el.querySelector('.limit-' + (i + 1));
        tl.fromTo(cluster.querySelector('.limit-rule'), { scaleX: 0 },
          { scaleX: 1, duration: 0.5, ease: 'power1.inOut' });
        Kit.fade(tl, cluster.querySelector('.check-box'), { duration: 0.3 }, '-=0.3');
        Kit.draw(tl, cluster.querySelector('.check-cross'), { duration: 0.4, ease: 'power2.out' }, '<0.1');
        Kit.enter(tl, cluster.querySelector('.item-name'), {}, '<');
        Kit.enter(tl, cluster.querySelectorAll('.limit-items li'), { y: 10, stagger: 0.07, duration: 0.4 }, '-=0.3');
        tl.addLabel(label);
      });
      return tl;
    }
  });
})();
