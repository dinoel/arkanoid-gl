'use strict';
// Головоломки: ручные уровни (levels.js) и их механизмы. Уровень рисуется строками, как отсеки крушения
// (12 клеток в ряд), плюс детали, поставленные по координатам (parts). Механизмы:
//   портал — пара колец: мяч, влетевший в одно, вылетает из другого с той же скоростью;
//   ворота — пропускают мяч только в одну сторону (pass), с другой — отбивают;
//   переключатель — при ударе переключает свою группу (fires): двери открываются или закрываются,
//     моторы встают или трогаются, порталы гаснут или зажигаются; once — срабатывает один раз;
//   ключ — бьющийся кирпич: когда разбит последний ключ группы, она переключается насовсем;
//   дверь — неразбиваемая; открытая пропускает мяч;
//   мотор — у движущихся кирпичей группы свои часы: переключили — встали (или поехали);
//   сердце — цель: если на уровне есть сердца, он пройден, когда разбиты они, остальное — по желанию.
// Двери, переключатели и ворота неразбиваемые, как сталь (game.js: FIXED), и в счёт уровня не идут.
(function (AK) {
  const { P, U } = AK;
  // Сетка во всю ширину поля и от самого потолка: между стенкой и неразбиваемой деталью не остаётся щели,
  // в которой мяч мог бы застрять
  const L = 16, RX = 704, T = 72;
  const COLS = 12, CW = (RX - L) / COLS, ROW = 30, BH = 26, GAP = 4;
  const SW_COOL = 0.35;    // с, переключатель не срабатывает чаще
  const IDLE_T = 24;       // с без ударов по ракетке и кирпичам — двери открываются сами (мяч не заперт навсегда)
  const PORTAL_R = 22;     // px, радиус портала
  const PULL_W = 6;        // рад/с, как круто воронка доворачивает мяч у самого портала; к краю — до нуля
  // цвета групп: a — голубая, b — оранжевая, c — малиновая, d — салатовая
  const GROUP = { a: [0.25, 0.85, 1], b: [1, 0.6, 0.15], c: [1, 0.32, 0.85], d: [0.55, 1, 0.3] };
  const PASS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  // Знаки строк. Строчные d, x, k — те же дверь, переключатель и ключ группы b.
  const SYM = {
    '+': { kind: 'normal', hp: 1 }, '=': { kind: 'strong', hp: 2 }, '%': { kind: 'strong', hp: 3 },
    S: { kind: 'steel', hp: 1 }, '*': { kind: 'explosive', hp: 1 }, g: { kind: 'glass', hp: 1 },
    c: { kind: 'crystal', hp: 2 }, r: { kind: 'regen', hp: 2 }, p: { kind: 'phase', hp: 1 },
    H: { kind: 'heart', hp: 2 },
    D: { kind: 'door', group: 'a' }, X: { kind: 'switch', fires: 'a' }, K: { kind: 'key', hp: 1, fires: 'a' },
    d: { kind: 'door', group: 'b' }, x: { kind: 'switch', fires: 'b' }, k: { kind: 'key', hp: 1, fires: 'b' },
    '^': { kind: 'gate', pass: 'up' }, v: { kind: 'gate', pass: 'down' }, '<': { kind: 'gate', pass: 'left' }, '>': { kind: 'gate', pass: 'right' },
  };
  const MERGE = 'SDdv^<>';       // одинаковые соседи сливаются в одну длинную деталь
  const FIXED = { steel: 1, door: 1, switch: 1, gate: 1 };

  const cellX = c => L + CW * (c + 0.5), cellY = r => T + GAP / 2 + ROW * r + BH / 2;
  const at = p => p.at ? [cellX(p.at[0]), cellY(p.at[1])] : [p.x, p.y];
  const mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f);

  function colorOf(kind, hue, pz) {
    const gc = GROUP[(pz && (pz.group || pz.fires)) || 'a'];
    switch (kind) {
      case 'door': return mix([0.5, 0.53, 0.6], gc, 0.45);
      case 'switch': return [0.42, 0.45, 0.52];
      case 'gate': return mix([0.7, 0.85, 1], gc, 0.6);
      case 'key': return mix([1, 0.78, 0.3], gc, 0.35);
      case 'heart': return [1, 0.22, 0.38];
      default: return AK.LevelGen.colorFor(kind, hue);
    }
  }

  // Свойства механизма из знака или детали
  function pzOf(sym) {
    const pz = {};
    for (const k of ['group', 'fires', 'open', 'run', 'once', 'star', 'track']) if (sym[k] != null) pz[k] = sym[k];
    if (sym.pass) pz.pass = PASS[sym.pass] || sym.pass;
    if (sym.kind === 'heart') pz.target = true;
    return Object.keys(pz).length ? pz : null;
  }
  function spec(sym, x, y, local, extra) {
    return Object.assign({ x, y, local, ang: 0, kind: sym.kind, hp: sym.hp || 1, pz: pzOf(sym), motion: sym.motion || null }, extra);
  }

  // Уровень из описания: кирпичи (как у LevelGen.generate), порталы и прочее для Puzzle.start
  function build(def, seedInt) {
    const rng = U.rng(seedInt);
    const hue = def.hue != null ? def.hue : rng();
    const legend = Object.assign({}, SYM, def.legend);
    const merge = def.merge != null ? def.merge : MERGE;
    const out = [], portals = [];
    const rows = def.rows || [];
    let slid = 0;
    rows.forEach((row, r) => {
      const slide = row.endsWith('~');
      const cells = slide ? row.slice(0, -1) : row;
      const motion = slide ? { type: 'slide', amp: 38 * (slid++ % 2 ? -1 : 1), f: 0.9, ph: 0 } : null;
      for (let c = 0; c < COLS; c++) {
        const ch = cells[c];
        if (!ch || ch === '.') continue;
        const sym = legend[ch];
        if (!sym) throw new Error(`level "${def.name}": unknown sign "${ch}"`);
        let len = 1;
        if (merge.includes(ch)) while (cells[c + len] === ch) len++;
        const s = spec(sym, L + CW * (c + len / 2), cellY(r), P.rect(CW * len - GAP, BH), { key: [c, r], t: rows.length > 1 ? r / (rows.length - 1) : 0 });
        if (motion && !s.motion) s.motion = motion;
        out.push(s);
        c += len - 1;
      }
    });
    for (const p of def.parts || []) {
      const [x, y] = at(p);
      if (p.type === 'portal') {
        portals.push({ x, y, r: p.r || PORTAL_R, pair: p.pair, group: p.group || null, on: p.on !== false, pull: p.pull || 0 });
      } else if (p.type === 'bar') {
        // свободная деталь: прямоугольник w×h под углом ang, любого вида, можно с движением
        const sym = Object.assign({}, legend[p.sym] || {}, p);
        out.push(spec(sym, x, y, P.rect(p.w, p.h), { ang: p.ang || 0, key: [x | 0, y | 0], t: 0.5 }));
      } else if (p.type === 'rotor') {
        // n лопастей на орбите радиуса r вокруг (x, y); w — угловая скорость; группа — мотор
        const sym = Object.assign({ kind: 'steel' }, legend[p.sym] || {}, p);
        const n = p.n || 4, r = p.r || 60;
        for (let i = 0; i < n; i++) {
          const a0 = (p.offset || 0) + (i / n) * Math.PI * 2;
          const motion = { type: 'orbit', cx: x, cy: y, r, a0, w: p.w || 1, lead: i === 0 };
          const s = spec(sym, x + r * Math.cos(a0), y + r * Math.sin(a0), P.rect(p.len || 50, p.thick || 16), { ang: a0 + Math.PI / 2, key: [i, 99], t: i / n, motion });
          out.push(s);
        }
      }
    }
    for (const p of portals) if (!portals.some(q => q !== p && q.pair === p.pair)) throw new Error(`level "${def.name}": portal ${p.pair} has no pair`);
    const spread = def.spread != null ? def.spread : 0.25;
    const bricks = out.map(s => {
      const note = U.clamp(Math.round((1 - (s.y - T) / 448) * 9), 0, 9);
      const phOff = s.kind === 'phase' ? (Math.abs(s.x - 360) / 360) * 1.8 : 0;
      return Object.assign(s, { color: colorOf(s.kind, hue + (s.t || 0) * spread, s.pz), note, phOff });
    });
    return {
      bricks, gen: 'puzzle', seedInt, title: def.title, name: def.name, hint: def.hint,
      c1: U.hsl(hue, 0.7, 0.5), c2: U.hsl(hue + 0.08, 0.75, 0.55), rng,
      puzzle: { portals, goal: bricks.some(b => b.kind === 'heart') ? 'hearts' : 'all', say: def.say || {}, focus: def.focus },
    };
  }

  // ---------- Расписание кампании ----------
  // Ручные уровни вперемешку с созданными генератором: среди уровней без босса каждый третий, начиная
  // с первого, — от генератора, остальные — ручные по порядку, пока не кончатся; дальше — только генератор.
  const isBoss = level => !!(AK.Boss && AK.Boss.isLevel(level));
  function handIndex(level) {
    if (isBoss(level)) return -1;
    let j = 0;
    for (let l = 1; l < level; l++) if (!isBoss(l)) j++;
    if (j % 3 === 0) return -1;
    const i = j - Math.ceil(j / 3);
    return i < AK.Levels.length ? i : -1;
  }
  // Номер уровня кампании, на котором стоит ручной уровень i (для ?puzzle=)
  function levelOf(i) {
    for (let l = 1; l < 1000; l++) if (handIndex(l) === i) return l;
    return -1;
  }

  // ---------- Игра ----------
  const groupOf = k => k.pz && k.pz.group;
  // Состояние детали с учётом переключённых групп: открыта ли дверь, едет ли мотор, горит ли портал
  const flipped = (G, g) => !!(g && G.puzzle.flip[g]);
  const doorOpen = (G, k) => !!k.pz.open !== flipped(G, k.pz.group);
  const running = (G, k) => (k.pz.run !== false) !== flipped(G, k.pz.group);
  const portalOn = (G, p) => p.on !== flipped(G, p.group);

  function start(G, lv) {
    G.puzzle = {
      portals: lv.puzzle.portals.map(p => Object.assign({}, p, { glow: 0 })), goal: lv.puzzle.goal,
      flip: {}, pulses: [], rails: [], idle: 0, say: lv.puzzle.say, said: {},
    };
    for (const k of G.bricks) {
      // механизмы не притягивают мяч: иначе он скатывается в ямы у стальных стен и прилипает к ним
      if (FIXED[k.kind] || k.pz?.track) k.nograv = true;
      if (!k.pz) continue;
      if (k.motion) k.pz.mt = 0;
      if (k.pz.track && (k.motion.type === 'slide' || k.motion.lead)) G.puzzle.rails.push(k);
      k.pz.cool = 0;
      if (k.kind === 'door') { k.ghost = doorOpen(G, k); k.vis = k.ghost ? 0 : 1; }
    }
  }

  const overlaps = (G, k) => G.balls.some(b => !b.stuck && (k.circle ? P.circleVsCircle(b.x, b.y, b.r + 2, k.x, k.y, k.circle) : P.circleVsPoly(b.x, b.y, b.r + 2, k.world, k.orient)));

  // Переключает группу g; from — откуда идут импульсы к её деталям
  function toggle(G, g, from, api, once) {
    const pz = G.puzzle;
    if (once && pz.flip[g]) return;
    pz.flip[g] = !pz.flip[g];
    const col = GROUP[g] || GROUP.a;
    for (const k of G.bricks) if (k.alive && groupOf(k) === g) pz.pulses.push({ x0: from.x, y0: from.y, k, t: 0, col });
    for (const p of pz.portals) if (p.group === g) pz.pulses.push({ x0: from.x, y0: from.y, k: p, t: 0, col });
    api.sfx('chime', api.pan(from.x));
    // этап пройден: уровень может сказать, что дальше (say: { группа: [заголовок, подсказка] }), один раз
    const say = pz.say[g];
    if (say && pz.flip[g] && !pz.said[g] && !G.demo) {
      pz.said[g] = true;
      AK.UI.banner(AK.T(say[0]), AK.T(say[1]), 2.4);
    }
  }

  function step(G, dt, api) {
    const pz = G.puzzle;
    for (const k of G.bricks) {
      if (!k.alive || !k.pz) continue;
      if (k.pz.cool > 0) k.pz.cool -= dt;
      if (k.motion && k.pz.mt != null) {
        if (running(G, k)) k.pz.mt += dt;
        else { k.vx = k.vy = k.w = 0; }
      }
      if (k.kind === 'door') {
        const open = doorOpen(G, k);
        if (open) k.ghost = true;
        else if (k.ghost && !overlaps(G, k)) k.ghost = false; // закрывается, когда в проёме нет мяча
        k.vis += ((k.ghost ? 0 : 1) - k.vis) * (1 - Math.exp(-dt * 10));
      }
    }
    for (const p of pz.portals) p.glow = Math.max(0, p.glow - dt * 2.5);
    // Воронка: горящий портал с pull доворачивает к себе мяч, который летит в его сторону ближе pull px, —
    // тем круче, чем ближе. Скорость не меняется, только направление: мяч заходит в портал плавной дугой.
    // Попасть можно не прицельно, а просто послав мяч в его сторону; улетающий мимо мяч воронка отпускает.
    for (const p of pz.portals) {
      if (!p.pull || !portalOn(G, p)) continue;
      for (const b of G.balls) {
        if (b.stuck || b.skip === p) continue;
        const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy);
        if (d >= p.pull || d < 1 || dx * b.vx + dy * b.vy <= 0) continue;
        const sp = Math.hypot(b.vx, b.vy), th = Math.atan2(b.vy, b.vx);
        let da = Math.atan2(dy, dx) - th;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        const turn = PULL_W * Math.sqrt(1 - d / p.pull) * dt;
        const a = th + Math.max(-turn, Math.min(turn, da));
        b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
      }
    }
    for (const q of pz.pulses) q.t += dt;
    if (pz.pulses.length) pz.pulses = pz.pulses.filter(q => q.t < 0.7);
    // мяч летает, не задевая ни ракетку, ни кирпичи, — видно, заперт: двери открываются
    if (G.state === 'play' && G.balls.some(b => !b.stuck)) pz.idle += dt;
    if (pz.idle > IDLE_T) {
      pz.idle = 0;
      let any = false;
      for (const k of G.bricks) if (k.alive && k.kind === 'door' && !doorOpen(G, k) && k.pz.group) { toggle(G, k.pz.group, k, api); any = true; }
      if (any && !G.demo) AK.UI.banner(AK.T('DOORS OPEN'), AK.T('The ball was trapped too long'), 2);
    }
  }

  // Порталы: мяч, центр которого вошёл в кольцо, переносится в парное с той же скоростью. Пока он не вышел
  // из кольца, в котором появился, это кольцо его не ловит.
  function ball(G, b, api) {
    const ps = G.puzzle.portals;
    if (b.skip && Math.hypot(b.x - b.skip.x, b.y - b.skip.y) > b.skip.r + b.r) b.skip = null;
    for (const p of ps) {
      if (p === b.skip || !portalOn(G, p)) continue;
      const dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy > (p.r * (p.pull ? 0.95 : 0.8)) ** 2) continue;
      const q = ps.find(o => o !== p && o.pair === p.pair);
      if (!q || !portalOn(G, q)) continue;
      b.x = q.x + dx; b.y = q.y + dy;
      b.skip = q;
      if (G.focus) {
        b.precise = false;
        if (p.pull) AK.Focus.enter(G, q);
      }
      b.trail.length = 0;
      p.glow = q.glow = 1;
      api.sparks(p.x, p.y, 10, GROUP.c, 220);
      api.sparks(q.x, q.y, 10, GROUP.c, 220);
      api.sfx('chime', api.pan(q.x));
      return true;
    }
    return false;
  }

  // Ворота пропускают мяч, если он летит по направлению прохода или ударил их с той стороны, куда проход
  // (тогда он внутри ворот и должен выйти вперёд). nx, ny — нормаль удара (от ворот к мячу).
  function passes(k, b, nx, ny) {
    const [px, py] = k.pz.pass;
    return b.vx * px + b.vy * py > 0 || nx * px + ny * py < -0.3;
  }

  // Мяч (или лазер) ударил неразбиваемую деталь
  function hit(G, k, api) {
    if (k.kind !== 'switch' || !k.pz.fires) return;
    // Дребезг: каждый удар продлевает паузу, так что мяч, зажатый у переключателя, щёлкает им один раз
    const ready = k.pz.cool <= 0;
    k.pz.cool = SW_COOL;
    if (ready) {
      if (G.focus && (!k.pz.once || !flipped(G, k.pz.fires))) AK.Focus.charge(G, k);
      toggle(G, k.pz.fires, k, api, k.pz.once); // once — только включает, обратно не переключает
    }
  }
  // Разбит кирпич: последний ключ группы переключает её насовсем
  function destroyed(G, k, api) {
    if (G.focus) {
      G.focus.gridDirty = true;
      if (k.kind === 'key' || k.kind === 'heart' || k.kind === 'crystal') AK.Focus.charge(G, k);
    }
    if (k.kind !== 'key' || !k.pz || !k.pz.fires) return;
    const g = k.pz.fires;
    if (!G.bricks.some(o => o.alive && o.kind === 'key' && o.pz && o.pz.fires === g)) toggle(G, g, k, api, true);
  }
  // Сколько ещё бить до конца уровня: сердца или все бьющиеся
  function remaining(G) {
    let n = 0;
    for (const k of G.bricks) {
      if (!k.alive) continue;
      if (G.puzzle.goal === 'hearts' ? k.kind === 'heart' : !FIXED[k.kind]) n++;
    }
    return n;
  }

  // ---------- Рисование ----------
  const R = () => AK.R;
  // Направляющая одна на всё кольцо. Для заслонки метки показывают крайние положения центра.
  function rails(G, r) {
    r.lit(0);
    for (const k of G.puzzle.rails) {
      if (!k.alive) continue;
      const m = k.motion, c = GROUP[k.pz.track];
      if (m.type === 'orbit') {
        r.color(...c, 0.11, 1); r.ring(m.cx, m.cy, m.r + 4, 8 / (m.r + 4));
        r.color(...c, 0.48, 1); r.ring(m.cx, m.cy, m.r + 1, 2 / (m.r + 1));
        for (let i = 0; i < 24; i++) {
          const a = i * Math.PI / 12;
          r.disc(m.cx + Math.cos(a) * m.r, m.cy + Math.sin(a) * m.r, i % 3 ? 1.4 : 2.8);
        }
      } else {
        const x = k.bx, y = k.by, len = Math.abs(m.amp);
        r.color(...c, 0.16, 1); r.line(x - len, y, x + len, y, 7);
        r.color(...c, 0.62, 1); r.line(x - len, y, x + len, y, 1.6);
        for (const end of [x - len, x + len]) r.line(end, y - 6, end, y + 6, 2.6);
      }
    }
  }
  // Порталы и импульсы связей — под кирпичами
  function drawUnder(G, t) {
    const r = R();
    if (G.puzzle.rails.length) rails(G, r);
    for (const p of G.puzzle.portals) {
      const on = portalOn(G, p), c = GROUP.c, a = on ? 1 : 0.25, gl = p.glow;
      r.lit(0);
      r.color(c[0], c[1], c[2], (0.18 + 0.4 * gl) * a, 1); r.soft(p.x, p.y, p.r * 2.4);
      r.color(0.02, 0.01, 0.05, 0.85); r.disc(p.x, p.y, p.r);
      // закрученные дуги
      for (let i = 0; i < 3; i++) {
        const sp = on ? t * 2.4 : t * 0.3;
        for (let j = 0; j < 10; j++) {
          const u = j / 10, ang = sp + i * 2.094 + u * 2.2, rr = p.r * (0.95 - 0.6 * u);
          r.color(c[0], c[1], c[2], (0.7 - 0.6 * u) * a, 1);
          r.disc(p.x + Math.cos(ang) * rr, p.y + Math.sin(ang) * rr, 2.4 - 1.4 * u);
        }
      }
      r.color(c[0], c[1], c[2], 0.9 * a, 1); r.ring(p.x, p.y, p.r, 0.14);
      // воронка: сходящиеся к порталу кольца по её радиусу
      if (p.pull && on) for (let i = 0; i < 3; i++) {
        const f = 1 - ((t * 0.45 + i / 3) % 1), rr = p.r + (p.pull - p.r) * f;
        r.color(c[0], c[1], c[2], 0.16 * (1 - f) * f * 4, 1); r.ring(p.x, p.y, rr, 2 / rr);
      }
      r.color(1, 1, 1, (0.25 + 0.5 * gl) * a, 1); r.ring(p.x, p.y, p.r * 0.5, 0.2);
    }
    for (const q of G.puzzle.pulses) {
      const f = q.t / 0.7, tx = q.k.x, ty = q.k.y;
      const x = q.x0 + (tx - q.x0) * Math.min(1, f * 1.6), y = q.y0 + (ty - q.y0) * Math.min(1, f * 1.6);
      r.color(q.col[0], q.col[1], q.col[2], 0.35 * (1 - f), 1); r.line(q.x0, q.y0, x, y, 2);
      r.color(q.col[0], q.col[1], q.col[2], 1 - f, 1); r.soft(x, y, 14);
    }
  }
  // Значки на деталях — поверх кирпича (draw.js brick)
  function deco(G, k, s, t, gi) {
    const r = R(), gc = GROUP[k.pz.track || k.pz.group || k.pz.fires] || GROUP.a;
    const c = Math.cos(k.ang), sn = Math.sin(k.ang);
    const toW = (lx, ly) => [k.x + (lx * c - ly * sn) * s, k.y + (lx * sn + ly * c) * s];
    r.lit(0);
    if (k.kind === 'steel' && k.pz.track) {
      const hw = -k.local[0] - 7, on = running(G, k);
      const x = hw * c, y = hw * sn;
      r.color(0.01, 0.03, 0.09, 0.95); r.line(k.x - x, k.y - y, k.x + x, k.y + y, 8);
      r.color(...gc, on ? 0.95 : 0.2, 1); r.line(k.x - x, k.y - y, k.x + x, k.y + y, 3.2);
      if (on) {
        const u = k.motion.type === 'orbit' ? Math.sign(k.motion.w) : Math.sign(k.vx);
        r.color(...gc, 0.6, 1); r.soft(k.x + u * x, k.y + u * y, 12);
        r.color(1, 1, 1, 0.95, 1); r.disc(k.x + u * x, k.y + u * y, 2.1);
      } else {
        r.color(...gc, 1);
        for (const a of [-3, 3]) r.line(...toW(a, -4), ...toW(a, 4), 3);
      }
    } else if (k.kind === 'gate') {
      // шевроны по направлению прохода, бегут вперёд
      const [px, py] = k.pz.pass, hw = Math.max(...k.local.filter((_, i) => i % 2 === 0)), hh = Math.max(...k.local.filter((_, i) => i % 2 === 1));
      const along = Math.abs(px) > 0 ? hh : hw; // поперёк прохода
      const step = 22, n = Math.max(1, Math.floor((2 * along) / step));
      const fwd = Math.abs(px) > 0 ? hw : hh;
      for (let i = 0; i < n; i++) {
        const o = -along + step * (i + 0.5) + (2 * along - n * step) / 2;
        const m = ((t * 1.6 + i * 0.13) % 1) * 2 - 1;
        const cx = Math.abs(px) > 0 ? px * fwd * m * 0.6 : o, cy = Math.abs(px) > 0 ? o : py * fwd * m * 0.6;
        const a = 0.35 + 0.5 * (1 - Math.abs(m));
        const tip = [cx + px * 5, cy + py * 5], l1 = [cx - px * 2 + py * 7, cy - py * 2 - px * 7], l2 = [cx - px * 2 - py * 7, cy - py * 2 + px * 7];
        const [ax, ay] = toW(...l1), [bx, by] = toW(...tip), [ex, ey] = toW(...l2);
        r.color(gc[0], gc[1], gc[2], a, 1);
        r.line(ax, ay, bx, by, 2.2); r.line(bx, by, ex, ey, 2.2);
      }
    } else if (k.kind === 'door') {
      // косые полосы — пока закрыта; открытая — только контур
      if (k.vis > 0.05) {
        const hw = Math.max(...k.local.filter((_, i) => i % 2 === 0)) - 6;
        for (let x = -hw; x < hw; x += 14) {
          const [ax, ay] = toW(x, 7), [bx, by] = toW(x + 8, -7);
          r.color(gc[0], gc[1], gc[2], 0.55 * k.vis, 1); r.line(ax, ay, bx, by, 3);
        }
      }
      if (k.vis < 0.95) {
        r.color(gc[0], gc[1], gc[2], 0.5 * (1 - k.vis) * (0.7 + 0.3 * Math.sin(t * 5)), 1);
        const w = k.world;
        for (let i = 0; i < k.n; i++) { const j = (i + 1) % k.n; r.line(w[i * 2], w[i * 2 + 1], w[j * 2], w[j * 2 + 1], 1.5); }
      }
    } else if (k.kind === 'switch') {
      // лампа: горит цветом группы, если группа переключена; мигнула при ударе
      const on = flipped(G, k.pz.fires), q = Math.max(0, k.pz.cool / SW_COOL);
      r.color(0.03, 0.03, 0.05, 0.9); r.disc(k.x, k.y, 7.5 * s);
      r.color(gc[0], gc[1], gc[2], on ? 1 : 0.28, 1); r.disc(k.x, k.y, 5.2 * s);
      r.color(gc[0], gc[1], gc[2], (on ? 0.5 : 0.12) + q * 0.6, 1); r.soft(k.x, k.y, 20 * s);
      // стрелки «туда-сюда» по бокам; у одноразового — одна, и после срабатывания он гаснет
      for (const sx of k.pz.once ? [1] : [-1, 1]) {
        const [ax, ay] = toW(sx * 14, -5), [bx, by] = toW(sx * 19, 0), [ex, ey] = toW(sx * 14, 5);
        r.color(gc[0], gc[1], gc[2], 0.6, 1); r.line(ax, ay, bx, by, 1.6); r.line(bx, by, ex, ey, 1.6);
      }
    } else if (k.pz.star) {
      // Звезда на кристалле в роторе.
      r.color(0.09, 0.03, 0.12, 0.95); r.disc(k.x, k.y, 11 * s);
      r.color(1, 0.77, 0.25, 1);
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 0.4;
        const point = (angle, radius) => toW(Math.sin(angle) * radius, -Math.cos(angle) * radius);
        r.tri(...point(a - 0.63, 4), ...point(a, 10), ...point(a + 0.63, 4));
      }
      r.disc(k.x, k.y, 4 * s);
    } else if (k.kind === 'key') {
      // ключ: кольцо и бородка
      const [hx, hy] = toW(-8, 0), [ex, ey] = toW(10, 0), [t2x, t2y] = toW(10, 5);
      r.color(0.05, 0.07, 0.14, 0.97);
      r.rect(k.x - 12 * s, k.y - 10 * s, 24 * s, 20 * s);
      for (const side of [-1, 1]) r.disc(k.x + side * 12 * s, k.y, 10 * s);
      r.color(1, 0.78, 0.2, 1); r.ring(hx, hy, 6 * s, 0.44);
      r.line(hx + 5 * c * s, hy + 5 * sn * s, ex, ey, 3 * s);
      r.line(...toW(5, 0), ...toW(5, 5), 2.5 * s); r.line(...toW(10, 0), t2x, t2y, 3 * s);
    } else if (k.kind === 'heart') {
      // сердце бьётся: два толчка и пауза
      const f = (t * 1.1 + k.phase) % 1, beat = Math.exp(-((f - 0.1) ** 2) * 500) + 0.6 * Math.exp(-((f - 0.28) ** 2) * 500);
      const z = (6 + 1.6 * beat) * s;
      r.color(1, 0.35, 0.5, (0.3 + 0.4 * beat) * (gi ? 0.6 : 1), 1); r.soft(k.x, k.y, 24 * s);
      r.color(1, 0.85, 0.9, 0.95, 1);
      r.disc(k.x - z * 0.45, k.y - z * 0.2, z * 0.55); r.disc(k.x + z * 0.45, k.y - z * 0.2, z * 0.55);
      r.tri(k.x - z * 0.98, k.y - z * 0.05, k.x + z * 0.98, k.y - z * 0.05, k.x, k.y + z * 0.95);
    }
  }
  // Свет механизмов для глобального освещения
  function gi(G, t) {
    const r = R(), c = GROUP.c;
    for (const p of G.puzzle.portals) {
      const q = (portalOn(G, p) ? 0.9 : 0.15) + p.glow * 2;
      r.color(c[0] * q, c[1] * q, c[2] * q, 1); r.disc(p.x, p.y, p.r * 0.8);
    }
    for (const k of G.bricks) {
      if (!k.alive || !k.pz) continue;
      if (k.kind === 'heart') { r.color(1.4, 0.3, 0.5, 1); r.disc(k.x, k.y, 8); }
      else if (k.kind === 'switch' && flipped(G, k.pz.fires)) { const gc = GROUP[k.pz.fires] || GROUP.a; r.color(gc[0] * 2, gc[1] * 2, gc[2] * 2, 1); r.disc(k.x, k.y, 5); }
    }
  }

  AK.Puzzle = {
    FIXED, GROUP, build, handIndex, levelOf, start, step, ball, passes, hit, destroyed, remaining,
    drawUnder, deco, gi, doorOpen, running, portalOn,
  };
})(window.AK);
