'use strict';
// node --test tests/input.test.cjs — что игра делает с вводом (G.input): палец, ведущий ракетку, не включает
// магнит, а лазер стреляет; и скорость мяча по уровням. Сами касания и кнопки проверяет browser-phone.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

function playing(seed, level = 1) {
  const AK = game(seed), G = AK.G;
  G.newGame(seed, false, level);
  G.input.x = 360;
  frames(G, 3); // кирпичи встали на места
  G.input.fire = true;
  frames(G, 0.1);
  G.input.fire = false;
  assert.equal(G.state, 'play');
  return G;
}

test('палец, ведущий ракетку, не притягивает мяч, второй — притягивает', () => {
  const G = playing(5);
  Object.assign(G.input, { held: true, steer: true });
  let most = 0;
  frames(G, 0.5, () => { most = Math.max(most, G.magnet); });
  assert.equal(most, 0, 'одним пальцем магнит не включается');
  G.input.steer = false;
  frames(G, 0.3);
  assert.ok(G.magnet > 0.9, 'второй палец включил магнит');
  G.input.steer = true;
  frames(G, 0.5);
  assert.ok(G.magnet < 0.05, 'отпустил второй — магнит выключился');
});

test('пальцем, который всё время на поле, можно пройти кладку', () => {
  const G = playing(7), before = G.bricks.filter(k => k.alive).length;
  Object.assign(G.input, { held: true, steer: true });
  frames(G, 40, () => {
    const b = G.balls.reduce((a, q) => (q.vy > 0 && (!a || q.y > a.y) ? q : a), null);
    if (b) G.input.x = b.x + Math.sin(G.time * 1.7) * 30;
    G.input.fire = G.state === 'serve';
  });
  const left = G.level > 1 ? 0 : G.bricks.filter(k => k.alive).length;
  assert.ok(left < before * 0.8, `разбито ${before - left} из ${before}`);
});

test('лазер стреляет, пока палец ведёт ракетку', () => {
  const G = playing(5);
  G.pw.laser = 5;
  Object.assign(G.input, { held: true, steer: true });
  assert.ok(frames(G, 1, () => G.lasers.length > 0));
});

test('мяч ускоряется первые уровни, дальше скорость постоянна', () => {
  const G = playing(5), speed = (level, time) => { G.level = level; G.levelTime = time; return G.targetSpeed(); };
  assert.equal(speed(1, 0), 470);
  assert.ok(speed(3, 0) > speed(2, 0));
  assert.equal(speed(6, 0), 560);
  assert.equal(speed(30, 0), 560);
  assert.ok(Math.abs(speed(30, 500) - 616) < 0.01, 'внутри уровня — не больше чем на десятую');
});
