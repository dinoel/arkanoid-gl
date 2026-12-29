'use strict';
// Как выглядят сюрпризы «Жеоды» (правила — geode-tricks.js): мурена, магнитная руда, малёк в пузыре, чернила, водопад и
// море, которое он будит, тонкие кристаллы — и стайка золотых мальков в самом конце. Картинки и свет на них — вторая программа в geode-gl.js; чёрное
// стекло и пемзу рисует сам камень (geode-draw.js). under — сразу после глыбы, over — над всем камнем, но под мячом и
// ракеткой: их видно всегда.
(function (AK) {
  const { U } = AK, { clamp, TAU, lerp, smooth } = U;
  const ART = AK.GeodeArt, Z = AK.Geode, Q = AK.GeodeGL, D = AK.GeodeDraw, R = AK.R, B = ART.beast, F = ART.fry, [SX, SY] = ART.statue;
  const ready = () => R.geodeReady, SIX = [0, 1, 2, 0, 2, 3];
  const TD = AK.GeodeTricksDraw = {};
  const draw = (mode, fill) => { R.geodeFrame(D.art); D.layer(mode, fill); };

  // Картинка name с листа, у которой точка (0, 0) стоит в (x, y), ось +x картинки смотрит по (c, s); m = −1 — зеркально
  function stamp(name, box, x, y, c, s, m, k, dark, flash, a) {
    const [ax, ay, aw, ah] = B.at[name], [x0, x1, y0, y1] = box;
    for (const i of SIX) {
      const u = i === 1 || i === 2 ? 1 : 0, w = i > 1 ? 1 : 0, X = lerp(x0, x1, u) * k, Y = lerp(y0, y1, w) * k * m;
      D.v(x + X * c - Y * s, y + X * s + Y * c, ax + u * aw, ay + w * ah, c, s, 0, 0, m, dark, flash, a);
    }
  }
  // Малёк: yaw — куда смотрит (0 — влево, четверть круга — на нас, пол-оборота — вправо)
  const HALF = F.n / 2;
  function baby(x, y, yaw, tilt, k, bright, a) {
    const i = ((Math.round(yaw / TAU * F.n) % F.n) + F.n) % F.n, [x0, x1, y0, y1] = F.box, c = Math.cos(tilt), s = Math.sin(tilt), cx = i % HALF, cy = (i / HALF) | 0;
    for (const j of SIX) {
      const u = j === 1 || j === 2 ? 1 : 0, w = j > 1 ? 1 : 0, X = lerp(x0, x1, u) * k, Y = lerp(y0, y1, w) * k;
      D.v(x + X * c - Y * s, y + X * s + Y * c, (cx + lerp(0.01, 0.99, u)) / HALF, (cy + lerp(0.006, 0.994, w)) / 2, c, s, 0, 0, 0, 0, bright, a);
    }
  }
  function bubble(x, y, r, t, a = 1) {
    const w = 1 + 0.04 * Math.sin(t * 3.1), h = 1 - 0.04 * Math.sin(t * 3.1);
    R.lit(0);
    R.color(0.35, 0.75, 0.9, 0.1 * a, 0.6); R.oval(x, y, r * w, 0, 0, r * h);
    R.color(0.65, 0.92, 1, 0.55 * a, 1); R.ring(x, y, r * 0.5 * (w + h), 0.055);
    R.color(1, 0.7, 0.95, 0.22 * a, 1); R.ring(x, y, r * 0.93, 0.1);
    R.color(1, 1, 1, 0.75 * a, 1); R.soft(x - r * 0.42, y - r * 0.45, r * 0.26); R.color(1, 1, 1, 0.35 * a, 1); R.soft(x + r * 0.45, y + r * 0.5, r * 0.2);
  }

  // ---------- Мурена ----------
  const roll = { v: 1, to: 1 };
  B.big = AK.GeodeTricks.EEL.k;
  function eel(G, e, t) {
    const flee = e.phase === 'flee', [dx, dy] = Z.put(...e.den), mad = e.hits ? 1 : 0, IRIS = mad ? [1, 0.5, 0.16] : [0.9, 1, 0.35]; // получила раз — глаза злые
    R.lit(0);
    if (!flee) { // нора: чёрная глубина, в ней глаза
      const k = Math.max(e.eyes, smooth(clamp(e.out * 3, 0, 1)), e.phase === 'gulp' || e.phase === 'through' ? 1 : 0);
      R.color(0, 0.002, 0.006, 0.9 * k); R.soft(dx, dy, 58); R.color(0, 0.002, 0.006, 0.9 * k); R.soft(dx, dy, 36);
      const lit = e.eyes * (1 - smooth(clamp(e.out * 4, 0, 1)));
      if (lit > 0.02) {
        const blink = Math.abs((t * 0.31 + 0.2) % 1 - 0.5) < 0.02 ? 0.1 : 1, c = Math.cos(e.a), s = Math.sin(e.a), open = lit * blink;
        for (const q of [-1, 1]) {
          const x = dx + c * 4 + q * 8.5, y = dy + s * 5 - 2;
          R.color(...IRIS, 0.35 * lit, 1); R.soft(x, y, 17);
          R.color(...IRIS, lit); R.oval(x, y, 4.3, 0, 0, 3.7 * open + 0.2);
          R.color(0.02, 0.03, 0, lit); R.oval(x + c * 1.3, y + s * 1.2, 1.35, 0, 0, 3 * open);
        }
      }
    }
    if (e.out < 0.03 && !flee) return;
    const p = e.body, n = p.length, near = flee ? 1 : smooth(clamp(e.out * 1.6, 0, 1)), k = B.big, a = 1;
    R.color(0, 0.004, 0.012, 0.34 * near); for (let i = 0; i < n; i += 2) R.soft(p[i][0] + 8, p[i][1] + 15, 25); R.soft(e.x + Math.cos(e.a) * 34 + 10, e.y + Math.sin(e.a) * 34 + 18, 42);
    if (!ready()) { // без картинок
      for (let i = n - 1; i >= 0; i--) { const f = flee ? 1 : clamp((n - i) * 11 / 46, 0, 1); R.color(0.42 * f, 0.36 * f, 0.16 * f); R.disc(p[i][0], p[i][1], 16 * k); }
      R.color(0.5, 0.42, 0.2, a); R.disc(e.x + Math.cos(e.a) * 34, e.y + Math.sin(e.a) * 34, 21 * k); R.color(0.95, 1, 0.4, a); R.disc(e.x + Math.cos(e.a) * 40, e.y + Math.sin(e.a) * 40 - 8, 4);
      return;
    }
    // спина — вверх: переваливается на другой бок, только если висит уже совсем вниз спиной
    const back = -Math.cos(e.a);
    if (Math.abs(back) > 0.45 || !e.roll) roll.to = back < 0 ? -1 : 1;
    if (!e.roll) { e.roll = true; roll.v = roll.to; }
    roll.v += clamp(roll.to - roll.v, -0.09, 0.09);
    const main = roll.v < 0 ? -1 : 1, mix = clamp(1 - Math.abs(roll.v) * 1.6, 0, 1) * 0.5, fat = 1 - 0.12 * (1 - Math.abs(roll.v));
    const [X0, X1, Y0, Y1] = B.trunk, [tx, ty, , th] = B.at.eel, len = X1 - X0;
    draw(Q.BEAST, () => {
      for (const [m, al] of [[main, 1], [-main, mix]]) {
        if (al < 0.02) continue;
        // тело: полоса вдоль дуги, от норы к шее
        const row = i => {
          const A = p[Math.max(0, i - 1)], C = p[Math.min(n - 1, i + 1)], l = Math.hypot(C[0] - A[0], C[1] - A[1]) || 1, c = (C[0] - A[0]) / l, s = (C[1] - A[1]) / l, at = Math.min(i * 11, len - 1);
          const lump = e.bulge >= 0 ? 1 + 0.6 * Math.exp(-(((at - e.bulge) / 19) ** 2)) : 1, w = k * fat * lump * (flee ? Math.max(0.06, Math.sqrt(clamp((n - 1 - i) / (n * 0.55), 0, 1))) : 1), dark = flee ? 0 : 0.8 * smooth(clamp(1 - (n - 1 - i) * 11 / 70, 0, 1));
          return [Y0, Y1].map(q => [p[i][0] - q * m * w * s, p[i][1] + q * m * w * c, tx + (at - X0) * B.k, ty + (q === Y0 ? 0 : th), c, s, dark]);
        };
        const put = q => D.v(q[0], q[1], q[2], q[3], q[4], q[5], 0, 0, m, q[6], e.flash * 0.5, a * al);
        for (let i = n - 2; i >= 0; i--) { const u = row(i), w = row(i + 1); put(u[0]); put(u[1]); put(w[1]); put(u[0]); put(w[1]); put(w[0]); }
        const J = B.jaws, want = e.jaw * J[J.length - 1]; let f = 0; while (f < J.length - 1 && want > (J[f] + J[f + 1]) / 2) f++;
        stamp('eel' + f, B.head, e.x, e.y, -Math.cos(e.a), -Math.sin(e.a), m, k, flee ? 0 : 0.8 * (1 - near), e.flash * 0.5, a * al);
      }
    });
    { // глаз горит
      const c = -Math.cos(e.a), s = -Math.sin(e.a), X = B.eye[0] * k, Y = B.eye[1] * k * main, x = e.x + X * c - Y * s, y = e.y + X * s + Y * c;
      R.color(...IRIS, 0.35 * near, 1); R.soft(x, y, 11); R.color(...IRIS, near); R.disc(x, y, 2.6); R.color(0.02, 0.03, 0, near); R.disc(x + Math.cos(e.a) * 0.5, y + Math.sin(e.a) * 0.5, 1.2);
    }
    if (e.ball && e.phase === 'aim' && e.bulge >= 0) { // проглоченный мяч светится сквозь горло: видно, что вот-вот вылетит
      const i = Math.min(n - 1, e.bulge / 11), a = p[i | 0], u = clamp(1 - e.bulge / 60, 0, 1), x = lerp(a[0], e.x + Math.cos(e.a) * 34, u), y = lerp(a[1], e.y + Math.sin(e.a) * 34, u);
      R.color(0.35, 0.85, 1, 0.2, 1); R.soft(x, y, 44); R.color(0.8, 0.97, 1, 0.22, 1); R.soft(x, y, 17);
    }
    if (e.phase === 'daze') for (let i = 0; i < 3; i++) { const u = t * 5 + i * TAU / 3, x = e.x + Math.cos(e.a) * 30 + Math.cos(u) * 26, y = e.y + Math.sin(e.a) * 30 - 26 + Math.sin(u) * 7; R.color(1, 0.95, 0.6, 0.5, 1); R.soft(x, y, 7); } // одурела: можно бить
  }

  // ---------- Руда ----------
  function ore(G, e, t) {
    const k = G.geode.cells[e.i];
    if (!k.alive) return;
    const f = smooth(e.show) * (0.8 + 0.2 * k.hp / k.maxHp), jolt = k.flash * 2.4;
    R.lit(0); R.color(0, 0, 0.01, 0.7 * f); R.soft(k.x + 2, k.y + 5, 46 * f); R.color(0.3, 0.55, 1, (0.2 + 0.1 * Math.sin(t * 3)) * e.pull, 1); R.soft(k.x, k.y, 70);
    if (ready()) draw(Q.BEAST, () => stamp('ore', B.ore, k.x + Math.sin(t * 60) * jolt, k.y, Z.pose.c, Z.pose.s, 1, 0.94 * f, 0, k.flash * 0.6, f)); else { R.color(0.25, 0.28, 0.36, f); R.disc(k.x, k.y, 24 * f); }
    if (e.pull < 0.03) return;
    // железные опилки: короткие дужки по силовым линиям, стягиваются к руде
    for (let i = 0; i < 34; i++) {
      const h = U.hash(i, 3), u = (h + t * (0.2 + 0.12 * U.hash(i, 5))) % 1, r = lerp(228, 34, u), a0 = U.hash(i, 9) * TAU + 0.5 * Math.sin(u * 5 + i), al = Math.sin(Math.PI * u) * e.pull * 0.5;
      let px = k.x + Math.cos(a0) * r, py = k.y + Math.sin(a0) * r;
      R.color(0.5, 0.68, 1, al, 1);
      for (let j = 1; j <= 5; j++) { const q = r - j * 3 - j * j * 0.5, a = a0 + j * j * 0.013 * (i % 2 ? 1 : -1) * (1 + 60 / r), x = k.x + Math.cos(a) * q, y = k.y + Math.sin(a) * q; R.line(px, py, x, y, 2 - j * 0.3); px = x; py = y; }
    }
    for (let i = 0; i < 2; i++) { const u = (t * 0.42 + i / 2) % 1; R.color(0.4, 0.6, 1, 0.16 * Math.sin(Math.PI * u) * e.pull, 1); R.ring(k.x, k.y, lerp(225, 40, u), 0.03); }
  }

  // ---------- Малёк ----------
  function egg(G, f, t) { // в камне: пузырь светится изнутри куска
    const k = G.geode.cells[f.i], g = f.glow, r = Math.min(27, k.rad * 0.8);
    R.lit(0);
    R.color(0, 0.02, 0.05, 0.75 * g); R.soft(k.x, k.y, r * 1.7); R.color(0.2, 0.7, 0.9, (0.3 + 0.12 * Math.sin(t * 2.6)) * g, 1); R.soft(k.x, k.y, r * 2.1);
    if (ready()) draw(Q.FRY, () => baby(k.x + Math.sin(t * 1.3) * 2, k.y + Math.sin(t * 2.1) * 2, f.yaw + Math.PI / 2, 0.1 * Math.sin(t * 1.7), r / 41, 1.15, g)); else { R.color(1, 0.75, 0.3, g); R.oval(k.x, k.y, 6, 0, 0, 13); }
    bubble(k.x, k.y, r, t, g);
  }
  function friend(G, f, t) {
    const lean = clamp(f.vx / 500, -0.35, 0.35), carry = f.mode === 'carry', far = f.mode === 'home' ? clamp(Math.hypot(f.x - SX, f.y - SY) / 160, 0.3, 1) : 1;
    R.lit(0);
    R.color(1, 0.7, 0.25, 0.16 * far, 1); R.soft(f.x, f.y, 62);
    if (ready()) draw(Q.FRY, () => baby(f.x, f.y + (carry ? 12 : 0), carry ? Math.PI / 2 : f.yaw, lean + 0.06 * Math.sin(t * 5), 0.86 * far, 1.1, 1)); else { R.color(1, 0.75, 0.3); R.oval(f.x, f.y, 8, 0, 0, 17); }
    if (f.mode === 'guard') bubble(f.x + (f.side || 1) * 4, f.y - 38 + 2 * Math.sin(t * 2), 8.5, t, 0.9); // пузырь для мяча наготове
    if (carry && f.ball?.grip) bubble(f.ball.x, f.ball.y, 21, t);
  }
  // Последняя сцена: из сумки проснувшегося конька один за другим вылетают мальки, вьются вокруг него и ныряют следом
  const MANY = 36;
  function family(G, t) {
    const w = G.geode.wake, T0 = Z.T.up + 0.5;
    if (!w || w.t < T0) return;
    const list = [];
    for (let i = 0; i < MANY; i++) {
      const age = w.t - T0 - i * 0.085;
      if (age < 0) continue;
      const h = U.hash(i, 21), h2 = U.hash(i, 37), out = smooth(clamp(age / 1.1, 0, 1)), back = 40 + i * 13.5;
      const at = s => { // где он в момент s
        const p = Z.path(s, lerp(112, back * smooth(clamp((s - Z.T.swim) / 1.6, 0, 1)) + 34, out)), ph = i * 2.4 + s * (1.5 + h) * (i % 2 ? 1 : -1), r = (26 + 74 * h2) * out * (1 + 0.25 * Math.sin(s * 1.9 + i));
        const far = 1 - 0.55 * smooth(clamp((s - Z.T.dive + 0.6) / 0.8, 0, 1)); // у воды стайка сжимается
        return [p.x + Math.cos(ph) * r * 1.25 * far, p.y + Math.sin(ph) * r * 0.85 * far + 12];
      };
      const [x, y] = at(w.t), [x2, y2] = at(w.t + 0.05), vx = (x2 - x) / 0.05, vy = (y2 - y) / 0.05;
      if (y > G.H + AK.Deep.depth + 30) continue;
      list.push([x, y, Math.PI / 2 * (1 + clamp(vx / 130, -1, 1)), clamp(vy / 900, -0.3, 0.3) * Math.sign(vx || 1), (0.44 + 0.24 * h) * smooth(clamp(age / 0.35, 0, 1)), Math.sin(age * 9 + i)]);
    }
    R.lit(0);
    for (const [x, y, , , k] of list) { R.color(1, 0.6, 0.2, 0.07, 1); R.soft(x, y, 46 * k); } // тихо: ореолы складываются, а конёк должен быть виден с чешуёй
    if (ready()) draw(Q.FRY, () => { for (const [x, y, yaw, tilt, k, wag] of list) baby(x, y, yaw, tilt + 0.09 * wag, k, 1.55, 1); });
    else for (const [x, y, , , k] of list) { R.color(1, 0.8, 0.35); R.oval(x, y, 7 * k, 0, 0, 17 * k); }
  }

  // ---------- Чернила ----------
  function ink(G, e, t) {
    const g = G.geode;
    if (g.ink < 0.01) return;
    const [x, y] = e?.at || [360, 336];
    if (ready()) draw(Q.INK, () => { const far = (e?.dark ?? 9) * 1100; for (const j of SIX) D.v(j === 1 || j === 2 ? 720 : 0, j > 1 ? 960 : 50, 0, 0, 1, 0, 0, 0, x, y, Math.min(1500, far), g.ink); }); else { R.color(0.005, 0.006, 0.016, 0.8 * g.ink); R.rect(G.L, G.T, G.R - G.L, 800); }
  }

  // ---------- Водопад ----------
  // Льётся из-за камня: исток выше пролома, под соседними кусками
  function stream(G, e, t) {
    const y0 = e.y - 40, y1 = Math.min(e.low, G.surfAt(e.x) + 4), L = y1 - y0, cut = 26;
    R.lit(0); R.color(0, 0.01, 0.02, 0.6 * e.flow); R.soft(e.x, e.y - 8, 46);
    if (L < 6) return;
    if (!ready()) { R.color(0.45, 0.75, 0.85, 0.55 * e.flow); R.quad(e.x - 20, y0, e.x + 20, y0, e.x + 34, y1, e.x - 34, y1); return; }
    draw(Q.FALLS, () => { for (let i = 0; i < cut; i++) for (const j of SIX) { const u = j === 1 || j === 2 ? 1 : -1, f = (i + (j > 1 ? 1 : 0)) / cut, w = lerp(22, 38, Math.sqrt(f)); D.v(e.x + u * w + Math.sin(f * 9 - t * 7) * 1.8, y0 + f * L, u, f * L, 1, 0, 0, 0, w, e.flow, L, 1); } });
  }

  // ---------- Море ----------
  // Полоса вдоль поверхности моря: верх повторяет волну. Источник — от точки x по горизонтали и от поверхности вниз, px
  function strip(G, mode, x, half, up, down, a, b, h, w) {
    const x0 = Math.max(G.L, x - half), x1 = Math.min(G.R, x + half), cut = 14;
    draw(mode, () => { for (let i = 0; i < cut; i++) for (const j of SIX) { const X = lerp(x0, x1, (i + (j === 1 || j === 2 ? 1 : 0)) / cut), y = j > 1 ? down : -up; D.v(X, G.surfAt(X) + y, X - x, y, 1, 0, 0, 0, a, b, h, w); } });
  }
  const water = G => (AK.Water.on ? AK.Water.floor : G.H) - G.surfAt(360); // сколько воды под поверхностью
  // Струя бьёт в море: буруны, разбегающиеся хлопья, пузыри в глубину
  function landing(G, e, t) {
    if (e.low < G.surfAt(e.x) - 2) return;
    const k = smooth(clamp((e.age - 0.4) / 0.5, 0, 1)) * e.flow, h = water(G);
    if (ready()) strip(G, Q.FOAM, e.x, 170, 74, Math.min(120, h), k, 34, h, 0);
    else foam(G, e.x, k, t);
  }
  // …без картинок: гряда комков пены
  function foam(G, x, k, t) { for (let i = -4; i <= 4; i++) { const u = x + i * 11 + 3 * Math.sin(t * 5 + i * 2.1); R.color(0.72, 0.9, 0.96, 0.32 * k); R.soft(u, G.surfAt(u) - 4 - 6 * Math.abs(Math.sin(t * 6.3 + i * 1.7)) * (1 - Math.abs(i) / 5), 17 - Math.abs(i) * 2); } }
  // Огонёк: голова и хвост, что тянется следом
  function ember(at, k) { for (let i = 5; i >= 0; i--) { const [x, y] = at(i), f = 1 - i / 6; R.color(0.2, 0.95, 0.85, 0.28 * k * f * f, 1); R.soft(x, y, 15 * f + 3); if (i < 3) { R.color(0.85, 1, 0.95, 0.6 * k * f, 1); R.soft(x, y, 5.5 * f); } } }
  function sea(G, q, t) {
    if (q.k < 0.01) return;
    const h = water(G), Sea = AK.GeodeSea, s = G.surfAt(q.x);
    if (ready()) strip(G, Q.SEA, q.x, 2.1 * q.r, 0, Math.min(150, h), q.r, q.k, h, 0);
    else { R.lit(0); for (let i = 0; i < 5; i++) { const a = t * 0.7 + i * 1.26; R.color(0.05, 0.6, 0.65, 0.16 * q.k, 1); R.soft(q.x + Math.cos(a) * q.r * 0.5, s + 30 + Math.sin(a) * 9, q.r * 0.6); } }
    R.lit(0);
    if (q.phase !== 'calm') for (let i = 0; i < q.n; i++) ember(j => { const p = Sea.spark({ ...q, spin: q.spin - j * 0.13 }, i); return [q.x + p[0], G.surfAt(q.x + p[0]) + Math.min(p[1], h - 8)]; }, Math.min(1, q.k * 1.4));
  }
  function geyser(G, q, t) {
    const s = G.surfAt(q.x), H = (s - q.y) * (1 - 0.35 * q.fade * q.fade), on = q.done ? 1 - q.fade : 0, cut = 24, W = 110;
    if (H < 4) return;
    if (ready()) draw(Q.JET, () => { for (let i = 0; i < cut; i++) for (const j of SIX) { const u = j === 1 || j === 2 ? W : -W, y = lerp(-8, H + 16, (i + (j > 1 ? 1 : 0)) / cut); D.v(q.x + u, s - y, u, y, 1, 0, 0, 0, H, q.fade, on, 1); } });
    else { R.lit(0); for (let i = 0; i <= 16; i++) { const f = i / 16; R.color(0.6, 0.88, 0.95, 0.4 * (1 - q.fade)); R.soft(q.x + 4 * Math.sin(f * 14 - t * 16), s - f * H, 22 + 9 * Math.sin(f * 9 - t * 20)); } }
    if (ready()) strip(G, Q.FOAM, q.x, 150, 74, Math.min(120, water(G)), 1 - q.fade, 30, water(G), 0); else foam(G, q.x, 1 - q.fade, t);
    // огонёк летит в голове столба и рассыпается о камень
    R.lit(0);
    if (!q.done) ember(i => [q.x + 3 * Math.sin(i * 1.3 + t * 9), Math.min(s, q.y + 12 + i * 17)], 1);
  }
  // Чем море светит на камень (geode-draw.js) и на всё поле
  TD.lights = (G, t, light) => {
    const q = G.geode.tricks.tide;
    if (!q) return;
    light(q.x, G.surfAt(q.x) + 16, 40, 110, [0.25, 0.95, 0.9], 0.45 * q.k);
    if (q.phase === 'jet') light(q.x, q.y + 26, 26, 105, [0.45, 1, 0.95], (q.done ? 0.9 : 1.6) * (1 - q.fade));
  };
  TD.gi = G => {
    const q = G.geode.tricks.tide;
    if (!q || q.k < 0.02) return;
    const e = 0.2 * q.k; R.color(0.1 * e, 0.75 * e, 0.8 * e, 1);
    for (let i = -2; i <= 2; i++) R.disc(q.x + i * q.r * 0.26, G.surfAt(q.x) + 26, 11);
    if (q.phase !== 'jet') return;
    const f = 0.2 * (1 - q.fade), s = G.surfAt(q.x); R.color(0.16 * f, 0.8 * f, 0.85 * f, 1);
    for (let y = s; y > q.y + 10; y -= 26) R.disc(q.x, y, 11);
  };

  // ---------- По слоям ----------
  // Под камнем; true — что-то нарисовано
  TD.behind = (G, t) => {
    const e = G.geode.tricks.now;
    if (e?.kind === 'eel' && e.phase !== 'flee') eel(G, e, t);
    else if (e?.kind === 'spring' && e.flow > 0.01) stream(G, e, t);
    else return false;
    return true;
  };
  TD.under = (G, t) => {
    const g = G.geode, s = g.tricks, e = s.now;
    if (g.cells.some(k => k.alive && k.ice)) { if (ready()) { R.geodeFrame(D.art); D.layer(Q.FROST, () => D.hung([ART.frost[0], ART.frost[2], ART.frost[1], ART.frost[3]], 0, 1, 1)); } }
    if (e?.kind === 'ice' && !e.stopped) { // самый яркий: от него всё растёт
      const k = e.n ? g.cells[e.seed] : null, [x, y] = k ? [k.x, k.y] : Z.put(Z.CELLS[e.seed].x, Z.CELLS[e.seed].y), p = 0.5 + 0.5 * Math.sin(t * 4.2);
      R.lit(0); R.color(0.7, 0.4, 1, 0.05 + 0.06 * p, 1); R.soft(x, y, 78 + 12 * p); if (!e.n) { R.color(1, 0.95, 1, 0.3 + 0.3 * p, 1); R.soft(x, y, 16); }
    }
    if (e?.kind === 'ore') ore(G, e, t);
    if (e?.kind === 'eel' && e.phase === 'through' && e.ball) { // мяч ползёт внутри: светится сквозь камень, за ним тянется след
      const T = AK.GeodeTricks, f = clamp(e.p / T.THROUGH, 0, 1), on = Math.min(1, 5 * f, 5 * (1 - f) + 0.35);
      R.lit(0);
      for (let i = 7; i >= 0; i--) { const q = f - i * 0.045; if (q < 0) continue; const [x, y] = T.route(e, q), k = (1 - i / 8) ** 1.5 * on; R.color(0.25, 0.8, 1, 0.2 * k, 1); R.soft(x, y, 62 - 4 * i); if (i < 3) { R.color(0.7, 0.95, 1, 0.24 * k, 1); R.soft(x, y, 22 - 4 * i); } }
    }
    if (s.fry?.mode === 'egg' && g.cells[s.fry.i].alive) egg(G, s.fry, t);
  };
  TD.over = (G, t) => {
    const g = G.geode, s = g.tricks, e = s.now;
    if (s.tide) sea(G, s.tide, t);
    if (e?.kind === 'spring' && e.flow > 0.01) landing(G, e, t);
    if (s.tide?.phase === 'jet') geyser(G, s.tide, t);
    if (e?.kind === 'eel' && e.phase === 'flee') eel(G, e, t);
    if (g.ink > 0.01) {
      ink(G, e, t);
      D.seams(G, 0.8 * g.ink); D.cracks(G); // жилы лавы и свет в трещинах чернила не гасят
      const [hx, hy] = Z.put(SX, SY); R.lit(0); R.color(1, 0.55, 0.2, (0.1 + 0.3 * g.pulse) * g.ink, 1); R.soft(hx, hy, 130 + 25 * g.pulse); // и сердце видно сквозь камень
      const c = Z.CELLS[Z.STAR], k = g.cells[Z.STAR], a = g.ink * (0.75 + 0.25 * Math.sin(t * 2.6));
      const [x, y] = k.alive ? Z.put(c.x, c.y) : Z.put(SX, SY), col = k.alive ? [1, 0.55, 0.72] : [1, 0.66, 0.26]; // жемчужина светится сквозь камень; нет её — сам конёк
      R.lit(0); R.color(...col, 0.34 * a, 1); R.soft(x, y, k.alive ? 95 : 150); R.color(...col, 0.5 * a, 1); R.soft(x, y, k.alive ? 40 : 70); if (k.alive) { R.color(1, 0.92, 0.95, 0.85 * a, 1); R.soft(x, y, 13); }
    }
    if (s.fry && s.fry.mode !== 'egg') friend(G, s.fry, t);
    family(G, t);
  };
})(window.AK);
