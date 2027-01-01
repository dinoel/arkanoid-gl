'use strict';
// Пушки под вещами на цепях («Крушение»; где стоят — fleet.js, вид — fleet-draw.js). Тот же разговор, что у зеркального шара
// (disco-volley.js): луч прицела ползёт по воде к ракетке (AIM), замирает (LOCK), и туда по дуге летит заряд (FLY).
//   попал в середину ракетки — она отбивает его назад, и пушка взрывается вместе с соседними кирпичами и подвесами;
//   попал в край — ракетку надкололо, какое-то время она короче;
//   мимо — взрыв под водой.
// Стреляет за раз одна пушка (у лайнера — две подряд), и только та, что видна. Мяч ломает пушку за два удара, заряд на лету — с одного.
(function (AK) {
  const { U } = AK, { clamp, lerp, TAU } = U;
  const AIM = 1.45, LOCK = 0.45, FLY = 0.95, BACK = 0.55, NEXT = 0.85;    // с; NEXT — через сколько вторая
  const FIRST = 5, EDGE = 0.76, CHASE = 3.6, CHIPPED = 6, DEEP = 70;      // первый выстрел — через столько после того, как корабль пошёл; куда ползёт луч, если стоять; как быстро; сколько с ракетка короче; на сколько px ниже верхней стенки пушка уже видна
  const A = AK.Guns = { AIM, LOCK, FLY, BACK, CHIPPED, FIRST };
  const half = p => p.hw + p.r, rand = (a, b) => a + (b - a) * Math.random();

  A.fresh = () => ({ next: FIRST, shots: [], plate: 0, told: {} });
  A.fate = (G, x) => AK.Disco.Volley.fate(G, x);
  const ready = (G, k) => k.gun && k.alive && !(k.pod && k.pod.mode !== 'hang') && k.y > G.T + DEEP && k.y < G.paddle.y - 190;
  A.armed = G => G.bricks.filter(k => ready(G, k));

  // Где заряд: туда — дугой и всё быстрее, обратно — наоборот. u — 0…1
  A.path = (s, u) => [lerp(s.x0, s.x, u) + 34 * s.side * Math.sin(Math.PI * u), lerp(s.y0, s.y1, u * (0.5 + 0.5 * u)) - 30 * Math.sin(Math.PI * u) * (1 - u)];
  A.home = (s, u) => { const k = s.k, x = k.alive ? k.x : s.kx, y = k.alive ? k.y : s.ky; if (k.alive) { s.kx = k.x; s.ky = k.y; } return [lerp(s.x, x, u) - 30 * s.side * Math.sin(Math.PI * u), lerp(s.y1, y, 1 - (1 - u) * (1 - u))]; };
  A.at = s => (s.back > 0 ? A.home(s, clamp(s.back, 0, 1)) : s.gone ? A.path(s, clamp((s.t - AIM - LOCK) / FLY, 0, 1)) : [s.k.x, s.k.y]);

  function begin(G, K, api) {
    const g = G.mine.guns, list = A.armed(G), n = Math.min(list.length, K.salvo || 1);
    if (!n) { g.next = 1; return; }
    for (let i = 0; i < n; i++) {
      const k = list.splice(Math.floor(Math.random() * list.length), 1)[0];
      g.side = -(g.side || (Math.random() < 0.5 ? 1 : -1));
      g.shots.push({ k, kx: k.x, ky: k.y, side: g.side, t: -i * NEXT, x: 0, x0: 0, y0: 0, y1: 0, on: false, still: false, gone: false, back: 0, over: false });
    }
    g.next = K.rest * rand(0.85, 1.15) * AK.Flow.ease(G, 0.85, 1.25);
    if (!g.told.aim) { g.told.aim = 1; api.say(AK.T('IT SHOOTS BACK'), AK.T('Catch the charge with the middle of the paddle, and it flies back')); }
  }
  function shot(G, s, dt, api) {
    const p = G.paddle, k = s.k;
    s.t += dt;
    if (s.over || s.t < 0) return;
    if (s.back) { s.back += dt / BACK; if (s.back >= 1) burst(G, s, api); return; }
    if (!s.gone && (!k.alive || (k.pod && k.pod.mode !== 'hang'))) { s.over = true; return; }        // сбили раньше, чем выстрелила
    if (!s.on) { s.on = true; s.x = clamp(p.x + s.side * 230, G.L + 30, G.R - 30); api.sfx('sight', api.pan(k.x), 0); }
    if (s.t < AIM) { // стоишь — придёт под самый край. К стенке не жмётся: и там его можно взять серединой
      const w = half(p); s.x += (clamp(p.x + s.side * EDGE * w, G.L + 0.7 * w, G.R - 0.7 * w) - s.x) * (1 - Math.exp(-dt * CHASE)); return;
    }
    if (!s.still) { s.still = true; api.sfx('sight', api.pan(s.x), 1); }
    if (s.t < AIM + LOCK) return;
    if (!s.gone) {
      s.gone = true; s.x0 = k.x; s.y0 = k.y; s.y1 = p.y - p.r; k.flash = 0.8;
      api.sparks(k.x, k.y + k.circle, 12, [1, 0.7, 0.35], 320); api.sfx('fling', api.pan(k.x), 1);
    }
    const [x, y] = A.at(s);
    for (const b of G.balls) if (!b.stuck && !b.grip && Math.hypot(b.x - x, b.y - y) < b.r + 11) { s.over = true; api.pop(x, y); return; }
    if (s.t < AIM + LOCK + FLY) return;
    const how = A.fate(G, s.x); s.y1 = p.y - p.r;
    if (how === 'back') { s.back = 1e-6; s.x0 = s.x; api.parried(s.x, s.y1); return; }
    s.over = true;
    if (how === 'chip' && G.state === 'play') api.chop(s.x, CHIPPED, G.mine.guns); else api.fizzle(s.x);
  }
  function burst(G, s, api) {
    const k = s.k, [x, y] = A.home(s, 1);
    s.over = true;
    api.blowGun(x, y, k.alive ? k : null);
  }
  A.step = (G, dt, api) => {
    const m = G.mine, g = m.guns, K = AK.Fleet.KINDS[m.name], live = m.phase === 'ship' && G.state === 'play';
    g.plate += ((g.shots.length ? 1 : 0) - g.plate) * (1 - Math.exp(-dt * 7));
    for (const s of g.shots) shot(G, s, dt, api);
    if (g.shots.some(s => s.over)) g.shots = g.shots.filter(s => !s.over);
    if (m.phase !== 'ship' && g.shots.some(s => !s.gone)) g.shots = g.shots.filter(s => s.gone);
    if (!live || g.shots.length || G.demo || !G.balls.some(b => !b.stuck)) return;
    if ((g.next -= dt) <= 0) begin(G, K, api);
  };
})(window.AK);
