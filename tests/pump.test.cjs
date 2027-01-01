'use strict';
// node --test tests/pump.test.cjs — водомёт (pump.js): отметка на стенах, сила залпа, что делает столб с кирпичами, тарелкой,
// монстрами, снарядами, событиями, боссом и мячом, и где его не бывает. Касания проверяет browser-pump.cjs.
const test = require('node:test'), assert = require('node:assert/strict');
const { game, play, fight, frames, park } = require('./headless.cjs');

// Уровень, где море уже поднялось на w px, а мяч стоит в стороне; кирпичи — только те, что положит тест
function sea(w, { level = 2, x = 360, bare = false, saucer = false } = {}) {
  let AK, G;
  if (saucer) { AK = game(5, { water: true }); G = AK.G; AK.Gear.only = []; AK.Ufo.soon = true; G.newGame(5, false, 5, 'classic'); frames(G, 1); G.state = 'play'; G.balls[0].stuck = false; G.maybeDrop = () => {}; }
  else ({ AK, G } = play(level));
  const Wt = AK.Water;
  if (G.ufo) G.ufo.wait = 1e9;
  G.input.x = x;
  Wt.level = Wt.levelT = 900 - w;
  if (bare) for (const k of G.bricks) if (Math.abs(k.x - x) < 90) k.alive = false;
  const run = (secs, f) => frames(G, secs, () => { park(G); return f && f(); });
  run(1);
  Wt.level = Wt.levelT = 900 - w;
  return { AK, G, Wt, run, q: G.pump };
}
const fired = (s, f) => { assert.ok(s.AK.Pump.fire(s.G), 'залп'); return s.run(9, () => (f && f(), s.q.phase === 'idle')); };
const alive = G => G.bricks.filter(k => k.alive).length;

test('ниже отметки водомёт молчит, у отметки — бьёт и выпивает всё, что накопилось', () => {
  const { MARK } = game(1).Pump;
  let s = sea(MARK - 4), heard = [];
  s.AK.A.pumpDry = () => heard.push('dry');
  assert.equal(s.AK.Pump.charge(), 0); assert.equal(s.AK.Pump.fire(s.G), false); assert.equal(s.q.phase, 'idle'); assert.equal(heard.length, 1);
  assert.ok(s.Wt.level < 900 - MARK + 8, 'вода на месте');
  s = sea(MARK + 2); assert.equal(s.AK.Pump.charge(), 1);
  assert.ok(fired(s), 'отработал'); assert.ok(s.AK.Pump.depth() < 14, 'море ушло: ' + s.AK.Pump.depth());
  assert.equal(s.AK.Pump.fire(s.G), false, 'второй раз — только когда снова наберётся');
});

test('чем больше воды, тем дольше бьёт столб', () => {
  const time = w => { const s = sea(w); let t = 0; fired(s, () => { if (s.q.phase === 'jet') t += 1 / 60; }); return [s.q.n, t]; };
  const { LEVELS, POWER } = game(1).Pump;
  LEVELS.forEach((w, i) => { const [n, t] = time(w + 2); assert.equal(n, i + 1); assert.ok(Math.abs(t - POWER[i]) < 0.05, `${i + 1}: ${t}`); });
});

test('после залпа напор спадает: столб оседает, не висит в воздухе и ничего больше не ломает', () => {
  for (const [w, x] of [[92, 360], [156, 200], [156, 360]]) {
    const s = sea(w, { level: 14, x }), { AK, G, q } = s; assert.ok(AK.Pump.fire(G)); s.run(6, () => q.phase === 'off');
    s.run(0.5); const left = alive(G); let top = 140, slow = 0, last = q.v, t = 0.5; // вода, вылетевшая под полным напором, ещё долетает и бьёт
    s.run(4, () => {
      t += 1 / 60;
      assert.ok(q.v <= last + 1e-6, 'напор только падает'); last = q.v;
      if (q.nodes.length > 1) { if (t > 1.2) assert.ok(q.top > top + 60, `столб висит: ${top} → ${q.top}`); slow = Math.max(slow, t); }
      for (const o of q.nodes) assert.ok([o.x, o.y, o.v, o.wide].every(Number.isFinite));
      return q.phase === 'idle';
    });
    assert.equal(alive(G), left, 'слабая вода кирпичи не ломает');
    assert.equal(q.phase, 'idle'); assert.equal(q.nodes.length, 0); assert.ok(slow > 0.9 && slow < 2.4, 'оседал ' + slow);
  }
});

test('столб бьёт в кирпич над ракеткой, один за другим; стекло стоит, пока его не разобьёт', () => {
  const s = sea(156, { x: 330 }), n = alive(s.G), dead = new Set(), was = new Set(s.G.bricks.filter(k => k.alive));
  fired(s, () => { for (const k of was) if (!k.alive) { was.delete(k); dead.add(k); } });
  assert.ok(dead.size >= 2 && dead.size <= 12, 'сбил ' + dead.size); assert.ok(alive(s.G) < n);
  for (const k of dead) assert.ok(Math.abs(k.x - 330) < 130, 'только над собой: ' + k.x);
});

test('крепкий кирпич трескается, а треснувшие рядом сносит сразу', () => {
  const s = sea(95, { level: 9 }), { G } = s, plain = G.bricks.filter(k => k.alive && k.kind === 'normal' && !k.food), a = plain[0], b = plain[1];
  for (const k of G.bricks) if (k !== a && k !== b) k.alive = false;
  const put = (k, x, y) => { const dx = x - k.x, dy = y - k.y; for (let i = 0; i < k.world.length; i += 2) { k.world[i] += dx; k.world[i + 1] += dy; } k.x = x; k.y = y; k.vx = k.vy = 0; };
  G.goal = 9; const hold = () => { put(a, G.paddle.x, 400); put(b, G.paddle.x + 72, 384); }; // на море кирпичи плавают — держим на месте
  Object.assign(a, { hp: 9, maxHp: 9, plus: 0 }); Object.assign(b, { hp: 3, maxHp: 4 });
  assert.ok(s.AK.Pump.fire(G)); s.run(1.2, () => (hold(), a.hp < 9));
  assert.equal(a.hp, 8, 'одна трещина за удар'); assert.equal(b.alive, false, 'треснувший рядом снесло');
  const hp = a.hp; s.run(1, () => { put(a, G.paddle.x, 400); }); assert.ok(a.hp < hp && a.alive, 'бьёт дальше: ' + a.hp);
});

test('тарелку сбивает сразу, без огня и сквозь щит', () => {
  const s = sea(156, { saucer: true }), u = s.G.ufo; u.wait = 0;
  assert.ok(s.run(30, () => u.phase === 'hover'), 'прилетела');
  for (const k of s.G.bricks) if (Math.abs(k.x - u.x) < 150 && k.y > u.y) k.alive = false;
  s.G.mobs = []; u.shield = 1; s.G.input.x = u.x; s.run(0.8); s.G.input.x = u.x; s.Wt.level = s.Wt.levelT = 744;
  assert.ok(s.AK.Pump.fire(s.G)); s.G.input.x = u.x;
  assert.ok(s.run(2.6, () => { s.G.input.x = u.x; return u.phase === 'fall'; }), 'падает, а не ' + u.phase);
});

test('монстра бьёт, снаряд гаснет, бомба ежа улетает вверх', () => {
  const s = sea(156, { saucer: true, bare: true }), { G, AK } = s; let hit = 0; const strike = AK.Ufo.strike;
  AK.Ufo.strike = (...a) => { hit++; return strike(...a); };
  assert.ok(AK.Pump.fire(G)); s.run(0.9); assert.ok(s.q.nodes.length > 8);
  const m = AK.Ufo.spawn(G, 'jelly', AK.Pump.at(s.q, 560), 560); m.born = 1; m.cd = 0; s.run(0.3); assert.ok(hit > 0, 'монстру досталось');
  const bomb = { x: AK.Pump.at(s.q, 620), y: 620, vx: 0, vy: 80, kind: 'bomb', col: [1, 1, 1], r: 12, t: 0, fl: 0, home: 0, g: 0, sway: null, ph: 0 }, spit = { ...bomb, kind: 'orb', x: bomb.x, y: 660 }; G.shots.push(bomb, spit); s.run(0.2); assert.ok(bomb.up && bomb.vy < 0, 'бомба вверх'); assert.ok(spit.dead, 'снаряд погас');
});

test('мяч в столбе летит вверх, мяч в стороне столб не трогает', () => {
  const s = sea(156, { bare: true }), { G, AK } = s, b = G.balls[0];
  assert.ok(AK.Pump.fire(G)); s.run(0.85);
  b.free = true; Object.assign(b, { x: AK.Pump.at(s.q, 600) + 4, y: 600, vx: 40, vy: 420, w: 0 });
  frames(G, 0.3); assert.ok(b.vy < 0, 'развернуло: ' + b.vy);
  Object.assign(b, { x: 80, y: 600, vx: 0, vy: 300, w: 0 }); frames(G, 0.1); assert.ok(b.vy > 0);
});

test('столб гнётся за ракеткой, а держать его тяжело — быстро она не едет', () => {
  const s = sea(156, { x: 250 }), { G, AK } = s, top = AK.Pump.heavy(G);
  assert.equal(top, Infinity); assert.ok(AK.Pump.fire(G)); s.run(0.9); G.input.x = 560; let v = 0, bend = 0;
  s.run(0.5, () => { v = Math.max(v, Math.abs(G.paddle.vx)); if (s.q.nodes.length > 8) bend = Math.max(bend, s.q.nodes[0].x - s.q.nodes.at(-1).x); });
  assert.ok(v <= AK.Pump.heavy(G) + 60 && v > 200, 'скорость ' + v); assert.ok(bend > 40, 'изгиб ' + bend);
});

test('липкий мяч уходит вместе со столбом', () => {
  const s = sea(100, { bare: true }), { G, AK } = s, b = G.balls[0];
  b.free = true; G.pw.sticky = 14; Object.assign(b, { x: G.paddle.x, y: G.paddle.y - 60, vx: 0, vy: 500, w: 0, rise: false });
  assert.ok(frames(G, 0.6, () => b.stuck)); assert.ok(AK.Pump.fire(G));
  assert.ok(frames(G, 1, () => !b.stuck)); assert.ok(b.vy < -200 && Math.abs(b.vx) < 80, `${b.vx} ${b.vy}`);
});

test('сердце босса столб не добивает, а его кирпичи бьёт', () => {
  const { AK, G } = fight('serpent'), Wt = AK.Water, core = G.boss.core, hp = core.hp; let hurt = 0;
  G.bricks.forEach(k => { if (k.boss) k.was = k.hp; });
  for (let i = 0; i < 6; i++) { Wt.level = Wt.levelT = 745; frames(G, 0.3, () => { park(G); }); Wt.level = Wt.levelT = 745; AK.Pump.fire(G); frames(G, 3, () => { park(G); G.lives = 5; const k = G.bricks.filter(k => k.boss && k.alive).sort((a, b) => b.y - a.y)[0]; if (k) G.input.x = k.x; }); }
  hurt = G.bricks.filter(k => k.boss && k.boss !== 'core' && (!k.alive || k.hp < k.was)).length;
  assert.equal(core.hp, hp, 'сердце цело'); assert.ok(hurt > 0 || G.escort?.list.some(k => !k.alive), 'а тело и свита — нет');
});

// 14-й уровень с событием kind
function event(kind) {
  const AK = game(5, { water: true }), G = AK.G; AK.Events.only = kind; G.newGame(5, false, 14, 'classic'); frames(G, 1); G.state = 'play'; G.balls[0].stuck = false; G.maybeDrop = () => {};
  const run = (secs, f) => frames(G, secs, () => { park(G); return f && f(); });
  assert.ok(run(9, () => (kind === 'chest' ? AK.Events.targets(G).length : G.event?.list?.some(q => q.what === 'gold' && q.r > 5))), 'началось: ' + kind);
  return { AK, G, run, fire() { AK.Water.level = AK.Water.levelT = 745; assert.ok(AK.Pump.fire(G)); } };
}
test('сундуку на цепи достаётся удар', () => {
  const { G, run, fire } = event('chest'), e = G.event, hp = e.hp, under = () => { G.input.x = e.x; };
  for (const k of G.bricks) if (Math.abs(k.x - e.x) < 170) k.alive = false;
  run(1, under); fire(); run(2.6, under); assert.ok(e.hp < hp, 'ударил: ' + e.hp);
});
test('золотой пузырь в столбе лопается золотом', () => {
  const { AK, G, run, fire } = event('bubbles'), o = G.event.list.find(q => q.what === 'gold'), n = G.food.length;
  for (const k of G.bricks) if (Math.abs(k.x - 360) < 90) k.alive = false;
  G.input.x = 360; run(0.6); fire(); run(0.95); Object.assign(o, { x0: AK.Pump.at(G.pump, 620), ph: -o.t * 1.3, y: 620 }); run(0.05); assert.ok(o.pop); assert.ok(G.food.length > n, 'золото');
});

test('прилив: залп выпивает и его', () => {
  const s = sea(20); s.Wt.lift = 115; s.run(3); assert.ok(s.AK.Pump.charge() >= 1, 'поднялось ' + s.AK.Pump.depth());
  assert.ok(fired(s)); assert.equal(s.Wt.lift, 0); assert.ok(s.AK.Pump.depth() < 14);
});

test('залп смывает лаву с ракетки, каменная ракетка не стреляет', () => {
  const s = sea(100), p = s.G.paddle; p.stone = p.stone0 = 1; assert.equal(s.AK.Pump.fire(s.G), false); p.stone = 0; p.crust = 5;
  assert.ok(s.AK.Pump.fire(s.G)); s.run(0.1); assert.ok(!(p.crust > 0), 'корка: ' + p.crust);
});

test('потеряна жизнь или пройден уровень — столб обрывается, запас нового уровня пуст', () => {
  const s = sea(156), { G, AK } = s; assert.ok(AK.Pump.fire(G)); s.run(1); assert.equal(s.q.phase, 'jet');
  G.state = 'serve'; frames(G, 0.05); assert.equal(s.q.phase, 'off'); frames(G, 2.6); assert.equal(s.q.phase, 'idle'); assert.equal(s.q.nodes.length, 0);
  G.newGame(5, false, 3, 'classic'); assert.equal(G.pump.phase, 'idle'); assert.equal(AK.Pump.charge(), 0);
});

test('в головоломках водомёта нет, а вода прибывает как раньше; на обычном уровне — на пятую часть медленнее', () => {
  const vol = mode => {
    const AK = game(5, { water: true }), G = AK.G; G.newGame(5, false, mode === 'puzzle' ? 1 : 5, mode); frames(G, 1);
    if (mode === 'puzzle') { assert.equal(AK.Pump.on(G), false); AK.Water.levelT = AK.Water.level = 760; G.state = 'play'; assert.equal(AK.Pump.fire(G), false); }
    const k = G.bricks.find(k => k.alive && !G.isFixed(k) && !k.food), area = Math.abs(AK.P.signedArea(k.local));
    G.debris.length = 0; G.state = 'play'; G.balls.forEach(b => { b.stuck = false; }); k.hp = 1; const d0 = G.debris.length;
    AK.Pump.start(G); AK.Water.on = true; G.destroyBrick(k, k.x, k.y, 0, -200, 1); return G.debris.slice(d0).reduce((s, d) => s + d.vol, 0) / area;
  };
  const a = vol('classic'), b = vol('puzzle'); assert.ok(Math.abs(a / b - 0.8) < 0.06, `${a} ${b}`);
});

test('подсказка, как стрелять, повторяется, пока игрок не выстрелил ни разу', () => {
  const s = sea(100); let n = 0; s.AK.UI.cannonTip = () => n++; Object.assign(s.AK.Pump, { known: false, tips: 0, told: 0 });
  s.run(1); assert.equal(n, 1); s.run(15); assert.equal(n, 2);
  s.AK.Pump.known = true; s.run(20); assert.equal(n, 2);
});

test('столб не рождает чисел-пустышек, где бы ни стояла ракетка', () => {
  for (const x of [70, 650]) { const s = sea(156, { level: 13, x }); fired(s, () => { for (const o of s.q.nodes) assert.ok(Number.isFinite(o.x + o.y + o.s), 'узел'); const S = s.AK.Splash; for (let i = 0; i < S.n; i++) assert.ok(Number.isFinite(S.x[i] + S.y[i] + S.vx[i] + S.vy[i]), 'вода'); }); }
});
