'use strict';
// node --test tests/puzzle-solve.test.cjs — каждую головоломку можно пройти на три звезды, целясь, как человек:
// бот (puzzle-bot.cjs) видит только луч прицела и ошибается в среднем на 0,6°.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');
const { play } = require('./puzzle-bot.cjs');

game(1).Levels.forEach((lv, i) => {
  // «Маяк» бот решать не умеет: его этапы проходит tests/puzzle.test.cjs, три звезды — tests/focus.test.cjs
  if (lv.focus.id === 'lighthouse') return;
  if (lv.look === 'cavalry') return; // мяча нет — и бот там свой: tests/cavalry-bot.cjs
  if (lv.floors) return; // «Часовая башня» впятеро длиннее: бот проходит её в tests/tower.test.cjs
  test(`${lv.title}: три партии — три победы, на три звезды — почти все`, () => {
    const most = { geode: 270, disco: 300 }[lv.look] || 150; // «Жеода» и «Последний танец» — самые долгие из тех, что без этажей: в них события с паузами
    const runs = [1, 2, 3].map(seed => play(i, seed, undefined, most + 50));
    for (const r of runs) assert.ok(r.stars, JSON.stringify(r));
    assert.ok(runs.filter(r => r.stars === 3).length >= 2, JSON.stringify(runs.map(r => r.stars)));
    assert.ok(runs.every(r => r.time < most), 'дольше ' + most + ' с не ходит: ' + runs.map(r => Math.round(r.time)));
  });
});
