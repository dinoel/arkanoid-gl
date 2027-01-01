'use strict';
// Живой корабль («Инкубатор», fleet.js live): его кирпичи — плоть. Здесь правила, вид — flesh-draw.js, органы — holds.js.
//   Мяч в плоти вязнет (sink): входит на DEEP своих радиусов, она обжимает его, и в самой глубине считается удар; потом с чавканьем
//   выплёвывает туда, куда отскочил бы от камня. Тянутся и рвутся нити слизи. Зубы твёрдые: от них мяч отскакивает сразу.
//   Плоть — желе: от удара трясётся и она, и соседи (jelly).
//   Мешок с жижей (sac, egg) лопается с одного удара, и жижа льётся вниз (spill). Попала на ракетку — та в слизи и какое-то время
//   вязнет (p.slime, game.js); в море — шипит и пузырится.
// Кирпич живой, если у него есть k.flesh — его роль в органе. Состояние корабля — G.mine.flesh.
(function (AK) {
  const { U } = AK, { clamp, lerp, TAU } = U;
  const IN = 0.12, HOLD = 0.07, OUT = 0.13, DEEP = 1.5;                  // с: входит, сидит, выходит; на сколько радиусов утопает
  const WOB = 15, CALM = 3.6;                                            // желе: рад/с и как скоро успокоится
  const FALL = 760, MOST = 110, STRETCH = 130;                           // px/с²; капель разом; px: длиннее нить не тянется
  const SLIME = 0.42, SLIME_MAX = 3;                                     // с: насколько вязнет ракетка от капли; предел
  const F = AK.Flesh = { IN, HOLD, OUT, DEEP, SLIME_MAX };
  const rand = (a, b) => a + (b - a) * Math.random();
  F.fresh = () => ({ sunk: [], goo: [], threads: [], fizz: [], smears: [], idle: 2, air: 1, beat: 0, brewed: false, told: {} });
  F.soft = k => !!k.flesh && k.flesh !== 'tooth';
  F.grip = p => (p.slime > 0 ? U.smooth(Math.min(1, p.slime / 0.8)) : 0);
  // Точка кирпича k: (x, y) — в его координатах
  const at = (k, x, y) => { const c = Math.cos(k.ang), s = Math.sin(k.ang); return [k.x + x * c - y * s, k.y + x * s + y * c]; };
  const local = (k, x, y) => { const c = Math.cos(k.ang), s = Math.sin(k.ang), dx = x - k.x, dy = y - k.y; return [dx * c + dy * s, -dx * s + dy * c]; };
  F.at = at;

  // ---------- Желе ----------
  // Толкнуть плоть: a — насколько сильно (доля размера), (nx, ny) — откуда
  F.jolt = (k, a, nx = 0, ny = 1) => { const j = k.jelly || (k.jelly = { u: 0, v: 0, d: 0, press: 0 }); j.v += a * WOB; j.d = Math.atan2(ny, nx) - k.ang; };
  function ripple(G, k, a) { for (const q of k.pod ? k.pod.bricks : []) if (q !== k && q.alive && q.flesh) { const dx = q.x - k.x, dy = q.y - k.y, d = Math.hypot(dx, dy); if (d < 150) F.jolt(q, a * (1 - d / 150) * 0.6, dx / (d || 1), dy / (d || 1)); } }

  // ---------- Мяч вязнет ----------
  // Мяч b ударил плоть k: (px, py) — где, (nx, ny) — наружу; скорость после отскока у него уже есть. dmg — сколько снимет
  F.sink = (G, b, k, nx, ny, px, py, dmg, api) => {
    const f = G.mine.flesh, [x, y] = local(k, px, py), c = Math.cos(k.ang), s = Math.sin(k.ang), q = { b, k, t: 0, x: b.x, y: b.y, lx: x, ly: y, nx: nx * c + ny * s, ny: -nx * s + ny * c, vx: b.vx, vy: b.vy, w: b.w, dmg, hit: false, out: false, cx: px, cy: py, ux: nx, uy: ny };
    f.sunk.push(q); api.grab(b, q); F.jolt(k, 0.05, nx, ny); api.sfx('squish', api.pan(px), 0.8);
  };
  const ease = u => 1 - (1 - u) * (1 - u);
  function sunk(G, q, dt, api) {
    const { b, k } = q; q.t += dt;
    if (k.alive) { [q.cx, q.cy] = at(k, q.lx, q.ly); const c = Math.cos(k.ang), s = Math.sin(k.ang); q.ux = q.nx * c - q.ny * s; q.uy = q.nx * s + q.ny * c; }
    const deep = b.r * DEEP; let d = q.t < IN ? deep * ease(q.t / IN) : q.t < IN + HOLD ? deep * (1 + 0.06 * Math.sin((q.t - IN) / HOLD * Math.PI)) : lerp(deep, -1.5, clamp((q.t - IN - HOLD) / OUT, 0, 1) ** 1.7);
    if (!q.hit && q.t >= IN + HOLD * 0.6) { // в самой глубине
      q.hit = true; const was = k.alive;
      if (was && !k.ghost) { api.hurt(k, q.dmg, q.cx - q.ux * b.r, q.cy - q.uy * b.r, q.vx, q.vy, q.ux, q.uy, b); ripple(G, k, 0.07); }
      if (!k.alive) q.t = Math.max(q.t, IN + HOLD + OUT * 0.55); // лопнула — держать больше нечем
    }
    if (k.jelly) k.jelly.press = k.alive ? Math.max(0, d) : 0;
    if (k.jelly && k.jelly.press > 0) { k.jelly.px = q.lx; k.jelly.py = q.ly; k.jelly.nx = q.nx; k.jelly.ny = q.ny; k.jelly.br = b.r; }
    if (!q.out && q.t > IN + HOLD) { q.out = true; if (k.alive) { api.sfx('slurp', api.pan(q.cx)); F.jolt(k, 0.13, q.ux, q.uy); for (let i = 0; i < 3; i++) G.mine.flesh.threads.push({ k, lx: q.lx + rand(-10, 10), ly: q.ly + rand(-4, 4), b, bx: rand(-0.6, 0.6), by: rand(-0.6, 0.6), t: 0, w: rand(2, 3.6), snap: 0 }); } }
    q.x = q.cx + q.ux * (b.r - d); q.y = q.cy + q.uy * (b.r - d);
    if (q.t < IN + HOLD + OUT) return false;
    if (k.jelly) k.jelly.press = 0;
    b.x = q.cx + q.ux * (b.r + 2); b.y = q.cy + q.uy * (b.r + 2); api.toss(b, q.vx, q.vy); b.w = q.w; b.slimy = 1.5;
    return true;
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
        if (dry) { api.sfx('squish', api.pan(d.x), 1); if (!f.told.slime) { f.told.slime = 1; api.say(AK.T('SLIMED'), AK.T('The paddle drags until it dries off')); } }
        continue;
      }
      const s = api.surfAt(d.x);
      if (d.y > s) { d.dead = true; if (d.r > 4) { f.fizz.push({ x: d.x, y: s, t: 0, r: d.r }); api.drip(d.x, s); api.sfx('fizz', api.pan(d.x)); } }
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
    const [lx, ly] = local(k, x, y); (k.wounds || (k.wounds = [])).push([lx * 0.8, ly * 0.8, rand(5, 8)]); if (k.wounds.length > 4) k.wounds.shift();
    F.spill(G, x, y, 4, 0.45, nx * 300, ny * 300); api.sfx(k.flesh === 'tooth' ? 'tooth' : 'splat', api.pan(x), 0.5);
  };
  F.burst = (G, k, vx, vy, quiet, api) => {
    const f = G.mine && G.mine.flesh; if (!f) return;
    const sac = k.flesh === 'sac' || k.flesh === 'egg', size = clamp(k.rad / 50, 0.5, 1.8);
    F.spill(G, k.x, k.y, Math.round((sac ? 26 : 6) * size), sac ? 1 : 0.6, vx, vy, k.flesh === 'egg' ? 1 : 0); if (k.flesh === 'egg') f.goo[f.goo.length - 1].grub = 0.1 + 0.9 * Math.random(); ripple(G, k, sac ? 0.16 : 0.1);
    if (!quiet) api.sfx(k.flesh === 'tooth' ? 'tooth' : sac ? 'sacPop' : 'splat', api.pan(k.x), 1);
    if (sac && !f.told.sac) { f.told.sac = 1; api.say(AK.T('SOMETHING SPILLED'), AK.T('Keep the paddle out of the slime')); }
  };

  F.step = (G, dt, api) => {
    const m = G.mine, f = m.flesh, K = AK.Fleet.KINDS[m.name], live = !!K.live;
    if (f.sunk.length) f.sunk = f.sunk.filter(q => { if (q.b.grip !== q) { if (q.k.jelly) q.k.jelly.press = 0; return false; } if (!G.balls.includes(q.b)) return false; return !sunk(G, q, dt, api); });
    if (f.goo.length || f.fizz.length || f.smears.length || G.paddle.slime > 0) goo(G, dt, api);
    if (f.threads.length) threads(G, dt);
    for (const b of G.balls) if (b.slimy > 0) b.slimy -= dt;
    if (!live) return;
    for (const k of G.bricks) if (k.jelly && k.alive) { const j = k.jelly; j.v += (-j.u * WOB * WOB - 2 * CALM * j.v) * dt; j.u = clamp(j.u + j.v * dt, -0.2, 0.2); }
    // само по себе: где-то забулькало, сердце стучит
    if (!f.brewed && (f.pot = (f.pot || 0) + 1) % 4 === 0) f.brewed = api.brew(); // звуки — по одному, чтобы кадр не дёргался
    if (m.phase !== 'ship' || G.state === 'over') return;
    if ((f.air -= dt) <= 0) { f.air = rand(5.2, 7); api.sfx('breath', 0.3 * Math.sin(G.levelTime)); } // дышит весь корабль
    const seen = m.pods.filter(q => q.mode === 'hang' && q.y + q.dy + m.scroll > G.T - 40), heart = seen.find(q => q.name === 'heart');
    if (heart && (f.beat -= dt) <= 0) { f.beat = 1.05; heart.beat = 0; api.sfx('throb', api.pan(heart.x)); for (const k of heart.bricks) if (k.alive) F.jolt(k, 0.035, k.x - heart.x, k.y - heart.y - m.scroll); }
    for (const q of seen) if (q.beat !== undefined) q.beat += dt;
    if ((f.idle -= dt) <= 0) { f.idle = rand(2.2, 5); const q = seen[Math.floor(Math.random() * seen.length)]; if (q) { const k = q.bricks[Math.floor(Math.random() * q.bricks.length)]; if (k.alive && k.flesh) { F.jolt(k, 0.09, rand(-1, 1), rand(-1, 1)); api.sfx(Math.random() < 0.65 ? 'bowel' : 'plip', api.pan(q.x)); } } }
  };
})(window.AK);
