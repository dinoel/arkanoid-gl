'use strict';
// node --test tests/geode-tricks.test.cjs — сюрпризы «Жеоды» (geode-tricks.js): каждый из восьми и продолжение с той же глыбой
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, STEP } = require('./geode-lab.cjs');

// Глыба с двумя проломами, доли держатся намертво: проверяем мурену, а не обвал
function dens(seed) {
  const q = start(seed);
  for (const l of q.g.lobes) l.hold0 = 1;
  q.open(4, 4); q.open(3, 3); q.open(5, 3); q.secs(1);
  return q;
}
// Мяч летит мимо её дыры, туда-обратно: лёгкая добыча
const pass = ({ G, Z, b, put }, e) => { const [x, y] = Z.put(...e.den); if (!b.grip && (b.y > y + 330 || b.y < y + 60 || Math.hypot(b.vx, b.vy) < 100)) put(x + 40, y + 320, -60, -530); G.lives = 3; G.update(STEP); };
test('мурена: загораются глаза, бросается наперерез и глотает; мяч ползёт сквозь камень и вылетает из другой дыры мимо ракетки — и так три раза', () => {
  const q = dens(), { G, Z, X, s, b, secs, play, heard, said } = q, e = play('eel');
  assert.ok(secs(1.5) === false && e.phase === 'eyes' && e.eyes > 0.9 && e.out < 0.05, 'сначала только глаза');
  assert.ok(heard.includes('gurgle'));
  let was = e.phase, swim = 0, den = null, out = 0; const seen = [], shots = [];
  for (let i = 0; i < 60 * 70 && s.now === e; i++) {
    if (e.phase === 'aim' && e.p < 0.02) G.paddle.x = G.input.x = 360;
    pass(q, e);
    if (e.phase === 'through') { swim = Math.max(swim, e.p); assert.ok(b.grip?.hide && Math.hypot(b.grip.x - X.route(e, Math.min(1, e.p / X.THROUGH))[0], 0) < 20); }
    if (e.phase === was) continue;
    seen.push(was = e.phase);
    if (was === 'gulp') { den = e.den.slice(); assert.ok(b.grip?.hide, 'проглотила'); }
    if (was === 'daze') { out++; assert.ok(!b.grip && Math.hypot(e.den[0] - den[0], e.den[1] - den[1]) > 110, 'из другой дыры'); assert.ok(Math.abs(Math.hypot(b.vx, b.vy) - G.targetSpeed()) < 60, 'с обычной скоростью'); shots.push(b.vy > 0 ? Math.abs(b.x + b.vx / b.vy * (900 - b.y) - G.paddle.x) : 999); }
  }
  assert.equal(s.now, null, 'наелась и ушла');
  assert.equal(e.grabs, 3 + e.hits, String(seen)); assert.equal(out, e.grabs); // ненароком получила своим же мячом — ловит ещё раз
  assert.ok(seen.filter(n => n === 'lunge').length <= 5, 'почти каждый бросок — в цель: ' + seen);
  assert.ok(shots.every(d => d > 110), 'мимо ракетки: ' + shots.map(d => d.toFixed(0)));
  assert.ok(swim > 0.9 && said.includes('MORAY EEL') && heard.includes('snap') && heard.includes('eelSpit') && Z.CELLS.length);
});

test('мурену бьют по голове, пока она вытянулась: раз — в другую дыру, два — уплывает и оставляет бонус', () => {
  const q = dens(5), { G, X, s, b, put, play, secs } = q, e = play('eel'), was = G.score, hits = [];
  let bonus = 0;
  for (let i = 0; i < 60 * 60 && s.now === e && e.phase !== 'flee'; i++) {
    if (e.phase === 'watch' || e.phase === 'eyes') assert.equal(X.meet(G, e.x, e.y + 300, 9, 0, -1), Infinity, 'в дыре её не достать');
    if (e.phase === 'daze' && e.out > 0.5 && !b.precise) { // прицельный мяч ей в темя: замерла, прицел не врёт
      const c = Math.cos(e.a), v = Math.sin(e.a), x = e.x + c * 28, y = e.y + v * 28; put(x - v * 90, y + c * 90, v * 500, -c * 500); b.precise = true;
      const at = [e.x, e.y]; G.update(STEP); assert.ok(e.hits || Math.hypot(e.x - at[0], e.y - at[1]) < 0.01);
    } else pass(q, e);
    if (e.hits > hits.length) hits.push(e.grabs);
    bonus = Math.max(bonus, G.powerups.length);
  }
  assert.equal(e.hits, 2); assert.ok(e.beaten && hits[1] > hits[0], 'между ударами она снова ловила: ' + hits);
  assert.ok(G.score >= was + 1000 && bonus > 0 && G.focus.ready);
  assert.ok(secs(9, () => s.now !== e), 'уплыла');
  assert.ok(X.POOL.includes('eel') && s.done.includes('eel'));
});

test('карман с лавой, задетый во время сюрприза, ждёт — и время при этом не замедляется', () => {
  const { G, g, Z, s, b, put, open, play, secs } = start();
  open(4, 4); secs(1); play('ore'); secs(2);
  const k = g.cells[Z.HOT[0]];
  put(k.x, k.y + 200, 0, -540); G.damageBrick(k, 1, k.x, k.y, 0, -400, 500, 0, 1);
  assert.ok(G.explQ.length, 'запущен');
  let low = 1; const calm = secs(9, () => { low = Math.min(low, G.pace); return !s.now; });
  assert.ok(!calm && low > 0.99 && G.explQ.length, 'время идёт как шло: ' + low);
  for (const c of g.cells) if (c.ore) { while (c.alive) G.destroyBrick(c, 0, 0, 300); }
  assert.ok(secs(3, () => g.spill.length > 0), 'сюрприз кончился — рванул');
  assert.ok(b);
});

test('нора упала, а мурена ещё не ловила — перебирается в другую дыру и охотится дальше', () => {
  const q = dens(), { g, s, secs, play } = q, e = play('eel'), lost = e.lobe;
  secs(1);
  g.lobes[lost].wear = 1; g.dirty = true;
  assert.ok(secs(3, () => g.lobes[lost].gone));
  let away = false;
  for (let i = 0; i < 60 * 30 && s.now === e && e.grabs < 1; i++) { pass(q, e); away ||= e.phase === 'flee'; }
  assert.ok(!away && e.lobe !== lost && e.grabs === 1, 'поймала из другой дыры');
});

test('доля с норой мурены упала — мяч на свободе, а она уплывает', () => {
  const { G, g, s, secs, open, play } = start();
  open(4, 4); secs(4, () => !g.falls.length);
  const e = play('eel');
  secs(3);
  e.grabs = 2; g.lobes[e.lobe].wear = 1; g.dirty = true; // уже наохотилась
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

test('древняя вода: гасит лаву и карманы, сносит мяч вниз, пролом затягивает чёрным стеклом, а море просыпается', () => {
  const { G, g, Z, X, s, b, secs, put, open, play, kill, said, heard } = start();
  open(4, 5); secs(4, () => !g.falls.length);
  const done = Z.done(G), e = play('spring');
  secs(3); assert.ok(e.on && e.flow > 0.9 && X.bends(G));
  for (const i of Z.HOT) assert.notEqual(g.cells[i].kind, 'explosive', 'карман остыл');
  put(e.x - 60, 700, 520, -140);
  let down = false; for (let i = 0; i < 40; i++) { G.update(STEP); down ||= b.vy > 60; }
  assert.ok(down, 'мяч снесло вниз');
  assert.ok(secs(6, () => s.tide?.phase === 'chase') && e.flow === 0 && s.now === e, 'вылилась — и море проснулось');
  assert.ok(said.includes('THE SEA WAKES') && heard.includes('seaWake'));
  const glass = g.cells.filter(k => k.alive && k.slag);
  assert.ok(glass.length >= 2 && glass.every(k => !k.ghost && k.hp === 1), 'стекло: ' + glass.length);
  assert.ok(Z.done(G) >= done, 'проценты не убавились');
  kill(glass[0].pz.geo); assert.ok(!glass[0].alive);
});

// Вода уже вылилась: облако живого света под поверхностью, доли держатся намертво
function woken(seed) {
  const q = start(seed), { g, s, open, secs, play } = q;
  for (const l of g.lobes) l.hold0 = 1;
  open(4, 4); secs(1); const e = play('spring');
  assert.ok(secs(12, () => s.tide?.phase === 'chase'));
  return { ...q, e, tide: s.tide };
}
test('море: три гейзера бьют туда, где ракетка, выбивают кусок и раскалывают соседей', () => {
  const q = woken(), { AK, G, g, Z, s, secs, e, tide, heard } = q, Sea = AK.GeodeSea;
  for (const [n, x] of [[2, 200], [1, 470], [0, 330]]) {
    G.input.active = true; G.input.x = x;
    assert.ok(secs(5, () => tide.phase === 'jet'), 'ударил');
    assert.equal(tide.n, n); assert.ok(Math.abs(tide.x - G.paddle.x) < 12, 'там, где ракетка: ' + [tide.x, G.paddle.x]);
    let k = Sea.above(G, tide.x).k;
    assert.ok(k?.alive && k === tide.hit.k && Math.abs(k.x - x) < k.rad + 24 && tide.hit.y > k.y);
    assert.ok(!g.cells.some(o => o.alive && Math.abs(o.x - tide.x) < 10 && o.y > k.y + k.rad), 'в самый нижний');
    const glass = []; while (k.slag) { glass.push(k); k.alive = false; k = Sea.above(G, tide.x).k; } // чёрное стекло пробьёт насквозь
    for (const o of glass) o.alive = true;
    const near = Z.CELLS[k.pz.geo].near.map(([j]) => g.cells[j]).filter(o => o.alive && !o.slag), hp = near.reduce((v, o) => v + o.hp, 0), done = Z.done(G);
    assert.ok(secs(1, () => tide.done) && !k.alive && glass.every(o => !o.alive), 'кусок выбит'); assert.ok(Z.done(G) > done);
    assert.ok(near.reduce((v, o) => v + (o.alive ? o.hp : 0), 0) < hp, 'соседи треснули');
    assert.ok(secs(2, () => tide.phase !== 'jet'));
  }
  assert.equal(heard.filter(n => n === 'geyser').length, Sea.N);
  assert.ok(secs(1, () => s.now !== e) && secs(8, () => !s.tide), 'море успокоилось');
});
test('море: столб несёт мяч вверх, прицел это знает, а пока летит прицельный мяч, гейзер ждёт', () => {
  const { G, X, b, secs, put, shot, tide } = woken();
  G.input.active = true; G.input.x = 330;
  secs(1.2); const p = tide.p; put(60, 500, 0, 200); b.precise = true; for (let i = 0; i < 20; i++) { b.precise = true; put(60, 500, 0, 200); G.update(STEP); }
  assert.ok(tide.phase === 'chase' && Math.abs(tide.p - p) < STEP * 1.5, 'ждёт'); b.precise = false;
  assert.ok(secs(5, () => tide.phase === 'jet' && tide.done) && X.bends(G));
  const at = tide.p, r = shot(tide.x - 60, 860); assert.ok(r.miss < 6, 'прицел мимо столба: ' + r.miss); assert.ok(tide.phase === 'jet' && tide.p <= at + STEP * 3, 'столб дождался мяча');
  b.precise = false; put(tide.x - 40, 700, 300, 380);
  let up = false; for (let i = 0; i < 40; i++) { G.update(STEP); up ||= b.vy < -200; }
  assert.ok(up, 'мяч понесло вверх');
});
test('море: гейзер разносит повисшую долю, а разбуженный конёк его обрывает', () => {
  const { G, g, s, secs, tide } = woken();
  g.lobes[3].wear = 1; g.dirty = true; assert.ok(secs(3, () => g.falls.length), 'повисла');
  const f = g.falls[0]; assert.ok(f.hang);
  G.input.active = true; let seen = false;
  secs(6, () => { G.input.x = f.x; if (f.hang) f.hang.next = 3; seen ||= tide.hit?.body === f; return f.over; });
  assert.ok(seen && f.over && g.smashed >= 1, 'разбил');
  for (const k of g.cells) if (k.kind === 'quartz') while (k.alive) G.destroyBrick(k, 0, 0, 300);
  assert.ok(secs(2, () => g.wake) && s.now === null && s.tide.phase === 'calm');
  assert.ok(secs(6, () => !s.tide));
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
