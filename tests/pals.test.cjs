'use strict';
// node --test tests/pals.test.cjs — how the fish help (js/pals.js), in a headless game with water. Silver fish bring
// missed capsules back and swim to where the ball will land. A golden fish that eats a capsule gets a power, and
// against a boss it leaps at its belly, shoots shots down and sends saved balls at the heart — but never finishes it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const top = G => G.fishes.find(f => !('yaw' in f)), side = G => G.fishes.find(f => 'yaw' in f);
// a level in play: the ball hangs high up and stays there until the test takes it
function play(level = 2, seed = 5, mode = 'classic') {
  const AK = game(seed, { water: true }), G = AK.G;
  G.newGame(seed, false, level, mode);
  frames(G, G.boss ? 5 : 2);
  G.input.fire = true; frames(G, 1 / 60); G.input.fire = false;
  assert.equal(G.state, 'play');
  G.maybeDrop = () => {};
  return { AK, G };
}
function park(G) { G.dry = 0; for (const b of G.balls) if (!b.free) { b.x = 60; b.y = 330; b.vx = 0; b.vy = -1; b.rise = false; } }
function pill(G, type, x, y) {
  const u = { type, x, y, vx: 0, vy: 0, a: 0, t: 0 };
  G.powerups.push(u);
  return u;
}
const clearFood = G => { for (const k of G.bricks) k.food = false; G.food = []; };
const sum = (G, key) => G.fishes.reduce((n, f) => n + (f[key] || 0), 0);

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
  for (const type of ['fire', 'laser', 'expand', 'slow', 'multi']) {
    const { AK, G } = play(); clearFood(G);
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
  assert.ok(frames(G, 2, () => { hint = G.fishes.find(o => o.scoutX !== null) || hint; return b.y > 890; }));
  assert.ok(hint && hint.mode === 'scout', 'one of them takes off');
  assert.ok(Math.abs(hint.x - b.x) < 60, `and is there first: fish ${hint.x.toFixed(0)}, ball ${b.x.toFixed(0)}`);
});

test('powers at work: burning balls, water jets, a wide puffer, slow bubbles, baby fish', () => {
  // fire: the saved ball burns
  const drop = (G, f, dx = 0) => { const b = G.balls[0]; Object.assign(b, { free: true, x: f.x + dx, y: f.y - 60, vx: 0, vy: 420, rise: false, bub: null }); return b; };
  for (const pick of [side, top]) {
    const { G } = play(); clearFood(G);
    const f = pick(G); G.fishes = [f];
    f.add(20); f.power = 'fire'; G.input.x = 660; frames(G, 1, () => { park(G); });
    const b = drop(G, f);
    assert.ok(frames(G, 3, () => f.saves > 0), 'saved');
    assert.ok(G.pw.fire > 3 && b.vy < 0, 'and on fire');
  }
  { // laser: bricks go one by one
    const { G } = play(); clearFood(G);
    top(G).add(20); top(G).power = 'laser'; G.input.x = 660;
    const n = G.bricks.filter(k => k.alive).length;
    frames(G, 8, () => { park(G); });
    assert.ok(top(G).squirts >= 4 && G.bricks.filter(k => k.alive).length < n, `${top(G).squirts} jets`);
  }
  { // expand: reaches a ball that falls well past its side
    const { AK, G } = play(); clearFood(G);
    const f = side(G); G.fishes = [f];
    f.add(20); f.power = 'expand'; G.input.x = 660; frames(G, 2, () => { park(G); });
    assert.ok(f.puff > 0.95 && AK.Pals.reach(f) > 1.7);
    const b = drop(G, f);
    assert.ok(frames(G, 2, () => f.saves > 0) && !f.hold && b.vy < 0, 'it bounces off right away');
  }
  { // slow: a ball in a bubble sinks slowly and pops out on the paddle
    const { G } = play(); clearFood(G);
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
    const { G } = play(); clearFood(G);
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

test('bosses carry gold: a few bricks, never the heart or an eye', () => {
  for (const lv of [4, 8, 12, 16]) {
    const { G } = play(lv);
    const gold = G.bricks.filter(k => k.food);
    assert.ok(gold.length >= 3 && gold.length <= 4, `level ${lv}: ${gold.length}`);
    assert.ok(gold.every(k => k.boss && k.boss !== 'core' && k.boss !== 'lamp'));
  }
});

test('when a boss dives, a golden fish leaps and hits it from below: bricks fly off, the boss goes up, the heart is safe', () => {
  for (const lv of [4, 8, 12, 16]) {
    const { G } = play(lv, 7), bs = G.boss;
    let hits = 0, up = false, hp = null, n = 0;
    frames(G, 24, () => {
      park(G); G.paddle.stun = G.paddle.stone = 0;
      if (!hits) { for (const f of G.fishes) f.left = 9; bs.diveIn = Math.min(bs.diveIn, 0.5); }
      if (G.fishes.some(f => f.air) && hp === null) { hp = bs.core.hp; n = G.bricks.filter(k => k.alive).length; }
      if (!hits && sum(G, 'leaps')) hits = 1;
      if (hits && bs.dive < 0.05) up = true;
      return up;
    });
    assert.ok(hits, `level ${lv}: it lands the blow`);
    assert.ok(up && !bs.diving, 'the dive is broken off');
    assert.equal(bs.core.hp, hp, 'the heart is untouched');
    assert.ok(G.bricks.filter(k => k.alive).length <= n);
  }
});

test('the fish cannot win the fight: with nobody else hitting, the boss survives', () => {
  for (const lv of [4, 8, 12, 16]) {
    const { G } = play(lv, 9);
    const hp = G.boss.core.hp;
    frames(G, 40, () => {
      park(G); G.lives = 5;
      for (const f of G.fishes) { f.left = 9; f.power = 'laser'; }
      if (G.boss.diveIn > 1) G.boss.diveIn = 1;
    });
    assert.ok(G.state === 'play' && G.boss && !G.boss.dying && G.boss.core.alive, `level ${lv}: still there`);
    assert.equal(G.boss.core.hp, hp);
  }
});

test('a golden fish shoots a boss shot down before it hits the paddle', () => {
  let saved = 0, stunned = 0;
  for (const gold of [true, false]) for (let i = 0; i < 6; i++) {
    const { G } = play(12, 20 + i);
    G.boss.update = () => {}; // it does not shoot by itself
    G.input.x = 360; frames(G, 1, () => { park(G); });
    if (gold) for (const f of G.fishes) { f.left = 9; f.jetCd = 0; }
    const s = { x: 300 + i * 20, y: 420, vx: 0, vy: 300, kind: 'bolt', col: [1, 1, 1], r: 7, t: 0, home: 0 };
    G.shots = [s];
    let stun = false;
    frames(G, 3, () => { park(G); stun ||= G.paddle.stun > 0; });
    if (gold) saved += !stun; else stunned += stun;
  }
  assert.equal(stunned, 6, 'without gold every shot hits');
  assert.ok(saved >= 5, `with gold ${saved} of 6 are shot down`);
});

test('Gorgon: the fish puts out a glowing eye and wets the stone off the paddle', () => {
  const { G } = play(16, 3), bs = G.boss;
  frames(G, 1, () => { park(G); });
  let lit = false, out = null;
  frames(G, 30, () => {
    park(G); G.paddle.stone = 0;
    bs.diveIn = 9;
    for (const f of G.fishes) f.left = 9;
    lit ||= !!bs.gaze();
    out ||= bs.lamps.find(k => k.out > 0);
    return out;
  });
  assert.ok(lit && out, 'an eye goes dark');
  assert.ok(!bs.charging && !(bs.gazeT > 0), 'and the gaze is broken off');
  for (const f of G.fishes) { f.jetCd = 0; f.job = null; f.air = null; }
  G.jets = [];
  G.paddle.stone = 5;
  const t0 = G.time;
  assert.ok(frames(G, 4, () => { park(G); bs.cool = 9; for (const f of G.fishes) f.left = 9; return G.paddle.stone <= 0; }), 'the paddle is free');
  assert.ok(G.time - t0 < 2, `soon: ${(G.time - t0).toFixed(1)} s`);
});

test('a ball saved in a boss fight flies at the heart', () => {
  const { AK, G } = play(12, 4);
  for (const x of [120, 360, 600]) {
    const c = G.boss.core, a = AK.Pals.aim(G, x, 910);
    const want = Math.max(-Math.PI / 2 - 1, Math.min(-Math.PI / 2 + 1, Math.atan2(c.y - 910, c.x - x)));
    assert.ok(Math.abs(a - want) < 0.35, `from ${x}: ${a.toFixed(2)} for ${want.toFixed(2)}`);
  }
  const { AK: B, G: g } = play(2);
  assert.equal(B.Pals.aim(g, 360, 910), null, 'on a usual level — as before');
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
