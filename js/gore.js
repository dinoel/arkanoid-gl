'use strict';
// Раны живого корабля. Клетку сломали — на её месте остаётся рана: соседние сливаются в одну, из неё хлещет, потом стекает и наконец
// только капает. Из мышцы и мякоти течёт кровь, из слизи и мешков — кислота, кость почти не кровит: торчит обломок.
// У каждого органа своё поле (T × T точек): насколько точка глубоко в ране, свежа ли она, сколько в ней кислоты, затянута ли плёнкой, —
// по нему рану рисует видеокарта (flesh-gl.js gore). По краю раны: сверху висят лохмотья (rags), снизу — откуда течёт (taps), из кости
// торчат осколки (shards). Стена корпуса пачкается: wall — карта потёков в координатах корабля, 4 px на точку, по высоте — кольцом;
// со временем потёки сохнут. Личинка затягивает рану плёнкой (film). Вид — gore-draw.js; на столкновения ничего из этого не влияет.
(function (AK) {
  const { U, P } = AK, { clamp, lerp, smooth } = U, rand = (a, b) => a + (b - a) * Math.random();
  const T = 80, SLOTS = 15, MARGIN = 46, DEEP = 64;                      // точек в поле; полей разом; px вокруг органа; «далеко от раны», px
  const OPEN = 0.38, GUSH = 5.5, DRY = 9, WEEP = 45;                     // с: рана раскрывается; хлещет; свежая на вид; потом ещё сочится
  const GROW = 8, MELT = 15, TAPS = 8, RAGS = 6, FLAPS = 13;              // px: рана шире клетки; как плавно сливаются соседние; струй, лохмотьев и лоскутов на орган
  const W = 172, H = 256, CELL = 4, TICK = 0.1, STREAK = 430, POUR = 24; // карта потёков; с между её шагами; px: длиннее потёк не бежит; капель в секунду на все раны
  const X = AK.Gore = { T, SLOTS, W, H, CELL, DEEP, OPEN, GUSH };
  const own = (i, k) => U.hash(i, k, 61);
  X.fresh = () => ({ slots: new Array(SLOTS).fill(null), wall: new Uint8Array(W * H * 4), b: new Float32Array(W * H), a: new Float32Array(W * H), wet: new Float32Array(W * H), top: null, used: false, dirty: false, tick: 0, roots: [], holes: [], n: 0, sea: [] });
  // Дыра в стене на месте пуповины: одно поле на всех, последнее место на листе. HOLE — его сторона, px
  const HOLE = X.HOLE = 104; X.pit = () => X.pit.px || (X.pit.px = (() => { const px = new Uint8Array(T * T * 4), v = []; for (let i = 0; i < 11; i++) { const a = i / 11 * Math.PI * 2, r = 20 + 5 * Math.sin(i * 2.4) + 2.5 * Math.sin(i * 5.1); v.push(r * Math.cos(a) * 1.1, r * Math.sin(a) * 0.86); } for (let p = 0; p < T * T; p++) { const d = depth(v, ((p % T) + 0.5) / T * HOLE - HOLE / 2, (Math.floor(p / T) + 0.5) / T * HOLE - HOLE / 2); px[p * 4] = clamp((d + 48) / 80 * 255, 0, 255); px[p * 4 + 1] = 255 * smooth(clamp((d + 20) / 26, 0, 1)); } return px; })());
  // Глубже ноля — внутри многоугольника v
  function depth(v, x, y) {
    let d = 1e9, side = false; const n = v.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ex = v[j] - v[i], ey = v[j + 1] - v[i + 1], wx = x - v[i], wy = y - v[i + 1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0, 1), bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by);
      if ((v[i + 1] > y) !== (v[j + 1] > y) && x < (v[j] - v[i]) * (y - v[i + 1]) / (v[j + 1] - v[i + 1]) + v[i]) side = !side;
    }
    return side ? Math.sqrt(d) : -Math.sqrt(d);
  }
  X.depth = depth;
  // Клетка в координатах органа. Раздувать сам многоугольник нельзя: у острых углов он вытянулся бы шипом — рана шире на GROW по расстоянию
  const shape = (q, k) => { const v = Array.from(k.local); for (let i = 0; i < v.length; i += 2) { v[i] += k.bx - q.x; v[i + 1] += k.by - q.y; } return v; };
  // Что течёт из ткани: [сколько кислоты, насколько сильно]
  const JUICE = { muscle: [0, 1], heart: [0, 1.3], meat: [0.05, 1], mouth: [0.25, 1], slime: [0.85, 0.9], bubble: [0.95, 1.1], eye: [0.35, 1.2], nerve: [0.15, 0.7], air: [0, 0.7], bone: [0, 0.16], tooth: [0, 0.25] };

  function fieldOf(G, q) {
    if (q.sore) return q.sore; const S = G.mine.flesh.gore, slot = S.slots.findIndex(o => !o || o.mode === 'over' || o.ship !== q.ship || !G.mine.pods.includes(o)); if (slot < 0) return null;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of q.rest) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } x0 -= MARGIN; y0 -= MARGIN; x1 += MARGIN; y1 += MARGIN; S.slots[slot] = q;
    return (q.sore = { slot, x0, y0, w: x1 - x0, h: y1 - y0, sx: (x1 - x0) / T, sy: (y1 - y0) / T, cells: [], film: null, d: new Float32Array(T * T).fill(-DEEP), px: new Uint8Array(T * T * 4), rags: [], flaps: [], taps: [], shards: [], strings: [], stale: true, dirty: false, tick: 0, seed: S.n++ });
  }
  // Клетку k сломали
  X.open = (G, k) => {
    const q = k.pod; if (!q || k.beam || !k.local || q.mode === 'fall' || q.mode === 'over') return; const s = fieldOf(G, q); if (!s || s.cells.some(c => c.k === k)) return;
    const v = shape(q, k), [acid, flow] = k.hatched ? [0.9, 0.35] : JUICE[k.tissue] || JUICE.meat; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < v.length; i += 2) { x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); y0 = Math.min(y0, v[i + 1]); y1 = Math.max(y1, v[i + 1]); }
    const pad = 50, i0 = Math.max(0, Math.floor((x0 - pad - s.x0) / s.sx)), i1 = Math.min(T - 1, Math.ceil((x1 + pad - s.x0) / s.sx)), j0 = Math.max(0, Math.floor((y0 - pad - s.y0) / s.sy)), j1 = Math.min(T - 1, Math.ceil((y1 + pad - s.y0) / s.sy)), nx = i1 - i0 + 1, d = new Float32Array(nx * (j1 - j0 + 1));
    for (let j = j0, o = 0; j <= j1; j++) for (let i = i0; i <= i1; i++) d[o++] = GROW + depth(v, s.x0 + (i + 0.5) * s.sx, s.y0 + (j + 0.5) * s.sy);
    s.cells.push({ k, v, d, i0, i1, j0, j1, acid, flow, t: 0, x: k.bx - q.x, y: k.by - q.y, bone: k.tissue === 'bone' }); s.stale = true; survey(q, s); splash(G, q, k, acid, flow);
  };

  // ---------- Поле ----------
  function build(s) {
    const { d: D, px } = s, n = T * T, fr = build.f || (build.f = new Float32Array(n)), ac = build.a || (build.a = new Float32Array(n)), ww = build.w || (build.w = new Float32Array(n)); D.fill(-DEEP); fr.fill(0); ac.fill(0); ww.fill(0);
    for (const c of s.cells) {
      const g = 1 - (1 - Math.min(1, c.t / OPEN)) ** 3, late = (1 - g) * 42, f = Math.exp(-c.t / DRY);
      for (let j = c.j0, o = 0; j <= c.j1; j++) for (let i = c.i0, p = j * T + c.i0; i <= c.i1; i++, p++) { const d = c.d[o++] - late, e = D[p], h = clamp(0.5 + 0.5 * (e - d) / MELT, 0, 1); D[p] = d + (e - d) * h + MELT * h * (1 - h); const w = smooth(clamp((d + 20) / 26, 0, 1)); if (w * f > fr[p]) fr[p] = w * f; ac[p] += w * c.acid; ww[p] += w; }
    }
    for (let p = 0, o = 0; p < n; p++, o += 4) { px[o] = clamp((D[p] + 48) / 80 * 255, 0, 255); px[o + 1] = fr[p] * 255; px[o + 2] = ww[p] > 1e-3 ? ac[p] / ww[p] * 255 : 0; px[o + 3] = s.film ? s.film[p] * 255 : 0; }
    s.dirty = true; s.stale = false;
  }
  // Насколько глубоко в ране точка (x, y) органа — по клеткам, уже раскрывшимся целиком
  const deep = (s, x, y) => { let d = -1e3; for (const c of s.cells) if (Math.abs(x - c.x) < 130 && Math.abs(y - c.y) < 130) d = Math.max(d, GROW + depth(c.v, x, y)); return d; };
  X.deep = deep;

  // ---------- Край раны: где висят лохмотья, откуда течёт, где торчит кость ----------
  function survey(q, s) {
    const up = [], low = [], rim = [], solid = q.bricks.filter(k => k.alive && k.local).map(k => shape(q, k));
    for (const c of s.cells) {
      const v = c.v, n = v.length, o = Math.sign(P.signedArea(v)) || 1;
      for (let i = 0; i < n; i += 2) {
        const ax = v[i], ay = v[i + 1], bx = v[(i + 2) % n], by = v[(i + 3) % n], l = Math.hypot(bx - ax, by - ay); if (l < 3) continue; const nx = (by - ay) / l * o, ny = -(bx - ax) / l * o, m = Math.max(1, Math.round(l / 22));
        for (let e = 0; e < m; e++) { const u = (e + 0.5) / m, x = lerp(ax, bx, u) + nx * GROW, y = lerp(ay, by, u) + ny * GROW, h = own(Math.round(x * 3) + Math.round(y * 5) * 7, 1); if (deep(s, x + nx * 9, y + ny * 9) > -4) continue; const p = { x, y, nx, ny, h, c }; if (ny < 0.5) rim.push(p); if (ny < -0.30) up.push(p); else if (ny > 0.34) { p.free = !solid.some(w => depth(w, x + nx * 14, y + ny * 14) > 0); low.push(p); } }
      }
    }
    const far = (list, p, r) => list.every(o => Math.hypot(o.x - p.x, o.y - p.y) > r), by = (a, b) => a.h - b.h;
    // лохмотья; те, чей край съела новая рана, оторвались
    const rags = []; for (const p of up.sort(by)) if (rags.length < RAGS && far(rags, p, 15)) { const was = s.rags.find(r => Math.hypot(r.x - p.x, r.y - p.y) < 9); rags.push(was || { x: p.x - p.nx * 1, y: p.y - p.ny * 1, l: 9 + 24 * own(p.h * 1e4 | 0, 2) ** 1.5, w: 4 + 5.5 * own(p.h * 1e4 | 0, 3), p: p.h, t: 0, lean: 0, acid: p.c.acid }); } s.rags = rags;
    // вывернутые лоскуты кожи по краю
    const flaps = []; for (const p of rim.sort((a, b) => b.h - a.h)) if (flaps.length < FLAPS && far(flaps, p, 13)) { const was = s.flaps.find(r => Math.hypot(r.x - p.x, r.y - p.y) < 9), e = p.h * 1e4 | 0; flaps.push(was || { x: p.x - p.nx * 4, y: p.y - p.ny * 4, a: Math.atan2(p.ny, p.nx) + 1.1 * (own(e, 11) - 0.5), l: 11 + 21 * own(e, 12) ** 1.4, w: 7 + 6 * own(e, 13), p: p.h, t: 0 }); } s.flaps = flaps;
    const taps = []; for (const p of low.sort((a, b) => (b.free - a.free) || by(a, b))) if (taps.length < TAPS && far(taps, p, 17) && (p.free || taps.length < 2)) { const was = s.taps.find(r => Math.hypot(r.x - p.x, r.y - p.y) < 15); taps.push(was ? Object.assign(was, { x: p.x, y: p.y }) : { x: p.x - p.nx * 2, y: p.y - p.ny * 2, h: p.h, f: 0, acid: p.c.acid, drop: 0.1 + 0.3 * p.h, n: 2 + (own(p.h * 1e4 | 0, 4) * 2.9 | 0), len: [0, 0, 0, 0], run: 0, born: null, age: 0 }); } s.taps = taps;
    for (const c of s.cells) if (c.bone && !c.cut) { c.cut = true; const m = 2 + (own(c.x | 0, c.y | 0) * 2 | 0); for (let i = 0; i < m; i++) { const a = own(i + (c.x | 0), 7) * 6.28, h = own(i + (c.y | 0), 8), r = Math.min(c.k.ex, c.k.ey) + GROW * 0.6; s.shards.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, a: a + Math.PI + 1.3 * (h - 0.5), l: 11 + 13 * h, w: 5 + 4 * own(i, c.x | 0), k: c.k }); } }
    // жилы, что ещё тянутся через рану сверху вниз
    s.strings = []; for (const r of rags) { const o = low.find(p => Math.abs(p.x - r.x) < 34 && p.y - r.y > 26 && p.y - r.y < 96 && own((p.h + r.p) * 5e3 | 0, 5) < 0.42); if (o && s.strings.length < 3) s.strings.push({ x0: r.x, y0: r.y, x1: o.x, y1: o.y, p: r.p }); }
  }

  // ---------- Потёки на стене ----------
  const row = y => ((Math.floor(y / CELL) % H) + H) % H;
  function daub(S, x, y, v, acid) { // пятно в точке стены (координаты корабля)
    const fx = (x - 16) / CELL - 0.5, i = Math.floor(fx), u = fx - i, j = row(y); for (const [c, w] of [[i, 1 - u], [i + 1, u]]) if (c >= 0 && c < W && w > 0.05) { const p = j * W + c, m = acid ? S.a : S.b; m[p] = Math.min(1, m[p] + v * w); S.wet[p] = Math.max(S.wet[p], Math.min(1, w * 1.6)); }
    S.used = true;
  }
  const at = (q, x, y) => [q.x + q.dx + x * q.c - y * q.s, q.y + q.dy + x * q.s + y * q.c];
  X.at = at;
  function splash(G, q, k, acid, flow) { // лопнула: брызги на стене вокруг
    const S = G.mine.flesh.gore, [cx, cy] = at(q, k.bx - q.x, k.by - q.y), n = Math.round(26 * flow * clamp(k.rad / 40, 0.5, 1.6)); for (let i = 0; i < n; i++) { const a = rand(0, 6.28), r = k.rad * 0.7 + 62 * Math.random() ** 2, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.9, g = Math.random() < acid; daub(S, x, y, rand(0.5, 1), g); if (Math.random() < 0.4) for (let e = 1, m = rand(2, 9); e < m; e++) daub(S, x + Math.sin(e + i), y + e * CELL, 0.55 * (1 - e / m) + 0.15, g); }
  }
  const sway = (y, h) => 5.5 * Math.sin(y * 0.021 + h * 40) + 2.6 * Math.sin(y * 0.063 + h * 90);
  // Струя e бежит по стене: от born вниз, сколько успела
  function streak(S, e, dt) { if (!e.born || e.f < 0.05) return; const [x, y] = e.born; e.run = Math.min(STREAK * (0.35 + 0.65 * e.h), e.run + (26 + 120 * e.f) * dt); const wide = e.f > 0.35; for (let d = 0; d < e.run; d += CELL) { const v = (0.10 + 0.5 * e.f) * (1 - 0.55 * d / STREAK), g = own(e.h * 1e4 | 0, 9) < e.acid, xx = x + sway(y + d, e.h) * Math.min(1, d / 40); daub(S, xx, y + d, v, g); if (wide) daub(S, xx + (own(d | 0, 3) < 0.5 ? 3.4 : -3.4), y + d, v * 0.5, g); } }
  // Пуповину порвали — на стене, откуда она росла, остаётся дыра и кровит
  X.root = (G, x, y) => { const S = G.mine.flesh?.gore; if (!S) return; for (let i = 0; i < 3; i++) S.roots.push({ x: x + (i - 1) * 9, y: y + 4, h: Math.random(), f: 1, acid: 0, t: 0, run: 0, born: [x + (i - 1) * 9, y + 4] }); S.holes.push({ x, y: y + 2, t: 0, h: Math.random() }); if (S.holes.length > 14) S.holes.shift(); if (S.roots.length > 18) S.roots.splice(0, S.roots.length - 18); for (let i = 0; i < 24; i++) daub(S, x + rand(-26, 26), y + rand(-18, 40), rand(0.4, 1), false); };
  function walls(G, S, dt) {
    const m = G.mine, top = Math.floor((-m.scroll - 50) / CELL); if (S.top === null) S.top = top; while (S.top > top) { S.top--; const o = (((S.top % H) + H) % H) * W; for (const a of [S.b, S.a, S.wet]) a.fill(0, o, o + W); } // новая стена — чистая
    if ((S.tick += dt) < TICK) return; const h = S.tick; S.tick = 0; if (!S.used) return;
    for (const q of m.pods) if (q.sore) for (const e of q.sore.taps) streak(S, e, h); for (const e of S.roots) streak(S, e, h);
    const k = Math.exp(-h / 50), w = Math.exp(-h / 7), { b, a, wet, wall } = S; for (let p = 0, o = 0, n = W * H; p < n; p++, o += 4) { if (b[p] > 0.004) b[p] *= k; if (a[p] > 0.004) a[p] *= k; if (wet[p] > 0.004) wet[p] *= w; wall[o] = b[p] * 255; wall[o + 1] = a[p] * 255; wall[o + 2] = wet[p] * 255; wall[o + 3] = 255; }
    S.dirty = true;
  }

  // ---------- Плёнка ----------
  // Личинка в точке (x, y) корабля затягивает раны органа q
  X.knit = (q, x, y, dt) => {
    const s = q && q.sore; if (!s) return; const dx = x - q.x - q.dx, dy = y - q.y - q.dy, lx = dx * q.c + dy * q.s, ly = -dx * q.s + dy * q.c, R = 46, f = s.film || (s.film = new Float32Array(T * T));
    for (let j = Math.max(0, Math.floor((ly - R - s.y0) / s.sy)); j < Math.min(T, (ly + R - s.y0) / s.sy); j++) for (let i = Math.max(0, Math.floor((lx - R - s.x0) / s.sx)); i < Math.min(T, (lx + R - s.x0) / s.sx); i++) { const r = Math.hypot(s.x0 + (i + 0.5) * s.sx - lx, s.y0 + (j + 0.5) * s.sy - ly) / R; if (r < 1) f[j * T + i] = Math.min(1, f[j * T + i] + dt * 0.55 * (1 - r)); } s.woven = true;
  };
  const filmAt = (s, x, y) => (s.film ? s.film[clamp(Math.floor((y - s.y0) / s.sy), 0, T - 1) * T + clamp(Math.floor((x - s.x0) / s.sx), 0, T - 1)] : 0);

  // ---------- Шаг ----------
  X.step = (G, dt, api) => {
    const m = G.mine, S = m.flesh.gore; S.pour = Math.min(5, (S.pour ?? 5) + POUR * dt); // сколько капель можно уронить сейчас — на все раны вместе
    for (const q of m.pods) {
      const s = q.sore; if (!s) continue; let young = 99; for (const c of s.cells) { c.t += dt; young = Math.min(young, c.t); }
      if (s.stale || young < OPEN + 0.05) build(s); else if ((s.tick += dt) > 0.25 && (young < DRY * 4 || s.woven)) { s.tick = 0; s.woven = false; build(s); }
      for (const r of s.flaps) r.t += dt; for (const r of s.rags) { r.t += dt; r.lean += (clamp(-q.vx * 0.012 - q.a, -0.9, 0.9) - r.lean) * Math.min(1, dt * 5); }
      for (const e of s.taps) {
        let f = 0, a = 0, w = 1e-3; for (const c of s.cells) { const d = Math.hypot(c.x - e.x, c.y - e.y); if (d > 105) continue; const v = (c.t < OPEN * 0.5 ? 0 : Math.exp(-(c.t - OPEN * 0.5) / GUSH) + 0.13 * Math.exp(-c.t / WEEP)) * c.flow * (1 - d / 150); f += v; a += v * c.acid; w += v; } e.age += dt;
        f = Math.min(1, f * 1.15) * (1 - 0.9 * filmAt(s, e.x, e.y - 8)); e.f += (f - e.f) * Math.min(1, dt * (f > e.f ? 7 : 1.5)); e.acid = a / w; if (!e.born && e.f > 0.08) e.born = at(q, e.x, e.y);
        for (let i = 0; i < e.n; i++) { const h = own(e.h * 1e4 | 0, 20 + i), want = e.f < 0.03 ? 0 : (10 + 215 * e.f ** 0.9) * (0.28 + 0.72 * h * h) * (1 - 0.16 * i); e.len[i] += clamp(want - e.len[i], -46 * dt, (90 + 220 * h) * dt); }
        if ((e.drop -= dt * (0.05 + e.f)) <= 0 && S.pour >= 1 && q.mode !== 'fall' && e.f > 0.015) { S.pour--; const i = Math.floor(Math.random() * e.n), [x, y] = at(q, e.x + (i - (e.n - 1) / 2) * 5, e.y); e.drop = rand(0.06, 0.20); AK.Flesh.drip(G, x, y + m.scroll + e.len[i], rand(2, 3.4) + 1.6 * e.f, Math.random() < e.acid ? 0 : 2); }
      }
    }
    for (const o of S.holes) o.t += dt; for (const e of S.roots) { e.t += dt; e.f = Math.exp(-e.t / 7); } S.roots = S.roots.filter(e => e.t < 26); walls(G, S, dt);
    for (const p of S.sea) { p.t += dt; p.y += 7 * dt * Math.exp(-p.t * 0.2); } S.sea = S.sea.filter(p => p.t < p.life); void api;
  };
  // Капля ушла в море: в воде расплывается облачко. Рядом уже есть — гуще
  X.stain = (S, x, y, r, c) => { const p = S.sea.find(p => p.c === c && p.t < 3 && Math.abs(p.x - x) < 26); if (p) { p.m = Math.min(1, p.m + 0.05 * r / 3); p.x += (x - p.x) * 0.1; p.life = Math.min(16, p.life + 0.25); return; } if (S.sea.length > 22) S.sea.shift(); S.sea.push({ x, y, c, t: 0, m: Math.min(0.6, 0.10 + 0.05 * r), life: rand(7, 10), h: Math.random() }); };
})(window.AK);
