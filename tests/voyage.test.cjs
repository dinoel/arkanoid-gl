'use strict';
// node --test tests/voyage.test.cjs — поход: дары моря, их цены и свой путь (js/voyage.js, js/seas.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const go = (gifts, level = 6, seed = 5, route = null) => {
  const AK = game(seed, { water: false }), G = AK.G;
  AK.Voyage.load({ gifts, route, salt: 11, due: 0 });
  G.newGame(seed, false, level, 'classic');
  return { AK, G };
};

test('без даров поход прежний: моря по порядку, ничего не меняется', () => {
  const { AK, G } = go([]), { Seas, Voyage } = AK;
  for (let lv = 1; lv <= 80; lv++) assert.equal(Seas.at(lv).sea, Math.floor(((lv - 1) % 40) / 4) + 1);
  for (const f of ['slim', 'swift', 'wrath', 'luck', 'gold', 'blast', 'tide']) assert.equal(Voyage[f](G), 1, f);
  assert.equal(Voyage.heavy(G, { maxHp: 3 }), 0);
});

test('море предлагает три разных дара с ценой, одно и то же, сколько ни спрашивай; взятое больше не выпадает', () => {
  const { Voyage, Seas, Shoal } = game(3);
  Voyage.fresh(false);
  assert.equal(Voyage.due, 0, 'в первом походе дары — только за босса');
  for (let boss = 4; boss <= 60; boss += 4) {
    Voyage.passed(boss - 1); assert.equal(Voyage.due, 0, 'не босс');
    Voyage.passed(boss); assert.equal(Voyage.due, boss + 1);
    const cards = Voyage.offer(), again = Voyage.offer();
    assert.equal(JSON.stringify(cards), JSON.stringify(again));
    assert.equal(new Set(cards.map(c => c.gift)).size, cards.length);
    assert.equal(new Set(cards.map(c => c.price)).size, cards.length, 'и цены разные');
    if (boss <= 36) assert.equal(cards.length, 3, 'босс ' + boss);
    for (const c of cards) {
      assert.ok(Voyage.GIFTS[c.gift] && Voyage.PRICES[c.price]);
      assert.ok(!Voyage.gifts.some(([g]) => g === c.gift));
      assert.ok(!Voyage.GIFTS[c.gift].no?.includes(c.price), 'цена не отменяет дар');
    }
    assert.equal(Voyage.take(cards[0] || null), !cards.length);
    assert.equal(Voyage.due, 0);
  }
  for (const p of Object.keys(Voyage.PRICES)) assert.ok(Voyage.gifts.filter(o => o[1] === p).length <= 2, p);
  // запись и обратно
  const s = JSON.parse(JSON.stringify(Voyage.data()));
  Voyage.load(null, 1); assert.equal(Voyage.gifts.length, 0);
  Voyage.load(s); assert.deepEqual(JSON.parse(JSON.stringify(Voyage.data())), s);
  Voyage.load({ gifts: [['нет', 'slim'], ['core', 'нет'], ['core', 'slim'], ['core', 'swift'], 7], route: [1, 77], salt: 'x', due: -4 });
  assert.deepEqual(JSON.parse(JSON.stringify(Voyage.gifts)), [['core', 'slim']], 'испорченная запись');
  assert.equal(Voyage.route, null);
  // поход, начатый до даров: первый — сразу, если хоть один босс позади
  Voyage.load(undefined, 9, 5); assert.equal(Voyage.due, 9);
  Voyage.load(undefined, 3, 5); assert.equal(Voyage.due, 0);
  assert.ok(Seas.at(5) && Shoal.START === 2);
});

test('свой путь: за круг все десять морей по разу, босс и пленница — моря, трудность — от места', () => {
  const { Voyage, Seas, Shoal } = game(3);
  Voyage.fresh(true); Voyage.salt = 77;
  assert.equal(Voyage.due, 1, 'сразу спрашивает, куда плыть');
  let speed = 0;
  for (let k = 0; k < 20; k++) {
    Voyage.due = k * 4 + 1;
    const cards = Voyage.offer(), left = 10 - (k % 10);
    assert.equal(cards.length, 3);
    assert.equal(new Set(cards.map(c => c.sea)).size, Math.min(3, left), 'место ' + k);
    const card = cards[k % 3]; Voyage.take(card);
    const at = Seas.at(k * 4 + 1);
    assert.equal(at.sea, card.sea); assert.equal(at.no, (k % 10) + 1); assert.equal(at.boss, Seas.LIST[card.sea - 1].boss);
    assert.ok(at.speed >= speed || at.speed === 660); speed = at.speed;
    for (const lv of [1, 2, 3]) { const o = Seas.at(k * 4 + lv); assert.ok(!o.saucer || o.mobs.size); assert.ok((o.gears || []).length + o.events.length <= 4); }
  }
  for (const lap of [0, 10]) assert.equal(new Set(Voyage.route.slice(lap, lap + 10)).size, 10);
  // кто дошёл до уровня 9 своим путём, спас рыбок двух своих морей, а не двух первых
  Voyage.load({ gifts: [], route: [5, 3, 9], salt: 7, due: 0 });
  assert.deepEqual([...Shoal.open(9)].sort(), [...Shoal.ORDER.slice(0, 2), Shoal.captive(5), Shoal.captive(3)].sort());
  assert.ok(Seas.at(13).sea !== 5, 'невыбранное море — новое');
});

test('каждый уровень своего пути собирается и играется', () => {
  for (const route of [[8, 4, 10], [9, 2, 6], [10, 7, 1]]) for (const level of [1, 2, 3, 4, 6, 9, 12]) {
    const { G } = go([], level, 5, route);
    G.input.fire = true; frames(G, 1); G.input.fire = false; frames(G, 2);
    assert.ok(G.bricks.filter(k => k.alive).length > 8, route + ' ' + level);
    assert.ok(['play', 'serve'].includes(G.state));
  }
});

test('дары действуют', () => {
  const base = go([]).G, on = (g, p = 'saucer') => go([[g, p]]);
  // молния и огонь — по счёту приёмов
  for (const [g, n, seen] of [['thunder', 6, b => b.volt === 3], ['ember', 8, b => b.heat > 0]]) {
    const { AK, G } = on(g), b = G.balls[0]; b.stuck = false;
    for (let i = 1; i < n; i++) { AK.Voyage.caught(G, b); assert.ok(!seen(b), g + ' рано'); }
    AK.Voyage.caught(G, b); assert.ok(seen(b), g);
  }
  const launch = G => { G.input.fire = true; frames(G, 1 / 60); G.input.fire = false; };
  launch(base); assert.equal(base.balls.length, 1); assert.ok(!(base.pw.sticky > 0));
  const two = on('twins').G; launch(two); assert.equal(two.balls.length, 2);
  const glue = on('sticky').G; launch(glue); assert.ok(glue.pw.sticky > 9);
  const boom = G => G.bricks.filter(k => k.kind === 'explosive').length, sum = f => [5, 6, 7, 9, 13].reduce((n, lv) => n + f(lv), 0);
  assert.ok(sum(lv => boom(go([['depths', 'saucer']], lv).G)) > sum(lv => boom(go([], lv).G)) + 4, 'взрывных больше');
  const tough = G => G.bricks.filter(k => k.maxHp - k.plus > 1).length;
  assert.ok(sum(lv => tough(go([['gold', 'hard']], lv).G)) > sum(lv => tough(go([], lv).G)) + 15, 'крепких больше');
  const gold = G => G.bricks.filter(k => k.food).length;
  assert.equal(gold(on('gold').G) > gold(base), true);
  for (const [f, id, up] of [['slim', 'slim', 0], ['swift', 'swift', 1], ['wrath', 'wrath', 0], ['luck', 'scarce', 0]]) {
    const { AK, G } = on('core', id), two2 = go([['core', id], ['gold', id]]);
    assert.equal(AK.Voyage[f](G) > 1, !!up, f); assert.equal(two2.AK.Voyage[f](two2.G) > AK.Voyage[f](G), !!up, 'дважды ' + f);
  }
  // темнота на третьем уровне моря, тарелка, лишние кирпичи
  const { AK } = go([['core', 'dark']]);
  assert.equal(AK.Seas.at(7).dark, 'glow'); assert.equal(AK.Seas.at(5).dark, null); assert.equal(AK.Seas.at(8).dark, null);
  assert.equal(go([['core', 'saucer']]).AK.Seas.at(5).saucer, true);
  assert.ok(go([['core', 'swell']]).AK.Seas.at(5).back > 0.9);
});

test('обратная волна: море возвращает последний мяч, но раз за уровень', () => {
  const { AK, G } = go([['wave', 'saucer']]);
  AK.Shoal.only = null; AK.Water.on = false;
  G.input.fire = true; frames(G, 1 / 60); G.input.fire = false;
  const drown = () => { const b = G.balls[0]; b.x = 60; b.y = 1015; b.vx = 0; b.vy = 400; G.input.x = 600; frames(G, 1 / 60); };
  const lives = G.lives;
  G.fishes = [];
  drown(); assert.equal(G.lives, lives); assert.ok(G.balls[0].vy < 0, 'летит вверх');
  assert.ok(frames(G, 3, () => G.balls[0].y < G.paddle.y - 60), 'и вылетел над ракеткой');
  drown(); frames(G, 0.2); assert.ok(G.lives < lives, 'второй раз не вернёт');
});

test('в головоломках, на кораблях и в витрине меню даров нет', () => {
  const AK = game(5), G = AK.G;
  AK.Voyage.load({ gifts: [['twins', 'slim'], ['edge', 'swift']], salt: 3, due: 0 });
  G.newGame(5, true, 3, 'classic'); assert.equal(AK.Voyage.slim(G), 1);
  G.newGame(5, false, AK.Puzzle.levelOf(1), 'puzzle'); assert.equal(AK.Voyage.swift(G), 1); assert.equal(AK.Voyage.has(G, 'twins'), false);
  G.newGame(5, false, 1, 'mine'); assert.equal(AK.Voyage.slim(G), 1);
});
