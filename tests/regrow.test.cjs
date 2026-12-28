'use strict';
// node --test tests/regrow.test.cjs — босс собирает тело заново в каждом акте, а голому сердцу хватает удара (escort.js, boss.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames, BOSSES } = require('./headless.cjs');

// Бой с боссом kind, первая свита уже на местах; мяч спрятан за полем зрения боя — внизу у стенки
function duel(kind, { level = 4, seed = 5, big = true } = {}) {
  const AK = game(seed, { water: true }), G = AK.G;
  G.big = big; AK.Boss.only = kind; AK.Events.only = 'none';
  G.newGame(seed, false, level, 'classic');
  G.plan = null; G.maybeDrop = () => {};
  const bs = G.boss, hide = () => { G.dry = 0; G.lives = 5; for (const b of G.balls) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1, idle: 0 }); };
  const run = (secs, each) => frames(G, secs, () => { hide(); return each && each(); });
  G.state = 'play';
  assert.ok(run(9, () => G.escort.list.length && G.escort.list.every(k => k.esc.here)), kind + ': свита собралась');
  return { AK, G, bs, e: G.escort, c: bs.core, run };
}
const solid = k => k.alive && !k.ghost;
// Удильщик не даёт сбить первый щит, пока не покажет все три приёма (hunt.js)
const shown = ({ bs, run }) => assert.ok(!bs.unshown?.() || run(50, () => !bs.unshown() && !bs.lure().kind), 'показал всё');
// Щит сбит, и оглушение прошло: сердце открыто
function open(d) {
  const { G, bs, c, e, run } = d;
  shown(d); e.seen = 9;
  while (e.shield.on) G.damageBrick(c, 1, c.x, c.y, 0, -500, 0.2, 0, 1, null);
  run(6, () => !bs.daze);
}

// Разбить тело босса, не трогая сердца; сталь не бьётся
const strip = ({ G, bs, c }) => { for (const k of bs.parts) if (k !== c && k.alive && k.kind !== 'steel') G.destroyBrick(k, 0, 0, 300); };
const flesh = bs => { const all = bs.parts.filter(k => k !== bs.core && k.kind !== 'steel'); return all.filter(k => k.alive).length / all.length; };

test('с новым актом босс собирает своё тело заново, и оно снова держится целиком', () => {
  for (const kind of BOSSES) for (const big of [true, false]) {
    const d = duel(kind, { big }), { AK, G, bs, c, e, run } = d;
    AK.Flow.skill = 0.5;
    if (kind === 'phoenix') continue; // тело к третьему акту он собирает сам, выходя из яйца (boss.test.cjs)
    for (const k of bs.parts.filter(q => q !== c && q.alive && q.kind !== 'steel').slice(0, Math.floor(bs.parts.length * 0.6))) if (k.alive) G.destroyBrick(k, 0, 0, 300);
    assert.ok(flesh(bs) < 0.55, `${kind}: тело поредело, ${flesh(bs)}`);
    open(d);
    if (bs.worth) bs.drop(bs.low); else c.hp = bs.coreHp = bs.least;
    assert.ok(run(4, () => e.act === 2), kind + ': второй акт');
    G.powerups.length = 0;
    run(3, () => { if (bs.lure?.()) bs.cool = 9; return false; }); // удильщик не бросается: в броске фонарь отстаёт от тела
    assert.ok(flesh(bs) > 0.93, `${kind} ${big}: вернулось ${flesh(bs)}`);
    assert.ok(bs.parts.every(k => !k.alive || !k.again || k.veil || !k.ghost || kind === 'galleon' || kind === 'nautilus'), kind + ': кирпичи встали на места');
    for (const k of bs.parts) if (k.alive && k !== c) assert.ok(Number.isFinite(k.x + k.y) && Math.hypot(k.x - c.x, k.y - c.y) < 420, `${kind}: кирпич у тела (${Math.round(k.x - c.x)}, ${Math.round(k.y - c.y)})`);
  }
});

test('новичку босс возвращается потоньше', () => {
  const left = skill => {
    const d = duel('gorgon'), { AK, G, bs, e, run } = d;
    AK.Flow.skill = skill;
    strip(d); run(0.2);
    G.damageBrick(d.c, 1, d.c.x, d.c.y, 0, -500, 0.2, 0, 1, null);
    assert.ok(run(4, () => e.act === 2)); run(3);
    return flesh(bs);
  };
  assert.ok(left(-1) < 0.6 && left(0.2) > 0.93);
});

test('тело разбито — щита нет, и голому сердцу хватает одного удара на акт, а в последнем он и кончает бой', () => {
  for (const kind of BOSSES) {
    const d = duel(kind), { G, bs, c, e, run } = d;
    let hits = 0;
    for (let act = 1; act <= 3 && !bs.dying; act++) {
      if (kind === 'phoenix' && act === 2) { assert.ok(run(20, () => { if (solid(c) && G.time % 0.3 < 0.02) G.damageBrick(c, 1, c.x, c.y, 0, -500, 0.2, 0, 1, null); return e.act === 3; }), 'феникс вылупился'); continue; }
      assert.ok(run(6, () => e.act === act && !e.leave && bs.parts.every(k => !k.alive || !k.again || !k.ghost || k.veil)), `${kind}: акт ${act}`);
      strip(d);
      assert.ok(run(0.3, () => e.bare), `${kind}: сердце открыто`);
      assert.ok(!e.shield.on && !bs.dying && run(3, () => bs.daze > 0), kind); // удильщик сперва доведёт начатое
      assert.ok(run(12, () => solid(c)), kind + ': до сердца можно достать');
      G.damageBrick(c, 1, c.x, c.y, 0, -500, 0.2, 0, 1, null); hits++;
      if (act < 3) assert.ok(c.alive && !bs.dying, `${kind}: акт ${act} — ещё не конец`);
      if (act === 3) assert.ok(run(1, () => bs.dying), `${kind}: ${hits} ударов, жизнь ${bs.frac()}`);
    }
    assert.ok(bs.dying, kind);
  }
});

test('огненный мяч не косит босса насквозь: один кирпич — один заряд, и отскок', () => {
  for (const kind of ['gorgon', 'galleon', 'sun', 'jelly']) {
    const { G, bs, c } = duel(kind), b = G.balls[0], n = bs.parts.filter(k => k.alive).length;
    const k = bs.parts.filter(q => solid(q) && q !== c && q.kind !== 'steel' && q.kind !== 'explosive' && !q.vital).sort((a, q) => q.y - a.y)[0];
    G.ignite(b, 3);
    Object.assign(b, { x: k.x, y: k.y + k.rad + b.r + 2, vx: 0, vy: -700, stuck: false });
    frames(G, 0.12);
    const gone = n - bs.parts.filter(q => q.alive).length;
    assert.ok(gone >= 1 && b.vy > -200, `${kind}: разбито ${gone}, мяч летит ${Math.round(b.vy)}`);
  }
});

test('за кирпичи, которыми босс оброс заново, очки дают, а бонусы из них не падают', () => {
  const d = duel('serpent'), { G, bs, c, e, run } = d;
  open(d); c.hp = bs.coreHp = bs.least;
  const lost = bs.parts.find(k => k !== c && solid(k) && k.kind === 'normal'); G.destroyBrick(lost, 0, 0, 300);
  assert.ok(run(4, () => e.act === 2)); assert.ok(run(4, () => solid(lost)));
  assert.ok(lost.again);
  const score = G.score; G.powerups.length = 0;
  for (let i = 0; i < 40; i++) { bs.api.revive(lost); lost.ghost = false; G.destroyBrick(lost, 0, 0, 300); }
  assert.ok(G.score > score);
  assert.equal(G.powerups.length, 0);
});
