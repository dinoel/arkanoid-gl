'use strict';
// node --test tests/gore.test.cjs — раны живого корабля (gore.js): одна рана из соседних клеток, кровь и кислота, потёки, плёнка, дыра на месте пуповины
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const STEP = 1 / 60;
function hive(zone = null, seed = 4, big = true, kind = 'hive') {
  const AK = game(seed, { water: true }), G = AK.G; AK.Body.from = zone && { ship: 'hive', zone }; AK.Fleet.kind = () => kind; G.big = big; G.newGame(seed, false, 1, 'mine'); const m = G.mine, b = G.balls[0]; m.guns.next = 1e9;
  const step = n => { for (let i = 0; i < n; i++) { G.lives = 3; G.state = 'play'; G.dry = 0; Object.assign(b, { stuck: false, grip: null, x: 24, y: 760, vx: 0, vy: -1, idle: 0 }); G.update(STEP); } };
  for (let i = 0; i < 30; i++) { m.scroll += 6; if (i % 6 === 5) step(1); } const q = m.pods[0], cells = f => q.bricks.filter(k => k.alive && k.flesh && !k.gun && (!f || f(k)));
  const crack = (n, dir = 1) => { const list = cells().sort((a, b) => dir * (a.bx - b.bx)).slice(0, n); for (const k of list) G.destroyBrick(k, 0, 60, 300); return list; };
  return { AK, G, m, q, step, cells, crack, X: AK.Gore, S: m.flesh.gore };
}
const near = (s, x, y) => { const i = Math.floor((x - s.x0) / s.sx), j = Math.floor((y - s.y0) / s.sy); return s.d[j * 80 + i]; };
const spot = (q, k) => [k.bx - q.x, k.by - q.y];

test('сломал клетку — на её месте рана, целые соседи не тронуты; соседние раны сливаются в одну', () => {
  const o = hive('brain'), all = o.cells().length, dead = o.crack(6); o.step(60); const s = o.q.sore; assert.ok(s && s.cells.length === 6 && o.cells().length === all - 6);
  for (const k of dead) assert.ok(near(s, ...spot(o.q, k)) > 6, 'в середине клетки глубоко'); for (const k of o.cells()) if (dead.every(d => Math.hypot(d.bx - k.bx, d.by - k.by) > d.rad + k.rad + 20)) assert.ok(near(s, ...spot(o.q, k)) < 0, 'целая — не рана');
  const pair = dead.flatMap(a => dead.map(b => [a, b])).filter(([a, b]) => a !== b).sort((x, y) => Math.hypot(x[0].bx - x[1].bx, x[0].by - x[1].by) - Math.hypot(y[0].bx - y[1].bx, y[0].by - y[1].by))[0], [ax, ay] = spot(o.q, pair[0]), [bx, by] = spot(o.q, pair[1]);
  for (let u = 0; u <= 1; u += 0.1) assert.ok(near(s, ax + (bx - ax) * u, ay + (by - ay) * u) > 0, 'между соседними перемычки нет');
  // чем больше сломано, тем шире
  const area = () => s.d.reduce((n, d) => n + (d > 0), 0), was = area(); o.crack(3); o.step(40); assert.ok(area() > was * 1.2); for (const v of s.d) assert.ok(Number.isFinite(v));
});

test('рана раскрывается за доли секунды, потом подсыхает', () => {
  const o = hive('heart'), [k] = o.crack(1); o.step(2); const s = o.q.sore, at = () => near(s, ...spot(o.q, k)), early = at(); o.step(40); assert.ok(at() > early + 5); const wet = () => { let n = 0; for (let i = 1; i < s.px.length; i += 4) n = Math.max(n, s.px[i]); return n; }, a = wet(); assert.ok(a > 200); o.step(60 * 14); assert.ok(wet() < a * 0.5, 'подсохла: ' + wet());
});

test('из раны течёт: сначала сильно, потом слабее; из слизи — кислота, из мышцы — кровь, из кости почти ничего', () => {
  const o = hive('brain'); o.crack(6); o.step(70); const s = o.q.sore, sum = () => s.taps.reduce((n, e) => n + e.f, 0), long = () => Math.max(...s.taps.flatMap(e => e.len)), a = sum(), l = long(); assert.ok(s.taps.length > 1 && s.taps.length <= 8 && a > 0.8 && l > 50, [s.taps.length, a, l]); o.step(60 * 20); assert.ok(sum() < a * 0.4 && long() < l * 0.6, 'стихает'); assert.ok(sum() > 0, 'но ещё сочится');
  const juice = t => { for (let seed = 1; seed < 30; seed++) for (const zone of [null, 'stomach', 'heart', 'brain']) { const o = hive(zone, seed), k = o.m.pods.flatMap(q => q.bricks).find(k => k.alive && k.tissue === t && !k.gun); if (!k) continue; o.G.destroyBrick(k, 0, 0, 300); const c = k.pod.sore.cells.at(-1); return [c.acid, c.flow]; } return assert.fail(t); };
  assert.ok(juice('slime')[0] > 0.7 && juice('muscle')[0] < 0.1 && juice('bone')[1] < 0.3 * juice('muscle')[1]);
});

test('кровь пачкает стену и сохнет, новая стена сверху чистая; капли красят воду, и облака расплываются', () => {
  const o = hive('brain'); o.crack(7); o.step(120); const { S, X } = o, red = () => S.b.reduce((n, v) => n + (v > 0.2), 0), a = red(); assert.ok(S.used && a > 150, 'пятен ' + a); for (const v of S.wet) assert.ok(v >= 0 && v <= 1); assert.ok(S.sea.length > 0 && S.sea.length <= 23); assert.equal(S.wall.length, X.W * X.H * 4);
  const q = o.q; o.m.pods = []; o.step(60 * 30); assert.equal(S.sea.length, 0, 'вода очистилась'); assert.ok(S.wet.every(v => v < 0.2), 'потёки высохли'); void q;
  S.b.fill(1); o.m.scroll += 400; o.step(1); const row = y => ((Math.floor(y / X.CELL) % X.H) + X.H) % X.H; assert.equal(S.b[row(-o.m.scroll + 20) * X.W + 80], 0);
});

test('по краю — лохмотья сверху, струи снизу, осколки у кости; всё на краю раны, а не посередине', () => {
  let rags = 0, bones = 0, hung = 0, taps = 0, low = 0; for (let seed = 1; seed < 7; seed++) for (const zone of ['stomach', 'heart', 'brain']) {
    const o = hive(zone, seed); o.crack(5, seed % 2 ? 1 : -1); o.step(30); const s = o.q.sore; if (!s) continue; rags += s.rags.length; bones += s.shards.length; assert.ok(s.rags.length <= 6 && s.flaps.length <= 13 && s.taps.length <= 8);
    for (const e of s.taps) { taps++; low += o.X.deep(s, e.x, e.y - 16) > o.X.deep(s, e.x, e.y + 16); assert.ok(o.X.deep(s, e.x, e.y) < 9, 'на краю'); } for (const r of s.rags) hung += o.X.deep(s, r.x, r.y + 16) > o.X.deep(s, r.x, r.y - 16); // с боков — поровну
  } assert.ok(rags > 20 && bones > 4, [rags, bones]); assert.ok(low > taps * 0.85, `с нижнего края ${low} из ${taps}`); assert.ok(hung > rags * 0.8, `с верхнего края ${hung} из ${rags}`);
});

test('личинка затягивает рану плёнкой, и под ней почти не течёт; порвали пуповину — в стене дыра, и сама пуповина раной не становится', () => {
  const o = hive('brain'); o.crack(5); o.step(60); const s = o.q.sore, e = s.taps.slice().sort((a, b) => b.f - a.f)[0], f = e.f, [x, y] = o.X.at(o.q, e.x, e.y - 8); for (let i = 0; i < 240; i++) { o.X.knit(o.q, x, y, STEP); o.step(1); } assert.ok(s.film.some(v => v > 0.9)); assert.ok(e.f < f * 0.2, `${f} → ${e.f}`);
  const n = s.cells.length, k = o.q.beams[0]; o.G.destroyBrick(k, 0, 0, 300); o.step(5); assert.equal(s.cells.length, n); assert.equal(o.S.holes.length, 1); assert.ok(Math.abs(o.S.holes[0].x - k.hook.x) < 1 && o.S.roots.length === 3); o.step(60 * 30); assert.equal(o.S.roots.length, 0); assert.equal(o.X.pit().length, 80 * 80 * 4);
});

test('мест на листе хватает, упавший орган своё освобождает; на других кораблях ран нет', () => {
  const o = hive(null); const seen = new Set(); for (let i = 0; i < 40; i++) { for (const q of o.m.pods) { const k = q.bricks.find(k => k.alive && k.flesh && !k.gun); if (k) o.G.destroyBrick(k, 0, 0, 300); if (q.sore) { assert.ok(q.sore.slot >= 0 && q.sore.slot < o.X.SLOTS); seen.add(q.sore.slot); } } const used = o.m.pods.filter(q => q.sore).map(q => q.sore.slot); assert.equal(new Set(used).size, used.length); o.m.scroll += 30; o.step(4); } assert.ok(seen.size > 1);
  const f = hive(null, 4, true, 'freighter'); for (const k of f.m.pods[0].bricks.slice(0, 4)) f.G.destroyBrick(k, 0, 0, 300); f.step(30); assert.ok(f.m.pods.every(q => !q.sore) && !f.S.used);
});

// Орган сорвался
const cut = o => { const { G, q } = o; for (const k of q.beams) if (k.alive) G.destroyBrick(k, 0, 0, 300); };
test('орган сорвался — на стене остаётся рана по его форме: она стоит на месте, а кусок падает; жилы рвутся, сначала хлещет, потом подсыхает', () => {
  for (const zone of ['stomach', 'heart', 'brain']) {
    const o = hive(zone), { q, m, S, X } = o; o.crack(3); o.step(60); const was = q.sore, all = q.bricks.filter(k => k.local && !k.gun), pts = all.map(k => X.at(q, k.bx - q.x, k.by - q.y)); assert.equal(S.scars.length, 0); cut(o); o.step(2);
    assert.equal(q.mode, 'creak'); assert.equal(S.scars.length, 1, 'рана открывается, пока орган ещё скрипит'); const s = S.scars[0], w = s.sore; assert.equal(w, was, 'прежняя рана перешла на стену'); assert.equal(q.sore, null); assert.equal(w.cells.length, all.length); assert.ok(w.slot >= X.FIRST && w.slot <= X.LAST); assert.ok(s.ties.length > 5 && s.veins.length > 0);
    o.step(45); assert.equal(q.mode, 'fall'); const x = s.x + s.dx, y = s.y + s.dy, fell = q.dy; let ties = s.ties.length, n = 0; for (let i = 0; i < 20; i++) { o.step(1); if (s.ties.length < ties) n++; ties = s.ties.length; } assert.ok(q.dy > fell + 20, 'падает'); assert.ok(s.x + s.dx === x && s.y + s.dy === y, 'рана не сдвинулась');
    o.step(50); assert.equal(s.ties.length, 0, 'все жилы порвались'); void n; const deep = (px, py) => { const dx = px - s.x - s.dx, dy = py - s.y - s.dy, lx = dx * s.c + dy * s.s, ly = -dx * s.s + dy * s.c; return near(w, lx, ly); }; for (const [px, py] of pts) assert.ok(deep(px, py) > 6, `${zone}: глубоко там, где была клетка`);
    const sum = () => w.taps.reduce((a, e) => a + e.f, 0), a = sum(); assert.ok(a > 1.5 && w.taps.length <= 12 && w.flaps.length <= 20, [a, w.taps.length, w.flaps.length]); m.scroll -= 300; o.step(60 * 20); assert.ok(sum() < a * 0.25, `${zone}: стихла ${a} → ${sum()}`); let wet = 0; for (let i = 1; i < w.px.length; i += 4) wet = Math.max(wet, w.px[i]); assert.ok(wet < 90, 'подсохла'); for (const v of w.d) assert.ok(Number.isFinite(v));
  }
});

test('разбитый до последней клетки орган оставляет свою рану на стене; ушла вниз — место на листе свободно', () => {
  const o = hive('brain'), { q, m, G, S } = o; o.crack(99); for (const k of q.bricks.slice()) if (k.alive) G.destroyBrick(k, 0, 0, 300); const s = q.sore, age = () => s.cells[0].t; o.step(3); assert.equal(S.scars.length, 1); assert.equal(S.scars[0].sore, s); assert.ok(!S.scars[0].ties.length && !S.scars[0].shred); const a = age(); o.step(60); assert.ok(age() > a + 0.9, 'та же рана, заново не открывается');
  m.scroll += 1400; o.step(3); assert.equal(S.scars.length, 0);
});

test('сердце бьёт из порванных сосудов толчками, и всё слабее', () => {
  const o = hive('heart'), { m, AK } = o, drops = () => { m.flesh.goo.length = 0; AK.Gore.throb(o.G); return m.flesh.goo.length; }; cut(o); o.step(60); const a = drops(); assert.ok(a >= 4, 'капель за удар ' + a); o.step(60 * 7); const b = drops(); assert.ok(b < a && b > 0, `${a} → ${b}`); o.step(60 * 3); assert.equal(drops(), 0);
});

test('рана на стене не меняет, как орган падает, и мяч её не чувствует; места разные, на других кораблях её нет', () => {
  const path = bare => { const o = hive('stomach'), { q, AK } = o; if (bare) AK.Gore.tear = () => {}; cut(o); const L = []; for (let i = 0; i < 70; i++) { o.step(1); L.push([q.mode, q.dx.toFixed(3), q.dy.toFixed(3), q.a.toFixed(4)].join()); } return L; }; assert.deepEqual(path(false), path(true));
  const o = hive('stomach'), { G, m, S, X } = o; for (const q of m.pods.slice()) for (const k of q.beams) if (k.alive) G.destroyBrick(k, 0, 0, 300); o.step(90); assert.ok(S.scars.length > 2); const slots = S.scars.map(s => s.sore.slot); assert.equal(new Set(slots).size, slots.length); assert.ok(slots.every(v => v >= X.FIRST && v <= X.LAST));
  // корабль разбит, на подходе следующий: раны тонут вместе со старым
  m.old = { top: m.hullTop, bow: m.bow, gore: S }; m.flesh = AK_fresh(o); assert.equal(X.scars(m).length, slots.length);
  const f = hive(null, 4, true, 'freighter'); for (const k of f.q.beams) if (k.alive) f.G.destroyBrick(k, 0, 0, 300); f.step(60); assert.equal(f.S.scars.length, 0);
});
const AK_fresh = o => o.AK.Flesh.fresh();
