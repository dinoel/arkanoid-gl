'use strict';
// Игрок для «Морской кавалерии» (cavalry.js): держит огонь, подъезжает под всадника, уходит от копий и отбивает жемчуг.
// react — с между решениями, err — px промаха, dodge — доля замеченных угроз, speed — px/с руки. Запуск руками:
//   node tests/cavalry-bot.cjs [игр] — сколько игр проходит новичок, обычный игрок и ловкий, и где теряют жизни
const { game } = require('./headless.cjs');
const SKILL = {
  new: { react: 0.42, err: 46, dodge: 0.55, speed: 620, pearl: 0.35 },
  usual: { react: 0.28, err: 26, dodge: 0.82, speed: 900, pearl: 0.7 },
  deft: { react: 0.18, err: 12, dodge: 0.97, speed: 1300, pearl: 1 },
};
const DT = 1 / 60, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function aim(c, p, k, rnd) { // куда ехать
  const miss = (rnd() * 2 - 1) * k.err, lord = c.units.find(u => u.kind === 'g');
  let goal = 360, best = Infinity;
  for (const u of c.units) {
    if (u.wait || (u.kind === 't' && c.units.length > 4) || (lord && !lord.bubble && u !== lord)) continue;
    const far = Math.abs(u.x - p.x) - (u.kind === 'd' ? 160 : 0);
    if (far < best) { best = far; goal = u.x + u.vx * 0.65 + miss; }
  }
  const pearl = c.foes.find(f => f.kind === 'pearl' && !f.up && f.y > 480);
  if (pearl && rnd() < k.pearl) { // отбить краем: в пузырь генерала, а раньше — в раковину
    const x = pearl.x + pearl.vx * (p.y - pearl.y) / pearl.vy, to = lord?.bubble ? lord : c.shell.got ? null : c.shell;
    goal = x + miss * 0.3 - (to ? clamp(Math.atan2(to.x - x, p.y - to.y) / 0.95, -0.9, 0.9) * (p.hw + p.r) : 0);
  }
  if (rnd() >= k.dodge) return goal;
  const red = c.foes.filter(f => f.kind === 'lance' && f.y > 430).map(f => f.x + f.vx * (p.y - f.y) / f.vy);
  for (const u of c.units) if (u.ride && u.y > 500 && u.vy > 0) red.push(u.ride.way[4][0]);
  const free = x => red.every(r => Math.abs(r - x) > p.hw + p.r + 26);
  if (free(goal)) return goal;
  let safe = goal;
  for (let x = 70, near = Infinity; x <= 650; x += 20) if (free(x) && Math.abs(x - p.x) < near) { near = Math.abs(x - p.x); safe = x; }
  return safe;
}

// Одна игра. lives — сколько жизней дать: с запасом видно, на каком выходе теряют каждую
function play(seed, skill = 'usual', lives = 3) {
  const AK = game(seed * 7), G = AK.G, rnd = AK.U.rng(seed), k = SKILL[skill];
  G.newGame(seed, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'cavalry')), 'puzzle');
  const c = G.cav, inp = G.input, lost = [], acts = [];
  let next = 0, goal = 360, result = null;
  AK.UI.solved = r => { result = r; };
  G.lives = lives; inp.held = true;
  for (let t = 0; t < 240 && c.phase !== 'done' && G.state !== 'over'; t += DT) {
    if (t >= next) { next = t + k.react * (0.7 + 0.6 * rnd()); goal = aim(c, G.paddle, k, rnd); }
    inp.x += clamp(goal - inp.x, -k.speed * DT, k.speed * DT);
    const was = G.lives;
    G.update(DT);
    if (G.lives < was) lost.push(c.n + 1);
    if (c.n >= acts.length) acts.push(Math.round(t));
  }
  return { won: c.phase === 'done', time: Math.round(G.levelTime), acts, lost, gem: c.shell.got, aim: c.hits / c.shots, G, AK, result: () => result };
}
module.exports = { play, SKILL };

if (require.main === module) for (const skill of Object.keys(SKILL)) {
  const all = Array.from({ length: +process.argv[2] || 8 }, (_, i) => play(i + 1, skill, 50));
  console.log(`${skill}: с тремя жизнями ${all.filter(r => r.won && r.lost.length < 3).length}/${all.length}, кристалл ${all.filter(r => r.gem).length}`);
  for (const r of all) console.log(`  ${r.time} с, выходы на ${r.acts.join('/')} с, жизни потеряны на выходах: ${r.lost.join(' ') || '—'}, меткость ${Math.round(100 * r.aim)}%${r.gem ? ', ★' : ''}${r.won ? '' : ', НЕ ПРОШЁЛ'}`);
}
