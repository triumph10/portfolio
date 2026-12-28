/* The site is drawn as a live weather chart.
   One pressure field drives everything: the isobars behind the hero and footer
   (WebGL2) and the H/L marks. */
(() => {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const cssVar = n => getComputedStyle(root).getPropertyValue(n).trim();

  // ── THEME ────────────────────────────────────────────────────
  const toggle = document.getElementById('themeToggle');
  function paintTheme() {
    const dark = root.dataset.theme === 'dark';
    toggle.textContent = dark ? 'Day' : 'Night';
    toggle.setAttribute('aria-label', dark ? 'Switch to day theme' : 'Switch to night theme');
    document.querySelector('meta[name="theme-color"]').content = cssVar('--ground');
    document.getElementById('ghchart').src =
      `https://ghchart.rshah.org/${dark ? 'ff7a5c' : '1b22b8'}/triumph10`;
    readColors();
  }
  toggle.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('chart-theme', root.dataset.theme); } catch (e) {}
    paintTheme();
    wake();
  });

  // ── PRESSURE FIELD ───────────────────────────────────────────
  // Positions are fractions of the viewport. s = strength in hPa, r = radius.
  const BASE = 1008;
  const wide = [
    { x: .74, y: .24, s: -27, r: .27 },
    { x: .20, y: .20, s: 17, r: .25 },
    { x: .47, y: .66, s: 13, r: .22 },
    { x: .97, y: .86, s: -19, r: .27 },
  ];
  const tall = [
    { x: .70, y: .21, s: -27, r: .24 },
    { x: .12, y: .34, s: 16, r: .22 },
    { x: .60, y: .56, s: 13, r: .19 },
    { x: .02, y: .92, s: -19, r: .26 },
  ];
  let W = innerWidth, H = innerHeight, unit = Math.sqrt(W * H);
  let anchors = W > H ? wide : tall;
  const pointer = { x: W * .5, y: H * .5, tx: W * .5, ty: H * .5, s: 0, ts: 0 };
  const storms = [];               // dropped by click or tap, fade out over 9 s
  const cells = new Float32Array(8 * 4);   // x, y, strength, radius (px)

  function updateCells(t) {
    cells.fill(0);
    anchors.forEach((a, i) => {
      const x = (a.x + Math.sin(t * .11 + i * 2.1) * .035) * W;
      const y = (a.y + Math.cos(t * .09 + i * 1.7) * .03) * H;
      cells.set([x, y, a.s + Math.sin(t * .2 + i) * 2.5, a.r * unit], i * 4);
    });
    pointer.x += (pointer.tx - pointer.x) * .09;
    pointer.y += (pointer.ty - pointer.y) * .09;
    pointer.s += (pointer.ts - pointer.s) * .05;
    cells.set([pointer.x, pointer.y, pointer.s, .13 * unit], 16);
    for (let i = storms.length - 1; i >= 0; i--) {
      const age = t - storms[i].t;
      if (age > 9) { storms.splice(i, 1); continue; }
      const k = Math.min(1, age / .7) * (1 - Math.max(0, (age - 2) / 7)) ** 2;
      cells.set([storms[i].x, storms[i].y, -30 * k, (.07 + age * .012) * unit], 20 + i * 4);
    }
  }
  function pressureAt(x, y) {
    let p = BASE;
    for (let i = 0; i < 32; i += 4) {
      const r = cells[i + 3];
      if (!r) continue;
      const dx = x - cells[i], dy = y - cells[i + 1];
      p += cells[i + 2] * Math.exp(-(dx * dx + dy * dy) / (2 * r * r));
    }
    return p;
  }

  // ── WEBGL ISOBARS ────────────────────────────────────────────
  const canvas = document.getElementById('chart');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
  const FRAG = `#version 300 es
  precision highp float;
  uniform vec2 size; uniform float dpr, time, unit;
  uniform vec4 cells[8];
  uniform vec3 ground, low, high, ink;
  out vec4 color;
  float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
  void main(){
    vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / dpr;
    vec2 q = p / unit;
    vec2 warp = vec2(noise(q*3.1 + time*.03), noise(q*3.1 + 9.7 - time*.025)) - .5;
    vec2 pw = p + warp * unit * .11;
    float P = ${BASE}.0 + (noise(q*2.3 + 3.0 + time*.02) - .5) * 7.0;
    for (int i = 0; i < 8; i++) {
      if (cells[i].w <= 0.) continue;
      vec2 d = pw - cells[i].xy;
      P += cells[i].z * exp(-dot(d,d) / (2.*cells[i].w*cells[i].w));
    }
    float f = P / 2.0;                       // one isobar every 2 hPa
    float g = max(length(vec2(dFdx(f), dFdy(f))), 1e-5);
    float dist = abs(fract(f - .5) - .5) / g; // device px to the nearest isobar
    float major = 1. - step(.5, mod(floor(f + .5), 5.));
    float w = mix(.55, 1.5, major) * dpr;
    float line = 1. - smoothstep(w - .6, w + .6, dist);
    float band = floor(f) * 2.0 + 1.0;        // flat tint between isobars
    vec3 c = mix(ground, low, smoothstep(${BASE}., ${BASE - 34}., band));
    c = mix(c, high, smoothstep(${BASE}., ${BASE + 18}., band));
    color = vec4(mix(c, ink, line * mix(.55, .95, major)), 1.);
  }`;
  let U = null, colors = null, quality = 1;
  function setupGL() {
    if (!gl) return;
    const prog = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}'],
      [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return; }
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindVertexArray(gl.createVertexArray());
    U = {};
    for (const n of ['size', 'dpr', 'time', 'unit', 'cells', 'ground', 'low', 'high', 'ink'])
      U[n] = gl.getUniformLocation(prog, n);
  }
  function readColors() {
    const rgb = n => {
      const v = parseInt(cssVar(n).slice(1), 16);
      return [(v >> 16) / 255, (v >> 8 & 255) / 255, (v & 255) / 255];
    };
    colors = { ground: rgb('--ground'), low: rgb('--low'), high: rgb('--high'), ink: rgb('--line') };
  }
  function drawChart(t) {
    if (!U) return;
    const dpr = canvas.width / canvas.clientWidth;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.size, canvas.width, canvas.height);
    gl.uniform1f(U.dpr, dpr);
    gl.uniform1f(U.time, t);
    gl.uniform1f(U.unit, unit);
    gl.uniform4fv(U.cells, cells);
    for (const k in colors) gl.uniform3fv(U[k], colors[k]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ── H / L MARKS ──────────────────────────────────────────────
  const marks = anchors.concat({ s: -1 }).map(a => {
    const el = document.createElement('div');
    el.className = 'mark ' + (a.s < 0 ? 'mark-l' : 'mark-h');
    el.innerHTML = `<b>${a.s < 0 ? 'L' : 'H'}</b><i></i>`;
    document.getElementById('marks').append(el);
    return el;
  });
  const hero = document.querySelector('.hero'), statement = document.querySelector('.statement');
  let words = { top: 0, bottom: 0, right: 0 };   // where the statement sits on the page
  function drawMarks() {
    const top = words.top - scrollY - 50, bottom = words.bottom - scrollY + 50;
    marks.forEach((el, i) => {
      const x = cells[i * 4], y = cells[i * 4 + 1];
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
      const v = String(Math.round(pressureAt(x, y)));
      if (el.lastChild.textContent !== v) el.lastChild.textContent = v;
      // Hide marks that would sit behind the statement or run off the edge.
      const hidden = (y > top && y < bottom && x < words.right + 40) || x < 24 || x > W - 24;
      el.style.opacity = hidden ? 0 : i === 4 ? clamp(-pointer.s / 14, 0, 1) : 1;
    });
  }

  // ── WEATHER FRONTS UNDER EACH PROJECT ────────────────────────
  // Triangles = cold front (cloud), half-circles = warm front (AI), both = both.
  // They draw in on scroll and sag away from the pointer.
  const NS = 'http://www.w3.org/2000/svg', FH = 72, STEP = 8;
  const fronts = [...document.querySelectorAll('.front')].map((el, i) => {
    const svg = document.createElementNS(NS, 'svg');
    const line = document.createElementNS(NS, 'path'), sym = document.createElementNS(NS, 'path');
    line.setAttribute('class', 'front-line'); sym.setAttribute('class', 'front-sym');
    svg.append(line, sym); el.append(svg);
    return { el, line, sym, kind: el.dataset.kind, seed: i * 1.9, w: 0, seen: false, reveal: 0, bend: 0, bendTo: 0, px: 0, dirty: true };
  });
  function drawFront(f) {
    const y = x => {
      const d = (x - f.px) / 110;
      return FH * .64 + Math.sin(x / 210 + f.seed) * 9 + Math.sin(x / 83 + f.seed * 2) * 3 + f.bend * Math.exp(-d * d);
    };
    const end = f.w * f.reveal;
    let d = `M0 ${y(0).toFixed(1)}`, s = '';
    for (let x = STEP; x <= end; x += STEP) d += `L${x} ${y(x).toFixed(1)}`;
    d += `L${end.toFixed(1)} ${y(end).toFixed(1)}`;
    const gap = f.w < 700 ? 46 : 68, r = f.w < 700 ? 8 : 11;
    for (let x = gap / 2, k = 0; x + r <= end; x += gap, k++) {
      const x1 = x - r, x2 = x + r, y1 = y(x1), y2 = y(x2);
      const tri = f.kind === 'cold' || (f.kind === 'mixed' && k % 2 === 0);
      if (tri) {
        const a = Math.atan2(y2 - y1, x2 - x1), h = r * 1.6;
        s += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${(x + Math.sin(a) * h).toFixed(1)} ${((y1 + y2) / 2 - Math.cos(a) * h).toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}Z`;
      } else {
        const rr = Math.hypot(x2 - x1, y2 - y1) / 2;
        s += `M${x1.toFixed(1)} ${y1.toFixed(1)}A${rr.toFixed(1)} ${rr.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}Z`;
      }
    }
    f.line.setAttribute('d', d); f.sym.setAttribute('d', s);
  }
  function stepFronts() {
    let busy = false;
    for (const f of fronts) {
      if (!f.seen) continue;
      if (f.reveal < 1) { f.reveal = reduced.matches ? 1 : Math.min(1, f.reveal + (1.012 - f.reveal) * .055); f.dirty = true; }
      const db = f.bendTo - f.bend;
      if (Math.abs(db) > .05) { f.bend += db * .16; f.dirty = true; }
      if (f.dirty) { drawFront(f); f.dirty = false; busy = true; }
    }
    return busy;
  }
  document.querySelectorAll('.proj').forEach((proj, i) => {
    const f = fronts[i];
    proj.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || reduced.matches) return;
      const b = f.el.getBoundingClientRect();
      const dy = b.top + FH * .64 - e.clientY;
      f.px = e.clientX - b.left; f.dirty = true;
      f.bendTo = Math.abs(dy) > 130 ? 0 : Math.sign(dy || 1) * 20 * (1 - Math.abs(dy) / 130);
      wake();
    });
    proj.addEventListener('pointerleave', () => { f.bendTo = 0; wake(); });
  });
  const frontWatch = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    fronts.find(f => f.el === e.target).seen = true;
    frontWatch.unobserve(e.target); wake();
  }), { rootMargin: '0px 0px -8% 0px' });
  fronts.forEach(f => frontWatch.observe(f.el));

  // ── PROJECT PANELS ───────────────────────────────────────────
  document.querySelectorAll('.proj').forEach((proj, i) => {
    const btn = proj.querySelector('.proj-head'), body = proj.querySelector('.proj-body');
    const set = open => {
      proj.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open);
      body.inert = !open;
    };
    set(i === 0);           // the strongest project starts open
    btn.addEventListener('click', () => set(!proj.classList.contains('open')));
  });

  // ── MAIN LOOP: runs only while something on screen is moving ──
  const footer = document.querySelector('footer');
  const visible = new Set();
  let raf = 0, last = 0, slow = 0, clock = 20;
  function frame(now) {
    raf = 0;
    const dt = Math.min(.05, (now - last) / 1000 || .016);
    const sky = visible.size > 0 && !document.hidden;
    // On a device that can't keep up, trade resolution for smoothness.
    if (sky && last && now - last < 200) {
      slow = now - last > 26 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 40 && quality > .5) { quality -= .25; slow = 0; sizeCanvas(); }
    }
    last = now;
    if (!reduced.matches) clock += dt;
    if (sky) {
      updateCells(clock);
      drawChart(clock);
      drawMarks();
    }
    const busy = stepFronts();
    if ((sky && !reduced.matches) || busy) wake();
    else last = 0;
  }
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }

  new IntersectionObserver(es => {
    es.forEach(e => e.isIntersecting ? visible.add(e.target) : visible.delete(e.target));
    wake();
  }).observe(hero);
  const footerWatch = new IntersectionObserver(es => {
    es.forEach(e => e.isIntersecting ? visible.add(e.target) : visible.delete(e.target));
    wake();
  });
  footerWatch.observe(footer);
  document.addEventListener('visibilitychange', wake);
  addEventListener('scroll', () => { if (reduced.matches) wake(); }, { passive: true });

  // ── INPUT ────────────────────────────────────────────────────
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    if (pointer.ts === 0 && pointer.s > -1) { pointer.x = e.clientX; pointer.y = e.clientY; }
    pointer.tx = e.clientX; pointer.ty = e.clientY; pointer.ts = -21;
  }, { passive: true });
  root.addEventListener('pointerleave', () => { pointer.ts = 0; });
  addEventListener('click', e => {
    if (!e.target.closest('.hero, footer') || e.target.closest('a, button') || !e.clientX) return;
    if (storms.length > 2) storms.shift();
    storms.push({ x: e.clientX, y: e.clientY, t: clock });
    wake();
  });

  // ── LAYOUT ───────────────────────────────────────────────────
  function sizeCanvas() {
    // Full device resolution up to 2x, capped near 4K so big screens stay smooth.
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(8.3e6 / (w * h))) * quality;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  function layout() {
    W = canvas.clientWidth; H = canvas.clientHeight; unit = Math.sqrt(W * H);
    anchors = W > H ? wide : tall;
    sizeCanvas();
    const b = statement.getBoundingClientRect();
    words = { top: b.top + scrollY, bottom: b.bottom + scrollY, right: b.right };
    for (const f of fronts) {
      f.w = f.el.clientWidth; f.dirty = true;
      f.el.firstChild.setAttribute('viewBox', `0 0 ${f.w} ${FH}`);
    }
    wake();
  }
  let resizeTimer, lastW = innerWidth, lastH = innerHeight;
  addEventListener('resize', () => {
    // Phones fire resize when the address bar slides; ignore those.
    if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 130) return;
    lastW = innerWidth; lastH = innerHeight;
    clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 80);
  });

  setupGL();
  paintTheme();
  layout();
  document.fonts.load('900 100px Anybody').then(layout, () => {});

  // ── GA4 SECTION VIEW TRACKING ────────────────────────────────
  if (typeof gtag === 'function') {
    const seen = new Set();
    const track = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting || seen.has(e.target.id)) return;
      seen.add(e.target.id);
      gtag('event', 'section_view', { section_id: e.target.id });
    }), { rootMargin: '-40% 0px -40% 0px' });
    document.querySelectorAll('section[id]').forEach(el => track.observe(el));
  }
})();
