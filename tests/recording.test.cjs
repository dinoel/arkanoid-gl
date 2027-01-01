'use strict';
// node --test tests/recording.test.cjs — разбор записи с телефона (tools/recording.cjs): насколько было интересно играть.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { interest } = require('../tools/recording.cjs');

// снимок поля: время, мс; состояние; очки; жизни; кирпичи
const shot = (t, state, score, lives, bricks) => [t, state, 1, score, lives, 360, [], bricks];

test('паузы, потери и темп считаются по снимкам, пока мяч в игре', () => {
  const shots = [];
  let score = 0, bricks = 40;
  for (let i = 0; i < 20; i++) shots.push(shot(1000 + i * 500, 'play', (score += 10), 3, --bricks)); // 10 с: событие каждые полсекунды
  for (let i = 20; i < 44; i++) shots.push(shot(1000 + i * 500, 'play', score, 3, bricks));             // 12 с тишины
  shots.push(shot(23000, 'play', score + 10, 3, --bricks));
  for (let i = 0; i < 6; i++) shots.push(shot(23500 + i * 500, 'serve', score + 10, 2, bricks));        // мяч упущен, подача
  shots.push(shot(26500, 'clear', score + 10, 2, 0));
  const head = { events: [[900, 'level', { mode: 'classic', level: 5, skill: 0.3 }], [30000, 'level', { mode: 'puzzle', level: 2 }], [900, 'picture', 'x']], shots: [...shots, shot(31000, 'play', 0, 3, 9), shot(39000, 'play', 0, 3, 9)] };
  const list = interest(head);
  assert.equal(list.length, 1, 'только «Классика»');
  const [v] = list;
  assert.equal(v.level, 5); assert.equal(v.lost, 1); assert.equal(v.done, true); assert.equal(v.skill, 0.3);
  assert.ok(Math.abs(v.time - 22) < 0.6, 'время ' + v.time);
  assert.ok(Math.abs(v.gap - 12.5) < 0.6, 'пауза ' + v.gap);
  assert.ok(Math.abs(v.quiet - 8.5 / 22) < 0.05, 'тишина ' + v.quiet);
  assert.ok(Math.abs(v.rate - (20 / 22) * 60) < 6, 'в минуту ' + v.rate);
});

test('пустая запись и один снимок не ломают разбор', () => {
  assert.deepEqual(interest({ events: [], shots: [] }), []);
  assert.deepEqual(interest({ events: [[0, 'level', { mode: 'classic', level: 1 }]], shots: [shot(10, 'play', 0, 3, 5)] }), []);
});
