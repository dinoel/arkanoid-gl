'use strict';
// Машины на обычных уровнях, с пятого. Стоят в раскладке вместе с кирпичами (levelgen.js generate расчищает им место),
// бьются и ловят мяч как кирпичи, а живут здесь; рисунок — в gear-draw.js.
//   lava   — печь на трубе, внизу кладки. Закипает сама и переливается, снова и снова, а от удара мяча плещет сразу;
//            разбил её — вытечет, что осталось, и всё. Лава обычные кирпичи плавит, прочные обтекает, взрывные поджигает. Мяч, пролетев сквозь неё, загорается. На ракетке застывает коркой, и та еле ползёт, пока корка
//            не отвалится или рыбка не смоет её водой. В воде шипит и тонет камнями.
//   press  — поршень у стены. Греется, а раскалившись (или от удара мяча) толкает свой ряд на кирпич вперёд; крайний
//            плющит о стену, очки — игроку.
//   maker  — принтер: печатает вокруг себя кирпичи, пока цел. Разбил его — всё напечатанное рассыпается.
//   cannon — пушка: ловит мяч и качает стволом, а касание стреляет; снаряд прошибает несколько кирпичей подряд.
//   fan, bumper — вентилятор и бамперы: у них свои файлы, fan.js и bumper.js (Gear.add).
// Те же машины стоят и в головоломках (levels.js, части machine): там у них есть k.pz, и ведут они себя без случайностей.
(function (AK) {
  const { U, P } = AK;
  const { clamp, TAU } = U;
  const H = 960, L = 16, RX = 704, T = 72, CX = 360;
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- Лава ----------
  const BOIL = 10, WARM = 0.6;             // с: от холодной до кипящей; столько нагрето к началу уровня
  const SPILL = 2.6, HIT = 1.3, POUR = 9;  // с: сколько льётся, закипев; от удара; из разбитой
  const FLOW = 34;                         // капель в секунду
  const LAVA_G = 640, LAVA_DRAG = 2.35;    // скорость падения выходит на LAVA_G / LAVA_DRAG ≈ 270 px/s
  const MELT = 3;                          // капля·с: столько лавы плавит обычный кирпич
  const BURN = 3.5, HEATED = 2;            // с: столько горит мяч, задевший лаву; в «Классике» — сколько кирпичей прожжёт
  const CRUST = 0.24, CRUST_MAX = 3.4;     // с корки от одной капли и всего; в жеоде струи широкие и сразу две — там корка тоньше
  const THIN = 0.13, THIN_MAX = 1.4;
  const BRIM = 0.7;                        // с: столько капля сидит в ямке между кирпичами, а потом переливается через край
  const TICK = 1 / 60;                     // лава — вязкая, ей хватает шага вдвое длиннее обычного
  const STONES = 26;
  // ---------- Пресс ----------
  const HEAT = 9;                          // с: греется от холодного до толчка
  const REACH_V = 1000, PUSH_V = 340, BACK_V = 460; // px/s: шток летит к ряду, давит, уходит назад
  // ---------- Принтер ----------
  const PRINT = 0.7, EVERY = 2.6;          // с: на кирпич; перерыв
  const LIVE = 8, TOTAL = 20;              // напечатанных сразу и всего: иначе уровень не кончится
  // ---------- Пушка ----------
  const SWING = 1.08, AUTO = 6, COOL = 6;  // рад: размах ствола; с: стреляет сама; остывает
  const SHOT = 5, SHOT_V = 1.45;           // сколько кирпичей прошибает; во сколько раз быстрее обычного мяча

  const Gear = AK.Gear = { only: null, HEAT, COOL, AUTO, MELT, CRUST_MAX, PRINT, SHOT };
  let api = null;
  Gear.init = a => { api = Gear.api = a; };
  // Машина из другого файла: build — раскладка, start и step — жизнь, hit — удар мяча, hint — подсказка
  const MORE = {};
  Gear.add = (type, m) => { MORE[type] = m; BUILD[type] = m.build; STEP[type] = m.step; HINTS[type] = m.hint; };

  // ---------- Раскладка ----------
  // Сначала по одной, чтобы каждую успеть разглядеть, потом парами, а дальше как придётся
  const KINDS = ['lava', 'press', 'maker', 'cannon', 'fan', 'bumper'];
  const FIRST = { 5: ['lava'], 6: ['press'], 7: ['maker'], 9: ['cannon'], 10: ['fan'], 11: ['bumper'], 13: ['lava', 'fan'], 14: ['press', 'cannon'], 15: ['cannon', 'bumper'] };
  const APART = { bumper: ['press', 'maker'], press: ['bumper'], maker: ['bumper'] }; // вместе не помещаются
  const CALM = ['grid', 'honeycomb', 'triangles', 'mosaic', 'fortress', 'pixel', 'parquet', 'wave']; // тут легко расчистить место
  // kinds — машины по расписанию моря (seas.js)
  function kindsFor(level, rng, kinds) {
    if (Gear.only) return Gear.only;
    if (kinds) return kinds;
    if (level < 5) return [];
    if (FIRST[level]) return FIRST[level];
    // первая машина — по кругу, чтобы ни одна не пропадала надолго; вторая — какая выпадет
    const n = rng.weighted([[2, 5], [1, 3], [0, 2]]), a = KINDS[(level - Math.floor(level / 4)) % KINDS.length], b = rng.pick(KINDS.filter(k => k !== a && !APART[a]?.includes(k)));
    return [a, b].slice(0, n);
  }
  // Что поставить на уровень level: specs — кирпичи машин, zones — что расчистить под них, gens — подходящие раскладки.
  // sz — во сколько раз кирпичи крупнее исходных чисел, q — крупнее обычных, ball — радиус мяча. null — машин нет
  Gear.plan = (level, seed, sz, q, ball, fixed) => {
    const rng = U.rng(U.seedFrom(seed, 'gear')), kinds = kindsFor(level, rng, fixed);
    if (!kinds.length) return null;
    const out = { kinds, gens: CALM, specs: [], zones: [] }, has = k => kinds.includes(k);
    for (const k of kinds) BUILD[k](out, rng, { sz, q, ball, has });
    return out;
  };
  // Машина на заданном месте at — для нарисованных уровней
  Gear.place = (kind, out, rng, { q, ball, at }) => BUILD[kind](out, rng, { sz: q, q, ball, has: () => false, at });
  const BUILD = {
    lava(out, rng, { q, has }) { // низко, чтобы и лава, и мяч до неё не ждали, пока разберут стену; ряд, бамперы и принтер — над ней
      const x = CX + (rng.chance(0.5) ? 1 : -1) * rng.range(50, 190), y = has('press') || has('bumper') || has('maker') ? 400 + 45 * q : 400, w = 46 * q, h = 28 * q;
      out.specs.push({ x, y, ang: 0, key: [700, 0], t: 0, prio: 9, kind: 'forge', hp: 4, bevel: 6 * q,
        local: P.centered([-w, -h, w, -h, w, h * 0.25, w * 0.62, h, -w * 0.62, h, -w, h * 0.25]), gear: { type: 'lava', q } });
      out.zones.push({ x0: x - w - 8, x1: x + w + 8, y0: y - h - 8, y1: y + h + 12 });
    },
    press(out, rng, { sz, q, ball, has }) {
      const h = 22 * sz, side = rng.chance(0.5) ? 1 : -1;
      const ys = has('maker') ? [480] : has('lava') ? [390] : [310, 460];
      ys.forEach((y, row) => {
        const dir = row ? -side : side, at = x => (dir > 0 ? x : 2 * CX - x), x0 = L + 54 * q + 4;
        const xe = RX - 3 * ball, m = Math.round((xe - x0) / (56 * sz + 4)), pitch = (xe - x0 + 4) / m, bw = pitch - 4;
        out.specs.push({ x: at(L + 20 * q), y, ang: 0, key: [710, row], t: 0, prio: 9, kind: 'pusher', hp: 1, local: P.rect(40 * q, h + 12 * q),
          gear: { type: 'press', row, dir, x0, pitch, bw, m, h, q } });
        out.specs.push({ x: at(L + 47 * q), y, ang: 0, key: [711, row], t: 0, prio: 9, kind: 'ram', hp: 1, bevel: 3, local: P.rect(14 * q, h), gear: { type: 'ram', row } });
        for (let i = 0; i < m; i++) {
          const [kind, hp] = rng.weighted([[['normal', 1], 7], [['strong', 2], 2], [['explosive', 1], 1], [['crystal', 2], 0.7]]);
          out.specs.push({ x: at(x0 + i * pitch + bw / 2), y, ang: 0, key: [712 + row, i], t: i / m, prio: 9, kind, hp, local: P.rect(bw, h), gear: { type: 'row', row, i } });
        }
        const z = (h + 12 * q) / 2 + 5;
        out.zones.push({ x0: L, x1: RX, y0: y - z, y1: y + z });
      });
    },
    maker(out, rng, { sz, q, has }) {
      const r = 30 * q, bw = 56 * sz, bh = 22 * sz, dy = bh + 4, dx = bw + 4;
      const x = CX + rng.range(-90, 90), y = has('press') ? 275 : has('lava') ? 290 : 300, slots = [];
      for (const i of [-1, 0, 1]) {
        slots.push([i * dx, -(r + 10 + bh / 2)], [i * dx, -(r + 10 + bh / 2 + dy)], [i * dx, r + 10 + bh / 2]);
        for (const d of [-1, 1]) slots.push([d * (r + 10 + bw / 2), i * dy]);
      }
      // боковые, что залезли бы на верхние и нижние, не нужны
      const free = slots.filter(([u, v], i) => !slots.some(([a, b], j) => j < i && Math.abs(a - u) < bw + 3 && Math.abs(b - v) < bh + 3));
      out.specs.push({ x, y, ang: 0, key: [720, 0], t: 0, prio: 9, kind: 'maker', hp: 4, circle: r, local: P.ngon(20, r), gear: { type: 'maker', slots: free, bw, bh, q } });
      const zx = Math.max(dx + bw / 2, r + 10 + bw) + 5;
      out.zones.push({ x0: x - zx, x1: x + zx, y0: y - r - 14 - bh - dy, y1: y + r + 14 + bh });
    },
    cannon(out, rng, { q, ball }) {
      const x = CX + (rng.chance(0.5) ? 1 : -1) * rng.range(50, 170), y = 645, r = 28 * q, z = r + 2.6 * ball;
      out.specs.push({ x, y, ang: 0, key: [730, 0], t: 0, prio: 9, kind: 'cannon', hp: 1, circle: r, local: P.ngon(20, r), gear: { type: 'cannon', q } });
      out.zones.push({ x0: x - z, x1: x + z, y0: y - z - 20 * q, y1: y + z });
    },
  };

  // ---------- Начало уровня ----------
  Gear.start = G => {
    G.gears = []; G.stones = []; G.arcs = [];
    if (G.paddle) G.paddle.crust = 0;
    const rows = {};
    for (const k of G.bricks) {
      const s = k.gear;
      if (!s) continue;
      if (G.isFixed(k)) k.nograv = true;
      if (k.pz && (s.type === 'row' || s.type === 'ram')) { k.nograv = true; continue; } // ряд сейфа
      if (s.type === 'row') { k.slot = s.i; (rows[s.row] = rows[s.row] || []).push(k); continue; }
      if (s.type === 'ram' || s.type === 'print') continue;
      const g = Object.assign({ k, x: k.x, y: k.y, t: 0, seed: Math.random() * TAU }, s);
      if (s.type === 'lava') Object.assign(g, { pour: 0, acc: 0, tick: 0, drops: [], heat: k.pz ? 0 : WARM });
      if (s.type === 'press') Object.assign(g, { phase: 'heat', heat: k.pz ? 0 : 0.35 * s.row, ext: 0, d: 0, kick: false, chain: null, cool: 0 });
      if (s.type === 'maker') Object.assign(g, { made: [], job: null, wait: 1.2, total: 0, fall: null, aim: 0 });
      if (k.pz && s.type === 'lava') { g.pour = 0; g.next = 1.2; }
      if (s.type === 'cannon') { Object.assign(g, { a: -Math.PI / 2, ball: null, cool: 0, recoil: 0, ph: 0 }); k.m = { hand: k }; }
      G.gears.push(g);
      k.gear = g;
      MORE[s.type]?.start(G, g);
    }
    for (const g of G.gears) if (g.type === 'press') { if (g.k.pz) { lock(G, g); continue; } g.bricks = rows[g.row] || []; g.ram = G.bricks.find(k => k.gear?.type === 'ram' && k.gear.row === g.row); g.ram.gear.press = g; }
  };
  // Подсказка под номером уровня
  const HINTS = {
    lava: () => AK.T('The furnace boils over: dodge the lava'), press: () => AK.T('Hit the piston: it pushes the row'),
    maker: () => AK.T('It prints bricks until you break it'), cannon: () => AK.T('Land in the cannon, tap to fire'),
  };
  Gear.hint = G => (G.gears.length ? HINTS[G.gears[G.gears.length - 1].type]() : null);

  // Лампа головоломки переключила группу
  Gear.flip = (G, group, on) => {
    for (const g of G.gears) if (g.k.pz?.group === group) {
      if (g.type === 'press') push(G, g);
      if (g.type === 'lava' && on) { g.pour = g.secs; api.sfx('forgeBreak', api.pan(g.x)); }
    }
  };

  function put(k, x, y, vx = 0) {
    k.x = k.bx = x; k.y = k.by = y; k.vx = vx;
    P.transform(k.local, x, y, k.ang, k.world);
    P.transform(k.inset, x, y, k.ang, k.worldIn);
  }

  // ---------- Лава ----------
  function drop(g, x, y, vx, vy) {
    g.drops.push({ x, y, vx, vy, r: rand(6, 8.6) * (1 + g.q) / 2, t: 0, dir: 0, free: 1, still: 0, over: 0, ph: Math.random() * TAU, dead: false });
  }
  const STEAM = [0.75, 0.78, 0.82];
  function lava(G, g, dt) {
    g.t += dt;
    const alive = g.k.alive, spout = alive ? g.k.y + 34 * g.q : g.y - 6 * g.q; // из носка, а разбита печь — из трубы
    // греется, пока мяч в игре; закипела — переливается
    if (alive && !g.k.pz) {
      if (g.pour > 0) g.heat = Math.max(0, g.heat - dt / SPILL);
      else if (G.state === 'play') g.heat += dt / BOIL;
      if (g.heat >= 1) { g.pour = SPILL; g.boils = (g.boils || 0) + 1; api.sfx('ignite', api.pan(g.x)); api.shake(2); }
      else if (g.heat > 0.8 && Math.random() < dt * 9 * g.heat) api.puff(g.x + rand(-34, 34) * g.q, g.k.y - 30 * g.q, STEAM, rand(9, 16), rand(0.4, 0.7), 2);
    }
    // литейная: печь льёт сама, раз в auto с (deals.js)
    if (alive && g.auto && G.state === 'play' && (g.next -= dt) <= 0) { g.next = g.auto; g.pour = g.secs; g.boils = (g.boils || 0) + 1; api.sfx('ignite', api.pan(g.x)); }
    if (g.pour > 0) {
      g.pour -= dt;
      const k = Math.min(1, g.pour / 1.5); // под конец струя тоньше
      for (g.acc += dt * FLOW * (0.35 + 0.65 * k); g.acc >= 1; g.acc--) drop(g, g.x + 7 * g.q * k * Math.sin(g.t * 2.3 + g.seed) + rand(-6, 6) * g.q * k, spout, rand(-12, 12), 90);
      if (Math.random() < dt * 5) api.sfx('lava', api.pan(g.x));
    }
    if (!g.drops.length) return;
    for (g.tick += dt; g.tick >= TICK; g.tick -= TICK) flow(G, g);
  }
  const COLW = 32, COLS = Array.from({ length: Math.ceil((RX - L) / 32) + 1 }, () => []), colOf = x => clamp(((x - L) / COLW) | 0, 0, COLS.length - 1);
  function flow(G, g) {
    const p = G.paddle, dt = TICK, drag = Math.exp(-LAVA_DRAG * dt), side = Math.exp(-3 * dt);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const d of g.drops) { x0 = Math.min(x0, d.x); x1 = Math.max(x1, d.x); y0 = Math.min(y0, d.y); y1 = Math.max(y1, d.y); }
    // кирпичи по столбцам: капля смотрит только на те, что над и под ней
    for (const c of COLS) c.length = 0;
    for (const k of G.bricks) {
      const m = k.rad + 12;
      if (!k.alive || k.ghost || k === g.k || k.kind === 'grate' || k.x + m < x0 || k.x - m > x1 || k.y + m < y0 || k.y - m > y1) continue;
      for (let c = colOf(k.x - m), e = colOf(k.x + m); c <= e; c++) COLS[c].push(k);
    }
    for (const d of g.drops) {
      d.t += dt; d.free += dt;
      d.vy = (d.vy + LAVA_G * dt) * drag; d.vx = d.vx * side + 26 * Math.sin(d.y * 0.021 + g.t * 1.7 + g.seed) * dt;
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.x < L + d.r) { d.x = L + d.r; d.vx = Math.abs(d.vx) * 0.3; }
      if (d.x > RX - d.r) { d.x = RX - d.r; d.vx = -Math.abs(d.vx) * 0.3; }
      if (d.free > 0.2) d.dir = 0;
      // ямка полна: капля переливается и течёт поверх кирпичей, пока они не кончатся
      d.still = d.free < 0.1 && d.vx * d.vx + d.vy * d.vy < 2500 ? d.still + dt : 0;
      if (d.still > BRIM && (!G.puzzle || G.geode)) { d.over = 0.15; d.vx *= 0.3; }
      if (d.over > 0) d.over -= dt;
      const over = d.over > 0;
      for (const k of COLS[colOf(d.x)]) {
        if (!k.alive || Math.abs(d.x - k.x) > k.rad + d.r || Math.abs(d.y - k.y) > k.rad + d.r) continue;
        const h = k.circle ? P.circleVsCircle(d.x, d.y, d.r, k.x, k.y, k.circle) : P.circleVsPoly(d.x, d.y, d.r, k.world, k.orient);
        if (!h) continue;
        if (over) { d.over = 0.1; d.vy = Math.min(d.vy, 190); if (k.kind === 'explosive') scorch(k, d, dt); continue; }
        d.x += h.nx * h.pen; d.y += h.ny * h.pen;
        const vn = d.vx * h.nx + d.vy * h.ny;
        if (vn < 0) { d.vx -= vn * h.nx; d.vy -= vn * h.ny; }
        // на плоском верху растекается к ближнему краю
        if (h.ny < -0.8) { d.dir = Math.abs(h.nx) > 0.08 ? Math.sign(h.nx) : d.dir || Math.sign(d.x - k.x + rand(-10, 10)) || 1; d.vx += (d.dir * 135 - d.vx) * 0.22; }
        d.free = 0;
        scorch(k, d, dt);
      }
      for (const b of G.balls) {
        if (b.stuck || b.grip || (b.x - d.x) ** 2 + (b.y - d.y) ** 2 > (b.r + d.r + 2) ** 2) continue;
        if (!api.lit(b)) { api.sfx('ignite', api.pan(b.x)); api.sparks(b.x, b.y, 14, [1, 0.6, 0.2], 320); }
        G.ignite(b, HEATED, BURN);
      }
      if (P.circleVsCapsule(d.x, d.y, d.r, p.x, p.y, p.hw, p.r)) { d.dead = true; crust(G, d); continue; }
      if (AK.Water.on && AK.Water.depth(d.x, d.y) > -2) { d.dead = true; quench(G, g, d); continue; }
      if (d.y > H + 20 || d.t > 11) d.dead = true;
    }
    g.drops = g.drops.filter(d => !d.dead);
  }
  // Что лава делает с кирпичом: обычный и стекло плавит, взрывной поджигает, прочный только накаляет
  function scorch(k, d, dt) {
    k.melt = Math.min((k.melt || 0) + dt, MELT);
    if (k.kind === 'explosive') api.destroy(k, 0, 60, 300, true, { x: d.x, y: d.y });
    else if (k.melt >= MELT && (k.hp - k.plus <= 1 || k.kind === 'heart') && !k.armor && !AK.G.isFixed(k) && !k.gear?.k) api.destroy(k, 0, 90, 260, false, { x: d.x, y: d.y });
  }
  function crust(G, d) {
    const p = G.paddle, was = p.crust;
    p.crust = Math.min(G.geode ? THIN_MAX : CRUST_MAX, p.crust + (G.geode ? THIN : CRUST));
    api.sparks(d.x, p.y - p.r, 3, [1, 0.55, 0.15], 200, 0, -1, 1.2);
    if (Math.random() < 0.4) api.puff(d.x, p.y - p.r - 6, STEAM, rand(12, 20), 0.6, 2);
    api.sfx(was < 0.8 && p.crust >= 0.8 ? 'petrify' : 'steam', api.pan(d.x));
  }
  // Лава упала в воду: пар, круги, каждая пятая капля — камень
  function quench(G, g, d) {
    const n = (g.wet = (g.wet || 0) + 1), Wt = AK.Water;
    Wt.push(d.x, d.y, -1.2, 12, 0.05);
    if (n % 2) api.puff(d.x + rand(-8, 8), d.y - rand(4, 14), STEAM, rand(16, 30), rand(0.6, 1.1), 2);
    if (n % 9 === 0) Wt.splash(d.x, d.y, 0.3, 10);
    api.sfx('steam', api.pan(d.x));
    if (n % 5) return;
    Wt.evaporate(d.x, 0.4);
    G.stones.push({ x: d.x, y: d.y + 3, vx: rand(-30, 30), vy: 60, a: rand(0, TAU), w: rand(-3, 3), r: rand(5, 8.5) * (1 + g.q) / 2, hot: 1, lie: false, id: (Math.random() * 1000) | 0, at: rand(5, 38), ph: rand(0, TAU), t: 0 });
    if (G.stones.length > STONES) G.stones.shift();
  }
  function stones(G, dt) {
    const F = AK.Water.floor;
    for (const s of G.stones) {
      s.hot = Math.max(0, s.hot - dt * 0.4);
      if (s.lie) continue;
      const e = 1 - Math.exp(-dt * 2.4);
      s.t += dt;
      s.vx += (Math.sin(s.t * 3 + s.ph) * 14 - s.vx) * e; s.vy += (95 - s.vy) * e;
      s.x = clamp(s.x + s.vx * dt, L + 6, RX - 6); s.y += s.vy * dt; s.a += s.w * dt;
      const f = F - (F > H ? s.at : s.at * 0.3);
      if (s.y > f) { s.y = f; s.lie = true; }
    }
  }

  // ---------- Пресс ----------
  const slotX = (g, i, d = 0) => { const x = g.x0 + i * g.pitch + g.bw / 2 + d; return g.dir > 0 ? x : 2 * CX - x; };
  // Сейф из головоломки: ряд стальной и цельный, лампа сдвигает его на клетку, а с последней он отскакивает обратно
  const LOCK_V = 420;
  function lock(G, g) {
    const all = G.bricks.filter(k => k.pz && k.gear?.row === g.row && k !== g.k);
    g.ram = all.find(k => k.gear.type === 'ram'); g.ram.gear.press = g;
    g.bricks = all.filter(k => k !== g.ram);
    g.n = g.pos || 0; g.steps ||= 4;
    for (const k of all) k.motion = { type: 'shift', x0: 0, x1: g.dir * g.n * g.pitch, t0: -9, v: LOCK_V };
    g.ext = g.n * g.pitch;
  }
  function push(G, g) {
    const back = g.n === g.steps - 1, x0 = g.dir * g.n * g.pitch;
    g.n = back ? 0 : g.n + 1;
    const m = { type: 'shift', x0, x1: g.dir * g.n * g.pitch, t0: g.ram.pz.mt, v: back ? LOCK_V * 2 : LOCK_V };
    for (const k of [g.ram, ...g.bricks]) k.motion = m;
    g.heat = 1;
    api.sfx(back ? 'pressGo' : 'pressHit', api.pan(g.x));
    api.sparks(g.ram.x + g.dir * 8, g.y, 14, [1, 0.75, 0.35], 340, g.dir, 0, 1.2);
    api.shake(3);
  }
  function press(G, g, dt) {
    g.t += dt;
    if (g.k.pz) { g.heat = Math.max(0, g.heat - dt * 1.1); g.ext = Math.abs(g.ram.x - g.ram.bx); return; }
    g.cool = Math.max(0, g.cool - dt);
    g.bricks = g.bricks.filter(k => k.alive);
    const first = g.bricks.reduce((m, k) => (!m || k.slot < m.slot ? k : m), null);
    let v = 0;
    if (g.phase === 'heat') {
      if (!first) { g.heat *= Math.exp(-dt); g.kick = false; return; } // толкать больше нечего
      if (G.state === 'play') g.heat += dt / HEAT;
      if (g.heat > 0.82 && !g.told) { g.told = true; api.sfx('pressHeat', api.pan(g.x), HEAT * 0.18); }
      if (g.heat < 1 && !g.kick) return;
      Object.assign(g, { phase: 'push', heat: 1, kick: false, told: false, chain: null, d: 0, from: first.slot * g.pitch });
      api.sfx('pressGo', api.pan(g.x));
    }
    if (g.phase === 'push') {
      if (!g.chain) { // шток летит к ряду
        v = REACH_V;
        g.ext += v * dt;
        if (g.ext >= g.from) {
          g.ext = g.from;
          g.chain = [];
          for (let i = Math.round(g.from / g.pitch), k; (k = g.bricks.find(q => q.slot === i)); i++) g.chain.push(k);
          const x = slotX(g, 0, g.from - g.bw / 2);
          api.sparks(x, g.y, 16, [1, 0.75, 0.35], 380, g.dir, 0, 1.2);
          api.shake(5); api.sfx('pressHit', api.pan(x));
        }
      } else {
        v = PUSH_V;
        g.d = Math.min(g.pitch, g.d + v * dt);
        g.ext = g.from + g.d;
        const end = g.d >= g.pitch;
        for (const k of g.chain) {
          if (!k.alive) continue;
          const x = slotX(g, k.slot, g.d);
          if ((g.dir > 0 ? x : 2 * CX - x) + g.bw / 2 > RX) { crush(G, g, k); continue; }
          put(k, x, g.y, end ? 0 : g.dir * v);
        }
        if (end) { for (const k of g.chain) k.slot++; g.chain = null; g.phase = 'back'; }
      }
      squeeze(G, g, first);
    } else if (g.phase === 'back') {
      v = -BACK_V;
      g.heat = Math.max(0, g.heat - dt * 1.6);
      g.ext += v * dt;
      if (g.ext <= 0) { g.ext = 0; v = 0; g.phase = 'heat'; g.heat = 0; g.cool = 0.8; }
    }
    put(g.ram, g.dir * g.ext + (g.dir > 0 ? L + 47 * g.q : 2 * CX - L - 47 * g.q), g.y, g.dir * v);
  }
  // Крайний кирпич упёрся в стену
  function crush(G, g, k) {
    const x = g.dir > 0 ? RX : L;
    api.sparks(x, g.y, 18, k.color, 420, -g.dir, 0, 1.4);
    api.shake(5);
    api.sfx('crush', api.pan(x));
    if (!G.demo) { G.score += 100; api.popup(x - g.dir * 60, 100, 1, k.color, g.y - 24); }
    api.destroy(k, -g.dir * 260, -80, 700, true, { x, y: g.y });
  }
  // Мяч между плитой и рядом не плющим: он выскальзывает вверх или вниз
  function squeeze(G, g, first) {
    const a = g.ram.x, b = first ? first.x : null;
    if (b === null) return;
    for (const q of G.balls) {
      if (q.stuck || q.grip || Math.abs(q.y - g.y) > g.h / 2 + q.r || (q.x - a) * (q.x - b) > 0) continue;
      if (Math.abs(b - a) - g.bw / 2 - 7 * g.q > 2 * q.r + 14) continue;
      const v = api.speed(), s = q.y < g.y ? -1 : 1;
      q.vy = s * v * 0.96; q.vx = g.dir * v * 0.2; q.y += s * 2;
    }
  }

  // ---------- Принтер ----------
  const printed = g => g.made.filter(k => k.alive);
  Gear.tail = k => (k.kind === 'maker' && k.alive ? printed(k.gear).length : 0); // сколько кирпичей рассыплется вместе с ним
  // Осталось разбить только принтер: вместе с ним рассыплется всё, что он напечатал
  Gear.low = G => G.gears.some(g => g.type === 'maker' && g.k.alive && G.goal === 1 + Gear.tail(g.k));
  // Принтер из головоломки печатает по чертежу blocks: [x, y, w, h]. Разбитое возвращает через redo с после удара, и мяч
  // ему не мешает — ждёт, пока тот пролетит
  function blueprint(G, g, dt) {
    if (!g.k.alive) return;
    if (!g.sheet) {
      g.bw = g.bh = 0;
      g.sheet = g.blocks.map(([x, y, w, h]) => {
        const k = api.makeBrick({ x, y, ang: 0, local: P.rect(w, h), kind: 'normal', hp: 1, color: g.tint, note: 4, gear: { type: 'print' } });
        k.nograv = true;
        G.bricks.push(k); g.made.push(k);
        return { k, w, h, t: 0 };
      });
    }
    g.job = null;
    for (const o of g.sheet) {
      const k = o.k;
      if (k.alive && k.printing == null) { o.t = 0; continue; }
      if (!k.alive) { // место свободно: ждёт, потом появляется каркас
        if ((o.t += dt) < g.redo - PRINT) continue;
        k.alive = true; k.hp = 1; k.cracks.length = 0; k.ghost = true; k.printing = 0; k.reborn = true;
        api.sfx('printer', api.pan(k.x), PRINT);
      }
      k.printing = Math.min(1, k.printing + dt / PRINT);
      Object.assign(g, { job: { k }, bw: o.w, bh: o.h, aim: Math.atan2(k.y - g.y, k.x - g.x) });
      if (k.printing < 1 || G.balls.some(b => !b.stuck && Math.abs(b.x - k.x) < o.w / 2 + b.r + 3 && Math.abs(b.y - k.y) < o.h / 2 + b.r + 3)) continue;
      k.printing = null; k.ghost = false; k.flash = 0.8;
      if (G.focus) G.focus.gridDirty = true;
      api.sfx('printed', api.pan(k.x));
    }
  }
  function maker(G, g, dt) {
    g.t += dt;
    if (g.sheet || g.blocks) blueprint(G, g, dt);
    for (const f of g.fall || []) if (f.t > 0 && (f.t -= dt) <= 0 && f.k.alive) {
      const d = Math.hypot(f.k.x - g.x, f.k.y - g.y) || 1;
      f.k.ghost = false;
      api.destroy(f.k, ((f.k.x - g.x) / d) * 180, ((f.k.y - g.y) / d) * 180 - 60, 420, false, null);
    }
    if (!g.k.alive || g.blocks) return;
    const j = g.job;
    if (j) {
      if (!j.k.alive) { g.job = null; return; }
      j.k.printing = Math.min(1, j.k.printing + dt / PRINT);
      g.aim = Math.atan2(j.k.y - g.y, j.k.x - g.x);
      const near = G.balls.some(b => !b.stuck && Math.abs(b.x - j.k.x) < g.bw / 2 + b.r + 3 && Math.abs(b.y - j.k.y) < g.bh / 2 + b.r + 3);
      if (j.k.printing < 1 || near) return;
      j.k.printing = null; j.k.ghost = false; j.k.flash = 0.8;
      api.sfx('printed', api.pan(j.k.x));
      g.job = null; g.wait = g.total < 4 ? 0.25 : EVERY;
      return;
    }
    if (G.state !== 'play' || (g.wait -= dt) > 0 || g.total >= TOTAL) return;
    const live = printed(g);
    if (live.length >= LIVE) { g.wait = 0.5; return; }
    const free = g.slots.filter(([u, v]) => !live.some(k => k.x === g.x + u && k.y === g.y + v)
      && !G.balls.some(b => Math.abs(b.x - g.x - u) < g.bw / 2 + 30 && Math.abs(b.y - g.y - v) < g.bh / 2 + 30));
    if (!free.length) { g.wait = 0.3; return; }
    const [u, v] = free[(Math.random() * free.length) | 0];
    const k = api.makeBrick({ x: g.x + u, y: g.y + v, ang: 0, local: P.rect(g.bw, g.bh), kind: 'normal', hp: 1, color: U.mix3(G.lv.c2, [0.25, 1, 0.85], 0.55), note: 4, gear: { type: 'print' } });
    k.ghost = true; k.printing = 0;
    G.bricks.push(k); g.made.push(k); g.total++;
    g.job = { k };
    api.sfx('printer', api.pan(k.x), PRINT);
  }

  // ---------- Пушка ----------
  function cannon(G, g, dt) {
    g.t += dt;
    g.cool = Math.max(0, g.cool - dt); g.recoil *= Math.exp(-dt * 6);
    const b = g.ball;
    if (!b || !G.balls.includes(b)) {
      g.ball = null;
      g.a += (-Math.PI / 2 + 0.3 * Math.sin(g.t * 0.8 + g.seed) - g.a) * (1 - Math.exp(-dt * 3));
      return;
    }
    g.in += dt;
    if (g.k.pz && G.focus) { if (!G.focus.ready) AK.Focus.charge(G, g.k); return; } // в головоломке наводит игрок
    g.a = -Math.PI / 2 + SWING * Math.sin(g.in * 1.55 + g.ph);
    if (g.in > AUTO || (G.demo && g.in > 1.1 && Math.random() < dt * 2)) shootBall(G, g);
  }
  Gear.MUZZLE = 48; Gear.SHOT_V = SHOT_V;
  // Выстрел прицелом головоломки (focus.js)
  Gear.launch = (G, b, angle) => {
    const g = G.gears.find(q => q.ball === b);
    g.a = angle;
    shootBall(G, g);
  };
  function shootBall(G, g) {
    const b = g.ball, c = Math.cos(g.a), s = Math.sin(g.a), v = api.speed() * SHOT_V, l = Gear.MUZZLE * g.q;
    g.ball = null; g.cool = g.k.pz ? 0.8 : COOL; g.recoil = 1;
    Object.assign(b, { grip: null, pass: { hand: g.k, t: 0.4 }, x: g.x + c * l, y: g.y + s * l, vx: c * v, vy: s * v, w: 0, pierce: SHOT, rise: false });
    api.sparks(b.x, b.y, 26, [0.6, 0.9, 1], 620, c, s, 0.5);
    api.sparks(b.x, b.y, 12, [1, 0.8, 0.4], 420, c, s, 0.8);
    for (let i = 0; i < 5; i++) api.puff(b.x + c * i * 9, b.y + s * i * 9, [0.7, 0.75, 0.82], rand(16, 28), rand(0.4, 0.8), 2);
    api.wave(b.x, b.y, 90);
    api.shake(6);
    api.sfx('cannonFire', api.pan(b.x));
  }
  Gear.loaded = G => G.gears?.find(g => g.type === 'cannon' && g.ball) || null;
  // Касание или пробел, пока мяч в стволе. true — выстрелила
  Gear.fire = G => {
    const g = Gear.loaded(G);
    if (!g || g.in < 0.2 || G.focus) return false;
    shootBall(G, g);
    return true;
  };

  // ---------- Что сообщает игра ----------
  // Мяч ударил неразбиваемую часть машины
  Gear.hit = (G, k, ball) => {
    const g = k.gear?.press || k.gear;
    if (MORE[g.type]) { MORE[g.type].hit(G, g, k, ball); return; }
    if (g.type === 'press') {
      if (k.pz) return; // поршень сейфа слушается только лампы
      if (ball && g.phase === 'heat' && !g.cool && g.bricks.some(q => q.alive) && G.state === 'play') g.kick = true;
    } else if (g.type === 'cannon' && ball && !g.ball && !g.cool && (k.pz || !(ball.pierce > 0)) && G.state === 'play') {
      ball.grip = { x: g.x, y: g.y, hide: true };
      ball.burn = ball.heat = ball.pierce = 0;
      Object.assign(g, { ball, in: 0, ph: Math.asin(clamp((g.a + Math.PI / 2) / SWING, -1, 1)) });
      api.sfx('cannonIn', api.pan(g.x));
      api.sparks(ball.x, ball.y, 12, [0.6, 0.9, 1], 260);
    }
  };
  // Разбиваемая машина ранена
  Gear.hurt = (G, k) => {
    const g = k.gear;
    if (g.type === 'lava') { for (let i = 0; i < 6; i++) drop(g, k.x + rand(-20, 20) * g.q, k.y + 30 * g.q, rand(-120, 120), rand(-60, 60)); if (!k.pz) g.pour = Math.max(g.pour, HIT); api.sfx('lava', api.pan(k.x)); }
  };
  // … и разбита
  Gear.destroyed = (G, k) => {
    const g = k.gear;
    if (g.type === 'lava') {
      g.pour = POUR;
      for (let i = 0; i < 16; i++) drop(g, k.x + rand(-36, 36) * g.q, k.y + rand(-14, 24) * g.q, rand(-150, 150), rand(-120, 40));
      api.boom(k.x, k.y, 0.9, 'forge'); api.shake(10);
      api.sfx('forgeBreak', api.pan(k.x));
    } else if (g.type === 'maker') {
      g.fall = printed(g).map(q => ({ k: q, t: 0.12 + Math.hypot(q.x - k.x, q.y - k.y) / 520 }));
      api.boom(k.x, k.y, 0.8); api.wave(k.x, k.y, 200); api.shake(8);
      api.sfx('makerDie', api.pan(k.x));
      if (!G.puzzle && G.goal === 1 + g.fall.length) api.finale();
    }
  };
  // Капли лавы, попавшие в столб водомёта (pump.js), стынут паром
  Gear.douse = (G, inside) => {
    for (const g of G.gears) for (const d of g.drops || []) if (!d.dead && inside(d)) {
      d.dead = true;
      if (Math.random() < 0.5) api.puff(d.x, d.y, STEAM, rand(16, 30), rand(0.5, 0.9), 2);
      api.sfx('steam', api.pan(d.x));
    }
  };
  // Рыбка или водомёт смыли корку с ракетки
  Gear.wash = G => {
    const p = G.paddle;
    if (!(p.crust > 0)) return;
    p.crust = Math.min(p.crust, 0.05);
    for (let i = 0; i < 5; i++) api.puff(p.x + rand(-p.hw, p.hw), p.y - 4, STEAM, rand(18, 30), rand(0.6, 1), 2);
    api.sfx('steam', api.pan(p.x));
    flakes(p);
  };
  function flakes(p) {
    for (let i = 0; i < 16; i++) api.crumb(p.x + rand(-p.hw - p.r, p.hw + p.r), p.y - p.r, [0.2, 0.13, 0.12]);
  }

  const STEP = { lava, press, maker, cannon };
  Gear.step = (G, dt) => {
    const p = G.paddle;
    if (p.crust > 0 && (p.crust -= dt) <= 0) { p.crust = 0; flakes(p); api.sfx('crumble', api.pan(p.x)); }
    if (G.stones.length) stones(G, dt);
    for (const a of G.arcs) a.t += dt;
    if (G.arcs.length) G.arcs = G.arcs.filter(a => a.t < 0.26);
    if (!G.gears.length) return;
    for (const g of G.gears) STEP[g.type](G, g, dt);
    AK.Fan.sweep(G, dt);
    for (const k of G.bricks) if (k.melt > 0) k.melt = Math.max(0, k.melt - dt * 0.25);
  };
  // Жизнь потеряна: ракетка начинает чистой
  Gear.fresh = G => { G.paddle.crust = 0; };
  // Насколько корка держит ракетку: 0…1
  Gear.grip = p => (p.crust > 0 ? U.smooth(Math.min(1, p.crust / 0.9)) : 0);
})(window.AK);
