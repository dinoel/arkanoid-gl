'use strict';
// Замедление — съёмка с большей частотой, а не редкие кадры: каждый кадр — новое посчитанное состояние, а мир за то
// же время игры приходит туда же, куда пришёл бы на обычной скорости.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');
const SLOW = 0.1;

// «Маяк»: мяч летит вниз по свободному месту, ключ рассыпался, в воде круги
function scene(seed = 4) {
  const AK = game(seed, { water: true }), { G } = AK;
  G.newGame(3, false, 1, 'puzzle');
  G.input.x = 360;
  frames(G, 0.5);
  G.state = 'play';
  const b = G.balls[0];
  Object.assign(b, { stuck: false, precise: true, x: 360, y: 560, vx: 60, vy: 430, w: 0 });
  G.destroyBrick(G.focus.keys[0], 0, 0, 300, true, 0);
  AK.Water.splash(200, 930, 1, 14);
  frames(G, 0.1);
  return { AK, G, b };
}
const slow = G => { G.focus.slow = 1e9; };

for (const hz of [60, 100, 144]) test(`в замедлении мир движется в каждом кадре, ${hz} Гц`, () => {
  const { AK, G, b } = scene();
  slow(G);
  const d = G.debris.find(o => !(o.hold > 0)), fr = AK.Seabed.fronds[0], rotor = G.bricks.find(k => k.motion);
  const look = { ball: () => b.y, shard: () => d.y, rotor: () => rotor.ang, fish: () => G.fishes[0].ph,
    weed: () => fr.p[fr.n * 2 - 2], shore: () => AK.Water.shore[20], time: () => G.time };
  const path = Object.fromEntries(Object.keys(look).map(k => [k, [look[k]()]]));
  // кадр без шага физики возможен, только если кадров на экране больше, чем шагов (120 в секунду)
  let still = 0;
  const N = hz;
  for (let i = 0; i < N; i++) {
    const was = b.y;
    G.update(1 / hz);
    if (b.y === was) still++;
    for (const k in look) path[k].push(look[k]());
  }
  assert.ok(still <= Math.max(0, hz - 120) + 1, `кадров без движения: ${still} из ${N}`);
  for (const k of ['rotor', 'fish', 'weed', 'shore', 'shard']) {
    const p = path[k], moved = p.filter((v, i) => i && v !== p[i - 1]).length;
    assert.ok(moved >= N - still - 1, `${k}: сдвинулось в ${moved} кадрах из ${N}`);
  }
  // мяч: самый длинный сдвиг за кадр не больше, чем проходит за кадр + один шаг
  const v = Math.abs(b.vy) * SLOW, jump = Math.max(...path.ball.map((y, i, a) => (i ? Math.abs(y - a[i - 1]) : 0)));
  assert.ok(jump <= v * (1 / hz + 1 / 120) + 1e-6, `рывок ${jump.toFixed(2)} px`);
  assert.ok(Math.abs(path.time.at(-1) - path.time[0] - SLOW) < 1e-6, 'часы игры идут в 10 раз медленнее');
});

test('замедленный мир — тот же мир: за то же время игры он приходит туда же', () => {
  const T = 0.3, a = scene(), z = scene();
  slow(z.G);
  // рыбки плывут и толкают траву по-своему (случайные решения) — сравниваем без них
  for (const s of [a, z]) { s.G.fishes = []; s.AK.Water.drops = []; }
  frames(a.G, T); frames(z.G, T / SLOW);
  assert.ok(Math.abs(a.G.levelTime - z.G.levelTime) < 1e-6);
  const near = (x, y, eps, what) => assert.ok(Math.abs(x - y) < eps, `${what}: ${x.toFixed(3)} и ${y.toFixed(3)}`);
  near(a.b.x, z.b.x, 0.5, 'мяч x'); near(a.b.y, z.b.y, 1, 'мяч y');
  assert.equal(a.G.debris.length, z.G.debris.length);
  a.G.debris.forEach((d, i) => { near(d.y, z.G.debris[i].y, 4, 'осколок y'); near(d.x, z.G.debris[i].x, 4, 'осколок x'); });
  near(a.b.trail.length, z.b.trail.length, 3, 'хвост');
  const tail = b => Math.hypot(b.x - b.trail[0], b.y - b.trail[1]);
  near(tail(a.b), tail(z.b), 6, 'длина хвоста');
  near(a.G.paddle.y, z.G.paddle.y, 0.4, 'ракетка на воде');
  a.AK.Water.shore.forEach((y, i) => near(y, z.AK.Water.shore[i], 0.6, 'кромка ' + i));
  // трава ещё укладывается, и отдельный кончик может разойтись — сравниваем в среднем (дрожала бы — вышло бы 12 px)
  const apart = a.AK.Seabed.fronds.map((f, i) => {
    const g = z.AK.Seabed.fronds[i], j = f.n * 2 - 2;
    return Math.hypot(f.p[j] - g.p[j], f.p[j + 1] - g.p[j + 1]);
  });
  near(apart.reduce((q, v) => q + v, 0) / apart.length, 0, 3, 'кончики травы в среднем');
  // рябь: та же сила и под ракеткой, и от всплеска
  const force = s => Math.sqrt(s.AK.Water.frame().tex.reduce((q, v, i) => q + (i % 2 ? 0 : v * v), 0));
  const fa = force(a), fz = force(z);
  assert.ok(fz / fa > 0.8 && fz / fa < 1.25, `рябь ${fa.toFixed(2)} и ${fz.toFixed(2)}`);
});

test('рябь в замедлении перетекает, а не перескакивает', () => {
  const { AK, G } = scene();
  slow(G);
  const snap = () => Float32Array.from(AK.Water.frame().tex.filter((_, i) => i % 2 === 0));
  const step = [];
  let was = snap();
  for (let i = 0; i < 40; i++) {
    G.update(1 / 60);
    const now = snap();
    step.push(Math.sqrt(now.reduce((q, v, j) => q + (v - was[j]) ** 2, 0)));
    was = now;
  }
  const mean = step.reduce((q, v) => q + v, 0) / step.length;
  assert.ok(Math.max(...step) < mean * 2, `самый большой сдвиг ${Math.max(...step).toFixed(2)}, средний ${mean.toFixed(2)}`);
});

test('замедление длится 0,95 с экрана, потом ход прежний; музыкальные часы не отстают', () => {
  const { G, b } = scene();
  G.focus.slow = 0.95;
  const t0 = G.time, lag0 = G.lag;
  assert.ok(frames(G, 2, () => G.focus.slow === 0));
  const y = b.y;
  frames(G, 1 / 60);
  assert.ok(Math.abs(b.y - y) > 4, 'снова обычная скорость');
  assert.ok(Math.abs(G.time + G.lag - t0 - lag0 - 59 / 60) < 0.02, 'вместе с lag часы идут как настоящие');
  // после проигрыша заряженное замедление часы не держит
  G.focus.slow = 0.5; G.state = 'over';
  const t = G.time;
  frames(G, 0.5);
  assert.ok(Math.abs(G.time - t - 0.5) < 1e-9);
});

// Обычный уровень, где остались только заданные кирпичи: взрывчатка и, если надо, преграда перед ней.
// Мяч летит снизу вверх в первую бомбу.
function bombs(places, wall) {
  const { G, P } = game(5);
  G.newGame(2026, false, 1);
  G.state = 'play';
  const kinds = G.bricks.filter(k => !k.motion && !k.circle && k.n === 4);
  const put = (k, x, y, kind) => {
    Object.assign(k, { x, y, bx: x, by: y, ang: 0, kind, hp: 1, maxHp: 1, food: false });
    P.transform(k.local, x, y, 0, k.world); P.transform(k.inset, x, y, 0, k.worldIn);
    return k;
  };
  const keep = places.map(([x, y]) => put(kinds.pop(), x, y, 'explosive'));
  if (wall) keep.push(put(kinds.pop(), wall[0], wall[1], 'normal'));
  keep.push(put(kinds.pop(), 60, 100, 'normal')); // чтобы уровень не кончился
  for (const k of G.bricks) if (!keep.includes(k)) k.alive = false;
  frames(G, 1 / 60);
  const b = G.balls[0], aim = k => Object.assign(G.balls[0], { stuck: false, precise: true, x: k.x, y: k.y + 180, vx: 0, vy: -G.targetSpeed(), w: 0 });
  aim(keep[0]);
  return { G, b, keep, aim };
}

test('перед ударом в цепочку зарядов время плавно тормозит, взрыв идёт в замедлении, потом ход возвращается', () => {
  const { G, b, keep: [bomb] } = bombs([[360, 300], [425, 300], [295, 300]]);
  const pace = [];
  let hit = -1, boom = -1, glare = 0;
  for (let i = 0; i < 60 * 5; i++) {
    const y = b.y, alive = bomb.alive;
    G.update(1 / 60);
    pace.push(G.pace);
    if (hit < 0 && alive && bomb.alive) {
      const v = Math.abs(b.y - y) * 60 / (Math.hypot(b.vx, b.vy) * G.pace);
      assert.ok(v > 0.9 && v < 1.1, 'мяч летит ровно, кадр ' + i);
    }
    if (hit < 0 && !bomb.alive) hit = i;
    if (boom < 0 && G.waves.length) boom = i;
    if (G.waves.some(w => w.f / w.max < 0.3)) glare++;
  }
  assert.equal(pace[0], 1, 'издали — обычный ход');
  assert.ok(hit > 0 && pace[hit] < 0.3, `в момент удара ход ${pace[hit].toFixed(2)}`);
  assert.ok(boom > hit, 'сначала удар, потом взрыв');
  assert.ok(glare / 60 < 0.9, // три вспышки друг за другом
    `белая вспышка ${(glare / 60).toFixed(2)} с`);
  for (let i = boom; i < boom + 40; i++) assert.ok(pace[i] < 0.16, 'взрыв — в замедлении');
  for (let i = 1; i < pace.length; i++) assert.ok(pace[i] / pace[i - 1] > 0.8 && pace[i] / pace[i - 1] < 1.25, `плавно, кадр ${i}`);
  const slow = pace.filter(v => v < 1).length / 60;
  assert.ok(slow > 1.2 && slow < 2.8, `всё вместе ${slow.toFixed(2)} с`);
  assert.equal(pace.at(-1), 1);
});

test('замедление — редкость: один заряд и два подряд рвутся на обычном ходу, цепочка — не чаще раза в 45 секунд', () => {
  for (const places of [[[360, 300]], [[360, 300], [425, 300]]]) {
    const { G } = bombs(places);
    frames(G, 4, () => { assert.equal(G.pace, 1); });
    assert.ok(G.bricks.filter(k => k.alive).length === 1 && !G.explQ.length, 'но взорвалось всё');
  }
  const { G, keep, aim } = bombs([[360, 300], [425, 300], [295, 300]]);
  const again = () => {
    for (const k of keep.slice(0, 3)) Object.assign(k, { alive: true, hp: 1 });
    G.state = 'play'; aim(keep[0]);
    let low = 1;
    frames(G, 4, () => { low = Math.min(low, G.pace); });
    return low;
  };
  frames(G, 5);
  assert.equal(again(), 1, 'сразу после — без замедления');
  for (let i = 0; i < 45; i++) { G.dry = 0; G.balls.forEach(b => Object.assign(b, { x: 60, y: 600, vx: 0, vy: -1 })); frames(G, 1); }
  assert.ok(again() < 0.3, 'отдохнули — снова кино');
});

// Обычный уровень, от которого остался один кирпич; мяч летит прямо в него
function lastOne(seed, hp = 1) {
  const AK = game(seed), { G } = AK;
  G.newGame(seed, false, 1);
  frames(G, 0.5);
  G.state = 'play';
  const k = G.bricks.find(q => q.alive && !G.isFixed(q) && !q.motion);
  Object.assign(k, { kind: 'normal', armor: null, ghost: false });
  for (const q of G.bricks) if (q !== k) q.alive = false;
  k.hp = hp;
  const b = G.balls[0];
  Object.assign(b, { stuck: false, x: k.x, y: k.y + 260, vx: 0, vy: -520, w: 0 });
  return { AK, G, b, k };
}

test('последний кирпич уровня — всегда в замедлении, даже если недавно уже было', () => {
  for (const seed of [3, 4, 5]) {
    const { G, k } = lastOne(seed);
    G.slo.rest = 40;
    let before = 0, after = 0;
    frames(G, 4, () => { if (G.pace < 0.2) { if (k.alive) before++; else after++; } });
    assert.ok(!k.alive && G.state !== 'play', 'уровень пройден');
    assert.ok(before > 3, `мяч вползает в кирпич: ${before} кадров`);
    assert.ok(after / 60 > 0.5 && after / 60 < 1.5, `и видно, как тот разлетается: ${(after / 60).toFixed(2)} с`);
    assert.equal(G.pace, 1);
  }
});

test('не последний удар по последнему кирпичу время не тормозит', () => {
  const { G, k } = lastOne(3, 2);
  frames(G, 0.8, () => { assert.equal(G.pace, 1); });
  assert.equal(k.hp, 1);
});

test('уровень добит взрывом — взрыв в замедлении', () => {
  const { G, k } = lastOne(3);
  Object.assign(G.balls[0], { x: 60, y: 600, vx: 0, vy: -1 });
  G.explQ.push({ x: k.x + 40, y: k.y, t: 0.4 });
  let low = 1;
  frames(G, 3, () => { if (k.alive) low = G.pace; });
  assert.ok(!k.alive && low < 0.3, 'к взрыву время уже почти стоит: ' + low.toFixed(2));
});

test('взрывчатка за преградой или в стороне время не тормозит', () => {
  const chain = [[360, 300], [425, 300], [295, 300]];
  for (const [places, wall] of [[chain, [360, 330]], [chain, null]]) {
    const { G, b } = bombs(places, wall);
    if (!wall) b.x = 425 + 65; // пролетает мимо
    let top = 1e9;
    frames(G, 0.6, () => { assert.equal(G.pace, 1); top = Math.min(top, b.y); });
    assert.ok(wall ? top > 340 && top < 365 : top < 250, `мяч долетел до ${top.toFixed(0)}`);
  }
});

test('длинная цепочка взрывов не растягивает замедление без конца', () => {
  const { G, keep } = bombs(Array.from({ length: 11 }, (_, i) => [110 + i * 50, 300]));
  let slow = 0, run = 0, longest = 0;
  frames(G, 12, () => {
    if (G.pace < 0.5) { slow += 1 / 60; run += 1 / 60; } else run = 0;
    longest = Math.max(longest, run);
  });
  assert.ok(keep.slice(0, 11).every(k => !k.alive), 'сработали все');
  assert.ok(longest > 2 && longest < 3.5, `дольше всего ${longest.toFixed(2)} с`);
  assert.equal(G.pace, 1);
});

test('в замедлении верёвки боссов висят спокойно, а не дрожат', () => {
  for (const kind of ['jelly', 'manta', 'gorgon']) {
    const speed = slowed => {
      const { G, Boss } = game(8);
      Boss.only = kind;
      G.newGame(7, true, 8);
      frames(G, 5);
      const bs = G.boss, ropes = bs.r ? [bs.r] : (bs.tents || bs.snakes).map(o => o.r);
      if (slowed) Object.assign(G.slo, { hold: 1e9, used: -1e9, pace: 0.15 });
      let path = 0;
      const tip = r => [r.x[r.n] - r.x[0], r.y[r.n] - r.y[0]]; // относительно тела
      let was = ropes.map(tip);
      const T = 0.6, t0 = G.levelTime;
      while (G.levelTime - t0 < T) {
        if (slowed) G.slo.used = -1e9;
        G.update(1 / 60);
        ropes.forEach((r, i) => { const q = tip(r); path += Math.hypot(q[0] - was[i][0], q[1] - was[i][1]); was[i] = q; });
      }
      return path / ropes.length / T;
    };
    const a = speed(false), z = speed(true);
    assert.ok(z < a * 1.6 + 5, `${kind}: кончик ${a.toFixed(0)} px/с, в замедлении ${z.toFixed(0)}`);
  }
});
