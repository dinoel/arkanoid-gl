'use strict';
// Крушение — бесконечный режим (в коде — «шахта», G.mine). С неба в море один за другим опускаются корабли
// пришельцев, а ракетка — лодка на воде под ними. Корпус (фон, renderer.js) и плиты едут вниз вместе.
// Какие бывают корабли — fleet.js, из каких вещей — holds.js; вещи висят на цепях и рушатся целиком — pods.js; пушки — guns.js.
// Спуск медленно ускоряется со временем; когда низ поля пустеет, корабль подтягивается быстрее.
// Он спускается до самой ракетки: кирпич, задевший её, — минус жизнь, и кирпичи вокруг неё рассыпаются; ушедший мимо неё в воду
// съедают рыбки: он крошится на куски, и они к ним сплываются. Неразрушимых кирпичей на кораблях нет.
// Корабль конечен — четыре-шесть ярусов, — а наверху у него рубка: BRIDGE_H px без плит. Когда она въезжает на экран, корабль
// замирает и из неё вылетает босс (boss.js, по кругу, с каждым кругом злее). От его рёва плиты, что ещё целы, осыпаются цепью от
// рубки вниз (очки и золото как обычно): поле — для боя, а бой такой же, как в «Классике», — три акта, щит и свита (escort.js).
// Босс повержен — за корабль бонус и жизнь, игрок выбирает из двух следующий (fork.js), разбитый корпус уходит под воду, а сверху,
// после полосы неба, опускается новый. Мерило забега — глубина: метр — MPX px спуска. Рекорд хранится в браузере.
// Бонусы здесь такие же скупые, как в «Классике» (game.js scarce), поэтому плиты разбирает игрок, и спуск рассчитан на него.
//
// Координаты: кирпич стоит в «координатах корабля» (by и центры его движения), на экране он ниже на scroll —
// сколько всё уже спустилось (game.js → pose). top — верх уложенных плит, hullTop — верх корпуса (верх рубки),
// bow — низ корпуса, всё в тех же координатах.
(function (AK) {
  const { U } = AK;
  const { clamp } = U;
  const MPX = 7.5;                 // px спуска на метр глубины
  const V0 = 6, ACC = 0.013, VMAX = 20; // скорость спуска, px/s: в начале, прибавка за секунду игры, предел
  const FINE = 0.65, UP = 80;      // на компьютере кирпичи мельче, плиты гуще, а ракетка короче: там спуск во столько раз медленнее, и плиты висят на UP px выше
  const CATCH = 80;                // px/s сверх неё, когда нижний кирпич выше EMPTY_Y (поле пустеет)
  const EMPTY_Y = 420, EMPTY_W = 250; // откуда подтягиваем и за сколько px выше — в полную силу
  const HEAVY_Y = 580, HEAVY_W = 200, HEAVY = 0.8; // нижний кирпич ниже — кораблю всё труднее опускаться: на HEAVY_W px ниже он медленнее на такую долю
  const WALL = 7;                  // столько кирпичей у воды — уже стена, и корабль тормозит в полную силу; один-два её не держат
  const SCRAPS = 3, SHED = 2.5, RUSH = 260; // ярусы кончились, плит осталось не больше стольких — через SHED с осыпаются и они, и рубка опускается на столько px/с быстрее
  const SLOW = 0.6;                // бонус «медленно» замедляет и спуск
  const WARN = 200;                // за сколько px над ракеткой начинается тревога (danger от 0 до 1)
  const WARN_X = 40;               // тревожат кирпичи над ракеткой и на столько px в стороны от неё
  const CLEAR = 220;               // кирпич по ракетке: рассыпаются кирпичи, чей низ ниже её верха − CLEAR
  const SINK = 6;                  // кирпич съеден рыбками, уйдя низом на столько px под воду
  const BRIDGE_H = 360;            // px: рубка наверху корабля — без плит, там появляется босс
  const HALT_Y = 10;               // корабль замирает, когда верх рубки на столько px ниже верхней стенки
  const BOW_PAD = 46;              // px: корпус ниже нижних плит — там висят пушки
  const TOP_PAD = 26;              // px: от верхнего яруса до рубки
  const SKY_GAP = 520;             // px неба между кораблями; на компьютере больше на UP, чтобы разбитый успел уйти под воду
  const WRECK_GAP = 0.035;         // с между кирпичами, осыпающимися от рёва босса
  const LULL = 1.5;                // с: сколько тонет в тишине, прежде чем спросить, кто следующий
  const RISE_Y = 330, PATIENCE = 4; // …и мяч в этот миг летит вверх и ещё не высоко; дольше стольких с не ждём
  const SINK_V = 210;              // px/s: разбитый корабль уходит под воду, следующий опускается
  const SHIP_BONUS = 3000, SHIP_BONUS_K = 1500; // очков за разбитый корабль: + за каждый следующий
  const START_Y = 470;             // низ первых плит на экране в начале
  const SPAWN_PAD = 30;            // новый ярус укладывается, когда верх плит опускается до T − SPAWN_PAD
  const PRUNE_T = 0.5;             // с между чистками списка кирпичей
  const PRUNE_Y = 1460;            // разбитые подвижные кирпичи, ушедшие так низко, из списка убираются
  const DRAIN = 0.35, EBB = 9;     // px/s: вода понемногу уходит, а пока тонет разбитый корабль — быстрее: следующий встречаем почти при тихой воде
  const BEST_KEY = 'brick-tide.mineBest';

  function loadBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) { return 0; }
  }

  // Корабль номер i, низ корпуса — в bow (координаты корабля). name — какой (fleet.js); не сказано — по сиду
  function ship(m, i, bow, name = AK.Fleet.kind(m.seed, i, m.name)) {
    m.ship = i; m.name = name; m.tiers = AK.Fleet.plan(name, m.seed, i); m.laid = 0;
    if (!i && AK.Body.from) { const at = m.tiers.findIndex(t => t.zone === AK.Body.from.zone); if (at > 0) m.tiers.splice(0, at); } // ещё раз — с той части тела, где проиграл
    m.bow = bow; m.top = bow - BOW_PAD; m.hullTop = m.top - m.tiers.reduce((h, t) => h + t.h, 0) - TOP_PAD - BRIDGE_H;
    m.pods = []; m.links = []; m.flesh = AK.Flesh.fresh(); m.guns = AK.Guns.fresh(); AK.Body.start(m);
  }
  // Состояние забега — G.mine; phase: ship — спуск, boss — бой у рубки, wreck — босса не стало, fork — выбор следующего,
  // sink — разбитый уходит под воду, следующий опускается
  function create(seed, up = AK.G.big ? 0 : UP) {
    const m = {
      seed, up, scroll: 0, v: V0, vNow: 0, playT: 0, pruneT: PRUNE_T, phase: 'ship', name: null, next: null, fallen: 0,
      depth: 0, best: loadBest(), danger: 0, low: -Infinity, floor: 800, hits: 0, eaten: 0,
      old: null, order: null, wreckT: 0, left: 1, wall: 0, shed: 0,
    };
    ship(m, 0, START_Y - up + BOW_PAD);
    return m;
  }

  // Следующий ярус ложится на уложенные: его движения и место — в координатах корабля
  function spawn(G, api) {
    const m = G.mine, tier = m.tiers[m.laid++], top = m.top - tier.h, fresh = [];
    for (const s of tier.bricks) {
      s.y += top;
      if (s.motion) {
        const mo = s.motion = Object.assign({}, s.motion);
        if (mo.type === 'orbit' || mo.type === 'track') mo.cy += top;
        else if (mo.type === 'swing') mo.py += top;
      }
      s.mine = true; s.t0 = G.levelTime;
      const k = api.makeBrick(s);
      k.tier = m.laid - 1; k.ship = m.ship; k.gun = !!s.gun;
      if (s.role === 'eye') k.phase = 1.9; // глаза — одинаковые
      G.bricks.push(k);
      fresh.push(k);
    }
    api.markFood(fresh.filter(k => !k.gun && !tier.bricks[fresh.indexOf(k)].beam));
    for (const p of tier.pods) Object.assign(AK.Pods.make(m, p, fresh, top), { zone: tier.zone, tier: m.laid - 1 });
    m.top = top;
  }

  function fill(G, api) {
    const m = G.mine;
    while (m.laid < m.tiers.length && m.top + m.scroll > G.T - SPAWN_PAD) spawn(G, api);
  }

  // Плиты корабля осыпаются одна за другой, от рубки вниз
  function crumble(G, dt, api) {
    const m = G.mine;
    if (!m.order?.length) return;
    m.wreckT += dt;
    while (m.order.length && m.wreckT >= 0) {
      const k = m.order.shift();
      if (!k.alive) continue;
      api.wreck(k, m.order.length % 4 === 0);
      m.wreckT -= WRECK_GAP;
    }
  }
  function shake(G) {
    const m = G.mine, cx = 360, cy = m.hullTop + m.scroll + BRIDGE_H / 2, far = k => Math.hypot(k.x - cx, k.y - cy);
    m.order = G.bricks.filter(k => k.alive && k.mine && k.ship === m.ship).sort((a, b) => far(a) - far(b));
    m.wreckT = 0;
  }

  // Разбитые кирпичи из списка убираются: каждый шаг его обходят осколки, мячи и поле тяготения, а здесь
  // разбитых копилось бы без конца. Подвижные — только когда ушли далеко вниз: на них держится нарисованная
  // оснастка (нити маятников, оси роторов, рельсы), а она остаётся и после того, как кирпичи разбиты.
  // Кирпичи босса — когда босса не стало.
  function prune(G) {
    const s = G.mine.scroll, boss = !!G.boss;
    const gone = k => !k.alive && (k.boss ? !boss : !k.motion || k.by + s > PRUNE_Y);
    if (G.bricks.some(gone)) G.bricks = G.bricks.filter(k => !gone(k));
  }

  // На корабле-призраке темно: кирпичи помнят свет мяча (lamps.js). Босс и следующий корабль — снова при свете
  function dusk(G) {
    const m = G.mine, want = ((m.phase === 'ship' && AK.Fleet.KINDS[m.name].dark) || AK.Body.dark(m)) && !G.demo;
    if (want && !G.dark) G.dark = { kind: 'glow', k: 0, flash: 0, t: 0, said: !!m.body, off: false };
    if (G.dark) { G.dark.off = !want; if (!want && G.dark.k <= 0) G.dark = null; }
  }
  // Нижний край кирпича на экране
  function bottom(k) {
    if (k.circle) return k.y + k.circle;
    let y = -Infinity;
    const w = k.world;
    for (let i = 1; i < w.length; i += 2) if (w[i] > y) y = w[i];
    return y;
  }
  // Задевает ли кирпич ракетку (капсула: отрезок ±hw и радиус r) — пробуем кругами вдоль отрезка
  function onPaddle(k, p, P) {
    if (Math.abs(k.x - p.x) > p.hw + p.r + k.rad || Math.abs(k.y - p.y) > p.r + k.rad) return false;
    for (let i = 0; i <= 8; i++) {
      const x = p.x - p.hw + (p.hw * i) / 4;
      if (k.circle ? P.circleVsCircle(x, p.y, p.r, k.x, k.y, k.circle) : P.circleVsPoly(x, p.y, p.r, k.world, k.orient)) return true;
    }
    return false;
  }

  const Mine = {
    MPX, CLEAR, BRIDGE_H, START_Y, UP,
    create,
    loadBest,
    // Уровень для game.js → startLevel: кирпичей нет, их укладывает start
    level(G) {
      const seedInt = U.seedFrom(G.seed, 'mine');
      const rng = U.rng(seedInt);
      return { bricks: [], gen: 'mine', seedInt, title: 'Falling Ships', name: U.levelName(rng), c1: U.hsl(0.08, 0.7, 0.5), c2: U.hsl(0.16, 0.75, 0.55), rng };
    },
    start(G, api) {
      G.mine = create(G.seed);
      G.level = 1;
      fill(G, api);
    },
    // Сколько метров корабль ещё опустится до рубки (пока он спускается), иначе 0
    toBridge(G) {
      const m = G.mine;
      return m.phase === 'ship' ? Math.max(0, Math.ceil((G.T + HALT_Y - (m.hullTop + m.scroll)) / MPX)) : 0;
    },
    step(G, dt, api) {
      const m = G.mine;
      const going = G.state === 'play' && G.balls.some(b => !b.stuck);
      if (going) m.playT += dt;
      m.v = Math.min(V0 + ACC * m.playT, VMAX) * (G.big ? 1 : FINE);
      if (m.phase === 'ship') {
        // поле пустеет — корабль подтягивается
        const bare = m.laid >= m.tiers.length && !m.pods.some(q => q.mode !== 'hang');
        const catchUp = bare && !m.left ? RUSH : CATCH * clamp((EMPTY_Y - (Number.isFinite(m.low) ? m.low : G.T)) / EMPTY_W, 0, 1);
        m.shed = going && bare && m.left && m.left <= SCRAPS ? m.shed + dt : 0;
        if (m.shed > SHED) for (const k of G.bricks) if (k.alive && k.mine && !k.boss) api.wreck(k, true);
        // а у самой воды тормозит: стена давит, но не обгоняет того, кто с ней справляется
        const heavy = 1 - HEAVY * clamp((m.low + m.up - HEAVY_Y) / HEAVY_W, 0, 1) * clamp(m.wall / WALL, 0, 1);
        m.vNow = going ? (m.v * heavy + catchUp) * (G.pw.slow > 0 ? SLOW : 1) : 0;
        // рубка на экране — замираем, вылетает босс
        if (m.hullTop + m.scroll + m.vNow * dt >= G.T + HALT_Y) {
          m.vNow = Math.max(0, (G.T + HALT_Y - m.hullTop - m.scroll) / dt);
          m.phase = 'boss';
          api.startBoss(m.ship);
          shake(G);
        }
      } else if (m.phase === 'boss') {
        m.vNow = 0;
        crumble(G, dt, api);
        const bs = G.boss;
        if (!bs || (bs.dying && !bs.parts.some(k => k.alive) && !G.escort?.list.length)) {
          G.boss = G.escort = null;
          G.bricks = G.bricks.filter(k => !k.boss);
          m.phase = 'wreck';
        }
      } else if (m.phase === 'wreck') {
        m.vNow = 0;
        crumble(G, dt, api);
        if (!m.order.length) {
          api.shipDown(m.ship, SHIP_BONUS + SHIP_BONUS_K * m.ship, AK.Fleet.prize(m.name));
          m.phase = 'fork'; m.wait = LULL; m.asked = false; m.next = null;
        }
      } else if (m.phase === 'fork') {
        // на горизонте два корабля (fork.js): плывём навстречу тому, что выберут. Спросить некого — тому, чья очередь
        // спрашиваем, пока мяч летит вверх: вернулся в игру — есть время осмотреться
        m.vNow = 0;
        const calm = G.state !== 'play' || G.balls.every(b => b.stuck || (b.vy < 0 && b.y > RISE_Y));
        if ((m.wait -= dt) <= 0 && !m.asked && (calm || m.wait < -PATIENCE)) { m.asked = true; if (!api.fork(AK.Fleet.fork(m.seed, m.ship + 1, m.name), name => { m.next = name; })) m.next = AK.Fleet.kind(m.seed, m.ship + 1, m.name); }
        if (m.next) {
          // следующий корабль — над разбитым, через полосу неба; разбитый уходит под воду
          m.old = { top: m.hullTop, bow: m.bow, zones: m.body?.zones, gore: m.flesh.gore };
          ship(m, m.ship + 1, m.hullTop - SKY_GAP - m.up, m.next);
          m.phase = 'sink'; if (AK.Fleet.KINDS[m.name].live) AK.Trance?.soon('hive');
        }
      } else if (m.phase === 'sink') {
        m.vNow = SINK_V;
        // новый корабль на месте — дальше как обычно
        if (m.bow + m.scroll + m.vNow * dt >= START_Y - m.up + BOW_PAD) {
          m.vNow = Math.max(0, (START_Y - m.up + BOW_PAD - m.bow - m.scroll) / dt);
          m.phase = 'ship';
          api.shipIn(m.ship, Mine.toBridge(G), AK.Fleet.KINDS[m.name]);
        }
      }
      m.scroll += m.vNow * dt;
      if (m.old && m.old.top + m.scroll > G.H + 60) m.old = null; // разбитый совсем ушёл
      const depth = m.scroll / MPX;
      if (Math.floor(depth) !== Math.floor(m.depth)) {
        // мяч чуть быстрее с глубиной, но не так, как на поздних уровнях (game.js → targetSpeed)
        G.level = 1 + Math.min(Math.floor(depth / 60), 5);
        const hue = AK.Fleet.KINDS[m.name].hue;
        G.lv.c1 = U.hsl(hue, 0.7, 0.5); G.lv.c2 = U.hsl(hue + 0.08, 0.75, 0.55);
      }
      m.depth = depth;
      if (AK.Water.on) AK.Water.add(-(m.phase === 'sink' || m.phase === 'fork' ? EBB : DRAIN) * dt);
      fill(G, api);
      AK.Pods.step(G, dt, api);
      AK.Guns.step(G, dt, api);
      AK.Flesh.step(G, dt, api);
      AK.Body.step(G, dt, api);
      dusk(G);
      if ((m.pruneT -= dt) <= 0) { m.pruneT = PRUNE_T; prune(G); }
    },
    // Плиты у ракетки — после того как кирпичи и ракетка встали на места этого шага (game.js → step).
    // Кирпич, задевший ракетку, стоит жизни; ушедший мимо неё в воду съедают рыбки. Тревога — по кирпичам над ракеткой и рядом. Босса и его свиты это не касается.
    check(G, api) {
      const m = G.mine, p = G.paddle, P = AK.P;
      // low — низ нижнего кирпича корабля, floor — нижнего вообще, с боссом (ниже него осколкам не во что удариться)
      let low = -Infinity, floor = -Infinity, near = -Infinity, hit = null, left = 0, wall = 0;
      const x0 = p.x - p.hw - p.r - WARN_X, x1 = p.x + p.hw + p.r + WARN_X;
      for (const k of G.bricks) {
        if (!k.alive) continue;
        const y = bottom(k);
        if (y > floor) floor = y;
        if (k.boss || k.esc || (k.pod && k.pod.mode === 'fall')) continue; // что рушится, считает pods.js
        left++;
        if (y > HEAVY_Y - m.up) wall++;
        if (y > low) low = y;
        if (y > near && k.x + k.rad > x0 && k.x - k.rad < x1) near = y;
        if (!hit && y > p.y - p.r - 1 && onPaddle(k, p, P)) hit = k;
        else if (y > api.surfAt(k.x) + SINK && !onPaddle(k, p, P)) { api.eatBrick(k); m.eaten++; }
      }
      m.low = low; m.floor = floor; m.left = left; m.wall = wall;
      m.danger = Math.max(clamp((near - (p.y - p.r - WARN)) / WARN, 0, 1), AK.Pods.threat(G, x0, x1));
      if (hit) {
        m.hits++;
        const cut = p.y - p.r - CLEAR;
        for (const k of G.bricks) if (k.alive && !k.boss && !k.esc && !AK.Pods.falling(k) && bottom(k) > cut) api.crush(k);
        m.low = -Infinity; m.danger = 0;
        api.paddleHit(hit);
      }
    },
    // Корпуса для фона (renderer.js): [верх, низ] на экране — текущего и уходящего под воду (или null)
    hulls(m) {
      return [[m.hullTop + m.scroll, m.bow + m.scroll], m.old ? [m.old.top + m.scroll, m.old.bow + m.scroll] : null];
    },
    // Конец забега: рекорд глубины
    saveBest(G) {
      const m = G.mine;
      if (!m || G.demo) return false;
      const d = Math.floor(m.depth);
      if (d <= m.best) return false;
      m.best = d;
      try { localStorage.setItem(BEST_KEY, String(d)); } catch (e) { /* без хранилища */ }
      return true;
    },
  };
  AK.Mine = Mine;
})(window.AK);
