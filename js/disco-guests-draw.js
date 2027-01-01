'use strict';
// Как выглядят гости бального зала (правила — disco-guests.js, программа — disco-gl.js, картинки — tools/disco/guests.py).
// Призраков лучше всего видно там, где на них упало пятно со стены; осьминога и люстру освещают зал и шар; ракетка обрастает зеркальцами.
// Картинка ещё едет или её нет — вместо гостя простой силуэт: мяч всё равно об него бьётся.
(function (AK) {
  const { U } = AK, { clamp, TAU, lerp, smooth } = U;
  const D = AK.Disco, L = D.Guests, W = AK.DiscoDraw, R = AK.R, { X, Y } = D, { DJ, LAMP, CUT } = L;
  const V = AK.GuestsDraw = {};
  const own = (i, k) => U.hash(i, k, 23), ease = u => smooth(clamp(u, 0, 1));
  const who = (g, kind) => (g.now?.kind === kind ? g.now : null);

  const call = kind => { if (AK.DiscoGL.GUESTS[kind]) R.discoInvite(kind); };
  // Листы — только тех, кто придёт в этой игре; призраки танцуют в каждой
  V.prepare = G => { const g = G.disco; call('ghosts'); if (g.now) call(g.now.kind); g.plan.forEach(call); if (g.stage === 'ring' || g.wake) call('bow'); };
  const o = { x: 0, y: 0, s: 1, a: 0, side: 1, f: 0, loop: 0, show: 1, glow: 0, line: 0, image: false };
  const put = (kind, more) => R.discoGuest(kind, W.env, Object.assign(o, { s: 1, a: 0, side: 1, f: 0, loop: 0, show: 1, glow: 0, line: 0, image: false }, more));

  // ---------- За мячом: призраки, осьминог ----------
  V.under = (G, t) => {
    const g = G.disco, a = who(g, 'ghosts'), b = who(g, 'octo');
    if (g.wake) farewell(g.wake, t);
    crowd(G, a, b, t);
    if (a) ghosts(g, a, t);
    if (b) octo(b, t);
  };
  // Весь бал: дальние пары раньше ближних. В темноте призраки светятся сами, а мяч, пролетая насквозь, зажигает их
  const near = [];
  function crowd(G, a, b, t) {
    const g = G.disco, black = g.wake ? ease(1 - g.wake.t / 1.2) : 1, back = a ? 1 - 0.62 * L.ghostly(a) : 1; // одна пара вышла вперёд — остальные отступают в тень
    near.length = 0;
    for (let i = 0; i < L.CROWD.n; i++) {
      const p = L.dancer(g, i);
      p.show *= black * back * (a?.who === i ? (a.t < L.DANCE.rise ? 0 : ease((a.t - L.DANCE.rise - L.DANCE.stay) / L.DANCE.fade)) : 1);
      if (b) p.show *= 1 - 0.8 * L.raised(b) * ease(1.6 - Math.abs(p.x - b.x) / 90); // осьминогу уступают место: в него целятся
      if (p.show < 0.01) continue;
      p.glow = 0.18 * back + 0.5 * g.out + 0.6 * (1 - g.snap);
      for (const q of G.balls) if (!a && !q.stuck && !q.grip) p.glow += 0.9 * ease(1.4 - Math.hypot(q.x - p.x, (q.y - p.y) * 0.7) / (62 * p.s));
      p.glow = Math.min(1, p.glow);
      near.push(p);
    }
    near.sort((p, q) => p.foot - q.foot);
    for (const p of near) pair(p, p.show, p.glow);
  }
  const pair = (p, show, glow) => {
    const at = { x: p.x, y: p.y, s: p.s, f: Math.min(((p.yaw * 24) % 24 + 24) % 24, 23.999), loop: 24, show, glow };
    return put('ghosts', { ...at, line: p.foot + 2, image: true, show: show * 0.8 }) && put('ghosts', at);
  };
  function ghosts(g, e, t) {
    const p = L.pair(e), c = L.dancer(g, e.who), u = ease(e.t / (L.DANCE.rise * 0.6)), show = e.t < L.DANCE.rise ? lerp(c.show, 1, u) : L.ghostly(e);
    if (u < 1) for (const k of ['x', 'y', 'foot', 's']) p[k] = lerp(c[k], p[k], u); // выходит из круга
    if (!pair(p, show, Math.max(e.glow, 0.5))) {
      R.lit(0); R.color(0.45, 0.8, 0.9, 0.3 * show, 1);
      R.disc(p.x - 14, p.y - 40, 11); R.disc(p.x + 14, p.y - 36, 10); R.oval(p.x - 14, p.y + 14, 13, 0, 0, 46); R.oval(p.x + 16, p.y + 20, 26, 0, 0, 44);
      return;
    }
    const fire = Math.max(e.glow, 0.45 * show * (e.rest > 0 ? 0.3 : 1));
    if (fire > 0.02) { // вокруг подола кружат огоньки: в эту пару можно попасть. Закружили мяч — искры разлетаются
      R.lit(0);
      for (let i = 0; i < 12; i++) { const u = (t * 0.9 + own(i, 1)) % 1, w = i / 12 * TAU + e.way * t * 5, r = 34 + 46 * u; const px = p.x + r * Math.cos(w), py = p.y + 34 * p.s + 0.35 * r * Math.sin(w) - 34 * u; R.color(0.5, 0.9, 1, 0.22 * fire * (1 - u), 1); R.soft(px, py, 9); R.color(0.75, 1, 1, fire * (1 - u), 1); R.disc(px, py, 1.9); }
    }
  }
  // Финал. Вальс кончился: пары кружатся всё медленнее, встают, расступаются, кланяются друг другу и тают — светом вверх
  const LAST = [[118, 772, 0.94, 1], [604, 778, 0.97, -1], [226, 724, 0.74, -1], [500, 727, 0.75, 1], [312, 698, 0.58, 1], [414, 697, 0.57, -1]], STOP = 1, BOWS = 7; // где ступают, размер, в какую сторону кружились; кадр вальса, на котором встали; последний кадр поклона
  function farewell(w, t) {
    const T = D.T, u = w.t, from = T.burst + 0.3;
    for (const i of [5, 4, 2, 3, 0, 1]) { // дальние раньше
      const [x, foot, s, side] = LAST[i];
      const late = 0.13 * i, gone = ease((u - T.bow - 1.35 - late) / (T.free - T.bow - 1.9)), show = ease((u - from - late) / 1.1) * (1 - gone), stop = T.bow + late;
      if (show > 0) {
        const left = Math.max(0, stop - u), f = STOP + 24 / L.TURN * left * left / (2 * (T.bow - T.burst)), b = ease((u - stop) / 1.1) * BOWS;
        const at = { x, y: foot - 84 * s, s, side, show, glow: 0.45 + 0.55 * gone, ...(u < stop ? { f: f % 24, loop: 24 } : { f: Math.min(b, BOWS - 0.001), loop: BOWS + 1 }) }, kind = u < stop ? 'ghosts' : 'bow';
        if (put(kind, { ...at, line: foot + 2, image: true, show: show * 0.8 })) put(kind, at);
        else { R.lit(0); R.color(0.45, 0.8, 0.9, 0.3 * show, 1); for (const d of [-16, 16]) { R.disc(x + d * s, foot - 124 * s, 11 * s); R.oval(x + d * s, foot - 60 * s, 14 * s, 0, 0, 50 * s); } }
      }
      R.lit(0);
      for (let j = 0; j < 18; j++) { // с подола вверх уходят огоньки
        const v = (u - stop - 1.2 - 1.5 * own(j, 31 + i)) / (1.6 + own(j, 36 + i));
        if (v <= 0 || v >= 1) continue;
        const k = Math.sin(Math.PI * v) ** 0.7, px = x + (own(j, 41 + i) - 0.5) * 92 * s + 9 * Math.sin(t * 1.6 + j * 2.1) * v, py = foot - (12 + 128 * own(j, 46 + i)) * s - 150 * v * v - 26 * v;
        R.color(0.5, 0.86, 1, 0.09 * k, 1); R.soft(px, py, 12 * s); R.color(0.85, 1, 1, 0.8 * k, 1); R.disc(px, py, 1.7 * s);
      }
    }
  }
  const ripple = (x, y, r, k, t) => { // круги на воде: лежат плоско
    for (let i = 0; i < 3; i++) { const u = (t * 0.55 + i / 3) % 1, q = r * (0.75 + 0.6 * u); for (let j = 0; j < 22; j++) { const w = j / 22 * TAU; R.color(0.45, 0.8, 0.85, 0.30 * k * (1 - u) * (0.5 + 0.5 * Math.sin(w * 3 + i * 2 + t)), 1); R.oval(x + q * Math.cos(w), y + q * 0.17 * Math.sin(w), -q * 0.15 * Math.sin(w), q * 0.026 * Math.cos(w), 0, 1.2); } }
  };
  function octo(e, t) {
    const up = L.raised(e), f = L.scratch(e), wet = clamp(e.t / 0.6, 0, 1) * (e.hit ? 1 - ease((e.t - e.hit - 0.9) / 0.6) : 1);
    R.lit(0);
    if (up > 0) {
      const shake = e.hit ? 3 * Math.exp(-(e.t - e.hit) * 5) * Math.sin(t * 60) : 0, y = DJ.y + DJ.deep * (1 - up) + 1.5 * Math.sin(t * 1.7) * up;
      const at = { x: e.x + shake, y, s: DJ.s, side: -e.side < 0 ? 1 : -1, f: f < 0 ? 12 : f * 12, loop: f < 0 ? 0 : 12, line: DJ.y };
      if (!put('octo', { ...at, image: true })) { R.color(0.5, 0.15, 0.4, 1); R.disc(e.x + e.side * 26, y - 62, 30); R.color(0.8, 0.55, 0.2, 1); R.disc(e.x - e.side * 60, y - 76, 24); return; }
      put('octo', at);
      R.lit(0);
    }
    ripple(e.x, DJ.y + 1, 70 + 40 * up, wet, t);
    if (up < 0.3) for (let i = 0; i < 9; i++) { const u = (t * 1.1 + own(i, 2)) % 1; R.color(0.6, 0.95, 1, 0.55 * wet * (1 - u), 1); R.ring(e.x + (own(i, 3) - 0.5) * 90, DJ.y + 5 - 9 * u, 2 + 6 * u, 0.25); }
  }

  // Зеркала, что осьминог возвращает на место: из воды — дугой к своей ячейке
  V.tiles = (G, t, tile) => {
    const g = G.disco;
    for (const q of g.home) {
      const [x, y, z, u] = L.flight(g, q);
      tile(x, y, z / 100, 8.5, q.t * 7, (1 - u) * 9, 0, 0.3 * (1 - q.t), q.i === g.gold ? 1 : 0, clamp(q.t * 6, 0, 1));
    }
  };

  // ---------- Перед шаром: люстра, пластинка ----------
  const FLAMES = []; // свечи, в мерках люстры (tools/disco/guests.py, chandelier)
  for (const [n, r, y, from] of [[8, 45, -26, 0.2], [5, 25, -56, 0.55]]) for (let i = 0; i < n; i++) { const a = i / n * TAU + from; FLAMES.push([r * Math.cos(a), y, 0.6 + 0.4 * Math.sin(a)]); }
  const lampAt = e => (e.fall ? { x: e.x, y: e.y, a: e.w } : L.hang(e));
  function lustre(G, e, t) {
    R.lit(0);
    if (e.hit) { // разлетелась: гранёные подвески, каждая ловит свой цвет
      const k = 1 - ease((e.t - e.hit - 1.6) / 0.9);
      if (k > 0) W.tiles(tile => { for (const c of e.bits) if (c.y < G.H + AK.Deep.depth) tile(c.x, c.y, 0.3, c.s, c.a, c.a * 1.7, 0.1 + 0.8 * c.h, 0, 0, k); });
      R.lit(0);
      for (const c of e.bits) { const h = U.hsl(c.h + t * 0.4, 0.95, 0.62); R.color(h[0], h[1], h[2], 0.55 * k * (0.4 + 0.6 * Math.max(0, Math.sin(c.a * 3))), 1); R.soft(c.x, c.y, 13); }
      return;
    }
    const p = lampAt(e), show = clamp(e.t * 3, 0, 1) * (e.done ? 1 - ease((e.t - e.done) / 1.6) : 1), lit = show * (e.done ? 0 : 1), c = Math.cos(p.a), s = Math.sin(p.a);
    // цепь: звенья — то плашмя, то ребром. Оборвалась — хвост остался на потолке
    const n = 40, tx = X + e.side * LAMP.x, len = e.fall ? 44 : Math.hypot(p.x - 60 * LAMP.s * s - tx, p.y - 60 * LAMP.s * c - LAMP.top);
    for (let i = 0; i < n; i++) {
      const d = i * 6.4; if (d > len) break;
      const w = e.fall ? 0.25 * Math.sin((e.t - e.fall) * 5 - d * 0.03) * Math.exp(-(e.t - e.fall) * 0.8) : p.a, x = tx + d * Math.sin(w), y = LAMP.top + d * Math.cos(w);
      R.color(0.42, 0.29, 0.12, show); if (i % 2) R.oval(x, y, 1.3, 0, 0, 4.2); else R.ring(x, y, 4.4, 0.34);
      R.color(0.95, 0.75, 0.42, 0.45 * show); R.disc(x - 1.6, y - 1.8, 0.9);
    }
    if (!put('lustre', { x: p.x, y: p.y, s: LAMP.s, a: -p.a, show })) { R.color(0.75, 0.55, 0.25, show); R.ring(p.x, p.y, 44, 0.12); R.ring(p.x, p.y - 26, 24, 0.14); }
    R.lit(0);
    for (const [i, [fx, fy, near]] of FLAMES.entries()) { // огоньки отстают от качания
      const x = p.x + LAMP.s * (fx * c + fy * s), y = p.y + LAMP.s * (fy * c - fx * s), k = lit * near * (0.8 + 0.2 * Math.sin(t * (9 + i) + i * 2));
      R.color(1, 0.55, 0.18, 0.34 * k, 1); R.soft(x, y, 22); R.color(1, 0.85, 0.5, 0.5 * k, 1); R.soft(x, y - 1, 6);
    }
    // хрусталь поблёскивает, когда качнуло
    for (let i = 0; i < 10; i++) { const u = (t * 0.8 + own(i, 5)) % 1, k = Math.sin(Math.PI * u) ** 6 * lit, x = (own(i, 6 + Math.floor(t * 0.8 + own(i, 5)) % 7) - 0.5) * 96 * LAMP.s, y = (6 + 24 * own(i, 9)) * LAMP.s, h = U.hsl(own(i, 4) + t * 0.1, 0.8, 0.75); R.color(h[0], h[1], h[2], 0.85 * k, 1); R.soft(p.x + x * c + y * s, p.y - x * s + y * c, 9); }
  }
  function record(q, side) {
    const gone = clamp((q.t - CUT.fly - CUT.saw) / CUT.gone, 0, 1), turn = q.t < CUT.fly ? 0.5 + 0.35 * Math.sin(q.t * 9) : 0.16; // в полёте кувыркается, в шар входит ребром
    for (let i = 4; i >= 0; i--) { // смаз от вращения
      const x = q.x + side * i * 7, k = (1 - gone) * (i ? 0.16 : 1);
      R.color(0.012, 0.012, 0.016, k); R.oval(x, q.y, 30, 0, 0, 30 * turn);
    }
    const k = 1 - gone;
    for (const r of [26, 21, 16]) for (let j = 0; j < 2; j++) { const a = q.a + j * Math.PI + r; R.color(0.55, 0.6, 0.68, 0.5 * k); R.oval(q.x + r * Math.cos(a), q.y + r * turn * Math.sin(a), 5, 0, 0, 1.2); }
    R.color(0.62, 0.05, 0.04, k); R.oval(q.x, q.y, 10, 0, 0, 10 * turn); R.color(0.95, 0.8, 0.45, k); R.oval(q.x + 6 * Math.cos(q.a), q.y + 6 * turn * Math.sin(q.a), 1.8, 0, 0, 1.8 * turn + 0.3);
    if (q.t > CUT.fly && gone <= 0) for (let i = 0; i < 6; i++) { const a = own(i, Math.floor(q.t * 30)) * TAU; R.color(1, 0.8, 0.45, 0.6, 1); R.soft(q.x + 28 * Math.cos(a), q.y + 6 * Math.sin(a), 12); }
  }
  V.over = (G, t) => {
    const g = G.disco, a = who(g, 'lustre'), b = who(g, 'octo'), c = who(g, 'beam');
    if (a) lustre(G, a, t);
    if (b?.disc) { R.lit(0); record(b.disc, b.side); }
    if (c?.spot && c.on > 0.05) smoke(g, c, t);
  };
  // Над раскалёнными зеркалами дрожит пар
  function smoke(g, e, t) {
    R.lit(0);
    for (let i = 0; i < 7; i++) { const u = (t * 0.7 + own(i, 12)) % 1; R.color(1, 0.86, 0.66, 0.20 * e.on * Math.sin(Math.PI * u), 1); R.soft(e.spot[0] + (own(i, 13) - 0.5) * 30 + 8 * Math.sin(t * 2 + i * 2) * u, e.spot[1] - 46 * u, 9 + 14 * u); }
  }

  // ---------- Ракетка-зеркало ----------
  const SUN = [1, 0.84, 0.56];
  V.beams = (G, t) => {
    const g = G.disco, e = who(g, 'beam');
    if (!e) return;
    const q = L.ray(G, e), p = G.paddle, h = L.helm(g, e.lamp), w = p.hw * 0.9;
    R.discoRay(t, e.lamp.bx, e.lamp.by, q.x, q.y, 9, w, (0.07 + 0.20 * e.on) * h, (0.04 + 0.20 * e.on) * h, SUN);
    if (e.on < 0.02) return;
    // от ракетки свет сходится в точку — на шаре; мимо — уходит под потолок
    const [fx, fy] = e.spot || [q.x + q.dx * 840, q.y + q.dy * 840];
    R.discoRay(t + 3, q.x, q.y, fx, fy, w, e.spot ? 17 : 26, 0.30 * e.on, (e.spot ? 0.62 : 0.05) * e.on, SUN);
  };
  // Зеркальца на ракетке: на half px в обе стороны от середины; h — сколько их наросло, 0…1, heat — как горячи
  V.plating = (p, half, h, heat, t) => {
    const n = Math.max(4, Math.round(2 * half / 10.5)), w = 2 * half / n;
    W.tiles(tile => {
      for (let i = 0; i < n; i++) for (const row of [0, 1]) {
        const u = clamp(h * 2.2 - Math.abs(i - (n - 1) / 2) / n * 2 * 1.1, 0, 1); // нарастают от середины
        if (u > 0) tile(p.x - half + w * (i + 0.5), p.y + (row - 0.5) * w * 0.98, 0, w * 0.47 * u, 0, (row ? -0.35 : 0.6) + 0.12 * Math.sin(t * 1.3 + i * 1.7 + row), 0, heat * (row ? 0.4 : 1), 0, u);
      }
    });
  };
  // Поверх ракетки: она вся в зеркальцах
  V.top = (G, t) => {
    const e = who(G.disco, 'beam'), p = G.paddle;
    AK.VolleyDraw.top(G, t);
    if (!e || G.state === 'over') return;
    V.plating(p, p.hw + p.r / 2, L.helm(G.disco, e.lamp), 0.18 * e.on, W.env.t);
    R.lit(0);
    if (e.on > 0.05) { R.color(1, 0.9, 0.68, 0.32 * e.on, 1); R.soft(p.x, p.y - p.r, p.hw * 1.1); }
  };

  // ---------- Свет ----------
  // Свечи люстры освещают стены
  V.gi = G => { const e = who(G.disco, 'lustre'); if (e && !e.hit && !e.done) { const p = lampAt(e), k = clamp(e.t * 2, 0, 1); R.color(1.5 * k, 0.8 * k, 0.32 * k, 1); R.disc(p.x, p.y - 20, 22); } };
})(window.AK);
