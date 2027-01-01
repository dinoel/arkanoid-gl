'use strict';
// node --test tests/flow.test.cjs — чтобы не было скучно (flow.js): мяч не летает впустую, удар краем, подстройка под игрока.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames, play, park } = require('./headless.cjs');

// Один кирпич в (x, y) на пустом поле «Классики»
function alone(x, y, seed = 5) {
  const { AK, G } = play(2, seed);
  G.wave = G.more = null;
  const k = G.bricks.find(q => q.alive && !G.isFixed(q) && !q.motion);
  for (const q of G.bricks) if (q !== k) q.alive = false;
  k.bx = x; k.by = y; k.dirty = true; k.hp = k.maxHp = 50; k.kind = 'strong'; k.armor = null;
  frames(G, 0.05);
  return { AK, G, k, b: G.balls[0] };
}

test('с последним кирпичом мяч сам находит дорогу: чуть в сторону, но не больше предела', () => {
  for (const x of [120, 300, 520, 640]) {
    const { AK, G, k, b } = alone(x, 260);
    Object.assign(b, { x: 360, y: 860, vx: 90, vy: -600, w: 0, idle: 3 });
    const a0 = Math.atan2(b.vy, b.vx);
    AK.Flow.steer(G, b);
    assert.ok(Math.abs(Math.atan2(b.vy, b.vx) - a0) <= 0.65, 'отклонился не сильно');
    assert.ok(Math.abs(Math.hypot(b.vx, b.vy) - Math.hypot(90, 600)) < 1e-6, 'скорость та же');
    if (!b.straight) continue;
    b.free = true;
    const hp = k.hp;
    assert.ok(frames(G, 3, () => k.hp < hp || !k.alive), 'попал в ' + x);
  }
});

test('пока мяч попадает, игра его не трогает', () => {
  const { AK, G } = play(2), b = G.balls[0];
  Object.assign(b, { x: 360, y: 860, vx: 200, vy: -500, idle: 0 });
  AK.Flow.steer(G, b);
  assert.deepEqual([b.vx, b.vy, b.straight], [200, -500, false]);
});

test('чем дольше мяч мимо, тем круче он летит', () => {
  const { AK, G, b } = alone(120, 200);
  b.straight = false; G.dry = 0;
  const calm = AK.Flow.climb(G, b);
  G.dry = 6;
  assert.ok(AK.Flow.climb(G, b) > calm + 0.2);
});

test('удар краем: мяч пробивает насквозь два кирпича, а с середины — нет', () => {
  for (const [side, keen] of [[0.96, 2], [0.4, 0]]) {
    const { AK, G } = play(2), b = G.balls[0], p = G.paddle;
    Object.assign(b, { x: p.x + p.hw * side, y: p.y - 24, vx: 0, vy: 300 });
    assert.equal(AK.Flow.edge(G, b), keen > 0);
    assert.equal(b.keen, keen);
  }
  const { AK, G } = play(1), b = G.balls[0];
  G.more = null;
  const col = G.bricks.filter(k => k.alive).sort((a, c) => c.y - a.y)[0];
  assert.ok(col);
  const same = G.bricks.filter(k => k.alive && Math.abs(k.x - col.x) < 4);
  for (const k of G.bricks) if (!same.includes(k)) k.alive = false; else { k.kind = 'normal'; k.hp = 1; k.armor = null; }
  Object.assign(b, { x: col.x, y: col.y + 80, vx: 0, vy: -600, w: 0, keen: AK.Flow.KEEN }); b.free = true;
  const n = G.bricks.filter(k => k.alive).length;
  frames(G, 0.45);
  assert.ok(n - G.bricks.filter(k => k.alive).length >= 2, 'насквозь');
});

test('игра подстраивается под игрока и помнит о границах', () => {
  const { AK, G } = play(2), F = AK.Flow;
  F.skill = 0;
  assert.equal(F.ease(G, 1.2, 0.8), 1);
  for (let i = 0; i < 9; i++) F.lost(G);
  assert.equal(F.skill, -1);
  assert.ok(Math.abs(F.ease(G, 1.2, 0.8) - 0.8) < 1e-9);
  for (let i = 0; i < 30; i++) { F.start(G); F.cleared(G); }
  assert.equal(F.skill, 1);
  assert.ok(Math.abs(F.ease(G, 1.2, 0.8) - 1.2) < 1e-9);
  F.skill = 0; G.level = 5; F.lost(G); const soft = F.skill;
  F.skill = 0; G.level = 15; F.lost(G);
  assert.ok(soft < F.skill && F.skill < 0, 'в первых морях поблажка больше');
  F.skill = 0; G.levelTime = 90; F.start(G); F.cleared(G); const slow = F.skill;
  F.skill = 0; G.levelTime = 40; F.start(G); F.cleared(G);
  assert.ok(F.skill > slow && slow > 0, 'чисто и быстро — значит, легко');
  F.skill = 0; for (let i = 0; i < 6; i++) { F.start(G); if (i % 2) F.lost(G); F.cleared(G); }
  assert.ok(Math.abs(F.skill) < 0.5, 'мяч раз в два уровня — игра не легче и не труднее');
  F.lost(G); const s = F.skill; F.cleared(G);
  assert.equal(F.skill, s, 'уровень с потерей не считается чистым');
});

test('незнакомый игрок начинает полегче, а кто ушёл далеко — сразу на своём', () => {
  const F = play(2).AK.Flow;
  assert.ok(F.guess(1) < 0 && F.guess(1) >= -0.5);
  for (let lv = 1; lv < 60; lv++) assert.ok(F.guess(lv + 1) >= F.guess(lv) && F.guess(lv) <= 0.5);
  assert.ok(F.guess(20) > 0.4);
});

test('последняя жизнь у того, кому трудно: один раз выпадет ещё одна', () => {
  const { AK, G } = play(3), F = AK.Flow;
  F.skill = -0.6; G.lives = 2;
  assert.equal(F.mercy(G), false);
  G.lives = 1;
  assert.equal(F.mercy(G), true);
  assert.equal(F.mercy(G), false, 'не подряд');
  G.level += 3;
  assert.equal(F.mercy(G), true);
  F.skill = 0.5; G.level += 5;
  assert.equal(F.mercy(G), false, 'сильному не нужно');
});

test('на кораблях игра тоже подстраивается под игрока, но эта оценка живёт один забег', () => {
  const AK = game(3), G = AK.G, F = AK.Flow; let pad = 0;
  F.skill = 0.2; G.newGame(3, false, 1, 'mine'); assert.equal(F.skill, 0.2, 'забег начинается с оценки из «Классики»');
  G.paddle.x = 360; frames(G, 1); pad = G.paddle.hw; const v = G.targetSpeed();
  F.lost(G); F.lost(G); assert.ok(F.skill < -0.7, 'трудно'); frames(G, 1);
  assert.ok(G.targetSpeed() < v * 0.9 && G.paddle.hw > pad * 1.05, 'мяч медленнее, ракетка шире'); const low = F.skill;
  F.cleared(G); assert.equal(F.skill, low, 'корабль с потерей чистым не считается'); F.cleared(G); assert.ok(F.skill > low, 'а без потерь — считается');
  G.newGame(3, false, 1, 'mine'); assert.equal(F.skill, 0.2, 'новый забег — с начала'); F.lost(G);
  G.newGame(3, false, 1, 'classic'); assert.equal(F.skill, 0.2, 'на «Классику» это не влияет');
});

test('на кораблях помощь мячу та же, что на уровнях, а в головоломках её нет', () => {
  for (const [mode, level] of [['mine', 1], ['puzzle', 2]]) {
    const AK = game(3), G = AK.G, ship = mode === 'mine';
    G.newGame(3, false, level, mode);
    frames(G, 0.5); G.state = 'play';
    AK.Flow.skill = 1;
    const b = G.balls[0], p = G.paddle;
    if (ship) for (const k of G.bricks) if (k.x < 420) k.alive = false; // слева пусто: прямо вверх лететь незачем
    Object.assign(b, { stuck: false, x: 300, y: p.y - 30, vx: 10, vy: -500, idle: 5 });
    AK.Flow.steer(G, b);
    assert.equal(b.vx !== 10, ship, mode + ': ' + b.vx);
    assert.equal(AK.Flow.ease(G, 2, 0.5), ship ? 2 : 1);
    b.x = p.x + p.hw * 0.97; assert.equal(AK.Flow.edge(G, b), ship);
  }
  park(play(1).G);
});
