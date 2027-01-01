'use strict';
// node --test tests/geode-plan.test.cjs — порядок сюрпризов «Жеоды» (geode-tricks.js): целая игра робота от первого удара до пробуждения
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, STEP } = require('./geode-lab.cjs');

test('порядок: пять разных сюрпризов по одному, между ними тишина, обрыв и кристаллы — в конце', () => {
  const { G, g, Z, s, secs, kill } = start(3), log = [];
  let now = null, t = 0;
  // робот выбивает кусок каждые 2,6 с, снизу вверх, но кристаллы — последними
  const list = Z.CELLS.filter(c => !Z.HOT.includes(c.i) && c.i !== Z.STAR).sort((a, b) => (a.layer === 2) - (b.layer === 2) || b.y - a.y).map(c => c.i);
  for (let i = 0; t < 420 && !g.wake; t += STEP, i++) {
    if (i % 156 === 0) { const k = list.find(j => g.cells[j].alive); if (k != null) kill(k); }
    secs(STEP);
    if (s.now === now) continue;
    if (now) log[log.length - 1].end = t;
    if (s.now) log.push({ kind: s.now.kind, at: t, pour: g.spill.some(l => l.pour > 0) });
    now = s.now;
  }
  const kinds = log.map(e => e.kind), gaps = log.slice(1).map((e, i) => e.at - log[i].end);
  assert.equal(kinds.length, 5, String(kinds));
  assert.equal(new Set(kinds).size, 5, 'все разные: ' + kinds);
  assert.deepEqual(kinds.slice(3), ['fall', 'ice']);
  assert.ok(log[0].at > 24.9, 'сначала тишина: ' + log[0].at);
  assert.ok(gaps.every(d => d > 13.9), 'между ними пауза: ' + gaps.map(d => d.toFixed(0)));
  assert.ok(log.every(e => !e.pour), 'пока течёт лава, ничего не начинается');
  assert.ok(G.focus);
});

test('три первых — случайные: за десять запусков бывают все шесть, а обрыв и кристаллы в жребий не попадают', () => {
  const { G, X } = start(), seen = new Set();
  for (let i = 0; i < 10; i++) { X.start(G); const list = G.geode.tricks.spare; assert.deepEqual([...list].sort(), [...X.POOL].sort()); list.slice(0, 3).forEach(k => seen.add(k)); }
  assert.equal(seen.size, 6);
  X.first = 'ore'; X.start(G); X.first = null;
  assert.equal(G.geode.tricks.spare[0], 'ore', 'ссылка ?trick= ставит его первым');
});
