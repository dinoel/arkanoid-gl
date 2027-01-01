'use strict';
// node --test tests/body.test.cjs — путешествие внутрь «Инкубатора» (body.js): шесть частей тела, спазм, личинки, дыхание, продолжение
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const STEP = 1 / 60, ORDER = ['skin', 'stomach', 'brood', 'lungs', 'heart', 'brain'];
// Корабль, что начинается с части zone. park — мяч сбоку внизу, чтобы ничего не задел
function inside(zone, seed = 4, big = true) {
  const AK = game(seed, { water: true }), G = AK.G, heard = [], said = [];
  for (const n of ['squish', 'slurp', 'splat', 'sacPop', 'tooth', 'bone', 'boneBreak', 'nerve', 'chew', 'gash', 'rip', 'moan', 'chainSnap', 'groan', 'throb', 'breath', 'bowel', 'plip', 'fizz', 'brick', 'brickBreak', 'cramp', 'squelch', 'hatch', 'squash', 'knit', 'wheeze', 'gullet', 'bellows', 'peep']) AK.A[n] = () => heard.push(n);
  AK.UI.banner = s => said.push(s); AK.Body.from = zone ? { ship: 'hive', zone } : null; AK.Fleet.kind = (s, i) => (i ? 'freighter' : 'hive'); G.big = big; G.newGame(seed, false, 1, 'mine');
  const m = G.mine, b = G.balls[0]; m.guns.next = 1e9;
  const step = (n, still = true) => { for (let i = 0; i < n; i++) { G.lives = 3; G.state = 'play'; G.dry = 0; if (still) Object.assign(b, { stuck: false, grip: null, x: 24, y: 760, vx: 0, vy: -1, idle: 0 }); G.update(STEP); } };
  const sink = y => { for (let i = 0; i < 4000 && m.pods.every(q => q.y + q.hh + m.scroll < y); i++) { m.scroll += 1; if (i % 20 === 19) step(1); } step(1); };
  return { AK, G, m, b, o: m.body, step, sink, heard, said, B: AK.Body };
}
const mid = (q, m) => q.y + q.dy + m.scroll;

test('тело: шесть частей по порядку, в каждой свои органы; на других кораблях частей нет', () => {
  for (const big of [true, false]) for (let seed = 1; seed < 9; seed++) {
    const { AK, m } = inside(null, seed, big), T = AK.Fleet.plan('hive', seed, 2); assert.deepEqual([...T.map(t => t.zone)], ORDER);
    const names = z => T.find(t => t.zone === z).pods.map(p => p.name);
    assert.ok(names('stomach').includes('belly') && names('lungs').includes('lungs') && names('heart').includes('heart') && names('brain').every(n => n === 'brain') && names('brood').every(n => n === 'clutch') && names('brood').length > 1, seed + ' ' + T.map(t => t.pods.map(p => p.name)));
    assert.ok(names('skin').length && names('skin').every(n => ['cocoon', 'maw', 'eye'].includes(n)));
    assert.equal(m.body.zones.length, 6); m.body.zones.forEach((z, i) => assert.ok(z.top < z.bot && (!i || z.bot === m.body.zones[i - 1].top))); assert.ok(m.hullTop < m.body.zones[5].top);
  }
  const { AK } = inside(null); for (const n of AK.Fleet.NAMES) if (n !== 'hive') assert.ok(AK.Fleet.plan(n, 3, 1).every(t => !t.zone), n);
});

test('следующая часть — когда от нынешней осталось меньше половины; о ней говорят один раз, и назад хода нет', () => {
  const { m, step, sink, said, o, G } = inside(null); sink(400); assert.equal(o.zone, 'skin'); assert.ok(!said.includes('THE STOMACH'));
  const cells = m.pods.filter(q => q.zone === 'skin').flatMap(q => q.bricks).filter(k => k.alive); for (const k of cells.slice(0, Math.floor(cells.length * 0.3))) k.alive = false;
  step(3); assert.equal(o.zone, 'skin'); for (const k of cells) if (!k.beam) k.alive = false; for (const k of cells) k.alive = false; step(3); assert.equal(o.zone, 'stomach'); assert.equal(said.filter(s => s === 'THE STOMACH').length, 1);
  for (const k of G.bricks) if (k.alive && k.pod && k.pod.zone === 'stomach') k.alive = false; step(4); assert.ok(ORDER.indexOf(o.zone) >= 2, o.zone); step(60); assert.ok(ORDER.indexOf(o.zone) >= 2);
});

test('спазм: стенка вздувается то слева, то справа, органы съезжают от неё, не налезая друг на друга, и остаются; целую пуповину он не трогает, надорванную рвёт дальше', () => {
  const { AK, m, o, step, sink, heard } = inside('stomach'); sink(430); assert.equal(o.zone, 'stomach'); const belly = m.pods.find(q => q.name === 'belly'), cords = m.pods.filter(q => q.zone === 'stomach').flatMap(q => q.beams), torn = belly.beams[0]; torn.hp = torn.maxHp - 3; const whole = cords.filter(k => k !== torn).map(k => k.hp);
  const sides = []; let moved = 0;
  for (let n = 0; n < 2; n++) {
    o.cramp.wait = 0; o.cramp.t = 1; const x0 = belly.x + belly.dx; step(1); assert.equal(o.cramp.phase, 'warn'); sides.push(o.side); const hp = torn.hp; step(Math.round((AK.Body.WARN + AK.Body.PUSH) * 60) + 4); assert.ok(o.cramp.amp > 0.9); if (torn.alive) assert.ok(torn.hp < hp, 'надорванная рвётся');
    step(Math.round(AK.Body.EASE * 60) + 30); assert.equal(o.cramp.phase, 'rest'); const d = belly.x + belly.dx - x0; assert.ok(d * sides[n] > -2, 'к стенке не едет: ' + d); moved += Math.abs(d); const at = belly.x + belly.dx; step(60); assert.ok(Math.abs(belly.x + belly.dx - at) < 14, 'остался');
  }
  assert.equal(sides[0], -sides[1]); assert.ok(moved > 30, 'съехал на ' + moved); assert.ok(heard.includes('cramp') && heard.includes('squelch')); assert.deepEqual(cords.filter(k => k !== torn && k.alive).map(k => k.hp), whole.slice(0, cords.filter(k => k !== torn && k.alive).length));
  for (const q of m.pods) for (const k of q.bricks) if (k.alive) assert.ok(k.x > 0 && k.x < 720);
});

test('кладка: яйцо зреет и лопается личинкой; она ползёт к ране и заживляет её; мяч давит её, не меняя пути', () => {
  const { G, m, b, o, step, sink, heard, said, B } = inside('brood'); sink(430); step(2); assert.ok(o.eggs.length > 4); const egg = o.eggs.find(k => k.y > 120), sick = m.pods.flatMap(q => q.bricks).find(k => k.alive && !k.beam && k.maxHp > 2 && k !== egg); sick.hp = 1; const max = sick.maxHp;
  for (const k of o.eggs) k.due = 1e9; egg.due = 1; step(70); assert.ok(!egg.alive && heard.includes('hatch') && o.larvae.length === 1 && said.includes('A LARVA')); const l = o.larvae[0]; assert.equal(l.goal, sick);
  let d = Infinity; for (let i = 0; i < 2400 && sick.hp < max; i++) { step(1); d = Math.min(d, Math.hypot(l.x - sick.x, l.y + m.scroll - sick.y)); } assert.ok(d < sick.rad + 12, 'дополз'); assert.ok(sick.hp > 1, 'залечила'); assert.ok(heard.includes('knit')); for (let i = 1; i < l.path.length; i++) assert.ok(Math.hypot(l.path[i][0] - l.path[i - 1][0], l.path[i][1] - l.path[i - 1][1]) < 10, 'тело не рвётся');
  // новая личинка на чистом месте — и мяч прямо в неё
  o.larvae.length = 0; const x = 60, y = 700; o.larvae.push(B.larva(x, y - m.scroll, 0)); const score = G.score; Object.assign(b, { stuck: false, x, y: y + 24, vx: 0, vy: -500, w: 0 }); step(1, false); const v = [b.vx, b.vy]; for (let i = 0; i < 6; i++) step(1, false); assert.equal(o.larvae.length, 0, 'раздавлена'); assert.ok(heard.includes('squash') && G.score > score); assert.ok(Math.abs(b.vx - v[0]) < 20 && b.vy < v[1] * 0.9, 'мяч летит как летел');
});

test('личинок не больше четырёх; залечив четыре удара или не найдя раны, личинка зарывается', () => {
  const { G, m, o, step, sink, B } = inside('brood'); sink(430); step(2); for (const k of G.bricks) k.hp = k.maxHp; for (const k of o.eggs) k.due = 0.5; step(90); assert.equal(o.larvae.length, B.MOST); for (const k of o.eggs) k.due = 1e9;
  for (let i = 0; i < 60 * 15 && o.larvae.length; i++) { for (const k of G.bricks) k.hp = k.maxHp; step(1); } assert.equal(o.larvae.length, 0, 'лечить нечего — ушли');
});

test('лёгкие: темно; вдох заворачивает мяч к ним, выдох — прочь и вниз, скорость та же, у самой ракетки ветра нет, пробивной мяч не слушается', () => {
  const { G, m, o, step, sink, B, AK } = inside('lungs'); sink(430); step(420); assert.ok(B.dark(m) && G.dark && G.dark.k > 0.9 && B.windy(G)); const P = AK.Flesh.pulse, q = o.lung;
  const fly = (at, y, more = {}) => { P.at = at; const b = { x: q.x + 190, y, vx: 0, vy: -500, r: 9, ...more }, a0 = Math.atan2(mid(q, m) - b.y, q.x - b.x), off = () => Math.abs(Math.atan2(Math.sin(Math.atan2(b.vy, b.vx) - a0), Math.cos(Math.atan2(b.vy, b.vx) - a0))), was = off(); for (let i = 0; i < 30; i++) B.turn(G, b, 1 / 120); return [off() - was, Math.hypot(b.vx, b.vy), b]; };
  const [in_, v] = fly(0.5, 480); assert.ok(in_ < -0.1, 'вдох тянет: ' + in_); assert.ok(Math.abs(v - 500) < 1e-6); const [out, , b] = fly(1.5, 480); assert.ok(out > 0.1 && b.vy > -500, 'выдох гонит: ' + out); assert.ok(Math.abs(fly(0.5, 800)[0]) < 1e-6, 'у ракетки тихо'); assert.ok(Math.abs(fly(0.5, 480, { pierce: 1 })[0]) < 1e-6);
  for (const k of q.bricks) k.alive = false; step(420); assert.notEqual(o.zone, 'lungs'); assert.ok(!B.dark(m) && !B.windy(G)); assert.ok(!G.dark || G.dark.k < 0.1, 'свет вернулся');
});

test('прицел липкой ракетки знает о дыхании: мяч прилетает туда, куда показано', () => {
  for (const aim of [-0.5, 0.35]) {
    const { G, b, step, sink, AK } = inside('lungs', 4); sink(330); step(240); const P = AK.Flesh.pulse;
    Object.assign(b, { stuck: false, grip: null, x: 360, y: G.paddle.y - 40, vx: 0, vy: -1 }); G.lure = G.lureEach = 0; const a = -Math.PI / 2 + aim, was = AK.Sticky.angle; AK.Sticky.angle = () => a; const p = AK.Sticky.trace(G, b, {}).path, v = G.targetSpeed(); AK.Sticky.angle = was; const end = p.slice(-2); let bend = 0; for (let i = 4; i < p.length; i += 4) bend += Math.abs(Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]) - Math.atan2(p[i - 1] - p[i - 3], p[i - 2] - p[i - 4])); assert.ok(bend > 0.05, 'путь гнётся: ' + bend);
    Object.assign(b, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 0, sure: 1, straight: true }); let near = Infinity; for (let i = 0; i < 150; i++) { step(1, false); near = Math.min(near, Math.hypot(b.x - end[0], b.y - end[1])); } assert.ok(near < 30, 'мимо на ' + near + ' ' + P.at); }
});

test('продолжение: проиграл внутри — снова с этой же части; из кожи — с начала; следующий корабль целый', () => {
  const { B, m, o, AK } = inside(null); assert.equal(B.saved(m), null); o.zone = 'lungs'; const s = B.saved(m); assert.deepEqual({ ...s }, { ship: 'hive', zone: 'lungs' }); assert.equal(B.saved({}), null); assert.equal(B.saved(null), null);
  const q = inside('lungs'); assert.deepEqual([...q.m.tiers.map(t => t.zone)], ORDER.slice(3)); assert.equal(q.o.zone, 'lungs'); q.step(2); assert.ok(q.said.includes('THE LUNGS')); assert.equal(AK.Fleet.plan('hive', 4, 1).length, 6);
  const f = game(5); f.Body.from = { ship: 'hive', zone: 'heart' }; assert.equal(f.Fleet.kind(5, 0), 'hive'); for (const z of ORDER) assert.ok(B.title(z));
});
