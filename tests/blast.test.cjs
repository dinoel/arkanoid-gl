'use strict';
// Взрывы (js/blast.js): что горит, сколько и какой кадр показывать.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { game, frames } = require('./headless.cjs');

function start(seed = 5) {
  const AK = game(seed);
  const { G } = AK;
  G.newGame(7, false, 1, 'classic');
  frames(G, 1);
  return { AK, G };
}
const boom = (G, x = 360, y = 300) => G.explQ.push({ x, y, t: 0.001 });

test('взрыв разгорается, гаснет и кадр не выходит за последний', () => {
  const { AK, G } = start();
  boom(G, 360, 640); // в стороне от зарядов уровня
  let seen = 0, last = -1;
  frames(G, 5, () => {
    const b = G.blasts.find(q => !q.col);
    if (!b) return seen > 0; // догорел
    const f = AK.Blast.frame(b);
    assert.ok(f >= last && f >= 0 && f < b.set.n - 1, `кадр ${f}`);
    last = f; seen++;
  });
  assert.ok(seen / 60 > 1.2 && seen / 60 < 1.6, `на экране ${(seen / 60).toFixed(2)} с`);
  assert.ok(last > 26, 'дошёл до конца: ' + last);
  assert.equal(G.blasts.filter(q => !q.col).length, 0);
});

test('разбитый кирпич даёт пыль своего цвета', () => {
  const { G } = start();
  const k = G.bricks.find(b => b.alive && b.kind === 'normal');
  G.destroyBrick(k, 0, -200, 400);
  const [d] = G.blasts;
  assert.equal(d.col, k.color);
  assert.ok(d.r > k.rad && d.r < 120, 'размер ' + d.r);
  frames(G, 1);
  assert.equal(G.blasts.length, 0, 'осела');
});

test('в длинной цепочке взрывы не копятся', () => {
  const { G } = start();
  let most = 0, sparks = 0;
  for (let i = 0; i < 24; i++) boom(G, 90 + (i % 6) * 105, 150 + 110 * Math.floor(i / 6));
  frames(G, 4, () => { most = Math.max(most, G.blasts.length); sparks = Math.max(sparks, G.particles.filter(p => p.hot || p.type > 3).length); });
  assert.ok(most > 8 && most <= 32, 'сразу ' + most);
  assert.ok(sparks > 100 && sparks < 700, 'искр ' + sparks); // 24 взрыва порознь дали бы больше тысячи
  assert.equal(G.blasts.length, 0);
});

test('новый уровень начинается без огня', () => {
  const { G } = start();
  boom(G); frames(G, 0.1);
  assert.ok(G.blasts.length);
  G.startLevel();
  assert.equal(G.blasts.length, 0);
});

test('картинка с кадрами — того размера, на который рассчитан шейдер, и не тяжелее 500 КБ', () => {
  const data = fs.readFileSync(path.join(__dirname, '..', 'art', 'blast.webp'));
  assert.equal(data.toString('latin1', 0, 4) + data.toString('latin1', 8, 16), 'RIFFWEBPVP8 ');
  assert.deepEqual([data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff], [4096, 2432]);
  assert.ok(data.length < 500 * 1024, data.length + ' байт');
});
