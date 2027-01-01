'use strict';
// node --test tests/disco-works.test.cjs — механизм внутри зеркального шара (disco-works.js): шестерни сцеплены, тела целые
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const TAU = Math.PI * 2, W = game(3, { water: false }).DiscoWorks, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const kind = p => ({ big: 0, mid: 1, pin: 2 })[p.body.slice(0, 3)];
const pairs = [];
for (const [i, a] of W.PLAN.entries()) for (const b of W.PLAN.slice(i + 1)) { const angle = Math.acos(Math.max(-1, dot(a.z, b.z))), touch = W.ANGLES[kind(a)] + W.ANGLES[kind(b)]; if (Math.abs(angle - touch) < 1e-6) pairs.push([a, b]); else assert.ok(angle > touch + 0.01, `${a.body} и ${b.body} врезаются друг в друга`); }

test('каждая большая шестерня держит четыре средних и четыре малых, лишних нет', () => {
  assert.equal(W.PLAN.length, 26);
  assert.equal(pairs.length, 6 * 8);
  for (const p of W.PLAN) assert.equal(pairs.filter(q => q.includes(p)).length, kind(p) === 0 ? 8 : kind(p) === 1 ? 3 : 2, p.body);
});

test('зубья попадают во впадины при любом повороте', () => {
  // где у колеса соседний зуб, если смотреть из точки касания: 0 — зуб ровно в ней, 0.5 — впадина. Нуль больших — зуб, остальных — впадина
  const phase = (p, to, run) => { const n = W.TEETH[kind(p)], a = Math.atan2(dot(to, p.y), dot(to, p.x)) - run * p.turn, u = a / TAU * n + (kind(p) ? 0.5 : 0); return u - Math.floor(u); };
  for (const run of [0, 0.013, 0.7, 5.31, 100.2]) for (const [a, b] of pairs) {
    const sum = phase(a, b.z, run) + phase(b, a.z, run), off = Math.abs(sum - 0.5 - Math.round(sum - 0.5)); // навстречу друг другу: один идёт вперёд, другой назад
    assert.ok(off < 1e-6, `${a.body} — ${b.body}, поворот ${run}: мимо на ${off.toFixed(3)} зуба`);
  }
});

test('тела строятся: без дыр в числах, нормали единичные, всё помещается в шар и в точность вершин', () => {
  const all = W.build(); let count = 0;
  for (const p of W.PLAN) assert.ok(all[p.body], p.body);
  for (const [name, q] of Object.entries(all)) {
    assert.ok(q.ix.length > 0 && q.ix.length % 3 === 0, name); count += q.ix.length / 3;
    const n = q.v.length / 7; assert.ok(q.ix.every(i => i >= 0 && i < n), name);
    for (let i = 0; i < q.v.length; i += 7) {
      const at = q.v.slice(i, i + 3), nr = q.v.slice(i + 4, i + 7);
      assert.ok(at.every(c => Math.abs(c) < 32767 / 32000), `${name}: вершина за краем`);
      assert.ok(Math.abs(Math.hypot(...nr) - 1) < 1e-6, `${name}: нормаль`);
    }
  }
  assert.ok(count < 80000, `треугольников ${count}`);
});
