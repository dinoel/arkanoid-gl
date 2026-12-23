'use strict';
// Игрок для проверки головоломок: видит то же, что человек, — луч прицела, — и так же неточен. Перебирает углы,
// выбирает самое широкое окно к полезной цели и стреляет с ошибкой noise градусов. Ракетку водит под мяч.
// Что полезно на уровне — в value(): это и есть решение головоломки. Запуск руками:
//   node tests/puzzle-bot.cjs <номер головоломки 1…12> [партий] [ошибка °]
const { game } = require('./headless.cjs');
const DEG = Math.PI / 180;
function lightsOut(G) { // какие звёзды осталось нажать
  const L = G.puzzle.code.lamps, n = L.length; let best = null;
  for (let m = 0; m < 1 << n; m++) {
    const lit = L.map(k => k.pz.lit);
    for (let i = 0; i < n; i++) if (m >> i & 1) for (let j = 0; j < n; j++) if (j === i || L[i].pz.links.includes(L[j].pz.sky)) lit[j] = !lit[j];
    if (lit.every(Boolean)) { const c = m.toString(2).split('1').length - 1; if (!best || c < best.c) best = { c, m }; }
  }
  return best && L.filter((k, i) => best.m >> i & 1);
}
function room(b) { return b.x < 76 || b.x > 644 || b.y > 478 ? 0 : b.y > 348 ? 1 : b.y > 218 ? 2 : 3; }
// Ценность цели для уровня; > 0 — стреляем
function value(G, b, p) {
  const k = p.target, f = G.focus, pz = G.puzzle, id = f.id;
  if (!k || k.pair != null) return 0;
  if (p.chain) { const n = p.chain.filter(c => c.k.kind === 'heart' || c.k.pz?.star).length; return n ? 2 + n : 0; }
  if (k === f.gem) return 4;
  if (k.kind === 'heart') return 3;
  if (k.kind === 'key') return 3;
  if (k.kind !== 'switch') return 0;
  if (id === 'mirrors') {
    const [l, r] = [-1, 1].map(s => f.hearts.some(h => h.alive && Math.sign(h.x - 360) === s && Math.abs(h.x - 360) > 200));
    return (pz.flip.a ? r && !l : l && !r) ? 2 : 0;
  }
  if (id === 'bells') return k.pz.bell === pz.code.order[pz.code.step] && !pz.code.done ? 3 : 0;
  if (id === 'dipper') return !pz.code.done && lightsOut(G)?.includes(k) ? 3 : 0;
  if (id === 'tides') {
    const R = room(b), hi = !!pz.flip.a;
    if (R === 0) return hi ? 0 : 3;
    if (R === 1) return hi && !f.hearts.some(h => h.alive && h.y > 348) ? 3 : 0;
    if (R === 2) return hi || f.gem.alive ? 0 : 3;
    const side = s => f.hearts.some(h => h.alive && h.y < 200 && Math.sign(h.x - 360) === s);
    return hi ? (!side(-1) && side(1) ? 3 : 0) : (!side(1) && side(-1) ? 3 : 0);
  }
  if (id === 'express') return 0;
  if (id === 'kraken') return pz.flip[k.pz.fires] ? 0 : 3;
  return 0;
}
// Пустые проёмы: куда лететь, если цели нет (Приливы: в открытую дверь)
function doorway(G, b) {
  if (G.focus.id !== 'tides') return null;
  const R = room(b), hi = !!G.puzzle.flip.a;
  if (R === 0 && hi) return [260, 440]; if (R === 1 && !hi) return [450, 300]; if (R === 2 && hi) return [270, 180];
  return null;
}
function scan(G, AK, b, stuck) {
  const F = AK.Focus, pv = {}, lo = stuck ? -90 - 70 : -180, hi = stuck ? -90 + 70 : 180, step = 1.5;
  let best = null, run = null;
  const val = a => { F.trace(G, b, a * DEG, pv); return value(G, b, pv); };
  const close = () => { if (!run) return; // уточняем края
    let a = run.a, z = run.z; for (let e = 0.75; e > 0.1; e /= 2) { if (val(a - e) === run.v) a -= e; if (val(z + e) === run.v) z += e; }
    const w = z - a; if (w > 0.4 && (!best || run.v * Math.min(w, 5) > best.s)) best = { a: (a + z) / 2, w, v: run.v, s: run.v * Math.min(w, 5) }; run = null; };
  for (let a = lo; a <= hi; a += step) { const v = val(a); if (run && run.v !== v) close(); if (v > 0) { if (!run) run = { a, z: a, v }; run.z = a; } }
  close();
  if (!best) { const d = doorway(G, b); if (d) { const a = Math.atan2(d[1] - b.y, d[0] - b.x), D = Math.hypot(d[0] - b.x, d[1] - b.y); if ((!stuck || Math.abs(a / DEG + 90) < 70) && F.trace(G, b, a, pv) > D) best = { a: a / DEG, w: 3, v: 1, s: 1, way: true }; } }
  return best;
}
function play(level, seed, noise = 0.6, secs = 200) {
  const AK = game(seed, { water: false }), { G, Focus: F } = AK;
  G.newGame(seed, false, AK.Puzzle.levelOf(level), 'puzzle');
  let s = seed * 7919; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd());
  let wait = 0, tries = 0, goalX = 360, shots = 0, wide = [];
  const f = G.focus;
  for (let i = 0; i < secs * 60; i++) {
    const b = G.balls.filter(b => !b.dead).sort((a, c) => a.y - c.y)[0], low = G.balls.filter(b => !b.stuck && b.vy > 0).sort((a, c) => c.y - a.y)[0];
    if (G.state === 'clear') return { stars: f.result.stars, time: G.levelTime, strokes: f.result.strokes, gem: f.result.gem, lives: G.lives, shots, wide };
    if (G.lives <= 0 || G.state === 'over') return { stars: 0, time: G.levelTime, dead: true, left: f.hearts.filter(k => k.alive).length };
    G.input.x = b?.stuck ? goalX : low ? low.x + 10 * Math.sin(i * 0.05) : goalX;
    if (b && f.ready && !f.aim && i % 5 === 0 && (b.stuck ? wait > 20 : wait > 8)) {
      if (b.stuck && f.timed) { // держим и ждём просвета
        F.begin(G, 1); let hit = null;
        for (let j = 0; j < 40 && !(hit = scan(G, AK, b, true)); j++) for (let q = 0; q < 12; q++) G.update(1 / 60);
        const a = hit ? hit.a + gauss() * noise : -90 + 50 * (rnd() - 0.5);
        F.steer(f.aim, a * DEG); F.release(G); shots++; if (hit) wide.push(hit.w); wait = 0; continue;
      }
      const hit = scan(G, AK, b, b.stuck);
      if (hit) {
        F.begin(G, 1); F.steer(f.aim, (hit.a + gauss() * noise) * DEG);
        F.release(G); shots++; if (!hit.way) wide.push(hit.w); wait = 0;
      } else if (b.stuck) { goalX = 70 + 580 * rnd(); wait = 0; if (++tries > 12) { F.begin(G, 1); F.steer(f.aim, (-90 + 70 * (rnd() - 0.5)) * DEG); F.release(G); tries = 0; } }
    }
    wait++;
    G.update(1 / 60);
  }
  return { stars: 0, time: secs, timeout: true, left: f.hearts.filter(k => k.alive).length, gem: !f.gem.alive, at: G.balls.map(b => [b.x | 0, b.y | 0]) + '' };
}
module.exports = { play };
if (require.main === module) {
  const [n, runs = 6, noise = 0.6] = process.argv.slice(2).map(Number);
  for (let seed = 1; seed <= runs; seed++) {
    const { wide, ...o } = play(n - 1, seed, noise);
    console.log(JSON.stringify({ ...o, time: Math.round(o.time) }));
  }
}
