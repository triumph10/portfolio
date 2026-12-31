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
  // Line kinds: 0 edge, 1 fine panel line, 2 gold, 3 strong edge, 4 to 6 blue light (core, halo, wide halo), 10 + d construction line drawn at moment d
  // Materials (mat): 0 black, 1 satin graphite, 2 gold
  // inner: machinery that only shows in the blueprint. draft: construction lines.
  const GROUPS = ['car', 'front', 'rear', 'flap', 'inner', 'draft'], SOLID = GROUPS.slice(0, 4), WIDE = 512;
  let model = null;
  /* table: where each word sits in the lettering texture, from atlas(). R: size of a nano cell in cm.
     Every surface is unrolled flat and covered with a honeycomb. Each cell gets one place in a texture
     that holds its centre and its two edge directions in 3D, so the painted surface and the flying
     plates share exactly the same hexagons. */
  function build(table, R = 2.4) {
    const g = {};
    for (const k of GROUPS) g[k] = { faces: [], tris: [], lines: [], decals: [], plates: [] };
    const CW = R * sqrt(3), CH = R * 1.5, cells = new Map();
    let penX = 0, penY = 0, shelf = 0;
    function room(w, h) {                   // a free block in the cell texture, starting on an even row
      w = Math.ceil(w) + 3; h = Math.ceil(h) + 3; h += h & 1;
      if (penX + w > WIDE) { penX = 0; penY += shelf; shelf = 0; }
      const at = [penX + 1, penY + 1]; penX += w; shelf = max(shelf, h);
      at[1] += at[1] & 1;
      return at;
    }
    // Finds every honeycomb cell inside one triangle and stores its place in 3D
    function fillCells(group, P, Q, mat, tone, plate, votes) {
      const X = Q.map(q => q[0] * sqrt(3)), Y = Q.map(q => q[1] * 1.5);
      const x1 = X[1] - X[0], y1 = Y[1] - Y[0], x2 = X[2] - X[0], y2 = Y[2] - Y[0], det = x1 * y2 - x2 * y1;
      if (abs(det) < 1e-5) return;
      const a = sub(P[1], P[0]), b = sub(P[2], P[0]);
      const T = a.map((v, i) => (v * y2 - b[i] * y1) / det), B = a.map((v, i) => (b[i] * x1 - v * x2) / det);
      const out = votes ? 1 : 0;
      const put = (col, row, s, t, sure) => {
        const id = row * WIDE + col, old = cells.get(id);
        if (old && (old.sure || !sure)) return;
        cells.set(id, { group, sure, plate, C: P[0].map((v, i) => v + a[i] * s + b[i] * t), T, B, out, mat: mat + clamp(tone, -.9, .9) * .4 });
      };
      const lo = min(...Q.map(q => q[1])), hi = max(...Q.map(q => q[1])), l = min(...Q.map(q => q[0])), h = max(...Q.map(q => q[0]));
      for (let row = Math.ceil(lo); row <= hi; row++) {
        const odd = (row & 1) * .5;
        for (let col = Math.ceil(l - odd); col + odd <= h; col++) {
          const dx = (col + odd) * sqrt(3) - X[0], dy = row * 1.5 - Y[0], s = (dx * y2 - x2 * dy) / det, t = (x1 * dy - dx * y1) / det;
          if (s >= -1e-4 && t >= -1e-4 && s + t <= 1.0001) put(col, row, s, t, true);
        }
      }
      for (const [s, t] of [[0, 0], [1, 0], [0, 1], [.5, 0], [0, .5], [.5, .5], [.33, .33]]) {   // cells cut by an edge
        const x = Q[0][0] + (Q[1][0] - Q[0][0]) * s + (Q[2][0] - Q[0][0]) * t, y = Q[0][1] + (Q[1][1] - Q[0][1]) * s + (Q[2][1] - Q[0][1]) * t;
        const row = round(y); put(round(x - (row & 1) * .5), row, s, t, false);
      }
    }

    function surface(group, opts, make) {
      const { tone = 0, mat = 0, mirror = false, crease = 32, kind = 0, anchor = null, flow = null } = opts;
      const solid = SOLID.includes(group), blocks = [];
      const verts = [], faces = [], fine = new Set(), ids = new Map();
      const vert = p => {
        const k = ((round(p[0] * 100) + 40000) * 65536 + round(p[1] * 100) + 32768) * 65536 + round(p[2] * 100) + 32768;
        if (!ids.has(k)) { ids.set(k, verts.length); verts.push(p); }
        return ids.get(k);
      };
      const face = (a, b, c, uv = null, fl = null, heart = null) => { if (a !== b && b !== c && a !== c) faces.push([a, b, c, blocks.length - 1, uv, fl, heart]); };
      const key = (a, b) => a < b ? a * 1e6 + b : b * 1e6 + a;
      make({
        // fn(u, v) over 0..1; rows/cols list which grid lines show as fine panel lines
        grid(fn, nu, nv, rows = [], cols = []) {
          const id = [], pt = [];
          for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = fn(i / nu, j / nv); pt.push(p); id.push(vert(p)); }
          const at = (i, j) => id[i * (nv + 1) + j], P = (i, j) => pt[i * (nv + 1) + j], gap = (p, q) => hypot(...sub(p, q));
          // Unroll: distances run along one spine column, then out along each row. Closed shapes are cut opposite the spine.
          const mid = nu >> 1, closed = nv > 3 && gap(P(mid, 0), P(mid, nv)) < .01;
          let jc = nv >> 1;
          if (closed && anchor !== null) jc = round(anchor * nv) % nv;
          else if (closed) { let best = -1e9; for (let j = 0; j < nv; j++) { let y = 0; for (let i = 0; i <= nu; i++) y += P(i, j)[1]; if (y > best + 1e-6) { best = y; jc = j; } } }
          const lo = closed ? -(nv >> 1) : -jc, hi = lo + nv, col = m => closed ? ((jc + m) % nv + nv) % nv : jc + m;
          const U = [0]; for (let i = 1; i <= nu; i++) U.push(U[i - 1] + gap(P(i, jc), P(i - 1, jc)));
          const V = []; let v0 = 0, v1 = 0;
          for (let i = 0; i <= nu; i++) {
            const row = []; row[-lo] = 0;
            for (let m = 1; m <= hi; m++) row[m - lo] = row[m - 1 - lo] + gap(P(i, col(m)), P(i, col(m - 1)));
            for (let m = -1; m >= lo; m--) row[m - lo] = row[m + 1 - lo] - gap(P(i, col(m)), P(i, col(m + 1)));
            V.push(row); v0 = min(v0, row[0]); v1 = max(v1, row[nv]);
          }
          blocks.push([U[nu] / CW, (v1 - v0) / CH]);
          const uv = (i, m) => [U[i] / CW, (V[i][m - lo] - v0) / CH], fl = (i, j) => flow ? flow(i / nu, j / nv) : -1;
          const hearts = closed ? U.map((_, i) => { const h = [0, 0, 0]; for (let j = 0; j < nv; j++) P(i, j).forEach((v, k) => { h[k] += v / nv; }); return h; }) : null;
          for (let i = 0; i < nu; i++) for (let m = lo; m < hi; m++) {
            const hc = hearts && hearts[i].map((v, k) => (v + hearts[i + 1][k]) / 2);
            const j = col(m), k = closed ? j + 1 : j + 1;
            const a = uv(i, m), b = uv(i + 1, m), e = uv(i + 1, m + 1), d = uv(i, m + 1);
            face(at(i, j), at(i + 1, j), at(i + 1, k), [a, b, e], [fl(i, j), fl(i + 1, j), fl(i + 1, k)], hc);
            face(at(i, j), at(i + 1, k), at(i, k), [a, e, d], [fl(i, j), fl(i + 1, k), fl(i, k)], hc);
          }
          for (const r of rows) for (let j = 0; j < nv; j++) fine.add(key(at(r, j), at(r, j + 1)));
          for (const c of cols) for (let i = 0; i < nu; i++) fine.add(key(at(i, c), at(i + 1, c)));
        },
        fan(pts) {
          const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
          const m = vert(c), id = pts.map(vert), k = pts.length, x = norm(sub(pts[0], c));
          let n = [0, 1, 0];
          for (let i = 1; i < k; i++) { const q = cross(x, sub(pts[i], c)); if (hypot(...q) > .05) { n = norm(q); break; } }
          const y = cross(n, x), flat = pts.map(p => [dot(sub(p, c), x), dot(sub(p, c), y)]), u0 = min(...flat.map(q => q[0])), v0 = min(...flat.map(q => q[1]));
          const uv = q => [(q[0] - u0) / CW, (q[1] - v0) / CH];
          blocks.push([(max(...flat.map(q => q[0])) - u0) / CW, (max(...flat.map(q => q[1])) - v0) / CH]);
          id.forEach((a, i) => face(m, a, id[(i + 1) % k], [uv([0, 0]), uv(flat[i]), uv(flat[(i + 1) % k])], flow ? [1, 1, 1] : null));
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
      const place = signs.map(() => solid ? blocks.map(b => room(...b)) : null);
      const votes = blocks.map(() => 0);
      if (solid) for (const [a, b, d, blk, , , hc] of faces) if (hc) {
        const p = verts[a], n = cross(sub(verts[b], p), sub(verts[d], p));
        votes[blk] += dot(n, sub(p, hc));
      }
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
          const [, , , blk, uv, fl] = faces[i], face_ = votes[blk] < 0 ? -1 : 1, o = solid ? place[m < 0 ? 1 : 0][blk] : [0, 0], q = uv.map(e => [e[0] + o[0], e[1] + o[1]]);
          for (let k = 0; k < 3; k++) { const p = verts[faces[i][k]]; F.push(p[0], p[1], p[2] * m, S[k * 3] * face_, S[k * 3 + 1] * face_, S[k * 3 + 2] * m * face_, tone + mat * 4, q[k][0], q[k][1], fl ? fl[k] : -1); }
          if (solid) fillCells(group, [0, 1, 2].map(k => { const p = verts[faces[i][k]]; return [p[0], p[1], p[2] * m]; }), q, mat, tone, !flow, votes[blk]);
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
    // Construction lines draw themselves from moment d0 to d1. dash: [on, off, on, off] in cm
    const draft = (pts, d0, d1, dash) => {
      let run = 0, all = 0;
      for (let i = 1; i < pts.length; i++) all += hypot(...sub(pts[i], pts[i - 1]));
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], l = hypot(...sub(b, a)), n = max(1, Math.ceil(l / 14)), mix3 = t => a.map((v, k) => lerp(v, b[k], t));
        const cuts = [];
        if (dash) {
          const sum = dash.reduce((x, y) => x + y);
          for (let s = -((run) % sum); s < l; s += sum) { let at = s; dash.forEach((d, k) => { if (!(k & 1)) { const p = max(0, at), q = min(l, at + d); if (q > p) cuts.push([p, q]); } at += d; }); }
        } else for (let k = 0; k < n; k++) cuts.push([l * k / n, l * (k + 1) / n]);
        for (const [p, q] of cuts) g.draft.lines.push(...mix3(p / l), ...mix3(q / l), 10 + clamp(lerp(d0, d1, (run + p) / all), 0, .98));
        run += l;
      }
    };
    const curve = (fn, n) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));

    // Lettering bent onto a surface: centre (u, v), height in cm, reading along su, down along sv
    function letter(group, fn, uc, vc, text, h, su = 1, sv = 1, o = {}) {
      const w = { ...table[text], o };
      // Walk along the surface in small steps, so letters keep their shape however the panel curves
      const walk = (f, u, v, du, dv, cm) => {
        const way = cm < 0 ? -1 : 1; let left = abs(cm), p = f(u, v);
        for (let i = 0; i < 400 && left > 1e-3; i++) {
          const step = .004, n = [u + du * way * step, v + dv * way * step], q = f(...n), l = hypot(...sub(q, p));
          if (l >= left) { const k = left / l; return [u + du * way * step * k, v + dv * way * step * k]; }
          left -= l; p = q; [u, v] = n;
        }
        return [u, v];
      };
      const put = (f, dir) => {
        const seen = new Map();
        g[group].decals.push({ w, at: (s, t) => {
          const id = s * 1e4 + t;
          if (!seen.has(id)) {
            const a = (s - .5) * h * w.aspect * dir, b = (t - .5) * h;
            const [u, v] = o.turn ? walk(f, uc, vc, 0, su, a) : walk(f, uc, vc, su, 0, a);
            seen.set(id, f(...(o.turn ? walk(f, u, v, sv, 0, b) : walk(f, u, v, 0, sv, b))));
          }
          return seen.get(id);
        } });
      };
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
    // Air speed sensor: a swept blade with a tapered probe
    surface('car', { crease: 40, tone: .2 }, s => { const f = (u, v) => { const a = v * 2 * PI, k = lerp(3.4, 1.5, u); return [lerp(162, 157.5, u) + cos(a) * k, lerp(60, 70.6, u), sin(a) * lerp(.75, .45, u)]; }; s.grid(f, 6, 14); s.fan(ring(f, 1, 14)); });
    surface('car', { crease: 50, tone: .2 }, s => { const f = shell([[144, .12, 70.72, 70.48, 2], [147, .42, 71.02, 70.18, 2], [154, .62, 71.22, 69.98, 2], [159, .7, 71.3, 69.9, 2], [162, .2, 70.8, 70.4, 2]]); s.grid(f, 12, 10); });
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
      x => spline(PODZ, x)[1], (x, h, c) => c > 0 ? 1 - .5 * clamp((420 - x) / 140, 0, 1) * max(0, 1 - h) ** 1.5 : 1);
    surface('car', { mirror: true, crease: 45, mat: 1 }, s => s.grid(pod, 44, 48, [2, 7, 12, 17, 22, 27, 32, 37, 41], [2, 5, 8, 12, 16, 19, 44]));
    surface('car', { mirror: true, tone: -1 }, s => { const f = (u, v) => { const p = pod(0, v); return [lerp(262, 276, u), lerp(p[1], 52, .1 * u + .1), lerp(p[2], 57, .1 * u + .1)]; }; s.grid(f, 1, 48); s.fan(ring(f, 1, 48)); });
    surface('car', { mirror: true, kind: 3 }, s => s.grid((u, v) => { const p = pod(0, v); return [262 - u * .4, lerp(p[1], 52, .1 * u), lerp(p[2], 57, .1 * u)]; }, 1, 48));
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
    E.slice(1).forEach((f, i) => surface('car', { crease: 50, mirror: true, mat: i ? 1 : 0 }, s => {
      const h = (u, v) => f(lerp(.13 + i * .015, 1, u), v);
      s.grid(h, 24, 20, [8, 17]); s.fan(ring(h, 0, 20));
    }));
    const wingTop = (u, v) => { const p = E[0](u, lerp(.06, .42, v)); return [p[0], p[1] + .2, p[2]]; };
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
    surface('car', { crease: 60, mat: 2, flow: u => .3 + .7 * abs(u * 2 - 1) }, s => { const f = (u, v) => { const k = u * 2 - 1; return k < 0 ? flipZ(hoop(-k, v * 2 * PI)) : hoop(k, v * 2 * PI); }; s.grid(f, 88, 20); s.fan(ring(f, 0, 20)); s.fan(ring(f, 1, 20)); });
    // Pillar: a thin blade that arches back and spreads into the hoop. Rows: step, x, y, half width, half chord
    const PILLAR = [[0, 206.5, 60, 4.6, 9.5], [1, 214.8, 69.6, 1.9, 5.2], [2, 222.5, 80, 1.5, 3.7], [3, 229.5, 88.5, 2, 3.1], [4, 235, 93.7, 4.2, 2.4], [5, 241, 96.4, 8.5, 1.7]];
    surface('car', { crease: 60, mat: 2, flow: u => .34 * u }, s => s.grid((u, v) => {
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
    surface('car', { tone: .2, crease: 60, mat: 1, anchor: .5 }, s => { const f = (u, v) => helm((v * 2 - 1) * PI, u < .16 ? lerp(-12.2, -11.2, u / .16) : -11.2 + 23.5 * sin((u - .16) / .84 * PI / 2)); s.grid(f, 38, 56); s.fan(ring(f, 0, 56)); });
    // Visor: deep at the front, narrowing to its hinge by the ear
    const EAR = 98, slit = l => { const e = clamp((abs(l) - 48) / (EAR - 48), 0, 1), m = e * e * (3 - 2 * e), k = sqrt(max(0, 1 - max(0, (e - .8) / .2) ** 2)); return [lerp(lerp(-4.1, -2, m), .2, 1 - k), lerp(lerp(4.5, 2.6, m), .2, 1 - k)]; };
    const pane = (edge, a, b, o, opt) => surface('car', { crease: 70, ...opt }, s => s.grid((u, v) => { const l = lerp(-edge, edge, u), [lo, hi] = slit(l); return deg(l, lerp(lerp(lo, hi, a), lerp(lo, hi, b), v), o); }, 64, 8));
    pane(EAR, 0, 1, .55, { mat: 2, kind: 3, flow: u => .25 + .75 * abs(u * 2 - 1) });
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
    surface('car', { crease: 40, mat: 1 }, s => {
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
    surface('car', { mirror: true, crease: 40, tone: .1, mat: 1 }, s => { const f = shell([[238, 7, 79, 73, 4], [242, 10, 80.5, 72.5, 4], [250, 10, 80, 73, 4]], () => 46); s.grid(f, 6, 28); s.fan(ring(f, 0, 28)); s.fan(ring(f, 1, 28)); });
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
    surface('car', { crease: 50, tone: .6 }, s => s.grid(main, 16, 26, [4, 12]));
    // Corners are rounded off by cutting them twice
    const soften = (pts, n = 2) => n ? soften(pts.flatMap((p, i) => { const q = pts[(i + 1) % pts.length]; return [[lerp(p[0], q[0], .2), lerp(p[1], q[1], .2)], [lerp(p[0], q[0], .8), lerp(p[1], q[1], .8)]]; }), n - 1) : pts;
    const side = soften([[488, 70], [486, 95], [491, 103.5], [548, 103.5], [553, 100], [553, 74], [547, 61], [533, 50.5], [516, 43], [505, 44], [500, 56]]);
    plate('car', side, 47.6, 49, { mat: 1 });
    for (let i = 0; i < 4; i++) stroke('car', [[505, 95 - i * 2.6, 49.2], [540 - i * 3, 95 - i * 2.6, 49.2]], 1, true);
    plate('car', [[500, 44], [512, 44], [508, 62], [503, 80], [506, 90], [517, 92], [517, 95], [502, 95], [497, 84], [499, 62]], -1, 1, { mirror: false });
    surface('car', { crease: 40, tone: .3 }, s => { const f = shell([[504, 1.6, 97, 93, 2.6], [510, 2.6, 98.5, 92, 3], [522, 2.4, 98.5, 93.5, 3], [527, 1.4, 98, 95, 2.6]]); s.grid(f, 8, 20); s.fan(ring(f, 0, 20)); s.fan(ring(f, 1, 20)); });

    // The DRS flap is built level; the renderer turns it about its rear edge
    const flap = (u, v) => wingPoint(525, 98, 0, 22, v, lerp(-47.3, 47.3, u), .1, .07);
    surface('flap', { crease: 50, tone: .9, kind: 3, mat: 1 }, s => { s.grid(flap, 20, 26, [5, 15]); s.fan(ring(flap, 0, 26)); s.fan(ring(flap, 1, 26)); });

    // ── Inside the car, seen only in the blueprint
    const box = (rows, cols = [4, 12, 20, 28], bend) => surface('inner', { crease: 40 }, s => { const f = shell(rows, bend); s.grid(f, 8, 32, [0, 2, 4, 6, 8], cols); s.fan(ring(f, 0, 32)); s.fan(ring(f, 1, 32)); });
    const pipe = (pts, r_, m = true, n = 10, steps = 14) => tube('inner', pts, r_, { mirror: m, crease: 70 }, n, steps);
    const loop = (c, r_, axis = 'z', kind = 0, m = false, n = 28) => stroke('inner', curve(t => { const a = t * 2 * PI, p = cos(a) * r_, q = sin(a) * r_; return axis === 'x' ? [c[0], c[1] + q, c[2] + p] : [c[0] + p, c[1] + q, c[2]]; }, n), kind, m);
    box([[340, 12, 33, 13, 5], [398, 12, 33, 13, 5]]);                                                       // engine block
    for (const m of [1, -1]) surface('inner', { crease: 40 }, s => { const f = (u, v) => { const a = v * 2 * PI, p = 6.5 * sign(cos(a)) * abs(cos(a)) ** .4, q = 8.5 * sign(sin(a)) * abs(sin(a)) ** .4; return [lerp(342, 396, u), 39 + (q * .74 - p * .66), m * (13.5 + p * .74 + q * .66)]; }; s.grid(f, 6, 32, [0, 2, 4, 6], [4, 12, 20, 28]); s.fan(ring(f, 0, 32)); s.fan(ring(f, 1, 32)); });
    for (let i = 0; i < 3; i++) {                                                                              // cylinders, inlets, exhausts
      const x = 351 + i * 18;
      for (const q of [0, 6, 12]) stroke('inner', curve(t => { const a = t * 2 * PI; return [x + 5 * cos(a), 26 + q * .74 + 5 * sin(a) * .66, 5 + q * .66 - 5 * sin(a) * .74 + 2]; }, 20), 0, true);
      pipe([[x, 45, 16], [x, 52, 10], [x, 55, 4]], 2);
      pipe([[x, 37, 20], [x + 5, 33, 25], [x + 14, 37, 24], [404, 45, 15], [414, 50, 8]], 1.8);
    }
    pipe([[344, 57, 0], [394, 57, 0]], [7, 4.6], false, 14, 1);                                                // plenum
    pipe([[311, 93, 0], [326, 88, 0], [338, 72, 0], [350, 59, 0]], [7, 6], false, 14);                         // airbox duct
    surface('inner', { crease: 50 }, s => s.grid((u, v) => { const a = v * 2 * PI, r_ = [10, 11, 7, 4, 4, 8, 9.5, 8][round(u * 7)]; return [404 + u * 22, 54 + r_ * sin(a), r_ * cos(a)]; }, 7, 28));   // turbocharger
    for (let i = 0; i < 9; i++) stroke('inner', curve(t => [404 - 1, 54 + 9 * t * sin(i * PI / 4.5 + t * .8), 9 * t * cos(i * PI / 4.5 + t * .8)], 6), 0);
    pipe([[426, 54, 0], [450, 50, 0], [500, 47.5, 0]], 4, false, 14);
    box([[306, 15, 25, 16.5, 6], [337, 15, 25, 16.5, 6]], [2, 6, 10, 14, 18, 22, 26, 30]);                           // battery
    box([[306, 20, 58, 26, 5], [334, 17, 60, 26, 5]]);                                                         // fuel cell
    box([[400, 13, 43, 14, 4.5], [430, 11, 41, 16, 4.5], [470, 8.5, 40, 20, 4], [500, 7, 39, 24, 4]]);         // gearbox
    for (const [x, r_] of [[412, 11], [419, 9.5], [426, 8.5], [433, 7.5], [440, 6.5], [447, 5.6]]) { loop([x, 33, 0], r_ * .82, 'x'); loop([x, 22, 0], (17 - r_) * .55, 'x'); }
    stroke('inner', [[404, 33, 0], [462, 33, 0]]); stroke('inner', [[404, 22, 0], [462, 22, 0]]);
    loop([465, 36, 0], 9, 'z'); loop([465, 36, 0], 6.5, 'z', 1);
    // Radiators: leaning cores with fins, and their pipes
    for (const m of [1, -1]) {
      const core = (u, v, d) => [lerp(286, 344, u) + d * 5, lerp(17, 54, v) - u * 7, m * (lerp(61, 40, u) - v * 5 - d * 6)];
      for (const d of [0, 1]) stroke('inner', [core(0, 0, d), core(1, 0, d), core(1, 1, d), core(0, 1, d), core(0, 0, d)], 3);
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) stroke('inner', [core(u, v, 0), core(u, v, 1)]);
      for (let i = 1; i < 26; i++) stroke('inner', [core(i / 26, 0, 0), core(i / 26, 1, 0)], 1);
      for (let i = 1; i < 6; i++) stroke('inner', [core(0, i / 6, 0), core(1, i / 6, 0)], 1);
    }
    pipe([[340, 42, 40], [352, 36, 34], [362, 28, 24], [368, 24, 13]], 1.7); pipe([[292, 20, 50], [320, 12, 40], [348, 14, 26], [356, 18, 13]], 1.7);
    // Floor channels: air squeezed under the car, then let out through the diffuser
    for (const z of [12, 22, 32, 42, 52]) stroke('inner', curve(t => { const x = lerp(200, 524, t); return [x, 2.6 + (x > 455 ? 20 * ((x - 455) / 69) ** 1.6 : 0) + 2 * Math.exp(-(((x - 236) / 26) ** 2)), z * (1 + .22 * Math.exp(-(((x - 215) / 40) ** 2))) * (1 - .14 * clamp((x - 400) / 120, 0, 1))]; }, 40), z === 32 ? 0 : 1, true);
    for (const x of [240, 285, 330, 375, 420, 465]) stroke('inner', [[x, 3, -56], [x, 3, 56]], 1);
    // Inside the nose: rockers, coil springs, torsion bars, brake cylinders, wiring
    const coil = (a, b, r_, turns, m) => { const d = norm(sub(b, a)), s = norm(cross(d, abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), t = cross(s, d); stroke('inner', curve(k => { const w = k * turns * 2 * PI; return a.map((v, i) => lerp(v, b[i], k) + (s[i] * cos(w) + t[i] * sin(w)) * r_); }, turns * 14), 0, m); };
    coil([118, 41, -9], [118, 41, 9], 3.2, 7, false); pipe([[118, 41, -13], [118, 41, 0]], 1.3, true, 8, 1);
    coil([128, 46, 7], [158, 50, 8], 2.4, 9, true); pipe([[124, 45.5, 7], [162, 50.5, 8]], 1, true, 8, 1);
    for (const x of [112, 124]) stroke('inner', [[x, 45, 13], [x + 7, 38, 10], [x + 2, 33, 14], [x, 45, 13]], 3, true);
    pipe([[96, 30, 7], [150, 33, 9]], 1.1, true, 8, 1);
    for (const z of [0, 6]) { pipe([[166, 44, z], [186, 46, z]], 2.1, !!z, 12, 1); loop([166, 44, z], 2.8, 'x', 0, !!z); loop([186, 46, z], 2.8, 'x', 0, !!z); }
    for (const z of [2.5, 4, 5.5]) stroke('inner', curve(t => [lerp(40, 226, t), lerp(20, 34, t) + 2.5 * sin(t * 9 + z), z + 5 * t], 40), 1, true);
    box([[60, 7, 34, 25, 6], [88, 8.5, 41, 27, 6]]);
    // Driver controls, steering rack, brakes, body frames
    pipe([[196, 46, 0], [214, 53, 0], [236, 60, 0]], 1.2, false, 8); pipe([[98, 38, 14], [98, 38, 0]], 1.5, true, 8, 1);
    for (const z of [6, -6]) stroke('inner', [[150, 30, z], [147, 46, z], [147, 46, z + 4], [150, 30, z + 4]]);
    for (const [x, z] of [[105, 82], [465, 78]]) for (const q of [13.5, 10, 5]) for (const o of [0, 2.4]) if (!o || q === 13.5) loop([x, 36, z - o], q, 'z', q === 10 ? 1 : 0, true);
    for (const u of [.1, .26, .42, .58, .74, .9]) stroke('inner', curve(t => { const p = nose(u, t); return [p[0], lerp(p[1], nose(u, .5)[1] / 2 + nose(u, 0)[1] / 2, .08), p[2] * .92]; }, 40), 1);
    for (const u of [.12, .3, .5, .7]) stroke('inner', curve(t => { const p = cover(u, t); return [p[0], p[1] - 1.6, p[2] * .95]; }, 40), 1);
    for (const u of [.2, .4, .6]) stroke('inner', curve(t => { const p = pod(u, t); return [p[0], p[1], lerp(p[2], PODZ[1][1], .04)]; }, 36), 1, true);

    // ── Construction lines, reaching past the car
    const L1 = [16, 3, 3, 3];
    draft([[-150, .3, 0], [720, .3, 0]], 0, .5, L1); draft([[-110, 36, 0], [660, 36, 0]], .1, .6, L1);
    for (const x of [105, 465]) {
      const d = x > 200 ? .42 : .12;
      for (const z of [101, -101]) {
        draft([[x, -4, z], [x, 118, z]], d, d + .2, L1); draft([[x - 62, 36, z], [x + 62, 36, z]], d + .05, d + .25, L1);
        for (const [q, a, b] of [[44, -25, 205], [54, 20, 160]]) draft(curve(t => { const w = rad(lerp(a, b, t)); return [x + q * cos(w), 36 + q * sin(w), z]; }, 48), d + .05, d + .35);
        for (let a = -20; a <= 200; a += 5) { const w = rad(a), q = a % 25 ? 46.5 : 50; draft([[x + 44 * cos(w), 36 + 44 * sin(w), z], [x + q * cos(w), 36 + q * sin(w), z]], d + .15 + a / 1000, d + .3 + a / 1000); }
      }
      draft([[x, 36, -170], [x, 36, 170]], d, d + .3, L1); draft([[x, .3, -170], [x, .3, 170]], d, d + .3, L1);
    }
    for (const z of [146, -146]) {                                                                              // scale along the ground
      draft([[-8, .3, z], [560, .3, z]], .1, .7);
      for (let x = 0; x <= 552; x += 6) draft([[x, .3, z], [x, .3, z + sign(z) * (x % 60 ? x % 30 ? 3 : 6 : 11)]], .1 + x / 920, .12 + x / 920);
      for (const x of [0, 105, 465, 552]) draft([[x, .3, sign(z) * 100], [x, .3, sign(z) * 164]], .12 + x / 920, .22 + x / 920);
    }
    for (const z of [0]) { draft([[-52, 0, z], [-52, 122, z]], .1, .4); for (let y = 0; y <= 120; y += 4) draft([[-52, y, z], [-52 - (y % 20 ? 2.5 : 6), y, z]], .12 + y / 420, .14 + y / 420); for (const [y, x] of [[116, 312], [97, 238], [27, 8]]) draft([[-60, y, z], [x, y, z]], .2, .55, [5, 4]); }
    draft([[-70, 3.5, 0], [330, 122, 0]], .15, .6); draft([[210, 118, 0], [600, 39, 0]], .4, .8);               // body lines carried on
    for (const [q, a, b] of [[36, 100, 260], [46, 120, 240], [60, 135, 225]]) draft(curve(t => { const w = rad(lerp(a, b, t)); return [276 + q * cos(w), 97, q * sin(w)]; }, 40), .5, .85);
    for (const z of [53, -53]) { for (const q of [30, 40]) draft(curve(t => { const w = rad(lerp(120, 250, t)); return [547 + q * cos(w), 98 + q * sin(w), z]; }, 30), .6, .95); draft([[500, 98, z], [610, 98, z]], .6, .9, L1); draft([[547, 40, z], [547, 132, z]], .6, .9, L1); }
    for (const [x, hw, hh, y] of [[180, 44, 44, 48], [330, 92, 66, 56], [430, 74, 56, 46]]) {
      draft(curve(t => { const w = rad(lerp(-20, 200, t)); return [x, y + hh * sin(w), hw * cos(w)]; }, 60), x / 700, x / 700 + .25);
      for (let a = -20; a <= 200; a += 10) { const w = rad(a); draft([[x, y + hh * sin(w), hw * cos(w)], [x, y + (hh + (a % 50 ? 3 : 6)) * sin(w), (hw + (a % 50 ? 3 : 6)) * cos(w)]], x / 700 + .12, x / 700 + .3); }
    }

    for (const k of GROUPS) {
      const out = [];
      for (const { w, at } of g[k].decals) {
        const nx = min(24, max(4, round(w.aspect * 4))), ny = 5, [u0, v0, u1, v1] = w.uv;
        const q = (i, j) => { const s = i / nx, t = j / ny; return [...(w.o.flip ? at(1 - s, 1 - t) : at(s, t)), lerp(u0, u1, s), lerp(v0, v1, t)]; };
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push(...q(i, j), ...q(i + 1, j), ...q(i + 1, j + 1), ...q(i, j), ...q(i + 1, j + 1), ...q(i, j + 1));
      }
      for (const n of ['faces', 'tris', 'lines']) arrange(g[k], n);
      g[k].decals = new Float32Array(out);
    }
    // Three texels per cell: centre + material, edge direction + chance, edge direction + chance (0 if the shape has no inside)
    const rows = penY + shelf + 2, data = new Float32Array(WIDE * 3 * rows * 4);
    const hubs = new Uint8Array(WIDE * rows);          // 1 front wheel, 2 rear wheel
    for (let i = 3; i < data.length; i += 12) data[i] = -9;
    let dice = 7;
    const roll = () => (dice = (dice * 16807) % 2147483647) / 2147483647;
    for (const [id, q] of cells) {
      data.set([...q.C, q.mat, ...q.T, roll(), ...q.B, q.out * (.05 + .95 * roll())], id * 12);
      hubs[id] = q.group === 'front' ? 1 : q.group === 'rear' ? 2 : 0;
      if (q.sure && q.plate) g[q.group].plates.push(id);
    }
    for (const k of GROUPS) arrange(g[k], 'plates', data, k === 'front' ? 105 : k === 'rear' ? 465 : 0);
    return { groups: g, cells: { data, hubs, rows } };
  }

  /* Neighbouring pieces are stored next to each other in blocks. Each block has a row of ten numbers: centre,
     radius, average direction, how far directions stray from it (radians), and for plates the first and last
     moment the build reaches it. The renderer uses these to leave out blocks nobody can see. */
  const BLOCK = { faces: 128, tris: 64, lines: 48, plates: 128 }, PIECE = { faces: 30, tris: 18, lines: 7, plates: 1 };
  const step3 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function reach(x, y, z, hub) {                       // where along the build a cell sits, as in state()
    if (hub) return hub + (Math.hypot(x - hub, y - 36) - 14) * 1.6;
    return x + max(0, 65 - y) * lerp(.35, 3.2, step3(218, 246, x)) * step3(100, 200, x) * (1 - step3(330, 480, x)) - 46 * (1 - step3(20, 27, Math.hypot(x - 270, y - 79, z)));
  }
  function arrange(g, name, data, hub = 0) {
    const src = Float32Array.from(g[name]), size = PIECE[name], n = src.length / size, per = BLOCK[name], keys = new Float64Array(n), mids = new Float32Array(n * 3), dirs = new Float32Array(n * 3);
    // Where a piece keeps its points and directions
    const pts = name === 'faces' ? [0, 10, 20] : name === 'tris' ? [0, 3, 6] : name === 'lines' ? [0, 3] : [0], ways = name === 'tris' ? [9, 12, 15] : [];
    const from = data || src, base = i => data ? src[i] * 12 : i * size;
    for (let i = 0; i < n; i++) {
      const o = base(i), m = i * 3;
      for (let a = 0; a < 3; a++) {
        for (const k of pts) mids[m + a] += from[o + k + a] / pts.length;
        for (const k of ways) dirs[m + a] += from[o + k + a] / 3;
      }
      const turn = ways.length ? Math.floor((Math.atan2(dirs[m + 1], dirs[m + 2]) + PI) / PI * 5.99) : 0;
      // One sortable number: side, then stretch of car, direction, height; the piece's own number breaks ties
      keys[i] = ((((mids[m + 2] < 0 ? 64 : 0) + Math.floor((mids[m] + 100) / 36)) * 16 + turn) * 16 + Math.floor((mids[m + 1] + 20) / 18)) * 1048576 + i;
    }
    keys.sort();
    const out = new Float32Array(n * size), marks = new Float32Array(Math.ceil(n / per) * 10);
    for (let b = 0, to = 0; b * per < n; b++) {
      const end = min(n, (b + 1) * per), len = end - b * per;
      let cx = 0, cy = 0, cz = 0, dx = 0, dy = 0, dz = 0, r = 0, low = 1, first = 1e9, last = -1e9;
      for (let e = b * per; e < end; e++) {
        const i = keys[e] % 1048576, m = i * 3, o = i * size;
        cx += mids[m] / len; cy += mids[m + 1] / len; cz += mids[m + 2] / len; dx += dirs[m]; dy += dirs[m + 1]; dz += dirs[m + 2];
        for (let k = 0; k < size; k++) out[to++] = src[o + k];
      }
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= l; dy /= l; dz /= l;
      for (let e = b * per; e < end; e++) {
        const o = base(keys[e] % 1048576);
        for (const k of pts) { const x = from[o + k] - cx, y = from[o + k + 1] - cy, z = from[o + k + 2] - cz; r = max(r, x * x + y * y + z * z); }
        for (const k of ways) low = min(low, from[o + k] * dx + from[o + k + 1] * dy + from[o + k + 2] * dz);
        if (data) { const at = reach(from[o], from[o + 1], from[o + 2], hub); first = min(first, at); last = max(last, at); }
      }
      marks.set([cx, cy, cz, Math.sqrt(r), dx, dy, dz, Math.acos(clamp(low, -1, 1)), first, last], b * 10);
    }
    g[name] = out; g[name + 'Marks'] = marks;
  }

  // ── LETTERING TEXTURE ────────────────────────────────────────
  const WORDS = ['10', 'SIDDESH'];
  function atlas() {
    const cv = document.createElement('canvas'), cx = cv.getContext('2d'), table = {}, line = 150;
    cv.width = 2048; cv.height = 1024;
    let x = 8, y = 8;
    for (const text of WORDS) {
      cx.font = 'italic 700 146px Anybody, Impact, sans-serif'; cx.letterSpacing = '9px';
      const w = Math.ceil(cx.measureText(text).width) + 24;
      if (x + w > cv.width - 8) { x = 8; y += line + 16; }
      cx.fillStyle = '#fff'; cx.fillText(text, x + 8, y + line - 22);
      table[text] = { uv: [x / cv.width, (y + 10) / cv.height, (x + w) / cv.width, (y + line - 8) / cv.height], aspect: w / (line - 18) };
      x += w + 16;
    }
    return { cv, table };
  }
  // Shapes are worked out in a background thread so the page never freezes
  async function load(cell = 2.4) {
    await Promise.race([document.fonts.load('italic 700 100px Anybody'), new Promise(ok => setTimeout(ok, 2500))]).catch(() => {});
    const { cv, table } = atlas();
    const made = await new Promise((ok, fail) => {
      const src = `const car = (${raceCar})(); onmessage = e => { const m = car.build(...e.data); postMessage(m, [m.cells.data.buffer, m.cells.hubs.buffer, ...Object.values(m.groups).flatMap(k => Object.values(k).map(a => a.buffer))]); };`;
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      w.onmessage = e => { ok(e.data); w.terminate(); };
      w.onerror = fail;
      w.postMessage([table, cell]);
    }).catch(() => build(table, cell));
    model = { ...made, atlas: cv };
  }

  // ── RENDERER ─────────────────────────────────────────────────
  const HEAD = `#version 300 es
  precision highp float;
  uniform mat4 M; uniform vec3 eye; uniform vec2 piv, rot, screen; uniform float shift, scale, fog, alpha;
  vec3 place(vec3 p){ vec2 q = p.xy - piv; return vec3(piv.x + q.x*rot.x - q.y*rot.y + shift, piv.y + q.x*rot.y + q.y*rot.x, p.z); }
  vec3 turn(vec3 n){ return vec3(n.x*rot.x - n.y*rot.y, n.x*rot.y + n.y*rot.x, n.z); }
  float haze(vec3 p){ return 1. - smoothstep(fog*.45, fog, distance(p, eye)); }`;
  /* The build. state() says how far along one cell is: below 0 not there yet, 0 to 1 flying into
     place, above 1 locked. Every shader asks the same question, so the paint, the plates, the lines and
     the lettering always agree. front: how far the build has reached along the car, in cm. */
  const NANO = `
  uniform highp sampler2D cells; uniform float front, live, time, hub, sketch, melt;
  const vec3 CYAN = vec3(.42, .82, 1.);
  float chance(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float cloud(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
    return mix(mix(mix(chance(i), chance(i + e.yxx), f.x), mix(chance(i + e.xyx), chance(i + e.yyx), f.x), f.y),
               mix(mix(chance(i + e.xxy), chance(i + e.yxy), f.x), mix(chance(i + e.xyy), chance(i + e.yyy), f.x), f.y), f.z);
  }
  float stateAt(vec3 c, float seed, float hub){
    float x = hub > 0. ? hub + (length(c.xy - vec2(hub, 36.)) - 14.) * 1.6 : c.x;
    if (hub == 0.) x += max(0., 65. - c.y) * mix(.35, 3.2, smoothstep(218., 246., c.x)) * smoothstep(100., 200., c.x) * (1. - smoothstep(330., 480., c.x)) - 46. * (1. - smoothstep(20., 27., distance(c, vec3(270., 79., 0.))));
    // Lanes along the car, each with its own lead: the edge advances as streams, not as noise
    float q = (front - x - seed * 7. - cloud(c * vec3(.006, .085, .085) + 5.) * 58. - cloud(c * vec3(.03, .2, .2)) * 12.) / 58.;
    q = .5 + (q - .5) * (1. + live * 2.);
    if (live > 0. && q < 4.5) {
      q += live * .5 * sin(time * .8 + cloud(c * vec3(.01, .08, .08) + 3.) * 12.);                                   // the open edge keeps working
      float away = smoothstep(22., 40., distance(c, vec3(268., 80., 0.))) * smoothstep(18., 34., distance(c, vec3(212., 66., 0.)));   // leave the helmet and the halo's foot whole
      q = min(q, 1.8 - live * away * 1.9 * smoothstep(.76, .86, cloud(c * .036 + vec3(-time * .1, 3., time * .035))));   // patches peel and heal
    }
    return q;
  }
  float state(vec3 c, float seed){ return stateAt(c, seed, hub); }
  // The answer for a whole cell, worked out once per frame by the cook program
  uniform highp sampler2D ripe;
  float ripeness(ivec2 cell){ vec2 v = texelFetch(ripe, cell, 0).rg; return (v.r * 65280. + v.g * 255.) / 65535. * 5. - 1.; }
  float drawn(vec3 p){ return p.x / 560. * .72 + chance(floor(p * .31)) * .24; }                       // when the pencil reaches p
  vec3 hot(float h){ return mix(mix(vec3(.2, .08, .015), vec3(.95, .48, .1), smoothstep(0., .55, h)), vec3(1., .78, .4), smoothstep(.5, 1., h)); }`;
  // Which hexagon a point is in, and where inside it (centre 0, flat edge at .866)
  const HEX = `
  vec4 hexAt(vec2 g){
    vec4 best = vec4(0.); float near = 9.;
    for (int i = 0; i < 2; i++) {
      float row = floor(g.y) + float(i), odd = mod(row, 2.) * .5, col = floor(g.x - odd + .5);
      vec2 d = vec2((g.x - odd - col) * 1.7320508, (g.y - row) * 1.5); float l = dot(d, d);
      if (l < near) { near = l; best = vec4(col, row, d); }
    }
    return best;
  }
  float hexEdge(vec2 d){ d = abs(d); return .8660254 - max(d.x, d.x * .5 + d.y * .8660254); }`;
  // A dark studio for the bodywork to reflect: one long soft light, a faint sky, track lights sliding past
  const PAINT = `
  uniform vec3 back, body, lit, ink; uniform float went, rush;
  vec3 paint(vec3 n, vec3 v, vec3 p, float mat, float tone){
    float key = max(0., dot(n, normalize(vec3(-.45, .75, .5)))), nv = max(0., dot(n, v));
    vec3 q = reflect(-v, n);
    float lamp = exp(-pow((q.y - .45) / .15, 2.)), sky = smoothstep(-.15, 1., q.y);
    float pass = pow(.5 + .5 * cos(6.28319 * (p.x + q.x * 420. - went) / 5600.), 14.) * smoothstep(-.1, .7, q.y) * rush;
    float env = .05 + .3 * sky + .75 * lamp + .8 * pass, fres = .07 + .93 * pow(1. - nv, 4.);
    vec3 c;
    if (mat > 1.5) c = vec3(1., .69, .27) * (env + .05 + .12 * key) + vec3(.25) * lamp * lamp;
    else if (mat > .5) {
      // Satin graphite: nearly black, shaped by a crisp strip light above, a low side light and a cool edge
      float strip = smoothstep(.3, .42, q.y) * (1. - smoothstep(.56, .8, q.y)), low = exp(-pow((q.y - .1) / .13, 2.)) * smoothstep(.3, .9, abs(q.z));
      c = mix(vec3(.017, .018, .021), vec3(.082, .085, .092), clamp(key * .8 + tone * .2, 0., 1.))
        + vec3(.95, .97, 1.) * (strip * .17 + low * .2 + pass * .08 + env * .5 * pow(1. - nv, 5.)) + vec3(.2, .42, .6) * pow(1. - nv, 4.) * .22;
    }
    else c = mix(body, lit, clamp(key * .3 + tone * .25, 0., 1.)) + ink * env * fres * .6;
    return mix(c, back, clamp(-tone, 0., 1.) * .8);
  }`;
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
    // Works out the state of every cell once, into a small picture the other programs look things up in
    cook: [`#version 300 es
      void main(){ gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }`,
      `#version 300 es
      precision highp float; uniform highp sampler2D hubs; out vec4 o;` + NANO + `
      void main(){
        ivec2 at = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(cells, ivec2(at.x * 3, at.y), 0); o = vec4(0.);
        if (a.w < -5.) return;
        float h = texelFetch(hubs, at, 0).r * 255.;
        float q = stateAt(a.xyz, texelFetch(cells, ivec2(at.x * 3 + 1, at.y), 0).w, h > 1.5 ? 465. : h > .5 ? 105. : 0.);
        float v = floor(clamp((q + 1.) / 5., 0., 1.) * 65535. + .5), hi = floor(v / 256.);
        o = vec4(hi / 255., (v - hi * 256.) / 255., 0., 1.);
      }`],
    // Finished bodywork. A cell is painted only once its plate has locked in.
    face: [HEAD + NANO + `
      layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float t; layout(location=3) in vec2 g; layout(location=4) in float w;
      out vec3 vn, vp, lp; out float tone, f, flow; out vec2 uv; flat out float mat;
      void main(){
        vec3 a = p; float d = melt * 1.25 - w;
        // Molten gold: a swollen bead at the tip, ripples behind it that die away as it sets
        if (w >= 0. && d > 0. && d < 1.2) a += n * (1.1 * exp(-pow((d - .07) / .05, 2.)) + .5 * sin(d * 46. - time * 5.) * exp(-d * 9.) - 1.2 * exp(-d * 60.));
        vp = place(a); vn = turn(n); lp = p; flow = w; uv = g; mat = floor((t + 2.) / 4.); tone = t - mat * 4.; f = haze(vp); gl_Position = M * vec4(vp, 1.);
      }`,
      `#version 300 es
      precision highp float; in vec3 vn, vp, lp; in float tone, f, flow; in vec2 uv; flat in float mat; uniform vec3 eye; out vec4 o;` + NANO + HEX + PAINT + `
      void main(){
        float heat = 0., shade = 1., far = max(fwidth(uv.x) * 1.732, fwidth(uv.y) * 1.5);
        vec4 h = hexAt(uv); float edge = hexEdge(h.zw), seed = .5;
        vec3 n = normalize(vn), v = normalize(eye - vp);
        if (flow >= 0.) {
          float d = melt * 1.25 - flow - cloud(lp * .32 + time * .5) * .05;
          if (d < 0.) discard;
          heat = exp(-d * 7.) * 1.15;
          n = normalize(n + (vec3(cloud(lp * .5 + time), cloud(lp * .5 - time), cloud(lp * .5 + 9.)) - .5) * exp(-d * 5.) * .9);
        } else if (front < 850.) {
          ivec2 at = ivec2(int(h.x) * 3, int(h.y));
          seed = texelFetch(cells, at + ivec2(1, 0), 0).w;
          float q = texelFetch(cells, at, 0).w < -5. ? state(lp, seed) : ripeness(ivec2(h.xy));
          if (q < 1.) discard;
          // Looking through an opening at the inside of a panel: leave it as blueprint
          if (hub == 0. && texelFetch(cells, at + ivec2(2, 0), 0).w != 0. && dot(n, v) < -.12) discard;
          heat = exp(-(q - 1.) * 9.);
        } else seed = texelFetch(cells, ivec2(int(h.x) * 3 + 1, int(h.y)), 0).w;
        // Up close the paint still shows its honeycomb: a fine seam, and plates that never sit quite alike
        float close = clamp(1.25 - far * 7., 0., 1.);
        n = normalize(n * sign(dot(n, v) + 1e-6) + (vec3(seed, fract(seed * 7.3), fract(seed * 13.7)) - .5) * .035 * close);
        vec3 c = paint(n, v, vp, mat, tone);
        float seam = 1. - smoothstep(.012, .028 + far, edge);
        c *= 1. - seam * close * (flow >= 0. ? .13 * smoothstep(.9, 1.6, melt) : mat > 1.5 ? .15 : .3);
        c += hot(heat) * heat * (flow >= 0. ? .75 : .16 + .7 * (1. - smoothstep(.03, .07 + far, edge)));
        o = vec4(mix(back, c, f), 1.);
      }`],
    // Glass body of the blueprint: nothing but its edges
    ghost: [HEAD + NANO + `
      layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=3) in vec2 g;
      out vec3 vn, vp; out vec2 uv; out float a;
      void main(){ vp = place(p); vn = turn(n); uv = g; a = haze(vp) * smoothstep(0., .08, sketch * 1.1 - drawn(p)); gl_Position = M * vec4(vp, 1.); }`,
      `#version 300 es
      precision highp float; in vec3 vn, vp; in vec2 uv; in float a; uniform vec3 eye; uniform float inner; out vec4 o;` + HEX + `
      void main(){
        float e = 1. - abs(dot(normalize(vn), normalize(eye - vp))), far = max(fwidth(uv.x) * 1.732, fwidth(uv.y) * 1.5);
        float socket = (1. - smoothstep(.01, .02 + far, hexEdge(hexAt(uv).zw))) * clamp(1.3 - far * 8., 0., 1.) * (1. - inner);
        o = vec4(mix(vec3(.16, .55, .9), vec3(.35, .8, 1.), max(inner, socket)), a * (pow(e, 5.) * mix(.17, .12, inner) + .016 + socket * .15));
      }`],
    // Plates in flight: real hexagons that stream along the body, flip over and drop into their own cell
    plate: [HEAD + NANO + `
      layout(location=0) in float id;
      out vec3 vn, vp; out vec2 hx; out float q; flat out float mat, tone, seed;
      void main(){
        int i = int(id), y = i / ${WIDE}, x = (i - y * ${WIDE}) * 3;
        q = ripeness(ivec2(i - y * ${WIDE}, y));
        gl_Position = vec4(2., 2., 2., 1.);
        if (q <= .12 || q >= 1.) return;
        vec4 a = texelFetch(cells, ivec2(x, y), 0), b = texelFetch(cells, ivec2(x + 1, y), 0), c = texelFetch(cells, ivec2(x + 2, y), 0);
        seed = b.w; float dice = (abs(c.w) - .05) / .95;
        vec3 C = place(a.xyz), T = turn(b.xyz), B = turn(c.xyz), up = normalize(cross(T, B)); up *= sign(dot(up, eye - C) + 1e-6);
        vec3 S = vec3(-1., 0., 0.) - up * -up.x; S = length(S) > .2 ? normalize(S) : normalize(T);
        vec3 L = cross(up, S);
        float left = pow(1. - q, 1.7), lane = dot(C, L), hub_ = hub > 0. ? .25 : 1.;
        vec3 move = S * left * (24. + 8. * dice) * hub_                                       // upstream, towards the nose
                  + L * (((floor(lane / 13.) + .5) * 13. - lane) * .8 * smoothstep(0., .6, left))   // gathered into streams
                  + up * (left * 2.2 + sin(q * 3.14159) * (1.6 + 1. * dice)) * mix(1., .5, 1. - hub_);
        float w = -left * 3.14159 * (dice > .8 ? 2. : 1.), cs = cos(w), sn = sin(w), grow = smoothstep(.12, .4, q) * mix(.72, 1., smoothstep(.5, 1., q));
        int k = gl_VertexID % 3, n = gl_VertexID / 3; float ang = (float(k == 0 ? 0 : n + k) * 60. + 30.) * .0174533;
        hx = vec2(cos(ang), sin(ang));
        vec3 r = (T * hx.x + B * hx.y) * grow; r = r * cs + cross(L, r) * sn + L * dot(L, r) * (1. - cs);
        vp = C + move + r; vn = up * cs + cross(L, up) * sn;
        mat = floor((a.w + .5)); tone = (a.w - mat) / .4;
        gl_Position = M * vec4(vp, 1.);
      }`,
      `#version 300 es
      precision highp float; in vec3 vn, vp; in vec2 hx; in float q; flat in float mat, tone, seed; uniform vec3 eye; out vec4 o;` + HEX + PAINT + `
      vec3 hot(float h){ return mix(mix(vec3(.2, .08, .015), vec3(.95, .48, .1), smoothstep(0., .55, h)), vec3(1., .78, .4), smoothstep(.5, 1., h)); }
      void main(){
        vec3 v = normalize(eye - vp), n = normalize(vn); n *= sign(dot(n, v) + 1e-6);
        float e = hexEdge(hx), w = fwidth(e), rim = 1. - smoothstep(.05, .07 + w * 1.5, e), groove = (1. - smoothstep(0., .03 + w, abs(e - .3))) * clamp(1.2 - w * 5., 0., 1.);
        vec3 c = paint(n, v, vp, mat, tone);
        c = mix(paint(n, v, vp, 0., .6) * 2.4 + .012, c, smoothstep(.45, .85, q));          // bare metal first, its own colour as it lands
        c *= 1. - groove * .45;
        float heat = smoothstep(.25, 1., q);
        c += hot(.25 + .75 * heat) * (rim * (.22 + .6 * heat) + heat * heat * .14);
        o = vec4(c, 1.);
      }`],
    // A small soft light on each plate as it locks, so only the build edge glows
    spark: [HEAD + NANO + `
      layout(location=0) in float id; out vec2 g; out float a;
      void main(){
        int i = int(id), y = i / ${WIDE}, x = (i - y * ${WIDE}) * 3;
        float q = ripeness(ivec2(i - y * ${WIDE}, y));
        a = smoothstep(.72, 1., q) * (1. - smoothstep(1., 1.3, q)); gl_Position = vec4(2., 2., 2., 1.);
        if (a <= .01) return;
        vec4 c = texelFetch(cells, ivec2(x, y), 0);
        g = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
        vec4 P = M * vec4(place(c.xyz), 1.); vec4 Q = M * vec4(place(c.xyz) + vec3(0., 1., 0.), 1.);
        float px = distance(P.xy / P.w * screen, Q.xy / Q.w * screen) / screen.y;
        P.xy += g * vec2(screen.y / screen.x, 1.) * min(px * 4.5, .02) * P.w; P.z -= .02 * P.w; gl_Position = P;
      }`,
      `#version 300 es
      precision highp float; in vec2 g; in float a; out vec4 o;
      void main(){ float d = max(0., 1. - dot(g, g)); o = vec4(1., .45, .1, d * d * d * a * .06); }`],
    line: [HEAD + NANO + LINE + `
      layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in float k;
      uniform vec3 ink, red; uniform float inner, drafting;
      const vec3 blue = vec3(.55, .88, 1.);
      void main(){
        vec3 A = place(a), B = place(b), m = (a + b) * .5;
        float late = sketch * 1.1 - (k > 9.5 ? (k - 10.) : drawn(m)), show = smoothstep(0., .03, late), pen = exp(-late * 22.) * (1. - smoothstep(.98, 1., sketch));
        if (late <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        if (k > 9.5) { segment(A, B, .8, vec4(mix(CYAN, vec3(1.), pen), (.3 + pen * .7) * drafting), 0.); return; }
        float done = inner > .5 ? 0. : front > 850. ? 1. : smoothstep(.85, 1.15, state(m, .5));
        if (k > 3.5) { segment(A, B, k > 5.5 ? 15. : k > 4.5 ? 7. : 2.4, vec4(k > 4.5 ? blue * vec3(.6, .95, 1.) : mix(blue, vec3(1.), .5), show * (k > 5.5 ? .1 : k > 4.5 ? .24 : 1.)), 0.); return; }
        bool fine = k > .5 && k < 1.5;
        // In the blueprint, nearer lines are brighter, so the depth stays readable
        float deep = clamp(.62 + dot(mix(A, B, .5) - vec3(280., 45., 0.), normalize(eye - vec3(280., 45., 0.))) / 260., .2, 1.);
        vec4 paper = vec4(mix(mix(CYAN, vec3(.86, .97, 1.), inner * .6), vec3(1.), pen), (fine ? .2 : inner > .5 ? .6 * drafting : .46) * deep * show + pen * .5);
        vec4 paintLine = vec4(k > 1.5 && k < 2.5 ? red : ink, fine ? .2 : k > 1.5 ? .8 : .56);
        float px = fine ? .7 : k > 1.5 ? 1.7 : 1.15;
        segment(A, B, mix(fine ? .55 : .85, px, done), mix(paper, paintLine, done), fine ? 0. : 1.);
      }`, LINE_FS],
    // Outlines of rounded shapes: where the surface turns away from the viewer
    rim: [HEAD + NANO + LINE + `
      layout(location=0) in vec3 p0; layout(location=1) in vec3 p1; layout(location=2) in vec3 p2;
      layout(location=3) in vec3 n0; layout(location=4) in vec3 n1; layout(location=5) in vec3 n2;
      uniform vec3 ink; uniform float inner, drafting;
      void main(){
        float late = sketch * 1.1 - drawn(p0);
        if (late <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec3 a = place(p0), b = place(p1), c = place(p2);
        float x = dot(turn(n0), eye - a), y = dot(turn(n1), eye - b), z = dot(turn(n2), eye - c);
        if ((x > 0.) == (y > 0.) && (y > 0.) == (z > 0.)) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec3 q, r;
        if ((x > 0.) != (y > 0.) && (y > 0.) != (z > 0.)) { q = mix(a, b, x / (x - y)); r = mix(b, c, y / (y - z)); }
        else if ((x > 0.) != (y > 0.)) { q = mix(a, b, x / (x - y)); r = mix(a, c, x / (x - z)); }
        else { q = mix(b, c, y / (y - z)); r = mix(a, c, x / (x - z)); }
        float done = inner > .5 ? 0. : front > 850. ? 1. : smoothstep(.85, 1.15, state(p0, .5)), pen = exp(-late * 22.) * (1. - smoothstep(.98, 1., sketch));
        float deep = clamp(.7 + dot(a - vec3(280., 45., 0.), normalize(eye - vec3(280., 45., 0.))) / 260., .28, 1.);
        segment(q, r, mix(1.25, 1.6, done), mix(vec4(mix(vec3(.66, .93, 1.), vec3(1.), pen), (inner > .5 ? .7 * drafting : .95) * deep * smoothstep(0., .03, late)), vec4(ink, .85), done), 1.);
      }`, LINE_FS],
    text: [HEAD + NANO + `
      layout(location=0) in vec3 p; layout(location=1) in vec2 t; out vec2 uv; out float f; out vec3 lp;
      void main(){ vec3 q = place(p); f = haze(q) * alpha; q += (eye - q) * min(.004, .5 / distance(q, eye)); uv = t; lp = p; gl_Position = M * vec4(q, 1.); }`,
      `#version 300 es
      precision highp float; in vec2 uv; in float f; in vec3 lp; uniform sampler2D tex; uniform vec3 ink; out vec4 o;` + NANO + HEX + `
      void main(){
        float heat = 0.;
        if (front < 850.) {
          vec2 g = uv * vec2(2048., 1024.) / vec2(34., 29.5); vec4 h = hexAt(g);
          vec2 dx = dFdx(g), dy = dFdy(g), to = -h.zw / vec2(1.7320508, 1.5); float det = dx.x * dy.y - dx.y * dy.x;
          vec2 k = abs(det) > 1e-7 ? vec2(to.x * dy.y - to.y * dy.x, dx.x * to.y - dx.y * to.x) / det : vec2(0.);
          float q = state(lp + dFdx(lp) * k.x + dFdy(lp) * k.y, chance(vec3(h.xy, 3.))) - .32;       // just after the paint beneath
          if (q < 1.) discard;
          heat = exp(-(q - 1.) * 5.);
        }
        o = vec4(ink + hot(heat) * heat, texture(tex, uv).a * f * .92);
      }`],
    paper: [`#version 300 es
      void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., .9999, 1.); }`,
      `#version 300 es
      precision highp float; uniform vec3 back, ink; uniform vec2 screen; out vec4 o;
      void main(){
        // Near-black navy, slightly lighter low behind the car
        vec2 c = gl_FragCoord.xy / screen - vec2(.5, .52);
        float g = exp(-dot(c * vec2(1.3, 2.4), c * vec2(1.3, 2.4)) * 2.);
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5;
        o = vec4(back + vec3(.012, .04, .085) * g + n * .005, 1.);
      }`],
    // Race track: everything is a function of distance travelled, blurred by speed
    road: [`#version 300 es
      uniform mat4 M; out vec2 g;
      void main(){ g = vec2(mix(-6000., 6000., float(gl_VertexID & 1)), mix(-1800., 1800., float(gl_VertexID >> 1))); gl_Position = M * vec4(g.x, 0., g.y, 1.); }`,
      `#version 300 es
      precision highp float; in vec2 g; uniform vec3 eye, back, ink, red; uniform float went, blur, shift, rush; out vec4 o;
      float area(float x, float d){ return floor(x) * d + min(fract(x), d); }
      float dash(float x, float period, float d, float w){ w = max(w, .5) / period; x /= period; return clamp((area(x + w * .5, d) - area(x - w * .5, d)) / w, 0., 1.); }
      float strip(float z, float a, float b, float w){ return clamp((z - a) / w + .5, 0., 1.) * clamp((b - z) / w + .5, 0., 1.); }
      float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float x = g.x - went, z = abs(g.y), wx = fwidth(g.x) + blur, wz = max(fwidth(g.y), .01);
        float far = distance(vec3(g.x, 0., g.y), eye);
        // Engineering grid: 20 cm and 1 m squares. At speed the cross lines blur away by themselves.
        vec3 cyan = vec3(.3, .7, 1.);
        float wg = max(fwidth(g.y), .02), tiny = clamp(1.6 - max(fwidth(g.x), wg) / 5., 0., 1.);
        float squares = max(dash(x + .3, 20., .03, wx), dash(g.y + .3, 20., .03, wg)) * .16 * tiny, metres = max(dash(x + .6, 100., .012, wx), dash(g.y + .6, 100., .012, wg)) * .55;
        vec3 paperC = back + cyan * (squares + metres) * .34, c = back + ink * .022;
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
        c = mix(c, mix(ink * .8, vec3(.07, .08, .1), k), strip(z, 514., 590., wz) * .85);
        c = mix(c, back, smoothstep(590., 600., z) * .75);
        c = mix(c, ink, step(600., z) * dash(x, 1750., .02, wx) * .5);
        c = mix(paperC, c + cyan * dash(g.y + .6, 100., .012, wg) * .05, rush);
        // Shadow under the car
        vec2 q = vec2(max(abs(g.x - shift - 285.) - 235., 0.), max(z - 62., 0.));
        c *= 1. - .8 * exp(-dot(q, q) / 900.) * mix(.35, 1., rush);
        o = vec4(c, (1. - smoothstep(700., 3600., far)) * (1. - smoothstep(700., 1700., z)));
      }`],
    // Lights along the barriers, stretched into streaks by speed
    wall: [`#version 300 es
      uniform mat4 M; out vec3 g;
      void main(){ int i = gl_VertexID % 6, k = i == 0 ? 0 : i == 1 || i == 3 ? 1 : i == 2 || i == 4 ? 2 : 3; g = vec3(k % 2 == 0 ? -6000. : 6000., k > 1 ? 230. : 0., gl_VertexID < 6 ? 640. : -640.); gl_Position = M * vec4(g, 1.); }`,
      `#version 300 es
      precision highp float; in vec3 g; uniform vec3 eye, ink, red; uniform float went, blur, lights, rush; out vec4 o;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      void main(){
        float row = floor(g.y / 23.), x = g.x - went + hash(vec2(row, sign(g.z) + 3.)) * 2800., cell = mod(floor(x / 2800.), 30.);
        float a = hash(vec2(cell, row * 7. + sign(g.z))), b = hash(vec2(cell + 41., row)), len = mix(420., 1500., b);
        float t = mod(x, 2800.) - a * (2800. - len), s = smoothstep(0., len * .25, t) * (1. - smoothstep(len * .8, len, t));
        float wy = fwidth(g.y), y = abs(mod(g.y, 23.) - 11.5), line = clamp((1.1 + wy * .5 - y) / wy, 0., 1.) * min(1., 2.2 / wy);
        float far = distance(g, eye);
        float k = s * line * step(.35, a) * (1. - smoothstep(1200., 5200., far)) * (1. - smoothstep(250., 520., eye.z * sign(g.z))) * min(1., blur / 60.);
        k *= .5 * lights;
        // The grid carries on up both sides, which gives the space its depth
        vec2 e = abs(fract(vec2(g.x - went, g.y) / 100. + .5) - .5) * 100., we = max(fwidth(g.xy), .02);
        float sq = max(clamp((.5 + we.x * .5 - e.x) / we.x, 0., 1.) * min(1., 1.4 / we.x) * (1. - rush), clamp((.5 + we.y * .5 - e.y) / we.y, 0., 1.) * min(1., 1.4 / we.y));
        sq *= .16 * (1. - smoothstep(900., 4200., far)) * (1. - smoothstep(60., 230., g.y)) * (1. - smoothstep(250., 520., eye.z * sign(g.z))) * mix(1., .35, rush);
        vec3 s_ = b > .8 ? vec3(.5, .85, 1.) : b > .45 ? red : ink;
        o = vec4(mix(vec3(.3, .7, 1.), s_, k / max(k + sq, 1e-4)), k + sq);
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
  const SLOT = { x: 528.2, bottom: 82, half: 47 };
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

  // all: wait for every shader. Otherwise start once the blueprint can be drawn; paint joins when ready.
  // loaded: the promise from load(), so shaders and shapes are prepared side by side.
  async function create(canvas, all, loaded) {
    // First ask for real graphics hardware; if there is none, take what there is and say so
    const want = { antialias: true, alpha: false, powerPreference: 'high-performance' };
    let gl = canvas.getContext('webgl2', { ...want, failIfMajorPerformanceCaveat: true }), slow = false;
    if (!gl) { gl = canvas.getContext('webgl2', { ...want, antialias: false }); slow = true; }
    if (!gl) return null;
    const id = gl.getExtension('WEBGL_debug_renderer_info');
    if (/swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(id ? id.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) slow = true;
    const side = gl.getExtension('KHR_parallel_shader_compile'), progs = {}, waiting = new Map();
    for (const k in SHADERS) {
      const pr = gl.createProgram();
      SHADERS[k].forEach((src, i) => { const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); });
      gl.linkProgram(pr); waiting.set(k, pr);
    }
    let broken = false;
    const collect = () => {
      for (const [k, pr] of waiting) {
        if (side && !gl.getProgramParameter(pr, side.COMPLETION_STATUS_KHR)) continue;
        waiting.delete(k);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn(k, gl.getProgramInfoLog(pr), ...gl.getAttachedShaders(pr).map(s => gl.getShaderInfoLog(s))); broken = true; continue; }
        const u = {};
        for (let i = 0; i < gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(pr, i).name; u[n] = gl.getUniformLocation(pr, n); }
        progs[k] = { pr, u };
      }
      return broken || (all ? !waiting.size : ['paper', 'road', 'wall', 'line', 'rim', 'ghost'].every(k => progs[k]));
    };
    while (!collect()) if (gl.isContextLost()) return null; else await new Promise(ok => setTimeout(ok, 16));
    await loaded;
    if (broken || !model) return null;
    const vao = (data, sizes, each) => {
      const v = gl.createVertexArray(), stride = sizes.reduce((a, b) => a + b);
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      let o = 0;
      sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride * 4, o * 4); if (each) gl.vertexAttribDivisor(i, 1); o += s; });
      return { v, n: data.length / stride, buf: gl.getParameter(gl.ARRAY_BUFFER_BINDING), sizes, stride, at: 0 };
    };
    const parts = {};
    for (const k of GROUPS) {
      const m = model.groups[k];
      parts[k] = { face: vao(m.faces, [3, 3, 1, 2, 1]), line: vao(m.lines, [3, 3, 1], true), rim: vao(m.tris, [3, 3, 3, 3, 3, 3], true), text: vao(m.decals, [3, 2]), plate: vao(m.plates, [1], true) };
    }
    const none = gl.createVertexArray();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, WIDE * 3, model.cells.rows, 0, gl.RGBA, gl.FLOAT, model.cells.data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    const small = (unit, w, h, inner, format, data) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.UNSIGNED_BYTE, data); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      return t;
    };
    small(2, WIDE, model.cells.rows, gl.R8, gl.RED, model.cells.hubs);
    const pan = gl.createFramebuffer(), ripe = small(3, WIDE, model.cells.rows, gl.RGBA8, gl.RGBA, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pan); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ripe, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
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
       went (distance driven), blur (cm per frame), spin (wheel turn per frame), lights (barrier streaks 0..1),
       build (0 blank paper, .22 drawn, .7 hero, 1 finished), live (self-repair 0..1), time (seconds), rush (0 parked .. 1 at speed), fog (distance), slot (colour or null), weight (line thickness), light (true on a slow device) */
    let cooked = '';
    draw.slow = slow;
    const NAMES = { face: 'faces', line: 'lines', rim: 'tris', plate: 'plates' };
    // The stretches of a part worth drawing: on screen, and for outlines and plates, with something to show
    function visible(k, kind, planes, eye, shift, front, live) {
      const marks = model.groups[k][NAMES[kind] + 'Marks'], per = BLOCK[NAMES[kind]], total = parts[k][kind].n / (kind === 'face' ? 3 : 1), hub = k === 'front' ? 105 : k === 'rear' ? 465 : 0, runs = [];
      const spare = kind === 'plate' ? 46 : k === 'flap' ? 16 : 3;       // room for plates in flight, the moving flap, line thickness
      next: for (let b = 0, i = 0; i < marks.length; b++, i += 10) {
        if (kind === 'plate') {
          if (front < marks[i + 8]) continue;                             // not reached yet
          if (front - marks[i + 9] - 77 > 58 * (live ? .5 + 4.5 / (1 + 2 * live) : 1)) continue;    // locked for good
        }
        let x = marks[i], y = marks[i + 1], z = marks[i + 2], r = marks[i + 3] + spare;
        if (hub) { r += Math.hypot(x - hub, y - 36); x = hub; y = 36; }  // wheels turn
        x += shift;
        for (const p of planes) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) continue next;
        if (kind === 'rim' && !hub && k !== 'flap') {
          // An outline only runs where the surface is side-on to the camera
          const dx = eye[0] - x, dy = eye[1] - y, dz = eye[2] - z, far = Math.hypot(dx, dy, dz), stray = marks[i + 7] + Math.asin(min(1, r / far)) + .02;
          if (stray < PI / 2 && Math.abs(dx * marks[i + 4] + dy * marks[i + 5] + dz * marks[i + 6]) / far > sin(stray)) continue;
        }
        const last = runs[runs.length - 1], from = b * per, to = min(total, from + per);
        if (last && from - last[1] <= per) last[1] = to; else runs.push([from, to]);
      }
      return runs;
    }
    // Draws only those stretches
    function sweep(f, runs, verts) {
      gl.bindVertexArray(f.v);
      for (const [from, to] of runs) {
        if (!verts) { gl.drawArrays(gl.TRIANGLES, from * 3, (to - from) * 3); continue; }
        if (f.at !== from) {
          f.at = from; gl.bindBuffer(gl.ARRAY_BUFFER, f.buf);
          let o = from * f.stride;
          f.sizes.forEach((s, i) => { gl.vertexAttribPointer(i, s, gl.FLOAT, false, f.stride * 4, o * 4); o += s; });
        }
        gl.drawArraysInstanced(verts > 4 ? gl.TRIANGLES : gl.TRIANGLE_STRIP, 0, verts, to - from);
      }
    }
    return draw;
    function draw(o) {
      if (waiting.size) collect();
      const step = (a, b) => clamp((P - a) / (b - a), 0, 1), P = o.build ?? 1, live = o.live || 0;
      const sketch = step(0, .2), front = P <= .7 ? lerp(-6, 384, step(.13, .7)) : lerp(384, 960, step(.7, 1)), melt = step(.5, .7) * 1.35 + step(.7, 1);
      const drafting = min(1, step(0, .02)) * (1 - step(.8, .95)), xray = P < 1, rush = o.rush ?? 1;
      const w = canvas.width, h = canvas.height, M = camera(o.cam, w, h), C = o.C;
      gl.viewport(0, 0, w, h);
      gl.depthMask(true); gl.disable(gl.BLEND);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const use = k => {
        const { pr, u } = progs[k];
        gl.useProgram(pr);
        if (u.M) gl.uniformMatrix4fv(u.M, false, M);
        if (u.eye) gl.uniform3fv(u.eye, o.cam.eye);
        if (u.screen) gl.uniform2f(u.screen, w, h);
        if (u.scale) gl.uniform1f(u.scale, o.dpr * (o.weight || 1));
        if (u.fog) gl.uniform1f(u.fog, o.fog);
        const set = (n, v) => { if (u[n]) gl.uniform1f(u[n], v); };
        if (u.cells) gl.uniform1i(u.cells, 1);
        if (u.hubs) gl.uniform1i(u.hubs, 2);
        if (u.ripe) gl.uniform1i(u.ripe, 3);
        set('front', front); set('melt', melt); set('sketch', sketch); set('live', live); set('time', (o.time || 0) % 1000); set('drafting', drafting); set('rush', rush); set('inner', 0); set('hub', 0);
        if (u.went) gl.uniform1f(u.went, (o.went || 0) % 84000);
        if (u.blur) gl.uniform1f(u.blur, o.blur || 0);
        for (const c of ['back', 'body', 'lit', 'ink', 'red']) if (u[c]) gl.uniform3fv(u[c], C[c]);
        return u;
      };
      const row = i => [M[i], M[4 + i], M[8 + i], M[12 + i]], [X, Y, Z, W] = [0, 1, 2, 3].map(row);
      const planes = [[X, 1], [X, -1], [Y, 1], [Y, -1], [Z, 1]].map(([v, s]) => { const p = W.map((w_, i) => w_ + v[i] * s), l = Math.hypot(p[0], p[1], p[2]); return p.map(c => c / l); });
      const seen = {}, show = (k, kind) => seen[k + kind] ??= visible(k, kind, planes, o.cam.eye, o.shift || 0, front, live);
      const wheel = k => k === 'front' || k === 'rear', shots = o.spin ? (o.light ? 2 : 6) : 1;
      const pose = (u, k, i = 0) => {
        const a = k === 'flap' ? flapAngle(o.open) : wheel(k) ? (o.roll || 0) + (o.spin || 0) * i / shots : 0;
        const p = k === 'flap' ? HINGE : k === 'front' ? [105, 36] : k === 'rear' ? [465, 36] : [0, 0];
        if (u.hub) gl.uniform1f(u.hub, wheel(k) ? p[0] : 0);
        if (u.inner) gl.uniform1f(u.inner, k === 'inner' ? 1 : 0);
        gl.uniform2f(u.piv, ...p); gl.uniform2f(u.rot, cos(a), sin(a));
        gl.uniform1f(u.shift, o.shift || 0);
        if (u.alpha) gl.uniform1f(u.alpha, wheel(k) && shots > 1 ? (o.light ? .6 : .26) : 1);
      };

      gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(none);
      const recipe = [front, live, live ? o.time : 0].join();
      if (P > .13 && front < 850 && progs.cook && cooked !== recipe) {
        cooked = recipe;
        // The picture can't be read while it is being drawn into
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, pan); gl.viewport(0, 0, WIDE, model.cells.rows);
        use('cook'); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
        gl.bindTexture(gl.TEXTURE_2D, ripe); gl.activeTexture(gl.TEXTURE0);
      }
      const building = P > .13 && front < 850 && cooked, painted = building || front >= 850;
      use('paper'); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const road = use('road');
      gl.uniform1f(road.shift, o.shift || 0);
      gl.enable(gl.BLEND); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      { gl.uniform1f(use('wall').lights, o.lights ?? 1); gl.drawArrays(gl.TRIANGLES, 0, 12); }
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      let u;
      if (progs.face && painted) { u = use('face'); for (const k of SOLID) { pose(u, k); sweep(parts[k].face, show(k, 'face')); } }
      if (building && progs.plate) {
        u = use('plate');
        for (const k of SOLID) { pose(u, k); sweep(parts[k].plate, show(k, 'plate'), 12); }
      }
      if (o.slot && progs.slot) {
        u = use('slot'); gl.bindVertexArray(none);
        gl.uniform4f(u.box, SLOT.bottom + 1.4 * (1 - min(1, o.open * 8)), slotTop(o.open), SLOT.half, 0); gl.uniform3fv(u.glow, o.slot);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.enable(gl.BLEND); gl.depthMask(false);
      if (xray) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        u = use('ghost'); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(3, 3);          // stay behind finished paint
        for (const k of drafting ? [...SOLID, 'inner'] : SOLID) { pose(u, k); sweep(parts[k].face, show(k, 'face')); }
        gl.polygonOffset(1, 1); gl.disable(gl.POLYGON_OFFSET_FILL);
        if (building && !o.light && progs.spark) { u = use('spark'); for (const k of SOLID) { pose(u, k); sweep(parts[k].plate, show(k, 'plate'), 4); } }
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }
      // Spinning wheels are drawn several times along their turn, like an open shutter
      if (progs.text) u = use('text');
      if (progs.text) for (const k of GROUPS) { const f = parts[k].text; if (!f.n) continue; gl.bindVertexArray(f.v); for (let i = 0; i < (wheel(k) ? shots : 1); i++) { pose(u, k, i); gl.drawArrays(gl.TRIANGLES, 0, f.n); } }
      for (const n of ['line', 'rim']) {
        u = use(n);
        for (const k of drafting ? GROUPS : SOLID) { const f = parts[k][n], runs = f.n ? show(k, n) : []; if (!runs.length) continue; for (let i = 0; i < (wheel(k) && n === 'line' ? shots : 1); i++) { pose(u, k, i); if (n === 'rim') gl.uniform1f(u.alpha, 1); sweep(f, runs, 4); } }
      }
      // Screen position (0..1) of a point on the car, for the labels
      return p => { const q = [0, 1, 3].map(i => M[i] * p[0] + M[4 + i] * p[1] + M[8 + i] * p[2] + M[12 + i]); return [(q[0] / q[2] + 1) / 2, (1 - q[1] / q[2]) / 2, q[2]]; };
    }
  }
  const size = () => { const r = {}; for (const k of GROUPS) r[k] = { faces: model.groups[k].faces.length / 30, lines: model.groups[k].lines.length / 7, plates: model.groups[k].plates.length }; return r; };
  return { load, build, create, SLOT, spline, hex, clamp, lerp, rad, size };
}
window.RaceCar = raceCar();
