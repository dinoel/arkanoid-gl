'use strict';
// node --test tests/mine.test.cjs — the mine (mine.js) in a headless game: pieces of brickwork from the room
// library, the slow endless descent, a brick on the paddle costs a life, the fish eat bricks that slip into the
// water, nothing unbreakable on board, pause while serving.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, frames: run } = require('./headless.cjs');
const T = 72;

function mine(seed = 4242, demo = true, opts) {
  const AK = game(seed, opts), G = AK.G;
  G.newGame(seed, demo, 1, 'mine');
  return { AK, G, frames: (secs, each) => run(G, secs, each) };
}
const bottom = k => (k.circle ? k.y + k.circle : Math.max(...Array.from(k.world).filter((_, i) => i % 2)));

test('rooms come and go with depth; a piece is the same for the same seed and depth', () => {
  const { AK } = mine();
  const LG = AK.LevelGen;
  for (const name of LG.rooms) {
    const best = Math.max(...[0, 50, 100, 200, 300, 400, 600, 800].map(d => LG.roomWeight(name, d)));
    assert.ok(best > 0, `${name} turns up at some depth`);
  }
  assert.ok(LG.roomWeight('Plating', 0) > LG.roomWeight('Plating', 400), 'plain plating thins out with depth');
  assert.equal(LG.roomWeight('Conveyor', 0), 0, 'conveyors only deep down');
  assert.ok(LG.roomWeight('Conveyor', 600) > 0, 'conveyors deep down');

  const key = c => JSON.stringify(c.bricks.map(s => [s.x, s.y, s.kind, s.hp]));
  for (const [idx, depth] of [[0, 0], [5, 40], [20, 180], [60, 500]]) {
    const a = LG.chunk(idx, depth, 77, null), b = LG.chunk(idx, depth, 77, null);
    assert.equal(key(a), key(b), `piece ${idx} at ${depth} m is reproducible`);
    assert.ok(a.bricks.length > 0, `piece ${idx} (${a.name}) has bricks`);
    for (const s of a.bricks) assert.ok(s.y >= a.y0 - 1e-6 && s.y <= a.y1 + 1e-6, `${a.name}: bricks inside the reported span`);
  }
  assert.equal(LG.chunk(0, 0, 77, null).name, 'Plating', 'the first piece is always plain plating');
  assert.notEqual(key(LG.chunk(9, 120, 77, null)), key(LG.chunk(9, 120, 78, null)), 'another seed, another mine');
});

test('pieces are laid above each other without touching, the first ones fill the screen', () => {
  const { AK, G } = mine();
  const m = G.mine;
  assert.ok(m.idx >= 2, `${m.idx} pieces laid at the start`);
  assert.ok(m.top + m.scroll <= T, 'brickwork reaches up behind the top wall');
  const P = AK.P, still = G.bricks.filter(k => k.alive && !k.motion);
  for (let i = 0; i < still.length; i++) for (let j = i + 1; j < still.length; j++) {
    const a = still[i], b = still[j];
    if (a.chunk === b.chunk || Math.abs(a.y - b.y) > a.rad + b.rad) continue;
    assert.ok(!P.overlap(a.world, b.world, 0), `pieces ${a.chunk} and ${b.chunk} do not overlap`);
  }
});

test('the brickwork stands still while the ball waits on the paddle', () => {
  const { G, frames } = mine(5, false);
  frames(5);
  assert.equal(G.state, 'serve');
  assert.equal(G.mine.scroll, 0, 'no descent before the serve');
});

test('the demo player digs down: the brickwork moves, new pieces arrive, the mine never ends', () => {
  const { G, frames } = mine();
  let cleared = false;
  const m = G.mine, laid = m.idx;
  frames(90, () => { if (G.state === 'clear') cleared = true; });
  assert.ok(!cleared, 'no "level cleared" in the mine');
  assert.ok(m.depth > 15, `dug down ${m.depth.toFixed(0)} m in 90 s`);
  assert.ok(m.idx > laid, `${m.idx - laid} new pieces laid`);
  assert.ok(m.v > 4 && m.v <= 20, `descent sped up to ${m.v.toFixed(1)} px/s`);
  assert.ok(G.level >= 1 && G.level <= 6, 'ball speed grows only a little with depth');
  assert.ok(G.bricks.length < 500, `${G.bricks.length} bricks kept: broken ones are dropped`);
  for (const k of G.bricks) {
    if (!k.alive || k.motion) continue;
    assert.ok(Math.abs(k.y - (k.by + m.scroll)) < 1e-6, 'a brick sits where the descent has taken it');
  }
  assert.ok(G.balls.length <= 5, 'multiball is capped in the mine');
});

// Moves the brickwork so that the lowest breakable brick within the x range [x0, x1] has its bottom at y
function lower(G, y, x0 = 0, x1 = 720) {
  const ks = G.bricks.filter(k => k.alive && k.x >= x0 && k.x <= x1);
  G.mine.scroll += y - Math.max(...ks.map(bottom));
}
// Keeps the paddle at x: in serve it follows the input
function park(G, x, frames) { G.input.x = x; frames(1); }

test('the brickwork comes down slowly, and only a little faster with time; slower still where bricks are small', () => {
  for (const [big, k] of [[true, 1], [false, 0.65]]) {
    const { G, frames } = mine();
    G.big = big;
    frames(30);
    const m = G.mine;
    assert.ok(m.v > 6 * k && m.v < 7 * k, `${m.v.toFixed(1)} px/s after half a minute`);
    m.playT = 3600;
    frames(1 / 60);
    assert.ok(m.v > 15 * k && m.v <= 20 * k, 'never faster than 20 px/s');
  }
});

test('the ship hurries over an empty field and brakes when its plates hang low over the water', () => {
  const { G, frames } = mine(5, false), m = G.mine;
  const at = y => {
    lower(G, y); G.lives = 3; G.state = 'play'; G.pw.slow = 0; Object.assign(G.balls[0], { stuck: false, x: 20, y: 880, vx: 0, vy: 1 });
    frames(1 / 60); frames(1 / 60); return m.vNow / m.v;
  };
  const far = at(250), near = at(500), low = at(700), last = at(790);
  assert.ok(far > 4, `an empty field: ${far.toFixed(1)}`); assert.ok(Math.abs(near - 1) < 0.02, `as usual: ${near.toFixed(2)}`);
  assert.ok(low < 0.7 && last < 0.25 && last > 0.1, `low over the water: ${low.toFixed(2)}, ${last.toFixed(2)}`);
});

test('a brick that lands on the paddle costs a life; the bricks around it crumble', () => {
  const { AK, G, frames } = mine(11, false);
  park(G, 360, frames);
  const m = G.mine, p = G.paddle, lives = G.lives;
  lower(G, p.y - p.r + 3, p.x - p.hw, p.x + p.hw); // a brick right above the paddle, already on it
  frames(1 / 60);
  assert.equal(m.hits, 1, 'one hit');
  assert.equal(G.lives, lives - 1, 'it costs a life');
  assert.equal(G.state, 'serve', 'the ball is back on the paddle');
  for (const k of G.bricks) if (k.alive) assert.ok(bottom(k) <= p.y - p.r - AK.Mine.CLEAR + 1, 'nothing is left near the paddle');
});

test('a brick that slips past the paddle into the water is eaten by the fish', () => {
  const { AK, G, frames } = mine(12, false, { water: true });
  park(G, 60, frames); // the paddle far left, and nothing above it
  for (const k of G.bricks) if (k.x < 320) k.alive = false;
  const m = G.mine, lives = G.lives, score = G.score, ate = G.fishes.reduce((a, f) => a + (f.ate || 0), 0);
  lower(G, AK.Water.shoreAt(560) + 12, 480, 680); // bricks on the right are under the surface now
  frames(1 / 60);
  assert.ok(m.eaten > 0, `${m.eaten} bricks went into the water`);
  assert.equal(G.lives, lives, 'no life lost');
  assert.equal(G.score, score, 'no points');
  assert.equal(m.hits, 0, 'the paddle was not hit');
  const bits = G.food.filter(c => c.bit);
  assert.ok(bits.length >= 2, `${bits.length} pieces in the water`);
  assert.ok(frames(12, () => G.fishes.reduce((a, f) => a + (f.ate || 0), 0) > ate), 'the fish eat them');
  assert.ok(G.fishes.every(f => !f.left), 'pieces of brick do not turn a fish gold');
});

test('nothing on a ship is unbreakable: neither the plates of any room at any depth nor the boss in the bridge', () => {
  const { AK, G } = mine(12, false);
  const LG = AK.LevelGen, seen = new Set(), solid = [];
  for (const big of [false, true]) {
    if (big) LG.size(1.35, 11);
    for (let i = 1; i <= 520; i++) {
      const c = LG.chunk(i, (i * 7) % 620, 1000 + i, null);
      seen.add(c.name);
      for (const s of c.bricks) if (G.isFixed(s) || !(s.hp >= 1 && s.hp <= 3)) solid.push(`${c.name}: ${s.kind} ${s.hp}`);
    }
  }
  LG.size(1, 8);
  assert.deepEqual(solid, []);
  assert.equal(seen.size, LG.rooms.length, 'every room was looked at');
});

test('the last hit ends the run and keeps the depth as the record', () => {
  const { AK, G, frames } = mine(13, false);
  let over = null;
  AK.UI.gameOver = (score, level, record) => { over = { depth: Math.floor(G.mine.depth), record }; };
  park(G, 360, frames);
  G.lives = 1;
  G.mine.scroll += 400; // some depth
  const m = G.mine, p = G.paddle;
  lower(G, p.y - p.r + 3, p.x - p.hw, p.x + p.hw);
  frames(1 / 60);
  assert.equal(G.state, 'over', 'the run ends at once');
  assert.equal(G.lives, 0);
  const at = m.scroll, left = G.bricks.filter(k => k.alive).length;
  frames(1.5);
  assert.ok(over, 'game over');
  assert.ok(over.depth > 0 && over.record, `new record ${over.depth} m`);
  assert.equal(m.best, over.depth, 'the record is the depth of the run');
  frames(3);
  assert.equal(G.lives, 0, 'nothing more is lost behind the overlay');
  assert.equal(m.best, over.depth, 'and no record is set');
  assert.equal(m.scroll, at, 'the ship stands where it ended');
  assert.equal(G.bricks.filter(k => k.alive).length, left);
});

test('in the mine the water seeps away instead of only rising', () => {
  const { AK, G, frames } = mine(14, false, { water: true });
  const Wt = AK.Water;
  Wt.add(120); // flood it
  const lv = Wt.levelT;
  frames(10);
  assert.ok(Wt.levelT > lv + 5, `water target went down from ${lv.toFixed(0)} to ${Wt.levelT.toFixed(0)}`);
});

// Brings the ship down to its bridge quickly (pieces keep being laid on the way)
// (meanwhile it is the demo: plates dropped onto the paddle by the jumps cost no lives)
function toBridge(AK, G, frames) {
  const m = G.mine, demo = G.demo;
  G.demo = true;
  while (m.phase === 'ship') {
    const step = Math.max(5, Math.min(200, (AK.Mine.toBridge(G) - 2) * AK.Mine.MPX));
    if (step === 5) G.demo = demo; // the boss has to see a real player: in the demo it comes without guards
    m.scroll += step; frames(1 / 60);
  }
  G.demo = demo;
}

test('a ship is finite: plates stop below the bridge, and when the bridge comes into view the ship halts and a boss flies out', () => {
  const { AK, G, frames } = mine(21, false);
  const m = G.mine;
  assert.equal(AK.Mine.toBridge(G), Math.ceil((G.T + 10 - m.hullTop) / AK.Mine.MPX), 'the HUD counts down the metres to the bridge');
  G.input.fire = true;
  toBridge(AK, G, frames);
  assert.equal(m.phase, 'boss');
  assert.ok(G.boss, 'a boss in the bridge');
  const bridgeEnd = m.hullTop + m.scroll + AK.Mine.BRIDGE_H;
  const plates = () => G.bricks.filter(k => k.alive && k.mine && k.ship === 0);
  for (const k of plates()) assert.ok(k.y > bridgeEnd - 40, 'no plates in the bridge');
  const s = m.scroll, n = plates().length, top = Math.min(...plates().map(k => k.y));
  assert.ok(n > 10, `${n} plates are still on board`);
  frames(0.3); assert.ok(plates().length < n && Math.min(...plates().map(k => k.y)) >= top, 'the roar shakes them off, from the bridge down');
  frames(n * 0.035 + 1); assert.equal(plates().length, 0, 'the field is for the fight');
  frames(6, () => G.boss.born); // explosions near the bridge run in slow motion, so not a fixed three seconds
  assert.equal(m.scroll, s, 'the ship stands still during the fight');
  assert.ok(G.boss.born, 'the boss has assembled');
});

test('no boss in a bridge has a part that cannot be broken, and neither have its guards', () => {
  const met = new Set();
  for (let n = 0; n < 10; n++) {
    const { AK, G, frames } = mine(3, false);
    G.mine.ship = n;
    toBridge(AK, G, frames);
    met.add(G.boss.name);
    const hide = () => { G.dry = 0; G.lives = 5; G.state = 'play'; for (const b of G.balls) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1, idle: 0 }); };
    assert.ok(frames(12, () => { hide(); return G.escort.list.length && G.escort.list.every(k => k.esc.here); }), G.boss.name + ': its guards have come');
    assert.equal(G.escort.act, 1); assert.ok(G.escort.shield.on, 'and hold a shield');
    assert.deepEqual(Array.from(G.bricks).filter(k => (k.boss || k.esc) && G.isFixed(k)).map(k => k.kind), [], G.boss.name);
  }
  assert.equal(met.size, 10, 'all ten were met');
});

test('the fight in the bridge has three acts, as on ordinary levels: hammering at the heart does not skip one', () => {
  const { AK, G, frames } = mine(9, false);
  toBridge(AK, G, frames);
  const m = G.mine, bs = G.boss, e = G.escort, acts = [];
  assert.ok(frames(400, () => {
    G.dry = 0; G.lives = 5; if (G.state === 'serve') G.state = 'play';
    for (const b of G.balls) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1, idle: 0 });
    if (bs.born && bs.core.alive && !bs.core.ghost && Math.floor(G.time * 60) % 30 === 0) G.damageBrick(bs.core, 1, bs.core.x, bs.core.y, 0, -500, 0.2, 0, 1, null);
    if (e.act !== acts[acts.length - 1]) acts.push(e.act);
    return m.phase === 'sink';
  }), 'the boss is beaten in the end');
  assert.deepEqual(acts.filter(Boolean), [1, 2, 3]);
  assert.ok(!G.boss && !G.escort && !G.bricks.some(k => k.alive && (k.boss || k.esc)), 'nobody is left of the boss and its guards');
});

test('bonuses and fire on a ship are as scarce as on ordinary levels', () => {
  const count = mode => {
    const { AK, G } = mine(3, false); AK.Flow.skill = 0;
    if (mode === 'classic') G.newGame(3, false, 2, 'classic');
    G.lives = 3; const got = {}, k = G.bricks.find(q => q.alive && q.kind === 'normal'); let n = 0;
    for (let i = 0; i < 6000; i++) { G.powerups.length = 0; Object.assign(k, { alive: true, hp: 1, maxHp: 1, plus: 0 }); G.destroyBrick(k, 0, -200, 100, false); for (const q of G.powerups) { n++; got[q.type] = 1; } G.debris.length = 0; G.bricks = [k]; }
    return { n, got, G };
  };
  const ship = count('mine'), sea = count('classic');
  assert.ok(ship.n > 100 && Math.abs(ship.n / sea.n - 1) < 0.35, `${ship.n} on a ship, ${sea.n} on a level`);
  assert.ok(!ship.got.life, 'a life is for the ship itself');
  const { G } = ship, b = G.balls[0];
  b.heat = b.burn = 0; G.ignite(b, 5, 9); assert.deepEqual([b.heat, b.burn], [5, 0], 'fire is a charge for a few bricks, not for seconds'); assert.ok(G.lit(b));
});

test('the boss beaten, the ship sinks, and a longer one comes down; the ship is worth a bonus and a life', () => {
  const { AK, G, frames } = mine(1, false);
  const m = G.mine;
  const music = [];
  AK.A.scene = (name, o) => music.push(name + (o.stage ? ' ' + o.stage : ''));
  G.input.fire = true;
  toBridge(AK, G, frames);
  const lives = G.lives, len0 = m.bow - m.hullTop, foe = 'boss' + AK.Seas.of(G.boss.kind);
  G.destroyBrick(G.boss.core, 0, 0, 1, false);
  assert.ok(frames(15, () => m.phase === 'sink'), 'the ship goes down');
  assert.equal(G.boss, null, 'the boss is gone');
  assert.ok(!G.bricks.some(k => k.alive && k.mine && k.ship === 0), 'nothing is left of the first ship');
  assert.equal(G.lives, Math.min(lives + 1, 6), 'a life for the ship');
  assert.equal(m.ship, 1, 'the second ship is coming');
  assert.ok(m.bow - m.hullTop > len0, 'and it is longer');
  assert.ok(frames(15, () => m.phase === 'ship'), 'it comes down into place');
  assert.ok(G.bricks.some(k => k.alive && k.mine && k.ship === 1), 'with its own plates');
  assert.ok(!m.old || m.old.top + m.scroll > G.H, 'by then the wreck is out of sight');
  assert.deepEqual(music, [foe, 'ships 1', 'ships 2'], 'the bridge has the music of its boss, then the shanty comes back');
});
