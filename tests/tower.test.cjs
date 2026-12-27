'use strict';
// node --test tests/tower.test.cjs — «Часовая башня» (tower.js, mini.js): этажи сменяются, заводных боссов берёт только
// их секрет, продолжить можно с того же этажа, а бот (puzzle-bot.cjs) проходит всю башню и собирает все кристаллы.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');
const { play } = require('./puzzle-bot.cjs');
const I = game(1).Levels.findIndex(lv => lv.floors);

// Башня с этажа floor, игрушка уже собралась; мяч висит в стороне
function tower(floor = 0, seed = 5, gems = []) {
  const AK = game(seed, { water: false }), { G } = AK;
  AK.Tower.from = floor ? { floor, gems } : null;
  G.newGame(seed, false, AK.Puzzle.levelOf(I), 'puzzle');
  const T = G.tower;
  const hang = () => { for (const b of G.balls) Object.assign(b, { stuck: false, x: 690, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; };
  const wait = (secs, stop) => { for (let i = 0; i < secs * 60; i++) { hang(); G.update(1 / 60); if (stop?.()) return true; } return !stop; };
  assert.ok(wait(5, () => T.m.bs.born), 'игрушка собралась');
  return { AK, G, T, wait };
}

test('пять этажей, пять разных боссов, на первых четырёх — по кристаллу', () => {
  const kinds = [];
  for (let i = 0; i < 5; i++) {
    const { G, T } = tower(i);
    assert.equal(T.n, i);
    kinds.push(G.boss.kind);
    assert.equal(!!G.focus.gem?.alive, i < 4, 'кристалл на этаже ' + (i + 1));
    const xs = T.m.parts.filter(k => k.alive).flatMap(k => [k.x - k.rad, k.x + k.rad]);
    assert.ok(Math.min(...xs) > G.L - 30 && Math.max(...xs) < G.R + 30, G.boss.kind + ' помещается в поле');
  }
  assert.equal(new Set(kinds).size, 5);
});

test('корпус — жесть: сколько ни бей, заводной босс цел, пока не разгадан секрет', () => {
  for (const i of [0, 1, 2, 4]) {
    const { G, T } = tower(i), hp = T.m.core.hp, n = T.m.parts.filter(k => k.alive && k.boss !== 'planet').length;
    for (let j = 0; j < 14; j++) {
      const k = T.m.parts.filter(q => q.alive && q.boss !== 'planet' && !q.ghost)[j * 3 % 9], b = G.balls[0];
      if (!k) continue;
      G.balls = [b]; G.state = 'play';
      Object.assign(b, { stuck: false, x: k.x, y: k.y + k.rad + 30, vx: 0, vy: -540, dead: false, skip: null });
      for (let f = 0; f < 20; f++) G.update(1 / 60);
    }
    assert.equal(T.m.core.hp, hp, G.boss.kind + ': сердце цело');
    assert.equal(T.m.parts.filter(k => k.alive && k.boss !== 'planet').length, n, G.boss.kind + ': тело цело');
  }
});

test('этаж пройден: башня опускается, мяч в это время не теряется и не подаётся, жизнь прибавляется', () => {
  const { AK, G, T } = tower(0), lives = G.lives, old = new Set(G.bricks);
  T.win(T.m.core);
  assert.equal(G.lives, lives + 1);
  assert.deepEqual({ ...AK.Tower.from, gems: Array.from(AK.Tower.from.gems) }, { floor: 1, gems: [] }, 'чекпойнт');
  G.balls.forEach(b => { b.stuck = false; b.y = 990; b.vy = 500; });
  G.input.fire = true;
  let sank = false;
  for (let i = 0; i < 60 * 8; i++) {
    G.update(1 / 60);
    if (T.phase === 'sink') { sank = true; assert.ok(G.balls.every(b => b.stuck), 'подать нельзя, пока этаж едет'); }
  }
  assert.ok(sank); assert.equal(T.n, 1); assert.equal(T.phase, 'play'); assert.equal(G.boss.kind, 'angler');
  assert.ok(G.lives > lives - 1, 'пока игрушка рушится, упущенный мяч не в счёт');
  assert.ok(G.bricks.every(k => !old.has(k)), 'от прошлого этажа ничего не осталось');
  assert.ok(G.bricks.every(k => k.mini || Math.abs(k.y - k.by) < 1), 'новый этаж встал на место');
});

test('чекпойнт: с того же этажа, кристаллы целы, но звезды за чистую игру уже нет; конец башни его стирает', () => {
  const { AK, G, T, wait } = tower(4, 5, [0, 2]);
  assert.deepEqual(Array.from(T.gems), [0, 2]);
  assert.equal(G.focus.clean, false);
  assert.deepEqual(Array.from(AK.Tower.gemsOf(G)), [2, 4]);
  T.m.api.destroy(T.m.core, true); T.win(T.m.core);
  assert.ok(wait(12, () => G.focus?.result), 'часы пробили, уровень пройден');
  assert.equal(AK.Tower.from, null);
  assert.equal(G.focus.result.stars, 1, 'без двух кристаллов и с потерей — одна звезда');
  G.newGame(3, false, AK.Puzzle.levelOf(1), 'puzzle');
  assert.equal(G.tower, null, 'в других головоломках башни нет');
});

test('прицел считает, где заводная планета будет, когда мяч долетит', () => {
  const { G, AK, T, wait } = tower(4), F = AK.Focus;
  let hits = 0, shots = 0;
  for (let j = 0; j < 12; j++) {
    wait(0.7);
    const b = G.balls[0], pv = {};
    Object.assign(b, { x: 360, y: 760, vx: 0, vy: -400 });
    let best = null, run = null;
    for (let a = -170; a <= -10; a += 0.5) {
      F.trace(G, b, a * Math.PI / 180, pv);
      const k = pv.target?.boss === 'planet' ? pv.target : null;
      if (k && run?.k === k) run.z = a; else run = k ? { k, a, z: a } : null;
      if (run && (!best || run.z - run.a > best.z - best.a)) best = { ...run };
    }
    if (!best || best.z - best.a < 1) continue;
    shots++;
    G.focus.ready = true; F.begin(G, 1); F.steer(G.focus.aim, (best.a + best.z) / 2 * Math.PI / 180); F.release(G);
    for (let i = 0; i < 90 && !T.dead.has(best.k); i++) G.update(1 / 60);
    if (T.dead.has(best.k)) hits++;
    if (T.act > 1) break;
  }
  assert.ok(shots >= 5 && hits >= shots - 1, `попал ${hits} из ${shots}`);
});

test('в заставке меню башня тоже не ломается', () => {
  const AK = game(9), { G } = AK;
  G.newGame(9, true, AK.Puzzle.levelOf(I));
  frames(G, 25);
  assert.ok(G.demo);
});

for (const seed of [1, 2, 3]) test(`бот проходит башню целиком: игра ${seed}`, t => {
  const r = play(I, seed, 0.6, 330);
  t.diagnostic(JSON.stringify({ ...r, wide: undefined }));
  assert.ok(r.stars >= 1 && !r.timeout, JSON.stringify(r));
  assert.ok(r.gem, 'все четыре кристалла');
});
