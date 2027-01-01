'use strict';
// Бамперы, как в пинболе (gear.js, levels.js). Мяч от них отлетает пулей и уносит заряд: кирпичу, в который он попадёт
// следующим, достаётся вдвое сильнее, а от него молния бьёт соседей — столько, сколько бамперов мяч задел подряд.
// На обычном уровне бамперы стоят тройкой среди кирпичей, и каждый, пока его не задели, погашен; горят все три —
// джекпот: волна, бонус и очки, и всё сначала. В головоломке бампер отражает мяч ровно, как круглое зеркало, а зарядом
// пробивают щит сердца (shield в puzzle.js).
(function (AK) {
  const { U, P, Gear } = AK;
  const { TAU } = U;
  const CX = 360;
  const KICK = 1.65;          // во сколько раз быстрее обычного мяч отлетает; дальше его гасит regulate (game.js)
  const CHARGE = 3;           // больше трёх зарядов мяч не несёт
  const REACH = 190;          // px: дальше молния не достаёт
  const JACKPOT = 500, STRUCK = 4, REST = 8; // очки; скольких кирпичей достаёт; с: столько после него бамперы не зажигаются
  const HUES = [[0.25, 0.85, 1], [1, 0.32, 0.72], [1, 0.8, 0.22]];

  const Bumper = AK.Bumper = { CHARGE, REACH, JACKPOT, HUES };
  const api = () => Gear.api;

  // Молния: ломаная от точки к точке, живёт четверть секунды
  Bumper.arc = (G, x0, y0, x1, y1, col) => {
    const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 16)), pts = [];
    const nx = (y1 - y0) / n, ny = (x0 - x1) / n;
    for (let i = 0; i <= n; i++) { const k = i && i < n ? (Math.random() - 0.5) * 1.5 : 0; pts.push(x0 + (x1 - x0) * i / n + nx * k, y0 + (y1 - y0) * i / n + ny * k); }
    G.arcs.push({ pts, t: 0, col });
  };
  const target = (G, k) => k.alive && !k.ghost && !k.boss && !k.gear?.k && !G.isFixed(k);
  // Заряженный мяч ударил кирпич k: молния бежит к ближайшим соседям, по одному на заряд
  Bumper.zap = (G, b, k) => {
    const n = b.volt, col = HUES[b.hue || 0];
    b.volt = 0;
    const near = G.bricks.filter(q => q !== k && target(G, q)).map(q => ({ q, d: Math.hypot(q.x - k.x, q.y - k.y) })).filter(o => o.d < REACH + k.rad).sort((a, c) => a.d - c.d).slice(0, n);
    for (const { q } of near) {
      Bumper.arc(G, k.x, k.y, q.x, q.y, col);
      api().hurt(q, 1, q.x, q.y, (q.x - k.x) * 2, (q.y - k.y) * 2);
      api().sparks(q.x, q.y, 8, col, 320);
    }
    api().sfx('volt', api().pan(k.x), n);
    AK.Lamps.flash(G, 0.6);
  };

  function step(G, g, dt) {
    g.t += dt;
    g.pop = Math.max(0, g.pop - dt * 3.6);
    g.rest = Math.max(0, g.rest - dt);
    if (g.burst > 0 && (g.burst = Math.max(0, g.burst - dt)) === 0) g.lit = false;
  }

  Gear.add('bumper', {
    hint: () => AK.T('Light all three bumpers. They charge the ball'),
    build(out, rng, { q, ball, at }) {
      const r = 25 * q, dx = r + 3.2 * ball, dy = 2 * r + 0.8 * ball, x = at ? at.x : CX + rng.range(-120, 120), y = at ? at.y : 300, up = rng.chance(0.5) ? 1 : -1;
      [[-dx, up * dy / 2], [dx, up * dy / 2], [0, -up * dy / 2]].forEach(([u, v], i) => {
        out.specs.push({ x: x + u, y: y + v, ang: 0, key: [750, i], t: 0, prio: 9, kind: 'bumper', hp: 1, circle: r, local: P.ngon(20, r), gear: { type: 'bumper', hue: i, q } });
      });
      const zx = dx + r + 2.6 * ball, zy = dy / 2 + r + 2.6 * ball;
      out.zones.push({ x0: x - zx, x1: x + zx, y0: y - zy, y1: y + zy });
    },
    start(G, g) { Object.assign(g, { pop: 0, lit: false, burst: 0, rest: 0, hue: g.hue || 0 }); },
    step,
    hit(G, g, k, ball) {
      if (!ball) return;
      const A = api(), sp = Math.hypot(ball.vx, ball.vy) || 1, d = Math.hypot(ball.x - g.x, ball.y - g.y) || 1, nx = (ball.x - g.x) / d, ny = (ball.y - g.y) / d;
      g.pop = 1;
      // в головоломке один и тот же бампер дважды подряд не заряжает: надо перебрасывать мяч между ними
      if (!k.pz || !ball.volt || ball.bumped !== k) ball.volt = Math.min(CHARGE, (ball.volt || 0) + 1);
      ball.hue = g.hue; ball.bumped = k;
      A.sparks(ball.x - nx * ball.r, ball.y - ny * ball.r, 14, HUES[g.hue], 420, nx, ny, 0.9);
      A.wave(g.x, g.y, 70);
      if (k.pz) { // головоломка: скорость прежняя, луч прицела обещал ровно это
        A.sfx('bump', A.pan(g.x), ball.volt);
        if (k.pz.fires) AK.Puzzle.lamp(G, k);
        if (G.focus) AK.Focus.enter(G, k); // от бампера можно прицелиться заново
        return;
      }
      const v = A.speed() * KICK;
      // от ракетки до бампера мяч мог прийти почти по касательной: толкает и от середины
      const x = ball.vx / sp + nx * 0.55, y = ball.vy / sp + ny * 0.55, n = Math.hypot(x, y) || 1;
      ball.vx = x / n * v; ball.vy = y / n * v;
      const all = G.gears.filter(o => o.type === 'bumper');
      const fresh = !g.lit && !g.burst && !g.rest;
      if (fresh) g.lit = true;
      const lit = all.filter(o => o.lit).length;
      A.sfx('bump', A.pan(g.x), fresh ? lit : ball.volt);
      if (!G.demo) { const pts = 25 * lit; G.score += pts; A.popup(g.x, pts, 1, HUES[g.hue], g.y - g.k.circle - 8); }
      if (!fresh || lit < all.length) return;
      // джекпот
      const cx = all.reduce((s, o) => s + o.x, 0) / all.length, cy = all.reduce((s, o) => s + o.y, 0) / all.length;
      for (const o of all) { o.burst = 1.1; o.rest = REST; o.pop = 1; A.wave(o.x, o.y, 200); for (const o2 of all) if (o2 !== o) Bumper.arc(G, o.x, o.y, o2.x, o2.y, HUES[o.hue]); }
      const near = G.bricks.filter(q => target(G, q)).map(q => ({ q, d: Math.hypot(q.x - cx, q.y - cy) })).sort((a, c) => a.d - c.d).slice(0, STRUCK);
      near.forEach(({ q }, i) => { const o = all[i % all.length]; Bumper.arc(G, o.x, o.y, q.x, q.y, HUES[o.hue]); api().hurt(q, 1, q.x, q.y, (q.x - cx) * 2, (q.y - cy) * 2); });
      A.shake(9);
      A.sfx('jackpot', A.pan(cx));
      A.drop(null, cx, cy, 0);
      if (!G.demo) { G.score += JACKPOT; AK.UI.banner(AK.T('JACKPOT'), '+' + JACKPOT, 1.6); }
    },
  });
})(window.AK);
