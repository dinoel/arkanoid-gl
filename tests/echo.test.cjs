'use strict';
// node --test tests/echo.test.cjs — головоломка «Эхо» (echo.js): видно то, что слышно, а слышно то, куда долетит мяч
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const at = 19, secs = (G, t, watch) => { for (let i = 0; i < t * 60; i++) { G.update(1 / 60); if (watch?.()) return true; } return false; };
function start(seed = 3) {
  const AK = game(seed, { water: false }), G = AK.G, heard = [];
  for (const n of ['echo', 'gong', 'reply', 'whaleSong']) AK.A[n] = (...a) => heard.push([n, ...a]);
  G.newGame(seed, false, AK.Puzzle.levelOf(at), 'puzzle', at);
  return { AK, G, E: AK.Echo, e: G.puzzle.echo, f: G.focus, heard, gongs: G.bricks.filter(k => k.kind === 'gong') };
}
// Бросок мяча из (x, y) в деталь k
function shoot(AK, G, x, y, k) {
  const b = G.balls[0];
  Object.assign(b, { x, y, vx: 0, vy: 0, grip: null, stuck: false }); G.state = 'play';
  G.focus.ready = true; assert.ok(AK.Focus.begin(G, 1), 'можно прицелиться');
  AK.Focus.point(G.focus.aim, k.x, k.y); AK.Focus.release(G);
  return b;
}
const shown = (e, k) => { const c = e.clouds.find(q => q.k === k); return c.at.filter(t => t >= 0).length / c.n; };

test('темнота есть только на этом уровне; пока мяч на ракетке, первым поёт кит', () => {
  const { AK, G, E, e, heard } = start();
  AK.Levels.forEach((lv, i) => assert.equal(!!(lv.look === 'echo'), i === at, lv.title));
  assert.equal(E.night(G), 1);
  assert.ok(e.clouds.every(c => c.at.every(t => t < 0)), 'сначала не видно ничего');
  secs(G, 1.2);
  assert.deepEqual(heard.map(h => h[0]).slice(0, 1), ['whaleSong']);
  secs(G, 1);
  assert.ok(e.clouds.some(c => c.at.some(t => t >= 0)), 'песня показала пещеру');
  secs(G, 12);
  assert.ok(heard.filter(h => h[0] === 'whaleSong').length > 1, 'не подаёшь — споёт ещё раз');
  assert.equal(E.reach({ puzzle: null }, null), Infinity, 'без «Эха» луч не укорочен');
});

test('слышно то, до чего мяч долетит по прямой, и ничего другого', () => {
  const { AK, G, E } = start(), pv = {}, goals = [...G.focus.hearts, G.focus.gem, ...G.bricks.filter(k => k.kind === 'gong')];
  G.bricks.find(k => k.motion).ghost = true; // заслонка ездит: луч знает, где она будет, а звук — где она сейчас
  let yes = 0, no = 0;
  for (const [x, y] of [[360, 412], [120, 800], [600, 800], [590, 215], [146, 152], [410, 160]]) for (const k of goals) {
    if (Math.hypot(k.x - x, k.y - y) < 60) continue;
    AK.Focus.trace(G, { x, y, r: 11, vx: 0, vy: 0 }, Math.atan2(k.y - y, k.x - x), pv);
    if (pv.target === k) { yes++; assert.ok(E.hears(G, x, y, k.x, k.y), `(${x}, ${y}): ${k.kind} у (${k.x | 0}, ${k.y | 0}) достать можно, а не слышно`); }
    // камень и на самом луче, и на полшага волны в стороны (звук чуть огибает край) — значит, не слышно
    else {
      const d = Math.hypot(k.x - x, k.y - y), a = Math.atan2(k.y - y, k.x - x);
      const hidden = [-2, -1, 0, 1, 2].every(s => AK.Focus.trace(G, { x, y, r: 1, vx: 0, vy: 0 }, a + s * 0.026, pv) < d - 60 && pv.target?.kind === 'steel');
      if (hidden) { no++; assert.ok(!E.hears(G, x, y, k.x, k.y), `(${x}, ${y}): ${k.kind} у (${k.x | 0}, ${k.y | 0}) за камнем, а слышно`); }
    }
  }
  assert.ok(yes > 8 && no > 8, `проверено мало: ${yes} и ${no}`);
});

test('гонг показывает комнату и даёт прицелиться снова; тот же дважды подряд — нет, после ракетки — опять да', () => {
  const { AK, G, E, e, f, heard, gongs } = start(), [A, B] = gongs;
  secs(G, 0.5);
  const b = shoot(AK, G, 360, 800, A);
  assert.ok(!f.ready);
  assert.ok(secs(G, 2, () => e.last === A), 'мяч долетел до гонга');
  assert.ok(f.ready, 'гонг зарядил прицел');
  assert.deepEqual(heard.find(h => h[0] === 'gong').slice(0, 2), ['gong', 0]);
  assert.ok(!E.fresh(G, A) && E.fresh(G, B));
  secs(G, 1.2, () => (b.vx = b.vy = 0, b.x = 360, b.y = 700, false));
  assert.ok(shown(e, B) > 0.9, 'второй гонг слышен');
  assert.ok(E.ringing(G, B) > 0.5 && E.reach(G, B) === Infinity, 'к тому, что ещё звучит, луч виден весь');
  assert.ok(f.hearts.filter(k => shown(e, k) > 0.5).length >= 1 && f.hearts.some(k => shown(e, k) === 0), 'слышно не все сердца');
  assert.ok(heard.some(h => h[0] === 'reply' && h[1] === true), 'сердце отозвалось');
  f.ready = false; A.pz.cool = 0;
  E.gong(G, A, { sfx() {}, pan: () => 0 });
  assert.ok(!f.ready, 'тот же гонг второй раз не заряжает');
  Object.assign(b, { x: G.paddle.x, y: G.paddle.y - 60, vx: 0, vy: 500 });
  assert.ok(secs(G, 1, () => b.vy < 0) && secs(G, 0.2, () => e.last === null), 'ракетка всё вернула');
  assert.ok(E.fresh(G, A));
  secs(G, 9, () => (b.vx = b.vy = 0, b.x = 360, b.y = 700, false));
  assert.equal(E.ringing(G, B), 0);
  assert.ok(E.reach(G, B) < 300, 'смолкло — луч снова виден только рядом');
});

test('пока целишься, картина гаснет медленнее', () => {
  const { AK, G, E, gongs } = start(), left = aim => {
    const A = gongs[0], b = G.balls[0];
    Object.assign(b, { x: 360, y: 700, vx: 0, vy: 0, stuck: false }); G.state = 'play';
    A.pz.cool = 0; E.gong(G, A, { sfx() {}, pan: () => 0 });
    G.focus.ready = true; if (aim) AK.Focus.begin(G, 1);
    for (let i = 0; i < 180; i++) E.tick(G, 1 / 60, { sfx() {}, pan: () => 0 });
    G.focus.aim = null;
    return E.ringing(G, gongs[1]);
  };
  const free = left(false); G.puzzle.echo.last = null;
  assert.ok(left(true) > free + 0.2);
});

test('собрал все сердца — рассвело, а кит проснулся и уплыл', () => {
  const { G, E, e, f, heard } = start(), x0 = e.whale.k.x;
  secs(G, 0.3);
  G.state = 'play'; Object.assign(G.balls[0], { stuck: false, x: 360, y: 700, vx: 0, vy: -100 });
  for (const k of f.hearts) G.destroyBrick(k, 0, 0, 1, true);
  secs(G, 3.2);
  assert.ok(f.result, 'победа');
  assert.ok(E.night(G) < 0.1, 'темнота ушла: ' + E.night(G));
  assert.ok(e.whale.k.x < x0 - 250, 'кит уплыл');
  assert.ok(heard.some(h => h[0] === 'whaleSong'));
});
