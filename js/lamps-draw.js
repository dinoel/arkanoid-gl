'use strict';
// Рисунок прожекторов (lamps.js), дымка их лучей, взвесь, которая искрится в свету, и темнота. Сами прожекторы сняты заранее:
// tools/spots строит их в объёме, считает свет и снимает на 21 угле поворота. Свет в них снят отдельно от корпуса, поэтому
// стекло горит любым цветом музыки. Лампа не освещается светом поля: у самой себя она видела бы один сплошной блик.
(function (AK) {
  const { R, U, Lamps } = AK;
  const { TAU, clamp, lerp } = U;
  const WHITE = [1, 0.96, 0.9];
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const col = (c, k = 1, a = 1, add = 0) => R.color(c[0] * k, c[1] * k, c[2] * k, a, add);
  const col2 = (c, k = 1, a = 1, add = 0) => R.color2(c[0] * k, c[1] * k, c[2] * k, a, add);
  // ---------- Прожектор ----------
  // Кадры сняты через TURN от поднятого вверх до опущенного вниз, и в каждом прожектор смотрит вправо: картинку поворачиваем за лучом, а
  // между соседними кадрами перетекают только блики. MOUNT — кадр с креплением. Правые — зеркально, верхние — тот же, повёрнутый
  const TURN = Math.PI * 8 / 180, MID = 10, MOUNT = 21, AHEAD = 1.35;
  const wrap = a => a - TAU * Math.round(a / TAU);
  function spot(q, cut) {
    const c = q.c, e = q.e, side = q.side || (q.x < 360 ? 1 : -1), norm = q.side > 0 ? 0 : q.side ? Math.PI : Math.PI / 2;
    const lean = side * wrap(q.a - norm) * (q.side ? 1 : -1), f = MID + clamp(lean / TURN, -MID, MID), up = q.side ? side : -side;
    const shade = 1.05 * (1 - 0.7 * R.dark) * (1 + 0.6 * R.solo), k = 0.95 * e / (1 + 0.45 * e), u = Lamps.UNIT; // k — огонь: в разгар музыки ярче, но не добела
    if (!R.spotReady) { // картинка ещё не загрузилась
      if (cut) return;
      R.color(0.05, 0.06, 0.08, 1); R.disc((q.hx + q.bx) / 2, (q.hy + q.by) / 2, 0.8 * u); col(mix(c, WHITE, 0.4), 0.3 + 0.8 * e); R.disc(q.bx, q.by, 0.55 * u);
      return;
    }
    if (!cut) { col(c, 0.4 * k, 1, 1); R.soft(q.bx, q.by, 3 * u); }
    R.spot(q.hx, q.hy, q.a, up, u, f, AHEAD, c[0] * k, c[1] * k, c[2] * k, shade, cut);
    R.spot(q.hx, q.hy, norm, up, u, MOUNT, 0, 0, 0, 0, shade, cut);
  }
  Lamps.draw = (g, t) => {
    if (!g.spots?.length) return;
    R.spotArt(Lamps.KINDS[g.spots[0].kind].art);
    if (g.sea?.boss && g.boss) R.spotArt(Lamps.KINDS[Lamps.SEAS[g.sea.sea % Lamps.SEAS.length][0]].art, true); // идёт бой — готовим прожекторы следующего моря
    R.lit(0);
    for (const q of g.spots) { Lamps.place(q); spot(q); }
  };

  // У поля с глухой рамкой прожекторы привинчены к ней: рамка рисуется поверх поля, а на ней — то, что от них снаружи
  const LEFT = [-1, 0, -11.5], RIGHT = [1, 0, 708.5], TOP = [0, -1, -70.5];
  Lamps.rim = g => { if (g.spots) for (const q of g.spots) spot(q, q.side > 0 ? LEFT : q.side ? RIGHT : TOP); };

  // ---------- Свет ламп ----------
  // Источники в этом кадре — для каскадов (пол) и для верха кирпичей (renderer.js)
  const lights = [], SOLO = Lamps.SOLO = { low: 0.8, gain: 0.85, show: 1.5, wide: 0.35 }; // show — нижние боковые: до босса их лучи почти не достают, им играть музыку в полную силу
  // Удильщик спрятался в темноте (hunt.js): верхние прожекторы гаснут, нижние играют, но уже тише
  const lost = (g, q) => 1 - (q.row < 1 ? 0.88 : 0.45) * (g.boss?.lurk || 0);
  // Проба (?shine=1): на обычных уровнях прожекторы приподняты над стеной и светят на неё сверху вниз, как на сцене. Луч проходит
  // над кирпичами и ложится пятном туда, куда лампа целится (q.far, lightshow.js): ближе цель — круче наклон и круглее пятно.
  // В темноте дальних морей лампа по-прежнему заливает полполя
  const raised = g => R.gi && R.gloss && !g.dark, CONE = 0.2;
  Lamps.lights = (g, gloom) => {
    lights.length = 0;
    const up = raised(g);
    for (const q of g.spots) { Lamps.place(q); q.tilt = up ? Math.atan(R.RISE / q.far) : 0; q.cone = CONE * lerp(0.85, 1.15, q.open); }
    R.shades(R.solo > 0.01 && g.boss ? AK.Shadows.cast(g.spots, g.bricks) : g.disco ? AK.Shadows.cast(g.spots, AK.DiscoDraw.solid(g)) : 0);
    for (const q of g.spots) {
      const K = Lamps.KINDS[q.kind], solo = R.solo, wide = K.flood ? R.dark * (1 - solo) : 0, s = q.light || (q.light = { col: [0, 0, 0] });
      const e = lerp(K.e, K.flood || K.e, wide) * lerp(q.e, SOLO.low + SOLO.gain * (q.row > 0 ? SOLO.show : 1) * q.e, solo) * (1 - 0.72 * gloom) * (q.burn > 0 ? 1 + 1.3 * R.dark : 1) * lost(g, q);
      if (e < 0.4) continue;
      s.tilt = q.tilt; s.cone = q.cone; s.sha = q.sha; s.x = q.bx; s.y = q.by; s.r = K.src; s.ang = q.a; s.gi = lerp(Lamps.GI, 1.2, wide) * (1 - 0.15 * solo); s.half = lerp(K.half * lerp(0.85, 1.1, q.open) * (1 + SOLO.wide * solo), Lamps.FLOOD, wide); s.soft = lerp(Lamps.SOFT, 1, wide);
      for (let i = 0; i < 3; i++) s.col[i] = q.c[i] ** 1.5 * e; // сам свет гуще, чем лампа: иначе у лампы пол выгорает добела
      lights.push(s);
    }
    if (g.boss && g.boss.lights) for (const s of g.boss.lights()) lights.push(s); // взгляд Горгоны
    return lights;
  };
  // Пятна на стене и в них — короткие тени кирпичей: свет падает сбоку. add < 1 — где сошлись несколько пятен, ярче почти не становится
  const DEEP = 9, SHADE = {}; // толщина кирпича, px
  function pools(g) {
    R.lit(0);
    for (const q of g.spots) if (q.e > 0.03) { col(q.c, 0.16 * q.e, 1, 0.75); R.pool(q.bx, q.by, q.a, q.tilt, q.cone); }
    for (const q of g.spots) {
      const c = Math.cos(q.a), s = Math.sin(q.a), tc = Math.cos(q.tilt), ts = Math.sin(q.tilt), edge = Math.cos(q.cone);
      if (q.e > 0.15) for (const k of g.bricks) {
        const dx = k.x - q.bx, dy = k.y - q.by, l = dx * c + dy * s;
        if (l < 60 || l > 480 || !k.alive || k.ghost || k.kind === 'glass' || k.show < 1) continue;
        const D = Math.hypot(dx, dy, R.RISE), a = ((l * tc + R.RISE * ts) / D - edge) / (1 - edge);
        if (a < 0.08) continue;
        const W = k.world, n = k.n * 2, v = SHADE[n] || (SHADE[n] = new Float32Array(n));
        R.color(0, 0.004, 0.02, 0.2 * Math.min(1, 1.6 * a) * Math.min(1, q.e));
        for (let j = 1; j < 3; j++) { // два слоя: дальний край тени светлее
          const far = Math.min(30, DEEP * D / R.RISE) / D * (0.35 + 0.35 * j);
          for (let i = 0; i < n; i += 2) { v[i] = W[i] + dx * far; v[i + 1] = W[i + 1] + dy * far; }
          R.poly(v);
        }
      }
    }
  }
  // Сами лучи — перед стеной, поверх кирпичей; где луч лёг на стену, он кончается
  Lamps.rays = (g, t, gloom) => {
    if (raised(g)) for (const q of g.spots) if (q.e > 0.03) { col(q.c, 0.42 * q.e / (0.7 + 0.3 * q.e) * (1 - 0.4 * gloom), 1, 1); R.beam(q.bx, q.by, q.a, 1.5 * q.cone, 1.45 * q.far + 70, t * 0.5 + q.seed); }
  };
  // Дымка луча — на полу, под кирпичами
  Lamps.beams = (g, t, gloom) => {
    const k = (R.gi ? 0.17 : 0.24) * (1 + 0.25 * gloom); // в полутьме луч только виднее
    const dark = Lamps.gloom(g);
    if (dark > 0.02) for (const b of g.balls) if (!b.grip?.hide) { // мяч в темноте — с ореолом, как фонарь ныряльщика
      const c = g.ablaze(b) ? [1, 0.45, 0.15] : [0.2, 0.62, 0.85];
      col(c, 0.12 * dark, 1, 1); R.soft(b.x, b.y, 240); col(c, 0.12 * dark, 1, 1); R.soft(b.x, b.y, 105);
    }
    if (g.disco) { AK.DiscoDraw.beams(g, t, 3.7 * k); return; }
    if (raised(g)) { pools(g); return; }
    for (const q of g.spots) {
      const K = Lamps.KINDS[q.kind];
      if (q.e < 0.03) continue;
      if (K.flood && dark > 0.02) { const h = k * dark * Math.min(1.4, q.e); col(q.c, 0.42 * h, 1, 1); R.soft(q.bx, q.by, 210); col(q.c, 0.3 * h, 1, 1); R.soft(q.bx, q.by, 90); }
      const c = g.boss?.core, near = c ? clamp((Math.hypot(c.x - q.bx, c.y - q.by) - 130) / 220, 0, 1) : 1; // босс у самой лампы — луч тише: там он гуще всего
      const lead = q.row < 0 ? R.solo : 0; // верхние в бою ведут босса: их лучи достают до моря, и видно, как он их перекрывает (у корабля и без того светлая стена)
      col(q.c, k * lerp(q.e, 0.7 + 0.45 * q.e, R.solo) * (1 + (g.mine ? 0.8 : 1.7) * lead * near + (q.row > 0 ? 0.6 * R.solo : 0)) * (1 - 0.35 * lead * (1 - near)) * (q.burn > 0 ? 1 + 0.8 * dark : 1) * lost(g, q), 1, 1);
      R.beam(q.bx, q.by, q.a, K.half * lerp(0.85, 1.1, q.open) * (1 + 0.25 * lead), 480 + 180 * R.solo + 320 * lead, t * 0.5 + q.seed, R.shaded ? q.sha : -1);
    }
  };

  // ---------- Взвесь ----------
  // Мельчайший планктон висит в воздухе и виден, только когда на него падает свет: в луче искрится, в тени пропадает
  const MOTES = 64, mote = Array.from({ length: MOTES }, (_, i) => [U.hash(i, 1, 5), U.hash(i, 2, 5), U.hash(i, 3, 5), U.hash(i, 4, 5)]);
  Lamps.motes = (g, t) => {
    if (!R.gi) return;
    for (const [a, b, c, d] of mote) {
      const x = 16 + (((a * 688 + 9 * t * (c - 0.5) + 26 * Math.sin(t * 0.21 + d * 30)) % 688) + 688) % 688, y = 80 + (((b * 780 - 7 * t * (0.3 + d) + 16 * Math.sin(t * 0.33 + a * 40)) % 780) + 780) % 780;
      R.lit(1); R.color(0.85, 0.95, 1, 0.34 * (0.6 + 0.4 * Math.sin(t * (0.8 + c) + d * TAU)), 1); R.disc(x, y, 0.9 + 1.2 * c * c);
    }
    R.lit(0);
  };

  // ---------- Темнота ----------
  // Пелена — для графики без расчёта света и для этажа Удильщика в «Часовой башне»: сетка поверх поля, у каждой точки
  // своя густота. holes — проталины: x, y, радиус, сила подряд
  const GX = 25, GY = 34, STEP = 30, X0 = -24, Y0 = 40, XY = new Float32Array(GX * GY * 2), INK = new Float32Array(GX * GY * 4), Q = new Int32Array((GX - 1) * (GY - 1) * 4);
  for (let j = 0, q = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const p = j * GX + i;
    XY[p * 2] = X0 + i * (768 / (GX - 1)); XY[p * 2 + 1] = Y0 + j * STEP;
    if (i < GX - 1 && j < GY - 1) { Q[q++] = p; Q[q++] = p + 1; Q[q++] = p + GX + 1; Q[q++] = p + GX; }
  }
  Lamps.veil = (holes, k) => {
    for (let p = 0; p < GX * GY; p++) {
      const x = XY[p * 2], y = XY[p * 2 + 1];
      let v = 1;
      for (let i = 0; i < holes.length; i += 4) {
        const dx = x - holes[i], dy = y - holes[i + 1], r = holes[i + 2], d = (dx * dx + dy * dy) / (r * r);
        if (d < 1) v *= 1 - holes[i + 3] * (1 - d) * (1 - d);
      }
      const e = clamp((y - 40) / 60, 0, 1) * clamp((980 - y) / 120, 0, 1); // к небу и воде тает
      INK[p * 4] = 0.004; INK[p * 4 + 1] = 0.008; INK[p * 4 + 2] = 0.03; INK[p * 4 + 3] = k * v * e;
    }
    R.mesh(XY, INK, Q, Q.length);
  };
  const holes = [];
  function veil(g, k) {
    holes.length = 0;
    for (const b of g.balls) holes.push(b.x, b.y, 240, 1);
    holes.push(g.paddle.x, g.paddle.y, 170, 0.9);
    for (const q of g.spots) if (q.e > 0.2) holes.push(q.bx, q.by, 340, 0.95 * Math.min(1, q.e));
    for (const s of g.shots) holes.push(s.x, s.y, 60, 0.8);
    for (const w of g.waves) holes.push(w.x, w.y, w.r * 1.2, 1 - w.t / w.max);
    for (const e of g.explQ) if (e.k) holes.push(e.x, e.y, 90, 0.7);
    for (const u of g.powerups) holes.push(u.x, u.y, 60, 0.7);
    Lamps.veil(holes, 0.93 * k);
  }
  // Камень, который помнит свет: края светятся, к середине гаснут
  const COLD = [0.16, 0.8, 1];
  function ember(k, a, t) {
    const n = k.n, wo = k.world, wi = k.worldIn, c = mix(k.color, COLD, 0.55);
    a *= 0.92 + 0.08 * Math.sin(t * 3 + k.phase);
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      col(c, 0.95 * a, 1, 1); col2(c, 0.36 * a, 1, 1);
      R.quadG(wo[i * 2], wo[i * 2 + 1], wo[j * 2], wo[j * 2 + 1], wi[j * 2], wi[j * 2 + 1], wi[i * 2], wi[i * 2 + 1]);
    }
    col(c, 0.36 * a, 1, 1); col2(c, 0.16 * a, 1, 1); R.polyShade(wi, k.x, k.y, 0, 0, 0);
  }
  Lamps.over = (g, t) => {
    const d = g.dark, k = Lamps.gloom(g);
    if (!d || k < 0.01) return;
    R.lit(0);
    if (!R.gi) veil(g, k);
    if (d.kind === 'glow') for (const b of g.bricks) if (b.alive && !b.ghost && b.glow > 0.03 && b.show >= 1) ember(b, Math.min(1, b.glow) * k, t);
  };
})(window.AK);
