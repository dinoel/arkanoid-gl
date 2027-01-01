'use strict';
// Крупные размеры (G.big, на телефоне): мяч, ракетка, бонусы и кирпичи больше, а уровни по-прежнему проходимы.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const BRICK = { grid: 0, honeycomb: 0, triangles: 0, rings: 0, spiral: 0, mosaic: 0, fortress: 0, wave: 0, dartboard: 0, parquet: 0, mechanism: 0, pendulums: 0, conveyor: 0 };
const bottom = k => (k.circle ? k.y + k.circle : Math.max(...Array.from(k.world).filter((_, i) => i % 2)));
const mean = list => list.reduce((s, x) => s + x, 0) / list.length;
// Уровень заданной раскладки
function level(AK, gen, seed, demo = false) {
  const make = AK.LevelGen.generate;
  AK.LevelGen.generate = (lv, base, prev) => make.call(AK.LevelGen, lv, base, prev, gen);
  AK.G.newGame(seed, demo, 6, 'classic');
  AK.LevelGen.generate = make;
}

test('размеры меняются со следующего уровня и возвращаются обратно', () => {
  const { G, LevelGen } = game(1);
  const shape = () => JSON.stringify(G.bricks.map(k => [k.bx, k.by, k.kind, Array.from(k.local)]));
  G.newGame(7, false, 1, 'classic');
  const was = shape(), ball = G.balls[0].r, { hw, r } = G.paddle, { L } = LevelGen.bounds;
  G.big = true;
  frames(G, 0.5);
  assert.equal(G.balls[0].r, ball, 'посреди уровня ничего не меняется');
  assert.equal(shape(), was);
  G.newGame(7, false, 1, 'classic');
  frames(G, 1);
  assert.ok(G.balls[0].r > ball * 1.3 && G.paddle.hw > hw * 1.25 && G.paddle.r > r * 1.25, 'мяч и ракетка крупнее');
  assert.ok(G.paddle.y - G.paddle.r - G.balls[0].r - G.balls[0].y < 1.5, 'мяч лежит на ракетке');
  G.big = false;
  G.newGame(7, false, 1, 'classic');
  frames(G, 1);
  assert.equal(shape(), was, 'тот же сид — тот же уровень, что до переключения');
  assert.deepEqual([G.balls[0].r, G.paddle.r, LevelGen.bounds.L], [ball, r, L]);
  assert.ok(Math.abs(G.paddle.hw - hw) < 0.1);
});

test('раскладки из крупных кирпичей: кирпичи больше, друг на друга не налезают, у стенок проходит мяч', () => {
  const { AK, P, G } = (AK => ({ AK, P: AK.P, G: AK.G }))(game(2));
  for (const gen of AK.LevelGen.gens) {
    const area = {};
    for (const big of [false, true]) {
      G.big = big;
      area[big] = [];
      for (const seed of [3, 8, 21]) {
        level(AK, gen, seed);
        const still = G.bricks.filter(k => !k.motion);
        area[big].push(...G.bricks.map(k => (k.circle ? Math.PI * k.circle ** 2 : Math.abs(P.signedArea(k.local)))));
        if (!big) continue;
        const r = G.balls[0].r, xs = still.flatMap(k => Array.from(k.world).filter((_, i) => i % 2 === 0));
        assert.ok(G.bricks.filter(k => k.kind !== 'steel').length >= 12, `${gen}: есть что бить`);
        if (xs.length) assert.ok(Math.min(...xs) >= G.L + 2 * r && Math.max(...xs) <= G.R - 2 * r, `${gen}: мяч проходит у стенок`);
        assert.ok(Math.max(...still.map(bottom), 0) < G.paddle.y - 200, `${gen}: до ракетки далеко`);
        for (let i = 0; i < still.length; i++) for (let j = 0; j < i; j++) {
          const a = still[i], b = still[j];
          if (Math.hypot(a.x - b.x, a.y - b.y) >= a.rad + b.rad) continue;
          for (let v = 0; v < a.world.length; v += 2) { // вершина, чуть сдвинутая внутрь, не лежит в соседе
            const x = a.world[v] + (a.x - a.world[v]) * 0.06, y = a.world[v + 1] + (a.y - a.world[v + 1]) * 0.06;
            const hit = b.circle ? Math.hypot(x - b.x, y - b.y) < b.circle : P.circleVsPoly(x, y, 0.01, b.world, b.orient);
            assert.ok(!hit, `${gen}, сид ${seed}: кирпичи у (${a.x | 0}, ${a.y | 0}) и (${b.x | 0}, ${b.y | 0}) налезают`);
          }
        }
      }
    }
    if (gen in BRICK) assert.ok(mean(area.true) > mean(area.false) * 1.4, `${gen}: ${mean(area.true) | 0} px² против ${mean(area.false) | 0}`);
  }
});

test('крупным мячом демо проходит уровни', () => {
  for (const [gen, seed] of [['grid', 7], ['triangles', 7], ['rings', 14], ['wave', 14], ['mechanism', 28], ['pixel', 7]]) {
    const AK = game(seed / 7);
    AK.G.big = true;
    level(AK, gen, seed, true);
    assert.ok(frames(AK.G, 400, () => { AK.G.lives = 3; return AK.G.state === 'clear'; }), gen);
  }
});

test('в головоломках мяч обычный — проходы нарисованы под него, — а ракетка крупнее', () => {
  const { G, Puzzle } = game(3);
  G.newGame(3, false, Puzzle.levelOf(0), 'puzzle');
  const n = G.bricks.length, { hw } = G.paddle;
  G.big = true;
  G.newGame(3, false, Puzzle.levelOf(0), 'puzzle');
  frames(G, 1);
  assert.equal(G.balls[0].r, 8);
  assert.equal(G.bricks.length, n);
  assert.ok(G.paddle.hw > hw * 1.25);
  // в классике на их местах уровни из крупных кирпичей: сами головоломки есть в своём режиме
  G.newGame(3, false, Puzzle.levelOf(0), 'classic');
  assert.equal(G.puzzle, null);
  assert.ok(G.balls[0].r > 8);
});

test('крушение: крупная плита, дошедшая до ракетки, стоит жизни; корабль не кончается посреди забега', () => {
  const { G } = game(13);
  G.big = true;
  G.newGame(13, false, 1, 'mine');
  G.input.x = 360;
  frames(G, 0.5);
  const p = G.paddle, over = G.bricks.filter(k => k.alive && k.kind !== 'steel' && Math.abs(k.x - p.x) < p.hw);
  const size = H => mean(H.bricks.filter(k => !k.beam && !k.gun).map(k => k.rad)), small = game(13).G; small.newGame(13, false, 1, 'mine');
  assert.ok(size(G) > size(small) * 1.2, `плиты крупные: ${size(G)} против ${size(small)}`);
  const { laid } = G.mine;
  G.mine.scroll += p.y - p.r + 3 - Math.max(...over.map(bottom));
  const lives = G.lives;
  frames(G, 1 / 60);
  assert.equal(G.mine.hits, 1);
  assert.equal(G.lives, lives - 1);
  G.demo = true;
  frames(G, 90);
  assert.ok(G.mine.laid > laid || G.mine.ship > 0, 'сверху приходят новые ярусы');
});

test('крупный бонус ловится всем своим размером', () => {
  for (const [big, dx, caught] of [[false, 22, false], [true, 22, true], [true, 34, false]]) {
    const { G } = game(5);
    G.big = big;
    G.newGame(5, false, 1, 'classic');
    G.input.x = 360;
    frames(G, 0.6);
    const p = G.paddle;
    G.powerups.push({ type: 'life', x: p.x + p.hw + p.r + dx, y: p.y - 30, vx: 0, vy: 60, a: 0, t: 0 });
    const lives = G.lives;
    frames(G, 1.2);
    assert.equal(G.lives > lives, caught, `крупно: ${big}, мимо на ${dx}`);
  }
});

// Мяч, осколки и лазер считают контур выпуклым (P.circleVsPoly): вывернутый или вогнутый они пролетают насквозь,
// и уровень не кончить. Так было со звеньями-капсулами «Механизма»: на телефоне они выходили короче своей толщины.
function solid(P, s, what) {
  if (s.circle) return;
  const v = s.local, n = v.length / 2, o = Math.sign(P.signedArea(v));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, k = (i + 2) % n;
    const ex = v[j * 2] - v[i * 2], ey = v[j * 2 + 1] - v[i * 2 + 1], fx = v[k * 2] - v[j * 2], fy = v[k * 2 + 1] - v[j * 2 + 1];
    assert.ok(Math.hypot(ex, ey) > 0.3, what + ': ребро нулевой длины');
    assert.ok(o * (ex * fy - ey * fx) > -1e-3 * Math.hypot(ex, ey) * Math.hypot(fx, fy), what + ': контур не выпуклый');
  }
  assert.ok(P.circleVsPoly(0, 0, 8, v, o), what + ': мяч пролетает насквозь');
}
test('ни один кирпич не пропускает мяч сквозь себя: все раскладки, оба размера', () => {
  const { G, P, LevelGen } = game(1);
  for (const big of [false, true]) {
    G.big = big; G.newGame(1, false, 1, 'classic'); // размеры раскладок
    for (const gen of Object.keys(BRICK).concat('pixel')) for (let seed = 1; seed <= (gen === 'mechanism' ? 80 : 12); seed++) {
      for (const s of LevelGen.generate(5 + seed % 20, seed, null, gen, true).bricks) solid(P, s, `${gen}, сид ${seed}, ${big ? 'крупный' : 'обычный'}`);
    }
    for (const [mode, levels] of [['classic', [4, 5, 6, 7, 8, 9, 10, 11, 12, 16, 20]], ['puzzle', [1, 5, 9]], ['mine', [1]]]) for (const lv of levels) {
      G.newGame(lv, false, lv, mode);
      for (const k of G.bricks) solid(P, k, `${mode} ${lv}: ${k.kind}`);
    }
  }
});
test('капсула любых пропорций — выпуклая и нужного размера', () => {
  const { P } = game(1);
  for (const [w, h] of [[60, 20], [30, 30], [30.4, 30], [30, 30.4], [25, 36], [10, 40]]) {
    const v = P.pill(w, h), xs = v.filter((_, i) => i % 2 === 0), ys = v.filter((_, i) => i % 2);
    solid(P, { local: v }, `${w} × ${h}`);
    assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - w) < 2 && Math.abs(Math.max(...ys) - Math.min(...ys) - h) < 2, `${w} × ${h}`);
  }
});

test('на телефоне рыбки крупнее — и мяч достают дальше: и ртом, и хвостом', () => {
  // Сколько точек вокруг золотой рыбки, где она поймает или отобьёт падающий мяч (мяч везде одного размера)
  const reach = (big, side) => {
    const AK = game(3, { water: true }), G = AK.G;
    G.big = big; G.newGame(3, false, 1, 'classic'); frames(G, 2);
    G.state = 'play';
    const f = G.fishes.find(o => ('yaw' in o) === side), b = G.balls[0];
    f.left = 20; f.gold = 1;
    let n = 0;
    for (let x = -130; x <= 130; x += 5) for (let y = -90; y <= 90; y += 5) {
      const c = Object.assign(Object.create(Object.getPrototypeOf(f)), f, { role: null, hold: null, saves: 0 }); // пробует копия: сама рыбка не сдвинется
      Object.assign(b, { x: f.x + x, y: f.y + y, r: 9, vx: 0, vy: 300, stuck: false, bub: null, rise: false });
      G.balls = [b];
      c.update(1e-6);
      if (c.hold || c.saves) n++;
    }
    return n;
  };
  for (const side of [true, false]) {
    const small = reach(false, side), large = reach(true, side);
    assert.ok(small > 20, 'ловит и обычная: ' + small);
    assert.ok(large > small * 1.25 && large < small * 1.9, `${side ? 'ртом' : 'хвостом'}: ${small} → ${large}`);
  }
});
