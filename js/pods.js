'use strict';
// Отсеки корабля («Крушение»; чертёж — fleet.js). Отсек — цельный блок: все его кирпичи движутся вместе. Он висит на опорах под
// тем, что выше: под отсеком верхнего яруса или под самим корпусом. Опоры — кирпичи, их бьют мячом.
//   перебил одну — отсек кренится на оставшейся, и мячу есть где проскочить наверх;
//   перебил все — скрипит (CREAK) и рушится в море, а с ним и всё, что под ним висело;
//   по дороге он проламывает то, что ниже, мяч прошибает его насквозь, а на ракетку ему лучше не попадать.
// Рухнет и тогда, когда держаться стало не за что: отсек выше разбит или сорвался.
// Здесь же — как стоит каждый кирпич отсека (place, его зовёт pose в game.js). Координаты — корабля: на экране всё ниже на m.scroll.
(function (AK) {
  const { U } = AK, { clamp, TAU } = U;
  const TILT = 0.155, SPRING = 24, DAMP = 2.4, KICK = 0.55;              // крен на последней опоре, рад; как туго возвращается и как скоро затихает; рывок от перебитой опоры, рад/с
  const CREAK = 0.6, CHAIN = 0.14, FALL = 620, SPIN = 0.5;               // сколько скрипит, с; насколько позже рушится висящий ниже; px/с²; как быстро крутится
  const SWAY = 0.17, BEAT = 1.25;                                        // «Маятник»: размах, рад, и рад/с
  const SINK = 1.7;                                                      // с: сколько видно тонущую раму
  const EDGE = 3;                                                        // px: ближе к стенке не подпускаем
  const V = AK.Pods = { SINK, TILT, CREAK, CHAIN, FALL, SWAY, list: G => (G.mine && G.mine.pods) || [] };

  // Отсек из чертежа pod, верх яруса — top; bricks — готовые кирпичи этого яруса
  V.make = (m, pod, bricks, top) => {
    const q = { ship: m.ship, x: (pod.x0 + pod.x1) / 2, y: top + (pod.y0 + pod.y1) / 2, hw: (pod.x1 - pod.x0) / 2, hh: (pod.y1 - pod.y0) / 2, gap: pod.gap, solo: pod.solo, bricks: pod.list.map(i => bricks[i]), beams: pod.beams.map(i => bricks[i]),
      up: undefined, kids: [], mode: 'hang', t: 0, a: 0, w: 0, dx: 0, dy: 0, vx: 0, vy: 0, c: 1, s: 0, hx: 0, hy: 0, held: pod.beams.length, n: 0, sink: 0, ph: m.pods.length * 2.1, wet: false, hit: false, jit: 0 };
    q.hx = q.x; q.hy = q.y - q.hh - q.gap;
    for (const k of q.bricks) { k.pod = q; k.ex = half(k, 0); k.ey = half(k, 1); }
    for (const k of q.beams) { k.pod = q; k.beam = true; k.ex = half(k, 0); k.ey = half(k, 1); }
    m.pods.push(q);
    return q;
  };
  const half = (k, i) => { let v = k.circle || 0; for (let j = i; j < k.local.length; j += 2) v = Math.max(v, Math.abs(k.local[j])); return v; };
  // Новый ярус лёг сверху: к чему висят те, что под ним. uppers — его отсеки (пусто — палуба или корпус)
  V.link = (m, uppers) => {
    for (const q of m.pods) {
      if (q.up !== undefined || uppers.includes(q)) continue;
      let best = null, wide = 0;
      for (const u of uppers) { const w = Math.min(q.x + q.hw, u.x + u.hw) - Math.max(q.x - q.hw, u.x - u.hw); if (w > wide) { wide = w; best = u; } }
      q.up = wide > 0.34 * 2 * q.hw ? best : null;
      if (q.up) q.up.kids.push(q);
    }
  };
  V.falling = k => k.pod && k.pod.mode === 'fall';

  // ---------- Как стоит ----------
  V.place = (k, m) => {
    const q = k.pod, rx = k.bx - q.x, ry = k.by - q.y, x = rx * q.c - ry * q.s, y = rx * q.s + ry * q.c;
    k.x = q.x + q.dx + x; k.y = q.y + q.dy + y + m.scroll; k.ang = k.bang + q.a;
    k.vx = q.vx - q.w * y; k.vy = q.vy + q.w * x + m.vNow; k.w = q.w;
  };
  // Повернуть вокруг точки подвеса (hx, hy), не задев стенок
  function turn(G, q, dt) {
    const c = Math.cos(q.a), s = Math.sin(q.a), rx = q.x - q.hx, ry = q.y - q.hy, ex = q.hw * Math.abs(c) + q.hh * Math.abs(s);
    const dx = clamp(q.hx + rx * c - ry * s, G.L + EDGE + ex, G.R - EDGE - ex) - q.x, dy = q.hy + rx * s + ry * c - q.y;
    if (dt > 0) { q.vx = (dx - q.dx) / dt; q.vy = (dy - q.dy) / dt; }
    q.dx = dx; q.dy = dy; q.c = c; q.s = s;
  }

  // ---------- Держится ----------
  function hang(G, q, dt, api) {
    const live = q.beams.filter(k => k.alive), gone = q.bricks.every(k => !k.alive), loose = q.up && q.up.mode === 'over';
    if (!live.length || gone || loose) { release(G, q, 0, api); return; }
    if (live.length < q.held) { // опору перебили: рывок, скрежет, крен
      q.held = live.length;
      const side = Math.sign(q.x - live.reduce((v, k) => v + k.bx, 0) / live.length) || 1;
      q.w += side * KICK; q.jit = 1;
      api.groan(q.x + q.dx, q.y + q.dy - q.hh + G.mine.scroll, q);
    }
    let want = 0;
    if (q.solo) want = SWAY * Math.sin(G.levelTime * BEAT + q.ph);
    else {
      const hx = live.reduce((v, k) => v + k.bx, 0) / live.length;
      q.hx += (hx - q.hx) * (1 - Math.exp(-dt * 6));
      want = clamp((q.x - hx) / q.hw, -1, 1) * TILT;
    }
    q.w += ((want - q.a) * SPRING - q.w * DAMP) * dt; q.a += q.w * dt;
    q.jit = Math.max(0, q.jit - dt * 1.4);
    turn(G, q, dt);
  }
  // Сорвался: и он, и всё, что под ним. Возвращает, сколько их
  function release(G, q, late, api) {
    if (q.mode !== 'hang') return 0;
    q.mode = 'creak'; q.t = -late; q.n = 1;
    for (const k of q.kids) q.n += release(G, k, late + CHAIN, null);
    if (api) api.snapped(q.x + q.dx, q.y + q.dy + G.mine.scroll, q);
    return q.n;
  }
  V.drop = (G, q, api) => release(G, q, 0, api);
  function creak(G, q, dt, api) {
    q.t += dt; q.jit = 1;
    q.a += q.w * dt; q.w *= Math.exp(-dt * 2);
    turn(G, q, dt);
    if (q.t < CREAK) return;
    q.mode = 'fall'; q.t = 0;
    for (const k of q.beams) if (k.alive) api.smash(k, 0, 200);
    for (const k of q.bricks) k.ghost = true;                            // дальше столкновения считаем сами
    const side = Math.sign(q.a) || (q.ph % 2 < 1 ? 1 : -1);
    q.vx = 26 * side; q.vy = 30; q.w = side * SPIN * (0.6 + 40 / q.hw);
  }

  // ---------- Падает ----------
  const near = (a, b) => Math.abs(a.x - b.x) < a.ex + (b.ex || b.rad * 0.8) - 5 && Math.abs(a.y - b.y) < a.ey + (b.ey || b.rad * 0.6) - 4;
  function fall(G, q, dt, api) {
    const m = G.mine, p = G.paddle;
    q.t += dt; q.vy += FALL * dt; q.a += q.w * dt; q.dx += q.vx * dt; q.dy += q.vy * dt; q.c = Math.cos(q.a); q.s = Math.sin(q.a);
    const ex = q.hw * Math.abs(q.c) + q.hh * Math.abs(q.s), x = clamp(q.x + q.dx, G.L + EDGE + ex, G.R - EDGE - ex); q.dx = x - q.x;
    let left = 0, hit = false;
    for (const k of q.bricks) {
      if (!k.alive) continue;
      left++;
      // проламывает то, что ниже
      for (const o of G.bricks) if (o.alive && !o.ghost && !o.boss && !o.esc && o.mine && near(k, o)) { api.smash(o, q.vx, q.vy); api.smash(k, q.vx, q.vy * 0.4); q.vy *= 0.94; break; }
      if (!k.alive) continue;
      for (const b of G.balls) if (!b.stuck && !b.grip && Math.abs(b.x - k.x) < k.ex + b.r && Math.abs(b.y - k.y) < k.ey + b.r) { api.smash(k, b.vx * 0.5, b.vy * 0.5); break; }
      if (!k.alive) continue;
      if (Math.abs(k.x - p.x) < p.hw + p.r + k.ex * 0.8 && Math.abs(k.y - p.y) < p.r + k.ey) { hit = true; api.smash(k, q.vx, -120); continue; }
      const surf = api.surfAt(k.x);
      if (k.y + k.ey * 0.4 > surf) { if (!q.wet) { q.wet = true; api.plunge(q.x + q.dx, q); } api.drown(k); }
    }
    if (hit && !q.hit) { q.hit = true; api.podHit(p.x); }
    // плиты рассыпались — голая рама тонет дальше сама и пропадает в глубине
    if (!left) { q.sink += dt; if (q.wet || q.y + q.dy + m.scroll > p.y) { q.vy += (95 - q.vy) * (1 - Math.exp(-dt * 5)); q.w *= Math.exp(-dt * 1.5); } if (q.sink > SINK) q.mode = 'over'; }
  }

  V.step = (G, dt, api) => {
    const m = G.mine, list = m.pods;
    if (!list.length) return;
    for (const q of list) {
      if (q.mode === 'hang') {
        if (m.phase === 'ship') hang(G, q, dt, api);
        else if (![...q.bricks, ...q.beams].some(k => k.alive)) { q.mode = 'fall'; q.t = 0; q.vx = q.vy = 0; q.w = (q.ph % 2 < 1 ? 1 : -1) * 0.35; } // плиты осыпались от рёва босса — и рама за ними
      }
      else if (q.mode === 'creak') creak(G, q, dt, api);
      else if (q.mode === 'fall') fall(G, q, dt, api);
    }
    if (list.some(q => q.mode === 'over' && q.kids.every(k => k.mode !== 'hang'))) m.pods = list.filter(q => q.mode !== 'over' || q.kids.some(k => k.mode === 'hang'));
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
