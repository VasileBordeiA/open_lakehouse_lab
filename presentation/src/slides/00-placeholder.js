/*
 * Temporary placeholder slide modules (Task 2), kept as a small working example of the API.
 * Task 3 deletes this file and its script tag in index.html together with the placeholder slides.
 */
Deck.register('placeholder-title', {
  steps: [],
  build: function (el, gsap) {
    return gsap.timeline({ paused: true });
  },
  // Ambient shimmer: runs while the slide is current, stops on the first key press.
  loop: function (el) {
    var line = el.querySelector('.ph-line');
    var tween = gsap.to(line, { opacity: 0.35, duration: 1.6, ease: 'power1.inOut', repeat: -1, yoyo: true });
    return {
      stop: function () {
        tween.kill();
        gsap.set(line, { clearProps: 'opacity' });
      }
    };
  }
});

Deck.register('placeholder-steps', {
  steps: ['second-card', 'third-card'],
  build: function (el, gsap) {
    var cards = el.querySelectorAll('.ph-card');
    return gsap.timeline({ paused: true })
      .from(cards[1], { autoAlpha: 0, y: 40, duration: 0.5, ease: 'power2.out' })
      .addLabel('second-card')
      .from(cards[2], { autoAlpha: 0, y: 40, duration: 0.5, ease: 'power2.out' })
      .addLabel('third-card');
  }
});
