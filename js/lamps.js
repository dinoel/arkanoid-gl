'use strict';
// Лампы на стенах и темнота. У каждого моря свои лампы и свои краски: раковины с жемчужиной, корабельные фонари,
// прожекторы, чаши с лавой, живые актинии. Мяч лампам не мешает, но они его чувствуют: заденет — фонарь качнётся и вспыхнет.
// В дальних морях свет гаснет (seas.js — dark). Там кирпич видно, только пока на него что-то светит: мяч, взрыв, лава,
// лампа. Темнота бывает двух видов:
//   city — «Затонувший город»: фонари погасли, и мяч зажигает тот, которого коснулся; погорит — и потухнет опять;
//   glow — «Ночной океан»: актинии спят, а от мяча просыпаются ненадолго; зато камень помнит свет: где пролетел мяч, кирпичи ещё несколько секунд светятся.
// Здесь — где лампы стоят, как качаются и горят; под музыку их ведёт lightshow.js, рисует lamps-draw.js.
(function (AK) {
  const { U } = AK;
  const { TAU, clamp, lerp } = U;
  const W = 720, L = 13, RX = 707, T = 72;

  // ---------- Виды и краски ----------
  // Любая лампа — прежде всего луч: он и играет музыку (lightshow.js). half — полуугол луча, e — яркость, src — радиус
  // источника, out — на сколько px он отстоит от стены (у висящей сверху лампы — down), own — насколько сама лампа
  // держится своего цвета, когда луч уже перекрасила музыка. round — светит и во все стороны, но только в темноте: там
  // зажжённая лампа — костёр, а не прожектор
  const FULL = Math.PI, SIZE = 1.3, SOFT = 0.6, GI = 1.5;
  const KINDS = {
    shell: { half: 0.42, e: 74, src: 4, out: 15, down: 15, own: 0 },
    lantern: { half: 0.37, e: 78, src: 4, out: 19, down: 34, own: 0.35, round: 25 },
    beacon: { half: 0.36, e: 80, src: 4, out: 22, down: 24, own: 0 },
    brazier: { half: 0.46, e: 70, src: 5, out: 17, down: 30, own: 0.6 },
    bloom: { half: 0.4, e: 74, src: 4, out: 14, down: 14, own: 0.25, round: 22 },
  };
  // Три цвета на море: ими лампы горят, пока молчит музыка; она красит лучи во все цвета нот. Первый — главный
  const SEAS = [
    ['shell', [1, 0.42, 0.24], [1, 0.72, 0.3], [1, 0.3, 0.5]],          // Угольное мелководье
    ['lantern', [0.3, 1, 0.55], [1, 0.62, 0.26], [0.22, 0.72, 1]],      // Гавань призраков
    ['shell', [0.62, 0.78, 1], [0.6, 0.4, 1], [0.25, 0.9, 0.95]],       // Лунная лагуна
    ['lantern', [1, 0.68, 0.3], [0.35, 0.75, 1], [0.85, 0.92, 1]],      // Ветреный пролив
    ['brazier', [1, 0.34, 0.1], [1, 0.62, 0.16], [1, 0.16, 0.26]],      // Лавовый берег
    ['beacon', [1, 0.84, 0.56], [1, 0.42, 0.18], [0.25, 0.85, 0.9]],    // Железный риф
    ['beacon', [1, 0.72, 0.28], [0.28, 0.95, 0.6], [1, 0.45, 0.35]],    // Заводная глубина
    ['lantern', [1, 0.26, 0.2], [1, 0.86, 0.66], [0.3, 0.5, 1]],        // Пушечный залив
    ['lantern', [0.16, 0.95, 0.78], [0.62, 1, 0.36], [0.4, 0.55, 1]],   // Затонувший город
    ['bloom', [0.2, 0.5, 1], [0.66, 0.34, 1], [0.12, 0.95, 0.9]],       // Ночной океан
  ];
  const SHIPS = ['beacon', [0.55, 0.85, 1], [0.25, 0.6, 1], [0.7, 1, 0.9]], MENU = SEAS[0];

  const Lamps = AK.Lamps = { KINDS, SEAS, FULL, SIZE, SOFT, GI };
  // В головоломке лампа — по её сюжету, а краски — от её кирпичей
  const PUZZLES = {
    lighthouse: 'beacon', mirrors: 'beacon', safe: 'beacon', fuse: 'brazier', foundry: 'brazier', clocktower: 'brazier',
    twins: 'bloom', eclipse: 'bloom', wormholes: 'bloom', dipper: 'bloom', kraken: 'bloom', echo: 'bloom',
    locks: 'lantern', express: 'lantern', bells: 'lantern', printers: 'lantern', battery: 'lantern', tailwind: 'lantern',
  };
  const vivid = c => { const m = Math.max(...c, 0.01), n = Math.min(...c); return c.map(v => 0.18 + 0.82 * (v - 0.7 * n) / (m - 0.7 * n)); };
  const own = lv => { const a = vivid(lv.c1), b = vivid(lv.c2); return [PUZZLES[lv.puzzle.focus?.id] || 'shell', a, b, [(a[0] + 1) / 2, (a[1] + 0.8) / 2, (a[2] + 0.55) / 2]]; };
  Lamps.style = G => (G.sea ? SEAS[G.sea.sea - 1] : G.mine ? SHIPS : G.lv?.puzzle ? own(G.lv) : MENU);

  // ---------- Где стоят ----------
  // По четыре на боковых стенах и две сверху. Место, где лампу закрыл бы неподвижный кирпич, не годится: ищем рядом, а не нашлось —
  // лампы нет
  // (от вентилятора и других круглых машин — подальше, они лампу заслоняют). Крепятся чуть за краем поля, чтобы в самом поле места занимать меньше
  const ROWS = [172, 372, 572, 757], TOPS = [0.29, 0.71], TRY = [0, 34, -34, 68, -68, 100, -100], FAR = [134, -134, 168, -168], LOW = 800;
  Lamps.make = (G, seed) => {
    const rng = U.rng(seed ^ 0x1a3b5c7d), [kind, ...pal] = Lamps.style(G), K = KINDS[kind], list = [];
    const taken = (x, y) => G.bricks.some(k => k.alive && !k.motion && Math.hypot(k.x - x, k.y - y) < k.rad + (k.gear && k.circle ? 46 : 6) && (k.circle || AK.P.circleVsPoly(x, y, 7, k.world, k.orient)));
    const add = (x, y, side, row) => {
      const at = (side ? TRY : [...TRY, ...FAR]).map(d => (side ? [x, y + d] : [x + d, y])).find(([a, b]) => b < LOW && !taken(a + side * K.out * SIZE, side ? b : b + K.down * SIZE));
      if (!at) return;
      const [px, py] = at;
      list.push({
        kind, side, row, x: px, y: py, seed: rng.range(0, 100), col: pal[list.length % 3], pal,
        ang: side ? (side > 0 ? 0 : Math.PI) + side * rng.range(0.05, 0.4) : Math.PI / 2 + (px < W / 2 ? -1 : 1) * rng.range(0.05, 0.25), // куда смотрит в покое: чуть вниз и к середине
        half: K.half, amp: rng.range(0.04, 0.08), fr: rng.range(0.25, 0.4), ph: rng.range(0, TAU),
        sw: 0, sv: 0, flare: 0, on: 1, burn: 0, touch: false, a: 0, c: pal[0], e: 1, open: 0.6, bx: 0, by: 0,
      });
    };
    ROWS.forEach((y, row) => { add(L, y + rng.range(-10, 10), 1, row); add(RX, y + rng.range(-10, 10), -1, row); });
    for (const u of TOPS) add(L + (RX - L) * u + rng.range(-12, 12), T - 8, 0, -1);
    for (const q of list) { q.a = q.ang; place(q); }
    return list;
  };
  // hx, hy — за что держится подвижная часть, mx, my — середина огня: обе в размере рисунка (lamps-draw.js рисует лампу,
  // увеличив её в SIZE раз от крепления). bx, by — где огонь на поле: оттуда и светит
  function place(q) {
    const K = KINDS[q.kind];
    if (q.kind === 'lantern') {
      const l = q.side ? 21 : 26;
      q.hx = q.x + q.side * 17; q.hy = q.side ? q.y - 20 : q.y + 9; q.mx = q.hx - Math.sin(q.sw) * l; q.my = q.hy + Math.cos(q.sw) * l;
    } else if (q.kind === 'beacon') {
      q.hx = q.x + q.side * 10; q.hy = q.y + (q.side ? 0 : 10); q.mx = q.hx + Math.cos(q.a) * 14; q.my = q.hy + Math.sin(q.a) * 14;
    } else if (q.kind === 'brazier') {
      const l = q.side ? 0 : 27;
      q.hx = q.x + q.side * 17 - Math.sin(q.sw) * l; q.hy = q.y + Math.cos(q.sw) * l; q.mx = q.hx; q.my = q.hy - 8;
    } else { q.hx = q.x; q.hy = q.y; q.mx = q.x + q.side * K.out; q.my = q.y + (q.side ? 0 : K.down); }
    q.bx = q.x + (q.mx - q.x) * SIZE; q.by = q.y + (q.my - q.y) * SIZE;
  }
  Lamps.place = place;

  // ---------- Темнота ----------
  const BRIGHT = 3, FADE = 1.5;                      // сколько в начале уровня светло и за сколько гаснет, с
  const BURN = 15, NAP = 5, LAST_BREATH = 2.5;               // сколько горит зажжённый фонарь, разбуженная актиния и за сколько до конца замигает
  const KEEP = 4.2, SEE = 190, BLAZE = 300;          // glow: сколько кирпич помнит свет, с; докуда достаёт мяч и взрыв, px
  const FEW = 8;                                     // осталось кирпичей меньше — темнота редеет, чтобы не искать их на ощупь
  Lamps.start = G => {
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
    const want = !play || d.t < BRIGHT ? 0 : lerp(0.62, 1, few);
    d.k += clamp(want - d.k, -dt / 0.9, dt / FADE);
    if (!d.said && d.t >= BRIGHT && play) {
      d.said = true;
      if (d.kind === 'city') AK.UI.banner(AK.T('LIGHTS OUT'), AK.T('Touch a lantern with the ball: it lights up'), 3);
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
  // Качание — маятник: его толкают мяч, взрывы и ветер шквала, а барабан — чуть-чуть (lightshow.js)
  const PULL = 30, DRAG = 1.5, NEAR = 25;
  Lamps.step = (G, dt) => {
    const d = G.dark, wind = G.event?.kind === 'squall' ? G.event.k || 0 : 0, windy = G.sea?.boss === 'manta' ? 0.35 : 0;
    if (d) darken(G, d, dt);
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
  // Сколько фонарей горит
  Lamps.lit = G => (G.dark?.kind === 'city' ? G.spots.reduce((n, q) => n + (q.burn > 0), 0) : 0);
})(window.AK);
