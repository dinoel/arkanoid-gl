'use strict';
// node --test tests/badges.test.cjs — нашивки (badges.js): каждая даётся за своё и не раньше, время подряд и пауза,
// сохранение, награды за то, что было до их появления, ракетки за каждые десять. Страница и плашка — в browser-badges.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { game, frames, play, fight, park } = require('./headless.cjs');

const DT = 1 / 60, NOON = new Date(2026, 5, 1, 12);
// Игра и что получено: got — по порядку. Часы стоят на полудне, звук включён
function start(level = 2, mode = 'classic', opt = {}) {
  const AK = game(opt.seed || 5, { water: !!opt.water }), G = AK.G, B = AK.Badges, got = [];
  AK.S = { musicOn: true, music: 1, sfx: 1 };
  let now = +NOON; B.clock = () => new Date(now);
  B.earned = (b, look) => got.push(look ? b.id + ':' + look : b.id);
  const o = { AK, G, B, got, go(ms) { now += ms; }, tick(secs, where = 'game', step = 0.5) { for (let t = 0; t < secs - 1e-9; t += step) { now += step * 1000; B.tick(G, step, where); } } };
  AK.Boss.only = opt.boss || null;
  G.newGame(7, false, level, mode); G.explQ = [];
  return o;
}
const has = (o, id, what) => assert.ok(o.B.has(id), `${what || id}: есть ${o.got}`);
const no = (o, id, what) => assert.ok(!o.B.has(id), `${what || id}: рано`);
const on = (o, what, arg, times = 1) => { for (let i = 0; i < times; i++) o.B.on(what, o.G, arg); };

test('сорок нашивок: номера, группы, картинка у каждой, у секретных намёк, и каждую что-то даёт', () => {
  const { AK, B } = start(), root = path.join(__dirname, '..'), code = fs.readFileSync(path.join(root, 'js/badges.js'), 'utf8');
  assert.equal(B.LIST.length, 40); assert.equal(new Set(B.LIST.map(o => o.id)).size, 40); assert.equal(new Set(B.LIST.map(o => o.name)).size, 40);
  for (const o of B.LIST) {
    assert.ok(B.GROUPS.includes(o.group) && o.name && o.how, o.id);
    if (o.group === 'SECRETS') assert.ok(o.tease, o.id);
    for (const s of ['', 'o']) assert.ok(fs.statSync(path.join(root, 'art/patch', String(o.n).padStart(2, '0') + s + '.webp')).size > 500, o.id);
    assert.ok(code.includes(`give('${o.id}'`) || new RegExp(`ROW = \\{[^}]*\\b${o.id}:`).test(code) || ['high', 'low'].includes(o.id), o.id + ' никто не даёт');
  }
  assert.equal(AK.Looks.NAMES.length, 5, 'обычная ракетка и четыре новых');
});

test('первый кирпич — в настоящей игре; в показе за меню ничего не даётся', () => {
  const o = start(), k = o.G.bricks.find(q => q.alive && q.kind === 'normal') || o.G.bricks.find(q => q.alive);
  assert.deepEqual(o.got, []);
  o.G.destroyBrick(k, 0, 0, 1);
  assert.deepEqual(o.got, ['splash']);
  on(o, 'brick'); assert.deepEqual(o.got, ['splash'], 'одна нашивка — один раз');
  const d = start(); d.G.newGame(7, true, 2, 'classic'); d.B.have = [];
  for (const [what, arg] of [['brick'], ['over', 'ball'], ['bolt'], ['returned'], ['pet'], ['clear'], ['parade', { all: true, shots: 0 }]]) on(d, what, arg, 20);
  d.tick(4000, 'game', 5);
  assert.deepEqual(d.got, []);
});

test('цепь взрывов: десять кирпичей одним ударом, а не за весь уровень', () => {
  const o = start();
  on(o, 'brick', true, 9); o.tick(0.5); on(o, 'brick', true, 9); on(o, 'brick', false, 20); no(o, 'kaboom');
  o.tick(0.5); on(o, 'brick', true, 5); o.G.explQ = [{}]; o.tick(0.5); on(o, 'brick', true, 5); has(o, 'kaboom', 'цепь ещё горит — счёт идёт');
});

test('босс: первый, без потерь, на последней жизни, упрямый, все десять; маленькие боссы башни в счёт десяти не идут', () => {
  const o = start(4, 'classic', { boss: 'serpent' }), kinds = o.AK.Seas.LIST.map(s => s.boss);
  assert.equal(o.G.boss.kind, 'serpent');
  on(o, 'lost'); on(o, 'boss'); assert.deepEqual(o.got, ['tamer']);
  on(o, 'level'); on(o, 'boss'); has(o, 'scratch'); no(o, 'thread');
  on(o, 'level'); on(o, 'lost'); o.G.lives = 1; on(o, 'boss'); has(o, 'thread'); no(o, 'stubborn');
  on(o, 'over', 'ball', 4); on(o, 'boss'); no(o, 'stubborn', 'четыре поражения'); // победа — счёт сначала
  on(o, 'over', 'ball', 5); on(o, 'boss'); has(o, 'stubborn');
  for (const k of kinds.slice(0, 9)) { o.G.boss = { kind: k }; on(o, 'boss'); }
  no(o, 'seas'); o.G.challenge = true; o.G.boss = { kind: kinds[9] }; on(o, 'boss'); no(o, 'seas', 'мини-босс');
  o.G.challenge = false; on(o, 'boss'); has(o, 'seas');
});

test('настоящий бой: сердце разбито — «Укротитель змей»', () => {
  const { AK, G } = fight('serpent'), bs = G.boss;
  assert.ok(!AK.Badges.has('tamer'));
  for (let i = 0; i < 400 && !bs.dying; i++) { for (const k of G.bricks) if (k.alive && !k.ghost) G.damageBrick(k, 50, k.x, k.y, 0, 0, 1, 0, 1); frames(G, 0.1, () => { park(G); }); }
  assert.ok(bs.dying && AK.Badges.has('tamer') && AK.Badges.has('scratch'));
});

test('второй круг: сам дошёл — да, открыл по ссылке — нет', () => {
  const o = start(41); has(o, 'lap');
  const g = start(2); g.B.guest = true; g.G.newGame(7, false, 41, 'classic'); no(g, 'lap');
});

test('рыбки: вся стая; погладить и надоесть — десять раз подряд, пока мяч ждёт', () => {
  const o = start(2, 'classic', { water: true }), S = o.AK.Shoal;
  S.have = S.ORDER.slice(0, -1); on(o, 'fish'); no(o, 'school'); S.have = [...S.ORDER]; on(o, 'fish'); has(o, 'school');
  frames(o.G, 1); const f = o.G.fishes[0]; assert.ok(o.AK.Pals.pet(o.G, f.x, f.y)); has(o, 'pet');
  on(o, 'pet', undefined, 8); o.G.state = 'play'; o.tick(0.5); o.G.state = 'serve'; on(o, 'pet', undefined, 9); no(o, 'enough', 'с перерывом'); on(o, 'pet'); has(o, 'enough');
});

test('золото и бонусы считаются подряд', () => {
  const o = start();
  on(o, 'gold', undefined, 11); on(o, 'fed'); on(o, 'gold', undefined, 11); no(o, 'greedy'); on(o, 'gold'); has(o, 'greedy');
  on(o, 'fed', undefined, 14); on(o, 'gold'); on(o, 'fed', undefined, 14); no(o, 'kind'); on(o, 'level'); on(o, 'fed'); has(o, 'kind', 'новый уровень счёт не сбивает');
  on(o, 'missed', undefined, 4); on(o, 'bonus'); on(o, 'missed', undefined, 4); no(o, 'nothanks'); on(o, 'game'); on(o, 'missed', undefined, 4); no(o, 'nothanks', 'новая игра — сначала'); on(o, 'missed'); has(o, 'nothanks');
});

test('бонус мимо ракетки падает в воду — один раз и считается', () => {
  const { AK, G } = play(2, 5, 'classic', null, null), n = { missed: 0, bonus: 0 }, was = AK.Badges.on;
  AK.Badges.on = (what, g, a) => { if (what in n) n[what]++; was(what, g, a); };
  const pill = x => G.powerups.push({ type: 'slow', x, y: G.paddle.y - 60, vx: 0, vy: 0, a: 0, t: 0 });
  G.input.x = 100; frames(G, 1, () => { park(G); }); pill(500); frames(G, 1.5, () => { park(G); });
  assert.deepEqual(n, { missed: 1, bonus: 0 });
  pill(G.paddle.x); frames(G, 1, () => { park(G); }); assert.deepEqual(n, { missed: 1, bonus: 1 });
});

test('последний кирпич: добила рыбка — «Я бы и сам», мяч — нет', () => {
  const o = start(); o.G.fell = { fish: false }; on(o, 'clear'); no(o, 'myself');
  o.G.fell = { fish: true }; on(o, 'clear'); has(o, 'myself');
});

test('край ракетки: только последний мяч на последней жизни', () => {
  const o = start(); o.G.lives = 2; on(o, 'paddle', 0.95); o.G.lives = 1; on(o, 'paddle', 0.8); o.G.balls.push({ ...o.G.balls[0] }); on(o, 'paddle', 0.95); no(o, 'nose');
  o.G.balls.pop(); on(o, 'paddle', 0.95); has(o, 'nose');
});

test('жонглёр: три мяча в воздухе полминуты без перерыва', () => {
  const o = start(), b = o.G.balls[0]; o.G.state = 'play'; b.stuck = false;
  o.G.balls = [b, { ...b }, { ...b }]; o.tick(29); o.G.balls.pop(); o.tick(0.5); o.G.balls.push({ ...b }); o.tick(29); no(o, 'juggler'); o.tick(1); has(o, 'juggler');
});

test('тарелка: бомба ежа отбита в неё; три на дне — «Свалка»', () => {
  const o = start(9, 'classic', { water: true }); o.G.wrecks = [{}, {}]; on(o, 'saucer'); no(o, 'scrap'); o.G.wrecks.push({}); on(o, 'saucer'); has(o, 'scrap');
  const G = o.G, u = G.ufo; G.state = 'play'; G.balls[0].stuck = false; u.wait = 0;
  assert.ok(frames(G, 20, () => { park(G); G.mobs = []; return u.phase === 'hover'; }), 'прилетела');
  assert.ok(!o.AK.Ufo.bombed(G, { x: u.x, y: u.y + 300, r: 12 })); no(o, 'sender');
  assert.ok(o.AK.Ufo.bombed(G, { x: u.x, y: u.y, r: 12, vx: 0, vy: -500 })); has(o, 'sender');
});

test('молния: только она, а не любой снаряд', () => { const o = start(); on(o, 'bolt'); assert.deepEqual(o.got, ['rod']); });

test('корабли: первый, километр за одну игру', () => {
  const o = start(1, 'mine'); on(o, 'ship'); has(o, 'wreck');
  o.G.state = 'play'; o.G.mine.depth = 999; o.tick(1); no(o, 'km'); o.G.mine.depth = 1000; o.tick(1); has(o, 'km');
});

test('парад: освободил всех 56 — «Вольно!», ни разу не выстрелил — «Просто посмотреть»', () => {
  const o = start(2); o.G.newGame(3, false, o.AK.Puzzle.levelOf(o.AK.Levels.findIndex(l => l.look === 'cavalry')), 'puzzle');
  const c = o.G.cav; c.n = o.AK.Cavalry.ACTS.findIndex(a => a.parade) - 1;
  assert.ok(frames(o.G, 8, () => c.parade)); assert.equal(c.parade.all, 56);
  assert.ok(frames(o.G, 60, () => c.phase === 'rest')); assert.deepEqual(o.got.filter(x => x !== 'splash'), ['watch']);
  on(o, 'parade', { all: false, shots: 5 }); no(o, 'ease'); on(o, 'parade', { all: true, shots: 60 }); has(o, 'ease');
});

test('звёзды: все до одной', () => { const o = start(); o.B.stars(62, 63); no(o, 'stars'); o.B.stars(63, 63); has(o, 'stars'); });

test('памятник: проиграл и не шелохнулся; победа и сдвинутая ракетка не считаются', () => {
  const lose = move => { const o = start(); o.G.state = 'play'; for (let i = 0; i < 20; i++) { o.G.paddle.x += move; o.tick(0.5); } on(o, 'over', 'ball'); return o; };
  has(lose(1), 'statue', 'палец дрогнул'); no(lose(10), 'statue');
  const w = start(); on(w, 'over', 'win'); no(w, 'statue');
});

test('ничего не делать: пауза, мяч на ракетке, кит, музыка в меню', () => {
  const o = start(); o.G.paused = true; o.tick(29); o.G.paused = false; o.tick(1); o.G.paused = true; o.tick(29); no(o, 'calm'); o.tick(1); has(o, 'calm');
  o.G.paused = false; o.G.state = 'play'; o.tick(1); o.G.state = 'serve'; o.tick(29); no(o, 'wait'); o.tick(1); has(o, 'wait'); o.tick(60); no(o, 'whale', 'кита здесь нет');
  const e = start(); e.G.newGame(3, false, e.AK.Puzzle.levelOf(e.AK.Levels.findIndex(l => l.look === 'echo')), 'puzzle');
  assert.ok(e.G.puzzle.echo); e.G.state = 'serve'; e.tick(59); no(e, 'whale'); e.tick(1); has(e, 'whale');
  const m = start(); Object.assign(m.AK.A, { ready: true, musicOn: false }); m.tick(300, 'menu'); no(m, 'music', 'тишина'); m.AK.A.musicOn = true; m.tick(179, 'menu'); no(m, 'music'); m.tick(1, 'menu'); has(m, 'music');
});

test('настройки: качество своими руками, язык, «Как играть»', () => {
  const o = start(); on(o, 'graphics', 'auto'); on(o, 'graphics', 'medium'); assert.deepEqual(o.got, []);
  on(o, 'graphics', 'high'); on(o, 'graphics', 'low'); on(o, 'lang'); on(o, 'hero'); assert.deepEqual(o.got, ['high', 'low', 'lang', 'hero']);
});

test('немое кино: весь уровень без звука и музыки', () => {
  const o = start(); o.G.state = 'play'; o.tick(1); Object.assign(o.AK.S, { musicOn: false, sfx: 0 }); o.tick(5); on(o, 'clear'); no(o, 'silent', 'начал со звуком');
  on(o, 'level'); o.tick(5); on(o, 'clear'); has(o, 'silent');
});

test('время подряд: пауза и меню не идут, но и не сбрасывают; долгий перерыв — сначала; забытая игра не считается', () => {
  const o = start(); o.G.state = 'play'; o.tick(590, 'game', 5);
  o.G.paused = true; o.tick(300, 'game', 5); o.G.paused = false; o.tick(300, 'menu', 5); o.tick(100, '', 5); no(o, 'ten');
  o.tick(10, 'game', 5); has(o, 'ten'); no(o, 'twenty'); o.tick(600, 'game', 5); has(o, 'twenty'); no(o, 'thirty'); o.tick(600, 'game', 5); has(o, 'thirty'); no(o, 'hour'); o.tick(1800, 'game', 5); has(o, 'hour');
  const p = start(); p.G.state = 'play'; p.tick(590, 'game', 5); p.go(21 * 60e3); p.tick(30, 'game', 5); no(p, 'ten', 'обед');
  const s = start(); s.tick(4000, 'game', 5); no(s, 'ten', 'мяч лежит на ракетке, никто не играет');
});

test('время подряд переживает перезагрузку страницы, но не вечер без игры', () => {
  const o = start(); o.G.state = 'play'; let kept = null; o.B.changed = () => { kept = JSON.stringify(o.B.data()); }; o.tick(500, 'game', 5);
  for (const [ms, ok] of [[5 * 60e3, true], [30 * 60e3, false]]) { const p = start(); p.G.state = 'play'; p.go(500e3 + ms); p.B.load(JSON.parse(kept)); p.tick(115, 'game', 5); assert.equal(p.B.has('ten'), ok, `перерыв ${ms / 60e3} мин`); }
});

test('кому не спится: с двух до четырёх ночи', () => {
  for (const [h, ok] of [[1, false], [2, true], [3, true], [4, false], [14, false]]) { const o = start(); o.G.state = 'play'; o.B.clock = () => new Date(2026, 5, 1, h, 30); o.B.tick(o.G, 0.1, 'game'); assert.equal(o.B.has('owl'), ok, `${h}:30`); }
});

test('ракетка за каждые десять: надеть можно только заслуженную', () => {
  const o = start(), ids = o.B.LIST.map(q => q.id);
  ids.forEach((id, i) => { o.B.give(id); assert.equal(o.B.looks(), Math.floor((i + 1) / 10)); assert.equal(o.got.at(-1), (i + 1) % 10 ? id : `${id}:${(i + 1) / 10}`); });
  const p = start(); ids.slice(0, 19).forEach(id => p.B.give(id)); p.B.wear(2); assert.equal(p.B.worn, 0); p.B.wear(1); assert.equal(p.B.worn, 1); p.B.wear(0); assert.equal(p.B.worn, 0); p.B.wear(-1); assert.equal(p.B.worn, 0);
});

test('сохранение: туда и обратно; испорченное не ломает игру', () => {
  const o = start(4, 'classic', { boss: 'serpent' }); o.B.LIST.slice(0, 12).forEach(b => o.B.give(b.id)); o.B.saw('splash'); o.B.wear(1); on(o, 'over', 'ball', 5);
  const p = start(4, 'classic', { boss: 'serpent' }), plain = x => JSON.parse(JSON.stringify(x)); p.B.load(plain(o.B.data()));
  for (const k of ['have', 'fresh', 'worn', 'shown', 'beaten', 'row', 'at']) assert.deepEqual(plain(p.B.data()[k]), plain(o.B.data()[k]), k);
  assert.ok(!p.B.fresh.has('splash') && p.B.fresh.has('tamer')); assert.equal(p.B.worn, 1);
  on(p, 'boss'); has(p, 'stubborn', 'поражения запомнились');
  for (const bad of [null, undefined, 5, 'x', [], {}, { have: 'splash', fresh: 7, beaten: {}, losses: [], worn: 3, row: -5, at: 'x' }, { have: ['splash', 'splash', 'constructor', '__proto__', 4], worn: 9, shown: 9, losses: { serpent: 'много' }, beaten: ['кит', 'serpent'] }]) {
    p.B.load(bad); assert.ok(p.B.have.length <= 1 && p.B.worn === 0 && p.B.shown === 0 && p.B.row >= 0 && p.B.fresh.size === 0, JSON.stringify(bad)); p.tick(1);
  }
});

test('у кого игра уже пройдена наполовину, заслуженное есть сразу — молча', () => {
  const o = start(); o.B.past({ level: 9, depth: 400, graphics: 'high' });
  assert.deepEqual([...o.B.have].sort(), ['high', 'splash', 'tamer', 'wreck']); assert.deepEqual(o.got, []); assert.equal(o.B.fresh.size, 4); assert.equal(o.B.data().beaten.length, 2);
  o.B.past({ level: 9, depth: 400, graphics: 'high' }); assert.equal(o.B.have.length, 4);
  const a = start(); a.B.past({ level: 41, depth: 1200 }); for (const id of ['seas', 'lap', 'km']) has(a, id);
  const n = start(); n.B.past({}); assert.deepEqual([...n.B.have], []);
});
