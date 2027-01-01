'use strict';
// «Последний танец»: бальный зал затонувшего лайнера. Под потолком зеркальный шар, а шар этот — музыкальная шкатулка: пока она играет,
// призраки не могут остановиться. Рисунок — disco-draw.js, disco-gl.js, disco-works.js и disco-mech.js, зал — tools/disco.
//
// Шар — поясá плоских зеркал. Он висит в плоскости поля и крутится вокруг вертикальной оси, поэтому мяч бьёт по его краю: в какое
// зеркало — решают высота и поворот. Поворот известен наперёд, и прицел показывает настоящее зеркало. Удар раскалывает его и
// соседей, второй — выбивает, и изнутри бьёт свет. В дыру мяч влетает, прокатывается по зубьям механизма и вылетает с другой стороны
// горячим. Шкатулка хитрая: пространство в ней скручено пружиной, и чем больше дыр, тем сильнее его выворачивает наружу — шар тянет к
// себе всё вокруг. События — по одному, между ними тишина (GAP):
//   завод — ключ проворачивается с треском, LONG с тянет изо всех сил, и выбитые зеркала летят обратно; влетит в это время мяч в
//   дыру — шестерни заклинит, и сорвёт целый пояс;
//   темнота — прожекторы гаснут, светят только шкатулка и мяч, и зайчики по стенам бегут от него;
//   гости — двое за игру, добрый и вредный (disco-guests.js).
// А в тишине он отбивается: бросает в ракетку свои зеркала (disco-volley.js).
//
// В середине — живое сердце шкатулки, раскалённый шар. Его берегут двадцать шесть шестерён (SLOTS), и у каждой своё место на сфере.
// Пока есть зеркала, шестерням ничего не делается. Мало зеркал — скорлупа осыпается пояс за поясом (SHOW), и видно всё, что было внутри.
// Цепь такого не держит и лопается; сердце ловит механизм в воздухе, и дальше он парит сам. Куда мяч его ударил, туда он и
// разворачивается, потом успокаивается. Шестерни теперь ломаются: нет её там, куда летит мяч, — путь к сердцу открыт. От раны лопается виток пружины,
// вальс садится, сердце бьётся чаще и краснеет и перетягивает на дыру уцелевшую шестерню — пока есть что тянуть. Последний удар —
// тишина и рассвет, и на ракетку ложится ключ.
(function (AK) {
  const { U, P } = AK, { clamp, TAU, smooth, lerp } = U;
  const X = 360, Y = 330, R = 150;                 // шар, px поля
  const BELTS = 13, ROUND = 26;                    // поясов и зеркал в самом широком
  const SETTLE = 1.1;                              // от раны механизм срывается с места и крутится, пока не успокоится, с
  const KEEP = 0.54;                               // осталось меньше — скорлупа рушится
  const SPIN = 0.2256;                             // рад/с: зеркало на своё место — за две доли вальса
  const KICK = 0.16, KICK_MAX = 0.75, CALM = 3.2;  // насколько удар подкручивает и за сколько это проходит
  const GAP = 25, FIRST = 22;                      // тишина между событиями; от первой дыры до первого завода
  const WARN = 1.7, LONG = 3.2, FADE = 0.8;        // завод: ключ затрещал, тянет и собирает зеркала, отпустило
  const SPUN = 3.4, BACK = [0.60, 0.48];           // на сколько рад завод провернёт шар; каждые сколько с возвращается зеркало — в первый раз и потом
  const DARK = 12;                                 // темнота, с
  // Скорлупы больше нет, с от начала: peel — когда сорвётся первый пояс и последний, turn — механизм показывает себя со всех сторон, open —
  // расправляется, creak — цепь трещит, snap — лопнула. FREE — сколько падает, пока сердце не поймает; с ним — FALL
  const SHOW = { peel: [0.3, 2.2], turn: [0.8, 6.0], open: [0.12, 0.95], creak: 5.4, snap: 6.3 }, FREE = 0.42, FALL = SHOW.snap + FREE, HEAVY = 900;
  // Парит: TUMBLE — кувырок вглубь, рад/с; BOB — на сколько px и как быстро покачивается
  const TUMBLE = 0.09, BOB = [7, 0.61, 9, 0.93];
  // Мяч его крутит: PUSH — насколько, рад/с, LEAN — насколько мяч ниже середины колеса, то есть сколько уходит вглубь; TOP — быстрее не бывает
  const PUSH = 1.6, LEAN = 0.45, TOP = 6.5;
  const AWAY = 232, ROUNDS = 1.9, FREED = 1.1;     // пока механизм показывает себя, мяч кружит вокруг: на каком расстоянии, рад/с, и через сколько с после FALL отпущен
  const CORE = 6, DEEP = 4, TURN = [-0.60, 0.54, -0.48, 0.44, -0.40, 0.36], PACE = [0.40, 0.48, 0.58, 0.70, 0.84, 1], SLOW = [0, 0.8, 1.6, 2.5, 3.5, 4.6]; // ран до конца; как механизм плывёт по кругу, рад/с, и ход шестерён — сколько ещё осталось; насколько села музыка. DEEP — глубже сердце в старых записях под скорлупой не ранено
  const RHO = 0.62, ZOOM = 1.32, RING = 121;       // шестерни сходятся зубьями на этом радиусе (доли R); скорлупы нет — механизм расправляется, и мяч бьётся о круг RING, px
  const LIFE = [4, 3, 2], PAY = [600, 300, 150], MOVE = 1.0, GATHER = 8; // сколько ударов держит большая, средняя, малая; очки; за сколько сердце перетягивает шестерню, с, и сколько их за раз
  const LARGE = 1.25, POLE = 28 * LARGE, HELM = 15 * LARGE, LEVER = 26;                     // ключ торчит из макушки механизма: во сколько раз он крупнее, на сколько px его середина выше круга RING, а штурвал — выше середины; шар, которым мяч его чувствует
  const FAR = 455;                                 // дальше от середины не тянет: у ракетки мяч летит прямо
  // Висит — качается маятником на цепи от CEIL до середины шара: размах SWAY рад/с, туда и обратно — ровно два такта вальса. IDLE — на сколько
  // px ходит сам, SHOVE — сколько px/с добавит удар точно в бок, WILD — сильнее не раскачать, DAMP — как скоро это пройдёт. LULL — за сколько с
  // разойдётся или притихнет, STILL — скорлупа рушится: за сколько с замрёт
  const BPM = 112, CEIL = 26, ROPE = Y - CEIL, SWAY = TAU / (6 * 60 / BPM), IDLE = 20, SHOVE = 60, WILD = 34, DAMP = 0.13, LULL = 1.4, STILL = 4.5;
  const THROUGH = 0.8, DRINK = 0.85, SPIT = 0.24;  // сколько мяч внутри: катясь по зубьям, падая к сердцу, вылетая от него

  const ROWS = [], PLATES = [];
  for (let b = 0; b < BELTS; b++) {
    const lat = Math.PI / 2 - (b + 0.5) / BELTS * Math.PI, n = Math.max(5, Math.round(ROUND * Math.cos(lat)));
    ROWS.push({ b, lat, n, at: PLATES.length });
    for (let i = 0; i < n; i++) PLATES.push({ id: PLATES.length, b, i, lat, lon: (i + 0.5) / n * TAU, near: [] });
  }
  const N = PLATES.length, wrap = a => a - TAU * Math.floor(a / TAU), diff = a => a - TAU * Math.round(a / TAU);
  const cell = (b, lon) => { const q = ROWS[b]; return q.at + Math.floor(wrap(lon) / TAU * q.n) % q.n; };
  for (const p of PLATES) {
    const q = ROWS[p.b];
    p.near.push(q.at + (p.i + 1) % q.n, q.at + (p.i + q.n - 1) % q.n);
    for (const b of [p.b - 1, p.b + 1]) if (ROWS[b]) p.near.push(cell(b, p.lon));
  }

  // Места шестерён: шесть больших — на гранях куба, восемь средних — на вершинах, двенадцать малых — на рёбрах. k — какая, z — ось,
  // x — что у неё против нуля (место соседа), half — половина угла, под которым её видно из середины. Почему так — disco-works.js
  const TEETH = [48, 30, 16], CORNER = Math.acos(1 / Math.sqrt(3)), MID = Math.atan2(Math.sin(CORNER), TEETH[0] / TEETH[1] + Math.cos(CORNER)), HALF = [CORNER - MID, MID, Math.PI / 4 - CORNER + MID];
  const AXES = [[0, 0, 1], [1, 0, 0], [0, 1, 0]], SLOTS = [];
  {
    const unit = a => { const l = Math.hypot(...a); return a.map(c => c / l); }, two = [1, -1], add = (k, z, x) => SLOTS.push({ k, z: unit(z), x: unit(x), half: HALF[k], cos: Math.cos(HALF[k]), sin: Math.sin(HALF[k]) });
    AXES.forEach((a, i) => { for (const s of two) add(0, a.map(c => c * s), AXES[(i + 1) % 3]); });
    for (const x of two) for (const y of two) for (const z of two) add(1, [x, y, z], [2 * x, -y, -z]);
    AXES.forEach((a, i) => { const b = AXES[(i + 1) % 3]; for (const s of two) for (const q of two) add(2, a.map((c, j) => c * s + b[j] * q), a.map((c, j) => c * s - b[j] * q)); });
  }
  // at — на каком месте, hp — сколько ещё держит; hot — только что ударили; move — сердце тянет её с места from
  const fresh = () => SLOTS.map((s, i) => ({ i, k: s.k, at: i, hp: LIFE[s.k], hot: 0, move: null }));

  let api = null, seed = 1;
  const guest = () => D.Guests;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  rnd.range = (a, b) => a + (b - a) * rnd();
  rnd.pick = a => a[Math.floor(rnd() * a.length)];

  const D = AK.Disco = { X, Y, R, N, BELTS, ROUND, ROWS, PLATES, RING, CORE, DEEP, ZOOM, RHO, SLOTS, HALF, AXES, LIFE, MOVE, TEETH, FALL, SHOW, FREE, WARN, LONG, FADE, DARK, THROUGH, DRINK, SPIT, GAP, BPM, CEIL, SWAY, IDLE, WILD, STILL, KEEP, cell, fresh, from: null };
  D.init = a => { api = a; D.kit = { api, rnd, tell, crack, out, hurt, chip }; };     // kit — для гостей (disco-guests.js) и бросков (disco-volley.js)

  D.start = G => {
    seed = ((G.seed || 1) * 7919 + 17) % 2147483646 + 1;
    for (let i = 0; i < 5; i++) rnd();
    const g = G.disco = {
      hp: new Uint8Array(N).fill(2),
      hot: new Float32Array(N),                    // только что ударили, 0…1
      gone: new Float32Array(N),                   // выбито: 0 — цело … 1 — дыра
      gold: rnd.pick(PLATES.filter(p => p.b > 3 && p.b < 10)).id, got: false, lost: false, // золотое зеркальце — звезда
      t: 0, phi: rnd() * TAU, kick: 0, left: N,
      sw: { t: 0, o: 0, v: 0, k: 0 },              // качается: сколько уже, на сколько px сбит ударами и как быстро идёт, насколько разошёлся 0…1
      stage: 'hush', at: 0,                        // hush — темно и тихо, dance, fall, ring; at — сколько длится
      lit: 0, out: 0, pull: 0, breath: 0, shake: 0, // горят ли прожекторы; темнота; тяга у шара, px/с²; завод 0…1
      now: null, next: 1e9, plan: [], told: {}, queue: [], home: [],
      inside: [], fly: [], core: CORE, snap: 1, rush: 0, glow: 0,
      gears: fresh(), loose: [],                   // шестерни; те, что вылетели и падают
      fl: null, orbit: [], flare: 0, chain: 0,     // механизм парит (adrift); мячи, что кружат вокруг него; вспышка сердца; сколько с, как лопнула цепь
      tap: -1,                                     // когда мяч последний раз задел ключ
      beat: 0, knock: false, pain: 0,              // сердце: где оно в своём ударе, 0…1; только что ранено
      waltz: 0, step: 0, ball: 0,                  // бал: сколько оборотов сделала пара, её ход (1 — обычный), сколько секунд танцуют
      run: rnd() * 6, pace: 0, key: 0,             // поворот шестерён и их ход, рад/с; поворот ключа
      wake: null, again: false, saved: 0,
    };
    D.Volley.start(g);
    const [one, two] = guest().pick(rnd);
    g.plan = [one, 'breath', two, 'dark', 'breath', 'dark', 'breath'];
    if (!G.demo && D.from) resume(G, D.from);
  };

  // ---------- Где что ----------
  // Куда повернётся шар через t с
  D.PACE = PACE;
  const bare = g => g.stage === 'ring' && !(g.wake && g.wake.t > T.burst);         // скорлупы нет
  const lap = u => TAU * smooth(clamp((u - SHOW.turn[0]) / (SHOW.turn[1] - SHOW.turn[0]), 0, 1)); // …и показывает себя: целый оборот
  const round = (g, t) => (g.stage === 'fall' ? lap(g.at + t) - lap(g.at) : 0);
  D.phi = (g, t = 0) => g.phi + (g.stage === 'hush' ? 0 : SPIN * t + g.kick * CALM * (1 - Math.exp(-t / CALM)) + guest().twist(g, t) + wound(g, t) + round(g, t));
  // Завод проворачивает и сам шар: на сколько — за следующие t с
  const spun = t => SPUN * smooth(clamp((t - WARN * 0.7) / (LONG + FADE), 0, 1));
  const wound = (g, t) => { const e = g.now; return e?.kind === 'breath' && !e.choke ? spun(e.t + t) - spun(e.t) : 0; };
  // Какое зеркало окажется на краю шара там, куда из середины смотрит (nx, ny), через t с
  D.rim = (g, nx, ny, t = 0) => {
    const l = D.lean(g, t), c = Math.cos(l), s = Math.sin(l); [nx, ny] = [nx * c - ny * s, ny * c + nx * s];
    const lat = Math.asin(clamp(-ny, -1, 1)), b = clamp(Math.floor((Math.PI / 2 - lat) / Math.PI * BELTS), 0, BELTS - 1);
    return cell(b, (nx < 0 ? -Math.PI / 2 : Math.PI / 2) - D.phi(g, t));
  };
  // Точка шара над зеркалом p: x, y — px поля, z — к зрителю
  D.spot = (g, p, r = R) => { const a = p.lon + g.phi, c = Math.cos(p.lat); return [...D.at(g, r * c * Math.sin(a), r * Math.sin(p.lat)), r * c * Math.cos(a)]; };
  // …над точкой (x, y) от середины, y вверх, пока он не наклонился; и обратно: что сейчас в точке поля (px, py)
  D.at = (g, x, y) => { const [cx, cy] = D.mid(g), l = D.lean(g), c = Math.cos(l), s = Math.sin(l); return [cx + x * c - y * s, cy - x * s - y * c]; };
  D.of = (g, px, py) => { const [cx, cy] = D.mid(g), l = D.lean(g), c = Math.cos(l), s = Math.sin(l), x = px - cx, y = cy - py; return [x * c + y * s, y * c - x * s]; };
  // Радиус того, обо что бьётся мяч: шар, осыпающаяся скорлупа, шестерни
  const opened = (g, t = 0) => (bare(g) ? smooth(clamp((g.at + t - SHOW.open[0]) / (SHOW.open[1] - SHOW.open[0]), 0, 1)) : 0);
  D.size = (g, t = 0) => (g.stage === 'ring' && g.wake ? RING : lerp(R, RING, opened(g, t)));
  // Повернуть вокруг оси (x, y, z) столбцы по три числа: тело или одну стрелку
  const spinBy = (f, [x, y, z], a) => {
    const l = Math.hypot(x, y, z) || 1, c = Math.cos(a), s = Math.sin(a), o = []; x /= l; y /= l; z /= l;
    for (let i = 0; i < f.length; i += 3) { const p = f[i], q = f[i + 1], r = f[i + 2], d = (x * p + y * q + z * r) * (1 - c); o.push(p * c + (y * r - z * q) * s + x * d, q * c + (z * p - x * r) * s + y * d, r * c + (x * q - y * p) * s + z * d); }
    return o;
  };
  // ---------- Парит ----------
  // f — как стоит сейчас, w — куда его крутнуло, рад/с по осям зрителя (x вправо, y вверх, z к нам): гаснет за SETTLE. Сам он плывёт по кругу
  // (a) и понемногу кувыркается вглубь вокруг оси, что смотрит под углом dl. o, v — на сколько px его сбило с места и как быстро несёт.
  // Всё это — по формуле, а не шаг за шагом: прицел смотрит на секунды вперёд и видит то же самое
  const AHEAD = [0, 0, 1], side = q => [Math.cos(q.dl), Math.sin(q.dl), 0];
  const turned = (q, t, w = q.w) => {
    const l = Math.hypot(...w);
    return spinBy(spinBy(l > 1e-4 ? spinBy(q.f, w, l * SETTLE * (1 - Math.exp(-t / SETTLE))) : q.f, side(q), TUMBLE * t), AHEAD, q.a * t);
  };
  const sprung = (o, v, t, HOLD = 3.4, SLACK = 0.42) => { // куда вернёт сердце (или цепь): место и скорость
    const n = SLACK * HOLD, m = HOLD * Math.sqrt(1 - SLACK * SLACK), e = Math.exp(-n * t), c = Math.cos(m * t), s = Math.sin(m * t);
    return [e * (o * c + (v + n * o) / m * s), e * (v * c - (n * v + HOLD * HOLD * o) / m * s)];
  };
  // Отпустить механизм парить: w — рывок, vy — как быстро он при этом падал
  D.adrift = (g, w = [0, 0, 0], oy = 0, vy = 0) => { g.fl = { f: D.frame(g), w, a: TURN[clamp(g.core, 1, CORE) - 1], dl: rnd() * TAU, o: [0, oy], v: [0, vy] }; };
  function drift(g, dt) {
    const q = g.fl, k = Math.exp(-dt / SETTLE), f = turned(q, dt);
    q.w = spinBy(spinBy(q.w.map(c => c * k), side(q), TUMBLE * dt), AHEAD, q.a * dt); q.dl = diff(q.dl + q.a * dt);
    // за тысячи шагов оси разошлись бы на волосок: держим их прямыми
    const l = Math.hypot(f[0], f[1], f[2]), x = [f[0] / l, f[1] / l, f[2] / l], d = f[3] * x[0] + f[4] * x[1] + f[5] * x[2], y = [f[3] - d * x[0], f[4] - d * x[1], f[5] - d * x[2]], m = Math.hypot(...y);
    for (let i = 0; i < 3; i++) y[i] /= m;
    q.f = [...x, ...y, x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    for (const i of [0, 1]) [q.o[i], q.v[i]] = sprung(q.o[i], q.v[i], dt);
  }
  // Мяч летел (vx, vy) и ударил в (x, y) от середины, px: механизм разворачивается туда, куда его толкнули, и чуть отлетает. lean — насколько вглубь
  function shove(g, x, y, vx, vy, k, lean = LEAN) {
    const q = g.fl, l = Math.hypot(vx, vy) || 1, ux = vx / l, uy = -vy / l, rx = x / RING, ry = -y / RING, turn = rx * uy - ry * ux;
    if (!q) return;
    [-lean * uy, lean * ux, turn].forEach((c, i) => { q.w[i] += PUSH * k * c; });
    const n = Math.hypot(...q.w); if (n > TOP) q.w = q.w.map(c => c * TOP / n);
    q.v[0] += 75 * k * ux; q.v[1] -= 75 * k * uy;
    g.pace += 1.6 * k * (turn < 0 ? -1 : 1);
  }
  // Шестерня вылетела и толчок унесла с собой, а механизм, полегчав с этой стороны, поворачивается дырой к краю: в неё успеешь прицелиться
  function show(g, i) {
    const q = g.fl, z = SLOTS[i].z, p = [0, 1, 2].map(c => q.f[c] * z[0] + q.f[3 + c] * z[1] + q.f[6 + c] * z[2]), l = Math.hypot(p[0], p[1]), a = Math.asin(clamp(p[2], -1, 1)) / SETTLE;
    if (l < 1e-3) return;
    q.w = [-p[1] / l * a, p[0] / l * a, 0.35 * q.w[2]];
    q.dl = Math.atan2(p[1], p[0]) + rnd.range(-0.6, 0.6); // и кувыркается теперь почти вокруг неё
  }
  // ---------- Качается ----------
  // Тоже по формуле. Рядом люстра — притихает: вдвоём им там тесно
  const lull = g => (g.now?.kind === 'lustre' && !g.now.hit ? 0.1 : 1);
  const swung = (g, t) => {
    const q = g.sw, fall = g.stage === 'fall' ? 1 - smooth(clamp((g.at + t) / STILL, 0, 1)) : g.stage === 'dance' ? 1 : 0, k = lull(g);
    return fall ? fall * (k + (q.k - k) * Math.exp(-t / LULL)) * (IDLE * Math.sin(SWAY * (q.t + t)) + sprung(q.o, q.v, t, SWAY, DAMP)[0]) : 0;
  };
  // На сколько рад отклонилась цепь, а с ней и шар: вправо — больше нуля
  D.lean = (g, t = 0) => swung(g, t) / ROPE;
  function sway(g, dt) {
    const q = g.sw, k = lull(g);
    q.t += dt; q.k = k + (q.k - k) * Math.exp(-dt / LULL); [q.o, q.v] = sprung(q.o, q.v, dt, SWAY, DAMP);
  }
  // Мяч летел (vx, vy) и ударил шар там, куда из середины смотрит (nx, ny): толкнул его от себя
  function rock(g, nx, ny, vx, vy) {
    const q = g.sw, top = SWAY * Math.sqrt(Math.max(0, WILD * WILD - q.o * q.o));
    q.v = clamp(q.v + SHOVE * nx * (vx * nx + vy * ny) / (Math.hypot(vx, vy) || 1), -top, top);
  }
  // Где середина механизма через t с, px поля: висит — качается, цепь лопнула — падает, поймало сердце — покачивается
  const HOME = [X, Y];
  D.mid = (g, t = 0) => {
    const q = g.fl, w = g.wake;
    if (!q) {
      const u = g.stage === 'fall' ? g.at + t - SHOW.snap : 0, a = u > 0 ? 0 : D.lean(g, t);
      return u > 0 ? [X, Y + HEAVY / 2 * u * u] : a ? [X + ROPE * Math.sin(a), CEIL + ROPE * Math.cos(a)] : HOME;
    }
    const u = g.at + t, k = smooth(clamp((u - 0.8) / 3, 0, 1));
    return [X + BOB[0] * k * Math.sin(u * BOB[1]) + sprung(q.o[0], q.v[0], t)[0], Y + BOB[2] * k * Math.sin(u * BOB[3]) + sprung(q.o[1], q.v[1], t)[0] + (w ? 34 * smooth(clamp(w.t / T.black, 0, 1)) : 0)];
  };
  const upright = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; };
  // Как он стоял бы, не отклонись цепь: рисунок считает свет так, а наклоняет потом (disco-gl.js)
  D.plumb = g => (g.fl ? g.fl.f : upright(D.phi(g)));
  // Как стоит механизм через t с: столбцы матрицы «оси шара → к зрителю» (x вправо, y вверх, z к нам)
  D.frame = (g, t = 0) => {
    if (g.fl) return t ? turned(g.fl, t) : g.fl.f;
    const l = D.lean(g, t), f = upright(D.phi(g, t)); return l ? spinBy(f, AHEAD, l) : f;
  };
  // Ключ торчит из макушки механизма и крутится вместе с ним: где его колесо через t с; z — к зрителю
  D.grip = (g, t = 0) => { const f = D.frame(g, t), [x, y] = D.mid(g, t), r = D.size(g, t) + POLE + HELM; return [x + r * f[3], y - r * f[4], r * f[5]]; };
  // Как он стоит: x, y, z — середина, m — столбцы «оси ключа → к зрителю»
  D.keyNow = g => {
    const own = D.keyFrame(g.key, 0);
    if (!g.fl && g.stage !== 'fall') { const [x, y] = D.at(g, 0, R + POLE), l = D.lean(g); return { x, y, z: 0, m: l ? spinBy(own, AHEAD, l) : own }; }
    const f = D.frame(g), [x, y] = D.mid(g), r = D.size(g) + POLE, m = own.map((_, i) => { const c = i - i % 3, k = i % 3; return f[k] * own[c] + f[3 + k] * own[c + 1] + f[6 + k] * own[c + 2]; });
    return { x: x + r * f[3], y: y - r * f[4], z: r * f[5], m };
  };
  const lever = (g, t, r) => { const k = D.grip(g, t), q = LEVER * LEVER - k[2] * k[2]; return q > 0 ? [k[0], k[1], Math.sqrt(q) + r] : null; }; // круг, о который бьётся мяч радиуса r; null — ключ смотрит на нас или от нас
  // Куда смотрит край экрана под углом a (y вниз) — в осях шара
  D.toward = (g, a, t = 0) => { const f = D.frame(g, t), x = Math.cos(a), y = -Math.sin(a); return [f[0] * x + f[1] * y, f[3] * x + f[4] * y, f[6] * x + f[7] * y]; };
  // Какая шестерня окажется через t с на краю механизма в направлении a (на экране, y вниз): мяч радиуса r летит туда по кругу size.
  // null — ни одной, и мяч пройдёт к сердцу. Ту, что сердце ещё тянет по воздуху, он пролетает
  D.under = (g, a, t, r, size) => {
    const [dx, dy, dz] = D.toward(g, a, t);
    let best = null, near = 0.9 * r / size;
    for (const q of g.gears) {
      if (q.hp <= 0 || (q.move && q.move.t + t < MOVE)) continue;
      const s = SLOTS[q.at], z = s.z, m = Math.acos(clamp(dx * z[0] + dy * z[1] + dz * z[2], -1, 1)) - s.half;
      if (m < near) { near = m; best = q; }
    }
    return best;
  };
  // Как стоит ключ сам по себе: повёрнут вокруг своей оси на a, наклонён к нам на bow и завален на tilt
  D.keyFrame = (a, tilt, bow = 0) => spinBy(spinBy([Math.cos(a), 0, -Math.sin(a), 0, 1, 0, Math.sin(a), 0, Math.cos(a)], [1, 0, 0], bow), AHEAD, tilt);
  // Где середина места i: x, y — px поля, z — к зрителю; из чего видно, куда вылетать
  D.place = (g, i) => { const f = D.frame(g), z = SLOTS[i].z, r = R * RHO * Math.cos(SLOTS[i].half) * D.zoom(g), [x, y] = D.mid(g), at = c => f[c] * z[0] + f[3 + c] * z[1] + f[6 + c] * z[2]; return [x + r * at(0), y - r * at(1), r * at(2)]; };
  // Скорлупы нет — механизм расправляется
  D.zoom = g => lerp(1, ZOOM, opened(g));
  const layer = g => (g.stage === 'ring' ? RING : R * RHO); // круг, на котором мяч встречает шестерни
  // Сердце: как сильно оно сейчас сжато, 0…1 — два толчка подряд, сильный и слабее. Чем хуже ему, тем чаще
  const thump = (u, at, w) => { const q = (u - at) / w; return q < 0 ? Math.exp(-q * q * 4) : Math.exp(-q * q); };
  const LUB = 0.12, DUB = 0.36;
  D.pulse = g => Math.min(1, thump(g.beat, LUB, 0.085) + 0.62 * thump(g.beat, DUB, 0.10) + g.pain * (0.5 + 0.5 * Math.sin(g.t * 38)));
  D.health = G => 1 - D.done(G);
  // Бьётся оно в доли вальса: пока шар цел — раз в такт, дальше всё чаще. done — сколько сделано, от него — на сколько долей один удар
  const STRIDE = [[0.80, 0.75], [0.70, 1], [0.35, 1.5], [0.15, 2], [0, 3]];
  D.stride = done => STRIDE.find(q => done >= q[0])[1];

  D.left = G => { const g = G.disco; return g.wake || g.core <= 0 ? 0 : g.stage === 'ring' || g.stage === 'fall' ? g.core : Math.max(1, g.left - Math.floor(N * KEEP)) + g.core; };
  // Сколько сделано, 0…1
  D.done = G => {
    const g = G.disco;
    if (g.wake || g.core <= 0) return 1;
    if (g.stage === 'ring' || g.stage === 'fall') return 0.6 + 0.05 * (CORE - g.core) + 0.07 * D.broken(g);
    let n = 0;
    for (let i = 0; i < N; i++) n += g.hp[i];
    return Math.min(0.6, 0.6 * (2 * N - n) / (2 * N - 2 * N * KEEP * 0.75) + 0.02 * (CORE - g.core));
  };
  // Какая доля механизма разбита, 0…1
  const WHOLE = SLOTS.reduce((n, s) => n + LIFE[s.k], 0);
  D.broken = g => { let n = 0; for (const q of g.gears) n += Math.max(0, q.hp); return 1 - n / WHOLE; };
  D.gem = G => G.disco.got;
  // Музыка полнеет, чем меньше зеркал
  const stage = g => (g.stage === 'ring' || g.stage === 'fall' ? 4 : g.left > N * 0.82 ? 1 : g.left > N * 0.6 ? 2 : 3);
  D.tune = G => { const g = G.disco; g.music = stage(g); if (G.demo) return; if (g.stage === 'hush') AK.A.still('disco'); else AK.A.scene('disco', { stage: g.music }); if (g.core < CORE && g.core > 0) AK.A.drag(SLOW[CORE - g.core], 2); };

  // ---------- Тяга ----------
  // Сила у края шара через t с: ровная — от числа дыр, и завод
  const surge = t => (t < WARN ? 0.12 * U.smooth(t / WARN) : t < WARN + LONG ? U.lerp(0.12, 1, U.smooth(clamp((t - WARN) / 0.7, 0, 1))) : t < WARN + LONG + FADE ? 1 - U.smooth((t - WARN - LONG) / FADE) : 0);
  function pull(g, t) {
    if (g.wake || g.stage === 'hush') return 0;
    const q = g.now?.kind === 'breath' && !g.now.choke ? surge(g.now.t + t) : 0;
    if (g.stage === 'ring') return 620 + 60 * (CORE - g.core);
    if (g.stage === 'fall') return 900;
    return 330 * Math.min(1, (N - g.left) / (N * (1 - KEEP))) + 1050 * q;
  }
  D.pullAt = pull;
  D.bends = G => pull(G.disco, 0) > 8 || G.disco.now?.kind === 'breath';
  // Повернуть скорость b за h с (ahead — через сколько с это будет: прицел смотрит вперёд); true — повернул
  D.turn = (G, b, h, ahead = 0) => {
    const g = G.disco, [cx, cy] = D.mid(g, ahead), dx = cx - b.x, dy = cy - b.y, r = Math.hypot(dx, dy);
    if (r >= FAR || r < 30) return false;
    const e = 1 - (r / FAR) ** 2, a = pull(g, ahead) * (R / Math.max(r, R * 0.8)) ** 2 * e, v = Math.hypot(b.vx, b.vy) || 1;
    const w = a * (b.vx * dy - b.vy * dx) / (r * v * v) * h;
    if (Math.abs(w) < 1e-7) return false;
    const c = Math.cos(w), s = Math.sin(w), { vx, vy } = b;
    b.vx = vx * c - vy * s; b.vy = vx * s + vy * c;
    return true;
  };
  // Через сколько px луч войдёт туда, где тянет
  D.reach = (G, x, y, dx, dy, step) => {
    const ax = X - x, ay = Y - y, F = FAR + IDLE + WILD; // куда бы он ни качнулся
    if (ax * ax + ay * ay < F * F) return step;
    const m = ax * dx + ay * dy, o = ax * dy - ay * dx, q = F * F - o * o;
    return m <= 0 || q <= 0 ? Infinity : Math.max(step, m - Math.sqrt(q));
  };
  D.lively = G => G.disco.stage !== 'hush';
  // Луч прицела: где он встретит шар, механизм или ключ. from — сколько уже пролетел, max — дальше не смотреть. null — не встретит; D.met — на каком px
  D.meet = (G, x, y, r, dx, dy, from, max, v) => {
    const g = G.disco;
    if (g.wake) return null;
    const whole = g.stage !== 'ring', q0 = D.size(g, from / v + 0.4) + r; // пока луч летит, механизм успеет расправиться
    let c = null, d = Infinity;
    for (let n = 0, s = 0; n < 40 && from + s < max; n++) { // он качается навстречу или прочь: шагаем настолько, чтобы его не проскочить
      c = D.mid(g, (from + s) / v);
      const ax = x + s * dx - c[0], ay = y + s * dy - c[1], l = Math.hypot(ax, ay), out = ax * dx + ay * dy >= 0;
      if (l - q0 < 0.05 && !out) { d = s; break; }
      if (out && l > q0 + 60) break; // пролетел мимо
      s += Math.max(out ? 6 : 0.05, (l - q0) * 0.8);
    }
    const h = guest().meet(g, x, y, r, dx, dy, from, max, v);
    if (h < max && h <= from + d) { D.met = h; return { kind: 'guest' }; }
    if (!whole) { const k = touch(g, x, y, r, dx, dy, from, Math.min(max, from + d), v); if (k < max) { D.met = k; return { kind: 'key' }; } }
    if (from + d >= max) return null;
    const px = x + d * dx - c[0], py = y + d * dy - c[1], l = Math.hypot(px, py), t = (from + d) / v;
    D.met = from + d;
    const i = D.rim(g, px / l, py / l, t), glass = whole && ((g.hp[i] && !D.Volley.torn(g, i, t)) || g.home.some(q => q.i === i && guest().lands(q) < t));
    if (glass || whole) return { kind: glass ? 'mirrorlet' : 'hole', i };
    const q = D.under(g, Math.atan2(py, px), t, r, layer(g));
    return q ? { kind: 'gear', i, gear: q.i } : { kind: 'core', i };
  };
  // На каком px луч заденет ключ: тот крутится вместе с механизмом, поэтому — по шагам, потом точнее. Чиркнет едва-едва — не обещаем
  function touch(g, x, y, r, dx, dy, from, max, v) {
    const far = R + POLE + HELM + LEVER + r, ax = g.fl ? D.mid(g, from / v) : HOME, m = (ax[0] - x) * dx + (ax[1] - y) * dy, o = (ax[0] - x) * dy - (ax[1] - y) * dx;
    if (Math.abs(o) > far + 12) return Infinity;
    const w = Math.sqrt((far + 12) ** 2 - o * o), a = Math.max(from, from + m - w), b = Math.min(max, from + m + w, a + 900), hit = s => { const k = lever(g, s / v, r), u = s - from; return !!k && Math.hypot(x + dx * u - k[0], y + dy * u - k[1]) < k[2] - 0.3 && dx * (k[0] - x - dx * u) + dy * (k[1] - y - dy * u) > 0; };
    for (let s = a; s < b; s += 7) {
      if (!hit(s) || (g.t + s / v - g.tap < 0.2)) continue;
      let lo = Math.max(a, s - 7), hi = s; for (let n = 0; n < 5; n++) { const u = (lo + hi) / 2; if (hit(u)) hi = u; else lo = u; }
      return hi;
    }
    return Infinity;
  }

  // ---------- Удары ----------
  function tell(G, key, title, text) { const g = G.disco; if (g.told[key] || G.demo) return; g.told[key] = 1; api.banner(title, text); }
  const col = i => (i === undefined ? [0.8, 0.9, 1] : [0.86, 0.93, 1]);
  // Осколки зеркала p
  function shards(G, p, n, vx = 0, vy = 0) {
    const g = G.disco, [x, y, z] = D.spot(g, p), [cx, cy] = D.mid(g);
    for (let k = 0; k < n && g.fly.length < 90; k++) {
      const a = rnd() * TAU, s = rnd.range(30, 150);
      g.fly.push({ x: x + rnd.range(-12, 12), y: y + rnd.range(-12, 12), z, vx: vx * 0.2 + (x - cx) / R * 110 + Math.cos(a) * s, vy: vy * 0.2 + (y - cy) / R * 70 + Math.sin(a) * s - 90, w: rnd.range(-7, 7), wa: rnd() * TAU, a: rnd() * TAU, s: rnd.range(5, 11), form: rnd(), t: 0, max: 4.5, wet: false, gold: p.id === g.gold });
    }
  }
  function crack(G, i, hard) {
    const g = G.disco;
    if (g.hp[i] !== 2) return;
    g.hp[i] = 1; g.hot[i] = Math.max(g.hot[i], hard ? 1 : 0.55);
    G.score += 10;
  }
  // Зеркало выбито. how: 'hit' — мячом, 'belt' — сорвало с целым поясом
  function out(G, i, how, b) {
    const g = G.disco, p = PLATES[i];
    if (!g.hp[i]) return;
    g.hp[i] = 0; g.left--; g.hot[i] = 1;
    G.score += how === 'hit' ? 50 : 30;
    const [x, y] = D.spot(g, p);
    shards(G, p, how === 'hit' ? 6 : 4, b?.vx, b?.vy);
    api.sparks(x, y, how === 'hit' ? 10 : 4, i === g.gold ? [1, 0.8, 0.35] : col(i), 260);
    if (i === g.gold && !g.got) {
      g.got = true; api.sfx('gold', api.pan(x), 4); api.popup(x, 1000, 1, [1, 0.8, 0.35], y); G.score += 1000;
      if (!G.demo) api.banner(AK.T('★ GOLD MIRROR'), AK.T('Finish the level to keep the star'));
    }
    if (g.next === 1e9 && !g.now) { // первая дыра
      g.next = g.t + (guest().first ? 4 : FIRST); g.shake = 1;
      api.sfx('stumble', api.pan(x));
      tell(G, 'hole', AK.T('A MUSIC BOX IS INSIDE'), AK.T('In a hole the ball rolls over the gears and comes out hot'));
    }
  }
  function strike(G, i, b) {
    const g = G.disco, p = PLATES[i], [x, y] = [b.x, b.y], hot = b.nova > 0;
    g.kick = clamp(g.kick + KICK, 0, KICK_MAX);
    g.shake = Math.min(1, g.shake + 0.35);
    if (g.stage === 'hush') { awaken(G); }
    api.sparks(x, y, 7, [0.85, 0.95, 1], 300);
    if (hot) { b.nova = 0; g.hp[i] = Math.min(g.hp[i], 1); api.sparks(x, y, 18, [1, 0.8, 0.5], 420); for (const j of p.near) { crack(G, j, true); if (rnd() < 0.5) g.hp[j] === 1 && out(G, j, 'hit', b); } }
    if (g.hp[i] === 2) { crack(G, i, true); api.sfx('mirror', api.pan(x), 0); }
    else { out(G, i, 'hit', b); api.sfx('mirror', api.pan(x), 1); }
    // трещины бегут к соседям: по одному удару на зеркало было бы скучно
    for (const j of p.near) if (rnd() < 0.62) crack(G, j);
  }
  // Первый удар: зал просыпается
  function awaken(G) {
    const g = G.disco;
    g.stage = 'dance'; g.at = 0; g.flash = 1;
    api.sfx('lightsOn', 0);
    api.shake(3);
    D.tune(G);
    tell(G, 'wake', AK.T('LAST DANCE'), AK.T('Break the mirrors: each one throws its own light on the walls'));
  }

  // ---------- Мяч ----------
  D.ball = (G, b) => {
    const g = G.disco;
    if (b.stuck || b.grip || g.wake) return false;
    if (guest().ball(G, b)) return true;
    if (g.stage === 'ring' && ring(G, b)) return true;
    const [cx, cy] = D.mid(g), dx = b.x - cx, dy = b.y - cy, r = Math.hypot(dx, dy) || 1, q = D.size(g) + b.r;
    if (r >= q) return false;
    const nx = dx / r, ny = dy / r, { vx, vy } = b;
    if (vx * nx + vy * ny >= 0) { b.x = cx + nx * q; b.y = cy + ny * q; return false; } // и так улетает
    if (g.stage === 'ring') {
      const a = Math.atan2(dy, dx), w = D.under(g, a, 0, b.r, RING);
      if (!w) { swallow(G, b, true, a); return true; }
      bounce(G, b, cx, cy, nx, ny, q);
      const n = b.nova > 0 ? 2 : 1; b.nova = 0;
      g.shake = Math.min(1, g.shake + 0.35);
      const out = hurt(G, w, n, b.x - nx * b.r, b.y - ny * b.r, b);
      if (out) show(g, w.at); else shove(g, nx * RING, ny * RING, vx, vy, 1);
      return true;
    }
    const i = D.rim(g, nx, ny);
    if (g.stage === 'dance' && !g.hp[i]) { swallow(G, b, false, Math.atan2(dy, dx)); return true; }
    bounce(G, b, cx, cy, nx, ny, q);
    if (g.stage !== 'fall') { rock(g, nx, ny, vx, vy); strike(G, i, b); }
    return true;
  };
  // Мяч ударил по ключу: он — рычаг, механизм идёт волчком
  function ring(G, b) {
    const g = G.disco, k = g.fl && g.t - g.tap > 0.2 ? lever(g, 0, b.r) : null;
    if (!k) return false;
    const dx = b.x - k[0], dy = b.y - k[1], l = Math.hypot(dx, dy) || 1, nx = dx / l, ny = dy / l, { vx, vy } = b;
    if (l >= k[2] || vx * nx + vy * ny >= 0) return false;
    const [cx, cy] = D.mid(g);
    g.tap = g.t;
    bounce(G, b, k[0], k[1], nx, ny, k[2]);
    shove(g, k[0] - cx, k[1] - cy, vx, vy, 1.9, 0.3);
    g.turned = (g.turned || 0) + 5; g.shake = 1;
    G.score += 250; api.popup(b.x, 250, 1, [1, 0.82, 0.5], b.y);
    api.sparks(b.x - nx * b.r, b.y - ny * b.r, 16, [1, 0.8, 0.42], 420); api.wave(k[0], k[1], 90, false); api.shake(3);
    api.sfx('keyHit', api.pan(b.x));
    return true;
  }
  // ---------- Шестерни ----------
  // Удар по шестерне: гнётся, трескается, теряет зубья — и вылетает (true)
  function hurt(G, q, n, x, y, b) {
    const g = G.disco, [cx, cy] = D.mid(g);
    q.hp -= n; q.hot = 1;
    if (q.hp <= 0) { knock(G, q, b); return true; }
    G.score += 100; api.popup(x, 100, 1, [1, 0.8, 0.5], y);
    api.sparks(x, y, 16, [1, 0.74, 0.36], 420); api.shake(2.5);
    const [gx, gy] = D.place(g, q.at), a = Math.atan2(y - cy, x - cx);
    for (let k = 0; k < 2 + q.k; k++) chip(g, x, y, a, 7 - q.k); // отлетели зубья
    api.wave((x + gx) / 2, (y + gy) / 2, 90, false);
    api.sfx('gearHit', api.pan(x), q.k);
    return false;
  }
  const chip = (g, x, y, a, s) => { if (g.fly.length < 90) g.fly.push({ x, y, z: 20, vx: Math.cos(a) * rnd.range(60, 200) + rnd.range(-70, 70), vy: Math.sin(a) * rnd.range(60, 200) - 130, w: rnd.range(-9, 9), wa: rnd() * TAU, a: rnd() * TAU, s: rnd.range(0.7, 1.2) * s, form: 0.35 + 0.3 * rnd(), t: 0, max: 4.5, wet: false, gold: false, metal: true }); };
  // Шестерня вылетает целиком, кувыркаясь, и тонет
  const LOOSE = 4;
  function knock(G, q, b) {
    const g = G.disco, s = SLOTS[q.at], [x, y, z] = D.place(g, q.at), [cx, cy] = D.mid(g), l = Math.hypot(x - cx, y - cy) || 1, nx = (x - cx) / l, ny = (y - cy) / l, f = D.frame(g), side = nx < 0 ? -1 : 1;
    q.hp = 0; q.hot = 0; q.move = null;
    if (g.loose.length >= LOOSE) g.loose.shift();
    const v = [150, 190, 240][s.k];
    g.loose.push({ i: q.i, k: s.k, at: q.at, x, y, z, vx: nx * v * 0.8 + (b?.vx || 0) * 0.18 + side * 50, vy: ny * v * 0.55 + (b?.vy || 0) * 0.12 - 150, vz: 60, f, turn: [rnd.range(-1, 1), rnd.range(-1, 1), rnd.range(-0.5, 0.5)], w: [3.6, 4.8, 7][s.k], run: g.run, a: 0, t: 0, max: 7, wet: false, scale: D.zoom(g) });
    G.score += PAY[s.k]; api.popup(x, PAY[s.k], 1, [1, 0.78, 0.4], y);
    for (let k = 0; k < 6 - q.k; k++) chip(g, x + rnd.range(-20, 20), y + rnd.range(-20, 20), Math.atan2(ny, nx), 9 - 2 * q.k);
    api.sparks(x, y, 26 - 6 * s.k, [1, 0.7, 0.32], 520); api.wave(x, y, [230, 170, 110][s.k], true); api.shake([8, 5, 3][s.k]); g.shake = 1;
    api.sfx('gearOut', api.pan(x), s.k);
    tell(G, 'gear', AK.T('A GEAR IS OUT'), AK.T('Where there is no gear, the way to the heart is open'));
  }
  // Чей край: при таком повороте какие места видны по кругу и какую долю его каждое закрывает. own — сколько уже набралось: берём большее
  const EDGE = Array.from({ length: 40 }, (_, i) => [Math.cos(i / 40 * TAU), Math.sin(i / 40 * TAU)]);
  function rimOf(f, own) {
    const n = new Array(SLOTS.length).fill(0);
    for (const [c, s] of EDGE) {
      const x = f[0] * c + f[1] * s, y = f[3] * c + f[4] * s, z = f[6] * c + f[7] * s; let best = 0, near = -9;
      for (let k = 0; k < SLOTS.length; k++) { const q = SLOTS[k], d = x * q.z[0] + y * q.z[1] + z * q.z[2]; if (d < 0.55) continue; if (d >= q.cos) { best = k; break; } const m = d * q.cos + Math.sqrt(1 - d * d) * q.sin; if (m > near) { near = m; best = k; } }
      n[best] += 1 / EDGE.length;
    }
    n.forEach((v, k) => { if (v > (own.get(k) || 0)) own.set(k, v); });
    return own;
  }
  // Сердце закрывается: срывает механизм с места и крутит туда, где целых шестерён хватит на весь край, когда он успокоится, и стягивает их
  // на дыры. Первой — на ту, через которую его ударили (d — куда она смотрит, в осях шара), потом на самые широкие. Берёт того же размера,
  // сперва крепкие. moved — сколько перетянуло, open — какая доля края осталась открытой
  function guard(g, d) {
    const live = g.gears.filter(q => q.hp > 0), busy = new Set(live.map(q => q.at)), off = i => { const z = SLOTS[i].z; return Math.acos(clamp(d[0] * z[0] + d[1] * z[1] + d[2] * z[2], -1, 1)) - SLOTS[i].half; };
    const struck = SLOTS.reduce((m, s, i) => (off(i) < off(m) ? i : m), 0);
    // чего не хватит: дыры по размерам, начиная с широких, и кем их закрыть
    const plan = w => {
      const need = rimOf(turned(g.fl, MOVE + 0.5, w), new Map()), put = []; let open = 0;
      for (const u of [1.1, 2.4]) rimOf(turned(g.fl, MOVE + u, w), need); // механизм ведь плывёт дальше
      if (!busy.has(struck)) need.set(struck, (need.get(struck) || 0) + 1); // а эту закрывает, где бы она ни оказалась
      for (const k of [0, 1, 2]) {
        const holes = [...need].filter(([i]) => SLOTS[i].k === k && !busy.has(i)).sort((p, q) => q[1] - p[1]), free = live.filter(q => q.k === k && !q.move && !need.has(q.at)).sort((p, q) => q.hp - p.hp);
        holes.forEach(([to, v], n) => { if (free[n]) put.push({ q: free[n], to, v }); else open += to === struck ? v - 1 : v; });
      }
      return { put, open, w };
    };
    let best = null;
    for (let n = 0; n < 24; n++) { // рывок в любую сторону; лучший из двух дюжин
      const h = rnd.range(-0.75, 0.75), a = rnd() * TAU, r = Math.sqrt(1 - h * h), v = rnd.range(4.2, 6.2), o = plan([v * r * Math.cos(a), v * r * Math.sin(a), v * h]);
      if (!best || o.open < best.open - 1e-6) best = o;
      if (best.open < 1e-6 && n > 5) break;
    }
    g.fl.w = best.w;
    best.put.sort((p, q) => q.v - p.v).slice(0, GATHER).forEach(({ q, to }, n) => { q.move = { from: q.at, t: -0.12 * n }; q.at = to; });
    return { moved: Math.min(GATHER, best.put.length), open: best.open };
  }
  function bounce(G, b, cx, cy, nx, ny, q) {
    b.x = cx + nx * q; b.y = cy + ny * q;
    P.resolve(b, b.r, nx, ny, 0, 0, 0.97, 0.2, 0.4);
    b.precise = false;
  }
  // Мяч влетел внутрь
  function swallow(G, b, core, a0) {
    const g = G.disco, v = Math.atan2(b.vy, b.vx), s = Math.sign(Math.sin(v - a0 - Math.PI)) || 1; // с какой стороны огибает
    const at = { x: b.x, y: b.y, hide: true };
    b.precise = false; b.nova = 0;
    api.grab(b, at);
    const q = { b, at, core, t: 0, T: core ? DRINK : THROUGH, a0, s, a1: a0 + (core ? s * TAU * 1.1 : Math.PI + s * 0.42), r0: D.size(g), cog: 0, way: D.toward(g, a0) };
    g.inside.push(q);
    if (core) { api.sfx('swallow', 0); if (g.core === 1) api.finale(); return; }
    api.sfx('cog', api.pan(b.x), 0);
    if (g.now?.kind === 'breath' && !g.now.choke && g.now.t > WARN + 0.3 && g.now.t < WARN + LONG) choke(G, a0);
  }
  // Шестерни заклинило: с шара срывает целый пояс, а зеркала, что летели обратно, падают
  function choke(G, a) {
    const g = G.disco, lat = Math.asin(clamp(-Math.sin(a), -1, 1));
    let b = clamp(Math.floor((Math.PI / 2 - lat) / Math.PI * BELTS), 1, BELTS - 2);
    // пояс, где ещё есть что терять
    const full = i => { let n = 0; for (let k = 0; k < ROWS[i].n; k++) n += g.hp[ROWS[i].at + k] > 0; return n; };
    b = [0, -1, 1, -2, 2, -3, 3].map(d => b + d).filter(i => i > 0 && i < BELTS - 1).sort((p, q) => full(q) - full(p) || Math.abs(p - b) - Math.abs(q - b))[0];
    g.now.choke = true; g.now.t = WARN + LONG; g.pace = 0;
    for (const q of g.home) { const [x, y, z] = guest().flight(g, q); g.fly.push({ x, y, z, vx: rnd.range(-60, 60), vy: rnd.range(-40, 60), w: rnd.range(-6, 6), wa: rnd() * TAU, a: rnd() * TAU, s: 8, form: 0.1 + 0.8 * rnd(), t: 0, max: 4.5, wet: false, gold: q.i === g.gold }); }
    g.home.length = 0;
    for (let k = 0; k < ROWS[b].n; k++) g.queue.push({ i: ROWS[b].at + k, t: 0.25 + 0.75 * k / ROWS[b].n, how: 'belt' });
    const [cx, cy] = D.mid(g); G.score += 1500; api.popup(cx, 1500, 1, [0.8, 0.95, 1], cy);
    if (g.now.slow) AK.A.drag(10, 0.25);
    api.sfx('jam', 0); api.shake(9); api.wave(cx, cy, 300, true); g.shake = 1;
    for (let k = 0; k < 22; k++) { const w = k / 22 * TAU; api.sparks(cx + 60 * Math.cos(w), cy + 60 * Math.sin(w), 1, [1, 0.72, 0.3], 420); }
    if (!G.demo) api.banner(AK.T('THE GEARS JAMMED!'), AK.T('A whole belt of mirrors is torn off'));
  }
  const COGS = 9;
  function travel(G, dt) {
    const g = G.disco, [cx, cy] = D.mid(g);
    for (const q of g.inside) {
      q.t += dt;
      const u = Math.min(1, q.t / q.T), at = (r, a) => { q.at.x = q.b.x = cx + r * Math.cos(a); q.at.y = q.b.y = cy + r * Math.sin(a); };
      if (q.back) { // сердце отбросило мяч в ту же дыру
        at(lerp(q.r1, q.r0 + q.b.r, u), q.a2 + diff(q.a3 - q.a2) * smooth(u));
        if (u >= 1) { q.over = true; leave(G, q, q.a3, q.s * 0.12); flinch(G, q); }
        continue;
      }
      const a = q.a0 + (q.a1 - q.a0) * (q.core ? u ** 1.6 : u), n = Math.floor(u * COGS);
      // катится по зубьям: на каждом подпрыгивает и звенит
      at(q.core ? q.r0 * (0.2 + 0.8 * (1 - u) ** 0.8) : q.r0 * (0.60 + 0.40 * (2 * u - 1) ** 6) + 5 * Math.abs(Math.sin(Math.PI * u * COGS)) * Math.sin(Math.PI * u), a);
      if (!q.core && n > q.cog && n < COGS) {
        q.cog = n; g.pace += 1.1 * q.s; api.sfx('cog', api.pan(q.b.x), n);
        const w = D.under(g, a, 0, q.b.r, R * RHO); if (w) w.hot = Math.max(w.hot, 0.45); // под скорлупой им ничего не делается: только звенят и вздрагивают
      }
      if (u < 1) continue;
      if (q.core) hitCore(G, q); else { q.over = true; exit(G, q); }
    }
    if (g.inside.some(q => q.over)) g.inside = g.inside.filter(q => !q.over);
  }
  function leave(G, q, a, tilt) {
    const v = api.speed(), r = q.r0 + q.b.r + 1, d = a + tilt, [cx, cy] = D.mid(G.disco);
    q.b.x = q.at.x = cx + r * Math.cos(a); q.b.y = q.at.y = cy + r * Math.sin(a);
    api.toss(q.b, v * Math.cos(d), v * Math.sin(d));
  }
  // …и вылетел с другой стороны, выбив изнутри то, что там висело
  function exit(G, q) {
    const g = G.disco, i = D.rim(g, Math.cos(q.a1), Math.sin(q.a1));
    leave(G, q, q.a1, q.s * 0.25);
    if (g.stage === 'dance') {
      rock(g, Math.cos(q.a1), Math.sin(q.a1), -Math.cos(q.a1), -Math.sin(q.a1)); // отдача
      if (g.hp[i]) out(G, i, 'hit', q.b); for (const j of PLATES[i].near) if (g.hp[j] === 1 && rnd() < 0.45) out(G, j, 'hit', q.b); else crack(G, j); }
    q.b.nova = 1;
    api.sparks(q.b.x, q.b.y, 22, [1, 0.85, 0.6], 460);
    api.sfx('sling', api.pan(q.b.x));
  }
  // Мяч ударил в сердце: лопается виток, музыка садится, и мяч отбрасывает в ту же дыру
  function hitCore(G, q) {
    const g = G.disco, [cx, cy] = D.mid(g);
    g.core--;
    g.snap = 0; g.shake = 1; g.pain = 1; g.beat = 0.1;
    G.score += 2000; api.popup(cx, 2000, CORE - g.core, [1, 0.6, 0.4], cy);
    api.wave(cx, cy, 420, true); api.shake(12); api.sparks(cx, cy, 34, [1, 0.42, 0.2], 560);
    api.sfx('coil', 0, CORE - g.core);
    if (g.core <= 0) { q.over = true; q.b.grip = q.at; q.at.x = cx; q.at.y = cy; return; }
    if (!G.demo) AK.A.drag(SLOW[CORE - g.core], 0.9);
    const f = D.frame(g, SPIT), d = q.way, vx = f[0] * d[0] + f[3] * d[1] + f[6] * d[2], vy = f[1] * d[0] + f[4] * d[1] + f[7] * d[2]; // дыра за это время чуть ушла
    Object.assign(q, { back: true, t: 0, T: SPIT, r1: q.r0 * 0.2, a2: q.a1, a3: Math.hypot(vx, vy) > 0.3 ? Math.atan2(-vy, vx) : q.a0 });
  }
  // …и сразу за ним сердце закрывается, а механизм срывается с места
  function flinch(G, q) {
    const g = G.disco, a = q.a3;
    g.fl.a = TURN[g.core - 1]; g.fl.v[0] -= 130 * Math.cos(a); g.fl.v[1] -= 130 * Math.sin(a);
    const { moved, open } = guard(g, q.way), n = AK.T('Hits left: {0}', g.core);
    if (G.demo) return;
    if (moved && !g.told.guard) tell(G, 'guard', AK.T('THE HEART IS STRUCK'), AK.T('It gathers its gears around itself. Knock them out too'));
    else api.banner(AK.T('THE HEART IS STRUCK'), open < 0.25 ? n : AK.T('It has nothing left to hide behind') + '. ' + n);
  }

  // ---------- События ----------
  function breathe(G, e, dt) {
    const g = G.disco, was = e.t;
    g.phi += e.choke ? 0 : wound(g, dt);
    e.t += dt;
    if (was === 0) { api.sfx('windup', 0); e.next = WARN; if (!G.demo) { AK.A.drag(3, WARN); e.slow = true; } tell(G, 'breath', AK.T('IT WINDS ITSELF UP'), AK.T('The mirrors fly back. Send the ball into a hole — it will jam the gears')); }
    if (!e.choke && e.t > e.next && e.t < WARN + LONG) { // выбитое зеркало летит из воды на своё место
      e.next += BACK[e.n > 1 ? 1 : 0];
      const list = PLATES.filter(p => !g.hp[p.id] && !g.home.some(q => q.i === p.id));
      if (list.length > 3) { const p = rnd.pick(list), x = rnd.range(60, 660); g.home.push({ i: p.id, t: 0, x, y: G.surfAt(x) }); if (AK.Water.on) AK.Water.splash(x, G.surfAt(x), 0.25, 6); }
    }
    // пока тянут пружину, вальс вязнет; отпустили — бежит, потом выравнивается; заклинило — встал и пошёл снова
    if (e.slow && e.t >= WARN + LONG + (e.choke ? 0.45 : 0)) { e.slow = false; AK.A.drag(e.choke ? 0 : -2, e.choke ? 1.1 : 0.5); if (!e.choke) g.rush = 3; }
    if (e.t >= WARN + LONG + FADE) { g.now = null; g.next = g.t + GAP; if (!e.choke) api.sfx('wound', 0); }
  }
  function blackout(G, e, dt) {
    const g = G.disco, was = e.t;
    e.t += dt;
    if (was === 0) { api.sfx('powerCut', 0); if (!G.demo) { AK.A.muffle(0.5); AK.A.drag(7, 1.3); } tell(G, 'dark', AK.T('THE LIGHTS ARE OUT'), AK.T('Only the music box and the ball still shine')); }
    if (e.t >= DARK) { g.now = null; g.next = g.t + GAP; g.flash = 0.7; api.sfx('lightsOn', 0); if (!G.demo) { AK.A.muffle(0); AK.A.drag(0, 1.1); } }
  }
  function events(G, dt) {
    const g = G.disco, e = g.now;
    if (e) { if (guest().is(e.kind)) guest().step(G, e, dt); else (e.kind === 'breath' ? breathe : blackout)(G, e, dt); return; }
    if (g.stage !== 'dance' || G.state !== 'play' || g.volley) return;
    if (g.left <= N * KEEP && g.next - g.t < GAP - 4 && !g.inside.length && !g.queue.length && !g.home.length) { collapse(G); return; }
    if (g.t < g.next || g.inside.length || g.left <= N * KEEP) return;
    if ((g.plan[0] || 'breath') === 'breath' && g.left <= N * KEEP + 8) return; // под самый конец зеркал не возвращает
    const kind = g.plan.shift() || 'breath';
    if (kind === 'breath') g.breaths = (g.breaths || 0) + 1;
    g.now = { kind, t: 0, n: g.breaths };
  }
  // Скорлупа осыпается в воду
  function collapse(G) {
    const g = G.disco;
    g.key = diff(g.key - g.phi); // теперь ключ крутится вместе с механизмом
    g.stage = 'fall'; g.at = 0; g.ruin = g.hp.slice(); g.shake = 1;
    if (!g.got) g.lost = true;
    api.sfx('collapse', 0); api.shake(8);
    D.tune(G);
    tell(G, 'fall', AK.T('THE SHELL IS GONE'), AK.T('This is what was playing inside. The gears guard the heart'));
    for (const b of G.balls) if (!b.stuck && !b.grip) carry(g, b);
  }
  // Пока механизм показывает себя, мяч ходит вокруг него и светит: следить за ним не надо. Отпустят его сбоку, и полетит он к ракетке
  function carry(g, b) {
    const T1 = FALL + FREED - g.at, [cx, cy] = D.mid(g), dx = b.x - cx, dy = b.y - cy, s = Math.sign(dx * b.vy - dy * b.vx) || 1, a0 = Math.atan2(dy, dx), a1 = s > 0 ? 0.35 : Math.PI - 0.35, gap = wrap(s * (a1 - a0));
    const all = gap + TAU * Math.max(0, Math.round((ROUNDS * T1 - gap) / TAU)), at = { x: b.x, y: b.y };
    b.precise = false; b.nova = 0;
    g.orbit.push({ b, at, t: 0, T: T1, x: b.x, y: b.y, vx: b.vx, vy: b.vy, a0, s, all, join: clamp(0.8 + Math.hypot(dx, dy) / 300, 1.2, 2.4) });
    api.grab(b, at);
  }
  function orbit(G, dt) {
    const g = G.disco, [cx, cy] = D.mid(g);
    if (g.stage === 'fall' && g.at < FALL - 1) for (const b of G.balls) if (!b.stuck && !b.grip && (b.vy > 0 || Math.hypot(b.x - cx, b.y - cy) < AWAY + 60)) carry(g, b);
    for (const q of g.orbit) {
      q.t += dt;
      const u = Math.min(1, q.t / q.T), a = q.a0 + q.s * q.all * u, k = smooth(clamp(q.t / q.join, 0, 1)), d = 0.45 * (1 - Math.exp(-q.t / 0.45)); // ещё летит, куда летел, — и его плавно уводит на круг
      q.at.x = q.b.x = lerp(clamp(q.x + q.vx * d, G.L + 20, G.R - 20), cx + AWAY * Math.cos(a), k); q.at.y = q.b.y = lerp(q.y + q.vy * d, cy + AWAY * Math.sin(a), k);
      if (u < 1) continue;
      const v = api.speed(); q.over = true;
      api.toss(q.b, -q.s * v * Math.sin(a), q.s * v * Math.cos(a)); api.sfx('sling', api.pan(q.b.x));
    }
    if (g.orbit.some(q => q.over)) g.orbit = g.orbit.filter(q => !q.over);
  }

  // ---------- Шаг ----------
  D.step = (G, dt) => {
    const g = G.disco;
    g.t += dt; g.at += dt;
    if (g.again && G.focus) { G.focus.clean = false; g.again = false; }
    if (g.stage !== 'hush') sway(g, dt);
    if (g.stage !== 'hush') { g.kick *= Math.exp(-dt / CALM); g.phi += (SPIN + g.kick) * dt; }
    if (g.stage === 'fall') g.phi += lap(g.at) - lap(g.at - dt);
    if (g.fl) drift(g, dt * (g.wake ? Math.max(0, 1 - g.wake.t / T.black) : 1));
    g.lit += ((g.stage === 'hush' ? 0 : 1) - g.lit) * (1 - Math.exp(-dt * 3.5));
    g.flash = Math.max(0, (g.flash || 0) - dt * 1.4);
    g.shake = Math.max(0, g.shake - dt * 1.8);
    machine(G, dt);
    g.snap = Math.min(1, g.snap + dt / 0.8);
    if (g.rush > 0 && (g.rush -= dt) <= 0) AK.A.drag(0, 2.5);
    works(g, dt); guest().waltz(g, dt);
    for (let i = 0; i < N; i++) {
      if (g.hot[i] > 0) g.hot[i] = Math.max(0, g.hot[i] - dt * 2.2);
      if (!g.hp[i] && g.gone[i] < 1) g.gone[i] = Math.min(1, g.gone[i] + dt * 5);
    }
    for (const q of g.queue) if ((q.t -= dt) <= 0) { out(G, q.i, q.how); q.over = true; if (rnd() < 0.4) api.sfx('mirror', 0, 1); }
    if (g.queue.length) g.queue = g.queue.filter(q => !q.over);
    if (g.wake) waking(G, dt); else { travel(G, dt); events(G, dt); guest().after(G, dt); D.Volley.step(G, dt); }
    if (g.stage === 'fall') shed(G, dt);
    if (!g.wake) orbit(G, dt);
    g.flare = Math.max(0, g.flare - dt / 1.8); if (g.chain) g.chain += dt;
    g.glow += ((CORE - g.core) / CORE - g.glow) * (1 - Math.exp(-dt * 1.6));
    g.out += ((g.now?.kind === 'dark' && g.now.t < DARK ? 1 : 0) - g.out) * (1 - Math.exp(-dt * 5));
    g.breath = g.now?.kind === 'breath' ? (g.now.choke ? g.breath * Math.exp(-dt * 6) : surge(g.now.t)) : g.breath * Math.exp(-dt * 6);
    g.pull = pull(g, 0);
    // завод тянет и ракетку
    if (g.breath > 0.2 && G.state === 'play') { const p = G.paddle; p.vx += clamp((X - p.x) * 6, -700, 700) * g.breath * dt; }
    if (!G.demo && g.stage !== 'hush' && !g.wake && stage(g) !== g.music) D.tune(G);
    for (const b of G.balls) if (b.nova > 0 && !b.grip) b.nova = Math.max(0.01, b.nova - dt * 0.12);
    flying(G, dt);
  };
  // Ход механизма: играет — крутится, заводится — бежит назад, заклинило — стоит, лопнул виток — медленнее
  function works(g, dt) {
    const w = g.wake, e = g.now?.kind === 'breath' ? g.now : null, stop = w && w.t < T.burst;
    const want = w ? (stop ? 0 : 0.25) : e?.choke ? 0 : e ? -2.6 * g.breath - 0.2 : 0.55 * PACE[clamp(g.core - 1, 0, CORE - 1)];
    g.pace += (want - g.pace) * (1 - Math.exp(-dt * (stop ? 2.2 : 4)));
    g.run += g.pace * dt;
    // ключ: пока играет — раскручивается, заводится — щёлкает назад
    if (e && !e.choke) { const u = clamp((e.t - 0.1) / (WARN + LONG), 0, 1) * 26, n = Math.floor(u); g.key += (n + smooth(clamp((u - n) * 2.5, 0, 1)) - (e.turned || 0)) * 0.62; if (n > (e.clicks ?? 0)) { e.clicks = n; api.sfx('ratchet', 0, n); } e.turned = n + smooth(clamp((u - n) * 2.5, 0, 1)); }
    else if (g.turned > 0) { const d = Math.min(g.turned, dt * (2 + 3 * g.turned)); g.turned -= d; g.key += d; } // мяч крутнул
    else g.key -= (stop ? 0.5 * Math.exp(-w.t * 2) : e ? 0 : 0.5 * PACE[clamp(g.core - 1, 0, CORE - 1)]) * dt;
  }
  // Сердце бьётся, перетянутые шестерни садятся на место, вылетевшие падают
  // Удар сердца: свет и звук. Музыку слышно — идёт за ней: сбилось (рана, пауза, замедление) — нагоняет, чуть спеша или медля
  function heart(G, dt, hurtBy) {
    const g = G.disco, w = g.wake, A = AK.A, span = D.stride(hurtBy), pace = G.pace || 1, now = !w && pace > 0.9 && A.ready && A.playing && A.musicOn ? AK.Music.clock(A.now()) : null, song = now?.piece === 'disco' ? now : null;
    let rate = (song ? song.bpm : BPM * 2 ** (-SLOW[clamp(CORE - g.core, 0, CORE - 1)] / 12)) / 60 / span * (w ? Math.max(0, 1 - w.t / T.black) : 1);
    if (song) { const e = (song.bar * 3 + song.pos) / span + LUB - g.beat; rate *= clamp(1 + 3 * (e - Math.round(e)), 0.55, 1.7); }
    g.beat = (g.beat + dt * rate) % 1;
    if (rate < 0.1 || G.demo) return;
    // звук выходит из динамика с задержкой: заказан раньше ровно на неё, чтобы толчок попал во вспышку
    const left = (LUB - g.beat + 1) % 1, late = A.ready ? Math.min(0.25, A.lag()) : 0;
    if (left > 0.5) g.knock = false;
    else if (!g.knock && left / rate / pace <= late + 0.03) {
      g.knock = true;
      const seen = g.stage === 'dance' ? Math.min(1, (1 - g.left / N) / (1 - KEEP)) : 1;
      api.sfx('heartbeat', 0, hurtBy, Math.max(seen, g.out), left / rate / pace, (DUB - LUB) / rate / pace);
    }
  }
  function machine(G, dt) {
    const g = G.disco, w = g.wake, hurtBy = D.done(G);
    g.pain = Math.max(0, g.pain - dt / 1.3);
    if (g.stage !== 'hush') heart(G, dt, hurtBy);
    for (const q of g.gears) {
      if (q.hot > 0) q.hot = Math.max(0, q.hot - dt * 2.4);
      if (!q.move || (q.move.t += dt) < MOVE) continue;
      q.move = null;
      const [x, y] = D.place(g, q.at); q.hot = 0.8; g.shake = Math.max(g.shake, 0.6);
      api.sfx('clasp', api.pan(x), q.k); api.sparks(x, y, 14, [1, 0.78, 0.45], 300); api.wave(x, y, 110, false); api.shake(4);
    }
    for (const c of g.loose) {
      c.t += dt; c.a += c.w * dt; c.f = spinBy(c.f, c.turn, c.w * dt);
      c.vy += (c.wet ? 90 : 620) * dt;
      if (c.wet) { const k = Math.exp(-dt * 2.4); c.vx *= k; c.vy *= k; c.w *= Math.exp(-dt * 0.9); }
      else if (c.y > G.surfAt(clamp(c.x, G.L, G.R)) - 10) {
        c.wet = true; c.vy *= 0.45; c.max = c.t + 3.2;
        if (AK.Water.on) { const n = [1, 0.7, 0.45][c.k]; AK.Water.splash(c.x, c.y, 0.95 * n, 30 * n); AK.Water.splash(c.x - 26 * n, c.y, 0.5 * n, 10 * n); AK.Water.splash(c.x + 26 * n, c.y, 0.5 * n, 10 * n); }
        api.sfx('gearSink', api.pan(c.x), c.k);
      }
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (c.x < G.L + 20 || c.x > G.R - 20) { c.x = clamp(c.x, G.L + 20, G.R - 20); c.vx *= -0.5; }
      if (c.y > G.H + AK.Deep.depth + 60) c.t = c.max;
    }
    if (g.loose.some(c => c.t >= c.max)) g.loose = g.loose.filter(c => c.t < c.max);
  }
  // Когда зеркало p сорвётся: пояс за поясом, снизу вверх, и по каждому бежит волна
  D.peel = p => lerp(SHOW.peel[0], SHOW.peel[1], (BELTS - 1 - p.b) / (BELTS - 1)) + 0.22 * p.i / ROWS[p.b].n + 0.16 * U.hash(p.id, 1, 11);
  // Зеркала сыплются в воду, механизм расправляется и показывает себя; потом цепь не выдерживает
  function shed(G, dt) {
    const g = G.disco, past = x => g.at >= x && g.at - dt < x;
    for (const q of ROWS) if (past(D.peel(PLATES[q.at]))) { api.sfx('mirror', api.pan(X + 90 * Math.sin(q.b * 2.4)), 1); g.shake = Math.max(g.shake, 0.4); }
    if (g.at > 1.2 && g.at < SHOW.peel[1] + 1.4 && rnd() < dt * 18 && AK.Water.on) { const x = X + rnd.range(-150, 150); AK.Water.splash(x, G.surfAt(x), 0.3, 7); }
    if (past(SHOW.peel[1] + 0.3) && !g.got && !G.demo) api.banner(AK.T('THE GOLD MIRROR IS GONE'), AK.T('One star is lost: it sank with the shell'));
    if (past(SHOW.creak)) api.sfx('chainCreak', 0);
    if (past(SHOW.snap)) {
      const y = D.LINK; g.chain = 1e-6; g.shake = 1;
      api.sfx('chainSnap', 0); api.shake(7); api.sparks(X, y, 26, [1, 0.78, 0.42], 460); api.wave(X, y, 130, false);
      for (let i = 0; i < 7; i++) chip(g, X + rnd.range(-5, 5), y + rnd.range(-22, 14), rnd() * TAU, 6);
    }
    if (g.at < FALL) return;
    // поймало: рывок, большое колесо не удержалось и летит дальше одно
    const [x, y] = D.mid(g), v = HEAVY * FREE, s = rnd.pick([-1, 1]);
    g.loose.push({ wheel: true, i: -1, k: 0, at: 0, x, y, z: 0, vx: 46 * s, vy: v * 0.75, vz: 40, f: D.frame(g), turn: [1, 0.25 * s, 0.1], w: 1.7, run: g.run, a: 0, t: 0, max: 9, wet: false, scale: 1 });
    D.adrift(g, [1.7 * s, 0.9, -1.5 * s], y - Y, v);
    g.stage = 'ring'; g.at = 0; g.flare = 1; g.shake = 1; g.pain = 0.6; g.beat = 0.1;
    api.sfx('caught', 0); api.shake(11); api.wave(x, y, 460, true); api.sparks(x, y, 30, [1, 0.62, 0.28], 520);
    if (AK.Water.on) for (const d of [-120, -40, 40, 120]) AK.Water.splash(X + d, G.surfAt(X + d), 0.55, 6); // вода под ним просела и вскинулась
    tell(G, 'snap', AK.T('THE CHAIN SNAPPED'), AK.T('The heart holds the box in the air. Hit it from the side and it turns'));
  }
  function flying(G, dt) {
    const g = G.disco, [mx, my] = D.mid(g);
    for (const c of g.fly) {
      c.t += dt; c.a += c.w * dt; c.wa += c.w * 0.7 * dt;
      const dx = mx - c.x, dy = my - c.y, r = Math.hypot(dx, dy) || 1;
      const a = g.pull * 0.8 * (R / Math.max(r, R)) ** 2;
      c.vy += (c.wet ? 60 : 620) * dt + dy / r * a * dt; c.vx += dx / r * a * dt;
      if (c.wet) { const k = Math.exp(-dt * 3); c.vx *= k; c.vy *= k; c.w *= Math.exp(-dt); }
      else if (c.y > G.surfAt(clamp(c.x, G.L, G.R))) { c.wet = true; c.vy *= 0.35; c.max = c.t + 2.6; if (AK.Water.on) AK.Water.splash(c.x, c.y, 0.3, 8); }
      c.x += c.vx * dt; c.y += c.vy * dt;
      if (c.x < G.L + 4 || c.x > G.R - 4) { c.x = clamp(c.x, G.L + 4, G.R - 4); c.vx *= -0.4; }
      if (c.y > G.H + AK.Deep.depth) c.t = c.max;
    }
    if (g.fly.some(c => c.t >= c.max)) g.fly = g.fly.filter(c => c.t < c.max);
  }

  // ---------- Финал ----------
  // Лопнул последний виток: музыка садится, шестерни встают, лампа гаснет — и тишина. Потом всё летит обратно: зеркала, цвета, за
  // окнами светает, призраки кланяются и тают. T — вехи, с: black — темно, burst — вспышка: ключ выскочил из шара; name — он висит перед
  // шаром, и сказано, что это; sink — опускается; land — лёг на ракетку; bow — призраки остановились и кланяются, free — растаяли
  D.LINK = Y - R - POLE - 36 * LARGE; // звено, на котором лопается цепь: над самым ключом
  const T = D.T = { black: 1.5, burst: 2.6, name: 3.4, sink: 5.3, land: 7.3, bow: 5.6, free: 8.4, end: 10.6 }, KEY = D.KEY = { big: 1.85, small: 0.92, hang: LARGE, up: POLE, foot: 16.5, lie: [0.75, 1.09, 0.25] }; // lie — как лежит на ракетке: на боку, колесом вполоборота к нам
  D.wake = G => {
    const g = G.disco;
    g.now = g.volley = null; g.plate = 0; g.beat = 0.05; g.queue.length = 0; g.inside.length = 0; g.home.length = 0; g.orbit.length = 0;
    if (!g.ruin) g.ruin = g.hp.slice();
    g.wake = { t: 0 };
    const [x, y] = D.mid(g);
    for (const b of G.balls) { b.grip = { x, y, hide: true }; b.nova = 0; }
    api.sfx('sink', 0);
    return T.end;
  };
  function waking(G, dt) {
    const g = G.disco, w = g.wake, was = w.t, past = x => was < x && w.t >= x;
    w.t += dt;
    if (past(T.burst)) {
      api.sfx('bloom', 0); api.wave(X, Y, 560, true); api.shake(10); g.flash = 1;
      g.hp.fill(2); g.gone.fill(0); g.left = N; g.kick = KICK_MAX; g.gears = fresh(); g.loose.length = 0; g.fl = null; g.chain = 0;
      w.key = { x: X, y: Y - R - KEY.up, s: KEY.hang, a: g.key, tilt: 0, bow: 0, held: 0, a0: null };
    }
    if (past(T.name)) { api.sfx('gold', 0, 5); if (!G.demo) api.banner(AK.T('THE WINDING KEY'), AK.T('Nobody will wind the box again. The dancers are free')); }
    // ключ выскакивает из макушки шара, повисает перед ним, потом плавно опускается на ракетку
    const p = G.paddle, q = w.key;
    if (!q) return;
    const out1 = smooth(clamp((w.t - T.burst - 0.1) / (T.name - T.burst), 0, 1)), u = clamp((w.t - T.sink) / (T.land - T.sink), 0, 1), low = u * u * (1.6 - 0.6 * u);
    q.s = lerp(lerp(KEY.hang, KEY.big, out1), KEY.small, smooth(u)); 
    // пока висит — крутится, потом разворачивается и ложится на бок
    if (u <= 0) q.a += dt * (3.5 * Math.exp(-(w.t - T.burst) * 1.1) + 0.7);
    else { if (q.a0 === null) { q.a0 = q.a; q.a1 = KEY.lie[0] + TAU * Math.ceil((q.a + 0.8 - KEY.lie[0]) / TAU); } q.a = lerp(q.a0, q.a1, smooth(u)); }
    const lay = smooth(clamp((u - 0.35) / 0.6, 0, 1)); q.tilt = 0.35 * Math.sin(out1 * Math.PI) + 0.12 * Math.sin(w.t * 1.7) * (1 - u) + KEY.lie[1] * lay; q.bow = KEY.lie[2] * lay;
    const on = p.y - p.r - KEY.foot * KEY.small;
    if (q.held) { q.held += dt; q.x = p.x; q.y = on; return; }
    q.x = lerp(X, p.x, smooth(u)) + 16 * Math.sin(u * TAU) * (1 - u);
    q.y = lerp(lerp(Y - R - KEY.up, Y, out1) - 60 * Math.sin(Math.PI * out1) + 5 * Math.sin((w.t - T.burst) * 1.7) * out1, on, low);
    if (u >= 1) { q.held = dt; api.sfx('gold', api.pan(p.x), 3); api.sparks(q.x, on + 18, 30, [1, 0.82, 0.45], 340); api.wave(q.x, q.y, 200, false); p.flash = 1; }
  }

  // ---------- Продолжить с тем же шаром ----------
  D.save = G => {
    const g = G.disco;
    if (g.wake || g.stage === 'hush') return null;
    return { hp: [...g.hp].join(''), gold: g.gold, got: g.got ? 1 : 0, lost: g.lost ? 1 : 0, core: g.stage === 'ring' || g.stage === 'fall' ? g.core : 0, cuts: CORE - g.core, plan: [...(guest().is(g.now?.kind) && !g.now.hit ? [g.now.kind] : []), ...g.plan].join(' '), breaths: g.breaths || 0, gears: g.gears.map(q => q.at.toString(36) + Math.max(0, q.hp)).join(''), score: G.score, done: +D.done(G).toFixed(3) };
  };
  D.valid = o => !!o && typeof o.hp === 'string' && o.hp.length === N && /^[012]+$/.test(o.hp) && PLATES[o.gold] !== undefined && o.done > 0 && o.done < 1 && o.core >= 0 && o.core <= CORE && (o.gears === undefined || !!gearsOf(o.gears)) && (o.cuts === undefined || (Number.isInteger(o.cuts) && o.cuts >= 0 && o.cuts < CORE));
  // Запись шестерён — по две буквы: место и сколько ещё держит
  function gearsOf(t) {
    if (typeof t !== 'string' || !/^([0-9a-p][0-4]){26}$/.test(t)) return null;
    const list = fresh(), busy = new Set();
    for (const [i, q] of list.entries()) {
      q.at = parseInt(t[i * 2], 36); q.hp = Number(t[i * 2 + 1]);
      if (SLOTS[q.at].k !== q.k || q.hp > LIFE[q.k] || (q.hp && busy.has(q.at))) return null;
      if (q.hp) busy.add(q.at);
    }
    return list;
  }
  function resume(G, o) {
    const g = G.disco;
    for (let i = 0; i < N; i++) { g.hp[i] = Number(o.hp[i]); if (!g.hp[i]) { g.gone[i] = 1; g.left--; } }
    g.gold = o.gold; g.got = !!o.got; g.lost = !!o.lost; g.breaths = Number(o.breaths) || 0;
    // что ещё впереди; раньше вместо списка хранилось, сколько событий осталось
    g.plan = typeof o.plan === 'string' ? o.plan.split(' ').filter(k => k === 'breath' || k === 'dark' || guest().is(k)) : g.plan.slice(g.plan.length - clamp(Number(o.plan) || 0, 0, g.plan.length));
    if (g.left < N) g.next = GAP * 0.6;
    Object.assign(g.told, { wake: 1, hole: 1 });
    if (o.core) {
      g.stage = 'ring'; g.core = o.core; g.ruin = g.hp.slice(); g.glow = (CORE - g.core) / CORE; g.told.fall = g.told.snap = 1; g.chain = 9;
      if (o.gears) g.gears = gearsOf(o.gears); // под скорлупой шестерни целы, что бы ни было в старой записи
      if (D.broken(g) > 0) g.told.gear = 1;
      D.adrift(g);
    }
    else { g.stage = 'dance'; g.core = Math.max(DEEP, CORE - (o.cuts || 0)); g.glow = (CORE - g.core) / CORE; } // раны, что сердце получило ещё под скорлупой
    g.lit = 1; g.again = true; g.saved = o.done;
    G.score = Math.max(0, Number(o.score) || 0);
  }
})(window.AK);
