'use strict';
// Музыка морей — транс: одно море — один трек (TRACKS). Подменяет дирижёра (js/music.js) на пьесах seaN и bossN, а меню,
// головоломки, корабли и концовки играет оркестр.
//   уровень 1 — вступление и грув;  уровень 2 — грув плотнее, в нём первые ноты темы;
//   уровень 3 — брейкдаун, а на последних кирпичах — подъём с дробью;
//   босс — дроп ровно в рёв, со второго щита гуще, на последнем — кульминация; голое сердце — снова подъём, удар — дроп;
//   босс повержен — тишина, и тема на рояле со струнными;  карточка между уровнями — один пэд.
// Мяч на ракетке — без бочки и баса, вылетел — они входят со следующей долей. Упустил — музыка ныряет под воду.
// «Инкубатор», живой корабль, поёт свою колыбельную (hive.js): её части идут за органами на поле — см. BODY и stage().
// Трек сочиняют и считают фоновые потоки (worker.js), здесь — только ближайшие такты: готовые куски, порядок и сведение.
(function (AK) {
  const { U } = AK, { clamp } = U, M = AK.Music, base = Object.assign({}, M), Tr = AK.Trance = {};
  // Коды треков для генератора (style, key, form, bpm — seeds): у каждого моря свой стиль, тональность и темп; форма у всех
  // длинная — 192 такта с одними и теми же частями. Дальше — громкость, чтобы все были вровень на слух, и на сколько децибел
  // тише верх: у открытых тембров он резал бы ухо
  const TRACKS = Tr.TRACKS = [
    ['U91138-k3f9a2b7cx01q8z4m1-2', 1, 5], // Северное небо: Тлеющая отмель, аплифтинг, ля минор
    ['P51130-1wzlfxpmewelpzoz4z-2', 1.12, 6], // Последний маяк: Призрачная гавань, прогрессив, фа минор
    ['U41134-ps7x1wl7ogbzfyhikb-2', 0.92, 5], // Тихое сияние: Лунная лагуна, аплифтинг помедленнее, ми минор
    ['U61140-uyxzg6zwze6v8apgwx-2', 1, 5.3], // Далёкий перелёт: Пролив ветров, аплифтинг, фа-диез минор
    ['C71136-do4pqbh08t1zi228gm-2', 1.02, 5.6], // Бесконечное солнце: Лавовый берег, эйсид, соль минор
    ['C01138-g2u3ze2aqq5c3idytw-2', 1, 6], // Стеклянная гроза: Железный риф, эйсид, до минор
    ['S61142-e71s5j3v6vm2nksyrv-2', 1.1, 5.4], // Хрустальная орбита: Заводная глубина, пси-транс, фа-диез
    ['P21132-0tqetvtc02b8rbnga9-2', 1.09, 6], // Далёкая гроза: Пушечный залив, прогрессив, ре минор
    ['S41144-s9txoi84f1oudnfz3f-2', 1.05, 5], // Ночное эхо: Затонувший город, пси-транс, ми
    ['Ub1142-jlcc0m7f7imcnrxt8m-2', 1, 5.2], // Последний рассвет: Ночной океан, аплифтинг, си минор
  ];
  const HIVE = 21, SONG = ['HIVE', 1, 0];                             // пьеса «Инкубатора»: номер за двумя кругами морей; громкость и верх, как у морей
  const trackOf = n => (n === HIVE ? SONG : TRACKS[(n - 1) % 10]);
  const UP = 2, HASTE = 4; // второй круг морей: на тон выше и живее
  const codeOf = n => { const [c] = trackOf(n); return n <= 10 || n === HIVE ? c : c[0] + ((parseInt(c[1], 12) + UP) % 12).toString(12) + c[2] + (+c.slice(3, 6) + HASTE) + c.slice(6); };
  const HERE = document.currentScript.src;
  const RATE = 32000;          // как у записей оркестра: выше 16 кГц в игре ничего нет
  const LIMIT = 72e6;          // байт готовых кусков в памяти: около 20 тактов
  const AHEAD = 0.35, SLEEP_AHEAD = 1.5; // на сколько секунд музыка расписана вперёд; во вкладке за спиной — больше
  const BORN = 2.4;            // с: за столько босс слетается из кирпичей и ревёт (ASSEMBLE в js/boss.js)
  const FEW = 4;               // столько кирпичей осталось — пора подниматься
  const VOL = 0.57;            // вровень с оркестром на слух

  // Куда идти по тактам трека: части по порядку, а с последней — назад к части back
  const ROUTE = {
    card: { parts: [[48, 56]], back: 0 },
    1: { parts: [[4, 16], [16, 48], [104, 120]], back: 1 },
    2: { parts: [[32, 48], [104, 120]], back: 0 },
    3: { parts: [[48, 64], [120, 136], [104, 120]], back: 1 },
    lift: { parts: [[64, 72], [112, 120], [120, 136], [104, 120]], back: 1 },  // кирпичи ещё есть — грув с темой
    boss: { parts: [[64, 72], [72, 104]], back: 1 },
    act2: { parts: [[144, 160], [88, 104]], back: 0 },
    act3: { parts: [[160, 176]], back: 0 },
    win: { parts: [[124, 136], [48, 56]], back: 1 },
  };
  const BARE = { 1: { parts: [[64, 72], [72, 104]], back: 1 }, 2: { parts: [[64, 72], [144, 160], [88, 104]], back: 1 }, 3: { parts: [[64, 72], [160, 176]], back: 1 } };
  // Части «Инкубатора»: сколько тактов в каждой — как SECS в hive.js (сверяет tests/hive.test.cjs); ниже маршруты — их именами
  const PARTS = { womb: 8, skin: 16, gut: 24, brood: 16, lungs: 16, heart: 24, gasp: 2, nerve: 24, hold: 8, fight: 16, rage: 16, panic: 16, death: 8 }, FROM = {};
  { let at = 0; for (const k in PARTS) { FROM[k] = at; at += PARTS[k]; } }
  const P = (k, a = 0, b = PARTS[k]) => [FROM[k] + a, FROM[k] + b], DROP = FROM.fight * 16; // такты части k с a по b; первый такт боя
  const BODY = {
    womb: { parts: [P('womb')], back: 0 }, skin: { parts: [P('skin'), P('gut', 0, 8), P('skin', 8)], back: 1 }, stomach: { parts: [P('gut'), P('gut', 8)], back: 1 }, brood: { parts: [P('brood'), P('brood', 4)], back: 1 }, lungs: { parts: [P('lungs')], back: 0 },
    heart: { parts: [P('heart')], back: 0 }, nerve: { parts: [P('gasp'), P('nerve')], back: 1 }, hold: { parts: [P('hold')], back: 0 },
    act1: { parts: [[FROM.hold, FROM.fight + 2], P('fight')], back: 1 }, act2: { parts: [P('rage')], back: 0 }, act3: { parts: [P('panic')], back: 0 }, death: { parts: [P('death'), P('death', 7)], back: 1 }, // сердце встало — и тишина, пока не придёт следующий корабль
    bare1: { parts: [[FROM.hold + 3, FROM.fight + 2], P('fight')], back: 1 }, bare2: { parts: [[FROM.hold + 3, FROM.fight + 2], P('rage')], back: 1 }, bare3: { parts: [[FROM.hold + 3, FROM.fight + 2], P('panic')], back: 1 },
  };
  const WAY = ['skin', 'stomach', 'brood', 'lungs', 'heart', 'nerve', 'hold']; // порядок: назад музыка корабля не идёт
  const EVEN = { break: [0.7, 0.54], build: [0.54, 0.95] }; // тихие части тише громких: на телефоне бочки и баса почти не слышно, и рояль забивал бы дроп
  const HEAT = { intro: 0.4, groove: 0.6, break: 0.3, build: 0.78, drop: 0.92, peak: 1, outro: 0.4, womb: 0.16, skin: 0.4, gut: 0.6, brood: 0.5, lungs: 0.2, heart: 0.72, gasp: 0.1, nerve: 0.72, hold: 0.6, fight: 0.92, rage: 0.96, panic: 1, death: 0.2 }; // накал для цветомузыки

  const LAYERS = ['kick', 'clap', 'hat', 'ohat', 'ride', 'perc', 'snare', 'fx', 'bass', 'acid', 'arp', 'pluck', 'piano', 'lead', 'gate', 'pad', 'str', 'choir'];
  const DRUMS = /^(kick|clap|hat|ohat|ride|perc|snare|fx)$/;
  // посылы: зал, эхо по кругу (три шестнадцатых), длинный хвост
  const SEND = { kick: [0.012, 0], perc: [0.13, 0.06], clap: [0.16, 0, 0.04], hat: [0.02, 0], ohat: [0.05, 0], ride: [0.08, 0], snare: [0.22, 0], fx: [0.40, 0, 0.30], acid: [0.10, 0.20], arp: [0.20, 0.34, 0.06], pluck: [0.38, 0.50, 0.30],
    piano: [0.42, 0.16, 0.30], lead: [0.26, 0.24, 0.12], gate: [0.22, 0.14], pad: [0.34, 0, 0.16], str: [0.44, 0.05, 0.30], choir: [0.58, 0, 0.45], bass: [0, 0] };
  const GONE = { pad: 0.22, choir: 0.22, str: 0.16, piano: 0.12, fx: 0.2, lead: 0.03, pluck: 0.03 }; // как быстро гаснет слой, когда часть обрывают

  // ---------- Расчёт в фоне ----------
  // cur — номер трека, который играет или вот-вот заиграет (1…10, на втором круге 11…20), ahead — следующего моря; plan — план трека cur
  let cur = 0, ahead = 0, plan = null, failed = false, crew = [], queue = [], size = 0;
  const plans = new Map(), asked = new Map(), KIT = 1e4; // номер куска: трек · KIT + место в его таблице
  const cache = new Map(), bank = {}, fly = new Set(), wait = new Map();
  const EXTRA = { crash0: { k: 'crash', a: [0] }, crash1: { k: 'crash', a: [1] }, boom: { k: 'boom', a: [] }, rev: { k: 'rev', a: [] } };
  function buffer(r, rate) {
    const b = new AudioBuffer({ numberOfChannels: r.length, length: r[0].length, sampleRate: rate });
    r.forEach((c, i) => b.copyToChannel(c, i));
    return b;
  }
  const TYPICAL = 0.5e6;       // сколько байт занимает обычный кусок
  const bytes = b => b.length * b.numberOfChannels * 4;
  const extra = id => EXTRA[id] || (/^.ub$/.test(id) && { k: id, a: [] }) || { k: 'kick', a: [+id.slice(4)] }; // kick9 — бочка в тональности ля
  const body = () => cur === HIVE;
  const thumps = p => (p.duck ? ['lub', 'dub'] : ['kick' + p.key]);  // удары, которые играют поверх кусков
  const kick = () => bank['kick' + plan.key], struck = () => thumps(plan).every(k => bank[k]);
  function got(id, r) {
    fly.delete(id);
    if (!r) return;
    if (id === 'ir') { bank.ir = true; if (rig) rig.hall.buffer = buffer(r, ctx.sampleRate); return; }
    const b = buffer(r, RATE);
    if (typeof id === 'string') bank[id] = b;
    else {
      cache.set(id, b); size += bytes(b);
      for (const [k, v] of cache) { if (size <= LIMIT || cache.size < 9) break; cache.delete(k); size -= bytes(v); } // давно не нужные — первые в списке
    }
    const w = wait.get(id);
    if (w) { wait.delete(id); for (const f of w) f(b); }
  }
  // Сочинить трек n; план нужен один, а таблица кусков — обоим потокам
  function compose(n) {
    if (!n || asked.has(n) || !crew.length) return;
    asked.set(n, 0);
    crew.forEach((w, i) => w.w.postMessage({ track: n, code: codeOf(n), sr: RATE, first: !i }));
  }
  function composed(n, p) {
    asked.set(n, asked.get(n) + 1);
    if (p) { for (const s of p.clips) for (const c of s) c.id += n * KIT; plans.set(n, p); }
    if (asked.get(n) < crew.length) return;
    for (const k of asked.keys()) if (asked.size > 3 && k !== cur && k !== ahead) { asked.delete(k); plans.delete(k); } // рабочие помнят столько же
    if (n === cur) plan = plans.get(n);
    prepare();
  }
  const known = n => asked.get(n) === crew.length && plans.has(n);
  // Играть будем трек n
  function take(n) {
    if (n === cur) return;
    cur = n; plan = known(n) ? plans.get(n) : null;
    steps.length = lit.length = 0; // сетка прежнего трека новому не годится
    if (rig) rig.dk = null;
    compose(n);
  }
  function pump() {
    for (const w of crew) while (w.n < 2 && queue.length) {
      const id = queue.shift();
      if (fly.has(id) || cache.has(id) || bank[id]) continue;
      fly.add(id); w.n++;
      w.w.postMessage(id === 'ir' ? { id, k: 'ir', sr: ctx.sampleRate } : typeof id === 'string' ? Object.assign({ id }, extra(id)) : { id, track: Math.floor(id / KIT), n: id % KIT });
    }
  }
  function hire() {
    const n = (navigator.hardwareConcurrency || 4) > 3 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const w = { w: new Worker(new URL('../trance/worker.js?v=3e7a26b2', HERE)), n: 0 };
      w.w.onmessage = e => {
        if (e.data.lost) { lose(); return; }
        if (e.data.id === undefined) { composed(e.data.track, e.data.plan); return; }
        w.n--; got(e.data.id, e.data.r); pump();
      };
      w.w.onerror = e => fail(e.message);
      crew.push(w);
    }
  }
  // Ноты живого корабля не доехали (связь пропала) — он летит под матросскую песню, как остальные
  let mute = false;
  function lose() { if (mute) return; mute = true; console.warn('trance: no hive.js'); if (cur === HIVE) { const s = scene, on = active; leave(0.3); cur = 0; if (on) base.scene('ships', s.o); } asked.delete(HIVE); }
  // Не вышло (старый браузер, поток не запустился) — играет оркестр
  function fail(why) {
    if (failed) return;
    failed = true; console.warn('trance:', why);
    for (const w of crew) w.w.terminate();
    crew = [];
    if (active) { const s = scene; leave(0.3); base.scene(s.name === 'hive' ? 'ships' : s.name, s.o); }
  }

  // ---------- Сведение ----------
  let ctx = null, live = true, rig = null, clockNow = () => ctx.currentTime;
  function attach(c, dest) {
    ctx = c;
    const node = (type, params, to) => {
      const n = ctx['create' + type]();
      for (const k in params) if (n[k] instanceof AudioParam) n[k].value = params[k]; else n[k] = params[k];
      if (to) n.connect(to);
      return n;
    };
    const G = (v, to) => node('Gain', { gain: v }, to), F = (type, f, q, to, g = 0) => node('BiquadFilter', { type, frequency: f, Q: q, gain: g }, to), open = Math.min(20000, ctx.sampleRate / 2);
    const gate = G(0, dest), water = F('lowpass', open, 0.5, gate), out = G(VOL, water);
    // общий тракт генератора: тон, мягкий клей, быстрый ограничитель, скругление пиков
    const n = 2049, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38)); }
    const clip = node('WaveShaper', { curve }, out);
    const lim = node('DynamicsCompressor', { threshold: -5, ratio: 12, knee: 4, attack: 0.002, release: 0.08 }, G(0.52, clip));
    const glue = node('DynamicsCompressor', { threshold: -14, ratio: 1.8, knee: 10, attack: 0.022, release: 0.16 }, lim);
    const tone = F('highshelf', 2600, 0.6, F('peaking', 330, 0.8, F('lowshelf', 62, 0.7, glue, 1), -1.6), -5), mix = G(0.5, tone);
    const hp = F('highpass', 20, 0.7, mix), duck = G(1, hp), duckB = G(1, mix);
    // зал и три тёмные задержки по кругу за ним
    const hall = node('Convolver', {}, G(0.9, duck)), pan = [-0.8, 0.75, 0];
    const ring = [0.331, 0.467, 0.613].map((d, i) => { const x = node('Delay', { delayTime: d }); x.connect(G(0.4, node('StereoPanner', { pan: pan[i] }, duck))); return [x, F('lowpass', 3400 - i * 500, 0.5, x)]; });
    ring.forEach(([x], i) => x.connect(G(0.6, ring[(i + 1) % 3][1])));
    const far = F('highpass', 280, 0.6, ring[0][1]);
    hall.connect(G(0.55, far));
    // эхо: влево, вправо, снова влево
    const dl = node('Delay', { delayTime: 0.326 }), dr = node('Delay', { delayTime: 0.326 }), cross = ctx.createChannelMerger(2), echo = F('highpass', 380, 0.7, dl);
    dl.connect(cross, 0, 0); dl.connect(dr); dr.connect(cross, 0, 1); dr.connect(G(0.42, F('lowpass', 4600, 0.6, echo)));
    cross.connect(G(0.8, duck)); cross.connect(G(0.18, hall));
    rig = { gate, water, out, tone, mix, hp, duck, duckB, hall, dl, dr, open, ch: {}, vol: {}, cut: {}, wet: [], dk: null, dkB: null };
    for (const l of LAYERS) {
      const to = l === 'bass' ? duckB : DRUMS.test(l) ? mix : duck, v = rig.vol[l] = G(1), tail = /^(lead|gate|pad)$/.test(l) ? rig.cut[l] = F('lowpass', 1200, 0.85, to) : v, s = SEND[l];
      if (tail === v) v.connect(to); else v.connect(tail);
      if (s[0]) { const g = G(s[0], hall); tail.connect(g); if (/lead|piano|pluck|str/.test(l)) rig.wet.push([g.gain, s[0]]); }
      if (s[1]) tail.connect(G(s[1], echo));
      if (s[2]) tail.connect(G(s[2] * 0.55, far));
      rig.ch[l] = v;
    }
  }
  // Бочка проминает остальное: готовая кривая провала, которую удар запускает как запись
  function ducks() {
    const sr = ctx.sampleRate, st = plan.step, make = (lo, up, p) => {
      const n = Math.ceil(st * up * sr), b = new AudioBuffer({ numberOfChannels: 1, length: n, sampleRate: sr }), x = b.getChannelData(0), a = 0.005 * sr, h = st * 0.42 * sr;
      for (let i = 0; i < n; i++) x[i] = (lo - 1) * (i < a ? i / a : i < h ? 1 : 1 - ((i - h) / (n - h)) ** p);
      return b;
    };
    const q = plan.duck; // сердце проминает мягче бочки
    rig.dk = q ? make(q[0], q[1], 0.8) : make(0.2, 3.3, 0.8); rig.dkB = q ? make(q[2], 1.6, 1) : make(0.12, 1.12, 1);
    rig.dl.delayTime.value = rig.dr.delayTime.value = st * 3;
  }
  const BRIGHT = { lead: 3600, gate: 3300, pad: 4000 };              // Гц: выше фильтр не раскрываем — на телефоне режет ухо
  const secAt = s => plan.secs.findLast(x => x.at * 16 <= s);
  const cutHz = (l, x) => Math.min(220 * 2 ** (x * 5.8), BRIGHT[l]);
  function filters(t, s) {
    const a = plan.auto, set = (p, v) => { if (live) p.value = v; else p.setTargetAtTime(v, t, 0.05); }; // вживую — сразу, без списка событий
    set(rig.cut.lead.frequency, cutHz('lead', a.lead[s])); set(rig.cut.pad.frequency, cutHz('pad', a.pad[s])); set(rig.cut.gate.frequency, cutHz('gate', a.arp[s]));
    set(rig.hp.frequency, 20 * 14 ** a.hp[s]); 
    const c = secAt(s), e = EVEN[c.type] || [1, 1];
    set(rig.mix.gain, 0.5 * a.lvl[s] * (mode === 'card' ? 0.95 : e[0] + (e[1] - e[0]) * (s / 16 - c.at) / c.n));
    for (const [g, v] of rig.wet) set(g, v * (1 + a.wet[s]));
  }

  // ---------- Дека: одна непрерывная игра. Скачок в другую часть гасит старую деку и заводит новую ----------
  let deck = null;
  const newDeck = () => ({ g: {}, src: new Set(), dead: false, plan });
  function to(D, l) {
    if (!D.g[l]) { D.g[l] = ctx.createGain(); D.g[l].connect(rig.ch[l]); }
    return D.g[l];
  }
  function keep(D, s, at, extra) { s.at = at; D.src.add(s); s.onended = () => { D.src.delete(s); s.disconnect(); if (extra) extra.disconnect(); }; }
  function shot(D, b, l, t, v, dest) {
    if (!b) return;
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = b; g.gain.value = v; s.connect(g); g.connect(dest || to(D, l)); s.start(t); keep(D, s, t, g);
  }
  // Кусок партии; off — сколько секунд от его начала уже прошло. Не успел посчитаться — вступит, как только будет готов
  function clip(D, c, t, off = 0) {
    const go = b => {
      if (D.dead) return;
      const late = live ? Math.max(0, clockNow() + 0.01 - t) : 0, o = off + late;
      if (o >= b.duration - 0.02) return;
      const s = ctx.createBufferSource(), soft = o > 0.005, g = soft || c.v !== 1 ? ctx.createGain() : null;
      s.buffer = b; s.connect(g || to(D, c.l));
      if (g) { g.connect(to(D, c.l)); if (soft) { g.gain.setValueAtTime(0, t + late); g.gain.linearRampToValueAtTime(c.v, t + late + 0.03); } else g.gain.value = c.v; }
      s.start(t + late, o); keep(D, s, t + late, g);
    };
    const b = cache.get(c.id);
    if (b) go(b); else { if (!wait.has(c.id)) wait.set(c.id, []); wait.get(c.id).push(go); Tr.late++; }
  }
  function cut(D, t, slow = 0) {
    if (!D || D.dead) return;
    D.dead = true;
    let end = t;
    for (const l in D.g) { const tc = Math.max(slow, GONE[l] || 0.012); D.g[l].gain.setTargetAtTime(0, t, tc); end = Math.max(end, t + tc * 6); }
    for (const s of D.src) { if (s.at >= t - 0.002) { s.onended = null; s.stop(0); s.disconnect(); D.src.delete(s); } else s.stop(end); }
    if (live) setTimeout(() => { for (const l in D.g) D.g[l].disconnect(); }, (end - clockNow() + 0.3) * 1000);
  }

  // ---------- Ход по треку ----------
  let route = null, part = 0, step = 0, nextT = 0, count = 0, first = false;
  const steps = [], lit = [];
  const beatAfter = (t, q = 4) => { const st = plan.step, r = nextT - (step % q) * st; return r + Math.ceil((t - r) / (st * q) - 1e-6) * st * q; }; // ближайшая доля (q — шагов) не раньше t
  // С момента t играть маршрут r, с шага s0 трека
  function jump(r, t, s0 = r.parts[0][0] * 16, slow = 0) {
    cut(deck, t, slow);
    deck = newDeck(); route = r; part = 0; step = s0; nextT = t; first = true;
    count = Math.ceil(count / 16) * 16 + s0 % 16;
    while (steps.length && steps[steps.length - 1].t >= t - 1e-3) steps.pop();
    for (let i = lit.length; i--;) if (lit[i].t >= t - 1e-3) lit.splice(i, 1);
    prepare();
  }
  function after(r, i, s) { // куда ведёт шаг s части i маршрута r: [часть, следующий шаг]
    if (s + 1 < r.parts[i][1] * 16) return [i, s + 1];
    const j = i + 1 < r.parts.length ? i + 1 : r.back;
    return [j, r.parts[j][0] * 16];
  }
  function playStep() {
    const t = nextT, s = step, D = deck, sec = secAt(s), now = live ? clockNow() : -1;
    for (const c of plan.clips[s]) clip(D, c, t);
    if (first) { // начали с середины: подхватить то, что уже звучало бы
      first = false;
      for (let k = Math.max(0, s - 128); k < s; k++) for (const c of plan.clips[k]) if (c.st + c.len > s) clip(D, c, t, (s - k) * plan.step);
    }
    if (t > now - 0.02) for (const [k, v] of plan.hits[s]) {
      if (k === 'lub' || k === 'dub') {
        shot(D, bank[k], 'kick', t, v); if (k === 'lub') { shot(D, rig.dk, '', t, Math.min(1, v), rig.duck.gain); shot(D, rig.dkB, '', t, Math.min(1, v), rig.duckB.gain); }
      } else if (k === 'kick') {
        shot(D, kick(), 'kick', t, v);
        shot(D, rig.dk, '', t, Math.min(1, v), rig.duck.gain); shot(D, rig.dkB, '', t, Math.min(1, v), rig.duckB.gain);
      } else if (k === 'crash') shot(D, bank['crash' + ((s >> 7) & 1)], 'fx', t, v * 0.5);
      else if (k === 'boom') shot(D, bank.boom, 'fx', t, v * 0.95);
      else if (bank.rev) { const at = t + 16 * plan.step - bank.rev.duration; if (at > now) shot(D, bank.rev, 'fx', at, v * 0.4); }
    }
    for (const [l, name, v, m, d] of plan.notes[s]) lit.push({ t, l, name, v, m, d });
    steps.push({ t, n: count++, s, sec, part: route.parts[part] });
    if (steps.length > 256) steps.shift();
    if (lit.length > 900) lit.splice(0, 300);
    [part, step] = after(route, part, s);
    nextT = t + plan.step;
  }

  // Что посчитать заранее, по порядку: ближайшие такты, начала частей, куда игра может прыгнуть, и такты подальше
  function prepare() {
    if (!plan && !(active ? known(ahead) : 0)) return;
    const list = new Set(plan ? thumps(plan) : []);
    const walk = (p, r, i, s, n) => {
      for (let k = Math.max(0, s - 48); k < s; k++) for (const c of p.clips[k]) if (c.st + c.len > s) list.add(c.id);
      while (n--) { for (const c of p.clips[s]) list.add(c.id); [i, s] = after(r, i, s); }
    };
    const near = plan ? standby() : [], here = plan && active && route;
    if (here) walk(plan, route, part, step, 16); else if (near.length) walk(plan, near[0][0], 0, near[0][1], 16);
    if (ctx && !bank.ir) list.add('ir');
    for (const id in EXTRA) list.add(id);
    if (here) walk(plan, route, part, step, 48);
    for (const [r, s] of near) walk(plan, r, 0, s, 32);
    // море кончается: начало следующего трека
    const soon = active && (mode === 'win' || mode === 'dead' || (mode === 'boss' && act > 1));
    if (soon) { compose(ahead); if (known(ahead)) { const p = plans.get(ahead), [r, s] = at(ROUTE[1]); list.add('kick' + p.key); walk(p, r, 0, s, 48); } }
    if (here) walk(plan, route, part, step, 128);
    for (const [r, s] of near) walk(plan, r, 0, s, 128);
    // что не влезет в память разом, не заказываем: иначе куски вытесняли бы друг друга по кругу
    const plenty = [];
    let sum = 0;
    for (const id of list) { sum += typeof id === 'string' ? 0 : cache.has(id) ? bytes(cache.get(id)) : TYPICAL; if (sum > LIMIT * 0.92) break; plenty.push(id); }
    for (let i = plenty.length; i--;) { const id = plenty[i], b = cache.get(id); if (b) { cache.delete(id); cache.set(id, b); } } // самое нужное — в конец списка на выброс
    queue = plenty.filter(id => !cache.has(id) && !bank[id] && !fly.has(id));
    pump();
  }
  const at = (r, bar = r.parts[0][0]) => [r, bar * 16];
  function standby() {
    const boss = [ROUTE.boss, 72 * 16 - 24];
    if (body()) { const i = WAY.indexOf(organ), on = [...WAY.slice(i + 1, i + 3).map(w => at(BODY[w])), ...(i >= WAY.indexOf('heart') && mode === 'level' ? [[BODY.act1, DROP - 20]] : [])]; return !active ? [at(BODY[Tr.look().organ] || BODY.skin)] : mode === 'boss' ? [at(BODY['bare' + Math.max(1, act)]), at(act < 2 ? BODY.act2 : BODY.act3), at(BODY.death)] : mode === 'level' ? on : []; }
    if (!active) return /^boss/.test(next) ? [boss, at(ROUTE.act2)] : [at(ROUTE[AK.G?.sea?.stage || 1] || ROUTE[1])];
    if (mode === 'boss') return [at(BARE[1]), at(act < 2 ? ROUTE.act2 : ROUTE.act3), at(ROUTE.win)];
    if (mode === 'card') return level < 3 ? [at(ROUTE[level + 1])] : level === 3 ? [boss] : [];
    if (mode === 'level') return level < 3 ? [at(ROUTE.card), at(ROUTE[level + 1])] : [at(ROUTE.lift), at(ROUTE.card), boss];
    return [];
  }

  // ---------- Чего хочет игра ----------
  let active = false, scene = { name: '', o: {} }, next = '', mode = '', level = 1, act = 0, bare = false, organ = 'skin', lifted = -1e9, serve = false, served = 0, dry = false, inten = 0.3, want = 0.3, mad = false, begin = 0, calmed = false;
  // Что видно в игре; в тестах подменяется
  Tr.look = () => {
    const G = AK.G;
    if (!G) return { serve: false, goal: 40, act: 1, bare: false, t: 0, dying: false }; // страница с музыкой
    const b = G.boss, e = G.escort;
    if (cur === HIVE) Object.assign(seen, stage(G));
    return { ...seen, serve: G.state === 'serve', goal: G.goal, act: b && b.born ? e ? e.act : b.mad ? 3 : 1 : 0, bare: !!(e && e.bare && !(b && b.dying)), t: b ? b.t : 0, dying: !!(b && b.dying) };
  };
  // Где мы в теле корабля — body.js; последние клетки — глаз вот-вот откроется. heart — сердце на виду, fear — насколько низко нависло
  const seen = {};
  function stage(G) {
    const m = G.mine; if (!m || !m.body) return { organ: 'skin', heart: false, fear: 0 };
    const h = m.pods.find(q => q.name === 'heart' && (q.mode === 'hang' || q.mode === 'creak') && q.bricks.some(k => k.alive));
    return { organ: m.phase === 'ship' && m.laid >= m.tiers.length && m.left <= 4 ? 'hold' : m.body.zone === 'brain' ? 'nerve' : m.body.zone, heart: !!(h && h.y + h.dy + m.scroll > G.T), fear: m.danger || 0 };
  }
  // Номер трека пьесы: seaN и bossN — трек N, на втором круге (up) — N + 10
  const mine = (name, up) => { if (name === 'hive') return failed || mute ? 0 : HIVE; const m = !failed && /^(sea|boss)(\d+)$/.exec(name || ''); return m ? +m[2] + (up ? 10 : 0) : 0; };
  const later = (name, o) => mine(o.next, o.up || (name === 'boss10' && o.next === 'sea1')); // за последним морем — второй круг
  const boss = () => /^boss/.test(scene.name) || !!(body() && scene.o.boss);
  Tr.has = name => !!mine(name);
  // Скоро понадобится: сочинить и посчитать начало, пока играет оркестр
  Tr.soon = name => { const n = mine(name); if (!n || active) return; next = name; take(n); prepare(); };
  // Начать, когда готово главное (или ждать надоело: опоздавшее вступит на ходу)
  function start(r, s0) {
    begin = 0;
    if (deck && !deck.dead && running && deck.plan === plan) jump(r, beatAfter(clockNow() + 0.06), s0);
    else {
      if (deck && !deck.dead && ctx) cut(deck, clockNow() + 0.05, 0.5); // другой трек: старый тает
      deck = null; route = r; part = 0; step = s0; begin = clockNow() + 2.5; prepare(); }
  }
  const ready = () => {
    if (!plan || !struck()) return false;
    for (let s = step; s < step + 12; s++) for (const c of plan.clips[s]) if (!cache.has(c.id)) return false;
    return true;
  };
  M.scene = (name, o = {}) => {
    const n = mine(name, o.up), on = later(name, o);
    if (o.next) next = o.next;
    if (!n) { leave(0.4); base.scene(name, on ? Object.assign({}, o, { next: null }) : o); if (on) { take(on); prepare(); } return; }
    base.still('over'); // запись для конца игры — заранее
    if (!on && o.next) base.still(o.next);
    if (active && n === HIVE && cur === n && scene.name === name && !o.boss && !scene.o.boss && route && !o.fresh) { scene.o = o; return; } // тот же корабль: после второй попытки играет дальше
    active = true; scene = { name, o }; if (n === HIVE && !o.boss) organ = Tr.look().organ || 'skin'; serve = dry = mad = calmed = false; bare = false; act = 0; lifted = -1e9; served = 0;
    take(n); ahead = boss() ? on : 0;
    if (!ctx && AK.A.ready) attach(AK.A.ctx, AK.Orchestra.out);
    if (boss()) { mode = 'boss'; level = 4; if (ctx && plan) overture(); }
    else if (n === HIVE) { mode = 'level'; level = 1; if (ctx && plan) start(BODY[organ], BODY[organ].parts[0][0] * 16); } else { mode = 'level'; level = clamp(o.stage || 1, 1, 3); if (ctx && plan) start(ROUTE[level], ROUTE[level].parts[0][0] * 16); }
    if (!ctx || !plan) { route = null; if (deck && ctx) { cut(deck, clockNow(), 0.4); deck = null; } } // начнёт tick, когда сочинят
    mood(true);
  };
  // Босс собирается из кирпичей: дробь и тишина приходятся ровно перед рёвом, дроп — в рёв
  function overture() {
    const now = clockNow(), left = BORN - Tr.look().t, n = Math.floor((left - 0.08) / plan.step), t0 = now + left - n * plan.step;
    begin = 0; const [r, drop] = body() ? [BODY.act1, DROP] : [ROUTE.boss, 72 * 16];
    if (n > 4 && n < 128) jump(r, t0, drop - n); else start(r, drop);
  }
  function leave(sec) {
    if (!active) return;
    active = false; mode = ''; route = null; begin = 0;
    if (ctx) cut(deck, clockNow(), sec / 3);
    deck = null; steps.length = lit.length = 0;
  }
  M.still = n => { const t = mine(n); if (n) next = n; leave(0.4); base.still(t ? undefined : n); if (t) { take(t); prepare(); } };
  M.setIntensity = x => { base.setIntensity(x); if (Number.isFinite(x)) want = clamp(x, 0, 1); };
  M.rage = on => { mad = !!on; base.rage(on); };
  M.calm = on => {
    if (!active) { base.calm(on); return; }
    if (on === calmed) return;
    calmed = on; mode = on ? 'card' : boss() ? 'boss' : 'level';
    if (ctx && plan && route) { const r = body() ? on ? BODY.womb : boss() ? BODY['act' + Math.max(1, act)] : BODY[organ] : on ? ROUTE.card : ROUTE[level] || ROUTE.boss; start(r, r.parts[0][0] * 16); }
    mood(true);
  };
  M.event = name => {
    if (!active) { base.event(name); return; }
    const A = AK.A;
    if (name === 'over') { leave(0.5); base.event(name); return; }
    if (!ctx || !plan || !A.musicOn || !A.playing || (!route && mode !== 'dead')) return;
    const now = clockNow();
    if (name === 'lose') dip();
    if (name === 'bossdie') { // обрыв: остаётся гул и хвост зала
      cut(deck, now, 0.03); mode = 'dead'; deck = newDeck(); route = null;
      volumes(body() ? {} : { kick: 0 }, now, 0.01); shot(deck, bank.boom, 'fx', now + 0.01, 1);
      if (body()) { jump(BODY.death, now + 1.3); mode = 'win'; } // корабль умирает: сердце сбивается и встаёт
    }
    if (name === 'clear' && body()) return; // смерть корабля доигрывает сама
    if (name === 'clear') {
      const end = boss(), t = end ? now + 0.25 : beatAfter(now + 0.04);
      mode = end ? 'win' : 'card'; dry = serve = false; jump(end ? ROUTE.win : ROUTE.card, t);
      mood(true, t);
    }
  };
  // Упущенный мяч: музыка на миг уходит под воду
  function dip() {
    const t = clockNow(), p = rig.water.frequency;
    p.cancelScheduledValues(t); p.setValueAtTime(Math.min(12000, rig.open), t); p.exponentialRampToValueAtTime(420, t + 0.18);
    p.setValueAtTime(420, t + 0.9); p.exponentialRampToValueAtTime(rig.open, t + 2.4);
  }

  // Какие слои слышно: { слой: громкость }, остальные — в полный голос
  let heard = {}, was = {}, turned = 0, moodKey = '';
  const vol = (l, t) => (t >= turned ? heard : was)[l] ?? 1;
  Tr.solo = null; // для замеров: слышно только эти слои
  function volumes(v, t, tc) {
    const now = clockNow();
    was = Object.fromEntries(LAYERS.map(l => [l, vol(l, now)])); heard = v; turned = t;
    for (const l of LAYERS) {
      if ((v[l] ?? 1) === was[l] && live) continue;
      const p = rig.vol[l].gain;
      p.cancelScheduledValues(now); p.setTargetAtTime(Tr.solo && !Tr.solo.includes(l) ? 0 : v[l] ?? 1, t, tc);
    }
  }
  const PAD = Object.fromEntries(LAYERS.map(l => [l, l === 'pad' || l === 'fx' ? 1 : 0]));
  // Слои «Инкубатора». Мяч на ракетке — только сердце, дыхание и капли; дрожь струн ведёт опасность, хлюпанье и кости — накал
  function flesh(force, t) {
    const g = Tr.look(), now = clockNow(), q = Math.round(clamp((inten - 0.3) / 0.45, 0, 1) * 4) / 4, f = mode === 'boss' || organ === 'hold' ? 0.8 : Math.round(clamp(g.fear || 0, 0, 1) * 4) / 4, h = g.heart && mode === 'level' ? 1.25 : 1, key = [mode, dry, q, f, h].join();
    if (key === moodKey && !force) return;
    const soft = moodKey.split(',')[1] === String(dry); moodKey = key;
    volumes(mode === 'win' ? {} : mode === 'card' ? { kick: 0.8, pluck: 0.7, ohat: 0 } : dry ? { kick: h, pad: 1, pluck: 0.9, fx: 0.7, lead: 0.55, choir: 0.5, bass: 0, acid: 0, clap: 0, hat: 0, perc: 0, arp: 0, gate: 0, str: 0, snare: 0.5, ohat: 0.5 }
      : { kick: h, str: 0.12 + 0.9 * f, hat: 0.75 + 0.35 * q, perc: 0.7 + 0.4 * q, arp: 0.8 + 0.3 * q, acid: 0.85 + 0.2 * q }, t ?? now, soft ? 0.5 : 0.03);
  }
  function mood(force, t) {
    if (!ctx || !plan) return;
    if (body()) { flesh(force, t); return; }
    const now = clockNow(), pad = mode === 'card' || (mode === 'win' && part === 1);
    const k = level < 3 && mode === 'level' && Tr.look().goal <= FEW ? 1 : clamp((inten - 0.3) / 0.45, 0, 1), q = Math.round(k * 4) / 4;
    const key = pad ? 'pad' : dry ? 'dry' : mode === 'level' || mode === 'boss' ? 'play' + q : 'full';
    if (key === moodKey && !force) return;
    const soft = moodKey.startsWith('play') && key.startsWith('play');
    moodKey = key;
    volumes(pad ? PAD : dry ? { kick: 0, clap: 0, ohat: 0, snare: 0, ride: 0, bass: 0, lead: 0, gate: 0, perc: 0.4, hat: 0.6, arp: 0.75 }
      : key === 'full' ? {} : { arp: 0.8 + 0.3 * q, gate: 0.75 + 0.35 * q, perc: 0.6 + 0.5 * q, ohat: 0.7 + 0.35 * q, pluck: 0.9 + 0.2 * q }, t ?? now, soft ? 0.4 : 0.012);
  }

  function follow(now) {
    const g = Tr.look();
    inten += (want - inten) * 0.02;
    // мяч на ракетке: без бочки и баса; вылетел — со следующей долей, а если ждали долго, то и с тарелкой
    if (g.serve !== serve) {
      serve = g.serve;
      if (serve) served = now;
      if (serve && (mode === 'level' || act)) { dry = true; mood(true); }
      else if (!serve && dry) {
        dry = false;
        const t = beatAfter(now + 0.03);
        mood(true, t);
        if (now - served > 1.2 && !body() && !/break/.test(secAt(step).type)) { shot(deck, bank.crash1, 'fx', t, 0.4); lit.push({ t, l: 'fx', name: 'crash', v: 0.6 }); }
      }
    }
    // корабль: орган сорван, тело пройдено — следующая часть с начала такта. Сердце — сразу: вдох и пустота
    if (body() && mode === 'level' && WAY.indexOf(g.organ) > WAY.indexOf(organ)) { const k = g.organ, i = WAY.indexOf(organ); organ = k; const r = BODY[k]; jump(r, beatAfter(now + 0.05, k === 'nerve' && i < WAY.indexOf('nerve') ? 4 : 16), r.parts[0][0] * 16, 0.02); mood(true); }
    if (mode === 'boss') {
      const A2 = body() ? BODY : ROUTE, B2 = body() ? [0, 1, 2, 3].map(i => BODY['bare' + i]) : BARE;
      if (g.act > act) { if (act) jump(g.act === 2 ? A2.act2 : A2.act3, beatAfter(now + 0.03)); act = g.act; bare = false; }
      else if (g.bare && !bare && act) { bare = true; jump(B2[Math.min(3, act)], beatAfter(now + 0.03)); }
    }
    // последние кирпичи третьего уровня: подъём. Не хватило восьми тактов — ещё один, на самом последнем
    if (mode === 'level' && !body() && level === 3 && !serve && g.goal > 0 && g.goal <= (lifted > -1e8 ? 1 : FEW) && now - lifted > 40) { lifted = now; jump(ROUTE.lift, beatAfter(now + 0.03, 16)); }
    mood(false);
  }

  // ---------- Часы ----------
  let running = false, off = 0, beats = 0;
  function tick() {
    const A = AK.A;
    if (failed) return;
    if (!ctx && A.ready) attach(A.ctx, AK.Orchestra.out);
    if (!active || !ctx || !plan) { if (++beats % 20 === 0) prepare(); return; }
    if (!rig.dk) { const [, vol, top] = trackOf(cur), t = clockNow(); ducks(); rig.out.gain.setTargetAtTime(VOL * vol, t, 0.1); rig.tone.gain.setTargetAtTime(-top, t, 0.1); }
    const now = clockNow(), on = !!(A.musicOn && (A.playing || A.menuMusic));
    if (on !== running) {
      running = on; off = now;
      rig.gate.gain.setTargetAtTime(on ? 1 : 0, now, on ? 0.04 : 0.02);
      if (!on) steps.length = lit.length = 0;
      else if (deck && (deck.dead || nextT < now - 0.25)) { const b = step - (step % 16); jump(route, now + 0.08, b); part = Math.max(0, route.parts.findIndex(p => b >= p[0] * 16 && b < p[1] * 16)); } // после паузы — с начала такта
    }
    if (!on) { if (deck && !deck.dead && now - off > 0.25) { cut(deck, now); deck.g = {}; } return; }
    if (!route && body()) { if (mode === 'boss') start(BODY.act1, DROP); else if (mode === 'level') { start(BODY[organ], BODY[organ].parts[0][0] * 16); mood(true); } else return; }
    if (!route) { if (mode === 'boss') { route = ROUTE.boss; start(ROUTE.boss, 72 * 16); } else if (mode === 'level') { route = ROUTE[level]; start(route, route.parts[0][0] * 16); mood(true); } else return; }
    if (begin) { if (!ready() && now < begin) { if (++beats % 10 === 0) prepare(); return; } begin = 0; const [r, s] = [route, step]; jump(r, now + 0.1, s); mood(true); }
    follow(now);
    if (now - nextT > 2) nextT = now + 0.05; // вкладка спала
    const until = now + (typeof document !== 'undefined' && document.hidden ? SLEEP_AHEAD : AHEAD);
    while (nextT < until) { if (step % 4 === 0) prepare(); playStep(); }
    const s = current(now);
    if (s) filters(now, s.s);
  }
  function current(now) {
    let c = null;
    for (const s of steps) { if (s.t > now) break; c = s; }
    return c;
  }

  // ---------- Что звучит ----------
  Tr.late = 0;
  const above = (pc, lo) => { let m = lo; while (((m % 12) + 12) % 12 !== pc) m++; return m; };
  const chord = () => { const c = current(ctx ? clockNow() : 0) || steps[0]; return plan.chords[c ? (c.s >> 4) % plan.chords.length : 0]; };
  M.brickNote = idx => {
    if (!active || !plan) return base.brickNote(idx);
    const ch = chord(), pcs = new Set(ch.pcs);
    for (const x of ch.sc) if (pcs.size < 5 && !ch.pcs.some(y => { const d = (x - y + 12) % 12; return d <= 1 || d === 11 || d === 6; })) pcs.add(x);
    const lo = 54 + ((((ch.root - 54) % 12) + 12) % 12), tones = [...pcs].map(x => above(x, lo)).sort((a, b) => a - b), i = Math.max(0, Math.round(idx));
    return tones[i % tones.length] + 12 * Math.floor(i / tones.length);
  };
  // Пульс корабля: сколько секунд назад был последний «тук», с каким шагом они идут и где дыхание (0…1 — вдох, 1…2 — выдох). Нет музыки — null
  Tr.pulse = () => {
    if (!active || !body() || !running || !plan || !ctx) return null;
    const now = clockNow(), c = current(now); if (!c || now - c.t > 4 * plan.step) return null;
    let last = null, prev = null; for (let i = steps.length; i-- && !prev;) if (steps[i].t <= now && plan.hits[steps[i].s].some(h => h[0] === 'lub')) { if (last) prev = steps[i]; else last = steps[i]; }
    return { age: last ? now - last.t : 9, n: last ? last.n : -1, every: last && prev ? last.t - prev.t : 1.05, breath: ((c.s % 32) + (now - c.t) / plan.step) / 16 };
  };
  M.majorRoot = () => (active && plan ? 60 + (plan.key + 3) % 12 : base.majorRoot());
  const heat = c => (mode === 'card' ? 0.12 : HEAT[c.sec.type] * (vol('kick', c.t) || !/groove|drop|peak/.test(c.sec.type) ? 1 : 0.5) * (body() && dry ? 0.5 : 1));
  M.state = () => {
    if (!active) return base.state();
    const c = ctx && plan && current(clockNow());
    if (!c) return { piece: scene.name, waiting: true };
    return { piece: scene.name, title: plan.name, section: c.sec.type, bar: (c.s >> 4) - c.sec.at, step: c.s % 16, len: c.sec.n, chord: chord().name, energy: heat(c) * 4, calm: mode === 'card', mad, stage: level, bpm: plan.bpm, play: want, late: Tr.late, memory: size };
  };
  // Какие слои звучат в этом такте — для страницы с музыкой
  Tr.layers = () => {
    const c = active && ctx && plan && current(clockNow()), on = new Set();
    if (c) for (let s = c.s - (c.s % 16), n = 0; n < 16; n++, s++) {
      for (const q of plan.clips[s]) on.add(q.l);
      if (plan.hits[s].some(h => /^(kick|lub)$/.test(h[0]))) on.add('kick');
      for (let k = s; k > s - 128 && k >= c.sec.at * 16 && !n; k--) for (const q of plan.clips[k]) if (q.st + q.len > s) on.add(q.l);
    }
    return LAYERS.filter(l => l !== 'fx' && on.has(l) && vol(l, c.t) > 0.05);
  };
  M.clock = now => {
    if (!active) return base.clock(now);
    if (!running || !plan) return null;
    while (steps.length > 1 && steps[1].t <= now - 1) steps.shift();
    const c = current(now);
    if (!c || now - c.t > 4 * plan.step) return null;
    const f = (now - c.t) / plan.step, card = mode === 'card';
    return { beat: (c.n + f) / 4, bpm: plan.bpm, e: clamp(heat(c) + (card ? 0 : 0.15 * (inten - 0.4)), 0, 1), type: card || /^(break|womb|gasp|death)$/.test(c.sec.type) ? 'break' : /^(build|hold)$/.test(c.sec.type) ? 'build' : 'groove', bar: (c.s >> 4) - c.sec.at, len: c.sec.n, pos: (c.s % 16 + f) / 4, piece: scene.name };
  };
  M.lights = (now, fn) => {
    if (!active) { base.lights(now, fn); return; }
    let j = 0;
    for (const h of lit) if (h.t <= now) { const v = h.v * Math.min(1, h.l ? vol(h.l, h.t) : 1); if (v > 0.02) fn(h.name, v, h.m, h.d); } else lit[j++] = h;
    lit.length = j;
  };

  // Для проверок: без звуковой карты, со своими часами
  const fresh = (c, dest) => { active = running = false; deck = route = null; begin = turned = count = 0; heard = {}; was = {}; moodKey = ''; steps.length = lit.length = 0; bank.ir = false; rig = null; attach(c, dest); prepare(); };
  Tr.test = { attach: fresh, tick, sim(f) { live = false; clockNow = f; }, get plan() { return plan; }, need: s => { route = null; list(s); }, stats: () => ({ size, cache: cache.size, fly: fly.size, queue: queue.length, bank: Object.keys(bank), mode, step, part, route: route && route.parts, dry, act, bare, late: Tr.late }), cache, bank, ROUTE, BODY };
  function list(ids) { queue = ids.filter(id => !cache.has(id) && !bank[id] && !fly.has(id)); pump(); }

  // ?trance=0 — послушать для сравнения оркестр
  if (typeof Worker === 'undefined' || /[?&]trance=0\b/.test(location.search)) failed = true;
  else try { hire(); } catch (e) { fail(e.message); }
  if (!failed) Tr.timer = setInterval(tick, 25);
})(window.AK);
