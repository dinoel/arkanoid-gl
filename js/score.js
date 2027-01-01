'use strict';
// Партитуры: музыка меню, десяти морей, десяти боссов, головоломок, кораблей и морского парада. Играет их music.js.
// Почти всё выросло из одной темы — «Прилив»: скачок вверх и волна обратно (ля–ре–ля–соль–фа-диез, см. menu.A).
//
// Мелодии записаны нотацией ABC: C — до первой октавы, c — второй, c' — третьей, C, — малой; число — длина в шагах
// такта (шаг — шестнадцатая, в 12/8 — восьмая), z — пауза, ^ _ = — диез, бемоль, бекар (действуют на одну ноту), знаки
// при ключе — из k. Тактов в мелодии столько же, сколько в аккордах: | разделяет такты, пробел — половины такта.
//
//   bpm — четверти в минуту (в 12/8 — четверти с точкой), k — ключ, m12 — размер 12/8, m34 — вальс, 3/4
//   record — старая пластинка: на сколько полутонов плавает высота; wet — во сколько раз гулче зал
//   A, B, C — куски по 8 тактов: c — аккорды, m — мелодия, n — вторая мелодия (валторна, виолончель); e — накал куска
//   heat, grow — для растущей пьесы: накал и ведущий голос каждого из четырёх этапов
//   form — порядок кусков по кругу; строчная буква — тот же кусок без мелодии
//   lead — кто ведёт мелодию, по очереди: «скрипка+колокольчики на октаву выше вполсилы» = violin+glock@12*0.5
//   n: [инструмент, сдвиг, громкость, с какого накала]
//   band — партии: [инструмент, роль, рисунок такта, громкость, накал, настройки]
//     роли: arp — ступени лестницы из звуков аккорда (цифры, a = 10…), от ноты lo; pad — тянет аккорд; chop — берёт
//     аккорд по рисунку (X x o — сила); bass — r бас, 5 квинта, 8 октава, 3 терция, n — шаг к следующему басу
//     drum — удары семейства (X x t o), - продолжает ноту, . молчит
//   накал: 0 — всегда, даже на карточке между уровнями; 1 — первый уровень моря; 2 — второй; 3 — третий; 4 — жара
//   fill — ударные в последнем такте куска; fx — звуки моря: [запись, раз в сколько тактов, громкость]
(function (AK) {
  const P = {};

  // ---------- Главная тема ----------
  const TIDE = {
    A: {
      c: 'D | Bm7 | G | A | D/F# | G | Em7 | Asus4 A',
      m: "A4 d4 a6 g2 | f4 e2 f2 d8 | B4 e4 b6 a2 | g4 f2 g2 e8 | A4 d4 a6 b2 | d'4 b2 g2 b8 | b4 g2 f2 g6 f2 | e8 d4 c4",
      n: 'F8 A8 | F8 D8 | D8 G8 | E8 C8 | F8 A8 | G8 D8 | G8 B8 | A8 E8',
    },
    B: {
      c: 'Bm | G | D | A | Bm | G | Em7 A | D',
      m: "b6 a2 f4 d4 | g6 f2 d4 B4 | A4 d4 f4 a4 | a6 g2 e8 | d'6 b2 a4 f4 | b6 a2 g4 d4 | e4 g4 f2 e2 c4 | d16",
      n: 'D8 F8 | D8 B,8 | F8 D8 | E8 C8 | F8 D8 | G8 B8 | G8 E8 | F16',
    },
    C: {
      c: 'G | A | F#m | Bm | G | A | D | D', e: -1,
      m: 'B8 d8 | c8 e8 | A8 c8 | B8 d8 | d8 g8 | e8 a8 | f16- | f16',
      n: 'D8 G8 | E8 A8 | F8 C8 | F8 B,8 | G8 B8 | A8 c8 | A16- | A16',
    },
  };
  P.menu = {
    t: 'Brick Tide', bpm: 84, k: 'D', form: 'aABCAB', lead: ['oboe', 'flute', 'violin', 'horn@-12'], n: ['horn', 0, 0.38, 1], ...TIDE,
    band: [
      ['harp', 'arp', '0-2-4-5-7-5-4-2-', 0.2, 0, { lo: 45 }],
      ['strings', 'pad', '', 0.17, 0, { lo: 50, hi: 71, soft: 0.5 }],
      ['pad', 'pad', '', 0.13, 0, { lo: 54, hi: 74, soft: 0.7 }],
      ['bass', 'bass', 'r-------5---r---', 0.2, 1],
      ['chimes', 'arp', '....7.......9...', 0.31, 1, { lo: 57 }],
      ['choir', 'pad', '', 0.17, 2, { lo: 55, hi: 74, soft: 0.5 }],
    ],
    fx: [['waves1', 8, 0.017], ['waves2', 8, 0.016, 4], ['chimeup', 16, 0.13, 15]],
  };

  // ---------- Моря ----------
  // 1. Угольные отмели: тёплый закат, лёгкая качка, калимба и шейкер
  P.sea1 = {
    t: 'Ember Shallows', bpm: 104, k: 'D', form: 'ABaCABb', lead: ['flute', 'violin', 'oboe', 'flute+glock@12*0.25'], n: ['horn', 0, 0.37, 2],
    A: {
      c: 'D | G6 | Bm7 | A | D | G6 | Em7 | A7',
      m: 'z2 A2 d4 a3 g f4 | e2 d4 B2 d8 | z2 B2 d4 b3 a f4 | e2 f2 e4 c8 | z2 A2 d4 a3 b a4 | g2 d4 g2 b8 | a2 g4 e2 g4 B4 | c4 e4 g4 e4',
      n: 'F8 A8 | G8 D8 | F8 D8 | E8 C8 | F8 A8 | D8 G8 | G8 E8 | E8 C8',
    },
    B: {
      c: 'G | A | F#m7 | Bm7 | G | A | D | A7',
      m: "b4 a2 g2 d4 g4 | a4 g2 e2 c4 e4 | f3 e c4 z2 e2 f2 a2 | b6 a2 f8 | b4 a2 b2 d'4 b4 | a4 e2 a2 c'4 a4 | d'6 a2 f4 a4 | g4 e4 f2 e2 c4",
      n: 'D8 G8 | E8 A8 | A8 F8 | F8 D8 | G8 B8 | E8 A8 | F8 A8 | E8 G8',
    },
    C: {
      c: 'Bm | G | D | A | Bm | G | Em7 | A7', e: -1,
      m: 'F2 B2 d2 f2 d2 B2 F4 | G2 B2 d2 g2 d2 B2 G4 | A2 d2 f2 a2 f2 d2 A4 | A2 c2 e2 a2 e2 c2 A4 | F2 B2 d2 f2 b4 f4 | G2 B2 d2 g2 b4 g4 | e4 g4 b4 g4 | a4 g4 e4 c4',
      n: 'D16 | B,16 | A,16 | E16 | D16 | D16 | G16 | E16', lead: 'marimba',
    },
    band: [
      ['harp', 'arp', '0.2.4.5.7.5.4.2.', 0.18, 0, { lo: 45 }],
      ['strings', 'pad', '', 0.18, 0, { lo: 52, hi: 71, soft: 0.35 }],
      ['kalimba', 'arp', '4..6..4.7..6..4.4..6..4.2..4..2.', 0.4, 1, { lo: 57 }],
      ['bass', 'bass', 'r.....r.5...r.n.', 0.16, 1],
      ['shk', 'drum', 'o.x.o.x.o.x.o.xo', 0.31, 1],
      ['frame', 'drum', 'X..o..x.o.X.x.o.', 0.28, 1],
      ['marimba', 'chop', '..x..x....x..x..', 0.43, 2, { lo: 60, hi: 78 }],
      ['conga', 'drum', 'X..t..o.x.o.t.oo', 0.27, 2],
      ['spic', 'chop', 'x..x..x.x..x..x.', 0.49, 3, { lo: 55, hi: 74 }],
      ['taiko', 'drum', 'X.....x...X.....', 0.42, 3],
      ['tamb', 'drum', '....x.......x...', 0.27, 3],
      ['timpani', 'bass', 'r...........r.r.', 0.24, 4],
    ],
    fill: { conga: 'X.t.oxt.xotxotxt', taiko: 'X.....x.x.x.xxX.' },
    fx: [['waves1', 16, 0.017], ['chimeup', 16, 0.13, 7]],
  };
  // 2. Призрачная гавань: морская песня в тумане — гармоника, скрипка, колокол
  P.sea2 = {
    t: 'Ghost Harbour', bpm: 88, k: 'Dm', m12: 1, form: 'ABaCAB', lead: ['harmonica', 'violin', 'clarinet@-12', 'harmonica+violin@-12*0.7'], n: ['horn', 0, 0.37, 2],
    A: {
      c: 'Dm | Dm | C | C | Dm | Bb | Gm A | Dm',
      m: 'A2 A d2 e f3 d3 | f2 e d2 e A6 | G2 G c2 d e3 c3 | e2 d c2 d G6 | A2 A d2 e f2 g a3 | b2 a g2 f d6 | g2 a b3 a2 g e3 | d9 z3',
      n: 'D6 F6 | A6 F6 | E6 G6 | C6 E6 | D6 F6 | F6 D6 | D6 ^C6 | D12',
    },
    B: {
      c: 'F | C | Gm | Dm | F | C | Bb A | Dm',
      m: "c'3 a3 f2 g a3 | g3 e3 c6 | b3 g3 d2 e f3 | a6 f3 d3 | c'3 a3 f2 g a3 | g2 a g2 e c6 | d2 f b3 a2 g e3 | d12",
      n: 'A6 F6 | G6 E6 | G6 B6 | F6 A6 | A6 c6 | G6 E6 | F6 E6 | F12',
    },
    C: {
      c: 'Dm | Bb | Gm | A | Dm | Bb | Gm | A', e: -1, lead: 'violin',
      m: 'd12 | f6 d6 | g6 b6 | a9 g3 | f12 | d6 f6 | g6 d6 | e6 ^c6',
      n: 'A12 | B12 | D12 | E12 | A12 | F12 | G12 | A12',
    },
    band: [
      ['choir', 'pad', '', 0.17, 0, { lo: 50, hi: 69, soft: 0.5 }],
      ['strings', 'pad', '', 0.16, 0, { lo: 48, hi: 67, soft: 0.4 }],
      ['harp', 'arp', '0.2.4.5.4.2.', 0.26, 0, { lo: 50 }],
      ['bass', 'bass', 'r.....5.....', 0.22, 1],
      ['pizz', 'chop', '..x..x..x..x', 0.42, 1, { lo: 55, hi: 72 }],
      ['frame', 'drum', 'X....ox....o', 0.34, 1],
      ['tamb', 'drum', '...x.....x..', 0.26, 1],
      ['rope', 'drum', 'x..x.ox..x.o', 0.24, 2],
      ['log', 'drum', '..o..o..o.xo', 0.42, 2],
      ['spic', 'arp', '0.02.20.02.4', 0.28, 3, { lo: 50 }],
      ['taiko', 'drum', 'X.....X..x..', 0.4, 3],
      ['timpani', 'bass', 'r.....r..5..', 0.27, 4],
    ],
    fill: { rope: 'x.ox.oxoxxxx', taiko: 'X.....X.xx.X' },
    fx: [['waves2', 16, 0.016], ['whale2', 32, 0.12, 11]], bell: ['tubular', 8, 0.83],
  };
  // 3. Лунная лагуна: колыбельная волны — стеклянные бокалы, арфа, смычок по вибрафону
  P.sea3 = {
    t: 'Moonlit Lagoon', bpm: 66, k: 'C', m12: 1, form: 'ABCAb', lead: ['bowed', 'flute', 'glass', 'violin+bowed*0.6'], n: ['clarinet', 0, 0.39, 2],
    A: {
      c: 'Fmaj7 | G/F | Fmaj7 | G/F | Am7 | Fmaj7 | Dm7 | Em7',
      m: "e9 c3 | d9 B3 | c6 e6 | b9 a3 | c'9 b3 | a6 e6 | f9 e3 | d6 B6",
      n: 'A12 | G12 | A6 F6 | G12 | A12 | A6 c6 | A12 | G12',
    },
    B: {
      c: 'Dm7 | G | Cmaj7 | Am7 | Dm7 | G | Fmaj7 | Fmaj7',
      m: "f6 a6 | g9 f3 | e6 g6 | c'9 b3 | a6 f6 | b6 d'6 | c'12- | c'12",
      n: 'A12 | B12 | G6 B6 | c12 | A6 c6 | B6 G6 | A12- | A12',
    },
    C: {
      c: 'Fmaj7 | Fmaj7 | Am7 | Am7 | Dm7 | Dm7 | G/F | G/F', e: -1, lead: 'glock',
      m: "z6 e'3 b3 | z12 | z6 c'3 g3 | z12 | z6 d'3 a3 | z12 | z6 b3 d'3 | z12",
      n: 'c12 | A12 | c12 | G12 | A12 | F12 | B12 | G12',
    },
    band: [
      ['harp', 'arp', '0124654-6421', 0.19, 0, { lo: 45 }],
      ['pad', 'pad', '', 0.15, 0, { lo: 52, hi: 72, soft: 0.9 }],
      ['choir', 'pad', '', 0.21, 1, { lo: 55, hi: 74, soft: 0.7 }],
      ['low', 'bass', 'r-----------', 0.052, 1],
      ['chimes', 'arp', '......7..9..', 0.33, 1, { lo: 57 }],
      ['pizz', 'arp', '0..2..4..2..', 0.31, 2, { lo: 48 }],
      ['shk', 'drum', 'o.oo.oo.oo.x', 0.46, 2],
      ['frame', 'drum', 'X.....x..o..', 0.35, 2],
      ['marimba', 'arp', '.4.6.4.7.6.4', 0.43, 3, { lo: 57 }],
      ['strings', 'pad', '', 0.21, 3, { lo: 53, hi: 72, soft: 0.5 }],
      ['log', 'drum', '..o..x..o.xo', 0.41, 3],
    ],
    fill: { frame: 'X..x.xx.xxxX' },
    fx: [['waves1', 8, 0.017], ['whale1', 16, 0.12, 3], ['bubbles', 8, 0.11, 6]],
  };
  // 4. Пролив ветров: быстрый танец — флейта, пиццикато, барабаны
  P.sea4 = {
    t: 'Windy Strait', bpm: 124, k: 'D', form: 'ABaCABb', lead: ['flute', 'violin', 'flute+glock@12*0.22', 'oboe'], n: ['horn', 0, 0.37, 2],
    A: {
      c: 'Em | D | Em | A | Em | G | D | Em',
      m: "e4 B2 e2 g4 f2 e2 | f4 d2 A2 d8 | e4 B2 e2 g4 a2 b2 | c'4 a2 e2 a8 | b4 g2 e2 b4 a2 g2 | d'4 b2 g2 b4 a2 g2 | a4 f2 d2 f4 e2 d2 | e12 z4",
      n: 'E8 G8 | F8 A8 | G8 B8 | A8 E8 | G8 E8 | D8 G8 | F8 A8 | G16',
    },
    B: {
      c: 'C | D | Em | Em/D | C | D | Am7 | Bsus4 B',
      m: "g6 f2 e4 g4 | a6 g2 f4 a4 | b6 a2 g2 a2 b4 | e'8 b8 | e'4 d'2 =c'2 g8 | d'4 a2 f2 a8 | =c'4 b2 a2 g4 e4 | f8 ^d8",
      n: 'E8 G8 | F8 D8 | G8 E8 | G8 E8 | G8 E8 | F8 A8 | A8 G8 | F8 ^D8',
    },
    C: {
      c: 'Em | Em | D | D | C | C | D | D', e: -1, lead: 'clarinet@-12',
      m: "e8 b8 | a4 g4 f4 g4 | f8 a8 | d12 z4 | e8 g8 | =c'8 b8 | a8 f8 | d8 f8",
      n: 'B16 | G16 | A16 | F16 | G16 | E16 | F16 | A16',
    },
    band: [
      ['pizz', 'arp', '0.2.4.2.0.2.4.2.', 0.19, 0, { lo: 48 }],
      ['strings', 'pad', '', 0.18, 0, { lo: 52, hi: 71, soft: 0.3 }],
      ['harp', 'arp', '..4.5...7...5.4.', 0.3, 1, { lo: 52 }],
      ['bass', 'bass', 'r...r.5.r...5.n.', 0.14, 1],
      ['frame', 'drum', 'X.o.x.oox.X.x.o.', 0.24, 1],
      ['shk', 'drum', 'xoooxoooxoooxooo', 0.23, 1],
      ['spic', 'chop', 'x.xxx.xxx.xxx.xx', 0.42, 2, { lo: 55, hi: 74 }],
      ['tamb', 'drum', '....x..o....x...', 0.28, 2],
      ['taiko', 'drum', 'X.....X...x.....', 0.41, 3],
      ['rope', 'drum', 'o.x.o.xoo.x.x.xx', 0.18, 3],
      ['timpani', 'bass', 'r.....r.....5...', 0.25, 4],
    ],
    fill: { frame: 'X.x.X.x.xoxoxxXX', taiko: 'X.......x.x.xxXX' },
    fx: [['waves2', 16, 0.016], ['chimeup', 16, 0.13, 15]],
  };
  // 5. Лавовый берег: жар и дробь — гобой, дарбука, тайко, тромбоны
  P.sea5 = {
    t: 'Lava Coast', bpm: 108, k: 'Dm', form: 'ABaCABb', lead: ['oboe', 'violin', 'clarinet@-12', 'violin+oboe*0.7'], n: ['brass', -12, 0.46, 2],
    A: {
      c: 'A | A | Bb | A | A | Gm | Bb | A',
      m: 'e4 f2 e2 ^c3 d e4 | ^c2 B2 A4 z2 A2 B2 ^c2 | d4 f2 d2 b4 a2 f2 | e12 z4 | a4 b2 a2 g3 f e4 | d4 g2 d2 b4 a2 g2 | f4 d2 B2 d4 f4 | e4 d2 ^c2 A8',
      n: 'A8 E8 | A8 ^C8 | B8 F8 | A16 | A8 E8 | G8 D8 | F8 B8 | A16',
    },
    B: {
      c: 'Dm | C | Bb | A | Dm | C | Bb | A',
      m: "a6 g2 f4 d4 | g6 f2 e4 c4 | f6 e2 d4 f4 | e8 ^c8 | d'6 a2 f4 a4 | c'6 g2 e4 g4 | b6 f2 d2 e2 f4 | a8 e4 ^c4",
      n: 'D8 F8 | E8 G8 | D8 B8 | A8 E8 | F8 A8 | G8 E8 | D8 F8 | E8 ^C8',
    },
    C: {
      c: 'A | Bb | A | Gm | A | Bb | A | A', e: -1, lead: 'clarinet@-12',
      m: 'A8 B4 A4 | f8 d8 | e6 d2 ^c4 B4 | d8 G8 | a8 g4 e4 | f8 b8 | a6 g2 f4 e4 | ^c16',
      n: 'E16 | F16 | E16 | D16 | E16 | F16 | ^C16 | A16',
    },
    band: [
      ['trem', 'pad', '', 0.13, 0, { lo: 50, hi: 69, soft: 0.6 }],
      ['harp', 'arp', '0..2..4.5..4..2.', 0.2, 0, { lo: 45 }],
      ['darb', 'drum', 'X.t.oxt.X.oot.oo', 0.32, 1],
      ['bass', 'bass', 'r..r..r.r..r..5.', 0.14, 1],
      ['low', 'bass', 'r-------------..', 0.055, 1],
      ['taiko', 'drum', 'X.....x.....x...', 0.44, 1],
      ['shk', 'drum', 'o.xoo.xoo.xoo.xo', 0.28, 2],
      ['spic', 'chop', 'X..x..x.X..x..x.', 0.49, 2, { lo: 52, hi: 71 }],
      ['brass', 'chop', 'x-----..........', 0.58, 3, { lo: 45, hi: 62 }],
      ['clap', 'drum', '....x..x....x...', 0.4, 3],
      ['timpani', 'bass', 'r.....r.r.....rr', 0.2, 4],
    ],
    fill: { taiko: 'X..x..x.xxx.xxXX', darb: 'X.ttoxttX.txtxtx' },
    fx: [['sizzle', 16, 0.21, 7]],
  };
  // 6. Железный риф: тяжёлая поступь — наковальня, литавры, медь
  P.sea6 = {
    t: 'Iron Reef', bpm: 92, k: 'Cm', form: 'ABaCAB', lead: ['horn@-12', 'violin@-12+horn@-12*0.6', 'brass@-24+oboe*0.5', 'clarinet@-12'], n: ['strings', 0, 0.3, 2],
    A: {
      c: 'Cm | Cm | Ab | G | Cm | Fm | Ab | G',
      m: 'c4 G2 c2 e4 d2 c2 | g8 e4 c4 | a4 e2 c2 e8 | d8 =B8 | c4 G2 c2 e4 f2 g2 | a4 f2 c2 f8 | e4 c2 A2 c4 e4 | d4 g4 =b8',
      n: 'E8 G8 | c8 G8 | c8 A8 | G16 | E8 G8 | A8 c8 | c8 A8 | G8 d8',
    },
    B: {
      c: 'Eb | Bb | Fm | Cm | Ab | Eb/G | Fm | G',
      m: "g6 f2 e4 B4 | f6 e2 d4 B4 | a6 g2 f4 c4 | g12 z4 | c'6 b2 a4 e4 | b6 a2 g4 e4 | a4 g2 f2 a4 c'4 | =b8 g8",
      n: 'G8 B8 | F8 B8 | A8 c8 | G8 c8 | A8 c8 | B8 G8 | c8 A8 | G8 d8',
    },
    C: {
      c: 'Cm | Cm | Db | Db | Cm | Cm | G | G', e: -1, lead: 'horn@-12',
      m: 'G8 c4 d4 | e16 | f8 _d8 | A16 | g8 e4 c4 | d4 c4 G8 | =B8 d8 | g16',
      n: 'c16 | G16 | A16 | F16 | c16 | G16 | G16 | =B16',
    },
    band: [
      ['strings', 'pad', '', 0.15, 0, { lo: 46, hi: 65, soft: 0.3 }],
      ['piano', 'arp', '0...4...2...4...', 0.28, 0, { lo: 41 }],
      ['low', 'bass', 'r---..r-r---..r-', 0.042, 1],
      ['boom', 'drum', 'X.......x.X.....', 0.32, 1],
      ['metal', 'drum', '....X.......X...', 0.27, 1],
      ['spic', 'chop', 'x.oox.oox.oox.oo', 0.43, 1, { lo: 48, hi: 65 }],
      ['timpani', 'bass', 'r.....r.r.......', 0.25, 2],
      ['rope', 'drum', '....x.oo....x.xx', 0.22, 2],
      ['brass', 'chop', 'X---....x-......', 0.47, 3, { lo: 43, hi: 60 }],
      ['ratchet', 'drum', '..............X.', 0.12, 3],
      ['taiko', 'drum', 'X..x..X...X..x..', 0.41, 3],
    ],
    fill: { boom: 'X...X...X.X.X.XX', metal: '....X...X...X.X.' },
    fx: [['gong', 32, 0.21], ['whale2', 32, 0.12, 19]],
  };
  // 7. Часовые глубины: тикают шестерёнки — клавесин, деревянные коробочки, колокольчики
  P.sea7 = {
    t: 'Clockwork Deep', bpm: 112, k: 'Bm', form: 'ABaCABb', lead: ['harpsi', 'clarinet@-12', 'pizz+glock@12*0.35', 'oboe'], n: ['clarinet', -12, 0.34, 2],
    A: {
      c: 'Bm | F# | Bm | Em | Bm | G | Em | F#',
      m: "B2 d2 f2 d2 b4 f4 | ^A2 c2 f2 c2 ^a4 f4 | B2 d2 f2 b2 d'4 b4 | g2 e2 B2 e2 g8 | f2 d2 B2 d2 f4 b4 | g2 d2 B2 d2 g4 b4 | e2 g2 b2 g2 e4 g4 | f4 c2 ^A2 F8",
      n: 'd16 | c16 | d8 B8 | e16 | d16 | d8 B8 | B8 e8 | c8 ^A8',
    },
    B: {
      c: 'G | A | D | Bm | Em | C | F# | F#', lead: 'clarinet@-12+glass*0.5',
      m: "d'6 b2 g4 d4 | c'6 a2 e4 c4 | a6 f2 d4 f4 | b8 f8 | g6 f2 e4 B4 | =c'6 b2 g4 e4 | ^a8 c'8 | f12 z4",
      n: 'B8 d8 | c8 e8 | A8 d8 | d8 B8 | B8 G8 | G8 e8 | c8 ^A8 | c16',
    },
    C: {
      c: 'Bm | Bm | G | G | Em | Em | F# | F#', e: -1, lead: 'glock',
      m: "b4 f4 d4 f4 | b8 d'8 | b4 g4 d4 g4 | b8 d'8 | b4 g4 e4 g4 | b8 e'8 | ^a4 f4 c4 f4 | c'16",
      n: 'd16 | f16 | d16 | B16 | e16 | B16 | c16 | ^A16',
    },
    band: [
      ['pizz', 'arp', '0...2...4...2...', 0.24, 0, { lo: 47 }],
      ['wood', 'drum', 'X.o.x.o.X.o.x.o.', 0.27, 0],
      ['pad', 'pad', '', 0.12, 0, { lo: 52, hi: 71, soft: 0.6 }],
      ['harpsi', 'arp', '..4.5.4...4.5.7.', 0.34, 1, { lo: 54, not: 'harpsi' }],
      ['bass', 'bass', 'r...5...r...5.n.', 0.16, 1],
      ['frame', 'drum', 'X.....o.x.....o.', 0.35, 1],
      ['spic', 'chop', '..x...x...x...x.', 0.7, 2, { lo: 54, hi: 73 }],
      ['log', 'drum', 'x..o..x.o..x..o.', 0.29, 2],
      ['tri', 'drum', '....x.x.....X...', 0.14, 2],
      ['metal', 'drum', '......o.......o.', 0.89, 3],
      ['taiko', 'drum', 'X.....X.x.....x.', 0.36, 3],
      ['strings', 'pad', '', 0.18, 3, { lo: 52, hi: 71, soft: 0.2 }],
    ],
    fill: { wood: 'XoxoXoxoXxXxXXXX', log: 'x.x.x.xxx.xxxxxx' },
    fx: [['ratchet', 8, 0.11, 7], ['bubbles', 16, 0.11, 11]],
  };
  // 8. Пушечный пролив: военный марш — строевой барабан, валторны, литавры
  P.sea8 = {
    t: 'Cannon Sound', bpm: 126, k: 'Gm', form: 'ABaCABb', lead: ['horn@-12+oboe*0.5', 'violin', 'flute+violin@-12*0.6', 'horn@-12+violin'], n: ['brass', -12, 0.46, 2],
    A: {
      c: 'Gm | Gm | Eb | F | Gm | Bb | Cm | D',
      m: "G3 G d4 d3 c B4 | d3 d g4 g3 f d4 | e4 g2 e2 B8 | f4 a2 f2 c8 | G3 G d4 d3 g b4 | b4 a2 b2 d'8 | c'4 b2 g2 e4 g4 | ^f8 a4 d4",
      n: 'B8 G8 | B8 d8 | B8 G8 | A8 c8 | B8 G8 | d8 B8 | c8 G8 | A8 ^F8',
    },
    B: {
      c: 'Eb | F | Gm | Gm/F | Eb | F | D/F# | Gm',
      m: "b8 g4 e4 | a8 f4 c4 | d4 g4 b4 g4 | b4 a2 g2 d8 | g4 b4 e'8 | c'4 a4 f8 | ^f4 a4 c'4 a4 | g12 z4",
      n: 'G8 B8 | A8 F8 | B8 d8 | d8 B8 | G8 B8 | A8 c8 | A8 d8 | B16',
    },
    C: {
      c: 'Gm | Gm | Eb | Eb | Cm | Cm | D | D', e: -1, lead: 'horn@-12',
      m: 'G8 d8 | b8 a4 g4 | g8 e8 | B16 | c8 g8 | e4 d4 c8 | d8 a8 | ^f16',
      n: 'B16 | d16 | B16 | G16 | G16 | e16 | ^F16 | A16',
    },
    band: [
      ['strings', 'pad', '', 0.16, 0, { lo: 50, hi: 69, soft: 0.3 }],
      ['rope', 'drum', 'x.oox.oox.oox.xx', 0.17, 0],
      ['spic', 'chop', 'x.xxx.x.x.xxx.x.', 0.46, 1, { lo: 53, hi: 72 }],
      ['bass', 'bass', 'r...5...r...5...', 0.16, 1],
      ['boom', 'drum', 'X.......x.......', 0.35, 1],
      ['timpani', 'bass', 'r...5...r...5.55', 0.17, 2],
      ['tamb', 'drum', '..x...x...x...x.', 0.26, 2],
      ['brass', 'chop', 'X..xX-..........', 0.9, 3, { lo: 46, hi: 62 }],
      ['taiko', 'drum', 'X.....X...X.X...', 0.35, 3],
      ['flute', 'arp', '....7.......9...', 0.23, 4, { lo: 60, not: 'flute' }],
    ],
    fill: { rope: 'x.xxx.xxxxxxxxxx', timpani: 'r...5...r.5.r555' },
    fx: [['clash', 16, 0.37], ['boom2', 16, 0.31, 8]],
  };
  // 9. Затонувший город: пустые соборы под водой — орган, хор, колокола
  P.sea9 = {
    t: 'Drowned City', bpm: 80, k: 'E', form: 'ABaCAB', lead: ['choir@-12+flute', 'violin', 'glass+organ@-12*0.6', 'horn@-12+violin'], n: ['strings', 0, 0.29, 1],
    A: {
      c: 'C#m | A | E | B | C#m | F#m | A | G#sus4 G#',
      m: "c8 g4 e4 | a8 e4 c4 | b8 g4 e4 | f12 z4 | c'8 g4 e4 | a8 f4 c4 | e4 a4 b4 c'4 | c'8 ^b8",
      n: 'E8 G8 | c8 A8 | G8 B8 | F8 B8 | G8 c8 | A8 F8 | c8 A8 | G8 d8',
    },
    B: {
      c: 'E | B/D# | C#m | A | E/G# | A | F#m | G#',
      m: "b6 a2 g4 e4 | f6 g2 f4 d4 | e6 f2 g4 c4 | e12 z4 | b6 c'2 b4 g4 | a6 g2 e4 c4 | f4 a4 c'4 a4 | g8 ^b8",
      n: 'G8 B8 | B8 F8 | G8 E8 | A8 c8 | B8 e8 | c8 A8 | A8 c8 | d8 G8',
    },
    C: {
      c: 'A | B | C#m | C#m | A | B | G# | G#', e: -1, lead: 'choir@-12',
      m: 'c8 e8 | d8 f8 | e8 g8 | c16 | a8 e8 | f8 b8 | ^b8 g8 | d16',
      n: 'A16 | F16 | G16 | E16 | c16 | d16 | d16 | G16',
    },
    band: [
      ['organ', 'pad', '', 0.15, 0, { lo: 49, hi: 68, soft: 0.25 }],
      ['harp', 'arp', '0---2---4---5---', 0.29, 0, { lo: 49 }],
      ['choir', 'pad', '', 0.17, 1, { lo: 52, hi: 71, soft: 0.5 }],
      ['low', 'bass', 'r---------------', 0.055, 1],
      ['frame', 'drum', 'X.....x...x.....', 0.36, 1],
      ['chimes', 'arp', '....7.....9.....', 0.3, 1, { lo: 54 }],
      ['spic', 'arp', '0.2.4.2.0.2.4.2.', 0.29, 2, { lo: 49 }],
      ['shk', 'drum', '..x...x...x...x.', 0.35, 2],
      ['boom', 'drum', 'X.........x.....', 0.35, 2],
      ['timpani', 'bass', 'r.......r...5...', 0.28, 3],
      ['brass', 'pad', '', 0.13, 3, { lo: 44, hi: 61, soft: 0.15 }],
    ],
    fill: { boom: 'X.......X...X.X.' },
    fx: [['whale1', 16, 0.12, 5], ['bubbles', 16, 0.11, 12]], bell: ['tubular', 4, 0.79],
  };
  // 10. Ночной океан: главная тема в полный рост
  P.sea10 = {
    t: 'Night Ocean', bpm: 118, k: 'D', up: 2, form: 'ABaCABb', lead: ['horn@-12+violin', 'violin+flute*0.6', 'flute+glock@12*0.25', 'violin+horn@-12*0.8'], n: ['brass', -12, 0.46, 2],
    A: TIDE.A, B: TIDE.B, C: { ...TIDE.C, lead: 'glass+choir@-12*0.6' },
    band: [
      ['strings', 'pad', '', 0.16, 0, { lo: 50, hi: 71, soft: 0.3 }],
      ['harp', 'arp', '0.2.4.5.7.5.4.2.', 0.18, 0, { lo: 45 }],
      ['syn', 'arp', '0242424202424242', 0.12, 1, { lo: 57 }],
      ['low', 'bass', 'r-r-r-r-r-r-r-r-', 0.033, 1],
      ['kick', 'drum', 'X.......X.......', 0.11, 1],
      ['shk', 'drum', 'o.xoo.xoo.xoo.xo', 0.27, 1],
      ['spic', 'chop', 'x.xxx.xxx.xxx.xx', 0.39, 2, { lo: 55, hi: 74 }],
      ['taiko', 'drum', 'X.....x...X.x...', 0.38, 2],
      ['snare', 'drum', '....x.......x...', 0.36, 2],
      ['choir', 'pad', '', 0.17, 3, { lo: 57, hi: 76, soft: 0.25 }],
      ['timpani', 'bass', 'r.......r.....55', 0.22, 3],
      ['tamb', 'drum', '..x...x...x...x.', 0.27, 3],
    ],
    fill: { taiko: 'X...x...x.x.xxXX', snare: '....x.....x.xxxx' },
    fx: [['waves1', 16, 0.017], ['clash', 8, 0.37], ['whale1', 32, 0.12, 23]],
  };

  // ---------- Боссы ----------
  // Общий костяк: ведут медь и скрипки, снизу — бегущая фигура смычками, ударные; у каждого — свои краски (band)
  const boss = (t, o) => ({
    t, boss: 1, form: 'ABaAB', lead: o.lead || ['horn@-12+violin', 'violin+oboe*0.6', 'brass@-24+violin'], n: o.n || ['brass', -12, 0.45, 3], ...o,
    band: [
      ['strings', 'pad', '', 0.17, 0, { lo: 50, hi: 69, soft: 0.12 }],
      ['spic', 'arp', o.riff, 0.24, 0, { lo: o.lo || 48 }],
      ['low', 'bass', o.bass, 0.041, 1],
      ['taiko', 'drum', o.taiko, 0.4, 1],
      ['timpani', 'bass', o.timp, 0.25, 2],
      ['trem', 'pad', '', 0.11, 3, { lo: 58, hi: 77, soft: 0.1 }],
      ['brass', 'chop', o.hits, 0.74, 2, { lo: 45, hi: 62 }],
      ['choir', 'pad', '', 0.17, 4, { lo: 55, hi: 74, soft: 0.15 }],
      ...o.band,
    ],
    fill: o.fill || (o.m12 ? { taiko: 'X..X..X.xXXX' } : { taiko: 'X...X...X.X.XXXX' }),
    fx: [['clash', 8, 0.37], ...(o.fx || [])],
  });
  P.boss1 = boss('Ember Serpent', {
    bpm: 132, k: 'Dm', riff: '0010201000102010', bass: 'r--.r-r-r--.r-n-', taiko: 'X..x..X.x.X.x...', timp: 'r.....r.....r.r.', hits: 'X-..........x-..',
    A: {
      c: 'Dm | Dm | Bb | A | Dm | Gm | Bb | A',
      m: 'd4 A2 d2 f4 e2 d2 | a8 ^g4 a4 | b4 f2 d2 f8 | e4 a2 e2 ^c8 | d4 A2 d2 f4 g2 a2 | b4 g2 d2 g8 | f4 d2 B2 d4 f4 | e4 ^c4 A8',
      n: 'A8 F8 | F8 D8 | F8 B8 | E8 A8 | A8 D8 | D8 G8 | F8 D8 | E8 A8',
    },
    B: {
      c: 'F | C | Gm | Dm | Bb | C | A | A',
      m: "a6 g2 f4 c4 | g6 f2 e4 c4 | b6 a2 g4 d4 | a8 f8 | d'6 c'2 b4 f4 | c'6 b2 g4 e4 | a4 ^g2 a2 ^c'4 a4 | e8 a8",
      n: 'F8 A8 | E8 G8 | D8 G8 | F8 A8 | F8 B8 | G8 E8 | A8 E8 | ^C8 E8',
    },
    band: [['frame', 'drum', 'X.o.x.ooX.o.x.oo', 0.28, 1], ['shk', 'drum', 'xoooxoooxoooxooo', 0.26, 2], ['conga', 'drum', 'x.ttx.t.x.ttx.tt', 0.24, 3]],
  });
  P.boss2 = boss('Ghost Galleon', {
    bpm: 112, k: 'Dm', m12: 1, riff: '0.02.20.02.4', bass: 'r--r.rr--r.n', taiko: 'X..x..X..x.x', timp: 'r.....r..5..', hits: 'X--......x--', lead: ['horn@-12+harmonica', 'violin+harmonica*0.6', 'brass@-24+violin'],
    A: {
      c: 'Dm | C | Dm | A | Dm | Bb | Gm | A',
      m: "d2 d d2 e f3 d3 | e2 e e2 f g3 e3 | f2 g a3 a3 f3 | e3 a3 ^c'6 | d'3 a3 f2 g a3 | b3 f3 d6 | g2 a b3 g3 d3 | e6 ^c6",
      n: 'F6 A6 | G6 E6 | A6 F6 | A6 E6 | A6 F6 | F6 B6 | D6 G6 | A6 E6',
    },
    B: {
      c: 'Bb | F | Gm | Dm | Bb | F | A | A',
      m: "b6 f3 d3 | a6 f3 c3 | b3 a3 g3 d3 | f9 z3 | d'6 b3 f3 | c'6 a3 f3 | a3 e3 ^c3 e3 | a9 z3",
      n: 'F6 D6 | F6 A6 | G6 B6 | A6 F6 | F6 B6 | A6 c6 | A6 E6 | ^C6 E6',
    },
    band: [['rope', 'drum', 'x.ox.oxxox.o', 0.22, 1], ['tamb', 'drum', '...x.....x..', 0.31, 2], ['log', 'drum', '..o..x..o.xo', 0.41, 2]], bell: ['tubular', 4, 0.79],
  });
  P.boss3 = boss('Moon Jelly', {
    bpm: 96, k: 'C', m12: 1, riff: '024542024542', lo: 45, bass: 'r-----r--5--', taiko: 'X.....x..x..', timp: 'r.....r.....', hits: 'x-----......', lead: ['violin+bowed*0.7', 'flute+glass', 'horn@-12+violin'],
    A: {
      c: 'Am | F | Dm | E | Am | F | Dm E | Am',
      m: "a3 e3 c'3 b3 | a6 f3 c3 | d3 f3 a3 f3 | ^g6 e6 | a3 e3 c'3 d'3 | c'6 a3 f3 | f3 d3 ^g3 b3 | a12",
      n: 'c6 A6 | A6 c6 | A6 F6 | B6 ^G6 | A6 E6 | F6 A6 | A6 B6 | c12',
    },
    B: {
      c: 'C | G | F | E | C | G | F | E',
      m: "g6 e3 c3 | d6 g3 b3 | a6 f3 c3 | e3 ^g3 b3 ^g3 | c'6 g3 e3 | b6 g3 d3 | a3 c'3 a3 f3 | ^g6 b6",
      n: 'E6 G6 | B6 G6 | A6 F6 | ^G6 B6 | G6 E6 | G6 B6 | A6 c6 | B6 ^G6',
    },
    band: [['harp', 'arp', '456754456754', 0.26, 0, { lo: 57 }], ['frame', 'drum', 'X..o..x..oo.', 0.42, 1], ['shk', 'drum', 'o.oo.oo.oo.x', 0.5, 2], ['glock', 'arp', '......b..c..', 0.2, 3, { lo: 57 }]],
    fx: [['bubbles', 8, 0.11, 4]],
  });
  P.boss4 = boss('Storm Manta', {
    bpm: 144, k: 'D', riff: '0202040202020405', bass: 'r-..r-..r-..r-n-', taiko: 'X...x..xX...x.x.', timp: 'r.......r.....r.', hits: 'X-....x-........', lead: ['violin+flute*0.7', 'horn@-12+violin', 'flute+oboe'],
    A: {
      c: 'Em | Em | D | D | C | C | B | B',
      m: "e4 b4 a2 g2 f2 g2 | e12 z4 | d4 a4 g2 f2 e2 f2 | d12 z4 | e4 =c'4 b2 a2 g2 a2 | g8 e8 | f4 b4 ^d'4 b4 | f8 B8",
      n: 'G8 E8 | G8 B8 | F8 D8 | F8 A8 | G8 E8 | E8 G8 | F8 B8 | ^D8 F8',
    },
    B: {
      c: 'G | D | Am | Em | C | D | B | B',
      m: "b6 a2 g4 d4 | a6 g2 f4 d4 | =c'6 b2 a4 e4 | b8 g8 | e'6 d'2 =c'4 g4 | d'6 =c'2 a4 f4 | b4 a2 f2 ^d4 f4 | b8 ^d'8",
      n: 'G8 D8 | F8 A8 | A8 =C8 | G8 E8 | G8 E8 | F8 A8 | F8 B8 | ^D8 F8',
    },
    band: [['frame', 'drum', 'X.o.x.o.X.o.x.oo', 0.26, 1], ['shk', 'drum', 'xoxoxoxoxoxoxoxo', 0.22, 1], ['rope', 'drum', 'o.x.o.xoo.x.o.xx', 0.18, 3]],
  });
  P.boss5 = boss('Lava Phoenix', {
    bpm: 138, k: 'Dm', riff: '0..0..0.0..0..1.', bass: 'r--r--r-r--r--r-', taiko: 'X..x..x.X..x.xx.', timp: 'r.....r.r.....rr', hits: 'X-....X-........', lead: ['oboe+violin', 'horn@-12+violin', 'violin+flute*0.6'],
    A: {
      c: 'A | Bb | A | Bb | Dm | Gm | Bb | A',
      m: "e4 ^c2 e2 a4 e4 | f4 d2 f2 b4 f4 | e2 f2 e2 ^c2 A8 | d2 f2 b2 f2 d8 | a6 f2 d4 f4 | b6 g2 d4 g4 | f4 d4 b4 f4 | e8 ^c'8",
      n: 'A8 E8 | B8 F8 | A8 ^C8 | F8 B8 | F8 A8 | G8 D8 | F8 D8 | E8 A8',
    },
    B: {
      c: 'Dm | C | Bb | A | Gm | Dm | Bb | A',
      m: "d'6 a2 f4 d4 | c'6 g2 e4 c4 | b6 f2 d4 B4 | a6 e2 ^c4 e4 | g4 b4 d'4 b4 | a4 f4 d4 f4 | b4 d'4 b4 f4 | a8 ^c'8",
      n: 'F8 A8 | E8 G8 | D8 F8 | E8 A8 | G8 B8 | F8 A8 | F8 B8 | A8 E8',
    },
    band: [['darb', 'drum', 'X.ttoxt.X.txt.tt', 0.3, 1], ['clap', 'drum', '....x..x....x..x', 0.44, 2], ['shk', 'drum', 'xoooxoooxoooxooo', 0.26, 2]],
  });
  P.boss6 = boss('Iron Colossus', {
    bpm: 104, k: 'Cm', riff: '0.0.0.002.0.0.10', lo: 41, bass: 'r---r-..r---r-..', taiko: 'X.......X...X...', timp: 'r.......r...r...', hits: 'X---....X---....', lead: ['brass@-24+horn@-12', 'horn@-12+violin', 'brass@-24+violin@-12'],
    A: {
      c: 'Cm | Db | Cm | G | Cm | Ab | Fm | G',
      m: "c6 c2 e4 c4 | _d6 _d2 f4 _d4 | g8 e4 c4 | d4 g4 =b8 | c6 c2 e4 g4 | a8 e4 c4 | f4 a4 c'4 a4 | g8 =b8",
      n: 'E8 G8 | F8 A8 | G8 E8 | G8 D8 | G8 E8 | A8 E8 | F8 A8 | G8 D8',
    },
    B: {
      c: 'Ab | Eb | Bb | Fm | Ab | Eb | Fm G | Cm',
      m: "c'6 b2 a4 e4 | b6 a2 g4 e4 | f6 e2 d4 B4 | a8 f8 | c'6 b2 a4 c'4 | b8 g8 | a4 f4 =b4 g4 | c'12 z4",
      n: 'A8 E8 | G8 B8 | F8 D8 | F8 A8 | E8 A8 | G8 E8 | A8 G8 | G16',
    },
    band: [['boom', 'drum', 'X.......x.......', 0.42, 0], ['metal', 'drum', '....X.......X.x.', 0.31, 1], ['rope', 'drum', '....x.oo....x.xx', 0.25, 2], ['ratchet', 'drum', '..............X.', 0.14, 3]],
    fx: [['gong', 16, 0.21]],
  });
  P.boss7 = boss('Clockwork Nautilus', {
    bpm: 140, k: 'Bm', riff: '0.2.4.2.0.2.4.2.', lo: 47, bass: 'r.r.5.r.r.r.5.n.', taiko: 'X.....x.X.....x.', timp: 'r.......5.......', hits: 'x.......x.......', lead: ['harpsi+oboe*0.7', 'violin+clarinet@-12*0.6', 'horn@-12+harpsi'],
    A: {
      c: 'Bm | F# | G | F# | Bm | Em | C | F#',
      m: "b2 z2 f2 z2 d2 f2 b4 | ^a4 c'4 f8 | g2 z2 d2 z2 B2 d2 g4 | ^a4 c'4 f8 | b2 z2 f2 z2 d2 f2 b4 | e'4 b4 g8 | =c'4 g4 e4 g4 | f4 ^a4 c'8",
      n: 'F8 D8 | F8 C8 | G8 D8 | F8 C8 | F8 B8 | G8 E8 | G8 E8 | F8 ^A8',
    },
    B: {
      c: 'D | A | Em | Bm | G | D | F# | F#',
      m: "a6 f2 d4 f4 | a6 e2 c4 e4 | g6 e2 B4 e4 | f8 d8 | d'6 b2 g4 b4 | a6 f2 d4 f4 | ^a4 c'4 f4 ^a4 | c'8 ^a8",
      n: 'F8 A8 | E8 C8 | G8 E8 | F8 D8 | G8 B8 | F8 A8 | F8 C8 | ^A8 F8',
    },
    band: [['wood', 'drum', 'X.o.x.o.X.o.x.o.', 0.29, 0], ['pizz', 'chop', 'x...x...x...x...', 0.42, 1, { lo: 59, hi: 78 }], ['log', 'drum', 'x..o..x.o..x..oo', 0.3, 1], ['glock', 'arp', '..7...9...7...9.', 0.17, 2, { lo: 59 }], ['metal', 'drum', '......o.......o.', 1.06, 3]],
    fx: [['ratchet', 4, 0.11, 3]],
  });
  P.boss8 = boss('Cannon Gorgon', {
    bpm: 138, k: 'Gm', riff: '0020102000201020', lo: 43, bass: 'r-r-..r-r-r-..n-', taiko: 'X..x..X.X..x..xx', timp: 'r...5...r...5.55', hits: 'X..xX-..........', lead: ['horn@-12+violin', 'violin+flute*0.6', 'brass@-24+oboe'],
    A: {
      c: 'Gm | Ab | Gm | D | Gm | Eb | Cm | D',
      m: "g4 d2 g2 b4 a2 g2 | _a6 g2 e4 c4 | d4 g4 b4 g4 | ^f8 a8 | g4 d2 g2 b4 c'2 d'2 | e'6 d'2 b4 g4 | c'4 g4 e4 g4 | ^f4 a4 d'8",
      n: 'B8 G8 | _A8 E8 | G8 B8 | A8 ^F8 | G8 B8 | G8 E8 | E8 G8 | A8 ^F8',
    },
    B: {
      c: 'Bb | F | Cm | Gm | Eb | Bb | D | D',
      m: "d'6 b2 f4 b4 | c'6 a2 f4 a4 | g6 e2 c4 e4 | d8 b8 | b6 g2 e4 g4 | d'6 b2 f4 d4 | ^f4 a4 c'4 a4 | ^f8 d'8",
      n: 'F8 B8 | A8 F8 | G8 E8 | G8 B8 | G8 E8 | F8 B8 | A8 ^F8 | A8 D8',
    },
    band: [['rope', 'drum', 'x.xxx.xxx.xxxxxx', 0.13, 1], ['boom', 'drum', 'X.......x.......', 0.41, 1], ['tamb', 'drum', '..x...x...x...x.', 0.3, 2]],
    fx: [['boom2', 8, 0.31, 4]],
  });
  P.boss9 = boss('Drowned Angler', {
    bpm: 126, k: 'E', riff: '0.0.0.0.1.0.2.0.', lo: 44, bass: 'r------.r-----n-', taiko: 'X.....X.....x...', timp: 'r.......r.......', hits: 'X-------........', lead: ['violin+choir@-12', 'horn@-12+violin', 'organ@-12+violin'],
    A: {
      c: 'C#m | D | C#m | G# | C#m | A | F#m | G#',
      m: "c4 g4 c'4 b2 g2 | a6 f2 =d8 | e4 g4 c'4 e4 | d8 ^B8 | c4 g4 c'4 d'2 e'2 | c'6 a2 e4 a4 | a4 f4 c4 f4 | g8 ^b8",
      n: 'E8 G8 | F8 A8 | G8 E8 | G8 D8 | G8 c8 | A8 E8 | F8 A8 | G8 D8',
    },
    B: {
      c: 'E | B | A | G# | C#m | B | A | G#',
      m: "b6 g2 e4 g4 | f6 d2 B4 d4 | e6 c2 A4 c4 | ^B8 d8 | c'6 g2 e4 c4 | b6 f2 d4 f4 | a4 e4 c4 e4 | g8 ^b8",
      n: 'G8 E8 | F8 B8 | E8 A8 | G8 D8 | G8 E8 | F8 D8 | E8 A8 | D8 G8',
    },
    band: [['organ', 'pad', '', 0.15, 0, { lo: 49, hi: 68, soft: 0.1 }], ['frame', 'drum', 'X..o..x.o..x..o.', 0.36, 1], ['boom', 'drum', 'X.........x.....', 0.43, 1], ['shk', 'drum', 'o.xoo.xoo.xoo.xo', 0.31, 2]],
    fx: [['whale2', 16, 0.12, 7]], bell: ['tubular', 2, 0.78],
  });
  // Последний босс: главная тема, ушедшая в минор
  P.boss10 = boss('Black Sun', {
    bpm: 146, k: 'Dm', riff: '0020402000204020', bass: 'r-r-r-r-r-r-r-n-', taiko: 'X..x..X.x.X.x.xx', timp: 'r.....r.r.....55', hits: 'X-....x-....X-..', lead: ['horn@-12+violin', 'brass@-24+violin+choir@-12', 'violin+flute'],
    A: {
      c: 'Dm | Bb | Gm | A | Dm/F | Gm | Em7b5 | A',
      m: "A4 d4 a6 g2 | f4 e2 f2 d8 | B4 d4 b6 a2 | g4 f2 g2 e8 | A4 d4 a6 b2 | d'4 b2 g2 b8 | b4 g2 f2 g6 f2 | e8 d4 ^c4",
      n: 'F8 A8 | F8 D8 | D8 G8 | E8 ^C8 | F8 A8 | G8 D8 | G8 B8 | A8 E8',
    },
    B: {
      c: 'Bb | C | F | Dm | Gm | Dm | Em7b5 | A',
      m: "b6 a2 f4 d4 | c'6 b2 g4 e4 | a4 f4 c4 f4 | a6 g2 f4 d4 | b6 a2 g4 d4 | a6 g2 f4 d4 | e4 g4 b4 g4 | a8 ^c'8",
      n: 'F8 B8 | G8 E8 | A8 F8 | F8 D8 | G8 D8 | F8 A8 | G8 E8 | A8 E8',
    },
    band: [['kick', 'drum', 'X...X...X...X...', 0.096, 1], ['syn', 'arp', '2454245424542454', 0.11, 1, { lo: 50 }], ['snare', 'drum', '....x.......x..o', 0.41, 2], ['shk', 'drum', 'xoooxoooxoooxooo', 0.25, 2], ['tamb', 'drum', '..x...x...x...x.', 0.29, 3]],
    fx: [['gong', 16, 0.21]],
  });

  // ---------- Режимы ----------
  // Головоломки: тихо думать и чуть улыбаться
  P.puzzle = {
    t: 'Tide Pools', bpm: 92, k: 'C', form: 'aABCAB', lead: ['clarinet@-12', 'pizz+chimes*0.6', 'flute', 'kalimba'], n: ['horn', 0, 0.37, 2],
    A: {
      c: 'C | Am7 | Dm7 | G | Em7 | F | Dm7 | G',
      m: 'G4 e4 d2 c2 d4 | c8 z8 | A4 f4 e2 d2 e4 | d8 z8 | B4 g4 e4 g4 | a6 g2 f4 c4 | f4 e2 d2 f4 a4 | g8 d4 B4',
      n: 'E16 | G16 | F16 | G16 | G16 | A16 | F16 | G16',
    },
    B: {
      c: 'F | G | Em7 | Am | F | G | C | G/B',
      m: "a6 g2 f4 c4 | b6 a2 g4 d4 | g6 e2 B4 e4 | c'8 a8 | a4 c'4 a4 f4 | g4 b4 d'4 b4 | c'6 g2 e4 c4 | d8 B8",
      n: 'A16 | B16 | G16 | E16 | A16 | G16 | G16 | G16',
    },
    C: {
      c: 'Fmaj7 | Fmaj7 | C | C | Fmaj7 | Fmaj7 | G | G', e: -1, lead: 'glock',
      m: "z8 e'4 c'4 | a8 z8 | z8 g4 e4 | c'8 z8 | z8 e'4 c'4 | a8 z8 | z8 d'4 b4 | g8 z8",
      n: 'A16 | F16 | G16 | E16 | A16 | c16 | B16 | G16',
    },
    band: [
      ['marimba', 'arp', '0..2..4..2..4.2.', 0.2, 0, { lo: 48 }],
      ['pad', 'pad', '', 0.11, 0, { lo: 52, hi: 71, soft: 0.8 }],
      ['bass', 'bass', 'r.......5.....r.', 0.2, 1],
      ['harp', 'arp', '....5...7...5...', 0.41, 1, { lo: 52 }],
      ['wood', 'drum', '....o.......o.o.', 0.71, 1],
      ['shk', 'drum', '..o...o...o...o.', 0.6, 1],
      ['pizz', 'chop', '....x.......x...', 0.39, 2, { lo: 60, hi: 77, not: 'pizz' }],
      ['tri', 'drum', '........x.......', 0.21, 2],
    ],
    fx: [['waves2', 16, 0.016], ['bubbles', 16, 0.11, 9]],
  };
  // Корабли: старая матросская песня Drunken Sailor (народная, начало XIX века) и свой припев к ней
  // «Морская кавалерия»: парадный марш. По его тактам шагают и бросают копья сами всадники (cavalry.js), поэтому доля
  // всегда слышна: литавры — на первую и третью, малый барабан — раскат к четвёртой
  P.cavalry = {
    t: 'Seahorse Parade', bpm: 104, k: 'Dm', form: 'ABaCABb', lead: ['horn', 'violin+horn@-12*0.6', 'oboe+horn@-12*0.5', 'horn+violin*0.5'], n: ['horn', 0, 0.34, 2],
    A: {
      c: 'Dm | Bb | C | Dm | Gm | Dm | Em7b5 A | Dm',
      m: 'D4 A3 A A4 d4 | f6 e2 d4 B4 | c3 c e4 g4 e4 | f4 e4 d8 | G4 d3 d d4 g4 | f6 e2 d4 A4 | e4 g4 ^c4 e4 | d12 z4',
      n: 'A8 F8 | F8 D8 | G8 E8 | A8 F8 | B8 G8 | A8 F8 | G8 E8 | F16',
    },
    B: {
      c: 'F | C | Dm | Bb | F | C | Gm A | Dm',
      m: "c3 c f4 a6 g2 | g6 e2 c8 | d3 d f4 a6 f2 | b4 f4 d8 | a6 f2 c4 f4 | g6 a2 g4 e4 | g4 b4 a4 e4 | d16",
      n: 'A8 c8 | c8 G8 | A8 F8 | F8 D8 | A8 c8 | c8 G8 | B8 A8 | A16',
    },
    C: {
      c: 'Bb | Bb | Gm | Gm | Dm | Dm | A | A', e: -1, lead: 'clarinet',
      m: 'd8 f8 | B12 z4 | B8 d8 | G12 z4 | f8 d8 | A12 z4 | e8 ^c8 | A12 z4',
      n: 'F16 | D16 | G16 | B16 | A16 | F16 | E16 | E16',
    },
    band: [
      ['timpani', 'bass', 'r.......5.......', 0.2, 0],
      ['rope', 'drum', 'x...o.o.x..oxoxo', 0.17, 0],
      ['strings', 'pad', '', 0.16, 0, { lo: 50, hi: 69, soft: 0.25 }],
      ['spic', 'arp', '0.2.4.2.0.2.4.2.', 0.17, 1, { lo: 50 }],
      ['bass', 'bass', 'r...r...5...r.n.', 0.14, 1],
      ['frame', 'drum', 'X...x...X...x.x.', 0.22, 2],
      ['pizz', 'chop', '....x.......x...', 0.37, 2, { lo: 57, hi: 76 }],
      ['taiko', 'drum', 'X.......X...X...', 0.34, 3],
      ['brass', 'chop', 'X-......x-......', 0.6, 4, { lo: 45, hi: 62 }],
    ],
    fill: { rope: 'x.oox.oox.xoxxxx', taiko: 'X...X...X.X.X.XX' },
    fx: [['waves1', 16, 0.016], ['clash', 16, 0.24]],
  };
  P.ships = {
    t: 'Broadside', bpm: 116, k: 'C', form: 'ABaCABb', lead: ['violin+harmonica*0.6', 'horn@-12+violin', 'flute+violin@-12*0.5', 'harmonica'], n: ['horn', 0, 0.37, 2],
    A: {
      c: 'Dm | C | Dm | C Dm | Dm | C | Dm | C Dm',
      m: "a2 a a a2 a a a2 d2 f2 a2 | g2 g g g2 g g g2 c2 e2 g2 | a2 a a a2 a a a2 b2 c'2 d'2 | c'2 a2 g2 e2 d4 d4 | a4 a3 a a2 d2 f2 a2 | g4 g3 g g2 c2 e2 g2 | a4 a3 a a2 b2 c'2 d'2 | c'2 a2 g2 e2 d4 d4",
      n: 'F8 A8 | E8 G8 | F8 A8 | G8 F8 | A8 F8 | G8 E8 | A8 F8 | G8 F8',
    },
    B: {
      c: 'F | C | G | Dm | F | C | G | Dm',
      m: "f6 a2 c'4 a4 | g6 e2 c4 e4 | d4 g4 b4 g4 | a12 z4 | f6 a2 c'4 d'4 | c'6 g2 e4 g4 | b4 g4 d4 g4 | a8 d8",
      n: 'A8 F8 | G8 E8 | B8 G8 | A8 F8 | A8 c8 | G8 E8 | G8 B8 | F8 A8',
    },
    C: {
      c: 'Dm | Dm | Bb | Bb | Gm | Gm | A | A', e: -1, lead: 'horn@-12',
      m: 'd8 a8 | f4 e4 d8 | f8 d8 | _B16 | g8 d8 | _b4 a4 g8 | a8 e8 | ^c16',
      n: 'A16 | F16 | F16 | D16 | D16 | G16 | E16 | A16',
    },
    band: [
      ['strings', 'pad', '', 0.18, 0, { lo: 50, hi: 69, soft: 0.25 }],
      ['spic', 'arp', '0.002.000.002.4.', 0.21, 0, { lo: 50 }],
      ['bass', 'bass', 'r.r.5.r.r.r.5.n.', 0.13, 1],
      ['frame', 'drum', 'X.o.x.ooX.o.x.o.', 0.25, 1],
      ['tamb', 'drum', '....x.......x...', 0.27, 1],
      ['rope', 'drum', 'o.x.o.xoo.x.o.xx', 0.18, 2],
      ['taiko', 'drum', 'X.....X...X.....', 0.39, 2],
      ['pizz', 'chop', '..x...x...x...x.', 0.41, 2, { lo: 57, hi: 76 }],
      ['brass', 'chop', 'X-......x-......', 0.84, 3, { lo: 45, hi: 62 }],
      ['timpani', 'bass', 'r...5...r...5.55', 0.17, 3],
    ],
    fill: { frame: 'X.x.X.x.X.xxxxXX', taiko: 'X...X...X.X.X.XX' },
    fx: [['waves1', 16, 0.017], ['clash', 16, 0.37]],
  };

  // Жеода: колыбельная для спящего в камне. Растёт с каждым шагом к нему: кларнет и редкая арфа → флейта и хор → скрипка,
  // альтовые смычки, бубен → валторна со скрипкой и хором, медь и литавры. Сердце бьётся в доли пьесы (geode.js)
  P.geode = {
    t: 'Asleep in Stone', bpm: 64, k: 'Bm', m12: 1, form: 'ABCABa', heat: [0.45, 1.45, 2.3, 3.3],
    grow: ['clarinet@-12', 'flute*1.1', 'violin+flute*0.35', 'horn@-12*0.8+violin*0.75'], lead: ['clarinet@-12'], n: ['horn', 0, 0.36, 1.4],
    A: {
      c: 'Bm | G | D | A | Bm | G | Em7 | F#sus4 F#',
      m: 'F3 B3 f6 | e3 d3 B6 | A3 d3 f6 | e9 c3 | F3 B3 f3 b3 | a3 g3 d6 | g3 e3 B3 e3 | f3 c3 ^A6',
      n: 'D12 | D12 | F12 | E12 | D6 F6 | G6 D6 | E6 G6 | F12',
    },
    B: {
      c: "D | A/C# | Bm | F#m | G | D/F# | Em7 | A7",
      m: "a6 f3 d3 | e6 c6 | d3 f3 b6 | a9 f3 | g3 b3 d'6 | a6 f6 | g3 f3 e3 g3 | e9 c3",
      n: 'F6 A6 | A6 E6 | F12 | C6 F6 | D6 G6 | F6 D6 | E12 | E6 G6',
    },
    C: {
      c: 'Em | Em | Bm | Bm | G | G | F#sus4 | F#', e: -0.9, lead: 'glass',
      m: "z3 b3 e'6 | z12 | z3 f3 b6 | z12 | z3 d3 g6 | z3 b3 d'6 | c'12 | ^a12",
      n: 'G12 | E12 | F12 | D12 | B12 | G12 | B12 | ^A12',
    },
    band: [
      ['pad', 'pad', '', 0.23, 0, { lo: 47, hi: 66, soft: 0.9 }],
      ['harp', 'arp', '0.2.4.5.4.2.', 0.32, 0, { lo: 47 }],
      ['low', 'bass', 'r-----------', 0.055, 0.3],
      ['chimes', 'arp', '...7......9.', 0.24, 0.9, { lo: 54 }],
      ['bass', 'bass', 'r.....5.....', 0.2, 1.2],
      ['choir', 'pad', '', 0.21, 1.3, { lo: 52, hi: 69, soft: 0.7 }],
      ['pizz', 'arp', '0..2..4..2..', 0.28, 1.7, { lo: 47 }],
      ['frame', 'drum', 'X.....x..o..', 0.3, 2],
      ['strings', 'pad', '', 0.2, 2, { lo: 50, hi: 71, soft: 0.5 }],
      ['marimba', 'arp', '.4.6.4.7.6.4', 0.32, 2.5, { lo: 57 }],
      ['spic', 'arp', '024542024542', 0.2, 3, { lo: 50 }],
      ['timpani', 'bass', 'r.....r..5..', 0.23, 3],
      ['taiko', 'drum', 'X.....X..x..', 0.33, 3.1],
      ['brass', 'pad', '', 0.13, 3.2, { lo: 43, hi: 60, soft: 0.2 }],
    ],
    fill: { frame: 'X..x.xx.xxxX', taiko: 'X..X..X.xXXX' },
    fx: [['waves1', 16, 0.016], ['whale1', 16, 0.1, 5], ['chimeup', 16, 0.12, 15]],
  };

  // «Последний танец»: призрачный вальс. Пластинка на затонувшем лайнере всё ещё крутится: сперва музыкальная шкатулка и далёкий
  // хор, потом кларнет, скрипка, карусельный орган. Жутко от соседства: за ре минором — далёкий си-бемоль минор, и мелодия
  // повторяется, но терция в ней съёжилась; соль минор сползает по полутонам. Скорость пластинки — она же высота и темп:
  // её тормозят завод шкатулки, темнота и каждый лопнувший виток (A.slow, disco.js). Темп держит вращение шара: зеркало на место зеркала — за две доли (SPIN)
  P.disco = {
    t: 'Last Dance', bpm: 112, k: 'Dm', up: -2, m34: 1, record: 0.13, wet: 1.5, form: 'ABaCAB', heat: [1.2, 2.05, 2.8, 3.5],
    grow: ['piano+glass*0.4', 'clarinet@-12+glass*0.25', 'violin@-12+clarinet@-12*0.5', 'violin*0.75+horn@-12*0.6+violin@-12*0.6'], lead: ['piano+glass*0.4'], n: ['horn', 0, 0.34, 2],
    A: {
      c: 'Dm | Dm | Bbm | Bbm | Dm | Bm7b5 | Em7b5 | A7 | Dm | D7 | Gm | Eb | Dm/A | A7 | Dm | Dm',
      m: "a8 ^g4 | a4 f4 d4 | f8 e4 | f4 _d4 B4 | d8 ^c4 | d4 f4 a4 | b6 a2 g4 | g4 e4 ^c4 | a8 ^g4 | a4 c'4 a4 | b8 a4 | b4 g4 _e4 | d4 a4 f4 | e4 g4 ^c4 | d12- | d8 z4",
      n: 'F12 | F12 | _D12 | _D12 | D12 | =B,12 | B,12 | A,12 | F12 | ^F12 | G12 | _E12 | F12 | E12 | D12- | D12',
    },
    B: {
      c: 'Gm | Gm | F#m | F#m | Fm | Fm | E7 | A7 | Bb | Gm6 | Dm/A | Bbm | Em7b5 | Eb | A7 | A7',
      m: "d'8 ^c'4 | d'4 b4 g4 | ^c'8 =c'4 | ^c'4 a4 ^f4 | c'8 =b4 | c'4 _a4 f4 | =b8 ^g4 | a4 g4 e4 | b8 a4 | g4 d4 e4 | f8 e4 | f4 _d4 B4 | e4 g4 b4 | b4 g4 _e4 | ^c4 e4 g4 | a8 ^g4",
      n: 'G12 | D12 | ^F12 | ^C12 | F12 | C12 | E12 | ^C12 | D12 | E12 | D12 | _D12 | D12 | _E12 | E12 | ^C12',
    },
    C: {
      c: "Dm | G#dim7 | Dm | Bbm | F#m | Dm | Em7b5 | A7", e: -0.7, lead: 'glass+choir@-12*0.5',
      m: "a12 | ^g12 | a8 d'4 | _d'12 | ^c'8 a4 | d'8 a4 | b8 g4 | e8 ^c4",
      n: 'D12 | D12 | F12 | F12 | ^F12 | F12 | E12 | E12',
    },
    band: [
      ['low', 'bass', 'r-----------', 0.036, 0],
      ['harp', 'arp', '0...2...3...', 0.24, 0, { lo: 50 }],
      ['bowed', 'arp', '0-----------........................2-----------....................................3-----------', 0.12, 0, { lo: 62 }],
      ['choir', 'pad', '', 0.13, 0.9, { lo: 48, hi: 67, soft: 0.6 }],
      ['wood', 'drum', 'x...o...o...', 0.12, 0.9],
      ['bass', 'bass', 'r...........5...........', 0.21, 1.5],
      ['pizz', 'chop', '....x...x...', 0.36, 1.5, { lo: 55, hi: 72 }],
      ['trem', 'pad', '', 0.12, 1.9, { lo: 48, hi: 66, soft: 0.5 }],
      ['organ', 'chop', '....x...x...', 0.15, 2.3, { lo: 53, hi: 70 }],
      ['strings', 'pad', '', 0.15, 2.4, { lo: 48, hi: 69, soft: 0.4 }],
      ['timpani', 'bass', 'r.......................', 0.17, 2.5],
      ['spic', 'arp', '0.2.3.2.3.2.', 0.17, 2.9, { lo: 48 }],
      ['taiko', 'drum', 'X.......o...', 0.2, 3.1],
    ],
    fill: { timpani: 'r...5...r.5.', taiko: 'X...x...x.xx' },
    fx: [['waves1', 32, 0.014], ['whale2', 48, 0.09, 21], ['chimedown', 48, 0.08, 39]], bell: ['tubular', 16, 0.5],
  };

  // ---------- Концовки: играют один раз ----------
  // Конёк проснулся: главная тема в полный рост. Второй такт — он разворачивается, последний — ныряет (Z.T в geode.js)
  P.awake = {
    t: 'The Seahorse Wakes', bpm: 96, k: 'D', once: 1, form: 'A', lead: ['horn@-12+violin+flute*0.6'], n: ['brass', -12, 0.42, 0],
    A: { c: 'G A | D | Bm G | Em7 A | D', m: "z12 A4 | d4 a8 g2 f2 | b6 a2 d'4 b4 | g4 b2 a2 e4 c'4 | d'16", n: 'D8 E8 | F8 A8 | D8 G8 | G8 A8 | A16' },
    band: [
      ['strings', 'pad', '', 0.18, 0, { lo: 50, hi: 74, soft: 0.35 }], ['choir', 'pad', '', 0.18, 0, { lo: 54, hi: 76, soft: 0.4 }],
      ['harp', 'arp', '0123456789abcdef', 0.17, 0, { lo: 43, bars: [0, 1] }], ['harp', 'arp', '0.2.4.5.7.5.4.2.', 0.2, 0, { lo: 45, bars: [1, 4] }], ['harp', 'arp', '0123456789abcdef', 0.17, 0, { lo: 45, bars: [4, 5] }],
      ['low', 'bass', 'r---------------', 0.045, 0], ['bass', 'bass', 'r.......5...r.n.', 0.15, 0, { bars: [1, 5] }],
      ['timpani', 'bass', '............r.rr', 0.17, 0, { bars: [0, 1] }], ['timpani', 'bass', 'r.......5...r...', 0.2, 0, { bars: [1, 5] }],
      ['taiko', 'drum', 'X.....x...X.x...', 0.32, 0, { bars: [1, 4] }], ['chimes', 'arp', '....7.......9...', 0.28, 0, { lo: 57, bars: [1, 5] }],
    ],
    fx: [['chimeup', 8, 0.13], ['clash', 8, 0.26, 1], ['waves2', 8, 0.016, 4]],
  };
  // Шар снова цел, за окнами светает, лайнер всплыл: тот же вальс, но в мажоре, и пластинка больше не плывёт. Вступает в миг
  // вспышки (D.T.burst в disco.js)
  P.dawn = {
    t: 'The Liner Rises', bpm: 112, k: 'D', m34: 1, once: 1, form: 'A', lead: ['violin+horn@-12*0.7+violin@-12*0.5'], n: ['horn', 0, 0.36, 0],
    A: { c: 'D | D/F# | G | G | Em7 | A7 | D | D', m: "a8 ^g4 | a4 f4 a4 | b8 a4 | b4 g4 b4 | d'6 c'2 b4 | a4 e4 c'4 | d'12- | d'12", n: 'F12 | A12 | B12 | D8 G4 | B12 | G12 | F12- | F12' },
    band: [
      ['bass', 'bass', 'r...........', 0.22, 0], ['pizz', 'chop', '....x...x...', 0.4, 0, { lo: 57, hi: 74, bars: [0, 6] }], ['strings', 'pad', '', 0.18, 0, { lo: 50, hi: 74, soft: 0.2 }],
      ['choir', 'pad', '', 0.18, 0, { lo: 54, hi: 76, soft: 0.3 }], ['harp', 'arp', '0123456789ab', 0.18, 0, { lo: 45, bars: [0, 1] }], ['harp', 'arp', '0.2.4.5.4.2.', 0.22, 0, { lo: 50, bars: [1, 6] }],
      ['harp', 'arp', '0123456789ab', 0.18, 0, { lo: 45, bars: [6, 7] }], ['timpani', 'bass', 'r...........', 0.2, 0, { bars: [0, 7] }], ['frame', 'drum', 'X...o...o...', 0.2, 0, { bars: [0, 6] }],
    ],
    fx: [['clash', 8, 0.26], ['chimeup', 8, 0.13, 5], ['waves2', 8, 0.016, 6]],
  };
  P.win = {
    t: 'Victory', bpm: 100, k: 'D', once: 1, form: 'A', lead: ['horn@-12+violin+flute*0.6'], n: ['brass', -12, 0.44, 0],
    A: { c: 'D | G A | D | D', m: "A3 A d4 f4 a4 | b4 a2 g2 a4 c'4 | d'16- | d'16", n: 'F8 A8 | B8 c8 | A16- | A16' },
    band: [
      ['strings', 'pad', '', 0.17, 0, { lo: 50, hi: 74, soft: 0.08 }], ['choir', 'pad', '', 0.17, 0, { lo: 54, hi: 76, soft: 0.2 }],
      ['low', 'bass', 'r---r---r-------', 0.037, 0], ['timpani', 'bass', 'r..rr...r...r.rr', 0.17, 0], ['harp', 'arp', '0123456789abcdef', 0.18, 0, { lo: 45, bars: [2, 3] }],
      ['rope', 'drum', 'x..xx...x..xx.xx', 0.19, 0, { bars: [0, 2] }],
    ],
    fx: [['clash', 8, 0.37, 2], ['chimeup', 8, 0.13, 2]],
  };
  P.over = {
    t: 'Ebb', bpm: 72, k: 'Dm', once: 1, form: 'A', lead: ['violin@-12+clarinet@-12*0.6'], n: ['horn', 0, 0.38, 0],
    A: { c: 'Dm | Gm A | Dm', m: 'd4 a4 g2 f2 e4 | g4 f2 e2 ^c8 | d16', n: 'A16 | D8 E8 | F16' },
    band: [['strings', 'pad', '', 0.18, 0, { lo: 50, hi: 69, soft: 0.4 }], ['harp', 'arp', '0---2---4---5---', 0.33, 0, { lo: 50 }], ['low', 'bass', 'r---------------', 0.044, 0]],
    fx: [['waves1', 8, 0.017]],
  };

  AK.Score = P;
})(window.AK);
