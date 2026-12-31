'use strict';
// Как выглядят механизмы головоломок (сама их работа — в puzzle.js): порталы, рельсы, значки на деталях, зеркала,
// колокола, звёзды, таймеры, огнепроводные шнуры и их свет для глобального освещения.
(function (AK) {
  const { U, P } = AK;
  const { GROUP, BELLS, SW_COOL, flipped, running, portalOn } = AK.Puzzle;
  // ---------- Рисование ----------
  const R = () => AK.R;
  // Направляющая одна на всё кольцо. Для заслонки метки показывают крайние положения центра.
  function rails(G, r) {
    r.lit(0);
    for (const k of G.puzzle.rails) {
      if (!k.alive) continue;
      const m = k.motion, c = GROUP[k.pz.track];
      if (m.type === 'orbit') {
        r.color(...c, 0.11, 1); r.ring(m.cx, m.cy, m.r + 4, 8 / (m.r + 4));
        r.color(...c, 0.48, 1); r.ring(m.cx, m.cy, m.r + 1, 2 / (m.r + 1));
        for (let i = 0; i < 24; i++) {
          const a = i * Math.PI / 12;
          r.disc(m.cx + Math.cos(a) * m.r, m.cy + Math.sin(a) * m.r, i % 3 ? 1.4 : 2.8);
        }
      } else if (m.type === 'track') {
        railway(r, m, c);
      } else {
        const x = k.bx, y = k.by, len = Math.abs(m.amp);
        r.color(...c, 0.16, 1); r.line(x - len, y, x + len, y, 7);
        r.color(...c, 0.62, 1); r.line(x - len, y, x + len, y, 1.6);
        for (const end of [x - len, x + len]) r.line(end, y - 6, end, y + 6, 2.6);
      }
    }
  }
  // Железная дорога: шпалы и два рельса
  const spot = { x: 0, y: 0, tx: 0, ty: 0, k: 0 };
  function railway(r, m, c) {
    const per = P.trackLen(m), n = Math.round(per / 15), G2 = 7;
    const pts = m.pts ||= Array.from({ length: n }, (_, i) => { P.trackAt(m, (i / n) * per, spot); return [spot.x, spot.y, spot.tx, spot.ty]; });
    for (const [x, y, tx, ty] of pts) {
      r.color(0.02, 0.04, 0.1, 0.75); r.line(x - ty * 13, y + tx * 13, x + ty * 13, y - tx * 13, 6);
      r.color(...c, 0.2, 1); r.line(x - ty * 12, y + tx * 12, x + ty * 12, y - tx * 12, 2.4);
    }
    for (let i = 0; i < n; i++) {
      const [x, y, tx, ty] = pts[i], [u, v, ux, uy] = pts[(i + 1) % n];
      for (const q of [-G2, G2]) { r.color(...c, 0.62, 1); r.line(x - ty * q, y + tx * q, u - uy * q, v + ux * q, 1.7); }
    }
  }
  // Дуга на долю f круга, от верха по часовой стрелке
  function arc(r, x, y, rad, f, w) {
    const n = Math.max(2, Math.ceil(28 * f));
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / n) * f * U.TAU, b = -Math.PI / 2 + ((i + 1) / n) * f * U.TAU;
      r.line(x + rad * Math.cos(a), y + rad * Math.sin(a), x + rad * Math.cos(b), y + rad * Math.sin(b), w);
    }
  }
  // Пятиконечная звезда радиуса q
  function star(r, x, y, q, turn = 0) {
    for (let i = 0; i < 5; i++) {
      const a = turn + i * Math.PI * 0.4, at = (b, l) => [x + Math.sin(b) * l, y - Math.cos(b) * l];
      r.tri(...at(a - 0.63, q * 0.42), ...at(a, q), ...at(a + 0.63, q * 0.42));
    }
    r.disc(x, y, q * 0.44);
  }

  // Огнепроводные шнуры: какие заряды сейчас достают друг до друга. Те, что ведут к сердцу или кристаллу, — ярче.
  function cords(G, r, t) {
    const list = G.bricks.filter(k => k.alive && !k.ghost && (k.kind === 'explosive' || k.kind === 'heart' || k.pz?.star));
    const near = (a, b) => a.kind === 'explosive' && Math.hypot(a.x - b.x, a.y - b.y) - b.rad * 0.5 < G.BLAST_R;
    const hot = new Set(list.filter(k => k.kind !== 'explosive'));
    for (const b of hot) for (const a of list) if (!hot.has(a) && near(a, b)) hot.add(a);
    r.lit(0);
    for (const a of list) for (const b of list) {
      if (a === b || !near(a, b) || (b.kind === 'explosive' && list.indexOf(b) < list.indexOf(a) && near(b, a))) continue;
      const live = hot.has(b) && hot.has(a), dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      r.color(0.05, 0.02, 0.02, 0.7); r.line(a.x, a.y, b.x, b.y, 6);
      r.color(1, live ? 0.62 : 0.4, 0.14, live ? 0.95 : 0.4, 1); r.line(a.x, a.y, b.x, b.y, 2.4);
      if (live) for (let s = (t * 60) % 16; s < len; s += 16) { r.color(1, 0.85, 0.45, 0.9, 1); r.disc(a.x + dx * s / len, a.y + dy * s / len, 2.1); }
    }
    // взорванный заряд скоро вернётся: контур и дуга ожидания
    for (const q of G.puzzle.grow) {
      const k = q.k, w = k.world, f = 1 - Math.max(0, q.t) / k.pz.regrow;
      r.color(1, 0.5, 0.15, 0.2 + 0.4 * f, 1);
      for (let i = 0; i < k.n; i++) { const j = (i + 1) % k.n; r.line(w[i * 2], w[i * 2 + 1], w[j * 2], w[j * 2 + 1], 1.3); }
      arc(r, k.x, k.y, 9, f, 2);
    }
  }

  // Созвездие: линии между соседками, у зажжённой пары — яркие
  function links(G, r, t) {
    const lamps = G.puzzle.code.lamps;
    for (const a of lamps) for (const id of a.pz.links) {
      if (id < a.pz.sky) continue;
      const b = lamps.find(k => k.pz.sky === id), on = a.pz.lit && b.pz.lit;
      r.color(0.45, 0.75, 1, on ? 0.35 : 0.1, 1); r.line(a.x, a.y, b.x, b.y, on ? 8 : 5);
      r.color(...(on ? [1, 0.9, 0.6] : [0.5, 0.75, 1]), on ? 1 : 0.5, 1); r.line(a.x, a.y, b.x, b.y, on ? 2.4 : 1.4);
    }
  }
  // Ноты, которые надо прозвенеть: высота точки — какой колокол, цвет — его же
  function score(G, r, t) {
    const code = G.puzzle.code, n = code.order.length, gap = 38, w = gap * n + 16, x0 = code.x - w / 2, y = code.y;
    const bad = code.wrong, on = code.done;
    r.color(0.02 + 0.3 * bad, 0.05, 0.13, 0.94); r.rect(x0, y - 27, w, 54);
    r.color(...(bad > 0 ? [1, 0.35, 0.35] : [0.45, 0.8, 1]), 0.75, 1);
    for (const [ax, ay, bx, by] of [[x0, y - 27, x0 + w, y - 27], [x0, y + 27, x0 + w, y + 27], [x0, y - 27, x0, y + 27], [x0 + w, y - 27, x0 + w, y + 27]]) r.line(ax, ay, bx, by, 1.6);
    for (const q of [-13, 0, 13]) { r.color(0.5, 0.75, 1, 0.2, 1); r.line(x0 + 6, y + q, x0 + w - 6, y + q, 1.2); }
    code.order.forEach((b, i) => {
      const x = x0 + 8 + gap * (i + 0.5), py = y + 13 - 8.7 * b, c = BELLS[b], done = on || i < code.step, next = !on && i === code.step;
      const p = next ? 0.5 + 0.5 * Math.sin(t * 6) : 0;
      if (code.rounds && !done) { // по слуху: сколько нот — видно, какие — слушай
        const far = i >= code.goal, now = code.play != null && Math.floor(code.play) === i;
        r.color(0.62, 0.72, 0.88, now ? 1 : far ? 0.18 : 0.5, 1); r.ring(x, y, now ? 11 : 7, now ? 0.4 : 0.26); if (now) r.soft(x, y, 26);
        return;
      }
      r.color(...c, done ? 1 : next ? 0.95 : 0.55, 1);
      if (done) { r.disc(x, py, 8); r.soft(x, py, 22); } else r.ring(x, py, 8 + 2.5 * p, 0.32);
      r.line(x + 7, py, x + 7, py - 15, 2);
      if (next) { r.color(1, 1, 1, 0.6 + 0.4 * p, 1); r.tri(x - 5, y + 36 + 3 * p, x + 5, y + 36 + 3 * p, x, y + 30 + 3 * p); }
    });
  }

  // Прилив: в узких башенках по бокам стоит вода. Высокая — открыты голубые двери, низкая — оранжевые.
  function tide(G, r, t) {
    const pz = G.puzzle, high = flipped(G, 'a');
    pz.sea = (pz.sea ?? 0) + ((high ? 1 : 0) - (pz.sea ?? 0)) * 0.06;
    const y = 440 - 330 * pz.sea, c = GROUP[high ? 'a' : 'b'];
    r.lit(0);
    for (const x0 of [16, 644]) {
      r.color(0.01, 0.04, 0.1, 0.55); r.rect(x0, 72, 60, 399);
      for (let i = 0; i < 10; i++) {
        const xa = x0 + i * 6, f = u => y + 4 * Math.sin(u * 0.13 + t * 2.4) + 2.5 * Math.sin(u * 0.29 - t * 3.1);
        r.color(0.05, 0.42, 0.72, 0.62); r.quad(xa, f(xa), xa + 6, f(xa + 6), xa + 6, 471, xa, 471);
        r.color(0.6, 0.95, 1, 0.9, 1); r.line(xa, f(xa), xa + 6, f(xa + 6), 2);
      }
      for (let i = 0; i < 6; i++) {
        const u = (t * 0.22 + i * 0.37) % 1, by = 468 - (468 - y) * u;
        r.color(0.6, 0.95, 1, 0.5 * (1 - u), 1); r.ring(x0 + 10 + (i * 23) % 42 + 3 * Math.sin(t * 2 + i), by, 2.4 + 1.6 * u, 0.3);
      }
      for (let i = 0; i <= 10; i++) { r.color(...c, i % 5 ? 0.35 : 0.8, 1); r.line(x0 + 4, 110 + 33 * i, x0 + (i % 5 ? 12 : 20), 110 + 33 * i, 1.6); }
    }
  }

  // Гирлянда огоньков под балкой с колоколами. Мелодия набрана — огоньки бегут.
  function lights(G, r, t) {
    const posts = [16, 110, 270, 450, 590, 704], done = G.puzzle.code.done, y0 = 230;
    r.lit(0);
    for (let i = 0, n = 0; i + 1 < posts.length; i++) {
      const a = posts[i], w = posts[i + 1] - a, m = Math.round(w / 20), sag = (u, k) => y0 + k * w * 0.17 * 4 * u * (1 - u);
      for (let j = 0; j < m; j++, n++) {
        const u = j / m, v = (j + 1) / m, c = BELLS[n % 4], x = a + w * u, y = sag(u, 1);
        r.color(0.1, 0.24, 0.2, 0.95); r.line(x, y, a + w * v, sag(v, 1), 1.8);
        const q = done ? 0.5 + 0.5 * Math.sin(t * 9 - n * 1.1) : 0.55 + 0.45 * Math.sin(t * 1.7 + n * 2.4);
        r.color(...c, 0.16 + 0.34 * q, 1); r.soft(x, y + 5, 13);
        r.color(...c.map(z => 0.3 + 0.7 * z), 0.45 + 0.55 * q, 1); r.disc(x, y + 5, 3);
      }
    }
  }

  // Кракен: тело, глаза и щупальца — тенью позади деталей. Глаза загораются вместе с лампами, пасть — когда открыта.
  function kraken(G, r, t) {
    const pz = G.puzzle, dead = G.focus?.result ? 1 : 0, eyes = [flipped(G, 'a'), flipped(G, 'b')], open = eyes[0] && eyes[1];
    const breath = Math.sin(t * 1.3), skin = [0.035, 0.17, 0.22], rim = [0.16, 0.75, 0.72];
    r.lit(0);
    // щупальца: от тела вниз и в стороны, кончики завиваются; присоски — по нижней стороне
    for (const s of [-1, 1]) for (let j = 0; j < 4; j++) {
      let x = 360 + s * (40 + 34 * j), y = 440 - 26 * j, a = Math.PI / 2 - s * (0.25 + 0.42 * j);
      const n = 26, len = 11.5 + 1.2 * j;
      for (let i = 0; i < n; i++) {
        const u = i / n, w = (1 - u) * (17 - 1.5 * j) + 3;
        a += s * (0.09 * Math.sin(t * 1.1 + j * 1.7 - u * 5) + (u > 0.55 ? 0.24 : -0.02) * (j % 2 ? 1 : -0.8)) * (1 - 0.7 * dead);
        const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
        r.color(...skin, 0.8); r.line(x, y, nx, ny, 2 * w);
        r.color(...rim, 0.3 * (1 - 0.6 * u), 1); r.line(x + Math.sin(a) * w, y - Math.cos(a) * w, nx + Math.sin(a) * w, ny - Math.cos(a) * w, 1.6);
        if (i % 2) { r.color(...rim, 0.34, 1); r.ring(x - Math.sin(a) * w * 0.45, y + Math.cos(a) * w * 0.45, w * 0.3 + 1, 0.3); }
        x = nx; y = ny;
      }
    }
    // мантия: острый купол
    const N = 40, dome = [];
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * U.TAU, k = Math.sin(u), up = k < 0 ? 1 + 0.12 * Math.max(0, -k) ** 8 : 1;
      dome.push(360 + Math.cos(u) * (205 + 4 * breath) * (1 - 0.1 * k), 262 + k * (k < 0 ? 172 : 205) * up);
    }
    for (let i = 0; i < N; i++) { r.color(...skin, 0.72); r.tri(360, 262, dome[i * 2], dome[i * 2 + 1], dome[i * 2 + 2], dome[i * 2 + 3]); }
    for (let i = 0; i < N; i++) { r.color(...rim, 0.42, 1); r.line(dome[i * 2], dome[i * 2 + 1], dome[i * 2 + 2], dome[i * 2 + 3], 2); }
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, d = 40 + 9 * i; // пятна на коже
      r.color(...rim, 0.07 + 0.03 * Math.sin(t * 2 + i), 1); r.disc(360 + Math.cos(a) * d * 1.05, 210 + Math.sin(a) * d * 0.62, 6 + (i * 7) % 9);
    }
    // глаза за лампами
    [-1, 1].forEach((s, i) => {
      const x = 360 + s * 112, y = 188, lit = eyes[i], c = lit ? [1, 0.78, 0.2] : [0.3, 0.72, 0.7];
      r.color(...c, lit ? 0.5 : 0.16, 1); r.soft(x, y, 110);
      r.color(0.01, 0.05, 0.07, 0.95); r.disc(x, y, 50);
      r.color(...c, lit ? 0.42 : 0.12, 1); r.disc(x, y, 45);
      r.color(...c, lit ? 1 : 0.55, 1); r.ring(x, y, 48, 0.09); r.ring(x, y, 34, 0.05);
      for (let q = 0; q < 16; q++) { // радужка
        const a = q * Math.PI / 8 + 0.1 * Math.sin(t * 0.8);
        r.color(...c, lit ? 0.5 : 0.2, 1); r.line(x + 25 * Math.cos(a), y + 25 * Math.sin(a), x + 32 * Math.cos(a), y + 32 * Math.sin(a), 1.6);
      }
    });
    // пасть
    r.color(open ? 0.5 : 0.1, open ? 0.06 : 0.04, 0.06, 0.8); r.rect(264, 255, 192, 190);
    if (open) { r.color(1, 0.25, 0.15, 0.3 + 0.1 * Math.sin(t * 7), 1); r.soft(360, 370, 130); }
  }

  // Порталы, провода и импульсы связей — под кирпичами
  function drawUnder(G, t) {
    const r = R(), pz = G.puzzle;
    if (pz.look === 'tide') tide(G, r, t);
    if (pz.look === 'kraken') kraken(G, r, t);
    if (pz.look === 'lights') lights(G, r, t);
    if (pz.rails.length) rails(G, r);
    if (pz.fuse) cords(G, r, t);
    if (pz.code && !pz.code.order) links(G, r, t);
    AK.Shove.draw.under(G, t);
    if (pz.wires) AK.Wires.draw(G, pz.wires, t);
    for (const p of G.puzzle.portals) {
      if (p.dark) { r.lit(0); AK.Shove.draw.unknown(r, p, t); continue; }
      const on = portalOn(G, p), c = GROUP[p.hue], a = on ? 1 : 0.25, gl = p.glow;
      r.lit(0);
      r.color(c[0], c[1], c[2], (0.18 + 0.4 * gl) * a, 1); r.soft(p.x, p.y, p.r * 2.4);
      r.color(0.02, 0.01, 0.05, 0.85); r.disc(p.x, p.y, p.r);
      // закрученные дуги
      for (let i = 0; i < 3; i++) {
        const sp = on ? t * 2.4 : t * 0.3;
        for (let j = 0; j < 10; j++) {
          const u = j / 10, ang = sp + i * 2.094 + u * 2.2, rr = p.r * (0.95 - 0.6 * u);
          r.color(c[0], c[1], c[2], (0.7 - 0.6 * u) * a, 1);
          r.disc(p.x + Math.cos(ang) * rr, p.y + Math.sin(ang) * rr, 2.4 - 1.4 * u);
        }
      }
      r.color(c[0], c[1], c[2], 0.9 * a, 1); r.ring(p.x, p.y, p.r, 0.14);
      // воронка: сходящиеся к порталу кольца по её радиусу
      if (p.pull && on) for (let i = 0; i < 3; i++) {
        const f = 1 - ((t * 0.45 + i / 3) % 1), rr = p.r + (p.pull - p.r) * f;
        r.color(c[0], c[1], c[2], 0.16 * (1 - f) * f * 4, 1); r.ring(p.x, p.y, rr, 2 / rr);
      }
      r.color(1, 1, 1, (0.25 + 0.5 * gl) * a, 1); r.ring(p.x, p.y, p.r * 0.5, 0.2);
    }
    for (const q of G.puzzle.pulses) {
      const f = q.t / 0.7, tx = q.k.x, ty = q.k.y;
      const x = q.x0 + (tx - q.x0) * Math.min(1, f * 1.6), y = q.y0 + (ty - q.y0) * Math.min(1, f * 1.6);
      r.color(q.col[0], q.col[1], q.col[2], 0.35 * (1 - f), 1); r.line(q.x0, q.y0, x, y, 2);
      r.color(q.col[0], q.col[1], q.col[2], 1 - f, 1); r.soft(x, y, 14);
    }
    if (pz.code?.order) score(G, r, t);
  }

  // Зеркало рисуется само, без кирпича: стальная оправа, светлое стекло и бегущий по нему блик. У поворотного
  // видно ось и тень второго положения.
  function mirror(k, s, t) {
    const r = R(), a = k.pz.shown, hw = -k.local[0] * s, c = Math.cos(a), n = Math.sin(a), at = (u, v) => [k.x + u * c - v * n, k.y + u * n + v * c];
    const gc = GROUP[k.pz.group] || GROUP.a;
    r.lit(0);
    if (k.pz.turn) other(r, k, hw, gc, 0.32);
    r.color(0.4, 0.8, 1, 0.1 + 0.5 * k.flash, 1); r.soft(k.x, k.y, hw * 1.2);
    r.color(0.1, 0.15, 0.24, 1); r.line(...at(-hw, 0), ...at(hw, 0), 14);
    r.color(0.13, 0.36, 0.52, 1); r.line(...at(-hw + 3, 0), ...at(hw - 3, 0), 10);
    r.color(0.36, 0.68, 0.84, 1); r.line(...at(-hw + 3, -1.8), ...at(hw - 3, -1.8), 4);
    r.color(0.55, 0.9, 1, 0.85, 1);
    for (const v of [-5.8, 5.8]) r.line(...at(-hw + 3, v), ...at(hw - 3, v), 1.4);
    const u = ((t * 0.35 + k.phase) % 1.6) * 2 * hw - hw;
    if (u < hw - 8) { r.color(1, 1, 1, 0.8, 1); r.line(...at(u, 4.5), ...at(u + 7, -4.5), 3); r.color(1, 1, 1, 0.4, 1); r.soft(...at(u + 3, 0), 13); }
    r.color(1, 1, 1, k.flash, 1); r.line(...at(-hw, 0), ...at(hw, 0), 13);
    for (const e of [-hw, hw]) {
      r.color(0.09, 0.13, 0.21, 1); r.disc(...at(e, 0), 8.5);
      r.color(0.62, 0.7, 0.84, 1); r.disc(...at(e, 0), 6.2);
    }
    if (k.pz.turn) pivot(r, k, gc);
  }
  // Поворотная планка: пунктиром — второе положение; ось цвета лампы
  function other(r, k, hw, gc, orbit) {
    const b = k.ang === k.bang ? k.bang + k.pz.turn : k.bang, x = Math.cos(b) * hw, y = Math.sin(b) * hw;
    r.color(...gc, 0.2, 1);
    for (let i = -4; i < 4; i++) r.line(k.x + x * i / 4, k.y + y * i / 4, k.x + x * (i + 0.55) / 4, k.y + y * (i + 0.55) / 4, 5);
    if (orbit) { r.color(...gc, orbit, 1); r.ring(k.x, k.y, hw + 5, 0.03); }
  }
  function pivot(r, k, gc) {
    r.color(0.04, 0.08, 0.16, 1); r.disc(k.x, k.y, 11);
    r.color(...gc, 1, 1); r.ring(k.x, k.y, 10, 0.24); r.disc(k.x, k.y, 3.4);
  }
  // Жёлоб для лавы: огнеупорная плита в стальной оправе; с высокого края — бортик, стрелки показывают, куда потечёт
  function chute(k, s, t) {
    const r = R(), a = k.pz.shown, hw = -k.local[0] * s, c = Math.cos(a), n = Math.sin(a), at = (u, v) => [k.x + u * c - v * n, k.y + u * n + v * c];
    const gc = GROUP[k.pz.group] || GROUP.a, down = n > 0 ? 1 : -1;
    r.lit(0);
    if (k.pz.turn) other(r, k, hw, gc, 0);
    r.lit(r.gi ? 0.62 : 0);
    r.color(0.03, 0.03, 0.05, 1); r.line(...at(-hw, 0), ...at(hw, 0), 14.5);
    r.color(0.27, 0.23, 0.24, 1); r.line(...at(-hw + 1.5, 0.6), ...at(hw - 1.5, 0.6), 11);
    r.color(0.5, 0.41, 0.38, 1); r.line(...at(-hw + 1.5, -2.6), ...at(hw - 1.5, -2.6), 4.4);
    r.color(0.86, 0.74, 0.66, 1); r.line(...at(-hw + 1.5, -4.9), ...at(hw - 1.5, -4.9), 1.3);
    r.color(0.12, 0.1, 0.12, 1);
    for (let u = -hw + 20; u < hw - 8; u += 22) r.line(...at(u, -4.6), ...at(u + 3, 5.6), 1.4); // швы кирпичной кладки
    for (const e of [-1, 1]) { r.color(0.46, 0.52, 0.64, 1); r.line(...at(e * (hw - 3), -5.4), ...at(e * (hw - 3), 5.8), 6); r.color(0.82, 0.88, 1, 1); r.line(...at(e * (hw - 3) - 2, -5.2), ...at(e * (hw - 3) - 2, 5.4), 1.2); }
    r.lit(0);
    for (let i = 0; i < 3; i++) {
      const f = (t * 0.5 + i / 3) % 1, u = down * (2 * f - 1) * (hw - 14), q = 0.75 * Math.sin(f * Math.PI);
      r.color(1, 0.55, 0.15, q, 1); r.line(...at(u - down * 4, -11), ...at(u, -14.5), 1.8); r.line(...at(u, -14.5), ...at(u - down * 4, -18), 1.8);
    }
    r.color(1, 1, 1, k.flash * 0.8, 1); r.line(...at(-hw, 0), ...at(hw, 0), 13);
    if (k.pz.turn) pivot(r, k, gc);
  }
  // Решётка: лава протечёт между прутьями, мяч — нет
  function grate(k, s) {
    const r = R(), hw = -k.local[0] * s, hh = -k.local[1] + 1.5, c = Math.cos(k.ang), n = Math.sin(k.ang), at = (u, v) => [k.x + u * c - v * n, k.y + u * n + v * c];
    r.lit(r.gi ? 0.62 : 0);
    for (let u = -hw + 5, i = 0; u <= hw - 3; u += 9.2, i++) {
      r.color(0.02, 0.03, 0.05, 1); r.line(...at(u, -hh - 1), ...at(u, hh + 1), 5.4);
      r.color(0.5, 0.57, 0.7, 1); r.line(...at(u, -hh), ...at(u, hh), 3.6);
      r.color(0.92, 0.96, 1, 1); r.line(...at(u - 1, -hh), ...at(u - 1, hh), 1.1);
    }
    r.color(0.02, 0.03, 0.05, 1); r.line(...at(-hw, 0), ...at(hw, 0), 4.6);
    r.color(0.66, 0.73, 0.86, 1); r.line(...at(-hw, -0.4), ...at(hw, -0.4), 2.4);
    r.lit(0);
    if (k.flash > 0) { r.color(1, 1, 1, k.flash * 0.8, 1); r.line(...at(-hw, 0), ...at(hw, 0), 9); }
  }
  // Щит сердца: сколько на нём звеньев, столько бамперов мяч должен задеть; удар без заряда — щит вспыхивает
  function shield(r, k, s, t) {
    const n = k.pz.shield, rad = (Math.hypot(k.local[0], k.local[1]) + 6) * s, hit = k.flash, b = 0.5 + 0.5 * Math.sin(t * 2.6 + k.phase);
    r.color(0.35, 0.75, 1, 0.1 + 0.06 * b + 0.45 * hit, 1); r.disc(k.x, k.y, rad);
    r.color(0.45, 0.85, 1, 0.55 + 0.45 * hit, 1); r.ring(k.x, k.y, rad, 0.06);
    r.color(1, 1, 1, 0.5, 1); arc(r, k.x, k.y, rad - 4, 0.14, 2.2);
    for (let i = 0; i < n; i++) { // молнии-звенья снизу: по одной на бампер
      const x = k.x + (i - (n - 1) / 2) * 17, y = k.y + rad;
      r.color(0.02, 0.05, 0.12, 1); r.disc(x, y, 8.6); r.color(0.45, 0.85, 1, 1, 1); r.ring(x, y, 8, 0.2);
      r.color(1, 0.95, 0.5, 1); r.poly([x + 1.8, y - 5.6, x - 3.4, y + 0.9, x - 0.4, y + 0.9]); r.poly([x - 1.8, y + 5.6, x + 3.4, y - 0.9, x + 0.4, y - 0.9]);
    }
  }
  // Вагон: колёса по бокам, у паровоза — фара, труба и дым, на стальных — полосы брони
  function wagon(G, k, r, t, toW) {
    const hw = -k.local[0], hh = -k.local[1], loco = k.pz.wagon === 'loco', go = running(G, k), f = k.motion.dir < 0 ? -1 : 1;
    for (const u of [-0.58, 0.58]) for (const v of [-1, 1]) {
      const [x, y] = toW(hw * u, (hh + 2) * v);
      r.color(0.02, 0.03, 0.07, 1); r.disc(x, y, 6);
      r.color(0.66, 0.76, 0.92, 1); r.disc(x, y, 3.2);
    }
    if (loco) {
      const [x, y] = toW(hw + 1, 0), [cx, cy] = toW(-hw * 0.2, 0);
      r.color(1, 0.85, 0.5, go ? 0.55 : 0.2, 1); r.soft(...toW(hw + 16, 0), 34);
      r.color(1, 0.95, 0.75, 1, 1); r.disc(x, y, 4.6);
      r.color(0.03, 0.04, 0.08, 1); r.disc(cx, cy, 8.5);
      r.color(1, 0.55, 0.2, 0.9, 1); r.disc(cx, cy, 4.6 + (go ? Math.sin(t * 9) : 0));
      if (go) for (let i = 0; i < 4; i++) {
        const q = (t * 0.7 + i / 4) % 1;
        r.color(0.75, 0.85, 1, 0.2 * (1 - q), 1); r.soft(cx - f * Math.cos(k.ang) * 60 * q, cy - f * Math.sin(k.ang) * 60 * q - 26 * q, 8 + 18 * q);
      }
    } else if (k.kind === 'steel') {
      r.color(...GROUP[k.pz.track], go ? 0.85 : 0.3, 1);
      for (const u of [-0.5, 0, 0.5]) r.line(...toW(hw * u - 4, 6), ...toW(hw * u + 4, -6), 2.6);
    }
  }
  // Значки на деталях — поверх кирпича (draw.js brick)
  function deco(G, k, s, t, gi) {
    const r = R(), gc = GROUP[k.pz.hue || k.pz.track || k.pz.group || k.pz.fires] || GROUP.a, base = gc;
    const c = Math.cos(k.ang), sn = Math.sin(k.ang);
    const toW = (lx, ly) => [k.x + (lx * c - ly * sn) * s, k.y + (lx * sn + ly * c) * s];
    r.lit(0);
    if (AK.Shove.draw.over(k, r, toW, t)) return;
    if (k.pz.wagon) wagon(G, k, r, t, toW);
    if (k.pz.wagon && k.kind === 'steel') { /* всё уже нарисовано */ } else if (k.pz.bell != null) {
      // колокол: ушко, обод, язычок и блик; только что прозвенел — расходятся круги
      const bc = BELLS[k.pz.bell], q = k.pz.ring || 0;
      const top = Math.min(k.local[1], k.local[5]), low = Math.max(k.local[1], k.local[5]), wide = Math.max(...k.local);
      r.color(...bc, 0.16 + 0.5 * q, 1); r.soft(k.x, k.y, 46 * s);
      r.color(0.04, 0.05, 0.1, 1); r.disc(...toW(0, top - 3), 6); r.color(1, 0.86, 0.5, 1); r.ring(...toW(0, top - 3), 6, 0.36);
      r.color(1, 0.88, 0.55, 1); r.disc(...toW(8 * Math.sin(t * 14) * q, low + 5), 5.2);
      r.color(...bc.map(v => 0.35 + 0.65 * v), 1); r.line(...toW(-wide - 2, low - 2), ...toW(wide + 2, low - 2), 6);
      r.color(1, 1, 1, 0.55, 1); r.line(...toW(-wide * 0.42, top + 6), ...toW(-wide * 0.66, low - 9), 3.4);
      if (q > 0) for (const o of [0, 0.35]) { const u = 1 - q + o; if (u < 1) { r.color(...bc, 0.7 * (1 - u), 1); r.ring(k.x, k.y, 24 + 60 * u, 0.06); } }
    } else if (k.pz.sky != null) {
      const on = k.pz.lit, q = k.pz.ring || 0, b = 0.5 + 0.5 * Math.sin(t * 2.4 + k.phase);
      r.color(0.02, 0.04, 0.11, 0.95); r.disc(k.x, k.y, 14 * s);
      if (on) { r.color(1, 0.82, 0.42, 0.5 + 0.2 * b, 1); r.soft(k.x, k.y, 52 * s); r.color(1, 0.9, 0.6, 1, 1); } else r.color(0.42, 0.62, 0.95, 0.5, 1);
      star(r, k.x, k.y, (on ? 12.5 + b : 10) * s, on ? Math.sin(t * 0.7 + k.phase) * 0.18 : 0);
      if (q > 0) { r.color(1, 0.9, 0.6, 0.8 * q, 1); r.ring(k.x, k.y, 20 + 50 * (1 - q), 0.07); }
    } else if (k.kind === 'steel' && k.pz.track) {
      const hw = -k.local[0] - 7, on = running(G, k);
      const x = hw * c, y = hw * sn;
      r.color(0.01, 0.03, 0.09, 0.95); r.line(k.x - x, k.y - y, k.x + x, k.y + y, 8);
      r.color(...gc, on ? 0.95 : 0.2, 1); r.line(k.x - x, k.y - y, k.x + x, k.y + y, 3.2);
      if (on) {
        const u = k.motion.type === 'orbit' ? Math.sign(k.motion.w) : Math.sign(k.vx);
        r.color(...gc, 0.6, 1); r.soft(k.x + u * x, k.y + u * y, 12);
        r.color(1, 1, 1, 0.95, 1); r.disc(k.x + u * x, k.y + u * y, 2.1);
      } else {
        r.color(...gc, 1);
        for (const a of [-3, 3]) r.line(...toW(a, -4), ...toW(a, 4), 3);
      }
    } else if (k.kind === 'gate') {
      // шевроны по направлению прохода, бегут вперёд
      const [px, py] = k.pz.pass, hw = Math.max(...k.local.filter((_, i) => i % 2 === 0)), hh = Math.max(...k.local.filter((_, i) => i % 2 === 1));
      const along = Math.abs(px) > 0 ? hh : hw; // поперёк прохода
      const step = 22, n = Math.max(1, Math.floor((2 * along) / step));
      const fwd = Math.abs(px) > 0 ? hw : hh;
      for (let i = 0; i < n; i++) {
        const o = -along + step * (i + 0.5) + (2 * along - n * step) / 2;
        const m = ((t * 1.6 + i * 0.13) % 1) * 2 - 1;
        const cx = Math.abs(px) > 0 ? px * fwd * m * 0.6 : o, cy = Math.abs(px) > 0 ? o : py * fwd * m * 0.6;
        const a = 0.35 + 0.5 * (1 - Math.abs(m));
        const tip = [cx + px * 5, cy + py * 5], l1 = [cx - px * 2 + py * 7, cy - py * 2 - px * 7], l2 = [cx - px * 2 - py * 7, cy - py * 2 + px * 7];
        const [ax, ay] = toW(...l1), [bx, by] = toW(...tip), [ex, ey] = toW(...l2);
        r.color(gc[0], gc[1], gc[2], a, 1);
        r.line(ax, ay, bx, by, 2.2); r.line(bx, by, ex, ey, 2.2);
      }
    } else if (k.kind === 'door') {
      // косые полосы — пока закрыта; открытая — только контур
      if (k.vis > 0.05) {
        const w = Math.max(k.local[2], k.local[5]) - 6, q = Math.min(k.local[2], k.local[5]) - 3, tall = k.local[5] > k.local[2];
        for (let x = -w; x < w - 6; x += 14) {
          const [ax, ay] = tall ? toW(q, x) : toW(x, q), [bx, by] = tall ? toW(-q, x + 8) : toW(x + 8, -q);
          r.color(gc[0], gc[1], gc[2], 0.55 * k.vis, 1); r.line(ax, ay, bx, by, 3);
        }
      }
      if (k.vis < 0.95) {
        r.color(gc[0], gc[1], gc[2], 0.5 * (1 - k.vis) * (0.7 + 0.3 * Math.sin(t * 5)), 1);
        const w = k.world;
        for (let i = 0; i < k.n; i++) { const j = (i + 1) % k.n; r.line(w[i * 2], w[i * 2 + 1], w[j * 2], w[j * 2 + 1], 1.5); }
      }
    } else if (k.kind === 'switch') {
      // лампа: горит цветом группы, если группа переключена; мигнула при ударе
      const duo = k.pz.duo, left = G.puzzle.timers[k.pz.fires], q = Math.max(0, k.pz.cool / SW_COOL);
      const on = !!duo || flipped(G, k.pz.fires), gc = duo ? GROUP[duo[flipped(G, k.pz.fires) ? 0 : 1]] : base;
      r.color(0.03, 0.03, 0.05, 0.9); r.disc(k.x, k.y, 7.5 * s);
      r.color(gc[0], gc[1], gc[2], on ? 1 : 0.28, 1); r.disc(k.x, k.y, 5.2 * s);
      r.color(gc[0], gc[1], gc[2], (on ? 0.5 : 0.12) + q * 0.6, 1); r.soft(k.x, k.y, 20 * s);
      // таймер: дуга вокруг лампы тает, под конец мигает
      if (k.pz.hold) {
        const rad = 25 * s;
        r.color(...gc, 0.22, 1); r.ring(k.x, k.y, rad, 0.14);
        if (left > 0) { r.color(...(left < 2 && t * 6 % 1 < 0.4 ? [1, 1, 1] : gc), 1, 1); arc(r, k.x, k.y, rad - 2, left / G.puzzle.hold[k.pz.fires], 4); }
      }
      // стрелки «туда-сюда» по бокам; у одноразового — одна, и после срабатывания он гаснет
      for (const sx of k.pz.once ? [1] : [-1, 1]) {
        const [ax, ay] = toW(sx * 14, -5), [bx, by] = toW(sx * 19, 0), [ex, ey] = toW(sx * 14, 5);
        r.color(gc[0], gc[1], gc[2], 0.6, 1); r.line(ax, ay, bx, by, 1.6); r.line(bx, by, ex, ey, 1.6);
      }
    } else if (k.pz.star) {
      // Звезда на кристалле в роторе.
      r.color(0.09, 0.03, 0.12, 0.95); r.disc(k.x, k.y, 11 * s);
      r.color(1, 0.77, 0.25, 1);
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 0.4;
        const point = (angle, radius) => toW(Math.sin(angle) * radius, -Math.cos(angle) * radius);
        r.tri(...point(a - 0.63, 4), ...point(a, 10), ...point(a + 0.63, 4));
      }
      r.disc(k.x, k.y, 4 * s);
    } else if (k.kind === 'key') {
      // ключ: кольцо и бородка
      const [hx, hy] = toW(-8, 0), [ex, ey] = toW(10, 0), [t2x, t2y] = toW(10, 5);
      r.color(0.05, 0.07, 0.14, 0.97);
      r.rect(k.x - 12 * s, k.y - 10 * s, 24 * s, 20 * s);
      for (const side of [-1, 1]) r.disc(k.x + side * 12 * s, k.y, 10 * s);
      r.color(1, 0.78, 0.2, 1); r.ring(hx, hy, 6 * s, 0.44);
      r.line(hx + 5 * c * s, hy + 5 * sn * s, ex, ey, 3 * s);
      r.line(...toW(5, 0), ...toW(5, 5), 2.5 * s); r.line(...toW(10, 0), t2x, t2y, 3 * s);
    } else if (k.kind === 'heart') {
      // сердце бьётся: два толчка и пауза
      const f = (t * 1.1 + k.phase) % 1, beat = Math.exp(-((f - 0.1) ** 2) * 500) + 0.6 * Math.exp(-((f - 0.28) ** 2) * 500);
      const z = (6 + 1.6 * beat) * s;
      r.color(1, 0.35, 0.5, (0.3 + 0.4 * beat) * (gi ? 0.6 : 1), 1); r.soft(k.x, k.y, 24 * s);
      r.color(1, 0.85, 0.9, 0.95, 1);
      r.disc(k.x - z * 0.45, k.y - z * 0.2, z * 0.55); r.disc(k.x + z * 0.45, k.y - z * 0.2, z * 0.55);
      r.tri(k.x - z * 0.98, k.y - z * 0.05, k.x + z * 0.98, k.y - z * 0.05, k.x, k.y + z * 0.95);
      if (k.pz.shield > 0) shield(r, k, s, t);
    }
  }
  // Свет механизмов для глобального освещения
  function gi(G, t) {
    const r = R();
    for (const p of G.puzzle.portals) {
      const c = GROUP[p.hue], q = (portalOn(G, p) ? 0.9 : 0.15) + p.glow * 2;
      r.color(c[0] * q, c[1] * q, c[2] * q, 1); r.disc(p.x, p.y, p.r * 0.8);
    }
    for (const k of G.bricks) {
      if (!k.alive || !k.pz) continue;
      if (k.kind === 'heart') { r.color(1.4, 0.3, 0.5, 1); r.disc(k.x, k.y, 8); }
      else if (k.pz.sky != null) { if (k.pz.lit) { r.color(2.2, 1.7, 0.9, 1); r.disc(k.x, k.y, 9); } }
      else if (k.pz.bell != null) { const q = 0.35 + 2 * (k.pz.ring || 0), c = BELLS[k.pz.bell]; r.color(c[0] * q, c[1] * q, c[2] * q, 1); r.disc(k.x, k.y, 9); }
      else if (k.kind === 'switch' && flipped(G, k.pz.fires)) { const gc = GROUP[k.pz.fires] || GROUP.a; r.color(gc[0] * 2, gc[1] * 2, gc[2] * 2, 1); r.disc(k.x, k.y, 5); }
    }
  }

  Object.assign(AK.Puzzle, { drawUnder, deco, gi, OWN: { mirror, chute, grate, gong: (k, show, t) => AK.Echo.disc(k, show, t) } }); // OWN — кто рисуется сам, без кирпича
})(window.AK);
