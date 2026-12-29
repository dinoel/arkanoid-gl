'use strict';
// «Последний танец»: бальный зал затонувшего лайнера, под потолком зеркальный шар, а в шаре — чёрная дыра. Рисунок — disco-draw.js
// и disco-gl.js, зал — tools/disco.
//
// Шар — поясá плоских зеркал. Он висит в плоскости поля и крутится вокруг вертикальной оси, поэтому мяч бьёт по его краю: в какое
// зеркало — решают высота и поворот. Поворот известен наперёд, и прицел показывает настоящее зеркало. Удар раскалывает его и
// соседей, второй — выбивает. В дыру мяч влетает, огибает сингулярность и вылетает с другой стороны горячим.
// Чем больше дыр, тем сильнее шар тянет к себе всё вокруг. События — по одному, между ними тишина (GAP):
//   вдох — гул, и LONG с тянет изо всех сил; влетит в это время мяч в дыру — она поперхнётся и потеряет целый пояс;
//   темнота — прожекторы гаснут, светит только мяч, и зайчики по стенам бегут от него;
//   гости — двое за игру, добрый и вредный (disco-guests.js).
// Мало зеркал — скорлупа рушится внутрь, и вокруг дыры закручивается кольцо из осколков. В кольце просвет: трижды попасть через
// него в середину. Каждый раз кольцо горячее, а просвет ýже. Потом — темнота и свет.
(function (AK) {
  const { U, P } = AK, { clamp, TAU, smooth, lerp } = U;
  const X = 360, Y = 330, R = 150;                 // шар, px поля
  const BELTS = 13, ROUND = 26;                    // поясов и зеркал в самом широком
  const KEEP = 0.42;                               // осталось меньше — скорлупа рушится
  const SPIN = 0.2256;                             // рад/с: зеркало на своё место — за две доли вальса
  const KICK = 0.16, KICK_MAX = 0.75, CALM = 3.2;  // насколько удар подкручивает и за сколько это проходит
  const GAP = 25, FIRST = 22;                      // тишина между событиями; от первой дыры до первого вдоха
  const WARN = 1.7, LONG = 3.2, FADE = 0.8;        // вдох: гул, тяга, выдох
  const DARK = 12;                                 // темнота, с
  const FALL = 3;                                  // скорлупа рушится
  const RING = 118, CORE = 3, GAPS = [0.66, 0.9, 1.2], TURN = [0.95, -0.72, 0.5]; // кольцо: радиус, попаданий; просвет (рад) и его ход — сколько попаданий осталось
  const FAR = 455;                                 // дальше от середины не тянет: у ракетки мяч летит прямо
  const THROUGH = 0.62, DRINK = 0.85;              // сколько мяч внутри: пролетая шар, падая в дыру

  const ROWS = [], PLATES = [];
  for (let b = 0; b < BELTS; b++) {
    const lat = Math.PI / 2 - (b + 0.5) / BELTS * Math.PI, n = Math.max(5, Math.round(ROUND * Math.cos(lat)));
    ROWS.push({ b, lat, n, at: PLATES.length });
    for (let i = 0; i < n; i++) PLATES.push({ id: PLATES.length, b, i, lat, lon: (i + 0.5) / n * TAU, near: [] });
  }
  const N = PLATES.length, wrap = a => a - TAU * Math.floor(a / TAU), diff = a => a - TAU * Math.round(a / TAU);
  const cell = (b, lon) => { const q = ROWS[b]; return q.at + Math.floor(wrap(lon) / TAU * q.n) % q.n; };
  for (const p of PLATES) {
    const q = ROWS[p.b];
    p.near.push(q.at + (p.i + 1) % q.n, q.at + (p.i + q.n - 1) % q.n);
    for (const b of [p.b - 1, p.b + 1]) if (ROWS[b]) p.near.push(cell(b, p.lon));
  }

  let api = null, seed = 1;
  const guest = () => D.Guests;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  rnd.range = (a, b) => a + (b - a) * rnd();
  rnd.pick = a => a[Math.floor(rnd() * a.length)];

  const D = AK.Disco = { X, Y, R, N, BELTS, ROUND, ROWS, PLATES, RING, CORE, FALL, WARN, LONG, FADE, DARK, THROUGH, DRINK, GAP, cell, from: null };
  D.init = a => { api = a; D.kit = { api, rnd, tell, crack, out }; };                 // kit — для гостей (disco-guests.js)

  D.start = G => {
    seed = ((G.seed || 1) * 7919 + 17) % 2147483646 + 1;
    for (let i = 0; i < 5; i++) rnd();
    const g = G.disco = {
      hp: new Uint8Array(N).fill(2),
      hot: new Float32Array(N),                    // только что ударили, 0…1
      gone: new Float32Array(N),                   // выбито: 0 — цело … 1 — дыра
      gold: rnd.pick(PLATES.filter(p => p.b > 3 && p.b < 10)).id, got: false, lost: false, // золотое зеркальце — звезда
      t: 0, phi: rnd() * TAU, kick: 0, left: N,
      stage: 'hush', at: 0,                        // hush — темно и тихо, dance, fall, ring; at — сколько длится
      lit: 0, out: 0, pull: 0, breath: 0, shake: 0, // горят ли прожекторы; темнота; тяга у шара, px/с²; вдох 0…1
      now: null, next: 1e9, plan: [], told: {}, queue: [], home: [],
      inside: [], fly: [], core: CORE, heat: 0, gap: Math.PI / 2, gapw: GAPS[CORE - 1], turn: TURN[CORE - 1], glow: 0, jet: 0, ping: 0, pinga: 0,
      wake: null, again: false, saved: 0,
    };
    const [one, two] = guest().pick(rnd);
    g.plan = [one, 'breath', two, 'dark', 'breath', 'dark', 'breath'];
    if (!G.demo && D.from) resume(G, D.from);
  };

  // ---------- Где что ----------
  // Куда повернётся шар через t с
  D.phi = (g, t = 0) => g.phi + (g.stage === 'hush' ? 0 : SPIN * t + g.kick * CALM * (1 - Math.exp(-t / CALM)) + guest().twist(g, t));
  // Какое зеркало окажется на краю шара там, куда из середины смотрит (nx, ny), через t с
  D.rim = (g, nx, ny, t = 0) => {
    const lat = Math.asin(clamp(-ny, -1, 1)), b = clamp(Math.floor((Math.PI / 2 - lat) / Math.PI * BELTS), 0, BELTS - 1);
    return cell(b, (nx < 0 ? -Math.PI / 2 : Math.PI / 2) - D.phi(g, t));
  };
  // Точка шара над зеркалом p: x, y — px поля, z — к зрителю
  D.spot = (g, p, r = R) => { const a = p.lon + g.phi, c = Math.cos(p.lat); return [X + r * c * Math.sin(a), Y - r * Math.sin(p.lat), r * c * Math.cos(a)]; };
  // Радиус того, обо что бьётся мяч: шар, рушащаяся скорлупа, кольцо
  D.size = g => (g.stage === 'ring' ? RING : g.stage === 'fall' ? U.lerp(R, RING, U.smooth(clamp(g.at / (FALL * 0.6), 0, 1))) : R);
  D.gapAt = (g, t) => g.gap + g.turn * t;
  const inGap = (g, a, t, r) => Math.abs(diff(a - D.gapAt(g, t))) < g.gapw / 2 - 0.6 * r / RING;

  D.left = G => { const g = G.disco; return g.wake || g.core <= 0 ? 0 : g.stage === 'ring' || g.stage === 'fall' ? g.core : Math.max(1, g.left - Math.floor(N * KEEP)) + CORE; };
  // Сколько сделано, 0…1
  D.done = G => {
    const g = G.disco;
    if (g.wake || g.core <= 0) return 1;
    if (g.stage === 'ring' || g.stage === 'fall') return 0.7 + 0.1 * (CORE - g.core);
    let n = 0;
    for (let i = 0; i < N; i++) n += g.hp[i];
    return Math.min(0.69, 0.7 * (2 * N - n) / (2 * N - 2 * N * KEEP * 0.75));
  };
  D.gem = G => G.disco.got;
  // Музыка полнеет, чем меньше зеркал
  const stage = g => (g.stage === 'ring' || g.stage === 'fall' ? 4 : g.left > N * 0.82 ? 1 : g.left > N * 0.6 ? 2 : 3);
  D.tune = G => { const g = G.disco; g.music = stage(g); if (G.demo) return; if (g.stage === 'hush') AK.A.still('disco'); else AK.A.scene('disco', { stage: g.music }); };

  // ---------- Тяга ----------
  // Сила у края шара через t с: ровная — от числа дыр, и вдох
  const surge = t => (t < WARN ? 0.12 * U.smooth(t / WARN) : t < WARN + LONG ? U.lerp(0.12, 1, U.smooth(clamp((t - WARN) / 0.7, 0, 1))) : t < WARN + LONG + FADE ? 1 - U.smooth((t - WARN - LONG) / FADE) : 0);
  function pull(g, t) {
    if (g.wake || g.stage === 'hush') return 0;
    const q = g.now?.kind === 'breath' && !g.now.choke ? surge(g.now.t + t) : 0;
    if (g.stage === 'ring') return 620 + 60 * (CORE - g.core);
    if (g.stage === 'fall') return 900;
    return 330 * Math.min(1, (N - g.left) / (N * (1 - KEEP))) + 1050 * q;
  }
  D.pullAt = pull;
  D.bends = G => pull(G.disco, 0) > 8 || G.disco.now?.kind === 'breath';
  // Повернуть скорость b за h с (ahead — через сколько с это будет: прицел смотрит вперёд); true — повернул
  D.turn = (G, b, h, ahead = 0) => {
    const g = G.disco, dx = X - b.x, dy = Y - b.y, r = Math.hypot(dx, dy);
    if (r >= FAR || r < 30) return false;
    const e = 1 - (r / FAR) ** 2, a = pull(g, ahead) * (R / Math.max(r, R * 0.8)) ** 2 * e, v = Math.hypot(b.vx, b.vy) || 1;
    const w = a * (b.vx * dy - b.vy * dx) / (r * v * v) * h;
    if (Math.abs(w) < 1e-7) return false;
    const c = Math.cos(w), s = Math.sin(w), { vx, vy } = b;
    b.vx = vx * c - vy * s; b.vy = vx * s + vy * c;
    return true;
  };
  // Через сколько px луч войдёт туда, где тянет
  D.reach = (G, x, y, dx, dy, step) => {
    const ax = X - x, ay = Y - y;
    if (ax * ax + ay * ay < FAR * FAR) return step;
    const m = ax * dx + ay * dy, o = ax * dy - ay * dx, q = FAR * FAR - o * o;
    return m <= 0 || q <= 0 ? Infinity : Math.max(step, m - Math.sqrt(q));
  };
  D.lively = G => G.disco.stage !== 'hush';
  // Луч прицела: где он встретит шар или кольцо. from — сколько уже пролетел, max — дальше не смотреть. null — не встретит; D.met — на каком px
  D.meet = (G, x, y, r, dx, dy, from, max, v) => {
    const g = G.disco;
    if (g.wake) return null;
    const ax = X - x, ay = Y - y, m = ax * dx + ay * dy, o = ax * dy - ay * dx, at = q => (Math.abs(o) >= q || m <= 0 ? Infinity : Math.max(0, m - Math.sqrt(q * q - o * o)));
    const d = at(D.size(g) + r), h = guest().meet(g, x, y, r, dx, dy, from, max, v);
    if (h < max && h <= from + d) { D.met = h; return { kind: 'guest' }; }
    if (from + d >= max) return null;
    const px = x + d * dx - X, py = y + d * dy - Y, l = Math.hypot(px, py), t = (from + d) / v;
    D.met = from + d;
    if (g.stage === 'ring') return inGap(g, Math.atan2(py, px), t, r) ? { kind: 'core' } : { kind: 'ringside' };
    const i = D.rim(g, px / l, py / l, t);
    return { kind: g.hp[i] || g.home.some(q => q.i === i && guest().lands(q) < t) ? 'mirrorlet' : 'hole', i };
  };

  // ---------- Удары ----------
  function tell(G, key, title, text) { const g = G.disco; if (g.told[key] || G.demo) return; g.told[key] = 1; api.banner(title, text); }
  const col = i => (i === undefined ? [0.8, 0.9, 1] : [0.86, 0.93, 1]);
  // Осколки зеркала p. suck — их уносит внутрь
  function shards(G, p, n, suck, vx = 0, vy = 0) {
    const g = G.disco, [x, y, z] = D.spot(g, p);
    for (let k = 0; k < n && g.fly.length < 90; k++) {
      const a = rnd() * TAU, s = rnd.range(30, 150);
      g.fly.push({ x: x + rnd.range(-12, 12), y: y + rnd.range(-12, 12), z, vx: vx * 0.2 + (x - X) / R * 110 + Math.cos(a) * s, vy: vy * 0.2 + (y - Y) / R * 70 + Math.sin(a) * s - 90, w: rnd.range(-7, 7), wa: rnd() * TAU, a: rnd() * TAU, s: rnd.range(5, 11), form: rnd(), t: 0, max: suck ? 1.5 : 4.5, suck, wet: false, gold: p.id === g.gold });
    }
  }
  function crack(G, i, hard) {
    const g = G.disco;
    if (g.hp[i] !== 2) return;
    g.hp[i] = 1; g.hot[i] = Math.max(g.hot[i], hard ? 1 : 0.55);
    G.score += 10;
  }
  // Зеркало выбито. how: 'hit' — мячом, 'suck' — затянуло внутрь, 'belt' — дыра поперхнулась
  function out(G, i, how, b) {
    const g = G.disco, p = PLATES[i];
    if (!g.hp[i]) return;
    g.hp[i] = 0; g.left--; g.hot[i] = 1;
    G.score += how === 'hit' ? 50 : 30;
    const [x, y] = D.spot(g, p);
    shards(G, p, how === 'hit' ? 6 : 4, how === 'suck', b?.vx, b?.vy);
    if (how !== 'suck') api.sparks(x, y, how === 'hit' ? 10 : 4, i === g.gold ? [1, 0.8, 0.35] : col(i), 260);
    if (i === g.gold && !g.got) {
      if (how === 'suck') { g.lost = true; if (!G.demo) api.banner(AK.T('THE GOLD MIRROR IS GONE'), AK.T('One star is lost: the singularity took it')); }
      else { g.got = true; api.sfx('gold', api.pan(x), 4); api.popup(x, 1000, 1, [1, 0.8, 0.35], y); G.score += 1000; if (!G.demo) api.banner(AK.T('★ GOLD MIRROR'), AK.T('Finish the level to keep the star')); }
    }
    if (g.next === 1e9 && !g.now) { // первая дыра
      g.next = g.t + (guest().first ? 4 : FIRST); g.shake = 1;
      api.sfx('stumble', api.pan(x));
      tell(G, 'hole', AK.T('THERE IS SOMETHING INSIDE'), AK.T('A ball that flies into a hole comes out hot'));
    }
  }
  function strike(G, i, b) {
    const g = G.disco, p = PLATES[i], [x, y] = [b.x, b.y], hot = b.nova > 0;
    g.kick = clamp(g.kick + KICK, 0, KICK_MAX);
    g.shake = Math.min(1, g.shake + 0.35);
    if (g.stage === 'hush') { awaken(G); }
    api.sparks(x, y, 7, [0.85, 0.95, 1], 300);
    if (hot) { b.nova = 0; g.hp[i] = Math.min(g.hp[i], 1); api.sparks(x, y, 18, [1, 0.8, 0.5], 420); for (const j of p.near) { crack(G, j, true); if (rnd() < 0.5) g.hp[j] === 1 && out(G, j, 'hit', b); } }
    if (g.hp[i] === 2) { crack(G, i, true); api.sfx('mirror', api.pan(x), 0); }
    else { out(G, i, 'hit', b); api.sfx('mirror', api.pan(x), 1); }
    // трещины бегут к соседям: по одному удару на зеркало было бы скучно
    for (const j of p.near) if (rnd() < 0.62) crack(G, j);
  }
  // Первый удар: зал просыпается
  function awaken(G) {
    const g = G.disco;
    g.stage = 'dance'; g.at = 0; g.flash = 1;
    api.sfx('lightsOn', 0);
    api.shake(3);
    D.tune(G);
    tell(G, 'wake', AK.T('LAST DANCE'), AK.T('Break the mirrors: each one throws its own light on the walls'));
  }

  // ---------- Мяч ----------
  D.ball = (G, b) => {
    const g = G.disco;
    if (b.stuck || b.grip || g.wake) return false;
    if (guest().ball(G, b)) return true;
    const dx = b.x - X, dy = b.y - Y, r = Math.hypot(dx, dy) || 1, q = D.size(g) + b.r;
    if (r >= q) return false;
    const nx = dx / r, ny = dy / r;
    if (b.vx * nx + b.vy * ny >= 0) { b.x = X + nx * q; b.y = Y + ny * q; return false; } // и так улетает
    if (g.stage === 'ring') {
      if (inGap(g, Math.atan2(dy, dx), 0, b.r)) { swallow(G, b, true); return true; }
      bounce(G, b, nx, ny, q);
      g.ping = 1; g.pinga = Math.atan2(dy, dx); g.shake = Math.min(1, g.shake + 0.3);
      api.sparks(b.x - nx * b.r, b.y - ny * b.r, 14, [1, 0.75, 0.45], 380); api.sfx('mirror', api.pan(b.x), 0);
      return true;
    }
    const i = D.rim(g, nx, ny);
    if (g.stage === 'dance' && !g.hp[i]) { swallow(G, b, false); return true; }
    bounce(G, b, nx, ny, q);
    if (g.stage !== 'fall') strike(G, i, b);
    return true;
  };
  function bounce(G, b, nx, ny, q) {
    b.x = X + nx * q; b.y = Y + ny * q;
    P.resolve(b, b.r, nx, ny, 0, 0, 0.97, 0.2, 0.4);
    b.precise = false;
  }
  // Мяч влетел внутрь
  function swallow(G, b, core) {
    const g = G.disco, a0 = Math.atan2(b.y - Y, b.x - X), v = Math.atan2(b.vy, b.vx), s = Math.sign(Math.sin(v - a0 - Math.PI)) || 1; // с какой стороны огибает
    const at = { x: b.x, y: b.y, hide: true };
    b.precise = false; b.nova = 0;
    api.grab(b, at);
    const q = { b, at, core, t: 0, T: core ? DRINK : THROUGH, a0, s, a1: a0 + (core ? s * TAU * 1.1 : Math.PI + s * 0.42), r0: D.size(g) };
    g.inside.push(q);
    if (core) { api.sfx('gulp', 0); g.jet = 0.2; if (g.core === 1) api.finale(); return; }
    api.sfx('gulp', api.pan(b.x));
    if (g.now?.kind === 'breath' && !g.now.choke && g.now.t > WARN * 0.6 && g.now.t < WARN + LONG) choke(G, a0);
  }
  // Поперхнулась: из шара вылетает целый пояс
  function choke(G, a) {
    const g = G.disco, lat = Math.asin(clamp(-Math.sin(a), -1, 1));
    let b = clamp(Math.floor((Math.PI / 2 - lat) / Math.PI * BELTS), 1, BELTS - 2);
    // пояс, где ещё есть что терять
    const full = i => { let n = 0; for (let k = 0; k < ROWS[i].n; k++) n += g.hp[ROWS[i].at + k] > 0; return n; };
    b = [0, -1, 1, -2, 2, -3, 3].map(d => b + d).filter(i => i > 0 && i < BELTS - 1).sort((p, q) => full(q) - full(p) || Math.abs(p - b) - Math.abs(q - b))[0];
    g.now.choke = true; g.now.t = WARN + LONG;
    for (let k = 0; k < ROWS[b].n; k++) g.queue.push({ i: ROWS[b].at + k, t: 0.25 + 0.75 * k / ROWS[b].n, how: 'belt' });
    G.score += 1500; api.popup(X, 1500, 1, [0.8, 0.95, 1], Y);
    api.sfx('choke', 0); api.shake(9); api.wave(X, Y, 300, true); g.shake = 1;
    if (!G.demo) api.banner(AK.T('THE HOLE CHOKED!'), AK.T('A whole belt of mirrors is torn off'));
  }
  function travel(G, dt) {
    const g = G.disco;
    for (const q of g.inside) {
      q.t += dt;
      const u = Math.min(1, q.t / q.T), a = q.a0 + (q.a1 - q.a0) * (q.core ? u ** 1.6 : U.smooth(u)), r = q.core ? q.r0 * (1 - u) ** 0.7 : q.r0 * (0.3 + 0.7 * (2 * u - 1) ** 2);
      q.at.x = q.b.x = X + r * Math.cos(a); q.at.y = q.b.y = Y + r * Math.sin(a);
      if (u < 1) continue;
      q.over = true;
      if (q.core) hitCore(G, q); else exit(G, q);
    }
    if (g.inside.some(q => q.over)) g.inside = g.inside.filter(q => !q.over);
  }
  function leave(G, q, a, tilt) {
    const v = api.speed(), r = D.size(G.disco) + q.b.r + 1, d = a + tilt;
    q.b.x = q.at.x = X + r * Math.cos(a); q.b.y = q.at.y = Y + r * Math.sin(a);
    api.toss(q.b, v * Math.cos(d), v * Math.sin(d));
  }
  // …и вылетел с другой стороны, выбив изнутри то, что там висело
  function exit(G, q) {
    const g = G.disco, i = D.rim(g, Math.cos(q.a1), Math.sin(q.a1));
    leave(G, q, q.a1, q.s * 0.25);
    if (g.stage === 'dance') { if (g.hp[i]) out(G, i, 'hit', q.b); for (const j of PLATES[i].near) crack(G, j); }
    q.b.nova = 1;
    api.sparks(q.b.x, q.b.y, 22, [1, 0.85, 0.6], 460);
    api.sfx('sling', api.pan(q.b.x));
  }
  // Мяч долетел до самой дыры
  function hitCore(G, q) {
    const g = G.disco;
    g.core--; g.jet = 1; g.shake = 1; g.heat = (CORE - g.core) / CORE;
    G.score += 2000; api.popup(X, 2000, CORE - g.core, [1, 0.8, 0.5], Y);
    api.wave(X, Y, 420, true); api.shake(12);
    if (g.core <= 0) { q.over = true; g.pearl = q.b; q.b.grip = q.at; q.at.x = X; q.at.y = Y; return; } // из этого мяча выйдет жемчужина
    api.sfx('coreHit', 0, CORE - g.core);
    leave(G, q, Math.PI / 2 + rnd.range(-0.5, 0.5), 0);
    if (!G.demo) api.banner(AK.T('INTO THE DARK {0}/{1}', CORE - g.core, CORE), AK.T('The ring is hotter and the gap is narrower'));
  }

  // ---------- События ----------
  function breathe(G, e, dt) {
    const g = G.disco, was = e.t;
    e.t += dt;
    if (was === 0) { api.sfx('inhale', 0); if (!G.demo) { AK.A.drag(3, WARN); e.slow = true; } tell(G, 'breath', AK.T('IT BREATHES IN'), AK.T('Send the ball into a hole now — it will choke')); }
    if (!e.choke && e.t > WARN && e.t < WARN + LONG) {
      // второй вдох сильнее: треснувшие зеркала срывает
      e.rip = (e.rip || 0) + dt * (e.n > 1 ? 5.5 : 0.9);
      while (e.rip > 1) {
        e.rip--;
        const list = PLATES.filter(p => g.hp[p.id] === 1 && p.id !== g.gold);
        if (list.length) { const p = rnd.pick(list); out(G, p.id, 'suck'); if (rnd() < 0.5) api.sfx('mirror', api.pan(D.spot(g, p)[0]), 2); }
      }
    }
    if (e.slow && e.t >= WARN + LONG) { e.slow = false; AK.A.drag(0, FADE); }
    if (e.t >= WARN + LONG + FADE) { g.now = null; g.next = g.t + GAP; if (!e.choke) api.sfx('exhale', 0); }
  }
  function blackout(G, e, dt) {
    const g = G.disco, was = e.t;
    e.t += dt;
    if (was === 0) { api.sfx('powerCut', 0); if (!G.demo) { AK.A.muffle(0.5); AK.A.drag(7, 1.3); } tell(G, 'dark', AK.T('THE LIGHTS ARE OUT'), AK.T('Now the ball is the only lamp')); }
    if (e.t >= DARK) { g.now = null; g.next = g.t + GAP; g.flash = 0.7; api.sfx('lightsOn', 0); if (!G.demo) { AK.A.muffle(0); AK.A.drag(0, 1.1); } }
  }
  function events(G, dt) {
    const g = G.disco, e = g.now;
    if (e) { if (guest().is(e.kind)) guest().step(G, e, dt); else (e.kind === 'breath' ? breathe : blackout)(G, e, dt); return; }
    if (g.stage !== 'dance' || G.state !== 'play') return;
    if (g.left <= N * KEEP && g.next - g.t < GAP - 4 && !g.inside.length && !g.queue.length && !g.home.length) { collapse(G); return; }
    if (g.t < g.next || g.inside.length || g.left <= N * KEEP) return;
    const kind = g.plan.shift() || 'breath';
    if (kind === 'breath') g.breaths = (g.breaths || 0) + 1;
    g.now = { kind, t: 0, n: g.breaths };
  }
  // Скорлупа рушится внутрь
  function collapse(G) {
    const g = G.disco;
    g.stage = 'fall'; g.at = 0; g.ruin = g.hp.slice(); g.shake = 1;
    if (!g.got) g.lost = true;
    api.sfx('collapse', 0); api.shake(8);
    D.tune(G);
    tell(G, 'fall', AK.T('THE SHELL FALLS IN'), AK.T('Three times into the middle, through the gap in the ring'));
  }

  // ---------- Шаг ----------
  D.step = (G, dt) => {
    const g = G.disco;
    g.t += dt; g.at += dt;
    if (g.again && G.focus) { G.focus.clean = false; g.again = false; }
    if (g.stage !== 'hush') { g.kick *= Math.exp(-dt / CALM); g.phi += (SPIN + g.kick) * dt; }
    g.lit += ((g.stage === 'hush' ? 0 : 1) - g.lit) * (1 - Math.exp(-dt * 3.5));
    g.flash = Math.max(0, (g.flash || 0) - dt * 1.4);
    g.shake = Math.max(0, g.shake - dt * 1.8);
    g.ping = Math.max(0, g.ping - dt * 2.4);
    g.jet = Math.max(0, g.jet - dt * 0.9);
    for (let i = 0; i < N; i++) {
      if (g.hot[i] > 0) g.hot[i] = Math.max(0, g.hot[i] - dt * 2.2);
      if (!g.hp[i] && g.gone[i] < 1) g.gone[i] = Math.min(1, g.gone[i] + dt * 5);
    }
    for (const q of g.queue) if ((q.t -= dt) <= 0) { out(G, q.i, q.how); q.over = true; if (rnd() < 0.4) api.sfx('mirror', 0, 1); }
    if (g.queue.length) g.queue = g.queue.filter(q => !q.over);
    if (g.wake) waking(G, dt); else { travel(G, dt); events(G, dt); guest().after(G, dt); }
    if (g.stage === 'fall' && g.at >= FALL) { g.stage = 'ring'; g.at = 0; }
    if (g.stage === 'ring') g.gap = wrap(g.gap + g.turn * dt);
    const k = CORE - g.core, want = GAPS[clamp(g.core - 1, 0, 2)], way = TURN[clamp(g.core - 1, 0, 2)], f = 1 - Math.exp(-dt * 1.6);
    g.gapw += (want - g.gapw) * f; g.turn += (way - g.turn) * f; g.glow += (k / CORE - g.glow) * f;
    g.out += ((g.now?.kind === 'dark' && g.now.t < DARK ? 1 : 0) - g.out) * (1 - Math.exp(-dt * 5));
    g.breath = g.now?.kind === 'breath' ? (g.now.choke ? g.breath * Math.exp(-dt * 6) : surge(g.now.t)) : g.breath * Math.exp(-dt * 6);
    g.pull = pull(g, 0);
    // во время вдоха тянет и ракетку
    if (g.breath > 0.2 && G.state === 'play') { const p = G.paddle; p.vx += clamp((X - p.x) * 6, -700, 700) * g.breath * dt; }
    if (!G.demo && g.stage !== 'hush' && !g.wake && stage(g) !== g.music) D.tune(G);
    for (const b of G.balls) if (b.nova > 0 && !b.grip) b.nova = Math.max(0.01, b.nova - dt * 0.12);
    flying(G, dt);
  };
  function flying(G, dt) {
    const g = G.disco;
    for (const c of g.fly) {
      c.t += dt; c.a += c.w * dt; c.wa += c.w * 0.7 * dt;
      const dx = X - c.x, dy = Y - c.y, r = Math.hypot(dx, dy) || 1;
      if (c.suck) { // по спирали внутрь
        const v = 170 + 380 * c.t, k = 1 - Math.exp(-dt * 6);
        c.vx += ((dx / r * 0.8 - dy / r * 0.75) * v - c.vx) * k; c.vy += ((dy / r * 0.8 + dx / r * 0.75) * v - c.vy) * k; c.z *= Math.exp(-dt * 3);
        if (r < 34) c.t = c.max;
      } else {
        const a = g.pull * 0.8 * (R / Math.max(r, R)) ** 2;
        c.vy += (c.wet ? 60 : 620) * dt + dy / r * a * dt; c.vx += dx / r * a * dt;
        if (c.wet) { const k = Math.exp(-dt * 3); c.vx *= k; c.vy *= k; c.w *= Math.exp(-dt); }
        else if (c.y > G.surfAt(clamp(c.x, G.L, G.R))) { c.wet = true; c.vy *= 0.35; c.max = c.t + 2.6; if (AK.Water.on) AK.Water.splash(c.x, c.y, 0.3, 8); }
      }
      c.x += c.vx * dt; c.y += c.vy * dt;
      if (c.x < G.L + 4 || c.x > G.R - 4) { c.x = clamp(c.x, G.L + 4, G.R - 4); c.vx *= -0.4; }
      if (c.y > G.H + AK.Deep.depth) c.t = c.max;
    }
    if (g.fly.some(c => c.t >= c.max)) g.fly = g.fly.filter(c => c.t < c.max);
  }

  // ---------- Финал ----------
  // Музыка садится, свет стягивается в точку, тишина — и всё летит обратно: зеркала, цвета, за окнами светает. T — вехи, с
  // black — гаснет, burst — вспышка: дыра сжалась в жемчужину; name — она висит перед шаром, и сказано, что это; sink — опускается; land — легла на ракетку
  const T = D.T = { black: 1.5, burst: 2.6, name: 3.4, sink: 5.3, land: 7.3, end: 10.6 }, PEARL = D.PEARL = { r: 44, small: 20 };
  D.wake = G => {
    const g = G.disco;
    g.now = null; g.queue.length = 0; g.inside.length = 0; g.home.length = 0;
    if (!g.ruin) g.ruin = g.hp.slice();
    g.wake = { t: 0 };
    for (const b of G.balls) { b.grip = { x: X, y: Y, hide: true }; b.nova = 0; }
    api.sfx('sink', 0);
    return T.end;
  };
  function waking(G, dt) {
    const g = G.disco, w = g.wake, was = w.t, past = x => was < x && w.t >= x;
    w.t += dt;
    if (past(T.burst)) {
      api.sfx('bloom', 0); api.wave(X, Y, 560, true); api.shake(10); g.flash = 1;
      g.hp.fill(2); g.gone.fill(0); g.left = N; g.kick = KICK_MAX;
      w.pearl = { x: X, y: Y, r: 0, a: 0, held: 0 };
    }
    if (past(T.name)) { api.sfx('gold', 0, 9); if (!G.demo) api.banner(AK.T('THE BLACK PEARL'), AK.T('It is all that is left of the black hole')); }
    // дыра сжалась в чёрную жемчужину: сначала висит перед шаром, потом плавно опускается на ракетку
    const p = G.paddle, q = w.pearl;
    if (!q) return;
    const grow = smooth(clamp((w.t - T.burst - 0.15) / 0.8, 0, 1)), u = clamp((w.t - T.sink) / (T.land - T.sink), 0, 1), low = u * u * (1.6 - 0.6 * u);
    q.r = lerp(PEARL.r, PEARL.small, smooth(u)) * grow; q.a += dt * (0.5 + 1.6 * Math.sin(Math.PI * u));
    const on = p.y - p.r - PEARL.small + 1;
    if (q.held) { q.held += dt; q.x = p.x; q.y = on; return; }
    q.x = lerp(X, p.x, smooth(u)) + 16 * Math.sin(u * TAU) * (1 - u); q.y = lerp(Y + 5 * Math.sin((w.t - T.burst) * 1.7), on, low);
    if (u >= 1) { q.held = dt; api.sfx('gold', api.pan(p.x), 7); api.sparks(q.x, q.y + q.r, 30, [0.7, 0.85, 1], 340); api.wave(q.x, q.y, 200, false); p.flash = 1; }
  }

  // ---------- Продолжить с тем же шаром ----------
  D.save = G => {
    const g = G.disco;
    if (g.wake || g.stage === 'hush') return null;
    return { hp: [...g.hp].join(''), gold: g.gold, got: g.got ? 1 : 0, lost: g.lost ? 1 : 0, core: g.stage === 'ring' || g.stage === 'fall' ? g.core : 0, plan: [...(guest().is(g.now?.kind) && !g.now.hit ? [g.now.kind] : []), ...g.plan].join(' '), breaths: g.breaths || 0, score: G.score, done: +D.done(G).toFixed(3) };
  };
  D.valid = o => !!o && typeof o.hp === 'string' && o.hp.length === N && /^[012]+$/.test(o.hp) && PLATES[o.gold] !== undefined && o.done > 0 && o.done < 1 && o.core >= 0 && o.core <= CORE;
  function resume(G, o) {
    const g = G.disco;
    for (let i = 0; i < N; i++) { g.hp[i] = Number(o.hp[i]); if (!g.hp[i]) { g.gone[i] = 1; g.left--; } }
    g.gold = o.gold; g.got = !!o.got; g.lost = !!o.lost; g.breaths = Number(o.breaths) || 0;
    // что ещё впереди; раньше вместо списка хранилось, сколько событий осталось
    g.plan = typeof o.plan === 'string' ? o.plan.split(' ').filter(k => k === 'breath' || k === 'dark' || guest().is(k)) : g.plan.slice(g.plan.length - clamp(Number(o.plan) || 0, 0, g.plan.length));
    if (g.left < N) g.next = GAP * 0.6;
    Object.assign(g.told, { wake: 1, hole: 1 });
    if (o.core) { g.stage = 'ring'; g.core = o.core; g.ruin = g.hp.slice(); g.heat = g.glow = (CORE - g.core) / CORE; g.gapw = GAPS[g.core - 1]; g.turn = TURN[g.core - 1]; g.told.fall = 1; }
    else g.stage = 'dance';
    g.lit = 1; g.again = true; g.saved = o.done;
    G.score = Math.max(0, Number(o.score) || 0);
  }
})(window.AK);
