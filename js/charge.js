'use strict';
// Взрывной кирпич — капсула с нестабильным ядром: тёмный корпус, за стеклом раскалённая плазма, по бокам шевроны,
// направленные к ней (в круглом кирпиче — кольцом, как циферблат). Пока его не трогают, раз в пару секунд по шевронам
// к ядру пробегает огонёк, и оно вздрагивает: видно, что внутри и чем кончится. От удара капсула не рассыпается, а
// запускается: огни с двух концов бегут к ядру, корпус дрожит и трескается светом, вокруг сжимается кольцо; сошлись —
// взрыв (game.js arm). Сама капсула нарисована в шейдере (renderer.js cell), здесь — размеры и всё, что вокруг.
(function (AK) {
  const { U } = AK;
  const { TAU } = U;
  const C = AK.Charge = {};
  C.CASE = [0.2, 0.2, 0.245]; // цвет корпуса; k.color — цвет огня внутри

  // Капсула внутри кирпича: w, h — половины сторон, turn — длинной стороной поперёк, core — радиус ядра (как в шейдере)
  const GAP = 1.5; // px до края кирпича
  C.LONG = 1.35;   // вытянутая сильнее — с шевронами по бокам, иначе круглая
  C.cell = k => k.cell || (k.cell = fit(k));
  function fit(k) {
    if (k.circle) return shape(k.circle - GAP, k.circle - GAP, false);
    const v = k.local, n = v.length / 2;
    // расстояние от точки внутри до ближайшей стороны
    const deep = (x, y) => {
      let m = Infinity;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ex = v[j * 2] - v[i * 2], ey = v[j * 2 + 1] - v[i * 2 + 1];
        m = Math.min(m, (k.orient * (ex * (y - v[i * 2 + 1]) - ey * (x - v[i * 2]))) / (Math.hypot(ex, ey) || 1));
      }
      return m;
    };
    const h = Math.max(4, deep(0, 0) - GAP);
    let best = shape(h, h, false);
    for (const turn of [false, true]) {
      let w = h;
      const fits = q => [-1, 1].every(a => [-1, 1].every(b => (turn ? deep(b * (h - 1), a * q) : deep(a * q, b * (h - 1))) >= GAP * 0.8));
      while (w < k.rad && fits(w + 0.5)) w += 0.5;
      if (w > best.w) best = shape(w, h, turn);
    }
    return best;
  }
  const shape = (w, h, turn) => (w > h * C.LONG ? { w, h, turn, long: true, core: h * 0.86 } : { w: h, h, turn: false, long: false, core: h * 0.6 });

  // Толчок ядра в покое: 1 — огонёк добежал, дальше спадает (в шейдере то же самое)
  const LOOP = C.LOOP = 2.2, RUN = C.RUN = 0.45;
  const kick = (k, t) => { const c = (t / LOOP + k.phase / TAU) % 1; return c > RUN ? Math.exp(-(c - RUN) * 8) : 0; };
  // Сколько света даёт капсула (карта света, gi.js); arm — 0 в покое, до 1 к взрыву
  C.light = (k, t, arm) => (arm > 0 ? 0.6 + 3 * arm * arm * (0.8 + 0.2 * Math.sin(t * 60)) : 0.5 + 1.1 * kick(k, t));

  // Капсула поверх корпуса; s — масштаб появления, lit — доля освещения
  C.draw = (R, k, s, t, arm, lit) => {
    const q = C.cell(k), a = k.ang + (q.turn ? Math.PI / 2 : 0), p = arm > 0 ? 0.6 * arm * arm : 0.35 * kick(k, t);
    R.lit(0);
    R.color(1, 0.45, 0.1, (0.1 + 0.5 * p) * (R.gi ? 0.6 : 1), 1); R.soft(k.x, k.y, (q.core * 2.2 + 14 * p) * s);
    R.lit(lit, 0, 0, lit ? 1 : 0);
    R.cell(k.x, k.y, Math.cos(a) * s, Math.sin(a) * s, q.w, q.h, t, k.phase / TAU, arm);
  };

  // Кольцо, которое сжимается к запущенной капсуле: началось оттуда, куда достанет взрыв, сошлось — рвануло
  C.ring = (R, e, arm, reach) => {
    const q = C.cell(e.k), r = U.lerp(reach, q.core, arm);
    R.color(1, 0.5 + 0.4 * arm, 0.18 + 0.5 * arm * arm, 0.2 + 0.7 * arm, 1); R.ring(e.x, e.y, r, Math.min(0.5, 2.6 / r));
    R.color(1, 0.45, 0.12, 0.22 * arm, 1); R.ring(e.x, e.y, r * 1.12, Math.min(0.9, 10 / r));
  };

  // Огни на шевронах искрят: по искре то с одного, то с другого конца
  const fx = AK.Blast.rng, HOT = [1, 0.6, 0.2];
  C.fizz = (G, e, arm) => {
    if (fx() > 0.4 || G.particles.length > 900) return;
    const k = e.k, q = C.cell(k), side = fx() < 0.5 ? -1 : 1, a = k.ang + (q.turn ? Math.PI / 2 : 0);
    let x, y;
    if (q.long) { x = side * U.lerp(q.w, q.core, arm); y = 0; }
    else { const r = (q.core + q.h) / 2, b = side * Math.PI * arm; x = Math.sin(b) * r; y = -Math.cos(b) * r; }
    const c = Math.cos(a), s = Math.sin(a), d = fx.range(0, TAU), v = fx.range(80, 420), life = fx.range(0.03, 0.09);
    G.particles.push({ x: e.x + x * c - y * s, y: e.y + x * s + y * c, vx: Math.cos(d) * v, vy: Math.sin(d) * v - 60, life, max: life, size: fx.range(0.9, 1.9), col: HOT, hot: true, g: 700, drag: 3, type: 0 });
  };
})(window.AK);
