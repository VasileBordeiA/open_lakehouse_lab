/*
 * Slide 5, what makes it open. Each step adds one idea on the left and its layer on the right:
 * the open format (files under the water), open engines (Spark and Trino plug into the same
 * table), a diverse community (many more engines on that same table).
 */
Deck.register('open', {
  steps: ['format', 'engines', 'community'],

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function all(s) { return el.querySelectorAll(s); }
    var tl = gsap.timeline({ paused: true });

    // 1. Open table format: metadata and Parquet files below the waterline.
    Kit.enter(tl, one('.open-row-1'));
    Kit.enter(tl, all('.open-format > *'), { y: 10, stagger: 0.04, duration: 0.4 }, '<0.1');
    tl.addLabel('format');

    // 2. Open engines: two engines, one table.
    Kit.enter(tl, one('.open-row-2'));
    Kit.fade(tl, all('.open-chip-lab'), { stagger: 0.08 }, '<0.1');
    Kit.draw(tl, all('.open-link-lab .pointer'), { duration: 0.45 }, '-=0.15');
    Kit.fade(tl, all('.open-link-lab .pointer-dot'), { duration: 0.2 }, '-=0.1');
    tl.addLabel('engines');

    // 3. Diverse community: many more engines on that same table.
    Kit.enter(tl, one('.open-row-3'));
    Kit.fade(tl, all('.open-chip-more'), { stagger: 0.06 }, '<0.1');
    Kit.draw(tl, all('.open-link-more .pointer'), { duration: 0.45, stagger: 0.04 }, '-=0.15');
    Kit.fade(tl, all('.open-link-more .pointer-dot'), { duration: 0.2 }, '-=0.1');
    tl.addLabel('community');
    return tl;
  }
});
