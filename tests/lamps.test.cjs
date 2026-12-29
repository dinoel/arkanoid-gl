'use strict';
// node --test tests/lamps.test.cjs — прожекторы вокруг поля и темнота дальних морей (lamps.js): где они стоят, как играют музыку
// (lightshow.js), чем отвечают на мяч, когда гаснет свет и что его возвращает. Как это выглядит, проверяет браузер (browser-smoke.cjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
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
    assert.ok(G.spots.length >= 5 && G.spots.length <= 10, `${name}: ламп ${G.spots.length}`);
    for (const q of G.spots) {
      assert.ok(q.bx > 16 && q.bx < 704 && q.by > 72 && q.by < 850, `${name}: лампа не на поле (${q.bx}, ${q.by})`);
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

test('прожекторы не мешают: куда бы ни повернулись, на поле выглядывает почти одно стекло', () => {
  const AK = game(3), G = AK.G;
  G.newGame(3, false, 1, 'classic');
  for (const q of G.spots) for (let k = -1.4; k <= 1.4; k += 0.1) {
    q.a = (q.side > 0 ? 0 : q.side ? Math.PI : Math.PI / 2) + k; AK.Lamps.place(q);
    const deep = q.side > 0 ? q.bx - 13 : q.side ? 707 - q.bx : q.by - 72; // далеко ли от рамки середина стекла
    assert.ok(deep > -10 && deep < 26, `стекло в ${deep.toFixed(1)} px от рамки`);
    assert.ok(q.side ? Math.abs(q.by - q.y) < 2.3 * AK.Lamps.UNIT : Math.abs(q.bx - q.x) < 2.3 * AK.Lamps.UNIT, 'не съехал вдоль стены');
  }
  assert.ok(2.2 * AK.Lamps.UNIT < 35, 'стекло с ободом — не выше кирпича');
});

test('общий свет гаснет только в бою с боссом: после начала уровня и до конца боя', () => {
  const AK = game(3), G = AK.G, run = s => { for (let i = 0; i < s * 60; i++) G.update(1 / 60); };
  G.newGame(3, false, 1, 'classic'); run(5);
  assert.equal(G.solo, 0, 'на обычном уровне свет горит');
  G.newGame(3, false, 4, 'classic');
  assert.ok(G.boss); run(0.8);
  assert.equal(G.solo, 0, 'сначала видно всё поле');
  run(4);
  assert.equal(G.solo, 1);
  G.state = 'clear';
  for (let i = 0; i < 60; i++) AK.Lamps.step(G, 1 / 60);
  assert.equal(G.solo, 0, 'босс побеждён — свет в зале');
  G.newGame(3, false, AK.Puzzle.levelOf(AK.Levels.filter(l => l.focus).findIndex(l => l.focus.id === 'clocktower')), 'puzzle'); run(4);
  assert.ok(G.boss && G.solo === 0, 'у маленьких боссов «Часовой башни» свет свой');
});

test('тени: за кирпичом темно, перед ним и сбоку — нет; стекло и то, чего ещё нет, света не держат', () => {
  const AK = game(1), S = AK.Shadows, lamp = { bx: 360, by: 70, a: Math.PI / 2 };
  const box = (x, y, w, h, more) => ({ alive: true, n: 4, x, y, rad: Math.hypot(w, h) / 2, world: [x - w / 2, y - h / 2, x + w / 2, y - h / 2, x + w / 2, y + h / 2, x - w / 2, y + h / 2], ...more });
  const dark = (bricks, x, y, q = lamp) => { S.cast([q], bricks); return S.at(q, x, y); };
  const k = box(360, 300, 90, 40);
  assert.ok(dark([k], 360, 500) > 0.99, 'за кирпичом');
  assert.equal(dark([k], 360, 200), 0, 'перед ним');
  assert.equal(dark([k], 520, 500), 0, 'в стороне');
  const edge = dark([k], 360 + 45 * (500 - 70) / (280 - 70), 500);
  assert.ok(edge > 0.25 && edge < 0.75, `край тени мягкий: ${edge}`);
  assert.ok(Math.abs(S.data[S.COLS] - (280 - 70)) < 1, 'упёрлась в ближнюю грань, а не в дальнюю');
  // чем дальше от кирпича, тем тень шире и край у неё размытее
  const width = y => { let n = 0; S.cast([lamp], [k]); for (let x = 100; x < 620; x++) if (S.at(lamp, x, y) > 0.5) n++; return n; };
  assert.ok(width(700) > 1.4 * width(420));
  for (const more of [{ kind: 'glass' }, { ghost: true }, { alive: false }, { show: 0.2 }, { vis: 0.1 }]) assert.equal(dark([{ ...k, ...more }], 360, 500), 0, JSON.stringify(more));
  assert.equal(dark([box(360, 30, 90, 40)], 360, 500), 0, 'кирпич позади лампы ей не мешает');
  // лампа вплотную к кирпичу и кирпич наполовину позади неё: числа остаются числами
  dark([box(360, 78, 60, 40), box(330, 66, 200, 30)], 360, 500);
  assert.ok(S.data.every(Number.isFinite));
  const side = { bx: 20, by: 300, a: 0 };
  assert.ok(dark([box(200, 300, 40, 60)], 600, 300, side) > 0.99, 'боковая лампа — так же');
});

test('в бою прожекторы ведут босса, и каждый из десяти отбрасывает тень', () => {
  for (let sea = 1; sea <= 10; sea++) {
    const AK = game(7), G = AK.G;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/lightshow.js'), 'utf8'), { window: { AK } });
    G.newGame(7, false, sea * 4, 'classic');
    for (let i = 0; i < 60 * 8; i++) { G.update(1 / 60); AK.Show.update(G, i / 60); }
    const c = G.boss.core, tops = G.spots.filter(q => q.row < 0), n = AK.Shadows.cast(G.spots, G.bricks);
    assert.equal(n, Math.min(G.spots.length, AK.Shadows.ROWS));
    assert.ok(G.spots.length <= AK.Shadows.ROWS, 'полоски теней хватает всем');
    for (const q of tops) {
      const to = Math.atan2(c.y - q.by, c.x - q.bx), off = Math.abs(Math.atan2(Math.sin(q.a - to), Math.cos(q.a - to)));
      assert.ok(off < 0.45, `${G.boss.kind}: луч в стороне на ${off.toFixed(2)}`);
    }
    let k = 0;
    for (let x = 30; x < 700; x += 10) for (const q of G.spots) k = Math.max(k, AK.Shadows.at(q, x, 760));
    assert.ok(k > 0.5, `${G.boss.kind}: тени нет`);
  }
});

test('у каждого вида есть картинка с кадрами', () => {
  const AK = game(1), seen = new Set();
  for (const [kind, K] of Object.entries(AK.Lamps.KINDS)) {
    const b = fs.readFileSync(path.join(__dirname, '..', K.art)), at = b.indexOf('VP8X') + 12;
    assert.ok(at > 12 && (b[at - 4] & 16), kind + ': прозрачность есть');
    assert.deepEqual([b.readUIntLE(at, 3) + 1, b.readUIntLE(at + 3, 3) + 1], [1024, 768], kind + ': 8 × 6 клеток по 128');
    assert.ok(b.length < 120e3, `${kind}: ${b.length} байт`);
    seen.add(K.art);
  }
  assert.equal(seen.size, 5);
});

test('светомузыка: в каждом море все лампы водят лучами и меняют цвет, а без музыки горят цветами моря', () => {
  const AK = game(4), G = AK.G, dt = 1 / 30;
  let now = 0, last = 0, on = true;
  Object.assign(AK, { A: { ...AK.A, ready: true, playing: true, musicOn: true, now: () => now }, Music: {
    clock: t => (on ? { beat: t * 2, e: 0.7, type: 'verse', bar: Math.floor(t / 2) % 8, len: 8 } : null),
    // аккорд раз в такт, бас и барабан, мелодия и арпеджио
    lights(t, fn) { for (let i = Math.floor(last * 4) + 1; on && i <= Math.floor(t * 4); i++) { const c = [57, 65, 60, 67][Math.floor(i / 8) % 4]; if (i % 8 === 0) fn('chord', 1, c, 2); if (i % 4 === 0) { fn('bass', 0.8, c - 24, 0.9); fn('kick', 0.7); } if (i % 4 === 2) fn('snare', 0.8); if (i % 2) fn('lead', 0.7, c + (i % 5) * 3, 0.4); fn('pluck', 0.6, c + 12 + i % 7, 0.2); } last = t; },
  } });
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/lightshow.js'), 'utf8'), { window: { AK } });
  for (let sea = 1; sea <= 10; sea++) {
    G.newGame(5, false, sea * 4 - 3, 'classic');
    const seen = G.spots.map(() => ({ lo: 9, hi: -9, main: new Set(), top: 0, near: 999, far: 0 }));
    on = true;
    for (let i = 0; i < 30 * 40; i++) {
      now += dt; AK.Show.update(G, now);
      if (i > 60) G.spots.forEach((q, j) => { const o = seen[j]; o.lo = Math.min(o.lo, q.a); o.hi = Math.max(o.hi, q.a); o.top = Math.max(o.top, q.e); o.near = Math.min(o.near, q.far); o.far = Math.max(o.far, q.far); o.main.add(q.c.indexOf(Math.max(...q.c))); });
    }
    seen.forEach((o, j) => assert.ok(o.hi - o.lo > 0.5 && o.main.size > 1 && o.top > 0.9, `море ${sea}, лампа ${G.spots[j].kind} ${j}: луч ходит на ${(o.hi - o.lo).toFixed(2)} рад, цветов ${o.main.size}, ярче всего ${o.top.toFixed(2)}`));
    // приподнятая лампа (?shine=1): пятно ходит ближе и дальше, но не под самую лампу и не через всё поле
    seen.forEach((o, j) => assert.ok(o.near > 80 && o.far < 350 && o.far - o.near > 50, `море ${sea}, лампа ${j}: светит на ${Math.round(o.near)}–${Math.round(o.far)} px`));
    on = false;
    for (let i = 0; i < 30 * 8; i++) { now += dt; AK.Show.update(G, now); }
    for (const q of G.spots) { assert.ok(Math.abs(q.a - q.ang) < 0.15, 'в покое стоит'); q.c.forEach((v, i) => near(v, q.col[i], 0.02, 'цвет моря ' + sea)); }
  }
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

test('«Затонувший город»: мяч зажигает прожектор, тот горит и гаснет', () => {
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
