'use strict';
// Процедурный композитор. Бесконечная песня из секций (интро, грув, нарастание, дроп, брейк, бридж).
// У песни три связанные гармонии (куплет, припев, бридж) и две темы: тема припева звучит в дропе и в брейке,
// тема куплета — в груве; повторы идут с вариациями. Цельной песню делают общие инструменты (kit) и материал —
// бит, бас, арпеджио, рисунок аккордов, — которые секции берут и варьируют. Переход в следующую секцию
// готовится за пару тактов: связующие аккорды, затакт мелодии, подход баса, эффекты; партии сменяются
// не разом, а по очереди. Накал игры меняет состав и плотность партий, а не тембр всего микса.
(function (AK) {
  const { U } = AK;
  const MG = AK.MGen, SY = AK.MSynth;
  const M = {};
  let mix = MG.arrangement('intro', 0, 0.3);
  // Синтезатор с той же API, только удары и ноты ещё и записываются для цветомузыки (см. M.lights).
  // У ударных громкость — второй аргумент; у тональных — четвёртый, а второй и третий — нота и длительность.
  const S = Object.create(SY);
  const DRUM = ['kick', 'snare', 'hat', 'perc', 'crash', 'impact', 'tom', 'shaker'], TONAL = ['bass', 'pad', 'stab', 'pluck', 'lead'];
  for (const k of DRUM) S[k] = (...a) => {
    a[1] *= mix.drums;
    const name = k === 'tom' ? 'perc' : k === 'shaker' ? 'hat' : k;
    light(a[0], name, a[1]); return SY[k](...a);
  };
  for (const k of TONAL) S[k] = (...a) => {
    a[3] *= mix[k === 'pluck' ? 'arp' : k];
    light(a[0], k, a[3], a[1], a[2]); return SY[k](...a);
  };
  // Ручные настройки (их меняет music.html). null — решает композитор.
  const cfg = M.cfg = {
    style: null, bpm: null, key: null, mode: null, swing: null,
    evolve: 1, modulate: 0.35,
    mute: { drums: false, bass: false, arp: false, pad: false, stab: false, lead: false },
  };
  let ctx = null;
  let r = U.rng(1), hr = U.rng(2); // сочинение и «живость» исполнения — от разных генераторов
  let intensity = 0.3, inten = 0.3;
  let timer = null, running = false, hotBars = 0, calmBars = 0;

  // ---------- Стили ----------
  // top — верх аранжировки: lead и voice — регистры мелодии (где лежит тоника) и аккордов, arpUp — на сколько
  // полутонов арпеджио выше аккордов, arpSpan — во сколько октав оно играет, respUp — где звучит ответ на паузу
  // мелодии, double — удваивается ли мелодия во втором проведении. По умолчанию — TOP.
  // wide: 2 — быстрый стиль: мелодия идёт вдвое крупнее (тема на 16 тактов, без шестнадцатых-«дроби»), и секции
  // вдвое длиннее в тактах.
  // modes — лады; ext — окраска аккордов; drums/bass/comp — биты, линии баса и рисунки аккордов (music-gen.js);
  // hook/verse — профили тем припева и куплета; lead — голос припева, lead2 — куплета и брейка; cb — сколько
  // тактов держится аккорд; duck — глубина «дыхания» под бочку; lay — насколько стиль любит пэд, аккорды и
  // арпеджио; live — доля песен с живыми ударными (записи вместо синтеза; бочка всегда синтез).
  // piano, marimba, vibes, kalimba, sax — записанные инструменты (music-samples.js), guitar и muted — струна (music-kit.js)
  const TOP = { lead: [60, 71], voice: [52, 74], arpUp: 12, arpSpan: 2, respUp: 12, double: true };
  const PAL = {
    synthwave: {
      bpm: [100, 118], swing: [0, 0.02], modes: [['aeolian', 4], ['dorian', 1.2], ['harmonic', 1], ['ionian', 1.2], ['lydian', 0.4]],
      ext: [['triad', 3], ['add9', 2], ['seven', 1.5], ['sus2', 0.6]],
      drums: [['rock', 2.5], ['four', 2], ['break', 0.5]], kick: 'punch', snare: [['gated', 3], ['clap', 1]], live: 0.2,
      bass: [['pump8', 3], ['octave', 2], ['gallop', 1], ['roll16', 1.5], ['tresillo', 1]], bassTone: [['saw', 3], ['fm', 1.5], ['pluck', 1]],
      arp: [['pluck', 3], ['muted', 1.5], ['glass', 1], ['bell', 0.8]], arpRate: [[1, 4], [2, 1.5]],
      lead: [['saw', 3], ['supersaw', 2], ['square', 1.2], ['sax', 1]], lead2: [['square', 2], ['bell', 1.5], ['epiano', 1], ['guitar', 1], ['saw', 1]],
      pad: [['saw', 3], ['string', 2]], stab: [['brass', 2], ['saw', 1]], comp: [['stab', 2], ['push', 1.5], ['half', 1]],
      hook: [['hook', 3], ['anthem', 1.5]], verse: [['verse', 2], ['riff', 1]], cb: [1],
      fills: [['toms', 3], ['roll', 2], ['short', 1.5], ['flam', 1], ['kicks', 1]],
      duck: 0.3, lay: { pad: 1.2, stab: 0.8, arp: 1.4 }, bassLo: 31,
    },
    house: {
      bpm: [118, 126], swing: [0.02, 0.06], modes: [['ionian', 2], ['dorian', 2], ['mixolydian', 1.5], ['aeolian', 1.5], ['lydian', 0.5]],
      ext: [['seven', 3], ['nine', 2], ['add9', 1.2], ['six', 0.5], ['triad', 1]],
      drums: [['four', 5]], kick: 'punch', snare: [['clap', 3], ['snare', 1]], live: 0.5,
      bass: [['disco', 3], ['octave', 2], ['offbeat', 1.5], ['synco', 1]], bassTone: [['fm', 3], ['pluck', 2], ['saw', 1]],
      arp: [['muted', 2], ['piano', 1.5], ['pluck', 1.5], ['marimba', 1], ['guitar', 1]], arpRate: [[1, 3], [2, 2]],
      lead: [['piano', 2], ['brass', 1.5], ['sax', 1.5], ['vibes', 1], ['epiano', 1]], lead2: [['epiano', 2], ['guitar', 1.5], ['vibes', 1], ['piano', 1], ['marimba', 1]],
      pad: [['string', 3], ['glass', 1]], stab: [['piano', 3], ['epiano', 1.5], ['brass', 1.2]], comp: [['house', 4], ['stab', 1]],
      hook: [['hook', 3], ['lazy', 1]], verse: [['verse', 2], ['riff', 1.5]], cb: [1],
      fills: [['short', 2], ['roll', 2], ['flam', 1.5], ['dropout', 1], ['trip', 1]],
      duck: 0.25, lay: { pad: 0.9, stab: 1.7, arp: 0.6 }, bassLo: 31,
    },
    techno: {
      bpm: [124, 132], swing: [0, 0.02], modes: [['aeolian', 2], ['phrygian', 2], ['dorian', 1.5]],
      ext: [['triad', 3], ['seven', 1], ['sus2', 0.6]],
      drums: [['four', 6]], kick: 'hard', snare: [['clap', 3], ['snare', 1]],
      bass: [['rumble', 2], ['offbeat', 2], ['acid', 3], ['roll16', 1]], bassTone: [['saw', 1.5], ['sub', 1], ['fm', 1.5]],
      arp: [['pluck', 2], ['bell', 1], ['square', 1], ['glass', 0.6]], arpRate: [[1, 4], [2, 1]],
      lead: [['fm', 1.5], ['saw', 1], ['square', 1]], lead2: [['pluck', 2], ['bell', 1], ['fm', 1]],
      pad: [['string', 1.5], ['glass', 1]], stab: [['saw', 2], ['organ', 1]], comp: [['stab', 3], ['push', 1]],
      hook: [['riff', 3], ['hook', 1]], verse: [['riff', 1]], cb: [1, 2],
      fills: [['dropout', 2], ['roll', 2], ['kicks', 1.5], ['short', 1]],
      duck: 0.4, lay: { pad: 0.7, stab: 1, arp: 1.3 }, leadP: 0.5,
    },
    dnb: {
      bpm: [166, 174], swing: [0, 0.02], modes: [['aeolian', 2.5], ['dorian', 2], ['harmonic', 0.5], ['ionian', 0.6]],
      ext: [['seven', 3], ['nine', 1.5], ['add9', 2], ['triad', 1]],
      drums: [['dnb', 4], ['half', 0.8]], kick: 'tight', snare: [['snare', 3]], live: 0.6,
      bass: [['sub2', 3], ['long', 1.5], ['synco', 2]], bassTone: [['reese', 3], ['sub', 2], ['fm', 1]],
      // ликвид: пианино и электропиано, струнные, мягкая пила; никаких колокольчиков и молоточков наверху
      arp: [['piano', 3], ['epiano', 1.5], ['pluck', 1]], arpRate: [[2, 3], [1, 1]],
      lead: [['piano', 3], ['supersaw', 2], ['epiano', 1.2], ['sax', 0.5]], lead2: [['epiano', 2], ['piano', 2], ['saw', 1]],
      pad: [['string', 3], ['saw', 1.5]], stab: [['epiano', 1.5], ['piano', 1.5]], comp: [['half', 2], ['push', 1.5], ['lofi', 1]],
      top: { lead: [55, 66], voice: [50, 70], arpUp: 0, arpSpan: 1, respUp: 0, double: false }, wide: 2,
      hook: [['anthem', 2], ['lazy', 1.5]], verse: [['lazy', 1]], cb: [2],
      fills: [['roll', 2], ['trip', 2], ['stutter', 1.5], ['short', 1.5], ['toms', 1]],
      duck: 0.2, lay: { pad: 1.3, stab: 1, arp: 0.8 },
    },
    lofi: {
      bpm: [76, 90], swing: [0.08, 0.15], modes: [['dorian', 3], ['aeolian', 2], ['ionian', 1.5], ['lydian', 0.8], ['mixolydian', 0.8]],
      ext: [['seven', 4], ['nine', 2.5], ['add9', 1], ['six', 0.5]],
      drums: [['boom', 5]], kick: 'soft', snare: [['snare', 2], ['rim', 1.5]], live: 1,
      bass: [['walk', 2], ['twofeel', 2], ['synco', 1.5], ['long', 0.5]], bassTone: [['fm', 2], ['sub', 2], ['pluck', 1]],
      arp: [['guitar', 2], ['epiano', 2], ['vibes', 2], ['kalimba', 1.2], ['marimba', 1], ['piano', 1.5]], arpRate: [[2, 3], [1, 1], [3, 1]],
      lead: [['piano', 3], ['epiano', 2], ['vibes', 1.2], ['sax', 1.5], ['guitar', 1.5]], lead2: [['guitar', 2], ['epiano', 2], ['vibes', 1.5], ['kalimba', 1], ['piano', 1]],
      pad: [['glass', 1.5], ['organ', 0.6], ['string', 0.6]], stab: [['epiano', 3], ['piano', 2], ['guitar', 1.5]], comp: [['lofi', 3], ['half', 1], ['push', 1]],
      hook: [['lazy', 2], ['hook', 1]], verse: [['lazy', 1.5], ['verse', 1]], cb: [1],
      fills: [['short', 2], ['flam', 2], ['dropout', 1.5], ['trip', 1]],
      duck: 0.1, lay: { pad: 0.5, stab: 1.8, arp: 0.7 }, rootless: true, late: 0.008, bassLo: 34, softBuild: true,
    },
    trap: {
      bpm: [130, 150], swing: [0, 0.03], modes: [['harmonic', 2], ['phrygian', 2], ['aeolian', 2.5]],
      ext: [['triad', 3], ['seven', 1], ['add9', 0.6]],
      drums: [['half', 5]], kick: 'punch', snare: [['clap', 2], ['snare', 1]],
      bass: [['808', 5]], bassTone: [['808', 5]],
      arp: [['bell', 2], ['piano', 2], ['kalimba', 1.5], ['marimba', 1], ['pluck', 1], ['glass', 1]], arpRate: [[2, 3], [1, 1.5], [3, 1]],
      lead: [['piano', 2], ['fm', 1.5], ['sine', 1.5], ['vibes', 1], ['square', 0.6]], lead2: [['bell', 2], ['kalimba', 1.5], ['epiano', 1], ['pluck', 1]],
      pad: [['glass', 2], ['string', 1]], stab: [['piano', 1], ['epiano', 0.6]], comp: [['half', 2], ['lofi', 1]],
      hook: [['riff', 2], ['lazy', 1.5], ['hook', 1]], verse: [['riff', 1], ['lazy', 1]], cb: [1, 2],
      fills: [['roll', 2], ['trip', 2], ['dropout', 2], ['flam', 1]],
      duck: 0.2, lay: { pad: 1, stab: 0.6, arp: 1.1 },
    },
    chip: {
      bpm: [128, 152], swing: [0, 0.02], modes: [['aeolian', 2], ['ionian', 2], ['dorian', 1], ['harmonic', 1], ['mixolydian', 1], ['lydian', 0.5]],
      ext: [['triad', 5], ['seven', 0.5]],
      drums: [['chip', 5]], kick: 'chip', snare: [['chip', 4]],
      bass: [['chip8', 4], ['chip16', 1.5], ['gallop', 1], ['octave', 1]], bassTone: [['tri', 4]], bassLo: 36,
      arp: [['chip', 4]], arpRate: [[1, 4], [3, 1]], lead: [['chip', 4]], lead2: [['chip', 3], ['square', 1]],
      pad: [['square', 1]], stab: [['chip', 1]], comp: [['chop', 2], ['stab', 2]],
      hook: [['busy', 3], ['hook', 2]], verse: [['hook', 1], ['riff', 1], ['verse', 1]], cb: [1],
      fills: [['roll', 2], ['short', 2], ['stutter', 1.5], ['kicks', 1]],
      duck: 0, lay: { pad: 0.5, stab: 0.5, arp: 1.5 }, leadP: 0.95,
    },
  };

  // ---------- Секции ----------
  // role — чья гармония и тема: A — куплет, B — припев, C — бридж
  const SEC = {
    intro: { e: 0.2, len: [4], role: 'A', drums: ['none', 'sparse', 'pulse'], bass: 0.35, bassStyle: 'long', arp: 0.75, pad: 0.9, lead: 0, stab: 0.25 },
    groove: { e: 0.55, len: [8, 16], role: 'A', drums: 'main', bass: 1, arp: 0.6, pad: 0.5, lead: 0.8, stab: 0.45 },
    build: { e: 0.75, len: [4, 8], role: 'A', drums: 'main', bass: 0.7, arp: 1, pad: 0.6, lead: 0, stab: 0.2 },
    drop: { e: 1, len: [8, 16], role: 'B', drums: 'main', bass: 1, arp: 0.5, pad: 0.6, lead: 1, stab: 0.55 },
    break: { e: 0.3, len: [8], role: 'B', drums: ['none', 'sparse'], bass: 0.5, bassStyle: 'long', arp: 0.5, pad: 1, lead: 0.9, stab: 0.3 },
    bridge: { e: 0.6, len: [8], role: 'C', drums: 'alt', bass: 1, arp: 0.7, pad: 0.7, lead: 0.7, stab: 0.4, modulate: true },
  };
  const NEXT = {
    intro: [['groove', 3], ['build', 1.5]],
    groove: [['build', 3], ['groove', 0.6], ['break', 1.2], ['bridge', 1]],
    build: [['drop', 6], ['groove', 0.5]],
    drop: [['break', 2], ['groove', 2], ['drop', 0.6], ['bridge', 1.2]],
    break: [['build', 3], ['groove', 1.5]],
    bridge: [['build', 2], ['drop', 1], ['groove', 1]],
  };
  const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const LAYERS = ['bass', 'arp', 'pad', 'stab'];
  const DRUMS = ['kick', 'snare', 'hat', 'perc'];
  const NO_TR = { fx: [], turn: [], pk: [], T: null, pedalFrom: Infinity, leadFrom: Infinity };
  const BIG_FILL = { roll: 1, toms: 1, stutter: 1, trip: 1, kicks: 1 };

  const song = {
    pal: PAL.synthwave, palName: '', bpm: 110, swing: 0, key: 38, mode: 'aeolian',
    kit: null, theme: null, sec: null, bar: 0, step: 0, nextT: 0, count: 0, seed: 0, homeKey: 38,
    voicing: null, lastBass: null, lastLead: null, arpI: 0, pending: null, harmony: null,
  };
  // Расписанные шаги: по ним M.state() показывает то, что звучит сейчас, а не то, что уже запланировано
  const heard = [];
  let lastHeard = null;
  // То же для цветомузыки: начала шагов со сквозным номером (по ним идёт счёт долей) и прозвучавшие ноты
  const steps = [], lit = [];
  let stepN = 0;
  function light(t, name, v, m, d) { lit.push({ t, name, v, m, d }); if (lit.length > 512) lit.splice(0, 256); }

  const clone = o => JSON.parse(JSON.stringify(o));
  const isBeat = p => p.style !== 'none' && p.style !== 'sparse' && p.style !== 'pulse';
  function fold(m, lo, hi) { while (m < lo) m += 12; while (m > hi) m -= 12; return m; }
  const stepDur = () => 60 / song.bpm / 4;
  const first = e => (Array.isArray(e) ? e[0] : e);

  // ---------- Аккорды ----------
  // У аккорда связки своя тональность (ch.key): он строится от аккорда, в который ведёт
  const keyOf = ch => (ch.key != null ? ch.key : song.key);
  const chordId = ch => ch.sym + ':' + keyOf(ch) + ':' + ch.mode;
  function chordAt(s, bar, st) {
    const x = (bar + st / 16) / s.chordBars, e = s.prog[Math.floor(x + 1e-9) % s.prog.length];
    return Array.isArray(e) ? e[(x + 1e-9) % 1 < 0.5 ? 0 : 1] : e;
  }
  function turnAt(s, bar, st) {
    if (!s.tr || bar !== s.len - 1) return null;
    let c = null;
    for (const [k, ch] of s.tr.turn) if (st >= k) c = ch;
    return c;
  }
  // Аккорд с учётом связки в последнем такте секции
  const chordNow = (s, bar, st) => turnAt(s, bar, st) || chordAt(s, bar, st);
  function chordStarts(s, bar, st) {
    if (s.tr && bar === s.len - 1 && s.tr.turn.some(([k]) => k === st)) return true;
    if (st % 8) return false;
    if (st === 0 && bar % 2 === 0) return true; // и без смены аккорд берётся заново каждые два такта
    const pos = bar * 16 + st - 1;
    return chordAt(s, pos >> 4, pos & 15) !== chordAt(s, bar, st);
  }
  // Сколько шагов звучит аккорд от этого шага до следующей смены
  function chordSpan(s, bar, st) {
    const pos = bar * 16 + st, endSec = s.len * 16, unit = (Math.floor(pos / 32) + 1) * 32;
    let end = (Math.floor(pos / 8) + 1) * 8;
    if (turnAt(s, bar, st)) end = endSec;
    else { const cur = chordAt(s, bar, st); while (end < unit && chordAt(s, end >> 4, end & 15) === cur) end += 8; }
    end = Math.min(end, endSec);
    if (s.tr) for (const [k] of s.tr.turn) { const p = (s.len - 1) * 16 + k; if (p > pos && p < end) end = p; }
    return end - pos;
  }
  const chordMidis = ch => MG.chordMidis(fold(keyOf(ch) + 24, 55, 66), ch);
  const chordName = ch => MG.chordName(ch, keyOf(ch));
  const top = k => (song.pal.top && song.pal.top[k] != null ? song.pal.top[k] : TOP[k]);
  const voiceOf = (ch, prev) => MG.voice(chordMidis(ch), prev, top('voice')[0], top('voice')[1], song.pal.rootless);
  const leadBase = key => fold(key + 24, top('lead')[0], top('lead')[1]); // мелодия — над аккордами

  // ---------- Песня ----------
  // Гармонии и темы песни. keep — что оставить из прежнего материала (при перегенерации части)
  function compose(keep) {
    const pal = song.pal, th = song.theme = Object.assign({}, keep);
    if (!th.harm) th.harm = MG.harmony(r, song.mode, pal.ext);
    if (!th.cb) th.cb = r.pick(pal.cb);
    const sl = role => MG.slots(th.harm[role], 8, th.cb / (pal.wide || 1));
    if (!th.hookProf) { th.hookProf = r.weighted(pal.hook); th.verseProf = r.weighted(pal.verse); }
    if (!th.hook) {
      const hp = MG.MEL[th.hookProf], vp = MG.MEL[th.verseProf];
      th.hook = MG.theme(r, sl('B'), hp);
      th.hook2 = MG.varyTheme(r, th.hook, sl('B'), r.pick(['orn', 'tail', 'lift', 'tail']));
      th.hookThin = MG.varyTheme(r, th.hook, sl('B'), 'thin');
      th.verse = MG.theme(r, sl('A'), vp);
      th.verse2 = MG.varyTheme(r, th.verse, sl('A'), r.pick(['tail', 'orn']));
      th.resp = MG.respond(r, th.verse, sl('A'), vp);
      th.bridge = MG.theme(r, sl('C'), MG.MEL[th.verseProf === 'riff' ? 'hook' : 'lazy'], 24);
      if (pal.wide === 2) for (const k of ['hook', 'hook2', 'hookThin', 'verse', 'verse2', 'resp', 'bridge']) th[k] = widen(th[k]);
    }
    if (!th.drums) th.drums = MG.drumPattern(r, r.weighted(pal.drums));
    if (!th.bass) { th.bassStyle = r.weighted(pal.bass); th.bass = MG.bassPattern(r, th.bassStyle, th.drums); }
    if (!th.arp) th.arp = MG.arp(r, pal.arpRate);
    return th;
  }
  // Тема вдвое крупнее: каждый её такт растягивается на два
  function widen(bars) {
    const out = Array.from({ length: bars.length * 2 }, () => []);
    bars.forEach((b, bi) => { for (const n of b) out[bi * 2 + (n.s >= 8 ? 1 : 0)].push(Object.assign({}, n, { s: (n.s * 2) % 16, len: n.len * 2 })); });
    out.form = bars.form;
    return out;
  }
  const bassTone = style => (style === 'acid' ? 'acid' : style === '808' ? '808' : song.kit.bass);

  M.newSong = function (seed) {
    const fixed = Number.isFinite(seed);
    song.seed = fixed ? seed >>> 0 : (Math.random() * 4294967296) >>> 0;
    r = U.rng(song.seed); hr = U.rng(song.seed ^ 0x5bd1e995);
    const names = Object.keys(PAL).filter(n => fixed || n !== song.palName);
    song.palName = cfg.style && PAL[cfg.style] ? cfg.style : r.pick(names);
    const pal = song.pal = PAL[song.palName];
    song.bpm = cfg.bpm || r.int(pal.bpm[0], pal.bpm[1]);
    song.swing = cfg.swing != null ? cfg.swing : r.range(pal.swing[0], pal.swing[1]);
    song.key = cfg.key != null ? fold(36 + cfg.key, 33, 44) : 33 + r.int(0, 11);
    song.mode = cfg.mode || r.weighted(pal.modes);
    song.homeKey = song.key;
    inten = intensity; hotBars = calmBars = 0;
    // инструменты песни: секции берут их отсюда, а меняются они по одному за переход
    song.kit = {
      bass: r.weighted(pal.bassTone), arp: r.weighted(pal.arp), pad: r.weighted(pal.pad),
      stab: r.weighted(pal.stab), lead: r.weighted(pal.lead), lead2: r.weighted(pal.lead2), snare: r.weighted(pal.snare),
      percF: r.pick([520, 680, 800, 1040]), comp: MG.comp(r, r.weighted(pal.comp)),
    };
    song.kit.live = r.chance(pal.live || 0);
    S.liveDrums(song.kit.live);
    want(pal);
    compose(null);
    song.count = 0; song.sec = null; song.voicing = null; song.pending = null; song.harmony = null;
    song.lastBass = song.lastLead = null; song.arpI = 0;
    heard.length = 0; lastHeard = null;
    steps.length = lit.length = 0; stepN = 0;
    song.nextT = ctx ? ctx.currentTime + 0.05 : 0;
    if (ctx) { S.stop(0.1); S.setTempo(song.bpm); S.setDuck(pal.duck); } // прошлая песня гаснет, а не обрывается
    activate(makeSection('intro', null), song.nextT);
    return song.seed;
  };

  // Записи инструментов палитры грузятся заранее, пока они не нужны
  const want = p => S.want([...p.arp, ...p.lead, ...p.lead2, ...p.stab].map(k => k[0]));

  // Куда модулировать: в родственную тональность; возвращает в исходную дроп. Смена готовится связкой
  function modKey() {
    const d = r.weighted([[5, 2], [7, 1.5], [-2, 1], [2, 1], [3, 1.2], [-3, 1], [1, 0.3]]);
    return fold(song.key + d, 31, 44);
  }

  // Одна замена инструмента за переход: тембр песни меняется постепенно
  function swapKit() {
    const T = song.pal, k = song.kit; // инструменты — только своего стиля
    switch (r.weighted([['arp', 3], ['pad', 2], ['lead2', 2], ['stab', 1.5], ['bass', song.pal.bassTone.length > 1 ? 1 : 0]])) {
      case 'arp': k.arp = r.weighted(T.arp); break;
      case 'pad': k.pad = r.weighted(T.pad); break;
      case 'lead2': k.lead2 = r.weighted(T.lead2); break;
      case 'stab': k.stab = r.weighted(T.stab); k.comp = MG.comp(r, r.weighted(song.pal.comp)); break;
      case 'bass': k.bass = r.weighted(song.pal.bassTone); break;
    }
  }

  function nextType(type) {
    if (song.pending) { const p = song.pending; song.pending = null; return p; }
    const opts = NEXT[type].map(([t, w]) => [t, Math.max(0.1, w * (1 + (SEC[t].e - 0.5) * (inten - 0.4) * 3))]);
    return r.weighted(opts);
  }

  function makeSection(type, prev) {
    const def = SEC[type], pal = song.pal, th = song.theme, kit = song.kit;
    const s = { type, def, len: r.pick(def.len) * (pal.wide || 1), key: song.key, mode: song.mode, prev: null, next: null, tr: null };
    if (prev) {
      if (type === 'drop') s.key = cfg.key == null ? song.homeKey : song.key;
      else if (cfg.key == null && cfg.modulate > 0 && r.chance((def.modulate ? 0.6 : 0.06) * cfg.modulate)) s.key = modKey();
      if (type !== 'drop' && r.chance(0.3)) swapKit();
    }
    // гармония и тема — по роли секции
    s.role = def.role;
    s.prog = th.harm[s.role]; s.chordBars = th.cb;
    // ритм: бит песни переходит из секции в секцию с вариациями, дроп узнаётся по своему биту
    if (def.drums === 'main') {
      if (type === 'drop') s.drums = clone(th.drums);
      else if (prev && isBeat(prev.drums) && r.chance(0.55)) s.drums = clone(prev.drums);
      else if (r.chance(0.7)) s.drums = clone(th.drums);
      else s.drums = MG.drumPattern(r, r.weighted(pal.drums));
      if (type !== 'drop' || r.chance(0.4)) MG.mutateDrums(r, s.drums, 0.4);
    } else if (def.drums === 'alt') s.drums = MG.drumPattern(r, r.weighted(pal.drums.concat(song.palName === 'chip' ? [] : [['half', 1.5], ['break', 1]])));
    else s.drums = MG.drumPattern(r, r.pick(def.drums));
    s.kick = pal.kick; s.snare = kit.snare; s.percF = kit.percF;
    // бас
    s.useBass = r.chance(def.bass) || type === 'drop' || type === 'groove';
    if (def.bassStyle && song.palName !== 'trap') {
      s.bassStyle = def.bassStyle;
      s.bass = MG.bassPattern(r, s.bassStyle, s.drums);
    } else if (type === 'drop' || r.chance(0.4)) { s.bassStyle = th.bassStyle; s.bass = clone(th.bass); }
    else if (prev && prev.bassStyle !== 'long' && r.chance(0.5)) { s.bassStyle = prev.bassStyle; s.bass = clone(prev.bass); MG.mutateBass(r, s.bass); }
    else { s.bassStyle = r.weighted(pal.bass); s.bass = MG.bassPattern(r, s.bassStyle, s.drums); }
    s.bassTone = bassTone(s.bassStyle);
    // остальные партии
    const lay = pal.lay, P = (x, k) => r.chance(Math.min(1, x * (lay[k] || 1)));
    s.useArp = P(def.arp, 'arp') || (type === 'drop' && lay.arp >= 1);
    s.arp = type === 'drop' || r.chance(0.35) ? clone(th.arp) : prev && r.chance(0.4) ? clone(prev.arp) : MG.arp(r, pal.arpRate);
    s.arpTone = kit.arp;
    s.usePad = P(def.pad, 'pad') || type === 'intro' || type === 'break'; s.padTone = kit.pad;
    s.useStab = P(def.stab, 'stab'); s.stabTone = kit.stab; s.comp = kit.comp;
    s.useLead = type === 'drop' || (def.lead > 0 && r.chance(Math.min(1, def.lead * (pal.leadP || 0.9) + 0.1)));
    // под мелодией середина не забивается: арпеджио или аккорды, редко всё сразу
    if (s.useLead && s.useArp && s.useStab && r.chance(0.6)) { if (r.chance(lay.arp / (lay.arp + lay.stab))) s.useStab = false; else s.useArp = false; }
    if (!s.usePad && !s.useArp && !s.useStab) { if (lay.stab > lay.pad) s.useStab = true; else s.usePad = true; }
    // Мелодия. В дропе — тема припева на главном голосе, во втором проведении с вариацией; в брейке — она же,
    // прореженная, на мягком голосе; в груве — тема куплета, в её паузах отвечает аккомпанемент; у бриджа своя
    melody(s);
    s.fillP = r.range(0.45, 0.9);
    s.sw = handoff(prev, s);
    return s;
  }
  function melody(s) {
    const th = song.theme, kit = song.kit;
    s.resp = null; s.double = null;
    switch (s.type) {
      case 'drop': s.mel = th.hook; s.mel2 = th.hook2; s.leadTone = kit.lead;
        s.double = top('double') ? r.weighted([[null, 2], ['oct', 2], ['third', 1]]) : null; break;
      case 'break': s.mel = th.hookThin; s.mel2 = th.hookThin; s.leadTone = kit.lead2; break;
      case 'bridge': s.mel = s.mel2 = th.bridge; s.leadTone = r.chance(0.5) ? kit.lead : kit.lead2; break;
      default: s.mel = th.verse; s.mel2 = th.verse2; s.leadTone = kit.lead2; s.resp = th.resp;
    }
  }
  const melBar = (s, bar) => { const L = s.mel.length; return (Math.floor(bar / L) & 1 ? s.mel2 : s.mel)[bar % L]; };

  // С какого такта новой секции партия играет свой материал. До него доигрывает партия предыдущей
  // секции: старое арпеджио звучит поверх новой гармонии, а новые партии входят по очереди.
  function handoff(prev, s) {
    const sw = { bass: 0, arp: 0, pad: 0, stab: 0, lead: 0, kick: 0, snare: 0, hat: 0, perc: 0 };
    if (!prev || s.type === 'drop' || prev.type === 'build') return sw; // в дроп всё входит разом
    const lim = Math.max(0, Math.min(4, s.len - 2));
    const pick = w => Math.min(lim, r.weighted(w));
    for (const k of LAYERS) sw[k] = pick([[0, 3], [1, 2], [2, 2], [4, 0.6]]);
    if (LAYERS.every(k => sw[k] > 0)) sw[r.pick(LAYERS)] = 0; // что-то меняется точно на сильную долю
    if (s.len >= 2 * s.mel.length && s.type === 'groove' && r.chance(0.5)) sw.lead = s.mel.length; // сначала грув, тема — со второго проведения
    else if (s.len >= 8 && s.type !== 'break' && r.chance(0.25)) sw.lead = 4;   // мелодия вступает со второй фразы
    if (s.type === 'break') { sw.bass = Math.min(sw.bass, 1); return sw; } // ударные уходят сразу — это и есть брейк
    if (!isBeat(prev.drums)) {
      // ударные входят слоями: бочка, потом хэты, потом малый и перкуссия
      sw.hat = pick([[0, 1], [1, 2], [2, 1]]);
      sw.snare = Math.max(sw.hat, pick([[1, 1], [2, 2], [4, 0.8]]));
      sw.perc = Math.max(sw.snare, pick([[2, 1], [4, 1]]));
    } else if (r.chance(0.5)) sw.hat = sw.perc = pick([[1, 2], [2, 1]]);
    else sw.kick = sw.snare = pick([[1, 2], [2, 1]]);
    return sw;
  }

  // План перехода s → n: связующие аккорды в последнем такте, затакт, подход баса и эффекты
  function transition(s, n) {
    const at = song.bar * 16 + song.step;            // первый ещё не сыгранный шаг
    const end = s.len * 16, lastBar = end - 16;
    const from = s.type, to = n.type, fromBuild = from === 'build';
    const mod = n.key !== song.key;
    const tc = first(n.prog[0]), tMinor = tc.minor, tRoot = n.key + tc.root;
    let W;
    if (mod) W = [['V7', 3], ['iiV', 2]];             // модуляция через доминанту новой тональности
    else if (to === 'drop') W = [['V7', 3], [tMinor ? 'bVIbVII' : 'IVV', 2.5], ['iiV', 1]];
    else if (to === 'break') W = [['sus', 2], ['plagal', 2], ['pedal', 1.5], ['none', 1]];
    else if (to === 'build') W = [['pedal', 2.5], ['V7', 1], ['none', 1]];
    else W = [['V7', 2], ['iiV', 1.5], ['pedal', 1.5], [tMinor ? 'bVIbVII' : 'IVV', 1],
      ['tritone', song.palName === 'lofi' || song.palName === 'house' ? 1 : 0.2], ['none', 0.8]];
    let kind = r.weighted(W);
    if (kind === 'sus' && /^sus/.test(tc.suf)) kind = 'plagal'; // задержание в аккорд, который сам sus, ничего не разрешает
    if (kind === 'pedal') {
      // органный пункт годится, если будущий корень не ложится полутоном выше звука звучащих над ним аккордов
      const pc = tRoot % 12;
      for (const b of to === 'build' ? [s.len - 2, s.len - 1] : [s.len - 1]) for (const st of [0, 8]) {
        const ch = chordAt(s, Math.max(0, b), st);
        if (ch.tones.some(x => (((pc - song.key - ch.root - x.semi) % 12) + 12) % 12 === 1)) kind = 'none';
      }
    }
    // аккорд связки — «тоника» своей маленькой тональности, отстоящей от цели на semi полутонов
    const C = (semi, sym) => Object.assign({}, MG.chord(sym, tMinor ? 'aeolian' : 'ionian'), { key: fold(tRoot + semi, 33, 44) });
    const plan = {
      V7: [[8, C(7, 'I7')]], iiV: [[0, C(2, tMinor ? 'ih7' : 'i7')], [8, C(7, 'I7')]],
      IVV: [[0, C(5, 'I')], [8, C(7, 'I7')]], bVIbVII: [[0, C(8, 'I')], [8, C(10, 'I')]],
      tritone: [[8, C(1, 'I7')]], sus: [[8, C(0, 'Isus4')]], plagal: [[0, C(5, tMinor ? 'i' : 'I')]],
    }[kind] || [];
    // при переходе по кнопке посреди такта связка сдвигается на оставшиеся шаги, а не помещается — выпадает
    const turn = [], from0 = Math.max(0, at - lastBar);
    for (const [k, c] of plan) {
      const kk = Math.max(k, from0);
      if (kk > 13) continue;
      if (turn.length && turn[turn.length - 1][0] === kk) turn.pop();
      turn.push([kk, c]);
    }
    if (plan.length && !turn.length) kind = 'none';
    const tr = {
      kind, mod, tgt: Object.assign({}, tc, { key: n.key }), turn,
      pedalFrom: kind === 'pedal' ? Math.max(at, lastBar - (to === 'build' ? 16 : 0)) : Infinity,
      approach: n.useBass && kind !== 'pedal' && !fromBuild && r.chance(0.6),
      hp: to === 'drop' ? r.chance(fromBuild ? 0.7 : 0.4) : fromBuild && r.chance(0.3),
      thr: r.chance(to === 'break' ? 0.8 : to === 'drop' ? 0.15 : 0.35),
      swell: !fromBuild && to !== 'break' && r.chance(to === 'drop' ? 0.85 : 0.45),
      T: null, pk: [],
    };
    // затакт мелодии: несколько аккордовых звуков, подбирающихся к первой ноте новой секции;
    // в нарастании он звучит до паузы перед дропом и тянется через неё
    if (n.useLead && n.sw.lead === 0 && r.chance(fromBuild ? 0.5 : 0.65)) {
      const f0 = n.mel[0][0];
      if (f0 && f0.s < 4) {
        tr.T = MG.deg2midi(leadBase(n.key), f0.ch, f0.deg);
        tr.pk = r.pick(fromBuild ? [[8, 10, 12], [10, 12]] : [[12, 14], [10, 12, 14], [8, 11, 14]]).filter(k => lastBar + k >= at);
      }
    }
    tr.leadFrom = lastBar + Math.min(tr.turn.length ? tr.turn[0][0] : 16, tr.pk.length ? tr.pk[0] : 16);
    // эффекты: pos — шаг секции, на котором эффект запускается; длительность — до границы секций
    const fx = tr.fx = [];
    const add = (pos, fn) => fx.push({ pos: Math.max(pos, at), fn });
    if (tr.hp) add(fromBuild ? lastBar - 16 : lastBar, (t, d) => S.hpSweep(t, fromBuild ? 240 : 300, d));
    if (tr.thr) add(end - 4, (t, d) => S.throw(t, d, 16 * stepDur()));
    if (tr.swell) add(to === 'drop' ? lastBar : lastBar + 8, (t, d) => { if (!cfg.mute.drums) S.swell(t, d, to === 'drop' ? 1 : 0.7); });
    return tr;
  }

  function planNext(s, type) {
    const n = makeSection(type, s);
    s.next = n; s.nextType = type;
    s.tr = transition(s, n);
  }

  function activate(n, t0) {
    const old = song.sec;
    if (old) old.prev = null; // цепочка секций не растёт
    n.prev = old;
    if (cfg.key == null) song.key = n.key;
    song.sec = n; song.bar = 0; song.step = 0; song.count++;
    hotBars = calmBars = 0;
    if (ctx) { S.hpReset(t0); sectionFx(n, t0); }
  }

  // Фильтр синтезаторов (ударные и бас он не трогает): нарастание сначала прикрывается и раскрывается
  // к дропу. В остальных секциях фильтр открыт — музыка нигде не звучит «из-под одеяла».
  function sectionFx(s, t) {
    const L = s.len * 16 * stepDur();
    if (s.type === 'build') S.lpPath(t, [[18000, 0], [2200, L * 0.35], [18000, L * 0.65]]);
    else S.setLp(t, 18000, 0.08);
  }

  // Каждые 4 такта материал немного мутирует, слои включаются/выключаются
  function evolve(s) {
    const e = cfg.evolve;
    if (e <= 0) return;
    const p = x => r.chance(Math.min(1, x * e));
    if (p(0.6)) MG.mutateDrums(r, s.drums, (0.3 + inten * 0.6) * e);
    if (p(0.35) && s.bassStyle !== 'long') MG.mutateBass(r, s.bass);
    if (p(0.2)) s.arp.mode = r.pick(['up', 'down', 'updown', 'pattern', 'broken']);
    if (p(0.2)) s.arp.oct = r.int(1, 2);
    if (p(0.2)) s.arp.pat = MG.arpPat(r);
    if (p(0.15)) s.useStab = !s.useStab && s.def.stab > 0;
    if (p(0.12) && s.type !== 'build') s.useArp = !s.useArp;
    if (!s.usePad && !s.useArp && !s.useStab) s.usePad = true;
    if (!s.useLead && s.def.lead > 0 && p(0.3 * (0.5 + inten))) { s.useLead = true; s.sw.lead = 0; }
  }

  // ---------- Проигрывание шага ----------
  function bassNote(n, ch, next) {
    const lo = song.pal.bassLo || 29;
    const root = fold(keyOf(ch) + ch.root, lo, lo + 11);
    const at = lo2 => { const x = ((ch.scale[(ch.L + lo2) % 7] - ch.root) % 12 + 12) % 12; return x; }; // ступень гаммы аккорда над основным тоном
    const tone = i => (ch.tones[i] ? ch.tones[i].semi : null);
    switch (n) {
      case 'o': return root + 12;
      case 'O': return root + 24;
      case 'f': return root + (ch.tones.find(x => x.semi >= 6 && x.semi <= 8) || { semi: 7 }).semi;
      case 't': return root + (tone(1) != null && tone(1) <= 5 ? tone(1) : 7);
      case 's': return root + (tone(3) != null && tone(3) >= 9 && tone(3) <= 11 ? tone(3) : at(6) >= 9 ? at(6) : 7) - (root + 10 > lo + 16 ? 12 : 0);
      case 'u': return root + (at(1) || 2);
      case 'd': return root + at(6) - 12;
      case 'a': {
        const nr = fold(keyOf(next) + next.root, root - 6, root + 6);
        return nr === root ? root + 7 : hr.chance(0.5) ? nr - 1 : nr + 1;
      }
      default: return root;
    }
  }
  // Подход баса к корню новой секции: полутон снизу/сверху или квинта
  function approachNote(tgt) {
    const lo = song.pal.bassLo || 29;
    return fold(keyOf(tgt) + tgt.root, lo, lo + 11) + r.weighted([[-1, 3], [1, 1], [-5, 1.2], [7, 0.6]]);
  }

  function playDrums(t, s, st, bar, sd) {
    const last = bar === s.len - 1, pal = song.pal, i = (bar & 1) * 16 + st;
    if (st === 0) {
      s.fill = null;
      if ((s.type !== 'build' || pal.softBuild) && (bar % 4 === 3 || last) && (last || r.chance(s.fillP)) && isBeat(s.drums)) {
        const big = last || bar % 8 === 7;
        let kind = last && s.nextType === 'drop' ? r.pick(['dropout', 'roll', 'kicks']) : r.weighted(pal.fills);
        if (!big && BIG_FILL[kind]) kind = r.pick(['short', 'flam', 'dropout']); // посреди фразы — короткая сбивка
        s.fill = MG.fill(r, kind);
      }
    }
    if (s.type === 'build' && last && st >= 14) return; // тишина перед дропом
    // в спокойных стилях нарастание — тот же бит со сбивкой в конце, без дроби малого
    if (s.type === 'build' && !pal.softBuild) {
      const prog = (bar * 16 + st) / (s.len * 16);
      // первую половину нарастания продолжается бит предыдущей секции, поверх — дробь малого
      const pv = s.prev && isBeat(s.prev.drums) && prog < 0.5 ? s.prev.drums : null;
      if (pv) {
        if (pv.kick[i]) S.kick(t, pv.kick[i], s.kick);
        if (pv.hat[i]) S.hat(t, pv.hat[i], false);
        if (pv.open[i]) S.hat(t, pv.open[i], true);
      } else {
        if (st % 4 === 0 && prog < 0.8) S.kick(t, 0.85, s.kick);
        if (st % 2 === 0) S.hat(t, 0.3 + prog * 0.4, false);
      }
      const rate = prog < 0.5 ? 4 : prog < 0.75 ? 2 : 1;
      const sn = s.snare === 'chip' ? 'chip' : 'snare';
      if (st % rate === 0) S.snare(t, 0.25 + prog * 0.6, sn);
      if (prog > 0.85) S.snare(t + sd / 2, 0.35 + prog * 0.5, sn);
      return;
    }
    // каждая часть установки может ещё доигрывать рисунок предыдущей секции
    const D = c => (s.prev && bar < s.sw[c] ? s.prev.drums : s.drums);
    const pk = D('kick'), ps = D('snare'), ph = D('hat'), pp = D('perc');
    const f = s.fill, inFill = f && st >= f.from;
    const vj = () => hr.range(0.93, 1.07), tj = k => hr.range(-k, k);
    const quiet = inten < 0.28;
    if (pk.kick[i] && (!inFill || f.keepKick) && !(quiet && pk.kick[i] < 0.7)) S.kick(t, pk.kick[i] * vj(), s.kick);
    if (ps.snare[i] && !inFill) {
      const v = ps.snare[i], ghost = v < 0.5;
      // призвуки — всегда малым, тихо; основной удар чуть оттянут в ленивых стилях
      if (ghost) { if (!quiet && s.snare !== 'chip') S.snare(t + tj(0.004), v * vj(), 'snare'); }
      else S.snare(t + (pal.late || 0), v * vj(), s.snare);
    }
    if (!inFill) {
      if (ph.hat[i]) S.hat(t + tj(0.003), ph.hat[i] * vj(), false);
      if (ph.open[i]) S.hat(t, ph.open[i], true);
      if (ph.roll && st % 4 === 2 && hr.chance(ph.roll * (0.5 + inten))) {
        const n = hr.pick([2, 3, 4, 6]);
        for (let k = 1; k < n; k++) S.hat(t + (k * 2 * sd) / n, 0.3 + 0.25 * (k / n), false);
      }
      if (pp.shaker[i] && mix.percussion) S.shaker(t + tj(0.004), pp.shaker[i] * vj());
      if (pp.perc[i] && mix.percussion) S.perc(t + tj(0.004), pp.perc[i] * vj(), s.percF * (i % 3 === 0 ? 1.3 : 1));
      if (mix.lift && st === 14 && !pp.perc[i]) S.perc(t, 0.3, s.percF * 1.5);
      if (mix.extra && isBeat(ph) && !ph.hat[i] && !ph.open[i] && st % 2 === 1 && hr.chance(0.6)) S.hat(t, 0.22, false);
    }
    if (inFill) {
      for (const e of f.ev) {
        if (e.s !== st) continue;
        const te = t + e.sub * sd;
        if (e.i === 'snare') S.snare(te, e.v, s.snare === 'chip' ? 'chip' : 'snare');
        else if (e.i === 'tom') { if (s.snare === 'chip') S.snare(te, e.v * 0.8, 'chip'); else S.tom(te, e.v, e.f); }
        else if (e.i === 'kick') S.kick(te, e.v, s.kick);
        else if (e.i === 'open') S.hat(te, e.v, true);
      }
    }
  }

  // Затакт: аккордовые звуки связки, ближайшие к первой ноте мелодии новой секции
  function pickup(t, s, tr, st, sd) {
    if (!tr.pkNotes) {
      const up = r.chance(0.65), pcs = song.voicing.map(m => m % 12), cand = [];
      for (let m = tr.T - 14; m <= tr.T + 14; m++) if (m !== tr.T && pcs.includes(((m % 12) + 12) % 12) && (up ? m < tr.T : m > tr.T)) cand.push(m);
      cand.sort((a, b) => Math.abs(a - tr.T) - Math.abs(b - tr.T));
      tr.pkNotes = cand.slice(0, tr.pk.length).reverse();
    }
    const i = tr.pk.indexOf(st), m = tr.pkNotes[i];
    if (m == null) return;
    const nx = i + 1 < tr.pk.length ? tr.pk[i + 1] : 16;
    S.lead(t, m, (nx - st) * sd * 0.85, 0.5 + 0.12 * i, s.next.leadTone, { pan: 0.05 });
    song.lastLead = m;
  }

  function playStep(t0) {
    const s = song.sec, st = song.step, bar = song.bar, pos = bar * 16 + st;
    if (st === 0) {
      inten += (intensity - inten) * 0.55;
      mix = MG.arrangement(s.type, bar, inten);
      S.expression(t0, inten);
      hotBars = inten >= 0.68 ? hotBars + 1 : 0;
      calmBars = inten <= 0.32 ? calmBars + 1 : 0;
      // Долгий высокий накал приближает нарастание к границе фразы; затишье даёт дропу передышку
      if (!s.next && bar >= 1) {
        const type = hotBars >= 2 && ['intro', 'break', 'groove'].includes(s.type) ? 'build'
          : calmBars >= 4 && bar >= 4 && s.type === 'drop' ? 'break' : null;
        if (type) { s.len = Math.min(s.len, Math.ceil((bar + 2) / 4) * 4); planNext(s, type); }
      }
    }
    heard.push({ t: t0, s, bar, st, key: song.key, mix });
    if (heard.length > 256) heard.shift();
    steps.push({ t: t0, n: stepN++, e: s.def.e, bpm: song.bpm, type: s.type, bar, len: s.len });
    if (steps.length > 256) steps.shift();
    if (!s.next && bar >= s.len - 2) planNext(s, nextType(s.type));
    const tr = s.tr || NO_TR;
    const sd = stepDur();
    const t = t0 + (st % 2 === 1 ? song.swing * 2 * sd : 0);
    const last = bar === s.len - 1;
    for (const f of tr.fx) if (f.pos === pos) f.fn(t0, (s.len * 16 - pos) * sd); // без свинга: эффект кончается ровно на границе
    const ch = chordNow(s, bar, st);
    // аккорд следующего такта (в конце секции — первый аккорд новой)
    const next = last ? (s.next ? tr.tgt : chordAt(s, 0, 0)) : chordNow(s, bar + 1, 0);
    const harmony = chordId(ch);
    const chStart = chordStarts(s, bar, st) || harmony !== song.harmony || song.resync;
    song.harmony = harmony; song.resync = false;
    const silent = s.type === 'build' && last && st >= 14;
    const mute = cfg.mute;
    const L = k => (s.prev && bar < s.sw[k] ? s.prev : s); // чей материал сейчас играет партия

    // акцент начала секции
    if (bar === 0 && st === 0 && song.count > 1) {
      if (s.type === 'drop' && !mute.drums) S.impact(t, 1);
      else if ((s.type === 'groove' || s.type === 'bridge') && !mute.drums) S.crash(t, 0.8);
      else if (s.type === 'break') S.downlift(t, 1.5);
    } else if (st === 0 && bar === s.mel.length && s.type === 'drop' && !mute.drums) S.crash(t, 0.7); // второе проведение темы
    if (s.type === 'build' && st === 0 && bar === Math.max(0, s.len - 2)) S.riser(t, Math.min(2, s.len) * 16 * sd, song.pal.softBuild ? 0.5 : 1);

    if (!mute.drums) playDrums(t, s, st, bar, sd);

    // голоса аккорда (для пэда, аккордов, арпеджио); смена аккорда — и для цветомузыки: корень и длительность
    if (chStart || !song.voicing) song.voicing = voiceOf(ch, song.voicing);
    if (chStart) light(t0, 'chord', 1, chordMidis(ch)[0], chordSpan(s, bar, st) * sd);

    // бас; органный пункт — корень новой секции уже звучит под последними аккордами старой
    const sb = L('bass'), pedal = pos >= tr.pedalFrom;
    if (st === 0 || !s.bassBar) s.bassBar = MG.bassBar(sb.bass, sb.drums, bar, inten);
    if (sb.useBass && !silent && !mute.bass) {
      const bch = pedal ? tr.tgt : ch;
      const cut = tr.approach && last ? 14 : 16; // перед подходом ноты баса не тянутся через него
      if (st >= cut) {
        if (st === cut) {
          const m = approachNote(tr.tgt);
          S.bass(t, m, 2 * sd * 0.95, 0.85, sb.bassTone, { slide: sb.bassTone === '808' ? song.lastBass : null });
          song.lastBass = m;
        }
      } else {
        const ev = s.bassBar.find(e => e.s === st);
        if (ev) {
          const midi = bassNote(ev.n, bch, next);
          const dur = Math.max(0.05, Math.min(ev.len, cut - st, chordSpan(s, bar, st)) * sd * 0.95);
          S.bass(t, midi, dur, (0.82 + ev.acc * 0.18) * (0.88 + 0.12 * inten) * hr.range(0.96, 1.04), sb.bassTone,
            { accent: ev.acc, slide: ev.slide && song.lastBass ? song.lastBass : null });
          song.lastBass = midi;
        } else if (chStart && st !== 0 && !pedal) {
          // смена аккорда посреди такта — переподтвердить корень
          const nx = s.bassBar.find(e => e.s > st);
          const midi = bassNote('r', bch, next);
          S.bass(t, midi, Math.max(0.05, (Math.min(nx ? nx.s : 16, cut) - st) * sd * 0.95), 0.9, sb.bassTone);
          song.lastBass = midi;
        }
      }
    }

    const leadOn = s.useLead && bar >= s.sw.lead && !mute.lead;
    const notes = leadOn ? melBar(s, bar) : null;
    const leadBusy = !!notes && pos < tr.leadFrom && notes.some(n => n.s <= st && n.s + n.len > st);
    // ответ на паузу мелодии — отголосок её фразы голосом арпеджио
    const resp = leadOn && s.resp ? s.resp[bar % s.resp.length] : null;
    const respBusy = !!resp && resp.length > 0;

    // пэд и аккорды
    const sp = L('pad'), ss = L('stab');
    const padIn = !chStart && st === 0 && bar > 0 && bar === s.sw.pad && s.usePad; // пэд новой секции вступает посреди аккорда
    if (sp.usePad && (chStart || padIn) && !silent && !mute.pad) {
      S.pad(t, song.voicing, chordSpan(s, bar, st) * sd, 0.8 + 0.3 * (1 - inten), sp.padTone);
    }
    if (ss.useStab && !silent && !mute.stab) {
      const ev = ss.comp.find(e => e.s === st);
      if (ev && (!leadBusy || ev.s % 4 !== 0 || ev.s === 0)) {
        const keys = /piano|guitar/.test(ss.stabTone);
        // синкопа берёт аккорд следующего такта заранее
        const push = ev.next && chordId(next) !== harmony;
        const v = push ? voiceOf(next, song.voicing) : song.voicing;
        const len = Math.min(ev.len, push ? 16 : chordSpan(s, bar, st)) * sd * (ev.len > 1 ? 0.95 : keys ? 2.6 : 1.5);
        S.stab(t + hr.range(0, 0.006), v.map(m => m + (keys ? 0 : 12)), len, (leadBusy ? 0.6 : 0.85) * hr.range(0.92, 1.06) * (st % 4 === 0 ? 1 : 0.9),
          ss.stabTone, hr.range(-0.25, 0.25));
      }
    }

    // арпеджио; под мелодией — на октаву ниже и в одну октаву, чтобы не спорить с ней
    const sa = L('arp');
    if (sa.useArp && !silent && !mute.arp && !respBusy) {
      const a = Object.assign({}, sa.arp, { oct: leadOn ? 1 : Math.min(sa.arp.oct, top('arpSpan')) });
      const tones = song.voicing.map(m => m + (leadOn ? 0 : top('arpUp')));
      const vel = (leadBusy ? 0.5 : 0.85) * hr.range(0.93, 1.05);
      if (a.rate === 3) {
        if (st % 4 === 0 && !leadBusy) for (let i = 0; i < (inten < 0.3 ? 2 : 3); i++) {
          S.pluck(t0 + (i * 4 * sd) / 3, MG.arpNote(a, tones, song.arpI++), ((4 * sd) / 3) * a.gate, vel * (i ? 0.85 : 1), sa.arpTone, (i - 1) * a.pan);
        }
      } else if (st % Math.max(a.rate, mix.arpStride) === 0 && a.mask[st] && (!leadBusy || st % 2 === 0)) {
        S.pluck(t, MG.arpNote(a, tones, song.arpI++), sd * a.rate * a.gate, vel * (st % 4 === 0 ? 1 : st % 2 === 0 ? 0.85 : 0.7), sa.arpTone,
          (song.arpI % 2 ? 1 : -1) * a.pan);
      }
    }
    if (respBusy && !silent && !mute.arp && pos < tr.leadFrom) {
      const base = leadBase(song.key) + top('respUp');
      for (const n of resp) if (n.s === st) S.pluck(t, MG.deg2midi(base, n.ch, n.deg), n.len * sd * 0.9, n.vel, sa.arpTone, 0.3);
    }

    // мелодия; в связке она замолкает и уступает место затакту
    if (notes && !silent && pos < tr.leadFrom) {
      const base = leadBase(song.key);
      const dbl = s.double && (bar >= s.mel.length || mix.extra) ? s.double : null; // второе проведение — с удвоением
      for (const n of notes) {
        if (Math.floor(n.s) !== st) continue;
        const midi = MG.deg2midi(base, n.ch, n.deg);
        const len = Math.max(0.5, Math.min(n.len, tr.leadFrom - pos));
        const tn = t + hr.range(0, 0.008);
        const vel = n.vel * (0.85 + 0.2 * inten) * hr.range(0.95, 1.05);
        const legato = song.lastLead && Math.abs(midi - song.lastLead) <= 4 && midi !== song.lastLead && len >= 2 && hr.chance(0.15);
        S.lead(tn, midi, len * sd * 0.94, vel, s.leadTone, { glide: legato ? song.lastLead : null, pan: 0.05 });
        if (dbl === 'oct') S.lead(tn, midi + 12, len * sd * 0.9, vel * 0.45, s.leadTone, { pan: -0.3 });
        else if (dbl === 'third') S.lead(tn, MG.deg2midi(base, n.ch, MG.nearChordDeg(n.ch, n.deg - 2, -1)), len * sd * 0.9, vel * 0.5, s.leadTone, { pan: -0.35 });
        song.lastLead = midi;
      }
    }
    if (last && tr.T != null && tr.pk.includes(st) && !mute.lead && s.next) pickup(t, s, tr, st, sd);
  }

  function advance() {
    song.nextT += stepDur();
    song.step++;
    if (song.step < 16) return;
    song.step = 0;
    song.bar++;
    const s = song.sec;
    if (song.bar >= s.len) activate(s.next || makeSection(nextType(s.type), s), song.nextT);
    else if (song.bar % 4 === 0) evolve(s);
  }

  // Запас, на который музыка расписана вперёд. Короткие заминки главного потока (кадр игры, сборка мусора)
  // в него помещаются; при долгой сетка тактов не сдвигается — пропущенные шаги молчат, и музыка
  // вступает ровно в долю.
  const AHEAD = 0.3;
  let skipping = false;
  function tick() {
    const A = AK.A;
    const now = ctx.currentTime;
    const on = !!(A.playing && A.musicOn && song.sec);
    if (on !== running) {
      running = on; S.gate(on);
      if (!on) { S.stop(); lit.length = steps.length = heard.length = 0; lastHeard = null; }
      else song.nextT = now + 0.05;
    }
    if (!on) { song.nextT = now + 0.05; return; }
    if (song.nextT < now + 0.01) {
      // Опоздавшие шаги не играем задним числом (ноты с прошедшим временем звучат все разом). После совсем
      // долгой остановки (вкладка спала) начинаем с текущего момента, после короткой — догоняем молча
      if (now - song.nextT > 2) song.nextT = now + 0.03;
      else {
        skipping = true;
        while (song.nextT < now + 0.01) { playStep(song.nextT); advance(); }
        skipping = false; song.resync = true;
        lit.length = 0;
      }
    }
    // в фоновой вкладке таймеры редкие — расписываем дальше вперёд
    const ahead = typeof document !== 'undefined' && document.hidden ? 1.2 : AHEAD;
    while (song.nextT < now + ahead) { playStep(song.nextT); advance(); }
  }
  // пока догоняем, синтезатор молчит
  for (const k of [...DRUM, ...TONAL]) { const f = S[k]; S[k] = (...a) => (skipping ? undefined : f(...a)); }
  for (const k of ['riser', 'swell', 'downlift', 'throw', 'hpSweep']) S[k] = (...a) => (skipping ? undefined : SY[k](...a));

  // ---------- API ----------
  M.init = function (c, dest, reverb, noise) {
    ctx = c;
    S.init(c, dest, reverb, noise);
    S.setTempo(song.bpm);
    if (!song.sec) M.newSong();
    else { S.setDuck(song.pal.duck); sectionFx(song.sec, ctx.currentTime); } // песня сочинена до запуска звука
    running = false; S.gate(false);
    if (timer != null) clearInterval(timer);
    timer = setInterval(tick, 25);
  };

  M.setIntensity = x => { if (Number.isFinite(x)) intensity = Math.max(0, Math.min(1, x)); };

  // Нота для звука кирпича: тон текущего аккорда, чем больше индекс — тем выше
  M.brickNote = idx => {
    const h = heardNow(), s = h.s;
    const ch = s ? chordNow(s, h.bar, h.st) : MG.chord('i7', 'aeolian');
    const base = fold((ch.key != null ? ch.key : h.key != null ? h.key : song.key) + 24, 52, 63);
    const tones = [0, 2, 4, 6, 8].map(d => fold(MG.deg2midi(base, ch, ch.L + d), base, base + 11));
    tones.sort((a, b) => a - b);
    const i = Math.max(0, Math.round(idx));
    return tones[i % 5] + 12 * Math.floor(i / 5);
  };

  // Тоника мажора с теми же нотами, что у звучащей песни (у минора — параллельного): в него ложатся простые мелодии
  const TO_MAJOR = { ionian: 0, dorian: -2, phrygian: -4, lydian: -5, mixolydian: -7, aeolian: 3, harmonic: 3 };
  M.majorRoot = () => fold((heardNow().s?.key ?? song.key) + (TO_MAJOR[song.mode] || 0) + 24, 60, 71);

  M.event = name => {
    if (!ctx || !AK.A.playing || !AK.A.musicOn) return;
    const s = song.sec;
    if (name === 'lose' && s) {
      S.dip();
      if (s.type === 'break' || (s.next && s.next.type === 'break')) return;
      if (s.type === 'build') {
        // нарастание не обрывается: дроп всё равно наступает, но короткий, и за ним брейк
        if (!s.next || s.next.type !== 'drop') planNext(s, 'drop');
        s.next.len = Math.min(s.next.len, 4);
        song.pending = 'break';
        return;
      }
      // брейк — с чётной тактовой черты секции (сетка фраз не ломается), а на связку остаётся
      // хотя бы полтакта
      let end = song.bar + 1;
      if (end % 2) end++; else if (song.step > 8) end += 2;
      s.len = Math.min(s.len, end);
      song.pending = null;
      planNext(s, 'break');
    }
    // Уровень пройден: тарелка. Через пару секунд игра начинает новую песню, и звучащая плавно гаснет
    // под её начало, поэтому нарастание здесь не запускается — оно бы оборвалось на полуслове.
    if (name === 'clear' && !cfg.mute.drums) S.crash(ctx.currentTime, 0.7);
  };

  // ---------- Ручное управление (music.html) ----------
  M.styles = Object.keys(PAL);
  M.sections = Object.keys(SEC);
  M.modes = Object.keys(MG.MODES);

  // Новая гармония или темы посреди песни: секция продолжает играть уже на новом материале
  function recompose(keep) {
    const s = song.sec;
    compose(keep);
    if (!s) return;
    s.prog = song.theme.harm[s.role]; s.chordBars = song.theme.cb;
    melody(s);
    song.voicing = null;
    if (s.next) { s.next = null; s.tr = null; }
  }

  // Применяет настройку сразу, не дожидаясь новой песни
  M.set = (k, v) => {
    switch (k) {
      case 'bpm':
        cfg.bpm = Number.isFinite(v) ? U.clamp(v, 60, 180) : null;
        if (cfg.bpm) { song.bpm = cfg.bpm; if (ctx) S.setTempo(song.bpm); } break;
      case 'swing': cfg.swing = Number.isFinite(v) ? U.clamp(v, 0, 0.2) : null; if (cfg.swing != null) song.swing = cfg.swing; break;
      case 'key': cfg.key = Number.isFinite(v) ? ((Math.round(v) % 12) + 12) % 12 : null; if (cfg.key != null) song.key = fold(36 + cfg.key, 33, 44); break;
      case 'mode': {
        cfg.mode = MG.MODES[v] ? v : null;
        if (cfg.mode && cfg.mode !== song.mode) {
          // у лада свои аккорды: гармония и темы сочиняются заново, ритм-секция остаётся
          song.mode = cfg.mode;
          const th = song.theme;
          if (th) recompose({ cb: th.cb, hookProf: th.hookProf, verseProf: th.verseProf, drums: th.drums, bassStyle: th.bassStyle, bass: th.bass, arp: th.arp });
        }
        break;
      }
      default: cfg[k] = v;
    }
  };

  // Перейти в секцию type со следующего такта (с той связкой, что успеет поместиться)
  M.queue = type => {
    const s = song.sec;
    if (!s || !SEC[type]) return;
    s.len = song.bar + 1;
    song.pending = null;
    planNext(s, type);
  };

  // Перегенерировать часть материала текущей секции. Новое становится темой песни
  // и дальше переходит в следующие секции.
  M.regen = part => {
    const s = song.sec;
    if (!s) return;
    const kit = song.kit, th = song.theme, pal = song.pal, T = pal;
    const rest = Object.assign({}, th);
    switch (part) {
      case 'chords': for (const k of ['harm', 'hook', 'hook2', 'hookThin', 'verse', 'verse2', 'resp', 'bridge']) delete rest[k]; recompose(rest); break;
      case 'drums':
        s.drums = MG.drumPattern(r, r.weighted(pal.drums)); th.drums = clone(s.drums);
        s.snare = kit.snare = r.weighted(pal.snare);
        for (const k of DRUMS) s.sw[k] = 0;
        break;
      case 'bass':
        s.bassStyle = th.bassStyle = r.weighted(pal.bass);
        kit.bass = r.weighted(pal.bassTone);
        s.bass = MG.bassPattern(r, s.bassStyle, s.drums); th.bass = clone(s.bass);
        s.bassTone = bassTone(s.bassStyle);
        s.bassBar = null;
        s.useBass = true; s.sw.bass = 0;
        break;
      case 'arp': s.arp = MG.arp(r, pal.arpRate); th.arp = clone(s.arp); s.arpTone = kit.arp = r.weighted(T.arp); s.useArp = true; s.sw.arp = 0; break;
      case 'pad':
        s.padTone = kit.pad = r.weighted(T.pad); s.stabTone = kit.stab = r.weighted(T.stab); s.comp = kit.comp = MG.comp(r, r.weighted(pal.comp));
        s.usePad = s.useStab = true; s.sw.pad = s.sw.stab = 0;
        break;
      case 'melody':
        for (const k of ['hook', 'hook2', 'hookThin', 'verse', 'verse2', 'resp', 'bridge', 'hookProf', 'verseProf']) delete rest[k];
        kit.lead = r.weighted(T.lead); kit.lead2 = r.weighted(T.lead2);
        recompose(rest);
        s.useLead = true; s.sw.lead = 0;
        break;
    }
  };

  // Шаг, который звучит сейчас (музыка расписана вперёд)
  function heardNow() {
    if (ctx) while (heard.length && heard[0].t <= ctx.currentTime) lastHeard = heard.shift();
    return lastHeard || { s: song.sec, bar: song.bar, st: song.step };
  }

  M.state = () => {
    const h = heardNow(), s = h.s;
    if (!s) return null;
    const L = k => (s.prev && h.bar < s.sw[k] ? s.prev : s);
    const lb = L('bass'), la = L('arp'), lp = L('pad'), ls = L('stab');
    const tr = s.tr, n = s.next;
    const key = h.key != null ? h.key : song.key, arrangement = h.mix || mix;
    const name = ch => MG.chordName(ch, ch.key != null ? ch.key : key);
    let turnIdx = -1;
    if (tr && h.bar === s.len - 1) tr.turn.forEach(([k], i) => { if (h.st >= k) turnIdx = i; });
    return {
      style: song.palName, bpm: song.bpm, swing: song.swing,
      key: NOTE[key % 12], keyPc: key % 12, mode: song.mode,
      section: s.type, bar: h.bar, len: s.len, step: h.st,
      next: n ? n.type : song.pending || null,
      chord: name(chordNow(s, h.bar, h.st)), prog: s.prog.map(e => (Array.isArray(e) ? e.map(name).join(' ') : name(e))),
      chordIdx: turnIdx >= 0 ? -1 : Math.floor(h.bar / s.chordBars + 1e-9) % s.prog.length, chordBars: s.chordBars,
      turn: tr ? tr.turn.map(([, c]) => name(c)) : [], turnIdx,
      trans: tr && n ? {
        kind: tr.kind, hp: tr.hp, thr: tr.thr, swell: tr.swell, pickup: tr.T != null && tr.pk.length > 0,
        approach: tr.approach, stagger: Object.values(n.sw).some(v => v > 0),
        mod: tr.mod ? { key: NOTE[n.key % 12], mode: song.mode } : null,
      } : null,
      layers: {
        drums: DRUMS.some(c => (s.prev && h.bar < s.sw[c] ? s.prev.drums : s.drums).style !== 'none'),
        bass: lb.useBass, arp: la.useArp, pad: lp.usePad, stab: ls.useStab, lead: s.useLead && h.bar >= s.sw.lead,
      },
      tones: {
        drums: s.drums.style, bass: lb.bassStyle + ' · ' + lb.bassTone, arp: la.arpTone + ' · ' + la.arp.mode,
        pad: lp.padTone, stab: ls.stabTone, lead: s.leadTone || song.kit.lead,
      },
      intensity: arrangement.energy != null ? arrangement.energy : inten, targetIntensity: intensity,
      seed: song.seed, phrase: arrangement.phrase || 'theme',
    };
  };

  // ---------- Для цветомузыки ----------
  // Где песня в момент now (часы звука): сквозной номер доли с дробью (доли 0, 4, 8… — начала тактов),
  // темп, секция (тип, энергия, такт и длина в тактах). null — музыка не играет.
  M.clock = now => {
    if (!running) return null;
    while (steps.length > 1 && steps[1].t <= now - 1) steps.shift(); // секунду истории держим
    let c = null;
    for (const s of steps) { if (s.t > now) break; c = s; }
    const sd = c ? 60 / c.bpm / 4 : 0;
    if (!c || now - c.t > 4 * sd) return null;
    return { beat: (c.n + (now - c.t) / sd) / 4, bpm: c.bpm, e: c.e, type: c.type, bar: c.bar, len: c.len };
  };
  // Отдаёт fn(инструмент, громкость, нота, длительность) за каждую ноту и удар, прозвучавшие к моменту now.
  // У ударных нота и длительность не заданы; 'chord' — смена аккорда (нота — его корень).
  M.lights = (now, fn) => {
    let j = 0;
    for (const h of lit) { if (h.t <= now) fn(h.name, h.v, h.m, h.d); else lit[j++] = h; }
    lit.length = j;
  };

  // Для офлайн-рендера (OfflineAudioContext): заранее расписать музыку до момента until
  M.prerender = until => {
    if (!ctx || !Number.isFinite(until)) return [];
    if (!running) { running = true; S.gate(true); }
    const log = [];
    while (song.nextT < until) { if (song.step === 0 && song.bar === 0) log.push(song.nextT.toFixed(1) + 's ' + M.info()); playStep(song.nextT); advance(); }
    return log;
  };

  M.info = () => (song.sec ? `${song.palName} ${song.bpm}bpm ${song.mode} ${NOTE[song.key % 12]} · ${song.sec.type} ${song.bar + 1}/${song.sec.len}` : '');
  // Для отладки и тестов: тема и гармония песни
  M.theme = () => song.theme;

  AK.Music = M;
})(window.AK);
