'use strict';
// node --test tests/fleet.test.cjs — корабли «Крушения»: чертежи (fleet.js), отсеки на опорах (pods.js), пушки (guns.js) и выбор следующего (fork.js)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const STEP = 1 / 60;
function ship(name, seed = 4, { big = true, water = false } = {}) {
  const AK = game(seed, { water }), G = AK.G, said = [], heard = [];
  for (const n of ['groan', 'chainSnap', 'founder', 'parry', 'chip', 'sight', 'chainCreak']) AK.A[n] = () => heard.push(n);
  AK.UI.banner = s => said.push(s);
  if (name) AK.Fleet.kind = () => name;
  G.big = big; G.newGame(seed, false, 1, 'mine');
  const m = G.mine, p = G.paddle, b = G.balls[0];
  m.guns.next = 1e9; // пушки молчат, пока их не спросят
  // мяч стоит в сторонке, корабль спускается сам
  const rest = () => { for (const q of G.balls) Object.assign(q, { stuck: false, x: 24, y: 760, vx: 0, vy: -1, idle: 0 }); G.state = 'play'; G.lives = 3; G.dry = 0; };
  const secs = (t, watch, x) => { for (let i = 0; i < t * 60; i++) { rest(); if (x !== undefined) G.input.x = typeof x === 'function' ? x() : x; G.update(STEP); if (watch?.()) return true; } return false; };
  const cut = k => G.destroyBrick(k, 0, 0, 200);
  const live = q => q.bricks.filter(k => k.alive).length;
  return { AK, G, m, p, b, secs, cut, live, said, heard, F: AK.Fleet };
}
const box = s => { let w = 0, h = 0; for (let i = 0; i < s.local.length; i += 2) { w = Math.max(w, Math.abs(s.local[i])); h = Math.max(h, Math.abs(s.local[i + 1])); } return { x0: s.x - w, x1: s.x + w, y0: s.y - h, y1: s.y + h }; };

test('по одному сиду корабль всегда тот же; первый — из понятных, и до нового круга ни один не повторяется', () => {
  const { AK } = ship(), F = AK.Fleet, key = t => JSON.stringify(t.map(q => q.bricks.map(s => [s.x, s.y, s.kind, s.hp])));
  const real = game(1).Fleet; // без подмены
  for (let seed = 1; seed < 40; seed++) {
    const list = real.NAMES.map((_, i) => real.kind(seed, i)); assert.ok(real.EASY.includes(list[0]), list[0]); assert.equal(new Set(list).size, real.NAMES.length);
  }
  for (const name of F.NAMES) { assert.equal(key(F.plan(name, 7, 3)), key(F.plan(name, 7, 3))); assert.notEqual(key(F.plan(name, 7, 3)), key(F.plan(name, 8, 3))); }
});

test('чертёж любого корабля на любом экране: отсеки не налезают друг на друга, опоры достают от яруса до яруса, в шахты пролезает мяч', () => {
  for (const big of [true, false]) {
    const { AK, G, F } = ship(null, 3, { big }), C = AK.LevelGen.cells(), ball = big ? 11 : 8;
    for (const name of F.NAMES) for (let i = 0; i < 8; i++) {
      const tiers = F.plan(name, 50 + i, i); assert.ok(tiers.length >= 4 && tiers.length <= 6, name + ' ' + tiers.length);
      assert.ok(tiers.filter(t => t.deck).length <= 1); assert.equal(tiers[0].pods.length, 2, 'внизу — два отсека и шахта между ними');
      for (const t of tiers) {
        const all = t.bricks.map(s => ({ s, ...box(s) }));
        if (!t.deck) for (let a = 0; a < all.length; a++) for (let c = a + 1; c < all.length; c++) { const A = all[a], B = all[c]; assert.ok(A.x1 <= B.x0 + 0.1 || B.x1 <= A.x0 + 0.1 || A.y1 <= B.y0 + 0.1 || B.y1 <= A.y0 + 0.1, name + ': кирпичи налезли'); }
        for (const q of all) { assert.ok(q.x0 > G.L && q.x1 < G.R, name + ': за стенкой'); if (!q.s.gun && !q.s.motion) assert.ok(q.y0 > -1 && q.y1 < t.h + 1, name + ': вылез из яруса'); }
        const pods = t.pods.slice().sort((a, c) => a.x0 - c.x0);
        for (let j = 1; j < pods.length; j++) assert.ok(pods[j].x0 - pods[j - 1].x1 > 2 * ball + 12, name + ': узкая шахта');
        for (const q of pods) {
          assert.equal(q.beams.length, F.KINDS[name].solo ? 1 : 2);
          for (const n of q.beams) { const k = box(t.bricks[n]); assert.ok(t.bricks[n].beam && k.y0 < 5 && k.y1 > q.gap - 6 && k.x0 >= q.x0 && k.x1 <= q.x1); }
          for (const n of q.list) if (!t.bricks[n].gun) { const k = box(t.bricks[n]); assert.ok(k.x0 >= q.x0 && k.x1 <= q.x1 && k.y0 >= q.y0 - 0.1); }
        }
      }
    }
    assert.ok(C.n === (big ? 8 : 12));
  }
});

test('у каждого корабля свой груз', () => {
  const { F } = ship(), count = name => { const n = {}; let all = 0; for (let i = 0; i < 12; i++) for (const t of F.plan(name, i, i)) if (!t.deck) for (const s of t.bricks) if (!s.beam && !s.gun) { all++; n[s.kind] = (n[s.kind] || 0) + 1; if (s.food) n.gold = (n.gold || 0) + 1; if (s.armor) n.plated = (n.plated || 0) + 1; } return k => (n[k] || 0) / all; }, guns = name => { let n = 0; for (let i = 0; i < 12; i++) for (const t of F.plan(name, i, i)) n += t.bricks.filter(s => s.gun).length; return n; };
  assert.ok(count('freighter')('gold') > 0.08); assert.ok(count('arsenal')('explosive') > 0.08); assert.ok(count('ironclad')('plated') > 0.25); assert.ok(count('hive')('regen') > 0.4); assert.ok(count('ghost')('phase') > 0.35); assert.ok(count('liner')('glass') > 0.35);
  for (const n of F.NAMES) if (n !== 'liner') assert.ok(guns('liner') > guns(n), 'на лайнере пушек больше всего');
});

test('перебил одну опору — отсек кренится на другой, и все его кирпичи вместе с ним; перебил обе — рушится в море', () => {
  const { G, m, secs, cut, live, said, heard } = ship('freighter', 4, { water: true }); secs(0.5, null, 600); const q = m.pods[0], k = q.bricks[0], far = q.bricks[q.bricks.length - 1], d = Math.hypot(k.x - far.x, k.y - far.y);
  assert.equal(q.a, 0); cut(q.beams[1]); secs(2.5, null, 600);
  assert.ok(q.a > 0.1 && q.a < 0.25, 'кренится вправо, где опоры нет: ' + q.a); assert.equal(q.mode, 'hang'); assert.ok(heard.includes('groan') && said.includes('ONE STRUT IS GONE'));
  assert.ok(Math.abs(Math.hypot(k.x - far.x, k.y - far.y) - d) < 0.01, 'отсек не гнётся'); assert.ok(Math.abs(k.ang - q.a) < 1e-6);
  for (const o of q.bricks) { assert.ok(o.x - o.ex > G.L - 6 && o.x + o.ex < G.R + 6, 'не вышел за стенку'); }
  const n = live(q), score = G.score; cut(q.beams[0]); G.update(STEP); assert.equal(q.mode, 'creak'); assert.ok(heard.includes('chainSnap') && G.score > score);
  assert.ok(secs(3, () => q.wet, 600), 'долетел до воды'); assert.ok(heard.includes('founder')); assert.ok(secs(3, () => !live(q), 600)); assert.ok(n > 6); assert.ok(secs(3, () => !m.pods.includes(q), 600)); assert.ok(!G.bricks.some(o => o.pod === q && o.alive));
  assert.equal(m.hits, 0); assert.equal(G.paddle.bit, 0, 'ракетка стояла в стороне');
});

test('рухнувший отсек моря не поднимает, а разбитые игроком кирпичи — поднимают', () => {
  const rise = fell => { const { AK, G, m, secs, cut } = ship('freighter', 4, { water: true }); secs(0.5, null, 600); const q = m.pods[0], n = q.bricks.length; let up = 0; const add = AK.Water.add; AK.Water.add = d => { if (d > 0) up += d; add(d); };
    for (const k of fell ? q.beams : q.bricks) cut(k); secs(7, null, 600); return up / n; };
  const own = rise(false), fell = rise(true); assert.ok(own > 1, 'на кирпич ' + own.toFixed(2)); assert.ok(fell < own * 0.35, `${fell.toFixed(2)} против ${own.toFixed(2)}`);
});

test('отсеки держатся друг за друга: сорвался верхний — рушатся и те, что под ним', () => {
  const { AK, G, m, secs, cut } = ship('ironclad', 9); secs(0.3, null, 360);
  const up = m.pods.find(q => q.kids.length); assert.ok(up, 'под кем-то кто-то висит'); const kids = up.kids.slice();
  for (const k of up.beams) cut(k); G.update(STEP); assert.equal(up.n, 1 + kids.length); for (const q of [up, ...kids]) assert.equal(q.mode, 'creak');
  secs(1.2, null, 360); for (const q of [up, ...kids]) assert.notEqual(q.mode, 'hang'); assert.equal(m.fallen, 1 + kids.length);
  // остался без верхнего, разбитого по кирпичику, — тоже рухнет
  const two = ship('ironclad', 9); two.secs(0.3, null, 360); const a = two.m.pods.find(q => q.kids.length), kid = a.kids[0]; for (const k of a.bricks) if (k.alive) two.cut(k); two.secs(1, null, 360); assert.notEqual(kid.mode, 'hang');
});

test('падая, отсек проламывает нижних, а мяч прошибает его насквозь', () => {
  const { G, m, secs, cut, live } = ship('freighter', 4); secs(0.3, null, 620);
  const low = m.pods[0], up = m.pods.find(q => q !== low && q.y < low.y && Math.abs(q.x - low.x) < 90); assert.ok(up); low.up = null; up.kids = []; // нижний держится сам
  const n = live(low) + low.beams.filter(k => k.alive).length; for (const k of up.beams) cut(k); secs(1.6, null, 620); assert.ok(live(low) + low.beams.filter(k => k.alive).length < n, 'досталось и нижнему');
  // мяч навстречу
  const two = ship('freighter', 5); two.secs(0.3, null, 620); const q = two.m.pods[0], b = two.b; for (const k of q.beams) two.cut(k); two.secs(1, () => q.mode === 'fall', 620); two.secs(0.25, null, 620);
  const before = live(q); Object.assign(b, { stuck: false, x: q.x + q.dx, y: q.y + q.dy + two.m.scroll + q.hh + 30, vx: 0, vy: -620 }); two.G.state = 'play'; for (let i = 0; i < 14; i++) two.G.update(STEP);
  assert.ok(live(q) < before, 'разбил'); assert.ok(b.vy < -300, 'и полетел дальше: ' + b.vy);
});

test('отсек, упавший на ракетку, оглушает её и надкалывает, но жизни не стоит; над ней заранее тревога', () => {
  const { G, m, p, secs, cut, said } = ship('freighter', 4); secs(0.3, null, 360); const q = m.pods[0], under = () => q.x + q.dx; secs(1, null, under); for (const k of q.beams) cut(k);
  let warned = 0; assert.ok(secs(4, () => { warned = Math.max(warned, m.danger); return p.bit > 0; }, under)); assert.ok(warned > 0.4, 'тревога ' + warned); assert.ok(p.stun > 0); assert.ok(said.includes('IT FELL ON YOU')); assert.equal(m.hits, 0); assert.equal(G.lives, 3);
});

test('«Маятник» качается и рушится от одной опоры; у самой стенки отсек в неё не въезжает', () => {
  for (const big of [true, false]) {
    const { G, m, secs, cut } = ship('swing', 6, { big }); let a = 0, out = 0; const q = m.pods[0];
    secs(8, () => { a = Math.max(a, Math.abs(q.a)); for (const o of m.pods) if (o.mode === 'hang') for (const k of o.bricks) { const c = Math.abs(Math.cos(k.ang)) * k.ex + Math.abs(Math.sin(k.ang)) * k.ey; out = Math.max(out, G.L - (k.x - c), k.x + c - G.R); } }, 360);
    assert.ok(a > 0.1, 'размах ' + a); assert.ok(out < 1, 'въехал на ' + out); assert.equal(q.beams.length, 1); cut(q.beams[0]); G.update(STEP); assert.equal(q.mode, 'creak');
  }
});

test('пушка: луч ползёт под край ракетки; отбил серединой — взорвалась сама; стоял — ракетка короче; отошёл — в воду', () => {
  for (const big of [true, false]) {
    const fire = x => { const s = ship('liner', 8, { big }); s.secs(0.3, null, 360); s.m.guns.next = 0; assert.ok(s.secs(2, () => s.m.guns.shots.length, 360)); const shot = s.m.guns.shots[0]; s.m.guns.shots.length = 1; s.m.guns.next = 1e9; s.secs(6, () => !s.m.guns.shots.length, () => x(shot)); return { ...s, shot }; };
    const still = fire(() => 360); assert.ok(still.p.bit > 0, 'надколота'); assert.ok(still.heard.includes('chip') && still.said.includes('IT SHOOTS BACK')); assert.ok(still.shot.k.alive);
    const back = fire(s => (s.still ? s.x : 360)); assert.ok(back.heard.includes('parry')); assert.ok(!back.shot.k.alive, 'заряд вернулся в пушку'); assert.equal(back.p.bit, 0); assert.ok(back.G.score > 700);
    const away = fire(s => (s.still ? (s.x > 360 ? s.x - 200 : s.x + 200) : 360)); assert.equal(away.p.bit, 0); assert.ok(away.shot.k.alive && !away.heard.includes('parry'));
  }
});

test('стреляют не больше, чем положено кораблю, только видимые и целые пушки; перебил опоры — стрелять нечем', () => {
  for (const [name, salvo] of [['arsenal', 1], ['liner', 2]]) {
    const { AK, G, m, secs } = ship(name, 8); let most = 0, n = 0, last = null; m.guns.next = 1;
    secs(40, () => { most = Math.max(most, m.guns.shots.length); for (const s of m.guns.shots) { if (s !== last && !s.seen) { s.seen = true; n++; assert.ok(s.k.gun && s.k.y > G.T && s.k.y < G.paddle.y - 150); } } }, 360);
    assert.ok(most <= salvo && n >= 3, `${name}: ${most} разом, ${n} всего`); assert.ok(AK.Guns.armed(G).length >= 0);
  }
  const { G, m, secs, cut } = ship('arsenal', 8); secs(0.3, null, 360); m.guns.next = 0; assert.ok(secs(2, () => m.guns.shots.length, 360)); const s = m.guns.shots[0]; m.guns.next = 1e9; for (const k of s.k.pod.beams) cut(k); G.update(STEP); G.update(STEP); assert.ok(s.over && !s.gone, 'не успела');
});

test('на корабле-призраке темно, но только пока он идёт: в бою и на следующем — свет', () => {
  const { AK, G, m, secs } = ship('ghost', 5); assert.ok(secs(9, () => G.dark?.k > 0.8, 360), 'стемнело'); assert.equal(G.dark.kind, 'glow'); m.phase = 'boss'; m.order = []; assert.ok(secs(3, () => !G.dark, 360), 'рассвело'); assert.equal(AK.Lamps.gloom(G), 0);
  const day = ship('freighter', 5); day.secs(8, null, 360); assert.equal(day.G.dark, null);
});

test('после босса — выбор из двух разных кораблей; за опасный две жизни и бонусы; выбранный и приходит', () => {
  const F = game(1).Fleet; for (let seed = 1; seed < 60; seed++) for (let i = 1; i < 9; i++) { const last = F.kind(seed, i - 1), two = F.fork(seed, i, last); assert.equal(two.length, 2); assert.ok(two[0].name !== two[1].name && !two.some(o => o.name === last)); assert.ok(F.KINDS[two[0].name].risk <= F.KINDS[two[1].name].risk); }
  assert.deepEqual(Object.assign({}, F.prize('ironclad')), { lives: 2, gifts: 2 }); assert.deepEqual(Object.assign({}, F.prize('freighter')), { lives: 1, gifts: 0 });
  const { AK, G, m, secs } = ship(null, 11); let asked = null; AK.UI.fork = (list, done) => { asked = list; G.paused = true; asked.done = name => { G.paused = false; done(name); }; };
  m.phase = 'wreck'; m.order = [];
  for (let i = 0; i < 180; i++) { Object.assign(G.balls[0], { stuck: false, x: 24, y: 500, vx: 0, vy: 40 }); G.state = 'play'; G.update(STEP); } assert.equal(asked, null, 'мяч падает — не время спрашивать');
  assert.ok(secs(5, () => asked, 360)); assert.equal(m.phase, 'fork'); secs(1, null, 360); assert.equal(m.phase, 'fork', 'ждёт'); const pick = asked[1].name; asked.done(pick); secs(0.1, null, 360); assert.equal(m.phase, 'sink'); assert.equal(m.name, pick); assert.equal(m.ship, 1);
  assert.ok(secs(20, () => m.phase === 'ship', 360)); assert.ok(G.bricks.some(k => k.alive && k.ship === 1));
});

test('до рубки — от полутора до трёх с половиной минут, и чем дальше, тем длиннее корабль', () => {
  const { AK, G } = ship(null, 2), F = AK.Fleet, tall = i => { let h = 0; for (const n of F.NAMES) h += F.plan(n, 5, i).reduce((v, t) => v + t.h, 0) / F.NAMES.length; return h; };
  assert.ok(tall(2) > tall(0) * 1.1 && tall(5) > tall(2)); assert.ok(Math.abs(tall(30) / tall(9) - 1) < 0.12, 'но не без конца'); const m = AK.Mine.toBridge(G); assert.ok(m > 60 && m < 140, 'до рубки ' + m + ' м');
});
