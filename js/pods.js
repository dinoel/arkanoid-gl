'use strict';
// Вещи на цепях («Крушение»; чертёж — fleet.js, формы — holds.js). Вещь — цельный блок: все её кирпичи движутся вместе. Каждая висит
// сама по себе на крюках в корпусе; подвесы — цепь, канат, лоза — тоже кирпичи, их бьют мячом.
//   качается от удара мяча и взрыва; перебил один подвес — кренится на оставшемся, и мячу есть где проскочить наверх;
//   перебил все — скрипит на последнем звене (CREAK) и рушится в море;
//   по дороге проламывает то, что ниже, и рвёт ему подвесы: одна тянет за собой другую. Мяч прошибает её насквозь, а на ракетку
//   ей лучше не попадать;
//   друг в друга вещи не въезжают: коснулась соседки или стенки — лязгнула и отскочила.
// Здесь же — как стоит каждый кирпич вещи (place, его зовёт pose в game.js). Координаты — корабля: на экране всё ниже на m.scroll.
(function (AK) {
  const { U } = AK, { clamp } = U;
  const TILT = 0.34, SPRING = 15, DAMP = 1.9, KICK = 0.7;                // крен на последнем подвесе, рад; как туго к нему идёт и как скоро затихает; рывок от перебитого подвеса, рад/с
  const PULL = 17, CALM = 1.0, MOST = 0.2;                               // качание всего подвеса: возврат, затухание, предел, рад
  const SWAY = 0.15, BEAT = 1.3;                                         // «Маятник»: размах, рад, и рад/с. Весь ярус качается в лад — соседям не столкнуться
  const CREAK = 0.55, CHAIN = 0.1, FALL = 640, SPIN = 0.5;               // сколько скрипит, с; насколько позже рушится сбитая падающей; px/с²; как быстро крутится
  const SINK = 1.7, CLEAR = 7, EDGE = 3;                                 // с: сколько видно тонущий остов; px: ближе друг к другу и к стенке не подходят
  const V = AK.Pods = { SINK, TILT, CREAK, CHAIN, FALL, SWAY, MOST, CLEAR, list: G => (G.mine && G.mine.pods) || [] };

  const half = (k, i) => { let v = k.circle || 0; for (let j = i; j < k.local.length; j += 2) v = Math.max(v, Math.abs(k.local[j])); return v; };
  // Вещь из чертежа pod, верх яруса — top; bricks — готовые кирпичи этого яруса
  V.make = (m, pod, bricks, top) => {
    const K = AK.Fleet.KINDS[m.name], x = (pod.x0 + pod.x1) / 2, y = top + (pod.y0 + pod.y1) / 2;
    const q = { ship: m.ship, name: pod.name, rope: K.rope, metal: K.metal, x, y, hw: (pod.x1 - pod.x0) / 2, hh: (pod.y1 - pod.y0) / 2, solo: pod.solo, bricks: pod.list.map(i => bricks[i]), beams: pod.beams.map(i => bricks[i]), hooks: [], rest: pod.hull.map(([px, py]) => [px - x, top + py - y]), poly: [], r: 0,
      mode: 'hang', t: 0, a: 0, w: 0, f: 0, wf: 0, dx: 0, dy: 0, vx: 0, vy: 0, c: 1, s: 0, held: pod.beams.length, last: null, n: 1, sink: 0, ph: m.laid * 1.9, wet: false, hit: false, jit: 0, hush: 0 };
    q.hooks = pod.hooks.map(([hx, hy, lx, ly], i) => ({ x: hx, y: top + hy, lx: lx - x, ly: top + ly - y, len: Math.hypot(lx - hx, ly - hy), beam: q.beams[i] }));
    for (const p of q.rest) q.r = Math.max(q.r, Math.hypot(p[0], p[1]));
    for (const k of [...q.bricks, ...q.beams]) { k.pod = q; k.ex = half(k, 0); k.ey = half(k, 1); }
    for (const h of q.hooks) { h.beam.beam = true; h.beam.hook = h; }
    q.poly = shape(q);
    m.pods.push(q);
    return q;
  };
  V.falling = k => k.pod && k.pod.mode === 'fall';
  const live = q => q.hooks.filter(h => h.beam.alive);

  // ---------- Как стоит ----------
  V.place = (k, m) => {
    const q = k.pod;
    if (k.beam) { // подвес: от крюка до петли
      const h = k.hook, lx = q.x + q.dx + h.lx * q.c - h.ly * q.s, ly = q.y + q.dy + h.lx * q.s + h.ly * q.c;
      k.x = (h.x + lx) / 2; k.y = (h.y + ly) / 2 + m.scroll; k.ang = Math.atan2(h.x - lx, ly - h.y); k.vx = q.vx / 2; k.vy = q.vy / 2 + m.vNow; k.w = 0;
      return;
    }
    const rx = k.bx - q.x, ry = k.by - q.y, x = rx * q.c - ry * q.s, y = rx * q.s + ry * q.c;
    k.x = q.x + q.dx + x; k.y = q.y + q.dy + y + m.scroll; k.ang = k.bang + q.a;
    k.vx = q.vx - q.w * y; k.vy = q.vy + q.w * x + m.vNow; k.w = q.w;
  };
  // Контур вещи там, где она сейчас
  const shape = q => q.rest.map(([x, y]) => [q.x + q.dx + x * q.c - y * q.s, q.y + q.dy + x * q.s + y * q.c]);
  // Повесить на подвесы list при качании f и наклоне a
  function hangAt(q, list, f, a) {
    const c = Math.cos(a), s = Math.sin(a), sf = Math.sin(f), cf = Math.cos(f); let x = 0, y = 0;
    for (const h of list) { x += h.x + h.len * sf - (h.lx * c - h.ly * s); y += h.y + h.len * cf - (h.lx * s + h.ly * c); }
    q.f = f; q.a = a; q.c = c; q.s = s; q.dx = x / list.length - q.x; q.dy = y / list.length - q.y; q.poly = shape(q);
  }

  // ---------- Не въехать в соседей ----------
  // Просвет между выпуклыми контурами (меньше нуля — налезли)
  function apart(A, B) {
    let best = -1e9;
    for (const [P, Q] of [[A, B], [B, A]]) for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      let nx = P[i][1] - P[j][1], ny = P[j][0] - P[i][0]; const l = Math.hypot(nx, ny); if (l < 1e-6) continue; nx /= l; ny /= l;
      let p0 = 1e9, p1 = -1e9, q0 = 1e9, q1 = -1e9; for (const v of P) { const d = v[0] * nx + v[1] * ny; if (d < p0) p0 = d; if (d > p1) p1 = d; } for (const v of Q) { const d = v[0] * nx + v[1] * ny; if (d < q0) q0 = d; if (d > q1) q1 = d; }
      best = Math.max(best, q0 - p1, p0 - q1);
    }
    return best;
  }
  V.apart = apart;
  function room(G, q) {
    let g = 1e9;
    for (const [x] of q.poly) g = Math.min(g, x - G.L - EDGE, G.R - EDGE - x);
    for (const o of G.mine.pods) {
      if (o === q || (o.mode !== 'hang' && o.mode !== 'creak') || Math.hypot(o.x + o.dx - q.x - q.dx, o.y + o.dy - q.y - q.dy) > q.r + o.r + 160) continue;
      g = Math.min(g, apart(q.poly, o.poly) - CLEAR);
      if (!q.solo) for (const h of o.hooks) if (h.beam.alive) { const x = o.x + o.dx + h.lx * o.c - h.ly * o.s, y = o.y + o.dy + h.lx * o.s + h.ly * o.c; g = Math.min(g, apart(q.poly, [[h.x - 5, h.y], [h.x + 5, h.y], [x + 5, y], [x - 5, y]]) - 1); }
    }
    return g;
  }
  // Сдвинуться на новое место, если оно не ближе к соседям, чем можно. Не вышло — false
  function move(G, q, list, f, a) {
    const was = { f: q.f, a: q.a, dx: q.dx, dy: q.dy, c: q.c, s: q.s, poly: q.poly };
    hangAt(q, list, f, a);
    const g = room(G, q); if (g >= 0) return true;
    Object.assign(q, was);
    if (g > room(G, q) + 1e-6) { hangAt(q, list, f, a); return true; } // уже тесно, но расходимся
    return false;
  }
  function clank(q, v, api) { if (v < 14 || q.hush > 0) return; q.hush = 0.3; api.clank(q.x + q.dx, q.y + q.dy, Math.min(1, v / 90)); }

  // ---------- Держится ----------
  // Мяч или взрыв толкнул кирпич k со скоростью (vx, vy) в точке (x, y)
  V.bump = (k, x, y, vx, vy) => {
    const q = k.pod; if (!q || q.mode !== 'hang') return;
    const m = 0.00045 * clamp(1.5e4 / (q.hw * q.hh), 0.45, 1.6), arm = (k.x - q.x - q.dx) / q.hw;
    q.wf = clamp(q.wf + vx * m, -0.5, 0.5);
    if (live(q).length < 2) q.w = clamp(q.w + arm * vy * m * 0.6, -0.9, 0.9);
  };
  function hang(G, q, dt, api) {
    const list = live(q), sy = G.mine.scroll;
    if (!list.length || q.bricks.every(k => !k.alive)) { release(G, q, 0, 1, api); return; }
    if (list.length < q.held) { // подвес перебили: рывок, скрежет, крен
      q.held = list.length; q.w -= Math.sign(list[0].lx || 1) * KICK; q.jit = 1;
      api.groan(q.x + q.dx, q.y + q.dy - q.hh + sy, q);
    }
    q.last = list[list.length - 1]; q.hush -= dt; q.jit = Math.max(0, q.jit - dt * 1.4);
    const one = list.length < 2, drive = q.solo ? SWAY * Math.sin(G.levelTime * BEAT + q.ph) : 0, lean = q.solo || q.hooks.length < 2 ? q.f * (q.solo ? 1 : 0.7) : one ? -Math.sign(list[0].lx || 1) * TILT * Math.min(1, Math.abs(list[0].lx) / q.hw * 1.9) + q.f * 0.5 : 0;
    q.wf += ((drive - q.f) * (q.solo ? 30 : PULL) - q.wf * (q.solo ? 6 : CALM)) * dt; q.w += ((lean - q.a) * (q.hooks.length < 2 ? 40 : SPRING) - q.w * (q.hooks.length < 2 ? 7 : DAMP)) * dt;
    const x = q.dx, y = q.dy;
    if (Math.abs(q.wf) + Math.abs(q.w) + Math.abs(drive - q.f) + Math.abs(lean - q.a) > 6e-4) {
      if (one) { if (!move(G, q, list, q.f, q.a + q.w * dt)) { clank(q, Math.abs(q.w) * q.hw, api); q.w *= -0.32; } } else q.w = 0;
      const f = clamp(q.f + q.wf * dt, -MOST, MOST); if (f !== q.f && !move(G, q, list, f, q.a)) { clank(q, Math.abs(q.wf) * list[0].len * 1.5, api); q.wf *= -0.4; }
    }
    q.vx = (q.dx - x) / dt; q.vy = (q.dy - y) / dt;
  }
  // Сорвалась. late — через сколько, n — какая она по счёту в этом обвале
  function release(G, q, late, n, api) {
    if (q.mode !== 'hang') return;
    q.mode = 'creak'; q.t = -late; q.n = n; q.last = q.last || q.hooks[0];
    api.snapped(q.x + q.dx, q.y + q.dy + G.mine.scroll, q);
  }
  V.drop = (G, q, api) => release(G, q, 0, 1, api);
  function creak(G, q, dt, api) {
    q.t += dt; q.jit = 1; q.w *= Math.exp(-dt * 2); q.vx = q.vy = 0;
    if (q.w) move(G, q, [q.last], q.f, q.a + q.w * dt);
    if (q.t < CREAK) return;
    q.mode = 'fall'; q.t = 0;
    if (!q.last.beam.alive) V.scatter(G.mine, q.last.beam, 0, 0);
    for (const k of q.beams) if (k.alive) api.smash(k, 0, 200);
    for (const k of q.bricks) k.ghost = true;                            // дальше столкновения считаем сами
    const side = Math.sign(q.a) || (q.ph % 2 < 1 ? 1 : -1);
    q.vx = 24 * side + clamp(q.wf * 120, -60, 60); q.vy = 30; q.w = side * SPIN * (0.6 + 40 / q.hw);
  }

  // ---------- Падает ----------
  const near = (a, b) => Math.abs(a.x - b.x) < a.ex + (b.ex || b.rad * 0.8) - 5 && Math.abs(a.y - b.y) < a.ey + (b.ey || b.rad * 0.6) - 4;
  function fall(G, q, dt, api) {
    const m = G.mine, p = G.paddle;
    q.t += dt; q.vy += FALL * dt; q.a += q.w * dt; q.dx += q.vx * dt; q.dy += q.vy * dt; q.c = Math.cos(q.a); q.s = Math.sin(q.a); q.poly = shape(q);
    let out = 0; for (const [x] of q.poly) out = Math.abs(G.L + EDGE - x) > Math.abs(out) && x < G.L + EDGE ? G.L + EDGE - x : x > G.R - EDGE && x - G.R + EDGE > Math.abs(out) ? G.R - EDGE - x : out;
    if (out) { q.dx += out; q.vx *= -0.3; q.poly = shape(q); }
    let left = 0, hit = false;
    for (const k of q.bricks) {
      if (!k.alive) continue;
      left++;
      // проламывает то, что ниже, и срывает с подвесов
      for (const o of G.bricks) if (o.alive && !o.ghost && !o.boss && !o.esc && o.mine && o.pod !== q && near(k, o)) { if (o.pod) release(G, o.pod, CHAIN, q.n + 1, api); api.smash(o, q.vx, q.vy); api.smash(k, q.vx, q.vy * 0.4); q.vy *= 0.95; break; }
      if (!k.alive) continue;
      for (const b of G.balls) if (!b.stuck && !b.grip && Math.abs(b.x - k.x) < k.ex + b.r && Math.abs(b.y - k.y) < k.ey + b.r) { api.smash(k, b.vx * 0.5, b.vy * 0.5); break; }
      if (!k.alive) continue;
      if (Math.abs(k.x - p.x) < p.hw + p.r + k.ex * 0.8 && Math.abs(k.y - p.y) < p.r + k.ey) { hit = true; api.smash(k, q.vx, -120); continue; }
      const surf = api.surfAt(k.x);
      if (k.y + k.ey * 0.4 > surf) { if (!q.wet) { q.wet = true; api.founder(q.x + q.dx, q); } api.drown(k); }
    }
    if (hit && !q.hit) { q.hit = true; api.podHit(p.x); }
    // плиты рассыпались — голый остов тонет дальше сам и пропадает в глубине
    if (!left) { q.sink += dt; if (q.wet || q.y + q.dy + m.scroll > p.y) { q.vy += (95 - q.vy) * (1 - Math.exp(-dt * 5)); q.w *= Math.exp(-dt * 1.5); } if (q.sink > SINK) q.mode = 'over'; }
  }

  // ---------- Звенья ----------
  // Подвес лопнул: звенья (пряди, листья, бусины) сыплются в море. Вид — fleet-draw.js
  V.scatter = (m, k, vx, vy) => {
    const q = k.pod, h = k.hook;
    if (q.mode === 'hang' && !live(q).length) { q.last = h; return; } // последний ещё держит на одном звене: рассыплется, когда вещь сорвётся
    const n = Math.max(4, Math.round(h.len / (q.rope === 'chain' ? 15 : 17))), lx = k.x * 2 - h.x, ly = (k.y - m.scroll) * 2 - h.y;
    for (let i = 1; i < n; i++) { const u = i / n, r = U.hash(i, k.bx | 0, 5) - 0.5, e = U.hash(i, k.bx | 0, 9) - 0.5; m.links.push({ x: h.x + (lx - h.x) * u, y: h.y + (ly - h.y) * u + m.scroll, vx: 150 * r + clamp(vx, -300, 300) * 0.25, vy: -60 - 120 * Math.abs(e) + clamp(vy, -300, 300) * 0.2, a: k.ang, w: 9 * e, rope: q.rope, metal: q.metal, flat: i % 2, t: 0, wet: false }); }
    if (m.links.length > 90) m.links.splice(0, m.links.length - 90);
  };
  function links(G, dt, api) {
    const m = G.mine; if (!m.links.length) return;
    for (const l of m.links) {
      l.t += dt; l.vy += (l.wet ? 120 : 900) * dt; if (l.wet) { const e = Math.exp(-dt * 3.4); l.vx *= e; l.vy *= e; l.w *= e; } l.x += l.vx * dt; l.y += l.vy * dt; l.a += l.w * dt;
      if (!l.wet && l.y > api.surfAt(l.x)) { l.wet = true; l.vy *= 0.3; api.drip(l.x, l.y); }
    }
    m.links = m.links.filter(l => l.t < 5 && l.y < 1500);
  }

  V.step = (G, dt, api) => {
    const m = G.mine, list = m.pods;
    links(G, dt, api);
    if (!list.length) return;
    for (const q of list) {
      if (q.mode === 'hang') {
        if (m.phase === 'ship') hang(G, q, dt, api);
        else if (![...q.bricks, ...q.beams].some(k => k.alive)) { q.mode = 'fall'; q.t = 0; q.vx = q.vy = 0; q.w = (q.ph % 2 < 1 ? 1 : -1) * 0.35; } // плиты осыпались от рёва босса — и остов за ними
      }
      else if (q.mode === 'creak') creak(G, q, dt, api);
      else if (q.mode === 'fall') fall(G, q, dt, api);
    }
    if (list.some(q => q.mode === 'over')) m.pods = list.filter(q => q.mode !== 'over');
  };
  // Рушится ли что-нибудь прямо над x: 0…1 — насколько близко (тревога над ракеткой)
  V.threat = (G, x0, x1) => {
    let v = 0; const p = G.paddle, m = G.mine;
    for (const q of V.list(G)) {
      if (q.mode !== 'creak' && q.mode !== 'fall') continue;
      if (q.wet || x1 < q.x + q.dx - q.hw || x0 > q.x + q.dx + q.hw || !q.bricks.some(k => k.alive)) continue;
      v = Math.max(v, q.mode === 'creak' ? 0.45 : clamp(1 - (p.y - (q.y + q.dy + q.hh + m.scroll)) / 620, 0.5, 1));
    }
    return v;
  };
})(window.AK);
