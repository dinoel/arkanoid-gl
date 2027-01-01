'use strict';
// Чем рыбки помогают игроку. Сами рыбки — fish.js и fish-top.js: они плавают, едят золото и спасают мяч; здесь —
// всё остальное, общее для обеих. Каждый шаг step() раздаёт рыбкам дела (f.job), а рыбка в своём update спрашивает
// drive(), куда плыть, и плывёт; прыжок (f.air) — полёт по дуге над водой.
//
// Серебристая: упущенную капсулу бонуса, что легла на дно, подбирает и подбрасывает к ракетке (каждую один раз), а
// когда мяч падает мимо ракетки, плывёт туда, куда он упадёт, — подсказывает.
// Золотая капсулу съедает и получает силу (f.power), пока золотая:
//   fire   — спасённый мяч вылетает огненным;
//   laser  — бьёт струёй по кирпичам;
//   expand — раздувается, как рыба-фугу: достаёт дальше, и мяч от неё отскакивает, не попадая в рот;
//   slow   — пускает большие пузыри: мяч, попавший в пузырь, опускается медленно;
//   multi  — выпускает трёх мальков, каждый спасёт один мяч (они остаются, и когда золото кончится).
// Лишнюю жизнь (life) не ест, а приносит, как серебристая.
//
// С боссом золотая рыбка: сбивает струёй снаряды, гасит глаза Горгоны, размачивает окаменевшую ракетку, спасённый
// мяч метит в сердце, а когда босс пикирует — выпрыгивает и бьёт его хвостом: вылетает пара кирпичей, и босс уходит
// вверх. Победить босса рыбка не может: сердце и последний кирпич она не трогает.
//
// Характер: сальто на длинной серии и в конце уровня; серебристая прячется в водоросли, пока босс собирается;
// на подаче рыбку можно погладить (pet). В головоломках рыбки ничего этого не делают — там всё решает прицел.
(function (AK) {
  const { U } = AK;
  const { clamp, TAU, lerp } = U;
  const H = 960, L = 16, RX = 704, BOT = H - 22;
  const LIE = 5;                 // с: столько капсула лежит на дне и ждёт рыбку
  const WAIT = 1.4;              // с: столько серебристая ждёт, не съест ли капсулу золотая
  const EAT_T = 10;              // с: столько золота прибавляет съеденная капсула
  const FIRE_T = 4;              // с: столько горит спасённый мяч
  const JET_V = 950, JET_AIM = 0.14; // px/s, с: струя и сколько рыбка целится
  const JET_CD = { brick: 1.1, boss: 2.4, shot: 2.6, stone: 2.6, crust: 4, lamp: 9 }; // с: перерыв после струи; boss — по кирпичу босса
  const BUB_R = 30, BUB_FALL = 92, BUB_CD = 4.5, BUB_LIFE = 10; // пузырь: радиус, как быстро опускает мяч, перерыв, срок
  const LEAP_G = 1100, TRICK_CD = 15, COMBO = 12; // px/s²: дуга прыжка; с: перерыв между сальто; серия для сальто
  const FLIP = 0.42, REACH = 30; // с, px: переворот в прыжке; с такого расстояния хвост достаёт до босса
  const POWER_COL = {
    fire: [1, 0.28, 0.05], laser: [1, 0.3, 0.42], expand: [0.3, 0.6, 1], slow: [0.35, 1, 0.55], multi: [1, 0.85, 0.25], sticky: [0.74, 0.42, 1],
  };
  const TITLES = {
    fire: () => [AK.T('FIRE FISH'), AK.T('A ball it saves flies out burning')], laser: () => [AK.T('JET FISH'), AK.T('It shoots water at the bricks')],
    expand: () => [AK.T('PUFFER FISH'), AK.T('It covers more of the bottom')], slow: () => [AK.T('BUBBLE FISH'), AK.T('A ball in a bubble falls slowly')],
    multi: () => [AK.T('BABY FISH'), AK.T('Each one saves a ball')], sticky: () => [AK.T('REMORA'), AK.T('It puts a saved ball back on the paddle')],
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  const wrap = a => a - TAU * Math.round(a / TAU);

  const Pals = { LIE, POWER_COL };
  let api = null;
  const told = {}; // подсказки — по разу за загрузку страницы
  function tell(key, text) {
    if (told[key] || AK.G.demo) return;
    told[key] = true;
    AK.UI.banner(...text(), 2.6);
  }
  Pals.tell = tell;

  // Как зовётся рыбка с этой силой — для верхней строки
  Pals.title = f => (f.role ? AK.T(AK.Shoal.ROLES[f.role].name) : TITLES[f.power] && f.power !== 'multi' ? TITLES[f.power]()[0] : AK.T('FISH'));

  Pals.init = a => { api = a; };
  Pals.on = G => !G.puzzle && AK.Water.on;
  Pals.adopt = f => Object.assign(f, { role: null, rest: 0, power: null, puff: 0, job: null, air: null, jetCd: 1.5, bubCd: 1, scoutX: null });
  // Новая игра — без мальков; новый уровень — без пузырей и начатых дел
  Pals.reset = (G, fresh) => {
    if (fresh || !G.fry) G.fry = [];
    G.jets = []; G.bubs = [];
    G.trickCd = 4; G.cheered = false;
    for (const f of G.fishes) { f.job = null; f.air = null; f.scoutX = null; }
    AK.Shoal.start(G);
  };

  // Брызги в воздухе: капля летит и падает
  function drip(x, y, vx, vy) {
    const life = rand(0.3, 0.6);
    AK.G.particles.push({ x, y, vx: vx + rand(-40, 40), vy: vy + rand(-40, 40), life, max: life, size: rand(1.2, 2.4), col: [0.55, 0.85, 1], g: 700, drag: 1, type: 6 });
  }

  // ---------- Где кто ----------
  const surf = (G, x) => G.surfAt(x);
  const dry = (G, x) => surf(G, x) > AK.Water.floor - 42;
  const isTop = f => !('yaw' in f);
  // кончик носа: направление
  const nx = f => (isTop(f) ? Math.cos(f.ang) : f.dx), ny = f => (isTop(f) ? Math.sin(f.ang) : f.dy);
  const gold = f => f.left > 0;
  // Через сколько секунд ближайший мяч упадёт до рыбок (и куда), или Infinity
  const lane = G => Math.min(G.paddle.y + 34, H - 22);
  function falling(G) {
    let bt = Infinity, best = null;
    for (const b of G.balls) {
      if (b.stuck || b.vy <= 0 || b.rise) continue;
      const t = (lane(G) - b.y) / b.vy;
      if (t > -0.05 && t < bt) { bt = t; best = b; }
    }
    return [bt, best];
  }
  // Где мяч b окажется через t с, отскакивая от стен
  function landing(b, t) {
    const lo = L + b.r, span = RX - b.r - lo;
    let x = (b.x + b.vx * Math.max(t, 0) - lo) % (2 * span);
    if (x < 0) x += 2 * span;
    return lo + (x > span ? 2 * span - x : x);
  }
  // Спокойно: ни один мяч не падает и до воды ещё далеко — рыбке можно отвлечься
  const calm = G => G.balls.every(b => b.stuck || b.vy < 0 || b.bub || b.y < H * 0.5);
  const free = f => !f.job && !f.air && !f.hold;

  // ---------- Рыбки с ролью (shoal.js) ----------
  // Ловит ли рыбка мяч прямо сейчас. Золотая — любой; с ролью — вратарь и раздутая фугу во время приёма. Отдохнувший
  // вратарь бросается и просто так, но только за последним мячом и только если тот летит мимо ракетки
  Pals.guards = f => {
    if (!f.role || f.left > 0) return f.left > 0 && (!f.role || f.role === 'keeper' || f.role === 'puffer');
    if (f.role !== 'keeper' || f.rest > 0) return false;
    const G = f.G, b = G.balls[0], p = G.paddle;
    if (G.state !== 'play' || G.balls.length !== 1 || b.stuck || b.grip || b.bub || b.rise || b.vy <= 0) return false;
    const t = (lane(G) - b.y) / b.vy;
    return t < 1.6 && (b.y > p.y - p.r || Math.abs(landing(b, (p.y - b.y) / b.vy) - p.x) > p.hw + p.r * 0.6);
  };
  // Насколько рыбка горит золотом: отдохнувший вратарь — почти золотой, уставший — серебристый
  Pals.shine = f => (f.left > 0 ? 1 : f.role === 'keeper' ? 0.62 * clamp(1 - f.rest / AK.Shoal.REST, 0, 1) : (f.fed || 0) * (f.role ? 0.35 : 0.5));
  Pals.sun = f => (f.role && f.role !== 'keeper' ? 0 : f.gold);
  // Помощниц должно быть видно и у самого дна: светлее серебристых
  Pals.seen = f => (f.role ? 0.8 + 0.2 * f.gold : f.gold);
  // Ракетка с фугу шире
  Pals.wide = G => (G.fishes.some(f => f.role === 'puffer') ? 1.18 : 1);
  // Сильный приём
  const now = {
    keeper: f => { f.rest = 0; }, courier: f => { f.gifts = 2; }, bubble: f => { f.bubCd = 0.2; }, jet: f => { f.jetCd = 0.2; },
    puffer: () => {}, fire: f => { f.G.pw.laser = 0; for (const b of f.G.balls) f.G.ignite(b, f.G.HEAT); }, fry: f => hatch(f),
  };
  const shown = new Set(); // чей приём уже объяснили
  function strong(f) {
    const o = AK.Shoal.ROLES[f.role];
    f.food = f.fed = 0; f.flare = 1; f.mode = null; f.jolt = 1;
    f.left = o.time; f.power = o.power || null;
    now[f.role](f);
    f.feats = (f.feats || 0) + 1;
    f.G.score += 100;
    api.sparks(f.x, f.y, 26, o.glow, 260);
    api.sfx('power', api.pan(f.x));
    if (!f.G.demo && !shown.has(f.role)) { shown.add(f.role); AK.UI.banner(AK.T(o.name), AK.T(o.strong), 2.2); } // дальше хватит подписи с секундами
  }
  // Сыта — приём, как только он к месту: мяч в игре, а мальков меньше трёх
  const ready = (G, f) => f.food >= G.FEED && f.left <= 0 && G.state === 'play' && !f.hold && !f.air && (f.role !== 'fry' || G.fry.filter(q => !q.out).length < 3);
  function roles(G, dt) {
    for (const f of G.fishes) {
      if (!f.role) continue;
      if (G.state === 'play') f.rest = Math.max(0, f.rest - dt);
      if (ready(G, f)) strong(f);
      if (f.gifts > 0 && !f.job && !f.air) dig(G, f);
      if (f.role === 'fry' && !f.laid && G.state === 'play' && G.levelTime > 1.5) { f.laid = true; if (!G.fry.some(q => !q.out)) hatch(f, 1); }
      if (f.role === 'fire') kindle(G, f, dt);
    }
  }
  // Посыльная выкапывает бонус и несёт его к ракетке, как упущенный
  function dig(G, f) {
    if (dry(G, f.x)) { f.gifts = 0; return; }
    if (f.y < BOT - 26 && !f.dug) { f.job = { type: 'dive', t: 0, x: clamp(f.x + (f.x < 360 ? 70 : -70), L + 40, RX - 40) }; return; }
    f.dug = false; f.gifts--;
    const u = { type: api.bonus(), x: f.x, y: f.y, vx: 0, vy: 0, a: 0, t: 0, inW: true, wet: 0, fish: f, held: true };
    G.powerups.push(u);
    f.job = { type: 'pill', u, eat: false, t: 0, aim: null };
    f.mouth = 1; f.flare = 0.7;
    api.sparks(f.x, f.y, 12, G.PU_COLORS[u.type], 160);
    api.sfx('gulp', api.pan(f.x));
  }
  function diveJob(f, j, dt) {
    j.t += dt;
    if (f.y > BOT - 24 || j.t > 1.4) { f.job = null; f.dug = true; return null; }
    return { x: j.x, y: BOT, v: 700 };
  }
  // Огненная плюёт огоньком в мяч, только что отскочивший от ракетки
  const KINDLE = 18, KINDLED = 2; // с: перерыв; сколько кирпичей прожжёт мяч
  function kindle(G, f, dt) {
    f.fireCd -= dt;
    if (f.fireCd > 0 || !free(f) || G.state !== 'play' || G.pw.fire > 0) return;
    const b = G.balls.find(o => !o.stuck && !o.grip && !o.bub && !G.lit(o) && o.vy < 0 && o.y > 480 && !crosses(G, f.x, f.y, o.x, o.y));
    if (!b) return;
    f.fireCd = KINDLE;
    f.mouth = 1; f.gill = 1; f.jolt = 0.6; f.kindled = (f.kindled || 0) + 1;
    G.jets.push({ x: f.x + nx(f) * 4, y: f.y + ny(f) * 4, vx: 0, vy: -JET_V, t: 0, kind: 'ember', o: b, path: [] });
    api.sfx('spit', api.pan(f.x));
  }

  // ---------- Капсулы ----------
  function pills(G, dt, quiet) {
    for (const u of G.powerups) {
      if (!u.inW || u.dead) continue;
      u.wet = (u.wet || 0) + dt;
      if (u.fish || u.y < surf(G, u.x) + 8) continue;
      const near = (a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y);
      const golden = G.fishes.filter(gold), idle = G.fishes.filter(f => free(f) && f.scare <= 0).sort(near);
      const roles = !!G.fishes[0]?.role; // с ролями бонусы никто не ест, а приносит только посыльная
      let who = null, eat = u.type !== 'life' && !roles;
      if (eat) {
        who = quiet ? idle.find(f => gold(f) && !f.power) : null;
        // золотая без силы вот-вот освободится — подождать её
        if (!who && !u.tossed && u.wet < WAIT && golden.some(f => !f.power)) continue;
      }
      if (roles) who = u.tossed ? null : idle.find(f => f.role === 'courier') || null;
      else if (!who && !u.tossed) { who = idle.find(f => !gold(f)) || (u.type === 'life' && quiet ? idle[0] : null); if (who) eat = false; }
      if (!who && eat && quiet && u.wet > WAIT) who = idle.find(gold); // сила сменится
      if (!who) continue;
      u.fish = who;
      who.job = { type: 'pill', u, eat, t: 0, aim: null };
      who.jolt = Math.max(who.jolt, 0.6);
    }
  }
  function letGo(f, u) { u.fish = null; u.held = false; f.job = null; return null; }
  // Плывёт к капсуле; съедает — или берёт в рот, выплывает сбоку от ракетки и подбрасывает к ней
  function pillJob(f, j, dt) {
    const G = f.G, u = j.u, p = G.paddle;
    j.t += dt;
    if (u.dead || !G.powerups.includes(u)) { f.job = null; return null; }
    if (gold(f) && !f.role && !calm(G)) return letGo(f, u); // сначала мяч
    if (!u.held) {
      if (j.t > 4) return letGo(f, u);
      const d = Math.hypot(u.x - f.x, u.y - f.y);
      if (d < 44) f.mouth = 1;
      if (d < 15) {
        if (j.eat) { swallow(f, u); return null; }
        u.held = true; j.t = 0;
        api.sfx('gulp', api.pan(f.x));
      }
      return { x: u.x, y: u.y, v: 660 };
    }
    f.mouth = Math.max(f.mouth, 0.6);
    const gap = p.hw + p.r + 46, dx = f.x - p.x;
    let side = dx >= 0 ? 1 : -1;
    if (p.x + side * gap > RX - 24 || p.x + side * gap < L + 24) side = -side;
    const x = p.x + side * gap, y = surf(G, x) + 12;
    const out = Math.abs(dx) > p.hw + p.r + 20; // не под ракеткой
    if (j.aim === null && out && ((Math.abs(dx) < gap + 130 && f.y < surf(G, f.x) + 24) || j.t > 2.2 + (AK.Water.floor - H) / 250)) j.aim = 0; // со дна глубже поля плыть дольше
    if (j.aim !== null) {
      j.aim += dt;
      if (j.aim > 0.12) { toss(f, u); return null; }
      return { x: f.x, y: f.y, v: 60, head: -Math.PI / 2 - Math.sign(dx || 1) * 0.45 };
    }
    return { x, y, v: f.y > H ? 640 : 480 };
  }
  // Подбрасывает капсулу так, чтобы она упала на ракетку (updatePowerups в game.js: тяжесть 520, не быстрее 210)
  function toss(f, u) {
    const G = f.G, p = G.paddle, vy0 = -400;
    let y = Math.min(u.y, surf(G, f.x) - 2), vy = vy0, t = 0;
    while (t < 3 && (vy < 0 || y < p.y - p.r)) { vy = Math.min(vy + 520 / 60, 210); y += vy / 60; t += 1 / 60; }
    u.y = Math.min(u.y, surf(G, f.x) - 2);
    u.vy = vy0;
    u.vx = clamp((p.x + clamp(p.vx * 0.35, -80, 80) - u.x) / ((1 - Math.exp(-0.8 * t)) / 0.8), -420, 420);
    u.held = false; u.fish = null; u.tossed = true; u.inW = false; u.wet = 0; u.lie = 0;
    f.job = null; f.mouth = 1; f.gill = 1; f.jolt = 0.6; f.brought = (f.brought || 0) + 1;
    AK.Water.splash(u.x, u.y, 0.5, 12);
    api.sfx('spit', api.pan(f.x));
    const c = G.PU_COLORS[u.type];
    api.sparks(u.x, u.y, 10, c, 220, 0, -1, 0.8);
    tell('bring', () => [AK.T('GOOD FISH'), AK.T('It brings back what you miss')]);
  }
  // Золотая съела капсулу: получает силу — или мальков
  function swallow(f, u) {
    const G = f.G, c = POWER_COL[u.type];
    u.dead = true; f.job = null;
    f.mouth = 1; f.gill = 1; f.flare = 1;
    f.add(EAT_T);
    f.power = u.type;
    f.jetCd = 0.6; f.bubCd = 0.4;
    if (u.type === 'multi') hatch(f);
    G.score += 100;
    api.sparks(f.x, f.y, 24, c, 260);
    api.sfx('power', api.pan(f.x));
    tell(u.type, TITLES[u.type]);
  }

  // ---------- Мяч ----------
  // Куда отбить спасённый мяч с места (x, y): в сердце босса, с небольшим промахом; null — как обычно
  Pals.aim = (G, x, y) => {
    const c = G.boss && G.boss.born && !G.boss.dying && G.boss.core;
    if (!c || !c.alive) return null;
    const t = Math.min(Math.hypot(c.x - x, c.y - y) / api.targetSpeed(), 1.2) * 0.7;
    const a = Math.atan2(c.y + clamp(c.vy, -120, 120) * t - y, clamp(c.x + clamp(c.vx, -200, 200) * t, L + 30, RX - 30) - x);
    return clamp(a + rand(-0.07, 0.07), -Math.PI / 2 - 1, -Math.PI / 2 + 1);
  };
  // Рыбка (или малёк) отбила мяч
  Pals.saved = (f, b) => {
    if (f.role === 'keeper' && f.left <= 0) { // на первом уровне не устаёт: проиграть его нельзя
      f.rest = f.G.level === 1 ? 0 : AK.Shoal.REST * AK.Flow.ease(f.G, 1.6, 0.4);
      AK.Flow.saved(f.G);
      tell('keeper', () => [AK.T('SAVED!'), AK.T(f.G.level === 1 ? 'The fish has your back' : 'Now the fish needs a rest')]);
    }
    if (f.power === 'sticky' && !f.G.cav) { AK.Sticky.toss(f.G, b, f); return; }
    if (f.power !== 'fire') return;
    if (f.G.sea || f.G.mine) f.G.ignite(b, f.G.HEAT); else f.G.pw.fire = Math.max(f.G.pw.fire, FIRE_T);
    api.sparks(b.x, b.y, 22, POWER_COL.fire, 380, 0, -1, 1);
  };
  function up(G, b, n) {
    const a = Pals.aim(G, b.x, b.y) ?? -Math.PI / 2 + clamp(((360 - b.x) / 360) * 0.35 + rand(-0.2, 0.2), -0.5, 0.5);
    const sp = api.targetSpeed();
    b.x = clamp(b.x, L + b.r, RX - b.r);
    b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.w = 0; b.rise = true; b.trail.length = 0;
    api.sfx('slap', api.pan(b.x));
    AK.Water.push(b.x, b.y, 0.6, 14);
    api.sparks(b.x, b.y, n, [1, 0.8, 0.35], 260, Math.cos(a), Math.sin(a), 0.9);
  }
  // Мяч отскочил от раздутого бока
  Pals.bounce = (f, b) => {
    f.saves++; f.jolt = 1; f.hop = 1;
    up(f.G, b, 14);
    Pals.saved(f, b);
  };
  Pals.reach = f => 1 + 0.85 * f.puff;
  // На телефоне рыбки крупнее: всё считается в обычном размере, а растёт вокруг носа — и рисунок (draw.js), и то, чем
  // рыбка достаёт мяч. grown — где на самом деле i-й позвонок
  Pals.grow = G => (G.size?.item > 1 ? 1.32 : 1);
  const jt = [0, 0];
  Pals.grown = (f, i) => { const k = Pals.grow(f.G); jt[0] = f.x + (f.q[i * 2] - f.x) * k; jt[1] = f.y + (f.q[i * 2 + 1] - f.y) * k; return jt; };
  // Раздутое тело — шар: его радиус на доле длины u (0 — рыло, 1 — хвост)
  Pals.ball = u => { const c = (u - 0.42) / 0.45; return Math.abs(c) < 1 ? 23 * Math.sqrt(1 - c * c) : 0; };
  // Шип: из точки (x, y) по направлению (dx, dy), длиной h
  Pals.spine = (x, y, dx, dy, h, a) => {
    const bx = x - dx * 1.5, by = y - dy * 1.5, w = 1.7;
    AK.R.color(1, 0.9, 0.68, a); AK.R.tri(bx - dy * w, by + dx * w, bx + dy * w, by - dx * w, x + dx * h, y + dy * h);
  };

  // ---------- Мальки ----------
  function hatch(f, n = 3) {
    const G = f.G;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (n > 1 ? i - 1 : 0) * 0.9;
      const q = { x: f.x, y: f.y, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, a, ph: rand(0, TAU), n: i, t: 0, b: null, out: 0 };
      if (G.fry.filter(o => !o.out).length < 3) G.fry.push(q);
    }
  }
  function fry(G, dt) {
    if (!G.fry.length) return;
    // каждый падающий мяч берёт ближайший малёк — если нет золотой рыбки: она справится сама
    const guard = G.fishes.some(f => gold(f) && Pals.guards(f) && !f.air && f.job?.type !== 'leap');
    for (const q of G.fry) q.b = null;
    for (const b of G.balls) {
      if (b.stuck || b.vy <= 0 || b.rise || b.bub || b.y < 480 || (guard && b.y < lane(G) + 6)) continue;
      const x = landing(b, (lane(G) - b.y) / b.vy);
      const q = G.fry.filter(o => !o.out && !o.b).sort((m, n) => Math.abs(m.x - x) - Math.abs(n.x - x))[0];
      if (q) { q.b = b; q.gx = x; }
    }
    const lead = G.fishes[G.fishes.length - 1];
    for (const q of G.fry) {
      q.t += dt;
      if (q.out) { // спас — подпрыгивает и уплывает вниз
        q.out += dt;
        q.vy += 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
        q.a = Math.atan2(q.vy, q.vx);
        continue;
      }
      const o = q.n * 2.1 + q.t * 0.7, deep = surf(G, q.x) + 10;
      const gx = q.b ? q.gx : clamp(lead.x + Math.cos(o) * 46 - nx(lead) * 40, L + 16, RX - 16);
      const gy = q.b ? lane(G) : clamp(lead.y + Math.sin(o * 1.3) * 22, Math.min(deep, BOT), BOT);
      const v = q.b ? 820 : 230, k = 1 - Math.exp(-dt * (q.b ? 14 : 4));
      q.vx += (clamp((gx - q.x) * 9, -v, v) - q.vx) * k; q.vy += (clamp((gy - q.y) * 9, -v, v) - q.vy) * k;
      q.x = clamp(q.x + q.vx * dt, L + 6, RX - 6);
      q.y = clamp(q.y + q.vy * dt, Math.min(deep - 4, BOT), H - 12);
      if (Math.hypot(q.vx, q.vy) > 14) q.a += wrap(Math.atan2(q.vy, q.vx) - q.a) * (1 - Math.exp(-dt * 12));
      q.ph += dt * (10 + Math.hypot(q.vx, q.vy) * 0.06);
      const b = q.b;
      if (b && Math.hypot(b.x - q.x, b.y - q.y) < b.r + 15 * Pals.grow(G) && b.y > G.paddle.y) {
        up(G, b, 10);
        q.out = 1e-6; q.b = null; q.vx = clamp(q.vx * 0.2, -60, 60); q.vy = -360;
        AK.Water.splash(q.x, surf(G, q.x), 0.4, 10);
      }
    }
    G.fry = G.fry.filter(q => q.out < 1.1);
  }

  // ---------- Пузыри ----------
  function bubbles(G, dt, quiet) {
    const p = G.paddle;
    for (const f of G.fishes) {
      f.bubCd -= dt;
      const all = f.power === 'slow';
      if (!(all || f.role === 'bubble') || f.bubCd > 0 || !free(f) || !quiet || G.state !== 'play' || G.bubs.length >= (all && f.role ? 3 : all ? 2 : 1) || Math.abs(f.x - p.x) < p.hw + 50) continue;
      f.bubCd = !f.role ? BUB_CD : all ? 2.6 : 10; f.mouth = 1; f.gill = 1;
      G.bubs.push({ x: f.x, y: Math.min(f.y, surf(G, f.x) + 6), t: 0, r: 4, ph: rand(0, TAU), top: p.y - rand(130, 220), ball: null, hold: 0, pop: 0 });
      api.sfx('blow', api.pan(f.x));
    }
    for (const q of G.bubs) {
      q.t += dt;
      if (q.pop) { q.pop += dt; continue; }
      q.r += (BUB_R - q.r) * (1 - Math.exp(-dt * 4));
      if (q.ball && !G.balls.includes(q.ball)) q.ball = null;
      if (q.ball) continue; // едет вместе с мячом (float)
      q.y += (q.top - q.y) * (1 - Math.exp(-dt * 0.9));
      let vx = Math.sin(q.t * 1.3 + q.ph) * 22;
      for (const o of G.bubs) if (o !== q && !o.pop && Math.hypot(o.x - q.x, o.y - q.y) < 2.6 * BUB_R) vx += (q.x > o.x || (q.x === o.x && q.t < o.t) ? 1 : -1) * 70; // расходятся
      q.x = clamp(q.x + vx * dt, L + q.r, RX - q.r);
      if (q.t > BUB_LIFE) { burst(q); continue; }
      const b = G.balls.find(o => !o.stuck && !o.bub && !o.rise && !o.precise && o.vy > 0 && Math.hypot(o.x - q.x, o.y - q.y) < q.r);
      if (b) { q.ball = b; b.bub = q; q.hold = 0; q.wob = 1; api.sfx('blow', api.pan(q.x)); }
    }
    G.bubs = G.bubs.filter(q => q.pop < 0.25);
  }
  function burst(q) {
    q.pop = 1e-6;
    if (q.ball) q.ball.bub = null;
    q.ball = null;
    api.sfx('pop', api.pan(q.x));
    api.sparks(q.x, q.y, 10, [0.7, 0.95, 1], 200);
  }
  // Мяч в пузыре: медленно опускается. Пузырь лопается о ракетку, о воду или сам
  Pals.float = (G, b, dt) => {
    const q = b.bub, p = G.paddle;
    q.hold += dt; q.wob = Math.max(0, q.wob - dt * 2);
    q.y += BUB_FALL * dt;
    q.x = clamp(q.x + Math.sin(q.t * 1.3 + q.ph) * 16 * dt, L + q.r, RX - q.r);
    const k = 1 - Math.exp(-dt * 14);
    b.x += (q.x - b.x) * k; b.y += (q.y - b.y) * k;
    b.vx = 0; b.vy = BUB_FALL; b.w *= Math.exp(-dt * 3); b.ang += b.w * dt;
    b.trail.length = 0;
    const onPad = q.y + q.r > p.y - p.r && Math.abs(q.x - p.x) < p.hw + p.r + 6;
    if (onPad || q.y + q.r * 0.5 > surf(G, q.x) || q.hold > 5) { burst(q); b.vy = 190; }
  };

  // ---------- Струя ----------
  const crosses = (G, x0, y0, x1, y1) => { // заденет ли путь ракетку
    const p = G.paddle;
    if (y0 < p.y + p.r) return false;
    const x = x0 + ((x1 - x0) * (p.y - y0)) / (y1 - y0 || 1e-6);
    return Math.abs(x - p.x) < p.hw + p.r + 12;
  };
  // Во что бить: окаменевшая ракетка, корка лавы на ней (её смоет и серебристая), снаряд, летящий в неё, глаз Горгоны, а с силой laser — кирпич
  const CRUSTY = 1.3; // с: столько корки ещё терпимо
  function jetTarget(G, f) {
    const p = G.paddle, bs = G.boss;
    if (p.stone > 0.5) return { kind: 'stone', o: p };
    if (p.crust > CRUSTY) return { kind: 'crust', o: p };
    if (!gold(f) && f.role !== 'jet') return null;
    let best = null, bt = Infinity;
    for (const s of G.shots) {
      if (s.dead || s.jet || s.vy <= 0 || s.y < 400) continue;
      const t = (p.y - s.y) / s.vy;
      if (t > 0.18 && t < bt && Math.abs(s.x + s.vx * t - p.x) < p.hw + p.r + 34 && !crosses(G, f.x, f.y, s.x + s.vx * 0.25, s.y + s.vy * 0.25)) { best = s; bt = t; }
    }
    if (best) return { kind: 'shot', o: best };
    if (bs && bs.gaze && bs.gaze()) return { kind: 'lamp', o: bs.gaze() };
    if ((f.power !== 'laser' && f.role !== 'jet') || G.state !== 'play') return null;
    let bd = Infinity;
    for (const k of G.bricks) {
      if (!k.alive || k.ghost || G.isFixed(k) || k.boss === 'core' || k.y > f.y - 90) continue;
      const dx = k.x - f.x, dy = f.y - k.y, d = Math.hypot(dx, dy) + (k.armor ? 200 : 0);
      if (Math.abs(dx) > dy || d > bd || crosses(G, f.x, f.y, k.x, k.y)) continue;
      bd = d; best = k;
    }
    return best && { kind: 'brick', o: best };
  }
  const JET_LAZY = 7.5; // с: Струйка без приёма
  function jets(G, dt) {
    const [eta] = falling(G);
    for (const f of G.fishes) {
      f.jetCd = Math.max(0, f.jetCd - dt);
      if (!(gold(f) || f.role === 'jet' || G.paddle.crust > CRUSTY) || !free(f) || f.jetCd > 0 || eta < 0.5 || G.state !== 'play') continue;
      const tg = jetTarget(G, f);
      if (!tg) continue;
      // нужная другой рыбке цель уже занята
      if (G.fishes.some(o => o !== f && o.job?.type === 'jet' && o.job.o === tg.o)) continue;
      if (tg.kind === 'shot') tg.o.jet = true;
      f.job = { type: 'jet', t: 0, ...tg };
      f.jetCd = JET_CD[tg.o.boss && tg.kind === 'brick' ? 'boss' : tg.kind] * (f.power === 'laser' && tg.kind === 'shot' ? 0.4 : 1);
      if (f.role === 'jet' && f.left <= 0 && tg.kind === 'brick') f.jetCd = JET_LAZY;
    }
    for (const j of G.jets) {
      j.t += dt;
      const o = j.o;
      if (j.kind !== 'brick' && !(o.dead || o.alive === false)) { // догоняет цель
        const d = Math.hypot(o.x - j.x, o.y - j.y) || 1;
        j.vx = ((o.x - j.x) / d) * JET_V; j.vy = ((o.y - j.y) / d) * JET_V;
      }
      j.path.push(j.x, j.y);
      j.x += j.vx * dt; j.y += j.vy * dt;
      if (Math.random() < dt * 50) { if (j.kind === 'ember') api.sparks(j.x, j.y, 1, POWER_COL.fire, 60); else drip(j.x, j.y, j.vx * 0.25, j.vy * 0.25); }
      const hit = j.kind === 'brick' ? api.jetHit(j) : Math.hypot(o.x - j.x, o.y - j.y) < 14;
      if (hit) {
        j.dead = true;
        if (j.kind !== 'ember') for (let i = 0; i < 12; i++) drip(j.x, j.y, -j.vx * rand(0.02, 0.2) + rand(-110, 110), -j.vy * rand(0.02, 0.2) + rand(-60, 60));
        api.sfx('splash', 0.4, api.pan(j.x));
        if (j.kind === 'shot' && !o.dead) api.popShot(o);
        else if (j.kind === 'ember') { if (G.balls.includes(o)) { G.ignite(o, KINDLED, 0); api.sparks(o.x, o.y, 14, POWER_COL.fire, 240); } }
        else if (j.kind === 'stone' || j.kind === 'crust') api.soak();
        else if (j.kind === 'lamp') G.boss?.douse?.(o);
      }
      if (j.t > 1.6 || j.y < 40 || j.x < L || j.x > RX) j.dead = true;
    }
    for (const j of G.jets) { while (j.path.length > 2 * 7) j.path.splice(0, 2); }
    G.jets = G.jets.filter(j => !j.dead);
  }
  function jetJob(f, j, dt) {
    const G = f.G, o = j.o;
    j.t += dt;
    if (o.dead || o.alive === false) { f.job = null; return null; }
    const t = j.kind === 'shot' ? Math.hypot(o.x - f.x, o.y - f.y) / JET_V : 0;
    const a = Math.atan2(o.y + (o.vy || 0) * t - f.y, o.x + (o.vx || 0) * t - f.x);
    if (j.t >= JET_AIM) {
      G.jets.push({ x: f.x + nx(f) * 4, y: f.y + ny(f) * 4, vx: Math.cos(a) * JET_V, vy: Math.sin(a) * JET_V, t: 0, kind: j.kind, o, path: [] });
      f.job = null; f.mouth = 1; f.gill = 1; f.squirts = (f.squirts || 0) + 1;
      AK.Water.splash(f.x, surf(G, f.x), 0.35, 8);
      api.sfx('jet', api.pan(f.x));
      return null;
    }
    return { x: f.x, y: surf(G, f.x) + 6, v: 60, head: a };
  }

  // ---------- Прыжки ----------
  // Босс опустился — золотая рыбка (лучше та, что видна сверху: ей и хвостом бить) ныряет, разгоняется со дна и летит
  // под брюхо; одно пике — один прыжок
  function leaps(G, quiet) {
    const bs = G.boss;
    if (!bs || !bs.born || bs.dying) return;
    if (!bs.diving) { bs.leapt = false; return; }
    if (bs.leapt || bs.dive < 0.8 || !quiet || G.state !== 'play') return;
    const f = G.fishes.find(o => gold(o) && free(o));
    if (!f) return;
    const k = belly(G, f.x);
    if (!k) return;
    bs.leapt = true;
    f.job = { type: 'leap', t: 0, k, side: Math.abs(f.x - k.x) > 40 ? Math.sign(f.x - k.x) : k.x > 360 ? -1 : 1 };
    f.jolt = 1;
  }
  // Самый нижний кирпич босса, поближе к x
  function belly(G, x) {
    let best = null, bv = -Infinity;
    for (const k of G.bricks) {
      if (!k.alive || k.ghost || !k.boss) continue;
      const v = k.y - 0.15 * Math.abs(k.x - x) - (k.boss === 'core' ? 60 : 0);
      if (v > bv && k.x > L + 50 && k.x < RX - 50) { bv = v; best = k; }
    }
    return best;
  }
  function leapJob(f, j, dt) {
    const G = f.G, bs = G.boss;
    j.t += dt;
    if (!bs || bs.dying || j.t > 1.6) { f.job = null; return null; }
    if (!j.k.alive) { j.k = belly(G, f.x); if (!j.k) { f.job = null; return null; } }
    const x = clamp(j.k.x + j.side * 84, L + 24, RX - 24), d = Math.hypot(x - f.x, BOT - f.y);
    if (d > 20 && j.t < 1.1) return { x, y: BOT, v: 720 };
    // разгон со дна: вершина дуги — у самого кирпича (удар — раньше, хвостом)
    const k = j.k, y1 = Math.min(k.y - 10, surf(G, f.x) - 60);
    jump(f, f.y - y1, tt => k.x + clamp(k.vx, -160, 160) * tt * 0.6, { hit: k });
    return null;
  }
  // Прыжок на высоту h; к вершине рыбка будет в x = at(время до неё); там — переворот через голову
  function jump(f, h, at, o = {}) {
    const vy = -Math.sqrt(2 * LEAP_G * Math.max(h, 30)), T = -vy / LEAP_G;
    const vx = clamp((at(T) - f.x) / T, -420, 420);
    f.job = null;
    f.air = { vx, vy, t: 0, T, wet: true, hit: null, ...o };
    f.mode = null;
    api.sfx('leap', api.pan(f.x));
  }
  // До брюха: рыбка чуть подруливает к цели, а касается того кирпича, что ближе, — босс не стоит на месте. Время
  // удара a.T — когда до него останется REACH, а не достанет — у вершины; промахнулась — попробует ещё, пока босс внизу
  function toBelly(f, a, dt) {
    const G = f.G;
    let best = null, bd = Infinity;
    for (const k of G.bricks) {
      if (!k.alive || k.ghost || !k.boss) continue;
      const d = Math.hypot(k.x - f.x, k.y - f.y) - k.rad * 0.7;
      if (d < bd) { bd = d; best = k; }
    }
    const left = a.T - a.t;
    if (a.hit.alive && left > 0.08) a.vx += clamp((a.hit.x - f.x) / left - a.vx, -1600 * dt, 1600 * dt);
    const v = Math.max(-a.vy + (best ? best.vy : 0), 0), D = v * v - 2 * LEAP_G * Math.max(bd - REACH, 0);
    a.T = a.t + (D >= 0 ? (v - Math.sqrt(D)) / LEAP_G : Math.max(-a.vy, 0) / LEAP_G);
    if (a.t > a.T - 0.12 && (a.slow = (a.slow || 0) + dt / G.pace) < 0.8) api.slow(0.3); // перед ударом время замедляется
    if (a.T - a.t > 1e-6) return;
    a.hit = null;
    if (!best || bd > 70) { if (G.boss) G.boss.leapt = false; return; }
    f.slap = 1; f.side = a.vx >= 0 ? 1 : -1;
    a.vy = Math.max(a.vy, -40); a.vx *= 0.6; // отдача
    api.tailHit(f, best);
  }
  // Полёт: рыбка летит по дуге носом вперёд и у вершины кувыркается (turn 0…1). Положение и наклон — в f
  Pals.fly = (f, dt) => {
    const G = f.G, a = f.air, sg = a.vx >= 0 ? 1 : -1;
    a.t += dt; a.vy += LEAP_G * dt;
    f.x += a.vx * dt; f.y += a.vy * dt;
    if (f.x < L + 14) { f.x = L + 14; a.vx = Math.abs(a.vx); }
    if (f.x > RX - 14) { f.x = RX - 14; a.vx = -Math.abs(a.vx); }
    f.vx = a.vx; f.vy = a.vy; f.sp = Math.hypot(a.vx, a.vy) * 0.6;
    const y = surf(G, f.x), wet = f.y > y;
    if (wet !== a.wet) {
      a.wet = wet;
      AK.Water.splash(f.x, y, wet ? 0.9 : 0.7, 18);
      api.sfx('splash', wet ? 0.9 : 0.6, api.pan(f.x));
    }
    if (!wet && Math.random() < dt * 45) drip(f.x - a.vx * 0.05, f.y + rand(0, 20), a.vx * 0.3, a.vy * 0.3);
    if (a.hit) toBelly(f, a, dt);
    // переворот: начался — идёт до конца, куда бы ни сдвинулось время удара
    if (a.t > a.T - 0.16) a.spin = Math.min(1, (a.spin || 0) + dt / FLIP);
    a.turn = U.smooth(a.spin || 0);
    a.dir = a.spin ? a.dir : sg;
    if (a.vy > 0 && f.y > Math.min(y + 12, H + 20)) { f.air = null; return false; }
    return true;
  };
  function tricks(G, dt, quiet) {
    G.trickCd = Math.max(0, G.trickCd - dt);
    const salto = f => jump(f, f.y - surf(G, f.x) + rand(80, 120), T => f.x + (nx(f) >= 0 ? 90 : -90) * T, {});
    if (G.state === 'clear' && !G.cheered) { // уровень пройден — прыгают обе
      G.cheered = true;
      for (const f of G.fishes) if (!f.hold && !f.air && !dry(G, f.x)) salto(f);
      return;
    }
    if (G.combo < COMBO || G.trickCd > 0 || !quiet || G.state !== 'play') return;
    const f = G.fishes.find(o => free(o) && o.scare <= 0 && Math.abs(o.x - G.paddle.x) > G.paddle.hw + 90);
    if (f) { G.trickCd = TRICK_CD; salto(f); }
  }

  // ---------- Характер ----------
  // Пока босс собирается, серебристые прячутся в водорослях у дна и, когда он готов, ещё секунду выглядывают
  function hide(G) {
    const bs = G.boss;
    if (!bs || bs.dying || bs.t > 3.6) return;
    for (const f of G.fishes) {
      if (gold(f) || !free(f) || f.hid === bs) continue;
      f.hid = bs;
      const fr = AK.Seabed.fronds.slice().sort((a, b) => Math.abs(a.x0 - f.x) - Math.abs(b.x0 - f.x))[isTop(f) ? 0 : 1];
      if (fr) f.job = { type: 'hide', bs, x: clamp(fr.x0 + (isTop(f) ? 8 : -8), L + 24, RX - 24), t: 0 };
    }
  }
  function hideJob(f, j, dt) {
    j.t += dt;
    const bs = j.bs, peek = bs.t > 2.6;
    if (f.G.boss !== bs || bs.t > 4 || j.t > 6 || f.left > 0) { f.job = null; return null; }
    const y = peek ? lerp(surf(f.G, j.x), AK.Water.floor - 22, 0.45) : AK.Water.floor - 22;
    return { x: j.x + Math.sin(f.t * (peek ? 2 : 14)) * (peek ? 3 : 1.2), y, v: peek ? 60 : 620, near: Math.abs(j.x - f.x) < 20 };
  }
  // Погладили на подаче: рыбка рада — пузыри, круг на месте или сальто. true — попали по рыбке
  Pals.pet = (G, x, y) => {
    if (G.puzzle || G.state !== 'serve' || G.demo) return false;
    const f = G.fishes.find(o => free(o) && [0, 6, 12].some(i => { const [a, b] = Pals.grown(o, i); return Math.hypot(a - x, b - y) < 26 * Pals.grow(G); }));
    if (!f || !AK.Water.on || dry(G, f.x)) return false;
    f.petted = (f.petted || 0) + 1;
    AK.Badges.on('pet', G);
    f.mouth = 1; f.jolt = 1; f.scare = 0;
    api.sparks(f.x, f.y, 10, [1, 0.55, 0.75], 140);
    for (let i = 0; i < 8; i++) f.bub.push({ x: f.x + rand(-10, 10), y: f.y + rand(-6, 6), r: rand(1.6, 4), vy: rand(40, 90), t: 0, max: rand(0.8, 1.6), ph: rand(0, TAU) });
    api.sfx('gulp', api.pan(f.x));
    if (f.petted % 3 === 0) jump(f, f.y - surf(G, f.x) + 90, T => f.x + (nx(f) >= 0 ? 90 : -90) * T, {});
    return true;
  };
  // Мяч падает мимо ракетки — одна серебристая рыбка плывёт туда, куда он упадёт
  function scout(G) {
    for (const f of G.fishes) f.scoutX = null;
    const [t, b] = falling(G), p = G.paddle;
    if (!b || t > 1.6 || t < 0.12 || G.fishes.some(gold)) return;
    const x = landing(b, t);
    if (Math.abs(x - p.x) < p.hw + 24) return;
    const list = G.fishes.filter(f => free(f) && f.scare <= 0).sort((m, n) => Math.abs(m.x - x) - Math.abs(n.x - x));
    if (list.length) list[0].scoutX = clamp(x, L + 26, RX - 26);
  }

  // ---------- Шаг ----------
  const JOBS = { dive: diveJob, pill: pillJob, jet: jetJob, leap: leapJob, hide: hideJob };
  // Куда плыть рыбке по делу: { x, y, v — не быстрее, head — повернуть нос туда на месте, near }, или null — дела нет
  Pals.drive = (f, dt) => {
    if (!f.job) return null;
    if (dry(f.G, f.x) || !Pals.on(f.G)) { if (f.job.u) letGo(f, f.job.u); f.job = null; return null; }
    return JOBS[f.job.type](f, f.job, dt);
  };
  Pals.step = (G, dt) => {
    for (const f of G.fishes) {
      if (f.left <= 0) f.power = null;
      f.puff += ((f.power === 'expand' ? 1 : 0) - f.puff) * (1 - Math.exp(-dt * 5));
      f.hop = Math.max(0, (f.hop || 0) - dt * 4);
    }
    if (!Pals.on(G)) return;
    const quiet = calm(G);
    roles(G, dt);
    pills(G, dt, quiet);
    leaps(G, quiet);
    hide(G);
    tricks(G, dt, quiet);
    jets(G, dt);
    bubbles(G, dt, quiet);
    fry(G, dt);
    scout(G);
    for (const f of G.fishes) {
      if (f.power !== 'fire' || Math.random() > dt * 16) continue;
      const [qx, qy] = Pals.grown(f, (Math.random() * 12) | 0), life = rand(0.25, 0.5);
      G.particles.push({ x: qx + rand(-4, 4), y: qy + rand(-4, 4), vx: rand(-14, 14), vy: rand(-60, -20), life, max: life, size: rand(4, 7), col: [1, 0.42, 0.1], g: -60, drag: 1, type: 1 });
    }
  };
  // После рыбок: капсула во рту едет вместе с носом
  Pals.carry = G => {
    for (const u of G.powerups) {
      if (!u.held) continue;
      const f = u.fish;
      if (!f || f.job?.u !== u) { u.held = false; u.fish = null; continue; }
      u.x = f.x + nx(f) * 15; u.y = f.y + ny(f) * 15; u.vx = u.vy = 0; u.inW = AK.Water.depth(u.x, u.y) > 0;
    }
  };

  // ---------- Рисунок ----------
  const { R } = AK;
  // Рыбка с силой: плавники — цвета бонуса, тело чуть подкрашено
  const FINS = ['fin0', 'fin1', 'tail0', 'tail1', 'dors0', 'dors1', 'edgeHi', 'rim', 'ray'], BODY = ['flank', 'back', 'belly', 'edge'];
  const light = f => (f.role ? AK.Shoal.ROLES[f.role].glow : POWER_COL[f.power]);
  Pals.tint = (f, PAL) => {
    const c = POWER_COL[f.power];
    if (!c || f.role) return;
    const g = f.gold;
    for (const k of FINS) if (PAL[k]) for (let i = 0; i < 3; i++) PAL[k][i] = lerp(PAL[k][i], c[i] * (k === 'ray' ? 0.6 : 1), 0.85 * g);
    for (const k of BODY) if (PAL[k]) for (let i = 0; i < 3; i++) PAL[k][i] = lerp(PAL[k][i], c[i] * (k === 'back' || k === 'edge' ? 0.55 : 1), 0.12 * g);
  };
  Pals.aura = (f, x, y, t) => {
    const c = light(f), k = f.role ? Math.max(f.left > 0 ? f.gold : 0, 0.42) : f.gold;
    if (!c) return;
    R.color(c[0], c[1], c[2], k * (0.3 + 0.08 * Math.sin(t * 5)), 1); R.soft(x, y, 54 * Pals.reach(f));
  };
  Pals.glow = f => {
    const c = light(f);
    return c ? [lerp(0.9, c[0], 0.7), lerp(0.45, c[1], 0.7), lerp(0.08, c[2], 0.7)] : [0.9, 0.45, 0.08];
  };
  // Рыбка в несколько штрихов: малёк или пленница босса (shoal.js). z — во сколько раз крупнее малька, col — край, бок, плавники
  Pals.mini = (q, z, [dark, body0, fin], a) => {
    const c = Math.cos(q.a), s = Math.sin(q.a), w = Math.sin(q.ph) * 3.2;
    // f — косинус поворота (1 — смотрит вправо, −1 — влево, 0 — прямо на нас): длина сжимается, у тела остаётся толщина
    const f = q.f ?? 1, g = Math.sqrt(1 - f * f), P = (u, v) => [q.x + (c * u * f - s * v) * z, q.y + (s * u * f + c * v) * z];
    const [tx, ty] = P(-7, 0), [ax, ay] = P(-14, -5 + w), [bx, by] = P(-14, 5 + w);
    R.color(fin[0], fin[1], fin[2], 0.1 * a, 1); R.soft(q.x, q.y, 24 * z);
    R.color(fin[0], fin[1], fin[2], 0.75 * a); R.tri(tx, ty, ax, ay, bx, by);
    const [f0, f1] = P(0, 4), [f2, f3] = P(-4, 4), [f4, f5] = P(-4.5, 8 + w * 0.4); R.tri(f0, f1, f2, f3, f4, f5);
    const [g0, g1] = P(1, -4), [g2, g3] = P(-4, -4), [g4, g5] = P(-4.5, -8 + w * 0.4); R.tri(g0, g1, g2, g3, g4, g5);
    const body = [];
    for (let i = 0; i < 12; i++) { const h = (i / 12) * TAU; const u = Math.cos(h), v = Math.sin(h) * 4.6 + w * 0.125 * (1 - u), k = u * Math.hypot(8.5 * f, 4.1 * g); body.push(q.x + (c * k - s * v) * z, q.y + (s * k + c * v) * z); }
    R.color(dark[0], dark[1], dark[2], a); R.poly(body);
    for (let i = 0; i < body.length; i += 2) { body[i] = lerp(body[i], q.x - c, 0.24); body[i + 1] = lerp(body[i + 1], q.y - s, 0.24); }
    R.color(body0[0], body0[1], body0[2], a); R.poly(body);
    for (const u of [2.6, -2.6]) { const [m0, m1] = P(u, -3), [m2, m3] = P(u - 0.8, 3); R.color(1, 0.9, 0.75, 0.75 * a); R.line(m0, m1, m2, m3, 1.3 * z); }
    for (const d of g > 0.3 ? [-1, 1] : [0]) { // анфас видны оба глаза
      const [ex, ey] = P(5, c < 0 ? 1.2 : -1.2), x = ex + d * c * 2.3 * g * z, y = ey + d * s * 2.3 * g * z;
      R.color(1, 1, 1, a); R.disc(x, y, 1.9 * z); R.color(0.03, 0.03, 0.06, a); R.disc(x + c * f * 0.5 * z, y + s * f * 0.5 * z, 1.1 * z);
    }
  };
  Pals.bubble = (q, t, alpha = 1) => {
    const k = q.pop ? q.pop / 0.25 : 0, a = (1 - k) * alpha, w = 0.06 * Math.sin(t * 5 + q.ph) + 0.12 * (q.wob || 0) * Math.sin(t * 26);
    const r = q.r * (1 + 0.5 * k), n = 26, FILM = [0, 0, 0], fade = q.t > BUB_LIFE - 1.5 ? 0.6 + 0.4 * Math.sin(t * 22) : 1;
    R.color(0.35, 0.75, 1, 0.1 * a, 1); R.soft(q.x, q.y, r * 1.5);
    R.color(0.5, 0.85, 1, 0.07 * a, 1); R.disc(q.x, q.y, r * 0.96);
    let x0 = 0, y0 = 0;
    for (let i = 0; i <= n; i++) { // радужная плёнка
      const h = (i / n) * TAU, x = q.x + Math.cos(h) * r * (1 + w), y = q.y + Math.sin(h) * r * (1 - w);
      if (i) {
        U.film(1.2 + 0.9 * Math.sin(h * 2 + t * 0.9 + q.ph), FILM);
        R.color(0.45 + 0.6 * FILM[0], 0.75 + 0.4 * FILM[1], 0.9 + 0.4 * FILM[2], 0.8 * a * fade * (1 - 0.35 * R.solo), 1);
        R.line(x0, y0, x, y, 1.8);
      }
      x0 = x; y0 = y;
    }
    R.color(1, 1, 1, 0.75 * a, 1); R.disc(q.x - r * 0.45, q.y - r * 0.5, r * 0.12);
    R.color(1, 1, 1, 0.3 * a, 1); R.soft(q.x - r * 0.4, q.y - r * 0.45, r * 0.34); R.disc(q.x + r * 0.5, q.y + r * 0.48, r * 0.06);
  };
  // Струя — лента воды: у носа шире, к хвосту сходит на нет и рвётся на капли. Голубая и без белого ядра, чтобы не
  // спутать с мячом
  const WATER = [[8, 0.1, 0.42, 0.85, 0.5, 0], [4.4, 0.42, 0.78, 1, 0.75, 0], [1.6, 0.8, 0.95, 1, 0.7, 1]], EMBER = [[10, 1, 0.2, 0.02, 0.35, 1], [5, 1, 0.45, 0.08, 0.7, 1], [2, 1, 0.85, 0.5, 0.9, 1]];
  function drawJet(j) {
    const p = j.path, n = p.length / 2;
    const hot = j.kind === 'ember';
    for (const [w, r, g, b, al, add] of hot ? EMBER : WATER) {
      let x0 = j.x, y0 = j.y;
      for (let i = n - 1; i >= 0; i--) {
        const k = (i + 1) / (n + 1), x = p[i * 2], y = p[i * 2 + 1];
        R.color(r, g, b, al * k, add); R.line(x0, y0, x, y, Math.max(0.6, w * k * (0.85 + 0.15 * Math.sin(i * 2.3 + j.t * 60))));
        x0 = x; y0 = y;
      }
    }
    if (hot) R.color(1, 0.75, 0.3, 1); else R.color(0.42, 0.78, 1, 0.85);
    R.disc(j.x, j.y, hot ? 4 : 2.6);
  }
  Pals.draw = (G, t) => {
    R.lit(0);
    const kids = AK.Shoal.colors(G.fishes.some(f => f.role === 'fry') ? 'fry' : 'keeper');
    for (const q of G.fry) Pals.mini(q, Pals.grow(G), kids, q.out ? clamp(1.1 - q.out, 0, 1) : 1);
    for (const j of G.jets) drawJet(j);
  };
  Pals.drawBubbles = (G, t) => { R.lit(0); for (const q of G.bubs) Pals.bubble(q, t); };

  AK.Pals = Pals;
})(window.AK);
