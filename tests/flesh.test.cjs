'use strict';
// node --test tests/flesh.test.cjs — живой корабль («Инкубатор», flesh.js): органы, мяч вязнет в плоти, мешки с жижей, ракетка в слизи
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const STEP = 1 / 60;
function hive(seed = 6, big = true, zone = null) { // zone — с какой части тела начать (body.js)
  const AK = game(seed, { water: true }), G = AK.G, heard = [], said = [];
  for (const n of ['squish', 'slurp', 'plop', 'puffUp', 'spew', 'splat', 'sacPop', 'tooth', 'bone', 'boneBreak', 'nerve', 'chew', 'gash', 'rip', 'moan', 'chainSnap', 'groan', 'throb', 'breath', 'bowel', 'plip', 'fizz', 'brick', 'brickBreak']) AK.A[n] = () => heard.push(n);
  AK.UI.banner = s => said.push(s); AK.Body.from = zone && { ship: 'hive', zone }; AK.Fleet.kind = () => 'hive'; G.big = big; G.newGame(seed, false, 1, 'mine');
  const m = G.mine, b = G.balls[0], p = G.paddle; m.guns.next = 1e9;
  const step = n => { for (let i = 0; i < n; i++) { G.lives = 3; G.state = 'play'; G.dry = 0; G.update(STEP); } };
  const rest = n => { for (let i = 0; i < n; i++) { if (!b.grip) Object.assign(b, { stuck: false, x: 24, y: 760, vx: 0, vy: -1, idle: 0 }); step(1); } };
  // мяч — вплотную к клетке, сбоку, где ему ничего не мешает
  const find = f => m.pods.flatMap(q => q.bricks).filter(k => k.alive && !k.beam && !k.gun && f(k));
  return { AK, G, m, b, p, step, rest, find, heard, said, F: AK.Flesh };
}

test('у «Инкубатора» всё живое и ни одной ровной клетки, кроме зубов; на других кораблях плоти нет', () => {
  for (const big of [true, false]) for (let seed = 1; seed < 7; seed++) {
    const o = hive(seed, big), list = o.AK.Fleet.plan('hive', seed, 3).flatMap(t => t.bricks);
    for (const s of list) if (!s.beam && !s.gun) { assert.ok(s.flesh, 'роль органа'); assert.ok(s.flesh === 'tooth' || s.local.length / 2 >= 7, `${s.flesh}: вершин ${s.local.length / 2}`); assert.ok(s.hp >= 1 && s.hp <= 4); }
    assert.ok(list.some(s => s.flesh === 'sac' || s.flesh === 'egg'), 'есть что лопнуть');
  }
  const { AK } = hive(); for (const n of AK.Fleet.NAMES) if (n !== 'hive') for (const t of AK.Fleet.plan(n, 5, 2)) for (const s of t.bricks) assert.ok(!s.flesh, n);
});

// Корабль, где есть клетка с такой тканью, и чистое место под ней: соседей, что мешают подлететь, убираем
function with_(tissue, ok = () => true, zone = null) {
  for (let seed = 1; seed < 40; seed++) {
    const o = hive(seed, true, zone), k = o.find(k => k.tissue === tissue && k.y > 120 && ok(k, o))[0]; if (!k) continue;
    for (const q of o.G.bricks) if (q !== k && q.alive && q.y > k.y && Math.abs(q.x - k.x) < q.rad + 90) q.alive = false;
    o.heard.length = 0; return { ...o, k };
  }
  assert.fail('нет корабля, где есть ' + tissue);
}
// Мяч бьёт клетку снизу с наклоном; ответ — скорость до удара и сразу после, и сколько кадров его держали
function strike(o, vx = 180) {
  const { b, k, G } = o; Object.assign(b, { stuck: false, x: k.x - 6, y: k.y + k.ey + b.r + 26, vx, vy: -600, w: 0, keen: 0, volt: 0 }); const hp = k.hp; let was = [b.vx, b.vy], held = 0;
  for (let i = 0; i < 120; i++) { was = b.grip ? was : [b.vx, b.vy]; o.step(1); if (b.grip) held++; else if (held || k.hp < hp || !k.alive) break; }
  assert.ok(G.balls.includes(b)); return { was, now: [b.vx, b.vy], held, lost: hp - k.hp };
}
const speed = v => Math.hypot(...v);

test('у каждого корабля есть все главные ткани, рот — редкость, и на орган их не больше двух', () => {
  const n = {}; let all = 0;
  for (let seed = 1; seed < 20; seed++) { const o = hive(seed); for (const t of o.AK.Fleet.plan('hive', seed, 2)) { for (const p of t.pods) assert.ok(p.list.filter(i => t.bricks[i].tissue === 'mouth').length <= 2, p.name); for (const s of t.bricks) if (s.tissue) { n[s.tissue] = (n[s.tissue] || 0) + 1; if (s.tissue !== 'air') all++; } } }
  assert.ok(n.mouth / all < 0.09 && n.mouth / all > 0.02, 'рты ' + n.mouth / all); assert.ok(n.muscle / all > 0.12 && n.meat / all > 0.12 && n.bone / all > 0.1 && n.slime / all > 0.1 && n.nerve > 0 && n.bubble > 0, JSON.stringify(n));
});

test('мышца пружинит: мяч отскакивает сразу, в понятную сторону и с той же скоростью, а на ней остаются вмятина и рана', () => {
  const o = with_('muscle'), r = strike(o); assert.equal(r.held, 0, 'не держит'); assert.equal(r.lost, 1); assert.ok(r.now[1] > 0, 'отскочил вниз: ' + [r.was, r.now]); assert.ok(Math.abs(speed(r.now) / speed(r.was) - 1) < 0.25);
  assert.ok(o.k.jelly.press > 0 && o.k.wounds.length === 1); o.rest(20); assert.equal(o.k.jelly.press, 0, 'вмятина расправилась'); assert.ok(o.heard.includes('splat') && !o.heard.includes('brick'));
});

test('мякоть — батут: мяч утопает, разворачивается и вылетает туда же и так же быстро, как от стены; не замирает и не дёргается', () => {
  const o = with_('meat'), { b, k } = o; Object.assign(b, { stuck: false, x: k.x - 6, y: k.y + k.ey + b.r + 20, vx: 180, vy: -600, w: 0, keen: 0, volt: 0 }); const hp = k.hp; for (let i = 0; i < 20 && !b.grip; i++) o.step(1);
  const g = b.grip; assert.ok(g && g.k === k && g.soft, 'увяз'); assert.equal(k.hp, hp, 'пока только коснулся'); const v = Math.hypot(g.vx, g.vy); let t = 0, deep = 0, at = null, still = 0, x = b.x, y = b.y; const V = [];
  while (b.grip && t < 60) { o.step(1); t++; deep = Math.max(deep, k.jelly.press); if (at === null && k.hp < hp) at = k.jelly.press; const d = Math.hypot(b.x - x, b.y - y) * 60; V.push(d); still = d < 15 ? still + 1 : 0; assert.ok(still < 3, 'замер: ' + V.map(Math.round)); assert.ok(d < v * 1.3, 'рывок: ' + V.map(Math.round)); x = b.x; y = b.y; }
  assert.ok(deep > b.r * 1.3, 'глубина ' + deep); assert.ok(at > b.r, 'ранена в глубине: ' + at); assert.equal(k.hp, hp - 1); assert.ok(t > 7 && t < 15, 'внутри кадров: ' + t); assert.ok(V[0] > v * 0.5 && V.at(-1) > v * 0.5, 'у края быстро, в глубине медленно: ' + V.map(Math.round)); assert.ok(b.trail.length > 4, 'хвост цел');
  const sp = speed([b.vx, b.vy]); assert.ok(Math.abs(sp / v - 1) < 0.1, 'скорость та же'); assert.ok((b.vx * g.vx + b.vy * g.vy) / sp / v > 0.99, 'туда, куда отскочил бы от стены'); assert.ok(b.vy > 0);
  for (const n of ['squish', 'plop', 'splat']) assert.ok(o.heard.includes(n), n); assert.ok(o.m.flesh.threads.length > 0); o.rest(60); assert.equal(k.jelly.press, 0, 'распрямилась');
});

test('мякоть: чем положе удар, тем мельче и короче; вылез не внутри соседней клетки', () => {
  const dive = vx => { const o = with_('meat'), { b, k } = o; Object.assign(b, { stuck: false, x: k.x - vx * 0.06, y: k.y + k.ey + b.r + 24, vx, vy: -Math.sqrt(470 * 470 - vx * vx), w: 0 }); let deep = 0, t = 0, was = null; for (let i = 0; i < 50; i++) { o.step(1); if (b.grip?.soft) { was = was || b.grip; t++; deep = Math.max(deep, was.D); } else if (was) break; } return was && { deep, T: was.T, b, o, k }; };
  const a = dive(20), c = dive(300); assert.ok(a && c); assert.ok(c.deep < a.deep * 0.9 && c.T < a.T, [a.deep, c.deep, a.T, c.T]);
  for (const r of [a, c]) for (const q of r.o.G.bricks) if (q.alive && q !== r.k) assert.ok(!r.o.AK.P.circleVsPoly(r.b.x, r.b.y, r.b.r - 2, q.world, q.orient), 'внутри соседа');
});

test('пуповины: вместе держат половину того, что держат клетки органа, и каждая — от 6 до 15 ударов', () => {
  for (const big of [true, false]) for (let seed = 1; seed < 12; seed++) { const o = hive(seed, big); for (const t of o.AK.Fleet.plan('hive', seed, 1)) for (const p of t.pods) {
    const cells = p.list.reduce((n, i) => n + (t.bricks[i].gun ? 0 : t.bricks[i].hp), 0), cords = p.beams.map(i => t.bricks[i]), sum = cords.reduce((n, c) => n + c.hp, 0);
    for (const c of cords) { assert.ok(c.hp >= 6 && c.hp <= 15, p.name + ' ' + c.hp); assert.equal(c.tissue, 'cord'); } if (cords.every(c => c.hp > 6 && c.hp < 15)) assert.ok(Math.abs(sum / cells - 0.5) < 0.12, `${p.name}: клетки ${cells}, пуповины ${sum}`);
  } }
});

test('пуповина: мяч от неё отскакивает, каждый удар — рана и кровь, огнём с одного раза не пережечь; порвал — стон, а не скрежет железа', () => {
  const o = hive(4), q = o.m.pods.find(q => q.hooks.length > 1), k = q.hooks[0].beam, full = k.hp; assert.ok(full >= 6);
  for (const c of q.bricks) if (c.y > k.y - 400 && Math.abs(c.x - k.x) > 0) c.ghost = true;
  Object.assign(o.b, { stuck: false, x: k.x - k.ex - o.b.r - 14, y: k.y, vx: 600, vy: -160, w: 0, keen: 0 }); for (let i = 0; i < 20 && k.hp === full; i++) o.step(1);
  assert.equal(k.hp, full - 1); assert.ok(!o.b.grip && o.b.vx < 0, 'отскочил'); assert.equal(k.wounds.length, 1); assert.ok(o.m.flesh.goo.some(d => d.c === 2), 'кровь'); assert.ok(o.heard.includes('gash'));
  o.G.damageBrick(k, 99, k.x, k.y, 0, -500, 400, 0, 1, null); assert.equal(k.hp, full - 4, 'огонь снимает не больше трёх');
  o.p.slime = 0; o.G.input.x = k.x; for (let i = 0; i < 120; i++) { o.G.input.x = k.x; o.rest(1); } assert.equal(o.p.slime, 0, 'кровь ракетку не держит');
  while (k.alive) o.G.damageBrick(k, 1, k.x, k.y, 0, -300, 300, 0, 1, null); o.rest(3); assert.ok(o.heard.includes('rip') && o.heard.includes('moan')); assert.ok(!o.heard.includes('groan') && !o.heard.includes('chainSnap')); assert.equal(q.mode, 'hang', 'висит на второй');
});

test('кость твёрдая: четыре удара, сухой стук и трещины, а не раны', () => {
  const o = with_('bone'); assert.equal(o.k.hp, 4); const r = strike(o); assert.equal(r.held, 0); assert.equal(r.lost, 1); assert.ok(o.k.cracks.length > 0 && !o.k.wounds); assert.ok(o.heard.includes('bone') && !o.heard.includes('splat')); assert.equal(o.F.soft(o.k), false);
  for (let i = 0; i < 3; i++) strike(o); assert.ok(!o.k.alive); assert.ok(o.heard.includes('boneBreak'));
});

test('слизь: первый удар сбивает только её, мяч вязнет на секунду; второй бьёт уже по голому мясу', () => {
  const o = with_('slime'), full = strike(o); assert.equal(full.held, 0); assert.equal(o.k.coat, 0); assert.ok(!o.k.wounds, 'мясо цело'); assert.ok(speed(full.now) < speed(full.was) * 0.65, 'вязнет: ' + speed(full.now)); assert.ok(o.m.flesh.threads.length >= 3);
  let t = 0; while (o.b.gunk > 0 && t < 200) { Object.assign(o.b, { x: 360, y: 500 }); o.step(1); t++; } assert.ok(t > 40 && t < 90, 'кадров: ' + t); for (let i = 0; i < 90; i++) { Object.assign(o.b, { x: 360, y: 500 }); o.step(1); } assert.ok(speed([o.b.vx, o.b.vy]) > speed(full.was) * 0.75, 'разогнался');
  strike(o); assert.ok(o.k.wounds.length === 1, 'теперь ранено мясо'); strike(o); assert.ok(!o.k.alive);
});

test('рот глотает, жуёт, раздувается и плюёт мяч в полтора раза быстрее — в случайную сторону, но не вбок и не в свой орган', () => {
  const ways = []; for (let n = 0; n < 24; n++) {
    const o = with_('mouth', k => k.hp > 1 && k.ex > 28), { b, k, F } = o, hp = k.hp; F.spill(o.G, 60, 60, n * 3 % 17 + n); o.m.flesh.goo.length = 0; /* сид один — сдвигаем случай */ Object.assign(b, { stuck: false, x: k.x, y: k.y + k.ey + b.r + 12, vx: 90, vy: -460, w: 0 }); for (let i = 0; i < 20 && !b.grip; i++) o.step(1); const g = b.grip; assert.ok(g && g.k === k && !g.soft, 'проглотил'); let t = 0, puff = 0, go = null; while (b.grip && t < 90) { o.step(1); t++; if (g.puff > 0.9) { puff++; go = [g.goX, g.goY]; } }
    assert.ok(t > 34 && t < 54, 'держал кадров: ' + t); assert.ok(puff > 2, 'раздулся перед плевком'); assert.equal(k.hp, hp - 1); const v = speed([b.vx, b.vy]), norm = () => o.G.targetSpeed() * o.AK.Flow.up(o.G, b); assert.ok(v > norm() * 1.35 && v < norm() * 1.55, 'быстрее: ' + v / norm());
    const x = b.vx / v, y = b.vy / v; assert.ok(x * go[0] + y * go[1] > 0.99, 'куда повернул губы, туда и плюнул'); assert.ok(Math.abs(y) >= F.STEEP - 0.03, 'не вбок: ' + y); ways.push(x); assert.ok(b.gob && b.slimy > 1, 'в слизи'); for (const q of k.pod.bricks) if (q.alive && q !== k) assert.ok(!o.AK.P.circleVsPoly(b.x + x * 20, b.y + y * 20, b.r - 2, q.world, q.orient), 'в свой орган');
    for (const n of ['squish', 'chew', 'puffUp', 'spew']) assert.ok(o.heard.includes(n), n);
    if (n === 0) { const at = []; for (let i = 0; i < 66; i++) { if (b.y > 640 || b.y < 500) Object.assign(b, { x: 360, y: 560 }); b.gob = null; o.step(1); at.push(speed([b.vx, b.vy]) / norm()); } assert.ok(at[10] > 1.2 && at.at(-1) < 1.15, 'за секунду возвращается к обычной: ' + [at[10], at.at(-1)]); }
  }
  assert.ok(Math.min(...ways) < -0.15 && Math.max(...ways) > 0.15, 'в разные стороны: ' + ways.map(v => v.toFixed(1)));
});

test('мяч изо рта обо что первым ударится, там и клякса; ракетку это не пачкает', () => {
  const o = with_('mouth'), { b, m, G, p } = o; Object.assign(b, { stuck: false, x: 100, y: 640, vx: -600, vy: -330, spat: 1, slimy: 2, gob: [-0.876, -0.482] }); const n = m.flesh.smears.length; for (let i = 0; i < 20 && b.gob; i++) o.step(1); assert.equal(b.gob, null); assert.ok(m.flesh.smears.length > n && o.heard.includes('splat')); assert.ok(b.slimy < 1);
  p.slime = 0; Object.assign(b, { x: p.x, y: p.y - 60, vx: 60, vy: 600, spat: 1, slimy: 2, gob: [0.1, 0.995] }); m.flesh.goo.length = 0; for (let i = 0; i < 12; i++) o.step(1); assert.equal(b.gob, null); assert.ok(!(p.slime > 0), 'ракетка не вязнет'); void G;
});

test('нерв бьёт разрядом по ближайшим клеткам своего органа, а чужих не трогает', () => {
  const o = with_('nerve', () => true, 'brain'), kin = o.k.pod.bricks.filter(q => q !== o.k && q.alive && q.flesh), sum = l => l.reduce((n, q) => n + Math.max(0, q.hp), 0), others = o.find(q => q.pod !== o.k.pod), before = sum(kin), far = sum(others);
  const mine = o.F.kin(o.k); assert.ok(mine.length > 0 && mine.length <= o.F.SHOCK);
  const r = strike(o); assert.equal(r.lost, 1); assert.equal(before - sum(kin), mine.length); assert.equal(sum(others), far); assert.ok(o.heard.includes('nerve') && o.G.arcs.length > 0);
});

test('пузырь лопается, и мяч летит дальше, не меняя пути', () => {
  const o = with_('bubble'), { b, k } = o; Object.assign(b, { stuck: false, x: k.x, y: k.y + k.ey + b.r + 12, vx: 60, vy: -620, w: 0, keen: 0 }); for (let i = 0; i < 12 && k.alive; i++) o.step(1); assert.ok(!k.alive); assert.ok(!b.grip && b.vy < -400, 'летит вверх: ' + b.vy);
});

test('зубы твёрдые: мяч от них отскакивает сразу', () => {
  const o = with_('tooth'); assert.equal(o.F.soft(o.k), false); const r = strike(o); assert.equal(r.held, 0);
});

test('мешок лопается с одного удара, и жижа льётся; ракетка под ней вязнет, потом обсыхает', () => {
  const o = hive(), k = o.find(k => k.flesh === 'sac').sort((a, b) => b.rad - a.rad)[0]; assert.equal(k.hp, 1); assert.equal(k.tissue, 'bubble');
  o.G.destroyBrick(k, 0, 0, 300); assert.ok(o.m.flesh.goo.length > 15, 'капель ' + o.m.flesh.goo.length); assert.ok(o.heard.includes('sacPop')); assert.ok(o.said.length > 0);
  let wet = 0; for (let i = 0; i < 180; i++) { o.G.input.x = k.x; o.rest(1); wet = Math.max(wet, o.p.slime); } assert.ok(wet > 0.3, 'попало на ракетку: ' + wet); assert.ok(wet <= o.F.SLIME_MAX);
  const run = slime => { o.p.slime = slime; o.p.vx = 0; o.p.x = 200; let top = 0; for (let i = 0; i < 24; i++) { o.G.input.x = 620; o.p.slime = slime; o.m.flesh.goo.length = 0; o.rest(1); top = Math.max(top, Math.abs(o.p.vx)); } return top; };
  const dry = run(0), slow = run(2); assert.ok(slow < dry * 0.45, `сухая ${dry}, в слизи ${slow}`);
  o.p.slime = 1; o.m.flesh.goo.length = 0; o.rest(90); assert.equal(o.p.slime, 0, 'обсохла');
});

test('капли не копятся: жижа уходит в море, со стенок стекает', () => {
  const o = hive(); for (const k of o.find(() => true)) o.G.destroyBrick(k, 200, -100, 300); assert.ok(o.m.flesh.goo.length <= 110);
  for (let i = 0; i < 60 * 12; i++) { o.G.input.x = 360; o.rest(1); if (o.m.phase !== 'ship') break; } const f = o.m.flesh; assert.ok(f.goo.length < 30 && f.smears.length <= 14 && f.threads.length < 25, JSON.stringify([f.goo.length, f.smears.length, f.threads.length]));
});

test('вещь рухнула вместе с мячом во рту — мяч не пропал и не застрял', () => {
  const o = with_('mouth', k => k.hp > 1 && k.ex > 28); Object.assign(o.b, { stuck: false, x: o.k.x, y: o.k.y + o.k.ey + o.b.r + 4, vx: 60, vy: -620 }); for (let i = 0; i < 20 && !o.b.grip; i++) o.step(1); assert.ok(o.b.grip, 'проглотил');
  for (const h of o.k.pod.hooks) if (h.beam.alive) o.G.destroyBrick(h.beam, 0, 0, 300);
  let free = false; for (let i = 0; i < 120; i++) { o.step(1); if (!o.b.grip) { free = true; break; } } assert.ok(free); assert.ok(Number.isFinite(o.b.x + o.b.y + o.b.vx + o.b.vy)); assert.ok(o.G.balls.includes(o.b));
});

test('сердце бьётся, корабль дышит; кончился корабль — тихо', () => {
  assert.ok(hive().AK.Fleet.plan('hive', 6, 0).some(t => t.pods.some(p => p.name === 'heart'))); const o = hive(6, true, 'heart'), q = o.m.pods.find(q => q.name === 'heart'); assert.ok(q, 'сердце есть на каждом таком корабле');
  for (let i = 0; i < 60 * 40 && !(q.y + o.m.scroll > o.G.T - 20); i++) o.rest(1);
  o.heard.length = 0; o.rest(60 * 8); assert.ok(o.heard.filter(n => n === 'throb').length >= 6, 'стук'); assert.ok(o.heard.includes('breath'));
  o.m.phase = 'boss'; o.heard.length = 0; for (let i = 0; i < 300; i++) o.F.step(o.G, STEP, { sfx: n => o.heard.push(n), pan: () => 0, surfAt: () => 800, brew: () => true }); assert.deepEqual(o.heard, []);
});
