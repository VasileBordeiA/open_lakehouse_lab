/*
 * Slide 31, what runs in your lab: the README's "How the pieces fit" picture, drawn on the
 * waterline (520). One part of the lab per step, top down, as slide 14 builds its tree:
 *   jupyter   JupyterLab, with Spark inside it: Spark has no container of its own
 *   trino     CloudBeaver, a SQL editor in the browser, sends SQL to Trino
 *   catalog   the Iceberg REST catalog on the waterline; Spark and Trino both ask it where a
 *             table is (pointers)
 *   storage   RustFS object storage below the water, holding the metadata files and the Parquet
 *             data files; both engines read and write those same files directly (arrows), and the
 *             catalog points to the current metadata
 *   laptop    all of it runs on your laptop, started with one command
 * No buoy: nothing changes state on this slide. Everything is drawn from the geometry table G;
 * the engine chips are HTML .chip elements, placed here from their measured size.
 */
(function () {
  var STEPS = ['jupyter', 'trino', 'catalog', 'storage', 'laptop'];

  var G = {
    node: { y: 252, h: 140, pad: 28, nameDy: 60, subDy: 94 },    // service boxes above the water
    jl: { x: 120, w: 440 },                                       // JupyterLab (Spark inside)
    cb: { x: 1400, w: 400 },                                      // CloudBeaver
    spark: 480, trino: 1240, chipCy: 352,                         // engine chip centres (low in the
                                                                  // box, so Spark's lines leave it cleanly)
    gap: 8,                                                       // between a chip and a line end
    fork: 10,                                                     // a chip's two lines leave 2*fork apart
    cat: { cx: 860, w: 240, h: 132, land: 44, text: [528, 560] }, // cylinder, centred on the waterline
    askY: 420,                                                    // baseline of "where is the table?"
    store: { x: 120, y: 690, w: 1680, h: 180, nameDy: 56, subDy: 90 },
    file: { w: 44, h: 56, pitch: 60, y: 744, labelDy: 92 },
    meta: { cx: 860, n: 3 },                                      // under the catalog
    data: { cx: 1420, n: 8 },
    rwY: 640                                                      // baseline of "reads and writes files"
  };

  Deck.register('lab-architecture', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var wl = parseFloat(getComputedStyle(el).getPropertyValue('--waterline-y')) || 520;
      var topG = one('.la-top'), catG = one('.la-catalog'), storeG = one('.la-store'), linesG = one('.la-lines');
      var N = G.node, C = G.cat, S = G.store, F = G.file;

      function text(parent, cls, x, y, s) { return Kit.svg(parent, 'text', { 'class': 'd-label ' + cls, x: x, y: y }, s); }
      // A service: a rounded box with its name and what it is for.
      function service(parent, x, y, w, h, name, sub, nameDy, subDy) {
        var g = Kit.svg(parent, 'g');
        Kit.svg(g, 'rect', { 'class': 'node', x: x, y: y, width: w, height: h, rx: 14 });
        text(g, 'is-big is-strong', x + N.pad, y + nameDy, name);
        text(g, 'is-quiet', x + N.pad, y + subDy, sub);
        return g;
      }
      // An arrow head (tip at 0,0 pointing right) placed at x, y and turned by deg.
      function head(parent, x, y, deg) {
        return Kit.svg(parent, 'path', { 'class': 'arrow-head', d: 'M-16,-9 L0,0 L-16,9 Z',
          transform: 'translate(' + x + ' ' + y + ') rotate(' + deg + ')' });
      }
      // Place an engine chip centred on cx, chipCy; returns its box.
      function chip(sel, cx) {
        var c = one(sel), w = c.offsetWidth, h = c.offsetHeight;
        c.style.left = (cx - w / 2) + 'px';
        c.style.top = (G.chipCy - h / 2) + 'px';
        return { el: c, cx: cx, l: cx - w / 2, r: cx + w / 2, b: G.chipCy + h / 2 };
      }

      // ---- Above the water: JupyterLab (Spark inside it), CloudBeaver and Trino.
      var jl = service(topG, G.jl.x, N.y, G.jl.w, N.h, 'JupyterLab', 'Python notebooks', N.nameDy, N.subDy);
      var cb = service(topG, G.cb.x, N.y, G.cb.w, N.h, 'CloudBeaver', 'SQL editor', N.nameDy, N.subDy);
      var spark = chip('.la-spark', G.spark);
      var trino = chip('.la-trino', G.trino);

      // CloudBeaver sends SQL to Trino: an arrow from the box's left edge to the chip.
      var sqlTip = trino.r + G.gap;
      var sql = Kit.svg(topG, 'g');
      var sqlLine = Kit.svg(sql, 'path', { 'class': 'arrow', d: 'M' + G.cb.x + ',' + G.chipCy + ' H' + (sqlTip + 12) });
      var sqlHead = head(sql, sqlTip, G.chipCy, 180);
      var sqlLabel = text(sql, 'is-quiet is-middle', (G.cb.x + sqlTip) / 2, G.chipCy - 16, 'SQL');

      // ---- At the waterline: the Iceberg REST catalog, a cylinder centred on the line.
      var catTop = wl - C.h / 2;
      var cat = Kit.svg(catG, 'g');
      Kit.use(cat, 'g-catalog', C.cx - C.w / 2, catTop, C.w, C.h, 'catalog');
      text(cat, 'is-big is-strong is-middle', C.cx, C.text[0], 'Iceberg REST');
      text(cat, 'is-big is-strong is-middle', C.cx, C.text[1], 'catalog');
      // The cylinder symbol (120x96) has its top ellipse at cy 14, rx 58, ry 12, and its bottom
      // arc reaches y 94; it stretches with the size, so scale those to find where lines meet it.
      var sx = C.w / 120, sy = C.h / 96;
      var rx = 58 * sx, ry = 12 * sy, ecy = catTop + 14 * sy, catBottom = catTop + 94 * sy;
      var landY = ecy - ry * Math.sqrt(1 - Math.pow(C.land / rx, 2));

      // Both engines ask the catalog where a table is.
      var lineTop = spark.b + G.gap;
      var askSpark = Kit.pointer(linesG, { x: G.spark + G.fork, y: lineTop }, { x: C.cx - C.land, y: landY });
      var askTrino = Kit.pointer(linesG, { x: G.trino - G.fork, y: lineTop }, { x: C.cx + C.land, y: landY });
      var askLabel = text(linesG, 'is-quiet is-middle', C.cx, G.askY, 'where is the table?');

      // ---- Below the water: RustFS object storage with the metadata files and the data files.
      var store = service(storeG, S.x, S.y, S.w, S.h, 'RustFS', 'object storage, S3 API', S.nameDy, S.subDy);
      function row(spec, symbol, cls) {
        var list = [];
        for (var k = 0; k < spec.n; k++) {
          var x = spec.cx + (k - (spec.n - 1) / 2) * F.pitch - F.w / 2;
          list.push(Kit.use(storeG, symbol, x, F.y, F.w, F.h, cls));
        }
        return list;
      }
      var files = row(G.meta, 'g-meta', 'file is-meta').concat(row(G.data, 'g-file', 'file'));
      var fileLabels = [
        text(storeG, 'is-quiet is-middle', G.meta.cx, F.y + F.labelDy, 'metadata files'),
        text(storeG, 'is-quiet is-middle', G.data.cx, F.y + F.labelDy, 'Parquet data files')
      ];

      // Both engines read and write those same files: a two-headed arrow under each chip, down to
      // the storage box, past the catalog. Both arrows start just below the service boxes' bottom
      // line, so Spark's upper head sits clear of the JupyterLab box's edge.
      var rwTop = N.y + N.h + G.gap;
      function rw(x, labelX, cls) {
        var line = Kit.svg(linesG, 'path', { 'class': 'arrow', d: 'M' + x + ',' + (rwTop + 12) + ' V' + (S.y - 12) });
        var heads = [head(linesG, x, rwTop, -90), head(linesG, x, S.y, 90)];
        var label = text(linesG, 'is-quiet ' + cls, labelX, G.rwY, 'reads and writes files');
        return { line: line, heads: heads, label: label };
      }
      var rwSpark = rw(G.spark - G.fork, G.spark - G.fork - 16, 'is-end');
      var rwTrino = rw(G.trino + G.fork, G.trino + G.fork + 16, '');

      // The catalog points to each table's current metadata file.
      var metaTop = F.y;
      var current = Kit.pointer(linesG, { x: C.cx, y: catBottom + G.gap }, { x: G.meta.cx, y: metaTop });
      var currentLabel = text(linesG, 'is-quiet', C.cx + 16, (catBottom + metaTop) / 2 + 8, 'current metadata');

      var tl = gsap.timeline({ paused: true });

      // 1. JupyterLab: notebooks in Python, with Spark running inside it.
      Kit.enter(tl, jl);
      Kit.enter(tl, spark.el, {}, '-=0.25');
      tl.addLabel('jupyter');

      // 2. CloudBeaver: a SQL editor that sends SQL to Trino.
      Kit.enter(tl, cb);
      Kit.draw(tl, sqlLine, { duration: 0.4 }, '-=0.15');
      Kit.fade(tl, [sqlHead, sqlLabel], { duration: 0.25 }, '-=0.1');
      Kit.enter(tl, trino.el, {}, '-=0.15');
      tl.addLabel('trino');

      // 3. The catalog on the waterline; both engines ask it where a table is.
      Kit.enter(tl, cat);
      Kit.draw(tl, [askSpark.line, askTrino.line], { duration: 0.5 }, '-=0.1');
      Kit.fade(tl, [askSpark.dot, askTrino.dot], { duration: 0.2 }, '-=0.1');
      Kit.fade(tl, askLabel, {}, '-=0.2');
      tl.addLabel('catalog');

      // 4. Storage below the water; both engines read and write the same files, and the catalog
      //    points to the current metadata.
      Kit.enter(tl, store);
      Kit.enter(tl, files, { y: 10, duration: 0.35, stagger: 0.05 }, '-=0.25');
      Kit.fade(tl, fileLabels, { duration: 0.3 }, '-=0.2');
      Kit.draw(tl, [rwSpark.line, rwTrino.line], { duration: 0.55 }, '-=0.1');
      Kit.fade(tl, rwSpark.heads.concat(rwTrino.heads, [rwSpark.label, rwTrino.label]), { duration: 0.25 }, '-=0.15');
      Kit.draw(tl, current.line, { duration: 0.35 }, '<');
      Kit.fade(tl, [current.dot, currentLabel], { duration: 0.25 });
      tl.addLabel('storage');

      // 5. All of it on your laptop.
      Kit.enter(tl, one('.la-laptop'));
      tl.addLabel('laptop');
      return tl;
    }
  });
})();
