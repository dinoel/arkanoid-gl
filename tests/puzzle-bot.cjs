'use strict';
// Игрок для проверки головоломок: видит то же, что человек, — луч прицела, — и так же неточен. Перебирает углы,
// выбирает самое широкое окно к полезной цели и стреляет с ошибкой noise градусов. Ракетку водит под мяч.
// Что полезно на уровне — в value(): это и есть решение головоломки. Запуск руками:
//   node tests/puzzle-bot.cjs <номер или id головоломки> [партий] [ошибка °] [сколько раз уже пройдена]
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
  if (!k || (k.pair != null && !k.dark)) return 0; // нора, в которую ещё не летал, — тоже цель
  if (G.tower) return floor(G, b, p, k);
  if (id === 'battery') return aimGun(G, b, p);
  if (id === 'geode') return k.kind === 'boulder' ? 5 : k === f.gem ? 4 : { quartz: 3, explosive: 2, agate: 1, basalt: 0.5 }[k.kind] || 0;
  if (id === 'disco') return dance(G, k);
  if (id === 'pinball') return juggle(G, b, p);
  if (p.chain) { const n = p.chain.filter(c => c.k.kind === 'heart' || c.k.pz?.star).length; return n ? 2 + n : 0; }
  if (k === f.gem) return 4;
  if (SMART[id]) return SMART[id](G, b, p, k);
  if (id === 'echo' && k.kind === 'heart' && f.gem.alive && f.hearts.filter(h => h.alive).length === 1) return 0; // последнее — после кристалла
  if (id === 'printers' && k.gear) return k.kind === 'maker' ? 4 : 1; // напечатанное — чтобы успеть вторым ударом
  if (k.kind === 'heart') return 3;
  if (k.kind === 'key') return 3;
  if (k.kind === 'gong') { // не видно ничего нужного — к гонгу, у которого был давнее всего
    const E = G.puzzle.echo, seen = E.seen ||= [0, 0, 0];
    if (E.last && E.mark !== E.last) { E.mark = E.last; seen[E.last.pz.tone] = G.levelTime; }
    return k === E.last ? 0 : 1 + 1 / (1 + seen[k.pz.tone]) + k.pz.tone * 1e-4;
  }
  if (k.kind !== 'switch') return 0;
  if (id === 'bells') return k.pz.bell === pz.code.order[pz.code.step] && !pz.code.done ? 3 : 0;
  if (id === 'dipper') return !pz.code.done && lightsOut(G)?.includes(k) ? 3 : 0;
  if (id === 'express') return 0;
  if (id === 'kraken') return pz.flip[k.pz.fires] ? 0 : 3;
  return 0;
}
// Головоломки, которые решает план (deals.js): что сделать следующим, знает переборщик
const last = G => G.focus.gem.alive && G.focus.hearts.filter(h => h.alive).length === 1; // последнее сердце — после кристалла
const heartsOf = G => G.focus.hearts.reduce((m, h, i) => m | (h.alive ? 1 << i : 0), 0);
const pushed = (p, type, id, dir) => p.push?.type === type && p.push.id === id && p.push.dir === dir && !p.push.stuck;
let D = null, plan = {}; // plan — запомненный ход: { key, move }
const next = (key, find) => (plan.key === key ? plan : plan = { key, move: find() }).move;
const SMART = {
  safe(G, b, p, k) {
    if (k.kind === 'heart') return last(G) ? 0 : 3;
    if (!p.push) return 0;
    const S = D.safe, bolts = G.puzzle.plan, s = { p: [0, 1, 2].map(i => G.puzzle.shove.bolts[i].pos), h: heartsOf(G), c: +G.focus.gem.alive };
    const m = next(S.key(s), () => D.first(s, S.key, q => S.moves(bolts, q), q => !q.h && !q.c) || D.first(s, S.key, q => S.moves(bolts, q), S.done));
    return m?.dir && pushed(p, 'bolt', m.bolt, m.dir) ? 3 : 0;
  },
  eclipse(G, b, p, k) {
    if (k.kind === 'heart') return last(G) ? 0 : 3;
    if (!p.push) return 0;
    const E = D.eclipse, W = G.puzzle.shove.wheels, s = { o: W.o.pos, i: W.i.pos, h: heartsOf(G) }, bad = G.puzzle.tired || 0;
    const m = next(E.key(s) + bad, () => D.first(s, E.key, q => E.moves(G.puzzle.plan, q), E.done));
    if (!m) return 0;
    if (m.wheel) return pushed(p, 'wheel', m.wheel, m.dir) ? 3 : 0;
    // сердце видно не отовсюду: подождать другого места, а потом — любой ход; вернулся сюда же — ждать дольше
    const wait = G.puzzle.wait ||= {}, q = wait[E.key(s)] ||= { n: 0, max: 6000 };
    if (++q.n > q.max + 400) { q.n = 0; q.max *= 4; }
    return q.n > q.max ? 1 : 0;
  },
  mirrors(G, b, p, k) {
    if (k.kind === 'heart' && last(G)) return 0;
    const M = D.mirrors, at = G.bricks.filter(q => q.pz?.flip), h = heartsOf(G), far = G.puzzle.far ||= M.table(G.puzzle.plan.slice(0, G.focus.hearts.length));
    const bit = q => 1 << (M.Y.findIndex(y => Math.abs(y - q.y) < 9) * 4 + M.X.findIndex(x => Math.abs(x - q.x) < 9)), face = q => Math.sin(D.lean(q)) < 0;
    let o = 0; for (const q of at) if (face(q)) o |= bit(q);
    let to = o; for (const q of p.flips || []) to ^= bit(q);
    const left = k.kind === 'heart' ? h & ~(1 << G.focus.hearts.indexOf(k)) : h;
    return k.kind === 'heart' ? 5 : far(to, left) < far(o, h) ? 3 : 0;
  },
  foundry(G, b, p) {
    if (p.push?.type !== 'tip') return 0;
    const F = D.foundry, C = G.bricks.filter(q => q.pz?.tip).sort((a, c) => a.y - c.y || a.x - c.x), t = C.reduce((m, q, i) => m | (Math.sin(D.lean(q)) < 0 ? 1 << i : 0), 0);
    const X = [126, 278, 442, 594], m = X.reduce((s, x, i) => s | (G.focus.hearts.some(q => q.alive && Math.abs(q.x - x) < 9) ? 1 << i : 0), 0);
    if (m >> F.form(t) & 1) return 0; // пусть нальётся
    const move = next(F.key({ t, m }), () => D.first({ t, m }, F.key, F.moves, F.done));
    return move && C[[1, 2, 4].indexOf(move.chute)] === p.push.k ? 3 : 0;
  },
  locks(G, b, p, k) {
    if (k.kind === 'heart') return last(G) ? 0 : 3;
    if (!k.pz?.weight || G.puzzle.flip.a) return 0;
    const at = [0, 1].map(i => G.bricks.filter(q => q.alive && q.pz?.pan === i && q.pz.weight)), m = next(at.map(a => a.map(q => q.pz.weight)).join('|'), () => D.scales(at.map(a => a.map(q => q.pz.weight))));
    return [m.a, m.b][k.pz.pan] >> at[k.pz.pan].indexOf(k) & 1 ? 3 : 0;
  },
  tailwind(G, b, p, k) { // средний вентилятор — туда, где на полках ещё лежат сердца
    if (k.kind === 'heart') return last(G) ? 0 : 3;
    if (p.push?.type !== 'vane') return 0;
    const need = [0, 2].filter(q => G.focus.hearts.some(h => h.alive && Math.abs(h.x - 366) > 100 && (h.x > 366) === (q === 0))), now = ((Math.round(k.gear.base / (Math.PI / 2)) % 4) + 4) % 4;
    if (!need.length || need.includes(now)) return 0;
    return need.includes((now + p.push.dir + 4) % 4) || (now + 2) % 4 === need[0] ? 2 : 0;
  },
  tides(G, b, p, k) {
    if (k.kind === 'heart') return last(G) ? 0 : 3;
    return k.kind === 'switch' && tide(G, b)?.lamp ? 3 : 0;
  },
  wormholes(G, b, p, k) {
    if (k.dark) return 2;
    if (k.kind === 'heart') return last(G) ? 0 : 3;
    // разведанными тоннелями — туда, откуда до сердца или кристалла ближе; -1 — двор
    const at = (x, y) => (y > 276 ? -1 : [142, 282, 424, 564].filter(q => x > q).length), here = at(b.x, b.y), [ex, ey] = p.path.slice(-2), end = at(ex, ey);
    if (!p.joints.length || end === here) return 0;
    const far = new Map(), dark = q => G.puzzle.portals.find(o => o.pair === 't' + q).dark;
    for (const h of [...G.focus.hearts, G.focus.gem]) if (h.alive && !(last(G) && h.kind === 'heart')) far.set(at(h.x, h.y), 0);
    for (let j = 0; j < 7; j++) G.puzzle.plan.forEach(([u, v], q) => { if (!dark(q)) for (const [m, n] of [[u, v], [v, u]]) if (far.has(n) && !(far.get(m) <= far.get(n) + 1)) far.set(m, far.get(n) + 1); });
    return (far.get(end) ?? 99) < (far.get(here) ?? 99) ? 1.5 : 0;
  },
};
// Приливы: куда дальше из той комнаты, где мяч
function tide(G, b) {
  const { floors, gem } = G.puzzle.plan, T = D.tides, s = { r: room(b), hi: +!!G.puzzle.flip.a, h: 0, gem };
  const at = floors.flatMap(f => f.rooms).sort((a, c) => a.i - c.i);
  let j = 0; for (const q of at) if (q.gem ? G.focus.gem.alive : G.focus.hearts[j++].alive) s.h |= 1 << q.i;
  return next(T.key(s), () => D.first(s, T.key, q => T.moves(floors, q), q => !q.h));
}
// Последний танец: золотое зеркальце — первым, в дыру — пока шкатулка заводится, потом выбить шестерню и — в дыру, в сердце
function dance(G, k) {
  const g = G.disco;
  if (k.kind === 'core') return 5;
  if (k.kind === 'gear') return 1 + 2 / g.gears[k.gear].hp; // выбить шестерню: сперва ту, что едва держится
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
  if (G.focus.id !== 'tides' || !tide(G, b)?.up) return null;
  const R = room(b);
  return [360 + G.puzzle.plan.floors[R].side * 100, [440, 310, 180][R]];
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
  // Сейф: мяч ходит между перегородками, целей не видно — наружу, туда, где луч уходит ниже всего
  if (!best && !stuck && G.focus.id === 'safe' && G.puzzle.idle > 7) for (let a = 0, low = b.y + 60; a < 360; a += 1.5) { F.trace(G, b, a * DEG, pv); const y = pv.path[pv.path.length - 1]; if (y > low) { low = y; best = { a, w: 1, v: 1, s: 1 }; } }
  return best;
}
// from — с какого этажа башни начать; watch(G) — после каждого кадра
// deal — раздача (0 — первая), won — сколько раз уже пройдена (deals.js)
function play(level, seed, noise = 0.6, secs = 200, { from = 0, watch, lives, only, deal = 0, won = deal ? 1 : 0, catcher = 14 } = {}) {
  const AK = game(seed, { water: false }), { G, Focus: F } = AK;
  AK.Deals.set(AK.Levels[level].focus.id, deal, won);
  Ropes = AK.Ropes; D = AK.Deals; D.lean = k => AK.Shove.lean(k, 0); plan = {};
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
    const b = G.balls.find(b => AK.Focus.loaded(G, b)) || G.balls.filter(b => !b.dead).sort((a, c) => a.y - c.y)[0], low = G.balls.filter(b => !b.stuck && b.vy > 0).sort((a, c) => c.y - a.y)[0];
    if (AK.Tower.busy(G)) { G.update(1 / 60); continue; }
    if (G.state === 'clear') return { stars: f.result.stars, time: G.levelTime, strokes: f.result.strokes, gem: f.result.gem, lives: G.lives, shots: f.result.shots, par: f.result.par, wide };
    if (G.lives <= 0 || G.state === 'over') return { stars: 0, time: G.levelTime, dead: true, left: f.hearts.filter(k => k.alive).length };
    G.input.x = b?.stuck ? goalX : low ? low.x + 10 * Math.sin(i * 0.05) : goalX;
    // Осколок шара: ловить серединой, если мяч подождёт; catcher — насколько игрок в этом ловок, px (null — не замечает)
    const shard = catcher != null && G.disco?.volley?.shots.find(s => s.still && !s.hit && !s.over);
    if (shard) {
      const V = AK.Disco.Volley, e = G.disco.volley, wait = (shard.at + shard.aim + V.LOCK + V.FLY - e.t) * e.beat, ball = low ? (G.paddle.y - low.y) / low.vy : 9;
      shard.miss ??= gauss() * catcher;
      if (ball > wait + 0.25 || Math.abs((low?.x ?? shard.x) - shard.x) < 20) G.input.x = shard.x + shard.miss;
    }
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
  const id = process.argv[2], [runs = 6, noise = 0.6, won = 1] = process.argv.slice(3).map(Number), n = +id || game(1).Levels.findIndex(l => l.focus.id === id) + 1;
  for (let seed = 1; seed <= runs; seed++) {
    const { wide, ...o } = play(n - 1, seed, noise, 300, { deal: (seed - 1) * 37, won: seed > 1 ? won : 0 });
    console.log(JSON.stringify({ ...o, time: Math.round(o.time) }));
  }
}
