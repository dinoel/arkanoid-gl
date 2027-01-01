'use strict';
// node --test tests/fleet.test.cjs — корабли «Крушения»: вещи (holds.js), чертежи (fleet.js), цепи и обвалы (pods.js), пушки (guns.js) и выбор
// следующего (fork.js)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const STEP = 1 / 60;
function ship(name, seed = 4, { big = true, water = false } = {}) {
  const AK = game(seed, { water }), G = AK.G, said = [], heard = [];
  for (const n of ['groan', 'chainSnap', 'founder', 'parry', 'chip', 'sight', 'chainCreak', 'clank']) AK.A[n] = () => heard.push(n);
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
const box = s => { const v = Array.from(s.local), X = v.filter((_, i) => !(i % 2)), Y = v.filter((_, i) => i % 2); return { x0: s.x + Math.min(...X), x1: s.x + Math.max(...X), y0: s.y + Math.min(...Y), y1: s.y + Math.max(...Y) }; };

test('по одному сиду корабль всегда тот же; первый — из понятных, и до нового круга ни один не повторяется', () => {
  const { AK } = ship(), F = AK.Fleet, key = t => JSON.stringify(t.map(q => q.bricks.map(s => [s.x, s.y, s.kind, s.hp])));
  const real = game(1).Fleet; // без подмены
  for (let seed = 1; seed < 40; seed++) {
    const list = real.NAMES.map((_, i) => real.kind(seed, i)); assert.ok(real.EASY.includes(list[0]), list[0]); assert.equal(new Set(list).size, real.NAMES.length);
  }
  for (const name of F.NAMES) { assert.equal(key(F.plan(name, 7, 3)), key(F.plan(name, 7, 3))); assert.notEqual(key(F.plan(name, 7, 3)), key(F.plan(name, 8, 3))); }
});

test('любая вещь любого размера: кирпичи выпуклые, не мельчат и не налезают, подвесы держат её за верхний край', () => {
  for (const big of [true, false]) {
    const { AK } = ship(null, 3, { big }), { P, Holds: H } = AK, C = AK.LevelGen.cells();
    for (const name of H.NAMES) for (const z of [0.8, 1, 1.2, 1.55]) {
      const t = H.make(name, C, z * (big ? 1 : 0.94), AK.U.rng(z * 100 + name.length)), at = `${name} ×${z} ${big ? 'телефон' : 'компьютер'}`;
      assert.ok(t.bricks.length > 3 && t.bricks.length < 60, at + ': кирпичей ' + t.bricks.length);
      const W = t.bricks.map(s => { const o = Math.sign(P.signedArea(s.local)), v = P.transform(s.local, s.x, s.y, 0, new Float64Array(s.local.length)), pts = []; for (let i = 0; i < v.length; i += 2) pts.push([v[i], v[i + 1]]); pts.o = o; return pts; });
      for (const [i, w] of W.entries()) {
        for (let a = 0; a < w.length; a++) { const [x0, y0] = w[a], [x1, y1] = w[(a + 1) % w.length], [x2, y2] = w[(a + 2) % w.length]; assert.ok(((x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1)) * w.o > -0.5, at + ': вогнутый кирпич'); }
        assert.ok(Math.abs(P.signedArea(t.bricks[i].local)) > 150, at + ': мелочь'); for (const [x, y] of w) assert.ok(Math.abs(x) < t.w / 2 + 0.1 && y > -0.1 && y < t.h + 0.1);
        for (let j = 0; j < i; j++) assert.ok(AK.Pods.apart(w, W[j]) > -0.6, `${at}: ${t.bricks[i].role} и ${t.bricks[j].role} налезли на ${AK.Pods.apart(w, W[j])}`);
      }
      assert.equal(t.lugs.length, H.THINGS[name].lugs.length); for (const [x, y] of t.lugs) assert.ok(Math.abs(x) <= t.w / 2 && y >= 0 && y < t.h * 0.5, at + ': петля ' + [x, y]);
    }
  }
});

test('чертёж любого корабля на любом экране: вещи не задевают друг друга, между ними пролезает мяч, подвесы идут от крюка до вещи', () => {
  for (const big of [true, false]) {
    const { AK, G, F } = ship(null, 3, { big }), ball = big ? 11 : 8;
    for (const name of F.NAMES) for (let i = 0; i < 8; i++) {
      const tiers = F.plan(name, 50 + i, i), things = new Set(); assert.ok(tiers.length >= 3 && tiers.length <= (F.KINDS[name].tour?.length || 5), name + ' ' + tiers.length);
      assert.ok(tiers.filter(t => t.deck).length <= 1); assert.equal(tiers[0].pods.length, 2, 'внизу — две вещи и шахта между ними'); assert.ok(tiers.some(t => t.pods.some(q => q.name === F.KINDS[name].star)), 'крупная вещь на месте');
      for (const t of tiers) {
        for (const s of t.bricks) { const q = box(s); assert.ok(q.x0 > G.L && q.x1 < G.R, name + ': за стенкой'); if (!s.motion) assert.ok(q.y0 > -1 && q.y1 < t.h + 1, name + ': вылез из яруса'); }
        if (!t.deck) assert.ok(t.pods.length, 'пустой ярус');
        const pods = t.pods.slice().sort((a, c) => a.x0 - c.x0);
        for (let j = 1; j < pods.length; j++) assert.ok(pods[j].x0 - pods[j - 1].x1 > 2 * ball + 12, name + ': узкая шахта');
        for (const q of pods) {
          things.add(q.name); assert.ok(q.list.length > 3, q.name + ': кирпичей ' + q.list.length); assert.equal(q.beams.length, F.KINDS[name].solo ? 1 : AK.Holds.THINGS[q.name].lugs.length); assert.equal(q.hooks.length, q.beams.length);
          q.beams.forEach((n, j) => { const k = box(t.bricks[n]), [hx, hy, lx, ly] = q.hooks[j]; assert.ok(t.bricks[n].beam && Math.abs(hx - lx) < 0.01 && ly - hy > 25, `${q.name}: подвес ${ly - hy}`); assert.ok(k.y0 < 8 && k.y1 > ly - 6 && hx > q.x0 && hx < q.x1); });
          for (const n of q.list) if (!t.bricks[n].gun) { const k = box(t.bricks[n]); assert.ok(k.x0 >= q.x0 - 0.1 && k.x1 <= q.x1 + 0.1 && k.y0 >= q.y0 - 0.1 && k.y1 <= q.y1 + 0.1); }
        }
      }
      assert.ok(things.size >= 2, name + ': разные вещи');
    }
  }
});

test('у каждого корабля свои вещи и свой груз', () => {
  const { AK, F } = ship(), tally = name => { const n = {}; let all = 0; for (let i = 0; i < 12; i++) for (const t of F.plan(name, i, i)) if (!t.deck) for (const s of t.bricks) if (!s.beam && !s.gun) { all++; n[s.kind] = (n[s.kind] || 0) + 1; if (s.food) n.gold = (n.gold || 0) + 1; if (s.armor) n.plated = (n.plated || 0) + 1; } return k => (n[k] || 0) / all; }, guns = name => { let n = 0; for (let i = 0; i < 12; i++) for (const t of F.plan(name, i, i)) n += t.bricks.filter(s => s.gun).length; return n; };
  assert.ok(tally('freighter')('gold') > 0.1); assert.ok(tally('arsenal')('explosive') > 0.09); assert.ok(tally('ironclad')('plated') > 0.12); assert.ok(tally('hive')('regen') > 0.25); // заживает мясо, а кость, слизь и нерв — нет
  assert.ok(tally('ghost')('phase') > 0.2); assert.ok(tally('liner')('glass') > 0.3);
  for (const n of F.NAMES) if (n !== 'liner') assert.ok(guns('liner') > guns(n), 'на лайнере пушек больше всего');
  const has = n => [...F.KINDS[n].set, F.KINDS[n].star, ...(F.KINDS[n].tour || []).flatMap(z => [...(z.set || []), ...(z.side || []), z.star || []].flat())]; // всё, что бывает на корабле
  const sets = F.NAMES.map(n => [...new Set(F.KINDS[n].set)].sort().join()); assert.equal(new Set(sets).size, F.NAMES.length); for (const n of F.NAMES) for (const t of has(n)) assert.ok(AK.Holds.THINGS[t], t);
  for (const t of AK.Holds.NAMES) assert.ok(F.NAMES.some(n => has(n).includes(t)), 'ничья вещь ' + t);
});

test('перебил один подвес — вещь кренится на другом, и все её кирпичи вместе с ней; перебил оба — рушится в море', () => {
  const { G, m, secs, cut, live, said, heard } = ship('freighter', 4, { water: true }); secs(0.5, null, 600); const q = m.pods[0], k = q.bricks[0], far = q.bricks[q.bricks.length - 1], d = Math.hypot(k.x - far.x, k.y - far.y);
  assert.equal(q.beams.length, 2); assert.ok(Math.abs(q.a) < 1e-3); cut(q.beams[1]); assert.ok(m.links.length > 3, 'звенья посыпались'); secs(3, null, 600);
  assert.ok(q.a > 0.08 && q.a < 0.5, 'кренится вправо, где подвеса нет: ' + q.a); assert.equal(q.mode, 'hang'); assert.ok(heard.includes('groan') && said.includes('ONE CHAIN IS GONE'));
  assert.ok(Math.abs(Math.hypot(k.x - far.x, k.y - far.y) - d) < 0.01, 'вещь не гнётся'); assert.ok(Math.abs(k.ang - q.a) < 1e-6);
  const h = q.hooks[0], lx = q.x + q.dx + h.lx * q.c - h.ly * q.s, ly = q.y + q.dy + h.lx * q.s + h.ly * q.c; assert.ok(Math.abs(Math.hypot(lx - h.x, ly - h.y) - h.len) < 0.5, 'подвес не растянулся');
  const n = live(q), score = G.score; cut(q.beams[0]); G.update(STEP); assert.equal(q.mode, 'creak'); assert.ok(heard.includes('chainSnap') && G.score > score);
  assert.ok(secs(3, () => q.wet, 600), 'долетела до воды'); assert.ok(heard.includes('founder')); assert.ok(secs(3, () => !live(q), 600)); assert.ok(n > 4); assert.ok(secs(3, () => !m.pods.includes(q), 600)); assert.ok(!G.bricks.some(o => o.pod === q && o.alive)); assert.ok(secs(6, () => !m.links.length, 600), 'звенья утонули');
  assert.equal(m.hits, 0); assert.equal(G.paddle.bit, 0, 'ракетка стояла в стороне');
});

test('мяч раскачивает вещь, а друг в друга и в стенки они не въезжают, как их ни рви и ни толкай', () => {
  const one = ship('ironclad', 5), q = one.m.pods[0], k = q.bricks[0]; one.secs(0.3, null, 600); one.G.damageBrick(k, 0.01, k.x, k.y, 700, -200, 500, 0, 1, null); let sway = 0; one.secs(1, () => { sway = Math.max(sway, Math.abs(q.dx)); }, 600); assert.ok(sway > 2 && sway < 30, 'качнулась на ' + sway);
  let clanks = 0, pairs = 0;
  for (const [name, seed, big] of [['ironclad', 5, true], ['liner', 8, false], ['swing', 6, true], ['swing', 9, false], ['arsenal', 11, true], ['ghost', 7, false]]) {
    const s = ship(name, seed, { big }), { AK, G, m } = s; let r = seed * 77; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647); AK.A.clank = () => clanks++; let i = 0;
    s.secs(16, () => {
      if (++i % 90 === 60) { const o = m.pods[Math.floor(rnd() * m.pods.length)], l = o && o.mode === 'hang' ? o.beams.filter(b => b.alive) : []; if (l.length > 1) s.cut(l[Math.floor(rnd() * l.length)]); }
      if (i % 25 === 0) { const o = m.pods[Math.floor(rnd() * m.pods.length)], b = o?.bricks.find(b => b.alive); if (b) AK.Pods.bump(b, b.x, b.y, 900 * (rnd() - 0.5), -500); }
      const P = m.pods.filter(o => o.mode === 'hang'); for (const o of P) for (const [x] of o.poly) assert.ok(x > G.L && x < G.R, name + ': в стенке');
      for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) { pairs++; assert.ok(AK.Pods.apart(P[a].poly, P[b].poly) > 0, `${name}: ${P[a].name} въехал в ${P[b].name}`); }
    }, 360);
  }
  assert.ok(pairs > 5000); assert.ok(clanks > 3, 'лязгают: ' + clanks);
});

test('рухнувшая вещь море почти не поднимает, а разбитые игроком кирпичи — поднимают', () => {
  const rise = fell => { const { AK, G, m, secs, cut } = ship('freighter', 4, { water: true }); secs(0.5, null, 600); const q = m.pods[0], n = q.bricks.length; let up = 0; const add = AK.Water.add; AK.Water.add = d => { if (d > 0) up += d; add(d); };
    for (const k of fell ? q.beams : q.bricks) cut(k); secs(7, null, 600); return up / n; };
  const own = rise(false), fell = rise(true); assert.ok(own > 1, 'на кирпич ' + own.toFixed(2)); assert.ok(fell < own * 0.5, `${fell.toFixed(2)} против ${own.toFixed(2)}`);
});

test('падая, вещь срывает тех, кто под ней: обвал идёт до самого моря, и очков за него больше', () => {
  const { AK, G, m, secs, said } = ship('ironclad', 9); secs(0.3, null, 620);
  const below = q => m.pods.find(o => o.y > q.y + 60 && Math.abs(o.x - q.x) < (o.hw + q.hw) * 0.7), up = m.pods.find(below), low = below(up); assert.ok(up && low); assert.equal(low.mode, 'hang');
  const score = G.score; for (const k of up.beams) if (k.alive) G.destroyBrick(k, 0, 0, 200); assert.ok(secs(3, () => low.mode !== 'hang', 620), 'нижнюю сорвало'); assert.equal(low.n, up.n + 1); assert.ok(m.fallen >= 2); assert.ok(G.score - score >= 400 + 1600); assert.ok(said.includes('{0} HOLDS DOWN') || said.some(t => /HOLDS/.test(t)), said.join());
  assert.ok(AK.Pods.list(G).length);
});

test('падающую вещь мяч прошибает насквозь', () => {
  const two = ship('freighter', 5); two.secs(0.3, null, 620); const q = two.m.pods[0], b = two.b; for (const k of q.beams) two.cut(k); two.secs(1, () => q.mode === 'fall', 620); two.secs(0.25, null, 620);
  const before = two.live(q); Object.assign(b, { stuck: false, x: q.x + q.dx, y: q.y + q.dy + two.m.scroll + q.hh + 30, vx: 0, vy: -620 }); two.G.state = 'play'; for (let i = 0; i < 14; i++) two.G.update(STEP);
  assert.ok(two.live(q) < before, 'разбил'); assert.ok(b.vy < -300, 'и полетел дальше: ' + b.vy);
});

test('вещь, упавшая на ракетку, оглушает её и надкалывает, но жизни не стоит; над ней заранее тревога', () => {
  const { G, m, p, secs, cut, said } = ship('freighter', 4); secs(0.3, null, 360); const q = m.pods[0], under = () => q.x + q.dx; secs(1, null, under); for (const k of q.beams) cut(k);
  let warned = 0; assert.ok(secs(4, () => { warned = Math.max(warned, m.danger); return p.bit > 0; }, under)); assert.ok(warned > 0.4, 'тревога ' + warned); assert.ok(p.stun > 0); assert.ok(said.includes('IT FELL ON YOU')); assert.equal(m.hits, 0); assert.equal(G.lives, 3);
});

test('«Маятник» качается в лад и рушится от одной цепи', () => {
  for (const big of [true, false]) {
    const { m, secs, cut } = ship('swing', 6, { big }); let a = 0; const q = m.pods[0];
    secs(8, () => { a = Math.max(a, Math.abs(q.a)); }, 360);
    assert.ok(a > 0.08, 'размах ' + a); assert.equal(q.beams.length, 1); cut(q.beams[0]); secs(0.05, null, 360); assert.equal(q.mode, 'creak');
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

test('стреляют не больше, чем положено кораблю, только видимые и целые пушки; перебил подвесы — стрелять нечем', () => {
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
  assert.ok(tall(2) > tall(0) * 1.1 && tall(5) > tall(2)); assert.ok(Math.abs(tall(30) / tall(9) - 1) < 0.12, 'но не без конца'); const m = AK.Mine.toBridge(G); assert.ok(m > 60 && m < 165, 'до рубки ' + m + ' м');
});
