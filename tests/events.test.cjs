'use strict';
// node --test tests/events.test.cjs — события моря (events.js) и кирпичи, которые море приносит (seas.js more).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames, park } = require('./headless.cjs');

// Уровень level, где вот-вот случится событие kind; мяч спрятан в углу
function at(kind, { level = 14, seed = 5, water = true } = {}) {
  const AK = game(seed, { water }), G = AK.G;
  G.big = true;
  AK.Events.only = kind;
  G.newGame(seed, false, level, 'classic');
  frames(G, 1);
  G.state = 'play'; G.balls[0].stuck = false; park(G);
  G.maybeDrop = () => {};
  if (kind) assert.ok(frames(G, 5, () => { park(G); return G.event; }), 'событие началось');
  return { AK, G, b: G.balls[0] };
}
const run = (G, secs, each) => frames(G, secs, () => { park(G); return each && each(); });
const alive = G => G.bricks.filter(k => k.alive && !G.isFixed(k)).length;

test('расписание: до 13-го уровня событий нет, а дальше ни одного пустого моря', () => {
  const { Seas, Events } = game(1), seen = new Set();
  for (let lv = 1; lv <= 40; lv++) {
    const { events, stage } = Seas.at(lv);
    if (lv < 14 || stage === 4) { assert.deepEqual([...events], [], 'уровень ' + lv); continue; }
    for (const k of events) assert.ok(Events.KINDS.includes(k), k);
    // новое событие приходит одно, чтобы его успели разглядеть
    const fresh = events.filter(k => !seen.has(k));
    assert.ok(fresh.length <= 1 && (!fresh.length || events.length === 1), 'уровень ' + lv);
    if (fresh.length) assert.equal(Seas.ahead(lv)[0], fresh[0], 'на карточке — первым');
    events.forEach(k => seen.add(k));
  }
  assert.equal(seen.size, Events.KINDS.length);
  for (let lv = 41; lv < 80; lv++) assert.equal(new Set(Seas.at(lv).events).size, lv % 4 ? (Seas.at(lv).dark ? 1 : 2) : 0, 'второй круг, уровень ' + lv);
});

test('на кораблях, в головоломках и в меню событий нет', () => {
  for (const [mode, level, demo] of [['mine', 1], ['puzzle', 3], ['classic', 14, true], ['classic', 16, true]]) {
    const AK = game(3), G = AK.G;
    G.newGame(3, !!demo, level, mode);
    assert.ok(!G.plan && !G.event, `${mode} ${level}`);
  }
});

test('в боях с боссами из событий — только пузыри с подарками, без мин, и не без конца', () => {
  for (const level of [4, 16]) {
    const { AK, G } = at(null, { level }), all = new Set();
    let times = 0, was = null;
    assert.ok(G.boss, 'босс');
    run(G, 90, () => {
      G.lives = 5; G.balls[0].y = 800; // у стенки повыше на мяч наползает змей: там кирпичи его свиты (escort.js)
      if (G.event && G.event !== was) { times++; assert.equal(G.event.kind, 'gifts'); }
      was = G.event;
      if (G.event) for (const o of G.event.list) all.add(o.what);
    });
    assert.ok(times >= 3 && times <= 5, `уровень ${level}: ${times}`);
    assert.deepEqual([...all].sort(), ['bonus', 'gold'], 'мин нет');
    assert.ok(!AK.Events.KINDS.includes('gifts'), 'в расписание морей не входит');
  }
});

test('каждое событие начинается и кончается само, и уровень после него цел', () => {
  const { KINDS } = game(1).Events;
  for (const kind of KINDS) {
    const { AK, G } = at(kind);
    assert.equal(G.event.kind, kind);
    assert.ok(run(G, 40, () => !G.event), kind + ' кончилось');
    assert.equal(G.state, 'play');
    assert.equal(AK.Water.lift, 0);
  }
});

test('пузыри: золото сбивает мяч, а мина сама взрывается у кирпичей', () => {
  const { G, b } = at('bubbles');
  const gold = G.event.list.find(q => q.what === 'gold'), mine = G.event.list.find(q => q.what === 'mine');
  run(G, 20, () => gold.y && gold.y < 800);
  G.food = [];
  Object.assign(b, { x: gold.x, y: gold.y + 50, vx: 0, vy: -400 }); b.free = true;
  frames(G, 0.3);
  assert.ok(gold.pop > 0 && G.food.length >= 3, 'золото высыпалось: ' + G.food.length);
  b.free = false;
  const n = alive(G);
  assert.ok(run(G, 25, () => mine.pop > 0));
  run(G, 1.5);
  assert.ok(alive(G) < n, 'мина разбила кирпичи');
});

test('шквал: молния бьёт кирпич, а ракетка под ней немеет', () => {
  const { G } = at('squall');
  assert.ok(run(G, 6, () => G.event?.bolt));
  const s = G.event.bolt, k = s.k, hp = k.hp;
  G.paddle.x = G.input.x = s.x; G.paddle.stun = 0;
  assert.ok(run(G, 2, () => G.paddle.stun > 0), 'задело');
  assert.ok(!k.alive || k.hp < hp || k.armor !== s.k.armor || Math.abs(k.x - s.x) >= 60, 'кирпич побит');
  // уйти успеваешь: от предупреждения до удара почти секунда
  assert.ok(run(G, 6, () => G.event?.bolt?.t < 0.1));
  const x = G.event.bolt.x; G.paddle.stun = 0; G.input.x = x < 360 ? 600 : 120;
  run(G, 1.4);
  assert.equal(G.paddle.stun, 0);
});

test('сундук: мяч от него отскакивает, с третьего удара — золото и бонус', () => {
  const { G, b } = at('chest', { level: 22 });
  run(G, 2);
  const e = G.event;
  assert.ok(e.y > 400 && e.y < 720, 'висит посередине: ' + e.y);
  for (let i = 3; i > 0; i--) {
    assert.equal(e.hp, i);
    Object.assign(b, { x: e.x, y: e.y + 90, vx: 0, vy: -600, w: 0 }); b.free = true;
    assert.ok(frames(G, 1, () => e.hp < i), 'удар ' + (4 - i));
    assert.ok(b.vy > 0, 'отскочил');
    b.free = false; run(G, 0.3);
  }
  assert.ok(G.event !== e);
  assert.ok(G.powerups.length > 0 && G.food.length > 5);
});

test('сундук не дождался — уезжает наверх', () => {
  const { G } = at('chest', { level: 22 }), e = G.event;
  assert.ok(run(G, 25, () => !G.event));
  assert.equal(e.hp, 3);
});

test('прилив поднимает ракетку и опускает обратно', () => {
  const { G } = at('tide'), y0 = G.paddle.y;
  run(G, 9);
  assert.ok(y0 - G.paddle.y > 70, 'поднялась на ' + (y0 - G.paddle.y));
  run(G, 14);
  assert.ok(Math.abs(y0 - G.paddle.y) < 25);
});

test('фонтан кита подбрасывает мяч, который падал мимо ракетки', () => {
  const { G, b } = at('whale'), e = G.event;
  run(G, 5, () => e.h > 0.9);
  G.input.x = G.paddle.x = e.x0 < 360 ? 600 : 120;
  Object.assign(b, { x: e.x0, y: 800, vx: 0, vy: 420, w: 0 }); b.free = true;
  assert.ok(frames(G, 1.5, () => b.vy < -200), 'мяч полетел вверх');
  assert.equal(G.lives, 3);
});

test('осталось мало — море приносит кирпичи на свободные места', () => {
  for (const level of [5, 9, 13, 21, 25]) {
    const { G } = at(null, { level, water: false });
    assert.ok(G.more, 'уровень ' + level);
    const { n, rest } = G.more, goal = G.goal;
    assert.equal(goal, alive(G) + n + rest, 'они уже посчитаны');
    assert.equal(rest > 0, level > 24, 'больше одного раза — только в дальних морях');
    for (const k of G.bricks) if (!G.isFixed(k) && !k.gear && alive(G) > G.more.need) k.alive = false;
    run(G, 0.1);
    assert.ok(G.more.fly.length > 5, 'летят: ' + G.more.fly.length);
    assert.ok(G.more.fly.every(k => k.ghost), 'в пути мяч их не задевает');
    const list = G.more.fly.slice(), b = G.balls[0]; // мяч — внизу, где садиться некому
    assert.ok(frames(G, 6, () => { G.dry = 0; Object.assign(b, { x: 40, y: 780, vx: 0, vy: -1 }); return !G.more.fly.length; }), 'долетели');
    for (const k of list) assert.ok(!k.ghost && k.alive && k.y < 700 && Math.abs(k.y - k.by) < 1e-6 || k.motion, 'на месте');
    const still = G.bricks.filter(k => k.alive && !k.motion && !k.ghost);
    for (const a of list) for (const o of still) if (a !== o && !a.motion && !a.circle && !o.circle) assert.ok(Math.hypot(a.x - o.x, a.y - o.y) > 14, 'не друг на друге');
  }
});

test('хорошему игроку море приносит кирпичи дважды, остальным — один раз, а в дальних морях — всем до трёх раз', () => {
  for (const [skill, times, level] of [[1, 2, 9], [0, 1, 9], [-1, 1, 9], [0, 3, 35]]) {
    const AK = game(5, { water: false }), G = AK.G;
    AK.Flow.skill = skill; G.big = level > 24; // на телефоне кирпичи крупные, и их меньше
    G.newGame(level > 24 ? 2 : 5, false, level, 'classic'); G.plan = null;
    frames(G, 1); G.state = 'play'; G.balls[0].stuck = false;
    const away = () => { G.dry = 0; Object.assign(G.balls[0], { x: 40, y: 780, vx: 0, vy: -1, w: 0 }); };
    let n = 0, was = false; // was — летят ли кирпичи; начали лететь — новая доставка
    frames(G, 26, () => {
      away();
      const fly = !!G.more.fly?.length;
      if (fly && !was) n++;
      was = fly;
      if (!fly) for (const k of G.bricks) if (!G.isFixed(k) && !k.gear && !k.ghost && alive(G) > G.more.need) k.alive = false;
    });
    assert.equal(n, times, 'умение ' + skill);
    for (const k of G.bricks) k.alive = false;
    assert.ok(frames(G, 2, () => { away(); return G.state === 'clear'; }), 'уровень кончается');
  }
});

test('на поле что-то одно: ни тарелки, ни монстров, ни новых кирпичей, пока идёт событие, и наоборот', () => {
  for (const level of [25, 30, 33]) {
    const { AK, G } = at(null, { level }), was = { event: 0, saucer: 0 };
    run(G, 110, () => {
      const crew = AK.Ufo.about(G);
      if (G.event) was.event++;
      if (crew) was.saucer++;
      assert.ok(!(G.event && crew), `уровень ${level}: ${G.event?.kind} и тарелка`);
      assert.ok(!(G.event && G.wave?.run), 'событие и вторая стена');
    });
    assert.ok(was.event > 300 && was.saucer > 600, `уровень ${level}: ${JSON.stringify(was)}`);
  }
});

test('монстры задержались — море их прогоняет, и событие всё-таки приходит', () => {
  const { AK, G } = at(null, { level: 25 });
  G.ufo.wait = 1e9; G.plan.wait = 1;
  const m = AK.Ufo.spawn(G, 'urchin', 400, 500);
  assert.ok(!run(G, 7, () => G.event || m.shoo), 'сначала им дают время');
  assert.ok(run(G, 9, () => G.event), 'пришло');
  assert.equal(G.mobs.length, 0);
});

test('последний кирпич, в который никак не попасть, добивает молния', () => {
  const { G } = at(null, { level: 14, water: false });
  G.wave = G.more = null;
  const last = G.bricks.filter(k => k.alive && !G.isFixed(k)).slice(0, 1)[0];
  for (const k of G.bricks) if (k !== last && !G.isFixed(k)) k.alive = false;
  const b = G.balls[0];
  assert.ok(!frames(G, 6, () => { Object.assign(b, { x: 60, y: 330, vx: 0, vy: -1 }); return !last.alive; }), 'не сразу');
  assert.ok(frames(G, 5, () => { Object.assign(b, { x: 60, y: 330, vx: 0, vy: -1 }); return !last.alive; }), 'добила');
});
