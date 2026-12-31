'use strict';
// Прочность кирпичей и то, как видны повреждения (levelgen.js harden, shards.js crack и knock, hurt-draw.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, play, frames } = require('./headless.cjs');

const STONE = ['normal', 'strong', 'armor', 'regen', 'crystal', 'phase'];

test('на обычных уровнях камень держит на удар больше, а сталь, стекло и заряды — как были', () => {
  const AK = game(3), G = AK.G;
  let now = 0, was = 0, n = 0;
  for (let level = 1; level <= 40; level++) {
    G.newGame(3, false, level, 'classic');
    if (G.boss) { assert.ok(G.bricks.every(k => !k.plus), 'боссы настроены отдельно'); continue; }
    let own = 0, before = 0;
    for (const k of G.bricks.filter(q => !G.isFixed(q) && !q.gear?.k)) {
      if (STONE.includes(k.kind)) {
        assert.equal(k.plus, k.kind === 'regen' && k.hp + k.sap === 4 && !k.plus ? 0 : 1); assert.ok(k.hp >= 2, `${level}: ${k.kind} держит удар`);
      } else assert.equal(k.plus, 0, k.kind);
      assert.ok(k.hp + (k.armor ? 1 : 0) + (k.kind === 'regen' ? k.sap : 0) <= 4, `${level}: ${k.kind} не дольше четырёх ударов`);
      own += k.hp; before += k.hp - k.plus; n++;
    }
    assert.ok(own / before > 1.35, `${level}: крепче в ${(own / before).toFixed(2)}`);
    now += own; was += before;
  }
  assert.ok(now / was > 1.5 && now / was < 1.8, `в среднем крепче в ${(now / was).toFixed(2)}`);
  assert.ok(n > 1000);
});

test('добавка не меняет массу кирпича, и второй раз не добавляется', () => {
  const AK = game(3), G = AK.G;
  const [s] = AK.LevelGen.harden(AK.LevelGen.harden([{ kind: 'normal', hp: 1 }]));
  assert.deepEqual({ ...s }, { kind: 'normal', hp: 2, plus: 1 });
  G.newGame(3, false, 2, 'classic');
  // обычный — 0.8 на единицу площади, прочный — 0.8 + 0.5 за каждый удар, как и до добавки
  for (const k of G.bricks.filter(q => q.kind === 'normal' || q.kind === 'strong')) {
    const want = k.kind === 'normal' ? 0.8 : 0.8 + 0.5 * (k.hp - 1);
    assert.ok(Math.abs(k.mass / Math.abs(AK.P.signedArea(k.local)) - want) < 1e-6, k.kind + ': тяжесть — как у прежнего');
  }
});

test('от первого удара обычный кирпич раскалывается и теряет кусок, от второго рассыпается остальное', () => {
  const { AK, G } = play(2);
  const k = G.bricks.find(q => q.alive && q.kind === 'normal' && !q.gem && !q.food && !q.armor);
  G.debris = [];
  G.damageBrick(k, 1, k.x + 4, k.y + 14, 0, -500, 500, 0, 1, null);
  assert.ok(k.alive && k.hp === 1 && AK.Shards.broken(k));
  assert.equal(G.debris.length, 1, 'вылетел один кусок');
  const all = k.frac.pieces.length, piece = G.debris[0].piece;
  assert.ok(k.frac.gone, 'и его в кирпиче больше нет');
  assert.ok(Math.hypot(piece.x - 4, piece.y - 14) < 24, 'кусок — от места удара');
  assert.ok(k.cracks.length > 0.7 * k.frac.cuts.length, 'трещины по всему кирпичу');
  G.damageBrick(k, 1, k.x, k.y + 14, 0, -500, 500, 0, 1, null);
  assert.ok(!k.alive);
  assert.equal(G.debris.length, all, 'осталось ровно столько кусков, сколько было, без повтора');
  const area = G.debris.reduce((s, d) => s + d.piece.area, 0), whole = k.frac.pieces.reduce((s, q) => s + q.area, 0);
  assert.ok(Math.abs(area - whole) < 1e-6);
});

test('у прочного сначала трещины, раскол — только перед последним ударом; починенный снова целый', () => {
  const { AK, G } = play(7);
  const k = G.bricks.find(q => q.alive && q.kind === 'strong' && q.hp === 3 && !q.gem && !q.food);
  G.debris = [];
  G.damageBrick(k, 1, k.x, k.y + 14, 0, -500, 500, 0, 1, null);
  assert.ok(k.cracks.length > 0 && !AK.Shards.broken(k) && !k.frac.gone && !G.debris.length);
  const [first] = k.cracks;
  assert.ok(first.hit && first.hit !== 1 && Math.abs(first.hit.x) < 6 && first.hit.y < 14, 'вмятина — там, куда попал мяч');
  G.damageBrick(k, 1, k.x, k.y + 14, 0, -500, 500, 0, 1, null);
  assert.ok(AK.Shards.broken(k) && k.frac.gone && G.debris.length === 1);
  k.hp = k.maxHp; k.cracks.length = 0; // как healBrick
  assert.ok(!AK.Shards.broken(k));
});

test('сталь не трескается и не меняется, сколько по ней ни бей', () => {
  const { AK, G } = play(29);
  const k = G.bricks.find(q => q.kind === 'steel');
  assert.ok(k, 'на 29-м уровне есть сталь');
  for (let i = 0; i < 30; i++) G.damageBrick(k, 1, k.x, k.y + 14, 0, -700, 700, 0, 1, null);
  assert.ok(k.alive && !k.cracks.length && !k.frac && !AK.Shards.broken(k));
});

test('из-под броневой накладки кусок не вылетает', () => {
  const AK = game(5), { P, Shards } = AK;
  const make = armor => { const local = P.rect(66, 27); return { kind: 'armor', local, inset: P.inset(local, 4.5), bevel: 4.5, maxHp: 2, hp: 1, cracks: [], armor }; };
  for (let i = 0; i < 12; i++) {
    const k = make([1, 0, 0, 0]), q = Shards.knock(k, -30 + i * 5, -13);
    if (q) assert.ok(!q.v.some(p => p.t === 0));
  }
});
