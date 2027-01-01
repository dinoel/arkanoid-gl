'use strict';
// node --test tests/disco-volley.test.cjs — шар «Последнего танца» бросает в ракетку зеркала, а без скорлупы — зубья шестерён (disco-volley.js)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const STEP = 1 / 60;
function start(seed = 3, { big = false, told = true } = {}) {
  const AK = game(seed, { water: false }), G = AK.G, D = AK.Disco, V = D.Volley, said = [], heard = [];
  for (const n of ['glint', 'fling', 'parry', 'chip', 'mirror', 'gearHit']) AK.A[n] = (p, how) => heard.push(n + (how ?? ''));
  AK.UI.banner = s => said.push(s);
  G.big = big; D.from = null;
  G.newGame(seed, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'disco')), 'puzzle');
  G.update(STEP);
  const g = G.disco, p = G.paddle, b = G.balls[0];
  const rest = () => { for (const q of G.balls) if (!q.grip) Object.assign(q, { stuck: false, x: 40, y: 700, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; G.lives = 3; };
  // шаги, пока watch не скажет true; x — где стоит ракетка: число или функция
  const secs = (t, watch, x) => { for (let i = 0; i < t * 60; i++) { rest(); G.input.active = true; if (x !== undefined) G.input.x = typeof x === 'function' ? x() : x; G.update(STEP); if (watch?.()) return true; } return false; };
  const lose = n => { for (let i = 0; n > 0 && i < D.N; i++) { const k = i * 37 % D.N; if (k !== g.gold && g.hp[k]) { g.hp[k] = 0; g.gone[k] = 1; g.left--; n--; } } };
  const dance = (n = 20) => { g.stage = 'dance'; g.lit = 1; lose(n); g.next = 1e8; g.fire = 0; if (told) g.told.volley = 1; };
  const ring = core => { lose(130); g.stage = 'ring'; g.at = 5; g.core = core; g.ruin = g.hp.slice(); g.now = null; D.adrift(g); g.next = 1e8; g.fire = 0; if (told) g.told.volley = 1; };
  return { AK, G, D, V, g, p, b, secs, lose, dance, ring, said, heard };
}
const half = p => p.hw + p.r;

test('пока дыр нет, шар терпит; от первой дыры — тишина, потом один осколок, в другой раз два, потом по три: каждый — на сильную долю такта', () => {
  const { D, V, g, secs, said } = start(5, { told: false }); g.stage = 'dance'; g.lit = 1;
  assert.equal(secs(20, () => g.volley, 360), false, 'целый шар ничего не бросает');
  g.next = g.t + 1e4; const from = g.t, log = [], lands = []; let e = null;
  secs(75, () => {
    if (g.volley && g.volley !== e) { e = g.volley; log.push({ t: g.t, n: e.shots.length, e }); }
    if (e) for (const s of e.shots) if ((s.hit || s.over) && s.gone && !s.done) { s.done = true; lands.push([e, e.t]); }
    return log.length === 4;
  }, 360);
  assert.deepEqual(log.map(q => q.n), [1, 2, 3, 3]); assert.ok(log[0].t - from > 8.9 && log[0].t - from < 9.2, 'первый — через ' + (log[0].t - from));
  for (let i = 1; i < 4; i++) assert.ok(log[i].t - log[i - 1].t > V.REST + 3, 'передышка');
  assert.ok(lands.length >= 6); for (const [, t] of lands) assert.ok(Math.abs(t / 3 - Math.round(t / 3)) < 0.03, 'долетел на сильную долю: ' + t);
  assert.equal(log[0].e.shots[0].aim, V.SLOW, 'в первый раз целится вдвое дольше'); assert.equal(log[1].e.shots[0].aim, V.AIM); assert.ok(said.includes('IT THROWS ITS MIRRORS'));
  assert.ok(D.KEEP > 0.4);
});

test('стоишь на месте — осколок придёт под самый край и надколет ракетку: она короче, а через восемь секунд прежняя', () => {
  for (const big of [false, true]) {
    const { V, g, p, secs, dance, said, heard } = start(4, { big }); dance(); secs(1, null, 360); const hw = p.hw, left = g.left;
    assert.ok(secs(9, () => p.bit > 0, 360), 'попал'); assert.equal(V.fate({ paddle: p }, g.volley ? g.volley.shots[0].x : p.x + 0.76 * half(p)), 'chip');
    assert.equal(g.left, left - 1, 'зеркало разбилось о край'); assert.ok(heard.includes('chip') && said.includes('THE PADDLE IS CHIPPED'));
    secs(0.6, null, 360); assert.ok(p.hw < hw * 0.75, 'короче: ' + p.hw + ' против ' + hw); assert.equal(p.stun, 0, 'но слушается');
    g.fire = 1e8; secs(V.CHIPPED, null, 360); assert.ok(Math.abs(p.hw - hw) < 1, 'отросла');
  }
});

test('подставил середину — осколок летит обратно, выбивает ещё одно зеркало, и вокруг бегут трещины; отошёл — зеркало возвращается на место', () => {
  const { V, G, g, p, secs, dance, heard } = start(6); dance(); secs(0.2, null, 360); let left = g.left, cracked = g.hp.filter(h => h === 1).length, score = G.score;
  const spot = () => { const s = g.volley?.shots[0]; return s?.still ? s.x : 360; };
  assert.ok(secs(9, () => g.volley?.shots[0].hit, spot), 'отбил'); assert.equal(V.fate(G, g.volley.shots[0].x), 'back'); assert.equal(p.bit, 0); assert.ok(heard.includes('parry0'));
  const at = g.volley.shots[0].hit.i; assert.ok(g.hp[at] > 0 && at !== g.gold); g.fire = 1e8;
  assert.ok(secs(2, () => !g.volley, 360)); assert.equal(g.hp[at], 0, 'разбил то, куда летел'); assert.equal(g.left, left - 2, 'брошенное и ещё одно');
  assert.ok(g.hp.filter(h => h === 1).length > cracked + 1, 'трещины'); assert.ok(G.score > score + 600);
  // отошёл
  left = g.left; g.fire = 0; g.salvos = 0; const away = () => { const s = g.volley?.shots[0]; return s?.still ? (s.x > 360 ? s.x - 190 : s.x + 190) : 360; };
  assert.ok(secs(9, () => g.home.length, away), 'нырнуло'); g.fire = 1e8; assert.equal(g.left, left - 1); assert.equal(p.bit, 0);
  const i = g.home[0].i; secs(2, null, 360); assert.equal(g.left, left); assert.ok(g.hp[i] > 0, 'вернулось на своё место'); assert.ok(heard.includes('fling2') && heard.includes('mirror2'));
});

test('мяч потерян, а осколок ещё летит: край ракетки не ломается, и зеркало возвращается', () => {
  const { G, g, p, secs, dance, said } = start(4); dance(); assert.ok(secs(9, () => g.volley?.shots[0].gone, 360)); const left = g.left;
  for (let i = 0; i < 120 && !g.home.length; i++) { G.state = 'serve'; for (const b of G.balls) b.stuck = true; G.input.x = 360; G.update(STEP); }
  assert.ok(g.home.length); assert.equal(p.bit, 0); assert.ok(!said.includes('THE PADDLE IS CHIPPED')); g.fire = 1e8; secs(2, null, 360); assert.equal(g.left, left + 1);
});

test('и у самой стенки осколок можно взять серединой, а золотое зеркальце шар бережёт', () => {
  for (const [big, wall] of [[false, 0], [false, 720], [true, 0], [true, 720]]) {
    const { V, G, g, p, secs, dance } = start(7, { big }); dance(); g.salvos = 2;
    const x = () => { const e = g.volley, s = e?.shots.find(q => q.still && !q.hit && !q.over); return s ? s.x : wall; };
    for (let n = 0; n < 2; n++) { g.fire = 0; assert.ok(secs(3, () => g.volley, wall)); const e = g.volley; secs(12, () => { for (const s of e.shots) assert.ok(s.i !== g.gold && s.hit?.i !== g.gold); return !g.volley; }, x); assert.ok(e.shots.every(s => s.hit), `стенка ${wall}: отбито ${e.shots.filter(s => s.hit).length} из ${e.shots.length}`); }
    assert.equal(p.bit, 0); assert.equal(g.hp[g.gold], 2); assert.equal(V.fate(G, p.x), 'back');
  }
});

test('броски не мешают событиям: не бросает, пока идёт завод, гость или темнота, и после броска до события — восемь секунд', () => {
  const { V, g, secs, lose } = start(9); g.stage = 'dance'; g.lit = 1; lose(6); g.next = g.t + 22; g.fire = g.t + V.FIRST; g.told.volley = 1;
  let was = null, end = -9, thrown = 0, over = -9; const kinds = [];
  secs(170, () => {
    assert.ok(!(g.volley && g.now), 'разом'); const e = g.volley || null;
    if (e && !was) { thrown++; assert.ok(g.t - end > V.CALM - 0.1, 'после события ' + (g.t - end)); }
    if (!e && was) over = g.t; was = e;
    if (g.now) { if (end < g.t - 0.1) { kinds.push(g.now.kind); assert.ok(g.t - over > V.ROOM - 0.1, 'до события ' + (g.t - over)); } end = g.t; }
  }, 360);
  assert.ok(thrown >= 4 && kinds.length >= 4, thrown + ' ' + kinds);
});

test('без скорлупы летят раскалённые зубья: отбил — досталось шестерне; выбил шестерню раньше — бросать нечем', () => {
  const { D, G, g, p, secs, ring, said, heard } = start(8); ring(4); const life = () => g.gears.reduce((n, q) => n + Math.max(0, q.hp), 0), all = life();
  assert.ok(secs(2, () => g.volley, 360)); const e = g.volley; assert.equal(e.shots.length, 2); assert.ok(said.includes('IT THROWS ITS TEETH'));
  const x = () => { const s = e.shots.find(q => q.still && !q.hit && !q.over); return s ? s.x : 360; };
  assert.ok(secs(10, () => { for (const s of e.shots) if (s.on && !s.hit && !s.over) assert.ok(s.gear && D.place(g, s.gear.at)[2] > -40, 'с нашей стороны'); return !g.volley; }, x));
  assert.ok(e.shots.every(s => s.hit?.gear)); assert.equal(life(), all - 2, 'каждый снял с шестерни один удар'); assert.equal(p.bit, 0); assert.ok(heard.includes('parry1') && heard.includes('gearHit0') || heard.some(h => h.startsWith('gearHit')));
  g.fire = 0; assert.ok(secs(2, () => g.volley, 360)); const f = g.volley; assert.equal(f.shots.length, 3); assert.ok(secs(2, () => f.t > 1, 360)); f.shots[0].gear.hp = 0; secs(0.1, null, 360); assert.ok(f.shots[0].over && !f.shots[0].gone);
  D.wake(G); assert.equal(g.volley, null, 'в финале всё гаснет');
});

test('прицел останавливает и осколок, а какое зеркало сорвётся, знает наперёд', () => {
  const { AK, G, D, V, g, b, secs, dance } = start(5); dance(); g.salvos = 2; assert.ok(secs(3, () => g.volley?.t > 2.5, 360));
  const e = g.volley, s = e.shots[0], t = e.t, wait = (s.at + s.aim + V.LOCK - t) * e.beat;
  assert.equal(V.torn(g, s.i, wait - 0.05), false); assert.equal(V.torn(g, s.i, wait + 0.05), true); assert.equal(V.torn(g, (s.i + 1) % D.N, 9), false);
  Object.assign(b, { stuck: false, x: 120, y: 600, vx: 0, vy: -300 }); G.state = 'play'; G.focus.ready = true;
  assert.ok(AK.Focus.begin(G, 1)); for (let i = 0; i < 120; i++) G.update(STEP); assert.equal(e.t, t, 'мир стоит'); assert.equal(g.volley, e);
});

test('пока летят осколки, прицел не врёт', () => {
  const { AK, G, D, g, b, dance } = start(5), rnd = AK.U.rng(4), hit = []; dance(60);
  const ball = D.ball; D.ball = (GG, q) => { const [cx, cy] = D.mid(g), r = Math.hypot(q.x - cx, q.y - cy), i = D.rim(g, (q.x - cx) / r, (q.y - cy) / r), was = g.hp[i], ok = ball(GG, q); if (ok) hit.push({ i, kind: was ? 'mirrorlet' : 'hole' }); return ok; };
  let n = 0, off = 0;
  for (let k = 0; k < 60; k++) {
    g.hp.fill(2); g.left = D.N; for (let i = 0; i < 90; i++) { const j = Math.floor(rnd() * D.N); if (g.hp[j] && j !== g.gold) { g.hp[j] = 0; g.left--; } } g.inside.length = g.home.length = g.queue.length = 0; b.grip = null;
    if (!g.volley) { g.fire = 0; g.salvos = 2; for (let i = 0; i < 120 && !g.volley; i++) { Object.assign(b, { stuck: false, x: 40, y: 700, vx: 0, vy: -1 }); G.lives = 3; G.state = 'play'; G.update(STEP); } }
    let x, y; do { x = rnd.range(30, 690); y = rnd.range(90, 880); } while (Math.hypot(x - D.X, y - D.Y) < 200);
    const a = Math.atan2(D.Y - y, D.X - x) + rnd.range(-0.35, 0.35); Object.assign(b, { stuck: false, x, y, vx: Math.cos(a), vy: Math.sin(a), w: 0, nova: 0, dead: false }); G.lives = 3; G.state = 'play'; G.focus.ready = true; G.focus.aim = null;
    if (!AK.Focus.begin(G, 1)) continue;
    AK.Focus.steer(G.focus.aim, a); const seen = {}; AK.Focus.trace(G, b, a, seen); AK.Focus.release(G); hit.length = 0;
    for (let i = 0; i < 240 && b.precise && !hit.length; i++) G.update(STEP);
    if (!['mirrorlet', 'hole'].includes(seen.target?.kind)) continue;
    n++; assert.ok(hit.length, 'обещал и не попал'); if (hit[0].kind !== seen.target.kind || hit[0].i !== seen.target.i) off++;
  }
  assert.ok(n > 40 && off <= 3, `мимо ${off} из ${n}`);
});

test('в заставке шар не бросается, а после обвала скорлупы даёт отдышаться', () => {
  const { G, g, V, secs, dance } = start(3); dance(); G.demo = true; assert.equal(secs(3, () => g.volley, 360), false); G.demo = false;
  g.stage = 'fall'; g.at = 0; g.ruin = g.hp.slice(); g.fire = 0; const over = () => g.stage === 'ring'; assert.ok(secs(12, over, 360)); const t = g.t; assert.ok(secs(12, () => g.volley, 360)); assert.ok(g.t - t > V.OPEN - 0.1);
});
