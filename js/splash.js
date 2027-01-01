'use strict';
// Удар водомёта (pump.js): вода, которая долетела до препятствия. Последние LEAD px столба — уже не лента, а частицы, и считает их
// настоящий расчёт жидкости (сглаженные частицы: двойная плотность, Clavet и др., 2005). Поток упирается в кирпич, давление
// разворачивает его вдоль грани, у края он срывается струями, огибает соседей, рвётся на капли и падает в море; кирпич сломался —
// вода рвётся в пролом сама. Каждая частица несёт массу и скорость, и обломки уносит тем течением, в которое они попали.
//   Правил игры здесь нет: что и когда ломается, решает pump.js. Рисунок — splash-gl.js.
(function (AK) {
  const { U, Water: Wt } = AK, { clamp } = U, { sqrt, min, max, hypot, exp, cos, sin } = Math;
  const MAX = 2400;                 // столько частиц бывает сразу
  const SPACE = 4.6, HR = SPACE * 2.1; // px между частицами в сплошной воде; дальше HR они друг друга не чувствуют
  const LEAD = 116;                 // px до препятствия: здесь лента столба становится частицами
  const SUB = 3;                    // шагов расчёта на шаг игры: за один вода пролетает не больше SPACE
  const G0 = 900;                   // px/s²
  const CALM = 800;                 // px/s: медленнее столб уже не лента
  const PRESS = 0.7, NEAR = 1.6, PULL = 0.03; // px за шаг расчёта: давление, отталкивание вблизи, поверхностное натяжение
  const MIX = 0.05;                 // доля скорости, которой соседи обмениваются за шаг расчёта: вязкость
  const RUB = 0.12, AWAY = 0.2;     // доля хода, которую съедает удар; доля воды, которую сильный удар выбивает из плоскости поля
  const SEEP = 0.16;                // столько хода за шаг расчёта теряет вода в щели между кирпичами: она там сочится
  const SKIN = 1.6;                 // px: ближе к грани частица не подходит
  let fall = G0;                    // px/s²: какова тяжесть сейчас — у оседающего фонтана та же, что замедляет его столб (Pump.FALL)
  const S = AK.Splash = { MAX, SPACE, LEAD, n: 0, fed: 0 };
  const arr = () => new Float32Array(MAX);
  // место, прошлое место, скорость; плотность; тон (у каждой свой); воздух — насколько вспенена; размер капли; сколько живёт
  // оторванной; сколько всего; как давно разбилась; ушла ли из плоскости; сколько пробыла в щели между кирпичами;
  // сколько частиц рядом: слипшиеся две-три — это капля, а не поток
  const x = S.x = arr(), y = S.y = arr(), ox = arr(), oy = arr(), vx = S.vx = arr(), vy = S.vy = arr(), den = S.den = arr(), near = arr(),
    tone = S.tone = arr(), air = S.air = arr(), size = S.size = arr(), lone = S.lone = arr(), age = S.age = arr(), torn = arr(), gone = arr(), slit = S.slit = arr(), mates = S.mates = arr(), gx = arr(), gy = arr();
  // Мелочь, что в расчёт жидкости не входит. DROP — капли, на которые рассыпалась оторвавшаяся вода: летят в плоскости поля, бьются
  // о кирпичи, падают в море. FRONT — брызги на зрителя: удар выбивает воду и поперёк поля, они летят поверх кирпичей и гаснут за доли
  // секунды. MIST — водяная пыль, крупные мягкие клубы. По десять чисел: x, y, vx, vy, сила, размер, рост, сколько жить, сколько прожила, что это
  const FRONT = 0, MIST = 1, DROP = 2, SPRAY = S.SPRAY = 1000, W = S.W = 10, spray = S.spray = new Float32Array(SPRAY * W); S.m = 0; let haze = 0;
  const rnd = S.rnd = U.rng(20261230); // своя очередь случайных чисел: вода не должна менять ход игры

  // Плотность сплошной воды: соты с шагом SPACE
  const comb = p => { let s = 0; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (i || j) { const d = hypot(i + j * 0.5, j * 0.8660254) * SPACE; if (d < HR) s += (1 - d / HR) ** p; } return s; };
  const RHO = comb(2), RHO3 = comb(3);
  S.RHO = RHO;

  S.start = () => { fall = G0; S.n = 0; S.fed = 0; damp.length = 0; S.m = 0; haze = 0; };
  function drop(i) { // последняя частица — на место убранной
    const l = --S.n;
    if (i === l) return;
    for (const a of [x, y, ox, oy, vx, vy, den, near, tone, air, size, lone, age, torn, gone, slit, mates]) a[i] = a[l];
  }
  function add(px, py, u, v, foam, hue) {
    if (S.n >= MAX) { // места нет — уступает та капля, что дольше всех летит одна
      let w = -1, t = 0.12;
      for (let k = 0; k < 40; k++) { const j = (rnd() * S.n) | 0; if (lone[j] > t) { t = lone[j]; w = j; } }
      if (w < 0) return;
      drop(w);
    }
    const i = S.n++;
    x[i] = ox[i] = px; y[i] = oy[i] = py; vx[i] = u; vy[i] = v; den[i] = RHO; tone[i] = hue; air[i] = foam; size[i] = 1; lone[i] = age[i] = torn[i] = gone[i] = slit[i] = 0; mates[i] = 12;
  }

  function fleck(what, px, py, u, v, a, r, grow, life) {
    const n = S.m < SPRAY ? S.m++ : (rnd() * SPRAY) | 0; // места нет — вместо какой-нибудь прежней
    spray.set([px, py, u, v, a, r, grow, life, 0, what], n * W);
  }
  function drift(G, dt) {
    for (let i = S.m - 1; i >= 0; i--) {
      const o = i * W, t = spray[o + 8] += dt, what = spray[o + 9], f = exp(-dt * (what === MIST ? 3.2 : what === DROP ? 3.4 / spray[o + 5] : 2.2)); // мелкие капли воздух тормозит сильнее
      let end = t >= spray[o + 7];
      spray[o + 2] *= f; spray[o + 3] = spray[o + 3] * f + (what === MIST ? 60 : what === DROP ? G0 : 620) * dt;
      const px = spray[o] += spray[o + 2] * dt, py = spray[o + 1] += spray[o + 3] * dt; spray[o + 5] += spray[o + 6] * dt;
      if (what === DROP && !end) {
        if (px < G.L + 1 || px > G.R - 1 || py < G.T + 1) end = true;
        else if (Wt.on && py > 700 && Wt.depth(px, py) > 0) { if (rnd() < 0.25) Wt.push(px, py, -0.5 * spray[o + 5], 7, 0.1); end = true; }
        else if (py > G.H) end = true;
        else for (const c of cells[clamp(py / CELL | 0, 0, ROWS - 1) * COLS + clamp(px / CELL | 0, 0, COLS - 1)]) if (touch(px, py, solid[c], 0.5)) { // разбилась о кирпич
          const v = spray[o + 2] * nx + spray[o + 3] * ny;
          if (v < -240 && rnd() < 0.5) fleck(FRONT, px, py, spray[o + 2] - 1.3 * v * nx + (rnd() - 0.5) * 200, spray[o + 3] - 1.3 * v * ny + (rnd() - 0.5) * 200, 0.6, 1 + 0.6 * rnd(), 2, 0.12 + 0.15 * rnd());
          end = true; break;
        }
      }
      if (end) { const l = --S.m * W; if (l !== o) spray.copyWithin(o, l, l + W); }
    }
  }

  // ---------- Откуда вода ----------
  // Вода столба помечена тем, сколько её вытекло до неё (nodes[].s). Всё, что выше линии hand, — уже частицы: ряд за рядом,
  // ровно столько, сколько пролетело. Линия идёт за верхом столба, отставая на LEAD; рвёт голову струи — ждёт её: front — где вода сплошная
  let row = 0, front = 1e9;
  // Тон воды: плавные пятна, вытянутые по течению, — те же складки, что и в столбе ниже
  const hash = (a, b) => { const s = sin(a * 127.1 + b * 311.7) * 43758.5; return s - Math.floor(s); };
  function folds(a, b) {
    const i = Math.floor(a), j = Math.floor(b); let f = a - i, g = b - j; f *= f * (3 - 2 * f); g *= g * (3 - 2 * g);
    return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g;
  }
  function feed(q) {
    const v = q.nodes, n = v.length;
    if (n < 2) return;
    let hand = max(q.top + LEAD, min(front + LEAD * 0.7, q.top + LEAD * 1.4));
    if (q.phase === 'off') { // оседает: столб — только та вода, что ещё летит быстро; вверх линия уже не идёт
      hand = max(hand, S.hand);
      for (let i = 1; i < n; i++) if (v[i].soft && v[i].v < CALM) { const a = v[i - 1], b = v[i]; hand = max(hand, b.y + (a.y - b.y) * clamp((CALM - b.v) / max(a.v - b.v, 1), 0, 1)); break; }
    }
    hand = S.hand = min(q.from, hand);
    for (let i = n - 1; i > 0; i--) { // от верха вниз
      const a = v[i], b = v[i - 1]; // a выше b
      if (b.s <= S.fed) continue;
      const len = b.s - a.s;
      const slow = a.soft ? 230 * (1 - a.v / AK.Pump.V) : 0; // слабая вода расходится чашей
      const row1 = SPACE * 0.87 * clamp(len / max(b.y - a.y, 0.5), 0.35, 4); // ряд от ряда — на SPACE по высоте: замедлилась вода — сжалась, а сами ряды шире
      for (let s = max(S.fed + row1, a.s); s <= b.s; s += row1) {
        const f = len > 0 ? (s - a.s) / len : 1, V = a.v + (b.v - a.v) * f, soft = a.soft && b.soft, wide = a.wide + (b.wide - a.wide) * f, yy = a.y + (b.y - a.y) * f;
        if (yy > hand) return;
        const xx = a.x + (b.x - a.x) * f, u = a.vx + (b.vx - a.vx) * f, half = max(SPACE / 2, wide * (0.84 + 0.08 * q.n) * (21.5 + 0.012 * max(q.from - yy, 0)) - 5), k = max(1, Math.round(2 * half / SPACE)); // на исходе струя тоньше пальца, но не меньше двух капель
        const head = max(0, 1 - s / 130), h2 = head * head; // голова струи: воздух рвёт её на языки, перед ними летят капли
        row ^= 1; S.fed = s;
        for (let j = 0; j <= k - row; j++) {
          const o = (j + row * 0.5) / k * 2 - 1;
          const lane = folds(o * 3.4 + 31.7 * q.shots, s * 0.012), tongue = h2 * (0.42 * lane - 0.3), px = xx + o * half * (1 + 0.25 * h2);
          for (let c = 1.3 * h2; rnd() < c; c--) { const r = rnd(); fleck(DROP, px, yy - 14 * rnd(), u + o * 130 + (rnd() - 0.5) * 420, -V * (1.02 + 0.6 * rnd() * rnd()), 0.6 + 0.4 * rnd(), 0.7 + 1.7 * r * r * r, 0, 0.3 + 0.6 * rnd()); }
          if (lane < 0.25 + 0.5 * h2 && rnd() < 1.6 * head) continue; // между языками пусто
          if (soft && rnd() < 0.3) continue; // она всё равно сожмётся, пока замедляется
          const edge = 1 + 0.26 * (folds(o < 0 ? 3.5 : 17.5, s * 0.04) - 0.5); // край струи волнистый: она бурлит
          add(xx + o * half * edge * (1 + 0.25 * h2) + (rnd() - 0.5) * 0.7, yy + (rnd() - 0.5) * 0.7, u + o * (26 + 120 * h2 + slow) + (rnd() - 0.5) * (40 + 240 * h2 + slow), -V * (1 - 0.03 * o * o + (rnd() - 0.5) * 0.03 + tongue), 0.05 + head * (0.2 + 0.6 * rnd()) + 0.3 * rnd() * rnd() + 0.2 * o * o, 0.6 * folds(o * 1.7 + 9, s * 0.021) + 0.3 * folds(o * 3.6, s * 0.05) + 0.1 * rnd());
          if (soft && !torn[S.n - 1]) torn[S.n - 1] = -0.1 - 0.35 * rnd(); // напора нет: дальше её тянет тяжесть, а рваться ей рано
        }
      }
    }
  }

  // ---------- Препятствия ----------
  const damp = S.damp = []; // мокрые кирпичи: k.wet, 0…1, — сохнут
  // Кирпичи с настоящими гранями, тарелка и сундук — кругами. Сетка CELL px: в клетке — номера тех, кто до неё достаёт
  const CELL = 24, COLS = 31, ROWS = 42, solid = [], cells = Array.from({ length: COLS * ROWS }, () => []), used = [];
  // Ракетка: фонтан падает и на неё, разбивается и стекает по краям
  const board = { deck: true, world: new Float32Array(16), x: 0, y: 0, rad: 0 };
  function deck(p) {
    const a = p.hw + p.r * 0.4, b = p.hw - p.r * 0.4, r = p.r, c = p.r * 0.4;
    [-b, -r, b, -r, a, -c, a, c, b, r, -b, r, -a, c, -a, -c].forEach((d, i) => { board.world[i] = d + (i % 2 ? p.y : p.x); });
    board.x = p.x; board.y = p.y; board.rad = a;
    return board;
  }
  function solids(G, x0, y0, x1, y1) {
    for (const c of used) cells[c].length = 0;
    used.length = solid.length = 0;
    const put = o => {
      if (o.x + o.rad < x0 || o.x - o.rad > x1 || o.y + o.rad < y0 || o.y - o.rad > y1) return;
      const n = solid.push(o) - 1, r = o.rad + 4;
      for (let j = max(0, ((o.y - r) / CELL) | 0), je = min(ROWS - 1, ((o.y + r) / CELL) | 0); j <= je; j++)
        for (let i = max(0, ((o.x - r) / CELL) | 0), ie = min(COLS - 1, ((o.x + r) / CELL) | 0); i <= ie; i++) { const c = j * COLS + i; if (!cells[c].length) used.push(c); cells[c].push(n); }
    };
    for (const k of G.bricks) if (k.alive && !k.ghost) put(k);
    put(deck(G.paddle));
    const u = G.ufo;
    if (AK.Ufo.flying(u)) for (const [d, r] of [[-34, 13], [0, 20], [34, 13]]) put({ x: u.x + d * u.s, y: u.y, rad: r * u.s, circle: r * u.s });
    const c = G.event?.kind === 'chest' && AK.Events.targets(G)[0];
    if (c) put({ x: c.x, y: c.y, rad: c.rad, circle: c.rad });
  }
  // Удар частицы i о грань с нормалью nx, ny: часть воды уходит из плоскости — брызгами на зрителя
  function burst(i, nx, ny, hit) {
    hit = min(hit / 6, 1);
    if (rnd() < 0.3 * hit) {
      const a = rnd() * 6.283, v = 60 + 380 * rnd() * hit;
      fleck(FRONT, x[i], y[i], cos(a) * v + nx * 90, sin(a) * v * 0.8 + ny * 90, 0.5 + 0.5 * rnd(), 1.1 + 1.5 * rnd() * rnd(), 2 + 5 * rnd(), 0.14 + 0.3 * rnd());
    }
    if ((haze += 0.05 * hit) > 1) { haze = 0; fleck(MIST, x[i], y[i], nx * 120 + (rnd() - 0.5) * 260, ny * 90 + (rnd() - 0.5) * 120, 0.16 + 0.1 * rnd(), 16 + 10 * rnd(), 60, 0.35 + 0.3 * rnd()); }
    torn[i] = max(torn[i], 0.001);
    if (rnd() < AWAY * hit) gone[i] = 1;
  }
  // Точка ближе gap к грани кирпича k или внутри него? nx, ny — куда её вытолкнуть, deep — насколько (меньше нуля)
  let nx = 0, ny = 0, deep = 0;
  function touch(px, py, k, gap) {
    if (k.circle) {
      nx = px - k.x; ny = py - k.y; const l = hypot(nx, ny) || 1;
      deep = l - k.circle - gap; nx /= l; ny /= l;
      return deep < 0;
    }
    const v = k.world, n = v.length; let best = 1e9, bx = 0, by = 0, inside = false;
    for (let a = 0, b = n - 2; a < n; b = a, a += 2) {
      const ax = v[b], ay = v[b + 1], ex = v[a] - ax, ey = v[a + 1] - ay;
      if ((v[a + 1] > py) !== (ay > py) && px < ax + (py - ay) / ey * ex) inside = !inside;
      const t = clamp(((px - ax) * ex + (py - ay) * ey) / (ex * ex + ey * ey || 1), 0, 1), cx = px - ax - ex * t, cy = py - ay - ey * t, l = cx * cx + cy * cy;
      if (l < best) { best = l; bx = cx; by = cy; }
    }
    const l = sqrt(best);
    if (!inside && l >= gap) return false;
    if (l < 1e-4) { nx = 0; ny = 1; deep = -gap; }
    else { const s = inside ? -1 / l : 1 / l; nx = bx * s; ny = by * s; deep = (inside ? -l : l) - gap; }
    return true;
  }
  // Частицу i — наружу из кирпича k. Вода прилипает к грани, а не отскакивает: брызги — от давления соседей
  function out(i, k) {
    if (!touch(x[i], y[i], k, SKIN)) return false;
    // скорость вдоль грани — почти без потерь; удар вспенивает
    const vn = (x[i] - ox[i]) * nx + (y[i] - oy[i]) * ny;
    x[i] -= nx * deep; y[i] -= ny * deep;
    if (vn < -0.4 && k.world && !k.deck) { if (!(k.wet > 0)) damp.push(k); k.wet = min(1, (k.wet || 0) + 0.03); }
    if (vn > -1) return true;
    air[i] = min(1, air[i] - vn * 0.06);
    ox[i] += (x[i] - ox[i] + nx * vn) * RUB; oy[i] += (y[i] - oy[i] + ny * vn) * RUB; // часть хода теряется в завихрениях
    if (vn < -2) burst(i, nx, ny, -vn);
    return true;
  }

  // ---------- Жидкость ----------
  const PAIRS = 60000, pi = new Uint16Array(PAIRS), pj = new Uint16Array(PAIRS), pw = new Float32Array(PAIRS), pnx = new Float32Array(PAIRS), pny = new Float32Array(PAIRS);
  let np = 0, head = new Int32Array(4096), next = new Int32Array(MAX);
  function pairs() {
    const n = S.n; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) { if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i]; den[i] = near[i] = mates[i] = 0; }
    const w = ((x1 - x0) / HR | 0) + 3, h = ((y1 - y0) / HR | 0) + 3, H2 = HR * HR;
    if (w * h > head.length) head = new Int32Array(w * h * 2);
    head.fill(-1, 0, w * h); np = 0;
    // Клетки заполняем по порядку частиц: пара находится один раз — у той, что пришла второй
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i], c = ((yi - y0) / HR | 0) * w + w + ((xi - x0) / HR | 0) + 1;
      for (let r = c - w; r <= c + w; r += w) for (let o = r - 1; o <= r + 1; o++) for (let j = head[o]; j >= 0; j = next[j]) {
        const dx = xi - x[j], dy = yi - y[j], d2 = dx * dx + dy * dy;
        if (d2 >= H2 || np >= PAIRS) continue;
        const d = sqrt(d2) || 0.01, u = 1 - d / HR, u2 = u * u;
        den[i] += u2; den[j] += u2; near[i] += u2 * u; near[j] += u2 * u; mates[i]++; mates[j]++;
        pi[np] = i; pj[np] = j; pw[np] = u; pnx[np] = dx / d; pny[np] = dy / d; np++;
      }
      next[i] = head[c]; head[c] = i;
    }
  }
  function sub(G, h, hard) {
    const n = S.n, inv = 1 / h, L = G.L + 1, R = G.R - 1, top = G.T + 1;
    for (let i = 0; i < n; i++) {
      // Пока струя летит, снизу её толкает столб: скорость та же, что у него. Разбилась — тяжесть её тянет вниз, оторвавшуюся тормозит воздух
      if (torn[i]) { const f = lone[i] > 0 ? 1 - 1.6 * h : 1; vx[i] *= f; vy[i] = vy[i] * f + (vy[i] < 0 ? fall : G0) * h; }
      ox[i] = x[i]; oy[i] = y[i]; x[i] += vx[i] * h; y[i] += vy[i] * h;
    }
    pairs();
    gx.fill(0, 0, n); gy.fill(0, 0, n);
    for (let p = 0; p < np; p++) {
      const i = pi[p], j = pj[p], u = pw[p], a = min(2.6, u * max(PRESS * (den[i] + den[j] - 2 * RHO) + NEAR * (near[i] + near[j] - 2 * RHO3), -PULL));
      gx[i] += pnx[p] * a; gy[i] += pny[p] * a; gx[j] -= pnx[p] * a; gy[j] -= pny[p] * a;
    }
    for (let i = 0; i < n; i++) {
      const g = gx[i] * gx[i] + gy[i] * gy[i], k = (g > 16 ? 4 / sqrt(g) : 1) * (torn[i] < 0 ? 0.33 : 1); // без напора она мягче: не взрывается, а переваливается
      x[i] += gx[i] * k; y[i] += gy[i] * k;
      if (hard) { const c = cells[clamp(y[i] / CELL | 0, 0, ROWS - 1) * COLS + clamp(x[i] / CELL | 0, 0, COLS - 1)]; let t = 0; for (let a = 0; a < c.length; a++) if (out(i, solid[c[a]])) t++; if (t > 1) { ox[i] += (x[i] - ox[i]) * SEEP; oy[i] += (y[i] - oy[i]) * SEEP; slit[i] = min(1, slit[i] + 0.1); } }
      if (x[i] < L) x[i] = L; else if (x[i] > R) x[i] = R;
      if (y[i] < top) { if (vy[i] < -300) burst(i, 0, 1, (top - y[i]) * 0.7); y[i] = top; torn[i] = max(torn[i], 0.001); }
      vx[i] = (x[i] - ox[i]) * inv; vy[i] = (y[i] - oy[i]) * inv;
    }
    for (let p = 0; p < np; p++) { // вязкость; в давке соседей много — каждому поровну, иначе скорости раскачаются
      const i = pi[p], j = pj[p], k = pw[p] * min(MIX, 0.9 / max(mates[i], mates[j])), a = (vx[j] - vx[i]) * k, b = (vy[j] - vy[i]) * k;
      vx[i] += a; vy[i] += b; vx[j] -= a; vy[j] -= b;
    }
  }

  function shred(i) {
    for (let k = 1 + (rnd() * 2.4 | 0); k > 0; k--) {
      const a = rnd() * 6.283, v = 20 + 130 * rnd(), q = rnd();
      fleck(DROP, x[i] + cos(a) * 3, y[i] + sin(a) * 3, vx[i] + cos(a) * v, vy[i] + sin(a) * v, 0.6 + 0.4 * rnd(), 0.6 + 1.5 * q * q * q, 0, 0.5 + 0.9 * rnd());
    }
  }

  // Вода бьёт из трещины кирпича: из точки по направлению u, v
  S.leak = (px, py, u, v) => { fleck(rnd() < 0.7 ? DROP : FRONT, px, py, u * (0.6 + 0.6 * rnd()) + (rnd() - 0.5) * 60, v * (0.6 + 0.6 * rnd()) + (rnd() - 0.5) * 60, 0.8, 0.8 + 0.8 * rnd(), 0, 0.25 + 0.4 * rnd()); };
  // Кирпич поддался: из места удара — брызги во все стороны и клуб пыли
  S.slam = (px, py, k) => {
    for (let i = 0; i < 16 * k; i++) { const a = rnd() * 6.283, v = 120 + 420 * rnd() * rnd(); fleck(FRONT, px + (rnd() - 0.5) * 26, py - 6 * rnd(), cos(a) * v, sin(a) * v - 60, 0.6 + 0.4 * rnd(), 1.1 + 1.7 * rnd() * rnd(), 5 * rnd(), 0.16 + 0.32 * rnd()); }
    for (let i = 0; i < 3; i++) fleck(MIST, px + (rnd() - 0.5) * 30, py - 8 * rnd(), (rnd() - 0.5) * 240, -60 + (rnd() - 0.5) * 160, 0.2 * k, 14 + 8 * rnd(), 75, 0.35 + 0.3 * rnd());
  };

  // ---------- Шаг ----------
  S.step = (G, q, dt) => {
    if (q.phase === 'jet' && !q.fresh) { q.fresh = true; S.fed = 0; front = q.y - 26; }
    if (q.v) q.from = q.y - 26;
    fall += ((q.phase === 'off' ? AK.Pump.FALL : G0) - fall) * (1 - exp(-dt * 6));
    if (q.phase === 'drink') q.fresh = false;
    if (q.nodes.length > 1) feed(q);
    for (let i = damp.length - 1; i >= 0; i--) { const k = damp[i]; k.wet -= dt * 0.22; if (k.wet <= 0 || !k.alive) { k.wet = 0; damp.splice(i, 1); } }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < S.n; i++) { if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i]; }
    for (let i = 0; i < S.m; i++) { const o = i * W, a = spray[o], b = spray[o + 1]; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; }
    if (!S.n && !S.m) return;
    solids(G, x0 - 20, y0 - 20, x1 + 20, y1 + 20);
    if (S.m) drift(G, dt);
    if (!S.n) return;
    const subs = q.phase === 'off' ? SUB - 1 : SUB; // без напора вода медленнее, ей хватает и двух
    for (let k = 0; k < subs; k++) sub(G, dt / subs, solid.length > 0);
    drag(G, dt);
    front = S.hand;
    for (let i = S.n - 1; i >= 0; i--) {
      age[i] += dt;
      if (torn[i] || vx[i] * vx[i] > 120000) torn[i] += dt; // разбившийся поток: чем дольше летит, тем мельче дробится
      const rho = den[i] / RHO, thin = clamp(1.7 - rho * 1.8, 0, 1) * (0.5 + 0.5 * min(1, torn[i] * 14));
      size[i] += (1 - 0.5 * max(thin, slit[i]) - size[i]) * (1 - exp(-dt * 16));
      if (slit[i] > 0) { slit[i] = max(0, slit[i] - dt * 5); air[i] *= exp(-dt * 30 * slit[i]); } // в щели тонкая прозрачная струйка, без пены
      if (rho < 0.5 || mates[i] < 5) lone[i] += dt; else lone[i] = max(0, lone[i] - dt);
      if (lone[i] > 0.024 && !torn[i]) { shred(i); lone[i] = 0; vx[i] *= 0.7; vy[i] += (-AK.Pump.V - vy[i]) * 0.5; } // струя ещё летит: с её головы срывает капли, но сама она цела
      if (lone[i] > 0.034 || torn[i] > 0.08 && rho < 0.85 && rnd() < dt * 130 * (torn[i] - 0.08) * (1 - rho)) { shred(i); drop(i); continue; }
      air[i] = max(0.05, air[i] - dt * (lone[i] > 0 ? 0.6 : 1.1));
      if (Wt.on && y[i] > 700 && Wt.depth(x[i], y[i]) > 0) { if (rnd() < 0.16) Wt.push(x[i], y[i], -1.1 * size[i], 7, 0.12); drop(i); continue; }
      if (gone[i] || y[i] > G.H || !(x[i] === x[i])) drop(i); else if (mates[i] > 7 && y[i] < front) front = y[i];
    }
  };
  // Течение у точки: средняя скорость воды в r px (out[0], out[1]) и сколько её там, 0…1
  S.flow = (px, py, r, out) => {
    let k = 0, a = 0, b = 0; const r2 = r * r;
    for (let i = 0; i < S.n; i++) { const dx = x[i] - px, dy = y[i] - py; if (dx * dx + dy * dy < r2) { k++; a += vx[i]; b += vy[i]; } }
    if (k) { out[0] = a / k; out[1] = b / k; }
    return min(1, k * SPACE * SPACE / (3.14 * r2) * 1.3);
  };
  const w = [0, 0];
  function drag(G, dt) { // обломки несёт течением: крупные разгоняются медленнее
    for (const d of G.debris) {
      if (d.hold > 0 || d.inW) continue;
      const k = S.flow(d.x, d.y, d.r + 9, w);
      if (!k) continue;
      const f = 1 - exp(-dt * 90 * k / (4 + d.r));
      d.w += (w[0] - d.vx) * f * 0.02; d.vx += (w[0] - d.vx) * f; d.vy += (w[1] - d.vy) * f; d.still = 0;
    }
  }
})(window.AK);
