'use strict';
// Как выглядит «Последний танец» (правила — disco.js, шейдеры — disco-gl.js): что сейчас горит в зале, какие зеркала на месте, где летят
// осколки, кольцо из зеркал вокруг дыры, жемчужина. Без картинок (страница с диска, файлы ещё едут) шар рисуется простыми плитками.
(function (AK) {
  const { U } = AK, { clamp, TAU, lerp, smooth } = U;
  const D = AK.Disco, Q = AK.DiscoGL, R = AK.R, { X, Y, N, BELTS, ROUND, PLATES, RING } = D, RAD = D.R;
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
    sea: [0, 0, 0], lamp: [0, 0, 0], ball: [0, 0, 0], lens: new Float32Array(4), warp: [0, 0], core: new Float32Array(4), inside: new Float32Array(4), dx: 0, dy: 0, rs: 15, heat: 0, show: 0, jet: 0, rain: 0,
  };
  const WIDE = 0.98;                             // полуширина луча у шара, в радиусах шара
  const away = q => Math.hypot(X - q.bx, Y - q.by);
  function scene(G, t) {
    const g = G.disco, w = g.wake, on = g.lit * (1 - g.out) * (w ? (w.t < D.T.burst ? 1 - ease(w.t / D.T.black) : ease((w.t - D.T.burst) / 0.6)) : 1);
    e.on = on; e.black = w && w.t < D.T.burst ? ease(w.t / D.T.black) : 0; e.v0 = R.top; e.v1 = R.bottom; e.t = t; e.phi = g.phi % TAU;
    e.dawn = w ? ease((w.t - D.T.burst - 0.3) / 3.6) : 0;
    e.rain = AK.Disco.Guests.rainbow(g);
    e.n = 0;
    const whole = w ? w.t > D.T.burst : g.stage !== 'ring'; // в кольце пятна бросать некому — светит само кольцо
    if (whole && g.out < 0.98) for (const q of G.spots) {
      const th = Math.atan2(Y - q.by, X - q.bx), off = away(q) * Math.sin(q.a - th) / RAD;
      if (q.helm > 0.02 || !q.duty || !(q.soft > 0.08) || Math.abs(off) > 1.1 + WIDE || e.n >= Q.LAMPS) continue;
      const z = q.row < 0 ? HIGH : FRONT, x = (q.bx - X) / 100, y = (Y - q.by) / 100, l = Math.hypot(x, y, z), n = e.n++, i = n * 3;
      e.l[i] = x / l; e.l[i + 1] = y / l; e.l[i + 2] = z / l;
      e.bm[n * 4] = -Math.sin(th); e.bm[n * 4 + 1] = -Math.cos(th); e.bm[n * 4 + 2] = off; e.bm[n * 4 + 3] = WIDE;
      const k = 2.1 * q.soft * on * (1 - 0.6 * e.dawn), m = q.c; // в финале зал залит рассветом: пятнам хватает и меньшего
      for (let j = 0; j < 3; j++) e.c[i + j] = k * (0.08 + 0.92 * m[j] ** 1.4);
    }
    // в темноте лампа одна — мяч: пятна бегут от него
    if (g.out > 0.02 && whole) for (const b of G.balls) {
      if (b.grip || e.n >= Q.LAMPS) continue;
      e.bm.set([0, 0, 0, 9], e.n * 4);
      const x = (b.x - X) / 100, y = (Y - b.y) / 100, z = 0.9, l = Math.hypot(x, y, z), i = e.n++ * 3, k = 3.4 * g.out / (0.7 + 0.12 * l * l);
      e.l[i] = x / l; e.l[i + 1] = y / l; e.l[i + 2] = z / l; e.c[i] = k; e.c[i + 1] = 0.9 * k; e.c[i + 2] = 0.72 * k;
    }
    // мячи отражаются в зеркалах
    e.nb = 0;
    for (const b of G.balls) {
      if (b.grip || e.nb >= Q.BALLS) continue;
      const i = e.nb++;
      e.b.set([(b.x - X) / 100, (Y - b.y) / 100, 0.35, 1], i * 4); e.bc.set(b.nova > 0 ? [1.5, 0.8, 0.4] : [0.9, 1, 1.1], i * 3);
    }
    // три света зала
    let mr = 0, mg = 0, mb = 0;
    for (let i = 0; i < e.n; i++) { mr += e.c[i * 3]; mg += e.c[i * 3 + 1]; mb += e.c[i * 3 + 2]; }
    const live = 0.045, sea = lerp(0.62, 0.52, on) * (1 - 0.45 * g.out) + 0.9 * e.dawn, up = e.dawn, hot = g.stage === 'ring' && !(w && w.t > D.T.burst) ? (0.55 + 0.5 * g.glow) * (w ? 1 - ease(w.t / D.T.black) : ease(g.at / 1.2)) : 0;
    const black = w && w.t < D.T.burst ? 1 - 0.93 * ease(w.t / D.T.black) : 1;
    e.sea[0] = lerp(0.10, 1.10, up) * sea * black; e.sea[1] = lerp(0.46, 0.74, up) * sea * black; e.sea[2] = lerp(0.60, 0.50, up) * sea * black;
    const f = on * 0.95; e.lamp[0] = 1.0 * f; e.lamp[1] = 0.50 * f; e.lamp[2] = 0.20 * f;
    e.ball[0] = (mr * live + 0.95 * hot) * black; e.ball[1] = (mg * live + (0.55 + 0.2 * g.glow) * hot) * black; e.ball[2] = (mb * live + (0.42 + 0.1 * g.glow) * hot) * black;
    // дыра: чем больше разбито, тем она больше; гнёт то, что за ней
    const lost = (N - g.left) / N, big = 0.15 + 0.11 * Math.min(1, lost / 0.64) + 0.03 * g.breath;
    e.core.set([w && w.t > D.T.burst ? 0.02 : big, 0.75 + 0.5 * g.breath + 0.4 * g.shake, g.breath, t]);
    const h = holed(g);
    e.rs = 15 * h; e.show = clamp(h * 1.2, 0, 1); e.heat = g.glow; e.jet = g.jet;
    e.lens.set([X, Y, (74 * h) ** 2, 0]);
    // вдох стягивает пятна к шару и закручивает
    const s = g.breath * (g.now?.n > 1 ? 1.25 : 1);
    e.warp[0] = 0.75 * s; e.warp[1] = 1.5 * s;
    const q = g.inside.find(o => !o.core);
    e.inside.set(q ? [(q.at.x - X) / RAD, (Y - q.at.y) / RAD, Math.sin(Math.PI * clamp(q.t / q.T, 0, 1)), 0] : [0, 0, 0, 0]);
    const j = g.shake * g.shake * 2.2; // шар вздрагивает от удара
    e.dx = j * Math.sin(t * 61); e.dy = j * Math.sin(t * 47 + 1);
  }
  // Насколько раскрылась дыра, 0…1: пока цел шар, её рисует сам шар
  function holed(g) {
    if (g.wake) return g.stage === 'ring' && g.wake.t < D.T.burst ? 1 - ease((g.wake.t - 0.5) / 1.5) : 0;
    return g.stage === 'ring' ? 1 : g.stage === 'fall' ? ease((g.at - 0.7) / 1.4) : 0;
  }

  // ---------- Таблица зеркал ----------
  // Когда зеркало сорвётся в обвале и когда вернётся в финале, с
  const falls = i => 0.15 + 1.1 * own(i, 1), FLY = 1.5, back = i => 0.15 + 1.5 * own(i, 2), HOME = 0.95;
  function table(g) {
    const s = R.discoState(), w = g.wake;
    for (const p of PLATES) {
      const i = p.id, a = (p.b * ROUND + p.i) * 4;
      let hp = g.hp[i] / 2, cut = g.gone[i];
      if (g.stage === 'fall' && g.at > falls(i)) { hp = 0; cut = 1; }
      if (g.stage === 'ring' && !w) { hp = 0; cut = 1; }
      if (w) { const home = w.t > D.T.burst + back(i) + HOME; hp = home ? 1 : 0; cut = home ? 0 : 1; }
      s[a] = byte(hp); s[a + 1] = byte(w && hp ? clamp(1 - (w.t - D.T.burst - back(i) - HOME) * 2, 0, 1) * 0.6 : g.hot[i]); s[a + 2] = byte(cut); s[a + 3] = i === g.gold && !g.got ? 255 : g.now?.cells?.includes(i) ? 100 : 0;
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

  // Лучи прожекторов до шара: дальше он их перекрывает (тени — shadows.js)
  W.beams = (G, t, k) => {
    for (const q of G.spots) {
      if (q.e < 0.09 || q.helm > 0.02) continue;
      const half = Math.asin(Math.min(0.62, 0.92 * RAD / away(q))), c = q.c, v = k * q.e * (1 - 0.6 * e.dawn);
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
  // Места в кольце: два ряда, просвет ездит вместе с ними
  const RINGS = [[RING - 20, 26], [RING + 1, 32]], SLOTS = RINGS.reduce((s, q) => s + q[1], 0);
  function slot(g, i, out) {
    let k = i % SLOTS, row = 0;
    while (k >= RINGS[row][1]) k -= RINGS[row++][1];
    const [r, m] = RINGS[row], u = (k + 0.5) / m, arc = TAU - g.gapw;
    out[0] = r; out[1] = g.gap + g.gapw / 2 + arc * u; out[2] = Math.min(10.5, arc * r / m / 2 - 0.5);
    return out;
  }
  const at = [0, 0, 0];
  function flying(G, t) {
    const g = G.disco, w = g.wake;
    n = 0; data = R.discoData();
    if (g.stage === 'fall') {
      let j = 0;
      for (const p of PLATES) {
        if (!g.ruin[p.id]) continue;
        const k = j++, u = (g.at - falls(p.id)) / FLY;
        if (u <= 0) continue;
        const [x0, y0, z0] = D.spot(g, p), a0 = Math.atan2(y0 - Y, x0 - X), r0 = Math.hypot(x0 - X, y0 - Y);
        slot(g, k, at);
        const v = ease(u), a = a0 + (diff(at[1] - a0) + TAU * 1.5) * v, r = u < 0.5 ? lerp(r0, 62, ease(u * 2)) : lerp(62, at[0], ease(u * 2 - 1));
        tile(X + r * Math.cos(a), Y + r * Math.sin(a), z0 / 100 * (1 - v), lerp(8.5, at[2], v), a + 5 * (1 - v), (1 - v) * 9 + 0.5 * Math.sin(t * 1.7 + k), own(k, 4) * 0.8 + 0.1, 0, p.id === g.gold && !g.got ? 1 : 0, k < SLOTS ? 1 : 1 - v);
      }
    } else if (g.stage === 'ring' && !(w && w.t > D.T.burst)) {
      const go = w ? ease(w.t / D.T.black) : 0;
      for (let k = 0; k < SLOTS; k++) {
        slot(g, k, at);
        const hit = g.ping * Math.max(0, 1 - Math.abs(diff(at[1] - g.pinga)) * 2.2), r = at[0] * (1 - go) - 5 * hit;
        const a = at[1] + go * go * 6;
        tile(X + r * Math.cos(a), Y + r * Math.sin(a), 0, at[2] * (1 - 0.6 * go), a, 1.05 * Math.sin(t * (0.9 + own(k, 3)) + k * 2.4) + hit, k % 5 === 2 ? 0.05 + 0.9 * own(k, 4) : 0, clamp(0.20 + 0.32 * g.glow + 0.6 * hit, 0, 1), 0, 1 - go * go);
      }
    }
    if (w && w.t > D.T.burst) for (const p of PLATES) { // обратно: из точки — каждое на своё место
      const u = (w.t - D.T.burst - back(p.id)) / HOME, [x1, y1, z1] = D.spot(g, p);
      if (u >= 1 || z1 < -20) continue;
      const wild = w.t - D.T.burst, a1 = Math.atan2(y1 - Y, x1 - X), r1 = Math.hypot(x1 - X, y1 - Y), far = 210 + 260 * own(p.id, 5), v = ease(u);
      const r = u <= 0 ? far * (1 - Math.exp(-wild * 3.4)) : lerp(far * (1 - Math.exp(-wild * 3.4)), r1, v), a = a1 + (1 - v) * (1.2 + own(p.id, 6)) * (1 + 0.25 * wild);
      tile(X + r * Math.cos(a), Y + r * Math.sin(a) * lerp(0.86, 1, v), z1 / 100 * v, 8.5, a * 2 + 6 * (1 - v), (1 - v) * (4 + 7 * own(p.id, 7) + wild * 2), 0.0, 0, p.id === g.gold ? 1 : 0, clamp(wild * 5, 0, 1));
    }
    for (const c of g.fly) tile(c.x, c.y, c.z / 100 * 0.5, c.s * (c.suck ? 1 - 0.7 * c.t / c.max : 1), c.a, c.wa, 0.05 + 0.9 * c.form, 0, c.gold ? 1 : 0, clamp((c.max - c.t) * 2.5, 0, 1) * (c.wet ? 0.7 : 1));
    AK.GuestsDraw.tiles(G, t, tile);
    if (n) R.discoDraw('fly', e, n);
  }
  // Зеркальца поверх остального: add(tile) расставляет
  W.tiles = add => { if (!ready()) return; n = 0; data = R.discoData(); add(tile); if (n) R.discoDraw('fly', e, n); };

  // ---------- Слои ----------
  W.under = (G, t) => {
    const g = G.disco;
    if (!ready()) { plain(G, t); AK.GuestsDraw.under(G, t); return; }
    const shell = g.stage === 'hush' || g.stage === 'dance' || (g.stage === 'fall' && g.at < 1.6) || (g.wake && g.wake.t > D.T.burst);
    if (g.stage !== 'ring' && g.stage !== 'fall') rod();
    if (shell) {
      if (g.stage === 'fall') { e.core[0] = lerp(e.core[0], 0.26, ease(g.at)); }
      R.discoDraw('ball', e, 0);
    }
    if (e.show > 0.01) R.discoDraw('hole', e, 0);
    AK.GuestsDraw.under(G, t);
    flying(G, t);
    if (g.stage === 'ring' && !g.wake) mark(g, t);
  };
  // На чём висит
  function rod() {
    R.lit(0);
    for (let i = 0; i < 16; i++) { const y = lerp(Y - RAD + 2, 26, i / 15); R.color(0.20, 0.17, 0.11, 1); R.disc(X + 0.8 * Math.sin(i * 1.3), y, 3.4); R.color(0.5, 0.42, 0.26, 0.8); R.disc(X - 1.2 + 0.8 * Math.sin(i * 1.3), y - 1, 1.3); }
    R.color(0.16, 0.13, 0.09, 1); R.disc(X, Y - RAD - 2, 13); R.color(0.55, 0.45, 0.27, 0.7); R.disc(X - 3, Y - RAD - 6, 5);
  }
  // Просвет: по краям — два горячих зеркала, внутрь бегут искры
  function mark(g, t) {
    R.lit(0);
    for (const s of [-1, 1]) { const a = g.gap + s * (g.gapw / 2 + 0.02), k = 0.55 + 0.2 * Math.sin(t * 5); R.color(0.35, 0.95, 1, 0.55 * k, 1); R.soft(X + (RING - 9) * Math.cos(a), Y + (RING - 9) * Math.sin(a), 22); }
    for (let i = 0; i < 9; i++) {
      const u = (t * 0.7 + own(i, 8)) % 1, a = g.gap + (own(i, 9) - 0.5) * g.gapw * 0.75 * (1 - 0.5 * u) + 0.5 * u * u, r = lerp(RING + 34, 46, u * u);
      R.color(0.4, 0.9, 1, 0.75 * Math.sin(u * Math.PI), 1); R.disc(X + r * Math.cos(a), Y + r * Math.sin(a), 1.9);
    }
  }
  W.over = (G, t) => {
    const g = G.disco, w = g.wake;
    AK.GuestsDraw.over(G, t);
    R.lit(0);
    for (const b of G.balls) if (b.nova > 0 && !b.grip) { const k = Math.min(1, b.nova * 2); R.color(1, 0.55, 0.2, 0.5 * k, 1); R.soft(b.x, b.y, 34); R.color(1, 0.8, 0.5, 0.5 * k, 1); R.soft(b.x, b.y, 18); }
    if (g.flash > 0 && !w) for (const q of G.spots) { R.color(q.c[0], q.c[1], q.c[2], 0.5 * g.flash, 1); R.soft(q.bx, q.by, 60); }
    if (w?.pearl) pearl(w.pearl, w, t);
  };
  // Чёрная жемчужина. Вокруг неё, то спереди, то сзади, кружат последние искры дыры
  function pearl(q, w, t) {
    const { x, y, r } = q;
    if (r < 0.5) return;
    const spark = side => {
      for (let i = 0; i < 16; i++) {
        const a = i * 2.399 + t * (1.5 + 0.7 * own(i, 21)), far = r * (1.35 + 0.75 * own(i, 22)), z = Math.sin(a);
        if ((z > 0) !== side) continue;
        const lean = (own(i, 23) - 0.5) * 1.3, h = U.hsl(0.45 + 0.4 * own(i, 24), 0.8, 0.72), k = 0.35 + 0.65 * Math.max(0, Math.sin(t * 5 + i * 1.7));
        R.color(h[0], h[1], h[2], k, 1); R.disc(x + far * Math.cos(a), y + far * (0.32 * z + lean * Math.cos(a) * 0.6), (side ? 1.9 : 1.3) * (0.6 + r / 60));
      }
    };
    R.lit(0);
    R.color(0.34, 0.26, 0.62, 0.34, 1); R.soft(x, y, r * 2.6); R.color(0.12, 0.42, 0.46, 0.3, 1); R.soft(x, y, r * 1.8);
    if (!q.held) for (let i = 1; i < 9; i++) { const u = clamp((w.t - D.T.sink) * 3, 0, 1) * (1 - i / 9); R.color(0.5, 0.75, 1, 0.5 * u, 1); R.disc(x + 7 * Math.sin(t * 3 + i * 1.3), y - r - i * 13, 2.2 * u); } // след
    spark(false);
    if (!R.discoPearl(e, x, y, r, q.a, 1)) { R.color(0.05, 0.06, 0.09, 1); R.disc(x, y, r); R.color(0.45, 0.7, 0.75, 0.5, 1); R.soft(x + r * 0.2, y + r * 0.3, r * 0.75); R.color(0.95, 0.97, 1, 0.95); R.disc(x - r * 0.33, y - r * 0.38, r * 0.17); }
    R.lit(0);
    spark(true);
  }

  // ---------- Свет игры ----------
  // Шар заслоняет лучи прожекторов: за ним на стенах темно. Кольцо и дыра светят сами
  W.gi = G => {
    const g = G.disco, w = g.wake;
    AK.GuestsDraw.gi(G);
    if (w && w.t < D.T.burst + 1.6) return;
    if (g.stage === 'ring' || g.stage === 'fall' && g.at > 1.2) { const k = 0.5 + 0.8 * g.glow; R.color(1.1 * k, 0.62 * k, 0.35 * k, 1); R.disc(X, Y, 46); return; }
    R.color(0.05, 0.06, 0.07, 1); R.disc(X, Y, RAD);
  };
  // Он же — для теней в самих лучах (shadows.js)
  const body = { x: X, y: Y, rad: RAD, alive: true, kind: 'disco', world: new Float32Array(48), n: 24 };
  for (let i = 0; i < 24; i++) { body.world[i * 2] = X + RAD * Math.cos(i / 24 * TAU); body.world[i * 2 + 1] = Y + RAD * Math.sin(i / 24 * TAU); }
  const one = [body], none = [];
  W.solid = G => (G.disco.stage === 'ring' || G.disco.wake ? none : one);
  // Вдох гнёт пространство вокруг шара (renderer.js, композит)
  const rift = { x: X, y: Y, r: 0, twist: 0, pinch: 0, wave: 0, t: 0 };
  W.rift = (G, t) => {
    const g = G.disco, w = g?.wake;
    if (!g) return null;
    let k = 0.55 * g.breath, p = 0;
    if (w && w.t < D.T.burst + 0.5) { k = 0; p = w.t < D.T.burst ? ease(w.t / D.T.black) : 1 - (w.t - D.T.burst) * 2; }
    const q = g.inside.find(o => o.core); if (q) p = Math.max(p, 0.5 * Math.sin(Math.PI * clamp(q.t / q.T, 0, 1)));
    if (k + p < 0.01) return null;
    rift.r = 330 + 150 * p; rift.twist = -0.42 * k - 1.1 * p; rift.pinch = 0.20 * k + 0.55 * p; rift.wave = 2.2 * k; rift.t = t * 0.25;
    return rift;
  };

  // Простыми плитками
  function plain(G, t) {
    const g = G.disco;
    R.lit(0);
    if (g.stage === 'ring' || g.stage === 'fall') {
      R.color(0, 0, 0, 1); R.disc(X, Y, 44); R.color(1, 0.6, 0.3, 0.9, 1); R.ring(X, Y, 48, 0.1);
      for (let k = 0; k < SLOTS; k++) { slot(g, k, at); R.color(0.6, 0.7, 0.8, 1); R.disc(X + at[0] * Math.cos(at[1]), Y + at[0] * Math.sin(at[1]), at[2]); }
      return;
    }
    rod();
    R.color(0.02, 0.025, 0.04, 1); R.disc(X, Y, RAD);
    for (const p of PLATES) {
      const [x, y, z] = D.spot(g, p);
      if (z < 6 || !g.hp[p.id]) continue;
      const k = 0.25 + 0.75 * own(p.id, Math.floor(t * 0.5 + own(p.id, 1) * 3)), c = p.id === g.gold && !g.got ? [1, 0.75, 0.3] : [0.65, 0.78, 0.9];
      R.color(c[0] * k, c[1] * k, c[2] * k, g.hp[p.id] > 1 ? 1 : 0.55); R.disc(x, y, 4 + 10 * z / RAD);
    }
  }
})(window.AK);
