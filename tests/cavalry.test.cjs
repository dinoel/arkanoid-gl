'use strict';
// node --test tests/cavalry.test.cjs — головоломка «Морская кавалерия» (cavalry.js): мяча нет, ракетка стреляет
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');
const bot = require('./cavalry-bot.cjs');

const DT = 1 / 60;
// Уровень на выходе act; ракетка стоит на pad, огонь выключен; сам по себе никто не нападает, если quiet
function start({ act = 0, seed = 3, pad = 60, quiet = true, music = null } = {}) {
  const AK = game(seed), G = AK.G, heard = [], shown = [];
  for (const n of ['drum', 'clang', 'freed', 'pearl', 'burst', 'hush', 'shot', 'unbubble', 'bubble']) AK.A[n] = (...a) => heard.push([n, ...a]);
  AK.UI.banner = t => shown.push(t);
  if (music) { Object.assign(AK.A, { ready: true, playing: true, musicOn: true, now: () => 0 }); AK.Music = { clock: music }; }
  G.newGame(seed, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'cavalry')), 'puzzle');
  const c = G.cav, run = (secs, stop) => { for (let i = 0; i < Math.round(secs * 60); i++) { if (quiet) c.lull = 9; G.update(DT); if (stop?.()) return true; } return false; };
  G.input.x = pad; G.input.held = false;
  if (act) c.n = act - 1;
  assert.ok(run(4, () => c.phase === 'fight'));
  run(8, () => c.units.every(u => !u.wait));
  return { AK, G, c, run, heard, shown, C: AK.Cavalry };
}
const of = (c, kind) => c.units.filter(u => u.kind === kind);
// Один противник kind неподвижно в (x, y); остальных нет
function lone(t, kind, x = 360, y = 300, more = {}) {
  const u = t.c.units.find(q => q.kind === kind);
  t.c.units = [u]; t.c.more = null;
  Object.assign(u, { x, y, vx: 0, vy: 0, wait: 0, ride: null, arm: 0 }, more);
  return u;
}
const bolt = (c, x, y) => c.bolts.push({ x, y, vx: 0, t: 0 });
const foe = (c, kind, x, y, vx, vy, up = false) => { const f = { kind, x, y, vx, vy, t: 0, r: kind === 'pearl' ? 12 : 8, up, through: 0, seen: new Set() }; c.foes.push(f); return f; };
const hold = (t, u, secs, stop) => { const { x, y } = u; return t.run(secs, () => { Object.assign(u, { x, y, vx: 0, vy: 0 }); return stop?.(); }); };

test('мяча нет: ракетка стреляет, пока держишь, и не больше трёх выстрелов в полёте', () => {
  const t = start();
  assert.equal(t.G.balls.length, 0);
  t.run(1); assert.equal(t.c.shots, 0, 'не держишь — не стреляет');
  t.G.input.held = true;
  let most = 0;
  t.run(3, () => { most = Math.max(most, t.c.bolts.length); });
  assert.equal(most, 3);
  assert.ok(t.c.shots >= 6, `${t.c.shots}`);
  assert.equal(t.G.focus.strokes, t.c.shots, 'в счёте — залпы');
  assert.equal(t.G.lives, 3, 'без мяча жизнь не теряется');
  assert.equal(t.G.magnet, 0, 'магнита нет');
});

test('обычные уровни без кавалерии: состояние пустое', () => {
  const { AK, G } = start();
  G.newGame(3, false, AK.Puzzle.levelOf(1), 'puzzle');
  assert.equal(G.cav, null); assert.equal(G.balls.length, 1);
  G.newGame(3, false, 1, 'mine'); assert.equal(G.cav, null);
});

test('строй въезжает за край поля не выглядывая, держится выше воды и перестраивается', () => {
  for (const act of [0, 1, 2]) {
    const t = start({ act }), { G, c } = t, seen = new Set();
    t.run(2);
    t.run(38, () => {
      for (const g of c.groups) seen.add(g.figs[g.at % g.figs.length]);
      for (const u of c.units) assert.ok(u.x > G.L + 10 && u.x < G.R - 10 && u.y > G.T + 10 && u.y < 520, `${act}: ${u.kind} (${u.x | 0}, ${u.y | 0})`);
    });
    assert.ok(seen.size >= 3, [...seen].join());
  }
});

test('копьё: минус жизнь и две секунды защиты; выстрел сбивает его в полёте', () => {
  const t = start(), { G, c } = t; c.units = c.units.slice(0, 1);
  foe(c, 'lance', G.paddle.x, 860, 0, 330);
  assert.ok(t.run(1, () => G.lives === 2));
  assert.equal(G.state, 'play');
  assert.ok(c.safe > 1.5);
  foe(c, 'lance', G.paddle.x, 860, 0, 330);
  t.run(0.5); assert.equal(G.lives, 2, 'подряд не ранит');
  t.run(2); assert.equal(c.safe, 0);
  const f = foe(c, 'lance', 500, 600, 0, 330); bolt(c, 500, 760);
  assert.ok(t.run(0.5, () => f.dead)); assert.ok(f.y < 760);
  foe(c, 'lance', 400, 800, 0, 330); t.run(1.5);
  assert.equal(c.foes.length, 0, 'мимо — ушло в воду'); assert.equal(G.lives, 2);
});

test('жемчужина не ранит: от ракетки летит вверх, краем — вбок, и пробивает до пяти всадников', () => {
  const t = start(), { G, c } = t, r = of(c, 'l').slice(0, 6), way = side => {
    const f = foe(c, 'pearl', G.paddle.x + side * G.paddle.hw * 0.8, 850, 0, 235);
    assert.ok(t.run(1, () => f.up)); return f.vx;
  };
  G.input.x = 360; t.run(1.5);
  assert.ok(way(0.01) < 60 && way(1) > 200 && way(-1) < -200);
  assert.equal(G.lives, 3);
  c.foes = []; c.units = r;
  const p = foe(c, 'pearl', 360, 560, 0, -640, true);
  t.run(1.2, () => { r.forEach((u, i) => Object.assign(u, { x: 360, y: 480 - i * 62, vx: 0, vy: 0 })); return p.dead; });
  assert.equal(r.filter(u => !u.alive).length, 5);
  assert.ok(r[5].alive);
});

test('черепаха: закрытую выстрел не берёт, на четвёртую долю она открыта, жемчужина берёт всегда', () => {
  const t = start({ act: 1 }), u = lone(t, 't'), at = (k, b) => hold(t, u, 5, () => t.C.count(t.c) === k && t.C.phase(t.c) > b);
  at(1, 0.2); assert.ok(u.open < 0.1); bolt(t.c, u.x, u.y + 40); hold(t, u, 0.1);
  assert.equal(u.hp, 2); assert.equal(t.heard.at(-1)[0], 'clang');
  at(3, 0.3); assert.ok(u.open > 0.8); bolt(t.c, u.x, u.y + 40); hold(t, u, 0.1);
  assert.equal(u.hp, 1);
  at(1, 0.2); foe(t.c, 'pearl', u.x, u.y + 60, 0, -640, true); hold(t, u, 0.2);
  assert.ok(!u.alive);
});

test('рыба-ёж: от выстрела раздувается, лопается и забирает соседей — и соседних ежей', () => {
  const t = start({ act: 1 }), { c } = t, [a, b] = of(c, 'p'), near = of(c, 'l').slice(0, 3), far = of(c, 'l')[3];
  const spot = new Map([[a, [200, 300]], [near[0], [120, 300]], [near[1], [200, 390]], [b, [290, 300]], [near[2], [390, 300]], [far, [600, 420]]]);
  c.units = [...spot.keys()]; c.more = null;
  const fix = () => spot.forEach(([x, y], u) => Object.assign(u, { x, y, vx: 0, vy: 0 }));
  fix(); bolt(c, 200, 330);
  t.run(0.2, fix); assert.ok(a.alive && a.swell > 0, 'сначала раздувается');
  t.run(2.5, fix);
  assert.deepEqual([a, b, ...near].map(u => u.alive), [false, false, false, false, false], 'цепочка');
  assert.ok(far.alive);
});

test('без барабанщика строй сбит: восемь долей никто не бросает, черепахи открыты', () => {
  const t = start({ act: 1, quiet: false }), { c } = t, d = of(c, 'd')[0];
  t.c.lull = 0; c.foes = [];
  for (let i = 0; i < 2; i++) { bolt(c, d.x, d.y + 30); hold(t, d, 0.1); }
  assert.ok(!d.alive); assert.equal(c.dizzy, 8); assert.ok(t.shown.includes('THE DRUM IS SILENT'));
  t.run(3.5, () => { assert.equal(c.foes.length, 0); assert.ok(c.dizzy > 5 || of(c, 't').every(u => u.open > 0.5)); });
  assert.ok(t.run(8, () => c.foes.length > 0), 'потом нападают снова');
});

test('генерал: пузырь лопается только от жемчужины; после каждой трети — новый пузырь и подмога', () => {
  const t = start({ act: 3 }), { c } = t, g = lone(t, 'g', 360, 260);
  assert.equal(g.bubble, 1);
  bolt(c, 360, 360); hold(t, g, 0.2); assert.equal(g.hp, g.max);
  const pearl = () => { foe(c, 'pearl', 360, 420, 0, -640, true); assert.ok(hold(t, g, 0.5, () => !g.bubble)); };
  for (let s = 0; s < 3; s++) {
    c.units = [g]; pearl();
    for (let i = 0; i < 40 && g.alive && !g.bubble; i++) { bolt(c, 360, 340); hold(t, g, 0.06); }
    if (s < 2) { assert.equal(g.stage, s + 1); assert.equal(g.bubble, 1); assert.ok(c.units.length > 4, 'подмога'); }
  }
  assert.ok(!g.alive);
  assert.ok(t.run(3, () => c.phase === 'done')); assert.equal(t.C.left(t.G), 0);
});

test('генерал без пузыря дразнить себя не даёт: не добил за десять долей — пузырь снова цел', () => {
  const t = start({ act: 3, quiet: false }), g = of(t.c, 'g')[0];
  t.c.lull = 0; foe(t.c, 'pearl', g.x, g.y + 80, 0, -640, true);
  assert.ok(t.run(0.5, () => !g.bubble)); assert.equal(g.stage, 0);
  t.G.lives = 9; t.G.input.x = 660;
  assert.ok(t.run(8, () => g.bubble)); assert.equal(g.stage, 0);
});

test('кристалл: выстрел раковину не открывает, отбитая жемчужина — забирает', () => {
  const t = start(), { c, C } = t, s = c.shell; c.units = c.units.slice(0, 1);
  t.run(1); assert.ok(s.open < 0.05);
  bolt(c, s.x, s.y + 60); t.run(0.2); assert.ok(!s.got);
  foe(c, 'pearl', 200, 300, 0, 100); t.run(0.6); assert.ok(s.open > 0.4 && s.open < 0.7, 'ждёт жемчужину: приоткрылась');
  foe(c, 'pearl', s.x, s.y + 200, 0, -640, true); assert.ok(t.run(0.6, () => s.got));
  assert.deepEqual({ ...t.AK.Focus.gem(t.G) }, { got: true, count: '' });
  assert.equal(C.SHELL[0], s.x);
});

test('последняя жизнь: игра кончается на ракетке, и сказано отчего', () => {
  for (const by of ['lance', 'rider']) {
    const t = start(), { G, c } = t, over = []; t.AK.UI.gameOver = (...a) => over.push(a);
    G.lives = 1;
    if (by === 'lance') foe(c, 'lance', G.paddle.x, 850, 0, 330);
    else { const u = lone(t, 'l'); u.ride = { t: 3.6, way: Array.from({ length: 9 }, () => [G.paddle.x, G.paddle.y]) }; Object.assign(u, { x: G.paddle.x, y: G.paddle.y - 40 }); }
    let slow = 1;
    assert.ok(t.run(4, () => { slow = Math.min(slow, G.pace); return G.state === 'over'; }), by);
    assert.equal(G.end.why, by); assert.equal(t.AK.End.at(G)[1], G.paddle.y);
    t.run(3); assert.equal(over.length, 1); assert.ok(slow < 1 || G.end.from < 0.2, 'в замедлении');
  }
});

test('шаг идёт по музыке: доли догоняют такт марша, а под другую пьесу — свой барабан', () => {
  let clock = null;
  const t = start({ music: () => clock }), { c } = t;
  const off = () => { const d = ((clock.pos - c.beat) % 4 + 6) % 4 - 2; return Math.abs(d); };
  t.heard.length = 0; let pos = c.beat % 4 + 1.2;
  t.run(16, () => { pos += DT * t.C.BPM / 60; clock = { piece: 'cavalry', pos: pos % 4 }; });
  assert.ok(off() < 0.05, `${off()}`);
  assert.equal(t.heard.filter(h => h[0] === 'drum').length, 0, 'барабан — в самой музыке');
  clock = null; t.run(2.5);
  assert.ok(t.heard.filter(h => h[0] === 'drum').length >= 3, 'музыки нет — барабан слышно');
});

test('уровень проходится: обычный игрок — почти всегда, ловкий — и на три звезды', () => {
  const usual = [1, 2, 3, 4].map(s => bot.play(s, 'usual'));
  assert.ok(usual.filter(r => r.won).length >= 3, JSON.stringify(usual.map(r => [r.won, r.lost])));
  for (const r of usual.filter(q => q.won)) assert.ok(r.time > 70 && r.time < 170, `${r.time} с`);
  // ловкому безупречная игра удаётся примерно раз из трёх (node tests/cavalry-bot.cjs), поэтому пробует несколько раз
  const tries = [];
  while (tries.length < 4 && !tries.some(r => r.won && r.gem && !r.lost.length)) tries.push(bot.play(tries.length + 1, 'deft'));
  const best = tries[tries.length - 1], { G, AK } = best;
  assert.ok(best.won && best.gem && !best.lost.length, JSON.stringify(tries.map(r => [r.won, r.gem, r.lost])));
  let over = null; AK.UI.gameOver = (...a) => { over = a; };
  for (let i = 0; i < 900 && !over; i++) G.update(DT);
  assert.equal(G.focus.result.stars, 3); assert.equal(over[2]?.stars ?? G.focus.result.stars, 3);
});
