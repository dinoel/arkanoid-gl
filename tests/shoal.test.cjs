'use strict';
// node --test tests/shoal.test.cjs — the fish that go with the player (js/shoal.js, js/pals.js): what each of them does
// all the time and after four nuggets, how bosses hold them captive and how the player's choice is kept.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames, play, park, sum } = require('./headless.cjs');

const FULL = 4;
const by = (G, role) => G.fishes.find(f => f.role === role);
const clear = G => { for (const k of G.bricks) k.food = false; G.food = []; G.powerups = []; };
const feed = (G, role) => { by(G, role).food = FULL; };
// a level with this pair of fish, the ball parked up high
function crew(pair, level = 2, seed = 5) { const g = play(level, seed, 'classic', null, pair); clear(g.G); return g; }
// drops the ball past the paddle; true — it is back in the air
function miss(G, x = 200, secs = 6) {
  const b = G.balls[0]; b.free = true;
  Object.assign(b, { x, y: 600, vx: 0, vy: 420, bub: null, rise: false });
  G.input.x = G.paddle.x = x > 360 ? 80 : 640;
  let low = false;
  const back = frames(G, secs, () => { low ||= b.y > 840; return G.state !== 'play' || (low && b.vy < 0 && b.y < 800); });
  b.free = false;
  return back && G.state === 'play';
}

test('two fish swim along: roles go to them in the chosen order, ships and puzzles have none', () => {
  const { AK, G } = crew(undefined);
  assert.deepEqual([...G.fishes].reverse().map(f => f.role), ['keeper', 'courier']);
  AK.Shoal.add('jet'); AK.Shoal.choose('jet'); G.nextLevel();
  assert.deepEqual([...G.fishes].reverse().map(f => f.role), ['courier', 'jet']);
  for (const mode of ['mine', 'puzzle']) assert.ok(play(1, 5, mode).G.fishes.every(f => !f.role), mode);
});

test('the keeper saves the last ball, then rests; with four nuggets it catches everything', () => {
  const { AK, G } = crew(['keeper', 'courier']), f = by(G, 'keeper');
  frames(G, 1, () => park(G));
  assert.ok(miss(G), 'saved');
  assert.ok(f.rest > AK.Shoal.REST - 3, 'and tired');
  const lives = G.lives;
  assert.ok(!miss(G), 'the second ball in a row is lost');
  assert.equal(G.lives, lives - 1);

  const two = crew(['keeper', 'courier']), k = by(two.G, 'keeper');
  feed(two.G, 'keeper');
  assert.ok(frames(two.G, 4, () => { park(two.G); return k.left > 0; }), 'the strong move');
  assert.ok(miss(two.G, 200) && miss(two.G, 520), 'one after another');
  assert.equal(k.food, 0, 'the gold is spent');
});

test('the keeper leaves the balls in reach of the paddle and those that are not the last', () => {
  const { G } = crew(['keeper', 'courier']), f = by(G, 'keeper');
  frames(G, 1, () => park(G));
  const b = G.balls[0]; b.free = true;
  Object.assign(b, { x: 300, y: 600, vx: 0, vy: 420 }); G.input.x = G.paddle.x = 300;
  frames(G, 3, () => b.vy < 0);
  assert.equal(f.saves, 0, 'the paddle got it');
  // the second ball stays up: the first one may go
  b.free = false; park(G);
  const c = { ...G.balls[0], trail: [], free: true, x: 200, y: 600, vx: 0, vy: 420 };
  G.balls.push(c); G.input.x = G.paddle.x = 640;
  frames(G, 5, () => { park(G); return !G.balls.includes(c); });
  assert.ok(!G.balls.includes(c) && f.saves === 0 && f.rest <= 0);
});

test('level 1 cannot be lost: the keeper never gets tired there', () => {
  const { G } = crew(['keeper', 'courier'], 1), lives = G.lives;
  for (let i = 0; i < 5; i++) { frames(G, 1, () => park(G)); assert.ok(miss(G, 120 + i * 120), 'miss ' + i); }
  assert.equal(G.lives, lives);
});

test('the courier brings the bonuses back and digs up two more for four nuggets', () => {
  const { G } = crew(['courier', 'jet']);
  const u = { type: 'expand', x: 200, y: 938, vx: 0, vy: 0, a: 0, t: 0 }; G.powerups.push(u);
  G.input.x = 420;
  assert.ok(frames(G, 9, () => { park(G); return u.dead; }) && u.tossed && G.pw.expand > 0, 'brought');
  G.powerups = [];
  const seen = new Set();
  feed(G, 'courier');
  frames(G, 14, () => { park(G); for (const p of G.powerups) seen.add(p); });
  assert.equal(seen.size, 2, 'two bonuses from the sea floor');
  // without it nobody eats or brings them
  const g = crew(['keeper', 'jet']).G, v = { ...u, dead: false, tossed: false, x: 300 };
  g.powerups.push(v);
  frames(g, 8, () => { park(g); assert.ok(!v.fish); });
});

test('bubble, squirt and blaze help now and then, and much more often after four nuggets', () => {
  // the fish roam where they like, so one run is down to luck: several of them, with different seeds
  const count = (role, key, strong, seed) => {
    const { G } = crew([role, 'courier'], 2, seed), f = by(G, role);
    G.levelTime = 5;
    const hp = G.bricks.map(k => k.hp);
    let n = 0, last = 0;
    const seen = new Set();
    if (strong) f.food = FULL;
    G.input.x = G.paddle.x = 420;
    frames(G, 14, () => {
      const b = G.balls[0];
      if (role === 'bubble') { if (b.y > 860 || b.y < 330) Object.assign(b, { x: 420, y: 400, vx: 0, vy: 330, bub: null, free: true }); }
      else if (role === 'fire') { if (b.y < 520 || b.y > 800) Object.assign(b, { x: 200, y: 780, vx: 0, vy: -330, free: true }); } // Blaze spits at a ball that has just left the paddle
      else park(G);
      G.bricks.forEach((k, i) => { k.hp = hp[i] ?? k.hp; }); // the wall stays whole
      if (role === 'bubble') { for (const q of G.bubs) seen.add(q); n = seen.size; return; }
      const v = f[key] || 0; if (v > last) { n += v - last; last = v; }
    });
    return n;
  };
  // more — how many times more often it helps when golden: a bubble floats for a while, and three at once is the limit
  const all = a => a.reduce((x, y) => x + y, 0);
  for (const [role, key, seeds, more] of [['jet', 'squirts', 3, 2], ['bubble', '', 10, 1.5], ['fire', 'kindled', 3, 0]]) {
    const runs = strong => Array.from({ length: seeds }, (_, i) => count(role, key, strong, i + 1)), calm = runs(false);
    assert.ok(calm.every(n => n >= 1 && n <= 4), `${role}: ${calm} on its own`);
    if (more) { const strong = runs(true); assert.ok(all(strong) >= all(calm) * more, `${role}: ${strong} against ${calm}`); }
  }
  const { G } = crew(['fire', 'courier']); feed(G, 'fire');
  frames(G, 10, () => { park(G); return G.lit(G.balls[0]); });
  assert.ok(G.balls.every(b => b.heat === G.HEAT), 'every ball burns, for three bricks');
});

test('the puffer makes the paddle wider, and puffed up it bounces the balls back', () => {
  const wide = pair => { const { G } = crew(pair); frames(G, 1.5, () => park(G)); return G.paddle.hw; };
  const ratio = wide(['puffer', 'courier']) / wide(['jet', 'courier']);
  assert.ok(ratio > 1.1 && ratio < 1.25, 'wider: ' + ratio.toFixed(2));
  const { G } = crew(['puffer', 'courier']), f = by(G, 'puffer');
  feed(G, 'puffer');
  assert.ok(frames(G, 5, () => { park(G); return f.puff > 0.9; }));
  assert.ok(miss(G, 200) && miss(G, 520));
});

test('small fry: one baby per level, three more for four nuggets', () => {
  const { G } = crew(['fry', 'courier']);
  frames(G, 4, () => park(G));
  assert.equal(G.fry.length, 1);
  assert.ok(miss(G), 'it saved the ball');
  feed(G, 'fry');
  frames(G, 5, () => park(G));
  assert.ok(G.fry.filter(q => !q.out).length >= 3);
  G.nextLevel(); G.fry = []; frames(G, 2); G.input.fire = true; frames(G, 1 / 60); G.input.fire = false;
  frames(G, 4, () => park(G));
  assert.equal(G.fry.length, 1, 'a new level — a new baby');
});

test('gold in the belly stays for the next level, the third fish cannot come', () => {
  const { G } = crew(['jet', 'courier']);
  by(G, 'jet').food = 2; G.nextLevel();
  assert.equal(by(G, 'jet').food, 2);
  assert.equal(G.fishes.length, 2);
});

test('the first five bosses hold a fish each; a victory frees it for good', () => {
  for (let sea = 1; sea <= 6; sea++) {
    const { AK, G } = play(sea * 4, 5), who = AK.Shoal.captive(sea), saved = [], said = [];
    AK.UI.banner = t => said.push(t);
    AK.Escort.on = false; // straight to the last blow: the shield and the three acts have tests of their own (escort.test.cjs)
    G.startLevel(); frames(G, 5); G.input.fire = true; frames(G, 1 / 60); G.input.fire = false;
    AK.UI.rescued = r => saved.push(r);
    assert.equal(G.cage?.role ?? null, who, 'sea ' + sea);
    if (!who) continue;
    assert.ok(!AK.Shoal.has(who));
    assert.ok(said.includes('A FISH IN A BUBBLE'), 'the player is told');
    frames(G, 2, () => park(G));
    const c = G.boss.core, b = G.balls[0], boss = G.boss;
    b.free = true;
    let n = 0;
    assert.ok(frames(G, 25, () => { // the last hit in the eye, body parts let the ball through
      c.hp = 1; for (const k of boss.parts) if (k !== c) k.ghost = true;
      if (n++ % 60 === 0) Object.assign(b, { x: c.x, y: c.y + c.rad + 12, vx: 0, vy: -600 });
      return boss.dying;
    }), AK.Seas.at(sea * 4).boss + ' is beaten');
    frames(G, 0.1);
    assert.ok(AK.Shoal.has(who) && G.cage.free > 0);
    assert.deepEqual(saved, [who]);
    let splash = false;
    assert.ok(frames(G, 14, () => { splash ||= !!G.cage?.out; if (!G.cage) return true; G.clearT = Math.max(G.clearT, 1); return false; }), 'it swims away');
    assert.ok(splash, 'the bubble bursts at the water');
    if (sea > 1) continue;
    const again = play(sea * 4, 5).AK; // this one has not saved it
    again.Shoal.add(who); again.G.startLevel();
    assert.equal(again.G.cage, null, 'already free: nobody to hold');
  }
});

test('the card has something to show for every level, and the fish of past bosses are free', () => {
  const AK = game(1), { Seas, Shoal } = AK;
  for (let l = 1; l <= 60; l++) {
    const list = Seas.ahead(l);
    assert.ok(list.length <= 3 && new Set(list).size === list.length, 'level ' + l);
    if (l % 4) assert.ok(list.length > 0, 'level ' + l); else assert.equal(list.length, 0);
  }
  assert.deepEqual([...Seas.ahead(1)], ['explosive']);
  assert.deepEqual([1, 4, 5, 9, 21, 45, 400].map(l => Shoal.open(l).length), [2, 2, 3, 4, 7, 7, 7]);
  assert.deepEqual([...Shoal.reach(9)], ['bubble', 'jet']);
  assert.deepEqual([...Shoal.reach(9)], [], 'nothing new');
});

test('the choice: a new fish takes the place of the earlier one; a broken save changes nothing', () => {
  const { Shoal } = game(1);
  Shoal.choose('jet');
  assert.deepEqual([...Shoal.pick], ['keeper', 'courier'], 'not rescued yet');
  Shoal.reach(9); Shoal.choose('jet'); Shoal.choose('jet');
  assert.deepEqual([...Shoal.pick], ['courier', 'jet']);
  Shoal.choose('bubble');
  assert.deepEqual([...Shoal.pick], ['jet', 'bubble']);
  const data = JSON.parse(JSON.stringify(Shoal.data())), other = game(2).Shoal;
  other.load(data);
  assert.deepEqual(JSON.parse(JSON.stringify(other.data())), data);
  for (const bad of [null, 5, {}, { have: 'x', pick: 3 }, { have: ['shark', null], pick: ['shark', 'keeper'] }, { pick: ['fry', 'jet'] }, { pick: ['keeper', 'keeper'] }]) {
    const s = game(3).Shoal; s.load(bad);
    assert.deepEqual([[...s.have], [...s.pick]], [['keeper', 'courier'], ['keeper', 'courier']], JSON.stringify(bad));
  }
});
