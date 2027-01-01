'use strict';
// Корабли пришельцев («Крушение», mine.js): у каждого свой характер и свой груз. Корабль — ярусы снизу вверх. В ярусе на цепях и
// канатах висят вещи (holds.js): бочки, бомбы, черепа, якоря — у каждого корабля своя коллекция, а посреди корабля одна огромная,
// ради которой он и плывёт. Размеры, места и длина подвесов каждый раз другие, но между вещами всегда пролезет мяч. Перебил подвесы —
// вещь рушится в море (pods.js). Раз за корабль бывает палуба — ряды во всю ширину (levelgen.js ROOMS). Под вещами — пушки (guns.js).
// Здесь только чертёж: что где висит и из каких оно кирпичей. По одному сиду корабль всегда тот же.
(function (AK) {
  const { U, P, LevelGen: LG } = AK, { clamp } = U;
  const { Holds } = AK;
  const BEAM = { gap: 46, wide: 11, hp: 2 }, GUN = 12.5;               // подвес: самый короткий, толщина, прочность; пушка: радиус (px исходного размера, × q)
  const FEW = 3, SHAFT = [44, 54], EDGE = 6, SLIT = 40;                         // вещь не мельче стольких кирпичей; px: между вещами — на компьютере и на телефоне; до стенки; уже такого щель у стенки не оставляем
  const { hsl } = U;

  // risk — насколько опасен, 1…3: от этого награда (prize); set — что на нём висит, star — крупная вещь посреди корабля; rope — на чём
  // висит: chain, rope, gut, brass (fleet-draw.js); hues — краски вещей, metal — цвет оковки; fill(role, pick) — что за кирпич на этом
  // месте (роли — holds.js, знаки — levelgen.js); decks — какие палубы; guns — под сколькими вещами из десяти стоят пушки, rest — как часто
  // стреляют, с; salvo — сколько сразу; solo — всё висит на одной цепи и качается; live — живой (flesh.js); dark — внутри темно; hue, spread — краски палуб; hull —
  // оттенок корпуса; lamp — его огней
  const KINDS = {
    freighter: { risk: 1, name: 'Freighter', hint: 'The holds are full of gold', hue: 0.07, spread: 0.1, hull: [1.35, 1.05, 0.72], lamp: [1, 0.72, 0.25], guns: 4, rest: 9, decks: ['Racks', 'Storage', 'Walkways'],
      set: ['barrel', 'chest', 'vase', 'crate', 'barrel'], star: 'chest', rope: 'rope', hues: [0.065, 0.03, 0.095, 0.50], metal: [0.95, 0.72, 0.30],
      fill: (r, p) => (r === 'heart' ? '$' : r === 'mark' ? '$' : r === 'core' ? (p < 0.42 ? '$' : p < 0.58 ? 'c' : '+') : r === 'top' ? '=' : '+') },
    arsenal: { risk: 2, name: 'Arsenal', hint: 'Powder in every hold: one spark is enough', hue: 0.0, spread: 0.08, hull: [1.5, 0.78, 0.66], lamp: [1, 0.3, 0.15], guns: 6, rest: 6.5, decks: ['Charge Belt', 'Nozzle', 'Turbines'],
      set: ['bomb', 'torpedo', 'mine', 'bomb', 'torpedo'], star: 'mine', rope: 'chain', hues: [0.0, 0.97, 0.09, 0.60], metal: [0.62, 0.66, 0.74],
      fill: (r, p) => (r === 'heart' ? '*' : r === 'core' ? (p < 0.3 ? '*' : '=') : r === 'mark' ? '+' : r === 'rim' && p < 0.16 ? '*' : '+') },
    ironclad: { risk: 3, name: 'Ironclad', hint: 'Armoured from below. Cut the chains', hue: 0.58, spread: 0.06, hull: [0.82, 0.92, 1.05], lamp: [0.75, 0.9, 1], guns: 6, rest: 8, decks: ['Armour Belt', 'Frames', 'Shutters'],
      set: ['shield', 'helm', 'gear', 'shield', 'anchor'], star: 'anchor', rope: 'chain', hues: [0.58, 0.62, 0.54, 0.98], metal: [0.80, 0.84, 0.92],
      fill: (r, p) => (r === 'low' ? 'A' : r === 'heart' ? 'c' : r === 'eye' ? '*' : r === 'core' ? (p < 0.5 ? '%' : '=') : '=') },
    hive: { risk: 2, name: 'Incubator', hint: 'It is alive. Flesh, bone and mouths', hue: 0.92, spread: 0.1, hull: [1.0, 0.66, 0.80], lamp: [0.55, 1, 0.22], guns: 5, rest: 7.5, decks: [], live: true,
      set: ['maw', 'eye', 'stomach', 'cocoon'], star: 'heart', rope: 'gut',
      // путешествие внутрь тела (body.js): ярусы снизу вверх, в каждом — своя часть. star — орган во весь ярус, size — во сколько раз крупнее; side — что по бокам
      tour: [{ zone: 'skin', n: 2, set: ['cocoon', 'maw', 'eye'] }, { zone: 'stomach', star: 'belly', size: 1.25, side: ['eye', 'cocoon'] }, { zone: 'brood', n: 3, set: ['clutch'] }, { zone: 'lungs', star: 'lungs', size: 1.42, side: [] }, { zone: 'heart', star: 'heart', size: 1.36, side: [] }, { zone: 'brain', star: 'brain', size: 1.45, side: [] }], hues: [0.93, 0.88, 0.97, 0.80], metal: [0.80, 0.36, 0.52],
      fill: (r, p) => (r === 'core' || r === 'heart' || p < 0.3 ? 'r' : '+') },
    ghost: { risk: 2, name: 'Ghost Ship', hint: 'It comes and goes in the dark', hue: 0.72, spread: 0.1, hull: [0.85, 0.72, 1.3], lamp: [0.65, 0.45, 1], guns: 4, rest: 9, decks: ['Cloak', 'Portholes'], dark: true,
      set: ['skull', 'lantern', 'wheel', 'bell'], star: 'skull', rope: 'rope', hues: [0.72, 0.52, 0.66, 0.80], metal: [0.66, 0.60, 0.86], bone: true,
      fill: (r, p) => (r === 'eye' || r === 'heart' ? 'c' : r === 'tooth' ? '+' : p < 0.34 ? 'p' : p < 0.8 ? '+' : '=') },
    liner: { risk: 3, name: 'Glass Liner', hint: 'Brittle, but it bristles with guns', hue: 0.5, spread: 0.14, hull: [0.9, 1.15, 1.25], lamp: [0.5, 1, 1], guns: 10, rest: 5, salvo: 2, decks: ['Portholes', 'Racks'],
      set: ['gem', 'vase', 'lustre', 'hourglass', 'gem'], star: 'lustre', rope: 'brass', hues: [0.50, 0.56, 0.44, 0.90], metal: [0.96, 0.78, 0.40],
      fill: (r, p) => (r === 'heart' ? 'c' : r === 'mark' ? '+' : r === 'core' ? (p < 0.75 ? 'g' : 'c') : p < 0.5 ? 'g' : '+') },
    swing: { risk: 1, name: 'Pendulum', hint: 'One chain holds each hold. Catch it in the swing', hue: 0.12, spread: 0.2, hull: [1.1, 1.1, 0.8], lamp: [1, 0.9, 0.4], guns: 5, rest: 8, decks: ['Turbines', 'Shutters'], solo: true,
      set: ['moon', 'star', 'bell', 'hourglass', 'gear'], star: 'clock', rope: 'brass', hues: [0.12, 0.60, 0.08, 0.68], metal: [0.96, 0.80, 0.42],
      fill: (r, p) => (r === 'heart' ? (p < 0.5 ? '*' : 'c') : r === 'core' ? (p < 0.25 ? '*' : '+') : r === 'mark' ? '+' : '=') },
  };
  const NAMES = Object.keys(KINDS), EASY = ['freighter', 'arsenal', 'liner'];
  // Цвет кирпича по его месту в вещи: h — краска вещи
  const tone = (K, role, h) => (role === 'mark' ? K.metal : role === 'tooth' || (K.bone && (role === 'top' || role === 'core')) ? [0.86, 0.84, 0.92] : role === 'core' ? hsl((h + 0.045) % 1, 0.78, 0.60) : role === 'top' ? hsl(h, 0.66, 0.52) : role === 'low' ? hsl((h + 0.975) % 1, 0.74, 0.40) : hsl(h, 0.72, 0.46));

  // Живой корабль (flesh.js): цвет органа по роли и сколько ударов он держит
  const skin = (role, h, rng) => (role === 'sac' ? [0.50, 0.95, 0.22] : role === 'egg' ? [0.72, 0.92, 0.36] : role === 'tooth' ? [0.93, 0.89, 0.74] : role === 'eye' ? [0.93, 0.90, 0.70] : role === 'heart' ? [0.74, 0.13, 0.11] : role === 'mark' ? hsl(0.79, 0.42, 0.46) : hsl((h + rng.range(-0.03, 0.03) + 1) % 1, 0.46, role === 'low' ? 0.38 : role === 'core' ? 0.56 : 0.47));
  // Ткань клетки — что она сделает с мячом (flesh.js). Чем покрыты края и нутро органа, решают доли: [мышца, мякоть, кость, слизь, рот]
  const MIX = { cocoon: [3, 2, 2, 2, 1], maw: [3, 2, 2, 2, 0], eye: [3, 3, 2, 2, 0], stomach: [1, 3, 1, 3, 2], brain: [0, 6, 0, 2, 0], clutch: [0, 2, 1, 3, 1], heart: [5, 3, 3, 1, 0], belly: [3, 3, 1, 3, 1] }, TISSUES = ['muscle', 'meat', 'bone', 'slime', 'mouth'];
  const HP = { /* яйцо — 2: первый удар — вмятина и течь */ bubble: 1, tooth: 1, bone: 4, heart: 4, eye: 2, air: 2 }, MOUTHS = 2; // остальные — по три удара (у слизи первый сбивает слой); ртов на орган
  function tissue(organ, role, rng, was) {
    if (role === 'pipe') return 'bone'; if (organ === 'lungs') return 'air';
    const fix = { sac: 'bubble', egg: 'bubble', tooth: 'tooth', eye: 'eye', heart: { brain: 'nerve', maw: 'mouth' }[organ] || 'heart' }[role]; if (fix) return fix;
    const mix = role === 'mark' ? [1, 0, 0, 0, 2] : MIX[organ] || MIX.cocoon; let u = rng() * mix.reduce((a, b) => a + b, 0), i = 0; while (i < 4 && (u -= mix[i]) >= 0) i++;
    return TISSUES[i] === 'mouth' && was.filter(t => t === 'mouth').length >= MOUTHS ? 'muscle' : TISSUES[i];
  }
  const flesh = (organ, s, hue, rng, was) => { const t = tissue(organ, s.role, rng, was); was.push(t); return { flesh: s.role, tissue: t, hp: s.role === 'egg' ? 2 : HP[t] || 3, kind: t === 'muscle' || t === 'meat' || t === 'heart' ? 'regen' : 'strong', col: t === 'meat' ? organ === 'brain' ? hsl(0.93 + rng.range(-0.02, 0.03), 0.26, 0.66) : hsl((0.985 + rng.range(-0.02, 0.03)) % 1, 0.50, 0.62) : t === 'bone' ? [0.90, 0.85, 0.70] : t === 'nerve' ? [0.26, 0.44, 0.98] : t === 'mouth' ? [0.60, 0.17, 0.22] : skin(s.role, hue, rng) }; };
  // Пуповина, на которой висит орган: сама — живой орган. Держит половину того, что держат все его клетки вместе, поровну на каждую
  const CORD = { wide: 34, gap: 68, least: 6, most: 15 };                // толщина и длина, px; ударов на одну
  const cord = (w, h) => { const o = [], n = 7; for (const d of [1, -1]) for (let i = 0; i < n; i++) { const v = (d > 0 ? i : n - 1 - i) / (n - 1); o.push(d * w / 2 * (0.70 + 0.30 * Math.sin(Math.PI * v)), (v - 0.5) * h); } return o; };
  const ORGAN = 1.42;
  const TIERS = 3, MORE = 2, MOST = 5;                                  // ярусов у первого корабля; через сколько кораблей прибавляется ещё один; предел

  // Какой корабль идёт i-м. Первый — из понятных (или тот, что в ссылке: first), дальше все по разу, потом по новому кругу. skip — какого не брать
  function kind(seed, i, skip) {
    if (!i && AK.Body.from) return AK.Body.from.ship; // ещё раз — тот же живой корабль
    if (!i && AK.Fleet.first) return AK.Fleet.first;
    const lap = Math.floor(i / NAMES.length), rng = U.rng(U.seedFrom(seed, 'fleet' + lap)), list = NAMES.slice();
    for (let j = list.length - 1; j > 0; j--) { const k = rng.int(0, j); [list[j], list[k]] = [list[k], list[j]]; }
    if (!lap) { const j = list.findIndex(n => EASY.includes(n)); [list[0], list[j]] = [list[j], list[0]]; }
    const at = list[i % list.length];
    return at === skip ? list[(i + 1) % list.length] : at;
  }

  // Расставить вещи по ширине: между ними — шахты не уже SHAFT, остальное — как выпадет; щелей у стенок не оставляем
  function spread(list, A, B, min, rng) {
    const free = B - A - list.reduce((w, t) => w + t.w, 0) - min * (list.length - 1); if (free < 0) return false;
    const part = Array.from({ length: list.length + 1 }, (_, i) => (0.25 + rng()) * (i && i < list.length ? 1.5 : 1)), sum = part.reduce((a, b) => a + b, 0), gap = part.map((p, i) => p / sum * free + (i && i < list.length ? min : 0)), n = list.length;
    for (const [i, j] of [[0, 1], [n, n - 1]]) if (gap[i] < SLIT && n > 1) { gap[j] += gap[i]; gap[i] = 0; }
    let x = A + gap[0]; list.forEach((t, i) => { t.x = x + t.w / 2; x += t.w + gap[i + 1]; });
    return true;
  }
  // Что висит в ярусе: две-три вещи из мешка bag (пока не выпадут все, ни одна не повторится) или одна огромная и мелочь по бокам
  function load(K, C, rng, bag, star, first, Z) {
    const A = C.L + EDGE, B = C.R - EDGE, small = C.n > 8, min = SHAFT[small ? 0 : 1], s = small ? 0.94 : 1, next = () => { if (!bag.length) { bag.push(...K.set); for (let j = bag.length - 1; j > 0; j--) { const k = rng.int(0, j); [bag[j], bag[k]] = [bag[k], bag[j]]; } } return bag.pop(); };
    if (Z) bag = Z.set ? Z.set.flatMap(k => Array(Math.ceil(Z.n / Z.set.length)).fill(k)) : []; if (Z && !star) for (let j = bag.length - 1; j > 0; j--) { const k = rng.int(0, j); [bag[j], bag[k]] = [bag[k], bag[j]]; }
    if (star) {
      const big = Holds.make(Z ? Z.star : K.star, C, s * (Z ? Z.size : K.star === 'clock' ? 1.3 : 1.55), rng), flank = Z && (rng.chance(0.5) ? Z.side.slice().reverse() : Z.side), room = (B - A - big.w) / 2 - min, list = [big];
      for (const [i, d] of [-1, 1].entries()) { const name = Z ? flank[i] : next(); if (!name) continue; const t = Holds.make(name, C, s, rng), z = Math.min(0.95, (room - 4) / t.w); if (z > 0.55) { const q = Holds.make(name, C, s * z, rng); if (q.w < room && q.bricks.length > FEW) d < 0 ? list.unshift(q) : list.push(q); } }
      if (spread(list, A, B, min, rng)) return list;
      big.x = (A + B) / 2; return [big];
    }
    const n = Z ? Z.n : first ? 2 : rng.chance(0.5) ? 3 : 2, names = Array.from({ length: n }, next); if (first && !Z) for (let i = 0; i < n; i++) for (let j = 0; j < 9 && Holds.THINGS[names[i]].lugs.length < 2 && K.set.some(k => Holds.THINGS[k].lugs.length > 1); j++) names[i] = next(); // внизу первого — то, что висит на двух: сперва понять, как это
    for (let list = names; list.length; list = list.slice(1)) for (let z = list.length > 2 ? rng.range(0.84, 1) : list.length < 2 ? 1.5 : rng.range(1.12, 1.42); z > 0.6; z -= 0.07) { const t = list.map(k => Holds.make(k, C, s * z * (0.94 + 0.12 * rng()), rng)); if (t.every(q => q.bricks.length > FEW) && spread(t, A, B, min, rng)) return t; }
    return [];
  }

  // Чертёж корабля номер i: ярусы снизу вверх. h — высота яруса, px; bricks — кирпичи (y — от верха яруса), pods — вещи:
  // { name, x0, x1, y0, y1, hull: оболочка, hooks: [[x крюка, y, x петли, y]], beams: [номера подвесов], list: [номера кирпичей] }
  function plan(name, seed, i) {
    const K = KINDS[name], seedInt = U.seedFrom(seed, 'ship' + i + name), rng = U.rng(seedInt), C = LG.cells(), q = C.q, d = Math.min(1 + i, 10), bag = [];
    if (K.live && C.n > 8) { C.w *= ORGAN; C.row *= ORGAN; } // на большом поле клетки органов крупнее: мельче — их вдвое больше, и корабль не кончается
    const n = K.tour ? K.tour.length : Math.min(TIERS + Math.floor(i / MORE), MOST), star = n > 3 ? 2 : 1, hole = i && K.decks.length && rng.chance(0.6) ? (star + 1 + rng.int(0, Math.max(0, n - star - 2))) : -1, tiers = [];
    for (let t = 0; t < n; t++) {
      if (t === hole) { // палуба
        const hue = (K.hue + rng.range(-0.025, 0.025) + 1) % 1, D = LG.deck(rng.pick(K.decks), rng, d), pad = 26 * q;
        for (const s of D.specs) { const dy = pad - D.y0; s.y += dy; if (s.motion) { const m = s.motion = { ...s.motion }; if (m.type === 'orbit') m.cy += dy; } }
        tiers.push({ deck: true, h: D.y1 - D.y0 + pad, bricks: LG.harden(LG.dress(D.specs, seedInt + t, d, hue, K.spread * (rng.chance(0.5) ? 1 : -1))), pods: [] });
        continue;
      }
      const pods = [], specs = [], Z = K.tour?.[t]; let h = 0;
      for (const [c, T] of load(K, C, rng, bag, Z ? !!Z.star : t === star, !t, Z).entries()) {
        const drop = (K.live ? CORD.gap : BEAM.gap) * q * (K.solo ? 1.25 : 1) * (1 + 0.85 * rng()), hue = rng.pick(K.hues), at = (x, y) => [T.x + x, drop + y], pod = { name: T.name, x0: T.x - T.w / 2, x1: T.x + T.w / 2, y0: drop, y1: drop + T.h, hull: T.hull.map(([x, y]) => at(x, y)), hooks: [], list: [], beams: [], solo: !!K.solo };
        const was = []; for (const [j, s] of T.bricks.entries()) {
          const sign = K.fill(s.role, rng()), [kind, hp] = LG.SYM[sign], [x, y] = at(s.x, s.y); pod.list.push(specs.length);
          specs.push({ x, y, local: s.local, circle: s.circle || 0, ang: 0, key: [j, 40 + c], t: clamp(s.y / T.h, 0, 1), motion: null, kind, hp, role: s.role, col: tone(K, s.role, hue), ...(K.live ? flesh(T.name, s, hue, rng, was) : {}), ...(sign === 'A' ? { face: 'down' } : sign === '$' ? { food: true } : {}) });
        }
        const lugs = K.solo ? [[0, T.edge(0, -1) ?? T.lugs[0][1]]] : T.lugs;
        for (const [lx, ly] of lugs) { const [x, y] = at(lx, ly), y0 = 3; pod.hooks.push([x, y0, x, y]); pod.beams.push(specs.length); const sum = pod.list.reduce((n, i) => n + specs[i].hp, 0), near = Math.min(...lugs.filter(o => o[0] !== lx).map(o => Math.abs(o[0] - lx)), 1e3), own = Math.min(CORD.most, Math.max(CORD.least, Math.round(sum / 2 / lugs.length)));
          if (K.live) { specs.push({ beam: true, x, y: (y0 + y) / 2, local: cord(Math.min(CORD.wide * q, near * 0.90), y - y0 - 2), ang: 0, key: [90 + pod.beams.length, c], t: 0, motion: null, kind: 'strong', hp: own, plus: own - 3, flesh: 'cord', tissue: 'cord', col: [0.70, 0.15, 0.15] }); continue; }
          specs.push({ beam: true, x, y: (y0 + y) / 2, local: P.rect(BEAM.wide * q, y - y0 - 2), ang: 0, key: [90 + pod.beams.length, c], t: 0, motion: null, kind: 'strong', hp: (i ? BEAM.hp : 1) + (lugs.length < 2 && !K.solo ? 1 : 0), plus: 0 }); } // на первом корабле подвес — в один удар: сперва понять, как это
        let low = drop + T.h;
        if (rng() * 10 < K.guns && !Holds.THINGS[T.name].bare) for (const u of Holds.THINGS[T.name].guns || [0]) {
          const x = T.x + u * T.w / 2, y = drop + T.edge(u * T.w / 2, 1) + (GUN + 2) * q; pod.list.push(specs.length); low = Math.max(low, y + GUN * q);
          pod.hull = Holds.hull([...pod.hull, [x - GUN * q, y + GUN * 0.7 * q], [x + GUN * q, y + GUN * 0.7 * q], [x, y + GUN * q]]); specs.push({ gun: true, x, y, circle: GUN * q, local: P.ngon(16, GUN * q), ang: 0, key: [80 + u, c], t: 1, motion: null, kind: 'strong', hp: 2, plus: 0 });
        }
        h = Math.max(h, low + 8 * q); pods.push(pod);
      }
      const bricks = LG.dress(specs, seedInt + t, d, K.hue, K.spread);
      if (!K.live) LG.harden(bricks.filter(s => !s.beam && !s.gun)); // мягкое крепче не сделаешь
      tiers.push({ h, bricks, pods, zone: Z?.zone });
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

  AK.Fleet = { first: null, prize, fork, KINDS, NAMES, EASY, BEAM, GUN, SHAFT, kind, plan };
})(window.AK);
