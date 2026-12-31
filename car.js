/* An F1-style car as a 3D technical drawing (WebGL2, no libraries).
   The shape is built here from curves: surfaces are filled dark so they
    hide what is behind them, then outlines, panel lines and lettering are
   drawn on top. Own design, no real team or sponsor logos: the lettering is the
   tools Siddesh works with.
   Units are centimetres. x: front wing (0) to rear wing (552), y: up, z: sideways. */
function raceCar() {
  const { PI, sin, cos, abs, min, max, sqrt, hypot, sign, round } = Math;
  const clamp = (v, a, b) => min(b, max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rad = d => d * PI / 180;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = a => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const flipZ = p => [p[0], p[1], -p[2]];

  // Smooth interpolation through rows [x, a, b, ...]
  function spline(rows, x) {
    const n = rows.length;
    let i = 0;
    while (i < n - 2 && x > rows[i + 1][0]) i++;
    const A = rows[i], B = rows[i + 1], h = B[0] - A[0], t = clamp((x - A[0]) / h, 0, 1);
    const slope = (j, k) => {
      if (j <= 0 || j >= n - 1) { const q = j <= 0 ? 0 : n - 2; return (rows[q + 1][k] - rows[q][k]) / (rows[q + 1][0] - rows[q][0]); }
      const s0 = (rows[j][k] - rows[j - 1][k]) / (rows[j][0] - rows[j - 1][0]), s1 = (rows[j + 1][k] - rows[j][k]) / (rows[j + 1][0] - rows[j][0]);
      return s0 * s1 <= 0 ? 0 : 2 * s0 * s1 / (s0 + s1);
    };
    return A.map((a, k) => {
      if (!k) return x;
      const m0 = slope(i, k) * h, m1 = slope(i + 1, k) * h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * B[k] + (t3 - t2) * m1;
    });
  }

  // ── MODEL BUILDER ────────────────────────────────────────────
  // Line kinds: 0 edge, 1 fine panel line, 2 gold, 3 strong edge, 4 to 6 blue light (core, halo, wide halo)
  // Materials (mat): 0 black, 1 red lacquer, 2 gold
  const GROUPS = ['car', 'front', 'rear', 'flap'];
  let model = null;
  // table: where each word sits in the lettering texture, from atlas()
  function build(table) {
    const g = {};
    for (const k of GROUPS) g[k] = { faces: [], tris: [], lines: [], decals: [] };

    function surface(group, opts, make) {
      const { tone = 0, mat = 0, mirror = false, crease = 32, kind = 0 } = opts;
      const verts = [], faces = [], fine = new Set(), ids = new Map();
      const vert = p => {
        const k = ((round(p[0] * 100) + 40000) * 65536 + round(p[1] * 100) + 32768) * 65536 + round(p[2] * 100) + 32768;
        if (!ids.has(k)) { ids.set(k, verts.length); verts.push(p); }
        return ids.get(k);
      };
      const face = (a, b, c) => { if (a !== b && b !== c && a !== c) faces.push([a, b, c]); };
      const key = (a, b) => a < b ? a * 1e6 + b : b * 1e6 + a;
      make({
        // fn(u, v) over 0..1; rows/cols list which grid lines show as fine panel lines
        grid(fn, nu, nv, rows = [], cols = []) {
          const id = [];
          for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) id.push(vert(fn(i / nu, j / nv)));
          const at = (i, j) => id[i * (nv + 1) + j];
          for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
            face(at(i, j), at(i + 1, j), at(i + 1, j + 1)); face(at(i, j), at(i + 1, j + 1), at(i, j + 1));
          }
          for (const r of rows) for (let j = 0; j < nv; j++) fine.add(key(at(r, j), at(r, j + 1)));
          for (const c of cols) for (let i = 0; i < nu; i++) fine.add(key(at(i, c), at(i + 1, c)));
        },
        fan(pts) {
          const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
          const m = vert(c), id = pts.map(vert);
          id.forEach((a, i) => face(m, a, id[(i + 1) % id.length]));
        },
      });
      const nf = faces.length, N = new Float64Array(nf * 3), edges = new Map(), around = verts.map(() => []);
      faces.forEach(([a, b, c], i) => {
        const p = verts[a], q = verts[b], r = verts[c];
        const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = sqrt(x * x + y * y + z * z) || 1;
        N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l;
        around[a].push(i); around[b].push(i); around[c].push(i);
        for (const e of [key(a, b), key(b, c), key(c, a)]) { const h = edges.get(e); if (h === undefined) edges.set(e, [i]); else h.push(i); }
      });
      const limit = cos(rad(crease)), nd = (i, j) => N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2];
      const F = g[group].faces, T = g[group].tris, L = g[group].lines, S = new Float64Array(9);
      const signs = mirror ? [1, -1] : [1];
      for (let i = 0; i < nf; i++) {
        let round_ = false;
        for (let k = 0; k < 3; k++) {
          let x = 0, y = 0, z = 0;
          for (const j of around[faces[i][k]]) if (nd(i, j) > limit) { x += N[j * 3]; y += N[j * 3 + 1]; z += N[j * 3 + 2]; }
          const l = sqrt(x * x + y * y + z * z) || 1;
          S[k * 3] = x / l; S[k * 3 + 1] = y / l; S[k * 3 + 2] = z / l;
          if ((x * N[i * 3] + y * N[i * 3 + 1] + z * N[i * 3 + 2]) / l < .99995) round_ = true;
        }
        for (const m of signs) {
          for (let k = 0; k < 3; k++) { const p = verts[faces[i][k]]; F.push(p[0], p[1], p[2] * m, S[k * 3], S[k * 3 + 1], S[k * 3 + 2] * m, tone + mat * 4); }
          if (!round_) continue;
          for (let k = 0; k < 3; k++) { const p = verts[faces[i][k]]; T.push(p[0], p[1], p[2] * m); }
          for (let k = 0; k < 3; k++) T.push(S[k * 3], S[k * 3 + 1], S[k * 3 + 2] * m);
        }
      }
      for (const [e, fs] of edges) {
        const hard = fs.length < 2 || nd(fs[0], fs[1]) < limit;
        if (!hard && !fine.has(e)) continue;
        const p = verts[Math.floor(e / 1e6)], q = verts[e % 1e6];
        for (const m of signs) L.push(p[0], p[1], p[2] * m, q[0], q[1], q[2] * m, hard ? kind : 1);
      }
    }
    const stroke = (group, pts, kind = 0, mirror = false) => {
      for (const m of mirror ? [p => p, flipZ] : [p => p])
        for (let i = 1; i < pts.length; i++) g[group].lines.push(...m(pts[i - 1]), ...m(pts[i]), kind);
    };
    const glow = (group, pts, mirror) => { for (const k of [6, 5, 4]) stroke(group, pts, k, mirror); };
    const curve = (fn, n) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));

    // Lettering bent onto a surface: centre (u, v), height in cm, reading along su, down along sv
    function letter(group, fn, uc, vc, text, h, su = 1, sv = 1, o = {}) {
      const w = { ...table[text], o };
      const e = .004, speed = (a, b) => hypot(...sub(a, b)) / (2 * e);
      const lu = speed(fn(uc + e, vc), fn(uc - e, vc)), lv = speed(fn(uc, vc + e), fn(uc, vc - e));
      const put = (f, dir) => g[group].decals.push({ w, at: (s, t) => {
        const a = (s - .5) * h * w.aspect * dir, b = (t - .5) * h;
        return o.turn ? f(uc + b * sv / lu, vc + a * su / lv) : f(uc + a * su / lu, vc + b * sv / lv);
      } });
      put(fn, 1);
      if (o.mirror) put((u, v) => flipZ(fn(u, v)), -1);
    }

    // Closed tube with rounded-box sections: rows [x, half width, top, bottom, squareness]
    const shell = (rows, zc = () => 0, bend = () => 1) => (u, v) => {
      const x = lerp(rows[0][0], rows[rows.length - 1][0], u), [, hw, yt, yb, n] = spline(rows, x);
      const a = PI / 2 - 2 * PI * v, c = cos(a), s = sin(a);
      const y = (yt + yb) / 2 + (yt - yb) / 2 * sign(s) * abs(s) ** (2 / n);
      return [x, y, zc(x) + hw * sign(c) * abs(c) ** (2 / n) * bend(x, (y - yb) / (yt - yb), c)];
    };
    const ring = (fn, u, n) => curve(t => fn(u, t), n).slice(0, -1);

    // Round or flat tube along a path
    function tube(group, pts, r, opts = {}, n = 10, steps = 1) {
      const path = steps > 1 ? curve(t => { const k = t * (pts.length - 1); return spline(pts.map((p, i) => [i, ...p]), k).slice(1); }, steps) : pts;
      const frame = path.map((p, i) => {
        const d = norm(sub(path[min(i + 1, path.length - 1)], path[max(i - 1, 0)]));
        const side = norm(cross(d, opts.ref || (abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])));
        return [p, side, cross(side, d)];
      });
      const [ra, rb] = Array.isArray(r) ? r : [r, r];
      surface(group, { crease: 50, ...opts }, s => {
        const f = (u, v) => {
          const [p, a, b] = frame[round(u * (path.length - 1))], q = v * 2 * PI, c = cos(q) * ra, d = sin(q) * rb;
          return [p[0] + a[0] * c + b[0] * d, p[1] + a[1] * c + b[1] * d, p[2] + a[2] * c + b[2] * d];
        };
        s.grid(f, path.length - 1, n);
        s.fan(ring(f, 0, n)); s.fan(ring(f, 1, n));
      });
    }
    // Flat plate from an outline in (x, y), between z0 and z1 (z may depend on x, y)
    function plate(group, outline, z0, z1, opts = {}) {
      const z = (f, p) => typeof f === 'function' ? f(p[0], p[1]) : f;
      const a = outline.map(p => [p[0], p[1], z(z0, p)]), b = outline.map(p => [p[0], p[1], z(z1, p)]);
      surface(group, { mirror: true, crease: 20, ...opts }, s => {
        s.fan(a); s.fan(b);
        const n = outline.length;
        s.grid((u, v) => (v < .5 ? a : b)[round(u * n) % n], n, 1);
      });
    }
    const ball = (group, c, r, opts = {}, nu = 20, nv = 14) => surface(group, opts, s => s.grid((u, v) => {
      const a = u * 2 * PI, b = (v - .5) * PI;
      return [c[0] + r[0] * cos(b) * cos(a), c[1] + r[1] * sin(b), c[2] + r[2] * cos(b) * sin(a)];
    }, nu, nv));

    // Race wings are aerofoils turned upside down. v: 0 trailing edge, .5 nose, 1 trailing edge
    const foil = (v, c, thick = .12, camber = .09) => {
      const t = (1 + cos(2 * PI * v)) / 2, m = -camber * 4 * t * (1 - t);
      const h = 5 * thick * (.2969 * sqrt(t) - .126 * t - .3516 * t * t + .2843 * t ** 3 - .1036 * t ** 4);
      return [t * c, (m + (v < .5 ? h : -h)) * c];
    };
    const wingPoint = (x, y, a, c, v, z, th, cm) => {
      const [p, q] = foil(v, c, th, cm);
      return [x + p * cos(a) - q * sin(a), y + p * sin(a) + q * cos(a), z];
    };

    // ── Nose and chassis
    const noseRows = [[4, 6, 20, 14.5, 2.4], [12, 9.5, 25, 13.5, 2.8], [30, 12, 31, 15, 3.2], [60, 14, 40, 20, 3.8], [100, 18, 51, 27, 4], [140, 22.5, 60, 31, 4.4], [180, 28, 66, 30, 4.8], [210, 32, 68, 26, 5], [232, 34, 67.5, 20, 5.4]], nose = shell(noseRows);
    surface('car', { crease: 40, mat: 1 }, s => {
      s.grid(nose, 48, 56, [4, 8, 12, 17, 22, 27, 32, 37, 42], [3, 7, 10, 14, 18, 38, 42, 46, 49, 53]);
      s.fan(ring(nose, 0, 56));
    });
    // Top of the nose measured in even steps across, so lettering keeps its proportions
    const top = (u, v) => {
      const [x, hw, yt, yb, n] = spline(noseRows, lerp(4, 232, u)), z = v * 20;
      return [x, (yt + yb) / 2 + (yt - yb) / 2 * max(0, 1 - abs(z / hw) ** n) ** (1 / n) + .45, z];
    };
    letter('car', top, .2, 0, '10', 11, 1, -1, { turn: true });
    letter('car', top, .5, 0, 'SIDDESH', 5, 1, -1, { turn: true });
    letter('car', nose, .67, .2, 'AWS', 9, 1, 1, { mirror: true });
    letter('car', nose, .87, .21, 'FASTAPI', 7, 1, 1, { mirror: true });
    for (const x of [150, 172]) tube('car', [[x, 62, 0], [x, 67, 0], [x - 7, 67.5, 0]], .5, {}, 6);
    // Vanity panel seams and fasteners
    stroke('car', curve(t => { const p = nose(.62 + .14 * sin(t * PI), -.1 + .2 * t); return [p[0], p[1] + .15, p[2]]; }, 24), 1);
    for (let i = 0; i < 10; i++) stroke('car', curve(t => { const p = nose(.2 + i * .075, .115), a = t * 2 * PI; return [p[0] + cos(a) * .7, p[1] + .12, p[2] + sin(a) * .7]; }, 8), 1, true);

    // ── Cockpit tub, open at the top
    const TUB = [[226, .5, 33, 67.5], [231, 11, 34, 67.5], [238, 18, 35, 67], [250, 23, 36, 66.5], [272, 24, 36.5, 67.5], [288, 23, 36.5, 71], [304, 17, 35, 77]];
    const tub = (u, v) => {
      const x = lerp(226, 304, u), [, zi, zo, yr] = spline(TUB, x), half = v < .5 ? 1 : -1, q = abs(v - .5) * 2;  // q 0 underside .. 1 cockpit floor
      const pts = [[0, 14], [zo - 5, 15], [zo + .5, 32], [zo, yr - 7], [zo - 3, yr - 1], [zi + 2.5, yr + .6], [zi, yr - 1.5], [zi, 44], [0, 42]];
      const k = min(q * 8, 7.9999), i = Math.floor(k);
      return [x, lerp(pts[i][1], pts[i + 1][1], k - i), half * lerp(pts[i][0], pts[i + 1][0], k - i)];
    };
    surface('car', { crease: 38, mat: 1 }, s => s.grid(tub, 26, 64, [8, 18]));

    // ── Engine cover and air intake
    const COVER = [
      [300, 108, 8, 106, 12.5, 98, 14, 86, 20, 72, 27, 60], [312, 108.5, 8, 106, 13, 96, 15, 84, 22, 70, 32, 56], [335, 105, 7.5, 102, 13, 90, 17, 77, 27, 64, 40, 50],
      [380, 93, 6, 89, 12, 77, 19, 64, 30, 51, 42, 38], [430, 78, 4.5, 74, 10, 64, 16, 53, 25, 42, 32, 30], [480, 64, 3.5, 60, 8, 52, 12, 44, 17, 36, 20, 26], [518, 54, 3, 51, 6, 46, 8, 41, 9, 36, 9, 30]];
    const cover = (u, v) => {
      const x = lerp(300, 518, u), r = spline(COVER, x), half = v < .5 ? -1 : 1, q = abs(v - .5) * 10;
      const pts = [[0, 0, r[1]], [1, r[2], r[3]], [2, r[4], r[5]], [3, r[6], r[7]], [4, r[8], r[9]], [5, r[10], r[11]]];
      const [, z, y] = spline(pts, q);
      return [x, y, half * z];
    };
    surface('car', { crease: 45, mat: 1 }, s => s.grid(cover, 44, 48, [2, 7, 12, 17, 22, 27, 32, 37, 41], [5, 9, 13, 17, 21, 27, 31, 35, 39, 43]));
    letter('car', cover, .235, .72, '10', 21, 1, 1, { mirror: true });
    letter('car', cover, .53, .75, 'PYTHON', 9, 1, 1, { mirror: true });
    // Intake mouth
    const mouth = (r, x) => (u, v) => { const a = v * 2 * PI, k = lerp(1, r, u); return [lerp(300, x, u), 93 + 14.5 * k * sin(a) * (sin(a) > 0 ? 1 : .9), (13 - 2.5 * sin(a)) * k * cos(a)]; };
    surface('car', { kind: 3 }, s => s.grid(mouth(.8, 299), 1, 36));
    surface('car', { tone: -1 }, s => { s.grid((u, v) => mouth(.8, 299)(1, v).map((c, i) => i ? c : lerp(299, 312, u)), 1, 36); s.fan(ring(mouth(.8, 312), 1, 36)); });
    tube('car', [[301, 80, 0], [301, 107, 0]], [.45, 2], {}, 8);
    // Camera on top, and the fin
    surface('car', { crease: 40, tone: .4 }, s => { const f = shell([[302, 3, 114, 110.5, 3], [306, 11, 115.5, 111, 4], [314, 11, 115, 111, 4], [318, 8, 114, 111.5, 3]]); s.grid(f, 8, 24); s.fan(ring(f, 0, 24)); s.fan(ring(f, 1, 24)); });
    tube('car', [[309, 107, 0], [310, 112, 0]], [2, 3.5], {}, 8);
    plate('car', [[392, 88], [430, 86], [486, 78], [500, 74], [500, 58], [450, 71]], -.4, .4, { mirror: false, mat: 1 });
    // Cooling louvres
    for (let i = 0; i < 9; i++) stroke('car', curve(t => { const p = cover(.4 + i * .028, .84 + t * .055); return [p[0] + t * 5, p[1] + .3, p[2] + .3]; }, 6), 0, true);

    // ── Sidepods
    const PODZ = [[262, 57], [285, 53], [330, 46], [380, 36], [430, 26], [500, 12]];
    const pod = shell([[262, 19, 63, 41, 4], [270, 21.5, 65, 36, 4], [290, 25, 65, 24, 4], [330, 30, 61, 14, 3.6], [380, 31, 53, 10, 3.2], [430, 24, 42, 9, 3], [470, 15, 33, 9, 2.8], [500, 8, 28, 10, 2.6]],
      x => spline(PODZ, x)[1], (x, h, c) => c > 0 ? 1 - .5 * clamp((420 - x) / 140, 0, 1) * (1 - h) ** 1.5 : 1);
    surface('car', { mirror: true, crease: 45, mat: 1 }, s => s.grid(pod, 44, 48, [2, 7, 12, 17, 22, 27, 32, 37, 41], [2, 5, 8, 12, 16, 19, 44]));
    surface('car', { mirror: true, tone: -1 }, s => { const f = (u, v) => { const p = pod(0, v); return [lerp(262, 276, u), lerp(p[1], 52, .1 * u + .1), lerp(p[2], 57, .1 * u + .1)]; }; s.grid(f, 1, 48); s.fan(ring(f, 1, 48)); });
    surface('car', { mirror: true, kind: 3 }, s => s.grid((u, v) => { const p = pod(0, v); return [262 - u * .4, lerp(p[1], 52, .1 * u), lerp(p[2], 57, .1 * u)]; }, 1, 48));
    letter('car', pod, .24, .235, 'DOCKER', 13, 1, 1, { mirror: true });
    letter('car', pod, .53, .235, 'TERRAFORM', 9, 1, 1, { mirror: true });
    for (let i = 0; i < 10; i++) stroke('car', curve(t => { const p = pod(.42 + i * .03 + t * .012, .06 + t * .07); return [p[0], p[1] + .25, p[2]]; }, 6), 0, true);
    // Side impact fins ahead of the sidepod
    plate('car', [[236, 14], [262, 10], [270, 34], [258, 36], [246, 30]], 45, 45.8);

    // ── Floor, fences and diffuser
    const EDGE = [[186, 26], [200, 52], [218, 72], [245, 78], [390, 78], [418, 73], [440, 60], [500, 52], [524, 50]];
    const rise = x => x < 455 ? 0 : 20 * ((x - 455) / 69) ** 1.6;
    surface('car', { crease: 30 }, s => {
      const f = y => (u, v) => { const x = lerp(186, 524, u), z = spline(EDGE, x)[1] * (v * 2 - 1); return [x, y + rise(x) + (abs(v * 2 - 1) > .93 && x > 230 && x < 420 ? 2.4 : 0), z]; };
      s.grid(f(5.5), 48, 30, [8, 16, 24, 32, 40], [2, 4, 26, 28]);
      s.grid((u, v) => { const p = f(5.5)(u, 0); return v ? [p[0], p[1] - 2, p[2]] : p; }, 48, 1);
      s.grid((u, v) => { const p = f(5.5)(u, 1); return v ? [p[0], p[1] - 2, p[2]] : p; }, 48, 1);
      s.grid(f(3.5), 48, 6);
    });
    for (const z of [34, 44, 54, 64]) plate('car', [[190 + (z - 34) * .7, 5], [236, 5], [240, 20 - (z - 34) * .2], [214, 21 - (z - 34) * .2], [198 + (z - 34) * .7, 14]], z, z + .5);
    for (const z of [16, 28, 40]) plate('car', [[470, 3], [526, 4], [526, 23], [505, 13], [480, 7]], z, z + .6);
    plate('car', [[462, 4], [526, 4], [527, 27], [505, 20], [470, 8]], 50, 51);
    glow('car', curve(t => { const x = lerp(250, 412, t); return [x, 6.6, spline(EDGE, x)[1] + .5]; }, 24), true);
    for (let i = 0; i < 6; i++) stroke('car', [[330 + i * 12, 8.2, 77], [337 + i * 12, 8.2, 71]], 1, true);

    // ── Front wing: four elements, lower and swept back towards the tips
    const wingX = s => 1 + 13 * s ** 1.7, wingY = s => 8.5 + 4 * Math.exp(-((s / .22) ** 2)) + 2 * s ** 4;
    const element = (dx, dy, c, dc, a, da) => (s, v) => { const k = 1 - .25 * s; return wingPoint(wingX(s) + dx * k, wingY(s) + dy * k, rad(a - da * s), c - dc * s, v, s * 95, .1, .1); };
    const E = [element(0, 0, 27, 4, 4, 1), element(20, 4.2, 20, 4, 13, 4), element(34, 9.6, 17, 5, 21, 8), element(46.5, 16.4, 14, 5, 29, 14)];
    surface('car', { crease: 50 }, s => s.grid((u, v) => { const q = u * 2 - 1, p = E[0](abs(q), v); return q < 0 ? flipZ(p) : p; }, 48, 20, [12, 36]));
    E.slice(1).forEach((f, i) => surface('car', { crease: 50, mirror: true, mat: i === 2 ? 1 : i ? 2 : 0 }, s => {
      const h = (u, v) => f(lerp(.13 + i * .015, 1, u), v);
      s.grid(h, 24, 20, [8, 17]); s.fan(ring(h, 0, 20));
    }));
    const wingTop = (u, v) => { const p = E[0](u, lerp(.06, .42, v)); return [p[0], p[1] + .2, p[2]]; };
    letter('car', wingTop, .62, .42, 'GITHUB ACTIONS', 6, 1, 1, { mirror: true });
    letter('car', (u, v) => { const p = E[3](u, lerp(.04, .46, v)); return [p[0] - .1, p[1] + .2, p[2]]; }, .58, .5, 'FAISS', 7, 1, 1, { mirror: true });
    const curl = (o) => (x, y) => 95 + o + 3.5 * clamp((y - 14) / 18, 0, 1) ** 2;
    plate('car', [[8, 5], [30, 4], [60, 4], [66, 8], [66, 17], [62, 26], [54, 31.5], [44, 32], [34, 27], [22, 17], [11, 10]], curl(0), curl(1.1), { mat: 1 });
    plate('car', [[12, 3.6], [64, 3.6], [66, 5], [10, 5]], 88, 99);
    letter('car', (u, v) => [lerp(20, 66, u), lerp(32, 4, v), curl(1.9)(0, lerp(32, 4, v))], .6, .58, '10', 9, 1, 1, { mirror: true });
    for (const z of [28, 52, 74]) stroke('car', curve(t => { const s = z / 95; return t < .5 ? E[1](s, .3 - t * .3) : E[2](s, .44 - (t - .5) * .4); }, 8), 1, true);

    // ── Halo: a flat horseshoe, highest at the front pillar and falling to the shoulders.
    // Rows: step, x, y, z, half width, half thickness
    const HOOP = [[0, 238, 96.6, 0, 4.6, 1.9], [1, 239.8, 96.7, 9.5, 4.4, 1.9], [2, 247.5, 96, 18, 4, 1.9], [3, 259, 93.8, 24, 3.7, 1.9], [4, 273, 90.2, 26.6, 3.4, 1.9], [5, 287, 86, 26.4, 3.1, 1.9], [6, 300, 80.6, 24.2, 2.9, 2.1], [7, 324, 62, 18, 3.6, 2.8]];
    // q: angle round the section, 0 outer edge, 90 degrees on top
    const hoop = (u, q, o = 0) => {
      const [, x, y, z, a, b] = spline(HOOP, u * 7), n = spline(HOOP, min(7, u * 7 + .05)), m = spline(HOOP, max(0, u * 7 - .05));
      const d = u < .001 ? [0, 0, 1] : norm([n[1] - m[1], n[2] - m[2], n[3] - m[3]]), s = norm([-d[2], 0, d[0]]), t = cross(s, d);
      const c = cos(q), e = sin(q), w = (a + o) * sign(c) * abs(c) ** .85, h = (b + o) * sign(e) * abs(e) ** .85;
      return [x + s[0] * w + t[0] * h, y + s[1] * w + t[1] * h, z + s[2] * w + t[2] * h];
    };
    surface('car', { crease: 60, mat: 2 }, s => { const f = (u, v) => { const k = u * 2 - 1; return k < 0 ? flipZ(hoop(-k, v * 2 * PI)) : hoop(k, v * 2 * PI); }; s.grid(f, 88, 20); s.fan(ring(f, 0, 20)); s.fan(ring(f, 1, 20)); });
    // Pillar: a thin blade that arches back and spreads into the hoop. Rows: step, x, y, half width, half chord
    const PILLAR = [[0, 211, 64.5, 3.4, 7.5], [1, 216, 71, 1.7, 4.6], [2, 222.5, 80, 1.5, 3.7], [3, 229.5, 88.5, 2, 3.1], [4, 235, 93.7, 4.2, 2.4], [5, 241, 96.4, 8.5, 1.7]];
    surface('car', { crease: 60, mat: 2 }, s => s.grid((u, v) => {
      const [, x, y, w, k] = spline(PILLAR, u * 5), n = spline(PILLAR, min(5, u * 5 + .05)), m = spline(PILLAR, max(0, u * 5 - .05));
      const d = norm([n[1] - m[1], n[2] - m[2], 0]), q = v * 2 * PI;
      return [x - d[1] * cos(q) * k, y + d[0] * cos(q) * k, sin(q) * w];
    }, 24, 20));
    for (const q of [50, 128]) stroke('car', curve(t => hoop(lerp(.1, .96, t), rad(q), .1), 30), 1, true);

    // ── Driver
    ball('car', [283, 55, 0], [15, 12, 22], { tone: .25 }, 26, 14);
    tube('car', [[279, 60, 17], [262, 55, 22], [250, 54, 20], [239, 60, 12.5]], [4.4, 4.4], { mirror: true, tone: .25, crease: 70 }, 12, 16);
    ball('car', [238, 60.5, 12], [4, 4.6, 3.6], { mirror: true, tone: .5 }, 14, 10);
    surface('car', { crease: 40, tone: .3 }, s => { const f = shell([[234, 12.5, 66, 54, 4], [237, 13, 66.5, 53.5, 4]]); s.grid(f, 1, 32); s.fan(ring(f, 0, 32)); s.fan(ring(f, 1, 32)); });
    stroke('car', [[237.4, 64.5, -5], [237.4, 64.5, 5], [237.4, 59, 5], [237.4, 59, -5], [237.4, 64.5, -5]]);
    // Shoulder belts and head restraint
    for (const o of [5, 9.5]) stroke('car', curve(t => { const z = lerp(o, o + 4, t), x = lerp(270, 291, t), k = 1 - ((x - 283) / 15) ** 2 - (z / 22) ** 2; return [x, 55 + 12 * sqrt(max(.02, k)) + .3, z]; }, 10), 2, true);
    surface('car', { crease: 40, tone: .15 }, s => { const f = shell([[288, 19, 82, 60, 5], [292, 21, 90, 60, 5], [303, 17, 93, 60, 5]]); s.grid(f, 6, 40, [2]); s.fan(ring(f, 0, 40)); });

    // Helmet, from real side profiles: sloping face, upright chin bar, flat base, spoiler at the back.
    // Rows: height, reach to the front, reach to the back, half width
    const HC = [270, 78.2, 0], SHELL = [[-12.2, 13.7, 8.8, 9.7], [-11.2, 14.6, 9.8, 10.5], [-6.6, 15, 12.4, 11.7], [-3.4, 14.4, 13.8, 12.1], [0, 13.2, 14.4, 12.4], [3.7, 11.9, 13.9, 12.3]];
    const helm = (lon, y, o = 0) => {
      let [, F, B, W] = spline(SHELL, min(y, 3.7));
      if (y > 3.7) { const q = min(1, (y - 3.7) / 8.6), k = sqrt(1 - q * q); F = (F - .32 * (y - 3.7)) * k; B = (B - .13 * (y - 3.7)) * k; W = (W - .1 * (y - 3.7)) * k; }
      const a = cos(lon), b = sin(lon), up = max(0, (y - 2) / 10.3) ** 2;
      const f = (a > 0 ? F : B) * sign(a) * abs(a) ** .93, z = W * sign(b) * abs(b) ** .93;
      return [HC[0] - f - a * o * (1 - up * .8), HC[1] + y + up * o, z + b * o * (1 - up * .8)];
    };
    const deg = (l, y, o = .12) => helm(rad(l), y, o);
    surface('car', { tone: .2, crease: 60, mat: 1 }, s => { const f = (u, v) => helm((v * 2 - 1) * PI, u < .16 ? lerp(-12.2, -11.2, u / .16) : -11.2 + 23.5 * sin((u - .16) / .84 * PI / 2)); s.grid(f, 38, 56); s.fan(ring(f, 0, 56)); });
    // Visor: deep at the front, narrowing to its hinge by the ear
    const EAR = 98, slit = l => { const e = clamp((abs(l) - 48) / (EAR - 48), 0, 1), m = e * e * (3 - 2 * e), k = sqrt(max(0, 1 - max(0, (e - .8) / .2) ** 2)); return [lerp(lerp(-4.1, -2, m), .2, 1 - k), lerp(lerp(4.5, 2.6, m), .2, 1 - k)]; };
    const pane = (edge, a, b, o, opt) => surface('car', { crease: 70, ...opt }, s => s.grid((u, v) => { const l = lerp(-edge, edge, u), [lo, hi] = slit(l); return deg(l, lerp(lerp(lo, hi, a), lerp(lo, hi, b), v), o); }, 64, 8));
    pane(EAR, 0, 1, .55, { mat: 2, kind: 3 });
    pane(66, .68, 1, .72, { tone: -.4, kind: 3 });
    letter('car', (u, v) => { const l = lerp(-66, 66, u), [lo, hi] = slit(l); return deg(l, lerp(hi, lerp(lo, hi, .68), v), .85); }, .5, .5, 'SIDDESH', 2.2, 1, 1);
    // Glass reflections, hinge, chin vents, base trim, strap post
    for (const [l, w] of [[-47, 10], [-40, 12], [34, -9], [40, -8]]) stroke('car', curve(t => { const q = l + w * t, [lo, hi] = slit(q); return deg(q, lerp(lo, hi, lerp(.06, .64, t)), .62); }, 8), 1);
    const disc = (l, y, w, o, kind) => stroke('car', curve(t => deg(l + cos(t * 2 * PI) * w * 4.4, y + sin(t * 2 * PI) * w, o), 20), kind, true);
    disc(86, .3, 1.35, .75, 0); disc(86, .3, .6, .75, 0); disc(122, -7, 1.5, .3, 0); disc(122, -7, .7, .3, 2);
    for (const y of [-6.6, -7.7, -8.8]) stroke('car', curve(t => deg(lerp(-15, 15, t), y), 12), 0);
    for (const l of [24, 34]) stroke('car', [deg(l, -6.2), deg(l + 9, -6.2), deg(l + 7, -8.8), deg(l + 1, -8.8), deg(l, -6.2)], 0, true);
    stroke('car', curve(t => deg(lerp(-180, 180, t), -11), 60), 1);
    stroke('car', curve(t => deg(lerp(-104, 104, t), -4.9 + 2.2 * clamp((abs(t * 2 - 1) - .45) / .55, 0, 1)), 50), 1);
    // Rear spoiler
    surface('car', { crease: 40, mat: 2 }, s => {
      const f = (u, v) => { const l = lerp(130, 230, u), k = sin(u * PI) ** .5; return v < .8 ? deg(l, lerp(1.5, 8.2, v / .8), .1 + 2.8 * k * (v / .8) ** 2) : deg(l, lerp(8.2, 9.6, (v - .8) / .2), lerp(.1 + 2.8 * k, .05, (v - .8) / .2)); };
      s.grid(f, 28, 10);
    });
    // Livery: twin stripes over the crown, two lines sweeping back from the chin
    const over = (z, t) => { let a = 9, b = 12.3; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (helm(PI / 2, m)[2] > z) a = m; else b = m; } const y = a - 7 * abs(t) ** 1.7, W = abs(helm(PI / 2, y)[2]) || 1, l = Math.asin(min(1, (z / W) ** 1.07)); return helm(t > 0 ? l : PI - l, y, .12); };
    for (const z of [1.5, 3.1]) stroke('car', curve(t => over(z, lerp(.96, -.6, t)), 40), 2, true);
    stroke('car', curve(t => deg(lerp(40, 172, t), -9.6 + 11 * t * t), 30), 2, true);
    stroke('car', curve(t => deg(lerp(46, 172, t), -10.4 + 10 * t * t), 30), 2, true);
    letter('car', (u, v) => deg(lerp(80, 170, u), lerp(10, -6, v), .2), .42, .42, '10', 5.6, 1, 1, { mirror: true });

    // ── Mirrors
    surface('car', { mirror: true, crease: 40, tone: .1, mat: 2 }, s => { const f = shell([[238, 7, 79, 73, 4], [242, 10, 80.5, 72.5, 4], [250, 10, 80, 73, 4]], () => 46); s.grid(f, 6, 28); s.fan(ring(f, 0, 28)); s.fan(ring(f, 1, 28)); });
    tube('car', [[247, 73, 46], [250, 66, 34]], [.35, 1.2], { mirror: true }, 8);
    tube('car', [[247, 76, 38], [252, 68, 33]], [.35, 1], { mirror: true }, 8);

    // ── Suspension
    const arm = (a, b, w = 2.2) => tube('car', [a, b], [w, .8], { mirror: true }, 8);
    arm([88, 47, 15], [103, 50, 70]); arm([140, 55, 22], [107, 50, 70]);
    arm([84, 26, 14], [103, 22, 70]); arm([138, 32, 22], [107, 22, 70]);
    arm([128, 56, 20], [106, 25, 68], 1.6); arm([92, 38, 16], [94, 36, 70], 1.3);
    arm([420, 48, 12], [462, 52, 62]); arm([492, 46, 8], [468, 52, 62]);
    arm([415, 22, 16], [462, 20, 62]); arm([498, 24, 8], [468, 20, 62]);
    arm([432, 26, 14], [464, 48, 62], 1.6); tube('car', [[465, 36, 10], [465, 36, 62]], 2.6, { mirror: true }, 12);

    // ── Wheels
    function wheel(group, x, z, w) {
      const R = 36, prof = [[-.8, 24], [-.97, 26.5], [-1, 30.5], [-.94, 34], [-.8, 35.6], [-.5, 36], [0, 36], [.5, 36], [.8, 35.6], [.94, 34], [1, 30.5], [.97, 26.5], [.8, 24]];
      const at = (r, a, off) => [x + r * cos(a), R + r * sin(a), z + off];
      const P = prof.map((p, i) => [i, p[0] * w, p[1]]);
      surface(group, { mirror: true, crease: 60, tone: -.35 }, s => s.grid((u, v) => { const [, o, r] = spline(P, v * 12); return at(r, u * 2 * PI, o); }, 60, 24, [], [4, 6, 10, 12, 14, 18, 20]));
      const D = [[0, .8 * w, 24], [1, .86 * w, 22.8], [2, .82 * w, 21.5], [3, .62 * w, 16], [4, .55 * w, 8], [5, .74 * w, 6.4], [6, .78 * w, 4]];
      for (const m of [1, -1]) surface(group, { mirror: true, crease: 34, tone: .12 }, s => { const f = (u, v) => { const [, o, r] = spline(D, v * 6); return at(r, u * 2 * PI, o * m); }; s.grid(f, 48, 12, [], [2, 4]); s.fan(curve(t => f(t, 1), 48).slice(0, -1)); });
      glow(group, curve(t => at(9.6, t * 2 * PI, .62 * w), 40), true);
      for (let i = 0; i < 10; i++) for (const e of [0, .2]) stroke(group, curve(t => { const [, o, r] = spline(D, lerp(4.2, 2, t)); return at(r, i * PI / 5 + e + t * .28 - e * t * .3, o + .25); }, 6), e ? 1 : 0, true);
      stroke(group, curve(t => at(2.4, round(t * 6) * PI / 3, .8 * w), 6), 3, true);
      for (const a of [.35, .35 + PI]) stroke(group, curve(t => at(34, a + t * 2.1, w * .955), 30), 2, true);
      for (const [a, t] of [[-.9, 'PYTHON'], [-.9 + PI, 'CLOUD']]) letter(group, (u, v) => at(lerp(33.4, 26.4, v), u * 2 * PI, w * 1.012), -a / (2 * PI) + .5, .5, t, 5, -1, 1, { mirror: true });
      surface('car', { mirror: true, crease: 40 }, s => { const f = (u, v) => at(21, v * 2 * PI, lerp(-w - 7, -w * .7, u)); s.grid(f, 1, 40); s.fan(ring(f, 0, 40)); });
    }
    wheel('front', 105, 84, 15.5);
    wheel('rear', 465, 80, 19.5);

    // ── Tail: crash structure, light, exhaust
    surface('car', { crease: 40 }, s => { const f = shell([[500, 9, 42, 26, 4], [530, 6, 40, 29, 4], [542, 5, 39, 30, 4]]); s.grid(f, 8, 32, [4]); s.fan(ring(f, 1, 32)); });
    plate('car', [[542.2, 31], [543.4, 31], [543.4, 38], [542.2, 38]], -3, 3, { mirror: false, tone: .8 });
    glow('car', [[543.8, 31.6, -2.4], [543.8, 37.4, -2.4], [543.8, 37.4, 2.4], [543.8, 31.6, 2.4], [543.8, 31.6, -2.4]]);
    tube('car', [[498, 47, 0], [520, 49, 0]], 5, {}, 24);
    surface('car', { tone: -1 }, s => s.fan(curve(t => [520.2, 49 + 4 * sin(t * 2 * PI), 4 * cos(t * 2 * PI)], 24).slice(0, -1)));

    // ── Rear wing
    const beam = (x, y, c, a) => surface('car', { crease: 50 }, s => s.grid((u, v) => wingPoint(x, y, rad(a), c, v, lerp(-48, 48, u)), 12, 18));
    beam(508, 52, 17, 14); beam(520, 58, 12, 28);
    const main = (u, v) => wingPoint(495, 77.5, rad(9), 33, v, lerp(-47.6, 47.6, u), .11, .1);
    surface('car', { crease: 50, tone: .1 }, s => s.grid(main, 16, 26, [4, 12]));
    const side = [[486, 72], [488, 92], [492, 99], [499, 102], [547, 102], [552, 99], [552, 74], [549, 62], [540, 53], [528, 48], [518, 40], [508, 41], [505, 52], [494, 60]];
    plate('car', side, 47.6, 49, { mat: 1 });
    for (let i = 0; i < 4; i++) stroke('car', [[505, 95 - i * 2.6, 49.2], [540 - i * 3, 95 - i * 2.6, 49.2]], 1, true);
    letter('car', (u, v) => [lerp(486, 552, u), lerp(102, 40, v), 49.2], .5, .42, 'AWS', 11, 1, 1, { mirror: true });
    plate('car', [[500, 44], [512, 44], [508, 62], [503, 80], [506, 90], [517, 92], [517, 95], [502, 95], [497, 84], [499, 62]], -1, 1, { mirror: false });
    surface('car', { crease: 40, tone: .3 }, s => { const f = shell([[504, 1.6, 97, 93, 2.6], [510, 2.6, 98.5, 92, 3], [522, 2.4, 98.5, 93.5, 3], [527, 1.4, 98, 95, 2.6]]); s.grid(f, 8, 20); s.fan(ring(f, 0, 20)); s.fan(ring(f, 1, 20)); });

    // The DRS flap is built level; the renderer turns it about its rear edge
    const flap = (u, v) => wingPoint(525, 98, 0, 22, v, lerp(-47.3, 47.3, u), .1, .07);
    surface('flap', { crease: 50, tone: .3, kind: 3, mat: 1 }, s => { s.grid(flap, 20, 26, [5, 15]); s.fan(ring(flap, 0, 26)); s.fan(ring(flap, 1, 26)); });
    letter('flap', (u, v) => { const p = flap(u, lerp(.94, .56, v)); return [p[0], p[1] - .15, p[2]]; }, .5, .42, 'SIDDESH PATIL', 9.5, -1, 1);

    for (const k of GROUPS) {
      const out = [];
      for (const { w, at } of g[k].decals) {
        const nx = min(24, max(4, round(w.aspect * 4))), ny = 5, [u0, v0, u1, v1] = w.uv;
        const q = (i, j) => { const s = i / nx, t = j / ny; return [...(w.o.flip ? at(1 - s, 1 - t) : at(s, t)), lerp(u0, u1, s), lerp(v0, v1, t)]; };
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push(...q(i, j), ...q(i + 1, j), ...q(i + 1, j + 1), ...q(i, j), ...q(i + 1, j + 1), ...q(i, j + 1));
      }
      for (const n of ['faces', 'tris', 'lines']) g[k][n] = new Float32Array(g[k][n]);
      g[k].decals = new Float32Array(out);
    }
    return g;
  }

  // ── LETTERING TEXTURE ────────────────────────────────────────
  const WORDS = ['10', 'SIDDESH', 'SIDDESH PATIL', 'AWS', 'FASTAPI', 'PYTHON', 'DOCKER', 'TERRAFORM', 'GITHUB ACTIONS', 'FAISS', 'CLOUD'];
  function atlas() {
    const cv = document.createElement('canvas'), cx = cv.getContext('2d'), table = {}, line = 150;
    cv.width = 2048; cv.height = 1024;
    let x = 8, y = 8;
    for (const text of WORDS) {
      cx.font = 'italic 900 150px Anybody, Impact, sans-serif';
      const w = Math.ceil(cx.measureText(text).width) + 24;
      if (x + w > cv.width - 8) { x = 8; y += line + 16; }
      cx.fillStyle = '#fff'; cx.fillText(text, x + 8, y + line - 22);
      table[text] = { uv: [x / cv.width, (y + 10) / cv.height, (x + w) / cv.width, (y + line - 8) / cv.height], aspect: w / (line - 18) };
      x += w + 16;
    }
    return { cv, table };
  }
  // Shapes are worked out in a background thread so the page never freezes
  async function load() {
    await Promise.race([document.fonts.load('italic 900 100px Anybody'), new Promise(ok => setTimeout(ok, 2500))]).catch(() => {});
    const { cv, table } = atlas();
    const groups = await new Promise((ok, fail) => {
      const src = `const car = (${raceCar})(); onmessage = e => { const g = car.build(e.data); postMessage(g, Object.values(g).flatMap(k => Object.values(k).map(a => a.buffer))); };`;
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      w.onmessage = e => { ok(e.data); w.terminate(); };
      w.onerror = fail;
      w.postMessage(table);
    }).catch(() => build(table));
    model = { groups, atlas: cv };
  }

  // ── RENDERER ─────────────────────────────────────────────────
  const HEAD = `#version 300 es
  precision highp float;
  uniform mat4 M; uniform vec3 eye; uniform vec2 piv, rot, screen; uniform float shift, scale, fog, alpha;
  vec3 place(vec3 p){ vec2 q = p.xy - piv; return vec3(piv.x + q.x*rot.x - q.y*rot.y + shift, piv.y + q.x*rot.y + q.y*rot.x, p.z); }
  vec3 turn(vec3 n){ return vec3(n.x*rot.x - n.y*rot.y, n.x*rot.y + n.y*rot.x, n.z); }
  float haze(vec3 p){ return 1. - smoothstep(fog*.45, fog, distance(p, eye)); }`;
  // Turns a 3D segment into a crisp line of constant thickness on screen
  const LINE = `
  out float side; out vec4 tint; flat out float half_;
  void segment(vec3 a, vec3 b, float px, vec4 c, float cap){
    float f = haze(mix(a, b, .5));
    a += (eye - a) * min(.003, .45 / distance(a, eye)); b += (eye - b) * min(.003, .45 / distance(b, eye));
    vec4 A = M * vec4(a, 1.), B = M * vec4(b, 1.);
    const float N = 1.5;
    if ((A.w < N && B.w < N) || f <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
    if (A.w < N) A = mix(A, B, (N - A.w) / (B.w - A.w));
    if (B.w < N) B = mix(B, A, (N - B.w) / (A.w - B.w));
    vec2 d = (B.xy / B.w - A.xy / A.w) * screen; float l = length(d); d = l > 1e-4 ? d / l : vec2(1., 0.);
    float w = px * scale * .5 + 1.;
    vec4 P = (gl_VertexID & 1) == 0 ? A : B;
    float along = (gl_VertexID & 1) == 0 ? -1. : 1.; side = ((gl_VertexID & 2) == 0 ? -1. : 1.) * w;
    P.xy += (vec2(-d.y, d.x) * side + d * along * cap * scale * .4) / screen * 2. * P.w * .5;
    gl_Position = P; half_ = w - 1.; tint = vec4(c.rgb, c.a * f * alpha);
  }`;
  const LINE_FS = `#version 300 es
  precision highp float; in float side; in vec4 tint; flat in float half_; out vec4 o;
  void main(){ o = vec4(tint.rgb, tint.a * clamp(half_ + .5 - abs(side), 0., 1.)); }`;
  const SHADERS = {
    face: [HEAD + `
      layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float t;
      out vec3 vn, vp; out float tone, f; flat out float mat;
      void main(){ vp = place(p); vn = turn(n); mat = floor((t + 2.) / 4.); tone = t - mat * 4.; f = haze(vp); gl_Position = M * vec4(vp, 1.); }`,
      `#version 300 es
      precision highp float; in vec3 vn, vp; in float tone, f; flat in float mat; uniform vec3 eye, back, body, lit, ink; uniform float went; out vec4 o;
      void main(){
        vec3 v = normalize(eye - vp), n = normalize(vn); n *= sign(dot(n, v) + 1e-6);
        float key = max(0., dot(n, normalize(vec3(-.45, .75, .5))));
        // A dark studio for the bodywork to reflect: one long soft light, a faint sky, and track lights sliding past
        vec3 q = reflect(-v, n);
        float lamp = exp(-pow((q.y - .45) / .15, 2.)), sky = smoothstep(-.15, 1., q.y);
        float pass = pow(.5 + .5 * cos(6.28319 * (vp.x + q.x * 420. - went) / 5600.), 14.) * smoothstep(-.1, .7, q.y);
        float env = .05 + .3 * sky + .75 * lamp + .8 * pass, fres = .07 + .93 * pow(1. - max(0., dot(n, v)), 4.), void_ = clamp(-tone, 0., 1.);
        vec3 c;
        if (mat > 1.5) c = vec3(1., .69, .27) * (env + .05 + .12 * key) + vec3(.25) * lamp * lamp;                   // gold
        else if (mat > .5) c = mix(vec3(.045, 0., .003), vec3(.6, .012, .022), clamp(pow(key, 1.4) * .75 + tone * .2, 0., 1.)) + vec3(1., .42, .36) * env * fres * .9;   // red lacquer
        else c = mix(body, lit, clamp(key * .3 + tone * .25, 0., 1.)) + ink * env * fres * .6;                      // black
        c = mix(c, back, void_ * .8);
        o = vec4(mix(back, c, f), 1.);
      }`],
    line: [HEAD + LINE + `
      layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in float k;
      uniform vec3 ink, red;
      const vec3 blue = vec3(.55, .88, 1.);
      void main(){
        if (k > 3.5) { segment(place(a), place(b), k > 5.5 ? 15. : k > 4.5 ? 7. : 2.4, vec4(k > 4.5 ? blue * vec3(.6, .95, 1.) : mix(blue, vec3(1.), .5), k > 5.5 ? .1 : k > 4.5 ? .24 : 1.), 0.); return; }
        float px = k > 2.5 ? 1.8 : k > 1.5 ? 1.8 : k > .5 ? .75 : 1.2;
        segment(place(a), place(b), px, vec4(k > 1.5 && k < 2.5 ? red : ink, k > .5 && k < 1.5 ? .34 : .86), k > .5 && k < 1.5 ? 0. : 1.);
      }`, LINE_FS],
    // Outlines of rounded shapes: where the surface turns away from the viewer
    rim: [HEAD + LINE + `
      layout(location=0) in vec3 p0; layout(location=1) in vec3 p1; layout(location=2) in vec3 p2;
      layout(location=3) in vec3 n0; layout(location=4) in vec3 n1; layout(location=5) in vec3 n2;
      uniform vec3 ink;
      void main(){
        vec3 a = place(p0), b = place(p1), c = place(p2);
        float x = dot(turn(n0), eye - a), y = dot(turn(n1), eye - b), z = dot(turn(n2), eye - c);
        if ((x > 0.) == (y > 0.) && (y > 0.) == (z > 0.)) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec3 q, r;
        if ((x > 0.) != (y > 0.) && (y > 0.) != (z > 0.)) { q = mix(a, b, x / (x - y)); r = mix(b, c, y / (y - z)); }
        else if ((x > 0.) != (y > 0.)) { q = mix(a, b, x / (x - y)); r = mix(a, c, x / (x - z)); }
        else { q = mix(b, c, y / (y - z)); r = mix(a, c, x / (x - z)); }
        segment(q, r, 1.7, vec4(ink, 1.), 1.);
      }`, LINE_FS],
    text: [HEAD + `
      layout(location=0) in vec3 p; layout(location=1) in vec2 t; out vec2 uv; out float f;
      void main(){ vec3 q = place(p); f = haze(q) * alpha; q += (eye - q) * min(.004, .5 / distance(q, eye)); uv = t; gl_Position = M * vec4(q, 1.); }`,
      `#version 300 es
      precision highp float; in vec2 uv; in float f; uniform sampler2D tex; uniform vec3 ink; out vec4 o;
      void main(){ o = vec4(ink, texture(tex, uv).a * f * .92); }`],
    paper: [`#version 300 es
      void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., .9999, 1.); }`,
      `#version 300 es
      precision highp float; uniform vec3 back, ink; uniform vec2 screen; out vec4 o;
      void main(){
        // Pitch black, with a trace of light low behind the car
        vec2 c = gl_FragCoord.xy / screen - vec2(.5, .56);
        float g = exp(-dot(c * vec2(1.5, 2.6), c * vec2(1.5, 2.6)) * 2.2);
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5;
        o = vec4(back + ink * g * .03 + n * .004, 1.);
      }`],
    // Race track: everything is a function of distance travelled, blurred by speed
    road: [`#version 300 es
      uniform mat4 M; out vec2 g;
      void main(){ g = vec2(mix(-6000., 6000., float(gl_VertexID & 1)), mix(-1800., 1800., float(gl_VertexID >> 1))); gl_Position = M * vec4(g.x, 0., g.y, 1.); }`,
      `#version 300 es
      precision highp float; in vec2 g; uniform vec3 eye, back, ink, red; uniform float went, blur, shift; out vec4 o;
      float area(float x, float d){ return floor(x) * d + min(fract(x), d); }
      float dash(float x, float period, float d, float w){ w = max(w, .5) / period; x /= period; return clamp((area(x + w * .5, d) - area(x - w * .5, d)) / w, 0., 1.); }
      float strip(float z, float a, float b, float w){ return clamp((z - a) / w + .5, 0., 1.) * clamp((b - z) / w + .5, 0., 1.); }
      float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float x = g.x - went, z = abs(g.y), wx = fwidth(g.x) + blur, wz = max(fwidth(g.y), .01);
        float far = distance(vec3(g.x, 0., g.y), eye);
        vec3 c = back + ink * .03;
        // Asphalt grain, stretched along the direction of travel, and worn tyre lines
        float grain = noise(vec2(x / 420., g.y / 1.7)) * .6 + noise(vec2(x / 1300., g.y / 5.)) * .4;
        c += ink * (grain - .5) * .075 * clamp(1.6 / wz, 0., 1.) * step(z, 520.);
        c *= 1. - .32 * exp(-pow((z - 82.) / 17., 2.));
        // Lights over the track sweep past as soft bands
        c += ink * .07 * dash(x, 5600., .16, wx + 700.) * step(z, 514.);
        // Lane dashes, edge line, kerb, and marks on the run-off
        c = mix(c, ink, strip(z, 150., 159., wz) * dash(x, 1750., .4, wx) * .7);
        c = mix(c, ink, strip(z, 500., 514., wz) * .8);
        float k = dash(x, 875., .5, wx);
        c = mix(c, mix(ink * .8, vec3(.62, .03, .04), k), strip(z, 514., 590., wz) * .85);
        c = mix(c, back, smoothstep(590., 600., z) * .75);
        c = mix(c, ink, step(600., z) * dash(x, 1750., .02, wx) * .5);
        // Shadow under the car
        vec2 q = vec2(max(abs(g.x - shift - 285.) - 235., 0.), max(z - 62., 0.));
        c *= 1. - .8 * exp(-dot(q, q) / 900.);
        o = vec4(c, (1. - smoothstep(700., 3600., far)) * (1. - smoothstep(700., 1700., z)));
      }`],
    // Lights along the barriers, stretched into streaks by speed
    wall: [`#version 300 es
      uniform mat4 M; out vec3 g;
      void main(){ int i = gl_VertexID % 6, k = i == 0 ? 0 : i == 1 || i == 3 ? 1 : i == 2 || i == 4 ? 2 : 3; g = vec3(k % 2 == 0 ? -6000. : 6000., k > 1 ? 230. : 0., gl_VertexID < 6 ? 640. : -640.); gl_Position = M * vec4(g, 1.); }`,
      `#version 300 es
      precision highp float; in vec3 g; uniform vec3 eye, ink, red; uniform float went, blur, lights; out vec4 o;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      void main(){
        float row = floor(g.y / 23.), x = g.x - went + hash(vec2(row, sign(g.z) + 3.)) * 2800., cell = mod(floor(x / 2800.), 30.);
        float a = hash(vec2(cell, row * 7. + sign(g.z))), b = hash(vec2(cell + 41., row)), len = mix(420., 1500., b);
        float t = mod(x, 2800.) - a * (2800. - len), s = smoothstep(0., len * .25, t) * (1. - smoothstep(len * .8, len, t));
        float wy = fwidth(g.y), y = abs(mod(g.y, 23.) - 11.5), line = clamp((1.1 + wy * .5 - y) / wy, 0., 1.) * min(1., 2.2 / wy);
        float far = distance(g, eye);
        float k = s * line * step(.35, a) * (1. - smoothstep(1200., 5200., far)) * (1. - smoothstep(250., 520., eye.z * sign(g.z))) * min(1., blur / 60.);
        o = vec4(b > .8 ? vec3(.5, .85, 1.) : b > .45 ? red : ink, k * .5 * lights);
      }`],
    slot: [HEAD + ` uniform vec4 box; void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = M * vec4(528.2, mix(box.x, box.y, q.y), mix(-box.z, box.z, q.x), 1.); }`,
      `#version 300 es
      precision highp float; uniform vec3 glow; out vec4 o; void main(){ o = vec4(glow, 1.); }`],
  };

  const HINGE = [547, 98];
  const FLAP = { closed: 40, open: 5 };
  const flapAngle = open => rad(lerp(FLAP.closed, FLAP.open, open));
  // The open slot between the main plane and the flap, seen from behind
  const slotTop = open => HINGE[1] - 22 * sin(flapAngle(open)) - .4;
  const SLOT = { x: 528.2, bottom: 83.4, half: 47 };
  const hex = s => { const v = parseInt(s.slice(1), 16); return [(v >> 16) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };

  // Camera matrix. ax, ay: where the target lands on screen (0..1); fov is vertical, in degrees.
  function camera({ eye, at, fov, ax = .5, ay = .5 }, w, h) {
    const f = norm(sub(at, eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), k = 1 / Math.tan(rad(fov) / 2), asp = w / h;
    const n = 2, fr = 5000, sx = ax * 2 - 1, sy = 1 - ay * 2;
    const rowX = [...r, -dot(r, eye)].map(v => v * k / asp), rowY = [...u, -dot(u, eye)].map(v => v * k), rowF = [...f, -dot(f, eye)];
    const m = new Float32Array(16), c = (fr + n) / (fr - n), d = -2 * fr * n / (fr - n);
    for (let i = 0; i < 4; i++) {
      m[i * 4] = rowX[i] + sx * rowF[i]; m[i * 4 + 1] = rowY[i] + sy * rowF[i];
      m[i * 4 + 2] = c * rowF[i] + (i === 3 ? d : 0); m[i * 4 + 3] = rowF[i];
    }
    return m;
  }

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const progs = {};
    for (const k in SHADERS) {
      const pr = gl.createProgram();
      SHADERS[k].forEach((src, i) => { const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); });
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn(k, gl.getProgramInfoLog(pr), ...gl.getAttachedShaders(pr).map(s => gl.getShaderInfoLog(s))); return null; }
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(pr, i).name; u[n] = gl.getUniformLocation(pr, n); }
      progs[k] = { pr, u };
    }
    const vao = (data, sizes, each) => {
      const v = gl.createVertexArray(), stride = sizes.reduce((a, b) => a + b);
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      let o = 0;
      sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride * 4, o * 4); if (each) gl.vertexAttribDivisor(i, 1); o += s; });
      return { v, n: data.length / stride };
    };
    const parts = {};
    for (const k of GROUPS) {
      const m = model.groups[k];
      parts[k] = { face: vao(m.faces, [3, 3, 1]), line: vao(m.lines, [3, 3, 1], true), rim: vao(m.tris, [3, 3, 3, 3, 3, 3], true), text: vao(m.decals, [3, 2]) };
    }
    const none = gl.createVertexArray();
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, model.atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameteri(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.polygonOffset(1, 1);

    /* o: cam, C colours, shift (car position), roll (wheels), open (flap 0..1),
       went (distance driven), blur (cm per frame), spin (wheel turn per frame), lights (barrier streaks 0..1), fog (distance), slot (colour or null), weight (line thickness) */
    return function draw(o) {
      const w = canvas.width, h = canvas.height, M = camera(o.cam, w, h), C = o.C;
      gl.viewport(0, 0, w, h);
      gl.depthMask(true); gl.disable(gl.BLEND);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const use = (k, set = {}) => {
        const { pr, u } = progs[k];
        gl.useProgram(pr);
        if (u.M) gl.uniformMatrix4fv(u.M, false, M);
        if (u.eye) gl.uniform3fv(u.eye, o.cam.eye);
        if (u.screen) gl.uniform2f(u.screen, w, h);
        if (u.scale) gl.uniform1f(u.scale, o.dpr * (o.weight || 1));
        if (u.fog) gl.uniform1f(u.fog, o.fog);
        if (u.went) gl.uniform1f(u.went, (o.went || 0) % 84000);
        if (u.blur) gl.uniform1f(u.blur, o.blur || 0);
        for (const c of ['back', 'body', 'lit', 'ink', 'red']) if (u[c]) gl.uniform3fv(u[c], C[c]);
        return u;
      };
      const wheel = k => k === 'front' || k === 'rear', shots = o.spin ? 6 : 1;
      const pose = (u, k, i = 0) => {
        const a = k === 'flap' ? flapAngle(o.open) : wheel(k) ? (o.roll || 0) + (o.spin || 0) * i / shots : 0;
        const p = k === 'flap' ? HINGE : k === 'front' ? [105, 36] : k === 'rear' ? [465, 36] : [0, 0];
        gl.uniform2f(u.piv, ...p); gl.uniform2f(u.rot, cos(a), sin(a));
        gl.uniform1f(u.shift, o.shift || 0);
        if (u.alpha) gl.uniform1f(u.alpha, wheel(k) && shots > 1 ? .26 : 1);
      };

      gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(none); use('paper'); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const road = use('road');
      gl.uniform1f(road.shift, o.shift || 0);
      gl.enable(gl.BLEND); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (o.blur) { gl.uniform1f(use('wall').lights, o.lights ?? 1); gl.drawArrays(gl.TRIANGLES, 0, 12); }
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      let u = use('face');
      for (const k of GROUPS) { const f = parts[k].face; if (!f.n) continue; pose(u, k); gl.bindVertexArray(f.v); gl.drawArrays(gl.TRIANGLES, 0, f.n); }
      if (o.slot) {
        u = use('slot'); gl.bindVertexArray(none);
        gl.uniform4f(u.box, SLOT.bottom, slotTop(o.open), SLOT.half, 0); gl.uniform3fv(u.glow, o.slot);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.enable(gl.BLEND); gl.depthMask(false);
      // Spinning wheels are drawn several times along their turn, like an open shutter
      u = use('text');
      for (const k of GROUPS) { const f = parts[k].text; if (!f.n) continue; gl.bindVertexArray(f.v); for (let i = 0; i < (wheel(k) ? shots : 1); i++) { pose(u, k, i); gl.drawArrays(gl.TRIANGLES, 0, f.n); } }
      for (const n of ['line', 'rim']) {
        u = use(n);
        for (const k of GROUPS) { const f = parts[k][n]; if (!f.n) continue; gl.bindVertexArray(f.v); for (let i = 0; i < (wheel(k) && n === 'line' ? shots : 1); i++) { pose(u, k, i); if (n === 'rim') gl.uniform1f(u.alpha, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.n); } }
      }
      // Screen position (0..1) of a point on the car, for the labels
      return p => { const q = [0, 1, 3].map(i => M[i] * p[0] + M[4 + i] * p[1] + M[8 + i] * p[2] + M[12 + i]); return [(q[0] / q[2] + 1) / 2, (1 - q[1] / q[2]) / 2, q[2]]; };
    };
  }
  const size = () => { const r = {}; for (const k of GROUPS) r[k] = { faces: model.groups[k].faces.length / 21, lines: model.groups[k].lines.length / 7 }; return r; };
  return { load, build, create, SLOT, spline, hex, clamp, lerp, rad, size };
}
window.RaceCar = raceCar();
