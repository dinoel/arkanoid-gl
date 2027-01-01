'use strict';
// node --test tests/splash.test.cjs — удар воды (splash.js): вода не проходит сквозь кирпич, у стены поворачивает вдоль неё,
// ломает — и рвётся в пролом, несёт обломки, падает в море. Правила водомёта — pump.test.cjs.
const test = require('node:test'), assert = require('node:assert/strict');
const { play, frames, park } = require('./headless.cjs');

// Море на 155 px выше начала, ракетка в точке x. keep(k) — какие кирпичи оставить
function sea(level, x = 360, keep = null) {
  const { AK, G } = play(level), W = AK.Water;
  if (G.ufo) G.ufo.wait = 1e9;
  if (keep) for (const k of G.bricks) k.alive = keep(k);
  G.input.x = x; W.level = W.levelT = 745;
  frames(G, 1, () => park(G)); W.level = W.levelT = 745;
  return { AK, G, S: AK.Splash, q: G.pump };
}
// Залп; each — каждый кадр, пока вода бьёт
const shoot = (s, secs, each) => { assert.ok(s.AK.Pump.fire(s.G)); frames(s.G, secs, () => { park(s.G); each && each(); }); };
const inside = (k, x, y) => { const v = k.world, n = v.length; let c = false; for (let i = 0, j = n - 2; i < n; j = i, i += 2) if ((v[i + 1] > y) !== (v[j + 1] > y) && x < v[i] + (y - v[i + 1]) / (v[j + 1] - v[i + 1]) * (v[j] - v[i])) c = !c; return c; };
// Плита над ракеткой, которую не сломать
function slab(s, hw = 150, y = 380) {
  const k = s.G.bricks.find(b => !b.circle && b.kind === 'normal'), v = [-hw, -12, hw, -12, hw, 12, -hw, 12];
  Object.assign(k, { local: v, inset: v, n: 4, world: new Float64Array(8), worldIn: new Float64Array(8), rad: hw + 10, motion: null, bang: 0, ang: 0 });
  s.G.more = s.G.wave = null; // без второй стены: она бы её сдвинула
  return () => { for (const b of s.G.bricks) b.alive = b === k; Object.assign(k, { x: 360, y, bx: 360, by: y, oy: null, hp: 99, maxHp: 99, dirty: true }); };
}

test('вода не заходит внутрь кирпичей, её числа конечны, и места ей хватает', () => {
  for (const [level, x] of [[2, 360], [5, 300], [14, 420]]) {
    const s = sea(level, x), { S, G } = s; let most = 0, bad = 0, seen = 0;
    shoot(s, 3, () => {
      most = Math.max(most, S.n);
      for (let i = 0; i < S.n; i++) {
        assert.ok(Number.isFinite(S.x[i] + S.y[i] + S.vx[i] + S.vy[i] + S.size[i] + S.air[i]), 'числа');
        assert.ok(S.x[i] > G.L && S.x[i] < G.R && S.y[i] > G.T, 'в поле');
        for (const k of G.bricks) if (k.alive && !k.ghost && Math.abs(k.x - S.x[i]) < k.rad && Math.abs(k.y - S.y[i]) < k.rad) { seen++; if (k.circle ? Math.hypot(k.x - S.x[i], k.y - S.y[i]) < k.circle - 1 : inside(k, S.x[i], S.y[i])) bad++; }
      }
    });
    assert.ok(most > 150 && most < S.MAX * 0.8, `частиц ${most}`);
    assert.ok(bad <= seen * 0.01, `уровень ${level}: внутри кирпичей ${bad} из ${seen}`);
  }
});

test('у стены поток поворачивает вдоль неё в обе стороны, почти не теряя скорости, и за неё не попадает', () => {
  const s = sea(14), put = slab(s), { S } = s; put();
  let left = 0, right = 0, over = 0, fast = 0, t = 0;
  shoot(s, 1.7, () => {
    put(); if ((t += 1 / 60) < 1.1) return;
    for (let i = 0; i < S.n; i++) {
      const dx = S.x[i] - 360, dy = S.y[i] - 392;
      if (Math.abs(dx) < 145 && dy < -14) over++;
      if (dy < 0 || dy > 25 || Math.abs(dx) < 60 || Math.abs(dx) > 140) continue;
      if (dx < 0) left++; else right++;
      if (S.vx[i] * dx > 0 && Math.abs(S.vx[i]) > 400) fast++;
    }
  });
  assert.equal(over, 0, 'за плитой сухо');
  assert.ok(left > 40 && right > 40 && left < right * 3 && right < left * 3, `влево ${left}, вправо ${right}`);
  assert.ok(fast > (left + right) * 0.7, `вдоль плиты летит ${fast} из ${left + right}`);
});

test('кирпич держит напор, трещит — и вода рвётся в пролом, унося обломки вверх', () => {
  const s = sea(5), { S, G, q } = s; let k = null, held = 0, most = 0, up = 0, through = 0;
  shoot(s, 1.6, () => {
    if (!k && q.hit?.what === 'k') k = q.hit.k;
    if (!k) return;
    if (k.alive) { held++; most = Math.max(most, k.strain || 0); return; }
    for (const d of G.debris) if (Math.abs(d.x - q.x) < 30 && d.vy < -250) up++;
    for (let i = 0; i < S.n; i++) if (S.y[i] < k.y - k.rad) through++;
  });
  assert.ok(k && !k.alive, 'сломан'); assert.ok(held >= 5, `держался кадров: ${held}`); assert.ok(most > 0.6, 'трещал: ' + most);
  assert.ok(through > 30, 'в проломе воды: ' + through); assert.ok(up > 0, 'обломки унесло');
});

test('после залпа вся вода падает в море, кирпичи отпускает и сушит', () => {
  const s = sea(2), { S, G, q } = s; let wet = 0;
  shoot(s, 4.5, () => { wet = Math.max(wet, S.damp.length); });
  assert.ok(wet > 1, 'мокрые: ' + wet);
  frames(G, 9, () => park(G));
  assert.equal(S.n, 0); assert.equal(S.m, 0); assert.equal(S.damp.length, 0); assert.equal(q.worn.length, 0);
  for (const k of G.bricks) assert.ok(!(k.strain > 0) && !(k.wet > 0));
});

test('оседающая струя тоньше пальца — числа всё равно конечны, а вода на исходе не разлетается', () => {
  for (const level of [2, 7, 14]) {
    const s = sea(level, 200), { S, G, q } = s; s.G.maybeDrop = () => {}; let fast = 0, seen = 0;
    shoot(s, 6.6, () => {
      if (q.phase !== 'off') return;
      seen = Math.max(seen, S.n);
      for (let i = 0; i < S.n; i++) { assert.ok(Number.isFinite(S.x[i] + S.y[i] + S.vx[i] + S.vy[i])); if (q.t > 1) fast = Math.max(fast, Math.hypot(S.vx[i], S.vy[i])); }
    });
    assert.ok(seen > 300, 'воды ' + seen); assert.ok(fast < 1700, 'скорость ' + fast);
  }
});

test('вода не меняет ход игры: случайные числа у неё свои', () => {
  const s = sea(14), { AK, S, G, q } = s; let calls = 0;
  shoot(s, 1.3); assert.ok(S.n > 50, 'частиц ' + S.n);
  const M = AK.U.rng.constructor('return Math')(), was = M.random; M.random = () => { calls++; return was.call(M); };
  try { for (let i = 0; i < 20; i++) S.step(G, q, 1 / 120); } finally { M.random = was; }
  assert.equal(calls, 0);
});
