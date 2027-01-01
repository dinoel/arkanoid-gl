'use strict';
// Общая заготовка проверок сюрпризов «Жеоды» (geode-tricks.test.cjs, geode-plan.test.cjs)
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const STEP = 1 / 60;
function start(seed = 3, from = null) {
  const AK = game(seed, { water: true }), G = AK.G, heard = [], said = [], saves = [];
  for (const n of ['gurgle', 'hiss', 'snap', 'eelSpit', 'inkBurst', 'gush', 'seaWake', 'seaSwell', 'geyser', 'hum', 'rootSnap', 'jolt', 'iceGrow', 'iceBreak', 'slagBreak', 'foal', 'lull', 'heart', 'forgeBreak', 'creak']) AK.A[n] = () => heard.push(n);
  AK.UI.banner = s => said.push(s);
  AK.UI.geode = q => saves.push(AK.Geode.save(q));
  AK.Water.on = true;
  AK.Geode.from = from;
  G.newGame(seed, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'geode')), 'puzzle');
  G.update(STEP);
  const g = G.geode, Z = AK.Geode, X = AK.GeodeTricks, b = G.balls[0], s = g.tricks;
  const rest = () => { for (const q of G.balls) if (!q.grip) Object.assign(q, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; };
  // мяч в стороне и не мешает; watch — true остановит
  const secs = (t, watch) => { for (let i = 0; i < t * 60; i++) { rest(); G.lives = 3; G.update(STEP); if (watch?.()) return true; } return false; };
  // мяч летит сам
  const fly = (t, watch) => { for (let i = 0; i < t * 60; i++) { G.lives = 3; G.update(STEP); if (watch?.()) return true; } return false; };
  const put = (x, y, vx, vy) => { G.state = 'play'; Object.assign(b, { stuck: false, x, y, vx, vy, w: 0 }); };
  const kill = i => { while (g.cells[i].alive) G.destroyBrick(g.cells[i], 0, 0, 300); };
  const crust = l => Z.CELLS.filter(c => c.lobe === l && c.layer < 2 && c.i !== Z.STAR && !Z.HOT.includes(c.i)).sort((p, q) => q.y - p.y);
  const open = (l, n) => { for (const c of crust(l).slice(0, n)) { kill(c.i); secs(0.05); } };
  // прицельный удар из (x, y) прямо вверх: где по прицелу он кончится (end) и как близко к этому месту пролетит мяч (miss)
  const shot = (x, y) => {
    const pv = {}; put(x, y, 0, -G.targetSpeed()); G.focus.ready = true; G.focus.aim = null;
    assert.ok(AK.Focus.begin(G, 1)); AK.Focus.steer(G.focus.aim, -Math.PI / 2);
    AK.Focus.trace(G, b, -Math.PI / 2, pv); AK.Focus.release(G);
    const end = [...pv.path].slice(-2); let miss = 1e9;
    for (let i = 0; i < 200 && b.vy < 0; i++) { G.update(STEP); miss = Math.min(miss, Math.hypot(b.x - end[0], b.y - end[1])); }
    return { end, miss, target: pv.target };
  };
  const play = kind => { assert.ok(X.play(G, kind), 'есть где: ' + kind); return s.now; };
  return { AK, G, g, Z, X, s, b, secs, fly, put, shot, kill, crust, open, play, rest, heard, said, saves };
}

module.exports = { start, STEP };
