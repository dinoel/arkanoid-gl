'use strict';
// Игрок для «Морской кавалерии» (cavalry.js): держит огонь, подъезжает под всадника, отбивает жемчуг, а от копий и
// всадников уходит заранее — прикидывает, где они будут, пока катер едет. react — с между решениями, err — px промаха,
// see — доля угроз, которые он вообще замечает, mind — за сколькими сразу успевает следить, calm — не палит ли зря в сеть: ждёт четвёртую долю, когда держащие открыты (taught — только после того, как выстрелы прилетели обратно), lag — через
// сколько секунд после броска понимает, куда летит, speed — px/с руки.
// Запуск руками:
//   node tests/cavalry-bot.cjs [игр] — на телефоне: сколько игр проходит новичок, обычный игрок, ловкий и мастер, и где теряют жизни
const { game } = require('./headless.cjs');
const SKILL = {
  new: { react: 0.42, err: 46, see: 0.65, mind: 1, lag: 0.65, speed: 480, pearl: 0.35, calm: false },
  usual: { react: 0.28, err: 30, see: 0.9, mind: 2, lag: 0.48, speed: 640, pearl: 0.7, taught: true },
  deft: { react: 0.22, err: 16, see: 0.97, mind: 3, lag: 0.38, speed: 820, pearl: 1, calm: true },
  ace: { react: 0.16, err: 9, see: 1, mind: 4, lag: 0.28, speed: 1100, pearl: 1, calm: true },
};
const DT = 1 / 60, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), LOOK = 1.3; // LOOK — на столько секунд вперёд он смотрит

// Куда хочется: под ближайшего всадника, к жемчужине, а при залпе — в просвет
function wish(AK, c, p, k, rnd) {
  const miss = (rnd() * 2 - 1) * k.err, lord = c.units.find(u => u.kind === 'g'), tight = AK.Cavalry.Acts.tight, shut = lord && (lord.bubble > 0 || c.nets.some(tight));
  if (c.gap != null) return c.gap + miss;
  const pearl = c.foes.find(f => f.kind === 'pearl' && !f.up && f.y > 480);
  if (pearl && (pearl.want ??= rnd() < k.pearl)) { // отбить краем: в пузырь генерала, а раньше — в раковину
    const x = pearl.x + pearl.vx * (p.y - pearl.y) / pearl.vy, to = shut ? lord : c.shell.got ? null : c.shell;
    return x + miss * 0.3 - (to ? clamp(Math.atan2(to.x - x, p.y - to.y) / 0.95, -0.9, 0.9) * (p.hw + p.r) : 0);
  }
  let goal = 360, best = Infinity;
  const hidden = u => c.nets.some(n => tight(n) && u.y < n.y && u.x > n.a.x + 4 && u.x < n.b.x - 4); // за сетью
  for (const u of c.units) {
    if (u.wait || (u.kind === 't' && c.units.length > 4) || (lord && !shut && u !== lord && !u.net) || (shut && !lord.bubble && !u.net)) continue; // генерал под сетью — бьёт тех, кто её держит
    // охотнее — барабанщика, рыбу-ежа в параде и медуз, которые вот-вот сядут; сквозь сеть не стреляет
    const far = Math.abs(u.x - p.x) - (u.kind === 'd' ? 160 : 0) - (u.drop ? Math.max(0, u.y - 420) * 0.7 : 0) + (hidden(u) ? 260 : 0) - (u.net && (u.net.a.loose || u.net.b.loose) ? 220 : 0); // одного сбил — спешит сбить и второго
    if (far < best) { best = far; goal = u.x + u.vx * (p.y - u.y) / 880 + miss; }
  }
  return goal;
}
// Куда можно: ближайшее к желанию место, по дороге в которое никто не заденет
function aim(AK, c, p, k, rnd) {
  const goal = clamp(wish(AK, c, p, k, rnd), 74, 646), beat = AK.Cavalry.BPM / 60 * (c.act?.ride || 1.35), foes = [];
  const seen = q => { q.see ??= rnd() < k.see; q.off ??= (rnd() * 2 - 1) * k.err; return q.see; };
  for (const f of c.foes) if (f.kind === 'lance' && f.t > k.lag && seen(f)) foes.push({ due: (p.y - f.y) / f.vy, at: s => [f.x + f.off + f.vx * s, f.y + f.vy * s, f.r] });
  for (const u of c.units) if (u.ride && u.ride.t > 0.6 && u.ride.t < 5 && seen(u.ride)) foes.push({ due: Math.max(0, 4 - u.ride.t) / beat, at: s => { const [x, y] = AK.Cavalry.along(u.ride.way, u.ride.t + s * beat, [u.x, u.y]); return [x + u.ride.off, y, u.r]; } });
  for (const u of c.units) if (u.drop && u.y > 640 && seen(u.drop)) foes.push({ due: (p.y - u.y) / 88, at: s => [u.x + u.drop.off * 0.4, u.y + 88 * s, u.r] });
  foes.sort((a, b) => a.due - b.due); foes.length = Math.min(foes.length, k.mind);
  if (!foes.length) return goal;
  const cost = x => { // сколько раз по дороге в x заденут
    let n = 0;
    for (const { at } of foes) for (let s = 0; s < LOOK; s += 1 / 30) {
      const [fx, fy, r] = at(s), px = p.x + clamp(x - p.x, -k.speed * s, k.speed * s);
      if (fy < p.y + p.r + r && AK.P.circleVsCapsule(fx, fy, r + 9, px, p.y - p.r * 0.6, p.hw, p.r * 1.6)) { n += 1 + (LOOK - s); break; }
    }
    return n;
  };
  let best = goal, least = Infinity;
  for (let x = 74; x <= 646; x += 22) { const v = cost(x) * 5000 + Math.abs(x - goal); if (v < least) { least = v; best = x; } }
  return best;
}

// Поймает ли сеть выстрел, если пустить его сейчас: пока он летит, держащие могут открыться
function wasted(AK, c, p) {
  const X = AK.Cavalry.Acts;
  return c.nets.some(n => {
    if (!X.tight(n) || p.x < n.a.x - X.WING || p.x > n.b.x + X.WING) return false;
    return Math.min(Math.abs(p.x - n.a.x), Math.abs(p.x - n.b.x)) > 24 || !X.lifted(c.beat + (p.y - 60 - n.y) / AK.Cavalry.BOLT * AK.Cavalry.BPM / 60);
  });
}

// Одна игра. lives — сколько жизней дать: с запасом видно, на каком выходе теряют каждую; big — телефон, там катер
// крупнее; from — с какого выхода начать, deep — и с какой трети боя с генералом
function play(seed, skill = 'usual', lives = 3, big = false, from = 0, deep = 0) {
  const AK = game(seed * 7), G = AK.G, rnd = AK.U.rng(seed), k = SKILL[skill];
  G.big = big; Object.assign(AK.Cavalry, { from, deep });
  G.newGame(seed, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.look === 'cavalry')), 'puzzle');
  const c = G.cav, inp = G.input, lost = [], why = [], acts = [];
  let next = 0, goal = 360, result = null, parade = null;
  AK.UI.solved = r => { result = r; };
  G.lives = lives; inp.held = true;
  for (let t = 0; t < 600 && c.phase !== 'done' && G.state !== 'over'; t += DT) {
    if (t >= next) { next = t + k.react * (0.7 + 0.6 * rnd()); goal = aim(AK, c, G.paddle, k, rnd); }
    inp.x += clamp(goal - inp.x, -k.speed * DT, k.speed * DT);
    inp.held = !((k.calm || k.taught && c.flung) && wasted(AK, c, G.paddle));
    const was = G.lives;
    G.update(DT);
    if (G.lives < was) { lost.push(c.n + 1); why.push(c.by); }
    if (c.n >= acts.length) { while (acts.length < c.n) acts.push(0); acts.push(Math.round(t)); }
    if (c.parade) parade = c.parade;
  }
  return { won: c.phase === 'done', time: Math.round(G.levelTime), acts, lost, why, parade, gem: c.shell.got, aim: c.hits / c.shots, G, AK, result: () => result };
}
module.exports = { play, SKILL };

if (require.main === module) for (const skill of Object.keys(SKILL)) {
  const all = Array.from({ length: +process.argv[2] || 8 }, (_, i) => play(i + 1, skill, 50, true));
  console.log(`${skill}: с тремя жизнями ${all.filter(r => r.won && r.lost.length < 3).length}/${all.length}, кристалл ${all.filter(r => r.gem).length}`);
  for (const r of all) console.log(`  ${r.time} с, выходы на ${r.acts.join('/')} с, жизни потеряны на выходах: ${r.lost.join(' ') || '—'}, меткость ${Math.round(100 * r.aim)}%${r.gem ? ', ★' : ''}${r.won ? '' : ', НЕ ПРОШЁЛ'}`);
}
