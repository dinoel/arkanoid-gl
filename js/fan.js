'use strict';
// Вентилятор — машина обычных уровней (gear.js) и головоломок (levels.js). Дует широкой струёй: мяч в ней не
// разгоняется, а сворачивает по ветру; лаву, бомбы, бонусы, самородки, монстров и дым несёт. На обычном уровне стоит
// у стены под кирпичами и водит струёй вверх-вниз; удар мяча — порыв: струя бьёт втрое сильнее, вентилятор
// поворачивается к треснувшим кирпичам и срывает их, а потом остывает и какое-то время не дует. В головоломке струя
// ровная: луч прицела (focus.js) гнётся в ней так же, как потом мяч; лампа группы выключает вентилятор или
// поворачивает его (turn).
(function (AK) {
  const { U, P, Gear } = AK;
  const { clamp, TAU } = U;
  const L = 16, RX = 704, T = 72;
  const rand = (a, b) => a + Math.random() * (b - a);

  const ACC = 1750;                  // px/s²: так ветер поворачивает мяч посередине струи
  const LEN = 600, HALF = 46;        // px: длина струи и полуширина у сопла
  const SWAY = 0.24;                 // рад: водит струёй
  const GUST = 2.4, GUST_K = 2.6;    // с: порыв; во сколько раз он сильнее
  const TIRED = 5;                   // с: остывает после порыва
  const RIP = 0.24, RIP_MAX = 6;     // с между сорванными кирпичами; сколько срывает один порыв
  const FLY = { cap: 0.55, gold: 0.6, bomb: 0.75, lava: 0.62, mob: 1.5, dust: 0.9 }; // как легко сносит: доля от ACC

  const Fan = AK.Fan = { ACC, GUST, TIRED, RIP_MAX, HALF };
  const api = () => Gear.api;
  const live = g => g.type === 'fan' && g.power > 0.02;

  // Ветер от вентилятора g в точке: ускорение вдоль струи, px/s². К краям струи и к её концу слабеет до нуля
  function gale(g, x, y) {
    const dx = x - g.x, dy = y - g.y, c = Math.cos(g.a), s = Math.sin(g.a), u = dx * c + dy * s;
    if (u < 0 || u > g.len) return 0;
    const w = g.half * (1 + 0.35 * u / g.len), e = 1 - ((dy * c - dx * s) / w) ** 2;
    return e <= 0 ? 0 : g.acc * g.power * e * Math.min(1, (g.len - u) / (g.len * 0.3));
  }
  // Сумма ветров в точке; false — тихо
  Fan.at = (G, x, y, out) => {
    let any = false;
    out[0] = out[1] = 0;
    for (const g of G.gears) {
      if (!live(g)) continue;
      const a = gale(g, x, y);
      if (a) { any = true; out[0] += a * Math.cos(g.a); out[1] += a * Math.sin(g.a); }
    }
    return any;
  };
  const w2 = [0, 0];
  // Мяч (или кончик луча прицела) в ветре: поворачивает, не меняя скорости. spare — против ветра мяч летит свободно:
  // в головоломке ветер, что дует в тупик, иначе запер бы там отскочивший мяч
  Fan.turn = (G, b, h, spare) => {
    if (!Fan.at(G, b.x, b.y, w2) || (spare && b.vx * w2[0] + b.vy * w2[1] < 0)) return false;
    const v = Math.hypot(b.vx, b.vy), x = b.vx + w2[0] * h, y = b.vy + w2[1] * h, n = Math.hypot(x, y) || 1;
    b.vx = x * v / n; b.vy = y * v / n;
    return true;
  };
  Fan.any = G => G.gears.some(live);
  // Как вентиляторы поведут струёй дальше, пока летит мяч (луч липкой ракетки, sticky.js): ahead(dt) — через шаг, back() —
  // всё как было. Куда их развернёт порыв, заранее не знаем. null — вентиляторов нет
  Fan.rehearse = G => {
    const list = G.gears.filter(g => g.type === 'fan' && !g.k.pz), was = list.map(g => [g.t, g.a, g.power, g.tired, g.gust]);
    return list.length ? {
      ahead(dt) {
        for (const g of list) {
          g.t += dt; g.tired = Math.max(0, g.tired - dt);
          const blow = g.gust > 0;
          if (blow && (g.gust -= dt) <= 0) { g.gust = 0; g.tired = TIRED; }
          sway(g, g.base + SWAY * Math.sin(g.t * 0.7 + g.seed), blow ? GUST_K : g.tired > 0 ? 0 : 1, dt);
        }
      },
      back() { list.forEach((g, i) => { [g.t, g.a, g.power, g.tired, g.gust] = was[i]; }); },
    } : null;
  };
  // Через сколько px (шагами step) прямой путь войдёт в какую-нибудь струю
  Fan.reach = (G, x, y, dx, dy, step) => {
    for (let s = step; s < 1000; s += step) for (const g of G.gears) if (live(g) && gale(g, x + dx * s, y + dy * s)) return s;
    return Infinity;
  };

  const drift = (G, o, k, dt) => { if (Fan.at(G, o.x, o.y, w2)) { o.vx += w2[0] * k * dt; o.vy += w2[1] * k * dt; } };
  // Всё, что не держится
  Fan.sweep = (G, dt) => {
    if (!Fan.any(G)) return;
    for (const u of G.powerups) if (!u.held && !u.inW) drift(G, u, FLY.cap, dt);
    for (const c of G.food) if (!c.pick && !c.inW) drift(G, c, FLY.gold, dt);
    for (const s of G.shots) drift(G, s, FLY.bomb, dt);
    for (const m of G.mobs) if (!m.dead) drift(G, m, FLY.mob, dt);
    for (const g of G.gears) if (g.type === 'lava') for (const d of g.drops) drift(G, d, FLY.lava, dt);
    for (const p of G.particles) if (p.type !== 7 && !p.tr) drift(G, p, FLY.dust, dt);
  };

  // Треснувший кирпич, до которого порыв достаёт; ближайший к вентилятору
  const loose = k => k.alive && !k.ghost && !k.boss && !k.gear?.k && !AK.G.isFixed(k) && (k.hp < k.maxHp || k.kind === 'glass');
  function prey(G, g) {
    let best = null, bd = g.len ** 2;
    for (const k of G.bricks) {
      if (!loose(k)) continue;
      const d = (k.x - g.x) ** 2 + (k.y - g.y) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }

  function sway(g, aim, want, dt) {
    const d = Math.atan2(Math.sin(aim - g.a), Math.cos(aim - g.a));
    g.a += d * (1 - Math.exp(-dt * (g.gust > 0 ? 9 : 3)));
    g.power += (want - g.power) * (1 - Math.exp(-dt * (g.gust > 0 ? 8 : 2)));
  }
  function step(G, g, dt) {
    g.t += dt;
    const pz = g.k.pz;
    if (pz) { // головоломка: дует ровно; лампа включает или поворачивает сразу, а на вид — плавно
      const flip = AK.Puzzle.live(G, pz.group);
      g.a = g.base + (pz.turn && flip ? pz.turn : 0);
      g.power = pz.turn ? 1 : (pz.run !== false) !== flip ? 1 : 0;
    } else {
      g.tired = Math.max(0, g.tired - dt);
      let aim = g.base + SWAY * Math.sin(g.t * 0.7 + g.seed), want = g.tired > 0 ? 0 : 1;
      if (g.gust > 0) {
        g.gust -= dt;
        want = GUST_K;
        const k = g.left > 0 ? prey(G, g) : null;
        if (k) aim = Math.atan2(k.y - g.y, k.x - g.x);
        const near = k && Math.abs(Math.atan2(Math.sin(aim - g.a), Math.cos(aim - g.a))) < 0.12;
        if (near && (g.rip -= dt) <= 0) {
          g.rip = RIP; g.left--;
          api().destroy(k, Math.cos(g.a) * 620, Math.sin(g.a) * 620, 520, false, { x: k.x - Math.cos(g.a) * k.rad, y: k.y - Math.sin(g.a) * k.rad });
        }
        if (g.gust <= 0) { g.gust = 0; g.tired = TIRED; }
      }
      sway(g, aim, want, dt);
    }
    g.spin += (g.power - g.spin) * (1 - Math.exp(-dt * 4));
    g.rot += dt * (0.6 + 17 * g.spin);
    const da = g.a - g.shown;
    g.shown += da * (1 - Math.exp(-dt * 12));
    // свист, когда мяч влетает в струю
    if (g.power > 0.3) for (const b of G.balls) {
      const inside = !b.stuck && gale(g, b.x, b.y) > 0;
      if (inside && b.gale !== g) { b.gale = g; api().sfx('whoosh', api().pan(b.x), g.gust > 0); } else if (!inside && b.gale === g) b.gale = null;
    }
  }

  Gear.add('fan', {
    hint: () => AK.T('The wind bends the ball. Hit the fan for a gust'),
    build(out, rng, { q, has }) {
      const side = rng.chance(0.5) ? 1 : -1, r = 28 * q, x = side > 0 ? L + 32 * q : RX - 32 * q, y = has('cannon') ? 570 : 610;
      out.specs.push({ x, y, ang: 0, key: [740, 0], t: 0, prio: 9, kind: 'fan', hp: 1, circle: r, local: P.ngon(20, r), gear: { type: 'fan', side, base: side > 0 ? -0.12 : Math.PI + 0.12, q } });
      out.zones.push({ x0: side > 0 ? L : x - r - 6, x1: side > 0 ? x + r + 6 : RX, y0: y - r - 26, y1: y + r + 26 });
    },
    start(G, g) {
      const a = g.base ?? g.k.ang;
      Object.assign(g, { base: a, a, shown: a, len: g.len || LEN, half: g.half || HALF * g.q, acc: g.acc || ACC, power: g.k.pz ? 0 : 0.2, spin: 0, rot: g.seed, gust: 0, tired: 0, rip: 0, left: 0 });
      if (g.k.pz) step(G, g, 0);
    },
    step,
    hit(G, g, k, ball) {
      if (!ball || k.pz || g.gust > 0 || g.tired > 0 || G.state !== 'play') return;
      Object.assign(g, { gust: GUST, rip: 0.3, left: RIP_MAX });
      const A = api();
      A.sfx('gust', A.pan(g.x), GUST);
      A.shake(4);
      A.wave(g.x + Math.cos(g.a) * 40, g.y + Math.sin(g.a) * 40, 110);
    },
  });
})(window.AK);
