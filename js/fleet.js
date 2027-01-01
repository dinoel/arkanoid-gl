'use strict';
// Корабли пришельцев («Крушение», mine.js): у каждого свой характер и свой груз. Корабль — ярусы снизу вверх. Чаще всего в ярусе
// два-три отсека, и каждый — цельный блок: висит на опорах под тем, что выше, а между отсеками — шахта, по которой мяч
// взлетает к опорам. Перебил опоры — отсек рушится в море (pods.js). Раз за корабль встречается палуба — ряды во всю ширину
// (levelgen.js ROOMS), её проламывают. Под отсеками — пушки (guns.js).
// Здесь только чертёж: какие кирпичи, опоры и пушки где стоят. По одному сиду корабль всегда тот же.
(function (AK) {
  const { U, P, LevelGen: LG } = AK;
  const BEAM = { gap: 46, wide: 16, inset: 14, hp: 2 }, GUN = 12.5;   // опора: сколько места над отсеком, толщина, от края отсека; пушка: радиус (px исходного размера, × q)
  const edge = (c, r, w, h) => c === 0 || r === 0 || c === w - 1 || r === h - 1;

  // risk — насколько опасен, 1…3: от этого награда (prize); fill(c, r, w, h, pick) — знак кирпича в клетке отсека (знаки — levelgen.js); decks — какие палубы; guns — на скольких отсеках из десяти стоят
  // пушки, rest — как часто стреляют, с; salvo — сколько сразу; solo — отсек висит на одной опоре и качается; dark — внутри темно; hue, spread — краски плит; hull — оттенок корпуса; lamp — его огней
  const KINDS = {
    freighter: { risk: 1, name: 'Freighter', hint: 'The holds are full of gold', hue: 0.07, spread: 0.1, hull: [1.35, 1.05, 0.72], lamp: [1, 0.72, 0.25], guns: 4, rest: 9, decks: ['Racks', 'Storage', 'Walkways'],
      fill: (c, r, w, h, pick) => (edge(c, r, w, h) ? (w < 3 && r === 1 ? '$' : '+') : pick < 0.5 ? '$' : pick < 0.8 ? 'c' : '=') },
    arsenal: { risk: 2, name: 'Arsenal', hint: 'Powder in every hold: one spark is enough', hue: 0.0, spread: 0.08, hull: [1.5, 0.78, 0.66], lamp: [1, 0.3, 0.15], guns: 7, rest: 6.5, decks: ['Charge Belt', 'Nozzle', 'Turbines'],
      fill: (c, r, w, h, pick) => (edge(c, r, w, h) ? (w < 3 && r === 1 && c === 0 ? '*' : '+') : (c + r) % 2 ? '*' : pick < 0.5 ? '*' : '=') },
    ironclad: { risk: 3, name: 'Ironclad', hint: 'Armoured from below. Cut the struts', hue: 0.58, spread: 0.06, hull: [0.82, 0.92, 1.05], lamp: [0.75, 0.9, 1], guns: 6, rest: 8, decks: ['Armour Belt', 'Frames', 'Shutters'],
      fill: (c, r, w, h) => (r === h - 1 ? 'A' : r === 0 ? '=' : '%') },
    hive: { risk: 2, name: 'Incubator', hint: 'Its wounds close. Drop it whole', hue: 0.3, spread: 0.12, hull: [0.72, 1.3, 0.85], lamp: [0.4, 1, 0.35], guns: 4, rest: 8.5, decks: ['Incubator', 'Lattice'],
      fill: (c, r, w, h, pick) => (edge(c, r, w, h) ? (pick < 0.45 ? 'r' : '+') : 'r') },
    ghost: { risk: 2, name: 'Ghost Ship', hint: 'It comes and goes in the dark', hue: 0.72, spread: 0.1, hull: [0.85, 0.72, 1.3], lamp: [0.65, 0.45, 1], guns: 4, rest: 9, decks: ['Cloak', 'Portholes'], dark: true,
      fill: (c, r, w, h, pick) => ((c + r) % 2 ? 'p' : pick < 0.6 ? '+' : '=') },
    liner: { risk: 3, name: 'Glass Liner', hint: 'Brittle, but it bristles with guns', hue: 0.5, spread: 0.14, hull: [0.9, 1.15, 1.25], lamp: [0.5, 1, 1], guns: 10, rest: 5, salvo: 2, decks: ['Portholes', 'Racks'],
      fill: (c, r, w, h, pick) => (edge(c, r, w, h) ? (pick < 0.5 ? 'g' : '+') : pick < 0.7 ? 'g' : 'c') },
    swing: { risk: 1, name: 'Pendulum', hint: 'One chain holds each hold. Catch it in the swing', hue: 0.12, spread: 0.2, hull: [1.1, 1.1, 0.8], lamp: [1, 0.9, 0.4], guns: 5, rest: 8, decks: ['Turbines', 'Shutters'], solo: true,
      fill: (c, r, w, h, pick) => (edge(c, r, w, h) ? '=' : pick < 0.4 ? '*' : '#') },
  };
  const NAMES = Object.keys(KINDS), EASY = ['freighter', 'arsenal', 'liner'];

  // Как отсеки стоят в ярусе: [с какой клетки, сколько клеток]; на телефоне в ряду восемь клеток, на компьютере — двенадцать
  const LAYOUT = {
    pair: [[[0, 3], [5, 3]], [[0, 5], [7, 5]]],
    core: [[[2, 4]], [[3, 6]]],
    trio: [[[0, 2], [3, 2], [6, 2]], [[0, 3], [4, 4], [9, 3]]],
    left: [[[0, 4], [5, 3]], [[0, 6], [8, 4]]],
    right: [[[0, 3], [4, 4]], [[0, 4], [6, 6]]],
  };
  const TIERS = 4, MORE = 2, MOST = 6;                                  // ярусов у первого корабля; через сколько кораблей прибавляется ещё один; предел

  // Какой корабль идёт i-м. Первый — из понятных (или тот, что в ссылке: first), дальше все по разу, потом по новому кругу. skip — какого не брать
  function kind(seed, i, skip) {
    if (!i && AK.Fleet.first) return AK.Fleet.first;
    const lap = Math.floor(i / NAMES.length), rng = U.rng(U.seedFrom(seed, 'fleet' + lap)), list = NAMES.slice();
    for (let j = list.length - 1; j > 0; j--) { const k = rng.int(0, j); [list[j], list[k]] = [list[k], list[j]]; }
    if (!lap) { const j = list.findIndex(n => EASY.includes(n)); [list[0], list[j]] = [list[j], list[0]]; }
    const at = list[i % list.length];
    return at === skip ? list[(i + 1) % list.length] : at;
  }

  // Чертёж корабля номер i: ярусы снизу вверх. h — высота яруса, px; bricks — кирпичи (y — от верха яруса), pods — отсеки:
  // { x0, x1, y0, y1, beams: [номера опор], list: [номера кирпичей] }
  function plan(name, seed, i) {
    const K = KINDS[name], seedInt = U.seedFrom(seed, 'ship' + i + name), rng = U.rng(seedInt), C = LG.cells(), small = C.n > 8 ? 1 : 0, q = C.q, d = Math.min(1 + i, 10);
    const n = Math.min(TIERS + Math.floor(i / MORE), MOST), hole = n > 4 || i ? 2 + rng.int(0, n - 4) : -1, tiers = [];
    let prev = null;
    for (let t = 0; t < n; t++) {
      const hue = (K.hue + rng.range(-0.025, 0.025) + 1) % 1, spread = K.spread * (rng.chance(0.5) ? 1 : -1);
      if (t === hole) { // палуба
        const D = LG.deck(rng.pick(K.decks), rng, d), pad = 26 * q;
        for (const s of D.specs) { const dy = pad - D.y0; s.y += dy; if (s.motion) { const m = s.motion = { ...s.motion }; if (m.type === 'orbit') m.cy += dy; } }
        tiers.push({ deck: true, h: D.y1 - D.y0 + pad, bricks: LG.harden(LG.dress(D.specs, seedInt + t, d, hue, spread)), pods: [] });
        prev = null; continue;
      }
      const forms = ['pair', 'trio', 'left', 'right', 'core'].filter(f => f !== prev), form = prev = t ? rng.pick(forms) : 'pair';
      const rows = (small ? 4 : 3) - (form === 'trio' && rng.chance(0.5) ? 1 : 0) + (K.solo && !small ? -1 : 0), gap = (K.solo ? 1.35 : 1) * BEAM.gap * q, h = gap + C.row * rows - (C.row - C.h), pods = [], specs = [];
      for (const [c0, w] of LAYOUT[form][small]) {
        const pick = Array.from({ length: rows * w }, () => rng()), sheet = Array.from({ length: rows }, (_, r) => Array.from({ length: w }, (_, c) => K.fill(c, r, w, rows, pick[r * w + c])).join(''));
        const x0 = C.L + C.w * c0, x1 = C.L + C.w * (c0 + w), pod = { x0, x1, y0: gap, y1: h, gap, list: [], beams: [], solo: !!K.solo };
        for (const s of LG.hold(sheet, c0, gap)) { pod.list.push(specs.length); specs.push(s); }
        const at = K.solo ? [(x0 + x1) / 2] : [x0 + BEAM.inset * q, x1 - BEAM.inset * q];
        for (const x of at) { pod.beams.push(specs.length); specs.push({ beam: true, x, y: gap / 2 + 1, local: P.rect(BEAM.wide * q, gap - 5), ang: 0, key: [90 + pod.beams.length, c0], t: 0, motion: null, kind: 'strong', hp: i ? BEAM.hp : 1, plus: 0 }); } // на первом корабле опора — в один удар: сперва понять, как это
        if (rng() * 10 < K.guns) { pod.list.push(specs.length); specs.push({ gun: true, x: (x0 + x1) / 2, y: h + (GUN + 4) * q, circle: GUN * q, local: P.ngon(16, GUN * q), ang: 0, key: [80, c0], t: 1, motion: null, kind: 'strong', hp: 2, plus: 0 }); }
        pods.push(pod);
      }
      const bricks = LG.dress(specs, seedInt + t, d, hue, spread);
      LG.harden(bricks.filter(s => !s.beam && !s.gun));
      tiers.push({ h, bricks, pods });
    }
    return tiers;
  }

  // За разбитый корабль: сколько жизней и бонусов
  const prize = name => ({ lives: KINDS[name].risk > 2 ? 2 : 1, gifts: KINDS[name].risk > 1 ? 2 : 0 });
  // Два корабля на выбор: тот, что шёл бы сам, и другой — опаснее или спокойнее его. last — только что разбитый
  function fork(seed, i, last) {
    const a = kind(seed, i, last), rng = U.rng(U.seedFrom(seed, 'fork' + i)), rest = NAMES.filter(n => n !== a && n !== last), other = rest.filter(n => KINDS[n].risk !== KINDS[a].risk), b = rng.pick(other.length ? other : rest);
    return [a, b].sort((p, q) => KINDS[p].risk - KINDS[q].risk).map(name => { const tiers = plan(name, seed, i); return { name, tiers, guns: tiers.reduce((n, t) => n + t.bricks.filter(s => s.gun).length, 0), ...prize(name) }; });
  }

  AK.Fleet = { first: null, prize, fork, KINDS, NAMES, EASY, LAYOUT, BEAM, GUN, kind, plan };
})(window.AK);
