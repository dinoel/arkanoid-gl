'use strict';
// node --test tests/disco.test.cjs — головоломка «Последний танец» (disco.js): зеркала, прицел, музыкальная шкатулка внутри, завод, темнота, шестерни и сердце, финал
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { game } = require('./headless.cjs');

const STEP = 1 / 60, SOUNDS = ['mirror', 'lightsOn', 'stumble', 'swallow', 'sling', 'cog', 'windup', 'ratchet', 'wound', 'jam', 'powerCut', 'collapse', 'coil', 'gearHit', 'gearOut', 'gearSink', 'clasp', 'heartbeat', 'chainCreak', 'chainSnap', 'caught', 'keyHit', 'sink', 'bloom', 'gold', 'clear', 'unstone'];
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
    const r = D.size(g) + b.r + 30, [cx, cy] = D.mid(g, 0.06);
    Object.assign(b, { stuck: false, grip: null, x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), vx: -v * Math.cos(a), vy: -v * Math.sin(a), w: 0, nova: 0 }); G.state = 'play';
    for (let i = 0; i < 30; i++) { G.lives = 3; G.update(STEP); if (b.grip || b.vx * Math.cos(a) + b.vy * Math.sin(a) > 0) return true; }
    return false;
  };
  // выбить n зеркал, кроме золотого
  const lose = n => { for (let i = 0; n > 0 && i < D.N; i++) { const k = i * 37 % D.N; if (k !== g.gold && g.hp[k]) { g.hp[k] = 0; g.gone[k] = 1; g.left--; n--; } } };
  const ring = core => { lose(130); g.stage = 'ring'; g.at = 5; g.core = core; g.ruin = g.hp.slice(); g.now = null; D.adrift(g); g.fl.a = 0.3; };
  // под каким углом на краю стоит шестерня (any — какая годится) или, без any, открыт путь к сердцу; ahead — сколько мяч будет лететь
  // ключ торчит рядом — туда не целимся
  const free = a => [0, 0.06, 0.12].every(t => { const [x, y, z] = D.grip(g, t), [cx, cy] = D.mid(g, t); return Math.abs(z) > 24 || Math.abs(Math.atan2(Math.sin(Math.atan2(y - cy, x - cx) - a), Math.cos(Math.atan2(y - cy, x - cx) - a))) > 0.32; });
  const look = (any, ahead = 0.06) => {
    for (let i = 0; i < 360; i++) {
      const a = i * 2.399963, q = D.under(g, a, ahead, b.r, D.RING); if (!free(a) || (any ? !q || !any(q) : q)) continue;
      if ([0, ahead / 2, ahead * 1.5, ahead * 2].every(t => D.under(g, a, t, b.r, D.RING) === q)) return a;
    }
    return null;
  };
  return { AK, look, free, G, D, g, b, secs, shoot, lose, ring, heard, scenes, said, drag };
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

test('шар качается на цепи: ровно два такта туда и обратно, от удара сильнее, а в темноте и перед обвалом висит неподвижно', () => {
  const { D, g, secs, shoot } = start(), off = () => D.mid(g)[0] - D.X, rope = D.Y - D.CEIL, beat = 60 / D.BPM;
  secs(2); assert.equal(off(), 0, 'до первого удара не шелохнётся');
  assert.ok(shoot(-Math.PI / 2)); let far = 0; secs(3, () => { far = Math.max(far, Math.abs(off())); }); assert.ok(far > 4, 'разошёлся'); g.next = 1e8;
  secs(5); g.sw.o = g.sw.v = 0; far = 0; const turns = []; let was = off();
  secs(20, () => { const x = off(); if (was < 0 && x >= 0) turns.push(g.t); was = x; far = Math.max(far, Math.abs(x)); const [cx, cy] = D.mid(g); assert.ok(Math.abs(Math.hypot(cx - D.X, cy - D.CEIL) - rope) < 1e-6, 'цепь не тянется'); });
  assert.ok(far > D.IDLE * 0.9 && far < D.IDLE * 1.05, 'сам по себе — на ' + far.toFixed(1)); assert.ok(turns.length >= 5 && turns.slice(1).every((t, i) => Math.abs(t - turns[i] - 6 * beat) < 0.04), 'в такт вальсу');
  // толкнули справа — ушёл влево; как ни колоти, из зала не вылетит
  assert.ok(shoot(0)); assert.ok(g.sw.v < -20, 'толчок ' + g.sw.v); secs(0.5); assert.ok(g.sw.o < -8, 'ушёл от мяча'); far = 0;
  for (let i = 0; i < 40; i++) { shoot(i % 2 ? 0.2 : Math.PI - 0.2, 900); g.hp.fill(2); g.left = D.N; secs(0.2, () => { far = Math.max(far, Math.abs(off())); }); }
  assert.ok(far > D.IDLE && far <= D.IDLE + D.WILD + 1, 'не дальше ' + far.toFixed(1));
  // где он будет через полторы секунды — известно заранее
  const [px, py] = D.mid(g, 1.5), l = D.lean(g, 1.5); secs(1.5); const m = D.mid(g); assert.ok(Math.hypot(m[0] - px, m[1] - py) < 1e-6 && Math.abs(D.lean(g) - l) < 1e-9);
  // место зеркала на поле и обратно
  g.sw.o = 30; for (const p of D.PLATES.filter(p => p.b % 3 === 1)) { const [x, y, z] = D.spot(g, p); if (z < 60) continue; const [cx, cy] = D.mid(g), [u, v] = D.of(g, x, y), [bx, by] = D.at(g, u, v); assert.ok(Math.hypot(bx - x, by - y) < 1e-9); assert.ok(Math.abs(v - D.R * Math.sin(p.lat)) < 1e-9, 'пояс наклонён вместе с шаром'); assert.ok(Math.abs(cx - D.X) > 5 && cy < D.Y); }
});

test('скорлупа пошла осыпаться — шар замирает до того, как лопнет цепь', () => {
  const { D, g, shoot, lose } = start(); shoot(-Math.PI / 2); g.sw.k = 1; g.sw.o = 34; g.sw.v = 0; lose(130); g.stage = 'fall'; g.at = 0; assert.ok(D.lean(g) > 0.05);
  let last = 1; for (let t = 0; t < D.SHOW.snap; t += STEP) { const a = Math.abs(D.lean(g, t)); assert.ok(Math.abs(a - last) < 0.02 || last === 1, 'без рывка'); last = a; if (t >= D.STILL) assert.equal(a, 0); }
  assert.ok(D.STILL < D.SHOW.snap - 1); assert.deepEqual([...D.mid(g, D.SHOW.snap)], [D.X, D.Y]);
});

test('прицел не врёт: какое зеркало показал, в то мяч и попал — и на полном ходу шара, и когда путь гнётся', () => {
  let n = 0, near = 0; const kinds = new Set();
  for (const mode of ['few', 'many', 'breath', 'ring', 'bare', 'key']) {
    const { AK, G, D, g, b, lose } = start(5), rnd = AK.U.rng(11), hit = [];
    const strike = D.ball;
    D.ball = (GG, q) => { const [cx, cy] = D.mid(g), r = Math.hypot(q.x - cx, q.y - cy), i = D.rim(g, (q.x - cx) / r, (q.y - cy) / r), was = g.hp[i], c = g.inside.length, tap = g.tap, gear = D.under(g, Math.atan2(q.y - cy, q.x - cx), 0, q.r, D.RING)?.i, ok = strike(GG, q); if (ok) hit.push({ kind: g.stage === 'ring' ? (g.tap !== tap ? 'key' : g.inside.length > c ? 'core' : 'gear') : was ? 'mirrorlet' : 'hole', i, gear, x: q.x, y: q.y }); return ok; };
    for (let k = 0; k < 24; k++) {
      g.hp.fill(2); g.gone.fill(0); g.left = D.N; g.inside.length = g.queue.length = g.fly.length = 0; g.stage = 'dance'; g.lit = 1; g.next = 1e8; g.now = g.fl = null; g.tap = -1; b.grip = null; g.kick = rnd.range(0, 0.7);
      lose(mode === 'few' ? 10 : 100);
      if (mode === 'breath') g.now = { kind: 'breath', t: rnd.range(0, 4), n: 1 };
      g.gears = D.fresh(); g.loose.length = 0;
      if (['ring', 'bare', 'key'].includes(mode)) { // часть шестерён выбита, одну сердце как раз перетягивает, механизм парит: покачивается, а то и летит волчком после удара
        g.stage = 'ring'; g.at = rnd.range(1, 10); D.adrift(g, k % 3 ? [0, 0, 0] : [0, 1, 2].map(() => rnd.range(-4, 4)), k % 3 ? 0 : rnd.range(-30, 60), k % 3 ? 0 : rnd.range(-100, 100)); g.fl.a = rnd.range(-0.7, 0.7);
        for (const q of g.gears) { q.hp = 4; if (rnd() < (mode === 'bare' ? 0.7 : 0.25)) q.hp = 0; }
        const q = g.gears.find(o => o.hp), to = g.gears.find(o => !o.hp && o.k === q.k); if (to) { q.move = { from: q.at, t: rnd.range(-0.2, 0.9) }; q.at = to.at; }
      }
      let x, y; do { x = rnd.range(30, 690); y = rnd.range(90, 880); } while (Math.hypot(x - D.X, y - D.Y) < 175);
      if (mode === 'key') g.fl.f = D.keyFrame(rnd.range(0, 6), Math.atan2(D.X - x, D.Y - y) + rnd.range(-0.9, 0.9)); // ключом к мячу
      const a = Math.atan2(D.Y - y, D.X - x) + rnd.range(-0.4, 0.4);
      Object.assign(b, { stuck: false, x, y, vx: Math.cos(a), vy: Math.sin(a), w: 0, nova: 0, dead: false }); G.state = 'play'; G.lives = 3; G.focus.ready = true; G.focus.aim = null;
      if (!AK.Focus.begin(G, 1)) continue;
      AK.Focus.steer(G.focus.aim, a);
      const seen = {}; AK.Focus.trace(G, b, a, seen); AK.Focus.release(G);
      hit.length = 0;
      for (let i = 0; i < 300 && b.precise && !hit.length; i++) G.update(STEP);
      if (!['mirrorlet', 'hole', 'core', 'gear', 'key'].includes(seen.target?.kind)) { assert.equal(hit.length, 0, mode + ': прицел обещал пролёт мимо'); continue; }
      n++; assert.ok(hit.length, `${mode}: обещал ${seen.target.kind}, а мяч не попал`);
      kinds.add(mode + ':' + seen.target.kind);
      const [ex, ey] = seen.path.slice(-2), same = hit[0].kind === seen.target.kind && (hit[0].kind !== 'mirrorlet' || hit[0].i === seen.target.i) && (hit[0].kind !== 'gear' || hit[0].gear === seen.target.gear);
      if (!same) near++;   // на самом шве между зеркалами или шестернями кадр может решить иначе
      if ('gear key'.includes(hit[0].kind) && same) assert.ok(Math.hypot(hit[0].x - ex, hit[0].y - ey) < 5, mode);
    }
  }
  assert.ok(n > 50 && near <= n * 0.05, `мимо зеркала ${near} из ${n}`);
  for (const k of ['few:mirrorlet', 'many:hole', 'breath:mirrorlet', 'ring:gear', 'bare:gear', 'bare:core', 'key:key']) assert.ok(kinds.has(k), k);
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
  assert.ok(!heard.some(h => h === 'gearHit' || h === 'gearOut') && D.broken(g) === 0, 'а самим шестерням под скорлупой ничего не делается');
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
  secs(2); assert.ok(n - g.left >= 4, 'пояс сорван: ' + (n - g.left)); assert.equal(D.broken(g), 0, 'а шестерни целы'); assert.equal(g.now, null); assert.ok(g.next - g.t > 20, 'и снова тишина');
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

test('скорлупа осыпается пояс за поясом снизу вверх, а механизм показывает себя весь: целый оборот, все колёса на месте, мяч кружит вокруг и ничего не ломает', () => {
  const { G, D, g, b, lose, secs, heard, scenes, said } = start();
  g.stage = 'dance'; g.lit = 1; lose(D.N - Math.floor(D.N * 0.42)); g.t = 0; g.next = 10;
  Object.assign(b, { stuck: false, grip: null, x: 500, y: 700, vx: 300, vy: 400 }); G.state = 'play';
  for (let i = 0; i < 120 && g.stage !== 'fall'; i++) { Object.assign(b, { x: 500, y: 700, vx: 300, vy: 400 }); G.lives = 3; G.update(STEP); }
  assert.equal(g.stage, 'fall'); assert.ok(heard.includes('collapse')); assert.equal(g.orbit.length, 1, 'мяч подхвачен');
  const belts = D.ROWS.map(q => Math.min(...D.PLATES.slice(q.at, q.at + q.n).map(D.peel))); assert.ok(belts.every((v, i) => !i || v < belts[i - 1]), 'нижний пояс — первым'); assert.ok(D.SHOW.peel[1] + 0.4 < D.SHOW.turn[1] - 1, 'без зеркал его видно ещё не меньше секунды оборота');
  const phi = g.phi; let far = 0, last = [b.x, b.y], wheel = 0;
  for (let i = 0; g.stage === 'fall' && i < 600; i++) {
    G.lives = 3; G.update(STEP);
    assert.ok(b.x > 12 && b.x < 708 && b.y > 60 && b.y < 860, 'мяч в поле: ' + b.x.toFixed() + ' ' + b.y.toFixed()); far = Math.max(far, Math.hypot(b.x - last[0], b.y - last[1])); last = [b.x, b.y];
    if (g.at > 2.8) assert.ok(Math.hypot(b.x - D.mid(g)[0], b.y - D.mid(g)[1]) > D.RING + 40, 'и не задевает механизм');
    if (g.loose.some(c => c.wheel) && !wheel) wheel = g.at;
  }
  assert.ok(far < 14, 'и не дёргается: ' + far.toFixed(1)); assert.ok(g.phi - phi > 6.2, 'повернулся кругом'); assert.equal(wheel, 0, 'большое колесо до самого рывка на месте');
  assert.equal(g.stage, 'ring'); assert.equal(g.gears.filter(q => q.hp === D.LIFE[q.k]).length, 26, 'все шестерни целы'); assert.equal(g.core, D.CORE); assert.equal(scenes.at(-1), 'disco4');
  assert.ok(heard.indexOf('chainCreak') > 0 && heard.indexOf('chainSnap') > heard.indexOf('chainCreak') && heard.indexOf('caught') > heard.indexOf('chainSnap'), 'трещит, лопается, ловит'); assert.ok(said.includes('THE SHELL IS GONE') && said.includes('THE CHAIN SNAPPED'));
  // падает, сердце его ловит, и он возвращается на место
  let low = 0, wet = false; const back = [];
  for (let i = 0; i < 420; i++) { G.lives = 3; if (b.grip) G.update(STEP); else { if (!back.length) back.push(b.x, b.y, b.vx, b.vy); Object.assign(b, { x: 40, y: 800, vx: 0, vy: -1 }); G.state = 'play'; G.update(STEP); } low = Math.max(low, D.mid(g)[1] - D.Y); wet = wet || g.loose.some(c => c.wheel && c.wet); }
  assert.equal(D.size(g), D.RING, 'расправился');
  assert.ok(low > 90 && low < 190, 'упал на ' + low.toFixed(0)); assert.ok(Math.hypot(D.mid(g)[0] - D.X, D.mid(g)[1] - D.Y) < 16);
  assert.ok(back[3] > 300 && back[1] < 620, 'мяч отпущен вниз, к ракетке, издалека'); const x = back[0] + back[2] * (880 - back[1]) / back[3]; assert.ok(x > 120 && x < 600, 'и поймать его можно: ' + x.toFixed(0));
  assert.ok(wet, 'а большое колесо утонуло');
});

test('без подвеса механизм парит и крутится во все стороны: прицел знает наперёд, где он будет и как повернётся', () => {
  const { AK, D, g, ring, secs } = start(), rnd = AK.U.rng(4); ring(6);
  const top = new Set(); let ups = [1, -1], sideways = [1, -1];
  for (let k = 0; k < 12; k++) {
    D.adrift(g, [0, 1, 2].map(() => rnd.range(-3.5, 3.5)), rnd.range(-40, 80), rnd.range(-200, 200)); g.at = rnd.range(0, 6);
    const T = 90 / 60, f = D.frame(g, T), m = D.mid(g, T), n = D.grip(g, T); secs(1.5);
    const off = Math.max(...D.frame(g).map((v, i) => Math.abs(v - f[i]))); assert.ok(off < 1e-6, 'поворот: ' + off); assert.ok(Math.hypot(D.mid(g)[0] - m[0], D.mid(g)[1] - m[1]) < 1e-6, 'место'); assert.ok(Math.hypot(...D.grip(g).map((v, i) => v - n[i])) < 1e-4, 'и ключ');
  }
  // сам по себе — неспешно, но макушка за минуту смотрит и вверх, и вниз, и вбок
  D.adrift(g); secs(60, () => { const f = D.frame(g); ups = [Math.min(ups[0], f[4]), Math.max(ups[1], f[4])]; sideways = [Math.min(sideways[0], f[5]), Math.max(sideways[1], f[5])]; });
  assert.ok(ups[0] < -0.6 && ups[1] > 0.6, 'вверх и вниз: ' + ups); assert.ok(sideways[1] - sideways[0] > 0.5, 'к нам и от нас: ' + sideways);
  const f = D.frame(g); for (const [a, b] of [[0, 3], [0, 6], [3, 6]]) assert.ok(Math.abs(f[a] * f[b] + f[a + 1] * f[b + 1] + f[a + 2] * f[b + 2]) < 1e-9, 'оси прямые и через минуту');
});

test('мяч закручивает механизм: перед колёс идёт туда, куда летел мяч, край — туда, куда задел; потом успокаивается', () => {
  const { G, D, g, b, ring, secs, look } = start(); ring(6); g.fl.a = 0;
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], hit = (a, vx, vy) => { // как повернулось то, что смотрело на нас и что было справа, за полсекунды
    for (const q of g.gears) q.hp = 4; Object.assign(g.fl, { w: [0, 0, 0], a: 0, o: [0, 0], v: [0, 0], f: D.keyFrame(0, a + 2.6) });
    const [cx, cy] = D.mid(g), r = D.RING + b.r + 2, f0 = D.frame(g); Object.assign(b, { stuck: false, grip: null, x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), vx, vy, w: 0, nova: 0 }); G.state = 'play'; const n = g.shake; G.lives = 3; G.update(STEP);
    assert.ok(Math.hypot(...g.fl.w) > 0.3, 'закрутился'); secs(0.7); const f = D.frame(g), at = v => { const o = [0, 3, 6].map(i => f0[i] * v[0] + f0[i + 1] * v[1] + f0[i + 2] * v[2]); return [0, 1, 2].map(i => f[i] * o[0] + f[3 + i] * o[1] + f[6 + i] * o[2]); };
    return { front: at([0, 0, 1]), right: at([1, 0, 0]) };
  };
  const up = hit(Math.PI / 2, 0, -500); assert.ok(up.front[1] > 0.3 && Math.abs(up.front[0]) < 0.15, 'снизу — перед ушёл вверх: ' + up.front);
  const left = hit(0, -500, 0); assert.ok(left.front[0] < -0.3, 'справа — перед ушёл влево: ' + left.front);
  const edge = hit(0, -260, -430); assert.ok(edge.right[1] > 0.3, 'задел правый край снизу вверх — он и пошёл вверх: ' + edge.right);
  assert.ok(Math.hypot(...g.fl.v) + Math.hypot(...g.fl.o) > 1, 'и чуть отлетел'); secs(5); assert.ok(Math.hypot(...g.fl.w) < 0.05 && Math.hypot(...g.fl.o) < 0.5, 'успокоился');
  // выбитая шестерня уносит толчок с собой: дыра остаётся на краю, и в неё успеваешь прицелиться
  let least = 9;
  for (let k = 0; k < 8; k++) {
    const e = start(40 + k); e.ring(6); e.secs(0.2 + k * 0.3); const a = e.look(q => q.k === 0); if (a === null) continue; const q = e.D.under(e.g, a, 0.06, e.b.r, e.D.RING); q.hp = 1; assert.ok(e.shoot(a)); assert.equal(q.hp, 0);
    let t = 0; e.secs(20, () => { t += STEP; return e.look(null) === null; }); least = Math.min(least, t);
  }
  assert.ok(least > 4, 'дыра на краю всего ' + least.toFixed(1) + ' с');
});

test('ключ торчит из механизма и крутится вместе с ним: ударил по нему — механизм пошёл волчком', () => {
  const { G, D, g, b, ring, secs, heard } = start(); ring(6); g.at = 0; Object.assign(g.fl, { a: 0, f: D.keyFrame(0, -Math.PI / 2) }); // макушкой вправо
  const [kx, ky, kz] = D.grip(g); assert.ok(kx > D.X + D.RING + 30 && Math.abs(ky - D.Y) < 1 && Math.abs(kz) < 1);
  Object.assign(b, { stuck: false, grip: null, x: kx, y: ky + 80, vx: 0, vy: -500, w: 0, nova: 0 }); G.state = 'play'; const s = G.score;
  for (let i = 0; i < 20 && b.vy < 0; i++) { G.lives = 3; G.update(STEP); }
  assert.ok(b.vy > 0, 'отскочил'); assert.ok(heard.includes('keyHit') && G.score > s); assert.equal(D.broken(g), 0, 'шестерни целы'); assert.ok(g.fl.w[2] > 1.8, 'пошёл против часовой: ' + g.fl.w);
  secs(0.6); assert.ok(D.grip(g)[1] < ky - 60, 'и ключ ушёл вверх'); secs(5); assert.ok(Math.hypot(...g.fl.w) < 0.05);
  // ключ смотрит на нас — мяч летит под ним
  g.fl.f = D.keyFrame(0, 0, Math.PI / 2); assert.ok(Math.abs(D.grip(g)[2]) > 100); heard.length = 0; assert.ok(D.meet(G, D.X, D.Y + 400, b.r, 0, -1, 0, 900, 500).kind === 'gear');
});

test('сердце закрыто шестернями: бьёшь — трескаются и вылетают, и только в дыру мяч долетает до него', () => {
  const { D, g, ring, shoot, look, secs, heard, said } = start(); ring(6);
  secs(1); assert.equal(D.left({ disco: g }), D.CORE); assert.equal(g.gears.filter(q => q.hp > 0).length, 26);
  for (const k of [0, 1, 2]) { // большая, средняя, малая: держат 4, 3 и 2 удара
    let a = null; assert.ok(secs(40, () => (a = look(q => q.k === k)) !== null)); const q = D.under(g, a, 0.06, 13, D.RING); heard.length = 0;
    for (let n = D.LIFE[k]; n > 0; n--) {
      assert.equal(q.hp, n);
      let at = null; assert.ok(secs(40, () => (at = look(o => o === q)) !== null), 'механизм повернулся — она снова на краю'); assert.ok(shoot(at)); assert.equal(g.inside.length, 0, 'в шестерню — отскок');
      assert.equal(q.hp, n - 1, `размер ${k}: удар виден`); assert.equal(heard.filter(h => h === (n > 1 ? 'gearHit' : 'gearOut')).length, n > 1 ? D.LIFE[k] - n + 1 : 1);
    }
    assert.ok(g.loose.some(c => c.i === q.i), 'вылетела целиком'); assert.equal(g.core, D.CORE, 'сердце пока цело');
    assert.ok(secs(5, () => heard.includes('gearSink')), 'и утонула'); secs(4); assert.ok(!g.loose.some(c => c.i === q.i));
  }
  assert.ok(said.includes('A GEAR IS OUT'));
  let a = null; assert.ok(secs(40, () => (a = look(null)) !== null), 'там, где шестерни нет, путь открыт'); assert.ok(shoot(a)); assert.equal(g.inside.length, 1);
  secs(1.2); assert.equal(g.core, D.CORE - 1); assert.ok(heard.includes('coil'));
});

test('после раны сердце собирает уцелевшие шестерни вокруг себя: первой закрывает ту дыру, куда его ударили; летящую шестерню мяч проходит; нечем закрыться — открыто', () => {
  const { D, g, b, ring, shoot, look, secs, heard } = start(); ring(6); g.fl.f = D.keyFrame(0.3, 0);
  g.gears[2].hp = 0; // большая сбоку выбита, передняя и задняя целы: им и закрывать
  secs(0.3); const a = look(null); assert.ok(a !== null); assert.ok(shoot(a)); assert.equal(g.inside.length, 1); const way = g.inside[0].way;
  assert.ok(secs(2, () => g.gears.some(q => q.move)), 'шестерни пошли'); assert.ok(Math.hypot(...g.fl.w) > 3, 'механизм сорвался с места');
  const first = g.gears.find(q => q.move && q.move.t >= -1e-6 && q.move.t < 0.05), z = D.SLOTS[first.at].z, off = Math.acos(way[0] * z[0] + way[1] * z[1] + way[2] * z[2]);
  assert.ok(off < D.SLOTS[first.at].half + 0.15, 'в ту самую дыру: ' + off.toFixed(2));
  const at = Math.atan2(-(D.frame(g)[1] * z[0] + D.frame(g)[4] * z[1] + D.frame(g)[7] * z[2]), D.frame(g)[0] * z[0] + D.frame(g)[3] * z[1] + D.frame(g)[6] * z[2]);
  assert.notEqual(D.under(g, at, 0, b.r, D.RING), first, 'пока летит — не закрывает');
  secs(D.MOVE + 0.4); assert.ok(!g.gears.some(q => q.move)); assert.ok(heard.includes('clasp')); assert.equal(new Set(g.gears.filter(q => q.hp > 0).map(q => q.at)).size, g.gears.filter(q => q.hp > 0).length, 'по одной на место');
  assert.equal(look(null), null, 'щелей не осталось: чтобы ранить снова, выбей ещё');
  secs(5); assert.ok(Math.hypot(...g.fl.w) < 0.1, 'и успокоился');
  // сколько ни выбей, пока хватает — закроется весь край: перетянет или довернёт механизм целой стороной
  for (let k = 0; k < 6; k++) {
    const e = start(20 + k); e.ring(4); const rnd = e.AK.U.rng(k + 1), out = rnd.pick([2, 3, 4]); for (let n = 0; n < out;) { const q = rnd.pick(e.g.gears); if (q.hp) { q.hp = 0; n++; } }
    e.secs(0.2); let at = e.look(null); if (at === null) { const q = e.D.under(e.g, 0.4, 0.06, e.b.r, e.D.RING); q.hp = 0; at = e.look(null); }
    assert.ok(e.shoot(at)); assert.equal(e.g.inside.length, 1); e.secs(D.MOVE + 1.9);
    let open = 0; for (let i = 0; i < 180; i++) if (!e.D.under(e.g, i / 90 * Math.PI, 0, e.b.r, e.D.RING)) open++;
    assert.ok(open <= 14, `игра ${k}: открыто ${open} из 180`);
  }
  for (const q of g.gears) q.hp = 0;
  for (let k = g.core; k > 1; k--) { assert.ok(shoot(1 + k)); assert.equal(g.inside.length, 1, 'закрыться нечем'); secs(1.4); assert.equal(g.core, k - 1); }
});

test('чем хуже шару, тем меньше у сердца здоровья и тем чаще оно бьётся; вальс садится с каждой раной', () => {
  const { G, D, g, ring, shoot, lose, secs, drag } = start(); const seen = [D.health(G)], rate = [];
  const beats = t => { let n = 0, was = g.beat; secs(t, () => { if (g.beat < was) n++; was = g.beat; }); return n / t; };
  g.stage = 'dance'; g.lit = 1; g.next = 1e8; rate.push(beats(12));
  lose(40); seen.push(D.health(G)); lose(40); seen.push(D.health(G)); rate.push(beats(12));
  ring(6); seen.push(D.health(G)); for (const q of g.gears) q.hp = 0; seen.push(D.health(G)); rate.push(beats(12));
  drag.length = 0;
  for (let k = 5; k > 0; k--) { assert.ok(shoot(k)); secs(1.4); assert.equal(g.core, k); seen.push(D.health(G)); }
  rate.push(beats(12));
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

test('пока есть зеркала, ни шестерням, ни сердцу ничего не делается: сколько ни влетай в дыры и ни клинь завод', () => {
  const { D, g, shoot, secs, heard } = start();
  g.stage = 'dance'; g.lit = 1; g.next = 1e8; g.left = 200;
  for (let k = 0; k < 8; k++) { for (let i = 0; i < D.N; i++) if (i !== g.gold) g.hp[i] = 0; g.now = k % 2 ? { kind: 'breath', t: D.WARN + 1, n: 1 } : null; assert.ok(shoot(0.4 + k)); assert.equal(g.inside.length, 1); secs(1.6); }
  assert.equal(g.stage, 'dance'); assert.equal(g.core, D.CORE); assert.equal(D.broken(g), 0); assert.equal(g.loose.length, 0); assert.ok(heard.includes('jam') && !heard.includes('coil') && !heard.includes('gearHit'));
});

test('у шестерён мяч не застревает на вечной орбите: сам собой он возвращается вниз', () => {
  let worst = 0;
  for (const core of [6, 3, 1]) for (let k = 0; k < 14; k++) {
    const { AK, G, D, g, b, ring } = start(k + 1); ring(core); g.fl.f = D.keyFrame(0, 0, k * 0.4); D.under = () => g.gears[0]; // дыр нет — только отскоки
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
  for (const n of ['sink', 'bloom', 'swallow', 'coil']) assert.ok(heard.includes(n), n);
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
  a.g.core = 5; a.g.gears[1].hp = 0; const h = start(9, JSON.parse(JSON.stringify(a.D.save(a.G)))); assert.equal(h.g.stage, 'dance'); assert.equal(h.g.core, 5, 'в старых записях сердце бывало ранено и под скорлупой'); assert.equal(h.g.gears.filter(q => q.hp === h.D.LIFE[q.k]).length, 26, 'а шестерни под ней теперь целы'); a.g.gears[1].hp = 4; assert.equal(a.D.valid({ ...o, cuts: 7 }), false);
  a.ring(2); a.g.gears[0].hp = 0; a.g.gears[9].hp = 1; a.g.gears[3].at = 0; a.g.gears[3].hp = 2;
  const r = JSON.parse(JSON.stringify(a.D.save(a.G))), c = start(9, r); assert.equal(c.g.stage, 'ring'); assert.equal(c.g.core, 2); assert.ok(c.g.fl, 'и сразу парит'); const how = e => e.g.gears.map(q => [q.i, q.at, q.hp]).join(' '); assert.equal(how(c), how(a), 'шестерни там же и так же побиты');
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
