/*
 * Slide 3, warehouse + lake = lakehouse. One column per step. In the last step the warehouse's
 * table moves onto the lakehouse and copies of the lake's loose files swim into rows under its
 * waterline: the lakehouse is literally the table on top of the lake's files.
 */
Deck.register('lakehouse', {
  steps: ['warehouse', 'lake', 'lakehouse'],
  auto: { hold: 1.8 },   // plays by itself; see engine.js

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function all(s) { return el.querySelectorAll(s); }

    // Lake file positions and tilt (x, y, degrees) and the lakehouse slots they move to
    // (the same numbers as the <use> elements in index.html).
    var lake = [[756, 466, -12], [846, 456, 7], [938, 470, -4], [1030, 458, 12],
      [790, 530, 8], [884, 536, -10], [972, 528, 5], [1044, 536, -6]];
    var slots = [[1395, 462], [1477, 462], [1559, 462], [1641, 462],
      [1395, 532], [1477, 532], [1559, 532], [1641, 532]];

    var tl = gsap.timeline({ paused: true });

    // 1. The warehouse: a closed box with a table inside.
    Kit.enter(tl, [one('.lh-warehouse'), one('.lh-col-1')], { stagger: 0.1 });
    tl.addLabel('warehouse');

    // 2. The lake: loose files drop into open water, with nothing above it.
    Kit.fade(tl, [one('.lh-plus'), one('.lh-lake-water')], { duration: 0.3 });
    Kit.enter(tl, all('.lh-lake-file'), { y: -28, stagger: 0.06, duration: 0.4 }, '-=0.1');
    Kit.enter(tl, one('.lh-col-2'), {}, '-=0.2');
    tl.addLabel('lake');

    // 3. The lakehouse: the table moves from the warehouse onto the water, the files line up.
    Kit.fade(tl, [one('.lh-equals'), one('.lh-house-water')], { duration: 0.3 });
    // Transforms are tweened as attribute strings (same shape at both ends), so the start of the
    // move sits exactly on the warehouse table and on each tilted lake file.
    var table = one('.lh-house-table');
    tl.fromTo(table,
      { autoAlpha: 0, attr: { transform: 'translate(148 358) scale(1.3818 2.0577)' } },
      { autoAlpha: 1, duration: 0.25, ease: 'power2.out' });
    tl.to(table, { attr: { transform: 'translate(1430 342) scale(1 1)' }, duration: 0.7, ease: 'power1.inOut' });
    Array.prototype.forEach.call(all('.lh-house-file'), function (g, i) {
      var cx = slots[i][0] + 22, cy = slots[i][1] + 28;   // centre of the 44x56 slot
      var dx = lake[i][0] - slots[i][0], dy = lake[i][1] - slots[i][1];
      tl.fromTo(g,
        { autoAlpha: 0, attr: { transform: 'translate(' + dx + ' ' + dy + ') rotate(' + lake[i][2] + ' ' + cx + ' ' + cy + ')' } },
        { autoAlpha: 1, attr: { transform: 'translate(0 0) rotate(0 ' + cx + ' ' + cy + ')' }, duration: 0.7, ease: 'power1.inOut' }, '<');
    });
    Kit.enter(tl, one('.lh-col-3'), {}, '-=0.15');
    tl.addLabel('lakehouse');
    return tl;
  }
});
