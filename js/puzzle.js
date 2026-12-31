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
//   сердце — цель: если на уровне есть сердца, он пройден, когда разбиты они, остальное — по желанию;
//   зеркало — отражает мяч ровно, без разброса: прицельный бросок летит дальше; с turn группа его поворачивает;
//   таймер — переключатель с hold: группа сама возвращается обратно через столько секунд;
//   колокола — переключатели с bell: прозвенели в порядке code.order — группа code.fires переключилась насовсем;
//   звёзды — переключатели с sky: удар зажигает или гасит звезду и её соседок (links); горят все — то же самое;
//   hue — свой цвет (знак группы); duo — лампа двухцветная: первый цвет, пока группа переключена, иначе второй;
//   машина (part machine) — печь, поршень, принтер, пушка, вентилятор, бампер из gear.js; здесь они ведут себя без
//     случайностей: сами ничего не начинают, а ждут лампы своей группы;
//   решётка — держит мяч, но пропускает лаву; жёлоб (chute) — поворачивается лампой, как зеркало, лава по нему стекает;
//   aimed — лампа, которую переключает только прицельный удар;
//   shield — щит сердца: пробьёт мяч, задевший перед этим столько бамперов подряд;
//   гонг — круглый, неразбиваемый; на уровне «Эхо» (echo.js) от удара слышно, то есть видно, всю комнату;
//   заряд с regrow — взорванный взрывной кирпич через столько секунд появляется на месте.
// Двери, переключатели, ворота и зеркала неразбиваемые, как сталь (game.js: FIXED), и в счёт уровня не идут.
// Как всё это выглядит — в puzzle-draw.js.
(function (AK) {
  const { P, U } = AK;
  // Сетка во всю ширину поля и от самого потолка: между стенкой и неразбиваемой деталью не остаётся щели,
  // в которой мяч мог бы застрять
  const L = 16, RX = 704, T = 72;
  const COLS = 12, CW = (RX - L) / COLS, ROW = 30, BH = 26, GAP = 4;
  const SW_COOL = 0.35;    // с, переключатель не срабатывает чаще
  const FREE_T = 6;        // с без ударов по ракетке и кирпичам — заряд прицела возвращается сам: можно вывести мяч из тупика
  const IDLE_T = 24;       // с без ударов по ракетке и кирпичам — двери открываются сами (мяч не заперт навсегда)
  const PORTAL_R = 22;     // px, радиус портала
  const PULL_W = 6;        // рад/с, как круто воронка доворачивает мяч у самого портала; к краю — до нуля
  // цвета групп: a — голубая, b — оранжевая, c — малиновая, d — салатовая; e и f (жёлтая, лиловая) — только цвета
  const GROUP = { a: [0.25, 0.85, 1], b: [1, 0.6, 0.15], c: [1, 0.32, 0.85], d: [0.55, 1, 0.3], e: [1, 0.93, 0.4], f: [0.6, 0.5, 1] };
  // цвета колоколов по порядку: те же четыре и белый
  const BELLS = [GROUP.a, GROUP.b, GROUP.c, GROUP.d, [1, 1, 1]];
  const MIRROR_H = 14;     // px, толщина зеркала
  const TURN_T = 0.3;      // с, столько поворачивается зеркало (только на вид: мяч сразу встречает новое положение)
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
  const FIXED = { steel: 1, door: 1, switch: 1, gate: 1, mirror: 1, chute: 1, grate: 1, tap: 1, pusher: 1, ram: 1, cannon: 1, fan: 1, bumper: 1, gong: 1, statue: 1 };
  const MACHINE = { lava: 'tap', press: 'pusher', maker: 'maker', cannon: 'cannon', fan: 'fan', bumper: 'bumper' }; // какой это кирпич
  const ROUND = { maker: 30, cannon: 28, fan: 28, bumper: 25 };                                                  // радиус круглых

  const cellX = c => L + CW * (c + 0.5), cellY = r => T + GAP / 2 + ROW * r + BH / 2;
  const at = p => p.at ? [cellX(p.at[0]), cellY(p.at[1])] : [p.x, p.y];
  const mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f);

  function colorOf(kind, hue, pz) {
    const gc = GROUP[(pz && (pz.hue || pz.group || pz.fires)) || 'a'];
    switch (kind) {
      case 'door': return mix([0.5, 0.53, 0.6], gc, 0.45);
      case 'switch': return pz.bell != null ? mix([0.95, 0.72, 0.36], BELLS[pz.bell], 0.62) : pz.sky != null ? [0.3, 0.36, 0.52] : [0.42, 0.45, 0.52];
      case 'gate': return mix([0.7, 0.85, 1], gc, 0.6);
      case 'key': return mix([1, 0.78, 0.3], gc, 0.35);
      case 'heart': return [1, 0.22, 0.38];
      case 'mirror': return [0.72, 0.9, 1];
      case 'chute': return mix([0.6, 0.64, 0.72], gc, 0.25);
      case 'tap': return [0.46, 0.4, 0.42];
      case 'gong': return [0.72, 0.46, 0.18];
      case 'statue': case 'basalt': case 'agate': case 'quartz': return AK.Geode.color(kind, pz);
      default: return AK.LevelGen.colorFor(kind, hue);
    }
  }

  // Свойства механизма из знака или детали. У всего, что движется, свои часы: их знает прицел (focus.js).
  const PZ = ['group', 'fires', 'open', 'run', 'once', 'star', 'track', 'turn', 'hold', 'needs', 'bell', 'sky', 'links', 'lit', 'regrow', 'wagon', 'hue', 'duo', 'shield', 'aimed', 'treat', 'to', 'shelf', 'ropes', 'tone',
    'clock', 'rate', 'tip', 'vane', 'flip'];
  function pzOf(sym) {
    const pz = {};
    for (const k of PZ) if (sym[k] != null) pz[k] = sym[k];
    if (sym.pass) pz.pass = PASS[sym.pass] || sym.pass;
    if (sym.kind === 'heart') pz.target = true;
    return Object.keys(pz).length || sym.motion || sym.kind === 'mirror' ? pz : null;
  }
  function spec(sym, x, y, local, extra) {
    return Object.assign({ x, y, local, ang: 0, kind: sym.kind, hp: sym.hp || 1, pz: pzOf(sym), motion: sym.motion || null }, extra);
  }

  // Машина из gear.js. Всё, кроме места и пульта (group, fires, run, turn…), уходит в неё самой: gear
  function machine(out, p, x, y, legend) {
    const { type: _, gear: type, group, fires, run, turn, once, vane, hue, hp, x: _x, y: _y, ...own } = p, q = p.q || 1, r = p.r || ROUND[type] * q;
    const pz = {};
    for (const [k, v] of Object.entries({ group, fires, run, turn, once, vane })) if (v != null) pz[k] = v;
    const s = { x, y, ang: 0, kind: MACHINE[type], hp: hp || 1, pz, motion: null, key: [x | 0, y | 0], t: 0.5, gear: { ...own, type, q } };
    if (hue != null) s.gear.hue = hue;
    if (ROUND[type]) { s.circle = r; s.local = P.ngon(20, r); }
    if (type === 'lava') s.local = P.centered([-46, -28, 46, -28, 46, 7, 29, 28, -29, 28, -46, 7].map(v => v * q));
    if (type === 'press') {
      // Поршень у стены, за ним плита и ряд: знаки cells от плиты к дальнему концу, '.' — дыра
      const { dir, cells, pitch, h } = p, side = dir > 0 ? L : RX, at = u => side + dir * u, x0 = 58;
      Object.assign(s, { x: at(20), local: P.rect(40, h + 12) });
      s.gear.row = group;
      out.push(s, { x: at(49), y, ang: 0, kind: 'ram', hp: 1, bevel: 3, local: P.rect(14, h), pz: { group }, motion: null, key: [x | 0, y + 1 | 0], t: 0.5, gear: { type: 'ram', row: group } });
      for (let i = 0; i < cells.length; i++) {
        const ch = cells[i];
        if (ch === '.') continue;
        let n = 1;
        if (ch === 'S') while (cells[i + n] === 'S') n++;
        out.push(spec({ ...legend[ch], ...p.legend?.[ch], group }, at(x0 + pitch * (i + n / 2)), y, P.rect(pitch * n - GAP, h), { key: [i, y | 0], t: 0.5, gear: { type: 'row', row: group } }));
        i += n - 1;
      }
      return;
    }
    out.push(s);
  }

  // Уровень из описания: кирпичи (как у LevelGen.generate), порталы и прочее для Puzzle.start
  function build(def, seedInt) {
    def = AK.Deals.apply(def);
    if (def.floors) return Object.assign(build({ ...def, ...def.floors[0], floors: null, title: def.title, name: def.name }, seedInt), { floors: def.floors, def }); // tower.js
    const rng = U.rng(seedInt);
    const hue = def.hue != null ? def.hue : rng();
    const legend = Object.assign({}, SYM, def.legend);
    const merge = def.merge != null ? def.merge : MERGE;
    const out = [], portals = [], kit = { spec, legend, CX: (L + RX) / 2 };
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
        portals.push({ x, y, r: p.r || PORTAL_R, pair: p.pair, group: p.group || null, on: p.on !== false, pull: p.pull || 0, hue: p.hue || 'c', dark: !!p.dark, hole: !!p.dark });
      } else if (AK.Shove.part(out, p, kit)) { // механизмы, которые мяч двигает сам (shove.js)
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
      } else if (p.type === 'machine') {
        machine(out, p, x, y, legend);
      } else if (p.type === 'chute') {
        out.push(spec({ kind: 'chute', group: p.group, turn: p.turn, tip: p.tip }, x, y, P.rect(p.len, 12), { ang: p.ang || 0, key: [x | 0, y | 0], t: 0.5 }));
      } else if (p.type === 'mirror') {
        out.push(spec({ kind: 'mirror', group: p.group, turn: p.turn, flip: p.flip }, x, y, P.rect(p.len, MIRROR_H), { ang: p.ang || 0, key: [x | 0, y | 0], t: 0.5 }));
      } else if (p.type === 'train') {
        // Вагоны по кольцу: знаки wagons от паровоза к хвосту через gap px друг за другом
        [...p.wagons].forEach((ch, i) => {
          const sym = Object.assign({ track: p.track, group: p.group, clock: p.clock, rate: p.rate, wagon: i ? 'car' : 'loco' }, legend[ch]);
          const motion = { type: 'track', cx: x, cy: y, hl: p.hl, r: p.r, v: p.v, dir: p.dir || 1, s0: (p.s0 || 0) - i * p.gap, lead: i === 0 };
          out.push(spec(Object.assign(sym, { motion }), x, y, P.rect(p.len, p.thick), { key: [i, 98], t: i / p.wagons.length }));
        });
      } else if (p.type === 'bell') {
        // (x, y) — где подвешен; форма — трапеция, прицел знает только четырёхугольники
        const sym = { kind: 'switch', bell: p.bell, motion: { type: 'swing', px: x, py: y, l: p.l, a: p.a, f: p.f, ph: p.ph || 0 } };
        out.push(spec(sym, x, y, P.trap(p.w || 46, 0.56 * (p.w || 46), 0.82 * (p.w || 46)), { key: [p.bell, 97], t: 0.5 }));
      } else if (p.type === 'gong') {
        out.push(spec({ kind: 'gong', tone: p.tone || 0 }, x, y, P.ngon(20, p.r || 24), { circle: p.r || 24, key: [x | 0, y | 0], t: 0.5 }));
      } else if (p.type === 'rock') { // камень: выпуклый многоугольник, углы pts — прямо в поле
        const [cx, cy] = P.centroid(p.pts);
        out.push(spec({ kind: 'steel' }, cx, cy, P.centered(p.pts), { key: [cx | 0, cy | 0], t: 0.5 }));
      } else if (p.type === 'geode') { // глыба из сотни кусков (geode.js)
        out.push(...AK.Geode.specs());
      } else if (p.type === 'star') {
        out.push(spec({ kind: 'switch', sky: p.sky, links: p.links, lit: !!p.lit }, x, y, P.ngon(10, p.r || 17, Math.PI / 10), { key: [p.sky, 96], t: 0.5 }));
      }
    }
    for (const p of portals) if (!portals.some(q => q !== p && q.pair === p.pair)) throw new Error(`level "${def.name}": portal ${p.pair} has no pair`);
    const spread = def.spread != null ? def.spread : 0.25;
    const bricks = out.map(s => {
      const note = U.clamp(Math.round((1 - (s.y - T) / 448) * 9), 0, 9);
      const phOff = s.kind === 'phase' ? (Math.abs(s.x - 360) / 360) * 1.8 : 0;
      return Object.assign(s, { color: s.pz?.geo != null ? AK.Geode.color(s.kind, s.pz) : colorOf(s.kind, hue + (s.t || 0) * spread, s.pz), note, phOff });
    });
    return {
      bricks, gen: 'puzzle', seedInt, title: def.title, name: def.name, hint: def.hint,
      c1: U.hsl(hue, 0.7, 0.5), c2: U.hsl(hue + 0.08, 0.75, 0.55), rng,
      puzzle: { portals, goal: bricks.some(b => b.kind === 'heart') ? 'hearts' : 'all', say: def.say || {}, focus: def.focus,
        speed: def.speed || 0, code: def.code || null, fuse: !!def.fuse, look: def.look || null, shove: out.shove || null, par: def.par || 0, deal: def.deal || 0, plan: def.plan || null },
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
  // Номер уровня кампании, на котором стоит ручной уровень i
  function levelOf(i) {
    for (let l = 1; l < 1000; l++) if (handIndex(l) === i) return l;
    return -1;
  }

  // ---------- Игра ----------
  const TURNS = { mirror: 1, chute: 1 }; // поворачиваются лампой
  const groupOf = k => k.pz && k.pz.group;
  // Состояние детали с учётом переключённых групп: открыта ли дверь, едет ли мотор, горит ли портал
  const flipped = (G, g) => !!(g && G.puzzle.flip[g]);
  // Лампа уже горит, а механизм ещё ждёт сигнала по проводу (wires.js): live — что до механизмов дошло
  const live = (G, g) => !!(g && G.puzzle.live[g]);
  // С needs дверь открыта, пока переключены все названные группы
  const doorOpen = (G, k) => (k.pz.needs ? [...k.pz.needs].every(g => live(G, g)) : !!k.pz.open !== live(G, k.pz.group));
  const running = (G, k) => k.motion?.type === 'shift' || k.motion?.type === 'glide' || (k.pz.run !== false) !== live(G, k.pz.group);
  const portalOn = (G, p) => p.on !== live(G, p.group);

  function start(G, lv) {
    G.puzzle = {
      portals: lv.puzzle.portals.map(p => Object.assign({}, p, { glow: 0 })), goal: lv.puzzle.goal,
      par: lv.puzzle.par, plan: lv.puzzle.plan, flip: {}, live: {}, pulses: [], rails: [], idle: 0, say: lv.puzzle.say, said: {},
      timers: {}, hold: {}, grow: [], fuse: lv.puzzle.fuse, look: lv.puzzle.look,
      code: lv.puzzle.code && { ...lv.puzzle.code, step: 0, done: false, wrong: 0, lamps: G.bricks.filter(k => k.pz && (k.pz.bell != null || k.pz.sky != null)) },
    };
    const code = G.puzzle.code;
    if (code && !code.order) code.step = code.lamps.filter(k => k.pz.lit).length;
    if (code?.order) { code.goal = code.rounds ? code.rounds[0] : code.order.length; code.play = code.rounds ? FIRST_WAIT : null; code.quiet = 0; }
    for (const k of G.bricks) {
      // механизмы не притягивают мяч: иначе он скатывается в ямы у стальных стен и прилипает к ним
      if (FIXED[k.kind] || k.pz?.track) k.nograv = true;
      if (!k.pz) continue;
      if (k.motion || k.gear?.row != null) k.pz.mt = 0;
      if (k.pz.track && (k.motion.type === 'slide' || k.motion.lead)) G.puzzle.rails.push(k);
      k.pz.cool = 0;
      if (TURNS[k.kind]) k.pz.shown = k.ang;
      if (k.kind === 'door') { k.ghost = doorOpen(G, k); k.vis = k.ghost ? 0 : 1; }
    }
    AK.Shove.start(G, lv);
    if (lv.puzzle.look === 'geode') AK.Geode.start(G);
    if (lv.puzzle.look === 'disco') AK.Disco.start(G);
    G.puzzle.wires = AK.Wires.lay(G); // провода от ламп и ключей (wires.js)
    G.puzzle.echo = lv.puzzle.look === 'echo' ? AK.Echo.start(G) : null; // темнота, где видно только услышанное (echo.js)
  }

  const overlaps = (G, k) => G.balls.some(b => !b.stuck && (k.circle ? P.circleVsCircle(b.x, b.y, b.r + 2, k.x, k.y, k.circle) : P.circleVsPoly(b.x, b.y, b.r + 2, k.world, k.orient)));

  // Ставит деталь на её место в момент t её часов
  function place(k, t) {
    P.pose(k.motion, k.bx, k.by, k.bang, t, k);
    P.transform(k.local, k.x, k.y, k.ang, k.world); P.transform(k.inset, k.x, k.y, k.ang, k.worldIn);
  }

  // Зеркало или жёлоб повернулись без лампы (shove.js)
  function settle(k) {
    k.ang = AK.Shove.lean(k, 0);
    P.transform(k.local, k.x, k.y, k.ang, k.world); P.transform(k.inset, k.x, k.y, k.ang, k.worldIn);
  }
  // Угол зеркала: on — его лампа горит
  const angleOf = (k, on) => k.bang + (on ? k.pz.turn : 0);
  function turned(G, k) {
    k.ang = angleOf(k, live(G, k.pz.group));
    P.transform(k.local, k.x, k.y, k.ang, k.world); P.transform(k.inset, k.x, k.y, k.ang, k.worldIn);
  }

  // Сигнал дошёл до механизмов группы
  function arrive(G, g, api) {
    const pz = G.puzzle, on = !!pz.flip[g];
    if (live(G, g) === on) return;
    pz.live[g] = on;
    for (const k of G.bricks) if (TURNS[k.kind] && k.pz.turn && k.pz.group === g) turned(G, k);
    AK.Gear.flip(G, g, on);
    const net = api && AK.Wires.net(G, g);
    if (!net) return;
    const ends = net.ends.filter(e => !e.src && e.node != null);
    for (const e of ends) { api.sparks(e.x, e.y, Math.ceil(16 / ends.length), GROUP[g], 220); if (e.k) e.k.flash = 0.6; }
    if (ends.length) api.sfx('steel', 200, api.pan(ends[0].x));
  }
  // Переключает группу g; from — от какой лампы побежит сигнал
  function toggle(G, g, from, api, once) {
    const pz = G.puzzle;
    if (once && pz.flip[g]) return;
    if (AK.Wires.net(G, g)?.due > 0) arrive(G, g); // прошлый сигнал ещё в пути — механизм его не пропустит
    pz.flip[g] = !pz.flip[g];
    api.sfx('chime', api.pan(from.x));
    if (!AK.Wires.fire(G, g, from)) arrive(G, g); // нет провода — сразу
    // этап пройден: уровень может сказать, что дальше (say: { группа: [заголовок, подсказка] }), один раз
    const say = pz.say[g];
    if (say && pz.flip[g] && !pz.said[g] && !G.demo) {
      pz.said[g] = true;
      AK.UI.banner(AK.T(say[0]), AK.T(say[1]), 2.4);
    }
  }

  // Сигнал в проводах и поворот зеркал идут по часам экрана: и в замедлении, и пока игрок целится, — чтобы он целился
  // уже по тому, что вышло
  function turnMirrors(G, dt, api) {
    if (G.puzzle.echo) AK.Echo.tick(G, dt, api);
    if (G.puzzle.code?.rounds) chimes(G, dt, api);
    if (G.puzzle.wires) for (const g of AK.Wires.step(G, dt)) {
      arrive(G, g, api);
      if (G.focus) { G.focus.gridDirty = true; if (G.focus.aim) G.focus.aim.traced = null; }
    }
    for (const k of G.bricks) if (TURNS[k.kind] && k.pz.shown !== k.ang) {
      const d = k.ang - k.pz.shown, s = Math.abs(k.pz.turn) * dt / TURN_T;
      k.pz.shown = Math.abs(d) <= s ? k.ang : k.pz.shown + Math.sign(d) * s;
    }
  }

  function step(G, dt, api) {
    const pz = G.puzzle;
    if (pz.echo) AK.Echo.step(G, dt);
    AK.Shove.step(G, dt, api);
    for (const g in pz.timers) if ((pz.timers[g] -= dt) <= 0) {
      delete pz.timers[g];
      if (pz.flip[g]) toggle(G, g, G.bricks.find(k => k.pz?.fires === g) || G.paddle, api);
    }
    // Взорванный заряд возвращается, когда на его месте нет мяча; подвижный всё это время едет дальше
    for (const q of pz.grow) {
      const k = q.k;
      q.t -= dt;
      if (k.motion) { if (running(G, k)) k.pz.mt += AK.Shove.adv(G, k, dt); place(k, k.pz.mt); }
      if (q.t > 0 || overlaps(G, k)) continue;
      q.t = -1;
      k.alive = k.reborn = true; k.hp = k.maxHp; k.cracks.length = 0; k.flash = 0.7;
      if (G.focus) G.focus.gridDirty = true;
      api.sfx('heal', api.pan(k.x));
    }
    if (pz.grow.length) pz.grow = pz.grow.filter(q => !q.k.alive);
    if (pz.code && !pz.code.rounds) for (const k of pz.code.lamps) if (k.pz.ring > 0) k.pz.ring = Math.max(0, k.pz.ring - dt * 1.4);
    if (pz.code?.wrong > 0) pz.code.wrong = Math.max(0, pz.code.wrong - dt * 1.5);
    // набрано: играет вся песенка, а колокола или звёзды вспыхивают ей в такт
    if (pz.code?.song >= 0) {
      const { code } = pz, was = Math.floor(code.song), n = code.lamps.length;
      code.song += dt / BEAT;
      const i = Math.floor(code.song);
      if (i !== was) (code.order ? code.lamps.find(k => k.pz.bell === SONG[i % SONG.length]) : code.lamps[i % n]).pz.ring = 1;
      if (i > 15) code.song = -1;
    }
    for (const k of G.bricks) {
      if (!k.alive || !k.pz) continue;
      if (k.pz.cool > 0) k.pz.cool -= dt;
      if (k.motion && k.pz.mt != null) {
        if (running(G, k)) k.pz.mt += AK.Shove.adv(G, k, dt);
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
    if (pz.idle > FREE_T && G.focus && !G.focus.ready) AK.Focus.charge(G, G.paddle);
    // в демо целиться некому: мяч, который долго скачет между двух стенок, поворачивает вдоль них — вниз или к середине
    if (!G.focus && pz.idle > FREE_T && pz.idle % FREE_T < dt) for (const b of G.balls) if (!b.stuck) {
      const v = Math.hypot(b.vx, b.vy), down = Math.abs(b.vx) > Math.abs(b.vy), side = b.x > (G.L + G.R) / 2 ? -1 : 1;
      b.vx = side * v * (down ? 0.25 : 0.968); b.vy = v * (down ? 0.968 : 0.25);
    }
    if (pz.idle > IDLE_T) {
      pz.idle = 0;
      const shut = new Set(); // каждую группу — один раз: в ней бывают двери наоборот
      for (const k of G.bricks) if (k.alive && k.kind === 'door' && !doorOpen(G, k)) {
        for (const g of k.pz.needs || k.pz.group || '') if (!k.pz.needs || !pz.flip[g]) shut.add(g);
      }
      for (const g of shut) {
        const k = G.bricks.find(q => q.pz?.fires === g && q.pz.hold);
        if (k) pz.timers[g] = pz.hold[g] = k.pz.hold;
        toggle(G, g, G.paddle, api);
      }
      if (shut.size && !G.demo) AK.UI.banner(AK.T('DOORS OPEN'), AK.T('The ball was trapped too long'), 2);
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
      // прицельный бросок сквозь обычный портал продолжается по лучу; воронка доворачивает мяч, и луч кончается
      // Нора, в которую ещё не залетал: теперь видно, куда она ведёт, и оттуда можно прицелиться заново
      const news = p.dark;
      if (news) { p.dark = q.dark = false; G.puzzle.trail.push('tunnel' + p.pair + (p.x | 0)); }
      if (G.focus && (p.pull || news)) { b.precise = false; AK.Focus.enter(G, q); } else { AK.Focus.leg(b); if (p.hole && G.focus) AK.Focus.charge(G, q); }
      b.trail.length = 0;
      p.glow = q.glow = 1;
      api.sparks(p.x, p.y, 10, GROUP[p.hue], 220);
      api.sparks(q.x, q.y, 10, GROUP[q.hue], 220);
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
  function hit(G, k, api, b) {
    if (k.pz) AK.Shove.hit(G, k, b, api);
    if (k.kind === 'gong') { AK.Echo.gong(G, k, api); return; }
    if (k.kind === 'statue') { AK.Geode.ring(G, k, b); return; }
    if (k.kind !== 'switch') return;
    const pz = G.puzzle, g = k.pz.fires;
    if (k.pz.bell != null || k.pz.sky != null) {
      // Колокола и звёзды слушаются только прицельного удара: случайный отскок не портит набранное
      if (pz.code && !pz.code.done && (!G.focus || b?.precise)) press(G, k, api);
      return;
    }
    if (k.pz.aimed && G.focus && !b?.precise) { k.flash = 0.4; return; } // лампа сейфа: случайный отскок комбинацию не портит
    // Дребезг: каждый удар продлевает паузу, так что мяч, зажатый у переключателя, щёлкает им один раз
    const ready = k.pz.cool <= 0;
    k.pz.cool = SW_COOL;
    if (!ready) return;
    if (G.focus && (!k.pz.once || !flipped(G, g))) AK.Focus.charge(G, k);
    if (k.pz.hold) { // горит — удар только заводит таймер заново (и печь льёт ещё)
      pz.timers[g] = pz.hold[g] = k.pz.hold;
      if (live(G, g)) AK.Gear.flip(G, g, true);
    }
    toggle(G, g, k, api, k.pz.once || !!k.pz.hold); // once — только включает, обратно не переключает
  }
  // Бампер зажигает свою лампу (fires) — раз и навсегда
  function lamp(G, k) {
    if (!flipped(G, k.pz.fires)) toggle(G, k.pz.fires, k, AK.Gear.api, true);
  }
  // Щит сердца: не пускает мяч, пока тот не заряжен бамперами. true — удар отбит
  function shield(G, k, b, api) {
    if (!(k.pz?.shield > 0)) return false;
    if ((b?.volt || 0) < k.pz.shield) { k.flash = 0.8; api.sfx('ufoShield', api.pan(k.x)); return true; }
    k.pz.shield = 0;
    api.sparks(k.x, k.y, 26, [0.5, 0.9, 1], 480);
    api.sfx('volt', api.pan(k.x), 3);
    return false;
  }
  // Есть ли толк бить в переключатель: не тот колокол только собьёт мелодию
  // (а по слуху — какой колокол тот, прицел не подсказывает)
  const wanted = (G, k) => k.pz.bell == null || (!G.puzzle.code.done && (!!G.puzzle.code.rounds || k.pz.bell === G.puzzle.code.order[G.puzzle.code.step]));
  const PITCH = [0, 2, 4, 7]; // до, ре, ми, соль
  // Песенка по слуху: с на ноту; сколько нот помолчать, прежде чем звонить; с тишины — и башня звонит снова
  const NOTE = 0.62, FIRST_WAIT = -2.4, AGAIN_WAIT = -2, QUIET = 15;
  function chimes(G, dt, api) {
    const code = G.puzzle.code;
    for (const k of code.lamps) if (k.pz.ring > 0) k.pz.ring = Math.max(0, k.pz.ring - dt * 1.7);
    if (code.done || G.demo) return;
    if (code.play == null) { if ((code.quiet += dt) > QUIET && !code.step) { code.quiet = 0; code.play = -1; } return; }
    const was = Math.floor(code.play);
    code.play += dt / NOTE;
    const i = Math.floor(code.play);
    if (i === was || i < 0) return;
    if (i >= code.goal) { code.play = null; code.quiet = 0; return; }
    const k = code.lamps.find(q => q.pz.bell === code.order[i]);
    k.pz.ring = 1;
    api.sfx('ring', PITCH[k.pz.bell], api.pan(k.x), true);
  }
  const BEAT = 0.19, SONG = [2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 0, 1, 2, 2, 2, 2]; // с на долю; колокола по долям «Jingle Bells»
  // Удар по колоколу или звезде
  function press(G, k, api) {
    const code = G.puzzle.code, tune = code.order;
    let good = true;
    k.pz.ring = 1;
    if (tune) {
      good = k.pz.bell === tune[code.step];
      if (good) code.step++;
      else { code.step = !code.rounds && k.pz.bell === tune[0] ? 1 : 0; code.wrong = 1; }
      G.puzzle.trail.push('bell' + k.pz.bell);
      api.sfx('ring', PITCH[k.pz.bell], api.pan(k.x), good);
      if (code.rounds) { // по слуху: сбился — башня напомнит; начало повторил — вызвонит песенку до конца
        code.play = good ? null : AGAIN_WAIT; code.quiet = 0;
        if (good && code.step === code.goal && code.goal < tune.length) {
          code.goal = code.rounds[code.rounds.indexOf(code.goal) + 1]; code.step = 0; code.play = AGAIN_WAIT;
          if (!G.demo) AK.UI.banner(AK.T('RIGHT!'), AK.T('Now the whole tune. Listen'), 2.2);
        }
      }
    } else {
      for (const o of code.lamps) if (o === k || k.pz.links.includes(o.pz.sky)) {
        o.pz.lit = !o.pz.lit;
        G.puzzle.pulses.push({ x0: k.x, y0: k.y, k: o, t: 0, col: GROUP.b });
      }
      code.step = code.lamps.filter(o => o.pz.lit).length;
      G.puzzle.trail.push('star' + k.pz.sky);
      api.sfx('ring', [0, 2, 4, 5, 7, 9, 11, 12][code.step], api.pan(k.x), true); // чем больше горит, тем выше
    }
    if (good && G.focus) AK.Focus.charge(G, k);
    if (code.step < (tune || code.lamps).length || code.goal < tune?.length) return;
    code.done = true;
    code.song = 0;
    api.sfx('tune', code.tune, BEAT);
    toggle(G, code.fires, k, api, true);
  }
  // Разбит кирпич: последний ключ группы переключает её насовсем
  function destroyed(G, k, api) {
    if (G.focus) {
      G.focus.gridDirty = true;
      if (k.kind === 'key' || k.kind === 'heart' || (k.kind === 'crystal' && !G.geode)) AK.Focus.charge(G, k);
    }
    if (G.geode && k.pz?.geo != null) AK.Geode.broken(G, k);
    AK.Shove.broken(G, k, api);
    if (k.pz?.regrow) G.puzzle.grow.push({ k, t: k.pz.regrow });
    if (k.kind !== 'key' || !k.pz || !k.pz.fires) return;
    const g = k.pz.fires;
    if (!G.bricks.some(o => o.alive && o.kind === 'key' && o.pz && o.pz.fires === g)) toggle(G, g, k, api, true);
    else AK.Wires.fire(G, g, k, true); // ключей ещё хватает: сигнал добежит до общего провода
  }
  // Что снесёт заряд k0, если мяч ударит в него через t секунд: тот же расчёт, что у взрыва (game.js explode).
  // Возвращает звенья [{ k, x, y — где он будет, x0, y0 — откуда дошёл огонь }], первое — сам заряд.
  const pose = {};
  function later(G, k, t) {
    if (!k.motion || k.pz?.mt == null) return k;
    return P.pose(k.motion, k.bx, k.by, k.bang, k.pz.mt + (running(G, k) ? AK.Shove.ahead(G, k, t) : 0), pose);
  }
  function chain(G, k0, t) {
    const { x, y } = later(G, k0, t), out = [{ k: k0, x, y, x0: x, y0: y, t }], seen = new Set([k0]);
    for (const from of out) {
      if (from.k.kind !== 'explosive') continue;
      const when = from.t + (from.k === k0 ? G.FUSE : G.FUSE_NEXT);
      for (const k of G.bricks) {
        if (!k.alive || k.ghost || FIXED[k.kind] || k.hp > 2 || seen.has(k)) continue;
        const p = later(G, k, when);
        if (Math.hypot(p.x - from.x, p.y - from.y) - k.rad * 0.5 >= G.BLAST_R) continue;
        seen.add(k);
        out.push({ k, x: p.x, y: p.y, x0: from.x, y0: from.y, t: when });
      }
    }
    return out;
  }
  // Сколько ещё бить до конца уровня: сердца или все бьющиеся
  function remaining(G) {
    if (G.geode) return AK.Geode.left(G);
    if (G.disco) return AK.Disco.left(G);
    let n = 0;
    for (const k of G.bricks) {
      if (!k.alive) continue;
      if (G.puzzle.goal === 'hearts' ? k.kind === 'heart' : !FIXED[k.kind]) n++;
    }
    return n;
  }

  AK.Puzzle = {
    FIXED, GROUP, BELLS, SW_COOL, build, handIndex, levelOf, start, toggle, step, turnMirrors, ball, passes, hit, lamp, shield, wanted, destroyed, chain, remaining,
    flipped, live, doorOpen, running, portalOn, angleOf, settle, place,
  };
})(window.AK);
