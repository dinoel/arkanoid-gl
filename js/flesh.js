'use strict';
// Живой корабль («Инкубатор», fleet.js live): его кирпичи — плоть. Здесь правила, вид — flesh-draw.js, органы — holds.js.
//   У каждой клетки своя ткань (k.tissue, её раздаёт fleet.js), и у каждой ткани одно простое правило для мяча:
//     мышца (muscle), глаз (eye), сердце (heart) — пружинят: мяч отскакивает сразу, как от камня, а на мясе остаётся вмятина и рана;
//     мякоть (meat) — батут (press): мяч утопает, тормозит, разворачивается по дуге и вылетает — туда же и так же быстро, как отскочил бы от
//     стены. Ни на миг не замирает: сила ушла в мясо, оно вздулось с другой стороны и вернуло её;
//     кость (bone), зуб (tooth) — твёрдые: сухой стук, кость трескается и держит дольше всех;
//     слизь (slime) — мышца под слоем слизи: первый удар сбивает слой, и мяч DRAG_T с летит вяло и тянет нити; дальше — голая мышца;
//     рот (mouth) — глотает (sink): жуёт, раздувается и плюёт мяч в случайную сторону в SPIT раз быстрее обычного. Куда — видно: туда он
//     поворачивает губы. Мяч весь в слизи, и там, куда ударится первым, остаётся клякса;
//     нерв (nerve) — разряд по ближайшим клеткам органа: каждой по удару;
//     пузырь (bubble — мешок и яйцо) — лопается, и мяч летит дальше, не меняя пути (game.js).
//   Висят органы на пуповинах (cord): толстый сосуд, упругий, как мышца. Держит он половину того, что держат все клетки органа вместе (fleet.js),
//   рвётся постепенно: каждый удар — рана, из ран всё сильнее течёт кровь.
//   Плоть — желе: от удара трясётся и она, и соседи (jelly).
//   Из пузыря жижа льётся вниз (spill). Попала на ракетку — та в слизи и какое-то время
//   вязнет (p.slime, game.js); в море — шипит и пузырится.
// Кирпич живой, если у него есть k.flesh — его место в органе (holds.js). Состояние корабля — G.mine.flesh.
(function (AK) {
  const { U } = AK, { clamp, lerp, TAU } = U;
  const DENT = { t: 0.20, steep: 2, deep: 2, glide: 0.15 };         // мякоть: с на прямой удар; как круто тормозит; глубже стольких радиусов не уходит; какая доля скорости вдоль края остаётся в глубине
  const IN = 0.12, HOLD = 0.34, PUFF = 0.20;                             // рот, с: засасывает, жуёт, раздувается и целится
  const STEEP = 0.38, SPIT = 1.5, FAN = 1.15, SPAT = 1.5, CLEAR = 150;    // рот: не положе этого; во сколько раз быстрее обычного; рад: плюёт не дальше от прямой; с: сколько летит быстрее; px: столько перед ним без своего же органа
  const DRAG_T = 1.1, DRAG = 0.5;                                        // слизь: с и какая доля скорости остаётся
  const SHOCK = 3, REACH = 118;                                          // нерв: скольких соседей бьёт и как далеко, px
  const WOB = 15, CALM = 3.6;                                            // желе: рад/с и как скоро успокоится
  const FALL = 760, MOST = 110, STRETCH = 130;                           // px/с²; капель разом; px: длиннее нить не тянется
  const SLIME = 0.42, SLIME_MAX = 3;                                     // с: насколько вязнет ракетка от капли; предел
  const F = AK.Flesh = { IN, HOLD, PUFF, SPIT, SPAT, STEEP, DENT, DRAG_T, SHOCK, SLIME_MAX };
  const rand = (a, b) => a + (b - a) * Math.random();
  F.fresh = () => ({ sunk: [], goo: [], threads: [], fizz: [], smears: [], gore: AK.Gore.fresh(), idle: 2, air: 1, brewed: false, told: {} });
  F.soft = k => !!k.flesh && k.tissue !== 'tooth' && k.tissue !== 'bone';
  F.drag = b => 1 - (1 - DRAG) * U.smooth(Math.min(1, b.gunk / 0.5));
  F.grip = p => (p.slime > 0 ? U.smooth(Math.min(1, p.slime / 0.8)) : 0);
  // Точка кирпича k: (x, y) — в его координатах
  const at = (k, x, y) => { const c = Math.cos(k.ang), s = Math.sin(k.ang); return [k.x + x * c - y * s, k.y + x * s + y * c]; };
  const local = (k, x, y) => { const c = Math.cos(k.ang), s = Math.sin(k.ang), dx = x - k.x, dy = y - k.y; return [dx * c + dy * s, -dx * s + dy * c]; };
  F.at = at;

  // ---------- Желе ----------
  // Толкнуть плоть: a — насколько сильно (доля размера), (nx, ny) — откуда
  F.jolt = (k, a, nx = 0, ny = 1) => { const j = k.jelly || (k.jelly = { u: 0, v: 0, d: 0, press: 0 }); j.v += a * WOB; j.d = Math.atan2(ny, nx) - k.ang; };
  function ripple(G, k, a) { for (const q of k.pod ? k.pod.bricks : []) if (q !== k && q.alive && q.flesh) { const dx = q.x - k.x, dy = q.y - k.y, d = Math.hypot(dx, dy); if (d < 150) F.jolt(q, a * (1 - d / 150) * 0.6, dx / (d || 1), dy / (d || 1)); } }

  // ---------- Удар мяча ----------
  // Мяч b ударил клетку k: (px, py) — где, (nx, ny) — наружу; скорость после отскока у него уже есть, до него — (b.ix, b.iy). dmg — сколько
  // снимет. Ответ — держит ли клетка мяч у себя
  F.hit = (G, b, k, nx, ny, px, py, dmg, api) => {
    const f = G.mine.flesh, t = k.tissue;
    if (t === 'mouth') { sink(G, b, k, nx, ny, px, py, dmg, api); return true; }
    if (t === 'meat') { press(G, b, k, nx, ny, px, py, dmg, api); return true; }
    if (F.soft(k)) { dent(k, b, nx, ny, px, py); F.jolt(k, 0.10, nx, ny); ripple(G, k, 0.06); }
    const coat = k.coat;
    api.hurt(k, dmg, px, py, b.vx, b.vy, nx, ny, b);
    if (coat) { b.vx *= DRAG; b.vy *= DRAG; b.gunk = DRAG_T; b.slimy = 1.6; stretch(f, k, b, px, py, 4); }
    if (t === 'nerve') shock(G, k, api);
    return false;
  };
  // Вмятина: мяч уже отскочил, а ямка расправляется
  function dent(k, b, nx, ny, px, py) { const j = k.jelly || (k.jelly = { u: 0, v: 0, d: 0, press: 0 }), c = Math.cos(k.ang), s = Math.sin(k.ang), [x, y] = local(k, px, py); j.press = b.r * 1.05; j.free = true; j.boing = false; j.px = x; j.py = y; j.nx = nx * c + ny * s; j.ny = -nx * s + ny * c; j.br = b.r; }
  function stretch(f, k, b, px, py, n) { const [x, y] = local(k, px, py); for (let i = 0; i < n; i++) f.threads.push({ k, lx: x + rand(-12, 12), ly: y + rand(-5, 5), b, bx: rand(-0.6, 0.6), by: rand(-0.6, 0.6), t: 0, w: rand(2, 3.8), snap: 0 }); }
  // Нерв: весь орган сводит судорогой, ближайшим достаётся по удару
  const mates = k => (k.pod ? k.pod.bricks : []).filter(q => q !== k && q.alive && q.flesh && !q.ghost);
  F.kin = k => mates(k).map(q => ({ q, d: Math.hypot(q.x - k.x, q.y - k.y) })).filter(o => o.d < REACH + k.rad).sort((a, b) => a.d - b.d).slice(0, SHOCK).map(o => o.q); // кому достанется
  function shock(G, k, api) {
    const list = mates(k), near = F.kin(k);
    for (const q of list) F.jolt(q, 0.12, rand(-1, 1), rand(-1, 1));
    for (const q of near) { api.arc(k.x, k.y, q.x, q.y, [0.45, 0.68, 1]); api.hurt(q, 1, q.x, q.y, (q.x - k.x) * 2, (q.y - k.y) * 2, 0, 1, null); }
    k.spark = 1; api.sfx('nerve', api.pan(k.x)); api.flash(0.4); tell(G, 'nerve', AK.T('A NERVE'), AK.T('Hit it, and everything around takes the blow'), api);
  }
  const tell = (G, key, a, b, api) => { const t = G.mine.flesh.told; if (!t[key]) { t[key] = 1; api.say(a, b); } };

  // ---------- Мякоть ----------
  // Путь внутри: поперёк края — вглубь и обратно, вдоль — мяч вязнет и снова набирает ход. На входе и на выходе скорость та же, что снаружи
  function press(G, b, k, nx, ny, px, py, dmg, api) {
    const [x, y] = local(k, px, py), c = Math.cos(k.ang), s = Math.sin(k.ang), v = Math.hypot(b.ix, b.iy) || 1, vi = Math.max(40, -b.ix * nx - b.iy * ny), vo = Math.max(40, b.vx * nx + b.vy * ny), T = DENT.t * (0.55 + 0.45 * Math.min(1, vi / v)), D = Math.min(b.r * DENT.deep, vi * T / (2 * DENT.steep)), ti = b.iy * nx - b.ix * ny, to = b.vy * nx - b.vx * ny, way = (ti + to) / 2 * T * (1 + DENT.glide) / 2;
    // вынырнет на way дальше вдоль края; там уже соседняя клетка — выйдет ближе, вплоть до того места, где вошёл
    const free = e => { const X = px - ny * way * e + nx * (b.r + 1.5), Y = py + nx * way * e + ny * (b.r + 1.5); return G.bricks.every(o => !o.alive || o.ghost || o === k || Math.hypot(o.x - X, o.y - Y) > o.rad + b.r || !AK.P.circleVsPoly(X, Y, b.r, o.world, o.orient)); }, share = [1, 0.75, 0.5, 0.25].find(free) || 0;
    const q = { soft: true, b, k, t: 0, T, D, pi: vi * T / (2 * D), po: vo * T / (2 * D), ti, to, lag: (share - 1) * way * 2 / T, s: 0, x: b.x, y: b.y, ex: b.x - px - nx * b.r, ey: b.y - py - ny * b.r, lx: x, ly: y, nx: nx * c + ny * s, ny: -nx * s + ny * c, vx: b.vx, vy: b.vy, wx: b.ix, wy: b.iy, w: b.w, dmg, hit: false, out: false, kx: px, ky: py, cx: px, cy: py, ux: nx, uy: ny };
    G.mine.flesh.sunk.push(q); api.grab(b, q); F.jolt(k, 0.04, nx, ny); api.sfx('squish', api.pan(px), 0.7);
  }
  function pressed(G, q, dt, api) {
    const { b, k, T } = q, spare = Math.max(0, T - q.t); q.t = Math.min(T, q.t + dt); const u = q.t / T, half = 2 * u - 1, p = half < 0 ? q.pi : q.po, d = q.D * (1 - Math.abs(half) ** p), dv = -Math.sign(half) * q.D * 2 * p / T * Math.abs(half) ** (p - 1), bell = Math.sin(Math.PI * u) ** 2, along = lerp(q.ti, q.to, u) * (1 - (1 - DENT.glide) * bell) + q.lag * bell;
    if (k.alive) { [q.kx, q.ky] = at(k, q.lx, q.ly); const c = Math.cos(k.ang), s = Math.sin(k.ang); q.ux = q.nx * c - q.ny * s; q.uy = q.nx * s + q.ny * c; }
    q.s += along * dt; q.cx = q.kx - q.uy * q.s; q.cy = q.ky + q.ux * q.s;
    if (!q.hit && u >= 0.5) { // в самой глубине
      q.hit = true; if (k.alive && !k.ghost) { api.hurt(k, q.dmg, q.cx - q.ux * b.r, q.cy - q.uy * b.r, q.vx, q.vy, q.ux, q.uy, b); ripple(G, k, 0.09); }
    }
    const j = k.jelly; if (j) { j.press = k.alive ? d : 0; j.free = j.boing = false; j.px = q.lx - q.ny * q.s; j.py = q.ly + q.nx * q.s; j.nx = q.nx; j.ny = q.ny; j.br = b.r; }
    if (!q.out && u > 0.72) { q.out = true; if (k.alive) api.sfx('plop', api.pan(q.cx)); }
    const e = Math.max(0, 1 - u * 3); q.x = clamp(q.cx + q.ux * (b.r - d) + q.ex * e, G.L + b.r, G.R - b.r); q.y = q.cy + q.uy * (b.r - d) + q.ey * e; q.wx = -q.uy * along - q.ux * dv; q.wy = q.ux * along - q.uy * dv; q.dim = Math.min(1, d / b.r);
    if (q.t < T) return false;
    if (j && k.alive) { j.press = 0; j.boing = true; j.pv = -0.34 * Math.max(0, -dv); F.jolt(k, 0.15, q.ux, q.uy); stretch(G.mine.flesh, k, b, q.cx, q.cy, 3); } // распрямилось, вздулось вслед и дрожит
    const h = Math.min(spare, dt); b.x = q.x - q.vx * h; b.y = q.y - q.vy * h; api.toss(b, q.vx, q.vy, true); // дальше в этом же кадре летит сам — внутри уже прошло h b.w = q.w; b.slimy = Math.max(b.slimy || 0, 0.9);
    return true;
  }

  // ---------- Пуповина ----------
  // Кровь: n капель из (x, y)
  F.bleed = (G, x, y, n, power = 0.5, vx = 0, vy = 0) => F.spill(G, x, y, n, Math.min(0.75, power), vx, vy, 2);
  // Одна капля с кончика струи
  F.drip = (G, x, y, r, c) => { G.mine.flesh.goo.push({ x, y, vx: rand(-6, 6), vy: 90, r, t: 0, big: false, c }); };
  // Перебита: рвётся с хлюпаньем, кровь хлещет
  F.sever = (G, k, api) => { const f = G.mine.flesh; if (!f) return; if (k.hook) AK.Gore.root(G, k.hook.x, k.hook.y); for (const u of [-0.35, 0, 0.35]) { const [x, y] = at(k, 0, u * 2 * k.ey); F.bleed(G, x, y, 9, 0.75, 0, 60); } api.sfx('rip', api.pan(k.x)); };

  // ---------- Рот ----------
  // Засасывает мяч, жуёт, раздувается и плюёт — куда попало, но не в свой же орган и не совсем вбок. Куда, решил ещё когда глотал
  function sink(G, b, k, nx, ny, px, py, dmg, api) {
    const [x, y] = local(k, px, py), q = { b, k, t: 0, x: b.x, y: b.y, lx: x, ly: y, nx: 0, ny: 0, go: 0, goX: nx, goY: ny, dmg, hit: false, bite: 0, puff: 0, s: 0, cx: px, cy: py, mx: k.x, my: k.y, ux: nx, uy: ny };
    [q.nx, q.ny] = turnIn(k, nx, ny); q.go = Math.atan2(...whither(G, k, b.r, nx, ny).reverse()) - k.ang;
    G.mine.flesh.sunk.push(q); api.grab(b, q); F.jolt(k, 0.05, nx, ny); api.sfx('squish', api.pan(px), 1); tell(G, 'mouth', AK.T('A MOUTH'), AK.T('It chews the ball and spits it anywhere'), api);
  }
  const turnIn = (k, x, y) => { const c = Math.cos(k.ang), s = Math.sin(k.ang); return [x * c + y * s, -x * s + y * c]; };
  const steep = (x, y) => { if (Math.abs(y) >= STEEP) return [x, y]; return [(x < 0 ? -1 : 1) * Math.sqrt(1 - STEEP * STEEP), (y < 0 ? -1 : 1) * STEEP]; };
  // Перед ртом пусто? Своих живых клеток на пути мяча радиуса r нет
  function open(k, r, x, y) { for (let d = k.rad; d < k.rad + CLEAR; d += r) for (const o of k.pod ? k.pod.bricks : []) if (o !== k && o.alive && Math.hypot(o.x - k.x - x * d, o.y - k.y - y * d) < o.rad + r && AK.P.circleVsPoly(k.x + x * d, k.y + y * d, r, o.world, o.orient)) return false; return true; }
  function whither(G, k, r, nx, ny) {
    const a0 = Math.atan2(ny, nx); for (let i = 0; i < 14; i++) { const a = a0 + rand(-FAN, FAN), x = Math.cos(a), y = Math.sin(a); if (Math.abs(y) >= STEEP && open(k, r, x, y)) return [x, y]; }
    return steep(nx, ny);
  }
  const ease = u => 1 - (1 - u) * (1 - u);
  function sunk(G, q, dt, api) {
    const { b, k } = q, full = IN + HOLD + PUFF; q.t += dt; const a = q.go + (k.alive ? k.ang : q.ang || 0); if (k.alive) q.ang = k.ang; [q.goX, q.goY] = steep(Math.cos(a), Math.sin(a));
    if (k.alive) { [q.cx, q.cy] = at(k, q.lx, q.ly); const c = Math.cos(k.ang), s = Math.sin(k.ang); q.ux = q.nx * c - q.ny * s; q.uy = q.nx * s + q.ny * c; q.mx = k.x; q.my = k.y; }
    if (q.t > IN + 0.04 + q.bite * 0.17 && q.bite < 2) { q.bite++; F.jolt(k, 0.16, q.ux, q.uy); api.sfx('chew', api.pan(q.cx)); } // жуёт
    if (!q.hit && q.t >= IN + HOLD * 0.8) { q.hit = true; if (k.alive && !k.ghost) { api.hurt(k, q.dmg, q.mx, q.my, q.goX * 300, q.goY * 300, q.ux, q.uy, b); ripple(G, k, 0.07); } if (!k.alive) q.t = Math.max(q.t, full); } // лопнул — держать и плевать больше нечем
    q.puff = k.alive ? U.smooth(clamp((q.t - IN - HOLD) / PUFF, 0, 1)) : 0; k.puff = q.puff; if (q.puff > 0 && !q.swell) { q.swell = true; api.sfx('puffUp', api.pan(q.mx)); }
    q.dim = k.alive ? Math.min(1, q.t / IN) * (1 - 0.5 * q.puff) : 0; const lip = k.rad * 0.36 * q.puff, u = ease(Math.min(1, q.t / IN)), w = q.t > IN && q.puff < 0.3 ? 1.6 * Math.sin((q.t - IN) * 34) : 0, v = api.speed() * AK.Flow.up(G, { ...b, vx: q.goX, vy: q.goY }) * (k.alive ? SPIT : 1);
    if (q.t < full) { q.x = lerp(q.cx + q.ux * (b.r + 2), q.mx, u) + q.goX * lip + w; q.y = lerp(q.cy + q.uy * (b.r + 2), q.my, u) + q.goY * lip + w * 0.6; return false; }
    // вылетает: от губ до воздуха — уже на полной скорости
    q.s = Math.max(q.s, lip) + v * dt; q.x = clamp(q.mx + q.goX * q.s, G.L + b.r, G.R - b.r); q.y = q.my + q.goY * q.s; if (k.alive && q.s < k.rad * 2.2 && AK.P.circleVsPoly(q.x, q.y, b.r + 1, k.world, k.orient)) return false;
    k.puff = 0; b.x = q.x; b.y = q.y; api.toss(b, q.goX * v, q.goY * v); b.w = 0; b.slimy = SPAT + 1;
    if (k.alive) { b.spat = SPAT; b.gob = [q.goX, q.goY]; F.spill(G, q.x, q.y, 9, 0.6, q.goX * 700, q.goY * 700); F.jolt(k, 0.19, q.goX, q.goY); api.sfx('spew', api.pan(q.x)); }
    return true;
  }
  // Мяч в слизи: с него капает, а обо что ударится первым, там останется клякса
  function gob(G, b, dt, api) {
    if (b.spat > 0) b.spat -= dt; if (!b.gob || b.grip || b.stuck) { if (b.stuck) b.gob = null; return; } const v = Math.hypot(b.vx, b.vy) || 1, x = b.vx / v, y = b.vy / v, [gx, gy] = b.gob, goo = G.mine.flesh.goo;
    if ((b.drool = (b.drool || 0) - dt) < 0 && goo.length < MOST - 20) { b.drool = 0.035; goo.push({ x: b.x - x * b.r, y: b.y - y * b.r, vx: b.vx * 0.16 + rand(-20, 20), vy: b.vy * 0.16, r: rand(1.8, 3.6), t: 0, big: false, c: 0 }); }
    if (x * gx + y * gy > 0.85) { b.gob = [x, y]; return; }
    b.gob = null; b.slimy = Math.min(b.slimy, 0.8); const hx = b.x + (gx - x) * b.r * 0.7, hy = b.y + (gy - y) * b.r * 0.7; F.spill(G, hx, hy, 8, 0.55, x * 160, y * 160); api.sfx('splat', api.pan(hx), 0.4);
    if (Math.abs(x - gx) > 1e-3 && (b.x < G.L + b.r * 2 || b.x > G.R - b.r * 2)) G.mine.flesh.smears.push({ x: b.x < 360 ? G.L + 3 : G.R - 3, y0: hy - 6, y: hy + 4, w: 5, t: 0, p: Math.random() }); else if (hy < G.paddle.y - 60) AK.Gore.blot(G, hx, hy - G.mine.scroll);
  }

  // ---------- Жижа ----------
  F.spill = (G, x, y, n, power = 1, vx = 0, vy = 0, bile = 0) => {
    const g = G.mine.flesh.goo;
    for (let i = 0; i < n; i++) { const a = rand(0, TAU), v = rand(20, 190) * power; g.push({ x: x + 10 * Math.cos(a), y: y + 8 * Math.sin(a), vx: v * Math.cos(a) + vx * 0.25, vy: v * Math.sin(a) * 0.7 - 50 * power + vy * 0.2, r: (power > 0.9 && i % 3 === 0 ? rand(8, 13) : rand(3, 8)) * Math.min(1, 0.5 + power * 0.5), t: 0, big: power > 0.8, c: bile }); }
    if (g.length > MOST) g.splice(0, g.length - MOST);
  };
  function goo(G, dt, api) {
    const f = G.mine.flesh, p = G.paddle;
    for (const d of f.goo) {
      d.t += dt; d.vy += FALL * dt; d.vx *= Math.exp(-dt * 0.6); d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.x < G.L + d.r || d.x > G.R - d.r) { // шлёпнулась о стенку и сползает
        if (d.r > 3.5 && !d.grub && f.smears.length < 14) { d.dead = true; f.smears.push({ x: d.x < 360 ? G.L + 3 : G.R - 3, y0: d.y, y: d.y + 2, w: d.r * 0.55, t: 0, p: Math.random() }); continue; }
        d.x = clamp(d.x, G.L + d.r, G.R - d.r); d.vx *= -0.2;
      }
      if (Math.abs(d.x - p.x) < p.hw + d.r && Math.abs(d.y - p.y) < p.r + d.r) {
        d.dead = true; if (!d.big || d.r < 4 || G.state !== 'play') continue;
        const dry = !(p.slime > 0.3); p.slime = Math.min(SLIME_MAX, (p.slime || 0) + SLIME); (p.drips || (p.drips = [])).push({ u: clamp((d.x - p.x) / p.hw, -1, 1), l: 0, t: 0 }); if (p.drips.length > 7) p.drips.shift();
        if (dry) { api.sfx('squish', api.pan(d.x), 1); tell(G, 'slime', AK.T('SLIMED'), AK.T('The paddle drags until it dries off'), api); }
        continue;
      }
      const s = api.surfAt(d.x);
      if (d.y > s) { d.dead = true; if (d.c !== 3 && d.c !== 4) AK.Gore.stain(f.gore, d.x, s, d.r, d.c === 2 ? 2 : 0); if (d.r > 4) { f.fizz.push({ x: d.x, y: s, t: 0, r: d.r, c: d.c }); api.drip(d.x, s); api.sfx('fizz', api.pan(d.x)); } }
    }
    f.goo = f.goo.filter(d => !d.dead && d.y < 1500); if (f.fizz.length > 40) f.fizz.splice(0, f.fizz.length - 40);
    for (const q of f.smears) { q.t += dt; q.y += (26 * Math.exp(-q.t * 0.5) + 5) * dt; q.y0 += 9 * dt; } f.smears = f.smears.filter(q => q.t < 7);
    for (const q of f.fizz) q.t += dt; f.fizz = f.fizz.filter(q => q.t < 1.8);
    if (p.slime > 0) p.slime = Math.max(0, p.slime - dt);
    if (p.drips) { for (const q of p.drips) { q.t += dt; q.l = 5 + 17 * Math.min(1, q.t * 0.7) * (1 - 0.4 * q.t / 3); } p.drips = p.slime > 0 ? p.drips.filter(q => q.t < 3) : []; }
  }
  function threads(G, dt) {
    const f = G.mine.flesh;
    for (const s of f.threads) {
      s.t += dt; if (s.snap) { s.snap += dt; continue; }
      const [x, y] = s.k.alive ? at(s.k, s.lx, s.ly) : [s.x, s.y]; s.x = x; s.y = y; s.ex = s.b.x + s.bx * s.b.r; s.ey = s.b.y + s.by * s.b.r;
      const l = Math.hypot(s.ex - x, s.ey - y); if (l > STRETCH * (0.55 + 0.45 * U.hash(s.w * 99 | 0, 3, 7)) || s.t > 0.9 || !s.k.alive) { s.snap = 1e-3; F.spill(G, lerp(x, s.ex, 0.6), lerp(y, s.ey, 0.6), 2, 0.25); }
    }
    f.threads = f.threads.filter(s => s.snap < 0.3).slice(-24);
  }

  // ---------- Ранена, лопнула ----------
  F.hurt = (G, k, x, y, nx, ny, api) => {
    const pan = api.pan(x);
    if (k.tissue === 'cord') { // рана на сосуде: чем их больше, тем сильнее течёт
      const [lx, ly] = local(k, x, y), u = 1 - k.hp / k.maxHp; (k.wounds || (k.wounds = [])).push([clamp(lx, -k.ex, k.ex) * 0.72, clamp(ly, -k.ey, k.ey) * 0.86, rand(0.8, 1.25)]); if (k.wounds.length > 9) k.wounds.shift();
      F.bleed(G, x, y, Math.round(5 + 7 * u), 0.55 + 0.2 * u, nx * 260, ny * 260); api.sfx('gash', pan, 0.6 + 0.5 * u); return;
    }
    if (k.tissue === 'air') { k.lamp = 1; (k.wounds || (k.wounds = [])).push([...local(k, x, y).map(v => v * 0.8), rand(5, 8)]); if (k.wounds.length > 4) k.wounds.shift(); F.spill(G, x, y, 3, 0.35, nx * 260, ny * 260, 4); api.sfx('wheeze', pan); return; } // лёгкое вспыхнуло и зашипело
    if (k.tissue === 'bone') { api.crack(k, x, y); api.sfx('bone', pan, k.hp); return; }
    if (k.coat) { k.coat = 0; F.spill(G, k.x, k.y, 12, 0.75, nx * 200, ny * 200); api.sfx('squish', pan, 1.1); return; } // слетел только слой слизи
    const [lx, ly] = local(k, x, y); (k.wounds || (k.wounds = [])).push([lx * 0.8, ly * 0.8, rand(5, 8)]); if (k.wounds.length > 4) k.wounds.shift();
    F.spill(G, x, y, 4, 0.45, nx * 300, ny * 300); api.sfx(k.tissue === 'tooth' ? 'tooth' : 'splat', pan, 0.5);
  };
  F.burst = (G, k, vx, vy, quiet, api) => {
    const f = G.mine && G.mine.flesh; if (!f) return;
    AK.Gore.open(G, k);
    const sac = k.tissue === 'bubble', dry = k.tissue === 'bone' || k.tissue === 'tooth', size = clamp(k.rad / 50, 0.5, 1.8);
    F.spill(G, k.x, k.y, k.hatched ? 7 : Math.round((sac ? 26 : dry ? 2 : 6) * size), k.hatched ? 0.5 : sac ? 1 : 0.6, vx, vy, k.flesh === 'egg' ? 1 : k.tissue === 'air' ? 4 : 0); if (k.flesh === 'egg' && !k.hatched) f.goo[f.goo.length - 1].grub = 0.1 + 0.9 * Math.random(); ripple(G, k, sac ? 0.16 : 0.1);
    if (!quiet) api.sfx(k.tissue === 'bone' ? 'boneBreak' : dry ? 'tooth' : sac ? 'sacPop' : 'splat', api.pan(k.x), 1);
    if (sac && !k.hatched) tell(G, 'sac', AK.T('SOMETHING SPILLED'), AK.T('Keep the paddle out of the slime'), api);
  };

  // Пульс и дыхание корабля: ведёт их музыка (trance.js), а выключена она — сами, раз в 1,05 с и раз в 4,2 с. phase — где толчок крови,
  // since — сколько секунд назад ударило сердце, breath — от −1 (выдохнул) до 1 (вдохнул), at — 0…1 вдох, 1…2 выдох. Возвращает, ударило ли сейчас
  F.pulse = { phase: 0, since: 9, breath: 0, every: 1.05, n: -1, own: 0 };
  function beat(dt) {
    const p = F.pulse, A = AK.A, m = A.ready && A.playing && A.musicOn ? AK.Trance?.pulse?.() : null; let hit = false;
    if (m) { hit = m.n !== p.n && m.age < 0.25; p.n = m.n; p.every = clamp(m.every, 0.25, 2); p.since = m.age; p.at = m.breath; p.breath = -Math.cos(Math.PI * m.breath); } else {
      p.own += dt; p.since += dt; p.every = 1.05; if (p.since >= 1.05) { p.since %= 1.05; hit = true; } p.at = p.own / 2.105 % 2; p.breath = -Math.cos(Math.PI * p.at);
    }
    p.phase += TAU * dt / p.every; if (hit) { const off = p.phase - Math.round(p.phase / TAU) * TAU; p.phase -= off * 0.6; }
    p.sung = !!m; return hit;
  }
  F.step = (G, dt, api) => {
    const m = G.mine, f = m.flesh, K = AK.Fleet.KINDS[m.name], live = !!K.live;
    if (f.sunk.length) f.sunk = f.sunk.filter(q => { if (q.b.grip !== q) return false; if (!G.balls.includes(q.b)) return false; return !(q.soft ? pressed : sunk)(G, q, dt, api); });
    if (f.goo.length || f.fizz.length || f.smears.length || G.paddle.slime > 0) goo(G, dt, api);
    if (f.threads.length) threads(G, dt);
    if (live) AK.Gore.step(G, dt, api);
    for (const b of G.balls) { if (b.slimy > 0) b.slimy -= dt; if (b.gunk > 0) b.gunk -= dt; if (b.gob || b.spat > 0) gob(G, b, dt, api); }
    if (!live) return;
    const thump = beat(dt); if (thump) AK.Gore.throb(G);
    for (const q of m.pods) if (q.mode === 'hang' || q.mode === 'creak') for (const k of q.beams) if (k.alive && k.hp < k.maxHp && (k.leak = (k.leak ?? 0.3) - dt) <= 0) { const u = 1 - k.hp / k.maxHp, w = k.wounds && k.wounds[Math.floor(Math.random() * k.wounds.length)]; k.leak = rand(0.5, 1) * lerp(1.5, 0.16, u); if (w && k.y > G.T - 30) { const [x, y] = at(k, w[0], w[1]); F.bleed(G, x, y, 1, 0.3); } } // кровь капает
    for (const k of G.bricks) if (k.jelly && k.alive) { const j = k.jelly; if (j.boing) { j.pv += (-j.press * 1150 - 15 * j.pv) * dt; j.press += j.pv * dt; if (Math.abs(j.press) + Math.abs(j.pv) * 0.03 < 0.25) { j.press = 0; j.boing = false; } } else if (j.free && j.press > 0) j.press = Math.max(0, j.press - (12 + 9 * j.press) * dt); if (k.spark > 0) k.spark = Math.max(0, k.spark - 1.6 * dt); j.v += (-j.u * WOB * WOB - 2 * CALM * j.v) * dt; j.u = clamp(j.u + j.v * dt, -0.2, 0.2); }
    // само по себе: где-то забулькало, сердце стучит
    if (!f.brewed && (f.pot = (f.pot || 0) + 1) % 4 === 0) f.brewed = api.brew(); // звуки — по одному, чтобы кадр не дёргался
    if (m.phase !== 'ship' || G.state === 'over') return;
    if (!F.pulse.sung && (f.air -= dt) <= 0) { f.air = rand(5.2, 7); api.sfx('breath', 0.3 * Math.sin(G.levelTime)); } // дышит весь корабль
    const seen = m.pods.filter(q => q.mode === 'hang' && q.y + q.dy + m.scroll > G.T - 40), heart = seen.find(q => q.name === 'heart');
    if (heart && thump) { heart.beat = 0; if (!F.pulse.sung) api.sfx('throb', api.pan(heart.x)); for (const k of heart.bricks) if (k.alive) F.jolt(k, 0.035, k.x - heart.x, k.y - heart.y - m.scroll); }
    for (const q of seen) if (q.beat !== undefined) q.beat += dt;
    if ((f.idle -= dt) <= 0) { f.idle = rand(2.2, 5); const q = seen[Math.floor(Math.random() * seen.length)]; if (q) { const k = q.bricks[Math.floor(Math.random() * q.bricks.length)]; if (k.alive && k.flesh) { F.jolt(k, 0.09, rand(-1, 1), rand(-1, 1)); api.sfx(Math.random() < 0.65 ? 'bowel' : 'plip', api.pan(q.x)); } } }
  };
})(window.AK);
