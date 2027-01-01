'use strict';
// Раздачи: головоломка после каждой победы складывается заново — другие места, другой порядок, другая комбинация, и
// с каждой победой чуть хитрее. Проиграл — раздача та же: её и надо одолеть. Первая раздача (salt 0) у всех одна.
// DEAL[id](rng, n, salt) — что заменить в описании уровня (levels.js); n — сколько раз уже пройдена. null — как у автора.
// par — за сколько прицельных бросков она решается (считает переборщик, + запас): уложился — точная победа.
// plan — то, что знает о раздаче робот (tests/puzzle-bot.cjs).
(function (AK) {
  const { U } = AK, CX = 360;
  const { bar, gem, ring, slide, shutter, wall, shelf, tilt, mirror, door, bomb, rad, gong, machine, chute, box } = AK.Parts;
  const DEAL = {}, list = {};
  const Deals = AK.Deals = { DEAL, list };
  const seedOf = (id, salt) => U.seedFrom(id, salt);
  Deals.of = id => list[id] || { won: 0, salt: 0, sharp: 0 };
  // Раздача уровня def: описание с заменами
  Deals.apply = def => {
    const id = def.focus?.id, make = DEAL[id];
    if (!make || def.dealt) return def;
    const { won, salt } = Deals.of(id);
    return { ...def, ...make(U.rng(seedOf(id, salt)), won, salt), dealt: true, deal: won };
  };
  const salted = () => 1 + Math.floor(Math.random() * 99999);
  // Победа: в следующий раз раздача другая. shots — сколько было бросков, par — норма. true — уложился
  Deals.won = (id, shots, par) => {
    if (!DEAL[id]) return false;
    const d = Deals.of(id), sharp = par > 0 && shots <= par;
    list[id] = { won: d.won + 1, salt: salted(), sharp: d.sharp + Number(sharp) };
    return sharp;
  };
  const count = v => (Number.isInteger(v) && v >= 0 && v < 1e6 ? v : 0);
  // Из записи; known(id) — головоломка уже пройдена раньше, чем появились раздачи: ей новая сразу
  Deals.load = (data, known = () => false) => {
    for (const id in DEAL) {
      const d = data?.[id];
      if (d) list[id] = { won: count(d.won), salt: count(d.salt), sharp: count(d.sharp) }; else if (known(id)) list[id] = { won: 1, salt: salted(), sharp: 0 }; else delete list[id];
    }
  };
  Deals.set = (id, salt, won = salt ? 1 : 0) => { list[id] = { won, salt, sharp: Deals.of(id).sharp }; };

  // ---------- Помощники ----------
  const shuffle = (rng, a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rng.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const both = f => [1, -1].flatMap(f);
  // Перебор в ширину: за сколько ходов самое меньшее из start прийти туда, где done. next(s) — куда можно за ход
  const LIMIT = 60000;
  function bfs(start, key, next, done) {
    let wave = [start];
    const seen = new Set([key(start)]);
    for (let cost = 0; wave.length; cost++) {
      const out = [];
      for (const s of wave) {
        if (done(s)) return cost;
        for (const q of next(s)) { const k = key(q); if (!seen.has(k)) { seen.add(k); out.push(q); } }
      }
      if (seen.size > LIMIT) return Infinity;
      wave = out;
    }
    return Infinity;
  }
  // Первый ход кратчайшего решения (для робота): next(s) → [{ to, move }]
  Deals.first = (start, key, next, done) => {
    if (done(start)) return null;
    let wave = [[start, null]];
    const seen = new Set([key(start)]);
    while (wave.length && seen.size < LIMIT) {
      const out = [];
      for (const [s, m] of wave) for (const { to, move } of next(s)) {
        const k = key(to);
        if (seen.has(k)) continue;
        if (done(to)) return m || move;
        seen.add(k); out.push([to, m || move]);
      }
      wave = out;
    }
    return null;
  };
  // Тянет раздачи, пока не выйдет такая, что решается за lo…hi ходов; не вышло — ближайшая
  function draw(make, lo, hi, tries = 160) {
    let best = null;
    for (let i = 0; i < tries || (!best && i < 9999); i++) {
      const d = make();
      if (!d || !Number.isFinite(d.cost)) continue;
      const off = d.cost < lo ? lo - d.cost : d.cost > hi ? d.cost - hi : 0;
      if (!best || off < best.off) best = { off, d };
      if (!off) break;
    }
    return best.d;
  }
  // Зеркально: слева то, что было справа
  const TURNED = { '<': '>', '>': '<' };
  function motionFlip(m) {
    if (m.type === 'slide') return { ...m, amp: -m.amp };
    if (m.type === 'liss') return { ...m, ax: -m.ax };
    if (m.type === 'swing') return { ...m, px: 2 * CX - m.px, a: -m.a };
    return m;
  }
  function flipX(parts) {
    return parts.map(p => {
      const q = { ...p };
      if (p.x != null && p.x !== 0) q.x = 2 * CX - p.x;
      if (p.ang) q.ang = -p.ang;
      if (p.sym) q.sym = TURNED[p.sym] || p.sym;
      if (p.motion) q.motion = motionFlip(p.motion);
      if (p.to) q.to = [2 * CX - p.to[0], p.to[1]];
      if (p.turn) q.turn = -p.turn;
      if (p.type === 'rotor') { q.w = -p.w; q.offset = Math.PI - (p.offset || 0); }
      if (p.type === 'bell') q.a = -p.a;
      if (p.type === 'train') { q.v = -p.v; q.gap = -p.gap; q.s0 = -(p.s0 || 0); }
      if (p.type === 'rock') q.pts = p.pts.reduce((o, _, i) => (i % 2 ? o : [2 * CX - p.pts[i], p.pts[i + 1], ...o]), []);
      if (p.type === 'wheel') { q.gaps = p.gaps.map(i => (p.n - i) % p.n); q.pos = -(p.pos || 0); }
      if (p.type === 'bolt') { q.cells = [...p.cells].reverse().join(''); q.pos = -(p.pos || 0); }
      if (p.type === 'scales') q.pans = [p.pans[1], p.pans[0]];
      if (p.type === 'machine') {
        if (p.gear === 'fan') { q.base = Math.PI - p.base; if (p.turn) q.turn = -p.turn; }
        if (p.blocks) q.blocks = p.blocks.map(([x, ...o]) => [2 * CX - x, ...o]);
      }
      return q;
    });
  }
  Deals.flipX = flipX;
  const maybeFlip = (rng, parts) => (rng.chance(0.5) ? flipX(parts) : parts);
  const flipRows = rows => rows.map(r => [...r].reverse().map(c => TURNED[c] || c).join(''));

  // ---------- Сейф: три засова (shove.js, bolt) ----------
  // Дыра над дырой над дырой — и к сердцу есть прямой путь. Засов ездит на клетку влево и вправо, упор — с торца.
  // state: p — где засовы, h — какие сердца целы, c — цел ли кристалл (он сидит в дыре и тоже её закрывает)
  const M = [2, 3, 4], PITCH = 58;
  const Safe = Deals.safe = {
    hole: (b, i, s, c) => { const ch = b[i].cells[M[i] + c - s.p[i]]; return ch === '.' ? 1 : ch === 'c' ? (s.c ? 2 : 1) : 0; },
    key: s => s.p.join() + s.h + s.c,
    done: s => !s.h,
    moves(b, s) {
      const out = [];
      for (let i = 0; i < 3; i++) for (const d of [-1, 1]) {
        if (Math.abs(s.p[i] + d) > 1) continue;
        const p = [...s.p]; p[i] += d;
        for (const id in b[i].link || {}) p[id] = U.clamp(p[id] + d * b[i].link[id], -1, 1);
        out.push({ to: { ...s, p }, move: { bolt: i, dir: d } });
      }
      for (const c of [-1, 0, 1]) {
        const see = [0, 1, 2].map(i => Safe.hole(b, i, s, c)), stop = see.findIndex(v => v !== 1);
        if (stop < 0 && s.h >> (c + 1) & 1) out.push({ to: { ...s, h: s.h & ~(1 << (c + 1)) }, move: { heart: c } });
        else if (stop >= 0 && see[stop] === 2) out.push({ to: { ...s, c: 0 }, move: { gem: true } });
      }
      return out;
    },
    cost: (b, s) => bfs(s, Safe.key, q => Safe.moves(b, q).map(m => m.to), Safe.done),
  };
  DEAL.safe = (rng, n) => {
    const d = draw(() => {
      const b = M.map((m, i) => {
        const cells = Array(2 * m + 1).fill('S'), at = shuffle(rng, i ? [-2, -1, 0, 1, 2] : [-1, 0, 1]);
        for (let j = 0, k = n < 2 && rng.chance(0.5) ? 2 : 1; j < k; j++) cells[m + at[j]] = '.';
        return { cells, pos: rng.int(-1, 1), at };
      });
      const own = 1 + rng.int(0, 1); b[own].cells[M[own] + b[own].at[2]] = 'c';
      if (n) { const i = rng.int(0, 2), j = (i + rng.int(1, 2)) % 3; b[i].link = { [j]: rng.chance(0.5) ? 1 : -1 }; } // ведёт только один: связь в обе стороны могла бы запереть засовы так, что не разведёшь
      const s = { p: b.map(q => q.pos), h: 7, c: 1 };
      return { b, cost: Safe.cost(b, s) };
    }, 6 + Math.min(n, 4), 7 + Math.min(n, 5));
    const parts = d.b.map((q, i) => ({ type: 'bolt', id: i, y: 330 - 34 * i, h: 28, pitch: PITCH, cells: q.cells.join(''), pos: q.pos, hue: 'abc'[i], link: q.link || null, legend: { c: { star: true } } }));
    return {
      par: d.cost + 1, plan: d.b,
      parts: [
        ...parts, ...[273, 331, 389, 447].map(x => wall(x - 6, 72, x + 6, 244)),
        ...[302, 360, 418].map(x => bar('H', x, 122, 40)),
        ...both(s => [bar('=', CX + s * 306, 104, 56), bar('g', CX + s * 244, 104, 56), bar('+', CX + s * 182, 104, 56), bar('g', CX + s * 306, 136, 56), bar('+', CX + s * 244, 136, 56), bar('=', CX + s * 306, 168, 56)]),
      ],
    };
  };

  // ---------- Созвездия ----------
  const chain = n => Array.from({ length: n - 1 }, (_, i) => [i, i + 1]);
  const SKY = [
    ['Big Dipper', [[80, 290], [185, 245], [275, 300], [365, 365], [385, 490], [545, 510], [585, 380]], [...chain(7), [3, 6]]],
    ['Cassiopeia', [[80, 300], [190, 450], [310, 320], [430, 480], [560, 340]], chain(5)],
    ['Orion', [[190, 262], [440, 275], [230, 400], [320, 385], [410, 370], [170, 530], [480, 510]], [[0, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]]],
    ['The Swan', [[455, 250], [350, 335], [215, 275], [500, 430], [250, 440], [140, 540]], [[0, 1], [1, 2], [1, 3], [1, 4], [4, 5]]],
    ['The Scorpion', [[90, 260], [170, 330], [265, 375], [355, 440], [440, 510], [555, 500], [590, 400]], chain(7)],
    ['The Crown', [[105, 290], [170, 410], [285, 490], [420, 490], [530, 410], [590, 290]], [...chain(6), [0, 5]]],
    ['The Starfish', [[330, 395], [330, 255], [470, 350], [425, 520], [235, 520], [190, 350]], [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5]]],
  ];
  Deals.SKY = SKY;
  const linksOf = (n, edges) => Array.from({ length: n }, (_, i) => edges.flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : [])));
  // Какие звёзды нажать, чтобы загорелись все (самое короткое решение), или null
  Deals.lights = (links, lit) => {
    const n = links.length, all = (1 << n) - 1, mask = links.map((l, i) => l.reduce((m, j) => m | 1 << j, 1 << i)), now = lit.reduce((m, v, i) => m | (v ? 1 << i : 0), 0);
    let best = null;
    for (let m = 0; m <= all; m++) {
      let s = now, c = 0;
      for (let i = 0; i < n; i++) if (m >> i & 1) { s ^= mask[i]; c++; }
      if (s === all && (!best || c < best.c)) best = { m, c };
    }
    return best && links.map((_, i) => i).filter(i => best.m >> i & 1);
  };
  DEAL.dipper = (rng, n, salt) => {
    if (!salt) return { par: 7, title: SKY[0][0] };
    const [title, at, edges] = rng.pick(SKY), links = linksOf(at.length, edges);
    const d = draw(() => {
      const lit = at.map(() => 1);
      for (const i of shuffle(rng, at.map((_, j) => j)).slice(0, rng.int(2, at.length - 1))) for (const j of [i, ...links[i]]) lit[j] ^= 1;
      return { lit, cost: Deals.lights(links, lit).length };
    }, Math.min(2 + (n > 1) + (n > 4), at.length - 3), Math.min(2 + n, 5));
    return {
      title, par: d.cost + 4, hue: 0.56 + 0.14 * rng(),
      parts: maybeFlip(rng, [
        ...at.map(([x, y], i) => ({ type: 'star', x, y, sky: i, links: links[i], lit: d.lit[i] })),
        wall(566, 72, 580, 160), bar('H', 642, 110), door(642, 153, 124, 'a', { group: 'a' }),
        { ...gem(360, 190), motion: slide(290, 0.8 + 0.1 * Math.min(n, 4), 6 * rng()), track: 'b' },
      ]),
    };
  };

  // ---------- Колокола ----------
  // Со второй раздачи нот на доске нет: башня сама вызванивает начало песенки, его надо повторить, потом — всю
  const ROPES = [[120, 0.34, 1.7], [235, 0.33, 1.2], [165, 0.4, 1.45], [285, 0.23, 1.1]], BELL_X = [110, 270, 450, 590];
  const apart = (a, b, d) => d - a[0] * Math.sin(a[1]) - b[0] * Math.sin(b[1]) > 72 || Math.min(Math.abs(a[0] * Math.cos(a[1]) - b[0]), Math.abs(b[0] * Math.cos(b[1]) - a[0])) > 62;
  const room = ([l, a, f], i) => [l, Math.min(a, i ? (i < 3 ? 1 : Math.asin(60 / l)) : Math.asin(41 / l)), f]; // крайним — не до стенки
  DEAL.bells = (rng, n, salt) => {
    if (!salt) return { par: 10 };
    let l = null;
    do l = shuffle(rng, ROPES).map(room); while (!l.every((r, i) => !i || apart(l[i - 1], r, BELL_X[i] - BELL_X[i - 1])));
    const who = shuffle(rng, [0, 1, 2, 3]), order = [], len = 5 + Math.min(n - 1, 3);
    while (order.length < len) { const q = rng.int(0, 3), m = order.length; if (m < 1 || q !== order[m - 1] || (rng.chance(0.4) && q !== order[m - 2])) order.push(q); }
    return {
      title: 'Play it by ear', hint: 'Listen to the tower and ring the same tune. Only aimed shots count', par: 3 + len + 5, hue: 0.05 + 0.14 * rng(),
      code: { order, rounds: [3, len], fires: 'a', tune: 'jingle', x: 360, y: 272 },
      parts: maybeFlip(rng, [
        ...shelf(221, 16, ['S', 70], ['v', 130], ['S', 280], ['.', 440], ['S', 590], ['v', 650], ['S', 704]), door(360, 221, 160, 'a', { group: 'a' }),
        ...BELL_X.map((x, i) => ({ type: 'bell', bell: who[i], x, y: 228, l: l[i][0], a: l[i][1], f: l[i][2] * (1 + 0.06 * Math.min(n, 4)), ph: 6 * rng(), w: 54 })),
        bar('H', 180, 120), bar('H', 540, 120),
        { ...gem(360, 152), motion: { type: 'swing', px: 360, py: 72, l: 80, a: 0.9, f: 2.1, ph: 0 } },
      ]),
    };
  };

  // ---------- Кротовины ----------
  // Шесть тоннелей между двором и пятью комнатами, каждый раз другие. Куда ведёт нора, не знаешь, пока не влетишь.
  // plan: тоннели как пары [где, где], −1 — двор
  const ROOM_X = [79, 219, 360, 501, 641], HOLE = 'abcdef';
  DEAL.wormholes = (rng, n) => {
    const third = n > 0; // третья нора во дворе, зато в одной из комнат — тупик
    let ends, pairs, far;
    for (;;) {
      ends = [-1, -1, ...(third ? [-1] : [])];
      const deg = [1, 1, 1, 1, 1];
      while (ends.length + deg.reduce((a, b) => a + b) < 12) { const i = rng.int(0, 4); if (deg[i] < 3) deg[i]++; }
      deg.forEach((d, i) => { for (let j = 0; j < d; j++) ends.push(i); });
      const s = shuffle(rng, ends);
      pairs = Array.from({ length: 6 }, (_, i) => [s[2 * i], s[2 * i + 1]]);
      if (pairs.some(([a, b]) => a === b)) continue;
      far = [Infinity, Infinity, Infinity, Infinity, Infinity];
      const near = i => (i < 0 ? 0 : far[i]);
      for (let k = 0; k < 6; k++) for (const [a, b] of pairs) { if (a >= 0) far[a] = Math.min(far[a], near(b) + 1); if (b >= 0) far[b] = Math.min(far[b], near(a) + 1); }
      if (Math.max(...far) < 9 && Math.max(...far) >= Math.min(3, 2 + n)) break;
    }
    const yard = shuffle(rng, third ? [[150, 470], [360, 540], [570, 470]] : [[180, 500], [540, 500]]);
    const slot = ROOM_X.map(x => shuffle(rng, [[x - 32, 106], [x + 32, 106], [x, 218]]));
    const used = [0, 0, 0, 0, 0]; let out = 0;
    const portals = pairs.flatMap((p, i) => p.map(r => { const [x, y] = r < 0 ? yard[out++] : slot[r][used[r]++]; return { type: 'portal', pair: 't' + i, x, y, r: 24, hue: HOLE[i], dark: true }; }));
    const deep = far.indexOf(Math.max(...far)), dull = n > 1 ? -1 : shuffle(rng, [0, 1, 2, 3, 4].filter(i => i !== deep))[0];
    const free = i => { const q = slot[i].slice(used[i]); return q.length ? q[0] : [ROOM_X[i], 162]; };
    return {
      par: 2 * (5 - (dull >= 0)) + 2 + 2 * n, plan: pairs,
      parts: [
        ...[149, 289, 431, 571].map(x => wall(x - 7, 72, x + 7, 262)),
        ...shelf(269, 16, ['S', 32], ['v', 88], ['S', 218], ['v', 274], ['S', 332], ['v', 388], ['S', 446], ['v', 502], ['S', 632], ['v', 688], ['S', 704]),
        ...portals,
        ...ROOM_X.flatMap((x, i) => { // сердце — на свободном месте комнаты; в самой далёкой ещё и кристалл
          const [hx, hy] = i === deep ? [x, 162] : free(i), g = i === deep ? free(i) : null;
          return [...(i === dull ? [] : [bar('H', hx, hy, 46)]), ...(g && g[1] !== 162 ? [{ ...gem(...g), w: 44 }] : g ? [{ ...gem(x, 190), w: 44 }] : [])];
        }),
      ],
    };
  };

  // ---------- Эхо ----------
  // Те же своды, но сердца каждый раз прячутся в других местах; пещера бывает и зеркальной
  const NICHE = [ // откуда слышно: сразу от ракетки, от первого гонга, от второго, от третьего (проверено прицелом)
    [[640, 430], [48, 430], [668, 372], [560, 430]], [[62, 298], [84, 318], [50, 280]], [[410, 112], [352, 100], [380, 148], [440, 150]], [[246, 104], [212, 124], [240, 172], [196, 132]],
  ];
  DEAL.echo = (rng, n, salt) => {
    const base = AK.Levels.find(l => l.focus.id === 'echo').parts;
    if (!salt) return { par: 11 };
    const spots = NICHE.map(q => rng.pick(q));
    return {
      par: 11, hue: 0.52 + 0.16 * rng(),
      parts: maybeFlip(rng, [
        ...base.filter(p => p.sym !== 'H' && !p.star).map(p => (p.motion ? { ...p, motion: { ...p.motion, fy: 1.7 + 0.25 * Math.min(n, 4) } } : p)),
        ...spots.map(([x, y]) => bar('H', x, y, 44)), gem(662, 108),
      ]),
    };
  };

  // ---------- Затмение: два колеса (shove.js, wheel) ----------
  // Кольца стоят, пока их не толкнёшь: удар в лопасть сбоку от оси проворачивает кольцо на зубец. Надо подвести
  // прорехи друг под друга. s: o, i — на сколько зубцов повёрнуты внешнее и внутреннее; h — что ещё бить
  const Ecl = Deals.eclipse = {
    N: 8, K: 6, y: 296,
    // внешняя прореха у зубца j (0 — нижний, дальше по часовой); внутренняя — у угла не дальше 16°
    open: (g, pos, j, n) => g.some(q => (((q + pos) % n) + n) % n === ((j % n) + n) % n),
    // доступна ли цель из прорехи j: сердце между кольцами — напротив неё, среднее — если внутренняя прореха рядом
    sees(p, s, j) {
      if (!Ecl.open(p.outer, s.o, j, 8)) return null;
      const ring2 = p.hearts.indexOf(j);
      if (ring2 >= 0 && s.h >> (ring2 + 1) & 1) return ring2 + 1;
      const near = [0, 1, 2, 3, 4, 5].find(q => Math.abs(((q * 60 - j * 45 + 540) % 360) - 180) <= 16);
      return near != null && Ecl.open(p.inner, s.i, near, 6) && s.h & 1 ? 0 : null;
    },
    DOORS: [0, 1, 7, 3, 5],
    key: s => (((s.o % 24) + 24) % 24) + ',' + (((s.i % 24) + 24) % 24) + ',' + s.h,
    done: s => !s.h,
    moves(p, s) {
      const out = [];
      for (const d of [-1, 1]) {
        out.push({ to: { ...s, o: s.o + d, i: s.i - (p.geared ? d : 0) }, move: { wheel: 'o', dir: d } });
        if (Ecl.DOORS.some(j => Ecl.open(p.outer, s.o, j, 8))) out.push({ to: { ...s, i: s.i + d, o: s.o - (p.geared ? d : 0) }, move: { wheel: 'i', dir: d } });
      }
      for (const j of Ecl.DOORS) { const t = Ecl.sees(p, s, j); if (t != null) out.push({ to: { ...s, h: s.h & ~(1 << t) }, move: { heart: t } }); }
      return out;
    },
    cost: (p, s) => bfs(s, Ecl.key, q => Ecl.moves(p, q).map(m => m.to), Ecl.done),
  };
  DEAL.eclipse = (rng, n) => {
    const d = draw(() => {
      const p = {
        outer: [rng.int(0, 7)], inner: n > 1 ? [rng.int(0, 5)] : shuffle(rng, [0, 1, 2, 3, 4, 5]).slice(0, 2),
        hearts: shuffle(rng, [1, 7, 3, 5]).slice(0, 3), geared: n > 0,
      };
      return { p, cost: Ecl.cost(p, { o: 0, i: 0, h: (2 << p.hearts.length) - 1 }) };
    }, 9 + Math.min(n, 3), 11 + Math.min(n, 4));
    const { p } = d, y = Ecl.y, spot = [1, 7, 3, 5, 0].filter(j => !p.hearts.includes(j)), at = (j, r) => { const a = Math.PI / 2 + j * Math.PI / 4; return [CX + r * Math.cos(a), y + r * Math.sin(a), a - Math.PI / 2]; };
    const [gx, gy, ga] = at(spot[0], 138);
    return {
      par: d.cost + 1, plan: p,
      parts: [
        { type: 'wheel', id: 'o', x: CX, y, r: 171, n: 8, len: 126, thick: 18, gaps: p.outer, hue: 'a', geared: p.geared ? 'i' : null },
        { type: 'wheel', id: 'i', x: CX, y, r: 94, n: 6, len: 94, thick: 18, gaps: p.inner, hue: 'c', geared: p.geared ? 'o' : null },
        bar('H', CX, y, 54, 30),
        ...p.hearts.map(j => { const [hx, hy, a] = at(j, 138); return { ...bar('H', hx, hy, 42, 24), ang: a }; }), { ...gem(gx, gy), w: 42, h: 24, ang: ga },
        ...both(s => [mirror(CX + s * 212, 100, 108, s * 22.5), bar('g', CX + s * 310, 98, 56), bar('+', CX + s * 310, 130, 56), bar('=', CX + s * 304, 330, 60), bar('g', CX + s * 304, 362, 60), bar('+', CX + s * 304, 394, 60)]),
      ],
    };
  };

  // ---------- Экспресс ----------
  // Удар по вагону по ходу подгоняет состав, навстречу — тормозит, а то и гонит назад; потом машинист берёт своё
  const TRAINS = ['SSHSHSHS', 'SSHSSHSH', 'SHSHSSHS', 'SSHSHSSH', 'SHSSHSHS'];
  DEAL.express = (rng, n) => {
    const cars = rng.pick(n > 1 ? ['SHSHSHSH', 'SHSHSHS', ...TRAINS] : TRAINS), v = 95 + 7 * Math.min(n, 5), side = rng.chance(0.5) ? 1 : -1, far = rng.chance(0.5) ? 1 : -1;
    return {
      par: [...cars].filter(c => c === 'H').length + 4, hue: 0.04 + 0.12 * rng(),
      parts: [
        { type: 'train', x: 360, y: 245, hl: 150, r: 112, v: v * side, gap: 62 * side, s0: 700 * rng(), len: 54, thick: 28, wagons: cars, track: 'a', clock: 'a' },
        tilt(273, 190, 172, -11.5), tilt(447, 190, 172, 11.5), ...shelf(305, 188, ['S', 312], ['.', 408], ['S', 532]),
        wall(188, 217, 202, 298), wall(518, 217, 532, 298),
        gem(360 + 78 * far, 248), bar('c', 360 - 78 * far, 248, 48),
        mirror(24, 580, 150, 90), mirror(696, 580, 150, 90),
        ...shelf(411, 16, ['S', 190], ['.', 280], ['S', 440], ['.', 530], ['S', 704]),
        ...both(s => [bar('g', CX + s * 40, 470, 72), bar('+', CX + s * 40, 502, 72)]),
      ],
    };
  };

  // ---------- Зеркала ----------
  // Каждое зеркало после броска поворачивается на другую диагональ (shove.js, flip): второй раз тем же путём не
  // пройти. s: o — биты поворота по рядам снизу вверх (1 — «/»), h — какие цели целы
  const MX = [150, 290, 430, 570], MY = [404, 254];
  const Mir = Deals.mirrors = {
    X: MX, Y: MY,
    // Бросок вверх под столбцом c: что собьёт и как после этого встанут зеркала. Цели: 'T0'…'T3' — трубы, 'L0', 'R0'… — ниши
    shot(s, c) {
      let o = s.o, r = 0, x = c, dx = 0, dy = 1;
      for (let i = 0; i < 7; i++) {
        const b = 1 << (r * 4 + x), slash = !!(o & b);
        o ^= b;
        if (dy) { dx = slash ? dy : -dy; dy = 0; } else { dy = slash ? dx : -dx; dx = 0; }
        x += dx; r += dy;
        if (x < 0 || x > 3) return { o, at: (x < 0 ? 'L' : 'R') + r };
        if (r > 1) return { o, at: 'T' + x };
        if (r < 0) return { o, at: '' };
      }
      return { o, at: '' };
    },
    key: s => s.o + ',' + s.h,
    // Сколько бросков осталось из любого положения: [зеркала][сердца]
    table(goals) {
      const H = 1 << goals.length, far = new Uint8Array(256 * H).fill(99);
      for (let o = 0; o < 256; o++) far[o * H] = 0;
      for (let go = true; go;) {
        go = false;
        for (let o = 0; o < 256; o++) for (let h = 1; h < H; h++) for (const { to } of Mir.moves(goals, { o, h })) if (far[to.o * H + to.h] + 1 < far[o * H + h]) { far[o * H + h] = far[to.o * H + to.h] + 1; go = true; }
      }
      return (o, h) => far[o * H + h];
    },
    moves: (goals, s) => [0, 1, 2, 3].map(c => { const q = Mir.shot(s, c), j = goals.indexOf(q.at); return { to: { o: q.o, h: j >= 0 ? s.h & ~(1 << j) : s.h }, move: { col: c } }; }),
    cost: (goals, s) => bfs(s, Mir.key, q => Mir.moves(goals, q).map(m => m.to), q => !q.h),
  };
  DEAL.mirrors = (rng, n) => {
    const d = draw(() => {
      const goals = shuffle(rng, ['T0', 'T1', 'T2', 'T3', 'L0', 'L1', 'R0', 'R1']).slice(0, n > 1 ? 5 : 4), o = rng.int(0, 255), hearts = goals.length - 1;
      return { goals, o, cost: Mir.cost(goals.slice(0, hearts), { o, h: (1 << hearts) - 1 }) };
    }, 5 + Math.min(n, 3), 6 + Math.min(n, 4));
    const cell = (g, j) => {
      const thing = (x, y, w, h) => (j < d.goals.length - 1 ? bar('H', x, y, w, h) : { ...gem(x, y), w, h });
      if (g[0] === 'T') { const x = MX[g[1]]; return [wall(x - 34, 72, x - 22, 196), wall(x + 22, 72, x + 34, 196), thing(x, 94, 38, 28)]; }
      const s = g[0] === 'L' ? -1 : 1, y = MY[g[1]], x = CX + s * 344, a = Math.min(x, x - s * 94), b = Math.max(x, x - s * 94);
      return [wall(a, y - 36, b, y - 24), wall(a, y + 24, b, y + 36), thing(x - s * 22, y, 34, 34)];
    };
    return {
      par: d.cost + 2, plan: d.goals,
      parts: [
        ...MY.flatMap((y, r) => MX.map((x, c) => { const up = d.o >> (r * 4 + c) & 1; return mirror(x, y, 78, up ? -45 : 45, { flip: true, turn: up ? Math.PI / 2 : -Math.PI / 2 }); })),
        ...d.goals.flatMap(cell),
      ],
    };
  };

  // ---------- Попутный ветер ----------
  // Удар в край вентилятора разворачивает его на четверть. Полки с сердцами каждый раз другие
  DEAL.tailwind = (rng, n) => {
    const sides = shuffle(rng, [[-1, 346], [1, 346], [-1, 250], [1, 250]]).slice(0, 3 + (n > 0)), base = rng.pick([0, 1, 2, 3]);
    const need = [0, 2].filter(q => sides.some(([s]) => (s > 0) === (q === 0))), off = (a, b) => Math.min((a - b + 4) % 4, (b - a + 4) % 4);
    // полки у каждой стены — на своей высоте, и лежат сердца на них то ближе к краю, то глубже
    const rise = {}; for (const s of [-1, 1]) for (const y of [346, 250]) rise[s + ',' + y] = rng.int(-1, 1) * 9;
    const turns = need.length > 1 ? Math.min(off(base, 0), off(base, 2)) + 2 : off(base, need[0]);
    return {
      par: sides.length + 1 + turns + 3,
      parts: maybeFlip(rng, [
        machine('fan', 360, 350, { base: base * Math.PI / 2, vane: true, len: 328, half: 94, acc: 2900 }),
        ...both(s => [346, 250].map(y => box('steel', CX + s * 278, y + 26 + rise[s + ',' + y], 132, 12))),
        ...sides.map(([s, y]) => bar('H', CX + s * rng.pick([252, 271, 290, 308]), y + rise[s + ',' + y], 60)),
        machine('fan', 46, 200, { base: 0, len: 290, half: 102, acc: 5000 }),
        bar('H', 372, 193, 60), box('steel', 372, 219, 170, 12),
        box('steel', 622, 150, 164, 12), gem(664, 108),
      ]),
    };
  };

  // ---------- Литейная ----------
  // Печь льёт сама, раз в несколько секунд. Жёлоб — как доска на бревне: ударил снизу под конец — он поднялся.
  // s: t — биты наклона (1 — верхний, 2 — левый, 4 — правый; стоит — влево), m — какие формы пусты
  const Fnd = Deals.foundry = {
    form: t => (t & 1 ? (t & 2 ? 0 : 1) : t & 4 ? 2 : 3), // верхний наклонён влево — лава слева, и так далее
    key: s => s.t + ',' + s.m,
    done: s => !s.m,
    pour: s => ({ t: s.t, m: s.m & ~(1 << Fnd.form(s.t)) }),
    moves: s => [1, 2, 4].map(b => ({ to: Fnd.pour({ t: s.t ^ b, m: s.m }), move: { chute: b } })),
    cost: s => bfs(Fnd.pour(s), Fnd.key, q => Fnd.moves(q).map(m => m.to), Fnd.done),
  };
  DEAL.foundry = (rng, n) => {
    const t = rng.int(0, 7), all = n > 2 || (n && rng.chance(0.5)) ? 15 : 15 & ~(1 << rng.int(0, 3)), side = n ? rng.int(-1, 1) : 0, tip = (x, y, len, deg, left) => ({ type: 'chute', x, y, len, ang: rad(left ? -deg : deg), turn: rad(left ? 2 * deg : -2 * deg), tip: true });
    return {
      par: Fnd.cost({ t, m: all }) + 2 + 1, plan: { all },
      parts: [
        machine('lava', 360, 106, { auto: Math.max(3.6, 5 - 0.3 * n), secs: 1.7 }),
        tip(360, 200, 200, 17, t & 1), tip(203, 300, 124, 20, t & 2), tip(517, 300, 124, 20, t & 4),
        ...[126, 278, 442, 594].flatMap((x, i) => [
          ...(all >> i & 1 ? [bar('H', x, 424), box('grate', x, 398, 64, 8), wall(x - 46, 380, x - 34, 452), wall(x + 34, 380, x + 46, 452), box('grate', x, 446, 64, 8)] : []),
        ]),
        tilt(64, 556, 96, -8), tilt(656, 556, 96, 8), bar('g', 58, 596, 70), bar('g', 662, 596, 70),
        { ...gem(360 + 270 * side, side ? 236 : 300), ...(n > 1 ? { motion: slide(side ? 22 : 34, 1.4, 6 * rng()), track: 'b' } : {}) },
      ],
    };
  };

  // ---------- Весы (id прежний — locks) ----------
  // Разбить гири так, чтобы чашки уравновесились: тогда посередине открыта дверь
  const sum = a => a.reduce((x, y) => x + y, 0);
  // Какие гири снять самым коротким способом: [слева, справа] масками
  Deals.scales = pans => {
    let best = null;
    const [A, B] = pans;
    for (let a = 0; a < 1 << A.length; a++) for (let b = 0; b < 1 << B.length; b++) {
      const c = sum([...(a.toString(2) + b.toString(2))].map(Number));
      if ((!best || c < best.c) && sum(A.filter((_, i) => !(a >> i & 1))) === sum(B.filter((_, i) => !(b >> i & 1)))) best = { c, a, b };
    }
    return best;
  };
  DEAL.locks = (rng, n) => {
    const d = draw(() => {
      const k = 3, p = [0, 1].map(() => shuffle(rng, [1, 2, 3, 4, 5, 6]).slice(0, k));
      return { p, cost: sum(p[0]) === sum(p[1]) ? 0 : Deals.scales(p).c };
    }, 2 + (n > 1), 3);
    const f = 1.35 + 0.1 * Math.min(n, 5);
    return {
      par: d.cost + 2 + 3, plan: d.p,
      parts: [
        { type: 'scales', x: 360, y: 142, arm: 232, drop: 158, pans: d.p },
        wall(251, 72, 265, 262), wall(455, 72, 469, 262), door(360, 255, 190, 'a', { group: 'a' }),
        bar('H', 320, 172), bar('H', 400, 172), gem(360, 104), shutter(360, 214, 64, 42, 1.95, 0.6, 'b'),
        shutter(128, 520, 68, 53, f, 2.4 * rng(), 'b'), shutter(592, 520, 68, 53, f, 3 + 2.4 * rng(), 'a'),
        shutter(360, 472, 120, 150, 1.12, 6 * rng(), 'c'),
        bar('g', 320, 338, 70), bar('g', 400, 338, 70), bar('+', 360, 372, 70),
      ],
    };
  };

  // ---------- Остальные: те же правила, другая партия ----------
  DEAL.twins = (rng, n, salt) => {
    const near = n > 2 ? 7 : 6, cell = () => rng.pick(['g', '+', '=']);
    const w = salt ? [rng.range(0.68, 0.92), rng.range(0.8, 1.05), rng.range(1, 1.25 + 0.08 * Math.min(n, 4))].map(v => (rng.chance(0.5) ? v : -v)) : [0.79, -0.97, 1.18];
    const own = (r, id) => ({ ...r, clock: id, offset: salt ? 6 * rng() : 0 });
    return {
      par: 6, ...(salt ? { hue: 0.42 + 0.2 * rng() } : {}),
      parts: [
        own(ring(187, 284, 119, salt ? 5 + rng.int(0, 1) : 6, near === 7 ? 76 : 70, w[0], 'a'), 'a'),
        own(ring(533, 284, 119, salt ? 5 + rng.int(0, 1) : 6, near === 7 ? 76 : 70, w[1], 'c'), 'c'),
        ...[187, 533].flatMap(x => [
          bar('H', x, 284, 54, 30), bar('g', x, 233, 64, 18), bar('g', x, 335, 64, 18),
          bar('+', x - 61, 284, 26, 34), bar('+', x + 61, 284, 26, 34),
        ]),
        own(ring(360, 513, 76, salt ? 3 + rng.int(0, 1) : 4, 59, w[2], 'b'), 'b'), gem(360, 513),
        ...both(s => [
          bar(salt ? cell() : '=', CX + s * 243, 466, 70, 22), bar('g', CX + s * 168, 466, 66, 22),
          bar('g', CX + s * 204, 494, 70, 22), bar('c', CX + s * 280, 494, 64, 22),
        ]),
      ],
    };
  };
  DEAL.fuse = (rng, n, salt) => {
    if (!salt) return { par: 7 };
    const at = [80, 226, 360, 494, 640], star = rng.int(0, 4), f = 1 + 0.07 * Math.min(n, 5), low = rng.chance(0.5);
    return {
      par: 7, hue: rng.chance(0.5) ? 0.04 * rng() : 0.93 + 0.06 * rng(),
      parts: maybeFlip(rng, [
        ...shelf(204, 16, ['S', 704]), ...[153, 298, 422, 567].map(x => wall(x - 8, 72, x + 8, 197)),
        ...at.map((x, i) => (i === star ? gem(x, 118) : bar('H', x, 118))), ...at.map(x => bar('*', x, 176)),
        bomb(153, 240, { motion: slide(96, f * rng.range(0.75, 1), 6 * rng()), track: 'b' }),
        bomb(360, 304), { type: 'rotor', x: 360, y: 304, r: 62, n: 2, len: 44, thick: 20, w: 0.75 * f * (low ? 1 : -1), kind: 'explosive', regrow: 4 },
        { ...ring(360, 304, 62, 2, 44, 0.75 * f * (low ? 1 : -1), 'c'), offset: Math.PI / 2 },
        bomb(567, 240, { motion: slide(96, f * rng.range(0.6, 0.85), 6 * rng()), track: 'b' }),
        ...shelf(276, 456, ['S', 704]),
        bomb(570, 312, { motion: slide(90, f * rng.range(1, 1.25), 6 * rng()), track: 'a' }),
      ]),
    };
  };
  // Приливы: этаж складывается из полки с проёмом и воротами, лампы у стены и залов по бокам.
  // plan.floors: { up — при какой воде открыт вход (1 — голубая), rooms: [{ s — где зал (−1 слева), wet — при какой открыт, what }] }
  const Tid = Deals.tides = {
    key: s => s.r + ',' + s.hi + ',' + s.h,
    done: s => !(s.h & ~s.gem),
    moves(p, s) {
      const out = [{ to: { ...s, hi: 1 - s.hi }, move: { lamp: true } }], up = p[s.r];
      if (up && up.up === s.hi) out.push({ to: { ...s, r: s.r + 1 }, move: { up: true } });
      if (s.r) for (const q of p[s.r - 1].rooms) if (q.wet === s.hi && s.h >> q.i & 1) out.push({ to: { ...s, h: s.h & ~(1 << q.i) }, move: { room: q } });
      if (s.r) out.push({ to: { ...s, r: 0 }, move: { down: true } });
      return out;
    },
    cost: (p, s) => bfs(s, Tid.key, q => Tid.moves(p, q).map(m => m.to), Tid.done),
  };
  DEAL.tides = (rng, n, salt) => {
    const TOP = [471, 341, 211], Y = [413, 283, 141], H = [116, 116, 138];
    const plan = salt ? [0, 1, 2].map(f => {
      const s = rng.chance(0.5) ? 1 : -1, wet = rng.int(0, 1), two = f === 2 || (n > 1 && f === 1);
      return { up: rng.int(0, 1), side: rng.chance(0.5) ? 1 : -1, rooms: two ? [{ s, wet }, { s: -s, wet: n > 2 && rng.chance(0.3) ? wet : 1 - wet }] : [{ s, wet }] };
    }) : [{ up: 1, side: -1, rooms: [{ s: -1, wet: 1 }] }, { up: 0, side: 1, rooms: [{ s: 1, wet: 0 }] }, { up: 1, side: -1, rooms: [{ s: -1, wet: 1 }, { s: 1, wet: 0 }] }];
    let i = 0;
    const star = salt ? rng.int(0, 1) : 1; // на каком этаже кристалл
    for (const [f, p] of plan.entries()) for (const q of p.rooms) { q.i = i++; q.gem = f === star && q === p.rooms[0]; }
    const g = 1 << plan[star].rooms[0].i, d = (x, y, w, blue, more) => door(x, y, w, blue ? 'a' : 'b', { group: 'a', ...(blue ? {} : { open: true }), ...more });
    return {
      par: Tid.cost(plan, { r: 0, hi: 0, h: (1 << i) - 1, gem: g }) + 2, plan: { floors: plan, gem: g }, ...(salt ? { hue: 0.44 + 0.14 * rng() } : {}),
      parts: [
        wall(76, 72, 90, 471), wall(630, 72, 644, 471), bar('L', 360, 590, 84, 30),
        ...plan.flatMap((p, f) => {
          const y = TOP[f] + 7, s = p.side, x = CX + s * 100, a = f ? 90 : 16, b = f ? 630 : 704; // проём со стороны s, ворота — с другой
          const run = s < 0 ? [['S', x - 50], ['.', x + 50], ['S', CX + 90], ['v', CX + 190], ['S', b]] : [['S', CX - 190], ['v', CX - 90], ['S', x - 50], ['.', x + 50], ['S', b]];
          const lamp = p.rooms.length > 1 ? bar('L', 360, f === 2 ? 88 : Y[f] - H[f] / 2 + 14, 60, 24) : bar('L', CX - p.rooms[0].s * 257, Y[f], 24, 60);
          return [
            ...shelf(y, a, ...run), d(x, y, 100, p.up), lamp,
            ...p.rooms.flatMap(q => [d(CX + q.s * 187, Y[f], 14, q.wet, { h: H[f] }), q.gem ? gem(CX + q.s * 234, Y[f] - (f === 2 ? 21 : 0)) : bar('H', CX + q.s * 235, Y[f] - (f === 2 ? 21 : 0))]),
          ];
        }),
      ],
    };
  };
  const author = id => AK.Levels.find(l => l.focus.id === id);
  // Кракен: щупальца машут по-своему, глаза гаснут быстрее
  DEAL.kraken = (rng, n, salt) => {
    if (!salt) return { par: 9 };
    const f = rng.range(1.25, 1.55) + 0.08 * Math.min(n, 4), a = rng.range(0.34, 0.46), ph = [6 * rng(), 6 * rng()], hold = Math.max(7.5, 10 - 0.5 * n);
    return {
      par: 9, hue: 0.38 + 0.18 * rng(),
      legend: { L: { kind: 'switch', fires: 'a', hold }, R: { kind: 'switch', fires: 'b', hold } },
      parts: maybeFlip(rng, author('kraken').parts.map(p => (p.motion ? { ...p, motion: { ...p.motion, a, f, ph: ph[p.motion.px > CX ? 1 : 0] } } : p))),
    };
  };
  // Типография: кто что печатает. Каждую стену над колонной держит один принтер или оба, а щит каждого — у соседа
  DEAL.printers = (rng, n, salt) => {
    if (!salt) return { par: 14 };
    const X = [232, 360, 488], mode = shuffle(rng, n > 1 ? [1, 2, 3] : [1, 2, rng.int(1, 2)]), redo = Math.max(5, 5.8 - 0.2 * n);
    const walls = b => X.flatMap((x, i) => (mode[i] & b ? [[x, mode[i] === 3 ? (b === 1 ? 184 : 214) : rng.pick([184, 214]), 82, 16]] : []));
    const w = rng.range(0.9, 1.25) * (rng.chance(0.5) ? 1 : -1), y = rng.pick([392, 400, 410]);
    return {
      par: 14, hue: rng(),
      parts: maybeFlip(rng, [
        machine('maker', 66, 330, { hp: 2, tint: [0.25, 1, 0.85], redo, blocks: [...walls(1), [560, 330, 18, 76]] }),
        machine('maker', 654, 330, { hp: 2, tint: [1, 0.5, 0.8], redo, blocks: [...walls(2), [160, 330, 18, 76]] }),
        wall(16, 278, 172, 290), wall(16, 370, 172, 382), wall(548, 278, 704, 290), wall(548, 370, 704, 382),
        wall(177, 72, 189, 224), wall(274, 72, 318, 224), wall(402, 72, 446, 224), wall(531, 72, 543, 224),
        ...X.map(x => bar('H', x, 118)), ring(360, y, 74, rng.int(2, 3), 56, w, 'a'), gem(360, y),
      ]),
    };
  };
  DEAL.battery = (rng, n, salt) => {
    if (!salt) return { par: 11 };
    const f = 1 + 0.08 * Math.min(n, 5), v = rng.range(0.9, 1.15) * f, u = rng.range(0.85, 1.1) * f;
    return {
      par: 11, hue: 0.5 + 0.2 * rng(),
      parts: maybeFlip(rng, author('battery').parts.map(p => (!p.motion ? p : p.motion.type === 'liss' ? { ...p, motion: { ...p.motion, fy: 1.4 * v, py: 6 * rng() } } : { ...p, motion: slide(46, 1.1 * u, 6 * rng()) }))),
    };
  };
  // Пинбол: у какого сердца какой щит и где стоят бамперы
  const PINS = [[[150, 440], [570, 440], [360, 290]], [[190, 400], [540, 460], [360, 270]], [[150, 470], [560, 390], [350, 330]], [[230, 420], [490, 420], [360, 250]]];
  DEAL.pinball = (rng, n, salt) => {
    if (!salt) return { par: 20 };
    const pins = rng.pick(PINS), shields = shuffle(rng, n > 2 ? [2, 3, 3] : n > 1 ? [2, 2, 3] : [1, 2, 3]);
    return {
      par: Math.round(10 + 2.4 * (shields[0] + shields[1] + shields[2])), hue: 0.72 + 0.2 * rng(),
      parts: maybeFlip(rng, [
        ...pins.map(([x, y], i) => machine('bumper', x + 11 * rng.int(-1, 1), y + 11 * rng.int(-1, 1), { hue: i, r: 42, fires: 'abc'[i] })),
        { ...bar('H', 66, 200, 64, 28), shield: shields[0] }, wall(16, 246, 150, 260),
        { ...bar('H', 654, 200, 64, 28), shield: shields[1] }, wall(570, 246, 704, 260),
        { ...bar('H', 360, 108, 64, 28), shield: shields[2] },
        wall(300, 500, 312, 580), wall(408, 500, 420, 580), wall(300, 488, 420, 500), { ...door(360, 573, 96, 'c'), needs: 'abc' }, gem(360, 534),
      ]),
    };
  };
  // Маяк: башня бывает зеркальной, ключ от двери — под ней слева, справа или посередине, вертушка с кристаллом — быстрее
  DEAL.lighthouse = (rng, n, salt) => {
    if (!salt) return { par: 9 };
    const a = author('lighthouse'), flip = rng.chance(0.5), x = rng.pick([219, 246, 360, 420]), w = (0.9 + 0.12 * Math.min(n, 5)) * (rng.chance(0.5) ? 1 : -1);
    const parts = a.parts.map(p => (p.sym === 'K' ? { ...p, x } : p.type === 'rotor' ? { ...p, w } : p));
    return { par: 9, hue: rng(), rows: flip ? flipRows(a.rows) : a.rows, parts: flip ? flipX(parts) : parts };
  };
  // Часовая башня: первые четыре этажа — в любом порядке, солнце всегда последнее
  DEAL.clocktower = (rng, n, salt) => {
    if (!salt) return {};
    const { floors } = author('clocktower');
    return { floors: [...shuffle(rng, floors.slice(0, 4)), floors[4]] };
  };
})(window.AK);
