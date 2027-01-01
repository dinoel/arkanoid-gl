'use strict';
// node --test tests/disco-guests.test.cjs — гости бального зала (disco-guests.js): призраки, осьминог, ракетка-зеркало, люстра
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { game } = require('./headless.cjs');

const STEP = 1 / 60, SOUNDS = ['mirror', 'lightsOn', 'stumble', 'swallow', 'sling', 'choke', 'windup', 'ratchet', 'wound', 'jam', 'cog', 'coil', 'gearHit', 'gearOut', 'gearSink', 'clasp', 'heartbeat', 'powerCut', 'collapse', 'gold', 'ghosts', 'waltz', 'bubble', 'surface', 'scratch', 'jingle', 'crystal', 'crash', 'rootSnap'];
function start(seed = 3, from = null) {
  const AK = game(seed, { water: false }), G = AK.G, D = AK.Disco, L = D.Guests, heard = [], said = [], drag = [];
  for (const n of SOUNDS) AK.A[n] = () => heard.push(n);
  AK.A.drag = s => drag.push(s);
  AK.UI.banner = s => said.push(s);
  D.from = from;
  G.newGame(seed, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'disco')), 'puzzle');
  G.update(STEP);
  const g = G.disco, b = G.balls[0];
  if (!from) { g.stage = 'dance'; g.next = 1e8; }
  const rest = () => { for (const q of G.balls) if (!q.grip) Object.assign(q, { stuck: false, x: 40, y: 560, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; };
  // t секунд с мячом в стороне; watch — остановиться раньше
  const secs = (t, watch) => { for (let i = 0; i < t * 60; i++) { rest(); G.lives = 3; G.update(STEP); if (watch?.()) return true; } return false; };
  const call = (kind, side = 1) => { g.now = { kind, t: 0 }; const old = AK.Disco.kit.rnd; AK.Disco.kit.rnd = Object.assign(() => (side < 0 ? 0.1 : 0.9), { range: old.range, pick: old.pick }); rest(); G.update(STEP); AK.Disco.kit.rnd = old; return g.now; };
  // выбить n зеркал, кроме золотого
  const lose = n => { for (let i = 0; n > 0 && i < D.N; i++) { const k = i * 37 % D.N; if (k !== g.gold && g.hp[k]) { g.hp[k] = 0; g.gone[k] = 1; g.left--; n--; } } };
  // мяч летит в гостя с расстояния far под углом a
  const throwAt = (far = 60, a = Math.PI / 2, v = 500) => { const c = L.target(g), r = c.r + b.r + far; Object.assign(b, { stuck: false, grip: null, x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a), vx: -v * Math.cos(a), vy: -v * Math.sin(a), w: 0, nova: 0 }); G.state = 'play'; };
  return { AK, G, D, L, g, b, secs, call, lose, throwAt, heard, said, drag };
}

test('за игру двое: один добрый, один вредный, в любом порядке, и бывают все четверо', () => {
  const seen = new Set(), first = new Set();
  for (let seed = 1; seed < 40; seed++) {
    const { g, L } = start(seed), two = g.plan.filter(L.is);
    assert.equal(two.length, 2); assert.equal(two.filter(k => k === 'ghosts' || k === 'beam').length, 1, two.join());
    assert.deepEqual([...g.plan].filter(k => !L.is(k)), ['breath', 'dark', 'breath', 'dark', 'breath']);
    assert.ok(L.is(g.plan[0]) && L.is(g.plan[2]), 'гость — первым и третьим'); two.forEach(k => seen.add(k)); first.add(two[0]);
  }
  assert.equal(seen.size, 4); assert.equal(first.size, 4);
  const AK = game(2, { water: false }); AK.Disco.Guests.first = 'lustre';
  AK.G.newGame(2, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'disco')), 'puzzle');
  assert.equal(AK.G.disco.plan[0], 'lustre', 'ссылка &guest=');
});

test('призраки: поймали мяч — кружат, пока он у них, и бросают горячим туда, где зеркала целы', () => {
  const { G, D, L, g, b, call, secs, throwAt, heard, said } = start();
  const e = call('ghosts');
  assert.ok(said.includes('ONE PAIR COMES CLOSER') && heard.includes('ghosts'));
  assert.equal(L.target(g), null, 'пока проступают, сквозь них летит'); secs(3);
  // слева зеркала выбиты: бросать надо вправо
  for (const p of D.PLATES) if (D.spot(g, p)[0] < D.X + 30) { g.hp[p.id] = 0; g.gone[p.id] = 1; g.left--; }
  throwAt(20); let n = 0; while (!b.grip && n++ < 60) { G.lives = 3; G.update(STEP); }
  assert.ok(b.grip && e.hold, 'поймали'); assert.ok(!b.grip.hide, 'мяч видно'); assert.ok(heard.includes('waltz'));
  let t = 0, turned = 0, last = null; while (b.grip && t < 2) { const p = L.pair(e), a = Math.atan2((b.y - p.y + 26) / 15, (b.x - p.x) / 46); if (last !== null) turned += Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last))); last = a; G.update(STEP); t += STEP; }
  assert.ok(t > 0.5 && t < 1, 'кружили ' + t.toFixed(2)); assert.ok(turned > 6, 'не меньше круга');
  assert.ok(b.nova > 0 && heard.includes('sling'));
  let hit = null; const strike = D.ball; D.ball = (GG, q) => { const r = Math.hypot(q.x - D.X, q.y - D.Y), i = D.rim(g, (q.x - D.X) / r, (q.y - D.Y) / r), was = g.hp[i]; const ok = strike(GG, q); if (ok && !hit) hit = { was, x: q.x }; return ok; };
  for (let i = 0; i < 120 && !hit; i++) { G.lives = 3; G.update(STEP); }
  assert.ok(hit && hit.was === 2, 'попали в целое'); assert.ok(hit.x > D.X, 'справа');
  // уходят сами, и потом — тишина
  assert.ok(secs(26, () => !g.now)); assert.ok(g.next - g.t > D.GAP - 0.1);
});

test('бал: пока играет шкатулка, танцуют все и всегда; шаг у них её, а мячу они не мешают', () => {
  const { G, D, L, g, b, call, secs } = start(), pairs = () => Array.from({ length: L.CROWD.n }, (_, i) => L.dancer(g, i)), pace = s => { const was = g.waltz, u = g.t; secs(s); return (g.waltz - was) * L.TURN / (g.t - u); };
  g.next = 1e9; secs(9); assert.ok(pairs().every(p => p.show === 1), 'вышли все');
  for (let k = 0; k < 40; k++) { secs(1); for (const p of pairs()) assert.ok(p.x > 60 && p.x < 660 && p.foot > 690 && p.foot < 830, 'на полу зала'); const q = pairs().sort((x, y) => x.x - y.x); assert.ok(q.at(-1).x - q[0].x > 260, 'не толпой'); }
  assert.ok(Math.abs(pace(2) - 1) < 0.02); assert.equal(L.target(g), null, 'целиться не в кого');
  g.now = { kind: 'breath', t: 0, n: 1 }; secs(1.5); assert.ok(pace(1) < 0.6, 'завод: вязнут'); g.now.choke = true; secs(0.4); assert.ok(pace(0.1) < 0.1, 'заклинило: замерли'); g.now = null; g.rush = 0;
  secs(3); const e = call('ghosts'), c = L.dancer(g, e.who), p = L.pair(e); assert.ok(Math.hypot(c.x - p.x, c.foot - p.foot) < 130, 'подходит та, что танцевала рядом');
  g.now = null; g.next = 1e9; g.stage = 'ring'; const steps = [6, 5, 4, 3, 2, 1].map(n => { g.core = n; secs(3); return pace(1); }); assert.ok(steps.every((v, i) => !i || v < steps[i - 1] - 0.04) && steps[5] < 0.5, 'с каждой раной сердца медленнее: ' + steps.map(x => x.toFixed(2)));
});

test('осьминог: шар дёргается вместе с пластинкой, каждый рывок возвращает зеркало; прицел это знает', () => {
  const { G, D, L, g, call, secs, lose, heard, drag } = start();
  lose(60); const e = call('octo'), n = g.left; let back = 0, was = g.phi, front = 0;
  secs(L.DJ.warn - 0.1); assert.equal(L.target(g), null, 'под водой до него не достать'); assert.ok(heard.includes('bubble'));
  // предсказание поворота сходится с тем, что будет
  secs(1.2); const want = D.phi(g, 1.5); secs(1.5); assert.ok(Math.abs(g.phi - want) < 0.02, `поворот ${g.phi.toFixed(3)}, обещали ${want.toFixed(3)}`);
  was = g.phi; secs(4, () => { if (g.phi < was - 1e-6) back++; else front++; was = g.phi; });
  assert.ok(back > 40 && front > 60, `назад ${back}, вперёд ${front}`);
  secs(3); assert.ok(g.left >= n + 4 && g.left <= n + 12, 'вернулось ' + (g.left - n)); assert.ok(heard.filter(s => s === 'scratch').length > 8); assert.ok(drag.length > 8);
  assert.ok(secs(20, () => !g.now), 'уходит сам'); assert.equal(drag.at(-1), 0, 'музыка отпущена'); secs(2); assert.equal(g.home.length, 0);
  assert.equal(e.hit, 0);
});

test('попал по осьминогу — пластинка срезает целый пояс, шар и музыка отпущены', () => {
  for (const side of [-1, 1]) {
    const { G, D, L, g, b, call, secs, throwAt, heard, said, drag } = start();
    const e = call('octo', side); secs(4); assert.ok(L.target(g)); assert.ok(L.target(g).x * side > D.X * side);
    throwAt(20); for (let i = 0; i < 30 && !e.hit; i++) { G.lives = 3; G.update(STEP); }
    assert.ok(e.hit && e.disc, 'попал'); assert.ok(b.vy > 0, 'мяч отскочил'); assert.ok(said.includes('THE RECORD FLIES!')); assert.equal(drag.at(-1), 0);
    assert.equal(L.target(g), null, 'второй раз не ударить'); const row = e.disc.b, n = D.ROWS[row].n;
    secs(3); assert.equal(D.PLATES.filter(p => p.b === row && g.hp[p.id]).length, 0, 'пояс срезан'); assert.ok(g.left <= D.N - n); assert.ok(heard.includes('choke'));
    assert.ok(secs(4, () => !g.now)); const phi = g.phi; secs(1); assert.ok(Math.abs(g.phi - phi - D.phi(g, 1) + g.phi) < 0.05);
  }
});

test('ракетка-зеркало: угол падения равен углу отражения, под лучом зеркала трескаются и вылетают, мимо — ничего', () => {
  const { G, D, L, g, call, secs, said } = start(), at = x => { G.input.active = true; G.input.x = x; G.paddle.x = x; };
  const e = call('beam', 1); assert.ok(said.includes('THE PADDLE IS A MIRROR')); assert.equal(e.lamp.row, 0);
  const p = G.paddle; at(480); const q = L.ray(G, e), fall = Math.atan2(p.x - e.lamp.bx, q.y - e.lamp.by); assert.ok(Math.abs(fall - Math.atan2(q.dx, -q.dy)) < 1e-9 && q.dy < 0);
  // ведём так, чтобы луч шёл в середину
  const sum = () => g.hp.reduce((a, v) => a + v, 0), mid = () => { const [cx, cy] = D.mid(g); return (cx * (q.y - e.lamp.by) + e.lamp.bx * (q.y - cy)) / (2 * q.y - e.lamp.by - cy); }; // шар качается — и луч за ним
  secs(1.3, () => { at(mid()); }); assert.equal(sum(), 2 * D.N, 'сначала лампа только поворачивается');
  secs(4, () => { at(mid()); }); const n = 2 * D.N - sum(); assert.ok(n >= 8 && n <= 20, 'за четыре секунды: ' + n); { const [cx, cy] = D.mid(g); assert.ok(Math.hypot(e.spot[0] - cx, e.spot[1] - cy) < 60 && e.cells.length); }
  secs(0.2, () => { at(60); }); const m = sum(); secs(1.5, () => { at(60); }); assert.equal(e.spot, null); assert.equal(sum(), m, 'мимо шара — ничего');
  assert.ok(secs(9, () => !g.now));
});

test('люстра: сбил — радуга и трещины; не сбил — падает в воду и глушит только того, кто рядом', () => {
  for (const [near, side] of [[true, 1], [false, 1], [true, -1]]) {
    const { G, D, L, g, call, secs, heard } = start(), at = x => { G.input.active = true; G.input.x = x; G.paddle.x = x; }, x0 = D.X + side * L.LAMP.x;
    const e = call('lustre', side); let still = 0; g.sw.k = 1; g.sw.o = 34; // шар качается вовсю — к приходу люстры притихнет
    assert.ok(secs(L.LAMP.down + L.LAMP.swing + 0.3, () => { at(near ? x0 : D.X - side * 200); still = Math.max(still, Math.abs(e.x - x0)); if (e.t > L.LAMP.down) { const [cx, cy] = D.mid(g); assert.ok(Math.hypot(e.x - cx, e.y - cy) > D.R + L.LAMP.r - 8, 'задела шар: ' + Math.hypot(e.x - cx, e.y - cy).toFixed(0)); } return e.fall; }), 'сорвалась'); assert.ok(still > 35, 'раскачалась на ' + still); assert.ok(heard.filter(s => s === 'jingle').length >= 3);
    assert.ok(L.target(g), 'и в полёте можно сбить');
    assert.ok(secs(3, () => { at(near ? x0 : D.X - side * 200); return e.done; })); assert.ok(e.done - e.fall > 0.9, 'падает ' + (e.done - e.fall).toFixed(2) + ' с — успеешь отойти'); assert.ok(heard.includes('crash'));
    assert.equal(G.paddle.stun > 0, near, `ракетка в ${Math.abs(G.paddle.x - e.x) | 0} px`); assert.equal(D.N - g.left, 0); assert.ok(secs(3, () => !g.now));
  }
  const { G, D, L, g, call, secs, throwAt, heard, said } = start(), e = call('lustre'); secs(4); assert.equal(L.rainbow(g), 0);
  throwAt(20); for (let i = 0; i < 30 && !e.hit; i++) { G.lives = 3; G.update(STEP); }
  assert.ok(e.hit && said.includes('RAINBOW') && heard.includes('crystal')); const n = g.hp.filter(h => h === 1).length; assert.ok(n >= 8 && n <= 12, 'треснуло ' + n); assert.equal(g.left, D.N);
  secs(1); assert.ok(L.rainbow(g) > 0.9); assert.ok(secs(9, () => !g.now)); assert.equal(L.rainbow(g), 0);
});

test('прицел предупреждает о госте: куда показал, там он и окажется, когда мяч долетит', () => {
  let n = 0, miss = 0;
  for (const kind of ['ghosts', 'octo', 'lustre']) for (let k = 0; k < 16; k++) {
    const { AK, G, D, L, g, b, call, secs } = start(k + 2), e = call(kind, k % 2 ? 1 : -1), rnd = AK.U.rng(k + 5);
    secs(3 + rnd() * 3); const c = L.target(g, 0.4); assert.ok(c, kind);
    const x = rnd.range(120, 600), y = 840, a = Math.atan2(c.y - y, c.x - x) + rnd.range(-0.03, 0.03);
    Object.assign(b, { stuck: false, x, y, vx: Math.cos(a), vy: Math.sin(a), w: 0, nova: 0, dead: false, grip: null }); G.state = 'play'; G.lives = 3; G.focus.ready = true; G.focus.aim = null;
    if (!AK.Focus.begin(G, 1)) continue;
    AK.Focus.steer(G.focus.aim, a); const seen = {}; AK.Focus.trace(G, b, a, seen); AK.Focus.release(G);
    const got = () => e.hit || e.hold; let i = 0; while (i++ < 200 && !got() && b.precise) G.update(STEP);
    if (seen.target?.kind === 'guest') { n++; if (!got()) miss++; else { const [ex, ey] = seen.path.slice(-2); assert.ok(Math.hypot((e.hold ? e.hold.b.x : b.x) - ex, (e.hold ? e.hold.b.y : b.y) - ey) < 60, kind); } }
    else assert.ok(!got() || (miss++, true));
  }
  assert.ok(n > 25, 'обещаний ' + n); assert.ok(miss <= 2, `не сбылось ${miss} из ${n}`);
});

test('проиграл — гости впереди те же; старое сохранение без списка событий годится', () => {
  const a = start(4); a.lose(30); a.call('octo'); a.secs(1); a.g.plan.splice(0, 1);
  const o = JSON.parse(JSON.stringify(a.D.save(a.G))); assert.ok(a.D.valid(o)); assert.deepEqual(o.plan.split(' '), ['octo', ...a.g.plan], 'гость, которого не успел сбить, придёт снова');
  const b = start(9, o); assert.deepEqual([...b.g.plan], o.plan.split(' ')); assert.equal(b.g.stage, 'dance');
  const c = start(9, { ...o, plan: 3 }); assert.deepEqual([...c.g.plan], ['breath', 'dark', 'breath']);
});

test('у каждого гостя есть картинка и звук, и на сайт они попадут', () => {
  const root = path.join(__dirname, '..'), gl = fs.readFileSync(path.join(root, 'js', 'disco-gl.js'), 'utf8'), audio = fs.readFileSync(path.join(root, 'js', 'audio.js'), 'utf8');
  const files = gl.match(/const GUESTS = \{[\s\S]*?\n  \};/)[0].match(/[\w-]+\.webp/g); assert.equal(files.length, 6);
  for (const f of files) assert.ok(fs.statSync(path.join(root, 'art', 'disco', f)).size > 5000, f);
  for (const s of ['disco-guests.js', 'disco-guests-draw.js']) for (const [, n] of fs.readFileSync(path.join(root, 'js', s), 'utf8').matchAll(/sfx\('(\w+)'/g)) assert.ok(audio.includes(`A.${n} = `), n);
});
