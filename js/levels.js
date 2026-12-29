'use strict';
// Ручные уровни-головоломки (механизмы и знаки — в puzzle.js). В кампании они идут вперемешку с уровнями
// генератора: см. Puzzle.handIndex. Сетка — во всё поле: 12 клеток по 57.3 px, ряды по 30 px от потолка.
// Центр клетки: x = 44.7 + 57.33·колонка, y = 87 + 30·ряд. Знаки:
//   + обычный  = прочный  % прочный в три удара  S сталь  * взрывной  g стекло  c кристалл  r живой  p призрак
//   H сердце (цель: есть сердца — бить надо только их)
//   D дверь группы a, X её переключатель, K её ключ (разбит последний ключ — группа переключилась насовсем)
//   d, x, k — то же для группы b
//   ^ v < > ворота: мяч проходит только по стрелке
//   . пусто; строка с ~ в конце качается вбок
// legend — свои знаки уровня. parts — детали по координатам: portal (пара pair; group — гаснет и зажигается
// вместе с ней; on: false — погашен с начала), bar (прямоугольник w×h любого знака sym или вида kind, можно
// с motion и group — тогда это мотор), rotor (n лопастей на радиусе r вокруг точки, w — скорость; group — мотор).
// say — что сказать, когда группа переключилась впервые: этап пройден, вот следующий.
// Ещё детали: mirror (зеркало длиной len под углом ang; turn — на сколько его поворачивает группа), train (вагоны
// wagons по овалу: полудлина hl, радиус r, скорость v, шаг gap; группа его останавливает), bell (колокол № bell
// качается на l px под точкой x, y), star (звезда № sky, соседи links, lit — горит с начала).
// Свойства деталей: hold — лампа гаснет через столько секунд; needs: 'ab' — дверь открыта, пока горят обе группы;
// duo — лампа меняет цвет вместе с группой; regrow — заряд возвращается через столько секунд; hue — только цвет.
// Свойства уровня: speed — скорость мяча; code — что набрать колоколами (order) или зажечь (все звёзды), чтобы
// переключилась группа fires, tune — песенка в награду; fuse — показывать фитили между зарядами; look — картина
// позади (puzzle-draw.js). Провода от ламп к механизмам прокладываются сами (wires.js).
// Для «Эха» (look: 'echo', echo.js): gong — гонг, r — радиус, tone — высота звука 0…3; rock — камень, углы pts прямо в поле.
//
// Как строить: проход для мяча — не уже клетки; ни одной щели в полклетки между неразбиваемыми деталями
// (в неё мяч проваливается и дребезжит); из любой камеры есть выход вниз — ворота или дверь, которая
// откроется сама, если мяч заперт.
(function (AK) {
  const X = c => 16 + 57.33 * (c + 0.5), Y = r => 87 + 30 * r;
  const bar = (sym, x, y, w = 50, h = 26) => ({ type: 'bar', sym, x, y, w, h });
  const gem = (x, y) => ({ ...bar('c', x, y, 48), star: true });
  // Цвет дорожки совпадает с лампой тормоза, если у мотора есть рубильник.
  const ring = (x, y, r, n, len, w, track, group) =>
    ({ type: 'rotor', x, y, r, n, len, w, track, group, thick: 18 });
  const slide = (amp, f, ph = 0) => ({ type: 'slide', amp, f, ph });
  const shutter = (x, y, w, amp, f, ph, track) =>
    ({ ...bar('S', x, y, w, 20), motion: slide(amp, f, ph), track });
  const wall = (x0, y0, x1, y1) => bar('S', (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0);
  // Полка или пол на высоте y из кусков: [знак, до какого x]; точка — проём
  const shelf = (y, x, ...runs) => runs.map(([sym, to]) => { const b = bar(sym, (x + to) / 2, y, to - x, 14); x = to; return b; }).filter(b => b.sym !== '.');
  // Планка под углом. Стены тесных мест чуть скошены к выходу: мяч не топчется между ними, а выскальзывает.
  const tilt = (x, y, len, deg) => ({ ...bar('S', x, y, len, 14), ang: deg * Math.PI / 180 });
  const mirror = (x, y, len, deg, more) => ({ type: 'mirror', x, y, len, ang: deg * Math.PI / 180, ...more });
  const door = (x, y, w, hue, more) => ({ type: 'bar', kind: 'door', x, y, w, h: 14, hue, ...more });
  const bomb = (x, y, more) => ({ ...bar('*', x, y), regrow: 4, ...more });
  const rad = deg => deg * Math.PI / 180;
  const rock = (...pts) => ({ type: 'rock', pts });
  // Уступ от x0 до x1 на высоте y: n камней стык в стык, каждый своей толщины (h — средняя); seed — какие именно
  const ledge = (x0, x1, y, h, n, seed) => {
    const q = (i, j) => AK.U.hash(i, j, seed), w = (x1 - x0) / n, joint = i => [x0 + w * (i + (i && i < n ? 0.3 * (q(i, 0) - 0.5) : 0)), y + 9 * (q(i, 1) - 0.5), h * 0.17];
    return Array.from({ length: n }, (_, i) => {
      const [a, ya, ha] = joint(i), [b, yb, hb] = joint(i + 1), l = b - a, u = y - h * (0.46 + 0.2 * q(i, 2)), d = y + h * (0.46 + 0.26 * q(i, 3)), s = 0.1 * (q(i, 4) - 0.5);
      return rock(a, ya + ha, a, ya - ha, a + l * (0.26 + s), u, a + l * (0.7 + s), u + 2, b, yb - hb, b, yb + hb, a + l * (0.72 - s), d - 1.5, a + l * (0.28 - s), d);
    });
  };
  const gong = (x, y, r, tone) => ({ type: 'gong', x, y, r, tone });
  const machine = (gear, x, y, more) => ({ type: 'machine', gear, x, y, ...more });
  const chute = (x, y, len, deg, group, turn) => ({ type: 'chute', x, y, len, ang: rad(deg), group, turn: rad(turn) });
  const box = (kind, x, y, w, h, more) => ({ type: 'bar', kind, x, y, w, h, ...more });
  AK.Levels = [
    {
      // Маяк в три этапа снизу вверх и одна забава по пути.
      // 1. Три ключа: два на чердаках по бокам башни (к ним ведут трубы у стен) и один перед дверью.
      //    Разбиты все — открывается дверь машинного зала (группа a, насовсем).
      // 2. В зале можно повернуть мяч в полёте и пробить стекло до рубильника (группа b).
      // 3. Нижний портал слева во дворе — воронка: затягивает мяч, пролетающий рядом, и выносит его в фонарь.
      //    Взрыв слева и справа разбивает по паре сердец.
      // Бонусная звезда за кристалл в вертушке. Зелёный рубильник управляет мотором (группа d).
      // Из фонаря выход — ворота вниз в зал, из зала — ворота вниз во двор: мяч нигде не заперт.
      title: 'Lighthouse', name: 'Keys and portals',
      focus: { id: 'lighthouse', win: 'The lighthouse is lit' },
      hint: 'Hit the keys by the door and in the side shafts',
      legend: {
        X: { kind: 'switch', fires: 'b', once: true },
        Y: { kind: 'switch', fires: 'd' }, // зелёный: малиновый цвет — у порталов
      },
      say: {
        a: ['HALL OPEN', 'Get the ball inside and turn it to the switch'],
        b: ['PORTALS LIT', 'Fly into the left funnel and hit the bombs under the hearts'],
      },
      rows: [
        '+K+SHHHHS+K+', //  0 чердаки с ключами · фонарь с сердцами
        '=.=S*..*S=.=', //  1 взрывные под сердцами
        '...S....S...', //  2
        '...S....S...', //  3
        '..SSvSSvSS..', //  4 пол фонаря: выход вниз по краям; потолок зала
        '..S*.cc.XS..', //  5 машинный зал; рубильник порталов в углу
        '..S.g..g.S..', //  6 сквозной прострел к рубильнику
        '..S.g..g.S..', //  7
        '..Sg.**.gS..', //  8
        '..SDDSSSvS..', //  9 пол зала: дверь слева, выход вниз справа
        '.....=*=+...', // 10
        '............', // 11 ключ перед дверью — деталь ниже
        '............', // 12
        '.....Y......', // 13 рубильник вертушки (трубы у стен свободны: к ключам на чердаках ничего не мешает)
      ],
      parts: [
        { type: 'bar', sym: 'K', x: (X(3) + X(4)) / 2, y: Y(11), w: 96, h: 26 },
        { type: 'portal', pair: 'a', x: 360, y: Y(2) + 8, r: 24, group: 'b', on: false },
        { type: 'portal', pair: 'a', x: 170, y: 490, r: 32, group: 'b', on: false, pull: 170 },
        { type: 'rotor', x: 515, y: 540, n: 3, r: 62, len: 56, thick: 14, w: 0.9, group: 'd' },
        { type: 'bar', kind: 'crystal', star: true, hp: 2, x: 515, y: 540, w: 44, h: 24 },
      ],
    },
    {
      title: 'Twins', name: 'Opposite orbits',
      focus: { id: 'twins', win: 'Orbits broken', timed: true },
      hint: 'Aim at the hearts and wait for a gap between the blades',
      hue: 0.52, spread: 0.31,
      rows: [
        'g++g....g++g',
        '.gg..cc..gg.',
      ],
      parts: [
        // Левое и правое кольца раскрываются в разном ритме. Стекло пропускает мяч.
        ring(187, 284, 119, 6, 70, 0.79, 'a'),
        ring(533, 284, 119, 6, 70, -0.97, 'c'),
        ...[187, 533].flatMap(x => [
          bar('H', x, 284, 54, 30), bar('g', x, 233, 64, 18), bar('g', x, 335, 64, 18),
          bar('+', x - 61, 284, 26, 34), bar('+', x + 61, 284, 26, 34),
        ]),
        ring(360, 513, 76, 4, 59, 1.18, 'b'), gem(360, 513),
        ...[1, -1].flatMap(s => [
          bar('=', 360 + s * 243, 466, 70, 22), bar('g', 360 + s * 168, 466, 66, 22),
          bar('g', 360 + s * 204, 494, 70, 22), bar('c', 360 + s * 280, 494, 64, 22),
        ]),
      ],
    },
    {
      title: 'Locks', name: 'Two keys behind shutters',
      focus: { id: 'locks', win: 'Locks passed', timed: true },
      hint: 'Break both side shafts and open the middle door',
      hue: 0.07, spread: 0.12,
      say: { a: ['LOCK OPEN', 'Hit the bomb under the hearts in the middle'] },
      parts: [
        // Соседние створки идут с разной фазой. По бокам даже при полном ходе
        // остаётся место для мяча. За дверью — короткий путь через взрывной.
        bar('S', 245, 248, 22, 348), bar('S', 475, 248, 22, 348),
        ...[125, 595].flatMap((x, i) => [
          bar('K', x, 157, 64), bar('g', x - 70, 157, 60), bar('g', x + 70, 157, 60),
          bar('=', x - 40, 100, 72), bar('=', x + 40, 100, 72),
          shutter(x, 231, 68, 53, 1.72, i * 2.4, 'b'),
          bar('g', x - 44, 294, 80, 18), bar('g', x + 44, 294, 80, 18),
          shutter(x, 358, 68, 53, 1.72, i * 2.4 + 0.94, 'a'),
        ]),
        bar('H', 330, 116), bar('H', 390, 116), bar('*', 360, 168),
        bar('D', 360, 232, 204), shutter(360, 310, 64, 48, 1.95, 0.6, 'b'),
        gem(360, 390),
        shutter(360, 472, 148, 166, 1.12, -0.9, 'c'),
        bar('+', 68, 540, 66), bar('g', 151, 540, 90),
        bar('g', 569, 540, 90), bar('+', 652, 540, 66),
      ],
    },
    {
      title: 'Eclipse', name: 'Double ring with brakes',
      focus: { id: 'eclipse', win: 'The eclipse is over', timed: true },
      hint: 'Side switches stop the ring of their colour',
      hue: 0.76, spread: 0.2,
      legend: { L: { kind: 'switch', fires: 'a' }, R: { kind: 'switch', fires: 'c' } },
      say: {
        a: ['OUTER RING', 'Hit the blue lamp again to restart it'],
        c: ['INNER RING', 'Hit the pink lamp again to restart it'],
      },
      parts: [
        // Мимо линии выстрела проходит поровну лопастей в секунду (8 × 0,64 = 5 × 1,024).
        // Начальная фаза оставляет время долететь из внешнего окна во внутреннее.
        ring(360, 291, 171, 8, 70, 0.64, 'a', 'a'),
        { ...ring(360, 291, 94, 5, 53, -1.024, 'c', 'c'), offset: 1.08 },
        bar('H', 335, 291, 42), bar('H', 385, 291, 42),
        bar('g', 360, 242, 64, 16), bar('g', 360, 340, 64, 16),
        ...[1, -1].flatMap(s => [
          bar('c', 360 + s * 265, 141, 70), bar('g', 360 + s * 217, 180, 62),
          bar('=', 360 + s * 285, 219, 66), bar('g', 360 + s * 246, 258, 64),
          bar('g', 360 + s * 285, 297, 66), bar('+', 360 + s * 246, 336, 64),
          bar(s < 0 ? 'L' : 'R', 360 + s * 255, 415, 78, 32),
        ]),
        // Кристалл движется сам. Точка встречи с ним и положение нижней
        // заслонки зависят от времени полёта до двух разных высот.
        { ...gem(360, 517), motion: slide(184, 1.17), track: 'b' },
        shutter(360, 590, 140, 212, 1.42, 2.1, 'b'),
      ],
    },
    {
      title: 'Mirrors', name: 'Bank the ray',
      focus: { id: 'mirrors', win: 'Every ray found its mark' },
      hint: 'The ray goes on after a mirror. Side lamps turn the middle one',
      hue: 0.55, spread: 0.2, speed: 540,
      parts: [
        // Наверху чаша на два места: в неё попадают только сверху, через две пары зеркал.
        wall(262, 140, 280, 214), wall(440, 140, 458, 214), wall(280, 198, 440, 214), wall(351, 150, 369, 198),
        mirror(200, 100, 70, -45), mirror(330, 100, 70, 45), mirror(390, 100, 70, -45), mirror(520, 100, 70, 45),
        gem(316, 176), bar('H', 404, 176),
        // По бокам ниши, открытые к середине. Туда светит поворотное зеркало.
        ...[1, -1].flatMap(s => [
          tilt(360 + s * 277, 299, 134, s * 5), tilt(360 + s * 277, 361, 134, -s * 5), bar('H', 360 + s * 300, 330),
          { ...bar('X', 360 + s * 110, 470, 62, 28), once: false },
          bar('=', 360 + s * 300, 480, 66), bar('g', 360 + s * 230, 480, 62), bar('+', 360 + s * 265, 512, 66), bar('g', 360 + s * 310, 544, 60),
        ]),
        mirror(360, 330, 84, -45, { group: 'a', turn: Math.PI / 2 }),
      ],
    },
    {
      title: 'Fuse', name: 'Chain reaction',
      focus: { id: 'fuse', win: 'The last spark got there', timed: true },
      hint: 'Fire a bomb when the sparks run all the way to a heart',
      hue: 0.04, spread: 0.1, speed: 540, fuse: true,
      parts: [
        ...shelf(204, 16, ['S', 704]),
        ...[153, 298, 422, 567].map(x => wall(x - 8, 72, x + 8, 197)),
        ...[80, 226, 360, 640].map(x => bar('H', x, 118)), gem(494, 118),
        ...[80, 226, 360, 494, 640].map(x => bar('*', x, 176)),
        bomb(153, 240, { motion: slide(96, 0.95), track: 'b' }),
        bomb(360, 304), { type: 'rotor', x: 360, y: 304, r: 62, n: 2, len: 44, thick: 20, w: 0.75, kind: 'explosive', regrow: 4 },
        { ...ring(360, 304, 62, 2, 44, 0.75, 'c'), offset: Math.PI / 2 },
        bomb(567, 240, { motion: slide(96, 0.7, 1), track: 'b' }),
        ...shelf(276, 456, ['S', 704]),
        bomb(570, 312, { motion: slide(90, 1.15), track: 'a' }),
      ],
    },
    {
      title: 'Express', name: 'Armoured train',
      focus: { id: 'express', win: 'End of the line', timed: true },
      hint: 'Catch the hearts in the windows. The signal stops the train',
      hue: 0.1, spread: 0.3, speed: 540,
      parts: [
        { type: 'train', x: 360, y: 245, hl: 150, r: 112, v: 95, gap: 62, len: 54, thick: 28, wagons: 'SSHSHSHS', track: 'a', group: 'a' },
        // Депо внутри кольца: попасть в него можно только от зеркала на стене, через окно и мимо вагонов.
        tilt(273, 190, 172, -11.5), tilt(447, 190, 172, 11.5), ...shelf(305, 188, ['S', 312], ['.', 408], ['S', 532]),
        wall(188, 217, 202, 298), wall(518, 217, 532, 298),
        gem(438, 248), bar('c', 282, 248, 48),
        mirror(24, 580, 150, 90), mirror(696, 580, 150, 90),
        ...shelf(411, 16, ['S', 190], ['.', 280], ['S', 440], ['.', 530], ['S', 704]),
        bar('X', 360, 480, 84, 30),
      ],
    },
    {
      title: 'Bells', name: 'Play the tune',
      focus: { id: 'bells', win: 'The whole tower rings', timed: true },
      hint: 'Ring the bells in the order of the notes. Only aimed shots count',
      hue: 0.12, spread: 0.1, speed: 540, look: 'lights',
      code: { order: [2, 3, 0, 1, 2], fires: 'a', tune: 'jingle', x: 360, y: 272 },
      say: { a: ['THE BELFRY IS OPEN', 'Break the hearts above the beam'] },
      parts: [
        ...shelf(221, 16, ['S', 70], ['v', 130], ['S', 280], ['.', 440], ['S', 590], ['v', 650], ['S', 704]), door(360, 221, 160, 'a', { group: 'a' }),
        { type: 'bell', bell: 0, x: 110, y: 228, l: 120, a: 0.34, f: 1.7, w: 54 },
        { type: 'bell', bell: 1, x: 270, y: 228, l: 235, a: 0.33, f: 1.2, ph: 1, w: 54 },
        { type: 'bell', bell: 2, x: 450, y: 228, l: 165, a: 0.4, f: 1.45, ph: 2, w: 54 },
        { type: 'bell', bell: 3, x: 590, y: 228, l: 285, a: 0.23, f: 1.1, ph: 3, w: 54 },
        bar('H', 180, 120), bar('H', 540, 120),
        { ...gem(360, 152), motion: { type: 'swing', px: 360, py: 72, l: 80, a: 0.9, f: 2.1, ph: 0 } },
      ],
    },
    {
      title: 'Wormholes', name: 'Five rooms, six tunnels',
      focus: { id: 'wormholes', win: 'Out on the other side' },
      hint: 'The ray flies through portals. Your place below sets the angle',
      hue: 0.72, spread: 0.2, speed: 540,
      say: { a: ['TUNNELS LIT', 'Each key room now leads further in'] },
      parts: [
        ...[149, 289, 431, 571].map(x => wall(x - 7, 72, x + 7, 262)),
        ...shelf(269, 16, ['S', 32], ['v', 88], ['S', 218], ['v', 274], ['S', 332], ['v', 388], ['S', 446], ['v', 502], ['S', 632], ['v', 688], ['S', 704]),
        ...[1, -1].flatMap(s => {
          // Со двора — в дальнюю крайнюю комнату, оттуда — в ближнюю к середине, из неё — в середину.
          const at = (pair, x, y, hue, more) => ({ type: 'portal', pair: pair + s, x: 360 + s * x, y, r: 24, hue, ...more }), dark = { group: 'a', on: false };
          const [near, mid, far] = s < 0 ? ['a', 'c', 'e'] : ['b', 'd', 'f'];
          return [
            at('near', 210, 520, near), at('near', -314, 222, near),
            bar('K', 360 - s * 247, 108), at('mid', -314, 108, mid, dark),
            at('mid', 172, 222, mid, dark), bar('H', 360 + s * 170, 108), at('far', 106, 108, far, dark),
            at('far', 34, 222, far, dark),
          ];
        }),
        bar('H', 391, 108), gem(329, 108),
      ],
    },
    {
      title: 'Tides', name: 'Blue doors, orange doors',
      focus: { id: 'tides', win: 'High water at the top' },
      hint: 'Every lamp swaps the doors: blue open, orange shut, and back',
      hue: 0.5, spread: 0.12, speed: 500, look: 'tide',
      legend: { L: { kind: 'switch', fires: 'a', duo: 'ab' } },
      parts: [
        // Башня в три этажа. На каждом: сначала пригодится вода, с которой вошёл, потом лампа меняет её,
        // и открывается путь наверх.
        wall(76, 72, 90, 471), wall(630, 72, 644, 471),
        ...shelf(478, 16, ['S', 210], ['.', 310], ['S', 450], ['v', 550], ['S', 704]), door(260, 478, 100, 'a', { group: 'a' }),
        ...shelf(348, 90, ['S', 190], ['v', 290], ['S', 400], ['.', 500], ['S', 630]), door(450, 348, 100, 'b', { group: 'a', open: true }),
        ...shelf(218, 90, ['S', 220], ['.', 320], ['S', 430], ['v', 530], ['S', 630]), door(270, 218, 100, 'a', { group: 'a' }),
        bar('L', 360, 590, 84, 30), bar('L', 617, 413, 24, 60), bar('L', 103, 283, 24, 60), bar('L', 360, 88, 60, 24),
        door(173, 413, 14, 'a', { h: 116, group: 'a' }), bar('H', 125, 413),
        door(547, 283, 14, 'b', { h: 116, group: 'a', open: true }), gem(594, 283),
        door(173, 141, 14, 'a', { h: 138, group: 'a' }), bar('H', 125, 120),
        door(547, 141, 14, 'b', { h: 138, group: 'a', open: true }), bar('H', 594, 120),
      ],
    },
    {
      title: 'Big Dipper', name: 'Light every star',
      focus: { id: 'dipper', win: 'The sky is lit' },
      hint: 'A shot flips a star and its neighbours. Light all seven',
      hue: 0.62, spread: 0.1, speed: 540,
      code: { fires: 'a', tune: 'twinkle' },
      say: { a: ['ALL STARS LIT', 'The North Star is open'] },
      parts: [
        // Не хватает двух звёзд, но если зажечь их, погаснет третья: её одну меняют удары по двум крайним.
        ...[[80, 290], [185, 245], [275, 300], [365, 365], [385, 490], [545, 510], [585, 380]].map(([x, y], i) =>
          ({ type: 'star', x, y, sky: i, links: [[1], [0, 2], [1, 3], [2, 4, 6], [3, 5], [4, 6], [5, 3]][i], lit: [1, 1, 1, 0, 1, 0, 1][i] })),
        wall(566, 72, 580, 160), bar('H', 642, 110), door(642, 153, 124, 'a', { group: 'a' }),
        { ...gem(360, 190), motion: slide(290, 0.9), track: 'b' },
      ],
    },
    {
      title: 'Kraken', name: 'Both eyes at once',
      focus: { id: 'kraken', win: 'The Kraken goes down', timed: true },
      hint: 'Light both eyes and the jaws stay open for a few seconds',
      hue: 0.45, spread: 0.12, speed: 560, look: 'kraken',
      legend: { L: { kind: 'switch', fires: 'a', hold: 10 }, R: { kind: 'switch', fires: 'b', hold: 10 } },
      parts: [
        ...[1, -1].flatMap(s => {
          const at = (x, y, w, h, deg = 0) => ({ ...bar('S', 360 + s * x, y, w, h), ang: s * deg * Math.PI / 180 });
          return [
            // глазница открыта наружу: свет в неё — от зеркала сбоку или от рога
            bar(s < 0 ? 'L' : 'R', 360 + s * 112, 200, 52, 30), at(110, 224, 132, 14), at(52, 169, 14, 94),
            mirror(360 + s * 262, 200, 70, s * 45), mirror(360 + s * 286, 112, 70, s * 74),
            // щёки и челюсть
            at(104, 344, 14, 222), { ...bar('v', 360 + s * 78, 448, 38, 14) },
            // щупальца качаются поперёк пути к зеркалам
            ...[70, 126, 182].map(l => ({ ...bar('S', 0, 0, 16, 46), track: 'd', motion: { type: 'swing', px: 360 + s * 214, py: 300, l, a: 0.42, f: 1.5, ph: s } })),
          ];
        }),
        door(360, 448, 118, 'e', { needs: 'ab' }),
        bar('H', 300, 385), bar('H', 420, 385), bar('H', 360, 335),
        // корона над глоткой: в неё ведёт только портал за средним сердцем
        tilt(329, 107, 60, -12), tilt(391, 107, 60, 12), ...shelf(232, 316, ['S', 335], ['v', 385], ['S', 404]),
        { type: 'portal', pair: 'p', x: 360, y: 282, r: 22, hue: 'c' }, { type: 'portal', pair: 'p', x: 360, y: 198, r: 22, hue: 'c' },
        gem(360, 146),
      ],
    },
    // ---------- Головоломки с машинами (gear.js) ----------
    {
      // Сердца сидят в формах под решётками: мяч к ним не попадёт, только лава. Розовая лампа ездит и открывает печь на
      // пару секунд; голубая и оранжевая кренят жёлоба. Голубой выбирает половину, оранжевые — ближнюю или дальнюю
      // форму. Кристалл — между жёлобами, путь к нему один: в просвет между средними формами.
      title: 'Foundry', name: 'Where the lava goes',
      focus: { id: 'foundry', win: 'Every mould is full', timed: true },
      hint: 'The pink lamp pours lava. The other two tilt the chutes',
      hue: 0.04, spread: 0.1, speed: 540,
      legend: { P: { kind: 'switch', fires: 'c', hold: 3 } },
      parts: [
        machine('lava', 360, 106, { group: 'c', secs: 1.7 }),
        chute(360, 200, 200, -17, 'a', 34),
        chute(203, 300, 124, -20, 'b', 40), chute(517, 300, 124, 20, 'b', -40),
        ...[126, 278, 442, 594].flatMap(x => [
          bar('H', x, 424), box('grate', x, 398, 64, 8), wall(x - 46, 380, x - 34, 452), wall(x + 34, 380, x + 46, 452), wall(x - 34, 440, x + 34, 452),
        ]),
        { ...bar('P', 360, 530, 84, 28), motion: slide(150, 0.8), track: 'c' },
        tilt(64, 556, 96, -8), bar('X', 58, 596, 70, 26), tilt(656, 556, 96, 8), bar('x', 662, 596, 70, 26),
        gem(360, 300),
      ],
    },
    {
      // Замок из трёх рядов: лампа сдвигает свой ряд на клетку, с третьей клетки он отскакивает обратно. Дыра над дырой
      // над дырой — и к сердцу есть прямой путь. Порядок сердец решает, сколько ударов уйдёт на лампы.
      // Кристалл едет в среднем ряду; разбит — там ещё одна дыра.
      title: 'Safe', name: 'Line up the holes',
      focus: { id: 'safe', win: 'The safe is cracked' },
      hint: 'Each lamp pushes its row one step. Line up the holes',
      hue: 0.58, spread: 0.1, speed: 540,
      legend: { L: { kind: 'switch', fires: 'a', aimed: true }, M: { kind: 'switch', fires: 'b', aimed: true }, N: { kind: 'switch', fires: 'c', aimed: true } },
      parts: [
        machine('press', 0, 330, { group: 'a', dir: 1, cells: 'SS.SS', pitch: 82, h: 28, pos: 1, steps: 3 }),
        machine('press', 0, 296, { group: 'b', dir: -1, cells: 'SS.Sc', pitch: 82, h: 28, pos: 0, steps: 3, legend: { c: { star: true } } }),
        machine('press', 0, 262, { group: 'c', dir: 1, cells: 'S.S.S', pitch: 82, h: 28, pos: 1, steps: 3 }),
        wall(227, 72, 241, 244), wall(312, 72, 326, 244), wall(394, 72, 408, 244), wall(479, 72, 493, 244),
        ...[277, 360, 443].map(x => bar('H', x, 122, 46)),
        bar('N', 64, 424, 76, 28), bar('L', 64, 520, 76, 28), bar('M', 656, 472, 76, 28),
      ],
    },
    {
      // Принтеры печатают друг другу стены: разбитый кирпич возвращается через redo секунд, так что бить надо дважды
      // подряд. Сломан принтер — рассыпается всё, что он напечатал.
      title: 'Print Shop', name: 'Two printers',
      focus: { id: 'printers', win: 'Out of ink', timed: true },
      hint: 'A printed wall comes back in seconds. Two quick shots break a printer',
      hue: 0.5, spread: 0.3, speed: 540,
      parts: [
        machine('maker', 66, 330, { hp: 2, tint: [0.25, 1, 0.85], redo: 5, blocks: [[232, 214, 82, 16], [360, 214, 82, 16], [560, 330, 18, 76]] }),
        machine('maker', 654, 330, { hp: 2, tint: [1, 0.5, 0.8], redo: 5, blocks: [[360, 184, 82, 16], [488, 214, 82, 16], [160, 330, 18, 76]] }),
        wall(16, 278, 172, 290), wall(16, 370, 172, 382), wall(548, 278, 704, 290), wall(548, 370, 704, 382),
        wall(177, 72, 189, 224), wall(274, 72, 318, 224), wall(402, 72, 446, 224), wall(531, 72, 543, 224),
        ...[232, 360, 488].map(x => bar('H', x, 118)),
        ring(360, 400, 74, 2, 60, 1.1, 'a'), gem(360, 400),
      ],
    },
    {
      // Три пушки по цепочке. Нижняя пробивает кладку до верхней левой, та бьёт вдоль потолка сквозь пять сердец в
      // верхнюю правую, а правая — вниз, к последнему сердцу: снаряд прошибает ровно пять кирпичей, и столько их там и есть.
      // Одна заслонка ходит поперёк шахты, другая — вверх-вниз поперёк верхнего хода.
      // Нижней же пушкой берут кристалл из кладки посередине. Из верхнего хода вниз — ворота.
      title: 'Battery', name: 'Three cannons',
      focus: { id: 'battery', win: 'Full broadside', timed: true },
      hint: 'Land in the cannon and aim. A shell goes through five bricks',
      hue: 0.6, spread: 0.2, speed: 540,
      parts: [
        machine('cannon', 92, 590), machine('cannon', 92, 112), machine('cannon', 628, 112),
        ...[242, 300, 358, 416, 474].map(x => bar('H', x, 112, 46)),
        { ...bar('S', 176, 134, 16, 40), motion: { type: 'liss', ax: 0, ay: 22, fx: 1, fy: 1.4, px: 0, py: 0 }, track: 'd' },
        shutter(106, 420, 56, 46, 1.1, 0, 'd'),
        wall(168, 200, 326, 214), bar('v', 360, 207, 64, 14), wall(394, 200, 552, 214),
        wall(168, 214, 182, 356), wall(538, 214, 552, 424), wall(552, 410, 704, 424),
        ...[236, 270, 304].map(y => bar('%', 92, y, 148, 24)), ...[236, 270, 304, 338].map(y => bar('%', 628, y, 148, 24)),
        bar('H', 628, 380, 60),
        wall(268, 294, 452, 306), wall(440, 306, 452, 398), wall(326, 386, 440, 398),
        ...[280, 304, 328].map(x => bar('%', x, 346, 18, 74)), gem(390, 346),
      ],
    },
    {
      // Сердца лежат на стальных полках: прямо не попасть, только по ветру. Средний вентилятор дует вправо или влево —
      // решает лампа под ним; левый верхний несёт мяч над полкой посередине, а чуть выше — вдоль потолка к кристаллу.
      title: 'Tailwind', name: 'The ray bends',
      focus: { id: 'tailwind', win: 'Fair winds' },
      hint: 'The wind bends the ray. Let it carry the ball over the shelves',
      hue: 0.52, spread: 0.2, speed: 540,
      parts: [
        machine('fan', 360, 350, { base: 0, turn: Math.PI, group: 'a', len: 328, half: 94, acc: 2900 }),
        ...[-1, 1].flatMap(s => [bar('H', 360 + s * 290, 346, 60), box('steel', 360 + s * 278, 372, 132, 12), bar('H', 360 + s * 290, 250, 60), box('steel', 360 + s * 278, 276, 132, 12)]),
        machine('fan', 46, 200, { base: 0, len: 290, half: 102, acc: 5000 }),
        bar('H', 372, 193, 60), box('steel', 372, 219, 170, 12),
        box('steel', 622, 150, 164, 12), gem(664, 108),
        bar('X', 360, 486, 76, 28),
      ],
    },
    {
      // Щит сердца пробивает только заряженный мяч: сколько молний на щите — столько бамперов задеть, не коснувшись
      // ничего другого. От бампера можно целиться снова, прямо в воздухе. Каждый бампер зажигает свою лампу; горят все —
      // открыт ящик с кристаллом. Один бампер дважды подряд не заряжает, так что мяч надо перебрасывать между ними.
      title: 'Pinball', name: 'Charge the ball',
      focus: { id: 'pinball', win: 'Jackpot' },
      hint: 'Shields break after bumpers: one bolt, one bumper. Aim again in the air',
      hue: 0.8, spread: 0.3, speed: 540,
      parts: [
        machine('bumper', 150, 440, { hue: 0, r: 42, fires: 'a' }), machine('bumper', 570, 440, { hue: 1, r: 42, fires: 'b' }), machine('bumper', 360, 290, { hue: 2, r: 42, fires: 'c' }),
        { ...bar('H', 66, 200, 64, 28), shield: 1 }, wall(16, 246, 150, 260),
        { ...bar('H', 654, 200, 64, 28), shield: 2 }, wall(570, 246, 704, 260),
        { ...bar('H', 360, 108, 64, 28), shield: 3 },
        wall(300, 500, 312, 580), wall(408, 500, 420, 580), wall(300, 488, 420, 500), { ...door(360, 573, 96, 'c'), needs: 'abc' }, gem(360, 534),
      ],
    },
    {
      // Часовая башня: пять этажей, на каждом — заводная копия босса со своим секретом (tower.js, RULES). Башня идёт ко
      // дну: пройден этаж — он уходит в море, сверху выезжает следующий. На первых четырёх спрятано по кристаллу, и
      // звезда — за все четыре. Проиграл — продолжишь с того же этажа, но без звезды за чистую игру.
      title: 'Clock Tower', name: 'Toy bosses',
      focus: { id: 'clocktower', win: 'The clock strikes twelve' },
      hint: 'Five floors, five wind-up bosses. Each has a secret',
      floors: [
        {
          // Змей. Три бомбы: одна под потолком, но змей вьётся как раз перед ней; вторая в нише слева, туда мяч отразит
          // правое зеркало; третья в углу за дверью, её открывает лампа справа — на несколько секунд. Там же кристалл.
          // Подбитая бомба (to) вылетает на середину: змей бросится на неё и проглотит.
          rule: 'serpent', name: 'EMBER SERPENT', hue: 0.08, spread: 0.12, speed: 540,
          parts: [
            { ...bar('*', 360, 100), treat: true, to: [360, 190] },
            { ...bar('*', 52, 330), treat: true, to: [190, 300] }, wall(16, 352, 104, 366),
            mirror(650, 330, 92, 45),
            { ...bar('*', 92, 100), treat: true, to: [220, 200] }, gem(40, 100), wall(122, 72, 136, 170), door(69, 163, 106, 'a', { group: 'a' }),
            { ...bar('X', 640, 128, 60, 28), hold: 8 },
          ],
        },
        {
          // Удильщик. Свет горит три секунды, потом темно, и луч прицела виден недалеко. Обе лампы сразу ослепляют его.
          rule: 'angler', name: 'ABYSS ANGLER', hue: 0.55, spread: 0.1, speed: 550,
          parts: [
            { ...bar('X', 58, 330, 62, 28), hold: 10 }, { ...bar('x', 662, 330, 62, 28), hold: 10 },
            wall(16, 398, 118, 412), wall(602, 398, 704, 412),
            wall(84, 500, 186, 514), wall(262, 500, 328, 514), wall(392, 500, 458, 514), wall(534, 500, 636, 514),
            gem(52, 108),
          ],
        },
        {
          // Горгона. Зеркала поворачивают лампы; её взгляд тянется за ракеткой.
          rule: 'gorgon', name: 'CYBER GORGON', hue: 0.36, spread: 0.08, speed: 560,
          parts: [
            mirror(230, 520, 116, 0, { group: 'a', turn: 1 }), mirror(490, 520, 116, 0, { group: 'b', turn: 1 }),
            { ...bar('X', 58, 250, 62, 28), aimed: true }, { ...bar('x', 662, 250, 62, 28), aimed: true },
            gem(660, 108), wall(626, 142, 704, 156),
          ],
        },
        {
          // Феникс. Ни одной лампы: мяч загорается от птицы и пережигает верёвки (ropes.js), на которых висят полки. Сгорит
          // птица — на верхнюю упадёт яйцо. Бортик верхней слева, нижней справа: пережги верёвку с другой стороны — яйцо
          // скатится с полки на полку и в море. Дорогу можно готовить и заранее, пока птица жива.
          rule: 'phoenix', name: 'AURORA PHOENIX', hue: 0.92, spread: 0.12, speed: 560,
          parts: [
            { ...bar('S', 270, 490, 208, 14), shelf: true, ropes: [126, 400, 78] }, { ...bar('S', 173, 472, 14, 22), shelf: true },
            { ...bar('S', 500, 690, 208, 14), shelf: true, ropes: [486, 646, 78] }, { ...bar('S', 597, 672, 14, 22), shelf: true },
            mirror(76, 446, 92, -45),
            gem(60, 108),
          ],
        },
        {
          // Солнце. Планеты — бомбы для внешнего кольца, зеркало — для внутреннего: луч вернётся в само солнце.
          rule: 'sun', name: 'CLOCKWORK SUN', hue: 0.1, spread: 0.08, speed: 580,
          parts: [
            mirror(238, 640, 116, 52, { group: 'a', turn: -52 * Math.PI / 180 }), mirror(482, 640, 116, -52, { group: 'b', turn: 52 * Math.PI / 180 }),
            { ...bar('x', 662, 440, 62, 28), hold: 9 }, { ...bar('X', 58, 440, 62, 28), hold: 9 },
          ],
        },
      ],
    },
    {
      // Пещера без света (echo.js): видно только то, до чего дошёл звук, а дошёл он туда, куда долетит и мяч.
      // Первый гонг виден от ракетки: он показывает левую нишу и второй гонг. Второй — верхний ход с сердцем за камнем
      // и третий гонг. Из третьего видно сердце, спрятанное за сталактитом. Кристалл — в правом верхнем углу: до него
      // есть прямой путь только из верхнего хода.
      title: 'Echo', name: 'See with your ears',
      focus: { id: 'echo', win: 'The whale wakes up', timed: true },
      hint: 'You see only what sound can reach. Strike a gong and aim while it rings',
      hue: 0.6, spread: 0.1, speed: 520, look: 'echo',
      parts: [
        // своды: левая ниша, кровля над ней, полка второго гонга
        ...ledge(12, 158, 372, 32, 3, 1), ...ledge(12, 480, 232, 34, 7, 2), ...ledge(556, 708, 314, 32, 3, 3),
        // сталактиты и карниз над вторым гонгом
        rock(284, 72, 318, 72, 308, 112, 300, 138, 292, 118), ...ledge(560, 708, 152, 26, 3, 4),
        gong(360, 372, 26, 0), gong(626, 234, 24, 1), gong(108, 152, 24, 2),
        { ...bar('S', 200, 334, 14, 30), motion: { type: 'liss', ax: 0, ay: 42, fx: 1, fy: 2, px: 0, py: 0 }, track: 'd' },
        bar('H', 640, 430), bar('H', 62, 298), bar('H', 410, 116), bar('H', 246, 104, 44), gem(662, 108),
      ],
    },
    {
      // Без мяча и без кирпичей: парад морских коньков под барабан, а ракетка стреляет (cavalry.js)
      title: 'Sea Cavalry', name: 'No ball: the boat shoots',
      focus: { id: 'cavalry', win: 'The parade is over' },
      hint: 'No ball here: hold to shoot',
      hue: 0.52, spread: 0.1, speed: 520, look: 'cavalry', parts: [],
    },
    {
      // Одна огромная глыба, а в ней спит золотой морской конёк (geode.js)
      title: 'The Geode', name: 'Someone sleeps inside',
      focus: { id: 'geode', win: 'The seahorse swims free' },
      hint: 'Break the boulder open. Cut a block loose and it falls whole',
      hue: 0.72, spread: 0.1, speed: 540, look: 'geode', parts: [{ type: 'geode', x: 360, y: 336 }],
    },
    {
      // Зеркальный шар в бальном зале затонувшего лайнера, а в шаре — чёрная дыра (disco.js)
      title: 'Last Dance', name: 'A black hole in a mirror ball',
      focus: { id: 'disco', win: 'The liner is afloat' },
      hint: 'Break the mirror ball. The more holes, the harder it pulls',
      hue: 0.62, spread: 0.1, speed: 540, look: 'disco', parts: [],
    },
  ];
})(window.AK);
