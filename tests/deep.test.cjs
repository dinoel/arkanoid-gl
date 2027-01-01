'use strict';
// node --test tests/deep.test.cjs — the sea below the field on a phone held upright (js/deep.js): the floor is lower
// than the field, everything that falls gets there, and the game itself plays by the same rules.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

function play(depth, { level = 2, seed = 5 } = {}) {
  const AK = game(seed, { water: true }), G = AK.G;
  AK.Deep.set(depth);
  G.newGame(seed, false, level, 'classic');
  frames(G, 2);
  G.input.fire = true; frames(G, 1 / 60); G.input.fire = false;
  assert.equal(G.state, 'play');
  for (const k of G.bricks) k.food = false;
  G.food = [];
  return { AK, G };
}
const park = G => { G.dry = 0; for (const b of G.balls) { b.x = 60; b.y = 330; b.vx = 0; b.vy = -1; b.rise = false; } };
const gold = f => f.left > 0;

test('without the deep nothing changes; a strip too thin to see is no deep', () => {
  const { AK, G } = play(0);
  assert.deepEqual([AK.Water.floor, AK.Deep.depth, AK.Deep.fry.length], [960, 0, 0]);
  G.debris.push({ y: 1200, rad: 5 });
  assert.equal(AK.Deep.sink(G.debris[0]), undefined);
  assert.equal(AK.Deep.sunk.length, 0);
  AK.Deep.set(25);
  assert.equal(AK.Water.floor, 960);
});

test('plants, fish and small creatures live down to the real floor', () => {
  for (const depth of [90, 330]) {
    const { AK, G } = play(depth), F = 960 + depth, D = AK.Deep;
    assert.equal(AK.Water.floor, F);
    let low = 0, high = 9999, goldLow = 0, n = 0;
    G.fishes[1].add(30);
    frames(G, 30, () => {
      park(G); n++;
      for (const f of G.fishes) {
        assert.ok(Number.isFinite(f.x + f.y) && f.y < F, 'a fish does not dig into the sand');
        if (gold(f)) { if (n > 120) goldLow = Math.max(goldLow, f.y); } else { low = Math.max(low, f.y); high = Math.min(high, f.y); }
      }
      for (const fr of AK.Seabed.fronds) assert.ok(fr.y0 > F - 12 && fr.y0 <= F, 'plants grow from the floor');
      for (const q of [...D.fry, ...D.jelly, ...D.bub, D.crab]) assert.ok(Number.isFinite(q.x), 'finite');
      for (const q of D.fry) assert.ok(q.x > 16 && q.x < 704 && q.y > 940 && q.y < F, 'the school stays in the water');
      assert.ok(D.bub.length <= 70 && G.fishes.length === 2);
    });
    assert.ok(low > 960 + depth * 0.4, `the silver fish uses the depth: ${low.toFixed(0)} of ${F}`);
    assert.ok(high < 960, 'and comes back up');
    assert.ok(goldLow <= 1020, `the golden one stays by the paddle: ${goldLow.toFixed(0)}`);
  }
});

test('shards sink to the sand, lie there and melt away; a lost ball sinks too, and the life is lost as always', () => {
  const lost = [0, 300].map(depth => {
    const { AK, G } = play(depth), D = AK.Deep, F = 960 + depth;
    for (const f of G.fishes) f.left = 0;
    for (let i = 0; i < 90; i++) {
      const k = G.bricks[i % G.bricks.length];
      D.sink({ x: 60 + i * 6, y: 970, vx: 40, vy: 200, w: 2, a: 0, r: 10, k, kind: k.kind });
    }
    if (depth) {
      assert.equal(D.sunk.length, 60, 'the oldest make room');
      frames(G, 8, () => { park(G); });
      assert.ok(D.sunk.every(q => q.lie && q.y > F - 50 && q.y < F), 'all lie on the sand');
      frames(G, 10, () => { park(G); });
      assert.equal(D.sunk.length, 0, 'and are gone');
    }
    const lives = G.lives, b = G.balls[0];
    Object.assign(b, { x: G.paddle.x < 360 ? 640 : 80, y: 955, vx: 0, vy: 400, rise: false });
    G.fishes = [];
    let t = 0;
    assert.ok(frames(G, 3, () => { t++; return G.lives < lives; }), 'a life is lost');
    if (depth) {
      assert.equal(D.balls.length, 1);
      frames(G, 5);
      assert.ok(D.balls[0].lie > 0 && D.balls[0].y > F - 40, 'the ball rests on the sand');
      assert.ok(G.balls.length === 1 && G.balls[0].y < 960, 'while a new one is ready');
    }
    return t;
  });
  assert.equal(lost[0], lost[1], 'at the same moment');
});

test('a silver fish brings a capsule back even from the very bottom', () => {
  const { AK, G } = play(330);
  let caught = 0;
  for (const [x, px] of [[120, 420], [600, 200], [360, 640]]) {
    G.input.x = px; G.pw.laser = 0;
    frames(G, 0.7, () => { park(G); });
    const u = { type: 'laser', x, y: AK.Water.floor - 24, vx: 0, vy: 0, a: 0, t: 0 };
    G.powerups.push(u);
    let from = null;
    frames(G, 11, () => { park(G); const y = u.y; if (u.held) from = y; if (u.tossed && from !== null && !u.seen) { u.seen = true; assert.ok(from < 990, `carried up, not thrown from the depth: ${from.toFixed(0)}`); } return u.dead; });
    assert.ok(u.tossed, 'tossed');
    if (G.pw.laser > 0) caught++;
  }
  assert.equal(caught, 3);
});

test('gold crumbs lie on the sand until a fish eats them', () => {
  const { AK, G } = play(330), F = AK.Water.floor;
  const k = G.bricks.find(q => q.alive);
  k.food = true;
  k.hp = 1;
  Object.assign(G.balls[0], { x: k.x, y: k.y + 60, vx: 0, vy: -500 });
  assert.ok(frames(G, 3, () => G.food.length > 0), 'crumbs fly out');
  for (const c of G.food) { c.y = 1180; c.vy = 0; } // проскочили мимо рыбок
  let low = 0;
  frames(G, 14, () => { park(G); for (const c of G.food) { low = Math.max(low, c.y); assert.ok(c.y < F + 40); } return !G.food.length; });
  assert.equal(G.food.length, 0, 'all eaten or gone');
  assert.ok(G.fishes.some(f => f.ate > 0 || f.fed > 0 || f.left > 0), 'a fish has eaten');
  assert.ok(low > 1180 && low <= F, `they sink further: ${low.toFixed(0)}`);
});

test('turning the browser bar on and off keeps everyone in place', () => {
  const { AK } = play(300), D = AK.Deep, school = D.fry, ys = school.map(q => q.y);
  AK.Deep.set(340);
  assert.equal(D.fry, school);
  assert.ok(school.every((q, i) => Math.abs(q.y - ys[i]) < 45));
  assert.ok(AK.Seabed.fronds.every(fr => fr.y0 > 1285));
  AK.Deep.set(0);
  assert.deepEqual([D.fry.length, AK.Water.floor], [0, 960]);
  assert.ok(AK.Seabed.fronds.every(fr => fr.y0 <= 960));
});
