/*
 * Kit: small helpers shared by the slide modules. Load after engine.js and before slides/*.js.
 * Every helper adds tweens to a slide's paused timeline, so seeks (back, jumps, print) stay exact.
 *
 *   Kit.enter(tl, targets, vars?, pos?)  fade in and rise 16px (power2.out, 0.5 s); pass
 *                                        { y: -24 } to drop in from above, or a stagger
 *   Kit.fade(tl, targets, vars?, pos?)   fade in without movement (power2.out, 0.4 s)
 *   Kit.draw(tl, targets, vars?, pos?)   draw strokes from their start point to their end
 *                                        (power1.inOut, 0.6 s); path direction = draw direction
 *   Kit.type(tl, lines, vars?, pos?)    type code lines out one after another, a whole character
 *                                        at a time (Plex Mono); lines are .code-line elements
 *                                        (0.22 s per line, a new line every 0.075 s by default;
 *                                        vars: { duration, stagger })
 *   Kit.use(parent, symbolId, x, y, w, h, className)
 *                                        append <use href="#symbolId"> (file glyphs etc.)
 *   Kit.svg(parent, tag, attrs?, text?)  append an SVG element; attrs may include 'class'
 *   Kit.curve(a, b)                      path data from point a to point b ({x, y}) with level
 *                                        (vertical) tangents at both ends: an S between rows,
 *                                        a straight line when a.x == b.x. Every curve has the
 *                                        same command shape, so GSAP can tween one into another
 *                                        (attr: { d }) to swing a pointer to a new target
 *   Kit.pointer(parent, a, b, cls?)      a .pointer curve from a to b plus its .pointer-dot at
 *                                        b; returns { line, dot }; cls is added to both
 *                                        ('is-change' for a buoy pointer)
 *   Kit.snap(parent, cx, cy, label, opts?)  snapshot node centred on cx, cy: <g class="snap">
 *                                        with rect.snap-box, text and rect.snap-ring; opts:
 *                                        { size: 72, cls: 'is-new' | 'is-pending' | ... };
 *                                        returns the group, with .box, .label and .ring
 *   Kit.page(parent, x, y, w, h, cls?)   a metadata file of any size (the page outline with the
 *                                        folded corner, as #g-meta draws it, without the text
 *                                        lines): <g class="file is-meta [cls]">, for files that
 *                                        hold content, such as a metadata file with snapshots
 *   Kit.odometer(el, text)               turn an HTML element into a rolling number showing text
 *                                        (e.g. '1,200'): each digit becomes a clipped column of
 *                                        0-9 (.odo-col, data-audit="ignore"); other characters stay
 *                                        as they are. Returns el. Style the number on el (.odo)
 *   Kit.roll(tl, el, text, vars?, pos?)  roll an odometer to text (same format, e.g. '1,207'):
 *                                        changed digits tick through the digits between, and the
 *                                        aria-label follows. Only vars.duration (0.7 s) and
 *                                        vars.ease (power1.inOut) are used. Call in timeline
 *                                        order: each roll starts from the value the previous left
 *   Kit.box(el)                          an HTML element's box in stage pixels:
 *                                        { x, y, w, h, r (right), b (bottom), cx, cy }
 *   Kit.length(el)                       stroke length of a path, line, polyline, rect or circle
 *
 * vars are merged over the defaults and passed to GSAP; pos is a timeline position ('<', '-=0.2').
 */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function assign(base, extra) {
    var out = {};
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    if (extra) Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }

  function length(el) {
    if (typeof el.getTotalLength === 'function') {
      try { return el.getTotalLength(); } catch (e) { /* not rendered yet */ }
    }
    if (el.tagName.toLowerCase() === 'line') {
      var dx = el.x2.baseVal.value - el.x1.baseVal.value;
      var dy = el.y2.baseVal.value - el.y1.baseVal.value;
      return Math.sqrt(dx * dx + dy * dy);
    }
    return 0;
  }

  // A from-state that keeps an explicit start y (for example { y: -24 }) out of the to-state.
  function split(defaults, vars) {
    var v = assign(defaults, vars);
    var from = { autoAlpha: 0 };
    if (v.y !== undefined) { from.y = v.y; }
    delete v.y;
    v.autoAlpha = 1;
    if (from.y !== undefined) v.y = 0;
    return { from: from, to: v };
  }

  window.Kit = {
    enter: function (tl, targets, vars, pos) {
      var s = split({ y: 16, duration: 0.5, ease: 'power2.out' }, vars);
      return tl.fromTo(targets, s.from, s.to, pos);
    },

    fade: function (tl, targets, vars, pos) {
      var s = split({ duration: 0.4, ease: 'power2.out' }, vars);
      return tl.fromTo(targets, s.from, s.to, pos);
    },

    draw: function (tl, targets, vars, pos) {
      var list = gsap.utils.toArray(targets);
      list.forEach(function (el) {
        var len = length(el) + 1;
        el.style.strokeDasharray = len + ' ' + len;
        el.setAttribute('data-len', len);
      });
      var v = assign({ strokeDashoffset: 0, duration: 0.6, ease: 'power1.inOut' }, vars);
      // Hidden until its draw starts: an empty dash still paints a round line cap as a dot.
      var show = { opacity: 1, duration: 0.01, ease: 'none' };
      if (v.stagger !== undefined) show.stagger = v.stagger;
      tl.fromTo(list, { opacity: 0 }, show, pos);
      return tl.fromTo(list,
        { strokeDashoffset: function (i, el) { return Number(el.getAttribute('data-len')); } }, v, '<');
    },

    // Each line is clipped from the right and opened in steps of one character: a .code-line is
    // only as wide as its text (deck.css), so one step is exactly one monospace character.
    type: function (tl, lines, vars, pos) {
      var v = assign({ duration: 0.22, stagger: 0.075 }, vars);
      var sub = gsap.timeline();
      gsap.utils.toArray(lines).forEach(function (line, i) {
        var chars = Math.max(1, line.textContent.length);
        sub.fromTo(line, { clipPath: 'inset(0% 100% 0% 0%)' },
          { clipPath: 'inset(0% 0% 0% 0%)', duration: v.duration, ease: 'steps(' + chars + ')' }, i * v.stagger);
      });
      return tl.add(sub, pos);
    },

    use: function (parent, symbolId, x, y, w, h, className) {
      var u = document.createElementNS(SVG_NS, 'use');
      u.setAttribute('href', '#' + symbolId);
      u.setAttribute('x', x);
      u.setAttribute('y', y);
      u.setAttribute('width', w);
      u.setAttribute('height', h);
      if (className) u.setAttribute('class', className);
      parent.appendChild(u);
      return u;
    },

    svg: function (parent, tag, attrs, text) {
      var n = document.createElementNS(SVG_NS, tag);
      if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      if (text !== undefined) n.textContent = text;
      parent.appendChild(n);
      return n;
    },

    curve: function (a, b) {
      var my = (a.y + b.y) / 2;
      return 'M' + a.x + ',' + a.y + ' C' + a.x + ',' + my + ' ' + b.x + ',' + my + ' ' + b.x + ',' + b.y;
    },

    pointer: function (parent, a, b, cls) {
      var extra = cls ? ' ' + cls : '';
      var line = Kit.svg(parent, 'path', { 'class': 'pointer' + extra, d: Kit.curve(a, b) });
      var dot = Kit.svg(parent, 'circle', { 'class': 'pointer-dot' + extra, cx: b.x, cy: b.y, r: 6 });
      return { line: line, dot: dot };
    },

    // Snapshot node: rx 12 at the standard 72px (smaller nodes round less); the ring always sits
    // 8px outside, so a buoy node inside a buoy ring still reads as two shapes.
    snap: function (parent, cx, cy, label, opts) {
      var o = assign({ size: 72, cls: '' }, opts);
      var s = o.size, gap = 8;
      var rx = Math.round(12 * Math.max(s / 72, 0.8));
      var g = Kit.svg(parent, 'g', { 'class': ('snap ' + o.cls).trim() });
      g.ring = Kit.svg(g, 'rect', { 'class': 'snap-ring', x: cx - s / 2 - gap, y: cy - s / 2 - gap,
        width: s + 2 * gap, height: s + 2 * gap, rx: rx + 4 });
      g.box = Kit.svg(g, 'rect', { 'class': 'snap-box', x: cx - s / 2, y: cy - s / 2, width: s, height: s, rx: rx });
      g.label = Kit.svg(g, 'text', { x: cx, y: cy + 8.5 }, label);
      return g;
    },

    // The #g-meta page outline at any size: corner radius 4, a 20px fold (smaller on tiny pages).
    page: function (parent, x, y, w, h, cls) {
      var f = Math.min(20, w * 0.28), r = 4;
      var g = Kit.svg(parent, 'g', { 'class': ('file is-meta ' + (cls || '')).trim() });
      Kit.svg(g, 'path', { 'class': 'g-page', d:
        'M' + (x + r) + ',' + y + ' H' + (x + w - f) + ' L' + (x + w) + ',' + (y + f) +
        ' V' + (y + h - r) + ' Q' + (x + w) + ',' + (y + h) + ' ' + (x + w - r) + ',' + (y + h) +
        ' H' + (x + r) + ' Q' + x + ',' + (y + h) + ' ' + x + ',' + (y + h - r) +
        ' V' + (y + r) + ' Q' + x + ',' + y + ' ' + (x + r) + ',' + y + ' Z' });
      Kit.svg(g, 'path', { 'class': 'g-fold', d:
        'M' + (x + w - f) + ',' + y + ' V' + (y + f - 4) + ' Q' + (x + w - f) + ',' + (y + f) + ' ' +
        (x + w - f + 4) + ',' + (y + f) + ' H' + (x + w) });
      return g;
    },

    // A digit column shows digit d at yPercent -10 * d (its strip holds the ten digits, one per
    // line). The columns are clipped on purpose, so they carry data-audit="ignore".
    odometer: function (el, text) {
      el.textContent = '';
      el.classList.add('odo');
      el.setAttribute('aria-label', text);
      el._odo = { text: text, strips: [] };
      text.split('').forEach(function (ch) {
        var span = document.createElement('span');
        if (/[0-9]/.test(ch)) {
          span.className = 'odo-col';
          span.setAttribute('data-audit', 'ignore');
          span.setAttribute('aria-hidden', 'true');
          var strip = document.createElement('span');
          strip.className = 'odo-strip';
          strip.textContent = '0\n1\n2\n3\n4\n5\n6\n7\n8\n9';
          span.appendChild(strip);
          gsap.set(strip, { yPercent: -10 * Number(ch) });
          el._odo.strips.push(strip);
        } else {
          span.className = 'odo-sep';
          span.setAttribute('aria-hidden', 'true');
          span.textContent = ch;
          el._odo.strips.push(null);
        }
        el.appendChild(span);
      });
      return el;
    },

    roll: function (tl, el, text, vars, pos) {
      var v = assign({ duration: 0.7, ease: 'power1.inOut' }, vars);
      var from = el._odo.text;
      var sub = gsap.timeline();
      // The accessible value changes with the digits (a zero-length tween, so seeks revert it).
      sub.set(el, { attr: { 'aria-label': text }, immediateRender: false }, 0);
      el._odo.strips.forEach(function (strip, i) {
        if (!strip || from.charAt(i) === text.charAt(i)) return;
        sub.fromTo(strip, { yPercent: -10 * Number(from.charAt(i)) },
          { yPercent: -10 * Number(text.charAt(i)), duration: v.duration, ease: v.ease, immediateRender: false }, 0);
      });
      el._odo.text = text;
      return tl.add(sub, pos);
    },

    box: function (el) {
      var slide = el.closest('.slide');
      var r = el.getBoundingClientRect();
      var o = slide.getBoundingClientRect();
      var k = o.width / 1920 || 1;
      var x = (r.left - o.left) / k;
      var y = (r.top - o.top) / k;
      var w = r.width / k;
      var h = r.height / k;
      return { x: x, y: y, w: w, h: h, r: x + w, b: y + h, cx: x + w / 2, cy: y + h / 2 };
    },

    length: length,
    SVG_NS: SVG_NS
  };
})();
