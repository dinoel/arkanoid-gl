'use strict';
// Невод «Морской кавалерии» (cavalry.js): двое держат между собой сеть, она ловит выстрелы, а строй прячется за ней.
//   Тех, кто держит, она тоже прикрывает: открываются они, как черепахи, на четвёртую долю — тогда и надо попасть.
//   Сбил одного — край падает, и сеть висит тряпкой на втором: проход открыт, и второй открыт тоже. Но из строя к упавшему краю ныряет другой.
//   Успел сбить и второго — сеть тонет; не успел — её подхватят и натянут снова. Отбитая жемчужина рвёт её сразу.
//   На своём выходе первая сеть ездит за катером, вторая прикрывает другую половину поля.
//   Генерала во второй трети боя сеть закрывает вместо пузыря: держат её запасные, а поймав три выстрела, она бросает их
//   обратно.
// Рисунок — в cavalry-acts-draw.js.
(function (AK) {
  const { U } = AK, C = AK.Cavalry, X = C.Acts, { clamp } = U;
  const OPEN = 2.55;                     // с этой доли такта и до его конца держащие открыты
  const HALF = 100, SAG = 46;            // px: полуширина невода; на столько он провисает
  const LOW = 540, UNDER = 170;          // px: высота, на которой его держат; настолько ниже генерала
  const CHASE = 120;                     // px/с: быстрее сеть за катером не едет
  const EDGE = 132;                      // px: ближе к стене её середина не подходит
  const WAIT = 0.8, QUICK = 0.3;         // долей: через сколько к упавшему краю кто-нибудь нырнёт; то же у генерала
  const MEND = 5;                        // долей: через сколько после прорыва натянут новую сеть
  const BARE = 4, SOON = 2;              // долей генерал открыт, когда сеть упала; за столько до конца уже тянут новую
  const CORD = 178;                      // px: длина висящей сети
  const WING = 36, SKIRT = 34;           // px: настолько сеть заходит за тех, кто её держит, и свисает перед ними
  const FULL = 3, SHAKE = 1.5;           // столько выстрелов терпит сеть генерала; столько долей она дрожит, прежде чем бросить их
  const SPREAD = 178;                    // px: насколько разойдутся у воды брошенные выстрелы — между ними катер проходит
  let api = null;
  X.initNet = a => { api = a; };

  // Высота сети в точке x (null — мимо): провисает, а от попадания выгибается вверх
  X.netAt = (n, x) => {
    const w = WING * n.cover, l = n.a.x - w, q = (x - l) / (n.b.x + w - l || 1), rim = 0.06 * (1 - n.cover);
    return n.a.loose || n.b.loose || q < rim || q > 1 - rim ? null : n.a.y + SKIRT * n.cover + (n.b.y - n.a.y) * q + (SAG * n.k - 34 * n.push) * 4 * q * (1 - q);
  };
  X.WING = WING; X.SKIRT = SKIRT;
  X.lifted = beat => (beat % 4 + 4) % 4 > OPEN; // на четвёртую долю держащие поднимают сеть и открываются
  X.tight = n => n.k > 0.6 && !n.a.loose && !n.b.loose; // натянута — ловит
  const lordOf = c => c.units.find(u => u.kind === 'g');
  // Сеть падает в море; кто уцелел — возвращается в строй
  function fall(c, n) {
    c.nets.splice(c.nets.indexOf(n), 1);
    c.torn.push({ ax: n.a.x, ay: n.a.y, bx: n.b.x, by: n.b.y, k: n.k, hang: n.hang, t: 0 });
    for (const u of [n.a, n.b, n.mate]) if (u) u.net = null;
    c.netRest = MEND;
    const lord = lordOf(c); if (lord && lord.stage === 1) { lord.bare = BARE; lord.arm = 0; c.netRest = 0; }
  }
  const free = u => u.kind === 'l' && u.alive && !u.wait && !u.ride && !u.arm && !u.drop && !u.net;
  const nearest = (all, x, y) => all.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  // Свободные всадники; у генерала запасные не кончаются: некому держать — въезжают новые
  function hands(c, lord, need) {
    const all = c.units.filter(free);
    if (lord && all.length < need && !c.units.some(u => u.kind === 'l' && u.wait > 0)) for (const s of [-1, 1]) { const g = c.groups[1]; Object.assign(C.recruit(c, g, c.extra++ % g.who.length), { wait: 0.6, x: 360 + s * 420, y: 380 }); }
    return all.length < need ? [] : all;
  }
  function slip(G, c, n, s) { // держащего сбили: край падает
    const u = n[s];
    n[s] = { loose: true, x: u.x, y: u.y, vx: u.vx * 0.4, vy: 40 }; n.open = false; n.kept = []; n.shake = 0;
    n.rest = lordOf(c) ? QUICK : WAIT;
    if (!c.slipped && !G.demo && !(n.a.loose && n.b.loose)) { c.slipped = true; AK.UI.banner(AK.T('ONE MORE!'), AK.T('Hit the other one before they pick it up'), 1.6); }
  }
  // Упавший край качается на втором, как на верёвке
  function swing(e, by, dt) {
    e.vy += 1100 * dt; e.vx *= Math.exp(-dt * 1.6); e.vy *= Math.exp(-dt * 1.6); e.x += e.vx * dt; e.y += e.vy * dt;
    const dx = e.x - by.x, dy = e.y - by.y, l = Math.hypot(dx, dy) || 1;
    if (l > CORD) { const nx = dx / l, ny = dy / l, v = (e.vx - by.vx) * nx + (e.vy - by.vy) * ny; e.x = by.x + nx * CORD; e.y = by.y + ny * CORD; if (v > 0) { e.vx -= v * nx; e.vy -= v * ny; } }
  }
  // Где сети быть: первая едет за катером, вторая держит другую половину поля, сеть генерала — под ним
  function steer(G, c, n, lord, dt) {
    if (lord) { n.x = lord.x; n.y = lord.y + UNDER; return; }
    const first = c.nets.find(q => q !== n && q.slot === 0);
    if (n.slot && first) { if (Math.abs(first.x - 360) > 60) n.side = first.x < 360 ? 1 : -1; }
    const to = clamp(n.slot ? 360 + (n.side || 1) * 176 + 40 * Math.sin(c.beat * 0.3) : G.paddle.x, EDGE, 720 - EDGE);
    if (!n.a.loose && !n.b.loose) { n.v += (clamp((to - n.x) * 1.6, -CHASE, CHASE) - n.v) * (1 - Math.exp(-dt * 3)); n.x += n.v * dt; }
    const by = first && n.slot ? Math.exp(-(((first.x - n.x) / 190) ** 2)) : 0; // разъезжаются на разной высоте
    n.y = LOW + 10 * Math.sin(c.beat * 0.3 + n.slot) - 78 * by;
  }
  X.nets = (G, c, dt, beats) => {
    const lord = lordOf(c), max = lord ? Number(lord.stage === 1 && lord.bare <= SOON) : c.units.length > 3 || c.more ? Math.min(c.act.nets || 0, Math.max(1, Math.floor((c.units.length - 1) / 3))) : 0;
    c.netRest = Math.max(0, c.netRest - beats);
    for (const n of c.nets.slice()) {
      for (const s of ['a', 'b']) if (!n[s].loose && !n[s].alive) slip(G, c, n, s);
      if (n.a.loose && n.b.loose) { api.sfx('unbubble', api.pan(n.a.x)); fall(c, n); continue; }
      if (c.nets.indexOf(n) >= max) { fall(c, n); continue; }
      steer(G, c, n, lord, dt);
      const s = n.a.loose ? 'a' : n.b.loose ? 'b' : null;
      if (s) {
        const e = n[s]; swing(e, n[s === 'a' ? 'b' : 'a'], dt);
        if (n.mate && !n.mate.alive) { n.mate = null; n.rest = WAIT; }
        if (!n.mate && (n.rest -= beats) <= 0) { n.mate = nearest(hands(c, lord, 1), e.x, e.y) || null; if (n.mate) n.mate.net = n; }
        if (n.mate && Math.hypot(n.mate.x - e.x, n.mate.y - e.y) < 26) { n[s] = n.mate; n.mate = null; api.sfx('rear'); }
      } else n.open ||= Math.hypot(n.a.x - n.x + HALF, n.a.y - n.y) < 44 && Math.hypot(n.b.x - n.x - HALF, n.b.y - n.y) < 44;
      n.hang += ((s ? 1 : 0) - n.hang) * (1 - Math.exp(-dt * (s ? 9 : 6)));
      n.cover += ((s || !n.open || X.lifted(c.beat) ? 0 : 1) - n.cover) * (1 - Math.exp(-dt * 18));
      n.k += ((s ? 0 : n.open ? 1 : 0.12) - n.k) * (1 - Math.exp(-dt * 7)); n.push *= Math.exp(-dt * 7); n.glow *= Math.exp(-dt * 3);
      if (n.shake > 0 && (n.shake -= beats) <= 0) fling(G, c, n);
      if (lord && lord.bubble > 0 && n.k > 0.9) { // пузырь больше не нужен
        lord.bubble = 0; lord.pop = 1; api.sfx('bubble', api.pan(lord.x));
        if (!c.netted && !G.demo) { c.netted = true; AK.UI.banner(AK.T('UNDER THE NET'), AK.T('A pearl tears it. Or hit both riders'), 2); }
      }
    }
    if (!c.netRest && c.nets.length < max) {
      const slot = c.nets.some(n => n.slot === 0) ? 1 : 0, x = lord ? lord.x : slot ? (c.nets[0].x < 360 ? 536 : 184) : clamp(G.paddle.x, EDGE, 720 - EDGE), all = hands(c, lord, 2);
      if (!all.length) return;
      const pick = to => { const u = nearest(all, to, LOW); all.splice(all.indexOf(u), 1); return u; };
      const n = { a: pick(x - HALF), b: pick(x + HALF), mate: null, slot, x, y: LOW, v: 0, side: 0, k: 0, cover: 0, hang: 0, push: 0, glow: 0, at: 0.5, open: false, rest: 0, kept: [], shake: 0 };
      n.a.net = n; n.b.net = n; c.nets.push(n); c.netRest = 3;
    }
  };
  // Куда плывёт тот, кто держит сеть или спешит её подхватить
  X.netGoal = u => {
    const n = u.net;
    if (u === n.mate) { const e = n.a.loose ? n.a : n.b; return { x: e.x, y: e.y, k: 80, d: 15 }; }
    return { x: n.x + (u === n.a ? -HALF : HALF), y: n.y, k: 40, d: 12 };
  };
  // Поймано слишком много: сеть бросает выстрелы обратно, веером вокруг катера
  function fling(G, c, n) {
    const p = G.paddle, v = c.act.lance * 0.9, all = n.kept; n.kept = []; n.push = -1.1;
    all.sort((a, b) => a.at - b.at).forEach((q, i) => {
      const x = n.a.x + (n.b.x - n.a.x) * q.at, y = (X.netAt(n, x) ?? n.y) + 16, to = clamp(p.x + (i - (all.length - 1) / 2) * SPREAD, -60, 780);
      c.foes.push({ kind: 'lance', from: 'net', x, y, vx: (to - x) / ((p.y - y) / v), vy: v, t: 0, r: 8, up: false, through: 0, seen: new Set() });
    });
    api.sfx('lance', false, api.pan(n.x));
  }
  // Выстрел (или жемчужина) в точке x, y: какая сеть его ловит
  const meets = (c, x, y) => c.nets.find(n => { const h = X.tight(n) ? X.netAt(n, x) : null; return h !== null && y < h + 8 && y > h - 18; });
  X.caught = (G, c, b) => {
    const n = meets(c, b.x, b.y); if (!n) return false;
    n.push = n.glow = 1; n.at = (b.x - n.a.x) / (n.b.x - n.a.x); api.sfx('net', api.pan(b.x));
    if (lordOf(c) && n.kept.length < FULL) {
      n.kept.push({ at: n.at });
      if (n.kept.length === FULL) { n.shake = SHAKE; if (!c.flung && !G.demo) { c.flung = true; AK.UI.banner(AK.T('THEY ARE COMING BACK'), AK.T('Three shots in the net, and it throws them at you'), 1.8); } }
    }
    return true;
  };
  X.rip = (c, f) => {
    const n = meets(c, f.x, f.y); if (!n) return;
    api.sparks(f.x, f.y, 16, C.GOLD, 300); api.sfx('unbubble', api.pan(f.x)); fall(c, n);
  };
})(window.AK);
