'use strict';
// Боссы неба и камня — Морской колосс, Феникс сияния и Механическое солнце. Устроены так же, как остальные (boss.js):
// настоящие кирпичи, позу которых каждый шаг задаёт скелет.
(function (AK) {
  const { U, P, R } = AK;
  const { clamp, lerp, TAU } = U;
  const { ASSEMBLE, SZ: UNIT, boss, part, frac, rage, sink, shotSpeed, aim, lob, veil, flex, wrap, lighter, pan, tile, rig, rope, ropeStep, cut,
    eye, chargeFx, hpBar, tongue, strand } = AK.BossKit;
  const DEG = Math.PI / 180;
  const ease = (dt, k) => 1 - Math.exp(-dt * k);
  const pa = [0, 0], pb = [0, 0], pc = [0, 0];
  const seen = bs => clamp((bs.t - 1.2) / 1.2, 0, 1) * (bs.dying ? Math.max(0, 1 - bs.deathT * 1.5) : 1);
  const flip = pts => pts.map(([x, y]) => [-x, y]);

  // ---------- Морской колосс ----------
  // Ожившая статуя морского царя: каменная голова в коралловой короне и две руки, которые живут сами по себе. Рука,
  // мимо которой летит мяч, хватает его, замахивается и бросает — пунктир показывает куда. А заряжаясь, колосс сжимает
  // кулак, заносит его над ракеткой и бьёт по воде: столб света под кулаком — место удара. Кто остался под ним,
  // оглушён, а по воде расходится волна. Разбей ладонь — рассыплется вся рука; без рук он роняет камни из короны.
  // Сердце — в открытом рту, под усами; борода ниже него раздвоена.
  const GRAB_R = 34, HOLD = 1.05, WIND = 1.15, DROP = 2300, REST = 0.75;
  function colossus(level, rng, tier) {
    const hue = rng.range(0.44, 0.5);
    const bs = boss('TIDE COLOSSUS', level, rng, hue, tier), SZ = UNIT * (bs.z = 1.34);
    bs.hint = 'it catches the ball: watch the dotted line';
    bs.period = 4.6 - 0.35 * tier; bs.chargeT = 0.7;
    bs.eyeCol = [0.35, 0.9, 1];
    bs.c1 = U.hsl(0.52, 0.6, 0.42); bs.c2 = U.hsl(0.5, 0.8, 0.56);
    const rock = (i, l) => U.hsl(hue + 0.05 * U.hash(i, 1, 9), 0.16, l + 0.05 * U.hash(i, 2, 9)), coral = i => U.hsl(0.97 + 0.03 * (i % 3), 0.72, 0.58);
    const st = { mat: 'stone' };
    part(bs, 'core', P.ngon(20, 16), 'strong', 10 + 3 * tier, U.hsl(0.5, 0.55, 0.72), { circle: 16, density: 2 });
    const face = (pts, hp, l, i, o) => { tile(bs, 'face', pts, 1, hp > 1 ? 'strong' : 'normal', hp, rock(i, l), { note: 4, ...st, ...o }); };
    const pair = (pts, hp, l, i, o) => { face(pts, hp, l, i, o); face(flip(pts), hp, l, i + 20, o); };
    pair([[0.6, -73], [30, -71], [50, -54], [51, -46], [0.6, -46]], 2, 0.5, 0);                       // лоб
    pair([[5, -45], [51, -45], [61, -35], [57, -28], [36, -29], [11, -36]], 1, 0.44, 1);                // бровь
    pair([[43, -27], [58, -27], [66, -8], [62, 15], [46, 9], [41, -8]], 1, 0.5, 2);                     // скула
    pair([[15, -3], [38, -3], [45, 10], [61, 16], [54, 27], [29, 18], [17, 8]], 1, 0.47, 3);            // щека
    pair([[19, 11], [30, 20], [52, 28], [46, 39], [25, 32], [19, 22]], 1, 0.54, 8);                     // ус
    face([[-8, -36], [8, -36], [9, -14], [13, 4], [0, 11], [-13, 4], [-9, -14]], 1, 0.57, 4);            // нос
    pair([[20, 34], [34, 38], [34, 64], [25, 68]], 1, 0.45, 5);                                         // борода: по прядям, посередине просвет
    pair([[35.5, 38], [50, 41], [47, 67], [35.5, 65]], 1, 0.4, 7);
    pair([[52, 30], [63, 18], [62, 45], [52, 56]], 1, 0.38, 6);
    pair([[26, 69], [45, 68], [38, 95], [31, 98]], 1, 0.42, 9);
    // корона из кораллов
    [[0, 42, 11], [22, 35, 9.5], [41, 27, 8]].forEach(([x, h, w], i) => {
      const pts = s => [[s * x - w, -73 + i * 5], [s * x + w, -73 + i * 5], [s * (x + i * 6) + 2.4, -73 - h], [s * (x + i * 6) - 2.4, -73 - h]];
      for (const s of i ? [-1, 1] : [1]) tile(bs, 'crown', pts(s), 0.5, 'normal', 1, coral(i), { note: 9, ...st });
    });
    for (const s of [-1, 1]) { const m = part(bs, 'lamp', P.ngon(14, 11), 'strong', 2, [0.4, 0.7, 0.75], { circle: 11 }); m.ox = 27 * s; m.oy = -16; }
    // руки: ладонь, четыре пальца из двух фаланг и большой палец. Пальцы смотрят вниз; координаты — от середины ладони
    bs.hands = [-1, 1].map(s => {
      const h = { s, x: 360 + s * 150, y: 330, vx: 0, vy: 0, rot: 0, vr: 0, curl: 0.25, ball: null, hold: 0, slam: 0, sx: 0, wait: 1, kits: [], tip: [0, 0] };
      const m = tile(bs, 'palm', [[-24, -20], [20, -22], [27, 4], [18, 20], [-20, 20], [-27, 0]], 0.8, 'strong', 2, rock(40 + s, 0.52), { note: 3, vital: true, ...st });
      Object.assign(m, { hand: h, palm: true }); h.kits.push(m);
      const w = tile(bs, 'wrist', [[-15, -44], [15, -44], [19, -23], [-19, -22]], 0.8, 'normal', 1, coral(s + 1), { note: 5, ...st });
      Object.assign(w, { hand: h }); h.kits.push(w);
      for (let i = 0; i < 4; i++) {
        const len = [22, 26, 25, 19][i], base = [-20 + i * 13.4, 21 - Math.abs(i - 1.5) * 2];
        for (let j = 0; j < 2; j++) {
          const l = j ? len * 0.85 : len, wd = j ? 5.6 : 6.3;
          const f = part(bs, 'finger', P.inset([-wd, -l / 2, wd, -l / 2, wd * (j ? 0.7 : 1), l / 2, -wd * (j ? 0.7 : 1), l / 2], 0.4), 'normal', 1, rock(i * 3 + j + 50, 0.5), { note: 6 + j, ...st });
          Object.assign(f, { hand: h, base, len, i, j, l }); h.kits.push(f);
        }
      }
      for (let j = 0; j < 2; j++) {
        const l = j ? 16 : 20, f = part(bs, 'finger', P.inset([-6.8, -l / 2, 6.8, -l / 2, 5.4, l / 2, -5.4, l / 2], 0.4), 'normal', 1, rock(60 + j, 0.48), { note: 6, ...st });
        Object.assign(f, { hand: h, base: [24 * -s, 0], len: 20, i: 4, j, l }); h.kits.push(f);
      }
      return h;
    });
    bs.bound = () => {
      for (const h of bs.hands) { h.kits = h.kits.map(m => bs.parts.find(k => k.m === m)); h.palm = h.kits[0]; }
      bs.lamps = bs.parts.filter(k => k.boss === 'lamp');
    };
    const q = rig(bs.z);
    let cx = null, cy = 0, mouth = 0, slams = 0;
    const live = h => h.palm.alive;
    // точка ладони (в её координатах) — на поле
    const inHand = (h, x, y, out) => { const c = Math.cos(h.rot), s = Math.sin(h.rot); out[0] = h.x + (x * c - y * s) * SZ; out[1] = h.y + (x * s + y * c) * SZ; return out; };

    bs.pose = (dt, g) => {
      bs.mt += dt;
      const t = bs.mt, p = g.paddle, ch = bs.charging ? bs.charge : 0;
      const busy = bs.hands.some(h => h.slam > 0);
      let nx = 360 + 62 * Math.sin(0.22 * t + bs.p1), ny = 278 + 22 * Math.sin(0.43 * t + bs.p2);
      ny += sink(bs, ny, 92 * SZ);
      nx = clamp(lerp(nx, bs.fx, 0.5 * bs.dive), 262, 458);
      if (!bs.dying || cx === null) { cx = nx; cy = ny; }
      const shy = bs.dying ? (Math.random() - 0.5) * 5 : 0;
      q.set(cx + shy, cy + shy - 6 * bs.recoil, 1, 0.05 * Math.sin(t * 0.8) + (bs.dying ? 0.12 * bs.deathT : 0));
      mouth += ((busy || ch > 0 ? 1 : 0.35 + 0.15 * Math.sin(t * 1.3)) - mouth) * ease(dt, 5);
      for (const k of bs.parts) {
        if (!k.alive || k.m.hand) continue;
        const m = k.m;
        if (k.boss === 'core') q.at(0, 27 + 3 * mouth, pa);
        else q.at(m.ox, m.oy + (m.oy > 50 ? 5 * mouth : m.oy > 30 ? 3 * mouth : 0) + (m.oy > 20 ? 1.2 * Math.sin(t * 1.7 + m.ox * 0.05) : 0), pa);
        k.tx = pa[0]; k.ty = pa[1]; k.ta = q.rot;
      }
      for (const h of bs.hands) {
        if (!live(h)) { // ладонь разбита — рука рассыпается; мяч на свободе
          if (h.ball) { bs.api.toss(h.ball, 0, bs.api.speed()); h.ball = null; }
          h.slam = 0;
          for (const k of h.kits) if (k.alive) bs.api.destroy(k, false);
          continue;
        }
        h.wait -= dt;
        // где руке быть: по бокам от головы; чуть тянется к летящему рядом мячу
        let tx = cx + h.s * (194 + 10 * Math.sin(t * 0.9 + h.s)), ty = cy + 96 + 16 * Math.sin(t * 1.15 + h.s * 1.7), tr = -h.s * 0.25 + 0.08 * Math.sin(t * 1.4 + h.s), curl = 0.28 + 0.08 * Math.sin(t * 1.9 + h.s), k = 30;
        const by = h.slam > 0 || h.ball || bs.dying || !bs.born ? null : g.balls.find(b => !b.stuck && !b.bub && !b.grip && !b.dead && Math.hypot(b.x - h.x, b.y - h.y - 25) < 150);
        if (by && h.wait <= 0) { tx += clamp(by.x - tx, -46, 46); ty += clamp(by.y - 25 - ty, -40, 40); curl = 0.05; k = 60; }
        inHand(h, 0, 36, pb);
        if (h.ball) {
          h.hold += dt;
          const u = h.hold / HOLD;
          // замах: рука отходит вверх-назад, а потом рывком вперёд
          curl = 0.95; ty = cy + 40 - 60 * U.smooth(Math.min(1, u * 1.3)); tx = cx + h.s * 205; tr = -h.s * 0.7 * Math.min(1, u * 1.4);
          const d = Math.hypot(p.x + h.off - h.x, p.y - h.y) || 1;
          h.dx = (p.x + h.off - h.x) / d; h.dy = (p.y - h.y) / d;
          if (h.dy < 0.5) { h.dy = 0.5; h.dx = Math.sign(h.dx) * 0.866; }
          if (u >= 1 || bs.dying) {
            const v = bs.api.speed();
            bs.api.toss(h.ball, h.dx * v, h.dy * v);
            h.vx += h.dx * 700; h.vy += h.dy * 700; h.ball = null; h.wait = 3.2;
            bs.api.sfx('throwBall', pan(h.x));
          }
        } else if (h.slam > 0) {
          const z = h.slam += dt;
          curl = 1.15; tr = 0;
          const bottom = (g.paddle.y - g.paddle.r - 17) - 40 * SZ; // под кулаком остаётся просвет для мяча
          if (z < WIND) { // заносит кулак и ведёт его за ракеткой, перед самым ударом место уже не меняется
            if (z < WIND * 0.68) h.sx += clamp(p.x - h.sx, -330 * dt, 330 * dt);
            tx = h.sx; ty = 210 - 34 * U.smooth(z / WIND) + (z > WIND * 0.8 ? (Math.random() - 0.5) * 6 : 0); k = 70;
          } else if (!h.hit) {
            h.vx = 0; h.vy = DROP; h.x = h.sx; h.rot = 0; h.vr = 0;
            h.y = Math.min(bottom, h.y + DROP * dt); tx = h.x; ty = h.y; k = 0;
            if (h.y >= bottom) {
              h.hit = true; h.vy = 0; h.slam = WIND; slams++;
              bs.api.slam(h.x);
              if (Math.abs(p.x - h.x) < p.hw + p.r + 24 * SZ) bs.api.stun(p.x, bs.eyeCol);
            }
          } else if (z < WIND + REST) { tx = h.sx; ty = bottom; k = 0; h.vx = h.vy = 0; h.y = bottom; }
          else { h.slam = 0; h.wait = 0.8; }
          if (bs.dying) h.slam = 0;
        } else if (h.wait <= 0 && bs.born && !bs.dying) {
          for (const b of g.balls) {
            if (b.stuck || b.bub || b.grip || b.dead || b.rise || b.pass) continue;
            if (Math.hypot(b.x - pb[0], b.y - pb[1]) < GRAB_R * SZ && h.kits.filter(f => f.alive && f.boss === 'finger').length >= 3) {
              h.ball = b; h.hold = 0; h.off = bs.rng.range(-70, 70); h.dx = 0; h.dy = 1;
              bs.api.grab(b, h.at = { x: pb[0], y: pb[1] }, h);
              bs.api.sfx('grab', pan(h.x));
              break;
            }
          }
        }
        // пружина ведёт руку к месту, пальцы сжимаются и разжимаются
        const cc = k ? 2 * Math.sqrt(k) * 0.72 : 0;
        h.vx += ((tx - h.x) * k - h.vx * cc) * dt; h.vy += ((ty - h.y) * k - h.vy * cc) * dt;
        if (!(h.slam >= WIND)) { h.x += h.vx * dt; h.y += h.vy * dt; }
        h.x = clamp(h.x, 66, 654); h.y = Math.max(h.y, 72 + 58 * SZ);
        h.vr += ((tr - h.rot) * 60 - h.vr * 11) * dt; h.rot += h.vr * dt;
        h.curl += (curl - h.curl) * ease(dt, curl > 0.8 ? 16 : 7);
        for (const f of h.kits) {
          if (!f.alive) continue;
          const m = f.m;
          if (m.base) {
            // палец сгибается в глубину: видимая длина фаланг короче; большой — ещё и заходит вбок
            const thumb = m.i === 4, b1 = h.curl * 1.15 + (thumb ? 0 : 0.06 * Math.sin(t * 2 + m.i * 0.8)), b2 = h.curl * 2.25;
            const l1 = m.len * Math.max(0.32, Math.cos(b1)), l2 = m.len * 0.85 * (Math.cos(b2) > 0 ? Math.max(0.3, Math.cos(b2)) : Math.min(-0.3, Math.cos(b2)));
            const a = thumb ? h.s * (0.95 - 1.1 * h.curl) : (m.i - 1.5) * -0.13 * (1 - Math.min(1, h.curl));
            const dx = -Math.sin(a), dy = Math.cos(a), far = m.j ? l1 + l2 * 0.5 : l1 * 0.5;
            inHand(h, m.base[0] + dx * far, m.base[1] + dy * far, pa);
            f.tx = pa[0]; f.ty = pa[1]; f.ta = h.rot + a;
            flex(f, 1, 0, 0, Math.max(0.36, Math.abs(m.j ? l2 : l1) / m.l));
          } else { inHand(h, m.ox, m.oy, pa); f.tx = pa[0]; f.ty = pa[1]; f.ta = h.rot; }
        }
        inHand(h, 0, 34, pb);
        if (h.at) { h.at.x = pb[0]; h.at.y = pb[1]; }
      }
    };
    bs.fire = g => {
      const free = bs.hands.filter(h => live(h) && !h.ball && !(h.slam > 0));
      if (free.length && (slams % 3 !== 2 || !rage(bs))) {
        const h = free.sort((a, b) => Math.abs(a.x - g.paddle.x) - Math.abs(b.x - g.paddle.x))[0];
        h.slam = 0.001; h.hit = false; h.sx = clamp(h.x, 70, 650);
        bs.api.sfx('fist', pan(h.x), WIND);
        return;
      }
      slams++;
      const n = rage(bs) ? 4 : 3;
      for (let i = 0; i < n; i++) {
        q.at(lerp(-48, 48, i / (n - 1)), -92, pa);
        const vy = -190 - 20 * (i % 2), tx = clamp(g.paddle.x + (i - (n - 1) / 2) * 110, 36, 684);
        bs.api.shoot(pa[0], pa[1], lob(pa[0], pa[1], tx, g.paddle.y, vy, 380), vy, 'rock', [0.45, 0.9, 1]);
      }
      bs.api.sfx('bossShot', 'rock', pan(q.x));
    };

    bs.under = t => {
      const a = seen(bs);
      if (a <= 0) return;
      const kelp = [0.16, 0.55, 0.42], glow = bs.eyeCol;
      R.lit(0);
      q.at(0, 0, pa);
      R.color(0.2, 0.6, 0.75, 0.15 * a, 1); R.soft(pa[0], pa[1], 175 * SZ);
      // место удара: столб света под кулаком и круг на воде
      for (const h of bs.hands) if (h.slam > 0 && h.slam < WIND && live(h)) {
        const k = U.smooth(h.slam / WIND), lock = h.slam > WIND * 0.68, y1 = 898, w = lerp(52, 38, k);
        const c = lock ? [1, 0.45, 0.3] : glow;
        AK.Rays.haze(h.sx, h.y + 40, h.sx, y1, t, { col: c, w: w * 0.95, k: (lock ? 2.4 : 1.5) * k * a, amp: 9, seed: h.s });
        for (let i = 0; i < 5; i++) { const u = (t * 1.2 + i / 5) % 1; R.color(c[0], c[1], c[2], Math.min(1, 1.6 * Math.sin(u * Math.PI) * k * a), 1); AK.Rays.ripple(h.sx + 5 * Math.sin(u * 7 + t * 2), lerp(h.y + 70, y1 - 22, u), w * lerp(0.45, 0.95, u), 15, 2.2, t, i); }
      }
      // руки держатся за голову струями воды
      for (const h of bs.hands) {
        if (!live(h)) continue;
        q.at(h.s * 46, 66, pa); inHand(h, 0, -44, pb);
        const mx = (pa[0] + pb[0]) / 2, my = Math.max(pa[1], pb[1]) + 26 + 8 * Math.sin(t * 2 + h.s);
        for (let j = 0; j < 4; j++) {
          let px = pa[0], py = pa[1];
          for (let i = 1; i <= 12; i++) {
            const u = i / 12, w = 1 - u, sw = Math.sin(u * Math.PI) * 9 * Math.sin(t * 5 - u * 7 + j * 1.6);
            const x = w * w * pa[0] + 2 * w * u * mx + u * u * pb[0], y = w * w * pa[1] + 2 * w * u * my + u * u * pb[1] + sw;
            R.color(0.3, 0.75, 1, (j ? 0.34 : 0.16) * a, 1); R.line(px, py, x, y, j ? 2.6 : 20);
            px = x; py = y;
          }
        }
      }
      // волосы и борода из водорослей: колышутся, как под водой
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
        const v = [], top = i < 5, x0 = s * (top ? 50 + i * 3 : 30 + (i - 5) * 9), y0 = top ? -46 + i * 15 : 60 + (8 - i) * 6, n = 8;
        for (let j = 0; j <= n; j++) {
          const u = j / n, len = top ? 62 + 8 * i : 58 - 5 * (i - 5);
          q.at(x0 + s * (top ? 1 : 0.15) * len * u * (0.75 - 0.35 * u) + Math.sin(t * 1.6 + i * 0.7 + u * 4 + s) * 9 * u, y0 + len * u * (0.25 + 0.75 * u), pa); v.push(pa[0], pa[1]);
        }
        // лист: лента с волнистым краем, половина темнее, половина светлее, по середине — жилка
        const l = 0.6 + 0.4 * U.hash(i, s, 4), m = v.length / 2;
        let ax = 0, ay = 0, bx = 0, by = 0, ox = 0, oy = 0;
        for (let j = 0; j < m; j++) {
          const p = Math.max(0, j - 1) * 2, e = Math.min(m - 1, j + 1) * 2, dx = v[e] - v[p], dy = v[e + 1] - v[p + 1], d = Math.hypot(dx, dy) || 1, u = j / (m - 1);
          const w = (i % 2 ? 8 : 11) * SZ * 0.62 * Math.sin((0.18 + 0.82 * u) * Math.PI) ** 0.7 * (1 + 0.3 * Math.sin(j * 2.5 + i)), nx = (-dy / d) * w, ny = (dx / d) * w, x = v[j * 2], y = v[j * 2 + 1];
          if (j) {
            R.color(kelp[0] * l * 0.45, kelp[1] * l * 0.5, kelp[2] * l * 0.6, 0.97 * a); R.quad(ax, ay, ox, oy, x, y, x + nx, y + ny);
            R.color(kelp[0] * l * 1.1, kelp[1] * l * 1.05, kelp[2] * l, 0.97 * a); R.quad(ox, oy, bx, by, x - nx, y - ny, x, y);
            R.color(0.5, 1, 0.8, 0.22 * a, 1); R.line(ox, oy, x, y, 1.2);
          }
          ax = x + nx; ay = y + ny; bx = x - nx; by = y - ny; ox = x; oy = y;
        }
      }
      // камень под плитами лица и тёмный рот
      const v = [];
      for (const [x, y] of [[0, -71], [29, -69], [49, -52], [59, -34], [64, -8], [60, 44], [46, 66], [37, 92], [29, 90], [22, 40], [0, 46], [-22, 40], [-29, 90], [-37, 92], [-46, 66], [-60, 44], [-64, -8], [-59, -34], [-49, -52], [-29, -69]]) { q.at(x, y, pa); v.push(pa[0], pa[1]); }
      q.at(0, 0, pb);
      R.color(0.1, 0.15, 0.17, 0.97 * a); R.fan(v, pb[0], pb[1]);
      q.at(0, 28, pa);
      R.color(0.3, 0.9, 1, (0.28 + 0.3 * mouth) * a, 1); R.soft(pa[0], pa[1], 48 * SZ);
    };
    bs.over = t => {
      const a = seen(bs), c = bs.core, glow = bs.eyeCol;
      R.lit(0);
      // трещины в камне светятся: по лбу и скулам бежит голубой ток
      if (a > 0 && !bs.dying) {
        for (const [pts, ph] of [[[-30, -62, -20, -54, -24, -47], 0], [[26, -64, 18, -55, 30, -48], 1], [[-58, -8, -50, 2, -53, 11], 2], [[56, -18, 50, -6, 56, 5], 3], [[-4, -64, 3, -56, -2, -46], 4]]) {
          const k = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.2 - ph * 1.1)) ** 2, v = [];
          for (let i = 0; i < pts.length; i += 2) { q.at(pts[i], pts[i + 1], pa); v.push(pa[0], pa[1]); }
          strand(v, glow, 0.75 * k * a, 1.3);
        }
        for (const k of bs.lamps) {
          if (!k.alive || k.show <= 0) continue;
          const z = k.show * SZ, h = 0.5 + 0.5 * Math.max(bs.charge, bs.hands.some(o => o.slam > 0) ? 1 : 0), lx = bs.look[0] * 2.6, ly = bs.look[1] * 2.6;
          R.color(glow[0], glow[1], glow[2], 0.55 * h, 1); R.soft(k.x, k.y, 25 * z);
          R.color(0.01, 0.05, 0.07, 1); R.disc(k.x, k.y, 9.4 * z);
          R.color(0.3, 0.8, 1, h, 1); R.disc(k.x + lx, k.y + ly, 6 * z);
          R.color(0.9, 1, 1, h, 1); R.disc(k.x + lx, k.y + ly, 3 * z);
        }
        for (const k of bs.parts) {
          if (!k.alive || k.boss !== 'crown' || k.show < 0.9) continue;
          const s = Math.sign(k.m.ox), x = k.m.ox, y = k.m.oy;
          for (const [dy, r] of [[8, 2.2], [0, 1.8], [-9, 1.5]]) { q.at(x + s * (2 - dy * 0.12), y + dy, pa); R.color(1, 0.8, 0.72, 0.85); R.disc(pa[0], pa[1], r * 1.5); R.color(k.color[0] * 0.4, k.color[1] * 0.4, k.color[2] * 0.4, 1); R.disc(pa[0], pa[1], r * 0.7); }
          q.at(x + s * 2.5, y - 24, pa);
          R.color(1, 0.55, 0.5, 0.35 + 0.2 * Math.sin(t * 2.4 + x), 1); R.soft(pa[0], pa[1], 15);
        }
      }
      if (c.alive && c.show > 0) {
        eye(c.x, c.y, 12 * c.show * SZ, bs, bs.eyeCol);
        if (!bs.hands.some(live)) { q.at(0, -84, pa); chargeFx(bs, pa[0], pa[1], glow, t); }
      }
      for (const h of bs.hands) {
        if (!live(h) || h.palm.show <= 0) continue;
        // на ладони — светящийся знак волны; сжатый кулак раскаляется
        const heat = h.slam > 0 ? Math.min(1, h.slam / WIND) : 0, hc = [lerp(glow[0], 1, heat), lerp(glow[1], 0.5, heat), lerp(glow[2], 0.3, heat)];
        const v = [];
        for (let i = 0; i <= 20; i++) { const u = i / 20 * 2.2 * TAU, r = 2 + u * 0.72; inHand(h, Math.cos(u) * r * h.s, -2 + Math.sin(u) * r, pa); v.push(pa[0], pa[1]); }
        strand(v, hc, (0.6 + 0.4 * heat) * h.palm.show, 1.5);
        if (heat > 0) { R.color(1, 0.5, 0.25, 0.35 * heat, 1); R.soft(h.x, h.y + 14, 72); }
        if (h.ball) { // куда бросит
          const u = Math.min(1, h.hold / 0.35), x = h.at.x, y = h.at.y;
          R.color(0.5, 0.95, 1, 0.55 * u, 1); R.soft(x, y, 52);
          AK.Rays.dots(x, y, x + h.dx * 480, y + h.dy * 480, t, { col: [0.6, 1, 1], a: u, gap: 26, speed: 260, r: 2.8, far: true, from: 40 });
        }
      }
      hpBar(bs);
    };
    bs.gi = () => {
      const c = bs.core, k = bs.eyeCol;
      if (!c.alive || c.show <= 0) return;
      const e = 1.8 + 2.4 * bs.charge;
      R.color(k[0] * e, k[1] * e, k[2] * e, 1); R.disc(c.x, c.y, 8 * SZ);
      for (const l of bs.lamps) if (l.alive && l.show > 0) R.disc(l.x, l.y, 4 * SZ);
      for (const h of bs.hands) if (live(h) && h.slam > 0) { const u = 3 * Math.min(1, h.slam / WIND); R.color(u, u * 0.4, u * 0.2, 1); R.disc(h.x, h.y, 9); }
    };
    return bs;
  }

  // ---------- Феникс сияния ----------
  // Птица из полярного сияния: каждое перо — отдельный кирпич, крыло гнётся в плече и локте, и перья раскрываются
  // веером. По оперению переливаются зелёный, бирюзовый и пурпур. Заряжаясь, феникс вскидывает крылья и роняет перья:
  // они планируют, качаясь из стороны в сторону. Убитый, он не гибнет: сгорает и оставляет яйцо. Разбей его, пока не
  // проклюнулось, — иначе феникс возродится, уже огненным. Второй раз не возрождается.
  const ARM1 = 38, ARM2 = 44, HATCH = 10;
  function phoenix(level, rng, tier) {
    const hue = rng.range(0.4, 0.45);
    const bs = boss('AURORA PHOENIX', level, rng, hue, tier), SZ = UNIT * (bs.z = 1.08);
    bs.hint = 'beat it, then break the egg';
    bs.period = 4.3 - 0.35 * tier; bs.chargeT = 1;
    bs.eyeCol = [1, 0.8, 0.4];
    bs.c1 = U.hsl(0.45, 0.8, 0.45); bs.c2 = U.hsl(0.86, 0.75, 0.6);
    const HP = 5 + 2 * tier, EGG = 2 + Math.min(tier, 2);
    const core = part(bs, 'core', P.ngon(22, 17), 'strong', HP, U.hsl(0.1, 0.7, 0.68), { circle: 17, density: 2 });
    const body = (pts, hp, i, o) => { tile(bs, 'body', pts, 0.9, hp > 1 ? 'strong' : 'normal', hp, [1, 1, 1], { note: 5, ...o }).hue = i; };
    // грудь обнимает сердце двумя дугами, ниже — каплей живот, выше — шея и голова
    const rib = (a0, a1, r1) => { const v = P.sector(19.5, r1, a0 * DEG, a1 * DEG, 4), o = []; for (let j = 0; j < v.length; j += 2) o.push([v[j], v[j + 1]]); return o; };
    for (const s of [0, 1]) for (const [a0, a1, r, h] of [[-62, -4, 29, 0.0], [-2, 54, 30, 0.05]]) body(s ? flip(rib(a0, a1, r)) : rib(a0, a1, r), 1, h);
    body([[-15, 24], [0, 20.5], [15, 24], [11, 42], [0, 56], [-11, 42]], 1, 0.09);
    body([[-8, -42], [8, -42], [12, -27], [0, -21], [-12, -27]], 1, 0);
    tile(bs, 'head', [[-10, -56], [-4, -62], [5, -62], [11, -55], [10, -47], [0, -41], [-10, -47]], 0.5, 'strong', 2, [1, 1, 1], { note: 7 }).hue = -0.02;
    // перо: у основания узкое, к концу шире и острое
    const plume = (l, w) => [-w * 0.3, -l * 0.5, w * 0.3, -l * 0.5, w * 0.5, l * 0.05, w * 0.4, l * 0.32, 0, l * 0.5, -w * 0.4, l * 0.32, -w * 0.5, l * 0.05];
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) { // маховые — веером от кисти
        const l = lerp(88, 60, i / 5), m = part(bs, 'quill', plume(l, 18), 'normal', 1, [1, 1, 1], { note: 8 + (i % 4) });
        Object.assign(m, { s, set: 0, i, l, hue: 0.3 + 0.02 * i });
      }
      for (let i = 0; i < 4; i++) { // второстепенные — вдоль предплечья
        const l = lerp(58, 48, i / 3), m = part(bs, 'quill', plume(l, 17), 'normal', 1, [1, 1, 1], { note: 7 });
        Object.assign(m, { s, set: 1, i, l, hue: 0.14 + 0.03 * (3 - i) });
      }
      for (let i = 0; i < 4; i++) { // кроющие — плотная чешуя по самой руке
        const m = part(bs, 'cover', [-12, -7, 12, -7, 11, 6, 0, 13, -11, 6], i % 2 ? 'normal' : 'strong', i % 2 ? 1 : 2, [1, 1, 1], { note: 5 });
        Object.assign(m, { s, set: 2, i, l: 20, hue: 0.03 + 0.03 * i });
      }
    }
    bs.tails = [-1, 0, 1].map(j => {
      const chain = [];
      for (let i = 0; i < 4; i++) {
        const last = i === 3, m = last ? part(bs, 'tail', P.ngon(16, 11), 'strong', 2, [1, 1, 1], { circle: 11, note: 2 }) : part(bs, 'tail', [-3, -12, 3, -12, 8.5, 2, 5, 10, 0, 14, -5, 10, -8.5, 2], 'normal', 1, [1, 1, 1], { note: 3 });
        m.hue = 0.12 + 0.08 * i; chain.push(m);
      }
      return { j, chain, r: rope(4, 24 * bs.z, 360, 300) };
    });
    bs.bound = () => { for (const l of bs.tails) l.chain = l.chain.map(m => bs.parts.find(k => k.m === m)); };
    const q = rig(bs.z);
    let cx = null, cy = 0, ph = rng.range(0, TAU), warm = 0, egg = 0, hatch = 0, reborn = false, ash = null, ashT = 0, tuck = 0, tuckV = 0, bank = 0, spread = 0;
    const motes = [];
    bs.state = () => ({ egg: egg > 0, reborn });
    bs.ropes = bs.tails;
    // Что босс помнит о своём движении, кроме полей bs: отдать или вспомнить (репетиция, mini.js)
    bs.mind = v => {
      if (!v) return { cx, cy, ph, warm, hatch, ashT, tuck, tuckV, bank, spread, at: [q.x, q.y, q.f, q.rot] };
      ({ cx, cy, ph, warm, hatch, ashT, tuck, tuckV, bank, spread } = v); q.set(...v.at);
    };
    // плечо, локоть, кисть крыла s
    const J = [[[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], [0, 0]]], ang = [0, 0];
    function wing(s) {
      const j = J[s < 0 ? 0 : 1], up = spread, a1 = (-0.5 + 0.62 * Math.sin(ph)) * (1 - up) - 1.05 * up - 0.75 * tuck, a2 = (-0.12 + 0.8 * Math.sin(ph - 0.75)) * (1 - up) - 0.75 * up - 0.95 * tuck;
      j[0][0] = 25 * s; j[0][1] = -13;
      j[1][0] = j[0][0] + Math.cos(a1) * ARM1 * s; j[1][1] = j[0][1] + Math.sin(a1) * ARM1;
      j[2][0] = j[1][0] + Math.cos(a2) * ARM2 * s; j[2][1] = j[1][1] + Math.sin(a2) * ARM2;
      ang[0] = a1; ang[1] = a2;
      return j;
    }
    // Место и направление пера m: out = [x, y, угол], угол — куда смотрит остриё (0 — вниз)
    const qo = [0, 0, 0];
    function quill(m) {
      const j = wing(m.s), a2 = ang[1];
      let bx, by, d; // d — направление острия от горизонтали наружу, вниз положительное
      if (m.set === 0) { bx = j[2][0]; by = j[2][1]; d = a2 + lerp(0.1, 1.42, m.i / 5) * (1 - 0.45 * tuck) + 0.05 * Math.sin(ph * 1 - m.i * 0.4); }
      else if (m.set === 1) { const u = lerp(0.86, 0.02, m.i / 3); bx = lerp(j[1][0], j[2][0], u); by = lerp(j[1][1], j[2][1], u); d = a2 * 0.55 + lerp(1.5, 1.66, m.i / 3); }
      else { const u = [1.75, 1.3, 0.85, 0.35][m.i], v = u > 1 ? u - 1 : u, p = u > 1 ? j[1] : j[0], r = u > 1 ? j[2] : j[1]; bx = lerp(p[0], r[0], v); by = lerp(p[1], r[1], v); d = (u > 1 ? a2 : ang[0]) + 1.55; }
      const k = m.set === 2 ? 0.12 : 0.5 + 6 / m.l;
      qo[0] = bx + Math.cos(d) * m.l * k * m.s; qo[1] = by + Math.sin(d) * m.l * k; qo[2] = (d - Math.PI / 2) * m.s;
      return qo;
    }
    const tint = (k, t) => {
      if (k.food || AK.BossKit.dry) return;
      const w = k.m.hue + 0.045 * Math.sin(t * 1.6 - k.m.hue * 14 + (k.m.i || 0) * 0.5), a = U.hsl(hue + w, 0.78, 0.55), b = U.hsl(0.02 + w * 0.32, 0.92, 0.56);
      k.color = [lerp(a[0], b[0], warm), lerp(a[1], b[1], warm), lerp(a[2], b[2], warm)];
      k.base = k.color;
    };
    // Сердце разбито (game.js): первый раз — не конец, а яйцо. Разбитое яйцо кончает бой, а если он идёт в три акта
    // (escort.js), феникс вылупится раньше срока и слабым: последний акт увидит каждый
    bs.cheat = k => {
      if (egg > 0 && bs.tough && !reborn) {
        bs.weak = true; rise(k);
        bs.api.banner(AK.T('HATCHED TOO EARLY!'), AK.T('It is weak: finish it'));
        return true;
      }
      if ((reborn && !bs.again) || egg > 0 || !bs.born) return false; // again — может сгореть сколько угодно раз (tower.js)
      egg = 1; hatch = 0; bs.void = true; k.hp = k.maxHp = EGG; k.cracks = []; k.frac = null; k.flash = 1;
      bs.coreHp = EGG; bs.hpShow = 1; bs.charging = false; bs.charge = 0; bs.diving = false; bs.hush = true;
      ash = bs.parts.filter(p => p.alive && p !== k).sort((a, b) => Math.hypot(b.x - k.x, b.y - k.y) - Math.hypot(a.x - k.x, a.y - k.y)); ashT = 0;
      bs.api.sfx('phoenixAsh', pan(k.x)); bs.api.shake(12); bs.api.flash(0.25); bs.api.burst(k.x, k.y, [1, 0.7, 0.3], 2);
      bs.api.banner(AK.T('IT LEFT AN EGG'), AK.T('Break it before it hatches'));
      return true;
    };

    bs.pose = (dt, g) => {
      bs.mt += dt;
      const t = bs.mt, c = bs.core, ch = bs.charging ? bs.charge : 0;
      ph += (2.6 + 2.2 * ch + (rage(bs) ? 0.8 : 0) + 1.4 * Math.max(0, -bs.diveV)) * dt * (bs.dying ? 0.3 : 1);
      let nx = 360 + 104 * Math.sin(0.29 * t + bs.p1), ny = 262 + 36 * Math.sin(0.51 * t + bs.p2) + 9 * Math.sin(ph + 0.9);
      if (egg > 0) { nx = 360 + 150 * Math.sin(0.5 * t + bs.p1); ny = 330 + 14 * Math.sin(t * 2.2); } else ny += sink(bs, ny, 104 * SZ);
      nx = clamp(lerp(nx, bs.fx, 0.55 * bs.dive * (egg ? 0 : 1)), 254, 466);
      if (cx === null) { cx = nx; cy = ny; }
      const e = ease(dt, 3.2), ox = cx;
      if (!bs.dying) { cx += (nx - cx) * e; cy += (ny - cy) * e; }
      bank += (clamp((cx - ox) / dt * 0.003, -0.25, 0.25) - bank) * ease(dt, 3);
      // в пике складывает крылья и падает камнем, у самой воды распахивает
      tuck += (clamp(bs.diveV * 1.1, 0, 0.8) - tuck) * ease(dt, 5);
      spread += ((ch > 0 ? U.smooth(Math.min(1, ch * 1.5)) * 0.9 : 0) - spread) * ease(dt, ch > 0 ? 6 : 11);
      warm += ((reborn ? 1 : 0) - warm) * ease(dt, 2);
      const shy = bs.dying ? (Math.random() - 0.5) * 4 : 0;
      q.set(cx + shy, cy + shy - 8 * bs.recoil, 1, bank);
      if (egg > 0 && !bs.dying) {
        hatch += dt;
        ashT += dt;
        while (ash.length && ashT > 0.03 && !AK.BossKit.dry) { ashT -= 0.03; const k = ash.shift(); if (k.alive) { bs.api.destroy(k, ash.length % 4 === 0); bs.api.burst(k.x, k.y, [1, 0.6, 0.25], 1); } }
        const s = 1.42 + 0.05 * Math.sin(t * lerp(4, 16, hatch / HATCH));
        if (c.alive) {
          flex(c, s, 0, 0, s * 1.16); c.circle = 17 * SZ * s * 1.08; c.rad = 17 * SZ * s * 1.2;
          c.tx = cx; c.ty = cy; c.ta = 0.12 * Math.sin(t * 3.1) + (hatch > HATCH - 2.5 ? 0.13 * Math.sin(t * 34) : 0);
          c.color = [lerp(1, 1, 0), 0.72, 0.38];
        }
        if (hatch >= HATCH && !AK.BossKit.dry) rise(c);
        return;
      }
      c.color = [1, lerp(0.8, 0.62, warm), lerp(0.55, 0.3, warm)];
      c.tx = q.x; c.ty = q.y; c.ta = q.rot;
      for (const k of bs.parts) {
        if (!k.alive || k === c || k.boss === 'tail') continue;
        tint(k, t);
        if (k.m.l) { const o = quill(k.m), a = o[2]; q.at(o[0], o[1], pa); k.tx = pa[0]; k.ty = pa[1]; k.ta = q.rot + a; }
        else if (k.boss === 'head') { q.at(k.m.ox + bs.look[0] * 3, k.m.oy + 2 * Math.sin(ph + 2) + 1.5 * bs.look[1], pa); k.tx = pa[0]; k.ty = pa[1]; k.ta = q.rot + bs.look[0] * 0.16; }
        else { q.at(k.m.ox, k.m.oy, pa); k.tx = pa[0]; k.ty = pa[1]; k.ta = q.rot; }
      }
      for (const l of bs.tails) {
        cut(bs, l.chain, l.r);
        q.at(l.j * 7, 48, pa);
        ropeStep(l.r, pa[0], pa[1], l.j * 95 - (cx - ox) / dt * 0.5, 330, 150, t * 2.4 + l.j * 1.1, dt);
        l.chain.forEach((k, i) => { if (!k.alive) return; tint(k, t); k.tx = l.r.x[i + 1]; k.ty = l.r.y[i + 1]; k.ta = Math.atan2(l.r.y[i + 1] - l.r.y[i], l.r.x[i + 1] - l.r.x[i]) - Math.PI / 2; });
      }
      if (AK.BossKit.dry) return;
      // с перьев осыпаются искры сияния
      if (bs.born && !bs.dying && motes.length < 46 && bs.rng() < dt * (22 + 30 * ch)) {
        const k = bs.parts[1 + Math.floor(bs.rng() * (bs.parts.length - 1))];
        if (k.alive && !k.ghost) motes.push({ x: k.x, y: k.y, vx: bs.rng.range(-16, 16), t: 0, c: k.color, r: bs.rng.range(1, 2.4) });
      }
      for (const m of motes) { m.t += dt; m.y += (22 + 20 * m.t) * dt; m.x += (m.vx + 18 * Math.sin(m.t * 3 + m.r * 9)) * dt; }
      while (motes.length && motes[0].t > 1.6) motes.shift();
    };
    // Проклюнулся: все кирпичи снова целы и слетаются из яйца на свои места
    function rise(c) {
      egg = 0; reborn = bs.reborn = true; bs.void = false; bs.toll = 0; bs.hush = false; bs.cool = 1.6; bs.diveIn = Math.max(bs.diveIn, 5);
      c.maxHp = Math.round(HP * (bs.tough || 1)); c.hp = Math.ceil(c.maxHp * (bs.weak ? 0.3 : 0.5)); bs.coreHp = c.hp; c.cracks = []; c.frac = null;
      flex(c, 1, 0, 0, 1); c.circle = c.rad = 17 * SZ;
      bs.tails.forEach(l => { l.r.n = 4; l.r.hung = false; });
      for (const k of bs.parts) {
        if (k === c) continue;
        bs.api.revive(k);
        k.ghost = true; k.show = 0; k.sx = c.x; k.sy = c.y; k.delay = bs.t + bs.rng.range(0, 0.45);
      }
      ash = [];
      bs.api.sfx('phoenixRise', pan(c.x)); bs.api.shake(12); bs.api.flash(0.35); bs.api.burst(c.x, c.y, [1, 0.75, 0.35], 2);
    }
    bs.fire = g => {
      const n = rage(bs) ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const s = i % 2 ? 1 : -1, j = wing(s)[2];
        q.at(j[0] * lerp(0.3, 1.25, i / (n - 1)), j[1] + 24, pa);
        const w = lerp(hue + 0.1, hue + 0.42, i / n), col = lighter(warm > 0.5 ? U.hsl(0.02 + 0.09 * i / n, 0.95, 0.6) : U.hsl(w, 0.9, 0.62), 0.1);
        const dx = clamp((g.paddle.x - pa[0]) * 0.16, -60, 60) + bs.rng.range(-30, 30);
        bs.api.shoot(clamp(pa[0], 40, 680), pa[1], dx, shotSpeed(bs, bs.rng.range(125, 175)), 'feather', col);
      }
      bs.api.sfx('bossShot', 'feather', pan(q.x));
    };

    bs.under = t => {
      const a = seen(bs) * (egg > 0 ? 0 : 1);
      if (egg > 0 && !bs.dying) { // яйцо: гнездо из языков пламени
        const c = bs.core, u = hatch / HATCH;
        R.lit(0);
        R.color(1, 0.5, 0.18, 0.18 + 0.2 * u, 1); R.soft(c.x, c.y, (95 + 50 * u) * SZ);
        for (let i = 0; i < 16; i++) {
          const w = (i / 16) * TAU + 0.3 * Math.sin(t * 2 + i), l = (24 + 9 * Math.sin(t * 7 + i * 2.3) + 26 * u) * SZ, r0 = 22 * SZ, x = c.x + Math.cos(w) * r0, y = c.y + Math.sin(w) * r0 * 1.15;
          tongue(x - Math.sin(w) * 9, y + Math.cos(w) * 9, x + Math.sin(w) * 9, y - Math.cos(w) * 9, x + Math.cos(w) * l * 0.5, y + Math.sin(w) * l * 0.5 - 9, x + Math.cos(w) * l * 0.8, y + Math.sin(w) * l * 0.8 - 26, [1, 0.38, 0.08], [1, 0.75, 0.3], 0.5);
        }
      }
      if (a <= 0) return;
      R.lit(0);
      q.at(0, 0, pa);
      const g1 = U.hsl(lerp(hue + 0.05, 0.03, warm), 0.9, 0.5), g2 = U.hsl(lerp(hue + 0.4, 0.09, warm), 0.9, 0.55);
      R.color(g1[0], g1[1], g1[2], 0.16 * a, 1); R.soft(pa[0], pa[1], 190 * SZ);
      // занавес сияния за крыльями: свет струится вниз от рук крыла
      for (const s of [-1, 1]) {
        const j = wing(s), n = 16; let px = 0, py = 0, hx = 0, hy = 0;
        for (let i = 0; i <= n; i++) {
          const u = (i / n) * 2.75, p = u < 1 ? [lerp(j[0][0], j[1][0], u), lerp(j[0][1], j[1][1], u)] : u < 2 ? [lerp(j[1][0], j[2][0], u - 1), lerp(j[1][1], j[2][1], u - 1)] : [j[2][0] + (j[2][0] - j[1][0]) * (u - 2) * 1.5, j[2][1] + (j[2][1] - j[1][1]) * (u - 2) * 1.5];
          const w = 0.5 + 0.5 * Math.sin(u * 5 - t * 2.6), len = (112 + 46 * w) * Math.sin(Math.min(1, u / 0.6) * Math.PI / 2);
          q.at(p[0], p[1], pa); q.at(p[0] + 6 * s * Math.sin(t * 1.7 + u * 3), p[1] + len, pb);
          if (i) {
            const k = (0.26 + 0.34 * w) * a, v = i / n;
            R.color(lerp(g1[0], g2[0], v), lerp(g1[1], g2[1], v), lerp(g1[2], g2[2], v), k, 1); R.color2(g2[0], g2[1], g2[2], 0, 1);
            R.quadG(px, py, pa[0], pa[1], pb[0], pb[1], hx, hy);
          }
          px = pa[0]; py = pa[1]; hx = pb[0]; hy = pb[1];
        }
        // рука крыла
        for (let i = 0; i < 2; i++) { q.at(j[i][0], j[i][1], pa); q.at(j[i + 1][0], j[i + 1][1], pb); R.color(0.07, 0.03, 0.1, 0.9 * a); R.line(pa[0], pa[1], pb[0], pb[1], 13 - 3 * i); R.color(g2[0], g2[1], g2[2], 0.6 * a, 1); R.line(pa[0], pa[1], pb[0], pb[1], 2); }
      }
      // под перьями тело тёмное
      const v = [];
      for (const [x, y] of [[0, -58], [8, -50], [8, -38], [13, -25], [27, -8], [27, 8], [17, 22], [10, 42], [0, 53], [-10, 42], [-17, 22], [-27, 8], [-27, -8], [-13, -25], [-8, -38], [-8, -50]]) { q.at(x, y, pa); v.push(pa[0], pa[1]); }
      q.at(0, 0, pb); R.color(0.06, 0.02, 0.08, 0.95 * a); R.fan(v, pb[0], pb[1]);
      for (const l of bs.tails) { // шлейф: широкая лента света по каждому перу хвоста
        const w = []; for (let i = 0; i <= l.r.n; i++) w.push(l.r.x[i], l.r.y[i]);
        for (let i = 0; i + 3 < w.length; i += 2) { const u = i / w.length; R.color(lerp(g1[0], g2[0], u), lerp(g1[1], g2[1], u), lerp(g1[2], g2[2], u), 0.22 * a, 1); R.line(w[i], w[i + 1], w[i + 2], w[i + 3], 26 + 8 * Math.sin(t * 3 + i)); }
        strand(w, g2, 0.6 * a, 2);
      }
      for (const m of motes) { const k = Math.sin(Math.min(1, m.t / 1.6) * Math.PI); R.color(m.c[0], m.c[1], m.c[2], 0.35 * k, 1); R.soft(m.x, m.y, m.r * 4); R.color(1, 1, 1, 0.8 * k, 1); R.disc(m.x, m.y, m.r * 0.6); }
    };
    bs.over = t => {
      const a = seen(bs), c = bs.core;
      R.lit(0);
      if (egg > 0 && c.alive && !bs.dying) {
        // скорлупа с узором; чем ближе срок, тем ярче изнутри бьёт свет, и вокруг смыкается кольцо
        const u = hatch / HATCH, s = SZ * 1.42, co = Math.cos(c.ang), si = Math.sin(c.ang), at = (x, y) => { pa[0] = c.x + (x * co - y * si) * s; pa[1] = c.y + (x * si + y * co) * s; return pa; };
        const shell = (k, dx, dy, r, g, b) => { const v = []; for (let i = 0; i < 28; i++) { const w = (i / 28) * TAU, cy = Math.cos(w); at(dx + Math.sin(w) * 17.2 * k * (1 - 0.16 * cy), dy - cy * 20.5 * k); v.push(pa[0], pa[1]); } at(dx, dy); R.color(r, g, b, 1); R.fan(v, pa[0], pa[1]); };
        shell(1.03, 0, 0, 0.2, 0.03, 0.05); shell(0.96, 0, 0, 0.5, 0.1, 0.08); shell(0.8, -1.6, -2, 0.72, 0.2, 0.08); shell(0.55, -3.4, -4.4, 0.9, 0.36, 0.12); shell(0.24, -5.6, -8, 1, 0.66, 0.34);
        for (let i = -2; i <= 2; i++) { const v = [], y = i * 6.4, w = Math.sqrt(Math.max(0, 1 - (y / 20.5) ** 2)) * 16.4 * (1 + 0.16 * y / 20.5); for (let j = 0; j <= 10; j++) { at(lerp(-w, w, j / 10), y + (j % 2 ? 2 : -2)); v.push(pa[0], pa[1]); } strand(v, [1, 0.8, 0.4], 0.35 + 0.3 * u, 1.3); }
        // трещины: свет рвётся наружу
        for (let i = 0; i < 6; i++) { const g = clamp(u * 1.5 - i * 0.16, 0, 1); if (g <= 0) continue; const v = [], w = i * 2.4 + 0.5; for (let j = 0; j <= 4; j++) { const r = lerp(3, 17, (j / 4) * g); at(Math.cos(w) * r + 3 * U.hash(i, j, 1) - 1.5, Math.sin(w) * r * 1.15 + 3 * U.hash(i, j, 2) - 1.5); v.push(pa[0], pa[1]); } strand(v, [1, 0.95, 0.75], 1, 2.6 * g); }
        const pu = 0.5 + 0.5 * Math.sin(t * lerp(4, 18, u));
        R.color(1, 0.75, 0.4, (0.06 + 0.24 * u) * pu, 1); R.soft(c.x, c.y, 44 * s);
        const r = lerp(120, 34, u) * SZ;
        R.color(1, 0.7, 0.35, 0.35 + 0.5 * u, 1); R.ring(c.x, c.y, r, 2.4 / r);
        for (let i = 0; i < 24; i++) { const w = -Math.PI / 2 + (i / 24) * TAU; if (i / 24 < u) continue; R.color(1, 0.9, 0.6, 0.9, 1); R.line(c.x + Math.cos(w) * (r + 4), c.y + Math.sin(w) * (r + 4), c.x + Math.cos(w) * (r + 11), c.y + Math.sin(w) * (r + 11), 2); }
        hpBar(bs);
        return;
      }
      if (a > 0) {
        // стержни перьев светятся, на концах — огонёк
        for (const k of bs.parts) {
          if (!k.alive || !k.m.l || k.m.set === 2 || k.show <= 0) continue;
          const l = k.m.l * 0.5 * SZ * k.show, dx = -Math.sin(k.ang), dy = Math.cos(k.ang), cc = lighter(k.color, 0.5), b = 0.35 + 0.65 * Math.max(0, Math.sin(t * 3 - k.m.i * 0.7 - k.m.set)) ** 2 + bs.charge;
          R.color(cc[0], cc[1], cc[2], 0.55 * a, 1); R.line(k.x - dx * l * 0.9, k.y - dy * l * 0.9, k.x + dx * l * 0.9, k.y + dy * l * 0.9, 1.3);
          R.color(k.color[0], k.color[1], k.color[2], 0.5 * b * a, 1); R.soft(k.x + dx * l, k.y + dy * l, 13);
        }
        // хвост: глазки, как у павлина
        for (const l of bs.tails) { const k = l.chain[3]; if (!k || !k.alive || k.show <= 0) continue; const z = k.show * SZ; R.color(0.05, 0.03, 0.12, 1); R.disc(k.x, k.y, 6 * z); R.color(1, 0.85, 0.4, 1, 1); R.ring(k.x, k.y, 6.6 * z, 0.2); R.color(0.4, 1, 0.9, 1, 1); R.disc(k.x, k.y, 2.6 * z); R.color(1, 0.8, 0.4, 0.3, 1); R.soft(k.x, k.y, 18 * z); }
        const h = bs.parts.find(k => k.boss === 'head');
        if (h && h.alive && h.show > 0) {
          const s = h.show, lx = bs.look[0], co = Math.cos(h.ang), si = Math.sin(h.ang), at = (x, y, o) => { o[0] = h.x + (x * co - y * si) * SZ * s; o[1] = h.y + (x * si + y * co) * SZ * s; return o; };
          for (let i = -2; i <= 2; i++) { // хохолок
            const sw = 4 * Math.sin(t * 3 + i), v = [];
            for (let j = 0; j <= 5; j++) { const u = j / 5; at(i * 2.4 + i * 8.5 * u * u + sw * u * u - lx * 5 * u, -9 - 27 * u + 3 * Math.abs(i) * u, pa); v.push(pa[0], pa[1]); }
            strand(v, g3(i), 0.8, 1.7); R.color(1, 0.95, 0.7, 1, 1); R.disc(v[10], v[11], 2.5);
          }
          at(-5 + lx * 4, 3, pa); at(5 + lx * 4, 3, pb); at(lx * 9, 17, pc);
          R.color(1, 0.72, 0.25, 1); R.tri(pa[0], pa[1], pb[0], pb[1], pc[0], pc[1]); R.color(1, 0.95, 0.7, 0.7, 1); R.line(pa[0], pa[1], pc[0], pc[1], 1);
          for (const sd of [-1, 1]) { at(sd * 5 + lx * 3, -3, pa); R.color(0.03, 0, 0.05, 1); R.disc(pa[0], pa[1], 3.1 * SZ); R.color(1, 0.9, 0.5, 1, 1); R.disc(pa[0] + lx * 0.8, pa[1] + 0.4, 1.7 * SZ); }
        }
      }
      if (c.alive && c.show > 0) {
        eye(c.x, c.y, 12.5 * c.show * SZ, bs, bs.eyeCol);
        for (const s of [-1, 1]) { const j = wing(s)[2]; q.at(j[0], j[1], pa); chargeFx(bs, pa[0], pa[1], lighter(bs.c2, 0.2), t); }
      }
      hpBar(bs);
    };
    const g3 = i => (warm > 0.5 ? [1, 0.5 + 0.12 * Math.abs(i), 0.2] : U.hsl(hue + 0.18 + 0.08 * i, 0.95, 0.62));
    bs.gi = () => {
      const c = bs.core;
      if (!c.alive || c.show <= 0) return;
      const u = egg > 0 ? 1.1 + 1.3 * (hatch / HATCH) : 1.7 + 2.5 * bs.charge;
      R.color(u, 0.72 * u, 0.36 * u, 1); R.disc(c.x, c.y, (egg > 0 ? 13 : 8) * SZ);
      if (egg > 0) return;
      for (const s of [-1, 1]) { const j = wing(s)[2], e = 0.8 + 3 * bs.charge, k = warm > 0.5 ? [1, 0.45, 0.15] : bs.c2; q.at(j[0], j[1], pa); R.color(k[0] * e, k[1] * e, k[2] * e, 1); R.disc(pa[0], pa[1], 5); }
    };
    return bs;
  }

  // ---------- Механическое солнце ----------
  // Огромный планетарий: солнце-сердце в короне из лучей, вокруг в разные стороны крутятся два латунных кольца с
  // прорехами, а по дальней орбите плывут планеты. Кольца наклоняются, как в настоящей армиллярной сфере. Чтобы ударить
  // лучом, солнце встаёт над ракеткой, и прорехи обоих колец сходятся внизу: в этот миг к сердцу открыта прямая
  // дорога — но прямо из него и бьёт столб света. Тонкая нить заранее показывает где.
  const RING1 = [56, 71], RING2 = [90, 106], ORBIT = 131, AIM_T = 1.25, LOCK = 0.38, BEAM_T = 1.05, BEAM_W = 27;
  function sun(level, rng, tier) {
    const bs = boss('CLOCKWORK SUN', level, rng, 0.11, tier), SZ = UNIT * (bs.z = 1.1);
    bs.hint = 'the rings open when it shines';
    bs.period = 4 - 0.3 * tier;
    bs.eyeCol = [1, 0.72, 0.25];
    bs.c1 = U.hsl(0.1, 0.8, 0.5); bs.c2 = U.hsl(0.12, 0.95, 0.58);
    const brass = (i, l) => U.hsl(0.105 + 0.02 * (i % 3), 0.62, l), copper = i => U.hsl(0.05 + 0.01 * (i % 2), 0.6, 0.52), mt = { mat: 'metal' };
    part(bs, 'core', P.ngon(24, 21), 'strong', 9 + 2 * tier, U.hsl(0.12, 0.9, 0.6), { circle: 21, density: 2 });
    for (let i = 0; i < 8; i++) {
      const w = i % 2 ? 7 : 9, l = i % 2 ? 15 : 20;
      const m = tile(bs, 'ray', [[25, -w], [25 + l, 0], [25, w]], 0.3, 'normal', 1, i % 2 ? copper(i) : brass(i, 0.6), { note: 9, ...mt });
      m.ring = 0; m.a0 = (i / 8) * TAU;
    }
    const band = (r, i, n, gap) => { const h = Math.PI / n - gap, v = P.sector(r[0], r[1], -h, h, 4), o = []; for (let j = 0; j < v.length; j += 2) o.push([v[j], v[j + 1]]); return o; };
    // прореха первого кольца — два места из девяти, второго — два из двенадцати; их середина — под углом 0 кольца
    for (let i = 1; i < 8; i++) { const m = tile(bs, 'ring', band(RING1, i, 9, 0.025), 0, i % 3 === 1 ? 'strong' : 'normal', i % 3 === 1 ? 2 : 1, i % 3 === 1 ? copper(i) : brass(i, 0.55), { note: 6, ...mt }); m.ring = 1; m.a0 = ((i + 0.5) / 9) * TAU; }
    for (let i = 1; i < 11; i++) { const m = tile(bs, 'ring', band(RING2, i, 12, 0.018), 0, i % 4 === 2 ? 'strong' : 'normal', i % 4 === 2 ? 2 : 1, i % 4 === 2 ? copper(i) : brass(i + 1, 0.5), { note: 4, ...mt }); m.ring = 2; m.a0 = ((i + 0.5) / 12) * TAU; }
    const PLANETS = [[8, [0.75, 0.62, 0.55], 0], [11, [0.95, 0.55, 0.32], 1.35], [12, [0.3, 0.6, 1], 2.9], [14.5, [0.95, 0.82, 0.55], 4.7]];
    PLANETS.forEach(([r, col, a0], i) => { const m = part(bs, 'planet', P.ngon(18, r), 'strong', 2, col, { circle: r, note: 7 + i }); m.ring = 3; m.a0 = a0; m.i = i; m.r = r; });
    const q = rig(bs.z), psi = [0, rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU)], om = [0.35, 0.62, -0.44, 0.3], M = [1, 2, 3, 4].map(() => [1, 0, 0, 1]);
    let cx = null, cy = 0, beam = 0, lit = 0, bx = 360, hitT = 0, turn = 0, steam = 0, tilt = 0;
    bs.beam = () => lit; bs.om = om;
    bs.bound = () => { bs.planets = bs.parts.filter(k => k.boss === 'planet'); };
    // Наклон кольца: сжатие в r раз поперёк оси ax
    const lean = (m, ax, r) => { const c = Math.cos(ax), s = Math.sin(ax); m[0] = c * c + r * s * s; m[1] = m[2] = c * s * (1 - r); m[3] = s * s + r * c * c; };
    const onRing = (i, a, r, out) => { const x = Math.cos(a) * r, y = Math.sin(a) * r, m = M[i]; return q.at(m[0] * x + m[1] * y, m[2] * x + m[3] * y, out); };

    bs.pose = (dt, g) => {
      bs.mt += dt;
      const t = bs.mt, p = g.paddle, c = bs.core;
      let nx = 360 + 150 * Math.sin(0.24 * t + bs.p1), ny = 272 + 34 * Math.sin(0.4 * t + bs.p2);
      ny += sink(bs, ny, 112 * SZ);
      nx = lerp(nx, bs.fx, 0.5 * bs.dive);
      if (cx === null) { cx = nx; cy = ny; }
      // луч: прицел — нить света под солнцем, оно едет за ракеткой; потом замирает и бьёт
      if (beam > 0) {
        beam += dt;
        if (bs.dying || g.state !== 'play') { beam = 0; bs.hush = false; }
        else if (beam < AIM_T) { if (beam < AIM_T - LOCK) bx = p.x; nx = bx; ny = 262; }
        else if (beam < AIM_T + BEAM_T) { // stop — на что луч наткнулся по пути к воде (tower.js)
          if (!hitT) { hitT = 1; bs.api.sfx('sunBeam', pan(cx), BEAM_T); bs.api.shake(7); bs.recoil = 1; }
          if (rage(bs)) bx += clamp(p.x - bx, -75 * dt, 75 * dt);
          nx = bx; ny = 262;
          if (lit > 0.6 && !bs.stop && Math.abs(p.x - cx) < p.hw + p.r * 0.4 + BEAM_W * 0.75) bs.api.stun(p.x, bs.eyeCol);
          if (!bs.stop && (steam -= dt) <= 0) { steam = 0.05; const y = p.y + 8; bs.api.puff(cx + (Math.random() - 0.5) * 60, y - 6, [0.95, 0.85, 0.7], 16 + Math.random() * 16, 0.7, 2); if (Math.random() < 0.5) bs.api.sparks(cx + (Math.random() - 0.5) * 40, y - 6, 3, [1, 0.8, 0.45], 260, 0, -1, 0.9); }
        } else { beam = 0; hitT = 0; bs.hush = false; }
      }
      lit += ((beam > AIM_T && beam < AIM_T + BEAM_T - 0.12 ? 1 : 0) - lit) * ease(dt, 13);
      bs.lit = lit;
      const e = ease(dt, beam > 0 ? 5 : 2.4), mv = beam > 0 && beam < AIM_T + BEAM_T ? 420 * dt : 1e9;
      if (!bs.dying) { cx += clamp((clamp(nx, 206, 514) - cx) * e, -mv, mv); cy += (ny - cy) * e; }
      const shy = bs.dying ? (Math.random() - 0.5) * 5 : 0;
      q.set(cx + shy, cy + shy, 1, 0);
      // кольца крутятся навстречу; к выстрелу прорехи сходятся внизу, а наклон выпрямляется
      turn += ((beam > 0 ? 1 : 0) - turn) * ease(dt, 4);
      tilt = bs.flat ? 0 : (0.5 + 0.5 * Math.sin(t * 0.55)) * (1 - turn);
      const fast = bs.fast = rage(bs) ? 1.5 : 1, ax = t * 0.21;
      for (let i = 0; i < 4; i++) {
        psi[i] += om[i] * fast * dt * (bs.dying ? 3 : 1) * (i === 1 || i === 2 ? 1 - turn : 1);
        if (turn > 0.02 && (i === 1 || i === 2)) psi[i] += wrap(Math.PI / 2 - psi[i]) * ease(dt, 6) * turn;
        lean(M[i], ax + (i === 3 ? 0.5 : 0), 1 - tilt * [0, 0.22, 0.24, 0.1][i] - (bs.dying ? Math.min(0.5, bs.deathT * 0.3 * i) : 0));
      }
      for (const k of bs.parts) {
        if (!k.alive) continue;
        const m = k.m;
        if (k === c) { k.tx = q.x; k.ty = q.y; k.ta = 0; continue; }
        const a = psi[m.ring] + m.a0, r = m.ring === 3 ? ORBIT : m.ox + (m.ring === 0 ? 1.8 * Math.sin(t * 5 + m.a0 * 4) + 5 * bs.charge : 0);
        onRing(m.ring, a, r, pa); k.tx = pa[0]; k.ty = pa[1]; k.ta = 0;
        if (m.ring < 3) { const n = M[m.ring], co = Math.cos(a), si = Math.sin(a); flex(k, n[0] * co + n[1] * si, -n[0] * si + n[1] * co, n[2] * co + n[3] * si, -n[2] * si + n[3] * co); }
      }
    };
    let turnNo = 0;
    bs.mind = v => {
      if (!v) return { cx, cy, beam, lit, bx, hitT, turn, steam, tilt, turnNo, psi: psi.slice(), at: [q.x, q.y] };
      ({ cx, cy, beam, lit, bx, hitT, turn, steam, tilt, turnNo } = v); v.psi.forEach((a, i) => { psi[i] = a; }); q.set(...v.at, 1, 0);
    };
    bs.fire = g => {
      if (turnNo++ % 3 !== 2 || bs.beams) { beam = 0.001; hitT = 0; bx = g.paddle.x; bs.hush = true; bs.api.sfx('sunAim', pan(cx), AIM_T); return; }
      const n = rage(bs) ? 5 : 3;
      for (let i = 0; i < n; i++) { const [vx, vy] = aim(g, q.x, q.y + 40, shotSpeed(bs, 235), (i - (n - 1) / 2) * 0.27); bs.api.shoot(q.x + vx * 0.2, q.y + 44, vx, vy, 'fire', [1, 0.62, 0.2]); }
      bs.api.sfx('bossShot', 'fire', pan(q.x));
    };
    const ls = [{ col: [0, 0, 0] }];
    bs.lights = () => {
      if (lit < 0.03 || !bs.core.alive) return [];
      const s = ls[0], e = 34 * lit;
      s.x = q.x; s.y = q.y + 118 * SZ; s.r = 5; s.ang = Math.PI / 2; s.half = 0.13; s.soft = 0.5; s.col[0] = e; s.col[1] = e * 0.74; s.col[2] = e * 0.36;
      return ls;
    };

    // дуга окружности r кольца i между углами — n отрезков
    const arc = (i, r, a0, a1, n, draw) => { let x = 0, y = 0; for (let j = 0; j <= n; j++) { onRing(i, lerp(a0, a1, j / n), r, pc); if (j) draw(x, y, pc[0], pc[1], j / n); x = pc[0]; y = pc[1]; } };
    bs.under = t => {
      const a = seen(bs);
      if (a <= 0) return;
      R.lit(0);
      R.color(1, 0.65, 0.2, (0.2 + 0.1 * Math.sin(t * 1.3)) * a, 1); R.soft(q.x, q.y, 200 * SZ);
      R.color(1, 0.8, 0.4, 0.3 * a, 1); R.soft(q.x, q.y, 80 * SZ);
      // циферблат: орбита, деления, двенадцать знаков-звёзд и шестерня позади
      arc(3, ORBIT, 0, TAU, 60, (x0, y0, x1, y1) => { R.color(1, 0.85, 0.5, 0.4 * a, 1); R.line(x0, y0, x1, y1, 1.2); });
      for (let i = 0; i < 60; i++) { const w = (i / 60) * TAU + psi[3] * 0.5, big = i % 5 === 0; onRing(3, w, ORBIT + 5, pa); onRing(3, w, ORBIT + (big ? 13 : 8.5), pb); R.color(1, 0.85, 0.5, (big ? 0.6 : 0.28) * a, 1); R.line(pa[0], pa[1], pb[0], pb[1], big ? 2 : 1); }
      for (const [i, r, n, dir] of [[1, 80, 28, 1], [2, 116, 40, -1]]) for (let j = 0; j < n; j++) { const w = (j / n) * TAU + psi[i] * 0.6 * dir, h = 0.32 * TAU / n; onRing(i, w - h, r - 4, pa); onRing(i, w + h, r - 4, pb); onRing(i, w, r + 3, pc); R.color(0.5, 0.36, 0.16, 0.5 * a); R.tri(pa[0], pa[1], pb[0], pb[1], pc[0], pc[1]); }
      for (const [i, r] of [[1, 75], [2, 111]]) arc(i, r, 0, TAU, 48, (x0, y0, x1, y1) => { R.color(0.42, 0.3, 0.14, 0.75 * a); R.line(x0, y0, x1, y1, 5); R.color(1, 0.8, 0.45, 0.35 * a, 1); R.line(x0, y0, x1, y1, 1); });
      // спицы от планет к солнцу
      for (const k of bs.planets) if (k.alive && !k.ghost) { onRing(3, psi[3] + k.m.a0, 48, pa); R.color(1, 0.85, 0.5, 0.22 * a, 1); R.line(pa[0], pa[1], k.x, k.y, 1); }
      // корона: языки пламени
      if (!bs.dying) for (let i = 0; i < 18; i++) {
        const w = (i / 18) * TAU + t * 0.25, l = (24 + 9 * Math.sin(t * 5 + i * 2.4) + 15 * bs.charge + 14 * lit) * SZ, r0 = 21 * SZ, x = q.x + Math.cos(w) * r0, y = q.y + Math.sin(w) * r0, c = Math.cos(w + 0.45), s = Math.sin(w + 0.45);
        tongue(x - Math.sin(w) * 6, y + Math.cos(w) * 6, x + Math.sin(w) * 6, y - Math.cos(w) * 6, x + Math.cos(w) * l * 0.5, y + Math.sin(w) * l * 0.5, x + c * l, y + s * l, [1, 0.5, 0.12], [1, 0.9, 0.5], 0.75 * a);
      }
    };
    bs.over = t => {
      const a = seen(bs), c = bs.core;
      R.lit(0);
      if (a > 0) {
        // гравировка на кольцах: деления и бегущий по ним блик
        for (const k of bs.parts) {
          if (!k.alive || k.boss !== 'ring' || k.show <= 0.9 || k.food) continue;
          const i = k.m.ring, b = i === 1 ? RING1 : RING2, w0 = psi[i] + k.m.a0, h = Math.PI / (i === 1 ? 9 : 12) * 0.8;
          for (let j = 0; j < 5; j++) { const w = w0 + lerp(-h, h, j / 4), g = Math.max(0, Math.cos(w - t * 1.5)) ** 10; onRing(i, w, b[0] + 4.5, pa); onRing(i, w, b[0] + (j % 2 ? 7.5 : 10), pb); R.color(0.18, 0.1, 0.03, 0.75 * a); R.line(pa[0], pa[1], pb[0], pb[1], 1.4); if (g > 0.05) { R.color(1, 0.95, 0.75, 0.6 * g * a, 1); R.soft((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, 13); } }
        }
        // планеты: у третьей — материки и луна, у четвёртой — кольца
        for (const k of bs.planets) {
          if (!k.alive || k.show <= 0) continue;
          const z = k.m.r * SZ * k.show, i = k.m.i;
          R.color(k.color[0], k.color[1], k.color[2], 1); R.sphere(k.x, k.y, z);
          if (i === 1) for (let j = -1; j <= 1; j++) { R.color(1, 0.85, 0.65, 0.35); R.line(k.x - z * 0.75, k.y + j * z * 0.42, k.x + z * 0.75, k.y + j * z * 0.42 + 1.5, 2); }
          if (i === 2) { R.color(0.35, 0.85, 0.45, 0.9); R.disc(k.x - z * 0.3 + Math.sin(t * 0.8) * 2, k.y - z * 0.2, z * 0.34); R.disc(k.x + z * 0.32, k.y + z * 0.3, z * 0.24); const w = t * 2.1; R.color(0.9, 0.92, 1, 1); R.sphere(k.x + Math.cos(w) * z * 1.75, k.y + Math.sin(w) * z * 0.9, 3.6); }
          if (i === 3) for (let s = 0; s < 2; s++) { let px = 0, py = 0; const r = z * (1.45 + 0.3 * s); for (let j = 0; j <= 26; j++) { const w = (j / 26) * TAU, x = k.x + Math.cos(w) * r, y = k.y + Math.sin(w) * r * 0.34 + Math.cos(w) * r * 0.25; if (j && !(Math.sin(w) < 0 && Math.abs(x - k.x) < z * 0.95)) { R.color(1, 0.88, 0.62, s ? 0.5 : 0.9); R.line(px, py, x, y, 2.4); } px = x; py = y; } }
        }
      }
      // прицел и сам луч: внутри белый, по краям рыжий, по нему бегут кольца света
      if (beam > 0 && c.alive) {
        const y0 = q.y + 26 * SZ, y1 = bs.stop || bs.deep || 905, k = clamp(beam / AIM_T, 0, 1), Rays = AK.Rays;
        if (beam < AIM_T) { // огоньки закручиваются в жгут всё туже, на воде разгорается пятно — туда и ударит
          const e = U.smooth(k), hot = [1, lerp(0.8, 0.5, e), 0.3];
          Rays.haze(q.x, y0, q.x, y1, t, { col: hot, w: BEAM_W * lerp(1.5, 0.9, e), k: 0.35 + 0.65 * k, from: 0.4 });
          Rays.coil(q.x, y0, q.x, y1 - 8, t, { col: hot, w: lerp(BEAM_W * 1.35, 9, e), a: 0.35 + 0.65 * k, spin: 6 + 9 * e, size: 0.8 + 0.5 * e });
          for (let i = 0; i < 3; i++) { const u = (t * 1.1 + i / 3) % 1; R.color(1, 0.75, 0.35, 0.8 * k * Math.sin(u * Math.PI), 1); Rays.ripple(q.x, y1 - 14, lerp(70, 18, u), lerp(20, 6, u), 2, t, i); }
          R.color(1, 0.65, 0.25, 0.5 * k * k, 1); R.soft(q.x, y1 - 10, 60);
        }
        if (lit > 0.02) {
          const fl = 0.9 + 0.1 * Math.sin(t * 43);
          Rays.beam(q.x, y0, q.x, y1, t, { col: [1, 0.5, 0.12], w0: BEAM_W * 0.95 * fl, w1: BEAM_W * 1.2 * fl, a: 0.85, power: lit, amp: 9, hot: 0.85, strands: 5, rough: 0.34, wl: 0.017, run: 9, step: 13 });
          R.color(1, 0.7, 0.3, 0.6 * lit, 1); R.soft(q.x, y1 - 6, 92 * lit * fl);
        }
      }
      if (c.alive && c.show > 0) {
        eye(c.x, c.y, 14.5 * c.show * SZ, bs, bs.eyeCol);
        for (let i = 0; i < 16; i++) { const w = (i / 16) * TAU - t * 0.6; R.color(1, 0.95, 0.7, 0.75 * c.show, 1); R.disc(c.x + Math.cos(w) * 18 * SZ * c.show, c.y + Math.sin(w) * 18 * SZ * c.show, 1.3); }
        chargeFx(bs, c.x, c.y + 30 * SZ, [1, 0.75, 0.3], t);
      }
      hpBar(bs);
    };
    bs.gi = () => {
      const c = bs.core;
      if (!c.alive || c.show <= 0) return;
      const e = 3.2 + 3 * bs.charge + 5 * lit;
      R.color(e, 0.74 * e, 0.34 * e, 1); R.disc(c.x, c.y, 15 * SZ);
      if (lit > 0.05) { const b = 1.1 * lit; R.color(b, b * 0.75, b * 0.4, 1); R.rect(q.x - 9, q.y + 125 * SZ, 18, (bs.stop || bs.deep || 900) - q.y - 125 * SZ); }
    };
    return bs;
  }

  Object.assign(AK.Boss.KINDS, { colossus, phoenix, sun });
})(window.AK);
