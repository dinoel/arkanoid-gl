'use strict';
// node --test tests/gear-puzzle.test.cjs — машины в головоломках: ведут себя без случайностей, а луч прицела обещает
// ровно то, что потом случится, — и в ветре, и после бампера, и из пушки.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const DEG = Math.PI / 180;
function open(id, seed = 5) {
  const AK = game(seed, { water: false }), { G } = AK;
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

test('ветер: мяч летит ровно по кривому лучу', () => {
  for (const [x, a] of [[240, -63], [300, -67], [180, -90], [480, -116], [420, -111], [120, -85]]) {
    const { AK } = open('tailwind'), r = shoot(AK, x, a);
    const { path } = r.pv, straight = Math.abs(Math.atan2(r.end[1] - path[1], r.end[0] - path[0]) / DEG - a);
    assert.ok(straight > 2, `луч ${x}/${a} согнулся: ${straight.toFixed(1)}°`);
    assert.ok(r.near < 6, `мяч пришёл туда же: мимо на ${r.near.toFixed(1)} px`);
  }
});

test('ветер: лампа поворачивает вентилятор, а отскочивший мяч он в тупике не запирает', () => {
  const { AK, G, b, strike } = open('tailwind'), g = G.gears.find(q => q.k.pz.group === 'a');
  const out = [0, 0];
  assert.ok(AK.Fan.at(G, 500, 350, out) && out[0] > 1000);
  strike('a');
  frames(G, 0.5, park(b));
  assert.ok(!AK.Fan.at(G, 500, 350, out), 'справа тихо');
  assert.ok(AK.Fan.at(G, 220, 350, out) && out[0] < -1000, 'дует влево');
  Object.assign(b, { x: 60, y: 320, vx: 500, vy: 60, precise: false });
  frames(G, 0.6, () => b.x > 200);
  assert.ok(b.x > 200, 'вылетел против ветра: ' + Math.round(b.x));
  assert.equal(g.power, 1);
});

test('сейф: лампа сдвигает ряд на клетку, с третьей он отскакивает; случайный удар ничего не меняет', () => {
  const { G, b, strike } = open('safe'), g = G.gears.find(q => q.k.pz.group === 'a'), k = g.bricks[0];
  const at = [];
  for (let i = 0; i < 3; i++) { strike('a'); frames(G, 0.6, park(b)); at.push([g.n, Math.round(k.x - k.bx)]); }
  assert.deepEqual(at, [[2, 164], [0, 0], [1, 82]]);
  strike('a', false);
  assert.equal(g.n, 1, 'неприцельный удар не считается');
});

test('сейф: каждое сердце можно открыть, но не с начала', () => {
  const { G, hearts } = open('safe'), P = G.gears.filter(q => q.type === 'press');
  const clear = (n, x) => P.every((g, i) => !g.bricks.some(k => Math.abs(k.bx + g.dir * n[i] * g.pitch - x) < -k.local[0] - 2));
  for (const h of hearts) {
    assert.ok(!clear(P.map(g => g.n), h.x), 'сначала закрыто');
    let ways = 0;
    for (let m = 0; m < 27; m++) ways += clear([m % 3, (m / 3 | 0) % 3, m / 9 | 0], h.x);
    assert.ok(ways >= 1 && ways <= 6, `комбинаций к сердцу ${h.x}: ${ways}`);
  }
});

test('литейная: крен жёлобов решает, какая форма наполнится; мяч сквозь решётку не пройдёт', () => {
  for (const [a, b2, i] of [[0, 0, 0], [0, 1, 1], [1, 1, 2], [1, 0, 3]]) {
    const { G, b, strike, hearts } = open('foundry');
    hearts.sort((p, q) => p.x - q.x);
    if (a) strike('a');
    if (b2) strike('b');
    strike('c');
    frames(G, 6, park(b));
    assert.deepEqual(Array.from(hearts, k => k.alive), [0, 1, 2, 3].map(j => j !== i), `крен ${a}${b2}`);
    assert.ok(G.isFixed(G.bricks.find(k => k.kind === 'grate')));
  }
});

test('литейная: лампа печи горит — новый удар льёт ещё', () => {
  const { G, b, strike } = open('foundry'), g = G.gears[0];
  strike('c');
  frames(G, 2.2, park(b));
  assert.ok(g.pour <= 0, 'кончилась');
  assert.ok(G.puzzle.timers.c > 0, 'лампа ещё горит');
  strike('c');
  assert.ok(g.pour > 1);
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
