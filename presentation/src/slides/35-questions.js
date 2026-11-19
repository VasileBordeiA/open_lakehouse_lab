/*
 * Slide 35, questions: the title slide's iceberg again, as a calm bookend. The files under the
 * water are already in place (the talk has shown what is down there), so the slide has no steps
 * and no loop: this module only fills the mass with file glyphs, exactly as slide 1 does (same
 * outline, glyph size and brick pattern; keep the two in step if one changes).
 */
(function () {
  var STEPS = [];

  // The underwater mass (same points as .title-mass in index.html, slides 1 and 35).
  var MASS = [[1190, 640], [1080, 700], [1010, 790], [1030, 890], [1150, 975], [1330, 1025],
    [1520, 1030], [1690, 975], [1800, 860], [1790, 745], [1700, 672], [1630, 640]];

  function inside(x, y) {
    var hit = false;
    for (var i = 0, j = MASS.length - 1; i < MASS.length; j = i++) {
      var xi = MASS[i][0], yi = MASS[i][1], xj = MASS[j][0], yj = MASS[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }

  Deck.register('questions', {
    steps: STEPS,

    build: function (el, gsap) {
      var group = el.querySelector('.qa-files');
      var W = 30, H = 38, DX = 46, DY = 56, PAD = 10;
      for (var y = 658, n = 0; y + H + PAD < 1030; y += DY, n++) {
        for (var x = 1004 + (n % 2) * DX / 2; x + W < 1800; x += DX) {     // brick pattern
          if (inside(x - PAD, y - PAD) && inside(x + W + PAD, y - PAD) &&
              inside(x - PAD, y + H + PAD) && inside(x + W + PAD, y + H + PAD)) {
            Kit.use(group, 'g-file', x, y, W, H, 'file on-dark');
          }
        }
      }
      return gsap.timeline({ paused: true });
    }
  });
})();
