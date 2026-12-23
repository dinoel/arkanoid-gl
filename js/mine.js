'use strict';
// Крушение — бесконечный режим (в коде — «шахта», G.mine). С неба в море один за другим опускаются корабли
// пришельцев, а ракетка — лодка на воде под ними. Кладка — бронеплиты на корпусе корабля: корпус (фон,
// renderer.js) и кирпичи едут вниз вместе. Плиты собраны из кусков (levelgen.js → chunk): комнат-отсеков
// из библиотеки, которые выбираются по весам, зависящим от глубины, — простые уходят, сложные появляются.
// Спуск медленно ускоряется со временем; когда верх поля пустеет, корабль подтягивается быстрее.
// Корабль спускается до самой ракетки: кирпич, задевший её, — минус жизнь, и кирпичи вокруг неё рассыпаются;
// ушедший мимо неё в воду съедают рыбки: он крошится на куски, и они к ним сплываются. Сталь над ракеткой
// перемалывается без штрафа.
// Корабль конечен (shipLen; каждый следующий длиннее), а наверху у него рубка — BRIDGE_H px без плит. Когда
// рубка въезжает на экран, корабль замирает и из неё вылетает босс (boss.js: змей, медуза, скат, Горгона
// по кругу, с каждым кругом злее). Босс повержен — остатки корабля рассыпаются цепью от рубки (очки и золото
// как обычно), за корабль — бонус и жизнь, разбитый корпус быстро уходит под воду, а сверху, после полосы неба,
// опускается следующий корабль. Мерило забега — глубина: метр — MPX px спуска. Рекорд хранится в браузере.
//
// Координаты: кирпич стоит в «координатах корабля» (by и центры его движения), на экране он ниже на scroll —
// сколько всё уже спустилось (game.js → pose). top — верх уложенных плит, hullTop — верх корпуса (верх рубки),
// bow — низ корпуса, всё в тех же координатах.
(function (AK) {
  const { U } = AK;
  const { clamp } = U;
  const MPX = 30;                  // px спуска на метр глубины
  const V0 = 6, ACC = 0.03, VMAX = 30; // скорость спуска, px/s: в начале, прибавка за секунду игры, предел
  const CATCH = 50;                // px/s сверх неё, когда нижний бьющийся кирпич выше EMPTY_Y (поле пустеет)
  const EMPTY_Y = 420, EMPTY_W = 250; // откуда подтягиваем и за сколько px выше — в полную силу
  const SLOW = 0.6;                // бонус «медленно» замедляет и спуск
  const STEEL_GAP = 24;            // сталь перемалывается на столько px выше ракетки
  const WARN = 200;                // за сколько px над ракеткой начинается тревога (danger от 0 до 1)
  const WARN_X = 40;               // тревожат кирпичи над ракеткой и на столько px в стороны от неё
  const CLEAR = 170;               // кирпич по ракетке: рассыпаются кирпичи, чей низ ниже её верха − CLEAR
  const SINK = 6;                  // кирпич съеден рыбками, уйдя низом на столько px под воду
  const SHIP_M0 = 150, SHIP_DM = 40, SHIP_MMAX = 300; // длина корабля, м: первого, прибавка, предел
  const BRIDGE_H = 360;            // px: рубка наверху корабля — без плит, там появляется босс
  const HALT_Y = 10;               // корабль замирает, когда верх рубки на столько px ниже верхней стенки
  const BOW_PAD = 30;              // px: корпус ниже нижних плит
  const FIT_TRY = 4;               // сколько кусков пробовать уложить под рубку, прежде чем корабль полон
  const SKY_GAP = 520;             // px неба между кораблями
  const WRECK_GAP = 0.035;         // с между кирпичами, рассыпающимися после победы
  const SINK_V = 150;              // px/s: разбитый корабль уходит под воду, следующий опускается
  const SHIP_BONUS = 3000, SHIP_BONUS_K = 1500; // очков за разбитый корабль: + за каждый следующий
  const START_Y = 470;             // низ первых плит на экране в начале
  const SPAWN_PAD = 30;            // новый кусок укладывается, когда верх плит опускается до T − SPAWN_PAD
  const PRUNE_T = 0.5;             // с между чистками списка кирпичей
  const PRUNE_Y = 1460;            // разбитые подвижные кирпичи, ушедшие так низко, из списка убираются
  const DRAIN = 1.2;               // px/s: вода понемногу уходит (иначе только поднималась бы)
  const BEST_KEY = 'brick-tide.mineBest';

  function loadBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) { return 0; }
  }
  const shipLen = i => Math.min(SHIP_M0 + SHIP_DM * i, SHIP_MMAX) * MPX;

  // Корабль номер i, низ корпуса — в bow (координаты корабля)
  function ship(m, i, bow) {
    m.ship = i; m.bow = bow; m.top = bow - BOW_PAD; m.hullTop = bow - shipLen(i); m.full = false;
  }
  // Состояние забега — G.mine; phase: ship — спуск, boss — бой в рубке, wreck — корабль рассыпается,
  // sink — разбитый уходит под воду, следующий опускается
  function create(seed) {
    const m = {
      seed, scroll: 0, v: V0, vNow: 0, playT: 0, idx: 0, prev: null, pruneT: PRUNE_T, phase: 'ship',
      depth: 0, best: loadBest(), danger: 0, line: 800, low: -Infinity, floor: 800, hits: 0, eaten: 0,
      old: null, order: null, wreckT: 0,
    };
    ship(m, 0, START_Y + BOW_PAD);
    return m;
  }

  // Кусок сверху: кладётся с зазором над уложенными плитами; его движения и место — в координатах корабля.
  // Не влез ниже рубки — пробуем следующие (FIT_TRY), не влез ни один — корабль полон.
  function spawn(G, api) {
    const m = G.mine;
    let c, dy, n = 0;
    for (;;) {
      c = AK.LevelGen.chunk(m.idx, m.depth, m.seed, m.prev);
      dy = m.top - c.gap - c.y1;
      if (c.y0 + dy >= m.hullTop + BRIDGE_H) break;
      m.idx++;
      if (++n >= FIT_TRY) { m.full = true; return; }
    }
    const fresh = [];
    for (const s of c.bricks) {
      s.y += dy;
      if (s.motion) {
        const mo = s.motion = Object.assign({}, s.motion);
        if (mo.type === 'orbit' || mo.type === 'track') mo.cy += dy;
        else if (mo.type === 'swing') mo.py += dy;
      }
      s.mine = true; s.t0 = G.levelTime;
      const k = api.makeBrick(s);
      k.chunk = m.idx; k.ship = m.ship;
      G.bricks.push(k);
      fresh.push(k);
    }
    api.markFood(fresh);
    m.top = c.y0 + dy;
    m.idx++;
    m.prev = c.name;
  }

  function fill(G, api) {
    const m = G.mine;
    let n = 0;
    while (!m.full && m.top + m.scroll > G.T - SPAWN_PAD && n++ < 8) spawn(G, api);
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
    MPX, CLEAR, BRIDGE_H,
    create,
    loadBest,
    shipLen,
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
      m.v = Math.min(V0 + ACC * m.playT, VMAX);
      if (m.phase === 'ship') {
        // поле пустеет — корабль подтягивается
        const catchUp = CATCH * clamp((EMPTY_Y - (Number.isFinite(m.low) ? m.low : G.T)) / EMPTY_W, 0, 1);
        m.vNow = going ? (m.v + catchUp) * (G.pw.slow > 0 ? SLOW : 1) : 0;
        // рубка на экране — замираем, вылетает босс
        if (m.hullTop + m.scroll + m.vNow * dt >= G.T + HALT_Y) {
          m.vNow = Math.max(0, (G.T + HALT_Y - m.hullTop - m.scroll) / dt);
          m.phase = 'boss';
          api.startBoss(m.ship);
        }
      } else if (m.phase === 'boss') {
        m.vNow = 0;
        const bs = G.boss;
        if (!bs || (bs.dying && !bs.parts.some(k => k.alive))) {
          G.boss = null;
          G.bricks = G.bricks.filter(k => !k.boss);
          // остатки корабля рассыпаются от рубки вниз
          const cx = 360, cy = m.hullTop + m.scroll + BRIDGE_H / 2;
          m.order = G.bricks.filter(k => k.alive && k.mine && k.ship === m.ship)
            .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
          m.phase = 'wreck'; m.wreckT = 0;
        }
      } else if (m.phase === 'wreck') {
        m.vNow = 0;
        m.wreckT += dt;
        while (m.order.length && m.wreckT >= 0) {
          const k = m.order.shift();
          if (!k.alive) continue;
          api.wreck(k, m.order.length % 4 === 0);
          m.wreckT -= WRECK_GAP;
        }
        if (!m.order.length) {
          // следующий корабль — над разбитым, через полосу неба; разбитый уходит под воду
          m.old = { top: m.hullTop, bow: m.bow };
          api.shipDown(m.ship, SHIP_BONUS + SHIP_BONUS_K * m.ship);
          ship(m, m.ship + 1, m.hullTop - SKY_GAP);
          m.phase = 'sink';
        }
      } else if (m.phase === 'sink') {
        m.vNow = SINK_V;
        // новый корабль на месте — дальше как обычно
        if (m.bow + m.scroll + m.vNow * dt >= START_Y + BOW_PAD) {
          m.vNow = Math.max(0, (START_Y + BOW_PAD - m.bow - m.scroll) / dt);
          m.phase = 'ship';
          api.shipIn(m.ship, Math.round(shipLen(m.ship) / MPX));
        }
      }
      m.scroll += m.vNow * dt;
      if (m.old && m.old.top + m.scroll > G.H + 60) m.old = null; // разбитый совсем ушёл
      const depth = m.scroll / MPX;
      if (Math.floor(depth) !== Math.floor(m.depth)) {
        // мяч чуть быстрее с глубиной, но не так, как на поздних уровнях (game.js → targetSpeed)
        G.level = 1 + Math.min(Math.floor(depth / 30), 5);
        const hue = 0.08 + depth / 700;
        G.lv.c1 = U.hsl(hue, 0.7, 0.5); G.lv.c2 = U.hsl(hue + 0.08, 0.75, 0.55);
      }
      m.depth = depth;
      if (AK.Water.on) AK.Water.add(-DRAIN * dt);
      fill(G, api);
      if ((m.pruneT -= dt) <= 0) { m.pruneT = PRUNE_T; prune(G); }
    },
    // Плиты у ракетки — после того как кирпичи и ракетка встали на места этого шага (game.js → step).
    // Сталь перемалывается над ней; бьющийся кирпич, задевший ракетку, стоит жизни; ушедший мимо неё в воду
    // съедают рыбки. Тревога — по кирпичам над ракеткой и рядом. Босса это не касается.
    check(G, api) {
      const m = G.mine, p = G.paddle, P = AK.P;
      m.line = p.y - p.r - STEEL_GAP;
      // low — низ нижнего бьющегося кирпича, floor — нижнего вообще (ниже него осколкам не во что удариться)
      let low = -Infinity, floor = -Infinity, near = -Infinity, hit = null;
      const x0 = p.x - p.hw - p.r - WARN_X, x1 = p.x + p.hw + p.r + WARN_X;
      for (const k of G.bricks) {
        if (!k.alive) continue;
        const y = bottom(k);
        if (y > floor) floor = y;
        if (k.boss) continue;
        if (k.kind === 'steel') { if (y > m.line) api.grind(k); continue; }
        if (y > low) low = y;
        if (y > near && k.x + k.rad > x0 && k.x - k.rad < x1) near = y;
        if (!hit && y > p.y - p.r - 1 && onPaddle(k, p, P)) hit = k;
        else if (y > api.surfAt(k.x) + SINK && !onPaddle(k, p, P)) { api.eatBrick(k); m.eaten++; }
      }
      m.low = low; m.floor = floor;
      m.danger = clamp((near - (p.y - p.r - WARN)) / WARN, 0, 1);
      if (hit) {
        m.hits++;
        const cut = p.y - p.r - CLEAR;
        for (const k of G.bricks) if (k.alive && !k.boss && bottom(k) > cut) api.crush(k);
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
