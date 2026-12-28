'use strict';
// Приёмы «Морской кавалерии» (cavalry.js), у каждого — свой выход:
//   дракон — всадники идут цепочкой под шёлковым драконом по длинной петле; выбил звено — цепочка рвётся надвое, и задняя
//     половина разворачивается: у неё теперь своя голова, а бросают прежде всего головы;
//   парад — никто не нападает: звенья проносятся по красивым кривым и уходят. Освободил достаточно — жизнь в награду;
//   десант — всадники прыгают на медузах, как на парашютах. Кто сел на воду, вернётся в строй вдвоём;
//   невод — двое держат между собой сеть, она ловит выстрелы: он — в cavalry-net.js.
// Ход, попадания и такт — в cavalry.js, рисунок — в cavalry-acts-draw.js.
(function (AK) {
  const { U } = AK, C = AK.Cavalry, { clamp, TAU } = U;
  const LINK = 42, CREEP = 104;          // px: между звеньями дракона; px за долю: его шаг
  const FILE = 48, FLY = 210;            // то же для парада
  const FALL = 88, SWING = 40;           // px/с: спуск на медузе; px: на столько её качает
  const DOME = 54;                       // px: медуза над всадником
  const SPAWN = 10;                      // столько лишних всадников может привести десант
  const LEAD = 330, HEAD = 29;           // px: столько пути до поля дракон идёт невидимым; его голова крупнее всадника
  const X = C.Acts = { DOME };
  let api = null;
  X.init = a => { api = a; X.initNet(a); };

  // ---------- Дорожки ----------
  // Кривая fn(q), q = 0…1, размеченная по длине: идти по ней можно с ровной скоростью. До начала — прямо по касательной
  function track(fn) {
    const step = 6, pts = [fn(0)], N = 3000;
    let p = pts[0], left = step;
    for (let i = 1; i <= N; i++) {
      const q = fn(i / N); let d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      while (d >= left) { const k = left / d; p = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; pts.push(p); d -= left; left = step; }
      left -= d; p = q;
    }
    const len = (pts.length - 1) * step, dx = (pts[1][0] - pts[0][0]) / step, dy = (pts[1][1] - pts[0][1]) / step;
    return { len, at(s) {
      if (s < 0) return [pts[0][0] + dx * s, pts[0][1] + dy * s];
      const i = Math.min(Math.floor(s / step), pts.length - 2), k = Math.min(s / step - i, 1), a = pts[i], b = pts[i + 1];
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    } };
  }
  // Петля дракона: змейкой вниз, к воде, и другой змейкой обратно
  const LOOP = track(q => [360 + 276 * Math.sin(5 * q * TAU), 356 - 220 * Math.cos(q * TAU)]);
  const PATHS = [
    [[-60, 180], [120, 220], [300, 360], [420, 520], [560, 560], [630, 440], [540, 330], [400, 380], [330, 500], [200, 580], [60, 480], [-60, 360]],
    [[-60, 520], [110, 560], [240, 430], [360, 320], [480, 430], [610, 560], [780, 500]],
    [[-60, 600], [80, 400], [200, 220], [320, 400], [400, 570], [500, 420], [600, 230], [780, 180]],
    [[-60, 300], [160, 180], [420, 170], [600, 280], [560, 460], [360, 540], [190, 440], [240, 300], [400, 280], [510, 390], [600, 560], [780, 520]],
  ].map(way => track(q => C.along(way, q * (way.length - 1))));
  // Парад: звенья парами, навстречу друг другу, каждые десять долей — новая фигура
  const FILES = [];
  PATHS.forEach((_, i) => { for (const flip of [false, true]) FILES.push({ who: i % 2 ? 'lllllll' : 'lllplll', path: i, flip, late: 10 * i, coat: (i + flip) % 4, figs: ['path'], k: 1, dir: flip ? -1 : 1 }); });
  X.FILES = FILES;

  // ---------- Начало выхода ----------
  X.begin = (G, c) => {
    c.nets = []; c.torn = []; c.netRest = 1; c.extra = 0; c.landed = false; c.parade = null;
    if (c.act.parade) { const all = c.units.length; c.parade = { all, need: Math.ceil(all * c.act.parade), got: 0, lost: 0, paid: false, shots: c.shots }; }
  };
  X.join = (g, units) => { if (g.chain) g.chains = [{ s: -LEAD, dir: 1, links: units }]; };

  // ---------- Дракон ----------
  const spot = (ch, i) => ch.s - ch.dir * i * LINK;
  X.creep = (g, beats) => { for (const ch of g.chains) { if (ch.links[0].kind === 'l') ch.links[0].r = HEAD; ch.s += ch.dir * CREEP * beats; if (ch.dir < 0 && ch.s < 0) ch.s += LOOP.len; } };
  X.headOf = u => u.g.chains?.some(ch => ch.links[0] === u) || false;
  function cut(g, u) {
    const ch = g.chains.find(q => q.links.includes(u)); if (!ch) return;
    const i = ch.links.indexOf(u), back = ch.links.slice(i + 1), from = spot(ch, i + 1), end = spot(ch, ch.links.length - 1);
    g.chains.splice(g.chains.indexOf(ch), 1);
    if (i) g.chains.push({ ...ch, links: ch.links.slice(0, i) });
    if (back.length) g.chains.push(end < 0 ? { s: from, dir: ch.dir, links: back } : { s: end % LOOP.len, dir: -ch.dir, links: back.reverse() }); // ещё не вошёл на поле — не разворачивается
  }

  // ---------- Десант ----------
  X.jump = (c, u) => { u.arm = 0; u.drop = { t: 0, x: clamp(u.x + c.rng.range(-30, 30), 84, 636), y: u.y, side: c.rng() < 0.5 ? -1 : 1 }; api.sfx('swell', api.pan(u.x)); };
  function land(G, c, u) {
    const W = AK.Water, g = u.g, busy = new Set(c.units.filter(q => q.g === g).map(q => q.i));
    if (W.on) { W.splash(u.x, W.shoreAt(u.x), 0.7, 14); W.push(u.x, W.shoreAt(u.x), 0.8, 24); }
    api.sfx('burst', api.pan(u.x));
    const back = (q, side, wait) => Object.assign(q, { drop: null, x: 360 + side * 440, y: 220, vx: 0, vy: 0, wait });
    back(u, -1, 3);
    for (let i = 0; i < u.n && c.extra < SPAWN; i++) if (!busy.has(i)) { back(C.recruit(c, g, i), 1, 3); c.extra++; break; }
    if (!c.landed && !G.demo) { c.landed = true; AK.UI.banner(AK.T('THEY LANDED'), AK.T('Now there are two of them'), 1.8); }
  }

  // ---------- Место и потери ----------
  // Куда сейчас идёт u, если у него свой путь: { x, y, k, d — жёсткость; hid — ещё не на поле; out — ушёл с поля }
  X.goal = (G, c, u, dt) => {
    const g = u.g;
    if (u.drop) {
      const q = u.drop, W = AK.Water; q.t += dt; q.y += FALL * Math.min(1, q.t / 0.7) * dt;
      if (u.y > (W.on ? W.shoreAt(u.x) : G.paddle.y + 12) - 12) { land(G, c, u); return null; }
      return { x: q.x + q.side * SWING * Math.sin(q.t * 1.4), y: q.y, k: 60, d: 14 };
    }
    if (u.net) return X.netGoal(u);
    if (g.chains) {
      const ch = g.chains.find(q => q.links.includes(u)), s = spot(ch, ch.links.indexOf(u)), [x, y] = LOOP.at(s < 0 ? s : s % LOOP.len);
      return { x: g.flip ? 720 - x : x, y, k: 150, d: 24, hid: s < -LEAD };
    }
    if (g.path !== undefined) {
      const way = PATHS[g.path], s = (g.s - g.late) * FLY - u.i * FILE, [x, y] = way.at(Math.min(s, way.len));
      return { x: g.flip ? 720 - x : x, y, k: 200, d: 27, hid: s < 0, out: s > way.len };
    }
    return null;
  };
  X.freed = (G, c, u) => {
    const q = c.parade;
    if (u.g.chains) cut(u.g, u);
    if (!q || (++q.got !== q.need && q.got !== q.all)) return;
    q.paid = true;
    if (G.demo) return;
    if (G.lives < 6) G.lives++;
    AK.UI.banner(q.got === q.all ? AK.T('EVERY SINGLE ONE!') : AK.T('WELL AIMED!'), AK.T('+1 life'), 2); api.sfx('chime', api.pan(u.x));
  };
  X.end = (G, c) => { const q = c.parade; if (q) AK.Badges.on('parade', G, { all: q.got === q.all, shots: c.shots - q.shots }); if (q && !q.paid && !G.demo) AK.UI.banner(AK.T('{0} OF {1}', q.got, q.need), AK.T('Not enough for a life'), 2); };
  X.step = (c, dt) => { for (const q of c.torn) q.t += dt; c.torn = c.torn.filter(q => q.t < 1.3); };
})(window.AK);
