'use strict';
// Стойкость кирпичей: броню сбивает первый удар, и ни один кирпич не приходится бить без конца.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const MAX_HITS = 4; // больше ни один кирпич не берёт, с какой стороны ни бей
const SOFT = k => k.kind !== 'steel' && !k.pz && !k.boss;

// Мяч летит в кирпич снизу, пока тот не разобьётся; возвращает число ударов
function pound(AK, k) {
  const { G } = AK, b = G.balls[0];
  let hits = 0;
  while (k.alive && hits < 20) {
    G.state = 'play'; G.dry = 0;
    Object.assign(b, { stuck: false, x: k.x, y: k.y + k.rad + b.r + 6, vx: 0, vy: -520, wet: 0 });
    k.flash = 0;
    const hit = frames(G, 0.5, () => !k.alive || k.flash > 0.3);
    assert.ok(hit, 'мяч долетел до кирпича');
    hits++;
  }
  return hits;
}
// Кирпич с бронёй снизу, одинокий и неподвижный; второй, далеко в углу, держит уровень
function shielded(hp) {
  const AK = game(3), { G } = AK;
  AK.Gear.only = []; // без машин
  G.newGame(7, false, 7, 'classic');
  frames(G, 1);
  const [k, rest] = G.bricks.filter(q => q.alive && !q.motion && !q.circle && q.n === 4);
  const put = (q, x, y, kind, h) => {
    Object.assign(q, { x, y, bx: x, by: y, ang: 0, kind, hp: h, maxHp: h, food: false, armor: null });
    AK.P.transform(q.local, x, y, 0, q.world); AK.P.transform(q.inset, x, y, 0, q.worldIn);
  };
  put(k, 360, 300, 'armor', hp); put(rest, 60, 90, 'normal', 1);
  // рёбра ниже середины: у прямоугольника одно, у ромба два
  k.armor = [0, 1, 2, 3].map(i => (k.world[i * 2 + 1] + k.world[((i + 1) % 4) * 2 + 1]) / 2 > k.y + 3);
  const plates = k.armor.filter(Boolean).length;
  assert.ok(plates === 1 || plates === 2);
  G.bricks = [k, rest];
  return { AK, G, k, plates };
}

test('первый удар в броню сбивает её, дальше кирпич бьётся с той же стороны', () => {
  for (const hp of [1, 2]) {
    const { AK, G, k, plates } = shielded(hp), n = G.particles.filter(p => p.type === 7).length;
    assert.equal(n, 0);
    G.balls[0].stuck = false; G.state = 'play';
    Object.assign(G.balls[0], { x: k.x, y: k.y + k.rad + 20, vx: 0, vy: -520 });
    assert.ok(frames(G, 0.5, () => !k.armor), 'броня слетела');
    assert.equal(k.hp, hp, 'сам кирпич цел');
    assert.equal(G.particles.filter(p => p.type === 7).length, plates, 'пластины отлетают');
    assert.equal(pound(AK, k), hp, 'дальше — по удару на единицу прочности');
  }
});

test('кирпич, разбитый с открытой стороны, теряет броню вместе с собой', () => {
  const { G, k, plates } = shielded(1);
  G.destroyBrick(k, 0, 200, 400, false, 3, { x: k.x, y: k.y - 10 });
  assert.equal(k.armor, null);
  assert.equal(G.particles.filter(p => p.type === 7).length, plates);
});

test('на уровнях нет кирпичей, которые надо бить больше четырёх раз', () => {
  const seen = new Set();
  for (const mode of ['classic', 'mine']) for (let level = 1; level <= 33; level += 1) for (const seed of [1, 2]) {
    const AK = game(seed), { G } = AK;
    G.newGame(seed, false, level, mode);
    for (const k of G.bricks) {
      if (!SOFT(k)) continue;
      seen.add(k.kind);
      const most = k.hp + (k.armor ? 1 : 0) + (k.kind === 'regen' ? k.sap : 0);
      assert.ok(most <= MAX_HITS, `${mode}, уровень ${level}: ${k.kind} берёт ${most} ударов`);
      if (k.armor) assert.ok(k.armor.some(Boolean) && !k.armor.every(Boolean), 'броня закрывает не всё');
    }
  }
  for (const kind of ['strong', 'armor', 'regen']) assert.ok(seen.has(kind), kind + ' встречается');
});

test('живой кирпич зарастает не больше, чем позволено, и добивается четырьмя ударами', () => {
  for (const hp of [2, 3]) {
    const { AK, G, k } = shielded(hp);
    Object.assign(k, { kind: 'regen', armor: null, sap: hp > 2 ? 1 : 2, heal: 0 });
    let hits = 0;
    while (k.alive && hits < 9) { // бьём так редко, что он успевает зарасти
      Object.assign(G.balls[0], { stuck: false, x: k.x, y: k.y + k.rad + 20, vx: 0, vy: -520, wet: 0 });
      G.state = 'play'; G.dry = 0; k.flash = 0;
      assert.ok(frames(G, 0.5, () => !k.alive || k.flash > 0.3));
      hits++;
      Object.assign(G.balls[0], { x: 60, y: 700, vx: 0, vy: 0, stuck: true }); G.state = 'serve';
      for (let i = 0; i < 4 * 60 && k.alive; i++) G.update(1 / 60);
    }
    assert.ok(!k.alive && hits <= MAX_HITS, `прочность ${hp}: ударов ${hits}`);
  }
});
