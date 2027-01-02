'use strict';
// Игровая логика: фиксированный шаг физики 120 Гц с подшагами для мяча (без туннелирования),
// импульсы с трением и вращением, эффект Магнуса, притяжение кирпичей, обломки-твёрдые тела,
// которые ловятся ракеткой, бонусы, лазеры, взрывы, боссы (boss.js) и их снаряды.
(function (AK) {
  const { U, P, A } = AK;
  const fx = AK.Shards.rng, vfx = AK.Blast.rng; // vfx — только для красоты: осколки падают в воду и качают мяч, а искры взрыва — нет
  const { clamp, TAU } = U;
  const Wt = AK.Water;
  const W = 720, H = 960, HUD = 56, WALL = 16;
  const L = WALL, RX = W - WALL, T = HUD + WALL;
  const PADDLE_Y = 900, STEP = 1 / 120;
  // Размеры: мяч, ракетка (половина ширины обычной и широкой, радиус торца), во сколько раз крупнее бонусы
  // с надписями и кирпичи. На телефоне поле ужато вдвое, поэтому там размеры BIG (G.big ставит main.js); новые
  // берутся с начала уровня. В ручных уровнях мяч всегда обычный: проходы в них нарисованы под него.
  const NORMAL = { ball: 8, hw: 44, wide: 76, r: 11, item: 1, brick: 1 };
  const BIG = { ball: 11, hw: 58, wide: 92, r: 14.5, item: 1.45, brick: 1.45 };
  const tell = (what, arg) => AK.Badges.on(what, G, arg); // нашивки (badges.js)
  let sub = 1; // длина текущего шага в обычных шагах: в замедлении меньше единицы (см. SLOW)
  const KM = 0.0045;          // коэффициент эффекта Магнуса
  // Осколки разбитых кирпичей падают с сопротивлением воздуха — не камнем, а так, чтобы их можно было
  // поймать ракеткой. За каждый пойманный — очки, а поимки подряд, без долгих пауз, их умножают.
  const SHARD_G = 1000, SHARD_DRAG = 2.6;     // скорость падения выходит на SHARD_G / SHARD_DRAG ≈ 385 px/s
  // Сами осколки не исчезают: упавшие на кирпичи лежат, пока те целы, утонувшие уходят за нижний край экрана.
  // Когда их больше SHARD_MAX, старые соскальзывают с кирпичей и падают; SHARD_HARD — крайний предел.
  const SHARD_MAX = 200, SHARD_HARD = 420;
  const SHARD_PTS = { normal: 10, strong: 15, explosive: 20, glass: 5, armor: 15, regen: 15, crystal: 30, phase: 15, forge: 25, maker: 25, agate: 15, quartz: 20 };
  // Кирпич разваливается на 4–8 кусков, но очков, серии и убыли воды от него столько, сколько от SHARD_SHARE
  // (у треугольников и прямоугольников — от 3 и 4): на столько делится всё, что дают его осколки.
  const SHARD_SHARE = 6;
  const SHARD_CROWD = 130;                    // осколков на поле, при которых кирпичи бьются уже на куски покрупнее
  const STREAK_GAP = 1.2;                     // с между поимками, после которых серия прерывается
  const STREAK_MAX = 3;                       // предельный множитель серии
  // Притяжение кирпичей по закону всемирного тяготения. Масса = площадь × плотность материала;
  // постоянная подобрана так, чтобы у ракетки поле полного уровня было около 280 px/s², а у стальных
  // кирпичей мяч, пролетая вплотную, сворачивал на десятки градусов.
  const GCONST = 800;
  const DENSITY = { normal: 0.8, explosive: 0.6, steel: 6, glass: 0.45, crystal: 1.4, phase: 0.5, // прочные, живые
    door: 6, switch: 6, gate: 0.3, mirror: 6, key: 0.9, heart: 1.2, forge: 1.2, maker: 1.2, pusher: 6, ram: 6, cannon: 6, fan: 6, bumper: 6, gong: 6, grate: 6, chute: 6, tap: 6,
    basalt: 1.1, agate: 1.1, quartz: 1.1, statue: 6 }; // жеода (geode.js)
                              // и бронированные: 0.8 + 0.5 за каждую единицу прочности
  const TOUGH = { strong: 1, regen: 1, armor: 1 };
  // Неразбиваемые: сталь, механизмы головоломок (puzzle.js) — дверь, переключатель, ворота, зеркало — и машины (gear.js):
  // пресс с плитой, пушка, вентилятор, бампер, решётка. В счёт уровня не идут, мяч от них отскакивает со звоном.
  const FIXED = { steel: 1, door: 1, switch: 1, gate: 1, mirror: 1, pusher: 1, ram: 1, cannon: 1, fan: 1, bumper: 1, gong: 1, grate: 1, chute: 1, tap: 1, statue: 1 };
  // Удары выбивают из стали массу: m *= exp(-j / STEEL_WEAR), j — импульс удара. Обычный удар уносит
  // несколько процентов, а мяч, улёгшийся в ямку между стальными кирпичами, своим давлением стачивает её
  // за пару секунд и выкатывается.
  const STEEL_WEAR = 15000;
  const STEEL_ROUGH = 0.07;   // разброс нормали при ударе о сталь, рад (±4°)
  const WELL_BOOST = 0.15;    // на сколько мяч может разогнаться в колодце сверх скорости у ракетки (см. fallSpeed2)
  const FALL_MAX = 1.8;       // в глубоком колодце путь гнётся как при такой скорости падения, в долях скорости у ракетки
  // Приманка. Если мяч долго не попадает по кирпичам — обычно когда их осталось один-два, — бьющиеся кирпичи
  // начинают притягивать его сильнее: к их массе добавляется прибавка, которая растёт со временем без
  // попаданий. Она делится поровну между ними, так что последний кирпич тянет так же, как двадцать вместе.
  // Попадание её снимает. Тянет и при выключенном притяжении кирпичей: это помощь, а не физика уровня.
  const LURE_T0 = 6;          // с без попаданий, после которых появляется приманка
  const LURE_FEW = 4, LURE_T1 = 2.2;
  const LURE_RAMP = 8;        // ещё через столько секунд прибавка к Gm доходит до LURE_GM и растёт дальше как t²
  const LURE_GM = 5e7;        // ≈ сотня обычных кирпичей; в симуляции последний кирпич сбивается в среднем за ~14 с
  const LURE_MAX = 4;         // предел прибавки — в долях LURE_GM
  // Магнит. Пока зажата кнопка (если нет лазера — тогда она стреляет), ракетка заворачивает мячи к себе:
  // поворачивает их скорость к ближайшей точке своей верхней кромки, не меняя величины, — до MAG_W рад/с
  // и вдвое медленнее на расстоянии MAG_R. Сила притяжения тут не годится: скорость мяча держит regulate,
  // и мяч, летящий прямо вверх, только тормозился бы и тут же разгонялся снова. Ближе MAG_NEAR к ракетке
  // магнит слабеет до нуля: иначе отскочивший мяч тут же заворачивался бы обратно и дребезжал на ней,
  // а так описывает петлю в несколько сотен пикселей и возвращается. Ушедший ниже ракетки магнит не достаёт.
  const MAG_W = 6, MAG_R = 300, MAG_NEAR = 160;
  // Вода (water.js). Ракетка всегда плавает: у кромки её держит пружина плавучести FLOAT_K (центр — на PADDLE_DRAFT
  // ниже кромки), так что она качается на волнах, проседает от ударов мяча (PADDLE_KICK от импульса удара)
  // и поднимается вместе с водой — места до кирпичей становится меньше. Ушла вода — ракетка ложится на дно,
  // на PADDLE_SINK ниже обычного. Мяч с ракетки на воде мокрый.
  // Осколок, упавший в воду, поднимает её на свой объём — SHARD_VOL (в головоломках POOL_VOL) px на каждые 100 px² площади; в воде осколки
  // и бонусы тонут медленно, их можно догнать. Пойманный осколок забирает WATER_CATCH px, а выловленный из воды —
  // ещё и свой объём. Взрыв выпаривает WATER_BOIL px.
  const PADDLE_DRAFT = 0, PADDLE_SINK = 14, PADDLE_KICK = 0.06, FLOAT_K = 70, FLOAT_C = 4.2;
  // На кораблях море поднимают прежде всего кирпичи, которые игрок разбил сам (SHIP_VOL): рухнувшая вещь и плиты, осыпавшиеся от рёва
  // босса, уходят на дно (k.sunk) и дают SUNK_VOL — иначе каждый обвал разом поднимал бы ракетку под самые плиты.
  const SHARD_VOL = 0.28, POOL_VOL = 0.35, WATER_CATCH = 0.5, WATER_BOIL = 8, SHIP_VOL = 1.35, SUNK_VOL = 0.4;
  const SHARD_G_WET = 110, SHARD_DRAG_WET = 6, SHARD_DIVE = 0.4; // SHARD_DIVE — какую долю скорости оставляет удар о воду
  // Боссы (boss.js) стреляют в ракетку. Мяч и лазер снаряд сбивают (SHOT_PTS очков), вода гасит, а попавший
  // в ракетку оглушает её на STUN с: она еле ползёт за курсором (пружина STUN_K вместо обычной), и мяч легко
  // упустить. Сердце босса за один удар теряет не больше CORE_HIT — огненный мяч не убивает его с налёта.
  const STUN = 1.1, STUN_K = 90, SHOT_PTS = 25, CORE_HIT = 2;
  const BITTEN = 6, BIT_K = 0.68; // надкушенная удильщиком ракетка: сколько с она короче и во сколько раз
  // Под застывшей лавой (gear.js) ракетка движется не быстрее CRUST_V px/s; пока корка тонкая — ещё на CRUST_EASE быстрее
  const CORD_HIT = 3;       // больше стольких ударов разом пуповина живого корабля не теряет (flesh.js)
  const SLIME_V = 520;      // px/s: быстрее ракетка в слизи живого корабля не едет
  const CRUST_V = 190, CRUST_EASE = 1100;
  // Взгляд Горгоны обращает ракетку в камень на STONE с: она стоит как вкопанная (мяч от неё отскакивает),
  // не стреляет и не тянет магнитом, а в воде сидит на STONE_DRAFT px глубже. Каменеет она не сразу: взгляд
  // должен продержаться на ней STARE с (вне луча набранное спадает вдвое быстрее), так что рывок сквозь луч
  // проходит безнаказанно. Оттаяв, ракетка осыпается крошкой и ещё STONE_IMM с не каменеет снова.
  const STONE = 1.25, STONE_IMM = 1.6, STONE_DRAFT = 5, STARE = 0.5;
  const SHOT_R = { fire: 9, spore: 7, dart: 6, fry: 8, feather: 8, ball: 8, ink: 9, rock: 10, bomb: 13 };
  const SHOT_G = { ball: 420, ink: 260, rock: 380, bomb: 230 }; // летят по дуге: ядра Галеона, чернила Наутилуса, камни Колосса; бомбы ежа (crew.js)
  // Покачиваются на лету: рыбёшки Удильщика виляют, перья Феникса планируют; [размах px, частота рад/с]
  const SHOT_SWAY = { fry: [26, 5.5], feather: [62, 2.3] };
  // Особые кирпичи (levelgen.js). Живой, если его не добить за REGEN_T с, зарастает одной трещиной, и так до
  // целого, но всего он зарастает не больше двух раз, а трёхударный — одного (k.sap): больше четырёх ударов он не
  // берёт. Иначе последний живой кирпич, по которому мяч попадает реже раза в REGEN_T с (приманка тянет мяч лишь
  // через LURE_T0), не добить никогда. Призрак PHASE_ON с виден, за PHASE_FADE гаснет, PHASE_OFF с его нет — мяч
  // проходит насквозь, — и так же проявляется; твердеет он, только когда в нём нет мяча.
  const REGEN_T = 3.2;
  const PHASE_ON = 3.4, PHASE_FADE = 0.45, PHASE_OFF = 1.7, PHASE_T = PHASE_ON + PHASE_OFF + 2 * PHASE_FADE;
  const ZONE_B = AK.LevelGen.bounds.B;
  const CLEAR_T = 2.6; // уровень пройден: пауза до следующего

  const G = {
    W, H, L, R: RX, T, HUD, WALL, PADDLE_Y, STEP,
    state: 'serve', demo: true, paused: false, time: 0, lag: 0, acc: 0, // lag — на сколько замедления отстали часы игры от настоящих
    pace: 1, slo: { pace: 1, hold: 0, used: 0, rest: 0, on: false, last: false }, // ход времени; замедление взрывов и последнего удара (blastPace)
    gravity: true, gview: 1,
    big: false, size: NORMAL,
    rally: 0, // с мяч в игре
    dry: 0, lure: 0, lureEach: 0, // с без попаданий; прибавка к Gm всего и на каждый бьющийся кирпич
    magnet: 0, magLock: false,    // сила магнита 0…1; кнопка, которой запустили мяч, магнит не включает
    score: 0, lives: 3, level: 1, seed: 1, combo: 0, prevGen: null,
    shake: 0, flash: 0, aberr: 0,
    bricks: [], balls: [], debris: [], particles: [], powerups: [], lasers: [], waves: [], explQ: [], popups: [], blasts: [],
    shots: [], boss: null, fishes: [], food: [], jets: [], bubs: [], fry: [],
    gears: [], stones: [], arcs: [], mobs: [], wrecks: [], ufo: null, goal: 0, // машины и камни от лавы (gear.js), монстры и тарелка (ufo.js)
    streak: { n: 0, t: -9 },
    pw: { expand: 0, slow: 0, laser: 0, fire: 0, sticky: 0 },
    input: { x: W / 2, fire: false, held: false, steer: false, point: null }, // steer — прижат только палец, ведущий ракетку: без магнита; point — куда показали, целясь с липкой ракетки
  };

  const rand = (a, b) => a + Math.random() * (b - a);
  const pan = x => ((x / W) * 2 - 1) * 0.8;
  const sfx = (name, ...args) => { if (!G.demo && !G.end?.shown && A[name]) A[name](...args); };

  // ---------- Создание ----------
  function makeBrick(s) {
    const local = s.local;
    const b = {
      local, inset: P.inset(local, s.bevel || 4.5), bevel: s.bevel || 4.5, orient: Math.sign(P.signedArea(local)) || 1,
      circle: s.circle || 0, n: local.length / 2, rad: Math.max(P.radius(local), s.circle || 0),
      world: new Float32Array(local.length), worldIn: new Float32Array(local.length),
      bx: s.x, by: s.y, bang: s.ang || 0, x: s.x, y: s.y, ang: s.ang || 0, vx: 0, vy: 0, w: 0,
      motion: s.motion || null, kind: s.kind, hp: s.hp, maxHp: s.hp, plus: s.plus || 0, color: s.color, note: s.note,
      flash: 0, cracks: [], alive: true, dirty: true, phase: Math.random() * TAU, boss: s.boss || null,
      armor: s.armor || null, took: 0, fixed: 0, guard: null, heal: 0, sap: s.hp > 2 ? 1 : 2, vis: 1, phOff: s.phOff || 0,
      food: !!s.food, vital: !!s.vital, mat: s.mat || null, // важный для босса (золота в нём не бывает); материал кирпича босса
      mine: !!s.mine, t0: s.t0 || 0, // кирпич шахты (mine.js): стоит в координатах шахты, движение — с t0
      pz: s.pz ? Object.assign({}, s.pz) : null, // механизм головоломки (puzzle.js)
      gear: s.gear ? Object.assign({}, s.gear) : null, melt: 0, // машина или её кирпич (gear.js); насколько оплавлен лавой
      esc: null, // кирпич из свиты босса (escort.js)
      flesh: s.flesh || null, tissue: s.tissue || null, coat: s.tissue === 'slime' ? 1 : 0, // живая плоть: роль в органе, ткань и слизь на ней (flesh.js)
    };
    const area = s.circle ? Math.PI * s.circle * s.circle : Math.abs(P.signedArea(local));
    b.mass = b.mass0 = area * (s.density || (TOUGH[s.kind] ? 0.8 + 0.5 * (s.hp - b.plus) : DENSITY[s.kind]));
    b.gm = GCONST * b.mass;
    b.soft2 = (0.5 * b.rad) ** 2;
    pose(b, 0);
    return b;
  }

  // Ускорение от притяжения кирпичей: a = Σ Gm·d / (d² + ε²)^{3/2}. Смягчение ε: масса распределена
  // по кирпичу, а не собрана в точку; снаружи кирпича это почти точный закон 1/r².
  // Масса мяча сокращается — от неё ускорение не зависит. Кирпичи закреплены, мяч их не сдвигает.
  // К Gm бьющихся кирпичей добавляется приманка. base — с собственной массой кирпичей, lure — с приманкой.
  const brickGm = (k, base, lure) => (base && !k.nograv ? k.gm : 0) + (lure && !FIXED[k.kind] ? G.lureEach : 0);
  G.field = function (x, y, out, base = true) {
    let ax = 0, ay = 0;
    const lure = G.lureEach;
    for (const k of G.bricks) {
      if (!k.alive || k.y + k.rad < T) continue; // ещё за верхней стенкой (шахта) — не тянет
      // то же, что brickGm: здесь самое горячее место игры, и вызов на каждый кирпич заметен
      let gm = base && !k.nograv ? k.gm : 0;
      if (lure && !FIXED[k.kind]) gm += lure;
      if (!gm) continue;
      const dx = k.x - x, dy = k.y - y, d2 = dx * dx + dy * dy + k.soft2;
      const f = gm / (d2 * Math.sqrt(d2));
      ax += dx * f; ay += dy * f;
    }
    out[0] = ax; out[1] = ay;
    return out;
  };
  // Потенциал того же поля: φ = −Σ Gm / √(d² + ε²), поле — его антиградиент.
  G.potential = function (x, y, base = true, lure = true) {
    let u = 0;
    for (const k of G.bricks) {
      if (!k.alive || k.y + k.rad < T) continue;
      const dx = k.x - x, dy = k.y - y;
      u -= brickGm(k, base, lure) / Math.sqrt(dx * dx + dy * dy + k.soft2);
    }
    return u;
  };
  // Мяч притягивается, если включено притяжение кирпичей или действует приманка
  const pulled = () => G.gravity || G.lureEach > 0;
  G.toggleGravity = () => { G.gravity = !G.gravity; return G.gravity; };

  // Кирпич шахты: на экране он ниже своего места на то, сколько кладка спустилась (G.mine.scroll), и едет вниз
  // вместе с ней; движение отсчитывается от того, когда кусок уложили (его проверяли с этого момента).
  function pose(b, t) {
    if (b.pod) AK.Pods.place(b, G.mine); // кирпич вещи на цепях: она движется целиком (pods.js)
    else if (b.mine) {
      if (b.motion) P.pose(b.motion, b.bx, b.by, b.bang, t - b.t0, b);
      else { b.y = b.by; b.vy = 0; }
      b.y += G.mine.scroll; b.vy += G.mine.vNow;
    } else if (b.motion) P.pose(b.motion, b.bx, b.by, b.bang, t, b);
    else if (!b.dirty) return;
    if (b.oy != null) { if (b.motion) { b.y += b.oy; b.vy += b.ov; } else { b.y = b.by + b.oy; b.vy = b.ov; } } // едет вторая стена (seas.js)
    b.dirty = false;
    P.transform(b.local, b.x, b.y, b.ang, b.world);
    P.transform(b.inset, b.x, b.y, b.ang, b.worldIn);
  }

  function newPaddle() { return { x: W / 2, y: PADDLE_Y, vx: 0, vy: 0, hw: G.size.hw, r: G.size.r, cool: 0, flash: 0, stun: 0, stone: 0, stone0: STONE, stoneImm: 0, stare: 0, stareMax: STARE, crust: 0, slime: 0, bit: 0 }; }
  function newBall(x, y, vx, vy) { return { x, y, vx, vy, w: 0, ang: 0, r: G.lv.puzzle ? NORMAL.ball : G.size.ball, stuck: false, off: 0, trail: [], tt: 0, dead: false, flame: 0, burn: 0, pierce: 0 }; }
  // Где бонусы скупые: в «Классике», на кораблях и в «Жеоде» кирпичи бьёт игрок, а не они
  const scarce = () => !!(G.sea || G.mine || G.geode);
  // Горит ли мяч. Там огонь — это заряд: b.heat кирпичей мяч прожжёт и погаснет. В остальных головоломках —
  // время: b.burn у мяча, G.pw.fire — у всех сразу
  const HEAT = 3;
  const lit = G.lit = b => (scarce() ? b.heat > 0 : G.pw.fire > 0) || b.burn > 0;
  // Огонь на вид. b.torch — от феникса (tower.js): кирпичи он не прожигает, а пылает только у прицельного броска
  const ablaze = G.ablaze = b => lit(b) || b.torch > 0;
  G.HEAT = HEAT;
  // Поджечь мяч: на n кирпичей, а где бонусы щедрые — на t секунд
  G.ignite = (b, n, t) => { if (scarce()) b.heat = Math.max(b.heat || 0, n); else b.burn = Math.max(b.burn || 0, t); };

  function serve() {
    const p = G.paddle;
    const b = newBall(p.x, p.y, 0, 0);
    b.y -= p.r + b.r + 0.5;
    b.stuck = true; b.off = rand(-12, 12);
    G.balls = [b];
    if (G.focus) { G.focus.ready = true; G.focus.aim = null; G.focus.slow = 0; }
    G.serveT = 0;
    G.dry = G.rally = 0;
  }

  function resetPowers() { for (const k in G.pw) G.pw[k] = 0; }

  // mode: 'mine' — шахта (mine.js), иначе обычные уровни
  G.newGame = function (seed, demo, level = 1, mode) {
    G.demo = !!demo; G.seed = seed;
    G.mine = mode === 'mine' ? AK.Mine.create(seed) : null;
    G.challenge = mode === 'puzzle' && !G.demo;
    G.plain = mode === 'classic'; // только уровни от генератора и боссы: головоломки — в своём режиме
    if (mode === 'puzzle' && AK.Puzzle.handIndex(level) < 0) level = AK.Puzzle.levelOf(0);
    G.gold = 0; // пойманных самородков за игру
    G.level = Math.max(1, level | 0); G.score = 0; G.lives = 3; G.prevGen = null; G.paused = false;
    G.paddle = newPaddle();
    G.fishes = []; G.wrecks = []; G.loot = null;
    G.startLevel();
    tell('game');
    spawnFish(); // рыбки живут в воде всегда; наевшись золотых крошек, рыбка золотеет
  };

  G.startLevel = function () {
    G.size = G.big ? BIG : NORMAL;
    if (G.paddle) G.paddle.r = G.size.r;
    AK.LevelGen.size(G.size.brick, G.size.ball);
    G.sea = G.plain && !G.demo ? AK.Seas.at(G.level) : null; // что открыто на этом уровне «Классики» (seas.js)
    let lv = G.mine ? AK.Mine.level(G) : AK.LevelGen.generate(G.level, G.seed, G.prevGen, null, G.plain || (G.big && !G.challenge), G.sea);
    G.tower = null;
    if (lv.floors) lv = AK.Tower.enter(G, lv); // «Часовая башня»: этаж за этажом (tower.js)
    G.lv = lv; G.prevGen = lv.gen;
    AK.Voyage.mix(G, lv);
    if (G.plain && !lv.boss) { AK.LevelGen.harden(lv.bricks); AK.LevelGen.harden(lv.wave || []); }
    G.bricks = lv.bricks.map(makeBrick);
    G.puzzle = G.geode = G.disco = null;
    if (lv.puzzle) AK.Puzzle.start(G, lv);
    AK.Gear.start(G);
    AK.Seas.start(G, lv);
    AK.Flow.start(G);
    G.focus = lv.puzzle?.focus && !G.demo ? AK.Focus.create(G) : null;
    G.cav = null;
    markFood();
    AK.Lamps.start(G);
    G.end = G.lost = null;
    G.debris = []; G.particles = []; G.powerups = []; G.lasers = []; G.waves = []; G.explQ = []; G.popups = []; G.blasts = [];
    G.shots = []; G.food = [];
    G.boss = lv.boss || null;
    AK.Ufo.start(G); AK.Pump.start(G); AK.Voyage.start(G);
    if (G.boss) G.boss.bind(G.bricks, bossApi);
    if (G.tower) AK.Tower.ready(G);
    AK.Escort.start(G);
    G.streak = { n: 0, t: -9 };
    G.lure = G.lureEach = 0;
    G.magnet = 0;
    G.levelTime = 0; G.combo = 0; G.acc = 0;
    G.slo = { pace: 1, hold: 0, used: 0, rest: G.challenge ? 0 : G.slo.rest, on: false, last: false }; G.pace = 1;
    Wt.pool = !!lv.puzzle;
    Wt.reset();
    AK.Seabed.reset();
    AK.Deep.reset();
    if (!G.paddle) G.paddle = newPaddle();
    resetPowers();
    serve();
    for (const f of G.fishes) f.reset();
    AK.Pals.reset(G);
    AK.Events.start(G);
    G.state = 'serve';
    if (G.mine) AK.Mine.start(G, mineApi);
    if (lv.puzzle?.look === 'cavalry' && !G.demo) AK.Cavalry.start(G); // без мяча: ракетка стреляет (cavalry.js)
    if (G.demo) return;
    tell('level');
    G.tune();
    if (G.tower) AK.Tower.banner(G);
    else if (G.mine) { const K = AK.Fleet.KINDS[G.mine.name]; AK.UI.banner(AK.T('FALLING SHIPS') + ' · ' + AK.T(K.name), AK.T(K.hint) + ' · ' + AK.T('{0} m to the bridge', AK.Mine.toBridge(G)), 3.6); }
    else if (G.boss) AK.UI.banner(AK.T('BOSS · {0}', AK.T(G.boss.name)), bossHint(AK.T('Level {0}', G.level), G.boss), 3.2);
    else if (G.focus) AK.UI.banner(AK.T(lv.title).toUpperCase(), AK.T(lv.hint), 3.2);
    else if (lv.puzzle) AK.UI.banner(AK.T('LEVEL {0}', G.level), AK.T(lv.hint), 4.2);
    else {
      const h = lv.hint ? AK.T(lv.hint) : G.gears.length && G.sea?.hand ? null : AK.Gear.hint(G);
      AK.UI.banner(AK.T('LEVEL {0}', G.level), h || AK.T(lv.title), h ? 3.4 : 2.4);
    }
  };

  G.nextLevel = function () { G.level++; G.startLevel(); };

  // Музыка этого уровня (score.js): своя у каждого моря и босса, у головоломок и кораблей. Внутри моря она не
  // начинается заново, а крепнет от уровня к уровню; на втором круге морей звучит на тон выше
  G.tune = function () {
    const s = G.sea, up = s?.lap ? 2 : 0;
    if (G.tower && G.tower.floors[G.tower.n].rule !== 'sun') A.scene('puzzle'); // в башне музыка боя — только у мастера
    else if (G.cav) A.scene('cavalry');
    else if (G.mine && AK.Fleet.KINDS[G.mine.name].live && AK.Trance?.has('hive')) { if (!/wreck|fork/.test(G.mine.phase)) A.scene('hive', { boss: !!G.boss }); } // живой корабль поёт сам — и в бою, и умирая
    else if (G.boss) { const n = AK.Seas.of(G.boss.kind); A.scene('boss' + n, { up, next: G.mine ? 'ships' : 'sea' + (s ? AK.Seas.at(G.level + 1).sea : n % 10 + 1) }); }
    else if (G.mine) A.scene('ships', { stage: 1 + Math.min(G.mine.ship, 2), after: true });
    else if (s) A.scene('sea' + s.sea, { stage: s.stage, up, next: s.stage === AK.Seas.STAGES - 1 ? 'boss' + s.sea : null });
    else if (G.geode) AK.Geode.tune(G);
    else if (G.disco) AK.Disco.tune(G);
    else A.scene('puzzle');
  };

  // ---------- Скорость мяча ----------
  // Растёт первые пять с половиной уровней, дальше постоянна: сложность — в раскладках и механике, а не в том,
  // что за мячом не уследить. Внутри уровня мяч за RAMP_T с разгоняется ещё на RAMP. У режима Puzzle свой разгон,
  // а у головоломки может быть и своя скорость (speed в levels.js): все они пройдены и проверены
  // (tests/focus.test.cjs) именно на этих скоростях.
  // В «Классике» мяч прибавляет от моря к морю (seas.js at — speed), а внутри уровня разгоняется сильнее, зато после
  // упущенного мяча — с начала (G.rally — сколько с мяч в игре).
  const SPEED = 470, SPEED_STEP = 20, SPEED_MAX = 560, RAMP = 0.1, RAMP_PUZZLE = 0.16, RAMP_SEA = 0.25, RAMP_T = 100, RALLY_T = 80;
  function targetSpeed() {
    const base = G.sea ? G.sea.speed : (G.challenge && G.lv.puzzle.speed) || Math.min(SPEED + SPEED_STEP * (G.level - 1), G.challenge ? Infinity : SPEED_MAX);
    const ramp = 1 + (G.sea ? Math.min(G.rally / RALLY_T, 1) * RAMP_SEA : Math.min(G.levelTime / RAMP_T, 1) * (G.challenge ? RAMP_PUZZLE : RAMP));
    return base * ramp * AK.Voyage.swift(G) * AK.Flow.ease(G, 1.3, 0.8) * (G.pw.slow > 0 ? 0.7 : 1);
  }

  // Притяжение гнёт путь мяча так же, как путь честно падающего тела, которое на линии ракетки летит с tgt:
  // кривизна пути — поперечная сила / v², где v² = tgt² + 2(φ ракетки − φ) — квадрат скорости такого тела здесь.
  // Сама скорость мяча вдоль пути почти постоянна: в колодце он разгоняется лишь на WELL_BOOST. С полной
  // скоростью падения — у тяжёлых кирпичей вдвое, у приманки вшестеро выше — мяч, выбираясь из колодца
  // к ракетке, у всех на глазах тормозил бы. Путь от скорости не зависит, и раз v здесь — функция одного φ,
  // это геодезическая, как луч света в неоднородной среде: движение обратимо, энергия не утекает, и сталь
  // не захватывает мяч, как захватывала бы, если бы скорость падения просто срезали.
  // φ ракетки — потенциал посередине её линии (G.phiRef, раз за шаг). v зажата между tgt (где потенциал выше,
  // чем там: края линии ракетки, поле над низко пикирующим боссом) и FALL_MAX·tgt — в глубоком колодце путь
  // гнётся сильнее, чем у честного падения, так притяжение тяжёлых кирпичей заметнее. С приманкой потолка нет:
  // с ним вокруг последнего кирпича появляется кольцо круговых орбит, по которому мяч подолгу кружит, не попадая.
  // b.fallRamp — v не упёрлась в пределы, и мяч разгоняется вдоль пути.
  function fallSpeed2(b, tgt) {
    const v2 = tgt * tgt + 2 * (G.phiRef - G.potential(b.x, b.y, G.gravity, true));
    const hi = G.lureEach ? Infinity : (FALL_MAX * tgt) ** 2;
    b.fallRamp = v2 > tgt * tgt && v2 < hi;
    return clamp(v2, tgt * tgt, hi);
  }

  // Попадание по бьющемуся кирпичу сразу снимает приманку. Мяч, который в её колодце разогнался, после удара
  // летит с обычной скоростью — иначе он долетел бы до ракетки пулей.
  function unlure(b) {
    G.dry = 0;
    if (b) { b.idle = 0; b.straight = !!b.sure; }
    if (!G.lure) return;
    G.lure = G.lureEach = 0;
    if (!b) return;
    const sp = Math.hypot(b.vx, b.vy), cap = targetSpeed() * 1.15;
    if (sp > cap) { b.vx *= cap / sp; b.vy *= cap / sp; }
  }

  // fall2 — квадрат скорости падения из fallSpeed2 (0 — притяжения нет)
  function regulate(b, dt, fall2) {
    if (b.pierce > 0) return; // снаряд пушки летит прямо и не тормозит
    const sp = Math.hypot(b.vx, b.vy) || 1;
    const base = targetSpeed() * AK.Flow.up(G, b) * (b.gunk > 0 ? AK.Flesh.drag(b) : 1), tgt = fall2 ? base * (1 + WELL_BOOST * (1 - base * base / fall2)) : base;
    // Лишнюю скорость (толчок взрыва, удар подвижного кирпича) гасим быстрее, чем добираем недостающую:
    // разгон после удара выглядит естественно, а долгое торможение в полёте — нет.
    const ns = sp + (tgt - sp) * (1 - Math.exp(-dt * (sp > tgt && !(b.spat > 0) ? 5 : 1.8))); // выплюнутый ртом (flesh.js) летит быстро дольше
    b.vx *= ns / sp; b.vy *= ns / sp;
    if (b.precise || b.sure) return;
    const minVy = ns * AK.Flow.climb(G, b);
    if (Math.abs(b.vy) < minVy) {
      const s = b.vy < 0 || b.vy === 0 ? -1 : 1;
      b.vy += (s * minVy - b.vy) * (1 - Math.exp(-dt * 6));
      b.vx = U.sign(b.vx) * Math.sqrt(Math.max(ns * ns - b.vy * b.vy, 0));
    }
    // Трение о грани гасит горизонтальную скорость, и мяч мог навсегда уйти в вертикальный пинг-понг
    // между сталью и стенкой — держим хотя бы небольшой наклон.
    const minVx = ns * 0.08;
    if (Math.abs(b.vx) < minVx) {
      b.vx = (b.vx < 0 || (b.vx === 0 && Math.random() < 0.5) ? -1 : 1) * minVx;
      b.vy = (b.vy < 0 ? -1 : 1) * Math.sqrt(ns * ns - minVx * minVx);
    }
    b.w = clamp(b.w * Math.exp(-dt * 0.5), -120, 120);
  }

  function launch(b) {
    if (G.focus) G.focus.strokes++;
    const p = G.paddle, sp = targetSpeed();
    const caught = !!b.held, a = AK.Sticky.angle(G, b) + (caught ? 0 : rand(-0.06, 0.06)); // с присосок — ровно по лучу
    b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
    b.w = caught ? 0 : -p.vx * 0.02; b.stuck = false;
    if (caught) AK.Sticky.free(b);
    else if (G.gift && !G.demo && !G.focus) G.powerups.push({ type: G.gift, x: clamp(p.x, G.L + 60, G.R - 60), y: p.y - 330, vx: 0, vy: -40, a: 0, t: 0 }); // ?bonus=… — сразу он
    sfx(caught ? 'unstick' : 'launch', pan(b.x));
    G.state = 'play';
    if (!caught) AK.Voyage.launched(G, b);
  }
  G.targetSpeed = targetSpeed;

  // ---------- Эффекты ----------
  const HOT = [1, 0.6, 0.2]; // цвет огня
  const KEEN_COL = [1, 0.95, 0.7];
  function sparks(x, y, n, col, speed, nx, ny, spread) {
    for (let i = 0; i < n; i++) {
      const a = nx !== undefined ? Math.atan2(ny, nx) + fx.range(-spread, spread) : fx.range(0, TAU);
      const s = fx.range(0.25, 1) * speed;
      const life = fx.range(0.2, 0.55);
      G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: fx.range(1.2, 2.6), col, g: 700, drag: 2.2, type: 0 });
    }
  }
  // Что летит из огня: раскалённые искры, остывая от белого до красного, и угольки, которые ещё долго кружат в дыму
  function embers(x, y, size, hue) { // hue — цвет взрыва (blast.js)
    const k = 1 / Math.max(1, G.particles.length / 250); // рвётся целая цепочка — на каждый взрыв поменьше
    for (let i = 0; i < 30 * k; i++) {
      const a = vfx.range(0, TAU), s = (120 + 560 * vfx() ** 1.6) * size, life = vfx.range(0.25, 0.75);
      G.particles.push({ x: x + Math.cos(a) * 14 * size, y: y + Math.sin(a) * 14 * size, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life, max: life, size: vfx.range(1.4, 3), col: HOT, hue, hot: true, g: 520, drag: 2.6, type: 0 });
    }
    for (let i = 0; i < 16 * k; i++) {
      const a = vfx.range(0, TAU), s = vfx.range(40, 240) * size, life = vfx.range(0.7, 1.7);
      G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, life, max: life, size: vfx.range(1, 1.9), col: HOT, hue, g: -45, drag: 2.4, type: 4, ph: vfx.range(0, TAU) });
    }
    // горящие куски: летят далеко, за каждым тянется пламя
    for (let i = 0; i < 5 * k; i++) {
      const a = vfx.range(0, TAU), s = vfx.range(190, 380) * size, life = vfx.range(0.55, 0.95);
      G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 90, life, max: life, size: vfx.range(1.8, 2.8), col: HOT, hue, g: 420, drag: 1, type: 5, tr: [], tt: 0 });
    }
  }
  function puff(x, y, col, size, life, type = 1) {
    G.particles.push({ x, y, vx: 0, vy: type === 2 ? -30 : 0, life, max: life, size, col, g: 0, drag: 1, type, glare: type === 1 });
  }

  // ---------- Кирпичи ----------
  // Точка поля в координатах кирпича
  function toBrick(k, x, y) {
    const c = Math.cos(k.ang), s = Math.sin(k.ang), dx = x - k.x, dy = y - k.y;
    return [dx * c + dy * s, dy * c - dx * s];
  }
  // Кирпич трескается по тем линиям, по которым потом развалится (shards.js)
  // От удара в (px, py) из трещин сыплется каменная крошка, а если остался один удар — вылетает кусок
  function addCrack(k, px, py) {
    const [hx, hy] = toBrick(k, px, py), had = k.cracks.length, stone = k.kind !== 'crystal' && !k.boss && !k.gear?.k && k.pz?.geo == null;
    AK.Shards.crack(k, hx, hy, G.debris.length > SHARD_CROWD);
    if (k.kind === 'explosive') return;
    if (stone) { crumbs(k, k.cracks.slice(had), 2, (k.x - px) * 2, 0); puff(px, py, AK.Shards.raw(k.color), 13, 0.4, 2); }
    if (k.hp !== 1 || !AK.Shards.broken(k)) return;
    const q = AK.Shards.knock(k, hx, hy);
    if (q) spawnDebris(k, (px - k.x) * 3, (py - k.y) * 4, { x: px, y: py }, q);
  }
  // Крошка из линий излома, по n крупинок из каждой
  function crumbs(k, lines, n, ivx, ivy) {
    const col = AK.Shards.raw(k.color), c = Math.cos(k.ang), s = Math.sin(k.ang);
    for (const l of lines) for (let j = 0; j < n; j++) {
      const i = 2 * ((fx() * (l.length / 2)) | 0), rx = l[i] * c - l[i + 1] * s, ry = l[i] * s + l[i + 1] * c;
      const life = fx.range(0.35, 0.75), v = fx.range(0.7, 1);
      G.particles.push({ x: k.x + rx, y: k.y + ry, vx: k.vx + rx * 5 + fx.range(-60, 60) + ivx * 0.15, vy: k.vy + ry * 5 + fx.range(-90, 30) + ivy * 0.15,
        life, max: life, size: fx.range(0.8, 1.9), col: col.map(x => x * v), g: 900, drag: 1.5, type: 3 });
    }
  }

  const STEEL = [0.72, 0.77, 0.86];
  const SCORE = { normal: 50, strong: 60, explosive: 100, steel: 0, glass: 30, armor: 70, regen: 60, crystal: 150, phase: 80,
    door: 0, switch: 0, gate: 0, mirror: 0, key: 120, heart: 300, forge: 300, maker: 400, pusher: 0, ram: 0, cannon: 0, fan: 0, bumper: 0, gong: 0, grate: 0, chute: 0, tap: 0, statue: 0, basalt: 40, agate: 80, quartz: 120 };

  // Ребро кирпича, о которое пришёлся удар с нормалью (nx, ny): то, чья внешняя нормаль к ней ближе всего
  function edgeOf(k, nx, ny) {
    const w = k.world, n = k.n;
    let best = 0, bd = -2;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      const ex = w[j * 2] - w[i * 2], ey = w[j * 2 + 1] - w[i * 2 + 1], l = Math.hypot(ex, ey) || 1;
      const d = (k.orient * (ey * nx - ex * ny)) / l;
      if (d > bd) { bd = d; best = i; }
    }
    return best;
  }
  // Удар пришёлся в броню (сталь — вся броня)
  const armored = G.armored = (k, nx, ny) => !!FIXED[k.kind] || k.tin === true || (k.armor !== null && k.armor[edgeOf(k, nx, ny)]);
  // Мяч или лазер попал в сталь: звон и искры, кирпич цел. Но броню кирпича сбивает первый же удар — дальше он бьётся
  // с любой стороны (поэтому лишний удар всегда один)
  function armorHit(k, px, py, power, nx, ny, ball) {
    k.flash = 0.6;
    if (k.kind === 'statue') return; // золото поёт само (geode.js)
    if (k.armor) {
      strip(k, nx, ny);
      unlure(ball);
      G.combo++; G.score += 10;
    }
    if (ball && ball.wet > 0) Wt.spray(px, py, nx, ny, ball.wet);
    sfx('steel', power, pan(px));
    sparks(px, py, 7, [0.8, 0.9, 1], 380, nx, ny, 0.9);
  }

  // Броня отлетает: каждая пластина — сама по себе, кувыркаясь, в сторону своего ребра и чуть за мячом (−nx, −ny)
  function strip(k, nx, ny) {
    const w = k.world, n = k.n, on = k.armor;
    k.armor = null;
    for (let i = 0; i < n; i++) {
      if (!on[i]) continue;
      // короткие рёбра подряд (дуга) — одна пластина
      let j = i;
      while (j + 1 < n && on[j + 1] && Math.hypot(w[(j + 1) * 2] - w[i * 2], w[(j + 1) * 2 + 1] - w[i * 2 + 1]) < 20) j++;
      const e = (j + 1) % n, ax = w[i * 2], ay = w[i * 2 + 1], bx = w[e * 2], by = w[e * 2 + 1], l = Math.hypot(bx - ax, by - ay) || 1;
      const x = (ax + bx) / 2, y = (ay + by) / 2, ox = (k.orient * (by - ay)) / l, oy = (-k.orient * (bx - ax)) / l, v = fx.range(110, 190);
      const life = fx.range(0.9, 1.2);
      G.particles.push({ x: x + ox * 3, y: y + oy * 3, vx: k.vx + ox * v + nx * 60 + fx.range(-50, 50), vy: k.vy + oy * v + ny * 60 - 70, life, max: life,
        size: l, a: Math.atan2(by - ay, bx - ax), w: fx.range(5, 11) * (fx() < 0.5 ? -1 : 1), col: STEEL, g: 800, drag: 0.6, type: 7 });
      i = j;
    }
  }

  function damageBrick(k, dmg, px, py, ivx, ivy, power, nx, ny, ball) {
    if (k.pod) AK.Pods.bump(k, px, py, ivx, ivy); // вещь на цепях качнулась
    if (k.tissue === 'cord') dmg = Math.min(dmg, CORD_HIT); // и огнём с одного раза не пережечь
    if (k.guard && AK.Crew.cover(G, k, dmg, px, py, ivx, ivy)) return; // закрыт панцирником
    if (G.tower && (k.mini || k.pz?.treat) && AK.Tower.hit(G, k, ball, px, py)) return; // заводная игрушка или её приманка
    k.flash = 1;
    if (k.esc && AK.Escort.hit(G, k, ivx, ivy)) { unlure(ball); G.combo++; return; } // глыба Колосса: улетела, а не разбилась
    k.heal = 0;
    if (ball && ball.wet > 0) Wt.spray(px, py, nx, ny, ball.wet);
    if (k.pz?.aimed && G.focus && ball && !ball.precise && !FIXED[k.kind]) { sfx('clang', pan(px)); return; } // гиря весов (shove.js): только прицельным
    if (k.kind === 'steel') {
      if (k.pz && G.puzzle) AK.Puzzle.hit(G, k, pzApi, ball);
      k.mass *= Math.exp(-power / STEEL_WEAR);
      k.gm = GCONST * k.mass;
      sfx('steel', power, pan(px));
      sparks(px, py, 7, [0.8, 0.9, 1], 380, nx, ny, 0.9);
      return;
    }
    if (FIXED[k.kind]) { armorHit(k, px, py, power, nx, ny, ball); if (G.puzzle) AK.Puzzle.hit(G, k, pzApi, ball); if (k.gear) AK.Gear.hit(G, k, ball); return; }
    if (G.puzzle) G.puzzle.idle = 0;
    if (k.boss === 'core') {
      dmg = AK.Escort.ward(G, k, Math.min(dmg, CORE_HIT), px, py);
      if (!dmg) { unlure(ball); G.combo++; return; } // щит принял удар на себя
    }
    k.hp -= dmg;
    if (k.hp <= 0 && k.boss === 'core' && G.boss.cheat && G.boss.cheat(k)) { finale(LAST_HOLD); return; } // Феникс: не погиб, а стал яйцом
    // из сердца босса выбивает самородок-другой
    if (k.boss === 'core' && !k.mini && ball && k.hp > 0) for (let i = 0; i < 2; i++) nugget(k, rand(-1, 1));
    unlure(ball);
    G.combo++;
    const note = Math.min(k.note + Math.floor(G.combo / 2), 14);
    if (k.hp <= 0) destroyBrick(k, ivx, ivy, power, false, note, { x: px, y: py });
    else if (k.flesh && G.mine) { G.score += 10; AK.Flesh.hurt(G, k, px, py, nx, ny, mineApi); } else {
      addCrack(k, px, py);
      G.score += 10;
      if (k.pz?.geo != null) AK.Geode.hurt(G, k); else sfx('brick', note, power, pan(px), k.hp);
      sparks(px, py, k.kind === 'crystal' || k.boss ? 6 : 2, k.color, 300, nx, ny, 1.0); // у камня вместо искр — крошка и пыль (addCrack)
      if (k.gear?.k) AK.Gear.hurt(G, k);
    }
  }

  // at — куда пришёлся удар (точка поля); без него — с той стороны, откуда толчок (ivx, ivy)
  function destroyBrick(k, ivx, ivy, power, quiet, note, at) {
    if (!k.alive) return;
    k.alive = false;
    G.fell = k;
    tell('brick', blasting);
    if (k.esc) AK.Escort.fell(G, k);
    unlure();
    const base = k.reborn && !k.again ? 0 : SCORE[k.kind] * (TOUGH[k.kind] ? k.maxHp - k.plus : 1); // за вернувшийся заряд очков уже не дают
    G.score += Math.round((base * (1 + G.combo * 0.15)) / 10) * 10;
    if (k.kind === 'explosive') { arm(k, at); if (G.puzzle) AK.Puzzle.destroyed(G, k, pzApi); return; } // рассыплется, когда рванёт
    if (k.armor) strip(k, 0, 0); // разбит с открытой стороны — пластины разлетаются вместе с осколками
    spawnDebris(k, ivx, ivy, at);
    if (k.flesh && G.mine) AK.Flesh.burst(G, k, ivx, ivy, quiet, mineApi); // плоть не пылит, а брызжет
    // вспышка короткая: видно должно быть, как кирпич разваливается
    else sparks(k.x, k.y, 5, k.color, 260);
    if (!k.soaked && !k.flesh) AK.Blast.dust(G, k.x, k.y, 26 + k.rad * 1.5, k.color, 0.8);
    if (k.kind === 'glass') sparks(k.x, k.y, 16, [0.9, 0.97, 1], 340);
    if (k.kind === 'crystal') { sparks(k.x, k.y, 22, U.hsl(G.time * 0.3, 0.9, 0.7), 420); puff(k.x, k.y, [1, 1, 1], k.rad * 3, 0.35); }
    if (!quiet && k.pz?.geo == null && !k.flesh) {
      if (k.kind === 'glass') sfx('glass', power, pan(k.x));
      else sfx('brickBreak', note != null ? note : k.note, power, pan(k.x), k.maxHp - k.plus > 1);
      if (k.kind === 'crystal') sfx('chime', pan(k.x));
    }
    if (G.puzzle) AK.Puzzle.destroyed(G, k, pzApi);
    if (k.gear?.k) AK.Gear.destroyed(G, k);
    if (!k.reborn && !k.mini && k.gear?.type !== 'print') maybeDrop(k); // из напечатанных бонусов нет: их можно печатать без конца
    if (k.food) dropFood(k);
  }
  G.destroyBrick = destroyBrick; G.damageBrick = damageBrick; G.explode = explode; G.addCrack = addCrack; // для тестов
  G.isFixed = k => !!FIXED[k.kind]; // неразбиваемый: сталь или механизм головоломки

  // Живой кирпич зарастает трещиной
  function healBrick(k, col = [0.45, 1, 0.55]) {
    k.heal = 0; k.hp++; k.sap--;
    k.cracks.splice(0, 2);
    if (k.hp >= k.maxHp) k.cracks.length = 0;
    if (k.frac) k.frac.gone = 0; // и выбитый кусок на месте
    sparks(k.x, k.y, 8, col, 150);
    puff(k.x, k.y, col, k.rad * 2, 0.4);
    sfx('heal', pan(k.x));
  }
  // Призрак: видимость vis по циклу; ghost — мяч проходит сквозь него
  function phaseBrick(k) {
    if (k.pod && k.pod.mode === 'fall') { k.vis = Math.max(k.vis, 0.5); return; } // рушится вместе со всей вещью
    let c = (G.levelTime + k.phOff) % PHASE_T;
    k.vis = c < PHASE_ON ? 1 : (c -= PHASE_ON) < PHASE_FADE ? 1 - c / PHASE_FADE : (c -= PHASE_FADE) < PHASE_OFF ? 0 : (c - PHASE_OFF) / PHASE_FADE;
    const solid = k.vis > 0.5;
    if (solid === !k.ghost) return;
    if (solid && G.balls.some(b => !b.stuck && (k.circle ? P.circleVsCircle(b.x, b.y, b.r + 2, k.x, k.y, k.circle) : P.circleVsPoly(b.x, b.y, b.r + 2, k.world, k.orient)))) return;
    k.ghost = !solid;
  }

  // Кирпич разваливается на куски (shards.js), из которых он сложен: в первый миг они стоят на своих местах,
  // трещина добегает от удара до дальних — и те отрываются чуть позже. Дальше они расходятся от середины, как
  // раздвинутая мозаика, и поворачиваются не спеша: пока летят, видно, что это был за кирпич.
  // only — вылетает лишь этот кусок, остальные держатся (addCrack)
  function spawnDebris(k, ivx, ivy, at, only) {
    if (k.beam) { AK.Pods.scatter(G.mine, k, ivx, ivy); if (k.flesh) AK.Flesh.sever(G, k, mineApi); return; } // цепь рассыпается на звенья
    const iv = Math.hypot(ivx, ivy);
    const [hx, hy] = at ? toBrick(k, at.x, at.y) : iv > 1 ? toBrick(k, k.x - (ivx / iv) * k.rad, k.y - (ivy / iv) * k.rad) : [0, 0];
    const { pieces, cuts, gone } = AK.Shards.split(k, hx, hy, G.debris.length > SHARD_CROWD);
    // Очки и вода — за кирпич, а не за число кусков: на share делится то, что даёт каждый (см. SHARD_SHARE)
    const share = Math.min(k.n, SHARD_SHARE) / pieces.length;
    const c = Math.cos(k.ang), s = Math.sin(k.ang), spread = fx.range(3.2, 4.4);
    for (const [i, q] of pieces.entries()) {
      if (only ? q !== only : gone & (1 << i)) continue; // этот вылетел раньше
      const rx = q.x * c - q.y * s, ry = q.x * s + q.y * c;
      const ex = q.x - hx, ey = q.y - hy, el = Math.hypot(ex, ey) || 1, kick = 70 * Math.exp(-el / 22) / el;
      const bvx = k.vx - k.w * ry, bvy = k.vy + k.w * rx;
      const local = AK.Shards.outline(q);
      G.debris.push({
        k, piece: q, mesh: q.view?.mesh || null, local, world: new Float32Array(local.length), x: k.x + rx, y: k.y + ry,
        vx: bvx + rx * spread + (ex * c - ey * s) * kick + ivx * 0.2 + fx.range(-14, 14),
        vy: bvy + ry * spread + (ex * s + ey * c) * kick + ivy * 0.2 - 50 + fx.range(-14, 14),
        hold: 0.05 * Math.min(1, el / (2 * k.rad)), hvx: bvx, hvy: bvy,
        a: k.ang, w: k.w + fx.range(-2.6, 2.6), r: Math.max(3, Math.sqrt(q.area / Math.PI) * 0.95), rad: q.rad,
        color: k.color, kind: k.kind, pts: Math.max(1, Math.round((SHARD_PTS[k.kind] || 10) * share)), share,
        age: 0, caught: false, loose: false, on: [], still: 0, sx: 0, sy: 0, vol: Math.min((q.area * (G.puzzle ? POOL_VOL : SHARD_VOL)) / 100, 4) * AK.Voyage.tide(G) * (!G.mine ? 1 : k.sunk ? SUNK_VOL : SHIP_VOL),
      });
    }
    for (let i = 0, n = G.debris.length - SHARD_MAX; i < n; i++) { G.debris[i].loose = true; G.debris[i].still = 0; }
    if (G.debris.length > SHARD_HARD) G.debris.splice(0, G.debris.length - SHARD_HARD);
    // крошка из трещин; у стекла и кристалла вместо неё — искры (destroyBrick)
    if (!only && k.kind !== 'glass' && k.kind !== 'crystal') crumbs(k, cuts, 1, ivx, ivy);
  }

  // ---------- Бонусы ----------
  const PU = [['expand', 3], ['multi', 3], ['slow', 2], ['laser', 2.2], ['fire', 1.4], ['sticky', 1.6], ['life', 0.6]];
  // «Классика» и корабли с бонусами скупее: втрое реже, лазер короче, жизнь дают только за босса и за корабль, «огонь» зажигает один мяч, и не
  // дольше чем на HEAT кирпичей, а «мультимяч» делит один мяч и больше MULTI_SEA не бывает: кирпичи бьёт игрок, а не они
  const PU_SEA = [['expand', 3], ['multi', 2], ['slow', 2], ['laser', 1], ['fire', 1], ['sticky', 1.5]];
  const kinds = list => (G.gift ? [[G.gift, 1]] : G.focus ? list.filter(p => p[0] !== 'sticky') : list); // в головоломках мяч и так останавливают прицелом
  const RARE = 0.38, LASER_SEA = 6;
  const MULTI_SEA = 4, MULTI_FAR = 3, FAR = 24; // в дальних морях, за уровнем FAR, мячей не больше трёх
  G.PU_COLORS = {
    expand: [0.3, 0.6, 1], multi: [1, 0.85, 0.25], slow: [0.35, 1, 0.55],
    laser: [1, 0.3, 0.35], fire: [1, 0.55, 0.12], life: [1, 0.45, 0.85], sticky: AK.Sticky.COL,
  };
  function maybeDrop(k) {
    const gem = k.kind === 'crystal' || AK.Geode.shell(k); // в жеоде бонусы — под аммонитами
    if (k.pz?.geo != null && !gem) return;
    const chance = gem ? 1 : k.maxHp - k.plus > 1 ? 0.22 : 0.12;
    if (Math.random() > (gem || !(G.sea || G.mine) ? chance : chance * RARE * AK.Voyage.luck(G) * AK.Flow.ease(G, 0.65, 1.6)) || (G.powerups.length > 5 && !gem)) return;
    G.powerups.push({ type: AK.Flow.mercy(G) ? 'life' : weighted(kinds(scarce() ? PU_SEA : PU)), x: k.x, y: k.y, vx: k.vx * 0.5 + rand(-30, 30), vy: -90, a: 0, t: 0 });
  }
  function weighted(items) {
    let s = 0; for (const it of items) s += it[1];
    let x = Math.random() * s;
    for (const it of items) { x -= it[1]; if (x <= 0) return it[0]; }
    return items[0][0];
  }
  function applyPower(type) {
    G.score += 100;
    const tight = scarce();
    if (tight && type === 'laser') { G.pw.laser = LASER_SEA; for (const b of G.balls) b.heat = 0; return; }
    if (tight && type === 'fire') {
      const b = lowest();
      G.pw.laser = 0;
      if (b) { G.ignite(b, HEAT); sfx('ignite', pan(b.x)); sparks(b.x, b.y, 14, HOT, 320); }
      return;
    }
    switch (type) {
      case 'expand': G.pw.expand = 16; break;
      case 'slow': G.pw.slow = 12; break;
      case 'laser': G.pw.laser = 12; break;
      case 'fire': G.pw.fire = 9; break;
      case 'sticky': G.pw.sticky = AK.Sticky.TIME; break;
      case 'life': G.lives = Math.min(G.lives + 1, 6); break;
      case 'multi': {
        const add = [], cap = G.sea || G.mine ? (G.level > FAR ? MULTI_FAR : MULTI_SEA) : G.geode ? 2 : 12, one = tight ? lowest() : null;
        for (const b of G.balls) {
          if (b.stuck && !b.hop) { launch(b); }
          if (b.grip || b.stuck || (one && b !== one)) continue; // в пушке — один
          for (const s of [-0.38, 0.38]) {
            if (G.balls.length + add.length >= cap) break;
            const c = Math.cos(s), sn = Math.sin(s);
            const nb = newBall(b.x, b.y, b.vx * c - b.vy * sn, b.vx * sn + b.vy * c);
            nb.w = -b.w; nb.burn = b.burn; add.push(nb);
          }
        }
        G.balls.push(...add);
        break;
      }
    }
  }

  // Мяч, что ниже всех: ему в «Классике» достаются «огонь» и «мультимяч». Тот, что в пушке, в пузыре или уже упущен, — в последнюю очередь
  function lowest() {
    let best = null;
    const y = b => (b.grip || b.bub || b.y > G.paddle.y ? -1e4 : 0) + b.y;
    for (const b of G.balls) if (!best || y(b) > y(best)) best = b;
    return best;
  }

  // ---------- Взрывы ----------
  // Через сколько секунд игры рвётся заряд: от удара — на экране, в замедлении, почти секунда, от соседнего взрыва — вдвое
  // быстрее; RAD — докуда достаёт
  const FUSE = 0.12, FUSE_NEXT = 0.07, RAD = 66;
  const FUSE_LIVE = 0.5, NEXT_LIVE = 0.16; // а на обычном ходу — столько
  Object.assign(G, { FUSE_LIVE, NEXT_LIVE });
  G.FUSE = FUSE; G.FUSE_NEXT = FUSE_NEXT; G.BLAST_R = RAD;
  let blasting = false, link = 0; // урон сейчас — от взрыва; какой он по счёту в цепочке
  // Удар запускает заряд: кирпича для игры больше нет, но капсула стоит на месте и трещит, пока не рванёт (charge.js)
  function arm(k, at) {
    const film = G.slo.on || G.challenge, T = blasting ? (film ? FUSE_NEXT : NEXT_LIVE) : film ? FUSE : FUSE_LIVE;
    const d = film ? T / Math.max(G.pace, BLAST) : T;
    if (at) addCrack(k, at.x, at.y);
    // своя копия: в головоломке заряд может вернуться и поехать дальше (puzzle.js grow)
    const o = Object.assign(Object.create(k), { world: k.world.slice(), worldIn: k.worldIn.slice(), x: k.x, y: k.y, ang: k.ang, vx: 0, vy: 0, w: 0, cracks: k.cracks.slice() });
    G.explQ.push({ x: k.x, y: k.y, t: T, T, k: o, link: blasting ? link + 1 : 0 });
    if (at && !blasting) sparks(at.x, at.y, 8, [1, 0.8, 0.5], 420);
    sfx('arm', d, pan(k.x));
  }
  function detonate(e) {
    if (e.k) {
      spawnDebris(e.k, 0, 0, e);
      if (e.k.pz?.geo != null) AK.Geode.burst(G, e.k); // карман с лавой
      if (!e.k.reborn) maybeDrop(e.k);
    }
    explode(e.x, e.y, 'brick', e.link);
  }
  // why, arg — почему рвануло (blast.js WHY); у взрывного кирпича arg — какой он в цепочке
  function explode(x, y, why, arg) {
    const rad = RAD * AK.Voyage.blast(G);
    if (G.slo.on) G.slo.hold = BLAST_HOLD;
    G.waves.push({ x, y, t: 0, max: 0.5, r: rad * 2 });
    G.shake = Math.min(G.shake + 9, 18);
    G.aberr = Math.min(G.aberr + 0.8, 1.5);
    G.flash = Math.min(G.flash + 0.12, 0.3);
    sfx('explode', pan(x));
    embers(x, y, 1, AK.Blast.boom(G, x, y, 1, why, arg));
    if (Wt.on && Wt.level < H) { Wt.evaporate(x, WATER_BOIL); sfx('steam', pan(x)); }
    blasting = true; link = why === 'brick' && arg || 0;
    for (const k of G.bricks) {
      if (!k.alive || k.ghost || FIXED[k.kind]) continue;
      const d = Math.hypot(k.x - x, k.y - y) - k.rad * 0.5;
      if (d >= rad) continue;
      if (k.boss && ((k.boss === 'core' && k.hp <= 2) || !G.boss.spare(k, 2))) { k.flash = 1; continue; } // добивает босса только удар
      if (k.boss === 'core') { k.hp -= AK.Escort.ward(G, k, 2, x, y); k.flash = 1; continue; }
      // взрыв наносит 2 единицы урона: обычные и двухударные рушатся, трёхударные трескаются
      if (k.hp <= 2) destroyBrick(k, (k.x - x) * 3, (k.y - y) * 3, 600, true, undefined, { x, y });
      else { k.hp -= 2; k.flash = 1; addCrack(k, (k.x + x) / 2, (k.y + y) / 2); }
    }
    blasting = false;
    AK.Ufo.blast(G, x, y, rad);
    // ударная волна толкает мячи и обломки
    for (const b of G.balls) {
      if (b.stuck) continue;
      const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy) || 1;
      if (d < 170) { const f = 380 * (1 - d / 170); b.vx += (dx / d) * f; b.vy += (dy / d) * f; }
    }
    for (const p of G.debris) {
      const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1;
      if (d < 220) { const f = 700 * (1 - d / 220); p.vx += (dx / d) * f; p.vy += (dy / d) * f; p.w += fx.range(-12, 12); p.still = 0; }
      if (d < 120) p.hot = Math.max(p.hot || 0, 1.25 - d / 120); // раскалён, остывает
    }
  }

  // ---------- Шаг симуляции ----------
  function updatePaddle(dt) {
    const p = G.paddle, inp = G.input;
    const hwT = (G.pw.expand > 0 ? G.size.wide : G.size.hw) * AK.Pals.wide(G) * (G.sea ? G.sea.slim * AK.Voyage.slim(G) : 1) * AK.Flow.ease(G, 0.87, 1.12) * (p.bit > 0 ? BIT_K : 1);
    p.bit = Math.max(0, p.bit - dt);
    p.hw += (hwT - p.hw) * (1 - Math.exp(-dt * 10));
    const minX = L + p.hw + p.r, maxX = RX - p.hw - p.r;
    const target = clamp(G.demo ? demoTarget() : inp.x, minX, maxX);
    p.stun = Math.max(0, p.stun - dt);
    p.stoneImm = Math.max(0, p.stoneImm - dt);
    p.stare = Math.max(0, p.stare - 2 * dt);
    if (p.stone > 0 && (p.stone -= dt) <= 0) thaw();
    const k = p.stun > 0 ? STUN_K : 2200, c = 2 * Math.sqrt(k);
    if (p.stone > 0) p.vx = 0;
    else p.vx += (k * (target - p.x) - c * p.vx) * dt;
    if (p.slime > 0) { const v = SLIME_V + 1500 * (1 - AK.Flesh.grip(p)); p.vx = clamp(p.vx, -v, v); } // в слизи живого корабля вязнет (flesh.js)
    if (p.crust > 0) { const v = CRUST_V + CRUST_EASE * (1 - AK.Gear.grip(p)); p.vx = clamp(p.vx, -v, v); } // под коркой лавы еле ползёт
    if (AK.Pump.heavy(G) < Math.abs(p.vx)) p.vx = U.sign(p.vx) * AK.Pump.heavy(G); // держать столб тяжело
    // Плавучесть: кромка под ракеткой — среднее по её длине, так что качается она вместе с волнами, но плавно
    if (Wt.on) {
      const sea = (Wt.shoreAt(p.x - p.hw) + Wt.shoreAt(p.x) + Wt.shoreAt(p.x + p.hw)) / 3 + PADDLE_DRAFT + (p.stone > 0 ? STONE_DRAFT : 0);
      const f = FLOAT_K * (sea - p.y);
      p.vy += (f - FLOAT_C * p.vy) * dt;
      p.y += p.vy * dt;
      if (p.y > PADDLE_Y + PADDLE_SINK) { p.y = PADDLE_Y + PADDLE_SINK; if (p.vy > 0) p.vy = 0; }
      if (p.y + p.r > Wt.shoreAt(p.x)) Wt.hull(p.x, p.y, p.hw, p.r, p.vx, f, dt);
      // выныривая, ракетка стряхивает с борта капли
      if (p.vy < -25 && Math.random() < -p.vy * dt * 0.2) Wt.drip(p.x + (Math.random() * 2 - 1) * (p.hw + p.r * 0.6), p.y + p.r * 0.3, p.vx, 0);
    } else { p.y = PADDLE_Y; p.vy = 0; }
    p.imm = Wt.immersion(p.x, p.y, p.r);
    p.x += p.vx * dt;
    if (p.x < minX) { p.x = minX; if (p.vx < 0) p.vx = 0; }
    if (p.x > maxX) { p.x = maxX; if (p.vx > 0) p.vx = 0; }
    p.cool -= dt;
    p.flash = Math.max(0, p.flash - dt * 4);

    let fire = inp.fire;
    inp.fire = false;
    if (G.demo) { G.serveT += dt; fire = G.serveT > 0.9; }
    const stuck = G.balls.filter(b => b.stuck && !b.hop);
    if (fire && (G.geode?.wake?.t > 3 || G.disco?.wake?.key?.held)) G.clearT = Math.min(G.clearT, 0.3); // досмотрел
    if (fire && AK.Gear.fire(G)) G.magLock = true; // выстрел из пушки (gear.js)
    else if (fire && stuck.length && !AK.Tower.busy(G)) { stuck.forEach(launch); G.magLock = true; }
    else if ((fire || inp.held) && G.pw.laser > 0 && p.cool <= 0 && !G.demo && !(p.stone > 0)) {
      p.cool = G.sea || G.mine ? 0.32 : 0.22;
      G.lasers.push({ x: p.x - p.hw, y: p.y - p.r - 4 }, { x: p.x + p.hw, y: p.y - p.r - 4 });
      sfx('laser', pan(p.x));
    }
    if (!inp.held || inp.steer) G.magLock = false;
    const mag = inp.held && !inp.steer && !G.cav && !G.magLock && !G.demo && G.pw.laser <= 0 && G.state === 'play' && !stuck.length && !(p.stone > 0);
    G.magnet += ((mag ? 1 : 0) - G.magnet) * (1 - Math.exp(-dt * 10));
  }

  // Магнит поворачивает скорость мяча к ракетке за время h (см. MAG_W)
  function magnetTurn(b, h) {
    const p = G.paddle, top = p.y - p.r;
    if (b.y > top) return;
    const dx = clamp(b.x, p.x - p.hw, p.x + p.hw) - b.x, dy = top - b.y;
    let da = Math.atan2(dy, dx) - Math.atan2(b.vy, b.vx);
    da -= TAU * Math.round(da / TAU);
    const d = Math.hypot(dx, dy), near = Math.min(1, d / MAG_NEAR);
    const w = ((MAG_W * G.magnet * near * near) / (1 + d / MAG_R)) * h;
    const a = Math.abs(da) < w ? da : Math.sign(da || b.vx || 1) * w, c = Math.cos(a), s = Math.sin(a);
    const vx = b.vx;
    b.vx = vx * c - b.vy * s; b.vy = vx * s + b.vy * c;
  }

  function demoTarget() {
    let best = null;
    for (const b of G.balls) if (!b.stuck && b.vy > 0 && (!best || b.y > best.y)) best = b;
    if (!best) best = G.balls[0];
    if (!best) return W / 2;
    return best.x + Math.sin(G.time * 0.7) * 18;
  }

  // Удар самым краем ракетки: вспышка, волна и звон — мяч уходит заострённым (flow.js)
  function tip(b, x, y) {
    G.score += 25;
    G.waves.push({ x, y, t: 0, max: 0.35, r: 80 });
    sparks(x, y, 16, KEEN_COL, 420, b.vx / 600, b.vy / 600, 0.7);
    sfx('edge', pan(x));
    AK.Pals.tell('edge', () => [AK.T('EDGE SHOT!'), AK.T('The very tip of the paddle punches through two bricks')]);
  }

  function hitBallWall(b, nx, ny, px, py) {
    let j;
    if (b.straight) { j = Math.max(0, -(b.vx * nx + b.vy * ny)); b.vx += 2 * j * nx; b.vy += 2 * j * ny; } // летит точно в цель (flow.js)
    else j = P.resolve(b, b.r, nx, ny, 0, 0, 0.98, 0.18, 0.4);
    b.pierce = 0;
    if (j > 0) {
      if (b.precise) b.precise = false;
      if (b.sure && ++b.banks > 1) b.sure = b.straight = false; // луч липкой ракетки кончается на второй стенке
      sfx('wall', j, pan(px));
      sparks(px, py, 4, [0.6, 0.85, 1], 220, nx, ny, 1.1);
    }
  }

  // Зеркало отражает точно, без трения и разброса. За шаг мяч зашёл за его грань: находим миг касания (у кромки от
  // него зависит угол), отражаем там и доводим остаток шага — тогда луч прицела и полёт совпадают.
  function reflect(b, k, dt) {
    const touch = s => (k.circle ? P.circleVsCircle(b.x - b.vx * s, b.y - b.vy * s, b.r, k.x, k.y, k.circle) : P.circleVsPoly(b.x - b.vx * s, b.y - b.vy * s, b.r, k.world, k.orient));
    let lo = 0, hi = dt;
    let h = touch(0);
    if (touch(hi)) { h = touch(0); b.x += h.nx * h.pen; b.y += h.ny * h.pen; if (b.vx * h.nx + b.vy * h.ny >= 0) return; } // был внутри и раньше
    else {
      for (let i = 0; i < 26; i++) { const s = (lo + hi) / 2; if (touch(s)) lo = s; else hi = s; }
      h = touch(lo) || h;
      b.x -= b.vx * lo; b.y -= b.vy * lo;
    }
    const { nx, ny, px, py } = h, vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; }
    b.x += b.vx * lo; b.y += b.vy * lo;
    k.flash = 0.8;
    if ((b.precise || !G.focus) && k.pz?.flip) AK.Shove.mirrored(G, k);
    AK.Focus.leg(b);
    if (k.gear) { AK.Gear.hit(G, k, b); return; } // бампер
    sfx('glint', pan(px));
    sparks(px, py, 8, [0.7, 0.95, 1], 300, nx, ny, 0.8);
  }

  function collideBall(b, dt) {
    if (b.x - b.r < L) { b.x = L + b.r; hitBallWall(b, 1, 0, L, b.y); }
    if (b.x + b.r > RX) { b.x = RX - b.r; hitBallWall(b, -1, 0, RX, b.y); }
    if (b.y - b.r < T) { b.y = T + b.r; hitBallWall(b, 0, 1, b.x, T); }

    // ракетка: капсула с выпуклой верхней поверхностью. Мяч, выплюнутый рыбкой, проходит её снизу насквозь.
    const p = G.paddle;
    if (b.rise && b.y + b.r < p.y - p.r - 2) b.rise = false;
    if (!b.rise && b.y + b.r > p.y - p.r - 2 && b.y - b.r < p.y + p.r + 2) {
      const h = P.circleVsCapsule(b.x, b.y, b.r, p.x, p.y, p.hw, p.r);
      if (h) {
        const hnx = h.nx, hny = h.ny, hpx = h.px, hpy = h.py;
        b.x += hnx * h.pen; b.y += hny * h.pen;
        let nx = hnx, ny = hny;
        if (ny < -0.2) {
          const off = clamp((b.x - p.x) / (p.hw + p.r), -1, 1);
          nx += off * 0.55;
          const l = Math.hypot(nx, ny); nx /= l; ny /= l;
        }
        if (b.sure) b.sure = b.straight = false; // луч кончился (sticky.js)
        const grab = hny < -0.2 && AK.Sticky.on(G);
        let j = P.resolve(b, b.r, nx, ny, p.vx, p.vy, 1.0, 0.32, 0.4);
        if (!j) j = P.resolve(b, b.r, hnx, hny, p.vx, p.vy, 1.0, 0.32, 0.4);
        if (j > 0) {
          if (hny < -0.2 && !grab) {
            if (G.sea || G.mine) { AK.Flow.steer(G, b); if (AK.Flow.edge(G, b)) tip(b, hpx, hpy); }
            seek(b, 0);
            const sp = Math.hypot(b.vx, b.vy), minVy = sp * 0.34;
            if (b.vy > -minVy) { b.vy = -minVy; b.vx = U.sign(b.vx) * Math.sqrt(Math.max(sp * sp - minVy * minVy, 0)); }
          }
          G.combo = 0;
          p.flash = grab ? 0.35 : 1;
          if (hny < -0.2) tell('paddle', Math.abs(b.x - p.x) / p.hw);
          if (G.puzzle) { G.puzzle.idle = 0; b.volt = 0; }
          if (G.focus && !G.focus.result && hny < -0.2) {
            b.precise = false;
            G.focus.strokes++;
            AK.Focus.charge(G, p);
          }
          if (hny < -0.2) AK.Voyage.caught(G, b);
          sfx('paddle', j, pan(b.x));
          sparks(hpx, hpy, 6, [0.5, 0.9, 1], 260, hnx, hny, 1.0);
          // ракетка на воде мокрая: мяч с неё уходит в брызгах и сам намокает
          if (p.imm > 0) { p.vy += j * PADDLE_KICK; b.wet = 1; Wt.splash(hpx, hpy, 0.3, 8, false); sfx('splash', 0.3, pan(b.x)); }
          if (grab) { AK.Sticky.grab(G, b); return; }
        }
      }
    }

    // кирпичи
    let fireOn = lit(b);
    for (const k of G.bricks) {
      if (!k.alive || k.ghost || (b.pass && spared(b.pass, k))) continue;
      const rr = k.rad + b.r;
      if (Math.abs(b.x - k.x) > rr || Math.abs(b.y - k.y) > rr) continue;
      const h = k.circle ? P.circleVsCircle(b.x, b.y, b.r, k.x, k.y, k.circle) : P.circleVsPoly(b.x, b.y, b.r, k.world, k.orient);
      if (!h) continue;
      const nx = h.nx, ny = h.ny, px = h.px, py = h.py, pen = h.pen;
      if (k.kind === 'mirror' || (k.kind === 'bumper' && k.pz)) {
        reflect(b, k, dt);
        continue;
      }
      if (k.kind === 'bumper') { // bumper.js
        b.x += nx * pen; b.y += ny * pen; b.pierce = 0;
        if (b.sure) b.sure = b.straight = false;
        if (P.resolve(b, b.r, nx, ny, 0, 0, 1, 0.05, 0.4) > 0) { k.flash = 1; AK.Gear.hit(G, k, b); }
        continue;
      }
      if (k.kind === 'gate' && AK.Puzzle.passes(k, b, nx, ny)) continue; // ворота пропускают в одну сторону
      if (k.pz?.shield && AK.Puzzle.shield(G, k, b, pzApi)) { b.x += nx * pen; b.y += ny * pen; P.resolve(b, b.r, nx, ny, 0, 0, 1, 0.1, 0.4); b.precise = false; b.volt = b.pierce = 0; continue; }
      const hard = armored(k, nx, ny);
      // огненный мяч прожигает всё, кроме брони и сердца босса (от него отскакивает, но бьёт вдвое); стекло мяч бьёт
      // с налёта и летит дальше. Тело босса и его свиту огонь ломает с одного удара, но насквозь не косит
      const heart = k.boss === 'core', flame = fireOn && !k.boss && !k.esc;
      const shell = b.pierce > 0; // выстрелен из пушки: прошибает ещё столько-то кирпичей
      const keen = b.keen > 0;    // отбит самым краем ракетки: пробивает насквозь два (flow.js)
      const thin = k.kind === 'glass' || k.tissue === 'bubble'; // стекло и пузырь с жижей мяч не останавливают
      if (!hard && !heart && k.tissue !== 'cord' && (flame || shell || keen || thin)) { // пуповину насквозь не пробить
        if (shell) { b.pierce--; G.shake = Math.min(G.shake + 2.5, 18); }
        damageBrick(k, 99, px, py, b.vx, b.vy, fireOn || shell || keen ? 700 : Math.hypot(b.vx, b.vy), nx, ny, b);
        if (keen && !thin) b.keen--;
        else if (fireOn && !shell && !thin) fireOn = cool(b);
        continue;
      }
      b.pierce = 0;
      if (b.sure) b.sure = b.straight = false; // долетел, куда показывал луч: дальше — как всегда
      b.x += nx * pen; b.y += ny * pen;
      const cvx = k.vx - k.w * (py - k.y), cvy = k.vy + k.w * (px - k.x);
      let j = 0;
      b.ix = b.vx; b.iy = b.vy; // как летел до удара (shove.js)
      if (hard) {
        // Грани стали неровные (заклёпки, сколы): нормаль удара слегка гуляет. Это перемешивает горизонтальное
        // и вертикальное движение — иначе в прямоугольном стальном кармане, куда мяч прижимает притяжение,
        // он мог бы вечно летать по одной линии.
        const a = rand(-STEEL_ROUGH, STEEL_ROUGH), c = Math.cos(a), s = Math.sin(a);
        j = P.resolve(b, b.r, nx * c - ny * s, nx * s + ny * c, cvx, cvy, 0.97, 0.22, 0.4);
      }
      if (!j) j = P.resolve(b, b.r, nx, ny, cvx, cvy, 0.97, 0.22, 0.4);
      if (!j && b.precise) j = 1; // чиркнул по уходящей детали: луч обещал удар — он засчитан
      if (j > 0) {
        if (hard && k.kind !== 'steel') { armorHit(k, px, py, j, nx, ny, b); if (k.pz && G.puzzle) AK.Puzzle.hit(G, k, pzApi, b); if (k.gear) AK.Gear.hit(G, k, b); }
        else {
          const dmg = fireOn && !heart ? 99 : (b.precise || (heart && (fireOn || keen)) ? CORE_HIT : 1) + (b.volt > 0 && !G.puzzle ? 1 : 0) + AK.Voyage.heavy(G, k);
          if (G.mine && k.flesh && AK.Flesh.hit(G, b, k, nx, ny, px, py, dmg, mineApi)) return; // рот проглотил: вернёт сам (flesh.js)
          if (!(G.mine && k.flesh)) damageBrick(k, dmg, px, py, b.vx, b.vy, j, nx, ny, b);
          if (heart && keen) b.keen = 0; else if (fireOn && !hard) fireOn = cool(b);
          if (b.volt > 0 && !G.puzzle) AK.Bumper.zap(G, b, k); // заряд от бампера: молния по соседям
        }
        if (G.puzzle) b.volt = 0; // в головоломке заряд живёт до первого же удара
        if (b.precise) b.precise = false;
      }
    }
  }

  // Мимо каких кирпичей мяч пролетает: брошенный — мимо руки, что его бросила; кружащий в водовороте (swim) — мимо всего босса
  const spared = (pass, k) => k.m?.hand === pass.hand || (pass.swim && !!k.boss);

  // Огненный мяч «Классики» прожёг кирпич: заряда стало меньше. Горит ли ещё
  function cool(b) {
    if (b.heat > 0 && --b.heat === 0) { puff(b.x, b.y, [0.5, 0.5, 0.55], 14, 0.5, 2); sfx('steam', pan(b.x)); }
    return lit(b);
  }

  // Бой с боссом: обычно мяч летит, как послали. Но если под конец в сердце долго не попасть (boss.js help), мяч уходит
  // с ракетки подкрученным к нему, а потом доворачивает и в полёте. Доворачивает, только пока летит к сердцу, а не от
  // него, — иначе мог бы закружить вокруг. То же, только слабее, — после двух пустых полётов подряд (flow.js chase).
  // dt = 0 — удар о ракетку.
  function seek(b, dt) {
    const bs = G.boss;
    let c = bs?.core, f = c ? Math.max(bs.help, AK.Flow.chase(G, b), bs.daze > 0 ? DAZED : 0) : 0;
    const last = f < DAZED && AK.Escort.last(G, b); // остатки свиты босса (escort.js)
    if (last) { c = last; f = DAZED; }
    if (f < 0.02 || !bs.born || bs.dying || !c.alive || c.ghost || b.precise || b.sure || b.pass) return;
    const sp = Math.hypot(b.vx, b.vy) || 1, t = Math.hypot(c.x - b.x, c.y - b.y) / sp;
    const a = Math.atan2(b.vy, b.vx);
    let d = Math.atan2(c.y + clamp(c.vy * t * 0.6, -90, 90) - b.y, c.x + clamp(c.vx * t * 0.6, -130, 130) - b.x) - a;
    d -= TAU * Math.round(d / TAU);
    if (dt > 0) {
      if (Math.abs(d) > 1.3) return;
      d = clamp(d, -SEEK_W * f * dt, SEEK_W * f * dt);
    } else d = clamp(d * 0.9 * f, -1.1 * f, 1.1 * f);
    b.vx = Math.cos(a + d) * sp; b.vy = Math.sin(a + d) * sp;
  }

  const SEEK_W = 2.4; // рад/с
  const DAZED = 0.4;  // насколько мяч подкручивает к сердцу оглушённого босса (escort.js)
  const ga = [0, 0];
  // точка хвоста — раз в STEP времени игры: в замедлении хвост той же длины; b.tt — сколько прошло с последней
  function tail(b, dt) {
    b.tt += dt; if (b.tt <= STEP * 0.999) return;
    b.tt = Math.max(0, b.tt - STEP); b.trail.push(b.x - b.vx * b.tt, b.y - b.vy * b.tt);
    if (b.trail.length > 36) b.trail.splice(0, 2);
  }
  function updateBall(b, dt) {
    const p = G.paddle;
    if (b.stuck && b.held) { if (AK.Sticky.ride(G, b, dt)) launch(b); return; } // прилип (sticky.js)
    if (b.stuck) {
      b.x = p.x + b.off; b.y = p.y - p.r - b.r - 0.5; b.vx = p.vx; b.vy = 0;
      b.trail.length = 0;
      return;
    }
    if (b.bub) { AK.Pals.float(G, b, dt); return; } // едет в пузыре
    if (b.grip) { // в каменной ладони Колосса или в пушке
      b.x = b.grip.x; b.y = b.grip.y; G.dry = 0;
      if (b.grip.soft) { b.vx = b.grip.wx; b.vy = b.grip.wy; b.ang += b.w * dt; tail(b, dt); } else { b.vx = b.vy = b.w = 0; b.trail.length = 0; } // в мякоти живого корабля мяч не замирает (flesh.js)
      return;
    }
    if (b.pass && (b.pass.t -= dt) <= 0) b.pass = null;
    if (b.burn > 0) b.burn = Math.max(0, b.burn - dt);
    const sp = Math.hypot(b.vx, b.vy);
    const n = Math.max(1, Math.ceil((sp * dt) / (b.r * 0.45)));
    const h = dt / n;
    const windy = AK.Fan.any(G), hose = AK.Pump.live(G.pump), bends = G.geode && AK.GeodeTricks.bends(G), pit = G.disco && AK.Disco.bends(G), tgt = targetSpeed(), fall2 = !b.precise && !b.pierce && !b.straight && pulled() ? fallSpeed2(b, tgt) : 0;
    for (let i = 0; i < n; i++) {
      const spin = b.straight ? 0 : KM * b.w;
      let ax = -spin * b.vy, ay = spin * b.vx;
      if (fall2) {
        // поперёк пути — сила, отнесённая к скорости падения; вдоль — разгон, с которым скорость мяча
        // идёт за tgt·(1 + WELL_BOOST·(1 − tgt²/fall2)) из regulate
        G.field(b.x, b.y, ga, G.gravity);
        const v = Math.hypot(b.vx, b.vy) || 1, tx = b.vx / v, ty = b.vy / v;
        const ft = ga[0] * tx + ga[1] * ty, k = v * v / fall2;
        const at = b.fallRamp ? 2 * WELL_BOOST * tgt ** 3 * ft * v / (fall2 * fall2) : 0;
        ax += (ga[0] - ft * tx) * k + at * tx; ay += (ga[1] - ft * ty) * k + at * ty;
      }
      b.vx += ax * h; b.vy += ay * h;
      if (windy && !(b.pierce > 0)) AK.Fan.turn(G, b, h, G.puzzle && !b.precise);
      if (G.mine?.body && !b.grip) AK.Body.turn(G, b, h);
      if (bends) AK.GeodeTricks.turn(G, b, h);
      if (pit) AK.Disco.turn(G, b, h);
      if (G.magnet > 0.01) magnetTurn(b, h);
      if (hose) AK.Pump.turn(G, b, h);
      if (G.boss) seek(b, h);
      const y0 = b.y;
      b.x += b.vx * h; b.y += b.vy * h;
      if (G.focus?.doors.length) AK.Focus.checkDoors(G, b, y0);
      if (G.puzzle && G.puzzle.portals.length) AK.Puzzle.ball(G, b, pzApi);
      collideBall(b, h);
      if (b.stuck) return;
      if (G.geode) { if (G.geode.falls.length) AK.Geode.ball(G, b); if (AK.GeodeTricks.ball(G, b) && b.grip) return; }
      if (G.disco && AK.Disco.ball(G, b) && b.grip) return;
    }
    b.ang += b.w * dt;
    regulate(b, dt, fall2);
    AK.Flow.unjam(G, b, dt);
    tail(b, dt);
    ballWater(b, dt);
    // пламя огненного мяча — ровным потоком, а не случайными клочьями
    if (ablaze(b)) {
      for (b.flame += dt * (lit(b) || b.precise ? 70 : 16); b.flame >= 1; b.flame--) {
        const life = rand(0.26, 0.34);
        G.particles.push({ x: b.x, y: b.y, vx: rand(-30, 30), vy: rand(-30, 30), life, max: life, size: rand(6, 8), col: [1, 0.5, 0.15], g: -200, drag: 1, type: 1 });
      }
    }
    if (b.y - b.r > H + 30 && !(G.geode && AK.GeodeTricks.rescue(G, b)) && !AK.Voyage.saved(G, b, targetSpeed())) { b.dead = true; G.lost = b; AK.Deep.lose(b); }
  }

  // Мяч и вода: всплеск, когда он в неё влетает или выскакивает, в воде — след; намокший мяч какое-то время
  // роняет капли и стряхивает их при ударах
  function ballWater(b, dt) {
    const inW = Wt.depth(b.x, b.y) > 0;
    if (inW !== !!b.inW) {
      b.inW = inW;
      Wt.splash(b.x, b.y, inW ? 0.55 : 0.35, 10);
      sfx('splash', inW ? 0.6 : 0.35, pan(b.x));
    }
    if (inW) { b.wet = 1; Wt.push(b.x, b.y, -0.7 * sub, 9, 0.05 * sub); }
    else if (b.wet > 0) {
      b.wet = Math.max(0, b.wet - dt / 4);
      if (Math.random() < b.wet * dt * 14) Wt.drip(b.x, b.y, b.vx, b.vy);
    }
  }

  function ballBall() {
    const bs = G.balls;
    for (let i = 0; i < bs.length; i++) {
      const a = bs[i];
      if (a.stuck || a.grip) continue;
      for (let j = i + 1; j < bs.length; j++) {
        const b = bs[j];
        if (b.stuck || b.grip) continue;
        const h = P.circleVsCircle(a.x, a.y, a.r, b.x, b.y, b.r);
        if (!h) continue;
        const nx = h.nx, ny = h.ny, pen = h.pen * 0.5;
        a.x += nx * pen; a.y += ny * pen; b.x -= nx * pen; b.y -= ny * pen;
        const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rv < 0) {
          if (G.focus) a.precise = b.precise = false;
          a.vx -= rv * nx; a.vy -= rv * ny; b.vx += rv * nx; b.vy += rv * ny;
          const tw = (a.w + b.w) * 0.5; a.w = tw; b.w = tw;
          sfx('wall', -rv, pan(a.x));
        }
      }
    }
  }

  function bodyVsWalls(d, e, mu) {
    if (d.x - d.r < L) { d.x = L + d.r; P.resolve(d, d.r, 1, 0, 0, 0, e, mu, 0.5); }
    if (d.x + d.r > RX) { d.x = RX - d.r; P.resolve(d, d.r, -1, 0, 0, 0, e, mu, 0.5); }
    if (d.y - d.r < T) { d.y = T + d.r; P.resolve(d, d.r, 0, 1, 0, 0, e, mu, 0.5); }
  }

  // Надпись над ракеткой: поимки, идущие кучно, складываются в одну (t — с последней поимки)
  // y — тогда в этой точке поля, сама по себе
  function popup(x, pts, n, color, y) {
    const last = G.popups[G.popups.length - 1];
    if (y !== undefined) G.popups.unshift({ x, y, v: pts, t: 0, age: 0, n, color });
    else if (last && last.y === undefined && last.t < 0.35) { last.v += pts; last.t = 0; last.x += (x - last.x) * 0.3; last.n = n; last.color = color; }
    else G.popups.push({ x, v: pts, t: 0, age: 0, n, color });
  }
  // Пойманный осколок: очки с множителем серии и всплывающая надпись над ракеткой. Поимки, идущие кучно,
  // складываются в одну надпись, и она растёт, пока поток осколков не кончится.
  function catchShard(d) {
    const p = G.paddle, st = G.streak, share = d.share || 1;
    d.caught = true;
    Wt.add(-WATER_CATCH * share - (d.inW ? d.vol : 0));
    st.n = G.time - st.t < STREAK_GAP ? st.n + share : 1;
    st.t = G.time;
    const pts = Math.round(d.pts * Math.min(1 + 0.1 * (st.n - 1), STREAK_MAX));
    G.score += pts;
    popup(d.x, pts, st.n, d.color);
    p.flash = Math.max(p.flash, 0.4);
    sparks(d.x, p.y - p.r, 5, d.color, 200, 0, -1, 1.1);
    sfx('shard', Math.round(st.n), pan(d.x));
  }

  // Осколок d упёрся в кирпич k: удар и трение приходятся в ту точку контура, которой он касается, так что кусок
  // опрокидывается и ложится на бок, а не стоит на углу.
  const LIE = 0.8; // px: вершины контура, которые ниже прочих не больше чем на столько, лежат на кирпиче вместе
  function shardHit(d, k) {
    const R = d.rad;
    const h = k.circle ? P.circleVsCircle(d.x, d.y, R, k.x, k.y, k.circle) : P.circleVsPoly(d.x, d.y, R, k.world, k.orient);
    if (!h) return;
    const { nx, ny } = h, dist = R - h.pen, v = d.local, c = Math.cos(d.a), s = Math.sin(d.a);
    let corner = false; // ближе всего угол кирпича: сторона осколка может лежать на нём серединой
    if (!k.circle) for (let i = 0; i < k.world.length && !corner; i += 2) corner = Math.abs(k.world[i] - h.px) + Math.abs(k.world[i + 1] - h.py) < 1e-3;
    let reach = 0, t = 0;
    if (corner) {
      // докуда контур достаёт в сторону угла: пересечение с лучом из центра
      for (let i = 0; i < v.length; i += 2) {
        const j = i + 2 < v.length ? i + 2 : 0;
        const ax = v[i] * c - v[i + 1] * s, ay = v[i] * s + v[i + 1] * c, bx = v[j] * c - v[j + 1] * s, by = v[j] * s + v[j + 1] * c;
        const p = ay * nx - ax * ny, q = by * nx - bx * ny; // поперёк луча
        if (p > 0 === q > 0) continue;
        const f = p / (p - q);
        reach = Math.max(reach, -(ax + (bx - ax) * f) * nx - (ay + (by - ay) * f) * ny);
      }
    } else {
      for (let i = 0; i < v.length; i += 2) reach = Math.max(reach, -(v[i] * c - v[i + 1] * s) * nx - (v[i] * s + v[i + 1] * c) * ny);
      // опора — отрезок между крайними нижними вершинами; если центр над ним, осколок лежит
      let t0 = Infinity, t1 = -Infinity;
      for (let i = 0; i < v.length; i += 2) {
        const x = v[i] * c - v[i + 1] * s, y = v[i] * s + v[i + 1] * c;
        if (-x * nx - y * ny < reach - LIE) continue;
        const q = y * nx - x * ny;
        if (q < t0) t0 = q;
        if (q > t1) t1 = q;
      }
      t = clamp(0, t0, t1);
      if (t === 0 && t1 - t0 > 3 && reach > dist) d.w *= sub === 1 ? 0.85 : 0.85 ** sub;
    }
    const pen = reach - dist;
    if (pen <= 0) return;
    if (d.on.length < 4) d.on.push(k);
    d.x += nx * pen; d.y += ny * pen;
    // точка касания от центра осколка; вдоль кирпича — (−ny, nx)
    const ox = -nx * reach - ny * t, oy = -ny * reach + nx * t, I = 0.5 * d.r * d.r;
    const vx = d.vx - d.w * oy - k.vx + k.w * (d.y + oy - k.y), vy = d.vy + d.w * ox - k.vy - k.w * (d.x + ox - k.x);
    const vn = vx * nx + vy * ny;
    if (vn >= 0) return;
    const ln = ox * ny - oy * nx, lt = ox * nx + oy * ny; // плечи удара и трения
    const j = (-(1 + (vn < -60 ? 0.3 : 0)) * vn) / (1 + (ln * ln) / I);
    const f = clamp(-(vy * nx - vx * ny) / (1 + (lt * lt) / I), -0.6 * j, 0.6 * j);
    d.vx += j * nx - f * ny; d.vy += j * ny + f * nx;
    d.w = clamp(d.w + (ln * j + lt * f) / I, -14, 14);
  }
  // Улёгшийся осколок спит: не считается, а только смотрит, всё ли по-прежнему. Будят его пропавшая или сдвинутая
  // опора, подвижный кирпич рядом, вода, мяч (kickShard) и взрыв. В шахте он едет вниз вместе с опорой.
  const SLEEP_T = 0.4;  // с покоя, после которых осколок засыпает
  const moving = [];    // подвижные кирпичи в этом шаге
  function asleep(d) {
    const k = d.on[0], dx = k.x - d.sx, dy = k.y - d.sy;
    for (const b of d.on) if (!b.alive || b.ghost) return false;
    if (Math.abs(dx) > 1e-6) return false;
    d.y += dy; d.sy = k.y;
    if (d.y > G.paddle.y - 60 || Wt.depth(d.x, d.y) > 0) return false;
    for (const b of moving) if (Math.abs(d.x - b.x) < b.rad + d.rad && Math.abs(d.y - b.y) < b.rad + d.rad) return false;
    return !kickShard(d);
  }
  // Мяч, пролетая, раскидывает лежащие осколки; ему самому они не помеха
  function kickShard(d) {
    let hit = false;
    for (const b of G.balls) {
      const dx = d.x - b.x, dy = d.y - b.y, l = Math.hypot(dx, dy) || 1;
      if (b.stuck || l > b.r + d.r) continue;
      const v = ((b.vx - d.vx) * dx + (b.vy - d.vy) * dy) / l;
      if (v <= 0) continue;
      const q = sub === 1 ? 0.5 : 1 - 0.5 ** sub;
      d.vx += (dx / l) * v * q; d.vy += (dy / l) * v * q; d.w += fx.range(-4, 4) * Math.sqrt(sub);
      hit = true;
    }
    return hit;
  }

  function updateDebris(dt) {
    const p = G.paddle, dr = Math.exp(-SHARD_DRAG * dt), drW = Math.exp(-SHARD_DRAG_WET * dt);
    // ниже кирпичей осколку не во что удариться: на уровне — ниже зоны раскладки, в шахте — ниже нижнего кирпича
    const zone = G.mine ? G.mine.floor + 12 : ZONE_B + 60;
    moving.length = 0;
    if (G.debris.length) for (const k of G.bricks) if ((k.motion || k.oy) && k.alive && !k.ghost) moving.push(k);
    for (const d of G.debris) {
      if (d.still >= SLEEP_T) {
        if (asleep(d)) continue;
        d.still = 0;
      }
      if (d.hold > 0) { // трещина сюда ещё не дошла: кусок на своём месте в кирпиче
        d.hold -= dt; d.x += d.hvx * dt; d.y += d.hvy * dt; d.a += d.k.w * dt;
        continue;
      }
      // в воде — пока не выше кромки на 6 px: кромка плещется, и осколок у самой кромки не должен то входить, то выходить
      const inW = Wt.depth(d.x, d.y) > (d.inW ? -6 : 0);
      if (inW !== !!d.inW) {
        if (inW) {
          const sp = Math.hypot(d.vx, d.vy);
          Wt.splash(d.x, d.y, clamp(sp / 900, 0.12, 0.6), 6 + d.r);
          sfx('splash', clamp(sp / 900, 0.1, 0.45), pan(d.x));
          d.vx *= SHARD_DIVE; d.vy *= SHARD_DIVE;
        }
        Wt.add(inW ? d.vol : -d.vol); // осколок вытесняет воду
      }
      d.inW = inW;
      if (inW) {
        // ушёл под ракетку — уже не поймать: тонет быстрее; по пути покачивается
        d.vy += SHARD_G_WET * (d.y > p.y + p.r + d.r ? 1.5 : 1) * dt;
        d.w += 3 * Math.sin(d.age * 2.1 + d.r * 7) * dt;
        d.vx *= drW; d.vy *= drW; d.w *= drW;
        if (fx() < dt * 3) Wt.push(d.x, d.y, -0.3, 6);
      } else {
        d.vy += SHARD_G * dt;
        d.vx *= dr; d.vy *= dr;
      }
      d.x += d.vx * dt; d.y += d.vy * dt;
      d.a += d.w * dt;
      bodyVsWalls(d, 0.35, 0.5);
      if (d.y < zone && !d.loose) {
        d.on.length = 0;
        for (const k of G.bricks) {
          if (!k.alive || k.ghost) continue;
          const rr = k.rad + d.rad;
          if (Math.abs(d.x - k.x) < rr && Math.abs(d.y - k.y) < rr) shardHit(d, k);
        }
        if (d.age > 0.3) kickShard(d);
        // лежит ли: опора неподвижна, и скорость относительно неё почти нулевая
        const k = d.on[0];
        if (k && Math.abs(d.vx - k.vx) + Math.abs(d.vy - k.vy) < 16 && Math.abs(d.w) < 0.3 && d.on.every(b => !b.motion && !b.boss)) {
          d.still += dt; d.sx = k.x; d.sy = k.y;
        } else d.still = 0;
      }
      if (P.circleVsCapsule(d.x, d.y, d.r + 3, p.x, p.y, p.hw, p.r)) { catchShard(d); continue; }
      d.age += dt;
      if (d.hot > 0) d.hot -= 1.5 * dt;
    }
    G.debris = G.debris.filter(d => !d.caught && (d.y < H + d.rad || AK.Deep.sink(d))); // ушедшие под поле дальше тонут сами (deep.js)
  }

  // Вспышки (puff и середина взрыва) слепят, поэтому в замедлении гаснут быстрее мира: иначе белое пятно больше секунды
  // закрывало бы осколки и волну. На обычной скорости — ровно dt.
  const GLARE = 0.3;
  function updateParticles(dt) {
    const glare = dt + GLARE * (STEP - dt);
    for (const p of G.particles) {
      p.vy += p.g * dt;
      if (p.type === 4) { p.vx += 260 * Math.sin(p.ph + p.life * 5) * dt; p.vy += 170 * Math.cos(p.ph * 1.7 + p.life * 4) * dt; } // уголёк кружит
      if (p.type === 7) p.a += p.w * dt; // пластина брони кувыркается
      const dr = Math.exp(-p.drag * dt);
      if (p.tr && (p.tt += dt) > 0.016) { p.tt = 0; p.tr.unshift(p.x, p.y); if (p.tr.length > 16) p.tr.length = 16; }
      p.vx *= dr; p.vy *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.life -= p.glare ? glare : dt;
    }
    G.particles = G.particles.filter(p => p.life > 0);
    if (G.particles.length > 1400) G.particles.splice(0, G.particles.length - 1400);
    AK.Blast.step(G, dt, STEP);
    for (const w of G.waves) { w.t += dt + AK.Blast.EASE * (STEP - dt); w.f = (w.f || 0) + glare; }
    G.waves = G.waves.filter(w => w.t < w.max);
    for (const q of G.popups) { q.t += dt; q.age += dt; }
    G.popups = G.popups.filter(q => q.t < 1.1);
  }

  function updatePowerups(dt) {
    const p = G.paddle, q = G.size.item;
    for (const u of G.powerups) {
      u.t += dt;
      const inW = Wt.depth(u.x, u.y) > 0;
      if (inW && !u.inW) { Wt.splash(u.x, u.y, 0.5, 16); sfx('splash', 0.4, pan(u.x)); if (!u.held) tell('missed'); }
      u.inW = inW;
      if (!u.held) { // а в зубах у рыбки (pals.js) плывёт с ней
        u.vy = Math.min(u.vy + 520 * dt, inW ? (u.y > H ? 105 : 70) : 210); // в воде капсула тонет медленно
        u.vx *= Math.exp(-dt * 0.8);
        if (AK.Voyage.has(G, 'pull') && !inW) u.vx += clamp((p.x - u.x) * 3, -420, 420) * dt; // Сирена (voyage.js)
        u.x += u.vx * dt; u.y += u.vy * dt;
        // ложится на дно и ждёт рыбку, потом тает
        if (inW && u.y > Wt.floor - 24 && AK.Pals.on(G)) {
          u.y = Wt.floor - 24; u.vy = 0;
          if (!u.fish && (u.lie = (u.lie || 0) + dt) > AK.Pals.LIE) u.dead = true;
        }
      }
      if (u.x < L + 18 * q) { u.x = L + 18 * q; u.vx = Math.abs(u.vx); }
      if (u.x > RX - 18 * q) { u.x = RX - 18 * q; u.vx = -Math.abs(u.vx); }
      if (Math.abs(u.x - p.x) < p.hw + p.r + 16 * q && Math.abs(u.y - p.y) < p.r + 9 * q) {
        u.dead = true;
        tell('bonus');
        applyPower(u.type);
        sfx('power', pan(u.x));
        const c = G.PU_COLORS[u.type];
        puff(u.x, u.y, c, 90, 0.4);
        sparks(u.x, u.y, 16, c, 340, 0, -1, 1.3);
      }
      if (u.y > Wt.floor + 20) u.dead = true;
    }
    G.powerups = G.powerups.filter(u => !u.dead);
  }

  // ---------- Рыбка ----------
  // Рыбок две: вид сбоку — в fish.js, вид сверху — в fish-top.js; водоросли — в seabed.js; здесь — чем рыбки
  // действуют на игру
  const fishApi = { sfx, pan, sparks, targetSpeed, food: nearestFood };
  const pzApi = { sfx, pan, sparks };
  function spawnFish() { G.fishes = [AK.FishTop.spawn(G, fishApi), AK.Fish.spawn(G, fishApi)]; AK.Pals.reset(G, true); }
  // Чем рыбки-помощницы (pals.js) действуют на игру. Урон от них боссу не смертелен: сердце не трогают, а у кого
  // жизнь общая на всё тело — не бьют кирпич, на котором она кончится
  function palHit(k, dmg, px, py, vx, vy, power, nx, ny) {
    if (k.boss && (k.boss === 'core' || !G.boss.spare(k, dmg))) { k.flash = 1; return; }
    if (k.armor && armored(k, nx, ny)) armorHit(k, px, py, power, nx, ny);
    else damageBrick(k, dmg, px, py, vx, vy, power, nx, ny);
    k.fish = !k.alive; // разбила рыбка
  }
  // Пленница босса (shoal.js): босс повержен — она спасена, хотя пузырь ещё падает
  AK.Shoal.init({
    held() { if (!G.demo) AK.UI.banner(AK.T('A FISH IN A BUBBLE'), AK.T('Beat the boss to free it'), 2.6); },
    rescued(role) { if (AK.UI.rescued && !G.demo) AK.UI.rescued(role); tell('fish'); },
    freed(role, x, y) {
      Wt.splash(x, y, 1, 24); sfx('pop', pan(x)); sfx('chime', pan(x));
      sparks(x, y, 34, AK.Shoal.ROLES[role].glow, 420, 0, -1, 1.2);
      if (!G.demo) AK.UI.banner(AK.T('{0} IS FREE!', AK.T(AK.Shoal.ROLES[role].name)), AK.T(AK.Shoal.ROLES[role].own), 2.6);
    },
  });
  AK.Pals.init({
    sfx, pan, sparks, targetSpeed, bonus: () => weighted(PU_SEA),
    popShot: s => popShot(s, true),
    slow: t => { if (G.slo.on || !G.slo.rest) G.slo.hold = Math.max(G.slo.hold, t); },
    // струя долетела до кирпича?
    jetHit(j) {
      for (const k of G.bricks) {
        if (!k.alive || k.ghost || Math.abs(j.x - k.x) > k.rad + 4 || Math.abs(j.y - k.y) > k.rad + 4) continue;
        const h = k.circle ? P.circleVsCircle(j.x, j.y, 4, k.x, k.y, k.circle) : P.circleVsPoly(j.x, j.y, 4, k.world, k.orient);
        if (!h) continue;
        palHit(k, 1, h.px, h.py, j.vx * 0.4, j.vy * 0.4, 450, h.nx, h.ny);
        return true;
      }
      return false;
    },
    // струя размочила окаменевшую ракетку или корку лавы
    soak() { const p = G.paddle; if (p.stone > 0) p.stone = Math.min(p.stone, 0.03); AK.Gear.wash(G); },
    // удар хвостом в брюхо босса: до двух ближних кирпичей вылетают, и он уходит вверх
    tailHit(f, k) {
      const x = f.x, y = f.y, bs = G.boss;
      const list = G.bricks.filter(b => b.alive && !b.ghost && b.boss && b.boss !== 'core' && Math.hypot(b.x - k.x, b.y - k.y) < 62)
        .sort((a, b) => Math.hypot(a.x - k.x, a.y - k.y) - Math.hypot(b.x - k.x, b.y - k.y)).slice(0, 2);
      for (const b of list) palHit(b, 2, b.x, b.y + b.rad * 0.6, (b.x - x) * 4, -420, 650, 0, 1);
      if (bs) bs.shove();
      G.waves.push({ x: k.x, y: (y + k.y) / 2, t: 0, max: 0.45, r: 110 });
      sparks(k.x, (y + k.y) / 2, 26, [0.75, 0.95, 1], 520, 0, -1, 1.5);
      sparks(k.x, (y + k.y) / 2, 12, GOLDEN, 380, 0, -1, 1.2);
      G.shake = Math.min(G.shake + 9, 18); G.flash = Math.min(G.flash + 0.12, 0.45);
      sfx('slap', pan(x)); sfx('bossHurt', pan(x));
      f.leaps = (f.leaps || 0) + 1;
    },
  });

  // ---------- Золото ----------
  // На уровне FOOD_MIN…FOOD_MAX кирпичей золотые: тёмный камень с вросшими светящимися самородками (draw.js).
  // Разбитый выбрасывает горсть самородков: они разлетаются веером, подскакивают к нам (z — высота над полем,
  // от неё они крупнее и отбрасывают тень), кувыркаются и падают. Самородок, коснувшийся ракетки, пойман:
  // вздувается, влетает в неё и лопается искрами — GOLD_PTS очков с множителем серии (общей с осколками).
  // Упущенный тонет в воде, покачиваясь, и через FOOD_LIFE с тает — если его раньше не съест рыбка.
  // Рыбки чуют золото, ещё пока оно летит: ждут у поверхности, куда оно упадёт, а в воде бросаются к нему
  // (fish.js, fish-top.js); от осколков всё так же шарахаются, но быстрее возвращаются. Съевшая FEED самородков
  // золотеет и ловит упущенный мяч (её время — FISH_T в fish.js), а у золотой каждый прибавляет FOOD_T с.
  // Сколько съедено, видно на самой рыбке: она золотеет понемногу (f.fed), и над ней — FEED точек (draw.js).
  // Выходит выбор: поймать золото ракеткой — очки сейчас, упустить рыбкам — спасённый мяч потом.
  // Рыбки едят и кирпичи: в шахте (mine.js) кирпич, ушедший мимо ракетки в воду, крошится на куски (bit) —
  // они такие же, но золотеть от них рыбки не золотеют.
  const FEED = 4, FOOD_MIN = 3, FOOD_MAX = 5, FOOD_BOSS = 4, FOOD_LIFE = 10, FOOD_T = 4;
  const FOOD_SINK = 38, FOOD_EAT = 15, GOLDEN = [1, 0.8, 0.3];
  const GOLD_PTS = 60;                 // очков за пойманный самородок (до множителя серии)
  const POP_V = [170, 260], POP_G = 760; // подскок самородка к нам: начальная скорость и тяжесть, px/s, px/s²
  const PICK_BUB = 0.13, PICK_FLY = 0.15; // пойманный: с вздувается, с летит в ракетку
  const ROCK = [0.4, 0.34, 0.28];      // камень золотого кирпича
  G.FEED = FEED;
  G.PICK = [PICK_BUB, PICK_FLY];
  let hintFood = false, hintGold = false; // подсказки — по разу за загрузку страницы
  const surfAt = x => (Wt.on ? Wt.shoreAt(x) : G.paddle.y - 10); // где у рыбок начинается вода
  G.surfAt = surfAt;
  // В шахте золото раздаётся каждому куску: на кусок — по кирпичу на FOOD_MINE бьющихся, но не больше двух
  const FOOD_MINE = 24;
  function markFood(list = G.bricks) {
    if (G.tower) return; // заводные боссы пустые внутри
    const gild = k => { const v = rand(0.85, 1.1); k.food = true; if (!k.flesh) k.color = ROCK.map(c => c * v); }; // осколки и пыль от него — каменные
    const own = list.filter(k => k.food); // на нарисованных уровнях золото на своих местах
    own.forEach(gild);
    const more = AK.Voyage.gold(G); // дар «Золотая жила»
    if (own.length && more === 1) return;
    // у босса золотые — FOOD_BOSS кирпичей покрупнее, кроме сердца и глаз
    const boss = list.some(k => k.boss);
    const ok = boss ? list.filter(k => k.rad > 11 && k.boss !== 'core' && k.boss !== 'lamp' && !k.vital) : list.filter(k => !FIXED[k.kind] && !k.food && k.kind !== 'explosive' && k.kind !== 'key' && k.kind !== 'heart' && !k.pz?.star && k.kind !== 'forge' && k.kind !== 'maker');
    const n = own.length ? Math.min(ok.length, own.length * (more - 1)) : boss ? Math.min(ok.length, FOOD_BOSS) : G.mine ? Math.min(2, Math.round(ok.length / FOOD_MINE))
      : Math.min(ok.length, Math.max(FOOD_MIN, Math.min(FOOD_MAX, Math.round(ok.length / 16))) * more);
    for (let i = 0; i < n; i++) {
      const j = i + ((Math.random() * (ok.length - i)) | 0);
      [ok[i], ok[j]] = [ok[j], ok[i]];
      gild(ok[i]);
    }
  }
  function food(x, y, vx, vy, r) {
    const c = { x, y, vx, vy, r, t: 0, wet: 0, a: 1, ph: Math.random() * TAU, inW: false, dead: false,
      rot: Math.random() * TAU, spin: rand(-9, 9), z: 0, vz: 0, pick: 0 };
    G.food.push(c);
    return c;
  }
  // Самородок (тесты и рыбки кладут их и сами)
  G.crumb = (x, y, vx = 0, vy = 0, r = 3.3) => food(x, y, vx, vy, r);
  // Кусок piece кирпича k (shards.js) — рыбкам на корм
  G.bit = (x, y, vx, vy, k, piece) => Object.assign(food(x, y, vx, vy, rand(4.2, 6)), { bit: true, color: k.color, k, piece, rot: k.ang, spin: rand(-2, 2) });
  function nugget(k, side) {
    const c = food(k.x, k.y, side * 150 + k.vx * 0.3, -rand(60, 180), rand(6.5, 9) * (1 + G.size.item) / 2);
    c.vz = rand(POP_V[0], POP_V[1]); c.spin = rand(-7, 7);
  }
  function dropFood(k) {
    const n = 3 + (k.rad > 28 ? 2 : 1) + (Math.random() < 0.4 ? 1 : 0);
    spill(k, Math.max(1, Math.round(n * (1 - (k.took || 0) / AK.Crew.LOAD)))); // остальное успела вытянуть медуза (crew.js)
    if (!G.demo && !hintFood) {
      hintFood = true;
      AK.UI.banner(AK.T('GOLD'), AK.T('Catch it — or let the fish eat {0} and save your ball', FEED), 3.6);
    }
  }
  // n самородков россыпью из кирпича или монстра k { x, y, vx, rad }
  function spill(k, n) {
    const a0 = Math.random();
    for (let i = 0; i < n; i++) {
      // веером во все стороны, но больше вверх — чтобы золото успело покрасоваться
      const a = (i / n + a0 + rand(-0.06, 0.06)) * TAU, sp = rand(80, 190);
      const c = food(k.x + Math.cos(a) * 6, k.y + Math.sin(a) * 4, Math.cos(a) * sp + k.vx * 0.5, Math.sin(a) * sp * 0.7 - rand(140, 230), rand(6.5, 9) * (1 + G.size.item) / 2);
      c.vz = rand(POP_V[0], POP_V[1]); c.spin = rand(-7, 7);
    }
    sparks(k.x, k.y, 22, GOLDEN, 300);
    puff(k.x, k.y, GOLDEN, k.rad * 2.6, 0.35);
    sfx('chime', pan(k.x));
  }
  // Пойман ракеткой: очки с множителем серии, надпись над ракеткой — как у осколков
  function catchGold(c) {
    const p = G.paddle, st = G.streak;
    c.dead = true;
    st.n = G.time - st.t < STREAK_GAP ? st.n + 1 : 1;
    st.t = G.time;
    const pts = Math.round(GOLD_PTS * Math.min(1 + 0.1 * (st.n - 1), STREAK_MAX));
    G.score += pts;
    G.gold = (G.gold || 0) + 1;
    tell('gold');
    popup(c.x, pts, st.n, GOLDEN);
    p.flash = Math.max(p.flash, 0.6);
    sparks(c.x, p.y - p.r, 16, GOLDEN, 300, 0, -1, 1.4);
    puff(c.x, p.y - p.r, GOLDEN, 40, 0.3);
    sfx('nugget', Math.round(st.n), pan(c.x));
  }
  // Куда рыбке плыть за едой (или null): к ближайшей в воде — чуть на опережение, она тонет; если в воде нет —
  // под ту, что летит, к месту, где та упадёт. { x, y, wet }
  function landing(c) {
    let x = c.x, y = c.y, vx = c.vx, vy = c.vy;
    for (let i = 0; i < 120 && y < surfAt(x); i++) {
      vy = Math.min(vy + 620 / 30, 320); x = clamp(x + vx / 30, L + 6, RX - 6); y += vy / 30;
    }
    return x;
  }
  function nearestFood(f) {
    if (f.hold || (f.role && f.food >= FEED)) return null; // сытая оставляет золото подруге
    let best = null, bd = Infinity;
    for (const c of G.food) {
      if (c.dead || c.pick || c.wet > FOOD_LIFE) continue;
      const x = c.inW ? c.x : landing(c), y = c.inW ? Math.min(c.y + c.vy * 0.2, Wt.floor - 20) : surfAt(x) + 16;
      const d = Math.hypot(x - f.x, y - f.y) + (c.inW ? 0 : 250); // в воде — первыми
      if (d < bd) { bd = d; best = { x, y, wet: c.inW }; }
    }
    return best;
  }
  function eat(f, c) {
    c.dead = true;
    f.mouth = 1; f.ate = (f.ate || 0) + 1;
    if (c.bit) { sparks(c.x, c.y, 5, c.color, 110); sfx('gulp', pan(f.x)); return; }
    tell('fed');
    sparks(c.x, c.y, 8, GOLDEN, 140);
    if (f.role) { // сытая с ролью сама применит приём, когда он к месту (pals.js)
      f.food = Math.min((f.food || 0) + 1, FEED); f.fed = f.food / FEED; sfx('gulp', pan(f.x));
      return;
    }
    if (f.left > 0) { f.add(FOOD_T); sfx('gulp', pan(f.x)); return; }
    f.food = (f.food || 0) + 1;
    if (f.food < FEED) { f.fed = f.food / FEED; sfx('gulp', pan(f.x)); return; }
    f.food = 0; f.fed = 0;
    f.add();
    G.score += 100;
    sfx('power', pan(f.x));
    if (!G.demo) AK.UI.banner(AK.T('GOLDEN FISH'), hintGold ? '' : AK.T('It will save a ball you miss'), hintGold ? 1.4 : 3);
    hintGold = true;
  }
  function updateFood(dt) {
    const p = G.paddle;
    for (const c of G.food) {
      c.t += dt;
      if (c.pick) {
        // пойман: вздувается на месте, потом с разгоном влетает в ракетку
        c.pick += dt;
        const u = (c.pick - PICK_BUB) / PICK_FLY;
        if (u >= 1) { catchGold(c); continue; }
        if (u > 0) {
          const e = u * u;
          c.x = c.sx + (p.x + c.off - c.sx) * e; c.y = c.sy + (p.y - p.r * 0.3 - c.sy) * e;
        }
        c.rot += c.spin * 2 * dt;
        continue;
      }
      // подскок к нам: в воде гаснет
      c.z += c.vz * dt; c.vz -= POP_G * dt;
      if (c.z < 0) { c.z = 0; c.vz = c.vz < -90 ? -c.vz * 0.3 : 0; }
      const inW = c.y > surfAt(c.x);
      if (inW && !c.inW) {
        if (Wt.on) Wt.splash(c.x, c.y, 0.12, 5);
        c.vx *= 0.3; c.vy *= 0.25; c.vz = 0;
      }
      c.inW = inW;
      if (inW) {
        // тонет медленно, покачиваясь из стороны в сторону
        c.wet += dt;
        c.z *= Math.exp(-dt * 8);
        c.vy += (FOOD_SINK - c.vy) * (1 - Math.exp(-dt * 3));
        c.vx *= Math.exp(-dt * 2);
        c.x += Math.sin(c.t * 3 + c.ph) * 14 * dt;
        c.spin *= Math.exp(-dt * 1.5);
        if (c.bit ? c.y > Wt.floor + c.piece.rad : c.wet > FOOD_LIFE) c.dead = true;
      } else {
        c.vy = Math.min(c.vy + 620 * dt, 320);
        c.vx *= Math.exp(-dt * 0.6);
      }
      c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.spin * dt;
      if (c.x < L + 6) { c.x = L + 6; c.vx = Math.abs(c.vx); }
      if (c.x > RX - 6) { c.x = RX - 6; c.vx = -Math.abs(c.vx); }
      if (c.y < T + 6) { c.y = T + 6; c.vy = Math.abs(c.vy) * 0.4; }
      // ложится на дно; несъеденный кусок кирпича потом уходит ниже, за край, а золото тает
      if (c.y > Wt.floor - 20 && !(c.bit && c.wet > FOOD_LIFE)) { c.y = Wt.floor - 20; c.vy = 0; }
      c.a = c.bit ? 1 : clamp(FOOD_LIFE - c.wet, 0, 1);
      // золото над водой ловит ракетка (крупное — то, что выпало из кирпича, а не крошки рыбкам)
      if (!inW && !c.bit && c.r > 4 && G.state !== 'over' && c.y < p.y + p.r && P.circleVsCapsule(c.x, c.y, c.r + 4, p.x, p.y, p.hw, p.r)) {
        c.pick = 1e-6; c.sx = c.x; c.sy = c.y; c.off = clamp(c.x - p.x, -p.hw, p.hw) * 0.6;
        continue;
      }
      if (!inW || c.dead) continue;
      let who = null, wd = FOOD_EAT + c.r; // достаётся той, что ближе
      for (const f of G.fishes) {
        const d = Math.hypot(f.x - c.x, f.y - c.y);
        if (!f.hold && d <= wd && !(f.role && f.food >= FEED && !c.bit)) { who = f; wd = d; }
      }
      if (who) eat(who, c);
    }
    G.food = G.food.filter(c => !c.dead);
  }
  function updateFish(dt) {
    AK.Pals.step(G, dt); AK.Shoal.step(G, dt);
    for (const f of G.fishes) f.update(dt);
    AK.Pals.carry(G);
    AK.Seabed.update(dt, G);
    AK.Deep.step(dt, G);
  }

  function updateLasers(dt) {
    for (const z of G.lasers) {
      for (let s = 0; s < 3 && !z.dead; s++) {
        z.y -= (1150 * dt) / 3;
        if (z.y < T) { z.dead = true; sparks(z.x, T, 5, [1, 0.4, 0.4], 200, 0, 1, 1); break; }
        for (const q of G.shots) {
          if (q.dead || Math.hypot(q.x - z.x, q.y - z.y) > q.r + 4) continue;
          popShot(q, true); z.dead = true;
          break;
        }
        if (!z.dead && AK.Ufo.laser(G, z)) { z.dead = true; sparks(z.x, z.y, 6, [1, 0.4, 0.4], 240); }
        if (z.dead) break;
        for (const k of G.bricks) {
          if (!k.alive || k.ghost || Math.abs(z.x - k.x) > k.rad + 3 || Math.abs(z.y - k.y) > k.rad + 3) continue;
          const h = k.circle ? P.circleVsCircle(z.x, z.y, 3, k.x, k.y, k.circle) : P.circleVsPoly(z.x, z.y, 3, k.world, k.orient);
          if (!h) continue;
          if (k.kind === 'gate' && k.pz.pass[1] < 0) continue; // лазер летит вверх — ворота вверх его пропускают
          z.dead = true;
          if (k.armor && armored(k, h.nx, h.ny)) armorHit(k, h.px, h.py, 500, h.nx, h.ny);
          else damageBrick(k, 1, h.px, h.py, 0, -400, 500, h.nx, h.ny);
          sparks(z.x, z.y, 6, [1, 0.4, 0.4], 260, 0, 1, 1.2);
          break;
        }
      }
    }
    G.lasers = G.lasers.filter(z => !z.dead);
  }

  // ---------- Снаряды босса ----------
  function shoot(x, y, vx, vy, kind, col) {
    const s = { x, y, vx, vy, kind, col, r: SHOT_R[kind], t: 0, fl: 0, home: kind === 'spore' ? 0.8 : 0, g: SHOT_G[kind] || 0, sway: SHOT_SWAY[kind] || null, ph: rand(0, TAU) };
    G.shots.push(s);
    return s;
  }
  function popShot(s, pts) {
    if (s.kind === 'bomb') { if (pts && !s.up) G.score += SHOT_PTS; AK.Crew.kick(G, s, 0, -1); return; }
    s.dead = true;
    if (pts) G.score += SHOT_PTS;
    sparks(s.x, s.y, 10, s.col, 280);
    puff(s.x, s.y, s.col, s.r * 5, 0.25);
    sfx('pop', pan(s.x));
  }
  function updateShots(dt) {
    const p = G.paddle;
    for (const s of G.shots) {
      s.t += dt;
      // спора доворачивает к ракетке, пока не подлетела близко: у самой ракетки от неё ещё можно уйти
      if (s.home && s.y < p.y - 140) {
        const sp = Math.hypot(s.vx, s.vy);
        let da = Math.atan2(p.y - s.y, p.x - s.x) - Math.atan2(s.vy, s.vx);
        da -= TAU * Math.round(da / TAU);
        const a = Math.atan2(s.vy, s.vx) + clamp(da, -s.home * dt, s.home * dt);
        s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp;
      }
      s.vy += s.g * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.sway) s.x += Math.cos(s.t * s.sway[1] + s.ph) * s.sway[0] * s.sway[1] * Math.min(1, s.t * 2) * dt;
      if (s.kind === 'fire') {
        for (s.fl += dt * 50; s.fl >= 1; s.fl--) {
          const life = rand(0.18, 0.3);
          G.particles.push({ x: s.x + rand(-3, 3), y: s.y + rand(-3, 3), vx: rand(-25, 25), vy: rand(-25, 25), life, max: life, size: rand(5, 8), col: [1, 0.45, 0.12], g: -120, drag: 1, type: 1 });
        }
      } else if (s.kind === 'bomb') {
        if (AK.Crew.bomb(G, s, dt)) continue;
        if (Math.random() < dt * 30) gearApi.flame(s.x, s.y - s.r, rand(4, 7));
      } else if (s.kind === 'ball') {
        if (Math.random() < dt * 40) puff(s.x, s.y, [0.4, 0.75, 0.65], rand(5, 9), rand(0.3, 0.5), 2);
      } else if (Math.random() < dt * 25) {
        const life = rand(0.25, 0.45);
        G.particles.push({ x: s.x, y: s.y, vx: rand(-20, 20), vy: rand(-20, 20), life, max: life, size: rand(2, 4), col: s.col, g: 0, drag: 2, type: 1 });
      }
      if (s.kind !== 'bomb') for (const b of G.balls) {
        if (!b.stuck && (b.x - s.x) ** 2 + (b.y - s.y) ** 2 < (b.r + s.r) ** 2) { popShot(s, true); break; }
      }
      if (s.dead) continue;
      if (P.circleVsCapsule(s.x, s.y, s.r, p.x, p.y, p.hw, p.r)) {
        if (s.kind === 'ink') { s.dead = true; G.boss?.splat?.(s.x, s.y, true); } else stunPaddle(s); // чернила не глушат, а слепят
        continue;
      }
      if (Wt.on && Wt.depth(s.x, s.y) > 0) { douse(s); continue; }
      if (s.x < L - 30 || s.x > RX + 30 || s.y > H + 30 || s.y < T - 60) s.dead = true;
    }
    G.shots = G.shots.filter(s => !s.dead);
  }
  // Осколок зеркала (disco-volley.js) или заряд пушки (guns.js) попал в край ракетки: надколол её, и secs секунд она короче
  function chopPaddle(x, secs) {
    const p = G.paddle;
    if (G.state !== 'play') return;
    p.bit = secs; p.flash = 1; G.shake = Math.min(G.shake + 6, 18);
    sparks(x, p.y - p.r, 16, [1, 0.55, 0.35], 380);
    for (let i = 0; i < 12; i++) gearApi.crumb(x + rand(-14, 14), p.y - p.r, i % 3 ? [0.8, 0.86, 0.9] : [0.2, 0.9, 1]);
    sfx('chip', pan(x));
  }
  function stunPaddle(s) {
    const p = G.paddle;
    s.dead = true;
    p.stun = STUN; p.flash = 1;
    if (s.kind === 'bolt') tell('bolt');
    if (s.kind === 'bomb') { embers(s.x, s.y, 0.6, AK.Blast.boom(G, s.x, s.y, 0.7, 'bomb', s.col)); sfx('explode', pan(s.x)); }
    G.shake = Math.min(G.shake + 7, 18); G.aberr = Math.min(G.aberr + 0.6, 1.5);
    sparks(s.x, s.y, 18, [0.6, 0.85, 1], 420);
    puff(s.x, s.y, s.col, 60, 0.3);
    sfx('zap', pan(s.x));
  }
  // Каменная ракетка оттаяла: осыпается крошкой и пылью
  function thaw() {
    const p = G.paddle;
    p.stone = 0; p.stoneImm = STONE_IMM;
    for (let i = 0; i < 26; i++) {
      const life = rand(0.5, 0.9);
      G.particles.push({ x: p.x + rand(-p.hw - p.r, p.hw + p.r), y: p.y + rand(-p.r, p.r * 0.5), vx: rand(-90, 90), vy: rand(-220, -40), life, max: life, size: rand(1.2, 2.6), col: [0.55, 0.54, 0.5], g: 900, drag: 1, type: 3 });
    }
    for (let i = 0; i < 5; i++) puff(p.x + rand(-p.hw, p.hw), p.y, [0.6, 0.6, 0.56], rand(18, 30), rand(0.5, 0.9), 2);
    sfx('crumble', pan(p.x));
  }
  // Снаряд упал в воду: огонь шипит паром, остальное просто плюхается
  function douse(s) {
    s.dead = true;
    if (s.kind === 'bomb') { // рвётся под водой: столб брызг и волна
      for (const d of [-30, 0, 30]) Wt.splash(s.x + d, s.y, d ? 1 : 1.8, d ? 14 : 34);
      for (let i = 0; i < 6; i++) puff(s.x + rand(-30, 30), s.y - rand(0, 34), [0.72, 0.84, 0.92], rand(18, 34), rand(0.45, 0.85), 2);
      G.waves.push({ x: s.x, y: s.y, t: 0, max: 0.5, r: 120 });
      Wt.push(s.x, s.y, 3, 34);
      for (let i = 0; i < 14; i++) AK.Deep.bubble(s.x + rand(-26, 26), s.y + rand(14, 60), rand(1.5, 5));
      G.shake = Math.min(G.shake + 4, 18);
      sfx('slam', pan(s.x));
      return;
    }
    Wt.splash(s.x, s.y, s.g ? 0.8 : 0.45, s.g ? 16 : 10);
    if (s.g) Wt.push(s.x, s.y, 1.2, 16);
    if (s.kind === 'ink') G.boss?.splat?.(s.x, s.y, false);
    if (s.kind === 'fire') {
      for (let i = 0; i < 4; i++) puff(s.x + rand(-12, 12), s.y - rand(0, 10), [0.75, 0.78, 0.82], rand(18, 30), rand(0.6, 1), 2);
      sfx('steam', pan(s.x));
    } else sfx('splash', 0.35, pan(s.x));
  }

  // Под именем босса — его слабое место или главный приём
  const bossHint = (where, bs) => where + ' · ' + AK.T(bs.hint || 'hit the eye');
  // Чем босс (boss.js) действует на игру
  const bossApi = {
    shoot,
    sfx: (name, ...args) => sfx(name, ...args),
    // кирпич босса рушится сам: в цепи гибели или оторванным куском щупальца
    destroy: (k, loud) => destroyBrick(k, rand(-250, 250), rand(-250, 50), 500, !loud),
    // вспышка: size 0 — кирпич встал на место при сборке, 1 — рухнул, 2 — разбито сердце
    burst(x, y, col, size) {
      const n = [6, 14, 48][size], sp = [160, 300, 600][size];
      sparks(x, y, n, col, sp);
      if (size === 1) { AK.Blast.boom(G, x, y, 0.6, 'boss', col); puff(x, y, col, 60, 0.3); }
      if (size === 2) {
        G.waves.push({ x, y, t: 0, max: 0.8, r: 260 });
        embers(x, y, 1.3, AK.Blast.boom(G, x, y, 1.7, 'heart', col));
      }
    },
    shake: v => { G.shake = Math.min(G.shake + v, 18); },
    // Босс разозлился: рёв, волна, и дальше он пышет жаром (draw.js)
    fury(x, y) {
      for (const [t, r] of [[0, 220], [-0.12, 330]]) G.waves.push({ x, y, t, max: 0.8, r });
      G.shake = 16; G.flash = Math.max(G.flash, 0.22); G.aberr = Math.max(G.aberr, 1.2);
      embers(x, y, 1.2);
      if (!G.demo) AK.UI.banner(AK.T('IT IS FURIOUS'), AK.T('It is faster now and shoots more'), 1.9);
    },
    sparks, puff,
    // Ракетку оглушило не снарядом: кулаком Колосса, солнечным лучом
    stun(x, col) { if (G.state === 'play' && !(G.paddle.stun > STUN * 0.8)) stunPaddle({ x, y: G.paddle.y - G.paddle.r, col }); },
    // Укусил: оглушена и какое-то время короче, щепки летят. soft — ослеплённый: только оглушил
    bite(x, col, soft) {
      const p = G.paddle;
      if (G.state !== 'play') return;
      stunPaddle({ x, y: p.y - p.r, col });
      if (!soft) p.bit = BITTEN;
      for (let i = 0; i < 14; i++) gearApi.crumb(x + rand(-34, 34), p.y - p.r, i % 3 ? [0.8, 0.86, 0.9] : col);
    },
    // Что-то тяжёлое ударило по воде в точке x: столбы брызг и волна в обе стороны
    slam(x, soft) {
      const y = Wt.on ? Wt.shoreAt(x) : G.paddle.y;
      for (const d of [-46, -20, 20, 46]) Wt.splash(x + d, y, 1, 20);
      Wt.push(x, y, soft ? 3 : 5, 46);
      G.waves.push({ x, y, t: 0, max: 0.5, r: soft ? 60 : 150, cold: soft });
      G.shake = Math.min(G.shake + (soft ? 5 : 9), 18);
      sfx('slam', pan(x));
    },
    // Мяч пойман и держится в точке at { x, y }, а потом брошен со скоростью (vx, vy). hand — кто держит: кирпичи с таким
    // m.hand брошенный мяч какое-то время не задевает (spared)
    grab(b, at, hand = at) { at.hand = hand; b.grip = at; b.pass = null; },
    toss(b, vx, vy) { const hand = b.grip.hand; b.grip = null; b.pass = { hand, t: 0.45 }; b.vx = vx; b.vy = vy; b.w = 0; },
    speed: () => targetSpeed(),
    banner(title, sub) { if (!G.demo) AK.UI.banner(title, sub, 2.6); },
    // Разбитый кирпич снова цел (возрождение Феникса): очков и бонусов за него больше нет
    revive(k) {
      if (k.alive) return;
      k.alive = true; k.hp = k.maxHp; k.cracks = []; k.flash = 1; k.reborn = true; k.food = false; k.placed = false; k.frac = null; k.color = k.base;
      if (!G.bricks.includes(k)) G.bricks.push(k);
    },
    flash: v => { G.flash = Math.min(G.flash + v, 0.45); G.aberr = Math.min(G.aberr + v * 3, 1.5); },
    // взгляд Горгоны держится на ракетке ещё dt с; набралось STARE — она каменеет (если не окаменела только
    // что); true — окаменела
    stare(dt) {
      const p = G.paddle;
      if (G.state !== 'play' || p.stone > 0 || p.stoneImm > 0) return false;
      p.stare += 3 * dt; // updatePaddle каждый шаг снимает 2·dt
      if (p.stare < STARE) return false;
      p.stare = 0; p.stone = p.stone0 = STONE; p.stun = 0; p.vx = 0;
      G.shake = Math.min(G.shake + 6, 18);
      for (let i = 0; i < 4; i++) puff(p.x + rand(-p.hw, p.hw), p.y, [0.55, 0.55, 0.52], rand(16, 26), rand(0.4, 0.7), 2);
      sparks(p.x, p.y - p.r, 12, [0.45, 1, 0.55], 260);
      sfx('petrify', pan(p.x));
      return true;
    },
    defeated(title) {
      finale(BOSS_HOLD);
      const bonus = 4000 + 500 * G.level;
      for (const s of G.shots) if (!s.dead) popShot(s, false);
      sfx('bossDie');
      if (G.demo) return;
      tell('boss');
      G.score += bonus;
      if (G.sea) G.lives = Math.min(G.lives + 1, 6); // жизнь — только за босса
      AK.UI.banner(title, G.sea ? AK.T('+{0} · +1 life', bonus) : '+' + bonus, 2.4);
    },
  };

  // Чем машины (gear.js) и тарелка с монстрами (ufo.js) действуют на игру
  const gearApi = {
    sfx, pan, sparks, puff, embers, popup, makeBrick, lit, shoot, explode, mend: healBrick,
    hurt: (k, dmg, x, y, vx, vy) => damageBrick(k, dmg, x, y, vx, vy, 420, 0, -1, null),
    gold: (x, y, n) => spill({ x, y, vx: 0, rad: 30 }, n),
    // искра сварки: панцирник чинит кирпич
    weld(x, y) { sparks(x, y, 3, [0.75, 1, 1], 190); puff(x, y, [0.5, 1, 1], rand(9, 18), 0.12); },
    speed: () => targetSpeed(),
    shake: v => { G.shake = Math.min(G.shake + v, 18); },
    wave: (x, y, r, cold) => { G.waves.push({ x, y, t: 0, max: 0.5, r, cold }); },
    boom: (x, y, size, why, arg) => AK.Blast.boom(G, x, y, size, why, arg),
    dust: (x, y, r, col) => AK.Blast.dust(G, x, y, r, col, 0.9),
    slam: x => bossApi.slam(x),
    stun: s => stunPaddle(s),
    destroy: (k, ivx, ivy, power, quiet, at) => destroyBrick(k, ivx, ivy, power, quiet, undefined, at),
    // последний удар уровня уже нанесён, хотя рассыпается ещё не всё
    finale: () => finale(LAST_HOLD),
    // красивое — в замедлении, но, как и взрывы, не чаще раза в REST
    slow: t => { if (G.slo.on || !G.slo.rest) G.slo.hold = Math.max(G.slo.hold, t); },
    // крошка, брызги слизи, язык пламени
    crumb(x, y, col) { const life = rand(0.45, 0.8); G.particles.push({ x, y, vx: rand(-110, 110), vy: rand(-230, -50), life, max: life, size: rand(1.4, 3), col, g: 900, drag: 1, type: 3 }); },
    goo(x, y, vx, vy, size, col) { const life = rand(0.4, 0.75); G.particles.push({ x, y, vx, vy, life, max: life, size, col, g: 760, drag: 0.8, type: 3 }); },
    flame(x, y, size) { const life = rand(0.25, 0.42); G.particles.push({ x, y, vx: rand(-30, 30), vy: rand(-60, 0), life, max: life, size, col: [1, 0.48, 0.13], g: -160, drag: 1, type: 1 }); },
    // бонус: type — какой именно, null — любой
    drop(type, x, y, vx) { if (!G.demo) G.powerups.push({ type: type || weighted(kinds(scarce() ? PU_SEA : PU)), x, y, vx, vy: -90, a: 0, t: 0 }); },
  };
  AK.Tower.init({ ...gearApi, boss: bossApi, serve, eat: k => mineApi.eatBrick(k), finale: () => finale(LAST_HOLD) });
  // В ракетку «Морской кавалерии» попали: by — копьё или всадник
  AK.Cavalry.init({ ...gearApi, hit(by) {
    const p = G.paddle, last = G.lives <= 1;
    G.waves.push({ x: p.x, y: p.y, t: 0, f: 1, max: 0.9, r: 300 }); // f — без вспышки: ракетку должно быть видно
    sparks(p.x, p.y - p.r, 30, [1, 0.4, 0.3], 380, 0, -1, 1.5);
    loseLife(by);
    G.flash = 0.1;
    if (last) G.end.from = 0.12; // последняя: удар — в замедлении
  } });
  AK.Geode.init({ ...gearApi, debris: spawnDebris });
  AK.Disco.init({ ...gearApi, grab: bossApi.grab, toss: bossApi.toss, banner: bossApi.banner,
    chop: chopPaddle });
  AK.Sticky.init({ sfx, pan, sparks });
  // Дары моря (voyage.js): второй мяч к первому и волна, которая выносит упущенный
  AK.Voyage.init({
    sfx, pan, sparks,
    twin(b) { const c = newBall(b.x, b.y, -b.vx - (Math.abs(b.vx) < 40 ? 160 : 0), b.vy); G.balls.push(c); sparks(b.x, b.y, 14, [0.4, 1, 0.9], 300); },
    surge(x) {
      const y = surfAt(x);
      Wt.splash(x, y + 6, 1.5, 34); Wt.splash(x - 26, y + 8, 0.8, 20); Wt.splash(x + 26, y + 8, 0.8, 20);
      for (let i = 0; i < 34; i++) { const l = rand(0.45, 0.95); G.particles.push({ x: x + rand(-16, 16), y: y + rand(-4, 10), vx: rand(-70, 70), vy: -rand(180, 620), life: l, max: l, size: rand(4, 10), col: [0.55, 0.9, 1], g: 900, drag: 0.6, type: 0 }); }
      G.waves.push({ x, y, t: 0, max: 0.6, r: 150, cold: true });
      G.shake = Math.min(G.shake + 6, 18);
      sfx('geyser', pan(x));
    },
  });
  AK.Pump.init({ ...gearApi, popShot: s => popShot(s, true), launch(fn) { for (const b of G.balls) if (b.stuck && b.held && !b.hop) { launch(b); fn(b); } } });
  AK.Gear.init(gearApi); AK.Ufo.init(gearApi); AK.Events.init(gearApi); AK.Escort.init(gearApi);

  // why — 'ball', 'crush' или 'win' (ending.js). Проиграл — ещё миг видно только поле, потом надписи; решил — сразу
  function gameOver(why) {
    G.state = 'over';
    tell('over', why);
    const e = AK.End.begin(G, why, why === 'ball' ? G.lost : null);
    e.record = G.mine ? AK.Mine.saveBest(G) : false;
    if (why === 'win') { conclude(e); return; }
    const [x, y] = AK.End.at(G);
    G.waves.push({ x, y, t: 0, f: 1, max: 0.8, r: 260 }); // f — без вспышки: место падения должно быть видно
    if (Wt.on) { Wt.splash(x, y, 1, 16); Wt.push(x, y, 1.1, 40); }
  }
  function conclude(e) {
    e.shown = true;
    AK.UI.gameOver(G.score, G.level, e.record);
  }
  // Игра окончена, а поле ещё на экране: кирпичи, босс и всё опасное застыли — видно, где кончилось. Вода, рыбки,
  // осколки и дым живут.
  function afterglow(dt) {
    sub = dt / STEP;
    Wt.step(dt, G);
    G.input.fire = G.input.held = false;
    if (G.end?.shown) G.input.x = G.paddle.x;
    updatePaddle(dt);
    for (const b of G.balls) if (b.stuck) updateBall(b, dt);
    updateFish(dt);
    updateFood(dt);
    updateDebris(dt);
    updateParticles(dt);
  }
  function ending(dt) {
    const e = G.end, pace = e ? AK.End.pace(e) : 1;
    G.pace = pace;
    G.time += dt * pace; G.lag += dt * (1 - pace);
    if (!e) return;
    e.t += dt;
    G.acc = Math.min(G.acc + dt, STEP * 10);
    while (G.acc >= STEP) { afterglow(STEP * pace); G.acc -= STEP; }
    G.flash *= Math.exp(-dt * 5);
    G.shake *= Math.exp(-dt * 7); G.aberr *= Math.exp(-dt * 7);
    A.magnet(0, 0);
    if (!e.shown && e.t > AK.End.HOLD) conclude(e);
  }
  // Игра окончена, но игрок получил ещё lives жизней: тот же уровень с того же места
  G.revive = function (lives) {
    G.end = null; G.lives = lives;
    serve();
    G.state = 'serve';
    G.tune();
  };
  function loseLife(why = 'ball') {
    if (G.demo) { serve(); return; }
    if (AK.Tower.spare(G)) { serve(); G.state = 'serve'; return; } // этаж уже пройден
    AK.Flow.lost(G);
    tell('lost');
    if (G.focus) G.focus.clean = false;
    if (G.geode) AK.UI.geode?.(G);
    if (G.disco) AK.UI.disco?.(G);
    G.lives--;
    G.shake = 14; G.aberr = 1.5; G.flash = 0.25;
    sfx('lose');
    resetPowers(); AK.Pump.stop(G);
    G.powerups = []; G.lasers = []; G.shots = [];
    G.paddle.stone = G.paddle.stare = G.paddle.crust = G.paddle.slime = G.paddle.bit = 0;
    if (G.lives <= 0) { gameOver(why); return; }
    if (G.cav) return; // подавать нечего
    serve();
    G.state = 'serve';
  }

  // ---------- Шахта (mine.js) ----------
  // Обвал и перемолотая сталь очков не дают: кирпичи рушатся, но счёт возвращается
  function crush(k, power) {
    const s = G.score;
    destroyBrick(k, rand(-160, 160), rand(-300, -80), power, true);
    G.score = s;
  }
  const mineApi = {
    makeBrick,
    markFood,
    sfx, pan,
    reward(x, y, pts) { if (G.demo) return; G.score += pts; popup(x, pts, 1, [1, 0.95, 0.7], y); },
    crush: k => { crush(k, 400); sparks(k.x, k.y, 8, [1, 0.55, 0.25], 240); },
    surfAt,
    // Кирпич ушёл мимо ракетки в воду: крошится на куски, рыбкам на корм (из золотого — ещё и самородки).
    // Очков нет, осколков тоже — только всплеск и муть.
    eatBrick(k) {
      k.alive = false;
      const y = surfAt(k.x), c = Math.cos(k.ang), s = Math.sin(k.ang);
      const bits = AK.Shards.split(k, 0, 0, true).pieces.slice().sort((p, q) => q.area - p.area).slice(0, 6);
      for (const q of bits) {
        const dx = q.x * c - q.y * s, dy = q.x * s + q.y * c;
        G.bit(k.x + dx, Math.max(y + 4, k.y + dy), dx * 1.5 + rand(-15, 15) + k.vx * 0.3, rand(10, 50), k, q);
      }
      if (k.food) for (let i = 0; i < 3; i++) G.crumb(k.x + rand(-k.rad, k.rad) * 0.6, y + rand(6, 16), rand(-30, 30), 20);
      if (Wt.on) { Wt.splash(k.x, y, 0.3, k.rad); Wt.push(k.x, y, 0.8, k.rad); }
      puff(k.x, y, k.color, k.rad * 1.6, 0.4);
      sfx('splash', 0.3, pan(k.x));
    },
    // Рубка въехала на экран: из неё вылетает босс корабля номер n; порядок боссов — тот же, что в «Классике» с этим сидом
    startBoss(n) {
      const lvl = AK.Boss.EVERY * (n + 1);
      const bs = AK.Boss.create(lvl, U.rng(U.seedFrom(G.seed, 'bridge' + n)), G.seed);
      // на корабле бьётся всё: стальной щиток ската — тоже
      for (const q of bs.specs) if (q.kind === 'steel') Object.assign(q, { kind: 'strong', hp: 2 });
      const parts = bs.specs.map(makeBrick);
      markFood(parts);
      G.bricks.push(...parts);
      bs.bind(parts, bossApi);
      G.boss = bs;
      AK.Escort.start(G);
      tell('bridge');
      if (!G.demo) G.tune();
      sfx('bossRoar', 0);
      if (!G.demo) AK.UI.banner(AK.T('BRIDGE · {0}', AK.T(bs.name)), bossHint(AK.T('Ship {0}', n + 1), bs), 3);
    },
    // Босс повержен — корабль рассыпается: кирпичи бьются как обычно (очки, золото, бонусы)
    wreck(k, loud) {
      k.sunk = true; destroyBrick(k, rand(-200, 200), rand(-260, 40), 600, !loud);
      sparks(k.x, k.y, 6, [1, 0.6, 0.3], 260);
    },
    // Корабль разбит: бонус и жизнь
    fork(list, done) { if (G.demo || !AK.UI.fork) return false; AK.UI.fork(list, done); return true; },
    shipDown(n, bonus, prize) {
      G.shake = Math.min(G.shake + 10, 18); G.flash = 0.25;
      G.waves.push({ x: W / 2, y: T + 140, t: 0, max: 1, r: 420 });
      AK.Blast.boom(G, W / 2, T + 140, 1.5);
      for (const x of [-250, -125, 125, 250]) AK.Blast.boom(G, W / 2 + x + vfx.range(-25, 25), T + 130 + vfx.range(-60, 60), vfx.range(0.9, 1.4));
      embers(W / 2, T + 140, 1.5);
      sfx('clear');
      if (G.demo) return;
      AK.Flow.cleared(G);
      tell('ship');
      G.tune();
      G.score += bonus;
      G.lives = Math.min(G.lives + prize.lives, 6);
      for (let i = 0; i < prize.gifts; i++) gearApi.drop(null, W / 2 + (i ? 90 : -90), T + 150, 0);
      AK.UI.banner(AK.T('SHIP {0} DESTROYED', n + 1), '+' + bonus + ' · ' + (prize.lives > 1 ? AK.T('+{0} lives', prize.lives) : AK.T('+1 life')), 2.6);
    },
    // Следующий корабль опустился на место
    shipIn(n, len, K) {
      if (G.demo) return;
      G.tune();
      AK.UI.banner(AK.T('SHIP {0}', n + 1) + ' · ' + AK.T(K.name), AK.T(K.hint) + ' · ' + AK.T('{0} m to the bridge', len), 3);
    },
    say(title, text) { if (!G.demo) AK.UI.banner(title, text, 2.8); },
    sparks,
    // ---- Вещи на цепях (pods.js) ----
    // Перебит подвес: скрежет, искры, и вещь накренилась
    groan(x, y, q) {
      if (q.rope === 'gut') { // живой корабль: не скрежет, а стон
        sfx('moan', pan(x)); G.shake = Math.min(G.shake + 4, 18); if (!G.demo && !G.mine.told) { G.mine.told = true; AK.UI.banner(AK.T('THE CORD IS TORN'), AK.T('Tear the other, and the whole organ falls into the sea'), 2.8); }
        return;
      }
      sfx('groan', pan(x)); G.shake = Math.min(G.shake + 4, 18);
      sparks(x, y, 22, [1, 0.75, 0.4], 420); puff(x, y, [0.7, 0.75, 0.8], 46, 0.35);
      if (G.demo || G.mine.told) return;
      G.mine.told = true; AK.UI.banner(AK.T('ONE CHAIN IS GONE'), AK.T('Cut the other, and it all falls into the sea'), 2.8);
    },
    // Качнулась и задела соседку или стенку
    clank(x, y, v) { if (AK.Fleet.KINDS[G.mine.name].live) { sfx('squish', pan(x), 0.5 * v); return; } sfx('clank', pan(x), v); sparks(x, y + G.mine.scroll, 4, [1, 0.8, 0.5], 160); },
    drip(x, y) { if (Wt.on) Wt.splash(x, y, 0.18, 4, false); },
    // Держаться больше не за что. Целая вещь — событие, голый остов — так, мелочь. q.n — какая она по счёту в обвале
    snapped(x, y, q) {
      const full = q.bricks.filter(k => k.alive).length, n = q.n;
      const gut = q.rope === 'gut';
      if (!full) { sfx(gut ? 'splat' : 'chainCreak', pan(x), 0.5); return; }
      sfx(gut ? 'rip' : 'chainSnap', pan(x)); sfx(gut ? 'moan' : 'groan', pan(x)); G.shake = Math.min(G.shake + 6, 18);
      if (gut) for (const s of [-1, 1]) AK.Flesh.bleed(G, x + s * q.hw * 0.5, y - q.hh, 8, 0.7); else for (const s of [-1, 1]) sparks(x + s * q.hw * 0.8, y - q.hh, 16, [1, 0.7, 0.35], 460);
      G.mine.fallen++;
      if (G.demo) return;
      const pts = 400 * n * n; G.score += pts; popup(x, pts, n, [1, 0.8, 0.45], y);
      if (n > 1) AK.UI.banner(AK.T('{0} HOLDS DOWN', n), AK.T('One brought down another'), 2);
    },
    smash(k, vx, vy) { if (k.alive) { k.ghost = false; k.sunk = true; destroyBrick(k, vx, vy, 500, Math.random() < 0.6); } },
    drown(k) {
      k.ghost = false; k.sunk = true; destroyBrick(k, k.vx * 0.3 + rand(-60, 60), -rand(40, 160), 420, true);
      if (Wt.on) { Wt.splash(k.x, surfAt(k.x), 0.7, 26); Wt.push(k.x, surfAt(k.x), 1.6, k.rad); }
    },
    // Вещь вошла в воду всем весом
    founder(x, q) {
      const y = surfAt(x), big = clamp(q.hw / 130, 0.6, 1.3);
      if (Wt.on) for (const d of [-0.9, -0.45, 0, 0.45, 0.9]) Wt.splash(clamp(x + d * q.hw, L + 8, RX - 8), y, 1, 34 * big);
      if (Wt.on) Wt.push(x, y, 7 * big, q.hw * 0.8);
      G.waves.push({ x, y, t: 0, max: 0.6, r: 220 * big, cold: true });
      G.shake = Math.min(G.shake + 11 * big, 18);
      for (let i = 0; i < 6; i++) puff(x + rand(-q.hw, q.hw), y - rand(0, 30), [0.75, 0.9, 1], rand(40, 80) * big, rand(0.4, 0.7));
      sfx('founder', pan(x), big);
    },
    // Вещь упала на ракетку: оглушило и надкололо
    podHit(x) {
      const p = G.paddle;
      if (G.state !== 'play') return;
      stunPaddle({ x, y: p.y - p.r, col: [1, 0.6, 0.3] }); p.bit = BITTEN;
      for (let i = 0; i < 16; i++) gearApi.crumb(x + rand(-40, 40), p.y - p.r, i % 3 ? [0.7, 0.75, 0.8] : [1, 0.5, 0.2]);
      if (!G.demo) AK.UI.banner(AK.T('IT FELL ON YOU'), AK.T('Get out from under a falling hold'), 2.2);
    },
    // ---- Живая плоть (flesh.js) ----
    brew: () => !AK.A.brew || AK.A.brew(),
    speed: () => targetSpeed(), arc: (x0, y0, x1, y1, col) => AK.Bumper.arc(G, x0, y0, x1, y1, col), flash: k => AK.Lamps.flash(G, k),
    crack(k, x, y) { const [hx, hy] = toBrick(k, x, y), had = k.cracks.length; AK.Shards.crack(k, hx, hy, G.debris.length > SHARD_CROWD); crumbs(k, k.cracks.slice(had), 2, (k.x - x) * 2, 0); puff(x, y, k.color, 13, 0.4, 2); },
    grab(b, at) { at.hand = at; b.grip = at; b.pass = null; if (b.sure) b.sure = b.straight = false; },
    toss(b, vx, vy, flying) { b.grip = null; b.vx = vx; b.vy = vy; if (!flying) b.trail.length = 0; },
    hurt: (k, dmg, x, y, vx, vy, nx, ny, b) => damageBrick(k, dmg, x, y, vx, vy, 500, nx, ny, b),
    // ---- Пушки (guns.js) ----
    pop(x, y) { AK.Blast.boom(G, x, y, 0.55, 'bomb', [0.4, 0.8, 1]); sparks(x, y, 14, [1, 0.8, 0.5], 360); sfx('explode', pan(x)); G.score += 100; popup(x, 100, 1, [1, 0.8, 0.5], y); },
    parried(x, y) { const p = G.paddle; G.score += 150; popup(x, 150, 1, [0.6, 0.95, 1], y - 26); sparks(x, y, 16, [1, 0.75, 0.4], 440); G.waves.push({ x, y, t: 0, max: 0.5, r: 90, cold: true }); p.vy += 70; sfx('parry', pan(x), 1); },
    chop(x, secs, g) { chopPaddle(x, secs); if (!g.told.chip && !G.demo) { g.told.chip = 1; AK.UI.banner(AK.T('THE PADDLE IS CHIPPED'), AK.T('It is shorter for a while. Only the middle can take a shard'), 2.4); } },
    fizzle(x) { const y = surfAt(x); if (Wt.on) Wt.splash(x, y, 0.8, 20); G.waves.push({ x, y, t: 0, max: 0.4, r: 70, cold: true }); puff(x, y, [0.7, 0.9, 1], 44, 0.4); sfx('fling', pan(x), 2); },
    // Отбитый заряд вернулся в пушку: взрыв, и соседям тоже достаётся
    blowGun(x, y, k) {
      if (k) { G.score += 600; popup(x, 600, 1, [1, 0.7, 0.35], y); destroyBrick(k, 0, 120, 600, true); }
      explode(x, y, 'bomb', [1, 0.6, 0.25]);
    },
    // Кирпич задел ракетку: кирпичи вокруг неё уже рассыпались (mine.js), теперь — жизнь, как за упущенный мяч
    paddleHit(k) {
      G.shake = 18; G.aberr = 1.8; G.flash = 0.3;
      G.waves.push({ x: G.paddle.x, y: G.paddle.y, t: 0, max: 0.9, r: 300 });
      sparks(G.paddle.x, G.paddle.y - G.paddle.r, 30, [1, 0.4, 0.3], 380, 0, -1, 1.5);
      const last = G.lives <= 1;
      loseLife('crush');
      if (!G.demo && !last) AK.UI.banner(AK.T('CRUSHED'), AK.T('A brick hit the paddle · −1 life'), 2.2);
    },
  };

  function step(dt) {
    sub = dt / STEP;
    G.levelTime += dt;
    for (const k in G.pw) G.pw[k] = Math.max(0, G.pw[k] - dt);
    if (G.tower) AK.Tower.step(G, dt);
    if (G.cav) { AK.Cavalry.step(G, dt); if (G.state === 'over') return; }
    if (G.boss) G.boss.update(dt, G);
    AK.Escort.step(G, dt);
    if (G.mine) AK.Mine.step(G, dt, mineApi);
    if (G.puzzle && !AK.Tower.busy(G)) AK.Puzzle.step(G, dt, pzApi);
    if (G.geode) AK.Geode.step(G, dt);
    if (G.disco) AK.Disco.step(G, dt);
    AK.Seas.step(G, dt, mineApi);
    AK.Lamps.step(G, dt);
    AK.Gear.step(G, dt);
    AK.Ufo.step(G, dt);
    AK.Events.step(G, dt);
    let rem = 0;
    for (const k of G.bricks) {
      if (!k.alive) continue;
      // у механизма головоломки свои часы: остановленный мотор стоит (puzzle.js)
      if (k.pz && k.pz.mt != null) {
        if (AK.Puzzle.running(G, k)) {
          pose(k, k.pz.mt);
          if (k.pz.clock) { const v = AK.Shove.rate(G, k); k.vx *= v; k.vy *= v; k.w *= v; }
        }
      }
      else if (k.motion || k.mine || k.dirty) pose(k, G.levelTime);
      k.flash = Math.max(0, k.flash - dt * 5);
      if (k.kind === 'phase') phaseBrick(k);
      else if (k.kind === 'regen' && k.sap > 0 && k.hp < k.maxHp && (k.heal += dt) >= REGEN_T) healBrick(k);
      if (!FIXED[k.kind]) rem++;
    }
    const goal = G.goal = G.cav ? AK.Cavalry.left(G) : G.tower ? AK.Tower.left(G) : G.puzzle ? AK.Puzzle.remaining(G) : rem + AK.Seas.coming(G); // на уровне с сердцами — бить надо только их
    // приманка растёт со временем без попаданий и быстро спадает после попадания
    if (G.state === 'play' && G.balls.some(b => !b.stuck)) { G.dry += dt; G.rally += dt; }
    // последние LURE_FEW кирпичей «Классики» тянут мяч раньше и сильнее: гоняться за ними долго — скучно
    const few = G.sea && !G.boss && goal <= LURE_FEW, lx = Math.max(0, G.dry - (few ? LURE_T1 : LURE_T0)) / (few ? LURE_RAMP / 2 : LURE_RAMP);
    const lt = LURE_GM * Math.min(lx * lx, LURE_MAX);
    G.lure = lt >= G.lure ? lt : G.lure + (lt - G.lure) * (1 - Math.exp(-dt * 5));
    if (G.lure < 1) G.lure = 0;
    // в головоломке приманки нет: цель бывает за стеной, и мяч прижимало бы к ней
    G.lureEach = rem && !G.puzzle ? G.lure / rem : 0;
    Wt.step(dt, G);
    updatePaddle(dt);
    AK.Pump.step(G, dt);
    if (G.mine) { AK.Mine.check(G, mineApi); if (G.state === 'over') return; }
    G.phiRef = pulled() ? G.potential(W / 2, PADDLE_Y, G.gravity, true) : 0;
    for (const b of G.balls) updateBall(b, dt);
    AK.End.track(G);
    ballBall();
    updateFish(dt);
    G.balls = G.balls.filter(b => !b.dead);
    if (!G.balls.length && !G.cav && G.state !== 'clear' && !G.fishes.some(f => f.hold)) { loseLife(); if (G.state === 'over') return; }

    for (const e of G.explQ) {
      e.t -= dt;
      if (e.t <= 0) { e.done = true; detonate(e); } else if (e.k) AK.Charge.fizz(G, e, 1 - e.t / e.T);
    }
    G.explQ = G.explQ.filter(e => !e.done);

    updateLasers(dt);
    updateShots(dt);
    updatePowerups(dt);
    updateFood(dt);
    updateDebris(dt);
    updateParticles(dt);

    if (G.mine) { /* шахта не кончается */ } else if (G.state === 'clear') {
      G.clearT -= dt;
      if (G.clearT <= 0) {
        if (G.challenge) { gameOver('win'); G.acc = 0; }
        else if (AK.UI.levelDone && !G.demo) AK.UI.levelDone(); // страница сама решит, когда дальше: перед уровнем бывает реклама
        else G.nextLevel();
      }
    } else if (goal === 0 && !burning()) {
      G.state = 'clear';
      G.clearT = CLEAR_T;
      AK.Flow.cleared(G);
      tell('clear');
      if (G.geode) G.clearT = AK.Geode.wake(G);
      if (G.disco) G.clearT = AK.Disco.wake(G);
      if (!G.boss && !G.disco) lastBrick(); // у босса — раньше, когда разбито сердце
      const bonus = 1000 + 250 * G.level + (G.focus ? AK.Focus.finish(G) : 0);
      if (!G.demo) {
        G.score += bonus;
        if (G.focus) {
          const n = G.focus.result.stars;
          AK.UI.banner(AK.T(G.focus.win).toUpperCase(), '★'.repeat(n) + '☆'.repeat(3 - n) + '   +' + bonus, 2.5);
        } else if (!G.boss) AK.UI.banner(AK.T('LEVEL CLEAR'), '+' + bonus, 2.4);
      }
      if (!G.disco) sfx(G.geode ? 'unstone' : 'clear');
      if (Wt.on && Wt.level < H && !G.geode && !G.disco) sfx('drain');
      G.flash = 0.2;
    }
  }

  // Замедленная съёмка: то же самое, снятое с большей частотой. За секунду экрана шагов физики столько же, но каждый
  // короче, поэтому любой кадр — посчитанное состояние, а не повтор прошлого. Значит, всё, что меняется
  // «на столько-то за шаг», надо пересчитывать на длину шага — sub.
  const SLOW = 0.1; // ход времени, когда фокус даёт прицелиться (focus.js)

  // Последний удар — по боссу или по последнему кирпичу уровня — всегда в замедлении: мяч вползает в цель, и видно, как она
  // разлетается. Большие взрывы — тоже, но в обычной игре только цепочка из CHAIN зарядов и больше и не чаще раза в REST с
  // (красиво, но от частого устаёшь), а в головоломке — любой. Время плавно тормозит перед ударом, стоит, пока горит
  // фитиль и расходится волна, и плавно разгоняется обратно. LEAD — с игры, остальное — с экрана.
  const CHAIN = 3, REST = 45;
  const BLAST = 0.15;                     // ход времени во время взрыва
  const LEAD = 0.1, LEAD_LAST = 0.14;     // за сколько до удара начинать: к заряду, к последней цели
  const SLOW_IN = 0.2, SLOW_OUT = 0.6;    // торможение и разгон
  const BLAST_HOLD = 0.7;                 // сколько держать после взрыва
  const LAST_HOLD = 0.7, BOSS_HOLD = 1.3; // после последнего удара: кирпич, босс
  const BLAST_MAX = 3;                    // дольше не тянуть, даже если рвётся цепочка; головоломка потом столько же отдыхает

  // Последний удар нанесён: замедление, даже если недавно уже было
  function finale(hold) { const s = G.slo; s.last = true; s.used = 0; s.hold = Math.max(s.hold, hold); }
  // Последний кирпич уровня: от него расходятся кольцо и россыпь искр его цвета
  function lastBrick() {
    finale(LAST_HOLD);
    const k = G.fell;
    if (!k) return;
    G.waves.push({ x: k.x, y: k.y, t: 0, max: 0.6, r: 170 });
    sparks(k.x, k.y, 34, k.color, 520);
    sparks(k.x, k.y, 14, [1, 0.97, 0.88], 300);
    puff(k.x, k.y, k.color, k.rad * 4, 0.4);
    AK.Blast.dust(G, k.x, k.y, 90, k.color, 1);
  }

  const isGoal = k => (G.puzzle?.goal === 'hearts' ? k.kind === 'heart' : G.geode ? k.kind === 'quartz' && !k.ice : !FIXED[k.kind]);
  // Кончится ли бой или уровень, если кирпич k потеряет dmg
  function ends(k, dmg) {
    const bs = G.boss;
    if (!k.boss) return !bs && !G.mine && G.goal === 1 + AK.Gear.tail(k) && k.hp <= dmg && isGoal(k); // с принтером рассыплется и всё, что он напечатал
    if (!bs || !bs.born || bs.dying) return false;
    return (k.boss === 'core' && (k.hp <= dmg || AK.Escort.last1(G))) || (!!bs.worth && !bs.spare(k, dmg));
  }

  // Сколько зарядов рванёт, если рванёт k
  function chainOf(k) {
    const out = [k];
    for (const a of out) for (const q of G.bricks) {
      if (q.alive && !q.ghost && q.kind === 'explosive' && !out.includes(q) && Math.hypot(q.x - a.x, q.y - a.y) - q.rad * 0.5 < RAD) out.push(q);
    }
    return out.length;
  }

  // Снесёт ли заряд, который вот-вот рванёт, все оставшиеся цели
  function lastBlast() {
    if (G.boss || G.mine || !(G.goal > 0 && G.goal < 12)) return false;
    return G.explQ.some(e => e.t <= LEAD_LAST && G.goal === G.bricks.filter(k =>
      k.alive && !k.ghost && k.hp <= 2 && k.kind !== 'explosive' && isGoal(k) && Math.hypot(k.x - e.x, k.y - e.y) - k.rad * 0.5 < RAD).length);
  }

  // Что впереди: 2 — последний удар, 1 — мяч летит во взрывчатку, ради которой стоит замедлиться, 0 — ничего такого.
  // Идём по пути каждого мяча до первой преграды.
  function ahead() {
    if (G.explQ.length && lastBlast()) return 2;
    const bs = G.boss, low = bs ? bs.born && !bs.dying && (bs.worth || bs.core.hp <= CORE_HIT || AK.Escort.last1(G)) : G.goal === 1 || AK.Gear.low(G);
    let best = 0;
    for (const b of G.balls) {
      const v = b.stuck || b.bub || b.grip ? 0 : Math.hypot(b.vx, b.vy), lead = low ? LEAD_LAST : LEAD, len = v * lead;
      const close = k => k.alive && !k.ghost && Math.hypot(k.x - b.x, k.y - b.y) < len + k.rad + b.r && !(b.pass && spared(b.pass, k));
      if (!len || !G.bricks.some(k => (k.kind === 'explosive' || (low && !k.boss === !bs)) && close(k))) continue;
      const list = G.bricks.filter(close), n = Math.ceil(len / 4), fire = lit(b) || b.pierce > 0;
      path: for (let i = 1; i <= n; i++) {
        const t = (lead * i) / n, x = b.x + b.vx * t, y = b.y + b.vy * t;
        if (x < L + b.r || x > RX - b.r || y < T + b.r) break;
        for (const k of list) {
          const u = x - k.vx * t, v = y - k.vy * t; // кирпич к этому времени тоже сдвинется
          const h = k.circle ? P.circleVsCircle(u, v, b.r, k.x, k.y, k.circle) : P.circleVsPoly(u, v, b.r, k.world, k.orient);
          if (!h) continue;
          const heart = k.boss === 'core', hard = armored(k, h.nx, h.ny);
          if (low && !hard && ends(k, fire && !heart ? 99 : b.precise || (heart && fire) ? CORE_HIT : 1)) return 2;
          if (k.kind === 'explosive') {
            if (t <= LEAD && (G.challenge ? !waits(k) : chainOf(k) >= CHAIN)) best = 1;
            break path;
          }
          const through = !hard && !heart && (k.kind === 'glass' || (fire && !FIXED[k.kind] && (b.pierce > 0 || !(k.boss || k.esc)))) || (k.kind === 'gate' && AK.Puzzle.passes(k, b, h.nx, h.ny));
          if (!through) break path;
        }
      }
    }
    return best;
  }

  // Карман «Жеоды», задетый во время сюрприза, рванёт только после него (geode-tricks.js): замедлять время ещё не из-за чего
  const waits = k => k.pz?.geo != null && !!G.geode.tricks.now, burning = () => G.explQ.some(e => !(e.k && waits(e.k)));
  function blastPace(dt) {
    const s = G.slo, end = AK.End.near(G), floor = end ? AK.End.floor(G) : BLAST, next = end ? 2 : ahead(); // end — падает последний мяч
    s.rest = Math.max(0, s.rest - dt);
    if (next === 2 && !s.last) { s.last = true; s.used = 0; }
    if (!s.on && (s.last || (!s.rest && (s.hold > 0 || (G.challenge && burning()) || next > 0)))) { s.on = true; s.used = 0; }
    if (s.on) {
      const want = s.hold > 0 || burning() || next > 0;
      s.used += dt;
      if (!want || s.used > BLAST_MAX) {
        s.on = false;
        // мяч пролетел мимо — не считается; после последнего удара отдых не дольше, чем оставалось
        if (G.challenge) s.rest = want ? BLAST_MAX : 0;
        else if (s.used < 0.3) s.rest = Math.max(s.rest, 1);
        else if (!s.last) s.rest = REST;
        s.last = false;
      }
    }
    s.hold = Math.max(0, s.hold - dt);
    const to = s.on ? floor : 1;
    s.pace = s.pace > to ? Math.max(to, s.pace * BLAST ** (dt / SLOW_IN)) : Math.min(to, s.pace * BLAST ** (-dt / SLOW_OUT));
    return s.pace;
  }

  G.update = function (dt) {
    if (G.state === 'over' && !G.paused) { ending(dt); return; }
    const live = !G.paused && !G.focus?.aim;
    const pace = live ? Math.min(blastPace(dt), G.focus?.slow > 0 ? SLOW : 1) : 1;
    if (live) G.pace = pace;
    G.time += dt * pace; G.lag += dt * (1 - pace);
    if (G.paused) { if (G.magnet) { G.magnet = 0; sfx('magnet', 0, 0); } return; }
    if (G.puzzle) AK.Puzzle.turnMirrors(G, dt, pzApi);
    if (G.focus?.aim) {
      AK.Blast.step(G, dt, dt); // пока целишься, дым рассеивается и не мешает смотреть
      // На подаче можно дождаться просвета, не сдвигая ракетку. В полёте
      // останавливаем всё, иначе створка могла бы наехать на застывший мяч.
      if (G.focus.timed && (G.focus.aim.b.stuck || G.focus.aim.b.grip)) {
        for (const k of G.focus.motors) if (k.alive && AK.Puzzle.running(G, k)) {
          k.pz.mt += dt * 0.4;
          pose(k, k.pz.mt);
        }
        G.focus.aim.traced = null;
      }
      return;
    }
    if (G.focus?.slow > 0) G.focus.slow = Math.max(0, G.focus.slow - dt);
    G.acc = Math.min(G.acc + dt, STEP * 10); // время экрана: на каждые STEP — шаг
    while (G.acc >= STEP && G.state !== 'over') { step(STEP * pace); G.acc -= STEP; }
    G.flash *= Math.exp(-dt * 5); // вспышка слепит глаз, а не мир: гаснет по часам экрана
    dt *= pace;
    // гул магнита глушим и в демо: если проиграть с зажатой кнопкой, иначе он так и гудел бы
    A.magnet(G.demo ? 0 : G.magnet, pan(G.paddle.x));
    const f = Math.exp(-dt * 7);
    G.shake *= f; G.aberr *= f;
    G.gview += ((G.gravity ? 1 : 0) - G.gview) * (1 - Math.exp(-dt * 4)); // сетка поля плавно распрямляется
  };

  AK.G = G;
})(window.AK);
