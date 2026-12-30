'use strict';
// Липкая ракетка: бонус покрывает её присосками осьминога. Мяч прилипает там, где коснулся, — ракетку можно подвести и
// пустить его самому, туда, куда показывает пунктир; куда он полетит, решает место, которым его поймали: к краю — положе.
// Не пустил за HOLD секунд — щупальца устанут и отпустят сами. На каменной ракетке и под коркой лавы присоски не держат.
// Рыба-прилипала (pals.js) спасённый мяч кладёт на ракетку. Мяч на присосках — b.stuck с полем b.held: сколько ещё удержат.
(function (AK) {
  const { U } = AK, { clamp, TAU, lerp } = U;
  const TIME = 14, HOLD = 2.6;       // с: бонус; сколько держат мяч
  const FAN = 0.95, DRIFT = 0.0006;  // рад: насколько косо уходит мяч с самого края; сколько добавляет ход ракетки
  const PLUMB = 0.082;               // рад: строго вверх мяч не летает (regulate в game.js) — и пунктир туда не показывает
  const TIRED = 0.9;                 // с: за столько до броска щупальца начинают соскальзывать
  const HOP = 0.55, ARC = 78;        // с, px: рыба кладёт мяч на ракетку — дугой над ней
  const COL = [0.74, 0.42, 1];
  const Sticky = AK.Sticky = { TIME, HOLD, COL };
  let api = null, goo = 0, wasT = 0;
  Sticky.init = a => { api = a; };

  Sticky.on = G => G.pw.sticky > 0 && !G.focus && !G.cav && !(G.paddle.stone > 0) && !(G.paddle.crust > 0);
  // Высота, на которой мяч лежит в off px от середины: у торцов ракетка закругляется
  const rest = (p, b, off) => { const l = p.r + b.r + 0.5, d = Math.max(0, Math.abs(off) - p.hw); return p.y - Math.sqrt(Math.max(l * l - d * d, 0)); };
  // Свободное место рядом с off: мячи не ложатся друг в друга
  function seat(G, b, off) {
    const p = G.paddle, lim = p.hw + p.r * 0.35, taken = G.balls.filter(o => o !== b && o.stuck).map(o => o.seat ?? o.off), gap = b.r * 2 + 2;
    const free = x => taken.every(t => Math.abs(t - x) >= gap - 0.01), at = clamp(off, -lim, lim);
    if (free(at)) return at;
    const spots = taken.flatMap(t => [t - gap, t + gap]).filter(x => Math.abs(x) <= lim && free(x)).sort((x, y) => Math.abs(x - at) - Math.abs(y - at));
    return spots[0] ?? at;
  }
  function hold(G, b, off) {
    b.stuck = true; b.held = HOLD; b.off = off; b.seat = seat(G, b, off);
    b.vx = b.vy = b.w = 0; b.rise = b.straight = false; b.pierce = b.keen = 0; b.trail.length = 0;
  }
  Sticky.grab = (G, b) => {
    const p = G.paddle;
    hold(G, b, b.x - p.x);
    api.sfx('stick', api.pan(b.x));
    api.sparks(b.x, b.y + b.r, 7, COL, 170, 0, -1, 1.3);
    AK.Pals.tell('stick', () => [AK.T('CAUGHT!'), AK.T('Aim with the paddle and let it go')]);
  };
  // Рыба-прилипала подбросила мяч на ракетку: по дороге его никто не трогает
  Sticky.toss = (G, b) => { hold(G, b, 0); b.hop = { t: 0, x: b.x, y: b.y }; };
  // Мяч на ракетке за шаг dt; true — отпустили, пора лететь
  Sticky.ride = (G, b, dt) => {
    const p = G.paddle;
    b.seat = clamp(b.seat, -p.hw - p.r * 0.35, p.hw + p.r * 0.35);
    b.off += (b.seat - b.off) * (1 - Math.exp(-dt * 16));
    b.vx = p.vx; b.vy = 0; b.ang += p.vx * dt * 0.004;
    const y = rest(p, b, b.off);
    if (b.hop) {
      const h = b.hop, u = Math.min(1, (h.t += dt) / HOP), top = Math.min(h.y, y) - ARC;
      // вверх мимо ракетки и сверху на неё
      const k = Math.sqrt(Math.max(h.y - top, 0)) / (Math.sqrt(Math.max(h.y - top, 0)) + Math.sqrt(y - top));
      b.x = lerp(h.x, p.x + b.off, u * u * (3 - 2 * u));
      b.y = u < k ? top + (h.y - top) * (1 - u / k) ** 2 : top + (y - top) * ((u - k) / (1 - k)) ** 2;
      if (u < 1) return false;
      b.hop = null;
      api.sfx('stick', api.pan(b.x));
      return false;
    }
    b.x = p.x + b.off; b.y = y;
    return G.state === 'play' && (b.held -= dt) <= 0;
  };
  // Куда полетит мяч с ракетки: этим же путём идёт пунктир
  Sticky.angle = (G, b) => {
    const p = G.paddle, drift = clamp(p.vx * DRIFT, -0.45, 0.45), off = clamp(b.off / (p.hw + p.r), -1, 1);
    if (b.held === undefined) return -Math.PI / 2 + drift + off * 0.35; // обычная подача
    const a = drift + off * FAN;
    return -Math.PI / 2 + (Math.abs(a) < PLUMB ? U.sign(a) * PLUMB : a);
  };
  Sticky.free = b => { b.held = undefined; b.seat = undefined; b.hop = null; b.pop = 0.16; }; // pop — ещё миг за мячом тянется щупальце

  // ---------- Вид ----------
  const mix = (a, b, k) => a + (b - a) * k;
  // Щупальце: от корня дугой к кончику; pts(u) → [x, y], w(u) — толщина, side — с какой стороны от него мяч: там присоски
  function arm(R, pts, w, side, a) {
    const N = 18;
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i <= N; i++) {
      const u = i / N, [x, y] = pts(u), r = w(u);
      if (!pass) { R.color(0.2, 0.07, 0.36, a); R.disc(x, y, r + 0.7); }
      else if (pass === 1) { R.color(mix(0.5, 0.92, u), mix(0.22, 0.6, u), mix(0.88, 1, u), a); R.disc(x, y, r); }
      else if (i % 3 === 1 && i > 3) {
        const [x2, y2] = pts(Math.min(1, u + 0.03)), l = Math.hypot(x2 - x, y2 - y) || 1, nx = (y2 - y) / l * side, ny = -(x2 - x) / l * side;
        R.color(1, 0.9, 1, a); R.disc(x + nx * r * 0.55, y + ny * r * 0.55, r * 0.42);
      }
    }
  }
  // Присоска: ножка-колокол, светлый край чашки и тёмное дно с бликом
  const oval = new Float32Array(32), bell = new Float32Array(20);
  function ring(x, y, rx, ry, a) { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 16; i++) { const f = i / 16 * TAU, u = Math.cos(f) * rx, v = Math.sin(f) * ry; oval[i * 2] = x + u * c - v * s; oval[i * 2 + 1] = y + u * s + v * c; } return oval; }
  function cup(R, x, y, s, h, a) {
    const H = 12.5 * s * h, tx = x + Math.sin(a) * H, ty = y - Math.cos(a) * H;
    for (let i = 0; i < 5; i++) { const u = i / 4, w = (4.2 + 3.4 * u * u) * s; bell[i * 2] = mix(x, tx, u) - w; bell[i * 2 + 1] = bell[18 - i * 2 + 1] = mix(y, ty, u); bell[18 - i * 2] = mix(x, tx, u) + w; }
    R.color(0.34, 0.12, 0.6, 1); R.color2(0.78, 0.44, 1, 1); R.polyShade(bell, x - 2 * s, y - H * 0.5, -0.45, -0.89, 0.7);
    R.color(1, 0.78, 1, 1); R.poly(ring(tx, ty, 7.6 * s, 3.5 * s, a));
    R.color(0.36, 0.1, 0.5, 1); R.poly(ring(tx, ty + 0.3 * s, 5.2 * s, 2 * s, a));
    R.color(1, 0.92, 1, 0.9); R.poly(ring(tx - 4.6 * s, ty - 1.5 * s, 1.7 * s, 0.7 * s, a - 0.3));
  }
  Sticky.draw = (g, t) => {
    const R = AK.R, p = g.paddle, dt = clamp(t - wasT, 0, 0.1), q = p.r / 11, on = g.pw.sticky > 0;
    wasT = t;
    goo += ((on ? 1 : 0) - goo) * (1 - Math.exp(-dt * 9));
    const held = g.balls.some(b => b.stuck && b.held !== undefined || b.pop > 0);
    if (goo < 0.02 && !held) return;
    const end = on && g.pw.sticky < 2.5 ? 0.62 + 0.38 * Math.sin(g.pw.sticky * 9) : 1, up = goo * end;
    if (up > 0.02) {
      R.lit(0); R.color(COL[0], COL[1], COL[2], 0.2 * up, 1); R.soft(p.x, p.y - p.r, p.hw * 0.9 + 26 * q);
      R.lit(R.gi ? 0.7 : 0);
      // ряд присосок по верхнему краю: чашечки разного роста, дышат по очереди; под мячом сплющены
      const n = Math.max(5, Math.round(p.hw * 2 / (17 * q))), span = p.hw + p.r * 0.3;
      for (let i = 0; i < n; i++) {
        const off = ((i + 0.5) / n * 2 - 1) * span, d = Math.max(0, Math.abs(off) - p.hw), tilt = off / span * 0.35;
        let s = (0.86 + 0.14 * Math.sin(i * 2.3)) * up * q, h = 1 + 0.16 * Math.sin(t * 3.1 - i * 0.9);
        for (const b of g.balls) if (b.stuck && b.held !== undefined && !b.hop) h *= 1 - 0.6 * Math.max(0, 1 - Math.abs(b.off - off) / (b.r * 1.3));
        cup(R, p.x + off, p.y - Math.sqrt(p.r * p.r - d * d) + 1.5 * q, s, h, tilt);
      }
      R.lit(0);
    }
    R.lit(R.gi ? 0.4 : 0);
    for (const b of g.balls) {
      const caught = b.stuck && b.held !== undefined && !b.hop;
      if (!caught && !(b.pop > 0)) continue;
      if (b.pop > 0) b.pop -= dt;
      const tired = caught ? clamp(1 - b.held / TIRED, 0, 1) : 1, a = caught ? 1 : clamp(b.pop / 0.16, 0, 1), r = b.r;
      // два щупальца обнимают мяч; устали — дрожат и соскальзывают
      const x0 = caught ? b.x : p.x + (b.seat0 ?? 0), y0 = caught ? b.y + r : p.y - p.r;
      b.seat0 = caught ? b.off : b.seat0;
      for (const side of [-1, 1]) {
        const shake = tired * Math.sin(t * 46 + side) * 1.1, grip = 2.05 - 1.1 * tired;
        const pts = u => {
          if (!caught) { const w = Math.sin(u * 7 - t * 30) * 2.5 * u; return [x0 + side * (r * 1.5 - u * 2) + w, y0 - u * r * 2.4 * a]; } // отпустили — распрямились
          // корень — на ракетке сбоку от мяча, дальше вокруг него снизу вверх, а самый кончик завивается наружу
          const f = Math.PI / 2 - side * (0.62 + u * grip), curl = Math.max(0, u - 0.72) / 0.28, l = r + (5.2 * (1 - u) + 2.4) * q + curl * curl * 4.5 * q + tired * 4 * u;
          return [b.x + Math.cos(f) * l + shake * u, b.y + Math.sin(f) * l + shake * 0.6 * u];
        };
        arm(R, pts, u => (3.7 - 2.5 * u) * q, side, a);
      }
    }
    R.lit(0);
  };
  // Значок бонуса: мяч, который обняли два щупальца
  Sticky.icon = (R, x, y, q) => {
    R.disc(x, y - 1.6 * q, 3.2 * q);
    for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
      const u = i / 7, f = Math.PI / 2 - side * (0.1 + u * 1.95), l = (6 - 0.3 * u) * q;
      R.disc(x + Math.cos(f) * l, y - 1.2 * q + Math.sin(f) * l, (1.35 - 0.6 * u) * q);
    }
  };
})(window.AK);
