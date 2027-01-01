'use strict';
// Сюрпризы «Жеоды» (geode.js): что глыба выкидывает, пока её раскалывают. Строго по одному, между ними не меньше QUIET с
// тишины, перед плохим — всегда знак: свет или звук. За игру пять: три случайных из шести (POOL), потом обрыв и рост
// кристаллов — эти два всегда, и всегда на своём месте.
//   eel — мурена: в проломе загораются глаза; бросается наперерез мячу, глотает его и выплёвывает из другой дыры, мимо
//     ракетки. И так до трёх раз. Два удара по голове или упавшая доля — уплывает.
//   raft — доля из пемзы: падает и не тонет. Мяч от неё отскакивает, но пройти под ней нельзя, надо толкать.
//   ink — чёрный карман: на DARK с темно, зато жемчужина светится сквозь камень.
//   fry — малёк в пузыре: выбьешь кусок — поплывёт рядом и один раз спасёт мяч.
//   spring — древняя вода: водопад гасит лаву, пролом затягивает чёрным стеклом (slag), а море просыпается: три гейзера бьют
//     в камень там, где ракетка (geode-sea.js).
//   ore — магнитная руда: гнёт путь мяча, пока её не выбить.
//   fall — обрыв: корни рвутся, глыба повисает ниже и качается (geode.js hang).
//   ice — кристаллы растут: пролом зарастает тонкими (ice), пока цел самый яркий.
// Лава — тоже событие: пока льётся, ничего не начнётся, а карман, задетый во время сюрприза, рванёт после него.
// Состояние — G.geode.tricks. Рисунок — geode-tricks-draw.js.
(function (AK) {
  const { U, P } = AK, { clamp, lerp, smooth, TAU } = U;
  const Z = AK.Geode, { CELLS, STAR, HOT } = Z, { holds, drop, dust, spark, wound, rnd } = Z.tools, ART = AK.GeodeArt, Sea = AK.GeodeSea;
  const QUIET = 25, RUSH = 14, SLOW = 50;      // с тишины: обычно; если игрок вот-вот закончит; если он застрял и давно ничего не было
  const GATE = [0.04, 0.12, 0.2], BREAK = 0.36, GROW = 0.62; // сколько должно быть разбито для первых трёх, для обрыва, для кристаллов
  const LATE = 0.62;                           // столько разбито, а трёх первых ещё не было — обрыв больше не ждёт
  const POOL = ['eel', 'raft', 'ink', 'fry', 'spring', 'ore'];
  const DARK = 12, FLOAT = 12;                 // с: темно от чернил; держится на воде пемза
  const T = AK.GeodeTricks = { QUIET, POOL, first: null }; // first — с чего начать (ссылка ?trick=)
  const api = new Proxy({}, { get: (_, k) => Z.tools.api[k] });
  const tell = (G, a, b) => { if (!G.demo) AK.UI.banner(a, b, 2.6); };
  const dead = (g, i) => !g.cells[i].alive;
  const near = (g, i, f) => CELLS[i].near.reduce((n, [j]) => n + (f(j) ? 1 : 0), 0);
  const gone = (g, l) => l >= 0 && (g.lobes[l].gone || g.lobes[l].creak > 0);
  const plainCell = (g, c) => holds(g.cells[c.i]) && c.layer < 2 && c.i !== STAR && !HOT.includes(c.i) && !gone(g, c.lobe);
  const live = G => G.balls.filter(b => !b.dead && !b.stuck && !b.grip && !b.bub);
  // Ближайший к (x, y) летящий мяч
  const prey = (G, x, y) => { let q = null, d = 1e9; for (const b of live(G)) { const e = Math.hypot(b.x - x, b.y - y); if (e < d) { d = e; q = b; } } return q; };
  const best = (list, f) => { let q = null, v = -Infinity; for (const c of list) { const s = f(c); if (s > v) { v = s; q = c; } } return q; };
  const col = { black: [0.015, 0.012, 0.03], water: [0.45, 0.85, 1], ice: [0.85, 0.9, 1] };

  // ---------- Мурена ----------
  // Поединок. Глаза в проломе (eyes) → высунула голову и следит (watch) → бросок навстречу мячу (lunge): проглотила (gulp) или
  // щёлкнула мимо (miss). Мяч светится сквозь камень, пока ползёт к другой дыре (through); там снова глаза (poke), она целится
  // мимо ракетки (aim), плюёт и какое-то время не в себе (daze). Достать её можно, пока она вытянулась: miss, aim, daze. Первый
  // удар по голове — удирает в другую дыру, второй — уплывает совсем. Наелась (grabs), засиделась (max) — прячется сама.
  const EEL = T.EEL = { reach: 172, v: 300, bite: 255, mouth: 70, grabs: 3, hits: 2, max: 40, seg: 13, long: 21, k: 1.22 }; // k — крупнее картинки во столько
  const OUT = { miss: 1, daze: 1, aim: 1, lunge: 1, back: 1, flee: 1 }, IN = { eyes: 1, poke: 1, through: 1 };
  const THROUGH = 1.1, AIM = 0.95;             // с: столько мяч ползёт сквозь камень; столько она целится
  const bend = (a, b, w) => a + clamp(Math.atan2(Math.sin(b - a), Math.cos(b - a)), -w, w);
  const solidAt = (g, x, y, r) => g.cells.some(k => k.alive && Math.hypot(k.x - x, k.y - y) < k.rad + r);
  // Как далеко от (x, y) в сторону a нет камня
  function open(G, x, y, a) {
    let s = 20;
    for (; s < 190; s += 12) { const u = x + Math.cos(a) * s, v = y + Math.sin(a) * s; if (u < G.L + 14 || u > G.R - 14 || v < G.T + 14 || solidAt(G.geode, u, v, 8)) break; }
    return s;
  }
  const clearest = (G, x, y) => { const out = Math.atan2(y - ART.cy - 40, x - ART.cx); let a = out, v = -1; for (let i = 0; i < 24; i++) { const q = out + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * TAU / 24, s = open(G, x, y, q) - Math.abs(i) * 2.2 + 26 * Math.sin(q); if (s > v) { v = s; a = q; } } return a; };
  // За каким куском она сидит: живой сосед норы, у которого самого больше соседей. Рисуется под камнем — и вылезает из-за него
  function lair(G, e) {
    const g = G.geode, q = best(CELLS.filter(c => holds(g.cells[c.i]) && Math.hypot(c.x - e.den[0], c.y - e.den[1]) < 130), c => near(g, c.i, j => g.cells[j].alive) * 9 - Math.hypot(c.x - e.den[0], c.y - e.den[1]));
    return q ? Z.put(q.x, q.y) : Z.put(...e.den);
  }
  // Дыра подальше от той, где она сейчас: откуда мяч виден и где есть за чем сидеть
  function other(G, e) {
    const g = G.geode, r = g.tricks.rnd;
    return best(CELLS.filter(c => c.layer < 2 && dead(g, c.i) && c.y > 150 && Math.hypot(c.x - e.den[0], c.y - e.den[1]) > 110 && near(g, c.i, j => g.cells[j].alive) >= 1), c => r() + near(g, c.i, j => g.cells[j].alive) * 0.15 + (gone(g, c.lobe) ? 0 : 0.3) + c.y / 900);
  }
  function settle(G, e, c) { // перебралась в дыру c
    if (c) { e.den = [c.x, c.y]; e.lobe = c.lobe; }
    e.base = lair(G, e); [e.x, e.y] = e.base; e.vx = e.vy = 0; e.a = e.lean = clearest(G, ...Z.put(...e.den));
  }
  // Где она перехватит мяч b: через сколько секунд; 0 — не достать (далеко, за камнем, или он раньше отскочит)
  function intercept(G, b, dx, dy) {
    const g = G.geode;
    for (let s = 0.04; s < 0.7; s += 0.04) {
      const x = b.x + b.vx * s, y = b.y + b.vy * s, d = Math.hypot(x - dx, y - dy);
      if (x < G.L + 20 || x > G.R - 20 || y < G.T + 20 || y > G.paddle.y - 110 || solidAt(g, x, y, b.r - 6)) return 0;
      if (s < 0.27 || d < 96 || d > EEL.bite) continue;
      const c = (x - dx) / d, q = (y - dy) / d; let free = true;
      for (let u = 60; free && u < d - 30; u += 16) free = !solidAt(g, dx + c * u, dy + q * u, -2);
      if (free) return s;
    }
    return 0;
  }
  // Куда плюнуть: чтобы вылетело из камня и прилетело к воде подальше от ракетки
  function sight(G, e, dx, dy) {
    const p = G.paddle, list = [];
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * TAU, s = open(G, dx, dy, a), k = Math.sin(a), x = dx + Math.cos(a) / Math.max(k, 0.01) * (p.y - dy);
      if (s > 122) list.push([a, (k > 0.3 && x > G.L + 40 && x < G.R - 40 ? 90 + Math.min(330, Math.abs(x - p.x)) : 0) + s * 0.3]);
    }
    return best(list, q => q[1])?.[0] ?? clearest(G, dx, dy);
  }
  // Точка пути мяча сквозь камень, f — 0…1
  T.route = (e, f) => { const u = 1 - f, a = Z.put(...e.den), b = Z.put(...e.way), c = e.via; return [u * u * a[0] + 2 * u * f * c[0] + f * f * b[0], u * u * a[1] + 2 * u * f * c[1] + f * f * b[1]]; };
  T.THROUGH = THROUGH;
  const eel = {
    can(G) {
      const g = G.geode, holes = CELLS.filter(c => c.layer < 2 && dead(g, c.i) && !gone(g, c.lobe) && c.y > 170 && near(g, c.i, j => holds(g.cells[j])) >= 2);
      const den = best(holes, c => near(g, c.i, j => holds(g.cells[j])) + g.tricks.rnd() * 2 + 4 * Math.min(1, g.lobes[c.lobe].load)); // где камень ещё держится: не успела поймать мяч, а нора уже упала — скучно
      return den && { den: [den.x, den.y], lobe: den.lobe };
    },
    start(G, e) {
      Object.assign(e, { phase: 'eyes', p: 0, eyes: 0, out: 0, jaw: 0, ball: null, prey: null, bulge: -1, grabs: 0, hits: 0, left: 0, flash: 0, body: [], leave: false });
      settle(G, e);
      api.sfx('gurgle', api.pan(e.x));
    },
    step(G, e, dt) {
      const [dx, dy] = Z.put(...e.den), go = phase => { e.phase = phase; e.p = 0; };
      e.flash = Math.max(0, e.flash - dt * 4);
      if (e.phase === 'flee') { e.p += dt; return flee(G, e, dt); }
      e.eyes += ((e.phase === 'eyes' || e.phase === 'poke' ? 1 : 0) - e.eyes) * (1 - Math.exp(-dt * 6));
      const home = lair(G, e), slip = 1 - Math.exp(-dt * 9); e.base[0] += (home[0] - e.base[0]) * slip; e.base[1] += (home[1] - e.base[1]) * slip;
      if (OUT[e.phase] && !e.ball && G.balls.some(b => b.precise && !b.stuck && !b.grip)) { body(G, e, dx, dy); return false; } // прицельный удар уже летит: застыла — прицел не врёт
      e.p += dt;
      let out = 0, want = e.a, jaw = 0, quick = 1, turn = 5;
      const b = prey(G, dx, dy), look = b ? Math.atan2(b.y - dy, b.x - dx) : e.a;
      if (e.phase === 'eyes') {
        want = look;
        if (e.p > (e.told ? 1.1 : 2.4) && b) { go('watch'); if (!e.told) { e.told = true; tell(G, AK.T('MORAY EEL'), AK.T('It steals the ball. While it is out, hit it on the head')); } }
      } else if (e.phase === 'watch') {
        const full = e.grabs >= EEL.grabs + e.hits || e.t > EEL.max || G.explQ.length > 0 || G.geode.tricks.later != null; // карман с лавой ждёт — не задерживается
        out = 0.24; quick = 1.3;
        if (b) {
          const d = Math.hypot(b.x - e.x, b.y - e.y);
          want = Math.atan2(b.y - e.y, b.x - e.x); e.lean = open(G, dx, dy, look) < 74 ? clearest(G, dx, dy) : look; // камень на пути — тянется туда, где свободно
          jaw = clamp((330 - d) / 300, 0.08, 0.5);
          if (d < 105) { out = 0.04; quick = 2.4; } // слишком близко — прячется
          if (!full && e.p > 0.6) for (const q of live(G)) if (!q.precise && (e.left = intercept(G, q, dx, dy))) { e.prey = q; go('lunge'); api.sfx('hiss', api.pan(dx)); break; }
        }
        if (e.phase === 'watch' && (full ? e.p > 0.5 : e.p > 5)) { e.leave = full; go('back'); }
      } else if (e.phase === 'lunge') { lunge(G, e, dt, dx, dy, go); body(G, e, dx, dy); return false; }
      else if (e.phase === 'miss') { out = 1; jaw = e.p < 0.1 ? 0 : 0.35; quick = 0.4; if (e.p > 0.95) go('back'); }
      else if (e.phase === 'gulp') { quick = 1.7; e.bulge += dt * 260; if (e.out < 0.06) { go('through'); e.way = null; const c = other(G, e), p = Z.put(...e.den); e.to = c; e.way = c ? [c.x, c.y] : e.den; const q = Z.put(...e.way), w = rnd() < 0.5 ? -0.3 : 0.3; e.via = [(p[0] + q[0]) / 2 - (q[1] - p[1]) * w, (p[1] + q[1]) / 2 + (q[0] - p[0]) * w]; api.sfx('gurgle', api.pan(dx)); } }
      else if (e.phase === 'through') {
        const [x, y] = T.route(e, clamp(e.p / THROUGH, 0, 1));
        if (rnd() < dt * 14) { const k = G.geode.cells.find(k => k.alive && Math.hypot(k.x - x, k.y - y) < k.rad); if (k) dust(k, 0.2); }
        if (e.ball) { e.ball.grip.x = x; e.ball.grip.y = y; }
        if (e.p > THROUGH) { settle(G, e, e.to); go('poke'); api.sfx('gurgle', api.pan(x)); }
      } else if (e.phase === 'poke') { if (rnd() < dt * 24) api.crumb(dx + rnd.range(-14, 14), dy + 8, [0.4, 0.38, 0.45]); if (e.p > 0.6) { go('aim'); e.to = e.lean = sight(G, e, dx, dy); } }
      else if (e.phase === 'aim') { // мяч ползёт к пасти, голова поворачивается туда, куда плюнет
        out = 0.62; quick = 1.8; turn = 9; jaw = smooth(clamp((e.p - 0.45) / 0.3, 0, 1));
        if (e.p > 0.3 && e.p - dt <= 0.3) e.to = e.lean = sight(G, e, dx, dy); // ракетка уже подвинулась — перецелится, но только раз
        want = e.to; e.bulge = lerp(170, 0, clamp(e.p / (AIM - 0.1), 0, 1));
        if (e.p > AIM) { spit(G, e); go('daze'); }
      } else if (e.phase === 'daze') { out = 0.62; quick = 0.8; jaw = 0.3 + 0.12 * Math.sin(e.p * 9); want = e.lean + 0.3 * Math.sin(e.p * 4.4); if (e.p > 2.1) go('back'); }
      else if (e.phase === 'back') { quick = 1.5; if (e.out < 0.05) { if (e.leave) return true; settle(G, e, other(G, e)); go('eyes'); api.sfx('gurgle', api.pan(e.x)); } }
      // шея тянется к цели с разгоном, голова доворачивает
      const T0 = 1 - Math.exp(-dt * 6 * quick);
      e.a = bend(e.a, want, dt * turn);
      e.out += (out - e.out) * (1 - Math.exp(-dt * (out > e.out ? 3.4 : 4.6) * quick));
      e.jaw += (jaw - e.jaw) * (1 - Math.exp(-dt * 11));
      const L = EEL.reach * e.out, u = e.lean, k = smooth(clamp(e.out * 2.5, 0, 1)), m = EEL.v * quick;
      const tx = e.phase === 'miss' ? e.x : lerp(e.base[0], dx + Math.cos(u) * L, k), ty = e.phase === 'miss' ? e.y : lerp(e.base[1], dy + Math.sin(u) * L, k);
      let vx = (tx - e.x) * 5 * quick, vy = (ty - e.y) * 5 * quick;
      const v = Math.hypot(vx, vy); if (v > m) { vx *= m / v; vy *= m / v; }
      e.vx += (vx - e.vx) * T0; e.vy += (vy - e.vy) * T0;
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (IN[e.phase]) { [e.x, e.y] = e.base; e.vx = e.vy = 0; e.out = Math.min(e.out, 0.02); }
      if (e.ball && e.phase !== 'through') { const q = e.ball.grip; q.x = e.phase === 'gulp' ? e.x : dx; q.y = e.phase === 'gulp' ? e.y : dy; }
      body(G, e, dx, dy);
      return false;
    },
    // Доля с норой оторвалась. Почти не охотилась и есть куда — юркнет за соседний камень, в другую дыру; а нет — вынесло наружу
    fell(G, e, b) {
      if (e.phase === 'flee' || !gone(G.geode, e.lobe) || !b.cells.some(c => CELLS[c.i].lobe === e.lobe)) return; // отвалилась мелочь — ей всё равно
      const inside = e.phase === 'through';
      if (e.grabs >= 2 || !(inside ? e.to : other(G, e))) { rout(G, e, 500); return; }
      if (inside) return; // она в толще камня и вылезет уже в другом месте
      if (e.ball) spit(G, e);
      e.prey = null; e.phase = 'back'; e.p = 0; e.jaw = 0; api.sfx('hiss', api.pan(e.x));
    },
  };
  // Бросок: чуть подалась назад, а потом пасть летит туда, где мяч будет через left с. Он мог и отскочить — доворачивает
  function lunge(G, e, dt, dx, dy, go) {
    const b = e.prey, s = Math.max(0, e.left -= dt), A = Math.atan2(b.y + b.vy * s - dy, b.x + b.vx * s - dx), D = Math.min(EEL.bite, Math.hypot(b.x + b.vx * s - dx, b.y + b.vy * s - dy)) - EEL.mouth;
    e.a = bend(e.a, A, dt * 15); e.lean = A;
    e.out += (1 - e.out) * (1 - Math.exp(-dt * 9)); e.jaw += (1 - e.jaw) * (1 - Math.exp(-dt * 16));
    let vx = -Math.cos(A) * 130, vy = -Math.sin(A) * 130;
    if (e.p > 0.1) { const T1 = Math.max(s, 0.03); vx = (dx + Math.cos(A) * D - e.x) / T1; vy = (dy + Math.sin(A) * D - e.y) / T1; const v = Math.hypot(vx, vy); if (v > 1150) { vx *= 1150 / v; vy *= 1150 / v; } }
    e.vx = vx; e.vy = vy; e.x += vx * dt; e.y += vy * dt;
    if (!G.balls.includes(b) || b.precise || b.grip || e.left < -0.14) { e.vx = e.vy = 0; e.jaw = 0; go('miss'); api.sfx('snap', api.pan(e.x)); return; }
    if (e.p < 0.12 || Math.hypot(e.x + Math.cos(e.a) * EEL.mouth - b.x, e.y + Math.sin(e.a) * EEL.mouth - b.y) > 36) return;
    e.ball = b; e.prey = null; go('gulp'); e.bulge = 0; e.grabs++; e.jaw = 0.1; // хвать
    b.grip = { x: b.x, y: b.y, hide: true }; b.w = 0; b.pierce = 0; b.trail.length = 0;
    api.sfx('snap', api.pan(b.x)); api.shake(3);
  }
  // Уплывает насовсем, pts — очки игроку
  function rout(G, e, pts) {
    if (e.ball) spit(G, e);
    const [dx, dy] = Z.put(...e.den);
    if (!OUT[e.phase]) { e.x = dx; e.y = dy; e.body.length = 0; }
    if (!e.body.length) for (let i = 0; i < EEL.long; i++) e.body.push([dx, dy - i * 3]);
    Object.assign(e, { phase: 'flee', p: 0, out: 1, eyes: 0, jaw: 0.4, side: e.x < 360 ? -1 : 1, flash: 1, prey: null });
    G.score += pts; api.popup(e.x, pts, 1, [0.6, 1, 0.8], e.y); api.sfx('hiss', api.pan(e.x));
  }
  // По голове: первый удар — в другую дыру, последний — прочь, и после него остаётся бонус
  function strike(G, e, x, y) {
    api.sfx('slap', api.pan(x)); api.shake(5);
    for (let i = 0; i < 6; i++) api.goo(x, y, rnd.range(-160, 160), rnd.range(-200, 0), rnd.range(1.5, 3), [0.7, 0.75, 0.4]);
    if (++e.hits >= EEL.hits) { e.beaten = true; rout(G, e, 700); api.drop(null, x, y, 0); if (G.focus) AK.Focus.charge(G, { kind: 'rock' }); return; }
    if (e.ball) spit(G, e);
    e.phase = 'back'; e.p = 0; e.jaw = 0; G.score += 300; api.popup(x, 300, 1, [1, 0.85, 0.4], y); api.sfx('hiss', api.pan(x));
  }
  // Тело — плавная дуга от шеи к норе; точки через seg px, первая — у шеи
  function body(G, e, mx, my) {
    const [dx, dy] = e.base, gx = mx - dx, gy = my - dy, gl = Math.hypot(gx, gy) || 1; // из-за камня — к пролому, оттуда — к голове
    const L = Math.hypot(e.x - dx, e.y - dy) || 1, ox = (e.x - dx) / L, oy = (e.y - dy) / L, sw = 0.4 * Math.sin(G.geode.t * 2.1), px = lerp(ox, gx / gl, 0.7), py = lerp(oy, gy / gl, 0.7), cx = px - py * sw, cy = py + px * sw;
    const fx = Math.cos(e.a), fy = Math.sin(e.a), k = 0.42 * L, q = [[e.x, e.y], [e.x - fx * k, e.y - fy * k], [dx + cx * k, dy + cy * k], [dx, dy]], n = clamp(Math.ceil(L / EEL.seg), 1, EEL.long - 1);
    e.body.length = 0;
    for (let i = 0; i <= n; i++) {
      const u = i / n, w = 1 - u, a = w * w * w, b = 3 * w * w * u, c = 3 * w * u * u, d = u * u * u, o = Math.sin(G.geode.t * 5 - i * 0.55) * 4 * Math.sin(Math.PI * u) * Math.min(1, L / 90);
      e.body.push([a * q[0][0] + b * q[1][0] + c * q[2][0] + d * q[3][0] - oy * o, a * q[0][1] + b * q[1][1] + c * q[2][1] + d * q[3][1] + ox * o]);
    }
  }
  function spit(G, e) {
    const b = e.ball, v = api.speed(), a = e.phase === 'aim' ? e.a : clearest(G, e.x, e.y), c = Math.cos(a), s = Math.sin(a);
    e.ball = null; e.bulge = -1;
    if (!G.balls.includes(b)) return;
    b.grip = null; b.x = clamp(e.x + c * 78, G.L + b.r + 1, G.R - b.r - 1); b.y = Math.max(G.T + b.r + 1, e.y + s * 78);
    b.vx = c * v; b.vy = s * v; b.w = 0; b.trail.length = 0;
    api.sfx('eelSpit', api.pan(b.x)); for (let i = 0; i < 9; i++) api.goo(b.x, b.y, c * 160 + rnd.range(-70, 70), s * 160 + rnd.range(-70, 70), rnd.range(1.5, 3.2), col.water);
  }
  // Уплывает: голова ведёт, тело идёт следом
  function flee(G, e, dt) {
    const v = lerp(120, 330, smooth(clamp(e.p / 0.8, 0, 1))), want = e.p < 0.5 ? (e.side < 0 ? Math.PI - 0.5 : 0.5) : Math.PI / 2 - e.side * 0.35 * Math.sin(e.p * 3.4);
    e.a = bend(e.a, want, dt * 4.4); const a = e.a + 0.35 * Math.sin(e.p * 9);
    e.vx = Math.cos(a) * v; e.vy = Math.sin(a) * v;
    e.x = clamp(e.x + e.vx * dt, G.L + 20, G.R - 20); e.y += e.vy * dt; e.jaw += (0 - e.jaw) * dt * 3;
    const q = e.body; q[0] = [e.x, e.y];
    while (q.length < EEL.long) q.push([...q[q.length - 1]]);
    for (let i = 1; i < q.length; i++) { const dx = q[i][0] - q[i - 1][0], dy = q[i][1] - q[i - 1][1], l = Math.hypot(dx, dy) || 1, s = EEL.seg; if (l > s) q[i] = [q[i - 1][0] + dx / l * s, q[i - 1][1] + dy / l * s]; }
    if (!e.wet && e.y > G.surfAt(e.x)) { e.wet = true; if (AK.Water.on) AK.Water.splash(e.x, G.surfAt(e.x), 0.9, 18); api.sfx('splash', 0.6, api.pan(e.x)); }
    return q[q.length - 1][1] > G.H + 40 || e.p > 9;
  }
  // Где у неё что: морда, затылок, дальше — тело
  function parts(e) {
    const c = Math.cos(e.a), s = Math.sin(e.a), q = EEL.k, out = [[e.x + c * 38 * q, e.y + s * 38 * q, 20 * q, 1], [e.x + c * 12 * q, e.y + s * 12 * q, 19 * q, 1]], n = e.phase === 'flee' ? e.body.length - 4 : e.body.length - 2;
    for (let i = 1; i < n; i++) out.push([e.body[i][0], e.body[i][1], 14 * EEL.k, 0]);
    return out;
  }
  const solid = e => e.out > 0.3 && !!OUT[e.phase];
  // Мяч и мурена: true — задел
  function eelBall(G, e, b) {
    if (!solid(e) || b.grip || (e.phase === 'lunge' && !b.precise)) return false; // в броске её пасть и так летит на мяч
    for (const [x, y, r, head] of parts(e)) {
      const h = P.circleVsCircle(b.x, b.y, b.r, x, y, r);
      if (!h) continue;
      b.x += h.nx * h.pen; b.y += h.ny * h.pen;
      P.resolve(b, b.r, h.nx, h.ny, e.vx * 0.5, e.vy * 0.5, 0.97, 0.2, 0.4);
      b.precise = false; b.pierce = 0; e.flash = 1;
      api.sparks(h.px, h.py, 10, [0.9, 0.85, 0.6], 260, h.nx, h.ny, 1);
      if (head && e.phase !== 'flee') strike(G, e, x, y); else api.sfx('slap', api.pan(x));
      return true;
    }
    return false;
  }

  // ---------- Пемза ----------
  const raft = {
    can(G) {
      const g = G.geode, list = g.lobes.filter(b => !gone(g, b.l)).map(b => ({ b, ids: CELLS.filter(c => c.lobe === b.l && g.cells[c.i].alive).map(c => c.i) }))
        .filter(q => q.ids.length >= 3 && q.ids.length <= 11 && !q.ids.some(i => g.cells[i].kind === 'explosive'));
      const q = best(list, ({ b, ids }) => 1 - b.load + Z.center(g, b.l)[1] / 700 - (ids.includes(STAR) ? 0.8 : 0) - Math.abs(ids.length - 6) * 0.05);
      return q && { lobe: q.b.l, ids: q.ids };
    },
    start(G, e) { e.pale = 0; const [x] = Z.put(...Z.center(G.geode, e.lobe)); api.sfx('creak', api.pan(x)); },
    step(G, e, dt) {
      const g = G.geode;
      if (e.body) return e.body.over || (!e.body.afloat && e.body.soak > 1.2);
      e.pale = Math.min(1, e.t / 1.5);
      e.ids = e.ids.filter(i => g.cells[i].alive);
      if (!e.ids.length || (e.body = g.falls.find(b => b.cells.some(c => e.ids.includes(c.i))))) { if (e.body) this.off(G, e); return !e.body; } // оборвалась раньше срока
      if (rnd() < dt * 30) dust(g.cells[rnd.pick(e.ids)], 0.2);
      if (e.t > 1.3 && !e.creak) { e.creak = true; api.sfx('creak', api.pan(g.cells[e.ids[0]].x)); }
      if (e.t < 2.3) return false;
      g.lobes[e.lobe].gone = true;
      e.body = drop(G, e.ids, false, true);
      this.off(G, e);
      return false;
    },
    off(G, e) { e.body.pumice = true; e.body.float = 0; tell(G, AK.T('PUMICE'), AK.T('It floats: the ball bounces off, but it blocks the way')); },
  };
  // Плывёт (geode.js falling). Ракетка толкает её боком, медленно: она тяжёлая. У стенки — упирается. Сквозь неё ракетке не
  // пройти, даже рывком: b.side — с какой она стороны от ракетки; пока не решено (упала прямо на неё) — расходятся плавно
  const RAFT_V = 210;
  T.float = (G, b, dt) => {
    const p = G.paddle, shore = G.surfAt(b.x), wide = span(b), y0 = shore - b.r * 0.05 + (b.float < 0.6 ? 0 : 2.4 * Math.sin(b.float * 1.9));
    b.float += dt;
    b.vy += (90 * (y0 - b.y) - 7 * b.vy) * dt; b.y += b.vy * dt;
    const slope = (G.surfAt(clamp(b.x + 40, G.L, G.R)) - G.surfAt(clamp(b.x - 40, G.L, G.R))) / 80, lie = b.lie + slope * 0.7 + 0.045 * Math.sin(b.float * 1.3);
    b.w += (30 * (lie - b.a) - 5 * b.w) * dt; b.a += b.w * dt;
    const home = 18 * Math.sin(b.float * 0.45 + b.r); // чуть дрейфует
    b.vx += (home - b.vx) * (1 - Math.exp(-dt * 1.6));
    const reach = p.hw + p.r, d = b.x - p.x, side = b.side || (d < 0 ? -1 : 1), over = wide + reach - d * side;
    if (over <= 0) b.side = side;
    else { // ракетка упёрлась
      const lo = G.L + wide, hi = G.R - wide, x = clamp(b.x + side * Math.min(over, RAFT_V * dt), lo, hi), rest = over - Math.abs(x - b.x);
      b.x = x; if (p.vx * side > 0) { b.vx = Math.max(b.vx * side, Math.min(RAFT_V, p.vx * side * 0.6)) * side; p.vx = Math.min(p.vx * side, RAFT_V) * side; }
      if (rest > 0.01) p.x = clamp(p.x - side * (b.side ? rest : Math.min(rest, 700 * dt)), G.L + reach, G.R - reach);
      if (!(b.knock > b.float)) { b.knock = b.float + 0.5; if (Math.abs(p.vx) > 60) api.sfx('rock', api.pan(b.x), 0); }
    }
    b.x = clamp(b.x + b.vx * dt, G.L + wide, G.R - wide);
    if (b.float > FLOAT) { b.afloat = false; b.soak = 0.01; b.vy = 10; api.sfx('gurgle', api.pan(b.x)); }
    else if (b.float > FLOAT - 2.5 && rnd() < dt * 12) api.goo(b.x + rnd.range(-wide, wide), shore, 0, rnd.range(-70, -20), rnd.range(1.2, 2.4), col.water);
  };
  // Полуширина у воды
  const span = b => { const c = Math.cos(b.a), s = Math.sin(b.a); let w = 20; for (const q of b.cells) for (let i = 0; i < q.poly.length; i += 2) { const x = q.poly[i] - b.x0, y = q.poly[i + 1] - b.y0; if (Math.abs(x * s + y * c) < b.r * 0.6) w = Math.max(w, Math.abs(x * c - y * s)); } return w; };
  T.bounce = (G, f, b, h) => {
    f.vy += 60; f.w += clamp((h.px - f.x) / f.r, -1, 1) * 0.35; G.score += 10;
    api.sfx('rock', api.pan(h.px), 4); api.sparks(h.px, h.py, 5, [0.85, 0.82, 0.75], 200, h.nx, h.ny, 1);
    if (h.ny < -0.3 && G.focus && !G.focus.result) AK.Focus.charge(G, { kind: 'rock' });
  };

  // ---------- Чернила ----------
  const ink = {
    can(G) {
      const g = G.geode, c = best(CELLS.filter(c => plainCell(g, c) && c.y > 130 && (c.layer === 0 || near(g, c.i, j => dead(g, j)))), c => g.tricks.rnd() - Math.abs(c.y - 330) / 500);
      return c && { i: c.i };
    },
    start(G, e) { e.stain = 0; api.sfx('gurgle', api.pan(G.geode.cells[e.i].x)); },
    step(G, e, dt) {
      const g = G.geode, k = g.cells[e.i];
      if (!e.dark) {
        e.stain = Math.min(1, e.t / 2);
        if (rnd() < dt * 22 * e.stain) api.goo(k.x + rnd.range(-14, 14), k.y + rnd.range(-6, 14), rnd.range(-20, 20), rnd.range(-10, 40), rnd.range(2, 4), col.black);
        if (e.t > 2.2) { e.at = [k.x, k.y]; api.destroy(k, 0, 0, 300, true); this.burst(G, e); }
        return false;
      }
      e.dark += dt;
      g.ink = smooth(clamp(e.dark / 0.8, 0, 1)) * smooth(clamp((DARK - e.dark) / 1.8, 0, 1));
      return e.dark > DARK;
    },
    burst(G, e) {
      if (e.dark) return;
      const [x, y] = e.at || [G.geode.cells[e.i].x, G.geode.cells[e.i].y];
      e.dark = 0.001; e.at = [x, y];
      for (let i = 0; i < 26; i++) { const a = rnd.range(0, TAU), v = rnd.range(60, 330); api.goo(x, y, Math.cos(a) * v, Math.sin(a) * v - 60, rnd.range(2.5, 6), col.black); }
      api.sfx('inkBurst', api.pan(x)); api.wave(x, y, 300, true); api.shake(5);
      tell(G, AK.T('INK'), AK.T(Z.gem(G) || G.focus?.gem.lost ? 'Only light can be seen' : 'The pearl glows through the stone'));
    },
    broken(G, e, k) { if (k.pz.geo === e.i) { e.at = [k.x, k.y]; this.burst(G, e); } },
    fell(G, e, b) { if (!e.dark && b.cells.some(c => c.i === e.i)) this.burst(G, e); },
    stop(G) { G.geode.ink = 0; },
  };
  T.gloom = G => (G.geode ? 0.94 * G.geode.ink : 0);

  // ---------- Малёк ----------
  const HOVER = 48;
  const fry = {
    can(G) {
      const g = G.geode;
      if (g.tricks.fry) return null;
      const c = best(CELLS.filter(c => plainCell(g, c) && c.layer === 1 && near(g, c.i, j => dead(g, j)) < 4), c => g.tricks.rnd() + c.y / 900);
      return c && { i: c.i };
    },
    start(G, e) {
      const g = G.geode, k = g.cells[e.i];
      g.peel[e.i] = 1;
      g.tricks.fry = { mode: 'egg', i: e.i, x: k.x, y: k.y, vx: 0, vy: 0, t: 0, yaw: 0.5, glow: 0 };
      api.sfx('foal', api.pan(k.x));
      tell(G, AK.T('A FOAL'), AK.T('Free it, and it will save the ball once'));
    },
    step: (G, e) => e.t > 9 || !G.geode.tricks.fry,
  };
  function hatch(G, k) {
    const f = G.geode.tricks.fry;
    f.mode = 'guard'; f.t = 0; f.x = k.x; f.y = k.y; f.vx = 0; f.vy = -60;
    G.score += 250; api.popup(k.x, 250, 1, [1, 0.85, 0.45], k.y); api.sfx('pop', api.pan(k.x)); api.sfx('foal', api.pan(k.x));
    api.sparks(k.x, k.y, 14, [0.8, 0.95, 1], 220);
  }
  function swim(G, dt) {
    const g = G.geode, f = g.tricks.fry, p = G.paddle;
    if (!f) return;
    f.t += dt; f.glow = Math.min(1, f.glow + dt * 1.4);
    if (f.mode === 'egg') { const k = g.cells[f.i]; f.x = k.x; f.y = k.y; f.yaw += dt * 0.7; return; }
    if (f.mode === 'carry') {
      const b = f.ball;
      f.y -= lerp(150, 330, smooth(clamp(f.t / 0.5, 0, 1))) * dt; f.x = clamp(f.x + Math.sin(f.t * 5) * 24 * dt, G.L + 40, G.R - 40);
      if (b.grip) { b.grip.x = f.x; b.grip.y = f.y - 26; }
      if (!f.wet && f.y < G.surfAt(f.x)) { f.wet = true; if (AK.Water.on) AK.Water.splash(f.x, G.surfAt(f.x), 0.7, 20); }
      if (f.y > 690 && G.balls.includes(b)) return;
      if (b.grip) { // пузырь лопнул: мяч летит дальше вверх
        const a = -Math.PI / 2 + rnd.range(-0.4, 0.4), v = api.speed();
        b.grip = null; b.vx = Math.cos(a) * v; b.vy = Math.sin(a) * v; b.w = 0;
        if (G.focus) AK.Focus.charge(G, { kind: 'rock' });
        api.sfx('pop', api.pan(f.x)); api.sparks(f.x, f.y - 26, 14, [0.7, 0.95, 1], 220);
      }
      f.mode = 'home'; f.t = 0; f.ball = null; return;
    }
    let tx, ty;
    if (f.mode === 'home') { [tx, ty] = Z.put(...ART.statue); if (Math.hypot(tx - f.x, ty - f.y) < 40 || f.t > 6) { g.warm = 1; g.tricks.fry = null; return; } } // к маме
    else { f.side = f.side || (f.x < p.x ? -1 : 1); if (p.x + f.side * (p.hw + 70) < G.L + 26 || p.x + f.side * (p.hw + 70) > G.R - 26) f.side = -f.side; tx = p.x + f.side * (p.hw + 58); ty = p.y - HOVER + 7 * Math.sin(f.t * 1.7); }
    const w = f.mode === 'home' ? 2.2 : 3.4;
    f.vx += ((tx - f.x) * w * w - 2 * w * f.vx) * dt; f.vy += ((ty - f.y) * w * w - 2 * w * f.vy) * dt;
    const v = Math.hypot(f.vx, f.vy); if (v > 420) { f.vx *= 420 / v; f.vy *= 420 / v; }
    f.x += f.vx * dt; f.y += f.vy * dt;
    f.yaw = bend(f.yaw % TAU, Math.PI / 2 * (1 + clamp(f.vx / 90, -1, 1)), dt * 5);
  }
  // Мяч упал в море, а малёк рядом: ловит его и поднимает. true — спас
  T.rescue = (G, b) => {
    const f = G.geode.tricks.fry;
    if (f?.mode !== 'guard' || G.balls.some(q => q !== b && !q.dead) || G.geode.wake) return false;
    f.mode = 'carry'; f.t = 0; f.ball = b; f.x = clamp(b.x, G.L + 40, G.R - 40); f.y = G.H + 60; f.wet = false; f.yaw = Math.PI / 2;
    b.grip = { x: f.x, y: f.y }; b.trail.length = 0; b.vx = b.vy = 0;
    api.sfx('foal', api.pan(f.x));
    return true;
  };

  // ---------- Древняя вода ----------
  const FLOW = 6.5;
  const spring = {
    can(G) {
      const g = G.geode, c = best(CELLS.filter(c => plainCell(g, c) && c.y > 300 && !CELLS.some(q => g.cells[q.i].alive && q.y > c.y + 12 && Math.abs(q.x - c.x) < g.cells[q.i].rad + 6)), c => g.tricks.rnd() + near(g, c.i, j => dead(g, j)) * 0.3);
      return c && { i: c.i };
    },
    start(G, e) { e.flow = 0; e.age = 0; e.from = [CELLS[e.i].x, CELLS[e.i].y]; [e.x, e.y] = Z.put(...e.from); api.sfx('gurgle', api.pan(e.x)); },
    step(G, e, dt) {
      const g = G.geode, k = g.cells[e.i];
      [e.x, e.y] = Z.put(...e.from);
      if (!e.on) {
        if (rnd() < dt * 40 * clamp(e.t / 1.8, 0.2, 1)) api.goo(e.x + rnd.range(-12, 12), e.y + rnd.range(0, 16), rnd.range(-15, 15), rnd.range(0, 60), rnd.range(1.4, 3), col.water);
        if (e.t > 1.9) { api.destroy(k, 0, 200, 400, true); this.gush(G, e); }
        return false;
      }
      const s = g.tricks;
      if (e.age > FLOW) return !s.tide || s.tide.phase === 'calm'; // вылилась; дальше — дело моря (geode-sea.js)
      e.age += dt;
      const hold = G.balls.some(b => b.precise && !b.stuck) ? 0.5 : 0; // прицельный удар уже летит: струя не пропадёт у него на пути
      if (hold && e.age > FLOW - 1) e.age = Math.min(e.age, FLOW - 0.9);
      e.flow = smooth(clamp(e.age / 0.45, 0, 1)) * smooth(clamp((FLOW - e.age) / 0.8, 0, 1));
      e.low = Math.min(G.surfAt(e.x), e.y + 30 + e.age * 900);
      const land = e.low >= G.surfAt(e.x) - 1;
      if (land && !s.tide) s.tide = Sea.begin(G, e.x);
      if (land && AK.Water.on) { // вода бурлит, пена расходится, вглубь уносит пузыри
        AK.Water.push(e.x + rnd.range(-12, 12), e.low + 3, rnd.range(-2.4, 2) * e.flow, 20, 0.12 * e.flow);
        if (rnd() < dt * 9) AK.Water.splash(e.x + rnd.range(-20, 20), e.low, 0.35 * e.flow, 14);
        if (rnd() < dt * 26 * e.flow) AK.Deep.bubble(e.x + rnd.range(-30, 30), e.low + rnd.range(30, 110), rnd.range(1.2, 3.8));
      }
      if (rnd() < dt * 26 * e.flow) api.goo(e.x + rnd.range(-16, 16), lerp(e.y, e.low, rnd()), rnd.range(-60, 60), rnd.range(40, 260), rnd.range(1, 2.4), col.water);
      if (land) for (let n = rnd() < dt * 46 * e.flow ? 2 : 0; n > 0; n--) { const v = n > 1 ? 1 : -1; api.goo(e.x + v * rnd.range(8, 34), e.low - rnd.range(0, 10), v * rnd.range(20, 190), rnd.range(-230, -60), rnd.range(1, 2.6), col.water); }
      // пролом затягивает стеклом, по куску
      while (e.glass.length && e.age > 0.5 + (e.poured || 0) * 0.42) { e.poured = (e.poured || 0) + 1; revive(G, e.glass.shift(), 'slag'); api.sfx('steam', api.pan(e.x)); }
      if (e.age > FLOW) { e.flow = 0; s.tide ||= Sea.begin(G, e.x); Sea.wake(G, s.tide); tell(G, AK.T('THE SEA WAKES'), AK.T('A geyser strikes where your paddle is: lead it under the stone')); }
      return false;
    },
    gush(G, e) {
      if (e.on) return;
      const g = G.geode;
      e.on = true; e.low = e.y;
      api.sfx('gush', api.pan(e.x)); api.shake(5); api.wave(e.x, e.y, 170, true);
      for (const l of g.spill) if (l.pour > 0) { l.pour = Math.min(l.pour, 0.15); for (let i = 0; i < 5; i++) api.puff(l.x + rnd.range(-16, 16), l.y + rnd.range(-10, 20), [0.7, 0.75, 0.8], rnd.range(18, 34), 1, 2); }
      for (const i of HOT) { const k = g.cells[i]; if (k.alive && k.kind === 'explosive' && !G.explQ.some(q => q.k === k)) { k.kind = 'agate'; k.hp = k.maxHp = 2; k.melt = 0; for (let n = 0; n < 4; n++) api.puff(k.x + rnd.range(-12, 12), k.y - 6, [0.7, 0.75, 0.8], rnd.range(16, 28), 1, 2); } } // карманы остыли
      const holes = CELLS.filter(c => c.i !== e.i && c.layer < 2 && dead(g, c.i) && near(g, c.i, j => holds(g.cells[j])) >= 2).sort((a, b) => Math.hypot(a.x - e.from[0], a.y - e.from[1]) - Math.hypot(b.x - e.from[0], b.y - e.from[1]));
      e.glass = holes.slice(0, 5).map(c => c.i);
      tell(G, AK.T('ANCIENT WATER'), AK.T('It puts out the lava, seals the gap with black glass and wakes the sea'));
    },
    broken(G, e, k) { if (!e.on && k.pz.geo === e.i) this.gush(G, e); },
    fell(G, e, b) { if (!e.on && b.cells.some(c => c.i === e.i)) { const [x, y] = e.from; const c = best(CELLS.filter(c => holds(G.geode.cells[c.i])), c => -Math.hypot(c.x - x, c.y - y)); if (c) e.from = [c.x, c.y + 14]; this.gush(G, e); } },
    bend(G, e, b) {
      const q = G.geode.tricks.tide;
      if (q && Sea.up(q)) return Sea.bend(G, q, b);
      if (e.flow < 0.1 || Math.abs(b.x - e.x) > 28 || b.y < e.y || b.y > e.low) return 0;
      const a = Math.atan2(b.vy, b.vx); // струя заворачивает вниз
      return Math.atan2(Math.sin(Math.PI / 2 - a), Math.cos(Math.PI / 2 - a)) * 9 * e.flow;
    },
    // через сколько px путь войдёт в струю
    reach(G, e, x, y, dx, dy, step) { const q = G.geode.tricks.tide; if (q && Sea.up(q)) return Sea.reach(G, q, x, y, dx, dy, step); for (let s = step; s < 1000; s += step) { const u = x + dx * s, v = y + dy * s; if (Math.abs(u - e.x) <= 28 && v >= e.y && v <= e.low) return s; } return Infinity; },
  };

  // ---------- Магнитная руда ----------
  const PULL = 235, PULLS = 30;
  const ore = {
    can(G) {
      const g = G.geode, c = best(CELLS.filter(c => plainCell(g, c) && c.y > 190), c => g.tricks.rnd() + (c.layer ? 0.3 : 0) + near(g, c.i, j => dead(g, j)) * 0.15 - Math.abs(c.x - ART.cx) / 700);
      return c && { i: c.i };
    },
    start(G, e) {
      const g = G.geode, k = g.cells[e.i];
      e.pull = 0; e.show = 0; g.peel[e.i] = 1; k.ore = true; k.hp = k.maxHp = 3; k.cracks.length = 0;
      e.x = k.x; e.y = k.y;
      api.sfx('hum', api.pan(k.x));
      tell(G, AK.T('LODESTONE'), AK.T('It bends the path of the ball. Knock it out'));
    },
    step(G, e, dt) {
      const k = G.geode.cells[e.i];
      e.show = Math.min(1, e.show + dt * 1.6);
      if (!k.alive || !k.ore) return true;
      e.x = k.x; e.y = k.y;
      const last = e.t > PULLS && !G.balls.some(b => b.precise && !b.stuck);
      e.pull = clamp(e.pull + (last ? -dt * 1.5 : e.t > 1.4 ? dt * 0.8 : 0), 0, 1);
      if ((e.hum = (e.hum || 0) - dt) < 0 && e.pull > 0.4) { e.hum = 3.4; api.sfx('hum', api.pan(k.x)); }
      if (!last || e.pull > 0) return false;
      k.ore = false; k.hp = Math.min(k.hp, 2); k.maxHp = 2; // выдохлась
      return true;
    },
    broken(G, e, k) { if (k.pz.geo !== e.i) return; k.ore = false; G.score += 300; api.popup(k.x, 300, 1, [0.6, 0.8, 1], k.y); api.sfx('hum', api.pan(k.x)); api.sparks(k.x, k.y, 24, [0.6, 0.75, 1], 380); },
    // Тянет, только пока мяч приближается: иначе он кружил бы вокруг
    bend(G, e, b) {
      const dx = e.x - b.x, dy = e.y - b.y, d = Math.hypot(dx, dy), v = Math.hypot(b.vx, b.vy) || 1;
      if (e.pull < 0.05 || d > PULL || d < 26 || dx * b.vx + dy * b.vy <= 0) return 0;
      const s = (b.vx * dy - b.vy * dx) / (v * d); // синус угла до руды
      return clamp(s * 2.4, -1, 1) * 3.6 * e.pull * (1 - (d / PULL) ** 2);
    },
    reach(G, e, x, y, dx, dy, step) { const rx = e.x - x, ry = e.y - y, m = rx * dx + ry * dy, q = m * m - (rx * rx + ry * ry - PULL * PULL); if (q <= 0) return Infinity; const s = m - Math.sqrt(q); return s > 0 ? s + step / 2 : Infinity; }, // чуть внутрь: на самой границе она ещё не тянет
  };

  // ---------- Обрыв ----------
  const fall = {
    can: G => (G.geode.sway ? null : {}),
    start(G, e) { const g = G.geode; g.hush = true; e.snap = 0; api.sfx('lull', 2.9); },
    step(G, e, dt) {
      const g = G.geode, top = CELLS.filter(c => c.root > 0 && g.cells[c.i].alive);
      const crack = (x, n) => { api.sfx('rootSnap', api.pan(x)); api.shake(4 + n * 2); for (let i = 0; i < 16; i++) api.crumb(x + rnd.range(-50, 50), 78 + rnd.range(0, 30), [0.34, 0.24, 0.17]); g.torn = n; };
      if (e.t > 0.9 && rnd() < dt * 26 && e.snap < 3) { const c = top.length ? rnd.pick(top) : null; if (c) dust(g.cells[c.i], 0.25); }
      if (e.t > 1 && !e.creak) { e.creak = true; api.sfx('creak', 0); }
      if (e.snap === 0 && e.t > 1.7) { e.snap = 1; crack(290, 1); }
      if (e.snap === 1 && e.t > 2.25) { e.snap = 2; crack(430, 2); }
      if (e.snap === 2 && e.t > 2.6) { // полетела — и повисла
        e.snap = 3; crack(360, 3); Z.hang(G);
        api.sfx('rockFall', 0, 1); api.shake(9);
      }
      if (e.snap === 3 && e.t > 3.05) { e.snap = 4; g.hush = false; api.shake(12); api.sfx('creak', 0); api.sfx('jolt'); for (const c of CELLS) if (g.cells[c.i].alive && rnd() < 0.3) dust(g.cells[c.i], 0.35); tell(G, AK.T('THE ROOTS SNAP'), AK.T('The boulder hangs lower and swings')); }
      return e.t > 6;
    },
    stop(G) { G.geode.hush = false; },
  };

  // ---------- Кристаллы растут ----------
  const ICE = { most: 9, each: 1.15, grow: 1.7 };
  const ice = {
    can(G) {
      const g = G.geode, holes = CELLS.filter(c => c.layer === 2 && dead(g, c.i));
      if (holes.length < 3) return null;
      const c = best(holes, c => near(g, c.i, j => holds(g.cells[j])) * 0.5 - Math.hypot(c.x - ART.statue[0], c.y - ART.statue[1]) / 90 + g.tricks.rnd() * 0.5);
      return { seed: c.i, n: 0, next: 1.6 };
    },
    start(G, e) { api.sfx('iceGrow', 0); G.geode.warm = 1; },
    step(G, e) {
      const g = G.geode;
      if (e.t < 1.5) return false;
      if (!e.n) { revive(G, e.seed, 'ice'); e.n = 1; tell(G, AK.T('THE CRYSTALS GROW BACK'), AK.T('Break the brightest one to stop it')); }
      if (e.stopped) return e.t > e.stopped + 1;
      if (e.n >= ICE.most) return e.t > e.next + 2; // выросли все
      if (e.t > e.next) {
        e.next = e.t + ICE.each;
        const old = i => g.cells[i].alive && g.cells[i].ice > 0.7;
        const c = best(CELLS.filter(c => c.layer === 2 && dead(g, c.i) && !(g.cells[c.i].cold > g.t) && near(g, c.i, old)), c => near(g, c.i, old) + g.tricks.rnd() - Math.hypot(c.x - CELLS[e.seed].x, c.y - CELLS[e.seed].y) / 200);
        if (c) { revive(G, c.i, 'ice'); e.n++; api.sfx('iceGrow', api.pan(g.cells[c.i].x), e.n); }
      }
      return e.t > 26;
    },
    broken(G, e, k) { if (k.pz.geo === e.seed && !e.stopped) { e.stopped = e.t; G.score += 300; api.popup(k.x, 300, 1, [0.85, 0.9, 1], k.y); api.sfx('quartzBreak', api.pan(k.x), 4); } },
  };
  // На месте выбитого куска i нарастает новое: what — ice (кристалл) или slag (стекло); бьётся с одного удара
  function revive(G, i, what) {
    const g = G.geode, k = g.cells[i];
    if (k.alive) return;
    Object.assign(k, { alive: true, hp: 1, maxHp: 1, flash: 0, melt: 0, reborn: true, again: false, ghost: true, food: false, ice: 0, slag: 0, ore: false, [what]: 0.01 });
    k.cracks.length = 0; Z.place(k); g.dirty = true;
  }
  function harden(G, dt) {
    const g = G.geode;
    for (const k of g.cells) {
      const f = k.ice ? 'ice' : k.slag ? 'slag' : null;
      if (!f || !k.alive) continue;
      k[f] = Math.min(1, k[f] + dt / ICE.grow);
      if (k.ghost && k[f] > 0.55 && !G.balls.some(b => !b.stuck && P.circleVsPoly(b.x, b.y, b.r + 3, k.world, k.orient))) { k.ghost = false; if (G.focus) G.focus.gridDirty = true; }
    }
  }

  const KIND = T.KIND = { eel, raft, ink, fry, spring, ore, fall, ice };

  // ---------- Порядок ----------
  T.start = (G, was) => {
    const s = G.geode.tricks = { rnd: U.rng(U.seedFrom(G.seed, 'geode' + ((T.runs = (T.runs || 0) + 1) % 997))), spare: POOL.slice(), tide: null, n: 0, fell: false, iced: false, now: null, quiet: 0, fry: null, later: null, done: [] };
    for (let i = s.spare.length - 1; i > 0; i--) { const j = Math.floor(s.rnd() * (i + 1)); [s.spare[i], s.spare[j]] = [s.spare[j], s.spare[i]]; }
    if (T.first) { s.spare = [T.first, ...s.spare.filter(k => k !== T.first)].filter(k => POOL.includes(k)); s.quiet = QUIET - 8; s.soon = T.first; }
    if (!was) return;
    s.done = (Array.isArray(was.done) ? was.done : []).filter(k => KIND[k]);
    s.spare = s.spare.filter(k => !s.done.includes(k)); s.n = s.done.filter(k => POOL.includes(k)).length;
    s.fell = !!G.geode.sway; s.iced = s.done.includes('ice');
    if (s.fell) G.geode.torn = 3;
    if (was.fry) s.fry = { mode: 'guard', x: G.paddle ? G.paddle.x + 90 : 460, y: 850, vx: 0, vy: 0, t: 0, yaw: Math.PI / 2, glow: 1 };
  };
  T.save = G => { const s = G.geode.tricks; return { done: s.done.slice(), fry: s.fry?.mode === 'guard' ? 1 : 0 }; };
  function begin(G, kind, o) {
    const s = G.geode.tricks;
    s.now = { ...o, kind, t: 0 }; s.done.push(kind); s.soon = null;
    if (kind === 'fall') s.fell = true; else if (kind === 'ice') s.iced = true; else { s.n++; s.spare = s.spare.filter(k => k !== kind); }
    KIND[kind].start(G, s.now);
  }
  // Начать сюрприз kind сейчас же; false — негде
  T.play = (G, kind) => { if (G.geode.tricks.now) end(G); const o = KIND[kind].can(G); if (o) begin(G, kind, o); return !!o; };
  function end(G) {
    const s = G.geode.tricks, e = s.now;
    s.now = null; s.quiet = 0;
    KIND[e.kind].stop?.(G, e);
    if (e.ball) spit(G, e);
    if (s.later != null) { wound(G, s.later); s.later = null; }
    if (!G.demo && !G.geode.wake) AK.UI.geode?.(G);
  }
  // Пора ли, и что именно
  function next(G) {
    const s = G.geode.tricks, done = Z.done(G);
    if (s.soon) { if (s.quiet > QUIET && T.play(G, s.soon)) return; if (s.quiet > SLOW) s.soon = null; return; }
    const due = !s.fell && done >= (s.n < 3 ? LATE : BREAK) ? 'fall' : s.fell && !s.iced && done >= GROW ? 'ice' : null;
    const rush = due === 'fall' ? done >= LATE : due === 'ice' ? done >= GROW + 0.1 : done >= 0.45;
    if (s.quiet < (rush ? RUSH : QUIET)) return;
    if (due) { if (T.play(G, due)) return; }
    if (s.n < 3) { if (done >= GATE[s.n] || s.quiet > SLOW) for (const k of s.spare) if (T.play(G, k)) return; }
    else if (s.quiet > SLOW && done > BREAK * 0.6) { if (!s.fell) T.play(G, 'fall'); else if (!s.iced) T.play(G, 'ice'); }
  }
  T.step = (G, dt) => {
    const g = G.geode, s = g.tricks;
    if (G.demo) return;
    swim(G, dt);
    harden(G, dt);
    if (s.tide && Sea.step(G, s.tide, dt)) s.tide = null;
    if (g.wake) { g.ink = Math.max(0, g.ink - dt); return; }
    if (s.now) {
      s.now.t += dt;
      for (const e of G.explQ) if (e.k?.pz?.geo != null) e.t = Math.max(e.t, 0.3); // карман дождётся своей очереди: тлеет, а время из-за него не замедляется (game.js waits)
      if (KIND[s.now.kind].step(G, s.now, dt)) end(G);
      return;
    }
    if (g.spill.some(l => l.pour > 0) || G.explQ.length) { s.quiet = 0; return; }
    if (G.state !== 'play' || !live(G).length) return;
    s.quiet += dt;
    s.calm = g.falls.length || g.lobes.some(b => b.creak > 0) ? 0 : (s.calm || 0) + dt;
    if (s.calm > 1.5 && s.quiet >= RUSH) next(G);
  };

  // ---------- Что зовёт geode.js ----------
  T.hurt = (G, k) => { const e = G.geode.tricks.now; if (k.ore && e) { api.sfx('hum', api.pan(k.x)); api.sparks(k.x, k.y, 12, [0.6, 0.75, 1], 300); } };
  // Разбит кусок; true — это было то, что наросло
  T.broken = (G, k) => {
    const g = G.geode, s = g.tricks, grown = k.ice || k.slag;
    if (grown) {
      if (k.ice) { k.cold = g.t + 5; api.sfx('iceBreak', api.pan(k.x), k.note); for (let n = 0; n < 5; n++) { const a = rnd.range(0, TAU); g.crumbs.push(spark(k.x + Math.cos(a) * 10, k.y + Math.sin(a) * 10, Math.cos(a), Math.sin(a))); } }
      else api.sfx('slagBreak', api.pan(k.x));
      if (k.slag) for (const d of G.debris) if (d.k === k && !d.age) d.glassy = true;
    }
    if (s.fry?.mode === 'egg' && s.fry.i === k.pz.geo) hatch(G, k);
    if (s.now) KIND[s.now.kind].broken?.(G, s.now, k);
    if (!grown) return false;
    k.ice = k.slag = 0; g.dirty = true;
    return true;
  };
  T.fell = (G, b) => {
    const s = G.geode.tricks;
    if (s.fry?.mode === 'egg' && b.cells.some(c => c.i === s.fry.i)) hatch(G, G.geode.cells[s.fry.i]);
    for (const c of b.cells) c.k.ore = false;
    if (s.now) KIND[s.now.kind].fell?.(G, s.now, b);
  };
  // Доля упала вместе с карманом лавы, а сюрприз ещё идёт: потечёт потом
  T.wait = (G, hot) => { const s = G.geode.tricks; if (!s.now) return false; s.later = hot; return true; };
  T.wake = G => {
    const g = G.geode, s = g.tricks;
    if (s.now) { s.later = null; const e = s.now; s.now = null; KIND[e.kind].stop?.(G, e); if (e.ball) spit(G, e); if (e.kind === 'spring') e.flow = 0; }
    if (s.tide) s.tide.phase = 'calm';
    g.hush = false;
    if (s.fry) s.fry.mode = s.fry.mode === 'egg' ? 'guard' : s.fry.mode === 'carry' ? 'carry' : 'home';
    for (const b of g.falls) if (b.afloat) { b.afloat = false; b.soak = 0.01; }
    for (const k of g.cells) if (k.alive && (k.ice || k.slag) && k.kind !== 'quartz') api.destroy(k, (k.x - 360) * 2, 0, 400, true);
  };

  // ---------- Мяч ----------
  T.ball = (G, b) => { const e = G.geode.tricks.now; return e?.kind === 'eel' && eelBall(G, e, b); };
  // Гнётся ли сейчас путь мяча: руда тянет, вода сносит
  T.bends = G => { const e = G.geode.tricks.now; return !!e && !!KIND[e.kind].bend && (e.pull > 0.05 || e.flow > 0.1 || (e.kind === 'spring' && !!G.geode.tricks.tide && Sea.up(G.geode.tricks.tide))); };
  // Повернуть скорость b за h с; true — повернул
  T.turn = (G, b, h) => {
    const e = G.geode.tricks.now, w = KIND[e.kind].bend(G, e, b) * h;
    if (!w) return false;
    const c = Math.cos(w), s = Math.sin(w), { vx, vy } = b;
    b.vx = vx * c - vy * s; b.vy = vx * s + vy * c;
    return true;
  };
  T.reach = (G, x, y, dx, dy, step) => { const e = G.geode.tricks.now; return KIND[e.kind].reach(G, e, x, y, dx, dy, step); };
  // Луч прицела и мурена: через сколько px он её заденет
  T.meet = (G, x, y, r, dx, dy) => {
    const e = G.geode.tricks.now;
    if (e?.kind !== 'eel' || !solid(e)) return Infinity;
    let d = Infinity;
    for (const [px, py, q] of parts(e)) { const ax = px - x, ay = py - y, m = ax * dx + ay * dy, o = ax * dy - ay * dx, R = r + q; if (m > 0 && Math.abs(o) < R) d = Math.min(d, Math.max(0, m - Math.sqrt(R * R - o * o))); }
    return d;
  };
  // Движется ли что-то, во что целятся: луч надо считать заново
  T.lively = G => { const s = G.geode.tricks; return !!s.now && (s.now.kind === 'eel' || T.bends(G)); };
})(window.AK);
