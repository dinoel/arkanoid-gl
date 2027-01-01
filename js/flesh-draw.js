'use strict';
// Как выглядит живой корабль («Инкубатор»). Правила — flesh.js, органы — holds.js, материалы и корпус — flesh-gl.js.
// Каждая клетка дышит, трясётся от ударов и обжимает утонувший в ней мяч (form). В мешках плещется и кипит жижа, в яйцах шевелятся зародыши,
// глаза следят за мячом и моргают. Из складок корпуса высовываются черви и прячутся от мяча; снизу и с органов тянется слюна, капли висят
// на стенках и сползают. Вместо рубки — огромный глаз.
(function (AK) {
  const { R, U } = AK, { clamp, TAU, lerp, smooth } = U, M = AK.FleshGL.M;
  const Z = AK.FleshDraw = {};
  const own = (i, k) => U.hash(i, k, 53), fract = x => x - Math.floor(x);
  const GOO = [0.34, 0.90, 0.13], BILE = [0.78, 0.82, 0.18], MEAT = [0.62, 0.20, 0.30], DEAD = [0.30, 0.10, 0.17], WORM = [0.98, 0.72, 0.52], HORN = [0.085, 0.040, 0.075];
  const on = (k = 0.94, x = 0, y = 0) => { R.meat(true); R.lit(R.gi ? k : 0, x, y, 1); }, flat = () => R.lit(0), off = () => { R.meat(false); flat(); };
  const tint = (c, k, a = 0) => R.tint(c[0] * k, c[1] * k, c[2] * k, a);
  Z.off = off;

  // ---------- Слизь ----------
  const pts = new Float32Array(150);
  function glob(x, y, r, ux = 0, uy = 1, z = 1, c = GOO, a = 1) { const l = r * Math.sqrt(z), w = r / Math.sqrt(z); tint(c, 1, a); R.meatDisc(M.SLIME, x, y, ux * l, uy * l, -uy * w, ux * w, x, y); }
  // Нить от точки к точке: посередине тоньше, по ней сползает утолщение; drop — капля на конце (во сколько раз толще нити)
  function strand(x0, y0, x1, y1, w, { a = 1, sag = 0, drop = 0, thin = 0.55, c = GOO, seed = 0 } = {}) {
    const n = 11, t = AK.G.time, run = fract(t * 0.35 + seed);
    for (let i = 0; i < n; i++) { const u = i / (n - 1), e = (u - run) / 0.13; pts[i * 3] = lerp(x0, x1, u) + 1.1 * Math.sin(u * 5 + seed * 9 + t * 0.7) * Math.sin(Math.PI * u); pts[i * 3 + 1] = lerp(y0, y1, u) + sag * Math.sin(Math.PI * u); pts[i * 3 + 2] = w * (1 - thin * Math.sin(Math.PI * Math.min(1, u * 0.5 + (drop ? 0.12 : 0)) * (drop ? 1 : 2)) + 0.28 * Math.exp(-e * e)) * (i ? i === 1 ? 1.12 : 1 : 0.2); }
    tint(c, 1, a); R.meatStrip(M.SLIME, pts, n, seed * 50);
    if (drop) glob(x1, y1 + w * drop * 0.5, w * drop, 0, 1, 1.25, c, a);
  }

  // ---------- Форма клетки сейчас ----------
  // Контур гуще, чем у столкновений: вмятина от мяча должна быть гладкой
  const V = new Float32Array(160), fine = k => {
    if (k.fine) return k.fine;
    const v = k.local, o = []; for (let i = 0; i < v.length; i += 2) { const x = v[i], y = v[i + 1], u = v[(i + 2) % v.length], w = v[(i + 3) % v.length], n = Math.max(1, Math.min(3, Math.round(Math.hypot(u - x, w - y) / 9))); for (let j = 0; j < n; j++) o.push(lerp(x, u, j / n), lerp(y, w, j / n)); }
    if (k.flesh !== 'tooth' && k.flesh !== 'eye') { // край бугристый: ни одной прямой
      let way = 0; for (let i = 0; i < v.length; i += 2) way += Math.hypot(v[(i + 2) % v.length] - v[i], v[(i + 3) % v.length] - v[i + 1]);
      const a = Math.max(3, Math.round(way / 52)), b = Math.max(5, Math.round(way / 27)), p = k.phase; for (let i = 0; i < o.length; i += 2) { const q = Math.atan2(o[i + 1], o[i]), l = Math.hypot(o[i], o[i + 1]) || 1, d = 1 + (1.5 * Math.sin(a * q + p * 3) + 1.1 * Math.sin(b * q + p * 7) - 0.3) / l; o[i] *= d; o[i + 1] *= d; }
    }
    return (k.fine = Float32Array.from(o.slice(0, 156)));
  };
  // Возвращает, сколько точек; сами они — в V
  function form(k, t, show) {
    const v = fine(k), n = v.length / 2, j = AK.Flesh.soft(k) ? k.jelly : null, u = j ? j.u : 0, c = Math.cos(k.ang), s = Math.sin(k.ang), b = !AK.Flesh.soft(k) ? 0 : 0.024 * Math.sin(t * 1.6 + (k.bx + k.by) * 0.012 + k.phase * 0.2), cd = u ? Math.cos(j.d) : 0, sd = u ? Math.sin(j.d) : 0, p = j && j.press > 0 ? j : null;
    for (let i = 0; i < n; i++) {
      let x = v[i * 2], y = v[i * 2 + 1], q = 1 + b;
      if (u) { const l = Math.hypot(x, y) || 1, e = (x * cd + y * sd) / l; q += u * (2 * e * e - 1); }
      x *= q * show; y *= q * show;
      if (p) { // мяч вдавил: под ним — ямка по его форме, по краям — валик
        const dx = x - p.px, dy = y - p.py, h = dx * p.nx + dy * p.ny, e = Math.abs(-dx * p.ny + dy * p.nx), r = p.br + 2.5;
        if (h > -p.br * 2.2) { if (e < r) { const d = p.press - p.br + Math.sqrt(r * r - e * e); if (d + h > 0) { x -= p.nx * (d + h); y -= p.ny * (d + h); } } else { const g = (e - p.br * 1.5) / (p.br * 0.65), a = Math.max(0, p.press) * 0.34 * Math.exp(-g * g); x += p.nx * a; y += p.ny * a; } }
      }
      V[i * 2] = k.x + x * c - y * s; V[i * 2 + 1] = k.y + x * s + y * c;
    }
    return n;
  }

  // ---------- Клетка ----------
  const beatOf = (k, t) => { const q = k.pod; if (!q || q.beat === undefined) return 0.5 + 0.5 * Math.sin(t * 1.6 - k.by * 0.02); return Math.min(1, Math.exp(-q.beat * 5) + (q.beat > 0.2 ? 0.6 * Math.exp(-(q.beat - 0.2) * 6) : 0)); };
  Z.brick = (g, k, t, show) => {
    const n = form(k, t, show), f = k.flesh, j = k.jelly, hurt = k.maxHp > 1 ? 1 - k.hp / k.maxHp : 0, press = j && j.press > 0 ? 1 : 0;
    on();
    if (f === 'sac' || f === 'egg') {
      const q = k.pod, sw = clamp(-(q ? q.vx : 0) * 0.004 + (j ? j.v * 0.05 : 0), -0.4, 0.4) + 0.05 * Math.sin(t * 2.1 + k.phase);
      R.tint(fract(k.phase * 0.37 + k.bx * 0.013), 0.5 + 0.5 * sw, f === 'egg' ? 0.16 : 0.42, Math.max(k.flash, 0.5 * press));
      R.meatPoly(f === 'egg' ? M.EGG : M.SAC, V, n, null, k.x, k.y, 0, 0, k.rad * 0.93);
    } else if (f === 'eye') look(g, k, V, n, k.x, k.y, k.rad * 0.95, t, Math.max(press, k.flash > 0.3 ? 1 : 0), hurt);
    else if (f === 'tooth') { tint(k.color, 0.92, 1); R.meatPoly(M.TOOTH, V, n, fine(k), k.x, k.y, k.phase * 83, k.phase * 137, 0); } else if (k.tissue === 'bone') {
      const e = 1 + 0.7 * k.flash; tint(k.color, e); R.meatPoly(M.BONE, V, n, fine(k), k.x, k.y, k.phase * 83, k.phase * 137, 0); if (k.cracks.length) { off(); R.lit(R.gi ? 0.9 : 0, 0, 0, 1); AK.HurtDraw.fissures(k, show); flat(); }
    } else {
      const T = k.tissue, w = k.wounds && k.wounds[k.wounds.length - 1], torn = T === 'slime' ? Math.max(0, 1 - k.hp / (k.maxHp - 1)) : hurt; let x = 0, y = 0;
      if (w && torn > 0) { [x, y] = AK.Flesh.at(k, w[0], w[1]); x = (x - k.x) / k.rad; y = (y - k.y) / k.rad; const l = Math.hypot(x, y); if (l > 0.45) { x *= 0.45 / l; y *= 0.45 / l; } }
      const b = beatOf(k, t), c = k.color, e = 1 + 0.9 * k.flash; on(0.94, x * 7, y * 7); R.tint(c[0] * e, c[1] * e, c[2] * e, torn > 0 && T !== 'mouth' ? 0.62 + 0.55 * torn : 0);
      R.meatPoly(T === 'nerve' ? M.NERVE : T === 'muscle' || T === 'heart' ? M.MUSCLE : M.FLESH, V, n, T === 'muscle' || T === 'heart' ? along(k) : fine(k), k.x, k.y, k.phase * 83, k.phase * 137, T === 'nerve' ? k.spark || 0 : f === 'heart' ? 1.6 * b + 0.3 : b);
      if (T === 'mouth') maw(g, k, t, show, true);
      if (k.coat) coat(k, n, t);
      if (torn > 0) { const px = k.x + x * k.rad, py = k.y + y * k.rad, l = 15 + 10 * Math.sin(t * 0.8 + k.phase * 5); on(); strand(px, py + 3, px, py + l, 3, { drop: 1.5, seed: fract(k.phase) }); } // рана сочится
      if (T === 'heart') { flat(); R.color(1, 0.13, 0.07, 0.10 + 0.26 * b, 1); R.soft(k.x, k.y, k.rad * 1.5); }
      if (T === 'nerve') { flat(); R.color(0.30, 0.55, 1, 0.20 + 0.10 * Math.sin(t * 4 + k.phase) + 0.5 * (k.spark || 0), 1); R.soft(k.x, k.y, k.rad * 1.5); }
    }
    return true;
  };
  // Слой слизи поверх клетки: толстый, снизу набухает и капает
  function coat(k, n, t) {
    on(); for (let i = 0; i < n; i++) { const x = V[i * 2] - k.x, y = V[i * 2 + 1] - k.y, q = 1.07 + 0.03 * Math.sin(t * 1.3 + x * 0.08 + k.phase); V[i * 2] = k.x + x * q; V[i * 2 + 1] = k.y + y * q + Math.max(0, y) * 0.10 * (1 + 0.5 * Math.sin(x * 0.13 + k.phase * 4 + t * 0.5)); }
    R.tint(GOO[0], GOO[1], GOO[2], 0.66); R.meatPoly(M.SLIME, V, n, null, k.x, k.y, 0, 0, 1);
    for (const d of [-0.42, 0.30]) { const p = fract(k.phase * 0.7 + d + 1), [x, y] = AK.Flesh.at(k, d * k.ex, k.ey * 0.80); drip(x, y, 12 + 16 * p, 3, p, t); }
  }
  // ---------- Рот ----------
  // Щель с зубами вдоль клетки. Мяч близко — раскрывается, проглотил — жуёт. back — тёмное нутро и губы; потом поверх мяча — зубы
  const axis = k => { // вдоль чего клетка длиннее: угол, половина длины и ширины
    if (k.axis) return k.axis; const v = k.local; let xx = 0, xy = 0, yy = 0; for (let i = 0; i < v.length; i += 2) { xx += v[i] * v[i]; xy += v[i] * v[i + 1]; yy += v[i + 1] * v[i + 1]; }
    const a = 0.5 * Math.atan2(2 * xy, xx - yy), c = Math.cos(a), s = Math.sin(a); let l = 0, w = 0; for (let i = 0; i < v.length; i += 2) { l = Math.max(l, Math.abs(v[i] * c + v[i + 1] * s)); w = Math.max(w, Math.abs(-v[i] * s + v[i + 1] * c)); } return (k.axis = [a, l, w]);
  };
  // Точки клетки вдоль её длины: так ложатся волокна мышцы
  const along = k => { if (k.along) return k.along; const v = fine(k), a = axis(k)[0] + 0.5 * (own(k.phase * 999 | 0, 77) - 0.5), c = Math.cos(a), s = Math.sin(a), o = new Float32Array(v.length); for (let i = 0; i < v.length; i += 2) { o[i] = v[i] * c + v[i + 1] * s; o[i + 1] = -v[i] * s + v[i + 1] * c; } return (k.along = o); };
  function maw(g, k, t, show, back) {
    const [a0, l, w] = axis(k), a = a0 + k.ang, c = Math.cos(a), s = Math.sin(a), F = AK.Flesh, q = g.mine.flesh.sunk.find(q => q.k === k); let open = 0.30 + 0.05 * Math.sin(t * 2.1 + k.phase);
    if (q) open = q.t < F.IN ? 1 : q.out ? 1.05 : 0.50 + 0.30 * Math.cos((q.t - F.IN) / 0.17 * TAU); else for (const b of g.balls) if (!b.stuck) open = Math.max(open, 0.30 + 0.68 * smooth(clamp(1 - (Math.hypot(b.x - k.x, b.y - k.y) - 46) / 120, 0, 1)));
    if (back) k.gape = (k.gape ?? open) + (open - (k.gape ?? open)) * 0.35;
    const L = l * 0.74 * show, H = Math.min(w * 0.66, L) * k.gape * show, at = (u, v) => [k.x + (u * c - v * s), k.y + (u * s + v * c)];
    if (back) {
      flat(); R.color(0.022, 0.003, 0.008, 1); R.oval(k.x, k.y, c * L, s * L, -s * H, c * H); R.color(0.55, 0.05, 0.05, 0.35 + 0.15 * Math.sin(t * 3 + k.phase), 1); R.soft(k.x, k.y, Math.min(L, H * 1.6));
      on(); const n = 29; for (let i = 0; i < n; i++) { const b = i / (n - 1) * TAU, [x, y] = at((L + 2) * Math.cos(b), (H + 2) * Math.sin(b)); pts[i * 3] = x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = (3.4 + 1.1 * Math.sin(b * 5 + k.phase)) * show; } tint([0.86, 0.34, 0.36], 1); R.meatStrip(M.FLESH, pts, n, k.phase * 40);
    }
    on(); const m = Math.max(4, Math.round(L / 7.5)), tooth = new Float32Array(8);
    for (const d of [-1, 1]) for (let i = 0; i < m; i++) { // два ряда зубов, вразбежку
      const u = ((i + 0.5 + (d > 0 ? 0.25 : -0.25)) / m * 2 - 1) * 0.90, e = H * Math.sqrt(1 - u * u), h = Math.min(11, 4 + w * 0.22) * (0.75 + 0.45 * own(i, d + 60)) * show, b = L / m * 0.62; if (e < 1.5) continue;
      const p = [at(u * L - b, d * (e + 1.5)), at(u * L, d * (e + 2.5)), at(u * L + b, d * (e + 1.5)), at(u * L + 1.5 * Math.sin(i * 3), d * (e - h))]; p.forEach(([x, y], j) => { tooth[j * 2] = x; tooth[j * 2 + 1] = y; });
      R.tint(0.95, 0.90, 0.74, 1); const [mx, my] = at(u * L, d * (e - h * 0.3)); R.meatPoly(M.TOOTH, tooth, 4, null, mx, my, i * 31, d * 17, 0);
    }
  }
  // Нити нерва к тем, кому достанется
  function kin(k) { const now = k.pod ? k.pod.bricks.reduce((n, q) => n + (q.alive ? 1 : 0), 0) : 0; if (!k.kin || k.kinN !== now) { k.kinN = now; k.kin = AK.Flesh.kin(k); } return k.kin; }
  function nerves(g, t) { for (const k of g.bricks) if (k.alive && k.tissue === 'nerve') { on(); kin(k).forEach((q, i) => { const c = [0.32, 0.58, 1], u = fract(t * 0.7 + i * 0.27), dx = q.x - k.x, dy = q.y - k.y, l = Math.hypot(dx, dy) || 1, ax = k.x + dx / l * k.rad * 0.55, ay = k.y + dy / l * k.rad * 0.55, bx = q.x - dx / l * q.rad * 0.15, by = q.y - dy / l * q.rad * 0.15; strand(ax, ay, bx, by, 2 + 2 * (k.spark || 0), { c, thin: 0.3, sag: 15 * Math.sin(i * 2 + 1), seed: i * 0.23 }); glob(lerp(ax, bx, u), lerp(ay, by, u) + 15 * Math.sin(i * 2 + 1) * Math.sin(Math.PI * u), 3.4 * Math.sin(Math.PI * u), dx / l, dy / l, 1.6, [0.6, 0.82, 1]); }); } }
  // Глаз: следит за мячом, моргает. shut — зажмурился
  function look(g, k, v, n, x, y, r, t, shut, hurt) {
    const b = g.balls[0] || g.paddle, dx = b.x - x, dy = b.y - y, l = Math.hypot(dx, dy) || 1, m = Math.min(0.92, l / 260), e = k.look || (k.look = [0, 0, 0.14]), id = k.phase || 1;
    e[0] += (dx / l * m - e[0]) * 0.13; e[1] += (dy / l * m * 0.8 - e[1]) * 0.13;
    const lid = Math.max(shut, smooth(clamp(Math.sin(t * 0.83 + id * 5) * 14 - 13, 0, 1)), 0.13 + 0.03 * Math.sin(t * 1.3)); e[2] += (lid - e[2]) * 0.34;
    R.tint(0.5 + 0.5 * e[0], 0.5 + 0.5 * e[1], e[2], hurt);
    if (v) R.meatPoly(M.EYE, v, n, null, x, y, 0, 0, r); else R.meatDisc(M.EYE, x, y, r * 1.10, 0, 0, r * 0.96, 0, 0, r);
  }

  // ---------- Ткань между клетками и слюна ----------
  // put — точки подложки на экране (fleet-draw.js)
  Z.frame = (q, put, list, t, a) => {
    on(0.5); R.color(0.006, 0.002, 0.006, 0.34 * a); for (const e of list) put(q, e.wide, 4, 8);
    on(); R.lit(R.gi ? 1 : 0); tint(DEAD, 1.15); for (const e of list) put(q, e.wide, 0, 0, (v, n) => R.meatFlat(M.WEB, v, n, e.wide, q.ph * 90, q.ph * 51));
    R.color(0.012, 0.003, 0.008, 0.62 * a); for (const e of list) put(q, e.bed, 0, 0);
  };
  Z.drool = (q, t) => {
    const d = q.drool || (q.drool = Array.from({ length: Math.max(3, Math.round(q.hw / 22)) }, (_, i) => { const m = Math.max(3, Math.round(q.hw / 22)), x = (-0.82 + 1.64 * (i + 0.5 * own(i, q.x | 0)) / Math.max(1, m - 1)) * q.hw; let best = null; for (const k of q.bricks) if (!k.gun && k.flesh !== 'tooth' && Math.abs(k.bx - q.x - x) < k.ex * 0.7 && (!best || k.by > best.by)) best = k; return best && { k: best, x: x - (best.bx - q.x), l: 10 + 34 * own(i, 31) ** 2, p: own(i, 37), w: 1.6 + 1.8 * own(i, 41) }; }).filter(Boolean));
    on();
    for (const e of d) if (e.k.alive) { const k = e.k, [x, y] = AK.Flesh.at(k, e.x, k.ey * 0.86); drip(x, y, e.l, e.w, e.p, t, -k.vx * 0.03); }
  };
  // Висит, набухает, срывается; снова
  function drip(x, y, l, w, p, t, lean = 0) {
    const T = 4.5 + 6 * p, u = fract(t / T + p), g = smooth(Math.min(1, u / 0.8)), len = l * (0.45 + 0.55 * g) * (1 + 0.06 * Math.sin(t * 2 + p * 20)), s = (u - 0.84) * T;
    strand(x, y, x + lean, y + len, w, { drop: s > 0 ? 0.9 : 0.9 + 0.9 * g, seed: p });
    if (s > 0) { const fy = y + len + 380 * s * s; if (fy < AK.VolleyDraw.waterline(AK.G, x)) glob(x + lean, fy, w * 1.7, 0, 1, 1.2 + s); }
  }

  // ---------- Пуповина ----------
  // Три сосуда свиты жгутом, по ним толчками идёт жижа
  const TWIST = [[[0.56, 0.17, 0.26], 1], [[0.34, 0.14, 0.44], 0.82], [[0.78, 0.42, 0.40], 0.74]];
  Z.cord = (q, x0, y0, x1, y1, a, u, t) => {
    const l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(8, Math.min(26, Math.round(l / (4.4 * u)))), nx = Math.cos(a), ny = Math.sin(a);
    on();
    for (const pass of [0, 1]) TWIST.forEach(([c, k], j) => {
      if ((pass === 0) !== (j > 0)) return;
      for (let i = 0; i < n; i++) { const v = i / (n - 1), w = Math.sin(Math.PI * v), sw = w * 3.2 * u * Math.sin(v * 5 + q.ph + 0.6 * Math.sin(t * 0.8 + q.ph)), o = sw + (j ? 3.1 : 0.8) * u * Math.sin(v * l * 0.085 / u + j * 2.1 + q.ph), bulge = Math.max(0, Math.sin(v * 9 - t * 3.6 + q.ph + j)) ** 4; pts[i * 3] = lerp(x0, x1, v) + nx * o; pts[i * 3 + 1] = lerp(y0, y1, v) + ny * o; pts[i * 3 + 2] = (3.5 * k + 1.8 * bulge + 2.2 * (1 - w) ** 3) * u; }
      tint(c, 1); R.meatStrip(M.FLESH, pts, n, j * 77 + q.ph * 40);
    });
  };
  // Слабое место: мясной узел, в нём светится пузырёк
  Z.knot = (q, x, y, a, u, e, lit, hurt) => {
    const s = u * (1 + 0.07 * Math.sin(AK.G.time * 3.1 + q.ph)); on();
    for (const [dx, dy, r] of [[-7.5, 5, 7.5], [7.5, 4, 8], [1, -8.5, 7.5], [-2, 9.5, 7]]) { tint(MEAT, 1.05); R.meatDisc(M.FLESH, x + dx * s, y + dy * s, r * s, 0, 0, r * s * 0.94, q.ph * 60 + dx * 3, dy * 5, 0.5); }
    tint(DEAD, 0.9); R.meatDisc(M.FLESH, x, y, 9.4 * s, 0, 0, 9.4 * s, q.ph * 31); R.tint(e[0] * 0.95, e[1] * 0.95, e[2] * 0.95, 1); R.meatDisc(M.SLIME, x, y, 6.6 * s, 0, 0, 6.6 * s, 0, 0);
    flat(); R.color(e[0], e[1], e[2], 0.34 * lit, 1); R.soft(x, y, 15 * s);
    if (hurt) { on(); for (const d of [-1, 1]) strand(x + d * 6 * s, y + 6 * s, x + d * 8 * s, y + (20 + 6 * Math.sin(AK.G.time * 2 + d)) * s, 2.4, { drop: 1.5, seed: 0.4 + d * 0.2 }); }
  };
  Z.gobbet = (x, y, a, u) => { on(); const c = Math.cos(a), s = Math.sin(a); tint(MEAT, 1); R.meatDisc(M.FLESH, x, y, c * 7 * u, s * 7 * u, -s * 4.6 * u, c * 4.6 * u, x - y); };
  // Откуда растёт: мясо корпуса вздулось воротником
  Z.root = (x, y, u, a) => {
    on(); tint(DEAD, 0.5 + 0.9 * a); R.meatDisc(M.FLESH, x, y - 7 * u, 21 * u, 0, 0, 12 * u, x, y, 0.3);
    for (let i = 0; i < 5; i++) { const b = (i + 0.5) / 5 * Math.PI, r = (6.4 + 2.2 * own(i, x | 0)) * u; tint(MEAT, 0.66); R.meatDisc(M.FLESH, x - Math.cos(b) * 12 * u, y - 7 * u + Math.sin(b) * 6.5 * u, r, 0, 0, r * 0.86, x + i * 40, y, 0.3); }
  };

  // ---------- Плевалка ----------
  // Пузырь с желчью в костяных когтях. Перед плевком когти расходятся, желчь вскипает и светится
  Z.gun = (k, t, show, hot) => {
    const r = k.circle * show * 1.12, a = k.aim ?? Math.PI / 2, c = Math.cos(a), s = Math.sin(a), sw = 1 + 0.16 * hot + 0.05 * Math.sin(t * 2.2 + k.bx) + 0.10 * k.flash, at = (u, v) => [k.x + c * u - s * v, k.y + s * u + c * v];
    on(); tint(MEAT, 0.95); for (const [dx, dy, q] of [[-0.55, -0.65, 0.62], [0.55, -0.6, 0.66], [0, -0.85, 0.7]]) R.meatDisc(M.FLESH, k.x + dx * r, k.y + dy * r, q * r, 0, 0, q * r * 0.9, k.bx + dx * 50, k.by, 0.4);
    R.tint(fract(k.bx * 0.07), 0.5 + 0.1 * Math.sin(t * 2), 0.30 - 0.12 * hot, Math.max(hot, 0.7 * k.flash)); R.meatDisc(M.SAC, k.x, k.y, r * sw, 0, 0, r * sw, 0, 0, r * sw);
    on();
    for (const [d, len, wd] of [[-1, 1, 0.24], [1, 1, 0.24], [-0.22, 0.62, 0.20]]) { // когти: два обнимают пузырь с боков, третий — спереди
      const open = 0.30 * hot + 0.06 * Math.sin(t * 1.7 + d * 4 + k.bx), n = 12;
      for (let i = 0; i < n; i++) { const u = i / (n - 1), b = Math.PI - d * lerp(0.25, 2.55 - open * 1.3, u * len) * (Math.abs(d) < 1 ? 0.5 : 1), q = r * (sw * (Math.abs(d) < 1 ? lerp(1.05, 0.15, u) : 1.02) + 0.10 * Math.sin(u * 3) + 0.25 * open * u), [x, y] = at(q * Math.cos(b), q * Math.sin(b)); pts[i * 3] = x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = r * wd * (1 - u) ** 0.8 * (0.8 + 0.5 * Math.sin(Math.min(1, u * 3) * 1.57)) + 0.5; }
      tint(HORN, 1.3, 1); R.meatStrip(M.CLAW, pts, n, d * 60 + k.bx);
    }
    const [x, y] = at(r * sw * 0.9, 0); drip(x, y, 16, 2.2, fract(k.bx * 0.017), t);
    flat(); if (hot > 0) { R.color(GOO[0], GOO[1], GOO[2], 0.5 * hot, 1); R.soft(k.x, k.y, r * (1.5 + hot)); }
  };
  // Плевок: ком жижи с хвостом из капель. at(u) — где он был
  Z.spit = (t, at, u) => {
    u = clamp(u, 0, 1); const [x, y] = at(u), [px, py] = at(Math.max(0, u - 0.03)), dx = x - px, dy = y - py, l = Math.hypot(dx, dy), ux = l > 0.1 ? dx / l : 0, uy = l > 0.1 ? dy / l : 1;
    flat(); R.color(GOO[0], GOO[1], GOO[2], 0.55, 1); R.soft(x, y, 40); on();
    for (let i = 9; i > 0; i--) { const v = u - i * 0.032; if (v <= 0) continue; const [qx, qy] = at(v), w = 7 * (1 - i / 11); glob(qx + 9 * (own(i, 3) - 0.5), qy + 7 * (own(i, 4) - 0.5) + i * 0.9, w, ux, uy, 1.5); }
    glob(x, y, 12.5 + 1.2 * Math.sin(t * 23), ux, uy, 1.25 + 0.15 * Math.sin(t * 17)); flat();
  };

  // ---------- Корпус ----------
  const eyeOf = { look: null, phase: 2.3 }, balls = new Float32Array(9); let calm = 0;
  Z.hull = (g, t) => {
    const m = g.mine, K = AK.Fleet.KINDS[m.name], heart = m.pods.find(q => q.beat !== undefined && q.mode !== 'over'), beat = heart ? Math.exp(-heart.beat * 4.5) : 0.35 + 0.35 * Math.sin(t * 1.9), alarm = m.phase === 'boss' ? 1 : 0;
    calm += (alarm - calm) * 0.05; balls.fill(0);
    g.balls.slice(0, 3).forEach((b, i) => { if (!b.grip?.hide) balls.set([b.x, b.y, g.ablaze(b) ? 1.5 : 1], i * 3); });
    AK.Mine.hulls(m).forEach((h, i) => { if (h && h[1] > -60) R.meatHull({ scroll: m.scroll, top: h[0], bot: h[1], live: !i, alarm: calm, beat, breath: Math.sin(t * 1.05) * (0.8 + 0.2 * Math.sin(t * 0.31)), skin: K.hull, balls }); });
    const top = m.hullTop + m.scroll, bow = m.bow + m.scroll;
    if (bow < -40) return;
    worms(g, m, t, top, bow);
    // огромный глаз вместо рубки
    const ey = top + AK.Mine.BRIDGE_H / 2; if (ey > -140 && m.phase !== 'sink') { on(); if (m.phase === 'ship') look(g, eyeOf, null, 0, 360, ey, 104, t, 0, 0); else socket(360, ey, t); }
    on(); // снизу свисает слюна
    for (let i = 0; i < 12; i++) { const h = own(i, 71), x = g.L + (i + 0.2 + 0.6 * own(i, 72)) / 12 * (g.R - g.L); drip(x, bow - 17, 12 + 56 * h * h, 2 + 3.2 * own(i, 73), own(i, 74), t, 2 * Math.sin(t * 0.6 + i)); }
    off();
  };
  // Глазница: глаз лопнул, из него вылетел босс. Рваные веки, внутри темно, тянутся нити
  function socket(x, y, t) {
    flat(); R.color(0.010, 0.002, 0.006, 0.96); R.oval(x, y, 100, 0, 0, 82); R.color(0.16, 0.03, 0.05, 0.5); R.soft(x, y + 26, 92);
    on(0.6); const n = 37; for (let i = 0; i < n; i++) { const a = i / (n - 1) * TAU, k = 1 + 0.05 * Math.sin(a * 3 + 1) + 0.035 * Math.sin(a * 7 + 0.5 * Math.sin(t * 0.8)); pts[i * 3] = x + 104 * k * Math.cos(a); pts[i * 3 + 1] = y + 86 * k * Math.sin(a); pts[i * 3 + 2] = 17 + 5 * Math.sin(a * 5 + 2) + 3 * Math.sin(a * 11); }
    tint(DEAD, 1.3); R.meatStrip(M.FLESH, pts, n, 300);
    for (let i = 0; i < 6; i++) { const u = (i + 0.5) / 6 * 2 - 1, sx = x + u * 78, h = Math.sqrt(1 - u * u * 0.6), l = 30 + 66 * own(i, 91); drip(sx, y - 70 * h, l, 2.4 + 2 * own(i, 92), own(i, 93), t, 3 * Math.sin(t * 0.7 + i)); }
  }
  // Черви: живут в складках, высовываются пучком; мяч рядом — прячутся
  const CW = 148, CH = 132;
  function worms(g, m, t, top, bow) {
    on();
    for (let j = Math.floor((g.T - 60 - m.scroll) / CH), e = Math.floor((bow - 50 - m.scroll) / CH); j <= e; j++) for (let i = 0; i < 5; i++) {
      const h = own(i + 7, j + 900); if (h > 0.42) continue;
      const x = (i + 0.2 + 0.6 * own(i, j + 300)) * CW, y = (j + 0.2 + 0.6 * own(i, j + 400)) * CH + m.scroll; if (y < top + 190 || y > bow - 85 || y > AK.VolleyDraw.waterline(g, x) - 60) continue;
      let out = smooth(clamp(1.1 * Math.sin(t * 0.42 + h * 60) + 0.55, 0, 1)); for (const b of g.balls) out *= smooth(clamp((Math.hypot(b.x - x, b.y - y) - 62) / 90, 0, 1));
      if (out < 0.04) continue;
      const a0 = own(i, j + 500) * TAU;
      R.color(0.02, 0.004, 0.01, 0.9); R.soft(x, y, 17); R.soft(x, y, 11);
      for (let w = 0; w < 4; w++) { const a = a0 + (w - 1.5) * 0.62, l = (26 + 20 * own(w, j + i)) * out, n = 9; let px = x + 3 * Math.cos(a), py = y + 3 * Math.sin(a), b = a; for (let s = 0; s < n; s++) { const u = s / (n - 1); pts[s * 3] = px; pts[s * 3 + 1] = py; pts[s * 3 + 2] = 3 * (1 - 0.72 * u) * (0.6 + 0.4 * out) * (1 + 0.14 * Math.sin(s * 2.6 - t * 5)); b = a + 1.15 * u * Math.sin(t * (1.9 + 0.5 * w) + w * 2 + u * 3.2 + h * 30); px += Math.cos(b) * l / n; py += Math.sin(b) * l / n; } tint(WORM, (1 - 0.12 * w) * (1 - 0.5 * calm)); R.meatStrip(M.FLESH, pts, n, w * 90 + x); }
    }
  }

  // ---------- Жижа, нити, шипение ----------
  Z.over = (g, t) => {
    const f = g.mine.flesh, live = AK.Fleet.KINDS[g.mine.name].live;
    if (live) nerves(g, t);
    for (const q of f.fizz) { const a = 1 - q.t / 1.8; flat(); R.color(GOO[0], GOO[1], GOO[2], 0.24 * a, 1); R.soft(q.x, q.y + 8, 20 + 22 * q.t); on(); for (let i = 0; i < 4; i++) { const u = fract(q.t * 1.4 + own(i, 61)); glob(q.x + (own(i, q.r * 99 | 0) - 0.5) * 30, q.y + 16 * (1 - u) + 1, (1.4 + 2.4 * u) * Math.min(1, a * 2), 0, 1, 1, GOO, 0.8 * (1 - u * u)); } }
    if (f.smears.length || f.threads.length || f.goo.length) on();
    for (const s of f.smears) { const a = clamp((7 - s.t) * 0.7, 0, 1), x = s.x; strand(x, s.y0, x, s.y, s.w, { thin: 0.35, drop: 1.25, a: a * 0.95, seed: s.p }); }
    for (const s of f.threads) {
      if (s.x === undefined) continue; const l = Math.hypot(s.ex - s.x, s.ey - s.y);
      if (!s.snap) strand(s.x, s.y, s.ex, s.ey, s.w * 1.25 * (1 - 0.5 * Math.min(1, l / 130)), { sag: Math.min(18, l * 0.13), thin: 0.6, seed: fract(s.w) }); else { const u = 1 - s.snap / 0.3; if (u > 0) { strand(s.x, s.y, lerp(s.x, s.ex, 0.34 * u), lerp(s.y, s.ey, 0.34 * u) + 10 * (1 - u), s.w, { drop: 1.3, seed: fract(s.w) }); } }
    }
    for (const d of f.goo) {
      const v = Math.hypot(d.vx, d.vy) || 1, r = d.r * Math.min(1, d.t * 12 + 0.4); glob(d.x, d.y, r, d.vx / v, d.vy / v, 1 + Math.min(1.1, v * 0.0015), d.c ? BILE : GOO);
      if (d.grub) grub(d.x, d.y, t, d.grub);
    }
    flat();
    if (live) for (let i = 0; i < 16; i++) { // споры в сыром воздухе
      const p = own(i, 81), y = fract(own(i, 82) - t * (0.010 + 0.012 * p)) * (g.mine.bow + g.mine.scroll - g.T + 130) + g.T, x = g.L + fract(own(i, 83) + 0.03 * Math.sin(t * 0.3 + i)) * (g.R - g.L), k = 0.5 + 0.5 * Math.sin(t * (0.7 + p) + i); R.color(0.62, 0.90, 0.38, 0.16 * k, 1); R.soft(x, y, 5 + 7 * p); R.color(0.85, 1, 0.6, 0.5 * k, 1); R.disc(x, y, 0.7 + 0.8 * p);
    }
    off();
  };
  // Личинка из яйца: извивается
  function grub(x, y, t, p) { const n = 7, a = p * TAU + 2.2 * Math.sin(t * 3 + p * 9); let b = a, px = x - 11 * Math.cos(a), py = y - 11 * Math.sin(a); for (let i = 0; i < n; i++) { const u = i / (n - 1); pts[i * 3] = px; pts[i * 3 + 1] = py; pts[i * 3 + 2] = (2 + 3.4 * Math.sin(Math.PI * (0.18 + 0.72 * u))) * (1 + 0.12 * (i % 2)); b = a + 1.2 * Math.sin(t * 13 + i * 0.9 + p * 9); px += 3.8 * Math.cos(b); py += 3.8 * Math.sin(b); } tint(WORM, 1.05); R.meatStrip(M.FLESH, pts, n, p * 200); }
  // Светятся мешки, раны, сердце, глаза и капли — живое видно и в тени
  Z.gi = (g, t) => {
    for (const k of g.bricks) {
      if (!k.alive || !k.flesh) continue;
      const f = k.flesh;
      if (f === 'sac' || f === 'egg') { const q = (f === 'sac' ? 0.66 : 0.34) * (1 + k.flash); R.color(k.color[0] * q, k.color[1] * q, k.color[2] * q, 1); R.disc(k.x, k.y + k.rad * 0.2, k.rad * 0.5); } else if (f === 'heart') { const b = beatOf(k, t); R.color(0.18 + 0.75 * b, 0.03 + 0.06 * b, 0.03, 1); R.disc(k.x, k.y, k.rad * 0.42); } else if (k.tissue === 'nerve') { const b = 0.5 + 0.12 * Math.sin(t * 4 + k.phase) + 1.5 * (k.spark || 0); R.color(0.22 * b, 0.42 * b, b, 1); R.disc(k.x, k.y, k.rad * 0.36); } else if (k.hp < k.maxHp && k.tissue !== 'bone') { R.color(0.13, 0.34, 0.05, 1); R.disc(k.x, k.y, k.rad * 0.22); }
    }
    for (const d of g.mine.flesh.goo) if (d.r > 4) { R.color(0.22, 0.5, 0.08, 1); R.disc(d.x, d.y, d.r * 0.8); }
  };
  // Поверх ракетки: плёнка и потёки
  Z.paddle = (g, t) => {
    const p = g.paddle; if (!(p.slime > 0)) return;
    const a = Math.min(1, p.slime / 0.5), n = 46; on();
    for (const q of p.drips || []) { const x = p.x + q.u * p.hw; strand(x, p.y + p.r * 0.2, x - p.vx * 0.012, p.y + p.r * 0.5 + q.l, 3, { drop: 1.4, thin: 0.4, a, seed: fract(q.u * 7) }); }
    for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1, e = Math.sqrt(Math.max(0, 1 - u ** 8)); pts[i * 3] = p.x + u * (p.hw + p.r * 0.5); pts[i * 3 + 1] = p.y - p.r * 0.72; pts[i * 3 + 2] = Math.max(0.6, p.r * e * (0.46 + 0.17 * Math.sin(u * 9 + t * 1.3) + 0.11 * Math.sin(u * 17 - t * 1.1 + 2))); }
    tint(GOO, 1, a); R.meatStrip(M.SLIME, pts, n, 0); off();
  };
  // Поверх мяча: утонул — по краям его держат губы слизи, вылетел — на нём клочья. Сам мяч всегда видно
  Z.film = g => {
    for (const q of g.mine.flesh.sunk) { // во рту: зубы поверх мяча, а капли показывают, куда плюнет
      if (q.k.alive) maw(g, q.k, g.time, 1, false);
      const u = clamp((q.t - 0.04) / 0.25, 0, 1); on(); for (let i = 0; i < 6; i++) { const e = fract(i / 6 + g.time * 1.5), d = 20 + 118 * e; glob(q.cx + q.goX * d, q.cy + q.goY * d, 4.6 * u * (1 - 0.55 * e), q.goX, q.goY, 1.9, GOO, Math.min(1, 3 * (1 - e))); }
    }
    for (const b of g.balls) if (b.slimy > 0 && !b.stuck) { const a = Math.min(1, b.slimy), v = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / v, uy = b.vy / v; on(); for (const [d, s, r] of [[-0.75, 0.5, 0.40], [-0.95, -0.35, 0.34], [-1.7, 0.15, 0.24], [0.05, -0.9, 0.24]]) glob(b.x + (ux * d - uy * s) * b.r, b.y + (uy * d + ux * s) * b.r, b.r * r * a, ux, uy, 1.6); }
    off();
  };
  // Ошмёток
  Z.chunk = (d, film) => { const c = d.k.color, h = own(d.r * 991 | 0, 13), r = d.r * (0.95 + 0.4 * h), z = 1.05 + 0.75 * own(d.r * 991 | 0, 14), x = Math.cos(d.a), y = Math.sin(d.a), sac = d.k.flesh === 'sac' || d.k.flesh === 'egg', k = 1 - film * 0.7; on(1, 1.5, 1);
    if (sac) { const q = Math.min(r, 15) * 0.9; R.tint(0.62 * k, 0.24 * k, 0.28 * k, 0.5); R.meatDisc(M.FLESH, d.x, d.y, x * q * 1.5, y * q * 1.5, -y * q * 0.5, x * q * 0.5, d.r * 77, d.r * 31); glob(d.x + y * q * 0.3, d.y - x * q * 0.3, q * 0.34, x, y, 1.5, d.k.flesh === 'egg' ? BILE : GOO, k); return; } // обрывок плёнки
    R.tint(c[0] * k, c[1] * k, c[2] * k, h < 0.3 ? 0.75 : 0); R.meatDisc(d.k.flesh === 'tooth' ? M.TOOTH : d.k.tissue === 'bone' ? M.BONE : M.FLESH, d.x, d.y, x * r * z, y * r * z, -y * r * 0.84, x * r * 0.84, d.r * 77, d.r * 31); };
})(window.AK);
