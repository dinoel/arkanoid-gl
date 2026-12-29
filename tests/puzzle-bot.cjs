'use strict';
// Игрок для проверки головоломок: видит то же, что человек, — луч прицела, — и так же неточен. Перебирает углы,
// выбирает самое широкое окно к полезной цели и стреляет с ошибкой noise градусов. Ракетку водит под мяч.
// Что полезно на уровне — в value(): это и есть решение головоломки. Запуск руками:
//   node tests/puzzle-bot.cjs <номер головоломки 1…18> [партий] [ошибка °]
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
  if (G.tower) return floor(G, b, p, k);
  if (id === 'battery') return aimGun(G, b, p);
  if (id === 'geode') return k.kind === 'boulder' ? 5 : k === f.gem ? 4 : { quartz: 3, explosive: 2, agate: 1, basalt: 0.5 }[k.kind] || 0;
  if (id === 'disco') return dance(G, k);
  if (id === 'pinball') return juggle(G, b, p);
  if (p.chain) { const n = p.chain.filter(c => c.k.kind === 'heart' || c.k.pz?.star).length; return n ? 2 + n : 0; }
  if (k === f.gem) return 4;
  if (id === 'echo' && k.kind === 'heart' && f.gem.alive && f.hearts.filter(h => h.alive).length === 1) return 0; // последнее — после кристалла
  if (id === 'printers' && k.gear) return k.kind === 'maker' ? 4 : 1; // напечатанное — чтобы успеть вторым ударом
  if (k.kind === 'heart') return 3;
  if (k.kind === 'key') return 3;
  if (k.kind === 'gong') { // пока не всё собрано — к гонгу повыше: из него видно больше
    if (k === G.puzzle.echo.last) return 0;
    const up = G.focus.gem.alive || f.hearts.some(h => h.alive && h.y < 200);
    return up ? 1 + k.pz.tone * 0.5 : k.pz.tone ? 0 : 1;
  }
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
  if (id === 'foundry') return pour(G, k);
  if (id === 'safe') return combo(G) === k.pz.fires ? 3 : 0;
  if (id === 'tailwind') { // средний вентилятор — туда, где на полках ещё лежат сердца
    const left = s => f.hearts.filter(h => h.alive && Math.sign(h.x - 366) === s && Math.abs(h.x - 366) > 100).length;
    return left(pz.flip.a ? -1 : 1) ? 0 : left(pz.flip.a ? 1 : -1) ? 2 : 0;
  }
  if (id === 'express') return 0;
  if (id === 'kraken') return pz.flip[k.pz.fires] ? 0 : 3;
  return 0;
}
// Последний танец: золотое зеркальце — первым, в дыру — пока шкатулка заводится, потом выбить зубья колеса и в просвет
function dance(G, k) {
  const g = G.disco;
  if (k.kind === 'core') return 5;
  if (k.kind === 'ringside') return g.open < 0.35 ? 3 : 0; // выбить зубья
  if (k.kind === 'hole') return g.now?.kind === 'breath' && !g.now.choke ? 6 : 0.4;
  if (k.kind !== 'mirrorlet') return 0;
  return !g.got && k.i === g.gold ? 5 : g.hp[k.i] === 1 ? 2 : 1;
}
// Батарея: снаряд — по сердцам и кристаллу, а если их не видно — в следующую пушку
function aimGun(G, b, p) {
  const nice = k => k.kind === 'heart' || k === G.focus.gem, n = (p.holes || []).filter(nice).length, guns = G.gears, here = b.grip ? guns.findIndex(g => g.ball === b) : -1;
  if ([...(p.holes || []), p.target].includes(G.focus.gem)) return 9;
  if (n || nice(p.target)) return 3 + n;
  return p.target.kind === 'cannon' && guns.indexOf(p.target.gear) === here + 1 ? 2 : 0;
}
// Пинбол: сердце, щит которого заряд пробьёт; нет такого — по бамперу, что виден, — зарядиться и смотреть оттуда
function juggle(G, b, p) {
  const k = p.target;
  if (k === G.focus.gem) return 4;
  if (k.kind === 'heart' && p.clear) return G.focus.gem.alive && G.goal === 1 ? 0 : 9; // последнее — после кристалла
  return p.volt > (b.volt || 0) && (b.volt > 0 || b.y > 700) ? 1 : 0;
}
// Литейная: какая форма наполнится при нынешнем крене; полна — кренить, пока лава не бежит по жёлобам
function pour(G, k) {
  const H = [...G.focus.hearts].sort((a, b) => a.x - b.x), to = (a, b) => H[a ? (b ? 2 : 3) : b ? 1 : 0].alive;
  const a = !!G.puzzle.flip.a, b = !!G.puzzle.flip.b, busy = G.gears.some(g => g.pour > 0 || g.drops?.some(d => d.y < 420));
  if (busy) return 0;
  if (to(a, b)) return k.pz.fires === 'c' ? 3 : 0;
  const next = to(a, !b) ? 'b' : 'a';
  return k.pz.fires === next ? 3 : 0;
}
// Сейф: ближайшая комбинация, при которой над живым сердцем есть сквозной проход; какую лампу жать (null — уже открыто)
function combo(G) {
  const P = G.gears.filter(g => g.type === 'press'), open = (g, n, x) => !g.bricks.some(k => k.alive && Math.abs(k.bx + g.dir * n * g.pitch - x) < -k.local[0] - 2);
  let best = null;
  for (let m = 0; m < 27; m++) {
    const add = [m % 3, (m / 3 | 0) % 3, m / 9 | 0], cost = add[0] + add[1] + add[2];
    if (best && cost >= best.cost) continue;
    if (G.focus.hearts.some(h => h.alive && P.every((g, i) => open(g, (g.n + add[i]) % g.steps, h.x)))) best = { cost, add };
  }
  if (!best || !best.cost) return null;
  return P[best.add.findIndex(Boolean)].k.pz.group;
}
// Часовая башня: бить туда, куда показывают уголки, а где они в темноте не видны — помнить лампы
let Ropes = null;
function floor(G, b, p, k) {
  const T = G.tower, rule = T.floors[T.n].rule, want = T.rule.marks(T);
  if (T.phase !== 'play' || !T.m.bs.born) return 0;
  const last = T.rule.done(T), end = last[0] === last[1] - 1; // остался один удар
  if (k === G.focus.gem) return T.egg || (T.blind > 0 && !end) || (T.stone > 0 && !end) ? 0 : 4;
  if (rule === 'angler' && T.blind <= 0) return k.pz?.hold && !G.puzzle.flip[k.pz.fires] ? 3 : 0;
  if (rule === 'gorgon' && T.stone > 0) return k.mini && !(T.round && G.focus.gem.alive) ? 3 : 0;
  if (rule === 'phoenix') {
    const rope = T.rule.next(T)?.rope;
    if (T.egg) { // горит — пережечь нужную верёвку, нет — зажечься о яйцо
      return !rope ? 0 : b.torch > 0 ? (Ropes.along(T.hangs, p.path)?.q === rope ? 5 : 0) : k === T.m.core ? 5 : 0;
    }
    if (rope && b.torch > 0) return Ropes.along(T.hangs, p.path)?.q === rope ? 5 : 0; // дорогу для яйца — заранее
    return k === T.m.core ? 3 : k.mini ? 1 : 0;
  }
  if (k.pz?.hold && rule === 'serpent') { const c = G.bricks.find(q => q.alive && q.pz?.treat && !q.ghost && q.y < 140 && q.x < 140); return (c || G.focus.gem?.alive) && !G.puzzle.flip.a ? 3 : 0; }
  // последний удар по этажу — после кристалла: назад не вернёшься
  return want.includes(k) && !k.tin ? 3 : 0;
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
// from — с какого этажа башни начать; watch(G) — после каждого кадра
function play(level, seed, noise = 0.6, secs = 200, { from = 0, watch, lives, only } = {}) {
  const AK = game(seed, { water: false }), { G, Focus: F } = AK;
  Ropes = AK.Ropes;
  AK.Tower.from = from ? { floor: from, gems: [] } : null;
  G.newGame(seed, false, AK.Puzzle.levelOf(level), 'puzzle');
  let s = seed * 7919; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd());
  let wait = 0, tries = 0, goalX = 360, shots = 0, wide = [];
  if (lives) G.lives = lives;
  const first = G.focus, hide = { x: null, t: 0 };
  for (let i = 0; i < secs * 60; i++) {
    const f = G.focus || first;
    watch?.(G);
    if (only && G.tower.n > from) return { stars: 1, time: G.levelTime, gem: G.tower.gems.length, lives: G.lives, shots, clean: f.clean };
    const b = G.balls.filter(b => !b.dead).sort((a, c) => a.y - c.y)[0], low = G.balls.filter(b => !b.stuck && b.vy > 0).sort((a, c) => c.y - a.y)[0];
    if (AK.Tower.busy(G)) { G.update(1 / 60); continue; }
    if (G.state === 'clear') return { stars: f.result.stars, time: G.levelTime, strokes: f.result.strokes, gem: f.result.gem, lives: G.lives, shots, wide };
    if (G.lives <= 0 || G.state === 'over') return { stars: 0, time: G.levelTime, dead: true, left: f.hearts.filter(k => k.alive).length };
    G.input.x = b?.stuck ? goalX : low ? low.x + 10 * Math.sin(i * 0.05) : goalX;
    // за зеркалом — пока мяч не близко
    const spots = AK.Tower.stand(G);
    if (spots.length) {
      const near = spots.reduce((a, x) => (Math.abs(x - G.paddle.x) < Math.abs(a - G.paddle.x) ? x : a));
      if (b?.stuck || !low || (G.paddle.y - low.y) / low.vy > Math.abs(low.x - near) / 900 + 0.25) G.input.x = near;
      if (b?.stuck) { wait = 0; if (++hide.t > 60 * 8) { goalX = near; hide.t = 0; wait = 30; } }
    }
    if (b && !(G.disco && b.grip) && f.ready && !f.aim && i % 5 === 0 && (b.stuck ? wait > 20 : wait > 8)) {
      if ((b.stuck || b.grip) && f.timed) { // держим и ждём просвета
        F.begin(G, 1); let hit = null;
        for (let j = 0; j < 40 && !(hit = scan(G, AK, b, b.stuck)); j++) for (let q = 0; q < 12; q++) G.update(1 / 60);
        const a = hit ? hit.a + gauss() * noise : -90 + 50 * (rnd() - 0.5);
        F.steer(f.aim, a * DEG); F.release(G); shots++; if (hit) wide.push(hit.w); wait = 0; continue;
      }
      // сигнал ещё бежит по проводу — как человек, зажать прицел (мир замер) и смотреть, что откроется
      const sent = G.puzzle.wires?.some(n => n.due > 0);
      if (sent) { F.begin(G, 1); while (G.puzzle.wires.some(n => n.due > 0)) G.update(1 / 60); f.aim = null; }
      const hit = scan(G, AK, b, b.stuck);
      if (hit) {
        F.begin(G, 1); F.steer(f.aim, (hit.a + gauss() * noise) * DEG);
        F.release(G); shots++; if (!hit.way) wide.push(hit.w); wait = 0;
      } else if (b.stuck) { goalX = 70 + 580 * rnd(); wait = 0; if (++tries > 12) { F.begin(G, 1); F.steer(f.aim, (-90 + 70 * (rnd() - 0.5)) * DEG); F.release(G); tries = 0; } }
    }
    wait++;
    G.update(1 / 60);
  }
  const f = G.focus || first;
  return { stars: 0, time: secs, timeout: true, left: f.hearts.filter(k => k.alive).length, gem: !f.gem?.alive, at: G.balls.map(b => [b.x | 0, b.y | 0]) + '' };
}
module.exports = { play };
if (require.main === module) {
  const [n, runs = 6, noise = 0.6] = process.argv.slice(2).map(Number);
  for (let seed = 1; seed <= runs; seed++) {
    const { wide, ...o } = play(n - 1, seed, noise);
    console.log(JSON.stringify({ ...o, time: Math.round(o.time) }));
  }
}
