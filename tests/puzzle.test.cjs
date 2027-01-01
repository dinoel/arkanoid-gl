'use strict';
// node --test tests/puzzle.test.cjs — ручные уровни-головоломки (puzzle.js, levels.js): расписание кампании,
// механизмы (порталы, ворота, переключатели, двери, ключи, моторы, сердца) на маленьких уровнях по одному
// механизму (puzzle-fixtures.cjs) и прохождение «Маяка» по этапам прицельными бросками.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames: run } = require('./headless.cjs');
const FIXTURES = require('./puzzle-fixtures.cjs');

// Ручной уровень i, игра не в демо (ракетка стоит, где поставили). Без levels — из маленьких уровней
// puzzle-fixtures.cjs (они подменяют кампанию), с levels === 'game' — из кампании.
function puzzle(i, seed = 11, levels = FIXTURES) {
  const AK = game(seed), G = AK.G;
  if (levels !== 'game') AK.Levels.splice(0, AK.Levels.length, ...levels);
  G.newGame(seed, false, AK.Puzzle.levelOf(i));
  G.gravity = false;
  return { AK, G, frames: (secs, each) => run(G, secs, each) };
}
// Бросок: единственный мяч в (x, y) со скоростью (vx, vy); ракетка уезжает в сторону, чтобы не мешала
function shoot(G, x, y, vx, vy) {
  const b = G.balls[0];
  Object.assign(b, { stuck: false, x, y, vx, vy, w: 0, skip: null });
  b.trail.length = 0;
  G.balls = [b];
  G.state = 'play';
  return b;
}
const find = (G, kind) => G.bricks.filter(k => k.kind === kind);
const hp = G => G.bricks.filter(k => k.alive && !G.isFixed(k)).reduce((s, k) => s + k.hp, 0);

test('ручные уровни идут вперемешку с генератором: первый — от генератора, боссы на своих местах', () => {
  const { AK } = puzzle(0);
  const camp = puzzle(0, 11, 'game').AK, cseq = [];
  for (let l = 1; l <= 36; l++) cseq.push(camp.Boss.isLevel(l) ? 'B' : camp.Puzzle.handIndex(l) >= 0 ? 'H' : 'g');
  assert.equal(camp.Levels.length, 23);
  assert.equal(cseq.join(''), 'gHHB'.repeat(9), 'ручные уровни идут парами, боссы остались на местах');
  assert.deepEqual(Array.from(camp.Levels, (_, i) => camp.Puzzle.levelOf(i)), [2, 3, 6, 7, 10, 11, 14, 15, 18, 19, 22, 23, 26, 27, 30, 31, 34, 35, 38, 39, 42, 43, 46]);
  const seq = [];
  for (let l = 1; l <= 16; l++) seq.push(AK.Boss.isLevel(l) ? 'B' : AK.Puzzle.handIndex(l) >= 0 ? 'H' : 'g');
  assert.equal(seq.join(''), 'gHHBgHHBgHHBgggB');
  const used = [];
  for (let l = 1; l <= 40; l++) { const i = AK.Puzzle.handIndex(l); if (i >= 0) used.push(i); }
  assert.deepEqual(used, Array.from({ length: AK.Levels.length }, (_, i) => i), 'каждый ручной уровень — ровно один раз и по порядку');
  for (let i = 0; i < AK.Levels.length; i++) assert.equal(AK.Puzzle.handIndex(AK.Puzzle.levelOf(i)), i);
});

for (const [name, levels] of [['маленькие', FIXTURES], ['кампании', 'game']]) test(`каждый ручной уровень (${name}) собирается: есть что бить, у порталов пары, у групп — переключатель или ключ, ничего не налезает`, () => {
  const { AK, G } = puzzle(0, 11, levels);
  for (let i = 0; i < AK.Levels.length; i++) {
    if (AK.Levels[i].look === 'cavalry') continue; // без кирпичей и без мяча: tests/cavalry.test.cjs
    G.newGame(5, true, AK.Puzzle.levelOf(i));
    assert.equal(G.lv.gen, 'puzzle', AK.Levels[i].title);
    assert.ok(AK.Puzzle.remaining(G) > 0, `${AK.Levels[i].title}: есть цель`);
    const groups = new Set([...G.bricks.filter(k => k.pz && k.pz.group).map(k => k.pz.group), ...G.puzzle.portals.filter(p => p.group).map(p => p.group)]);
    for (const k of G.bricks) for (const g of k.pz?.needs || '') groups.add(g);
    for (const g of groups) assert.ok(G.puzzle.code?.fires === g || (g === 'a' && G.puzzle.shove.scales) || G.bricks.some(k => k.pz && k.pz.fires === g), `${AK.Levels[i].title}: группу ${g} есть чем переключить`);
    // кирпичи не налезают друг на друга (статуя в жеоде — под кристаллами, её круги — одно тело; а куски глыбы лежат вплотную, углы их округлены до 0,1 px)
    const still = G.bricks.filter(k => !k.motion && k.kind !== 'statue');
    for (let a = 0; a < still.length; a++) for (let b = a + 1; b < still.length; b++) {
      const A = still[a], B = still[b];
      if (Math.abs(A.x - B.x) > A.rad + B.rad || Math.abs(A.y - B.y) > A.rad + B.rad) continue;
      assert.ok(!AK.P.overlap(A.world, B.world, G.geode ? -0.2 : 0), `${AK.Levels[i].title}: кирпичи у (${A.x | 0}, ${A.y | 0}) и (${B.x | 0}, ${B.y | 0}) налезают`);
    }
  }
});

test('Створки: переключатель снаружи открывает дверь, мяч влетает в сейф; повторный удар закрывает', () => {
  const { G, frames } = puzzle(0);
  const door = find(G, 'door')[0], sw = find(G, 'switch').find(k => k.y > 300 && k.x < 200);
  assert.ok(!door.ghost, 'дверь закрыта');
  shoot(G, sw.x, 700, 0, -560);
  assert.ok(frames(2, () => door.ghost), 'удар по переключателю открыл дверь');
  const before = hp(G);
  shoot(G, 360, 700, 0, -560);
  assert.ok(frames(2, () => hp(G) < before), 'мяч прошёл в дверь и бьёт кладку внутри');
  shoot(G, sw.x, 700, 0, -560);
  assert.ok(frames(2, () => !door.ghost), 'второй удар дверь закрыл');
});

test('Порталы: мяч входит в нижний портал и вылетает в запертой коробке', () => {
  const { G, frames } = puzzle(1);
  const [inner, outer] = [...G.puzzle.portals].sort((a, b) => a.y - b.y);
  const b = shoot(G, outer.x, outer.y + 60, 30, -560);
  let jumped = false;
  frames(1.5, () => (jumped = b.y < inner.y + inner.r && b.y > 200));
  assert.ok(jumped, 'мяч оказался у внутреннего портала');
  const before = hp(G);
  assert.ok(frames(2, () => hp(G) < before), 'и бьёт кладку внутри коробки');
});

test('Клапаны: ворота вверх пропускают мяч снизу и отбивают сверху', () => {
  const { G, frames } = puzzle(2);
  const gate = find(G, 'gate').find(k => k.pz.pass[1] < 0);
  const x = 80; // под левым краем ворот внизу нет кладки (мяч чуть сносит вправо)
  let b = shoot(G, x, 700, 30, -560);
  let above = false;
  frames(1.5, () => (above = b.y < gate.y - 20));
  assert.ok(above, 'снизу вверх — проходит');
  b = shoot(G, 180, gate.y - 40, 30, 560);
  G.bricks.filter(k => k.y < gate.y - 10).forEach(k => { k.alive = false; }); // над воротами пусто — мяч не отскочит от кладки
  let below = false, back = false;
  frames(0.6, () => { back = back || b.vy < 0; below = below || b.y > gate.y + 20; });
  assert.ok(!below, 'сверху вниз — отбивает');
  assert.ok(back, 'мяч отскочил вверх');
  const down = find(G, 'gate').find(k => k.pz.pass[1] > 0);
  b = shoot(G, down.x, down.y - 40, 0, 560);
  frames(0.6, () => (below = b.y > down.y + 20));
  assert.ok(below, 'ворота вниз в углу выпускают мяч из камеры');
});

test('Задвижка: переключатель останавливает и снова запускает мотор', () => {
  const { G, frames } = puzzle(3);
  const bar = G.bricks.find(k => k.motion && k.pz && k.pz.group === 'a');
  const sw = find(G, 'switch')[0];
  for (const k of G.bricks) if (Math.abs(k.x - sw.x) < 5 && k.y > sw.y && !G.isFixed(k)) k.alive = false; // кирпич под переключателем уже разбит
  // Чуть наискось: строго вертикальному мячу игра сама даёт наклон в случайную сторону, и он мог пройти мимо
  const hit = () => shoot(G, sw.x + 17, 700, -47, -560);
  frames(0.5);
  const x0 = bar.x;
  frames(0.3);
  assert.notEqual(bar.x, x0, 'задвижка ездит');
  hit();
  assert.ok(frames(2, () => G.puzzle.flip.a), 'удар по переключателю');
  frames(0.5); // сигнал бежит по проводу
  const x1 = bar.x;
  frames(1);
  assert.equal(bar.x, x1, 'задвижка встала');
  assert.equal(bar.vx, 0, 'и не толкает мяч');
  hit();
  assert.ok(frames(2, () => !G.puzzle.flip.a), 'ещё удар');
  frames(0.8);
  assert.notEqual(bar.x, x1, 'поехала снова');
});

test('Ключи: сейф открывается, когда разбит последний ключ, и больше не закрывается', () => {
  const { G, frames } = puzzle(4);
  const door = find(G, 'door')[0], keys = find(G, 'key');
  assert.equal(keys.length, 3);
  G.destroyBrick(keys[0], 0, 0, 1, true);
  G.destroyBrick(keys[1], 0, 0, 1, true);
  frames(0.2);
  assert.ok(!door.ghost, 'пока цел хоть один ключ — закрыт');
  shoot(G, keys[2].x, 700, 0, -560);
  assert.ok(frames(3, () => !keys[2].alive), 'мяч достаёт последний ключ');
  assert.ok(frames(0.6, () => door.ghost), 'сейф открылся');
  frames(2);
  assert.ok(door.ghost, 'и остаётся открытым');
  const hearts = find(G, 'heart'), before = hearts.reduce((s, k) => s + (k.alive ? k.hp : 0), 0);
  shoot(G, 360, 700, 0, -560);
  assert.ok(frames(2, () => hearts.reduce((s, k) => s + (k.alive ? k.hp : 0), 0) < before), 'мяч бьёт сердца в сейфе');
});

test('Шлюз: переключатель в кармане зажигает порталы раз и навсегда, через них мяч попадает к сердцам', () => {
  const { G, frames } = puzzle(5);
  const sw = find(G, 'switch')[0], ps = G.puzzle.portals;
  const outer = ps.reduce((a, b) => (a.y > b.y ? a : b));
  let b = shoot(G, outer.x, outer.y + 40, 0, -560);
  frames(1.2);
  assert.ok(b.y > 300 || b.vy > 0, 'погашенный портал мяч не переносит');
  shoot(G, sw.x + 20, 700, -30, -560);
  assert.ok(frames(2, () => G.puzzle.flip.b), 'мяч прошёл ворота в карман и ударил переключатель');
  frames(0.5); // сигнал бежит по проводу
  sw.pz.cool = 0;
  G.puzzle.idle = 0;
  const hearts = find(G, 'heart');
  b = shoot(G, outer.x, outer.y + 40, 0, -560);
  assert.ok(frames(3, () => hearts.some(k => !k.alive)), 'через портал мяч разбил сердце');
  assert.ok(G.puzzle.flip.b, 'порталы так и горят');
});

test('сердца — цель: уровень пройден, когда они разбиты, даже если остальное цело', () => {
  const { AK, G, frames } = puzzle(0);
  const L = G.level;
  for (const k of find(G, 'heart')) G.destroyBrick(k, 0, 0, 1, true);
  assert.equal(AK.Puzzle.remaining(G), 0);
  assert.ok(G.bricks.some(k => k.alive && !G.isFixed(k)), 'прочая кладка цела');
  frames(4);
  assert.equal(G.level, L + 1, 'следующий уровень');
});

test('запертый мяч: если долго не задевать ни ракетку, ни кирпичи, двери открываются сами', () => {
  const { G, frames } = puzzle(0);
  const door = find(G, 'door')[0];
  // мяч в игре, но ни во что не попадает
  const b = shoot(G, 60, 700, 0, -1);
  let opened = false;
  frames(30, () => { b.x = 60; b.y = 700; b.vx = 0; b.vy = -1; G.paddle.flash = 0; return (opened = door.ghost); });
  assert.ok(opened);
});

// ---------- Маяк ----------
const X = c => 16 + 57.33 * (c + 0.5), Y = r => 87 + 30 * r;

test('Маяк: вертушка, крутясь, ни за что не задевает', () => {
  const { AK, G, frames } = puzzle(0, 11, 'game');
  assert.equal(G.lv.title, 'Lighthouse');
  const blades = G.bricks.filter(k => k.motion), still = G.bricks.filter(k => !k.motion);
  assert.equal(blades.length, 3);
  for (let i = 0; i < 240; i++) {
    frames(1 / 30);
    for (const a of blades) for (const b of still) {
      if (!b.alive || Math.abs(a.x - b.x) > a.rad + b.rad + 16 || Math.abs(a.y - b.y) > a.rad + b.rad + 16) continue;
      assert.ok(!AK.P.overlap(a.world, b.world, 16), `лопасть у (${a.x | 0}, ${a.y | 0}) проходит ближе мяча к (${b.x | 0}, ${b.y | 0})`);
    }
  }
});

test('Маяк проходится по этапам: ключи → дверь зала → рубильник порталов → воронка → сердца; рубильник останавливает вертушку', () => {
  const { AK, G, frames } = puzzle(0, 11, 'game');
  const L = G.level;
  const door = find(G, 'door')[0], keys = find(G, 'key'), hearts = find(G, 'heart');
  const swPortals = find(G, 'switch').find(k => k.pz.fires === 'b'), swRotor = find(G, 'switch').find(k => k.pz.fires === 'd');
  const blades = G.bricks.filter(k => k.motion);
  assert.equal(keys.length, 3);
  assert.ok(!door.ghost, 'зал закрыт');
  assert.ok(G.puzzle.portals.every(p => !AK.Puzzle.portalOn(G, p)), 'порталы погашены');
  assert.equal(G.lureEach, 0);

  // 1. ключи: по трубам у стен на чердаки и перед дверью
  const [kl, kr] = keys.filter(k => k.y < 120).sort((a, b) => a.x - b.x), kd = keys.find(k => k.y > 300);
  shoot(G, 80, 700, 30, -560);
  assert.ok(frames(3, () => !kl.alive), 'левая труба ведёт к ключу на чердаке');
  shoot(G, 640, 700, -30, -560);
  assert.ok(frames(3, () => !kr.alive), 'правая труба — к правому');
  assert.ok(!door.ghost, 'пока цел ключ у двери — закрыто');
  shoot(G, kd.x - 20, Y(13), 30, -560); // над нижним рядом кирпичей
  assert.ok(frames(3, () => !kd.alive), 'ключ перед дверью');
  assert.ok(frames(0.5, () => door.ghost), 'зал открылся');

  // 2. в дверь — в машинный зал, там рубильник порталов
  const b = shoot(G, X(3) + 10, Y(13), 30, -560);
  assert.ok(frames(2, () => b.y < Y(8) && b.x > X(2) && b.x < X(9)), 'мяч прошёл в дверь в зал');
  shoot(G, X(8) - 10, Y(7), 30, -560);
  assert.ok(frames(1, () => G.puzzle.flip.b), 'рубильник в углу зала');
  assert.ok(!G.puzzle.portals.some(p => AK.Puzzle.portalOn(G, p)), 'сигнал ещё бежит по проводу');
  assert.ok(frames(0.6, () => G.puzzle.portals.every(p => AK.Puzzle.portalOn(G, p))), 'порталы горят');
  shoot(G, X(8) - 10, Y(7), 30, -560);
  frames(1);
  assert.ok(G.puzzle.flip.b, 'повторный удар их не гасит');

  // 3. рубильник под залом останавливает вертушку
  shoot(G, swRotor.x - 10, 700, 30, -560);
  assert.ok(frames(2, () => G.puzzle.flip.d), 'рубильник вертушки');
  G.balls[0].stuck = true; // мяч — на ракетку, чтобы не задел рубильник ещё раз
  frames(0.5);
  const pos = blades.map(k => k.x);
  frames(1);
  assert.deepEqual(blades.map(k => k.x), pos, 'вертушка стоит');

  // 4. воронка: мяч, посланный от ракетки примерно в её сторону (на 15° мимо), затягивает в портал,
  // и он вылетает в фонаре; взрывные под сердцами трескают их
  const outer = G.puzzle.portals.reduce((a, p) => (p.y > a.y ? p : a));
  const before = hearts.reduce((s, k) => s + (k.alive ? k.hp : 0), 0);
  const a = Math.atan2(outer.y - 860, outer.x - 300) + 15 * Math.PI / 180;
  const ball = shoot(G, 300, 860, Math.cos(a) * 560, Math.sin(a) * 560);
  assert.ok(frames(2, () => ball.y < Y(4)), 'воронка затянула мяч, портал вынес его в фонарь');
  assert.ok(frames(3, () => hearts.reduce((s, k) => s + (k.alive ? k.hp : 0), 0) < before), 'мяч бьёт сердца');

  // мяч не заперт: сам выходит вниз во двор — или раньше добивает сердца
  assert.ok(frames(20, () => ball.y > Y(10) || G.state === 'clear'), 'из фонаря и зала есть выход вниз');

  // разбиты сердца — уровень пройден
  for (const k of hearts) if (k.alive) G.destroyBrick(k, 0, 0, 1, true);
  frames(6); // последний удар — в замедлении
  assert.equal(G.level, L + 1);
});

test('Маяк: застрять негде — за 10 минут демо мяч ни разу не топчется 6 с на пятачке в 60 px', () => {
  for (const seed of [5, 6]) {
    const { AK, G } = puzzle(0, seed, 'game');
    G.newGame(seed, true, AK.Puzzle.levelOf(0));
    const L = G.level, track = [];
    let next = 0, stuck = null;
    run(G, 600, () => {
      G.lives = 3;
      if (G.level !== L) return true;
      const b = G.balls[0];
      if (!b || b.stuck || G.time < next) return;
      next = G.time + 0.5;
      track.push([b.x, b.y]);
      if (track.length > 12) track.shift();
      if (track.length < 12) return;
      const xs = track.map(p => p[0]), ys = track.map(p => p[1]);
      if (Math.max(...xs) - Math.min(...xs) < 60 && Math.max(...ys) - Math.min(...ys) < 60) { stuck = [b.x | 0, b.y | 0]; return true; }
    });
    assert.equal(stuck, null, `сид ${seed}: мяч застрял у (${stuck})`);
  }
});
