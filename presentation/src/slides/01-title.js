/*
 * Slide 1, title. The iceberg crosses the waterline: the tip above the water is "one table",
 * the far larger mass below it is made of files. One step reveals the files, row by row from the
 * surface down. The only ambient loop in the deck: a glint travels along the waterline until the
 * first key press (the engine stops it).
 */
Deck.register('title', {
  steps: ['files'],
  auto: { delay: 1.2 },   // plays by itself; see engine.js

  build: function (el, gsap) {
    // The underwater mass (same points as .title-mass in index.html).
    var mass = [[1190, 640], [1080, 700], [1010, 790], [1030, 890], [1150, 975], [1330, 1025],
      [1520, 1030], [1690, 975], [1800, 860], [1790, 745], [1700, 672], [1630, 640]];
    function inside(x, y) {
      var hit = false;
      for (var i = 0, j = mass.length - 1; i < mass.length; j = i++) {
        var xi = mass[i][0], yi = mass[i][1], xj = mass[j][0], yj = mass[j][1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    }

    // Fill the mass with whole file glyphs, one <g> per row (offset like stacked bricks),
    // keeping a margin from the edge.
    var group = el.querySelector('.title-files');
    var W = 30, H = 38, DX = 46, DY = 56, PAD = 10;
    var rows = [];
    for (var y = 658, n = 0; y + H + PAD < 1030; y += DY, n++) {
      var row = document.createElementNS(Kit.SVG_NS, 'g');
      for (var x = 1004 + (n % 2) * DX / 2; x + W < 1800; x += DX) {     // brick pattern
        if (inside(x - PAD, y - PAD) && inside(x + W + PAD, y - PAD) &&
            inside(x - PAD, y + H + PAD) && inside(x + W + PAD, y + H + PAD)) {
          Kit.use(row, 'g-file', x, y, W, H, 'file on-dark');
        }
      }
      if (row.childNodes.length) { group.appendChild(row); rows.push(row); }
    }

    var tl = gsap.timeline({ paused: true });
    Kit.enter(tl, rows, { y: -12, stagger: 0.07, duration: 0.45 });
    Kit.fade(tl, el.querySelector('.title-callout-files'), { duration: 0.4 }, '-=0.25');
    tl.addLabel('files');
    return tl;
  },

  loop: function (el) {
    var glint = el.querySelector('.title-glint');
    var tween = gsap.fromTo(glint, { x: -420, opacity: 1 },
      { x: 1920, duration: 7, ease: 'none', repeat: -1, repeatDelay: 1.5 });
    return {
      stop: function () {
        tween.kill();
        gsap.set(glint, { x: 0, opacity: 0 });
      }
    };
  }
});
