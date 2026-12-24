'use strict';
// Взрывной кирпич (js/charge.js, game.js arm): удар запускает отсчёт, капсула цела до самого взрыва, соседи рвутся быстрее.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

function start(id = 'classic', level = 7) {
  const AK = game(5), { G } = AK;
  AK.Gear.only = []; // уровень без машин (gear.js)
  G.newGame(7, false, level, id);
  frames(G, 1);
  return { AK, G };
}
// На уровне остаются только бомбы в этих местах и один кирпич, чтобы уровень не кончился
function bombs(places) {
  const { AK, G } = start();
  const list = G.bricks.filter(k => k.alive && !k.motion && !k.circle && k.n === 4);
  const put = (k, x, y, kind) => {
    Object.assign(k, { x, y, bx: x, by: y, ang: 0, kind, hp: 1, maxHp: 1, food: false });
    AK.P.transform(k.local, x, y, 0, k.world); AK.P.transform(k.inset, x, y, 0, k.worldIn);
    return k;
  };
  const keep = places.map(([x, y]) => put(list.pop(), x, y, 'explosive'));
  const rest = put(list.pop(), 60, 100, 'normal');
  for (const k of G.bricks) if (k !== rest && !keep.includes(k)) k.alive = false;
  return { AK, G, keep };
}

test('удар запускает заряд: капсула цела, потом взрыв и осколки', () => {
  const { G, keep: [k] } = bombs([[360, 300]]);
  G.destroyBrick(k, 0, -200, 400, false, 3, { x: 365, y: 310 });
  assert.equal(k.alive, false, 'для игры кирпич уже выбит');
  const [e] = G.explQ;
  assert.ok(e.k && e.k !== k && e.k.cracks.length > 0, 'капсула на месте и треснула');
  let screen = 0;
  const T0 = G.time;
  while (G.explQ.length) {
    assert.equal(G.debris.length, 0, 'осколков до взрыва нет');
    assert.equal(G.waves.length, 0);
    frames(G, 1 / 60); screen += 1 / 60;
    assert.ok(screen < 2, 'взорвался');
  }
  assert.ok(Math.abs(G.time - T0 - G.FUSE_LIVE) < 0.02, `задержка ${(G.time - T0).toFixed(3)} с игры`);
  assert.ok(screen > 0.35, `на экране ${screen.toFixed(2)} с`);
  assert.ok(G.debris.length > 2 && G.waves.length === 1 && G.blasts.length > 0, 'взрыв и осколки');
  const out = G.debris.filter(d => (d.x - 360) * d.vx + (d.y - 300) * d.vy > 0).length;
  assert.ok(out > G.debris.length * 0.8, 'осколки летят наружу');
});

test('мяч попал — на экране от удара до взрыва около полусекунды', () => {
  const { G, keep: [k] } = bombs([[360, 300]]);
  G.state = 'play';
  Object.assign(G.balls[0], { stuck: false, precise: true, x: 360, y: 480, vx: 0, vy: -G.targetSpeed(), w: 0 });
  let hit = 0, boom = 0;
  for (let i = 1; i < 300 && !boom; i++) { G.update(1 / 60); if (!hit && !k.alive) hit = i; if (G.waves.length) boom = i; }
  assert.ok(hit && (boom - hit) / 60 > 0.45 && (boom - hit) / 60 < 1.1, `${((boom - hit) / 60).toFixed(2)} с`);
});

test('сосед по цепочке рвётся быстрее, но тоже не сразу', () => {
  const { G, keep: [a, b] } = bombs([[300, 300], [370, 300]]);
  G.destroyBrick(a, 0, -200, 400);
  frames(G, 3, () => G.waves.length > 0);
  assert.equal(b.alive, false, 'огонь дошёл');
  const e = G.explQ.find(q => q.x === 370);
  assert.ok(e && Math.abs(e.T - G.NEXT_LIVE) < 1e-9 && G.NEXT_LIVE < G.FUSE_LIVE && G.FUSE_NEXT < G.FUSE);
  frames(G, 3);
  assert.equal(G.explQ.length, 0);
});

test('бонус вылетает из взрыва, а не из целой капсулы', () => {
  const { G, keep: [k] } = bombs([[360, 300]]);
  let drops = 0;
  for (let i = 0; i < 60; i++) { // бонус дают не все
    G.powerups.length = 0; k.alive = true;
    G.destroyBrick(k, 0, -200, 400);
    assert.equal(G.powerups.length, 0);
    frames(G, 1.5, () => { if (G.explQ.length) assert.equal(G.powerups.length, 0, 'капсула ещё цела'); return !G.explQ.length; });
    drops += G.powerups.length;
  }
  assert.ok(drops > 0 && drops < 30, 'бонусов ' + drops);
});

test('в головоломке заряд, который вернётся, взрывается там, где его ударили', () => {
  const { G } = start();
  let k = null;
  for (let l = 1; l <= 12 && !k; l++) { G.newGame(3, false, l, 'puzzle'); k = G.bricks.find(q => q.pz?.regrow && q.motion && q.kind === 'explosive'); }
  assert.ok(k, 'есть заряд на вертушке');
  frames(G, 0.5);
  const x = k.x, y = k.y;
  G.destroyBrick(k, 0, -200, 400);
  frames(G, 1.5, () => G.waves.length > 0);
  assert.ok(Math.hypot(k.x - x, k.y - y) > 0.5, 'сам кирпич едет дальше');
  assert.ok(Math.hypot(G.waves[0].x - x, G.waves[0].y - y) < 1e-6);
});

test('капсула помещается в кирпич любой формы', () => {
  const AK = game(5), { G } = AK;
  let n = 0, long = 0;
  const check = where => {
    for (const k of G.bricks) {
      if (k.kind !== 'explosive') continue;
      const q = AK.Charge.cell(k), v = k.local;
      n++; if (q.long) long++;
      assert.ok(q.h >= 4 && q.core > 2 && q.core < q.h && q.w >= q.h, where);
      if (k.circle) { assert.ok(q.w < k.circle); continue; }
      const pts = q.long ? [-1, 1].flatMap(a => [-1, 1].map(b => [a * q.w, b * (q.h - 1)])) : [0, 1, 2, 3, 4, 5, 6, 7].map(i => [Math.cos(i * Math.PI / 4) * (q.h - 1), Math.sin(i * Math.PI / 4) * (q.h - 1)]);
      for (let [x, y] of pts) {
        if (q.turn) [x, y] = [y, x];
        let odd = false;
        for (let i = 0, j = v.length / 2 - 1; i < v.length / 2; j = i++) {
          const ax = v[i * 2], ay = v[i * 2 + 1], bx = v[j * 2], by = v[j * 2 + 1];
          if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
        }
        assert.ok(odd, `${where}: точка ${x.toFixed(1)}, ${y.toFixed(1)} снаружи`);
      }
    }
  };
  for (let l = 1; l <= 12; l++) { G.newGame(3, false, l, 'puzzle'); check('головоломка ' + l); }
  for (let s = 1; s <= 4; s++) for (let l = 1; l <= 19; l += 2) { G.newGame(s, false, l, 'classic'); check(`уровень ${l}, сид ${s}`); }
  assert.ok(n > 100 && long > 20 && long < n, `${long} вытянутых из ${n}`);
});
