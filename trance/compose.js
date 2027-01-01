// Из генератора «Композитор транса: от ночи до рассвета» (автор — тот же, что у игры). Перенесено как есть: правки — в генераторе.
// Сочинитель: из короткого кода трека выводит аккорды, партии и аранжировку.
// Чистые функции, звука и экрана здесь нет. Результат: объект T со списком событий T.ev[шаг].
const rng = seed => { let a = (seed * 2654435761) >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const pick = (r, a) => a[Math.floor(r() * a.length)];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const MINOR = [0, 2, 3, 5, 7, 8, 10], PHRYG = [0, 1, 3, 5, 7, 8, 10];
const LET = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], LPC = [0, 2, 4, 5, 7, 9, 11], RU = ['до', 'ре', 'ми', 'фа', 'соль', 'ля', 'си'];
// Тоника каждой тональности: [буква, знак]
const ROOTS = [[0, 0], [0, 1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [6, -1], [6, 0]];
const accS = a => a > 0 ? '♯'.repeat(a) : '♭'.repeat(-a);
const accR = a => ['', '-диез', '-дубль-диез'][a] ?? (a === -1 ? '-бемоль' : '-дубль-бемоль');

const STYLES = {
  U: { name: 'Аплифтинг', bpm: 138, about: 'Светлый и быстрый, с большой мелодией и долгим подъёмом', keys: [9, 4, 11, 6, 2, 7, 5],
    prog: [[0, 5, 2, 6], [5, 6, 0, 0], [0, 5, 3, 4], [5, 2, 6, 0], [0, 2, 6, 3], [5, 6, 0, 2], [0, 6, 5, 6], [3, 5, 0, 6]] },
  P: { name: 'Прогрессив', bpm: 130, about: 'Ровнее и медленнее, аккорды держатся по два такта', keys: [9, 0, 5, 7, 2, 4],
    prog: [[0, 0, 5, 5], [0, 5, 0, 6], [0, 3, 5, 6], [5, 5, 0, 6], [0, 2, 5, 6], [0, 5, 2, 3]] },
  S: { name: 'Пси-транс', bpm: 144, about: 'Почти один аккорд, плотный бас и булькающий фильтр', keys: [4, 5, 6, 7, 2, 9],
    prog: [[0, 0, 0, 0], [0, 0, 1, 0], [0, 0, 5, 1], [0, 0, 0, 1]] },
  C: { name: 'Эйсид 90-х', bpm: 136, about: 'Прямая бочка и кислотная линия в духе TB-303', keys: [9, 7, 4, 0, 2, 5],
    prog: [[0, 5, 6, 0], [0, 6, 5, 5], [0, 3, 6, 2], [0, 0, 5, 6], [0, 5, 0, 6]] }
};
const ROLE = { 0: 'Тоника: точка покоя, сюда всё возвращается', 1: 'Пониженная вторая ступень: тревожный сосед тоники', 2: 'Третья ступень: светлый мажор, родственник тоники', 3: 'Четвёртая ступень: мягкий шаг в сторону от дома', 4: 'Пятая ступень: тянет обратно к тонике', 5: 'Шестая ступень: тёплый мажор, гармония раскрывается', 6: 'Седьмая ступень: подталкивает к следующему аккорду' };

const SECN = {
  intro: ['Вступление', 'Бочка и далёкий пэд. Начало нарочно пустое: диджею нужно место, чтобы свести трек с предыдущим.'],
  groove: ['Грув', 'Бочка бьёт в долю, бас заполняет промежутки между ударами. На этой сцепке держится весь транс.'],
  break: ['Брейкдаун', 'Бочка и бас ушли, остались гармония и мелодия. Самое тихое и самое лиричное место трека.'],
  build: ['Подъём', 'Дробь учащается, шум ползёт вверх, фильтры открываются. Всё это обещает возвращение бочки.'],
  drop: ['Дроп', 'Бочка и бас вернулись, и поверх них основная тема трека. Ради этого места всё и затевалось.'],
  peak: ['Кульминация', 'Тот же дроп, но плотнее: добавлены райд и верхние голоса. Громче в этом треке уже не будет.'],
  outro: ['Выход', 'Слои уходят один за другим, остаётся ритм. Поверх него можно вводить следующий трек.']
};
const FORMS = [
  [['intro', 8], ['groove', 16], ['break', 16], ['build', 8], ['drop', 16], ['peak', 16], ['outro', 8]],
  [['intro', 16], ['groove', 32], ['break', 16], ['build', 8], ['drop', 32], ['groove', 16], ['break', 16], ['build', 8], ['drop', 16], ['peak', 16], ['outro', 16]]
];
// Когда слой звучит внутри части: доли её длины [от, до]
const PLAN = {
  intro: { kick: [0, 1], hat: [.25, 1], ohat: [.5, 1], clap: [.5, 1], bass: [.5, 1], pad: [0, 1], arp: [.5, 1] },
  groove: { kick: [0, 1], hat: [0, 1], ohat: [0, 1], clap: [0, 1], perc: [.25, 1], bass: [0, 1], arp: [0, 1], gate: [.5, 1] },
  break: { pad: [0, 1], pluck: [0, 1], choir: [.5, 1], arp: [.5, 1] },
  build: { pad: [0, 1], lead: [0, 1], arp: [0, 1], snare: [0, 1] },
  drop: { kick: [0, 1], hat: [0, 1], ohat: [0, 1], clap: [0, 1], perc: [.5, 1], bass: [0, 1], lead: [0, 1], gate: [0, 1], arp: [0, 1], pad: [0, 1] },
  peak: { kick: [0, 1], hat: [0, 1], ohat: [0, 1], clap: [0, 1], ride: [0, 1], perc: [0, 1], bass: [0, 1], lead: [0, 1], gate: [0, 1], arp: [0, 1], pad: [0, 1], choir: [0, 1] },
  outro: { kick: [0, 1], hat: [0, .75], perc: [0, .5], clap: [0, .5], bass: [0, .75], arp: [0, .5], pad: [0, 1] }
};
const TWEAK = {
  U: {},
  P: { groove: { pluck: [.5, 1], gate: null }, intro: { arp: [.25, 1] } },
  S: { intro: { bass: [.25, 1], arp: null, acid: [.5, 1] }, groove: { gate: null, arp: [.5, 1], acid: [0, 1] }, break: { acid: [.5, 1] }, build: { acid: [0, 1] }, drop: { gate: null, acid: [0, 1], lead: [.5, 1] }, peak: { gate: null, acid: [0, 1] }, outro: { arp: null, acid: [0, .5] } },
  C: { intro: { arp: null, acid: [.5, 1] }, groove: { arp: null, acid: [0, 1] }, break: { arp: null, acid: [.75, 1] }, build: { acid: [0, 1], arp: null }, drop: { arp: null, acid: [0, 1] }, peak: { acid: [0, 1] }, outro: { arp: null, acid: [0, .75] } }
};

const CELLS = [[0, 3, 6, 8, 11, 14], [0, 3, 6, 10, 12, 14], [0, 2, 3, 6, 8, 11, 14], [0, 4, 6, 8, 12, 14], [0, 3, 6, 9, 12, 14], [0, 3, 6, 8, 10, 12, 14], [0, 3, 6, 9, 12]];
const LONGC = [[0, 6, 12], [0, 8, 14], [0, 6, 8], [0, 3, 6]];
const BASSP = {
  U: [['катящийся', [null, 0, 0, 0]], ['катящийся с октавой', [null, 0, 0, 12]], ['галоп', [null, 0, 12, 0]]],
  P: [['офбит', [null, null, 0, null]], ['офбит с подхватом', [null, null, 0, 0]], ['качающийся', [null, 0, null, 0]]],
  S: [['пси-бас', [null, 0, 0, 0]]],
  C: [['офбит', [null, null, 0, null]], ['октавный', [null, null, 0, 12]], ['катящийся', [null, 0, 0, 0]]]
};
const ARPS = [
  ['вверх по аккорду', [0, 1, 2, 3, 4, 5, 3, 4, 0, 1, 2, 3, 4, 5, 6, 5]],
  ['вверх и вниз', [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 5, 4, 3, 2]],
  ['по три ноты поверх четырёх долей', [0, 2, 4, 0, 2, 4, 0, 2, 4, 0, 2, 4, 0, 2, 4, 5]],
  ['от нижней ноты вверх скачками', [0, 3, 0, 4, 0, 5, 0, 4, 0, 3, 0, 4, 0, 5, 0, 6]],
  ['с паузами', [0, null, 2, 3, null, 2, 4, null, 3, null, 2, 5, null, 4, 3, null]],
  ['сверху вниз', [5, 4, 3, 2, 4, 3, 2, 1, 5, 4, 3, 2, 6, 5, 4, 2]]
];
const GATES = ['x.xx.xx.x.xx.xx.', 'x..x..x.x..x..x.', 'xx.xx.xxx.xx.xx.', '..x...x...x...x.', 'x.x.xx.xx.x.xx.x'];
const HATS = [[.5, .25, .35, .25], [.6, .2, 0, .3], [.45, .3, .5, .3], [.5, 0, .4, .35]];

// перкуссия: какой удар на каком шаге; последний шаг такта играется через раз
const PERCS = ['..h...l.h..l..h.', 'h..l..h...h.l.l.', '..hl..h..lh...l.', '.l.h.l..h..l.h..', '..h..h.l..h.l..h'];

const PARTS = ['chords', 'lead', 'bass', 'arp', 'acid', 'drums'];
const SEEDN = 36 ** 3;
const rnd = () => Math.floor(Math.random() * SEEDN);
const mkCode = p => `${p.style}${p.key.toString(12)}${p.form}${p.bpm}-${p.seeds.map(s => s.toString(36).padStart(3, '0')).join('')}${p.v === 2 ? '-2' : ''}`; // «-2»: второе поколение сочинителя
function parseCode(c) {
  const m = /^\s*([UPSC])([0-9ab])([01])(\d{3})-([0-9a-z]{18})(-2)?\s*$/i.exec(c || '');
  if (!m || +m[4] < 120 || +m[4] > 155) return null;
  return { style: m[1].toUpperCase(), key: parseInt(m[2], 12), form: +m[3], bpm: +m[4], seeds: m[5].toLowerCase().match(/.{3}/g).map(x => parseInt(x, 36)), v: m[6] ? 2 : 1 };
}
const newParams = (style, form = 0) => ({ style, key: pick(Math.random, STYLES[style].keys), form, bpm: STYLES[style].bpm, seeds: PARTS.map(rnd), v: 2 });

const NOUN = [['рассвет', 0], ['горизонт', 0], ['прилив', 0], ['маяк', 0], ['перелёт', 0], ['орбита', 1], ['гроза', 1], ['волна', 1], ['высота', 1], ['пустыня', 1], ['солнце', 2], ['небо', 2], ['море', 2], ['сияние', 2], ['эхо', 2]];
const ADJ = [['Северный', 'Северная', 'Северное'], ['Далёкий', 'Далёкая', 'Далёкое'], ['Тихий', 'Тихая', 'Тихое'], ['Последний', 'Последняя', 'Последнее'], ['Хрустальный', 'Хрустальная', 'Хрустальное'], ['Бесконечный', 'Бесконечная', 'Бесконечное'], ['Стеклянный', 'Стеклянная', 'Стеклянное'], ['Полярный', 'Полярная', 'Полярное'], ['Утренний', 'Утренняя', 'Утреннее'], ['Ночной', 'Ночная', 'Ночное'], ['Солёный', 'Солёная', 'Солёное'], ['Невесомый', 'Невесомая', 'Невесомое']];

function compose(code) {
  const p = parseCode(code), st = STYLES[p.style], scale = p.style === 'S' ? PHRYG : MINOR;
  const R = p.seeds.map(rng);
  const T = { code, ...p, st, spb: 60 / p.bpm, step: 15 / p.bpm };
  // --- имена нот в тональности
  const [rl, ra] = ROOTS[p.key], spell = {};
  const put = (pc, l, a) => { spell[pc] = { l, a, n: LET[l] + accS(a), ru: RU[l] + accR(a) }; };
  for (let i = 0; i < 12; i++) { const k = LPC.indexOf(i); k >= 0 ? put(i, k, 0) : put(i, LPC.indexOf(i - 1), 1); }
  scale.forEach((s, i) => { const l = (rl + i) % 7, pc = (p.key + s) % 12; put(pc, l, (pc - LPC[l] + 18) % 12 - 6); });
  T.pc = m => spell[((m % 12) + 12) % 12];
  T.nn = m => { const s = T.pc(m); return s.n + (Math.floor((m - s.a) / 12) - 1); };
  T.nr = m => `${T.nn(m)} (${T.pc(m).ru})`;
  T.keyName = T.pc(p.key).ru + (p.style === 'S' ? ', фригийский лад' : ' минор');
  // --- аккорды
  const four = pick(R[0], st.prog), hold = p.style === 'P' || (p.style === 'U' && R[0]() < .5);
  const turn = p.style === 'S' ? four[3] : pick(R[0], [four[3], 6, 4, four[3]]);
  const V2 = p.v === 2, degs2 = V2 && pick(rng(p.seeds[0] * 13 + 5), PROG2[p.style]);
  const degs = V2 ? degs2 : hold ? four.flatMap(d => [d, d]) : [...four, ...four.slice(0, 3), turn];
  const mk = dg => { const sus = dg === 'v', deg = sus || dg === 'V' ? 4 : dg;
    const root = (p.key + scale[deg]) % 12, at = k => (p.key + scale[(deg + k) % 7]) % 12;
    const iv = k => (at(k) - root + 12) % 12;
    let t = iv(2); const f = iv(4), dom = V2 ? dg !== deg : p.style === 'U' && deg === 4;
    if (dom) { t = 4; put((root + 4) % 12, (rl + 6) % 7, ra + ((p.key + 11) % 12 - LPC[(rl + 6) % 7] + 18) % 12 - 6 - ra); }
    const pcs = [root, (root + t) % 12, (root + f) % 12], nine = p.style === 'P' && iv(1) === 2;
    const q = f === 6 ? 'dim' : t === 3 ? 'm' : '';
    return { deg, root, sus, pcs, nine: nine ? (root + 2) % 12 : null, dom, name: T.pc(root).n + q + (nine ? '(add9)' : ''), full: T.pc(root).ru + (q === 'm' ? ' минор' : q ? ' уменьшённый' : ' мажор') + (nine ? ' с добавленной ноной' : ''), sc: scale.map((s, i) => (p.key + (dom && i === 6 ? 11 : s)) % 12) };
  };
  T.chords = degs.map(mk);
  if (V2) T.chords.forEach(c => { c.susp = [c.pcs[0], (c.root + 5) % 12, c.pcs[2]]; });
  let g = -1; T.chords.forEach((c, i) => { if (!i || c.deg !== T.chords[i - 1].deg) g++; c.g = g; });
  let prev = null;
  T.chords.forEach(c => {
    let best = null, bc = 1e9;
    for (let b = 53; b < 66; b++) if (c.pcs.includes(b % 12)) {
      const v = [b]; let m = b; while (v.length < 3) { m++; if (c.pcs.includes(m % 12)) v.push(m); }
      const cost = prev ? v.reduce((s, x, i) => s + Math.abs(x - prev[i]), 0) + Math.abs(v[1] - 62) * .15 : Math.abs(v[1] - 62);
      if (cost < bc) bc = cost, best = v;
    }
    prev = c.v = best;
    c.lad = []; for (let m = 48; m < 100; m++) if (c.pcs.includes(m % 12)) c.lad.push(m);
    let r = 29; while (r % 12 !== c.root) r++; c.b = r;
    if (c.nine != null) { let m = V2 ? c.v[2] + 1 : c.v[0] + 2; while (m % 12 !== c.nine) m++; c.v9 = m; }
  });
  const inSc = (c, m, d) => { do m += d; while (!c.sc.includes((m + 120) % 12)); return m; };
  const near = (lad, m) => lad.reduce((b, x, i) => Math.abs(x - m) < Math.abs(lad[b] - m) ? i : b, 0);
  // --- мелодия: мотивы A, B, C и концовка D, собранные как A B A C / A B A D
  const r1 = R[1], rA = pick(r1, CELLS), rB = pick(r1, CELLS.filter(x => x !== rA)), rC = pick(r1, LONGC), rD = pick(r1, [[0, 8], [0, 6, 8], [0]]);
  const motif = cells => { let k = pick(r1, [0, 1, 2]), same = 0; return cells.map((s, i) => { if (i) { let d = pick(r1, [-1, -1, -1, 1, 1, 1, 0, 2]); if (!d && same++) d = 1; k = clamp(k + d, -1, 4); if (k === 4) k = 3; } return { s, k, n: i && s % 8 !== 0 && r1() < .45 ? 1 : 0 }; }); };
  const M = { A: motif(rA), B: motif(rB), C: motif(rC), D: motif(rD) };
  if (V2) { theme2(T, rng(p.seeds[1] * 7 + 1)); counter2(T); }
  const base = 69 + ((p.key + 3) % 12) % 7 - 1;
  T.form8 = 'ABACABAD';
  if (!V2) T.lead = [...T.form8].map((f, b) => {
    const c = T.chords[b], i0 = near(c.lad, base + (b > 3 ? 3 : 0)), mo = M[f];
    const o = mo.map((x, i) => ({ s: x.s, m: c.lad[clamp(i0 + x.k, 0, c.lad.length - 1)], d: Math.min((mo[i + 1]?.s ?? 16) - x.s, 8) }));
    // проходящие ноты: соседняя ступень рядом со следующей нотой, со стороны предыдущей
    mo.forEach((x, i) => { if (x.n) { const to = o[i + 1]?.m ?? o[i].m, fr = o[i - 1].m; o[i].m = inSc(c, to, fr > to || (fr === to && i % 2) ? 1 : -1); } });
    o.forEach(x => { while (x.m > 86) x.m -= 12; while (x.m < 62) x.m += 12; });
    return o;
  });
  // --- бас, арпеджио, гейт, хэты, эйсид
  [T.bassName, T.bassP] = pick(R[2], BASSP[p.style]);
  [T.arpName, T.arpP] = pick(R[3], ARPS); const arpUp = R[3]() < .5 ? 0 : 1;
  T.gate = pick(R[5], GATES); const hatP = pick(R[5], HATS);
  const rp = rng(p.seeds[5] * 17 + 3); T.perc = pick(rp, PERCS); T.gate2 = pick(rp, GATES.filter(x => x !== T.gate)); // отдельный генератор, чтобы старые коды треков звучали теми же нотами
  const r4 = R[4]; T.acid = [];
  for (let s = 0; s < 16; s++) T.acid.push(r4() < .74 || !s ? { o: pick(r4, ['r', 'r', 'r', 'o', 'o', 't', 'f', 's']), ac: r4() < .32, sl: r4() < .26 } : null);
  const acidM = (c, x) => { const b = c.b + 12; return x.o === 'r' ? b : x.o === 'o' ? b + 12 : x.o === 't' ? b + (c.pcs[1] - c.root + 12) % 12 : x.o === 'f' ? b + (c.pcs[2] - c.root + 12) % 12 : inSc(c, b + 12, -1); };
  // --- план частей
  let at = 0; T.secs = FORMS[p.form].map(([type, n]) => { const s = { type, n, at, name: SECN[type][0], why: type === 'drop' && p.style === 'S' ? 'Бочка и бас вернулись, поверх них крутится эйсид-линия. Мелодия вступит во второй половине.' : SECN[type][1] }; at += n; return s; });
  if (V2) { const rt = rng(p.seeds[1] * 3 + p.seeds[3] + 5); T.tone = [rt(), rt()].map(x => Math.round(x * 10) / 10); }
  if (V2) for (const s of T.secs) { if (s.type === 'break') s.why = 'Бочка и бас ушли. Рояль сначала намекает на тему, потом играет её целиком, за ним вступают струнные и хор.'; if (s.type === 'peak') s.why = 'Тот же дроп, но плотнее: добавлены райд, струнные и хор, а долгие ноты темы расцвечены. Громче в этом треке уже не будет.'; }
  T.bars = at; T.total = at * 16; T.sec = at * 16 * T.step;
  T.secAt = bar => T.secs.findLast(s => s.at <= bar);
  T.ev = Array.from({ length: T.total }, () => []);
  const add = (st, e) => { if (st < T.total) T.ev[st].push(e); };
  if (V2) arrange2(T, { add, near, inSc, acidM, hatP, arpUp }); else T.secs.forEach((sec, si) => {
    const pl = { ...PLAN[sec.type], ...TWEAK[p.style][sec.type] }, n = sec.n, nx = T.secs[si + 1];
    for (let b = 0; b < n; b++) {
      const bar = sec.at + b, c = T.chords[b % 8], S0 = bar * 16, last = b === n - 1;
      const on = l => pl[l] && b >= Math.round(pl[l][0] * n) && b < Math.round(pl[l][1] * n);
      const onAt = (l, k) => pl[l] && k >= Math.round(pl[l][0] * n) && k < Math.round(pl[l][1] * n);
      const fill = b % 8 === 7 && on('clap') && sec.type !== 'intro', gap = sec.type === 'build' && last, end = gap ? 12 : 16;
      for (let s = 0; s < 16; s++) {
        const q = S0 + s;
        if (on('kick') && s % 4 === 0 && !(fill && s === 12)) add(q, { l: 'kick', v: 1, d: 1 });
        if (on('clap') && (s === 4 || s === 12 || (fill && s > 13))) add(q, { l: 'clap', v: s > 13 ? .7 : 1, d: 1 });
        if (on('hat') && hatP[s % 4]) add(q, { l: 'hat', v: hatP[s % 4] * (s % 8 > 3 ? 1 : .85), d: 1 });
        if (on('ohat') && s % 4 === 2) add(q, { l: 'ohat', v: .9, d: 1 });
        if (on('perc')) { const k = T.perc[s]; if (k !== '.' && !(s === 15 && b % 2)) add(q, { l: 'perc', k: k === 'h' ? 'phi' : 'plo', v: (s % 4 ? .8 : .6) * (.85 + .15 * ((b * 7 + s * 5) % 3)), d: 1, r: k === 'l' && b % 4 === 3 ? .94 : 1 }); if (s % 4 === 3 || s % 8 === 5) add(q, { l: 'perc', k: 'psh', v: s % 8 === 3 ? .9 : .6, d: 1 }); }
        if (on('ride') && s % 2 === 0) add(q, { l: 'ride', v: s % 4 ? .9 : .5, d: 1 });
        if (on('snare') && s < end) {
          const f = b / n, div = f < .5 ? 4 : f < .75 ? 2 : 1;
          if (s % div === 0) add(q, { l: 'snare', v: .3 + .7 * (b * 16 + s) / (n * 16), d: 1, x: last ? 2 : 1 });
        }
        if (on('bass')) {
          const o = T.bassP[s % 4];
          if (o != null && !(fill && s > 13)) { const up = o === 12 || (s === 15 && T.bassP[3] === 0 && b % 2 === 1 && p.style !== 'S'); add(q, { l: 'bass', m: c.b + (up ? 12 : 0), d: p.style === 'P' && T.bassP[3] == null ? 1.6 : .85, v: s % 4 === 1 ? .85 : 1 }); }
        }
        if (on('acid') && s < end && T.acid[s]) {
          const x = T.acid[s], y = T.acid[(s + 1) % 16], sl = x.sl && y && s < 15;
          add(q, { l: 'acid', m: acidM(c, x), d: sl ? 1.05 : .62, v: x.ac ? 1 : .7, ac: x.ac, to: sl ? acidM(c, y) : null });
        }
        if (on('arp') && s < end && T.arpP[s] != null) { const i0 = near(c.lad, 62) + arpUp; add(q, { l: 'arp', m: c.lad[i0 + T.arpP[s]], d: .9, v: s % 4 === 0 ? 1 : .75 }); }
        if (on('gate') && T.gate[s] === 'x') add(q, { l: 'gate', ns: c.v.map(x => x + 12), d: .8, v: s % 4 === 0 ? .8 : 1 });
      }
      const mel = (l, k = 1) => T.lead[b % 8].forEach(x => { if (x.s < end) add(S0 + x.s, { l, m: x.m, d: Math.max(.6, Math.min(x.d, end - x.s) - .15), v: k * (x.s % 8 === 0 ? 1 : .88), hi: sec.type === 'peak' }); });
      // второй голос: ближайший снизу звук аккорда, только под долгими нотами и только во второй половине дропа и в кульминации
      if (on('lead') && (sec.type === 'peak' || (sec.type === 'drop' && b >= n / 2))) T.lead[b % 8].forEach(x => { if (x.s < end && x.d >= 2) { const lo = c.lad.filter(m => m <= x.m - 3).at(-1); if (lo) add(S0 + x.s, { l: 'lead', m: lo, d: Math.max(.6, Math.min(x.d, end - x.s) - .15), v: .46, h: 1 }); } });
      if (on('lead')) mel('lead');
      if (on('pluck')) mel('pluck');
      // длинные аккорды: новый только при смене гармонии
      for (const l of ['pad', 'choir']) if (on(l) && (!onAt(l, b - 1) || b % 8 === 0 || c.g !== T.chords[(b - 1) % 8].g)) {
        let k = 1; while (onAt(l, b + k) && (b + k) % 8 !== 0 && T.chords[(b + k) % 8].g === c.g) k++;
        const stop = sec.type === 'build' && b + k === n ? 4 : 0;
        const ns = l === 'pad' ? [c.b + 12, ...c.v, ...(c.v9 ? [c.v9] : [])] : [c.v[1], c.v[2], c.v[0] + 12].sort((a, z) => a - z);
        add(S0, { l, ns, d: k * 16 - stop, v: 1 });
      }
      // эффекты на стыках
      if (b === 0 && sec.type !== 'intro' && sec.type !== 'build') add(S0, { l: 'fx', k: 'crash', v: sec.type === 'outro' ? .6 : 1, d: 16 });
      if (b === 8 && (sec.type === 'drop' || sec.type === 'peak')) add(S0, { l: 'fx', k: 'crash', v: .7, d: 16 });
      if (b === 0 && /break|drop|peak/.test(sec.type)) add(S0, { l: 'fx', k: 'boom', v: sec.type === 'break' ? 1 : .7, d: 12 });
      if (b === 0 && /break|drop|peak|outro/.test(sec.type)) add(S0, { l: 'fx', k: 'down', v: sec.type === 'outro' ? .7 : 1, d: sec.type === 'break' ? 48 : 32 });
      if (b === 0 && sec.type === 'build') add(S0, { l: 'fx', k: 'rise', v: 1, d: n * 16 - 2 });
      if (last && nx && nx.type !== 'build') add(S0, { l: 'fx', k: 'rev', v: .9, d: 16 });
    }
  });
  T.act = Array.from({ length: T.bars }, () => new Set());
  T.ev.forEach((a, i) => a.forEach(e => { const b0 = i >> 4, b1 = Math.min(T.bars - 1, Math.ceil((i + e.d) / 16) - 1); for (let b = b0; b <= Math.max(b0, b1); b++) T.act[b].add(e.l); }));
  // холмы: плотность ритма, движения и гармонии по тактам
  const W = [{ kick: .5, clap: .15, hat: .12, ohat: .13, ride: .1, perc: .08, snare: .3 }, { bass: .5, arp: .3, acid: .3 }, { pad: .25, pluck: .3, piano: .35, str: .15, choir: .15, gate: .2, lead: .5 }];
  T.hill = W.map(w => T.act.map(a => Math.min(1, Object.entries(w).reduce((s, [l, v]) => s + (a.has(l) ? v : 0), 0))));
  const rn = rng(p.seeds[0] * 31 + 7), no = pick(rn, NOUN); T.name = pick(rn, ADJ)[no[1]] + ' ' + no[0];
  return T;
}
// Автоматизация 0..1: как открыты фильтры и поднят ли срез низов
function autom(T, step) {
  const bar = step >> 4, sec = T.secAt(bar), f = (step - sec.at * 16) / (sec.n * 16), L = (a, b) => a + (b - a) * f, w = Math.sin(step / 16 * Math.PI / 8 * 2);
  // bas: яркость баса, wet: насколько тонут в зале мелодия и рояль, lvl: общая громкость части
  switch (sec.type) {
    case 'intro': return { arp: L(.1, .38), pad: L(.2, .38), acid: L(.05, .3), bas: L(.1, .32), lead: .8, hp: 0, wet: .5, lvl: .97 };
    case 'groove': return { arp: L(.3, .75), pad: .4, acid: clamp(L(.15, .7) + .12 * w, 0, 1), bas: L(.32, .66), lead: .8, hp: 0, wet: .2, lvl: L(.86, .92) };
    case 'break': return { arp: L(.05, .45), pad: L(.24, .58), acid: L(0, .35), bas: .3, lead: f < .75 ? .1 : L(-.95, .36), hp: 0, lvl: .84, wet: .8 };
    case 'build': return { lvl: L(.84, .97), arp: L(.4, 1), pad: L(.5, 1), acid: L(.3, 1), bas: .5, lead: L(.22, .95), hp: Math.max(0, L(-.6, 1)), wet: L(.8, .3) };
    case 'drop': return { arp: .85, pad: .5, acid: clamp(.6 + .25 * w, 0, 1), bas: L(.70, .80), lead: .93, hp: 0, wet: 0 };
    case 'peak': return { arp: 1, pad: .6, acid: clamp(.75 + .25 * w, 0, 1), bas: .92, lead: 1, hp: 0, wet: 0 };
    default: return { arp: L(.8, .1), pad: L(.5, .2), acid: L(.6, .1), bas: L(.7, .1), lead: .5, hp: 0, wet: .4 };
  }
}
const cutHz = x => 220 * 2 ** (x * 5.8);
if (typeof module !== 'undefined' && typeof PROG2 === 'undefined') Object.assign(globalThis, { rng, pick, clamp });
if (typeof module !== 'undefined') module.exports = { compose, parseCode, mkCode, newParams, autom, cutHz, STYLES, PARTS, ROOTS };
