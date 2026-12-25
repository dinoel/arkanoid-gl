'use strict';
// Работа монстров с летающей тарелки (ufo.js). Медуза высасывает золото из золотых кирпичей и несёт его тарелке, а когда
// золотых не осталось — хватает падающие бонусы. Ёж висит над ракеткой и роняет бомбы. Панцирник закрывает собой кирпич и
// чинит его. Работает всегда кто-то один, остальные просто летают, а пока мяч не в игре — никто.
// Всё это можно обернуть в свою пользу: сбитая медуза роняет украденное, сбитая тарелка — всё, что накопила (G.loot, копится
// и между уровнями), а бомба, отбитая мячом, летит вверх и взрывает кирпичи или саму тарелку.
(function (AK) {
  const { U, P } = AK;
  const { clamp, lerp, TAU } = U;
  const L = 16, RX = 704, T = 72;
  const FROM = { jelly: 2, trilo: 3, urchin: 5 }; // с какого уровня за дело
  const ORDER = ['jelly', 'trilo', 'urchin'];
  const REST = [1.4, 2.8];                 // с между делами
  const SIP = 0.95, LOAD = 5;              // медуза: с на самородок и сколько их в кирпиче
  const CALL = 2.2;                        // с: через столько за добычей прилетает тарелка
  const LIFT = 0.55;                       // с летит самородок: из кирпича в медузу, из медузы в тарелку
  const LOOT_MAX = 24, CAPS_MAX = 3;
  const HEAT = 1, SHOTS = [[1, 1], [25, 2], [33, 3]]; // ёж: с на разогрев; с какого уровня сколько бомб подряд
  const KICK = 660;                        // отбитая бомба, ед/с
  const GUARD = 9, FIX_T = 2.3, FIX_MAX = 2; // панцирник: с на кирпиче; с на починку удара; больше кирпич не чинят
  const LAST = 5;                          // столько кирпичей осталось — не закрывает: конец уровня не затягиваем
  const rand = (a, b) => a + Math.random() * (b - a);

  const Crew = AK.Crew = { HEAT, LOAD, GUARD, FIX_MAX };
  let api = null;
  const told = {};
  Crew.init = a => { api = a; };
  function tell(G, key, title, text) {
    if (told[key] || G.demo) return;
    told[key] = true;
    AK.UI.banner(title, text, 3.2);
  }
  const thief = G => tell(G, 'jelly', AK.T('GOLD THIEF'), AK.T('Shoot the jellyfish down and the gold falls back out'));

  Crew.start = G => {
    G.crew = { m: null, rest: 1.5, turn: 0 };
    G.loot = G.loot || { gold: 0, caps: [] };
  };
  // Для записи игры: добыча тарелки — [самородков, ...бонусы]
  Crew.saved = G => (G.loot ? [G.loot.gold, ...G.loot.caps] : [0]);
  Crew.restore = (G, v) => {
    if (!Array.isArray(v) || !Number.isInteger(v[0])) return;
    G.loot = { gold: clamp(v[0], 0, LOOT_MAX), caps: v.slice(1, 1 + CAPS_MAX).filter(c => typeof c === 'string' && Object.hasOwn(G.PU_COLORS, c)) };
  };
  function stash(G, gold, cap) {
    G.loot.gold = Math.min(G.loot.gold + gold, LOOT_MAX);
    if (cap && G.loot.caps.length < CAPS_MAX) G.loot.caps.push(cap);
  }
  // Тарелка сбита — вся добыча сыплется вниз
  Crew.spill = (G, x, y) => {
    const { gold, caps } = G.loot;
    if (gold) api.gold(x, y, gold);
    caps.forEach((c, i) => api.drop(c, x, y, (i - (caps.length - 1) / 2) * 120));
    G.loot = { gold: 0, caps: [] };
  };

  // ---------- Кому работать ----------
  const laden = m => m.gold > 0 || !!m.cap;
  const saucer = G => { const u = G.ufo; return u && (AK.Ufo.flying(u) || (u.phase === 'wait' && G.goal > 2)) ? u : null; };
  // Тарелка ждёт медузу с добычей
  Crew.awaited = G => { const j = G.crew.m?.job; return !!j && (j.s === 'carry' || j.s === 'give'); };
  Crew.giving = G => G.crew.m?.job?.s === 'give';

  Crew.step = (G, dt) => {
    const c = G.crew, u = G.ufo;
    if (u && u.lift) { for (const q of u.lift) q.t += dt; u.lift = u.lift.filter(q => q.t < LIFT); }
    for (const m of G.mobs) if (m.sips.length) { for (const q of m.sips) q.t += dt; m.sips = m.sips.filter(q => q.t < LIFT); }
    c.on = G.state === 'play' && G.balls.some(b => !b.stuck);
    if (c.m && (c.m.dead || !c.m.job)) { c.m = null; c.rest = rand(...REST); }
    if (u && u.fetch && u.phase === 'wait' && !Crew.awaited(G)) { u.fetch = false; u.wait = Math.max(u.rest, 3); } // везти уже нечего
    if (!c.on || c.m) return;
    const free = G.mobs.filter(m => !m.dead && m.born >= 1 && !m.doom), may = t => AK.Ufo.soon || G.demo || (G.sea ? G.sea.mobs.has(t) : G.level >= FROM[t]);
    const go = (m, job) => { if (!job) return false; m.job = job; job.t = 0; c.m = m; c.turn = ORDER.indexOf(m.type) + 1; return true; };
    // с добычей — сразу к тарелке; бонус мимо не упускают; остальное — по очереди и с передышкой
    for (const m of free) if (laden(m) && saucer(G) && go(m, { s: 'carry' })) return;
    if (may('jelly')) for (const m of free) if (m.type === 'jelly' && !laden(m) && go(m, hunt(G, m))) return;
    if ((c.rest -= dt) > 0) return;
    for (let i = 0; i < 3; i++) {
      const type = ORDER[(c.turn + i) % 3];
      if (may(type)) for (const m of free) if (m.type === type && !laden(m) && go(m, PLAN[type](G, m))) return;
    }
    c.rest = 0.5;
  };
  // Бросает дело: сбит или уровень кончился
  Crew.quit = m => {
    if (m.job?.k?.guard === m) m.job.k.guard = null;
    m.job = null;
    return null;
  };
  // Улетел с уровня вместе с добычей
  Crew.fled = (G, m) => { if (laden(m)) stash(G, m.gold, m.cap); };

  // Докуда кирпич достаёт в сторону (x, y)
  function reach(k, x, y) {
    if (k.circle) return k.circle;
    let d = 0;
    for (let i = 0; i < k.world.length; i += 2) d = Math.max(d, (k.world[i] - k.x) * x + (k.world[i + 1] - k.y) * y);
    return d;
  }
  const crowd = (G, k, x, y, r) => { let n = 0; for (const o of G.bricks) if (o !== k && o.alive && !o.ghost && Math.hypot(o.x - x, o.y - y) < o.rad * 0.6 + r) n++; return n; };
  // С какой стороны к кирпичу подобраться: где свободнее, лучше снизу — там её и мячом достать
  const SIDES = [[0, 1, 0], [-1, 0, 0.5], [1, 0, 0.5], [0, -1, 0.9]];
  function perch(G, k, m) {
    let best = null, bc = Infinity;
    for (const [x, y, c0] of SIDES) {
      const d = reach(k, x, y) + 31 * m.s, px = k.x + x * d, py = k.y + y * d;
      if (px < L + m.r || px > RX - m.r || py < T + m.r) continue;
      const c = c0 + crowd(G, k, px, py, m.r);
      if (c < bc) { bc = c; best = { x, y, c }; }
    }
    return best;
  }
  const rich = k => k.alive && k.food && !k.ghost && (k.took || 0) < LOAD;

  // Успеет ли перехватить падающий бонус
  function hunt(G, m) {
    if (G.bricks.some(rich)) return null;
    for (const u of G.powerups) {
      if (u.dead || u.held || u.inW || u.t < 0.25 || u.y > 560) continue;
      if (Math.hypot(u.x - m.x, Math.max(u.y, 420) - m.y) / 330 < (640 - u.y) / 200) return { s: 'hunt', o: u };
    }
    return null;
  }
  const PLAN = {
    jelly(G, m) {
      let best = null, bc = Infinity;
      for (const k of G.bricks) {
        if (!rich(k)) continue;
        const p = perch(G, k, m);
        if (!p) continue;
        const c = p.c * 200 + Math.hypot(k.x - m.x, k.y - m.y);
        if (c < bc) { bc = c; best = { s: 'go', k, px: p.x, py: p.y, sip: 0 }; }
      }
      return best;
    },
    urchin(G) {
      if (G.goal < 3 || G.paddle.stone > 0) return null;
      let n = 1;
      for (const [lv, k] of SHOTS) if (G.level >= lv) n = k;
      // висит под кирпичами: и его видно, и мячом достать
      let y = 500;
      for (const k of G.bricks) if (k.alive && !k.ghost) y = Math.max(y, k.y + k.rad + 30);
      return { s: 'aim', n, y: Math.min(y, 610) };
    },
    trilo(G, m) {
      if (G.goal < LAST) return null;
      let best = null, bc = -Infinity;
      for (const k of G.bricks) {
        if (!k.alive || k.ghost || k.gear || k.pz || k.boss || G.isFixed(k) || k.kind === 'explosive' || k.kind === 'glass' || k.kind === 'phase') continue;
        const c = (broken(k) ? 900 : 0) + (k.food ? 150 : 0) - 200 * Math.min(3, crowd(G, k, k.x, k.y + reach(k, 0, 1) + 26, 18)) - 0.5 * Math.hypot(k.x - m.x, k.y - m.y) + rand(0, 90);
        if (c > bc) { bc = c; best = k; }
      }
      return best && { s: 'go', k: best, fix: 0 };
    },
  };
  const broken = k => k.hp < k.maxHp && (k.fixed || 0) < FIX_MAX;

  // ---------- Сама работа ----------
  // Возвращает, куда и как монстру двигаться: x, y; vx, vy — скорость самой цели; cap — не быстрее; k — резкость; tilt
  Crew.work = (G, m, dt) => {
    const j = m.job;
    m.heat = Math.max(0, (m.heat || 0) - (j?.s === 'heat' ? 0 : dt * 2.5));
    if (!j) return null;
    if (G.crew.on) j.t += dt;
    const w = WORK[m.type](G, m, j, G.crew.on ? dt : 0);
    if (!w) Crew.quit(m);
    return w;
  };
  const near = (m, w, d) => Math.hypot(w.x - m.x, w.y - m.y) < d;
  const WORK = {
    jelly(G, m, j, dt) {
      const k = j.k, u = saucer(G);
      if (j.s === 'go' || j.s === 'sip') {
        if (!rich(k)) return laden(m) && u ? carry(m, j) : null;
        const d = reach(k, j.px, j.py) + 31 * m.s, w = { x: k.x + j.px * d, y: k.y + j.py * d, vx: k.vx, vy: k.vy, cap: 210, k: 6, tilt: Math.atan2(j.px, -j.py) };
        if (j.s === 'go') {
          if (near(m, w, 9)) { j.s = 'sip'; thief(G); } else if (j.t > 9) return null;
        } else if ((j.sip += dt) >= SIP) {
          j.sip = 0;
          k.took = (k.took || 0) + 1; m.gold++;
          if (k.took >= LOAD) k.food = false; // пустой: остался камень с лунками
          m.sips.push({ t: 0, x: k.x, y: k.y });
          api.sfx('mobSip', api.pan(m.x), m.gold);
        }
        return w;
      }
      if (j.s === 'hunt') {
        const o = j.o;
        if (o.dead || o.held || o.inW || j.t > 5) return null;
        const t = Math.min(0.5, Math.hypot(o.x - m.x, o.y - m.y) / 400);
        if (Math.hypot(o.x - m.x, o.y - m.y) < m.r + 9 && dt > 0) {
          o.dead = true; m.cap = o.type;
          G.powerups = G.powerups.filter(q => !q.dead);
          api.sfx('mobSip', api.pan(m.x), 5); api.sparks(o.x, o.y, 10, G.PU_COLORS[o.type], 220);
          thief(G);
          return u ? carry(m, j) : null;
        }
        return { x: o.x + o.vx * t, y: o.y + o.vy * t, vx: 0, vy: 0, cap: 400, k: 7 };
      }
      if (!u) return null;
      if (u.phase === 'hover') { // под луч — и золото уходит вверх
        const w = { x: u.x, y: u.y + 74 * u.s, vx: u.vx, vy: u.vy, cap: 230, k: 6, tilt: 0 };
        if (j.s === 'carry' && near(m, w, 14)) { j.s = 'give'; j.n = 0.35; }
        if (j.s === 'give' && (j.n -= dt) <= 0) {
          j.n = 0.17;
          if (m.gold) { m.gold--; stash(G, 1); } else if (m.cap) { stash(G, 0, m.cap); m.cap = null; }
          (u.lift = u.lift || []).push({ t: 0, x: m.x, y: m.y });
          api.sfx('mobGive', api.pan(m.x), G.loot.gold);
          if (!laden(m)) return null;
        }
        return w;
      }
      j.s = 'carry';
      if (u.phase === 'wait' && !u.fetch) { u.fetch = true; u.rest = u.wait; u.wait = Math.min(u.wait, CALL); }
      // ждёт на открытом месте
      return { x: clamp(m.x, 150, 570), y: 650, vx: 0, vy: 0, cap: 130, k: 3 };
    },
    urchin(G, m, j, dt) {
      const p = G.paddle;
      if (j.s === 'aim') {
        const x = clamp(p.x, L + m.r + 6, RX - m.r - 6);
        if (dt > 0 && Math.abs(m.y - j.y) < 40 && ((j.t > 0.5 && Math.abs(m.x - x) < 46) || j.t > 3.2)) {
          j.s = 'heat'; j.x = clamp(m.x + clamp(x - m.x, -46, 46), L + m.r + 6, RX - m.r - 6); j.beep = 0;
          tell(G, 'urchin', AK.T('BOMBS'), AK.T('Dodge them, or hit one with the ball and send it back up'));
        }
        return { x, y: j.y, vx: 0, vy: 0, cap: 230, k: 4 };
      }
      m.heat = Math.min(1, m.heat + dt / HEAT);
      if ((j.beep -= dt) <= 0) { j.beep = lerp(0.3, 0.1, m.heat); api.sfx('bombHeat', api.pan(m.x), m.heat); }
      if (m.heat >= 1) {
        const s = api.shoot(m.x, m.y + m.r * 0.6, 0, 40, 'bomb', [1, 0.45, 0.1]);
        s.r *= m.s / 0.8; // на телефоне всё крупнее
        api.sfx('bombDrop', api.pan(m.x)); api.sparks(m.x, m.y + m.r, 10, [1, 0.6, 0.2], 240, 0, 1, 1);
        m.vy -= 190; m.heat = 0.5;
        if (--j.n <= 0) return null;
        j.s = 'aim'; j.t = 0;
      }
      return { x: j.x, y: j.y, vx: 0, vy: 0, cap: 160, k: 6 };
    },
    trilo(G, m, j, dt) {
      const k = j.k;
      if (!k.alive || k.ghost) return null;
      const w = { x: k.x, y: k.y, vx: k.vx, vy: k.vy, cap: 330, k: j.s === 'on' ? 14 : 5, tilt: j.s === 'on' ? 0 : null };
      if (j.s === 'go') {
        m.dash = Math.max(m.dash, 0.6);
        if (near(m, w, 7)) {
          j.s = 'on'; j.t = 0; k.guard = m;
          api.sfx('guardOn', api.pan(k.x)); api.sparks(k.x, k.y, 12, AK.Ufo.COL.trilo, 260);
          tell(G, 'trilo', AK.T('BRICK GUARD'), AK.T('It shields a brick and repairs it. Knock it off'));
        } else if (j.t > 7) return null;
        return w;
      }
      m.glow = Math.max(0, (m.glow || 0) - dt * 3);
      if (broken(k)) {
        j.t = Math.min(j.t, GUARD - 1); // не уйдёт, пока не дочинит
        if (Math.random() < dt * 22) api.weld(k.x + rand(-0.6, 0.6) * k.rad, k.y + rand(-0.3, 0.3) * k.rad);
        if ((j.fix += dt) >= FIX_T) { j.fix = 0; k.fixed = (k.fixed || 0) + 1; api.mend(k, AK.Ufo.COL.trilo); }
      } else j.fix = 0;
      return j.t > GUARD ? null : w;
    },
  };
  function carry(m, j) { j.s = 'carry'; j.t = 0; j.k = null; return { x: m.x, y: m.y, vx: 0, vy: 0, cap: 100, k: 3 }; }

  // Удар по закрытому кирпичу достаётся панцирнику: true — кирпич цел. Горящий мяч и ядро пробивают обоих
  Crew.cover = (G, k, dmg, x, y, vx, vy) => {
    const m = k.guard;
    if (!m || m.dead || m.job?.k !== k) { k.guard = null; return false; }
    if (dmg > 9) { AK.Ufo.kill(G, m, vx * 0.3, vy * 0.3); return false; }
    m.glow = 1;
    api.sparks(x, y, 8, AK.Ufo.COL.trilo, 300);
    if (!m.cd) AK.Ufo.strike(G, m, vx * 0.1, vy * 0.1, x, y);
    return true;
  };

  // ---------- Бомба ----------
  // Летит в G.shots, как снаряды боссов: ракетку глушит, в воде гаснет (game.js). Мяч, лазер и струя рыбки шлют её вверх:
  // к ближайшему кирпичу в той стороне, куда ударили, а то и в тарелку. true — дальше её считать не надо
  Crew.bomb = (G, s, dt) => {
    if (!s.up) {
      for (const b of G.balls) {
        if (b.stuck || b.grip) continue;
        const h = P.circleVsCircle(b.x, b.y, b.r, s.x, s.y, s.r + 2);
        if (!h) continue;
        b.x += h.nx * h.pen; b.y += h.ny * h.pen;
        P.resolve(b, b.r, h.nx, h.ny, s.vx, s.vy, 1, 0.1, 0.4);
        if (!G.demo) G.score += 50;
        Crew.kick(G, s, -h.nx, -h.ny);
        break;
      }
      return !!s.up;
    }
    s.x = clamp(s.x, L + s.r, RX - s.r);
    if (s.y < T + s.r || s.t > 3 || AK.Ufo.bombed(G, s) || G.mobs.some(m => !m.dead && m.born > 0.5 && Math.hypot(m.x - s.x, m.y - s.y) < m.r + s.r)
      || G.bricks.some(k => k.alive && !k.ghost && Math.abs(k.x - s.x) < k.rad + s.r && Math.abs(k.y - s.y) < k.rad + s.r
        && (k.circle ? P.circleVsCircle(s.x, s.y, s.r, k.x, k.y, k.circle) : P.circleVsPoly(s.x, s.y, s.r, k.world, k.orient)))) {
      s.dead = true;
      api.explode(s.x, s.y);
    }
    return true;
  };
  Crew.kick = (G, s, nx, ny) => {
    if (s.up || s.dead) return;
    let a = clamp(Math.atan2(nx, Math.max(0.35, Math.abs(ny))), -0.9, 0.9), best = null, bc = 0.6;
    const try_ = (o, w) => { const dy = s.y - o.y; if (dy < 60) return; const q = Math.atan2(o.x - s.x, dy), c = Math.abs(q - a) + dy / 2500 - w; if (Math.abs(q - a) < 0.5 && c < bc) { bc = c; best = q; } };
    for (const k of G.bricks) if (k.alive && !k.ghost && !G.isFixed(k)) try_(k, 0);
    if (AK.Ufo.flying(G.ufo)) try_(G.ufo, 0.3);
    if (best != null) a = best;
    Object.assign(s, { up: true, jet: false, t: 0, g: 0, vx: Math.sin(a) * KICK, vy: -Math.cos(a) * KICK, col: [0.35, 0.85, 1] });
    api.sparks(s.x, s.y, 18, [0.6, 0.9, 1], 420); api.wave(s.x, s.y, 80);
    api.sfx('bombKick', api.pan(s.x));
  };

  // ---------- Рисунок ----------
  // Рисует пером тарелки: местные координаты, центр и размер ставит at
  const { R } = AK;
  const { at, disc, soft, ring, line, quadG, pts, oval, shade, X, Y } = AK.Ufo.pen || {};
  const TEAL = [0.2, 0.95, 0.88];
  const HOLD = [[0, -3], [-9, -3.5], [9, -4], [-4.5, -12], [5, -12.5]];
  const shapes = Array.from({ length: LOOT_MAX }, () => ({}));  // формы самородков — на всех одни
  // Что у медузы в куполе (местные координаты уже её)
  Crew.cargo = (m, t) => {
    const n = m.gold - m.sips.length;
    if (n > 0) { R.color(1, 0.7, 0.2, 0.22 + 0.05 * n, 1); soft(0, -6, 26); }
    for (let i = 0; i < n; i++) { const [x, y] = HOLD[i], w = Math.sin(t * 2 + i * 1.7); AK.Draw.gold(shapes[i], X(x + w * 0.8, y + Math.cos(t * 1.7 + i)), Y(x + w * 0.8, y + Math.cos(t * 1.7 + i)), m.tilt + i + w * 0.2, m.s * 0.92, t, 0.35); }
    if (m.cap) AK.Draw.pill(m.cap, X(0, -8), Y(0, -8), m.s * 0.86);
    R.lit(0);
  };
  // Самородки в пути: из кирпича в медузу, из медузы в тарелку
  function fly(list, x, y, s, t) {
    list.forEach((q, i) => { const e = U.smooth(Math.min(1, q.t / LIFT)); AK.Draw.gold(shapes[(i * 5 + 3) % LOOT_MAX], lerp(q.x, x, e), lerp(q.y, y, e), t * 5 + i, s * (1 + 0.3 * Math.sin(e * Math.PI)), t); });
  }
  Crew.lift = (u, t) => fly(u.lift, u.x, u.y + 20 * u.s, 0.8 * u.s, t);
  // Трюм: стеклянная чаша под брюхом, золота в ней столько, сколько наворовано
  Crew.tank = (u, t) => {
    const { gold, caps } = AK.G.loot, n = Math.min(gold, 14);
    if (!gold && !caps.length) return;
    const W = 27, H = 23, y0 = 20;
    R.lit(0);
    R.color(1, 0.7, 0.2, 0.1 + 0.006 * gold, 1); soft(0, y0 + 10, 52);
    R.color(0.05, 0.1, 0.16, 0.9); R.poly(oval(0, y0, W, H, 0, Math.PI, 18));
    for (let i = 0; i < n; i++) { const row = i < 3 ? 0 : i < 8 ? 1 : 2, k = i - [0, 3, 8][row], c = [3, 5, 6][row], x = (k - (c - 1) / 2) * 8.4, y = y0 + 16 - row * 6.5 + Math.sin(u.t * 3 + i * 2) * 0.5; AK.Draw.gold(shapes[i], X(x, y), Y(x, y), u.ang + i * 1.3, u.s * 0.78, t, 0.16); }
    caps.forEach((c, i) => AK.Draw.pill(c, X((i - (caps.length - 1) / 2) * 15, y0 + 5), Y((i - (caps.length - 1) / 2) * 15, y0 + 5), u.s * 0.5));
    R.lit(0);
    R.color(0.55, 0.9, 1, 0.16, 1); R.poly(oval(0, y0, W, H, 0, Math.PI, 18));
    const v = oval(0, y0, W, H, 0.05, Math.PI - 0.05, 18);
    R.color(0.7, 0.95, 1, 0.75); for (let i = 0; i + 3 < v.length; i += 2) R.line(v[i], v[i + 1], v[i + 2], v[i + 3], 1.5 * u.s);
    R.color(1, 1, 1, 0.6); line(-20, y0 + 8, -14, y0 + 15, 1.8);
  };

  // Под монстрами: щит закрытого кирпича, прицел ежа и его бомба, самородки из кирпича
  Crew.under = (G, t) => {
    for (const m of G.mobs) {
      const j = m.job;
      if (m.type === 'trilo' && j?.s === 'on') cover(m, j.k, t);
      if (m.heat > 0) aim(G, m, t);
      if (m.sips.length) fly(m.sips, m.x, m.y, m.s, t);
      if (j?.s === 'sip') { // щупальца тянут золото: кирпич светится там, где они впились
        const d = reach(j.k, j.px, j.py) - 5, x = j.k.x + j.px * d, y = j.k.y + j.py * d;
        R.lit(0); R.color(1, 0.72, 0.25, 0.4 + 0.25 * Math.sin(t * 9), 1); R.soft(x, y, 26 * m.s);
      }
    }
  };
  function cover(m, k, t) {
    const v = k.world, n = v.length / 2, e = Math.min(1, m.job.t * 3), a = e * (0.55 + 0.12 * Math.sin(t * 4)) + 0.45 * m.glow;
    const p = (i, z) => { const x = v[(i % n) * 2] - k.x, y = v[(i % n) * 2 + 1] - k.y, l = Math.hypot(x, y) || 1; return [k.x + x + (x / l) * z, k.y + y + (y / l) * z]; };
    R.lit(0);
    const o = []; for (let i = 0; i < n; i++) o.push(...p(i, 2));
    R.color(TEAL[0], TEAL[1], TEAL[2], 0.13 * e + 0.3 * m.glow, 1); R.poly(o);
    for (const [z, w, q] of [[3, 7, 0.2], [3, 2, 0.85], [7, 1, 0.35]]) for (let i = 0; i < n; i++) { const [x0, y0] = p(i, z), [x1, y1] = p(i + 1, z); R.color(TEAL[0], TEAL[1], TEAL[2], a * q, 1); R.line(x0, y0, x1, y1, w); }
    // огонёк бежит по краю
    const f = (t * 1.6) % n, i = Math.floor(f), [ax, ay] = p(i, 3), [bx, by] = p(i + 1, 3);
    R.color(0.8, 1, 1, 0.9 * e, 1); R.soft(lerp(ax, bx, f - i), lerp(ay, by, f - i), 9);
  }
  function aim(G, m, t) {
    const h = m.heat, y1 = G.surfAt(m.x) - 6, s = m.s, on = m.job?.s === 'heat';
    R.lit(0);
    R.color(1, 0.5, 0.12, 0.35 * h, 1); R.soft(m.x, m.y, 74 * s * (0.7 + 0.3 * h));
    if (!on) return;
    for (let y = m.y + m.r + 14 + ((t * 90) % 22); y < y1; y += 22) { R.color(1, 0.55, 0.15, 0.5 * h, 1); R.line(m.x, y, m.x, Math.min(y + 11, y1), 2); }
    R.color(1, 0.5, 0.12, 0.7 * h, 1); R.ring(m.x, y1, 15 * s * (1.6 - 0.6 * h), 0.14);
    if (h > 0.25) Crew.drawBomb({ x: m.x, y: m.y + m.r * (0.4 + 0.6 * h), r: 13 * h * (s / 0.8), t: 9, vx: 0, vy: 0, ph: 1 }, t);
  }
  // Бомба: такой же ёж, только маленький; отбитая — синяя и с хвостом
  Crew.drawBomb = (s, t) => {
    const q = s.r / 11, up = s.up, c = up ? [0.35, 0.85, 1] : [1, 0.5, 0.12], bl = up ? 1 : 0.6 + 0.4 * Math.sin(t * 16 + s.ph);
    R.lit(0);
    if (up) {
      const v = Math.hypot(s.vx, s.vy) || 1, dx = s.vx / v, dy = s.vy / v, l = Math.min(70, s.t * 500);
      R.color(c[0], c[1], c[2], 0.75, 1); R.color2(c[0], c[1], c[2], 0, 1);
      R.quadG(s.x - dy * s.r, s.y + dx * s.r, s.x + dy * s.r, s.y - dx * s.r, s.x - dx * l, s.y - dy * l, s.x - dx * l, s.y - dy * l);
    }
    R.color(c[0], c[1], c[2], 0.5 * bl, 1); R.soft(s.x, s.y, s.r * 3.4);
    at(s.x, s.y, s.t * (up ? 9 : 2.4) + s.ph, q);
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8, x = Math.cos(a), y = Math.sin(a), w = 2.7;
      R.color(0.1, 0.09, 0.15, 1); R.color2(c[0], c[1], c[2], 1);
      quadG(x * 7 - y * w, y * 7 + x * w, x * 7 + y * w, y * 7 - x * w, x * 15, y * 15, x * 15, y * 15);
    }
    R.color(0.06, 0.065, 0.12, 1); R.color2(0.42, 0.45, 0.62, 1); shade(oval(0, 0, 9.2, 9.2, 0, TAU, 16), -2, -2, 0.3);
    R.color(0.02, 0.02, 0.04, 1); disc(0, 0, 5.4);
    R.color(c[0], c[1] * (0.6 + 0.4 * bl), c[2], 1); disc(0, 0, 4.2); R.color(1, 0.95, 0.8, 0.9 * bl); disc(0, 0, 2);
    R.color(c[0], c[1], c[2], 0.6 * bl, 1); ring(0, 0, 9, 0.14);
  };
})(window.AK);
