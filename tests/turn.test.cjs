'use strict';
// node --test tests/turn.test.cjs — развороты: никто не переворачивается плоской картонкой. Все поворачиваются через анфас:
// хвост идёт за головой, тело остаётся толстым, а по дороге ничего не прыгает
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');
const DT = 1 / 120;

const area = v => { let s = 0; for (let i = 0, n = v.length; i < n; i += 2) { const j = (i + 2) % n; s += v[i] * v[j + 1] - v[j] * v[i + 1]; } return Math.abs(s) / 2; };
const span = v => { let a = Infinity, b = -Infinity; for (let i = 0; i < v.length; i += 2) { a = Math.min(a, v[i]); b = Math.max(b, v[i]); } return b - a; };

test('разворот плавный: трогается с места, не проскакивает цель, а хвост отстаёт от головы', () => {
  const { U } = game(1), o = { yaw: 0, yt: 0, yv: 0 };
  let late = 0, last = 0, front = false;
  for (let i = 0; i < 240; i++) {
    U.swing(o, Math.PI, 6.5, DT);
    assert.ok(o.yaw >= last - 1e-9 && o.yaw <= Math.PI + 1e-6, 'идёт только вперёд');
    assert.ok(o.yaw - last < 0.07, 'без скачков'); assert.ok(o.yt <= o.yaw + 1e-9);
    last = o.yaw; late = Math.max(late, o.yaw - o.yt); front ||= Math.abs(o.yaw - Math.PI / 2) < 0.05;
  }
  assert.ok(front, 'посередине — лицом к нам');
  assert.ok(late > 0.3, 'хвост отстаёт'); assert.ok(Math.PI - o.yaw < 0.01 && Math.PI - o.yt < 0.01, 'и догоняет');
});

for (const kind of ['angler', 'nautilus', 'galleon']) test(`${kind}: в развороте объёмный, анфас узкий, но не линия`, () => {
  const AK = game(4), G = AK.G;
  AK.Boss.only = kind; G.newGame(7, true, 4); frames(G, 3);
  const bs = G.boss, tr = bs.turn, hard = () => bs.parts.filter(k => k.alive && !k.circle);
  const wide = () => { const xs = hard().flatMap(k => Array.from(k.world).filter((_, i) => i % 2 === 0)); return Math.max(...xs) - Math.min(...xs); };
  const full = wide();
  let front = null, turns = 0, side = Math.cos(tr.yaw) > 0;
  for (let i = 0; i < 40 * 120 && turns < 2; i++) {
    G.balls.length = 1; Object.assign(G.balls[0], { x: 40, y: 860, vx: 0, vy: -1, w: 0 }); G.lives = 5;
    const was = tr.yaw;
    G.update(DT);
    assert.ok(Math.abs(tr.yaw - was) < 0.12, 'без скачков');
    if (bs.dying) break;
    const f = Math.cos(tr.yaw);
    if (Math.abs(f) < 0.1 && !front) {
      front = wide() / full;
      for (const k of hard()) {
        assert.ok(k.local.every(Number.isFinite) && area(k.local) > 12, `${k.boss}: кирпич не схлопнулся (${area(k.local).toFixed(1)})`);
        assert.ok(span(k.local) > 3, `${k.boss}: у кирпича есть толщина`);
        for (let j = 0; j < k.local.length; j += 2) assert.ok(Math.hypot(k.local[j], k.local[j + 1]) < k.rad + 1.5, `${k.boss}: круг столкновений охватывает кирпич`);
      }
      assert.ok(new Set(hard().map(k => Math.round(k.deep))).size > 4, 'ближние кирпичи отделены от дальних');
    }
    if (Math.abs(f) > 0.9 && f > 0 !== side) { side = f > 0; turns++; }
  }
  assert.ok(turns >= 1, 'развернулся');
  assert.ok(front > 0.14 && front < 0.75, `анфас занимает ${front} ширины сбоку`);
});

test('конница поворачивается через анфас, волной по шеренге, и стоит чуть лицом к нам', () => {
  const AK = game(3), G = AK.G;
  G.newGame(3, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'cavalry')), 'puzzle');
  const c = G.cav, flips = [];
  let faced = 0;
  for (let i = 0; i < 26 * 120; i++) {
    c.lull = 9; G.lives = 5;
    const was = c.units.map(u => [u, u.yaw]);
    G.update(DT);
    for (const [u, y] of was) {
      assert.ok(Math.abs(u.yaw - y) < 0.12, 'без скачков');
      if (Math.cos(y) > 0 !== Math.cos(u.yaw) > 0) flips.push(i);
    }
    if (c.phase === 'fight') faced = Math.max(faced, ...c.units.map(u => Math.sin(u.yaw)));
  }
  assert.ok(flips.length > 6, 'повороты были: ' + flips.length);
  assert.ok(faced > 0.95, 'проходят через анфас');
  assert.ok(new Set(flips).size > flips.length * 0.4, 'не все в один миг');
});

test('панцирник поворачивает плавно и выгибается вслед за головой', () => {
  const AK = game(5), G = AK.G;
  G.newGame(5, false, 5, 'classic'); frames(G, 1); G.state = 'play';
  const m = AK.Ufo.spawn(G, 'trilo', 360, 500);
  let bend = 0, moved = 0;
  for (let i = 0; i < 12 * 120; i++) {
    Object.assign(G.balls[0], { x: 40, y: 860, vx: 0, vy: -1, w: 0, stuck: false }); G.lives = 5;
    const was = m.tilt, tv = m.tv;
    G.update(DT);
    assert.ok(Math.abs(m.tilt - was) < 0.16, 'без скачков'); assert.ok(Math.abs(m.tv - tv) < 3.5, 'разгоняется постепенно');
    bend = Math.max(bend, Math.abs(m.tilt - m.trail)); moved += Math.abs(m.tilt - was);
  }
  assert.ok(moved > 1, 'поворачивал'); assert.ok(bend > 0.15 && bend < 3.2, 'тело гнётся: ' + bend.toFixed(2));
});
