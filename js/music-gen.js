'use strict';
// Музыкальная теория и генераторы материала: лады, аккорды в римской записи (с заимствованными и побочными
// доминантами), проверенные гармонические последовательности, голосоведение, биты и сбивки, линии баса,
// рисунки аккомпанемента и арпеджио, сочинение темы.
// Высота в мелодии и гармонии — ступень (deg): номер в семиступенной гамме аккорда от тоники, 7 ступеней на
// октаву. Гамма аккорда — лад песни, в котором альтерированные звуки аккорда заменили свои ступени: над
// мажорной доминантой минор становится гармоническим, над IV — дорийским. В MIDI ступени переводятся
// при проигрывании.
(function (AK) {
  const MG = {};

  MG.MODES = {
    aeolian: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
    harmonic: [0, 2, 3, 5, 7, 8, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
    ionian: [0, 2, 4, 5, 7, 9, 11],
  };
  MG.MINOR = { aeolian: 1, dorian: 1, phrygian: 1, harmonic: 1 };
  const MAJOR = MG.MODES.ionian;
  const mod7 = d => ((d % 7) + 7) % 7;
  const mod12 = p => ((p % 12) + 12) % 12;
  const clampi = (x, a, b) => (x < a ? a : x > b ? b : x);

  // ---------- Аккорды ----------
  // Римская запись: ступень от тоники (I…VII, строчная — минорное трезвучие), перед ней b или # — альтерация
  // относительно мажора (bVI в ля — фа), после — вид: 7, M7, 9, M9, add9, 6, sus2, sus4, 7sus4, o, h7 (m7b5), o7, +, 5.
  // Звук аккорда — [на сколько ступеней выше основного тона, полутонов]
  const NUM = { i: 0, ii: 1, iii: 2, iv: 3, v: 4, vi: 5, vii: 6 };
  const TRI = { maj: [[0, 0], [2, 4], [4, 7]], min: [[0, 0], [2, 3], [4, 7]] };
  const SUF = {
    '': q => TRI[q], 7: q => TRI[q].concat([[6, 10]]), M7: q => TRI[q].concat([[6, 11]]),
    9: q => TRI[q].concat([[6, 10], [8, 14]]), M9: q => TRI[q].concat([[6, 11], [8, 14]]),
    add9: q => TRI[q].concat([[8, 14]]), 6: q => TRI[q].concat([[5, 9]]),
    sus2: () => [[0, 0], [1, 2], [4, 7]], sus4: () => [[0, 0], [3, 5], [4, 7]], '7sus4': () => [[0, 0], [3, 5], [4, 7], [6, 10]],
    o: () => [[0, 0], [2, 3], [4, 6]], h7: () => [[0, 0], [2, 3], [4, 6], [6, 10]], o7: () => [[0, 0], [2, 3], [4, 6], [6, 9]],
    '+': () => [[0, 0], [2, 4], [4, 8]], 5: () => [[0, 0], [4, 7]],
  };
  const SUF_NAME = { M7: 'maj7', M9: 'maj9', o: 'dim', h7: 'm7b5', o7: 'dim7', '+': 'aug' };
  const cache = new Map();

  function build(L, root, tones, mode, minor, suf) {
    // гармонический минор — натуральный, в котором седьмую ступень повышает мажорная доминанта
    const scale = MG.MODES[mode === 'harmonic' ? 'aeolian' : mode].slice();
    for (const [lo, semi] of tones) scale[(L + lo) % 7] = mod12(root + semi);
    for (let i = 1; i < 7; i++) if (scale[i] <= scale[i - 1]) scale[i] = Math.min(11, scale[i - 1] + 1); // не бывает у наших аккордов
    return {
      L, root, minor, suf, mode, scale,
      tones: tones.map(([lo, semi]) => ({ l: (L + lo) % 7, semi })),
      iv: tones.map(t => t[1]).sort((a, b) => a - b),
    };
  }
  MG.chord = (sym, mode = 'aeolian') => {
    const id = mode + ' ' + sym;
    let c = cache.get(id);
    if (c) return c;
    const m = /^([b#]?)([iv]+|[IV]+)(.*)$/.exec(sym);
    if (!m || !(m[2].toLowerCase() in NUM) || !SUF[m[3]]) throw new Error('chord: ' + sym);
    const L = NUM[m[2].toLowerCase()], minor = m[2] === m[2].toLowerCase();
    const root = mod12(MAJOR[L] + (m[1] === 'b' ? -1 : m[1] === '#' ? 1 : 0));
    c = build(L, root, SUF[m[3]](minor ? 'min' : 'maj'), mode, minor, m[3]);
    c.sym = sym;
    cache.set(id, c);
    return c;
  };
  // Трезвучие в окраске стиля: септима, нона, add9, sus — если в гамме аккорда они звучат чисто
  MG.color = (ch, ext) => {
    if (ch.suf !== '' || !ext || ext === 'triad') return ch;
    const at = lo => mod12(ch.scale[(ch.L + lo) % 7] - ch.root);
    const tones = TRI[ch.minor ? 'min' : 'maj'].slice();
    let suf = '';
    const seven = () => { const s = at(6); if (s === 10 || s === 11) { tones.push([6, s]); suf = s === 11 ? 'M7' : '7'; return true; } return false; };
    switch (ext) {
      case 'seven': seven(); break;
      case 'nine': if (seven() && at(1) === 2) { tones.push([8, 14]); suf = suf === 'M7' ? 'M9' : '9'; } break;
      case 'add9': if (at(1) === 2) { tones.push([8, 14]); suf = 'add9'; } break;
      case 'six': if (at(5) === 9) { tones.push([5, 9]); suf = '6'; } break;
      case 'sus2': if (at(1) === 2) { tones[1] = [1, 2]; suf = 'sus2'; } break;
      case 'sus4': if (at(3) === 5) { tones[1] = [3, 5]; suf = 'sus4'; } break;
    }
    if (!suf) return ch;
    const id = ch.mode + ' ' + ch.sym + suf;
    let c = cache.get(id);
    if (!c) { c = build(ch.L, ch.root, tones, ch.mode, ch.minor && !/^sus/.test(suf), suf); c.sym = ch.sym + suf; cache.set(id, c); }
    return c;
  };
  const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  MG.chordName = (ch, key) => NOTE[mod12(key + ch.root)] + (ch.minor && !/^(o|h7|o7)$/.test(ch.suf) ? 'm' : '') + (SUF_NAME[ch.suf] || ch.suf);

  MG.deg2midi = (base, ch, deg) => base + ch.scale[mod7(deg)] + 12 * Math.floor(deg / 7);
  MG.isChordDeg = (ch, deg) => { const l = mod7(deg); for (const t of ch.tones) if (t.l === l) return true; return false; };
  // Звук аккорда, ближайший к deg; при равенстве — в сторону dir
  MG.nearChordDeg = (ch, deg, dir = 1) => {
    for (let k = 0; k <= 3; k++) {
      const a = deg + (dir >= 0 ? k : -k), b = deg + (dir >= 0 ? -k : k);
      if (MG.isChordDeg(ch, a)) return a;
      if (MG.isChordDeg(ch, b)) return b;
    }
    return deg;
  };
  // Звуки аккорда в MIDI от основного тона; base — MIDI тоники
  MG.chordMidis = (base, ch) => ch.iv.map(i => base + ch.root + i);

  // Голосоведение: расположение аккорда в [lo, hi], ближайшее к предыдущему звучанию. Больше четырёх голосов
  // не берём: у нонаккорда уходит квинта, а с rootless (бас играет основной тон сам) — и основной тон
  MG.voice = (midis, prev, lo, hi, rootless) => {
    let src = midis;
    if (src.length > 4) src = src.filter((m, i) => i !== 2);
    if (rootless && src.length > 3) src = src.slice(1);
    const pcs = [...new Set(src.map(mod12))];
    let best = null, bestCost = Infinity;
    for (let inv = 0; inv < pcs.length; inv++) {
      let base = lo;
      while (mod12(base) !== pcs[inv]) base++;
      const v = [base];
      for (let i = 1; i < pcs.length; i++) {
        let m = v[i - 1] + 1;
        while (mod12(m) !== pcs[(inv + i) % pcs.length]) m++;
        v.push(m);
      }
      for (let shift = 0; v[v.length - 1] + shift <= hi; shift += 12) {
        const notes = v.map(m => m + shift);
        const motion = prev ? notes.reduce((s, m, i) => s + Math.abs(m - prev[Math.min(i, prev.length - 1)]), 0) : 0;
        const shared = prev ? notes.filter(m => prev.includes(m)).length : 0;
        const center = notes.reduce((a, b) => a + b, 0) / notes.length;
        // внизу тесные интервалы гудят; полутон между соседними голосами режет слух (у maj7 септима — под примой)
        const low = notes[0] < 57 && notes[1] - notes[0] <= 2 ? 8 : 0;
        let semi = 0;
        for (let i = 1; i < notes.length; i++) if (notes[i] - notes[i - 1] === 1) semi += 6;
        const cost = motion - shared * 1.5 + Math.abs(center - (lo + hi) / 2) * 0.4 + low + semi;
        if (cost < bestCost) { bestCost = cost; best = notes; }
      }
    }
    return best || src.map(m => { while (m < lo) m += 12; while (m > hi) m -= 12; return m; }).sort((a, b) => a - b);
  };

  // ---------- Гармония ----------
  // Последовательности по ладам и по ролям: A — куплет (грув), B — припев (дроп), C — бридж. Такт — аккорд
  // или два через дефис (смена на третьей доле). Вес — насколько часто берётся.
  const P = (s, w = 1) => [s, w];
  const PROGS = {
    aeolian: {
      A: [P('i bVI bIII bVII', 3), P('i bVII bVI bVII', 2), P('i i bVI bVII', 2), P('i bIII bVII bVI', 1.5), P('i iv bVI bVII', 1.5),
        P('i v bVI bVII', 1), P('i bVII bVI V', 1.2), P('i iv bVII bIII', 1.2), P('i bVI iv bVII', 1), P('i bVI', 1), P('i bVII', 0.8),
        P('i bVI bIII bVII i bVI iv V', 1), P('i i iv bVI-bVII', 1)],
      B: [P('bVI bVII i i', 3), P('bVI bVII i bIII', 2.5), P('bVI bIII bVII i', 2), P('iv bVII bIII bVI', 1.5), P('bIII bVII i bVI', 1.5),
        P('bVI bVII v i', 1), P('i bVI bIII bVII', 1.5), P('bVI iv i bVII', 1), P('bVI bVII i-bVII bIII', 1),
        P('bVI bVII i i bVI bVII bIII V', 1.2), P('iv bVI bVII i', 1)],
      C: [P('iv iv bVI bVII', 2), P('bIII bVII iv V', 1.5), P('bVI iv bIII bVII', 1.5), P('iv i bVII bIII', 1), P('bVI bVI bVII bVII', 1.5),
        P('iv bVII i i', 1)],
    },
    dorian: {
      A: [P('i IV', 3), P('i bIII bVII IV', 2.5), P('i IV bVII i', 1.5), P('i ii bIII ii', 1), P('i bVII IV i', 1.5), P('i IV i bVII', 1.5),
        P('i i IV IV', 1.5), P('i bIII IV bVII', 1)],
      B: [P('bIII bVII i IV', 2), P('IV bVII i i', 2), P('bVII IV i i', 1.5), P('i bIII bVII IV', 1.5), P('bIII IV i i', 1.5),
        P('IV i bVII bIII', 1)],
      C: [P('IV IV bVII bVII', 1.5), P('bIII bIII IV IV', 1.5), P('ii bIII IV v', 1), P('bVII IV bIII IV', 1)],
    },
    phrygian: {
      A: [P('i bII', 3), P('i bII bIII bII', 2), P('i i bII bII', 2), P('i bvii bII i', 1.5), P('i bII i bvii', 1.5), P('i iv bII i', 1)],
      B: [P('bII bIII i i', 2), P('bVI bII i i', 1.5), P('iv bII i bvii', 1.5), P('bIII bII i i', 1.5), P('i bII bVI bvii', 1)],
      C: [P('iv iv bII bII', 1.5), P('bVI bvii bII bII', 1.5), P('bIII iv bII i', 1)],
    },
    harmonic: {
      A: [P('i bVI iv V', 2.5), P('i bVII bVI V', 2.5), P('i iv V V', 1.2), P('i iv i V', 1.5), P('i i iv V', 1.5), P('i V', 1),
        P('i bVI bIII V', 1.5), P('i iv bVII bIII bVI iv V V', 1)],
      B: [P('bVI V i i', 2), P('iv V i bVI', 2), P('bVI bVII i V', 2), P('iv bVII bIII V', 1.2), P('bVI iv V i', 1.5), P('i bVI iv V', 1.5)],
      C: [P('iv iv V V', 1.5), P('bIII bVI iv V', 1.5), P('bVI bVI V V', 1.5), P('iv i V V', 1)],
    },
    ionian: {
      A: [P('I V vi IV', 3), P('I vi IV V', 2), P('I IV vi V', 2), P('I iii IV V', 1.5), P('I IV I V', 1), P('I V IV V', 1), P('I IV', 1),
        P('I vi ii V', 1.5), P('I iii vi IV', 1.2), P('I V vi iii IV I IV V', 1.2)],
      B: [P('IV V vi vi', 2), P('IV V iii vi', 2.5), P('vi IV I V', 3), P('IV I V vi', 2), P('IV V I vi', 1.5), P('ii V I vi', 1),
        P('IV V vi I', 1.5), P('IV iv I I', 0.8), P('vi IV I V vi IV V V', 1)],
      C: [P('vi iii IV V', 1.5), P('ii iii IV V', 1.5), P('IV iv I V', 1), P('bVI bVII I I', 1.2), P('vi V IV V', 1.5), P('ii ii V V', 1)],
    },
    mixolydian: {
      A: [P('I bVII IV I', 3), P('I bVII', 2), P('I v IV I', 1), P('I IV bVII IV', 1.5), P('I I bVII IV', 2), P('I bVII IV IV', 1.5)],
      B: [P('IV bVII I I', 2), P('bVII IV I I', 2.5), P('IV I bVII I', 1.5), P('I bVII IV I', 1.5), P('vi bVII I I', 1)],
      C: [P('IV IV bVII bVII', 1.5), P('ii IV bVII I', 1), P('v v IV IV', 1), P('bVII bVII IV IV', 1.5)],
    },
    lydian: {
      A: [P('I II', 3), P('I II vii I', 1), P('I I II II', 2), P('I II I vi', 1.5), P('I V II I', 1.2), P('I II iii II', 1.2)],
      B: [P('II I II I', 1.2), P('vi II I I', 1.5), P('I II vi V', 2), P('II iii I I', 1.5), P('V II I I', 1.5)],
      C: [P('vi vi II II', 1.5), P('iii II I II', 1), P('V V II II', 1.2)],
    },
  };
  // Последовательность: такты, в такте — аккорд или пара [до третьей доли, после]
  MG.parseProg = (str, mode, r, extW) => str.split(' ').map(bar => {
    const cs = bar.split('-').map(sym => MG.color(MG.chord(sym, mode), extW ? r.weighted(extW) : null));
    return cs.length > 1 ? cs : cs[0];
  });
  // Гармония песни: три связанные последовательности. У аккорда одной ступени во всей песне одна окраска
  MG.harmony = (r, mode, extW) => {
    const lib = PROGS[mode] || PROGS.aeolian, ext = {};
    const col = sym => { if (!(sym in ext)) ext[sym] = r.weighted(extW); return MG.color(MG.chord(sym, mode), ext[sym]); };
    const make = str => str.split(' ').map(bar => { const cs = bar.split('-').map(col); return cs.length > 1 ? cs : cs[0]; });
    const a = r.weighted(lib.A);
    let b = r.weighted(lib.B);
    for (let i = 0; i < 6 && b === a; i++) b = r.weighted(lib.B);
    return { A: make(a), B: make(b), C: make(r.weighted(lib.C)), src: { A: a, B: b } };
  };
  MG.progression = (r, mode, role, extW) => MG.parseProg(r.weighted((PROGS[mode] || PROGS.aeolian)[role]), mode, r, extW);
  // Аккорды на каждые полтакта для bars тактов; chordBars — сколько тактов длится один шаг последовательности
  MG.slots = (prog, bars, chordBars = 1) => {
    const out = [];
    for (let h = 0; h < bars * 2; h++) {
      const x = h / 2 / chordBars, e = prog[Math.floor(x) % prog.length];
      out.push(Array.isArray(e) ? e[x % 1 < 0.5 ? 0 : 1] : e);
    }
    return out;
  };

  // ---------- Барабаны ----------
  // Рисунок — два такта по 16 шагов. В записи X — акцент, x — удар, o — тише, точка — призвук, дефис — пауза.
  const VEL = { X: 1, x: 0.82, o: 0.58, '.': 0.3, '-': 0 };
  const row = (s, n = 32) => { const a = new Array(n).fill(0); for (let i = 0; i < n; i++) a[i] = VEL[s[i % s.length]] || 0; return a; };
  // Варианты партий по стилям бита: k — бочка, s — малый, h — закрытый хэт, o — открытый, p — перкуссия,
  // sh — шейкер. У бочки и малого вторая половина записи — второй такт (если запись в один такт, он такой же).
  const KIT = {
    four: {
      k: ['X---X---X---X---', 'X---X---X---X---X---X---X---X-o-', 'X---X---X---X---X---X---X--oX---', 'X---X---X---X---X---X--oX---X---'],
      s: ['----X-------X---', '----X-------X-------X-------X--.', '----X-------X-------X--.----X---'],
      h: ['--x---x---x---x-', 'o-x-o-x-o-x-o-x-', 'o.x.o.x.o.x.o.x.', 'x.o.x.o.x.o.x.o.', '..x...x...x...x.'],
      o: ['', '', '--x---x---x---x-', '--------------x-', '------x-------x-'],
      p: ['', '', '---o--o---o--o--', '------o--o------', '--o--o--o--o--o-'], sh: ['', '', 'o.o.o.o.o.o.o.o.'],
    },
    rock: { // бочка на первую и третью, большой малый на вторую и четвёртую
      k: ['X-------X-x-----', 'X-----x-X-------', 'X-------X-------X-----x-X-x-----', 'X--x----X-------X-------X-x-----', 'X-x-----X--x----'],
      s: ['----X-------X---', '----X-------X-------X-------X-x-', '----X-------X--.'],
      h: ['x-o-x-o-x-o-x-o-', 'x.o.x.o.x.o.x.o.', 'x-x-x-x-x-x-x-x-', 'x-o-x-o-x-o-x-oo'],
      o: ['', '', '--------------x-', '------------------------------x-'],
      p: ['', '', '', '----------o--o--'], sh: ['', '', 'o.o.o.o.o.o.o.o.'],
    },
    break: {
      k: ['X---------X-----', 'X-----x---X-----', 'X---------X--x--', 'X--x------X-----X---------Xx----', 'X---------X-----X-x-------X-----'],
      s: ['----X-------X---', '----X--.-.--X---', '----X-------X--.', '----X--.----X-------X----.--X-.-'],
      h: ['x-o-x-o-x-o-x-o-', 'x.o.x.o.x.o.x.o.', 'x-x-x-x-x-x-x-x-', 'x-o.x-o-x.o-x-o.'],
      o: ['', '', '------x---------', '--------------x-'],
      p: ['', '', '', '---o-----o------'], sh: ['', 'o.o.o.o.o.o.o.o.', ''],
    },
    dnb: {
      k: ['X---------X-----', 'X---------X-----X-------x-X-----', 'X-----x---X-----', 'X---------Xx----', 'X-x-------X-----X---------X--x--'],
      s: ['----X-------X---', '----X--.-.--X---', '----X-------X--.', '----X--.----X-------X--.-.--X-.-', '----X----.--X---'],
      h: ['x-o-x-o-x-o-x-o-', 'x.o.x.o.x.o.x.o.', 'x-x-x-x-x-x-x-x-', 'x.x.x.x.x.x.x.x.'],
      o: ['', '', '------x---------', '--------------x-', '------x-------x-'],
      p: ['', '', '---o-----o------'], sh: ['', 'o.o.o.o.o.o.o.o.', 'x.o.x.o.x.o.x.o.'],
    },
    half: { // полутемп: малый на третью долю
      k: ['X------x--x-----', 'X---------x-x---', 'X--x--x---------', 'X-------------x-X------x--x-----', 'X------x--------X--x------x-----',
        'X-----x---x-----'],
      s: ['--------X-------', '--------X---------------X------.', '--------X------.', '--------X-----------.---X-------'],
      h: ['x-x-x-x-x-x-x-x-', 'x-x-x-x-x-x-x-x-x-x-x-x-x.x.x-x-', 'x-o-x-o-x-o-x-o-', 'x.x-x-x.x-x-x.x-'],
      o: ['', '', '--------------x-', '----x-----------'],
      p: ['', '', '---------o------', '-----o-------o--'], sh: ['', ''],
    },
    boom: { // бум-бэп
      k: ['X-----x---x-----', 'X------x--x-----', 'X--x------x-----', 'X---------x--x--', 'X-----x---x-----X--x------x--x--', 'X------x--X-----X-----x---X-----'],
      s: ['----X-------X---', '----X--.----X---', '----X-------X--.', '----X----.--X---', '----X-------X-------X--.----X-.-'],
      h: ['x-o-x-o-x-o-x-o-', 'x-o-x-o-x-o-x-o.', 'x-o.x-o-x-o.x-o-', 'x-x-x-x-x-x-x-x-'],
      o: ['', '', '', '--------------x-'],
      p: ['', '', '-------o--------', '---o--------o---'], sh: ['', 'o.o.o.o.o.o.o.o.', 'o-o-o-o-o-o-o-o-'],
    },
    chip: {
      k: ['X-------X-------', 'X-----x-X-------', 'X---X---X---X---', 'X-------X-x-----', 'X-----x-X-----x-'],
      s: ['----X-------X---', '----X-------X-x-', '----X-------X-------X-------X-xx'],
      h: ['x-o-x-o-x-o-x-o-', 'x.o.x.o.x.o.x.o.', '--x---x---x---x-'],
      o: [''], p: [''], sh: [''],
    },
    // вступления и брейки
    pulse: { k: ['X-------o-------', 'X---------------'], s: [''], h: ['--o---o---o---o-', 'o-o-o-o-o-o-o-o-'], o: [''], p: ['', '---o--o---o-----'], sh: [''] },
    sparse: { k: [''], s: [''], h: ['--o---o---o---o-', '------o-------o-'], o: [''], p: ['', '---o------o-----', '------o--o------'], sh: ['', 'o.o.o.o.o.o.o.o.'] },
    none: { k: [''], s: [''], h: [''], o: [''], p: [''], sh: [''] },
  };
  MG.drumPattern = (r, style) => {
    const K = KIT[style] || KIT.none, g = k => row(r.pick(K[k]) || '-');
    const p = { kick: g('k'), snare: g('s'), hat: g('h'), open: g('o'), perc: g('p'), shaker: g('sh'), roll: 0, style };
    for (let i = 0; i < 32; i++) if (p.open[i]) p.hat[i] = 0; // открытый хэт вместо закрытого
    if (style === 'half') p.roll = r.range(0.2, 0.5);
    else if (style === 'boom' || style === 'break') p.roll = r.chance(0.4) ? r.range(0.05, 0.15) : 0;
    return p;
  };

  MG.mutateDrums = (r, p, amt) => {
    if (p.style === 'none') return;
    const n = Math.round(1 + amt * 2);
    for (let i = 0; i < n; i++) {
      const s = r.int(0, 31);
      switch (r.weighted([['hat', 3], ['perc', 1.5], ['shaker', 0.6], ['ghost', 1.5], ['kick', 0.8], ['open', 0.6]])) {
        case 'hat': if (!p.open[s] && s % 4 !== 0) p.hat[s] = p.hat[s] ? 0 : 0.3; break;
        case 'perc': p.perc[s] = p.perc[s] ? 0 : 0.55; break;
        case 'shaker': if (s % 2) p.shaker[s] = p.shaker[s] ? 0 : 0.3; break;
        case 'ghost': if (!p.snare[s] && s % 4 !== 0) p.snare[s] = 0.25; else if (p.snare[s] < 0.5) p.snare[s] = 0; break;
        case 'kick': { const k = 16 + r.pick([3, 6, 7, 10, 11, 14, 15]); if (p.kick[k] < 1) p.kick[k] = p.kick[k] ? 0 : 0.7; break; }
        case 'open': { const k = r.pick([6, 14, 22, 30]); if (p.hat[k] || p.open[k]) { p.open[k] = p.open[k] ? 0 : 0.6; p.hat[k] = p.open[k] ? 0 : 0.6; } break; }
      }
    }
  };

  // Сбивка в конце фразы. sub — смещение внутри шага (для 32-х и триолей).
  MG.fill = (r, kind) => {
    const ev = [];
    let from = 12, keepKick = false;
    const add = (s, sub, i, v, f) => ev.push({ s, sub, i, v, f });
    switch (kind) {
      case 'roll': // дробь с нарастанием
        keepKick = true;
        for (let s = 12; s < 16; s++) for (const sub of [0, 0.5]) add(s, sub, 'snare', 0.3 + (s - 12) * 0.15 + sub * 0.12);
        break;
      case 'toms': { // томы сверху вниз
        from = r.pick([8, 12]);
        const fr = [260, 200, 150, 110], n = 16 - from;
        for (let s = from; s < 16; s++) if (s % 2 === 0 || r.chance(0.55)) add(s, 0, 'tom', 0.7 + 0.2 * ((s - from) / n), fr[Math.floor(((s - from) / n) * 4)]);
        add(15, 0.5, 'snare', 0.8);
        break;
      }
      case 'stutter':
        for (let s = 12; s < 16; s++) add(s, 0, s % 2 ? 'snare' : 'kick', 0.85);
        add(15, 0.5, 'snare', 0.9);
        break;
      case 'trip': // триоли малого на последнюю долю
        keepKick = true;
        for (let i = 0; i < 6; i++) add(12 + Math.floor((i * 4) / 6), ((i * 4) / 6) % 1, i % 3 === 0 ? 'snare' : 'tom', 0.55 + i * 0.07, 220 - i * 18);
        break;
      case 'flam': // два удара и пауза
        from = 13;
        add(13, 0, 'snare', 0.6); add(14, 0, 'snare', 0.9); add(14, 0.5, 'kick', 0.8);
        break;
      case 'dropout': // тишина и открытый хэт перед сильной долей
        from = 14;
        add(14, 0, 'open', 0.7);
        break;
      case 'kicks': // бочка восьмыми, потом шестнадцатыми
        from = 8;
        for (const s of [8, 10, 12, 13, 14, 15]) add(s, 0, 'kick', 0.75 + (s - 8) * 0.03);
        add(14, 0, 'snare', 0.7); add(15, 0, 'snare', 0.85);
        break;
      default: // short
        from = 14; keepKick = true;
        add(14, 0, 'snare', 0.7); add(15, 0, 'snare', 0.8); add(15, 0.5, 'snare', 0.9);
    }
    return { from, ev, keepKick };
  };

  // ---------- Бас ----------
  // Событие: шаг s, длина len (в 16-х), нота n: r — основной тон, o/O — октава/две выше, f — квинта, t — терция,
  // s — септима (или секста) аккорда, u — ступень выше основного тона, d — ниже, a — подход к следующему
  // аккорду; acc — акцент, slide — глайд. В записи рисунка заглавная буква — акцент, дефис тянет ноту, точка — пауза.
  const BASS = {
    pump8: ['R.r.r.r.r.r.r.r.', 'R-r-r-r-r-r-r-r-', 'R.r.r.r.R.r.r.o.', 'R.r.o.r.R.r.o.r.', 'R.r.r.r.R.r.f.o.'],
    octave: ['R.o.r.o.R.o.r.o.', 'R.o.R.o.R.o.R.o.', 'R.r.o.r.R.o.r.o.', 'R.o.r.o.R.o.f.o.'],
    gallop: ['R.rrR.rrR.rrR.rr', 'R.rrR.roR.rrR.ro', 'R.rrr.rrR.rrr.ro'],
    roll16: ['RrrrRrrrRrrrRrrr', 'RrroRrroRrroRrro', 'RrrrRrorRrrrRror', 'RrrfRrroRrrfRrro'],
    tresillo: ['R--r--r-R--r--r-', 'R--r--o-R--r--o-', 'R--r--r-R--r--f-', 'R--r--r---r-o-a-'],
    offbeat: ['..R...r...R...r.', '..R...r...R...o.', '.rr..rr..rr..rr.', '..R-..r-..R-..r-'],
    rumble: ['.rrr.rrr.rrr.rrr', '.rro.rrr.rro.rrr', '.rrr.rrr.rrr.rro'],
    disco: ['R.o.r.oor.o.r.o.', 'R.oor.o.R.oor.oa', 'R--o-r-oR--o-r-o', 'R.o.d.o.R.o.u.o.'],
    long: ['R---------------', 'R-----------f---', 'R-----------o---', 'R-------------a-'],
    sub2: ['R---------r-----', 'R-----r---r-----', 'R---------r---a-', 'R-----------r-o-', 'R------r--r-----'],
    synco: ['R--r--r---r-r---', 'R-----r-r----r--', 'R--r----r-r---a-', 'R---r-----r--o--', 'R-r---r-----r-a-', 'R--r--o---r-----'],
    walk: ['R-------f-----a-', 'R-----r-f-----a-', 'R---t---f---a---', 'R--r----t---f-a-', 'R-------s-----a-', 'R---u---t---a---'],
    twofeel: ['R-------r-------', 'R-------f-------', 'R---------r-f---', 'R-----r-f-------'],
    chip8: ['r.o.r.o.r.o.r.o.', 'r.r.o.r.r.r.o.r.', 'r.o.f.o.r.o.f.o.', 'r.f.o.f.r.f.o.f.'],
    chip16: ['rroorroorroorroo', 'rrorrrorrrorrror', 'rofororofororofo'],
  };
  const TOK = { r: 'r', o: 'o', f: 'f', t: 't', s: 's', u: 'u', d: 'd', a: 'a' };
  function parseBass(str) {
    const ev = [];
    for (let s = 0; s < 16; s++) {
      const c = str[s], n = TOK[c.toLowerCase()];
      if (!n) continue;
      let len = 1;
      while (s + len < 16 && str[s + len] === '-') len++;
      ev.push({ s, len: len > 1 ? len : 0.8, n, acc: c !== c.toLowerCase() || s === 0 ? 1 : 0, slide: 0 });
    }
    return ev;
  }
  MG.bassStyles = Object.keys(BASS).concat(['acid', '808']);
  MG.bassPattern = (r, style, drums) => {
    let ev = [];
    const add = (s, len, n, acc = 0, slide = 0) => ev.push({ s, len, n, acc, slide });
    if (style === 'acid') {
      // 303: шестнадцатые с паузами, акцентами и глайдами; ноты вокруг основного тона
      for (let s = 0; s < 16; s++) {
        if (s !== 0 && !r.chance(0.7)) continue;
        const n = s === 0 ? 'r' : r.weighted([['r', 5], ['o', 2], ['f', 1], ['d', 1], ['u', 1], ['t', 1], ['O', 0.5]]);
        add(s, r.chance(0.3) ? 1.9 : 0.7, n, s === 0 || r.chance(0.3) ? 1 : 0, r.chance(0.22) ? 1 : 0);
      }
    } else if (style === '808') {
      // 808 бьёт вместе с бочкой и тянется до следующего удара
      const k = drums ? drums.kick : null, hits = [];
      for (let s = 0; s < 16; s++) if (s === 0 || (k && k[s] >= 0.5)) hits.push(s);
      if (hits.length < 2) hits.push(r.pick([7, 10, 11]));
      hits.forEach((s, i) => {
        const nx = i + 1 < hits.length ? hits[i + 1] : 16;
        const n = i === 0 ? 'r' : r.weighted([['r', 5], ['o', 1], ['f', 1], ['d', 0.7], ['t', 0.6]]);
        add(s, Math.min(nx - s, r.pick([4, 6, 8])), n, i === 0 ? 1 : 0, i > 0 && r.chance(0.35) ? 1 : 0);
      });
    } else ev = parseBass(r.pick(BASS[style] || BASS.long));
    ev.sort((a, b) => a.s - b.s);
    for (let i = 0; i < ev.length; i++) ev[i].len = Math.min(ev[i].len, (i + 1 < ev.length ? ev[i + 1].s : 16) - ev[i].s);
    return ev;
  };
  // Мутация баса: меняет одну-две ноты/акценты, сохраняя ритмический характер
  MG.mutateBass = (r, ev) => {
    for (let k = 0; k < r.int(1, 2); k++) {
      const e = r.pick(ev);
      if (!e || e.s === 0 || e.n === 'a') continue;
      e.n = r.weighted([['r', 3], ['o', 2], ['f', 1.5], ['t', 0.6], ['u', 0.4], ['d', 0.4]]);
      if (r.chance(0.2)) e.slide = 1 - e.slide;
    }
  };
  // Такт баса: при слабом накале линия проще, в конце четырёхтакта — подход к следующему аккорду
  MG.bassBar = (pattern, drums, bar, energy) => {
    const kick = drums && drums.kick, k0 = (bar % 2) * 16;
    const notes = pattern.filter((e, i) => energy >= 0.3 || e.s % 4 === 0 || e.len >= 2 || i % 2 === 0).map(e => ({ ...e }));
    for (let i = 0; i < notes.length; i++) {
      const e = notes[i];
      if (kick && kick[k0 + e.s] >= 0.8) e.acc = 1;
      if (bar % 4 === 3 && i === notes.length - 1 && e.s >= 12 && energy > 0.35 && notes.length > 2) e.n = 'a';
      e.len = Math.min(e.len, (notes[i + 1] ? notes[i + 1].s : 16) - e.s);
    }
    return notes;
  };

  // ---------- Аккомпанемент и арпеджио ----------
  // Ритмы аккордов: X — аккорд, > — аккорд следующего такта, взятый заранее (синкопа), дефис тянет, точка — пауза
  const COMP = {
    pad: ['X---------------'],
    half: ['X-------X-------', 'X---------X-----', 'X-----X---------'],
    push: ['X-----X-------->', 'X---------X--->-', 'X--X------X-----', 'X-----X---X-----'],
    stab: ['..X...X...X...X.', 'X..X..X...X.X...', '...X..X....X..X.', 'X.....X.....X...', '..X..X..X..X..X.', 'X.........X.....',
      'X..X..X.X..X..X.', '..X.....X.X.....'],
    house: ['X..X..X...X..X..', 'X..X...X..X..X..', '..X..X..X..X..X.', 'X..X..X...X.X...', 'X.X..X..X.X..X..'],
    lofi: ['X-----X---------', 'X---------X-----', 'X------X--------', 'X-----------X---', '..X-----X-------', 'X-----X-----X---'],
    skank: ['..X...X...X...X.', '....X.......X...', '..X.X...X.X.....'],
    chop: ['X.X.X.X.X.X.X.X.', 'X.XXX.X.X.XXX.X.', 'XXX.XXX.XXX.XXX.'],
  };
  MG.compStyles = Object.keys(COMP);
  MG.comp = (r, style) => {
    const str = r.pick(COMP[style] || COMP.half), ev = [];
    for (let s = 0; s < 16; s++) {
      if (str[s] !== 'X' && str[s] !== '>') continue;
      let len = 1;
      while (s + len < 16 && str[s + len] === '-') len++;
      ev.push({ s, len, next: str[s] === '>' });
    }
    return ev;
  };

  // Рисунки по звукам аккорда (номера снизу вверх): вместо случайных — узнаваемые фигуры
  const ARP_PATS = [[0, 1, 2, 1], [0, 2, 1, 2], [0, 1, 2, 3], [0, 2, 3, 1], [0, 1, 0, 2], [0, 2, 4, 2], [3, 2, 1, 0],
    [0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4], [0, 0, 2, 1], [0, 2, 1, 2, 0, 3, 1, 2], [0, 3, 2, 3, 1, 3, 2, 3]];
  const ARP_MASK = ['xxxxxxxxxxxxxxxx', 'x-xxx-xxx-xxx-xx', 'xxx-xxx-xxx-xxx-', 'x-x-xxx-x-x-xxx-', 'xx-xx-x-xx-xx-x-', 'x--x--x-x--x--x-',
    'xxxxxx-xxxxxxx-x', 'x-xxxxx-x-xxxxx-'];
  MG.arpPat = r => r.pick(ARP_PATS).slice();
  MG.arp = (r, rateW) => ({
    mode: r.weighted([['up', 3], ['down', 1.2], ['updown', 2.5], ['pattern', 3.5], ['broken', 1.5]]),
    rate: r.weighted(rateW || [[1, 4], [2, 2.5], [3, 1]]), // 16-е, 8-е, триоли
    oct: r.weighted([[1, 2.5], [2, 2.5]]),
    gate: r.range(0.45, 0.95),
    mask: Array.from(r.pick(ARP_MASK), c => c === 'x'),
    pat: MG.arpPat(r),
    pan: r.range(0.25, 0.6),
  });
  MG.arpNote = (a, tones, i) => {
    const ext = [];
    for (let o = 0; o < a.oct; o++) for (const t of tones) ext.push(t + 12 * o);
    const n = ext.length;
    switch (a.mode) {
      case 'down': return ext[n - 1 - (i % n)];
      case 'updown': { const p = Math.max(1, 2 * n - 2), k = i % p; return ext[k < n ? k : p - k]; }
      case 'pattern': return ext[a.pat[i % a.pat.length] % n];
      case 'broken': return ext[([0, 2, 1, 3][i % 4] + Math.floor(i / 4)) % n];
      default: return ext[i % n];
    }
  };

  // ---------- Мелодия ----------
  // Тема — 8 тактов из четырёх двухтактовых фраз. У фразы свой ритм: такт-вопрос (живой) и такт-ответ (долгая
  // нота и пауза). Первая фраза — мотив; вторая повторяет его на новых аккордах (секвенция); третья — контраст
  // или дробление мотива с подъёмом к вершине; четвёртая возвращает начало мотива и приходит к устою.
  // Ритмы такта — шаги 16-х, на которых начинаются ноты.
  const CELL = {
    flow: [[0, 2, 4, 6, 8, 12], [0, 4, 6, 8, 12], [0, 2, 4, 8, 12], [0, 4, 8, 10, 12], [0, 2, 6, 8, 12], [0, 4, 6, 8, 10, 12], [0, 2, 4, 6, 8, 10],
      [0, 2, 4, 8, 10, 12], [0, 6, 8, 10, 12], [0, 2, 4, 6, 8], [0, 2, 4, 6, 12]],
    sync: [[0, 3, 6, 8, 12], [0, 3, 6, 10, 12], [0, 3, 6, 9, 12], [0, 3, 8, 11, 12], [0, 4, 7, 10, 12], [0, 3, 6, 8, 10, 12], [0, 3, 6, 8, 11],
      [0, 6, 8, 11, 12], [0, 3, 6, 12], [0, 4, 6, 10, 12], [0, 2, 3, 6, 8, 12], [0, 3, 4, 6, 10, 12], [0, 3, 6, 8, 10]],
    busy: [[0, 2, 4, 6, 8, 10, 12], [0, 2, 3, 4, 6, 8, 12], [0, 2, 4, 6, 8, 10, 12, 14], [0, 1, 2, 4, 6, 8, 10, 12], [0, 2, 4, 6, 7, 8, 12],
      [0, 2, 4, 7, 8, 10, 12], [0, 2, 4, 5, 6, 8, 10, 12]],
    slow: [[0, 8], [0, 6, 12], [0, 4, 8], [0, 8, 12], [0, 6, 8], [0, 4, 12], [0, 10, 12], [0, 6, 10]],
    off: [[2, 4, 6, 8, 12], [4, 6, 8, 12], [2, 6, 8, 12], [4, 6, 8, 10, 12], [2, 4, 8, 10, 12], [3, 6, 8, 12], [4, 8, 10, 12], [2, 4, 6, 10, 12]], // со слабой доли
    ans: [[0], [0, 4], [0, 6], [0, 8], [0, 3, 6], [0, 4, 8], [0, 2, 4], [0, 6, 8], [0, 3, 8], [0, 2, 8], [0, 4, 6], [0, 2, 6]],
  };
  const SHAPES = [['arch', 3], ['fall', 2.2], ['rise', 1.2], ['valley', 1.2], ['sawUp', 1.2], ['sawDown', 1.5], ['pivot', 0.8], ['repstep', 1.2]];
  // Профиль мелодии: веса ритмов вопроса, доля синкоп-затактов, стаккато, размах контура, середина диапазона (ступень)
  MG.MEL = {
    hook: { q: [['flow', 2], ['sync', 3], ['off', 0.8]], ant: 0.35, stacc: 0.12, amp: [2, 4], center: 6, lo: 1, hi: 12, notes: [20, 40], forms: [['AABC', 3], ['ABAC', 2]] },
    anthem: { q: [['slow', 3], ['flow', 1.5], ['sync', 1.2]], ant: 0.3, stacc: 0.05, amp: [2, 5], center: 6, lo: 1, hi: 12, notes: [12, 30], forms: [['AABC', 3], ['ABAC', 2]] },
    verse: { q: [['sync', 2], ['flow', 2], ['off', 2]], ant: 0.25, stacc: 0.2, amp: [2, 3], center: 5, lo: 0, hi: 10, notes: [12, 30], forms: [['A-A-', 2], ['A-B-', 2], ['AAB-', 1.5], ['ABAC', 1.2]] },
    busy: { q: [['busy', 3], ['flow', 2], ['sync', 2]], ant: 0.15, stacc: 0.3, amp: [3, 5], center: 6, lo: 0, hi: 13, notes: [28, 52], forms: [['AABC', 3], ['ABAC', 2]] },
    riff: { q: [['sync', 3], ['off', 1.5], ['flow', 1]], ant: 0.2, stacc: 0.35, amp: [2, 4], center: 6, lo: 1, hi: 11, notes: [16, 40], forms: [['AAAC', 3], ['AABC', 1.5], ['A-A-', 1]] },
    lazy: { q: [['slow', 1.5], ['sync', 2], ['off', 2.5], ['flow', 1.5]], ant: 0.4, stacc: 0.1, amp: [2, 4], center: 5, lo: 0, hi: 11, notes: [12, 32], forms: [['A-B-', 2], ['ABAC', 2], ['AABC', 1.5], ['A-A-', 1]] },
  };

  // Ритм двухтактовой фразы: [{s, len}] по шагам 0…31. kind: 'qa' — вопрос и ответ, 'qq' — два живых такта,
  // 'cad' — каденция (последний такт — одна долгая нота)
  function unitRhythm(r, prof, kind, q1) {
    const q = q1 || r.pick(CELL[r.weighted(prof.q)]);
    const a = kind === 'qq' ? r.pick(CELL[r.weighted(prof.q)]) : kind === 'cad' ? r.pick([[0], [0], [0, 4], [0, 6]]) : r.pick(CELL.ans);
    let on = q.concat(a.map(s => s + 16));
    // синкопа через тактовую черту: первая нота ответа берётся на восьмую раньше
    if (kind !== 'qq' && r.chance(prof.ant) && q[q.length - 1] <= 12) on = q.filter(s => s < 14).concat([14], a.slice(1).map(s => s + 16));
    // затакт к следующей фразе: две-три ноты в конце второго такта
    const pk = kind === 'qa' && on[on.length - 1] <= 22 && r.chance(prof.pick == null ? 0.3 : prof.pick) ? r.pick([[28, 30], [28, 30], [30], [26, 28, 30]]) : [];
    const end = pk.length ? pk[0] - 1 : 32;
    const out = [];
    on.forEach((s, i) => {
      const nx = i + 1 < on.length ? on[i + 1] : end;
      let len = nx - s;
      if (i === on.length - 1) len = kind === 'cad' ? clampi(28 - s, 4, 12) : clampi(len - (pk.length ? 1 : 4), 2, 8); // в конце фразы — вдох
      else if (len >= 2 && len <= 3 && r.chance(prof.stacc)) len = 1;
      out.push({ s, len });
    });
    for (const s of pk) out.push({ s, len: s === 30 ? 2 : 2, pk: true });
    return out;
  }

  // Контур из n нот размахом amp: смещения в ступенях от первой ноты
  function contour(r, kind, n, amp) {
    const o = new Array(n).fill(0), m = Math.max(1, n - 1);
    switch (kind) {
      case 'arch': case 'valley': {
        const pk = clampi(Math.round(m * r.range(0.4, 0.75)), 1, m), sg = kind === 'arch' ? 1 : -1, a = kind === 'arch' ? amp : Math.max(2, amp - 1);
        for (let i = 0; i < n; i++) o[i] = sg * (i <= pk ? Math.round((a * i) / pk) : Math.round(a * (1 - (i - pk) / (m - pk + 1))));
        break;
      }
      // гаммой, если нот немного
      case 'fall': { const a = m <= 5 ? m : amp + 1; for (let i = 0; i < n; i++) o[i] = Math.round(a * (1 - i / m)); break; }
      case 'rise': { const a = m <= 5 ? m : amp + 1; for (let i = 0; i < n; i++) o[i] = Math.round((a * i) / m); break; }
      case 'sawUp': for (let i = 0; i < n; i++) o[i] = (i >> 1) + (i & 1 ? 2 : 0); break;
      case 'sawDown': for (let i = 0; i < n; i++) o[i] = amp + 1 - (i >> 1) - (i & 1 ? 2 : 0); break;
      case 'pivot': { // опорная нота и голос над ней (или под ней), который идёт своим ходом
        const up = r.chance(0.7);
        let k = up ? r.pick([2, 2, 3]) : -r.pick([1, 2]);
        for (let i = 1; i < n; i += 2) { o[i] = k; k += (up ? 1 : -1) * (r.chance(0.65) ? 1 : 0); }
        break;
      }
      default: { // repstep: повтор ноты и ход
        const p = r.pick([[0, 0, 1, 0, -1, 0, 1, 2], [0, 0, 0, 2, 1, 0, -1, 0], [0, 0, -1, 0, 2, 1, 0, -1], [0, 1, 1, 0, 0, -1, 0, 1], [0, 0, 2, 2, 1, 1, 0, 0],
          [0, 0, 1, 2, 2, 1, 0, 0], [0, 0, 2, 1, 0, 0, 2, 1]]);
        for (let i = 0; i < n; i++) o[i] = p[i % p.length];
      }
    }
    if (kind !== 'repstep') for (let i = 2; i < n; i++) if (o[i] === o[i - 1] && o[i - 1] === o[i - 2]) o[i] += o[i] > 0 ? -1 : 1; // не топтаться
    return o;
  }

  // Аккорд, под которым звучит нота на шаге s фразы, начатой с полутакта h0: нота, взятая за восьмую до смены
  // аккорда и перетянутая через неё, принадлежит уже новому аккорду
  function govern(harm, h0, s, len) {
    const h = Math.min(harm.length - 1, h0 + Math.floor(s / 8)), nextH = Math.min(harm.length - 1, h + 1);
    const ant = s % 8 >= 6 && s + len > (Math.floor(s / 8) + 1) * 8 + 1 && harm[nextH] !== harm[h];
    return { ch: harm[ant ? nextH : h], h: ant ? nextH : h, ant };
  }
  // Сильные ноты (на первую и третью доли, долгие, синкопы-затакты) — звуки аккорда; полутон над звуком
  // аккорда режет слух и на слабой доле
  function settle(notes, harm, h0, prof) {
    let prev = null;
    for (const n of notes) {
      const g = govern(harm, h0, n.s, n.len);
      const strong = n.s % 8 === 0 || n.len >= 3 || g.ant;
      if (strong && !MG.isChordDeg(g.ch, n.deg)) {
        // ближайший звук аккорда; из двух равноудалённых — не тот, что повторит соседнюю ноту
        const dn = MG.nearChordDeg(g.ch, n.deg, -1), up = MG.nearChordDeg(g.ch, n.deg, 1);
        const nx = notes[notes.indexOf(n) + 1];
        const bad = d => (d === prev ? 1 : 0) + (nx && d === nx.deg ? 1 : 0) + Math.abs(d - n.deg) * 0.8;
        n.deg = bad(dn) <= bad(up) ? dn : up;
      }
      else if (!strong && !MG.isChordDeg(g.ch, n.deg)) {
        const pc = g.ch.scale[mod7(n.deg)];
        if (g.ch.tones.some(t => mod12(pc - g.ch.root - t.semi) === 1) && n.len >= 2) n.deg -= 1;
      }
      // у края диапазона — в октаву внутрь, а сильная нота остаётся звуком аккорда
      while (n.deg < prof.lo - 1) n.deg += 7;
      while (n.deg > prof.hi + 1) n.deg -= 7;
      n.strong = strong;
      prev = n.deg;
    }
    return notes;
  }

  // Новая фраза: вопрос — контур вокруг o.center, ответ — шагом к звукам аккорда; o.end — последняя нота,
  // o.open — фраза не должна кончиться тоникой
  function freshUnit(r, harm, h0, rhythm, prof, o) {
    const all = rhythm.map(n => ({ s: n.s, len: n.len, deg: 0, pk: n.pk }));
    const notes = all.filter(n => !n.pk);
    const N = notes.length;
    let nq = o.two ? N - 1 : notes.filter(n => n.s < 14).length;
    nq = clampi(nq, 1, Math.max(1, N - 1));
    const c = contour(r, o.shape || r.weighted(SHAPES), nq, o.amp || r.int(prof.amp[0], prof.amp[1]));
    const mean = c.reduce((a, b) => a + b, 0) / nq;
    let base = Math.round(o.center - mean);
    const g0 = govern(harm, h0, notes[0].s, notes[0].len);
    base += MG.nearChordDeg(g0.ch, base + c[0], 1) - (base + c[0]);
    for (let i = 0; i < nq; i++) notes[i].deg = clampi(base + c[i], prof.lo, prof.hi);
    // к заданному концу вопрос подходит шагом
    if (o.end != null && nq >= 2 && N - nq === 1) {
      const L = notes[nq - 1];
      if (Math.abs(L.deg - o.end) > 2 || L.deg === o.end) L.deg = o.end + (r.chance(0.7) ? 1 : -1);
      if (nq >= 3 && Math.abs(notes[nq - 2].deg - L.deg) > 3) notes[nq - 2].deg = L.deg + Math.sign(notes[nq - 2].deg - L.deg);
    }
    let cur = notes[nq - 1].deg;
    for (let i = nq; i < N; i++) {
      const n = notes[i], g = govern(harm, h0, n.s, n.len), fin = i === N - 1;
      let d;
      if (fin && o.end != null) d = o.end;
      else {
        const cand = [];
        for (let k = -3; k <= 3; k++) {
          if (!MG.isChordDeg(g.ch, cur + k)) continue;
          let w = (k === 0 ? 0.35 : k < 0 ? 2.2 : 1.4) / (1 + Math.abs(k) * 0.6);
          if (fin && mod7(cur + k) === 0) w *= o.open ? 0.12 : 3;
          if (o.end != null && Math.abs(cur + k - o.end) > Math.abs(cur - o.end)) w *= 0.3;
          cand.push([cur + k, w]);
        }
        d = cand.length ? r.weighted(cand) : cur;
      }
      n.deg = clampi(d, prof.lo, prof.hi);
      cur = n.deg;
    }
    settle(notes, harm, h0, prof);
    for (const n of all) if (n.pk) n.deg = cur; // затакт допишется, когда станет известна следующая фраза
    return all;
  }

  // Та же фраза на других аккордах: сдвиг на k ступеней, при котором опорные ноты ближе всего к звукам аккордов
  function sequence(src, harm, h0, prof, avoid0) {
    let best = 0, bs = Infinity;
    for (let k = -3; k <= 3; k++) {
      let cost = Math.abs(k) * 0.35 + (k === 0 && avoid0 ? 1.5 : 0);
      for (const n of src) {
        if (n.pk) continue;
        const g = govern(harm, h0, n.s, n.len), d = n.deg + k;
        if (n.strong) cost += Math.abs(MG.nearChordDeg(g.ch, d, 1) - d) * (n.len >= 3 ? 1.5 : 1);
        if (d < prof.lo - 1 || d > prof.hi + 1) cost += 3;
      }
      if (cost < bs) { bs = cost; best = k; }
    }
    const out = src.map(n => ({ s: n.s, len: n.len, deg: n.deg + best, pk: n.pk }));
    settle(out.filter(n => !n.pk), harm, h0, prof);
    return out;
  }

  // Сочинить тему. harm — 16 аккордов (по полутактам на 8 тактов), prof — профиль MG.MEL.
  // Возвращает 8 тактов нот {s, len, deg, vel}. Из нескольких десятков набросков берётся лучший по правилам
  // мелодики: плавность, заполненные скачки, одна вершина во второй половине, открытый вопрос и устойчивый ответ.
  MG.theme = (r, harm, prof, tries = 40) => {
    let best = null, bs = -Infinity;
    for (let i = 0; i < tries; i++) {
      const t = draft(r, harm, prof), sc = MG.rate(t, harm, prof);
      if (sc > bs) { bs = sc; best = t; }
    }
    best.score = bs;
    return best;
  };

  function draft(r, harm, prof) {
    const form = r.weighted(prof.forms); // A — мотив, B — контраст, C — возвращение и каденция, дефис — два такта паузы
    const c0 = prof.center + r.int(-1, 1);
    const shapeA = r.weighted(SHAPES);
    const units = [];
    let a = null;
    const lastSounding = form.replace(/-+$/, '').length - 1;
    for (let u = 0; u < 4; u++) {
      const f = form[u], h0 = u * 4;
      let notes;
      if (f === '-') { units.push([]); continue; }
      if (f === 'A' && !a) {
        notes = a = freshUnit(r, harm, 0, unitRhythm(r, prof, 'qa'), prof, { center: c0, shape: shapeA, open: true });
      } else if (f === 'A') {
        notes = sequence(a, harm, h0, prof, harm[h0] !== harm[0]);
        // ответная фраза кончается иначе, чем первая; последняя — на устое
        const body = notes.filter(n => !n.pk), L = body[body.length - 1], g = govern(harm, h0, L.s, L.len), aBody = a.filter(n => !n.pk);
        if (u === lastSounding) { const t = MG.nearChordDeg(g.ch, Math.round(L.deg / 7) * 7, -1); if (Math.abs(t - L.deg) <= 3) L.deg = t; }
        else if (L.deg === aBody[aBody.length - 1].deg && units.length === 1) L.deg = MG.nearChordDeg(g.ch, L.deg + (r.chance(0.5) ? 2 : -2), 1);
      } else if (f === 'C') {
        // возвращение: такт мотива и ход к устою
        const head = a.filter(n => n.s < 14 && !n.pk);
        const rh = unitRhythm(r, Object.assign({}, prof, { ant: prof.ant * 0.6 }), 'cad', head.map(n => n.s));
        const fin = rh[rh.length - 1], g = govern(harm, h0, fin.s, fin.len);
        let end = Math.round((c0 - 2) / 7) * 7;
        if (end < prof.lo) end += 7;
        if (!MG.isChordDeg(g.ch, end)) end = MG.nearChordDeg(g.ch, end, -1);
        const seq = sequence(head, harm, h0, prof, false);
        notes = freshUnit(r, harm, h0, rh, prof, { center: seq.length ? seq[0].deg : c0, shape: shapeA, end, open: false });
        // начало — как у мотива; последние ноты вопроса ведут к устою
        const nq = notes.filter(n => n.s < 14).length;
        for (let j = 0; j < Math.min(seq.length, nq - 2); j++) if (notes[j].s === seq[j].s) notes[j].deg = seq[j].deg;
        for (let j = nq - 1, d = end; j >= Math.max(0, nq - 2); j--) {
          if (Math.abs(notes[j].deg - d) > 2 || notes[j].deg === d) notes[j].deg = d + (j === nq - 1 ? (r.chance(0.7) ? 1 : -1) : Math.sign(notes[j].deg - d) || 1);
          d = notes[j].deg;
        }
        settle(notes, harm, h0, prof);
        notes[notes.length - 1].deg = end;
      } else if (r.chance(0.45) && a.filter(n => n.s < 14 && !n.pk).length >= 3) {
        // дробление: такт мотива дважды, второй раз выше
        const head = a.filter(n => n.s < 14 && !n.pk).map(n => ({ s: n.s, len: Math.min(n.len, 16 - n.s), deg: n.deg, strong: n.strong }));
        const one = sequence(head, harm, h0, prof, true);
        const two = sequence(one.map(n => ({ ...n, deg: n.deg + r.pick([1, 2, 2]) })), harm, h0 + 2, prof, false);
        notes = one.concat(two.map(n => ({ ...n, s: n.s + 16 })));
        const L = notes[notes.length - 1];
        L.len = clampi(30 - L.s, 2, 6);
      } else {
        // контраст: другой ритм и другой контур, выше мотива
        const others = SHAPES.filter(s => s[0] !== shapeA && s[0] !== 'fall' && s[0] !== 'sawDown');
        notes = freshUnit(r, harm, h0, unitRhythm(r, prof, r.chance(0.5) ? 'qa' : 'qq'), prof,
          { center: clampi(c0 + r.int(1, 3), prof.lo, prof.hi - 1), shape: r.weighted(others), open: true, two: false });
      }
      units.push(notes);
    }
    // затакты: шагом к первой ноте следующей фразы (тема идёт по кругу); перед паузой затакта нет
    units.forEach((u, ui) => {
      const pk = u.filter(n => n.pk);
      if (!pk.length) return;
      const nx = units[(ui + 1) % 4];
      if (!nx.length || nx[0].s > 2) { units[ui] = u.filter(n => !n.pk); return; }
      const up = r.chance(0.7), t = nx[0].deg, ch = harm[Math.min(harm.length - 1, ui * 4 + 3)];
      pk.forEach((n, i) => {
        const k = pk.length - i;
        n.deg = clampi(t + (up ? -k : k), prof.lo - 1, prof.hi + 1);
        if (i === 0 && pk.length > 1 && !MG.isChordDeg(ch, n.deg) && MG.isChordDeg(ch, n.deg + (up ? -1 : 1))) n.deg += up ? -1 : 1;
      });
    });
    // по тактам; громкость: сильные доли, вершина, тише — конец фразы
    const bars = Array.from({ length: 8 }, () => []);
    let top = -Infinity;
    for (const u of units) for (const n of u) top = Math.max(top, n.deg);
    units.forEach((u, ui) => {
      for (const n of u) {
        const b = ui * 2 + (n.s >= 16 ? 1 : 0), s = n.s % 16;
        let vel = s % 8 === 0 ? 0.95 : s % 4 === 0 ? 0.86 : s % 2 === 0 ? 0.78 : 0.7;
        if (n.deg === top) vel += 0.08;
        if (n === u[u.length - 1] && n.len >= 4) vel -= 0.06;
        if (n.pk) vel -= 0.08;
        bars[b].push({ s, len: n.len, deg: n.deg, vel: Math.min(1.05, vel + (ui === 2 ? 0.04 : 0)), ch: govern(harm, ui * 4, n.s, n.len).ch });
      }
    });
    bars.form = form;
    return bars;
  }

  // Оценка темы по правилам мелодики (чем больше, тем лучше)
  MG.rate = (bars, harm, prof) => {
    const seq = [];
    const chOf = x => x.ch || harm[Math.min(harm.length - 1, x.bar * 2 + (x.s >= 8 ? 1 : 0))];
    bars.forEach((b, bi) => b.forEach(n => seq.push({ ...n, bar: bi, pos: bi * 16 + n.s })));
    if (seq.length < 6) return -100;
    let score = 0, steps = 0, reps = 0, thirds = 0, leaps = 0, unrec = 0, run = 0, maxRun = 0, lastDir = 0, repRun = 0, maxRep = 0, trill = 0, sync = 0;
    const gaps = new Set();
    for (let i = 1; i < seq.length; i++) {
      const d = seq[i].deg - seq[i - 1].deg, ad = Math.abs(d);
      if (i >= 3 && d !== 0 && seq[i].deg === seq[i - 2].deg && seq[i - 1].deg === seq[i - 3].deg) trill++; // качание между двумя нотами
      if (seq[i].pos - seq[i - 1].pos <= 8) gaps.add(seq[i].pos - seq[i - 1].pos);
      if (seq[i].s % 4 === 3 || seq[i].s % 8 === 6 || seq[i].s === 14) sync++;
      if (ad === 0) { reps++; repRun++; maxRep = Math.max(maxRep, repRun); } else repRun = 0;
      if (ad === 1) steps++;
      if (ad === 2) thirds++;
      if (ad >= 3) {
        leaps++;
        const nx = seq[i + 1];
        if (nx && nx.pos - seq[i].pos <= 8) { const d2 = nx.deg - seq[i].deg; if (d2 !== 0 && !(Math.sign(d2) === -Math.sign(d) && Math.abs(d2) <= 2)) unrec++; }
      }
      if (ad >= 6) score -= ad > 7 ? 8 : 2;
      const dir = Math.sign(d);
      if (dir && dir === lastDir) { run++; maxRun = Math.max(maxRun, run); } else if (dir) run = 1;
      if (dir) lastDir = dir;
      // тритон и септимы скачком
      const semi = Math.abs(MG.deg2midi(0, chOf(seq[i]), seq[i].deg) - MG.deg2midi(0, chOf(seq[i - 1]), seq[i - 1].deg));
      if (semi === 6 || semi === 11 || semi === 10) score -= 2.5;
    }
    const n = seq.length - 1, sr = steps / n, rr = reps / n;
    score -= Math.max(0, 0.4 - sr) * 14 + Math.max(0, sr - 0.75) * 8; // плавно, но не гамма
    score -= Math.max(0, rr - 0.16) * 26;                             // повторы — в меру
    score -= Math.max(0, maxRep - 1) * 2.5;
    score += Math.min(thirds / n, 0.25) * 6;
    score -= Math.max(0, leaps / n - 0.2) * 14 + unrec * 1.5;
    score += leaps >= 1 ? 1.2 : -1.5;                                  // хоть один скачок — событие
    score -= trill * 0.9;
    score += Math.min(gaps.size, 3) * 0.9 + Math.min(sync / n, 0.25) * 8; // ритм: разные длительности и синкопы
    score -= Math.max(0, maxRun - 5) * 1.2;
    const degs = seq.map(x => x.deg), hi = Math.max(...degs), lo = Math.min(...degs), range = hi - lo;
    score -= range < 5 ? (5 - range) * 2.5 : range > 9 ? (range - 9) * 2 : 0;
    // вершина: одна, во второй половине, не в самом конце
    const tops = seq.filter(x => x.deg === hi);
    score -= Math.max(0, tops.length - 2) * 1.5;
    const tp = tops[0].pos / 128;
    score += tp >= 0.3 && tp <= 0.85 ? 2.5 : tp < 0.12 ? -2 : 0;
    score += Math.min(new Set(degs.map(mod7)).size, 6) * 0.7;
    score += Math.min(seq.length, prof ? prof.notes[1] : 32) * 0.14; // иначе выигрывали бы темы из трёх нот
    if (prof) score -= seq.length < prof.notes[0] ? (prof.notes[0] - seq.length) * 0.5 : seq.length > prof.notes[1] ? (seq.length - prof.notes[1]) * 0.5 : 0;
    // конец: тоника или звук аккорда, долгая нота; середина — не тоника
    const L = seq[seq.length - 1];
    score += mod7(L.deg) === 0 ? 3 : 0;
    score += L.len >= 4 ? 1.5 : -2;
    const mid = seq.filter(x => x.bar < 4).pop();
    if (mid && mod7(mid.deg) === 0 && mid !== L) score -= 2;
    // ноты не из аккорда — проходящие (к ним и от них шагом), не долгие
    for (let i = 0; i < seq.length; i++) {
      const x = seq[i];
      if (MG.isChordDeg(chOf(x), x.deg)) continue;
      const a = i > 0 ? Math.abs(x.deg - seq[i - 1].deg) : 1, b = i + 1 < seq.length ? Math.abs(seq[i + 1].deg - x.deg) : 1;
      if (a > 1 || b > 1) score -= 0.8;
      if (x.len >= 3 && x.s % 8 < 6) score -= 1.5;
    }
    return score;
  };

  // Ответ аккомпанемента на паузы мелодии: там, где тема молчит два такта, — отголосок предыдущей фразы
  // (её первый такт на новых аккордах). Возвращает 8 тактов, ноты есть только в паузах темы.
  MG.respond = (r, bars, harm, prof) => {
    const out = Array.from({ length: 8 }, () => []);
    for (let u = 1; u < 4; u++) {
      if (bars[u * 2].length || bars[u * 2 + 1].length || !bars[u * 2 - 2].length) continue;
      const src = bars[u * 2 - 2].filter(n => n.s < 14).map(n => ({ s: n.s, len: Math.min(n.len, 4), deg: n.deg, strong: n.s % 8 === 0 }));
      if (src.length < 2) continue;
      const seq = sequence(src, harm, u * 4, prof, false);
      for (const n of seq) out[u * 2].push({ s: n.s, len: n.len, deg: n.deg, vel: 0.7, ch: govern(harm, u * 4, n.s, n.len).ch });
    }
    return out;
  };

  // Вариация темы для повтора: orn — вспомогательные и проходящие шестнадцатые, thin — без слабых нот,
  // tail — другое окончание фраз, lift — последняя фраза тянется вверх
  MG.varyTheme = (r, bars, harm, how) => {
    const out = bars.map(b => b.map(n => ({ ...n })));
    const chAt = (bi, s) => harm[Math.min(harm.length - 1, bi * 2 + (s >= 8 ? 1 : 0))];
    switch (how) {
      case 'orn':
        out.forEach((b, bi) => {
          for (let i = b.length - 1; i > 0; i--) {
            const p = b[i - 1], n = b[i], gap = n.s - p.s;
            if (gap < 2 || !r.chance(0.3)) continue;
            const d = n.deg - p.deg;
            const deg = Math.abs(d) === 2 ? p.deg + d / 2 : n.deg + (r.chance(0.5) ? 1 : -1);
            p.len = Math.min(p.len, gap - 1);
            b.splice(i, 0, { s: n.s - 1, len: 1, deg, vel: n.vel * 0.8, ch: chAt(bi, n.s - 1) });
          }
        });
        break;
      case 'thin':
        out.forEach((b, bi) => {
          for (let i = b.length - 1; i >= 0; i--) {
            const n = b[i];
            if (n.s % 8 !== 0 && n.len < 3 && (n.s % 4 !== 0 || r.chance(0.4)) && b.length > 1) {
              if (i > 0) b[i - 1].len = Math.min(8, b[i - 1].len + n.len);
              b.splice(i, 1);
            }
          }
          for (const n of b) if (!MG.isChordDeg(n.ch, n.deg)) n.deg = MG.nearChordDeg(n.ch, n.deg, -1);
        });
        break;
      case 'tail':
        for (const bi of [1, 5]) {
          const b = out[bi], n = b[b.length - 1];
          if (n) n.deg = MG.nearChordDeg(n.ch, n.deg + r.pick([-2, 2, 3]), 1);
        }
        break;
      case 'lift': {
        const b = out[7], n = b[b.length - 1];
        if (n) n.deg = MG.nearChordDeg(n.ch, n.deg + 4, 1);
        break;
      }
    }
    out.form = bars.form;
    return out;
  };

  // Музыкальный руководитель: громкость и плотность партий по тактам — от секции и накала игры
  MG.arrangement = (type, bar, energy) => {
    const quiet = type === 'intro' || type === 'break', lift = bar % 4 === 2, answer = bar % 4 === 1;
    return {
      drums: (quiet ? 0.7 : 0.88) + energy * 0.12,
      bass: 0.8 + energy * 0.2,
      pad: (quiet ? 1 : 0.75) * (1 - energy * 0.15),
      lead: (quiet ? 0.8 : 0.9) + energy * 0.1,
      arp: (answer ? 0.9 : 0.75) + energy * 0.2,
      stab: 0.7 + energy * 0.3,
      arpStride: energy < 0.3 ? 2 : 1,
      percussion: energy > 0.4,
      extra: energy > 0.65,
      lift: lift && energy > 0.6,
      energy,
      phrase: ['theme', 'answer', 'development', 'resolution'][bar % 4],
    };
  };

  AK.MGen = MG;
})(window.AK);
