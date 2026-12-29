'use strict';
// node --test tests/geode-tricks.test.cjs — сюрпризы «Жеоды» (geode-tricks.js): каждый из восьми и продолжение с той же глыбой
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, STEP } = require('./geode-lab.cjs');

test('мурена: загораются глаза, хватает мяч и выплёвывает из другой дыры; удар по голове прогоняет её', () => {
  const { G, g, X, s, b, secs, put, open, play, heard, said } = start();
  for (const l of g.lobes) l.hold0 = 1; // доли держатся намертво: проверяем мурену, а не обвал
  open(4, 4); open(3, 3); secs(1);
  const e = play('eel'), den = e.den.slice();
  assert.ok(Math.hypot(e.way[0] - den[0], e.way[1] - den[1]) > 110, 'другая дыра — в стороне');
  secs(1.5);
  assert.ok(e.phase === 'eyes' && e.eyes > 0.9 && e.out < 0.05, 'сначала только глаза');
  assert.ok(heard.includes('gurgle'));
  const bait = d => put(e.x + Math.cos(e.a) * d, e.y + Math.sin(e.a) * d, 10, 5);
  for (let i = 0; i < 90 || e.phase === 'eyes'; i++) { bait(170); G.update(STEP); }
  assert.ok(e.phase === 'hunt' && e.out > 0.6 && said.includes('MORAY EEL'));
  let n = 0;
  while (e.phase === 'hunt' && n++ < 300) { bait(98); G.update(STEP); }
  assert.ok(e.phase === 'gulp' && b.grip?.hide && heard.includes('snap'), 'проглотила');
  const v = G.targetSpeed();
  n = 0; while (e.ball && n++ < 400) G.update(STEP);
  assert.ok(!b.grip && G.balls.includes(b), 'вернула');
  assert.ok(n > 60 && n < 300, 'через ' + (n / 60).toFixed(1) + ' с');
  assert.ok(Math.hypot(e.den[0] - den[0], e.den[1] - den[1]) > 110, 'из другой дыры');
  assert.ok(Math.abs(Math.hypot(b.vx, b.vy) - v) < v * 0.12, 'с обычной скоростью');
  // теперь — по голове
  const was = G.score; let hit = false;
  for (let i = 0; i < 1500 && s.now === e && !e.beaten; i++) {
    if (e.phase === 'spit' && !e.ball || (e.phase === 'hunt' && e.out > 0.8)) { const c = Math.cos(e.a), q = Math.sin(e.a); put(e.x + c * 25 - q * 37, e.y + q * 25 + c * 37, q * 500, -c * 500); } else put(40, 800, 0, -1);
    G.update(STEP); hit ||= e.beaten;
  }
  assert.ok(hit && G.score >= was + 300);
  secs(4); assert.equal(s.now, null, 'спряталась насовсем');
  assert.ok(X.POOL.includes('eel') && s.done.includes('eel'));
});

test('доля с норой мурены упала — мяч на свободе, а она уплывает', () => {
  const { G, g, s, secs, open, play } = start();
  open(4, 4); secs(4, () => !g.falls.length);
  const e = play('eel');
  secs(3);
  g.lobes[e.lobe].wear = 1; g.dirty = true;
  assert.ok(secs(3, () => e.phase === 'flee'));
  let low = 0; const seen = secs(10, () => { low = Math.max(low, e.y); return s.now !== e; });
  assert.ok(seen && low > 960, 'ушла под воду: ' + low);
  assert.ok(G.balls.every(q => !q.grip));
});

test('пемза: падает и плавает, мяч от неё отскакивает, ракетка её толкает, потом тонет', () => {
  const { G, g, s, b, secs, put, play } = start(), p = G.paddle; let far = 0;
  const e = play('raft');
  secs(1); assert.ok(e.pale > 0.5 && !e.body, 'сперва светлеет');
  assert.ok(secs(5, () => e.body?.afloat), 'поплыла');
  const f = e.body;
  assert.ok(f.n >= 3); secs(1.5);
  assert.ok(Math.abs(f.y - G.surfAt(f.x)) < f.r, 'на воде');
  put(f.x, f.y - f.r - 60, 0, 540);
  for (let i = 0; i < 20; i++) G.update(STEP);
  assert.ok(b.vy < 0 && !f.over, 'отскочил, а она цела');
  // ракетка толкает
  p.x = 110; f.x = 330; f.side = 1; const x0 = f.x;
  for (let i = 0; i < 150; i++) { put(40, 300, 0, -1); G.input.active = true; G.input.x = f.x + 60; const was = f.x; G.update(STEP); far = Math.max(far, (f.x - was) * 60); assert.ok(p.x < f.x - 40, 'сквозь неё не пройти'); }
  assert.ok(f.x - x0 > 60, 'сдвинулась на ' + (f.x - x0).toFixed(0)); assert.ok(far < 460, 'но не улетела: ' + far.toFixed(0));
  assert.ok(secs(14, () => !f.afloat && f.soak > 0), 'намокла');
  assert.ok(secs(4, () => s.now !== e));
  secs(8); assert.ok(!g.falls.includes(f), 'утонула');
});

test('чернила: пятно, взрыв, на двенадцать секунд темно, потом рассеиваются', () => {
  const { G, g, X, s, secs, play, heard, said } = start();
  const e = play('ink');
  secs(1.5); assert.ok(e.stain > 0.6 && g.ink === 0 && g.cells[e.i].alive, 'сперва пятно');
  secs(2); assert.ok(!g.cells[e.i].alive && heard.includes('inkBurst') && said.includes('INK'));
  assert.ok(X.gloom(G) > 0.85, 'темно');
  secs(8); assert.ok(X.gloom(G) > 0.85);
  assert.ok(secs(6, () => s.now !== e));
  assert.equal(X.gloom(G), 0);
});

test('малёк: освобождённый плывёт рядом и один раз спасает последний мяч', () => {
  const { G, g, s, b, secs, fly, put, play, kill } = start();
  play('fry'); secs(1);
  assert.equal(s.fry.mode, 'egg');
  kill(s.fry.i); secs(3);
  assert.ok(s.fry.mode === 'guard' && Math.hypot(s.fry.x - G.paddle.x, s.fry.y - G.paddle.y) < 260, 'у ракетки');
  const drown = () => { G.input.active = true; G.input.x = G.paddle.x = 120; put(600, 930, 0, 540); };
  const lives = 3; G.lives = lives; drown();
  let held = false;
  for (let i = 0; i < 240; i++) { G.input.x = 120; G.update(STEP); held ||= !!b.grip; if (held && !b.grip) break; }
  assert.ok(held && !b.grip && b.vy < 0 && b.y < 760, 'поднял и выпустил вверх');
  assert.equal(G.lives, lives, 'жизнь цела'); assert.equal(G.focus.clean, true);
  fly(0.1); drown(); for (let i = 0; i < 120 && G.lives === lives; i++) { G.input.x = 120; G.update(STEP); }
  assert.equal(G.lives, lives - 1, 'второй раз — некому');
  assert.ok(g);
});

test('древняя вода: гасит лаву и карманы, сносит мяч вниз, пролом затягивает чёрным стеклом', () => {
  const { G, g, Z, X, s, b, secs, put, open, play, kill } = start();
  open(4, 5); secs(4, () => !g.falls.length);
  const done = Z.done(G), e = play('spring');
  secs(3); assert.ok(e.on && e.flow > 0.9 && X.bends(G));
  for (const i of Z.HOT) assert.notEqual(g.cells[i].kind, 'explosive', 'карман остыл');
  put(e.x - 60, 700, 520, -140);
  let down = false; for (let i = 0; i < 40; i++) { G.update(STEP); down ||= b.vy > 60; }
  assert.ok(down, 'мяч снесло вниз');
  assert.ok(secs(8, () => s.now !== e)); secs(2);
  const glass = g.cells.filter(k => k.alive && k.slag);
  assert.ok(glass.length >= 2 && glass.every(k => !k.ghost && k.hp === 1), 'стекло: ' + glass.length);
  assert.ok(Z.done(G) >= done, 'проценты не убавились');
  kill(glass[0].pz.geo); assert.ok(!glass[0].alive);
});

test('магнитная руда: гнёт путь мяча так, как показывает прицел; выбил — путь снова прямой', () => {
  const { G, g, X, secs, shot, play } = start(), e = play('ore');
  secs(4); assert.ok(e.pull > 0.95 && X.bends(G));
  const k = g.cells[e.i];
  let bent = 0;
  for (const dx of [-150, -110, -70, 70, 110, 150]) {
    const x = Math.min(660, Math.max(60, k.x + dx)), { end, miss } = shot(x, 800);
    assert.ok(miss < 10, 'прицел не врёт: мимо на ' + miss.toFixed(1));
    if (Math.abs(end[0] - x) > 12) bent++;
  }
  assert.ok(bent >= 2, 'гнётся: ' + bent);
  assert.equal(k.maxHp, 3);
  G.destroyBrick(k, 0, 0, 300);
  secs(0.1); assert.ok(!X.bends(G));
});

test('обрыв: сердце замирает, корни рвутся, глыба повисает ниже и качается, а прицел это учитывает', () => {
  const { G, g, Z, secs, shot, play, heard } = start(), top = g.cells.map(k => k.y);
  play('fall');
  secs(1.5); assert.ok(g.hush && heard.includes('lull') && !g.sway, 'тишина');
  secs(3.5); assert.ok(g.sway && !g.hush && heard.filter(n => n === 'rootSnap').length === 3);
  assert.ok(Z.moving(G), 'качается');
  for (const x of [150, 250, 360, 470, 560]) {
    const { miss, target } = shot(x, 860);
    assert.ok(target, 'целится в глыбу'); assert.ok(miss < 10, 'прицел и мяч сходятся: ' + miss.toFixed(1));
    secs(0.3);
  }
  secs(20); assert.ok(!Z.moving(G), 'успокоилась');
  const low = g.cells.filter(k => k.alive).map(k => k.y - top[k.pz.geo]);
  assert.ok(low.every(d => Math.abs(d - Z.DOWN) < 6), 'ниже на ' + Z.DOWN);
});

test('кристаллы растут, пока цел самый яркий; каждый бьётся с одного удара, победу не отодвигают', () => {
  const grown = stop => {
    const { G, g, Z, s, secs, kill, play } = start();
    const near = Z.CELLS.filter(c => c.layer === 2).sort((p, q) => Math.hypot(p.x - 366, p.y - 334) - Math.hypot(q.x - 366, q.y - 334)).slice(0, 12);
    for (const c of near) { kill(c.i); secs(0.05); }
    const left = Z.left(G), done = Z.done(G), e = play('ice');
    secs(4.5);
    const k = g.cells[e.seed];
    assert.ok(k.alive && k.ice > 0.9 && k.hp === 1, 'первый вырос');
    if (stop) { kill(e.seed); assert.ok(e.stopped); }
    assert.ok(secs(28, () => s.now !== e));
    assert.equal(Z.left(G), left); assert.ok(Z.done(G) >= done);
    return g.cells.filter(q => q.alive && q.ice).length;
  };
  const all = grown(false), few = grown(true);
  assert.ok(all >= 7 && all <= 9, 'без помехи: ' + all); assert.ok(few <= 4, 'остановили: ' + few);
});

test('конёк проснулся посреди сюрприза — всё чужое уходит', () => {
  const { G, g, Z, s, secs, kill, open, play } = start();
  open(4, 4); secs(3); play('ink'); secs(4); assert.ok(g.ink > 0.9);
  for (const c of Z.CELLS.filter(q => q.layer === 2)) if (Z.left(G) > 0) kill(c.i);
  for (let i = 0; i < 360; i++) { G.balls.forEach(q => Object.assign(q, { x: 40, y: 800, vx: 0, vy: -1 })); G.update(STEP); }
  assert.ok(g.wake && !s.now); assert.equal(g.ink, 0);
  assert.ok(g.cells.every(k => !k.alive), 'ни камня, ни стекла, ни кристаллов');
});

test('после проигрыша — та же глыба: куски, корни, малёк и пройденные сюрпризы; звезда «без потерь» сгорает', () => {
  const one = start(5), { G, g, Z, s } = one;
  one.open(4, 5); one.secs(3); one.play('fry'); one.secs(1); one.kill(s.fry.i); one.secs(9);
  one.play('fall'); one.secs(8);
  assert.ok(one.saves.length >= 2, 'записывает после каждого сюрприза');
  const was = JSON.parse(JSON.stringify(Z.save(G)));
  assert.ok(Z.valid(was)); assert.ok(!Z.valid({ ...was, hp: was.hp.slice(1) }) && !Z.valid(null) && !Z.valid({}));
  const two = start(5, was);
  assert.deepEqual([...two.g.cells].map(k => k.alive), [...g.cells].map(k => k.alive));
  assert.ok(Math.abs(two.Z.done(two.G) - Z.done(G)) < 1e-9);
  assert.ok(two.g.sway && !two.Z.moving(two.G), 'висит на последних корнях');
  assert.deepEqual([...two.s.done], ['fry', 'fall']); assert.equal(two.s.fry.mode, 'guard');
  assert.ok(two.s.fell && !two.s.iced && two.s.n === 1);
  assert.equal(two.G.focus.clean, false);
  two.secs(2); assert.equal(two.g.falls.length, 0, 'стоит');
});
