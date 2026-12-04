/*
 * Lakehouse kickoff deck engine. Plain browser JavaScript, no build step, works from file://.
 *
 * HOW TO WRITE A SLIDE
 * --------------------
 * 1. Markup, in src/index.html, as a direct child of <main id="stage">, in deck order:
 *
 *      <section class="slide" data-id="snapshots" data-title="Snapshots" data-layout="waterline">
 *        ...slide content, laid out on a 1920x1080 stage...
 *        <aside class="notes">Speaker notes, 3 to 8 sentences. Use <p> for paragraphs.</aside>
 *      </section>
 *
 *    data-layout is one of title | content | divider | waterline. A divider slide may contain
 *    elements with class "waterline": when the presenter moves forward into the divider, the engine
 *    adds .is-rising to them, which plays the CSS waterline-rise animation (see deck.css). Going
 *    back, jumps, reload and the overview show the divider as it ends up, without the rise.
 *    Style slides with .slide-based selectors, never #stage, so overview and presenter thumbnails
 *    (clones) look the same. Inline SVG may use ids (gradients, markers): clones get suffixed ids
 *    and their url(#id) / href="#id" / aria-* references are rewritten to match.
 *
 * 2. A slide with no module is static (0 steps). For an animated slide, add src/slides/NN-id.js,
 *    load it with a script tag after engine.js in index.html, and register it:
 *
 *      Deck.register('snapshots', {
 *        steps: ['catalog', 'metadata', 'commit'],     // one label per key press, in order
 *        build: function (el, gsap) {                   // el = the <section>; query inside it only
 *          var tl = gsap.timeline({ paused: true });
 *          tl.from(el.querySelector('.catalog'), { autoAlpha: 0, y: 30, duration: 0.5, ease: 'power2.out' })
 *            .addLabel('catalog')                       // label = END state of step 1
 *            .from(el.querySelectorAll('.file'), { autoAlpha: 0, stagger: 0.08, duration: 0.4 })
 *            .addLabel('metadata')                      // END state of step 2
 *            .to(el.querySelector('.pointer'), { x: 240, duration: 0.6, ease: 'power1.inOut' })
 *            .addLabel('commit');                       // END state of step 3 = end of the timeline
 *          return tl;                                   // must be paused (the engine pauses it anyway)
 *        },
 *        loop: function (el) {                          // optional ambient loop (title slide only)
 *          var t = gsap.to(el.querySelector('.shine'), { opacity: 0.4, repeat: -1, yoyo: true, duration: 1.6 });
 *          return { stop: function () { t.kill(); gsap.set(el.querySelector('.shine'), { clearProps: 'opacity' }); } };
 *        }
 *      });
 *
 *    Rules the engine relies on:
 *    - Step 0 is the timeline at time 0 (the slide as it first appears). Step k (1..n) is the label
 *      steps[k-1]; the last step is the end of the timeline, so put the last label at the very end.
 *    - Moving forward one step plays the timeline to the next label (tl.tweenTo). Going back, jumps,
 *      reload, overview, print and thumbnails seek instantly, with callbacks suppressed. So the
 *      state at every label must be fully described by tweens: do not rely on onComplete/call().
 *    - build() runs once per slide, after the web fonts have loaded (so text measures correctly)
 *      and before Deck.ready() resolves. Hidden slides are laid out, so measuring works.
 *      Slides that are not current rest at their final state.
 *    - Use power2.out for entrances and power1.inOut for moves, 0.3 to 0.7 s per tween.
 *    - Reduced motion: the engine seeks instead of playing, so steps still reveal, without movement.
 *    - loop() starts when the slide becomes current and is stopped on the first key press or
 *      navigation. It never runs in the presenter window, under reduced motion or when printing.
 *    - auto (optional): true, or { delay, hold, holds, replay } in seconds. When the presenter
 *      moves forward into the slide (or the deck opens on it), the engine plays the steps by itself:
 *      it waits delay (0.6), plays step 1, waits hold (1.4; holds: { label: seconds } overrides it
 *      after one step), plays step 2, and so on. With replay: seconds, it waits that long at the
 *      final state, goes back to step 0 and plays again, until a key is pressed. On an auto slide
 *      one press of Next shows the finished picture (or, once it is finished, the next slide) and
 *      Previous goes straight to the previous slide, so the slide never needs more than one press.
 *      P plays the slide again. Auto never runs in the presenter window (it mirrors the deck),
 *      under reduced motion (the slide is entered at its final state) or when printing.
 *    - Check a slide in a script with: await Deck.ready(); Deck.go(i, 'end'); Deck.audit(i).
 *      An empty array means nothing leaves the stage and no content overflows its box by more
 *      than 1px. Mark intentional bleed with data-audit="ignore" (on the outermost bleeding
 *      element: it skips that element and everything inside it).
 *
 * PUBLIC API (window.Deck)
 * ------------------------
 *   ready()            Promise, resolved once fonts are loaded and every timeline is built. Until
 *                      then count() is 0 and navigation does nothing; audit() logs an error.
 *   register(id, { steps, build, loop?, auto? })   see above; call before or after load
 *   count()            number of slides
 *   index()            current slide, 0-based
 *   step()             current step of the current slide, 0..stepsOf(index())
 *   stepsOf(i)         number of steps of slide i (0 for static slides)
 *   go(i, step?)       jump to slide i (clamped) at step (number, or 'end' = default = final state)
 *   next() / prev()    one step (or slide) forward / back; forward animates, back is instant
 *   advance() / retreat()   what the Next and Previous keys do: like next() / prev(), except on an
 *                      auto slide, where advance() jumps to the final state (then to the next slide)
 *                      and retreat() goes to the previous slide
 *   replay()           play the current slide's steps again from step 0 (the P key)
 *   notes(i)           plain-text speaker notes of slide i (paragraphs joined by a blank line)
 *   title(i)           data-title of slide i
 *   audit(i?)          [{slide, id, overflow: [string]}] for slides (all, or slide i) that, at their
 *                      final state, have elements leaving the 1920x1080 stage or content overflowing
 *                      its box by more than 1px; slide is 0-based; an empty array means clean.
 *                      Synchronous; call it after ready().
 *   on('change', fn)   fn({index, step, steps, count, from, fromStep, source}) after every change;
 *                      source is 'local' | 'hash' | 'remote' | 'sync'; returns an unsubscribe function
 *   _forceReducedMotion(true | false | null)   test hook; null follows prefers-reduced-motion
 *
 * Keys: Right arrow / Space / Page Down next; Left arrow / Page Up previous; Home / End; digits then
 * Enter jump; P replay the slide's animation; O overview; ? help; F full screen; S presenter window; R resets the presenter timer;
 * Down / Up arrow scroll the notes in the presenter window; Esc closes overlays. Touch: swipe left
 * or right.
 *
 * PRESENTER SYNC
 * --------------
 * S opens this same file with #presenter. Windows exchange
 *   {type:'deck', action:'state'|'go'|'next'|'prev'|'hello', index, step,
 *    doc, role:'deck'|'presenter', sender, seq, fresh?}
 * with postMessage(msg, '*') (opener / opened window) and BroadcastChannel('lakehouse-deck').
 * - doc (path + slide count) scopes messages to one deck file; other files and the test page are
 *   ignored. sender + seq drop our own echoes and the second copy of a message (two channels).
 * - A deck window follows presenter windows only (never another deck tab). A presenter follows
 *   only the deck window it is paired with: its opener (postMessage from window.opener), or, when
 *   it has no opener, the first deck that answers it (re-pairing to a deck that just loaded).
 * - 'hello' (presenter to deck) asks for the deck's state. A deck announces its state with
 *   fresh: true when it loads, so a presenter left open across a deck reload asks again and
 *   resyncs. Changes received from another window are never re-sent.
 * - Messages posted by the page to itself (window.postMessage) are trusted as local input.
 */
(function () {
  'use strict';

  var STAGE_W = 1920;
  var STAGE_H = 1080;
  var CROSSFADE_MS = 250; // keep in sync with --deck-crossfade in deck.css
  var CHANNEL_NAME = 'lakehouse-deck';
  var PRESENTER_HASH = '#presenter';
  var PRESENTER_WINDOW = 'lakehouse-presenter';
  var FONT_TIMEOUT_MS = 3000;
  var EPS = 1e-6;

  var root = document.documentElement;
  var modules = {};       // id -> module (from Deck.register)
  var slides = [];        // [{ el, id, title, mod, tl, steps }]
  var cur = 0;            // current slide index
  var curStep = 0;        // current step of the current slide
  var running = null;     // { i, time, tween }: the forward-step tween in flight
  var listeners = { change: [] };
  var initialized = false;
  var stage = null;
  var viewport = null;
  var forcedReduced = null;
  var mqReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var presenterMode = location.hash === PRESENTER_HASH;
  var navSource = 'local';
  var loopHandle = null;
  var auto = null;        // { i, timer }: the slide that is playing its steps by itself
  var autoDriving = false; // true while the auto player itself navigates
  var leaveTimers = {};
  var printing = false;
  var animateSlideChanges = false; // false until the first paint, so load and reload never fade
  var resolveReady;
  var readyPromise = new Promise(function (resolve) { resolveReady = resolve; });

  /* ------------------------------------------------------------------ helpers */

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function norm(text) { return String(text || '').replace(/\s+/g, ' ').trim(); }

  function make(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'text') el.textContent = attrs[k];
        else if (k === 'className') el.className = attrs[k];
        else el.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) { if (c) el.appendChild(c); });
    return el;
  }

  function onMedia(mq, fn) {
    if (!mq) return;
    if (mq.addEventListener) mq.addEventListener('change', fn);
    else if (mq.addListener) mq.addListener(fn);
  }

  function reduced() {
    return forcedReduced !== null ? forcedReduced : !!(mqReduced && mqReduced.matches);
  }

  function applyReducedClass() {
    root.classList.toggle('deck-reduced-motion', reduced());
    if (reduced()) { settle(); stopLoop(); stopAuto(); }
  }

  /* ------------------------------------------------------------------ steps */

  // Timeline time of step k on slide s: 0 for step 0, label steps[k-1], the end for the last step.
  function stepTime(s, k) {
    if (!s.tl) return 0;
    var n = s.steps.length;
    if (k >= n) return s.tl.duration();
    if (k <= 0) return 0;
    return s.tl.labels[s.steps[k - 1]];
  }

  function seekStep(i, k) {
    var s = slides[i];
    if (s && s.tl) s.tl.seek(stepTime(s, k), true);
  }

  function seekFinal(i) {
    var s = slides[i];
    if (s && s.tl) s.tl.seek(s.tl.duration(), true);
  }

  // Finish a forward-step tween instantly. Every entry point calls this first, so rapid input
  // always starts from a label and never leaves a half-built state behind.
  function settle() {
    if (!running) return;
    var r = running;
    running = null;
    r.tween.kill();
    slides[r.i].tl.seek(r.time, true);
  }

  function playStep(i, k) {
    var s = slides[i];
    if (!s.tl) return;
    var target = stepTime(s, k);
    if (reduced()) { s.tl.seek(target, true); return; }
    var entry = { i: i, time: target, tween: null };
    entry.tween = s.tl.tweenTo(target, {
      onComplete: function () { if (running === entry) running = null; }
    });
    running = entry;
  }

  // Run fn with slide i at its final state, then put the timeline back where it was.
  function withFinalState(i, fn) {
    var s = slides[i];
    if (i === cur) settle();
    var saved = s.tl ? s.tl.time() : 0;
    s.el.querySelectorAll('.waterline.is-rising').forEach(function (w) { w.classList.remove('is-rising'); });
    if (s.tl) s.tl.seek(s.tl.duration(), true);
    try {
      return fn();
    } finally {
      if (s.tl) s.tl.seek(saved, true);
    }
  }

  /* ------------------------------------------------------------------ registration */

  function register(id, mod) {
    if (typeof id !== 'string' || !id) { console.error('Deck.register: id must be a non-empty string'); return; }
    if (modules[id]) { console.error('Deck.register("' + id + '"): registered twice; keeping the first'); return; }
    if (!mod || !Array.isArray(mod.steps) || typeof mod.build !== 'function') {
      console.error('Deck.register("' + id + '"): expected { steps: string[], build: (el, gsap) => timeline }');
      return;
    }
    modules[id] = mod;
    if (initialized) {
      var i = indexOfId(id);
      if (i === -1) { console.error('Deck.register("' + id + '"): no <section class="slide" data-id="' + id + '">'); return; }
      attach(i);
      if (i === cur) { curStep = clamp(curStep, 0, slides[i].steps.length); seekStep(i, curStep); } else seekFinal(i);
    }
  }

  function indexOfId(id) {
    for (var i = 0; i < slides.length; i++) if (slides[i].id === id) return i;
    return -1;
  }

  // Build the slide's timeline once and validate its labels.
  function attach(i) {
    var s = slides[i];
    var mod = modules[s.id];
    s.mod = mod;
    if (!window.gsap) { console.error('Deck: GSAP is not loaded; slide "' + s.id + '" stays static'); return; }
    var tl;
    try {
      tl = mod.build(s.el, window.gsap);
    } catch (err) {
      console.error('Deck.register("' + s.id + '"): build() threw', err);
      return;
    }
    if (!tl || typeof tl.tweenTo !== 'function' || !tl.labels) {
      console.error('Deck.register("' + s.id + '"): build() must return a gsap timeline');
      return;
    }
    tl.pause();
    var last = -1;
    for (var k = 0; k < mod.steps.length; k++) {
      var label = mod.steps[k];
      if (!(label in tl.labels)) {
        console.error('Deck.register("' + s.id + '"): timeline has no label "' + label + '"; slide treated as static');
        tl.seek(tl.duration(), true);
        return;
      }
      if (tl.labels[label] < last - EPS) {
        console.error('Deck.register("' + s.id + '"): label "' + label + '" comes before the previous step');
      }
      last = tl.labels[label];
    }
    if (mod.steps.length && last < tl.duration() - EPS) {
      console.warn('Deck.register("' + s.id + '"): tweens after the last label "' +
        mod.steps[mod.steps.length - 1] + '" play as part of the last step');
    }
    s.tl = tl;
    s.steps = mod.steps.slice();
  }

  /* ------------------------------------------------------------------ navigation */

  function stepsOf(i) { var s = slides[i]; return s ? s.steps.length : 0; }

  function resolveStep(i, step) {
    var n = stepsOf(i);
    if (step === undefined || step === null || step === 'end') return n;
    var k = Math.floor(Number(step));
    return isNaN(k) ? n : clamp(k, 0, n);
  }

  function go(i, step) {
    if (!slides.length) return;
    var n = Math.floor(Number(i));
    if (isNaN(n)) return;
    n = clamp(n, 0, slides.length - 1);
    navigate(n, resolveStep(n, step), 'jump');
  }

  function next() {
    if (!slides.length) return;
    settle();
    if (curStep < stepsOf(cur)) navigate(cur, curStep + 1, 'step');
    else if (cur < slides.length - 1) {
      var t = cur + 1;
      navigate(t, reduced() && autoOf(t) ? stepsOf(t) : 0, 'forward');
    } else stopLoop();
  }

  function prev() {
    if (!slides.length) return;
    settle();
    if (curStep > 0) navigate(cur, curStep - 1, 'jump');
    else if (cur > 0) navigate(cur - 1, stepsOf(cur - 1), 'jump');
    else stopLoop();
  }

  // The single place where the deck state changes. mode: 'step' (play one step forward),
  // 'forward' (enter the next slide at step 0) or 'jump' (land instantly: back, go, hash, sync).
  function navigate(i, k, mode) {
    if (!autoDriving) { stopLoop(); stopAuto(); }
    settle();
    if (i === cur && k === curStep) return;
    var from = cur;
    var fromStep = curStep;
    if (i !== cur) {
      showSlide(i, from, mode === 'forward');
      seekStep(i, k);
    } else if (mode === 'step') {
      playStep(i, k);
    } else {
      seekStep(i, k);
    }
    cur = i;
    curStep = k;
    updateHash();
    if (i !== from) {
      announce();
      startLoop(i);
      if (mode === 'forward') startAuto(i);
    }
    emitChange(from, fromStep);
    if (navSource !== 'remote' && navSource !== 'sync') sendState();
  }

  function setInactive(el, inactive) {
    el.classList.toggle('is-current', !inactive);
    if (!inactive) el.classList.remove('is-leaving');
    el.setAttribute('aria-hidden', inactive ? 'true' : 'false');
    if (inactive) el.setAttribute('inert', ''); else el.removeAttribute('inert');
  }

  function showSlide(i, from, forward) {
    var leaving = slides[from];
    var entering = slides[i];
    clearTimeout(leaveTimers[i]);
    delete leaveTimers[i];
    slides.forEach(function (s) { s.el.classList.remove('is-leaving'); });
    setInactive(leaving.el, true);
    setInactive(entering.el, false);
    var animated = animateSlideChanges && !reduced();
    if (animated) {
      // The slide we leave stays opaque underneath while the new one fades in on top, so the
      // stage never shows through. Once covered, it is hidden and rests at its final state.
      leaving.el.classList.add('is-leaving');
      clearTimeout(leaveTimers[from]);
      leaveTimers[from] = setTimeout(function () {
        delete leaveTimers[from];
        leaving.el.classList.remove('is-leaving');
        if (from !== cur) seekFinal(from);
      }, CROSSFADE_MS + 50);
    } else {
      seekFinal(from);
    }
    if (animated && forward && entering.el.getAttribute('data-layout') === 'divider') rise(entering.el);
  }

  // Divider hook: restart the CSS waterline-rise animation on .waterline elements.
  function rise(el) {
    el.querySelectorAll('.waterline').forEach(function (w) {
      w.classList.remove('is-rising');
      void w.offsetWidth; // restart the animation
      w.classList.add('is-rising');
    });
  }

  function emitChange(from, fromStep) {
    var e = {
      index: cur, step: curStep, steps: stepsOf(cur), count: slides.length,
      from: from, fromStep: fromStep, source: navSource
    };
    listeners.change.slice().forEach(function (fn) {
      try { fn(e); } catch (err) { console.error('Deck change listener failed', err); }
    });
  }

  function on(event, fn) {
    if (!listeners[event]) listeners[event] = [];
    listeners[event].push(fn);
    return function off() {
      var list = listeners[event];
      var at = list.indexOf(fn);
      if (at !== -1) list.splice(at, 1);
    };
  }

  /* ------------------------------------------------------------------ loop */

  function startLoop(i) {
    stopLoop();
    var s = slides[i];
    if (!s || !s.mod || typeof s.mod.loop !== 'function') return;
    if (presenterMode || printing || reduced()) return;
    try {
      var handle = s.mod.loop(s.el);
      if (handle && typeof handle.stop === 'function') loopHandle = handle;
    } catch (err) {
      console.error('Deck: loop() of "' + s.id + '" threw', err);
    }
  }

  function stopLoop() {
    if (!loopHandle) return;
    var handle = loopHandle;
    loopHandle = null;
    try { handle.stop(); } catch (err) { console.error('Deck: loop stop() threw', err); }
  }

  /* ------------------------------------------------------------------ auto play */

  // The slide's auto settings in seconds, or null when it does not play by itself.
  function autoOf(i) {
    var s = slides[i];
    if (!s || !s.tl || !s.mod || !s.mod.auto || !s.steps.length) return null;
    var a = s.mod.auto === true ? {} : s.mod.auto;
    return {
      delay: typeof a.delay === 'number' ? a.delay : 0.6,
      hold: typeof a.hold === 'number' ? a.hold : 1.4,
      holds: a.holds || {},
      replay: typeof a.replay === 'number' && a.replay > 0 ? a.replay : 0
    };
  }

  function stopAuto() {
    if (!auto) return;
    clearTimeout(auto.timer);
    auto = null;
  }

  function startAuto(i) {
    stopAuto();
    var cfg = autoOf(i);
    if (!cfg || presenterMode || printing || reduced()) return;
    auto = { i: i, timer: null };
    auto.timer = setTimeout(autoTick, cfg.delay * 1000);
  }

  function autoNavigate(k, mode) {
    autoDriving = true;
    try { navigate(cur, k, mode); } finally { autoDriving = false; }
  }

  // Play the next step, then wait for it to finish plus its hold. At the end: stop, or wait and
  // start again from step 0 (replay).
  function autoTick() {
    if (!auto) return;
    var me = auto;
    var cfg = autoOf(cur);
    if (me.i !== cur || !cfg) { auto = null; return; }
    if (overviewOpen || helpOpen || document.hidden) { me.timer = setTimeout(autoTick, 500); return; }
    var s = slides[cur];
    var n = s.steps.length;
    var wait;
    if (curStep < n) {
      var k = curStep + 1;
      var played = stepTime(s, k) - stepTime(s, k - 1);
      autoNavigate(k, 'step');
      var label = s.steps[k - 1];
      var hold = typeof cfg.holds[label] === 'number' ? cfg.holds[label] : cfg.hold;
      if (k === n) {
        if (!cfg.replay) { auto = null; return; }
        hold = cfg.replay;
      }
      wait = played + hold;
    } else {
      if (!cfg.replay) { auto = null; return; }
      autoNavigate(0, 'jump');
      wait = cfg.delay;
    }
    if (auto === me) me.timer = setTimeout(autoTick, wait * 1000);
  }

  // What the Next key does. On an auto slide one press shows the finished picture.
  function advance() {
    if (!slides.length) return;
    if (autoOf(cur) && curStep < stepsOf(cur)) navigate(cur, stepsOf(cur), 'jump');
    else next();
  }

  // What the Previous key does. An auto slide is left in one press.
  function retreat() {
    if (!slides.length) return;
    if (autoOf(cur) && curStep > 0 && cur > 0) navigate(cur - 1, stepsOf(cur - 1), 'jump');
    else prev();
  }

  // Play the current slide's steps again from the start (by itself on an auto slide).
  function replay() {
    if (!slides.length || !stepsOf(cur)) return;
    navigate(cur, 0, 'jump');
    startAuto(cur);
  }

  /* ------------------------------------------------------------------ hash */

  function parseHash() {
    var m = /^#(\d+)$/.exec(location.hash);
    if (!m || !slides.length) return null;
    return clamp(parseInt(m[1], 10), 1, slides.length) - 1;
  }

  function updateHash() {
    if (presenterMode) return;
    var h = '#' + (cur + 1);
    if (location.hash === h) return;
    try {
      history.replaceState(null, '', h);
    } catch (err) {
      location.replace(h); // the hashchange it fires is a no-op: the index already matches
    }
  }

  function onHashChange() {
    if (presenterMode) return;
    var i = parseHash();
    if (i === null || i === cur) return;
    navSource = 'hash';
    try { go(i, 'end'); } finally { navSource = 'local'; }
  }

  /* ------------------------------------------------------------------ titles, notes */

  function titleOf(el, n) {
    var t = el.getAttribute('data-title');
    if (t) return norm(t);
    var h = el.querySelector('h1, h2');
    return h ? norm(h.textContent) : 'Slide ' + (n + 1);
  }

  function notes(i) {
    var s = slides[i];
    if (!s) return '';
    var aside = s.el.querySelector('.notes');
    if (!aside) return '';
    var paras = aside.querySelectorAll('p');
    if (!paras.length) return norm(aside.textContent);
    return Array.prototype.map.call(paras, function (p) { return norm(p.textContent); })
      .filter(Boolean).join('\n\n');
  }

  function title(i) { return slides[i] ? slides[i].title : ''; }

  /* ------------------------------------------------------------------ stage scaling */

  function fitStage() {
    if (!stage || !viewport) return;
    var w = viewport.clientWidth;
    var h = viewport.clientHeight;
    if (w && h) stage.style.setProperty('--deck-scale', String(Math.min(w / STAGE_W, h / STAGE_H)));
    fitThumbs();
  }

  function fitThumbs() {
    document.querySelectorAll('[data-thumb-scale-host]').forEach(function (host) {
      var probe = host.querySelector('.deck-thumb');
      if (probe && probe.clientWidth) host.style.setProperty('--thumb-scale', String(probe.clientWidth / STAGE_W));
    });
  }

  /* ------------------------------------------------------------------ audit */

  function describe(node) {
    var d = node.tagName.toLowerCase();
    if (node.id) d += '#' + node.id;
    var cls = node.getAttribute('class');
    if (cls && cls.trim()) d += '.' + cls.trim().split(/\s+/).join('.');
    var text = norm(node.textContent);
    if (text) d += ' "' + (text.length > 40 ? text.slice(0, 40) + '...' : text) + '"';
    return d;
  }

  function transparent(node, slideEl, cache) {
    if (!node || node === slideEl) return false;
    if (cache.has(node)) return cache.get(node);
    var t = parseFloat(getComputedStyle(node).opacity) === 0 || transparent(node.parentElement, slideEl, cache);
    cache.set(node, t);
    return t;
  }

  // The element whose box holds a text node: the nearest ancestor that is not display inline.
  function boxOf(node, slideEl, styles) {
    for (var a = node; a && a !== slideEl; a = a.parentElement) {
      var d = (styles.get(a) || getComputedStyle(a)).display;
      if (d !== 'inline' && d !== 'contents') return a;
    }
    return null;
  }

  /*
   * Overflow, per element with a box:
   * - horizontal: scrollWidth > clientWidth + 1.
   * - vertical, element that holds text directly: scrollHeight > clientHeight + 1 + overhang.
   *   With a tight line-height, Chrome counts the font's content area (measured here from a text
   *   range, about 1.35em for Plex) in scrollHeight, so a headline at line-height 1.05 "overflows"
   *   its line box by about 0.15em without anything being cut. That allowance applies only to the
   *   element holding the text, never to its ancestors.
   * - vertical, other HTML elements: the lowest border-box bottom of the descendants it contains
   *   (not clipped by a box in between, not positioned against something outside) must not pass
   *   the bottom of its padding box by more than 1px. Border boxes do not include glyph overhang,
   *   so clipped body text in a card that also holds a tight heading is caught.
   */
  function measure(slideEl, origin, scale) {
    var found = [];
    var r1 = function (v) { return Math.round(v * 10) / 10; };
    var styles = new Map();
    var hiddenCache = new Map();
    var nodes = Array.prototype.filter.call(slideEl.querySelectorAll('*'), function (node) {
      return !node.closest('.notes, [data-audit="ignore"]');
    });
    nodes.forEach(function (node) { styles.set(node, getComputedStyle(node)); });
    var visible = nodes.filter(function (node) {
      var cs = styles.get(node);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
      return !transparent(node, slideEl, hiddenCache);
    });
    var rects = new Map();
    visible.forEach(function (node) { rects.set(node, node.getBoundingClientRect()); });

    // Glyph overhang of the text each box holds directly.
    var holdsText = new Set();
    var overhang = new Map();
    var range = document.createRange();
    visible.forEach(function (node) {
      if (node.closest('svg')) return;
      Array.prototype.forEach.call(node.childNodes, function (c) {
        if (c.nodeType !== 3 || !c.nodeValue.trim()) return;
        var box = boxOf(node, slideEl, styles);
        if (!box) return;
        holdsText.add(box);
        var lh = parseFloat(styles.get(node).lineHeight);
        if (isNaN(lh)) return; // line-height: normal fits the content area
        range.selectNodeContents(c);
        var h = 0;
        Array.prototype.forEach.call(range.getClientRects(), function (r) { h = Math.max(h, r.height / scale); });
        var o = Math.max(0, (h - lh) / 2);
        if (o > (overhang.get(box) || 0)) overhang.set(box, o);
      });
    });

    // Lowest descendant border-box bottom per containing element.
    var deepest = new Map();
    visible.forEach(function (d) {
      var r = rects.get(d);
      if (!r.width && !r.height) return;
      var cs = styles.get(d);
      if (cs.position === 'fixed') return;
      var a = d.parentElement;
      if (cs.position === 'absolute' && d instanceof HTMLElement) {
        a = d.offsetParent; // its containing block; boxes in between do not contain it
        if (!a || a === slideEl || !slideEl.contains(a)) return;
      }
      var bottom = (r.bottom - origin.top) / scale;
      for (; a && a !== slideEl; a = a.parentElement) {
        if ((deepest.has(a) ? deepest.get(a) : -Infinity) < bottom) deepest.set(a, bottom);
        if ((styles.get(a) || getComputedStyle(a)).overflowY !== 'visible') break; // clipped here
      }
    });

    visible.forEach(function (node) {
      var r = rects.get(node);
      if (r.width > 0 || r.height > 0) {
        var x = (r.left - origin.left) / scale;
        var y = (r.top - origin.top) / scale;
        var w = r.width / scale;
        var h = r.height / scale;
        if (x < -0.5 || y < -0.5 || x + w > STAGE_W + 0.5 || y + h > STAGE_H + 0.5) {
          found.push(describe(node) + ' at ' + r1(x) + ',' + r1(y) + ' size ' + r1(w) + 'x' + r1(h) +
            ' leaves the 1920x1080 stage');
        }
      }
      var cw = node.clientWidth;
      var ch = node.clientHeight;
      if (!(cw > 0 || ch > 0)) return;
      var contentH = null;
      if (holdsText.has(node)) {
        if (node.scrollHeight > ch + 1 + (overhang.get(node) || 0)) contentH = node.scrollHeight;
      } else if (node instanceof HTMLElement && deepest.has(node)) {
        var top = (r.top - origin.top) / scale + (parseFloat(styles.get(node).borderTopWidth) || 0);
        var bottom = deepest.get(node);
        if (bottom > top + ch + 1) contentH = Math.round(bottom - top);
      }
      if (node.scrollWidth > cw + 1 || contentH !== null) {
        found.push(describe(node) + ' content ' + node.scrollWidth + 'x' +
          (contentH !== null ? contentH : node.scrollHeight) + ' overflows its box ' + cw + 'x' + ch);
      }
    });
    return found;
  }

  function audit(only) {
    if (!initialized) {
      console.error('Deck.audit(): called before Deck.ready() resolved (fonts and timelines not ready yet)');
      return [];
    }
    if (!slides.length) return [];
    var list = [];
    if (only === undefined) {
      for (var i = 0; i < slides.length; i++) list.push(i);
    } else {
      var n = Math.floor(Number(only));
      if (isNaN(n) || n < 0 || n >= slides.length) return [];
      list.push(n);
    }
    settle();
    var report = [];
    list.forEach(function (j) {
      var overflow = withFinalState(j, function () {
        var origin = stage.getBoundingClientRect();
        var scale = origin.width / STAGE_W || 1;
        return measure(slides[j].el, origin, scale);
      });
      if (overflow.length) report.push({ slide: j, id: slides[j].id, overflow: overflow });
    });
    return report;
  }

  /* ------------------------------------------------------------------ thumbnails */

  var cloneSeq = 0;
  var ID_LIST_ATTRS = ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-flowto',
    'aria-activedescendant', 'aria-details', 'aria-errormessage', 'for', 'headers', 'list', 'form'];

  // Give every id in a clone a unique suffix and point the clone's own references at the new ids,
  // so inline SVG gradients, markers and clip paths keep working without duplicate ids.
  function suffixIds(copy) {
    var suffix = '--clone' + (++cloneSeq);
    var all = [copy].concat(Array.prototype.slice.call(copy.querySelectorAll('*')));
    var map = {};
    all.forEach(function (n) {
      if (n.id) { map[n.id] = n.id + suffix; n.id = map[n.id]; }
    });
    if (!Object.keys(map).length) return;
    var urlRef = /url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/g;
    all.forEach(function (n) {
      Array.prototype.forEach.call(n.attributes, function (attr) {
        var v = attr.value;
        var nv = v;
        if ((attr.name === 'href' || attr.name === 'xlink:href') && v.charAt(0) === '#') {
          if (map[v.slice(1)]) nv = '#' + map[v.slice(1)];
        } else if (ID_LIST_ATTRS.indexOf(attr.name) !== -1) {
          nv = v.split(/\s+/).map(function (t) { return map[t] || t; }).join(' ');
        } else if (v.indexOf('url(') !== -1) {
          nv = v.replace(urlRef, function (m, q, id) { return map[id] ? 'url(' + q + '#' + map[id] + q + ')' : m; });
        }
        if (nv !== v) attr.value = nv;
      });
      if (n.tagName && n.tagName.toLowerCase() === 'style' && n.textContent.indexOf('url(') !== -1) {
        n.textContent = n.textContent.replace(urlRef, function (m, q, id) {
          return map[id] ? 'url(' + q + '#' + map[id] + q + ')' : m;
        });
      }
    });
  }

  // A static copy of slide i at its final state, for the overview and the presenter preview.
  function finalClone(i) {
    var copy = withFinalState(i, function () { return slides[i].el.cloneNode(true); });
    copy.classList.remove('is-current', 'is-leaving');
    copy.classList.add('is-clone');
    copy.removeAttribute('inert');
    copy.setAttribute('aria-hidden', 'true');
    copy.querySelectorAll('.notes').forEach(function (n) { n.remove(); });
    copy.querySelectorAll('.is-rising').forEach(function (n) { n.classList.remove('is-rising'); });
    copy.querySelectorAll('a, button, input, select, textarea, [tabindex]').forEach(function (n) {
      n.setAttribute('tabindex', '-1');
    });
    suffixIds(copy);
    var box = make('div', { className: 'stage stage-clone' }, [copy]);
    return make('div', { className: 'deck-thumb', 'aria-hidden': 'true' }, [box]);
  }

  /* ------------------------------------------------------------------ overlays */

  var ui = {};
  var overviewOpen = false;
  var helpOpen = false;
  var lastFocus = null;

  var HELP_ROWS = [
    ['Next step or slide', ['Right arrow', 'Space', 'Page Down']],
    ['Previous step or slide', ['Left arrow', 'Page Up']],
    ['First or last slide', ['Home', 'End']],
    ['Go to a slide', ['the slide number', 'Enter']],
    ['Play the slide’s animation again', ['P']],
    ['Overview of all slides', ['O']],
    ['Presenter window', ['S']],
    ['Full screen', ['F']],
    ['Reset the timer (presenter window)', ['R']],
    ['Scroll the notes (presenter window)', ['Down arrow', 'Up arrow']],
    ['This help', ['?']],
    ['Close the overview or help', ['Esc']]
  ];

  function buildChrome() {
    // Live region: announces "Slide n of N: title" to screen readers.
    ui.live = make('div', { className: 'deck-sr-only', 'aria-live': 'polite', 'aria-atomic': 'true' });

    // Overview grid.
    ui.ovGrid = make('div', { className: 'deck-ov-grid', role: 'list' });
    ui.ovClose = make('button', { type: 'button', className: 'deck-button deck-ov-close', text: 'Close' });
    ui.ovClose.addEventListener('click', closeOverview);
    ui.overview = make('div', {
      className: 'deck-overlay deck-overview', role: 'dialog', 'aria-modal': 'true',
      'aria-labelledby': 'deck-ov-title', 'data-thumb-scale-host': ''
    }, [
      make('div', { className: 'deck-ov-head' }, [
        make('h2', { className: 'deck-overlay-title', id: 'deck-ov-title', text: 'All slides' }),
        ui.ovClose
      ]),
      ui.ovGrid
    ]);
    ui.overview.hidden = true;
    ui.ovGrid.addEventListener('click', function (e) {
      var item = e.target.closest('.deck-ov-item');
      if (!item) return;
      var i = Number(item.getAttribute('data-index'));
      closeOverview();
      go(i, 'end');
    });

    // Help.
    var dl = make('dl', { className: 'deck-help-keys' });
    HELP_ROWS.forEach(function (row) {
      var keys = make('dd');
      row[1].forEach(function (k, n) {
        if (n) keys.appendChild(document.createTextNode(row[0] === 'Go to a slide' ? ' then ' : ' or '));
        keys.appendChild(k === 'the slide number' ? document.createTextNode('type the slide number') : make('kbd', { text: k }));
      });
      dl.appendChild(make('dt', { text: row[0] }));
      dl.appendChild(keys);
    });
    ui.helpClose = make('button', { type: 'button', className: 'deck-button', text: 'Close' });
    ui.helpClose.addEventListener('click', closeHelp);
    ui.help = make('div', {
      className: 'deck-overlay deck-help', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'deck-help-title'
    }, [make('div', { className: 'deck-help-panel' }, [
      make('h2', { className: 'deck-overlay-title', id: 'deck-help-title', text: 'Keyboard' }),
      dl,
      make('p', { className: 'deck-help-touch', text: 'On a touch screen, swipe left or right.' }),
      ui.helpClose
    ])]);
    ui.help.hidden = true;
    ui.help.addEventListener('click', function (e) { if (e.target === ui.help) closeHelp(); });

    // Jump prompt and short messages.
    ui.toast = make('div', { className: 'deck-toast', role: 'status' });
    ui.toast.hidden = true;

    [ui.live, ui.overview, ui.help, ui.toast].forEach(function (el) { document.body.appendChild(el); });
  }

  function announce() {
    if (ui.live) ui.live.textContent = 'Slide ' + (cur + 1) + ' of ' + slides.length + ': ' + title(cur);
  }

  var toastTimer = null;
  function toast(text, ms) {
    ui.toast.textContent = text;
    ui.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { ui.toast.hidden = true; }, ms || 2500);
  }

  function openOverview() {
    if (overviewOpen || !slides.length) return;
    setJump('');
    closeHelp();
    settle();
    stopLoop();
    lastFocus = document.activeElement;
    var cols = slides.length <= 3 ? slides.length : slides.length <= 8 ? 4 : slides.length <= 15 ? 5 : 6;
    ui.overview.style.setProperty('--ov-cols', String(cols));
    ui.ovGrid.textContent = '';
    slides.forEach(function (s, i) {
      var btn = make('button', {
        type: 'button', className: 'deck-ov-item', 'data-index': String(i),
        'aria-label': 'Slide ' + (i + 1) + ': ' + s.title
      }, [
        finalClone(i),
        make('span', { className: 'deck-ov-caption' }, [
          make('span', { className: 'deck-ov-num', text: String(i + 1) }),
          make('span', { className: 'deck-ov-title', text: s.title })
        ])
      ]);
      if (i === cur) btn.setAttribute('aria-current', 'true');
      ui.ovGrid.appendChild(make('div', { role: 'listitem' }, [btn]));
    });
    ui.overview.hidden = false;
    overviewOpen = true;
    fitThumbs();
    var current = ui.ovGrid.querySelector('[aria-current="true"]');
    if (current) { current.focus(); current.scrollIntoView({ block: 'nearest' }); }
  }

  function closeOverview() {
    if (!overviewOpen) return;
    overviewOpen = false;
    ui.overview.hidden = true;
    ui.ovGrid.textContent = '';
    restoreFocus();
  }

  function openHelp() {
    if (helpOpen) return;
    setJump('');
    closeOverview();
    lastFocus = document.activeElement;
    ui.help.hidden = false;
    helpOpen = true;
    ui.helpClose.focus();
  }

  function closeHelp() {
    if (!helpOpen) return;
    helpOpen = false;
    ui.help.hidden = true;
    restoreFocus();
  }

  function restoreFocus() {
    var target = lastFocus;
    lastFocus = null;
    if (target && target !== document.body && document.contains(target) && target.focus) target.focus();
    else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function focusItem(el) {
    el.focus();
    if (el.classList.contains('deck-ov-item')) el.scrollIntoView({ block: 'nearest' });
  }

  function overviewKey(e) {
    var items = Array.prototype.slice.call(ui.ovGrid.querySelectorAll('.deck-ov-item'));
    if (e.key === 'Tab') {
      // Keep focus inside the dialog: Close, then the thumbnails, wrapping both ways.
      var ring = [ui.ovClose].concat(items);
      var pos = ring.indexOf(document.activeElement);
      var nextPos = e.shiftKey ? (pos <= 0 ? ring.length - 1 : pos - 1) : (pos === -1 || pos === ring.length - 1 ? 0 : pos + 1);
      focusItem(ring[nextPos]);
      e.preventDefault();
      return;
    }
    var at = items.indexOf(document.activeElement);
    var cols = getComputedStyle(ui.ovGrid).gridTemplateColumns.split(' ').length || 1;
    var to = -1;
    switch (e.key) {
      case 'Escape': case 'o': case 'O': closeOverview(); e.preventDefault(); return;
      case 'ArrowRight': to = at + 1; break;
      case 'ArrowLeft': to = at - 1; break;
      case 'ArrowDown': to = at + cols; break;
      case 'ArrowUp': to = at - cols; break;
      case 'Home': to = 0; break;
      case 'End': to = items.length - 1; break;
      default: return; // Enter and Space activate the focused button natively
    }
    e.preventDefault();
    if (at === -1) to = cur;
    focusItem(items[clamp(to, 0, items.length - 1)]);
  }

  /* ------------------------------------------------------------------ keyboard, touch, fullscreen */

  var MODIFIER_KEYS = /^(Shift|Control|Alt|AltGraph|Meta|OS|CapsLock|Fn|FnLock|NumLock)$/;
  var jumpBuffer = '';
  var jumpTimer = null;

  function setJump(text) {
    var had = jumpBuffer !== '';
    jumpBuffer = text;
    clearTimeout(jumpTimer);
    if (!jumpBuffer) {
      if (had && ui.toast) ui.toast.hidden = true;
      return;
    }
    clearTimeout(toastTimer);
    ui.toast.textContent = 'Go to slide ' + jumpBuffer + ' (Enter)';
    ui.toast.hidden = false;
    jumpTimer = setTimeout(function () { setJump(''); }, 4000);
  }

  function onKey(e) {
    stopLoop();
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    var key = e.key;
    if (overviewOpen) { overviewKey(e); return; }
    if (helpOpen) {
      if (key === 'Escape' || key === '?') { closeHelp(); e.preventDefault(); }
      else if (key === 'Tab') { ui.helpClose.focus(); e.preventDefault(); } // the only control: keep focus
      return;
    }
    if (/^[0-9]$/.test(key)) { setJump((jumpBuffer + key).slice(-4)); e.preventDefault(); return; }
    if (jumpBuffer) {
      if (key === 'Enter') {
        var n = parseInt(jumpBuffer, 10);
        setJump('');
        if (n >= 1) go(n - 1, 'end');
        e.preventDefault();
        return;
      }
      if (key === 'Backspace') { setJump(jumpBuffer.slice(0, -1)); e.preventDefault(); return; }
      if (MODIFIER_KEYS.test(key)) return; // e.g. Shift on keyboards that need it for digits
      setJump(''); // any other key cancels the jump, then does its own job
      if (key === 'Escape') { e.preventDefault(); return; }
    }
    switch (key) {
      case 'ArrowRight': case 'PageDown': case ' ': case 'Spacebar': advance(); break;
      case 'ArrowLeft': case 'PageUp': retreat(); break;
      case 'p': case 'P': replay(); break;
      case 'Home': go(0, 'end'); break;
      case 'End': go(slides.length - 1, 'end'); break;
      case 'f': case 'F': toggleFullscreen(); break;
      case 's': case 'S': if (presenterMode) return; openPresenter(); break;
      case 'o': case 'O': openOverview(); break;
      case '?': openHelp(); break;
      case 'r': case 'R': if (!presenterMode) return; resetTimer(); break;
      case 'ArrowDown': case 'ArrowUp': if (!presenterMode) return; scrollNotes(key === 'ArrowDown' ? 1 : -1); break;
      default: return;
    }
    e.preventDefault();
  }

  function toggleFullscreen() {
    var d = document;
    var r = root;
    try {
      var p;
      if (d.fullscreenElement || d.webkitFullscreenElement) {
        p = (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      } else if (r.requestFullscreen || r.webkitRequestFullscreen) {
        p = (r.requestFullscreen || r.webkitRequestFullscreen).call(r);
      }
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (err) { /* full screen not allowed here */ }
  }

  var touchStart = null;
  function onTouchStart(e) {
    stopLoop();
    touchStart = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }
  function onTouchEnd(e) {
    if (!touchStart || overviewOpen || helpOpen) { touchStart = null; return; }
    var t = e.changedTouches[0];
    var dx = t.clientX - touchStart.x;
    var dy = t.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      if (dx < 0) advance(); else retreat();
    }
  }

  /* ------------------------------------------------------------------ print */

  function preparePrint() {
    if (printing) return;
    printing = true;
    stopAuto();
    settle();
    stopLoop();
    closeOverview();
    closeHelp();
    slides.forEach(function (s, i) {
      seekFinal(i);
      s.el.querySelectorAll('.waterline.is-rising').forEach(function (w) { w.classList.remove('is-rising'); });
    });
  }

  function restorePrint() {
    if (!printing) return;
    printing = false;
    seekStep(cur, curStep);
  }

  /* ------------------------------------------------------------------ sync between windows */

  var SENDER = Math.random().toString(36).slice(2) + Date.now().toString(36);
  var DOC_KEY = '';         // set at init: path + slide count
  var seq = 0;
  var lastSeq = {};
  var peers = [];
  var channel = null;
  var openerWin = null;
  var pairedDeck = null;    // presenter only: sender id of the deck window it follows
  var probed = {};          // presenter only: deck senders we already asked for their state
  var awaitingSync = false;

  function addPeer(w) {
    if (w && w !== window && peers.indexOf(w) === -1) peers.push(w);
  }

  function hasOpener() {
    try { return !!openerWin && !openerWin.closed; } catch (err) { return false; }
  }

  function send(msg) {
    msg.type = 'deck';
    msg.doc = DOC_KEY;
    msg.role = presenterMode ? 'presenter' : 'deck';
    msg.sender = SENDER;
    msg.seq = ++seq;
    peers = peers.filter(function (w) {
      try {
        if (w.closed) return false;
        w.postMessage(msg, '*');
      } catch (err) { /* window gone */ }
      return true;
    });
    if (channel) {
      try { channel.postMessage(msg); } catch (err) { /* channel closed */ }
    }
  }

  function sendState(extra) {
    var msg = { action: 'state', index: cur, step: curStep };
    if (extra) Object.keys(extra).forEach(function (k) { msg[k] = extra[k]; });
    send(msg);
  }

  function positionAfter(i, k) {
    if (k < stepsOf(i)) return [i, k + 1];
    return i < slides.length - 1 ? [i + 1, 0] : null;
  }

  function positionBefore(i, k) {
    if (k > 0) return [i, k - 1];
    return i > 0 ? [i - 1, stepsOf(i - 1)] : null;
  }

  // Mirror another window: animate when it is one step ahead, otherwise land instantly.
  function applyState(i, k) {
    settle();
    var ahead = positionAfter(cur, curStep);
    var behind = positionBefore(cur, curStep);
    if (ahead && ahead[0] === i && ahead[1] === k) next();
    else if (behind && behind[0] === i && behind[1] === k) prev();
    else go(i, k);
  }

  // Should this window act on a message from another window of the same deck file?
  function accepts(data, fromOpener) {
    if (!presenterMode) return data.role === 'presenter'; // a deck follows presenters, not other decks
    if (data.role !== 'deck' || data.action === 'hello') return false;
    if (fromOpener) return true;                          // the deck window that opened us
    if (hasOpener()) return !!data.sender && data.sender === pairedDeck;
    return pairedDeck === null || data.sender === pairedDeck || data.fresh === true;
  }

  // A presenter hears a deck it does not follow (for example its deck window was reloaded and has
  // a new sender id): ask its opener for the state once; the opener's reply re-pairs it.
  function probe(data) {
    if (!presenterMode || awaitingSync || data.role !== 'deck' || !data.sender) return;
    if (probed[data.sender] || !hasOpener()) return;
    probed[data.sender] = true;
    send({ action: 'hello' });
  }

  function receive(data, source) {
    if (!data || typeof data !== 'object' || data.type !== 'deck' || typeof data.action !== 'string') return;
    if (!initialized || !slides.length) return;
    if (data.sender && data.sender === SENDER) return;   // our own echo
    var self = source === window;                        // posted by this page's own scripts
    if (!self && data.doc !== DOC_KEY) return;           // another deck file, or the test page
    if (source && !self) addPeer(source);
    var fromOpener = !self && !!source && source === openerWin;
    if (!self && !accepts(data, fromOpener)) { probe(data); return; }
    if (data.sender && typeof data.seq === 'number') {
      if ((lastSeq[data.sender] || 0) >= data.seq) return; // same message via the other channel
      lastSeq[data.sender] = data.seq;
    }
    if (presenterMode && !self) pairedDeck = data.sender;
    if (data.action === 'hello') { sendState(); return; } // only a deck gets here (from a presenter)
    var hasIndex = typeof data.index === 'number' && isFinite(data.index);
    var src = 'remote';
    if (data.action === 'state' && awaitingSync) { src = 'sync'; awaitingSync = false; }
    navSource = src;
    try {
      if (data.action === 'go' && hasIndex) go(data.index, data.step === undefined ? 'end' : data.step);
      else if (data.action === 'next') next();
      else if (data.action === 'prev') prev();
      else if (data.action === 'state' && hasIndex) {
        var i = clamp(Math.floor(data.index), 0, slides.length - 1);
        applyState(i, resolveStep(i, data.step));
      }
    } finally {
      navSource = 'local';
    }
  }

  function setupSync() {
    DOC_KEY = location.pathname + '|' + slides.length;
    window.addEventListener('message', function (e) { receive(e.data, e.source); });
    if (typeof BroadcastChannel === 'function') {
      try {
        channel = new BroadcastChannel(CHANNEL_NAME);
        channel.onmessage = function (e) { receive(e.data, null); };
      } catch (err) { channel = null; }
    }
    try { openerWin = window.opener || null; } catch (err) { openerWin = null; }
    addPeer(openerWin);
  }

  function openPresenter() {
    var url = location.href.split('#')[0] + PRESENTER_HASH;
    var w = null;
    try { w = window.open(url, PRESENTER_WINDOW, 'popup,width=1280,height=800'); } catch (err) { w = null; }
    if (!w) {
      toast('The browser blocked the presenter window. Allow pop-ups for this page, then press S again.', 5000);
      return;
    }
    addPeer(w);
    try { w.focus(); } catch (err) { /* focus not allowed */ }
    // An already-open presenter does not reload, so tell it where we are. A new one asks with 'hello'.
    sendState();
  }

  /* ------------------------------------------------------------------ presenter view */

  var pv = {};
  var timerStart = null;
  var pvNextIndex = null;
  var pvNotesIndex = null;

  function formatElapsed(ms) {
    var s = Math.floor(ms / 1000);
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return (h ? h + ':' + two(m) : two(m)) + ':' + two(sec);
  }

  function renderTimer() {
    pv.timer.textContent = formatElapsed(timerStart === null ? 0 : Date.now() - timerStart);
    pv.timer.classList.toggle('is-idle', timerStart === null);
  }

  function resetTimer() {
    timerStart = null;
    renderTimer();
    toast('Timer reset. It starts again on the next slide change.');
  }

  function renderPresenter() {
    pv.counter.textContent = (cur + 1) + ' / ' + slides.length;
    var n = stepsOf(cur);
    pv.step.textContent = n ? 'Step ' + curStep + ' of ' + n : 'No steps';
    pv.current.textContent = title(cur);
    // Notes change with the slide only, so a pane scrolled down stays put while you step.
    if (cur !== pvNotesIndex) {
      pvNotesIndex = cur;
      pv.notes.textContent = '';
      var text = notes(cur);
      (text ? text.split('\n\n') : ['No notes for this slide.']).forEach(function (para) {
        pv.notes.appendChild(make('p', { text: para }));
      });
      pv.notes.scrollTop = 0;
    }
    var nextIndex = cur + 1 < slides.length ? cur + 1 : -1;
    if (nextIndex !== pvNextIndex) {
      pvNextIndex = nextIndex;
      pv.thumb.textContent = '';
      if (nextIndex === -1) {
        pv.nextTitle.textContent = 'End of the deck';
      } else {
        pv.nextTitle.textContent = (nextIndex + 1) + '. ' + title(nextIndex);
        pv.thumb.appendChild(finalClone(nextIndex));
        fitThumbs();
      }
    }
    updateNotesCue();
  }

  // Shows the "more below" cue while the notes run on past the bottom of their pane.
  function updateNotesCue() {
    var body = pv.notes;
    pv.notesBox.classList.toggle('has-more', body.scrollHeight - body.scrollTop - body.clientHeight > 2);
  }

  // Down / Up arrow in the presenter window: scroll the notes by most of a pane, keeping a few
  // lines in view for context.
  function scrollNotes(dir) {
    var body = pv.notes;
    var by = dir * Math.max(40, Math.round(body.clientHeight * 0.7));
    if (typeof body.scrollBy === 'function') body.scrollBy({ top: by, behavior: reduced() ? 'auto' : 'smooth' });
    else body.scrollTop += by;
  }

  function buildPresenter() {
    root.classList.add('presenter-mode');
    document.title = 'Presenter view: ' + document.title;
    viewport.setAttribute('aria-label', 'Current slide');
    pv.counter = make('span', { className: 'pv-counter' });
    pv.step = make('span', { className: 'pv-step' });
    pv.current = make('span', { className: 'pv-current-title' });
    pv.timer = make('span', { className: 'pv-timer', role: 'timer', 'aria-label': 'Elapsed time' });
    pv.nextTitle = make('p', { className: 'pv-next-title' });
    pv.thumb = make('div', { className: 'pv-thumb' });
    pv.notes = make('div', { className: 'pv-notes-body' });
    pv.more = make('p', { className: 'pv-more', 'aria-hidden': 'true', text: 'More below: press the Down arrow' });
    var bar = make('header', { className: 'pv-bar' }, [
      pv.counter, pv.step, pv.current,
      make('span', { className: 'pv-timer-wrap' }, [pv.timer, make('span', { className: 'pv-hint', text: 'R resets' })])
    ]);
    var nextBox = make('section', { className: 'pv-next', 'aria-label': 'Next slide', 'data-thumb-scale-host': '' }, [
      make('h2', { className: 'pv-label', text: 'Next slide' }), pv.nextTitle, pv.thumb
    ]);
    var notesBox = make('section', { className: 'pv-notes', 'aria-label': 'Speaker notes' }, [
      make('h2', { className: 'pv-label', text: 'Notes' }), pv.notes, pv.more
    ]);
    pv.notesBox = notesBox;
    pv.notes.addEventListener('scroll', updateNotesCue, { passive: true });
    window.addEventListener('resize', updateNotesCue);
    if (typeof ResizeObserver === 'function') new ResizeObserver(updateNotesCue).observe(pv.notes);
    // The wrapper uses display: contents, so its parts and the slide viewport share one page grid.
    document.body.appendChild(make('div', { className: 'deck-presenter' }, [bar, nextBox, notesBox]));
    on('change', function (e) {
      if (e.source !== 'sync' && timerStart === null) timerStart = Date.now();
      if (e.source === 'local' || e.source === 'hash') awaitingSync = false;
      renderPresenter();
      renderTimer();
    });
    renderPresenter();
    renderTimer();
    setInterval(renderTimer, 500);
  }

  /* ------------------------------------------------------------------ init */

  function init() {
    if (initialized) return;
    stage = document.getElementById('stage');
    if (!stage) { console.error('Deck: no element with id="stage"'); resolveReady(window.Deck); return; }
    initialized = true;
    viewport = stage.parentElement;
    var els = stage.querySelectorAll('section.slide');
    slides = Array.prototype.map.call(els, function (el, n) {
      return { el: el, id: el.getAttribute('data-id') || 'slide-' + (n + 1), title: titleOf(el, n), mod: null, tl: null, steps: [] };
    });
    slides.forEach(function (s, n) {
      s.el.setAttribute('role', 'group');
      s.el.setAttribute('aria-roledescription', 'slide');
      s.el.setAttribute('aria-label', (n + 1) + ' of ' + slides.length + ': ' + s.title);
    });
    if (slides.length) slides[slides.length - 1].el.classList.add('is-last');
    Object.keys(modules).forEach(function (id) {
      var i = indexOfId(id);
      if (i === -1) console.error('Deck.register("' + id + '"): no <section class="slide" data-id="' + id + '">');
      else attach(i);
    });

    // Where to start: #n shows slide n fully built (reload); otherwise the first slide at step 0.
    var fromHash = presenterMode ? null : parseHash();
    cur = fromHash === null ? 0 : fromHash;
    curStep = fromHash === null ? 0 : stepsOf(cur);
    slides.forEach(function (s, i) {
      setInactive(s.el, i !== cur);
      if (i === cur) seekStep(i, curStep); else seekFinal(i);
    });

    applyReducedClass();
    onMedia(mqReduced, applyReducedClass);
    buildChrome();
    announce();
    if (presenterMode) buildPresenter();
    fitStage();
    window.addEventListener('resize', fitStage);
    if (typeof ResizeObserver === 'function') new ResizeObserver(fitStage).observe(viewport);
    document.addEventListener('keydown', onKey);
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('beforeprint', preparePrint);
    window.addEventListener('afterprint', restorePrint);
    onMedia(window.matchMedia ? window.matchMedia('print') : null, function (e) {
      if (e.matches) preparePrint(); else restorePrint();
    });
    stage.addEventListener('animationend', function (e) {
      if (e.target.classList && e.target.classList.contains('waterline')) e.target.classList.remove('is-rising');
    });
    if (slides.length) updateHash();
    setupSync();
    if (slides.length) {
      if (presenterMode) {
        awaitingSync = true;
        send({ action: 'hello' });
      } else {
        sendState({ fresh: true }); // lets a presenter left open across a reload resync
      }
    }
    startLoop(cur);
    if (fromHash === null) startAuto(cur);
    // Enable the crossfade only after the first paint, so load and reload never fade in.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        animateSlideChanges = true;
        root.classList.add('deck-ready');
      });
    });
    resolveReady(window.Deck);
  }

  // Load every declared web font before building timelines and measuring, so text sizes are final.
  function loadFonts() {
    if (!document.fonts || typeof document.fonts.forEach !== 'function') return Promise.resolve();
    var loads = [];
    document.fonts.forEach(function (face) {
      loads.push(face.load().catch(function () { /* a missing face falls back; do not block */ }));
    });
    var timeout = new Promise(function (resolve) { setTimeout(resolve, FONT_TIMEOUT_MS); });
    return Promise.race([Promise.all(loads), timeout]);
  }

  function start() {
    loadFonts().then(init, init);
  }

  window.Deck = {
    ready: function () { return readyPromise; },
    register: register,
    count: function () { return slides.length; },
    index: function () { return cur; },
    step: function () { return curStep; },
    stepsOf: stepsOf,
    go: go,
    next: next,
    prev: prev,
    advance: advance,
    retreat: retreat,
    replay: replay,
    notes: notes,
    title: title,
    audit: audit,
    on: on,
    _forceReducedMotion: function (value) {
      forcedReduced = value === null || value === undefined ? null : !!value;
      applyReducedClass();
    }
  };

  // Slide modules load after this file: wait for the whole document, then for the fonts.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else setTimeout(start, 0);
})();
