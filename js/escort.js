'use strict';
// Свита боссов: в «Классике» и на кораблях босс приводит с собой кирпичи, и у каждого свой приём с ними. Бить их стоит не ради счёта —
// ими достаётся самому боссу:
//   змей     глотает кирпичи: растёт хвост и крепнет щит. Осталась взрывчатка — проглотит и её;
//   галеон   висит на нём порох: бочка рвётся прямо под бортом;
//   медуза   жемчуг под током: из разбитой жемчужины в медузу бьёт молния, а заодно и в соседнюю;
//   скат     стая скатиков: по одному пикируют на ракетку, сбитый на лету роняет золото;
//   феникс   льдины плывут под ним: иней с трёх разбитых — и он замерзает;
//   колосс   каменные глыбы: от мяча не бьются, а летят туда, куда их послали;
//   наутилус кегли у стен: задетый в глаз, он катится колесом и сам их сшибает;
//   Горгона  зеркала: её взгляд от них отражается, и каменеет она сама;
//   удильщик фонарики: разбитый вспыхивает, темнота отступает, и удильщик слепнет;
//   солнце   созвездие: зажжены все звёзды — они бьют по солнцу.
// Бой идёт в три акта — по трети жизни, и перескочить через акт нельзя: босс успевает показать всё, что умеет. Акт
// начинается с рёва: старая свита рассыпается, прилетает новая, и вокруг сердца встаёт щит, который она держит. Щит
// убывает от каждого разбитого кирпича свиты и от каждого удара в сердце, а главный приём босса, обёрнутый против него
// самого, сбивает щит целиком. Щит лопнул — босс оглушён (bs.daze в boss.js), и до конца акта сердце открыто.
// Последнюю единицу жизни отнимает только удар в сердце, никакой приём не добивает.
// Кирпичей боссу хватает на весь бой: с новым актом он собирает своё тело заново (boss.js regrow). А если разбить тело
// раньше, чем кончится акт, щит лопается, и голому сердцу хватит одного удара — гоняться за ним подолгу не приходится.
// Кирпичи свиты — обычные кирпичи поля с k.esc; место им каждый шаг задаёт приём, и они уступают боссу дорогу.
// Как это выглядит — escort-draw.js.
(function (AK) {
  const { U, P, Water: Wt } = AK;
  const { TAU, clamp, lerp } = U;
  const L = 16, RX = 704, T = 72, CX = 360;
  const rand = (a, b) => a + Math.random() * (b - a);
  const turn = a => a - TAU * Math.round(a / TAU);

  const ACTS = 3, GATES = [2 / 3, 1 / 3, 0];   // на какой доле жизни кончается акт
  const PACE = [0.85, 0.7, 0.8];               // во сколько раз чаще обычного босс стреляет и пикирует; в третьем он ещё и в ярости
  const FIRST = 1, NEXT = 8;                   // с: свита приходит после рёва; новая — после того, как разбита вся
  const IN = 0.9, DAZE = 2.4;                  // с: летит на место; босс оглушён, когда лопнул щит
  const OPEN = 1.6, FLINCH = 1.3;              // с: оглушён в начале «Добивай!»; от каждого кирпича свиты под конец боя
  const FEW = 2, LATE = 9;                     // столько осталось от свиты и столько с она уже здесь — мяч помогает добить остатки
  const SHOW = 5;                              // с: столько свиту должно быть видно, прежде чем щит лопнет от одних ударов в сердце
  const ALL = 99;                              // щит — целиком
  const BARE = 0.08;                           // осталась такая доля тела — сердце голое
  const EASY = 8;                              // первые два босса — для тех, кто ещё учится
  // Со свитой босс живучее — во столько раз (мерили роботами, tools/fun.cjs)
  const TOUGH = { serpent: 1.2, galleon: 4.6, jelly: 1.6, manta: 1.35, phoenix: 1.25, colossus: 1.9, nautilus: 1.4, gorgon: 1.8, angler: 1.1, sun: 1 };
  const PUSH = 170, FASTEST = 520;         // как сильно босс расталкивает свиту; px/s

  const Escort = AK.Escort = { on: true, ACTS };
  let api = null;
  Escort.init = a => { api = a; };
  const surf = x => (Wt.on ? Wt.shoreAt(x) : 900);
  const solid = k => k.alive && !k.ghost;

  Escort.start = G => {
    const bs = G.boss;
    G.escort = null;
    if (!bs || !KIND[bs.kind] || !Escort.on || !(G.sea || G.mine) || G.demo) return;
    G.bricks = G.bricks.slice(); // список частей босса — его собственный
    const c = bs.core, m = TOUGH[bs.kind];
    if (bs.worth) bs.bar *= Math.round(c.maxHp * m) / c.maxHp;
    c.hp = c.maxHp = bs.coreHp = Math.round(c.maxHp * m);
    bs.tough = m; bs.final = false;
    G.escort = { kind: bs.kind, list: [], fx: [], soon: [], wave: 0, age: 0, called: false, wait: FIRST, t: 0, s: G.big ? 1.25 : 1, lucky: false,
      act: 0, leave: 0, shield: { on: false, hp: 0, max: 1, f: 0, hit: 0, a: 0 }, tricks: 0 };
    bs.marks = (KIND[bs.kind].gates || GATES).filter(v => v > 0);
  };

  // ---------- Акты и щит ----------
  const gateOf = e => (KIND[e.kind].gates || GATES)[e.act - 1];
  function act(G, e) {
    const bs = G.boss, c = bs.core, s = e.shield;
    e.act++;
    const last = e.act >= ACTS, gate = gateOf(e);
    bs.final = last; bs.ward = true;
    if (bs.worth) bs.hold = bs.frac(); // пока щит стоит, жизнь на шкале не убывает, хотя тело и рушится
    bs.low = bs.worth ? gate : 0; bs.least = bs.worth ? 0 : Math.ceil(c.maxHp * gate - 1e-6);
    bs.pace = PACE[e.act - 1] * (KIND[e.kind].pace || 1); bs.wild = e.act - 1; bs.daze = 0; bs.bait = null;
    e.meals = e.seen = 0;
    s.on = true; s.hp = s.max = Math.ceil(KIND[e.kind].shield * (bs.weak ? 0.5 : 1)); s.hit = 1; s.t = 0;
    e.leave = 0.01; e.wait = FIRST; e.lucky = false; e.soon.length = 0; e.brag = false; e.bare = false;
    if (e.act === 1) return;
    e.taught = true;
    bs.regrow(1 + (G.level <= EASY ? 0.7 : 0.3) * Math.min(0, AK.Flow.skill)); // новичку достаётся босс потоньше
    bs.cool = KIND[e.kind].rest || 1.4; if (bs.gazeT) bs.gazeT = 0; bs.charging = false; bs.charge = 0; bs.diveIn = Math.min(bs.diveIn, 4.5); bs.recoil = 1;
    api.sfx('bossRoar', api.pan(c.x)); api.shake(10); api.wave(c.x, c.y, 300); G.flash = Math.max(G.flash, 0.12);
    if (last) AK.UI.banner(AK.T('THE LAST SHIELD!'), AK.T('Break it and finish the boss'), 2.4);
    else AK.UI.banner(AK.T('A NEW SHIELD!'), AK.T('Its guards hold it: break them'), 2.4);
  }
  // Щиту досталось n делений; true — лопнул
  function crack(G, e, n) {
    const bs = G.boss, c = bs.core, s = e.shield;
    if (!s.on) return false;
    s.hp = Math.max(!e.bare && bs.unshown?.() ? 1 : 0, s.hp - n); s.hit = 1; // последнее деление держится, пока босс не покажет все приёмы
    if (s.hp > 0) return false;
    s.on = false; bs.ward = false;
    if (bs.worth) { bs.regrace(); bs.hold = null; }
    api.sfx('glass', 700, api.pan(c.x)); api.shake(8); api.wave(c.x, c.y, 200);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, r = c.rad + 20; api.sparks(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, 3, [0.55, 0.85, 1], 320); }
    G.score += 200; api.popup(c.x, 200, 1, [0.6, 0.88, 1], c.y - 44);
    daze(G, DAZE);
    if (e.act === 1) AK.UI.banner(AK.T('THE SHIELD IS DOWN!'), AK.T('It is dazed: strike the heart'), 2.2);
    return true;
  }
  // Сколько тела у босса ещё цело, доля
  function body(bs) {
    let n = 0, all = 0;
    for (const k of bs.parts) if (k !== bs.core && k.kind !== 'steel') { all++; if (k.alive) n++; }
    return all ? n / all : 1;
  }
  // Тело разбито: щита больше нет, босс оглушён, и следующий удар в сердце кончает акт, а в последнем — и бой
  function bare(G, e) {
    const bs = G.boss, c = bs.core;
    e.bare = true;
    if (e.shield.on) crack(G, e, ALL); else daze(G, DAZE);
    api.wave(c.x, c.y, 220); api.sfx('bossHurt', api.pan(c.x));
    if (e.act < ACTS) AK.UI.banner(AK.T('THE HEART IS BARE!'), AK.T('One strike is enough'), 2.2); // в последнем — «Добивай!» (boss.js)
  }
  // Удар по сердцу силой dmg: сколько до него дойдёт (game.js damageBrick, explode)
  Escort.ward = (G, k, dmg, x, y) => {
    const e = G.escort, bs = G.boss;
    if (!e || !bs.born || bs.void || bs.dying || !e.act) return dmg;
    if (e.shield.on) {
      if (bs.poke) bs.poke();
      api.sparks(x, y, 7, [0.55, 0.85, 1], 260); api.sfx('glint', api.pan(x));
      if (!e.taught && e.t - (e.toldAt ?? e.t) > 3) { e.taught = true; AK.UI.banner(AK.T('A SHIELD!'), AK.T('Its guards hold it: break them'), 2.4); }
      if (e.seen >= SHOW || (e.seen > 0 && e.shield.hp > 1)) crack(G, e, 1); else e.shield.hit = 1;
      return 0;
    }
    const least = Math.max(bs.least, gateOf(e) > 0 ? 1 : 0);
    if (e.bare && bs.worth && least) bs.drop(gateOf(e)); else if (e.bare) return k.hp - least;
    return Math.max(0, Math.min(dmg, k.hp - least));
  };
  // Добьёт ли сердце любой удар: и замедление последнего удара (game.js ahead) должно это знать
  Escort.last1 = G => !!G.escort?.bare && G.escort.act >= ACTS && !G.escort.shield.on;

  // Кирпич свиты: o.x, o.y — его место, o.x0, o.y0 — откуда прилетит
  function make(G, e, o) {
    const i = e.list.length, x0 = o.x0 ?? (o.x < CX ? -50 : 770), y0 = o.y0 ?? o.y - 60;
    const k = api.makeBrick({ local: o.local || P.ngon(20, o.circle), circle: o.circle || 0, x: x0, y: y0, kind: o.kind || 'normal', hp: 1,
      color: o.color, note: 4 + (i % 8), bevel: o.bevel, motion: { type: 'boss' } });
    Object.assign(k, { base: k.color, ghost: true, show: 0, ux: 0, uy: 0, tx: o.x, ty: o.y, ta: 0, esc: Object.assign({ i, x: o.x, y: o.y, x0, y0, t: -0.08 * i, here: false }, o.more) });
    G.bricks.push(k); e.list.push(k);
    return k;
  }

  // Урон боссу от приёма — у него самого он не смертелен. Под щитом достаётся щиту. У кого жизнь общая на всё тело,
  // рушатся кирпичи возле (x, y)
  Escort.wound = (G, n, x, y) => {
    const bs = G.boss, c = bs.core, e = G.escort;
    if (!bs.born || bs.dying || bs.void || !c.alive) return;
    if (e?.shield.on) { crack(G, e, n); return; }
    if (!bs.worth) { const to = Math.max(1, bs.least, c.hp - n); if (to < c.hp) { c.hp = to; if (bs.eased) bs.eased(); } } else {
      const near = bs.parts.filter(k => solid(k) && k !== c && k.kind !== 'steel').sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      for (const k of near.slice(0, n)) hurt(G, k, 2, (k.x - x) * 3, (k.y - y) * 3);
      api.sfx('bossHurt', api.pan(c.x));
    }
    bs.hurt = 1;
    for (const k of bs.parts) if (k.alive) k.flash = Math.max(k.flash, 0.4);
  };
  function hurt(G, k, dmg, vx, vy) {
    const bs = G.boss;
    if (k === bs.core) Escort.wound(G, 1, k.x, k.y);
    else if (k.kind !== 'steel' && bs.spare(k, dmg)) api.hurt(k, dmg, k.x, k.y, vx, vy);
    else k.flash = 1;
  }
  // Главный приём босса обернулся против него: щит — вдребезги, а если щита уже нет, достаётся сердцу
  function trick(G, e, n, s, x, y) {
    e.tricks++;
    if (e.shield.on) crack(G, e, ALL); else Escort.wound(G, n, x, y);
    daze(G, s);
  }
  // Кто охотится (hunt.js), тот сперва закончит начатое, а оглушение отбудет потом
  const daze = (G, s) => { const bs = G.boss; if (!bs.dying && !bs.stoic?.(s)) { bs.daze = Math.max(bs.daze, s); bs.diving = false; } };
  const ray = (e, x0, y0, x1, y1, col, max = 0.45, w = 5) => { e.fx.push({ ray: true, x0, y0, x1, y1, col, t: 0, max, w }); };
  const later = (e, t, f) => { e.soon.push({ t, f }); };

  // ---------- Движение ----------
  function place(k, x, y, a, dt) {
    k.vx = clamp((x - k.x) / dt, -900, 900); k.vy = clamp((y - k.y) / dt, -900, 900); k.w = clamp(turn(a - k.ang) / dt, -9, 9);
    k.x = x; k.y = y; k.ang = a; k.dirty = true;
  }
  // Плывёт к своему месту (tx, ty) на пружине; от босса и соседей держится поодаль, если не near
  function glide(G, k, dt, near, K = 26) {
    const bs = G.boss, e = G.escort, C = 2 * Math.sqrt(K);
    let ax = (k.tx - k.x) * K - k.ux * C, ay = (k.ty - k.y) * K - k.uy * C;
    const away = (q, gap, f) => {
      const dx = k.x - q.x, dy = k.y - q.y, r = k.rad + q.rad + gap;
      if (Math.abs(dx) > r || Math.abs(dy) > r) return;
      const d = Math.hypot(dx, dy) || 1, w = r - d;
      if (w > 0) { ax += (dx / d) * w * f; ay += (dy / d) * w * f; }
    };
    if (!near) for (const q of bs.parts) if (q.alive && q.show > 0.5) away(q, 6, PUSH);
    for (const q of e.list) if (q !== k && solid(q)) away(q, 2, 90);
    const a = Math.hypot(ax, ay), m = a > 5000 ? 5000 / a : 1;
    k.ux += ax * m * dt; k.uy += ay * m * dt;
    const v = Math.hypot(k.ux, k.uy);
    if (v > FASTEST) { k.ux *= FASTEST / v; k.uy *= FASTEST / v; }
    const lo = L + k.rad + 1, hi = RX - k.rad - 1, x = clamp(k.x + k.ux * dt, lo, hi), y = clamp(k.y + k.uy * dt, T + k.rad + 1, G.paddle.y - 130);
    if (x === lo || x === hi) k.ux = 0;
    place(k, x, y, k.ang + clamp(turn(k.ta - k.ang), -6 * dt, 6 * dt), dt);
  }
  const free = (G, k) => !G.balls.some(b => !b.stuck && Math.hypot(b.x - k.x, b.y - k.y) < b.r + k.rad);
  function arrive(G, k, dt) {
    const q = k.esc;
    q.t += dt;
    const u = clamp(q.t / IN, 0, 1), f = 1 - (1 - u) ** 3;
    k.show = u > 0 ? 0.3 + 0.7 * f : 0;
    place(k, lerp(q.x0, k.tx, f), lerp(q.y0, k.ty, f), k.ta + (1 - f) * 4, dt);
    if (u >= 1 && free(G, k)) { q.here = true; k.ghost = false; k.show = 1; k.ux = k.uy = 0; api.sparks(k.x, k.y, 6, k.color, 160); }
  }

  // ---------- Ход боя ----------
  Escort.step = (G, dt) => {
    const e = G.escort;
    if (!e) return;
    const bs = G.boss, kind = KIND[e.kind], play = G.state === 'play';
    e.t += dt;
    for (const q of e.fx) q.t += dt;
    e.fx = e.fx.filter(q => q.t < q.max);
    if (bs.dying) { // хозяин повержен — рассыпается и свита
      bs.daze = 0; e.soon.length = 0;
      e.shield.on = false; e.shield.f *= Math.exp(-dt * 8);
      crumble(e, dt);
      if (kind.fade) kind.fade(G, e, dt);
      return;
    }
    if (!bs.born) return;
    const s = e.shield;
    s.hit = Math.max(0, s.hit - dt * 3); s.a += dt; s.f += ((s.on ? 1 : 0) - s.f) * (1 - Math.exp(-dt * (s.on ? 5 : 14)));
    if (play && !bs.void && !e.leave && e.act < ACTS && (!e.act || (kind.gates && e.act === 2 ? bs.reborn : bs.worth ? bs.frac() <= gateOf(e) + 1e-6 : bs.core.hp <= bs.least))) act(G, e);
    if (play && !bs.void && e.act && !e.bare && body(bs) <= BARE) bare(G, e);
    if (e.leave) { // старая свита рассыпается от рёва
      if (e.list.length) { crumble(e, dt); if (kind.fade) kind.fade(G, e, dt); } else e.leave = 0;
    }
    for (const q of e.soon) if ((q.t -= dt) <= 0) q.f();
    e.soon = e.soon.filter(q => q.t > 0);
    if (bs.called && !e.called) { e.called = true; daze(G, OPEN); e.wait = Math.min(e.wait, 1); } // «Добивай!»: вот удобный случай
    if (!e.list.length && !e.leave && play && !bs.void && !bs.daze && (e.wait -= dt) <= 0) {
      e.wave++; e.lucky = false;
      kind.make(G, e);
      api.sfx('whoosh', 0, true);
      if (e.wave === 1) { e.toldAt = e.t; AK.UI.banner(...kind.title(), 3); }
    }
    for (const k of e.list) if (k.alive) { kind.place(G, e, k, dt); if (!k.esc.here) arrive(G, k, dt); }
    if (e.leave) return;
    if (kind.step) kind.step(G, e, dt, play);
    const n = e.list.length;
    e.list = e.list.filter(k => k.alive);
    e.age = e.list.length ? e.age + dt : 0;
    if (e.list.some(solid)) e.seen += dt;
    if (n && !e.list.length) { e.wait = s.on ? 1.2 : e.called ? 3 : kind.next || NEXT; if (e.lucky) broken(G, e, kind); }
  };
  // Кирпичи свиты рассыпаются один за другим
  function crumble(e, dt) {
    if ((e.end = (e.end || 0) + dt) < 0.06 || !e.list.length) return;
    e.end = 0;
    const k = e.list.shift();
    if (!k.alive) return;
    k.esc = null;
    if (k.ghost) k.alive = false; else { if (k.kind === 'explosive') k.kind = 'normal'; api.destroy(k, rand(-200, 200), rand(-200, 60), 500, e.list.length % 3 > 0); }
  }
  // Вся свита разбита игроком
  function broken(G, e, kind) {
    const c = G.boss.core;
    if (kind.last && kind.last(G, e)) return;
    prize(G);
    if (e.shield.on) crack(G, e, ALL); else daze(G, DAZE);
    api.wave(c.x, c.y, 220);
  }
  function prize(G) {
    const c = G.boss.core;
    G.score += 400; api.popup(c.x, 400, 1, [1, 0.85, 0.4], c.y - 40);
    api.sfx('jackpot', api.pan(c.x)); api.shake(8);
    api.gold(c.x, c.y, 3);
  }

  // Кирпич свиты погиб — от чего угодно (game.js destroyBrick)
  Escort.fell = (G, k) => {
    const e = G.escort, q = k.esc;
    if (!e || !q) return;
    if (!q.crash) e.lucky = true; // не сам пропал, а сбит
    const f = KIND[e.kind].fell;
    if (f) f(G, e, k, q);
    if (!q.crash || e.kind === 'nautilus') crack(G, e, 1); // сбитые самим наутилусом кегли — тоже удача игрока
    if (e.called && !q.crash) daze(G, FLINCH); // под конец боя босса сбивает с толку каждый кирпич свиты
  };
  // Остатки свиты: мяч к ним немного доворачивает (game.js seek), чтобы бой не застревал на последнем кирпиче
  Escort.last = (G, b) => {
    const e = G.escort;
    if (!e || (e.list.length > FEW && !e.shield.on) || e.age < LATE) return null;
    let best = null, m = 1e9;
    for (const k of e.list) if (solid(k)) { const d = Math.hypot(k.x - b.x, k.y - b.y); if (d < m) { m = d; best = k; } }
    return best;
  };
  // Удар по кирпичу свиты: true — он принял его по-своему и цел
  Escort.hit = (G, k, vx, vy) => { const f = G.escort && k.esc && KIND[G.escort.kind].hit; return f ? f(G, G.escort, k, k.esc, vx, vy) : false; };

  const oct = (w, h, c) => [-w + c, -h, w - c, -h, w, 0, w - c, h, -w + c, h, -w, 0];
  const mirrored = (x, side) => (side ? 720 - x : x);
  const sway = (e, k, ax, ay) => { const q = k.esc, m = 0.6 + 0.4 * e.act; ax *= m; ay *= m; k.tx = q.x + ax * Math.sin(e.t * 0.9 + q.i * 1.7); k.ty = q.y + ay * Math.sin(e.t * 1.2 + q.i * 2.3); };
  // Кто из кирпичей босса ближе всех к точке
  const nearest = (G, x, y, ok = () => true) => { let best = null, m = 1e9; for (const k of G.boss.parts) if (solid(k) && ok(k)) { const d = Math.hypot(k.x - x, k.y - y); if (d < m) { m = d; best = k; } } return best; };

  // ---------- Змей ----------
  const HUNGRY = [4.5, 3.6, 2.8], GULP = 12; // с: раз во сколько ест — по актам; звеньев в секунду: ком в животе
  // ---------- Скатики ----------
  const PEEL = [3.1, 2.5, 1.9], SWOOP = 265; // с: раз во сколько пикирует один из них — по актам; px/s
  // ---------- Глыбы ----------
  const FLING = 720, HOVER = 2.2; // px/s; с: не долетела — вернётся на место
  // ---------- Иней ----------
  const COLD = 3, FROZEN = 3.6;
  // ---------- Зеркала ----------
  const HEAT = 0.4, STONE = 3.8; // с взгляда на зеркале; с каменной Горгоны
  const GLARE = 4;               // с света от фонарика

  const KIND = Escort.KIND = {
    serpent: {
      shield: 7,
      title: () => [AK.T('IT IS HUNGRY!'), AK.T('It eats bricks and grows. Leave it a bomb')],
      make(G, e) {
        for (const side of [0, 1]) [[54, 205], [112, 246], [54, 290], [112, 334]].forEach(([x, y], j) => {
          const bomb = j === 1 + side;
          make(G, e, { x: mirrored(x, side), y, local: P.ngon(6, 20 * e.s), kind: bomb ? 'explosive' : 'normal', color: bomb ? [1, 0.5, 0.15] : U.hsl(0.07 + 0.02 * j, 0.75, 0.52) });
        });
        for (const i of [-1, 0, 1]) make(G, e, { x: CX + i * 118, y: 596 - 22 * Math.abs(i), x0: CX + i * 118, y0: surf(CX) + 50, local: P.ngon(6, 20 * e.s), color: U.hsl(0.1 + 0.03 * i, 0.75, 0.52) });
        e.eat = 1; // первым делом показывает, что голоден
      },
      place(G, e, k, dt) { sway(e, k, 5, 7); if (k.esc.here) glide(G, k, dt, G.boss.bait === k); },
      step(G, e, dt, play) {
        const bs = G.boss, h = bs.core, b = e.belly;
        if (b) { // ком идёт по телу; взрывчатка доходит до середины
          const segs = bs.segs.filter(k => k.alive), end = b.bomb ? Math.min(4, segs.length / 2) : segs.length;
          b.pos += GULP * dt;
          segs.forEach((k, i) => { k.show = 1 + 0.45 * Math.exp(-((i - b.pos) ** 2)); });
          if (b.pos < end + 0.5) return;
          for (const k of bs.segs) k.show = 1;
          e.belly = null; e.eat = HUNGRY[e.act - 1];
          const at = segs[Math.min(segs.length - 1, Math.round(end))] || h;
          if (b.bomb) {
            api.explode(at.x, at.y);
            trick(G, e, 2, DAZE + 0.6, at.x, at.y);
            G.score += 500; api.popup(at.x, 500, 1, [1, 0.7, 0.3], at.y - 30);
            AK.UI.banner(AK.T('INDIGESTION!'), AK.T('It swallowed the bomb'), 2.2);
          } else {
            if (e.shield.on && e.shield.hp < e.shield.max) { e.shield.hp++; e.shield.hit = 0.7; } // наелся — и щит крепче
            const lost = bs.segs.find(k => !k.alive);
            if (lost) { lost.m.d = undefined; bs.api.revive(lost); const l = segs[segs.length - 1] || h; api.sparks(l.x, l.y, 14, [1, 0.6, 0.2], 260); api.sfx('heal', api.pan(l.x)); }
          }
          return;
        }
        if (bs.bait) {
          const k = bs.bait, mx = h.x + Math.cos(h.ang) * 30, my = h.y + Math.sin(h.ang) * 30;
          e.chase += dt;
          if (!k.alive || !play || e.chase > 5 || bs.dive > 0.35 || bs.daze > 0) { bs.bait = null; e.eat = 2.5; return; }
          if (Math.hypot(k.x - mx, k.y - my) > k.rad + 14) return;
          k.alive = false; bs.bait = null;
          e.belly = { pos: -1, bomb: k.kind === 'explosive' }; e.meals++;
          api.sfx('chomp', api.pan(k.x)); api.sfx('gulp', api.pan(k.x));
          api.sparks(k.x, k.y, 12, k.color, 240);
          return;
        }
        if (!play || bs.daze > 0 || bs.diving || (e.eat -= dt) > 0) return;
        // ближайший; но сперва съедает пару обычных, а взрывной — потом
        let best = null, m = 1e9;
        for (const k of e.list) if (solid(k)) { const d = Math.hypot(k.x - h.x, k.y - h.y) + (e.meals < 2 && k.kind === 'explosive' ? 2000 : 0); if (d < m) { m = d; best = k; } }
        if (best) { bs.bait = best; e.chase = 0; bs.diveIn = Math.max(bs.diveIn, 3); }
      },
    },

    galleon: {
      next: 4, shield: 5,
      title: () => [AK.T('POWDER KEGS!'), AK.T('Hit a keg: it blows up right under the ship')],
      make(G, e) {
        const s = e.s;
        [-116, -70, -24, 24, 70, 116].forEach((u, i) => make(G, e, { x: CX + u, y: 480, x0: CX + u * 2, y0: -60, kind: 'explosive', color: [1, 0.5, 0.15], local: oct(17 * s, 15 * s, 5 * s), more: { u, len: i % 2 ? 40 : 92 } }));
      },
      place(G, e, k, dt) {
        const bs = G.boss, q = k.esc, [ax, ay] = bs.hang(q.u, q.at || (q.at = [0, 0])), len = (q.len + k.rad) * (1 - 0.45 * bs.dive);
        k.tx = ax; k.ty = ay + len;
        if (!q.here) return;
        // маятник на верёвке
        k.uy += 900 * dt; k.ux *= 1 - 0.7 * dt; k.uy *= 1 - 0.7 * dt;
        let x = k.x + k.ux * dt, y = k.y + k.uy * dt;
        const dx = x - ax, dy = y - ay, d = Math.hypot(dx, dy) || 1;
        if (d > len) { x = ax + (dx / d) * len; y = ay + (dy / d) * len; k.ux = clamp((x - k.x) / dt, -FASTEST, FASTEST); k.uy = clamp((y - k.y) / dt, -FASTEST, FASTEST); }
        x = clamp(x, L + k.rad, RX - k.rad);
        place(k, x, y, Math.atan2(ax - x, y - ay) * 0.8, dt);
      },
      // взрыв (game.js explode) достаёт недалеко, а верёвки длинные — поэтому ближайшую доску вышибает всегда; у призрака
      // досок нет, зато открыто сердце
      fell(G, e, k) {
        const { x, y } = k;
        later(e, G.FUSE_LIVE + 0.04, () => {
          const bs = G.boss, c = bs.core, o = nearest(G, x, y, b => b !== c && b.kind !== 'steel');
          if (o && Math.hypot(o.x - x, o.y - y) < 190) hurt(G, o, 2, (o.x - x) * 2, (o.y - y) * 2);
          else if (solid(c) && Math.hypot(c.x - x, c.y - y) < 190) Escort.wound(G, 1, c.x, c.y);
          bs.recoil = 1;
        });
      },
    },

    jelly: {
      shield: 8,
      title: () => [AK.T('ELECTRIC PEARLS!'), AK.T('Break a pearl and lightning strikes the jellyfish')],
      make(G, e) {
        for (const side of [0, 1]) for (let i = 0; i < 5; i++) {
          const [x, y] = Escort.garland(side, (i + 0.8) / 5.6);
          make(G, e, { x, y, circle: 15 * e.s, color: U.hsl(0.52 + 0.09 * i, 0.4, 0.8), more: { side, u: (i + 0.8) / 5.6 } });
        }
      },
      place(G, e, k, dt) { sway(e, k, 6, 4); if (k.esc.here) glide(G, k, dt, false, 34); },
      fell(G, e, k, q) {
        const bs = G.boss, aim = Math.random() < 0.35 ? bs.core : null, near = aim && solid(aim) ? aim : nearest(G, k.x, k.y);
        if (near) {
          AK.Bumper.arc(G, k.x, k.y, near.x, near.y, [0.55, 0.9, 1]);
          hurt(G, near, 2, (near.x - k.x) * 2, (near.y - k.y) * 2);
          api.sparks(near.x, near.y, 12, [0.6, 0.9, 1], 340);
        }
        api.sfx('volt', api.pan(k.x), 2);
        if (q.shocked) return;
        let next = null, m = 150;
        for (const o of e.list) if (solid(o) && o !== k && o.esc.side === q.side) { const d = Math.hypot(o.x - k.x, o.y - k.y); if (d < m) { m = d; next = o; } }
        if (next) { next.esc.shocked = true; AK.Bumper.arc(G, k.x, k.y, next.x, next.y, [1, 0.75, 1]); later(e, 0.16, () => { if (next.alive) api.hurt(next, 1, next.x, next.y, (next.x - k.x) * 2, (next.y - k.y) * 2); }); }
      },
    },

    manta: {
      shield: 6,
      title: () => [AK.T('HERE COMES THE FLOCK!'), AK.T('Little rays dive at the paddle. Knock them down')],
      make(G, e) {
        for (let i = 0; i < 7; i++) { // клином: вожак посередине, остальные — по сторонам и выше
          const s = i % 2 ? 1 : -1, r = Math.ceil(i / 2), x = CX + s * r * 74 * (e.s > 1 ? 1.12 : 1), y = 190 - r * 14;
          make(G, e, { x, y, x0: x, y0: 10, color: U.hsl(0.72 + 0.03 * r, 0.65, 0.6), local: [0, 17, -11, 9, -25, -3, 0, -15, 25, -3, 11, 9].map(v => v * e.s), more: { swoop: 0 } });
        }
        e.peel = 0.8;
      },
      place(G, e, k, dt) {
        const q = k.esc, p = G.paddle;
        if (q.swoop) { swoop(G, e, k, q, p, dt); return; }
        k.tx = q.x + 26 * Math.sin(e.t * 0.7); k.ty = q.y + 7 * Math.sin(e.t * 2.1 - Math.abs(q.x - CX) * 0.012); k.ta = 0.16 * Math.cos(e.t * 0.7);
        if (q.here) glide(G, k, dt, false);
      },
      step(G, e, dt, play) {
        if (!play || G.boss.daze > 0 || (e.peel -= dt) > 0) return;
        const all = e.list.filter(k => solid(k) && !k.esc.swoop), k = all[(Math.random() * all.length) | 0];
        e.peel = PEEL[e.act - 1] * (e.list.length < 4 ? 0.75 : 1);
        if (!k) return;
        k.esc.swoop = 1; k.esc.side = k.x < CX ? 0 : 1; k.esc.a = Math.PI / 2; k.esc.sp = Math.hypot(k.ux, k.uy);
        api.sfx('mobOut', api.pan(k.x), 'jelly');
      },
      fell(G, e, k, q) { if (q.swoop && !q.crash) { crack(G, e, 1); api.gold(k.x, k.y, 2); G.score += 100; api.popup(k.x, 100, 1, k.color, k.y); } },
    },

    phoenix: {
      shield: 8, gates: [0.5, 0, 0], // первая жизнь — два акта, третий — после яйца
      title: () => [AK.T('ICE!'), AK.T('Three ice floes freeze the phoenix')],
      make(G, e) {
        for (let i = 0; i < 9; i++) {
          const n = 6 + (i % 2), v = [];
          for (let j = 0; j < n; j++) { const a = (j / n) * TAU, r = (i % 3 ? 21 : 25) * e.s * (0.86 + 0.14 * U.hash(i, j, 3)); v.push(Math.cos(a) * r * 1.15, Math.sin(a) * r * 0.9); }
          make(G, e, { x: 0, y: 560, x0: -60, y0: 560, kind: 'glass', color: U.hsl(0.52 + 0.02 * (i % 3), 0.55, 0.78), local: P.centered(v), more: { at: i / 9 } });
        }
        e.cold = 0;
      },
      // льдины плывут цепочкой слева направо; у края поля уходят и появляются с другой стороны
      place(G, e, k, dt) {
        const q = k.esc, W = 760;
        q.at += (36 / W) * dt;
        if (q.at >= 1) { q.at -= 1; q.jump = true; }
        const x = -20 + q.at * W, edge = clamp(Math.min(x - L, RX - x) / (k.rad * 1.2) - 0.2, 0, 1);
        k.tx = x; k.ty = q.y + 16 * Math.sin(e.t * 0.8 + q.i * 2.1); k.ta = 0.35 * Math.sin(e.t * 0.5 + q.i * 1.3);
        if (!q.here) return;
        if (q.jump) { q.jump = false; k.x = x; k.y = k.ty; k.ux = k.uy = 0; k.dirty = true; }
        k.show = edge; k.ghost = edge < 0.9;
        if (edge < 1) place(k, x, k.y + (k.ty - k.y) * Math.min(1, dt * 4), k.ang, dt); else glide(G, k, dt, false);
      },
      fell(G, e, k) {
        const c = G.boss.core;
        api.sfx('chime', api.pan(k.x));
        e.fx.push({ frost: true, x0: k.x, y0: k.y, x1: c.x, y1: c.y, to: c, t: 0, max: 0.6, bend: rand(-90, 90) });
        later(e, 0.55, () => freeze(G, e));
      },
      step(G, e, dt) {
        const bs = G.boss;
        if (e.iced && bs.daze <= 0) { e.iced = false; api.sfx('glass', 400, api.pan(bs.core.x)); for (const k of bs.parts) if (solid(k) && Math.random() < 0.5) api.sparks(k.x, k.y, 3, [0.7, 0.95, 1], 240); }
        tone(bs, [0.62, 0.86, 1], e.iced ? 0.85 : 0.17 * (e.cold || 0), dt);
        if (e.iced && Math.random() < dt * 26) { const k = bs.parts[(Math.random() * bs.parts.length) | 0]; if (solid(k)) api.sparks(k.x, k.y, 1, [0.85, 0.97, 1], 60); }
      },
      last: () => true, // награда здесь — не за всю свиту, а за каждые три льдины
    },

    colossus: {
      shield: 6, next: 4,
      title: () => [AK.T('BOULDERS!'), AK.T('Hit a boulder and it flies at the colossus')],
      make(G, e) {
        for (let i = 0; i < 5; i++) {
          const v = [], n = 7;
          for (let j = 0; j < n; j++) { const a = (j / n) * TAU, r = 24 * e.s * (0.82 + 0.18 * U.hash(i, j, 7)); v.push(Math.cos(a) * r, Math.sin(a) * r); }
          const x = CX + (i - 2) * 112, y = 612 - Math.abs(i - 2) * 14;
          make(G, e, { x, y, x0: x, y0: surf(x) + 50, color: U.hsl(0.5 + 0.02 * i, 0.14, 0.5 + 0.03 * (i % 2)), local: P.centered(v), bevel: 6, more: { fly: 0 } });
        }
      },
      place(G, e, k, dt) {
        const q = k.esc;
        if (q.fly) { fling(G, e, k, q, dt); return; }
        sway(e, k, 9, 9); k.ta = 0.25 * Math.sin(e.t * 0.6 + q.i);
        if (q.here) glide(G, k, dt, false);
      },
      hit(G, e, k, q, vx, vy) { launch(G, k, q, vx, vy); return true; },
    },

    nautilus: {
      shield: 7,
      title: () => [AK.T('NINEPINS!'), AK.T('Hit the eye: it rolls into the pins and gets dizzy')],
      make(G, e) {
        for (const side of [0, 1]) [[44, 220], [44, 292], [44, 364], [90, 256], [90, 328]].forEach(([x, y], j) => make(G, e, { x: mirrored(x, side), y, color: j % 2 ? [0.95, 0.35, 0.3] : [0.96, 0.92, 0.84],
          local: [-6, -19, 6, -19, 10, 3, 8, 18, -8, 18, -10, 3].map(v => v * e.s), more: { side } }));
        G.boss.aimRoll = (x, y, vx) => { // катится туда, где ещё стоят
          const side = vx > 0 ? 1 : 0, l = e.list.filter(k => solid(k) && k.esc.side === side);
          if (!l.length) return null;
          const ty = l.reduce((s, k) => s + k.y, 0) / l.length + rand(-46, 46);
          return clamp((ty - y) / Math.max(0.25, Math.abs((side ? 640 : 80) - x) / Math.abs(vx)), -330, 330);
        };
      },
      place(G, e, k, dt) { sway(e, k, 2, 3); k.ta = 0.07 * Math.sin(e.t * 1.6 + k.esc.i); if (k.esc.here) glide(G, k, dt, G.boss.rolls()); },
      step(G, e, dt) {
        const bs = G.boss, on = bs.rolls();
        if (on) {
          if (!e.roll) e.roll = { n: 0, all: e.list.length };
          for (const k of e.list) {
            if (!solid(k) || !bs.parts.some(q => solid(q) && q.boss === 'shell' && Math.hypot(q.x - k.x, q.y - k.y) < q.rad * 0.8 + k.rad * 0.8)) continue;
            if (!e.roll.n++) e.tricks++;
            k.esc.crash = true; api.destroy(k, bs.roll[0] * 1.3, bs.roll[1] - 220, 700, false, { x: k.x - Math.sign(bs.roll[0]) * k.rad, y: k.y });
            api.sfx('bump', api.pan(k.x), 1 + (e.roll.n % 3)); api.shake(4);
            G.score += 100; api.popup(k.x, 100 * e.roll.n, e.roll.n, [1, 0.8, 0.4], k.y);
          }
        } else if (e.roll && bs.hid() < 0.6) { // докатился: чем больше кеглей сбил, тем сильнее кружится голова
          const { n, all } = e.roll;
          e.roll = null;
          if (!n) return;
          if (n >= Math.min(all, 5)) { AK.UI.banner(AK.T('STRIKE!'), AK.T('{0} pins at once', n), 2.2); prize(G); trick(G, e, 2, DAZE + 1, bs.core.x, bs.core.y); }
          else if (!e.shield.on) { daze(G, 1 + 0.3 * n); Escort.wound(G, 1, bs.core.x, bs.core.y); }
        }
      },
    },

    gorgon: {
      shield: 4, pace: 1.35, rest: 4, // взгляд — не раньше, чем зеркала на местах и видны
      title: () => [AK.T('MIRRORS!'), AK.T('Hide behind a mirror and she turns to stone')],
      make(G, e) {
        for (let i = 0; i < 4; i++) { const x = 108 + i * 168; make(G, e, { x, y: 628, x0: x, y0: surf(x) + 50, circle: 25 * e.s, color: [0.3, 0.42, 0.56], more: { heat: 0 } }); }
        G.boss.block = src => { // взгляд из src упирается в зеркало?
          const bs = G.boss, dx = bs.aimX - src.x, dy = bs.aimY - src.y, d = Math.hypot(dx, dy) || 1;
          let hit = null, m = 1e9;
          for (const k of e.list) {
            if (!solid(k)) continue;
            const u = ((k.x - src.x) * dx + (k.y - src.y) * dy) / d, v = Math.abs((k.x - src.x) * dy - (k.y - src.y) * dx) / d;
            if (u > 40 && u < d && v < k.rad * 0.9 && u < m) { m = u; hit = k; }
          }
          return hit;
        };
      },
      place(G, e, k, dt) { sway(e, k, 34, 8); if (k.esc.here) glide(G, k, dt, false); },
      step(G, e, dt) {
        const bs = G.boss, c = bs.core;
        for (const k of e.list) k.esc.heat = Math.max(0, k.esc.heat - dt * 0.7);
        if (bs.open > 0.5) for (const src of bs.eyes()) {
          const k = bs.block && bs.block(src); // зеркал ещё могло и не быть
          if (!k || (k.esc.heat += dt * 1.7) < HEAT) continue;
          ray(e, k.x, k.y, c.x, c.y, [0.45, 1, 0.6], 0.8, 8);
          k.esc.crash = true; api.destroy(k, 0, -160, 700, false, { x: k.x, y: k.y });
          bs.gazeT = 0; e.stone = true;
          trick(G, e, 3, STONE, k.x, k.y);
          G.score += 500; api.popup(k.x, 500, 1, [0.7, 1, 0.8], k.y - 30);
          api.sfx('petrify', api.pan(c.x)); api.shake(9); api.wave(c.x, c.y, 240);
          if (!e.proud) { e.proud = true; AK.UI.banner(AK.T('SHE TURNED TO STONE!'), AK.T('Her own gaze did it. Strike!'), 2.4); }
          break;
        }
        if (e.stone && bs.daze <= 0) { e.stone = false; api.sfx('crumble', api.pan(c.x)); for (const k of bs.parts) if (solid(k) && Math.random() < 0.4) api.crumb(k.x, k.y, [0.5, 0.5, 0.47]); }
        tone(bs, [0.86, 0.86, 0.82], e.stone ? 0.92 : 0, dt, 'stone');
      },
      fell(G, e, k, q) { // разбитое мячом зеркало бросает в неё луч
        if (q.crash) return;
        const o = nearest(G, k.x, k.y, b => b !== G.boss.core && b.kind !== 'steel');
        api.sfx('glint', api.pan(k.x));
        if (o) { ray(e, k.x, k.y, o.x, o.y, [0.85, 0.95, 1], 0.4, 6); hurt(G, o, 2, (o.x - k.x) * 2, (o.y - k.y) * 2); }
      },
    },

    angler: {
      shield: 5,
      title: () => [AK.T('LIGHTS!'), AK.T('Break a lamp: it lights up the dark and blinds the angler')],
      make(G, e) {
        [[56, 190], [664, 190], [70, 400], [650, 400], [210, 610], [510, 610]].forEach(([x, y]) => make(G, e, { x, y, circle: 16 * e.s, color: [1, 0.76, 0.36] }));
        e.glow = [];
      },
      place(G, e, k, dt) { sway(e, k, 16, 14); if (k.esc.here) glide(G, k, dt, false); },
      step(G, e, dt) { for (const q of e.glow || []) { q.t -= dt; q.y -= 7 * dt; } if (e.glow) e.glow = e.glow.filter(q => q.t > 0); G.boss.glare = Math.max(0, G.boss.glare - dt); },
      fade(G, e, dt) { this.step(G, e, dt); },
      fell(G, e, k) {
        const bs = G.boss;
        e.glow.push({ x: k.x, y: k.y, t: GLARE + 1.5 });
        bs.glare = Math.min(9, bs.glare + GLARE);
        if (!bs.lure()?.lamp(G, k)) { bs.charging = false; bs.charge = 0; bs.cool = Math.max(bs.cool, 1); } // начатый приём он доведёт, но слабее (hunt.js)
        daze(G, 0.9); G.flash = Math.max(G.flash, 0.1);
        api.wave(k.x, k.y, 200); api.sfx('ignite', api.pan(k.x));
      },
    },

    sun: {
      shield: 9, pace: 1.15,
      title: () => [AK.T('A CONSTELLATION!'), AK.T('Light every star and it strikes the sun')],
      make(G, e) {
        const [pts, order] = SKY[(e.wave - 1) % SKY.length];
        e.stars = pts.map(([x, y], i) => { const k = make(G, e, { x, y, x0: x, y0: -40 - 30 * i, color: [0.4, 0.58, 0.95], local: P.ngon(6, 17 * e.s) }); return { k, x, y, lit: 0, on: false }; });
        e.links = order; e.shine = 0;
      },
      place(G, e, k, dt) { sway(e, k, 4, 4); k.ta = 0.2 * Math.sin(e.t * 0.8 + k.esc.i); if (k.esc.here) glide(G, k, dt, false); },
      step(G, e, dt) {
        for (const s of e.stars || []) { if (s.k.alive) { s.x = s.k.x; s.y = s.k.y; } else s.on = true; s.lit += ((s.on ? 1 : 0) - s.lit) * (1 - Math.exp(-dt * 7)); }
        if (e.shine > 0 && (e.shine -= dt) <= 0) {
          const c = G.boss.core;
          for (const s of e.stars) ray(e, s.x, s.y, c.x, c.y, [0.5, 0.75, 1], 0.7, 4);
          e.stars = null;
          api.sfx('thunder', api.pan(c.x)); G.flash = Math.max(G.flash, 0.16);
          prize(G); trick(G, e, 2, DAZE + 0.6, c.x, c.y); api.wave(c.x, c.y, 260);
        }
      },
      fade(G, e) { e.stars = null; },
      fell(G, e, k) { api.sfx('chime', api.pan(k.x)); api.wave(k.x, k.y, 90); },
      last(G, e) { e.shine = 0.9; api.sfx('ring', 7, 0, true); return true; },
    },
  };

  // Созвездия: места звёзд и линии между ними. Солнце ходит посередине, звёзды — вокруг
  const SKY = [
    [[[58, 160], [96, 268], [58, 380], [120, 500], [600, 500], [662, 380], [624, 268], [662, 160]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]]],
    [[[60, 200], [60, 330], [110, 450], [230, 560], [360, 604], [490, 560], [610, 450], [660, 330]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]]],
    [[[70, 180], [650, 180], [90, 420], [630, 420], [200, 580], [520, 580]], [[0, 2], [2, 4], [4, 5], [5, 3], [3, 1], [2, 3]]],
  ];

  // Гирлянда медузы: от стены к потолку, провисая; u — доля пути
  Escort.garland = (side, u) => [mirrored(L + 236 * u, side), lerp(360, T, u) + 130 * u * (1 - u)];

  // ---------- Пике скатика ----------
  // Уходит к стене, оттуда заворачивает на ракетку; промахнулся — ныряет в воду и возвращается сверху
  function swoop(G, e, k, q, p, dt) {
    if (q.swoop === 3) { // под водой: появится над полем
      if ((q.wait -= dt) > 0) return;
      q.swoop = 0; q.here = false; q.t = 0; q.x0 = q.x; q.y0 = -30; k.x = q.x; k.y = -30; k.ang = 0; k.dirty = true;
      return;
    }
    const y1 = 420;
    if (q.swoop === 1 && k.y > y1 - 30) { q.swoop = 2; q.px = p.x; }
    const gx = q.swoop === 1 ? (q.side ? 640 : 80) : q.px, gy = q.swoop === 1 ? y1 : p.y + 90;
    if (q.swoop === 2 && k.y < p.y - 210) q.px += clamp(p.x - q.px, -140 * dt, 140 * dt);
    q.a += clamp(turn(Math.atan2(gy - k.y, gx - k.x) - q.a), -3.4 * dt, 3.4 * dt);
    q.sp += (SWOOP - q.sp) * (1 - Math.exp(-dt * 3));
    place(k, clamp(k.x + Math.cos(q.a) * q.sp * dt, L + k.rad * 0.8, RX - k.rad * 0.8), k.y + Math.sin(q.a) * q.sp * dt, q.a - Math.PI / 2 + 0.18 * Math.sin(e.t * 9), dt);
    if (G.state === 'play' && P.circleVsCapsule(k.x, k.y, k.rad * 0.6, p.x, p.y, p.hw, p.r)) {
      q.crash = true;
      api.stun({ x: k.x, y: p.y - p.r, kind: 'bolt', col: k.color });
      api.destroy(k, 0, -220, 500, false);
    } else if (k.y > surf(k.x) + 6) {
      if (Wt.on) Wt.splash(k.x, surf(k.x), 0.8, 20);
      api.sfx('splash', 0.5, api.pan(k.x));
      k.ghost = true; k.show = 0; q.swoop = 3; q.wait = 1.2;
    }
  }

  // ---------- Глыбы ----------
  // Глыбу послали: летит туда, куда ударили, но чуть доворачивает к лицу колосса
  function launch(G, k, q, vx, vy) {
    const c = G.boss.core, a = Math.atan2(vy, vx), to = Math.atan2(c.y - k.y, c.x - k.x), w = a + clamp(turn(to - a) * 0.6, -1, 1);
    q.fly = 0.001; q.bounce = 0; k.ux = Math.cos(w) * FLING; k.uy = Math.sin(w) * FLING;
    k.flash = 0.45;
    G.score += 20;
    api.sfx('bombKick', api.pan(k.x)); api.shake(4);
    api.dust(k.x, k.y, 46, k.color);
  }
  function fling(G, e, k, q, dt) {
    const bs = G.boss;
    q.fly += dt;
    let x = k.x + k.ux * dt, y = k.y + k.uy * dt;
    const r = k.rad;
    if ((x < L + r && k.ux < 0) || (x > RX - r && k.ux > 0)) { k.ux *= -0.8; q.bounce++; x = clamp(x, L + r, RX - r); api.sfx('slam', api.pan(x)); }
    if (y < T + r && k.uy < 0) { k.uy *= -0.6; q.bounce++; y = T + r; }
    place(k, x, y, k.ang + 5 * dt * Math.sign(k.ux || 1), dt);
    if (Math.random() < dt * 40) api.crumb(k.x, k.y, k.color);
    for (const o of e.list) if (o !== k && solid(o) && !o.esc.fly && Math.hypot(o.x - x, o.y - y) < o.rad + r - 6) { launch(G, o, o.esc, o.x - x, o.y - y); k.ux *= 0.5; k.uy *= 0.5; }
    for (const o of bs.parts) {
      if (!solid(o) || Math.hypot(o.x - x, o.y - y) > o.rad + r) continue;
      if (!(o.circle ? P.circleVsCircle(x, y, r * 0.85, o.x, o.y, o.circle) : P.circleVsPoly(x, y, r * 0.85, o.world, o.orient))) continue;
      const near = bs.parts.filter(b => solid(b) && b !== bs.core && Math.hypot(b.x - x, b.y - y) < 74).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      for (const b of near.slice(0, 2)) hurt(G, b, b.vital ? 1 : 2, k.ux * 0.5, k.uy * 0.5);
      Escort.wound(G, Math.hypot(bs.core.x - x, bs.core.y - y) < 84 || e.shield.on ? 1 : 0, x, y);
      api.boom(x, y, 0.7); api.wave(x, y, 130); api.shake(9); api.sfx('slam', api.pan(x)); bs.recoil = 1;
      G.score += 150; api.popup(x, 150, 1, [0.7, 0.95, 1], y);
      api.destroy(k, -k.ux * 0.3, 120, 700, false);
      return;
    }
    if (y > G.paddle.y - 60) { q.crash = true; api.destroy(k, 0, 60, 400, true); if (Wt.on) Wt.splash(x, surf(x), 1.2, 30); return; }
    if (q.fly > HOVER || q.bounce > 2) { q.fly = 0; k.ux *= 0.3; k.uy *= 0.3; }
  }

  // ---------- Иней ----------
  function freeze(G, e) {
    const bs = G.boss, c = bs.core;
    if (bs.dying || e.iced) return;
    if (++e.cold < COLD) return;
    e.cold = 0; e.iced = true;
    e.tricks++; Escort.wound(G, e.shield.on ? 3 : 1, c.x, c.y); daze(G, FROZEN);
    api.sfx('glint', api.pan(c.x)); api.sfx('chime', api.pan(c.x)); api.shake(6); api.wave(c.x, c.y, 230);
    G.score += 300; api.popup(c.x, 300, 1, [0.7, 0.95, 1], c.y - 40);
    if (!e.proud) { e.proud = true; AK.UI.banner(AK.T('IT IS FROZEN!'), AK.T('It is dazed: strike the heart'), 2.2); }
  }
  // Цвет босса сползает к col: иней, камень (draw.js tint)
  function tone(bs, col, to, dt, mat) {
    const q = bs.tone || (bs.tone = { col, f: 0, mat });
    q.f += (to - q.f) * (1 - Math.exp(-dt * 5));
    if (q.f < 0.01 && !to) q.f = 0;
  }
})(window.AK);
