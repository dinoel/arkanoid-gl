'use strict';
// Осколки (js/shards.js): из них должен складываться разбитый кирпич.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const AK = game(7), { P, Shards, G } = AK;
const SHAPES = {
  прямоугольник: ['normal', P.rect(66, 27)],
  маленький: ['normal', P.rect(30, 18)],
  шестиугольник: ['strong', P.ngon(6, 22)],
  круг: ['normal', P.ngon(18, 22)],
  треугольник: ['armor', P.tri(48, true)],
  капсула: ['phase', P.pill(70, 26)],
  стекло: ['glass', P.rect(66, 27)],
  кристалл: ['crystal', P.ngon(6, 21)],
};
// обход в обратную сторону — так бывает у зеркальных форм
SHAPES.зеркальный = ['regen', P.mirrorX(P.trap(60, 40, 26))];
const brick = ([kind, local], maxHp = 1) => ({ kind, local, inset: P.inset(local, 4.5), bevel: 4.5, maxHp, cracks: [] });
const area = v => Math.abs(P.signedArea(v));
// точка внутри многоугольника (x, y, x, y, …), возможно невыпуклого
function inside(v, x, y) {
  let r = false;
  for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) {
    if (v[i + 1] > y !== v[j + 1] > y && x < ((v[j] - v[i]) * (y - v[i + 1])) / (v[j + 1] - v[i + 1]) + v[i]) r = !r;
  }
  return r;
}
const contour = q => q.v.flatMap(p => [p.x, p.y]);

for (const name in SHAPES) {
  test(`куски покрывают кирпич без дыр и наложений: ${name}`, () => {
    for (let n = 0; n < 25; n++) {
      const k = brick(SHAPES[name]), whole = area(k.local), a = n * 0.7;
      const { pieces } = Shards.split(k, Math.cos(a) * 40, Math.sin(a) * 40, n % 5 === 4);
      assert.ok(pieces.length >= 3 && pieces.length <= 8, pieces.length + ' кусков');
      const sum = pieces.reduce((s, q) => s + q.area, 0);
      assert.ok(Math.abs(sum - whole) < whole * 0.02, `площадь ${sum} из ${whole}`);
      const shapes = pieces.map(contour);
      let miss = 0, all = 0;
      for (let x = -35; x <= 35; x += 1.37) for (let y = -25; y <= 25; y += 1.37) {
        if (!inside(k.local, x, y)) continue;
        all++;
        if (shapes.filter(v => inside(v, x, y)).length !== 1) miss++;
      }
      assert.ok(miss <= all * 0.01, `${miss} точек из ${all} не в одном куске`);
      // сетка рисует те же куски: грань и фаски вместе — ровно кирпич
      let mesh = 0, points = 0, corners = 0;
      for (const q of pieces) for (const m of Shards.mesh(k, q)) {
        assert.ok(m.v.every(Number.isFinite));
        points += m.v.length / 10; corners += m.ix.length;
        if (m.part === 'rim') continue;
        assert.ok(m.ix.every(j => j * 10 < m.v.length));
        for (let i = 0; i < m.ix.length; i += 3) mesh += area([...m.ix.subarray(i, i + 3)].flatMap(j => [m.v[j * 10], m.v[j * 10 + 1]]));
      }
      assert.ok(Math.abs(mesh - whole) < whole * 0.02, `сетка ${mesh} из ${whole}`);
      assert.ok(points < corners * 0.7, `у соседних треугольников общие вершины: ${points} на ${corners} углов`); // осколков в кадре сотни
    }
  });
}

test('излом у соседних кусков общий', () => {
  const k = brick(SHAPES.прямоугольник), seen = new Map();
  for (const q of Shards.split(k, 5, 13).pieces) q.v.forEach((p, i) => {
    if (p.t >= 0) return;
    const b = q.v[(i + 1) % q.v.length], key = [p, b].map(o => o.x.toFixed(2) + ',' + o.y.toFixed(2)).sort().join(' ');
    seen.set(key, (seen.get(key) || 0) + 1);
  });
  assert.ok(seen.size > 8);
  assert.ok([...seen.values()].every(n => n === 2), 'каждый отрезок излома — у двух кусков');
});

test('прочный кирпич трескается по тем линиям, по которым потом разваливается', () => {
  for (const hp of [2, 3, 6]) {
    const k = brick(SHAPES.прямоугольник, hp);
    let last = 0;
    for (let i = 1; i < hp; i++) {
      Shards.crack(k, 20 - i * 6, 13.5);
      assert.ok(k.cracks.length > last || k.cracks.length === k.frac.cuts.length, 'трещин прибавляется');
      last = k.cracks.length;
    }
    const { cuts } = Shards.split(k, -20, -13);
    assert.ok(k.cracks.every(c => cuts.includes(c)), 'все трещины — линии раскола');
    assert.equal(new Set(k.cracks).size, k.cracks.length, 'без повторов');
    const [x, y] = k.cracks[0], e = k.cracks[0].length;
    assert.ok(Math.min(Math.hypot(x - 14, y - 13.5), Math.hypot(k.cracks[0][e - 2] - 14, k.cracks[0][e - 1] - 13.5)) < 4, 'первая — от места удара');
  }
});

test('осколки вылетают с тех мест, где были в кирпиче, а очков и воды от них — как от кирпича', () => {
  G.newGame(7, false, 1);
  const k = G.bricks.find(b => b.alive && b.kind === 'normal' && b.n === 4);
  k.ang = 0.4; k.dirty = true; // повёрнутый — и осколки повёрнуты вместе с ним
  P.transform(k.local, k.x, k.y, k.ang, k.world);
  G.debris = [];
  G.destroyBrick(k, 0, -500, 500, true, 0, { x: k.x, y: k.y + 13 });
  const world = G.debris.map(d => P.transform(d.local, d.x, d.y, d.a, d.world));
  for (let x = -30; x <= 30; x += 1.7) for (let y = -30; y <= 30; y += 1.7) {
    const X = k.x + x, Y = k.y + y, n = world.filter(v => inside(v, X, Y)).length;
    if (P.circleVsPoly(X, Y, 1.5, k.world, k.orient) === null) assert.equal(n, 0, 'снаружи кирпича пусто');
  }
  assert.ok(Math.abs(world.reduce((s, v) => s + area(v), 0) - area(k.local)) < area(k.local) * 0.02);
  const pts = G.debris.reduce((s, d) => s + d.pts, 0), share = G.debris.reduce((s, d) => s + d.share, 0);
  assert.ok(Math.abs(pts - 40) <= 4, `очков за все осколки: ${pts}`);
  assert.ok(Math.abs(share - 4) < 1e-9);
  // потом они расходятся, не перемешиваясь: левые остаются слева
  const dx = G.debris.map(d => d.x - k.x), wide = Math.max(...dx) - Math.min(...dx), list = G.debris.slice();
  G.balls.forEach(b => { b.stuck = true; });
  for (const b of G.bricks) b.alive = b === G.bricks[0] && b !== k;
  frames(G, 0.15);
  const now = list.map(d => d.x - k.x);
  assert.ok(Math.max(...now) - Math.min(...now) > wide * 1.2, 'куски разошлись');
  const left = list[dx.indexOf(Math.min(...dx))], right = list[dx.indexOf(Math.max(...dx))];
  assert.ok(left.x < right.x);
});

// Поле, на котором остались только кирпичи keep; мяч висит в стороне и ничего не задевает
function field(seed, pick) {
  const { G } = game(seed);
  G.newGame(seed, false, 1);
  G.state = 'play';
  const keep = pick(G.bricks.filter(b => b.n === 4 && !b.motion));
  for (const b of G.bricks) { b.alive = keep.includes(b); b.food = false; b.kind = 'normal'; }
  const ball = G.balls[0];
  ball.stuck = false;
  const step = (secs, each) => frames(G, secs, () => {
    if (!ball.free) { ball.x = 650; ball.y = 700; ball.vx = 0; ball.vy = 1; }
    G.powerups = [];
    return each && each();
  });
  return { G, keep, ball, step };
}
// кирпич и тот, что прямо под ним
const pair = list => {
  for (const a of list) {
    const b = list.find(o => o.y > a.y && o.y < a.y + 60 && Math.abs(o.x - a.x) < 4);
    if (b) return [a, b];
  }
  return [];
};

test('осколки лежат на кирпиче, пока он цел, и падают, когда его не стало', () => {
  const { G, keep: [top, low], step } = field(5, pair);
  assert.ok(low, 'на уровне есть кирпич над кирпичом');
  G.destroyBrick(top, 0, 0, 500, true, 0);
  step(4);
  const lying = G.debris.filter(d => d.y < low.y);
  assert.ok(lying.length >= 3, `лежит ${lying.length}`);
  const pose = lying.map(d => [d.x, d.y, d.a]);
  step(20);
  lying.forEach((d, i) => {
    assert.ok(G.debris.includes(d), 'не исчез');
    assert.ok(Math.hypot(d.x - pose[i][0], d.y - pose[i][1]) < 1 && Math.abs(d.a - pose[i][2]) < 0.05, 'лежит неподвижно');
    const v = P.transform(d.local, d.x, d.y, d.a, d.world), bottom = Math.max(...v.filter((_, q) => q % 2));
    const floor = Math.min(...low.world.filter((_, q) => q % 2));
    assert.ok(Math.abs(bottom - floor) < 1.5, `на самом кирпиче: ${(bottom - floor).toFixed(1)} px`);
  });
  G.destroyBrick(low, 0, 0, 500, true, 0);
  step(2.5); // кирпич был последним — это в замедлении
  assert.ok(lying.every(d => !G.debris.includes(d) || d.y > low.y), 'упали');
});

test('осколок не пропадает на виду: его ловят или он уходит за нижний край', () => {
  for (const water of [false, true]) {
    const { G, Water } = game(9, { water });
    G.newGame(9, false, 1);
    G.state = 'play';
    G.input.x = 60;
    const list = G.bricks.filter(b => b.n === 4).slice(-6);
    for (const b of G.bricks) { b.food = false; b.alive = b === G.bricks[0] || list.includes(b); }
    for (const k of list) G.destroyBrick(k, 0, 0, 500, true, 0);
    const all = G.debris.slice();
    let was = new Map();
    assert.ok(frames(G, 30, () => {
      G.balls.forEach(b => { b.stuck = false; b.x = 650; b.y = 600; b.vx = 0; b.vy = 1; });
      for (const d of all) if (was.has(d) && !G.debris.includes(d)) { assert.ok(d.caught || d.y >= G.H, `пропал на высоте ${d.y.toFixed(0)}`); was.delete(d); }
      was = new Map(G.debris.map(d => [d, 1]));
      return !G.debris.some(d => d.y > list[0].y + 60 || d.inW) && G.debris.length < all.length / 2;
    }), water ? 'все утонули' : 'все упали');
    if (water) assert.ok(Water.on);
  }
});

test('мяч раскидывает лежащие осколки, а сам летит дальше', () => {
  const { G, keep: [top], ball, step } = field(5, pair);
  G.destroyBrick(top, 0, 0, 500, true, 0);
  step(3);
  const heap = G.debris.slice();
  const d = heap.reduce((a, b) => (a.x < b.x ? a : b)), v = G.targetSpeed();
  ball.free = true;
  Object.assign(ball, { x: d.x - 24, y: d.y - 4, vx: v, vy: 0, w: 0 });
  G.gravity = false;
  let fast = 0;
  frames(G, 0.15, () => { fast = Math.max(fast, ...heap.map(o => Math.hypot(o.vx, o.vy))); });
  assert.ok(fast > 100, `осколок отлетел: ${fast.toFixed(0)} px/s`);
  assert.ok(ball.vx > v * 0.8, 'мяч не свернул');
});

test('когда осколков слишком много, старые соскальзывают вниз, а не пропадают', () => {
  const { G } = game(3);
  G.newGame(3, false, 1);
  const first = [];
  for (const k of G.bricks.slice()) {
    if (G.isFixed(k)) continue;
    G.destroyBrick(k, 0, 0, 500, true, 0);
    if (!first.length) first.push(...G.debris);
  }
  for (let i = 0; i < 2; i++) for (const k of G.bricks) { k.alive = true; if (G.debris.length < 380 && !G.isFixed(k)) G.destroyBrick(k, 0, 0, 500, true, 0); }
  assert.ok(G.debris.length > 200 && G.debris.length <= 420);
  assert.ok(first.every(d => G.debris.includes(d) && d.loose), 'самые старые отпущены, но на месте');
  assert.ok(!G.debris[G.debris.length - 1].loose);
});
