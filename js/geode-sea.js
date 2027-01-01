'use strict';
// Море просыпается: чем кончается «Древняя вода» в «Жеоде» (geode-tricks.js, spring). В камне она миллион лет хранила живой
// свет. Упала в море — под поверхностью загорелось облако, а в нём три огонька. Облако плывёт за ракеткой (chase), вода над ним
// вспухает (swell) — и оттуда бьёт гейзер (jet) в то, что висит выше: выбивает кусок (чёрное стекло — насквозь),
// раскалывает соседей, разносит отвалившуюся глыбу. Каждый гейзер — один огонёк. Куда он ударит, решает игрок: где ракетка, там и удар.
//   Мяч, попавший в столб, летит вверх. Пока летит прицельный мяч, всё ждёт: прицел не врёт.
// Облако — G.geode.tricks.tide, рисунок — geode-tricks-draw.js.
(function (AK) {
  const { U } = AK, { clamp, lerp, smooth, TAU } = U;
  const Z = AK.Geode, { CELLS } = Z, { rnd, shatter } = Z.tools;
  const api = new Proxy({}, { get: (_, k) => Z.tools.api[k] });
  const N = 3, FIRST = 3, CHASE = 2.1, SWELL = 0.95;    // гейзеров; с: плывёт за ракеткой (в первый раз дольше — успеть прочесть), вспухает
  const RISE = 0.2, HOLD = 0.8, FALL = 0.55;             // с: столб взлетает, стоит, опадает
  const V = 620, HALF = 27, TURN = 12;                   // px/s — быстрее облако не плывёт; полуширина столба; рад/с — так он заворачивает мяч вверх
  const WATER = [0.45, 0.85, 1];
  const Sea = AK.GeodeSea = { N, SWELL, RISE, HOLD, FALL, HALF };

  // k — ярче или тусклее, r — ширина облака, n — сколько огоньков, spin — где они в своём хороводе, y — верх столба
  Sea.begin = (G, x) => ({ x, phase: 'born', p: 0, k: 0, r: 50, n: N, spin: 0, y: G.surfAt(x), hit: null, fade: 0, done: false });
  Sea.wake = (G, q) => { q.phase = 'chase'; q.p = CHASE - FIRST; api.sfx('seaWake', api.pan(q.x)); api.wave(q.x, G.surfAt(q.x), 200, true); };

  // Нижний край многоугольника (x0, y0, x1, y1, …) на вертикали x
  function bottom(v, x) {
    let y = -1e9;
    for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) if ((v[i] <= x) !== (v[j] <= x)) y = Math.max(y, lerp(v[i + 1], v[j + 1], (x - v[i]) / (v[j] - v[i])));
    return y;
  }
  // Во что упрётся столб над x: кусок (k), статуя (part), отвалившаяся глыба (body) или потолок
  const above = Sea.above = (G, x) => {
    const g = G.geode, to = { y: G.T + 6, k: null, part: null, body: null };
    const see = (y, what, o) => { if (y > to.y) { to.k = to.part = to.body = null; to.y = y; to[what] = o; } };
    for (const k of g.cells) if (k.alive && !k.ghost && Math.abs(k.x - x) < k.rad + 12) for (const d of [-11, 0, 11]) see(bottom(k.world, x + d), 'k', k);
    for (const k of g.parts) { const d = k.circle ** 2 - (k.x - x) ** 2; if (!k.ghost && d > 0) see(k.y + Math.sqrt(d), 'part', k); }
    for (const b of g.falls) if (!b.over && !b.wet && Math.abs(b.x - x) < b.r * 0.8) see(b.y + b.r * 0.55, 'body', b);
    return to;
  };

  const aimed = G => G.balls.some(b => b.precise && !b.stuck && !b.grip);
  function impact(G, q) {
    for (let i = 0; i < 6 && (q.hit.k?.slag || q.hit.k?.ice); i++) { api.hurt(q.hit.k, 9, q.x, q.hit.y, 0, -520); q.hit = above(G, q.x); } // стекло и лёд — не преграда
    const { k, part, body } = q.hit, x = q.x, y = q.hit.y;
    api.shake(k || body ? 8 : 4);
    for (let i = 0; i < 44; i++) { const s = i % 2 ? 1 : -1; api.goo(x + s * rnd.range(4, 26), y + rnd.range(4, 18), s * rnd.range(40, 420), rnd.range(-90, 200), rnd.range(1.2, 3.4), WATER); }
    if (body) { shatter(G, body, null, { px: x, py: y }); return; }
    if (part) { Z.ring(G, part, null); return; }
    if (!k) return;
    const near = CELLS[k.pz.geo].near.map(([j]) => G.geode.cells[j]).filter(o => o.alive && !o.ghost && o.kind !== 'quartz' && Math.abs(o.x - x) < 64).sort((a, b) => b.y - a.y).slice(0, 2);
    api.dust(x, y, 46, [0.5, 0.6, 0.66]);
    api.hurt(k, k.hp, x, y, 0, -520);
    for (const o of near) if (o.alive) api.hurt(o, 1, o.x, y, 0, -260); // соседи треснули
  }

  // Шаг; true — море успокоилось
  Sea.step = (G, q, dt) => {
    const Wt = AK.Water, wait = aimed(G), P = G.paddle, surf = G.surfAt(q.x);
    q.spin += dt * (q.phase === 'swell' ? 7 : 1.7);
    const bright = q.phase === 'born' ? 0.55 : q.phase === 'calm' ? 0 : q.phase === 'swell' ? 1.25 : 0.55 + 0.15 * q.n;
    q.k += (bright - q.k) * (1 - Math.exp(-dt * (q.phase === 'calm' ? 1.1 : 2.6)));
    q.r += ((q.phase === 'swell' ? 62 : q.phase === 'calm' ? 210 : 118) - q.r) * (1 - Math.exp(-dt * (q.phase === 'calm' ? 0.9 : 2.4)));
    if (q.phase === 'born' || q.phase === 'calm') return q.phase === 'calm' && q.k < 0.01;
    if (q.phase === 'chase' || (q.phase === 'swell' && q.p < 0.2)) q.x = clamp(q.x + clamp((P.x - q.x) * 5, -V, V) * dt, G.L + 34, G.R - 34);
    if (q.phase === 'jet') return jet(G, q, dt, wait, surf);
    if (wait) return false;
    q.p += dt;
    if (q.phase === 'chase') { if (q.p > CHASE) { q.phase = 'swell'; q.p = 0; api.sfx('seaSwell', api.pan(q.x)); } return false; }
    const f = q.p / SWELL;
    if (Wt.on) Wt.push(q.x, surf + 5, 1.5 * f, 26 + 16 * f, 0.05 * f);
    if (rnd() < dt * 60 * f) AK.Deep.bubble(q.x + rnd.range(-24, 24), surf + rnd.range(24, 90), rnd.range(1.4, 4));
    if (f < 1) return false;
    q.phase = 'jet'; q.p = 0; q.n--; q.fade = 0; q.done = false; q.y = surf; q.hit = above(G, q.x);
    api.sfx('geyser', api.pan(q.x)); api.shake(5);
    if (Wt.on) Wt.splash(q.x, surf, 1.3, 26);
    return false;
  };
  function jet(G, q, dt, wait, surf) {
    const Wt = AK.Water;
    if (q.p < RISE || !wait) q.p = wait ? Math.min(q.p + dt, RISE - 1e-3) : q.p + dt;
    if (q.done) { const to = above(G, q.x).y, d = to - q.hit.y; q.hit.y += clamp(d, -900 * dt, 2400 * dt); } // выбил — и дотянулся до следующего
    q.y = lerp(surf, q.hit.y, smooth(clamp(q.p / RISE, 0, 1)));
    if (q.p >= RISE && !q.done) { q.done = true; impact(G, q); }
    q.fade = clamp((q.p - RISE - HOLD) / FALL, 0, 1);
    const on = 1 - q.fade;
    if (Wt.on) { Wt.push(q.x, surf + 4, 1.6 * on, 24, 0.1 * on); if (rnd() < dt * 12 * on) Wt.splash(q.x + rnd.range(-20, 20), surf, 0.4, 14); }
    if (q.done && rnd() < dt * 70 * on) { const s = rnd() < 0.5 ? -1 : 1; api.goo(q.x + s * rnd.range(10, 34), q.y + rnd.range(4, 20), s * rnd.range(30, 230), rnd.range(-40, 120), rnd.range(1.2, 3), WATER); }
    if (q.fade < 1) return false;
    q.phase = q.n ? 'chase' : 'calm'; q.p = 0;
    if (!q.n) api.sfx('foal', api.pan(q.x));
    return false;
  }

  // Столб несёт мяч вверх: на сколько рад/с повернуть его скорость
  Sea.up = q => q.phase === 'jet' && q.fade < 0.5;
  Sea.bend = (G, q, b) => {
    if (!Sea.up(q) || Math.abs(b.x - q.x) > HALF || b.y < q.hit.y || b.y > G.surfAt(q.x) + 30) return 0;
    const a = -Math.PI / 2 - Math.atan2(b.vy, b.vx);
    return Math.atan2(Math.sin(a), Math.cos(a)) * TURN;
  };
  Sea.reach = (G, q, x, y, dx, dy, step) => { const low = G.surfAt(q.x) + 30; for (let s = step; s < 1000; s += step) { const v = y + dy * s; if (Math.abs(x + dx * s - q.x) <= HALF && v >= q.hit.y && v <= low) return s; } return Infinity; };
  // Где сейчас огонёк i из q.n: кружат в облаке вокруг его середины; во вздутии стягиваются
  Sea.spark = (q, i) => { const a = q.spin + i * TAU / Math.max(1, q.n), w = q.phase === 'swell' ? 1 - 0.7 * clamp(q.p / SWELL, 0, 1) : 1; return [Math.cos(a) * 46 * w, 34 + Math.sin(a) * 12 * w]; };
})(window.AK);
