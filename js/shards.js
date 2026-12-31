'use strict';
// Осколки: как раскалывается кирпич. Раскол — это разрез кирпича на куски без зазоров и наложений, так что из
// осколков складывается он сам: у каждого свой участок того же камня, та же фаска на родном краю и излом там,
// где кусок оторвался от соседа. Излом у соседей общий — рваная линия, по которой они точно стыкуются.
// Раскол у кирпича один (k.frac): прочный трескается по его линиям с первого удара (k.cracks) и по ним же потом
// разваливается. Здесь только геометрия в координатах кирпича; летают осколки в game.js, рисует их draw.js.
(function (AK) {
  const { U, P } = AK;
  const S = {};
  const PIECE = 250;               // px²: примерная площадь куска
  const MIN = 4, MAX = 8;          // кусков на кирпич
  const JAG = 2, JAG_STEP = 4.2;   // px: размах зазубрин излома и расстояние между ними
  const RIM = 2.3;                 // px: ширина скола вдоль излома
  // Своя случайность: сколько чисел ушло на осколки, на игру не влияет
  const rng = S.rng = U.rng((Math.random() * 1e9) | 0);
  // Стекло и кристалл колются ровными клиньями, остальное — неровными кусками
  const CLEAR = { glass: 1, crystal: 1 };

  // ---------- Многоугольники ----------
  // Выпуклый кусок — список вершин {x, y, t}; t — что за сторона начинается в вершине: t ≥ 0 — ребро кирпича
  // с этим номером, t < 0 — излом, за которым кусок −t − 1.
  // Часть куска, где nx·x + ny·y ≤ c; новая сторона получает метку tag
  function clip(v, nx, ny, c, tag) {
    const out = [], n = v.length;
    for (let i = 0; i < n; i++) {
      const a = v[i], b = v[(i + 1) % n], da = a.x * nx + a.y * ny - c, db = b.x * nx + b.y * ny - c;
      if (da <= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const f = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, t: da < 0 ? tag : a.t });
      } else if (da === 0 && db > 0) out[out.length - 1] = { x: a.x, y: a.y, t: tag };
    }
    return out.filter((a, i) => { const b = out[(i + 1) % out.length]; return Math.hypot(a.x - b.x, a.y - b.y) > 0.02; });
  }
  const flat = v => { const o = []; for (const p of v) o.push(p.x, p.y); return o; };
  const bodyOf = local => { const v = []; for (let i = 0; i < local.length; i += 2) v.push({ x: local[i], y: local[i + 1], t: i / 2 }); return v; };
  // Прямые рёбер многоугольника: внешняя нормаль (nx, ny) и c, так что внутри nx·x + ny·y ≤ c
  function planes(local) {
    const n = local.length / 2, o = Math.sign(P.signedArea(local)) || 1, out = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ex = local[j * 2] - local[i * 2], ey = local[j * 2 + 1] - local[i * 2 + 1], l = Math.hypot(ex, ey) || 1;
      const nx = (o * ey) / l, ny = (-o * ex) / l;
      out.push({ nx, ny, c: nx * local[i * 2] + ny * local[i * 2 + 1] });
    }
    return out;
  }
  // Глубина точки под ближайшим ребром (меньше нуля — снаружи) и номер этого ребра
  function nearest(pl, x, y) {
    let d = Infinity, i = 0;
    for (let q = 0; q < pl.length; q++) { const s = pl[q].c - pl[q].nx * x - pl[q].ny * y; if (s < d) { d = s; i = q; } }
    return { d, i };
  }

  // ---------- Излом ----------
  // Рваная линия от a до b. Куски рисуются веером из своих центров, поэтому из обоих центров (ca, cb) линия должна
  // быть видна целиком, без складок; если размах велик для этого — он уменьшается.
  function jagged(a, b, ca, cb) {
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy), n = Math.round(l / JAG_STEP);
    if (n < 2) return [a.x, a.y, b.x, b.y];
    const u = [], h = [];
    for (let i = 1; i < n; i++) { u.push((i + rng.range(-0.3, 0.3)) / n); h.push(rng.range(-1, 1)); }
    const fair = (pts, c) => {
      const side = Math.sign((a.x - c.x) * (b.y - c.y) - (a.y - c.y) * (b.x - c.x));
      for (let i = 0; i + 3 < pts.length; i += 2) {
        if (side * ((pts[i] - c.x) * (pts[i + 3] - c.y) - (pts[i + 1] - c.y) * (pts[i + 2] - c.x)) < 0.5) return false;
      }
      return true;
    };
    for (let amp = Math.min(JAG, l * 0.14); amp > 0.2; amp *= 0.6) {
      const pts = [a.x, a.y];
      for (let i = 0; i < u.length; i++) pts.push(a.x + dx * u[i] - (dy / l) * h[i] * amp, a.y + dy * u[i] + (dx / l) * h[i] * amp);
      pts.push(b.x, b.y);
      if (fair(pts, ca) && fair(pts, cb)) return pts;
    }
    return [a.x, a.y, b.x, b.y];
  }
  const reversed = pts => { const o = []; for (let i = pts.length - 2; i >= 0; i -= 2) o.push(pts[i], pts[i + 1]); return o; };

  // ---------- Камень ----------
  // Куски — ячейки Вороного вокруг случайных зёрен. У места удара зёрна гуще, и куски там мельче; первые два
  // сидят по сторонам от него, так что трещина начинается ровно там, куда попали.
  function stone(body, pl, n, hx, hy) {
    const box = body.reduce((q, p) => [Math.min(q[0], p.x), Math.min(q[1], p.y), Math.max(q[2], p.x), Math.max(q[3], p.y)], [0, 0, 0, 0]);
    const rad = Math.max(...body.map(p => Math.hypot(p.x, p.y))), seeds = [];
    const near = nearest(pl, hx, hy), e = pl[near.i];
    if (near.d < 8) {
      const bx = hx + e.nx * (near.d - 6), by = hy + e.ny * (near.d - 6), w = rng.range(4.5, 8);
      const pair = [-1, 1].map(s => ({ x: bx - e.ny * w * s, y: by + e.nx * w * s }));
      if (pair.every(p => nearest(pl, p.x, p.y).d > 2)) seeds.push(...pair);
    }
    while (seeds.length < n) {
      let best = null, bs = -1;
      for (let q = 0; q < 60 && (q < 16 || !best); q++) {
        const x = rng.range(box[0], box[2]), y = rng.range(box[1], box[3]), d = nearest(pl, x, y).d;
        if (d <= 1) continue;
        let m = 1.8 * d;
        for (const s of seeds) m = Math.min(m, Math.hypot(s.x - x, s.y - y));
        m /= 0.6 + 0.6 * Math.hypot(x - hx, y - hy) / rad;
        if (m > bs) { bs = m; best = { x, y }; }
      }
      if (!best) break;
      seeds.push(best);
    }
    const cells = seeds.map((s, i) => {
      let v = body;
      seeds.forEach((q, j) => {
        if (j === i || v.length < 3) return;
        const nx = q.x - s.x, ny = q.y - s.y;
        v = clip(v, nx, ny, ((q.x + s.x) * nx + (q.y + s.y) * ny) / 2, -j - 1);
      });
      return v;
    });
    const mid = cells.map(v => { if (v.length < 3) return null; const [x, y] = P.centroid(flat(v)); return { x, y }; });
    const lines = new Map(), cuts = [];
    const pieces = [];
    cells.forEach((v, i) => {
      if (!mid[i]) return;
      const edge = [];
      v.forEach((a, q) => {
        if (a.t >= 0) { edge.push({ x: a.x, y: a.y, t: a.t }); return; }
        const b = v[(q + 1) % v.length], j = -a.t - 1, key = Math.min(i, j) * 64 + Math.max(i, j);
        let line = lines.get(key);
        if (!line) {
          line = { from: i, pts: mid[j] ? jagged(a, b, mid[i], mid[j]) : [a.x, a.y, b.x, b.y] };
          lines.set(key, line); cuts.push(line.pts);
        }
        const pts = line.from === i ? line.pts : reversed(line.pts);
        for (let p = 0; p + 2 < pts.length; p += 2) edge.push({ x: pts[p], y: pts[p + 1], t: -1 });
      });
      pieces.push({ x: mid[i].x, y: mid[i].y, v: edge });
    });
    return { pieces, cuts };
  }

  // ---------- Стекло и кристалл ----------
  // Прямые трещины расходятся лучами из одной точки: у стекла — ближе к удару, у кристалла — у середины, вдоль
  // граней; длинные клинья ещё и ломаются поперёк.
  function clear(body, n, hx, hy, core) {
    const k = core ? 0.15 : 0.6, px = hx * k, py = hy * k, cuts = [];
    const split = (v, x, y, a) => {
      const nx = -Math.sin(a), ny = Math.cos(a), c = x * nx + y * ny;
      const A = clip(v, nx, ny, c, -1), B = clip(v, -nx, -ny, -c, -1);
      if (A.length < 3 || B.length < 3) return [v];
      const on = p => Math.abs(p.x * nx + p.y * ny - c) < 0.01;
      const i = A.findIndex((p, q) => on(p) && on(A[(q + 1) % A.length]));
      if (i >= 0) { const p = A[i], q = A[(i + 1) % A.length]; cuts.push([p.x, p.y, q.x, q.y]); }
      return [A, B];
    };
    const a0 = rng.range(0, Math.PI), rays = n > 4 ? [1 / 3, 2 / 3] : [0.5];
    let cells = [];
    for (const half of split(body, px, py, a0)) {
      let part = [half];
      for (const f of rays) { const a = a0 + Math.PI * (f + rng.range(-0.09, 0.09)); part = part.flatMap(v => split(v, px, py, a)); }
      cells.push(...part);
    }
    for (let i = 0; i < 6 && cells.length < n; i++) {
      cells.sort((p, q) => Math.abs(P.signedArea(flat(q))) - Math.abs(P.signedArea(flat(p))));
      const [x, y] = P.centroid(flat(cells[0]));
      const a = Math.atan2(y - py, x - px) + Math.PI / 2 + rng.range(-0.4, 0.4);
      cells = [...split(cells[0], x, y, a), ...cells.slice(1)];
    }
    return { pieces: cells.map(v => { const [x, y] = P.centroid(flat(v)); return { x, y, v: v.map(p => ({ x: p.x, y: p.y, t: p.t })) }; }), cuts };
  }

  // Раскол кирпича k от удара в точку (hx, hy) его координат. few — кусков поменьше (когда осколков и так много).
  // Возвращает { pieces, cuts }: pieces — куски: центр (x, y), контур v (вершины в координатах кирпича, метки —
  // как выше), площадь area и радиус rad; cuts — линии изломов [x, y, x, y, …]. Раскол у кирпича один: второй раз — тот же.
  S.split = function (k, hx, hy, few) {
    if (k.frac) return k.frac;
    const body = bodyOf(k.local), pl = planes(k.local);
    const at = nearest(pl, hx, hy);
    if (at.d < 0) { const e = pl[at.i]; hx += e.nx * at.d; hy += e.ny * at.d; } // удар снаружи — на край
    const n = U.clamp(Math.round(Math.abs(P.signedArea(k.local)) / PIECE * (few ? 0.55 : 1)), few ? 3 : MIN, few ? 5 : MAX);
    const f = CLEAR[k.kind] ? clear(body, n, hx, hy, k.kind === 'crystal') : stone(body, pl, n, hx, hy);
    for (const q of f.pieces) {
      q.area = Math.abs(P.signedArea(flat(q.v)));
      q.rad = Math.max(...q.v.map(p => Math.hypot(p.x - q.x, p.y - q.y)));
    }
    for (const q of f.pieces) { q.tw = rng.range(-1, 1); q.view = null; } // tw — как кусок сидит в расколотом кирпиче (hurt-draw.js)
    f.gone = 0; // какие куски уже вылетели, по биту на кусок
    return (k.frac = f);
  };

  // Точка удара, чуть отодвинутая от края внутрь
  function at(k, hx, hy) {
    const e = planes(k.local), q = nearest(e, hx, hy), d = q.d - 2.5;
    return d < 0 ? { x: hx + e[q.i].nx * d, y: hy + e[q.i].ny * d } : { x: hx, y: hy };
  }
  // Удар в (hx, hy), от которого кирпич не развалился: открываются ближние к нему линии раскола — сперва у самого
  // удара, дальше по цепочке. К последнему удару видны почти все линии, у босса — около 60%.
  S.crack = function (k, hx, hy, few) {
    const left = S.split(k, hx, hy, few).cuts.filter(c => !k.cracks.includes(c));
    const ends = [[hx, hy]];
    for (let n = Math.ceil((k.boss || k.pz?.geo != null ? 0.6 : 0.9) * k.frac.cuts.length / Math.max(1, k.maxHp - 1)); n > 0 && left.length; n--) {
      let bi = 0, bd = Infinity;
      left.forEach((c, i) => {
        const e = c.length;
        for (const [x, y] of ends) {
          const d = Math.min(Math.hypot(c[0] - x, c[1] - y), Math.hypot(c[e - 2] - x, c[e - 1] - y))
            + 0.2 * Math.hypot((c[0] + c[e - 2]) / 2 - hx, (c[1] + c[e - 1]) / 2 - hy);
          if (d < bd) { bd = d; bi = i; }
        }
      });
      const [c] = left.splice(bi, 1);
      if (!c.hit) c.hit = ends.length === 1 ? at(k, hx, hy) : 1; // с первой трещиной — и вмятина от удара
      k.cracks.push(c);
      ends.push([c[0], c[1]], [c[c.length - 2], c[c.length - 1]]);
    }
  };

  // Расколот: остался один удар. У боссов, машин и глыбы — свои картинки
  S.broken = k => k.hp === 1 && k.maxHp > 1 && k.cracks.length > 0 && !!k.frac && !k.boss && !k.gear?.k && k.pz?.geo == null;
  // Остался один удар: из кирпича вылетает кусок — с края, ближний к удару, не больше OUT от всей площади. Из-под брони не
  // вылетает. Возвращает кусок или null, если подходящего нет
  const OUT = 0.3;
  S.knock = function (k, hx, hy) {
    const f = S.split(k, hx, hy), all = f.pieces.reduce((s, q) => s + q.area, 0);
    let at = -1, bd = Infinity;
    f.pieces.forEach((q, i) => {
      if (f.gone & (1 << i) || q.area > OUT * all || !q.v.some(p => p.t >= 0) || (k.armor && q.v.some(p => p.t >= 0 && k.armor[p.t]))) return;
      const d = q.v.reduce((m, p) => Math.min(m, Math.hypot(p.x - hx, p.y - hy)), Infinity) + 0.1 * Math.hypot(q.x - hx, q.y - hy);
      if (d < bd) { bd = d; at = i; }
    });
    if (at < 0) return null;
    f.gone |= 1 << at;
    return f.pieces[at];
  };

  // ---------- Сетка осколка ----------
  // Осколок рисуется теми же деталями, что и целый кирпич (draw.js brick): грань и фаски рёбер, только обрезанными
  // по его контуру, — и сложенные вместе осколки неотличимы от кирпича. Сверху вдоль излома — скол.
  // Деталь: { part: 'face' | 'bevel' | 'rim', i — ребро фаски, nx, ny — внешняя нормаль, v — вершины по 8 чисел:
  //   x, y — от центра осколка; u, v — в координатах кирпича; расстояния до своего ребра кирпича и до соседних
  //   (как в R.edges); t — доля пути от центра кирпича к краю грани }.
  const bufA = [], bufB = [];
  // Часть выпуклого многоугольника src (x, y, x, y, …), где nx·x + ny·y ≤ c, — в dst
  function cut(src, dst, nx, ny, c) {
    dst.length = 0;
    const n = src.length;
    for (let i = 0; i < n; i += 2) {
      const j = i + 2 < n ? i + 2 : 0, ax = src[i], ay = src[i + 1], bx = src[j], by = src[j + 1];
      const da = ax * nx + ay * ny - c, db = bx * nx + by * ny - c;
      if (da <= 0) dst.push(ax, ay);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const f = da / (da - db); dst.push(ax + (bx - ax) * f, ay + (by - ay) * f); }
    }
    return dst;
  }
  function frame(k) {
    if (k.cutter) return k.cutter;
    const lo = k.local, li = k.inset, n = lo.length / 2, out = planes(lo), inn = planes(li);
    // соседнее ребро скругляет угол, только если он не тупой (как в R.edges)
    const round = (a, b) => out[a].nx * out[b].nx + out[a].ny * out[b].ny < 0.64;
    const bevels = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, h = (i - 1 + n) % n;
      // бока фаски — прямые от угла кирпича к углу грани; середина ребра — внутри
      const mx = (lo[i * 2] + lo[j * 2]) / 2, my = (lo[i * 2 + 1] + lo[j * 2 + 1]) / 2;
      const sides = [i, j].map(a => {
        let nx = li[a * 2 + 1] - lo[a * 2 + 1], ny = lo[a * 2] - li[a * 2];
        if (nx * (mx - lo[a * 2]) + ny * (my - lo[a * 2 + 1]) > 0) { nx = -nx; ny = -ny; }
        return { nx, ny, c: nx * lo[a * 2] + ny * lo[a * 2 + 1] };
      });
      bevels.push({ h: round(h, i) ? out[h] : null, j: round(i, j) ? out[j] : null, sides });
    }
    return (k.cutter = { out, inn, bevels });
  }
  const depth = (p, x, y) => p.c - p.nx * x - p.ny * y;
  // Треугольники подряд (по 8 чисел на вершину) — в вершины без повторов v и номера ix: соседние треугольники сходятся в
  // одних и тех же точках, а осколков в кадре сотни. К вершине дописано направление на неё из середины кирпича (для R.shard)
  const seen = new Map();
  function weld(list) {
    const v = [], ix = [];
    seen.clear();
    for (let i = 0; i < list.length; i += 8) {
      const key = Math.round(list[i] * 500) * 1e6 + Math.round(list[i + 1] * 500); // в пределах детали остальное следует из места
      let n = seen.get(key);
      if (n === undefined) {
        seen.set(key, n = v.length / 10);
        const l = Math.hypot(list[i + 2], list[i + 3]) || 1;
        for (let j = 0; j < 8; j++) v.push(list[i + j]);
        v.push(list[i + 2] / l, list[i + 3] / l);
      }
      ix.push(n);
    }
    return { v: new Float32Array(v), ix: new Uint16Array(ix) };
  }
  S.mesh = function (k, q) {
    const f = frame(k), n = f.out.length, parts = [], v = q.v, m = v.length;
    const face = [], bevel = Array.from({ length: n }, () => []);
    const put = (dst, x, y, e0, e1, e2, t) => dst.push(x - q.x, y - q.y, x, y, e0, e1, e2, t);
    const gauge = (x, y) => { let t = 0; for (const p of f.inn) t = Math.max(t, 1 - depth(p, x, y) / Math.max(p.c, 0.01)); return Math.min(t, 1); };
    const fan = (poly, vert) => { for (let i = 2; i + 3 < poly.length; i += 2) { vert(poly[0], poly[1]); vert(poly[i], poly[i + 1]); vert(poly[i + 2], poly[i + 3]); } };
    const onFace = (x, y) => put(face, x, y, k.bevel, 99, 99, gauge(x, y));
    const onEdge = (dst, i, x, y) => {
      const b = f.bevels[i];
      put(dst, x, y, Math.max(0, depth(f.out[i], x, y)), b.h ? depth(b.h, x, y) : 99, b.j ? depth(b.j, x, y) : 99, 1);
    };
    for (let i = 0; i < m; i++) {
      const a = v[i], b = v[(i + 1) % m], tri = [q.x, q.y, a.x, a.y, b.x, b.y];
      const beyond = p => depth(p, q.x, q.y) < 0 || depth(p, a.x, a.y) < 0 || depth(p, b.x, b.y) < 0;
      let src = tri, dst = bufA;
      for (let e = 0; e < n && src.length; e++) {
        if (!beyond(f.inn[e])) continue;
        src = cut(src, dst, f.inn[e].nx, f.inn[e].ny, f.inn[e].c); dst = src === bufA ? bufB : bufA;
      }
      fan(src, onFace);
      for (let e = 0; e < n; e++) {
        const p = f.inn[e];
        if (!beyond(p)) continue;
        src = cut(tri, bufA, -p.nx, -p.ny, -p.c); dst = bufB;
        for (const c of [f.out[e], ...f.bevels[e].sides]) { if (!src.length) break; src = cut(src, dst, c.nx, c.ny, c.c); dst = src === bufA ? bufB : bufA; }
        fan(src, (x, y) => onEdge(bevel[e], e, x, y));
      }
    }
    if (face.length) parts.push({ part: 'face', i: -1, nx: 0, ny: 0, ...weld(face) });
    bevel.forEach((b, i) => { if (b.length) parts.push({ part: 'bevel', i, nx: f.out[i].nx, ny: f.out[i].ny, ...weld(b) }); });
    // скол: полоска вдоль излома, неровной ширины
    const w = CLEAR[k.kind] ? 1.1 : RIM, in2 = v.map((p, i) => {
      const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, s = Math.min(w * (1 + 0.3 * Math.sin(i * 12.99 + q.x * 7.3)), l * 0.45) / l;
      return [p.x + dx * s, p.y + dy * s];
    });
    for (let i = 0; i < m; i++) {
      if (v[i].t >= 0) continue;
      const j = (i + 1) % m, a = v[i], b = v[j], ex = b.x - a.x, ey = b.y - a.y, l = Math.hypot(ex, ey) || 1;
      let nx = ey / l, ny = -ex / l;
      if ((a.x - q.x) * nx + (a.y - q.y) * ny < 0) { nx = -nx; ny = -ny; }
      const e = nearest(f.out, (a.x + b.x) / 2, (a.y + b.y) / 2).i, rim = [];
      const A = in2[i], B = in2[j];
      for (const [x, y] of [[a.x, a.y], [b.x, b.y], B, [a.x, a.y], B, A]) onEdge(rim, e, x, y);
      parts.push({ part: 'rim', i: e, nx, ny, ...weld(rim) });
    }
    return parts;
  };

  // Камень внутри кирпича: тот же цвет, но бледнее и серее — краска только сверху
  S.raw = c => { const l = 0.3 * c[0] + 0.5 * c[1] + 0.2 * c[2]; return c.map(x => 0.12 + 0.42 * x + 0.36 * l); };
  // Контур куска вокруг его центра, в координатах кирпича
  S.outline = q => { const o = new Float32Array(q.v.length * 2); q.v.forEach((p, i) => { o[i * 2] = p.x - q.x; o[i * 2 + 1] = p.y - q.y; }); return o; };

  AK.Shards = S;
})(window.AK);
