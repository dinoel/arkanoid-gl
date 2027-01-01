'use strict';
// «Эхо»: головоломка без света. Комнату показывает звук: от каждого удара мяча расходится волна, и всё, до чего она
// дошла по прямой, на миг проступает россыпью светящихся точек — тем ярче, чем лучше повёрнуто к звуку. Стены звук не
// пропускают, поэтому слышно ровно то, куда может долететь мяч. Громче всего — гонги: их слышно через всю комнату, и
// гонг даёт прицелиться заново прямо в воздухе (один и тот же дважды подряд — нет). Луч прицела в темноте виден
// недалеко, а до цели, которая ещё звучит, — весь. На подаче и если долго тихо, поёт кит.
// Состояние — G.puzzle.echo; уровень включает всё это через look: 'echo'.
(function (AK) {
  const { U } = AK, { clamp, TAU } = U;
  const RAYS = 128;                               // направлений у волны: до стены в каждую сторону своё расстояние
  const SPEED = 950;                              // px/с, скорость звука
  const HIT = 235, PADDLE = 330, FAR = 1250;      // px, докуда слышно: удар о стену, о ракетку, гонг и кита
  const LIFE = 1.9, LONG = 4.4;                   // с, сколько видно услышанное: от удара и от гонга
  const KEEP = 1.7;                               // сердца и кристалл видны во столько раз дольше
  const HOLD = 0.3;                               // пока игрок целится, картина гаснет во столько раз медленнее
  const SEE = 225;                                // px, луч прицела в темноте
  const QUIET = 13, ASK = 8;                      // с без гонгов и целей — и кит поёт сам; пока мяч на ракетке — чаще
  const TURN = 0.09;                              // рад, на столько за шаг мяч сам не повернёт: был удар
  const THICK = 17;                               // px, стену слышно на всю толщину
  const COL = { steel: [0.24, 0.66, 1], gong: [1, 0.74, 0.3], heart: [1, 0.25, 0.46], gem: [0.45, 1, 0.72], soft: [1, 0.55, 0.2], whale: [0.42, 0.5, 1] };
  const rnd = U.rng(20261227);                    // свои случайные числа: на игру точки не влияют
  const E = AK.Echo = {};
  const of = G => G.puzzle?.echo;

  // ---------- Точки ----------
  // Облако точек предмета: x, y — место в его системе, nx, ny — куда смотрит поверхность (0 — внутри, слышно отовсюду),
  // at — когда услышали последний раз, a — насколько громко, life — сколько будет видно, s — размер
  function cloud(k, col, keep) { return { k, col, keep, n: 0, x: [], y: [], nx: [], ny: [], s: [], at: [], a: [], life: [], rad: 0, lit: false }; }
  function dot(c, x, y, nx, ny, s) {
    c.x.push(x); c.y.push(y); c.nx.push(nx); c.ny.push(ny); c.s.push(s * rnd.range(0.75, 1.2)); c.at.push(-1); c.a.push(0); c.life.push(1); c.n++;
    c.rad = Math.max(c.rad, Math.hypot(x, y));
  }
  // Край многоугольника v (x, y подряд), наружу — по знаку way
  function edge(c, v, way, gap, s) {
    for (let i = 0, n = v.length; i < n; i += 2) {
      const x = v[i], y = v[i + 1], ex = v[(i + 2) % n] - x, ey = v[(i + 3) % n] - y, l = Math.hypot(ex, ey) || 1, m = Math.max(1, Math.round(l / gap));
      for (let j = 0; j < m; j++) { const u = (j + rnd()) / m, o = rnd.range(-1.6, 0.6); dot(c, x + ex * u + way * ey / l * o, y + ey * u - way * ex / l * o, way * ey / l, -way * ex / l, s); }
    }
  }
  // Узнаваемый значок из точек: сердце, звезда, круги гонга
  function shape(c, n, at, s) { for (let i = 0; i < n; i++) { const [x, y] = at(i / n * TAU, i); dot(c, x, y, 0, 0, s); } }
  const heart = a => [0.72 * 16 * Math.sin(a) ** 3, -0.72 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
  const star = (a, i) => { const q = Math.abs(i * 5 % 24 / 12 - 1), r = 12.5 - 7 * q; // пять лучей по 24 точкам
    return [r * Math.sin(a + Math.PI), r * Math.cos(a + Math.PI)]; };
  function cloudOf(k) {
    const goal = k.kind === 'heart' ? 'heart' : k.pz?.star ? 'gem' : null, c = cloud(k, COL[goal || k.kind] || COL.soft, goal ? KEEP : 1);
    if (k.kind === 'gong') { for (const q of [1, 0.62, 0.24]) shape(c, Math.round(k.circle * q * 0.62), a => [k.circle * q * Math.cos(a), k.circle * q * Math.sin(a)], 2.1); return c; }
    edge(c, k.local, k.orient, goal ? 9 : 8, goal ? 2.1 : 2.6);
    if (goal === 'heart') shape(c, 22, heart, 2.8); else if (goal) shape(c, 24, star, 2.7);
    return c;
  }

  // Кит спит на дне пещеры: контур, пасть, полосы на горле, глаз, плавник, хвост
  const WHALE = [
    [-1, .05, -.98, -.12, -.86, -.25, -.6, -.34, -.3, -.35, 0, -.3, .3, -.2, .55, -.1, .78, -.07, .9, -.16, .99, -.3, 1.05, -.27, 1, -.1, .95, 0, 1.03, .1, 1.08, .24, 1, .25, .9, .13, .78, .06, .55, .12, .3, .22, 0, .28, -.3, .3, -.6, .27, -.86, .18, -.97, .11, -1, .05],
    [-1, .05, -.85, .07, -.7, .05, -.58, -.02], [-.86, .13, -.6, .2, -.35, .22, -.15, .19], [-.8, .09, -.6, .13, -.4, .14, -.25, .11],
    [-.34, .16, -.26, .36, -.12, .5, -.06, .48, -.12, .3, -.18, .14],
  ];
  function whale(x, y, q) {
    const c = cloud({ x, y }, COL.whale, 1);
    for (const v of WHALE) for (let i = 0; i + 3 < v.length; i += 2) {
      const p = j => [v[clamp(j, 0, v.length - 2)], v[clamp(j, 0, v.length - 2) + 1]], [a, b, e, f] = [p(i - 2), p(i), p(i + 2), p(i + 4)], n = Math.max(2, Math.round(Math.hypot(e[0] - b[0], e[1] - b[1]) * q / 7));
      for (let j = 0; j < n; j++) { // сплайн Катмулла — Рома: ни одной прямой
        const u = j / n, w = [-.5 * u + u * u - .5 * u ** 3, 1 - 2.5 * u * u + 1.5 * u ** 3, .5 * u + 2 * u * u - 1.5 * u ** 3, -.5 * u * u + .5 * u ** 3], at = d => q * (a[d] * w[0] + b[d] * w[1] + e[d] * w[2] + f[d] * w[3]);
        dot(c, at(0), at(1), 0, 0, 2.3);
      }
    }
    for (let i = 0; i < 9; i++) dot(c, q * (-.5 + .022 * Math.cos(i * .7)), q * (-.07 + .018 * Math.sin(i * .7)), 0, 0, 1.8);
    return c;
  }

  // ---------- Волна ----------
  // До чего звук дошёл по прямой из (x, y): расстояние до ближайшей стены в каждом из RAYS направлений
  const solid = G => G.bricks.filter(k => k.alive && !k.ghost && !k.circle && G.isFixed(k));
  function shade(G, x, y) {
    const d = new Float32Array(RAYS + 1), walls = solid(G);
    for (let i = 0; i < RAYS; i++) {
      const a = i / RAYS * TAU, dx = Math.cos(a), dy = Math.sin(a);
      let m = Math.min(FAR * 1.2, dx < 0 ? (G.L - x) / dx : dx > 0 ? (G.R - x) / dx : 1e9, dy < 0 ? (G.T - y) / dy : 1e9);
      for (const k of walls) {
        const s = (k.x - x) * dx + (k.y - y) * dy;
        if (s < -k.rad || s - k.rad > m || Math.abs((k.x - x) * dy - (k.y - y) * dx) > k.rad) continue;
        const v = k.world;
        for (let j = 0, n = v.length; j < n; j += 2) {
          const ax = v[j] - x, ay = v[j + 1] - y, ex = v[(j + 2) % n] - v[j], ey = v[(j + 3) % n] - v[j + 1], q = dx * ey - dy * ex;
          if (Math.abs(q) < 1e-6) continue;
          const t = (ax * ey - ay * ex) / q, u = (ax * dy - ay * dx) / q;
          if (t > 0.5 && t < m && u >= 0 && u <= 1) m = t;
        }
      }
      d[i] = Math.max(0, m);
    }
    d[RAYS] = d[0];
    return d;
  }
  const heard = (w, dx, dy, d) => { const i = ((Math.atan2(dy, dx) / TAU + 1) * RAYS) % RAYS | 0; return d <= Math.max(w.far[i], w.far[i + 1]) + THICK; };
  // Слышно ли точку (x, y) из (x0, y0) — для тестов и робота
  E.hears = (G, x0, y0, x, y) => heard({ far: shade(G, x0, y0) }, x - x0, y - y0, Math.hypot(x - x0, y - y0));

  // Пускает волну из (x, y): r — докуда слышно, life — сколько будет видно
  function ping(G, x, y, r, life, str = 1) {
    const e = of(G), far = shade(G, x, y), D = new Float32Array(GX * GY);
    for (let p = 0; p < D.length; p++) { const dx = XY[p * 2] - x, dy = XY[p * 2 + 1] - y, d = Math.hypot(dx, dy); D[p] = d < r && heard({ far }, dx, dy, d) ? d : 1e6; }
    if (e.waves.length > 7) e.waves.splice(e.waves.findIndex(w => w.r < FAR), 1);
    e.waves.push({ x, y, r, life, str, far, D, f: 0 });
  }

  // ---------- Правила ----------
  E.start = G => {
    const c = G.bricks.map(cloudOf), still = G.bricks.filter(k => k.kind === 'steel' && !k.motion), room = cloud({ x: 0, y: 0 }, COL.steel, 1);
    for (let y = G.T; y < 900; y += 8) { dot(room, G.L + rnd.range(-1, 2), y, 1, 0, 2); dot(room, G.R + rnd.range(-2, 1), y, -1, 0, 2); }
    for (let x = G.L; x < G.R; x += 8) dot(room, x, G.T + rnd.range(-1, 2), 0, 1, 2);
    for (const q of c) if (still.includes(q.k)) for (let i = 0; i < q.n; i++) { // камни стоят стык в стык: точки на стыке не нужны
      if (still.some(k => k !== q.k && AK.P.circleVsPoly(q.k.x + q.x[i] + q.nx[i] * 2, q.k.y + q.y[i] + q.ny[i] * 2, 0.5, k.world, k.orient))) q.s[i] = 0;
    }
    return { clouds: c, room, whale: whale(372, 706, 215), waves: [], replies: [], t: 0, night: 1, last: null, quiet: 0, serve: false, dawn: 0, swim: 0 };
  };
  // Шаг физики: где мяч резко свернул, там был удар
  E.step = (G, dt) => {
    const e = of(G);
    for (const b of G.balls) {
      if (b.stuck || b.grip) { b.head = null; continue; }
      const a = Math.atan2(b.vy, b.vx), was = b.head;
      b.head = a; b.mute = Math.max(0, (b.mute || 0) - dt);
      if (was == null || b.mute > 0 || Math.abs(U.wrap ? U.wrap(a - was) : Math.atan2(Math.sin(a - was), Math.cos(a - was))) < TURN) continue;
      b.mute = 0.07;
      const pad = b.y > G.paddle.y - 60 && b.vy < 0;
      if (pad) e.last = null;
      ping(G, b.x, b.y, pad ? PADDLE : HIT, LIFE);
      AK.A.echo?.(clamp(b.x / 360 - 1, -0.8, 0.8), pad ? 1 : 0.7);
    }
    if (G.focus?.result) return;
    const serve = G.state === 'serve';
    if (serve && !e.serve) e.quiet = ASK - 0.8; // новая подача — сразу песня
    e.serve = serve; e.quiet += dt;
    if (e.quiet > (serve ? ASK : QUIET)) E.sing(G);
  };
  // Кит поёт: волна идёт от него через всю пещеру
  E.sing = G => {
    const e = of(G), w = e.whale;
    e.quiet = 0;
    for (let i = 0; i < w.n; i++) { w.at[i] = e.t + 0.5 * (w.x[i] / 230 + 1); w.a[i] = 1; w.life[i] = 3.4; }
    ping(G, w.k.x - 190, w.k.y, FAR, LONG * 0.8, 0.8);
    AK.A.whaleSong?.(0);
  };
  E.fresh = (G, k) => of(G)?.last !== k;
  E.gong = (G, k, api) => {
    const e = of(G);
    if (k.pz.cool > 0) return;
    k.pz.cool = 0.3; k.pz.ring = 1; e.quiet = 0;
    ping(G, k.x, k.y, FAR, LONG);
    api.sfx('gong', k.pz.tone || 0, api.pan(k.x));
    if (G.focus && e.last !== k) AK.Focus.enter(G, k);
    e.last = k;
  };

  // Часы экрана: волна бежит и в замедлении, и пока игрок целится, а картина тогда гаснет медленнее
  E.tick = (G, dt, api) => {
    const e = of(G), res = G.focus?.result;
    const now = e.t += dt * (G.focus?.aim ? HOLD : 1);
    e.night = U.lerp(e.night, res ? 0 : 1, 1 - Math.exp(-dt * (res ? 1.1 : 4)));
    if (res && !e.dawn) { e.dawn = 1; ping(G, 360, 420, FAR, 9); E.sing(G); }
    if (e.dawn) { e.swim = Math.min(1, e.swim + dt * 0.7); e.whale.k.x -= 250 * e.swim * e.swim * dt; e.whale.k.y -= 34 * e.swim * dt; }
    for (const w of e.waves) {
      const f0 = w.f, f1 = w.f += SPEED * dt;
      const pass = c => {
        const { k } = c, cx = k.x - w.x, cy = k.y - w.y, dc = Math.hypot(cx, cy);
        if (k.alive === false || dc - c.rad > f1 || dc + c.rad < f0) return;
        const ca = Math.cos(k.ang || 0), sa = Math.sin(k.ang || 0);
        let got = 0;
        for (let i = 0; i < c.n; i++) {
          const dx = cx + c.x[i] * ca - c.y[i] * sa, dy = cy + c.x[i] * sa + c.y[i] * ca, d = Math.hypot(dx, dy);
          if (d <= f0 || d > f1 || d > w.r || !heard(w, dx, dy, d)) continue;
          const nx = c.nx[i] * ca - c.ny[i] * sa, ny = c.nx[i] * sa + c.ny[i] * ca, face = nx || ny ? 0.62 - 0.38 * (nx * dx + ny * dy) / (d || 1) : 1;
          const a = w.str * face * (1 - 0.5 * d / w.r), left = c.at[i] < 0 ? 0 : c.a[i] * Math.max(0, 1 - (now - c.at[i]) / c.life[i]);
          if (a < left) continue;
          c.at[i] = now; c.a[i] = a; c.life[i] = w.life * c.keep; got++;
        }
        if (got) { c.lit = true; c.heard = now; c.span = w.life * c.keep; }
        if (got && c.keep > 1 && (w.said ||= new Set()) && !w.said.has(k)) { // цель отзывается
          w.said.add(k);
          e.replies.push({ x: k.x, y: k.y, t: 0, col: c.col });
          api.sfx('reply', k.kind === 'heart', api.pan(k.x), clamp(1.1 - dc / 800, 0.3, 1));
        }
      };
      for (const c of e.clouds) pass(c);
      pass(e.room);
      if (w.r >= FAR && w.life === LONG) pass(e.whale);
    }
    e.waves = e.waves.filter(w => w.f < w.r + SPEED * 0.7);
    for (const q of e.replies) q.t += dt;
    e.replies = e.replies.filter(q => q.t < 0.8);
    for (const k of G.bricks) if (k.kind === 'gong' && k.pz.ring > 0) k.pz.ring = Math.max(0, k.pz.ring - dt * 0.7);
  };
  // Насколько ещё слышно деталь: 0…1
  E.ringing = (G, k) => { const e = of(G), c = e && e.clouds.find(q => q.k === k); return c?.heard != null ? clamp(1 - (e.t - c.heard) / c.span, 0, 1) : 0; };
  // Докуда виден луч прицела к цели k
  E.reach = (G, k) => { const e = of(G); return !e || e.night < 0.5 || (k && E.ringing(G, k) > 0.12) ? Infinity : SEE; };
  // Где звук искажает пространство: [x, y, радиус, сила] — ровно по фронту волны
  E.warps = G => of(G).waves.filter(w => w.f < w.r).slice(-3).map(w => [w.x, w.y, w.f, 15 * w.str * (1 - w.f / w.r) * Math.min(1, w.f / 70)]);
  E.night = G => of(G)?.night || 0;

  // ---------- Рисунок ----------
  // Темнота — сетка поверх поля: у каждой точки своя густота. Проталины — у мяча и ракетки и сразу за волной
  const GX = 40, GY = 50, CELL = 20, XY = new Float32Array(GX * GY * 2), INK = new Float32Array(GX * GY * 4), Q = new Int32Array((GX - 1) * (GY - 1) * 4);
  for (let j = 0, q = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const p = j * GX + i;
    XY[p * 2] = -30 + i * CELL; XY[p * 2 + 1] = 40 + j * CELL;
    if (i < GX - 1 && j < GY - 1) { Q[q++] = p; Q[q++] = p + 1; Q[q++] = p + GX + 1; Q[q++] = p + GX; }
  }
  function dark(G, e, R) {
    const p0 = G.paddle, holes = G.balls.map(b => [b.x, b.y, 105, 0.9]).concat([[p0.x, p0.y, 150, 0.85]]);
    for (let p = 0; p < GX * GY; p++) {
      const x = XY[p * 2], y = XY[p * 2 + 1];
      let v = 1;
      for (const [hx, hy, r, k] of holes) { const d = ((x - hx) ** 2 + (y - hy) ** 2) / (r * r); if (d < 1) v *= 1 - k * (1 - d) * (1 - d); }
      for (const w of e.waves) { const d = w.D[p], b = w.f - d; if (b > 0) v *= 1 - 0.8 * w.str * (1 - 0.6 * d / w.r) * Math.exp(-b / 150); }
      INK[p * 4] = 0.003; INK[p * 4 + 1] = 0.006; INK[p * 4 + 2] = 0.022;
      INK[p * 4 + 3] = 0.985 * e.night * v * clamp((y - 40) / 40, 0, 1) * clamp((1010 - y) / 90, 0, 1);
    }
    R.mesh(XY, INK, Q, Q.length);
  }
  // Кит дышит, а проснувшись, уплывает и бьёт хвостом
  const wag = (e, x, t) => { const u = (x / 215 + 1) / 2; return (3 + 30 * e.swim * u * u) * Math.sin(t * (1.1 + 1.6 * e.swim) - u * 2.6); };
  const smooth = q => q * q * (3 - 2 * q);
  function points(e, c, R, t) {
    const { k } = c, now = e.t, ca = Math.cos(k.ang || 0), sa = Math.sin(k.ang || 0);
    let any = false;
    for (let i = 0; i < c.n; i++) {
      if (c.at[i] < 0 || !c.s[i]) continue;
      const age = now - c.at[i], q = 1 - age / c.life[i];
      if (q <= 0) { c.at[i] = -1; continue; }
      any = true;
      if (age < 0) continue;
      const hot = Math.exp(-age * 8) * (k.kind === 'gong' ? 0.2 : 1), a = c.a[i] * smooth(Math.min(1, q * 1.7)) * (0.85 + 0.15 * Math.sin(t * 3 + i * 2.4)), out = 9 * (1 - q) ** 3;
      const lx = c.x[i] + c.nx[i] * out, ly = c.y[i] + c.ny[i] * out - (c.nx[i] || c.ny[i] ? 0 : 4 * (1 - q) ** 3) + (c === e.whale ? wag(e, c.x[i], t) : 0);
      const g = 0.6 * hot, s = c.s[i] * (1 + 0.7 * hot) * (0.75 + 0.25 * q);
      R.color(c.col[0] + (1 - c.col[0]) * g, c.col[1] + (1 - c.col[1]) * g, c.col[2] + (1 - c.col[2]) * g, Math.min(1, a * (1.5 + hot)), 1);
      R.disc(k.x + lx * ca - ly * sa, k.y + lx * sa + ly * ca, s);
    }
    c.lit = any;
  }
  // Фронт волны: кольцо доходит до стены и там рассыпается
  const N = RAYS + 1, RX = new Float32Array(N), RY = new Float32Array(N), RW = new Float32Array(N), RA = new Float32Array(N);
  function front(w, back, a, width, R, t) {
    const f = w.f - back;
    if (f < 6 || a < 0.01) return;
    for (let i = 0; i < N; i++) {
      const g = i / RAYS * TAU, d = Math.min(f, w.far[i]), over = f - w.far[i], ripple = 1.6 * Math.sin(g * 9 + t * 11) * Math.min(1, f / 200);
      RX[i] = w.x + (d + ripple) * Math.cos(g); RY[i] = w.y + (d + ripple) * Math.sin(g);
      RA[i] = f > w.r ? Math.max(0, 1 - (f - w.r) / 60) : 1;
      if (over > 0) RA[i] *= Math.max(0, 1 - over / 34);
      RW[i] = width * (0.8 + 0.35 * Math.sin(g * 5 - t * 6));
    }
    for (let i = 1; i < N; i++) if (Math.abs(Math.min(f, w.far[i]) - Math.min(f, w.far[i - 1])) > 16) RA[i] = RA[i - 1] = 0; // за углом — разрыв
    RA[0] = RA[N - 1] = Math.min(RA[0], RA[N - 1]);
    R.color(0.35, 0.8, 1, a, 1); R.ribbon(RX, RY, RW, RA, N);
  }
  E.over = (G, t) => {
    const e = of(G), R = AK.R;
    if (!e) return;
    R.lit(0);
    if (e.night > 0.01) dark(G, e, R);
    points(e, e.whale, R, t);
    points(e, e.room, R, t);
    for (const c of e.clouds) if (c.lit && c.k.alive) points(e, c, R, t);
    for (const w of e.waves) {
      const a = w.str * Math.max(0, 1 - w.f / (w.r * 1.05)) ** 0.7;
      front(w, 0, 0.7 * a, 2.1, R, t); front(w, 20, 0.3 * a, 1.6, R, t); front(w, 44, 0.16 * a, 1.4, R, t);
    }
    for (const q of e.replies) { const u = q.t / 0.8; R.color(...q.col, 0.6 * (1 - u) ** 1.5, 1); R.ring(q.x, q.y, 18 + 34 * u, 0.05); R.ring(q.x, q.y, 10 + 24 * u, 0.05); }
  };
  // Гонг: бронзовый диск, дрожит от удара
  E.disc = (k, show, t) => {
    const R = AK.R, z = k.pz.ring || 0, r = k.circle * show, x = k.x + 2.4 * z * z * Math.sin(t * 60), y = k.y;
    R.lit(1);
    R.color(0.3, 0.17, 0.06, 1); R.disc(x, y, r);
    R.color(0.72, 0.46, 0.18, 1); R.disc(x, y, r * 0.9);
    R.color(0.46, 0.28, 0.1, 1); R.disc(x, y, r * 0.66);
    R.color(0.86, 0.6, 0.26, 1); R.disc(x, y, r * 0.28);
    R.lit(0);
    R.color(1, 0.8, 0.45, 0.35 + 0.5 * z, 1); R.ring(x, y, r * 0.93, 0.05); R.ring(x, y, r * 0.5, 0.05);
    if (z > 0) { R.color(1, 0.7, 0.3, 0.5 * z, 1); R.soft(x, y, r * 2.4); }
  };
})(window.AK);
