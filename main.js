/* The opening is one camera move around a 3D F1 car (car.js). The car starts as a
   blueprint; nano cells then build its body from the nose back while the camera
   sweeps past the front wing up to the driver. After that, scroll carries the camera on
   at the same height, alongside the engine, to the front of the rear wing, where the DRS opens and lets it through into the page. */
(() => {
  const root = document.documentElement;
  const { load, create, SLOT, spline, hex, clamp, lerp, rad } = window.RaceCar;
  const $ = s => document.querySelector(s);
  const cssVar = n => getComputedStyle(root).getPropertyValue(n).trim();
  const span = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
  const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);

  const hero = $('.hero'), stage = $('.stage'), front = $('.front'), card = $('.card'), about = $('#about');
  const canvas = $('#car'), foot = $('#carFoot'), footer = $('footer');
  const drs = $('.drs'), specs = [...document.querySelectorAll('.spec')];
  let draw = null;                                     // ready once the car has been built
  let still = !root.classList.contains('drive');       // reduced motion, or no WebGL2
  let dirty = true, footDirty = true;
  // Larger, fewer cells on phones, and fewer again on modest devices
  const phone = Math.min(innerWidth, innerHeight) < 600, modest = (navigator.deviceMemory || 8) <= 4 || (!phone && (navigator.hardwareConcurrency || 8) <= 4);
  const ready = load(phone ? (modest ? 3.3 : 2.7) : modest ? 2.2 : 1.75);

  // ── THEME ────────────────────────────────────────────────────
  const toggle = $('#themeToggle');
  // The opening keeps its own colours in both themes. red is the accent.
  const C = { back: hex('#02050c'), body: hex('#050506'), lit: hex('#3b3c40'), ink: hex('#f4f2ee'), red: hex('#e2b558') };
  let paper = [1, 1, 1];
  function paintTheme() {
    const dark = root.dataset.theme === 'dark';
    toggle.textContent = dark ? 'Day' : 'Night';
    toggle.setAttribute('aria-label', dark ? 'Switch to day theme' : 'Switch to night theme');
    $('#ghchart').src = `https://ghchart.rshah.org/${dark ? 'e2b558' : '96650f'}/triumph10`;
    paper = hex(cssVar('--sheet'));
    paintBar();
    dirty = footDirty = true;
  }
  // The top bar is black while the opening is on screen
  let onPrint = !still;
  function paintBar() {
    root.classList.toggle('print', onPrint);
    $('meta[name="theme-color"]').content = onPrint ? '#02050c' : cssVar('--sheet');
  }
  toggle.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('chart-theme', root.dataset.theme); } catch (e) {}
    paintTheme();
    wake();
  });

  // ── GA4 SECTION VIEWS ────────────────────────────────────────
  const reported = new Set();
  const report = id => {
    if (reported.has(id)) return;
    reported.add(id);
    if (typeof gtag === 'function') gtag('event', 'section_view', { section_id: id });
  };
  const sectionWatch = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && report(e.target.id)), { rootMargin: '-40% 0px -40% 0px' });
  // While animated, About lives inside the opening, so the camera reports it instead.
  document.querySelectorAll('section[id]').forEach(el => { if (still || el !== about) sectionWatch.observe(el); });

  // ── CAMERA ───────────────────────────────────────────────────
  const INTRO = 4.8;                     // seconds until the camera settles on the driver
  const BUILD = 3.7;                     // seconds for the car to draw and build itself
  const HERO = .7;                       // how finished it is while the title card shows
  const TITLE = 4;                       // seconds until the title card appears, as the camera reaches the driver
  const SPEED = 8300, SPIN = 47;         // road, cm per second (300 km/h); wheels, radians per second
  let W, H, CH, travel = 1, dpr = 1, tall = false;
  let heroW = 1, heroH = 1, effort = 0;  // effort: 0 everything, 1 no extra effects, 2 finished car only
  let time = still || scrollY > 40 || location.hash.length > 1 ? INTRO : 0, rate = 1, started = false;
  let went = 0, clock = 0;               // distance driven; seconds of animation
  // One number drives the whole build: 0 blank paper, 1 finished car. Scrolling on completes it, just ahead of the camera.
  const built = () => still || effort > 1 ? 1 : time < BUILD ? HERO * (1 - (1 - time / BUILD) ** 1.25) : HERO + .17 * span(p, .03, .42) + .13 * span(p, .42, .5);
  // The road comes up to speed as the car becomes able to drive
  const rush = () => still ? 1 : smooth(span(time, 1.2, BUILD));
  let p = 0;                             // smoothed scroll progress through the opening

  // Each row: when, camera position, what it looks at, field of view, where that lands on screen.
  // Wide screens put the driver on the right, clear of the title card; phones put them above it.
  const PATH = {
    wide: {
      intro: [[0, -1500, 36, 24, 60, 42, 0, 30, .5, .5], [.3, -430, 44, 66, 44, 36, 3, 32, .5, .5], [.52, -160, 57, 98, 66, 36, 7, 34, .5, .52],
        [.72, -34, 78, 116, 142, 54, 4, 33, .55, .51], [.88, 62, 91, 110, 215, 70, 1, 30.5, .63, .48], [1, 118, 98, 100, 268, 80, 0, 29, .69, .46]],
      scroll: [[.05, 118, 98, 100, 268, 80, 0, 29, .69, .46], [.17, 195, 96, 82, 352, 81, 8, 33, .62, .47], [.28, 270, 94, 64, 430, 83, 15, 36, .56, .48],
        [.4, 345, 92, 47, 497, 86, 21, 38, .52, .49], [.51, 402, 90.5, 33, 526, 88.5, 24, 38, .5, .5], [.62, 442, 89.6, 24, 528, 89.6, 24, 36, .5, .5]],
    },
    tall: {
      intro: [[0, -1700, 44, 24, 60, 44, 0, 34, .5, .5], [.3, -560, 54, 78, 44, 36, 2, 38, .5, .5], [.52, -230, 70, 118, 62, 36, 4, 42, .5, .5],
        [.72, -80, 90, 134, 136, 54, 3, 41, .5, .45], [.88, 32, 99, 122, 214, 70, 1, 39, .53, .38], [1, 98, 102, 108, 269, 80, 0, 38, .55, .33]],
      scroll: [[.05, 98, 102, 108, 269, 80, 0, 38, .55, .33], [.17, 176, 99, 88, 350, 81, 8, 43, .53, .38], [.28, 252, 96.5, 68, 430, 83, 14, 47, .52, .43],
        [.4, 328, 94, 48, 497, 86, 19, 50, .5, .47], [.51, 384, 91.5, 32, 526, 88.5, 22, 50, .5, .5], [.62, 424, 89.6, 22, 528, 89.6, 22, 48, .5, .5]],
    },
  };
  // Labels passed on the way: when each one shows, a point on the car, and leader length
  const SPECS = [
    { from: .16, to: .29, at: [385, 88, 2], wide: 270, tall: 210 },
    { from: .31, to: .42, at: [470, 66, 3], wide: 430, tall: 300 },
    { from: .42, to: .51, at: [540, 100, 40], wide: 130, tall: 90, end: true },
  ];
  const view = r => ({ eye: r.slice(1, 4), at: r.slice(4, 7), fov: r[7], ax: r[8], ay: r[9] });

  function shoot() {
    const path = PATH[tall ? 'tall' : 'wide'];
    fit(canvas, heroW, heroH);
    const o = { C, dpr, light: effort > 0, open: 0, fog: 6000, slot: null, went, blur: still ? 0 : SPEED / 60 * rush(), roll: went / SPEED * SPIN, spin: still ? 0 : SPIN / 60 * rush(), rush: rush(), build: built(), live: still || effort ? 0 : span(time, BUILD - .5, BUILD + .8) * (1 - span(p, .02, .1)), time: clock, weight: (tall ? .9 : 1) * (dpr < 1.5 ? 1.2 : 1) };
    let cam, k = 0, z = 0;
    if (time < INTRO) {
      // Fast at first, easing off only at the very end, so nothing pauses on the way
      const t = time / INTRO, u = 1 - (1 - t) ** 2.1;
      cam = view(spline(path.intro, u));
      o.fog = 1750 + 4250 * span(u, .04, .4);
    } else {
      cam = view(spline(path.scroll, clamp(p, .05, .62)));
      o.open = smooth(span(p, .54, .66));
      z = smooth(span(p, .66, 1));
      if (o.open > 0) o.slot = [0, 1, 2].map(i => lerp(1, paper[i], span(z, .2, .6)));
      if (z > 0) {
        // Fly into the open slot. About is sized to sit inside it, so it grows with it.
        const near = 4 / Math.tan(rad(cam.fov) / 2), far = SLOT.x - cam.eye[0], d = far * (near / far) ** z;
        cam.eye[0] = SLOT.x - d;
        k = near / d;
      }
    }
    if (!still) {
      // A little life in the camera, as if mounted on a chase car
      const s = went / SPEED, calm = (1 - span(z, 0, .3)) * rush();
      cam.eye[1] += (Math.sin(s * 6.3) * .22 + Math.sin(s * 17.9) * .13 + Math.sin(s * 41) * .06) * calm;
      cam.eye[2] += Math.sin(s * 3.3) * .35 * calm;
    }
    if (draw) {
      // The canvas is a little taller than the stage, to cover a phone's hiding address bar
      cam.fov = 2 * Math.atan(Math.tan(rad(cam.fov) / 2) * CH / H) * 180 / Math.PI;
      cam.ay *= H / CH;
      o.cam = cam;
      const shows = SPECS.map(s => span(p, s.from, s.from + .03) * (1 - span(p, s.to - .03, s.to)));
      o.lights = 1 - Math.max(...shows);   // keep streaks from crossing the labels
      const spot = draw(o);
      specs.forEach((el, i) => {
        const show = shows[i];
        el.style.opacity = show;
        el.style.visibility = show ? 'visible' : 'hidden';
        if (!show) return;
        const s = SPECS[i], [x, y] = spot(s.at), up = s[tall ? 'tall' : 'wide'] * Math.max(Math.min(1, H / 640), Math.min(1.7, H / 846));
        el.style.transform = `translate(${(x * W).toFixed(1)}px,${(y * CH).toFixed(1)}px)`;
        el.style.setProperty('--len', Math.abs(up) + 'px');
      });
    }
    if (still) return;
    const label = span(p, .47, .52) * (1 - span(p, .66, .7)), word = o.open > .03 ? 'DRS open' : 'DRS closed';
    drs.style.opacity = label;
    if (drs.textContent !== word) drs.textContent = word;
    canvas.style.opacity = z > .94 ? 1 - span(z, .94, 1) : '';
    stage.style.background = z > .5 ? 'var(--sheet)' : '';
    if (onPrint !== z < .95) { onPrint = z < .95; paintBar(); }
    about.style.transform = z < 1 ? `scale(${k.toFixed(4)})` : '';
    about.style.opacity = span(k, .06, .2);
    about.style.visibility = k > .06 ? 'visible' : 'hidden';
    if (k > .9) report('about');
    const out = smooth(span(p, .02, .12)), gone = out > .98;
    card.style.transform = out ? `translateX(${(-out * 70).toFixed(1)}px)` : '';
    card.style.opacity = 1 - out;
    card.style.visibility = gone ? 'hidden' : '';
    card.inert = gone;
  }

  // Any scroll, tap or key fast-forwards the opening.
  const skip = () => { if (time < INTRO) { rate = 8; wake(); } };
  for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(e, skip, { passive: true });
  addEventListener('scroll', () => { if (scrollY > 8) skip(); wake(); }, { passive: true });

  // ── THE CAR IN THE FOOTER ────────────────────────────────────
  // Drawn with the opening's canvas and copied across, so the car is only ever in memory once
  const pen = foot.getContext('2d', { alpha: false });
  let footSeen = false, footAt = still ? 1 : 0;
  function drawFoot() {
    if (!draw || !foot.width) return;
    fit(canvas, foot.width, foot.height);
    const narrow = foot.clientWidth < 760, left = 1500 * (1 - footAt) ** 1.5;
    const cam = narrow ? { eye: [-330, 230, 620], at: [270, 40, 0], fov: 44, ax: .5, ay: .36 } : { eye: [-330, 170, 560], at: [270, 45, 0], fov: 34, ax: .6, ay: .42 };
    if (narrow) cam.fov = 2 * Math.atan(Math.tan(rad(26)) * .5 * foot.clientHeight / foot.clientWidth * 1.14) * 180 / Math.PI;
    draw({ C, light: effort > 0, dpr: foot.width / foot.clientWidth, cam, open: 0, fog: 6000, shift: left, went, blur: still ? 0 : SPEED / 60, roll: went / SPEED * SPIN, spin: still ? 0 : SPIN / 60, weight: .85 });
    pen.drawImage(canvas, 0, 0);
  }
  new IntersectionObserver(es => { footSeen = es[0].isIntersecting; dirty = footDirty = true; wake(); }, { rootMargin: '0px 0px -30% 0px' }).observe(footer);
  function sizeFoot() {
    const d = sharpness(foot.clientWidth, foot.clientHeight);
    foot.width = Math.round(foot.clientWidth * d); foot.height = Math.round(foot.clientHeight * d);
  }

  // ── TRACK UNDER EACH PROJECT ─────────────────────────────────
  // A strip of circuit with kerbs on the bends. A small car drives along it
  // when it scrolls into view, then follows the mouse.
  const NS = 'http://www.w3.org/2000/svg', TH = 72, STEP = 6;
  const make = (parent, tag, cls) => {
    const e = document.createElementNS(NS, tag);
    if (cls) e.setAttribute('class', cls);
    return parent.appendChild(e);
  };
  const tracks = [...document.querySelectorAll('.track')].map((el, i) => {
    const svg = make(el, 'svg');
    const t = { el, svg, seed: i * 2.3, seen: false, at: 0, to: 0, w: 0, back: false };
    for (const k of ['kerbBase', 'kerb', 'road', 'mid']) t[k] = make(svg, 'path', k.toLowerCase());
    t.car = make(svg, 'g');
    t.car.innerHTML = '<path class="mini-white" d="M-11 -7.5h7v3h-7zM-11 4.5h7v3h-7zM5 -7h6v3h-6zM5 4h6v3h-6zM14 -6.5h3v13h-3zM-16 -5.5h4v11h-4z"/><path class="mini-body" d="M17 -1.2L6 -2.4L1 -4L-9 -3L-12 -2V2L-9 3L1 4L6 2.4L17 1.2Z"/>';
    return t;
  });
  const trackY = (t, x) => TH / 2 + (Math.sin(x / 74 + t.seed) * 11 + Math.sin(x / 151 + t.seed * 2) * 9) * Math.min(1, x / 60, (t.w - x) / 60);
  function placeCar(t) {
    const x = clamp(t.at, 20, t.w - 20), a = Math.atan2(trackY(t, x + 5) - trackY(t, x - 5), 10) * 57.3;
    t.car.setAttribute('transform', `translate(${x.toFixed(1)} ${trackY(t, x).toFixed(1)}) rotate(${(a + (t.back ? 180 : 0)).toFixed(1)})`);
  }
  function buildTrack(t) {
    t.w = t.el.clientWidth;
    t.svg.setAttribute('viewBox', `0 0 ${t.w} ${TH}`);
    let d = '', k = '', on = false;
    for (let x = 0; x <= t.w; x += STEP) {
      const y = trackY(t, x), pt = `${x} ${y.toFixed(1)}`;
      const bend = Math.abs(trackY(t, x - 12) - 2 * y + trackY(t, x + 12));
      const kerb = bend > .2 && x > 40 && x < t.w - 40;
      d += (x ? 'L' : 'M') + pt;
      if (kerb) k += (on ? 'L' : 'M') + pt;
      on = kerb;
    }
    d += `L${t.w} ${TH / 2}`;
    t.road.setAttribute('d', d); t.mid.setAttribute('d', d);
    t.kerb.setAttribute('d', k); t.kerbBase.setAttribute('d', k);
    if (still || t.seen) t.to = t.w - 26;
    if (still) t.at = t.to;
    placeCar(t);
  }
  function stepTracks(dt) {
    let busy = false;
    for (const t of tracks) {
      const d = t.to - t.at;
      if (!t.seen || Math.abs(d) < .5) continue;
      if (Math.abs(d) > 3) t.back = d < 0;
      t.at += d * (1 - Math.exp(-dt * 3.2));
      placeCar(t); busy = true;
    }
    return busy;
  }
  const trackWatch = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const t = tracks.find(t => t.el === e.target);
    t.seen = true; t.to = t.w - 26;
    trackWatch.unobserve(t.el); wake();
  }), { rootMargin: '0px 0px -8% 0px' });
  tracks.forEach(t => trackWatch.observe(t.el));

  // ── PROJECT PANELS ───────────────────────────────────────────
  document.querySelectorAll('.proj').forEach((proj, i) => {
    const btn = proj.querySelector('.proj-head'), body = proj.querySelector('.proj-body'), t = tracks[i];
    const set = open => {
      proj.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open);
      body.inert = !open;
    };
    set(i === 0);           // the strongest project starts open
    btn.addEventListener('click', () => set(!proj.classList.contains('open')));
    proj.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || still) return;
      t.to = clamp(e.clientX - t.el.getBoundingClientRect().left, 20, t.w - 20);
      wake();
    });
  });

  const showTitle = () => root.classList.add('titled');
  setTimeout(() => { if (!started) showTitle(); }, 5000);   // a slow computer still gets the name while it loads

  // ── KEEPING IT SMOOTH ────────────────────────────────────────
  // Watches how long frames really take. When a device can't keep up it gives away sharpness first,
  // then effects, then the build itself; when there is room to spare it takes sharpness back.
  const SHARP = [1, .82, .67, .55];
  let level = modest ? 1 : 0, calm = 0, best = 0, limit = 21, trail = [], times = [], stuck = 0;
  const failed = [0, 0, 0, 0];
  function pace(gap) {
    if (gap > 400) {                                    // once: the page was paused. Again and again: far too slow
      times = [];
      if (++stuck < 3) return;
      stuck = 0;
      if (effort > 1) rest();
      else { effort = 2; level = best = SHARP.length - 1; resize(); }
      return;
    }
    times.push(gap);
    if (times.length < 20) return;
    stuck = 0;
    const sorted = times.sort((a, b) => a - b), mid = sorted[10], steady = sorted[16] - sorted[3] < 5;
    times = [];
    if (mid > limit) {
      calm = 0; trail.push(mid);
      // Battery saver holds some phones at exactly 30 frames a second. Less work won't help there, so stop trying.
      if (steady && trail.length > 2 && trail.slice(-3).every(t => Math.abs(t - 33.3) < 1.5)) { limit = 38; level = best = modest ? 1 : 0; effort = 0; resize(); return; }
      if (level < SHARP.length - 1) {
        if (++failed[level] > 1) best = Math.max(best, level + 1);      // tried twice: don't go back there
        level += mid > 40 && level < SHARP.length - 2 ? 2 : 1; resize();
      }
      else if (effort < 2 && mid > (effort ? 40 : 26)) effort++;
      else if (effort > 1 && mid > 90) rest();
    } else {
      trail = [];
      if (mid < 18.5 && level > best && !effort && ++calm > 12) { calm = 0; level--; resize(); }
    }
  }
  // Last resort: a still picture of the finished car on a plain page, as for reduced motion
  function rest() {
    if (still) return;
    const mark = $('#projects'), y = mark.getBoundingClientRect().top, past = scrollY > travel;
    still = true; onPrint = false; time = INTRO; effort = 2; footAt = 1; p = 0;
    root.classList.remove('drive');
    for (const el of [card, about, stage, canvas]) el.removeAttribute('style');
    card.inert = false;
    paintBar(); showTitle(); sectionWatch.observe(about); layout();
    if (scrollY) scrollTo({ top: past ? scrollY + mark.getBoundingClientRect().top - y : 0, behavior: 'instant' });
  }
  function resize() { sizeCanvas(); sizeFoot(); footDirty = true; }

  // ── MAIN LOOP: runs only while something is moving ───────────
  let raf = 0, last = 0;
  function frame(now) {
    raf = 0;
    if (document.hidden) { last = 0; return; }
    const gap = last ? now - last : 16, dt = Math.min(.05, gap / 1000);
    if (last && draw) pace(gap);
    last = now;
    let busy = false;
    if (started && time < INTRO) {
      time = Math.min(INTRO, time + dt * rate);
      dirty = busy = true;
    }
    if (time >= TITLE) showTitle();
    if (!still && time >= INTRO) {
      const to = clamp(scrollY / travel, 0, 1), d = to - p;
      if (d) {
        p = Math.abs(d) < .0004 ? to : p + d * (1 - Math.exp(-dt * 11));
        dirty = busy = true;
      }
    }
    // Keep driving for as long as the car is in view
    const driving = !still && draw && (footSeen || (onPrint && scrollY < travel + H));
    if (driving) {
      went += SPEED * dt * (footSeen ? 1 : rush()); clock += dt; busy = true;
      if (onPrint && scrollY < travel + H) dirty = true;
      if (footSeen) footDirty = true;
    }
    if (dirty && !footSeen) { shoot(); dirty = false; }
    if (footSeen && draw) {
      if (footAt < 1) { footAt = Math.min(1, footAt + (1.004 - footAt) * (1 - Math.exp(-dt * 2.2))); footDirty = busy = true; }
      if (footDirty) { drawFoot(); footDirty = false; }
    }
    if (stepTracks(dt)) busy = true;
    if (busy) wake(); else last = 0;
  }
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }

  document.addEventListener('visibilitychange', wake);

  // ── LAYOUT ───────────────────────────────────────────────────
  // Pixels drawn per CSS pixel: capped on huge screens, and never so low that the lines turn to mush
  const sharpness = (w, h) => { const full = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / Math.max(1, w * h))); return Math.max(Math.min(full, .75), full * SHARP[level]); };
  function fit(c, w, h) { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
  function sizeCanvas() {
    dpr = sharpness(W, CH); heroW = Math.round(W * dpr); heroH = Math.round(CH * dpr);
    dirty = true;
  }
  function layout() {
    W = stage.clientWidth; H = front.offsetHeight; CH = canvas.clientHeight;
    travel = Math.max(1, hero.offsetHeight - H);
    sizeCanvas();
    tall = W < H * .9;
    specs.forEach((el, i) => el.classList.toggle('spec-end', !!(tall && SPECS[i].end)));
    sizeFoot();
    tracks.forEach(buildTrack);
    dirty = footDirty = true;
    wake();
  }
  // Phones short of memory may take the graphics away; put the car back when they return
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); draw = null; canvas.classList.remove('on'); });
  canvas.addEventListener('webglcontextrestored', () => create(canvas, true, ready).then(d => { if (!d) return; draw = d; canvas.classList.add('on'); layout(); }).catch(() => {}));

  let resizeTimer, lastW = innerWidth, lastH = innerHeight;
  addEventListener('resize', () => {
    // Phones fire resize when the address bar slides; ignore those.
    if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 130) return;
    lastW = innerWidth; lastH = innerHeight;
    clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 80);
  });

  paintTheme();
  layout();
  // Let the title card appear first; starting the graphics can hold the page up for a moment
  new Promise(ok => requestAnimationFrame(() => setTimeout(ok, 30))).then(() => create(canvas, still || time >= INTRO, ready)).catch(() => null).then(d => {
    draw = d;
    if (!draw && !still && !(canvas.getContext('webgl2') || { isContextLost() {} }).isContextLost()) {
      rest();                              // no WebGL2: a plain, unanimated page
    } else if (draw && draw.slow) rest();
    started = true; layout();
    canvas.classList.add('on');
  });
})();
