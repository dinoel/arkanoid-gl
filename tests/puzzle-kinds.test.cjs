'use strict';
// node --test tests/puzzle-kinds.test.cjs — механизмы головоломок 5–12: зеркала, цепочки зарядов, поезд, колокола,
// созвездие, лампы на время, двухцветные двери. Детали берутся прямо с уровней кампании.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const ID = { mirrors: 4, fuse: 5, express: 6, bells: 7, wormholes: 8, tides: 9, dipper: 10, kraken: 11 };
function level(id, seed = 3) {
  const AK = game(seed), { G } = AK;
  G.newGame(seed, false, AK.Puzzle.levelOf(ID[id]), 'puzzle');
  assert.equal(G.focus.id, id);
  G.input.x = 360;
  frames(G, 0.5);
  return { AK, G, f: G.focus, pz: G.puzzle };
}
const sounds = [], api = { sfx: (...a) => sounds.push(a), pan: () => 0, sparks() {} };
const lamp = (G, i) => G.bricks.find(k => k.pz && (k.pz.bell === i || k.pz.sky === i));
const aimed = { precise: true };

test('луч и мяч идут одним путём на всех новых уровнях: сквозь зеркала, порталы и мимо всего, что движется', () => {
  let struck = 0, blind = 0;
  for (const id in ID) {
    let long = 0;
    for (let j = 0; j < 30; j++) {
      const { AK, G, f, pz } = level(id);
      if (j % 3) for (const p of pz.portals) p.dark = false; // разведанные норы: луч идёт насквозь
      G.input.x = 60 + 600 * ((j * 0.382) % 1);
      frames(G, 1 + j * 0.13);
      AK.Focus.begin(G, 1);
      AK.Focus.steer(f.aim, -Math.PI / 2 + 1.15 * Math.sin(j * 2.4));
      const near = pz.portals.filter(p => p.y > 300);
      if (id === 'wormholes' && j % 2) AK.Focus.point(f.aim, near[j % near.length].x, near[j % near.length].y);
      const { aim } = f, b = G.balls[0];
      const d = AK.Focus.trace(G, b, aim.angle, aim), k = aim.target, legs = aim.path.length / 4;
      const [x0, y0, x, y] = aim.path.slice(-4), len = Math.hypot(x - x0, y - y0) || 1, speed = G.targetSpeed();
      if (legs > 1) long++;
      AK.Focus.release(G);
      if (k?.dark) { // куда ведёт нора, луч не знает: он обещает только вход
        const { pair } = k;
        assert.ok(frames(G, 4, () => !k.dark), `${id} ${j}: мяч влетел в нору`);
        assert.ok(pz.portals.every(p => p.pair !== pair || !p.dark), 'второй её конец теперь тоже виден');
        blind++;
        continue;
      }
      const t0 = G.levelTime; // часы игры: перед взрывом она замедляется
      assert.ok(frames(G, 8, () => !b.precise || G.state !== 'play'), `${id} ${j}: бросок закончился`);
      const t = G.levelTime - t0;
      if (y > 880) continue; // луч ушёл вниз, к ракетке
      // вбок от луча — почти ноль; вдоль — до кадра полёта, а при касании вскользь бывает и пара
      const side = Math.abs((b.x - x) * (y - y0) - (b.y - y) * (x - x0)) / len;
      assert.ok(side < 8 && Math.hypot(b.x - x, b.y - y) < 40, `${id} ${j}: ждали у (${x | 0}, ${y | 0}), мяч у (${b.x | 0}, ${b.y | 0}), участков ${legs}`);
      assert.ok(Math.abs(t - d / speed) < 0.08, `${id} ${j}: время полёта ${t} против ${d / speed}`);
      if (k && !G.isFixed(k)) { struck++; assert.ok(!k.alive || k.hp < k.maxHp || k.reborn, `${id} ${j}: цель задета`); }
    }
    if (id === 'mirrors' || id === 'kraken' || id === 'express' || id === 'wormholes') assert.ok(long > 1, `${id}: лучи с продолжением были`);
  }
  assert.ok(struck > 10, 'до целей долетело ' + struck);
  assert.ok(blind > 2, 'влетел в неизвестные норы: ' + blind);
});

test('зеркало отражает ровно: угол падения равен углу отражения; повернулось — но только когда мяч от него отлетел', () => {
  const { G } = level('mirrors');
  const m = G.bricks.filter(k => k.kind === 'mirror').sort((a, b) => b.y - a.y || a.x - b.x)[1], b = G.balls[0], was = m.ang;
  const shot = precise => {
    Object.assign(b, { stuck: false, x: m.x, y: m.y + 80, vx: 0, vy: -540, w: 0, precise, legs: 0 });
    G.state = 'play';
    assert.ok(frames(G, 1, () => { if (Math.abs(b.vx) < 1) assert.equal(m.ang, was2, 'пока мяч рядом, стоит'); return Math.abs(b.vx) > 1; }));
    return Math.sign(b.vx);
  };
  let was2 = was;
  const dir = shot(true);
  assert.ok(Math.abs(b.vy) < 1 && Math.abs(Math.abs(b.vx) - 540) < 2, `после зеркала под 45°: ${b.vx}, ${b.vy}`);
  assert.ok(b.precise, 'бросок остаётся прицельным');
  assert.ok(frames(G, 0.4, () => m.ang !== was), 'повернулось');
  assert.ok(Math.hypot(b.x - m.x, b.y - m.y) > m.rad + b.r, 'мяча рядом уже не было');
  assert.ok(Math.abs(Math.abs(m.ang - was) - Math.PI / 2) < 1e-9, 'на другую диагональ');
  assert.notEqual(m.pz.shown, m.ang, 'на вид поворачивается плавно');
  Object.assign(b, { x: 40, y: 860, vx: 0, vy: -1 }); frames(G, 0.4);
  assert.equal(m.pz.shown, m.ang, 'поворот закончился');
  was2 = m.ang;
  assert.equal(shot(false), -dir, 'теперь в другую сторону');
  frames(G, 0.3);
  assert.equal(m.ang, was2, 'от случайного отскока зеркало не поворачивается');
});

test('цепочка: что прицел обещает снести, то и взрывается; заряды возвращаются без новых очков', () => {
  let hearts = 0;
  for (let j = 0; j < 40; j++) {
    const { AK, G, f } = level('fuse');
    G.input.x = 80 + 560 * ((j * 0.382) % 1);
    frames(G, 1 + 0.21 * j);
    AK.Focus.begin(G, 1);
    AK.Focus.steer(f.aim, -Math.PI / 2 + 0.7 * Math.sin(j * 1.7));
    AK.Focus.trace(G, G.balls[0], f.aim.angle, f.aim);
    const chain = f.aim.chain?.map(c => c.k);
    if (!chain) continue;
    AK.Focus.release(G);
    const targets = [...f.hearts, f.gem], was = targets.filter(k => k.alive);
    assert.ok(frames(G, 3, () => !G.balls[0].precise));
    frames(G, 2);
    for (const k of was) if (chain.includes(k)) { hearts++; assert.ok(!k.alive, `${j}: обещанная цель разбита`); }
    const boom = chain.find(k => k.pz?.regrow);
    if (boom) {
      assert.ok(frames(G, 8, () => boom.alive && boom.reborn), `${j}: заряд вернулся`);
      const score = G.score, combo = G.combo;
      G.destroyBrick(boom, 0, 0, 1, true);
      assert.equal(G.score, score, 'второй раз очков нет: комбо ' + combo);
    }
  }
  assert.ok(hearts > 2, 'цепочки до сердец были: ' + hearts);
});

test('поезд: вагоны держат расстояние и скорость; удар по ходу подгоняет весь состав, навстречу — тормозит, потом машинист берёт своё', () => {
  const { AK, G } = level('express');
  const cars = G.bricks.filter(k => k.pz?.wagon), at = () => cars.map(k => [k.x, k.y]);
  let far = 0;
  for (let i = 0; i < 600; i++) {
    const was = at();
    G.update(1 / 60);
    cars.forEach((k, j) => {
      const v = Math.hypot(k.x - was[j][0], k.y - was[j][1]) * 60;
      assert.ok(v > 75 && v < 100, 'едет ровно, без скачков: ' + v);
      if (j) { const d = Math.hypot(k.x - cars[j - 1].x, k.y - cars[j - 1].y); far = Math.max(far, d); assert.ok(d > 56 && d < 63, 'сцепка ' + d); }
    });
  }
  const pace = () => { const was = at(); G.update(1 / 60); return cars.map((k, j) => Math.hypot(k.x - was[j][0], k.y - was[j][1]) * 60); };
  const o = {}, k = cars[2], knock = way => {
    AK.P.pose(k.motion, k.bx, k.by, k.bang, k.pz.mt, o);
    AK.Shove.hit(G, k, { x: k.x, y: k.y, ix: o.vx * way, iy: o.vy * way, precise: true }, api);
  };
  const calm = pace()[0];
  knock(1);
  assert.ok(pace().every(v => v > calm * 1.8), 'быстрее поехали все');
  frames(G, 8);
  assert.ok(Math.abs(pace()[0] - calm) < 4, 'и снова обычным ходом');
  knock(-1);
  const x = [k.x, k.y];
  assert.ok(frames(G, 2, () => pace()[0] < 12), 'встал');
  assert.ok(Math.hypot(k.x - x[0], k.y - x[1]) < 60);
  frames(G, 8);
  assert.ok(Math.abs(pace()[0] - calm) < 4, 'поехал дальше');
});

test('колокола: случайный удар не считается, ошибка сбивает мелодию, верный порядок открывает звонницу', () => {
  const { AK, G, f, pz } = level('bells');
  const ring = (i, b = aimed) => { AK.Puzzle.hit(G, lamp(G, i), api, b); return pz.code.step; };
  const [first, ...rest] = pz.code.order, door = f.door;
  assert.equal(ring(first, { precise: false }), 0, 'отскок');
  f.ready = false;
  assert.equal(ring(first), 1);
  assert.ok(f.ready, 'верная нота возвращает заряд');
  f.ready = false;
  assert.equal(ring(first), 1, 'не та нота, но с неё мелодия и начинается');
  assert.ok(!f.ready, 'за ошибку заряда нет');
  assert.equal(ring([0, 1, 2, 3].find(i => i !== first && i !== rest[0])), 0, 'сбилась');
  assert.equal(AK.Focus.objective(G), 'bells');
  for (const i of pz.code.order) {
    assert.ok(!door.ghost);
    assert.ok(AK.Puzzle.wanted(G, lamp(G, i)));
    ring(i);
  }
  assert.ok(pz.code.done);
  assert.ok(sounds.some(([name, tune]) => name === 'tune' && tune === 'jingle'), 'в награду — песенка');
  frames(G, 0.5);
  assert.ok(door.ghost, 'звонница открыта');
  assert.equal(AK.Focus.objective(G), 'hearts');
  ring(first); frames(G, 4);
  assert.ok(door.ghost, 'и больше не закрывается');
});

test('созвездие: удар переключает звезду с соседями, все семь открывают дверь; решение одно — четыре удара', () => {
  const { AK, G, f, pz } = level('dipper');
  const L = pz.code.lamps, lit = () => L.filter(k => k.pz.lit).length, start = L.map(k => k.pz.lit);
  assert.equal(L.length, 7);
  assert.equal(pz.code.step, lit());
  for (const k of L) for (const j of k.pz.links) assert.ok(lamp(G, j).pz.links.includes(k.pz.sky), 'связи взаимны');
  AK.Puzzle.hit(G, L[0], api, aimed); AK.Puzzle.hit(G, L[0], api, aimed);
  assert.deepEqual(L.map(k => k.pz.lit), start, 'два удара в одну звезду ничего не меняют');
  const ways = [];
  for (let m = 0; m < 128; m++) {
    const s = [...start];
    L.forEach((k, i) => { if (m >> i & 1) for (const j of [k.pz.sky, ...k.pz.links]) s[j] = !s[j]; });
    if (s.every(Boolean)) ways.push(L.filter((k, i) => m >> i & 1));
  }
  assert.equal(ways.length, 1);
  assert.equal(ways[0].length, 4);
  for (const k of ways[0]) { assert.ok(!f.door.ghost); AK.Puzzle.hit(G, k, api, aimed); }
  assert.equal(lit(), 7);
  frames(G, 0.5);
  assert.ok(f.door.ghost);
});

test('кракен: пасть открыта, пока горят оба глаза; удар заводит таймер заново', () => {
  const { AK, G, f, pz } = level('kraken');
  const eyes = ['a', 'b'].map(g => G.bricks.find(k => k.pz?.fires === g)), hold = eyes[0].pz.hold;
  const hit = k => { frames(G, 0.4); AK.Puzzle.hit(G, k, api, aimed); };
  hit(eyes[0]); frames(G, 0.1);
  assert.ok(!f.gate.ghost, 'один глаз — мало');
  assert.equal(AK.Focus.objective(G), 'lamps');
  assert.equal(AK.Focus.progress(G, 'lamps'), '1/2');
  hit(eyes[1]); frames(G, 0.5);
  assert.ok(f.gate.ghost, 'пасть открылась');
  assert.equal(AK.Focus.objective(G), 'hearts');
  G.balls[0].stuck = false; G.state = 'play'; // дальше — обычный ход времени
  const calm = secs => frames(G, secs, () => { Object.assign(G.balls[0], { x: 40, y: 700, vx: 0, vy: 1 }); });
  calm(hold / 2);
  hit(eyes[0]);
  assert.ok(pz.timers.a > hold - 0.1 && pz.timers.b < hold * 0.6, 'первый глаз заведён заново');
  assert.ok(f.gate.ghost, 'удар по горящему глазу его не гасит');
  calm(hold * 0.6);
  assert.ok(!f.gate.ghost, 'второй погас — пасть закрылась');
  assert.ok(pz.flip.a && !pz.flip.b);
});

test('приливы: голубая и оранжевая двери всегда в разных положениях, любая лампа меняет их местами', () => {
  const { AK, G } = level('tides');
  const doors = G.bricks.filter(k => k.kind === 'door'), blue = doors.filter(k => k.pz.hue === 'a' || !k.pz.open), orange = doors.filter(k => k.pz.open);
  assert.ok(blue.length > 2 && orange.length > 2);
  let high = false;
  for (const k of G.bricks.filter(k => k.pz?.duo)) {
    assert.ok(blue.every(d => d.ghost === high) && orange.every(d => d.ghost !== high));
    AK.Puzzle.hit(G, k, api, aimed); high = !high;
    frames(G, 0.6);
  }
});

test('тупик: через 6 секунд без ударов заряд возвращается сам, через 24 открываются двери', () => {
  const { G, f } = level('tides');
  const b = G.balls[0], door = f.doors.find(k => !k.pz.open);
  G.state = 'play';
  f.ready = false;
  const wait = secs => frames(G, secs, () => { Object.assign(b, { stuck: false, x: 360, y: 700, vx: 0, vy: 1 }); });
  wait(5.5);
  assert.ok(!f.ready);
  wait(1);
  assert.ok(f.ready);
  assert.ok(!door.ghost);
  wait(18.5);
  assert.ok(door.ghost);
});
