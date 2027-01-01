'use strict';
// node --test tests/pals-boss.test.cjs — how the fish help in a boss fight (js/pals.js), in a headless game with water:
// a golden fish leaps at its belly, shoots shots down and sends saved balls at the heart — but never finishes it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { frames, play, fight, park, sum, BOSSES } = require('./headless.cjs');

test('bosses carry gold: a few bricks, never the heart or an eye', () => {
  for (const kind of BOSSES) {
    const { G } = fight(kind);
    const gold = G.bricks.filter(k => k.food);
    assert.ok(gold.length >= 3 && gold.length <= 4, `${kind}: ${gold.length}`);
    assert.ok(gold.every(k => k.boss && k.boss !== 'core' && k.boss !== 'lamp'));
  }
});

test('when a boss dives, a golden fish leaps and hits it from below: bricks fly off, the boss goes up, the heart is safe', () => {
  for (const kind of BOSSES) {
    const { G } = fight(kind, 7), bs = G.boss;
    let hits = 0, up = false, hp = null, n = 0;
    frames(G, 24, () => {
      park(G); G.paddle.stun = G.paddle.stone = 0;
      if (!hits && sum(G, 'leaps')) hits = 1; // before the next line: it would order a new dive in the very frame of the blow
      if (!hits) { for (const f of G.fishes) f.left = 9; bs.diveIn = Math.min(bs.diveIn, 0.5); }
      if (G.fishes.some(f => f.air) && hp === null) { hp = bs.core.hp; n = G.bricks.filter(k => k.alive).length; }
      if (hits && bs.dive < 0.05) up = true;
      return up;
    });
    assert.ok(hits, `${kind}: it lands the blow`);
    assert.ok(up && !bs.diving, 'the dive is broken off');
    assert.ok(bs.core.hp >= hp - 1, 'the heart only feels the wound of the body');
    assert.ok(G.bricks.filter(k => k.alive).length <= n);
  }
});

test('the fish cannot win the fight: with nobody else hitting, the boss survives', () => {
  for (const kind of BOSSES) {
    const { G } = fight(kind, 9);
    const hp = G.boss.core.hp;
    frames(G, 40, () => {
      G.dry = 0; G.lives = 5;
      for (const b of G.balls) b.stuck = true; // out of the way: some bosses fly far enough to run into a parked ball
      for (const f of G.fishes) { f.left = 9; f.power = 'laser'; }
      if (G.boss.diveIn > 1) G.boss.diveIn = 1;
    });
    assert.ok(G.state === 'play' && G.boss && !G.boss.dying && G.boss.core.alive, `${kind}: still there`);
    assert.ok(G.boss.core.hp >= 1 && G.boss.core.hp <= hp);
  }
});

test('a golden fish shoots a boss shot down before it hits the paddle', () => {
  let saved = 0, stunned = 0;
  for (const gold of [true, false]) for (let i = 0; i < 6; i++) {
    const { G } = fight('manta', 20 + i);
    G.boss.update = () => {}; // it does not shoot by itself
    G.input.x = 360; frames(G, 1, () => { park(G); });
    if (gold) for (const f of G.fishes) { f.left = 9; f.jetCd = 0; }
    const s = { x: 300 + i * 20, y: 420, vx: 0, vy: 300, kind: 'bolt', col: [1, 1, 1], r: 7, t: 0, home: 0, g: 0 };
    G.shots = [s];
    let stun = false;
    frames(G, 3, () => { park(G); stun ||= G.paddle.stun > 0; });
    if (gold) saved += !stun; else stunned += stun;
  }
  assert.equal(stunned, 6, 'without gold every shot hits');
  assert.ok(saved >= 5, `with gold ${saved} of 6 are shot down`);
});

test('Gorgon: the fish puts out a glowing eye and wets the stone off the paddle', () => {
  const { G } = fight('gorgon', 3), bs = G.boss;
  frames(G, 1, () => { park(G); });
  let lit = false, out = null;
  frames(G, 30, () => {
    park(G); G.paddle.stone = 0;
    bs.diveIn = 9;
    for (const f of G.fishes) f.left = 9;
    lit ||= !!bs.gaze();
    out ||= bs.lamps.find(k => k.out > 0);
    return out;
  });
  assert.ok(lit && out, 'an eye goes dark');
  assert.ok(!bs.charging && !(bs.gazeT > 0), 'and the gaze is broken off');
  for (const f of G.fishes) { f.jetCd = 0; f.job = null; f.air = null; }
  G.jets = [];
  G.paddle.stone = 5;
  const t0 = G.time;
  assert.ok(frames(G, 4, () => { park(G); bs.cool = 9; for (const f of G.fishes) f.left = 9; return G.paddle.stone <= 0; }), 'the paddle is free');
  assert.ok(G.time - t0 < 2, `soon: ${(G.time - t0).toFixed(1)} s`);
});

test('a ball saved in a boss fight flies at the heart', () => {
  const { AK, G } = fight('manta', 4);
  for (const x of [120, 360, 600]) {
    const c = G.boss.core, a = AK.Pals.aim(G, x, 910);
    const want = Math.max(-Math.PI / 2 - 1, Math.min(-Math.PI / 2 + 1, Math.atan2(c.y - 910, c.x - x)));
    assert.ok(Math.abs(a - want) < 0.35, `from ${x}: ${a.toFixed(2)} for ${want.toFixed(2)}`);
  }
  const { AK: B, G: g } = play(2);
  assert.equal(B.Pals.aim(g, 360, 910), null, 'on a usual level — as before');
});
