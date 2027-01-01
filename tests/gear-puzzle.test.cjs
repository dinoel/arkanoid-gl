'use strict';
// node --test tests/gear-puzzle.test.cjs — машины в головоломках: ведут себя без случайностей, а луч прицела обещает
// ровно то, что потом случится, — и в ветре, и после бампера, и из пушки.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const DEG = Math.PI / 180;
function open(id, seed = 5, deal = 0, won = deal ? 1 : 0) {
  const AK = game(seed, { water: false }), { G } = AK;
  AK.Deals.set(id, deal, won);
  G.newGame(seed, false, AK.Puzzle.levelOf(Array.from(AK.Levels).findIndex(l => l.focus.id === id)), 'puzzle');
  frames(G, 0.5);
  const lamp = f => G.bricks.find(k => k.kind === 'switch' && k.pz.fires === f), b = G.balls[0];
  const strike = (f, precise = true) => { lamp(f).pz.cool = 0; b.precise = precise; AK.Puzzle.hit(G, lamp(f), AK.Gear.api, b); };
  return { AK, G, b, lamp, strike, hearts: G.bricks.filter(k => k.kind === 'heart') };
}
const park = b => () => { Object.assign(b, { x: 40, y: 860, vx: 0, vy: -1, w: 0, stuck: false }); };
// Выстрел под углом: куда обещал луч и что мяч задел первым
function shoot(AK, x, a, from) {
  const { G, Focus } = AK, b = G.balls[0], pv = {}, seen = [], real = AK.Puzzle.wanted;
  if (from) from(b); else { b.x = x; G.paddle.x = G.input.x = x; }
  G.focus.ready = true;
  assert.ok(Focus.begin(G, 1));
  Focus.steer(G.focus.aim, a * DEG);
  const angle = G.focus.aim.angle;
  Focus.trace(G, b, angle, pv);
  const path = pv.path.slice(), end = [path[path.length - 2], path[path.length - 1]];
  Focus.release(G);
  let near = Infinity;
  frames(G, 4, () => { near = Math.min(near, Math.hypot(b.x - end[0], b.y - end[1])); return !b.precise; });
  return { pv, near, b, end };
}

// Прицельный удар по детали k в точке, сдвинутой от её середины на (dx, dy); летел мяч по (ix, iy)
const knock = (AK, k, dx, dy, ix, iy, precise = true) => AK.Shove.hit(AK.G, k, { x: k.x + dx, y: k.y + dy, ix, iy, vx: ix, vy: iy, precise }, AK.Gear.api);

test('ветер: мяч летит ровно по кривому лучу', () => {
  let bent = 0;
  for (let j = 0; j < 40; j++) {
    const { AK } = open('tailwind', 5 + j), x = 80 + 560 * (j * 0.382 % 1), a = -90 + 34 * Math.sin(j * 2.4), r = shoot(AK, x, a);
    const { path } = r.pv, straight = Math.abs(Math.atan2(r.end[1] - path[1], r.end[0] - path[0]) / DEG - a);
    if (straight > 2) bent++;
    if (r.end[1] < 860) assert.ok(r.near < 6, `мяч пришёл туда же: мимо на ${r.near.toFixed(1)} px (${x}, ${a.toFixed(0)}°)`);
  }
  assert.ok(bent > 4, 'лучи гнулись: ' + bent);
});

test('ветер: удар сбоку поворачивает вентилятор на четверть, а отскочивший мяч он в тупике не запирает', () => {
  const { AK, G, b } = open('tailwind'), g = G.gears.find(q => q.k.pz.vane), { k } = g, out = [0, 0];
  const was = g.base;
  knock(AK, k, 0, 40, 0, -540);
  assert.equal(g.base, was, 'в середину — не поворачивается');
  knock(AK, k, 30, 26, 0, -540, false);
  assert.equal(g.base, was, 'случайный удар — тоже');
  knock(AK, k, 30, 26, 0, -540);
  assert.ok(Math.abs(g.base - was + Math.PI / 2) < 1e-9, 'снизу в правый край — против часовой');
  knock(AK, k, -30, 26, 0, -540);
  assert.ok(Math.abs(g.base - was) < 1e-9, 'в левый — обратно');
  while (Math.cos(g.base) > -0.9) knock(AK, k, 30, 26, 0, -540);
  frames(G, 1, park(b));
  assert.ok(AK.Fan.at(G, 220, 350, out) && out[0] < -1000, 'дует влево');
  assert.ok(!AK.Fan.at(G, 500, 350, out), 'справа тихо');
  Object.assign(b, { x: 60, y: 324, vx: 500, vy: 60, precise: false });
  frames(G, 0.6, () => b.x > 200);
  assert.ok(b.x > 200, 'вылетел против ветра: ' + Math.round(b.x));
});

test('сейф: удар в торец сдвигает засов на клетку, в крайнем он упирается; случайный удар ничего не меняет', () => {
  const { AK, G, b } = open('safe'), S = G.puzzle.shove, B = S.bolts[0];
  B.link = null;
  const cap = d => G.bricks.find(k => k.pz?.bolt === 0 && k.pz.cap === d), row = G.bricks.filter(k => k.pz?.bolt === 0), x = row.map(k => k.x), from = B.pos;
  const hit = (d, precise) => { knock(AK, cap(d), 0, 20, -d * 300, -450, precise); frames(G, 0.4, park(b)); return B.pos; };
  assert.equal(hit(1, false), from, 'неприцельный удар не считается');
  while (B.pos < 1) hit(1);
  assert.equal(hit(1), 1, 'дальше некуда');
  row.forEach((k, i) => assert.ok(Math.abs(k.x - x[i] - (1 - from) * B.pitch) < 0.01, 'весь ряд приехал вместе'));
  assert.equal(hit(-1), 0);
  assert.equal(hit(-1), -1);
  row.forEach((k, i) => assert.ok(Math.abs(k.x - x[i] + (1 + from) * B.pitch) < 0.01, 'и обратно'));
});

test('сейф: связанный засов едет следом — в ту же сторону или навстречу, пока есть куда', () => {
  const { AK, G, b } = open('safe'), S = G.puzzle.shove, cap = G.bricks.find(k => k.pz?.bolt === 0 && k.pz.cap === 1);
  for (const way of [1, -1]) {
    for (const i of [0, 1, 2]) { S.bolts[i].link = null; S.bolts[i].pos = 0; }
    S.bolts[0].link = { 1: way };
    knock(AK, cap, 0, 20, -300, -450); frames(G, 0.4, park(b));
    assert.deepEqual([0, 1, 2].map(i => S.bolts[i].pos), [1, way, 0]);
  }
});

test('литейная: удар снизу наклоняет жёлоб, и крен решает, какая форма наполнится; мяч сквозь решётку не пройдёт', () => {
  const near = (G, x, y) => G.bricks.find(k => k.kind === 'chute' && Math.hypot(k.x - x, k.y - y) < 40);
  for (const [top, low, i] of [[-1, -1, 0], [-1, 1, 1], [1, -1, 2], [1, 1, 3]]) {
    const { AK, G, b, hearts } = open('foundry', 5, 77, 3); // с четвёртой победы форм всегда четыре
    hearts.sort((p, q) => p.x - q.x);
    assert.equal(hearts.length, 4);
    // куда наклонить: −1 — лава уйдёт влево. Удар снизу под правый конец поднимает его — и жёлоб льёт влево
    const lean = (k, way) => { const left = Math.sin(k.ang) < 0; if (left !== (way < 0)) knock(AK, k, -way * 40, 24, 0, -540); assert.equal(Math.sin(k.ang) < 0, way < 0, 'наклонился'); };
    for (const h of hearts) h.hp = h.maxHp = 1;
    G.gears[0].pour = 0; G.state = 'play';
    lean(near(G, 360, 200), top); lean(near(G, top < 0 ? 203 : 517, 300), low);
    assert.ok(frames(G, 14, () => { park(b)(); return hearts.some(k => !k.alive); }), 'печь льёт сама');
    assert.deepEqual(Array.from(hearts, k => k.alive), [0, 1, 2, 3].map(j => j !== i), `крен ${top}, ${low}`);
    assert.ok(G.isFixed(G.bricks.find(k => k.kind === 'grate')));
  }
});

test('типография: стена возвращается, но не на мяч; сломан принтер — рассыпается всё, что он напечатал', () => {
  const { AK, G, b } = open('printers'), [g, other] = G.gears;
  const o = g.sheet[2], k = o.k;
  G.destroyBrick(k, 0, 0, 400, false, 5, { x: k.x, y: k.y });
  frames(G, g.redo - 0.5, park(b));
  assert.ok(!k.alive || k.ghost, 'ещё свободно');
  frames(G, 1.2, () => { Object.assign(b, { x: k.x, y: k.y, vx: 0, vy: 0 }); });
  assert.ok(k.ghost, 'мяч на месте стены — ждёт');
  frames(G, 0.4, park(b));
  assert.ok(k.alive && !k.ghost, 'снова цела');
  G.destroyBrick(g.k, 0, 0, 400, false, 5, { x: g.x, y: g.y });
  frames(G, 2.5, park(b));
  assert.ok(g.sheet.every(q => !q.k.alive), 'его стены рассыпались');
  assert.ok(other.k.alive && other.sheet.every(q => q.k.alive), 'чужие стоят');
  frames(G, 6, park(b));
  assert.ok(g.sheet.every(q => !q.k.alive), 'и больше не вернутся');
});

test('батарея: наводит игрок, снаряд прошибает пять кирпичей и садится в следующую пушку', () => {
  const { AK, G, b, hearts } = open('battery'), [low, left, right] = G.gears;
  const load = g => { for (const q of G.gears) { q.ball = null; q.cool = 0; } b.grip = null; Object.assign(b, { stuck: false, x: g.x, y: g.y + 44, vx: 0, vy: -500, precise: false }); G.state = 'play'; assert.ok(frames(G, 0.5, () => g.ball === b), 'поймала'); };
  load(low);
  const a0 = low.a;
  frames(G, 1);
  assert.equal(low.a, a0, 'сама не качается');
  assert.ok(G.focus.ready);
  // вдоль потолка: пока заслонка открыта
  load(left);
  for (const k of G.focus.motors) k.alive = false;
  const r = shoot(AK, 0, 0, () => {});
  assert.equal(r.pv.holes.length, 5, 'прицел обводит пять');
  assert.ok(r.pv.holes.every(k => k.kind === 'heart'));
  assert.ok(r.pv.target === right.k, 'а за ними — пушку: ' + r.pv.target?.kind);
  assert.ok(frames(G, 2, () => right.ball === b), 'долетел');
  assert.equal(hearts.filter(k => k.alive).length, 1);
});

test('пинбол: луч после бампера верен, щит держит незаряженный мяч и падает от заряженного', () => {
  const { AK, G, b } = open('pinball'), g = G.gears[2];
  const r = shoot(AK, 0, Math.atan2(g.y - 470, g.x - 330) / DEG, q => { Object.assign(q, { stuck: false, x: 330, y: 470, vx: 0, vy: -500 }); G.state = 'play'; });
  assert.equal(r.pv.volt, 1);
  assert.ok(r.pv.joints.length >= 2, 'в луче есть отскок');
  assert.ok(r.near < 8, `мимо на ${r.near.toFixed(1)} px`);
  const h = G.bricks.find(k => k.pz?.shield === 2), api = AK.Gear.api;
  assert.ok(AK.Puzzle.shield(G, h, { volt: 1 }, api), 'один бампер — мало');
  assert.equal(h.pz.shield, 2);
  assert.ok(!AK.Puzzle.shield(G, h, { volt: 2 }, api), 'два — хватит');
  assert.equal(h.pz.shield, 0);
});

test('пинбол: один бампер дважды подряд не заряжает, ракетка снимает заряд, все три лампы открывают ящик', () => {
  const { AK, G, b } = open('pinball'), [p, q, s] = G.gears, door = G.bricks.find(k => k.kind === 'door');
  const bump = g => { Object.assign(b, { x: g.x, y: g.y + 60, vx: 0, vy: -500, stuck: false }); AK.Gear.hit(G, g.k, b); };
  G.state = 'play';
  bump(p); bump(p);
  assert.equal(b.volt, 1);
  bump(q); bump(p);
  assert.equal(b.volt, 3);
  assert.ok(!AK.Puzzle.doorOpen(G, door));
  bump(s);
  b.stuck = true; frames(G, 0.6); b.stuck = false; // сигналы бегут по проводам
  assert.ok(AK.Puzzle.doorOpen(G, door));
  Object.assign(b, { x: G.paddle.x, y: G.paddle.y - 40, vx: 0, vy: 500 });
  frames(G, 2, () => b.vy < 0);
  assert.equal(b.volt, 0, 'ракетка разрядила');
});

test('несколько мячей: прицел берёт тот, что ждёт в пушке, и один выстрел — один бросок', () => {
  const { AK, G, b } = open('battery'), f = G.focus, gun = G.gears.find(g => g.type === 'cannon' && g.y > 400);
  G.state = 'play';
  Object.assign(b, { x: gun.x - 60, y: gun.y, vx: 500, vy: 0, stuck: false });
  for (let i = 0; i < 60 && gun.ball !== b; i++) G.update(1 / 60);
  assert.equal(gun.ball, b, 'мяч в пушке');
  const high = { ...b, x: 360, y: 420, vx: 60, vy: -200, grip: null, trail: [], stuck: false };
  G.balls.push(high);
  G.update(1 / 60);
  assert.ok(AK.Focus.begin(G, 1) && f.aim.b === b, 'целимся из пушки, хотя другой мяч выше');
  AK.Focus.steer(f.aim, -Math.PI / 2);
  AK.Focus.release(G);
  assert.ok(!gun.ball && !b.grip, 'выстрелила');
  for (let i = 0; i < 6; i++) G.update(1 / 60);
  assert.equal(AK.Focus.begin(G, 1), false, 'заряд потрачен: второй мяч на лету не свернуть');
});
