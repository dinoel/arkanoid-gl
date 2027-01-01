'use strict';
// node --test tests/gear.test.cjs — машины на уровнях (gear.js): лава, пресс, принтер, пушка. Как они встают в раскладку,
// что делают сами и что — от мяча. Рисунок и звук проверяет browser-gear.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

// Уровень с машинами kinds в игре; мяч висит в стороне, пока тест его не возьмёт
function level(kinds, { seed = 5, lv = 5, big = false, water = false } = {}) {
  const AK = game(seed, { water }), G = AK.G;
  AK.Gear.only = kinds; G.big = big;
  G.newGame(seed, false, lv, 'classic');
  G.ufo = null;
  frames(G, 1);
  G.state = 'play';
  const b = G.balls[0];
  b.stuck = false;
  const park = () => { G.dry = 0; if (!b.free) Object.assign(b, { x: 40, y: 860, vx: 0, vy: -1, w: 0 }); };
  park();
  return { AK, G, b, park, g: G.gears[0] };
}
const box = k => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < k.world.length; i += 2) { x0 = Math.min(x0, k.world[i]); x1 = Math.max(x1, k.world[i]); y0 = Math.min(y0, k.world[i + 1]); y1 = Math.max(y1, k.world[i + 1]); }
  return [x0, x1, y0, y1];
};
const breakIt = (G, k) => { k.hp = 1; G.destroyBrick(k, 0, 0, 400, false, 5, { x: k.x, y: k.y }); };

test('машины появляются с пятого уровня: сперва по одной, потом парами; на боссах и в головоломках их нет', () => {
  const AK = game(1), kinds = (lv, seed = 77) => AK.LevelGen.generate(lv, seed, null, null, true).bricks.filter(s => s.gear).map(s => s.gear.type);
  const seen = {};
  for (let lv = 1; lv <= 40; lv++) for (const t of new Set(kinds(lv))) (seen[t] = seen[t] || []).push(lv);
  const often = {};
  for (const seed of [1, 2, 3, 4]) for (let lv = 1; lv <= 40; lv++) for (const t of new Set(kinds(lv, seed))) often[t] = (often[t] || 0) + 1;
  for (const lv of [1, 2, 3, 4, 8, 12, 40]) assert.equal(kinds(lv).length, 0, 'уровень ' + lv);
  assert.equal(seen.lava[0], 5); assert.equal(seen.press[0], 6); assert.equal(seen.maker[0], 7); assert.equal(seen.cannon[0], 9); assert.equal(seen.fan[0], 10); assert.equal(seen.bumper[0], 11);
  for (const t of ['lava', 'press', 'maker', 'cannon', 'fan', 'bumper']) assert.ok(often[t] >= 4 * 5, `${t} встречается часто: за 40 уровней в среднем ${often[t] / 4}`);
  assert.ok(kinds(13).includes('lava') && kinds(13).includes('fan'));
  // бамперам тесно с толкателем и принтером
  for (let lv = 5; lv <= 60; lv++) { const k = kinds(lv); assert.ok(!k.includes('bumper') || !(k.includes('press') || k.includes('maker')), 'уровень ' + lv); }
  const G = AK.G;
  G.newGame(3, false, 1, 'puzzle'); assert.equal(G.gears.length, 0);
  G.newGame(3, false, 1, 'mine'); assert.equal(G.gears.length, 0);
});

test('машины не налезают на кирпичи ни на обычном экране, ни на телефоне', () => {
  for (const big of [false, true]) for (const lv of [5, 6, 7, 9, 10, 11, 14, 15, 18, 19]) for (const seed of [1, 2, 3, 4]) {
    const AK = game(seed), G = AK.G;
    G.big = big;
    G.newGame(seed, false, lv, 'classic');
    const all = G.bricks.map(k => [k, box(k)]);
    for (const [p, a] of all) {
      if (!p.gear) continue;
      assert.ok(a[0] > 14 && a[1] < 706 && a[2] > 70 && a[3] < 720, `${p.kind} в поле: ${a.map(Math.round)}`);
      for (const [q, c] of all) if (q !== p) assert.ok(a[0] > c[1] - 0.5 || a[1] < c[0] + 0.5 || a[2] > c[3] - 0.5 || a[3] < c[2] + 0.5, `уровень ${lv}, сид ${seed}: ${p.kind} и ${q.kind}`);
    }
    assert.ok(G.bricks.filter(k => !G.isFixed(k)).length >= 10, 'кирпичей хватает');
  }
});

test('уровень с машиной повторяется от того же сида', () => {
  const list = () => game(1).LevelGen.generate(10, 31, null, null, true).bricks.map(s => [s.kind, s.x, s.y].join()).join(';');
  assert.equal(list(), list());
});

test('лава: разбитая печь льёт её до ракетки, корка замедляет, а потом отваливается', () => {
  const { G, park, g } = level(['lava']);
  for (const k of G.bricks) if (k !== g.k && k.y > g.k.y) k.alive = false; // до ракетки — ничего
  G.bricks.push(Object.assign(Object.create(G.bricks[0]), { alive: true, x: 40, y: 90, bx: 40, by: 90 })); // уровень не кончится
  const speed = () => { G.input.x = 40; frames(G, 0.5, park); G.input.x = 680; let v = 0; frames(G, 0.35, () => { park(); v = Math.max(v, G.paddle.vx); }); return v; };
  const free = speed();
  const score = G.score;
  breakIt(G, g.k);
  assert.ok(g.pour > 8);
  assert.ok(G.score >= score + 300, 'очки за печь: ' + G.score);
  G.input.x = g.x;
  assert.ok(frames(G, 6, () => { park(); return G.paddle.crust > 2; }), 'лава дошла до ракетки');
  const held = speed();
  assert.ok(held < free * 0.35, `под коркой медленно: ${Math.round(held)} против ${Math.round(free)}`);
  frames(G, 16, () => { park(); G.input.x = g.x > 360 ? 40 : 680; });
  assert.equal(G.paddle.crust, 0);
  assert.equal(g.drops.length, 0, 'вытекла');
});

test('печь закипает сама: в первые секунды, потом снова и снова, а от удара плещет сразу', () => {
  const { AK, G, park, g } = level(['lava']);
  const from = [];
  let t = 0, was = false;
  frames(G, 36, () => { park(); G.input.x = g.x > 360 ? 40 : 680; t += 1 / 60; if (g.pour > 0 && !was) from.push(t); was = g.pour > 0; });
  assert.ok(from[0] < 6, 'первый раз — на ' + from[0]?.toFixed(1) + ' с');
  assert.ok(from.length >= 3, 'раз: ' + from.length);
  assert.ok(g.k.alive);
  frames(G, 20, () => { park(); return g.pour <= 0 && g.heat > 0.2; });
  AK.Gear.api.hurt(g.k, 1, g.k.x, g.k.y + 20, 0, -500);
  assert.ok(g.k.alive && g.pour > 1, 'плеснула от удара');
});

test('лава плавит обычные кирпичи, взрывает заряды, а прочные обтекает и всё равно доходит донизу', () => {
  const { AK, G, park, g } = level(['lava']);
  const spare = G.bricks.filter(k => k !== g.k);
  for (const k of spare) k.alive = false;
  const put = (x, y, kind, hp) => { const k = spare.pop(); Object.assign(k, { x, y, bx: x, by: y, ang: 0, bang: 0, kind, hp, maxHp: hp, alive: true, armor: null, food: false, ghost: false, motion: null, circle: 0, n: 4, local: AK.P.rect(64, 25), world: new Float32Array(8), worldIn: new Float32Array(8), inset: AK.P.inset(AK.P.rect(64, 25), 4), rad: 34, dirty: true, orient: 1 });
    AK.P.transform(k.local, x, y, 0, k.world); AK.P.transform(k.inset, x, y, 0, k.worldIn); return k; };
  const soft = put(g.x, g.y + 120, 'normal', 1), hard = put(g.x, g.y + 200, 'steel', 1), bomb = put(g.x - 300, 100, 'normal', 1);
  breakIt(G, g.k);
  assert.ok(frames(G, 9, () => { park(); return !soft.alive; }), 'обычный расплавился');
  let low = 0;
  frames(G, 6, () => { park(); G.input.x = g.x > 360 ? 40 : 680; for (const d of g.drops) low = Math.max(low, d.y); });
  assert.ok(hard.alive && hard.melt > 0, 'сталь только накалилась');
  assert.ok(low > 800, 'лава обтекла сталь: ' + Math.round(low));
  assert.ok(bomb.alive, 'в стороне ничего не тронула');
});

test('мяч, пролетевший сквозь лаву, загорается на два кирпича', () => {
  const { G, b, park, g } = level(['lava']);
  breakIt(G, g.k);
  frames(G, 1.2, park);
  const d = g.drops[g.drops.length - 5];
  b.free = true;
  Object.assign(b, { x: d.x, y: d.y, vx: 0, vy: 300 });
  frames(G, 0.05);
  assert.ok(G.lit(b), 'горит');
  assert.equal(G.pw.fire, 0, 'но бонуса нет');
  b.free = false;
  assert.equal(b.heat, 2, 'на два кирпича');
});

test('в воде лава шипит и тонет камнями', () => {
  const { AK, G, park, g } = level(['lava'], { water: true });
  for (const k of G.bricks) if (k !== g.k && k.y > g.k.y) k.alive = false;
  G.bricks.push(Object.assign(Object.create(G.bricks[0]), { alive: true, x: 40, y: 90, bx: 40, by: 90 }));
  breakIt(G, g.k);
  frames(G, 12, () => { park(); G.input.x = g.x > 360 ? 40 : 680; });
  assert.ok(G.stones.length > 5, 'камней: ' + G.stones.length);
  assert.ok(G.stones.some(s => s.lie && s.y > AK.Water.floor - 45), 'лежат на дне');
});

test('рыбка смывает корку', () => {
  const { G, park } = level(['lava'], { water: true });
  G.paddle.crust = 3.4;
  const before = G.fishes.reduce((n, f) => n + (f.squirts || 0), 0);
  let t = 0;
  assert.ok(frames(G, 4, () => { park(); t += 1 / 60; return G.paddle.crust < 0.1; }));
  assert.ok(t < 2.8, 'раньше, чем отвалилась бы сама: ' + t.toFixed(1));
  assert.ok(G.fishes.reduce((n, f) => n + (f.squirts || 0), 0) > before);
});

test('пресс: накалившись, толкает ряд на кирпич, крайний плющит о стену, очки — игроку', () => {
  const { AK, G, park, g } = level(['press']);
  const n = g.bricks.length, x = g.bricks.map(k => k.x), last = g.bricks.reduce((m, k) => (k.slot > m.slot ? k : m));
  const score = G.score;
  let push = 0;
  assert.ok(frames(G, AK.Gear.HEAT + 2, () => { park(); if (g.phase === 'push') push = 1; return push && g.phase === 'heat'; }), 'сходил и вернулся');
  assert.equal(last.alive, false, 'крайний разбит');
  assert.ok(G.score >= score + 100);
  assert.equal(g.bricks.length, n - 1);
  g.bricks.forEach(k => { const i = x.findIndex(v => Math.abs(v + g.dir * g.pitch - k.x) < 0.01); assert.ok(i >= 0, 'сдвинулся ровно на кирпич'); });
  assert.ok(Math.abs(g.ram.x - g.x) < 60, 'плита на месте');
});

test('пресс: удар мяча по нему толкает сразу, а пустой ряд он не трогает', () => {
  const { AK, G, b, park, g } = level(['press']);
  g.heat = 0;
  b.free = true;
  Object.assign(b, { x: g.x + g.dir * 4, y: g.y + 60, vx: 0, vy: -500 });
  for (const k of G.bricks) if (!k.gear && Math.abs(k.y - g.y) < 70) k.alive = false;
  assert.ok(frames(G, 0.5, () => g.phase === 'push'), 'пошёл');
  b.free = false;
  frames(G, 2, park);
  for (const k of g.bricks) k.alive = false;
  g.phase = 'heat'; g.ext = 0; g.heat = 0.9;
  frames(G, AK.Gear.HEAT + 1, () => { park(); assert.equal(g.phase, 'heat'); });
});

test('пресс не плющит мяч между плитой и рядом', () => {
  for (let i = 0; i < 6; i++) {
    const { G, b, g } = level(['press'], { seed: 5 + i });
    const s = g.bricks.sort((p, q) => p.slot - q.slot);
    s[0].alive = false; // место для мяча
    b.free = true;
    Object.assign(b, { x: s[0].x, y: g.y + (i - 3) * 2, vx: 30, vy: 60 });
    g.kick = true;
    frames(G, 1.2);
    assert.ok(Number.isFinite(b.x) && Math.hypot(b.vx, b.vy) < 1500 && b.x > 16 && b.x < 704 && b.y > 72, `мяч цел: ${Math.round(b.x)}, ${Math.round(b.y)}`);
  }
});

test('принтер печатает вокруг себя, но не без конца; разбит — напечатанное рассыпается', () => {
  const { G, park, g } = level(['maker'], { lv: 7 });
  let most = 0;
  frames(G, 30, () => { park(); most = Math.max(most, g.made.filter(k => k.alive).length); });
  assert.ok(most >= 5 && most <= 8, 'сразу: ' + most);
  for (let i = 0; i < 40 && g.total < 60; i++) { for (const k of g.made) if (k.alive && !k.ghost) k.alive = false; frames(G, 3, park); }
  assert.ok(g.total <= 20, 'всего: ' + g.total);
  g.total = 0;
  frames(G, 12, park);
  const live = g.made.filter(k => k.alive);
  assert.ok(live.length >= 4);
  breakIt(G, g.k);
  frames(G, 1.5, park);
  assert.equal(live.filter(k => k.alive).length, 0, 'всё рассыпалось');
  const n = g.total;
  frames(G, 6, park);
  assert.equal(g.total, n, 'разбитый не печатает');
});

test('принтер ждёт, пока мяч уйдёт из-под кирпича', () => {
  const { G, b, park, g } = level(['maker'], { lv: 7 });
  assert.ok(frames(G, 6, () => { park(); return g.job; }));
  const k = g.job.k;
  b.free = true;
  frames(G, 2, () => { Object.assign(b, { x: k.x, y: k.y, vx: 0, vy: 1 }); });
  assert.ok(k.ghost, 'мяч внутри — ещё не твёрдый');
  b.free = false;
  frames(G, 0.3, park);
  assert.ok(!k.ghost && k.alive, 'ушёл — готов');
});

test('последний удар по принтеру — в замедлении, и уровень кончается вместе с напечатанным', () => {
  const { G, b, park, g } = level(['maker'], { lv: 7 });
  G.more = null; // море новых кирпичей уже не принесёт (seas.js)
  for (const k of G.bricks) if (k !== g.k && !G.isFixed(k)) k.alive = false;
  frames(G, 7, park);
  assert.ok(g.made.some(k => k.alive));
  g.k.hp = 1;
  for (const k of g.made) if (Math.abs(k.x - g.x) < 50 && k.y > g.y) k.alive = false;
  b.free = true;
  Object.assign(b, { x: g.x, y: g.y + 130, vx: 0, vy: -560 });
  let slow = 1;
  assert.ok(frames(G, 8, () => { slow = Math.min(slow, G.pace); return G.state === 'clear'; }), 'пройден');
  assert.ok(slow < 0.3, 'ход времени: ' + slow.toFixed(2));
});

test('пушка: ловит мяч, стреляет по команде, снаряд прошибает несколько кирпичей и летит прямо', () => {
  const { AK, G, b, g } = level(['cannon'], { lv: 9 });
  b.free = true;
  Object.assign(b, { x: g.x, y: g.y + 90, vx: 0, vy: -500 });
  assert.ok(frames(G, 1, () => g.ball === b), 'поймала');
  assert.equal(AK.Gear.loaded(G), g);
  const a0 = g.a;
  frames(G, 1);
  assert.ok(Math.abs(g.a - a0) > 0.2, 'качается');
  assert.ok(Math.hypot(b.x - g.x, b.y - g.y) < 1, 'мяч внутри');
  // ряд из шести обычных кирпичей над пушкой
  const row = G.bricks.filter(k => k !== g.k).slice(0, 7);
  for (const k of G.bricks) if (k !== g.k) k.alive = row.includes(k);
  row.forEach((k, i) => { Object.assign(k, { x: g.x, y: 130 + i * 60, bx: g.x, by: 130 + i * 60, ang: 0, bang: 0, kind: i ? 'normal' : 'steel', hp: 1, maxHp: 1, armor: null, motion: null, circle: 0, ghost: false, n: 4, food: false, local: AK.P.rect(120, 25), inset: AK.P.inset(AK.P.rect(120, 25), 4), world: new Float32Array(8), worldIn: new Float32Array(8), rad: 62, orient: 1 }); AK.P.transform(k.local, k.x, k.y, 0, k.world); });
  G.input.fire = true;
  g.a = -Math.PI / 2; g.in = 0.5; g.ph = -0.5 * 1.55; // смотрит вверх
  frames(G, 1 / 60);
  assert.ok(!g.ball && b.pierce > 0, 'выстрелила');
  assert.ok(g.cool > 0);
  const vx = b.vx / b.vy;
  let bent = 0;
  frames(G, 1.2, () => { if (b.pierce > 0) bent = Math.max(bent, Math.abs(b.vx / b.vy - vx)); return !b.pierce; });
  assert.ok(bent < 1e-6, 'не сворачивает');
  assert.equal(row.slice(1).filter(k => !k.alive).length, AK.Gear.SHOT, 'прошибла');
});

test('пушка сама стреляет, если её не трогать, и остывая, мяч не ловит', () => {
  const { AK, G, b, g } = level(['cannon'], { lv: 9 });
  b.free = true;
  Object.assign(b, { x: g.x, y: g.y + 90, vx: 0, vy: -500 });
  assert.ok(frames(G, 1, () => g.ball === b));
  assert.ok(frames(G, AK.Gear.AUTO + 0.5, () => !g.ball), 'выстрелила сама');
  Object.assign(b, { x: g.x, y: g.y + 90, vx: 0, vy: -500, pierce: 0, pass: null });
  frames(G, 0.4);
  assert.equal(g.ball, null, 'остывает');
});

test('мяч в пушке не теряется: ни «мультимяч», ни упущенный второй мяч его не трогают', () => {
  const { G, b, g } = level(['cannon'], { lv: 9 });
  b.free = true;
  Object.assign(b, { x: g.x, y: g.y + 90, vx: 0, vy: -500 });
  frames(G, 1, () => g.ball === b);
  const lives = G.lives;
  G.powerups.push({ type: 'multi', x: G.paddle.x, y: G.paddle.y - 14, vx: 0, vy: 40, a: 0, t: 0 });
  frames(G, 0.3);
  assert.equal(G.balls.length, 1, 'в стволе один');
  assert.equal(G.lives, lives);
  frames(G, 8);
  assert.ok(G.balls.every(q => Number.isFinite(q.x + q.y + q.vx + q.vy)));
});

test('новый уровень начинается чистым', () => {
  const { G, park, g } = level(['lava'], { water: true });
  breakIt(G, g.k);
  frames(G, 5, () => { park(); G.input.x = g.x; });
  G.paddle.crust = 3;
  G.nextLevel();
  assert.equal(G.paddle.crust, 0); assert.equal(G.stones.length, 0);
  assert.ok(G.gears.every(q => !q.drops?.length));
});

test('вентилятор: мяч сворачивает по ветру, не меняя скорости', () => {
  const { AK, G, b, g } = level(['fan'], { lv: 10 });
  const top = G.bricks.filter(k => !G.isFixed(k)).sort((p, q) => p.y - q.y).slice(0, 3);
  for (const k of G.bricks) if (k !== g.k) k.alive = top.includes(k);
  frames(G, 2);
  b.free = true;
  const sp = G.targetSpeed(), way = Math.sign(Math.cos(g.a));
  Object.assign(b, { x: g.x + way * 220, y: 860, vx: 0, vy: -sp, w: 0, stuck: false });
  let v = [Infinity, 0];
  frames(G, 0.8, () => { if (b.y < 760) { const q = Math.hypot(b.vx, b.vy); v = [Math.min(v[0], q), Math.max(v[1], q)]; } return b.y < 420; });
  assert.ok(b.vx * way > sp * 0.25, `снесло по ветру: ${Math.round(b.vx)}`);
  assert.ok(v[0] > sp * 0.8 && v[1] < sp * 1.25, 'скорость та же: ' + v.map(Math.round));
  // бонус тоже сносит
  const u = { type: 'expand', x: g.x + way * 160, y: g.y - 30, vx: 0, vy: 60, a: 0, t: 0, w: 0 };
  G.powerups.push(u);
  const x0 = u.x;
  frames(G, 0.5, () => { Object.assign(b, { x: 360, y: 860, vx: 0, vy: -1 }); });
  assert.ok((u.x - x0) * way > 20, 'бонус унесло: ' + Math.round(u.x - x0));
});

test('вентилятор: удар — порыв, он срывает треснувшие кирпичи; потом остывает и не дует', () => {
  const { AK, G, b, park, g } = level(['fan'], { lv: 10 });
  for (const k of G.bricks) if (k.kind === 'glass') k.alive = false; // стекло порыв срывает и целым
  const hurt = G.bricks.filter(k => k.alive && !G.isFixed(k) && Math.hypot(k.x - g.x, k.y - g.y) < 560).slice(0, 9);
  for (const k of hurt) { k.maxHp = 3; k.hp = 1; k.armor = null; }
  const whole = G.bricks.filter(k => !G.isFixed(k) && !hurt.includes(k) && k.kind !== 'glass' && k.hp === k.maxHp);
  AK.Gear.hit(G, g.k, b);
  assert.ok(g.gust > 0);
  frames(G, AK.Fan.GUST + 0.2, park);
  const torn = hurt.filter(k => !k.alive).length;
  assert.ok(torn >= 4 && torn <= AK.Fan.RIP_MAX, 'сорвал ' + torn);
  assert.ok(whole.filter(k => !k.alive).length <= torn, 'целые держатся');
  assert.ok(g.tired > 0);
  AK.Gear.hit(G, g.k, b);
  assert.equal(g.gust, 0, 'пока остывает, порыва нет');
  frames(G, 3, park);
  assert.ok(g.power < 0.05, 'не дует');
  frames(G, AK.Fan.TIRED, park);
  assert.ok(g.power > 0.7, 'снова дует');
});

test('бамперы: отбивают сильнее, заряжают мяч, заряд бьёт молнией по соседям', () => {
  const { AK, G, b, g } = level(['bumper'], { lv: 11 });
  assert.equal(G.gears.length, 3);
  const low = G.gears.reduce((a, q) => (q.y > a.y ? q : a));
  for (const k of G.bricks) if (!k.gear) k.alive = k.y < low.y - 40;
  b.free = true;
  const sp = G.targetSpeed();
  Object.assign(b, { x: low.x, y: low.y + 120, vx: 0, vy: -sp, w: 0, volt: 0, stuck: false });
  assert.ok(frames(G, 1, () => b.volt === 1), 'заряжен');
  assert.ok(b.vy > sp * 1.3, 'отброшен: ' + Math.round(b.vy));
  assert.ok(low.lit);
  // заряженный бьёт кирпич: +1 удар и молния по ближним
  const row = G.bricks.filter(k => !k.gear && !G.isFixed(k)).slice(0, 4);
  for (const k of G.bricks) if (!k.gear) k.alive = row.includes(k);
  row.forEach((k, i) => {
    Object.assign(k, { x: 200 + i * 80, bx: 200 + i * 80, y: 600, by: 600, ang: 0, bang: 0, kind: 'normal', hp: 3, maxHp: 3, armor: null, motion: null, circle: 0, n: 4, food: false,
      local: AK.P.rect(60, 25), inset: AK.P.inset(AK.P.rect(60, 25), 4), world: new Float32Array(8), worldIn: new Float32Array(8), rad: 33, orient: 1 });
    AK.P.transform(k.local, k.x, k.y, 0, k.world);
  });
  frames(G, 1 / 60, () => { Object.assign(b, { x: 40, y: 860, vx: 0, vy: -1 }); });
  Object.assign(b, { x: 200, y: 680, vx: 0, vy: -sp, volt: 2, hue: 0 });
  frames(G, 0.4, () => !b.volt);
  assert.equal(b.volt, 0, 'разрядился');
  assert.equal(row[0].hp, 1, 'удар с зарядом — двойной');
  assert.equal(row.slice(1).filter(k => k.hp < 3).length, 2, 'молния достала двух соседей');
  assert.ok(G.arcs.length);
});

test('бамперы: горят все три — джекпот, и круг начинается заново', () => {
  const { AK, G, b, park } = level(['bumper'], { lv: 11 });
  for (const k of G.bricks) k.reborn = true; // из кирпичей, что заденет волна, бонусов нет
  const score = G.score, caps = G.powerups.length;
  for (const g of G.gears) { Object.assign(b, { x: g.x, y: g.y + 60, vx: 0, vy: -500 }); AK.Gear.hit(G, g.k, b); }
  assert.ok(G.score >= score + AK.Bumper.JACKPOT, 'очки: ' + (G.score - score));
  assert.equal(G.powerups.length, caps + 1, 'капсула');
  frames(G, 2, park);
  assert.ok(G.gears.every(g => !g.lit && !g.burst), 'погасли');
  AK.Gear.hit(G, G.gears[0].k, b);
  assert.ok(!G.gears[0].lit, 'сразу снова не зажечь');
  frames(G, 7, park); AK.Gear.hit(G, G.gears[0].k, b);
  assert.ok(G.gears[0].lit, 'отдохнули');
});
