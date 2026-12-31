'use strict';
// Гости бального зала («Последний танец», disco.js): за игру — один добрый и один вредный, по очереди и в тишине между другими событиями.
// Как они выглядят — disco-guests-draw.js, картинки — tools/disco/guests.py.
//
//   ghosts — пара призраков. Весь бал кружит в глубине зала, пока играет шкатулка (L.dancer), а эта пара подходит ближе. Поймает мяч —
//            раскрутит и бросит в самое целое место шара.
//   beam   — ракетка становится зеркалом. Прожектор светит на неё, луч отскакивает вверх: угол падения равен углу отражения, поэтому
//            им можно вести по шару, и зеркала под ним лопаются.
//   octo   — осьминог с граммофоном. Дёргает пластинку туда-сюда, и вместе с ней дёргается шар, а каждый рывок возвращает выбитое
//            зеркало. Попал по нему — пластинка улетает и срезает целый пояс.
//   lustre — люстра. Раскачивается на цепи всё сильнее. Сбил — по залу радуга. Не сбил — рухнет в воду и оглушит, если стоишь рядом.
(function (AK) {
  const { U, P } = AK, { clamp, TAU, smooth, lerp } = U;
  const D = AK.Disco, { X, R, N, ROWS, PLATES, BELTS } = D;
  const BEAT = 60 / D.BPM;                                                       // доля вальса, с: все гости двигаются под музыку
  const GOOD = ['ghosts', 'beam'], BAD = ['octo', 'lustre'], ALL = [...GOOD, ...BAD];
  const DANCE = { rise: 1.8, stay: 19, fade: 1.6, turn: 6 * BEAT, lap: 24 * BEAT, x: 360, y: 776, rx: 212, ry: 66, tall: 84, r: 44, spin: 0.75, rest: 1.3 }; // y, ry — где ступают; tall — от пояса до пола
  const DJ = { warn: 1.7, rise: 0.9, work: 20 * BEAT, sink: 0.9, x: 214, y: 760, s: 1.22, deep: 152, r: 60, amp: 0.42, home: 0.95 };   // y — уровень воды, deep — на сколько он под ней прячется
  const RAY = { warn: 1.5, stay: 10, fade: 0.8, tick: 0.27, wide: 20 };
  const LAMP = { down: 1.8, swing: 14 * BEAT, len: 230, x: 246, top: 24, s: 1.3, r: 54, near: 185, rainbow: 8 };
  const CROWD = { n: 6, laps: 11, foot: 697, near: 112, x: 360, rx: 206, wide: 40, s: 0.56, big: 0.38, late: 0.6, rise: 1.8 }; // весь бал: сколько пар; оборотов пары на круг по залу; где пол у дальней стены и на сколько ближе передние; через сколько секунд выходит следующая
  const L = D.Guests = { ALL, BEAT, DANCE, DJ, RAY, LAMP, CROWD, first: null };           // first — с кого начать (ссылка ?guest=)
  const K = () => D.kit;

  // Кто придёт: один добрый, один вредный
  L.pick = rnd => {
    const two = [rnd.pick(GOOD), rnd.pick(BAD)];
    if (rnd() < 0.5) two.reverse();
    if (ALL.includes(L.first)) { const same = GOOD.includes(L.first) ? GOOD : BAD; two.splice(0, 2, L.first, two.find(k => !same.includes(k))); }
    return two;
  };
  L.is = kind => ALL.includes(kind);
  const who = (g, kind) => (g.now?.kind === kind ? g.now : null);

  L.start = (G, e) => {
    const { rnd, api, tell } = K(), g = G.disco;
    e.side = rnd() < 0.5 ? -1 : 1;
    if (e.kind === 'ghosts') { e.who = Math.floor(rnd() * CROWD.n); const c = L.dancer(g, e.who); Object.assign(e, { a: c.a, yaw: c.yaw, way: 1, n: 0, rest: 0, glow: 0, hold: null }); api.sfx('ghosts', 0); tell(G, 'ghosts', AK.T('ONE PAIR COMES CLOSER'), AK.T('Hit them, and they will throw the ball where most mirrors are left')); }
    if (e.kind === 'octo') { Object.assign(e, { x: X + e.side * DJ.x, pulls: 0, hit: 0, disc: null }); api.sfx('bubble', api.pan(e.x)); }
    if (e.kind === 'beam') { // светит верхняя боковая: её лучу шар не мешает
      Object.assign(e, { cells: [], lamp: G.spots.find(q => q.row === 0 && q.side === -e.side) || { bx: X + 325 * e.side, by: 172 }, on: 0, tick: 0, spot: null });
      api.sfx('lightsOn', api.pan(e.lamp.bx)); tell(G, 'beam', AK.T('THE PADDLE IS A MIRROR'), AK.T('Lead the beam along the ball: the mirrors burst from the heat'));
    }
    if (e.kind === 'lustre') { Object.assign(e, { x: X + e.side * LAMP.x, y: 0, vx: 0, vy: 0, w: 0, hit: 0, fall: 0 }); api.sfx('jingle', api.pan(e.x)); tell(G, 'lustre', AK.T('THE CHANDELIER IS COMING LOOSE'), AK.T('Knock it down before the chain snaps, or keep away')); }
  };

  // ---------- Бал ----------
  // Пока играет шкатулка, гости танцуют и остановиться не могут. Шаг у них её: завод — вязнут, отпустило — бегут, заклинило — замерли,
  // лопнул виток — медленнее. Мячу они не мешают
  L.waltz = (g, dt) => {
    const e = g.now?.kind === 'breath' ? g.now : null;
    const want = g.wake || g.stage === 'hush' || e?.choke ? 0 : e ? 0.4 : g.rush > 0 ? 1.7 : D.PACE[clamp(g.core, 1, D.CORE) - 1];
    g.step += (want - g.step) * (1 - Math.exp(-dt * (want ? 2.5 : 9)));
    g.waltz += g.step * dt / DANCE.turn;
    if (g.stage !== 'hush') g.ball += dt;
  };
  // Пара i: где ступает, размер, поворот, сколько её видно
  L.dancer = (g, i) => {
    const w = g.waltz, u = TAU * (i / CROWD.n + w / CROWD.laps), a = u + 0.22 * Math.sin(2 * u) + 0.08 * Math.sin(w * 0.9 + i * 2.4), d = // круг виден почти с ребра: у боков проходят быстрее, чтобы там не толпиться
      0.5 + 0.5 * Math.sin(a), s = CROWD.s + CROWD.big * d, foot = CROWD.foot + CROWD.near * d;
    return { a, x: CROWD.x + (CROWD.rx + CROWD.wide * d) * Math.cos(a), y: foot - DANCE.tall * s - 5 * s * Math.abs(Math.sin(TAU * w)), foot, s, yaw: w + i * 0.37, show: smooth(clamp((g.ball - 0.8 - i * CROWD.late) / CROWD.rise, 0, 1)) };
  };

  // ---------- Пара, что подошла ближе ----------
  // Где пара через t с: пояс (x, y), размер (ближе — крупнее), поворот. Подпрыгивает на каждую сильную долю
  L.TURN = DANCE.turn;
  L.pair = (e, t = 0) => {
    const u = e.t + t, a = e.a + e.way * TAU * u / DANCE.lap, n = Math.sin(a), s = 0.96 + 0.13 * n, foot = DANCE.y + DANCE.ry * n;
    return { x: DANCE.x + DANCE.rx * Math.cos(a), y: foot - DANCE.tall * s - 5 * Math.abs(Math.sin(TAU * u / (6 * BEAT))), foot, s, yaw: (e.yaw || 0) + e.way * u / DANCE.turn };
  };
  L.ghostly = e => Math.min(smooth(clamp(e.t / DANCE.rise, 0, 1)), smooth(clamp((DANCE.rise + DANCE.stay + DANCE.fade - e.t) / DANCE.fade, 0, 1)));
  const dancing = e => e.t > DANCE.rise * 0.6 && e.t < DANCE.rise + DANCE.stay;
  function ghosts(G, e, dt) {
    const { api } = K(), g = G.disco;
    e.rest = Math.max(0, e.rest - dt); e.glow = Math.max(0, e.glow - dt * 0.8);
    const h = e.hold;
    if (h) {
      h.t += dt; e.glow = 1;
      if (h.b.grip !== h.at) e.hold = null;
      else {
        const p = L.pair(e), u = Math.min(1, h.t / DANCE.spin), a = h.a + e.way * TAU * 1.5 * u * u;  // кружит вместе с парой всё быстрее
        h.at.x = h.b.x = p.x + 46 * Math.cos(a); h.at.y = h.b.y = p.y - 26 + 15 * Math.sin(a);
        if (u >= 1) {
          const [vx, vy] = aimed(G, h.b);
          api.toss(h.b, vx, vy); h.b.nova = 1; h.b.precise = true;
          e.hold = null; e.rest = DANCE.rest; e.n++; G.score += 300;
          api.popup(p.x, 300, 1, [0.6, 0.95, 1], p.y - 40); api.sfx('sling', api.pan(p.x)); api.sparks(h.b.x, h.b.y, 16, [0.6, 0.95, 1], 380);
        }
      }
    }
    if (e.t > DANCE.rise + DANCE.stay + DANCE.fade && !e.hold) over(g);
  }
  // Куда бросить: пробуем направления и берём то, где зеркала целее всего
  const try1 = { x: 0, y: 0, vx: 0, vy: 0 };
  function aimed(G, b) {
    const g = G.disco, v = K().api.speed(), [mx, my] = D.mid(g, Math.max(0, Math.hypot(X - b.x, D.Y - b.y) - R) / v), mid = Math.atan2(my - b.y, mx - b.x), wide = Math.asin(Math.min(0.95, R / Math.hypot(mx - b.x, my - b.y))), h = 1 / 120;
    let best = -1, way = mid;
    for (let i = 0; i <= 24; i++) {
      const a = mid + wide * 0.86 * (i / 12 - 1);
      Object.assign(try1, { x: b.x, y: b.y, vx: v * Math.cos(a), vy: v * Math.sin(a) });
      for (let k = 0; k < 260; k++) {
        D.turn(G, try1, h, k * h); try1.x += try1.vx * h; try1.y += try1.vy * h;
        const [cx, cy] = D.mid(g, k * h), dx = try1.x - cx, dy = try1.y - cy, r = Math.hypot(dx, dy);
        if (r > R + b.r) continue;
        const p = PLATES[D.rim(g, dx / r, dy / r, k * h)], s = 3 * g.hp[p.id] + p.near.reduce((n, j) => n + g.hp[j], 0) - Math.abs(i - 12) * 0.05;
        if (g.hp[p.id] && s > best) { best = s; way = a; }
        break;
      }
    }
    return [v * Math.cos(way), v * Math.sin(way)];
  }

  // ---------- Осьминог ----------
  L.raised = e => (e.hit ? 1 - smooth(clamp((e.t - e.hit - 0.35) / DJ.sink, 0, 1)) : Math.min(smooth(clamp((e.t - DJ.warn) / DJ.rise, 0, 1)), 1 - smooth(clamp((e.t - DJ.warn - DJ.rise - DJ.work) / DJ.sink, 0, 1))));
  const CUT = L.CUT = { fly: 0.75, saw: 0.75, gone: 0.45 }; // пластинка: летит, режет, улетает
  // На сколько повёрнута пластинка (и вместе с ней шар): рывок назад и вперёд за две доли
  const pulled = (e, t) => {
    const u = t - DJ.warn - DJ.rise;
    if (u <= 0 || u >= DJ.work || (e.hit && t > e.hit)) return 0;
    return DJ.amp * Math.sin(TAU * u / (2 * BEAT)) * smooth(clamp(u / 0.4, 0, 1)) * smooth(clamp((DJ.work - u) / 0.4, 0, 1));
  };
  // Кадр пластинки, 0…1; −1 — пластинка улетела
  L.scratch = e => { const u = e.t - DJ.warn - DJ.rise; return e.hit ? -1 : u <= 0 || u >= DJ.work ? 0 : (u / (2 * BEAT)) % 1; };
  // Что рывки прибавят к повороту шара за следующие t с
  L.twist = (g, t) => { const e = who(g, 'octo'); return e && !e.hit ? pulled(e, e.t + t) - pulled(e, e.t) : 0; };
  L.body = e => ({ x: e.x + e.side * 17, y: DJ.y + DJ.deep * (1 - L.raised(e)) - 60 });
  function octo(G, e, dt) {
    const { api, tell } = K(), g = G.disco, was = e.t - dt; if (!e.hit) g.phi += pulled(e, e.t) - pulled(e, was);
    const up = DJ.warn, work = up + DJ.rise, u = e.t - work, past = t => was < t && e.t >= t;
    if (e.t < up && Math.floor(was * 6) !== Math.floor(e.t * 6)) api.puff?.(e.x + (Math.floor(e.t * 6) % 3 - 1) * 22, DJ.y + 4, [0.5, 0.85, 1], 14, 0.10);
    if (past(up)) { api.sfx('surface', api.pan(e.x)); api.shake(2); }
    if (past(work)) tell(G, 'octo', AK.T('HE WINDS IT BACK'), AK.T('Each pull on the record brings a mirror back. Hit him!'));
    if (!e.hit && u > 0 && u < DJ.work) {
      const k = Math.floor(u / BEAT), j = Math.floor((u - dt) / BEAT);
      if (k !== j || u - dt <= 0) {
        if (!G.demo) AK.A.drag(k % 2 ? 4 : -2.5, 0.26);
        api.sfx('scratch', api.pan(e.x), k % 2);
        if (k % 2) rewind(G, e);
      }
    }
    if (!e.hit && past(work + DJ.work) && !G.demo) AK.A.drag(0, 0.5);
    const q = e.disc;
    if (q) { // дугой к шару, сквозь него — и прочь
      const last = q.t;
      q.t += dt; q.a += dt * 26;
      const p = Math.min(1, q.t / CUT.fly), s = smooth(p), c = (q.t - CUT.fly) / CUT.saw;
      const [cx, cy] = D.at(g, e.side * q.r * (1 - 2 * Math.max(0, c)), q.y1); // шар качается — и она режет его наклонно
      if (c <= 0) { q.x = lerp(q.x0, cx, s); q.y = lerp(q.y0, cy, s) - 120 * Math.sin(Math.PI * p); }
      else { q.x = cx; q.y = cy + (c > 1 ? 160 * (c - 1) ** 2 : 0); if (c < 1) api.sparks(q.x, q.y, 2, [1, 0.85, 0.6], 340); }
      if (last < CUT.fly && q.t >= CUT.fly) saw(G, q, e.side);
      if (q.t > CUT.fly + CUT.saw + CUT.gone) e.disc = null;
    }
    if (!e.disc && L.raised(e) <= 0 && e.t > work) over(g);
  }
  // Рывок назад: выбитое зеркало прилетает из воды на своё место (нет выбитых — срастается треснувшее)
  function rewind(G, e) {
    const { rnd } = K(), g = G.disco, busy = i => g.home.some(q => q.i === i);
    const front = PLATES.filter(p => !g.hp[p.id] && !busy(p.id) && D.spot(g, p)[2] > 40);
    if (front.length > 2) { const p = rnd.pick(front); g.home.push({ i: p.id, t: 0, x: e.x - e.side * 40, y: DJ.y - 20 }); e.pulls++; }
    else { const c = PLATES.filter(p => g.hp[p.id] === 1); if (c.length) { const p = rnd.pick(c); g.hp[p.id] = 2; g.hot[p.id] = 0.6; e.pulls++; } }
  }
  // Где сейчас зеркало, что возвращается: дугой из воды
  L.flight = (g, q) => { const [x1, y1, z1] = D.spot(g, PLATES[q.i]), t = Math.max(0, q.t), u = smooth(t), v = t * t * (3 - 2 * t); return [lerp(q.x, x1, u), lerp(q.y, y1, v) - 60 * Math.sin(Math.PI * t), z1 * u, u]; };
  L.lands = q => (1 - q.t) * DJ.home; // через сколько с зеркало будет на месте
  function homing(G, dt) {
    const g = G.disco, { api } = K();
    for (const q of g.home) {
      q.t += dt / DJ.home;
      if (q.t < 1) continue;
      if (!g.hp[q.i] && g.stage === 'dance') { g.hp[q.i] = 1; g.left++; g.hot[q.i] = 1; const [x] = D.spot(g, PLATES[q.i]); api.sfx('mirror', api.pan(x), 2); }
    }
    if (g.home.some(q => q.t >= 1)) g.home = g.home.filter(q => q.t < 1);
  }
  function knocked(G, e) {
    const { api } = K(), g = G.disco;
    e.hit = e.t; g.home.length = 0;
    if (!G.demo) AK.A.drag(0, 0.7);
    // срежет пояс, где зеркал больше всего
    const full = r => { let n = 0; for (let k = 0; k < r.n; k++) n += g.hp[r.at + k] > 0; return n; };
    const r = ROWS.slice(2, BELTS - 2).reduce((a, q) => (full(q) > full(a) ? q : a));
    e.disc = { x0: e.x - e.side * 32, y0: DJ.y - 36, x: e.x, y: DJ.y - 36, y1: R * Math.sin(r.lat), r: R * Math.cos(r.lat), b: r.b, t: 0, a: 0 };
    G.score += 1000; api.popup(e.x, 1000, 1, [1, 0.8, 0.4], DJ.y - 90);
    api.sfx('scratch', api.pan(e.x), 2); api.shake(6);
    if (!G.demo) api.banner(AK.T('THE RECORD FLIES!'), AK.T('It cuts off a whole belt of mirrors'));
  }
  function saw(G, q, side) { // зеркала отлетают там, где она сейчас
    const { api } = K(), g = G.disco, r = ROWS[q.b];
    if (g.stage !== 'dance') return;
    for (let k = 0; k < r.n; k++) g.queue.push({ i: r.at + k, t: CUT.saw * clamp((1 - side * (D.spot(g, PLATES[r.at + k])[0] - D.mid(g)[0]) / q.r) / 2, 0, 1), how: 'belt' });
    api.wave(...D.at(g, 0, R * Math.sin(r.lat)), 260, true); api.shake(9); g.shake = 1; api.sfx('choke', 0);
  }

  // ---------- Зеркальная ракетка ----------
  // Луч: от прожектора к ракетке и от неё вверх. Возвращает направление отражённого
  L.ray = (G, e) => { const p = G.paddle, y = p.y - p.r, dx = p.x - e.lamp.bx, dy = e.lamp.by - y, l = Math.hypot(dx, dy); return { x: p.x, y, dx: dx / l, dy: dy / l }; };
  // Какое зеркало на лицевой стороне шара видно в точке (x, y); −1 — мимо шара
  L.plate = (g, x, y) => {
    const [lx, ly] = D.of(g, x, y), s = ly / R;
    if (Math.abs(s) >= 1) return -1;
    const lat = Math.asin(s), q = lx / (R * Math.cos(lat));
    return Math.abs(q) >= 1 ? -1 : D.cell(clamp(Math.floor((Math.PI / 2 - lat) / Math.PI * BELTS), 0, BELTS - 1), Math.asin(q) - g.phi);
  };
  function beam(G, e, dt) {
    const { api, rnd, crack, out } = K(), g = G.disco, live = e.t > RAY.warn && e.t < RAY.warn + RAY.stay && G.state === 'play';
    e.on += ((live ? 1 : 0) - e.on) * (1 - Math.exp(-dt * 6));
    const q = L.ray(G, e), [cx, cy] = D.mid(g), m = (cx - q.x) * q.dx + (cy - q.y) * q.dy, off = (cx - q.x) * q.dy - (cy - q.y) * q.dx;
    e.spot = null;
    if (Math.abs(off) < R * 0.96 && m > 0) { const c = m - 0.3 * Math.sqrt(R * R - off * off); e.spot = [q.x + q.dx * c, q.y + q.dy * c, m - Math.sqrt(R * R - off * off)]; }
    e.cells.length = 0;
    if (e.spot && e.on > 0.05) for (let k = 0; k < 7; k++) { // зеркала под лучом раскалены
      const a = k * TAU / 6, r = k < 6 ? RAY.wide * 0.8 : 0, i = L.plate(g, e.spot[0] + r * Math.cos(a), e.spot[1] + r * Math.sin(a));
      if (i >= 0 && g.hp[i]) e.cells.push(i), g.hot[i] = Math.max(g.hot[i], (k < 6 ? 0.55 : 1) * e.on);
    }
    if (live && e.spot && e.on > 0.6 && g.stage === 'dance') {
      if (rnd() < dt * 26) api.sparks(e.spot[0], e.spot[1], 1, [1, 0.85, 0.55], 210);
      e.tick += dt;
      while (e.tick > RAY.tick) {
        e.tick -= RAY.tick;
        for (let k = 0; k < 8; k++) { // одно зеркало под лучом, что ещё держится
          const a = rnd() * TAU, r = RAY.wide * Math.sqrt(rnd()), i = L.plate(g, e.spot[0] + r * Math.cos(a), e.spot[1] + r * Math.sin(a));
          if (i < 0 || !g.hp[i]) continue;
          const [x] = D.spot(g, PLATES[i]);
          if (g.hp[i] === 2) { crack(G, i, true); api.sfx('mirror', api.pan(x), 0); } else { out(G, i, 'hit'); api.sfx('mirror', api.pan(x), 1); }
          break;
        }
      }
    }
    if (e.t > RAY.warn + RAY.stay + RAY.fade) over(g);
  }

  // Насколько лампа q занята ракеткой-зеркалом, 0…1 (lightshow.js)
  L.helm = (g, q) => { const e = g.now; return e?.kind === 'beam' && e.lamp === q ? smooth(clamp(e.t / 1.1, 0, 1)) * smooth(clamp((RAY.warn + RAY.stay + RAY.fade - e.t) / RAY.fade, 0, 1)) : 0; };

  // ---------- Люстра ----------
  // Где она через t с, пока висит: цепь разматывается, потом размах растёт
  L.hang = (e, t = 0) => {
    const u = e.t + t, down = smooth(clamp(u / LAMP.down, 0, 1)), len = lerp(-90, LAMP.len, down), k = clamp((u - LAMP.down * 0.7) / LAMP.swing, 0, 1);
    const a = (0.04 + 0.19 * k) * Math.sin(TAU * u / (4 * BEAT)) * clamp(u, 0, 1);
    return { x: X + e.side * LAMP.x + len * Math.sin(a), y: LAMP.top + len * Math.cos(a), a, len };
  };
  function lustre(G, e, dt) {
    const { api, rnd } = K(), g = G.disco, was = e.t - dt, end = LAMP.down + LAMP.swing;
    if (e.hit) { if (e.t > e.hit + LAMP.rainbow) over(g); return; }
    if (!e.fall) {
      if (Math.floor(was / (2 * BEAT)) !== Math.floor(e.t / (2 * BEAT)) && e.t > LAMP.down) api.sfx('jingle', api.pan(X + e.side * LAMP.x));
      const p = L.hang(e); e.vx = (p.x - (e.px ?? p.x)) / Math.max(dt, 1e-3); e.px = p.x; e.x = p.x; e.y = p.y; e.w = p.a;
      if (e.t > end) { e.fall = e.t; e.vy = 0; e.vx *= 0.3; api.sfx('rootSnap', api.pan(e.x)); }
      return;
    }
    if (e.done) { e.y += 62 * dt; e.w += e.side * dt * 0.25; if (e.t > e.done + 1.8) over(g); return; }
    e.vy += 900 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.w += e.side * dt * 0.8;
    const surf = G.surfAt(clamp(e.x, G.L, G.R));
    if (e.y > surf - 18) {
      e.done = e.t; const p = G.paddle;
      if (AK.Water.on) AK.Water.splash(e.x, surf, 1, 40);
      api.sfx('crash', api.pan(e.x)); api.shake(13); api.wave(e.x, surf, 380, true);
      for (let k = 0; k < 26; k++) api.sparks(e.x + rnd.range(-40, 40), surf - 8, 1, [1, 0.9, 0.7], 420);
      if (Math.abs(p.x - e.x) < LAMP.near && G.state === 'play') api.stun({ x: p.x, y: p.y - p.r, col: [1, 0.85, 0.6] });
    }
  }
  L.rainbow = g => { const e = who(g, 'lustre'); return e?.hit ? Math.min(1, (e.t - e.hit) * 3) * smooth(clamp((e.hit + LAMP.rainbow - e.t) / 1.5, 0, 1)) : 0; };
  function burst(G, e) {
    const { api, rnd, crack } = K(), g = G.disco;
    e.hit = e.t; G.score += 1500; api.popup(e.x, 1500, 1, [1, 0.9, 0.6], e.y);
    api.sfx('crystal', api.pan(e.x)); api.shake(5); api.wave(e.x, e.y, 300, true);
    for (let k = 0; k < 30; k++) { const a = k / 30 * TAU; api.sparks(e.x + 20 * Math.cos(a), e.y + 20 * Math.sin(a), 1, U.hsl(k / 30, 0.9, 0.65), 360); }
    e.bits = Array.from({ length: 26 }, () => { const a = rnd() * TAU, s = rnd.range(60, 260); return { x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, w: rnd.range(-6, 6), a: rnd() * TAU, s: rnd.range(3, 7), h: rnd() }; });
    // подвески долетают до шара: по нему бегут трещины
    const c = PLATES.filter(p => g.hp[p.id] === 2 && (D.spot(g, p)[0] - D.mid(g)[0]) * e.side > 20 && D.spot(g, p)[2] > 0);
    for (let k = 0; k < 12 && c.length; k++) crack(G, c.splice(Math.floor(rnd() * c.length), 1)[0].id, true);
    if (!G.demo) api.banner(AK.T('RAINBOW'), AK.T('The crystals crack the mirrors of the ball'));
  }

  // ---------- Общее ----------
  const over = g => { g.now = null; g.next = g.t + D.GAP; };
  const ACT = { ghosts, octo, beam, lustre };
  L.step = (G, e, dt) => { if (e.t === 0) L.start(G, e); e.t += dt; ACT[e.kind](G, e, dt); };
  L.after = (G, dt) => {
    const g = G.disco;
    if (g.home.length) homing(G, dt);
    const e = who(g, 'lustre');
    if (e?.bits) for (const c of e.bits) { c.vy += 520 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.w * dt; if (c.x < G.L + 4 || c.x > G.R - 4) { c.x = clamp(c.x, G.L + 4, G.R - 4); c.vx *= -0.5; } }
  };
  // Обо что сейчас можно удариться: круг, где он будет через t с; null — не обо что
  L.target = (g, t = 0) => {
    const e = g.now;
    if (!e || g.stage !== 'dance') return null;
    if (e.kind === 'ghosts') { if (!dancing(e) || e.hold || e.rest > t) return null; const p = L.pair(e, t); return { x: p.x, y: p.y - 22 * p.s, r: DANCE.r * p.s }; }
    if (e.kind === 'octo') { if (e.hit || L.raised(e) < 0.45) return null; const p = L.body(e); return { x: p.x, y: p.y, r: DJ.r }; }
    if (e.kind === 'lustre') { if (e.hit || e.done || e.t < LAMP.down * 0.6) return null; if (e.fall) return { x: e.x + e.vx * t, y: e.y + e.vy * t + 450 * t * t, r: LAMP.r }; const p = L.hang(e, t); return { x: p.x, y: p.y, r: LAMP.r }; }
    return null;
  };
  // Мяч b у гостя; true — его держат
  L.ball = (G, b) => {
    const g = G.disco, e = g.now, c = L.target(g);
    if (!c || b.stuck || b.grip) return false;
    const dx = b.x - c.x, dy = b.y - c.y, r = Math.hypot(dx, dy) || 1, q = c.r + b.r, { api } = K();
    if (r >= q) return false;
    if (e.kind === 'ghosts') {
      const at = { x: b.x, y: b.y, hide: false };
      api.grab(b, at); e.hold = { b, at, t: 0, a: Math.atan2(dy, dx) }; b.nova = 0;
      api.sfx('waltz', api.pan(b.x));
      return true;
    }
    const nx = dx / r, ny = dy / r;
    if (b.vx * nx + b.vy * ny >= 0) return false;
    b.x = c.x + nx * q; b.y = c.y + ny * q;
    P.resolve(b, b.r, nx, ny, 0, 0, 0.97, 0.2, 0.4); b.precise = false;
    api.sparks(b.x - nx * b.r, b.y - ny * b.r, 10, [1, 0.85, 0.7], 300);
    if (e.kind === 'octo') knocked(G, e); else burst(G, e);
    return false;
  };
  // Прицел: на каком px луч встретит гостя, который за это время сам переедет; Infinity — не встретит
  L.meet = (g, x, y, r, dx, dy, from, max, v) => {
    if (!L.target(g, from / v)) return Infinity;
    const end = Math.min(max - from, 1400);
    for (let d = 0; d < end; d += 9) {
      const c = L.target(g, (from + d) / v);
      if (!c) continue;
      const ax = x + dx * d - c.x, ay = y + dy * d - c.y;
      if (ax * ax + ay * ay < (c.r + r) ** 2) return from + d;
    }
    return Infinity;
  };
})(window.AK);
