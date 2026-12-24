'use strict';
// Летающая тарелка и её зверинец. На обычных уровнях, со второго, она время от времени прилетает, высаживает лучом двух-
// трёх монстров и улетает. Монстры ничего плохого не делают — летают, глазеют на мяч и мешаются: мяч от них отскакивает,
// а сбитый монстр даёт очки, иногда и бонус (первый за уровень — всегда огонь). Обычный мяч отскакивает от щита тарелки,
// а горящий её сбивает: она падает в воду и до конца игры лежит на дне (G.wrecks).
(function (AK) {
  const { U, P } = AK;
  const { clamp, lerp, TAU } = U;
  const W = 720, H = 960, L = 16, RX = 704, T = 72;
  const FROM = 2;                          // с какого уровня
  const FIRST = [9, 14], NEXT = [32, 46];  // с до первого прилёта и до следующего
  const IN = 1.7, GAP = 1.6, STAY = 5.5;   // с: влетает; между монстрами; сколько ещё висит, всех высадив
  const CROWD = 5;                         // больше монстров сразу не бывает
  const PTS = { eye: 200, fuzz: 200, bug: 300 }, DOWN = 2500;
  const HP = { eye: 1, fuzz: 1, bug: 2 };
  const COL = { eye: [0.8, 0.3, 0.95], fuzz: [1, 0.55, 0.15], bug: [0.15, 0.95, 0.7] };
  const HULL = [-72, 3, -50, -10, 0, -20, 50, -10, 72, 3, 44, 17, 0, 24, -44, 17]; // выпуклый корпус; купол — круг
  const DOME = [0, -17, 21];
  const rand = (a, b) => a + Math.random() * (b - a);

  const Ufo = AK.Ufo = { soon: false, COL };
  let api = null, told = false;
  Ufo.init = a => { api = a; };
  const on = G => !G.mine && !G.boss && !G.puzzle && (G.level >= FROM || G.demo || Ufo.soon);
  const size = G => (G.size.item > 1 ? 1.3 : 1);

  Ufo.start = G => {
    if (G.ufo && (G.ufo.phase === 'fall' || G.ufo.phase === 'sink')) lie(G, G.ufo); // не успела утонуть до конца уровня
    G.wrecks = G.wrecks || [];
    G.mobs = [];
    turn = G.seed + G.level;
    G.ufo = on(G) ? { phase: 'wait', wait: Ufo.soon ? 1.5 : rand(...FIRST), t: 0, visits: 0, kills: 0, world: new Float32Array(HULL.length) } : null;
  };

  // ---------- Тарелка ----------
  function arrive(G, u) {
    const side = Math.random() < 0.5 ? -1 : 1, s = size(G);
    const y = G.gears.some(g => g.type === 'cannon') ? 520 : 585; // у пушки — повыше, чтобы не висела перед стволом
    Object.assign(u, { phase: 'in', t: 0, side, s, cx: W / 2 + side * rand(0, 90), y0: y, x: W / 2 + side * (W / 2 + 120), y: y - 90, vx: 0, vy: 0, ang: 0, w: 0,
      left: Math.min(u.visits ? 3 : 2, CROWD - G.mobs.length), next: 0.7, beam: 0, shield: 0, hx: 0, hy: 0, look: [0, 0], hum: 0 });
    u.visits++;
    if (!told && !G.demo) { told = true; AK.UI.banner(AK.T('FLYING SAUCER'), AK.T('Only a burning ball brings it down'), 2.6); }
  }
  function flight(G, u, dt) {
    u.t += dt;
    const x = u.x, y = u.y;
    if (u.phase === 'in') {
      const k = Math.min(1, u.t / IN), e = 1 - (1 - k) ** 3;
      u.x = lerp(W / 2 + u.side * (W / 2 + 120), u.cx, e); u.y = u.y0 - 90 * (1 - e) + 10 * Math.sin(u.t * 6) * (1 - k);
      if (k >= 1) { u.phase = 'hover'; u.t = 0; }
    } else if (u.phase === 'hover') {
      u.x = u.cx + 80 * Math.sin(u.t * 0.62) * Math.min(1, u.t); u.y = u.y0 + 7 * Math.sin(u.t * 2.1);
      if (u.left > 0 && (u.next -= dt) <= 0) {
        spawn(G, u);
        u.next = GAP; u.out = u.t;
        u.left--;
      }
      if (G.state === 'clear' || (u.left <= 0 && u.t > (u.out || 0) + STAY)) { u.phase = 'out'; u.t = 0; u.vx = 0; u.vy = 0; api.sfx('ufoGo', api.pan(u.x)); }
    } else { // улетает: качнулась назад — и рванула
      u.vx += -u.side * (u.t < 0.35 ? -260 : 1500) * dt; u.vy -= (u.t < 0.35 ? 0 : 420) * dt;
      u.x += u.vx * dt; u.y += u.vy * dt;
      if (Math.abs(u.x - W / 2) > W / 2 + 140) { u.phase = 'wait'; u.wait = rand(...NEXT); return; }
    }
    u.vx = dt > 0 && u.phase !== 'out' ? (u.x - x) / dt : u.vx; u.vy = dt > 0 && u.phase !== 'out' ? (u.y - y) / dt : u.vy;
    u.ang += (clamp(u.vx * 0.0009, -0.42, 0.42) - u.ang) * (1 - Math.exp(-dt * 7));
    const beam = u.phase === 'hover' && u.left > 0 ? clamp(1.4 - Math.abs(u.next - GAP + 0.6), 0, 1) : u.phase === 'hover' && u.t < (u.out || 0) + 0.8 ? 1 : 0;
    u.beam += (beam - u.beam) * (1 - Math.exp(-dt * 7));
    u.shield = Math.max(0, u.shield - dt * 2.2);
    if ((u.hum -= dt) <= 0) { u.hum = 0.5; api.sfx('ufoHum', api.pan(u.x), u.phase === 'out' ? 1.6 : 1); }
    gaze(G, u, dt);
    P.transform(HULL.map(v => v * u.s), u.x, u.y, u.ang, u.world);
    for (const b of G.balls) if (!b.stuck && !b.grip) bump(G, u, b);
  }
  const dome = (u, o) => { const c = Math.cos(u.ang), s = Math.sin(u.ang); o[0] = u.x - DOME[1] * s * u.s; o[1] = u.y + DOME[1] * c * u.s; return o; };
  const dc = [0, 0];
  function touch(u, x, y, r) {
    if (Math.abs(x - u.x) > 80 * u.s + r || Math.abs(y - u.y) > 50 * u.s + r) return null;
    dome(u, dc);
    return P.circleVsPoly(x, y, r, u.world, 1) || P.circleVsCircle(x, y, r, dc[0], dc[1], DOME[2] * u.s);
  }
  function bump(G, u, b) {
    const h = touch(u, b.x, b.y, b.r);
    if (!h) return;
    b.x += h.nx * h.pen; b.y += h.ny * h.pen;
    const j = P.resolve(b, b.r, h.nx, h.ny, u.vx, u.vy, 1, 0.1, 0.4);
    if (!j) return;
    if (api.lit(b)) { shotDown(G, u, b, h); return; }
    b.pierce = 0;
    u.shield = 1; u.hx = h.px - u.x; u.hy = h.py - u.y;
    if (!G.demo) G.score += 25;
    api.sparks(h.px, h.py, 10, [0.4, 0.9, 1], 320, h.nx, h.ny, 1);
    api.sfx('ufoShield', api.pan(h.px));
  }
  function shotDown(G, u, b, h) {
    Object.assign(u, { phase: 'fall', t: 0, vx: clamp(-h.nx * 160 + b.vx * 0.1, -190, 190), vy: -210, w: (Math.random() < 0.5 ? -1 : 1) * rand(2.2, 3.4), smoke: 0, beam: 0, shield: 0 });
    api.boom(u.x, u.y, 1.2); api.embers(u.x, u.y, 1); api.wave(u.x, u.y, 260); api.shake(12);
    api.sfx('explode', api.pan(u.x)); api.sfx('ufoDown', api.pan(u.x));
    api.slow(0.6);
    for (let i = 0; i < 2; i++) api.drop(null, u.x + (i ? 30 : -30), u.y - 10, i ? 70 : -70);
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
  const TYPES = ['eye', 'fuzz', 'bug'];
  let turn = 0; // чья очередь
  function spawn(G, u) {
    const type = TYPES[turn++ % 3], s = size(G);
    G.mobs.push({ type, x: u.x, y: u.y + 24 * u.s, vx: 0, vy: 70, s, r: 27 * s, hp: HP[type], t: rand(0, 9), born: 0, tx: u.x + rand(-90, 90), ty: u.y + 95, next: 1.3, dash: 0,
      look: [0, 1], blink: 0, wink: rand(1, 4), scare: 0, hurt: 0, cd: 0, flap: 0, ph: rand(0, TAU), doom: 0, tilt: 0 });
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
  function mob(G, m, dt) {
    m.t += dt; m.born = Math.min(1, m.born + dt / 0.9);
    m.hurt = Math.max(0, m.hurt - dt * 4); m.cd = Math.max(0, m.cd - dt);
    if (m.doom > 0 && (m.doom -= dt) <= 0) { kill(G, m, 0, -60); return; }
    const d = gaze(G, m, dt), leave = G.state === 'clear' && !m.doom;
    m.scare += ((d < 150 ? 1 - d / 190 : 0) - m.scare) * (1 - Math.exp(-dt * 9));
    if ((m.wink -= dt) < 0) { m.wink = rand(1.6, 5); m.blink = 1; }
    m.blink = Math.max(0, m.blink - dt * 5);
    const low = Math.min(690, (AK.Water.on ? AK.Water.shoreAt(m.x) : 900) - 110);
    if (leave) { m.ty = -160; m.tx = m.x; }
    else if ((m.next -= dt) < 0) {
      m.next = m.type === 'bug' ? rand(1.1, 1.9) : rand(1.8, 3.6);
      m.tx = rand(L + 70, RX - 70); m.ty = Math.random() < 0.6 ? rand(400, low) : rand(T + 70, 420);
      if (m.type === 'bug') { const a = Math.atan2(m.ty - m.y, m.tx - m.x), l = rand(110, 210); m.tx = m.x + Math.cos(a) * l; m.ty = m.y + Math.sin(a) * l; m.dash = 1; }
    }
    const e = dt => 1 - Math.exp(-dt);
    const cap = leave ? 420 : m.type === 'eye' ? 130 : m.type === 'fuzz' ? 105 : 300;
    let wx = (m.tx - m.x) * 2, wy = (m.ty - m.y) * 2;
    const l = Math.hypot(wx, wy) || 1, f = Math.min(1, cap / l);
    wx *= f; wy *= f;
    if (m.type === 'fuzz' && !leave) { // толстый: летит, подпрыгивая на крыльях
      m.vx += (wx - m.vx) * e(dt * 1.6);
      m.vy += 330 * dt;
      if (m.y > m.ty && m.vy > 20) { m.vy = -rand(130, 175); m.flap = 1; }
    } else {
      const k = m.type === 'bug' ? 5 : 1.8;
      m.vx += (wx - m.vx) * e(dt * k); m.vy += (wy + (m.type === 'eye' ? 26 * Math.sin(m.t * 2.3 + m.ph) : 14 * Math.sin(m.t * 9)) - m.vy) * e(dt * k);
    }
    m.flap = Math.max(0, m.flap - dt * 2.6);
    for (const o of G.mobs) if (o !== m) { // не слипаются
      const dx = m.x - o.x, dy = m.y - o.y, q = Math.hypot(dx, dy) || 1, need = m.r + o.r + 16;
      if (q < need) { m.vx += (dx / q) * (need - q) * 9 * dt; m.vy += (dy / q) * (need - q) * 9 * dt; }
    }
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (m.x < L + m.r) { m.x = L + m.r; m.vx = Math.abs(m.vx); }
    if (m.x > RX - m.r) { m.x = RX - m.r; m.vx = -Math.abs(m.vx); }
    if (m.y > low + 30) { m.y = low + 30; m.vy = -Math.abs(m.vy); }
    if (m.y < T + m.r) { if (leave) { if (m.y < T - 70) m.dead = true; } else { m.y = T + m.r; m.vy = Math.abs(m.vy); } }
    m.tilt += (clamp(m.vx * 0.0022, -0.4, 0.4) - m.tilt) * (1 - Math.exp(-dt * 6));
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
    api.sfx('mobHit', api.pan(m.x));
  }
  function kill(G, m, vx, vy) {
    if (m.dead) return;
    m.dead = true;
    const c = COL[m.type];
    api.dust(m.x, m.y, m.r * 2.6, c); api.wave(m.x, m.y, 110); api.shake(4);
    api.sparks(m.x, m.y, 22, c, 420); api.sparks(m.x, m.y, 8, [1, 1, 0.9], 260);
    for (let i = 0; i < 16; i++) api.goo(m.x + rand(-0.6, 0.6) * m.r, m.y + rand(-0.6, 0.6) * m.r, vx + rand(-190, 190), vy + rand(-260, 60), rand(2, 5) * m.s, c);
    api.sfx('mobDie', api.pan(m.x), m.type);
    if (G.demo) return;
    const pts = PTS[m.type];
    G.score += pts;
    api.popup(m.x, pts, 3, c, m.y);
    const first = G.ufo && G.ufo.phase !== 'fall' && G.ufo.phase !== 'sink' && !G.ufo.kills++; // первый роняет огонь — им и сбивают тарелку
    if (first) api.drop('fire', m.x, m.y, 0); else if (Math.random() < 0.28) api.drop(null, m.x, m.y, 0);
  }

  // Взрыв в точке (x, y) радиуса r, луч лазера: true — попал
  Ufo.blast = (G, x, y, r) => { for (const m of G.mobs) if (m.born > 0.5 && Math.hypot(m.x - x, m.y - y) < r + m.r * 0.6) kill(G, m, (m.x - x) * 3, (m.y - y) * 3); };
  Ufo.laser = (G, z) => {
    for (const m of G.mobs) if (!m.dead && m.born > 0.5 && Math.hypot(m.x - z.x, m.y - z.y) < m.r + 3) { strike(G, m, 0, -60, z.x, z.y); return true; }
    const u = G.ufo;
    if (!u || !flying(u) || !touch(u, z.x, z.y, 3)) return false;
    u.shield = 1; u.hx = z.x - u.x; u.hy = z.y - u.y;
    api.sfx('ufoShield', api.pan(z.x));
    return true;
  };
  const flying = Ufo.flying = u => !!u && (u.phase === 'in' || u.phase === 'hover' || u.phase === 'out');

  Ufo.step = (G, dt) => {
    for (const w of G.wrecks) { w.t += dt; if (Math.random() < dt * (w.t < 6 ? 5 : 0.35)) AK.Deep.bubble(w.x + rand(-40, 40), AK.Water.floor - 30, rand(1.2, 3.4)); }
    const u = G.ufo;
    if (G.mobs.length) { for (const m of G.mobs.slice()) mob(G, m, dt); G.mobs = G.mobs.filter(m => !m.dead); }
    if (!u || u.phase === 'gone') return;
    if (u.phase === 'fall') fall(G, u, dt);
    else if (u.phase === 'sink') sink(G, u, dt);
    else if (u.phase !== 'wait') flight(G, u, dt);
    else if (G.state === 'play' && (u.wait -= dt) <= 0) {
      if (G.mobs.length >= CROWD - 1 || G.goal < 6) u.wait = 4; else { arrive(G, u); api.sfx('ufoCome', api.pan(u.x)); } // к концу уровня не прилетает
    }
  };

  // ---------- Рисунок ----------
  const { R } = AK;
  const LX = -0.45, LY = -0.89;
  let ox = 0, oy = 0, oc = 1, os = 0, sc = 1; // местные координаты: центр, поворот, размер
  const at = (x, y, a, s) => { ox = x; oy = y; oc = Math.cos(a) * s; os = Math.sin(a) * s; sc = s; };
  const X = (u, v) => ox + u * oc - v * os, Y = (u, v) => oy + u * os + v * oc;
  const disc = (u, v, r) => R.disc(X(u, v), Y(u, v), r * sc), soft = (u, v, r) => R.soft(X(u, v), Y(u, v), r * sc), ring = (u, v, r, k) => R.ring(X(u, v), Y(u, v), r * sc, k);
  const line = (a, b, c, d, w) => R.line(X(a, b), Y(a, b), X(c, d), Y(c, d), w * sc);
  const tri = (a, b, c, d, e, f) => R.tri(X(a, b), Y(a, b), X(c, d), Y(c, d), X(e, f), Y(e, f));
  const quadG = (a, b, c, d, e, f, g, h) => R.quadG(X(a, b), Y(a, b), X(c, d), Y(c, d), X(e, f), Y(e, f), X(g, h), Y(g, h));
  const pts = v => { const o = new Array(v.length); for (let i = 0; i < v.length; i += 2) { o[i] = X(v[i], v[i + 1]); o[i + 1] = Y(v[i], v[i + 1]); } return o; };
  const oval = (u, v, rx, ry, a0 = 0, a1 = TAU, n = 22) => { const o = []; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); o.push(u + Math.cos(a) * rx, v + Math.sin(a) * ry); } return pts(o); };
  const shade = (v, u, w, k) => R.polyShade(v, X(u, w), Y(u, w), LX, LY, k);

  // Корпус; dead — сбитая: огни погасли, купол треснул, борт в копоти
  function saucer(u, t, dead) {
    const lit = R.gi ? 0.3 : 0, d = dead ? (u.lie ? 0.95 : 0.55) : 0.86;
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
      const k = dead ? (i === 4 && Math.sin(t * 23) * Math.sin(t * 3.1) > 0.45 ? 0.9 : 0.05) : 0.35 + 0.65 * Math.max(0, Math.sin(t * 7 - i * 0.9)) ** 2, c = U.hsl(0.5 + i * 0.06 + t * 0.08, 1, 0.62);
      R.color(0.04, 0.05, 0.1, 1); disc(x, y, 4.2);
      R.color(c[0] * k + 0.06, c[1] * k + 0.06, c[2] * k + 0.08, 1); disc(x, y, 3);
      if (k > 0.3) { R.color(c[0], c[1], c[2], 0.55 * k, 1); soft(x, y, 10); }
    }
    if (dead) { // копоть и пробоина
      R.color(0.02, 0.02, 0.03, 0.55); soft(30, 0, 30); soft(-38, 4, 20);
      R.color(0.02, 0.02, 0.04, 1); R.poly(pts([22, -5, 32, -8, 41, -3, 37, 4, 43, 8, 30, 9, 21, 4, 26, 0]));
      R.color(0.5, 0.56, 0.68, 0.8); line(22, -5, 32, -8, 1.2); line(32, -8, 41, -3, 1.2);
    }
  }
  function beam(u, t) {
    if (u.beam < 0.02) return;
    const y0 = 16, y1 = 150;
    for (const [w, a] of [[1, 0.1], [0.62, 0.12], [0.3, 0.13]]) {
      R.color(0.45, 1, 0.8, a * u.beam, 1); R.color2(0.3, 1, 0.75, 0, 1);
      quadG(-26 * w, y0, 26 * w, y0, 66 * w, y1, -66 * w, y1);
    }
    for (let i = 0; i < 5; i++) {
      const f = (t * 0.9 + i / 5) % 1, y = lerp(y0, y1, f), w = lerp(26, 66, f);
      R.color(0.7, 1, 0.9, 0.5 * u.beam * (1 - f), 1); line(-w, y, w, y, 1.6);
    }
  }
  function shield(u) {
    if (u.shield <= 0) return;
    const a = u.shield, z = 1 + 0.16 * (1 - a);
    for (const [k, w, b] of [[1, 2.4, 0.9], [1.07, 6, 0.3]]) {
      const v = oval(0, -5, 84 * z * k, 44 * z * k, 0, TAU, 28);
      R.color(0.45, 0.92, 1, b * a, 1);
      for (let i = 0; i + 3 < v.length; i += 2) R.line(v[i], v[i + 1], v[i + 2], v[i + 3], w * sc);
    }
    R.color(0.3, 0.8, 1, 0.13 * a, 1); R.poly(oval(0, -5, 84 * z, 44 * z));
    R.color(0.8, 1, 1, 0.8 * a, 1); R.soft(u.x + u.hx, u.y + u.hy, 34 * sc * (1.4 - 0.4 * a));
  }

  // Глазун: глаз на перепончатых крыльях, смотрит на мяч
  const MOB = {
    eye(m, t) {
      const f = Math.sin(m.t * (8 + 6 * m.scare)), c = COL.eye;
      for (const d of [-1, 1]) {
        const e = [d * 34, -17 - 12 * f], a = [d * 62, -10 - 26 * f], b = [d * 53, 13 - 12 * f], g = [d * 35, 17 - 4 * f];
        R.color(c[0] * 0.42, c[1] * 0.35, c[2] * 0.6, 0.96); R.color2(c[0] * 0.9, c[1] * 0.8, c[2], 0.96);
        quadG(b[0], b[1], a[0], a[1], e[0], e[1], e[0], e[1]); quadG(g[0], g[1], b[0], b[1], e[0], e[1], e[0], e[1]);
        quadG(d * 14, 14, g[0], g[1], e[0], e[1], d * 16, -10);
        R.color(0.24, 0.07, 0.33, 1); line(d * 16, -8, e[0], e[1], 4.4); line(e[0], e[1], a[0], a[1], 3); line(e[0], e[1], b[0], b[1], 2); line(e[0], e[1], g[0], g[1], 2);
        tri(e[0] - d * 3, e[1], e[0] + d * 3, e[1] - 1, e[0] + d * 1, e[1] - 9);
      }
      for (const d of [-1, 1]) { R.color(0.95, 0.86, 0.7, 1); tri(d * 8, -23, d * 17, -18, d * 17 + d * 3, -33); }
      R.color(0.3, 0.08, 0.38, 1); disc(0, 0, 27.6);
      R.color(0.5, 0.4, 0.55, 1); R.color2(0.9, 0.87, 0.84, 1); shade(oval(0, 0, 25.5, 25.5, 0, TAU, 26), -7, -9, 0.12);
      for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.5, r1 = 14 + (i % 3) * 2; R.color(0.92, 0.2, 0.3, 0.6); line(Math.cos(a) * 25, Math.sin(a) * 25, Math.cos(a + 0.16) * 20, Math.sin(a + 0.16) * 20, 1.4); line(Math.cos(a + 0.16) * 20, Math.sin(a + 0.16) * 20, Math.cos(a) * r1, Math.sin(a) * r1, 1); }
      const x = m.look[0] * 9, y = m.look[1] * 8, z = 1 - 0.14 * m.scare;
      R.color(0.14, 0.05, 0.2, 1); disc(x, y, 13.6 * z);
      R.color(1, 0.55, 0.1, 1); R.color2(1, 0.93, 0.35, 1); shade(oval(x, y, 12 * z, 12 * z, 0, TAU, 20), x, y + 3, 0.15);
      R.color(0.02, 0.01, 0.04, 1); R.poly(oval(x + m.look[0] * 2, y + m.look[1] * 2, 4.6 - 1.6 * m.scare, 8 * z, 0, TAU, 12));
      R.color(1, 1, 1, 0.95); disc(x - 4.4, y - 5, 3); disc(x + 3.6, y + 4.4, 1.3);
      // веки
      const lid = Math.min(0.97, 0.26 + 0.74 * Math.sin(m.blink * Math.PI) - 0.16 * m.scare), h = -26 + 52 * lid * 0.86;
      R.color(0.42, 0.13, 0.52, 1); R.color2(0.75, 0.3, 0.88, 1);
      const v = [], a0 = Math.asin(clamp(h / 26, -1, 1));
      for (let i = 0; i <= 14; i++) { const a = lerp(Math.PI - a0, TAU + a0, i / 14); v.push(Math.cos(a) * 26.4, Math.sin(a) * 26.4); }
      shade(pts(v), -5, Math.min(h - 3, -17), 0.2);
      R.color(0.18, 0.04, 0.24, 1); { const w = Math.cos(a0) * 26; line(-w, h, w, h, 2.4); }
    },
    // Пушистик: круглый, зубастый, трепыхает крылышками
    fuzz(m, t) {
      const c = COL.fuzz, n = 26, f = Math.sin(m.t * 17) * (0.35 + 0.65 * m.flap) + m.flap * 0.5, sq = 1 + 0.07 * Math.sin(m.t * 5) - 0.1 * m.flap;
      for (const d of [-1, 1]) {
        R.color(0.55, 0.2, 0.05, 1); R.color2(1, 0.82, 0.4, 1);
        for (let i = 0; i < 4; i++) { const a = -0.55 + i * 0.36 - f * 0.75, l = 27 - i * 3; quadG(d * 21, -5 + i * 3, d * 21, 1 + i * 3, d * (22 + Math.cos(a) * l), -2 + i * 3 + Math.sin(a) * l + 0.8, d * (22 + Math.cos(a) * l), -2 + i * 3 + Math.sin(a) * l - 0.4); }
        R.color(0.3, 0.12, 0.04, 1); line(d * 9, 22, d * 10, 31 + 2 * Math.sin(m.t * 6 + d), 3); disc(d * 11.5, 32 + 2 * Math.sin(m.t * 6 + d), 3.4);
      }
      for (const d of [-1, 1]) { R.color(0.96, 0.9, 0.78, 1); tri(d * 7, -23, d * 17, -18, d * 15, -36); R.color(0.75, 0.62, 0.48, 1); line(d * 10, -27, d * 16, -25, 1.4); }
      // мех: три слоя прядей, верхние светлее
      for (let q = 0; q < 3; q++) {
        const z = 1 - q * 0.2, b = 0.5 + q * 0.27;
        R.color(c[0] * b, c[1] * b, c[2] * b, 1);
        for (let i = 0; i < n; i++) {
          const a = (i + q * 0.5) / n * TAU, l = (28.5 + 3 * Math.sin(m.t * 4 + i * 2.4 + q) + 2.5 * m.scare) * z, r0 = 21 * z, w = 0.17;
          tri(Math.cos(a - w) * r0, Math.sin(a - w) * r0 * sq, Math.cos(a + w) * r0, Math.sin(a + w) * r0 * sq, Math.cos(a + 0.06) * l, Math.sin(a + 0.06) * l * sq);
        }
        disc(0, 0, 21.8 * z);
      }
      R.color(1, 0.95, 0.65, 0.35); soft(-6, -8, 17);
      const big = 1 + 0.28 * m.scare, shut = Math.max(0.08, 1 - Math.sin(m.blink * Math.PI));
      for (const d of [-1, 1]) {
        R.color(0.25, 0.09, 0.03, 1); R.poly(oval(d * 7.6, -5, 7.4 * big, 8.4 * big * shut, 0, TAU, 16));
        R.color(1, 1, 0.97, 1); R.poly(oval(d * 7.6, -5, 6.2 * big, 7.2 * big * shut, 0, TAU, 16));
        if (shut > 0.4) { R.color(0.03, 0.02, 0.05, 1); disc(d * 7.6 + m.look[0] * 2.6, -5 + m.look[1] * 3, 3.1 - 0.8 * m.scare); R.color(1, 1, 1, 1); disc(d * 7.6 + m.look[0] * 2.6 - 1, -6.4 + m.look[1] * 3, 1); }
        R.color(0.35, 0.12, 0.03, 1); line(d * 3, -14 - 3 * m.scare + 3 * (1 - m.scare), d * 13, -15 - 4 * m.scare, 2.8);
      }
      if (m.scare > 0.35) { R.color(0.2, 0.03, 0.05, 1); R.poly(oval(0, 10, 4.5 + 2 * m.scare, 5 + 3 * m.scare, 0, TAU, 14)); R.color(0.95, 0.35, 0.4, 1); R.poly(oval(0, 13, 3.2, 2.4, 0, TAU, 10)); }
      else {
        R.color(0.2, 0.03, 0.05, 1); R.poly(pts([-12, 5, -6, 7.5, 0, 8.2, 6, 7.5, 12, 5, 9, 12, 4, 15.5, -4, 15.5, -9, 12]));
        R.color(1, 1, 0.95, 1); for (const d of [-7.4, -2.6, 2.6, 7.4]) { const y = 8.4 - Math.abs(d) * 0.2; tri(d - 2.3, y - 0.8, d + 2.3, y - 0.8, d, y + 4.6); }
      }
    },
    // Жук: твёрдый панцирь в светящихся пятнах; после первого удара одно надкрылье отлетает
    bug(m, t) {
      const c = COL.bug, hurt = m.hp < 2, open = 0.32 + 0.1 * Math.sin(m.t * 3) + 0.2 * m.dash;
      for (const d of [-1, 1]) for (let i = 0; i < 2; i++) { // прозрачные крылья — размытый веер
        for (let q = -1; q <= 1; q++) {
          const a = -0.35 + i * 0.62 + q * 0.2 + 0.18 * Math.sin(m.t * 61 + i);
          R.color(0.6, 0.95, 1, 0.17, 0.4);
          const l = 44 - i * 9, v = [d * 9, -8 + i * 8];
          for (const [u, w] of [[0.35, -0.16], [0.8, -0.2], [1, 0], [0.8, 0.17], [0.35, 0.11]]) v.push(d * (9 + Math.cos(a) * l * u - Math.sin(a) * l * w), -8 + i * 8 + Math.sin(a) * l * u + Math.cos(a) * l * w);
          R.poly(pts(v));
        }
      }
      for (const d of [-1, 1]) for (let i = 0; i < 3; i++) {
        const y = -4 + i * 9, k = 3 * Math.sin(m.t * 5 + i * 1.9 + d);
        R.color(0.04, 0.16, 0.17, 1); line(d * 13, y, d * 25, y + 5 + k, 2.8); line(d * 25, y + 5 + k, d * 29, y + 13 + k, 2.1);
      }
      // голова вверх, жвалы и усики
      R.color(0.03, 0.12, 0.14, 1); disc(0, -20, 12.4);
      R.color(0.08, 0.3, 0.32, 1); R.color2(0.3, 0.75, 0.68, 1); shade(oval(0, -20, 11, 10, 0, TAU, 18), -3, -24, 0.3);
      for (const d of [-1, 1]) {
        const j = 0.25 * Math.sin(m.t * 4);
        R.color(0.95, 0.8, 0.45, 1); line(d * 4.5, -28, d * (9 + j * 4), -35, 3.2); line(d * (9 + j * 4), -35, d * (4 + j * 5), -40, 2.3);
        R.color(0.1, 0.4, 0.4, 1); line(d * 8, -26, d * 18, -33 + 2 * Math.sin(m.t * 5 + d), 1.4); R.color(c[0], c[1], c[2], 1); disc(d * 18, -33 + 2 * Math.sin(m.t * 5 + d), 2);
        R.color(0.02, 0.03, 0.05, 1); disc(d * 6.4, -21, 4.6); R.color(1, 0.35, 0.2, 1); disc(d * 6.4 + m.look[0], -21 + m.look[1], 3.2); R.color(1, 0.95, 0.8, 1); disc(d * 6.4 + m.look[0] - 0.9, -22.2 + m.look[1], 1);
      }
      R.color(0.42, 0.2, 0.06, 1); R.color2(1, 0.62, 0.2, 1); shade(oval(0, 4, 16, 22, 0, TAU, 20), -3, -2, 0.25);
      R.color(0.3, 0.12, 0.03, 0.8); for (let i = 0; i < 4; i++) line(-13 + i, -3 + i * 6, 13 - i, -3 + i * 6, 1.6);
      for (const d of [-1, 1]) {
        if (hurt && d > 0) continue;
        const a = -d * open, ca = Math.cos(a), sa = Math.sin(a), v = [], hx = (x, y) => x * ca - y * sa, hy = (x, y) => -13 + x * sa + y * ca; // раскрыто наружу
        for (const [u, w] of [[0, -13], [9, -12], [17, -5], [20, 5], [17, 17], [9, 25], [1, 27]]) { const x = d * u, y = w + 13; v.push(hx(x, y), hy(x, y)); }
        const o = pts(v);
        R.color(0.02, 0.1, 0.12, 1); for (let i = 0; i < o.length; i += 2) { const j = (i + 2) % o.length; R.line(o[i], o[i + 1], o[j], o[j + 1], 3 * sc); }
        R.color(c[0] * 0.25, c[1] * 0.42, c[2] * 0.5, 1); R.color2(c[0] * 0.8 + 0.2, c[1], c[2] * 0.95, 1); shade(o, d * 9 - 3, 0, 0.35);
        for (const [u, w, r] of [[8, -3, 2.8], [13, 7, 3.4], [7, 15, 2.6]]) { const x = d * u, y = w + 13, e = 0.7 + 0.3 * Math.sin(m.t * 4 + u); const px = hx(x, y), py = hy(x, y); R.color(0.85, 1, 0.4, e, 0.5); disc(px, py, r); R.color(0.7, 1, 0.3, 0.35 * e, 1); soft(px, py, r * 3.4); }
        R.color(1, 1, 1, 0.55); line(hx(d * 4, 5), hy(d * 4, 5), hx(d * 11, 8), hy(d * 11, 8), 1.6);
      }
    },
  };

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
    for (const m of G.mobs) {
      const s = m.s * U.smooth(m.born) * (1 + 0.12 * m.hurt), c = COL[m.type];
      if (s < 0.02) continue;
      R.lit(0);
      if (!R.gi) { R.color(0, 0, 0, 0.3); R.soft(m.x + 12, m.y + 18, 36 * s); }
      R.color(c[0], c[1], c[2], 0.1, 1); R.soft(m.x, m.y, 62 * s);
      at(m.x, m.y, m.tilt, s);
      MOB[m.type](m, t);
      R.lit(0);
      if (m.hurt > 0) { R.color(1, 1, 1, 0.6 * m.hurt, 1); disc(0, 0, 27); }
    }
    if (u && (flying(u) || u.phase === 'fall')) {
      if (!R.gi) { R.color(0, 0, 0, 0.32); R.soft(u.x + 14, u.y + 26, 82 * u.s); }
      at(u.x, u.y, u.ang, u.s);
      if (u.beam) beam(u, t);
      saucer(u, t, u.phase === 'fall');
      if (u.phase === 'fall') { R.color(1, 0.4, 0.1, 0.4 + 0.15 * Math.sin(t * 40), 1); soft(12, 0, 60); }
      shield(u);
    }
    R.lit(0);
  };
  // Свет от тарелки и монстров (draw.js giScene)
  Ufo.gi = t => {
    const G = AK.G, u = G.ufo;
    for (const m of G.mobs) { const c = COL[m.type], e = 0.22 * m.born + 0.9 * m.hurt; R.color(c[0] * e, c[1] * e, c[2] * e, 1); R.disc(m.x, m.y, 22 * m.s * m.born); }
    if (!u || !(flying(u) || u.phase === 'fall')) return;
    at(u.x, u.y, u.ang, u.s);
    if (u.phase === 'fall') { R.color(7, 2.6, 0.6, 1); disc(8, 0, 22); return; }
    const e = 0.4 + 0.7 * u.shield + 0.45 * u.beam;
    R.color(0.35 * e, 0.95 * e, 0.95 * e, 1); R.poly(oval(0, 5, 68, 10, 0, TAU, 14));
  };
})(window.AK);
