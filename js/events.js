'use strict';
// События моря: посреди уровня «Классики» случается что-нибудь ещё, и он перестаёт быть похожим на прошлый. Что и на каком
// уровне — расписание в seas.js (EVENTS): сначала новое событие одно, потом они возвращаются вперемешку с машинами.
//   bubbles — пузыри со дна: в них золото, бонусы и мины. Золото и бонус надо сбить мячом, пока не уплыли, а мину лучше
//             пропустить: она всплывёт к кирпичам и рванёт там;
//   squall  — шквал: темнеет, и молнии одна за другой бьют сквозь кирпич до самой воды. Куда ударит, видно заранее;
//             ракетка под молнией немеет;
//   chest   — сундук на цепи: качается над водой, с третьего удара раскрывается. Не успел — утащат наверх;
//   tide    — прилив: вода поднимает ракетку к самым кирпичам, мяч возвращается вдвое быстрее; с ним приходит золото;
//   whale   — кит: приплывает и пускает фонтан, который подбрасывает мячи — и падающие мимо ракетки тоже.
// Пока идёт одно событие, другое не начинается. В боях — только подарки (gifts): пара пузырей с золотом и бонус, без мин,
// чтобы было во что бить, пока до босса не достать. На кораблях и в головоломках событий нет.
(function (AK) {
  const { U, P, Water: Wt } = AK;
  const { TAU, clamp } = U;
  const L = 16, RX = 704, T = 72, H = 960, CX = 360;
  const rand = (a, b) => a + Math.random() * (b - a);

  const Events = AK.Events = { KINDS: ['bubbles', 'squall', 'chest', 'tide', 'whale'], only: null };
  let api = null;
  Events.init = a => { api = a; };
  const surf = x => (Wt.on ? Wt.shoreAt(x) : 900);
  const TITLE = {
    bubbles: () => [AK.T('BUBBLES!'), AK.T('Pop the gold. Let the mines float up to the bricks')],
    squall: () => [AK.T('SQUALL!'), AK.T('Keep the paddle away from the lightning')],
    chest: () => [AK.T('TREASURE!'), AK.T('Three hits open the chest. Hurry')],
    tide: () => [AK.T('HIGH TIDE!'), AK.T('The sea lifts you up to the bricks')],
    whale: () => [AK.T('A WHALE!'), AK.T('Its fountain throws the ball back up')],
  };

  // ---------- Когда ----------
  // Первое — через FIRST с игры, второе (в поздних морях) — через NEXT после первого. Под конец уровня, когда бить осталось
  // меньше ENOUGH, уже не начинаем. На поле всегда что-то одно крупное: событие, тарелка со своими монстрами или новые
  // кирпичи; кто опоздал, ждёт, а монстров через PATIENT с событие прогоняет
  const FIRST = [8, 12], NEXT = [9, 14], ENOUGH = 7, PATIENT = 9, SOON = 4;
  Events.near = G => !!G.event || !!(G.plan && !G.plan.boss && G.plan.list.length && G.plan.wait < SOON && G.goal >= ENOUGH);
  const GIFTS = 5, GIFT_FIRST = 7, GIFT_NEXT = [9, 13]; // сколько раз за бой приплывают подарки и когда
  Events.start = G => {
    Wt.lift = 0; G.mop = null;
    const list = Events.only ? [Events.only] : (G.sea && !G.boss && G.sea.events) || [];
    G.event = null;
    if (G.boss && G.sea && !G.demo && !Events.only) { G.plan = { list: Array(GIFTS).fill('gifts'), wait: GIFT_FIRST, boss: true }; return; }
    G.plan = G.demo || !list.length ? null : { list: list.slice(), wait: Events.only ? 2 : rand(...FIRST) };
  };
  function begin(G, kind) {
    const e = G.event = { kind, t: 0, seed: Math.random() * 100 };
    MAKE[kind](G, e);
    if (!e.kind) { G.event = null; return; }
    if (TITLE[kind]) AK.UI.banner(...TITLE[kind](), 2.6);
  }
  Events.step = (G, dt) => {
    const play = G.state === 'play', e = G.event;
    mop(G, dt);
    if (e) {
      if (play || !WAITS[e.kind]) e.t += dt;
      STEP[e.kind](G, e, dt, play);
      if (e.over) { G.event = null; if (G.plan) G.plan.wait = rand(...(G.plan.boss ? GIFT_NEXT : NEXT)); }
      return;
    }
    const p = G.plan;
    if (!p || !p.list.length || !play || (p.boss ? !G.boss.born || G.boss.dying || G.boss.faint > 0.5 : G.goal < ENOUGH)) return;
    p.wait -= dt;
    // Очередь: пока едет стена, море несёт кирпичи или хозяйничают тарелка и монстры, событие ждёт. Монстров поторопит
    if (G.wave?.run || G.more?.fly?.length) return;
    if (AK.Ufo.about(G)) { if (p.wait <= 0 && (p.held = (p.held || 0) + dt) > PATIENT) AK.Ufo.shoo(G); return; }
    if (p.wait > 0) return;
    p.held = 0;
    begin(G, p.list.shift());
  };
  // Последние кирпичи: осталось не больше LAST, а мяч уже SLOWLY секунд не может попасть — море помогает, бьёт в кирпич молнией
  const LAST = 3, SLOWLY = 6.5, AGAIN = 3.5;
  function mop(G, dt) {
    const s = G.mop;
    if (s) { if ((s.t += dt) >= 0.7) { G.mop = null; if (s.k.alive && !s.k.ghost && G.state === 'play') { s.k.armor = null; strike(G, s, 9); G.dry = SLOWLY - AGAIN; } } return; }
    if (!G.sea || G.demo || G.boss || G.state !== 'play' || G.goal > LAST || G.dry < SLOWLY) return;
    const k = G.bricks.find(o => o.alive && !o.ghost && !G.isFixed(o));
    if (k) { G.mop = { k, x: k.x, t: 0, help: true }; api.sfx('crackle', api.pan(k.x)); }
  }
  const WAITS = { squall: true, whale: true }; // без мяча в игре часы этого события стоят

  // ---------- Пузыри ----------
  const R_BUB = 30, RISE = 64, HOARD = ['gold', 'mine', 'gold', 'bonus', 'gold', 'mine', 'gold', 'mine'];
  function bubble(e, what, x, delay) { e.list.push({ what, x0: x, x, y: 0, r: 0, t: -delay, ph: rand(0, TAU), pop: 0 }); }
  const free = b => !b.stuck && !b.bub && !b.grip && !b.dead;
  function burst(G, q, ball) {
    if (q.pop) return;
    q.pop = 0.001;
    api.sfx('pop', api.pan(q.x));
    api.sparks(q.x, q.y, 12, [0.6, 0.9, 1], 240);
    if (q.what === 'mine') { api.explode(q.x, q.y, 'sea'); return; }
    if (!ball) return;
    G.score += 50; ball.idle = 0; G.dry = 0;
    if (q.what === 'gold') api.gold(q.x, q.y, 3); else api.drop(null, q.x, q.y, 0);
  }
  function floatUp(G, e, dt) {
    for (const q of e.list) {
      if ((q.t += dt) < 0) continue;
      if (q.pop) { q.pop += dt; continue; }
      if (!q.y) { q.y = surf(q.x) + 16; if (Wt.on) Wt.splash(q.x, q.y, 0.35, 12, false); api.sfx('gulp', api.pan(q.x)); }
      q.r = R_BUB * Math.min(1, 0.3 + q.t * 1.6);
      q.y -= RISE * dt * Math.min(1, 0.4 + q.t);
      q.x = clamp(q.x0 + 20 * Math.sin(q.t * 1.3 + q.ph), L + q.r, RX - q.r);
      const b = G.balls.find(o => free(o) && Math.hypot(o.x - q.x, o.y - q.y) < q.r + o.r);
      if (b) burst(G, q, b);
      else if (q.y < T + q.r) burst(G, q);
      else if (q.what === 'mine' && G.bricks.some(k => k.alive && !k.ghost && !G.isFixed(k) && Math.hypot(k.x - q.x, k.y - q.y) < k.rad * 0.75 + q.r * 0.8)) burst(G, q);
    }
    e.list = e.list.filter(q => q.pop < 0.25);
  }

  // ---------- Шквал ----------
  const BOLTS = 6, WARN = 0.95, PAUSE = 0.75, BOLT = [0.7, 0.85, 1];
  // Молния бьёт в кирпич: то в случайный, то в тот, что прямо над ракеткой
  function aimBolt(G, e) {
    const list = G.bricks.filter(k => k.alive && !k.ghost && !k.gear?.k && !G.isFixed(k));
    if (!list.length) return null;
    const near = e.n % 2 === 1, p = G.paddle;
    const k = near ? list.reduce((a, b) => (Math.abs(b.x - p.x) < Math.abs(a.x - p.x) ? b : a)) : list[(Math.random() * list.length) | 0];
    return { k, x: near && Math.abs(k.x - p.x) > p.hw * 2 ? p.x : k.x, t: 0 };
  }
  function strike(G, s, dmg = 2) {
    const k = s.k.alive && (s.help || Math.abs(s.k.x - s.x) < 60) ? s.k : null, p = G.paddle, y = surf(s.x), x0 = s.x + rand(-60, 60);
    AK.Bumper.arc(G, x0, T, k ? k.x : s.x, k ? k.y : (T + y) / 2, BOLT);
    if (!s.help) AK.Bumper.arc(G, k ? k.x : s.x, k ? k.y : (T + y) / 2, s.x, y, BOLT);
    G.flash = Math.max(G.flash, 0.14);
    api.shake(6);
    api.sfx('thunder', api.pan(s.x));
    AK.Lamps.flash(G, 1); // молния освещает и тёмное поле
    if (k) api.hurt(k, dmg, k.x, k.y, 0, 260);
    if (s.help) return; // помощь до воды не доходит
    if (Wt.on) { Wt.splash(s.x, y, 0.8, 26); Wt.push(s.x, y, 1.2, 30); }
    api.sparks(s.x, y, 16, BOLT, 340, 0, -1, 1.2);
    if (Math.abs(p.x - s.x) < p.hw + 6) api.stun({ x: s.x, y: p.y - p.r, kind: 'bolt', col: BOLT });
  }

  // ---------- Сундук ----------
  const CH_R = 42, CH_HP = 3, CH_IN = 1.4, CH_STAY = 17, CH_OUT = 1.1;
  const lowest = G => G.bricks.reduce((m, k) => (k.alive ? Math.max(m, k.y + k.rad) : m), T);
  function hang(e) {
    const q = e.t < CH_IN ? 1 - (1 - e.t / CH_IN) ** 2 : e.gone ? 1 - (e.gone / CH_OUT) ** 2 : 1, len = (e.y1 - T + 60) * q - 60;
    const a = 0.2 * Math.sin(e.t * 1.25 + e.seed) + 0.1 * e.jolt * Math.sin(e.t * 17);
    e.a = -a; e.len = len;
    const x = e.x0 + Math.sin(a) * len, y = T + Math.cos(a) * len;
    e.vx = e.dt ? (x - e.x) / e.dt : 0; e.vy = e.dt ? (y - e.y) / e.dt : 0;
    e.x = x; e.y = y;
  }

  // По сундуку ударили — мяч или столб водомёта (pump.js)
  Events.knock = (G, n) => {
    const e = G.event;
    e.cd = 0.12; e.jolt = 1; e.hp -= n;
    api.sfx('steel', 300, api.pan(e.x));
    if (e.hp > 0) { api.gold(e.x, e.y - 16, 2); G.score += 100; return; }
    api.gold(e.x, e.y - 10, 9); api.drop(null, e.x, e.y - 20, 0);
    api.wave(e.x, e.y, 170); api.sparks(e.x, e.y, 34, [1, 0.8, 0.35], 420); api.shake(8);
    api.sfx('jackpot', api.pan(e.x));
    G.score += 500;
    e.over = true;
  };
  // …и пузыри, что попали в столб: inside(q) — попал ли
  Events.hose = (G, inside) => { for (const q of G.event?.list || []) if (q.y && !q.pop && q.r && inside(q)) burst(G, q, q); };

  // Во что ещё есть смысл бить, кроме кирпичей: сундук и пузыри без мин (flow.js — туда мяч и довернёт)
  Events.targets = G => {
    const e = G.event;
    if (!e) return [];
    if (e.kind === 'chest') return e.gone || e.t < CH_IN ? [] : [{ x: e.x, y: e.y, vx: e.vx, vy: e.vy, circle: CH_R, rad: CH_R, treat: true }];
    return e.list ? e.list.filter(q => q.y && !q.pop && q.what !== 'mine').map(q => ({ x: q.x, y: q.y, vx: 0, vy: -RISE, circle: q.r, rad: q.r, treat: true })) : [];
  };

  // ---------- Прилив ----------
  const LIFT = 115, TIDE_T = 13;

  // ---------- Кит ----------
  const COL = 48, SPOUT = 5.5, SWIM = 2.2, TOP = 300; // полуширина фонтана; с: бьёт, подплывает; докуда достаёт

  const MAKE = {
    bubbles(G, e) {
      e.list = [];
      const lanes = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5);
      HOARD.forEach((w, i) => bubble(e, w, 70 + lanes[i] * 83, 0.5 + i * 0.75));
    },
    gifts(G, e) { e.list = []; const x = rand(110, 330); ['gold', 'bonus', 'gold'].forEach((w, i) => bubble(e, w, x + i * 140, 0.2 + i * 0.5)); },
    squall(G, e) { e.n = 0; e.next = 1.1; e.bolt = null; e.k = 0; },
    chest(G, e) {
      const y = lowest(G) + 78;
      if (y > 700) { e.kind = null; G.plan.list.unshift('bubbles'); G.plan.wait = 0; return; } // негде висеть — пусть будут пузыри
      Object.assign(e, { x0: rand(230, 490), y1: Math.max(y, 470), hp: CH_HP, jolt: 0, gone: 0, x: 0, y: 0, vx: 0, vy: 0, a: 0, len: 0, dt: 0, open: 0, cd: 0 });
      hang(e);
      api.sfx('chain', 0);
    },
    tide(G, e) { e.list = []; for (let i = 0; i < 4; i++) bubble(e, 'gold', 110 + i * 166 + rand(-20, 20), 3 + i * 0.9); Wt.lift = LIFT; api.sfx('tide', 0); },
    whale(G, e) {
      const p = G.paddle, side = p.x < CX ? 1 : -1;
      Object.assign(e, { x0: CX + side * rand(110, 210), dir: Math.random() < 0.5 ? 1 : -1, h: 0, list: [], coins: 0 });
      e.x = e.x0 - e.dir * 700;
      api.sfx('whale', api.pan(e.x0));
    },
  };
  const STEP = {
    bubbles(G, e, dt, play) {
      if (G.state === 'clear') for (const q of e.list) if (!q.pop && q.t > 0) q.pop = 0.001; else if (q.t <= 0) q.pop = 1;
      floatUp(G, e, dt);
      if (!e.list.length && (play || G.state === 'clear')) e.over = true;
    },
    gifts(G, e, dt, play) { STEP.bubbles(G, e, dt, play); },
    squall(G, e, dt, play) {
      const last = e.n >= BOLTS && !e.bolt;
      e.k = clamp(e.k + (last || G.state === 'clear' ? -dt / 1.2 : dt / 0.9), 0, 1);
      if (G.state === 'clear' || last) { e.bolt = null; if (e.k <= 0) e.over = true; return; }
      if (!play) { e.bolt = null; return; }
      if (e.bolt) { if ((e.bolt.t += dt) >= WARN) { strike(G, e.bolt); e.bolt = null; e.next = PAUSE; e.n++; } return; }
      if ((e.next -= dt) <= 0) { e.bolt = aimBolt(G, e); if (e.bolt) api.sfx('crackle', api.pan(e.bolt.x)); else e.n = BOLTS; }
    },
    chest(G, e, dt) {
      e.dt = dt; e.cd = Math.max(0, e.cd - dt); e.jolt = Math.max(0, e.jolt - dt * 2.5);
      e.open += ((CH_HP - e.hp) / CH_HP - e.open) * (1 - Math.exp(-dt * 9));
      if (!e.gone && (e.t > CH_IN + CH_STAY || G.state === 'clear')) { e.gone = dt; api.sfx('chain', api.pan(e.x)); }
      if (e.gone && (e.gone += dt) > CH_OUT) { e.over = true; return; }
      hang(e);
      if (e.gone || e.cd || e.t < CH_IN * 0.6) return;
      for (const b of G.balls) {
        if (!free(b)) continue;
        const h = P.circleVsCircle(b.x, b.y, b.r, e.x, e.y, CH_R);
        if (!h) continue;
        b.x += h.nx * h.pen; b.y += h.ny * h.pen; b.pierce = 0;
        P.resolve(b, b.r, h.nx, h.ny, clamp(e.vx, -200, 200), 0, 1, 0.08, 0.4);
        b.idle = 0; b.straight = false; G.dry = 0;
        Events.knock(G, b.keen > 0 || G.lit(b) ? 2 : 1); b.keen = 0;
        break;
      }
    },
    tide(G, e, dt) {
      if (e.t > TIDE_T || G.state === 'clear') Wt.lift = 0;
      // вал идёт слева направо: море вздувается у ракетки на глазах
      const x = L + ((e.t * 330) % (RX - L));
      if (Wt.on && e.t < 6 && Wt.lift) Wt.push(x, surf(x), 0.9, 42);
      if (G.state === 'clear') for (const q of e.list) q.pop = q.pop || 1;
      floatUp(G, e, dt);
      if (!Wt.lift && !e.list.length) e.over = true;
    },
    whale(G, e, dt, play) {
      const t = e.t, out = SWIM + SPOUT;
      const go = t < SWIM ? -((1 - t / SWIM) ** 2) : t > out + 0.5 ? ((t - out - 0.5) / SWIM) ** 2 : 0;
      e.x = e.x0 + e.dir * 700 * go;
      if (Wt.on && e.x > L && e.x < RX) for (const u of [-95, -38, 25, 56]) { const x = e.x + e.dir * u; if (x > L && x < RX) Wt.push(x, surf(x) + 2, go ? 0.22 : 0.05, 26, 0.03); } // вода бурлит вдоль спины
      const on = play && t > SWIM && t < out && G.state !== 'clear';
      e.h += ((on ? 1 : 0) - e.h) * (1 - Math.exp(-dt * (on ? 7 : 5)));
      if (on && !e.on) { e.on = true; api.sfx('spout', api.pan(e.x0), SPOUT); api.shake(5); if (Wt.on) Wt.splash(e.x0, surf(e.x0), 1, 60); }
      if (e.h > 0.3) {
        for (const b of G.balls) {
          if (!free(b) || b.pierce > 0 || Math.abs(b.x - e.x0) > COL + b.r || b.y < TOP + (1 - e.h) * 500) continue;
          b.vy = Math.max(b.vy - 3400 * dt, -760); b.vx += (b.x - e.x0) * 2.2 * dt; b.straight = false;
          if (b.vy < 0) { b.rise = true; b.idle = 0; G.dry = 0; } // снизу ракетка его не задержит
        }
        if (on && t > SWIM + 0.8 + e.coins * 1.1 && e.coins < 4) { e.coins++; api.gold(e.x0, TOP + 60, 1); }
      }
      if (t > out + 0.5 + SWIM || (G.state === 'clear' && e.h < 0.05)) e.over = true;
    },
  };
  // Насколько потемнело (draw.js)
  Events.gloom = G => (G.event?.kind === 'squall' ? 0.62 * G.event.k : 0);
})(window.AK);
