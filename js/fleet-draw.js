'use strict';
// Как выглядят корабли («Крушение»): рама отсека, опоры, пушки, луч прицела и заряд. Корпус за ними рисует renderer.js, сами плиты —
// обычные кирпичи (draw.js). Правила — pods.js и guns.js, чертежи — fleet.js. Зайчик на воде и дуга над ракеткой — те же, что у
// зеркального шара (disco-volley-draw.js): голубой — отобьёт, красный — надколет, бледный — мимо.
(function (AK) {
  const { R, U, Rays } = AK, { clamp, TAU, lerp, smooth } = U;
  const Z = AK.FleetDraw = {};
  const ease = u => smooth(clamp(u, 0, 1)), own = (i, k) => U.hash(i, k, 37), mix = (a, b, k) => lerp(a, b, k);
  const AMBER = [1, 0.62, 0.16], RED = [1, 0.2, 0.12], HOT = [1, 0.62, 0.28], ICE = [0.45, 0.95, 1];
  const metal = () => R.lit(R.gi ? 0.9 : 0), flat = () => R.lit(0);
  // Точка отсека q: (x, y) — от его середины; дрожит, пока скрипит
  let ox = 0, oy = 0;
  const X = (q, x, y) => q.x + q.dx + x * q.c - y * q.s + ox, Y = (q, x, y) => q.y + q.dy + x * q.s + y * q.c + oy;
  const bolt = (x, y, r) => { R.color(0.03, 0.035, 0.05, 0.9); R.disc(x + 0.8, y + 1.2, r * 1.2); R.color(0.52, 0.56, 0.64, 1); R.disc(x, y, r); R.color(0.86, 0.9, 0.96, 0.8); R.disc(x - r * 0.3, y - r * 0.35, r * 0.4); };

  // ---------- Рама отсека ----------
  // Тёмная стальная коробка за плитами: пока отсек цел, видны одни края, а разбил плиты — остаются рёбра
  const ring = new Float32Array(40);
  function rounded(q, w, h, r) {
    let i = 0;
    for (const [sx, sy, a] of [[1, -1, -Math.PI / 2], [1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI]]) for (let j = 0; j < 5; j++) { const b = a + j / 4 * Math.PI / 2, x = sx * (w - r) + r * Math.cos(b), y = sy * (h - r) + r * Math.sin(b); ring[i++] = X(q, x, y); ring[i++] = Y(q, x, y); }
    return ring;
  }
  function frame(q, tint, t) {
    const w = q.hw + 3, h = q.hh + 4, a = clamp((AK.Pods.SINK - q.sink) / 1.1, 0, 1);
    if (a <= 0) return;
    metal();
    R.color(0.012, 0.016, 0.026, 0.55 * a); ox += 4; oy += 6; R.poly(rounded(q, w, h, 9)); ox -= 4; oy -= 6;
    R.color(0.19 * tint[0], 0.21 * tint[1], 0.25 * tint[2], a); R.poly(rounded(q, w, h, 9));
    R.color(0.045, 0.055, 0.075, a); R.poly(rounded(q, w - 4.5, h - 4.5, 6));
    // рёбра: косынки от углов к середине и поперечина
    const n = Math.max(1, Math.round(q.hw / 60));
    for (let i = 0; i < n; i++) {
      const x0 = -q.hw + 2 * q.hw * i / n + 6, x1 = -q.hw + 2 * q.hw * (i + 1) / n - 6;
      for (const [y0, y1] of [[-q.hh + 5, q.hh - 5], [q.hh - 5, -q.hh + 5]]) {
        R.color(0.10 * tint[0], 0.115 * tint[1], 0.14 * tint[2], a); R.line(X(q, x0, y0), Y(q, x0, y0), X(q, x1, y1), Y(q, x1, y1), 7);
        R.color(0.20 * tint[0], 0.22 * tint[1], 0.26 * tint[2], 0.8 * a); R.line(X(q, x0, y0 - 1.5), Y(q, x0, y0 - 1.5), X(q, x1, y1 - 1.5), Y(q, x1, y1 - 1.5), 2);
      }
    }
    if (a < 1) return;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) bolt(X(q, sx * (w - 3.2), sy * (h - 3.2)), Y(q, sx * (w - 3.2), sy * (h - 3.2)), 2.5);
  }

  // ---------- Опора ----------
  // Гидравлический упор: толстая гильза сверху, шток снизу, по шарниру на концах. Огонёк на нём — сюда бить: пока опор две, он янтарный,
  // осталась одна — красный и частит
  function tube(x0, y0, x1, y1, w, c) {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w;
    R.color(c * 0.22, c * 0.25, c * 0.30, 1); R.color2(c * 1.0, c * 1.05, c * 1.15, 1);
    R.quadG(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx * 0.25, y1 - ny * 0.25, x0 - nx * 0.25, y0 - ny * 0.25);
    R.color(c * 1.0, c * 1.05, c * 1.15, 1); R.color2(c * 0.18, c * 0.20, c * 0.25, 1);
    R.quadG(x0 - nx * 0.25, y0 - ny * 0.25, x1 - nx * 0.25, y1 - ny * 0.25, x1 - nx, y1 - ny, x0 - nx, y0 - ny);
  }
  Z.beam = (k, t, show) => {
    const q = k.pod, c = Math.cos(k.ang), s = Math.sin(k.ang), h = k.ey + 3, w = k.ex * show, j = q.jit > 0.02 ? q.jit * 1.3 * Math.sin(t * 71 + k.bx) : 0, at = v => [k.x - v * s + j, k.y + v * c];
    const [xa, ya] = at(-h), [xm, ym] = at(h * 0.05), [xb, yb] = at(h), last = q.held === 1 && !q.solo, hurt = k.hp < k.maxHp;
    metal();
    R.color(0.01, 0.014, 0.022, 0.5); R.line(xa + 3, ya + 4, xb + 3, yb + 4, w * 1.9);
    tube(xm, ym, xb, yb, w * 0.62, 1.15); tube(xa, ya, xm, ym, w, 0.78);
    R.color(0.05, 0.06, 0.08, 1); R.line(xm - c * w, ym - s * w, xm + c * w, ym + s * w, 4);
    bolt(xa, ya, w * 0.62); bolt(xb, yb, w * 0.62);
    flat();
    const e = last ? RED : AMBER, on = last ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 11)) ** 2 : 0.55 + 0.45 * Math.sin(t * 3.2 + k.bx * 0.05), [xl, yl] = at(-h * 0.45);
    R.color(e[0], e[1], e[2], 0.85 * on * show, 1); R.soft(xl, yl, w * 3.4); R.color(e[0], e[1], e[2], 0.22 * on * show, 1); R.line(xa, ya, xb, yb, w * 1.7); R.color(mix(e[0], 1, 0.4), mix(e[1], 1, 0.4), mix(e[2], 1, 0.4), (0.4 + 0.6 * on) * show, 1); R.disc(xl, yl, w * 0.5);
    if (hurt) for (let i = 0; i < 7; i++) { const v = h * (own(i, 1) * 1.6 - 0.8), u = w * (own(i, 2) * 1.4 - 0.7), g = 0.5 + 0.5 * Math.sin(t * 13 + i * 2); const [x, y] = at(v); R.color(1, 0.5, 0.18, 0.7 * g, 1); R.disc(x + c * u, y + s * u, 1.3 + own(i, 3)); R.color(1, 0.45, 0.12, 0.25 * g, 1); R.soft(x + c * u, y + s * u, 8); }
    if (k.flash > 0) { R.color(1, 0.95, 0.85, 0.7 * k.flash, 1); R.line(xa, ya, xb, yb, w * 2); }
  };

  // ---------- Пушка ----------
  // Башенка под днищем: полушарие на вертлюге и два коротких ствола, которые следят за ракеткой
  Z.gun = (g, k, t, show) => {
    const s = g.mine.guns.shots.find(o => o.k === k && o.on && !o.gone), G = AK.Guns, r = k.circle * show, u = s ? clamp(s.t / G.AIM, 0, 1) : 0, hot = s ? (s.still ? 1 : 0.55 * ease(u)) : 0;
    const want = s ? Math.atan2(g.paddle.y - k.y, s.x - k.x) : Math.PI / 2 + 0.5 * Math.sin(t * 0.7 + k.bx), a = k.aim = k.aim === undefined ? want : k.aim + (want - k.aim) * 0.12, c = Math.cos(a), n = Math.sin(a), back = 4 * k.flash;
    metal();
    R.color(0.06, 0.07, 0.09, 1); R.disc(k.x, k.y - r * 0.55, r * 0.85); // вертлюг
    for (const d of [-1, 1]) { const px = k.x - n * d * r * 0.40, py = k.y + c * d * r * 0.40; tube(px + c * (r * 0.3 - back), py + n * (r * 0.3 - back), px + c * (r * 1.42 - back), py + n * (r * 1.42 - back), r * 0.27, 0.9); }
    R.color(0.10, 0.11, 0.14, 1); R.disc(k.x, k.y, r); R.color(0.34, 0.38, 0.45, 1); R.disc(k.x - r * 0.06, k.y - r * 0.08, r * 0.84); R.color(0.58, 0.63, 0.72, 0.55); R.disc(k.x - r * 0.22, k.y - r * 0.26, r * 0.5);
    flat();
    const e = k.hp < k.maxHp ? RED : AMBER, live = 0.4 + 0.25 * Math.sin(t * 2.4 + k.by);
    R.color(mix(e[0], 1, hot * 0.5), mix(e[1], 1, hot * 0.5), mix(e[2], 1, hot * 0.5), live + hot * 0.6, 1); R.disc(k.x, k.y, r * 0.30); R.color(e[0], e[1], e[2], 0.3 * live + 0.5 * hot, 1); R.soft(k.x, k.y, r * 1.6);
    if (hot > 0 || k.flash > 0) { const x = k.x + c * r * 1.5, y = k.y + n * r * 1.5, v = Math.max(hot, k.flash); R.color(1, 0.55, 0.2, 0.8 * v, 1); R.soft(x, y, r * (0.8 + 1.1 * v)); R.color(1, 0.92, 0.75, v, 1); R.disc(x, y, r * 0.24 * (1 + v)); }
  };
  // Кирпич — деталь корабля? Рисуем её сами (draw.js)
  Z.brick = (g, k, t, show) => { if (k.beam) Z.beam(k, t, show); else if (k.gun) Z.gun(g, k, t, show); else return false; return true; };

  // ---------- Слои ----------
  Z.under = (g, t) => {
    const m = g.mine, tint = AK.Fleet.KINDS[m.name].hull;
    oy = m.scroll; ox = 0;
    for (const q of m.pods) {
      if (q.mode === 'over') continue;
      const j = q.jit * 1.6; ox = q.mode === 'creak' ? j * Math.sin(t * 67 + q.ph) : 0;
      frame(q, q.ship === m.ship ? tint : [1, 1, 1], t);
    }
    ox = oy = 0;
  };
  Z.over = (g, t) => {
    const m = g.mine, G = AK.Guns, Q = AK.VolleyDraw, p = g.paddle;
    flat();
    // где рухнет отсек: вода под ним горит красным
    for (const q of m.pods) {
      if ((q.mode !== 'creak' && q.mode !== 'fall') || q.wet || !q.bricks.some(k => k.alive)) continue;
      const x = q.x + q.dx, v = q.mode === 'creak' ? ease(Math.max(0, q.t) / 0.25) * (0.5 + 0.5 * Math.sin(t * 20) ** 2) : 1, n = 9;
      for (let i = 0; i < n; i++) { const u = 2 * (i + 0.5) / n - 1, y = Q.waterline(g, x + u * q.hw) + 2; R.color(1, 0.22, 0.12, 0.42 * v, 1); R.soft(x + u * q.hw, y, 30); R.color(1, 0.55, 0.35, 0.8 * v * (0.6 + 0.4 * Math.sin(t * 9 + i * 1.9)), 1); R.oval(x + u * q.hw + 4 * Math.sin(t * 3 + i), y + 3 * Math.sin(i * 2.3), q.hw / n * 0.8, 0, 0, 1.4); }
    }
    for (const s of m.guns.shots) {
      if (!s.on || s.over) continue;
      if (s.back) { charge(s, t, u => G.home(s, u), s.back, ICE); continue; }
      const c = Q.hue(g, s), y = Q.waterline(g, s.x), on = ease(s.t / 0.5), lock = ease((s.t - G.AIM) / G.LOCK), fly = clamp((s.t - G.AIM - G.LOCK) / G.FLY, 0, 1);
      if (!s.gone) { const a = s.k.aim ?? Math.PI / 2, r = s.k.circle * 1.5; Rays.haze(s.k.x + r * Math.cos(a), s.k.y + r * Math.sin(a), s.x, y, t, { col: [1, 0.5, 0.28], w: 3.5, w1: lerp(30, 17, lock), k: on * lerp(0.65, 1.2, lock), amp: 3, seed: s.k.bx }); flat(); }
      Q.spot(s.x, s.side + 2, y, c, on, lock, fly, t);
      if (s.gone) charge(s, t, u => G.path(s, u), fly, HOT);
    }
  };
  // Заряд: раскалённое ядро со следом; отбитый — голубой
  function charge(s, t, at, u, col) {
    flat(); u = clamp(u, 0, 1);
    for (let i = 10; i > 0; i--) {
      const v = u - i * 0.03; if (v <= 0) continue;
      const [x, y] = at(v), k = (1 - i / 11) ** 1.3; R.color(col[0], col[1], col[2], 0.5 * k, 1); R.soft(x, y, 7 + 14 * k);
      if (i % 2) { const f = Math.floor(t * 26); R.color(mix(col[0], 1, 0.5), mix(col[1], 1, 0.5), mix(col[2], 1, 0.5), 0.9 * k, 1); R.disc(x + 14 * (own(i, f) - 0.5), y + 10 * (own(i, f + 7) - 0.5), 0.8 + 1.5 * k); }
    }
    const [x, y] = at(u), r = 9 + 1.3 * Math.sin(t * 31);
    R.color(col[0], col[1], col[2], 1, 1); R.soft(x, y, 38); R.color(col[0], col[1], col[2], 1); R.disc(x, y, r); R.color(1, 0.97, 0.9, 1); R.disc(x - 1, y - 1, r * 0.6);
  }
  // Поверх ракетки
  Z.top = (g, t) => {
    const m = g.mine, p = g.paddle, k = m.guns.plate, G = AK.Guns;
    if (k < 0.02 || g.state === 'over') return;
    AK.VolleyDraw.shield(p, k, t);
    for (const s of m.guns.shots) if (s.on && !s.back && !s.over) AK.VolleyDraw.mark(p, s.x, AK.VolleyDraw.hue(g, s), ease(s.t / 0.5) * (0.35 + 0.65 * ease((s.t - G.AIM) / G.LOCK)));
  };
  // Свет: огни опор, дула, заряды
  Z.gi = (g, t) => {
    const m = g.mine;
    for (const q of m.pods) if (q.mode === 'hang') for (const k of q.beams) if (k.alive) { const e = q.held === 1 && !q.solo ? RED : AMBER; R.color(0.55 * e[0], 0.55 * e[1], 0.55 * e[2], 1); R.disc(k.x, k.y - k.ey * 0.4, 5); }
    for (const s of m.guns.shots) if (s.on && !s.over) { const [x, y] = AK.Guns.at(s), c = s.back ? ICE : HOT, v = s.gone ? 7 : s.still ? 3 : 1; R.color(v * c[0], v * c[1], v * c[2], 1); R.disc(x, y + (s.gone ? 0 : s.k.circle), 7); }
  };
})(window.AK);
