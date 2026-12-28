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
  if (!bs.stoic(2.4)) { bs.daze = 2.4; bs.diving = false; } // как в escort.js
  assert.ok(run(0.5, () => !low()), 'поднялся');
  assert.ok(bs.daze > 1.5 && !h.kind);
});

test('водоворот: мяч внутри кольца затягивает и глотает, а снаружи он летит, как летел', () => {
  const { G, bs, h, run, order } = hunt();
  order('suck');
  assert.ok(run(2, () => h.phase === 'pull'));
  run(0.2);
  const b = free(G, bs.maw.x + 203 * h.face, 690, -148 * h.face, -478);
  assert.ok(run(3.5, () => b.grip), 'проглотил');
  assert.ok(run(3, () => !b.grip), 'выплюнул');
  assert.ok(b.vy > 0 && Math.hypot(b.vx, b.vy) > 200);
  b.free = false; order('suck');
  assert.ok(run(2, () => h.phase === 'pull'));
  run(0.5);
  // один и тот же полёт наискосок: под самым кольцом и внутри него
  const way = y => { free(G, bs.maw.x - 60, bs.maw.y + y, 340, -340); run(0.15); b.free = false; return Math.atan2(b.vx, -b.vy); };
  const out = way(365), into = way(200);
  assert.ok(run(5, () => !h.kind && h.pull < 0.01)); run(0.5);
  const calm = way(365);
  assert.ok(Math.abs(out - calm) < 0.02, `снаружи летит, как в тихой воде: ${out.toFixed(2)} и ${calm.toFixed(2)}`); assert.ok(Math.abs(into - calm) > 0.3, 'внутри закрутило');
});

test('водоворот — первый приём, и длится он четыре секунды', () => {
  const { h, run } = hunt();
  assert.ok(run(10, () => h.kind)); assert.equal(h.kind, 'suck');
  let t = 0;
  run(8, () => { t += 1 / 60; return !h.kind; });
  assert.ok(t > 4.2 && t < 5.4, t.toFixed(1));
});

// Фонарик свиты разбит
const lamp = G => { const k = G.escort.list.find(k => k.alive && !k.ghost); assert.ok(k, 'фонарик есть'); G.destroyBrick(k, 0, 0, 300); };
const lamps = (G, run) => assert.ok(run(12, () => G.escort.list.filter(k => k.alive && k.esc.here).length > 3));

test('один фонарик приём не срывает, а ослабляет; оглушение приходит следом', () => {
  const { G, bs, h, run, order } = hunt();
  lamps(G, run); order('suck');
  assert.ok(run(2, () => h.pull > 0.9));
  lamp(G); run(0.5);
  assert.ok(h.kind === 'suck' && h.pull < 0.6 && h.pull > 0.4, 'тянет вполсилы: ' + h.pull);
  assert.equal(bs.daze, 0, 'ещё не оглушён');
  assert.ok(run(5, () => !h.kind)); assert.ok(bs.daze > 0.5, 'а теперь — да');
  order('lunge'); lamp(G); G.input.x = G.paddle.x;
  assert.ok(run(4, () => h.phase === 'stuck'), 'бросился'); assert.equal(h.miss, 1, 'но мимо'); assert.ok(!(G.paddle.bit > 0));
  order('fry'); lamp(G);
  assert.ok(run(3, () => h.phase === 'spill')); run(0.4);
  const fry = G.shots.filter(s => s.kind === 'fry'); assert.ok(fry.length > 1 && fry.every(s => !s.home), 'мальки врассыпную');
});

test('два фонарика за один водоворот его срывают', () => {
  const { G, bs, h, run, order } = hunt();
  lamps(G, run); order('suck');
  assert.ok(run(2, () => h.pull > 0.9));
  lamp(G); run(0.3); lamp(G);
  assert.equal(h.kind, null); assert.ok(bs.daze > 1.5);
  assert.ok(run(1, () => h.pull < 0.1), 'вода успокоилась');
});

test('горящий мяч в пасть срывает водоворот и гаснет, обычный — нет', () => {
  const { G, bs, h, run, order } = hunt();
  order('suck');
  assert.ok(run(2, () => h.phase === 'pull')); run(0.4);
  const b = free(G, bs.maw.x, bs.maw.y + 90, 0, -400); G.ignite(b, 3, 5);
  assert.ok(run(1.5, () => !h.kind), 'сорван');
  assert.ok(!b.grip && !G.lit(b) && bs.daze > 1.4);
  run(0.3); assert.ok(b.vy > 0 || b.y > bs.maw.y, 'мяч отлетел');
});

test('бросок срывает только попадание в горящий глаз', () => {
  for (const [dx, off] of [[0, true], [150, false]]) {
    const { G, bs, h, run, order } = hunt();
    lamps(G, run); order('lunge'); run(0.7);
    const e = bs.parts.find(k => k.boss === 'lamp');
    const b = free(G, e.x + dx, e.y, 0, -5);
    run(0.05, () => { if (dx) Object.assign(b, { x: e.x + dx, y: e.y }); return false; });
    assert.equal(h.kind === null, off, `мяч в ${dx} px от глаза`); assert.equal(bs.daze > 1, off);
  }
});

test('стайку мальков срывает мяч в открытую пасть, пока он целится', () => {
  const { G, bs, h, run, order } = hunt();
  order('fry');
  assert.ok(run(2, () => bs.charge > 0.4));
  free(G, bs.maw.x, bs.maw.y + 20, 0, -300);
  assert.ok(run(0.2, () => !h.kind), 'сорвано'); run(0.5);
  assert.ok(!bs.charging && bs.daze > 0.5 && !G.shots.some(s => s.kind === 'fry'));
});

test('щит не лопнет, пока удильщик не покажет все три приёма, но вечно он этого не ждёт', () => {
  for (const idle of [false, true]) {
    const { G, bs, h, run } = hunt(), e = G.escort, c = bs.core, seen = new Set();
    let n = 0;
    const down = run(80, () => {
      if (h.kind) seen.add(h.kind);
      if (idle) bs.cool = 5; // так ничего и не показал
      if (n++ % 20 === 0 && e.seen > 0 && e.shield.on) G.damageBrick(c, 1, c.x, c.y, 0, 0, 0, 0, -1, null);
      return !e.shield.on;
    });
    assert.ok(down, 'лопнул');
    assert.equal(seen.size, idle ? 0 : 3, [...seen].join(' '));
    assert.ok(idle ? n > 40 * 60 && n < 55 * 60 : n < 35 * 60, (n / 60).toFixed(0) + ' с');
  }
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
