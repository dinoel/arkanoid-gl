'use strict';
// Боссы моря — Глубинный удильщик, Золотой наутилус и Летучий голландец. Как и все боссы (boss.js), они собраны из
// кирпичей, а позу кирпичей каждый шаг задаёт скелет. Все трое видны сбоку и разворачиваются по-настоящему: у тела есть
// толщина, оно поворачивается через анфас — мордой к нам, и ближние кирпичи закрывают дальние (boss.js: rig, slab).
(function (AK) {
  const { U, P, R } = AK;
  const { clamp, lerp, TAU } = U;
  const { ASSEMBLE, SZ: UNIT, boss, part, frac, rage, sink, shotSpeed, aim, lob, clearOf, veil, shade, lighter, pan, tile, rig, rope, ropeStep, cut,
    eye, chargeFx, hpBar, tongue, strand } = AK.BossKit;
  const DEG = Math.PI / 180;
  const ease = (dt, k) => 1 - Math.exp(-dt * k);
  const pa = [0, 0], pb = [0, 0], pc = [0, 0], pd = [0, 0];
  // Насколько босс уже проявился: то, что не кирпичи, проступает к концу сборки и гаснет, когда он повержен
  const seen = bs => clamp((bs.t - 1.2) / 1.2, 0, 1) * (bs.dying ? Math.max(0, 1 - bs.deathT * 1.5) : 1);
  // Кривая Безье через (x1, y1): n отрезков в виде [x0, y0, x1, y1, …]
  function bend(x0, y0, x1, y1, x2, y2, n) {
    const v = [];
    for (let i = 0; i <= n; i++) { const u = i / n, w = 1 - u; v.push(w * w * x0 + 2 * w * u * x1 + u * u * x2, w * w * y0 + 2 * w * u * y1 + u * u * y2); }
    return v;
  }

  // ---------- Глубинный удильщик ----------
  // Приносит с собой темноту: прожекторы меркнут, и поле освещают только мячи да фонарь на удочке — его сердце.
  // Как он охотится — бросок из темноты, водоворот, стайка мальков, — решает hunt.js, а здесь его тело: скелет, пасть,
  // рисунок. Мяч, попавший в пасть, он жуёт и выплёвывает в сторону ракетки; пунктир заранее показывает куда. Без зубов
  // мяч ему не удержать: он пролетает насквозь. Заводной удильщик (mini.js) не охотится: ходит туда-сюда, перед залпом
  // втягивает воду и плюётся мальками.
  const HINGE = [-6, 20], JAW_OPEN = 34 * DEG, CHEW = 0.95, MAW_R = 27, PULL = 1500, PULL_R = 250;
  // Контур тела: спереди высокая круглая голова, к хвосту оно сужается; a — угол от носа, k — доля до края
  const side = (a, k = 1) => {
    const c = Math.cos(a), s = Math.sin(a), back = Math.max(0, -c);
    return [c * (100 + 20 * back) * k, s * (80 - 34 * back * back) * k];
  };
  const SKIN = []; // кожа под кирпичами
  for (let i = 0; i <= 22; i++) SKIN.push(...side(lerp(-10, -248, i / 22) * DEG, 0.985));
  SKIN.push(HINGE[0], HINGE[1], 24, -6);
  function angler(level, rng, tier) {
    const hue = rng.range(0.9, 0.97);
    const bs = boss('ABYSS ANGLER', level, rng, hue, tier), SZ = UNIT * (bs.z = 1.1);
    bs.hint = 'the lantern is its heart; dark means it will pounce';
    bs.period = 4.4 - 0.35 * tier; bs.chargeT = 1.25;
    bs.eyeCol = [0.45, 1, 0.9];
    bs.c1 = U.hsl(0.52, 0.8, 0.45); bs.c2 = U.hsl(0.49, 0.85, 0.55);
    const skin = (i, l) => U.hsl(hue + 0.05 * Math.sin(i * 1.7), 0.5, l);
    const band = (a0, a1, k0, k1) => [side(a0, k1), side((a0 + a1) / 2, k1), side(a1, k1), side(a1, k0), side(a0, k0)];
    part(bs, 'core', P.ngon(20, 17), 'strong', 12 + 3 * tier, U.hsl(0.47, 0.5, 0.72), { circle: 17, density: 2 });
    // спина, хвостовая часть и брюхо — одним поясом от верхней губы вокруг тела
    const N = 11, a0 = -13 * DEG, a1 = -246 * DEG;
    for (let i = 0; i < N; i++) tile(bs, 'body', band(lerp(a0, a1, i / N), lerp(a0, a1, (i + 1) / N), 0.7, 1), 1.1, i % 3 === 1 ? 'strong' : 'normal', i % 3 === 1 ? 2 : 1, skin(i, i % 2 ? 0.36 : 0.44), { note: 5 });
    for (let i = 0; i < 5; i++) tile(bs, 'body', band(lerp(-72 * DEG, -240 * DEG, i / 5), lerp(-72 * DEG, -240 * DEG, (i + 1) / 5), 0.36, 0.69), 1.1, 'normal', 1, skin(i + 3, i % 2 ? 0.5 : 0.42), { note: 6 });
    tile(bs, 'body', [[8, -30], [22, -8], [10, 6], [-18, 12], [-32, -4], [-20, -26]], 1.1, 'strong', 2, skin(2, 0.5), { note: 4 });
    part(bs, 'lamp', P.ngon(16, 14), 'strong', 2, [0.55, 0.75, 0.8], { circle: 14 });
    tile(bs, 'gum', [[14, -4], [20, -18], [70, -23], [72, -12], [40, -2]], 0.8, 'strong', 2, skin(1, 0.56), { note: 4 }).gum = true;
    // нижняя челюсть на шарнире: дуга, продолжающая контур тела, и чуть выступающий подбородок
    const maw = bs.maw = { x: 360, y: 300 };
    for (let i = 0; i < 4; i++) {
      const u0 = lerp(4, 80, i / 4) * DEG, u1 = lerp(4, 80, (i + 1) / 4) * DEG;
      const m = tile(bs, 'jaw', band(u0, u1, 0.74, 1.05), 1.1, i === 0 ? 'strong' : 'normal', i === 0 ? 2 : 1, skin(i + 6, i % 2 ? 0.42 : 0.52), { note: 3 });
      m.jaw = true; m.hand = maw;
    }
    // зубы: длинные иглы, верхние входят между нижними
    const ivory = i => U.hsl(0.13 + 0.02 * (i % 2), 0.35, 0.78);
    for (let i = 0; i < 5; i++) {
      const x = 32 + i * 14.5, y = lerp(-4, -13, i / 4), h = [22, 28, 32, 27, 34][i];
      const m = tile(bs, 'tooth', [[x - 5, y], [x + 5, y - 1], [x + 1.5, y + h]], 0.3, 'normal', 1, ivory(i), { note: 10 });
      m.hand = maw; m.tooth = true;
    }
    for (let i = 0; i < 4; i++) {
      const a = lerp(6, 56, i / 3) * DEG, [x, y] = side(a, 0.77), h = [34, 29, 25, 20][i], dx = -0.42, dy = -0.91;
      const m = tile(bs, 'tooth', [[x + 5 * dy, y - 5 * dx], [x - 5 * dy, y + 5 * dx], [x + h * dx, y + h * dy]], 0.3, 'normal', 1, ivory(i + 1), { note: 11 });
      m.jaw = m.tooth = true; m.hand = maw;
    }
    // хвост
    tile(bs, 'tail', [[-116, -20], [-142, -12], [-142, 12], [-116, 18]], 1, 'normal', 1, skin(4, 0.4), { note: 2 }).wag = 0.5;
    [[-34, -13], [-11, 11], [13, 34]].forEach(([y0, y1], i) => {
      tile(bs, 'tail', [[-144, y0 * 0.42], [-144, y1 * 0.42], [-180 + 7 * Math.abs(i - 1), y1 * 1.05], [-180 + 7 * Math.abs(i - 1), y0 * 1.05]], 1, 'normal', 1, U.hsl(hue + 0.06, 0.65, 0.5), { note: 1 }).wag = 1;
    });
    // толщина: тело круглое, как шар, пасть широкая; анфас зубы стоят дугой — задние по краям, передние в середине
    const UPPER = [30, -23, 16, -9, 3], LOWER = [-3, 11, -18, 26], teethOf = { upper: 0, lower: 0 };
    for (const m of bs.meta) {
      if (m.ox === undefined) continue;
      if (m.wag) m.T = m.wag < 1 ? 9 : 5;
      else if (m.tooth) { m.T = 4.6; m.lead = 1; m.w = m.jaw ? LOWER[teethOf.lower++] : UPPER[teethOf.upper++]; m.z = 14; }
      else { m.T = m.jaw ? 38 : m.gum ? 40 : 58 * Math.sqrt(Math.max(0.2, 1 - (m.ox / 112) ** 2 - (m.oy / 84) ** 2)); m.lead = m.jaw || m.gum ? 1 : U.smooth(clamp((m.ox - 6) / 56, 0, 1)); }
    }
    const EYE_W = 27; // анфас — два глаза по сторонам головы
    const q = rig(bs.z), tr = bs.turn = { yaw: rng() < 0.5 ? 0 : Math.PI, yt: 0, yv: 0 };
    tr.yt = tr.yaw;
    let dir = tr.yaw ? -1 : 1, nose = 0.12, jaw = 0.2, snap = 0, lx = null, ly = 0, lvx = 0, lvy = 0, cx = null, cy = 0;
    let prey = null, chew = 0, full = 0, way = [0, 1], teeth = 9, blink = 0, tw = 0, soft = 1;
    let gape = null; // первый контур пасти: по нему она анфас становится круглой
    let hunt = null, gone = 0; // охота (hunt.js); насколько погашен фонарь
    const jaws = () => bs.parts.some(k => k.alive && (k.boss === 'jaw' || k.boss === 'tooth'));
    bs.bound = () => { if (!bs.nobar) hunt = AK.Hunt(bs, q, maw, SZ, { teeth: () => teeth, fed: () => !!prey, mouth: jaws, eye: () => q.at(40, -42, pd, EYE_W) }); };
    bs.scare = g => { if (hunt) hunt.scare(g); };
    bs.lure = () => hunt; // что он задумал: для тестов и замеров
    bs.mouth = () => jaw;
    bs.glare = 0; // с: сколько ещё светит разбитый фонарик (escort.js)
    // Что босс помнит о своём движении, кроме полей bs: отдать или вспомнить (репетиция, mini.js)
    bs.mind = v => {
      if (!v) return { turn: [tr.yaw, tr.yt, tr.yv], dir, nose, jaw, snap, lx, ly, lvx, lvy, cx, cy, prey, chew, full, teeth, blink, tw, at: [q.x, q.y, q.f, q.rot], maw: [maw.x, maw.y] };
      [tr.yaw, tr.yt, tr.yv] = v.turn;
      ({ dir, nose, jaw, snap, lx, ly, lvx, lvy, cx, cy, prey, chew, full, teeth, blink, tw } = v);
      q.set(...v.at); [maw.x, maw.y] = v.maw;
    };
    const jawTurn = (x, y) => { // точка нижней челюсти — с её поворотом
      const a = jaw * JAW_OPEN, c = Math.cos(a), s = Math.sin(a), dx = x - HINGE[0], dy = y - HINGE[1];
      return [HINGE[0] + dx * c - dy * s, HINGE[1] + dx * s + dy * c];
    };
    const jawAt = (x, y, out, w) => { const p = jawTurn(x, y); return q.at(p[0], p[1], out, w); };

    bs.pose = (dt, g) => {
      bs.mt += dt;
      const t = bs.mt, ch = bs.charging ? bs.charge : 0;
      let nx, ny;
      if (hunt) [nx, ny] = hunt.step(dt, dt / bs.calm, g); else {
        nx = 360 + 128 * Math.sin(0.27 * t + bs.p1); ny = 268 + 34 * Math.sin(0.47 * t + bs.p2);
        ny += sink(bs, ny, 104 * SZ);
        nx = clamp(lerp(nx, bs.fx, 0.55 * bs.dive), 226, 494);
      }
      gone = bs.lurk = hunt ? hunt.out : 0;
      const pull = hunt ? hunt.pull : ch, act = hunt?.kind; // тянет воду; чем занят
      if (bs.dying) { nx = cx; ny = cy + 40 * dt; }
      const vx = cx === null ? 0 : (nx - cx) / dt;
      cx = nx; cy = ny;
      // морда — по ходу; кого-то учуял или целится — к ракетке. Развернувшись, какое-то время плывёт прямо
      full -= dt; blink -= dt;
      const want = act === 'lunge' || act === 'suck' ? hunt.face : ch > 0 || prey || (!hunt && bs.dive > 0.4) ? Math.sign(g.paddle.x - cx) : Math.sign(vx);
      if (want && want !== dir && (blink <= 0 || act === 'lunge') && !bs.dying) { dir = want; blink = 1.6; }
      U.swing(tr, dir > 0 ? 0 : Math.PI, 6.5, dt);
      nose += ((hunt?.nose ?? (prey ? 0.35 : hunt ? 0.08 + hunt.tilt : ch > 0 ? 0.1 + 0.42 * ch : 0.1 + 0.12 * bs.dive)) - nose) * ease(dt, act === 'lunge' ? 8 : 3.5);
      const f = Math.cos(tr.yaw), shy = bs.dying ? (Math.random() - 0.5) * 4 : 0;
      q.set(cx + shy, cy + shy - 7 * bs.recoil, f, nose * f - 0.03 * tr.yv + 0.035 * Math.sin(t * 1.4) + (bs.dying ? 0.5 * bs.deathT * f : 0));
      // пасть: дышит, раскрывается с зарядом, захлопывается рывком; добычу жуёт
      snap = Math.max(0, snap - dt * 2.2);
      const open = hunt && hunt.jaw !== null && !(prey && act !== 'lunge') ? hunt.jaw : prey ? 0.42 + 0.2 * Math.sin(chew * 21) : snap > 0 ? 0.02 : ch > 0 ? 0.25 + 0.85 * U.smooth(Math.min(1, ch * 1.6)) : 0.2 + 0.07 * Math.sin(t * 1.9) + 0.3 * bs.hurt;
      jaw += (open - jaw) * ease(dt, snap > 0 || hunt?.phase === 'stuck' ? 40 : prey || act ? 25 : 7);
      tw += dt * (4 + 0.03 * Math.abs(vx) + 3 * ch + (hunt ? 7 * hunt.kick + (act === 'lunge' ? 9 : 0) : 0));
      teeth = 0;
      for (const k of bs.parts) {
        if (!k.alive || k.boss === 'core') continue;
        const m = k.m;
        if (k.boss === 'tooth') teeth++;
        if (k.boss === 'lamp') { m.w = EYE_W; q.put(k, 40, -42); }
        else if (m.jaw) {
          const a = jaw * JAW_OPEN, c = Math.cos(a), s = Math.sin(a), dx = m.ox - HINGE[0], dy = m.oy - HINGE[1];
          q.put(k, HINGE[0] + dx * c - dy * s, HINGE[1] + dx * s + dy * c, a);
        } else if (m.wag) { // хвост бьёт в глубину экрана: виден то шире, то уже
          const w = Math.sin(tw - 0.9 * m.wag) * 0.75 * m.wag, x = -112 + (m.ox + 112) * Math.cos(w);
          q.put(k, x, m.oy, 0, Math.cos(w));
        } else q.put(k, m.ox, m.oy);
      }
      // фонарь на удочке — тяжёлая капля на гибком пруте: отстаёт и раскачивается
      const c = bs.core;
      const fold = U.smooth(clamp(gone * 1.25 - 0.1, 0, 1)); // крадучись, он прячет погасший фонарь за спину
      q.at(lerp(134 - 16 * ch, 6, fold), lerp(-14 + 30 * Math.min(nose, 0.5) + 5 * Math.sin(t * 2.3), -146, fold), pa);
      if (lx === null) { lx = pa[0]; ly = pa[1]; }
      lvx += ((pa[0] - lx) * 46 - lvx * 7) * dt; lvy += ((pa[1] - ly) * 46 - lvy * 7) * dt;
      lx += lvx * dt; ly += lvy * dt;
      c.tx = clamp(lx, 40, 680); c.ty = clamp(ly, 100, 850); c.ta = clamp(lvx * 0.002, -0.5, 0.5);
      // добыча
      q.at(58, 12 + 10 * jaw, pb); maw.x = pb[0]; maw.y = pb[1];
      if (prey) {
        if (!hunt?.busy()) chew += dt; // выплюнет, когда поднимется от ракетки
        const [vx2, vy2] = aim(g, maw.x, maw.y, 1, way[2]);
        way[0] += (vx2 - way[0]) * ease(dt, 6); way[1] += (vy2 - way[1]) * ease(dt, 6);
        if (chew >= CHEW || bs.dying) {
          const d = Math.hypot(way[0], way[1]) || 1, v = bs.api.speed();
          bs.api.toss(prey, (way[0] / d) * v, (way[1] / d) * v);
          bs.api.sfx('spit', pan(maw.x)); bs.recoil = 1; prey = null; full = 2.4; snap = 0;
          bs.api.burst(maw.x, maw.y, bs.eyeCol, 1);
        }
      } else if (bs.born && !bs.dying) {
        for (const b of g.balls) {
          if (b.stuck || b.bub || b.grip || b.dead) continue;
          const dx = maw.x - b.x, dy = maw.y - b.y, d = Math.hypot(dx, dy) || 1;
          if (!hunt && ch > 0.2 && d < PULL_R) { const e = PULL * ch * (1 - d / PULL_R) * dt / d; b.vx += dx * e; b.vy += dy * e; } // тянет в пасть
          if (d < Math.max(MAW_R * SZ, hunt ? hunt.eats() : 0) && jaw > 0.38 && full <= 0 && !bs.sated && teeth >= 3 && Math.abs(q.f) > 0.7) {
            if (hunt?.burnt(g, b)) { full = 1; break; }
            prey = b; chew = 0; way = [0, 1, bs.rng.range(-0.4, 0.4)];
            bs.api.grab(b, maw); bs.charging = false; bs.charge = 0; bs.cool = Math.max(bs.cool, 2);
            bs.api.sfx('chomp', pan(maw.x)); bs.api.shake(5);
            break;
          }
        }
      }
      bs.dark += ((bs.born && !bs.dying ? (bs.glare > 0 ? 0.12 : Math.min(1, 0.72 + 0.23 * Math.max(ch, pull) + 0.28 * gone)) : 0) - bs.dark) * ease(dt / bs.calm, bs.glare > 0 ? 6 : 1.6);
    };
    bs.fire = g => {
      if (hunt) { hunt.fire(); return; }
      const n = rage(bs) ? 5 : 3;
      q.at(84, 22, pa);
      for (let i = 0; i < n; i++) {
        const [vx, vy] = aim(g, pa[0], pa[1], shotSpeed(bs, 175 + 22 * (i % 2)), (i - (n - 1) / 2) * 0.3);
        bs.api.shoot(pa[0], pa[1], vx, vy, 'fry', [0.4, 1, 0.85]);
      }
      snap = 1;
      bs.api.sfx('bossShot', 'fry', pan(pa[0]));
    };

    // удочка: из лба вверх, вперёд и дугой вниз к фонарю
    const rod = out => {
      q.at(30, -74, pa); q.at(92, -138, pb);
      const v = bend(pa[0], pa[1], pb[0], pb[1], bs.core.x, bs.core.y - 15 * SZ, 14);
      return v;
    };
    // перепонка между лучами fin: [[x0, y0, x1, y1, w0, w1], …] в координатах тела; w — в сторону анфас
    const web = (rays, col, a, edge) => {
      let px = 0, py = 0, qx = 0, qy = 0;
      rays.forEach(([x0, y0, x1, y1, w0 = 0, w1 = 0], i) => {
        q.at(x0, y0, pa, w0); q.at(x1, y1, pb, w1);
        if (i) { R.color(col[0], col[1], col[2], a, 0.4); R.color2(col[0], col[1], col[2], a * 0.25, 1); R.quadG(px, py, pa[0], pa[1], pb[0], pb[1], qx, qy); }
        R.color(edge[0], edge[1], edge[2], a * 1.3, 1); R.line(pa[0], pa[1], pb[0], pb[1], 1.3);
        [px, py, qx, qy] = [pa[0], pa[1], pb[0], pb[1]];
      });
    };
    bs.under = t => {
      const a = seen(bs);
      if (a <= 0) return;
      const fin = U.hsl(hue + 0.05, 0.8, 0.45), glow = bs.eyeCol;
      R.lit(0);
      R.color(0.5, 0.1, 0.3, 0.1 * a, 1); R.soft(q.x, q.y, 170 * SZ);
      AK.Rays.swirl(q.x, q.y + 10 * SZ, tr, 150 * SZ, 38 * SZ, { a: 0.6 * a, w: 7, col: [0.5, 0.95, 0.95] });
      // плавники: спинной парус, хвостовой веер, грудной
      const wv = i => 5 * Math.sin(t * 3 - i * 0.7);
      web([0, 1, 2, 3, 4, 5].map(i => { const u = (-84 - i * 17) * DEG, [x0, y0] = side(u, 0.95), k = 1.32 - 0.05 * Math.abs(i - 1.5); return [x0, y0, x0 * 1.02 - 16 - 3 * i + wv(i), y0 * k - 12, 0, (i - 2.5) * 9]; }), fin, 0.42 * a, glow);
      const wag = Math.cos(Math.sin(tw - 0.9) * 0.75);
      web([-1, -0.6, -0.2, 0.2, 0.6, 1].map(v => [-112 - 30 * wag, 12 * v, -112 - (86 - 14 * Math.abs(v) + wv(v * 2)) * wag, 46 * v]), fin, 0.42 * a, glow);
      for (const s of [1, -1]) if (s > 0 || q.g > 0.05) web([0, 1, 2, 3].map(i => { const u = (104 + i * 17) * DEG, [x0, y0] = side(u, 0.9); return [x0, y0, x0 - 12 - 4 * i + wv(i), y0 + 26 - 3 * i, s * (22 + 8 * i), s * (48 + 13 * i)]; }), fin, 0.4 * a * (s > 0 ? 1 : q.g), glow);
      // кожа под кирпичами: между ними темно, а не видно поле
      const v = q.hull(SKIN, 50);
      q.at(-14, -8, pc);
      R.color(0.09, 0.015, 0.05, 0.92 * a); R.fan(v, pc[0], pc[1]);
      // нутро пасти: тёмно-красное, к горлу раскалённое; мешок под челюстью натягивается, когда она открыта
      const inner = [70, -14];
      for (let i = 0; i <= 8; i++) inner.push(...jawTurn(...side(lerp(6, 80, i / 8) * DEG, 0.95)));
      inner.push(...side(112 * DEG, 0.96), HINGE[0], HINGE[1] - 14);
      const m = q.hull(inner, 37, gape || (gape = inner));
      q.at(30, 26 + 14 * jaw, pc);
      R.color(0.17, 0.02, 0.06, 0.88 * a); R.fan(m, pc[0], pc[1]);
      const ch = Math.max(bs.charging ? bs.charge : prey ? 0.8 : 0, hunt ? hunt.pull : 0);
      q.at(8, 20, pa);
      R.color(1, 0.25, 0.22, (0.28 + 0.5 * ch) * a, 1); R.soft(pa[0], pa[1], (46 + 40 * ch) * SZ);
      // удочка
      const r = rod();
      for (let i = 0; i + 3 < r.length; i += 2) {
        const w = lerp(6.5, 2.2, i / r.length);
        R.color(0.1, 0.03, 0.07, a); R.line(r[i], r[i + 1], r[i + 2], r[i + 3], w + 2);
        R.color(0.5, 0.2, 0.32, a); R.line(r[i], r[i + 1], r[i + 2], r[i + 3], w);
        R.color(glow[0], glow[1], glow[2], a * (0.15 + 0.5 * i / r.length), 1); R.line(r[i], r[i + 1] - w * 0.25, r[i + 2], r[i + 3] - w * 0.25, 1);
      }
    };
    bs.over = t => {
      const a = seen(bs), c = bs.core, glow = bs.eyeCol, ch = bs.charging ? bs.charge : 0;
      R.lit(0);
      // светящиеся точки вдоль тела: по ним от головы к хвосту бежит волна
      if (a > 0 && !bs.dying) {
        for (let i = 0; i < 15; i++) {
          const [x, y] = side(lerp(-18, -236, i / 14) * DEG, 0.85), b = (0.35 + 0.65 * Math.max(0, Math.sin(t * 2.6 - i * 0.55)) ** 3) * q.f * q.f;
          q.at(x, y, pa, q.f * -28);
          R.color(glow[0], glow[1], glow[2], 0.4 * b * a, 1); R.soft(pa[0], pa[1], 9);
          R.color(0.8, 1, 0.95, b * a, 1); R.disc(pa[0], pa[1], 1.9);
        }
        for (let i = 0; i < 5; i++) { const [x, y] = side(lerp(12, 72, i / 4) * DEG, 0.9); jawAt(x, y, pa, (i - 2) * 13); R.color(1, 0.45, 0.4, (0.5 + 0.4 * Math.sin(t * 3 + i)) * a, 1); R.disc(pa[0], pa[1], 1.7); }
      }
      // глаз удильщика — мутный, вечно голодный
      const e = bs.parts.find(k => k.boss === 'lamp');
      if (e && e.alive && e.show > 0) {
        const s = e.show * SZ, g = q.g;
        for (const w of [-1, 1]) { // второй глаз — с той стороны головы: показывается в развороте
          const k = w > 0 ? 1 : clamp((g - 0.45) * 3.5, 0, 1);
          if (k <= 0) continue;
          q.at(40, -42, pd, w * EYE_W);
          const x = w > 0 ? e.x : pd[0], y = w > 0 ? e.y : pd[1];
          if (w < 0) { R.color(0.32, 0.1, 0.19, k); R.disc(x, y, 15 * s); R.color(0.5, 0.2, 0.32, k); R.disc(x - 1, y - 1.5, 12.5 * s); }
          R.fade(k); eye(x, y, 9.5 * s, bs, [0.85, 0.95, 0.6]);
          if (gone > 0.05) { // в темноте видно, как они горят
            R.color(1, 0.55, 0.16, 0.6 * gone, 1); R.soft(x, y, (40 + 5 * Math.sin(t * 9)) * s);
            R.color(1, 0.62, 0.2, 0.75 * gone, 1); R.disc(x, y, 9 * s); R.color(1, 0.95, 0.75, gone, 1); R.oval(x, y, 2.4 * s, 0, 0, 7 * s);
          }
          R.fade(1);
          // веко: тяжёлая складка сверху, в ярости опущена к носу
          const low = rage(bs) ? 9 : 2, o = w * 15; // анфас складка лежит поперёк глаза, внутренним краем вниз
          q.at(23, -51, pa, w * EYE_W + o); q.at(40, -57, pb, w * EYE_W); q.at(58, -45 + low, pc, w * EYE_W - o);
          R.color(0.3, 0.09, 0.18, e.show * k); R.line(pa[0], pa[1], pb[0], pb[1], 7); R.line(pb[0], pb[1], pc[0], pc[1], 7);
          R.color(0.65, 0.3, 0.42, e.show * k); R.line(pa[0], pa[1] - 2, pb[0], pb[1] - 2, 1.4); R.line(pb[0], pb[1] - 2, pc[0], pc[1] - 2, 1.4);
        }
      }
      // втягивает: струи воды и пузырьки закручиваются в пасть
      if (hunt) { hunt.bite(t); hunt.whirl(t); } else if (ch > 0.1) {
        for (let i = 0; i < 26; i++) {
          const u = (t * (0.9 + 0.5 * U.hash(i, 3, 1)) + U.hash(i, 1, 1)) % 1, r = (1 - u) ** 1.4 * 190 + 8;
          const s = (U.hash(i, 2, 1) - 0.5) * 2.3 * (0.35 + 0.65 * (1 - u)) + 0.5 * u, base = q.rot + (q.f < 0 ? Math.PI : 0) + 0.35 * Math.sign(q.f);
          const x = maw.x + Math.cos(base + s) * r, y = maw.y + Math.sin(base + s) * r, k = ch * Math.sin(u * Math.PI) * 0.75;
          const x2 = maw.x + Math.cos(base + s) * (r + 9 + 16 * u), y2 = maw.y + Math.sin(base + s) * (r + 9 + 16 * u);
          R.color(0.55, 0.95, 1, 0.55 * k, 1); R.line(x, y, x2, y2, 1.5);
          if (i % 3 === 0) { R.color(0.8, 1, 1, 0.7 * k, 1); R.ring(x, y, 3.4, 0.35); }
        }
      }
      // жуёт: пунктир — куда выплюнет
      if (prey) {
        const k = clamp((chew - 0.2) / 0.3, 0, 1), d = Math.hypot(way[0], way[1]) || 1, ux = way[0] / d, uy = way[1] / d;
        AK.Rays.dots(maw.x, maw.y, maw.x + ux * 420, maw.y + uy * 420, t, { col: [0.6, 1, 0.95], a: k, gap: 26, speed: 260, r: 2.8, far: true, from: 34 });
        R.color(0.5, 1, 0.95, 0.5, 1); R.soft(maw.x, maw.y, 46);
      }
      // фонарь
      if (c.alive && c.show > 0) {
        const s = c.show * SZ, pu = 0.88 + 0.12 * Math.sin(t * 3.1) + 0.04 * Math.sin(t * 17), x = c.x, y = c.y;
        R.fade(1 - 0.86 * gone); // погасил
        soft += ((bs.ward ? 0.22 : 1) - soft) * 0.08; // под щитом и так светло: иначе вместо глаза белый ком
        R.color(glow[0], glow[1], glow[2], 0.3 * pu * c.show * soft, 1); R.soft(x, y, 92 * s);
        for (let i = 0; i < 8; i++) { // лучи-реснички
          const u = (i / 8) * TAU + t * 0.25, l = (30 + 7 * Math.sin(t * 2 + i * 2.1)) * s;
          R.color(0.7, 1, 0.95, 0.3 * pu * soft, 1); R.line(x + Math.cos(u) * 19 * s, y + Math.sin(u) * 19 * s, x + Math.cos(u) * l, y + Math.sin(u) * l, 1.4);
        }
        const pull = 1.25 * Math.tanh(lvx * 0.005);
        for (let i = -2; i <= 2; i++) { // бахрома под фонарём
          const v = [];
          for (let j = 0; j <= 5; j++) { // на рывке их сносит назад дугой, и они полощутся
            const u = j / 5, w = Math.abs(pull) * u * (6 * Math.sin(t * 13 + i * 1.1 - j * 1.2) - 13 * u);
            v.push(x + (i * 5 + Math.sin(t * 3 + i + j * 0.7) * j * 1.3 - pull * (30 + 4 * i * Math.sign(pull)) * u * u) * s, y + (14 + j * 6 * (1 - 0.12 * Math.abs(i)) + w) * s);
          }
          strand(v, glow, 0.5 * c.show, 1.2);
          R.color(0.9, 1, 1, c.show, 1); R.disc(v[10], v[11], 2);
        }
        eye(x, y, 12.5 * s, bs, glow, soft);
        R.color(1, 1, 1, 0.5 * c.show * soft, 1); R.ring(x, y, 16.5 * s, 0.1);
        R.fade(1);
      }
      hpBar(bs);
    };
    bs.gi = t => {
      const c = bs.core;
      if (!c.alive || c.show <= 0) return;
      const e = (3 + 6.5 * bs.dark + 3 * bs.hurt) * (0.92 + 0.08 * Math.sin(t * 3.1)) * (1 - 0.94 * gone);
      R.color(0.62 * e, e, 0.92 * e, 1); R.disc(c.x, c.y, 15 * SZ);
      const ch = Math.max(bs.charging ? bs.charge : prey ? 0.7 : 0, hunt ? 0.8 * hunt.pull : 0);
      if (ch > 0) { q.at(10, 20, pa); R.color(3 * ch, 0.6 * ch, 0.5 * ch, 1); R.disc(pa[0], pa[1], 9); }
    };
    return bs;
  }
  // ---------- Золотой наутилус ----------
  // Раковина — настоящая логарифмическая спираль: каждый оборот втрое уже прежнего. Наружный пояс — золотые и кремовые
  // плитки, под ним переливается перламутр, в середине жемчужина. Плавает, как все наутилусы, задом наперёд. Из устья
  // смотрит глаз-сердце; задетый, наутилус прячется, захлопывает капюшон и катится по полю колесом, отскакивая от стен.
  // Стреляет чернилами: они летят по дуге и расплываются над водой кляксой, за которой не видно мяч.
  const Z = 1.28, R0 = 88, GROW = 0.175, EYE_AT = [15, 35], CENTRE = [-22, -26], ROLL_R = 80;
  const spiral = a => R0 * Math.exp(-GROW * (a - Math.PI / 2)); // радиус раковины под углом a (рад, от носа вниз)
  const HEAD = [-24, 0, 4, -4, 19, -3, 34, 2, 45, 12, 49, 25, 44, 42, 34, 55, 17, 63, 0, 64, -24, 60], SHELL = []; // контуры головы и раковины
  for (let i = 0; i <= 26; i++) { const u = lerp(90, 450, i / 26) * DEG, r = spiral(u) * 0.985; SHELL.push((CENTRE[0] + Math.cos(u) * r) * Z, (CENTRE[1] + Math.sin(u) * r) * Z); }
  function nautilus(level, rng, tier) {
    const hue = rng.range(0.08, 0.12);
    const bs = boss('GOLDEN NAUTILUS', level, rng, hue, tier), SZ = UNIT * (bs.z = 1.12);
    bs.hint = 'strike before it hides';
    bs.period = 3.9 - 0.3 * tier; bs.chargeT = 0.9;
    bs.eyeCol = [1, 0.62, 0.25];
    bs.c1 = U.hsl(0.1, 0.8, 0.5); bs.c2 = U.hsl(0.09, 0.9, 0.58);
    const sc = pts => pts.map(([x, y]) => [x * Z, y * Z]);
    const chamber = (a0, a1, k0, k1) => { // кусок спирали; стенки между камерами чуть выгнуты
      const p = (a, k) => { const r = spiral(a) * k; return [Math.cos(a) * r, Math.sin(a) * r]; }, m = (a0 + a1) / 2;
      return sc([p(a0, k1), p(m, k1 * 1.015), p(a1, k1), p(a1, k0), p(a0, k0)]);
    };
    part(bs, 'core', P.ngon(20, 17), 'strong', 6 + 2 * tier, U.hsl(0.07, 0.6, 0.72), { circle: 17, density: 2 });
    const shell = (pts, kind, hp, col, o) => { const m = tile(bs, 'shell', pts, 1.1, kind, hp, col, o); m.shell = true; return m; };
    const whorl = (m, u0, u1, fat) => { m.turn = (u0 + u1) / 2; m.fat = fat; m.z = CENTRE[0] * 0.3 * Z; m.lead = U.smooth(clamp(Math.cos(m.turn) * 1.6, 0, 1)); return m; }; // на каком она обороте и насколько пузата
    const a270 = 272 * DEG, a90 = 90 * DEG;
    for (let i = 0; i < 7; i++) {
      const u0 = lerp(a90, a270, i / 7), u1 = lerp(a90, a270, (i + 1) / 7), dark = i % 2 === 0;
      whorl(shell(chamber(u0, u1, 0.67, 1), dark ? 'strong' : 'normal', dark ? 2 : 1, dark ? U.hsl(hue - 0.03, 0.85, 0.47) : U.hsl(0.12, 0.62, 0.74), { note: 5 }), u0, u1, 1);
      whorl(shell(chamber(u0, u1, 0.36, 0.65), 'normal', 1, [0.75, 0.75, 0.8], { note: 7 }), u0, u1, 1.12).pearl = (u0 + u1) / 2;
    }
    for (let i = 0; i < 6; i++) {
      const u0 = lerp(a270, 450 * DEG, i / 6), u1 = lerp(a270, 450 * DEG, (i + 1) / 6);
      whorl(shell(chamber(u0, u1, 0.37, 1), 'normal', 1, i % 2 ? U.hsl(hue - 0.03, 0.85, 0.5) : U.hsl(0.12, 0.62, 0.74), { note: 8 }), u0, u1, 1.25);
    }
    for (let i = 0; i < 4; i++) { const u0 = lerp(452, 742, i / 4) * DEG, u1 = lerp(452, 742, (i + 1) / 4) * DEG; whorl(shell(chamber(u0, u1, 0.38, 0.98), 'normal', 1, [0.75, 0.75, 0.8], { note: 9 }), u0, u1, 1.2).pearl = i; }
    // мягкая голова: кожистый капюшон в две пластины и щека под глазом
    const flesh = (i, l) => U.hsl(0.04 + 0.02 * i, 0.7, l);
    tile(bs, 'hood', sc([[-21, 2], [-21, 15], [2, 18], [12, 12], [18, -4], [4, -5]]), 0.8, 'strong', 2, flesh(0, 0.42), { note: 4 }).lid = 1;
    tile(bs, 'hood', sc([[13, 12], [19, -4], [34, 1], [46, 12], [50, 24], [38, 27], [26, 16]]), 0.8, 'strong', 2, flesh(1, 0.46), { note: 4 }).lid = 2;
    tile(bs, 'cheek', sc([[-20, 53], [-20, 62], [0, 66], [16, 65], [29, 57], [16, 53]]), 0.8, 'normal', 1, flesh(2, 0.5), { note: 3 });
    bs.arms = [];
    for (let i = 0; i < 5; i++) {
      const chain = [];
      for (let j = 0; j < 4; j++) {
        const r = lerp(7.4, 4.6, j / 3);
        chain.push(part(bs, 'arm', P.ngon(12, r), 'normal', 1, U.hsl(0.05 + 0.025 * j, 0.75, 0.55 + 0.05 * j), { circle: r, note: 2 }));
      }
      bs.arms.push({ y: 27 + i * 8, chain, r: rope(4, 13.5 * bs.z, 360, 300), ph: i * 0.8 });
    }
    bs.bound = () => { for (const a of bs.arms) a.chain = a.chain.map(m => bs.parts.find(k => k.m === m)); };
    // толщина: трубка раковины к середине спирали всё тоньше; капюшон и щека — вокруг головы
    for (const m of bs.meta) if (m.shell) m.T = 0.36 * Z * spiral(m.turn) * m.fat; else if (m.ox !== undefined) { m.T = (m.lid === 1 ? 32 : m.lid ? 27 : 22) * Z; m.lead = m.lid === 2 ? 1 : 0.5; }
    const q = rig(bs.z);
    let cx = null, cy = 0, vx = 0, vy = 0, f = rng() < 0.5 ? 1 : -1, dir = f, turnIn = 0;
    const tr = bs.turn = { yaw: f > 0 ? 0 : Math.PI, yt: f > 0 ? 0 : Math.PI, yv: 0 };
    bs.eased = () => { hpWas = bs.core.hp; }; // от раны тела не прячется, только от удара в глаз
    let hid = 0, roll = 0, spin = 0, rolling = 0, hideIn = rng.range(8, 11), hpWas = 0, puffT = 0, arm = 1;
    const blots = bs.blots = [], ghosts = [];
    bs.poke = () => { hideIn = Math.min(hideIn, 0.12); }; // задели глаз, хотя он и под щитом
    bs.roll = [0, 0]; bs.hid = () => hid; bs.rolls = () => hid >= 1 && rolling > 0; // катится: свита — кегли (escort.js)
    const eyeAt = out => q.at(EYE_AT[0] * Z, EYE_AT[1] * Z, out);
    // точка (x, y) раковины (от центра спирали) — на поле
    const shellAt = (x, y, out) => q.at((CENTRE[0] + x) * Z, (CENTRE[1] + y) * Z, out);

    bs.pose = (dt, g) => {
      bs.mt += dt; turnIn -= dt;
      const t = bs.mt, ch = bs.charging ? bs.charge : 0, c = bs.core;
      const kick = Math.max(0, Math.sin(t * 2.1)) ** 4; // толчок струи
      let nx = 360 + 165 * Math.sin(0.25 * t + bs.p1), ny = 285 + 55 * Math.sin(0.41 * t + bs.p2) - 10 * kick;
      ny += sink(bs, ny, 92 * SZ);
      nx = clamp(lerp(nx, bs.fx, 0.55 * bs.dive), 160, 560);
      if (cx === null) { cx = nx; cy = ny; hpWas = c.hp; }
      // спрятаться и покатиться: задели глаз или просто пора
      if (bs.born && !bs.dying && g.state === 'play' && rolling <= 0 && hid < 0.05) {
        hideIn -= dt;
        if (c.hp < hpWas) hideIn = Math.min(hideIn, 0.12);
        if (hideIn <= 0 && bs.dive < 0.15) {
          rolling = bs.rng.range(2.4, 3.1) + 0.45; hideIn = bs.rng.range(8, 11);
          const s = bs.rng() < 0.5 ? -1 : 1;
          vx = s * (300 + 40 * tier); vy = (bs.aimRoll && bs.aimRoll(cx, cy, vx)) ?? (bs.rng() < 0.5 ? -1 : 1) * 190;
          bs.api.sfx('shellHide', pan(cx));
        }
      }
      hpWas = c.hp;
      if (bs.dying) rolling = 0;
      bs.roll[0] = vx; bs.roll[1] = vy;
      bs.hush = rolling > 0;
      if (rolling > 0) {
        rolling -= dt; bs.diving = false;
        hid = Math.min(1, hid + dt / 0.3);
        if (hid >= 1) { // катится: отскоки от стен и воздуха над водой
          cx += vx * dt; cy += vy * dt;
          const lo = 72 + ROLL_R * Z * SZ, hi = Math.min(610, bs.floor), wl = 16 + ROLL_R * Z * SZ, wr = 720 - wl;
          if ((cx < wl && vx < 0) || (cx > wr && vx > 0)) { vx = -vx; vy = (bs.aimRoll && bs.aimRoll(cx, cy, vx)) ?? vy; bs.api.shake(5); bs.api.sfx('shellBounce', pan(cx)); bs.api.burst(cx < 360 ? 20 : 700, cy, [1, 0.8, 0.4], 1); }
          if ((cy < lo && vy < 0) || (cy > hi && vy > 0)) { vy = -vy; bs.api.shake(3); bs.api.sfx('shellBounce', pan(cx)); }
          cx = clamp(cx, wl, wr); cy = clamp(cy, lo - 30, hi + 30);
          spin += (vx / 78 * f - spin) * ease(dt, 5);
          if ((puffT -= dt) <= 0) { puffT = 0.05; ghosts.push({ x: cx, y: cy, a: roll, f, t: 0 }); }
        }
      } else {
        hid = Math.max(0, hid - (Math.abs(spin) < 1.2 ? dt / 0.45 : 0));
        const e = ease(dt, 2.6);
        cx += (nx - cx) * e; cy += (ny - cy) * e;
        if (spin || roll) { // докатывается до ровного положения и останавливается
          const goal = Math.round((roll + spin * 0.35) / TAU) * TAU;
          spin += ((goal - roll) * 26 - spin * 9) * dt;
          if (Math.abs(goal - roll) < 0.004 && Math.abs(spin) < 0.02) { roll = 0; spin = 0; }
        }
      }
      roll += spin * dt;
      for (const h of ghosts) h.t += dt;
      while (ghosts.length && ghosts[0].t > 0.4) ghosts.shift();
      // плывёт раковиной вперёд; целясь или в пике — глазом к ракетке
      const dvx = 165 * 0.25 * Math.cos(0.25 * t + bs.p1);
      const want = ch > 0 || bs.dive > 0.4 ? Math.sign(g.paddle.x - cx) : -Math.sign(dvx);
      if (want && want !== dir && turnIn <= 0 && hid === 0 && !bs.dying) { dir = want; turnIn = 2; }
      if (hid < 0.5) { U.swing(tr, dir > 0 ? 0 : Math.PI, 6.5, dt); f = Math.cos(tr.yaw); }
      const tilt = -0.035 * tr.yv * (1 - hid) + (0.06 * Math.sin(t * 1.1) - 0.1 * kick + 0.16 * ch) * f * (1 - hid) + roll * (f < 0 ? -1 : 1), shy = bs.dying ? (Math.random() - 0.5) * 4 : 0;
      // крутится вокруг центра раковины, а в покое центр тела — между ней и головой
      q.set(0, 0, f, tilt); q.at(CENTRE[0] * Z * hid, CENTRE[1] * Z * hid, pa);
      q.set(cx - pa[0] + shy - f * 9 * bs.recoil, cy - pa[1] + shy, f, tilt);
      // голова втягивается в устье, капюшон захлопывается
      const h = U.smooth(hid), out = 1 - h;
      for (const k of bs.parts) {
        if (!k.alive) continue;
        const m = k.m;
        if (m.shell) {
          q.put(k, m.ox + CENTRE[0] * Z, m.oy + CENTRE[1] * Z);
          if (m.pearl !== undefined && !k.food) {
            const w = 0.5 + 0.5 * Math.sin(m.pearl * 1.4 + t * 1.3 + cx * 0.02);
            k.color = U.hsl(0.5 + 0.42 * w, 0.42, 0.74);
          }
        } else if (m.lid) {
          const a = h * (m.lid === 1 ? 1.25 : 1.5);
          q.put(k, lerp(m.ox, -14 * Z, h), lerp(m.oy, (m.lid === 1 ? 22 : 52) * Z, h), a);
        } else if (k.boss === 'arm') continue;
        else {
          const x = k.boss === 'core' ? EYE_AT[0] * Z : m.ox, y = k.boss === 'core' ? EYE_AT[1] * Z : m.oy;
          q.put(k, lerp(x, -34 * Z, h), lerp(y, 34 * Z, h));
          if (bs.born) { veil(k, hid > 0.35); k.show = 1 - 0.8 * h; k.alpha = hid > 0.6 ? 0 : 1; }
        }
      }
      arm += ((hid > 0 ? 0.15 : 1) - arm) * ease(dt, hid > 0 ? 9 : 3);
      bs.arms.forEach((a, i) => {
        cut(bs, a.chain, a.r);
        q.at(lerp(34, -24, h) * Z, lerp(a.y, 40, h) * Z, pa, (i - 2) * 12 * out * Z);
        a.r.len = 13.5 * SZ * arm;
        const fan = (i - 2) * 135;
        ropeStep(a.r, pa[0], pa[1], f * 330 + fan * 2.2 * q.g, 120 + fan * (1 - 0.7 * q.g), 210, t * 2.8 + a.ph, dt);
        a.chain.forEach((k, j) => {
          if (!k.alive) return;
          k.tx = a.r.x[j + 1]; k.ty = a.r.y[j + 1]; k.ta = Math.atan2(a.r.y[j + 1] - a.r.y[j], a.r.x[j + 1] - a.r.x[j]);
          if (bs.born) { veil(k, hid > 0.3); k.show = Math.max(0.15, arm); k.alpha = hid > 0.6 ? 0 : 1; }
        });
      });
      for (const b of blots) b.t += dt;
      while (blots.length && blots[0].t > blots[0].life) blots.shift();
    };
    bs.fire = g => {
      const n = rage(bs) ? 3 : 2;
      q.at(40 * Z, 70 * Z, pa);
      for (let i = 0; i < n; i++) {
        const tx = clamp(g.paddle.x + g.paddle.vx * 0.3 + (i - (n - 1) / 2) * 150 + bs.rng.range(-30, 30), 40, 680), vy = -170 - 30 * i;
        bs.api.shoot(pa[0], pa[1], lob(pa[0], pa[1], tx, g.paddle.y, vy, 260), vy, 'ink', [0.42, 0.2, 0.75]);
      }
      bs.api.sfx('bossShot', 'ink', pan(pa[0]));
    };
    // Чернила долетели (game.js): клякса в воде или, куда больше, прямо на ракетке
    bs.splat = (x, y, hit) => {
      const lobes = [];
      for (let i = 0; i < 9; i++) lobes.push([bs.rng.range(0, TAU), bs.rng.range(0.25, 0.8), bs.rng.range(0.5, 0.85), bs.rng.range(-0.5, 0.5)]);
      blots.push({ x, y: y - (hit ? 34 : 14), r: hit ? 108 : 72, t: 0, life: hit ? 3.6 : 2.6, lobes });
      if (blots.length > 5) blots.shift();
      bs.api.sfx('blot', pan(x));
    };

    // бок раковины, который виден: в развороте он уходит за край и гаснет, а с другой стороны выходит второй такой же
    const shellAt3 = (x, y, w, out) => q.at((CENTRE[0] + x) * Z, (CENTRE[1] + y) * Z, out, (q.f < 0 ? 1 : -1) * w * Z);
    const line = (a0, a1, n, k, draw) => { // вдоль спирали: draw(i, x0, y0, x1, y1, u)
      let x = 0, y = 0;
      for (let i = 0; i <= n; i++) {
        const a = lerp(a0, a1, i / n), r = spiral(a) * k;
        shellAt3(Math.cos(a) * r, Math.sin(a) * r, r * 0.5, pc);
        if (i) draw(i, x, y, pc[0], pc[1], i / n);
        x = pc[0]; y = pc[1];
      }
    };
    bs.under = t => {
      const a = seen(bs), out = 1 - U.smooth(hid), ch = bs.charging ? bs.charge : 0;
      if (a <= 0) return;
      R.lit(0);
      // след катящейся раковины
      for (const h of ghosts) {
        const k = 1 - h.t / 0.4;
        R.color(1, 0.75, 0.3, 0.1 * k * a, 1); R.soft(h.x, h.y, 118 * SZ);
        R.color(1, 0.8, 0.45, 0.05 * k * a, 1); R.disc(h.x, h.y, (70 + 16 * k) * SZ);
      }
      shellAt(0, 20, pa);
      AK.Rays.swirl(pa[0], pa[1], tr, 128 * SZ, 34 * SZ, { a: 0.7 * a, w: 7, col: [0.75, 0.95, 1] });
      R.color(1, 0.7, 0.3, 0.13 * a, 1); R.soft(pa[0], pa[1], 170 * SZ);
      // щупальца и мантия
      if (out > 0.02) {
        for (const m of bs.arms) {
          const r = m.r, v = [];
          for (let j = 0; j <= r.n; j++) v.push(r.x[j], r.y[j]);
          for (let j = 0; j + 3 < v.length; j += 2) { R.color(0.75, 0.3, 0.16, 0.85 * a * out); R.line(v[j], v[j + 1], v[j + 2], v[j + 3], (9 - j * 0.8) * out); }
          strand(v, [1, 0.7, 0.4], 0.35 * a * out, 1.3);
        }
        const v = q.hull(HEAD.map((p, i) => (i % 2 ? p : lerp(p, -24, 1 - out)) * Z), 31 * Z * out, HEAD);
        q.at(lerp(12, -24, 1 - out) * Z, 32 * Z, pb);
        R.color(0.34, 0.1, 0.06, 0.95 * a); R.fan(v, pb[0], pb[1]);
        // воронка: из неё бьёт струя, а перед выстрелом она набухает чернилами
        const fn = bend(6, 60, 20, 72, 38 + 5 * ch, 70, 6);
        for (let i = 0; i + 3 < fn.length; i += 2) { q.at(fn[i] * Z, fn[i + 1] * Z, pa); q.at(fn[i + 2] * Z, fn[i + 3] * Z, pc); const w = lerp(19, 11 + 6 * ch, i / fn.length) * out; R.color(0.4, 0.13, 0.07, a * out); R.line(pa[0], pa[1], pc[0], pc[1], w + 3); R.color(0.78, 0.36, 0.2, a * out); R.line(pa[0], pa[1], pc[0], pc[1], w); R.disc(pc[0], pc[1], w / 2); }
        R.color(0.12, 0.03, 0.08, a * out); R.disc(pc[0], pc[1], (4 + 2.5 * ch) * out);
        const kick = Math.max(0, Math.sin(bs.mt * 2.1)) ** 4;
        for (let i = 0; i < 5 && !bs.dying; i++) {
          const u = (t * 0.8 + i / 5) % 1;
          q.at((34 + 60 * u) * Z, (76 + 26 * u + 5 * Math.sin(i * 7 + t * 3)) * Z, pc);
          R.color(0.7, 0.95, 1, (0.2 + 0.5 * kick) * (1 - u) * a * out, 1); R.ring(pc[0], pc[1], 3 + 4 * u, 0.3);
        }
      }
      // изнанка раковины: между плитками тёмный янтарь
      const v = q.hull(SHELL, 27 * Z);
      shellAt(0, 0, pb);
      R.color(0.13, 0.055, 0.02, 0.95 * a); R.fan(v, pb[0], pb[1]);
    };
    bs.over = t => {
      const a = seen(bs), c = bs.core;
      R.lit(0);
      if (a > 0 && !bs.dying) {
        // по спирали из середины наружу бежит золотой свет, быстрее — на ходу и в ярости
        const v = 0.35 + 0.9 * hid + (rage(bs) ? 0.35 : 0), a = seen(bs) * q.f * q.f;
        line(90 * DEG, 830 * DEG, 54, 0.655, (i, x0, y0, x1, y1, u) => {
          const w = Math.max(0, Math.cos(TAU * (u * 1.6 + t * v))) ** 6;
          R.color(1, 0.86, 0.5, (0.16 + 0.75 * w) * a, 1); R.line(x0, y0, x1, y1, lerp(2.2, 0.9, u));
          if (w > 0.6) { R.color(1, 0.7, 0.3, 0.12 * w * a, 1); R.soft(x1, y1, lerp(22, 8, u)); }
        });
        // катится: золото на ободе смазывается в дуги, а блик на боку стоит на месте — свет-то сверху
        if (hid > 0.3) {
          shellAt(0, 0, pa);
          AK.Rays.whirl(pa[0], pa[1], [96 * SZ, 78 * SZ, 57 * SZ, 38 * SZ], q.rot, spin * (q.f < 0 ? -1 : 1), { col: [1, 0.78, 0.36], a: 0.8 * hid, w: 7.5 * SZ });
          R.color(1, 0.97, 0.88, 0.2 * hid, 1); R.soft(pa[0] - 30 * SZ, pa[1] - 40 * SZ, 46 * SZ);
        }
        // жемчужина в середине
        shellAt3(0, 0, 15, pa);
        R.color(1, 0.9, 0.8, 0.5 * a, 1); R.soft(pa[0], pa[1], 24 * SZ);
        R.color(1, 0.93, 0.86, a); R.sphere(pa[0], pa[1], 8.5 * SZ);
        R.color(1, 1, 1, 0.9 * a, 1); R.disc(pa[0] - 2.5, pa[1] - 3, 1.9);
      }
      if (c.alive && c.show > 0 && hid < 0.35) {
        eye(c.x, c.y, 13.5 * c.show * SZ, bs, bs.eyeCol);
        // тяжёлое веко, пятнышки на капюшоне
        const lid = [];
        for (let i = 0; i <= 8; i++) { const w = lerp(200, 340, i / 8) * DEG, r = 15.5 * SZ * c.show; lid.push(c.x + Math.cos(w + q.rot) * r, c.y + Math.sin(w + q.rot) * r * 0.95); }
        for (let i = 0; i + 3 < lid.length; i += 2) { R.color(0.42, 0.12, 0.06, 1); R.line(lid[i], lid[i + 1], lid[i + 2], lid[i + 3], 8); R.color(0.95, 0.5, 0.28, 1); R.line(lid[i], lid[i + 1] - 1.5, lid[i + 2], lid[i + 3] - 1.5, 2.2); }
        for (const [x, y, r] of [[-13, 8, 2.6], [-4, 4, 2], [5, 9, 2.9], [27, 6, 2.4], [36, 12, 3], [42, 21, 2.2], [31, 16, 1.7], [-12, 58, 2.2], [2, 60, 2.8], [14, 58, 1.9]]) { q.at(x * Z, y * Z, pa, (((x * 7 + y * 5) % 11) - 5) * 4.6 * Z); R.color(1, 0.82, 0.5, 0.75 * (1 - hid) * a); R.disc(pa[0], pa[1], r * SZ); }
        q.at(40 * Z, 70 * Z, pa);
        chargeFx(bs, pa[0], pa[1], [0.55, 0.3, 1], t);
      }
      hpBar(bs);
    };
    // Чернильные кляксы — поверх мяча: лопасти клубятся и расползаются
    bs.top = t => {
      R.lit(0);
      for (const b of blots) {
        const u = b.t / b.life, k = Math.min(1, b.t * 7) * U.smooth(clamp((1 - u) * 2.2, 0, 1)), r = b.r * (0.55 + 0.45 * Math.min(1, b.t * 3) + 0.25 * u);
        for (const [an, d, s, w] of b.lobes) {
          const a = an + w * b.t, x = b.x + Math.cos(a) * d * r * 0.8, y = b.y + Math.sin(a) * d * r * 0.5 + 9 * u;
          R.color(0.035, 0.012, 0.075, 0.85 * k); R.soft(x, y, r * s * 1.35);
        }
        R.color(0.03, 0.01, 0.06, 0.9 * k); R.soft(b.x, b.y, r * 1.25);
        for (let i = 0; i < 4; i++) { const [an, d, , w] = b.lobes[i], a = an + w * b.t * 1.6; R.color(0.45, 0.2, 0.9, 0.16 * k, 1); R.soft(b.x + Math.cos(a) * d * r * 0.7, b.y + Math.sin(a) * d * r * 0.45, r * 0.5); }
      }
    };
    bs.gi = () => {
      const c = bs.core;
      shellAt(0, 0, pa);
      if (bs.born && !bs.dying) { const e = 1.4 + 1.8 * hid; R.color(1.1 * e, 0.8 * e, 0.45 * e, 1); R.disc(pa[0], pa[1], 8 * SZ); }
      if (!c.alive || c.show <= 0 || hid > 0.35) return;
      const e = 1.8 + 2.5 * bs.charge, k = bs.eyeCol;
      R.color(k[0] * e, k[1] * e, k[2] * e, 1); R.disc(c.x, c.y, 8 * SZ);
    };
    return bs;
  }

  // ---------- Летучий голландец ----------
  // Призрачный галеон идёт галсами над полем на собственной волне тумана. Пока корабль во плоти, он крепок и бьёт с
  // борта: ядра летят по дуге, и у каждой пушки свой порт — выбей доску, и она замолчит. Но раз в несколько секунд он
  // тает до призрака: мяч проходит сквозь доски и паруса, а красное сердце в трюме остаётся настоящим. Корабль кренится
  // на побитый борт, а поверженный — тонет.
  const SOLID_T = 6.2, FADE_T = 3.2;
  const deck = x => 16 - 13 * (x / 130) ** 2, keel = x => 78 - 30 * Math.max(0, x / 130) ** 3 - 14 * Math.max(0, -x / 130) ** 3;
  const HOLD = []; // нутро корпуса
  for (let i = 0; i <= 10; i++) { const x = lerp(-132, 130, i / 10); HOLD.push(x, deck(x) + 1); }
  for (let i = 10; i >= 0; i--) { const x = lerp(-126, 122, i / 10); HOLD.push(x, Math.min(keel(x), 80) - 1); }
  function galleon(level, rng, tier) {
    const hue = rng.range(0.41, 0.46);
    const bs = boss('GHOST GALLEON', level, rng, hue, tier), SZ = UNIT * (bs.z = 1.12);
    bs.hint = 'its heart is open while it is a ghost';
    bs.period = 3.6 - 0.3 * tier;
    bs.eyeCol = [1, 0.36, 0.28];
    bs.c1 = U.hsl(0.45, 0.6, 0.42); bs.c2 = U.hsl(0.43, 0.75, 0.55);
    const wood = (i, l) => U.hsl(0.08 + 0.3 * U.hash(i, 5, 1) ** 2, 0.3, l), cloth = i => U.hsl(hue, 0.28, 0.7 + 0.05 * (i % 2));
    part(bs, 'core', P.ngon(20, 18), 'strong', 7 + 2 * tier, U.hsl(0.99, 0.55, 0.62), { circle: 18, density: 2 });
    const plank = (x0, x1, y0, y1, i, o = {}) => tile(bs, 'hull', [[x0, deck(x0) + y0], [x1, deck(x1) + y0], [x1, Math.min(keel(x1), deck(x1) + y1)], [x0, Math.min(keel(x0), deck(x0) + y1)]], 0.9,
      o.strong ? 'strong' : 'normal', o.strong ? 2 : 1, wood(i, o.l || 0.38), { note: 3 });
    // борт в три пояса; посередине, за досками, — место сердца
    for (let i = 0; i < 8; i++) plank(lerp(-134, 132, i / 8), lerp(-134, 132, (i + 1) / 8), 0, 16, i, { strong: i % 3 === 1, l: i % 2 ? 0.46 : 0.4 });
    [[-128, -76], [-76, -22], [22, 74], [74, 124]].forEach(([a, b], i) => { plank(a, b, 17, 39, i + 9, { l: i % 2 ? 0.36 : 0.32 }).gun = true; });
    [[-116, -70], [-70, -22], [22, 66], [66, 104]].forEach(([a, b], i) => plank(a, b, 40, 80, i + 14, { strong: i === 1 || i === 2, l: i % 2 ? 0.3 : 0.26 }));
    tile(bs, 'keel', [[-20, deck(0) + 42], [20, deck(0) + 42], [16, 82], [-16, 82]], 0.9, 'strong', 2, wood(20, 0.28), { note: 2 });
    // кормовая надстройка и бушприт
    tile(bs, 'hull', [[-140, deck(-136) - 27], [-98, deck(-98) - 24], [-98, deck(-98) - 1], [-136, deck(-136) - 1]], 0.9, 'strong', 2, wood(21, 0.44), { note: 4 });
    tile(bs, 'hull', [[-146, deck(-136) - 50], [-112, deck(-112) - 46], [-108, deck(-108) - 26], [-141, deck(-136) - 28]], 0.9, 'normal', 1, wood(22, 0.5), { note: 4 });
    tile(bs, 'hull', [[128, -8], [174, -31], [177, -25], [134, 4]], 0.4, 'normal', 1, wood(23, 0.5), { note: 4 });
    // паруса: на каждой рее — две половины, трапецией; верхние уже
    const MASTS = [[-72, 92, 2, 27], [2, 126, 3, 34], [72, 98, 2, 28]];
    MASTS.forEach(([x, h, n, w], mi) => {
      const top = deck(x) - h, low = deck(x) - 15;
      for (let j = 0; j < n; j++) {
        const y0 = lerp(low, top, (j + 1) / n) + 5, y1 = lerp(low, top, j / n), w0 = w * (1 - 0.2 * (j + 1)), w1 = w * (1 - 0.2 * j);
        for (const s of [-1, 1]) {
          const m = tile(bs, 'sail', [[x + s * 0.8, y0], [x + s * w0, y0 + 2], [x + s * (w1 + 3), y1], [x + s * 0.8, y1 - 3]], 0.7, 'normal', 1, cloth(j + (s > 0)), { note: 8 + j });
          m.mast = mi; m.mx = x; m.top = y0; m.T = 0.62 * (w0 + w1); m.lead = 0.55; // реи поперёк корабля: анфас парус виден во всю ширину
        }
      }
    });
    bs.bound = () => {
      bs.guns = bs.parts.filter(k => k.m.gun);
      bs.sides = bs.parts.filter(k => k.boss === 'hull');
    };
    // корпус к носу и к корме сужается
    for (const m of bs.meta) if (m.ox !== undefined && m.mast === undefined) { m.T = m.oy < -14 && m.ox > 120 ? 4 : 36 * Math.sqrt(Math.max(0.12, 1 - (m.ox / 158) ** 2)); m.lead = U.smooth(clamp((m.ox - 30) / 80, 0, 1)); }
    const q = rig(bs.z), tr = bs.turn = { yaw: rng() < 0.5 ? 0 : Math.PI, yt: 0, yv: 0 };
    tr.yt = tr.yaw;
    let dir = tr.yaw ? -1 : 1, f = Math.cos(tr.yaw), mist = 0, turnIn = 0, cx = null, cy = 0, list = 0, fall = 0;
    let ghost = 0, phase = 'solid', left = SOLID_T, wind = 0;
    const volley = []; // очередь выстрелов: { t, k — доска с портом, tx — куда }
    const smoke = [];
    const port = (k, out) => q.at(k.m.ox, k.m.oy, out);
    bs.hang = (u, out) => q.at(u, keel(u) - 4, out); // за что привязана бочка (escort.js)

    bs.pose = (dt, g) => {
      bs.mt += dt; turnIn -= dt;
      const t = bs.mt;
      let nx = 360 + 140 * Math.sin(0.23 * t + bs.p1), ny = 305 + 26 * Math.sin(0.39 * t + bs.p2) + 7 * Math.sin(t * 1.25);
      ny += sink(bs, ny, 84 * SZ);
      nx = clamp(lerp(nx, bs.fx, 0.5 * bs.dive), 238, 482);
      if (bs.dying) { fall += 160 * dt; nx = cx; ny = cy + fall * dt; }
      const vx = cx === null ? 0 : (nx - cx) / dt;
      cx = nx; cy = ny;
      const want = Math.sign(vx);
      if (want && want !== dir && Math.abs(vx) > 6 && turnIn <= 0 && !bs.dying) { dir = want; turnIn = 3; }
      U.swing(tr, dir > 0 ? 0 : Math.PI, 4.2, dt); f = Math.cos(tr.yaw); mist += f * dt;
      // крен — на борт, где выбито больше
      let l = 0, r = 0;
      for (const k of bs.sides) { const w = k.alive ? 0 : 1; if (k.m.ox < 0) l += w; else r += w; }
      list += (clamp((r - l) * 0.035, -0.22, 0.22) - list) * ease(dt, 1.2);
      q.set(cx, cy, f, (list + (bs.dying ? 0.35 * Math.min(1, bs.deathT) : 0)) * (f < 0 ? -1 : 1) + 0.045 * Math.sin(t * 1.25 + 1) + 0.03 * bs.recoil * Math.sin(t * 40) + 0.04 * tr.yv); // в повороте кренится наружу
      // во плоти или призрак; пока идёт залп, не тает
      if (bs.born && !bs.dying && g.state === 'play') left -= dt;
      if (left <= 0 && !volley.length) {
        phase = phase === 'solid' ? 'ghost' : 'solid'; left = phase === 'solid' ? SOLID_T : FADE_T * (rage(bs) ? 0.85 : 1);
        bs.api.sfx(phase === 'solid' ? 'ghostBack' : 'ghostGo', pan(cx));
      }
      if (bs.dying) phase = 'solid';
      ghost = clamp(ghost + (phase === 'ghost' ? dt : -dt) / 0.55, 0, 1);
      bs.hush = phase === 'ghost' || volley.length > 0; bs.phantom = ghost;
      wind += dt * (1.6 + 0.012 * Math.abs(vx));
      for (const k of bs.parts) {
        if (!k.alive) continue;
        const m = k.m;
        if (k.boss === 'core') { const b = Math.sin(t * (rage(bs) ? 8 : 5)); q.at(0, 40 + b * 0.8, pa); k.tx = pa[0]; k.ty = pa[1]; k.ta = q.rot; continue; }
        if (m.mast !== undefined) { // парус надувается: половины тянутся к носу и дышат
          const w = Math.sin(wind + m.mast * 0.9 + m.top * 0.02), puff = 0.07 + 0.05 * w;
          q.put(k, m.mx + (m.ox - m.mx) * (1 - puff * 0.5) + 5 * (1 + w), m.oy, 0.03 * w, 1 - puff);
        } else q.put(k, m.ox, m.oy);
        if (bs.born) {
          const go = ghost > 0.5;
          if (go !== !!k.veil && (go || clearOf(g, k))) veil(k, go);
          k.alpha = 1 - 0.84 * U.smooth(ghost) * (k.veil || ghost < 0.5 ? 1 : 0.4);
          k.show = 1;
        }
      }
      // залп: пушки бьют по очереди от кормы к носу
      for (const v of volley) {
        v.t -= dt;
        if (v.t > 0 || v.done) continue;
        v.done = true;
        if (!v.k.alive || g.state !== 'play') continue;
        port(v.k, pa);
        const vy = -150;
        bs.api.shoot(pa[0], pa[1], lob(pa[0], pa[1], v.tx, g.paddle.y, vy, 420), vy, 'ball', [0.55, 1, 0.8]);
        bs.api.sfx('bossShot', 'ball', pan(pa[0])); bs.api.shake(3); bs.recoil = 1; v.k.flash = 0.6;
        bs.api.burst(pa[0], pa[1], [0.6, 1, 0.8], 0);
        for (let i = 0; i < 6; i++) smoke.push({ x: pa[0], y: pa[1], vx: bs.rng.range(-45, 45), vy: bs.rng.range(-20, 50), r: bs.rng.range(9, 17), t: 0 });
      }
      while (volley.length && volley[0].done) volley.shift();
      for (const s of smoke) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 1 - 1.6 * dt; s.vy = s.vy * (1 - 1.6 * dt) - 14 * dt; }
      while (smoke.length && smoke[0].t > 1.1) smoke.shift();
    };
    bs.fire = g => {
      const live = bs.guns.filter(k => k.alive).sort((a, b) => a.x - b.x), n = live.length;
      if (!n) { // пушки выбиты — стреляет само сердце
        const c = bs.core, vy = -150;
        for (const s of [-1, 1]) bs.api.shoot(c.x, c.y, lob(c.x, c.y, clamp(g.paddle.x + s * 60, 40, 680), g.paddle.y, vy, 420), vy, 'ball', [1, 0.5, 0.4]);
        bs.api.sfx('bossShot', 'ball', pan(c.x));
        return;
      }
      // ядра ложатся вилкой вокруг ракетки, с каждым актом залпов подряд всё больше
      for (let r = 0; r < Math.max(rage(bs) ? 2 : 1, 1 + bs.wild); r++) live.forEach((k, i) => {
        volley.push({ t: 0.01 + i * 0.17 + r * 0.95, k, tx: clamp(g.paddle.x + (i - (n - 1) / 2) * 105 + (r ? 50 : 0) + bs.rng.range(-18, 18), 36, 684) });
      });
    };

    const TEAL = [0.4, 1, 0.75];
    bs.under = t => {
      const a = seen(bs);
      if (a <= 0) return;
      const g = U.smooth(ghost), sd = f < 0 ? -1 : 1;
      R.lit(0);
      q.at(0, 62, pa);
      AK.Rays.swirl(pa[0], pa[1], tr, 176 * SZ, 34 * SZ, { a: 0.8 * a, w: 8, col: TEAL });
      q.at(0, -10, pa);
      R.color(0.15, 0.6, 0.45, (0.12 + 0.12 * g) * a, 1); R.soft(pa[0], pa[1], 200 * SZ);
      // мачты, реи и ванты
      const mc = [lerp(0.2, 0.3, g), lerp(0.17, 0.7, g), lerp(0.15, 0.55, g)], ma = a * (1 - 0.55 * g);
      MASTS.forEach(([x, h, n, w]) => {
        q.at(x, deck(x), pa); q.at(x + 2, deck(x) - h - 14, pb);
        R.color(0.03, 0.05, 0.05, ma); R.line(pa[0], pa[1], pb[0], pb[1], 7);
        R.color(mc[0], mc[1], mc[2], ma); R.line(pa[0], pa[1], pb[0], pb[1], 4.4);
        for (let j = 0; j <= n; j++) {
          const y = lerp(deck(x) - 15, deck(x) - h, j / n) + 1.5, ww = w * (1 - 0.2 * j) + 7;
          q.at(x - ww, y, pa, -sd * ww); q.at(x + ww, y, pb, sd * ww);
          R.color(mc[0], mc[1], mc[2], ma); R.line(pa[0], pa[1], pb[0], pb[1], 3);
        }
        for (const s of [-1, 1]) { // ванты с выбленками
          q.at(x + 2, deck(x) - h - 6, pa); q.at(x + s * 30, deck(x + s * 30), pb, sd * s * 30);
          R.color(TEAL[0], TEAL[1], TEAL[2], 0.22 * a, 1); R.line(pa[0], pa[1], pb[0], pb[1], 1);
        }
      });
      q.at(70, deck(70) - 104, pa); q.at(174, -28, pb); R.color(TEAL[0], TEAL[1], TEAL[2], 0.25 * a, 1); R.line(pa[0], pa[1], pb[0], pb[1], 1);
      // тёмное нутро корпуса; у призрака его нет — виден только свет сердца
      const v = q.hull(HOLD, 31);
      q.at(0, 40, pb);
      R.color(0.02, 0.05, 0.05, 0.9 * a * (1 - 0.85 * g)); R.fan(v, pb[0], pb[1]);
      R.color(1, 0.3, 0.22, (0.3 + 0.4 * g) * a * (0.8 + 0.2 * Math.sin(t * 5)), 1); R.soft(pb[0], pb[1], (52 + 30 * g) * SZ);
      // флаг: чёрный, с черепом, полощется
      q.at(4, deck(2) - 126 - 14, pa);
      if (Math.abs(f) > 0.2) {
        let px = 0, py = 0;
        for (let i = 0; i <= 7; i++) {
          const x = 4 - i * 6, y = deck(2) - 142 + 3.4 * Math.sin(t * 7 - i * 0.95) * (i / 7);
          q.at(x, y, pa); q.at(x, y + 19 - i * 0.5, pb);
          if (i) { R.color(0.025, 0.05, 0.05, a); R.quad(px, py, pa[0], pa[1], pb[0], pb[1], pc[0], pc[1]); R.color(TEAL[0], TEAL[1], TEAL[2], 0.4 * a, 1); R.line(px, py, pa[0], pa[1], 1); R.line(pc[0], pc[1], pb[0], pb[1], 1); }
          px = pa[0]; py = pa[1]; pc[0] = pb[0]; pc[1] = pb[1];
        }
        q.at(-15, deck(2) - 133 + 1.6 * Math.sin(t * 7 - 2.8), pa);
        R.color(0.75, 1, 0.9, 0.95 * a); R.disc(pa[0], pa[1], 4.6); R.rect(pa[0] - 2.2, pa[1] + 2.5, 4.4, 4);
        R.color(0.02, 0.04, 0.04, a); R.disc(pa[0] - 1.8, pa[1], 1.25); R.disc(pa[0] + 1.8, pa[1], 1.25);
      }
      // волна тумана под килем — три ленты с гребнями
      for (let j = 0; j < 3; j++) {
        let px = 0, py = 0;
        for (let i = 0; i <= 22; i++) {
          const u = i / 22, x = (u - 0.5) * 360, w = Math.sin(u * Math.PI);
          const y = 70 + j * 7 + (6 + 2 * j) * Math.sin(x * 0.035 - mist * (1.7 - 0.35 * j) + j * 2) * w;
          const sx = q.x + x * SZ, sy = q.y + y * SZ;
          if (i) {
            R.color(0.25, 0.85, 0.65, 0.2 * w * a, 1); R.color2(0.1, 0.5, 0.45, 0, 1); R.quadG(px, py, sx, sy, sx, sy + 34, px, py + 34);
            R.color(0.6, 1, 0.85, 0.5 * w * a, 1); R.line(px, py, sx, sy, 1.3);
          }
          px = sx; py = sy;
        }
      }
    };
    bs.over = t => {
      const a = seen(bs), c = bs.core, g = U.smooth(ghost);
      R.lit(0);
      if (a > 0) {
        // орудийные порты: тёмный проём с рамкой; перед залпом в нём разгорается фитиль
        const ch = bs.charging ? bs.charge : 0;
        for (const k of bs.guns) {
          if (!k.alive || k.show <= 0) continue;
          const z = SZ * k.show;
          R.fade(1 - 0.8 * g);
          R.color(0.35, 0.28, 0.2, a); R.disc(k.x, k.y, 9.4 * z);
          R.color(0.01, 0.02, 0.02, a); R.disc(k.x, k.y, 7.4 * z);
          R.color(0.3, 0.34, 0.34, a); R.disc(k.x, k.y, 5 * z); R.color(0, 0, 0, a); R.disc(k.x, k.y, 3.1 * z);
          if (ch > 0) { R.color(0.6, 1, 0.75, ch, 1); R.soft(k.x, k.y, (12 + 20 * ch) * z); R.disc(k.x, k.y, 3.4 * ch * z); }
          R.fade(1);
        }
        // кормовые окна и фонарь
        for (const [x, y] of [[-126, -13], [-113, -12]]) { q.at(x, deck(-126) + y, pa, (f < 0 ? 14 : -14) * Math.abs(f)); R.color(1, 0.75, 0.35, 0.9 * a * f * f * (1 - 0.6 * g), 1); R.rect(pa[0] - 3, pa[1] - 4, 6, 8); R.color(1, 0.6, 0.25, 0.3 * a, 1); R.soft(pa[0], pa[1], 13); }
        q.at(-146, deck(-136) - 58, pa);
        const fl = 0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.3);
        R.color(TEAL[0], TEAL[1], TEAL[2], 0.5 * a * fl, 1); R.soft(pa[0], pa[1], 30); R.color(0.9, 1, 0.95, a, 1); R.disc(pa[0], pa[1], 3.6);
        // призрак: по кораблю бежит свечение, контуры досок проступают нитями
        if (g > 0) for (const k of bs.parts) {
          if (!k.alive || k.boss === 'core') continue;
          const w = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.4 - k.m.ox * 0.03 + k.m.oy * 0.02)) ** 2, v = k.world;
          R.color(TEAL[0], TEAL[1], TEAL[2], 0.34 * w * g * a, 1);
          for (let i = 0, j = k.n - 1; i < k.n; j = i++) R.line(v[j * 2], v[j * 2 + 1], v[i * 2], v[i * 2 + 1], 1.1);
        }
        // в ярости на топах мачт горят огни святого Эльма
        if (rage(bs) && !bs.dying) MASTS.forEach(([x, h], i) => {
          q.at(x + 2, deck(x) - h - 14, pa);
          for (let j = 0; j < 3; j++) { const u = -Math.PI / 2 + (j - 1) * 0.6 + 0.3 * Math.sin(t * 9 + i + j); R.color(0.6, 0.8, 1, 0.8, 1); R.line(pa[0], pa[1], pa[0] + Math.cos(u) * 15, pa[1] + Math.sin(u) * (13 + 5 * Math.sin(t * 17 + j)), 1.4); }
          R.color(0.4, 0.65, 1, 0.5, 1); R.soft(pa[0], pa[1], 26);
        });
      }
      for (const s of smoke) { const u = s.t / 1.1; R.color(0.45, 0.62, 0.58, 0.32 * (1 - u)); R.soft(s.x, s.y, s.r * (1 + 1.8 * u)); }
      if (c.alive && c.show > 0) {
        const b = 1 + 0.06 * Math.sin(bs.mt * (rage(bs) ? 8 : 5));
        eye(c.x, c.y, 13 * c.show * SZ * b, bs, bs.eyeCol);
        R.color(1, 0.55, 0.45, (0.35 + 0.5 * g) * c.show, 1); R.ring(c.x, c.y, (19 + 3 * g) * SZ * b, 0.09);
        if (!bs.guns.some(k => k.alive)) chargeFx(bs, c.x, c.y, [1, 0.5, 0.4], t);
      }
      hpBar(bs);
    };
    bs.gi = t => {
      const c = bs.core;
      if (c.alive && c.show > 0) { const e = 1.5 + 2.6 * ghost + 2 * bs.charge; R.color(e, 0.32 * e, 0.25 * e, 1); R.disc(c.x, c.y, 9 * SZ); }
      if (!bs.born || bs.dying) return;
      q.at(-146, deck(-136) - 58, pa); R.color(1.1, 2.6, 2, 1); R.disc(pa[0], pa[1], 4);
      if (bs.charging) for (const k of bs.guns) if (k.alive) { const e = 4 * bs.charge; R.color(0.5 * e, e, 0.7 * e, 1); R.disc(k.x, k.y, 4); }
    };
    return bs;
  }

  Object.assign(AK.Boss.KINDS, { angler, nautilus, galleon });
})(window.AK);
