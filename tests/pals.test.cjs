'use strict';
// node --test tests/pals.test.cjs — how the fish help (js/pals.js), in a headless game with water. Silver fish bring
// missed capsules back and swim to where the ball will land. A golden fish that eats a capsule gets a power.
// Boss fights are in pals-boss.test.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames, play, park, sum } = require('./headless.cjs');

const top = G => G.fishes.find(f => !('yaw' in f)), side = G => G.fishes.find(f => 'yaw' in f);
function pill(G, type, x, y) {
  const u = { type, x, y, vx: 0, vy: 0, a: 0, t: 0 };
  G.powerups.push(u);
  return u;
}
const clearFood = G => { for (const k of G.bricks) k.food = false; G.food = []; };

test('a silver fish picks a missed capsule off the bottom and tosses it back to the paddle, once', () => {
  let caught = 0;
  for (const [x, px] of [[120, 420], [600, 200], [360, 660]]) {
    const { G } = play(); clearFood(G);
    G.input.x = px; park(G); frames(G, 0.7, () => { park(G); });
    const u = pill(G, 'laser', x, 938);
    let held = false;
    frames(G, 8, () => { park(G); held ||= !!u.held; return u.dead; });
    assert.ok(held, 'it carries the capsule in its mouth');
    assert.ok(u.tossed, 'and tosses it');
    assert.equal(sum(G, 'left'), 0, 'a silver fish does not eat it');
    if (G.pw.laser > 0) caught++;
  }
  assert.equal(caught, 3, 'a paddle that waits gets it every time');
  // missed again: nobody brings it a second time, and it melts away
  const { G } = play(); clearFood(G);
  const u = pill(G, 'laser', 300, 938); u.tossed = true;
  assert.ok(frames(G, 8, () => { park(G); G.input.x = 660; assert.ok(!u.fish); return !G.powerups.includes(u); }), 'it is gone');
  assert.equal(G.pw.laser, 0);
});

test('a golden fish eats the capsule and gets its power; an extra life it brings to the player', () => {
  for (const type of ['fire', 'laser', 'expand', 'slow', 'multi', 'sticky']) {
    const { AK, G } = play(2, 5, 'classic', null, null); clearFood(G); // без ролей, как на кораблях
    const f = side(G); f.add(6);
    const u = pill(G, type, 360, 938);
    G.input.x = 660;
    assert.ok(frames(G, 6, () => { park(G); return u.dead; }), type + ': eaten');
    assert.equal(f.power, type);
    assert.ok(f.left > 8, 'and more gold time');
    assert.notEqual(AK.Pals.title(f), type === 'multi' ? '' : AK.T('FISH'), 'the power has a name');
    if (type === 'multi') assert.equal(G.fry.length, 3, 'three baby fish');
    f.left = 0.01; frames(G, 0.1, () => { park(G); });
    assert.equal(f.power, null, 'no gold — no power');
  }
  const { G } = play(); clearFood(G);
  side(G).add(20); top(G).add(20);
  const u = pill(G, 'life', 200, 938), lives = G.lives;
  G.input.x = 420;
  frames(G, 10, () => { park(G); return u.dead; });
  assert.ok(u.tossed && G.lives === lives + 1, 'the life is brought, not eaten');
});

test('puzzles stay as they are: no powers, no hints, no jobs', () => {
  const { AK } = play();
  const G = AK.G;
  G.newGame(1, false, 1, 'puzzle');
  frames(G, 2);
  assert.ok(G.puzzle);
  for (const f of G.fishes) { f.add(10); f.power = 'laser'; }
  G.combo = 40;
  frames(G, 4, () => { assert.ok(G.fishes.every(f => !f.job && !f.air && f.scoutX === null) && !G.jets.length && !G.bubs.length && !G.fry.length); });
  assert.ok(!AK.Pals.pet(G, G.fishes[0].x, G.fishes[0].y));
});

test('a silver fish swims to where the ball will land', () => {
  const { G } = play(); clearFood(G);
  G.input.x = 660; park(G); frames(G, 1, () => { park(G); });
  const b = G.balls[0];
  Object.assign(b, { free: true, x: 420, y: 560, vx: -170, vy: 460, w: 0, rise: false });
  let hint = null;
  assert.ok(frames(G, 2, () => { hint = G.fishes.find(o => o.scoutX !== null) || hint; return b.y > 880; })); // until it touches the water: the splash scares the fish
  assert.ok(hint && hint.mode === 'scout', 'one of them takes off');
  assert.ok(Math.abs(hint.x - b.x) < 60, `and is there first: fish ${hint.x.toFixed(0)}, ball ${b.x.toFixed(0)}`);
});

test('powers at work: burning balls, water jets, a wide puffer, slow bubbles, baby fish', () => {
  // fire: the saved ball burns
  const drop = (G, f, dx = 0) => { const b = G.balls[0]; Object.assign(b, { free: true, x: f.x + dx, y: f.y - 60, vx: 0, vy: 420, rise: false, bub: null }); return b; };
  for (const pick of [side, top]) {
    const { G } = play(2, 5, 'classic', null, null); clearFood(G);
    const f = pick(G); G.fishes = [f];
    f.add(20); f.power = 'fire'; G.input.x = 660; frames(G, 1, () => { park(G); });
    const b = drop(G, f);
    assert.ok(frames(G, 3, () => f.saves > 0), 'saved');
    assert.ok(G.lit(b) && b.vy < 0, 'and on fire');
  }
  { // laser: bricks go one by one
    const { G } = play(2, 5, 'classic', null, null); clearFood(G);
    top(G).add(20); top(G).power = 'laser'; G.input.x = 660;
    const n = G.bricks.filter(k => k.alive).length;
    frames(G, 8, () => { park(G); });
    assert.ok(top(G).squirts >= 4 && G.bricks.filter(k => k.alive).length < n, `${top(G).squirts} jets`);
  }
  { // expand: reaches a ball that falls well past its side
    const { AK, G } = play(2, 5, 'classic', null, null); clearFood(G);
    const f = side(G); G.fishes = [f];
    f.add(20); f.power = 'expand'; G.input.x = 660; frames(G, 2, () => { park(G); });
    assert.ok(f.puff > 0.95 && AK.Pals.reach(f) > 1.7);
    const b = drop(G, f);
    assert.ok(frames(G, 2, () => f.saves > 0) && !f.hold && b.vy < 0, 'it bounces off right away');
  }
  { // slow: a ball in a bubble sinks slowly and pops out on the paddle
    const { G } = play(2, 5, 'classic', null, null); clearFood(G);
    top(G).add(30); top(G).power = 'slow'; G.input.x = 660;
    assert.ok(frames(G, 6, () => { park(G); return G.bubs.some(q => q.t > 3); }), 'a bubble floats up');
    const q = G.bubs[0], b = G.balls[0];
    assert.ok(q.y < G.paddle.y - 100);
    Object.assign(b, { free: true, x: q.x, y: q.y - 50, vx: 0, vy: 400, rise: false });
    assert.ok(frames(G, 1, () => b.bub), 'the ball is inside');
    const y0 = b.y; frames(G, 1);
    assert.ok(b.y - y0 > 40 && b.y - y0 < 130, `it sinks slowly: ${(b.y - y0).toFixed(0)} px/s`);
    let popped = false;
    frames(G, 6, () => { G.input.x = q.x; popped ||= !b.bub; return b.vy < -100; });
    assert.ok(popped && b.vy < -100 && G.balls.includes(b), 'the paddle sends it back up');
  }
  { // multi: each of the three saves one ball, after the gold is over too
    const { G } = play(2, 5, 'classic', null, null); clearFood(G);
    const f = top(G); f.add(20); G.input.x = 660;
    pill(G, 'multi', f.x, f.y);
    assert.ok(frames(G, 5, () => { park(G); return G.fry.length === 3; }));
    for (const o of G.fishes) o.left = 0;
    for (let i = 0; i < 3; i++) {
      frames(G, 1.5, () => { park(G); });
      const b = G.balls[0], lives = G.lives;
      Object.assign(b, { free: true, x: 150 + i * 90, y: 600, vx: 0, vy: 420, rise: false });
      assert.ok(frames(G, 3, () => b.vy < -100) && G.lives === lives, `ball ${i + 1} saved`);
      b.free = false;
    }
    frames(G, 2, () => { park(G); });
    assert.equal(G.fry.length, 0, 'then they are gone');
  }
});

test('character: a somersault on a long streak and at the end of a level, hiding from a boss, and petting', () => {
  {
    const { G } = play(); clearFood(G);
    G.trickCd = 0; G.input.x = 660;
    let y = 960, back = false;
    frames(G, 6, () => {
      park(G); G.combo = 14;
      for (const f of G.fishes) if (f.air) y = Math.min(y, f.y);
      back = y < 850 && G.fishes.every(f => !f.air);
      return back;
    });
    assert.ok(back, `one jumps out of the water and comes back: up to y ${y.toFixed(0)}`);
    G.state = 'clear'; G.stateT = 0;
    let both = 0;
    frames(G, 1.2, () => { both = Math.max(both, G.fishes.filter(f => f.air).length); });
    assert.ok(both === 2, 'a finished level makes both jump');
  }
  {
    const AK = game(2, { water: true }), G = AK.G;
    G.newGame(2, false, 4, 'classic');
    let hid = 0;
    frames(G, 5, () => { hid = Math.max(hid, G.fishes.filter(f => f.job?.type === 'hide').length); });
    assert.equal(hid, 2, 'both hide while the boss gathers');
    assert.ok(G.fishes.every(f => !f.job), 'and then come out');
  }
  {
    const AK = game(2, { water: true }), G = AK.G;
    G.newGame(2, false, 2, 'classic'); frames(G, 2);
    const f = G.fishes[0];
    assert.ok(!AK.Pals.pet(G, f.x, f.y - 200), 'a tap elsewhere is not for the fish');
    for (let i = 0; i < 3; i++) { assert.ok(AK.Pals.pet(G, f.x, f.y), 'a tap on the fish'); frames(G, 0.3); }
    assert.ok(f.air, 'the third one makes it jump');
    assert.equal(G.state, 'serve', 'the ball stays');
  }
});
