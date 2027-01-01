'use strict';
// Прожекторы вокруг поля и темнота. Пять видов, по одному на два моря: латунный корабельный, маячный, военный сигнальный,
// глубоководный, сценический; краски у каждого моря свои. Мяч лампам не мешает, но они его чувствуют: заденет — прожектор
// кивнёт и вспыхнет.
// В дальних морях свет гаснет (seas.js — dark). Там кирпич видно, только пока на него что-то светит: мяч, взрыв, лава,
// лампа. Темнота бывает двух видов:
//   city — «Затонувший город»: прожекторы погасли, и мяч зажигает тот, которого коснулся; погорит — и потухнет опять;
//   glow — «Ночной океан»: от мяча прожектор просыпается ненадолго; зато камень помнит свет: где пролетел мяч, кирпичи ещё несколько секунд светятся.
// Здесь — где лампы стоят, как качаются и горят; под музыку их ведёт lightshow.js, рисует lamps-draw.js.
(function (AK) {
  const { U } = AK;
  const { TAU, clamp, lerp } = U;
  const W = 720, L = 13, RX = 707, T = 72;

  // ---------- Виды и краски ----------
  // Любая лампа — прежде всего луч: он и играет музыку (lightshow.js). art — картинка с кадрами поворота (tools/spots),
  // half — полуугол луча, e — яркость, src — радиус источника, flood — яркость в темноте: там зажжённый прожектор заливает
  // светом полполя, а не бьёт узким лучом
  const FLOOD = 1.25, SOFT = 0.6, GI = 1.5;
  const KINDS = {
    brass: { art: 'art/spot-brass.webp', half: 0.4, e: 76, src: 4 },
    beacon: { art: 'art/spot-beacon.webp', half: 0.38, e: 78, src: 4 },
    signal: { art: 'art/spot-signal.webp', half: 0.37, e: 80, src: 4 },
    deep: { art: 'art/spot-deep.webp', half: 0.38, e: 78, src: 4 },
    stage: { art: 'art/spot-stage.webp', half: 0.38, e: 78, src: 4, flood: 30 },
  };
  // Три цвета на море: ими лампы горят, пока молчит музыка; она красит лучи во все цвета нот. Первый — главный
  const SEAS = [
    ['brass', [1, 0.42, 0.24], [1, 0.72, 0.3], [1, 0.3, 0.5]],          // Угольное мелководье
    ['brass', [0.3, 1, 0.55], [1, 0.62, 0.26], [0.22, 0.72, 1]],      // Гавань призраков
    ['beacon', [0.62, 0.78, 1], [0.6, 0.4, 1], [0.25, 0.9, 0.95]],       // Лунная лагуна
    ['beacon', [1, 0.68, 0.3], [0.35, 0.75, 1], [0.85, 0.92, 1]],      // Ветреный пролив
    ['signal', [1, 0.34, 0.1], [1, 0.62, 0.16], [1, 0.16, 0.26]],      // Лавовый берег
    ['signal', [1, 0.84, 0.56], [1, 0.42, 0.18], [0.25, 0.85, 0.9]],    // Железный риф
    ['deep', [1, 0.72, 0.28], [0.28, 0.95, 0.6], [1, 0.45, 0.35]],    // Заводная глубина
    ['deep', [1, 0.26, 0.2], [1, 0.86, 0.66], [0.3, 0.5, 1]],        // Пушечный залив
    ['stage', [0.16, 0.95, 0.78], [0.62, 1, 0.36], [0.4, 0.55, 1]],   // Затонувший город
    ['stage', [0.2, 0.5, 1], [0.66, 0.34, 1], [0.12, 0.95, 0.9]],       // Ночной океан
  ];
  const SHIPS = ['signal', [0.55, 0.85, 1], [0.25, 0.6, 1], [0.7, 1, 0.9]], MENU = SEAS[0];

  const Lamps = AK.Lamps = { KINDS, SEAS, FLOOD, SOFT, GI };
  // В головоломке лампа — по её сюжету, а краски — от её кирпичей
  const PUZZLES = {
    lighthouse: 'beacon', mirrors: 'beacon', bells: 'beacon', tailwind: 'beacon', express: 'beacon', safe: 'signal', fuse: 'signal', battery: 'signal', foundry: 'signal',
    twins: 'stage', eclipse: 'stage', wormholes: 'stage', dipper: 'stage', clocktower: 'stage', kraken: 'deep', echo: 'deep', locks: 'deep', printers: 'deep',
  };
  const vivid = c => { const m = Math.max(...c, 0.01), n = Math.min(...c); return c.map(v => 0.18 + 0.82 * (v - 0.7 * n) / (m - 0.7 * n)); };
  const own = lv => { const a = vivid(lv.c1), b = vivid(lv.c2); return [PUZZLES[lv.puzzle.focus?.id] || 'brass', a, b, [(a[0] + 1) / 2, (a[1] + 0.8) / 2, (a[2] + 0.55) / 2]]; };
  Lamps.style = G => (G.sea ? SEAS[G.sea.sea - 1] : G.mine ? SHIPS : G.lv?.puzzle ? own(G.lv) : MENU);

  // ---------- Где стоят ----------
  // По четыре на боковых стенах и две сверху. Место, где лампу закрыл бы неподвижный кирпич, не годится: ищем рядом, а не нашлось —
  // лампы нет (от вентилятора и других круглых машин — подальше, они лампу заслоняют)
  const ROWS = [172, 372, 572, 757], TOPS = [0.29, 0.71], TRY = [0, 34, -34, 68, -68, 100, -100], FAR = [134, -134, 168, -168], LOW = 800;
  Lamps.make = (G, seed) => {
    const rng = U.rng(seed ^ 0x1a3b5c7d), [kind, ...pal] = Lamps.style(G), K = KINDS[kind], list = [];
    const taken = (x, y) => G.bricks.some(k => k.alive && !k.motion && Math.hypot(k.x - x, k.y - y) < k.rad + (k.gear && k.circle ? 46 : 6) && (k.circle || AK.P.circleVsPoly(x, y, 7, k.world, k.orient)));
    const add = (x, y, side, row) => {
      const at = (side ? TRY : [...TRY, ...FAR]).map(d => (side ? [x, y + d] : [x + d, y])).find(([a, b]) => b < LOW && !taken(a + side * REST, side ? b : b + REST));
      if (!at) return;
      const [px, py] = at;
      list.push({
        kind, side, row, x: px, y: py, seed: rng.range(0, 100), col: pal[list.length % 3], pal,
        ang: side ? (side > 0 ? 0 : Math.PI) + side * rng.range(0.05, 0.4) : Math.PI / 2 + (px < W / 2 ? -1 : 1) * rng.range(0.05, 0.25), // куда смотрит в покое: чуть вниз и к середине
        half: K.half, amp: rng.range(0.04, 0.08), fr: rng.range(0.25, 0.4), ph: rng.range(0, TAU),
        sw: 0, sv: 0, flare: 0, on: 1, burn: 0, touch: false, a: 0, c: pal[0], e: 1, open: 0.6, far: 230, hx: 0, hy: 0, bx: 0, by: 0,
      });
    };
    ROWS.forEach((y, row) => { add(L, y + rng.range(-10, 10), 1, row); add(RX, y + rng.range(-10, 10), -1, row); });
    for (const u of TOPS) add(L + (RX - L) * u + rng.range(-12, 12), T - 8, 0, -1);
    for (const q of list) { q.a = q.ang; place(q); }
    return list;
  };
  // Прожектор держится на шарнире (hx, hy) сразу за рамкой: корпус снаружи, а на поле выглядывает почти одно стекло. bx, by —
  // его середина: оттуда и светит. Размеры — в мерках модели (tools/spots), UNIT — сколько px в одной; OUT — на сколько px
  // шарнир дальше рамки; LENS — от шарнира до стекла; FLAT — прожектор чуть развёрнут к нам, и вбок он на вид короче
  const UNIT = 15, OUT = 6, LENS = 2.2, FLAT = 0.75;
  const REST = LENS * UNIT * Math.sqrt(FLAT) - OUT;
  function place(q) {
    q.hx = q.x - q.side * OUT; q.hy = q.side ? q.y : q.y - OUT;
    const c = Math.cos(q.a), s = Math.sin(q.a), n = q.side ? c * c : s * s, d = LENS * UNIT / Math.sqrt(n / FLAT + 1 - n);
    q.bx = q.hx + c * d; q.by = q.hy + s * d;
  }
  Lamps.UNIT = UNIT;
  Lamps.place = place;

  // ---------- Темнота ----------
  const BRIGHT = 3, FADE = 1.5;                      // сколько в начале уровня светло и за сколько гаснет, с
  const BURN = 15, NAP = 5, LAST_BREATH = 2.5;               // сколько горит зажжённый прожектор в городе и в океане и за сколько до конца замигает
  const KEEP = 4.2, SEE = 190, BLAZE = 300;          // glow: сколько кирпич помнит свет, с; докуда достаёт мяч и взрыв, px
  const FEW = 8;                                     // осталось кирпичей меньше — темнота редеет, чтобы не искать их на ощупь
  // Бой с боссом — как концерт: общий свет гаснет, и до конца боя светят одни прожекторы, а от босса в их лучах ложатся тени (shadows.js).
  // G.solo — насколько погас, 0…1. У маленьких боссов «Часовой башни» свет свой
  const HOUSE = 1.2;                                 // сколько в начале уровня горит общий свет, с
  function house(G, dt) {
    const want = G.boss && !G.demo && !G.puzzle && G.state !== 'clear' && G.state !== 'over' && G.levelTime > HOUSE ? 1 : 0;
    G.solo = clamp((G.solo || 0) + clamp(want - (G.solo || 0), -dt / 0.8, dt / 1.6), 0, 1);
  }
  Lamps.start = G => {
    G.solo = 0;
    const kind = G.sea?.dark && !G.boss && !G.demo ? G.sea.dark : null;
    G.dark = kind ? { kind, k: 0, flash: 0, t: 0, said: false } : null;
    G.spots = Lamps.make(G, G.lv.seedInt);
    for (const q of G.spots) q.touch = false;
  };
  // Насколько темно сейчас, 0…1: молния на миг освещает всё
  Lamps.gloom = G => (G.dark ? G.dark.k * (1 - 0.8 * Math.min(1, G.dark.flash)) : 0);
  Lamps.flash = (G, k = 1) => { if (G.dark) G.dark.flash = Math.max(G.dark.flash, k); };

  function darken(G, d, dt) {
    d.t += dt;
    d.flash = Math.max(0, d.flash - dt * 2.6);
    const play = G.state !== 'clear' && G.state !== 'over', few = clamp((G.goal ?? 99) / FEW, 0, 1);
    const want = !play || d.off || d.t < BRIGHT ? 0 : lerp(0.62, 1, few); // off — корабль-призрак остался позади (mine.js)
    d.k += clamp(want - d.k, -dt / 0.9, dt / FADE);
    if (!d.said && d.t >= BRIGHT && play) {
      d.said = true;
      if (d.kind === 'city') AK.UI.banner(AK.T('LIGHTS OUT'), AK.T('Touch a spotlight with the ball: it lights up'), 3);
      else AK.UI.banner(AK.T('DARKNESS'), AK.T('Bricks remember the light of the ball'), 3);
      AK.A.dusk?.();
    }
    for (const w of G.waves) if (w.t < dt * 1.5 && w.r > 100) Lamps.flash(G, 0.9); // взрыв освещает всё поле
    if (d.kind !== 'glow') return;
    const f = Math.exp(-dt / KEEP);
    for (const k of G.bricks) if (k.alive) k.glow = (k.glow || 0) * f;
    for (const b of G.balls) if (!b.stuck) warm(G, b.x, b.y, SEE, 0.95);
    for (const w of G.waves) if (w.t < 0.25) warm(G, w.x, w.y, Math.min(BLAZE, w.r), 1);
    for (const q of G.spots) if (q.burn > 0 && q.on > 0.4) warm(G, q.bx, q.by, 200, q.on);
  }
  function warm(G, x, y, r, v) {
    for (const k of G.bricks) {
      if (!k.alive || Math.abs(k.x - x) > r || Math.abs(k.y - y) > r) continue;
      const u = 1 - Math.hypot(k.x - x, k.y - y) / r;
      if (u > 0) k.glow = Math.max(k.glow || 0, v * Math.min(1, 1.7 * u));
    }
  }

  // ---------- Шаг ----------
  // Прожектор кивает на шарнире, как маятник: его толкают мяч, взрывы и ветер шквала, а барабан — чуть-чуть (lightshow.js)
  const PULL = 30, DRAG = 1.5, NEAR = 25;
  Lamps.step = (G, dt) => {
    const d = G.dark, wind = G.event?.kind === 'squall' ? G.event.k || 0 : 0, windy = G.sea?.boss === 'manta' ? 0.35 : 0;
    if (d) darken(G, d, dt);
    house(G, dt);
    for (const q of G.spots) {
      const gust = (wind + windy) * (3.2 * Math.sin(G.levelTime * 1.7 + q.x * 0.004) + 2 * Math.sin(G.levelTime * 3.9 + q.y));
      q.sv += (-PULL * q.sw - DRAG * q.sv + gust) * dt;
      q.sw = clamp(q.sw + q.sv * dt, -1.1, 1.1);
      q.flare = Math.max(0, q.flare - dt * 1.6);
      for (const w of G.waves) if (w.t < dt * 1.5) {
        const x = q.bx - w.x, y = q.by - w.y, r = Math.hypot(x, y) || 1;
        if (r < 330) q.sv -= (x / r) * 4 * (1 - r / 330);
      }
      place(q);
      const b = G.balls.find(o => !o.stuck && !o.grip && Math.hypot(o.x - q.bx, o.y - q.by) < NEAR + o.r);
      if (b && !q.touch) touched(G, q, b);
      q.touch = !!b;
      // горит ли: в темноте city — пока не догорит, в glow — тлеет; в начале и в конце уровня свет есть у всех
      if (!d) { q.on = 1; continue; }
      q.burn = Math.max(0, q.burn - dt);
      const dim = d.kind === 'city' ? 0 : 0.12, left = q.burn;
      const flick = left > 0 && left < LAST_BREATH ? (Math.sin(left * 21 + q.seed) + Math.sin(left * 33) > -0.4 + 1.2 * (1 - left / LAST_BREATH) ? 1 : 0.25) : 1;
      const want = left > 0 ? flick : lerp(1, dim, d.k);
      q.on += (want - q.on) * (1 - Math.exp(-dt * (want > q.on ? 9 : 7)));
    }
  };
  function touched(G, q, b) {
    q.flare = 1;
    q.sv -= clamp(b.vx / 90, -7, 7) || 3;
    if (G.demo) return;
    AK.A.lamp?.(clamp((q.x - 360) / 360, -0.8, 0.8), Lamps.gloom(G) > 0.3);
    if (G.dark) q.burn = G.dark.kind === 'city' ? BURN : NAP;
  }
  // Сколько прожекторов горит
  Lamps.lit = G => (G.dark?.kind === 'city' ? G.spots.reduce((n, q) => n + (q.burn > 0), 0) : 0);
})(window.AK);
