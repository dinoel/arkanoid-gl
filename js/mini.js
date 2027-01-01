'use strict';
// Заводные боссы — уменьшенные копии настоящих (boss.js, boss-sea.js, boss-sky.js) для «Часовой башни» (tower.js).
// Это тот же самый босс, с тем же скелетом, рисунком и повадками. Он живёт в своём поле обычного размера, а в уровень
// переносится уменьшенным в s раз. Перед каждым своим шагом и перед рисованием босс видит всё — ракетку, мячи, свои
// кирпичи — в своих координатах, а сразу после кирпичи возвращаются на место в уровне. Когда игрушку можно ранить,
// решает не она, а этаж: k.tin — кирпич из жести, мяч от него отскакивает со звоном.
(function (AK) {
  const { U, R } = AK;
  const { lerp } = U;
  const BRASS = [0.96, 0.72, 0.34];
  // Репетиция: шаг и насколько вперёд, с; шагов в пачке; сколько ещё можно доснять по требованию; чисел на кирпич; на сколько px фильм может разойтись с жизнью
  const DT = 1 / 60, FAR = 1.7, SHOTS = 10, WARM = 20, CELL = 9, DRIFT = 3, TRAIL = 1200;
  // Что откладывается у каждого кирпича и у его кости (boss.js)
  const BODY = ['x', 'y', 'ang', 'vx', 'vy', 'w', 'tx', 'ty', 'ta', 'show', 'ghost', 'placed', 'color', 'base', 'flash', 'hp', 'maxHp', 'delay', 'sx', 'sy', 'out', 'paid', 'circle', 'rad'];
  const BONE = ['d', 'ft', 'bit'], HUSH = new Proxy({}, { get: () => () => 0 });

  // o: kind — кто; s — во сколько раз меньше; x, y — где стоит точка at его поля (или то, что вернёт anchor(bs));
  // hp — сколько ударов держит сердце; shot — во сколько раз медленнее снаряды; brass — насколько он латунный;
  // dark — насколько темнеет от него поле; init(bs) — настроить самого босса
  function create(G, o) {
    const s = o.s, bs = AK.Boss.make(o.kind, 4, U.rng(o.seed || 7), 0);
    bs.nobar = bs.void = true; bs.worth = null; // своей шкалы и ран у него нет: их считает этаж
    const m = Object.create(bs), at = o.at || [360, 280];
    let ox = 0, oy = 0, ux = 0, uy = 0; // уровень = o + s · поле; u — скорость сдвига
    const X = x => ox + s * x, Y = y => oy + s * y, vx = x => (x - ox) / s, vy = y => (y - oy) / s;
    const place = () => { const a = o.anchor ? o.anchor(bs) : at; return [m.x - s * a[0], m.y + m.lift - s * a[1]]; };
    const settle = dt => {
      const [nx, ny] = place();
      ux = dt ? (nx - ox) / dt : 0; uy = dt ? (ny - oy) / dt : 0;
      ox = nx; oy = ny;
    };
    Object.assign(m, { mini: true, toy: bs, bs, s, x: o.x, y: o.y, lift: 0, X, Y, vx, vy, help: 0, faint: 0, worth: null, cheat: null, diving: false, gaze: () => null, parts: [] });
    settle(0);

    for (const q of bs.specs) {
      q.local = Array.from(q.local, v => v * s); if (q.circle) q.circle *= s; q.bevel = Math.max(1.8, 4.5 * s);
      q.mat = 'metal'; q.color = q.color.map((v, i) => lerp(v, BRASS[i], o.brass ?? 0.3));
      if (q.boss === 'core') q.hp = o.hp || 1; else { q.hp = 1; q.kind = 'normal'; }
    }
    m.specs = bs.specs;
    if (o.init) o.init(bs, m);

    // ---------- Туда и обратно ----------
    let inside = false;
    const enter = () => { inside = true; for (const k of m.parts) { const v = k.V; k.x = v.x; k.y = v.y; k.circle = v.c; k.rad = v.r; } };
    const leave = () => {
      inside = false;
      for (const k of m.parts) {
        const v = k.V;
        v.x = k.x; v.y = k.y; v.c = k.circle; v.r = k.rad;
        k.x = X(v.x); k.y = Y(v.y); k.circle = v.c * s; k.rad = v.r * s;
      }
    };
    // Действие, которое должно видеть кирпичи там, где они на самом деле
    const here = f => (...a) => { const was = inside; if (was) leave(); try { return f(...a); } finally { if (was) enter(); } };

    // Действие в поле самого босса
    m.within = f => { enter(); try { return f(); } finally { leave(); } };

    // ---------- Что босс видит ----------
    const view = Object.create(G), pad = {}, balls = [];
    Object.defineProperties(view, { paddle: { value: pad }, balls: { value: balls }, state: { get: () => (m.awake ? G.state : 'serve') } });
    const look = () => {
      const p = G.paddle;
      pad.x = vx(p.x); pad.y = vy(p.y); pad.vx = p.vx / s; pad.vy = p.vy / s; pad.hw = p.hw / s; pad.r = p.r / s;
      balls.length = 0;
      for (const b of G.balls) balls.push({ ref: b, x: vx(b.x), y: vy(b.y), vx: b.vx / s, vy: b.vy / s, r: b.r / s, stuck: b.stuck, grip: b.grip, bub: b.bub, dead: b.dead, was: [b.vx / s, b.vy / s] });
    };
    // Мяч, который босс притянул к себе
    const push = () => { for (const q of balls) if (!q.ref.grip && (q.vx !== q.was[0] || q.vy !== q.was[1])) { q.ref.vx += (q.vx - q.was[0]) * s; q.ref.vy += (q.vy - q.was[1]) * s; } };

    // ---------- Чем босс действует ----------
    m.bind = (bricks, api) => {
      const vel = o.shot || 0.8, own = bricks.filter(k => k.boss);
      m.api = api;
      // место кирпича в поле босса — в k.V, а в самом кирпиче всегда место в уровне
      for (const k of own) {
        k.V = { x: k.x, y: k.y, c: k.circle / s, r: k.rad / s };
        k.tin = k.nograv = true; k.mini = m;
        k.bx = k.x = X(k.x); k.by = k.y = Y(k.y);
      }
      bs.bind(own, {
        ...api,
        shoot: (x, y, a, b, kind, col) => (m.mute ? null : api.shoot(X(x), Y(y), a * vel, b * vel, kind, col)),
        burst: (x, y, col, size) => api.burst(X(x), Y(y), col, size),
        sparks: (x, y, n, ...a) => api.sparks(X(x), Y(y), Math.ceil(n * 0.6), ...a),
        puff: (x, y, col, r, ...a) => api.puff(X(x), Y(y), col, r * s, ...a),
        slam: x => api.slam(X(x)), stun: (x, col) => { if (!m.shaded) api.stun(X(x), col); },
        stare: dt => !m.shaded && api.stare(dt),
        fury() {}, banner() {}, defeated() {},
        sfx: (name, ...a) => { if (!m.hushed) api.sfx(name, ...a); },
        destroy: here(api.destroy), revive: here(api.revive),
        shake: v => api.shake(v * 0.6), flash: v => api.flash(v * 0.5),
        speed: () => api.speed() / s,
        grab(q, p) { api.grab(q.ref, { get x() { return X(p.x); }, get y() { return Y(p.y); } }, p); q.grip = q.ref.grip; },
        toss(q, a, b) { api.toss(q.ref, a * s, b * s); q.grip = null; },
      });
      m.parts = bs.parts;
    };

    m.update = dt => {
      bs.diveIn = 99; bs.help = bs.miss = bs.faint = 0; bs.called = true;
      if (m.mute) bs.cool = Math.max(bs.cool, 0.6);
      if (m.frozen) { settle(dt); for (const k of m.parts) { k.x = X(k.V.x); k.y = Y(k.V.y); k.vx = ux; k.vy = uy; k.w = 0; k.dirty = true; } return; }
      enter(); look();
      try { bs.update(dt, view); } finally { push(); leave(); }
      settle(dt); now += dt;
      for (const k of m.parts) {
        k.x = X(k.V.x); k.y = Y(k.V.y); k.dirty = true;
        k.vx = k.vx * s + ux; k.vy = k.vy * s + uy;
      }
      follow(dt);
    };
    m.spare = () => false; m.shove = m.regrow = () => {};

    // ---------- Рисунок ----------
    // Босс рисует себя в своих координатах, а вершины ужимаются вокруг точки, которая при этом остаётся на месте
    const zoomed = f => t => {
      if (!f || !bs.api) return;
      enter(); try { R.zoom(ox / (1 - s), oy / (1 - s), s, () => f(t)); } finally { leave(); }
    };
    m.under = zoomed(bs.under); m.over = zoomed(bs.over); m.gi = zoomed(bs.gi); m.top = null;
    m.lights = () => {
      if (!bs.lights || !bs.api) return [];
      enter(); const out = bs.lights(); leave();
      return out.map(q => ({ ...q, x: X(q.x), y: Y(q.y), r: q.r * s }));
    };
    Object.defineProperties(m, { dark: { get: () => bs.dark * (o.dark ?? 0) }, fury: { get: () => 0 }, mad: { get: () => bs.mad } });

    m.shell = on => { for (const k of m.parts) k.tin = on; }; // весь — жесть или весь — живой

    // ---------- Репетиция ----------
    // Прицелу (focus.js) надо знать, где каждый кирпич босса будет, когда долетит мяч, а босс петляет, машет крыльями и
    // разворачивается. Поэтому он проигрывает своё будущее сам: та же программа, но шагами по DT, без ракетки и мячей и с
    // выключенными действиями (HUSH). Его настоящее состояние на это время откладывается, а потом возвращается.
    // Точка film[i] — места всех кирпичей в момент since + i · DT: x, y, угол, матрица развёрнутого куска (boss.js flex),
    // его толщина и насколько босс повёрнут к нам (boss.js slab)
    const film = [], real = { own: {}, parts: [], ropes: [] }, dream = { own: {}, parts: [], ropes: [] };
    let now = 0, since = 0, cast = 0, quota = 0;
    let daze = 0, held = false, mx = m.x, my = m.y, mvx = 0, mvy = 0; // этаж держит босса оглушённым; этаж сам везёт его с этой скоростью
    const alone = Object.create(view, { balls: { value: [] } }), ropes = () => bs.ropes || [];
    const save = st => {
      Object.assign(st.own, bs); st.mind = bs.mind ? bs.mind() : null;
      let i = 0;
      for (const k of m.parts) { for (const q of BODY) st.parts[i++] = k[q]; for (const q of BONE) st.parts[i++] = k.m[q]; }
      ropes().forEach((l, n) => { st.ropes[n] = l.r; });
    };
    const load = st => {
      Object.assign(bs, st.own); if (st.mind) bs.mind(st.mind);
      let i = 0;
      for (const k of m.parts) { for (const q of BODY) k[q] = st.parts[i++]; for (const q of BONE) k.m[q] = st.parts[i++]; }
      ropes().forEach((l, n) => { l.r = st.ropes[n]; });
    };
    const shoot = () => { // кадр: где кирпичи сейчас
      const f = new Float32Array(m.parts.length * CELL), t = since + film.length * DT - now, at = place(), px = at[0] + mvx * t, py = at[1] + mvy * t;
      m.parts.forEach((k, n) => {
        const q = k.fold || (k.lin ? [k.lin.a, k.lin.b, k.lin.c, k.lin.d, 0, 0] : [1, 0, 0, 1, 0, 0]);
        f.set([px + s * k.x, py + s * k.y, k.ang, ...q], n * CELL); k.at = n;
      });
      film.push(f);
    };
    const count = () => m.parts.reduce((n, k) => n + (k.alive ? 1 : 0), 0);
    // Проиграть ещё n шагов; если фильма нет — начать с того, что сейчас
    const rehearse = n => {
      enter(); save(real);
      const V = bs.core.V, vx0 = V.x, vy0 = V.y;
      AK.BossKit.dry = true;
      try {
        if (!film.length) {
          since = now; cast = count();
          for (const k of m.parts) k.fold = null;
          bs.api = HUSH; bs.rng = U.rng(1); bs.block = null; bs.look = bs.look.slice();
          if (bs.h) bs.h = { ...bs.h, x: bs.h.x.slice(-TRAIL), y: bs.h.y.slice(-TRAIL), s: bs.h.s.slice(-TRAIL) };
          for (const l of ropes()) l.r = { ...l.r, x: l.r.x.slice(), y: l.r.y.slice(), px: l.r.px.slice(), py: l.r.py.slice() };
          shoot();
        } else load(dream);
        while (n-- > 0) { if (held) bs.daze = daze; bs.update(DT, alone); V.x = bs.core.x; V.y = bs.core.y; shoot(); }
        save(dream);
      } finally { AK.BossKit.dry = false; load(real); V.x = vx0; V.y = vy0; leave(); }
    };
    const able = () => bs.born && !bs.dying && !m.frozen && m.awake;
    // Каждый шаг игры: сверить фильм с жизнью и, если прицел заряжен, доснять. Разошлись (удар, приманка) — снять заново
    const follow = dt => {
      const ready = !!(G.focus && (G.focus.ready || G.focus.aim)), hold = bs.daze > 0 && bs.daze > daze - dt / 2;
      if (hold !== held) film.length = 0;
      held = hold; daze = bs.daze;
      mvx = (m.x - mx) / dt; mvy = (m.y + m.lift - my) / dt; mx = m.x; my = m.y + m.lift;
      if (film.length) {
        let off = !able() || count() !== cast;
        const n = m.parts.length;
        for (const i of [0, n >> 2, n >> 1, n - 1]) { const k = m.parts[i]; if (!off && k.alive && !k.ghost) { m.spot(k, 0, probe); off = Math.hypot(probe.x - k.x, probe.y - k.y) > DRIFT; } }
        if (off || !ready) film.length = 0;
        else while (film.length > 2 && since + DT < now) { film.shift(); since += DT; }
      }
      quota = ready ? WARM : FAR / DT; // в игре фильм растёт понемногу, чтобы кадр не дрогнул
      // доснимаем пачками по SHOTS шагов: откладывать и возвращать состояние дороже, чем сам шаг
      if (ready && able() && (!film.length || since + film.length * DT < now + FAR)) rehearse(SHOTS);
    };
    const probe = { x: 0, y: 0 }, cell = new Float32Array(CELL);
    // Центр кирпича k через t с — в out.x, out.y; остальное, что нужно shape, — в cell
    m.spot = (k, t, out) => {
      if (m.frozen) { cell.set([k.x, k.y, k.ang]); cell[3] = NaN; out.x = k.x; out.y = k.y; return; }
      if (!AK.BossKit.dry && able()) {
        const need = Math.ceil((now + Math.min(t, FAR) - since) / DT) + 2 - (film.length || 1), n = Math.min(need, quota);
        if ((!film.length || need > 0) && n > 0) { quota -= n; rehearse(film.length ? n : Math.max(n, 1)); }
      }
      if (film.length < 2) { cell.set([k.x + k.vx * t, k.y + k.vy * t, k.ang + k.w * t]); cell[3] = NaN; out.x = cell[0]; out.y = cell[1]; return; }
      const u = Math.max(0, (now + t - since) / DT), i = Math.min(Math.floor(u), film.length - 2), f = Math.min(u - i, 12), a = film[i], b = film[i + 1], j = k.at * CELL;
      for (let q = 0; q < CELL; q++) { let e = b[j + q] - a[j + q]; if (q === 2) e -= U.TAU * Math.round(e / U.TAU); cell[q] = a[j + q] + e * f; }
      out.x = cell[0]; out.y = cell[1];
    };
    // Его контур там же (после spot): out.v, out.orient
    m.shape = (k, out) => {
      const l = k.lin && cell[3] === cell[3] ? k.lin.l : k.local, [x, y, w, a, b, c, d, T, g] = cell, co = Math.cos(w), si = Math.sin(w), own = cell[3] === cell[3];
      const v = out.v = k.next || (k.next = new Float32Array(l.length));
      const thick = own && k.lin && T * g > 0;
      if (thick) AK.BossKit.slab(v, l, AK.BossKit.formOf(k.lin), a, b, c, d, T, g);
      for (let i = 0; i < l.length; i += 2) {
        const p = thick ? v[i] : own ? a * l[i] + b * l[i + 1] : l[i], q = thick ? v[i + 1] : own ? c * l[i] + d * l[i + 1] : l[i + 1];
        v[i] = x + p * co - q * si; v[i + 1] = y + p * si + q * co;
      }
      out.circle = k.circle; out.orient = own && k.lin ? (a * d - b * c < 0 ? -k.lin.o : k.lin.o) : k.orient;
    };
    return m;
  }

  AK.Mini = { create };
})(window.AK);
