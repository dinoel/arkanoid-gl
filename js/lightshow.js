'use strict';
// Цветомузыка: лампы на стенах (lamps.js) играют музыку светом.
// Цвет — от нот: у каждой высоты свой оттенок по квинтовому кругу, как у Скрябина (до — красный, соль —
// оранжевый, ре — жёлтый, ля — зелёный…). Смена аккорда перекрашивает весь зал, мелодия переливается.
// У ламп роли, свет от разных ролей складывается, как настоящий свет:
//  • все — неяркая заливка цветом аккорда, чтобы было из чего вспыхивать;
//  • нижние два ряда — бас и барабан: горят цветом ноты баса, барабан бьёт по ним вспышкой;
//  • верхние ряды — малый барабан: вспышка цветом, противоположным аккорду;
//  • арпеджио — бегущий огонь: каждая нота зажигает следующую лампу по кругу своим цветом;
//  • мелодия — лампы под потолком и первый ряд: светят цветом ноты, потолочные поворачиваются за её высотой;
//  • тарелки — короткие искры на случайных лампах; удар в начале секции — белая вспышка всех.
// Лучи танцуют фигурами: веер в одну точку, крест, дождь, гребёнка по низу поля,
// решётка поперёк, все на мяч. Фигура меняется к сильной доле: в разгар каждый такт, в спокойных частях реже, в конце
// нарастания — каждую долю. На каждую долю лучи кивают, а прожекторы качает барабан. Без музыки — медленное покачивание
// цветами моря.
(function (AK) {
  const { U } = AK;
  const { clamp } = U;
  const W = 720, FL = 16, FR = 704, FT = 72, FB = 870; // поле; FB — низ, куда светят фигуры
  const WHITE = [1, 1, 1];

  const hue = m => ((((Math.round(m) % 12) + 12) % 12) * 7 % 12) / 12;
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const wrap = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
  const noteCol = (m, s = 1, l = 0.55) => U.hsl(hue(m), s, l);

  // Фигуры: куда светит прожектор q (точка на поле). n — число ламп, q.ri — номер по кругу.
  const FIGS = [
    () => [W / 2, 620],                                                                           // веер
    q => (q.side ? [q.side > 0 ? FR - 90 : FL + 90, Math.min(q.y + 300, FB)] : [q.x < W / 2 ? FR - 60 : FL + 60, FB]), // крест
    q => (q.side ? [q.x + q.side * 150, FB] : [q.x, FB]),                                          // дождь
    (q, n) => [FL + 40 + (q.ri / Math.max(1, n - 1)) * (FR - FL - 80), FB],                        // гребёнка
    q => (q.side ? [q.side > 0 ? FR : FL, q.y + 60] : [q.x < W / 2 ? FL + 20 : FR - 20, FT + 260]), // решётка
    (q, n, g) => { const b = g.balls[0]; return b ? [b.x, b.y] : [W / 2, 620]; },                  // на мяч
  ];
  const BALL_FIG = 5;
  const LEAD = [0.75, 0.4], KEY = [1, 0.95, 0.86]; // насколько верхние прожекторы и верхние боковые заняты боссом и какой свет у верхних
  // «Последний танец»: на шар светят не все лампы, а четыре-пять, и каждые два такта вальса одну сменяет другая: гаснет и отворачивается, а новая
  // загорается, ведёт луч к шару — и пока он наползает на зеркала, по стенам разбегаются пятна её цвета (disco-draw.js). ORDER — очередь
  // по кругу стен: горящие всегда с разных сторон; HUES — их цвета, у соседей по очереди разные
  const ORDER = [3, 6, 0, 5, 8, 2, 9, 4, 1, 7], HUES = [0.975, 0.46, 0.085, 0.6, 0.79], TURN = 3.214, SWING = 1.3, LATE = 0.42;
  const LIM = 1.3; // насколько луч может отклониться от перпендикуляра к своей стене, рад

  const S = {
    t: 0, drive: 0, spots: null, n: 0, ci: 0, u: -1, fig: 0,
    chord: [0.6, 0.6, 0.7], chordT: [0.6, 0.6, 0.7], chordH: 0,
    bass: { e: 0, hold: 0, c: WHITE }, lead: { e: 0, hold: 0, c: WHITE, m: 67, mt: 67 },
    waltz: { n: 3, t: 0, bar: -1, since: 0 },
    kick: 0, snare: 0, stab: 0, pad: 0, flash: 0, tap: 0,
    chase: new Float32Array(16), chaseC: [], spark: new Float32Array(16),
  };

  // Новый набор ламп (новый уровень): номер по кругу — левая стена снизу вверх, верх слева направо, правая стена сверху
  // вниз; norm — перпендикуляр к своей стене
  function setup(spots) {
    const key = q => (q.side === 1 ? 3 - q.row : q.side === 0 ? (q.x < W / 2 ? 4 : 5) : 6 + q.row);
    spots.slice().sort((a, b) => key(a) - key(b)).forEach((q, i) => { q.ri = i; });
    for (const q of spots) {
      q.norm = q.side === 1 ? 0 : q.side === -1 ? Math.PI : Math.PI / 2;
      q.af = q.a = q.ang; q.c = q.col.slice(); q.e = 1;
      S.chaseC[q.ri] = WHITE;
    }
    S.spots = spots; S.n = spots.length;
  }

  function onNote(now, name, v, m, d) {
    switch (name) {
      case 'kick': S.kick = Math.max(S.kick, v); S.tap = 1; break;
      case 'snare': S.snare = Math.max(S.snare, v); break;
      case 'hat': case 'perc': { const i = (Math.random() * S.n) | 0; S.spark[i] = Math.max(S.spark[i], 0.5 * v); break; }
      case 'crash': case 'impact': S.flash = Math.max(S.flash, v); break;
      case 'pad': S.pad = Math.max(S.pad, v); break;
      case 'stab': S.stab = Math.max(S.stab, 0.8 * v); break;
      case 'chord': S.chordT = noteCol(m, 0.85); S.chordH = hue(m); break;
      case 'bass': S.bass.e = Math.max(S.bass.e, v); S.bass.hold = now + d; S.bass.c = noteCol(m); break;
      case 'lead': { const o = S.lead; o.e = Math.max(o.e, v); o.hold = now + d; o.c = noteCol(m, 1, 0.6); o.mt = m; break; }
      case 'pluck': S.ci = (S.ci + 1) % Math.max(1, S.n); S.chase[S.ci] = v; S.chaseC[S.ci] = noteCol(m, 1, 0.6); break;
    }
  }

  // Угол, под которым прожектор q смотрит на точку (px, py), — не дальше LIM от перпендикуляра к стене
  const aim = (q, p) => q.norm + clamp(wrap(Math.atan2(p[1] - q.y, p[0] - q.x) - q.norm), -LIM, LIM);

  // Чья очередь светить на шар: q.duty — 0 погас и отвернулся … 1 светит
  function duty(g, clk, dt) {
    const d = g.disco, W = S.waltz, wake = d.wake && d.wake.t > AK.Disco.T.burst, up = d.lit > 0.05 && d.out < 0.5 && (!d.wake || wake);
    const bar = clk && clk.piece === 'disco' ? Math.floor(clk.beat / 6) : -1;
    W.t += dt; W.since = up ? W.since + dt : 0;
    if (bar >= 0 ? bar !== W.bar : W.t > TURN) { if (W.since > 3 && (bar < 0 || W.t > TURN * 0.6)) W.n++; W.bar = bar; W.t = 0; }
    const many = wake ? 6 : d.stage === 'fall' ? 6 : d.stage === 'ring' ? 5 : d.left < AK.Disco.N * 0.7 ? 4 : 3;
    for (const q of S.spots) {
      const j = (((W.n - ORDER.indexOf(q.ri % 10)) % 10) + 10) % 10, want = up && j < many && W.since > (many - 1 - j) * (wake ? 0.1 : LATE) ? 1 : 0;
      q.duty = clamp((q.duty || 0) + clamp(want - (q.duty || 0), -dt / (up ? SWING : 0.25), dt / SWING), 0, 1);
    }
  }

  AK.Show = {
    // Раз в кадр: считает каждой лампе угол q.a, цвет q.c, яркость q.e и раствор q.open. t — время игры, с.
    update(g, t) {
      const dt = clamp(t - S.t, 0, 0.1);
      S.t = t;
      if (S.spots !== g.spots) setup(g.spots);
      const A = AK.A, M = AK.Music;
      const now = A.ready && A.playing && A.musicOn ? A.now() : -1;
      const clk = now >= 0 ? M.clock(now) : null;
      const f = k => Math.exp(-dt * k);
      S.kick *= f(9); S.snare *= f(8); S.stab *= f(6); S.pad *= f(0.8); S.flash *= f(2.5);
      for (let i = 0; i < S.n; i++) { S.chase[i] *= f(6); S.spark[i] *= f(16); }
      S.bass.e *= f(now < S.bass.hold ? 1.2 : 7);
      S.lead.e *= f(now < S.lead.hold ? 0.8 : 5);
      S.lead.m += (S.lead.mt - S.lead.m) * (1 - f(14));
      S.chord = mix(S.chord, S.chordT, 1 - f(5));
      S.tap = 0;
      if (now >= 0) M.lights(now, (name, v, m, d) => onNote(now, name, v, m, d));
      S.drive += ((clk ? 1 : 0) - S.drive) * (1 - f(2));
      const D = S.drive;

      // фигура и такт
      const e = clk ? clk.e : 0.5, beat = clk ? clk.beat : 0, hit = clk ? Math.exp(-(beat - Math.floor(beat)) * 5) : 0;
      let follow = 12, nod = 0;
      if (clk) {
        const lastBars = clk.type === 'build' && clk.bar >= clk.len - 2;
        const per = lastBars && clk.bar === clk.len - 1 ? 1 : lastBars ? 2 : e >= 0.9 ? 4 : e >= 0.5 ? 8 : 16;
        const u = Math.floor((beat + 0.25) / per); // смена фигуры начинается чуть раньше доли и приходит на неё
        if (u !== S.u) {
          S.u = u;
          let k = (S.fig + 1 + Math.floor(U.hash(u, 17, 3) * (FIGS.length - 1))) % FIGS.length;
          if (k === BALL_FIG && e < 0.75) k = (k + 1) % FIGS.length;
          S.fig = k;
        }
        if (e < 0.4) follow = 3; // в тихих частях лучи переходят медленно
        nod = 0.07 * e * Math.exp(-(beat - Math.floor(beat)) * 9);
      }

      const wash = 0.26 + 0.2 * e + 0.3 * S.pad;
      const kickC = mix(S.bass.c, WHITE, 0.3), snareC = U.hsl(S.chordH + 0.5, 1, 0.6), sparkC = mix(S.chord, WHITE, 0.6);
      const leadOff = clamp((S.lead.m - 67) / 12, -1, 1) * 0.45 * Math.min(1, S.lead.e * 2);
      const star = g.solo > 0 && g.boss && !g.boss.dying && g.boss.core; // общий свет погашен: верхние прожекторы ведут босса, как артиста на сцене, а боковые на его высоте к нему тянутся
      if (g.disco) duty(g, clk, dt);
      for (const q of S.spots) {
        const idle = q.ang + q.amp * Math.sin(t * q.fr + q.ph);
        const p = clk && FIGS[S.fig](q, S.n, g), target = p ? aim(q, p) : idle;
        q.af += (target - q.af) * (1 - f(clk ? follow : 25));
        let a = q.af + nod * q.side;
        if (q.row < 0) a -= leadOff * (q.x < W / 2 ? 1 : -1); // выше нота — ближе к середине
        q.a = idle + (a - idle) * D + 0.4 * q.sw; // толкнули лампу — качнулся и луч
        // докуда светит приподнятая лампа (lamps-draw.js): до цели, а цель далеко — пятно гуляет само; на долю подпрыгивает
        const far = 225 + 55 * Math.sin(t * 0.43 + q.ph * 1.7) + (q.row < 0 ? 45 * leadOff : 0);
        q.far += (clamp(p ? Math.min(Math.hypot(p[0] - q.x, p[1] - q.y), far + 40) : far, 110, 320) * (1 - 1.6 * nod) - q.far) * (1 - f(clk ? 0.6 * follow : 3));
        if (star && q.row < 1) q.a += wrap(aim(q, [star.x, star.y]) - q.a) * LEAD[q.row + 1] * g.solo;
        if (g.disco) { // зажёгся — и повёл луч к шару; очередь прошла — отвёл
          const mid = AK.Disco.mid(g.disco), to = aim(q, [mid[0] + 16 * Math.sin(t * 0.7 + q.ri * 2.1), mid[1] + 16 * Math.cos(t * 0.53 + q.ri)]), off = wrap(to - q.norm), u = clamp((q.duty - 0.2) / 0.8, 0, 1);
          q.a = to - (off > 0 ? 1 : -1) * 1.05 * (1 - u * u * (3 - 2 * u)) + 0.4 * q.sw;
        }
        if (S.tap && g.state !== 'over') q.sv += 0.5 * S.kick * (q.ri % 2 ? 1 : -1); // прожекторы качает барабан
        const wide = 0.55 + 0.1 * Math.sin(t * 0.8 + q.ph) + D * (0.3 * hit * e + 0.25 * S.lead.e * (q.row <= 0 ? 1 : 0)) + 0.3 * q.flare;
        q.open += (clamp(wide, 0, 1) - q.open) * (1 - f(10));

        // свет — сумма ролей
        let r = 0, gg = 0, b = 0;
        const add = (k, col) => { r += k * col[0]; gg += k * col[1]; b += k * col[2]; };
        add(wash, S.chord);
        if (q.row >= 2) { add(0.85 * S.bass.e, S.bass.c); add(S.kick, kickC); }
        else add(0.9 * S.snare, snareC);
        if (q.row <= 0) add(0.95 * S.lead.e, S.lead.c);
        add(1.1 * S.chase[q.ri], S.chaseC[q.ri]);
        add(S.spark[q.ri], sparkC);
        add(0.5 * S.stab, S.chord);
        add(1.3 * S.flash, WHITE);
        let em = Math.max(r, gg, b, 1e-3);
        const col = [r / em, gg / em, b / em];
        em = Math.min(em, 2.2);
        q.c = mix(q.col, col, D);
        if (star && q.row < 0) q.c = mix(q.c, KEY, 0.6 * g.solo); // и светят почти белым: видно его собственные краски
        q.e = (1 + (em - 1) * D + 0.9 * q.flare) * q.on;
        q.e *= 0.95 + 0.05 * Math.sin(t * 1.3 + q.ph);
        if (g.disco) { // цвет у каждой свой: по нему видно, чьи пятна на стенах. Музыка качает яркость. До первого удара и когда выбило пробки, не горит ни одна
          const k = Math.min(1, q.duty * 5);
          q.c = U.hsl(HUES[ORDER.indexOf(q.ri % 10) % 5] + 0.02 * Math.sin(t * 0.4 + q.ri), 0.95, 0.56);
          q.e = (0.62 + 0.38 * Math.min(1.6, q.e) + 0.6 * q.flare) * (0.05 + 0.95 * k * k) * AK.DiscoDraw.lit(g);
          const h = AK.Disco.Guests.helm(g.disco, q); // ведёт ракетку-зеркало (disco-guests.js)
          if (h > 0) { const p = g.paddle; q.a += wrap(Math.atan2(p.y - p.r - q.by, p.x - q.bx) - q.a) * h; q.c = mix(q.c, KEY, h); q.e += ((0.3 + 1.1 * g.disco.now.on) * AK.DiscoDraw.lit(g) - q.e) * h; }
          q.helm = h;
          q.soft = (q.soft || 0) + (Math.min(1.6, q.e) - (q.soft || 0)) * (1 - f(11)); // пятна дышат музыкой, а не мигают
        }
      }
    },
  };
})(window.AK);
