'use strict';
// node --test tests/tower.test.cjs — «Часовая башня» (tower.js, mini.js): этажи сменяются, заводных боссов берёт только
// их секрет, продолжить можно с того же этажа, а бот (puzzle-bot.cjs) проходит всю башню и собирает все кристаллы.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');
const { play } = require('./puzzle-bot.cjs');
const I = game(1).Levels.findIndex(lv => lv.floors);

// Башня с этажа floor, игрушка уже собралась; мяч висит в стороне
function tower(floor = 0, seed = 5, gems = []) {
  const AK = game(seed, { water: false }), { G } = AK;
  AK.Tower.from = floor ? { floor, gems } : null;
  G.newGame(seed, false, AK.Puzzle.levelOf(I), 'puzzle');
  const T = G.tower;
  const hang = () => { for (const b of G.balls) Object.assign(b, { stuck: false, x: 690, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; };
  const wait = (secs, stop) => { for (let i = 0; i < secs * 60; i++) { hang(); G.update(1 / 60); if (stop?.()) return true; } return !stop; };
  assert.ok(wait(5, () => T.m.bs.born), 'игрушка собралась');
  return { AK, G, T, wait };
}

test('пять этажей, пять разных боссов, на первых четырёх — по кристаллу', () => {
  const kinds = [];
  for (let i = 0; i < 5; i++) {
    const { G, T } = tower(i);
    assert.equal(T.n, i);
    kinds.push(G.boss.kind);
    assert.equal(!!G.focus.gem?.alive, i < 4, 'кристалл на этаже ' + (i + 1));
    const xs = T.m.parts.filter(k => k.alive).flatMap(k => [k.x - k.rad, k.x + k.rad]);
    assert.ok(Math.min(...xs) > G.L - 30 && Math.max(...xs) < G.R + 30, G.boss.kind + ' помещается в поле');
  }
  assert.equal(new Set(kinds).size, 5);
});

test('корпус — жесть: сколько ни бей, заводной босс цел, пока не разгадан секрет', () => {
  for (const i of [0, 1, 2, 4]) {
    const { G, T } = tower(i), hp = T.m.core.hp, n = T.m.parts.filter(k => k.alive && k.boss !== 'planet').length;
    for (let j = 0; j < 14; j++) {
      const k = T.m.parts.filter(q => q.alive && q.boss !== 'planet' && !q.ghost)[j * 3 % 9], b = G.balls[0];
      if (!k) continue;
      G.balls = [b]; G.state = 'play';
      Object.assign(b, { stuck: false, x: k.x, y: k.y + k.rad + 30, vx: 0, vy: -540, dead: false, skip: null });
      for (let f = 0; f < 20; f++) G.update(1 / 60);
    }
    assert.equal(T.m.core.hp, hp, G.boss.kind + ': сердце цело');
    assert.equal(T.m.parts.filter(k => k.alive && k.boss !== 'planet').length, n, G.boss.kind + ': тело цело');
  }
});

test('этаж пройден: башня опускается, мяч в это время не теряется и не подаётся, жизнь прибавляется', () => {
  const { AK, G, T } = tower(0), lives = G.lives, old = new Set(G.bricks);
  T.win(T.m.core);
  assert.equal(G.lives, lives + 1);
  assert.deepEqual({ ...AK.Tower.from, gems: Array.from(AK.Tower.from.gems) }, { floor: 1, gems: [] }, 'чекпойнт');
  G.balls.forEach(b => { b.stuck = false; b.y = 990; b.vy = 500; });
  G.input.fire = true;
  let sank = false;
  for (let i = 0; i < 60 * 8; i++) {
    G.update(1 / 60);
    if (T.phase === 'sink') { sank = true; assert.ok(G.balls.every(b => b.stuck), 'подать нельзя, пока этаж едет'); }
  }
  assert.ok(sank); assert.equal(T.n, 1); assert.equal(T.phase, 'play'); assert.equal(G.boss.kind, 'angler');
  assert.ok(G.lives > lives - 1, 'пока игрушка рушится, упущенный мяч не в счёт');
  assert.ok(G.bricks.every(k => !old.has(k)), 'от прошлого этажа ничего не осталось');
  assert.ok(G.bricks.every(k => k.mini || Math.abs(k.y - k.by) < 1), 'новый этаж встал на место');
});

test('чекпойнт: с того же этажа, кристаллы целы, но звезды за чистую игру уже нет; конец башни его стирает', () => {
  const { AK, G, T, wait } = tower(4, 5, [0, 2]);
  assert.deepEqual(Array.from(T.gems), [0, 2]);
  assert.equal(G.focus.clean, false);
  assert.deepEqual(Array.from(AK.Tower.gemsOf(G)), [2, 4]);
  T.m.api.destroy(T.m.core, true); T.win(T.m.core);
  assert.ok(wait(12, () => G.focus?.result), 'часы пробили, уровень пройден');
  assert.equal(AK.Tower.from, null);
  assert.equal(G.focus.result.stars, 1, 'без двух кристаллов и с потерей — одна звезда');
  G.newGame(3, false, AK.Puzzle.levelOf(1), 'puzzle');
  assert.equal(G.tower, null, 'в других головоломках башни нет');
});

test('прицел не врёт: мяч ударяет заводного босса там, где показано, как бы тот ни петлял', () => {
  for (let floor = 0; floor < 5; floor++) {
    const { G, AK, T, wait } = tower(floor), F = AK.Focus, b = G.balls[0], miss = [];
    let shots = 0;
    for (let n = 0; n < 16; n++) {
      wait(0.9 + 0.13 * (n % 5)); G.lives = 5;
      Object.assign(b, { x: 200 + (n * 97) % 330, y: 800, vx: 0, vy: -400, skip: null });
      // бросок по самой кромке не в счёт: там решает доля пикселя
      const see = deg => { const q = {}, d = F.trace(G, b, deg * Math.PI / 180, q); return q.target?.mini ? { deg, d, legs: q.legs, end: q.path.slice(-2), when: q.toy.t } : null; };
      const good = [];
      for (let deg = -165; deg <= -15; deg += 3) {
        const at = see(deg), near = at && [see(deg - 0.6), see(deg + 0.6)];
        if (at && near.every(q => q && Math.abs(q.d - at.d) < 12)) good.push(at);
      }
      if (!good.length) continue;
      const { deg, legs, end, when } = good[(n * 7) % good.length];
      shots++;
      G.focus.ready = true; F.begin(G, 1); F.steer(G.focus.aim, deg * Math.PI / 180); F.release(G);
      let off = Infinity, late = 0, turns = 0, { vx, vy } = b;
      for (let i = 0; i < 300 && turns <= legs; i++) {
        const { x, y } = b;
        G.update(1 / 120);
        if (Math.abs(b.vx * vy - b.vy * vx) > 0.02 * Math.hypot(b.vx, b.vy) * Math.hypot(vx, vy) || b.vx * vx + b.vy * vy < 0) { turns++; off = Math.hypot(x - end[0], y - end[1]); late = Math.abs((i + 1) / 120 - when); }
        ({ vx, vy } = b);
      }
      if (off > 10) miss.push(Math.round(off));
      else assert.ok(late < 0.05, `${T.m.bs.name}: тень босса на ${late.toFixed(2)} с не к месту`);
    }
    assert.ok(shots >= (floor === 3 ? 3 : 12), `${T.m.bs.name}: бросков ${shots}`);
    assert.ok(miss.length <= shots * 0.1, `${T.m.bs.name}: мимо ${miss.length} из ${shots}, на ${miss.join(', ')} px`);
  }
});

test('репетиция для прицела ничего не меняет в жизни босса', () => {
  for (let floor = 0; floor < 5; floor++) {
    const path = ready => {
      const { G, T, wait } = tower(floor), out = [];
      for (let i = 0; i < 24; i++) { G.focus.ready = ready; wait(0.25); for (const k of T.m.parts) out.push(k.x, k.y, k.ang); }
      return out;
    };
    const a = path(false), b = path(true);
    assert.equal(a.length, b.length);
    const far = a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
    assert.ok(far < 1e-6, `этаж ${floor + 1}: разошлись на ${far}`);
  }
});

test('прицел считает, где заводная планета будет, когда мяч долетит', () => {
  const { G, AK, T, wait } = tower(4), F = AK.Focus;
  let hits = 0, shots = 0;
  for (let j = 0; j < 12; j++) {
    wait(0.7);
    const b = G.balls[0], pv = {};
    Object.assign(b, { x: 360, y: 760, vx: 0, vy: -400 });
    let best = null, run = null;
    for (let a = -170; a <= -10; a += 0.5) {
      F.trace(G, b, a * Math.PI / 180, pv);
      const k = pv.target?.boss === 'planet' ? pv.target : null;
      if (k && run?.k === k) run.z = a; else run = k ? { k, a, z: a } : null;
      if (run && (!best || run.z - run.a > best.z - best.a)) best = { ...run };
    }
    if (!best || best.z - best.a < 1) continue;
    shots++;
    G.focus.ready = true; F.begin(G, 1); F.steer(G.focus.aim, (best.a + best.z) / 2 * Math.PI / 180); F.release(G);
    for (let i = 0; i < 90 && !T.dead.has(best.k); i++) G.update(1 / 60);
    if (T.dead.has(best.k)) hits++;
    if (T.act > 1) break;
  }
  assert.ok(shots >= 5 && hits >= shots - 1, `попал ${hits} из ${shots}`);
});

test('Горгона: от каждой лампы к её зеркалу идёт провод, и зеркало поворачивается, только когда сигнал добежал', () => {
  const { AK, G, T, wait } = tower(2);
  assert.equal(G.puzzle.wires.map(n => `${n.g} ${n.ends.map(e => e.k.kind).sort()}`).sort().join(), 'a mirror,switch,b mirror,switch');
  const [net, next] = G.puzzle.wires, lamp = net.src[0].k, to = net.ends.find(e => !e.src).k, was = to.ang;
  const far = next.ends.find(e => !e.src).k, other = far.ang, secs = AK.Wires.secs(net);
  AK.Puzzle.hit(G, lamp, { sfx() {}, pan: () => 0, sparks() {} }, { precise: true });
  assert.ok(G.puzzle.flip[net.g], 'лампа зажглась сразу');
  wait(secs * 0.8); assert.equal(to.ang, was, 'сигнал ещё в пути');
  wait(secs * 0.4); assert.ok(Math.abs(to.ang - was) > 0.5, 'зеркало повернулось');
  assert.equal(far.ang, other, 'чужое зеркало стоит');
  assert.ok(T.mirrors.includes(to));
});

// Феникс сожжён, яйцо лежит на верхней полке
function nest(seed) {
  const o = tower(3, seed), { AK, G, T } = o;
  for (let i = 0; i < 2; i++) AK.Tower.hit(G, T.m.core, null, T.m.core.x, T.m.core.y);
  assert.ok(o.wait(4, () => T.egg?.on === T.hangs[0]), 'яйцо упало на полку');
  return o;
}
// Мяч пролетает сквозь верёвку side полки n; fire — тлеет ли он, aimed — прицельный ли это бросок
function slash({ G, T, AK }, n, side, fire, aimed = true) {
  const p = AK.Ropes.target(T.hangs[n], side), b = G.balls[0];
  Object.assign(b, { stuck: false, x: p.x - 28, y: p.y + 28, vx: 400, vy: -400, w: 0, tx: undefined, ty: undefined, torch: fire ? 3 : 0, precise: aimed });
  for (let i = 0; i < 8; i++) G.update(1 / 60);
  return b;
}

test('феникс: ни одной лампы; мяч яйцо с полки не столкнёт, сколько ни бей', () => {
  const { G, T } = nest(5), [top] = T.hangs;
  assert.ok(!G.bricks.some(k => k.kind === 'switch' || k.kind === 'door'));
  for (let i = 0; i < 24 && T.egg; i++) {
    const e = T.egg, s = i % 12 < 6 ? -1 : 1, b = G.balls[0];
    Object.assign(b, { stuck: false, x: e.x + s * 60, y: e.y - 50, vx: -s * 420, vy: 380, w: 0, torch: 0 });
    for (let f = 0; f < 14; f++) G.update(1 / 60);
    if (T.egg) assert.ok(Math.abs(T.egg.x - top.x) < 80 && T.egg.y < top.y, `удар ${i}: яйцо на полке`);
    if (i === 0) assert.ok(b.torch > 0, 'мяч зажёгся о яйцо');
  }
  assert.equal(T.phase, 'play');
});

test('феникс: верёвку сожжёт только прицельный бросок горящего мяча, и огня хватает на одну', () => {
  const o = tower(3, 6), { T } = o, [top] = T.hangs, rope = top.list[1];
  slash(o, 0, 1, false); assert.ok(rope.whole && !rope.fire, 'холодный мяч верёвку только качнул');
  o.wait(0.4); slash(o, 0, 1, true, false); assert.ok(rope.whole && !rope.fire, 'случайный отскок — тоже');
  o.wait(0.4); const b = slash(o, 0, 1, true); assert.ok(rope.fire > 0, 'горит'); assert.equal(b.torch, 0, 'весь огонь ушёл в верёвку');
  assert.ok(o.wait(2, () => !rope.whole), 'порвалась');
  assert.equal([...top.list, ...T.hangs[1].list].filter(q => !q.whole || q.fire).length, 1, 'остальные целы');
});

test('феникс: полки накренились — яйцо скатилось с верхней на нижнюю и в море', () => {
  const o = nest(6), { T, wait } = o, [top, low] = T.hangs;
  slash(o, 0, 1, true);
  assert.ok(wait(4, () => T.egg.on === low), 'докатилось до нижней полки'); assert.ok(top.a > 0.3);
  wait(0.5); assert.equal(T.phase, 'play', 'и лежит на ней');
  slash(o, 1, -1, true);
  assert.ok(wait(5, () => T.phase !== 'play'), 'яйцо утонуло'); assert.ok(T.sunk && low.a < -0.3);
});

test('феникс: дорогу можно приготовить заранее, пока птица жива', () => {
  const o = tower(3, 8), { AK, G, T, wait } = o;
  slash(o, 1, -1, true); wait(0.3); slash(o, 0, 1, true); wait(2);
  for (let i = 0; i < 2; i++) AK.Tower.hit(G, T.m.core, null, T.m.core.x, T.m.core.y);
  assert.ok(wait(6, () => T.phase !== 'play') && T.sunk, 'яйцо само скатилось в море');
});

test('феникс: пережёг не ту верёвку — яйцо держит бортик; пережёг обе — полка падает в море вместе с ним', () => {
  const o = nest(7), { T, wait } = o, [top] = T.hangs;
  slash(o, 0, -1, true); wait(2.5);
  assert.ok(top.a < -0.4 && T.egg?.on === top && T.phase === 'play', 'накренилась влево, яйцо лежит');
  slash(o, 0, 1, true);
  assert.ok(wait(5, () => T.phase !== 'play'), 'утонуло'); assert.ok(T.sunk);
});

test('в заставке меню башня тоже не ломается', () => {
  const AK = game(9), { G } = AK;
  G.newGame(9, true, AK.Puzzle.levelOf(I));
  frames(G, 25);
  assert.ok(G.demo);
});

for (const seed of [1, 2, 3]) test(`бот проходит башню целиком: игра ${seed}`, t => {
  const go = n => {
    const r = play(I, n, 0.6, 330);
    t.diagnostic(JSON.stringify({ ...r, wide: undefined }));
    assert.ok(r.stars >= 1 && !r.timeout, JSON.stringify(r));
    return r.gem;
  };
  // иногда бот ненароком добивает босса раньше, чем возьмёт кристалл этажа (одна игра из пяти), — тогда играет ещё раз
  assert.ok(go(seed) || go(seed + 10), 'все четыре кристалла');
});
