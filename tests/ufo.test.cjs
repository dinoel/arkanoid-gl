'use strict';
// node --test tests/ufo.test.cjs — летающая тарелка и монстры (ufo.js): прилёт и отлёт, щит, нырок от горящего мяча, обломки на дне,
// чем монстров сбивают и что от них мячу. Рисунок и звук проверяет browser-crew.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

function sky({ seed = 5, lv = 5, water = false, soon = true } = {}) {
  const AK = game(seed, { water }), G = AK.G;
  AK.Gear.only = []; AK.Ufo.soon = soon;
  G.newGame(seed, false, lv, 'classic');
  frames(G, 1);
  G.state = 'play';
  const b = G.balls[0];
  b.stuck = false;
  const park = () => { G.dry = 0; if (!b.free) Object.assign(b, { x: 40, y: 860, vx: 0, vy: -1, w: 0 }); };
  park();
  return { AK, G, b, park, u: G.ufo };
}
const until = (G, secs, park, f) => frames(G, secs, () => { park(); return f(); });

test('тарелка прилетает, высаживает пару монстров и улетает, а потом возвращается', () => {
  const { G, park, u } = sky();
  let most = 0, seen = new Set();
  assert.ok(until(G, 5, park, () => u.phase === 'hover'), 'прилетела');
  assert.ok(until(G, 20, park, () => { most = Math.max(most, G.mobs.length); for (const m of G.mobs) seen.add(m.type); return u.phase === 'wait'; }), 'улетела');
  assert.equal(most, 2);
  assert.equal(seen.size, most, 'все разные');
  G.mobs = [];
  assert.ok(until(G, 60, park, () => u.phase === 'hover'), 'вернулась');
});

test('тарелка появляется из искривлённого пространства там, где повиснет, и на том же месте исчезает', () => {
  const { AK, G, b, park, u } = sky();
  assert.equal(AK.Ufo.rift(G), null, 'пока её нет — пространство ровное');
  assert.ok(until(G, 6, park, () => u.phase === 'in'));
  const [x, y] = [u.x, u.y], most = { twist: 0, k: 0 };
  assert.ok(until(G, 0.55, park, () => { const f = AK.Ufo.rift(G); most.twist = Math.max(most.twist, Math.abs(f.twist)); return u.k > 0; }) === false, 'сперва одна воронка');
  assert.ok(most.twist > 3, 'закрутилось: ' + most.twist);
  // сквозь воронку мяч летит свободно: тарелки ещё нет
  b.free = true; Object.assign(b, { x, y, vx: 0, vy: 300 }); frames(G, 1 / 60); assert.ok(b.vy > 0 && Math.abs(b.x - x) < 1, 'мяч не задело');
  b.free = false;
  assert.ok(until(G, 2, park, () => u.phase === 'hover'));
  assert.deepEqual([u.x, u.y0, u.s], [x, y, u.full], 'стоит там же, в полный рост');
  assert.equal(AK.Ufo.rift(G), null, 'разгладилось');
  G.mobs = []; u.left = 0;
  assert.ok(until(G, 25, park, () => { G.mobs = []; return u.phase === 'out'; }));
  const from = [u.x, u.y];
  assert.ok(until(G, 3, park, () => u.k < 0.05), 'затянуло');
  assert.ok(Math.hypot(u.x - from[0], u.y - from[1]) < 40, 'с места не улетает');
  assert.ok(until(G, 1, park, () => u.phase === 'wait')); assert.equal(AK.Ufo.rift(G), null);
});

test('пространство закручивается, когда мяч далеко, а если он всё же рядом — почти разглаживается', () => {
  const { AK, G, b, park, u } = sky();
  u.wait = 0; u.spot = { x: 360, y: 400 };
  const near = () => { park(); Object.assign(b, { x: 360, y: 520, vx: 0, vy: -1 }); };
  near();
  assert.equal(frames(G, 2, () => { near(); return u.phase === 'in'; }), false, 'ждёт, пока мяч отойдёт');
  park(); frames(G, 0.1, park); assert.equal(u.phase, 'in', 'отошёл — появилась');
  frames(G, 0.55, park);
  const far = Math.abs(AK.Ufo.rift(G).twist);
  Object.assign(u, { t: 0.2, k: 0, pop: false }); frames(G, 0.35, near);
  assert.ok(Math.abs(AK.Ufo.rift(G).twist) < far * 0.2, 'рядом с мячом');
  // мяч так и не отходит — всё равно появится
  Object.assign(u, { phase: 'wait', wait: 0, spot: { x: 360, y: 400 }, hold: 0 });
  near();
  assert.ok(frames(G, 3, () => { near(); return u.phase === 'in'; }), 'но не вечно');
});

test('всякий раз тарелка висит на новой высоте: и под потолком, и посреди поля, и над водой', () => {
  const { G, park, u } = sky();
  G.bricks.sort((a, b) => a.y - b.y).forEach((k, i) => { k.alive = i < 14; k.x = 30; k.y = 100; }); // места вволю, а до конца уровня далеко
  const ys = [];
  for (let i = 0; i < 9; i++) {
    assert.ok(until(G, 60, park, () => u.phase === 'hover'), 'прилёт ' + (i + 1));
    ys.push(u.y0);
    G.mobs = []; u.left = 0;
    assert.ok(until(G, 30, park, () => { G.mobs = []; return u.phase === 'wait'; }), 'отлёт ' + (i + 1));
  }
  const belt = y => (y < 280 ? 0 : y < 460 ? 1 : 2);
  assert.equal(new Set(ys.map(belt)).size, 3, ys.map(Math.round).join(' '));
  for (let i = 1; i < ys.length; i++) assert.notEqual(belt(ys[i]), belt(ys[i - 1]), 'подряд на одной высоте: ' + ys.map(Math.round).join(' '));
});

test('тарелка выбирает место, где почти не закрывает кирпичей', () => {
  for (const lv of [9, 13, 21, 29]) for (const seed of [3, 8]) {
    const { G, park, u } = sky({ seed, lv });
    assert.ok(until(G, 8, park, () => u.phase === 'hover'));
    const hid = G.bricks.filter(k => k.alive && !k.ghost && Math.abs(k.x - u.cx) < 50 * u.s && Math.abs(k.y - u.y0) < 18 * u.s).length;
    assert.ok(hid <= 2, `уровень ${lv}: закрыла ${hid}`);
  }
});

test('тарелка прилетает с третьего моря, а у боссов, в головоломках и на кораблях её нет', () => {
  const AK = game(1), G = AK.G;
  for (const [lv, mode] of [[1, 'classic'], [4, 'classic'], [7, 'classic'], [12, 'classic'], [1, 'puzzle'], [1, 'mine']]) { G.newGame(3, false, lv, mode); assert.equal(G.ufo, null, mode + lv); }
  for (const lv of [9, 10, 11, 13, 33, 42]) { G.newGame(3, false, lv, 'classic'); assert.ok(G.ufo, 'уровень ' + lv); }
});

// Тарелка висит, мяч летит в неё снизу; lit — горящий. Увернуться ей не даёт dull
const shoot = (G, b, u, lit) => { b.free = true; Object.assign(b, { x: u.x, y: u.y + 80, vx: 0, vy: -500, burn: lit ? 3 : 0, seen: 0 }); };
const dull = b => { b.seen = 1e9; };

test('тарелку сбивают в два шага: горящий мяч — щит, а потом любой мяч — её саму', () => {
  const { G, b, park, u } = sky({ water: true });
  until(G, 5, park, () => u.phase === 'hover');
  shoot(G, b, u, false);
  frames(G, 0.4);
  assert.ok(u.phase === 'hover' && !u.bare, 'обычному не по зубам'); assert.ok(b.vy > 0, 'отскочил');
  shoot(G, b, u, true); dull(b);
  assert.ok(frames(G, 0.5, () => u.bare > 0), 'щит сбит'); assert.equal(u.phase, 'hover', 'но висит');
  assert.ok(b.vy > 0, 'отскочил');
  b.free = false; frames(G, 0.5, park);
  const score = G.score;
  shoot(G, b, u, false);
  assert.ok(frames(G, 0.5, () => u.phase === 'fall'), 'сбита');
  assert.ok(G.score >= score + 2500);
  b.free = false;
  assert.ok(until(G, 6, park, () => u.phase === 'sink'), 'упала в воду');
  assert.ok(until(G, 20, park, () => G.wrecks.length === 1), 'легла на дно');
  assert.ok(until(G, 3, park, () => !G.mobs.length) || !G.mobs.length, 'монстры лопнули вместе с ней');
  until(G, 70, park, () => { assert.equal(u.phase, 'gone'); return false; });
});

test('щит возвращается через четыре секунды, а до того она не улетает и никого не высаживает', () => {
  const { G, b, park, u } = sky();
  until(G, 5, park, () => u.phase === 'hover');
  shoot(G, b, u, true); dull(b);
  assert.ok(frames(G, 0.5, () => u.bare > 0));
  b.free = false;
  let t = 0; const mobs = G.mobs.length;
  assert.ok(until(G, 6, park, () => { t += 1 / 60; assert.equal(u.phase, 'hover'); assert.ok(G.mobs.length <= mobs); return !u.bare; }));
  assert.ok(t > 3.8 && t < 4.2, t.toFixed(1));
  shoot(G, b, u, false); frames(G, 0.4);
  assert.ok(u.phase === 'hover' && !u.bare && b.vy > 0, 'снова не по зубам');
});

test('от горящего мяча тарелка уворачивается в шести случаях из десяти: ныряет в воронку и выныривает в другом месте', () => {
  let n = 0, dived = 0;
  for (const seed of [1, 2, 3]) {
    const { AK, G, b, park, u } = sky({ seed, lv: 9 });
    G.bricks.forEach((k, i) => { k.alive = i < 14; k.x = 30; k.y = 100; }); // путь свободен
    const idle = () => { park(); G.balls = [b]; G.powerups = []; G.mobs = []; u.left = 0; u.wait = Math.min(u.wait, 0.5); }; // второй мяч из бонуса её бы сбил
    for (let i = 0; i < 30; i++) {
      assert.ok(frames(G, 30, () => { idle(); return u.phase === 'hover' && !u.bare && u.t > 0.3 && u.t < 3; }));
      const at = [u.x, u.y];
      b.free = true; Object.assign(b, { x: u.x, y: u.y + 260, vx: 0, vy: -480, burn: 3, seen: 0 });
      if (b.y > 850) { b.free = false; frames(G, 1, idle); continue; }
      n++;
      assert.ok(frames(G, 1, () => u.bare > 0 || u.jump), 'либо попал, либо нырнула');
      if (u.bare) { b.free = false; b.burn = 0; frames(G, 5, idle); continue; }
      dived++;
      assert.ok(AK.Ufo.rift(G), 'через воронку');
      assert.ok(frames(G, 1.2, () => { assert.ok(!u.bare, 'мяч её не задел'); return u.phase === 'in'; }));
      assert.ok(Math.hypot(u.x - at[0], u.y - at[1]) > 90, 'в другом месте');
      b.free = false; b.burn = 0;
      assert.ok(frames(G, 2, () => { idle(); return u.phase === 'hover' && !u.jump; }), 'вернулась');
    }
  }
  assert.ok(n > 50 && dived / n > 0.45 && dived / n < 0.75, `${dived} из ${n}`);
});

test('отбитая бомба сбивает тарелку сразу, и со щитом', () => {
  const { AK, G, park, u } = sky();
  until(G, 5, park, () => u.phase === 'hover');
  assert.ok(AK.Ufo.bombed(G, { x: u.x, y: u.y + 20, r: 12, vx: 0, vy: -300 }));
  assert.equal(u.phase, 'fall');
});

test('сбитые тарелки лежат на дне и на следующих уровнях, и в сохранённой игре', () => {
  const { AK, G } = sky();
  G.wrecks.push({ x: 300, ang: 0.2, s: 1, t: 0 });
  G.nextLevel();
  assert.equal(G.wrecks.length, 1);
  // не успела утонуть — всё равно там
  Object.assign(G.ufo, { phase: 'sink', x: 500, y: 930, s: 1, to: 0.3 });
  G.nextLevel();
  assert.equal(G.wrecks.length, 2);
  const saved = JSON.parse(JSON.stringify(AK.Ufo.saved(G)));
  G.newGame(9, false, 5, 'classic');
  assert.equal(G.wrecks.length, 0, 'новая игра — чистое дно');
  AK.Ufo.restore(G, saved);
  assert.deepEqual(Array.from(G.wrecks, w => Math.round(w.x)), [300, 500]);
  for (const bad of [undefined, null, 5, 'x', [[1]], [['a', 'b']], [[NaN, 1]], {}]) { G.wrecks = []; AK.Ufo.restore(G, bad); assert.ok(G.wrecks.every(w => Number.isFinite(w.x + w.ang)), JSON.stringify(bad)); }
});

test('монстры: мяч отскакивает и сбивает, панцирнику нужно два удара, первый сбитый роняет бонус — какой придётся', () => {
  const { AK, G, b, park } = sky();
  for (const [type, hits] of [['jelly', 1], ['urchin', 1], ['trilo', 2]]) {
    const m = AK.Ufo.spawn(G, type, 360, 700);
    let n = 0;
    while (!m.dead && n < 5) {
      n++;
      b.free = true;
      m.vx = m.vy = 0; m.x = 360; m.y = 700; m.cd = 0;
      Object.assign(b, { x: 360, y: 700 + m.r + b.r + 12, vx: 0, vy: -500 });
      frames(G, 0.1);
      assert.ok(b.vy > 0, 'отскочил');
      b.free = false; park();
    }
    assert.equal(n, hits, type);
  }
  assert.ok(G.powerups.length, 'бонус');
  const types = new Set();
  for (let seed = 1; seed < 13; seed++) { const s = sky({ seed }); s.AK.Ufo.kill(s.G, s.AK.Ufo.spawn(s.G, 'urchin', 360, 600), 0, 0); types.add(s.G.powerups[0]?.type); }
  assert.ok(types.size > 3 && !types.has(undefined), [...types].join(' '));
});

test('горящий мяч проходит монстра насквозь; лазер и взрыв тоже его берут', () => {
  const { AK, G, b } = sky();
  let m = AK.Ufo.spawn(G, 'trilo', 360, 700);
  b.free = true; b.burn = 2;
  Object.assign(b, { x: 360, y: 760, vx: 0, vy: -500 });
  frames(G, 0.1);
  assert.ok(m.dead && b.vy < 0, 'насквозь');
  m = AK.Ufo.spawn(G, 'jelly', 360, 700);
  G.lasers.push({ x: 360, y: 760 });
  frames(G, 0.1);
  assert.ok(m.dead, 'лазер');
  m = AK.Ufo.spawn(G, 'trilo', 360, 700);
  AK.Ufo.blast(G, 390, 700, 66);
  assert.ok(m.dead, 'взрыв');
});

test('монстры летают в поле, не слипаются, уровню не мешают кончиться и улетают', () => {
  const { AK, G, park, u } = sky();
  u.wait = 1e9;
  const list = ['jelly', 'urchin', 'trilo', 'jelly', 'urchin'].map((t, i) => AK.Ufo.spawn(G, t, 200 + i * 70, 500));
  const moved = list.map(() => 0), at = list.map(m => [m.x, m.y]);
  frames(G, 40, () => {
    park();
    list.forEach((m, i) => {
      assert.ok(m.x >= 16 && m.x <= 704 && m.y >= 72 && m.y < 800, `${m.type}: ${Math.round(m.x)}, ${Math.round(m.y)}`);
      moved[i] = Math.max(moved[i], Math.hypot(m.x - at[i][0], m.y - at[i][1]));
    });
  });
  assert.ok(moved.every(d => d > 120), 'летают: ' + moved.map(Math.round));
  G.more = null; // море новых кирпичей уже не принесёт (seas.js)
  for (const k of G.bricks) k.alive = false;
  assert.ok(frames(G, 1, () => { park(); return G.state === 'clear'; }), 'уровень пройден');
  frames(G, 2.4, park);
  assert.ok(list.every(m => m.dead || m.y < 200), 'улетели');
});

test('больше трёх монстров сразу не бывает', () => {
  const { G, park, u } = sky();
  let most = 0;
  frames(G, 200, () => { park(); most = Math.max(most, G.mobs.length); if (u.phase === 'wait') { u.wait = Math.min(u.wait, 2); G.mobs.splice(1); } }); // одного оставляем: к нему прилетят двое
  assert.equal(most, 3);
});

test('без тарелки и машин игра идёт как раньше: первый уровень от них не зависит', () => {
  const run = on => { const AK = game(4), G = AK.G; if (!on) { AK.Gear.step = AK.Ufo.step = () => {}; } G.newGame(4, false, 1, 'classic'); G.input.fire = true; frames(G, 12, () => { G.input.x = G.balls[0]?.x || 360; G.input.fire = G.state === 'serve'; }); return [G.score, G.bricks.filter(k => k.alive).length, Math.round(G.balls[0].x * 1000)].join(); };
  assert.equal(run(true), run(false));
});
