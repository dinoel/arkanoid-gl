'use strict';
// Летающая тарелка и её зверинец. На обычных уровнях, со второго, она время от времени появляется из искривлённого
// пространства, высаживает лучом пару монстров и так же исчезает. Монстры летают, глазеют на мяч и мешаются, а чем каждый занят — в crew.js. Мяч от них
// отскакивает; сбитый монстр даёт очки, иногда и бонус (первый за уровень — всегда). Сбить саму тарелку непросто:
// обычный мяч отскакивает от щита, а от горящего она в 6 случаях из 10 ныряет в воронку и выныривает в другом месте. Попал —
// щит слетает, и STRIP секунд она дымит и качается: тут её добьёт любой мяч, иначе щит вернётся. Её же бомба, отбитая
// вверх, сбивает сразу. Сбитая падает в воду и до конца игры лежит на дне (G.wrecks).
(function (AK) {
  const { U, P } = AK;
  const { clamp, lerp, TAU } = U;
  const W = 720, H = 960, L = 16, RX = 704, T = 72;
  const FROM = 2;                          // с какого уровня
  const FIRST = [9, 14], NEXT = [32, 46];  // с до первого прилёта и до следующего
  const GAP = 1.6, STAY = 5.5;             // с: между монстрами; сколько ещё висит, всех высадив
  const IN = 1.7, OPEN = 0.6, GROW = 0.62; // с: появляется — всё вместе; закручивается воронка; растёт из неё тарелка
  const OUT = 1.15, SHUT = 0.75;           // с: исчезает — всё вместе; воронка затягивает тарелку
  const RIFT = 190, HOLD = 2.5;             // px: радиус воронки при размере 1; с: столько ждёт, чтобы мяч отошёл от неё
  const STRIP = 4, DODGE = 0.6, SENSE = 0.5; // с: столько она без щита; доля горящих мячей, от которых уворачивается; за сколько с их замечает
  const CROWD = 3;                         // больше монстров сразу не бывает
  const AFTER = 4;                         // с: пауза между событием моря и тарелкой
  const PTS = { jelly: 200, urchin: 200, trilo: 300 }, DOWN = 2500; // медуза, морской ёж, панцирник
  const HP = { jelly: 1, urchin: 1, trilo: 2 };
  const COL = { jelly: [0.86, 0.38, 1], urchin: [1, 0.55, 0.15], trilo: [0.2, 0.95, 0.88] };
  const MOB_S = 0.8, MOB_R = 27;           // монстр: размер и радиус при размере 1
  const HULL = [-72, 3, -50, -10, 0, -20, 50, -10, 72, 3, 44, 17, 0, 24, -44, 17]; // выпуклый корпус; купол — круг
  const DOME = [0, -17, 21];
  const SWAY = 80; // px: на столько она плавает вбок, пока висит
  const rand = (a, b) => a + Math.random() * (b - a);

  const Ufo = AK.Ufo = { soon: false, COL };
  let api = null, told = false, slick = false;
  Ufo.init = a => { api = a; AK.Crew.init(a); };
  // в «Классике» — по расписанию морей (seas.js)
  const on = G => !G.mine && !G.boss && !G.puzzle && (Ufo.soon || G.demo || (G.sea ? G.sea.saucer : G.level >= FROM));
  const size = G => (G.size.item > 1 ? 1.3 : 1);

  Ufo.start = G => {
    if (G.ufo && (G.ufo.phase === 'fall' || G.ufo.phase === 'sink')) lie(G, G.ufo); // не успела утонуть до конца уровня
    G.wrecks = G.wrecks || [];
    G.mobs = [];
    turn = G.level % 2 ? 0 : 3;
    AK.Crew.start(G);
    G.ufo = on(G) ? { phase: 'wait', wait: Ufo.soon ? 1.5 : rand(...(G.lv.ufo || FIRST)), t: 0, visits: 0, kills: 0, world: new Float32Array(HULL.length) } : null;
  };

  // ---------- Тарелка ----------
  // Где повиснуть: всякий раз на новой высоте — под потолком, посреди поля или над водой. Пояс берём не тот, что в
  // прошлый раз, а в нём — место, где тарелка закроет меньше всего кирпичей; если там слишком тесно — другой пояс
  const BELTS = [[165, 260], [300, 430], [490, 590]], TIGHT = 1.6;
  let belt = -1;
  const covers = (G, x, y, s) => {
    let sum = 0;
    const hw = 62 * s + SWAY * 0.6, up = 36 * s, dn = 20 * s;
    for (const k of G.bricks) {
      if (!k.alive || k.ghost) continue;
      const r = k.rad * 0.85, w = Math.min(k.x + r, x + hw) - Math.max(k.x - r, x - hw), h = Math.min(k.y + r, y + dn) - Math.max(k.y - r, y - up);
      if (w > 0 && h > 0) sum += (w * h) / (4 * r * r) * (k.gear ? 4 : 1);
    }
    return sum;
  };
  function perch(G, s) {
    const cannon = G.gears.some(g => g.type === 'cannon'); // не перед стволом: он бьёт снизу вверх
    let out = null;
    for (const i of [0, 1, 2].sort(() => Math.random() - 0.5).sort((a, b) => (a === belt) - (b === belt))) {
      const [y0, y1] = i === 2 && cannon ? [480, 520] : BELTS[i], edge = L + 74 * s + SWAY;
      for (let j = 0; j < 14; j++) {
        const x = rand(edge, W - edge), y = rand(y0, y1), c = covers(G, x, y, s);
        if (!out || c < out.c) out = { x, y, c, i };
      }
      if (out.c < TIGHT) break;
    }
    belt = out.i;
    return out;
  }
  function arrive(G, u) {
    const full = size(G), { x, y } = u.spot || perch(G, full);
    u.spot = null; u.hold = 0;
    Object.assign(u, { phase: 'in', t: 0, shoo: false, full, s: 0, k: 0, pop: false, spin: Math.random() < 0.5 ? -1 : 1, calm: 0, cx: x, y0: y, x, y, vx: 0, vy: 0, ang: 0, w: 0,
      left: u.fetch ? 0 : Math.min(2, CROWD - G.mobs.length), out: 0, next: 0.7, beam: 0, shield: 0, hx: 0, hy: 0, look: [0, 0], hum: 0, bare: 0, jump: 0, soot: 0 });
    u.visits++;
    if (!told && !G.demo) { told = true; AK.UI.banner(AK.T('FLYING SAUCER'), AK.T('A burning ball knocks its shield off, then hit it again'), 2.6); }
  }
  // Мяч далеко от места, где пространство сейчас закрутится. Через воронку он виден не там, где летит
  const aside = (G, x, y) => G.balls.every(b => b.stuck || Math.hypot(b.x - x, b.y - y) > RIFT * 1.6);
  const ready = (G, u, x, y, dt) => { u.hold = (u.hold || 0) + dt; return aside(G, x, y) || u.hold > HOLD; };
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'); // кого укачивает — тому едва заметно
  const back = k => 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2; // растёт, чуть перемахнув своё
  // Воронка: насколько раскрыта (o), на сколько закручена (twist, рад), втягивает (pinch > 0) или выпирает, и рябь (px).
  // Мяч рядом — она почти разглаживается
  Ufo.rift = G => {
    const u = G.ufo;
    if (!u || (u.phase !== 'in' && u.phase !== 'out')) return null;
    const { smooth } = U, t = u.t, calm = (still?.matches ? 0.2 : 1) * (1 - 0.9 * u.calm);
    let o, twist, pinch, wave;
    if (u.phase === 'in') {
      const wind = smooth(clamp(t / OPEN, 0, 1)), f = clamp((t - OPEN) / (IN - OPEN), 0, 1);
      o = wind * (1 - smooth(f)); twist = 4.2 * wind * (1 - f) ** 3 * Math.cos(f * 4.2); pinch = 1.5 * wind * (1 - f) ** 4 - 0.55 * Math.sin(Math.PI * Math.min(1, f * 1.9)) * (1 - f); wave = 9 * wind * (1 - f) ** 2;
    } else {
      const wind = clamp(t / SHUT, 0, 1), f = clamp((t - SHUT) / (OUT - SHUT), 0, 1);
      o = smooth(clamp(t / 0.35, 0, 1)) * (1 - smooth(f)); twist = -4.2 * wind ** 2 * (1 - f) ** 3; pinch = 1.7 * wind ** 3 * (1 - f) ** 3 - 0.5 * Math.sin(Math.PI * f); wave = 9 * wind * (1 - f) ** 2;
    }
    return { x: u.x, y: u.y, r: RIFT * Math.sqrt(u.full), o, twist: twist * u.spin * calm, pinch: pinch * calm, wave: wave * calm, t };
  };
  // Через сколько секунд мяч b, летя прямо, коснётся тарелки; Infinity — пролетит мимо
  function meets(u, b) {
    const dx = u.x - b.x, dy = u.y - b.y, vx = b.vx - u.vx, vy = b.vy - u.vy, v2 = vx * vx + vy * vy || 1, t = (dx * vx + dy * vy) / v2;
    if (t <= 0) return Infinity;
    const rx = 74 * u.s + b.r, ry = 34 * u.s + b.r, near = ((dx - vx * t) / rx) ** 2 + ((dy - vy * t) / ry) ** 2;
    return near > 1 ? Infinity : Math.max(0, t - 1 / Math.hypot(vx / rx, vy / ry));
  }
  // Летит горящий мяч: решает один раз, увернуться ли, и если да — успевает нырнуть как раз перед ним
  function wary(G, u) {
    for (const b of G.balls) {
      if (b.stuck || b.grip || b.bub || !api.lit(b)) continue;
      const t = meets(u, b);
      if (t > SENSE || b.seen > G.time) continue;
      b.seen = G.time + 1.2;
      if (Math.random() >= DODGE) continue;
      Object.assign(u, { phase: 'out', jump: clamp(SHUT / Math.max(0.08, t * 0.9), 1.6, 9), was: u.t, t: 0, beam: 0 });
      api.sfx('ufoGo', api.pan(u.x));
      if (!slick && !G.demo) { slick = true; AK.UI.banner(AK.T('IT DODGED!'), AK.T('Its own bomb, hit back up, downs it at once'), 2.4); }
      return;
    }
  }
  // Вынырнет подальше от мячей
  function elsewhere(G, u) {
    let p = null, best = -1;
    for (let i = 0; i < 8; i++) {
      const o = perch(G, u.full), good = Math.min(300, Math.hypot(o.x - u.x, o.y - u.y)) + (aside(G, o.x, o.y) ? 200 : 0);
      if (good > best) { best = good; p = o; }
    }
    Object.assign(u, { phase: 'in', t: 0, k: 0, pop: false, cx: p.x, y0: p.y, x: p.x, y: p.y, vx: 0, vy: 0, ang: 0, jump: 1.5 });
    api.sfx('ufoCome', api.pan(u.x));
  }
  // Горящий мяч сбил щит: четыре секунды она беззащитна
  function strip(G, u, b, h) {
    u.bare = STRIP; u.hold = 0; u.shield = 1; u.hx = h.px - u.x; u.hy = h.py - u.y; u.kick = 1;
    api.wave(u.x, u.y, 200); api.shake(7); api.embers(h.px, h.py, 0.7);
    api.sparks(h.px, h.py, 26, [0.5, 0.95, 1], 460); api.sparks(h.px, h.py, 14, [1, 0.6, 0.2], 380);
    api.sfx('glass', 600, api.pan(u.x)); api.sfx('ufoHurt', api.pan(u.x));
    if (G.demo) return;
    G.score += 500; api.popup(u.x, 500, 1, [0.5, 0.95, 1], u.y - 40);
    AK.UI.banner(AK.T('THE SHIELD IS OFF!'), AK.T('Hit it again before the shield returns'), 2);
  }
  function flight(G, u, dt) {
    u.t += dt * (u.jump || 1);
    const x = u.x, y = u.y;
    if (u.phase === 'in') { // сперва закручивается пространство, потом из воронки проявляется она сама
      u.k = back(clamp((u.t - OPEN) / GROW, 0, 1));
      if (!u.pop && u.t >= OPEN) { u.pop = true; api.wave(u.x, u.y, 250, true); }
      if (u.t >= IN) { u.phase = 'hover'; u.t = u.jump ? u.was : 0; u.jump = 0; u.k = 1; u.pop = false; }
    } else if (u.phase === 'hover') {
      const hurt = u.bare > 0; // без щита её болтает, и ни высаживать, ни улететь она не может
      u.sag = (u.sag || 0) + ((hurt ? 1 : 0) - (u.sag || 0)) * (1 - Math.exp(-dt * 3)); u.kick = (u.kick || 0) * Math.exp(-dt * 3);
      u.x = u.cx + SWAY * Math.sin(u.t * 0.62) * Math.min(1, u.t) + 13 * u.sag * Math.sin(u.t * 5.3);
      u.y = u.y0 + 7 * Math.sin(u.t * 2.1) + u.sag * (16 + 9 * Math.sin(u.t * 7.1)) - 16 * u.kick;
      if (hurt) {
        u.next = Math.max(u.next, 0.6);
        for (u.soot += dt * 9; u.soot >= 1; u.soot--) api.sparks(u.x + rand(-60, 60) * u.s, u.y, 3, [1, 0.75, 0.3], 220);
        if ((u.bare -= dt) <= 0) { u.bare = 0; u.shield = 1; u.hx = u.hy = 0; api.sfx('ufoShield', api.pan(u.x)); api.wave(u.x, u.y, 130, true); }
      } else if (G.state === 'play' && u.t > 0.2) { wary(G, u); if (u.phase !== 'hover') { u.s = u.full * u.k; return; } }
      if (u.left > 0 && (u.next -= dt) <= 0) {
        spawn(G, u);
        u.next = GAP; u.out = u.t;
        u.left--;
      }
      // за добычей прилетает ненадолго, но медузу с золотом дождётся
      const go = G.state === 'clear' || (u.left <= 0 && u.t > (u.fetch ? 1.2 : (u.out || 0) + STAY) && !(AK.Crew.awaited(G) && u.t < 20)) || (u.shoo && u.t > 1);
      if (go && !hurt && (G.state === 'clear' || ready(G, u, u.x, u.y, dt))) { u.phase = 'out'; u.t = 0; u.hold = 0; api.sfx('ufoGo', api.pan(u.x)); }
    } else { // исчезает: воронка затягивает её обратно и схлопывается
      const e = Math.exp(-dt * 5);
      u.vx *= e; u.vy *= e; u.x += u.vx * dt; u.y += u.vy * dt;
      u.k = 1 - clamp(u.t / SHUT, 0, 1) ** 2.4;
      if (!u.pop && u.t >= SHUT) { u.pop = true; api.wave(u.x, u.y, 210, true); }
      if (u.t >= OUT && u.jump) { elsewhere(G, u); return; }
      if (u.t >= OUT) { u.phase = 'wait'; u.wait = u.fetch ? Math.max(u.rest, 14) : rand(...NEXT); u.fetch = false; return; }
    }
    u.s = u.full * u.k;
    u.vx = dt > 0 && u.phase !== 'out' ? (u.x - x) / dt : u.vx; u.vy = dt > 0 && u.phase !== 'out' ? (u.y - y) / dt : u.vy;
    u.ang += (clamp(u.vx * 0.0009, -0.42, 0.42) + (u.bare > 0 ? 0.24 * Math.sin(u.t * 6.2) : 0) - u.ang) * (1 - Math.exp(-dt * 7));
    const beam = u.bare > 0 ? 0 : u.phase === 'hover' && u.left > 0 ? clamp(1.4 - Math.abs(u.next - GAP + 0.6), 0, 1) : u.phase === 'hover' && ((u.out && u.t < u.out + 0.8) || AK.Crew.giving(G)) ? 1 : 0;
    u.beam += (beam - u.beam) * (1 - Math.exp(-dt * 7));
    u.shield = Math.max(0, u.shield - dt * 2.2);
    if ((u.hum -= dt) <= 0 && u.k > 0.5) { u.hum = 0.5; api.sfx('ufoHum', api.pan(u.x), 1); }
    const d = gaze(G, u, dt);
    u.calm += (clamp((1.6 - d / RIFT) / 0.8, 0, 1) - u.calm) * (1 - Math.exp(-dt * 14));
    P.transform(HULL.map(v => v * u.s), u.x, u.y, u.ang, u.world);
    for (const b of G.balls) if (!b.stuck && !b.grip) bump(G, u, b);
  }
  const dome = (u, o) => { const c = Math.cos(u.ang), s = Math.sin(u.ang); o[0] = u.x - DOME[1] * s * u.s; o[1] = u.y + DOME[1] * c * u.s; return o; };
  const dc = [0, 0];
  function touch(u, x, y, r) {
    if (u.k < 0.25 || (u.jump && u.phase === 'out') || Math.abs(x - u.x) > 80 * u.s + r || Math.abs(y - u.y) > 50 * u.s + r) return null;
    dome(u, dc);
    return P.circleVsPoly(x, y, r, u.world, 1) || P.circleVsCircle(x, y, r, dc[0], dc[1], DOME[2] * u.s);
  }
  // Обо что в небе ударится мяч в точке (x, y) через t секунд: тарелка, монстр или null (луч липкой ракетки)
  Ufo.meets = (G, x, y, r, t) => {
    const u = G.ufo;
    if (flying(u) && touch(u, x - u.vx * t, y - u.vy * t, r)) return u;
    for (const m of G.mobs) if (!m.dead && m.born >= 0.5 && Math.hypot(m.x + m.vx * t - x, m.y + m.vy * t - y) < m.r + r) return m;
    return null;
  };
  function bump(G, u, b) {
    const h = touch(u, b.x, b.y, b.r);
    if (!h) return;
    b.x += h.nx * h.pen; b.y += h.ny * h.pen;
    const j = P.resolve(b, b.r, h.nx, h.ny, u.vx, u.vy, 1, 0.1, 0.4);
    if (!j) return;
    if (u.bare > 0) { if (u.bare < STRIP - 0.25) shotDown(G, u, b, h); return; }
    if (api.lit(b)) { strip(G, u, b, h); return; }
    b.pierce = 0;
    u.shield = 1; u.hx = h.px - u.x; u.hy = h.py - u.y;
    if (!G.demo) G.score += 25;
    api.sparks(h.px, h.py, 10, [0.4, 0.9, 1], 320, h.nx, h.ny, 1);
    api.sfx('ufoShield', api.pan(h.px));
  }
  function shotDown(G, u, b, h) {
    Object.assign(u, { phase: 'fall', t: 0, k: 1, s: u.full, vx: clamp(-h.nx * 160 + b.vx * 0.1, -190, 190), vy: -210, w: (Math.random() < 0.5 ? -1 : 1) * rand(2.2, 3.4), smoke: 0, beam: 0, shield: 0, bare: 0, jump: 0 });
    api.embers(u.x, u.y, 1, api.boom(u.x, u.y, 1.3, 'saucer')); api.wave(u.x, u.y, 260); api.shake(12);
    api.sfx('explode', api.pan(u.x)); api.sfx('ufoDown', api.pan(u.x));
    api.slow(0.6);
    for (let i = 0; i < 2; i++) api.drop(null, u.x + (i ? 30 : -30), u.y - 10, i ? 70 : -70);
    AK.Crew.spill(G, u.x, u.y);
    G.mobs.forEach((m, i) => { m.doom = 0.5 + i * 0.22; });
    if (G.demo) return;
    G.score += DOWN;
    AK.UI.banner(AK.T('SAUCER DOWN!'), '+' + DOWN, 2.4);
  }
  // Подбитая падает, кувыркаясь, в дыму и пламени, а в воде медленно идёт ко дну
  function fall(G, u, dt) {
    const Wt = AK.Water;
    u.t += dt;
    u.vy += 560 * dt; u.x += u.vx * dt; u.y += u.vy * dt; u.ang += u.w * dt;
    if (u.x < L + 60 || u.x > RX - 60) { u.x = clamp(u.x, L + 60, RX - 60); u.vx *= -0.5; }
    for (u.smoke += dt * 60; u.smoke >= 1; u.smoke--) {
      const x = u.x + rand(-34, 34) * u.s, y = u.y + rand(-12, 12) * u.s;
      if (Math.random() < 0.5) api.puff(x, y, [0.2, 0.2, 0.23], rand(16, 34) * u.s, rand(0.6, 1.1), 2);
      else api.flame(x, y, rand(9, 16) * u.s);
    }
    if (u.y < (Wt.on ? Wt.shoreAt(u.x) : H - 20)) return;
    if (Wt.on) {
      api.slam(u.x);
      for (let i = 0; i < 9; i++) api.puff(u.x + rand(-70, 70) * u.s, u.y - rand(0, 26), [0.75, 0.78, 0.82], rand(24, 44), rand(0.7, 1.3), 2);
      api.sfx('steam', api.pan(u.x));
    }
    u.phase = 'sink'; u.t = 0; u.vx *= 0.25; u.vy = 120; u.ang = Math.atan2(Math.sin(u.ang), Math.cos(u.ang)) * 0.5; u.w = 0; u.to = (u.vx < 0 ? -1 : 1) * rand(0.16, 0.34);
  }
  const bed = u => AK.Water.floor - (AK.Water.floor > H ? 30 : 9) * u.s; // где она лежит
  function sink(G, u, dt) {
    u.t += dt;
    const e = 1 - Math.exp(-dt * 1.6);
    u.vx += (18 * Math.sin(u.t * 1.9) - u.vx) * e; u.vy += (72 - u.vy) * e;
    u.x = clamp(u.x + u.vx * dt, L + 70, RX - 70); u.y += u.vy * dt;
    u.ang += (u.to + 0.2 * Math.sin(u.t * 1.6) - u.ang) * e;
    if (Math.random() < dt * 26) AK.Deep.bubble(u.x + rand(-40, 40) * u.s, u.y - 10, rand(1.5, 4.5));
    if (u.y >= bed(u)) lie(G, u);
  }
  function lie(G, u) {
    G.wrecks.push({ x: Math.round(u.x), ang: Math.round((u.to || 0.2) * 100) / 100, s: u.s, t: 0 });
    if (G.wrecks.length > 3) G.wrecks.shift();
    AK.Badges.on('saucer', G);
    for (let i = 0; i < 12; i++) AK.Deep.bubble(u.x + rand(-60, 60), bed(u) + rand(-10, 14), rand(1.5, 5));
    u.phase = 'gone'; // на этом уровне больше не прилетит
  }
  // Для записи игры: где лежат сбитые
  Ufo.saved = G => (G.wrecks || []).map(w => [w.x, w.ang]);
  Ufo.restore = (G, list) => {
    if (!Array.isArray(list)) return;
    G.wrecks = list.slice(0, 3).filter(w => Array.isArray(w) && w.length === 2 && w.every(Number.isFinite)).map(([x, a]) => ({ x: clamp(x, L + 70, RX - 70), ang: clamp(a, -0.5, 0.5), s: size(G), t: 9 }));
  };

  // ---------- Монстры ----------
  // Первой всегда медуза, второй — ёж или панцирник, смотря по уровню
  const TYPES = ['jelly', 'urchin', 'trilo', 'jelly', 'trilo', 'urchin'];
  let turn = 0; // чья очередь
  function spawn(G, u) {
    const crew = G.sea && !Ufo.soon ? TYPES.filter(t => G.sea.mobs.has(t)) : TYPES, type = crew[turn++ % crew.length], s = size(G) * MOB_S;
    G.mobs.push({ type, x: u.x, y: u.y + 24 * u.s, vx: 0, vy: 70, s, r: MOB_R * s, hp: HP[type], t: rand(0, 9), born: 0, tx: u.x + rand(-90, 90), ty: u.y + 95, next: 1.3, dash: 0,
      look: [0, 1], scare: 0, hurt: 0, cd: 0, beat: rand(0, 1), pulse: 0, spin: rand(0, TAU), ph: rand(0, TAU), doom: 0, tilt: 0, tv: 0, trail: 0,
      job: null, gold: 0, cap: null, sips: [], heat: 0, glow: 0 });
    api.sfx('mobOut', api.pan(u.x), type);
  }
  Ufo.spawn = (G, type, x, y) => { const m = G.mobs[G.mobs.length] = {}; spawn(G, { x, y, s: size(G) }); const k = G.mobs.pop(); Object.assign(m, k, { type, hp: HP[type], born: 1, x, y, tx: x, ty: y, vy: 0 }); return m; }; // для тестов
  function nearest(G, x, y) {
    let best = null, bd = Infinity;
    for (const b of G.balls) { const d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = b; } }
    return [best, bd];
  }
  function gaze(G, o, dt) {
    const [b, d] = nearest(G, o.x, o.y), e = 1 - Math.exp(-dt * 8);
    if (b) { o.look[0] += ((b.x - o.x) / (d || 1) - o.look[0]) * e; o.look[1] += ((b.y - o.y) / (d || 1) - o.look[1]) * e; }
    return b ? d : Infinity;
  }
  const TURN = 10; // 1/с: резвость поворота
  function mob(G, m, dt) {
    m.t += dt; m.born = Math.min(1, m.born + dt / 0.9);
    m.hurt = Math.max(0, m.hurt - dt * 4); m.cd = Math.max(0, m.cd - dt);
    if (m.doom > 0 && (m.doom -= dt) <= 0) { kill(G, m, 0, -60); return; }
    const d = gaze(G, m, dt), leave = (G.state === 'clear' || m.shoo) && !m.doom;
    m.scare += ((d < 150 ? 1 - d / 190 : 0) - m.scare) * (1 - Math.exp(-dt * 9));
    const job = leave ? AK.Crew.quit(m) : AK.Crew.work(G, m, dt);
    const low = Math.min(690, (AK.Water.on ? AK.Water.shoreAt(m.x) : 900) - 110);
    if (leave) { m.ty = -160; m.tx = m.x; }
    else if (job) { m.tx = job.x; m.ty = job.y; m.next = 0.4; }
    else if ((m.next -= dt) < 0) {
      m.next = m.type === 'trilo' ? rand(1.1, 1.9) : rand(1.8, 3.6);
      m.tx = rand(L + 70, RX - 70); m.ty = Math.random() < 0.6 ? rand(400, low) : rand(T + 70, 420);
      if (m.type === 'trilo') { const a = Math.atan2(m.ty - m.y, m.tx - m.x), l = rand(110, 210); m.tx = m.x + Math.cos(a) * l; m.ty = m.y + Math.sin(a) * l; m.dash = 1; }
    }
    const e = dt => 1 - Math.exp(-dt);
    const cap = leave ? 640 : job ? job.cap : m.type === 'jelly' ? 150 : m.type === 'urchin' ? 100 : 300;
    const near = job ? 5 : 2;
    let wx = (m.tx - m.x) * near, wy = (m.ty - m.y) * near;
    const l = Math.hypot(wx, wy) || 1, f = Math.min(1, cap / l);
    wx *= f; wy *= f;
    // медуза плывёт толчками, ёж катится, панцирник бросается рывками
    let k = 1.5, bob = 20 * Math.sin(m.t * 1.7 + m.ph);
    if (m.type === 'jelly') {
      m.beat = (m.beat + dt * (0.72 + 0.7 * m.scare)) % 1;
      m.pulse = m.beat < 0.22 ? U.smooth(m.beat / 0.22) : 1 - U.smooth((m.beat - 0.22) / 0.78);
      k = m.beat < 0.3 ? 5 : 0.8; bob = m.beat < 0.3 ? -30 : 16;
      m.spin += (0.2 + m.vx * 0.022) * dt; // купол поворачивается вокруг себя: рёбра и огни бегут по кругу
    } else if (m.type === 'urchin') m.spin += (0.35 + m.vx * 0.035) * dt;
    else { k = 5; bob = 0; m.beat += dt * (6 + 9 * m.dash); m.dash = Math.max(0, m.dash - dt * 1.4); }
    if (leave) { k = 4; bob = 0; } // успеть скрыться до следующего уровня
    if (job) { k = job.k; bob = 0; wx += job.vx; wy += job.vy; }
    m.vx += (wx - m.vx) * e(dt * k); m.vy += (wy + bob - m.vy) * e(dt * k);
    if (!job) for (const o of G.mobs) if (o !== m) { // не слипаются; занятому уступают место
      const dx = m.x - o.x, dy = m.y - o.y, q = Math.hypot(dx, dy) || 1, need = m.r + o.r + (o.job ? 34 : 16);
      if (q < need) { m.vx += (dx / q) * (need - q) * 9 * dt; m.vy += (dy / q) * (need - q) * 9 * dt; }
    }
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (m.x < L + m.r) { m.x = L + m.r; m.vx = Math.abs(m.vx); }
    if (m.x > RX - m.r) { m.x = RX - m.r; m.vx = -Math.abs(m.vx); }
    if (m.y > low + 30) { m.y = low + 30; m.vy = -Math.abs(m.vy); }
    if (m.y < T + m.r) { if (leave) { if (m.y < T - 70) { m.dead = true; AK.Crew.fled(G, m); } } else { m.y = T + m.r; m.vy = Math.abs(m.vy); } }
    // наклон: у занятого — какой велит дело, панцирник головой туда, куда плывёт
    let to = job?.tilt;
    if (to == null) to = m.type === 'jelly' ? clamp(m.vx * 0.003, -0.5, 0.5) : m.type === 'trilo' ? (Math.hypot(m.vx, m.vy) > 30 ? Math.atan2(m.vx, -m.vy) : m.tilt) : 0;
    to -= m.tilt;
    // поворачивает плавно, на пружине (tv — скорость поворота); хвост идёт следом за головой: тело гнётся дугой
    m.tv += (Math.atan2(Math.sin(to), Math.cos(to)) * TURN * TURN - 2 * TURN * m.tv) * dt;
    m.tilt += m.tv * dt;
    m.trail += Math.atan2(Math.sin(m.tilt - m.trail), Math.cos(m.tilt - m.trail)) * (1 - Math.exp(-dt * 5));
    if (m.born < 0.5 || leave) return;
    for (const b of G.balls) {
      if (b.stuck || b.grip || m.dead) continue;
      const h = P.circleVsCircle(b.x, b.y, b.r, m.x, m.y, m.r);
      if (!h) continue;
      if (api.lit(b) || b.pierce > 0) { if (b.pierce > 0) b.pierce--; kill(G, m, b.vx * 0.4, b.vy * 0.4); break; } // насквозь
      b.x += h.nx * h.pen; b.y += h.ny * h.pen;
      const vx = b.vx, vy = b.vy;
      if (!(P.resolve(b, b.r, h.nx, h.ny, m.vx, m.vy, 1, 0.1, 0.4) > 0) || m.cd) continue;
      strike(G, m, vx * 0.35, vy * 0.35, h.px, h.py);
      if (m.dead) break;
    }
  }
  function strike(G, m, vx, vy, px, py) {
    m.cd = 0.12; m.hurt = 1; m.vx += vx; m.vy += vy; m.next = Math.min(m.next, 0.5);
    if (--m.hp <= 0) { kill(G, m, vx, vy); return; }
    api.sparks(px, py, 10, COL[m.type], 300);
    for (let i = 0; i < 12; i++) api.crumb(m.x + rand(-0.6, 0.6) * m.r, m.y + rand(-0.6, 0.6) * m.r, [0.62, 0.74, 0.9]); // пластины панциря
    api.sfx('mobHit', api.pan(m.x));
  }
  function kill(G, m, vx, vy) {
    if (m.dead) return;
    m.dead = true;
    AK.Crew.quit(m);
    if (m.gold) api.gold(m.x, m.y, m.gold);
    if (m.cap) api.drop(m.cap, m.x, m.y, 0);
    const c = COL[m.type];
    api.dust(m.x, m.y, m.r * 2.6, c); api.wave(m.x, m.y, 110); api.shake(4);
    api.sparks(m.x, m.y, 22, c, 420); api.sparks(m.x, m.y, 8, [1, 1, 0.9], 260);
    for (let i = 0; i < 16; i++) api.goo(m.x + rand(-0.6, 0.6) * m.r, m.y + rand(-0.6, 0.6) * m.r, vx + rand(-190, 190), vy + rand(-260, 60), rand(2, 5) * m.s, c);
    api.sfx('mobDie', api.pan(m.x), m.type);
    if (G.demo) return;
    const pts = PTS[m.type];
    G.score += pts;
    api.popup(m.x, pts, 3, c, m.y);
    const first = G.ufo && G.ufo.phase !== 'fall' && G.ufo.phase !== 'sink' && !G.ufo.kills++; // первый всегда с бонусом
    if (first || (!m.gold && !m.cap && Math.random() < 0.28)) api.drop(null, m.x, m.y, first && m.cap ? 60 : 0);
  }

  Object.assign(Ufo, { strike, kill });
  // Отбитая бомба s долетела до тарелки
  Ufo.bombed = (G, s) => {
    const u = G.ufo, h = flying(u) && touch(u, s.x, s.y, s.r);
    if (h) { AK.Badges.on('returned', G); shotDown(G, u, s, h); }
    return !!h;
  };
  // Столб водомёта (pump.js) бьёт в тарелку снизу, x — где: щит от воды не спасает
  Ufo.hose = (G, x) => { if (flying(G.ufo)) shotDown(G, G.ufo, { vx: 0 }, { nx: Math.sign(x - G.ufo.x) || 1 }); };
  // Взрыв в точке (x, y) радиуса r, луч лазера: true — попал
  Ufo.blast = (G, x, y, r) => { for (const m of G.mobs) if (m.born > 0.5 && Math.hypot(m.x - x, m.y - y) < r + m.r * 0.6) kill(G, m, (m.x - x) * 3, (m.y - y) * 3); };
  Ufo.laser = (G, z) => {
    for (const m of G.mobs) if (!m.dead && m.born > 0.5 && Math.hypot(m.x - z.x, m.y - z.y) < m.r + 3) { strike(G, m, 0, -60, z.x, z.y); return true; }
    const u = G.ufo;
    if (!u || !flying(u) || !touch(u, z.x, z.y, 3)) return false;
    if (u.bare > 0) { shotDown(G, u, { vx: 0 }, { nx: 0 }); return true; }
    u.shield = 1; u.hx = z.x - u.x; u.hy = z.y - u.y;
    api.sfx('ufoShield', api.pan(z.x));
    return true;
  };
  // Море готовит событие (events.js): тарелка и монстры уходят, чтобы на поле не было каши
  Ufo.about = G => flying(G.ufo) || (!!G.ufo && (G.ufo.phase === 'fall' || G.ufo.phase === 'sink')) || !!G.mobs?.length;
  Ufo.shoo = G => { if (G.ufo) G.ufo.shoo = true; for (const m of G.mobs) m.shoo = true; };
  const flying = Ufo.flying = u => !!u && (u.phase === 'in' || u.phase === 'hover' || u.phase === 'out');

  Ufo.step = (G, dt) => {
    for (const w of G.wrecks) { w.t += dt; if (Math.random() < dt * (w.t < 6 ? 5 : 0.35)) AK.Deep.bubble(w.x + rand(-40, 40), AK.Water.floor - 30, rand(1.2, 3.4)); }
    const u = G.ufo;
    AK.Crew.step(G, dt);
    if (G.mobs.length) { for (const m of G.mobs.slice()) mob(G, m, dt); G.mobs = G.mobs.filter(m => !m.dead); }
    if (!u || u.phase === 'gone') return;
    if (u.phase === 'fall') fall(G, u, dt);
    else if (u.phase === 'sink') sink(G, u, dt);
    else if (u.phase !== 'wait') flight(G, u, dt);
    else if (G.state === 'play' && (u.wait -= dt) <= 0) {
      if (!Ufo.soon && (AK.Events.near(G) || G.wave?.run || G.more?.fly?.length)) { u.wait = AFTER; return; }
      if (!u.fetch && (G.mobs.length >= CROWD - 1 || G.goal < 6)) { u.wait = 4; return; }
      u.spot = u.spot || perch(G, size(G));
      if (ready(G, u, u.spot.x, u.spot.y, dt)) { arrive(G, u); api.sfx('ufoCome', api.pan(u.x)); } // к концу уровня не прилетает
    }
  };

  // ---------- Рисунок ----------
  const { R } = AK;
  const LX = -0.45, LY = -0.89;
  let ox = 0, oy = 0, oc = 1, os = 0, sc = 1; // местные координаты: центр, поворот, размер
  let kink = 0, bank = 0, bc = 1; // тело согнуто дугой (1/единицу) и накренилось на бок, рад
  const at = (x, y, a, s, k = 0, b = 0) => { ox = x; oy = y; oc = Math.cos(a) * s; os = Math.sin(a) * s; sc = s; kink = Math.abs(k) < 1e-3 ? 0 : k; bank = Math.sin(b); bc = Math.cos(b); };
  // Согнутое тело: голова (v < 0) прямая, дальше хребет идёт по дуге; в крене гребень спины съезжает вбок, а бока сужаются
  const FOLD = [0, 0];
  function fold(u, v) {
    u = u * bc + 9 * bank * Math.max(0, 1 - (u / 22) ** 2);
    if (v <= 0 || !kink) { FOLD[0] = u; FOLD[1] = v; return FOLD; }
    const a = kink * v, c = Math.cos(a), s = Math.sin(a);
    FOLD[0] = (c - 1) / kink + u * c; FOLD[1] = s / kink + u * s;
    return FOLD;
  }
  const X = (u, v) => { if (kink || bank) [u, v] = fold(u, v); return ox + u * oc - v * os; }, Y = (u, v) => { if (kink || bank) [u, v] = fold(u, v); return oy + u * os + v * oc; };
  const disc = (u, v, r) => R.disc(X(u, v), Y(u, v), r * sc), soft = (u, v, r) => R.soft(X(u, v), Y(u, v), r * sc), ring = (u, v, r, k) => R.ring(X(u, v), Y(u, v), r * sc, k);
  const line = (a, b, c, d, w) => R.line(X(a, b), Y(a, b), X(c, d), Y(c, d), w * sc);
  const tri = (a, b, c, d, e, f) => R.tri(X(a, b), Y(a, b), X(c, d), Y(c, d), X(e, f), Y(e, f));
  const quadG = (a, b, c, d, e, f, g, h) => R.quadG(X(a, b), Y(a, b), X(c, d), Y(c, d), X(e, f), Y(e, f), X(g, h), Y(g, h));
  const pts = v => { const o = new Array(v.length); for (let i = 0; i < v.length; i += 2) { o[i] = X(v[i], v[i + 1]); o[i + 1] = Y(v[i], v[i + 1]); } return o; };
  const oval = (u, v, rx, ry, a0 = 0, a1 = TAU, n = 22) => { const o = []; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); o.push(u + Math.cos(a) * rx, v + Math.sin(a) * ry); } return pts(o); };
  const shade = (v, u, w, k) => R.polyShade(v, X(u, w), Y(u, w), LX, LY, k);

  Ufo.pen = { at, disc, soft, ring, line, tri, quadG, pts, oval, shade, X, Y };

  // Корпус; dead — сбитая: огни погасли, купол треснул, борт в копоти. Без щита (u.bare) огни мигают красным, а борт чадит
  function saucer(u, t, dead) {
    const hurt = !dead && u.bare > 0, lit = R.gi ? 0.3 : 0, d = dead ? (u.lie ? 0.95 : 0.55) : 0.86;
    at(u.x, u.y, u.ang, u.s);
    if (!dead) { R.color(0.25, 0.8, 1, 0.1, 1); soft(0, 14, 92); }
    // купол и пилот за стеклом
    if (!dead) {
      R.color(0.05, 0.12, 0.2, 0.85); R.poly(oval(0, -15, 21, 22, Math.PI, TAU, 14));
      const lx = u.look[0] * 2.4, ly = u.look[1] * 1.6;
      R.color(0.3, 0.62, 0.25, 1); R.poly(oval(0, -11, 9, 7, Math.PI, TAU, 8));
      R.color(0.55, 0.95, 0.4, 1); R.color2(0.75, 1, 0.55, 1); shade(oval(lx * 0.5, -22 + ly * 0.4, 9, 8), -2, -25, 0.3);
      for (const q of [-1, 1]) {
        R.color(0.55, 0.95, 0.4, 1); line(q * 3 + lx * 0.5, -28, q * 6 + lx * 0.5, -33 + Math.sin(t * 7 + q) * 0.8, 1.1); disc(q * 6 + lx * 0.5, -33.5 + Math.sin(t * 7 + q) * 0.8, 1.7);
        R.color(0.02, 0.03, 0.06, 1); R.poly(oval(q * 3.7 + lx, -22 + ly, 2.9, 3.8, 0, TAU, 10));
        R.color(1, 1, 1, 0.9); disc(q * 3.7 + lx - 0.8, -23.4 + ly, 0.9);
      }
    }
    R.lit(0);
    R.color(0.45, 0.9, 1, dead ? 0.16 : 0.26); R.color2(0.85, 1, 1, dead ? 0.06 : 0.1); shade(oval(0, -15, 21, 22, Math.PI, TAU, 16), -5, -20, 0.2);
    R.color(0.75, 0.97, 1, 0.75 * d); { const v = oval(0, -15, 21, 22, Math.PI, TAU, 16); for (let i = 0; i + 3 < v.length; i += 2) R.line(v[i], v[i + 1], v[i + 2], v[i + 3], 1.5 * sc); }
    R.color(1, 1, 1, 0.55 * d); line(-13, -22, -7, -31, 2.4); line(-15, -18, -14.3, -20, 2);
    if (dead) { R.color(0.02, 0.04, 0.07, 0.95); R.poly(pts([3, -34, 9, -29, 6, -24, 12, -20, 7, -15, 2, -21, 4, -27])); R.color(0.8, 0.95, 1, 0.5); line(3, -34, -4, -27, 1); line(2, -21, -6, -17, 1); }
    if (!dead) AK.Crew.tank(u, t); // под брюхом — стеклянный трюм с краденым золотом
    // брюхо, диск, верхний скат
    R.lit(lit);
    R.color(0.08 * d, 0.1 * d, 0.17 * d, 1); R.color2(0.3 * d, 0.36 * d, 0.5 * d, 1); shade(oval(0, 6, 46, 18), -10, 0, 0.3);
    R.color(0.03, 0.04, 0.08, 1); R.poly(oval(0, 3.6, 73.5, 14.6));
    R.color(0.3 * d, 0.37 * d, 0.53 * d, 1); R.color2(0.86 * d, 0.94 * d, 1.02 * d, 1); shade(oval(0, 2, 72, 13.5), -20, -5, 0.35);
    R.color(0.42 * d, 0.5 * d, 0.68 * d, 1); R.color2(0.98 * d, 1.02 * d, 1.08 * d, 1); shade(oval(0, -6, 46, 10), -13, -11, 0.3);
    for (let i = -3; i <= 3; i++) { const a = i * 0.33; R.color(0.1, 0.13, 0.22, 0.5); line(Math.sin(a) * 27, -11 - Math.cos(a) * 1.5 + Math.abs(i) * 0.5, Math.sin(a) * 47, -5 + Math.cos(a) * 3, 1); }
    R.color(0.12, 0.15, 0.25, 1); R.poly(oval(0, -14, 23, 5));
    R.color(0.7 * d, 0.8 * d, 0.95 * d, 1); R.poly(oval(0, -15.2, 22, 3.8));
    R.lit(0);
    R.color(1, 1, 1, 0.6 * d); { const v = oval(0, 2, 70, 12.4, Math.PI * 1.08, Math.PI * 1.6, 10); for (let i = 0; i + 3 < v.length; i += 2) R.line(v[i], v[i + 1], v[i + 2], v[i + 3], 1.3 * sc); }
    // бегущие огни
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.06 + 0.88 * (i / 8)), x = Math.cos(a) * 61, y = 4.5 + Math.sin(a) * 7.4;
      const k = dead ? (i === 4 && Math.sin(t * 23) * Math.sin(t * 3.1) > 0.45 ? 0.9 : 0.05) : hurt ? (Math.sin(t * 19 + i * 2.6) > 0.1 ? 1 : 0.08) : 0.35 + 0.65 * Math.max(0, Math.sin(t * 7 - i * 0.9)) ** 2, c = hurt ? [1, 0.3, 0.12] : U.hsl(0.5 + i * 0.06 + t * 0.08, 1, 0.62);
      R.color(0.04, 0.05, 0.1, 1); disc(x, y, 4.2);
      R.color(c[0] * k + 0.06, c[1] * k + 0.06, c[2] * k + 0.08, 1); disc(x, y, 3);
      if (k > 0.3) { R.color(c[0], c[1], c[2], 0.55 * k, 1); soft(x, y, 10); }
    }
    if (hurt) { R.color(0.02, 0.02, 0.03, 0.5); soft(28, -2, 26); soft(-34, 3, 18); R.color(1, 0.45, 0.12, 0.3 + 0.2 * Math.sin(t * 31), 1); soft(28, -2, 20); }
    if (dead) { // копоть и пробоина
      R.color(0.02, 0.02, 0.03, 0.55); soft(30, 0, 30); soft(-38, 4, 20);
      R.color(0.02, 0.02, 0.04, 1); R.poly(pts([22, -5, 32, -8, 41, -3, 37, 4, 43, 8, 30, 9, 21, 4, 26, 0]));
      R.color(0.5, 0.56, 0.68, 0.8); line(22, -5, 32, -8, 1.2); line(32, -8, 41, -3, 1.2);
    }
  }
  function beam(u, t) {
    if (u.beam < 0.02) return;
    const Rays = AK.Rays, z = u.s, x = u.x - Math.sin(u.ang) * 16 * z, y0 = u.y + 14 * z, y1 = u.y + 150 * z, x1 = x + 9 * z * Math.sin(t * 1.3); // низ луча отстаёт и качается
    const g0 = 24 * z, g1 = 60 * z;
    R.lit(0);
    for (const [m, k] of [[1, 0.42], [0.55, 0.4]]) Rays.haze(x, y0, x1, y1, t, { col: [0.35, 1, 0.75], w: g0 * m, w1: g1 * m, k: k * u.beam, amp: 5 * z, seed: m, melt: 1 });
    for (let i = 0; i < 6; i++) { // кольца света опускаются, расходясь
      const f = (t * 0.75 + i / 6) % 1, w = lerp(g0, g1, f);
      R.color(0.7, 1, 0.9, 0.75 * u.beam * Math.sin(Math.PI * Math.min(1, f * 1.15 + 0.08)) * (1 - f * 0.5), 1);
      Rays.ripple(lerp(x, x1, f) + 2 * Math.sin(t * 5 + i), lerp(y0, y1, f) - 6 * z, w, w * 0.26, 1.7 * z, t, i);
    }
    for (let i = 0; i < 10; i++) { // пылинки поднимаются по спирали
      const f = 1 - ((t * (0.35 + 0.25 * U.hash(i, 3, 7)) + U.hash(i, 5, 7)) % 1), h = t * 3 + i * 2.4;
      R.color(0.8, 1, 0.9, 0.8 * u.beam * Math.sin(Math.PI * f) * (0.55 + 0.45 * Math.cos(h)), 1); R.disc(lerp(x, x1, f) + Math.sin(h) * lerp(g0, g1, f) * 0.8, lerp(y0, y1, f), 1.8 * z);
    }
  }
  // Без щита: из пробитого борта валит дым, внизу лижет огонь
  function plume(u, t) {
    const a = Math.min(1, (STRIP - u.bare) * 3, u.bare * 2), x = X(36, -6), y = Y(36, -6), z = u.s;
    R.lit(0);
    for (let i = 13; i >= 0; i--) {
      const f = (t * 0.62 + i / 14) % 1, w = i * 2.4, dx = 13 * f * Math.sin(t * 2.3 + w) - f * (18 + u.vx * 0.12), r = (17 + 34 * f) * z, k = lerp(0.3, 0.66, f);
      R.color(k, k, k * 1.1, 0.95 * a * Math.sin(Math.PI * Math.min(1, f + 0.15)) * (1 - f * 0.4));
      R.soft(x + dx * z, y - 118 * f * z, r * 1.5); R.soft(x + dx * z - 4, y - 118 * f * z - 5, r);
    }
    for (let i = 0; i < 5; i++) {
      const f = (t * 1.9 + i * 0.2) % 1;
      R.color(1, 0.5 - 0.3 * f, 0.08, 0.5 * a * (1 - f), 1); R.soft(x + 8 * Math.sin(t * 13 + i * 2) * z, y - 36 * f * z, (20 - 9 * f) * z);
    }
  }
  // Щит виден всегда, хоть и слабо: по нему понятно, есть он или сбит. Перед тем как вернуться, мигает
  function shield(u, t) {
    const idle = u.phase !== 'hover' ? 0 : !(u.bare > 0) ? 0.2 + 0.05 * Math.sin(t * 3) : u.bare < 1.2 && Math.sin(t * 26) > 0.2 ? 0.3 : 0;
    if (idle) {
      const v = oval(0, -5, 84, 44, 0, TAU, 28);
      for (let i = 0; i + 3 < v.length; i += 2) { // по кругу бежит блик
        R.color(0.45, 0.92, 1, idle * (0.7 + 1.3 * Math.max(0, Math.sin(i * 0.112 - t * 2.4)) ** 4), 1);
        R.line(v[i], v[i + 1], v[i + 2], v[i + 3], 1.8 * sc);
      }
      R.color(0.3, 0.8, 1, 0.16 * idle, 1); R.poly(oval(0, -5, 84, 44));
    }
    if (u.shield <= 0) return;
    const a = u.shield, z = 1 + (u.bare > 0 ? 0.6 : 0.16) * (1 - a); // сбитый разлетается
    for (const [k, w, b] of [[1, 2.4, 0.9], [1.07, 6, 0.3]]) {
      const v = oval(0, -5, 84 * z * k, 44 * z * k, 0, TAU, 28);
      R.color(0.45, 0.92, 1, b * a, 1);
      for (let i = 0; i + 3 < v.length; i += 2) R.line(v[i], v[i + 1], v[i + 2], v[i + 3], w * sc);
    }
    R.color(0.3, 0.8, 1, 0.13 * a, 1); R.poly(oval(0, -5, 84 * z, 44 * z));
    R.color(0.8, 1, 1, 0.8 * a, 1); R.soft(u.x + u.hx, u.y + u.hy, 34 * sc * (1.4 - 0.4 * a));
  }

  // Существа с чужого моря, той же породы, что тарелка и медузы на дне: стекло, тёмный металл и свой свет. Нарисованы
  // для радиуса 27, а размер задаёт m.s
  const glow = (c, a) => R.color(c[0], c[1], c[2], a, 1);
  // Иглы ежа — ровно по шару, чтобы он крутился по-настоящему
  const SPINES = Array.from({ length: 30 }, (_, i) => { const z = 1 - (2 * i + 1) / 30, r = Math.sqrt(1 - z * z), a = i * 2.39996; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
  const MOB = {
    // Медуза: стеклянный купол со светящимся нутром сжимается — толчок, щупальца тянутся следом
    jelly(m, t) {
      const c = COL.jelly, p = m.pulse, w = 27 * (1.08 - 0.26 * p), h = 27 * (0.94 + 0.2 * p), y0 = 6, lag = clamp(-m.vx * 0.05, -9, 9);
      R.lit(0);
      for (let i = 0; i < 9; i++) { // тонкие щупальца
        const u = (i - 4) / 4, len = 5.2 + 1.1 * (i % 2) + p;
        let x = u * w * 0.86, y = y0;
        for (let j = 1; j <= 7; j++) {
          const q = j / 7, x1 = u * w * (0.86 - 0.3 * q * p) + lag * q * q + Math.sin(m.t * 2.6 - j * 0.7 + i * 0.8) * 3.2 * q, y1 = y0 + j * len;
          glow(c, 0.5 * (1 - q) + 0.08); line(x, y, x1, y1, 1.8 - 1.1 * q);
          x = x1; y = y1;
        }
      }
      const az = i => i * TAU / 4 + m.spin, far = [0, 1, 2, 3].sort((a, b) => Math.cos(az(a)) - Math.cos(az(b))); // по кругу: дальние — первыми
      for (const i of far) { // широкие, с бахромой
        const u = Math.sin(az(i));
        let x = u * 7, y = 0, wd = 4.2;
        for (let j = 1; j <= 6; j++) {
          const q = j / 6, x1 = u * (7 + 4 * q) + lag * 0.7 * q + Math.sin(m.t * 2.1 - j * 0.8 + i * 1.7) * 3 * q, y1 = j * (4.6 + 0.5 * p), wn = 4.2 * (1 - q) + 0.4 + 0.9 * (j % 2);
          R.color(0.95, 0.55, 0.85, 0.7 * (1 - 0.7 * q), 0.25); R.color2(c[0] * 0.8, c[1] * 0.8, c[2] * 0.9, 0.62 * (1 - q), 0.25);
          quadG(x - wd, y, x + wd, y, x1 + wn, y1, x1 - wn, y1);
          x = x1; y = y1; wd = wn;
        }
      }
      // купол: тёмное стекло, край светлее
      const dome = [], N = 20, pt = (q, k) => [Math.cos(q) * w * k, y0 - Math.sin(q) * h * k];
      for (let i = 0; i <= N; i++) { const [x, y] = pt(Math.PI * (1 - i / N), 1); dome.push(x, y); }
      for (let i = 1; i < 12; i++) { const u = 1 - i / 6; dome.push(u * w, y0 + 2.6 * Math.abs(Math.sin(i * Math.PI / 2 + 0.01)) + 1.6 * (1 - u * u)); } // волнистый край
      const o = pts(dome);
      R.color(0.1, 0.03, 0.2, 0.72); R.poly(o);
      R.color(c[0] * 0.62, c[1] * 0.6, c[2] * 0.8, 0.7, 0.2); R.color2(c[0] * 0.35, c[1] * 0.25, c[2] * 0.55, 0.12, 0.35); shade(o, 0, -4, 0.45);
      const step = 0.44, off = (m.spin % step + step) % step - step / 2; // рёбра одинаковы: достаточно сдвига в пределах шага
      for (let i = -3; i <= 3; i++) { // рёбра купола
        const s = Math.sin(i * step + off);
        let a = [0, y0 - h];
        for (let j = 1; j <= 6; j++) { const q = j / 6 * Math.PI / 2, b = [s * w * Math.sin(q), y0 - h * Math.cos(q)]; glow(c, 0.12 + 0.12 * j / 6); line(a[0], a[1], b[0], b[1], 1.1); a = b; }
      }
      // нутро: четыре лепестка и горячее ядро, смещаются к мячу
      const lx = m.look[0] * 3.4, ly = -7 + m.look[1] * 2.6, beat = 0.7 + 0.3 * p + 0.3 * m.scare;
      glow([1, 0.45, 0.85], 0.26 * beat); soft(lx, ly, 17);
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.78 + 0.1 * Math.sin(m.t); glow([1, 0.6, 0.85], 0.42 * beat); ring(lx + Math.cos(a) * 5.6, ly + Math.sin(a) * 4.4, 4.4, 0.24); }
      glow([1, 0.85, 0.95], 0.7 * beat); disc(lx, ly, 2);
      AK.Crew.cargo(m, t);
      R.color(0.85, 0.55, 1, 0.65, 0.25); for (let i = 0; i < N; i++) R.line(o[i * 2], o[i * 2 + 1], o[i * 2 + 2], o[i * 2 + 3], 1.6 * sc);
      for (let i = 0; i < 7; i++) { const u = Math.sin((i - 3) * step + off), k = 0.45 + 0.55 * Math.max(0, Math.sin(m.t * 5 - i * 0.9)); R.color(0.35 * k, 0.9 * k, k, 1); disc(u * w * 0.9, y0 + 1.5 * (1 - u * u) + 1, 1.5); glow([0.2, 0.75, 1], 0.28 * k); soft(u * w * 0.9, y0 + 2, 6); } // огни по краю — как у тарелки
      R.color(1, 1, 1, 0.6); for (let i = 0; i < 4; i++) { const a = pt(Math.PI * (0.84 - i * 0.055), 0.82), b = pt(Math.PI * (0.84 - (i + 1) * 0.055), 0.82); line(a[0], a[1], b[0], b[1], 2.2); }
    },
    // Ёж: шар из тёмного металла в кристальных иглах; катится по воздуху, а близкий мяч топорщит иглы
    urchin(m, t) {
      const c = COL.urchin, R0 = 18, L1 = 15 + 6 * Math.max(m.scare, m.heat) + 1.2 * Math.sin(m.t * 2.6), ca = Math.cos(m.spin), sa = Math.sin(m.spin), cb = Math.cos(m.t * 0.55), sb = Math.sin(m.t * 0.55);
      const spine = ([x, y, z], front) => {
        const x1 = x * cb + z * sb, z1 = z * cb - x * sb;
        if (z1 > 0.12 !== front) return;
        const u = x1 * ca - y * sa, v = x1 * sa + y * ca, l = Math.hypot(u, v) || 1e-3, k = 0.62 + 0.38 * z1, b = R0 * 0.88, e = R0 + L1, wd = 3.4;
        const nx = -v / l * wd, ny = u / l * wd, hot = (front ? 1 : 0.6) * (1 + 0.7 * m.heat) * (0.85 + 0.15 * Math.sin(m.t * 4 + z * 9));
        for (const q of [-1, 1]) { // две грани: светлая и в тени
          const f = (nx * q * LX + ny * q * LY) / wd > 0 ? 1 : 0.55;
          const g = b + (e - b) * 0.42, w = 0.6 * q; // у корня — цвет брони, к концу раскаляется
          R.color(0.1 * f * k, 0.1 * f * k, 0.2 * f * k, 1); R.color2(0.72 * f * hot, 0.26 * f * hot, 0.12 * f, 1);
          quadG(u * b, v * b, u * b + nx * q, v * b + ny * q, u * g + nx * w, v * g + ny * w, u * g, v * g);
          R.color(0.72 * f * hot, 0.26 * f * hot, 0.12 * f, 1); R.color2(1.1 * hot, (0.55 + 0.3 * f) * hot, 0.3 * hot, 1);
          quadG(u * g, v * g, u * g + nx * w, v * g + ny * w, u * e, v * e, u * e, v * e);
        }
        glow(c, 0.5 * hot); soft(u * e, v * e, 7);
        if (front) { R.color(0.05, 0.05, 0.1, 0.85); disc(u * b, v * b, 2.5 + z1); }
      };
      R.lit(0);
      for (const s of SPINES) spine(s, false);
      R.color(0.015, 0.02, 0.045, 1); disc(0, 0, R0 + 1.2);
      R.lit(R.gi ? 0.25 : 0);
      R.color(0.07, 0.075, 0.14, 1); R.color2(0.36, 0.39, 0.55, 1); shade(oval(0, 0, R0, R0, 0, TAU, 24), -6, -7, 0.35);
      R.lit(0);
      glow(c, 0.3); { const v = oval(0, 0, R0 - 0.8, R0 - 0.8, 0.25, 1.75, 10); for (let i = 0; i + 3 < v.length; i += 2) R.line(v[i], v[i + 1], v[i + 2], v[i + 3], 1.8 * sc); } // отсвет снизу
      for (const s of SPINES) spine(s, true);
      // линза смотрит на мяч
      const x = m.look[0] * 6, y = m.look[1] * 6, z = 1 + 0.18 * m.scare + 0.3 * m.heat;
      R.color(0.02, 0.02, 0.04, 1); disc(x, y, 8.4 * z); R.color(0.5, 0.55, 0.7, 1); ring(x, y, 8.4 * z, 0.16);
      R.color(0.75, 0.2, 0.03, 1); R.color2(1, 0.85, 0.42, 1); shade(oval(x, y, 5.6 * z, 5.6 * z, 0, TAU, 16), x + m.look[0], y + m.look[1], 0);
      glow(c, 0.6); soft(x, y, 13); R.color(1, 1, 1, 0.85); disc(x - 2.2, y - 2.5, 1.3);
    },
    // Панцирник: пластины внахлёст, из стыков бьёт свет, по бокам бежит волна плавников. Первый удар сбивает панцирь
    trilo(m, t) {
      const c = COL.trilo, hurt = m.hp < 2, wave = i => Math.sin(m.beat - i * 0.95), sway = i => 1.1 * Math.sin(m.beat * 0.5 - i * 0.55), lit = R.gi ? 0.28 : 0, D = 0.8;
      R.lit(0);
      for (const d of [-1, 1]) {
        let x = d * 9, y = -20; // усы — длинной дугой назад
        for (let j = 1; j <= 9; j++) { const q = j / 9, a = -1.25 + 2.3 * q, r = 25 + 9 * q, x1 = d * (9 + r * (Math.cos(a) - 0.315) + 2 * Math.sin(m.beat * 0.5 - j * 0.5 + d) * q), y1 = -20 + r * (Math.sin(a) + 0.949) * 0.72; R.color(0.42 + 0.2 * q, 0.62 + 0.3 * q, 0.75 + 0.2 * q, 0.95 - 0.5 * q); line(x, y, x1, y1, 1.8 - 1.2 * q); x = x1; y = y1; }
        x = d * 3; y = 24; // хвостовые нити
        for (let j = 1; j <= 5; j++) { const q = j / 5, x1 = d * (3 + 6 * q) + 3 * q * Math.sin(m.beat * 0.6 - j * 0.7), y1 = 24 + 17 * q; glow(c, 0.7 * (1 - q) + 0.12); line(x, y, x1, y1, 1.8 - 1.2 * q); x = x1; y = y1; }
        for (let i = 7; i >= 0; i--) { // плавники: узкие лопасти внахлёст
          const y = -5 + i * 4, a = 0.05 + i * 0.15 + 0.3 * wave(i), l = 24 - 0.42 * (i - 2.5) ** 2, x0 = d * (13.5 - i * 0.9) + sway(i), ux = d * Math.cos(a), uy = Math.sin(a), f = 0.7 + 0.3 * wave(i);
          const p = (u, w) => [x0 + ux * l * u - uy * d * w, y + uy * l * u + Math.cos(a) * w], q = [p(0, -3), p(0.45, -4), p(0.82, -2.4), p(1, 1), p(0.72, 2.6), p(0.35, 3.4), p(0, 3)];
          R.color(c[0] * 0.75 * f, c[1] * 0.75 * f, c[2] * 0.8 * f, 0.8, 0.15); R.color2(0.03, 0.2, 0.3, 0.9); shade(pts(q.flat()), x0, y, 0.3);
          glow([0.6, 1, 0.95], 0.7 * f); for (let j = 0; j < 3; j++) line(q[j][0], q[j][1], q[j + 1][0], q[j + 1][1], 1);
        }
      }
      R.color(0.012, 0.03, 0.05, 1); R.poly(oval(0, 4, 18, 24));
      const e = 0.75 + 0.25 * Math.sin(m.t * 5) + 0.3 * m.dash;
      { const q = hurt ? 0.55 : 1; R.color(0.02, 0.3 * q, 0.34 * q, 1); R.color2(0.5 * q, q, 0.92 * q, 1); shade(oval(0, 6, 14.5, 20), 0, 4, 0); } // свет изнутри
      glow(c, 0.25 * e); soft(0, 6, 30);
      const metal = k => { R.color(0.17 * D * k, 0.24 * D * k, 0.38 * D * k, 1); R.color2(0.7 * D * k, 0.86 * D * k, 1.0 * D * k, 1); };
      for (let i = 5; i >= 0; i--) {
        const w = 18.2 - i * i * 0.42, y = -3 + i * 5, s = sway(i), v = [s - w, y + 3.4, s - w * 0.55, y + 0.4, s, y - 0.8, s + w * 0.55, y + 0.4, s + w, y + 3.4, s + w * 0.94, y + 6.6, s + w * 0.5, y + 4.6, s, y + 3.6, s - w * 0.5, y + 4.6, s - w * 0.94, y + 6.6];
        if (hurt && i > 0 && i < 5) { // остались обломки по краям
          R.lit(lit); metal(0.75);
          for (const d of [-1, 1]) shade(pts([s + d * w, y + 3.4, s + d * w * (0.62 + 0.1 * (i % 2)), y + 1, s + d * w * 0.7, y + 5.2, s + d * w * 0.94, y + 6.6]), s + d * w * 0.8, y + 3.6, 0.2);
          continue;
        }
        R.lit(lit); metal(1 - i * 0.05); shade(pts(v), s - 3, y + 1.4, 0.4);
        R.lit(0); R.color(0.85, 0.97, 1, 0.55); line(s - w * 0.9, y + 3.1, s - w * 0.5, y + 0.6, 0.9); line(s - w * 0.5, y + 0.6, s, y - 0.5, 0.9);
      }
      if (hurt) { R.lit(0); glow(c, 0.12 + 0.4 * Math.max(0, Math.sin(m.t * 13) * Math.sin(m.t * 4.1))); soft(0, 9, 26); R.color(0.5, 1, 0.92, 0.7); for (let i = 1; i < 5; i++) { const y = 1 + i * 5; line(sway(i) - 9 + i, y + 2, sway(i) - 1, y, 1.2); line(sway(i) + 9 - i, y + 2, sway(i) + 1, y, 1.2); } }
      // головной щит с шипами назад
      const head = [];
      for (let i = 0; i <= 14; i++) { const a = Math.PI + Math.PI * i / 14; head.push(Math.cos(a) * 21.5, -3 + Math.sin(a) * 20); }
      head.push(24, 7, 17.5, 1.5, 9, -1.5, 0, -2.6, -9, -1.5, -17.5, 1.5, -24, 7);
      const h = pts(head);
      R.lit(0); R.color(0.012, 0.03, 0.05, 1); for (let i = 0; i < 28; i += 2) R.line(h[i], h[i + 1], h[i + 2], h[i + 3], 2.6 * sc);
      R.lit(lit); metal(1); shade(h, -4, -11, 0.42);
      metal(1.1); shade(pts([-4.4, -2.4, -6.4, -10, -3.6, -19, 0, -21, 3.6, -19, 6.4, -10, 4.4, -2.4]), -1.5, -14, 0.4); // гребень
      R.lit(0);
      R.color(0.03, 0.07, 0.13, 0.9); for (const d of [-1, 1]) { line(d * 4.4, -2.4, d * 6.4, -10, 1.1); line(d * 6.4, -10, d * 3.6, -19, 1.1); }
      for (const d of [-1, 1]) { // глаза — раскосые щели
        const eye = (w, g, k) => { const v = []; for (let i = 0; i <= 8; i++) { const q = i / 8; v.push([lerp(9.2, 16.6, q) + g * 0.3, lerp(-15.4, -4.6, q) - Math.sin(q * Math.PI) * w - g * (0.5 - q)]); } for (let i = 7; i > 0; i--) { const q = i / 8; v.push([lerp(9.2, 16.6, q), lerp(-15.4, -4.6, q) + Math.sin(q * Math.PI) * w * k]); } return pts(v.flatMap(([x, y]) => [d * x, y])); };
        R.color(0.008, 0.02, 0.04, 1); R.poly(eye(4.2, 1.4, 0.5));
        R.color(c[0], c[1], c[2], 1); R.color2(0.85, 1, 1, 1); shade(eye(2.3 + 0.9 * m.scare, 0, 0.1), d * 13, -10.6, 0);
        glow(c, 0.5 * e); soft(d * 13, -10.8, 10);
      }
      R.color(1, 1, 1, 0.6); for (let i = 2; i < 6; i++) R.line(lerp(h[i * 2], X(0, -8), 0.09), lerp(h[i * 2 + 1], Y(0, -8), 0.09), lerp(h[i * 2 + 2], X(0, -8), 0.09), lerp(h[i * 2 + 3], Y(0, -8), 0.09), 1.5 * sc);
    },
  };

  // Свет, который закручивает воронка: рукава — почти прямые, в спираль их сворачивает последний проход (R.end)
  const AN = 12, ax = new Float32Array(AN), ay = new Float32Array(AN), aw = new Float32Array(AN), aa = new Float32Array(AN);
  function swirl(f, t) {
    if (f.o < 0.01) return;
    R.lit(0);
    R.color(0.01, 0, 0.05, 0.75 * f.o); R.soft(f.x, f.y, f.r * 0.62);
    for (let j = 0; j < 7; j++) {
      const a0 = j * TAU / 7 + t * 0.5, l = f.r * (0.74 + 0.2 * U.hash(j, 2, 9)), v = j % 2;
      for (let i = 0; i < AN; i++) {
        const q = i / (AN - 1), a = a0 + 0.35 * Math.sin(q * 3 + j), d = 6 + l * q;
        ax[i] = f.x + Math.cos(a) * d; ay[i] = f.y + Math.sin(a) * d; aw[i] = 4 + 26 * q * (1 - 0.5 * q); aa[i] = Math.sin(Math.PI * Math.min(1, 0.12 + q)) * (0.7 + 0.3 * Math.sin(t * 9 - i));
      }
      R.color(v ? 0.55 : 0.25, v ? 0.35 : 0.8, 1, 0.42 * f.o, 1); R.ribbon(ax, ay, aw, aa, AN);
    }
    R.color(0.75, 0.92, 1, 0.55 * f.o, 1); R.soft(f.x, f.y, f.r * 0.2);
  }

  Ufo.under = t => {
    const G = AK.G;
    for (const w of G.wrecks) {
      const y = bed(w);
      R.color(0, 0.01, 0.02, 0.5); R.soft(w.x + 4, y + 16 * w.s, 74 * w.s);
      saucer({ x: w.x, y, ang: w.ang, s: w.s, lie: true, look: [0, 0] }, t, true);
      R.color(0.02, 0.16, 0.22, 0.3); R.poly(oval(0, 2, 72, 14)); R.poly(oval(0, -6, 46, 10)); // под толщей воды
      for (let i = -2; i <= 2; i++) { const c = U.caustic(w.x + i * 30, y, t); R.color(0.3, 0.75, 0.8, 0.3 * c, 1); soft(i * 26, -6 + Math.abs(i) * 3, 20); } // блики с поверхности
      R.color(0.35, 0.3, 0.2, 0.5); R.soft(w.x - 40 * w.s, y + 20 * w.s, 26 * w.s); R.soft(w.x + 30 * w.s, y + 24 * w.s, 30 * w.s);
    }
    const u = G.ufo;
    if (u && u.phase === 'sink') { saucer(u, t, true); if (AK.Water.on) { R.color(0.02, 0.11, 0.16, 0.25); R.poly(oval(0, -2, 76, 26)); } }
  };
  Ufo.draw = t => {
    const G = AK.G, u = G.ufo;
    AK.Crew.under(G, t);
    for (const m of G.mobs) {
      const s = m.s * U.smooth(m.born) * (1 + 0.12 * m.hurt), c = COL[m.type];
      if (s < 0.02) continue;
      R.lit(0);
      if (!R.gi) { R.color(0, 0, 0, 0.3); R.soft(m.x + 10, m.y + 15, 34 * s); }
      R.color(c[0], c[1], c[2], 0.1, 1); R.soft(m.x, m.y, 62 * s);
      if (m.type === 'trilo') { // в повороте выгибается вслед за головой и ложится на борт
        const d = Math.atan2(Math.sin(m.trail - m.tilt), Math.cos(m.trail - m.tilt));
        at(m.x, m.y, m.tilt, s, clamp(d, -1.5, 1.5) / 34, clamp(m.tv * 0.13, -0.8, 0.8));
      } else at(m.x, m.y, m.tilt, s);
      MOB[m.type](m, t);
      R.lit(0);
      if (m.hurt > 0) { R.color(1, 1, 1, 0.6 * m.hurt, 1); disc(0, 0, 27); }
    }
    if (u && (flying(u) || u.phase === 'fall')) {
      const f = Ufo.rift(G);
      if (f) swirl(f, t);
      if (u.k < 0.03) { R.lit(0); return; }
      if (!R.gi) { R.color(0, 0, 0, 0.32); R.soft(u.x + 14, u.y + 26, 82 * u.s); }
      at(u.x, u.y, u.ang, u.s);
      if (u.beam) beam(u, t);
      saucer(u, t, u.phase === 'fall');
      if (u.bare > 0) plume(u, t);
      if (u.lift) AK.Crew.lift(u, t);
      if (u.phase === 'fall') { R.color(1, 0.4, 0.1, 0.4 + 0.15 * Math.sin(t * 40), 1); soft(12, 0, 60); }
      shield(u, t);
    }
    R.lit(0);
  };
  // Свет от тарелки и монстров (draw.js giScene)
  Ufo.gi = t => {
    const G = AK.G, u = G.ufo;
    for (const m of G.mobs) { const c = COL[m.type], e = 0.22 * m.born + 0.9 * m.hurt + 1.1 * m.heat + 0.12 * m.gold; R.color(c[0] * e, c[1] * e, c[2] * e, 1); R.disc(m.x, m.y, 22 * m.s * m.born); }
    if (!u || !(flying(u) || u.phase === 'fall')) return;
    const f = Ufo.rift(G);
    if (f && f.o > 0.02) { R.color(0.35 * f.o, 0.6 * f.o, 1.3 * f.o, 1); R.disc(u.x, u.y, f.r * 0.13); }
    if (u.k < 0.03) return;
    at(u.x, u.y, u.ang, u.s);
    if (u.phase === 'fall') { R.color(7, 2.6, 0.6, 1); disc(8, 0, 22); return; }
    const e = 0.4 + 0.7 * u.shield + 0.45 * u.beam;
    if (u.bare > 0) R.color(1.1 * e, 0.4 * e, 0.15 * e, 1); else R.color(0.35 * e, 0.95 * e, 0.95 * e, 1);
    R.poly(oval(0, 5, 68, 10, 0, TAU, 14));
    if (G.loot.gold) { const g = 0.2 + 0.015 * G.loot.gold; R.color(g, g * 0.72, g * 0.2, 1); disc(0, 26, 17); }
  };
})(window.AK);
