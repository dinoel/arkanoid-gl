'use strict';
// Есть ли смысл пройти головоломку ещё раз — измеримая часть. Робот (tests/puzzle-bot.cjs) проходит каждую несколько раз, и
// партии сравниваются: какие удары что-то изменили и в каком порядке, как стояли детали в начале, сколько ушло времени.
//   node tools/replay.cjs [--only id,id] [--runs 6] [--root папка] [--same]
// --same — всё время авторская раскладка, как было до раздач. Столбцы: «тот же ход» — насколько похожи две партии (100 % — слово в слово), «начало» — сколько разных начальных раскладок
// на все партии, «кнопки» — доля полезных ударов, которые пришлись по лампам и ключам.
const path = require('node:path'), { spawn } = require('node:child_process');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i < 0 ? def : process.argv[i + 1]; };
const ROOT = path.resolve(arg('root', path.join(__dirname, '..')));
const place = k => (k.pz?.sky != null ? 'звезда' + k.pz.sky : k.pz?.bell != null ? 'колокол' + k.pz.bell : k.pz?.fires ? k.kind + k.pz.fires : k.kind) + (k.motion ? '' : '@' + Math.round((k.bx ?? k.x) / 40) + ',' + Math.round((k.by ?? k.y) / 40));

function one(id, seed) {
  const bot = require(path.join(ROOT, 'tests/puzzle-bot.cjs')), { game } = require(path.join(ROOT, 'tests/headless.cjs'));
  const i = game(1).Levels.findIndex(l => l.focus.id === id), log = [];
  let first = null, was = null, flips = '', press = 0;
  // как у игрока: первая партия — с авторской раскладкой, каждая следующая — после победы, с новой (js/deals.js)
  const n = seed - 1, r = bot.play(i, seed, 0.6, 320, { ...(n && !process.argv.includes('--same') ? { deal: seed * 7919, won: n } : {}), watch(G) {
    if (!G.focus || G.tower && G.bricks !== was?.src) was = null;
    if (!was) {
      const m = new Map(); for (const k of G.bricks) m.set(k, k.alive); was = m; was.src = G.bricks;
      first ??= G.bricks.map(k => `${k.kind}${k.pz?.lit ? 1 : 0}${k.gear?.n ?? ''}${Math.round(k.x / 6)},${Math.round(k.y / 6)},${Math.round(k.ang * 9)}`).join() + JSON.stringify(G.puzzle.code?.order || 0) + G.puzzle.portals.map(p => p.pair).join('') + (G.puzzle.salt ?? '');
    }
    for (const k of G.bricks) { const a = was.get(k); if (a && !k.alive && k.kind !== 'glass') { log.push(place(k)); if (k.kind === 'key') press++; } was.set(k, k.alive); }
    const f = Object.entries(G.puzzle?.flip || {}).filter(e => e[1]).map(e => e[0]).sort().join('') + (G.puzzle?.code ? '#' + G.puzzle.code.step : '');
    if (f !== flips) { log.push('→' + f); press++; flips = f; }
    for (log.seen ??= 0; log.seen < (G.puzzle?.trail?.length || 0); log.seen++) log.push(G.puzzle.trail[log.seen]);
  } });
  return { id, seed, log, first, press, stars: r.stars, time: r.time, shots: r.shots };
}
// Сколько общего у двух партий: самая длинная общая цепочка ударов по порядку
function alike(a, b) {
  if (!a.length && !b.length) return 1;
  let p = new Array(b.length + 1).fill(0);
  for (const x of a) { const q = [0]; b.forEach((y, j) => q.push(x === y ? p[j] + 1 : Math.max(p[j + 1], q[j]))); p = q; }
  return p[b.length] / Math.max(a.length, b.length);
}
if (arg('job')) { for (const [id, seed] of JSON.parse(arg('job'))) console.log(JSON.stringify(one(id, seed))); }
else (async () => {
  const { game } = require(path.join(ROOT, 'tests/headless.cjs')), ids = arg('only')?.split(',') || game(1).Levels.filter(l => !l.floors && !['cavalry', 'geode', 'disco'].includes(l.look) && l.focus.id !== 'lighthouse').map(l => l.focus.id);
  const jobs = ids.flatMap(id => Array.from({ length: +arg('runs', 6) }, (_, s) => [id, s + 1])), out = [];
  await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) { const part = jobs.splice(0, 3), c = spawn(process.execPath, [__filename, '--job', JSON.stringify(part), '--root', ROOT, ...(process.argv.includes('--same') ? ['--same'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] }); let s = ''; c.stdout.on('data', d => { s += d; }); await new Promise(ok => c.on('close', ok)); for (const l of s.split('\n')) if (l) out.push(JSON.parse(l)); } }));
  console.log('головоломка    побед  звёзд  время, с   удары      тот же ход  начало  кнопки');
  for (const id of ids) {
    const r = out.filter(o => o.id === id), n = r.length, avg = f => r.reduce((s, o) => s + f(o), 0) / n, range = f => `${Math.round(Math.min(...r.map(f)))}–${Math.round(Math.max(...r.map(f)))}`;
    let s = 0, c = 0; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { s += alike(r[i].log, r[j].log); c++; }
    console.log(id.padEnd(14), String(r.filter(o => o.stars).length + '/' + n).padStart(5), avg(o => o.stars).toFixed(1).padStart(6), range(o => o.time).padStart(9), range(o => o.shots).padStart(8), (100 * s / c).toFixed(0).padStart(11) + ' %', String(new Set(r.map(o => o.first)).size).padStart(7), (100 * avg(o => o.press / Math.max(1, o.log.length))).toFixed(0).padStart(6) + ' %');
  }
})();
module.exports = { alike };
