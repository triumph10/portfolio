/* The opening is one camera move along a drawn F1 car (car.js).
   The car drives in and the camera glides to the driver by itself. After that,
   scroll takes the camera to the rear wing, opens the DRS and flies through it. */
(() => {
  const root = document.documentElement;
  const still = !root.classList.contains('drive');     // reduced motion
  const { draw, GAP, clamp } = window.RaceCar;
  const $ = s => document.querySelector(s);
  const cssVar = n => getComputedStyle(root).getPropertyValue(n).trim();
  const span = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
  const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + (b - a) * t;

  const hero = $('.hero'), stage = $('.stage'), front = $('.front'), card = $('.card'), about = $('#about');
  const canvas = $('#car'), ctx = canvas.getContext('2d');
  const foot = $('#carFoot'), fctx = foot.getContext('2d');
  let dirty = true, footDirty = true;

  // ── THEME ────────────────────────────────────────────────────
  const toggle = $('#themeToggle');
  let C = {};
  function paintTheme() {
    const dark = root.dataset.theme === 'dark';
    toggle.textContent = dark ? 'Day' : 'Night';
    toggle.setAttribute('aria-label', dark ? 'Switch to day theme' : 'Switch to night theme');
    $('meta[name="theme-color"]').content = cssVar('--sheet');
    $('#ghchart').src = `https://ghchart.rshah.org/${dark ? 'ff7a5c' : '1b22b8'}/triumph10`;
    C = {
      ink: cssVar('--text'), paper: cssVar('--sheet'), rule: cssVar('--rule'), grid: cssVar('--grid'),
      blue: cssVar('--car'), red: cssVar('--warm'), tyre: cssVar('--tyre'), suit: cssVar('--suit'),
      white: '#ffffff', glint: '#dfe6ff',
    };
    dirty = footDirty = true;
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
  const INTRO = 3.2;                     // seconds until the camera reaches the driver
  let W, H, CH, travel = 1, dpr = 1, views;
  let time = still || scrollY > 40 || location.hash.length > 1 ? INTRO : 0, rate = 1, started = false;
  let p = 0;                             // smoothed scroll progress through the opening

  // A view puts world point (fx, fy) at (ax, ay) of the stage, at S px per cm.
  function setViews() {
    views = W < H * .9 ? {
      wing: { fx: 46, fy: -34, ax: .5, ay: .5, S: W / 122 },
      driver: { fx: 262, fy: -66, ax: .5, ay: .3, S: Math.min(W / 122, H / 205) },
      rear: { fx: 519, fy: -92, ax: .5, ay: .5, S: Math.min(W / 108, H / 180) },
    } : {
      wing: { fx: 58, fy: -34, ax: .5, ay: .52, S: Math.min(W / 200, H / 100) },
      driver: { fx: 262, fy: -66, ax: .66, ay: .4, S: Math.min(W / 235, H / 135) },
      rear: { fx: 516, fy: -100, ax: .5, ay: .52, S: Math.min(W / 200, H / 158) },
    };
  }
  function between(a, b, t) {
    const o = { S: a.S * (b.S / a.S) ** t };
    for (const k of ['fx', 'fy', 'ax', 'ay']) o[k] = lerp(a[k], b[k], t);
    return o;
  }
  function shoot() {
    const o = { dpr, w: W, h: CH, floor: H };
    let v, k = 0;
    if (time < INTRO) {
      const d = span(time, 0, 1.5);
      o.shift = 430 * (1 - d) ** 3;
      o.speed = (1 - d) ** 2;
      o.roll = -o.shift / 36;
      o.pitch = .012 * Math.sin(span(time, .35, 2.2) * Math.PI) ** 2;   // nose dips under braking
      v = between(views.wing, views.driver, smooth(span(time, 1.5, INTRO)));
    } else {
      v = between(views.driver, views.rear, smooth(span(p, .05, .42)));
      o.plate = 1 - span(p, .6, .72);
      o.flow = span(p, .3, .42) * (1 - span(p, .62, .74));
      o.open = smooth(span(p, .43, .58));
      o.wind = p * 900;
      const z = smooth(span(p, .6, 1));
      if (z > 0) {
        // Fly into the open slot until it is larger than the screen. About is
        // sized to sit inside the slot, so it grows with it.
        const a = views.rear, full = H / 5;
        const S = a.S * (full / a.S) ** z;
        const gx = lerp(a.ax * W + (GAP.x - a.fx) * a.S, W / 2, z);
        const gy = lerp(a.ay * H + (GAP.y - a.fy) * a.S, H / 2, z);
        k = S / full;
        about.style.transform = z < 1 ? `translate(${(gx - W / 2).toFixed(2)}px,${(gy - H / 2).toFixed(2)}px) scale(${k.toFixed(4)})` : '';
        o.fade = span(z, .84, 1);
        v = { fx: GAP.x, fy: GAP.y, ax: gx / W, ay: gy / H, S };
      }
    }
    if (!still) {
      about.style.opacity = span(k, .05, .16);
      about.style.visibility = k > .05 ? 'visible' : 'hidden';
      if (k > .9) report('about');
      const out = smooth(span(p, .02, .14)), gone = out > .98;
      card.style.transform = out ? `translateX(${(-out * 70).toFixed(1)}px)` : '';
      card.style.opacity = 1 - out;
      card.style.visibility = gone ? 'hidden' : '';
      card.inert = gone || time < INTRO - .5;
    }
    o.S = v.S; o.x = v.ax * W - v.fx * v.S; o.y = v.ay * H - v.fy * v.S;
    draw(ctx, C, o);
  }

  // Any scroll, tap or key fast-forwards the opening.
  const skip = () => { if (time < INTRO) { rate = 5; wake(); } };
  for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(e, skip, { passive: true });
  addEventListener('scroll', () => { if (scrollY > 8) skip(); wake(); }, { passive: true });

  // ── THE CAR IN THE FOOTER ────────────────────────────────────
  let footSeen = false, footAt = still ? 1 : 0;
  function drawFoot() {
    const w = foot.clientWidth, h = foot.clientHeight, S = w * .94 / 560, left = 640 * (1 - footAt);
    draw(fctx, C, { dpr: foot.width / w, w, h, S, x: w * .03 + 5 * S, y: h - 4, bare: true, shift: left, roll: -left / 36 });
  }
  new IntersectionObserver(es => { footSeen = es[0].isIntersecting; wake(); }, { rootMargin: '0px 0px -10% 0px' }).observe(foot);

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

  // ── MAIN LOOP: runs only while something is moving ───────────
  let raf = 0, last = 0;
  function frame(now) {
    raf = 0;
    const dt = last ? Math.min(.05, (now - last) / 1000) : .016;
    last = now;
    let busy = false;
    if (started && time < INTRO) {
      time = Math.min(INTRO, time + dt * rate);
      dirty = busy = true;
    }
    if (time > INTRO - .5) root.classList.add('titled');
    if (!still && time >= INTRO) {
      const to = clamp(scrollY / travel, 0, 1), d = to - p;
      if (d) {
        p = Math.abs(d) < .0004 ? to : p + d * (1 - Math.exp(-dt * 11));
        dirty = busy = true;
      }
    }
    if (dirty) { shoot(); dirty = false; }
    if (footSeen) {
      if (footAt < 1) { footAt = Math.min(1, footAt + (1.004 - footAt) * (1 - Math.exp(-dt * 2.6))); footDirty = busy = true; }
      if (footDirty) { drawFoot(); footDirty = false; }
    }
    if (stepTracks(dt)) busy = true;
    if (busy) wake(); else last = 0;
  }
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }

  // ── LAYOUT ───────────────────────────────────────────────────
  function layout() {
    W = stage.clientWidth; H = front.offsetHeight; CH = canvas.clientHeight;
    travel = Math.max(1, hero.offsetHeight - H);
    dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(8.3e6 / (W * CH)));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(CH * dpr);
    const fd = Math.min(devicePixelRatio || 1, 2);
    foot.width = Math.round(foot.clientWidth * fd); foot.height = Math.round(foot.clientHeight * fd);
    setViews();
    tracks.forEach(buildTrack);
    dirty = footDirty = true;
    wake();
  }
  let resizeTimer, lastW = innerWidth, lastH = innerHeight;
  addEventListener('resize', () => {
    // Phones fire resize when the address bar slides; ignore those.
    if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 130) return;
    lastW = innerWidth; lastH = innerHeight;
    clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 80);
  });

  paintTheme();
  layout();
  // Start once the lettering is ready, but never wait long for it.
  const go = () => { started = true; layout(); };
  Promise.all([document.fonts.load('italic 900 100px Anybody'), document.fonts.load('600 16px Familjen')]).then(go, go);
  setTimeout(() => { if (!started) go(); }, 1500);
})();
