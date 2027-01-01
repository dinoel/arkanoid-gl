'use strict';
// Моря «Классики»: по четыре уровня, четвёртый — босс. Новое приходит понемногу и на все десять морей: первое — про
// взрывы, второе — про бамперы, третье — про тарелку и медуз, дальше ветер, лава, пресс и так до ночного океана.
// Здесь расписание (at), рисунки первых двенадцати уровней (HAND) и вторая стена, которая опускается сверху, когда
// первая наполовину разбита (wave). После сорокового уровня моря идут по второму кругу, и открыто уже всё.
// Головоломки, корабли и фон меню сюда не заглядывают: у них свой порядок.
(function (AK) {
  const { U, P } = AK;
  const { TAU, clamp } = U;
  const CX = 360, T = 72, STAGES = 4;

  // ---------- Расписание ----------
  // add — какие кирпичи открываются, mobs — кто прилетает в тарелке
  const LIST = [
    { name: 'Ember Shallows', boss: 'serpent', add: ['explosive', 'crystal', 'glass', 'armor'] },
    { name: 'Ghost Harbour', boss: 'galleon', add: [] },
    { name: 'Moonlit Lagoon', boss: 'jelly', add: [], mobs: ['jelly'] },
    { name: 'Windy Strait', boss: 'manta', add: ['phase'] },
    { name: 'Lava Coast', boss: 'phoenix', add: [] },
    { name: 'Iron Reef', boss: 'colossus', add: [], mobs: ['urchin'] },
    { name: 'Clockwork Deep', boss: 'nautilus', add: ['regen'] },
    { name: 'Cannon Sound', boss: 'gorgon', add: ['steel'] },
    { name: 'Drowned City', boss: 'angler', add: [], mobs: ['trilo'] },
    { name: 'Night Ocean', boss: 'sun', add: [] },
  ];
  // Машины уровня: сначала новая одна, потом вместе со старой. Вторые уровни морей — без машин: там две стены
  const GEARS = {
    5: ['bumper'], 6: ['bumper'], 7: ['bumper'], 11: ['bumper'], 13: ['fan'], 15: ['fan', 'bumper'], 17: ['lava'], 19: ['lava', 'fan'],
    21: ['press'], 23: ['press', 'lava'], 25: ['maker'], 27: ['maker', 'press'], 29: ['cannon'], 31: ['cannon', 'maker'],
    33: ['cannon'], 35: ['bumper'], 37: ['cannon', 'fan'], 39: ['lava'],
  };
  // События посреди уровня (events.js). Машины и кирпичи к тринадцатому уровню уже не удивляют, поэтому дальше приходят они:
  // сначала каждое одно и там, где другой новинки нет, потом — по два и вместе с машинами
  const EVENTS = {
    14: ['bubbles'], 17: ['bubbles'], 18: ['squall'], 19: ['bubbles'], 22: ['chest'], 23: ['squall'], 25: ['chest'], 26: ['tide'], 27: ['bubbles', 'chest'],
    29: ['tide'], 30: ['whale'], 31: ['squall', 'bubbles'], 33: ['whale'], 34: ['chest'], 35: ['squall'], 37: ['bubbles', 'tide'], 38: ['whale'], 39: ['bubbles'],
  };
  // Темнота (lamps.js) в двух последних морях, на втором и третьем уровнях: море → как там видно. Она и сама — затея, и
  // немалая, поэтому остального на этих уровнях меньше
  const NIGHTS = { 9: 'city', 10: 'glow' };
  const LEVELS = LIST.length * STAGES;
  // На втором круге морей — по два на уровень, у каждого уровня свои
  const again = n => { const k = AK.Events.KINDS, a = (n * 7 + (n >> 2)) % k.length; return [k[a], k[(a + 1 + (n % (k.length - 1))) % k.length]]; };

  // route — свой путь (voyage.js): номера морей по порядку похода; null — все десять подряд. salt — чем этот поход не похож на
  // другие, bend — чем его меняют дары
  const Seas = AK.Seas = { LIST, STAGES, LEVELS, only: null, route: null, salt: 1, bend: null };
  // Какое море на k-м месте похода (с нуля). Дальше выбранного — первое, где в этом круге ещё не были
  Seas.id = k => {
    if (!Seas.route) return k % LIST.length + 1;
    const r = Seas.route.slice(0, k + 1);
    while (r.length <= k) { const been = new Set(r.slice(r.length - r.length % LIST.length)); r.push(LIST.findIndex((_, i) => !been.has(i + 1)) + 1); }
    return r[k];
  };
  const memo = new Map();
  // Что открыто на уровне level: sea — номер моря с единицы, no — которое оно в этом круге похода, stage — место в нём, kinds — кирпичи, more — во сколько раз чаще
  // новые, gears — машины (null — какие выпадут), mobs, saucer, wave — вторая стена, night, boss, dark — темнота, d — сложность для раскладок
  Seas.at = level => { const o = plan(level); return Seas.bend ? Seas.bend(o) : o; };
  // На своём пути море узнаётся по кирпичам, машинам, событиям и свету, а трудность — от места в походе: он для тех, кто уже
  // победил нескольких боссов, и начинается не с самого лёгкого
  const LEAD = 1.5;
  function plan(level) {
    const n = level - 1, lap = Math.floor(n / LEVELS), at = Math.floor((n % LEVELS) / STAGES), stage = (n % STAGES) + 1, own = !!Seas.route;
    const ids = own ? Array.from({ length: at + 1 }, (_, k) => Seas.id(lap * LIST.length + k) - 1) : null, key = own ? `${level}:${Seas.salt}:${ids.join()}` : level;
    if (memo.has(key)) return memo.get(key);
    const i = own ? ids[at] : at, sea = LIST[i], home = i * STAGES + stage, hard = own ? Math.min(9, at + LEAD) : at, chance = own ? U.seedFrom(Seas.salt, level) : 0;
    const past = lap ? LIST : own ? [LIST[0], ...ids.map(k => LIST[k])] : LIST.slice(0, i + 1), o = {
      sea: i + 1, no: at + 1, stage, lap, name: sea.name, boss: sea.boss,
      kinds: new Set(past.flatMap(s => s.add)), more: lap ? {} : Object.fromEntries(sea.add.filter(k => k !== 'steel').map(k => [k, 2.2])), // лишняя сталь только отбивает мяч
      gears: lap ? null : GEARS[home] || [], mobs: new Set(past.flatMap(s => s.mobs || [])),
      saucer: (lap > 0 || own || i >= 2) && stage < STAGES, wave: stage === 2 && (lap > 0 || Math.max(at, i) >= 3), night: i === 9,
      dark: (stage === 2 || stage === 3) && NIGHTS[i + 1] || null,
      events: stage === STAGES ? [] : lap ? again(n) : EVENTS[home] || (own && stage !== 2 ? again(chance % 97).slice(0, 1) : []),
      hand: lap || (own && (at > 2 || chance % 2)) ? null : HAND[home] || null, // на своём пути рисунки первых морей — через раз
      d: lap ? 12 : Math.round(clamp(1.1 * hard + 0.4 * (stage - 1), 0, 12)),
      speed: Math.min(660, 475 + 17 * (lap ? 10 : hard) + 14 * Math.min(hard, 1) + 7 * (stage - 1)), // мяча, px/с; первое море учит, дальше уже нет
      slim: 1 - 0.027 * (lap ? 9 : hard) - 0.02 * Math.min(hard, 1), // ракетка от моря к морю чуть уже
    };
    if (o.wave) o.gears = [];
    if (lap && o.dark) o.events = o.events.slice(0, 1);
    // Не больше трёх затей на уровень: где машины и события уже набрали их, тарелки нет; нет её и в темноте. На втором круге она — на уровнях с двумя
    // стенами: там машин не бывает
    if (o.dark || (lap ? !o.wave : o.gears.length + o.events.length > 2)) o.saucer = false;
    if (o.saucer && !o.mobs.size) o.mobs = new Set(['jelly']);
    o.back = stage < STAGES && (level >= 5 || own) ? 0.6 : 0; // какую долю кирпичей море потом вынесет ещё (more)
    memo.set(key, o);
    return o;
  }
  // Что игрок встретит на уровне, новое вперёд: для карточки перед ним (chart.js), больше трёх там не разглядеть
  Seas.ahead = level => {
    const o = Seas.at(level), sea = LIST[o.sea - 1], hand = o.hand?.({ q: 1, ball: 8, big: false, B: AK.LevelGen.bounds });
    if (o.stage === STAGES) return [];
    // событие, которого ещё не было, — первым: остальное на этом уровне уже знакомо
    const news = o.lap || Seas.route ? [] : o.events.filter(k => !Object.keys(EVENTS).some(l => l < level && EVENTS[l].includes(k)));
    const drawn = hand && new Set([...hand.make(), ...(hand.wave?.() || [])].map(s => s.kind));
    return [...new Set([
      ...news, ...(o.dark ? ['dark'] : []),
      ...(o.wave || hand?.wave ? ['waves'] : []), ...(o.gears || []), ...(o.lap ? [] : [...(o.saucer ? sea.mobs || [] : []), ...sea.add.filter(k => k !== 'crystal' && (!drawn || drawn.has(k)))]),
      ...(o.night && !o.dark ? ['night'] : []), ...o.events, ...(o.saucer ? ['saucer'] : []),
    ])].slice(0, 3);
  };
  // Уровень, с которого начинается море
  Seas.first = sea => (sea - 1) * STAGES + 1;
  // Чьё море: номер по имени босса
  Seas.of = boss => LIST.findIndex(s => s.boss === boss) + 1;

  // ---------- Рисунки первых уровней ----------
  // Чем рисуют: k = { rng, q — во сколько раз крупнее обычного, ball — радиус мяча, big — телефон, B — зона раскладки }.
  // Стороны знаков — как в отсеках кораблей (levelgen.js SYM); ещё o — золотой, A — броня снизу, x — цветной (tint).
  const MARK = {
    '#': ['normal', 1], '=': ['strong', 2], '*': ['explosive', 1], g: ['glass', 1], c: ['crystal', 2], a: ['armor', 1], A: ['armor', 1], o: ['normal', 1], x: ['normal', 1],
  };
  function spec(ch, s) {
    [s.kind, s.hp] = MARK[ch];
    if (ch === 'o') s.food = true;
    if (ch === 'A') s.face = 'down';
    return s;
  }
  // Ряды плит: в каждой строке одна и та же сетка; ~ в конце — ряд качается, соседние навстречу
  function wall(k, rows, { y = k.B.T, id = 0, tint, h = 26, pitch = 30, w0 = k.B.R - k.B.L } = {}) {
    const out = [], n = rows[0].replace('~', '').length, cw = w0 / n, L = CX - w0 / 2, f = 0.62;
    let slid = 0;
    rows.forEach((row, r) => {
      const motion = row.endsWith('~') ? { type: 'slide', amp: cw * 0.6 * (slid++ % 2 ? -1 : 1), f, ph: 0 } : null;
      for (let c = 0; c < n; c++) {
        const ch = row[c];
        if (ch === '.') continue;
        const s = spec(ch, { x: L + cw * (c + 0.5), y: y + (pitch * r + h / 2) * k.q, local: P.rect(cw - 4, h * k.q), ang: 0, key: [id + r, c], t: rows.length > 1 ? r / (rows.length - 1) : 0, motion });
        if (ch === 'x') s.col = tint;
        out.push(s);
      }
    });
    return out;
  }
  // Соты: чётные строки длиннее нечётных на клетку
  function comb(k, rows, { r, y = k.B.T, id = 0, tint } = {}) {
    const out = [], w = Math.sqrt(3) * r, local = P.ngon(6, r - 2.4, -Math.PI / 2);
    rows.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch === '.') return;
      const s = spec(ch, { x: CX + (i - (row.length - 1) / 2) * w, y: y + r + j * 1.5 * r, local, ang: 0, key: [id + j, i], t: j / (rows.length - 1) });
      if (ch === 'x') s.col = tint;
      out.push(s);
    }));
    return out;
  }
  // Кольцо: n мест по кругу, skip(j) — пропуски, w — вращение; round — кружки радиуса r, иначе дуги толщиной h
  function ring({ cx, cy, R, n, w = 0, r = 0, h = 0, skip, mark = () => '#', id = 0, t = 0, a0 = 0 }) {
    const out = [];
    for (let j = 0; j < n; j++) {
      if (skip && skip(j)) continue;
      const a = a0 + (j / n) * TAU, s = { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a), key: [id, j], t: t + 0.12 * Math.sin(a), ang: 0 };
      if (r) { s.circle = r; s.local = P.ngon(24, r); } else {
        const poly = P.sector(R - h / 2, R + h / 2, a - Math.PI / n + 3 / R, a + Math.PI / n - 3 / R), [gx, gy] = P.centroid(poly);
        s.x = cx + gx; s.y = cy + gy; s.local = P.centered(poly);
        if (w) s.motion = { type: 'orbit', cx, cy, r: Math.hypot(gx, gy), a0: Math.atan2(gy, gx), w };
      }
      if (r && w) s.motion = { type: 'orbit', cx, cy, r: R, a0: a, w };
      out.push(spec(mark(j), s));
    }
    return out;
  }
  const dot = (ch, x, y, r, id) => spec(ch, { x, y, circle: r, local: P.ngon(24, r), ang: 0, key: [id, 0], t: 0.5 });

  // hue и spread — цвета уровня; wave — вторая стена; at — где стоят бамперы; ufo — через сколько секунд тарелка;
  // hint — подсказка вместо имени раскладки; shade — чья тень проплывает за стеной
  const HAND = {
    // Чаша, снизу вся во взрывчатке: куда бы ни попал первый мяч, рванёт весь край. Внутри остаётся горка с двумя зарядами
    1: k => ({ hue: 0.03, spread: 0.14, title: 'First Spark', make: () => wall(k, k.big
      ? ['.###c###.', '###*#*###', '*#######*', '.*##o##*.', '..*###*..', '...*#*...', '....*....']
      : ['.####c####.', '###*###*###', '###########', '*#########*', '.*###o###*.', '..*#####*..', '...*###*...', '....*#*....', '.....*.....']) }),
    // Витраж: мяч пролетает стекло насквозь, а рыба из цветных сот его отбивает
    2: k => ({ hue: 0.53, spread: 0.12, title: 'Stained Glass', hint: 'The ball flies right through glass', make: () => comb(k, k.big
      ? ['ggggggggg', 'ggxxxxgg', 'xgxxxoxgg', 'xxxxxxcx', 'xgxxxoxgg', 'ggxxxxgg', 'ggggggggg']
      : ['ggggggggggg', 'gggxxxxggg', 'xggxxoxxxgg', 'xxgxxxxxcx', 'xggxxoxxxgg', 'gggxxxxggg', 'ggggggggggg'], { r: 38 * (k.big ? 1 : 0.74), tint: [1, 0.45, 0.1] }) }),
    // Щит, а за ним крепость: первая половина уровня закрыта бронёй снизу, вторая стена приезжает сверху
    3: k => ({ hue: 0.6, spread: 0.2, title: 'Shield Wall', hint: 'Knock the armour off, then break the brick', shade: 'serpent',
      make: () => wall(k, k.big ? ['#*=oo=*#', '#=#cc#=#', 'AAAAAAAA'] : ['.##=oo=##.', '##*=cc=*##', '#=#=##=#=#', 'AAAAAAAAAA']),
      wave: () => wall(k, k.big ? ['=#*##*#=', '#go==og#', '=......='] : ['=.##**##.=', '##=#oo#=##', '#gg=..=gg#', 'AAA....AAA'], { id: 20 }) }),
    // Пинбол: три бампера внутри двух медленных колец с воротами
    5: k => ({ hue: 0.8, spread: 0.25, title: 'Pinball', at: { x: CX, y: 350 }, make: () => {
      const c = { cx: CX, cy: 350 }, r = k.big ? 21 : 18, n = k.big ? 20 : 24, m = k.big ? 26 : 32;
      return ring({ ...c, R: k.big ? 190 : 176, n, r, w: 0.24, skip: j => j % (n / 2) < 2, mark: j => (j % (n / 2) === 5 ? '*' : j % 4 === 3 ? '=' : '#'), id: 1, t: 0.2 })
        .concat(ring({ ...c, R: k.big ? 245 : 230, n: m, r, w: -0.16, skip: j => j % (m / 2) < 2, mark: j => (j % (m / 2) === 7 ? 'o' : j % (m / 2) === 4 ? 'g' : j % 2 ? '#' : '='), id: 2, t: 0.7 }))
        .concat(wall(k, k.big ? ['=......=', '#......#'] : ['##........##', '#..........#', '#..........#'], { id: 40 }))
        .concat(wall(k, k.big ? ['#......#'] : ['#..........#', '##........##'], { id: 50, y: k.big ? 560 : 540 }));
    } }),
    // Гроза: цветы с зарядом внутри. Молния от бампера достаёт до сердцевины, а внешние лепестки взрыв не берёт
    6: k => {
      const z = k.big ? 1 : 0.92, x = 219, a = 20 * z, b = 60 * z, c = 92 * z;
      const bloom = (cx, cy, id, w, two) => [dot('*', cx, cy, a, id)].concat(ring({ cx, cy, R: (a + b) / 2 + 3, n: 6, h: b - a - 6, w, id: id + 1, t: id / 60 }),
        two ? ring({ cx, cy, R: (b + c) / 2 + 3, n: 10, h: c - b - 6, w: -w * 0.7, id: id + 2, t: id / 60 + 0.25, mark: j => (j === id % 10 ? 'o' : j % 2 ? '#' : '=') }) : []);
      return { hue: 0.55, spread: 0.45, title: 'Thunderstorm', hint: 'Lightning sets off the charges', at: { x: CX, y: 370 }, make: () => [
        ...bloom(CX - x, 206, 10, 0.5, true), ...bloom(CX + x, 206, 21, -0.5, true), ...bloom(CX, 172, 32, 0.6), ...bloom(CX - x, 408, 43, -0.4, true), ...bloom(CX + x, 408, 54, 0.4, true)] };
    },
    // Ворота: ряды ездят навстречу над бамперами
    7: k => ({ hue: 0.36, spread: 0.3, title: 'Sliding Gates', hint: 'Two walls: the second one comes from above', shade: 'galleon', at: { x: CX, y: 425 },
      make: () => wall(k, k.big ? ['.=#==#=.~', '.#*oo*#.~', '.=#==#=.~', '#=....=#', '=#....#=', '#=....=#'] : ['.=#=#=#=#=.~', '.#*##o##*#.~', '.#=#=#=#=#.~', '#=#.....#=#', '=#=.....=#=', '#=#.....#=#']),
      wave: () => wall(k, k.big ? ['#=#==#=#', '.=#cc#=.~', '.#=##=#.~', '.=*##*=.~', 'o=....=o', '=#....#=', '#=....=#'] : ['#=#=#=#=#=#', '.g=##c##=g.~', '.=#*#=#*#=.~', '.#=#=#=#=#.~', '#=#.....#=#', 'o#=.....=#o'], { id: 20 }) }),
    // Солнце, три орбиты и пояс астероидов; тарелка прилетает сразу
    9: k => ({ hue: 0.09, spread: 0.55, title: 'Little Solar System', ufo: [3, 4], make: () => {
      const c = { cx: CX, cy: 348 }, z = k.big ? 1 : 0.92;
      return [dot('*', c.cx, c.cy, 40 * z, 1)]
        .concat(ring({ ...c, R: 86 * z, n: 8, h: 34 * z, w: 0.34, id: 2, t: 0.1, mark: j => (j % 2 ? '=' : '#') }))
        .concat(ring({ ...c, R: 146 * z, n: k.big ? 12 : 14, r: (k.big ? 25 : 21), w: -0.26, id: 3, t: 0.45, mark: j => (j % 4 === 1 ? 'g' : '#') }))
        .concat(ring({ ...c, R: 208 * z, n: k.big ? 16 : 20, h: 34 * z, w: 0.18, id: 4, t: 0.85, skip: j => j % (k.big ? 8 : 10) === 0, mark: j => (j % 5 === 2 ? 'o' : j % 8 === 5 ? '*' : j % 3 ? '#' : '=') }))
        .concat(ring({ ...c, R: 250 * z, n: k.big ? 28 : 36, r: k.big ? 20 : 17, w: -0.1, id: 5, t: 1, skip: j => j % (k.big ? 7 : 9) < 2, mark: j => (j % 3 === 1 ? '=' : '#') }));
    } }),
    // Сундук с золотом: медуза вытягивает его лучом
    10: k => ({ hue: 0.11, spread: 0.1, title: 'Treasure Chest', hint: 'The jellyfish is after the gold', ufo: [2, 3],
      make: () => wall(k, k.big ? ['.#=##=#.', '==#cc#==', '=oooooo=', '=*oooo*=', '==#==#==', 'AAA..AAA']
        : ['..#=#==#=#..', '.==##cc##==.', '.=oooooooo=.', '.=*oooooo*=.', '.=#=#==#=#=.', '.=#==##==#=.', '.AAAA..AAAA.']) }),
    // Перекрёстный огонь: тарелка висит под бамперами, стен опять две
    11: k => ({ hue: 0.93, spread: 0.35, title: 'Crossfire', shade: 'jelly', at: { x: CX, y: 415 }, ufo: [6, 8],
      make: () => wall(k, k.big ? ['#=*##*=#', '#go==og#', '=#....#=', '#=....=#', '=#....#='] : ['#=#*#==#*#=#', '##go=##=og##', '#=##=##=##=#', '=#=......=#=', '#=#......#=#', '=#........#=']),
      wave: () => wall(k, k.big ? ['#=#==#=#', '=#cggc#=', '#*=##=*#', '=#=##=#=', '#=....=#', '=#....#=', 'AA....AA'] : ['#==#=##=#==#', '#=#cggggc#=#', '##*=####=*##', '=#=#=##=#=#=', '#=#......#=#', 'AA........AA'], { id: 20 }) }),
  };

  // ---------- Уровень с двумя стенами от генератора ----------
  // Стена — один-два отсека из библиотеки кораблей (levelgen.js ROOMS): она невысокая, и вторая встаёт над ней
  // rows — сколько рядов в неё помещается, cols — кирпичей в ряду; отсеки с новым для этого моря кирпичом — в первую очередь
  Seas.rooms = (at, rng, rows, cols) => {
    const shut = c => (c === 'p' && !at.kinds.has('phase')) || (c === 'r' && !at.kinds.has('regen'));
    const fresh = r => Object.keys(at.more).some(k => r.rows.join('').includes(k === 'phase' ? 'p' : k === 'regen' ? 'r' : ' '));
    const list = AK.LevelGen.ROOMS.filter(r => r.rows && r.rows.length <= rows && ![...r.rows.join('')].some(shut));
    // кирпичей в видимой части отсека
    const skip = (12 - cols) / 2, size = r => r.rows.reduce((n, s) => n + s.slice(skip, 12 - skip).replace(/[.~]/g, '').length, 0);
    const a = rng.weighted(list.map(r => [r, fresh(r) ? 4 : 1])), rest = list.filter(r => r !== a && r.rows.length + a.rows.length + 1 <= rows);
    // негусто — добавляем сплошной ряд
    const two = rest.length ? [a, rng.weighted(rest.map(r => [r, size(r)]))] : [a], left = rows - two.reduce((n, r) => n + r.rows.length + 1, 0);
    if (left > 0 && two.reduce((n, r) => n + size(r), 0) < cols * 3) two.push({ rows: Array(Math.min(left, 2)).fill('#'.repeat(12)) });
    return two;
  };

  // ---------- Вторая стена ----------
  // Пока её нет, она записана в G.wave.next. Осталась от первой часть LEFT — вторая едет сверху и толкает остатки
  // перед собой: между ними всегда GAP мяча, чтобы мяч не зажало. Кого прижало к бамперу или загнало ниже LOW — тот лопается.
  const LEFT = 0.45, FALL_T = 1.9, GAP = 3, LOW = 640;
  Seas.start = (G, lv) => {
    G.wave = lv.wave ? { next: lv.wave, n: 0, need: 0, t: 0, d: 0, run: false, ball: G.size.ball } : null;
    if (G.wave) G.wave.need = Math.floor(G.bricks.filter(k => !G.isFixed(k)).length * LEFT);
    // Две стены подряд — море добавит на места второй, когда она приедет; сделанным вручную уровням хватает и двух стен
    const later = G.wave && G.sea?.wave, own = !G.sea?.back || G.boss || (G.wave && !later) ? [] : later ? lv.wave.filter(s => !G.isFixed(s))
      : G.bricks.map((k, i) => ({ k, s: lv.bricks[i] })).filter(({ k }) => !G.isFixed(k) && !k.gear);
    const hits = G.bricks.reduce((s, k) => s + (k.kind === 'steel' ? 2 : G.isFixed(k) ? 0 : k.hp), 0);
    const far = clamp((G.level - FAR) / 12, 0, 1); // чем дальше море, тем мяч быстрее и тем больше ему нужно кирпичей
    const spare = (TOUGH + 65 * far - hits) / 2; // на столько кирпичей ещё хватит: каждый держит два удара
    const n = Math.min(Math.round(own.length * (G.sea?.back || 0)), PLENTY + 18 * far - own.length, spare) | 0;
    let rest = AK.Flow.skill >= TWICE ? Math.round(n * 0.7) : 0;
    if (G.level > FAR) rest = Math.max(rest, Math.min(2 * n, ENOUGH + 30 * far - own.length - n - (later ? G.bricks.length : 0), spare - n) | 0);
    if (rest % n < 5) rest -= rest % n; // ради пары кирпичей море не шумит
    G.more = own.length > 11 && n > 7 ? { own: later ? null : own, n, rest, need: Math.floor(own.length * BACK), fly: null } : null;
    G.shade = lv.shade ? { kind: lv.shade, t: 0, on: false } : null;
  };
  // Кирпичи, которые ещё приедут: уровень без них не кончен
  Seas.coming = G => (G.wave?.next ? G.wave.next.length : 0) + (G.more ? (G.more.fly ? 0 : G.more.n) + G.more.rest : 0);
  const top = k => (k.circle ? k.y - k.circle : k.world.reduce((m, v, i) => (i % 2 && v < m ? v : m), Infinity));
  const low = k => (k.circle ? k.y + k.circle : k.world.reduce((m, v, i) => (i % 2 && v > m ? v : m), -Infinity));
  function arrive(G, w, api) {
    const add = w.next.map(api.makeBrick), old = G.bricks.filter(k => k.alive && !G.isFixed(k) && !k.gear);
    const floor = Math.max(...add.map(low)), head = old.length ? Math.min(...old.map(top)) : Infinity;
    // d — путь второй стены, gap — на столько первой уходить вниз, чтобы освободить место
    w.specs = w.next; w.next = null; w.run = true; w.t = 0;
    w.d = floor - T + 60; w.floor = floor; w.push = Math.max(0, floor + GAP * w.ball - head); w.head = head;
    w.add = add; w.old = old;
    for (const k of add) { k.oy = -w.d; k.ov = 0; k.dirty = true; }
    for (const k of old) { k.oy = 0; k.ov = 0; }
    G.bricks.push(...add);
    api.markFood(add);
    for (const d of G.debris) d.still = 0; // осколки, что лежали на кирпичах, поедут дальше
    if (!G.demo) AK.UI.banner(AK.T('SECOND WALL'), '', 1.5);
    api.sfx('pressGo', 0);
    G.shake = Math.max(G.shake, 5);
  }
  // Положение второй стены: сначала быстро, под конец мягко садится
  Seas.step = (G, dt, api) => {
    const s = G.shade;
    if (s && G.state === 'play') { s.t += dt; if (s.t > SHADE_IN && !s.on) { s.on = true; api.sfx('hush', 0); } if (s.t > SHADE_IN + SHADE_T) G.shade = null; }
    if (G.more && G.state !== 'over') more(G, G.more, dt, api);
    const w = G.wave;
    if (!w || G.state === 'over') return;
    if (w.next) { if (!(G.event && (w.held = (w.held || 0) + dt) < 8) && G.bricks.reduce((n, k) => n + (k.alive && !G.isFixed(k) ? 1 : 0), 0) <= w.need) arrive(G, w, api); else return; }
    if (!w.run) return;
    w.t += dt;
    const u = Math.min(1, w.t / FALL_T), off = -w.d * (1 - Math.sin((u * Math.PI) / 2)), v = u < 1 ? (w.d * Math.PI) / 2 / FALL_T * Math.cos((u * Math.PI) / 2) : 0;
    // первая стена трогается, когда вторая до неё доехала
    const push = clamp(w.floor + off + GAP * w.ball - w.head, 0, w.push), going = push > 0 && push < w.push ? v : 0;
    for (const k of w.add) { k.oy = off; k.ov = v; k.dirty = true; }
    for (const k of w.old) if (k.alive) { k.oy = push; k.ov = going; k.dirty = true; }
    const jam = G.gears.map(g => g.k).filter(k => k.alive && G.isFixed(k));
    if (going) for (const k of w.old) {
      if (!k.alive) continue;
      if (low(k) > LOW || jam.some(o => (o.circle && !k.circle ? P.circleVsPoly(o.x, o.y, o.circle, k.world, k.orient) : Math.hypot(o.x - k.x, o.y - k.y) < o.rad + k.rad * 0.8))) api.crush(k);
    }
    if (u < 1) return;
    for (const k of [...w.add, ...w.old]) settle(k);
    if (G.more && !G.more.own) G.more.own = w.add.map((k, i) => ({ k, s: w.specs[i] })).filter(({ k }) => !G.isFixed(k) && !k.gear);
    w.run = false; w.add = w.old = null;
  };
  // ---------- Море приносит кирпичи ----------
  // Осталось меньше BACK (а если стены две — от второй) — и из воды всплывают новые, каждый в своём пузыре, на места разбитых, через
  // один. Пока летят, мяч их не задевает; долетел — пузырь лопается, и кирпич как кирпич. В каждом третьем — золото. Всего с
  // ними не больше PLENTY, а ударов — не больше TOUGH (сталь не разбить, но мячу она мешает — считается за два): где
  // кирпичей и так много или они крепкие, море добавит меньше или ничего, а то уровень затянется
  // Хорошему игроку (flow.js skill от TWICE) — ещё раз, поменьше: иначе он проходит уровень слишком быстро
  // А в дальних морях, за уровнем FAR, — всем и до трёх раз, пока кирпичей за уровень не наберётся ENOUGH
  const BACK = 0.38, PLENTY = 112, TOUGH = 210, TWICE = 0.45, FAR = 24, ENOUGH = 84, FLY = 1.5, EACH = 0.07;
  const box = k => { const b = [Infinity, -Infinity, Infinity, -Infinity]; for (let i = 0; i < k.world.length; i += 2) { b[0] = Math.min(b[0], k.world[i]); b[1] = Math.max(b[1], k.world[i]); b[2] = Math.min(b[2], k.world[i + 1]); b[3] = Math.max(b[3], k.world[i + 1]); } return b; };
  const meet = (a, b) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2];
  function more(G, m, dt, api) {
    if (!m.fly) {
      if (!m.own || (G.event && (m.held = (m.held || 0) + dt) < 8)) return; // вторая стена ещё не приехала; идёт событие — подождём
      if (G.state !== 'play' || G.bricks.reduce((n, k) => n + (k.alive && !G.isFixed(k) ? 1 : 0), 0) > m.need) return;
      const busy = G.bricks.filter(k => k.alive).map(box), odd = s => ((s.key?.[0] || 0) + (s.key?.[1] || 0)) % 2;
      const list = m.own.filter(({ k }) => !k.alive && !busy.some(b => meet(b, box(k)))).sort((a, b) => odd(a.s) - odd(b.s) || a.s.y - b.s.y).slice(0, m.n);
      m.fly = list.map(({ s }, i) => {
        const tough = s.kind === 'strong', k = api.makeBrick(AK.LevelGen.harden([Object.assign({}, s, { kind: tough ? 'strong' : 'normal', hp: tough ? 2 : 1, plus: 0, armor: null, food: i % 3 === 1 })])[0]);
        k.ghost = true; k.raft = -EACH * i; k.deep = 940 - k.by; k.oy = k.deep; k.ov = 0; k.dirty = true;
        return k;
      });
      G.bricks.push(...m.fly);
      if (m.fly.some(k => k.food)) api.markFood(m.fly);
      if (m.fly.length) AK.UI.banner(AK.T('MORE BRICKS!'), AK.T('The sea washes them up'), 1.8);
      api.sfx('wash', 0);
    }
    if (!m.fly.length) { if (m.rest) { m.n = Math.min(m.n, m.rest); m.rest -= m.n; m.fly = null; } return; }
    for (const k of m.fly) {
      k.raft += dt;
      const u = clamp(k.raft / FLY, 0, 1);
      if (u < 1) { const w = u * u * (3 - 2 * u); k.oy = k.deep * (1 - w); k.ov = (-k.deep * 6 * u * (1 - u)) / FLY; k.dirty = true; continue; }
      k.oy = k.ov = 0; k.dirty = true;
      if (!k.alive || G.balls.some(b => Math.hypot(b.x - k.x, b.y - k.y) < k.rad + b.r + 3)) continue; // мяч как раз здесь — подождём
      k.raft = null; k.ghost = false; k.flash = 0.7;
      api.sfx('pop', api.pan(k.x));
    }
    m.fly = m.fly.filter(k => k.raft != null);
  }
  // Приехала: сдвиг входит в место кирпича, и дальше он — обычный
  function settle(k) {
    const dy = k.oy, m = k.motion;
    k.oy = k.ov = 0; k.by += dy; k.dirty = true;
    if (m && m.type !== 'slide') k.motion = Object.assign({}, m, m.type === 'swing' ? { py: m.py + dy } : { cy: m.cy + dy });
  }

  // ---------- Тень босса ----------
  // На третьем уровне моря за стеной медленно проплывает тот, кто ждёт на четвёртом
  const SHADE_IN = 7, SHADE_T = 9;
  Seas.SHADE = { IN: SHADE_IN, T: SHADE_T };
  const DARK = [0.004, 0.01, 0.028];
  const SHAPE = {
    // Змей: тело волной, голова впереди, горит глаз
    serpent(R, x, y, dir, t, a) {
      const at = i => [x - dir * i * 21, y + 40 * Math.sin(i * 0.42 - t * 2.4) * Math.min(1, 0.35 + i * 0.12)], N = 22;
      for (let i = N; i >= 0; i--) {
        const [u, v] = at(i), r = (i < 3 ? 25 - i : 24 * (1 - i / (N + 3))) + 3;
        R.color(1, 0.3, 0.08, 0.05 * a, 1); R.soft(u, v, r * 2.1);
        R.color(...DARK, 0.62 * a); R.disc(u, v, r);
        if (i % 2 && i > 2 && i < N - 2) R.tri(u - 9, v - r + 3, u + 9, v - r + 3, u - dir * 6, v - r - 13);
      }
      const [u, v] = at(0);
      R.color(...DARK, 0.7 * a); R.poly([u - dir * 6, v - 22, u + dir * 44, v - 5, u + dir * 40, v + 6, u - dir * 6, v + 20]);
      R.color(1, 0.36, 0.08, 0.5 * a, 1); R.soft(u + dir * 12, v - 8, 26);
      R.color(1, 0.75, 0.3, 0.95 * a, 1); R.disc(u + dir * 12, v - 8, 3.6);
    },
    // Галеон: идёт по горизонту, в кормовых окнах зелёный огонь
    galleon(R, x, y, dir, t, a) {
      const b = 5 * Math.sin(t * 1.3), Y = 742 + b, tilt = 0.02 * Math.sin(t * 1.1), X = u => x + dir * u, P2 = (u, v) => [X(u), Y - v - u * tilt], many = list => list.flatMap(([u, v]) => P2(u, v));
      R.color(0.3, 1, 0.65, 0.07 * a, 1); R.soft(x, Y - 70, 190);
      R.color(...DARK, 0.78 * a);
      R.poly(many([[-104, 46], [-96, 4], [-70, -10], [66, -10], [100, 22], [70, 24], [-56, 24], [-62, 46]]));
      for (const [m, h, w] of [[-52, 132, 32], [2, 168, 40], [52, 126, 30]]) {
        const [p0, p1] = P2(m, 20), [p2, p3] = P2(m, h);
        R.color(...DARK, 0.8 * a); R.line(p0, p1, p2, p3, 4);
        for (let s = 0; s < 3; s++) { // паруса с дырами: сквозь них просвечивает закат
          const v0 = 36 + s * (h - 40) / 3, v1 = v0 + (h - 40) / 3 - 7, k = 1 - s * 0.2;
          R.color(...DARK, 0.6 * a); R.poly(many([[m - w * k, v0], [m - w * k * 0.86, v1], [m + w * k * 0.86, v1], [m + w * k, v0], [m, v0 + 7]]));
        }
      }
      const [q0, q1] = P2(94, 22), [q2, q3] = P2(140, 52); R.color(...DARK, 0.8 * a); R.line(q0, q1, q2, q3, 3.4);
      for (const u of [-92, -78]) { const [e0, e1] = P2(u, 32); R.color(0.35, 1, 0.6, 0.6 * a, 1); R.soft(e0, e1, 15); R.color(0.75, 1, 0.8, 0.9 * a, 1); R.disc(e0, e1, 2.6); }
    },
    // Медуза: купол и щупальца, внутри мерцает
    jelly(R, x, y, dir, t, a) {
      const pulse = 1 + 0.08 * Math.sin(t * 3), W = 74 * pulse, H = 58 / pulse, v0 = y - 30 + 16 * Math.sin(t * 0.9), dome = [];
      R.color(0.65, 0.45, 1, 0.1 * a, 1); R.soft(x, v0, 190);
      for (let j = 0; j < 9; j++) {
        const u = (j / 8 - 0.5) * 1.7 * W * 0.9; let px = x + u, py = v0 + 6;
        for (let i = 1; i <= 9; i++) {
          const qx = x + u * (1 - i * 0.03) - dir * i * 4 + 9 * Math.sin(t * 2.2 + j * 1.3 - i * 0.6) * (i / 5), qy = v0 + 6 + i * (14 + (j % 3) * 3);
          R.color(...DARK, 0.6 * a * (1 - i / 12)); R.line(px, py, qx, qy, 6 * (1 - i / 11)); px = qx; py = qy;
        }
      }
      for (let i = 0; i <= 18; i++) { const h = Math.PI * (1 + i / 18); dome.push(x + W * Math.cos(h), v0 + H * Math.sin(h)); }
      for (let i = 1; i < 8; i++) dome.push(x + W * (1 - i / 4), v0 + (i % 2 ? 9 : 2));
      R.color(...DARK, 0.66 * a); R.poly(dome);
      R.color(0.7, 0.55, 1, 0.3 * a * (0.7 + 0.3 * Math.sin(t * 4)), 1); R.soft(x, v0 - 20, 46);
    },
  };
  Seas.under = (G, t) => {
    const s = G.shade, u = s && (s.t - SHADE_IN) / SHADE_T;
    if (!s || u <= 0 || u >= 1) return;
    const R = AK.R, dir = G.level % 4 === 3 && G.level % 8 > 4 ? -1 : 1;
    R.lit(0);
    SHAPE[s.kind](R, CX + dir * (u - 0.5) * 1240, 560, dir, t, clamp(Math.min(u, 1 - u) * 7, 0, 1));
  };

  // Для тестов: какие уровни нарисованы
  Seas.HAND = HAND;
})(window.AK);
