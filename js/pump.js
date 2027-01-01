'use strict';
// Водомёт — зачем поднимается вода. Осколки, упавшие в море, поднимают его, и дойдёт оно до иллюминаторов на стенах (MARK) — можно
// бить: по двойному тапу турбины пьют море (drink), две струи сходятся в столб (jet). Столб бьёт туда, где ракетка: её
// можно вести, и он гнётся за ней, как струя из шланга. Он сбивает кирпич за кирпичом, сносит треснувшие рядом, глотает
// снаряды, отшвыривает бомбы и монстров, роняет тарелку. Чем выше поднялась вода, тем дольше он бьёт (POWER) — зато и тесно:
// ракетка под самыми кирпичами. Пьёт водомёт всё, что накопилось. Поймал осколок — воды меньше.
//   Есть он на обычных уровнях, в боях и на кораблях; в головоломках воды ровно столько, сколько нужно решению.
// Состояние — G.pump, рисунок — pump-draw.js. Столб — цепочка капель nodes: каждая вылетела из ракетки там, где та была, и
// летит вверх; первая — самая нижняя.
(function (AK) {
  const { U, P, Water: Wt } = AK, { clamp, lerp } = U;
  const BASE = 900;                          // y моря в начале уровня (water.js)
  const LEVELS = [84, 118, 152];             // px над BASE: хватит на залп, на долгий, на самый долгий
  const POWER = [1.6, 2.5, 3.5];             // с: столько бьёт
  const DRINK = 0.62, EBB = 1.9, OFF = EBB + 0.3; // с: пьёт; столько слабеет напор — столб оседает фонтаном; и сопла складываются
  const V = 1500, HALF = 24, GAP = 20;       // px/s — скорость воды в столбе; полуширина; px между каплями цепочки
  const FALL = 2300, LAST = 330;             // px/s² — так вода без напора замедляется, пока летит вверх; px/s — медленнее она уже не столб
  const BLOW = 0.41, NEAR = 48;              // с между ударами столба; px: сносит треснувшие не дальше от струи
  const DAMAGE = [1, 1, 2], SWEEP = [1, 2, 3]; // сколько снимает за удар; сколько треснувших рядом сносит
  const HOLD = 0.22;                         // с: меньше кирпич напора не держит — видно, как он трещит и поддаётся
  const LIFT = 7000, HEAVY = 470;            // px/s² — так столб подхватывает мяч; px/s — быстрее ракетка под ним не едет
  const TIPS = 4;                            // столько раз за вечер напомним, как стрелять
  const Pump = AK.Pump = { MARK: LEVELS[0], LEVELS, POWER, DRINK, EBB, OFF, V, FALL, LAST, HALF, BASE, known: false, tips: 0, told: 0, flood: false }; // known — игрок уже стрелял, flood — проба по ссылке (main.js)
  let api = null;
  Pump.init = a => { api = a; };

  Pump.on = G => Wt.on && !G.puzzle && !G.cav && !G.demo;
  Pump.start = G => {
    G.pump = { phase: 'idle', t: 0, n: 0, open: 0, glow: 0, dur: 0, x: 0, y: 0, top: 0, hit: null, strong: false, v: 0, s: 0, spin: 0, roar: 0, ebb: false, blow: 0, span: BLOW, under: null, worn: [], nodes: [], from: 0, fresh: false, dry: 0, lit: 0, shots: 0, ready: 0 };
    AK.Splash.start();
  };
  // Сколько моря над началом, px; на сколько залпов хватит: 0 — рано, 1…3 — сила
  const depth = Pump.depth = () => Math.max(0, BASE - Wt.level);
  Pump.charge = () => { const w = depth() + 0.5; return LEVELS.filter(l => w >= l).length; };
  Pump.heavy = G => (G.pump?.phase === 'jet' ? HEAVY : Infinity);
  const muzzle = p => p.y - p.r - 9;

  // Двойной тап. true — принято
  Pump.fire = G => {
    const q = G.pump, p = G.paddle;
    if (!q || !Pump.on(G) || G.state !== 'play' || q.phase !== 'idle') return false;
    const n = Pump.charge();
    if (!n || p.stone > 0) { if (!q.dry) { q.dry = 0.5; api.sfx('pumpDry', api.pan(p.x)); } return false; }
    Object.assign(q, { phase: 'drink', t: 0, n, dur: POWER[n - 1], x: p.x, y: muzzle(p), top: muzzle(p), hit: null, strong: false, ebb: false, blow: 0, under: null });
    q.nodes.length = 0; q.shots++; q.dry = 0;
    Wt.pull = depth() / (DRINK + 0.3);
    Wt.lift = 0; Wt.levelT = BASE;
    AK.Gear.wash(G); // заодно смывает лаву
    api.sfx('pumpDrink', api.pan(p.x), DRINK);
    return true;
  };
  // Напор кончился — или жизнь потеряна, или уровень пройден: допил — и хватит. Бивший столб слабеет и оседает
  Pump.stop = G => { const q = G.pump; if (q && (q.phase === 'drink' || q.phase === 'jet')) { q.ebb = q.phase === 'jet'; q.phase = 'off'; q.t = 0; if (q.ebb) api.sfx('pumpEnd', api.pan(q.x)); } };

  // ---------- Столб ----------
  // Где столб на высоте y: x, или null — там его нет
  const at = Pump.at = (q, y) => {
    const v = q.nodes, n = v.length;
    if (!n || y > v[0].y || y < v[n - 1].y) return null;
    for (let i = 1; i < n; i++) if (v[i].y <= y) { const a = v[i - 1], b = v[i]; return lerp(a.x, b.x, (a.y - y) / Math.max(a.y - b.y, 1e-6)); }
    return v[n - 1].x;
  };
  Pump.live = q => !!q && q.nodes.length > 1;
  // Нижний край кирпича на вертикали x
  function bottom(k, x) {
    if (k.circle) { const d = k.circle ** 2 - (k.x - x) ** 2; return d > 0 ? k.y + Math.sqrt(d) : -1e9; }
    let y = -1e9;
    const v = k.world;
    for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) if ((v[i] <= x) !== (v[j] <= x)) y = Math.max(y, lerp(v[i + 1], v[j + 1], (x - v[i]) / (v[j] - v[i])));
    return y;
  }
  // Во что столб упёрся: кирпич k, тарелка ufo, сундук chest или потолок
  function block(G, q) {
    const v = q.nodes, low = v[0].y, high = v[v.length - 1].y, to = { y: G.T + 3, what: 'top', k: null };
    const see = (y, what, k) => { if (y > to.y && y >= high - 1 && y < low - 6) { to.y = y; to.what = what; to.k = k; } };
    for (const k of G.bricks) {
      if (!k.alive || k.ghost || k.y - k.rad > low || k.y + k.rad < high) continue;
      const x = at(q, clamp(k.y, high, low));
      if (x === null || Math.abs(k.x - x) > k.rad + 14) continue;
      for (const d of [-13, 0, 13]) see(bottom(k, x + d), 'k', k);
    }
    const u = G.ufo;
    if (AK.Ufo.flying(u)) { const y = u.y + 16 * u.s, x = at(q, clamp(y, high, low)); if (x !== null && Math.abs(x - u.x) < 70 * u.s && AK.Ufo.meets(G, x, y - 6, 12, 0) === u) see(y, 'ufo', u); }
    const c = G.event?.kind === 'chest' && AK.Events.targets(G)[0];
    if (c) { const y = c.y + c.rad * 0.9, x = at(q, clamp(y, high, low)); if (x !== null && Math.abs(x - c.x) < c.rad + 8) see(y, 'chest', c); }
    return to;
  }
  const spare = (G, k, dmg) => k.boss && (k.boss === 'core' || !G.boss?.spare(k, dmg)); // сердце босса столб не добивает
  // Удар столба: по кирпичу, в который упёрся, и по треснувшим рядом
  function strike(G, q) {
    const { what, k, y } = q.hit, x = q.nodes[q.nodes.length - 1].x;
    AK.Splash.slam(x, y, 0.6 + 0.2 * q.n);
    api.sfx('pumpHit', api.pan(x));
    if (what === 'ufo') { AK.Ufo.hose(G, x); return; }
    if (what === 'chest') { AK.Events.knock(G, 1); return; }
    if (what !== 'k') return;
    G.dry = 0;
    const dmg = DAMAGE[q.n - 1] + (k.plus || 0); // воде камень не помеха
    k.soaked = true; // разобьётся мокрым — без пыли
    if (spare(G, k, dmg)) k.flash = 0.35; else api.hurt(k, dmg, x, y, 0, -420); // не слепит: столб бьёт в щит много раз подряд
    k.soaked = !k.alive;
    let left = SWEEP[q.n - 1];
    for (const o of G.bricks) {
      if (!left || !o.alive || o.ghost || o === k || o.boss || o.esc || o.hp >= o.maxHp || o.gear?.k || G.isFixed(o)) continue;
      if (Math.abs(o.x - x) > o.rad + NEAR || Math.abs(o.y - y) > o.rad + NEAR) continue;
      left--; o.soaked = true; api.hurt(o, o.hp, clamp(x, o.x - o.rad * 0.5, o.x + o.rad * 0.5), o.y + o.rad * 0.4, (o.x - x) * 5, -300);
    }
  }
  // Напор на кирпич: k.strain, 0…1, — насколько он уже поддался. Дрожит, трескается от места удара, из трещин бьёт вода (рисунок —
  // pump-draw.js); ушёл столб в сторону — отпускает
  function strain(G, q, dt) {
    const k = q.strong && q.hit?.k?.world ? q.hit.k : null, x = k && q.nodes[q.nodes.length - 1].x;
    if (k && !q.worn.includes(k)) { k.strain = 0; q.worn.push(k); }
    for (let i = q.worn.length - 1; i >= 0; i--) {
      const o = q.worn[i];
      if (o === k) { o.strain = clamp(1 - q.blow / q.span, 0.05, 1); o.hitX = x; o.hitY = q.hit.y; } else o.strain -= dt * 5;
      if (!o.alive || o.strain <= 0) { o.strain = 0; q.worn.splice(i, 1); }
    }
    if (!k || k.strain < 0.35 || spare(G, k, 1) || G.isFixed(k)) return;
    const { cuts } = AK.Shards.split(k, ...local(k, x, q.hit.y)), c = cuts[(AK.Splash.rnd() * cuts.length) | 0];
    if (!c || AK.Splash.rnd() > dt * 90 * k.strain) return;
    const e = AK.Splash.rnd() < 0.5 ? 0 : c.length - 2, s = Math.sin(k.ang), n = Math.cos(k.ang), px = k.x + c[e] * n - c[e + 1] * s, py = k.y + c[e] * s + c[e + 1] * n;
    const u = px - x, v = py - q.hit.y - 6, l = Math.hypot(u, v) || 1;
    AK.Splash.leak(px, py, u / l * 380 * k.strain, v / l * 380 * k.strain);
  }
  const local = Pump.local = (k, x, y) => { const c = Math.cos(k.ang), s = Math.sin(k.ang), u = x - k.x, v = y - k.y; return [u * c + v * s, v * c - u * s]; };

  // Мяч в столбе летит вверх вместе с водой
  Pump.turn = (G, b, h) => {
    const q = G.pump;
    if (!q || q.nodes.length < 2 || b.pierce > 0) return;
    const x = at(q, b.y);
    if (x === null || Math.abs(b.x - x) > HALF + b.r * 0.5) return;
    b.vy = Math.min(b.vy, Math.max(b.vy - LIFT * h, -1.15 * G.targetSpeed()));
    b.vx += ((x - b.x) * 5 - b.vx) * (1 - Math.exp(-h * 7));
    b.straight = b.sure = false; b.wet = 1; b.idle = 0;
  };
  // Что летает: снаряды гаснут, бомбы улетают вверх, монстров бьёт, осколки уносит, лава стынет
  function wash(G, q, dt) {
    const inside = (o, r) => { const x = at(q, o.y); return x !== null && Math.abs(o.x - x) < HALF + r; };
    for (const s of G.shots) if (!s.dead && !s.up && inside(s, s.r)) api.popShot(s);
    for (const m of G.mobs) if (!m.dead && !m.cd && m.born > 0.5 && inside(m, m.r * 0.6)) AK.Ufo.strike(G, m, (m.x - at(q, m.y)) * 6, -260, m.x, m.y + m.r * 0.5);
    for (const d of G.debris) if (!(d.hold > 0) && inside(d, 2)) { d.vy = Math.max(d.vy - 4200 * dt, -620); d.vx += (d.x - at(q, d.y)) * 60 * dt; d.still = 0; }
    AK.Events.hose(G, o => inside(o, o.r));
    AK.Gear.douse(G, o => inside(o, o.r));
  }

  // ---------- Шаг ----------
  Pump.step = (G, dt) => {
    const q = G.pump, p = G.paddle;
    if (!q) return;
    if (!Pump.on(G)) return;
    q.dry = Math.max(0, q.dry - dt);
    if (Pump.flood && q.phase === 'idle' && G.state === 'play') Wt.levelT = Math.min(Wt.levelT, BASE - LEVELS[2] - 3);
    const play = G.state === 'play', n = q.phase === 'idle' && play ? Pump.charge() : 0, ease = (v, to, w) => v + (to - v) * (1 - Math.exp(-dt * w));
    if (n > q.ready) { // иллюминаторы на стенах налились доверху
      api.sfx('pumpReady', 0, n);
      if (n === 1) q.lit = 0;
    }
    // ещё ни разу не стрелял — подскажем, как; не послушал — ещё раз, попозже
    if (n && !Pump.known && Pump.tips < TIPS && (Pump.told += dt) > (Pump.tips ? 14 : 0.3)) { Pump.told = 0; Pump.tips++; AK.UI.cannonTip?.(); }
    q.ready = n; q.lit += dt;
    q.glow = ease(q.glow, n ? 1 : 0, n ? 4 : 7);
    q.open = ease(q.open, q.phase === 'drink' || q.v > 0 ? 1 : n ? 0.34 : 0, q.phase === 'off' ? 5 : 11);
    if (q.phase === 'idle') { if (q.worn.length) strain(G, q, dt); AK.Splash.step(G, q, dt); return; }
    if (!play && q.phase !== 'off') Pump.stop(G);
    q.t += dt;
    q.x = p.x; q.y = muzzle(p);
    if (q.phase === 'drink') drink(G, q, dt);
    else if (q.phase === 'jet' && q.t >= q.dur) Pump.stop(G);
    // С какой скоростью вода выходит из сопел
    q.v = q.phase === 'jet' ? V : q.ebb ? V * Math.max(0, 1 - q.t / EBB) ** 0.8 : 0;
    if (q.v < LAST * 1.6) { q.v = 0; q.ebb = false; }
    q.s += q.v * dt; // сколько воды вытекло с начала залпа: пена в столбе едет вместе с ней
    q.spin += dt * (q.phase === 'drink' ? q.t / DRINK : q.v / V);
    if (q.v && (q.roar -= dt) <= 0) { q.roar = 0.2; api.sfx('pumpRoar', api.pan(q.x), q.v / V, q.phase === 'jet' ? q.t : 9); }
    if (q.phase === 'off' && q.t > OFF && q.nodes.length < 2) { q.phase = 'idle'; q.t = 0; q.hit = null; Wt.pull = 0; }
    if (q.v || q.nodes.length) fly(G, q, dt);
    if (q.hit || q.worn.length) strain(G, q, dt);
    AK.Splash.step(G, q, dt);
  };
  function drink(G, q, dt) {
    const p = G.paddle, f = clamp(q.t / DRINK, 0, 1), w = p.hw + p.r;
    for (const s of [-1, 1]) { // по бокам от ракетки море проваливается
      Wt.heave(p.x + s * (w + 20), 46, 1500 * f, dt);
      Wt.push(p.x + s * (w + 14 + 22 * Math.random()), Wt.shoreAt(p.x + s * w) + 12, -0.5 * f, 16, 0.09 * f);
    }
    if (Math.random() < dt * 46) { const s = Math.random() < 0.5 ? -1 : 1; AK.Deep.bubble(p.x + s * (w * 0.4 + 60 * Math.random()), Wt.shoreAt(p.x) + 20 + 70 * Math.random(), 1.4 + 2.6 * Math.random()); }
    p.vy += 260 * f * dt; // приседает
    if (f < 1) return;
    q.phase = 'jet'; q.t = q.s = q.roar = 0; q.hit = null;
    p.vy += 190; p.flash = 1;
    for (const d of [-1, 1]) { const x = p.x + d * (w + 24); Wt.heave(x, 60, -190, 1); Wt.splash(x, Wt.shoreAt(x), 0.9, 18); }
    api.wave(q.x, q.y, 150, true); api.shake(6);
    api.sfx('pumpJet', api.pan(q.x));
    api.launch(b => { b.vy = -Math.hypot(b.vx, b.vy); b.vx = 0; b.straight = b.sure = false; }); // мяч с присосок улетает со столбом
  }
  // Цепочка капель. Самая нижняя (held) ещё в ракетке; отлетела предыдущая на GAP — отпускаем и её. Пока напор полный, столб летит
  // ровно; ослаб — вода вылетает медленнее (v0) и замедляется, пока поднимается (soft): ей нужно больше места, и столб вверху толще (wide)
  const slim = v => 0.2 + 0.8 * U.smooth(clamp((v / LAST - 1.6) / 1.8, 0, 1)); // напор на исходе — струя тоньше
  function fly(G, q, dt) {
    const v = q.nodes, p = G.paddle, on = q.v > 0, soft = q.phase !== 'jet';
    for (const o of v) if (!o.held) {
      if (o.soft) { o.v -= FALL * dt; o.wide = slim(o.v0) * Math.min(1.6, Math.sqrt(o.v0 / Math.max(o.v, LAST))); }
      o.y -= o.v * dt; o.x = clamp(o.x + o.vx * dt, G.L + 6, G.R - 6);
    }
    if (soft) for (let i = 0; i < v.length; i++) if (v[i].soft && !v[i].held && v[i].v < LAST) { v.length = i; break; } // выше — уже брызги
    const from = { x: q.x, y: q.y, vx: p.vx * 0.22, v: q.v, v0: q.v, s: q.s, soft, wide: slim(q.v) };
    if (on && v[0]?.held) Object.assign(v[0], from);
    if (on && (!v[0]?.held || v.length === 1 || q.y - v[1].y >= GAP)) { if (v[0]) v[0].held = false; v.unshift({ ...from, held: true }); }
    if (!on && v[0]) v[0].held = false; // выключили: хвост улетает вслед
    if (on) {
      p.vy += 620 * dt * q.v / V; // отдача
      if (Math.random() < dt * 22 * q.v / V) { const x = p.x + (Math.random() < 0.5 ? -1 : 1) * (p.hw * 0.4 + 40 * Math.random()); Wt.splash(x, Wt.shoreAt(x), 0.25, 12); }
    }
    if (v.length < 2) { q.hit = null; q.strong = false; if (!on) v.length = 0; return; }
    const to = block(G, q), end = v[v.length - 1], reached = end.y <= to.y + 1;
    if (reached) { // лишнее разбилось о препятствие
      const x = at(q, to.y) ?? end.x;
      while (v.length > 1 && v[v.length - 2].y <= to.y) v.pop();
      const e = v[v.length - 1], b = v[v.length - 2], f = b ? clamp((to.y - e.y) / Math.max(b.y - e.y, 1), 0, 1) : 0; // f — какая доля отрезка разбилась
      if (b) for (const k of ['s', 'v', 'v0', 'wide']) e[k] = lerp(e[k], b[k], f);
      e.soft = e.soft || !!b?.soft && e.v < 0.97 * V;
      Object.assign(e, { x, y: to.y });
      if (v.length < 2) { v.length = 0; q.hit = null; q.strong = false; return; }
    }
    q.top = v[v.length - 1].y; q.hit = reached ? to : null; q.strong = reached && end.v > 0.8 * V; // ослабший столб только мочит
    wash(G, q, dt);
    q.blow = Math.max(0, q.blow - dt);
    if (!q.strong) { q.under = null; return; }
    const wall = to.what === 'k' ? to.k : to.what;
    if (q.under !== wall) { q.under = wall; if (q.blow < HOLD) q.blow = HOLD; q.span = q.blow; } // упёрся в новое
    if (!q.blow) { q.blow = q.span = BLOW; strike(G, q); }
  }
})(window.AK);
