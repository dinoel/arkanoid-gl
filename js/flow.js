'use strict';
// Чтобы не было скучно — то, что в «Классике» следит за ходом игры (чем и как это меряется — tools/fun.cjs, docs/interest.md):
//   steer — мяч слетал к кирпичам впустую: с ракетки он уйдёт чуть в сторону, но туда, где есть во что попасть. Отклонение
//           самое маленькое из годных, и направление по-прежнему задаёт игрок: куда примет, туда мяч и летит;
//   edge  — удар краем: принял мяч самым кончиком ракетки — рисковал упустить, — и мяч пробивает насквозь два кирпича;
//   skill — игра подстраивается под игрока: −1 — новичок, 1 — мастер. Растёт за уровни без потерь, падает за упущенные
//           мячи; от него немного зависят скорость мяча, отдых рыбки-вратаря, бонусы, злость босса и сколько кирпичей
//           принесёт море. Нигде не показан.
// На кораблях есть только третье: оценка живёт один забег и с «Классикой» не смешивается. В головоломках и на фоне меню нет ничего.
(function (AK) {
  const { U, P } = AK;
  const { clamp } = U;

  const Flow = AK.Flow = { skill: 0, on: true };
  const active = G => Flow.on && !!G.sea && !G.demo, suits = G => active(G) || (Flow.on && !!G.mine && !G.demo);

  // ---------- Мяч слетал впустую ----------
  // b.idle — сколько раз подряд мяч вернулся на ракетку, ничего не задев. SWING — на сколько его можно отклонить (рад) за
  // каждый пустой полёт, MOST — самое большее; перебираем углы по FAN через один влево и вправо от настоящего
  // Под конец уровня, когда целей FEW и меньше, помогает уже с первого раза. Найденный путь мяч летит прямо (b.straight):
  // притяжение кирпичей и вращение его не гнут, иначе он промахнулся бы и закружил вокруг последнего кирпича.
  const SWING = 0.22, MOST = 0.64, FAN = 0.04, STEP = 8, FAR = 1500, FEW = 6;
  const LOW = 0.5;                 // положе этого (рад от горизонтали) не отправляем: будет летать от стенки к стенке
  const touch = (b, k, x, y) => (k.circle ? P.circleVsCircle(x, y, b.r, k.x, k.y, k.circle) : P.circleVsPoly(x, y, b.r, k.world, k.orient));
  // Во что мяч упрётся, если полетит под углом a: кирпич или null; стенки отражают. sp — его скорость: кирпич за время
  // полёта и сам сдвинется — у босса на всю секунду вперёд, а на уровне, где стены ходят туда-сюда, на полсекунды
  function meets(G, b, list, a, sp) {
    const r = b.r, x0 = G.L + r, x1 = G.R - r, y0 = G.T + r, end = G.paddle.y - 40;
    let x = b.x, y = b.y, dx = Math.cos(a) * STEP, dy = Math.sin(a) * STEP;
    const ahead = G.boss ? 1 : 0.4;
    for (let s = 0; s < FAR; s += STEP) {
      x += dx; y += dy;
      if (x < x0) { x = 2 * x0 - x; dx = -dx; } else if (x > x1) { x = 2 * x1 - x; dx = -dx; }
      if (y < y0) { y = 2 * y0 - y; dy = -dy; }
      if (dy > 0 && y > end) return null;
      const t = Math.min(s / sp, ahead);
      for (const k of list) {
        const px = x - k.vx * t, py = y - k.vy * t, u = k.x - px, v = k.y - py, q = k.rad + r;
        if (u * u + v * v < q * q && touch(b, k, px, py)) return k;
      }
    }
    return null;
  }
  Flow.steer = (G, b) => {
    const n = b.idle || 0, bs = G.boss;
    b.idle = n + 1; b.straight = false;
    if (!active(G) || b.pierce > 0 || (!n && G.goal > FEW) || (bs && (!bs.born || bs.dying))) return;
    const heart = bs && bs.faint > 0.5; // под конец боя цель — сердце
    const list = G.bricks.filter(k => k.alive && (!k.ghost || (k.kind === 'phase' && G.goal <= FEW))), good = k => k && !G.isFixed(k) && !(heart && k.boss !== 'core' && !k.esc);
    list.push(...AK.Events.targets(G));
    const a0 = Math.atan2(b.vy, b.vx), most = Math.min(SWING * (n + (G.goal > FEW ? 0 : 1)), MOST), s0 = b.vx > 0 ? -1 : 1, sp = Math.hypot(b.vx, b.vy);
    for (let d = 0; d <= most; d += FAN) for (const s of d ? [s0, -s0] : [1]) {
      const a = a0 + s * d;
      if (a > -LOW || a < LOW - Math.PI || !good(meets(G, b, list, a, sp))) continue;
      b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.straight = true; b.w = 0;
      return;
    }
  };

  // Босс вертится, и рассчитать полёт к нему нельзя: после двух промахов подряд мяч немного доворачивает в воздухе (game.js seek)
  Flow.chase = (G, b) => (active(G) ? clamp(((b.idle || 0) - 1) * 0.3, 0, 0.75) : 0);

  // Доля скорости, которая всегда остаётся у мяча на полёт вверх-вниз. Обычно 0.22, но чем дольше он ничего не задевает,
  // тем больше — и он не застрянет между боковыми стенками на полминуты
  Flow.climb = (G, b) => (active(G) && !b.straight ? clamp(0.22 + (G.dry - 2) * 0.09, 0.22, 0.55) : 0.22);

  // Вверх, от игрока, мяч летит быстрее, чем вниз: ждать меньше, а времени поймать столько же
  const UP = 1.2;
  Flow.up = (G, b) => (active(G) && b.vy < 0 && !b.rise ? UP : 1);

  // ---------- Мяч застрял ----------
  // Полторы секунды топчется на одном месте — в щели между стенкой и машиной — значит, выпускаем туда, где просторнее
  const JAM_T = 1.5, JAM_R = 46;
  Flow.unjam = (G, b, dt) => {
    if (!active(G)) return;
    if (b.jt === undefined || Math.hypot(b.x - b.jx, b.y - b.jy) > JAM_R) { b.jx = b.x; b.jy = b.y; b.jt = 0; return; }
    if ((b.jt += dt) < JAM_T) return;
    b.jt = 0;
    const list = G.bricks.filter(k => k.alive && !k.ghost && Math.hypot(k.x - b.x, k.y - b.y) < k.rad + 260), sp = Math.hypot(b.vx, b.vy) || 1;
    let best = -1, to = Math.PI / 2;
    for (let i = 0; i < 16; i++) {
      const a = Math.PI * (0.5 + i / 8), dx = Math.cos(a), dy = Math.sin(a);
      let s = 0;
      for (; s < 240; s += 5) {
        const x = b.x + dx * s, y = b.y + dy * s;
        if (x < G.L + b.r - 1 || x > G.R - b.r + 1 || y < G.T + b.r - 1 || (s > 5 && list.some(k => Math.hypot(k.x - x, k.y - y) < k.rad + b.r && touch(b, k, x, y)))) break;
      }
      if (s > best + 1) { best = s; to = a; }
    }
    b.vx = Math.cos(to) * sp; b.vy = Math.sin(to) * sp; b.w = 0;
  };

  // ---------- Удар краем ----------
  const TIP = 0.88, KEEN = 2; // кончик — всё, что дальше этой доли полуширины; сколько кирпичей мяч пробьёт
  Flow.KEEN = KEEN;
  Flow.edge = (G, b) => {
    const p = G.paddle, { tip, keen } = AK.Voyage.edge(G, TIP, KEEN), hit = active(G) && G.state === 'play' && !(p.stone > 0) && Math.abs(b.x - p.x) > p.hw * tip;
    b.keen = hit ? keen : 0;
    return hit;
  };

  // ---------- Под игрока ----------
  // Уровень без потерь; упущенный мяч и он же в бою с боссом, где терять положено; мяч, который спасла рыбка. Первое число —
  // для двух первых морей, где игрок ещё учится, второе — дальше: там на месте держится тот, кто упускает мяч раз в два
  // уровня. Раньше хватало раза в три, и хорошего игрока игра принимала за слабого. Прошёл чисто и быстрее FAST с — ещё проще
  const CLEAN = [0.2, 0.3], LOSS = [0.5, 0.32], DUEL = [0.5, 0.2], SAVE = [0.12, 0.08];
  const EARLY = 8, FAST = 60;
  const add = (G, v, sign) => { Flow.skill = clamp(Flow.skill + sign * v[G.level <= EARLY ? 0 : 1], -1, 1); };
  Flow.lost = G => { if (suits(G)) { add(G, G.boss ? DUEL : LOSS, -1); G.clean = false; } };
  Flow.saved = G => { if (active(G) && G.level > 1) add(G, SAVE, -1); };
  // Оценки ещё нет: кто видит игру впервые, начинает полегче, а кто уже дошёл до уровня level — на своём
  Flow.guess = level => clamp(-0.3 + (level - 1) * 0.08, -0.3, 0.5);
  let kept = null; // оценка из «Классики», пока идёт забег на кораблях: он начинает с неё, а меняет свою
  Flow.start = G => {
    G.clean = true;
    if (kept !== null) Flow.skill = kept;
    kept = G.mine ? Flow.skill : null;
  };
  Flow.cleared = G => { // уровень или корабль
    if (suits(G) && G.clean) add(G, CLEAN, G.level > EARLY && !G.boss && G.levelTime < FAST ? 1.5 : 1);
    G.clean = true;
  };
  // Осталась одна жизнь, а игра не идёт — в следующем выпавшем бонусе будет жизнь, но не чаще раза в три уровня
  let helped = -9;
  Flow.mercy = G => {
    if (G.level < helped) helped = -9;
    if (!active(G) || G.lives > 1 || Flow.skill > -0.2 || G.level - helped < 3) return false;
    helped = G.level;
    return true;
  };
  // Во сколько раз: up — у мастера, down — у новичка, посередине — единица
  Flow.ease = (G, up, down) => { const s = suits(G) ? Flow.skill : 0; return 1 + (s > 0 ? up - 1 : 1 - down) * s; };
})(window.AK);
