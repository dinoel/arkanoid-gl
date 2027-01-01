'use strict';
// Полки на верёвках (этаж феникса, tower.js). Ни ламп, ни переключателей: горящий мяч прицельным броском поджигает
// верёвку, через миг она рвётся. Осталась одна — полка повисает на ней и кренится; не осталось ни одной — падает
// в море. Холодный мяч и случайный отскок верёвку только качнут. Ниже верёвки — цепь, она не горит.
(function (AK) {
  const { U, P, R } = AK, { clamp } = U;
  const HALF = 98, TOP = -7;            // где верёвка привязана к полке: от середины, px
  const FROM = 0.09, TO = 0.6;          // доля пути от потолка: здесь верёвка, ниже — цепь
  const BURN = 0.8, FALL = 0.55;        // с — столько горит до обрыва; рад — на столько кренится полка
  const N = 22;
  const X = new Float32Array(64), Y = new Float32Array(64), W = new Float32Array(64), A = new Float32Array(64), ONE = new Float32Array(64).fill(1);
  const Ropes = AK.Ropes = { FALL };

  // shelf — кирпич-полка (её pz.ropes — где под потолком крепятся верёвки: x левой, x правой, y), post — бортик на краю
  Ropes.hang = (shelf, post) => {
    const h = { shelf, post, x: shelf.bx, y: shelf.by, a: 0, w: 0, vy: 0, gone: false, list: [] }, [xl, xr, y] = shelf.pz.ropes;
    h.px = post.bx - shelf.bx; h.py = post.by - shelf.by; h.lee = Math.sign(h.px); // с какой стороны бортик
    [xl, xr].forEach((x, i) => h.list.push({ h, side: i ? 1 : -1, ax: x, ay: y, whole: true, fire: 0, at: 0, sway: 0, v: 0, cool: 0, up: null, low: null }));
    return h;
  };
  const end = (h, s) => { const c = Math.cos(h.a), n = Math.sin(h.a); return [h.x + c * HALF * s - n * TOP, h.y + n * HALF * s + c * TOP]; };
  // Точка целой верёвки: u = 0 — потолок, 1 — полка. Верёвка чуть выгнута наружу и дышит
  function point(h, q, u, t = 0) {
    const [x, y] = end(h, q.side), dx = x - q.ax, dy = y - q.ay, l = Math.hypot(dx, dy) || 1, b = (q.side * 15 + q.sway + 3 * Math.sin(t * 1.3 + q.side)) * 4 * u * (1 - u);
    return [q.ax + dx * u + dy / l * b, q.ay + dy * u - dx / l * b];
  }
  Ropes.point = point;
  // Середина того, что горит, — цель для прицела и уголков
  Ropes.target = (h, side) => { const q = h.list[side > 0 ? 1 : 0]; if (!q.whole || q.fire) return null; const [x, y] = point(h, q, (FROM + TO) / 2); return { x, y, circle: 26, rope: q }; };

  // Где отрезок пересекает верёвку: доля её длины или −1
  function cross(h, q, x0, y0, x1, y1) {
    let [px, py] = point(h, q, 0);
    for (let i = 1; i <= 10; i++) {
      const [x, y] = point(h, q, i / 10), ex = x - px, ey = y - py, dx = x1 - x0, dy = y1 - y0, d = dx * ey - dy * ex;
      if (Math.abs(d) > 1e-6) {
        const s = ((px - x0) * ey - (py - y0) * ex) / d, u = ((px - x0) * dy - (py - y0) * dx) / d;
        if (s >= 0 && s <= 1 && u >= 0 && u <= 1) return (i - 1 + u) / 10;
      }
      px = x; py = y;
    }
    return -1;
  }
  const burns = u => u > FROM && u < TO;
  // Верёвка, которую подожжёт мяч, летя по ломаной path (как у прицела: по отрезку на четыре числа), — ближайшая
  Ropes.along = (hangs, path) => {
    for (let i = 0; i + 3 < path.length; i += 4) {
      let best = null, far = Infinity;
      for (const h of hangs) for (const q of h.list) {
        if (!q.whole || q.fire) continue;
        const u = cross(h, q, path[i], path[i + 1], path[i + 2], path[i + 3]);
        if (!burns(u)) continue;
        const [x, y] = point(h, q, u), d = Math.hypot(x - path[i], y - path[i + 1]);
        if (d < far) { far = d; best = { q, x, y }; }
      }
      if (best) return best;
    }
    return null;
  };

  // Мяч за кадр прошёл от (x0, y0) к (x, y). hot — пылает ли он. Возвращает 'fire', 'dry', 'chain' или null
  Ropes.touch = (h, b, x0, y0, hot, api) => {
    for (const q of h.list) {
      if (!q.whole) continue;
      const u = cross(h, q, x0, y0, b.x, b.y);
      if (u < 0) continue;
      q.v += clamp(b.vx * 0.5, -260, 260);
      if (q.cool > 0) continue;
      q.cool = 0.25;
      if (!burns(u)) { api.sfx('steel', 120, api.pan(b.x)); return 'chain'; }
      if (!hot) { api.sfx('bump', api.pan(b.x)); return 'dry'; }
      if (!q.fire) { q.fire = 1e-6; q.at = u; api.sfx('ignite', api.pan(b.x)); api.sparks(b.x, b.y, 22, [1, 0.7, 0.3], 320); api.shake(2); return 'fire'; }
    }
    return null;
  };

  const pendulum = (o, to, k, d, dt) => { let e = o.a - to; e = Math.atan2(Math.sin(e), Math.cos(e)); o.w += (-k * Math.sin(e) - d * o.w) * dt; o.a += o.w * dt; };
  // dt — время игры; возвращает номер стороны, чья верёвка сейчас оборвалась, или 0
  Ropes.step = (h, dt, api) => {
    let snapped = 0;
    for (const q of h.list) {
      q.cool -= dt;
      q.v += (-120 * q.sway - 3.2 * q.v) * dt; q.sway = clamp(q.sway + q.v * dt, -26, 26);
      if (q.up) { pendulum(q.up, Math.PI / 2, 9, 1.1, dt); q.up.l = Math.max(0, q.up.l - 52 * dt); }
      if (q.low) { pendulum(q.low, Math.PI / 2, 26, 1.6, dt); q.low.l = Math.max(Math.min(q.low.l, 96), q.low.l - 230 * dt); } // длинный хвост соскальзывает
      if (!q.whole || !q.fire) continue;
      q.fire += dt;
      const s = Math.random() < 0.5 ? -1 : 1, [fx, fy] = point(h, q, clamp(q.at + s * Math.random() * 0.07 * (0.4 + q.fire), FROM, TO));
      if (Math.random() < dt * 60) api.flame(fx, fy, 7 + 9 * q.fire);
      if (Math.random() < dt * 14) api.crumb(fx, fy, [1, 0.6, 0.2]);
      if (q.fire < BURN) continue;
      const [x, y] = point(h, q, q.at), [ex, ey] = end(h, q.side), dir = Math.atan2(ey - q.ay, ex - q.ax), l = Math.hypot(ex - q.ax, ey - q.ay);
      q.whole = false; snapped = q.side;
      q.up = { a: dir, w: 0, l: l * q.at }; q.low = { a: dir + Math.PI, w: -q.side * 1.2, l: l * (1 - q.at) };
      api.sfx('chain', api.pan(x)); api.sfx('bump', api.pan(x)); api.sparks(x, y, 20, [1, 0.75, 0.35], 360); api.shake(5); api.puff(x, y, [0.4, 0.35, 0.32], 26, 0.6);
    }
    move(h, dt, api);
    return snapped;
  };
  function move(h, dt, api) {
    if (h.gone) return;
    const [l, r] = h.list;
    if (l.whole && r.whole) { if (!h.a && !h.w) return; }
    if (l.whole || r.whole) {
      // повисла на одной верёвке: качнулась и осталась накренённой
      const s = l.whole ? -1 : 1, to = l.whole && r.whole ? 0 : -s * FALL, [x, y] = end(h, s);
      h.w += (30 * (to - h.a) - 4.2 * h.w) * dt; h.a += h.w * dt;
      const c = Math.cos(h.a), n = Math.sin(h.a);
      h.x = x - (c * HALF * s - n * TOP); h.y = y - (n * HALF * s + c * TOP);
    } else {
      h.vy += 900 * dt; h.y += h.vy * dt; h.a += h.w * dt; h.w *= 1 - 0.6 * dt;
      if (h.y > 930 && !h.wet) { h.wet = true; api.slam(h.x); }
      if (h.y > 1060) { h.gone = true; h.shelf.alive = h.post.alive = false; return; }
    }
    set(h);
  }
  // Кирпичи — туда, где полка
  function set(h) {
    const c = Math.cos(h.a), n = Math.sin(h.a);
    for (const [k, x, y] of [[h.shelf, 0, 0], [h.post, h.px, h.py]]) {
      k.x = k.bx = h.x + c * x - n * y; k.y = k.by = h.y + n * x + c * y; k.ang = k.bang = h.a; k.dirty = false;
      P.transform(k.local, k.x, k.y, k.ang, k.world); P.transform(k.inset, k.x, k.y, k.ang, k.worldIn);
    }
  }
  const calm = Ropes.level = h => !h.gone && Math.abs(h.a) < 0.16 && h.list[0].whole && h.list[1].whole;

  // Яйцо e у полки h: катится по наклону; бортик держит всегда, а пока полка ровная — и второй край, как бы его ни били
  Ropes.roll = (h, e, rad, dt, api) => {
    if (h.gone) { if (e.on === h) e.on = null; return; }
    const c = Math.cos(h.a), n = Math.sin(h.a), dx = e.x - h.x, dy = e.y - h.y;
    let u = c * dx + n * dy, v = c * dy - n * dx, vu = c * e.vx + n * e.vy, vv = c * e.vy - n * e.vx;
    const half = -h.shelf.local[0], lip = half - 34, side = Math.sign(u);
    if (e.on === h && Math.abs(u) > lip && v > -260 && (side === h.lee || calm(h))) {
      u = side * Math.max(lip, Math.abs(u) - 300 * dt);
      if (vu * side > 0) { if (vu * side > 60) api.sfx('steel', 200, api.pan(e.x)); vu *= -0.35; }
    }
    if (Math.abs(u) < half && v > TOP - rad && v < 14 && vv > -40) {
      if (vv > 160) { api.sfx('bump', api.pan(e.x)); api.dust(e.x, e.y + rad, 26, [0.9, 0.7, 0.5]); }
      v = TOP - rad; vv = vv > 160 ? -0.26 * vv : 0; e.on = h;
      if (calm(h)) vu -= clamp(vu, -150 * dt, 150 * dt);
    } else if (e.on === h && Math.abs(u) > half + 4) e.on = null;
    e.x = h.x + c * u - n * v; e.y = h.y + n * u + c * v;
    e.vx = c * vu - n * vv; e.vy = n * vu + c * vv;
  };

  // ---------- Рисование ----------
  const ROPE = [0.72, 0.52, 0.3], BRASS = [0.8, 0.58, 0.28];
  // Плетёная верёвка по n точкам X, Y от i0: тень, тело, косые витки
  function braid(n, char) {
    if (n < 2) return;
    R.color(0.05, 0.03, 0.02, 0.95); R.thread(X, Y, ONE, 0, 1, n, 9.5);
    R.color(ROPE[0] * char, ROPE[1] * char, ROPE[2] * char, 1); R.thread(X, Y, ONE, 0, 1, n, 6.6);
    for (let i = 0; i < n - 1; i++) {
      const dx = X[i + 1] - X[i], dy = Y[i + 1] - Y[i], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, m = Math.max(1, Math.round(l / 9));
      for (let j = 0; j < m; j++) {
        const x = X[i] + dx * (j + 0.5) / m, y = Y[i] + dy * (j + 0.5) / m, tx = ux * 0.8 - uy * 0.6, ty = uy * 0.8 + ux * 0.6;
        R.color(0.3 * char, 0.19 * char, 0.09 * char, 0.9); R.oval(x, y, tx * 4.6, ty * 4.6, -ty * 1.1, tx * 1.1);
        R.color(1 * char, 0.84 * char, 0.56 * char, 0.55); R.oval(x + ux * 2.4, y + uy * 2.4, tx * 3.4, ty * 3.4, -ty * 0.8, tx * 0.8);
      }
    }
  }
  function links(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), n = Math.max(1, Math.round(l / 12)), ux = dx / (l || 1), uy = dy / (l || 1);
    for (let i = 0; i < n; i++) {
      const x = x0 + dx * (i + 0.5) / n, y = y0 + dy * (i + 0.5) / n, w = i & 1 ? 2 : 4.6;
      R.color(0.03, 0.03, 0.06, 0.6); R.oval(x + 1, y + 1.5, ux * 8.2, uy * 8.2, -uy * (w + 1), ux * (w + 1));
      R.color(...BRASS, 1); R.oval(x, y, ux * 7.4, uy * 7.4, -uy * w, ux * w);
      if (!(i & 1)) { R.color(0.05, 0.05, 0.1, 1); R.oval(x, y, ux * 4, uy * 4, -uy * 2, ux * 2); }
      R.color(1, 0.92, 0.7, 0.5, 0.6); R.oval(x - 1.2, y - 1.2, ux * 2.6, uy * 2.6, -uy, ux);
    }
  }
  const fire = (x, y, t, k) => {
    for (let i = 0; i < 5; i++) { const u = (t * 2.6 + i / 5) % 1, w = 5 * Math.sin(t * 9 + i * 2.4) * u; R.color(1, 0.42 + 0.3 * (1 - u), 0.12, 0.7 * (1 - u) * k, 1); R.soft(x + w, y - 26 * u * k, 13 * (1 - 0.5 * u) * k); }
    R.color(1, 0.9, 0.6, 0.85 * k, 1); R.soft(x, y, 9 * k); R.color(1, 0.45, 0.12, 0.35 * k, 1); R.soft(x, y, 52 * k);
  };
  const hook = (x, y) => { R.color(0.04, 0.03, 0.05, 0.9); R.disc(x, y, 12); R.color(...BRASS, 1); R.ring(x, y, 10, 0.3); R.color(1, 0.92, 0.7, 0.6, 0.6); R.disc(x - 3, y - 4, 2.4); };

  // oy — на сколько съехал этаж; hit — что подожжёт прицел (Ropes.along), hot — горит ли мяч
  Ropes.draw = (h, t, oy, hit, hot) => {
    R.lit(0);
    for (const q of h.list) {
      const [ex, ey] = end(h, q.side);
      if (q.whole) {
        let n = 0;
        for (let i = 0; i < N; i++) { const [x, y] = point(h, q, TO * i / (N - 1), t); X[n] = x; Y[n++] = y + oy; }
        braid(n, 1);
        const lit = hit && hit.q === q;
        if (lit) { for (let i = 0; i < N; i++) W[i] = 15; R.color(1, hot ? 0.5 : 0.8, hot ? 0.14 : 0.5, hot ? 0.5 + 0.15 * Math.sin(t * 9) : 0.16, 1); R.ribbon(X, Y, W, ONE, N); }
        const [cx, cy] = point(h, q, TO, t); links(cx, cy + oy, ex, ey + oy);
        R.color(0.05, 0.03, 0.02, 1); R.disc(cx, cy + oy, 7.5); R.color(...ROPE, 1); R.disc(cx, cy + oy, 6); R.color(...BRASS, 1); R.ring(cx, cy + oy, 6.4, 0.24); // узел
        if (q.fire) { // уже горит: пламя расползается в обе стороны
          const w = 0.035 + 0.085 * q.fire / BURN;
          for (let i = -2; i <= 2; i++) { const [x, y] = point(h, q, clamp(q.at + w * i / 2, FROM, TO), t); fire(x, y + oy, t + i, 0.55 + 0.7 * q.fire * (1 - Math.abs(i) / 4)); }
        }
      } else {
        const tail = (o, x0, y0, burn) => {
          const n = Math.max(2, Math.ceil(o.l / 18)), lag = clamp(-o.w * 0.16, -0.7, 0.7);
          let x = x0, y = y0;
          for (let i = 0; i < n; i++) { X[i] = x; Y[i] = y; const a = o.a + lag * i / n + 0.05 * Math.sin(t * 3 + i * 0.7); x += Math.cos(a) * o.l / (n - 1); y += Math.sin(a) * o.l / (n - 1); }
          if (o.l > 6) { if (burn) braid(n, 0.8); else for (let i = 1; i < n; i++) links(X[i - 1], Y[i - 1], X[i], Y[i]); }
          return [X[n - 1], Y[n - 1]];
        };
        const [x, y] = tail(q.up, q.ax, q.ay + oy, true); if (q.up.l > 4) fire(x, y, t, 0.8);
        if (!h.gone) tail(q.low, ex, ey + oy, false);
      }
      hook(q.ax, q.ay + oy);
      if (!h.gone) hook(ex, ey + oy);
    }
    if (hit && hot && hit.q.whole) { fire(hit.x, hit.y + oy, t, 1.3); ghost(h, hit.q, t); }
  };
  // Что будет: призрак полки, когда эта верёвка сгорит
  function ghost(h, q, t) {
    const other = h.list[q.side > 0 ? 0 : 1], e = 0.5 + 0.2 * Math.sin(t * 7), n = 14;
    let x = h.x, y = h.y, a = 0;
    if (other.whole) {
      const s = other.side, [px, py] = end(h, s); a = -s * FALL;
      x = px - (Math.cos(a) * HALF * s - Math.sin(a) * TOP); y = py - (Math.sin(a) * HALF * s + Math.cos(a) * TOP);
    } else { a = h.a; y += 60 + 24 * Math.sin(t * 5); }
    for (let i = 0; i < n; i++) { const u = (i / (n - 1) - 0.5) * 208, v = 3 * Math.sin(i * 1.1 + t * 4); X[i] = x + Math.cos(a) * u - Math.sin(a) * v; Y[i] = y + Math.sin(a) * u + Math.cos(a) * v; W[i] = 13; A[i] = Math.min(1, 3 * i / n, 3 * (1 - i / (n - 1)) + 0.1); }
    R.color(1, 0.72, 0.35, 0.55 * e, 1); R.ribbon(X, Y, W, A, n);
  }
  // Свет от огня на верёвках
  Ropes.gi = h => { for (const q of h.list) if (q.whole && q.fire) { const [x, y] = point(h, q, q.at); R.color(5, 2.3, 0.6, 1); R.disc(x, y, 9); } };
})(window.AK);
