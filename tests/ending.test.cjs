// The end of the game: the last ball falls in slow motion, then the field stays on screen with the place where it fell
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

// A level with one ball falling at (x, y); the paddle waits at pad, the fish are out of the way
function falling({ seed = 3, lives = 1, x = 250, y = 700, vx = 0, vy = 480, pad = 600, water = true } = {}) {
  const AK = game(seed, { water }), { G } = AK, calls = [];
  AK.UI.gameOver = (...a) => calls.push(a);
  G.newGame(seed, false, 7, 'classic');
  G.input.x = pad;
  frames(G, 2);
  G.lives = lives; G.state = 'play';
  const b = G.balls[0];
  Object.assign(b, { stuck: false, x, y, vx, vy });
  const away = () => { G.fishes.forEach(f => { f.x = 60; f.y = 1200; }); };
  away();
  return { AK, G, b, calls, away };
}
// Plays until the state is s or secs of screen time pass; returns the time and the slowest pace on the way
function until(t, s, secs = 12) {
  let n = 0, min = 1, slow = 0;
  frames(t.G, secs, () => { n++; t.away(); min = Math.min(min, t.G.pace); if (t.G.pace < 0.5) slow++; return t.G.state === s; });
  return { t: n / 60, min, slow: slow / 60 };
}

test('the last ball of the last life falls in slow motion', () => {
  for (const water of [true, false]) for (const [x, vx, vy, pad] of [[250, 0, 480, 600], [150, 160, 430, 640], [560, -90, 600, 90], [300, 40, 260, 600], [250, 0, 760, 600]]) {
    const t = falling({ x, vx, vy, pad, water }), r = until(t, 'over');
    assert.equal(t.G.state, 'over');
    assert.ok(r.min < 0.3, `pace ${r.min.toFixed(2)}`);
    assert.ok(r.slow > 0.7 && r.slow < 1.7, `${r.slow.toFixed(2)} s of slow motion`);
  }
});

test('time does not slow while the game goes on: another life, another ball, or the paddle is there', () => {
  const lives = falling({ lives: 2 });
  assert.equal(until(lives, 'serve').min, 1, 'a life is left');
  assert.equal(lives.G.lives, 1);

  const two = falling();
  two.G.balls.push({ ...two.b, x: 400, y: 600, vx: 0, vy: -200, trail: [], way: [] });
  two.G.bricks.forEach(k => { k.alive = k.y < 150; });
  let min = 1;
  frames(two.G, 0.75, () => { two.away(); min = Math.min(min, two.G.pace); return two.G.balls.length < 2; });
  assert.equal(two.G.balls.length, 1, 'one ball is lost');
  assert.equal(min, 1, 'the other one is still up');

  for (const off of [0, 40, 75]) { // the paddle catches it, though barely
    const t = falling({ x: 400 + off, pad: 400 });
    let m = 1;
    frames(t.G, 1, () => { t.away(); m = Math.min(m, t.G.pace); return t.b.vy < 0; });
    assert.ok(t.b.vy < 0, `${off} px off: caught`);
    assert.equal(m, 1, `${off} px off: no slow motion`);
  }
});

test('a fish that catches the last ball ends the slow motion', () => {
  const t = falling(), { G, b } = t;
  frames(G, 5, () => { t.away(); return G.pace < 0.4; });
  assert.ok(G.pace < 0.4 && G.balls.length === 1);
  const f = G.fishes[0];
  Object.assign(f, { hold: b }); G.balls.length = 0;
  let back = 0;
  frames(G, 1.2, () => { back = G.pace; });
  assert.notEqual(G.state, 'over');
  assert.equal(back, 1, 'time is back to normal');
});

test('the field stays as it was: the words come a moment later, only once', () => {
  const t = falling(), { G, calls, AK } = t;
  until(t, 'over');
  assert.equal(calls.length, 0, 'first only the field');
  assert.ok(G.waves.length, 'a wave marks the place');
  const shot = () => JSON.stringify([G.bricks.map(k => [k.alive, k.x, k.y, k.hp]), G.score, G.level, G.goal, G.balls.length]), was = shot();
  frames(G, AK.End.HOLD - 0.1);
  assert.equal(calls.length, 0);
  frames(G, 0.2);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 2), [G.score, 7]);
  const fish = G.fishes[0].x, time = G.time;
  G.input.fire = true;
  frames(G, 6);
  assert.equal(calls.length, 1, 'only once');
  assert.equal(shot(), was, 'not a brick has changed');
  assert.equal(G.state, 'over');
  assert.equal(G.lives, 0);
  assert.ok(!G.demo);
  assert.ok(G.time > time + 5 && G.fishes[0].x !== fish, 'the sea lives on at the usual pace');
});

test('the mark is where the ball met the water, and its path leads there', () => {
  const t = falling({ x: 200, vx: 180, vy: 430, pad: 650 }), { G, AK, b } = t;
  let sea = null;
  frames(G, 8, () => { t.away(); if (sea === null && b.y + b.r > AK.Water.shoreAt(b.x)) sea = b.x; return G.state === 'over'; });
  const e = G.end, [x, y] = AK.End.at(G), n = e.way.length;
  assert.equal(e.why, 'ball');
  assert.ok(Math.abs(x - sea) < 16, `mark ${x.toFixed(0)}, the ball entered at ${sea.toFixed(0)}`);
  assert.ok(Math.abs(y - AK.Water.shoreAt(x)) < 1, 'on the water');
  assert.ok(n >= 16, 'the path is long enough to read');
  assert.ok(Math.hypot(e.way[n - 2] - x, e.way[n - 1] - y) < 45, 'and ends at the mark');
  for (let i = 2; i < n; i += 2) assert.ok(Math.hypot(e.way[i] - e.way[i - 2], e.way[i + 1] - e.way[i - 1]) < 30, 'without jumps');
});

test('after a second chance the same field goes on', () => {
  const t = falling(), { G } = t;
  until(t, 'over');
  frames(G, 2);
  const alive = G.bricks.filter(k => k.alive).length;
  G.revive(2);
  assert.equal(G.state, 'serve');
  assert.equal(G.lives, 2);
  assert.equal(G.end, null, 'the mark is gone');
  assert.equal(G.bricks.filter(k => k.alive).length, alive);
  frames(G, 1.5);
  assert.equal(G.pace, 1);
  assert.equal(G.balls.length, 1);
  G.newGame(4, false, 1, 'classic');
  assert.equal(G.end, null);
});
