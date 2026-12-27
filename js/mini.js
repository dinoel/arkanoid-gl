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

  // o: kind — кто; s — во сколько раз меньше; x, y — где стоит точка at его поля (или то, что вернёт anchor(bs));
  // hp — сколько ударов держит сердце; shot — во сколько раз медленнее снаряды; brass — насколько он латунный;
  // dark — насколько темнеет от него поле; init(bs) — настроить самого босса
  function create(G, o) {
    const s = o.s, bs = AK.Boss.make(o.kind, 4, U.rng(o.seed || 7), 0);
    bs.nobar = bs.void = true; bs.worth = null; // своей шкалы и ран у него нет: их считает этаж
    const m = Object.create(bs), at = o.at || [360, 280], ahead = { cx: 0, cy: 0, da: 0, dx: 0, dy: 0 };
    let ox = 0, oy = 0, ux = 0, uy = 0; // уровень = o + s · поле; u — скорость сдвига
    const X = x => ox + s * x, Y = y => oy + s * y, vx = x => (x - ox) / s, vy = y => (y - oy) / s;
    const settle = dt => {
      const a = o.anchor ? o.anchor(bs) : at, nx = m.x - s * a[0], ny = m.y + m.lift - s * a[1];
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
      settle(dt);
      for (const k of m.parts) {
        k.x = X(k.V.x); k.y = Y(k.V.y); k.dirty = true;
        k.vx = k.vx * s + ux; k.vy = k.vy * s + uy;
      }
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
    // Куда сдвинется кирпич k за t с: поворот на da вокруг (cx, cy) и сдвиг (dx, dy). Нужно лучу прицела (focus.js)
    m.ahead = (k, t) => {
      ahead.da = 0; ahead.dx = k.vx * t; ahead.dy = k.vy * t;
      if (o.ahead && !m.frozen) o.ahead(m, k, t, ahead);
      return ahead;
    };
    return m;
  }

  AK.Mini = { create };
})(window.AK);
