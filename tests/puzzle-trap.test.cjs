'use strict';
// node --test tests/puzzle-trap.test.cjs — застрять негде: по две минуты демо на каждой новой головоломке,
// и мяч ни разу не топчется десять секунд на пятачке в 60 px.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

// («Морской кавалерии» тут нет: в ней нет мяча)
game(1).Levels.slice(4).forEach((lv, i) => lv.look !== 'cavalry' && test(lv.title, () => {
  const AK = game(5), { G } = AK, track = [];
  const start = () => { G.newGame(5, true, AK.Puzzle.levelOf(4 + i)); track.length = 0; };
  start();
  const L = G.level;
  let next = 0, stuck = null;
  frames(G, 120, () => {
    G.lives = 3;
    if (G.level !== L) start(); // пройден — заново
    const b = G.balls[0];
    if (!b || b.stuck || G.time < next) return;
    next = G.time + 0.5;
    track.push([b.x, b.y]);
    if (track.length > 20) track.shift();
    if (track.length < 20) return;
    const xs = track.map(p => p[0]), ys = track.map(p => p[1]);
    if (Math.max(...xs) - Math.min(...xs) < 60 && Math.max(...ys) - Math.min(...ys) < 60) { stuck = [b.x | 0, b.y | 0]; return true; }
  });
  assert.equal(stuck, null, `мяч застрял у (${stuck})`);
}));
