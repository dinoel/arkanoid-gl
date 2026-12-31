'use strict';
// node --test tests/escort.test.cjs — свита боссов (escort.js): кирпичи, которыми достаётся самому боссу.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames, park, BOSSES } = require('./headless.cjs');

// Бой с боссом kind, первая свита уже на местах; мяч спрятан за полем зрения боя — внизу у стенки
function duel(kind, { level = 4, seed = 5, big = true } = {}) {
  const AK = game(seed, { water: true }), G = AK.G;
  G.big = big; AK.Boss.only = kind; AK.Events.only = 'none';
  G.newGame(seed, false, level, 'classic');
  G.plan = null; G.maybeDrop = () => {};
  const bs = G.boss, hide = () => { G.dry = 0; G.lives = 5; for (const b of G.balls) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1, idle: 0 }); };
  const run = (secs, each) => frames(G, secs, () => { hide(); return each && each(); });
  G.state = 'play';
  assert.ok(run(9, () => G.escort.list.length && G.escort.list.every(k => k.esc.here)), kind + ': свита собралась');
  return { AK, G, bs, e: G.escort, c: bs.core, run };
}
const smash = (G, k) => G.damageBrick(k, 1, k.x, k.y, 0, -500, 0.2, 0, 1, null);
const solid = k => k.alive && !k.ghost;
const life = bs => bs.frac();
// Удильщик не даёт сбить первый щит, пока не покажет все три приёма (hunt.js)
const shown = ({ bs, run }) => assert.ok(!bs.unshown?.() || run(50, () => !bs.unshown() && !bs.lure().kind), 'показал всё');
// Щит сбит, и оглушение прошло: сердце открыто
function open(d) {
  const { G, bs, c, e, run } = d;
  shown(d); e.seen = 9;
  while (e.shield.on) G.damageBrick(c, 1, c.x, c.y, 0, -500, 0.2, 0, 1, null);
  run(6, () => !bs.daze);
}

test('свита есть у боссов «Классики» и кораблей (mine.test.cjs): в меню, на обычных уровнях и на корабле до рубки её нет', () => {
  for (const [mode, level, demo] of [['classic', 4, true], ['classic', 5, false], ['mine', 1, false], ['puzzle', 3, false]]) {
    const G = game(3).G;
    G.newGame(3, demo, level, mode);
    assert.ok(!G.escort, `${mode} ${level}`);
  }
});

test('пока свита не пришла, бой идёт как обычно: пике, выстрелы, взгляд, качение, удары в сердце', () => {
  for (const kind of BOSSES) {
    const AK = game(5, { water: true }), G = AK.G;
    AK.Boss.only = kind; AK.Events.only = 'none';
    G.newGame(5, false, 4, 'classic'); G.plan = null; G.state = 'play';
    const bs = G.boss, c = bs.core;
    let n = 0;
    frames(G, 25, () => {
      G.escort.wait = 99; G.dry = 0; G.lives = 5; bs.cool = Math.min(bs.cool, 0.5);
      for (const b of G.balls) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 });
      if (++n % 300 === 0 && c.hp > 2 && !c.ghost) G.damageBrick(c, 1, c.x, c.y, 0, -500, 0.2, 0, 1, null);
      assert.ok(Number.isFinite(c.x + c.y), kind);
    });
    assert.equal(G.escort.wave, 0, kind);
  }
});

test('у каждого босса своя свита: на поле, не в боссе, в счёт уровня входит, части босса — отдельно', () => {
  for (const kind of BOSSES) for (const big of [true, false]) {
    const { G, bs, e, run } = duel(kind, { big });
    assert.ok(e.list.length >= 4 && e.list.length <= 12, `${kind}: ${e.list.length}`);
    assert.ok(e.list.every(k => G.bricks.includes(k) && !bs.parts.includes(k) && k.maxHp === 1), kind + ': с одного удара и не из тела босса');
    let n = 0, over = 0;
    run(12, () => {
      for (const k of e.list) {
        if (!solid(k)) continue;
        assert.ok(Number.isFinite(k.x + k.y + k.ang), kind);
        assert.ok(k.x > 0 && k.x < 720 && k.y > 60 && k.y < 930, `${kind}: ${k.x.toFixed(0)}, ${k.y.toFixed(0)}`);
        n++;
        if (bs.bait !== k && bs.parts.some(q => solid(q) && Math.hypot(q.x - k.x, q.y - k.y) < (q.rad + k.rad) * 0.5)) over++;
      }
    });
    assert.ok(over < n * 0.05, `${kind}: в боссе ${over} из ${n}`);
  }
});

test('уровень не кончается, пока жив босс, а с ним рассыпается и свита', () => {
  for (const kind of BOSSES) {
    const { G, bs, e, c, run } = duel(kind);
    if (kind === 'phoenix') bs.cheat = () => false; // без яйца
    G.destroyBrick(c, 0, 0, 300);
    run(6, () => G.state === 'clear');
    assert.ok(bs.dying && !G.bricks.some(k => k.alive && k.esc), kind + ': кирпичей свиты не осталось');
    assert.equal(e.list.length, 0, kind);
    assert.equal(G.state, 'clear', kind + ': уровень пройден');
  }
});

test('вся свита разбита — щит лопнул, босс оглушён: почти не движется и не стреляет; потом приходит новая', () => {
  for (const kind of ['serpent', 'galleon', 'jelly', 'manta', 'colossus', 'nautilus', 'gorgon', 'angler', 'sun']) {
    const d = duel(kind), { G, bs, e, run } = d, before = e.wave;
    shown(d);
    for (const k of [...e.list]) if (k.alive) { k.kind = 'normal'; G.destroyBrick(k, 0, 0, 300); }
    assert.ok(run(4, () => bs.daze > 1.2), kind + ': оглушён');
    assert.ok(!e.shield.on, kind + ': щит лопнул');
    run(0.5);
    const { x, y } = bs.core, n = G.shots.length;
    run(0.6);
    assert.ok(Math.hypot(bs.core.x - x, bs.core.y - y) < 45, `${kind}: ушёл на ${Math.hypot(bs.core.x - x, bs.core.y - y).toFixed(0)}`);
    assert.ok(G.shots.length <= n, kind + ': не стреляет');
    assert.ok(run(20, () => e.wave > before), kind + ': пришла новая');
  }
});

test('оглушённый в пике всплывает наверх, а не висит над ракеткой', () => {
  const { G, bs, e, run } = duel('manta');
  bs.diveIn = 0;
  assert.ok(run(3, () => bs.dive > 0.8), 'внизу');
  for (const k of [...e.list]) if (k.alive) G.destroyBrick(k, 0, 0, 300);
  assert.ok(run(2.5, () => bs.dive < 0.1) && bs.daze > 0, 'поднялся, ещё оглушён');
});

test('приёмы свиты сами босса не добивают: последняя единица — только ударом в сердце', () => {
  for (const kind of BOSSES) {
    const { AK, G, bs, c, run } = duel(kind);
    for (let i = 0; i < 60; i++) { AK.Escort.wound(G, 3, c.x, c.y); run(0.05); }
    assert.ok(c.alive && !bs.dying && c.hp >= 1, kind);
    G.explode(c.x, c.y); G.explode(c.x + 10, c.y); G.explode(c.x, c.y - 10); run(0.1);
    assert.ok(c.alive && !bs.dying, kind + ': и взрывы тоже');
  }
});

test('змей глотает кирпич и отращивает звено, а от взрывного ему худо', () => {
  const { G, bs, e, c, run } = duel('serpent');
  G.destroyBrick(bs.segs[3], 0, 0, 300);
  const n = bs.segs.filter(k => k.alive).length, hp = c.hp;
  smash(G, c); smash(G, c); const left = e.shield.hp;
  for (const k of e.list) if (k.kind === 'explosive') k.kind = 'normal';
  assert.ok(run(20, () => bs.segs.filter(k => k.alive).length > n), 'отрастил');
  assert.equal(c.hp, hp);
  assert.ok(e.shield.hp > left, 'и щит окреп');
  for (const k of e.list) k.kind = 'explosive';
  assert.ok(run(25, () => bs.daze > 2), 'проглотил взрывной и оглушён');
  assert.ok(!e.shield.on, 'щита нет');
  for (const k of e.list) k.kind = 'explosive';
  e.eat = 0; run(8, () => !bs.daze);
  assert.ok(run(25, () => c.hp <= hp - 2) && c.alive, 'а без щита достаётся сердцу');
});

test('бочки галеона висят под бортом и рвутся рядом с ним', () => {
  const { G, bs, e, run } = duel('galleon');
  run(2, () => { for (const k of e.list) assert.ok(k.y > bs.core.y && Math.hypot(k.x - k.esc.at[0], k.y - k.esc.at[1]) < 160, 'на верёвке'); });
  const body = () => bs.parts.reduce((s, k) => s + (k.alive ? k.hp : 0), 0), was = body();
  for (const k of e.list.slice(1, 5)) if (k.alive) smash(G, k);
  run(2.5);
  assert.ok(body() < was, `${was} → ${body()}`);
});

test('жемчужина бьёт молнией в медузу и в соседнюю', () => {
  const { G, bs, e, run } = duel('jelly'), body = () => bs.parts.reduce((s, k) => s + (k.alive ? k.hp : 0), 0), was = body();
  smash(G, e.list.find(k => k.esc.i === 2));
  assert.ok(body() < was, 'медузе досталось');
  assert.ok(G.arcs.length >= 1, 'видна молния');
  run(1);
  assert.equal(e.list.length, 8, 'и соседняя лопнула, а дальше не пошло');
});

test('скатик пикирует на ракетку: не увернулся — оглушена, сбил его — золото', () => {
  const { G, e, run } = duel('manta');
  let k = null;
  assert.ok(run(8, () => (k = e.list.find(q => q.esc.swoop === 2))), 'пикирует');
  assert.ok(run(4, () => { G.input.x = k.x; return G.paddle.stun > 0; }), 'задел');
  assert.ok(run(12, () => (k = e.list.find(q => q.esc.swoop === 1 && q.alive))));
  const pay = G.food.length; smash(G, k);
  assert.ok(G.food.length > pay, 'золото');
});

test('три льдины — и феникс замёрз; тает сам', () => {
  const { G, bs, e, run } = duel('phoenix');
  const ice = () => e.list.find(solid);
  smash(G, ice()); smash(G, ice()); run(1);
  assert.equal(bs.daze, 0, 'двух мало');
  smash(G, ice()); run(0.8);
  assert.ok(bs.daze > 2 && e.iced, 'замёрз');
  run(1); assert.ok(bs.tone.f > 0.7, 'в инее');
  run(5); assert.ok(bs.tone.f < 0.2 && !e.iced, 'оттаял');
});

test('глыба от мяча не бьётся, а летит в колосса', () => {
  const { G, bs, e, run } = duel('colossus'), k = e.list.find(q => q.esc.i === 2), body = () => bs.parts.reduce((s, q) => s + (q.alive ? q.hp : 0), 0), was = body();
  smash(G, k);
  assert.ok(k.alive && k.esc.fly && k.uy < 0, 'летит вверх');
  assert.ok(run(3, () => !k.alive), 'долетела');
  assert.ok(body() < was, `${was} → ${body()}`);
});

test('наутилус, задетый в глаз, катится по кеглям', () => {
  const { G, bs, e, c, run } = duel('nautilus'), n = e.list.length;
  smash(G, c);
  assert.ok(run(3, () => bs.rolls()), 'покатился');
  run(6);
  assert.ok(e.list.length < n, `${n} → ${e.list.length}`);
  assert.ok(e.list.length === 0 || e.list.every(k => k.alive));
});

test('взгляд Горгоны, упёршись в зеркало, каменит её саму, а ракетку за ним — нет', () => {
  const { G, bs, e, run } = duel('gorgon');
  let stone = false, hid = false;
  run(40, () => {
    // встать в тень зеркала: на луч из глаза через него — у того, за которым ближе к середине поля
    const s = bs.eyes()[0] || bs.core, to = e.list.filter(solid).map(k => s.x + ((k.x - s.x) * (G.paddle.y - s.y)) / (k.y - s.y)).sort((a, b) => Math.abs(a - 360) - Math.abs(b - 360));
    if (to.length) G.input.x = to[0];
    if (bs.gazeT > 0 && bs.block({ x: bs.core.x, y: bs.core.y })) hid = true;
    stone = stone || !!e.stone;
    return stone;
  });
  assert.ok(stone, 'окаменела сама' + (hid ? '' : ' (зеркало ни разу не закрыло)'));
  assert.ok(bs.daze > 3);
});

test('разбитый фонарик разгоняет темноту и сбивает удильщику прицел', () => {
  const { G, bs, e, run } = duel('angler');
  run(3); assert.ok(bs.dark > 0.6, 'темно: ' + bs.dark.toFixed(2));
  smash(G, e.list.find(solid)); run(1.2);
  assert.ok(bs.dark < 0.25, 'светло: ' + bs.dark.toFixed(2));
  run(8); assert.ok(bs.dark > 0.6, 'снова темно');
});

test('зажжённое созвездие бьёт по солнцу', () => {
  const d = duel('sun'), { G, e, run } = d;
  assert.ok(e.stars.length >= 6 && e.links.every(([a, b]) => e.stars[a] && e.stars[b]));
  while (e.list.some(k => k.alive)) smash(G, e.list.find(k => k.alive));
  run(0.5); assert.ok(e.shield.on, 'сперва разгорается');
  run(1); assert.ok(!e.shield.on, 'щит — вдребезги');
});

test('«Добивай!» — босс открыт, и каждый кирпич свиты снова сбивает его с толку', () => {
  const d = duel('jelly'), { G, bs, e, c, run } = d;
  for (let i = 1; i < 3; i++) { open(d); c.hp = bs.coreHp = bs.least; assert.ok(run(12, () => e.act === i + 1 && e.list.length && e.list.every(k => k.esc.here))); }
  const hp = c.hp; c.hp = bs.coreHp = 2; run(3);
  assert.ok(!bs.called, 'под щитом ещё рано');
  c.hp = bs.coreHp = hp; run(3); open(d); assert.ok(!bs.called);
  c.hp = bs.coreHp = 2;
  assert.ok(run(4, () => bs.called));
  run(0.1); assert.ok(bs.daze > 1, 'открыт');
  assert.ok(run(6, () => !bs.daze));
  assert.ok(run(12, () => e.list.some(solid)));
  smash(G, e.list.find(solid)); run(0.05);
  assert.ok(bs.daze > 1);
});

// ---------- Акты и щит ----------
test('бой — в три акта: через акт не перескочить, даже если бить в сердце без остановки', () => {
  for (const kind of BOSSES) {
    const d = duel(kind), { G, bs, c, e, run } = d, acts = [];
    let n = 0, last = 0;
    const shown = [0, 0, 0], own = [0, 0, 0]; // сколько кадров свита видна под щитом; сработал ли против босса его же приём
    assert.ok(run(150, () => {
      if (e.act !== last) { last = e.act; acts.push(last); assert.ok(e.shield.on, kind + ': акт начинается под щитом'); own[last] = e.tricks; }
      if (e.shield.on && e.list.some(solid)) shown[e.act - 1]++;
      if (e.tricks > (own[e.act] || 0)) shown[e.act - 1] = Infinity;
      if (bs.dying) return true;
      const was = bs.frac(), on = e.shield.on, egg = bs.void;
      if (++n % 12 === 0 && solid(c)) {
        G.damageBrick(c, 2, c.x, c.y, 0, -500, 0.2, 0, 1, null);
        if (on && !egg) assert.ok(Math.abs(bs.frac() - was) < 1e-9, kind + ': под щитом жизнь не убывает');
        if (e.act < 3 && !egg && kind !== 'phoenix') assert.ok(c.alive && bs.frac() >= bs.marks[e.act - 1] - 1e-6, `${kind}: акт ${e.act}, жизнь ${bs.frac()}`);
      }
    }), `${kind}: побеждён, а не застрял на акте ${e.act} (жизнь ${bs.frac().toFixed(2)})`);
    assert.deepEqual(acts, [1, 2, 3].slice(0, acts.length), kind);
    assert.equal(acts.length, 3, `${kind}: ${acts}`); // и феникс: из разбитого яйца он вылупится раньше срока
    for (let i = 0; i < acts.length; i++) assert.ok(shown[i] > 240, `${kind}: в акте ${i + 1} свиту под щитом видно ${(shown[i] / 60).toFixed(1)} с`);
  }
});

test('у самых крепких боссов акты тоже сменяются: жизнь не обязана делиться на три', () => {
  for (const kind of BOSSES) for (const level of [44, 84, 160]) {
    const { G, bs, c, e, run } = duel(kind, { level });
    let n = 0;
    assert.ok(run(60, () => {
      e.seen = 99; e.shield.hp = Math.min(e.shield.hp, 1);
      if (++n % 4 === 0 && solid(c)) G.damageBrick(c, 2, c.x, c.y, 0, -500, 0.2, 0, 1, null);
      return bs.dying;
    }), `${kind} ${level}: застрял на акте ${e.act}, жизнь ${bs.frac().toFixed(2)}`);
  }
});

test('щит убывает от свиты и от ударов в сердце, а тело под ним бьётся как обычно', () => {
  for (const kind of BOSSES) {
    const { G, bs, c, e, run } = duel(kind), hp = c.hp, was = life(bs), s = e.shield.hp;
    assert.ok(e.shield.on && bs.ward, kind);
    G.damageBrick(c, 2, c.x, c.y, 0, -500, 0.2, 0, 1, null);
    assert.equal(e.shield.hp, s - 1, kind + ': удар в сердце');
    assert.equal(c.hp, hp, kind + ': само сердце цело');
    const k = bs.parts.find(q => solid(q) && q !== c && q.kind !== 'steel' && !q.vital && q.boss !== 'lamp');
    G.destroyBrick(k, 0, 0, 300); run(0.1);
    assert.ok(!k.alive && Math.abs(life(bs) - was) < 1e-9, `${kind}: кирпич тела выбит, жизнь ${life(bs)}`);
  }
});

test('во втором и третьем акте босс злее: чаще бьёт, и снарядов больше', () => {
  const { G, bs, e, run } = duel('serpent');
  const count = () => { G.shots.length = 0; bs.dive = 0; bs.fire(G); const n = G.shots.length; G.shots.length = 0; return n; };
  const one = count();
  for (let i = 1; i < 3; i++) { open({ G, bs, c: bs.core, e, run }); bs.core.hp = bs.coreHp = bs.least; assert.ok(run(6, () => e.act === i + 1)); assert.ok(count() > one, 'акт ' + e.act); assert.ok(bs.pace < 1); }
});

test('от рёва старая свита рассыпается сама: бочки не рвутся, наград за неё нет', () => {
  const d = duel('galleon'), { G, bs, c, e, run } = d;
  open(d);
  assert.ok(run(12, () => e.list.length && e.list.every(k => k.esc.here)));
  const parts = bs.parts.filter(k => k.alive).length, tricks = e.tricks;
  c.hp = bs.coreHp = bs.least;
  assert.ok(run(3, () => e.act === 2 && !e.leave));
  assert.ok(e.shield.on && e.shield.hp === e.shield.max, 'новый щит цел');
  assert.equal(e.tricks, tricks);
  assert.ok(bs.parts.filter(k => k.alive).length >= parts, 'корабль не задет');
  assert.ok(run(5, () => e.list.length >= 4), 'пришла новая');
});
