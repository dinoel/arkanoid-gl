'use strict';
// node --test tests/flesh.test.cjs — живой корабль («Инкубатор», flesh.js): органы, мяч вязнет в плоти, мешки с жижей, ракетка в слизи
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const STEP = 1 / 60;
function hive(seed = 6, big = true) {
  const AK = game(seed, { water: true }), G = AK.G, heard = [], said = [];
  for (const n of ['squish', 'slurp', 'splat', 'sacPop', 'tooth', 'throb', 'breath', 'bowel', 'plip', 'fizz', 'brick', 'brickBreak']) AK.A[n] = () => heard.push(n);
  AK.UI.banner = s => said.push(s); AK.Fleet.kind = () => 'hive'; G.big = big; G.newGame(seed, false, 1, 'mine');
  const m = G.mine, b = G.balls[0], p = G.paddle; m.guns.next = 1e9;
  const step = n => { for (let i = 0; i < n; i++) { G.lives = 3; G.state = 'play'; G.dry = 0; G.update(STEP); } };
  const rest = n => { for (let i = 0; i < n; i++) { if (!b.grip) Object.assign(b, { stuck: false, x: 24, y: 760, vx: 0, vy: -1, idle: 0 }); step(1); } };
  // мяч — вплотную к клетке, сбоку, где ему ничего не мешает
  const find = f => m.pods.flatMap(q => q.bricks).filter(k => k.alive && !k.beam && !k.gun && f(k));
  const hit = (k, speed = 640) => { Object.assign(b, { stuck: false, x: k.x, y: k.y + k.ey + b.r + 2, vx: 30, vy: -speed }); for (let i = 0; i < 20 && !b.grip; i++) step(1); return b.grip; };
  return { AK, G, m, b, p, step, rest, find, hit, heard, said, F: AK.Flesh };
}

test('у «Инкубатора» всё живое и ни одной ровной клетки, кроме зубов; на других кораблях плоти нет', () => {
  for (const big of [true, false]) for (let seed = 1; seed < 7; seed++) {
    const o = hive(seed, big), list = o.AK.Fleet.plan('hive', seed, 3).flatMap(t => t.bricks);
    for (const s of list) if (!s.beam && !s.gun) { assert.ok(s.flesh, 'роль органа'); assert.ok(s.flesh === 'tooth' || s.local.length / 2 >= 7, `${s.flesh}: вершин ${s.local.length / 2}`); assert.ok(s.hp >= 1 && s.hp <= 3); }
    assert.ok(list.some(s => s.flesh === 'sac' || s.flesh === 'egg'), 'есть что лопнуть');
  }
  const { AK } = hive(); for (const n of AK.Fleet.NAMES) if (n !== 'hive') for (const t of AK.Fleet.plan(n, 5, 2)) for (const s of t.bricks) assert.ok(!s.flesh, n);
});

test('мяч утопает в плоти целиком, и только в глубине она ранена; потом чавкает и выплёвывает его с прежней скоростью', () => {
  const o = hive(), k = o.find(k => o.F.soft(k) && k.hp > 1)[0], hp = k.hp, g = o.hit(k);
  assert.ok(g && g.k === k, 'увяз'); assert.equal(k.hp, hp, 'пока только коснулся'); assert.ok(o.heard.includes('squish'));
  const v = Math.hypot(g.vx, g.vy); let deep = 0, t = 0, at = null;
  while (o.b.grip && t < 60) { o.step(1); t++; deep = Math.max(deep, k.jelly.press); if (at === null && k.hp < hp) at = k.jelly.press; }
  assert.ok(deep > o.b.r * 1.3, 'глубина ' + deep); assert.ok(at > o.b.r, 'ранена в глубине: ' + at); assert.equal(k.hp, hp - 1);
  assert.ok(t > 12 && t < 26, 'держала кадров: ' + t); assert.ok(Math.abs(Math.hypot(o.b.vx, o.b.vy) / v - 1) < 0.25, 'скорость та же'); assert.ok(o.b.vy > 0, 'отскочил');
  assert.ok(o.heard.includes('slurp') && o.heard.includes('splat')); assert.ok(!o.heard.includes('brick'), 'камнем не звенит'); assert.ok(o.m.flesh.threads.length > 0, 'тянутся нити');
});

test('зубы твёрдые: мяч от них отскакивает сразу', () => {
  for (let seed = 1; seed < 30; seed++) {
    const o = hive(seed), k = o.find(k => k.flesh === 'tooth')[0]; if (!k) continue;
    Object.assign(o.b, { stuck: false, x: k.x, y: k.y, vx: 0, vy: -600 }); o.step(1);
    assert.ok(!k.alive || k.hp < k.maxHp || o.b.grip?.k !== k, 'не увяз'); assert.equal(o.F.soft(k), false); return;
  }
  assert.fail('нет корабля с пастью');
});

test('мешок лопается с одного удара, и жижа льётся; ракетка под ней вязнет, потом обсыхает', () => {
  const o = hive(), k = o.find(k => k.flesh === 'sac')[0]; assert.equal(k.hp, 1);
  o.G.destroyBrick(k, 0, 0, 300); assert.ok(o.m.flesh.goo.length > 15, 'капель ' + o.m.flesh.goo.length); assert.ok(o.heard.includes('sacPop')); assert.ok(o.said.length > 0);
  let wet = 0; for (let i = 0; i < 180; i++) { o.G.input.x = k.x; o.rest(1); wet = Math.max(wet, o.p.slime); } assert.ok(wet > 0.3, 'попало на ракетку: ' + wet); assert.ok(wet <= o.F.SLIME_MAX);
  const run = slime => { o.p.slime = slime; o.p.vx = 0; o.p.x = 200; let top = 0; for (let i = 0; i < 24; i++) { o.G.input.x = 620; o.p.slime = slime; o.m.flesh.goo.length = 0; o.rest(1); top = Math.max(top, Math.abs(o.p.vx)); } return top; };
  const dry = run(0), slow = run(2); assert.ok(slow < dry * 0.45, `сухая ${dry}, в слизи ${slow}`);
  o.p.slime = 1; o.m.flesh.goo.length = 0; o.rest(90); assert.equal(o.p.slime, 0, 'обсохла');
});

test('капли не копятся: жижа уходит в море, со стенок стекает', () => {
  const o = hive(); for (const k of o.find(() => true)) o.G.destroyBrick(k, 200, -100, 300); assert.ok(o.m.flesh.goo.length <= 110);
  for (let i = 0; i < 60 * 12; i++) { o.G.input.x = 360; o.rest(1); if (o.m.phase !== 'ship') break; } const f = o.m.flesh; assert.ok(f.goo.length < 20 && f.smears.length <= 14 && f.threads.length < 25, JSON.stringify([f.goo.length, f.smears.length, f.threads.length]));
});

test('вещь рухнула вместе с увязшим мячом — мяч не пропал и не застрял', () => {
  const o = hive(), k = o.find(k => o.F.soft(k) && k.hp > 1)[0]; assert.ok(o.hit(k));
  for (const h of k.pod.hooks) if (h.beam.alive) o.G.destroyBrick(h.beam, 0, 0, 300);
  let free = false; for (let i = 0; i < 120; i++) { o.step(1); if (!o.b.grip) { free = true; break; } } assert.ok(free); assert.ok(Number.isFinite(o.b.x + o.b.y + o.b.vx + o.b.vy)); assert.ok(o.G.balls.includes(o.b));
});

test('сердце бьётся, корабль дышит; кончился корабль — тихо', () => {
  const o = hive(), q = o.m.pods.find(q => q.name === 'heart') || (o.rest(60 * 30), o.m.pods.find(q => q.name === 'heart')); assert.ok(q, 'сердце есть на каждом таком корабле');
  for (let i = 0; i < 60 * 40 && !(q.y + o.m.scroll > o.G.T - 20); i++) o.rest(1);
  o.heard.length = 0; o.rest(60 * 8); assert.ok(o.heard.filter(n => n === 'throb').length >= 6, 'стук'); assert.ok(o.heard.includes('breath'));
  o.m.phase = 'boss'; o.heard.length = 0; for (let i = 0; i < 300; i++) o.F.step(o.G, STEP, { sfx: n => o.heard.push(n), pan: () => 0, surfAt: () => 800, brew: () => true }); assert.deepEqual(o.heard, []);
});
