'use strict';
// «Жеода»: одна огромная глыба под потолком, а внутри неё спит золотой морской конёк. Глыба сложена из сотни кусков
// неправильной формы (чертёж — geode-art.js): снаружи базальт, под ним полосатый агат, в середине кристаллы.
//   Удар. Первый сбивает с куска верх — под ним полосатый агат, второй выбивает кусок совсем; кристаллы у самого конька
//     держатся до третьего (прицельный бьёт за два).
//   Доли. Базальт с агатом поделены трещинами на семь долей. Доля держится за середину, немного за соседок, а верхние —
//     ещё и за корни в потолке. Каждый удар по доле расшатывает её — трещина вокруг светится ярче, — а по краю трещины
//     сильнее всего. Осталось мало — она трещит, отрывается и повисает на корнях (hang). Корни лопаются по одному, и она
//     падает целиком: поднимает волну и уровень воды, оглушает ракетку, если та внизу. Пока висит или летит, её можно разбить —
//     это очки за каждый кусок: прицельный удар разносит всю, обычный отбивает часть.
//   Кусок, от которого не осталось дороги до корней или до конька, падает тоже.
//   Лава. В нескольких кусках агата — карманы с лавой (вид explosive): удар, треск, взрыв — и из дыры льётся лава. Упала доля
//     с целым карманом — лава бежит из места отрыва.
//   Жемчужина — в одной из долей (звезда уровня): выбить её надо мячом, вместе с упавшей долей она тонет.
//   Конёк. Где кристалл разбит, статуя открыта: мяч отскакивает от неё со звоном. Разбиты почти все — остальное
//     осыпается само, конёк просыпается и уплывает (wake).
//   Сюрпризы — по одному, с тишиной между ними: мурена, пемза, чернила, малёк, вода, магнитная руда, обрыв, рост кристаллов
//     (geode-tricks.js).
// Состояние — G.geode; уровень включает всё это через look: 'geode'. Рисунок — geode-draw.js и geode-gl.js.
(function (AK) {
  const { U, P } = AK, { clamp, TAU, smooth } = U;
  const ART = AK.GeodeArt, N = ART.cells.length;
  const KIND = ['basalt', 'agate', 'quartz'], HP = [2, 2, 2], TIGHT = 3;  // TIGHT — кристалл, что держит самого конька
  const POCKETS = [2, 5];                  // доли, в которых спрятана лава
  const PEARL = 3;                         // доля с жемчужиной
  const CORE = 1, SIDE = 0.3, ROOT = 2.2;  // насколько крепко держат px общего края: с серединой, с соседней долей, с корнями
  const WEAK = 0.24;                       // осталась такая доля опоры — отрывается
  const EDGE = 0.065, MID = 0.055;          // на столько расшатывает долю удар по краю трещины и в середину
  const CREAK = 0.75;                      // с, трещит перед тем, как упасть
  const FALL_G = 430, SINK_G = 70, SINK_V = 95; // px/s²: падает величаво; в воде тонет не быстрее SINK_V
  const SNAPS = [[4.4], [2.7, 2.1], [1.9, 1.7, 1.5]]; // с: через сколько лопаются корни, на которых висит доля, — когда их один, два и три
  const SLUMP = 70, SAG = 13;              // px: на столько она оседает, когда отрывается, и ещё на столько — с каждым корнем
  const RISE = 1.6;                        // px воды за каждый упавший кусок
  const KEEP = 3;                          // столько последних кристаллов осыпаются сами
  const POUR = 5;                          // с, льётся лава из кармана
  const PX = 360, PY = 30, DOWN = 92;      // за эту точку глыба подвешена, когда корни оборвались; на столько px она тогда ниже
  const DIP = { k: 2.1, w: 6.2 }, ROCK = { k: 0.3, w: 2.1 }, SWING = { k: 0.55, w: 2.7 }; // как затухают и как часто идут прыжок на корнях и качание
  const rnd = U.rng(20261228);             // свои случайные числа: только для красоты
  const Z = AK.Geode = { KEEP, FALL_G, DOWN, from: null }; // from — глыба, с которой продолжать (Z.save)
  let api = null;
  Z.init = a => { api = a; };

  // ---------- Чертёж ----------
  const area = v => Math.abs(P.signedArea(v));
  const CELLS = ART.cells.map(([layer, lobe, gold, tone, pts], i) => { const [x, y] = P.centroid(pts); return { i, layer, lobe, gold, tone, x, y, pts, area: area(pts), near: [], root: 0, stat: false }; });
  for (let i = 0; i < ART.near.length; i += 3) { const [a, b, l] = ART.near.slice(i, i + 3); CELLS[a].near.push([b, l]); CELLS[b].near.push([a, l]); }
  // Корни: куски, что ближе всего к потолку; длина — сколько px по горизонтали корень их держит
  for (const c of CELLS) { let y = 1e9, a = 1e9, b = -1e9; for (let i = 0; i < c.pts.length; i += 2) { y = Math.min(y, c.pts[i + 1]); a = Math.min(a, c.pts[i]); b = Math.max(b, c.pts[i]); } if (y < 118 && c.layer === 0) c.root = b - a; }
  // Статуя: круги вдоль хребта, голова и мордочка — для мяча
  const [SX, SY] = ART.statue;
  const PARTS = [[-28, -112, 24], [-58, -96, 13], [-78, -84, 9], [6, -100, 20]];
  for (let i = 0, s = 0, at = 0; i < ART.bone.length; i++) {
    const [x, y, , , r] = ART.bone[i], p = ART.bone[Math.max(0, i - 1)];
    s += Math.hypot(x - p[0], y - p[1]);
    if (s < at || y > 122 || (x < 0 && y > 80)) continue;
    PARTS.push([x, y, r * 0.86]); at = s + r * 1.05;
  }
  PARTS.push([-4, 112, 32]); // завитый хвост — один круг
  const inside = (x, y, v) => { let hit = false; for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) if (v[i + 1] > y !== v[j + 1] > y && x < (v[j] - v[i]) * (y - v[i + 1]) / (v[j + 1] - v[i + 1]) + v[i]) hit = !hit; return hit; };
  const COVER = PARTS.map(([x, y]) => CELLS.find(c => inside(x + SX, y + SY, c.pts))?.i ?? -1);
  // Кристаллы, что касаются конька, держатся за него
  for (const c of CELLS) if (c.layer === 2) c.stat = PARTS.some(([x, y, r]) => P.circleVsPoly(x + SX, y + SY, r, c.pts, Math.sign(P.signedArea(c.pts))));
  const deep = (l, layer) => CELLS.filter(c => c.lobe === l && c.layer === layer).sort((a, b) => Math.hypot(a.x - ART.cx, a.y - ART.cy) - Math.hypot(b.x - ART.cx, b.y - ART.cy));
  const HOT = POCKETS.map(l => { const q = deep(l, 1); return q[q.length >> 1].i; }), STAR = deep(PEARL, 1)[1].i;
  Object.assign(Z, { CELLS, PARTS, COVER, HOT, STAR, N });

  // ---------- Где глыба ----------
  // Чертёж — в координатах самой глыбы; пока корни целы, это и есть место на поле. Оборвались — она висит ниже и качается, как
  // маятник. Оба движения — затухающие колебания по формуле, поэтому прицел знает, где камень окажется, когда долетит мяч.
  const ring = (o, x, v, t) => Math.exp(-o.k * t) * (x * Math.cos(o.w * t) + (v + o.k * x) / o.w * Math.sin(o.w * t));
  const rate = (o, x, v, t) => Math.exp(-o.k * t) * (v * Math.cos(o.w * t) - (o.k * v + (o.k * o.k + o.w * o.w) * x) / o.w * Math.sin(o.w * t));
  const cur = { dy: 0, a: 0, c: 1, s: 0, vy: 0, w: 0 }, then = { ...cur };
  // Поза через dt с: dy — на сколько ниже, a — наклон, vy и w — их скорости
  function pose(g, dt, o) {
    const q = g.sway;
    if (!q) return Object.assign(o, { dy: 0, a: 0, c: 1, s: 0, vy: 0, w: 0 });
    const t = q.t + dt;
    o.dy = DOWN + (q.live ? ring(DIP, q.y, q.vy, t) : 0); o.a = q.live ? ring(ROCK, q.a, q.va, t) : 0; o.c = Math.cos(o.a); o.s = Math.sin(o.a);
    o.vy = q.live ? rate(DIP, q.y, q.vy, t) : 0; o.w = q.live ? rate(ROCK, q.a, q.va, t) : 0;
    return o;
  }
  Z.pose = cur; Z.PIVOT = [PX, PY];
  // Точка глыбы (x, y) на поле — и обратно
  Z.put = (x, y) => { const X = x - PX, Y = y + cur.dy - PY; return [PX + X * cur.c - Y * cur.s, PY + X * cur.s + Y * cur.c]; };
  Z.back = (x, y) => { const X = x - PX, Y = y - PY; return [PX + X * cur.c + Y * cur.s, PY - X * cur.s + Y * cur.c - cur.dy]; };
  function place(k, x, y) {
    [k.x, k.y] = Z.put(x, y); k.ang = cur.a;
    k.w = cur.w; k.vx = -cur.w * (k.y - PY); k.vy = cur.w * (k.x - PX) + cur.vy;
    P.transform(k.local, k.x, k.y, k.ang, k.world); P.transform(k.inset, k.x, k.y, k.ang, k.worldIn);
  }
  Z.place = k => { if (k.kind === 'statue') { const [x, y] = PARTS[k.pz.part]; place(k, x + SX, y + SY); } else place(k, CELLS[k.pz.geo].x, CELLS[k.pz.geo].y); };
  const placeAll = g => { for (const k of g.cells) if (k.alive) Z.place(k); for (const k of g.parts) Z.place(k); };
  // Корни оборвались: глыба падает, повисает на последних и раскачивается; still — уже давно висит
  Z.hang = (G, still) => { const g = G.geode; g.sway = { y: -DOWN, vy: 0, a: 0, va: 0.23, t: 0, live: !still }; pose(g, 0, cur); if (still) placeAll(g); };
  // Качнулась от удара
  const kick = (g, va) => { const q = g.sway; if (!q) return; pose(g, 0, cur); g.sway = { y: cur.dy - DOWN, vy: cur.vy, a: cur.a, va: cur.w + va, t: 0, live: true }; };
  Z.moving = G => !!G.geode?.sway?.live;
  function rock(G, dt) {
    const g = G.geode, q = g.sway;
    if (!q?.live) return;
    q.t += dt;
    pose(g, 0, cur);
    if (Math.abs(cur.a) + Math.abs(cur.w) < 0.0012 && Math.abs(cur.dy - DOWN) + Math.abs(cur.vy) < 0.1) { q.live = false; pose(g, 0, cur); }
    placeAll(g);
    if (G.focus) { if ((g.grid = (g.grid || 0) + 1) % 4 === 0 || !q.live) G.focus.gridDirty = true; if (!q.live && G.focus.aim) G.focus.aim.traced = null; }
  }
  // Луч прицела и качающаяся глыба: на каком расстоянии мяч встретит её (Z.met) и какой кусок
  Z.meet = (G, x, y, r, dx, dy, from, d, speed) => {
    const g = G.geode;
    for (let s = from; s < d; s += 3) {
      const p = pose(g, s / speed, then), X = x + (s - from) * dx - PX, Y = y + (s - from) * dy - PY, u = PX + X * p.c + Y * p.s, v = PY - X * p.s + Y * p.c - p.dy;
      const far = Math.hypot((u - ART.cx) / ART.rx, (v - ART.cy) / ART.ry);
      if (far > 1.3) { s += Math.min(60, (far - 1.25) * ART.ry * 0.5); continue; }
      for (const k of g.cells) {
        if (!k.alive || k.ghost) continue;
        const c = CELLS[k.pz.geo];
        if (Math.hypot(u - c.x, v - c.y) < k.rad + r && P.circleVsPoly(u, v, r, c.pts, k.orient)) { Z.met = s; return k; }
      }
      for (const k of g.parts) if (!k.ghost) { const [a, b, q] = PARTS[k.pz.part]; if (Math.hypot(u - SX - a, v - SY - b) < q + r) { Z.met = s; return k; } }
    }
    return null;
  };

  // Кирпичи уровня (puzzle.js build)
  Z.specs = () => {
    const out = CELLS.map(c => {
      const hot = HOT.includes(c.i), star = c.i === STAR, kind = hot ? 'explosive' : star ? 'crystal' : KIND[c.layer];
      return { x: c.x, y: c.y, local: P.centered(c.pts), ang: 0, kind, hp: hot ? 1 : c.stat ? TIGHT : HP[c.layer], motion: null, key: [c.x | 0, c.y | 0], t: c.layer / 2,
        food: c.gold > 0.05 && !hot && !star, pz: star ? { geo: c.i, star: true } : { geo: c.i } };
    });
    PARTS.forEach(([x, y, r], i) => out.push({ x: x + SX, y: y + SY, local: P.ngon(18, r), circle: r, ang: 0, kind: 'statue', hp: 1, motion: null, key: [i, 95], t: 1, pz: { part: i } }));
    return out;
  };
  Z.color = (kind, pz) => (kind === 'statue' ? [1, 0.72, 0.28] : kind === 'explosive' ? [1, 0.42, 0.1] : kind === 'crystal' ? [1, 0.9, 0.95] : CELLS[pz.geo].tone);

  // ---------- Состояние ----------
  Z.start = G => {
    const cells = [], parts = [];
    for (const k of G.bricks) { if (k.pz?.geo != null) cells[k.pz.geo] = k; else if (k.kind === 'statue') { parts[k.pz.part] = k; k.ghost = true; k.vis = 0; } }
    const g = {
      cells, parts, falls: [], chips: [], t: 0, beat: 0, thud: 0, pulse: 0, free: 0, warm: 0,
      skin: new Float32Array(N).fill(1),           // 1 — кусок ещё под коркой; меньше — корка с него осыпалась
      peel: new Uint8Array(N),                     // корка осыпается
      fresh: new Float32Array(N),                  // только что треснул или открылся
      lobes: [], crumbs: [], spill: [], quartz: cells.filter(k => k.kind === 'quartz').length, wake: null, taught: false, gem: 0, dirty: true, stage: 1,
      sway: null, ink: 0, again: false, saved: 0,  // оборвались ли корни; насколько темно от чернил; продолжаем ли прошлую глыбу; сколько было сделано, когда её записали
      show: 0, dim: 0, haze: 0, masked: false, // geode-draw.js: сколько статуи видно, приглушён ли общий свет, сила лучей, готова ли маска
    };
    for (let l = 0; l < ART.lobes; l++) g.lobes.push({ l, hold0: 0, area0: 0, load: 1, wear: 0, creak: 0, gone: false, heat: 0 });
    G.geode = g; lead[0] = lead[1] = lead[2] = 0;
    pose(g, 0, cur);
    for (const q of g.lobes) { const m = measure(g, q.l); q.hold0 = m.hold; q.area0 = m.area; }
    const was = G.demo ? null : Z.from;
    if (was) resume(G, was);
    AK.GeodeTricks.start(G, was?.plan);
  };
  // Глыба, какой её оставили: цел ли кусок и сколько в нём осталось, есть ли на нём корка, доли, жемчужина, корни
  Z.save = G => {
    const g = G.geode;
    return g.wake ? null : { hp: g.cells.map(k => (holds(k) ? Math.min(9, k.hp) : 0)).join(''), skin: [...g.skin].map(v => (v >= 1 ? 1 : 0)).join(''), lobes: g.lobes.map(b => [+b.wear.toFixed(3), b.gone ? 1 : 0]),
      gem: Z.gem(G) ? 1 : 0, down: g.sway ? 1 : 0, score: G.score, done: +Z.done(G).toFixed(3), plan: AK.GeodeTricks.save(G) };
  };
  Z.valid = o => !!o && typeof o.hp === 'string' && o.hp.length === N && /^\d+$/.test(o.hp) && typeof o.skin === 'string' && o.skin.length === N && Array.isArray(o.lobes) && o.lobes.length === ART.lobes && o.done > 0 && o.done < 1;
  function resume(G, o) {
    const g = G.geode;
    for (let i = 0; i < N; i++) {
      const k = g.cells[i], hp = Number(o.hp[i]);
      if (!hp) { k.alive = false; k.fell = true; k.hp = 0; } else if (hp < k.maxHp) k.hp = hp;
      if (o.skin[i] === '0') { g.skin[i] = 0; g.peel[i] = 1; }
      if (hp && k.kind !== 'explosive' && k.hp < k.maxHp) AK.Shards.crack(k, 0, 0);
    }
    o.lobes.forEach(([wear, gone], i) => { g.lobes[i].wear = clamp(Number(wear) || 0, 0, 1); g.lobes[i].gone = !!gone; });
    if (o.gem) { g.cells[STAR].got = true; g.gem = 1; }
    if (o.down) Z.hang(G, true);
    g.again = true; g.taught = true; g.saved = o.done;
    G.score = Math.max(0, Number(o.score) || 0);
  }
  const alive = (g, i) => g.cells[i].alive;
  // Настоящий камень: то, что наросло в проломе (тонкие кристаллы — ice, чёрное стекло — slag), ничего не держит и не считается
  const holds = k => k.alive && !k.ice && !k.slag;
  // Чем держится доля l: px опоры и сколько в ней осталось камня
  function measure(g, l) {
    let hold = 0, sum = 0;
    for (const c of CELLS) if (c.lobe === l && holds(g.cells[c.i])) {
      sum += c.area; hold += c.root * ROOT;
      for (const [j, len] of c.near) if (CELLS[j].lobe !== l && holds(g.cells[j])) hold += len * (CELLS[j].lobe < 0 ? CORE : SIDE);
    }
    return { hold, area: sum };
  }
  // Сколько кристаллов ещё держит конька
  const quartz = g => { let n = 0; for (const k of g.cells) if (k.kind === 'quartz' && holds(k)) n++; return n; };
  Z.left = G => (G.geode.wake ? 0 : Math.max(0, quartz(G.geode) - KEEP));
  // Сколько сделано, 0…1: растёт от каждого куска. Кристаллы весят больше: уровень кончается, когда кончились они
  Z.done = G => {
    const g = G.geode;
    if (g.wake) return 1;
    let rock = 0;
    for (const k of g.cells) if (!holds(k) && k.kind !== 'quartz') rock++;
    return Math.min(0.99, 0.4 * rock / (N - g.quartz) + 0.6 * (1 - Z.left(G) / (g.quartz - KEEP)));
  };

  // ---------- Обвалы ----------
  // Что ни за что не держится — падает; ослабшая доля начинает трещать
  function settle(G) {
    const g = G.geode, seen = new Uint8Array(N), q = [];
    for (const c of CELLS) if (holds(g.cells[c.i]) && (c.root > 0 || c.stat)) { seen[c.i] = 1; q.push(c.i); }
    for (const i of q) for (const [j] of CELLS[i].near) if (!seen[j] && alive(g, j) && !g.cells[j].ice) { seen[j] = 1; q.push(j); }
    for (let i = 0; i < N; i++) if (!seen[i] && alive(g, i) && !g.cells[i].ice) { // остров
      const isle = [i]; seen[i] = 1;
      for (const a of isle) for (const [j] of CELLS[a].near) if (!seen[j] && alive(g, j) && !g.cells[j].ice) { seen[j] = 1; isle.push(j); }
      drop(G, isle);
    }
    for (const b of g.lobes) {
      if (b.gone || b.creak > 0) continue;
      const m = measure(g, b.l);
      if (!m.area) { b.gone = true; continue; }
      b.load = m.hold / b.hold0 * (1 - b.wear) / Math.sqrt(m.area / b.area0);
      if (b.load < WEAK) { b.creak = CREAK; api.sfx('creak', api.pan(Z.put(...center(g, b.l))[0])); api.shake(3); }
    }
  }
  const center = Z.center = (g, l) => { let x = 0, y = 0, n = 0; for (const c of CELLS) if (c.lobe === l && alive(g, c.i)) { x += c.x; y += c.y; n++; } return n ? [x / n, y / n] : [ART.cx, ART.cy]; };

  // Куски ids отрываются и дальше движутся вместе, как одно твёрдое тело. Крупные сперва повисают на корнях; loose — сразу падают
  function drop(G, ids, quiet, loose) {
    const g = G.geode, list = ids.map(i => ({ i, k: g.cells[i], a: CELLS[i].area }));
    let m = 0, x0 = 0, y0 = 0, star = null;
    for (const c of list) { m += c.a; x0 += CELLS[c.i].x * c.a; y0 += CELLS[c.i].y * c.a; }
    x0 /= m; y0 /= m;
    const [x, y] = Z.put(x0, y0); // x0, y0 — где он на чертеже, x, y — где на поле
    const b = { cells: list, x, y, x0, y0, a: cur.a, vx: -cur.w * (y - PY), vy: cur.w * (x - PX) + cur.vy, w: 0, m, r: 0, t: 0, n: list.length, wet: 0, deep: 0, over: false, hot: 0, gem: null };
    for (const c of list) {
      c.dx = CELLS[c.i].x - x0; c.dy = CELLS[c.i].y - y0; c.poly = CELLS[c.i].pts; c.star = c.k === G.focus?.gem;
      b.r = Math.max(b.r, Math.hypot(c.dx, c.dy) + c.k.rad);
      c.k.alive = false; c.k.fell = true;
      if (c.star) star = c;
      dust(c.k, 0.5);
    }
    const out = (x - ART.cx) / ART.rx;
    b.spin = (out || 0.2) * (0.35 + 0.25 * rnd());
    if (!quiet && !loose && list.length > 2) hang(g, b, ids, out);
    if (!b.hang) { b.vx += out * 46; b.w = cur.w + b.spin; }
    b.hot = 1; b.gem = star;
    g.falls.push(b);
    g.dirty = true;
    if (G.focus) G.focus.gridDirty = true;
    bare(g, ids);
    AK.GeodeTricks.fell(G, b);
    if (quiet) return b;
    api.shake(3 + Math.min(b.hang ? 4 : 9, list.length)); api.sfx('rockFall', api.pan(x), Math.min(b.hang ? 0.35 : 1, list.length / 10));
    if (list.length > 2) {
      if (G.focus) AK.Focus.charge(G, { kind: 'rock' }); // прицелиться по ней — всегда можно
      if (b.hang && !g.taught && !G.demo) { g.taught = true; AK.UI.banner(AK.T('IT HANGS BY THE ROOTS'), AK.T('Aim and smash it before they snap: points for every piece'), 2.8); }
    }
    return b;
  }

  // ---------- Повисла на корнях ----------
  // Корни тянутся от соседних кусков, что остались на месте, а у верхних долей — от потолка. Висит доля вместе с глыбой: место
  // hang.X, hang.Y — на чертеже, а вокруг него — затухающие колебания по формуле, как у самой глыбы: прицел знает её будущее.
  function hang(g, b, ids, out) {
    const mine = new Set(ids), ties = [];
    for (const i of ids) {
      const c = CELLS[i], own = [c.x - b.x0, c.y - b.y0];
      if (c.root && !g.sway) ties.push({ i, own, up: [c.x, 66], from: -1, k: 0 });
      for (const q of CELLS) { const d = Math.hypot(q.x - c.x, q.y - c.y); if (d < 140 && !mine.has(q.i) && holds(g.cells[q.i])) ties.push({ i, own, up: [q.x, q.y], from: q.i, k: q.y - c.y + d * 0.8 }); }
    }
    if (!ties.length) return;
    // у каждого куска — самый удобный: повыше и поближе; из кусков, что привязаны лучше других, — левый, правый и средний
    ties.sort((p, q) => p.k - q.k);
    const top = ties.filter((t, n) => ties.findIndex(q => q.i === t.i) === n).slice(0, Math.max(3, ids.length >> 1)).sort((p, q) => p.own[0] - q.own[0]), pick = [...new Set([top[0], top[top.length - 1], top[top.length >> 1]])];
    const cords = pick.map(t => {
      const dx = t.up[0] - b.x0 - t.own[0], dy = t.up[1] - b.y0 - t.own[1], d = Math.hypot(dx, dy) || 1, r = g.cells[t.i].rad * 0.42, u = t.from < 0 ? 0 : g.cells[t.from].rad * 0.35;
      return { i: t.i, from: t.from, q: [t.own[0] + dx / d * r, t.own[1] + dy / d * r], up: [t.up[0] - dx / d * u, t.up[1] - dy / d * u], seed: rnd.range(0, 50), cut: 0 };
    });
    const lean = (out || 0.2) * 0.1;
    b.hang = { X: b.x0 + clamp(out * 16, -9, 9), Y: b.y0 + SLUMP, A: lean, t: 0, x: [0, 0], y: [-SLUMP, 0], a: [-lean, (out || 0.2) * 0.5], cords, order: rnd() < 0.5 ? [0, 2, 1] : [2, 0, 1], wait: SNAPS[cords.length - 1], next: SNAPS[cords.length - 1][0], n: 0, tense: 0 };
    b.hang.x[0] = b.x0 - b.hang.X;
  }
  // Место и наклон висящей доли через dt с
  function swing(b, dt, o) {
    const h = b.hang, t = h.t + dt, p = pose(AK.G.geode, dt, then), X = h.X + ring(SWING, ...h.x, t) - PX, Y = h.Y + ring(DIP, ...h.y, t) + p.dy - PY;
    o.x = PX + X * p.c - Y * p.s; o.y = PY + X * p.s + Y * p.c; o.a = h.A + ring(SWING, ...h.a, t) + p.a;
    return o;
  }
  // Толкнули (vx, vy, va) и сместили место покоя (dx, dy, da): колебания — отсюда заново
  function jolt(b, vx, vy, va, dx = 0, dy = 0, da = 0) {
    const h = b.hang, t = h.t, now = (o, q) => [ring(o, ...q, t), rate(o, ...q, t)], [x, y, a] = [now(SWING, h.x), now(DIP, h.y), now(SWING, h.a)];
    h.X += dx; h.Y += dy; h.A += da;
    h.x = [x[0] - dx, x[1] + vx]; h.y = [y[0] - dy, y[1] + vy]; h.a = [a[0] - da, a[1] + va]; h.t = 0;
  }
  const tied = h => h.cords.filter(c => !c.cut);
  // Лопнул корень c: доля оседает и кренится в другую сторону
  function snap(G, b, c) {
    const h = b.hang, s = Math.sign(c.q[0] || 0.01);
    c.cut = 0.001; h.n++; h.next = h.wait[Math.min(h.wait.length - 1, h.n)];
    if (tied(h).length) jolt(b, -s * 14, 0, s * 0.25, 0, SAG, s * 0.11);
    const [x, y] = tip(b, c);
    api.sfx('rootSnap', api.pan(x)); api.shake(3);
    for (let i = 0; i < 9; i++) api.crumb(x + rnd.range(-12, 12), y + rnd.range(-22, 4), [0.34, 0.24, 0.17]);
    for (let i = 0; i < 2; i++) dust(near(b, c.i).k, 0.4);
  }
  const near = (b, i) => b.cells.find(q => q.i === i) || b.cells[0];
  // Где на поле нижний конец корня
  const tip = (b, c) => [b.x + c.q[0] * Math.cos(b.a) - c.q[1] * Math.sin(b.a), b.y + c.q[0] * Math.sin(b.a) + c.q[1] * Math.cos(b.a)];
  Z.tip = tip;
  // Больше ничто не держит: падает
  function release(G, b) {
    const h = b.hang;
    if (!h) return;
    b.hang = null; b.cords = h.cords; for (const c of b.cords) c.cut = c.cut || 0.001;
    b.w += b.spin * 0.7; b.vx += Math.sign(b.x - PX) * 14; b.t = 0; b.hot = 1;
    api.sfx('rockFall', api.pan(b.x), Math.min(1, b.n / 9)); api.shake(3 + Math.min(7, b.n));
    bleed(G, b);
  }
  // Из места отрыва плещет лава, а был внутри карман (hot) — бежит несколько секунд. У той, что висит, — когда оборвётся
  function bleed(G, b) {
    if (!b.torn) return;
    const { ids, hot } = b.torn;
    b.torn = null; lick(G, ids);
    if (hot != null && !G.geode.wake && !AK.GeodeTricks.wait(G, hot)) wound(G, hot);
  }
  function hanging(G, b, dt) {
    const h = b.hang, g = G.geode, x = b.x, y = b.y, a = b.a;
    for (const c of h.cords) if (c.cut) c.cut += dt; else if (c.from >= 0 && !holds(g.cells[c.from])) snap(G, b, c); // выбили камень, за который он держался
    h.t += dt;
    swing(b, 0, b);
    if (dt > 0) { b.vx = (b.x - x) / dt; b.vy = (b.y - y) / dt; b.w = (b.a - a) / dt; }
    b.hot = Math.max(0.16 + 0.1 * Math.sin(g.t * 5), b.hot - dt * 0.8);
    // прицельный мяч уже летит — корни подождут: где прицел показал глыбу, там она и будет. Ждут и тогда, когда бить нечем: мяч на ракетке или в мурене
    const free = G.balls.filter(q => !q.stuck && !q.grip);
    if (free.length && !free.some(q => q.precise)) h.next -= dt;
    h.tense = clamp(1 - h.next / 0.7, 0, 1);
    if (h.tense > 0 && rnd() < dt * 22 * h.tense) dust(rnd.pick(b.cells).k, 0.15);
    if (h.next <= 0) { const c = h.order.map(i => h.cords[i]).find(c => c && !c.cut); if (c) snap(G, b, c); }
    if (!tied(h).length) release(G, b);
  }
  // Пропали куски ids — с соседей осыпается корка
  function bare(g, ids) { for (const i of ids) for (const [j] of CELLS[i].near) if (g.skin[j] >= 1 && CELLS[j].layer > 0) g.peel[j] = 1; }
  // Щебень: мелкие кусочки камня из точек (sx, sy) его картинки; только для красоты
  function dust(k, q = 1) {
    const c = CELLS[k.pz.geo], list = AK.G.geode.chips;
    for (let i = 0, n = Math.round(7 * q); i < n; i++) {
      const a = rnd.range(0, TAU), r = k.rad * rnd.range(0.2, 0.75), x = Math.cos(a) * r, y = Math.sin(a) * r;
      list.push({ x: k.x + x, y: k.y + y, sx: c.x + x, sy: c.y + y, vx: Math.cos(a) * rnd.range(20, 110) + (k.vx || 0) * 0.5, vy: Math.sin(a) * 90 - rnd.range(30, 150), a: rnd.range(0, TAU), w: rnd.range(-9, 9), r: rnd.range(1.7, 4.2), t: 0, max: rnd.range(0.8, 1.6), layer: c.layer });
    }
    if (list.length > 150) list.splice(0, list.length - 150);
  }

  // Где кусок c тела b в пространстве (и в будущем, через dt с, пока тело ещё в воздухе)
  const spot = { x: 0, y: 0, a: 0, ca: 1, sa: 0 }, poly = [];
  function at(b, dt = 0) { if (b.hang) { swing(b, dt, spot); spot.ca = Math.cos(spot.a); spot.sa = Math.sin(spot.a); return spot; } if (b.afloat) dt = 0; spot.x = b.x + b.vx * dt; spot.y = b.y + b.vy * dt + FALL_G * dt * dt / 2; spot.a = b.a + b.w * dt; spot.ca = Math.cos(spot.a); spot.sa = Math.sin(spot.a); return spot; }
  function shape(b, c, s) {
    const v = c.poly;
    poly.length = v.length;
    for (let i = 0; i < v.length; i += 2) { const x = v[i] - b.x0, y = v[i + 1] - b.y0; poly[i] = s.x + x * s.ca - y * s.sa; poly[i + 1] = s.y + x * s.sa + y * s.ca; }
    return poly;
  }
  // Задел ли круг (x, y, r) тело b через dt с
  function touch(b, x, y, r, dt) {
    const s = at(b, dt);
    if (Math.hypot(x - s.x, y - s.y) > b.r + r) return null;
    for (const c of b.cells) {
      const cx = s.x + c.dx * s.ca - c.dy * s.sa, cy = s.y + c.dx * s.sa + c.dy * s.ca;
      if (Math.hypot(x - cx, y - cy) > c.k.rad + r) continue;
      const h = P.circleVsPoly(x, y, r, shape(b, c, s), c.k.orient);
      if (h) { h.cell = c; return h; }
    }
    return null;
  }
  // Луч прицела: на каком расстоянии от (x, y) по (dx, dy) мяч, летящий со скоростью speed, встретит падающую глыбу
  Z.aim = (G, x, y, r, dx, dy, from, d, speed) => {
    let best = null, end = d;
    for (const b of G.geode.falls) {
      if ((b.wet && !b.afloat) || b.over) continue;
      for (let s = from; s < end; s += 6) if (touch(b, x + (s - from) * dx, y + (s - from) * dy, r, s / speed)) { end = s; best = b; break; }
    }
    Z.met = end;
    return best;
  };

  // Куски list тела b разлетаются от удара в (px, py)
  function burst(G, b, list, h) {
    const s = at(b), boom = [];
    for (const c of list) {
      const { k } = c;
      k.x = s.x + c.dx * s.ca - c.dy * s.sa; k.y = s.y + c.dx * s.sa + c.dy * s.ca; k.ang = s.a;
      k.vx = b.vx + (c.dx * s.ca - c.dy * s.sa) * 1.6; k.vy = b.vy * 0.4 - 60; k.w = b.w;
      if (c.star) take(G, k);
      api.debris(k, 0, 0, { x: h.px, y: h.py });
      if (k.kind === 'explosive') { boom.push([k.x, k.y]); if (b.torn) b.torn.hot = null; } // карман рванул здесь — из места отрыва уже не потечёт
    }
    for (const [x, y] of boom) api.explode(x, y, 'brick', 0);
  }
  // Обычный удар по висящей: отлетает кусок, в который попал мяч, и треть остальных — те, что рядом. true — если от неё ещё что-то осталось
  function chip(G, b, h) {
    const c0 = h.cell, far = c => Math.hypot(c.dx - c0.dx, c.dy - c0.dy), hit = b.cells.slice().sort((p, q) => far(p) - far(q)).slice(0, Math.ceil(b.cells.length / 3) + 1);
    const off = new Set(hit), left = b.cells.filter(c => !off.has(c));
    // что больше ни за один корень не держится — рассыпается тоже
    const kept = new Set(tied(b.hang).map(c => c.i).filter(i => left.some(c => c.i === i)));
    for (const i of kept) for (const [j] of CELLS[i].near) if (left.some(c => c.i === j)) kept.add(j);
    if (kept.size < 3) return false;
    for (const c of left) if (!kept.has(c.i)) off.add(c);
    const list = [...off], pts = 60 * list.length;
    burst(G, b, list, h);
    b.cells = b.cells.filter(c => !off.has(c)); b.n = b.cells.length;
    if (b.gem && off.has(b.gem)) b.gem = null;
    for (const c of b.hang.cords) if (!c.cut && !kept.has(c.i)) c.cut = 0.001;
    G.score += pts; api.popup(h.px, pts, list.length, [1, 0.8, 0.35], h.py);
    api.shake(5); api.sfx('shatter', api.pan(h.px), Math.min(0.6, list.length / 9)); api.sparks(h.px, h.py, 18, [1, 0.85, 0.5], 380); api.dust(h.px, h.py, 40, [0.5, 0.46, 0.5]);
    return true;
  }
  // Мяч разбил падающую или висящую глыбу: рассыпается вся
  function shatter(G, b, ball, h) {
    const g = G.geode, s = at(b), pts = 60 * b.n;
    b.over = true;
    burst(G, b, b.cells, h);
    at(b);
    G.score += pts; api.popup(s.x, pts, b.n, [1, 0.8, 0.35], s.y);
    api.wave(s.x, s.y, 120 + b.r, false); api.shake(6 + b.n * 0.5); api.sfx('shatter', api.pan(s.x), Math.min(1, b.n / 10));
    api.sparks(h.px, h.py, 30, [1, 0.85, 0.5], 460);
    api.dust(s.x, s.y, 40 + b.r, [0.5, 0.46, 0.5]);
    g.smashed = (g.smashed || 0) + 1;
  }
  // Жемчужина у игрока
  function take(G, k) {
    const f = G.focus;
    if (!f || f.gem !== k || k.got) return;
    k.got = true; G.geode.gem = 1;
    api.sparks(k.x, k.y, 40, [1, 0.95, 0.9], 420); api.sfx('chime', api.pan(k.x));
    AK.Focus.charge(G, k);
  }
  Z.gem = G => !!G.focus.gem?.got;

  // Мяч и падающие глыбы (game.js updateBall): true — ударился
  Z.ball = (G, b) => {
    for (const f of G.geode.falls) {
      if (f.over || (f.wet > 0.2 && !f.afloat)) continue;
      const h = touch(f, b.x, b.y, b.r, 0);
      if (!h) continue;
      b.x += h.nx * h.pen; b.y += h.ny * h.pen;
      const s = at(f), rx = h.px - s.x, ry = h.py - s.y;
      const aimed = b.precise, push = Math.hypot(b.vx, b.vy) / 540;
      P.resolve(b, b.r, h.nx, h.ny, f.vx - f.w * ry, f.vy + f.w * rx, 0.97, 0.2, 0.4);
      b.precise = false;
      if (f.hang && !aimed && chip(G, f, h)) { jolt(f, -h.nx * 46 * push, -h.ny * 60 * push, (rx * -h.ny + ry * h.nx) / f.r * 0.9 * push); return true; }
      if (f.pumice) { AK.GeodeTricks.bounce(G, f, b, h); return true; }
      shatter(G, f, b, h);
      return true;
    }
    return false;
  };

  // ---------- Удары ----------
  // Удар расшатал долю
  function wear(g, i) {
    const c = CELLS[i], b = g.lobes[c.lobe];
    if (b) b.wear = Math.min(1, b.wear + (c.near.some(([j]) => CELLS[j].lobe !== c.lobe) ? EDGE : MID));
    g.dirty = true;
  }
  // Кусок треснул, но держится
  Z.hurt = (G, k) => {
    const g = G.geode, i = k.pz.geo;
    wear(g, i);
    g.fresh[i] = 1; if (g.skin[i] >= 1) g.peel[i] = 1; // верх отлетел
    dust(k, 0.5);
    kick(g, (k.x < PX ? 1 : -1) * 0.03);
    AK.GeodeTricks.hurt(G, k);
    api.sfx(k.kind === 'quartz' ? 'quartz' : 'rock', api.pan(k.x), k.note);
  };
  // Кусок разбит (destroyBrick)
  Z.broken = (G, k) => {
    const g = G.geode, i = k.pz.geo;
    if (AK.GeodeTricks.broken(G, k)) return; // то, что наросло
    wear(g, i);
    bare(g, [i]);
    kick(g, (k.x < PX ? 1 : -1) * 0.05);
    if (k === G.focus?.gem) take(G, k);
    if (k.kind === 'quartz') { api.sfx('quartzBreak', api.pan(k.x), k.note); for (let n = 0; n < 10; n++) { const a = rnd.range(0, TAU); g.crumbs.push(spark(k.x + Math.cos(a) * 12, k.y + Math.sin(a) * 12, Math.cos(a), Math.sin(a))); } }
    dust(k);
  };
  // Осколок света: вылетает из разбитого кристалла и медленно гаснет
  const spark = (x, y, dx, dy) => ({ x, y, vx: dx * rnd.range(30, 140), vy: dy * rnd.range(30, 140) - 30, t: 0, max: rnd.range(0.9, 2.2), ph: rnd.range(0, TAU), s: rnd.range(1.2, 2.6) });
  // Карман с лавой рванул: из дыры льётся
  Z.burst = (G, k) => {
    const g = G.geode, c = CELLS[k.pz.geo];
    bare(g, [c.i]); g.dirty = true;
    if (g.wake) return;
    flood(G, k, c.x, c.y - k.rad * 0.6);
    api.sfx('forgeBreak', api.pan(k.x));
  };
  // Из камня k в точке (x, y) чертежа льётся лава
  function flood(G, k, X, Y) {
    const [x, y] = Z.put(X, Y), l = { from: [X, Y], type: 'lava', bare: true, k: { alive: false, x: k.x, y: k.y, world: k.world, pz: {} }, x, y, q: 0.85, t: 0, heat: 1, pour: POUR, acc: 0, tick: 0, drops: [], seed: rnd.range(0, TAU), wet: 0 };
    G.gears.push(l); G.geode.spill.push(l);
  }
  // Доля оторвалась вместе с карманом hot: лава бежит из места отрыва, из ближайшего камня, что остался
  function wound(G, hot) {
    const g = G.geode, h = CELLS[hot], far = c => Math.hypot(c.x - h.x, c.y - h.y);
    let c = null;
    for (const q of CELLS) if (holds(g.cells[q.i]) && (!c || far(q) < far(c))) c = q;
    if (!c) return;
    const k = g.cells[c.i], d = far(c) || 1, r = Math.min(k.rad * 0.6, d);
    flood(G, k, c.x + (h.x - c.x) / d * r, c.y + (h.y - c.y) / d * r);
    api.sfx('ignite', api.pan(k.x));
  }
  // Под аммонитом лежит бонус
  Z.shell = k => k.pz?.geo != null && ART.shells.includes(k.pz.geo);
  // Музыка полнеет, чем больше разбито
  const stage = G => Math.min(4, 1 + Math.floor(4 * Z.done(G)));
  Z.tune = G => { AK.A.scene('geode', { stage: G.geode.stage = stage(G) }); };
  // Мяч ударил статую: поёт золото
  Z.ring = (G, k, b) => {
    const g = G.geode;
    if (k.pz.cool > 0) return;
    k.pz.cool = 0.12; k.pz.ring = 1; g.warm = 1; G.score += 20;
    api.sparks(k.x, k.y, 8, [1, 0.8, 0.35], 260);
    api.sfx('gold', api.pan(k.x), k.pz.part % 8);
    if (b) g.touch = [b.x, b.y, 1];
  };

  // ---------- Шаг ----------
  Z.step = (G, dt) => {
    const g = G.geode;
    g.t += dt;
    if (g.again && G.focus) { G.focus.clean = false; if (g.cells[STAR].fell && !g.cells[STAR].got) G.focus.gem.lost = true; g.again = false; } // звезда за игру без потерь — только с целой глыбы
    if (g.wake) waking(G, dt); else rock(G, dt);
    AK.GeodeTricks.step(G, dt);
    // сердце бьётся тем чаще, чем меньше камня вокруг
    const free = 1 - Math.max(0, quartz(g) - KEEP) / (g.quartz - KEEP);
    g.free += (free - g.free) * (1 - Math.exp(-dt * 1.5));
    // бьётся в долю музыки. Свет — по тому, что слышно сейчас, а удар — по тому, что звучит в этот миг из оркестра: он
    // выйдет из динамика с той же задержкой
    const A = AK.A, clk = A.ready && A.playing && A.musicOn ? AK.Music.clock(A.now()) : null, was = g.thud, every = g.free > 0.5 ? 1 : 2;
    if (clk && clk.piece === 'geode') { g.beat = clk.beat / every % 1; g.thud = (AK.Music.clock(A.ctx.currentTime) || clk).beat / every % 1; }
    else g.thud = g.beat = (g.beat + dt / U.lerp(1.9, 0.94, g.free)) % 1;
    if (g.thud < was - 0.5 && !G.demo && G.state === 'play' && !g.hush) api.sfx('heart', 0, g.free);
    g.pulse = g.hush ? g.pulse * Math.exp(-dt * 4) : Math.exp(-g.beat * 7) + 0.6 * Math.exp(-Math.abs(g.beat - 0.22) * 12); // hush — замерло (обрыв)
    g.warm = Math.max(0, g.warm - dt * 1.2);
    if (g.touch && (g.touch[2] -= dt * 1.6) <= 0) g.touch = null;
    for (let i = 0; i < N; i++) {
      if (g.fresh[i] > 0) g.fresh[i] = Math.max(0, g.fresh[i] - dt * 2);
      if (g.peel[i] && g.skin[i] > 0) { // корка осыпается за полсекунды
        if (g.skin[i] >= 1) { dust(g.cells[i], 0.7); g.fresh[i] = 1; }
        g.skin[i] = Math.max(0, g.skin[i] - dt * 2.2);
      }
    }
    if (g.dirty && !g.wake) { g.dirty = false; settle(G); if (!G.demo && stage(G) !== g.stage) Z.tune(G); }
    for (const b of g.lobes) {
      const want = b.gone ? 0 : b.creak > 0 ? 1 : clamp((1.15 - b.load) * 1.1, 0, 0.75);
      b.heat += (want - b.heat) * (1 - Math.exp(-dt * 5));
      if (b.gone || b.creak <= 0) continue;
      b.creak -= dt;
      if (rnd() < dt * 40) { const c = CELLS.filter(q => q.lobe === b.l && alive(g, q.i)); if (c.length) dust(g.cells[rnd.pick(c).i], 0.2); }
      if (b.creak <= 0) { b.gone = true; const ids = CELLS.filter(q => q.lobe === b.l && alive(g, q.i)).map(q => q.i); if (ids.length) { const hot = ids.find(i => g.cells[i].kind === 'explosive'), f = drop(G, ids); f.torn = { ids, hot }; if (!f.hang) bleed(G, f); } }
    }
    for (const k of g.parts) {
      if (k.pz.ring > 0) k.pz.ring = Math.max(0, k.pz.ring - dt * 1.6);
      const c = COVER[k.pz.part];
      if (!k.ghost) { k.vis = Math.min(1, k.vis + dt * 2); if (c >= 0 && alive(g, c) && !g.cells[c].ghost) { k.ghost = true; k.vis = 0; } continue; } // снова заросло
      if (g.wake || (c >= 0 && alive(g, c)) || G.balls.some(b => !b.stuck && P.circleVsCircle(b.x, b.y, b.r + 3, k.x, k.y, k.circle))) continue;
      k.ghost = false; k.pz.ring = 1; g.warm = 1; G.score += 100;
      if (G.focus) G.focus.gridDirty = true;
      api.sfx('gold', api.pan(k.x), k.pz.part % 8);
    }
    for (const b of g.falls) if (!b.over) falling(G, b, dt);
    if (g.falls.some(b => b.over)) g.falls = g.falls.filter(b => !b.over);
    if (g.spill.length) {
      for (const l of g.spill) {
        if (g.sway?.live) [l.x, l.y] = Z.put(...l.from);
        if (l.pour > 0.5 && !g.cells.some(k => k.alive && Math.hypot(k.x - l.x, k.y - l.y + 14) < k.rad * 1.5)) l.pour = 0.5; // камень, из которого текло, отвалился
        if (l.pour <= 0 && !l.drops.length) l.over = true;
      }
      if (g.spill.some(l => l.over)) { G.gears = G.gears.filter(l => !l.over); g.spill = g.spill.filter(l => !l.over); }
    }
    for (const c of g.chips) { c.t += dt; c.vy += 760 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.w * dt; if (c.y > G.surfAt(clamp(c.x, G.L, G.R))) c.t = c.max; }
    if (g.chips.length) g.chips = g.chips.filter(c => c.t < c.max);
    for (const c of g.crumbs) { c.t += dt; c.vx *= Math.exp(-dt * 1.8); c.vy = c.vy * Math.exp(-dt * 1.8) - 14 * dt; c.x += c.vx * dt; c.y += c.vy * dt; }
    if (g.crumbs.length) g.crumbs = g.crumbs.filter(c => c.t < c.max);
  };
  // Из разорванной трещины плещет лава: пара капель
  function lick(G, ids) {
    const xs = ids.flatMap(i => CELLS[i].near.filter(([j]) => CELLS[j].lobe !== CELLS[i].lobe && alive(G.geode, j)).map(() => CELLS[i]));
    for (let n = 0; n < Math.min(4, xs.length); n++) { const c = rnd.pick(xs); const [x, y] = Z.put(c.x, c.y); for (let m = 0; m < 5; m++) api.goo(x + rnd.range(-14, 14), y + rnd.range(-14, 14), rnd.range(-90, 90), rnd.range(-160, 20), rnd.range(2, 4), [1, 0.42, 0.08]); }
  }
  function falling(G, b, dt) {
    const g = G.geode, p = G.paddle, Wt = AK.Water;
    if (b.hang) { hanging(G, b, dt); return; }
    b.t += dt; b.hot = Math.max(0, b.hot - dt * 0.7);
    if (b.cords) for (const c of b.cords) c.cut += dt;
    if (b.afloat) { AK.GeodeTricks.float(G, b, dt); return; } // пемза на воде
    if (!b.wet) b.vy += FALL_G * dt;
    else { b.wet += dt; if (b.soak) b.soak += dt; b.vy += SINK_G * dt; const k = Math.exp(-dt * 2.6); b.vx *= k; b.w *= k; if (b.vy > SINK_V) b.vy += (SINK_V - b.vy) * (1 - Math.exp(-dt * 5)); }
    b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
    if (b.x - b.r * 0.6 < G.L) { b.x = G.L + b.r * 0.6; b.vx = Math.abs(b.vx) * 0.3; }
    if (b.x + b.r * 0.6 > G.R) { b.x = G.R - b.r * 0.6; b.vx = -Math.abs(b.vx) * 0.3; }
    const low = b.y + b.r * 0.62, shore = G.surfAt(b.x);
    if (!b.wet && low > shore) { // плюхнулась
      b.wet = dt; b.vy *= 0.3; b.vx *= 0.5;
      const big = Math.min(1, b.n / 9);
      if (big > 0.3) api.slam(b.x); else if (Wt.on) Wt.splash(b.x, shore, 0.8, b.r);
      if (big > 0.6) for (const d of [-1, 1]) if (Wt.on) Wt.splash(b.x + d * b.r * 0.8, shore, 1, 22);
      if (Wt.on) { Wt.push(b.x, shore, 3 + 4 * big, b.r); Wt.add(RISE * b.n * (b.pumice ? 0.4 : 1)); }
      api.sfx('plunge', api.pan(b.x), big);
      if (b.pumice) { b.afloat = true; b.lie = b.a; }
      if (b.gem && G.focus && !b.gem.k.got) { G.focus.gem.lost = true; if (!G.demo) AK.UI.banner(AK.T('THE PEARL SANK'), AK.T('One star is lost: smash the boulder before it falls into the sea'), 2.6); }
    }
    // ракетка под глыбой
    if (!b.hit && !b.pumice && !g.wake && b.n > 1 && b.wet < 0.35 && touch(b, clamp(b.x, p.x - p.hw, p.x + p.hw), p.y, p.r + 2, 0)) { b.hit = true; api.stun({ x: b.x, y: p.y - p.r, col: [0.6, 0.6, 0.7] }); }
    if (b.y - b.r > G.H + AK.Deep.depth) b.over = true;
  }

  // ---------- Пробуждение ----------
  // Последний кристалл разбит. Остатки кристаллов лопаются, доли одна за другой падают в море, конёк открывает глаза,
  // распрямляет хвост, делает круг по полю, ныряет и уходит вглубь, за нижний край экрана. T — вехи, с; wake.end — когда не видно
  // уже ни хвоста, ни мальков: на высоком экране воды под полем много, плыть дольше.
  const T = Z.T = { eye: 1.7, up: 2.7, swim: 4.1, dive: 0 };
  Z.wake = G => {
    const g = G.geode;
    pose(g, 0, cur);
    if (g.sway) { // откуда поплывёт: глыба висела ниже и чуть наклонилась
      g.sway.live = false;
      const [x, y] = Z.put(...NECK); lead[0] = x - NECK[0]; lead[1] = y - NECK[1]; lead[2] = cur.a;
    }
    g.wake = { t: 0, next: 0, order: [], eye: 0, up: 0, in: false, end: leaves(G.H + AK.Deep.depth) };
    for (const b of g.falls) release(G, b);
    AK.GeodeTricks.wake(G);
    for (const k of g.cells) if (k.alive && k.kind === 'quartz') api.destroy(k, (k.x - SX) * 3, (k.y - SY) * 3, 600, true);
    // сначала нижние доли, корни сдаются последними
    g.wake.order = g.lobes.filter(b => !b.gone).sort((a, b) => center(g, b.l)[1] - center(g, a.l)[1]);
    api.wave(...Z.put(SX, SY), 420, false);
    return g.wake.end;
  };
  function waking(G, dt) {
    const g = G.geode, w = g.wake, was = w.t;
    w.t += dt;
    const past = x => was < x && w.t >= x;
    if (w.t > 0.35 + w.next * 0.32 && w.next < w.order.length) {
      const b = w.order[w.next++]; b.gone = true;
      const ids = CELLS.filter(q => q.lobe === b.l && alive(g, q.i)).map(q => q.i);
      if (ids.length) { drop(G, ids, true); api.sfx('rockFall', api.pan(CELLS[ids[0]].x), 0.5); api.shake(4); }
    }
    w.eye = smooth(clamp((w.t - T.eye) / 0.5, 0, 1)); w.up = smooth(clamp((w.t - T.up) / 1.5, 0, 1));
    if (past(T.eye)) { api.sfx('awake'); api.wave(...Z.put(SX, SY), 300, true); }
    for (const k of g.parts) k.ghost = true;
    if (w.t > T.swim && (w.drip = (w.drip || 0) + dt) > 0.02) { // за ним сыплются искры
      w.drip = 0;
      const a = rnd.range(0, TAU), q = Z.path(w.t, rnd.range(60, 380));
      g.crumbs.push(spark(q.x + rnd.range(-22, 22), q.y + rnd.range(-22, 22), Math.cos(a) * 0.4, Math.sin(a) * 0.4));
    }
    const s = Z.path(w.t);
    const wet = s.y > G.surfAt(clamp(s.x, G.L, G.R));
    if (wet !== w.in) { w.in = wet; if (w.t > T.swim) { api.slam(s.x); api.sfx('splash', 0.8, api.pan(s.x)); } }
    if (wet && w.t > T.swim && rnd() < dt * 34) { const q = Z.path(w.t, rnd.range(-60, LONG)); if (q.y > G.surfAt(clamp(q.x, G.L, G.R)) + 20) AK.Deep.bubble(q.x + rnd.range(-30, 30), q.y, rnd.range(1.5, 4.5)); } // в воде за ним бегут пузыри
  }
  // Путь конька: от того места, где он спал, вверх, кругом по полю и в море. Плывёт, вытянувшись вдоль пути, головой вперёд,
  // брюшком внутрь круга, — поэтому ему ни разу не надо разворачиваться боком. TRACK — точки через STEP px и направление в них
  const NECK = [SX + ART.bone[0][0], SY + ART.bone[0][1]], STEP = 5, TRACK = [], V = 410, DASH = 150; // DASH — на столько px/с быстрее он уходит вглубь
  (() => {
    const L = [NECK, [NECK[0] - 1, NECK[1] - 36], [348, 158], [262, 142], [160, 214], [116, 366], [176, 530], [324, 604], [490, 546], [566, 396], [506, 248], [380, 200], [270, 288], [244, 470], [286, 670], [322, 880], [352, 1090], [366, 1320], [348, 1600], [330, 1900], [344, 2300], [344, 2800]];
    let px = L[0][0], py = L[0][1], left = 0;
    TRACK.push([px, py, -Math.PI / 2]);
    for (let i = 0; i + 1 < L.length; i++) for (let k = 1; k <= 60; k++) {
      const f = k / 60, [a, b, c, d] = [L[Math.max(0, i - 1)], L[i], L[i + 1], L[Math.min(L.length - 1, i + 2)]];
      const [x, y] = [0, 1].map(n => 0.5 * (2 * b[n] + (c[n] - a[n]) * f + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * f * f + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * f ** 3));
      const l = Math.hypot(x - px, y - py), dir = Math.atan2(y - py, x - px);
      while (left + l >= STEP * TRACK.length) { const q = (STEP * TRACK.length - left) / l, was = TRACK[TRACK.length - 1][2]; TRACK.push([px + (x - px) * q, py + (y - py) * q, was + Math.atan2(Math.sin(dir - was), Math.cos(dir - was))]); }
      left += l; px = x; py = y;
    }
  })();
  const gone = t => { const q = Math.max(0, t - T.swim), u = Math.max(0, t - T.dive); return 16 * smooth(clamp((t - T.up) / 1.4, 0, 1)) + V * (q < 1.6 ? q * q / 3.2 : q - 0.8) + DASH * (u < 1 ? u * u / 2 : u - 0.5); };
  const when = (t0, y, back = 0) => { let t = t0; while (t < 20 && TRACK[clamp(((gone(t) - back) / STEP) | 0, 0, TRACK.length - 1)][1] < y) t += 0.05; return t; }; // когда точка тела в back px от шеи опустится до y
  T.dive = 99; T.dive = when(T.swim + 3, 800);
  const LONG = ART.bone.reduce((s, [x, y], i, l) => s + (i ? Math.hypot(x - l[i - 1][0], y - l[i - 1][1]) : 0), 0) * 1.12;
  const leaves = floor => when(T.dive, floor + 60, 520); // последний малёк держится в 520 px позади
  // Где на пути точка тела, что отстаёт от шеи на back px, в момент t пробуждения: x, y, a — куда плывёт, d — сколько шея уже проплыла
  const pos = { x: 0, y: 0, a: 0, d: 0, go: 0 }, lead = [0, 0, 0]; // lead — насколько ниже и под каким углом он висел: путь начинается оттуда
  Z.path = (t, back = 0) => {
    const d = gone(t), q = (d - back) / STEP;
    pos.d = d; pos.go = smooth(clamp((t - T.swim) / 1.2, 0, 1));
    if (q <= 0) { pos.a = lead[2] - Math.PI / 2; pos.x = NECK[0] + lead[0] + q * STEP * Math.cos(pos.a); pos.y = NECK[1] + lead[1] + q * STEP * Math.sin(pos.a); return pos; }
    const i = Math.min(TRACK.length - 2, q | 0), f = Math.min(1, q - i), a = TRACK[i], b = TRACK[i + 1];
    const k = 1 - smooth(clamp(q * STEP / 330, 0, 1));
    pos.x = U.lerp(a[0], b[0], f) + lead[0] * k; pos.y = U.lerp(a[1], b[1], f) + lead[1] * k; pos.a = U.lerp(a[2], b[2], f) + lead[2] * k;
    return pos;
  };
  Z.TRACK = TRACK;
  // Чем действуют сюрпризы (geode-tricks.js)
  Z.tools = { holds, drop, shatter, dust, spark, wound, rnd, get api() { return api; } };
})(window.AK);
