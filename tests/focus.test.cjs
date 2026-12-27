'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

function lighthouse(water = false, seed = 3) {
  const { G, Focus } = game(seed, { water });
  G.newGame(3, false, 1, 'puzzle');
  const shoot = (x, y) => {
    assert.ok(Focus.begin(G, 1), 'фокус заряжен');
    Focus.point(G.focus.aim, x, y);
    Focus.release(G);
  };
  return { G, Focus, f: G.focus, b: G.balls[0], shoot };
}

test('фокус ставит физику на паузу, подача бесплатна, повторный поворот требует заряд', () => {
  const { G, Focus, f, b, shoot } = lighthouse();
  frames(G, 1);
  shoot(400, 460);
  frames(G, 0.3);
  assert.ok(f.ready);
  const rotor = G.bricks.find(k => k.motion);
  const state = () => [b.x, b.y, rotor.x, rotor.y, G.levelTime, G.paddle.x];
  const before = state();
  assert.ok(Focus.begin(G, 'Space'));
  G.input.x = 50;
  frames(G, 2);
  assert.deepEqual(state(), before);
  const k = f.keys.find(k => k.y > 300);
  Focus.point(f.aim, k.x, k.y);
  const d = Focus.trace(G, b, f.aim.angle);
  assert.ok(Math.abs(b.y + Math.sin(f.aim.angle) * d - (k.y + 13 + b.r)) < 0.1);
  Focus.release(G);
  assert.ok(!Focus.begin(G, 1));
  assert.ok(frames(G, 1.5, () => !k.alive), 'мяч без разброса доходит до ключа');
  assert.ok(f.ready && !b.precise);
  assert.equal(f.strokes, 1);
});

test('луч учитывает будущий поворот лопастей, расчёт не сдвигает мотор', () => {
  const { G, Focus, shoot } = lighthouse();
  let blocked = 0, open = 0;
  for (let i = 0; i < 10; i++) {
    G.newGame(3, false, 1, 'puzzle');
    frames(G, 1 + i * 0.2);
    const f = G.focus, ball = G.balls[0], k = G.bricks.find(k => k.motion);
    const t = k.pz.mt, a = Math.atan2(f.gem.y - ball.y, f.gem.x - ball.x);
    const d = Focus.trace(G, ball, a);
    assert.equal(k.pz.mt, t);
    const hit = Math.hypot(f.gem.x - ball.x, f.gem.y - ball.y) - d < 36;
    shoot(f.gem.x, f.gem.y);
    assert.ok(frames(G, 1, () => !ball.precise));
    assert.equal(!G.focus.gem.alive, hit, 'прицел предсказывает, открыт ли кристалл');
    if (hit) open++; else blocked++;
  }
  assert.ok(open && blocked);
});

test('потеря жизни не сбрасывает ключи, лишает звезды и возвращает фокус', () => {
  const { G, f, b, shoot } = lighthouse();
  const key = f.keys[0];
  G.destroyBrick(key, 0, 0, 1, true);
  shoot(360, 500);
  frames(G, 0.4);
  shoot(20, 960);
  assert.ok(frames(G, 2, () => G.lives === 2));
  assert.ok(!f.clean && !key.alive && f.ready && G.balls[0] !== b);
  for (const heart of f.hearts) G.destroyBrick(heart, 0, 0, 1, true);
  frames(G, 0.1);
  assert.equal(f.result.stars, 1);
  G.newGame(3, false, 1, 'puzzle');
  assert.ok(G.focus.clean && G.focus.keys.every(k => k.alive) && !G.focus.result);
});

test('Маяк с водой и гравитацией — три звезды только ракеткой и фокусом', () => {
  const { G, f, b, shoot } = lighthouse(true, 7); // запись держится на этом сиде: от него зависит, как упадут в воду осколки и качнут мяч
  const wait = (condition, seconds = 6) => {
    assert.ok(frames(G, seconds, () => {
      G.input.x = b.x;
      return condition();
    }), String(condition));
  };
  // Запись партии на фиксированном сиде. Ни телепортаций, ни прямых ударов из теста.
  G.input.x = 102; frames(G, 0.4);
  shoot(102, 87);
  wait(() => !f.keys[0].alive);
  wait(() => b.y > 720);
  shoot(245, 417);
  wait(() => !f.keys[2].alive);
  wait(() => f.strokes === 2);
  wait(() => b.y < 810);
  shoot(618, 87);
  wait(() => f.door.ghost);
  wait(() => b.y > 490);
  shoot(515, 540);
  wait(() => !f.gem.alive);
  wait(() => f.strokes === 3);
  wait(() => b.y < 740);
  shoot(216, 270); // от нижней кладки заходим слева
  wait(() => b.x < 180 && b.y > 680 && f.ready);
  shoot(240, 357);
  wait(() => f.slow > 0);
  wait(() => b.y < 321);
  shoot(503, 237);
  wait(() => G.puzzle.flip.b);
  wait(() => b.y > 560, 9);
  shoot(170, 490);
  wait(() => f.slow > 0);
  shoot(446, 117);
  wait(() => !f.hearts[3].alive);
  wait(() => f.slow > 0);
  shoot(273, 117);
  wait(() => G.state === 'clear');
  assert.equal(f.result.stars, 3);
  assert.equal(f.result.strokes, 3);
  const result = f.result;
  frames(G, 4);
  assert.equal(G.state, 'over');
  assert.equal(f.result, result, 'результат начислен один раз');
});

test('фокус работает на ручных уровнях, в демо и крушении его нет', () => {
  const { G, Focus } = lighthouse();
  G.newGame(3, false, 1);
  assert.ok(!Focus.begin(G, 'Space'));
  G.nextLevel();
  assert.ok(G.focus && !G.challenge);
  G.nextLevel();
  assert.ok(G.focus && G.level === 3 && G.lv.title === 'Twins');
  G.nextLevel();
  assert.ok(!G.focus && G.boss);
  G.newGame(3, true, 2);
  assert.ok(!G.focus && G.puzzle);
  G.newGame(3, false, 1, 'mine');
  assert.ok(!G.focus && G.mine);
});

test('на всём ходу створок и колец остаётся проход шириной в мяч', () => {
  const { G, Puzzle, Levels, P } = game(3);
  for (let i = 1; i < Levels.length; i++) {
    if (Levels[i].look === 'cavalry') continue; // там нет ни мяча, ни створок
    G.newGame(3, false, Puzzle.levelOf(i), 'puzzle');
    const gap = 2 * G.balls[0].r;
    for (let t = 0; t < 24; t += 1 / 30) {
      for (const k of G.focus.motors) {
        P.pose(k.motion, k.bx, k.by, k.bang, t, k);
        P.transform(k.local, k.x, k.y, k.ang, k.world);
      }
      for (const k of G.focus.motors) {
        if (k.motion.type === 'shift') continue; // ряды сейфа ходят впритык, как ящики: мяч между ними не лезет
        for (let j = 0; j < k.world.length; j += 2) {
          assert.ok(k.world[j] >= G.L + gap && k.world[j] <= G.R - gap && k.world[j + 1] >= G.T + gap);
        }
        for (const other of G.bricks) {
          // вагоны одного поезда и звенья одного маятника едут вместе
          if (other.motion?.type === k.motion.type && (k.motion.type === 'track' || (k.motion.type === 'swing' && k.motion.px === other.motion.px))) continue;
          if (other === k || Math.hypot(k.x - other.x, k.y - other.y) > k.rad + other.rad + gap) continue;
          assert.ok(!P.overlap(k.world, other.world, gap), G.lv.title + ' · ' + t);
        }
      }
    }
  }
});

test('просветы и преграды в прицеле совпадают с первым ударом при разных фазах', () => {
  const { G, Puzzle, Levels, Focus } = game(3);
  for (let i = 1; i < 4; i++) {
    let open = 0, closed = 0;
    for (let j = 0; j < 20; j++) {
      G.newGame(3, false, Puzzle.levelOf(i), 'puzzle');
      const f = G.focus, b = G.balls[0], k = (f.keys.length ? f.keys : f.hearts)[j % 2];
      Focus.begin(G, 1);
      frames(G, j * 0.174);
      assert.equal(G.levelTime, 0);
      const a = f.aim;
      Focus.point(a, k.x, k.y);
      const d = Focus.trace(G, b, a.angle, a), x = b.x, y = b.y;
      if (a.target === k) open++; else if (a.blade) closed++;
      Focus.release(G);
      assert.ok(frames(G, 2, () => !b.precise));
      assert.equal(!k.alive, a.target === k, G.lv.title);
      assert.ok(Math.abs(Math.hypot(b.x - x, b.y - y) - d) < 14, 'точность до одного кадра');
    }
    assert.ok(open && closed, G.lv.title + ' · можно поймать окно');
  }
});

// Входы игрока для трёх партий. Время удержания при подаче задаёт стартовую
// фазу. Дальше ждём, когда прицел покажет свободный путь к следующей цели.
for (const [level, x, hold, route] of [
  [3, 360, 135, ['left', 'gem', 'right']],
  [6, 125, 155, ['keyL', 'keyR', 'gem', 'bomb']],
  [7, 360, 245, ['gem', 'left', 'right']],
]) test('три звезды без телепортаций, уровень ' + level, () => {
  const { G, Focus } = game(7);
  G.newGame(3, false, level, 'puzzle');
  const f = G.focus, b = G.balls[0];
  const targets = {
    left: f.hearts[0], right: f.hearts[1], gem: f.gem, keyL: f.keys[0], keyR: f.keys[1],
    bomb: G.bricks.find(k => k.kind === 'explosive'),
  };
  G.input.x = x;
  frames(G, 0.4);
  function wait(check) {
    assert.ok(frames(G, 16, () => {
      G.input.x = b.x;
      return check();
    }), G.lv.title);
  }
  const preview = {};
  for (const key of route) {
    const k = targets[key];
    if (!b.stuck) wait(() => {
      if (!f.ready) return false;
      Focus.trace(G, b, Math.atan2(k.y - b.y, k.x - b.x), preview);
      return preview.target === k;
    });
    assert.ok(Focus.begin(G, 1));
    if (b.stuck) frames(G, hold / 60);
    // В «Затмении» ловим подвижный кристалл на середине его пути.
    Focus.point(f.aim, k.bx, k.by);
    Focus.trace(G, b, f.aim.angle, f.aim);
    assert.equal(f.aim.target, k, key);
    Focus.release(G);
    wait(() => !k.alive);
  }
  wait(() => G.state === 'clear');
  assert.equal(f.result.stars, 3);
  assert.ok(f.result.clean && G.lives >= 3, 'жизни не потеряны, бонус может дать дополнительную');
});
