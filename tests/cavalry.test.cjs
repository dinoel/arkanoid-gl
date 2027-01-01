'use strict';
// node --test tests/cavalry.test.cjs — головоломка «Морская кавалерия» (cavalry.js): мяча нет, ракетка стреляет
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');
const bot = require('./cavalry-bot.cjs');

const DT = 1 / 60;
// Уровень на выходе act (номер или название); ракетка стоит на pad, огонь выключен; сам по себе никто не нападает, если quiet
function start({ act = 0, seed = 3, pad = 60, quiet = true, big = false, music = null } = {}) {
  const AK = game(seed), G = AK.G, heard = [], shown = [];
  for (const n of ['drum', 'clang', 'freed', 'pearl', 'burst', 'hush', 'shot', 'unbubble', 'bubble']) AK.A[n] = (...a) => heard.push([n, ...a]);
  AK.UI.banner = t => shown.push(t);
  if (music) { Object.assign(AK.A, { ready: true, playing: true, musicOn: true, now: () => 0 }); AK.Music = { clock: music }; }
  G.big = big; G.newGame(seed, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'cavalry')), 'puzzle');
  const c = G.cav, run = (secs, stop) => { for (let i = 0; i < Math.round(secs * 60); i++) { if (quiet) c.lull = 9; G.update(DT); if (stop?.()) return true; } return false; };
  G.input.x = pad; G.input.held = false;
  if (typeof act === 'string') act = AK.Cavalry.ACTS.findIndex(a => a.title === 'THE ' + act);
  assert.ok(act >= 0); if (act) c.n = act - 1;
  assert.ok(run(4, () => c.phase === 'fight'));
  run(8, () => c.parade || c.units.every(u => !u.wait));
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
const bolt = (c, x, y) => c.bolts.push({ x, y, vx: 0, t: 0, r: 8 });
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

test('в бою выстрелы редкие и широкие, на параде — втрое чаще', () => {
  const rate = act => { const t = start({ act }); t.c.units.forEach(u => { if (act !== 'PARADE') u.y = -900; }); t.G.input.held = true; const n = t.c.shots; t.run(1); return [t.c.shots - n, t.c.bolts[0].r]; };
  const [war, wide] = rate('CAROUSEL'), [gala, small] = rate('PARADE');
  assert.ok(war <= 3 && gala >= war * 2, `${war} и ${gala} в секунду`); assert.ok(wide > small);
});

test('обычные уровни без кавалерии: состояние пустое', () => {
  const { AK, G } = start();
  G.newGame(3, false, AK.Puzzle.levelOf(1), 'puzzle');
  assert.equal(G.cav, null); assert.equal(G.balls.length, 1);
  G.newGame(3, false, 1, 'mine'); assert.equal(G.cav, null);
});

test('строй въезжает за край поля не выглядывая, держится выше воды и перестраивается', () => {
  for (const act of ['CAROUSEL', 'SHIELDS', 'LANDING', 'NETS', 'NIGHT WATCH']) {
    const t = start({ act }), { G, c } = t, seen = new Set(); c.netRest = 1e9;
    t.run(2);
    t.run(38, () => {
      for (const g of c.groups) seen.add(g.figs[g.at % g.figs.length]);
      for (const u of c.units) assert.ok(u.x > G.L + 10 && u.x < G.R - 10 && u.y > G.T + 10 && u.y < 580, `${act}: ${u.kind} (${u.x | 0}, ${u.y | 0})`);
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

test('без барабанщика строй сбит: шесть долей никто не бросает, черепахи открыты', () => {
  const t = start({ act: 1, quiet: false }), { c } = t, d = of(c, 'd')[0];
  t.c.lull = 0; c.foes = [];
  for (let i = 0; i < 2; i++) { bolt(c, d.x, d.y + 30); hold(t, d, 0.1); }
  assert.ok(!d.alive); assert.equal(c.dizzy, 6); assert.ok(t.shown.includes('THE DRUM IS SILENT'));
  t.run(2.9, () => { assert.equal(c.foes.length, 0); assert.ok(c.dizzy > 4 || of(c, 't').every(u => u.open > 0.5)); });
  assert.ok(t.run(8, () => c.foes.length > 0), 'потом нападают снова');
});

test('генерал: пузырь лопается только от жемчужины; после каждой трети — новый пузырь и подмога', () => {
  const t = start({ act: 'GENERAL' }), { c } = t, g = lone(t, 'g', 360, 260);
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

test('генерал без пузыря дразнить себя не даёт: не добил за восемь долей — пузырь снова цел', () => {
  const t = start({ act: 'GENERAL', quiet: false }), g = of(t.c, 'g')[0];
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

test('залп всем строем: просвет не там, где катер, до него успеть можно, и туда ничего не падает', () => {
  for (const [act, big] of [['SHIELDS', false], ['NIGHT WATCH', true]]) {
    const t = start({ act, quiet: false, big }), { G, c, C } = t, p = G.paddle;
    G.lives = 99; G.input.x = 360;
    assert.ok(t.run(30, () => c.gap !== null), 'залп был');
    const gap = c.gap, from = p.x, body = p.hw + p.r;
    assert.ok(Math.abs(gap - from) > 140 && Math.abs(gap - from) < 300, `${gap} от ${from}`);
    assert.ok(gap - body > G.L && gap + body < G.R);
    assert.equal(c.mark.x, gap, 'первый просвет светится'); assert.ok(t.shown.includes('FULL SALVO'));
    const who = c.units.map(u => u.kind + u.arm); assert.ok(who.filter(w => w === 'l3').length >= 3, `${act}: ${who} у ${gap}`);
    G.input.x = gap; const lives = G.lives, seen = new Set();
    t.run(1.4, () => { c.foes.forEach(f => f.from === 'salvo' && seen.add(f)); });
    assert.ok(seen.size >= 3, `${seen.size}`);
    for (const f of seen) assert.ok(f.vx === 0 && Math.abs(f.x - gap) > C.GAP - 13 && C.GAP - 13 > body + f.r, `${f.x} у ${gap}`);
    t.run(0.8, () => c.salvo === 2); assert.equal(G.lives, lives, 'в просвете цел');
    if (big) { assert.ok(t.run(3, () => c.salvo === 2 && c.gap !== null), 'второй залп подряд'); assert.ok((c.gap - gap) * (gap - 360) < 0 && Math.abs(c.gap - gap) > 140, `просвет — в другую сторону: ${gap} → ${c.gap}`); }
  }
});

test('меткие копья: первое — туда, где катер стоит, второе — туда, куда он едет; о стену копьё ломается', () => {
  const t = start({ quiet: false }), { G, c } = t, p = G.paddle; G.lives = 99; G.input.x = 360; c.lull = 0;
  const land = f => f.x + f.vx * (p.y - f.y) / f.vy, sharp = [];
  t.run(12, () => { for (const f of c.foes) if (f.from === 'sharp' && !f.mark) { f.mark = true; if (f.kind === 'lance') sharp.push(Math.abs(land(f) - p.x)); } });
  assert.ok(sharp.length >= 4 && sharp.filter(d => d < 60).length > sharp.length * 0.7, sharp.map(Math.round).join());
  const w = start(), f = foe(w.c, 'lance', 40, 400, -260, 300);
  assert.ok(w.run(0.5, () => f.dead)); assert.ok(f.y < 480);
});

test('между копьями генерала катер проходит — и крупный, телефонный', () => {
  const t = start({ act: 'GENERAL', quiet: false, big: true }), { G, c } = t, g = of(c, 'g')[0], p = G.paddle; G.lives = 99;
  for (const stage of [0, 1, 2]) {
    Object.assign(g, { stage, bubble: 0, bare: 8, arm: 1 }); c.units = [g]; c.foes = []; c.lull = 0;
    assert.ok(t.run(5, () => c.foes.some(f => f.from === 'fan')));
    const at = c.foes.filter(f => f.from === 'fan').map(f => f.x + f.vx * (p.y - f.y) / f.vy).sort((a, b) => a - b);
    assert.equal(at.length, [4, 4, 5][stage]);
    for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] > 2 * (p.hw + p.r + 8) + 20, `${at.map(Math.round)}`);
  }
});

test('строй подступает к воде и ходит тем быстрее, чем меньше его осталось', () => {
  const t = start(), { c } = t, g = c.groups[0], pace = () => { const s = g.s; t.run(1); return g.s - s; };
  c.more = null; const slow = pace(); assert.ok(g.low < 5);
  c.units = c.units.slice(0, 2); assert.ok(pace() > slow * 1.5);
  t.run(16); assert.ok(g.low > 40 && g.low <= 130, `${g.low}`);
});

test('отбивает лук на палубе: жемчужина до борта не долетает', () => {
  const t = start(), { G, c } = t, p = G.paddle, f = foe(c, 'pearl', p.x, 780, 0, 235);
  assert.ok(t.run(1, () => f.up)); assert.ok(f.y < p.y - 2 * p.r - f.r, `${p.y - f.y}`);
});

// ---------- Дракон, парад, десант, сети (cavalry-acts.js) ----------
test('дракон: ползёт цепочкой, от попадания рвётся надвое, задняя половина разворачивается, бросают прежде всего головы', () => {
  const t = start({ act: 'DRAGON' }), { c, C } = t, g = c.groups[0], len = g.chains[0].links.length;
  c.more = null; assert.equal(g.chains.length, 1);
  t.run(6);
  const links = g.chains[0].links.slice(), gaps = () => g.chains.flatMap(ch => ch.links.slice(1).map((u, i) => Math.hypot(u.x - ch.links[i].x, u.y - ch.links[i].y)));
  assert.ok(Math.max(...gaps()) < 48, 'цепочка плотная: ' + gaps().map(Math.round)); assert.ok(C.Acts.headOf(links[0]) && !C.Acts.headOf(links[1]));
  const hit = links[5]; bolt(c, hit.x, hit.y + 25); t.run(0.1);
  assert.ok(!hit.alive); assert.deepEqual(Array.from(g.chains, ch => ch.links.length).sort((a, b) => a - b), [5, len - 6]);
  const back = g.chains.find(ch => ch.links.includes(links[6]));
  if (back.dir < 0) assert.equal(back.links[0], links[len - 1], 'голова — там, где был хвост');
  const was = links.filter(u => u.alive).map(u => [u.x, u.y]); let jump = 0;
  t.run(1 / 60); links.filter(u => u.alive).forEach((u, i) => { jump = Math.max(jump, Math.hypot(u.x - was[i][0], u.y - was[i][1])); });
  assert.ok(jump < 12, `никто не перескочил: ${jump}`);
  const loud = start({ act: 'DRAGON', quiet: false }), q = loud.c; q.lull = 0; loud.G.lives = 99; loud.run(8); // дракон вполз
  const armed = []; loud.run(12, () => { for (const u of q.units) if (u.arm && !u.seen) { u.seen = true; armed.push(C.Acts.headOf(u)); } if (!q.units.some(u => u.arm)) for (const u of q.units) u.seen = false; });
  assert.ok(armed.filter(Boolean).length >= 4, 'голова бросает каждый раз');
});

test('дракон, расстрелянный как угодно, цел: в цепочках только живые, каждый — ровно в одной', () => {
  for (const seed of [1, 2, 3, 4]) {
    const t = start({ act: 'DRAGON', seed }), { c, AK } = t, rnd = AK.U.rng(seed); t.G.lives = 99;
    t.run(60, () => {
      if (rnd() < 0.04) { const on = c.units.filter(u => !u.wait); if (on.length) { const u = on[Math.floor(rnd() * on.length)]; bolt(c, u.x, u.y + 20); } }
      const all = c.groups.flatMap(g => g.chains.flatMap(ch => ch.links));
      assert.equal(new Set(all).size, all.length); assert.ok(all.every(u => u.alive)); assert.equal(all.length, c.units.length);
      for (const u of c.units) assert.ok(Number.isFinite(u.x + u.y) && (u.wait || (u.y > 100 && u.y < 620)), `${u.x} ${u.y}`);
      return c.phase !== 'fight';
    });
    assert.notEqual(c.phase, 'fight', `зерно ${seed}: выход пройден`);
  }
});

test('парад: никто не нападает, кого не задел — уплывает; за меткость — жизнь, один раз', () => {
  const idle = start({ act: 'PARADE', quiet: false }), { c, G } = idle, n = c.n;
  assert.ok(c.parade.all >= 40 && c.parade.need > c.parade.all / 2 && c.parade.need < c.parade.all);
  assert.ok(idle.run(60, () => { assert.equal(c.foes.length, 0); assert.ok(c.units.every(u => !u.arm && !u.ride)); return c.phase === 'rest'; }));
  assert.equal(G.lives, 3); assert.ok(idle.shown.includes(`0 OF ${c.parade.need}`));
  assert.ok(idle.run(5, () => c.phase === 'fight')); assert.equal(c.n, n + 1); assert.equal(c.parade, null);
  const t = start({ act: 'PARADE', quiet: false });
  t.run(60, () => { const u = t.c.units.find(q => !q.wait && !q.swell && q.x > 40 && q.x < 680); if (u && t.c.bolts.length < 3 && t.c.parade.got <= t.c.parade.need) bolt(t.c, u.x, u.y); return t.c.phase === 'rest'; });
  assert.ok(t.c.parade.got > t.c.parade.need, `${t.c.parade.got} из ${t.c.parade.need}`); assert.equal(t.G.lives, 4); assert.equal(t.shown.filter(s => s === 'WELL AIMED!').length, 1);
  // всех до одного — ещё одна жизнь
  const w = start({ act: 'PARADE', quiet: false }), q = w.c.parade; w.run(60, () => { for (const u of w.c.units) if (!u.wait) u.swell ? u.swell = 1.7 : bolt(w.c, u.x, u.y); return w.c.phase === 'rest'; });
  assert.equal(q.got, q.all); assert.equal(q.lost, 0); assert.equal(w.G.lives, 5); assert.ok(w.shown.includes('EVERY SINGLE ONE!'));
});

test('десант: прыгают на медузах; сел на воду — вернулись двое, сбил — нет; медуза ловит выстрел за всадника', () => {
  const t = start({ act: 'LANDING', quiet: false }), { c, G, C } = t; t.G.lives = 99; c.lull = 0;
  assert.ok(t.run(6, () => c.units.some(u => u.drop)));
  const u = c.units.find(q => q.drop), y = u.y; t.run(2); assert.ok(u.y > y + 90 && u.y < y + 180, 'спускается плавно');
  const rest = () => { for (const q of c.units) if (q !== u) { q.arm = 0; q.drop = q.ride = null; } };
  // место в строю свободно, катер в стороне: сел — и привёл второго
  G.input.x = u.drop.x > 360 ? 80 : 640; const lost = c.units.find(q => q.g === u.g && q !== u && !q.drop); lost.alive = false; c.units = c.units.filter(q => q.alive); const was = c.units.length;
  assert.ok(t.run(12, () => { rest(); return !u.drop; }), 'сел'); assert.ok(u.alive); assert.equal(c.units.length, was + 1); assert.ok(t.shown.includes('THEY LANDED'));
  const w = start({ act: 'LANDING' }), v = w.c.units.find(q => q.kind === 'l'); C.Acts.jump(w.c, v); w.run(1.5);
  bolt(w.c, v.x + 24, v.y - C.Acts.DOME + 8); w.run(0.06); assert.ok(!v.alive, 'медуза лопнула — всадник свободен');
  // на палубу — всё равно что врезался
  const s = start({ act: 'LANDING', pad: 360 }), q = s.c.units.find(k => k.kind === 'l'); s.c.units = [q]; s.c.more = null; C.Acts.jump(s.c, q); Object.assign(q, { x: 360, y: 780 }); Object.assign(q.drop, { x: 360, y: 780, side: 0 });
  assert.ok(s.run(3, () => s.G.lives === 2)); assert.ok(!q.alive);
});

// Невод: на поле тишина, никто не бросает и не атакует
function nets(t) {
  const { c } = t; t.G.lives = 99;
  t.quiet = () => { c.lull = 9; for (const u of c.units) { u.arm = 0; u.ride = null; } c.foes = c.foes.filter(f => f.up); };
  t.until = (secs, stop) => t.run(secs, () => { t.quiet(); return stop(); });
  t.ready = n => t.until(14, () => c.nets.length >= n && c.nets.every(q => q.k > 0.9 && q.open));
  t.beat = (n, on) => t.until(4, () => (on ? n.cover < 0.02 : n.cover > 0.98)); // ждём, пока держащие откроются или закроются
  return t;
}
test('невод: сеть ловит выстрелы и прикрывает тех, кто её держит; на четвёртую долю они открыты', () => {
  const t = nets(start({ act: 'NETS', quiet: false })), { c, C } = t;
  assert.ok(t.ready(2)); const [a, b] = c.nets; assert.ok(Math.abs(a.x - b.x) > 200 || Math.abs(a.y - b.y) > 40, 'друг на друга не наезжают');
  const hits = c.hits; assert.ok(t.beat(a, false)); bolt(c, (a.a.x + a.b.x) / 2, a.a.y + 130); t.run(0.2, t.quiet);
  assert.equal(c.bolts.length, 0); assert.equal(c.hits, hits, 'выстрел запутался'); assert.ok(a.glow > 0.3);
  t.beat(a, false); const u = a.a; bolt(c, u.x, u.y + 90); t.run(0.12, t.quiet); assert.ok(u.alive, 'закрыт'); assert.equal(c.bolts.length, 0);
  t.beat(a, true); assert.equal(C.count(c), 2 + (C.phase(c) < 0.5)); bolt(c, u.x, u.y + 90); t.run(0.12, t.quiet); assert.ok(!u.alive, 'открылся — сбит');
  assert.equal(C.Acts.netAt(a, a.b.x - 40), null, 'висит на одном — ничего не ловит');
});

test('невод: край подхватит другой, если не сбить обоих подряд; жемчужина рвёт сразу; потом натянут новый', () => {
  const t = nets(start({ act: 'NETS', quiet: false })), { c } = t;
  assert.ok(t.ready(2)); const a = c.nets[0], left = a.a, right = a.b, n = c.units.length;
  left.alive = false; t.run(0.3, t.quiet); assert.ok(a.a.loose && c.nets.includes(a)); assert.ok(t.shown.includes('ONE MORE!'));
  t.run(0.6, t.quiet); assert.ok(a.a.y > right.y + 90, 'край упал'); assert.ok(Math.hypot(a.a.x - right.x, a.a.y - right.y) < 185, 'но держится на втором');
  const from = c.beat; assert.ok(t.until(5, () => !a.a.loose && a.k > 0.9), 'подхватили'); assert.ok(c.beat - from < 6); assert.notEqual(a.a, left); assert.equal(a.a.net, a); assert.equal(c.units.length, n - 1);
  // сбил обоих подряд — утонула, оба места пусты
  a.a.alive = false; t.run(0.3, t.quiet); a.b.alive = false; t.run(0.1, t.quiet); assert.ok(!c.nets.includes(a)); assert.equal(c.torn.length, 1); assert.ok(!c.units.some(u => u.net === a));
  const b = c.nets[0]; t.beat(b, false); const at = b.a.y, f = foe(c, 'pearl', (b.a.x + b.b.x) / 2, at + 150, 0, -640, true); t.run(0.35, t.quiet);
  assert.ok(!c.nets.includes(b), 'порвалась'); assert.ok(f.y < at, 'а жемчужина летит дальше'); assert.ok(!b.a.net && !b.b.net && b.a.alive);
  assert.ok(t.until(9, () => c.nets.some(q => q.k > 0.9)), 'новая сеть');
});

test('невод ездит за катером, но медленнее его', () => {
  const t = nets(start({ act: 'NETS', quiet: false })), { c, G } = t;
  G.input.x = 90; assert.ok(t.ready(2)); const a = c.nets.find(n => n.slot === 0); t.run(3, t.quiet); assert.ok(a.x < 200, `${a.x}`);
  G.input.x = 640; const x = a.x; t.run(1, t.quiet); assert.ok(a.x > x + 30 && a.x < x + 125, 'катер от неё уходит'); t.run(5, t.quiet); assert.ok(a.x > 520);
});

test('генерал: во второй трети вместо пузыря — сеть, три выстрела она бросает обратно; порвал — он открыт', () => {
  const t = start({ act: 'GENERAL', quiet: false }), { c, G, C } = t, g = of(c, 'g')[0]; G.lives = 99; G.input.x = 80; c.lull = 0;
  assert.ok(!t.run(8, () => c.nets.length || c.units.some(u => u.drop)));
  G.input.x = 360; g.stage = 1; g.bubble = 1; const calm = () => { c.foes = c.foes.filter(f => f.from === 'net' || f.up); for (const u of c.units) if (u !== g) { u.ride = null; u.arm = 0; } g.arm = 0; };
  const up = () => t.run(16, () => { calm(); return c.nets.some(n => n.k > 0.95 && n.cover > 0.95); });
  assert.ok(up()); const n = c.nets[0]; assert.equal(g.bubble, 0, 'пузырь не нужен'); assert.ok(Math.abs(n.x - g.x) < 5 && n.y > g.y + 100); assert.ok(t.shown.includes('UNDER THE NET'));
  const hp = g.hp; for (const d of [-45, 0, 45]) { bolt(c, n.x + d, n.y + 120); t.run(0.2, calm); } assert.equal(g.hp, hp, 'генерал цел'); assert.equal(n.kept.length, 3); assert.equal(c.foes.length, 0);
  assert.ok(t.run(1.2, () => { calm(); return c.foes.length; }), 'бросила'); const back = c.foes.filter(f => f.from === 'net'); assert.equal(back.length, 3); assert.equal(n.kept.length, 0);
  const land = back.map(f => f.x + f.vx * (G.paddle.y - f.y) / f.vy).sort((a, b) => a - b); assert.ok(land[1] - land[0] > 150 && land[2] - land[1] > 150, 'между ними катер проходит'); c.foes = [];
  // запасные не кончаются: сколько держащих ни сбивай по одному, сеть подхватят
  for (let i = 0; i < 8; i++) { const w = c.nets[0]; (w.a.loose ? w.b : w.a).alive = false; assert.ok(t.run(9, () => { calm(); return c.nets.some(q => q.k > 0.9 && !q.a.loose && !q.b.loose); }), `подхват ${i}`); }
  assert.ok(up()); const w = c.nets[0]; foe(c, 'pearl', w.x, w.y + 120, 0, -640, true); t.run(0.3, calm); assert.ok(!c.nets.includes(w)); assert.ok(g.bare > 0); assert.equal(g.bubble, 0);
  const was = g.hp; bolt(c, g.x, g.y + 90); t.run(0.1, calm); assert.ok(g.hp < was, 'открыт'); assert.ok(up(), 'и снова под сетью');
  g.stage = 2; g.bubble = 1; assert.ok(t.run(8, () => c.units.some(u => u.drop))); assert.equal(c.nets.length, 0);
});

test('генералу проиграл — продолжишь с той же трети', () => {
  const t = start({ act: 'GENERAL' }), { AK, G, c, C } = t, g = of(c, 'g')[0], level = AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'cavalry')); G.lives = 99;
  assert.equal(C.deep, 0); g.bubble = 0; g.hp = Math.ceil(g.max * 2 / 3); bolt(c, g.x, g.y + 80); t.run(0.1); assert.equal(g.stage, 1); assert.equal(C.deep, 1);
  const again = from => { C.from = from; G.newGame(5, false, level, 'puzzle'); for (let i = 0; i < 400 && G.cav.phase !== 'fight'; i++) G.update(DT); return of(G.cav, 'g')[0]; };
  const u = again(7); assert.equal(u.stage, 1); assert.equal(u.hp, 22); assert.equal(u.bubble, 1);
  assert.equal(again(3), undefined); assert.equal(C.deep, 0, 'начал раньше — генерал снова цел'); assert.equal(again(7).stage, 0);
});

test('продолжение: с выхода, где проиграл, и без звезды за игру без потерь', () => {
  const t = start(), { AK, G } = t, C = AK.Cavalry, level = AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'cavalry')), waves = []; AK.UI.wave = n => waves.push(n);
  assert.equal(G.focus.clean, true);
  C.from = 4; G.newGame(3, false, level, 'puzzle'); assert.equal(G.focus.clean, false);
  for (let i = 0; i < 300 && G.cav.phase !== 'fight'; i++) G.update(DT);
  assert.equal(G.cav.n, 4); assert.equal(C.stage(G), '5/8'); assert.deepEqual(waves, [4]);
  C.from = 0; G.newGame(3, false, level, 'puzzle'); assert.equal(G.focus.clean, true); assert.equal(G.cav.n, -1);
});

test('трудность: новичок не проходит, ловкий — изредка сразу, а с продолжениями всегда, мастер берёт три звезды', () => {
  // на телефоне: там катер крупнее. Подробнее — node tests/cavalry-bot.cjs
  const many = (skill, n) => Array.from({ length: n }, (_, i) => bot.play(i + 1, skill, 3, true)), say = a => JSON.stringify(a.map(r => [r.won, r.time, r.lost]));
  const fresh = many('new', 10), deft = many('deft', 8);
  assert.equal(fresh.filter(r => r.won).length, 0, say(fresh));
  assert.ok(fresh.filter(r => r.lost[2] > 1).length >= 6, 'но первый выход чаще одолеет: ' + say(fresh));
  const won = deft.filter(r => r.won); assert.ok(won.length >= 1 && won.length <= 6, say(deft));
  for (const r of won) assert.ok(r.time > 150 && r.time < 330, `${r.time} с`);
  // проиграл — продолжает с того же выхода, а у генерала — с той же трети: больше четырёх игр не нужно
  for (const [i, r] of deft.entries()) { let q = r, n = 1; while (!q.won && n < 5) q = bot.play(100 + i * 10 + n++, 'deft', 3, true, q.G.cav.n, q.AK.Cavalry.deep); assert.ok(q.won && n <= 4, `${i}: ${n}`); }
  // мастеру безупречная игра удаётся примерно через раз, поэтому пробует несколько раз
  const tries = [];
  while (tries.length < 6 && !tries.some(r => r.won && r.gem && !r.lost.length)) tries.push(bot.play(tries.length + 1, 'ace', 3, true));
  const best = tries[tries.length - 1], { G, AK } = best;
  assert.ok(best.won && best.gem && !best.lost.length, say(tries));
  let over = null; AK.UI.gameOver = (...a) => { over = a; };
  for (let i = 0; i < 900 && !over; i++) G.update(DT);
  assert.equal(G.focus.result.stars, 3); assert.equal(over[2]?.stars ?? G.focus.result.stars, 3);
});
