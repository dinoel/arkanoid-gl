'use strict';
// Как выглядят механизмы, которые мяч двигает сам (правила — в shove.js): зубчатые ободья колёс и шестерня между ними,
// рейки засовов, коромысло и цепи весов, точки на гирях, поворотный круг вентилятора. И подсказка прицела: бегущие
// стрелки там, куда всё поедет, если отпустить сейчас.
(function (AK) {
  const { P, U } = AK, { TAU } = U, { GROUP } = AK.Puzzle, S = AK.Shove;
  const R = () => AK.R;
  const DARK = [0.035, 0.05, 0.1], STEEL = [0.3, 0.38, 0.52], EDGE = [0.66, 0.78, 0.96], BRASS = [0.85, 0.6, 0.28], ICE = [0.45, 0.95, 1], WARM = [1, 0.66, 0.25], STOP = [1, 0.32, 0.36];
  const polar = (x, y, r, a) => [x + r * Math.cos(a), y + r * Math.sin(a)];
  const first = (G, f) => G.bricks.find(k => k.pz && f(k.pz));

  // Обод с зубьями: side −1 — зубья внутрь, 1 — наружу; turn — насколько повёрнут
  function rim(r, x, y, rad, teeth, side, turn, hue) {
    r.color(...DARK, 0.92); r.ring(x, y, rad + 6, 12 / (rad + 6));
    r.color(...STEEL, 1); r.ring(x, y, rad + 4, 8 / (rad + 4));
    r.color(...EDGE, 0.5, 1); r.ring(x, y, rad + 4, 1.4 / (rad + 4));
    r.color(...hue, 0.4, 1); r.ring(x, y, rad + 1, 2 / (rad + 1));
    for (let i = 0; i < teeth; i++) {
      const a = turn + (i / teeth) * TAU, b = side > 0 ? rad + 3 : rad - 3, w = 2.6 / b, v = 1.5 / b, e = b + side * 7;
      r.color(...STEEL, 1);
      r.quad(...polar(x, y, b, a - w), ...polar(x, y, b, a + w), ...polar(x, y, e, a + v), ...polar(x, y, e, a - v));
    }
  }
  // Шестерня: тело, зубья, спицы, ось
  function pinion(r, x, y, rad, teeth, turn, hue = BRASS) {
    r.color(...DARK, 0.9); r.disc(x, y, rad + 3);
    r.color(...hue.map(v => v * 0.62), 1);
    for (let i = 0; i < teeth; i++) {
      const a = turn + (i / teeth) * TAU, w = 3.2 / rad;
      r.quad(...polar(x, y, rad - 5, a - w), ...polar(x, y, rad - 5, a + w), ...polar(x, y, rad + 2, a + w * 0.55), ...polar(x, y, rad + 2, a - w * 0.55));
    }
    r.disc(x, y, rad - 4);
    r.color(...hue, 1); r.ring(x, y, rad - 4, 0.16);
    r.color(...DARK, 1); for (let i = 0; i < 4; i++) r.disc(...polar(x, y, (rad - 4) * 0.52, turn + i * TAU / 4), rad * 0.15);
    r.color(1, 0.9, 0.66, 1); r.disc(x, y, 2.8);
  }

  // Колёса: у сцепленных ободья зубчатые и между ними шестерни — видно, почему второе идёт навстречу
  function wheels(G, r, all) {
    const list = Object.values(all), pair = list.find(w => w.geared && w.r > all[w.geared]?.r);
    const turned = w => { const k = first(G, q => q.wheel === w.id); return k.ang - k.bang; };
    for (const w of list) {
      const inner = pair && w.id === pair.geared, side = inner ? 1 : -1, rad = w.r + side * 13, a = turned(w);
      rim(r, w.x, w.y, rad, pair ? w.n * 6 : 0, side, a, GROUP[w.hue]);
      // насечки по зубцам: против них встают прорехи
      for (let i = 0; i < w.n; i++) { const gap = w.gaps.includes(i), [x, y] = polar(w.x, w.y, rad, Math.PI / 2 + i * w.step + a); r.color(...(gap ? GROUP[w.hue] : DARK), 1, gap ? 1 : 0); r.disc(x, y, gap ? 3.4 : 2.4); }
    }
    if (!pair) return;
    const a = pair.r - 13, b = all[pair.geared].r + 13, rad = (a - b) / 2 - 5, turn = turned(pair) * pair.n * 6 / 8;
    for (const s of [0, Math.PI]) pinion(r, ...polar(pair.x, pair.y, (a + b) / 2, s), rad, 8, turn + s);
  }

  // Засовы: направляющие с упорами; у связанных — рейки до стены и шестерня (навстречу) или скоба (вместе), и на ней
  // стрелка от того, кто ведёт, к ведомому
  function bolts(G, r, all) {
    const reach = {}, edge = 26;
    for (const b of Object.values(all)) {
      const k = first(G, q => q.bolt === b.id && q.cap === 1), dx = k.x - k.bx, half = b.cells.length * b.pitch / 2, x0 = 360 - half - 22 - b.pitch, x1 = 360 + half + 22 + b.pitch, hue = GROUP[b.hue];
      r.color(...DARK, 0.9); r.rect(x0, b.y - 3.5, x1 - x0, 7);
      r.color(...hue, 0.3, 1); r.rect(x0, b.y - 1, x1 - x0, 2);
      for (const x of [x0, x1]) { r.color(...STEEL, 1); r.rect(x - 3, b.y - 9, 6, 18); r.color(...hue, 0.8, 1); r.rect(x - 1, b.y - 7, 2, 14); }
      reach[b.id] = { dx, half };
    }
    for (const b of Object.values(all)) for (const id in b.link || {}) {
      const c = all[id], sign = b.link[id], left = q => 360 - reach[q.id].half - 18 + reach[q.id].dx, top = b.y < c.y ? b : c, low = top === b ? c : b, mid = (b.y + c.y) / 2, rad = Math.abs(b.y - c.y) / 2 - 3;
      for (const q of [b, c]) { // рейка: зубья едут вместе с засовом
        const to = left(q), face = q === top ? 1 : -1;
        r.color(...STEEL, 1); r.rect(edge, q.y - 3, to - edge, 6);
        r.color(...EDGE, 0.55, 1); r.rect(edge, q.y - 3, to - edge, 1.2);
        if (sign < 0) { r.color(...STEEL, 1); for (let x = to - 6; x > edge; x -= 9) r.rect(x - 2, q.y + face * 3 - (face < 0 ? 4 : 0), 4, 4); }
      }
      if (sign < 0) pinion(r, edge + 12 + rad, mid, rad, Math.max(7, Math.round(rad * 0.7)), reach[top.id].dx / rad);
      else {
        const x = Math.min(left(b), left(c)) - 16;
        r.color(...DARK, 0.9); r.rect(x - 6, top.y - 7, 12, low.y - top.y + 14);
        r.color(...BRASS, 1); r.rect(x - 4, top.y - 5, 8, low.y - top.y + 10);
        r.color(1, 0.9, 0.66, 1); r.disc(x, b.y, 2.6); // к ведущему скоба приклёпана, на ведомом лежит крюком
        r.color(...DARK, 1); r.disc(x, c.y, 3);
      }
      const x = sign < 0 ? edge + 12 + rad : Math.min(left(b), left(c)) - 16, way = Math.sign(c.y - b.y), col = GROUP[b.hue];
      r.color(...col.map(v => 0.35 + 0.65 * v), 1, 1);
      for (const d of sign < 0 ? [-3, 4] : [-5, 2]) { const y = mid + d * way; r.line(x - 5, y - 2.5 * way, x, y + 2.5 * way, 2.2); r.line(x, y + 2.5 * way, x + 5, y - 2.5 * way, 2.2); }
    }
  }

  // Весы: крюк под потолком, выгнутое коромысло, цепи к чашкам
  function scales(G, r, q, t) {
    const a = q.shown, c = Math.cos(a), n = Math.sin(a), N = 18, at = (u, v = 0) => [q.x + u * c - v * n, q.y + u * n + v * c], arch = u => -9 * (1 - (u / q.arm) ** 2), level = S.level(q), hue = level ? [0.5, 1, 0.6] : BRASS;
    [-1, 1].forEach((s, i) => {
      const k = first(G, p => p.pan === i && !p.weight), [ex, ey] = at(s * q.arm);
      for (const side of [-1, 1]) { // цепь: звенья через одно — плашмя и ребром
        const x1 = k.x + side * (q.w / 2 - 8), y1 = k.y - 6, len = Math.hypot(x1 - ex, y1 - ey), m = Math.round(len / 9);
        for (let j = 1; j < m; j++) {
          const u = j / m, x = ex + (x1 - ex) * u, y = ey + (y1 - ey) * u + 5 * Math.sin(u * Math.PI) * 0.6;
          r.color(...DARK, 0.9); r.disc(x, y, 4);
          r.color(0.78, 0.6, 0.34, 1); if (j % 2) r.ring(x, y, 3.6, 0.42); else r.disc(x, y, 2);
        }
        r.color(...BRASS, 1); r.disc(x1, y1, 3.6);
      }
      r.color(...DARK, 1); r.disc(ex, ey, 9); r.color(...hue, 1); r.ring(ex, ey, 7.5, 0.36);
    });
    for (const [w, col, dy] of [[1, DARK, 0], [0.7, BRASS.map(v => v * 0.62), 0], [0.2, [1, 0.86, 0.55], -2.6]]) {
      r.color(...col, 1);
      for (let i = 0; i < N; i++) {
        const u = q.arm * (2 * i / N - 1), v = q.arm * (2 * (i + 1) / N - 1), h = z => (17 - 9 * Math.abs(z) / q.arm) * w;
        const [x0, y0] = at(u, arch(u) + dy), [x1, y1] = at(v, arch(v) + dy); r.line(x0, y0, x1, y1, (h(u) + h(v)) / 2);
      }
    }
    r.color(...DARK, 1); r.rect(q.x - 4, 72, 8, q.y - 78); r.disc(q.x, q.y - 9, 14);
    r.color(...hue, 1, level ? 1 : 0); r.ring(q.x, q.y - 9, 12, 0.26); r.disc(q.x, q.y - 9, 4);
    if (level) { r.color(...hue, 0.4 + 0.15 * Math.sin(t * 4), 1); r.soft(q.x, q.y - 9, 46); }
  }

  // Поворотный круг вентилятора: четыре паза, светится тот, куда он дует
  function table(k, r, t) {
    const now = k.gear.base ?? 0;
    r.color(...DARK, 0.75); r.disc(k.x, k.y, 53);
    r.color(...STEEL, 1); r.ring(k.x, k.y, 53, 0.09); r.color(...ICE, 0.35, 1); r.ring(k.x, k.y, 50, 0.03);
    for (let i = 0; i < 36; i++) { r.color(...STEEL.map(v => v * 1.3), 1); r.disc(...polar(k.x, k.y, 46, i * TAU / 36 + now), 1.6); }
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, on = Math.cos(a - now) > 0.9;
      r.color(...(on ? ICE : STEEL), on ? 0.9 : 1, on ? 1 : 0); r.disc(...polar(k.x, k.y, 50.5, a), on ? 4.4 : 3);
    }
  }

  // Под кирпичами
  function under(G, t) {
    const s = G.puzzle.shove, r = R();
    if (!s) return;
    r.lit(0);
    if (Object.keys(s.wheels).length) wheels(G, r, s.wheels);
    if (Object.keys(s.bolts).length) bolts(G, r, s.bolts);
    if (s.scales) scales(G, r, s.scales, t);
    for (const k of G.bricks) if (k.alive && k.pz?.vane) table(k, r, t);
  }

  // Точки на гире, как на игральной кости
  const PIPS = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]];
  function over(k, r, toW, t) {
    if (k.pz.weight) {
      const n = k.pz.weight, h = Math.max(...k.local), q = 6.2 + n * 0.55, size = 3.1 + 0.16 * n;
      for (const [x, y] of PIPS[n]) { const p = toW(x * q, y * q + h * 0.06); r.color(0.05, 0.03, 0.02, 0.9); r.disc(...p, size + 1.7); r.color(1, 0.96, 0.84, 1); r.disc(...p, size); }
      return true;
    }
    if (k.pz.cap) { // упор: стрелка внутрь — туда он и толкает
      const d = k.pz.cap, hue = GROUP[k.pz.hue] || ICE;
      r.color(...hue, 1, 1);
      for (const o of [-3, 4]) { r.line(...toW(-12 * d + (o - 3) * d, -7), ...toW(-12 * d + (o + 2) * d, -1), 2.6); r.line(...toW(-12 * d + (o + 2) * d, -1), ...toW(-12 * d + (o - 3) * d, 5), 2.6); }
      return true;
    }
    return false;
  }

  // ---------- Прицел ----------
  // Стрелки бегут по пути at(u) → [x, y, направление]; u — от 0 до 1
  function flow(r, at, n, t, col, size = 9.5) {
    for (let i = 0; i < n; i++) {
      const u = (t * 0.9 + i / n) % 1, q = Math.sin(u * Math.PI), [x, y, a] = at(u), arm = s => [x - size * Math.cos(a) + s * size * 0.85 * Math.sin(a), y - size * Math.sin(a) - s * size * 0.85 * Math.cos(a)];
      for (const [w, c, m] of [[6, DARK, 0], [3.2, col, 1]]) { r.color(...c, (m ? 1 : 0.7) * q, m); r.line(...arm(1), x, y, w); r.line(...arm(-1), x, y, w); r.disc(x, y, w / 2); }
    }
  }
  const o = {};
  function sight(G, p, t) {
    const r = R(), s = G.puzzle.shove, w = p.push, path = p.path;
    r.lit(0);
    for (const k of p.flips || []) { // зеркала, что повернутся после отражения
      const from = k.ang, d = Math.sin(S.lean(k, 1) - k.ang) > 0 ? 1 : -1;
      for (const e of [0, Math.PI]) flow(r, u => [...polar(k.x, k.y, 42, from + e + d * (0.2 + 1.1 * u)), from + e + d * (0.2 + 1.1 * u) + d * Math.PI / 2], 2, t, ICE, 6);
    }
    if (!w) return;
    const { k } = w, x = path[path.length - 2], y = path[path.length - 1];
    if (w.stuck) { r.color(...DARK, 0.85); r.disc(k.x, k.y, 17); r.color(...STOP, 1, 1); r.ring(k.x, k.y, 15, 0.2); r.line(k.x - 9, k.y - 9, k.x + 9, k.y + 9, 3); return; }
    if (w.type === 'wheel') {
      const run = (q, dir, col, a0) => { const rad = q.r + (q.geared && q.r < 120 ? -22 : 22), step = q.step * 0.95; for (let e = 0; e < (a0 == null ? 3 : 1); e++) flow(r, u => { const a = (a0 ?? e * TAU / 3 - Math.PI / 2) + dir * (step * u - (a0 == null ? step / 2 : 0)); return [...polar(q.x, q.y, rad, a), a + dir * Math.PI / 2]; }, 3, t, col); };
      const q = s.wheels[w.id];
      run(q, w.dir, ICE, Math.atan2(y - q.y, x - q.x));
      if (q.geared) run(s.wheels[q.geared], -w.dir, WARM);
    } else if (w.type === 'bolt') {
      const run = (b, dir, col) => { const c = first(G, z => z.bolt === b.id && z.cap === dir); flow(r, u => [c.x + dir * (16 + 84 * u), b.y, dir > 0 ? 0 : Math.PI], 3, t, col); };
      const b = s.bolts[w.id]; run(b, w.dir, ICE);
      for (const id in b.link || {}) { const q = s.bolts[id], d = w.dir * b.link[id]; if (Math.abs(q.pos + d) <= 1) run(q, d, WARM); }
    } else if (w.type === 'tip') {
      const hw = -k.local[0] - 14, c = Math.cos(k.ang), n = Math.sin(k.ang);
      for (const e of [-1, 1]) { const v = -e * -w.dir; flow(r, u => [k.x + e * hw * c, k.y + e * hw * n + v * (14 + 26 * u), v * Math.PI / 2], 2, t, e * w.dir > 0 ? WARM : ICE); }
    } else if (w.type === 'vane') {
      const a0 = Math.atan2(y - k.y, x - k.x);
      flow(r, u => { const a = a0 + w.dir * (0.2 + 1.35 * u); return [...polar(k.x, k.y, 64, a), a + w.dir * Math.PI / 2]; }, 3, t, ICE);
    } else if (w.type === 'clock') { // по ходу — подгонит, навстречу — притормозит
      P.pose(k.motion, k.bx, k.by, k.bang, k.pz.mt + S.ahead(G, k, p.distance / G.targetSpeed()), o); // где деталь будет, когда мяч долетит
      const a = Math.atan2(o.vy * w.dir, o.vx * w.dir), n = Math.hypot(k.local[0], k.local[1]);
      flow(r, u => [o.x + Math.cos(a) * (n * 0.4 + 50 * u), o.y + Math.sin(a) * (n * 0.4 + 50 * u), a], w.dir > 0 ? 3 : 2, t, w.dir > 0 ? ICE : WARM);
    }
  }

  // Нора, куда ещё не залетал: серый водоворот и вопрос
  function unknown(r, p, t) {
    r.color(0.55, 0.62, 0.75, 0.16, 1); r.soft(p.x, p.y, p.r * 2.2);
    r.color(0.02, 0.02, 0.05, 0.9); r.disc(p.x, p.y, p.r);
    r.color(0.5, 0.56, 0.7, 0.85, 1); r.ring(p.x, p.y, p.r, 0.12);
    for (let i = 0; i < 9; i++) { const a = t * 0.5 + i * TAU / 9; r.color(0.6, 0.68, 0.82, 0.25 + 0.2 * Math.sin(t * 2 + i * 2), 1); r.disc(...polar(p.x, p.y, p.r * 0.76, a), 1.6); }
    const q = p.r * 0.3, y = p.y - q * 0.55 + Math.sin(t * 2.2 + p.x) * 0.8, dot = (a, rad = q) => polar(p.x, y, rad, a);
    r.color(0.9, 0.95, 1, 1);
    let was = dot(Math.PI * 1.02);
    for (let i = 1; i <= 12; i++) { const now = dot(Math.PI * (1.02 + 1.4 * i / 12)); r.line(...was, ...now, 3); r.disc(...now, 1.5); was = now; }
    r.line(...was, p.x, y + q * 1.5, 3); r.disc(p.x, y + q * 1.5, 1.5); r.disc(p.x, y + q * 2.35, 2.1);
  }

  Object.assign(S, { draw: { under, over, sight, unknown } });
})(window.AK);
