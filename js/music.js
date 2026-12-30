'use strict';
// Дирижёр: играет партитуры (score.js) оркестром (orchestra.js) и следит за игрой.
// Пьеса идёт по кругу кусками A, B, C; что в ней звучит, решает накал: море даёт основу (чем дальше уровень, тем полнее
// оркестр), игра добавляет своё — комбо, мультимяч, бонусы. Партии входят и уходят только на границе двух тактов.
// Музыка моря не начинается заново на каждом уровне: на карточке между уровнями она уходит под воду и тихо ждёт, а с
// новым уровнем выныривает. Босс и другое море — новая пьеса: старая гаснет, новая вступает.
(function (AK) {
  const { U } = AK, O = AK.Orchestra, SCORE = AK.Score, BANK = AK.MBank;
  const M = {};
  const MAJOR = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // ключевые знаки: минорный ключ — по параллельному мажору
  const REL_MAJOR = { Cm: 'Eb', Dm: 'F', Em: 'G', Fm: 'Ab', Gm: 'Bb', Am: 'C', Bm: 'D' };
  const SHARPS = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, F: -1, Bb: -2, Eb: -3, Ab: -4 };
  const pcOf = s => MAJOR[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0);

  // ---------- Чтение партитуры ----------
  function keySig(k) {
    const major = REL_MAJOR[k] || k, n = SHARPS[major], sig = {};
    for (let i = 0; i < Math.abs(n); i++) sig[(n > 0 ? 'FCGDAEB' : 'BEADGCF')[i]] = n > 0 ? 1 : -1;
    const tonic = (pcOf(major) + 12) % 12;
    return { sig, tonic, scale: [0, 2, 4, 5, 7, 9, 11].map(x => (x + tonic) % 12) };
  }
  // Мелодия в ABC → [{ s: шаг от начала куска, d: длина, m: нота }]
  const abc = M.abc = (text, sig, bar) => {
    const out = [];
    text.split('|').forEach((b, bi) => {
      let at = bi * bar, tie = null;
      for (const tok of b.match(/(\^|_|=)?([A-Ga-gz])([',]*)(\d*)(-?)/g) || []) {
        const x = tok.match(/(\^|_|=)?([A-Ga-gz])([',]*)(\d*)(-?)/), d = +(x[4] || 1);
        if (x[2] !== 'z') {
          const L = x[2].toUpperCase();
          let m = 60 + MAJOR[L] + (x[2] === L ? 0 : 12) + (x[1] ? { '^': 1, _: -1, '=': 0 }[x[1]] : sig[L] || 0);
          for (const c of x[3]) m += c === "'" ? 12 : -12;
          const last = out[out.length - 1];
          if (last && last.tie && last.m === m) { last.d += d; last.tie = !!x[5]; } else out.push({ s: at, d, m, tie: !!x[5] });
        }
        at += d; tie = tok;
      }
      if (tie && at !== (bi + 1) * bar) throw new Error('bar ' + (bi + 1) + ' of "' + b + '": ' + (at - bi * bar) + ' steps');
    });
    return out;
  };
  const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], sus4: [0, 5, 7], m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9] };
  const chord = M.chord = name => {
    const x = name.match(/^([A-G][#b]?)([^/]*)(?:\/(.+))?$/), root = (pcOf(x[1]) + 12) % 12;
    return { name, root, bass: x[3] ? (pcOf(x[3]) + 12) % 12 : root, q: QUAL[x[2]], pcs: QUAL[x[2]].map(i => (root + i) % 12) };
  };
  // Аккорды куска: [{ s, d, ch }]
  function chords(text, bar) {
    const out = [];
    text.split('|').forEach((b, bi) => {
      const names = b.trim().split(/\s+/), d = bar / names.length;
      names.forEach((n, i) => out.push({ s: bi * bar + i * d, d, ch: chord(n) }));
    });
    return out;
  }
  // «violin+glock@12*0.5» → [{ set, up, v }]
  const voicesOf = text => text.split('+').map(x => { const y = x.match(/^([a-z]+)(?:@(-?\d+))?(?:\*([\d.]+))?$/); return { set: y[1], up: +(y[2] || 0), v: +(y[3] || 1) }; });
  // Место инструментов в зале: панорама, посыл в зал, срезы; тело у всех одной громкости (orchestra.js)
  const SEAT = {
    harp: { pan: -0.35, rev: 0.4, hp: 90 }, strings: { rev: 0.45, hp: 120, wide: 0.55 }, trem: { rev: 0.4, hp: 160, wide: 0.5 }, violin: { pan: -0.12, rev: 0.42, hp: 180 },
    horn: { pan: 0.22, rev: 0.5 }, brass: { pan: 0.3, rev: 0.35, lp: 5200 }, flute: { pan: 0.1, rev: 0.42, hp: 200 }, oboe: { pan: 0.14, rev: 0.36, hp: 180, lp: 7000 },
    clarinet: { pan: -0.16, rev: 0.36 }, harmonica: { pan: 0.08, rev: 0.4, hp: 220, lp: 6500 }, glass: { pan: -0.1, rev: 0.6 }, bowed: { pan: 0.12, rev: 0.6 },
    organ: { rev: 0.45, hp: 80, wide: 0.35 }, choir: { rev: 0.6, hp: 140, wide: 0.6 }, pad: { rev: 0.3, hp: 130, wide: 0.7 }, glock: { pan: 0.3, rev: 0.5 },
    chimes: { pan: 0.35, rev: 0.55 }, tubular: { pan: -0.3, rev: 0.55 }, pizz: { pan: 0.25, rev: 0.32 }, spic: { pan: -0.22, rev: 0.28, hp: 80 },
    bass: { rev: 0.12, lp: 3800 }, low: { rev: 0.04 }, timpani: { pan: 0.15, rev: 0.35 }, harpsi: { pan: 0.18, rev: 0.32, hp: 140 }, piano: { pan: -0.15, rev: 0.3 },
    marimba: { pan: 0.32, rev: 0.3 }, kalimba: { pan: -0.3, rev: 0.32 }, syn: { pan: 0.2, rev: 0.2, hp: 200 }, fx: { rev: 0.4, lp: 5000 },
  };
  // Семейства ударных: какая запись на какой знак рисунка; light — как удар видит цветомузыка. У звенящих верх срезан (lp):
  // из динамика телефона он шипит и режет уши
  const DRUM = {
    frame: { X: ['frame2'], x: ['frame1'], t: ['framehi2'], o: ['framehi1'], pan: -0.1, rev: 0.25, light: 'perc' },
    conga: { X: ['tumba'], x: ['conga'], t: ['slap'], o: ['quinto'], pan: 0.35, rev: 0.18, light: 'perc' },
    darb: { X: ['dum2'], x: ['dum1'], t: ['tek2', 'tek3'], o: ['tek1'], pan: 0.2, rev: 0.22, light: 'perc' },
    taiko: { X: ['taiko2', 'taiko3'], x: ['taiko1'], o: ['taiko1'], pan: -0.15, rev: 0.4, light: 'kick' },
    boom: { X: ['boom2'], x: ['boom1'], o: ['boom1'], rev: 0.4, light: 'kick' },
    kick: { X: ['kick'], x: ['kick'], o: ['kick'], rev: 0.03, light: 'kick' },
    rope: { X: ['rope4', 'rope3'], x: ['rope2', 'rope3'], o: ['rope1'], pan: 0.12, rev: 0.28, light: 'snare' },
    snare: { X: ['snare2'], x: ['snare2', 'snare1'], o: ['snare1'], rev: 0.25, light: 'snare' },
    clap: { X: ['clap1', 'clap2'], x: ['clap1', 'clap2'], o: ['clap2'], pan: -0.2, rev: 0.4, light: 'snare' },
    metal: { X: ['anvil'], x: ['brake'], o: ['brake'], pan: 0.4, rev: 0.45, lp: 4500, light: 'snare' },
    log: { X: ['log1'], x: ['log1'], t: ['log2'], o: ['log2'], pan: -0.4, rev: 0.25, light: 'perc' },
    wood: { X: ['wood2'], x: ['wood1'], o: ['wood1'], pan: -0.35, rev: 0.25, lp: 2600, light: 'hat' },
    ratchet: { X: ['ratchet'], pan: 0.4, rev: 0.25, light: 'perc' },
    shk: { X: ['shk1'], x: ['shk1'], o: ['shk2'], pan: 0.3, rev: 0.1, hp: 1500, lp: 7000, light: 'hat' },
    tamb: { X: ['tamb2'], x: ['tamb2', 'tamb1'], o: ['tamb1'], pan: -0.3, rev: 0.2, hp: 900, lp: 5500, light: 'hat' },
    tri: { X: ['tri1'], x: ['tri2'], o: ['tri2'], pan: 0.45, rev: 0.4, lp: 5000, light: 'hat' },
  };
  const VEL = { X: 1, x: 0.72, t: 0.72, o: 0.42 };
  // Срезы оркестр запекает в сами ленты: у инструмента — по его месту, у удара — по семейству. Звукам моря (fx) — на ходу:
  // те же записи бывают и ударными без среза
  const TONE = {};
  for (const f of Object.values(DRUM)) if (f.lp || f.hp) for (const k of 'Xxto') for (const name of f[k] || []) TONE[name] = f;
  O.tone = (set, name) => (set === 'hits' ? TONE[name] : set === 'waves' ? null : SEAT[set]);

  // Пьеса, разобранная один раз: куски с нотами и аккордами, партии, нужные ленты
  const cache = {};
  const compile = M.compile = name => {
    if (cache[name]) return cache[name];
    const p = SCORE[name], bar = p.m12 || p.m34 ? 12 : 16, key = keySig(p.k), sec = {};
    for (const s of 'ABC') {
      if (!p[s]) continue;
      const c = chords(p[s].c, bar), bars = p[s].c.split('|').length;
      sec[s] = { bars, e: p[s].e || 0, chords: c, mel: abc(p[s].m, key.sig, bar), ctr: p[s].n ? abc(p[s].n, key.sig, bar) : [], lead: p[s].lead ? voicesOf(p[s].lead) : null };
      if (Math.max(...sec[s].mel.concat(sec[s].ctr).map(n => n.s + n.d)) > bars * bar) throw new Error(name + ' ' + s + ': melody is longer than the chords');
    }
    const band = p.band.map(([set, kind, pat, v, lv, o], i) => ({ id: i + set, set, kind, pat, v, lv, o: o || {} }));
    const lead = p.lead.map(voicesOf), grow = p.grow && p.grow.map(voicesOf), n = p.n && { set: p.n[0], up: p.n[1], v: p.n[2], lv: p.n[3] };
    const sets = new Set([...band.filter(b => b.kind !== 'drum').map(b => b.set), ...lead.concat(grow || []).flat().map(v => v.set), 'hits']);
    for (const s in sec) if (sec[s].lead) for (const v of sec[s].lead) sets.add(v.set);
    if (n) sets.add(n.set);
    if (p.bell) sets.add(p.bell[0]);
    if ((p.fx || []).some(f => /^waves/.test(f[0]))) sets.add('waves');
    // вступить можно, когда готово то, без чего пьеса не пьеса: ударные, первый голос и тихие партии
    const core = new Set(['hits', ...lead[0].map(v => v.set), ...band.filter(b => b.kind !== 'drum' && b.lv <= 1).map(b => b.set)]);
    return (cache[name] = { name, p, bar, spb: p.m34 ? 4 : bar / 4, key, sec, band, lead, grow, n, form: p.form.split(''), sets: [...sets], core: [...core], up: p.up || 0 });
  };

  // ---------- Аккорды в голоса ----------
  const above = (pc, lo) => lo + ((((pc - lo) % 12) + 12) % 12);
  // Лестница из звуков аккорда от ноты lo вверх
  const ladder = (ch, up, lo, i) => { const t = ch.pcs.map(pc => above((pc + up) % 12, lo)).sort((a, b) => a - b); return t[i % t.length] + 12 * Math.floor(i / t.length); };
  // Тесное расположение, ближайшее к прошлому: голоса идут плавно, без прыжков
  const voicing = (ch, up, lo, hi, prev) => {
    const pcs = ch.pcs.map(pc => (pc + up) % 12);
    let best = null, cost = 1e9;
    for (let i = 0; i < pcs.length * 2; i++) {
      const v = [];
      let at = lo + (i >= pcs.length ? 5 : 0);
      for (let k = 0; k < pcs.length; k++) { at = above(pcs[(i + k) % pcs.length], at); v.push(at); at++; }
      if (v[v.length - 1] > hi) continue;
      const mid = v.reduce((a, b) => a + b) / v.length;
      let c = Math.abs(mid - (lo + hi) / 2) * 0.3 + (v[1] - v[0] < 3 ? 2 : 0);
      if (prev) for (const m of v) c += Math.min(...prev.map(q => Math.abs(q - m)));
      if (c < cost) { cost = c; best = v; }
    }
    return best || pcs.map(pc => above(pc, lo)).sort((a, b) => a - b);
  };

  // ---------- Состояние ----------
  let ctx = null, timer = null, running = false, intensity = 0.3, inten = 0.3, hr = U.rng(7);
  let cur = null;         // звучащая пьеса, см. start()
  let want = { name: 'menu', stage: 1, up: 0 }; // чего хочет игра: { name, stage, up, calm }
  let until = 0;          // до этого времени музыка звучит, даже если игра остановилась (концовка)
  const steps = [], lit = [], heard = [];
  let lastHeard = null, stepN = 0, skipping = false;
  function light(t, name, v, m, d) { if (!skipping) lit.push({ t, name, v, m, d }); if (lit.length > 512) lit.splice(0, 256); }

  function start(name, o, t) {
    const c = compile(name);
    cur = {
      c, name, up: c.up + (o.up || 0), stage: o.stage || 1, calm: !!o.calm, mad: false, done: false, stageO: O.stage({ hall: c.p.wet, warp: c.p.record }), parts: new Set(),
      sec: 0, bar: 0, step: 0, pass: 0, nextT: t, on: new Set(), e: 0, voic: {}, intro: c.p.once ? 0 : c.p.boss ? 4 : 2, total: 0, mel: 0, voices: c.lead[0], lastBass: null,
    };
    // каждый уровень моря начинает со своего куска и своего голоса
    if (!c.p.once && !c.p.boss && !c.grow) { const i = (cur.stage - 1) % 3; cur.mel = i; if (i) { const at = c.form.map((s, k) => (/[AB]/.test(s) ? k : -1)).filter(k => k >= 0); cur.sec = at[i % at.length]; } }
    O.water(cur.calm ? 0.55 : 0, 0.05);
    if (c.p.record) O.spin(0, 1.8, -10); // пластинка раскручивается
    energy();
  }
  // Накал 0…4: уровень моря, игра, ярость босса; на карточке — ноль
  function energy() {
    const s = cur, p = s.c.p;
    const base = p.once ? 4 : p.boss ? (s.mad ? 3.3 : 2.1) : [1.35, 1.35, 1.95, 2.5, 2.9][Math.min(4, s.stage)];
    s.e = s.full ? 4.5 : s.calm ? 0 : U.clamp((p.heat ? p.heat[Math.min(4, s.stage) - 1] : base) + (p.once ? 0 : (inten - 0.35) * (p.heat ? 0.5 : 1.9)) + section(s).e, 0, 4.5);
  }
  const sym = s => (s.intro ? s.c.form.find(x => x !== 'C') : s.c.form[s.sec]).toUpperCase();
  const section = s => s.c.sec[sym(s)];
  const melodic = s => !s.intro && !s.calm && s.c.form[s.sec] === s.c.form[s.sec].toUpperCase();

  function part(id, set, v, seat) {
    const s = cur;
    if (!s.parts.has(id)) {
      const { pan, rev, lp } = seat || SEAT[set] || {};
      s.stageO.part(id, { v, pan, rev, lp: set === 'fx' ? lp : 0 }); s.parts.add(id);
    }
    return id;
  }
  const seatOf = (set, o) => Object.assign({}, SEAT[set], o.pan != null ? { pan: o.pan } : null);
  M.only = null;          // (партия, набор) => играть ли: так music.html и замеры слушают партии по отдельности
  const mute = (id, set) => skipping || (M.only && !M.only(id, set));
  function note(id, set, t, m, d, v, o) { if (!mute(id, set)) cur.stageO.note(id, set, t, m, d, v * hr.range(0.94, 1.05), o); }
  const hit = (id, set, name, t, v) => { if (!mute(id, name)) cur.stageO.hit(id, set, name, t, v); };
  const human = () => hr.range(-0.004, 0.007);

  // Один шаг пьесы. Всё, что решается раз в такт, — на первом шаге
  function playStep(t0) {
    const s = cur, c = s.c, p = c.p, bar = c.bar, sd = 60 / tempo(s) / c.spb, S = section(s), st = s.step, pos = s.bar * bar + st;
    const last = s.bar === (s.intro ? s.intro : S.bars) - 1;
    if (st === 0) {
      inten += (intensity - inten) * 0.5;
      energy();
      if (s.bar % 2 === 0 || s.calm !== s.wasCalm) {
        s.on = new Set(c.band.filter(b => b.lv <= s.e + (s.on.has(b.id) ? 0.15 : 0) && !(s.intro && s.intro - s.bar > 2 && b.lv > 0)).map(b => b.id));
        s.wasCalm = s.calm;
      }
      s.voices = S.lead && melodic(s) ? S.lead : c.grow ? c.grow[Math.min(4, s.stage) - 1] : c.lead[s.mel % c.lead.length];
    }
    heard.push({ t: t0, s, S, sym: sym(s), bar: s.bar, st, up: s.up, e: s.e, on: s.on, mel: melodic(s) });
    if (heard.length > 256) heard.shift();
    steps.push({ t: t0, n: stepN++ / c.spb, sd, spb: c.spb, bpm: tempo(s), e: Math.min(1, 0.15 + s.e * 0.24), type: s.calm ? 'break' : s.intro ? 'intro' : s.e >= 1.6 && s.bar >= S.bars - 2 && nextBig(s) ? 'build' : 'groove', bar: s.bar, len: S.bars, at: st / c.spb, piece: s.name });
    if (steps.length > 256) steps.shift();

    // сильный шаг чуть громче слабого
    const acc = st % c.spb === 0 ? (st === 0 ? 1.06 : 1) : 0.9;
    const ci = S.chords.findIndex(x => pos >= x.s && pos < x.s + x.d), hc = S.chords[ci], ch = hc.ch, nextCh = (S.chords[ci + 1] || S.chords[0]).ch;
    const left = hc.s + hc.d - pos;                          // сколько шагов ещё звучит аккорд
    if (pos === hc.s) light(t0, 'chord', 1, above((ch.root + s.up) % 12, 55), hc.d * sd);
    const fill = last && !s.calm && s.e >= 1.4 && p.fill && !s.intro ? p.fill : null;
    const loudness = 0.86 + 0.05 * s.e;

    for (const b of c.band) {
      if (!s.on.has(b.id) || (b.o.bars && (s.bar < b.o.bars[0] || s.bar >= b.o.bars[1]))) continue;
      if (b.o.not && melodic(s) && s.voices.some(v => v.set === b.o.not)) continue; // инструмент занят мелодией
      const pat = fill && fill[b.set] ? fill[b.set] : b.pat, n = pat.length;
      const at = fill && fill[b.set] ? st : (s.bar * bar + st) % n, k = pat[at];
      const span = () => { let d = 1; while (at + d < n && pat[at + d] === '-') d++; return d; };
      const seat = seatOf(b.set, b.o);
      if (b.kind === 'pad') {
        if (pos !== hc.s && !(st === 0 && s.bar % 2 === 0 && !s.voic[b.id])) continue;
        const v = s.voic[b.id] = voicing(ch, s.up, b.o.lo, b.o.hi, s.voic[b.id]);
        // голоса аккорда рассажены по ширине
        v.forEach((m, i) => {
          const w = seat.wide || 0, x = v.length > 1 ? (i / (v.length - 1)) * 2 - 1 : 0;
          note(part(b.id + i, b.set, b.v * 1.25 / Math.sqrt(v.length), Object.assign({}, seat, { pan: x * w * (i % 2 ? 1 : -1) })), b.set, t0 - (b.o.soft || 0) * 0.25, m, left * sd + 0.05, loudness, { soft: b.o.soft });
        });
        light(t0, 'pad', 0.7 * loudness, v[0], left * sd);
        continue;
      }
      if (!k || k === '.' || k === '-') continue;
      if (b.kind === 'drum') {
        const f = DRUM[b.set], takes = f[k] || f.x;
        const vel = VEL[k] * loudness * acc;
        if (!mute(b.id, b.set)) s.stageO.hit(part(b.id, b.set, b.v, f), 'hits', takes[(s.total + at) % takes.length], t0 + human(), vel);
        light(t0, f.light, Math.min(1, vel * (0.5 + b.v)));
      } else if (b.kind === 'arp') {
        const m = ladder(ch, s.up, b.o.lo, parseInt(k, 16)), d = span();
        note(part(b.id, b.set, b.v, seat), b.set, t0 + human(), m, Math.max(d * sd, Math.min(left * sd, 0.9)), loudness * acc);
        light(t0, 'pluck', 0.5 * b.v + 0.3, m, d * sd);
      } else if (b.kind === 'chop') {
        if (pos === hc.s || !s.voic[b.id] || s.voic[b.id].ch !== ch) { const v = voicing(ch, s.up, b.o.lo, b.o.hi, s.voic[b.id]); v.ch = ch; s.voic[b.id] = v; }
        const v = s.voic[b.id], d = span();
        v.forEach((m, i) => note(part(b.id, b.set, b.v * 1.2 / Math.sqrt(v.length), seat), b.set, t0 + human() + i * 0.004, m, Math.min(left, Math.max(d, 1)) * sd * 0.92, VEL[k] * loudness * acc));
        light(t0, 'stab', VEL[k] * b.v * 1.4, v[0], d * sd);
      } else if (b.kind === 'bass') {
        const timp = b.set === 'timpani', lo = timp ? 43 : b.set === 'low' ? 26 : 28;
        let m = above((ch.bass + s.up) % 12, lo);
        if (k === '5') m = above(((ch.bass === ch.root ? ch.root + ch.q[2] : ch.bass) + s.up) % 12, lo);
        else if (k === '8') m += 12;
        else if (k === '3') m = above((ch.root + ch.q[1] + s.up) % 12, lo);
        else if (k === 'n') { const to = above((nextCh.bass + s.up) % 12, lo), up = c.key.scale.map(x => (x + s.up) % 12); m = to > m ? to - 1 : to + 1; if (!up.includes(m % 12)) m = to > m ? to - 2 : to + 2; }
        const d = span();
        note(part(b.id, b.set, b.v, seat), b.set, t0 + (timp ? 0 : human()), m, Math.min(left, timp ? 16 : d + (b.set === 'bass' ? 2 : 0)) * sd * 0.95, loudness * acc * (timp ? 0.95 : 1));
        light(t0, timp ? 'kick' : 'bass', timp ? 0.5 : 0.8, m, d * sd);
      }
    }

    // мелодия и вторая мелодия
    if (melodic(s)) {
      for (const n of S.mel) if (n.s === pos) melody(s, n, t0, sd, acc);
      if (c.n && s.e + S.e * -0.5 >= c.n.lv && s.mel % 4 !== 3) for (const n of S.ctr) if (n.s === pos) note(part('n', c.n.set, c.n.v), c.n.set, t0 + human(), n.m + c.n.up + s.up, n.d * sd * 0.98, loudness, { soft: 0.06 });
    } else if (s.calm && c.n && !p.boss) {
      for (const n of S.ctr) if (n.s === pos) note(part('n', c.n.set, c.n.v), c.n.set, t0, n.m + c.n.up + s.up, n.d * sd, 0.7, { soft: 0.1 });
    }

    // колокол, звуки моря, тарелка в начале яркого куска и её рост перед ним
    if (st === 0 && !skipping) {
      if (p.bell && s.total % p.bell[1] === 0) note(part('bell', p.bell[0], p.bell[2]), p.bell[0], t0, above((ch.root + s.up) % 12, 58), 4, 1);
      for (const [name, every, v, at] of p.fx || []) {
        if (s.total % every !== (at || 0)) continue;
        if (name === 'clash' && (s.calm || (s.intro && !p.once))) continue;
        const w = /^waves/.test(name);
        hit(part('fx' + name, 'fx', v * (w ? 1.4 : 1)), w ? 'waves' : 'hits', name, t0, 1);
        if (name === 'clash') light(t0, 'crash', 0.8);
      }
      const fxHas = (p.fx || []).some(f => f[0] === 'clash');
      if (s.bar === 0 && s.e >= 1.7 && !fxHas && !s.intro) { hit(part('crash', 'fx', 0.3), 'hits', s.e > 2.6 ? 'clash' : 'sizzle', t0, 1); light(t0, 'crash', 0.7); }
      if (last && !s.calm && !p.once && s.e >= 1.4 && nextBig(s)) hit(part('cresc', 'fx', 0.26), 'hits', 'cresc', t0 + Math.max(0, bar * sd - 2.05), 1);
      if (p.boss && s.intro && s.bar === s.intro - 2) hit(part('troll', 'timpani', 0.5), 'hits', 'troll', t0 + Math.max(0, 2 * bar * sd - 2.5), 1);
    }
  }
  const nextBig = s => { const n = s.intro ? s.c.form[s.sec] : s.c.form[(s.sec + 1) % s.c.form.length]; return n === 'A' || n === 'B'; };

  // Нота мелодии всеми голосами, которые её ведут; в жару верхнему голосу вторит подголосок терцией или секстой ниже
  function melody(s, n, t0, sd, acc) {
    const d = n.d * sd, vel = (0.9 + 0.03 * s.e) * acc * (n.d >= s.c.spb * 2 ? 1.04 : 1);
    s.voices.forEach((v, i) => note(part('m' + v.set + v.up, v.set, 0.95 * v.v * Math.sqrt(1 / (1 + 0.35 * (s.voices.length - 1)))), v.set, t0 + human() + i * 0.004, n.m + v.up + s.up, d * 0.99 + 0.02, vel));
    light(t0, 'lead', Math.min(1, vel), n.m + s.up, d);
    if (s.e >= 3 && !s.c.p.once && n.d >= 2) {
      const S = section(s), h = S.chords.find(x => n.s >= x.s && n.s < x.s + x.d).ch, v = s.voices[0];
      let m = n.m - 3;
      while (!h.pcs.includes(((m % 12) + 12) % 12)) m--;
      note(part('h' + v.set, v.set, 0.42), v.set, t0 + human(), m + v.up + s.up, d, vel);
    }
  }

  const tempo = s => s.c.p.bpm * (s.mad ? 1.06 : 1) * (s.c.p.record ? O.turn(s.nextT) : 1);
  function advance() {
    const s = cur, c = s.c;
    s.nextT += 60 / tempo(s) / c.spb;
    if (++s.step < c.bar) return;
    s.step = 0; s.bar++; s.total++;
    if (s.intro) { if (s.bar >= s.intro) { s.intro = 0; s.bar = 0; } return; }
    if (s.bar < section(s).bars) return;
    s.bar = 0;
    if (melodic(s)) s.mel++;
    if (++s.sec >= c.form.length) { s.sec = 0; s.pass++; if (c.p.once) s.done = true; }
    // ярость босса поднимает всё на тон — с начала куска
    if (s.mad && !s.lifted) { s.lifted = true; s.up += 1; s.voic = {}; }
  }

  // ---------- Чего хочет игра ----------
  // Сменить пьесу; та же пьеса с новым уровнем продолжает играть. after — не обрывать победные фанфары, а вступить после них
  M.scene = (name, o = {}) => {
    if (!SCORE[name]) name = 'menu';
    want = { name, stage: o.stage || 1, up: o.up || 0, calm: !!o.calm };
    if (SCORE[o.next]) want.next = o.next;
    if (o.after && cur && cur.name === 'win' && !cur.done && !cur.leaving) return;
    until = 0;
    if (ctx) O.want(compile(name).sets);
    if (cur && cur.name === name && cur.up === cur.c.up + want.up + (cur.lifted ? 1 : 0) && !cur.done && !cur.leaving && !o.restart && !cur.c.p.boss) {
      cur.stage = want.stage; M.calm(want.calm);
      if (ctx) O.want([...cur.c.sets, ...later(cur.c, want.next)]);
    } else if (cur && !cur.leaving) { cur.leaving = true; if (ctx) cur.stageO.leave(running ? 0.9 : 0.05); }
  };
  // Тишина: пьеса уходит, ничего не вступает. next — что понадобится потом: ленты едут заранее, и она вступит сразу
  M.still = next => {
    want = null; until = 0;
    if (cur && !cur.leaving) { cur.leaving = true; if (ctx) cur.stageO.leave(running ? 0.9 : 0.05); }
    if (ctx && SCORE[next]) O.want(compile(next).sets);
  };
  // Карточка между уровнями: музыка под водой, без ударных и мелодии
  M.calm = on => {
    if (want) want.calm = on;
    if (!cur || cur.calm === on) return;
    cur.calm = on;
    if (ctx && !cur.leaving) O.water(on ? 0.55 : 0, on ? 1.2 : 0.9);
  };
  M.setIntensity = x => { if (Number.isFinite(x)) intensity = U.clamp(x, 0, 1); };
  M.rage = on => { if (cur && cur.c.p.boss) cur.mad = !!on; };

  // Концовка: пьеса, которая играет один раз; музыка уровня уходит. Звучит, даже если игра уже стоит; then — что после неё
  function finale(name, t, then = { name: 'menu' }) {
    if (cur && !cur.leaving) cur.stageO.leave(0.5);
    want = then;
    start(name, {}, t);
    const c = cur.c;
    until = t + (section(cur).bars * c.bar / c.spb * 60) / c.p.bpm + 2.5;
  }
  M.event = name => {
    if (!ctx || !AK.A.musicOn) return;
    const t = ctx.currentTime;
    if (name === 'over') { finale('over', t + 0.5); return; } // и когда до того играл транс (trance/), а оркестр ещё не вступал
    if (!cur) return;
    if (name === 'awake') { finale('awake', t + 0.1, { name: 'puzzle', calm: true }); return; }
    if (name === 'dawn') { finale('dawn', t + 0.02, { name: 'puzzle', calm: true }); return; }
    if (name === 'solved' && (cur.name === 'awake' || cur.name === 'dawn') && !cur.leaving && !cur.done) return; // у жеоды и шара свои концовки, они ещё звучат
    if (name === 'solved') { finale('win', t + 0.2, { name: 'puzzle', calm: true }); return; }
    if (!AK.A.playing) return;
    if (name === 'lose') O.dip();
    // Уровень пройден: тарелка и взлёт арфы по звучащему аккорду; босс повержен — победная пьеса
    if (name === 'clear') {
      if (cur.c.p.boss) { finale('win', t + 0.35); return; }
      if (cur.leaving) return;
      const h = heardNow();
      if (h) { // уровень могли пройти, пока музыка ещё не вступила
        cur.stageO.hit(part('crash', 'fx', 0.3), 'hits', 'clash', t, 1);
        for (let i = 0; i < 12; i++) note(part('gliss', 'harp', 0.5), 'harp', t + 0.05 + i * 0.045, ladder(chordAt(h), h.up, 50, i), 2, 0.7 + i * 0.03);
      }
      if (/^sea/.test(cur.name)) M.calm(true);
    }
    // Босс гибнет: музыка обрывается, остаётся гул
    if (name === 'bossdie' && !cur.leaving) {
      cur.stageO.leave(0.35); cur.leaving = true; want = null;
      const st = O.stage(); st.part('x', { v: 0.9, rev: 0.6 }); st.hit('x', 'hits', 'gong', t, 0.6); st.hit('x', 'hits', 'boom2', t, 1);
    }
  };

  // ---------- Часы ----------
  // Запас, на который музыка расписана вперёд. Короткие заминки главного потока (кадр игры, сборка мусора) в него
  // помещаются; при долгой сетка тактов не сдвигается: пропущенные шаги молчат, и музыка вступает ровно в долю
  const AHEAD = 0.3;
  // Что понадобится следом: босс этого моря и концовки
  const later = (c, next) => [next, c.p.boss || c.name === 'puzzle' || c.name === 'cavalry' ? 'win' : c.name === 'geode' ? 'awake' : c.name === 'disco' ? 'dawn' : null, c.p.once || c.name === 'menu' ? null : 'over'].filter(Boolean).flatMap(n => compile(n).core);
  function tick() {
    const A = AK.A, now = ctx.currentTime;
    const on = !!(A.musicOn && (A.playing || A.menuMusic || now < until));
    if (on !== running) {
      running = on; O.gate(on, on ? 0.05 : 0.03);
      if (!on) lit.length = steps.length = heard.length = 0;
      lastHeard = null;
      if (cur) cur.nextT = Math.max(cur.nextT, now + 0.08);
    }
    if (!on) { if (cur) cur.nextT = now + 0.08; return; }
    // новая пьеса ждёт свои ленты: вступает, когда готово главное, а старая тем временем уже гаснет
    if ((!cur || cur.leaving || cur.done) && want && now >= until - 1.5) {
      const c = compile(want.name);
      O.want(c.sets);
      if (O.settled(c.core)) { until = 0; start(want.name, want, now + (cur && !cur.done ? 0.35 : 0.12)); O.want([...c.sets, ...later(c, want.next)]); }
    }
    if (!cur || cur.leaving || cur.done) return;
    if (cur.nextT < now + 0.01) {
      if (now - cur.nextT > 2) cur.nextT = now + 0.03;      // вкладка спала: дальше — с текущего момента
      else { skipping = true; while (cur.nextT < now + 0.01 && !cur.done) { playStep(cur.nextT); advance(); } skipping = false; }
    }
    const ahead = typeof document !== 'undefined' && document.hidden ? 1.2 : AHEAD;
    while (cur.nextT < now + ahead && !cur.done) { playStep(cur.nextT); advance(); }
  }
  M.init = (c, dest) => {
    ctx = c; O.init(c, dest);
    running = false; cur = null; until = 0;
    steps.length = lit.length = heard.length = 0; lastHeard = null;
    if (want) O.want(compile(want.name).sets);
    if (timer != null) clearInterval(timer);
    timer = setInterval(tick, 25);
  };
  // Для записи без звуковой карты (OfflineAudioContext): расписать музыку до момента to
  M.prerender = to => {
    if (!cur) { start(want.name, want, 0.1); }
    if (!running) { running = true; O.gate(true); }
    while (cur.nextT < to && !cur.done) { playStep(cur.nextT); advance(); }
  };
  M.tapes = name => compile(name).sets;
  // Сведение: пьеса name с куска A без вступления, все партии в полный голос, мелодию ведёт голос lead
  M.stem = (name, lead, t) => { start(name, { stage: 3 }, t); Object.assign(cur, { intro: 0, sec: cur.c.form.indexOf('A'), mel: lead, full: true }); running = true; O.gate(true); };

  // ---------- Что звучит ----------
  function heardNow() {
    if (ctx) while (heard.length && heard[0].t <= ctx.currentTime) lastHeard = heard.shift();
    return lastHeard;
  }
  const chordAt = h => { const pos = h ? h.bar * h.s.c.bar + h.st : 0; return h ? h.S.chords.find(x => pos >= x.s && pos < x.s + x.d).ch : chord('D'); };
  // Нота для звука кирпича: тон звучащего аккорда или гаммы, который с ним не спорит; чем больше индекс, тем выше
  M.brickNote = idx => {
    const h = heardNow(), ch = chordAt(h), up = h ? h.up : 0, scale = h ? h.s.c.key.scale : [2, 4, 6, 7, 9, 11, 1];
    const pcs = new Set(ch.pcs);
    for (const x of scale) if (pcs.size < 5 && !ch.pcs.some(y => { const d = (x - y + 12) % 12; return d <= 1 || d === 11 || d === 6; })) pcs.add(x);
    const base = 54 + ((((ch.root + up - 54) % 12) + 12) % 12);
    const tones = [...pcs].map(x => above((x + up) % 12, base)).sort((a, b) => a - b), i = Math.max(0, Math.round(idx));
    return tones[i % tones.length] + 12 * Math.floor(i / tones.length);
  };
  // Мажорная тоника с теми же нотами, что у звучащей пьесы: в неё ложатся простые мелодии
  M.majorRoot = () => { const h = heardNow() || {}, s = h.s || cur; return 60 + (((s ? s.c.key.tonic + s.up : 0) % 12) + 12) % 12; };
  M.state = () => {
    const h = heardNow();
    if (!h) return cur ? { piece: cur.name, waiting: true } : want ? { piece: want.name, waiting: true } : null;
    const b = h.s.c.band.filter(x => h.on.has(x.id));
    return {
      piece: h.s.name, title: h.s.c.p.t, section: h.sym, bar: h.bar, step: h.st, len: h.S.bars, chord: chordAt(h).name, energy: h.e, calm: h.s.calm, mad: h.s.mad, stage: h.s.stage,
      lead: h.mel ? h.s.voices.map(v => v.set) : [], band: [...new Set(b.map(x => x.set))], bpm: tempo(h.s), play: intensity,
    };
  };

  // Для цветомузыки: где музыка в момент now — сквозной номер доли с дробью (0, 4, 8… — начала тактов), темп, накал;
  // pos — доля внутри такта, piece — какая пьеса: по ним шагает «Морская кавалерия»
  M.clock = now => {
    if (!running) return null;
    while (steps.length > 1 && steps[1].t <= now - 1) steps.shift();
    let c = null;
    for (const s of steps) { if (s.t > now) break; c = s; }
    if (!c || now - c.t > 4 * c.sd) return null;
    return { beat: c.n + (now - c.t) / c.sd / c.spb, bpm: c.bpm, e: c.e, type: c.type, bar: c.bar, len: c.len, pos: c.at + (now - c.t) / c.sd / c.spb, piece: c.piece };
  };
  // Отдаёт fn(инструмент, громкость, нота, длительность) за каждую ноту и удар, прозвучавшие к моменту now;
  // у ударных ноты нет; 'chord' — смена аккорда (нота — его корень)
  M.lights = (now, fn) => {
    let j = 0;
    for (const h of lit) { if (h.t <= now) fn(h.name, h.v, h.m, h.d); else lit[j++] = h; }
    lit.length = j;
  };

  AK.Music = M;
})(window.AK);
