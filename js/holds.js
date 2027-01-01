'use strict';
// Из чего складывают корабли («Крушение», fleet.js): бочки, бомбы, щиты, черепа, якоря, люстры… Вещь задана контуром, а резак
// делит её на кирпичи под размер экрана: рядами (rows), кольцами (ring, shell), неровными мягкими
// клетками (cells, collar, blob) или по рисунку (poly, disc).
// У каждого кирпича есть роль — чем он в этой вещи: top, low, rim — край сверху, снизу, сбоку; core — нутро; heart — сердцевина;
// mark — оковка, замок, гайка; eye, tooth — глаз и зуб; sac, egg — мешок с жижей и яйцо. Что это за кирпич на таком-то корабле и какого цвета, решает fleet.js.
// Размеры — в px поля, начало — верх вещи посередине; z — во сколько раз вещь больше обычной.
(function (AK) {
  const { U, P } = AK, { TAU, lerp, clamp } = U;
  const GAP = 4, FINE = 9;                                             // px: шов между кирпичами; тоньше такого кирпич не бывает
  const core = (r, n) => r * Math.cos(Math.PI / n) + 1;                // круг внутри кольца из n долей: изнутри они прямые
  const side = a => (Math.sin(a) > 0.4 ? 'low' : Math.sin(a) < -0.4 ? 'top' : 'rim');
  // Плавная кривая по точкам [v, значение]
  const curve = pts => v => { let i = 1; while (i < pts.length - 1 && v > pts[i][0]) i++; const [a, x] = pts[i - 1], [b, y] = pts[i]; return lerp(x, y, U.smooth(clamp((v - a) / (b - a), 0, 1))); };

  const around = (f, n) => Array.from({ length: n }, (_, i) => f(i / n * TAU)); // точки контура f
  const area = v => v.reduce((s, [x, y], i) => { const [u, w] = v[(i + 1) % v.length]; return s + x * w - u * y; }, 0) / 2;
  // Часть выпуклого контура, где nx·x + ny·y ≤ c
  function clip(v, nx, ny, c) {
    const o = [];
    for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length], p = a[0] * nx + a[1] * ny - c, q = b[0] * nx + b[1] * ny - c; if (p <= 0) o.push(a); if ((p < 0 && q > 0) || (p > 0 && q < 0)) { const t = p / (p - q); o.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } }
    return o;
  }
  // Резак. C — клетка экрана: w — ширина кирпича, row — шаг рядов
  function cutter(C) {
    const out = [], S = { out, C, fine: C.n > 8 };
    S.poly = (pts, role, more) => {
      const v = []; for (const [x, y] of hull(pts)) { const n = v.length; if (!n || Math.hypot(x - v[n - 2], y - v[n - 1]) > 1.5) v.push(x, y); }
      if (Math.hypot(v[0] - v[v.length - 2], v[1] - v[v.length - 1]) < 1.5) v.length -= 2;
      if (v.length < 6) return;
      const [cx, cy] = P.centroid(v), cut = P.inset(v.map((c, i) => c - (i % 2 ? cy : cx)), GAP / 2), local = hull(cut.flatMap((c, i) => (i % 2 ? [] : [[c, cut[i + 1]]]))).flat(), [ax, ay] = P.centroid(local);
      if (Math.abs(P.signedArea(local)) < FINE * FINE * 2) return;
      out.push({ x: cx + ax, y: cy + ay, local: local.map((c, i) => c - (i % 2 ? ay : ax)), role, ...more });
    };
    S.disc = (x, y, r, role) => out.push({ x, y, circle: r - GAP / 2, local: P.ngon(20, r - GAP / 2), role });
    S.box = (x0, y0, x1, y1, role) => S.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], role);
    // Ряды: half(v) — полуширина на доле высоты v. Швы идут вразбежку, крайние кирпичи повторяют контур
    S.rows = (half, h, o = {}) => {
      const n = o.n || Math.max(o.min || 1, Math.round(h / C.row)), y = o.y || 0, x = o.x || 0;
      for (let r = 0; r < n; r++) {
        const v0 = r / n, v1 = (r + 1) / n, a = half(v0 + 1e-3), b = half(v1 - 1e-3), m = half((v0 + v1) / 2), y0 = y + h * v0, y1 = y + h * v1, k = o.k ? (typeof o.k === 'function' ? o.k(r, n) : o.k) : Math.max(r && r < n - 1 && a + b > 76 ? 2 : 1, Math.round((a + b) / C.w)), us = [-1], bulge = m > (a + b) / 2 + 1.5;
        if (o.bond !== false && r % 2 && k > 1) for (let j = 0; j < k; j++) us.push((j + 0.5) / k * 2 - 1); else for (let j = 1; j < k; j++) us.push(j / k * 2 - 1);
        us.push(1);
        for (let j = 0; j + 1 < us.length; j++) {
          const p = us[j], q = us[j + 1], last = j + 2 === us.length, role = (o.mark && o.mark(r, j, us.length - 1, n)) || (o.role) || (r === n - 1 && !o.more ? 'low' : r === 0 && !o.y ? 'top' : !j || last ? 'rim' : 'core');
          if (role === 'none') continue;
          const pts = [[x + p * a, y0], [x + q * a, y0]]; if (last && bulge) pts.push([x + m, (y0 + y1) / 2]); pts.push([x + q * b, y1], [x + p * b, y1]); if (!j && bulge) pts.push([x - m, (y0 + y1) / 2]);
          S.poly(pts, role);
        }
      }
    };
    // Кольцо r0…r1 вокруг (x, y) из n долей, между углами from и to
    S.ring = (x, y, r0, r1, n, o = {}) => {
      const from = o.from ?? -Math.PI / 2 + (o.turn || 0), to = o.to ?? from + TAU, d = (to - from) / n;
      for (let i = 0; i < n; i++) { const v = P.sector(r0, r1, from + d * i, from + d * (i + 1), Math.max(2, Math.round(d * r1 / 16))), pts = []; for (let j = 0; j < v.length; j += 2) pts.push([x + v[j], y + v[j + 1]]); S.poly(pts, typeof o.role === 'function' ? o.role(from + d * (i + 0.5), i) : o.role || side(from + d * (i + 0.5))); }
    };
    // Шар: сердцевина r0 и столько колец вокруг, сколько влезет
    S.shell = (x, y, r0, r1, o = {}) => {
      const n = Math.max(1, Math.round((r1 - r0) / (C.row * 1.12)));
      for (let i = 0; i < n; i++) { const a = lerp(r0, r1, i / n), b = lerp(r0, r1, (i + 1) / n), k = Math.max(5, Math.round(TAU * (a + b) / 2 / (C.w * 0.74))); if (!i) S.disc(x, y, core(r0, k), 'heart'); S.ring(x, y, a, b, k, { turn: i * 0.4, role: i < n - 1 ? 'core' : o.role }); }
    };
    // ---- Живое: ни одной ровной линии ----
    // Мягкая клетка: контур со срезанными и ещё раз срезанными углами
    S.blob = (pts, role, more) => {
      if (role === 'none') return null;
      let v = hull(pts); for (let n = 0; n < 2; n++) v = v.flatMap(([x, y], i) => { const [u, w] = v[(i + 1) % v.length]; return [[x * 0.78 + u * 0.22, y * 0.78 + w * 0.22], [x * 0.22 + u * 0.78, y * 0.22 + w * 0.78]]; });
      if (v.length > 26) v = v.filter((_, i) => i % 2); // хватит и стольких вершин
      const n = out.length; S.poly(v, role, { soft: true, ...more }); return out.length > n ? out[n] : null;
    };
    // Контур: at(a) — радиус под углом a. Вокруг середины (x, y)
    S.oval = (x, y, rx, ry, g, bump = 0.07) => { const p = [g() * TAU, g() * TAU], b = [bump * (0.5 + g()), bump * 0.7 * g()]; return a => { const r = 1 + b[0] * Math.sin(2 * a + p[0]) + b[1] * Math.sin(3 * a + p[1]); return [x + rx * r * Math.cos(a), y + ry * r * Math.sin(a)]; }; };
    S.sac = (x, y, rx, ry, g, role = 'sac', more) => S.blob(around(S.oval(x, y, rx, ry, g, 0.06), 12), role, more);
    // Разрезать выпуклый контур на n неровных клеток: где ближе к какому зерну (зёрна расталкиваем, чтобы клетки вышли похожего размера)
    S.cells = (f, n, g, role) => {
      const edge = hull(around(f, 30)), xs = edge.map(p => p[0]), ys = edge.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), o = Math.sign(area(edge));
      const inside = (x, y) => edge.every(([a, b], i) => { const [c, d] = edge[(i + 1) % edge.length]; return ((c - a) * (y - b) - (d - b) * (x - a)) * o >= 0; });
      let seeds = []; for (let i = 0; seeds.length < n && i < 900; i++) { const x = lerp(x0, x1, g()), y = lerp(y0, y1, g()); if (inside(x, y)) seeds.push([x, y]); }
      const cell = i => { let v = edge; for (const [j, q] of seeds.entries()) if (j !== i) { const p = seeds[i], nx = q[0] - p[0], ny = q[1] - p[1], c = (nx * (p[0] + q[0]) + ny * (p[1] + q[1])) / 2; v = clip(v, nx, ny, c); } return v; };
      for (let k = 0; k < 3; k++) seeds = seeds.map((_, i) => { const v = cell(i); return v.length > 2 ? P.centroid(v.flat()) : seeds[i]; });
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mid = seeds.map(([x, y], i) => [Math.hypot((x - cx) / (x1 - x0), (y - cy) / (y1 - y0)), i]).sort((a, b) => a[0] - b[0])[0][1];
      seeds.forEach(([x, y], i) => { const v = (y - y0) / (y1 - y0), e = Math.hypot((x - cx) / (x1 - x0), (y - cy) / (y1 - y0)); S.blob(cell(i), typeof role === 'function' ? role(i === mid, v, x) : role || (v > 0.74 ? 'low' : v < 0.24 ? 'top' : e > 0.27 ? 'rim' : 'core')); });
    };
    // Кольцо из n неровных ломтей между контурами in (внутри) и out (снаружи)
    S.collar = (inner, outer, n, g, role) => {
      const w = Array.from({ length: n }, () => 0.75 + 0.5 * g()), sum = w.reduce((a, b) => a + b, 0); let a = g() * TAU;
      w.forEach((q, i) => { const d = q / sum * TAU, b = a + d, k = 1 / Math.cos(d / 2), c = inner(a + d / 2), mx = c[0], my = c[1], pts = [0, 0.25, 0.5, 0.75, 1].map(u => outer(a + d * u)); const [ax, ay] = inner(a), [bx, by] = inner(b), nx = (ax + bx) / 2, ny = (ay + by) / 2, sx = (mx - nx) * (k > 1 ? 1 : 0), sy = my - ny; pts.push([bx + sx, by + sy], [ax + sx, ay + sy]); S.blob(pts, typeof role === 'function' ? role(a + d / 2, i) : role || side(a + d / 2)); a = b; });
    };
    S.flip = f => { const n = out.length; f(); for (let i = n, e = out.length; i < e; i++) { const s = out[i]; out.push({ ...s, x: -s.x, local: P.mirrorX(s.local) }); } }; // то же и зеркально
    return S;
  }

  // ---------- Вещи ----------
  // lugs — за что подвешена: доли полуширины; один крюк — висит на одном. guns — где под ней пушки, в тех
  // же долях (обычно одна посередине); bare — пушку не повесить
  const TWO = [-0.58, 0.58], ONE = [0];
  const middle = from => { let done = false; return (r, j, k) => { if (!done && r >= from && k % 2 && k > 2 && j === k >> 1) { done = true; return 'heart'; } return null; }; }; // сердцевина — ровно посередине: в первом ряду, где кирпичей нечётное число
  const THINGS = {
    crate: { lugs: [-0.74, 0.74], cut: (S, z, g) => { const w = (78 + 26 * g()) * z, h = (110 + 24 * g()) * z; S.rows(() => w, h); } },
    barrel: { lugs: TWO, cut: (S, z, g) => { const w = (84 + 12 * g()) * z, h = (150 + 20 * g()) * z; S.rows(v => w * (0.74 + 0.26 * Math.sin(Math.PI * v)), h, { min: 3 }); } },
    // сундук: горбатая крышка, под ней замок
    chest: { lugs: TWO, cut: (S, z) => { const w = 102 * z, lid = 52 * z, h = 88 * z, k = Math.max(1, Math.round(lid / S.C.row)); S.rows(v => w * Math.sqrt(1 - (1 - v) ** 2 * 0.72), lid, { n: k, more: true });
      const n = Math.max(2, Math.round(h / S.C.row)); S.rows(() => w * 0.97, h, { y: lid, n, k: r => { const c = Math.max(2, Math.round(2 * w / S.C.w)); return r ? c : c | 1; }, bond: false, mark: (r, j, c) => (!r && j === c >> 1 ? 'mark' : null) }); } },
    vase: { lugs: [-0.36, 0.36], cut: (S, z, g) => { const w = (70 + 10 * g()) * z, h = (168 + 24 * g()) * z, f = curve([[0, 0.6], [0.1, 0.56], [0.22, 0.34], [0.5, 1], [0.64, 0.96], [0.9, 0.42], [1, 0.58]]); S.rows(v => w * f(v), h, { min: 4 }); } },
    bomb: { lugs: ONE, cut: (S, z) => { const r = 78 * z, y = r + 16 * z; S.poly([[-20 * z, 0], [20 * z, 0], [27 * z, 21 * z], [-27 * z, 21 * z]], 'mark'); S.shell(0, y + 3 * z, r * 0.36, r); } },
    // морская мина: шар в рогах
    mine: { lugs: TWO, cut: (S, z) => { const r = 62 * z, y = r + 19 * z, n = S.fine || z > 1.3 ? 10 : 8; S.shell(0, y, r * 0.38, r); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU + Math.PI / 2; S.disc((r + 9 * z) * Math.cos(a), y + (r + 9 * z) * Math.sin(a), 11 * Math.sqrt(z), 'mark'); } } },
    torpedo: { lugs: [-0.5, 0.42], cut: (S, z, g, d) => { const r = 44 * z, x0 = -74 * z, x1 = 66 * z, y = r + 22 * z, n = S.out.length, k = Math.max(2, Math.round((x1 - x0) / S.C.w));
      for (let j = 0; j < 2; j++) for (let i = 0; i < k; i++) S.box(lerp(x0, x1, i / k), y - r + j * r, lerp(x0, x1, (i + 1) / k), y + j * r, j ? 'low' : 'top');
      S.ring(x1, y, 0, r, 3, { from: -Math.PI / 2, to: Math.PI / 2, role: (a, i) => (i === 1 ? 'heart' : 'mark') });
      S.poly([[x0, y - r], [x0, y + r], [x0 - 30 * z, y + r * 0.42], [x0 - 30 * z, y - r * 0.42]], 'rim');
      for (const s of [-1, 1]) S.poly([[x0 - 6 * z, y + s * r * 0.94], [x0 - 30 * z, y + s * r * 0.5], [x0 - 50 * z, y + s * (r + 20 * z)], [x0 - 26 * z, y + s * (r + 20 * z)]], 'mark');
      if (d < 0) for (let i = n; i < S.out.length; i++) { const s = S.out[i]; s.x = -s.x; s.local = P.mirrorX(s.local); } } },
    shield: { lugs: [-0.68, 0.68], cut: (S, z, g) => { const w = (84 + 12 * g()) * z, h = (160 + 24 * g()) * z; S.rows(v => w * (v < 0.38 ? 1 : 1 - ((v - 0.38) / 0.62) ** 1.9) + 4, h, { min: 3, mark: middle(1) }); } },
    // шлем: купол, тёмная прорезь для глаз, забрало клином
    helm: { lugs: [-0.5, 0.5], cut: (S, z) => { const w = 80 * z, a = 84 * z, e = 24 * z, h = 78 * z; S.rows(v => w * Math.sqrt(1 - (1 - v) ** 2 * 0.88), a, { more: true }); S.rows(() => w, e, { y: a, n: 1, k: 4, mark: (r, j) => (j % 3 ? 'eye' : 'rim') }); S.rows(v => w * lerp(1, 0.5, v ** 1.4), h, { y: a + e, k: 2, bond: false, mark: (r, j, k, n) => (r === n - 1 ? 'low' : 'rim') }); S.poly([[0, -30 * z], [26 * z, -18 * z], [15 * z, 0], [-15 * z, 0], [-26 * z, -18 * z]], 'mark'); } },
    gear: { lugs: [-0.4, 0.4], cut: (S, z) => { const r = 64 * z, y = r + 22 * z, n = S.fine || z > 1.3 ? 10 : 8; S.shell(0, y, r * 0.34, r); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU - Math.PI / 2, c = Math.PI / n * 0.62, e = c * 0.7, R = r + 22 * z, at = (b, q) => [q * Math.cos(a + b), y + q * Math.sin(a + b)]; S.poly([at(-c, r), at(-e, R), at(e, R), at(c, r)], side(a)); } } },
    anchor: { bare: true, lugs: ONE, cut: (S, z) => {
      const y = 112 * z, a = 62 * z, b = 96 * z, w = 13 * z; S.disc(0, 17 * z, 17 * z, 'heart');
      const k = Math.max(3, Math.round(144 * z / S.C.w) | 1); for (let i = 0; i < k; i++) S.box(lerp(-72, 72, i / k) * z, 36 * z, lerp(-72, 72, (i + 1) / k) * z, 62 * z, i === k >> 1 ? 'mark' : 'top');
      const m = Math.max(4, Math.round(Math.PI * 0.8 * (a + b) / 2 / (S.C.w * 0.8))) & ~1, low = y + a - w * Math.tan(Math.PI * 0.4 / m), n = Math.max(2, Math.round((low - 62 * z) / (S.C.row * 1.25))); for (let i = 0; i < n; i++) S.box(-w, lerp(62 * z, low, i / n), w, lerp(62 * z, low, (i + 1) / n), 'core');
      S.ring(0, y, a, b, m, { from: Math.PI * 0.1, to: Math.PI * 0.9, role: () => 'low' });
      S.flip(() => S.poly([[45 * z, y + 13 * z], [90 * z, y - 32 * z], [106 * z, y + 33 * z]], 'mark')); } },
    // ---- Органы живого корабля (flesh.js) ----
    // кокон: мешок с жижей в мясистой оболочке
    cocoon: { lugs: [-0.3, 0.34], cut: (S, z, g) => { const x = 66 * z, y = 100 * z, o = S.oval(0, y, x, y, g, 0.05), i = S.oval(0, y * 1.06, x * 0.5, y * 0.5, g, 0.04); S.sac(0, y * 1.06, x * 0.46, y * 0.46, g); S.collar(i, o, S.fine ? 9 : 7, g); } },
    // пасть: губы, клыки внутрь, язык
    maw: { lugs: TWO, cut: (S, z, g) => { const r = 80 * z, q = 50 * z, n = Math.max(5, Math.round(TAU * q / 40)), f = g() * TAU; S.collar(S.oval(0, r, q, q, g, 0.02), S.oval(0, r, r * 1.08, r * 0.96, g, 0.06), S.fine ? 9 : 7, g); S.sac(0, r, 16 * z, 14 * z, g, 'heart');
      for (let i = 0; i < n; i++) { const a = f + i / n * TAU, e = Math.PI / n * 0.74, l = Math.max(22, (i % 2 ? 27 : 22) * z), at = (b, p) => [p * Math.cos(a + b), r + p * Math.sin(a + b)]; S.poly([at(-e, q - 2), at(0, q), at(e, q - 2), at(0.05, q - l), at(-0.05, q - l)], 'tooth'); } } },
    // глаз: веки и яблоко, которое следит за мячом
    eye: { lugs: TWO, cut: (S, z, g) => { const r = 74 * z, q = 42 * z; S.sac(0, r, q * 0.93, q * 0.93, g, 'eye'); S.collar(S.oval(0, r, q, q, g, 0.01), S.oval(0, r, r * 1.16, r * 0.94, g, 0.07), S.fine ? 9 : 6, g); } },
    // мозг: два полушария и ствол
    // цельный купол с бороздой посередине, внутри несколько нервных узлов; снизу — позвонки ствола, уходят вбок
    brain: { lugs: [-0.42, 0.42], cut: (S, z, g, d) => { const w = 98 * z, h = 62 * z, n = Math.max(8, Math.round(3.14 * w * h / (S.C.w * S.C.row * 0.92))), lobe = 0.03 * g(); let knots = 2; S.cells(a => { const c = Math.cos(a), s = Math.sin(a), dent = Math.exp(-((c / 0.20) ** 2)) * (s < 0 ? 0.16 : 0.10); return [w * c * (1 + lobe * Math.sin(5 * a)), h + h * s * (1 - dent) * (1 + 0.05 * Math.sin(4 * a + 1))]; }, n, g, (mid, v) => (mid || (v > 0.25 && v < 0.75 && g() < 0.4 && knots-- > 0) ? 'heart' : v > 0.7 ? 'low' : v < 0.3 ? 'top' : 'core'));
      for (const [x, y, r] of [[4, 131, 21], [16, 158, 18], [34, 181, 15]]) S.sac(x * z * d, y * z, r * z, r * 0.72 * z, g, 'pipe'); } },
    // желудок: прозрачный мешок, под ним кишка
    stomach: { lugs: [-0.34, 0.3], cut: (S, z, g, d) => { const rx = 62 * z, ry = 46 * z, y = ry + 30 * z, n = S.fine || z > 1.3 ? 7 : 5; S.sac(0, y, rx * 0.95, ry * 0.95, g); for (const u of [-1, 1]) S.sac(u * 27 * z * (1 + 0.2 * g()), 15 * z, 19 * z, 16 * z, g, 'top'); S.collar(S.oval(0, y, rx, ry, g, 0), S.oval(0, y, rx + 34 * z, ry + 32 * z, g, 0.02), n * 2, g, a => (Math.sin(a + 0.25 * d) > -0.18 ? (Math.sin(a) > 0.6 ? 'low' : 'rim') : 'none')); } },
    // большой желудок: сверху пищевод, снизу сбоку — выпуклость, где выход; в середине — мешок с желчью
    belly: { lugs: [-0.46, 0.40], cut: (S, z, g, d) => { const rx = 88 * z, ry = 62 * z, y = ry + 62 * z, way = d > 0 ? 0.95 : Math.PI - 0.95; S.sac(0, y, rx * 0.88, ry * 0.88, g); for (const [x, v, r, q] of [[-35, 15, 19, 14], [0, 12, 14, 12], [33, 15, 17, 14]]) S.sac(x * z * d, v * z, r * z, q * z, g, 'top');
      const out = S.oval(0, y, rx + 38 * z, ry + 30 * z, g, 0.02); S.collar(S.oval(0, y, rx, ry, g, 0), a => { const [x, v] = out(a), e = 1 + 0.22 * Math.max(0, Math.cos(a - way)) ** 6; return [x * e, y + (v - y) * e]; }, 11, g); } },
    // лёгкие: хрящевая трахея сверху, две доли — узкие сверху, широкие снизу, — между ними развилка
    lungs: { bare: true, lugs: [-0.34, 0.34], cut: (S, z, g) => { const w = 50 * z, h = 84 * z, y = h + 46 * z, x = w + 17 * z, n = Math.max(5, Math.round(3.14 * w * h / (S.C.w * S.C.row * 0.86)));
      for (let i = 0; i < 3; i++) S.sac(0, (14 + 27 * i) * z, (34 - 3.5 * i) * z, 13 * z, g, 'pipe'); for (const d of [-1, 1]) { S.sac(d * 21 * z, 97 * z, 17 * z, 15 * z, g, 'pipe');
        S.cells(a => { const c = Math.cos(a), s = Math.sin(a), out = c * d, v = (s + 1) / 2, wide = w * (0.56 + 0.84 * v ** 0.8); return [d * (x - 6 * z + 14 * z * v + out * wide * (out > 0 ? 1.10 : 0.62)), y + h * s * (s > 0 ? 1 - 0.13 * (1 - out) : 1) * (1 + 0.03 * Math.sin(3 * a + d))]; }, n, g, (mid, v) => (mid ? 'heart' : v > 0.8 ? 'low' : v < 0.2 ? 'top' : 'core')); } } },
    // кладка: яйца разной величины, слепленные слизью
    clutch: { lugs: ONE, cut: (S, z, g) => {
      const n = S.fine || z > 1.3 ? 8 : 6, e = Array.from({ length: n }, (_, i) => ({ r: (i ? 24 + 15 * g() : 38) * z * (S.fine ? 0.9 : 1), x: (g() - 0.5) * 60 * z, y: (i ? 40 + 110 * g() : 20) * z }));
      for (let k = 0; k < 160; k++) { for (const a of e) { a.x *= 0.985; a.y += (62 * z - a.y) * 0.012; } for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const a = e[i], b = e[j], dx = a.x - b.x, dy = a.y - b.y, l = Math.hypot(dx, dy) || 1, o = a.r + b.r + 1 - l; if (o > 0) { a.x += dx / l * o / 2; a.y += dy / l * o / 2; b.x -= dx / l * o / 2; b.y -= dy / l * o / 2; } } }
      for (const [i, q] of e.entries()) S.blob(around(S.oval(q.x, q.y, q.r * 0.97, q.r * 0.97, g, 0.03), 12), i % 3 === 2 ? 'core' : 'egg'); } },
    // сердце: бьётся; сверху обрубки сосудов
    heart: { lugs: [-0.3, 0.26], cut: (S, z, g) => { const w = 86 * z, h = 92 * z, y = h + 24 * z, n = Math.round(3.14 * w * h / (S.C.w * S.C.row * 1.05)), f = a => { const c = Math.cos(a), s = Math.sin(a), k = s > 0 ? 1 - 0.32 * s * Math.abs(c) ** 0.6 : 1; return [w * c * k - 16 * z * Math.max(0, s) ** 2, y + h * s]; };
      S.cells(f, Math.max(7, n), g, (mid, v) => (mid ? 'heart' : v > 0.76 ? 'low' : v < 0.22 ? 'top' : g() < 0.16 ? 'sac' : 'core')); for (const [x, r] of [[-34, 19], [4, 23], [40, 17]]) S.sac(x * z, y - h * Math.sqrt(1 - (x * z / w) ** 2) - r * 0.86 * z, r * z, r * 0.95 * z, g, 'mark'); } },
    bell: { bare: true, lugs: ONE, cut: (S, z) => { const w = 92 * z, h = 140 * z, f = curve([[0, 0.2], [0.24, 0.56], [0.7, 0.68], [1, 1]]); S.rows(v => w * f(v), h, { min: 3 }); S.disc(0, h + 15.5 * z, 16 * z, 'heart'); } },
    skull: { lugs: TWO, cut: (S, z) => {
      const w = 92 * z, top = 88 * z, eye = 50 * z, r = 25 * z, x = 42 * z, y = top + eye / 2; S.rows(v => w * Math.sqrt(1 - (1 - v) ** 2 * 0.9), top, { more: true });
      S.flip(() => { S.disc(x, y, r, 'eye'); S.poly([[x + r - 1, top], [w, top], [w * 0.9, top + eye], [x + r - 4 * z, top + eye]], 'rim'); });
      S.poly([[-9 * z, top], [9 * z, top], [16 * z, top + eye], [-16 * z, top + eye]], 'core');
      const k = S.fine || z > 1.3 ? 6 : 4; S.rows(v => w * lerp(0.72, 0.6, v), 24 * z, { y: top + eye, n: 1, k: 3, role: 'rim' }); S.rows(() => w * 0.58, 30 * z, { y: top + eye + 24 * z, n: 1, k, role: 'tooth' }); } },
    lantern: { bare: true, lugs: ONE, cut: (S, z) => { const w = 50 * z; S.poly([[-16 * z, 0], [16 * z, 0], [w, 26 * z], [-w, 26 * z]], 'mark'); S.rows(v => w * (0.86 + 0.12 * Math.sin(Math.PI * v)), 88 * z, { y: 26 * z, n: Math.max(2, Math.round(88 * z / S.C.row / 1.1)), k: S.fine ? 3 : 2, bond: false, role: 'core' }); S.poly([[-w * 0.95, 114 * z], [w * 0.95, 114 * z], [w * 0.6, 136 * z], [-w * 0.6, 136 * z]], 'mark'); } },
    wheel: { bare: true, lugs: [-0.46, 0.46], cut: (S, z) => { const r = 78 * z, y = r + 26 * z, n = 8; S.disc(0, y, 24 * z, 'heart'); S.ring(0, y, r * 0.66, r, S.fine || z > 1.3 ? 12 : 8, { turn: Math.PI / 8 });
      for (let i = 0; i < n; i++) { const a = i / n * TAU + Math.PI / 8, c = Math.cos(a), s = Math.sin(a), bar = (p, q, w, role) => S.poly([[c * p - s * w, y + s * p + c * w], [c * q - s * w, y + s * q + c * w], [c * q + s * w, y + s * q - c * w], [c * p + s * w, y + s * p - c * w]], role); if (i % 2) bar(24 * z, r * 0.66, 9 * z, 'core'); bar(r, r + 25 * z, 9 * z, 'mark'); } } },
    gem: { lugs: [-0.42, 0.42], cut: (S, z, g) => { const w = (84 + 10 * g()) * z, h = 92 * z, k = S.fine || z > 1.3 ? 5 : 3; S.rows(v => w * lerp(0.56, 1, v), 40 * z, { n: 1, k, role: 'top' }); S.rows(v => w * (1 - v) + 2, h, { y: 40 * z, n: Math.max(1, Math.round(h / S.C.row / 1.5)), k, bond: false, mark: (r, j) => (j === k >> 1 ? 'heart' : 'core') }); } },
    // люстра: чаша, стеклянный шатёр, латунный обод и корзина хрусталя
    lustre: { guns: [-0.5, 0.5], lugs: ONE, cut: (S, z) => { const w = 104 * z, k = S.fine || z > 1.3 ? 6 : 4; S.poly([[-26 * z, 0], [26 * z, 0], [17 * z, 20 * z], [-17 * z, 20 * z]], 'mark'); S.rows(v => w * lerp(0.17, 0.94, v ** 1.25), 58 * z, { y: 20 * z, n: z > 1.3 ? 2 : 1, k, bond: false, role: 'core' });
      S.rows(() => w, 24 * z, { y: 78 * z, n: 1, k: k + 1, role: 'mark' }); S.rows(v => w * 0.86 * Math.sqrt(1 - v * v * 0.94), 76 * z, { y: 102 * z, n: Math.max(2, Math.round(76 * z / S.C.row)), k: (r, n) => k - (r > n / 2 ? 2 : 0) - (r ? 0 : 1), bond: false, mark: (r, j, c, n) => (r === n - 1 ? 'low' : 'core') }); S.disc(0, 189 * z, 13 * z, 'heart'); } },
    hourglass: { lugs: [-0.6, 0.6], cut: (S, z) => { const w = 74 * z, h = 150 * z, c = 22 * z; S.rows(() => w * 1.12, c, { n: 1, k: 3, role: 'mark' }); S.rows(curve([[0, w * 0.94], [0.5, w * 0.2], [1, w * 0.94]]), h, { y: c, n: 2 * Math.max(1, Math.round(h / 2 / S.C.row)), mark: (r, j, k, n) => (r >= n / 2 && r > n - 2 ? 'heart' : 'core') }); S.rows(() => w * 1.12, c, { y: c + h, n: 1, k: 3, role: 'mark' }); } },
    moon: { bare: true, lugs: ONE, cut: (S, z, g, d) => { const r = 84 * z, q = 64 * z, sx = 30 * z * d, n = S.fine ? 9 : 7, th = 0.76, hit = a => { const b = -(Math.cos(a) * sx), c = sx * sx - q * q, e = b * b - c; return e > 0 ? Math.max(0, -b + Math.sqrt(e)) : 0; };
      const mid = d > 0 ? Math.PI : 0, from = mid - Math.PI * th, to = mid + Math.PI * th; for (let i = 0; i < n; i++) { const a = lerp(from, to, i / n), b = lerp(from, to, (i + 1) / n), at = (t, p) => [p * Math.cos(t), r + p * Math.sin(t)], tip = t => Math.min(r - 9 * z, hit(t)); S.poly([at(a, tip(a)), at(a, r), at((a * 2 + b) / 3, r), at((a + 2 * b) / 3, r), at(b, r), at(b, tip(b))], i === n >> 1 ? 'heart' : 'rim'); } } },
    star: { bare: true, lugs: ONE, cut: (S, z) => { const r = 92 * z, q = r * 0.46, c = r * 0.24; S.disc(0, r, c, 'heart'); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - Math.PI / 2, at = (b, p) => [p * Math.cos(a + b), r + p * Math.sin(a + b)], e = Math.PI / 5; if (S.fine) { S.poly([at(0, r), at(0.24, r * 0.68), at(-0.24, r * 0.68)], 'mark'); S.poly([at(-0.24, r * 0.68), at(0.24, r * 0.68), at(e, q), at(e * 0.7, c), at(-e * 0.7, c), at(-e, q)], side(a)); } else S.poly([at(0, r), at(e, q), at(e * 0.8, c), at(-e * 0.8, c), at(-e, q)], side(a)); } } },
    clock: { lugs: ONE, cut: (S, z) => { const r = 96 * z, y = r + 18 * z; S.poly([[-15 * z, 0], [15 * z, 0], [21 * z, 20 * z], [-21 * z, 20 * z]], 'mark'); S.disc(0, y, core(r * 0.24, S.fine ? 8 : 6), 'heart'); S.ring(0, y, r * 0.24, r * 0.7, S.fine ? 8 : 6, { role: 'core' }); S.ring(0, y, r * 0.7, r, 12, { turn: Math.PI / 12, role: (a, i) => (i % 3 === 2 ? 'mark' : side(a)) }); } },
  };

  // Выпуклая оболочка точек [x, y] — по ней вещи чувствуют друг друга (pods.js)
  function hull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = list => { const h = []; for (const q of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
    return half(p).concat(half(p.reverse()));
  }
  // Верхний (dir −1) или нижний (dir 1) край вещи на вертикали x
  function edge(list, x, dir) {
    let best = null;
    for (const s of list) {
      const v = s.local;
      for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) { const x0 = s.x + v[j], x1 = s.x + v[i]; if ((x0 <= x) === (x1 <= x)) continue; const y = s.y + lerp(v[j + 1], v[i + 1], (x - x0) / (x1 - x0)); if (best === null || (y - best) * dir > 0) best = y; }
    }
    return best;
  }
  // Где на вертикали x край вещи; шов между кирпичами — не край
  const near = (list, x, dir) => { let best = null; for (const d of [0, -7, 7, -3, 3]) { const y = edge(list, x + d, dir); if (y !== null && (best === null || (y - best) * dir > 0)) best = y; } return best; };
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
  // Мягкое — кругом неровное, и клетки могут задеть друг друга: ту, что меньше, чуть отодвигаем
  function spread(list) {
    const soft = list.filter(s => s.soft), at = s => { const o = []; for (let i = 0; i < s.local.length; i += 2) o.push([s.x + s.local[i], s.y + s.local[i + 1]]); return o; }, size = s => Math.abs(P.signedArea(s.local));
    for (let n = 0, moved = true; moved && n < 40; n++) {
      moved = false;
      for (let i = 0; i < soft.length; i++) for (let j = 0; j < i; j++) { const a = soft[i], b = soft[j], dx = a.x - b.x, dy = a.y - b.y, l = Math.hypot(dx, dy) || 1, g = 1.5 - apart(at(a), at(b)); if (g > 0.05) { const s = size(a) < size(b) ? a : b, k = (s === a ? 1 : -1) * (g + 0.2) / l; s.x += dx * k; s.y += dy * k; moved = true; } }
    }
  }
  // Вещь name размером z: кирпичи вокруг своей середины, размах, оболочка и точки подвеса
  function make(name, C, z, rng) {
    const T = THINGS[name], S = cutter(C); T.cut(S, z, rng, rng() < 0.5 ? -1 : 1); spread(S.out);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const pts = [];
    for (const s of S.out) for (let i = 0; i < s.local.length; i += 2) { const x = s.x + s.local[i], y = s.y + s.local[i + 1]; pts.push([x, y]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const mx = (x0 + x1) / 2; for (const s of S.out) { s.x -= mx; s.y -= y0; } for (const p of pts) { p[0] -= mx; p[1] -= y0; }
    const w = x1 - x0, h = y1 - y0, lugs = T.lugs.map(u => { let x = u * w / 2, y = near(S.out, x, -1); for (let i = 1; y === null && i < 40; i++) y = near(S.out, x += x > 0 ? -2 : 2, -1); return [x, y ?? 0]; });
    return { name, bricks: S.out, w, h, hull: hull(pts), lugs, edge: (x, dir) => near(S.out, x, dir) };
  }
  AK.Holds = { THINGS, NAMES: Object.keys(THINGS), make, hull, edge, apart, GAP };
})(window.AK);
