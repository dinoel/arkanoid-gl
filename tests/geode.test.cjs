'use strict';
// node --test tests/geode.test.cjs — головоломка «Жеода» (geode.js): куски, опора, обвалы, жемчужина, лава и конёк
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const STEP = 1 / 60;
function start(seed = 3, water = false) {
  const AK = game(seed, { water }), G = AK.G, heard = [], scenes = [], said = [];
  for (const n of ['rock', 'quartz', 'quartzBreak', 'gold', 'creak', 'rockFall', 'shatter', 'plunge', 'heart', 'unstone', 'awake', 'clear', 'forgeBreak', 'rootSnap']) AK.A[n] = (...a) => heard.push([n, ...a]);
  AK.A.scene = (name, o) => scenes.push([name, o?.stage]);
  AK.UI.banner = s => said.push(s);
  G.newGame(seed, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'geode')), 'puzzle');
  G.update(STEP);
  const g = G.geode, Z = AK.Geode, b = G.balls[0];
  // мяч висит в стороне и не мешает
  const rest = () => { for (const q of G.balls) Object.assign(q, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; };
  const secs = (t, watch) => { for (let i = 0; i < t * 60; i++) { rest(); G.lives = 3; G.update(STEP); if (watch?.()) return true; } return false; };
  const kill = i => { while (g.cells[i].alive) G.destroyBrick(g.cells[i], 0, 0, 300); };
  return { AK, G, g, Z, b, secs, kill, heard, scenes, said, names: () => heard.map(h => h[0]) };
}
const lobe = (Z, l) => Z.CELLS.filter(c => c.lobe === l);
// Подрубить долю l: выбивать её куски от краёв трещин, пока не затрещит; keep — не трогать этот
function undercut({ g, Z, kill, secs }, l, keep = -1) {
  const out = c => c.near.filter(([j]) => Z.CELLS[j].lobe !== l).length;
  for (const c of lobe(Z, l).sort((a, b) => out(b) - out(a))) if (c.i !== keep && !g.lobes[l].creak && !g.lobes[l].gone) { kill(c.i); secs(0.05); }
}

test('чертёж: куски выпуклые, держатся за корни или за конька, статуя закрыта кристаллами', () => {
  const { AK, g, Z } = start(), { CELLS } = Z;
  assert.ok(CELLS.length >= 90, 'глыба из сотни кусков');
  for (const c of CELLS) {
    const v = c.pts, n = v.length / 2, turn = [];
    for (let i = 0; i < n; i++) { const [a, b, d] = [0, 1, 2].map(k => ((i + k) % n) * 2); turn.push(Math.sign((v[b] - v[a]) * (v[d + 1] - v[b + 1]) - (v[b + 1] - v[a + 1]) * (v[d] - v[b]))); }
    assert.ok(new Set(turn.filter(Boolean)).size === 1, 'выпуклый: ' + c.i);
    assert.ok(c.near.length > 0, 'есть соседи: ' + c.i);
  }
  assert.ok(CELLS.some(c => c.root > 0) && CELLS.some(c => c.stat));
  assert.ok(g.parts.length > 8 && g.parts.every(k => k.ghost), 'пока камень цел, до статуи не достать');
  assert.equal(CELLS.filter(c => c.layer === 2).length, g.quartz);
  assert.ok(AK.Levels.filter(l => l.look === 'geode').length === 1);
});

test('нетронутая глыба стоит, а сердце в ней бьётся', () => {
  const { g, G, secs, names } = start();
  secs(20);
  assert.equal(g.falls.length, 0);
  assert.ok(g.cells.every(k => k.alive));
  const beats = names().filter(n => n === 'heart').length;
  assert.ok(beats >= 8 && beats <= 13, 'ударов за 20 с: ' + beats);
  assert.equal(G.state, 'play');
});

test('подрубленная доля трещит, повисает на корнях, а потом падает целиком: поднимает море и оглушает ракетку', () => {
  const { AK, G, g, Z, secs, kill, names, said } = start(3, true);
  AK.Water.on = true;
  // из нижней доли выбиваем куски, пока не затрещит
  const l = [...Array(g.lobes.length).keys()].sort((a, b) => Z.center(g, b)[1] - Z.center(g, a)[1])[0];
  let hits = 0;
  for (const c of lobe(Z, l).sort((a, b) => b.near.filter(([j]) => Z.CELLS[j].lobe !== l).length - a.near.filter(([j]) => Z.CELLS[j].lobe !== l).length)) {
    if (g.lobes[l].creak > 0) break;
    kill(c.i); hits++; secs(0.05);
  }
  assert.ok(g.lobes[l].creak > 0, 'затрещала');
  assert.ok(hits >= 2 && hits <= 6, 'хватило кусков: ' + hits);
  const left = lobe(Z, l).filter(c => g.cells[c.i].alive).length;
  assert.ok(left >= 3, 'падает заметный кусок: ' + left);
  assert.ok(names().includes('creak'));
  const sea = AK.Water.level;
  assert.ok(secs(1.2, () => g.falls.some(b => b.n === left)), 'оторвалось всё, что осталось');
  assert.ok(lobe(Z, l).every(c => !g.cells[c.i].alive));
  assert.ok(said.includes('IT HANGS BY THE ROOTS'));
  const f = g.falls.find(b => b.n === left), y0 = f.y, cords = f.hang.cords;
  assert.ok(cords.length >= 2 && cords.length <= 3, 'корней: ' + cords.length);
  const cut = []; let t = 0;
  secs(8, () => { t += STEP; const n = cords.filter(c => c.cut).length; if (n > cut.length) cut.push(t); assert.ok(!f.hang || f.y < y0 + 130, 'висит, а не падает'); return !f.hang; });
  assert.equal(cut.length, cords.length, 'лопались по одному');
  assert.ok(cut[0] > 1.5 && t > 3.4, 'есть время прицелиться: ' + t.toFixed(1));
  assert.ok(names().filter(n => n === 'rootSnap').length >= cords.length);
  G.input.x = f.x;
  let hit = false;
  secs(3, () => { G.input.x = f.x; hit ||= f.hit; return f.wet > 0; });
  assert.ok(names().includes('plunge'));
  secs(1.5, () => { hit ||= f.hit; });
  assert.ok(hit, 'ракетка была внизу');
  assert.notEqual(AK.Water.level, sea, 'море поднялось');
  secs(8);
  assert.equal(g.falls.length, 0, 'утонула');
});

test('корка держит два удара: первый сбивает верх, и под ним виден слой агата, второй выбивает кусок', () => {
  const { G, g, Z, secs } = start();
  assert.equal(Z.HOT.length, 2, 'карманов с лавой — два');
  for (const layer of [0, 1]) {
    const c = Z.CELLS.find(q => q.layer === layer && q.i !== Z.STAR && !Z.HOT.includes(q.i)), k = g.cells[c.i];
    assert.equal(k.maxHp, 2);
    G.damageBrick(k, 1, k.x, k.y, 0, -400, 500, 0, 1); secs(1);
    assert.ok(k.alive && k.hp === 1 && g.skin[c.i] < 0.05, 'верх слетел: видно, что удар сделан');
    G.damageBrick(k, 1, k.x, k.y, 0, -400, 500, 0, 1);
    assert.ok(!k.alive);
  }
});

test('кусок без дороги к корням и к коньку падает сразу', () => {
  const { g, Z, secs, kill } = start();
  // кусок края: выбиваем всех соседей
  const c = Z.CELLS.filter(q => q.layer === 0 && !q.root).sort((a, b) => a.near.length - b.near.length || b.y - a.y)[0];
  for (const [j] of c.near) kill(j);
  secs(0.05);
  assert.ok(!g.cells[c.i].alive && g.falls.some(b => b.cells.some(q => q.i === c.i)));
});

test('падающую глыбу можно разбить: прицел её видит, мяч отскакивает, очки — за каждый кусок', () => {
  const { AK, G, g, Z, b, secs, kill, names } = start();
  undercut({ g, Z, kill, secs }, 4); // нижняя: под ней ничего нет
  assert.ok(secs(2, () => g.falls.some(f => f.n > 2)));
  const f = g.falls.find(q => q.n > 2);
  for (let i = 0; i < 20; i++) G.update(STEP);
  const low = f.cells.reduce((a, c) => (c.dy > a.dy ? c : a)); // её середина может оказаться и в выемке
  Object.assign(b, { x: f.x + low.dx * Math.cos(f.a) - low.dy * Math.sin(f.a), y: Math.min(860, f.y + 330), vx: 0, vy: -540, stuck: false });
  G.focus.ready = true; assert.ok(AK.Focus.begin(G, 1));
  AK.Focus.steer(G.focus.aim, -Math.PI / 2);
  const pv = {};
  AK.Focus.trace(G, b, -Math.PI / 2, pv);
  assert.equal(pv.target?.kind, 'boulder', 'луч останавливается на глыбе');
  AK.Focus.release(G);
  const was = G.score;
  let up = false;
  for (let i = 0; i < 240 && !f.over; i++) { G.update(STEP); up = b.vy > 0; }
  assert.ok(f.over && up, 'разбита, мяч отскочил вниз');
  assert.ok(G.score - was >= 60 * f.n);
  assert.ok(names().includes('shatter'));
});

// Нижняя доля висит, успокоилась
const hung = s => {
  s.g.lobes[4].wear = 1; s.g.dirty = true;
  assert.ok(s.secs(2, () => s.g.falls.some(f => f.hang)));
  s.secs(1);
  return s.g.falls.find(f => f.hang);
};
test('висящая доля: прицельный удар разносит всю — прицел знает, где она будет, а обычный отбивает часть', () => {
  const s = start(), { AK, G, b } = s, f = hung(s), pv = {}, n = f.n;
  Object.assign(b, { x: f.x, y: 860, vx: 0, vy: -540, stuck: false });
  G.focus.ready = true; assert.ok(AK.Focus.begin(G, 1)); AK.Focus.steer(G.focus.aim, -Math.PI / 2);
  AK.Focus.trace(G, b, -Math.PI / 2, pv); assert.equal(pv.target?.kind, 'boulder');
  const end = pv.path[pv.path.length - 1], next = f.hang.next; let low = 1e9;
  AK.Focus.release(G);
  for (let i = 0; i < 90 && !f.over; i++) { assert.ok(f.hang.next >= next - STEP, 'корни ждут'); G.update(STEP); if (!f.over) low = Math.min(low, b.y); }
  assert.ok(f.over && Math.abs(low - end) < 14, 'разбита там, где показал прицел: ' + (low - end).toFixed(1));

  const q = start(), h = hung(q), was = q.G.score; h.hang.next = 9;
  Object.assign(q.b, { x: h.x, y: h.y + 150, vx: 0, vy: -540, stuck: false });
  for (let i = 0; i < 40 && q.b.vy < 0; i++) q.G.update(STEP);
  assert.ok(!h.over && h.n < n && h.n >= 3 && h.cells.length === h.n && h.hang, 'осталось ' + h.n + ' из ' + n);
  assert.equal(q.G.score - was >= 60 * (n - h.n), true);
  h.hang.next = 1; q.secs(8); assert.ok(!q.g.falls.includes(h) || h.wet > 0, 'остаток потом упал');
});

test('выбили камень, за который держится корень, — корень оборвался', () => {
  const s = start(), f = hung(s), c = f.hang.cords.find(q => q.from >= 0), left = f.hang.next;
  for (let i = 0; i < 240; i++) { Object.assign(s.b, { stuck: true }); s.G.update(STEP); }
  assert.ok(f.hang.next > left - 0.05, 'мяч ещё на ракетке — корни ждут');
  f.hang.next = 9; s.kill(c.from); s.secs(0.1);
  assert.ok(c.cut > 0);
  for (const q of f.hang.cords) if (!q.cut) s.kill(q.from);
  s.secs(0.1); assert.ok(!f.hang, 'держать больше нечему — падает');
});

test('жемчужина: выбитая мячом — звезда, утонувшая — нет', () => {
  const won = start(), star = won.Z.STAR;
  assert.equal(won.g.cells[star].kind, 'crystal');
  assert.equal(won.G.focus.gem, won.g.cells[star]);
  won.kill(star);
  assert.ok(won.Z.gem(won.G));
  const lost = start(), l = lost.Z.CELLS[star].lobe;
  undercut(lost, l, star);
  if (lost.g.cells[star].alive) { lost.g.lobes[l].wear = 1; lost.g.dirty = true; } // расшатана вконец
  lost.secs(9);
  assert.ok(!lost.g.cells[star].alive, 'упала вместе с долей');
  assert.ok(!lost.Z.gem(lost.G));
  assert.ok(lost.said.includes('THE PEARL SANK'));
});

test('статуя открывается за разбитым кристаллом: мяч от неё отскакивает, она поёт и не бьётся', () => {
  const { AK, G, g, Z, b, secs, kill, names } = start();
  const p = Z.COVER.findIndex(c => c >= 0), k = g.parts[p];
  kill(Z.COVER[p]); secs(0.2);
  assert.ok(!k.ghost && g.parts.some(q => q.ghost), 'открылось только то, что под ним');
  const n = names().filter(x => x === 'gold').length;
  // мяч — прямо у золота, летит в него
  Object.assign(b, { x: k.x, y: k.y + k.circle + b.r + 6, vx: 0, vy: -540, stuck: false });
  for (const q of g.cells) if (q.alive && AK.P.circleVsPoly(b.x, b.y, b.r + 4, q.world, q.orient)) kill(q.pz.geo);
  let down = false;
  for (let i = 0; i < 12; i++) { G.update(STEP); down ||= b.vy > 0; }
  assert.ok(down, 'отскочил');
  assert.ok(k.alive && names().filter(x => x === 'gold').length > n);
});

test('карман: взрыв, и из дыры несколько секунд льётся лава, а потом иссякает', () => {
  const { G, g, Z, secs, names } = start(), k = g.cells[Z.HOT[1]];
  assert.equal(k.kind, 'explosive');
  G.damageBrick ? G.damageBrick(k, 1) : G.destroyBrick(k, 0, 0, 300);
  assert.ok(secs(3, () => g.spill.length > 0), 'потекло');
  assert.ok(names().includes('forgeBreak'));
  assert.ok(G.gears.includes(g.spill[0]));
  let drops = 0;
  secs(3, () => { drops = Math.max(drops, g.spill[0]?.drops.length || 0); });
  assert.ok(drops > 3, 'капель: ' + drops);
  secs(14);
  assert.equal(g.spill.length + G.gears.length, 0, 'иссякла');
});

test('доля упала вместе с карманом — лава бежит из места отрыва', () => {
  const { G, g, Z, secs, kill } = start(), hot = Z.HOT[1], l = Z.CELLS[hot].lobe;
  undercut({ g, Z, kill, secs }, l, hot);
  assert.ok(g.cells[hot].alive, 'карман цел');
  assert.ok(secs(2, () => g.falls.some(f => f.hang)));
  assert.ok(secs(8, () => { if (g.falls.some(f => f.hang)) assert.equal(g.spill.length, 0, 'пока висит — не льётся'); return g.spill.length > 0; }));
  assert.ok(!g.cells[hot].alive && G.gears.length === 1);
  const s = g.spill[0];
  assert.ok(g.cells.some(k => k.alive && Math.hypot(k.x - s.x, k.y - s.y) < k.rad), 'источник — на камне, что остался');
});

test('счётчик растёт от каждого куска, а сто процентов — только когда конёк проснулся', () => {
  const { G, g, Z, secs, kill } = start();
  assert.equal(Z.done(G), 0);
  let was = 0;
  for (const c of Z.CELLS.filter(q => q.layer !== 2).slice(0, 12)) if (g.cells[c.i].alive) {
    kill(c.i); secs(0.05);
    assert.ok(Z.done(G) > was, 'корка тоже считается'); was = Z.done(G);
  }
  for (const c of Z.CELLS.filter(q => q.layer === 2)) if (Z.left(G) > 0) { kill(c.i); if (!g.wake) assert.ok(Z.done(G) >= was && Z.done(G) < 1); was = Z.done(G); }
  secs(0.2);
  assert.ok(g.wake && Z.done(G) === 1);
});

test('музыка полнеет с каждым шагом: этапы от первого до четвёртого по одному разу', () => {
  const { g, Z, secs, kill, scenes } = start();
  for (const c of Z.CELLS.filter(q => q.layer !== 2)) if (g.cells[c.i].alive) { kill(c.i); secs(0.05); }
  for (const c of Z.CELLS.filter(q => q.layer === 2)) { if (Z.left({ geode: g }) <= 1) break; kill(c.i); secs(0.05); }
  assert.deepEqual(scenes, [['geode', 1], ['geode', 2], ['geode', 3], ['geode', 4]]);
});

test('последний кристалл: доли падают, конёк открывает глаз, проплывает круг, ныряет — и победа', () => {
  const { AK, G, g, Z, kill, names } = start();
  for (const c of Z.CELLS.filter(q => q.layer === 2)) if (Z.left(G) > 0) kill(c.i);
  let result = null, high = 0, wet = 0;
  AK.UI.gameOver = (...a) => { result = a; };
  const way = [];
  let t = 0;
  for (; t < 20 && !result; t += STEP) {
    G.balls.forEach(b => Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 })); if (G.state === 'serve') G.state = 'play';
    G.update(STEP);
    if (g.wake && g.wake.t > Z.T.swim) { const p = Z.path(g.wake.t); way.push([p.x, p.y]); high = Math.max(high, Math.abs(p.x - 360)); if (p.y > 960) wet++; }
  }
  assert.ok(result, 'победа объявлена');
  assert.ok(g.wake.end > Z.T.dive + 1 && t > g.wake.end && t < g.wake.end + 2, 'досмотрели до конца: ' + t.toFixed(1));
  assert.ok(g.lobes.every(l => l.gone), 'все доли упали');
  assert.ok(g.cells.every(k => !k.alive));
  for (const n of ['unstone', 'rockFall', 'awake']) assert.ok(names().includes(n), n);
  assert.ok(!names().includes('clear'), 'обычных фанфар нет: играет тема пробуждения');
  assert.ok(high > 180 && way.every(([x]) => x > 40 && x < 680), 'круг во всё поле и не за стену');
  assert.ok(wet > 0, 'нырнул');
  assert.ok(G.focus.result.stars >= 1);
});

test('в конце конёк уплывает вниз за край экрана — и на высоком телефоне, где под полем ещё полэкрана воды', () => {
  for (const depth of [0, 556, 760]) {
    const { AK, G, Z, kill } = start();
    AK.Deep.set(depth);
    for (const c of Z.CELLS.filter(q => q.layer === 2)) if (Z.left(G) > 0) kill(c.i);
    G.balls.forEach(b => Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 })); G.state = 'play';
    G.update(STEP);
    const w = G.geode.wake, tail = Z.path(w.end, 440).y;
    assert.ok(tail > 960 + depth + 40, `${depth}: хвост ушёл за край — ${tail.toFixed(0)}`);
    assert.ok(Math.abs(G.clearT - w.end) < 0.1 && w.end < 16, 'экран победы — после: ' + w.end.toFixed(1));
    let y = 0; for (let t = Z.T.dive; t < w.end; t += 0.05) { const p = Z.path(t); assert.ok(p.y > y && p.x > 200 && p.x < 520, 'только вниз'); y = p.y; }
  }
});

test('пробуждение можно пропустить, но не случайным касанием в первые секунды', () => {
  const skip = at => {
    const { G, g, Z, kill } = start(); let t = 0;
    for (const c of Z.CELLS.filter(q => q.layer === 2)) if (Z.left(G) > 0) kill(c.i);
    let over = false; const end = () => over || G.state !== 'clear';
    G.balls.forEach(b => Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 })); G.state = 'play';
    G.update(STEP);
    for (; t < 15 && !end(); t += STEP) { G.input.fire = Math.abs(g.wake.t - at) < 0.03; G.update(STEP); if (G.clearT <= 0) over = true; }
    return t;
  };
  assert.ok(skip(1) > 9);
  assert.ok(skip(4) < 7);
});

test('в заставке уровень играет сам и не сыплет надписями', () => {
  const AK = game(5, { water: false }), said = [];
  AK.UI.banner = s => said.push(s);
  AK.G.newGame(5, true, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'geode')));
  for (let i = 0; i < 60 * 60; i++) { AK.G.lives = 3; AK.G.update(STEP); }
  assert.ok(!said.includes('IT HANGS BY THE ROOTS'));
});
