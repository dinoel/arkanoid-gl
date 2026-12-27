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

test('форма и цвет взрыва — по его причине', () => {
  const { AK, G } = start();
  const of = (why, arg, y = 600) => { G.blasts = []; const h = AK.Blast.boom(G, 360, y, 1, why, arg); return { at: G.blasts[0].set.at[0], h }; };
  const usual = of('brick', 0), all = [usual, of('brick', 1), of('forge'), of('sea'), of('saucer'), of('bomb', [1, 0.5, 0.12]), of('heart', [0.45, 1, 0.9])];
  assert.equal(new Set(all.map(q => q.at)).size, 4, 'четыре формы');
  assert.ok(new Set(all.map(q => q.h.c.join())).size >= 5, 'и не меньше пяти цветов');
  // у каждого цвета есть яркий канал и пустой: иначе огонь был бы белёсым
  for (const c of [...all.map(q => q.h.c), of('boss', [0.5, 0.5, 0.5]).h.c]) assert.ok(Math.max(...c) > 0.85 && Math.min(...c) < 0.25, c.join());
  assert.notEqual(of('sea', 0, 200).at, of('sea').at, 'под потолком столбу нет места');
  assert.equal(of('sea', 0, 200).h, of('sea').h);
});

test('в цепочке каждый следующий взрыв другого цвета', () => {
  const { G } = start();
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) - b.rad * 0.5 - G.BLAST_R; // меньше нуля — взрыв a достаёт до b
  // три кирпича подряд: первый достаёт до второго, второй до третьего, а первый до третьего — нет
  const list = G.bricks.filter(k => k.alive && k.kind === 'normal');
  let row;
  for (const a of list) for (const b of list) for (const c of list) {
    if (!row && a !== b && c !== b && gap(a, b) < -3 && gap(b, c) < -3 && gap(a, c) > 3) row = [a, b, c];
  }
  for (const k of G.bricks) if (k.kind === 'explosive' && !row.includes(k)) k.alive = false;
  for (const k of row) k.kind = 'explosive';
  G.destroyBrick(row[0], 0, -100, 300);
  const seen = [];
  frames(G, 2, () => { for (const b of G.blasts) if (!b.col && !seen.includes(b)) seen.push(b); });
  assert.equal(seen.length, 3);
  assert.equal(new Set(seen.map(b => b.hue)).size, 3, 'три цвета');
  assert.ok(seen[0].set !== seen[1].set, 'первый — шар, дальше — искры веером');
  // отдельный взрыв после цепочки снова обычный
  boom(G, 360, 640); G.blasts = []; frames(G, 0.05);
  assert.equal(G.blasts.find(b => !b.col).hue, seen[0].hue);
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
  assert.deepEqual([data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff], [4096, 3712]);
  assert.ok(data.length < 500 * 1024, data.length + ' байт');
});
