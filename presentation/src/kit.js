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
