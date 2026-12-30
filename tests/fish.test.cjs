'use strict';
// node --test tests/fish.test.cjs — the fish and the seaweed in a headless game with water. Two fish always live
// under the paddle and mind their own business: the side-view one (fish.js) and the top-down one (fish-top.js).
// Golden bricks burst into gold nuggets: the paddle catches them for points, and the ones it misses sink in the
// water, where the fish swim over and eat them; a fish that has eaten four turns gold. Then, while the paddle runs away from the ball, that fish sends the ball back up for as
// long as its time lasts: the side-view one catches it and spits it out, the top-down one bats it with its tail.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

function level1(seed = 3) {
  const AK = game(seed, { water: true }), G = AK.G;
  G.newGame(seed, false, 1);
  return { AK, G };
}
// a crumb right at the fish's mouth, under water: it is eaten on the next step
function feed(G, f) {
  G.crumb(f.x, f.y).inW = true;
  frames(G, 1 / 60);
}
// the paddle keeps to the far side of the field from the ball and never hits it
function dodge(G) {
  const b = G.balls[0];
  if (b) G.input.x = b.x < 360 ? 690 : 30;
}
const KINDS = ['side', 'top'];
const kind = f => ('yaw' in f ? 'side' : 'top');
const fishOf = (G, k) => G.fishes.find(f => kind(f) === k);

test('both fish are always there: they swim around under water, but without the bonus they do not catch the ball', () => {
  const { AK, G } = level1();
  for (const k of G.bricks) k.food = false; // no crumbs: nobody turns gold
  assert.equal(G.fishes.map(kind).sort().join(), 'side,top', 'a new game has both fish');
  const fishes = G.fishes.slice();
  assert.ok(fishes.every(f => f.left === 0), 'with no help time');
  G.input.fire = true;
  const st = fishes.map(f => ({ modes: new Set(), x0: f.x, x1: f.x }));
  let lost = 0;
  frames(G, 40, () => {
    dodge(G);
    fishes.forEach((f, i) => {
      st[i].modes.add(f.mode);
      st[i].x0 = Math.min(st[i].x0, f.x); st[i].x1 = Math.max(st[i].x1, f.x);
      assert.ok(f.y > AK.Water.shoreAt(f.x) + 3, `the ${kind(f)} fish stays under water: y ${f.y.toFixed(1)}`);
      assert.ok(!f.hold && !f.saves, `the ${kind(f)} fish never catches the ball`);
    });
    if (G.lives < 3) { lost++; G.lives = 3; } // промах стоит жизни; возвращаем её, чтобы смотреть дальше
  });
  assert.ok(lost > 0, 'a missed ball costs a life');
  fishes.forEach((f, i) => {
    assert.ok(st[i].modes.size >= 3, `the ${kind(f)} fish keeps busy: ${[...st[i].modes].join(', ')}`);
    assert.ok(st[i].x1 - st[i].x0 > 150, `and swims around: ${(st[i].x1 - st[i].x0).toFixed(0)} px`);
  });
  assert.ok(G.fishes.length === 2 && fishes.every(f => G.fishes.includes(f)), 'the same fish are still there');
});

test('every level has a few golden bricks; a broken one bursts into nuggets, and the missed ones fall into the water', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { G } = level1(seed);
    const gold = G.bricks.filter(k => k.food);
    assert.ok(gold.length >= 3 && gold.length <= 5, `seed ${seed}: ${gold.length} golden bricks`);
    assert.ok(gold.every(k => k.kind !== 'steel'), 'none of them steel');
  }
  const { AK, G } = level1();
  const k = G.bricks.find(b => b.food);
  G.input.x = k.x < 360 ? 690 : 30; // the paddle stays out of the way
  frames(G, 1);
  G.destroyBrick(k, 0, 0, 0.5, true);
  assert.ok(G.food.length >= 4 && G.food.length <= 6, `${G.food.length} nuggets`);
  assert.ok(G.food.every(c => c.vz > 0), 'they pop up towards us');
  assert.ok(G.food.some(c => c.vy < 0), 'and burst out, partly upwards');
  const ns = [...G.food];
  frames(G, 5, () => { for (const c of ns) if (c.inW) c.wetOnce = true; });
  assert.ok(ns.every(c => c.wetOnce && !c.pick), 'none caught: they all fall into the water');
  assert.ok(G.fishes.reduce((a, f) => a + (f.ate || 0), 0) > 0, 'where the fish eat them');
  assert.ok(G.food.every(c => c.y > AK.Water.shoreAt(c.x)), 'the rest is under water');
});

test('a nugget that touches the paddle is caught: it swells, flies into the paddle and scores', () => {
  const { G } = level1();
  frames(G, 1);
  const p = G.paddle, score = G.score;
  const c = G.crumb(p.x + 20, p.y - p.r - 9, 0, 40, 6);
  frames(G, 1 / 30);
  assert.ok(c.pick > 0, 'caught');
  const [bub, fly] = G.PICK;
  frames(G, bub + fly + 0.05);
  assert.ok(c.dead && !G.food.includes(c), 'gone into the paddle');
  assert.equal(G.gold, 1, 'counted');
  assert.ok(G.score >= score + 60, 'points for it');
  assert.ok(G.popups.length, 'with a "+N" over the paddle');
  assert.ok(G.fishes.every(f => !f.ate), 'not eaten by the fish');
  // small crumbs for the fish fall through the paddle
  const small = G.crumb(p.x, p.y - p.r - 6, 0, 40);
  frames(G, 1 / 30);
  assert.ok(!small.pick, 'a crumb is not caught');
});

test('the fish swim over to crumbs in the water and eat them', () => {
  const { AK, G } = level1();
  frames(G, 2);
  const Wt = AK.Water;
  for (const x of [200, 520]) G.crumb(x, Wt.shoreAt(x) + 30);
  assert.ok(frames(G, 10, () => !G.food.length), 'the crumbs are eaten');
  assert.ok(G.fishes.reduce((a, f) => a + f.ate, 0) === 2, 'by the fish');
  assert.ok(G.fishes.every(f => f.left === 0), 'two crumbs are not enough to turn gold');
});

test('four crumbs turn a fish gold, a bit more with each, for 25 s; more crumbs add time to it, up to 50 s', () => {
  for (const k of KINDS) {
    const { G } = level1();
    const f = fishOf(G, k), other = G.fishes.find(o => o !== f);
    for (let i = 1; i <= 3; i++) {
      feed(G, f);
      assert.equal(f.food, i, `${k}: ${i} eaten`);
      assert.equal(f.left, 0, 'not gold yet');
    }
    frames(G, 1);
    assert.ok(f.gold > 0.25 && f.gold < 0.5, `${k}: a little golden already: ${f.gold.toFixed(2)}`);
    feed(G, f);
    assert.equal(f.left, 25, `${k}: the fourth one turns it gold for 25 seconds`);
    assert.equal(f.food, 0);
    for (let i = 0; i < 10; i++) feed(G, f);
    assert.equal(f.left, 50, 'no more than 50 s');
    assert.equal(other.left, 0, 'the other fish stays silver');
  }
});

for (const k of KINDS) {
  const how = k === 'side' ? 'catches it and spits it back up' : 'bats it back up with its tail';
  test(`the gold ${k} fish saves a ball the paddle missed: ${how}`, () => {
    const { G } = level1();
    const f = fishOf(G, k);
    f.add();
    G.input.fire = true;
    frames(G, 1.5);
    assert.ok(f.gold > 0.95, 'it has turned gold');
    let caught = false, saved = false;
    frames(G, 30, () => {
      dodge(G);
      if (f.hold) caught = true;
      // выплюнутый или отбитый мяч проходит ракетку снизу и летит вверх
      saved = f.saves > 0 && !f.hold && G.balls.some(b => b.vy < 0 && b.y < G.paddle.y - 40);
      return saved;
    });
    if (k === 'side') assert.ok(caught, 'the fish catches the ball in its mouth');
    else assert.ok(!caught, 'the fish does not take the ball into its mouth');
    assert.ok(saved, 'and the ball flies up past the paddle');
    assert.equal(G.lives, 3, 'no life lost');
    assert.ok(G.fishes.every(o => o === f || (!o.hold && !o.saves)), 'the silver fish leaves the ball alone');
  });

  test(`the gold ${k} fish saves the ball again and again until its time runs out, then turns silver again`, () => {
    const { G } = level1();
    for (const b of G.bricks) b.food = false; // no gold: eating it would add to the fish's time
    const f = fishOf(G, k);
    f.add();
    G.input.fire = true;
    const done = frames(G, 60, () => {
      dodge(G); G.powerups.length = 0; // капсула с жизнью спутала бы счёт
      return f.left <= 0 && !f.hold;
    });
    const saves = f.saves;
    assert.ok(done, 'the time runs out');
    assert.ok(saves > 3, `it saved the ball ${saves} times`);
    assert.equal(G.lives, 3, 'and meanwhile no life was lost');
    frames(G, 2, () => { dodge(G); });
    assert.ok(f.gold < 0.05, 'the fish is silver again');
    assert.ok(frames(G, 30, () => { dodge(G); return G.lives < 3; }), 'without the bonus a miss costs a life');
  });
}

test('the time runs only while the ball is in play', () => {
  const { G } = level1();
  const f = G.fishes[0];
  f.add();
  frames(G, 2);
  assert.equal(G.state, 'serve');
  assert.equal(f.left, 25, 'the ball is still on the paddle');
  G.input.fire = true;
  frames(G, 2);
  assert.ok(Math.abs(f.left - 23) < 0.05, `two seconds of play: ${f.left.toFixed(2)} s left`);
});

test('the fish stay for the next level; a new game has plain fish', () => {
  const { G } = level1();
  const f = G.fishes[0], fishes = G.fishes.slice();
  f.add();
  G.nextLevel();
  assert.ok(G.fishes.every((o, i) => o === fishes[i]) && f.left === 25, 'the fish move on to the next level');
  G.newGame(5, false, 1);
  assert.ok(G.fishes.length === 2 && G.fishes.every(o => !fishes.includes(o) && o.left === 0),
    'a new game starts with new fish without the bonus');
});

// a shard of a broken brick falls from (x, y) straight down
function dropShard(G, x, y) {
  G.debris.push({
    local: [-4, -3, 4, -3, 4, 3, -4, 3], world: new Float32Array(8), x, y, vx: 0, vy: 320, a: 0, w: 2, r: 4, rad: 5,
    color: [1, 0.5, 0.2], kind: 'normal', pts: 10, age: 0, caught: false, loose: false, on: [], still: 0, vol: 0.3,
  });
}

for (const k of KINDS) {
  test(`a shard splashing into the water next to the ${k} fish scares it away; the gold fish only flinches`, () => {
    const { AK, G } = level1(1);
    const f = fishOf(G, k), Wt = AK.Water;
    frames(G, 2);
    assert.ok(frames(G, 15, () => f.scare <= 0 && f.mode !== 'dart' && f.x > 160 && f.x < 560), 'the fish is calm');
    G.input.x = f.x < 360 ? 690 : 30; // ракетка в стороне — осколок её не заденет
    frames(G, 0.5);
    const sx = f.q[12];
    dropShard(G, sx, Wt.shoreAt(sx) - 15);
    let fled = false;
    frames(G, 0.5, () => (fled = f.mode === 'dart' && f.jolt > 0));
    assert.ok(fled, 'it darts away');
    frames(G, 1);
    assert.ok(Math.abs(f.x - sx) > 90, `and gets away from the splash: ${Math.abs(f.x - sx).toFixed(0)} px`);

    f.add();
    frames(G, 1.5);
    const gx = f.q[12];
    G.input.x = gx < 360 ? 690 : 30;
    frames(G, 0.3);
    dropShard(G, f.q[12], Wt.shoreAt(f.q[12]) - 15);
    let flinched = false;
    frames(G, 0.5, () => (flinched = f.jolt > 0.5));
    assert.ok(flinched, 'the gold fish flinches');
    assert.equal(f.mode, null, 'but does not leave its post');
  });
}

test('seaweed grows from the bottom, stays under water and rises with it', () => {
  const { AK, G } = level1();
  const Sb = AK.Seabed, Wt = AK.Water;
  assert.ok(Sb.fronds.length >= 10, `a garden is planted: ${Sb.fronds.length} plants`);
  const tall = () => Math.max(...Sb.fronds.map(fr => fr.y0 - Math.min(...fr.p.filter((_, i) => i % 2))));
  G.input.fire = true;
  frames(G, 3, () => { dodge(G); });
  const h0 = tall();
  Wt.levelT = 760; // вода поднимается, как от упавших осколков
  frames(G, 12, () => {
    dodge(G);
    for (const fr of Sb.fronds) {
      assert.ok(Math.abs(fr.p[0] - fr.x0) < 1e-3 && Math.abs(fr.p[1] - fr.y0) < 1e-3, 'the root stays put');
      for (let j = 1; j < fr.n; j++) {
        const x = fr.p[j * 2], y = fr.p[j * 2 + 1];
        assert.ok(Number.isFinite(x + y), 'nodes are finite');
        assert.ok(y >= Wt.shoreAt(x) + 2.9, `seaweed stays under water: ${y.toFixed(1)}`);
      }
    }
  });
  assert.ok(tall() > h0 + 40, `seaweed rises with the water: ${h0.toFixed(0)} → ${tall().toFixed(0)} px`);
  G.nextLevel();
  assert.ok(Sb.fronds.every(fr => fr.gen === Sb.fronds[0].gen), 'the next level plants a new garden');
});
