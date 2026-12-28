'use strict';
// node --test tests/crew.test.cjs — чем заняты монстры (crew.js): медуза ворует золото и бонусы и возит их тарелке, ёж роняет
// бомбы, панцирник закрывает и чинит кирпичи. Полёт, удары и саму тарелку проверяет ufo.test.cjs, рисунок и звук — browser-crew.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

// Уровень с одним мячом, который стоит в стороне, пока его не отпустят (b.free); тарелка сама не прилетает
function yard({ seed = 5, lv = 5, water = false, soon = true } = {}) {
  const AK = game(seed, { water }), G = AK.G, heard = [];
  for (const s of ['mobSip', 'mobGive', 'bombDrop', 'bombKick', 'guardOn', 'heal', 'explode', 'zap', 'slam']) AK.A[s] = () => heard.push(s);
  AK.Gear.only = []; AK.Ufo.soon = soon;
  G.newGame(seed, false, lv, 'classic');
  frames(G, 1);
  G.state = 'play';
  G.maybeDrop = () => {};
  const b = G.balls[0];
  b.stuck = false;
  const park = () => { G.dry = 0; G.lives = 5; if (!b.free) Object.assign(b, { x: 40, y: 860, vx: 0, vy: -1, w: 0 }); };
  park();
  G.ufo.wait = 1e9;
  const run = (secs, f) => frames(G, secs, () => { park(); return f && f(); });
  const hire = (type, x = 360, y = 500) => { const m = AK.Ufo.spawn(G, type, x, y); G.crew.rest = 0; return m; };
  return { AK, G, b, park, run, hire, heard, u: G.ufo };
}
const gold = G => G.bricks.filter(k => k.alive && k.food);
const plain = G => { for (const k of G.bricks) k.food = false; };

test('медуза высасывает кирпич по самородку, а сбитая роняет всё, что взяла', () => {
  const { AK, G, run, hire, heard } = yard();
  const n = gold(G).length, m = hire('jelly');
  assert.ok(n >= 3);
  assert.ok(run(15, () => m.gold === 3), 'ворует');
  const k = m.job.k;
  assert.equal(k.took, 3); assert.ok(k.food && k.alive, 'в кирпиче ещё есть');
  assert.ok(Math.hypot(m.x - k.x, m.y - k.y) < k.rad + 40, 'держится у кирпича');
  AK.Ufo.kill(G, m, 0, 0);
  assert.equal(G.food.length, 3, 'золото высыпалось');
  assert.ok(G.food.every(c => c.r > 4), 'такое, что ловит ракетка');
  // в кирпиче осталось меньше
  G.food = []; G.destroyBrick(k, 0, 0, 400);
  assert.ok(G.food.length >= 1 && G.food.length <= 3, 'осталось: ' + G.food.length);
  assert.equal(heard.filter(s => s === 'mobSip').length, 3);
});

test('кирпич разбили, пока она ворует, — уносит, сколько успела', () => {
  const { G, run, hire } = yard();
  const m = hire('jelly');
  assert.ok(run(15, () => m.gold === 2));
  G.destroyBrick(m.job.k, 0, 0, 400);
  run(0.1);
  assert.equal(m.job.s, 'carry'); assert.equal(m.gold, 2);
});

test('с добычей ждёт тарелку, та прилетает, копит золото и отдаёт всё, когда её собьют', () => {
  const { AK, G, b, run, hire, heard, u } = yard();
  const m = hire('jelly'), n = gold(G).length;
  assert.ok(run(20, () => m.gold === AK.Crew.LOAD), 'полная');
  assert.equal(gold(G).length, n - 1, 'кирпич пуст');
  assert.ok(run(7, () => u.phase === 'in'), 'тарелка появилась, чтобы забрать добычу');
  assert.ok(run(12, () => G.loot.gold === 5), 'сдала');
  assert.equal(m.gold, 0); assert.ok(heard.includes('mobGive'));
  assert.ok(run(4, () => u.phase === 'out'), 'и улетела');
  assert.equal(G.mobs.length, 1, 'новых не высадила');
  assert.ok(run(4, () => u.phase === 'wait')); assert.ok(u.wait > 1000, 'в гости прилетит, когда и собиралась');
  G.loot.caps.push('life');
  G.mobs = []; u.wait = 0;
  assert.ok(run(5, () => u.phase === 'hover'));
  G.food = []; G.powerups = [];
  for (const k of G.bricks) if (Math.hypot(k.x - u.x, k.y - u.y) < 170) k.alive = false; // повисла где-то среди кирпичей — путь к ней открыт
  b.free = true; Object.assign(b, { x: u.x, y: u.y + 80, vx: 0, vy: -500, burn: 3, seen: 1e9 }); // seen: увернуться ей не дано
  assert.ok(run(0.5, () => u.bare > 0), 'щит сбит'); assert.equal(G.loot.gold, 5); run(0.4);
  Object.assign(b, { x: u.x, y: u.y + 80, vx: 0, vy: -500, burn: 0 });
  assert.ok(run(0.5, () => u.phase === 'fall'));
  assert.equal(G.food.length, 5); assert.ok(G.powerups.some(p => p.type === 'life'), 'и бонус');
  assert.equal(JSON.stringify(G.loot), '{"gold":0,"caps":[]}');
});

test('золотых кирпичей нет — перехватывает падающий бонус, а сбитая его возвращает', () => {
  const { AK, G, run, hire } = yard();
  plain(G);
  const m = hire('jelly', 300, 480);
  run(1); assert.equal(m.job, null, 'делать нечего');
  G.powerups.push({ type: 'laser', x: 360, y: 300, vx: 0, vy: -90, a: 0, t: 0 });
  assert.ok(run(4, () => m.cap), 'поймала'); assert.equal(m.cap, 'laser');
  assert.equal(G.powerups.length, 0);
  G.ufo.kills = 1; // не первый: огня не будет
  AK.Ufo.kill(G, m, 0, 0);
  assert.equal(G.powerups.map(p => p.type).join(), 'laser');
});

test('добыча тарелки переживает уровень и сохранённую игру', () => {
  const { AK, G } = yard();
  G.loot = { gold: 7, caps: ['fire'] };
  G.nextLevel();
  assert.equal(G.loot.gold, 7);
  const saved = JSON.parse(JSON.stringify(AK.Crew.saved(G)));
  G.newGame(9, false, 5, 'classic');
  assert.equal(G.loot.gold, 0, 'новая игра — с пустым трюмом');
  AK.Crew.restore(G, saved);
  assert.equal(JSON.stringify(G.loot), '{"gold":7,"caps":["fire"]}');
  for (const bad of [undefined, null, 5, 'x', {}, [], ['a'], [NaN], [1.5]]) { AK.Crew.restore(G, bad); assert.equal(G.loot.gold, 7, JSON.stringify(bad)); }
  AK.Crew.restore(G, [999, 'toString', 7, 'life', 'fire']);
  assert.ok(G.loot.gold <= 24); assert.ok(G.loot.caps.every(c => G.PU_COLORS[c]));
  assert.equal(JSON.stringify(AK.Crew.saved({})), '[0]');
});

test('ёж разогревается над ракеткой и роняет бомбу: она глушит ракетку, но жизни не отнимает', () => {
  const { AK, G, run, hire, heard } = yard({ water: true });
  const m = hire('urchin');
  G.input.x = 300;
  let hot = 0;
  assert.ok(run(12, () => { hot = Math.max(hot, m.heat); return G.shots.length; }), 'уронил');
  assert.ok(hot > 0.95, 'сначала раскалился'); assert.ok(m.t);
  const s = G.shots[0], lives = G.lives;
  assert.equal(s.kind, 'bomb'); assert.ok(Math.abs(s.x - G.paddle.x) < 60, 'над ракеткой');
  assert.ok(run(3, () => G.paddle.stun > 0), 'оглушила');
  assert.equal(G.lives, lives); assert.ok(heard.includes('zap'));
});

test('от бомбы можно уйти: она рвётся в воде', () => {
  const { G, run, hire, heard } = yard({ water: true });
  hire('urchin');
  G.input.x = 300;
  assert.ok(run(12, () => G.shots.length));
  G.input.x = 600;
  run(3, () => { assert.equal(G.paddle.stun, 0); return !G.shots.length; });
  assert.equal(G.shots.length, 0); assert.ok(heard.includes('slam'));
});

test('бомбу мячом, лазером или рыбкой отправляют вверх, и она взрывает кирпичи', () => {
  for (const how of ['ball', 'laser']) {
    const { AK, G, b, run, heard } = yard();
    const n = G.bricks.filter(k => k.alive).length;
    const s = { x: 360, y: 650, vx: 0, vy: 100, kind: 'bomb', col: [1, 0.5, 0.1], r: 11, t: 0, fl: 0, home: 0, g: 230, sway: null, ph: 0 };
    G.shots.push(s);
    if (how === 'ball') { b.free = true; Object.assign(b, { x: 360, y: 690, vx: 0, vy: -500 }); } else G.lasers.push({ x: 360, y: 700 });
    assert.ok(run(0.5, () => s.up), how + ': отбита');
    if (how === 'ball') { assert.ok(b.vy > 0, 'мяч отскочил'); b.free = false; }
    assert.ok(s.vy < -300);
    assert.ok(run(2, () => heard.includes('explode')), 'взорвалась');
    run(0.5);
    assert.ok(G.bricks.filter(k => k.alive).length < n, how + ': кирпичи разбиты');
    assert.equal(G.shots.length, 0); assert.equal(G.paddle.stun, 0);
  }
});

test('отбитая бомба сбивает тарелку', () => {
  const { AK, G, run, u } = yard();
  u.wait = 0;
  assert.ok(run(5, () => u.phase === 'hover'));
  G.mobs = [];
  const s = { x: u.x, y: u.y + 110, vx: 0, vy: 100, kind: 'bomb', col: [1, 0.5, 0.1], r: 11, t: 0, fl: 0, home: 0, g: 230, sway: null, ph: 0 };
  G.shots.push(s);
  AK.Crew.kick(G, s, 0, -1);
  assert.ok(run(1, () => u.phase === 'fall'), 'сбита');
});

test('панцирник закрывает кирпич: удары достаются ему, а кирпич бьётся, только когда он сбит', () => {
  const { AK, G, b, run, hire } = yard();
  const m = hire('trilo');
  assert.ok(run(12, () => m.job?.s === 'on'), 'сел');
  const k = m.job.k, hp = k.hp;
  assert.equal(k.guard, m);
  run(1); assert.ok(Math.hypot(m.x - k.x, m.y - k.y) < 6, 'сидит на кирпиче');
  m.cd = 0; assert.equal(AK.Crew.cover(G, k, 1, k.x, k.y + 10, 0, -400), true);
  assert.equal(m.hp, 1); assert.equal(k.hp, hp);
  assert.equal(AK.Crew.cover(G, k, 1, k.x, k.y + 10, 0, -400), true, 'тот же удар второй раз не считается');
  assert.equal(m.hp, 1);
  m.cd = 0; AK.Crew.cover(G, k, 1, k.x, k.y + 10, 0, -400);
  assert.ok(m.dead); assert.ok(!k.guard, 'кирпич открыт'); assert.ok(k.alive);
  run(0.1); assert.equal(G.mobs.length, 0);
  // лазером — весь путь: два выстрела снимают панцирника, остальные бьют кирпич
  const m2 = hire('trilo');
  assert.ok(run(12, () => m2.job?.s === 'on'));
  const k2 = m2.job.k;
  let shots = 0;
  while (k2.alive && shots < 9) { shots++; G.lasers.push({ x: k2.x, y: k2.y + k2.rad + 30 }); run(0.3); }
  assert.ok(m2.dead); assert.equal(shots, 2 + k2.maxHp, 'два на него и ' + k2.maxHp + ' на кирпич');
});

test('горящий мяч пробивает и панцирника, и кирпич', () => {
  const { AK, G, run, hire } = yard();
  const m = hire('trilo');
  assert.ok(run(12, () => m.job?.s === 'on'));
  assert.equal(AK.Crew.cover(G, m.job.k, 99, 0, 0, 0, -500), false);
  assert.ok(m.dead);
});

test('чинит треснувший кирпич, но не больше двух раз, и потом уходит', () => {
  const { AK, G, run, hire, heard } = yard();
  const k = G.bricks.filter(q => q.alive && !G.isFixed(q) && !q.gear && !['explosive', 'glass', 'phase'].includes(q.kind)).sort((p, q) => q.y - p.y)[0];
  Object.assign(k, { maxHp: 5, hp: 1, cracks: [[0, 0, 5, 5], [0, 0, 5, 5], [0, 0, 5, 5], [0, 0, 5, 5]] });
  const m = hire('trilo');
  assert.ok(run(12, () => m.job?.s === 'on'));
  assert.equal(m.job.k, k, 'выбрал треснувший');
  assert.ok(run(8, () => k.hp === 3), 'починил дважды');
  assert.equal(k.fixed, AK.Crew.FIX_MAX); assert.equal(k.cracks.length, 0);
  assert.ok(run(12, () => !m.job), 'ушёл'); assert.ok(!k.guard);
  run(10); assert.equal(k.hp, 3, 'больше не чинит');
  assert.equal(heard.filter(s => s === 'heal').length, 2);
});

test('работает один за раз, а пока мяч на ракетке — никто', () => {
  const { G, b, run, hire } = yard();
  for (const [i, t] of ['jelly', 'urchin', 'trilo', 'jelly'].entries()) hire(t, 150 + i * 130, 540);
  const did = new Set();
  run(45, () => { const busy = G.mobs.filter(m => m.job); assert.ok(busy.length <= 1, busy.map(m => m.type + m.job.s).join()); for (const m of busy) did.add(m.type); });
  assert.equal(did.size, 3, 'все при деле: ' + [...did]);
  G.crew.m = null; for (const m of G.mobs) m.job = null;
  G.shots = []; b.stuck = true;
  frames(G, 6, () => { b.stuck = true; G.crew.rest = Math.min(G.crew.rest, 0); assert.ok(!G.mobs.some(m => m.job)); });
});

test('в третьем море только воруют, бомбы — с шестого, а чинят кирпичи с девятого', () => {
  for (const [lv, set] of [[10, 'jelly'], [22, 'jelly,urchin'], [33, 'jelly,trilo,urchin']]) {
    const { G, run, hire } = yard({ lv, soon: false });
    G.plan = null; // событие моря прогнало бы их раньше, чем все покажут своё
    for (const [i, t] of ['jelly', 'urchin', 'trilo'].entries()) hire(t, 200 + i * 130, 540);
    const did = new Set();
    run(60, () => { for (const m of G.mobs) if (m.job) did.add(m.type); });
    assert.equal([...did].sort().join(), set, 'уровень ' + lv);
  }
});

test('уровню кончиться не мешают: последние кирпичи не закрывают, а добыча улетает с медузой', () => {
  const { G, run, hire } = yard();
  const m = hire('jelly');
  assert.ok(run(15, () => m.gold === 2));
  const t = hire('trilo');
  G.more = null; // уровень и правда кончается: море новых кирпичей уже не принесёт (seas.js)
  const live = G.bricks.filter(k => k.alive && !G.isFixed(k));
  for (const k of live.slice(2)) k.alive = false;
  plain(G);
  run(10, () => assert.notEqual(t.job?.s, 'on'));
  assert.equal(m.gold, 2, 'тарелка к концу уровня не прилетает — золото при медузе');
  for (const k of G.bricks) k.alive = false;
  assert.ok(run(1, () => G.state === 'clear'));
  run(2.4);
  assert.ok(m.dead); assert.equal(G.loot.gold, 2);
});
