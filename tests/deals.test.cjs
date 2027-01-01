'use strict';
// node --test tests/deals.test.cjs — раздачи головоломок (deals.js): каждая собирается, решается и укладывается в норму
// бросков; новая — только после победы; запись переживает перезапуск.
const test = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const AK = game(1), { G, P, Deals } = AK, IDS = Object.keys(Deals.DEAL), levels = Array.from(AK.Levels);
const open = (id, salt, won, seed = 3) => {
  if (salt != null) Deals.set(id, salt, won);
  G.newGame(seed, false, AK.Puzzle.levelOf(levels.findIndex(l => l.focus.id === id)), 'puzzle');
  return G;
};
// Что лежит на поле — одной строкой
const map = () => G.bricks.map(k => [k.kind, Math.round(k.x), Math.round(k.y), Math.round(k.ang * 50), JSON.stringify(k.motion), k.gear?.base].join()).sort().join('|') +
  G.puzzle.portals.map(p => [p.x, p.y, p.pair].join()).join('|') + (G.puzzle.code?.order || '');

test('у всех головоломок, кроме трёх самых длинных, есть раздачи', () => {
  const none = levels.map(l => l.focus.id).filter(id => !Deals.DEAL[id]);
  assert.deepEqual(none.sort(), ['cavalry', 'disco', 'geode']);
});

test('каждая раздача собирается: в поле, ничего ни на что не налезает, есть цель и норма бросков', () => {
  for (const id of IDS) for (let salt = 0; salt < 26; salt++) {
    open(id, salt, salt % 7);
    const name = `${id}, раздача ${salt}`, still = G.bricks.filter(k => k.kind !== 'statue');
    assert.ok(AK.Puzzle.remaining(G) > 0, name + ': есть цель');
    if (id !== 'clocktower') assert.ok(G.puzzle.par >= 4 && G.puzzle.par <= 40, `${name}: норма ${G.puzzle.par}`);
    for (const k of still) for (let i = 0; i < k.world.length; i += 2) {
      assert.ok(k.world[i] > G.L - 9 && k.world[i] < G.R + 9 && k.world[i + 1] > G.T - 9 && k.world[i + 1] < 700, `${name}: ${k.kind} за полем (${k.world[i] | 0}, ${k.world[i + 1] | 0})`);
    }
    if (id === 'clocktower') continue; // этажи сменяют друг друга: tests/tower.test.cjs
    for (let a = 0; a < still.length; a++) for (let b = a + 1; b < still.length; b++) {
      const A = still[a], B = still[b];
      if (A.motion && A.motion === B.motion || Math.abs(A.x - B.x) > A.rad + B.rad || Math.abs(A.y - B.y) > A.rad + B.rad || A.circle || B.circle) continue;
      assert.ok(!P.overlap(A.world, B.world, 0), `${name}: ${A.kind} (${A.x | 0}, ${A.y | 0}) и ${B.kind} (${B.x | 0}, ${B.y | 0})`);
    }
  }
});

test('раздача держится, пока не победишь; соль и число побед задают её целиком, сид партии — нет', () => {
  for (const id of IDS) {
    if (id === 'clocktower') continue; // этажи башни строит tower.js
    open(id, 0); const first = map();
    open(id, null, null, 77);
    assert.equal(map(), first, id + ': проиграл — раздача та же');
    const seen = new Set([first]);
    for (let salt = 1; salt < 9; salt++) { open(id, salt, 1); seen.add(map()); }
    assert.ok(seen.size > 6, `${id}: разных из девяти — ${seen.size}`);
  }
});

test('победа: счётчик растёт, раздача меняется, в норму — точная победа; запись читается обратно, мусор — нет', () => {
  const AK = game(2), D = AK.Deals;
  assert.equal(D.won('geode', 5, 9), false, 'без раздач и считать нечего');
  assert.equal(D.won('safe', 9, 9), true);
  const a = { ...D.of('safe') };
  assert.ok(a.won === 1 && a.sharp === 1 && a.salt > 0);
  assert.equal(D.won('safe', 10, 9), false, 'на бросок больше');
  const b = D.of('safe');
  assert.ok(b.won === 2 && b.sharp === 1 && b.salt !== a.salt);
  const saved = JSON.parse(JSON.stringify(D.list)), next = game(3).Deals;
  next.load({ ...saved, twins: { won: -4, salt: 'x', sharp: 1e9 }, nothing: { won: 3 } }, id => id === 'fuse');
  assert.deepEqual({ ...next.of('safe') }, { ...b });
  assert.deepEqual({ ...next.of('twins') }, { won: 0, salt: 0, sharp: 0 });
  assert.equal(next.list.nothing, undefined);
  assert.ok(next.of('fuse').salt > 0, 'пройденная до появления раздач — сразу по-новому');
  assert.equal(next.of('bells').salt, 0, 'а непройденная — с первой раздачи');
});

test('у раздачи есть решение, и норма бросков его вмещает', () => {
  for (let salt = 0; salt < 40; salt++) {
    const n = salt % 6;
    open('safe', salt, n);
    const S = Deals.safe, bolts = G.puzzle.plan, s = { p: bolts.map(b => b.pos), h: 7, c: 1 };
    assert.ok(S.cost(bolts, s) < G.puzzle.par, `сейф ${salt}`);
    open('eclipse', salt, n);
    const p = G.puzzle.plan;
    assert.ok(Deals.eclipse.cost(p, { o: 0, i: 0, h: (2 << p.hearts.length) - 1 }) < G.puzzle.par, `затмение ${salt}`);
    open('locks', salt, n);
    const w = Deals.scales(G.puzzle.plan);
    assert.ok(w.c >= 1 && w.c + 2 < G.puzzle.par, `весы ${salt}: ${w.c}`);
    open('dipper', salt, n);
    const L = G.puzzle.code.lamps;
    assert.ok(Deals.lights(L.map(k => k.pz.links), L.map(k => k.pz.lit)).length + 2 <= G.puzzle.par, `созвездие ${salt}`);
    open('wormholes', salt, n); // по норам можно дойти до каждой комнаты с сердцем
    const pairs = G.puzzle.plan, seen = new Set([-1]);
    for (let j = 0; j < 9; j++) for (const [a, b] of pairs) if (seen.has(a) || seen.has(b)) seen.add(a).add(b);
    for (const k of [...G.focus.hearts, G.focus.gem]) if (k.y < 270) assert.ok(seen.has([142, 282, 424, 564].filter(x => k.x > x).length), `норы ${salt}: до (${k.x | 0}, ${k.y | 0}) не добраться`);
  }
});

test('тупиков нет: как бы игрок ни сдвинул механизмы, из любого положения головоломка решается', () => {
  // обойти всё, куда можно прийти; дойти до конца должно быть можно отовсюду
  const everywhere = (start, key, next, done, name) => {
    const all = new Map([[key(start), start]]), back = new Map();
    for (const s of all.values()) for (const q of next(s)) {
      const k = key(q);
      if (!all.has(k)) all.set(k, q);
      if (!back.has(k)) back.set(k, []);
      back.get(k).push(key(s));
    }
    const good = [...all].filter(([, s]) => done(s)).map(([k]) => k), seen = new Set(good);
    for (const k of good) for (const q of back.get(k) || []) if (!seen.has(q)) { seen.add(q); good.push(q); }
    assert.equal(seen.size, all.size, `${name}: положений ${all.size}, из ${all.size - seen.size} выхода нет`);
  };
  for (let salt = 0; salt < 60; salt++) {
    const n = salt % 7;
    open('safe', salt, n);
    const S = Deals.safe, bolts = G.puzzle.plan;
    everywhere({ p: bolts.map(b => b.pos), h: 7, c: 1 }, S.key, s => S.moves(bolts, s).map(m => m.to), S.done, `сейф ${salt}/${n}`);
    open('mirrors', salt, n);
    const goals = G.puzzle.plan, far = Deals.mirrors.table(goals);
    for (let o = 0; o < 256; o++) for (let h = 1; h < 1 << goals.length; h++) assert.ok(far(o, h) < 99, `зеркала ${salt}/${n}: из ${o}, ${h}`);
    if (salt > 12) continue;
    open('foundry', salt, n);
    const F = Deals.foundry;
    everywhere({ t: 0, m: G.puzzle.plan.all }, F.key, s => F.moves(s).map(m => m.to), F.done, `литейная ${salt}`);
    open('eclipse', salt, n);
    const p = G.puzzle.plan, E = Deals.eclipse;
    everywhere({ o: 0, i: 0, h: (2 << p.hearts.length) - 1 }, s => ((s.o % 8) + 8) % 8 + ',' + ((s.i % 6) + 6) % 6 + ',' + s.h, s => E.moves(p, s).map(m => m.to), E.done, `затмение ${salt}`);
  }
});

test('луч и мяч идут одним путём на любой раздаче', () => {
  let all = 0;
  for (const id of IDS) {
    if (id === 'clocktower') continue; // tests/tower.test.cjs
    let bad = 0;
    for (let j = 0; j < 12; j++) {
      open(id, 200 + j, j % 6, 3 + j);
      for (const p of G.puzzle.portals) p.dark = false;
      G.input.x = 60 + 600 * ((j * 0.382) % 1); frames(G, 1 + (j * 0.33) % 5);
      const { Focus } = AK, b = G.balls[0], { aim } = (Focus.begin(G, 1), G.focus);
      Focus.steer(aim, -Math.PI / 2 + 1.15 * Math.sin(j * 2.4));
      const d = Focus.trace(G, b, aim.angle, aim), [x, y] = aim.path.slice(-2), push = aim.push && { ...aim.push };
      Focus.release(G);
      if (y > 880) continue;
      const t0 = G.levelTime, trail = G.puzzle.trail.length;
      frames(G, 8, () => !b.precise || G.state !== 'play');
      all++;
      if (Math.hypot(b.x - x, b.y - y) > 40 || Math.abs(G.levelTime - t0 - d / G.targetSpeed()) > 0.08) { bad++; continue; }
      // обещал сдвинуть — сдвинул (вскользь по самому краю бывает и мимо, но след остаётся почти всегда)
      if (push && !push.stuck && push.type !== 'weight') assert.ok(G.puzzle.trail.length > trail, `${id} ${j}: ${push.type} не сдвинулся`);
    }
    assert.ok(bad < 2, `${id}: мимо обещанного ${bad} раз из 12`);
  }
  assert.ok(all > 150, 'бросков ' + all);
});
