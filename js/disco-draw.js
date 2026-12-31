'use strict';
// Как выглядит «Последний танец» (правила — disco.js, шейдеры — disco-gl.js, disco-works.js и disco-mech.js): что сейчас горит в
// зале, какие зеркала на месте, как ходит механизм шкатулки, где летят осколки, ключ. Без картинок (страница с диска, файлы ещё едут)
// шар рисуется простыми плитками.
(function (AK) {
  const { U } = AK, { clamp, TAU, lerp, smooth } = U;
  const D = AK.Disco, Q = AK.DiscoGL, R = AK.R, { X, Y, N, CEIL: TOP, BELTS, ROUND, PLATES, RING, CORE } = D, RAD = D.R;
  const W = AK.DiscoDraw = {};
  const byte = v => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
  const diff = a => a - TAU * Math.round(a / TAU);
  const ready = () => R.discoReady;
  const ease = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  // своё постоянное «случайное» число каждого зеркала
  const own = (i, k) => U.hash(i, k, 11);

  // Пятна — от тех прожекторов, чья сейчас очередь (lightshow.js): от всех десяти они слились бы. До шара им далеко, поэтому хватает направления.
  // Горят пятна только от зеркал, на которые попал луч: сдвинулся он — от мяча качнулся прожектор — и его пятен на стенах нет
  const FRONT = 2.6, HIGH = 3.4;
  const e = {
    v0: 0, v1: 960, t: 0, phi: 0, on: 0, black: 0, dawn: 0, n: 0, l: new Float32Array(Q.LAMPS * 3), bm: new Float32Array(Q.LAMPS * 4), c: new Float32Array(Q.LAMPS * 3), nb: 0, b: new Float32Array(Q.BALLS * 4), bc: new Float32Array(Q.BALLS * 3),
    sea: [0, 0, 0], lamp: [0, 0, 0], ball: [0, 0, 0], lens: new Float32Array(4), warp: [0, 0], inside: new Float32Array(4), mid: [X, Y], lean: [1, 0], lu: new Float32Array(Q.LAMPS * 3), bu: new Float32Array(Q.LAMPS * 4), dx: 0, dy: 0, show: 0, rain: 0,
    // шкатулка: как стоит механизм (disco-works.js), свет зала и прожекторы для металла; лампа внутри — карта и цвет
    wk: { seen: false, run: 0, frame: [1, 0, 0, 0, 1, 0, 0, 0, 1], zoom: 1, has: 0, gears: [], loose: [], core: 0, snap: 0, twist: 0, pinch: 0, lamp: 0, pulse: 0, warm: [1, 0.66, 0.3], hall: 0, shell: 1, wheel: true }, mo: [0, 0, 0], mc: new Float32Array(16), lc: [0, 0, 0], bend: 0, haze: 0,
  };
  const WIDE = 0.98;                             // полуширина луча у шара, в радиусах шара
  const away = q => Math.hypot(e.mid[0] - q.bx, e.mid[1] - q.by);
  const shone = g => (g.stage === 'fall' ? ease((g.at - D.SHOW.peel[0]) / (D.SHOW.peel[1] - D.SHOW.peel[0])) : g.stage === 'ring' && !(g.wake && g.wake.t > D.T.burst) ? 1 : 0); // сколько скорлупы осыпалось
  function scene(G, t) {
    const g = G.disco, w = g.wake, on = g.lit * (1 - g.out) * (w ? (w.t < D.T.burst ? 1 - ease(w.t / D.T.black) : ease((w.t - D.T.burst) / 0.6)) : 1);
    e.on = on; e.black = w && w.t < D.T.burst ? ease(w.t / D.T.black) : 0; e.v0 = R.top; e.v1 = R.bottom; e.t = t; e.phi = g.phi % TAU;
    [e.mid[0], e.mid[1]] = D.mid(g); const lean = D.lean(g); e.lean[0] = Math.cos(lean); e.lean[1] = Math.sin(lean);
    e.dawn = w ? ease((w.t - D.T.burst - 0.3) / 3.6) : 0;
    e.rain = AK.Disco.Guests.rainbow(g);
    e.n = 0;
    const whole = w ? w.t > D.T.burst : g.stage !== 'ring'; // скорлупы нет — и зайчики бросать некому
    if (whole && g.out < 0.98) for (const q of G.spots) {
      const th = Math.atan2(e.mid[1] - q.by, e.mid[0] - q.bx), off = away(q) * Math.sin(q.a - th) / RAD;
      if (q.helm > 0.02 || !q.duty || !(q.soft > 0.08) || Math.abs(off) > 1.1 + WIDE || e.n >= Q.LAMPS) continue;
      const z = q.row < 0 ? HIGH : FRONT, x = (q.bx - e.mid[0]) / 100, y = (e.mid[1] - q.by) / 100, l = Math.hypot(x, y, z), n = e.n++, i = n * 3;
      e.l[i] = x / l; e.l[i + 1] = y / l; e.l[i + 2] = z / l;
      e.bm[n * 4] = -Math.sin(th); e.bm[n * 4 + 1] = -Math.cos(th); e.bm[n * 4 + 2] = off; e.bm[n * 4 + 3] = WIDE;
      const k = 2.1 * q.soft * on * (1 - 0.6 * e.dawn), m = q.c; // в финале зал залит рассветом: пятнам хватает и меньшего
      for (let j = 0; j < 3; j++) e.c[i + j] = k * (0.08 + 0.92 * m[j] ** 1.4);
    }
    // в темноте лампа одна — мяч: пятна бегут от него
    if (g.out > 0.02 && whole) for (const b of G.balls) {
      if (b.grip || e.n >= Q.LAMPS) continue;
      e.bm.set([0, 0, 0, 9], e.n * 4);
      const x = (b.x - e.mid[0]) / 100, y = (e.mid[1] - b.y) / 100, z = 0.9, l = Math.hypot(x, y, z), i = e.n++ * 3, k = 3.4 * g.out / (0.7 + 0.12 * l * l);
      e.l[i] = x / l; e.l[i + 1] = y / l; e.l[i + 2] = z / l; e.c[i] = k; e.c[i + 1] = 0.9 * k; e.c[i + 2] = 0.72 * k;
    }
    // те же лампы, какими они были бы, виси шар ровно (disco-gl.js u_lean)
    const [c0, s0] = e.lean;
    for (let n = 0; n < e.n; n++) for (const [to, from, i] of [[e.lu, e.l, n * 3], [e.bu, e.bm, n * 4]]) {
      to[i] = from[i] * c0 + from[i + 1] * s0; to[i + 1] = from[i + 1] * c0 - from[i] * s0; to[i + 2] = from[i + 2]; if (to === e.bu) to[i + 3] = from[i + 3];
    }
    // мячи отражаются в зеркалах
    e.nb = 0;
    for (const b of G.balls) {
      if (b.grip?.hide || e.nb >= Q.BALLS) continue;
      const i = e.nb++;
      e.b.set([(b.x - X) / 100, (Y - b.y) / 100, 0.35, 1], i * 4); e.bc.set(b.nova > 0 ? [1.5, 0.8, 0.4] : [0.9, 1, 1.1], i * 3);
    }
    // три света зала
    let mr = 0, mg = 0, mb = 0;
    for (let i = 0; i < e.n; i++) { mr += e.c[i * 3]; mg += e.c[i * 3 + 1]; mb += e.c[i * 3 + 2]; }
    warm(G);
    const live = 0.045, tint = e.wk.warm, sea = lerp(0.62, 0.52, on) * (1 - 0.45 * g.out) + 0.9 * e.dawn, up = e.dawn, hot = shone(g) * (0.55 + 0.5 * g.glow) * (w ? 1 - ease(w.t / D.T.black) : 1);
    const black = w && w.t < D.T.burst ? 1 - 0.93 * ease(w.t / D.T.black) : 1;
    e.sea[0] = lerp(0.10, 1.10, up) * sea * black; e.sea[1] = lerp(0.46, 0.74, up) * sea * black; e.sea[2] = lerp(0.60, 0.50, up) * sea * black;
    const f = on * 0.95; e.lamp[0] = 1.0 * f; e.lamp[1] = 0.50 * f; e.lamp[2] = 0.20 * f;
    const heat = hot * (0.80 + 0.30 * e.wk.pulse); e.ball[0] = (mr * live + 0.95 * tint[0] * heat) * black; e.ball[1] = (mg * live + 0.95 * (0.05 + 0.86 * tint[1]) * heat) * black; e.ball[2] = (mb * live + 0.95 * (0.06 + 0.80 * tint[2]) * heat) * black;
    box(G, t, on, black);
    const h = holed(g);
    e.show = h; e.lens.set([e.mid[0], e.mid[1], (66 * h) ** 2, 0]); // шкатулка гнёт пространство: стена за ней выворачивается
    // завод стягивает пятна к шару и закручивает
    const s = g.breath * (g.now?.n > 1 ? 1.25 : 1);
    e.warp[0] = 0.75 * s; e.warp[1] = 1.5 * s;
    const j = g.shake * g.shake * 2.2; // шар вздрагивает от удара
    const pull = g.stage === 'fall' ? clamp((g.at - D.SHOW.creak) / (D.SHOW.snap - D.SHOW.creak), 0, 1) * (g.at < D.SHOW.snap ? 1.6 : 0) : 0; // цепь трещит — и он дрожит на ней
    e.dx = e.mid[0] - X + j * Math.sin(t * 61) + pull * Math.sin(t * 53); e.dy = e.mid[1] - Y + j * Math.sin(t * 47 + 1) + pull * Math.sin(t * 71);
  }
  // Насколько видна шкатулка без скорлупы, 0…1: пока цел шар, её рисует сам шар
  function holed(g) {
    if (g.wake) return g.stage === 'ring' && g.wake.t < D.T.burst ? 1 : 0;
    return g.stage === 'ring' ? 1 : g.stage === 'fall' ? ease(g.at / 0.4) : 0;
  }
  // Сердце: чем меньше у шара здоровья, тем оно краснее, — и с ним весь его свет: на стенах, в трещинах, на шестернях
  const HEAT = [[0, 1, 0.66, 0.28], [0.50, 1, 0.52, 0.18], [0.78, 1, 0.30, 0.09], [1, 1, 0.10, 0.045]];
  let heat = 0, heated = 0;
  function warm(G) {
    const g = G.disco, back = g.wake && g.wake.t > D.T.burst, k = back ? 0 : 1 - D.health(G), w = e.wk.warm;
    heat += (k - heat) * (g.t < heated || g.wake ? 1 : 1 - Math.exp((heated - g.t) * 2.5)); heated = g.t; // краснеет не рывком
    const i = heat < HEAT[1][0] ? 0 : heat < HEAT[2][0] ? 1 : 2, a = HEAT[i], b = HEAT[i + 1], u = clamp((heat - a[0]) / (b[0] - a[0]), 0, 1);
    for (let c = 0; c < 3; c++) w[c] = lerp(a[c + 1], b[c + 1], u);
    e.wk.pulse = D.pulse(g);
  }
  // Что внутри: как ходит механизм и куда светит его сердце
  function box(G, t, on, black) {
    const g = G.disco, w = g.wake, back = w && w.t > D.T.burst, ring = g.stage === 'ring' && !back, bare = shone(g), breath = g.breath, k = e.wk;
    const jam = g.now?.choke ? 0.35 + 0.65 * ease((g.now.t - D.WARN - D.LONG) / 0.8) : 1, end = w ? (back ? 0 : 1 - ease(w.t / D.T.black)) : 1; // заклинило — сердце пропустило удар; в финале гаснет
    const lamp = g.lit * (0.80 + 0.42 * k.pulse) * jam * end * (1 + 0.35 * breath + 0.25 * g.pain + 0.8 * g.flare * g.flare); // весь свет шкатулки бьётся вместе с ним
    const q = g.inside[0], u = q ? clamp(q.t / q.T, 0, 1) : 0, open = (N - g.left) / N;
    // Пространство внутри скручивается от завода, от мяча у сердца и от лопнувшего витка: всё сцеплённое вместе
    const dive = q?.core ? (q.back ? 1 - u : Math.sin(Math.PI * 0.5 * u)) : 0, sway = 0.5 * (1 - g.snap) * Math.sin(g.snap * 14) * (g.snap < 1 ? 1 : 0), coils = clamp(g.core - (CORE - 3), 0, 3);
    let has = 0; for (const o of g.gears) if (o.hp > 0 && !o.move) has |= 1 << o.at;
    Object.assign(k, { seen: open > 0 || bare > 0, run: g.run, frame: D.frame(g), plumb: D.plumb(g), zoom: D.zoom(g), has: has >>> 0, gears: g.gears, loose: g.loose, core: back ? 3 : coils, snap: g.snap < 1 && g.core >= CORE - 3 ? Math.max(0.001, g.snap) : 0, twist: 0.75 * breath + 0.7 * dive + sway, pinch: 0.22 * breath + 0.26 * dive, lamp, hall: lerp(0.34, 0.8, Math.max(bare, open)), shell: 1 - bare, wheel: back || g.stage !== 'ring' });
    const deep = q?.core ? Math.max(0.55, Math.hypot(q.at.x - e.mid[0], q.at.y - e.mid[1]) / RING) : 1, show = q ? (q.back ? (1 - u) * 6 : q.core ? u * 8 : Math.min(u * 8, (1 - u) * 8)) : 0; // глубже — меньше: он дальше от нас, а пространство сжато
    e.inside.set(q ? [(q.at.x - e.mid[0]) / RAD, (e.mid[1] - q.at.y) / RAD, Math.min(1, show), 0.068 * deep] : [0, 0, 0, 0]);
    const far = lerp(0.35, 1, bare); // сквозь дыры прожекторы достают до механизма слабо
    for (let i = 0; i < 3; i++) e.mo[i] = (0.42 * e.sea[i] + 0.16 * e.lamp[i] + 0.35 * e.ball[i]) * (0.55 + 0.45 * far) + 0.012 * black;
    e.mc.fill(0);
    let n = 0;
    for (const s of G.spots) if (s.duty && s.soft > 0.08 && s.helm < 0.02 && n < 4) { const k = (1.15 - 0.3 * bare) * s.soft * on * far, i = n++ * 4; for (let c = 0; c < 3; c++) e.mc[i + c] = k * (0.06 + 0.94 * s.c[c] ** 1.4); e.mc[i + 3] = Math.atan2(e.mid[1] - s.by, s.bx - e.mid[0]); }
    for (const o of g.orbit) if (n < 4) { const i = n++ * 4, v = 0.45 * ease(g.at / 1.5); e.mc.set([v, 0.86 * v, 0.66 * v, Math.atan2(e.mid[1] - o.b.y, o.b.x - e.mid[0])], i); } // мяч кружит — и блик бежит по колёсам
    // свет наружу: чем больше дыр, тем слабее каждая, иначе зал пересвечен. В темноте он главный
    const holes = D.broken(g), out = lamp * lerp((1.7 + 0.35 * g.out) / (1 + 0.9 * open) / (1 + 0.5 * holes), 0.66 / (1 + 0.8 * holes), bare) * (open > 0 || bare > 0 ? 1 : 0) * (1 + 0.35 * heat); // красный глазу темнее золотого
    const room = out * (0.90 + 0.22 * k.pulse) / (0.80 + 0.42 * k.pulse); // стены дышат мягче, чем само сердце
    for (let c = 0; c < 3; c++) e.lc[c] = k.warm[c] * room;
    e.haze = lerp(0.72 / (1 + 0.8 * open), 0.32, bare);
    e.bend = 0.42 + 1.1 * breath + (q?.core ? 0.8 * Math.sin(Math.PI * u) : 0);
  }

  // ---------- Таблица зеркал ----------
  // Когда зеркало сорвётся в обвале и когда вернётся в финале, с
  const falls = i => D.peel(PLATES[i]), FLY = 1.5, back = i => 0.15 + 1.5 * own(i, 2), HOME = 0.95;
  function table(g) {
    const s = R.discoState(), w = g.wake;
    for (const p of PLATES) {
      const i = p.id, a = (p.b * ROUND + p.i) * 4;
      let hp = g.hp[i] / 2, cut = g.gone[i]; // второе число у дыры — сколько её рёбер уже нет: каркас уходит вслед за зеркалами
      if (g.stage === 'fall' && g.at > falls(i)) { hp = 0; cut = 1; }
      if (g.stage === 'ring' && !w) { hp = 0; cut = 1; }
      if (w) { const home = w.t > D.T.burst + back(i) + HOME; hp = home ? 1 : 0; cut = home ? 0 : 1; }
      s[a] = byte(hp); s[a + 1] = byte(w && hp ? clamp(1 - (w.t - D.T.burst - back(i) - HOME) * 2, 0, 1) * 0.6 : hp ? g.hot[i] : g.stage === 'fall' ? clamp((g.at - Math.max(D.SHOW.peel[0], falls(i)) - 0.15) / 0.5, 0, 1) : 0); s[a + 2] = byte(cut); s[a + 3] = i === g.gold && !g.got ? 255 : g.now?.cells?.includes(i) ? 100 : 0;
    }
  }
  // До начала кадра (draw.js): пятна
  W.prepare = (G, t) => {
    scene(G, t);
    if (!ready()) { R.discoArt(); return null; }
    table(G.disco);
    AK.GuestsDraw.prepare(G);
    R.discoPrepare(e);
    return e;
  };
  W.lit = G => (G.disco.wake && G.disco.wake.t < D.T.burst ? 1 - e.black : e.on); // горят ли прожекторы (lamps-draw.js)
  W.env = e;

  // Лучи прожекторов до шара: дальше он их перекрывает (тени — shadows.js). Там, где из дыры бьёт само сердце, луч бледнеет: сложившись,
  // они выжгли бы всё добела
  // Открыт ли край механизма под углом a (y вниз), 0…1
  const bare = (g, a) => (D.under(g, a, 0, 8, RING) ? 0 : 1);
  W.beams = (G, t, k) => {
    const g = G.disco;
    for (const q of G.spots) {
      if (q.e < 0.09 || q.helm > 0.02) continue;
      const half = Math.asin(Math.min(0.62, 0.92 * RAD / away(q))), c = q.c, meet = 1 - e.wk.shell, v = k * q.e * (1 - 0.6 * e.dawn) * (1 - 0.6 * meet * bare(g, Math.atan2(q.by - e.mid[1], q.bx - e.mid[0]))) * (1 - 0.3 * Math.min(1, e.lc[0]));
      R.color(c[0] * v, c[1] * v, c[2] * v, 1, 1);
      R.beam(q.bx, q.by, q.a, half, 860, t * 0.5 + q.seed, R.shaded ? q.sha : -1);
    }
    AK.GuestsDraw.beams(G, t);
  };

  // ---------- Летящие зеркала ----------
  let n = 0, data = null;
  const FL = Q.FL, SIX = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  // Зеркальце с серединой (x, y), полустороной s: a — поворот в плоскости экрана, f — наклон вокруг своей оси
  function tile(x, y, z, s, a, f, form, heat, gold, alpha) {
    if (n + 6 > data.length / FL) return;
    const ca = Math.cos(a), sa = Math.sin(a), cf = Math.cos(f), sf = Math.sin(f), nx = sa * sf, ny = ca * sf, nz = cf; // ny — вверх
    for (const [u, v] of SIX) {
      const o = n++ * FL;
      data[o] = x + s * (u * ca - v * sa * cf); data[o + 1] = y + s * (u * sa + v * ca * cf); data[o + 2] = u; data[o + 3] = v;
      data[o + 4] = nx; data[o + 5] = ny; data[o + 6] = nz; data[o + 7] = form;
      data[o + 8] = heat; data[o + 9] = gold; data[o + 10] = alpha; data[o + 11] = z;
    }
  }
  function flying(G, t) {
    const g = G.disco, w = g.wake;
    n = 0; data = R.discoData();
    if (g.stage === 'fall') for (const p of PLATES) { // скорлупа осыпается: каждое зеркало — в свой срок, кувыркаясь, в воду
      const u = g.at - falls(p.id), v = u - 0.2;
      if (v > 0 && p.id % 3 === 0) { // и обломки рёбер
        const [x0, y0, z0] = D.spot(g, p), x = x0 + ((x0 - e.mid[0]) * 0.4 + 60 * (own(p.id, 9) - 0.5)) * v, y = y0 + 430 * v * v, s = G.surfAt(clamp(x, G.L, G.R));
        if (y < s) tile(x, y, z0 / 100, 4.2, v * (own(p.id, 3) - 0.5) * 9, v * (3 + 4 * own(p.id, 8)), 0.3 + 0.6 * own(p.id, 2), 0, 0.55, clamp((s - y) / 24, 0, 1));
      }
      if (u <= 0 || !g.ruin[p.id]) continue;
      const [x0, y0, z0] = D.spot(g, p), x = x0 + ((x0 - e.mid[0]) * 0.55 + 50 * (own(p.id, 5) - 0.5)) * u, y = y0 - 40 * own(p.id, 6) * u + 430 * u * u, s = G.surfAt(clamp(x, G.L, G.R));
      if (y < s) tile(x, y, z0 / 100, 8.5, u * (own(p.id, 7) - 0.5) * 7, u * (2 + 5 * own(p.id, 8)), own(p.id, 4) * 0.8 + 0.1, 0, p.id === g.gold && !g.got ? 1 : 0, (z0 < 0 ? 0.6 : 1) * clamp((s - y) / 24, 0, 1));
    }
    if (w && w.t > D.T.burst) for (const p of PLATES) { // обратно: из точки — каждое на своё место
      const u = (w.t - D.T.burst - back(p.id)) / HOME, [x1, y1, z1] = D.spot(g, p);
      if (u >= 1 || z1 < -20) continue;
      const wild = w.t - D.T.burst, a1 = Math.atan2(y1 - Y, x1 - X), r1 = Math.hypot(x1 - X, y1 - Y), far = 210 + 260 * own(p.id, 5), v = ease(u);
      const r = u <= 0 ? far * (1 - Math.exp(-wild * 3.4)) : lerp(far * (1 - Math.exp(-wild * 3.4)), r1, v), a = a1 + (1 - v) * (1.2 + own(p.id, 6)) * (1 + 0.25 * wild);
      tile(X + r * Math.cos(a), Y + r * Math.sin(a) * lerp(0.86, 1, v), z1 / 100 * v, 8.5, a * 2 + 6 * (1 - v), (1 - v) * (4 + 7 * own(p.id, 7) + wild * 2), 0.0, 0, p.id === g.gold ? 1 : 0, clamp(wild * 5, 0, 1));
    }
    if (g.loose.length) R.discoLoose(e, c => [clamp((c.max - c.t) * 1.2, 0, 1), clamp((c.y - G.surfAt(clamp(c.x, G.L, G.R))) / 90, 0, 1)]);
    for (const c of g.fly) tile(c.x, c.y, c.z / 100 * 0.5, c.s, c.a, c.wa, 0.05 + 0.9 * c.form, 0, c.gold ? 1 : c.metal ? 0.55 : 0, clamp((c.max - c.t) * 2.5, 0, 1) * (c.wet ? 0.7 : 1));
    AK.GuestsDraw.tiles(G, t, tile);
    if (n) R.discoDraw('fly', e, n);
  }
  // Зеркальца поверх остального: add(tile) расставляет
  W.tiles = add => { if (!ready()) return; n = 0; data = R.discoData(); add(tile); if (n) R.discoDraw('fly', e, n); };

  // ---------- Слои ----------
  W.under = (G, t) => {
    const g = G.disco;
    if (!ready()) { plain(G, t); AK.GuestsDraw.under(G, t); return; }
    const w = g.wake, shell = g.stage === 'hush' || g.stage === 'dance' || (g.stage === 'fall' && g.at < D.SHOW.peel[1] + 1.1) || (w && w.t > D.T.burst);
    const wand = g.fl && !(w && w.t > D.T.burst) ? D.keyNow(g) : null, front = wand && wand.z > 0;
    rod(g, t);
    if (wand) { stem(g, wand); if (!front) turnkey(wand); }
    if (e.show > 0.01) R.discoDraw('box', e, 0);
    if (shell) R.discoDraw('ball', e, 0);
    AK.GuestsDraw.under(G, t);
    flying(G, t);
    if (g.stage === 'ring' && !w) mark(g, t);
    if (front) turnkey(wand);
  };
  // На чём висит: цепь от потолка, над шаром — ключ. Лопнула — огрызок ещё качается под потолком
  function rod(g, t) {
    const home = !g.fl && !(g.stage === 'fall' && g.at >= D.SHOW.snap), wound = g.stage === 'fall' ? clamp((g.at - D.SHOW.creak) / (D.SHOW.snap - D.SHOW.creak), 0, 1) : 0, end = D.LINK;
    const swing = home ? 0 : 0.62 * Math.exp(-0.42 * g.chain) * Math.sin(3.4 * g.chain) + 0.05 * Math.sin(1.1 * t);
    R.lit(0);
    // висит — тянется к ключу и чуть прогибается, отставая от шара; весу на ней много
    const lean = home ? D.lean(g) : 0, bow = home ? 2.6 * Math.sin(D.SWAY * g.sw.t + 0.9) * Math.min(1, Math.abs(lean) * 12) : 0, lc = Math.cos(lean), ls = Math.sin(lean);
    let x = X, y = TOP;
    const n = Math.round((end - TOP) / 5.2), step = (end - TOP) / n;
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = swing * (0.35 + 0.9 * u), dx = home ? 0.7 * Math.sin(i * 1.3) + 2.4 * wound * wound * Math.sin(Math.PI * u) * Math.sin(t * 83) + bow * Math.sin(Math.PI * u) : 0, flat = i % 2;
      R.color(0.17, 0.14, 0.09, 1); R.disc(x + dx, y, flat ? 3.0 : 4.2); R.color(0.52, 0.43, 0.26, 0.85); R.disc(x + dx - 1.2, y - 1, flat ? 1.2 : 1.7);
      if (!flat) { R.color(0.05, 0.05, 0.05, 0.9); R.disc(x + dx, y + 0.4, 1.3); }
      if (home) { x += step * ls; y += step * lc; } else { x += step * Math.sin(a); y += step * Math.cos(a); }
    }
    if (g.fl) return;
    const q = D.keyNow(g), at = D.at(g, 0, RAD + 2), hi = D.at(g, 0, RAD + 6);
    if (!(g.wake && g.wake.t > D.T.burst)) key(q.x, q.y, D.KEY.hang, q.m, 1);
    R.lit(0); R.color(0.16, 0.13, 0.09, 1); R.disc(at[0], at[1], 12); R.color(0.55, 0.45, 0.27, 0.7); R.disc(hi[0] - 3, hi[1], 4.6);
  }
  // Парит — и ключ крутится вместе с ним: к нам — крупнее, от нас — мельче и глуше
  const turnkey = q => key(q.x, q.y, D.KEY.hang * (1 + 0.10 * q.z / RING), q.m, 1);
  // Его ось уходит к самому сердцу: выбита шестерня под ним — видно, на чём он держится
  function stem(g, q) {
    if (g.gears.some(o => o.hp > 0 && o.at === 4 && !o.move)) return;
    R.lit(0);
    for (let i = 0; i < 18; i++) { const u = lerp(0.28, 0.84, i / 17), x = e.mid[0] + (q.x - e.mid[0]) * u, y = e.mid[1] + (q.y - e.mid[1]) * u; R.color(0.24, 0.18, 0.09, 1); R.disc(x, y, 4.4); R.color(0.66, 0.50, 0.24, 0.8); R.disc(x - 1.2, y - 1, 1.7); }
  }
  // m — как стоит: столбцы «оси ключа → к зрителю»
  function key(x, y, s, m, k) {
    if (R.discoKey(e, x, y, s, m, k)) return;
    const at = (u, v, r) => R.disc(x + (m[0] * u + m[3] * v) * s, y - (m[1] * u + m[4] * v) * s, r * s);
    R.lit(0); R.color(0.85, 0.6, 0.24, k);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; at(13.6 * Math.cos(a), 15 + 13.6 * Math.sin(a), 2.4); if (i % 2) at(7 * Math.cos(a), 15 + 7 * Math.sin(a), 1.4); else at(20.5 * Math.cos(a), 15 + 20.5 * Math.sin(a), 1.8); }
    for (let i = 0; i < 9; i++) at(0, -i * 3.2, i > 6 ? 3.8 : 2.2);
  }
  // Дыра на краю: здесь путь к сердцу открыт — внутрь летят искры, и край светится
  function mark(g, t) {
    R.lit(0);
    const c = e.wk.warm;
    for (let i = 0; i < 20; i++) {
      const v = t * 0.62 + own(i, 8), u = v % 1, a = TAU * own(i, 9 + Math.floor(v) % 5);
      if (!bare(g, a)) continue;
      const r = lerp(RING + 40, 40, u * u), b = a + 0.5 * u * u;
      R.color(1, 0.35 + 0.6 * c[1], 0.1 + 0.8 * c[2], 0.75 * Math.sin(u * Math.PI), 1); R.disc(e.mid[0] + r * Math.cos(b), e.mid[1] + r * Math.sin(b), 1.9);
    }
  }
  W.over = (G, t) => {
    const g = G.disco, w = g.wake;
    AK.GuestsDraw.over(G, t); AK.VolleyDraw.over(G, t);
    R.lit(0);
    for (const b of G.balls) if (b.nova > 0 && !b.grip) { const k = Math.min(1, b.nova * 2); R.color(1, 0.55, 0.2, 0.5 * k, 1); R.soft(b.x, b.y, 34); R.color(1, 0.8, 0.5, 0.5 * k, 1); R.soft(b.x, b.y, 18); }
    if (g.flash > 0 && !w) for (const q of G.spots) { R.color(q.c[0], q.c[1], q.c[2], 0.5 * g.flash, 1); R.soft(q.bx, q.by, 60); }
    if (w?.key) prize(w.key, w, t);
  };
  // Ключ, выпавший из шкатулки: за ним тянется золотая пыль
  function prize(q, w, t) {
    R.lit(0);
    R.color(1, 0.62, 0.25, 0.22, 1); R.soft(q.x, q.y, 62 * q.s);
    if (!q.held) for (let i = 1; i < 12; i++) { const u = clamp((w.t - D.T.sink) * 3, 0, 1) * (1 - i / 12); R.color(1, 0.8, 0.45, 0.55 * u, 1); R.disc(q.x + 11 * Math.sin(t * 3 + i * 1.3), q.y - 26 * q.s - i * 11, 2.2 * u); }
    key(q.x, q.y, q.s, D.keyFrame(q.a, q.tilt, q.bow), clamp((w.t - D.T.burst) * 8, 0, 1));
    R.lit(0);
    for (let i = 0; i < 12; i++) { const u = (t * 0.6 + own(i, 21)) % 1, k = Math.sin(Math.PI * u) ** 3, h = Math.floor(t * 0.6 + own(i, 21)); R.color(1, 0.88, 0.6, 0.85 * k, 1); R.disc(q.x + (own(i, 22 + h % 9) - 0.5) * 72 * q.s, q.y + (own(i, 33 + h % 7) - 0.62) * 58 * q.s, 1.5); }
  }

  // ---------- Свет игры ----------
  // Шар заслоняет лучи прожекторов: за ним на стенах темно. Там, где по краю дыра, наружу светит лампа
  W.gi = G => {
    const g = G.disco, w = g.wake, k = e.wk.lamp, WARM = e.wk.warm;
    AK.GuestsDraw.gi(G); AK.VolleyDraw.gi(G);
    if (w && w.t < D.T.burst + 1.6) return;
    const ring = shone(g) > 0.6, r = ring ? RING : RAD, [cx, cy] = e.mid;
    R.color(0.05, 0.06, 0.07, 1); R.disc(cx, cy, r);
    if (g.stage === 'hush') return;
    for (let i = 0; i < 24; i++) {
      const a = (i + 0.5) / 24 * TAU, x = Math.cos(a), y = Math.sin(a);
      if (ring ? !bare(g, a) : g.hp[D.rim(g, x, y)] && !(g.stage === 'fall' && g.at > falls(D.rim(g, x, y)))) continue;
      const v = (ring ? 0.7 : 0.6) * k; R.color(WARM[0] * v, WARM[1] * v, WARM[2] * v, 1); R.disc(cx + (r - 7) * x, cy + (r - 7) * y, ring ? 15 : 13);
    }
  };
  // Он же — для теней в самих лучах (shadows.js)
  const body = { x: X, y: Y, rad: RAD, alive: true, kind: 'disco', world: new Float32Array(48), n: 24 };
  const one = [body], none = [];
  W.solid = G => {
    if (G.disco.wake || shone(G.disco) > 0.5) return none;
    [body.x, body.y] = D.mid(G.disco);
    for (let i = 0; i < 24; i++) { body.world[i * 2] = body.x + RAD * Math.cos(i / 24 * TAU); body.world[i * 2 + 1] = body.y + RAD * Math.sin(i / 24 * TAU); }
    return one;
  };
  // Завод гнёт пространство вокруг шара (renderer.js, композит)
  const rift = { x: X, y: Y, r: 0, twist: 0, pinch: 0, wave: 0, t: 0 };
  W.rift = (G, t) => {
    const g = G.disco, w = g?.wake;
    if (!g) return null;
    let k = 0.55 * g.breath, p = 0;
    if (w && w.t < D.T.burst + 0.5) { k = 0; p = w.t < D.T.burst ? ease(w.t / D.T.black) : 1 - (w.t - D.T.burst) * 2; }
    p = Math.max(p, 0.34 * g.flare ** 3); // сердце поймало механизм — пространство дрогнуло
    const q = g.inside.find(o => o.core); if (q) p = Math.max(p, 0.5 * Math.sin(Math.PI * clamp(q.t / q.T, 0, 1)));
    if (k + p < 0.01) return null;
    [rift.x, rift.y] = D.mid(g); rift.r = 330 + 150 * p; rift.twist = -0.42 * k - 1.1 * p; rift.pinch = 0.20 * k + 0.55 * p; rift.wave = 2.2 * k; rift.t = t * 0.25;
    return rift;
  };

  // Простыми плитками
  function plain(G, t) {
    const g = G.disco;
    R.lit(0);
    if (g.stage === 'ring' || g.stage === 'fall') {
      const wand = g.fl ? D.keyNow(g) : null, [cx, cy] = D.mid(g);
      rod(g, t); if (wand && wand.z <= 0) turnkey(wand);
      warm(G);
      const c = e.wk.warm, p = 26 + 5 * e.wk.pulse, gear = o => { const [x, y, z] = D.place(g, o.at), q = D.LIFE[o.k], k = 0.35 + 0.65 * o.hp / q, r = [58, 34, 18][o.k]; R.color(0.62 * k, 0.44 * k, 0.18 * k, 1); R.disc(x, y, r * (0.45 + 0.55 * Math.abs(z) / RAD)); };
      for (const o of g.gears) if (o.hp > 0 && D.place(g, o.at)[2] < -30) gear(o);
      R.color(c[0], c[1], c[2], 0.5, 1); R.soft(cx, cy, p * 2.4); R.color(c[0], c[1], c[2], 1); R.disc(cx, cy, p);
      for (const o of g.gears) if (o.hp > 0 && D.place(g, o.at)[2] >= -30 && D.place(g, o.at)[2] < 70) gear(o);
      if (wand && wand.z > 0) turnkey(wand);
      return;
    }
    rod(g, t);
    R.lit(0); R.color(0.02, 0.025, 0.04, 1); R.disc(...D.mid(g), RAD);
    for (const p of PLATES) {
      const [x, y, z] = D.spot(g, p);
      if (z < 6 || !g.hp[p.id]) continue;
      const k = 0.25 + 0.75 * own(p.id, Math.floor(t * 0.5 + own(p.id, 1) * 3)), c = p.id === g.gold && !g.got ? [1, 0.75, 0.3] : [0.65, 0.78, 0.9];
      R.color(c[0] * k, c[1] * k, c[2] * k, g.hp[p.id] > 1 ? 1 : 0.55); R.disc(x, y, 4 + 10 * z / RAD);
    }
  }
})(window.AK);
