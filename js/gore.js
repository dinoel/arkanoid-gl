'use strict';
// Раны живого корабля. Клетку сломали — на её месте остаётся рана: соседние сливаются в одну, из неё хлещет, потом стекает и наконец
// только капает. Из мышцы и мякоти течёт кровь, из слизи и мешков — кислота, кость почти не кровит: торчит обломок.
// У каждого органа своё поле (T × T точек): насколько точка глубоко в ране, свежа ли она, сколько в ней кислоты, затянута ли плёнкой, —
// по нему рану рисует видеокарта (flesh-gl.js gore). По краю раны: сверху висят лохмотья (rags), снизу — откуда течёт (taps), из кости
// торчат осколки (shards). Стена корпуса пачкается: wall — карта потёков в координатах корабля, 4 px на точку, по высоте — кольцом;
// со временем потёки сохнут. Личинка затягивает рану плёнкой (film). Вид — gore-draw.js; на столкновения ничего из этого не влияет.
// Орган сорвался — рана по его форме остаётся на стене (scars): был врос, вырван с мясом. Прежняя рана органа переходит на стену как есть, места
// целых ещё клеток открываются заново; между стеной и куском тянутся и лопаются жилы (ties), из порванных сосудов (veins) бьёт в такт сердцу.
(function (AK) {
  const { U, P } = AK, { clamp, lerp, smooth } = U, rand = (a, b) => a + (b - a) * Math.random();
  const T = 80, SLOTS = 15, MARGIN = 46, DEEP = 64;                      // точек в поле; полей органов разом; px вокруг органа; «далеко от раны», px
  const ROWS = 8, FIRST = SLOTS + 1, LAST = ROWS * 4 - 1;                // рядов на листе, по 4 поля; места ран на стене — после дыры
  const PEEL = 0.34, TIES = 11, SPURT = 9, CRUST = 15;                   // с: за сколько орган отходит от стены; жил; с: бьёт из сосудов; с: рана на стене подсыхает
  const OPEN = 0.38, GUSH = 5.5, DRY = 9, WEEP = 45;                     // с: рана раскрывается; хлещет; свежая на вид; потом ещё сочится
  const GROW = 8, MELT = 15, TAPS = 8, RAGS = 6, FLAPS = 13;              // px: рана шире клетки; как плавно сливаются соседние; струй, лохмотьев и лоскутов на орган
  const W = 172, H = 256, CELL = 4, TICK = 0.1, STREAK = 430, POUR = 24; // карта потёков; с между её шагами; px: длиннее потёк не бежит; капель в секунду на все раны
  const X = AK.Gore = { T, SLOTS, ROWS, FIRST, LAST, W, H, CELL, DEEP, OPEN, GUSH };
  const own = (i, k) => U.hash(i, k, 61);
  X.fresh = () => ({ slots: new Array(SLOTS).fill(null), wall: new Uint8Array(W * H * 4), b: new Float32Array(W * H), a: new Float32Array(W * H), wet: new Float32Array(W * H), top: null, used: false, dirty: false, tick: 0, roots: [], holes: [], scars: [], n: 0, sea: [] });
  X.scars = m => { const a = m.flesh.gore.scars, b = m.old?.gore?.scars; return b && b.length ? a.concat(b) : a; }; // и на разбитом корабле, пока он тонет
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
    S.slots[slot] = q; return (q.sore = blank(q, slot, S.n++));
  }
  function blank(q, slot, seed) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of q.rest) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } x0 -= MARGIN; y0 -= MARGIN; x1 += MARGIN; y1 += MARGIN;
    return { slot, x0, y0, w: x1 - x0, h: y1 - y0, sx: (x1 - x0) / T, sy: (y1 - y0) / T, cells: [], film: null, d: new Float32Array(T * T).fill(-DEEP), px: new Uint8Array(T * T * 4), rags: [], flaps: [], taps: [], shards: [], strings: [], stale: true, dirty: false, tick: 0, seed };
  }
  // Клетку k сломали
  X.open = (G, k) => {
    const q = k.pod; if (!q || k.beam || !k.local || q.torn || q.mode === 'fall' || q.mode === 'over') return; const s = fieldOf(G, q); if (!s || s.cells.some(c => c.k === k)) return;
    const c = cell(q, k, 0); dig(s, c); s.cells.push(c); s.stale = true; survey(q, s); splash(G, q, k, c.acid, c.flow);
  };
  const cell = (q, k, t) => { const [acid, flow] = k.hatched ? [0.9, 0.35] : JUICE[k.tissue] || JUICE.meat; return { k, v: shape(q, k), d: null, i0: 0, i1: 0, j0: 0, j1: 0, acid, flow, t, x: k.bx - q.x, y: k.by - q.y, bone: k.tissue === 'bone' }; };
  const reach = c => { let r = 0; for (let i = 0; i < c.v.length; i += 2) r = Math.max(r, Math.hypot(c.v[i] - c.x, c.v[i + 1] - c.y)); return r + GROW; };
  // Расстояния от точек поля s до клетки c — один раз
  function dig(s, c) {
    const v = c.v; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < v.length; i += 2) { x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); y0 = Math.min(y0, v[i + 1]); y1 = Math.max(y1, v[i + 1]); }
    const pad = 50, i0 = Math.max(0, Math.floor((x0 - pad - s.x0) / s.sx)), i1 = Math.min(T - 1, Math.ceil((x1 + pad - s.x0) / s.sx)), j0 = Math.max(0, Math.floor((y0 - pad - s.y0) / s.sy)), j1 = Math.min(T - 1, Math.ceil((y1 + pad - s.y0) / s.sy)), nx = i1 - i0 + 1, d = new Float32Array(nx * (j1 - j0 + 1));
    for (let j = j0, o = 0; j <= j1; j++) for (let i = i0; i <= i1; i++) d[o++] = GROW + depth(v, s.x0 + (i + 0.5) * s.sx, s.y0 + (j + 0.5) * s.sy);
    Object.assign(c, { d, i0, i1, j0, j1 });
  }

  // ---------- Поле ----------
  function build(s) {
    const { d: D, px } = s, n = T * T, fr = build.f || (build.f = new Float32Array(n)), ac = build.a || (build.a = new Float32Array(n)), ww = build.w || (build.w = new Float32Array(n)); D.fill(-DEEP); fr.fill(0); ac.fill(0); ww.fill(0);
    for (const c of s.cells) {
      if (!c.d) continue; const g = 1 - (1 - clamp(c.t / OPEN, 0, 1)) ** 3, late = (1 - g) * 42, f = Math.exp(-Math.max(0, c.t) / DRY);
      for (let j = c.j0, o = 0; j <= c.j1; j++) for (let i = c.i0, p = j * T + c.i0; i <= c.i1; i++, p++) { const d = c.d[o++] - late, e = D[p], h = clamp(0.5 + 0.5 * (e - d) / MELT, 0, 1); D[p] = d + (e - d) * h + MELT * h * (1 - h); const w = smooth(clamp((d + 20) / 26, 0, 1)); if (w * f > fr[p]) fr[p] = w * f; ac[p] += w * c.acid; ww[p] += w; }
    }
    for (let p = 0, o = 0; p < n; p++, o += 4) { px[o] = clamp((D[p] + 48) / 80 * 255, 0, 255); px[o + 1] = fr[p] * 255; px[o + 2] = ww[p] > 1e-3 ? ac[p] / ww[p] * 255 : 0; px[o + 3] = s.film ? s.film[p] * 255 : 0; }
    s.dirty = true; s.stale = false;
  }
  // Насколько глубоко в ране точка (x, y) органа — по клеткам, уже раскрывшимся целиком
  const deep = (s, x, y) => { let d = -1e3; for (const c of s.cells) if (Math.abs(x - c.x) < 130 && Math.abs(y - c.y) < 130) d = Math.max(d, GROW + depth(c.v, x, y)); return d; };
  X.deep = deep;
  const within = (s, x, y, lim) => s.cells.some(c => { const r = (c.r ?? (c.r = reach(c))) - lim; return Math.abs(x - c.x) < r && Math.abs(y - c.y) < r && GROW + depth(c.v, x, y) > lim; }); // глубже ли lim

  // ---------- Край раны: где висят лохмотья, откуда течёт, где торчит кость ----------
  function survey(q, s, lots = 1) {
    const up = [], low = [], rim = [], solid = q.bricks.filter(k => k.alive && k.local).map(k => shape(q, k));
    for (const c of s.cells) {
      const v = c.v, n = v.length, o = Math.sign(P.signedArea(v)) || 1;
      for (let i = 0; i < n; i += 2) {
        const ax = v[i], ay = v[i + 1], bx = v[(i + 2) % n], by = v[(i + 3) % n], l = Math.hypot(bx - ax, by - ay); if (l < 3) continue; const nx = (by - ay) / l * o, ny = -(bx - ax) / l * o, m = Math.max(1, Math.round(l / 22));
        for (let e = 0; e < m; e++) { const u = (e + 0.5) / m, x = lerp(ax, bx, u) + nx * GROW, y = lerp(ay, by, u) + ny * GROW, h = own(Math.round(x * 3) + Math.round(y * 5) * 7, 1); if (within(s, x + nx * 9, y + ny * 9, -4)) continue; const p = { x, y, nx, ny, h, c }; if (ny < 0.5) rim.push(p); if (ny < -0.30) up.push(p); else if (ny > 0.34) { p.free = !solid.some(w => depth(w, x + nx * 14, y + ny * 14) > 0); low.push(p); } }
      }
    }
    const far = (list, p, r) => list.every(o => Math.hypot(o.x - p.x, o.y - p.y) > r), by = (a, b) => a.h - b.h;
    // лохмотья; те, чей край съела новая рана, оторвались
    const rags = []; for (const p of up.sort(by)) if (rags.length < RAGS * lots && far(rags, p, 15)) { const was = s.rags.find(r => Math.hypot(r.x - p.x, r.y - p.y) < 9); rags.push(was || { x: p.x - p.nx * 1, y: p.y - p.ny * 1, l: 9 + 24 * own(p.h * 1e4 | 0, 2) ** 1.5, w: 4 + 5.5 * own(p.h * 1e4 | 0, 3), p: p.h, t: 0, lean: 0, acid: p.c.acid }); } s.rags = rags;
    // вывернутые лоскуты кожи по краю
    const flaps = []; for (const p of rim.sort((a, b) => b.h - a.h)) if (flaps.length < FLAPS * lots && far(flaps, p, 13)) { const was = s.flaps.find(r => Math.hypot(r.x - p.x, r.y - p.y) < 9), e = p.h * 1e4 | 0; flaps.push(was || { x: p.x - p.nx * 4, y: p.y - p.ny * 4, a: Math.atan2(p.ny, p.nx) + 1.1 * (own(e, 11) - 0.5), l: 11 + 21 * own(e, 12) ** 1.4, w: 7 + 6 * own(e, 13), p: p.h, t: 0, k: p.c.k }); } s.flaps = flaps;
    const taps = []; for (const p of low.sort((a, b) => (b.free - a.free) || by(a, b))) if (taps.length < TAPS * lots && far(taps, p, 17) && (p.free || taps.length < 2)) { const was = s.taps.find(r => Math.hypot(r.x - p.x, r.y - p.y) < 15); taps.push(was ? Object.assign(was, { x: p.x, y: p.y }) : { x: p.x - p.nx * 2, y: p.y - p.ny * 2, h: p.h, f: 0, acid: p.c.acid, drop: 0.1 + 0.3 * p.h, n: 2 + (own(p.h * 1e4 | 0, 4) * 2.9 | 0), len: [0, 0, 0, 0], run: 0, born: null, age: 0 }); } s.taps = taps;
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
  // Клякса слизи на стене корпуса (координаты корабля)
  X.blot = (G, x, y) => { const S = G.mine.flesh.gore; for (let i = 0; i < 34; i++) { const a = rand(0, 6.28), r = 24 * Math.random() ** 1.4, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.85; daub(S, px, py, rand(0.5, 1), true); if (i % 7 === 0) for (let e = 1, m = rand(4, 13); e < m; e++) daub(S, px + Math.sin(e + i), py + e * CELL, 0.6 * (1 - e / m) + 0.15, true); } };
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
    for (const q of m.pods) if (q.sore) for (const e of q.sore.taps) streak(S, e, h); for (const o of S.scars) for (const e of o.sore.taps) streak(S, e, h); for (const e of S.roots) streak(S, e, h);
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

  // ---------- Орган сорвался ----------
  // Заскрипел на последнем лоскуте: рана на стене открывается, сверху вниз, — орган отходит от неё
  X.tear = (G, q) => {
    const m = G.mine, S = m.flesh && m.flesh.gore; if (!S || q.torn || q.rope !== 'gut') return; const busy = X.scars(m).map(o => o.sore.slot); let slot = FIRST; while (busy.includes(slot)) slot++;
    if (slot > LAST) { if (!S.scars.length) return; slot = S.scars.shift().sore.slot; } // самая старая — ниже всех
    const s = q.sore || blank(q, 0, S.n++), rest = q.bricks.filter(k => k.alive && k.local && !k.gun && !k.beam); if (!q.sore && !rest.length) return; if (q.sore) S.slots[s.slot] = null; s.slot = slot; s.gen = -1; s.dirty = s.stale = true; s.wall = true; q.sore = null;
    const o = (q.torn = { wall: true, mode: 'wall', ship: q.ship, x: q.x, y: q.y, dx: q.dx, dy: q.dy, c: q.c, s: q.s, a: q.a, vx: 0, r: q.r, bricks: [], hooks: q.hooks, sore: s, t: 0, veins: [], ties: [], chunk: q, shred: null, leak: 0 });
    for (const k of rest) { const c = cell(q, k, 0); c.t = -PEEL * clamp((c.y - s.y0) / s.h + 0.25 * (own(k.bx | 0, k.by | 0) - 0.5), 0, 1); s.cells.push(c); } survey(o, s, 1.5); S.scars.push(o);
    // сам кусок — с лохмотьями по своему краю
    if (rest.length) o.shred = { cells: s.cells.slice(-rest.length), rags: [], flaps: [], taps: [], shards: [], strings: [], raw: true }; // край куска — на следующем шаге, чтобы кадр не дёрнулся
    const list = rest.slice().sort((a, b) => own(a.bx | 0, 71) - own(b.bx | 0, 71)); for (let i = 0; i < TIES && list.length; i++) { const k = list[i % list.length], h = own(i, k.bx | 0), e = own(i, k.by | 0); o.ties.push({ k, x: k.bx - q.x + (h - 0.5) * k.ex * 1.3, y: k.by - q.y + (e - 0.5) * k.ey * 1.3, max: 34 + 190 * h * h, w: 2.2 + 2.4 * e, p: h, snap: 0 }); }
    // торчат порванные сосуды — поглубже и подальше друг от друга
    const big = G.big ? 1.3 : 1, wet = s.cells.filter(c => c.flow > 0.6).sort((a, b) => own(b.x | 0, b.y | 0) - own(a.x | 0, a.y | 0)); for (const c of wet) if (o.veins.length < 3 && o.veins.every(v => Math.hypot(v.x - c.x, v.y - c.y) > 76)) { const h = own(c.x | 0, 83); o.veins.push({ x: c.x, y: c.y - 4, a: Math.PI / 2 + (h - 0.5) * 2.6, l: (21 + 13 * h) * big, w: (5.6 + 2 * own(c.y | 0, 84)) * big, p: h, c: o.veins.length % 2 * 2 }); }
  };
  // Удар сердца: из порванных сосудов бьёт струйками, всё слабее
  X.throb = G => {
    const m = G.mine, goo = m.flesh.goo; for (const o of m.flesh.gore.scars) { if (o.t < 0.3 || o.t > SPURT) continue; const u = 1 - o.t / SPURT; for (const v of o.veins) { const [x, y] = at(o, v.x + Math.cos(v.a) * v.l, v.y + Math.sin(v.a) * v.l), n = Math.round(1 + 5 * u), a = v.a + o.a; if (y + m.scroll < 40) continue; for (let i = 0; i < n && goo.length < 90; i++) { const e = a + rand(-0.14, 0.14), w = (70 + 210 * u) * (1 - 0.10 * i) * rand(0.9, 1.1); goo.push({ x, y: y + m.scroll, vx: Math.cos(e) * w, vy: Math.sin(e) * w - 90 * u, r: rand(2, 2.8 + 1.8 * u), t: 0, big: false, c: 2 }); } } }
  };
  // Рана на стене живёт дальше: жилы к падающему куску тянутся и рвутся, с самого куска капает
  function scar(G, o, dt, api) {
    const m = G.mine, q = o.chunk; if (o.t > 0 && o.shred?.raw) { o.shred.raw = false; survey(o, o.shred); } o.t += dt; for (const c of o.sore.cells) if (!c.d && c.t > 0) { // по одной клетке за шаг
      dig(o.sore, c); splash(G, o, { bx: o.x + c.x, by: o.y + c.y, rad: c.k.rad * 0.6 }, c.acid, c.flow * 0.5); o.sore.stale = true; break; }
    if (q && q.mode === 'fall') {
      if (!o.off) { o.off = true; if (o.ties.length) { api.sfx('wrench', api.pan(o.x + o.dx)); for (const v of o.veins) { const [x, y] = at(o, v.x, v.y); AK.Flesh.bleed(G, x, y + m.scroll, 5, 0.6, 0, 40); } } }
      if (!q.wet && (o.leak -= dt) <= 0) { const k = q.bricks[Math.floor(Math.random() * q.bricks.length)]; o.leak = 0.045; if (k.alive) AK.Flesh.drip(G, k.x + rand(-0.5, 0.5) * k.ex, k.y - k.ey * 0.4, rand(2, 4), 2); }
      for (const e of o.ties) if (!e.snap) { const [x0, y0] = at(o, e.x, e.y), [x1, y1] = at(q, e.x, e.y); if (Math.hypot(x1 - x0, y1 - y0) > e.max || !e.k.alive) snap(G, o, e, (x0 + x1) / 2, (y0 + y1) / 2, api); }
    } else if (q && q.mode === 'over') { for (const e of o.ties) if (!e.snap) e.snap = 1; o.chunk = null; }
    for (const e of o.ties) if (e.snap) e.snap += dt; if (o.ties.length) o.ties = o.ties.filter(e => e.snap < 0.3);
    const grubs = m.body && m.body.larvae; if (grubs) for (const l of grubs) if (Math.hypot(l.x - o.x - o.dx, l.y - o.y - o.dy) < o.r) X.knit(o, l.x, l.y, dt * 0.6);
  }
  function snap(G, o, e, x, y, api) { e.snap = 1e-3; const s = o.sore; s.rags.push({ x: e.x, y: e.y, l: 12 + 20 * e.p, w: e.w * 0.8, p: e.p, t: 0.1, lean: 0.9 * (e.p - 0.5), acid: 0 }); AK.Flesh.bleed(G, x, y + G.mine.scroll, 2, 0.35, 0, 60); api.sfx('gash', api.pan(x), 0.45); }

  // ---------- Шаг ----------
  X.step = (G, dt, api) => {
    const m = G.mine, S = m.flesh.gore; S.pour = Math.min(5, (S.pour ?? 5) + POUR * dt); // сколько капель можно уронить сейчас — на все раны вместе
    for (const o of S.scars) scar(G, o, dt, api); if (S.scars.length) S.scars = S.scars.filter(o => o.y + o.dy - o.r + m.scroll < 1010); // ушла вниз
    for (const q of S.scars.length ? m.pods.concat(S.scars) : m.pods) {
      const s = q.sore; if (!s) continue; const dull = s.wall ? 0.55 : 1, weep = s.wall ? CRUST : WEEP; let young = 99; for (const c of s.cells) { c.t += dt; young = Math.min(young, c.t); }
      if (s.stale || young < OPEN + 0.05) build(s); else if ((s.tick += dt) > 0.25 && (young < DRY * 4 || s.woven)) { s.tick = 0; s.woven = false; build(s); }
      for (const r of s.flaps) r.t += dt; for (const r of s.rags) { r.t += dt; r.lean += (clamp(-q.vx * 0.012 - q.a, -0.9, 0.9) - r.lean) * Math.min(1, dt * 5); }
      for (const e of s.taps) {
        let f = 0, a = 0, w = 1e-3; for (const c of s.cells) { const d = Math.hypot(c.x - e.x, c.y - e.y); if (d > 105) continue; const v = (c.t < OPEN * 0.5 ? 0 : Math.exp(-(c.t - OPEN * 0.5) / GUSH) + 0.13 * Math.exp(-c.t / weep)) * c.flow * dull * (1 - d / 150); f += v; a += v * c.acid; w += v; } e.age += dt;
        f = Math.min(1, f * 1.15) * (1 - 0.9 * filmAt(s, e.x, e.y - 8)); e.f += (f - e.f) * Math.min(1, dt * (f > e.f ? 7 : 1.5)); e.acid = a / w; if (!e.born && e.f > 0.08) e.born = at(q, e.x, e.y);
        for (let i = 0; i < e.n; i++) { const h = own(e.h * 1e4 | 0, 20 + i), want = e.f < 0.03 ? 0 : (10 + 215 * e.f ** 0.9) * (0.28 + 0.72 * h * h) * (1 - 0.16 * i); e.len[i] += clamp(want - e.len[i], -46 * dt, (90 + 220 * h) * dt); }
        if ((e.drop -= dt * (0.05 + e.f)) <= 0 && S.pour >= 1 && q.mode !== 'fall' && e.f > 0.015) { S.pour--; const i = Math.floor(Math.random() * e.n), [x, y] = at(q, e.x + (i - (e.n - 1) / 2) * 5, e.y); e.drop = rand(0.06, 0.20); AK.Flesh.drip(G, x, y + m.scroll + e.len[i], rand(2, 3.4) + 1.6 * e.f, Math.random() < e.acid ? 0 : 2); }
      }
    }
    for (const o of S.holes) o.t += dt; for (const e of S.roots) { e.t += dt; e.f = Math.exp(-e.t / 7); } S.roots = S.roots.filter(e => e.t < 26); walls(G, S, dt);
    for (const p of S.sea) { p.t += dt; p.y += 7 * dt * Math.exp(-p.t * 0.2); } S.sea = S.sea.filter(p => p.t < p.life);
  };
  // Капля ушла в море: в воде расплывается облачко. Рядом уже есть — гуще
  X.stain = (S, x, y, r, c) => { const p = S.sea.find(p => p.c === c && p.t < 3 && Math.abs(p.x - x) < 26); if (p) { p.m = Math.min(1, p.m + 0.05 * r / 3); p.x += (x - p.x) * 0.1; p.life = Math.min(16, p.life + 0.25); return; } if (S.sea.length > 22) S.sea.shift(); S.sea.push({ x, y, c, t: 0, m: Math.min(0.6, 0.10 + 0.05 * r), life: rand(7, 10), h: Math.random() }); };
})(window.AK);
