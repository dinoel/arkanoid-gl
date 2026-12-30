// Из генератора «Композитор транса: от ночи до рассвета» (автор — тот же, что у игры). Перенесено как есть: правки — в генераторе.
// Второе поколение сочинителя: гармония, тема, контрмелодия и аранжировка. Вызывается из compose() для кодов с окончанием «-2».
// Старые коды идут прежним путём и дают прежние ноты.
const PROG2 = {
  // цифра: ступень; 'V' мажорная доминанта, 'v' она же с задержанием (сначала кварта, потом терция)
  U: [[0, 5, 2, 6, 0, 5, 3, 'v'], [5, 6, 0, 0, 5, 6, 2, 'v'], [5, 2, 6, 0, 5, 2, 6, 6], [0, 4, 5, 3, 0, 4, 5, 'v'], [3, 5, 0, 6, 3, 5, 6, 'v'], [0, 2, 6, 3, 5, 2, 6, 6], [5, 0, 6, 2, 5, 3, 0, 'v'], [5, 5, 6, 6, 0, 0, 2, 'v'], [0, 0, 5, 5, 2, 2, 6, 6], [5, 6, 0, 2, 5, 6, 3, 'v']],
  P: [[0, 0, 5, 5, 2, 2, 6, 6], [5, 5, 0, 0, 3, 3, 6, 6], [0, 0, 3, 3, 5, 5, 6, 6], [5, 5, 2, 2, 0, 0, 6, 6], [0, 0, 2, 2, 5, 5, 3, 3]],
  S: [[0, 0, 0, 0, 0, 0, 1, 0], [0, 0, 0, 0, 5, 5, 1, 1], [0, 0, 0, 0, 0, 0, 5, 1], [0, 0, 1, 1, 0, 0, 1, 0]],
  C: [[0, 0, 5, 5, 0, 0, 3, 6], [0, 0, 6, 6, 5, 5, 6, 6], [0, 0, 0, 0, 5, 5, 6, 6], [0, 5, 0, 6, 0, 5, 3, 'v']]
};
// ритмы темы: по два такта, шаги 0..31
const HOOK = [
  [0, 3, 6, 8, 11, 14, 16, 19, 22, 24, 28], [0, 6, 12, 16, 22, 28], [0, 3, 6, 10, 12, 14, 16, 19, 22, 26, 28], [0, 4, 6, 8, 12, 14, 16, 20, 22, 24], [0, 2, 4, 6, 10, 14, 16, 18, 20, 22, 26],
  [0, 8, 11, 14, 16, 24, 27, 30], [0, 3, 6, 9, 12, 14, 16, 19, 22, 25, 28], [0, 6, 8, 14, 16, 22, 24, 28], [0, 3, 8, 11, 16, 19, 24, 27], [0, 3, 6, 12, 14, 16, 19, 22, 28, 30], [0, 6, 10, 12, 16, 22, 26, 28], [0, 4, 8, 11, 14, 16, 20, 24]
];
const WIDE = [[0, 6, 12, 16, 20, 24, 28], [0, 8, 16, 24], [0, 6, 12, 16, 22], [0, 3, 6, 8, 16, 19, 22, 24], [0, 6, 8, 16, 22, 24], [0, 4, 8, 12, 16, 24], [0, 6, 12, 14, 16, 22, 28]];
const CAD = [[0, 3, 6, 8, 16], [0, 6, 12, 16], [0, 4, 8, 12, 16], [0, 3, 6, 10, 16, 24], [0, 6, 8, 14, 16], [0, 6, 12, 16, 24]];
const ACC = [1, .62, .74, .86, .70, .66, .90, .68, .92, .62, .78, .86, .70, .72, .88, .66]; // сила нот внутри такта: акценты 3+3+2

// ---------- тема: сотни вариантов, у каждого оценка по правилам, остаётся лучший
function theme2(T, r) {
  const inC = (c, m, s = 15) => (c.sus && (s & 15) < 8 ? c.susp : c.pcs).includes(((m % 12) + 12) % 12), inS = (c, m) => c.sc.includes(((m % 12) + 12) % 12), C = s => T.chords[s >> 4 & 7];
  const base = 69 + ((T.key + 3) % 12) % 7, lo = base - 6, hi = base + 13, snap = (c, m, f, s) => { for (let k = 0; k < 7; k++) { if (f(c, m - k, s)) return m - k; if (f(c, m + k, s)) return m + k; } return m; };
  const stepS = (c, m, n) => { const d = Math.sign(n); for (let k = Math.abs(n); k > 0; k--) { do m += d; while (!inS(c, m)); } return m; };
  const strong = (s, d) => s % 8 === 0 || d >= 4;
  const walk = n => { const o = [0]; let dir = r() < .55 ? 1 : -1, leap = -9; for (let i = 1; i < n; i++) { let k; if (i - leap === 1) { k = -dir; dir = k; } else { const u = r(); if (u < .10) k = 0; else if (u < .68) k = dir; else if (u < .84) { k = 2 * dir; } else { k = (r() < .5 ? 3 : 4) * (r() < .72 ? 1 : -1); dir = Math.sign(k); leap = i; } if (r() < .27) dir = -dir; } o.push(k); } return o; };
  const lay = (rh, st, mv, from) => { let m = from; return rh.map((s, i) => { const at = st + s, c = C(at), d = (rh[i + 1] ?? 32) - s; if (i) m = mv[i] ? stepS(c, m, mv[i]) : snap(c, m, inS); if (strong(at, d)) m = snap(c, m, inC, at); return { s: at, m, d }; }); };
  let best = null, bs = -1e9;
  const N = T.style === 'S' ? 800 : 1800;
  for (let q = 0; q < N; q++) {
    const rA = pick(r, HOOK), rB = r() < .5 ? pick(r, WIDE) : pick(r, HOOK.filter(x => x !== rA)), rC = pick(r, CAD), form = r() < .62 ? 'AABC' : 'ABAC';
    const mA = walk(rA.length), mB = walk(rB.length), mC = walk(rC.length), c0 = C(0), s0 = snap(c0, base + pick(r, [-3, 0, 0, 2, 5]), inC); let n = [], last = s0, seenA = 0;
    [...form].forEach((f, k) => { const rh = f === 'A' ? rA : f === 'B' ? rB : rC, st = k * 32; let mv = f === 'A' ? mA : f === 'B' ? mB : mC, fr;
      if (f === 'A') { fr = seenA ? snap(C(st), s0 + (k > 1 ? pick(r, [0, 2, 3]) : 0), inC) : s0; if (seenA++) { mv = mv.slice(); const w = Math.max(2, mv.length - 3); for (let i = w; i < mv.length; i++) if (r() < .6) mv[i] = pick(r, [-1, 1, 1, -1, 2]); } } else fr = snap(C(st), f === 'B' ? Math.max(last, base + 3) + pick(r, [0, 2, 4]) : last + pick(r, [-2, 0, 2]), inC);
      const o = lay(rh, st, mv, fr); n.push(...o); last = o.at(-1).m; });
    for (let i = 0; i < n.length; i++) n[i].d = (n[i + 1]?.s ?? 128) - n[i].s;
    // --- оценка
    let e = 0, rep = 0, leaps = 0; const ps = n.map(x => x.m), mx = Math.max(...ps), mn = Math.min(...ps), span = mx - mn;
    if (mn < lo) e -= (lo - mn) * .8; if (mx > hi) e -= (mx - hi) * 1.2; e -= span < 9 ? (9 - span) * .8 : span > 17 ? (span - 17) * .8 : 0;
    n.forEach((x, i) => { const c = C(x.s), st = strong(x.s, x.d), a = n[i - 1], b = n[i + 1], ch = inC(c, x.m, x.s); if (st && !ch) e -= 3; if (!ch && !(a && b && Math.abs(a.m - x.m) <= 2 && Math.abs(b.m - x.m) <= 2)) e -= 1.6;
      if (b) { const v = b.m - x.m, w = Math.abs(v); rep = w ? 0 : rep + 1; if (rep > 1) e -= 1.2; if (w && w <= 2) e += .22; else if (w === 6 || w === 10 || w === 11 || w > 12) e -= 3; else if (w >= 5) { leaps++; const y = n[i + 2]; if (y && Math.sign(y.m - b.m) === -Math.sign(v) && Math.abs(y.m - b.m) <= 4) e += .5; else e -= 1; } }
      if (x.m % 12 === (T.key + 11) % 12 && c.dom && b && b.m - x.m !== 1 && !(b.s >> 4 === x.s >> 4)) e -= 1; });
    const top = n.filter(x => x.m === mx), tp = top[0].s; e += top.length === 1 ? 1.6 : top.length === 2 ? .6 : -.8 * (top.length - 2); e += tp >= 56 && tp < 112 ? 3 : tp >= 48 ? 1 : -1.5; if (top[0].d >= 3) e += .8;
    const hook = n.filter(x => x.s < 16), h1 = hook.some((x, i) => i && Math.abs(x.m - hook[i - 1].m) >= 4); e += h1 ? 1.1 : 0; e -= Math.abs(leaps - 6) * .18;
    const dp = new Set(ps).size; e -= dp < 6 ? (6 - dp) * .9 : dp > 10 ? (dp - 10) * .5 : 0;
    const z = n.at(-1), zc = C(127); if (inC(zc, z.m)) e += .8; if (z.d >= 8) e += .8; const y = n.at(-2); if (y && y.m - z.m > 0 && y.m - z.m <= 2) e += .7;
    const den = n.length / 8; e -= Math.abs(den - 4.6) * .35; if (new Set(n.map(x => x.m % 12)).size < 5) e -= 1;
    if (e > bs) { bs = e; best = { n, form, e }; }
  }
  T.themeScore = bs; T.themeForm = best.form; const cut = a => Array.from({ length: 8 }, (_, b) => a.filter(x => x.s >> 4 === b).map(x => ({ s: x.s & 15, m: x.m, d: Math.min(x.d, 14) })));
  T.lead = cut(best.n);
  // тема в набросках: только опорные ноты, для первых тактов рояля
  const sk = best.n.filter(x => x.s % 16 === 0 || (x.d >= 3 && x.s % 2 === 0) || x.m === Math.max(...best.n.map(y => y.m))); sk.forEach((x, i) => { sk[i] = { ...x, d: (sk[i + 1]?.s ?? 128) - x.s }; }); T.sketch = Array.from({ length: 8 }, (_, b) => sk.filter(x => x.s >> 4 === b).map(x => ({ s: x.s & 15, m: x.m, d: x.d })));
  // тема в кульминации: долгие ноты расцвечены подхватом к следующей
  const vr = []; best.n.forEach((x, i) => { const b = best.n[i + 1]; if (x.d >= 6 && b && r() < .75) { const c = C(x.s + x.d - 1), up = b.m >= x.m ? 1 : -1; let a2 = stepS(c, b.m, -up), a1 = stepS(c, a2, -up); if (Math.abs(a1 - x.m) > 9) a1 = x.m; vr.push({ ...x, d: x.d - 4 }, { s: x.s + x.d - 4, m: a1, d: 2 }, { s: x.s + x.d - 2, m: a2, d: 2 }); } else vr.push(x); }); T.leadV = cut(vr.sort((a, b) => a.s - b.s));
}

// ---------- контрмелодия струнных: тихий голос, который идёт навстречу теме и держит терции и септимы
function counter2(T) {
  const cells = [], ps = (c, h) => { const a = []; for (let m = 57; m < 77; m++) if ((c.sus && !h ? c.susp : c.pcs).includes(m % 12)) a.push(m); return a; }, at = s => { const b = T.lead[s >> 4 & 7]; let x = null; for (const n of b) if (n.s <= (s & 15)) x = n; return x?.m ?? T.lead[(s >> 4) + 7 & 7].at(-1)?.m ?? 72; };
  for (let b = 0; b < 8; b++) for (const h of [0, 8]) cells.push({ s: b * 16 + h, c: T.chords[b] });
  let prev = new Map([[null, [0, []]]]);
  cells.forEach((q, i) => { const nx = new Map(), l = at(q.s), l0 = at(q.s - 8); for (const m of ps(q.c, q.s & 8)) { let bc = 1e9, bp = null; for (const [k, [co, path]] of prev) { const v = k == null ? 0 : m - k, w = Math.abs(v); let e = co + (k == null ? Math.abs(m - 67) * .1 : w > 7 ? 4 : w === 0 ? (q.s % 16 ? .25 : .9) : w <= 2 ? 0 : w * .22); if (v && l !== l0 && Math.sign(v) === Math.sign(l - l0)) e += .5; if (e < bc) bc = e, bp = path; } const pc = m % 12; bc += pc === l % 12 ? 1.4 : 0; bc += m > l - 3 ? 3 : 0; bc += pc === q.c.root ? .5 : pc === q.c.pcs[1] ? -.3 : 0; bc += Math.abs(m - 67) * .04; nx.set(m, [bc, [...bp, m]]); } prev = nx; });
  const [, path] = [...prev.values()].reduce((a, b) => b[0] < a[0] ? b : a), o = []; path.forEach((m, i) => { const l = o.at(-1); if (l && l.m === m && i % 8 !== 0) l.d += 8; else o.push({ s: i * 8, m, d: 8 }); }); T.counter = o;
}

// ---------- аранжировка
function arrange2(T, H) {
  const { add, near, inSc, acidM, hatP } = H, r = rng(T.seeds[5] * 29 + 11), S = T.style, melodic = S === 'U' || S === 'P', LAD = c => near(c.lad, 62) + H.arpUp;
  const FILL = ['snare', 'tom', 'gap', 'double'], fk = Array.from({ length: 24 }, () => pick(r, FILL)); let fi = 0;
  const acc = s => ACC[s & 15];
  T.secs.forEach((sec, si) => {
    const again = T.secs.slice(0, si).some(x => x.type === sec.type); // в длинной форме часть приходит второй раз и уже знакома, поэтому развивается
    const n = sec.n, ty = sec.type, nx = T.secs[si + 1], pv = T.secs[si - 1], Q = b => Math.floor(b / n * 4), half = n >> 1;
    for (let b = 0; b < n; b++) {
      const bar = sec.at + b, c = T.chords[b % 8], S0 = bar * 16, last = b === n - 1, q = Q(b), g4 = b % 4 === 3, g8 = b % 8 === 7;
      const L = new Set(); const on = (...l) => l.forEach(x => L.add(x));
      if (ty === 'intro') { on('kick', 'pad'); if (q > 0) on('hat', S === 'P' || melodic ? 'arp' : 'hat'); if (q > 1) on('clap', 'ohat', 'bass'); if (q > 2) on('perc'); if (!melodic && q > 1) on('acid'); if (melodic && q < 2) on('tease'); }
      else if (ty === 'groove') { on('kick', 'bass', 'hat', 'clap', 'ohat'); if (melodic) on('arp'); else { on('acid'); if (S === 'S' && q > 1) on('arp'); } if (q > 0) on('perc'); if (q > 1 && S !== 'S') on('gate'); if (q > 1 && melodic) on('tease'); if (q > 2) on('pad'); if (again) { L.delete('tease'); on('pad'); if (q > 1) on('pluck'); } }
      else if (ty === 'break' && again) { on('pad', 'piano', 'lh', 'str'); if (q > 0) on('choir'); if (q > 1) on(S === 'S' || S === 'C' ? 'acid' : 'arp', 'swell'); }
      else if (ty === 'break') { on('pad'); on(q < 1 ? 'pianoS' : 'piano'); if (q > 0) on('str', 'lh'); if (q > 1) on('choir'); if (q > 2) on(S === 'S' || S === 'C' ? 'acid' : 'arp', 'swell'); }
      else if (ty === 'build') { on('pad', 'lead', 'snare', 'str'); if (S !== 'C') on('arp'); if (!melodic) on('acid'); if (b < half) on('kick', 'claps'); }
      else if (ty === 'drop') { on('kick', 'bass', 'hat', 'clap', 'ohat', 'pad', 'lead'); if (S !== 'S') on('gate'); if (melodic) on('arp'); else on('acid'); if (q > 0) on('perc'); if (q > 1) on('harm', 'pluck'); if (S === 'S' && b < half) { L.delete('lead'); L.delete('harm'); } }
      else if (ty === 'peak') { on('kick', 'bass', 'hat', 'clap', 'ohat', 'ride', 'perc', 'pad', 'leadV', 'harm', 'choir', 'str'); if (S !== 'S') on('gate'); if (S !== 'C') on('arp'); if (!melodic) on('acid'); if (q > 1) on('pluck'); }
      else { on('kick', 'pad'); if (q < 3) on('hat', 'bass'); if (q < 2) on('clap', 'perc', melodic ? 'arp' : 'acid'); if (q === 0) on('ohat'); }
      const beat = /groove|drop|peak/.test(ty), fill = beat && g8 ? fk[fi++ % 24] : '', gap = ty === 'build' && last, end = gap ? 12 : 16, mini = beat && g4 && !g8, brk = beat && last && nx && (nx.type === 'break' || nx.type === 'build' || nx.type === 'peak');
      for (let s = 0; s < 16; s++) {
        const p = S0 + s, hum = .94 + .12 * r();
        if (L.has('kick') && s % 4 === 0 && !(fill === 'gap' && s >= 12) && !(fill === 'snare' && s === 12) && !(brk && s >= 12)) add(p, { l: 'kick', v: ty === 'build' ? .72 : 1, d: 1 });
        if (fill === 'double' && (s === 10 || s === 14)) add(p, { l: 'kick', v: .8, d: 1 });
        if (L.has('clap') && (s === 4 || s === 12)) add(p, { l: 'clap', v: hum, d: 1 });
        if (L.has('clap') && beat && s === 15 && b % 2) add(p, { l: 'clap', v: .22, d: 1 }); // тихий предудар
        if (L.has('claps') && s % 4 === 0) add(p, { l: 'clap', v: .6 + .4 * b / half, d: 1 });
        if (L.has('hat') && hatP[s % 4]) add(p, { l: 'hat', v: clamp(hatP[s % 4] * (s % 8 > 3 ? 1 : .84) * hum * (s % 4 === 0 ? .8 : 1), .1, 1), d: 1 });
        if (L.has('ohat') && s % 4 === 2 && !(fill && s === 14)) add(p, { l: 'ohat', v: .9 * hum, d: 1 });
        if (L.has('ride') && s % 2 === 0) add(p, { l: 'ride', v: (s % 4 ? .9 : .55) * hum, d: 1 });
        if (L.has('perc')) { const k = T.perc[s]; if (k !== '.' && !(s === 15 && b % 2)) add(p, { l: 'perc', k: k === 'h' ? 'phi' : 'plo', v: (s % 4 ? .8 : .6) * hum * (.85 + .15 * ((b * 7 + s * 5) % 3)), d: 1, r: k === 'l' && b % 4 === 3 ? .94 : 1 }); add(p, { l: 'perc', k: 'psh', v: [.34, .5, .95, .55][s % 4] * hum, d: 1 }); }
        // сбивки
        if (fill === 'snare' && s >= 10) add(p, { l: 'snare', v: .45 + .09 * (s - 10), d: 1, x: s === 15 ? 2 : 1 });
        if (fill === 'tom' && [10, 11, 12, 14, 15].includes(s)) add(p, { l: 'perc', k: 'tom', v: .75 + .05 * (s - 10), d: 1, r: [1.5, 1.33, 1.18, 1, .84][[10, 11, 12, 14, 15].indexOf(s)] });
        if (fill === 'gap' && s === 14) add(p, { l: 'snare', v: .9, d: 1, x: 1 });
        if (mini && s === 14 && b % 8 === 3) add(p, { l: 'snare', v: .4, d: 1, x: 1 });
        if (L.has('snare') && s < end) { const f = b / n, dv = f < .25 ? 8 : f < .5 ? 4 : f < .75 ? 2 : 1; if (s % dv === 0) add(p, { l: 'snare', v: .30 + .70 * (b * 16 + s) / (n * 16), d: 1, x: last ? 2 : 1, up: (b * 16 + s) / (n * 16) }); }
        // бас: в конце каждой четвёрки тактов подводит к следующему аккорду
        if (L.has('bass') && !(fill === 'gap' && s >= 12) && !(brk && s >= 12)) { const o = T.bassP[s % 4]; if (o != null) { let m = c.b + (o === 12 ? 12 : 0); const nc = T.chords[(b + 1) % 8]; if (S !== 'S' && g4 && s > 12 && nc.b !== c.b) { const up = nc.b > c.b ? 1 : -1; m = s === 15 ? inSc(nc, nc.b, -up) : s === 14 ? inSc(c, inSc(nc, nc.b, -up), -up) : m; if (Math.abs(m - c.b) > 12) m = c.b; } else if (s === 15 && T.bassP[3] === 0 && b % 2 && S !== 'S') m += 12; add(p, { l: 'bass', m, d: S === 'P' && T.bassP[3] == null ? 1.6 : .86, v: s % 4 === 1 ? .84 : s % 4 === 2 ? 1 : .94 }); } }
        if (L.has('acid') && s < end && T.acid[s]) { const x = T.acid[s], y = T.acid[(s + 1) % 16], sl = x.sl && y && s < 15; add(p, { l: 'acid', m: acidM(c, x), d: sl ? 1.05 : .62, v: x.ac ? 1 : .7, ac: x.ac, to: sl ? acidM(c, y) : null }); }
        if (L.has('arp') && s < end && T.arpP[s] != null) add(p, { l: 'arp', m: c.lad[LAD(c) + T.arpP[s]] + (ty === 'peak' && q > 1 && s % 8 === 6 ? 12 : 0), d: .9, v: acc(s) });
        if (L.has('gate')) { const gp = ty === 'peak' && q > 1 ? T.gate2 : T.gate; if (gp[s] === 'x' && !(brk && s >= 12)) add(p, { l: 'gate', ns: c.v.map(x => x + 12), d: .8, v: s % 4 === 0 ? .8 : 1 }); }
      }
      const line = (l, a, k = 1, x = {}) => a.forEach(e => { if (e.s < end) add(S0 + e.s, { l, m: e.m + (x.o || 0), d: Math.max(.6, Math.min(e.d, end - e.s) - (x.leg ? 0 : .12)), v: k * (.80 + .20 * acc(e.s)), ...x.p }); });
      const M = L.has('leadV') ? (b % 8 >= 3 || b >= 8 ? T.leadV : T.lead)[b % 8] : T.lead[b % 8];
      if (L.has('lead') || L.has('leadV')) line('lead', M, 1, { p: { hi: ty === 'peak' } });
      if (L.has('harm')) M.forEach(x => { if (x.s < end && x.d >= 2) { const lo = c.lad.filter(m => m <= x.m - 3).at(-1); if (lo) add(S0 + x.s, { l: 'lead', m: lo, d: Math.max(.6, Math.min(x.d, end - x.s) - .12), v: .5, h: 1 }); } });
      if (L.has('pluck')) line('pluck', M, .8, { o: M.some(x => x.m > 81) ? 0 : 12 });
      // намёк на тему: первые ноты крючка, дальше их разносит эхо
      if (L.has('tease') && b % 4 === 0) line('pluck', T.lead[ty === 'groove' && b % 8 === 4 ? 2 : 0].slice(0, ty === 'intro' ? 3 : 5), .85);
      if (L.has('tease') && ty === 'groove' && b % 4 === 1) line('pluck', T.lead[b % 8 === 5 ? 3 : 1].slice(0, 2), .6);
      // рояль: сначала набросок темы, потом тема целиком и ломаный аккорд левой рукой
      if (L.has('pianoS') || L.has('piano')) { const a = L.has('piano') ? M : T.sketch[b % 8]; a.forEach((x, i) => { const y = a[i + 1], w = y ? Math.abs(y.m - x.m) : 0; add(S0 + x.s, { l: 'piano', m: x.m, d: y && w <= 2 ? Math.max(1, x.d - .2) : Math.max(3, Math.min(x.d + 1, 16)), v: (L.has('piano') ? .84 : .74) * (.78 + .22 * acc(x.s)) }); }); if (q > 1) a.filter(x => x.d >= 3).forEach(x => add(S0 + x.s, { l: 'piano', m: x.m - 12, d: Math.min(x.d, 14), v: .5 })); }
      if (L.has('pianoS') && c.g !== T.chords[(b + 7) % 8].g || L.has('pianoS') && b === 0) [c.b + 12, c.b + 24, c.v[1]].forEach((m, i) => add(S0, { l: 'piano', m, d: 15, v: .46 - i * .05, lh: 1 }));
      if (L.has('lh')) { const f = c.pcs[2], th = c.pcs[1], R = c.b + 12, up = (pc, a) => { while (a % 12 !== pc) a++; return a; }, F = up(f, R + 1), O = R + 12, T3 = up(th, O + 1), pat = [R, F, O, T3, up(f, O + 1), T3, O, F]; for (let k = 0; k < 8; k++) add(S0 + k * 2, { l: 'piano', m: pat[k] + (c.sus && k < 4 && pat[k] % 12 === th ? 1 : 0), d: c.sus && k === 3 ? 2 : 5, v: (k ? .34 : .50) + (k === 4 ? .06 : 0), lh: 1 }); }
      if (L.has('swell')) line('lead', M, .55 + .1 * (b % 4), { p: { sw: 1 } });
      if (L.has('str')) for (const x of T.counter) if (x.s >> 4 === b % 8) { const hiS = ty === 'peak' ? 12 : 0, d = Math.min(x.d, (n - b) * 16 - (x.s & 15) - (ty === 'build' && n * 16 - b * 16 - (x.s & 15) <= x.d ? 4 : 0)); add(S0 + (x.s & 15), { l: 'str', ns: ty === 'break' && q < 2 && !again ? [x.m + hiS] : [x.m - 12 + hiS, x.m + hiS], d, v: ty === 'peak' ? .8 : ty === 'break' ? .7 + .3 * b / n : .7 }); }
      // долгие аккорды
      const has = (l, k) => { const y = Q(k); return k >= 0 && k < n && (l === 'pad' ? ty !== 'groove' || y > 2 || again : ty === 'peak' || (ty === 'break' && y > (again ? 0 : 1))); };
      for (const l of ['pad', 'choir']) if (L.has(l) && (!has(l, b - 1) || b % 8 === 0 || c.g !== T.chords[(b - 1) % 8].g)) {
        let k = 1; while (has(l, b + k) && (b + k) % 8 !== 0 && T.chords[(b + k) % 8].g === c.g) k++; const stop = ty === 'build' && b + k === n ? 4 : 0;
        const ns = l === 'pad' ? [c.b + 12, ...c.v, c.v9 || c.v[1] + 12] : [c.v[1], c.v[2], c.v[0] + 12].sort((a, z) => a - z), d = k * 16 - stop;
        if (c.sus && k === 1 && !stop) { add(S0, { l, ns: ns.map(m => m % 12 === c.pcs[1] ? m + 1 : m), d: 8, v: 1 }); add(S0 + 8, { l, ns, d: 8, v: 1 }); } else add(S0, { l, ns, d, v: 1 }); // задержание: кварта разрешается в терцию
      }
      // пока аккорд с задержанием, все быстрые партии тоже играют кварту вместо терции
      if (c.sus) for (let s = 0; s < 8; s++) for (const e of T.ev[S0 + s]) { const f = m => m % 12 === c.pcs[1] ? m + 1 : m; if (e.l === 'arp' || e.l === 'acid' || e.h) { e.m = f(e.m); } else if (e.l === 'gate') e.ns = e.ns.map(f); }
      // стыки
      const fx = (k, v, d, at = 0) => add(S0 + at, { l: 'fx', k, v, d });
      if (b === 0 && !/intro|build/.test(ty)) fx('crash', ty === 'outro' ? .7 : 1, 16);
      if (b && b % 8 === 0 && beat) fx('crash', .62, 16);
      if (b === 0 && /break|drop|peak/.test(ty)) fx('boom', ty === 'peak' ? .6 : 1, 12);
      if (b === 0 && /groove|break|drop|peak|outro/.test(ty)) fx('down', ty === 'break' ? 1 : .8, ty === 'break' ? 48 : 32);
      if (b === 0 && ty === 'build') fx('rise', 1, n * 16 - 4);
      if (beat && nx && b === n - 4) fx('lift', nx.type === 'break' ? .7 : .9, 64);
      if (ty === 'break' && b === n - 4) fx('lift', .8, 64);
      if (last && nx && nx.type !== 'build') fx(ty === 'build' ? 'revv' : 'rev', 1, 16);
      if (beat && g8 && !last) fx('rev', .6, 16);
    }
  });
}
if (typeof module !== 'undefined') module.exports = { theme2, counter2, arrange2, PROG2 };
