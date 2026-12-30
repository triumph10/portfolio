/* A side view of an F1-style car, drawn as a blueprint on a 2D canvas.
   Own design, no real team. World units are centimetres: x runs from the front
   wing (0) to the rear wing (550), y is height above the ground (negative = up).
   Drawing with vectors keeps it sharp at any camera distance. */
window.RaceCar = (() => {
  const P = d => new Path2D(d);
  const BODY = P('M10 -20C14 -26 30 -31 55 -38C95 -50 150 -63 214 -69L232 -69C236 -63 242 -59 250 -58L284 -58C290 -60 292 -72 292 -84C293 -97 296 -105 303 -106L313 -106C332 -103 352 -94 385 -79C430 -62 470 -52 500 -46L506 -44L506 -29C490 -26 480 -10 470 -7L176 -7C168 -12 160 -26 140 -30C100 -34 50 -25 14 -17C10 -16 8 -18 10 -20Z');
  const CUT = P('M124 -51C160 -61 200 -65 230 -65C236 -59 242 -55 250 -54L286 -54L289 -32C287 -22 277 -15 262 -15L216 -15C194 -17 184 -34 150 -36C138 -37 126 -38 124 -51Z');
  const POD = P('M298 -53C300 -59 306 -61 314 -61L345 -60C400 -55 440 -39 480 -18L470 -9L318 -9C324 -22 312 -32 300 -36Z');
  const INLET = P('M298 -53C299 -57 302 -60 307 -60C304 -54 304 -44 306 -36L300 -36Z');
  const FLOOR = P('M172 -9L505 -9L522 -23L532 -26L532 -20L514 -4L180 -4Z');
  const AIRBOX = P('M294 -90C294 -99 297 -105 303 -106L307 -106C302 -101 300 -95 301 -88Z');
  const HELMET = P('M255 -70C253.5 -82 261 -87.5 270 -87.5C280 -87.5 285.5 -80 284.5 -71C284 -64 281 -60 276 -59L262 -59C259 -60 257.5 -62 257 -65Z');
  const NECK = P('M260 -61L280 -61L287 -52L256 -52Z');
  const VISOR = P('M254.6 -74C254.9 -77 255.6 -79 256.8 -80.5L272 -79.5C274 -76.5 273.5 -72.5 271 -70L255.2 -68.5Z');
  const HALO = P('M224 -67C229 -80 236 -91 250 -94C267 -96.5 288 -92 303 -86');
  const HALO_BASE = P('M286 -92L292 -78');
  const HALO_GLINT = P('M232 -80C238 -89 243 -92 252 -93.3');
  const MIRROR = P('M236 -78L246 -77L246 -71L237 -71Z');
  const FENDPLATE = P('M-5 -6L62 -6L65 -14C63 -27 55 -33 42 -34L36 -34C20 -30 6 -18 -5 -11Z');
  const RENDPLATE = P('M487 -110L546 -110C550 -110 551 -107 551 -104L549 -64C547 -52 540 -48 530 -46L526 -32L513 -32L507 -48C494 -57 487 -70 487 -86Z');
  const PYLON = P('M500 -46C497 -62 492 -76 499 -95C501 -100 507 -100 508 -96C502 -80 505 -62 511 -46Z');
  const TAIL = P('M504 -41L528 -39L528 -30L504 -27Z');
  const TORSO = P('M243 -25L273 -50'), THIGH = P('M243 -24L203 -45'), SHIN = P('M203 -45L148 -43'), BOOT = P('M148 -43L143 -50');
  const ARM = P('M271 -49L249 -41L229 -55'), GLOVE = P('M230.5 -54L227 -57'), BELT = P('M250 -21L276 -44'), WHEEL = P('M222 -62L226.5 -50.5');
  const SEAT = P('M212 -19C232 -14 256 -14 268 -24L284 -50');

  // Inverted aerofoil: chord c, nose at (0,0), sagging downwards like a race wing.
  function foil(c, thick = .13, camber = .09) {
    const up = [], low = [];
    for (let i = 0; i <= 22; i++) {
      const t = (1 - Math.cos(Math.PI * i / 22)) / 2;
      const m = camber * 4 * t * (1 - t);
      const h = 5 * thick * (.2969 * Math.sqrt(t) - .126 * t - .3516 * t * t + .2843 * t ** 3 - .1036 * t ** 4);
      up.push([t * c, (m - h) * c]); low.push([t * c, (m + h) * c]);
    }
    return P('M' + up.concat(low.reverse()).map(p => p[0].toFixed(3) + ' ' + p[1].toFixed(3)).join('L') + 'Z');
  }
  const FRONT_WING = [[-1, -9.5, 34, 4, 'ink'], [16, -13.5, 27, 13, 'blue'], [30, -19, 21, 23, 'blue'], [42, -26, 16, 31, 'red']]
    .map(([x, y, c, a, k]) => ({ x, y, a: a * Math.PI / 180, k, path: foil(c) }));
  const MAIN = foil(36), FLAP = foil(20, .12, .08), BEAM = foil(20);
  // The flap turns about its trailing edge: 55 degrees closed, 28 open.
  const HINGE = { x: 538, y: -106, c: 20 };
  const flapAngle = open => (55 - 27 * open) * Math.PI / 180;
  const GAP = { x: 521, y: -91.1 };      // middle of the open slot

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* o: S px per cm; x, y screen position of world (0,0); w, h, dpr;
     shift/roll/pitch/speed for driving; open 0..1 for the DRS flap;
     flow 0..1 shows the air over the wing; fade 0..1; bare = car only */
  function draw(ctx, C, o) {
    const { S, dpr } = o, px = 1 / S;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (o.fade >= 1) return;
    ctx.globalAlpha = 1 - (o.fade || 0);
    ctx.setTransform(S * dpr, 0, 0, S * dpr, o.x * dpr, o.y * dpr);
    ctx.lineJoin = ctx.lineCap = 'round';
    const pen = clamp(.8 + S * .16, .8, 2.4) * px, thin = clamp(.5 + S * .06, .5, 1.1) * px;
    const line = (p, c = C.ink, w = pen) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(p); };
    const shape = (p, f, c = C.ink, w = pen) => { ctx.fillStyle = f; ctx.fill(p); if (c) line(p, c, w); };
    const tube = (p, w, f) => { line(p, C.ink, w + pen * 2); line(p, f, w); };
    const seg = (x1, y1, x2, y2, c = C.ink, w = thin) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    const wing = (p, x, y, a, f) => { ctx.save(); ctx.translate(x, y); ctx.rotate(-a); shape(p, f); ctx.restore(); };
    const plate = o.plate ?? 1;       // tint of the see-through endplates
    const dashed = p => {
      ctx.save(); ctx.globalAlpha *= .42 * plate; ctx.fillStyle = C.suit; ctx.fill(p); ctx.restore();
      ctx.setLineDash([5 * px + 1, 4 * px + 1]); line(p, C.ink, thin * 1.3); ctx.setLineDash([]); };

    const x0 = -o.x * px, x1 = x0 + o.w * px, y0 = -o.y * px, y1 = y0 + o.h * px;
    if (!o.bare) {
      // Drawing-paper grid: 10 cm squares, every fifth line stronger.
      for (const [step, c] of [[10, C.grid], [50, C.rule]]) {
        if (step * S < 14) continue;
        ctx.strokeStyle = c; ctx.lineWidth = px; ctx.beginPath();
        for (let x = Math.ceil(x0 / step) * step; x < x1; x += step) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
        for (let y = Math.ceil(y0 / step) * step; y < y1; y += step) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
        ctx.stroke();
      }
    }
    seg(x0, 0, x1, 0, C.ink, pen);

    ctx.save();
    ctx.translate(o.shift || 0, 0);
    // Streaks behind the car while it is moving
    const v = o.speed || 0;
    if (v > .02) for (let i = 0; i < 9; i++) {
      const y = -14 - i * 37 % 92;
      seg(120 + i * 57 % 400, y, 560 + i * 131 % 300 + 500 * v, y, i % 3 ? C.blue : C.red, pen * 1.4);
    }

    ctx.save();
    ctx.translate(285, 0); ctx.rotate(-(o.pitch || 0)); ctx.translate(-285, 0);

    // Rear wing: the endplate is see-through so the flap is visible
    dashed(RENDPLATE);
    shape(TAIL, C.ink);
    ctx.fillStyle = C.red; ctx.fillRect(528, -39.5, 5, 10);
    shape(PYLON, C.suit);
    wing(BEAM, 506, -50, .3, C.blue);
    wing(MAIN, 492, -82, .1745, C.ink);
    const a = flapAngle(o.open || 0);
    wing(FLAP, HINGE.x - HINGE.c * Math.cos(a), HINGE.y + HINGE.c * Math.sin(a), a, C.red);
    ctx.beginPath(); ctx.arc(HINGE.x - .6, HINGE.y + .3, .9, 0, 7);
    ctx.fillStyle = C.paper; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = thin; ctx.stroke();

    // Body, with the front endplate behind the nose
    dashed(FENDPLATE);
    shape(FLOOR, C.ink, null);
    shape(BODY, C.blue);
    ctx.save(); ctx.clip(BODY);
    ctx.fillStyle = C.red; ctx.fillRect(0, -60, 40, 60);
    ctx.fillStyle = C.white; ctx.fillRect(40, -60, 3.5, 60);
    ctx.strokeStyle = C.red; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(313, -66); ctx.bezierCurveTo(380, -68, 440, -48, 510, -37); ctx.stroke();
    ctx.restore();
    line(BODY);
    shape(AIRBOX, C.tyre);
    ctx.fillStyle = C.red; ctx.fillRect(303, -111, 13, 4);
    ctx.strokeStyle = C.ink; ctx.lineWidth = thin; ctx.strokeRect(303, -111, 13, 4);
    ctx.fillStyle = C.white; ctx.font = 'italic 900 19px Anybody, Impact, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('10', 345, -73);

    // Sidepod with cooling louvres
    shape(POD, C.paper); shape(INLET, C.tyre);
    ctx.save(); ctx.clip(POD);
    ctx.strokeStyle = C.red; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(306, -45); ctx.bezierCurveTo(370, -46, 420, -32, 480, -10); ctx.stroke();
    for (let i = 0; i < 9; i++) seg(352 + i * 8, -54 + i * 2.3, 360 + i * 8, -47 + i * 2.2);
    ctx.restore();

    // Cutaway: the driver lying in the cockpit
    shape(CUT, C.paper);
    line(SEAT, C.ink, thin * 2);
    tube(BOOT, 4.6, C.ink); tube(SHIN, 7.6, C.suit); tube(THIGH, 10.5, C.suit); tube(TORSO, 16, C.suit);
    line(BELT, C.red, 2.4);
    seg(138, -54, 136, -41, C.ink, pen * 1.5);
    seg(180, -57, 222, -57, C.ink, thin * 1.5);
    tube(WHEEL, 2.4, C.ink); tube(ARM, 6, C.suit); tube(GLOVE, 5.4, C.red);

    // Helmet
    shape(NECK, C.ink); shape(HELMET, C.red);
    ctx.save(); ctx.clip(HELMET);
    ctx.fillStyle = C.blue; ctx.beginPath(); ctx.moveTo(281, -90); ctx.bezierCurveTo(280, -80, 283, -70, 281, -56); ctx.lineTo(290, -56); ctx.lineTo(290, -90); ctx.fill();
    ctx.strokeStyle = C.white; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(258, -86); ctx.bezierCurveTo(270, -87, 279, -79, 280, -58); ctx.stroke();
    ctx.restore();
    line(HELMET);
    shape(VISOR, C.tyre);
    seg(258.4, -77.6, 265.5, -77.1, C.glint, .9);
    seg(258.6, -64.8, 263, -64.4, C.ink, pen); seg(259.4, -62.7, 263, -62.4, C.ink, pen);

    tube(HALO_BASE, 3, C.ink); tube(HALO, 4.2, C.ink); line(HALO_GLINT, C.glint, thin);
    seg(236, -66, 240, -73, C.ink, pen); shape(MIRROR, C.blue);

    // Front wing, also see-through
    FRONT_WING.forEach(f => wing(f.path, f.x, f.y, f.a, C[f.k]));
    ctx.restore();

    // Wheels
    for (const x of [105, 465]) {
      const ring = (r, f, c, w = pen) => {
        ctx.beginPath(); ctx.arc(0, 0, r, 0, 7);
        if (f) { ctx.fillStyle = f; ctx.fill(); }
        if (c) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); }
      };
      ctx.save(); ctx.translate(x, -36);
      ring(36, C.tyre, C.ink);
      ctx.rotate(-(o.roll || 0));
      ctx.strokeStyle = C.red; ctx.lineWidth = 2.6; ctx.lineCap = 'butt';
      for (const q of [.25, Math.PI + .25]) { ctx.beginPath(); ctx.arc(0, 0, 29.5, q, q + 2.6); ctx.stroke(); }
      ctx.lineCap = 'round';
      ring(23.5, C.paper, C.ink); ring(20.5, null, C.ink, thin);
      for (let i = 0; i < 10; i++) {
        const q = i * Math.PI / 5;
        seg(Math.cos(q) * 6, Math.sin(q) * 6, Math.cos(q + .16) * 20.5, Math.sin(q + .16) * 20.5, C.ink, thin * 1.4);
      }
      ring(6, C.blue, C.ink); ring(2.2, C.paper, C.ink, thin);
      ctx.restore();
    }

    if (!o.bare) {
      const type = (s, x, y, size, c) => {
        ctx.fillStyle = c; ctx.textAlign = 'center';
        ctx.save(); ctx.translate(x, y); ctx.scale(px, px);
        ctx.font = `600 ${size}px Familjen, system-ui, sans-serif`; ctx.fillText(s, 0, 0); ctx.restore();
      };
      // Dimension line for the wheelbase, faded out where the screen would cut it
      ctx.save(); ctx.globalAlpha *= clamp((o.floor - o.y - 15 * S - 12) / 24, 0, 1);
      seg(105, 3, 105, 20); seg(465, 3, 465, 20); seg(105, 15, 465, 15);
      for (const [x, d] of [[105, 1], [465, -1]]) { seg(x, 15, x + 4 * d, 13); seg(x, 15, x + 4 * d, 17); }
      for (const x of [180, 390]) {
        ctx.fillStyle = C.paper; ctx.fillRect(x - 40 * px, 15 - 11 * px, 80 * px, 22 * px);
        type('3600 mm', x, 15 + 5 * px, 16, C.ink);
      }
      ctx.restore();
      // Air over the rear wing: forced up when closed, straight through when open
      const f = o.flow || 0, k = o.open || 0, mix = (p, q) => p + (q - p) * k;
      if (f > 0) {
        ctx.globalAlpha *= f;
        ctx.strokeStyle = C.red; ctx.lineWidth = pen; ctx.setLineDash([9 * px + 2, 7 * px + 1]); ctx.lineDashOffset = -(o.wind || 0);
        for (const [y, top, endUp, endThrough] of [[-90, -116, -134, -103], [-94, -121, -140, -108], [-113, -126, -146, -121], [-120, -132, -152, -128]]) {
          const through = y > -100, mid = mix(top, through ? y - 1.5 : y - 3), e = mix(endUp, endThrough);
          ctx.beginPath(); ctx.moveTo(400, y); ctx.lineTo(480, y);
          ctx.bezierCurveTo(504, y, 508, mid + (y - mid) * .2, 526, mid);
          ctx.bezierCurveTo(548, mid - Math.abs(y - mid) * .25 - 3, 580, e, 680, e - 5);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        const ly = Math.max(-164, (52 - o.y) * px);     // keep the label on short screens
        type(k > .5 ? 'DRS open' : 'DRS closed', 517, ly - 21 * px, 22, C.red);
        type('Slot gap ' + Math.round(12 + 73 * k) + ' mm', 517, ly, 16, C.ink);
      }
    }
    ctx.restore();
  }
  return { draw, GAP, clamp };
})();
