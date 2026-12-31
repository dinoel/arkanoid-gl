'use strict';
// node --test tests/disco.test.cjs — головоломка «Последний танец» (disco.js): зеркала, прицел, музыкальная шкатулка внутри, завод, темнота, шестерни и сердце, финал
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { game } = require('./headless.cjs');

const STEP = 1 / 60, SOUNDS = ['mirror', 'lightsOn', 'stumble', 'gulp', 'sling', 'cog', 'windup', 'ratchet', 'wound', 'jam', 'powerCut', 'collapse', 'coil', 'gearHit', 'gearOut', 'gearSink', 'clasp', 'heartbeat', 'sink', 'bloom', 'gold', 'clear', 'unstone'];
function start(seed = 3, from = null) {
  const AK = game(seed, { water: false }), G = AK.G, D = AK.Disco, heard = [], scenes = [], said = [], drag = [];
  for (const n of SOUNDS) AK.A[n] = () => heard.push(n);
  AK.A.scene = (name, o) => scenes.push(name + (o?.stage || ''));
  AK.A.still = () => scenes.push('тихо');
  AK.A.drag = s => drag.push(s);
  AK.UI.banner = s => said.push(s);
  D.from = from;
  G.newGame(seed, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'disco')), 'puzzle');
  G.update(STEP);
  const g = G.disco, b = G.balls[0];
  const rest = () => { for (const q of G.balls) if (!q.grip) Object.assign(q, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; };
  const secs = (t, watch) => { for (let i = 0; i < t * 60; i++) { rest(); G.lives = 3; G.update(STEP); if (watch?.()) return true; } return false; };
  // пустить мяч в край шара под углом a и дождаться удара; true — ударил
  const shoot = (a, v = 500) => {
    const r = D.size(g) + b.r + 30;
    Object.assign(b, { stuck: false, grip: null, x: D.X + r * Math.cos(a), y: D.Y + r * Math.sin(a), vx: -v * Math.cos(a), vy: -v * Math.sin(a), w: 0, nova: 0 }); G.state = 'play';
    for (let i = 0; i < 30; i++) { G.lives = 3; G.update(STEP); if (b.grip || b.vx * Math.cos(a) + b.vy * Math.sin(a) > 0) return true; }
    return false;
  };
  // выбить n зеркал, кроме золотого
  const lose = n => { for (let i = 0; n > 0 && i < D.N; i++) { const k = i * 37 % D.N; if (k !== g.gold && g.hp[k]) { g.hp[k] = 0; g.gone[k] = 1; g.left--; n--; } } };
  const ring = core => { lose(130); g.stage = 'ring'; g.at = 5; g.core = core; g.ruin = g.hp.slice(); g.now = null; g.turn = 0.3; };
  // под каким углом на краю стоит шестерня (any — какая годится) или, без any, открыт путь к сердцу; ahead — сколько мяч будет лететь
  const look = (any, ahead = 0.06) => { for (let i = 0; i < 360; i++) { const a = i * 2.399963, q = D.under(g, a, ahead, b.r, D.RING); if (any ? q && any(q) : !q && !D.under(g, a, 0, b.r, D.RING) && !D.under(g, a, 0.12, b.r, D.RING)) return a; } return null; };
  return { AK, look, G, D, g, b, secs, shoot, lose, ring, heard, scenes, said, drag };
}

test('шар — поясá зеркал, у каждого есть соседи, и крутится он ровно в долю музыки', () => {
  const { AK, D, g } = start();
  assert.equal(AK.Levels.filter(l => l.look === 'disco').length, 1);
  assert.ok(D.N > 180 && D.N < 260, 'зеркал: ' + D.N);
  for (const p of D.PLATES) { assert.ok(p.near.length >= 3 && p.near.every(j => D.PLATES[j] && j !== p.id), 'соседи зеркала ' + p.id); assert.ok(p.near.every(j => Math.abs(D.PLATES[j].b - p.b) <= 1)); }
  assert.ok(D.PLATES[g.gold].b > 2 && D.PLATES[g.gold].b < 11, 'до золотого можно достать');
  // от зеркала до зеркала в самом широком поясе — две доли пьесы
  g.stage = 'dance';
  const step = Math.PI * 2 / D.ROUND, beat = 60 / Number(fs.readFileSync(path.join(__dirname, '..', 'js', 'score.js'), 'utf8').match(/P\.disco = \{[^}]*?bpm: (\d+)/)[1]);
  assert.ok(Math.abs((D.phi(g, 2 * beat) - D.phi(g)) / step - 1) < 0.01);
});

test('сначала темно и тихо; первый удар включает свет и музыку, раскалывает зеркало; второй — выбивает', () => {
  const { D, g, shoot, secs, heard, scenes, said } = start();
  secs(3);
  assert.equal(g.stage, 'hush'); assert.equal(g.lit, 0); assert.deepEqual(scenes, ['тихо']); assert.equal(D.done({ disco: g }), 0);
  const phi = g.phi, i = D.rim(g, 1, 0);
  assert.ok(shoot(0));
  assert.equal(g.hp[i], 1, 'треснуло именно то, куда смотрел мяч'); assert.equal(g.left, D.N);
  assert.equal(g.stage, 'dance'); assert.deepEqual(scenes, ['тихо', 'disco1']); assert.ok(heard.includes('lightsOn') && heard.includes('mirror')); assert.ok(said.includes('LAST DANCE'));
  secs(1); assert.ok(g.lit > 0.9 && g.phi > phi, 'горит и крутится');
  g.hp.fill(1);
  const n = g.left; assert.ok(shoot(0)); assert.equal(g.left, n - 1, 'второй удар выбивает одно зеркало');
  assert.ok(D.done({ disco: g }) > 0);
});

test('прицел не врёт: какое зеркало показал, в то мяч и попал — и на полном ходу шара, и когда путь гнётся', () => {
  let n = 0, near = 0; const kinds = new Set();
  for (const mode of ['few', 'many', 'breath', 'ring', 'bare']) {
    const { AK, G, D, g, b, lose } = start(5), rnd = AK.U.rng(11), hit = [];
    const strike = D.ball;
    D.ball = (GG, q) => { const r = Math.hypot(q.x - D.X, q.y - D.Y), i = D.rim(g, (q.x - D.X) / r, (q.y - D.Y) / r), was = g.hp[i], c = g.inside.length, gear = D.under(g, Math.atan2(q.y - D.Y, q.x - D.X), 0, q.r, D.RING)?.i, ok = strike(GG, q); if (ok) hit.push({ kind: g.stage === 'ring' ? (g.inside.length > c ? 'core' : 'gear') : was ? 'mirrorlet' : 'hole', i, gear, x: q.x, y: q.y }); return ok; };
    for (let k = 0; k < 24; k++) {
      g.hp.fill(2); g.gone.fill(0); g.left = D.N; g.inside.length = g.queue.length = g.fly.length = 0; g.stage = 'dance'; g.lit = 1; g.next = 1e8; g.now = null; b.grip = null; g.kick = rnd.range(0, 0.7);
      lose(mode === 'few' ? 10 : 100);
      if (mode === 'breath') g.now = { kind: 'breath', t: rnd.range(0, 4), n: 1 };
      g.gears = D.fresh(); g.loose.length = 0;
      if (mode === 'ring' || mode === 'bare') { // часть шестерён выбита, одну сердце как раз перетягивает, механизм кувыркается
        g.stage = 'ring'; g.at = 5; g.roll = rnd.range(0, 6); g.turn = rnd.range(-0.7, 0.7); g.whirl = k % 3 ? 0 : rnd.range(-8, 8);
        for (const q of g.gears) { q.hp = 4; if (rnd() < (mode === 'bare' ? 0.7 : 0.25)) q.hp = 0; }
        const q = g.gears.find(o => o.hp), to = g.gears.find(o => !o.hp && o.k === q.k); if (to) { q.move = { from: q.at, t: rnd.range(-0.2, 0.9) }; q.at = to.at; }
      }
      let x, y; do { x = rnd.range(30, 690); y = rnd.range(90, 880); } while (Math.hypot(x - D.X, y - D.Y) < 175);
      const a = Math.atan2(D.Y - y, D.X - x) + rnd.range(-0.4, 0.4);
      Object.assign(b, { stuck: false, x, y, vx: Math.cos(a), vy: Math.sin(a), w: 0, nova: 0, dead: false }); G.state = 'play'; G.lives = 3; G.focus.ready = true; G.focus.aim = null;
      if (!AK.Focus.begin(G, 1)) continue;
      AK.Focus.steer(G.focus.aim, a);
      const seen = {}; AK.Focus.trace(G, b, a, seen); AK.Focus.release(G);
      hit.length = 0;
      for (let i = 0; i < 300 && b.precise && !hit.length; i++) G.update(STEP);
      if (!['mirrorlet', 'hole', 'core', 'gear'].includes(seen.target?.kind)) { assert.equal(hit.length, 0, mode + ': прицел обещал пролёт мимо'); continue; }
      n++; assert.ok(hit.length, `${mode}: обещал ${seen.target.kind}, а мяч не попал`);
      kinds.add(mode + ':' + seen.target.kind);
      const [ex, ey] = seen.path.slice(-2), same = hit[0].kind === seen.target.kind && (hit[0].kind !== 'mirrorlet' || hit[0].i === seen.target.i) && (hit[0].kind !== 'gear' || hit[0].gear === seen.target.gear);
      if (!same) near++;   // на самом шве между зеркалами или шестернями кадр может решить иначе
      if (hit[0].kind === 'gear' && same) assert.ok(Math.hypot(hit[0].x - ex, hit[0].y - ey) < 5, mode);
    }
  }
  assert.ok(n > 50 && near <= n * 0.05, `мимо зеркала ${near} из ${n}`);
  for (const k of ['few:mirrorlet', 'many:hole', 'breath:mirrorlet', 'ring:gear', 'bare:gear', 'bare:core']) assert.ok(kinds.has(k), k);
});

test('в дыру мяч влетает, катится по шестерням — каждый зуб звенит — и вылетает с другой стороны горячим, с той же скоростью', () => {
  const { G, D, g, b, shoot, heard } = start();
  g.stage = 'dance'; g.hp.fill(0); g.left = 0; g.next = 1e8; g.hp[0] = 2; g.left = 200;
  for (const a of [0.1, 1.2, 2.4, 3.3, 5]) {
    assert.ok(shoot(a)); assert.ok(b.grip?.hide, 'внутри его не видно снаружи');
    let t = 0; while (b.grip && t < 2) { G.update(STEP); t += STEP; }
    assert.ok(t > 0.4 && t < 0.9, 'внутри ' + t.toFixed(2) + ' с');
    const out = Math.atan2(b.y - D.Y, b.x - D.X), off = Math.abs(Math.atan2(Math.sin(out - a - Math.PI), Math.cos(out - a - Math.PI)));
    assert.ok(off < 0.6, 'с другой стороны');
    assert.ok(b.vx * Math.cos(out) + b.vy * Math.sin(out) > 0 && b.nova > 0, 'летит наружу и горит');
    const v = Math.hypot(b.vx, b.vy); assert.ok(v > 300 && v < 1200, 'скорость ' + v);
  }
  assert.equal(heard.filter(h => h === 'sling').length, 5); assert.ok(heard.filter(h => h === 'cog').length >= 5 * 8, 'звенят зубья'); assert.ok(g.pace, 'и шестерни подхватило');
  assert.equal(heard.filter(h => h === 'gearHit' || h === 'gearOut').length, 5, 'каждый пролёт портит одну шестерню — ту, на которую упал'); assert.ok(D.broken(g) > 0 && g.gears.some(q => q.hp < D.LIFE[q.k]));
});

test('чем больше дыр, тем сильнее тянет, но у ракетки мяч летит прямо, и скорость тяга не меняет', () => {
  const { G, D, g, lose } = start();
  g.stage = 'dance'; assert.equal(D.pullAt(g, 0), 0); let was = 0;
  for (let i = 0; i < 3; i++) { lose(35); assert.ok(D.pullAt(g, 0) > was + 40); was = D.pullAt(g, 0); }
  const near = { x: D.X + 200, y: D.Y, vx: 0, vy: 500 }, far = { x: D.X + 200, y: 880, vx: 300, vy: -400 };
  assert.ok(D.turn(G, near, STEP)); assert.ok(near.vx < 0, 'к шару'); assert.ok(Math.abs(Math.hypot(near.vx, near.vy) - 500) < 1e-6);
  assert.equal(D.turn(G, far, STEP), false); assert.equal(far.vx, 300);
});

test('события — по одному, между ними 25 секунд тишины; первый гость — не раньше чем через 20 с после первой дыры, за ним завод', () => {
  const { D, g, shoot, secs, said } = start(), plan = [...g.plan];
  shoot(0); g.hp.fill(1); assert.equal(g.next, 1e9, 'пока дыр нет, ничего не случится');
  shoot(0); assert.equal(g.left, D.N - 1);
  const log = []; let was = null;
  secs(170, () => { const k = g.now?.kind || null; if (k !== was) { log.push([k, g.t]); was = k; } });
  const kinds = log.filter(e => e[0]); assert.deepEqual(kinds.map(e => e[0]).slice(0, 4), plan.slice(0, 4)); assert.equal(plan[1] + plan[3], 'breathdark');
  assert.ok(kinds[0][1] > 20, 'первый гость на ' + kinds[0][1]);
  for (let i = 0; i + 1 < log.length; i++) if (!log[i][0] && log[i + 1]) assert.ok(log[i + 1][1] - log[i][1] > 24.9, 'тишина ' + (log[i + 1][1] - log[i][1]));
  assert.ok(said.includes('IT WINDS ITSELF UP') && said.includes('THE LIGHTS ARE OUT'));
});

test('завод: сначала трещит ключ, потом тянет всё, даже ракетку, а вальс вязнет; мяч в дыру — шестерни заклинило, и слетел целый пояс', () => {
  const { G, D, g, shoot, lose, secs, heard, said, drag } = start();
  g.stage = 'dance'; g.lit = 1; g.next = 1e8; lose(60); g.now = { kind: 'breath', t: 0, n: 1 }; const key = g.key;
  const calm = D.pullAt(g, 0);
  secs(1); assert.ok(D.pullAt(g, 0) < calm + 200, 'знак раньше тяги'); assert.ok(heard.includes('windup') && heard.filter(h => h === 'ratchet').length > 3 && g.key > key + 1, 'ключ повернулся и щёлкает');
  G.paddle.x = 200; secs(1.6); assert.ok(D.pullAt(g, 0) > calm + 700, 'тянет изо всех сил'); assert.ok(G.paddle.x > 200, 'и ракетку');
  const a = [0, 0.4, 2.8, 3.1, 0.8, 5.6, 1.6, 4.7].find(q => !g.hp[D.rim(g, Math.cos(q), Math.sin(q), 0.06)]) ?? 0;
  g.hp[D.rim(g, Math.cos(a), Math.sin(a))] = 0; for (const j of D.PLATES[D.rim(g, Math.cos(a), Math.sin(a))].near) g.hp[j] = 0;
  g.left = [...g.hp].filter(Boolean).length; const n = g.left;
  assert.ok(shoot(a)); assert.ok(g.now?.choke, 'заклинило'); assert.ok(heard.includes('jam') && said.includes('THE GEARS JAMMED!')); assert.equal(g.home.length, 0, 'зеркала, что летели обратно, упали');
  secs(2); assert.ok(n - g.left >= 4, 'пояс сорван: ' + (n - g.left)); assert.ok(D.broken(g) > 0, 'и шестерня, что заклинила, еле держится'); assert.equal(g.now, null); assert.ok(g.next - g.t > 20, 'и снова тишина');
  // сама по себе она доигрывает завод
  g.now = { kind: 'breath', t: 0, n: 1 }; drag.length = 0; secs(D.WARN + D.LONG + D.FADE + 0.1); assert.equal(g.now, null); assert.ok(heard.includes('wound')); secs(3); assert.deepEqual(drag, [3, -2, 0], 'вальс вязнет, бежит и выравнивается'); assert.ok(D.pullAt(g, 0) < 400);
});

test('пока шкатулка заводится, выбитые зеркала летят из воды на свои места: не помешал — шар подлатан, но не весь; прицел знает, где уже будет зеркало', () => {
  for (const n of [1, 2]) {
    const { D, g, lose, secs, heard } = start(5 + n);
    g.stage = 'dance'; g.lit = 1; g.next = 1e8; lose(90); g.now = { kind: 'breath', t: 0, n }; const was = g.left; let most = 0;
    secs(D.WARN + D.LONG + D.FADE + 4, () => { most = Math.max(most, g.home.length); return false; });
    assert.equal(g.now, null); assert.equal(g.home.length, 0, 'все долетели'); assert.ok(heard.includes('wound'));
    assert.ok(most > 1 && g.left - was >= 4 && g.left - was <= 24, `вернулось ${g.left - was}`);
    assert.equal(g.left, [...g.hp].filter(Boolean).length, 'счёт зеркал верный'); assert.ok(D.done({ disco: g }) < 0.7);
  }
});

test('выбило пробки: 12 секунд темноты, потом свет сам возвращается', () => {
  const { D, g, secs, heard } = start();
  g.stage = 'dance'; g.lit = 1; g.next = 1e8; g.now = { kind: 'dark', t: 0 };
  secs(1); assert.ok(g.out > 0.95 && heard.includes('powerCut'));
  secs(D.DARK - 1.5); assert.ok(g.out > 0.95);
  secs(2); assert.ok(g.out < 0.1); assert.equal(g.now, null); assert.equal(heard.filter(h => h === 'lightsOn').length, 1);
});

test('скорлупа осыпается, большое колесо падает с ней; дальше сердце закрыто шестернями: бьёшь — трескаются и вылетают, и только в дыру мяч долетает до него', () => {
  const { D, g, shoot, lose, look, secs, heard, scenes, said } = start();
  g.stage = 'dance'; g.lit = 1; lose(D.N - Math.floor(D.N * 0.42)); g.t = 0; g.next = 10;
  assert.ok(secs(3, () => g.stage === 'fall')); assert.ok(heard.includes('collapse'));
  assert.ok(secs(1, () => g.loose.some(c => c.wheel)), 'большое колесо сорвалось'); assert.ok(secs(4, () => g.loose.some(c => c.wheel && c.wet)), 'и упало в воду');
  assert.ok(secs(D.FALL + 0.5, () => g.stage === 'ring')); assert.equal(D.size(g), D.RING); assert.equal(scenes.at(-1), 'disco4');
  secs(3); assert.equal(D.left({ disco: g }), D.CORE); assert.equal(g.gears.filter(q => q.hp > 0).length, 26);
  for (const k of [0, 1, 2]) { // большая, средняя, малая: держат 4, 2 и 1 удар
    const a = look(q => q.k === k), q = D.under(g, a, 0.06, 13, D.RING); heard.length = 0;
    for (let n = D.LIFE[k]; n > 0; n--) {
      assert.equal(q.hp, n);
      const at = look(o => o === q); assert.ok(at !== null, 'она ещё на краю'); assert.ok(shoot(at)); assert.equal(g.inside.length, 0, 'в шестерню — отскок');
      assert.equal(q.hp, n - 1, `размер ${k}: удар виден`); assert.equal(heard.filter(h => h === (n > 1 ? 'gearHit' : 'gearOut')).length, n > 1 ? D.LIFE[k] - n + 1 : 1);
    }
    assert.ok(g.loose.some(c => c.i === q.i), 'вылетела целиком'); assert.equal(g.core, D.CORE, 'сердце пока цело');
    assert.ok(secs(5, () => heard.includes('gearSink')), 'и утонула'); secs(4); assert.ok(!g.loose.some(c => c.i === q.i));
  }
  assert.ok(said.includes('A GEAR IS OUT'));
  const a = look(null); assert.ok(a !== null, 'там, где шестерни нет, путь открыт'); assert.ok(shoot(a)); assert.equal(g.inside.length, 1);
  secs(1.2); assert.equal(g.core, D.CORE - 1); assert.ok(heard.includes('coil'));
});

test('после раны сердце собирает уцелевшие шестерни вокруг себя: первой закрывает ту дыру, куда его ударили; летящую шестерню мяч проходит; нечем закрыться — открыто', () => {
  const { D, g, b, ring, shoot, look, secs, heard } = start(); ring(6);
  g.gears[2].hp = 0; // большая сбоку выбита, передняя и задняя целы: им и закрывать
  secs(0.3); const a = look(null); assert.ok(a !== null); assert.ok(shoot(a)); assert.equal(g.inside.length, 1); const way = g.inside[0].way;
  assert.ok(secs(2, () => g.gears.some(q => q.move)), 'шестерни пошли'); assert.ok(Math.abs(g.whirl) > 2, 'механизм сорвался с места');
  const first = g.gears.find(q => q.move && q.move.t >= -1e-6 && q.move.t < 0.05), z = D.SLOTS[first.at].z, off = Math.acos(way[0] * z[0] + way[1] * z[1] + way[2] * z[2]);
  assert.ok(off < D.SLOTS[first.at].half + 0.15, 'в ту самую дыру: ' + off.toFixed(2));
  const at = Math.atan2(-(D.frame(g)[1] * z[0] + D.frame(g)[4] * z[1] + D.frame(g)[7] * z[2]), D.frame(g)[0] * z[0] + D.frame(g)[3] * z[1] + D.frame(g)[6] * z[2]);
  assert.notEqual(D.under(g, at, 0, b.r, D.RING), first, 'пока летит — не закрывает');
  secs(D.MOVE + 0.4); assert.ok(!g.gears.some(q => q.move)); assert.ok(heard.includes('clasp')); assert.equal(new Set(g.gears.filter(q => q.hp > 0).map(q => q.at)).size, g.gears.filter(q => q.hp > 0).length, 'по одной на место');
  assert.equal(look(null), null, 'щелей не осталось: чтобы ранить снова, выбей ещё');
  secs(5); assert.ok(Math.abs(g.whirl) < 0.1, 'и успокоился');
  // сколько ни выбей, пока хватает — закроется весь край: перетянет или довернёт механизм целой стороной
  for (let k = 0; k < 6; k++) {
    const e = start(20 + k); e.ring(4); const rnd = e.AK.U.rng(k + 1), out = rnd.pick([2, 3, 4]); for (let n = 0; n < out;) { const q = rnd.pick(e.g.gears); if (q.hp) { q.hp = 0; n++; } }
    e.secs(0.2); let at = e.look(null); if (at === null) { const q = e.D.under(e.g, 0.4, 0.06, e.b.r, e.D.RING); q.hp = 0; at = e.look(null); }
    assert.ok(e.shoot(at)); assert.equal(e.g.inside.length, 1); e.secs(1.2); const then = e.D.phi(e.g, 0.5);
    e.secs(0.5); assert.ok(Math.abs(e.D.phi(e.g) - then) < 0.02, 'прицел знает, как механизм довернётся'); e.secs(1.2);
    let open = 0; for (let i = 0; i < 180; i++) if (!e.D.under(e.g, i / 90 * Math.PI, 0, e.b.r, e.D.RING)) open++;
    assert.ok(open <= 14, `игра ${k}: открыто ${open} из 180`);
  }
  for (const q of g.gears) q.hp = 0;
  for (let k = g.core; k > 1; k--) { assert.ok(shoot(1 + k)); assert.equal(g.inside.length, 1, 'закрыться нечем'); secs(1.4); assert.equal(g.core, k - 1); }
});

test('чем хуже шару, тем меньше у сердца здоровья и тем чаще оно бьётся; вальс садится с каждой раной', () => {
  const { G, D, g, ring, shoot, lose, secs, drag } = start(); const seen = [D.health(G)], rate = [];
  const beats = t => { let n = 0, was = g.beat; secs(t, () => { if (g.beat < was) n++; was = g.beat; }); return n / t; };
  g.stage = 'dance'; g.lit = 1; g.next = 1e8; rate.push(beats(6));
  lose(40); seen.push(D.health(G)); g.gears[3].hp = 0; seen.push(D.health(G)); lose(40); seen.push(D.health(G)); rate.push(beats(6));
  ring(6); seen.push(D.health(G)); for (const q of g.gears) q.hp = 0; seen.push(D.health(G)); rate.push(beats(6));
  drag.length = 0;
  for (let k = 5; k > 0; k--) { assert.ok(shoot(k)); secs(1.4); assert.equal(g.core, k); seen.push(D.health(G)); }
  rate.push(beats(6));
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] <= seen[i - 1] && seen[i] > 0, seen.map(v => v.toFixed(2)).join()); assert.equal(seen[0], 1); assert.ok(seen.at(-1) < 0.12);
  for (let i = 1; i < rate.length; i++) assert.ok(rate[i] >= rate[i - 1], 'ударов в секунду: ' + rate.map(v => v.toFixed(2)).join()); assert.ok(rate[0] > 0.4 && rate.at(-1) < 2.2 && rate.at(-1) > rate[0] * 2);
  let low = 1, high = 0; secs(2, () => { const p = D.pulse(g); low = Math.min(low, p); high = Math.max(high, p); }); assert.ok(low < 0.1 && high > 0.9, 'сжимается и отпускает');
  const slow = drag.filter(q => q > 0); assert.ok(slow.length >= 5 && slow.every((q, i) => !i || q >= slow[i - 1]), 'вальс садится: ' + drag.join());
});

test('стук слышно в каждый удар сердца: за скорлупой глухой, с дырами ближе; пока темно и после финала — тихо', () => {
  const { AK, G, D, g, ring, shoot, lose, secs } = start(), beats = [];
  AK.A.heartbeat = (pan, k, open, left, gap) => beats.push({ k, open, left, gap, t: g.t, beat: g.beat });
  secs(3); assert.equal(beats.length, 0, 'до первого удара по шару тихо');
  const heard = t => { beats.length = 0; const p = []; secs(t, () => { p.push(D.pulse(g)); }); return p.filter((v, i) => i && v > 0.75 && v >= p[i - 1] && v > p[i + 1]).length; };
  g.stage = 'dance'; g.lit = 1; g.next = 1e8;
  let n = heard(10); assert.ok(n >= 5 && Math.abs(beats.length - n) <= 1, `вспышек ${n}, ударов ${beats.length}`); assert.equal(beats[0].open, 0); const deaf = beats[0];
  lose(60); n = heard(8); assert.ok(Math.abs(beats.length - n) <= 1, `дыры: вспышек ${n}, ударов ${beats.length}`); assert.ok(beats[0].open > 0.3 && beats[0].open < 1); assert.ok(beats[0].k > deaf.k);
  ring(4); n = heard(8); assert.ok(Math.abs(beats.length - n) <= 1, `без скорлупы: вспышек ${n}, ударов ${beats.length}`); assert.equal(beats[0].open, 1);
  for (const b of beats) { const rate = (0.36 - 0.12) / b.gap; assert.ok(b.left >= 0 && b.left < 0.06 && Math.abs(b.beat + b.left * rate - 0.12) < 0.03, 'звук заказан ровно ко вспышке: ' + JSON.stringify(b)); }
  ring(1); for (const q of g.gears) q.hp = 0; assert.ok(shoot(1)); beats.length = 0; assert.ok(secs(6, () => g.wake), 'последняя рана'); secs(4); const last = beats.length; assert.ok(last <= 5, 'стукнуло ещё пару раз: ' + last); secs(4); assert.equal(beats.length, last, 'и смолкло');
});

test('сердце бьётся в доли вальса, а сбилось — нагоняет', () => {
  const { AK, D, g, ring, lose, secs } = start(), A = AK.A, hits = []; let song = 'disco', bpm = 112, beat = 100.4;
  Object.assign(A, { ready: true, playing: true, musicOn: true, now: () => 0, lag: () => 0.12 });
  AK.Music = Object.assign(AK.Music || {}, { clock: () => ({ piece: song, bpm, bar: Math.floor(beat / 3) % 16, pos: beat % 3 }) });
  A.heartbeat = (pan, k, open, left) => hits.push(((Math.floor(beat / 3) % 16) * 3 + beat % 3 + left * bpm / 60) / D.stride(D.done(e.G)));
  const e = { G: AK.G }, run = t => secs(t, () => { beat += bpm / 60 / 60; }), off = () => Math.max(...hits.map(h => Math.abs(h - Math.round(h)))) * D.stride(D.done(e.G)) * 60 / bpm;
  const locked = name => { run(5); hits.length = 0; run(5); assert.ok(hits.length >= 2, name); assert.ok(off() < 0.04, `${name}: мимо доли на ${off().toFixed(3)} с`); };
  g.stage = 'dance'; g.lit = 1; g.next = 1e8; locked('цел'); lose(60); locked('дыры'); ring(6); locked('без скорлупы');
  g.beat = 0.1; bpm = 97; ring(3); locked('после раны вальс медленнее'); bpm = 86; ring(1); locked('последняя');
  song = 'puzzle'; hits.length = 0; run(4); assert.ok(hits.length >= 4, 'нет вальса — бьётся само');
});

test('пока скорлупа цела, сердце можно ранить только дважды: дальше она его бережёт, и сначала надо выбить зеркала', () => {
  const { D, g, shoot, secs, said } = start();
  g.stage = 'dance'; g.lit = 1; g.next = 1e8; for (const q of g.gears) q.hp = 0; for (let i = 0; i < D.N; i++) if (i !== g.gold && i % 7) g.hp[i] = 0; g.left = 200; // дыры кругом, шестерён нет
  for (let k = 0; k < 5; k++) { for (let i = 0; i < D.N; i++) if (i !== g.gold) g.hp[i] = 0; assert.ok(shoot(0.4 + k)); assert.equal(g.inside.length, 1); secs(1.6); }
  assert.equal(g.stage, 'dance'); assert.equal(g.core, D.DEEP); assert.ok(said.includes('THE SHELL SHIELDS THE HEART'));
});

test('у шестерён мяч не застревает на вечной орбите: сам собой он возвращается вниз', () => {
  let worst = 0;
  for (const core of [6, 3, 1]) for (let k = 0; k < 14; k++) {
    const { AK, G, D, g, b, ring } = start(k + 1); ring(core); D.under = () => g.gears[0]; // дыр нет — только отскоки
    const rnd = AK.U.rng(100 + k), a = rnd.range(-2.6, -0.5);
    Object.assign(b, { stuck: false, x: rnd.range(60, 660), y: 860, vx: 560 * Math.cos(a), vy: 560 * Math.sin(a), w: 0 }); G.state = 'play';
    let t = 0; for (; t < 40 && !(t > 0.5 && b.y > 850); t += STEP) { g.gears[0].hp = 4; G.lives = 3; G.update(STEP); }
    worst = Math.max(worst, t);
  }
  assert.ok(worst < 18, 'дольше всего кружил ' + worst.toFixed(1) + ' с');
});

test('финал: музыка встала и всё погасло, потом шар снова цел, на ракетку ложится ключ — и победа со звёздами', () => {
  const { AK, G, D, g, b, ring, heard, shoot } = start();
  ring(1); for (const q of g.gears) q.hp = 0; g.got = true; g.at = 5; let result = null; AK.UI.gameOver = (...a) => { result = a; };
  assert.ok(shoot(1));
  let t = 0, dark = 0, whole = 0, held = 0;
  for (; t < 20 && !result; t += STEP) { if (G.state === 'serve') G.state = 'play'; G.update(STEP); if (g.wake) { if (g.wake.t < D.T.burst) dark = Math.max(dark, D.N - g.left); else whole = g.left; if (g.wake.key?.held) held = 1; } }
  assert.ok(result, 'победа объявлена'); assert.ok(dark > 100 && whole === D.N, 'зеркала вернулись'); assert.ok(g.gears.every(q => q.hp === D.LIFE[q.k] && q.at === q.i), 'и шестерни'); assert.ok(held, 'ключ на ракетке');
  assert.ok(g.wake.t > D.T.end - 0.2 && t < D.T.end + 3, 'досмотрели: ' + t.toFixed(1));
  for (const n of ['sink', 'bloom', 'gulp', 'coil']) assert.ok(heard.includes(n), n);
  assert.ok(!heard.includes('clear') && !heard.includes('unstone'), 'у шара своя концовка');
  assert.equal(D.done(G), 1); assert.equal(G.focus.result.stars, 3); assert.ok(b.grip, 'мяч остался внутри');
});

test('ключ не пропустишь: крупный висит перед шаром, назван, опускается на ракетку, и до этого финал не пролистать', () => {
  const { G, D, g, b, ring, shoot, said } = start(); ring(1); for (const q of g.gears) q.hp = 0; g.at = 5; let done = false; G.lives = 3;
  assert.ok(shoot(1)); let near = 0, named = 0, land = 0, skip = 0;
  for (let t = 0; t < 16 && !done; t += STEP) {
    if (G.state === 'serve') G.state = 'play'; G.paddle.x = G.input.x = 250; G.input.fire = true; G.update(STEP); const w = g.wake, q = w?.key; done = G.state === 'over';
    if (!q) continue;
    if (!named && said.includes('THE WINDING KEY')) named = w.t;
    if (q.s > 1.5 && Math.abs(q.y - D.Y) < 12) near += STEP;
    if (q.held && !land) { land = w.t; assert.ok(Math.abs(q.x - G.paddle.x) < 1 && Math.abs(q.y + D.KEY.foot * q.s - G.paddle.y + G.paddle.r) < 3, 'лежит на ракетке'); }
    if (!land) assert.ok(G.clearT > 1, 'пролистал раньше ключа');
    else if (!skip && G.clearT <= 0.3) skip = w.t;
  }
  assert.ok(near > 1.5, 'висит крупным ' + near.toFixed(1) + ' с'); assert.ok(named > D.T.burst && named < D.T.sink); assert.ok(land && skip - land < 0.1, 'потом можно пролистать'); assert.ok(b.grip);
});

test('золотое зеркальце: выбил сам — звезда, осталось на шаре, когда он осыпался, — звезды нет', () => {
  const one = start(); one.g.stage = 'dance'; one.g.hp[one.g.gold] = 1;
  const { D, g } = one, p = D.PLATES[g.gold];
  // довернуть шар, чтобы золотое смотрело вправо
  g.phi = Math.PI / 2 - p.lon - 0.01; g.kick = 0; assert.ok(one.shoot(-p.lat)); assert.ok(g.got && !g.lost, 'золото выбито'); assert.equal(D.gem(one.G), true); assert.ok(one.said.includes('★ GOLD MIRROR'));
  const two = start(); two.g.stage = 'dance'; two.lose(two.D.N - Math.floor(two.D.N * 0.42)); two.g.next = 10;
  assert.ok(two.secs(3, () => two.g.stage === 'fall')); assert.ok(two.g.lost); assert.equal(two.D.gem(two.G), false);
  // завод золото не крадёт: его должен потерять сам игрок
  const three = start(); three.g.stage = 'dance'; three.lose(60); three.g.hp[three.g.gold] = 1; three.g.next = 1e8; three.g.now = { kind: 'breath', t: 0, n: 2 };
  three.secs(6); assert.ok(three.g.hp[three.g.gold] && !three.g.lost);
});

test('проиграл — продолжаешь с тем же шаром; испорченную запись игра не берёт', () => {
  const a = start(); a.g.stage = 'dance'; a.lose(70); a.g.hp[a.g.gold] = 1; a.G.score = 4321;
  const o = JSON.parse(JSON.stringify(a.D.save(a.G))); assert.ok(a.D.valid(o));
  const b = start(9, o); assert.deepEqual([...b.g.hp], [...a.g.hp]); assert.equal(b.g.left, a.g.left); assert.equal(b.g.gold, a.g.gold); assert.equal(b.G.score, 4321); assert.equal(b.g.stage, 'dance');
  assert.equal(b.G.focus.clean, false, 'звезды «Без промахов» уже не будет');
  assert.ok(b.g.next - b.g.t > 10, 'и сначала тишина');
  a.g.core = 5; const h = start(9, JSON.parse(JSON.stringify(a.D.save(a.G)))); assert.equal(h.g.stage, 'dance'); assert.equal(h.g.core, 5, 'рана под скорлупой не заживает'); assert.equal(a.D.valid({ ...o, cuts: 7 }), false);
  a.ring(2); a.g.gears[0].hp = 0; a.g.gears[9].hp = 1; a.g.gears[3].at = 0; a.g.gears[3].hp = 2;
  const r = JSON.parse(JSON.stringify(a.D.save(a.G))), c = start(9, r); assert.equal(c.g.stage, 'ring'); assert.equal(c.g.core, 2); const how = e => e.g.gears.map(q => [q.i, q.at, q.hp]).join(' '); assert.equal(how(c), how(a), 'шестерни там же и так же побиты');
  const { gears, ...old } = r; assert.ok(gears && a.D.valid(old), 'запись, сделанная до шестерён, годится'); assert.equal(start(9, old).g.gears.filter(q => q.hp > 0).length, 26);
  for (const bad of ['', gears.slice(2), gears.replace(/^../, 'z9')]) assert.equal(a.D.valid({ ...r, gears: bad }), false, 'шестерни: ' + bad.slice(0, 8));
  assert.equal(start().D.save(start().G), null, 'нетронутый шар не пишем');
  for (const bad of [null, {}, { ...o, hp: o.hp.slice(1) }, { ...o, hp: o.hp.replace(/^./, '7') }, { ...o, gold: 9999 }, { ...o, done: 1 }, { ...o, core: 9 }]) assert.equal(a.D.valid(bad), false, JSON.stringify(bad)?.slice(-60));
});

test('пятна — от прожекторов на стенах: горят по очереди, каждый своим цветом, и луч лежит на шаре', () => {
  const { AK, G, g, D, secs, shoot } = start();
  AK.DiscoDraw = { lit: g => g.disco.lit * (1 - g.disco.out) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/lightshow.js'), 'utf8'), { window: { AK } });
  let t = 0; const show = () => { AK.Show.update(G, t += STEP); }, on = () => G.spots.filter(q => q.duty === 1);
  secs(1, show);
  assert.equal(on().length, 0, 'до первого удара темно');
  shoot(0); g.next = 1e8; secs(4, show);
  const used = new Set(), hues = new Set();
  secs(40, () => {
    show();
    const lit = G.spots.filter(q => q.soft > 0.08);
    assert.ok(on().length >= 2 && lit.length <= 5, `горят ${on().length}, видны ${lit.length}`);
    for (const q of on()) {
      const dx = D.X - q.x, dy = D.Y - q.y, off = Math.abs(dx * Math.sin(q.a) - dy * Math.cos(q.a));
      assert.ok(off < D.R * 0.5, `лампа ${q.ri}: луч мимо шара на ${off.toFixed(0)}`);
      used.add(q.ri); hues.add(q.c.indexOf(Math.max(...q.c)) + ':' + q.c.indexOf(Math.min(...q.c)));
    }
  });
  assert.ok(used.size >= 8 && hues.size >= 3, `ламп ${used.size}, цветов ${hues.size}`);
  D.start(G, 'dark'); secs(3, show);
  assert.ok(G.spots.every(q => q.duty === 0 && !(q.soft > 0.08)), 'выбило пробки — не горит ни один');
});

test('музыка полнеет, пока шар пустеет, и каждый этап вступает один раз', () => {
  const { g, D, lose, secs, shoot, scenes } = start();
  shoot(0); g.next = 1e8;
  while (g.left > D.N * 0.45) { lose(4); secs(0.05); }
  assert.deepEqual(scenes, ['тихо', 'disco1', 'disco2', 'disco3']);
});

test('в заставке уровень играет сам и не сыплет надписями', () => {
  const AK = game(5, { water: false }), said = [], sung = []; AK.UI.banner = s => said.push(s); AK.A.scene = n => sung.push(n);
  AK.G.newGame(5, true, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'disco')));
  for (let i = 0; i < 60 * 60; i++) { AK.G.lives = 3; AK.G.update(STEP); }
  assert.ok(!said.includes('LAST DANCE')); assert.ok(!sung.includes('disco'), 'и меню музыку не меняет');
});
