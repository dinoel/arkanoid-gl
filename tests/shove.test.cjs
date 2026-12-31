'use strict';
// node --test tests/shove.test.cjs — механизмы, которые мяч двигает сам (shove.js): колёса, качели, весы, ход.
// Засовы, вентилятор и жёлоба — ещё и в tests/gear-puzzle, зеркала и поезд — в tests/puzzle-kinds.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const sounds = [], api = { sfx: (...a) => sounds.push(a), pan: () => 0, sparks() {} };
function open(id, salt = 0, won = salt ? 1 : 0) {
  const AK = game(5, { water: false }), { G } = AK;
  AK.Deals.set(id, salt, won);
  G.newGame(5, false, AK.Puzzle.levelOf(Array.from(AK.Levels).findIndex(l => l.focus.id === id)), 'puzzle');
  frames(G, 0.5);
  const b = G.balls[0];
  G.state = 'play';
  return { AK, G, S: G.puzzle.shove, rest: secs => frames(G, secs, () => { Object.assign(b, { x: 40, y: 860, vx: 0, vy: -1, w: 0, stuck: false }); }) };
}
// Удар по детали k: центр мяча в (x, y), летел по (ix, iy)
const knock = ({ AK, G }, k, x, y, ix, iy, precise = true) => AK.Shove.hit(G, k, { x, y, ix, iy, vx: ix, vy: iy, precise }, api);

test('колесо: удар сбоку от оси проворачивает его на зубец, в середину — нет; случайный отскок не считается', () => {
  const g = open('eclipse'), { G, S } = g, w = S.wheels.o, low = G.bricks.filter(k => k.pz?.wheel === 'o').sort((a, b) => b.y - a.y)[0];
  assert.equal(w.geared, null, 'в первой раздаче кольца не связаны');
  const at = low.x, y = low.y + 20;
  knock(g, low, w.x, y, 0, -540);
  assert.equal(w.pos, 0, 'прямо под осью плеча нет');
  knock(g, low, w.x + 60, y, 0, -540, false);
  assert.equal(w.pos, 0);
  knock(g, low, w.x + 60, y, 0, -540);
  assert.equal(w.pos, -1, 'справа вверх — против часовой');
  knock(g, low, w.x - 60, y, 0, -540);
  assert.equal(w.pos, -1, 'пока поворачивается, второй удар не берёт');
  g.rest(0.5);
  assert.ok(Math.abs(low.x - at - w.r * Math.sin(w.step)) < 0.5, `лопасть ушла на зубец: ${at | 0} → ${low.x | 0}`);
  knock(g, G.bricks.filter(k => k.pz?.wheel === 'o').sort((a, b) => b.y - a.y)[0], w.x - 60, y, 0, -540);
  g.rest(0.5);
  assert.ok(w.pos === 0 && Math.abs(low.x - at) < 0.01, 'и обратно — ровно туда же');
  assert.equal(S.wheels.i.pos, 0, 'второе кольцо стоит');
});

test('колёса на общей шестерне: одно по часовой — другое против', () => {
  const g = open('eclipse', 9, 2), { G, S } = g, low = G.bricks.filter(k => k.pz?.wheel === 'o').sort((a, b) => b.y - a.y)[0];
  assert.equal(S.wheels.o.geared, 'i');
  const was = [S.wheels.o.pos, S.wheels.i.pos], side = low.x > 380 ? 1 : -1;
  knock(g, low, S.wheels.o.x + side * 70, low.y + 20, 0, -540);
  assert.deepEqual([S.wheels.o.pos - was[0], S.wheels.i.pos - was[1]], [-side, side]);
});

test('весы: гирю сбивает только бросок; чашки едут, а дверь открыта, пока они вровень', () => {
  const g = open('locks'), { AK, G, S } = g, q = S.scales, { door } = G.focus, { a, b } = AK.Deals.scales(G.puzzle.plan);
  const pan = i => G.bricks.filter(k => k.pz?.pan === i && k.pz.weight), plate = i => G.bricks.find(k => k.pz?.pan === i && !k.pz.weight);
  assert.ok(Math.sign(plate(1).y - plate(0).y) === Math.sign(q.right - q.left), 'тяжёлая чашка ниже');
  assert.ok(!door.ghost);
  const extra = [...pan(0).filter((_, i) => a >> i & 1), ...pan(1).filter((_, i) => b >> i & 1)], other = [...pan(0), ...pan(1)].find(k => !extra.includes(k));
  for (const k of extra) G.destroyBrick(k, 0, 0, 1, true);
  assert.equal(q.left, q.right);
  g.rest(0.3); assert.ok(!door.ghost, 'ещё качаются');
  g.rest(2);
  assert.ok(Math.abs(plate(0).y - plate(1).y) < 0.01, 'встали вровень');
  assert.ok(door.ghost, 'открыто');
  G.destroyBrick(other, 0, 0, 1, true);
  g.rest(2);
  assert.ok(!door.ghost, 'сбил лишнюю — снова закрыто');
});

test('ход: удар подгоняет или тормозит кольцо, и прицел знает, где лопасть будет потом', () => {
  const g = open('twins'), { AK, G } = g, k = G.bricks.find(q => q.pz?.clock), o = {};
  AK.P.pose(k.motion, k.bx, k.by, k.bang, k.pz.mt, o);
  knock(g, k, k.x, k.y, o.vx, o.vy, false);
  const c = G.puzzle.shove.clocks[k.pz.clock];
  assert.ok(c.rate > 2 && c.rate <= 2.3, 'подогнал и случайный отскок: ' + c.rate);
  const t = k.pz.mt, ahead = AK.Shove.ahead(G, k, 1.5);
  assert.ok(ahead > 2.2, 'за полторы секунды уйдёт дальше обычного: ' + ahead);
  g.rest(1.5);
  assert.ok(Math.abs(k.pz.mt - t - ahead) < 0.03, `ждали ${ahead.toFixed(3)}, прошло ${(k.pz.mt - t).toFixed(3)}`);
  g.rest(8);
  assert.ok(Math.abs(c.rate - c.goal) < 0.02, 'мотор взял своё');
  for (let i = 0; i < 9; i++) { AK.P.pose(k.motion, k.bx, k.by, k.bang, k.pz.mt, o); knock(g, k, k.x, k.y, -o.vx, -o.vy); }
  assert.equal(c.rate, -1.5, 'назад — не быстрее полутора');
});

test('прицел заранее показывает, что и куда поедет, — и ничего при этом не двигает', () => {
  const kinds = new Set();
  for (const [id, salt] of [['eclipse', 0], ['safe', 0], ['foundry', 0], ['tailwind', 0], ['twins', 0], ['locks', 0], ['mirrors', 0]]) {
    const { AK, G } = open(id, salt), b = G.balls[0], pv = {}, was = JSON.stringify([G.puzzle.trail, G.bricks.map(k => [k.x, k.y, k.pz?.on])]);
    for (let x = 60; x < 680; x += 60) for (let a = -160; a <= -20; a += 2) {
      Object.assign(b, { x, y: 860, stuck: false });
      AK.Focus.trace(G, b, a * Math.PI / 180, pv);
      if (pv.push) { kinds.add(pv.push.type); assert.ok(pv.push.k.alive && (pv.push.type === 'weight' || Math.abs(pv.push.dir) === 1), id); if (pv.push.stuck) assert.ok(!pv.clear, 'упёрлось — прицел это скажет'); }
      if (pv.flips?.length) kinds.add('flip');
    }
    assert.equal(JSON.stringify([G.puzzle.trail, G.bricks.map(k => [k.x, k.y, k.pz?.on])]), was, id);
  }
  assert.deepEqual([...kinds].sort(), ['bolt', 'clock', 'flip', 'tip', 'vane', 'weight', 'wheel']);
});

test('случайные отскоки не портят решение: без прицельных ударов всё, кроме хода, стоит, где стояло', () => {
  for (const id of ['eclipse', 'safe', 'foundry', 'tailwind', 'locks', 'mirrors']) {
    const { G } = open(id), still = G.bricks.filter(k => k.pz && k !== G.focus.gem && (k.pz.wheel != null || k.pz.bolt != null || k.pz.tip || k.pz.vane || k.pz.weight || k.pz.flip)), was = still.map(k => [k.x, k.y, k.ang, k.alive, k.gear?.base]);
    const b = G.balls[0];
    Object.assign(b, { stuck: false, precise: false, x: 360, y: 700, vx: 260, vy: -470 });
    frames(G, 25, () => { G.lives = 3; G.input.x = b.x + 30 * Math.sin(G.time * 3); });
    assert.deepEqual(still.map(k => [k.x, k.y, k.ang, k.alive, k.gear?.base]), was, id);
    assert.ok(!G.puzzle.trail.some(s => !s.startsWith('clock')), `${id}: ${G.puzzle.trail}`);
  }
});
