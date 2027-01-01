'use strict';
// Механизмы, которые мяч двигает сам: ни кнопок, ни проводов — ударил, и оно поехало туда, куда его толкнули.
//   колесо (wheel) — кольцо с прорехами: удар в лопасть сбоку от оси проворачивает его на зубец; у пары колёс бывает
//     общая шестерня (geared) — второе идёт навстречу;
//   засов (bolt) — ряд с дырами, на концах скошенные упоры: удар в левый двигает вправо, в правый — влево; связанный
//     засов (link) едет вместе с ним, если есть куда, а сам по себе ходит свободно: ведёт только один;
//   качели (tip) — жёлоб, как доска на бревне: ударил снизу под один конец — он поднялся, другой опустился;
//   флюгер (vane) — вентилятор на оси: удар сбоку разворачивает его на четверть оборота;
//   зеркало (flip) — от каждого прицельного броска поворачивается на другую диагональ, но уже после того, как отразило;
//   весы (scales) — на чашках гири: разбил гирю — чашки поехали; встали вровень — дверь открыта;
//   ход (clock) — кольцо или состав на своём моторе: удар по ходу подгоняет его, навстречу — тормозит и даже гонит назад,
//     а потом мотор берёт своё.
// Всё это, кроме хода, слушается только прицельного удара (b.precise): случайный отскок решение не портит. Куда что
// поедет, видно заранее: Shove.what считает это и для удара, и для луча прицела (focus.js), и для робота.
// Состояние — G.puzzle.shove; что игрок уже сдвинул, по порядку, — G.puzzle.trail.
(function (AK) {
  const { U, P } = AK, { clamp } = U;
  const MOVE = 0.34, SLIDE = 0.24, SWING = 0.9;     // с: зубец колеса, шаг засова, ход весов
  const SIDE = 0.16;                                // удар ближе к оси, чем на такую долю плеча, колесо не повернёт
  const KICK = 1.7, TAU = 1.5, FAST = 2.3, BACK = 1.5; // насколько удар меняет ход; с — мотор берёт своё; пределы хода
  const LEAN = 0.05, LEAN_MAX = 0.28;              // рад на единицу разницы весов; предел наклона
  const Shove = AK.Shove = { MOVE };
  const of = G => G.puzzle?.shove;
  const steel = (kit, x, y, local, pz, extra) => kit.spec({ kind: 'steel' }, x, y, local, { pz, ...extra });
  const glide = () => ({ type: 'glide', cx: null, cy: 0, x0: 0, x1: 0, y0: 0, y1: 0, a0: 0, a1: 0, t0: -9, dur: 1 });
  const moving = (m, t) => t < m.t0 + m.dur;
  // Новая цель движения: откуда бы деталь ни ехала, поедет она плавно
  function aim(m, t, to, dur) {
    const e = P.ease(m, t);
    for (const [a, b] of [['x0', 'x1'], ['y0', 'y1'], ['a0', 'a1']]) { const now = m[a] + (m[b] - m[a]) * e; m[a] = now; if (to[b] != null) m[b] = to[b]; }
    m.t0 = t; m.dur = dur;
  }

  // ---------- Детали уровня (Puzzle.build) ----------
  // Возвращает true, если такая деталь — отсюда
  Shove.part = (out, p, kit) => {
    if (p.type === 'wheel') { // n лопастей длиной len на радиусе r; gaps — каких нет (0 — нижняя, дальше по часовой); pos — на сколько зубцов повёрнуто
      const step = Math.PI * 2 / p.n, m = { ...glide(), cx: p.x, cy: p.y };
      m.a0 = m.a1 = (p.pos || 0) * step;
      for (let i = 0; i < p.n; i++) {
        if (p.gaps.includes(i)) continue;
        const a = Math.PI / 2 + i * step;
        out.push(steel(kit, p.x + p.r * Math.cos(a), p.y + p.r * Math.sin(a), P.rect(p.len, p.thick || 18), { wheel: p.id, slot: i, hue: p.hue }, { ang: a - Math.PI / 2, key: [i, p.r], t: 0.5, motion: m }));
      }
      out.shove ||= []; out.shove.push({ ...p, m, step, pos: p.pos || 0 });
      return true;
    }
    if (p.type === 'bolt') { // cells — знаки по клеткам от середины в обе стороны; pos −1, 0, 1 — куда сдвинут
      const { cells, pitch, h, y } = p, n = cells.length, x0 = kit.CX - n * pitch / 2, m = glide(), w = 24;
      m.x0 = m.x1 = (p.pos || 0) * pitch;
      for (let i = 0; i < n; i++) {
        const ch = cells[i];
        if (ch === '.') continue;
        let c = 1;
        if (ch === 'S') while (cells[i + c] === 'S') c++;
        out.push(kit.spec({ ...kit.legend[ch], ...p.legend?.[ch] }, x0 + pitch * (i + c / 2), y, P.rect(pitch * c - (ch === 'S' ? 0 : 6), h), { pz: { bolt: p.id, hue: p.hue, ...(p.legend?.[ch]?.star && { star: true }) }, key: [i, y | 0], t: 0.5, motion: m }));
        i += c - 1;
      }
      for (const s of [-1, 1]) out.push(steel(kit, kit.CX + s * (n * pitch / 2 + w * 0.36), y, P.centered([0, -h / 2, s * w, -h / 2, s * w * 0.9, -h / 2 + 5, 0, h / 2]), { bolt: p.id, cap: -s, hue: p.hue }, { key: [s * 9, y | 0], t: 0.5, motion: m }));
      out.shove ||= []; out.shove.push({ ...p, m, pos: p.pos || 0 });
      return true;
    }
    if (p.type === 'scales') { // pans — веса гирь под левой и правой чашками; (x, y) — ось, arm — плечо, drop — на сколько ниже оси чашки
      const q = { ...p, m: [glide(), glide()], w: 172 };
      [-1, 1].forEach((s, i) => {
        const px = p.x + s * p.arm, py = p.y + p.drop, all = p.pans[i], size = n => 27 + 4.6 * n, total = all.reduce((a, n) => a + size(n) + 5, -5);
        out.push(steel(kit, px, py, P.rect(q.w, 14), { pan: i }, { key: [i, 80], t: 0.5, motion: q.m[i] }));
        let x = px - total / 2;
        for (const n of all) {
          const w = size(n), hh = 25 + 4.5 * n;
          out.push(kit.spec({ kind: 'normal' }, x + w / 2, py + 14 + hh / 2, P.centered([-w * 0.36, -hh / 2, w * 0.36, -hh / 2, w / 2, hh / 2, -w / 2, hh / 2]), { pz: { pan: i, weight: n, aimed: true }, key: [n, i], t: n / 6, motion: q.m[i] }));
          x += w + 5;
        }
      });
      out.shove ||= []; out.shove.push(q);
      return true;
    }
    return false;
  };

  // ---------- Правила ----------
  Shove.start = (G, lv) => {
    const S = G.puzzle.shove = { wheels: {}, bolts: {}, scales: null, clocks: {}, busy: [] };
    G.puzzle.trail = [];
    for (const p of lv.puzzle.shove || []) {
      // движения у деталей и у механизма — одни и те же объекты: сдвинули механизм — поехало всё
      if (p.type === 'wheel') S.wheels[p.id] = { ...p, m: { ...p.m } };
      if (p.type === 'bolt') S.bolts[p.id] = { ...p, m: { ...p.m } };
      if (p.type === 'scales') S.scales = { ...p, m: p.m.map(m => ({ ...m })), lean: 0, shown: 0 };
    }
    for (const k of G.bricks) {
      const q = k.pz;
      if (!q) continue;
      if (q.wheel != null) k.motion = S.wheels[q.wheel].m;
      if (q.bolt != null) k.motion = S.bolts[q.bolt].m;
      if (q.pan != null) k.motion = S.scales.m[q.pan];
      if (q.clock) S.clocks[q.clock] ||= { rate: q.rate ?? 1, goal: q.rate ?? 1, adv: 0 };
    }
    if (S.scales) { weigh(G, S.scales, true); S.scales.shown = S.scales.lean; }
    for (const k of G.bricks) if (k.motion?.type === 'glide') { k.nograv = true; k.pz.mt = 0; AK.Puzzle.place(k, 0); }
  };
  // Сколько пройдёт по своим часам деталь k за следующие t секунд
  Shove.ahead = (G, k, t) => {
    const c = k.pz?.clock && of(G)?.clocks[k.pz.clock];
    return c ? c.goal * t + (c.rate - c.goal) * TAU * (1 - Math.exp(-t / TAU)) : t;
  };
  Shove.rate = (G, k) => (k.pz?.clock ? of(G).clocks[k.pz.clock].rate : 1);
  // Зеркало: на какой оно диагонали после n отражений
  Shove.lean = (k, n) => k.bang + ((k.pz.on ? 1 : 0) + n) % 2 * k.pz.turn;

  // Что будет, если мяч, летящий по (dx, dy), ударит деталь k в точке, где его центр — (x, y).
  // { type, dir, …; stuck — упёрлось, дальше некуда } или null — ничего
  const o = {};
  Shove.what = (G, k, x, y, dx, dy) => {
    const S = of(G), q = k?.pz;
    if (!S || !q) return null;
    const twist = (cx, cy) => { const rx = x - cx, ry = y - cy; return (rx * dy - ry * dx) / (Math.hypot(rx, ry) * Math.hypot(dx, dy) || 1); };
    if (q.wheel != null) {
      const w = S.wheels[q.wheel], s = twist(w.x, w.y);
      return Math.abs(s) < SIDE || moving(w.m, q.mt) ? null : { type: 'wheel', id: w.id, dir: Math.sign(s), k };
    }
    if (q.cap) {
      const b = S.bolts[q.bolt];
      return moving(b.m, q.mt) ? null : { type: 'bolt', id: b.id, dir: q.cap, stuck: Math.abs(b.pos + q.cap) > 1, k };
    }
    if (q.tip) {
      const c = Math.cos(k.ang), s = Math.sin(k.ang), u = (x - k.x) * c + (y - k.y) * s, below = -(x - k.x) * s + (y - k.y) * c > 0;
      if (Math.abs(u) < -k.local[0] * 0.1) return null;
      const right = u > 0 === below; // правый конец пойдёт вверх
      return (Math.sin(Shove.lean(k, 0)) < 0) === right ? null : { type: 'tip', dir: right ? -1 : 1, k };
    }
    if (q.vane) { const s = twist(k.x, k.y); return Math.abs(s) < SIDE ? null : { type: 'vane', dir: Math.sign(s), k }; }
    if (q.weight) return { type: 'weight', k };
    if (q.clock) {
      P.pose(k.motion, k.bx, k.by, k.bang, q.mt, o);
      const v = Math.hypot(o.vx, o.vy), along = v ? (dx * o.vx + dy * o.vy) / (v * Math.hypot(dx, dy)) : 0;
      return Math.abs(along) < 0.12 ? null : { type: 'clock', dir: Math.sign(along), along, k };
    }
    return null;
  };

  const note = (G, s) => G.puzzle.trail.push(s);
  // Мяч ударил деталь; b.ix, b.iy — как он летел
  Shove.hit = (G, k, b, api) => {
    const S = of(G);
    if (!S || !b || k.pz.weight || (G.focus && !b.precise && !k.pz.clock)) return;
    const w = Shove.what(G, k, b.x, b.y, b.ix ?? b.vx, b.iy ?? b.vy);
    if (!w) return;
    const pan = api.pan(k.x), touched = (p, side) => { api.sparks(b.x, b.y, 12, [1, 0.82, 0.45], 320, side, 0, 1); };
    if (w.type === 'clock') {
      const c = S.clocks[k.pz.clock];
      c.rate = clamp(c.rate + KICK * w.along, -BACK, FAST);
      api.sfx('cog', pan); touched(k, w.dir);
      note(G, 'clock' + k.pz.clock + (w.dir > 0 ? '+' : '-'));
      return;
    }
    if (w.stuck) { api.sfx('clang', pan); k.flash = 0.8; return; }
    if (w.type === 'wheel') { turn(G, S.wheels[w.id], w.dir, k.pz.mt); const g = S.wheels[S.wheels[w.id].geared]; if (g) turn(G, g, -w.dir, k.pz.mt); api.sfx('ratchet', pan); }
    if (w.type === 'bolt') {
      const l = S.bolts[w.id].link || {};
      push(G, S.bolts[w.id], w.dir, k.pz.mt);
      for (const id in l) push(G, S.bolts[id], w.dir * l[id], k.pz.mt);
      api.sfx('pressHit', pan);
    }
    if (w.type === 'tip') { k.pz.on = !k.pz.on; AK.Puzzle.settle(k); api.sfx('creak', pan); }
    if (w.type === 'vane') { k.gear.base += w.dir * Math.PI / 2; api.sfx('ratchet', pan); }
    touched(k, w.dir);
    note(G, w.type + (w.id ?? Math.round(k.x / 40)) + (w.dir > 0 ? '+' : '-'));
    if (G.focus) { G.focus.gridDirty = true; AK.Focus.charge(G, k); }
  };
  function turn(G, w, dir, t) { w.pos += dir; aim(w.m, t, { a1: w.pos * w.step }, MOVE); }
  function push(G, b, dir, t) { const to = clamp(b.pos + dir, -1, 1); if (to === b.pos) return; b.pos = to; aim(b.m, t, { x1: to * b.pitch }, SLIDE); }

  // ---------- Весы ----------
  Shove.load = (G, i) => G.bricks.reduce((s, k) => s + (k.alive && k.pz?.pan === i && k.pz.weight ? k.pz.weight : 0), 0);
  const timeOf = G => G.bricks.find(k => k.pz?.pan === 0 && k.kind === 'steel').pz.mt;
  function weigh(G, q, now) {
    const l = Shove.load(G, 0), r = Shove.load(G, 1), a = clamp((r - l) * LEAN, -LEAN_MAX, LEAN_MAX), t = now ? 0 : timeOf(G);
    q.left = l; q.right = r; q.lean = a;
    [-1, 1].forEach((s, i) => {
      const x1 = s * q.arm * (Math.cos(a) - 1), y1 = s * q.arm * Math.sin(a);
      if (now) Object.assign(q.m[i], { x0: x1, x1, y0: y1, y1 }); else aim(q.m[i], t, { x1, y1 }, SWING);
    });
  }
  // Гиря разбита: чашки поехали
  Shove.broken = (G, k, api) => {
    const q = of(G)?.scales;
    if (!q || !k.pz?.weight) return;
    weigh(G, q);
    note(G, 'weight' + k.pz.pan + k.pz.weight);
    api.sfx('creak', api.pan(k.x));
    if (G.focus) AK.Focus.charge(G, k);
  };
  Shove.level = q => q.left === q.right;

  // ---------- Шаг ----------
  // Зеркало повернётся, когда мяч от него отлетит
  Shove.mirrored = (G, k) => { if (k.pz.flip) k.pz.due = !k.pz.due; };
  // Мяч вылетел из круга, который зеркало описывает: раньше поворачиваться нельзя — ударит мяч, которого само отбило
  const clear = (G, k) => !G.balls.some(b => !b.stuck && Math.hypot(b.x - k.x, b.y - k.y) < k.rad + b.r + 3);
  Shove.step = (G, dt, api) => {
    const S = of(G);
    if (!S) return;
    for (const id in S.clocks) {
      const c = S.clocks[id], e = Math.exp(-dt / TAU);
      c.adv = c.goal * dt + (c.rate - c.goal) * TAU * (1 - e);
      c.rate = c.goal + (c.rate - c.goal) * e;
    }
    for (const k of G.bricks) if (k.pz?.due && k.alive && clear(G, k)) {
      k.pz.due = false; k.pz.on = !k.pz.on;
      AK.Puzzle.settle(k);
      api.sfx('ratchet', api.pan(k.x));
      note(G, 'mirror' + Math.round(k.x / 40) + ',' + Math.round(k.y / 40));
      if (G.focus) G.focus.gridDirty = true;
    }
    const q = S.scales;
    if (!q) return;
    q.shown += (q.lean - q.shown) * (1 - Math.exp(-dt * 5));
    if (!moving(q.m[0], timeOf(G)) && !!G.puzzle.flip.a !== Shove.level(q)) AK.Puzzle.toggle(G, 'a', q, api);
  };
  // За кадр деталь прошла по своим часам столько
  Shove.adv = (G, k, dt) => (k.pz.clock ? of(G).clocks[k.pz.clock].adv : dt);
})(window.AK);
