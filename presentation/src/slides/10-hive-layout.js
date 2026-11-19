/*
 * Slide 10, one table kept in two places (the Hive-style layout). Steps:
 *   tree       the folder tree types out, line by line, in object storage
 *   metastore  the metastore appears; its table and partition rows point at the folders they name,
 *              and those folder names turn glacier (the metastore knows them)
 *   listing    the files: a band opens over each folder's files (found only by listing that
 *              folder), the metastore's "files: not tracked" row and the caption appear
 * Pointers and bands are laid out from the measured lines, so editing the tree keeps them attached.
 */
(function () {
  var STEPS = ['tree', 'metastore', 'listing'];

  Deck.register('hive-layout', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      function all(s) { return Array.prototype.slice.call(el.querySelectorAll(s)); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }

      var tree = one('.hive-tree');
      var meta = one('.hive-meta');
      var svg = one('.hive-links');
      var lines = all('.hive-tree .code-line');
      var treeBox = Kit.box(tree);
      var metaBox = Kit.box(meta);

      // Pointers: from the metastore's left edge at a row to the folder that row names. Outside
      // the tree panel the line is current (an S curve with level ends); over the abyss panel it
      // turns glacier and runs level to just past the folder's name, where the dot sits. A
      // .code-line is only as wide as its text, so its right edge is the end of the name.
      var DOT_GAP = 16;
      var outer = [];
      var inner = [];
      var dots = [];
      function svgEl(tag, cls, attrs) {
        var n = document.createElementNS(Kit.SVG_NS, tag);
        n.setAttribute('class', cls);
        Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
        svg.appendChild(n);
        return n;
      }
      all('.hive-meta .code-line[data-points]').forEach(function (row) {
        var line = Kit.box(lines[Number(row.getAttribute('data-points'))]);
        var a = { x: metaBox.x, y: Kit.box(row).cy };
        var e = { x: treeBox.r, y: line.cy };
        var b = { x: line.r + DOT_GAP, y: line.cy };
        var mid = (a.x + e.x) / 2;
        outer.push(svgEl('path', 'pointer', {
          d: 'M' + a.x + ',' + a.y + ' C' + mid + ',' + a.y + ' ' + mid + ',' + e.y + ' ' + e.x + ',' + e.y
        }));
        inner.push(svgEl('path', 'pointer hive-in', { d: 'M' + e.x + ',' + e.y + ' H' + b.x }));
        dots.push(svgEl('circle', 'pointer-dot hive-in-dot', { cx: b.x, cy: b.y, r: 6 }));
      });

      // Listing bands: one per folder, over the files listed under it (panel-relative px).
      var bands = [];
      var group = null;
      lines.forEach(function (line) {
        if (line.classList.contains('hive-dir')) { group = null; return; }
        if (!group) { group = []; bands.push(group); }
        group.push(line);
      });
      bands = bands.map(function (files) {
        var first = files[0];
        var last = files[files.length - 1];
        var charW = first.offsetWidth / first.textContent.length;
        var indent = first.textContent.length - first.textContent.replace(/^ +/, '').length;
        var left = first.offsetLeft + indent * charW - 14;
        var band = document.createElement('span');
        band.className = 'code-band';
        band.style.left = left + 'px';
        band.style.top = (first.offsetTop - 2) + 'px';
        band.style.width = (tree.clientWidth - 24 - left) + 'px';
        band.style.height = (last.offsetTop + last.offsetHeight - first.offsetTop + 4) + 'px';
        tree.insertBefore(band, lines[0]); // before the lines, so the text paints on top
        return band;
      });

      var tl = gsap.timeline({ paused: true });

      // 1. The tree: a table is a folder, partitions are subfolders, data files sit inside.
      Kit.type(tl, lines);
      tl.addLabel('tree');

      // 2. The metastore: table, schema and partitions, each partition pointing at its folder.
      // Each pointer crosses the gap, then enters the panel; its folder turns glacier as it lands.
      Kit.enter(tl, meta);
      tl.addLabel('point', '-=0.15');
      Kit.draw(tl, outer, { duration: 0.4, stagger: 0.08 }, 'point');
      Kit.draw(tl, inner, { duration: 0.25, stagger: 0.08, ease: 'power2.out' }, 'point+=0.38');
      Kit.fade(tl, dots, { duration: 0.2, stagger: 0.08 }, 'point+=0.58');
      tl.fromTo(all('.hive-ref'), { color: token('--ice') },
        { color: token('--glacier'), duration: 0.3, stagger: 0.08, ease: 'power2.out' }, 'point+=0.58');
      tl.addLabel('metastore');

      // 3. The files: only a listing of each folder finds them; the metastore does not track them.
      tl.fromTo(bands, { clipPath: 'inset(0% 0% 100% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.4, stagger: 0.15, ease: 'power2.out' });
      Kit.fade(tl, one('.hive-untracked'), {}, '-=0.2');
      Kit.enter(tl, one('.hive-caption'), {}, '-=0.2');
      tl.addLabel('listing');
      return tl;
    }
  });
})();
