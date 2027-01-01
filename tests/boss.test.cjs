'use strict';
// node --test tests/boss.test.cjs — bosses in a headless game (demo player, no audio, UI or water): assembly,
// bricks kept on the skeleton, flight and dives, damage from the ball, defeat.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames: run, BOSSES } = require('./headless.cjs');
const W = 720, WALL = 16, T = 72, PADDLE_Y = 900;
const TOUGH = 48;                      // bosses here are at their toughest

function bossLevel(kind, level = 4, seed = 7) {
  const AK = game(level), G = AK.G;
  AK.Boss.only = kind;
  G.newGame(seed, true, level);
  assert.equal(G.boss?.kind, kind, `level ${level} is a boss level`);
  return { AK, G, bs: G.boss, frames: (secs, each) => run(G, secs, each) };
}

// Every brick of the boss stands where the skeleton put it, and its collision polygon is right there too
function onSkeleton(AK, bs, where) {
  const buf = new Float32Array(64);
  for (const k of bs.parts) {
    if (!k.alive || k.ghost) continue;
    assert.ok(Number.isFinite(k.x + k.y + k.ang), `${where}: ${k.boss} brick pose is finite`);
    assert.ok(Math.abs(k.x - k.tx) < 1e-6 && Math.abs(k.y - k.ty) < 1e-6,
      `${where}: ${k.boss} brick at (${k.x.toFixed(1)}, ${k.y.toFixed(1)}), skeleton wants (${k.tx.toFixed(1)}, ${k.ty.toFixed(1)})`);
    const v = AK.P.transform(k.local, k.x, k.y, k.ang, buf.subarray(0, k.local.length));
    for (let i = 0; i < v.length; i++) assert.ok(Math.abs(v[i] - k.world[i]) < 1e-3, `${where}: ${k.boss} collision polygon follows the brick`);
  }
}

const hpOf = bs => bs.parts.reduce((s, k) => s + (k.alive && k.kind !== 'steel' ? Math.max(0, k.hp) : 0), 0);

test('every boss assembles from its bricks in the field', () => {
  for (const level of [4, TOUGH]) for (const kind of BOSSES) {
    const { AK, G, bs, frames } = bossLevel(kind, level);
    frames(3);
    const where = `L${level} ${bs.name}`;
    assert.ok(bs.born, where + ' is assembled');
    assert.ok(bs.core.alive, where + ' heart is alive');
    const alive = bs.parts.filter(k => k.alive);
    assert.ok(alive.every(k => !k.ghost), where + ': every brick has landed');
    onSkeleton(AK, bs, where);
    const xs = alive.map(k => k.x), ys = alive.map(k => k.y);
    const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    assert.ok(size > 100, `${where}: bricks spread over ${size.toFixed(0)} px, not piled up`);
    for (const k of alive) {
      assert.ok(k.x > WALL && k.x < W - WALL && k.y > T && k.y < PADDLE_Y, `${where}: ${k.boss} brick inside the field`);
    }
    assert.equal(G.bricks, bs.parts, where + ': the level is the boss');
  }
});

test('bosses keep their shape while they fly around and dive at the paddle', () => {
  for (const kind of BOSSES) {
    const { AK, bs, frames } = bossLevel(kind), level = 4;
    frames(3);
    const where = `L${level} ${bs.name}`;
    const x0 = bs.core.x, y0 = bs.core.y;
    let moved = 0, dived = false, low = y0;
    frames(20, () => {
      if (bs.dying) return true;
      onSkeleton(AK, bs, where);
      moved = Math.max(moved, Math.hypot(bs.core.x - x0, bs.core.y - y0));
      if (bs.diving) dived = true;
      low = Math.max(low, bs.core.y);
      return dived && low - y0 > 80 && moved > 80;
    });
    assert.ok(moved > 80, `${where} flies around: moved ${moved.toFixed(0)} px`);
    assert.ok(dived, where + ' dives');
    assert.ok(low - y0 > 80, `${where} comes down in a dive: ${(low - y0).toFixed(0)} px`);
  }
});

test('the ball damages a boss', () => {
  for (const kind of BOSSES) {
    const { G, bs, frames } = bossLevel(kind), level = 4;
    frames(3);
    const where = `L${level} ${bs.name}`;
    const hp0 = hpOf(bs);
    // from below at the heart and around it: whatever is hit first takes the damage
    let hit = false;
    for (const dx of [0, -40, 40, -80, 80]) {
      const b = G.balls[0];
      b.stuck = false; G.state = 'play';
      b.x = bs.core.x + dx; b.y = Math.min(bs.core.y + 110, PADDLE_Y - 80); b.vx = 0; b.vy = -650;
      if (frames(0.6, () => hpOf(bs) < hp0)) { hit = true; break; }
    }
    assert.ok(hit, `${where} loses health when the ball hits it`);
  }
});

test('a boss falls apart when its heart is destroyed and the level is cleared', () => {
  for (const kind of BOSSES) {
    const { G, bs, frames } = bossLevel(kind), level = 4;
    frames(3);
    const where = `L${level} ${bs.name}`;
    bs.api.destroy(bs.core, true);
    assert.ok(frames(10, () => G.state === 'clear'), where + ': level cleared');
    assert.ok(bs.dying, where + ' is defeated');
    assert.ok(bs.parts.every(k => !k.alive || k.kind === 'steel'), where + ': every brick is gone');
  }
});

test('every seed has its own order of bosses, and the lap holds each of them once', () => {
  const AK = game(1), firsts = new Set(), seen = new Set();
  assert.deepEqual(Object.keys(AK.Boss.KINDS).sort(), [...BOSSES].sort());
  for (let seed = 1; seed <= 40; seed++) {
    const o = AK.Boss.order(seed);
    assert.deepEqual([...o].sort(), [...BOSSES].sort(), 'nobody is missing');
    assert.deepEqual([...AK.Boss.order(seed)], [...o], 'the same seed, the same order');
    firsts.add(o[0]); seen.add(o.join());
    const names = BOSSES.map((_, i) => AK.LevelGen.generate(4 * (i + 1), seed, null).boss.kind);
    assert.deepEqual(names, [...o], 'levels follow it');
  }
  assert.ok(firsts.size >= 3 && seen.size > 30);
});

// A boss in play with the ball parked aside; hold(b) keeps it there
function duel(kind, level = 4, seed = 7) {
  const it = bossLevel(kind, level, seed), { G } = it;
  it.frames(3.2);
  G.state = 'play';
  it.ball = G.balls[0]; it.ball.stuck = false;
  it.park = () => { G.dry = 0; for (const b of G.balls) if (!b.grip) { b.x = 40; b.y = 560; b.vx = 0; b.vy = -1; } };
  it.shoot = (x, y, tx, ty, v = 600) => { const b = it.ball, d = Math.hypot(tx - x, ty - y); Object.assign(b, { x, y, vx: (tx - x) / d * v, vy: (ty - y) / d * v, w: 0 }); };
  return it;
}

test('a fire ball bounces off the heart: it takes two at most, not the whole boss in one pass', () => {
  for (const kind of BOSSES) {
    const { G, bs, frames, ball } = duel(kind);
    const c = bs.core, hp = c.hp;
    for (const k of bs.parts) if (k !== c && k.kind !== 'steel') { if (bs.worth) k.ghost = k.veil = true; else { k.alive = false; k.paid = true; } } // nothing around to throw the ball back
    G.pw.fire = 5;
    c.ghost = false;
    Object.assign(ball, { x: c.x, y: c.y + c.rad + 14, vx: 0, vy: -700 });
    frames(0.15);
    if (c.ghost || c.hp === hp) continue; // it dodged or hid
    assert.ok(hp - c.hp <= 2 && c.alive, `${bs.name}: ${hp} → ${c.hp}`);
  }
});

test('the nautilus hides after a hit and comes out again', () => {
  const { bs, frames, park } = duel('nautilus');
  bs.core.hp--;
  assert.ok(frames(2, () => { park(); return bs.core.ghost; }), 'the heart is out of reach');
  assert.ok(frames(9, () => { park(); return !bs.core.ghost; }), 'and is back');
});

test('the galleon turns into a ghost: planks let the ball through, the heart does not', () => {
  const { bs, frames, park } = duel('galleon');
  const solid = () => bs.parts.filter(k => k.alive && !k.ghost).length;
  const n = solid();
  assert.ok(frames(10, () => { park(); return solid() === 1; }), 'only the heart is left');
  assert.ok(!bs.core.ghost);
  assert.ok(frames(10, () => { park(); return solid() === n; }), 'the ship is back, whole');
});

test('the colossus catches the ball and throws it down, past its own hand', () => {
  let grabs = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const { bs, frames, ball, shoot } = duel('colossus', 4, seed);
    let held = 0, thrown = null;
    frames(16, () => {
      bs.cool = 9; bs.diveIn = 9;
      if (ball.grip) held++;
      else if (held) { thrown = { vy: ball.vy, sp: Math.hypot(ball.vx, ball.vy) }; return true; }
      else if (ball.y > bs.hands[seed % 2].y + 220 || ball.vy > 0) { const h = bs.hands[seed % 2]; shoot(h.x, h.y + 190, h.x, h.y); }
      return false;
    });
    if (!thrown) continue;
    grabs++;
    assert.ok(held > 15 && held < 240, `held for ${held} frames`);
    assert.ok(thrown.vy > 0 && thrown.sp > 200, 'thrown at the paddle');
  }
  assert.ok(grabs >= 2, `caught in ${grabs} of 4 fights`);
});

test('the phoenix leaves an egg: break it and the fight is won, miss it and the bird is back — once', () => {
  for (const save of [true, false]) {
    const { G, bs, frames, ball, park } = duel('phoenix');
    const c = bs.core, kill = () => { c.hp = 1; for (const k of bs.parts) if (k !== c) k.ghost = true; Object.assign(ball, { x: c.x, y: c.y + c.rad + 12, vx: 0, vy: -600 }); };
    kill();
    assert.ok(frames(1, () => bs.state().egg), 'an egg');
    assert.ok(!bs.dying && c.alive);
    if (save) {
      assert.ok(frames(9, () => { if (ball.vy > 0 || ball.y < c.y) Object.assign(ball, { x: c.x, y: c.y + c.rad + 40, vx: 0, vy: -600 }); return bs.dying; }), 'the egg breaks');
      assert.ok(frames(10, () => G.state === 'clear'));
      continue;
    }
    assert.ok(frames(12, () => { park(); return bs.state().reborn; }), 'it hatches');
    frames(2, () => { park(); });
    const alive = bs.parts.filter(k => k.alive && !k.ghost);
    assert.equal(alive.length, bs.parts.length, 'every feather is back');
    assert.ok(c.hp >= 1 && c.hp < c.maxHp, 'the heart is only half as strong');
    kill();
    assert.ok(frames(2, () => bs.dying), 'the second time is the last');
  }
});

test('the sun takes aim, then burns where it aimed: step aside and nothing happens', () => {
  for (const stay of [true, false]) {
    const { G, bs, frames, park } = duel('sun');
    G.demo = false;
    bs.diveIn = 99; bs.cool = 0;
    G.input.x = 360;
    let stun = false, lit = false;
    frames(9, () => {
      park(); bs.diveIn = 99;
      lit ||= bs.beam() > 0.6;
      G.input.x = !stay && (bs.hush || lit) ? (bs.core.x > 360 ? 90 : 630) : 360;
      stun ||= G.paddle.stun > 0;
      return stun || (lit && bs.beam() < 0.1);
    });
    assert.ok(lit, 'it shines');
    assert.equal(stun, stay, stay ? 'the beam stuns' : 'dodged');
  }
});

test('the angler darkens the field and gives the light back when beaten', () => {
  const { bs, frames, park } = duel('angler');
  frames(2, park);
  assert.ok(bs.dark > 0.3, `dark ${bs.dark.toFixed(2)}`);
  bs.api.destroy(bs.core, true);
  frames(2.5);
  assert.ok(bs.dark < 0.2, `then ${bs.dark.toFixed(2)}`);
});

test('wounds: a boss that lost its body loses a quarter of its heart, and the last blow is always to the heart itself', () => {
  for (const kind of BOSSES) {
    const { bs, frames, park } = duel(kind);
    if (bs.worth) continue; // the manta and the Gorgon have one life for the whole body
    const c = bs.core, full = c.hp;
    for (const k of bs.parts) if (k !== c && k.kind !== 'steel') k.alive = false;
    frames(3, park);
    assert.ok(c.alive && !bs.dying, bs.name + ' still lives');
    assert.ok(c.hp < full && c.hp >= Math.floor(full * 0.7), `${bs.name}: ${full} → ${c.hp}`);
    c.hp = 1; bs.coreHp = 1;
    frames(1, park);
    assert.equal(c.hp, 1);
  }
});

// A boss with two units of life left and nothing around the heart; the ball is kept away for `wait` seconds
function weak(kind, seed, wait) {
  const d = duel(kind, 4, seed), { G, bs, frames, ball } = d, c = bs.core;
  for (const k of bs.parts) if (k !== c && k.kind !== 'steel' && !k.vital && bs.spare(k, 99)) k.alive = false;
  G.maybeDrop = () => {};
  const away = () => { bs.cool = 9; G.dry = 0; Object.assign(ball, { x: 40, y: 560, vx: 0, vy: -1 }); };
  frames(0.5, away); // the wounds of the body reach the heart
  if (!bs.worth) c.hp = bs.coreHp = 2;
  frames(wait, away);
  return d;
}

test('the finish is up to the player: at first no help at all, the ball flies where it was sent', () => {
  for (const kind of BOSSES) {
    const { G, bs, frames, ball } = weak(kind, 3, 5);
    if (bs.dying) continue;
    assert.ok(bs.faint > 0.6 && bs.help < 0.02, `${kind}: the heart is marked (${bs.faint.toFixed(2)}), no help (${bs.help.toFixed(2)})`);
    Object.assign(ball, { x: 360, y: 700, vx: -150, vy: -450 });
    const a0 = Math.atan2(-450, -150);
    for (const k of bs.parts) k.ghost = true;
    frames(0.3);
    assert.ok(Math.abs(Math.atan2(ball.vy, ball.vx) - a0) < 0.12, kind + ': no steering in flight');
  }
});

test('but there is no endless chase: miss the heart long enough, and the ball bends to it', () => {
  for (const kind of BOSSES) {
    let quick = 0;
    for (let i = 0; i < 4; i++) {
      const { G, bs, frames, ball } = weak(kind, 3 + i, 22), c = bs.core;
      const hp = c.hp;
      assert.ok(bs.dying || bs.help > 0.8, `${kind}: help ${bs.help.toFixed(2)}`);
      // off the paddle, at an angle that would miss
      Object.assign(ball, { x: G.paddle.x, y: G.paddle.y - 60, vx: (i % 2 ? 1 : -1) * 260, vy: -420 });
      if (bs.dying || frames(9, () => bs.dying || c.hp < hp || bs.state?.().egg)) quick++;
    }
    assert.ok(quick >= 3, `${kind}: ${quick} of 4 hit in nine seconds`);
  }
});

test('the last blow to any boss is always in slow motion, even right after another one', () => {
  for (const kind of BOSSES) {
    const { G, bs, frames, park } = duel(kind);
    frames(1, park);
    G.slo.rest = 40;
    assert.equal(G.pace, 1);
    bs.void = false; bs.cheat = null; // the phoenix: straight to the end
    bs.api.destroy(bs.core, true);
    let low = 0, at = 0;
    frames(3, () => { if (G.pace < 0.2) low += 1 / 60; at = G.pace; });
    assert.ok(bs.dying && low > 0.9 && low < 2.2, `${kind}: ${low.toFixed(2)} s`);
    assert.equal(at, 1, kind + ': then the usual pace');
  }
});
