'use strict';
// Оркестр: играет записи инструментов (audio/<набор>.mp3, разметка — js/music-bank.js) и сводит их.
// Набор — одна лента с записями нот через 3–5 полутонов: нужная нота — ближайшая запись, чуть ускоренная или
// замедленная; у протяжных вшита бесшовная петля. Ленты грузятся, когда понадобились пьесе, и раскодируются в
// 32 кГц — выше в них ничего нет, а памяти уходит меньше; давно не нужные выбрасываются.
// Пьеса играет на своей «сцене» (O.stage): у каждой партии постоянная цепочка громкость → панорама, а нота
// добавляет только источник и огибающую. Сцены сменяют друг друга плавным затуханием.
// Срезы частот каждого инструмента и воздух зала запекаются в саму ленту, когда она загрузилась: на слух то же, что
// десятки фильтров на ходу, а они съедали больше половины времени звука — на нагретом телефоне он начинал заикаться.
(function (AK) {
  const BANK = AK.MBank, O = {}, RATE = 32000;
  // скрипт лежит в js/, а в сборке для Poki весь код — в одном файле рядом со страницей
  const src = typeof document !== 'undefined' && document.currentScript?.src || '';
  const base = src ? new URL(/\/js\/[^/]*$/.test(src) ? '../audio/' : 'audio/', src).href : 'audio/';
  let ctx = null, master, water, waterGain, gate, bus, room, open = 20000, lp = open; // open — срез «воды» над водой: выше слуха или выше нельзя

  // ---------- Ленты ----------
  const tapes = {}; // набор → { st: 'load' | 'ready' | 'fail', buf, shift, used }
  let clock = 0, decoder = null;
  function decode(data) {
    if (!decoder) {
      const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      try { decoder = new OC(1, 1, RATE); } catch (_) { decoder = new OC(1, 1, 44100); } // старые Safari не берут низкую частоту
    }
    return new Promise((ok, no) => decoder.decodeAudioData(data, ok, no));
  }
  // Декодер MP3 добавляет в начало немного тишины, у каждого браузера своей: щелчок на 0.03 с показывает, сколько
  function shiftOf(b) {
    const d = b.getChannelData(0), n = Math.floor(b.sampleRate * 0.095);
    let at = 0, peak = 0;
    for (let i = 0; i < n; i++) if (Math.abs(d[i]) > peak) { peak = Math.abs(d[i]); at = i; }
    return peak > 0.2 ? at / b.sampleRate - 0.03 : 0;
  }
  // Инструмент на своём месте в зале: O.tone(набор, запись) — срезы { hp, lp } (music.js), ниже 30 Гц — пусто, а верх
  // съедает воздух, чтобы не резал уши
  O.tone = () => null;
  function season(name, b, shift) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, oc = new OC(b.numberOfChannels, b.length, b.sampleRate), chains = {};
    const chain = q => {
      const key = [q?.hp, q?.lp].join();
      if (chains[key]) return chains[key];
      let to = oc.destination;
      for (const [type, f, Q, gain] of [['highshelf', 5000, 0.7, -4], ['highpass', 30, 0.7], ['highpass', q?.hp, 0.6], ['lowpass', q?.lp, 0.6]]) {
        if (!f) continue;
        const n = oc.createBiquadFilter();
        n.type = type; n.frequency.value = f; n.Q.value = Q; n.gain.value = gain || 0;
        n.connect(to); to = n;
      }
      return (chains[key] = to);
    };
    const play = (q, at, len) => { const s = oc.createBufferSource(); s.buffer = b; s.connect(chain(q)); s.start(at, at, len); };
    if (name === 'hits') for (const row of BANK.hits.t) play(O.tone(name, row[0]), Math.max(0, row[1] + shift), row[2] + 0.08); // между записями — 0.1 с тишины
    else play(O.tone(name), 0, b.duration);
    return new Promise((ok, no) => { oc.oncomplete = e => ok(e.renderedBuffer); const p = oc.startRendering(); if (p && p.catch) p.catch(no); });
  }
  async function load(name) {
    const T = tapes[name] = { st: 'load', used: ++clock };
    try {
      const res = await fetch(`${base}${name}.mp3?v=${BANK[name].v}`); // ленту и разметку браузер не должен взять из разных версий
      if (!res.ok) throw new Error('' + res.status);
      const b = await decode(await res.arrayBuffer());
      T.shift = shiftOf(b); T.buf = await season(name, b, T.shift); T.st = 'ready';
    } catch (e) {
      T.st = 'fail'; T.at = Date.now();
      if (typeof console !== 'undefined') console.warn('music tape:', name, e.message);
    }
  }
  O.want = names => {
    for (const n of names) {
      const T = tapes[n];
      if (!BANK[n]) continue;
      if (!T || (T.st === 'fail' && Date.now() - T.at > 15000)) load(n);
      else T.used = ++clock;
    }
    // в памяти — не больше шестнадцати лент; лишние — самые давние
    const have = Object.keys(tapes).filter(n => tapes[n].st === 'ready' && !names.includes(n)).sort((a, b) => tapes[a].used - tapes[b].used);
    for (let i = 0; have.length - i > Math.max(0, 16 - names.length); i++) delete tapes[have[i]];
  };
  // Старая пластинка (P.disco): высота плавает (record пьесы — на сколько полутонов), а если её придержать, она садится — и тоном, и
  // темпом. O.turn(t) — во сколько раз она в этот миг быстрее или медленнее
  const disc = { a: 0, b: 0, t0: 0, t1: 0, on: new Set() }, SWAY = 0.17;
  const bent = t => { const u = t >= disc.t1 ? 1 : Math.max(0, (t - disc.t0) / (disc.t1 - disc.t0)); return disc.a + (disc.b - disc.a) * u * u * (3 - 2 * u); };
  const swim = (w, t) => w * (0.7 * Math.sin(t * 1.63) + 0.3 * Math.sin(t * 4.7 + 1));
  O.turn = t => Math.pow(2, bent(t) / 12);
  // Звучащей ноте v расписать высоту с момента t
  function steer(v, t) {
    const p = v.src.playbackRate, at = x => v.rate * Math.pow(2, (bent(x) + swim(v.warp, x)) / 12), end = Math.min(v.end, t + 7);
    p.cancelScheduledValues(t); p.setValueAtTime(at(t), t);
    for (let x = t + SWAY; x < end; x += SWAY) p.linearRampToValueAtTime(at(x), x);
  }
  // Придержать на semi полутонов (0 — отпустить) за sec секунд; from — откуда раскручивается
  O.spin = (semi, sec, from) => {
    if (!ctx) return;
    const t = ctx.currentTime;
    disc.a = from ?? bent(t); disc.b = semi; disc.t0 = t; disc.t1 = t + sec;
    for (const v of disc.on) steer(v, Math.max(t, v.t));
  };
  O.settled = names => names.every(n => !BANK[n] || (tapes[n] && tapes[n].st !== 'load'));
  O.tape = n => (tapes[n] && tapes[n].st === 'ready' ? tapes[n] : null);

  // ---------- Сведение ----------
  const node = (type, set, to) => { const n = ctx['create' + type](); for (const k in set) (n[k] && n[k].value !== undefined ? n[k].value = set[k] : n[k] = set[k]); if (to) n.connect(to); return n; };
  const filt = (type, f, q, to) => node('BiquadFilter', { type, frequency: f, Q: q }, to);
  // Тот же фильтр, что BiquadFilter (срез снизу или сверху), но по готовому звуку d
  function cut(d, type, f, q, rate) {
    const w = 2 * Math.PI * f / rate, c = Math.cos(w), al = Math.sin(w) / (2 * Math.pow(10, q / 20)), hp = type === 'highpass', a0 = 1 + al;
    const b0 = (1 + (hp ? c : -c)) / 2 / a0, b1 = (hp ? -2 : 2) * b0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < d.length; i++) { const x = d[i], y = b0 * (x + x2) + b1 * x1 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
  }
  // Импульс зала: предзадержка, редкие ранние отражения и плотный хвост, в котором низы звучат дольше верхов. Срезы зала
  // запечены в него же, а громкость приведена, как её приводит сам Convolver (normalize), но до срезов. Конец хвоста —
  // последние полсекунды тише −50 дБ — отброшен: его не слышно, а считать дорого
  function hall(seconds, keep) {
    const rate = ctx.sampleRate, len = Math.ceil(rate * seconds), b = ctx.createBuffer(2, len, rate);
    const rng = AK.U.rng(0xaced), pre = Math.floor(rate * 0.018);
    const kLo = 1 - Math.exp(-2 * Math.PI * 500 / rate), kHi = 1 - Math.exp(-2 * Math.PI * 3000 / rate);
    const dLo = Math.exp(-6.9 / (seconds * 0.95 * rate)), dMid = Math.exp(-6.9 / (seconds * 0.76 * rate)), dHi = Math.exp(-6.9 / (seconds * 0.36 * rate));
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lo = 0, hi = 0, eLo = 1, eMid = 1, eHi = 1;
      for (let i = pre; i < len; i++) {
        const n = rng() * 2 - 1;
        lo += (n - lo) * kLo; hi += (n - hi) * kHi;
        d[i] = (lo * 2 * eLo + (hi - lo) * 1.3 * eMid + (n - hi) * 0.7 * eHi) * Math.min(1, (i - pre) / (rate * 0.05)) * 0.5;
        eLo *= dLo; eMid *= dMid; eHi *= dHi;
      }
      for (let k = 0; k < 9; k++) d[pre + Math.floor(rate * (0.006 + rng() * 0.07))] += (rng() < 0.5 ? -1 : 1) * (0.9 - k * 0.07);
    }
    let power = 0;
    for (let ch = 0; ch < 2; ch++) for (const x of b.getChannelData(ch)) power += x * x;
    const scale = 0.00125 * 44100 / rate / Math.sqrt(power / (2 * len)), n = Math.ceil(rate * keep), short = ctx.createBuffer(2, n, rate), fade = rate * 0.2;
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch), o = short.getChannelData(ch);
      cut(d, 'highpass', 220, 0.7, rate); cut(d, 'lowpass', 4500, 0.6, rate);
      for (let i = 0; i < n; i++) o[i] = d[i] * scale * Math.min(1, (n - i) / fade);
    }
    return short;
  }
  O.init = (c, dest) => {
    ctx = c; lp = open = Math.min(20000, c.sampleRate / 2);
    O.out = master = node('Gain', { gain: 1 }, dest);
    gate = node('Gain', { gain: 0 }, master);
    const lim = node('DynamicsCompressor', { threshold: -3, knee: 2, ratio: 14, attack: 0.003, release: 0.12 }, gate);
    const glue = node('DynamicsCompressor', { threshold: -18, knee: 12, ratio: 1.8, attack: 0.03, release: 0.25 }, lim);
    waterGain = node('Gain', { gain: 1 }, glue);
    water = filt('lowpass', open, 0.5, waterGain);           // «под водой»: карточка между уровнями, потеря мяча
    bus = node('Gain', { gain: 1 }, water);
    room = node('Convolver', { normalize: false }, node('Gain', { gain: 0.5 }, bus));
    room.buffer = hall(2.3, 1.8);
  };
  O.gate = (on, tc = 0.012) => gate.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, tc);
  // k: 0 — чисто, 1 — глубоко под водой; за sec секунд
  O.water = (k, sec) => {
    const f = open * Math.pow(620 / open, k), t = ctx.currentTime, p = water.frequency;
    p.cancelScheduledValues(t); p.setValueAtTime(lp, t); p.exponentialRampToValueAtTime(f, t + sec);
    waterGain.gain.cancelScheduledValues(t); waterGain.gain.setTargetAtTime(1 - 0.25 * k, t, sec / 3);
    lp = f;
  };
  // Потеря мяча: музыка на миг проваливается под воду
  O.dip = () => {
    const t = ctx.currentTime, p = water.frequency;
    if (lp < 15000) return;
    p.cancelScheduledValues(t); p.setValueAtTime(12000, t); p.exponentialRampToValueAtTime(420, t + 0.18);
    p.setValueAtTime(420, t + 0.9); p.exponentialRampToValueAtTime(open, t + 2.4);
  };

  // Музыка замолкает, держит паузу и возвращается; sec — вместе
  O.lull = sec => {
    if (!bus) return;
    const t = ctx.currentTime, p = bus.gain;
    p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(0.03, t + 0.7);
    p.setValueAtTime(0.03, t + sec); p.linearRampToValueAtTime(1, t + sec + 1.6);
  };

  // ---------- Сцена ----------
  // Затухание после конца ноты (с) и сглаживание начала: у протяжных, у остальных — если ноту глушат
  const REL = { strings: 0.14, trem: 0.12, violin: 0.09, horn: 0.09, brass: 0.08, flute: 0.06, oboe: 0.05, clarinet: 0.06, harmonica: 0.05, glass: 0.4, organ: 0.1,
    choir: 0.25, pad: 0.5, low: 0.05, bass: 0.09, harpsi: 0.06, piano: 0.12, pizz: 0.1, spic: 0.05, syn: 0.06, marimba: 0.15, kalimba: 0.25, bowed: 0.4, timpani: 0.25 };
  const TARGET = 0.05; // громкость, к которой приводятся наборы: v партии — громкость на слух
  let voices = 0;
  O.stats = () => ({ voices, tapes: Object.keys(tapes).length });
  // hall — во сколько раз гулче зал, warp — на сколько полутонов плавает пластинка
  O.stage = ({ hall: far = 1, warp = 0 } = {}) => {
    const out = node('Gain', { gain: 1 }, bus), wet = node('Gain', { gain: far }, room), parts = new Map(), live = new Set(), turn = {};
    const St = { out };
    // Партия: набор и её место в зале — v громкость, pan, rev посыл в зал, lp срез (у тех, чью ленту делят с другими)
    St.part = (key, o) => {
      const g = node('Gain', { gain: o.v });
      let n = g;
      if (o.lp) { const f = filt('lowpass', o.lp, 0.6); n.connect(f); n = f; }
      if (o.pan) { const p = node('StereoPanner', { pan: o.pan }); n.connect(p); n = p; }
      n.connect(out);
      if (o.rev) n.connect(node('Gain', { gain: o.rev }, wet));
      parts.set(key, g);
    };
    function play(key, T, at, len, period, rate, t, gain, dur, rel, soft) {
      const src = ctx.createBufferSource(), g = ctx.createGain(), off = at + T.shift;
      src.buffer = T.buf; src.playbackRate.value = rate;
      t = Math.max(t, ctx.currentTime);
      g.gain.setValueAtTime(soft ? 0 : gain, t);
      if (soft) g.gain.linearRampToValueAtTime(gain, t + soft);
      let end = t + len / rate;
      if (period) {
        src.loop = true; src.loopEnd = off + len - 0.07; src.loopStart = src.loopEnd - period;
        end = t + 40;
      }
      if (dur != null && t + dur < end) {
        const h = t + Math.max(soft || 0.01, dur);
        g.gain.setValueAtTime(gain, h); g.gain.setTargetAtTime(0, h, rel);
        end = Math.min(end, h + rel * 6);
      }
      src.connect(g); g.connect(parts.get(key));
      src.start(t, off); src.stop(end);
      const v = { src, g, rate, t, end, warp }; live.add(v); voices++;
      if (warp) { steer(v, t); disc.on.add(v); }
      src.onended = () => { src.disconnect(); g.disconnect(); live.delete(v); disc.on.delete(v); voices--; };
    }
    // Нота: soft — плавное начало (с), ring — не глушить в конце
    St.note = (key, set, t, midi, dur, vel, o) => {
      const T = O.tape(set), B = BANK[set];
      if (!T) return;
      let best = null, d = 1e9;
      for (const row of B.t) { const e = Math.abs(row[0] - midi); if (e < d - 1e-6) { d = e; best = [row]; } else if (e < d + 1e-6) best.push(row); }
      const row = best[(turn[set] = (turn[set] || 0) + 1) % best.length], soft = o && o.soft;
      play(key, T, row[1], row[2], row[3], Math.pow(2, (midi - row[0]) / 12), t - Math.min(0.07, soft ? 0 : B.at || 0), (vel * TARGET) / B.lv,
        o && o.ring ? null : dur, REL[set] || 0.12, soft);
    };
    // Удар: имя записи из набора hits или waves; громкие и тихие выравниваются, rate — выше или ниже
    St.hit = (key, set, name, t, vel, rate = 1) => {
      const T = O.tape(set);
      if (!T) return;
      const row = BANK[set].t.find(x => x[0] === name);
      play(key, T, row[1], row[2], 0, rate, t, set === 'hits' ? (vel * TARGET) / Math.max(0.02, row[3]) : vel);
    };
    // Уйти со сцены за sec секунд
    St.leave = (sec, t = ctx.currentTime) => {
      for (const [g, v] of [[out.gain, 1], [wet.gain, far]]) { g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.setTargetAtTime(0, t, sec / 4); }
      const end = Math.max(t, ctx.currentTime) + sec * 1.6;
      for (const v of live) { try { v.src.stop(end); } catch (_) { /* уже кончилась */ } }
      if (typeof setTimeout !== 'undefined') setTimeout(() => { out.disconnect(); wet.disconnect(); }, (end - ctx.currentTime + 3) * 1000);
    };
    return St;
  };

  AK.Orchestra = O;
})(window.AK);
