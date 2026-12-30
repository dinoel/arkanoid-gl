'use strict';
// Липкая ракетка (sticky.js): мяч прилипает, едет с ракеткой, летит ровно по пунктиру; рыба-прилипала кладёт мяч на ракетку
const test = require('node:test'), assert = require('node:assert/strict');
const { game, play, frames, park } = require('./headless.cjs');

// мяч падает на ракетку в off px от середины
function drop(G, off = 0, b = G.balls[0]) { const p = G.paddle; Object.assign(b, { x: p.x + off, y: p.y - 60, vx: 0, vy: 500, w: 0, rise: false, free: true, straight: false }); return b; }
const caught = (G, off, b) => { b = drop(G, off, b); assert.ok(frames(G, 0.6, () => b.stuck), 'мяч прилип'); return b; };
const sticky = (level = 2) => { const { AK, G } = play(level); G.input.x = G.paddle.x; G.pw.sticky = 14; return { AK, G }; };

test('без бонуса мяч отскакивает, с бонусом — прилипает там, где коснулся, и едет с ракеткой', () => {
  const { G } = play(2); G.input.x = G.paddle.x;
  const b = drop(G); assert.ok(!frames(G, 0.6, () => b.stuck)); assert.ok(b.vy < 0);
  G.pw.sticky = 14;
  caught(G, 30);
  assert.equal(G.state, 'play');
  frames(G, 0.3); assert.ok(Math.abs(b.x - G.paddle.x - 30) < 6, 'на своём месте');
  G.input.x = G.paddle.x + 120; frames(G, 0.6);
  assert.ok(b.stuck && Math.abs(b.x - G.paddle.x - 30) < 6 && b.y < G.paddle.y - G.paddle.r, 'едет с ракеткой');
});

test('отпустили — летит ровно по пунктиру: с краёв косо, из середины вверх', () => {
  const { AK, G } = sticky();
  const at = off => {
    const b = caught(G, off); frames(G, 0.4);
    const a = AK.Sticky.angle(G, b); G.input.fire = true; frames(G, 1 / 60);
    assert.ok(!b.stuck && b.vy < 0); assert.ok(Math.abs(Math.atan2(b.vy, b.vx) - a) < 0.02, 'по пунктиру');
    assert.equal(b.held, undefined);
    return a + Math.PI / 2;
  };
  assert.ok(Math.abs(at(0)) < 0.12);
  const right = at(G.paddle.hw), left = at(-G.paddle.hw);
  assert.ok(right > 0.6 && left < -0.6, `${left} ${right}`);
});

test('щупальца держат недолго и отпускают сами; время бонуса идёт', () => {
  const { AK, G } = sticky(), b = caught(G, 10);
  let t = 0; frames(G, 5, () => (t += 1 / 60, !b.stuck));
  assert.ok(Math.abs(t - AK.Sticky.HOLD) < 0.2, 'держали ' + t); assert.ok(b.vy < 0);
  assert.ok(G.pw.sticky < 14 - t + 0.7 && G.pw.sticky > 9);
});

test('бонус кончился — прилипший мяч держится до броска, следующий отскакивает', () => {
  const { G } = sticky(), b = caught(G, 0);
  G.pw.sticky = 0.1; frames(G, 0.5); assert.ok(b.stuck);
  G.input.fire = true; frames(G, 1 / 60); assert.ok(!b.stuck);
  drop(G); assert.ok(!frames(G, 0.6, () => b.stuck));
});

test('каменная ракетка и корка лавы не держат', () => {
  for (const key of ['stone', 'crust']) {
    const { G } = sticky(), b = drop(G); G.paddle[key] = 5;
    assert.ok(!frames(G, 0.6, () => b.stuck), key);
  }
});

test('несколько мячей ложатся рядом, а не друг в друга, и летят все сразу', () => {
  const { G } = sticky();
  G.balls.push({ ...G.balls[0], x: 600, y: 330, trail: [] });
  const [a, b] = G.balls; caught(G, 0, a); caught(G, 2, b); frames(G, 0.5);
  assert.ok(Math.abs(a.x - b.x) >= a.r * 2, 'рядом: ' + Math.abs(a.x - b.x));
  G.input.fire = true; frames(G, 1 / 60); assert.ok(!a.stuck && !b.stuck);
});

test('золотая рыбка с этим бонусом — прилипала: спасённый мяч ложится на ракетку', () => {
  const { G, AK } = play(2, 5, 'classic', null, null), f = G.fishes[0], b = G.balls[0];
  G.input.x = 200; frames(G, 1); f.left = 9; f.power = 'sticky';
  Object.assign(b, { x: 520, y: G.paddle.y + 40, vx: 40, vy: -400, rise: true });
  AK.Pals.saved(f, b);
  assert.ok(b.stuck && b.hop); G.input.fire = true; frames(G, 1 / 60); assert.ok(b.stuck, 'на лету не пустить');
  let top = 1e9; assert.ok(frames(G, 1, () => (top = Math.min(top, b.y), !b.hop)));
  assert.ok(top < G.paddle.y - 60 && Math.abs(b.x - G.paddle.x) < 8 && b.y < G.paddle.y, 'дугой сверху на ракетку');
  G.input.fire = true; frames(G, 1 / 60); assert.ok(!b.stuck && b.vy < 0);
});

test('капсула включает бонус; в «Классике» и на кораблях он выпадает сам', () => {
  const { G } = play(2);
  park(G); G.powerups.push({ type: 'sticky', x: G.paddle.x, y: G.paddle.y - 8, vx: 0, vy: 60, a: 0, t: 0 });
  frames(G, 0.2); assert.ok(G.pw.sticky > 13);
  for (const mode of ['classic', 'mine']) {
    const { G } = play(2, 5, mode), had = new Set();
    const k = G.bricks.find(q => q.alive && !G.isFixed(q));
    for (let i = 0; i < 9000 && had.size < (mode === 'mine' ? 7 : 6); i++) { G.powerups.length = 0; k.alive = true; k.hp = 1; k.kind = 'crystal'; k.pz = null; G.damageBrick(k, 99, k.x, k.y, 0, 0, 1, 0, 1, null); if (G.powerups[0]) had.add(G.powerups[0].type); G.debris.length = G.particles.length = 0; }
    assert.ok(had.has('sticky'), mode + ': ' + [...had]);
  }
});

test('ссылка ?bonus=sticky: бонус падает сразу за первым мячом', () => {
  const { G } = play(5);
  G.gift = 'sticky'; G.powerups.length = 0;
  const b = G.balls[0]; Object.assign(b, { stuck: true, held: undefined, off: 0 }); G.state = 'serve';
  G.input.fire = true; G.update(1 / 60); G.input.fire = false;
  assert.equal(G.powerups.map(u => u.type).join(), 'sticky', 'капсула над ракеткой');
  let n = 0; for (; !(G.pw.sticky > 0) && n < 240; n++) { G.input.x = G.powerups[0]?.x ?? G.paddle.x; b.x = 100; b.y = 500; b.vx = 0; b.vy = -1; G.update(1 / 60); }
  assert.ok(G.pw.sticky > 0, 'пойман');
});

test('в головоломках липкая капсула не выпадает: там она бы ничего не дала', () => {
  const kinds = mode => { // разбиваем один и тот же кристалл много раз: бонус из него — всегда
    const { G } = game(3); G.newGame(3, false, 2, mode); const k = G.bricks.find(k => k.alive && !k.motion && !k.gear), seen = new Set();
    for (let i = 0; i < 250; i++) { G.powerups.length = 0; Object.assign(k, { alive: true, hp: 1, kind: 'crystal', reborn: false }); G.destroyBrick(k); for (const u of G.powerups) seen.add(u.type); }
    assert.ok(seen.size >= 5, mode + ': ' + [...seen].join());
    return seen;
  };
  assert.ok(!kinds('puzzle').has('sticky')); assert.ok(kinds('classic').has('sticky'));
});
