'use strict';
// Насколько в игре интересно — измеримая часть. Роботы трёх умений (новичок, обычный, опытный) играют «Классику» без
// картинки, а отсюда выходит таблица: паузы, острота, потери, новизна, разнообразие — и рядом то, каким это должно быть.
//   node tools/fun.cjs                     уровни 1–20 и первые десять минут, около минуты
//   node tools/fun.cjs --levels 21-40      другие уровни        --seeds 1-6    больше прогонов
//   node tools/fun.cjs --pals fire,fry    с этими рыбками (js/shoal.js)
//   node tools/fun.cjs --gifts           к уровню робот приходит со случайными дарами моря (js/voyage.js); --free — и своим путём
//   node tools/fun.cjs --by                строка на каждый уровень
//   node tools/fun.cjs --root папка        другая версия игры (в ней js/ и tests/headless.cjs)
// Робот видит мяч с человеческой задержкой, промахивается и целится как человек, но радости не чувствует: таблица
// показывает, есть ли у интереса условия, а не сам интерес. Откуда взяты пороги — docs/interest.md.
const path = require('node:path');
const { spawn } = require('node:child_process');

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i < 0 ? def : process.argv[i + 1]; };
const has = name => process.argv.includes('--' + name);
const range = s => String(s).split(',').flatMap(q => { const [a, b = a] = q.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
const ROOT = path.resolve(arg('root', path.join(__dirname, '..')));

// ---------- Игрок ----------
// late — через сколько кадров он видит мяч (простая реакция человека — около 230 мс), miss — разброс руки, px;
// hand — её скорость, px/с; aim — как часто он целится, а не просто отбивает; level — как его оценивает сама игра (js/flow.js)
const SKILL = [
  { name: 'новичок', late: 20, miss: 44, hand: 1000, aim: 0.15, level: -0.7 },
  { name: 'обычный', late: 14, miss: 28, hand: 1500, aim: 0.5, level: 0.4 },
  { name: 'опытный', late: 9, miss: 14, hand: 2300, aim: 0.85, level: 0.9 },
  // мастер — только для боёв с боссами (--skills 3): не ошибается и метит прямо в сердце. По нему видно, каким бой бывает самое короткое
  { name: 'мастер', late: 5, miss: 5, hand: 3200, aim: 1, level: 1, heart: true },
];
const QUIET = 4;       // с без событий — уже пауза
const TAIL = 0.1;      // «последние кирпичи» — такая доля целей
const WIN = 5;         // окно темпа, с

function random(seed) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { rnd, gauss: () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()) };
}

// Сколько px до кирпича, если лететь из (x, y) вдоль (dx, dy), отражаясь от стенок; 1500 — не долетит
function reach(G, x, y, dx, dy) {
  const r = 8;
  for (let s = 0; s < 1500; s += 14) {
    x += dx * 14; y += dy * 14;
    if (x < G.L + r || x > G.R - r) dx = -dx;
    if (y < G.T + r) dy = -dy;
    if (y > G.paddle.y) break;
    for (const k of G.bricks) if (k.alive && !k.ghost && !G.isFixed(k) && Math.abs(k.x - x) < k.rad + r && Math.abs(k.y - y) < k.rad + r && Math.hypot(k.x - x, k.y - y) < k.rad * 0.8 + r) return s;
  }
  return 1500;
}
// Как близко к сердцу босса он пройдёт, прежде чем во что-нибудь упрётся; пока сердце под щитом, цель — ближайший кирпич свиты
function heart(G, x, y, dx, dy) {
  const c = G.boss.core, e = G.escort, goals = e?.shield?.on && e.list.length ? e.list.filter(k => k.alive && !k.ghost) : [c];
  let best = 1e9;
  for (let s = 0; s < 1500; s += 14) {
    x += dx * 14; y += dy * 14;
    if (x < G.L + 8 || x > G.R - 8) dx = -dx;
    if (y < G.T + 8) dy = -dy;
    if (y > G.paddle.y) break;
    for (const k of goals) best = Math.min(best, Math.max(0, Math.hypot(k.x - x, k.y - y) - k.rad));
    if (best < 8 || G.bricks.some(k => k.alive && !k.ghost && Math.hypot(k.x - x, k.y - y) < k.rad * 0.8 + 8)) break;
  }
  return best;
}
// То же для мяча, принятого в доле off полуширины от середины ракетки
function bounce(G, vx, vy, off, to = reach) {
  const l = Math.hypot(off * 0.55, 1), nx = (off * 0.55) / l, ny = -1 / l, d = vx * nx + vy * ny, sp = Math.hypot(vx, vy) || 1;
  return to(G, G.paddle.x + off * G.paddle.hw, G.paddle.y - 20, (vx - 2 * d * nx) / sp, Math.min(-0.3, (vy - 2 * d * ny) / sp));
}

// Поход до уровня level: за каждого босса — случайный из предложенных даров
function travel(AK, level, free, rnd) {
  const V = AK.Voyage;
  V.fresh(free); V.salt = 1 + Math.floor(rnd() * 99999);
  for (let at = free ? 1 : 5; at <= level; at += 4) { V.due = at; const o = V.offer(); V.take(o[Math.floor(rnd() * o.length)]); }
}

// Игра с одного уровня (one) или подряд, пока не кончатся минуты или жизни. Возвращает записи — по одной на уровень
function play({ skill, seed, level, secs, one, each, pals, gifts }) {
  const { game } = require(path.join(ROOT, 'tests', 'headless.cjs'));
  const me = SKILL[skill], { rnd, gauss } = random(seed * 7919 + level * 31 + skill), AK = game(seed * 31 + level + skill * 977, { water: false }), G = AK.G;
  G.big = true; // телефон: крупный мяч, ракетка и кирпичи
  if (AK.Shoal?.reach) { AK.Shoal.reach(level); AK.Shoal.only = pals || AK.Shoal.pick; }
  if (!G.isFixed) G.isFixed = k => k.kind === 'steel';
  const alive = () => G.bricks.reduce((m, k) => m + (k.alive && !G.isFixed(k) ? 1 : 0), 0) + (G.wave?.next?.length || 0) + (G.more ? (G.more.fly ? 0 : G.more.n) + (G.more.rest || 0) : 0);
  const log = [];
  let o, n = 0, all = 0, last = 0, bin = 0, total = 0, was = new Map(), eyes = new Map(), path0 = [], saves = 0;
  // Что-то случилось: пауза кончилась; w — вес для темпа
  const mark = w => { const t = n / 60; if (t - last > 1.5) o.gaps.push(+(t - last).toFixed(1)); last = t; bin += w; };
  const seen = name => { if (!(name in o.things)) o.things[name] = +(all / 60).toFixed(1); };
  // Громкие события игра объявляет звуком
  const LOUD = { ufoDown: 4, jackpot: 3, bossHurt: 2, bossDie: 6, slap: 3, volt: 0.5, explode: 0.5, thunder: 1, spout: 2 };
  for (const k in LOUD) AK.A[k] = () => { if (o) { if (k !== 'volt') mark(LOUD[k]); else bin += LOUD[k]; } };

  function begin() {
    o = { skill, seed, level: G.level, boss: G.boss ? 1 : 0, at: +(all / 60).toFixed(1), t: 0, lost: 0, near: 0, sharp: 0, catches: 0, touch: 0, ways: {}, things: {}, gaps: [], win: [], got: 0, fire: 0, half: 0, tail: 0, done: 0, over: 0 };
    log.push(o); n = last = bin = 0; was = new Map(); eyes = new Map(); path0 = []; total = alive(); o.n = total; saves = G.fishes.reduce((s, f) => s + (f.saves || 0), 0);
    if (G.boss) seen('босс ' + (G.boss.kind || G.boss.name));
    look();
  }
  // Что есть на поле: для новизны
  function look() {
    for (const k of G.bricks) if (k.alive) { seen('кирпич ' + k.kind); if (k.food) seen('золото'); }
    for (const g of G.gears || []) if (g.type) seen('машина ' + g.type);
    for (const m of G.mobs || []) if (m.kind || m.type) seen('зверь ' + (m.kind || m.type));
    if (G.ufo?.phase && G.ufo.phase !== 'wait') seen('тарелка');
    if (G.wave?.run) seen('вторая стена');
    if (G.lv?.title && AK.Seas?.at?.(G.level).hand) seen('рисунок ' + G.lv.title);
    if (G.event?.kind) seen('событие ' + G.event.kind);
    if (G.sea?.night) seen('ночь');
    if (G.more?.fly) seen('море принесло кирпичи');
    for (const f of G.fishes) if (f.role && f.role.id) seen('рыбка ' + f.role.id);
  }
  // Чем разбит кирпич
  function how(k, hot, balls, lasers, waves) {
    if (waves.some(w => w.max === 0.5 && Math.hypot(w.x - k.x, w.y - k.y) < 160)) return 'взрыв';
    const near = b => Math.hypot(b.x - k.x, b.y - k.y) < k.rad + b.r + 16;
    if (balls.some(near)) return hot.some(near) ? 'огонь' : 'мяч';
    if (lasers.some(l => Math.abs(l.x - k.x) < k.rad + 8)) return 'лазер';
    if ((G.arcs || []).some(a => a.t < 0.12)) return 'молния';
    return k.m || G.boss ? 'босс' : (G.jets || []).length || G.fishes.some(f => Math.hypot(f.x - k.x, f.y - k.y) < 200) ? 'рыбки' : 'машины';
  }

  if (AK.Flow) AK.Flow.skill = one ? me.level : AK.Flow.guess(1); // к чему подстройка приходит у такого игрока; десять минут — с самого начала
  if (gifts && AK.Voyage) travel(AK, level, gifts === 'free', rnd);
  G.newGame(seed * 1013, false, level, 'classic');
  begin();
  let err = 0, off = 0, target = null, serve = 0, lives = G.lives;
  for (let i = 0; i < secs * 60; i++) {
    const p = G.paddle;
    // куда смотрим: на мяч, который прилетит первым, — каким он был me.late кадров назад
    let b = null, T = 9;
    for (const q of G.balls) {
      let h = eyes.get(q);
      if (!h) eyes.set(q, h = []);
      h.push([q.x, q.y, q.vx, q.vy, q.stuck || q.grip || q.bub]);
      if (h.length > me.late + 1) h.shift();
      const s = h[0];
      if (s[4] || q.stuck || q.bub || s[3] <= 20 || q.y > p.y + 5) continue;
      const left = (p.y - s[1]) / s[3] - (h.length - 1) / 60;
      if (left < T && left > -0.1) { T = left; b = q; }
    }
    if (b && b !== target) {
      err = gauss() * me.miss; off = (rnd() * 2 - 1) * 0.5;
      if (rnd() < me.aim) { // целится: из семи мест на ракетке выбирает то, откуда до кирпича ближе
        let best = 1e9; const s = eyes.get(b)[0], a0 = rnd() * 0.2;
        const core = me.heart && G.boss?.born && !G.boss.dying;
        for (let c = -0.75; c <= 0.76; c += core ? 0.1 : 0.25) { const d = bounce(G, s[2], s[3], c + a0 - 0.1, core ? heart : reach) + rnd() * (core ? 10 : 60); if (d < best) { best = d; off = c; } }
      }
    }
    target = b;
    let x;
    if (b && T < 1.2) { const s = eyes.get(b)[0]; x = s[0] + s[2] * Math.min((p.y - s[1]) / s[3], 1.5) + err - off * p.hw; } else {
      let u = null; // мяч далеко — можно сходить за бонусом
      for (const q of G.powerups) if (!q.dead && q.y > 420 && q.y < p.y && (!u || q.y > u.y)) u = q;
      x = u ? u.x : b ? b.x : G.balls[0] ? G.balls[0].x : 360;
    }
    if (x < 16) x = 32 - x;
    if (x > 704) x = 1408 - x;
    x = Math.min(704, Math.max(16, x));
    const m = me.hand / 60;
    G.input.x += Math.max(-m, Math.min(m, (x - G.input.x) * 0.28));
    // мяч на ракетке — отпускаем через секунду с небольшим; в пушке — ждём, пока ствол посмотрит на кирпич
    const gun = G.gears?.find(g => g.type === 'cannon' && g.ball);
    if (gun) {
      serve += 1 / 60;
      if (serve > 0.3 + me.late / 60 && (serve > 4 || reach(G, gun.x, gun.y, Math.cos(gun.a), Math.sin(gun.a)) < 900) && rnd() < 0.05 + 0.2 * me.aim) { G.input.fire = true; serve = 0; }
    } else if (G.balls.some(q => q.stuck || q.grip)) { serve += 1 / 60; if (serve > 1.2) { G.input.fire = true; serve = 0; } } else serve = 0;
    G.input.held = G.pw.laser > 0;

    const lit = q => (G.lit ? G.lit(q) : G.pw.fire > 0);
    const before = G.balls.map(q => [q, q.x, q.y, q.vy]), ups = G.powerups.slice(), hot = G.balls.filter(lit), lasers = G.lasers.slice();
    path0.push(p.x);
    if (path0.length > 13) path0.shift();
    G.update(1 / 60);
    G.debris.length = G.particles.length = 0;
    if (G.popups) G.popups.length = 0;

    for (const k of G.bricks) {
      const w = was.get(k);
      if (!w) { was.set(k, [k.alive, k.hp, !!k.armor]); continue; }
      if (w[0] && !k.alive) { const s = how(k, hot, G.balls, lasers, G.waves); o.ways[s] = (o.ways[s] || 0) + 1; mark(1); }
      else if (k.hp < w[1] - 1e-6 || (w[2] && !k.armor)) { o.touch++; mark(0.4); }
      w[0] = k.alive; w[1] = k.hp; w[2] = !!k.armor;
    }
    // события моря: сбитый мячом пузырь, удар по сундуку
    const e = G.event;
    if (e?.list) for (const q of e.list) if (q.pop && !q.cnt) { q.cnt = 1; if (q.what !== 'mine' && q.y > 110) mark(1); }
    if (e?.kind === 'chest') { if (e.hp < e.cnt) mark(1); e.cnt = e.hp; }
    for (const u of ups) if (u.dead && !u.cnt && Math.abs(u.x - p.x) < p.hw + 40 && Math.abs(u.y - p.y) < 60) { u.cnt = 1; o.got++; mark(1.5); seen('бонус ' + u.type); }
    if (G.state === 'play') {
      n++; all++;
      if (hot.length) o.fire++;
      for (const [q, qx, qy, vy] of before) if (vy > 50 && q.vy < 0 && Math.abs(qy - p.y) < 45 && G.balls.includes(q)) {
        // принят последний мяч самым краем ракетки или там, где её четверть секунды назад не было
        o.catches++;
        if (G.balls.length === 1 && (Math.abs(qx - p.x) > 0.85 * p.hw || Math.abs(qx - path0[0]) > 1.15 * p.hw)) { o.sharp++; bin += 1; }
      }
      const s = G.fishes.reduce((v, f) => v + (f.saves || 0), 0);
      if (s > saves) { o.sharp += s - saves; bin += 2; } // рыбка спасла упавший мяч
      saves = s;
      if (n % 30 === 0) { look(); const l = alive(); total = Math.max(total, l); if (!o.half && l <= total / 2) o.half = n / 60; if (!o.tail && l <= total * TAIL) o.tail = n / 60; }
      if (n % (WIN * 60) === 0) { o.win.push(+bin.toFixed(1)); bin = 0; }
    }
    if (G.lives < lives) {
      o.lost += lives - G.lives; bin += 4; last = n / 60;
      const by = before.filter(a => !G.balls.includes(a[0])).map(a => Math.abs(a[1] - p.x) - p.hw);
      if (by.length && Math.min(...by) < 30) o.near++; // не хватило чуть-чуть
    }
    if (each) each(G, n / 60 - last, AK);
    if (one) G.lives = 3;
    lives = G.lives;
    if (G.state === 'clear' && !o.done) { o.done = 1; mark(0); o.t = n / 60; if (one) break; }
    if (G.state === 'over') { o.over = 1; break; }
    if (o.done && G.state !== 'clear') begin(); // следующий уровень
  }
  if (!o.done) { mark(0); o.t = n / 60; }
  if (AK.Flow) o.skillEnd = +AK.Flow.skill.toFixed(2);
  for (const q of log) { q.t = +q.t.toFixed(1); q.half = +q.half.toFixed(1); q.tail = +q.tail.toFixed(1); }
  return log;
}

// ---------- Метрики ----------
const sum = a => a.reduce((x, y) => x + y, 0), avg = a => (a.length ? sum(a) / a.length : NaN);
const pct = (a, q) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : NaN);
function metrics(L) {
  const T = sum(L.map(o => o.t)), lost = sum(L.map(o => o.lost));
  const kinds = L.map(o => { const v = Object.values(o.ways), s = sum(v); return s ? Math.exp(-sum(v.map(x => (x / s) * Math.log(x / s)))) : NaN; }).filter(x => x === x);
  const wave = L.map(o => { const w = o.win; if (w.length < 5) return NaN; const m = avg(w); return m ? Math.sqrt(avg(w.map(x => (x - m) ** 2))) / m : NaN; }).filter(x => x === x);
  const kills = sum(L.flatMap(o => Object.values(o.ways)));
  return {
    n: L.length, time: pct(L.map(o => o.t), 0.5),
    quiet: 100 * sum(L.flatMap(o => o.gaps.map(g => Math.max(0, g - QUIET)))) / T,
    gap: pct(L.map(o => Math.max(0, ...o.gaps)), 0.5), gap9: pct(L.map(o => Math.max(0, ...o.gaps)), 0.9),
    tail: 100 * avg(L.filter(o => o.tail && o.done).map(o => (o.t - o.tail) / o.t)),
    sharp: 60 * sum(L.map(o => o.sharp)) / T, lost: lost / L.length, near: lost ? 100 * sum(L.map(o => o.near)) / lost : NaN,
    ways: avg(kinds), wave: avg(wave), got: 60 * sum(L.map(o => o.got)) / T, fire: kills ? 100 * sum(L.map(o => o.ways['огонь'] || 0)) / kills : 0, rate: 60 * kills / T,
    fail: 100 * L.filter(o => !o.done).length / L.length,
  };
}
module.exports = { play, metrics, range, SKILL };

// ---------- Счёт ----------
if (require.main === module) {
  if (has('job')) { // кусок работы в отдельном процессе
    for (const j of JSON.parse(arg('job'))) for (const o of play(j)) process.stdout.write(JSON.stringify({ ...o, run: j.one ? 'level' : 'ten' }) + '\n');
  } else main();
}

async function main() {
  const levels = range(arg('levels', '1-20')), seeds = range(arg('seeds', '1-4')), skills = range(arg('skills', '0-2')), ten = has('no-ten') ? [] : range(arg('ten', '1-6')), pals = arg('pals')?.split(','), gifts = has('free') ? 'free' : has('gifts');
  const jobs = [];
  for (const seed of ten) for (const skill of skills) jobs.push({ skill, seed: 500 + seed, level: 1, secs: 640, one: false, pals, gifts });
  for (const seed of seeds) for (const level of levels) for (const skill of skills) jobs.push({ skill, seed, level, secs: 420, one: true, pals, gifts });
  const L = [], t0 = Date.now();
  await Promise.all(Array.from({ length: +arg('cpus', 4) }, async () => {
    while (jobs.length) {
      const part = jobs.splice(0, jobs[0].one ? 12 : 1);
      const out = await new Promise((ok, no) => {
        const c = spawn(process.execPath, [__filename, '--job', JSON.stringify(part), '--root', ROOT], { stdio: ['ignore', 'pipe', 'inherit'] });
        let s = ''; c.stdout.on('data', d => { s += d; }); c.on('close', code => (code ? no(new Error('робот упал: ' + code)) : ok(s)));
      });
      for (const l of out.split('\n')) if (l) L.push(JSON.parse(l));
    }
  }));
  if (arg('json')) require('node:fs').writeFileSync(arg('json'), L.map(o => JSON.stringify(o)).join('\n') + '\n');
  report(L);
  console.log(`\n${L.length} записей за ${((Date.now() - t0) / 1000).toFixed(0)} с`);
}

const f = (v, d = 1) => (v === v ? v.toFixed(d) : '—').padStart(7);
function report(L) {
  const lev = L.filter(o => o.run === 'level');
  const row = (name, q) => { const m = metrics(q); console.log(name.padEnd(16) + String(m.n).padStart(4) + f(m.time, 0) + f(m.quiet, 0) + f(m.gap) + f(m.gap9) + f(m.tail, 0) + f(m.sharp) + f(m.lost, 2) + f(m.near, 0) + f(m.ways) + f(m.wave, 2) + f(m.got) + f(m.fire, 0) + f(m.rate, 0) + f(m.fail, 0)); };
  console.log('                прог  время пауз%  долгая  90%   хвост  остро потери чуть%  способ  волна  бонус огонь%  в мин  не прош');
  for (const s of [...new Set(lev.map(o => o.skill))].sort()) {
    const q = lev.filter(o => o.skill === s), name = SKILL[s].name;
    const a = q.filter(o => !o.boss && o.level <= 12), b = q.filter(o => !o.boss && o.level > 12), c = q.filter(o => o.boss);
    if (a.length) row(name + ' 1–12', a);
    if (b.length) row(name + ' 13+', b);
    if (c.length) row(name + ' боссы', c);
  }
  if (has('by')) for (const l of [...new Set(lev.map(o => o.level))].sort((a, b) => a - b)) row('уровень ' + l + (lev.find(o => o.level === l).boss ? ' босс' : ''), lev.filter(o => o.level === l));
  const ten = L.filter(o => o.run === 'ten');
  if (!ten.length) return;
  console.log('\nПервые десять минут');
  for (const s of [...new Set(ten.map(o => o.skill))].sort()) {
    const runs = new Map();
    for (const o of ten.filter(q => q.skill === s)) runs.set(o.seed, [...(runs.get(o.seed) || []), o]);
    const all = [...runs.values()], news = all.map(r => { const t = {}; for (const o of r) for (const k in o.things) if (!(k in t)) t[k] = o.things[k]; return Object.values(t).sort((a, b) => a - b); });
    const wait = news.map((t, i) => { const end = Math.min(600, sum(all[i].map(o => o.t))), v = [...t.filter(x => x > 5 && x < end), end]; let m = 0, z = 5; for (const x of v) { m = Math.max(m, x - z); z = x; } return m; });
    const over = all.map(r => (r.some(o => o.over) ? sum(r.map(o => o.t)) : 640));
    console.log(`${SKILL[s].name}: прошёл уровней ${f(avg(all.map(r => r.filter(o => o.done).length)))}, потерял жизней ${f(avg(all.map(r => sum(r.map(o => o.lost)))))}, проиграл раньше 10 мин ${f(100 * avg(over.map(t => +(t < 600))), 0)}%` +
      `, нового в минуту ${f(avg(news.map(t => t.filter(x => x > 5).length)) / 10, 2)}, самое долгое без нового ${f(pct(wait, 0.5), 0)} с, оценка игры ${f(avg(all.map(r => r[r.length - 1].skillEnd ?? NaN)), 2)}`);
  }
}
