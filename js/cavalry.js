'use strict';
// «Морская кавалерия»: головоломка без мяча — игра в игре. Эскадрон морских коньков под барабан перестраивается из
// фигуры в фигуру (карусель, волна, восьмёрка, звезда), а катер (он здесь вместо ракетки) стреляет. Всё важное происходит в такт: на третью
// долю всадники встают на дыбы, на четвёртую — бросают. От красных копий уворачиваются (их можно и сбить), золотые
// жемчужины отбивают: отбитая пробивает всех на пути. По одному всадники срываются в атаку по дуге.
// Черепахи закрыты и открываются только на четвёртую долю, рыба-ёж надувается и лопается вместе с соседями, без
// барабанщика строй сбивается с шага. Восемь выходов, в каждом — своё: карусель, щиты, шёлковый дракон, парад без единого
// копья, десант на медузах, сети, ночной дозор и генерал в пузыре, который пробивает только жемчуг. Приёмы дракона,
// парада и десанта — в cavalry-acts.js, сети — в cavalry-net.js. Бывает и общий залп: спастись можно только в просвете строя. Кристалл — в
// раковине наверху: она ждёт жемчужину и приоткрывается, когда та на поле.
// Состояние — G.cav; уровень включает всё это через look: 'cavalry'. С какого выхода начать — C.from.
// Рисунок — в cavalry-draw.js, cavalry-acts-draw.js и cavalry-boat.js.
(function (AK) {
  const { U } = AK, { clamp, TAU } = U;
  const BPM = 104;                       // доли в минуту: темп марша (score.js), к нему подстраивается и шаг
  const CD = 0.36, FLYING = 3;           // с между выстрелами; столько выстрелов в полёте сразу — мазать невыгодно
  const SALUTE = 0.12, SALUTES = 6;      // то же на параде: там стреляют вволю
  const WIDE = 8, SMALL = 5;             // px: на столько серп достаёт в стороны; на параде он мельче
  const BOLT = 860, UP = 640;            // px/с: выстрел, отбитая жемчужина
  const PEARL = 235;                     // px/с: жемчужина (копьё — у каждого выхода своё)
  const SAFE = 1.8;                      // с после попадания катер неуязвим
  const BURST = 118;                     // px, кого заденет рыба-ёж
  const DIZZY = 6, OPEN = 8;             // долей: строй без барабана; генерал без пузыря
  const THROUGH = 5;                     // стольких пробивает отбитая жемчужина
  const NEAR = 610;                      // px: ниже никто не бросает — увернуться было бы некогда
  const LULL = 5;                        // долей с начала выхода никто не нападает: идёт надпись
  const RAGE = 3;                        // столько последних всадников нападают без перерыва
  const HASTE = 0.9;                     // настолько быстрее ходит строй, когда почти никого не осталось
  const DROP = 45, LOWEST = 130;         // px: на столько строй опускается с каждой новой фигурой; ниже этого — нет
  const GAP = 108;                       // px: полуширина просвета в залпе всем строем (катер — 73 в каждую сторону)
  const MARK = 3.2;                      // с: сколько светится просвет первого залпа
  const FAN = 178;                       // px: насколько разойдутся у воды соседние копья генерала — между ними проходит катер
  const FANS = [4, 4, 5];                // копий в веере открытого генерала по третям; с жемчужиной — на два меньше
  const AIM = 260;                       // px/с: сильнее меткое копьё вбок не летит
  const LIFT = 1.2;                      // в радиусах ракетки: лук на палубе — удары приходятся на него, а не на борт
  const KIND = {
    l: { name: 'lancer', r: 21, hp: 1, pts: 100 },
    p: { name: 'puffer', r: 23, hp: 1, pts: 150 },
    t: { name: 'turtle', r: 30, hp: 2, pts: 200 },
    d: { name: 'drummer', r: 27, hp: 2, pts: 500 },
    g: { name: 'general', r: 54, hp: 33, pts: 3000 },
  };
  const RED = [1, 0.24, 0.3], GOLD = [1, 0.78, 0.3], CYAN = [0.45, 0.92, 1];
  const C = AK.Cavalry = { KIND, BPM, BOLT, GAP, MARK, SHELL: [612, 116], RED, GOLD, CYAN };
  let api = null;
  C.init = a => { api = a; C.Acts.init(a); };

  // ---------- Фигуры ----------
  // Место всадника: u — его доля в группе (0…1), n — сколько мест, s — сколько долей идёт фигура, q — настройки группы
  const FIG = {
    ring: (u, n, s, q) => { const a = u * TAU + q.dir * s * 0.2; return [360 + 236 * q.k * Math.cos(a), 268 + 122 * q.k * Math.sin(a)]; },
    star: (u, n, s, q) => { const a = u * TAU, r = 1 + 0.26 * Math.cos(5 * a), b = a + q.dir * s * 0.13; return [360 + 218 * q.k * r * Math.cos(b), 272 + 122 * q.k * r * Math.sin(b)]; },
    eight: (u, n, s, q) => { const a = u * TAU + q.dir * s * 0.17; return [360 + 264 * Math.sin(a), 262 + 108 * Math.sin(2 * a)]; },
    wave: (u, n, s, q) => [360 + (u + 0.5 / n - 0.5) * 540 + 54 * Math.sin(q.dir * s * 0.32), q.y + 36 * Math.sin(u * TAU * 1.1 + q.dir * s * 0.5)],
    wedge: (u, n, s, q) => { const m = u * n - (n - 1) / 2; return [360 + m * 58 + 74 * Math.sin(q.dir * s * 0.26), q.y + 78 - Math.abs(m) * 30]; },
    wall: (u, n, s, q) => [360 + (u + 0.5 / n - 0.5) * 500 + 72 * Math.sin(q.dir * s * 0.24), 446 + 12 * Math.sin(u * 7 + s * 0.45)],
    drum: (u, n, s) => [360 + 96 * Math.sin(s * 0.21), 160 + 8 * Math.sin(s * 0.4)],
    lord: (u, n, s) => [360 + 120 * Math.sin(s * 0.19), 250 + 26 * Math.sin(s * 0.27)],
    halo: (u, n, s, q) => { const a = u * TAU + q.dir * s * 0.24, w = 120 * Math.sin(s * 0.19); return [360 + w * 0.7 + 206 * Math.cos(a), 262 + 128 * Math.sin(a)]; },
  };
  const TURN = 16;                       // долей: сколько держится фигура
  const SWING = 10, REST = 0.26, WAVE = 0.03; // разворот всадника: резвость; насколько к нам повёрнут, стоя, рад; с между соседями
  // Выходы. who — кто и в каком порядке, figs — фигуры группы по кругу; volley — бросков за такт (warm — на столько
  // меньше, пока не въехал второй отряд), quick — бросают ещё и на вторую долю, pearls — раз в сколько бросков летит
  // жемчужина, lance — скорость копья, px/с; charge — раз в сколько тактов атака, ride — её резвость, pair — атакуют
  // парой; salvo — раз в сколько тактов залп всем строем, twice — сразу за ним второй, с просветом с другой стороны;
  // more — второй отряд: въезжает, когда от первого осталось FEW. Приёмы (cavalry-acts.js): chain у группы — дракон (flip —
  // зеркально), parade — парад и какую долю звеньев надо освободить ради жизни, jumps — сколько всадников за такт прыгает
  // на медузах, nets — сколько сетей; horses — цвет коньков
  const FEW = 5;
  const ACTS = C.ACTS = [
    {
      title: 'THE CAROUSEL', sub: 'Dodge the red lances. Bounce the gold pearls back',
      volley: 3, warm: 1, pearls: 5, charge: 3, pair: false, salvo: 0, twice: false, quick: false, lance: 370, ride: 1.4,
      groups: [
        { who: 'llllllll', figs: ['ring', 'wave', 'star'], k: 1, dir: 1, y: 330 },
        { who: 'llllll', figs: ['ring', 'wedge', 'ring'], k: 0.5, dir: -1, y: 190 },
      ],
      more: [{ who: 'lllllllll', figs: ['eight', 'star', 'wave'], k: 1, dir: -1, y: 300 }],
    },
    {
      title: 'THE SHIELDS', sub: 'Turtles open on the fourth beat. A puffer bursts and takes the others along',
      volley: 4, pearls: 6, charge: 2, pair: true, salvo: 4, twice: true, quick: true, lance: 480, ride: 1.55,
      groups: [
        { who: 'lllpllllpll', figs: ['eight', 'ring', 'wave'], k: 1, dir: -1, y: 300 },
        { who: 'd', figs: ['drum'], k: 1, dir: 1 },
        { who: 'tttt', figs: ['wall'], k: 1, dir: 1 },
      ],
      more: [{ who: 'llllpllplll', figs: ['wave', 'ring', 'eight'], k: 1, dir: 1, y: 270 }],
    },
    {
      title: 'THE DRAGON', sub: 'Hit it in the middle: it breaks in two',
      volley: 4, warm: 1, pearls: 5, charge: 3, pair: false, salvo: 0, twice: false, quick: true, lance: 470, ride: 1.5, horses: 3,
      groups: [{ who: 'llllllllplllllllll', figs: ['dragon'], chain: true, k: 1, dir: 1 }],
      more: [{ who: 'llllllplllll', figs: ['dragon'], chain: true, k: 1, dir: 1 }, { who: 'lllllpllllll', figs: ['dragon'], chain: true, flip: true, k: 1, dir: 1 }],
    },
    {
      title: 'THE PARADE', sub: 'Fire at will! Free {0} for a life, all of them for two', parade: 0.92,
      volley: 0, pearls: 9, charge: 9, pair: false, salvo: 0, twice: false, quick: false, lance: 390, ride: 1.4,
      groups: [],
    },
    {
      title: 'THE LANDING', sub: 'Do not let them touch the water: they come back in twos', jumps: 3,
      volley: 3, pearls: 5, charge: 3, pair: false, salvo: 0, twice: false, quick: false, lance: 480, ride: 1.55,
      groups: [
        { who: 'lllllllll', figs: ['wave', 'ring', 'eight'], k: 1, dir: 1, y: 236 },
        { who: 'lllll', figs: ['wedge', 'ring'], k: 0.45, dir: -1, y: 150 },
      ],
      more: [{ who: 'llllpllll', figs: ['ring', 'eight', 'wave'], k: 0.9, dir: -1, y: 230 }],
    },
    {
      title: 'THE NETS', sub: 'Riders who hold a net open on the fourth beat. Hit both', nets: 2,
      volley: 4, pearls: 5, charge: 2, pair: false, salvo: 4, twice: true, quick: true, lance: 500, ride: 1.55,
      groups: [
        { who: 'llllllpllll', figs: ['wave', 'eight', 'ring'], k: 1, dir: 1, y: 270 },
        { who: 'llll', figs: ['ring', 'wedge'], k: 0.45, dir: -1, y: 160 },
      ],
      more: [{ who: 'lllllplllll', figs: ['eight', 'ring', 'wave'], k: 1, dir: -1, y: 250 }],
    },
    {
      title: 'THE NIGHT WATCH', sub: 'They light up when the drum beats', night: true,
      volley: 4, pearls: 5, charge: 2, pair: true, salvo: 4, twice: true, quick: true, lance: 515, ride: 1.6,
      groups: [
        { who: 'llllplllll', figs: ['wave', 'eight', 'star'], k: 1, dir: 1, y: 340 },
        { who: 'lllll', figs: ['wedge', 'wave', 'ring'], k: 0.48, dir: -1, y: 216 },
        { who: 'd', figs: ['drum'], k: 1, dir: -1 },
        { who: 'tt', figs: ['wall'], k: 1, dir: -1 },
      ],
      more: [{ who: 'llllplllll', figs: ['star', 'ring', 'eight'], k: 0.9, dir: 1, y: 290 }, { who: 'lllll', figs: ['ring', 'wedge', 'wave'], k: 0.45, dir: -1, y: 200 }, { who: 'tt', figs: ['wall'], k: 1, dir: 1 }],
    },
    {
      title: 'THE GENERAL', sub: 'Only a pearl can burst the bubble. Then shoot!',
      volley: 2, pearls: 3, charge: 2, pair: false, salvo: 4, twice: true, quick: true, lance: 495, ride: 1.55,
      groups: [
        { who: 'g', figs: ['lord'], k: 1, dir: 1 },
        { who: 'llllll', figs: ['halo'], k: 1, dir: 1 },
      ],
    },
  ];
  const STAGES = 3;                      // после каждой трети боя генерал закрывается снова: сперва пузырём, во второй — сетью, в третьей — пузырём, и прыгает десант
  C.from = 0;                            // с какого выхода начать: с первого или с того, где проиграл
  C.deep = 0;                            // какие трети боя с генералом уже позади: проиграл ему — продолжишь с той же трети

  // ---------- Начало ----------
  C.start = G => {
    if (C.from !== ACTS.length - 1) C.deep = 0;
    G.cav = {
      n: G.demo ? -1 : C.from - 1, act: null, units: [], bolts: [], foes: [], freed: [], groups: [], beat: 0, bar: 0, bars: 0, gap: null, gapAt: 0, mark: null, most: 0, rate: 1, rest: 2.5, phase: 'rest', cool: 0, safe: 0,
      thrown: 0, dizzy: 0, salvo: 0, seenSalvo: false, night: 0, hum: 0, recoil: 0, kills: 0, shots: 0, hits: 0, glow: 0, over: null,
      shell: { x: C.SHELL[0], y: C.SHELL[1], open: 0, got: false, ring: 0, pop: 0 }, rng: U.rng(U.seedFrom(G.seed, 'cavalry')),
      nets: [], torn: [], netRest: 0, extra: 0, landed: false, parade: null, slipped: false, netted: false, flung: false,
    };
    if (C.from && G.focus && !G.demo) G.focus.clean = false; // звезда за игру без потерь — только с самого начала
    G.balls = [];
    G.state = 'play';
  };
  const unit = (c, kind, g, i, n) => {
    const k = KIND[kind], side = (i + (g.dir > 0 ? 1 : 0)) % 2 ? 1 : -1;
    return { kind, r: k.r, hp: k.hp, max: k.hp, g, i, n, x: 360 + side * 440, y: 150 + 34 * (i % 6), vx: 0, vy: 0, dir: -side, turnIn: 0, yaw: side > 0 ? Math.PI : 0, yt: side > 0 ? Math.PI : 0, yv: 0, lean: 0, rear: 0, open: 0, flash: 0, swell: 0,
      wait: 0.3 * i, ride: null, arm: 0, ph: c.rng() * TAU, alive: true };
  };
  function join(c, spec) {
    const g = { ...spec, s: 0, from: null, at: 0, low: 0 };
    c.groups.push(g);
    const units = [...spec.who].map((kind, i) => unit(c, kind, g, i, spec.who.length));
    c.units.push(...units); C.Acts.join(g, units);
    return g;
  }
  C.recruit = (c, g, i) => { const u = unit(c, 'l', g, i, g.who.length); c.units.push(u); return u; }; // новый всадник на место i
  function begin(G, c) {
    c.act = ACTS[++c.n];
    c.groups = []; c.units = []; c.thrown = 0; c.dizzy = 0; c.salvo = 0; c.lull = LULL; c.more = c.act.more || null; c.phase = 'fight';
    for (const g of c.act.parade ? C.Acts.FILES : c.act.groups) join(c, g);
    c.most = c.units.length; C.Acts.begin(G, c);
    if (!G.demo) AK.UI.wave?.(c.n);
    const lord = c.units.find(u => u.kind === 'g');
    if (lord) { lord.bubble = 1; lord.stage = G.demo ? 0 : C.deep; lord.hp = Math.round(lord.max * (1 - lord.stage / STAGES)); lord.bare = 0; }
    if (!G.demo) AK.UI.banner(AK.T(c.act.title), AK.T(c.act.sub, c.parade?.need), 3.2);
    AK.A.scene('cavalry', { stage: 1 + (c.n >> 1) }); // оркестр полнее с каждой парой выходов
    api.sfx('horn', c.n);
  }
  // Сколько ещё противников: всадники этого выхода и следующие выходы
  C.left = G => { const c = G.cav; return c.phase === 'done' ? 0 : c.units.length + (c.more ? c.more.reduce((n, g) => n + g.who.length, 0) : 0) + (c.phase === 'fight' ? ACTS.length - 1 - c.n : ACTS.length - c.n - 1) + (c.phase === 'rest' ? 1 : 0); };
  C.stage = G => Math.min(Math.max(G.cav.n, 0) + 1, ACTS.length) + '/' + ACTS.length;

  // ---------- Барабан ----------
  // Доли идут по музыке: пока марш звучит, шаг плавно подстраивается под его такт, без музыки — сам, и тогда барабан
  // слышно отдельно
  function drum(G, c, dt) {
    const A = AK.A, clk = A.ready && A.playing && A.musicOn ? AK.Music?.clock(A.now()) : null;
    let rate = 1;
    if (clk && clk.piece === 'cavalry' && G.pace > 0.98) { const d = ((clk.pos - c.beat) % 4 + 6) % 4 - 2; rate = 1 + clamp(d * 0.5, -0.14, 0.14); }
    const was = Math.floor(c.beat);
    c.beat += dt * BPM / 60 * rate;
    c.hum = !clk;
    return Math.floor(c.beat) > was;
  }
  const shut = (c, lord) => lord.bubble > 0 || c.nets.some(C.Acts.tight); // генерал закрыт пузырём или сетью
  C.phase = c => c.beat - Math.floor(c.beat);
  C.count = c => Math.floor(c.beat) % 4;

  const fit = u => u.alive && !u.ride && !u.wait && !u.net && u.y > 90 && u.y < NEAR;
  function onBeat(G, c) {
    const k = C.count(c), fight = c.phase === 'fight';
    c.glow = 1;
    if (c.hum) api.sfx('drum', k);
    if (k === 0) c.bar++;
    if (!fight || c.act.parade) return;
    if (c.dizzy > 0) { if (--c.dizzy === 0) api.sfx('horn', 1); return; }
    if (c.lull > 0) { c.lull--; return; }
    const riders = c.units.filter(u => u.kind === 'l' && fit(u)), lord = c.units.find(u => u.kind === 'g');
    if (k === 0) { const every = c.act.salvo, n = every && riders.length > FEW ? ++c.bars % every : -1; c.salvo = n === 0 ? 1 : n === 1 && c.act.twice && c.salvo === 1 ? 2 : 0; }
    // встают на дыбы: кто бросит. Первый метит точно в катер, второй — туда, куда катер едет, остальные — куда придётся
    const rear = n => {
      n = Math.min(riders.length, n);
      const heads = riders.filter(C.Acts.headOf); // у дракона бросают прежде всего головы
      for (let i = 0; i < n; i++) { const u = heads.find(q => !q.arm) || c.rng.pick(riders.filter(q => !q.arm)); if (u) { u.arm = ++c.thrown % c.act.pearls === 0 && lord?.stage !== 1 ? 2 : 1; u.sharp = i < 2 ? i + 1 : 0; } }
      if (n || lord?.arm) api.sfx('rear');
    };
    const throwAll = () => { for (const u of c.units) if (u.arm && fit(u)) loose(G, c, u); else u.arm = 0; c.gap = null; };
    if (c.salvo) { if (k === 1) salvo(G, c, riders); else if (k === 3) throwAll(); } // залп видно на долю раньше: до просвета надо доехать
    // генерал открытый бьёт копьями, закрытый бросает жемчужину, а из-под сети — через такт
    else if (k === 2) { if (lord && !lord.wait) lord.arm = !shut(c, lord) ? 1 : lord.stage !== 1 || c.bar % 2 ? 2 : 0; rear(c.act.volley + (riders.length > 9 ? 1 : 0) - (c.more && c.act.warm || 0)); }
    else if (k === 3) throwAll();
    else if (k === 0) {
      const last = c.units.length <= RAGE && !lord && !c.more, every = last || lord?.stage > 1 ? 1 : c.act.charge;
      const jumps = lord ? Number(lord.stage > 1) : c.act.jumps || 0;
      for (let i = 0; i < jumps; i++) { const u = c.rng.pick(riders.filter(q => !q.drop && !q.arm)); if (u) C.Acts.jump(c, u); }
      if (c.bar % every === 0) {
        const u = c.rng.pick(riders.filter(q => !q.drop)); if (u) charge(G, c, u);
        const w = (c.act.pair || last && c.bar % 2) && riders.filter(q => !q.ride && !q.drop); if (w && w.length) charge(G, c, c.rng.pick(w), 190);
      } else if (c.act.quick) rear(c.act.volley - 1);
    } else if (c.act.quick || lord?.arm) throwAll();
    if (k === 0 && !c.salvo && lord?.bare > 1) { lord.arm = 4; api.sfx('rear'); } // а генерал без пузыря бьёт и на вторую долю
    if (lord && lord.bare > 0 && --lord.bare === 0 && lord.stage !== 1) raise(c, lord); // во второй трети вместо пузыря — новая сеть
  }

  // Залп: бросают все, кроме тех, кто над просветом — туда и надо успеть. Просвет не там, где катер, но и не дальше
  // чем в полполя от него
  function salvo(G, c, riders) {
    const p = G.paddle, side = i => c.salvo === 2 ? -Math.sign(c.gapAt - 360) || 1 : p.x < 250 ? 1 : p.x > 470 ? -1 : i % 2 ? 1 : -1;
    const over = (u, x) => Math.abs(u.x + u.vx * 1.1 - x) < GAP;
    let x = 0, least = Infinity;
    for (let i = 0; i < 8; i++) { // из восьми мест — то, над которым всадников меньше: залп гуще
      const at = clamp(p.x + side(i) * c.rng.range(170, 290), G.L + GAP, G.R - GAP), n = riders.filter(u => over(u, at)).length;
      if (n < least) { least = n; x = at; }
    }
    c.gap = c.gapAt = x; // в первый раз просвет ещё и светится на воде (mark)
    for (const u of riders) if (!over(u, x)) u.arm = 3;
    if (!c.seenSalvo && !G.demo) { c.seenSalvo = true; c.mark = { x, t: 0 }; AK.UI.banner(AK.T('FULL SALVO'), AK.T('Hide where nobody rears up'), 2); }
    api.sfx('horn', 1);
  }
  // Бросок: меткие копья летят туда, где катер сейчас и где вот-вот будет, остальные падают почти отвесно, жемчужина — медленно и прямо.
  // В залпе (arm 3) — строго отвесно и мимо просвета
  function loose(G, c, u) {
    const p = G.paddle, kind = u.arm === 2 ? 'pearl' : 'lance', v = kind === 'pearl' ? PEARL : c.act.lance;
    const shot = (x, y, vx, vy, k, from) => c.foes.push({ kind: k, from, x, y, vx, vy, t: 0, r: k === 'pearl' ? 12 : 8, up: false, through: 0, seen: new Set() });
    const all = u.arm === 3, jab = u.arm === 4;
    u.arm = 0; u.rear = 1;
    if (u.kind === 'g') { // генерал: жемчужина посередине, копья веером по бокам; с каждой третью — шире и быстрее
      if (jab) { // короткий выпад: три копья подряд, все — в катер
        for (let i = 0; i < 3; i++) { const y = u.y + 40 - 46 * i; shot(u.x, y, clamp((p.x - u.x) / ((p.y - y) / v), -AIM, AIM), v, 'lance', 'jab'); }
        api.sfx('lance', false, api.pan(u.x)); return;
      }
      const pearl = kind === 'pearl', n = FANS[u.stage] - (pearl ? 2 : 0), w = c.act.lance * (1 + 0.06 * u.stage);
      for (let i = 0; i < n; i++) { const d = pearl ? (i % 2 ? 1 : -1) * (1 + (i >> 1)) : i - (n - 1) / 2; shot(u.x + d * 26, u.y + 46, d * FAN * w / (p.y - u.y - 46), w * (1 - 0.05 * Math.abs(d)), 'lance', 'fan'); }
      if (pearl) shot(u.x, u.y + 46, 0, PEARL, 'pearl');
    } else {
      const x = u.x + Math.cos(u.yaw) * 8, y = u.y + 18, dx = clamp(p.x + (u.sharp > 1 ? 0.55 * p.vx : 0), 74, 646) - x;
      if (all) { if (Math.abs(x - c.gap) > GAP - 12) shot(x, y, 0, v, 'lance', 'salvo'); } // успел заехать в просвет — не бросает
      else shot(x, y, u.sharp && kind === 'lance' ? clamp(dx / ((p.y - y) / v), -AIM, AIM) : clamp(dx * 0.22, -70, 70) * (kind === 'pearl' ? 0.6 : 1), v, kind, u.sharp ? 'sharp' : 'rank');
    }
    api.sfx('lance', kind === 'pearl', api.pan(u.x));
  }

  // Атака: всадник уходит вбок, проносится над водой там, где был катер, и с другой стороны возвращается в строй.
  // Второй в паре целит на off px ближе к стене: уходить — к середине
  function charge(G, c, u, off = 0) {
    const p = G.paddle, side = u.x < p.x ? -1 : 1, x = clamp(p.x + c.rng.range(-40, 40) + (p.x > 360 ? off : -off), 90, 630), low = p.y - 12;
    u.arm = 0;
    u.ride = { t: -1, way: [[u.x, u.y], [clamp(u.x + side * 110, 50, 670), Math.max(u.y - 24, 110)], [clamp(x + side * 190, 44, 676), 560], [clamp(x + side * 84, 40, 680), 806], [x, low],
      [clamp(x - side * 120, 40, 680), 800], [clamp(x - side * 230, 36, 684), 590], [clamp(x - side * 210, 40, 680), 380], null] };
    api.sfx('neigh', api.pan(u.x));
  }
  const spline = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  C.along = (way, t, home) => { // t — в отрезках пути
    const at = i => { const q = way[clamp(i, 0, way.length - 1)]; return q || home; }, i = Math.min(Math.floor(t), way.length - 2), f = Math.min(t - i, 1);
    return [0, 1].map(d => spline(at(i - 1)[d], at(i)[d], at(i + 1)[d], at(i + 2)[d], f));
  };

  // ---------- Строй ----------
  function place(g, u) {
    const f = i => { const q = FIG[g.figs[i % g.figs.length]](u.i / u.n, u.n, g.s, g); q[1] += g.low; return q; }, now = f(g.at);
    const k = g.from == null ? 1 : U.smooth(clamp((g.s - g.since) / 3 - (u.i / u.n) * 0.35, 0, 1));
    if (k >= 1) return now;
    const old = f(g.from);
    return [old[0] + (now[0] - old[0]) * k, old[1] + (now[1] - old[1]) * k];
  }
  function march(G, c, dt) {
    const step = dt * BPM / 60, slow = c.dizzy > 0 ? 0.25 : 1;
    const haste = 1 + HASTE * (1 - clamp(c.units.length / (c.most || 1), 0, 1));
    for (const g of c.groups) {
      g.s += step * slow * (c.parade ? 1 : haste);
      if (g.chains) C.Acts.creep(g, step * slow * haste);
      if (g.figs.length > 1) g.low += (Math.min(LOWEST, DROP * g.at) - g.low) * (1 - Math.exp(-dt * 1.2)); // подступает к воде
      const at = Math.floor(g.s / TURN);
      if (at !== g.at && g.figs.length > 1) { g.from = g.at; g.at = at; g.since = g.s; }
    }
    C.Acts.nets(G, c, dt, step);
    const beat = C.phase(c), count = C.count(c);
    for (const u of c.units.slice()) {
      if (!u.alive) continue;
      u.flash = Math.max(0, u.flash - dt * 8);
      u.rear += ((u.arm ? 1 : 0) - u.rear) * (1 - Math.exp(-dt * (u.arm ? 9 : 5)));
      if (u.kind === 't') { const want = c.dizzy > 0 || count === 3 || (count === 2 && beat > 0.7); u.open += ((want ? 1 : 0) - u.open) * (1 - Math.exp(-dt * 16)); }
      const own = C.Acts.goal(G, c, u, dt); // свой путь: дракон, парад, медуза, сеть
      if (own?.out) { u.alive = false; if (c.parade) c.parade.lost++; continue; }
      if (own) { u.wait = own.hid ? 1 : 0; if (own.hid) { u.x = own.x; u.y = own.y; u.vx = u.vy = 0; continue; } }
      else if (u.wait > 0) { u.wait = Math.max(0, u.wait - step); if (u.wait > 0) continue; }
      let [tx, ty] = own ? [own.x, own.y] : place(u.g, u), k = own?.k || 34, d = own?.d || 11;
      if (u.ride) {
        u.ride.t += step * (u.ride.t < 0 ? 1 : c.act.ride);
        if (u.ride.t >= u.ride.way.length - 1) u.ride = null;
        else if (u.ride.t >= 0) { [tx, ty] = C.along(u.ride.way, u.ride.t, [tx, ty]); k = 420; d = 40; }
        else { tx = u.x + 3 * Math.sin(c.beat * 40); ty = u.y; }
      }
      if (c.dizzy > 0 && !u.ride) { tx += 16 * Math.sin(c.beat * 2.6 + u.ph); ty += 12 * Math.cos(c.beat * 2.1 + u.ph); }
      u.vx += (k * (tx - u.x) - d * u.vx) * dt; u.vy += (k * (ty - u.y) - d * u.vy) * dt;
      u.x += u.vx * dt; u.y += u.vy * dt;
      // разворот — через анфас, по строю волной; стоя смотрит чуть к нам, а замахиваясь — ещё сильнее; без барабана вертится
      const want = Math.abs(u.vx) > 26 ? Math.sign(u.vx) : u.dir;
      if (want === u.dir) u.turnIn = WAVE * (u.i % 6); else if ((u.turnIn -= dt) <= 0) u.dir = want;
      const q = REST + 0.5 * u.rear, lost = c.dizzy > 0 && !u.ride;
      U.swing(u, lost ? Math.PI / 2 + 1.3 * Math.sin(c.beat * 1.7 + u.ph) : u.dir > 0 ? q : Math.PI - q, SWING, dt);
      u.lean += (clamp(u.vy / 700, -0.5, 0.75) - u.lean) * (1 - Math.exp(-dt * 8));
      if (u.swell > 0 && (u.swell += dt * 1.9) >= 1.6) burst(G, c, u);
    }
    c.units = c.units.filter(u => u.alive);
  }

  // ---------- Попадания ----------
  function free(G, c, u, by) {
    u.alive = false; c.kills++;
    C.Acts.freed(G, c, u);
    const pts = KIND[u.kind].pts * (u.ride || u.drop ? 2 : 1) * (by === 'pearl' ? 2 : 1);
    if (!G.demo) G.score += pts;
    api.popup(u.x, pts, 0, by === 'pearl' ? GOLD : CYAN, u.y - 52);
    c.freed.push({ kind: u.kind, x: u.x, y: u.y, vx: clamp(u.vx * 0.3, -60, 60), t: 0, ph: u.ph, yaw: u.yaw, yt: u.yt, r: u.r, coat: u.g.coat });
    api.sparks(u.x, u.y, 12, by === 'pearl' ? GOLD : CYAN, 260);
    api.puff(u.x, u.y, [0.6, 0.95, 1], u.r * 1.9, 0.3);
    api.sfx('freed', c.kills, api.pan(u.x));
    if (u.kind === 'd') {
      c.dizzy = DIZZY; c.foes = c.foes.filter(f => f.up);
      for (const q of c.units) q.arm = 0;
      api.wave(u.x, u.y, 260, true); api.shake(5);
      api.sfx('hush');
      if (!G.demo) AK.UI.banner(AK.T('THE DRUM IS SILENT'), AK.T('The ranks lose their step'), 1.8);
    }
    if (u.kind === 'g') { // всё кончено: свита сдаётся
      c.foes = [];
      for (const q of c.units) if (q !== u && q.alive) free(G, c, q, 'pearl');
      api.boom(u.x, u.y, 1.7, 'heart', GOLD); api.wave(u.x, u.y, 420, true); api.shake(14); api.finale();
    }
  }
  function burst(G, c, u) {
    u.swell = 0; free(G, c, u, 'burst');
    api.boom(u.x, u.y, 0.85, 'boss', [1, 0.6, 0.15]); api.wave(u.x, u.y, BURST * 1.3); api.shake(4);
    for (const q of c.units.slice()) if (q.alive && q !== u && Math.hypot(q.x - u.x, q.y - u.y) < BURST + q.r * 0.5) harm(G, c, q, q.kind === 'g' ? 3 : 9, 'burst');
    api.sfx('burst', api.pan(u.x));
  }
  function raise(c, u) { u.bubble = 1; u.bare = 0; u.pop = 0; api.sfx('bubble', api.pan(u.x)); }
  // Удар по u: сила dmg, by — 'bolt', 'pearl' или 'burst'. true — удар достиг цели
  function harm(G, c, u, dmg, by) {
    if (u.kind === 'g' && u.bubble > 0) {
      u.ring = 1;
      if (by !== 'pearl') { api.sfx('clang', api.pan(u.x)); return false; }
      u.bubble = 0; u.pop = 1; u.bare = OPEN; u.arm = 0;
      api.wave(u.x, u.y, 230, true); api.sparks(u.x, u.y, 30, CYAN, 420); api.shake(8); api.sfx('unbubble', api.pan(u.x));
      if (!G.demo && u.stage === 0) AK.UI.banner(AK.T('THE BUBBLE IS BROKEN'), AK.T('Shoot!'), 1.4);
      dmg = 2;
    } else if (u.kind === 't' && by === 'bolt' && u.open < 0.45) { u.flash = 0.6; u.ring = 1; api.sfx('clang', api.pan(u.x)); return false; }
    if (u.kind === 'p') { if (by === 'burst') u.swell = Math.max(u.swell, 1.35); else if (!u.swell) { u.swell = by === 'pearl' ? 1.4 : 0.01; api.sfx('swell', api.pan(u.x)); } u.flash = 1; return true; }
    u.hp -= dmg; u.flash = 1;
    if (u.hp <= 0) { free(G, c, u, by); return true; }
    api.sfx('sting', api.pan(u.x));
    if (u.kind === 'g') { // треть позади: новый пузырь и подмога
      const s = Math.floor((1 - u.hp / u.max) * STAGES);
      if (s > u.stage) {
        u.stage = s; raise(c, u); if (!G.demo) C.deep = s;
        const g = c.groups[1], has = c.units.filter(q => q.g === g).length;
        if (has < 7) { join(c, { who: 'lllll' + (s > 1 ? 'pl' : ''), figs: ['wedge', 'wave'], k: 1, dir: s % 2 ? -1 : 1, y: 348 }); join(c, { who: 'tt', figs: ['wall'], k: 1, dir: 1 }); }
        api.sfx('horn', 2);
      }
    }
    return true;
  }

  // ---------- Выстрелы ----------
  function shoot(G, c, dt) {
    const p = G.paddle, inp = G.input;
    const gala = !!c.parade;
    c.cool -= dt; c.recoil = Math.max(0, c.recoil - dt * (gala ? 10 : 4.4));
    if (!(inp.fire || inp.held) || c.cool > 0 || c.bolts.length >= (gala ? SALUTES : FLYING) || c.phase === 'done' || G.state !== 'play') return;
    c.cool = gala ? SALUTE : CD; c.recoil = 1; c.shots++;
    if (G.focus) G.focus.strokes++;
    c.bolts.push({ x: p.x, y: p.y - p.r - 22, vx: clamp(p.vx * 0.06, -46, 46), t: 0, r: gala ? SMALL : WIDE });
    if (!gala && AK.Water.on) AK.Water.push(p.x, AK.Water.shoreAt(p.x), 0.5, 46); // отдача: ладья приседает на волне
    api.sfx('shot', gala, api.pan(p.x));
  }
  function bolts(G, c, dt) {
    const s = c.shell;
    for (const b of c.bolts) for (let i = 0; i < 2 && !b.dead; i++) {
      b.t += dt / 2; b.y -= BOLT * dt / 2; b.x += b.vx * dt / 2;
      if (b.y < G.T + 4) { b.dead = true; api.sparks(b.x, G.T + 4, 4, CYAN, 150); break; }
      for (const f of c.foes) if (!f.up && !f.dead && f.kind === 'lance' && Math.hypot(f.x - b.x, f.y - b.y) < 10 + b.r) { f.dead = b.dead = true; api.sparks(f.x, f.y, 9, RED, 230); api.sfx('clang', api.pan(f.x)); break; }
      if (!b.dead && C.Acts.caught(G, c, b)) { b.dead = true; api.sparks(b.x, b.y, 5, CYAN, 170); }
      if (b.dead) break;
      if (!s.got && Math.hypot(s.x - b.x, s.y - b.y) < 32) {
        b.dead = true; s.ring = 1; api.sfx('clang', api.pan(s.x)); // выстрелом не открыть
        break;
      }
      for (const u of c.units) if (u.alive && !u.wait && (Math.hypot(u.x - b.x, u.y - b.y) < u.r * (u.bubble > 0 ? 1.45 : 1 + 0.5 * Math.min(1, u.swell)) + b.r || u.drop && Math.hypot(u.x - b.x, u.y - C.Acts.DOME - b.y) < 32)) {
        b.dead = true;
        if (harm(G, c, u, 1, 'bolt')) c.hits++; else api.sparks(b.x, b.y, 6, CYAN, 260);
        break;
      }
    }
    c.bolts = c.bolts.filter(b => !b.dead);
  }
  function take(G, c) {
    const s = c.shell;
    s.got = true; s.pop = 1;
    if (!G.demo) { G.score += 500; AK.UI.banner(AK.T('★ CRYSTAL'), AK.T('Finish the level to keep the star'), 1.8); }
    api.sparks(s.x, s.y, 26, [0.5, 1, 0.8], 380); api.wave(s.x, s.y, 150, true);
    AK.A.chime?.(api.pan(s.x));
  }

  // ---------- Копья и жемчуг ----------
  function foes(G, c, dt) {
    const p = G.paddle, W = AK.Water, lord = c.units.find(u => u.kind === 'g');
    for (const f of c.foes) {
      f.t += dt;
      if (f.up && lord && shut(c, lord)) { // к закрытому генералу отбитую жемчужину чуть тянет
        const a = Math.atan2(f.vy, f.vx), d = Math.atan2(Math.sin(Math.atan2(lord.y - f.y, lord.x - f.x) - a), Math.cos(Math.atan2(lord.y - f.y, lord.x - f.x) - a));
        const b = a + clamp(d, -0.9 * dt, 0.9 * dt); f.vx = UP * Math.cos(b); f.vy = UP * Math.sin(b);
      }
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.kind === 'lance' && (f.x < G.L + f.r || f.x > G.R - f.r)) { f.dead = true; api.sparks(f.x, f.y, 6, RED, 170); continue; } // копьё о стену ломается
      if (f.x < G.L + f.r) { f.x = G.L + f.r; f.vx = Math.abs(f.vx); } else if (f.x > G.R - f.r) { f.x = G.R - f.r; f.vx = -Math.abs(f.vx); }
      if (f.up) {
        if (f.y < G.T) { f.dead = true; api.sparks(f.x, G.T + 4, 8, GOLD, 220); continue; }
        C.Acts.rip(c, f); // сеть рвётся насквозь
        const s = c.shell;
        if (!s.got && Math.hypot(s.x - f.x, s.y - f.y) < 44) { take(G, c); f.dead = true; continue; }
        for (const u of c.units) if (u.alive && !u.wait && !f.seen.has(u) && Math.hypot(u.x - f.x, u.y - f.y) < u.r * (u.bubble > 0 ? 1.45 : 1) + f.r) {
          f.seen.add(u); c.hits++;
          harm(G, c, u, u.kind === 'g' ? 3 : 9, 'pearl');
          if (u.kind === 'g' || ++f.through >= THROUGH) { f.dead = true; api.sparks(f.x, f.y, 14, GOLD, 300); break; }
        }
        continue;
      }
      if (AK.P.circleVsCapsule(f.x, f.y, f.r, p.x, p.y - LIFT * p.r, p.hw, p.r)) {
        if (f.kind === 'pearl') {
          const a = clamp((f.x - p.x) / (p.hw + p.r), -1, 1) * 0.95;
          f.up = true; f.vx = UP * Math.sin(a); f.vy = -UP * Math.cos(a); f.y = p.y - LIFT * p.r - p.r - f.r - 1; p.flash = 1;
          api.sparks(f.x, f.y, 12, GOLD, 260); api.sfx('pearl', api.pan(f.x));
        } else { f.dead = true; c.by = f.from; if (hurt(G, c, 'lance')) return; }
        continue;
      }
      if (f.y > (W.on ? W.shoreAt(f.x) + 6 : G.H - 20)) {
        f.dead = true;
        if (W.on) { W.splash(f.x, W.shoreAt(f.x), 0.35, 9); W.push(f.x, W.shoreAt(f.x), 0.4, 12); }
      }
    }
    c.foes = c.foes.filter(f => !f.dead);
    for (const u of c.units) if (u.alive && (u.ride || u.drop) && AK.P.circleVsCapsule(u.x, u.y, u.r * 0.8, p.x, p.y, p.hw, p.r)) {
      if (c.safe > 0) continue;
      free(G, c, u, 'bolt'); c.by = 'rider';
      if (hurt(G, c, 'rider')) return;
    }
    c.units = c.units.filter(u => u.alive);
  }
  // Ракетку задело: минус жизнь, и волна сметает всё, что падало. true — жизней больше нет
  function hurt(G, c, by) {
    if (c.safe > 0 || c.phase === 'done') return false;
    c.safe = SAFE;
    for (const f of c.foes) if (!f.up) { f.dead = true; api.sparks(f.x, f.y, 5, f.kind === 'pearl' ? GOLD : RED, 180); }
    api.hit(by);
    return G.state === 'over';
  }

  // ---------- Шаг ----------
  C.step = (G, dt) => {
    const c = G.cav;
    c.safe = Math.max(0, c.safe - dt); c.glow *= Math.exp(-dt * 4.2);
    const night = c.act?.night && c.phase === 'fight' ? 1 : 0;
    c.night += (night - c.night) * (1 - Math.exp(-dt * 1.6));
    if (c.mark && (c.mark.t += dt) > MARK) c.mark = null;
    const s = c.shell, want = s.got || c.foes.some(f => f.up) ? 1 : c.foes.some(f => f.kind === 'pearl') ? 0.55 : 0;
    if (drum(G, c, dt)) onBeat(G, c);
    s.open += (want - s.open) * (1 - Math.exp(-dt * 9)); s.pop = Math.max(0, s.pop - dt * 1.6); s.ring = Math.max(0, s.ring - dt * 4);
    if (c.phase === 'rest' && (c.rest -= dt * BPM / 60) <= 0) begin(G, c);
    if (c.phase === 'fight' && c.more && c.units.filter(u => u.kind !== 't').length <= FEW) { for (const g of c.more) join(c, g); c.more = null; c.most = c.units.length; api.sfx('horn', c.n + 1); }
    march(G, c, dt); C.Acts.step(c, dt);
    shoot(G, c, dt);
    bolts(G, c, dt);
    foes(G, c, dt);
    for (const u of c.units) { if (u.ring > 0) u.ring = Math.max(0, u.ring - dt * 3); if (u.pop > 0) u.pop = Math.max(0, u.pop - dt * 1.4); }
    for (const q of c.freed) { q.t += dt; q.x += (q.vx + 14 * Math.sin(q.t * 3 + q.ph)) * dt; q.y -= (26 + 120 * q.t) * dt; }
    c.freed = c.freed.filter(q => q.t < 1.5 && q.y > -40);
    if (G.state !== 'over' && c.phase === 'fight' && !c.units.length && !c.more) {
      C.Acts.end(G, c);
      if (c.n === ACTS.length - 1) { c.phase = 'done'; if (!G.demo) C.deep = 0; } else { c.phase = 'rest'; c.rest = 3.5; }
    }
  };
})(window.AK);
