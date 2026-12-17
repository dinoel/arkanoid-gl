'use strict';
// Инструменты процедурной музыки и сведение. Ударные — банк music-kit.js или записи; басы (саб, пила, FM, acid,
// reese, 808, треугольник), пэды, аккорды (медь, клавиши, гитара), плаки для арпеджио, лиды — синтез на Web Audio;
// пианино, маримба, вибрафон, калимба и саксофон — записи (music-samples.js; пока грузятся, звучит синтез),
// гитара и глушёная струна — модель струны (music-kit.js).
// Сведение: ударные, бас и синтезаторы идут своими шинами; под бочку синтезаторы и бас слегка приседают
// (глубина — от стиля); общая шина — мягкая компрессия и ограничитель. Фильтр секций стоит только на
// синтезаторах: ударные и бас всегда звучат в полную ширину, поэтому микс не «заглушается» целиком.
(function (AK) {
  const S = {};
  const Smp = AK.MSamples;
  let ctx, noiseBuf, pulse25, pulse12, pianoBody, pianoAir, kit, strings, delayRight, transport, dipGain, hpBass;
  let busDrums, busBass, busDirt, busSynth, duck, bassDuck, delaySend, delayOut, revSend, fbGain;
  let fbBase = 0.34, duckDepth = 0.3, bright = 1;
  let openHat = null;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  S.mtof = mtof;

  // Отыгравшую ноту отключаем от графа сами. Иначе её узлы остаются подключёнными к шинам, пока до них
  // не доберётся сборщик мусора, и звуковой поток всё это время обсчитывает их тишину: нагрузка растёт минута
  // за минутой, пока звук не начнёт рваться. Узлы ноты копятся в voice; когда кончается её последний
  // источник, все они отключаются (см. voiced).
  let voice = null;
  const active = new Set();
  const keep = n => { if (voice) voice.push(n); return n; };
  function voiced(fn) {
    return (...a) => {
      const outer = voice, v = (voice = []);
      try { return fn(...a); } finally {
        voice = outer;
        let last = null;
        for (const n of v) if (n._end != null && (!last || n._end > last._end)) last = n;
        if (last) {
          active.add(v);
          last.onended = () => { for (const n of v) n.disconnect(); active.delete(v); };
        }
      }
    };
  }

  function gain(v, to) { const g = keep(ctx.createGain()); g.gain.value = v; if (to) g.connect(to); return g; }
  function filt(type, f, q) { const b = keep(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q || 0.7; return b; }
  function panner(pan) { const p = keep(ctx.createStereoPanner()); p.pan.value = Math.max(-1, Math.min(1, pan)); return p; }
  function curve(k) {
    const c = new Float32Array(1024), n = Math.tanh(k);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; c[i] = Math.tanh(k * x) / n; }
    return c;
  }
  function makePulse(d) {
    const N = 64, re = new Float32Array(N), im = new Float32Array(N);
    for (let n = 1; n < N; n++) re[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * d);
    return ctx.createPeriodicWave(re, im);
  }
  function compressor(thr, knee, ratio, att, rel) {
    const c = ctx.createDynamicsCompressor();
    c.threshold.value = thr; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = att; c.release.value = rel;
    return c;
  }
  // Импульс зала: предзадержка, редкие ранние отражения и плотный хвост, в котором низы звучат дольше верхов
  function hall(seconds) {
    const rate = ctx.sampleRate, len = Math.ceil(rate * seconds), b = ctx.createBuffer(2, len, rate);
    const rng = AK.U.rng(0xaced), pre = Math.floor(rate * 0.012);
    const kLo = 1 - Math.exp(-2 * Math.PI * 500 / rate), kHi = 1 - Math.exp(-2 * Math.PI * 3200 / rate);
    const dLo = Math.exp(-6.9 / (seconds * 0.95 * rate)), dMid = Math.exp(-6.9 / (seconds * 0.72 * rate)), dHi = Math.exp(-6.9 / (seconds * 0.34 * rate));
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lo = 0, hi = 0, eLo = 1, eMid = 1, eHi = 1;
      for (let i = pre; i < len; i++) {
        const n = rng() * 2 - 1;
        lo += (n - lo) * kLo; hi += (n - hi) * kHi;
        const build = Math.min(1, (i - pre) / (rate * 0.05)); // хвост набирает плотность не сразу
        d[i] = (lo * 2.2 * eLo + (hi - lo) * 1.3 * eMid + (n - hi) * 0.8 * eHi) * build * 0.5;
        eLo *= dLo; eMid *= dMid; eHi *= dHi;
      }
      for (let k = 0; k < 9; k++) { // ранние отражения — по своим в каждом канале
        const at = pre + Math.floor(rate * (0.006 + rng() * 0.07));
        d[at] += (rng() < 0.5 ? -1 : 1) * (0.9 - k * 0.07);
      }
      const fade = Math.floor(rate * 0.1);
      for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
    }
    return b;
  }

  S.init = function (c, dest, reverb, noise) {
    ctx = c; noiseBuf = noise; ports = new Map(); active.clear(); openHat = null; ducked.t = -10; ducked.d = 0;
    if (Smp) Smp.init(c);
    kit = AK.MKit.create(c);
    strings = AK.MKit.strings(c);
    S.out = gain(0.4, dest);
    transport = gain(1, S.out);
    // общая шина: срез гула → низы и «воздух» → мягкая склейка → ограничитель пиков
    const lim = compressor(-2.5, 2, 14, 0.002, 0.1); lim.connect(transport);
    const glue = compressor(-17, 10, 2, 0.03, 0.22); glue.connect(lim);
    const air = filt('highshelf', 7000); air.gain.value = 3.5; air.connect(glue);
    const shelf = filt('lowshelf', 90); shelf.gain.value = 1.5; shelf.connect(air);
    const dc = filt('highpass', 28, 0.7); dc.connect(shelf);
    dipGain = gain(1, dc);                                            // реакция на потерю мяча
    busDrums = gain(1, dipGain);
    // бас: моно, с насыщением (слышен и на маленьких колонках); срез низов перед дропом
    bassDuck = gain(1, dipGain);
    hpBass = filt('highpass', 20, 0.7); hpBass.connect(bassDuck);
    busBass = gain(1, hpBass);
    const shaper = ctx.createWaveShaper(); shaper.curve = curve(2.2); shaper.oversample = '2x';
    busDirt = gain(0.7); busDirt.connect(shaper); shaper.connect(busBass);
    // синтезаторы: срез низов (место басу) → фильтр секций → приседание под бочку
    duck = gain(1, dipGain);
    S.hp = filt('highpass', 20, 0.8); S.hp.connect(duck);
    S.lp = filt('lowpass', 18000, 0.9); S.lp.connect(S.hp);
    const clean = filt('highpass', 150, 0.7); clean.connect(S.lp);
    const presence = filt('peaking', 3200, 0.8); presence.gain.value = 3; presence.connect(clean); // разборчивость мелодии и клавиш
    busSynth = gain(1, presence);
    // эхо: пинг-понг в долю темпа, повторы темнеют
    S.delay = ctx.createDelay(2); S.delay.delayTime.value = 0.3;
    delayRight = ctx.createDelay(2); delayRight.delayTime.value = 0.3;
    const fb = fbGain = gain(fbBase), dl = filt('lowpass', 4200), dh = filt('highpass', 320);
    delaySend = gain(1); delaySend.connect(S.delay); S.delay.connect(dl); dl.connect(delayRight);
    delayRight.connect(dh); dh.connect(fb); fb.connect(S.delay);
    delayOut = gain(1, duck);
    const pl = panner(-0.75), pr = panner(0.75);
    dl.connect(pl); pl.connect(gain(0.3, delayOut));
    dh.connect(pr); pr.connect(gain(0.3, delayOut));
    // зал; возврат идёт до мастер-громкости, так что пауза и громкость глушат и его
    const room = ctx.createConvolver(); room.buffer = hall(2.3);
    const roomHP = filt('highpass', 300, 0.7), roomLP = filt('lowpass', 9000, 0.7);
    revSend = gain(0.8, roomHP); roomHP.connect(room); room.connect(roomLP); roomLP.connect(gain(0.42, duck));
    pulse25 = makePulse(0.25); pulse12 = makePulse(0.125);
    const wave = decay => {
      const re = new Float32Array(32), im = new Float32Array(32);
      for (let h = 1; h < 32; h++) im[h] = Math.exp(-h * decay) / Math.pow(h, 0.8);
      return ctx.createPeriodicWave(re, im);
    };
    pianoBody = wave(0.32); pianoAir = wave(0.075);
    mixParams = {
      master: S.out.gain, drums: busDrums.gain, bass: busBass.gain, synth: busSynth.gain,
      low: shelf.gain, reverb: revSend.gain, delay: fb.gain,
    };
  };

  // Микшер (music.html): master, drums, bass, synth — усиление; low — подъём низов в дБ;
  // reverb — посыл в реверберацию; delay — обратная связь задержки
  let mixParams = null;
  S.mix = (k, v) => {
    if (k === 'delay') fbBase = v;
    if (mixParams && mixParams[k]) for (const p of [].concat(mixParams[k])) p.setTargetAtTime(v, ctx.currentTime, 0.03);
  };

  // Время эха — три шестнадцатых. Меняется оно вместе с песней: возврат на это время глушится, иначе хвост
  // прежнего эха поплыл бы по высоте, как зажёванная плёнка
  S.setTempo = bpm => {
    const t = ctx.currentTime, d = (60 / bpm) * 0.75;
    if (Math.abs(S.delay.delayTime.value - d) < 1e-4) return;
    delayOut.gain.cancelScheduledValues(t);
    delayOut.gain.setTargetAtTime(0, t, 0.01);
    S.delay.delayTime.setValueAtTime(d, t + 0.06); delayRight.delayTime.setValueAtTime(d, t + 0.06);
    delayOut.gain.setTargetAtTime(1, t + 0.06 + d * 2.2, 0.05);
  };
  // Накал игры: яркость новых нот (фильтры голосов), а не общий фильтр
  S.expression = (t, energy) => { bright = 0.92 + 0.3 * energy; };
  S.setDuck = d => { duckDepth = d || 0; };
  S.gate = on => transport.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.012);
  // fade — постоянная времени затухания: на паузе звук обрывается сразу, а при смене песни
  // звучащие ноты гаснут за полсекунды под начало новой; ноты, расписанные вперёд, не звучат вовсе
  S.stop = (fade = 0.004) => {
    const t = ctx.currentTime, end = t + 0.02 + fade * 5;
    for (const nodes of active) for (const n of nodes) {
      if (n._end != null && n._end > end) { try { n.stop(end); n._end = end; } catch (_) { /* already ended */ } }
      if (n._envelope) { cancelFrom(n.gain, t); n.gain.setTargetAtTime(0, t, fade); }
    }
    openHat = null;
  };
  S.stats = () => ({ voices: active.size, ports: [...ports.values()].reduce((n, p) => n + p.size, 0) });

  // ---------- Базовые блоки ----------
  // Порт: постоянный вход шины dest с посылами в эхо (send) и реверберацию (rev), один на каждое их сочетание.
  // Голоса подключаются к нему, а не заводят свои узлы посылов: звуковой поток обрабатывает каждый живой
  // узел на каждом такте рендера, даже молчащий, так что лишние узлы у каждой ноты — это заметная нагрузка.
  let ports = new Map();
  function port(dest, send, rev) {
    let byDest = ports.get(dest);
    if (!byDest) ports.set(dest, (byDest = new Map()));
    const key = send + '|' + rev;
    let p = byDest.get(key);
    if (!p) {
      p = ctx.createGain(); p.connect(dest);
      if (send) { const g = ctx.createGain(); g.gain.value = send; p.connect(g); g.connect(delaySend); }
      if (rev) { const g = ctx.createGain(); g.gain.value = rev; p.connect(g); g.connect(revSend); }
      byDest.set(key, p);
    }
    return p;
  }
  // Выход голоса: усиление (возвращается) → панорама → порт
  function vout(dest, pan, send, rev) {
    const g = keep(ctx.createGain()); g.gain.value = 0; g._envelope = true;
    let node = g;
    if (pan) { const p = panner(pan); g.connect(p); node = p; }
    node.connect(port(dest, send || 0, rev || 0));
    return g;
  }
  function perc(p, t, a, peak, d) {
    p.setValueAtTime(0.0001, t);
    p.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    p.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function hold(p, t, a, peak, dur, rel) {
    const h = t + Math.max(a, dur);
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + a);
    p.setValueAtTime(peak, h);
    p.setTargetAtTime(0, h, rel / 3);
  }
  function osc(type, f, t, stop, detune) {
    const o = keep(ctx.createOscillator());
    if (type === 'pulse') o.setPeriodicWave(pulse25);
    else if (type === 'pulse12') o.setPeriodicWave(pulse12);
    else o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.value = detune;
    o.start(t); o.stop(stop); o._end = stop;
    return o;
  }
  // Петля шума с t до stop, с места offset
  function noiseSrc(t, stop, offset) {
    const src = keep(ctx.createBufferSource());
    src.buffer = noiseBuf; src.loop = true;
    src.start(t, offset || 0); src.stop(stop); src._end = stop;
    return src;
  }
  function glide(o, from, to, t, time) {
    if (!from) return;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + time);
  }
  function nhit(t, o) {
    const a = o.a || 0.001, end = t + a + o.d + 0.05;
    const src = noiseSrc(t, end, Math.random() * 1.5);
    src.playbackRate.value = o.rate || 1;
    const f = filt(o.type || 'bandpass', o.f, o.q);
    if (o.f2) { f.frequency.setValueAtTime(o.f, t); f.frequency.exponentialRampToValueAtTime(o.f2, t + a + o.d); }
    const g = vout(o.dest || busDrums, o.pan, 0, o.rev);
    src.connect(f); f.connect(g);
    perc(g.gain, t, a, o.vol, o.d);
    return g;
  }
  // Вибрато: вступает не сразу и только на долгих нотах, чтобы короткие не плыли
  function vibrato(params, t, dur, cents) {
    if (dur < 0.32 || !cents) return;
    const lfo = osc('sine', 5.4 + Math.random() * 0.6, t + 0.14, t + dur + 0.1), lg = keep(ctx.createGain());
    lg.gain.setValueAtTime(0, t + 0.14); lg.gain.linearRampToValueAtTime(cents, t + Math.min(dur, 0.45));
    lfo.connect(lg);
    for (const p of params) lg.connect(p);
  }

  // Приседание синтезаторов и баса под бочку: без щелчка — за несколько миллисекунд вниз и плавно обратно.
  // Каждое начинается с явной точки (setValueAtTime): цепочку из одних setTargetAtTime браузер не может
  // забыть и на каждом кванте проходит её всю — нагрузка росла бы с каждым ударом. Значение в этой точке
  // считаем сами: где сейчас был бы возврат от прошлого удара.
  const ducked = { t: -10, d: 0, rel: 0.1 };
  S.duckAt = (t, vel, rel) => {
    const d = Math.min(0.75, duckDepth * vel);
    if (d <= 0.01 || t <= ducked.t + 0.03) return;
    const was = ducked.d * Math.exp(-Math.max(0, t - ducked.t - 0.006) / ducked.rel); // сколько ещё не вернулось
    const to = Math.max(d, was);
    for (const [p, k, kr] of [[duck.gain, 1, 1], [bassDuck.gain, 0.7, 0.7]]) {
      p.setValueAtTime(1 - was * k, t);
      p.linearRampToValueAtTime(1 - to * k, t + 0.006);
      p.setTargetAtTime(1, t + 0.006, rel * kr);
    }
    ducked.t = t; ducked.d = to; ducked.rel = rel;
  };

  // ---------- Барабаны ----------
  function sampleHit(t, name, vel, pan = 0, rev = 0) {
    const src = keep(ctx.createBufferSource()); src.buffer = kit.get(name, vel);
    const g = vout(busDrums, pan, 0, rev);
    g.gain.setValueAtTime(Math.max(0, vel), t);
    src.connect(g); src.start(t); src._end = t + src.buffer.duration; src.stop(src._end);
    return g;
  }
  // Живые ударные (записи) вместо синтезированных малого, хэтов, шейкера, томов, тарелки и перкуссии; бочка —
  // всегда синтез. Песня выбирает, какой у неё комплект (S.liveDrums)
  let live = false;
  S.liveDrums = on => { live = !!on; if (live && Smp) Smp.want('drums'); };
  const liveOk = () => live && Smp && Smp.ready('drums');
  // громкость групп — по синтезу, который они заменяют
  const LIVE_LV = { closed: 0.21, open: 0.19, snare: 0.6, rim: 0.5, clap: 0.6, shaker: 0.17, tom: 0.5, crash: 0.42,
    tumba: 0.24, conga: 0.24, quinto: 0.24, slap: 0.2 };
  function liveHit(t, group, vel, pan = 0, rev = 0, rate = 1) {
    const s = Smp.drum(group, vel), src = keep(ctx.createBufferSource());
    src.buffer = s.buf; src.playbackRate.value = rate;
    const g = vout(busDrums, pan, 0, rev);
    g.gain.setValueAtTime(Math.max(0, vel) * LIVE_LV[group], t);
    src.connect(g); src._end = t + (s.buf.duration - s.off) / rate; src.start(t, s.off); src.stop(src._end);
    return g;
  }

  const KICK_LV = { punch: 0.55, soft: 0.6, hard: 0.5, tight: 0.58 };
  S.kick = (t, vel, kind) => {
    if (kind !== 'chip') {
      const k = KICK_LV[kind] ? kind : 'punch';
      sampleHit(t, k, vel * KICK_LV[k]);
      S.duckAt(t, vel, k === 'soft' ? 0.07 : k === 'hard' ? 0.12 : 0.09);
      return;
    }
    const end = t + 0.4;
    const o = osc('triangle', 190, t, end);
    o.frequency.exponentialRampToValueAtTime(62, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.25);
    const g = vout(busDrums);
    o.connect(g);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel * 0.55, t + 0.002);
    g.gain.setTargetAtTime(0.0001, t + 0.04, 0.07);
    S.duckAt(t, vel, 0.08);
  };

  S.snare = (t, vel, kind) => {
    if (kind === 'chip') { nhit(t, { type: 'lowpass', f: 9000, d: 0.12, vol: 0.32 * vel, rate: 0.3 }); return; }
    if (kind === 'gated') { sampleHit(t, 'gated', vel * 0.48, 0.04, 0.22); return; }
    const name = kind === 'clap' || kind === 'rim' ? kind : 'snare';
    if (liveOk()) liveHit(t, name, vel, 0.06, 0.16);
    else sampleHit(t, name, vel * 0.5, 0.06, 0.16);
  };

  S.hat = (t, vel, open) => {
    if (openHat && !open) {
      try { cancelFrom(openHat.gain, t); openHat.gain.setTargetAtTime(0.0001, t, 0.008); } catch (e) { /* уже отыграл */ }
      openHat = null;
    }
    const g = liveOk() ? liveHit(t, open ? 'open' : 'closed', vel, open ? 0.28 : -0.18, 0.05)
      : sampleHit(t, open ? 'open' : 'closed', vel * (open ? 0.4 : 0.5), open ? 0.28 : -0.18, 0.05);
    if (open) openHat = g;
  };

  S.tom = (t, vel, f) => {
    // живой том один (110 Гц); высоты заливки 110…260 Гц сжаты, чтобы не пищал
    if (liveOk()) { liveHit(t, 'tom', vel, (f - 150) / 250, 0.25, Math.sqrt(f / 110)); return; }
    const o = osc('sine', f * 1.4, t, t + 0.45);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.3);
    const g = vout(busDrums, (f - 150) / 250, 0, 0.25); o.connect(g); perc(g.gain, t, 0.002, 0.34 * vel, 0.3);
    nhit(t, { f: f * 5, q: 0.8, d: 0.035, vol: 0.08 * vel });
  };
  S.crash = (t, vel) => {
    if (liveOk()) { liveHit(t, 'crash', vel, 0.1, 0.5); return; }
    nhit(t, { type: 'highpass', f: 5200, q: 0.5, d: 1.6, vol: 0.14 * vel, rev: 0.5, a: 0.002, pan: 0.1 });
    nhit(t, { f: 8500, q: 0.8, d: 0.8, vol: 0.08 * vel, pan: -0.15 });
  };
  S.shaker = (t, vel) => (liveOk() ? liveHit(t, 'shaker', vel, 0.38, 0.05) : sampleHit(t, 'shaker', vel * 0.42, 0.38, 0.05));
  S.perc = (t, vel, f) => {
    // живая перкуссия — конги: чем выше тон, тем меньше барабан
    if (liveOk()) { liveHit(t, f < 600 ? 'tumba' : f < 760 ? 'conga' : f < 950 ? 'quinto' : 'slap', vel, -0.3, 0.12); return; }
    // синтезированная — деревянный щелчок с тоном
    const o = osc('sine', f * 0.5, t, t + 0.14);
    o.frequency.exponentialRampToValueAtTime(f * 0.42, t + 0.08);
    const g = vout(busDrums, -0.3, 0.1, 0.12); o.connect(g); perc(g.gain, t, 0.001, 0.22 * vel, 0.09);
    nhit(t, { f: f * 2.2, q: 2, d: 0.02, vol: 0.08 * vel, pan: -0.3 });
  };

  // ---------- Эффекты ----------
  S.riser = (t, dur, vel) => {
    const src = noiseSrc(t, t + dur + 0.1);
    const f = filt('bandpass', 400, 1.8);
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(9000, t + dur);
    const g = vout(busSynth, 0, 0.2, 0.5); src.connect(f); f.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16 * vel, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.04);
  };
  S.impact = (t, vel) => {
    const o = osc('sine', 110, t, t + 1.2); o.frequency.exponentialRampToValueAtTime(34, t + 0.9);
    const g = vout(busDrums); o.connect(g); perc(g.gain, t, 0.003, 0.4 * vel, 0.9);
    nhit(t, { type: 'lowpass', f: 2400, f2: 120, d: 0.8, vol: 0.2 * vel, rev: 0.6 });
    S.crash(t, vel);
  };
  S.downlift = (t, dur) => nhit(t, { f: 6000, f2: 300, q: 1.2, d: dur, vol: 0.14, rev: 0.5, dest: busSynth });
  // Обратная тарелка: шум нарастает и обрывается ровно на сильную долю новой секции
  S.swell = (t, dur, vel) => {
    const end = t + dur;
    const src = noiseSrc(t, end + 0.05, Math.random());
    const f = filt('highpass', 2000, 0.7);
    f.frequency.setValueAtTime(2000, t); f.frequency.exponentialRampToValueAtTime(7000, end);
    const g = vout(busSynth, 0, 0, 0.4); src.connect(f); f.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.13 * vel, end); g.gain.linearRampToValueAtTime(0.0001, end + 0.03);
  };
  // Эхо-бросок: на время len всё, что звучит, сильнее уходит в задержку, хвост тянется в новую секцию
  S.throw = (t, len, tail) => {
    delaySend.gain.setTargetAtTime(2.6, t, 0.01);
    delaySend.gain.setTargetAtTime(1, t + len, 0.05);
    fbGain.gain.setTargetAtTime(Math.max(fbBase, 0.55), t, 0.02);
    fbGain.gain.setTargetAtTime(fbBase, t + len + tail, tail / 3);
  };

  // Фильтр секций — только на синтезаторах (свипы интро и нарастания).
  // Отмена автоматизации с момента t с удержанием значения: свип, который заканчивается ровно в t,
  // доходит до конца (cancelScheduledValues отменил бы его целиком и фильтр откатился бы назад).
  function cancelFrom(p, t) {
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
    else p.cancelScheduledValues(t + 1e-3);
  }
  S.sweep = (t, from, to, dur) => {
    const p = S.lp.frequency;
    cancelFrom(p, t);
    p.setValueAtTime(from, t);
    p.exponentialRampToValueAtTime(to, t + dur);
  };
  S.setLp = (t, f, tc) => { const p = S.lp.frequency; cancelFrom(p, t); p.setTargetAtTime(f, t, tc); };
  // Ломаная кривая фильтра: pts = [[частота, через сколько секунд], ...]
  S.lpPath = (t, pts) => {
    const p = S.lp.frequency;
    cancelFrom(p, t);
    p.setValueAtTime(pts[0][0], t);
    for (let i = 1; i < pts.length; i++) { t += pts[i][1]; p.exponentialRampToValueAtTime(pts[i][0], t); }
  };
  // Срез низов перед дропом: у синтезаторов и (вдвое ниже) у баса; ударные остаются
  S.hpSweep = (t, to, dur) => {
    for (const [p, f] of [[S.hp.frequency, to], [hpBass.frequency, to * 0.5]]) {
      cancelFrom(p, t);
      p.setValueAtTime(20, t);
      p.exponentialRampToValueAtTime(f, t + dur);
    }
  };
  S.hpReset = t => { for (const p of [S.hp.frequency, hpBass.frequency]) { cancelFrom(p, t); p.setTargetAtTime(20, t, 0.006); } };
  // Потеря мяча: музыка на миг отступает (тише, без глушения фильтром) и возвращается
  S.dip = () => {
    const now = ctx.currentTime, p = dipGain.gain;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(0.4, now, 0.03);
    p.setTargetAtTime(1, now + 0.45, 0.4);
  };

  // ---------- Басы ----------
  function subLayer(t, f, dur, vel, from, end) {
    const k = f < 70 ? 1 : 0.5;
    const s = osc('sine', f * k, t, end);
    glide(s, from && from * k, f * k, t, Math.min(0.08, dur * 0.5));
    const g = vout(busBass); s.connect(g); hold(g.gain, t, 0.006, 0.5 * vel, dur, 0.06);
  }

  S.bass = (t, midi, dur, vel, tone, o) => {
    o = o || {};
    vel *= 0.55; // общий уровень баса относительно бочки
    const f = mtof(midi), end = t + dur + 0.4;
    const from = o.slide != null ? mtof(o.slide) : 0;
    const gt = Math.min(0.08, dur * 0.5);
    const acc = o.accent ? 1 : 0;
    switch (tone) {
      case 'saw': { // аналоговый бас: две пилы, фильтр щёлкает и закрывается
        const g = vout(busDirt), lp = filt('lowpass', f * 2, 3);
        lp.frequency.setValueAtTime(Math.min(4500, f * (9 + acc * 7) * bright), t); lp.frequency.setTargetAtTime(Math.max(260, f * 2.6), t + 0.005, 0.09);
        for (const d of [-7, 7]) { const s = osc('sawtooth', f, t, end, d); glide(s, from, f, t, gt); s.connect(lp); }
        lp.connect(g); hold(g.gain, t, 0.004, 0.3 * vel, dur, 0.05);
        subLayer(t, f, dur, vel * 0.6, from, end);
        break;
      }
      case 'acid': {
        const g = vout(busBass, 0, 0.12), lp = filt('lowpass', 400, 12);
        const peak = (500 + (acc ? 2800 : 1200) * (0.7 + Math.random() * 0.3)) * bright;
        lp.frequency.setValueAtTime(peak, t); lp.frequency.setTargetAtTime(Math.max(f * 1.6, 180), t + 0.01, 0.06 + acc * 0.07);
        const s = osc('sawtooth', f, t, end); glide(s, from, f, t, gt); s.connect(lp); lp.connect(g);
        hold(g.gain, t, 0.003, (0.19 + acc * 0.09) * vel, dur, 0.03);
        subLayer(t, f, dur, vel * 0.42, from, end);
        break;
      }
      case 'reese': {
        const g = vout(busDirt), lp = filt('lowpass', 420, 1.2);
        lp.frequency.setValueAtTime(320, t); lp.frequency.linearRampToValueAtTime(900 * bright, t + dur * 0.5); lp.frequency.linearRampToValueAtTime(360, t + dur);
        for (const d of [-14, 11, 0]) { const s = osc('sawtooth', f, t, end, d); glide(s, from, f, t, gt); s.connect(lp); }
        lp.connect(g); hold(g.gain, t, 0.02, 0.16 * vel, dur, 0.1);
        subLayer(t, f, dur, vel * 0.5, from, end);
        break;
      }
      case 'pluck': { // щипковый: квадрат, фильтр быстро закрывается
        const g = vout(busBass), lp = filt('lowpass', f * 6, 2.5);
        lp.frequency.setValueAtTime(Math.min(5000, f * 14 * bright), t); lp.frequency.setTargetAtTime(f * 1.6, t, 0.07);
        const s = osc('square', f, t, end); glide(s, from, f, t, gt); s.connect(lp); lp.connect(g);
        hold(g.gain, t, 0.003, 0.26 * vel, Math.min(dur, 0.3), 0.1);
        subLayer(t, f, dur, vel * 0.6, from, end);
        break;
      }
      case 'fm': { // FM-бас: плотный удар, который быстро становится круглым
        const g = vout(busBass), car = osc('sine', f, t, end), mod = osc('sine', f, t, end), mg = keep(ctx.createGain());
        glide(car, from, f, t, gt); glide(mod, from, f, t, gt);
        mg.gain.setValueAtTime(f * (3.2 + acc * 2) * bright, t); mg.gain.setTargetAtTime(f * 0.5, t + 0.005, 0.11);
        mod.connect(mg); mg.connect(car.frequency); car.connect(g);
        hold(g.gain, t, 0.004, 0.32 * vel, dur, 0.06);
        subLayer(t, f, dur, vel * 0.36, from, end);
        break;
      }
      case '808': {
        const g = vout(busDirt), s = osc('sine', f, t, end + 0.3);
        if (from) glide(s, from, f, t, 0.1);
        else { s.frequency.setValueAtTime(f * 2.4, t); s.frequency.exponentialRampToValueAtTime(f, t + 0.035); }
        s.connect(g); hold(g.gain, t, 0.003, 0.3 * vel, dur, 0.2);
        break;
      }
      case 'tri': {
        const g = vout(busBass), s = osc('triangle', f, t, end); glide(s, from, f, t, gt);
        s.connect(g); hold(g.gain, t, 0.002, 0.55 * vel, dur * 0.9, 0.02);
        break;
      }
      default: { // sub
        const g = vout(busBass), s = osc('sine', f, t, end); glide(s, from, f, t, gt);
        s.connect(g); hold(g.gain, t, 0.006, 0.44 * vel, dur, 0.06);
        const s2 = osc('triangle', f * 2, t, end); glide(s2, from * 2, f * 2, t, gt);
        const g2 = vout(busBass); s2.connect(g2); hold(g2.gain, t, 0.006, 0.16 * vel, dur, 0.06);
      }
    }
  };

  // ---------- Пэды ----------
  const PAD_LV = { saw: 0.062, string: 0.056, glass: 0.062, square: 0.09, organ: 0.056 };
  // Пэд звучит широко: расстроенные голоса одной ноты расходятся влево и вправо. Атака и затухание долгие:
  // аккорды перетекают друг в друга, а не качаются по одному на такт
  S.pad = (t, midis, dur, vel, kind) => {
    const quick = kind === 'square';
    const att = quick ? 0.02 : Math.min(dur * 0.4, kind === 'glass' ? 0.22 : kind === 'organ' ? 0.08 : 0.3);
    const rel = quick ? 0.08 : 0.9, end = t + dur + rel * 1.4;
    const g = vout(busSynth, 0, 0.06, 0.55);
    const cut = (kind === 'saw' ? 1700 : kind === 'string' ? 3000 : 6000) * bright;
    const side = [-0.65, 0.65].map(pan => {
      const lp = filt('lowpass', cut, 0.7), p = panner(pan);
      lp.connect(p); p.connect(g);
      if (kind === 'saw' || kind === 'string') { lp.frequency.setValueAtTime(cut * 0.75, t); lp.frequency.linearRampToValueAtTime(cut * 1.15, t + dur); }
      return lp;
    });
    midis.forEach((m, i) => {
      const f = mtof(m), a = side[i % 2], b = side[(i + 1) % 2];
      if (kind === 'saw') { osc('sawtooth', f, t, end, -7).connect(side[0]); osc('sawtooth', f, t, end, 7).connect(side[1]); }
      else if (kind === 'string') {
        osc('sawtooth', f, t, end, -9).connect(side[0]); osc('sawtooth', f, t, end, 8).connect(side[1]);
        osc('sawtooth', f * 2, t, end, 3).connect(gain(0.35, a));
      } else if (kind === 'glass') { osc('sine', f, t, end).connect(a); osc('triangle', f * 2, t, end, 3).connect(gain(0.28, b)); }
      else if (kind === 'square') osc('pulse12', f, t, end).connect(a);
      else [1, 2, 4].forEach((h, k) => osc('sine', f * h, t, end).connect(gain([1, 0.5, 0.22][k], k === 1 ? b : a)));
    });
    const lv = (PAD_LV[kind] || 0.045) * vel * (3 / Math.max(3, midis.length));
    hold(g.gain, t, att, lv, dur, rel);
  };

  // ---------- Записанные и смоделированные ноты ----------
  const has = name => (strings && strings[name]) || (Smp && Smp.ready(name));
  // Песня заранее просит записи своих инструментов (piano, vibes, …); остальные имена мимо
  S.want = kinds => { if (Smp) for (const k of kinds) Smp.want(k); };
  function sample(name, midi) {
    if (!strings[name]) return Smp.note(name, midi);
    let best = strings[name][0];
    for (const it of strings[name]) if (Math.abs(it[0] - midi) < Math.abs(best[0] - midi)) best = it;
    return { buf: best[1].buf, off: 0, rate: Math.pow(2, (midi - best[0]) / 12) };
  }
  // Нота записи: ближайший семпл, ускоренный до midi. Звучит, пока длится нота, потом гаснет за rel (но не дольше
  // самой записи). o.lp — фильтр (глуше), o.glide — подъезд с ноты, o.vib — вибрато в центах
  function played(name, t, midi, dur, peak, pan, send, rev, rel, o) {
    const s = sample(name, midi), src = keep(ctx.createBufferSource());
    src.buffer = s.buf;
    if (o.glide != null) {
      src.playbackRate.setValueAtTime(s.rate * Math.pow(2, (o.glide - midi) / 12), t);
      src.playbackRate.exponentialRampToValueAtTime(s.rate, t + 0.06);
    } else src.playbackRate.value = s.rate;
    const g = vout(busSynth, pan, send, rev);
    let node = src;
    if (o.lp) { const f = filt('lowpass', o.lp, 0.7); src.connect(f); node = f; }
    node.connect(g);
    if (o.vib && src.detune) vibrato([src.detune], t, dur, o.vib);
    const left = (s.buf.duration - s.off) / s.rate, end = t + Math.min(left, dur + rel);
    g.gain.setValueAtTime(peak, t);
    if (dur < left) { g.gain.setValueAtTime(peak, t + dur); g.gain.setTargetAtTime(0, t + dur, rel / 4); }
    src._end = end; src.start(t, s.off); src.stop(end);
  }
  // Щипки и удары: маримба, вибрафон, калимба, гитара звенят сами, сколько им положено. Громкость — в арпеджио
  // и в мелодии (мелодия впереди), звон — сколько звучит после конца ноты
  const STRUCK = { marimba: [0.12, 0.4, 0.45], vibes: [0.07, 0.19, 1.1], kalimba: [0.24, 0.45, 0.8], guitar: [0.25, 0.6, 0.9], muted: [0.38, 0.55, 0.2] };
  function struck(t, midi, dur, vel, kind, pan, lead) {
    const [arp, mel, ring] = STRUCK[kind];
    const touch = Math.max(0.2, Math.min(1.2, vel));
    played(kind, t, midi, dur, (lead ? mel : arp) * vel, pan, lead ? 0.22 : 0.16, 0.3, ring, strings[kind] ? { lp: 1500 + 6500 * touch * bright } : {});
  }

  // Клавиши отвечают на силу нажатия: пианино — запись (или гармоники с молоточком), электропиано — FM
  function keys(t, midi, dur, vel, kind, pan) {
    const touch = Math.max(0.1, Math.min(1.3, vel));
    if (kind === 'piano' && has('piano')) {
      // мягкое касание — тише и глуше; верхние ноты у пианино тихие, подтягиваем их
      const hi = 1 + Math.max(0, midi - 66) / 24;
      played('piano', t, midi, dur, 0.4 * touch * hi, pan, 0.1, 0.26, 0.2, { lp: (2600 + 9000 * touch) * bright });
      return;
    }
    const f = mtof(midi), release = kind === 'piano' ? 0.16 : 0.26, end = t + dur + release + 0.03;
    const g = vout(busSynth, pan, 0.12, 0.28), body = osc('sine', f, t, end);
    if (kind === 'piano') {
      body.setPeriodicWave(pianoBody);
      const hammer = osc('sine', f, t, end, 2.5), hg = gain(0, g);
      hammer.setPeriodicWave(pianoAir); hammer.connect(hg);
      perc(hg.gain, t, 0.002, 0.45 * touch * touch, Math.min(0.22, dur));
    } else {
      // родес: модулятор 1:1 даёт «лай» на сильном нажатии, 14-я гармоника — звон язычка
      const mod = osc('sine', f, t, end), mg = gain(0);
      mod.connect(mg); mg.connect(body.frequency);
      mg.gain.setValueAtTime(f * (0.5 + 1.8 * touch) * bright, t);
      mg.gain.exponentialRampToValueAtTime(f * 0.05, t + Math.min(dur + 0.2, 0.9));
      const tine = osc('sine', f * 14, t, t + 0.25), tg = gain(0, g); tine.connect(tg);
      perc(tg.gain, t, 0.001, touch * touch * 0.035, 0.12);
    }
    body.connect(g);
    const peak = (kind === 'piano' ? 0.17 : 0.2) * touch;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * Math.exp(-dur / 0.9)), t + Math.max(0.01, dur));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
  }

  // ---------- Аккорды ----------
  S.stab = (t, midis, dur, vel, kind, pan) => {
    const n = midis.length, per = 3 / Math.max(3, n);
    if (kind === 'piano' || kind === 'epiano') {
      midis.forEach((m, i) => keys(t + i * 0.005, m, Math.max(0.2, dur), vel * 0.7 * per * (i === n - 1 ? 1.1 : 1), kind,
        (pan || 0) + (i / Math.max(1, n - 1) - 0.5) * 0.5));
      return;
    }
    if (kind === 'guitar') { // перебор: струны одна за другой, снизу вверх
      midis.forEach((m, i) => struck(t + i * 0.014, m, Math.max(0.3, dur), vel * 0.85 * per, 'guitar', (pan || 0) * 0.6, true));
      return;
    }
    const end = t + dur + 0.3;
    const g = vout(busSynth, pan || 0, 0.2, 0.35);
    const lp = filt('lowpass', 3000, 1.6);
    if (kind === 'brass') { // синтезаторная медь: фильтр раскрывается за атаку
      lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(3600 * bright, t + 0.045);
      lp.frequency.setTargetAtTime(1500 * bright, t + 0.05, 0.25);
    } else {
      lp.frequency.setValueAtTime(kind === 'chip' ? 8000 : 4200 * bright, t);
      lp.frequency.setTargetAtTime(kind === 'chip' ? 8000 : kind === 'organ' ? 2200 : 700, t + 0.01, 0.09);
    }
    lp.connect(g);
    for (const m of midis) {
      const f = mtof(m);
      if (kind === 'chip') osc('pulse', f, t, end).connect(lp);
      else if (kind === 'organ') [1, 2, 3].forEach((h, i) => osc('sine', f * h, t, end).connect(gain([1, 0.6, 0.3][i], lp)));
      else for (const d of [-6, 6]) osc('sawtooth', f, t, end, d).connect(lp);
    }
    const lv = (kind === 'chip' ? 0.09 : kind === 'organ' ? 0.07 : kind === 'brass' ? 0.075 : 0.085) * vel * per;
    hold(g.gain, t, kind === 'brass' ? 0.02 : 0.004, lv, dur, kind === 'brass' ? 0.14 : 0.08);
  };

  // ---------- Плаки (арпеджио) ----------
  function pluckVoice(t, midi, dur, vel, kind, pan, lead) {
    // нота живёт, пока слышна огибающая: арпеджио играет шестнадцатыми, и лишние полсекунды на каждую ноту
    // заметно добавляют звуковому потоку работы
    const k = lead ? 2.6 : 1;
    const life = kind === 'square' ? dur * 0.8 + 0.12 : kind === 'chip' ? dur * 0.85 + 0.05
      : kind === 'bell' ? 0.9 : kind === 'marimba' ? 0.36 : kind === 'glass' ? 0.7 : Math.max(0.3, Math.min(dur + 0.15, 0.6));
    const f = mtof(midi), end = t + life + 0.02;
    const g = vout(busSynth, pan, lead ? 0.24 : 0.18, 0.26);
    switch (kind) {
      case 'square': { const lp = filt('lowpass', 4500 * bright, 1); osc('square', f, t, end).connect(lp); lp.connect(g); hold(g.gain, t, 0.002, 0.07 * k * vel, dur * 0.8, 0.03); break; }
      case 'chip': { osc('pulse', f, t, end).connect(g); hold(g.gain, t, 0.001, 0.1 * k * vel, dur * 0.85, 0.01); break; }
      case 'bell': { // FM-колокольчик: негармоничный призвук быстро гаснет, остаётся чистый тон
        const car = osc('sine', f, t, end), mod = osc('sine', f * 3.5, t, end), mg = keep(ctx.createGain());
        mg.gain.setValueAtTime(f * 2.2 * bright, t); mg.gain.setTargetAtTime(f * 0.12, t, 0.1);
        mod.connect(mg); mg.connect(car.frequency); car.connect(g); perc(g.gain, t, 0.002, 0.1 * k * vel, 0.85);
        break;
      }
      case 'marimba': {
        osc('sine', f, t, end).connect(g);
        const g2 = gain(0.3, g); const o2 = osc('sine', f * 4, t, end); o2.connect(g2);
        g2.gain.setValueAtTime(0.3, t); g2.gain.setTargetAtTime(0, t, 0.03);
        perc(g.gain, t, 0.002, 0.15 * k * vel, 0.35);
        break;
      }
      case 'glass': { osc('sine', f, t, end).connect(g); osc('sine', f * 2.01, t, end).connect(gain(0.4, g)); osc('sine', f * 3, t, end).connect(gain(0.12, g)); perc(g.gain, t, 0.002, 0.085 * k * vel, 0.68); break; }
      default: { // pluck: пила, фильтр щёлкает и закрывается
        const lp = filt('lowpass', f * 8, 2.2);
        lp.frequency.setValueAtTime(Math.min(f * 10 * bright, 13000), t); lp.frequency.setTargetAtTime(f * 1.6, t, 0.07);
        osc('sawtooth', f, t, end, -5).connect(lp); osc('sawtooth', f, t, end, 5).connect(lp);
        lp.connect(g); perc(g.gain, t, 0.002, 0.12 * k * vel, life - 0.02);
      }
    }
  }
  S.pluck = (t, midi, dur, vel, kind, pan) => {
    if (kind === 'piano' || kind === 'epiano') { keys(t, midi, Math.max(0.15, dur), vel * 0.38, kind, pan || 0); return; }
    if (STRUCK[kind] && has(kind)) { struck(t, midi, dur, vel, kind, pan || 0); return; }
    if (kind === 'vibes') kind = 'bell'; else if (kind === 'kalimba') kind = 'marimba'; // пока записи грузятся
    pluckVoice(t, midi, dur, vel, kind, pan, false);
  };

  // ---------- Лид ----------
  const LEAD_LV = { supersaw: 0.165, saw: 0.16, brass: 0.16, square: 0.095, sine: 0.14, chip: 0.19, fm: 0.2 };
  const PLUCKY = { bell: 1, pluck: 1, glass: 1 };
  S.lead = (t, midi, dur, vel, kind, o) => {
    o = o || {};
    if (kind === 'piano' || kind === 'epiano') { keys(t, midi, dur, vel * 1.3, kind, o.pan || 0); return; }
    if (STRUCK[kind] && has(kind)) { struck(t, midi, dur, vel, kind, o.pan || 0, true); return; }
    // саксофон записан без вибрато — добавляем своё на долгих нотах
    if (kind === 'sax' && has('sax')) {
      played('sax', t, midi, dur, 0.28 * vel, o.pan || 0, 0.22, 0.32, 0.12, { glide: o.glide, vib: o.vib != null ? o.vib : 7 });
      return;
    }
    if (kind === 'sax') kind = 'saw'; else if (kind === 'vibes') kind = 'sine'; else if (STRUCK[kind]) kind = 'bell'; // пока грузятся
    if (PLUCKY[kind]) { pluckVoice(t, midi, dur, vel, kind, o.pan || 0, true); return; }
    const f = mtof(midi), end = t + dur + 0.35;
    const g = vout(busSynth, o.pan || 0, 0.26, 0.3);
    const lp = filt('lowpass', 6000, 1.1); lp.connect(g);
    const v1 = Math.min(1, vel);
    const oscs = [];
    let att = 0.008;
    switch (kind) {
      case 'supersaw':
        for (const [detune, pan] of [[-10, -0.6], [0, 0], [10, 0.6]]) {
          const x = osc('sawtooth', f, t, end, detune), p = panner(pan);
          x.connect(p); p.connect(lp); x._routed = true;
          oscs.push([x, 1]);
        }
        lp.frequency.setValueAtTime((2600 + 4200 * v1) * bright, t);
        lp.frequency.setTargetAtTime((2000 + v1 * 1600) * bright, t + 0.03, 0.2);
        break;
      case 'brass': // фильтр раскрывается за атаку — «медный» лид
        oscs.push([osc('sawtooth', f, t, end, -6), 1], [osc('sawtooth', f, t, end, 6), 1]);
        lp.frequency.setValueAtTime(600, t); lp.frequency.linearRampToValueAtTime((2800 + 2600 * v1) * bright, t + 0.05);
        lp.frequency.setTargetAtTime(2200 * bright, t + 0.06, 0.3);
        att = 0.02;
        break;
      case 'saw': oscs.push([osc('sawtooth', f, t, end, -6), 1], [osc('sawtooth', f, t, end, 6), 1]);
        lp.frequency.setValueAtTime((3600 + 2400 * v1) * bright, t); lp.frequency.setTargetAtTime(2600 * bright, t, 0.2); break;
      case 'square': oscs.push([osc('pulse', f, t, end), 1], [osc('square', f / 2, t, end, 4), 0.5]); lp.frequency.value = 3800 * bright; break;
      case 'chip': oscs.push([osc(midi > 76 ? 'pulse12' : 'pulse', f, t, end), 1]); lp.frequency.value = 10000; break;
      case 'fm': {
        const car = osc('sine', f, t, end), mod = osc('sine', f * 2, t, end), mg = keep(ctx.createGain());
        mg.gain.setValueAtTime(f * 1.8 * bright, t); mg.gain.setTargetAtTime(f * 0.45, t, 0.2);
        mod.connect(mg); mg.connect(car.frequency);
        oscs.push([car, 1], [mod, 2]);
        break;
      }
      default: // sine: чистый свист с лёгким обертоном
        oscs.push([osc('sine', f, t, end), 1], [osc('triangle', f, t, end, 4), 1]);
        att = 0.02;
    }
    for (const [x, k] of oscs) {
      if (o.glide) glide(x, S.mtof(o.glide) * k, f * k, t, 0.06);
      if (!x._routed && (kind !== 'fm' || x === oscs[0][0])) x.connect(lp); // модулятор FM в фильтр не идёт
    }
    vibrato(oscs.map(x => x[0].detune), t, dur, o.vib != null ? o.vib : kind === 'chip' ? 12 : 7);
    hold(g.gain, t, att, (LEAD_LV[kind] || 0.08) * vel, dur, 0.1);
  };

  for (const k of ['kick', 'snare', 'hat', 'tom', 'crash', 'shaker', 'perc', 'riser', 'impact', 'downlift', 'swell',
    'bass', 'pad', 'stab', 'pluck', 'lead']) S[k] = voiced(S[k]);

  AK.MSynth = S;
})(window.AK);
