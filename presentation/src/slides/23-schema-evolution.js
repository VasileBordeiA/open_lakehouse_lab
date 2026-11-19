/*
 * Slide 23, columns are tracked by id, not by name (schema evolution). Below the water, the
 * schema in the table's metadata file: one card per column with its permanent id (the lab
 * table's real field ids) and its name; under it, the data files, which never move. Each step
 * types its ALTER TABLE into the Spark SQL panel above the water:
 *   add      ADD COLUMNS (device_os STRING): a new card, id 23 (buoy: new). The ids are those of the
 *            lab table after notebook 03 (promo_code 21, experiment_id 22). A CTAS copy assigns
 *            fresh ids in column order, and they come out the same because the columns are already
 *            in id order (verified); so the new column is one the lab table doesn't have
 *   rename   RENAME COLUMN customer_id TO user_id: the name changes, id 4 stays (buoy outline)
 *   reorder  ALTER COLUMN device_os AFTER event_id: device_os drops below the row, the cards
 *            after event_id slide right one slot, device_os slides left under its new slot
 *            and rises into it, so no card passes over another
 *   drop     DROP COLUMN session_id: its card goes, and the card after it closes the gap
 * Every card is three nested groups: slot (x, attribute transform), dip (y, attribute
 * transform) and an entry wrapper with no transform of its own (for Kit.enter).
 */
(function () {
  var STEPS = ['add', 'rename', 'reorder', 'drop'];

  var G = {
    page: { x: 120, y: 552, w: 1532, h: 236 },
    labelY: 742,                                       // the page's caption, in the lane under the row
    card: { y: 580, w: 196, h: 88, rx: 12 },
    slot0: 152, pitch: 212,                            // slot k starts at slot0 + k * pitch
    dip: 100,                                          // the lane under the row (reorder); the caption
                                                       // sits at its left end, clear of device_os's path
    files: { x: 152, y: 832, w: 60, h: 76, pitch: 84, n: 4, labelY: 946 }
  };
  // The lab table's columns after notebook 03, in table order (ids from its metadata); 6-22 stand in
  // one card.
  var COLS = [
    { id: '1', name: 'product_id' },
    { id: '2', name: 'event_id' },
    { id: '3', name: 'event_ts' },
    { id: '4', name: 'customer_id', renamed: 'user_id' },
    { id: '5', name: 'session_id' },
    { id: '6–22', name: '17 more', more: true },
    { id: '23', name: 'device_os', added: true }
  ];

  function slotX(k) { return G.slot0 + k * G.pitch; }
  function at(x, y) { return 'translate(' + x + ' ' + y + ')'; }

  Deck.register('schema-evolution', {
    steps: STEPS,

    build: function (el, gsap) {
      function one(s) { return el.querySelector(s); }
      var css = getComputedStyle(document.documentElement);
      function token(name) { return css.getPropertyValue(name).trim(); }
      var pageG = one('.sv-page'), cardsG = one('.sv-cards'), filesG = one('.sv-files');
      var C = G.card;

      // ---- The metadata file that holds the schema.
      Kit.page(pageG, G.page.x, G.page.y, G.page.w, G.page.h);
      Kit.svg(pageG, 'text', { 'class': 'd-label is-quiet', x: G.slot0, y: G.labelY }, 'the schema, in the metadata file');

      // ---- One card per column: an id badge over the name.
      var cards = COLS.map(function (col, k) {
        var slot = Kit.svg(cardsG, 'g', { 'class': 'sv-card' + (col.added ? ' is-new' : '') + (col.more ? ' is-more' : ''),
          transform: at(slotX(k), 0) });
        var dip = Kit.svg(slot, 'g', { transform: at(0, 0) });
        var wrap = Kit.svg(dip, 'g');
        var box = Kit.svg(wrap, 'rect', { 'class': 'sv-box', x: 0, y: C.y, width: C.w, height: C.h, rx: C.rx });
        var bw = col.id.length > 2 ? 76 : col.id.length > 1 ? 48 : 36;
        Kit.svg(wrap, 'rect', { 'class': 'sv-badge', x: 14, y: C.y + 12, width: bw, height: 32, rx: 6 });
        Kit.svg(wrap, 'text', { 'class': 'sv-id', x: 14 + bw / 2, y: C.y + 36 }, col.id);
        var name = Kit.svg(wrap, 'text', { 'class': 'sv-name', x: 16, y: C.y + 72 }, col.name);
        var renamed = col.renamed ? Kit.svg(wrap, 'text', { 'class': 'sv-name', x: 16, y: C.y + 72 }, col.renamed) : null;
        return { slot: slot, dip: dip, wrap: wrap, box: box, name: name, renamed: renamed };
      });
      var eventTs = cards[2], customer = cards[3], session = cards[4], more = cards[5], added = cards[6];

      // ---- The data files: they never move on this slide.
      var F = G.files;
      for (var i = 0; i < F.n; i++) Kit.use(filesG, 'g-file', F.x + i * F.pitch, F.y, F.w, F.h, 'file');
      Kit.svg(filesG, 'text', { 'class': 'd-label is-quiet', x: F.x, y: F.labelY }, 'data files, columns stored by id');

      var lines = Array.prototype.slice.call(el.querySelectorAll('.sv-code .code-line'));
      var typing = { duration: 0.45 };
      function slide(card, from, to, dur, pos) {
        tl.fromTo(card.slot, { attr: { transform: at(slotX(from), 0) } },
          { attr: { transform: at(slotX(to), 0) }, duration: dur, ease: 'power1.inOut', immediateRender: false }, pos);
      }
      function dipTo(card, from, to, pos) {
        tl.fromTo(card.dip, { attr: { transform: at(0, from) } },
          { attr: { transform: at(0, to) }, duration: 0.4, ease: 'power1.inOut', immediateRender: false }, pos);
      }

      var tl = gsap.timeline({ paused: true });
      // Step 0: the schema (22 columns) and the files. device_os and user_id don't exist yet.
      tl.set([added.wrap, customer.renamed], { autoAlpha: 0 }, 0);

      // 1. ADD COLUMNS: a new column gets the next free id, 23.
      Kit.fade(tl, one('.sv-code'), { duration: 0.3 });
      Kit.type(tl, lines[0], typing, '-=0.1');
      Kit.enter(tl, added.wrap, { y: 12, duration: 0.5 }, '+=0.05');
      Kit.enter(tl, one('.sv-note'), {}, '-=0.15');
      tl.addLabel('add');

      // 2. RENAME COLUMN: only the name next to id 4 changes.
      Kit.type(tl, lines[1], typing);
      tl.fromTo(customer.box, { stroke: token('--current') }, { stroke: token('--buoy'), duration: 0.3, ease: 'power1.inOut', immediateRender: false }, '+=0.05');
      tl.fromTo(customer.name, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut', immediateRender: false }, '<');
      tl.fromTo(customer.renamed, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.35, ease: 'power2.out', immediateRender: false }, '-=0.1');
      tl.addLabel('rename');

      // 3. ALTER COLUMN … AFTER: device_os moves to slot 2, under the row, while the others make room.
      Kit.type(tl, lines[2], typing);
      tl.addLabel('move', '+=0.05');
      dipTo(added, 0, G.dip, 'move');
      [eventTs, customer, session, more].forEach(function (card, i) { slide(card, 2 + i, 3 + i, 0.6, 'move+=0.3'); });
      slide(added, 6, 2, 0.7, 'move+=0.3');
      dipTo(added, G.dip, 0, 'move+=1.05');
      tl.addLabel('reorder');

      // 4. DROP COLUMN: session_id (id 5) goes; the card after it closes the gap.
      Kit.type(tl, lines[3], typing);
      tl.fromTo(session.wrap, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.4, ease: 'power1.inOut', immediateRender: false }, '+=0.05');
      slide(more, 6, 5, 0.5, '-=0.1');
      tl.addLabel('drop');
      return tl;
    }
  });
})();
