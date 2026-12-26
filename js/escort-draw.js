'use strict';
// Свита боссов (escort.js): как она выглядит. Сами кирпичи рисует draw.js, здесь — верёвки и нити за ними (under), то, что
// нарисовано на них (over), лучи, иней и звёздочки над оглушённым боссом (top) и свет (gi).
(function (AK) {
  const { U, R, Escort } = AK;
  const { TAU, clamp, lerp } = U;
  const L = 16, RX = 704, T = 72;
  const seen = k => k.alive && k.show > 0;

  // Точка (u, v) в координатах кирпича — на поле
  const q = [0, 0];
  function at(k, u, v) { const c = Math.cos(k.ang) * k.show, s = Math.sin(k.ang) * k.show; q[0] = k.x + u * c - v * s; q[1] = k.y + u * s + v * c; return q; }
  function line(k, u0, v0, u1, v1, w) { at(k, u0, v0); const x = q[0], y = q[1]; at(k, u1, v1); R.line(x, y, q[0], q[1], w); }
  // Звезда об n лучах: длинные — r, впадины — r·in
  function star(x, y, r, n, inn, a) {
    const v = [];
    for (let i = 0; i < n * 2; i++) { const w = a + (i / (n * 2)) * TAU, l = i % 2 ? r * inn : r; v.push(x + Math.cos(w) * l, y + Math.sin(w) * l); }
    for (let i = 0; i < n * 2; i += 2) { const j = (i + 1) % (n * 2), p = (i + n * 2 - 1) % (n * 2); R.poly([x, y, v[p * 2], v[p * 2 + 1], v[i * 2], v[i * 2 + 1], v[j * 2], v[j * 2 + 1]]); }
  }
  function flake(x, y, r, a, w) {
    for (let i = 0; i < 3; i++) { const h = a + (i * Math.PI) / 3, c = Math.cos(h) * r, s = Math.sin(h) * r; R.line(x - c, y - s, x + c, y + s, w); }
    for (let i = 0; i < 6; i++) { const h = a + (i * Math.PI) / 3, x1 = x + Math.cos(h) * r * 0.6, y1 = y + Math.sin(h) * r * 0.6; for (const d of [-0.7, 0.7]) R.line(x1, y1, x1 + Math.cos(h + d) * r * 0.38, y1 + Math.sin(h + d) * r * 0.38, w * 0.8); }
  }
  const path = (v, w) => { for (let i = 0; i + 3 < v.length; i += 2) R.line(v[i], v[i + 1], v[i + 2], v[i + 3], w); };

  // ---------- За кирпичами ----------
  const UNDER = {
    galleon(G, e) { // верёвки от киля
      for (const k of e.list) {
        const a = k.esc.at;
        if (!seen(k) || !a) continue;
        const x = lerp(a[0], k.x, 1), y = k.y - Math.cos(k.ang) * k.rad * 0.8;
        R.color(0.1, 0.07, 0.04, 0.9 * k.show); R.line(a[0], a[1], x, y, 4.6);
        R.color(0.72, 0.56, 0.34, k.show); R.line(a[0], a[1], x, y, 2.4);
        R.color(0.95, 0.82, 0.55, 0.7 * k.show); R.line(a[0] - 0.6, a[1], x - 0.6, y, 0.8);
      }
    },
    jelly(G, e, t) { // светящаяся нить через все жемчужины
      for (const side of [0, 1]) {
        const l = e.list.filter(k => seen(k) && k.esc.side === side).sort((a, b) => a.esc.u - b.esc.u);
        if (!l.length) continue;
        const v = [], add = (x, y) => v.push(x, y);
        add(...Escort.garland(side, 0));
        for (const k of l) add(k.x, k.y);
        add(...Escort.garland(side, 1));
        const f = 0.7 + 0.3 * Math.sin(t * 11 + side * 2);
        R.color(0.3, 0.75, 1, 0.2 * f, 1); path(v, 9);
        R.color(0.75, 0.95, 1, 0.75 * f, 1); path(v, 1.8);
      }
    },
    sun(G, e, t) { // линии созвездия
      if (!e.stars) return;
      for (const [i, j] of e.links) {
        const a = e.stars[i], b = e.stars[j], f = a.lit * b.lit, sh = Math.min(a.k.alive ? a.k.show : 1, b.k.alive ? b.k.show : 1);
        const hot = e.shine > 0 ? 1 - e.shine / 0.9 : 0;
        R.color(0.55, 0.75, 1, (0.1 + 0.2 * f + 0.2 * hot) * sh, 1); R.line(a.x, a.y, b.x, b.y, 3 + 4 * f + 4 * hot);
        R.color(0.85, 0.93, 1, (0.3 + 0.7 * f) * sh, 1);
        if (f > 0.5) R.line(a.x, a.y, b.x, b.y, 1.5 + hot);
        else { // пока не зажжены — пунктир
          const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.floor(d / 13));
          for (let m = 0; m < n; m++) { const u = (m + 0.25) / n, w = (m + 0.7) / n; R.line(lerp(a.x, b.x, u), lerp(a.y, b.y, u), lerp(a.x, b.x, w), lerp(a.y, b.y, w), 1.3); }
        }
      }
      for (const s of e.stars) if (!s.k.alive) {
        const f = s.lit * (0.85 + 0.15 * Math.sin(t * 6 + s.x));
        R.color(0.6, 0.8, 1, 0.5 * f, 1); R.soft(s.x, s.y, 34);
        R.color(1, 1, 1, f, 1); star(s.x, s.y, 17, 4, 0.22, t * 0.3); star(s.x, s.y, 9, 4, 0.3, t * 0.3 + Math.PI / 4);
      }
    },
    angler(G, e, t) { for (const s of e.glow || []) { const f = clamp(s.t / 1.5, 0, 1) * (0.9 + 0.1 * Math.sin(t * 17 + s.x)); R.color(1, 0.72, 0.35, 0.34 * f, 1); R.soft(s.x, s.y, 120); R.color(1, 0.9, 0.65, 0.7 * f, 1); R.soft(s.x, s.y, 30); } },
  };

  // ---------- На кирпичах ----------
  const OVER = {
    serpent(G, e, t) { // кого змей наметил — прицел из языков пламени
      const k = G.boss.bait;
      if (!k || !k.alive) return;
      const f = 0.6 + 0.4 * Math.sin(t * 14), r = k.rad + 8 + 3 * f;
      R.color(1, 0.5, 0.15, 0.3 * f, 1); R.soft(k.x, k.y, r * 1.9);
      for (let i = 0; i < 4; i++) { const a = t * 2.6 + (i * TAU) / 4; for (let j = -2; j < 2; j++) { const a0 = a + j * 0.16, a1 = a0 + 0.16; R.color(1, 0.75, 0.3, 0.9, 1); R.line(k.x + Math.cos(a0) * r, k.y + Math.sin(a0) * r, k.x + Math.cos(a1) * r, k.y + Math.sin(a1) * r, 2.6); } }
    },
    galleon(G, e) { // обручи: это бочка
      const s = e.s;
      for (const k of e.list) if (seen(k)) for (const v of [-10.5, 10.5]) { R.color(0.08, 0.05, 0.03, 0.9); line(k, -14 * s, v * s, 14 * s, v * s, 4.4 * s); R.color(0.86, 0.66, 0.36, 1); line(k, -13.6 * s, (v - 0.4) * s, 13.6 * s, (v - 0.4) * s, 2 * s); }
    },
    jelly(G, e, t) {
      for (const k of e.list) if (seen(k)) {
        const r = k.circle * k.show, f = 0.7 + 0.3 * Math.sin(t * 7 + k.phase * 3);
        R.color(0.5, 0.85, 1, 0.22 * f, 1); R.soft(k.x, k.y, r * 2);
        R.color(1, 0.85, 1, 0.35); R.ring(k.x, k.y, r * 0.82, 0.12);
        R.color(1, 1, 1, 0.9); R.disc(k.x - r * 0.36, k.y - r * 0.38, r * 0.2);
        // искра бегает по жемчужине
        const a = t * 5 + k.phase * 5; R.color(0.85, 1, 1, f, 1); R.disc(k.x + Math.cos(a) * r * 0.82, k.y + Math.sin(a) * r * 0.82, 1.9);
      }
    },
    manta(G, e, t) { // скатики: глаза, хребет и хвостик
      const s = e.s;
      for (const k of e.list) {
        if (!seen(k)) continue;
        const w = Math.sin(t * 6 + k.phase * 4), dive = k.esc.swoop === 1 || k.esc.swoop === 2;
        const v = [];
        for (let j = 0; j <= 4; j++) { at(k, (3 * Math.sin(t * 6 + k.phase * 4 - j * 0.8) * j * 0.35) * s, (-14 - j * 5) * s); v.push(q[0], q[1]); }
        R.color(0.75, 0.55, 1, 0.35, 1); path(v, 4); R.color(0.9, 0.8, 1, 0.95, 1); path(v, 1.4);
        R.color(1, 1, 1, 0.3); line(k, 0, -11 * s, 0, 7 * s, 1.4); line(k, 0, -4 * s, -17 * s, (-2 + w) * s, 1.1); line(k, 0, -4 * s, 17 * s, (-2 + w) * s, 1.1);
        for (const d of [-1, 1]) { at(k, 5.5 * d * s, 7.5 * s); R.color(...(dive ? [1, 0.3, 0.25] : [0.45, 1, 0.85]), 0.5, 1); R.soft(q[0], q[1], 9 * s); R.color(...(dive ? [1, 0.75, 0.6] : [0.85, 1, 0.95]), 1); R.disc(q[0], q[1], 2.5 * s); R.color(0.05, 0.02, 0.1, 1); R.disc(q[0], q[1] + 0.4, 1.1 * s); }
        if (dive) { R.color(0.8, 0.5, 1, 0.2, 1); for (let j = 1; j < 5; j++) R.soft(k.x - k.vx * 0.035 * j, k.y - k.vy * 0.035 * j, 24 - 3 * j); }
      }
    },
    phoenix(G, e, t) {
      for (const k of e.list) if (seen(k)) {
        const r = k.rad, f = 0.5 + 0.5 * Math.sin(t * 1.7 + k.phase * 5);
        R.color(0.65, 0.9, 1, 0.16, 1); R.soft(k.x, k.y, r * 1.7);
        R.color(1, 1, 1, 0.55 * k.show); line(k, -r * 0.45, -r * 0.3, -r * 0.05, r * 0.1, 1.3); line(k, -r * 0.05, r * 0.1, r * 0.4, -r * 0.08, 1.3); line(k, -r * 0.05, r * 0.1, -r * 0.12, r * 0.5, 1.1);
        R.color(1, 1, 1, 0.75 * k.show); line(k, -r * 0.62, -r * 0.36, -r * 0.2, -r * 0.62, 2.2);
        at(k, r * 0.35, -r * 0.4); R.color(1, 1, 1, f * k.show, 1); star(q[0], q[1], 7, 4, 0.2, 0);
      }
    },
    colossus(G, e, t) { // на глыбе светится знак: стрелка вверх, к колоссу
      const s = e.s;
      for (const k of e.list) if (seen(k)) {
        const f = k.esc.fly ? 1 : 0.55 + 0.3 * Math.sin(t * 2.4 + k.phase * 3);
        for (const w of [6, 2]) { R.color(...(w > 3 ? [0.2, 0.75, 0.9, 0.18 * f] : [0.6, 0.95, 1, 0.8 * f]), 1); for (const v of [-6, 3]) { line(k, -8 * s, (v + 6) * s, 0, v * s, w); line(k, 8 * s, (v + 6) * s, 0, v * s, w); } }
        if (k.esc.fly) for (let j = 1; j < 6; j++) { R.color(0.4, 0.9, 1, 0.24 - 0.035 * j, 1); R.soft(k.x - k.ux * 0.018 * j, k.y - k.uy * 0.018 * j, k.rad * (1.3 - 0.13 * j)); }
      }
    },
    nautilus(G, e) { // кегли: пояски на шейке и блик
      const s = e.s;
      for (const k of e.list) if (seen(k)) {
        const red = k.esc.i % 5 % 2 === 0;
        R.color(...(red ? [0.85, 0.16, 0.14] : [1, 0.93, 0.8]), 1); line(k, -6.6 * s, -9 * s, 6.6 * s, -9 * s, 3 * s); line(k, -7.6 * s, -4 * s, 7.6 * s, -4 * s, 2 * s);
        R.color(1, 1, 1, 0.5); line(k, -4.5 * s, 3 * s, -4 * s, 13 * s, 2.4 * s);
      }
    },
    gorgon(G, e, t) {
      for (const k of e.list) if (seen(k)) {
        const r = k.circle * k.show, h = clamp(k.esc.heat / 0.4, 0, 1);
        R.color(0.5, 0.36, 0.14, 1); R.ring(k.x, k.y, r, 0.2); R.color(1, 0.84, 0.46, 0.95); R.ring(k.x - 0.4, k.y - 0.6, r * 0.96, 0.08);
        const a = 0.5 + 0.12 * Math.sin(t * 1.1 + k.phase);
        for (const [o, w] of [[-0.24, 0.2], [0.1, 0.09]]) { R.color(1, 1, 1, 0.55); const c = Math.cos(a), s = Math.sin(a), l = Math.sqrt(Math.max(0, 0.6 - o * o)) * r, x = k.x + c * o * r, y = k.y + s * o * r; R.line(x - s * -l * 0.85, y - c * l * 0.85, x + s * -l * 0.85, y + c * l * 0.85, w * r); }
        if (h > 0) { R.color(0.5, 1, 0.6, 0.7 * h, 1); R.soft(k.x, k.y, r * 2.4); R.color(0.9, 1, 0.92, h, 1); R.disc(k.x, k.y, r * 0.7 * h); }
      }
    },
    angler(G, e, t) {
      for (const k of e.list) if (seen(k)) {
        const r = k.circle * k.show, f = 0.86 + 0.14 * Math.sin(t * 5 + k.phase * 7);
        R.color(1, 0.65, 0.25, 0.36 * f, 1); R.soft(k.x, k.y, r * 3.2);
        R.color(1, 0.93, 0.7, 0.95 * f, 1); R.soft(k.x, k.y, r * 0.95);
        R.color(0.3, 0.17, 0.06, 1); for (const d of [-0.5, 0.5]) R.line(k.x + d * r, k.y - r * 0.86, k.x + d * r, k.y + r * 0.86, 2);
        R.color(0.42, 0.25, 0.1, 1); R.ring(k.x, k.y, r, 0.2); R.line(k.x - r * 0.5, k.y - r * 1.05, k.x + r * 0.5, k.y - r * 1.05, 5);
      }
    },
    sun(G, e, t) {
      for (const k of e.list) if (seen(k)) {
        const f = 0.6 + 0.4 * Math.sin(t * 2.3 + k.phase * 5);
        R.color(0.6, 0.8, 1, 0.08 + 0.1 * f, 1); R.soft(k.x, k.y, k.rad * 1.8);
        R.color(0.9, 0.95, 1, (0.4 + 0.3 * f) * k.show, 1); star(k.x, k.y, k.rad * 0.72, 4, 0.24, 0);
      }
    },
  };

  // ---------- Поверх босса ----------
  function dizzy(G, t) {
    const bs = G.boss, c = bs.core, a = clamp(bs.daze * 2, 0, 1);
    if (a <= 0 || !c.alive || bs.dying) return;
    for (let i = 0; i < 4; i++) {
      const w = t * 3.4 + (i / 4) * TAU, x = c.x + Math.cos(w) * 40, y = c.y - 34 + Math.sin(w) * 11, z = 0.75 + 0.25 * Math.sin(w);
      R.color(1, 0.75, 0.25, 0.4 * a * z, 1); R.soft(x, y, 15 * z);
      R.color(1, 0.9, 0.5, a * z); star(x, y, 8.5 * z, 5, 0.45, t * 2 + i);
    }
  }
  // Щит вокруг сердца: столько дуг, сколько в нём осталось делений; от каждого кирпича свиты к нему тянется нить
  const BLUE = [0.42, 0.78, 1];
  function shield(G, e, t) {
    const s = e.shield, c = G.boss.core, f = s.f;
    if (f < 0.02 || !c.alive || c.ghost) return;
    const r = c.rad + 15 + 26 * (1 - f) * (s.on ? -0.6 : 1), h = s.hit, n = s.max, [cr, cg, cb] = BLUE;
    if (s.on) for (const k of e.list) {
      if (!seen(k) || !k.esc?.here) continue;
      const dx = c.x - k.x, dy = c.y - k.y, d = Math.hypot(dx, dy) || 1, x0 = k.x + (dx / d) * k.rad, y0 = k.y + (dy / d) * k.rad, x1 = c.x - (dx / d) * r, y1 = c.y - (dy / d) * r;
      R.color(cr, cg, cb, (0.22 + 0.07 * Math.sin(t * 3 + k.phase * 5)) * f, 1); R.line(x0, y0, x1, y1, 2.6);
      const u = (t * 0.55 + k.esc.i * 0.37) % 1, x = lerp(x0, x1, u), y = lerp(y0, y1, u); // по нити бежит огонёк
      R.color(0.7, 0.92, 1, 0.75 * f * Math.sin(u * Math.PI), 1); R.soft(x, y, 10);
    }
    R.color(0.1, 0.42, 0.85, (0.2 + 0.25 * h) * f, 1); R.disc(c.x, c.y, r); // сам пузырь
    R.color(cr, cg, cb, (0.16 + 0.3 * h) * f, 1); R.soft(c.x, c.y, r * 1.9);
    R.color(cr, cg, cb, (0.3 + 0.5 * h) * f, 1); R.ring(c.x, c.y, r, 0.05);
    const gap = 0.13, a0 = t * 0.5 - Math.PI / 2, one = TAU / n;
    for (let i = 0; i < n; i++) {
      const on = s.on ? i < s.hp : false, from = a0 + i * one + gap / 2, to = a0 + (i + 1) * one - gap / 2, m = Math.max(2, Math.ceil((to - from) / 0.22));
      if (!on && s.on) { R.color(cr, cg, cb, 0.16 * f, 1); } else R.color(lerp(0.62, 1, h), lerp(0.88, 1, h), 1, 0.95 * f, 1);
      const w = on ? 5.5 + 2.5 * h : 1.6, q0 = r + 6;
      for (let j = 0; j < m; j++) { const a = lerp(from, to, j / m), b = lerp(from, to, (j + 1) / m); R.line(c.x + Math.cos(a) * q0, c.y + Math.sin(a) * q0, c.x + Math.cos(b) * q0, c.y + Math.sin(b) * q0, w); }
    }
    // блик, как на мыльном пузыре
    R.color(1, 1, 1, 0.5 * f, 1);
    for (let j = 0; j < 5; j++) { const a = -2.5 + j * 0.16; R.line(c.x + Math.cos(a) * r * 0.86, c.y + Math.sin(a) * r * 0.86, c.x + Math.cos(a + 0.17) * r * 0.86, c.y + Math.sin(a + 0.17) * r * 0.86, 2.6 - Math.abs(j - 2) * 0.7); }
  }
  function fx(e, t) {
    for (const f of e.fx) {
      const u = f.t / f.max;
      if (f.ray) {
        const a = (1 - u) ** 1.5, [r, g, b] = f.col;
        R.color(r, g, b, 0.22 * a, 1); R.line(f.x0, f.y0, f.x1, f.y1, f.w * 2.6 * (0.6 + 0.4 * a));
        R.color(0.5 + r / 2, 0.5 + g / 2, 0.5 + b / 2, a, 1); R.line(f.x0, f.y0, f.x1, f.y1, f.w * a);
        R.color(r, g, b, 0.4 * a, 1); R.soft(f.x1, f.y1, 14 + f.w * 4);
      } else if (f.frost) { // снежинка летит к фениксу
        const v = u * u * (3 - 2 * u), x1 = f.to.x, y1 = f.to.y, x = lerp(f.x0, x1, v) + f.bend * Math.sin(v * Math.PI), y = lerp(f.y0, y1, v);
        R.color(0.6, 0.88, 1, 0.45, 1); R.soft(x, y, 26);
        R.color(1, 1, 1, 0.95, 1); flake(x, y, 12, t * 4, 1.8);
      }
    }
  }
  const TOP = {
    phoenix(G, e, t) { // сколько снежинок уже набралось; изморозь
      const bs = G.boss, c = bs.core;
      if (e.iced) for (const k of bs.parts) if (k.alive && !k.ghost && (k.phase * 100 | 0) % 3 === 0) { R.color(1, 1, 1, 0.8, 1); flake(k.x, k.y, 5.5, k.phase, 1); }
      if (!c.alive || bs.dying || e.iced || !e.cold) return;
      for (let i = 0; i < 3; i++) { const x = c.x + (i - 1) * 24, y = c.y - 58; R.color(0.7, 0.92, 1, i < e.cold ? 1 : 0.22, 1); flake(x, y, 9, i < e.cold ? t * 0.8 : 0, 1.6); }
    },
  };

  const run = (set, G, t) => { const e = G.escort; if (!e) return; const f = set[e.kind]; if (f) { R.lit(0); f(G, e, t); } };
  Escort.under = (G, t) => run(UNDER, G, t);
  Escort.over = (G, t) => run(OVER, G, t);
  Escort.top = (G, t) => { if (!G.escort) return; run(TOP, G, t); R.lit(0); shield(G, G.escort, t); fx(G.escort, t); dizzy(G, t); };
  Escort.gi = (G, t) => {
    const e = G.escort;
    if (!e) return;
    if (e.kind === 'angler') {
      for (const k of e.list) if (seen(k) && !k.ghost) { const f = 3.4 + 0.5 * Math.sin(t * 5 + k.phase * 7); R.color(f, f * 0.66, f * 0.28, 1); R.disc(k.x, k.y, k.circle * 0.8); }
      for (const s of e.glow || []) { const f = 13 * clamp(s.t / 1.5, 0, 1); R.color(f, f * 0.72, f * 0.36, 1); R.disc(s.x, s.y, 9); }
    } else if (e.kind === 'jelly') for (const k of e.list) { if (seen(k) && !k.ghost) { R.color(0.6, 1.1, 1.4, 1); R.disc(k.x, k.y, k.circle * 0.5); } }
    else if (e.kind === 'sun' && e.stars) for (const s of e.stars) if (!s.k.alive) { R.color(3 * s.lit, 3.6 * s.lit, 4.5 * s.lit, 1); R.disc(s.x, s.y, 5); }
    for (const f of e.fx) if (f.ray) { const a = 1.6 * (1 - f.t / f.max); R.color(f.col[0] * a, f.col[1] * a, f.col[2] * a, 1); R.line(f.x0, f.y0, f.x1, f.y1, 4); }
  };
})(window.AK);
