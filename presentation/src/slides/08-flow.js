/*
 * Slide 8, ingest, process, consume. Arrows are laid out from the chip positions, so editing a
 * chip's text or position keeps them attached. Steps: ingest; process into Iceberg; consume; then
 * the parts you run in the lab fill in.
 */
Deck.register('flow', {
  steps: ['ingest', 'process', 'consume', 'lab'],

  build: function (el, gsap) {
    function one(s) { return el.querySelector(s); }
    function all(s) { return el.querySelectorAll(s); }
    function boxes(s) { return Array.prototype.map.call(all(s), Kit.box); }

    var GAP = 16;        // space between a chip and an arrow end
    var HEAD = 'M-16,-9 L0,0 L-16,9 Z';

    // An arrow from a to b with horizontal ends (a smooth S when they are at different heights).
    // Returns [path, head]; the path stops short of the head's tip at b.
    function arrow(group, a, b) {
      var path = document.createElementNS(Kit.SVG_NS, 'path');
      var end = b.x - 12;
      var mid = (a.x + end) / 2;
      path.setAttribute('class', 'arrow');
      path.setAttribute('d', a.y === b.y
        ? 'M' + a.x + ',' + a.y + ' H' + end
        : 'M' + a.x + ',' + a.y + ' C' + mid + ',' + a.y + ' ' + mid + ',' + b.y + ' ' + end + ',' + b.y);
      var head = document.createElementNS(Kit.SVG_NS, 'path');
      head.setAttribute('class', 'arrow-head');
      head.setAttribute('d', HEAD);
      head.setAttribute('transform', 'translate(' + b.x + ' ' + b.y + ')');
      group.appendChild(path);
      group.appendChild(head);
      return [path, head];
    }

    var ins = boxes('.flow-in .chip');     // Kafka, NiFi
    var procs = boxes('.flow-proc .chip'); // Flink, Spark
    var outs = boxes('.flow-out .chip');   // Trino, Notebooks, BI tools
    // The store's table (#g-table at 1060,436, 180x96) and its row of files below the waterline:
    // arrows into the store touch the table's left edge and the first file; arrows out start at the
    // table's right edge.
    var TABLE_LEFT = 1060, TABLE_RIGHT = 1240, TABLE_MID = 484, FILES_MID = 575;

    var inArrows = ins.map(function (c, k) {
      return arrow(one('.flow-arrows-in'), { x: c.r + GAP, y: c.cy }, { x: procs[k].x - GAP, y: procs[k].cy });
    });
    var storeArrows = procs.map(function (c, k) {
      return arrow(one('.flow-arrows-store'), { x: c.r + GAP, y: c.cy }, { x: TABLE_LEFT, y: [TABLE_MID, FILES_MID][k] });
    });
    var outArrows = outs.map(function (c) {
      return arrow(one('.flow-arrows-out'), { x: TABLE_RIGHT, y: TABLE_MID }, { x: c.x - GAP, y: c.cy });
    });
    function paths(list) { return list.map(function (p) { return p[0]; }); }
    function heads(list) { return list.map(function (p) { return p[1]; }); }

    var css = getComputedStyle(document.documentElement);
    function token(name) { return css.getPropertyValue(name).trim(); }
    var tl = gsap.timeline({ paused: true });

    // 1. Ingest: data arrives as events and files.
    Kit.enter(tl, all('.flow-in'), { stagger: 0.1 });
    tl.addLabel('ingest');

    // 2. Process: engines clean the data and land it in Iceberg tables.
    Kit.draw(tl, paths(inArrows), { duration: 0.45 });
    Kit.fade(tl, heads(inArrows), { duration: 0.2 }, '-=0.1');
    Kit.enter(tl, all('.flow-proc'), { stagger: 0.08 }, '-=0.1');
    Kit.draw(tl, paths(storeArrows), { duration: 0.5 });
    Kit.fade(tl, heads(storeArrows), { duration: 0.2 }, '-=0.1');
    Kit.enter(tl, [one('.flow-store-art'), one('.flow-store')], { stagger: 0.08 }, '-=0.1');
    tl.addLabel('process');

    // 3. Consume: SQL, notebooks and dashboards read the same tables.
    Kit.draw(tl, paths(outArrows), { duration: 0.5, stagger: 0.05 });
    Kit.fade(tl, heads(outArrows), { duration: 0.2, stagger: 0.05 }, '-=0.15');
    Kit.enter(tl, all('.flow-out'), { stagger: 0.08 }, '-=0.15');
    tl.addLabel('consume');

    // 4. Your lab: the parts you run on your laptop fill in.
    tl.fromTo(all('.flow-lab'),
      { backgroundColor: token('--ice'), color: token('--abyss') },
      { backgroundColor: token('--current'), color: token('--ice'), duration: 0.4, stagger: 0.06, ease: 'power2.out' });
    Kit.fade(tl, one('.flow-legend'), { duration: 0.3 }, '-=0.2');
    tl.addLabel('lab');
    return tl;
  }
});
