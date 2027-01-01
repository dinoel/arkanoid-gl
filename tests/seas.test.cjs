'use strict';
// node --test tests/seas.test.cjs — моря «Классики» (seas.js): что в каком море появляется, нарисованные уровни, вторая
// стена, злость босса и щедрость на бонусы.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const BOSSES = ['serpent', 'galleon', 'jelly', 'manta', 'phoenix', 'colossus', 'nautilus', 'gorgon', 'angler', 'sun'];
const HANDS = [1, 2, 3, 5, 6, 7, 9, 10, 11];
// Уровень lv в игре; мяч стоит в углу, чтобы ничего не задел
function level(lv, { seed = 5, big = true, water = false } = {}) {
  const AK = game(seed, { water }), G = AK.G;
  G.big = big;
  G.newGame(seed, false, lv, 'classic');
  frames(G, 1);
  G.state = 'play';
  const b = G.balls[0];
  b.stuck = false;
  const park = () => { G.dry = 0; Object.assign(b, { x: 40, y: 860, vx: 0, vy: -1, w: 0 }); };
  park();
  return { AK, G, b, park };
}
const live = G => G.bricks.filter(k => k.alive && !G.isFixed(k));
const span = k => (k.circle ? [k.x - k.circle, k.y - k.circle, k.x + k.circle, k.y + k.circle] : k.world.reduce((m, v, i) => { const a = i % 2; m[a] = Math.min(m[a], v); m[a + 2] = Math.max(m[a + 2], v); return m; }, [1e9, 1e9, -1e9, -1e9]));

test('боссы идут по порядку морей, на втором круге — снова', () => {
  const AK = game(1), G = AK.G;
  const meet = (level, kind) => { AK.Boss.only = kind; G.newGame(3, false, level, 'classic'); frames(G, 0.1); return G.boss.name; };
  const names = BOSSES.map(k => meet(4, k));
  assert.equal(new Set(names).size, 10);
  for (let i = 0; i < 12; i++) assert.equal(meet((i + 1) * 4, null), names[i % 10], 'море ' + (i + 1));
});

test('каждое море приносит новое: кирпичи и машины не раньше своего моря', () => {
  const { Seas } = game(1);
  assert.equal(Seas.LIST.length, 10);
  const first = {};
  for (let lv = 1; lv <= 40; lv++) for (const k of [...Seas.at(lv).kinds, ...(Seas.at(lv).gears || [])]) first[k] = first[k] || Math.ceil(lv / 4);
  assert.ok(first.steel >= 8, 'сталь в море ' + first.steel);
  assert.deepEqual([first.bumper, first.fan, first.lava, first.press, first.maker, first.cannon], [2, 4, 5, 6, 7, 8]);
  for (let sea = 1; sea <= 9; sea++) {
    const a = Seas.at(sea * 4 - 3), z = sea > 1 ? Seas.at(sea * 4 - 7) : null, gears = s => [0, 1, 2].flatMap(i => Seas.at((s - 1) * 4 + 1 + i).gears || []);
    const fresh = !z || [...a.kinds].some(k => !z.kinds.has(k)) || [...a.mobs].some(k => !z.mobs.has(k)) || a.saucer !== z.saucer || gears(sea).some(k => first[k] === sea);
    assert.ok(fresh, 'море ' + sea + ' ничем не отличается');
  }
});

test('не больше трёх затей на уровень, а новый монстр прилетает с первого же уровня своего моря', () => {
  const { Seas } = game(1);
  for (let lv = 1; lv <= 40; lv++) {
    const o = Seas.at(lv);
    if (o.saucer) assert.ok(o.gears.length + o.events.length <= 2, 'уровень ' + lv);
  }
  for (const lv of [9, 21, 33]) assert.ok(Seas.at(lv).saucer, 'уровень ' + lv);
});

test('в игре уровни собраны только из того, что уже появилось', () => {
  const AK = game(1), G = AK.G;
  for (let lv = 1; lv <= 39; lv++) {
    if (lv % 4 === 0) continue;
    for (const big of [true, false]) {
      G.big = big;
      G.newGame(lv * 7, false, lv, 'classic');
      const at = AK.Seas.at(lv);
      for (const k of G.bricks) if (!k.gear) assert.ok(at.kinds.has(k.kind) || ['normal', 'strong'].includes(k.kind), `уровень ${lv}: ${k.kind}`);
      for (const g of G.gears) assert.ok(at.gears.includes(g.type), `уровень ${lv}: машина ${g.type}`);
    }
  }
});

test('скорость растёт от моря к морю, но не бесконечно', () => {
  const { Seas } = game(1);
  for (let sea = 2; sea <= 10; sea++) assert.ok(Seas.at(sea * 4 - 3).speed > Seas.at(sea * 4 - 7).speed, 'море ' + sea);
  assert.ok(Seas.at(400).speed <= 660);
});

test('мяч разгоняется, пока в игре, а упущенный начинает сначала; ракетка от моря к морю уже', () => {
  const { G, b, park } = level(9), v0 = G.targetSpeed();
  frames(G, 80, park);
  assert.ok(G.targetSpeed() > v0 * 1.2, `${Math.round(v0)} → ${Math.round(G.targetSpeed())}`);
  Object.assign(b, { y: 985, vy: 600 });
  frames(G, 0.5);
  assert.ok(G.targetSpeed() < v0 * 1.02, 'после потери: ' + Math.round(G.targetSpeed()));
  const wide = lv => { const { G: H, park: p } = level(lv); frames(H, 1, p); return H.paddle.hw; };
  assert.ok(wide(1) > wide(13) * 1.05 && wide(13) > wide(37) * 1.1);
});

test('огонь — заряд: один мяч из всех прожигает три кирпича, гаснет и дальше отскакивает', () => {
  const { G, b, park } = level(9);
  for (const k of G.bricks) k.alive = false;
  // столбик из прочных кирпичей, и ещё один — чтобы уровень не кончился
  const [far, ...col] = G.bricks.filter(k => k.circle && !k.gear).slice(0, 7);
  col.forEach((k, i) => Object.assign(k, { alive: true, kind: 'strong', hp: 2, maxHp: 2, armor: null, motion: null, food: false, circle: 25, x: 300, bx: 300, y: 560 - i * 60, by: 560 - i * 60, dirty: true }));
  Object.assign(far, { alive: true, kind: 'normal', motion: null, x: 660, bx: 660, y: 100, by: 100, dirty: true });
  const other = Object.assign({}, b, { x: 60, y: 300, trail: [] });
  G.balls.push(other);
  give(G, 'fire', () => { park(); Object.assign(other, { x: 60, y: 300, vx: 0, vy: -1 }); });
  assert.ok(G.lit(b) && !G.lit(other), 'горит только нижний');
  assert.equal(b.heat, 3);
  G.balls = [b]; G.gravity = false;
  Object.assign(b, { x: 300, y: 640, vx: 0, vy: -600, w: 0 });
  frames(G, 2, () => b.vy > 0);
  assert.equal(col.filter(k => !k.alive).length, 3, 'прожёг три');
  assert.ok(!G.lit(b) && b.vy > 0, 'погас и отскочил');
});

test('мультимяч делит один мяч, и больше четырёх не бывает', () => {
  const { G, park } = level(9), hold = () => { park(); for (const q of G.balls.slice(1)) Object.assign(q, { y: 300, vx: 0, vy: -1 }); G.balls.forEach((q, i) => { if (i) q.x = 60 + i * 30; }); };
  for (const k of G.bricks) k.ghost = true;
  give(G, 'multi', hold);
  assert.equal(G.balls.length, 3);
  give(G, 'multi', hold);
  assert.equal(G.balls.length, 4);
});

test('нарисованные уровни: в поле, не налезают друг на друга и на машины', () => {
  for (const lv of HANDS) for (const big of [true, false]) {
    const { G } = level(lv, { big }), list = G.bricks.filter(k => k.alive).map(k => [k, span(k)]);
    for (const [k, r] of list) assert.ok(r[0] >= 15 && r[2] <= 705 && r[1] >= 60 && r[3] <= 640, `уровень ${lv}, ${big ? 'телефон' : 'компьютер'}: ${r.map(Math.round)} ${k.kind}`);
    // прямоугольники не пересекаются больше чем на пару px; круги и дуги — по расстоянию между центрами
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const [a, p] = list[i], [b, q] = list[j], w = Math.min(p[2], q[2]) - Math.max(p[0], q[0]), h = Math.min(p[3], q[3]) - Math.max(p[1], q[1]);
      if (a.circle && b.circle) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.circle + b.circle - 2, `уровень ${lv}: круги`);
      else if (!a.circle && !b.circle && !a.motion && !b.motion && a.world.length === 8 && b.world.length === 8) assert.ok(w < 2 || h < 2, `уровень ${lv}: кирпичи ${p.map(Math.round)} и ${q.map(Math.round)}`);
    }
  }
});

test('первый уровень: любой удар по нижнему краю поджигает всю чашу', () => {
  for (const big of [true, false]) {
    const { G, park } = level(1, { big }), n0 = live(G).length;
    const k = live(G).filter(o => o.kind === 'explosive').sort((a, b) => b.y - a.y)[0];
    Object.assign(G.balls[0], { x: k.x, y: span(k)[3] + 20, vx: 0, vy: -600 });
    frames(G, 0.15);
    frames(G, 4, park);
    assert.ok(live(G).length < n0 * 0.72, `осталось ${live(G).length} из ${n0}`);
  }
});

test('вторая стена: приезжает, когда от первой осталась половина, и ничего не зажимает', () => {
  for (const lv of [3, 7, 11, 14, 18]) for (const big of [true, false]) {
    const { AK, G, park } = level(lv, { big }), first = live(G), next = G.wave.next.length;
    assert.ok(next > 5, 'есть вторая стена');
    const rest = G.more ? G.more.n + G.more.rest : 0; // столько ещё принесёт море, когда разбита и вторая
    assert.equal(rest > 5, lv > 12, `уровень ${lv}: сделанному вручную хватает двух стен`);
    assert.equal(AK.Seas.coming(G), next + rest);
    frames(G, 3, park);
    assert.equal(G.wave.next.length, next, 'сама не приезжает');
    first.sort((a, b) => (a.x * 13 + a.y * 7) % 101 - (b.x * 13 + b.y * 7) % 101).slice(0, Math.ceil(first.length * 0.6)).forEach(k => { k.alive = false; });
    frames(G, 0.3, park);
    assert.equal(AK.Seas.coming(G), rest, 'поехала');
    frames(G, 2.5, park);
    assert.equal(G.wave.run, false, 'встала');
    const add = live(G).filter(k => !first.includes(k)), old = live(G).filter(k => first.includes(k));
    assert.ok(add.length >= next * 0.8, `уровень ${lv}: ${add.length} из ${next}`);
    for (const k of live(G)) { const r = span(k); assert.ok(r[1] >= 60 && r[3] < 700, `уровень ${lv}: ${r.map(Math.round)}`); assert.ok(!k.oy, 'сдвиг вошёл в место'); }
    if (old.length) assert.ok(Math.min(...old.map(k => span(k)[1])) - Math.max(...add.filter(k => !k.motion).map(k => span(k)[3])) > -2, `уровень ${lv}: стены не налезают`);
    if (!rest) continue;
    for (const k of live(G)) k.alive = false;
    frames(G, 0.3, park);
    assert.ok(G.more.fly?.length > 5, `уровень ${lv}: море принесло ${G.more.fly?.length}`);
    assert.equal(G.state, 'play');
  }
});

test('уровень с двумя стенами не кончается, пока вторая не разбита', () => {
  const { G, park } = level(3);
  for (const k of live(G)) k.alive = false;
  frames(G, 0.5, park);
  assert.notEqual(G.state, 'clear');
  assert.ok(live(G).length > 5, 'вторая стена на месте');
});

test('босс: победа приносит жизнь, а капсулы с жизнью из кирпичей не падают', () => {
  const { G, park } = level(4, { water: true }), lives = G.lives;
  for (let i = 0; i < 60 * 6 && !G.boss.born; i++) { park(); G.update(1 / 60); }
  for (let i = 0; i < 60 * 30 && G.state !== 'clear'; i++) {
    park(); G.invul = 9;
    const c = G.boss && G.boss.core;
    if (c && c.alive && i % 6 === 0) Object.assign(G.balls[0], { x: c.x, y: c.y + c.rad + 14, vx: 0, vy: -700 });
    G.update(1 / 60);
  }
  assert.equal(G.state, 'clear');
  assert.equal(G.lives, lives + 1);
});

test('босс на половине жизни злится — один раз', () => {
  const { AK, G, park } = level(4);
  const said = [], was = AK.UI.banner;
  AK.UI.banner = (t, ...a) => { said.push(t); was && was(t, ...a); };
  frames(G, 6, park);
  assert.equal(G.boss.mad, false);
  for (const k of G.boss.parts) if (k.alive && k !== G.boss.core) k.hp = k.hp > 1 ? 1 : k.hp;
  G.boss.core.hp = Math.max(1, Math.floor(G.boss.core.maxHp * 0.3));
  frames(G, 3, park);
  assert.equal(G.boss.mad, true);
  assert.ok(G.boss.fury > 0.8);
  assert.equal(said.filter(t => /FURIOUS/.test(t)).length, 1);
});

const give = (G, type, park) => {
  G.powerups.push({ type, x: G.paddle.x, y: G.paddle.y - 14, vx: 0, vy: 120, a: 0, t: 0 });
  frames(G, 0.3, park);
};
test('лазер и огонь не горят вместе, а жизнь из кирпичей не выпадает', () => {
  const { G, b, park } = level(9), take = type => give(G, type, park);
  take('laser');
  assert.ok(G.pw.laser > 0 && !G.lit(b));
  take('fire');
  assert.ok(G.lit(b) && !(G.pw.laser > 0));
  take('laser');
  assert.ok(G.pw.laser > 0 && !G.lit(b));
  // горящий мяч летит сквозь стену из одних капсул
  const seen = new Set();
  for (const seed of [1, 2, 3, 4]) {
    const { G: H } = level(10, { seed });
    for (const k of live(H)) { k.kind = 'crystal'; k.hp = 1; k.armor = 0; }
    Object.assign(H.balls[0], { x: 200 + seed * 60, y: 600, vx: 90, vy: -600 });
    frames(H, 4, () => { for (const q of H.balls) q.heat = 3; for (const u of H.powerups) seen.add(u.type); });
  }
  assert.ok(seen.size >= 3, [...seen].join());
  assert.ok(!seen.has('life'));
});
