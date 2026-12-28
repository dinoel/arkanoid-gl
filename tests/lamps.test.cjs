'use strict';
// node --test tests/lamps.test.cjs — лампы на стенах и темнота дальних морей (lamps.js): где лампы стоят, чем отвечают на
// мяч, когда гаснет свет и что его возвращает. Как это выглядит, проверяет браузер (browser-smoke.cjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames } = require('./headless.cjs');

const DARK = { 34: 'city', 35: 'city', 38: 'glow', 39: 'glow' };
// Уровень lv, мяч висит в углу внизу, событий и новых кирпичей нет
function at(lv, { seed = 5, dark = false } = {}) {
  const AK = game(seed), G = AK.G, said = [];
  AK.UI.banner = t => said.push(t);
  G.newGame(seed, false, lv, 'classic');
  G.plan = null; G.more = null;
  const b = G.balls[0], park = () => { G.dry = 0; if (!b.free) Object.assign(b, { stuck: false, x: 360, y: 800, vx: 0, vy: -1, w: 0 }); };
  const run = (secs, each) => frames(G, secs, () => { park(); return each && each(); });
  frames(G, 0.5); G.state = 'play'; park();
  if (dark) run(6);
  return { AK, G, b, run, said };
}
const near = (a, b, d, text) => assert.ok(Math.abs(a - b) <= d, `${text}: ${a}, а не ${b}`);

test('лампы есть везде, у каждого моря свои, и кирпич их не закрывает', () => {
  const AK = game(3), G = AK.G, kinds = new Set();
  const look = (name, still = true) => {
    assert.ok(G.spots.length >= 4 && G.spots.length <= 8, `${name}: ламп ${G.spots.length}`);
    for (const q of G.spots) {
      assert.ok(q.bx > 16 && q.bx < 704 && q.by > 72 && q.by < 800, `${name}: лампа не на поле (${q.bx}, ${q.by})`);
      for (const c of [q.col, ...q.pal]) assert.ok(c.length === 3 && c.every(v => v >= 0 && v <= 1), name + ': цвет ' + c);
      const k = G.bricks.find(k => k.alive && !k.motion && (k.circle ? Math.hypot(k.x - q.bx, k.y - q.by) < k.circle : AK.P.circleVsPoly(q.bx, q.by, 2, k.world, k.orient)));
      assert.ok(!k || !still, `${name}: лампу закрыл ${k?.kind}`);
    }
  };
  for (const big of [true, false]) for (let lv = 1; lv <= 40; lv++) {
    G.big = big;
    G.newGame(lv * 13, false, lv, 'classic');
    look('уровень ' + lv);
    assert.ok(G.spots.every(q => q.kind === AK.Lamps.SEAS[G.sea.sea - 1][0]), 'уровень ' + lv);
    kinds.add(G.spots[0].kind);
  }
  assert.equal(kinds.size, Object.keys(AK.Lamps.KINDS).length, 'в морях встретились все виды');
  AK.Levels.forEach((_, i) => { G.newGame(3, false, i + 1, 'puzzle'); look('головоломка ' + (i + 1)); });
  G.newGame(3, false, 1, 'mine'); look('корабль', false); // он едет вниз мимо ламп
  G.newGame(3, true, 5, 'classic'); look('меню');
});

test('мяч качает лампу и зажигает ярче, а сам летит как летел', () => {
  const fly = lamps => { // мяч мимо нижней левой лампы; без ламп он пролетит там же
    const { AK, G, b, run } = at(13), q = G.spots.find(s => s.side === 1 && s.row === 2), rung = [], path = [];
    let hit = 0;
    AK.A.lamp = (pan, dark) => rung.push(dark);
    if (!lamps) G.spots = [];
    b.free = true; Object.assign(b, { x: q.bx + 60, y: q.by + 60, vx: -300, vy: -300, w: 0 });
    run(0.6, () => { path.push(b.x, b.y); hit = Math.max(hit, q.flare); });
    b.free = false;
    return { G, q, rung, path, run, hit };
  };
  const { q, rung, path, run, hit } = fly(true);
  assert.ok(hit > 0.9, 'задел'); assert.ok(Math.abs(q.sv) + Math.abs(q.sw) > 0.3, 'качнулась');
  assert.deepEqual(path, fly(false).path, 'путь мяча тот же, что и без ламп');
  run(8);
  near(q.sw, 0, 0.1, 'успокоилась'); assert.equal(q.flare, 0);
  assert.deepEqual(rung, [false], 'один звон на одно касание');
  assert.equal(q.on, 1, 'на свету лампа горит всегда'); assert.equal(q.burn, 0);
});

test('темнота — в двух последних морях, на обоих кругах, и лишних затей там нет', () => {
  const { Seas, Lamps, G } = game(1);
  for (let lv = 1; lv <= 80; lv++) {
    const o = Seas.at(lv), n = lv > 40 ? lv - 40 : lv;
    assert.equal(o.dark, DARK[n] || null, 'уровень ' + lv);
    if (!o.dark) continue;
    assert.ok(!o.saucer, 'в темноте тарелки нет: ' + lv);
    assert.ok((o.gears?.length || 0) + o.events.length + (o.wave ? 1 : 0) <= 2, 'темнота и ещё не больше двух затей: ' + lv);
    assert.equal(Seas.ahead(lv)[0], 'dark', 'на карточке — первой');
  }
  for (const [mode, lv, demo] of [['puzzle', 3], ['mine', 1], ['classic', 34, true], ['classic', 36], ['classic', 33]]) {
    G.newGame(3, !!demo, lv, mode);
    assert.equal(G.dark, null, mode + ' ' + lv); assert.equal(Lamps.gloom(G), 0);
  }
});

test('сначала светло, потом свет гаснет, а в конце уровня возвращается', () => {
  for (const lv of [34, 38]) {
    const { AK, G, run, said } = at(lv);
    run(1.5);
    assert.equal(AK.Lamps.gloom(G), 0, 'расстановку успеть разглядеть');
    run(4.5);
    assert.equal(AK.Lamps.gloom(G), 1);
    assert.equal(said.filter(s => s === (lv === 34 ? 'LIGHTS OUT' : 'DARKNESS')).length, 1, 'сказали один раз');
    assert.ok(G.spots.every(q => q.on < 0.2), 'лампы погасли');
    G.wave = null;
    for (const k of G.bricks) k.alive = false;
    assert.ok(run(3, () => G.state === 'clear'));
    run(2); // последний удар — в замедлении
    assert.equal(AK.Lamps.gloom(G), 0); assert.ok(G.spots.every(q => q.on > 0.9), 'лампы снова горят');
  }
});

test('последние кирпичи видно и в темноте', () => {
  const { AK, G, run } = at(34, { dark: true });
  G.wave = null;
  let left = 2;
  for (const k of G.bricks) if (!G.isFixed(k) && left-- <= 0) k.alive = false;
  run(2);
  assert.equal(G.goal, 2);
  assert.ok(AK.Lamps.gloom(G) < 0.8, 'посветлело: ' + AK.Lamps.gloom(G));
});

test('«Затонувший город»: мяч зажигает фонарь, тот горит и гаснет', () => {
  const { AK, G, b, run } = at(34, { dark: true }), q = G.spots[4], rung = [];
  AK.A.lamp = (pan, dark) => rung.push(dark);
  assert.equal(AK.Lamps.lit(G), 0);
  b.free = true; Object.assign(b, { x: q.bx, y: q.by, vx: 0, vy: 1 });
  run(0.1); b.free = false; run(0.5);
  assert.equal(AK.Lamps.lit(G), 1); assert.ok(q.on > 0.9);
  assert.deepEqual(rung, [true]);
  run(9); assert.ok(q.on > 0.9, 'горит ровно');
  run(8); assert.equal(AK.Lamps.lit(G), 0); assert.ok(q.on < 0.1, 'погас');
});

test('«Ночной океан»: камень помнит свет мяча и взрыва', () => {
  const { G, b, run } = at(38, { dark: true }), k = G.bricks.filter(q => q.alive && !G.isFixed(q)).sort((a, c) => c.y - a.y)[0];
  assert.ok(!(k.glow > 0.05), 'мяч далеко');
  b.free = true; Object.assign(b, { x: k.x, y: k.y + 60, vx: 0, vy: 1 });
  run(0.1); b.free = false;
  assert.ok(k.glow > 0.8, 'рядом с мячом светится: ' + k.glow);
  run(2); assert.ok(k.glow > 0.3 && k.glow < 0.8, 'ещё помнит: ' + k.glow);
  run(14); assert.ok(k.glow < 0.05, 'забыл: ' + k.glow);
  G.waves.push({ x: k.x, y: k.y, t: 0, max: 0.5, r: 220 });
  run(0.1); assert.ok(k.glow > 0.8, 'и от взрыва');
});

test('взрыв и молния на миг освещают всё поле', () => {
  const { AK, G, run } = at(35, { dark: true });
  G.waves.push({ x: 360, y: 300, t: 0, max: 0.5, r: 220 });
  run(0.05); assert.ok(AK.Lamps.gloom(G) < 0.5, 'светло: ' + AK.Lamps.gloom(G));
  run(0.6); assert.equal(AK.Lamps.gloom(G), 1);
  AK.Lamps.flash(G, 1); assert.ok(AK.Lamps.gloom(G) < 0.3);
});
