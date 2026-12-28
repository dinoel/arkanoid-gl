'use strict';
// Охота Глубинного удильщика (js/hunt.js): бросок из темноты, водоворот, стайка мальков.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames, fight, park, BOSSES } = require('./headless.cjs');

// Бой, в котором мяч никому не мешает, фонарики свиты не разбиваются и удильщик делает приём, который ему закажут
function hunt(seed = 5) {
  const { AK, G } = fight('angler', seed), bs = G.boss, h = bs.lure();
  const run = (secs, each) => frames(G, secs, () => { park(G); return each && each(); });
  const calm = () => run(30, () => { bs.cool = Math.max(bs.cool, 3); return !h.kind && !bs.daze && bs.maw.y < 480; });
  const order = kind => { assert.ok(calm()); h.next = kind; bs.cool = 0; assert.ok(run(3, () => h.kind === kind), kind + ': начал'); };
  return { AK, G, bs, h, run, order };
}
const free = (G, x, y, vx, vy) => { const b = G.balls[0]; Object.assign(b, { free: true, x, y, vx, vy }); return b; };

test('удильщик не простаивает: все три приёма за первые полминуты, и дальше бьёт часто', () => {
  const { h, G, run } = hunt(), seen = [], at = [];
  let was = null, t = 0;
  run(60, () => { t += 1 / 60; G.paddle.stun = 0; if (h.kind && h.kind !== was) { seen.push(h.kind); at.push(t); } was = h.kind; return false; });
  assert.ok(new Set(seen.filter((_, i) => at[i] < 30)).size === 3, seen.join(' '));
  assert.ok(seen.length >= 9, `${seen.length} атак за минуту`);
});

test('бросок: сперва гаснет фонарь и сходятся зубы; остался — надкусит ракетку, ушёл — цел, а он увяз', () => {
  for (const stay of [true, false]) {
    const { G, bs, h, run, order } = hunt();
    G.input.x = 360; order('lunge');
    let warn = 0, dark = 0, still = 0, x = null;
    assert.ok(run(6, () => {
      const m = h.mark();
      if (h.phase === 'stalk') { warn += 1 / 60; dark = Math.max(dark, h.out); if (m.lock) { assert.ok(x === null || x === m.x, 'замер'); x = m.x; still += 1 / 60; if (!stay) G.input.x = 560; } }
      return h.phase === 'stuck';
    }), 'клацнул');
    assert.ok(warn > 1.1 && still > 0.25, `предупредил за ${warn.toFixed(2)} с, замер за ${still.toFixed(2)}`);
    assert.ok(dark > 0.9, 'фонарь погас');
    assert.equal(G.paddle.bit > 0, stay, stay ? 'надкушена' : 'цела'); assert.equal(G.paddle.stun > 0, stay);
    assert.equal(h.miss, stay ? 0 : 1);
    const hw = G.paddle.hw;
    run(1);
    if (stay) assert.ok(G.paddle.hw < hw * 0.85, 'стала короче');
    assert.ok(run(8, () => !(G.paddle.bit > 0))); run(1);
    if (stay) assert.ok(G.paddle.hw > hw * 0.95, 'и снова прежняя');
    assert.ok(bs.core.alive);
  }
});

test('бросок не вбивает мяч под ракетку: он либо в пасти, либо отлетает вверх', () => {
  for (const dx of [-90, -30, 0, 40, 110]) {
    const { G, h, run, order } = hunt();
    G.input.x = 360; order('lunge');
    assert.ok(run(4, () => h.phase === 'dash'));
    const b = free(G, h.mark().x + dx, 780, 0, 260);
    assert.ok(run(1, () => h.phase === 'stuck'));
    run(0.1);
    assert.ok(b.grip || b.vy < 0 || Math.abs(dx) > 100, `мяч в ${dx} px: ${b.grip ? 'в пасти' : b.vy.toFixed(0)}`);
    assert.equal(G.lives > 0 && G.balls.includes(b), true);
  }
});

test('оглушённый сразу после укуса не висит над ракеткой', () => {
  const { G, bs, h, run, order } = hunt();
  order('lunge');
  const low = () => bs.parts.some(k => k.alive && !k.ghost && k.y + k.rad > G.paddle.y - 110);
  assert.ok(run(4, () => h.phase === 'stuck') && low(), 'внизу');
  bs.daze = 2.4;
  assert.ok(run(0.5, () => !low()), 'поднялся');
  assert.ok(bs.daze > 1.5 && !h.kind);
});

test('водоворот затягивает мяч, который летел мимо, и выплёвывает его', () => {
  const { G, bs, h, run, order } = hunt();
  order('suck');
  assert.ok(run(2, () => h.phase === 'pull'));
  const b = free(G, bs.maw.x + 190 * h.face, bs.maw.y + 190, 500 * h.face, 60);
  assert.ok(run(2.6, () => b.grip), 'проглотил');
  assert.ok(run(3, () => !b.grip), 'выплюнул');
  assert.ok(b.vy > 0 && Math.hypot(b.vx, b.vy) > 200);
});

test('разбитый фонарик срывает водоворот, и мяч летит дальше', () => {
  const { G, bs, h, run, order } = hunt();
  assert.ok(run(12, () => G.escort.list.some(k => k.alive && k.esc.here)));
  order('suck');
  assert.ok(run(2, () => h.pull > 0.8));
  G.destroyBrick(G.escort.list.find(k => k.alive && !k.ghost), 0, 0, 300);
  assert.ok(run(0.6, () => !h.kind && h.pull < 0.3), 'сорван');
  assert.ok(bs.daze > 0);
});

test('со второго акта бросков подряд больше', () => {
  const { G, bs, h, run, order } = hunt();
  const count = () => { let n = 0, was = ''; order('lunge'); run(14, () => { G.paddle.stun = 0; if (h.phase === 'dash' && was !== 'dash') n++; was = h.phase; return !h.kind; }); return n; };
  assert.equal(count(), 1);
  bs.wild = 1; assert.equal(count(), 2);
  bs.wild = 2; assert.equal(count(), 3);
});

test('у заводного удильщика «Часовой башни» всё по-старому: он не охотится', () => {
  const AK = game(3);
  const m = AK.Mini.create(AK.G, { kind: 'angler', s: 0.56, x: 360, y: 212, hp: 3 });
  assert.ok(m.toy.nobar && m.toy.lure() === null);
});

test('общие поля боссов у всех одного рода: имя, занятое одним, не перехватил другой', () => {
  const kinds = {}; // поле → род → боссы
  for (const kind of BOSSES) {
    const { G } = fight(kind, 5);
    frames(G, 12, () => { park(G); G.lives = 5; });
    for (const [name, v] of Object.entries(G.boss)) if (v !== null && v !== undefined) ((kinds[name] ||= {})[typeof v] ||= []).push(kind);
  }
  const mixed = Object.entries(kinds).filter(([, by]) => Object.keys(by).length > 1).map(([name, by]) => name + ' ' + JSON.stringify(by));
  assert.deepEqual(mixed, []);
});
