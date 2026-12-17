'use strict';
// Original percussion samples, made once per AudioContext. No downloads or sample licences.
// Two takes at two dynamic levels keep repeated hits alive without rebuilding a synth graph.
// Банк считается при первом клике, на главном потоке. У каждого инструмента свой цикл: общий цикл
// с ветками по инструментам JIT переоптимизировал при каждой смене инструмента, и первый расчёт шёл
// в разы дольше. Спады и синусы постоянной частоты идут рекуррентно — умножением на шаг.
(function (AK) {
  const TAU = Math.PI * 2;
  const lengths = { punch: 0.55, soft: 0.48, hard: 0.62, tight: 0.4, snare: 0.3, gated: 0.36, clap: 0.32, rim: 0.12, closed: 0.09, open: 0.48, shaker: 0.12 };
  const METAL = [1, 1.342, 1.753, 2.137, 2.731, 3.196];

  // Общее для всех: шум, его полосы, атака и срез хвоста, мягкое ограничение
  function noiseBands(rate) {
    return { kLow: 1 - Math.exp(-TAU * 1800 / rate), kLow2: 1 - Math.exp(-TAU * 7000 / rate) };
  }
  const env = (t, dur) => Math.min(1, t / 0.0015) * Math.min(1, (dur - t) / 0.012);
  const step = (tau, rate) => Math.exp(-1 / (tau * rate)); // exp(-t/tau) за один отсчёт

  function kick(o) {
    // kind: soft — мягкая, hard — долгая и плотная (техно), tight — короткая и звонкая (drum'n'bass)
    const { data, rng, rate, dur, bright, tune, kind } = o, { kLow2 } = noiseBands(rate);
    const K = { soft: [0.022, 0.105, 1.2, 0.79, 46, 115, 1], hard: [0.03, 0.17, 2.6, 0.92, 43, 125, 0.8], tight: [0.016, 0.085, 2, 0.9, 52, 150, 1.5] }[kind]
      || [0.022, 0.125, 1.8, 0.9, 46, 115, 1];
    const dF = step(K[0], rate), dB = step(K[1], rate), dC = step(0.009, rate);
    const drive = K[2], level = K[3], f0 = K[4], fd = K[5], ck = K[6];
    let low2 = 0, phase = 0, eF = 1, eB = 1, eC = 1;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, n = rng() * 2 - 1;
      low2 += (n - low2) * kLow2;
      phase += TAU * (f0 + fd * eF) * tune / rate;
      const body = Math.sin(phase) * eB;
      const click = (0.18 * (n - low2) + 0.12 * Math.sin(phase * 3)) * eC * bright * ck;
      data[i] = Math.tanh(Math.tanh((body + click) * drive) * level) * env(t, dur);
      eF *= dF; eB *= dB; eC *= dC;
    }
  }

  function snare(o) {
    const { data, rng, rate, dur, bright, tune, layer } = o, { kLow, kLow2 } = noiseBands(rate);
    const dB = step(0.032, rate), dW = step(layer ? 0.066 : 0.047, rate);
    const c1 = Math.cos(TAU * 185 * tune / rate), s1 = Math.sin(TAU * 185 * tune / rate);
    const c2 = Math.cos(TAU * 331 / rate), s2 = Math.sin(TAU * 331 / rate);
    let low = 0, low2 = 0, eB = 1, eW = 1, x1 = 1, y1 = 0, x2 = 1, y2 = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, n = rng() * 2 - 1;
      low += (n - low) * kLow; low2 += (n - low2) * kLow2;
      const body = (y1 + 0.4 * y2) * eB;
      const wire = ((low2 - low) * 1.6 + (n - low2) * 0.28 * bright) * eW;
      data[i] = Math.tanh(body * 0.38 + wire * 0.85) * env(t, dur);
      eB *= dB; eW *= dW;
      let x = x1; x1 = x * c1 - y1 * s1; y1 = y1 * c1 + x * s1;
      x = x2; x2 = x * c2 - y2 * s2; y2 = y2 * c2 + x * s2;
    }
  }

  // Большой малый восьмидесятых: долгий шумовой хвост, обрезанный гейтом
  function gated(o) {
    const { data, rng, rate, dur, bright, tune } = o, { kLow, kLow2 } = noiseBands(rate);
    const dB = step(0.05, rate), dW = step(0.2, rate), dG = step(0.014, rate), gate = Math.floor(0.17 * rate);
    const c1 = Math.cos(TAU * 172 * tune / rate), s1 = Math.sin(TAU * 172 * tune / rate);
    let low = 0, low2 = 0, eB = 1, eW = 1, eG = 1, x1 = 1, y1 = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, n = rng() * 2 - 1;
      low += (n - low) * kLow; low2 += (n - low2) * kLow2;
      const wire = ((low2 - low) * 1.5 + (n - low2) * 0.4 * bright + low * 0.5) * eW * eG;
      data[i] = Math.tanh(y1 * eB * 0.55 + wire * 0.8) * env(t, dur);
      eB *= dB; eW *= dW;
      if (i > gate) eG *= dG;
      const x = x1; x1 = x * c1 - y1 * s1; y1 = y1 * c1 + x * s1;
    }
  }

  function clap(o) {
    const { data, rng, rate, dur, bright } = o, { kLow, kLow2 } = noiseBands(rate);
    // четыре хлопка: три коротких и последний с хвостом
    const on = [0, 0.009, 0.021, 0.034].map(x => Math.ceil(x * rate - 1e-9));
    const d = [0.006, 0.006, 0.006, 0.055].map(tau => step(tau, rate));
    let low = 0, low2 = 0, e0 = 1, e1 = 1, e2 = 1, e3 = 1;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, n = rng() * 2 - 1;
      low += (n - low) * kLow; low2 += (n - low2) * kLow2;
      let g = e0; e0 *= d[0];
      if (i >= on[1]) { g += e1; e1 *= d[1]; }
      if (i >= on[2]) { g += e2; e2 *= d[2]; }
      if (i >= on[3]) { g += e3; e3 *= d[3]; }
      data[i] = Math.tanh(((low2 - low) + (n - low2) * 0.12 * bright) * g * 0.95) * env(t, dur);
    }
  }

  function rim(o) {
    const { data, rng, rate, dur, tune } = o, { kLow, kLow2 } = noiseBands(rate);
    const dT = step(0.014, rate), dN = step(0.006, rate);
    const c1 = Math.cos(TAU * 840 * tune / rate), s1 = Math.sin(TAU * 840 * tune / rate);
    const c2 = Math.cos(TAU * 1720 / rate), s2 = Math.sin(TAU * 1720 / rate);
    let low = 0, low2 = 0, eT = 1, eN = 1, x1 = 1, y1 = 0, x2 = 1, y2 = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, n = rng() * 2 - 1;
      low += (n - low) * kLow; low2 += (n - low2) * kLow2;
      data[i] = Math.tanh((y1 * 0.45 + y2 * 0.3) * eT + (low2 - low) * eN * 0.3) * env(t, dur);
      eT *= dT; eN *= dN;
      let x = x1; x1 = x * c1 - y1 * s1; y1 = y1 * c1 + x * s1;
      x = x2; x2 = x * c2 - y2 * s2; y2 = y2 * c2 + x * s2;
    }
  }

  function shaker(o) {
    const { data, rng, rate, dur } = o, { kLow, kLow2 } = noiseBands(rate);
    const dE = step(0.025, rate);
    let low = 0, low2 = 0, e = 1;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, n = rng() * 2 - 1;
      low += (n - low) * kLow; low2 += (n - low2) * kLow2;
      const v = ((n - low2) + (low2 - low) * 0.35) * Math.sin(Math.PI * Math.min(1, t / dur)) * e * 1.5;
      data[i] = Math.tanh(v) * env(t, dur);
      e *= dE;
    }
  }

  // Inharmonic metallic partials plus an airy noise tail.
  function hat(o) {
    const { data, rng, rate, dur, bright, tune, open } = o, { kLow, kLow2 } = noiseBands(rate);
    const dE = step(open ? 0.105 : 0.018, rate), K = METAL.length * 2;
    const c = new Float64Array(K), s = new Float64Array(K), x = new Float64Array(K).fill(1), y = new Float64Array(K);
    METAL.forEach((m, k) => {
      for (const [j, f] of [[2 * k, m * 410 * tune], [2 * k + 1, m * 410 * tune * 2.71]]) {
        c[j] = Math.cos(TAU * f / rate); s[j] = Math.sin(TAU * f / rate);
      }
    });
    let low = 0, low2 = 0, e = 1;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, n = rng() * 2 - 1;
      low += (n - low) * kLow; low2 += (n - low2) * kLow2;
      let ring = 0;
      for (let k = 0; k < K; k += 2) ring += y[k] * y[k + 1];
      data[i] = Math.tanh((ring * 0.045 * bright + (n - low2) * 0.5 + (low2 - low) * 0.12) * e) * env(t, dur);
      e *= dE;
      for (let k = 0; k < K; k++) { const a = x[k]; x[k] = a * c[k] - y[k] * s[k]; y[k] = y[k] * c[k] + a * s[k]; }
    }
  }

  const MAKE = {
    punch: o => kick(o), soft: o => kick(Object.assign(o, { kind: 'soft' })), hard: o => kick(Object.assign(o, { kind: 'hard' })),
    tight: o => kick(Object.assign(o, { kind: 'tight' })), snare, gated, clap, rim,
    closed: o => hat(o), open: o => hat(Object.assign(o, { open: true })), shaker,
  };

  // Щипок струны (Карплус — Стронг): шумовой импульс ходит по линии задержки длиной в период и с каждым
  // кругом теряет верха. pick — где защипнули (доля длины струны), t60 — сколько звенит, bright — яркость
  // щипка, lp — срез готового звука (глушёная струна — ниже).
  function pluck(data, rate, f, rng, o) {
    const P = rate / f, N = Math.floor(P - 0.6), d = P - 0.5 - N, a = (1 - d) / (1 + d);
    const rho = Math.pow(10, -3 / (f * o.t60)), k = 0.15 + 0.8 * o.bright;
    const line = new Float32Array(N + 1);
    // возбуждение: шум, сглаженный дважды, без постоянной составляющей, с провалом от места щипка
    const ex = new Float32Array(N);
    let l1 = 0, l2 = 0, mean = 0;
    for (let i = 0; i < N; i++) { l1 += (rng() * 2 - 1 - l1) * k; l2 += (l1 - l2) * k; ex[i] = l2; mean += l2; }
    mean /= N;
    const pk = Math.max(1, Math.round(o.pick * N));
    for (let i = N - 1; i >= 0; i--) ex[i] = ex[i] - mean - (i >= pk ? ex[i - pk] - mean : 0);
    let w = 0, prev = 0, apx = 0, apy = 0, peak = 0, out1 = 0, hp = 0, hpx = 0;
    const kOut = 1 - Math.exp(-TAU * o.lp / rate), kHp = Math.exp(-TAU * 60 / rate);
    for (let i = 0; i < data.length; i++) {
      const d0 = line[w];                       // звук круг назад
      const lp = 0.5 * (d0 + prev); prev = d0;  // потери верхов
      const ap = a * lp + apx - a * apy; apx = lp; apy = ap; // дробная часть периода
      const y = (i < N ? ex[i] : 0) + rho * ap;
      line[w] = y; w = w + 1 >= N ? 0 : w + 1;
      out1 += (y - out1) * kOut;
      hp = kHp * (hp + out1 - hpx); hpx = out1;
      data[i] = hp;
      if (Math.abs(hp) > peak) peak = Math.abs(hp);
    }
    const fade = Math.floor(rate * 0.03), g = 0.9 / (peak || 1);
    for (let i = 0; i < data.length; i++) data[i] *= g * Math.min(1, (data.length - i) / fade);
  }

  AK.MKit = {
    // Струнные: гитара (нейлон) и глушёная струна. Ноты через большую терцию, остальные — ускорением ближайшей
    strings(ctx) {
      const rate = ctx.sampleRate, out = {};
      const make = (name, lo, hi, opt) => {
        out[name] = [];
        for (let m = lo; m <= hi; m += 4) {
          const f = 440 * Math.pow(2, (m - 69) / 12), o = opt(f, m);
          const b = ctx.createBuffer(1, Math.ceil(rate * o.dur), rate);
          pluck(b.getChannelData(0), rate, f, AK.U.rng(AK.U.seedFrom(name, m)), o);
          out[name].push([m, { buf: b, off: 0 }]);
        }
      };
      make('guitar', 40, 88, f => { const t60 = Math.min(4, 3.2 * Math.sqrt(110 / f)); return { t60, dur: Math.min(2.6, t60 * 0.85), bright: 0.55, pick: 0.19, lp: 5200 }; });
      make('muted', 36, 80, f => ({ t60: Math.max(0.12, 0.3 * Math.sqrt(110 / f)), dur: 0.42, bright: 0.5, pick: 0.12, lp: 2600 }));
      return out;
    },
    create(ctx) {
      const rate = ctx.sampleRate, bank = {};
      for (const name of Object.keys(lengths)) {
        bank[name] = [];
        for (let layer = 0; layer < 2; layer++) for (let take = 0; take < 2; take++) {
          const dur = lengths[name], b = ctx.createBuffer(1, Math.ceil(rate * dur), rate);
          MAKE[name]({
            data: b.getChannelData(0), rng: AK.U.rng(AK.U.seedFrom(name, layer * 2 + take)), rate, dur, layer,
            bright: layer ? 1 : 0.58, tune: 1 + (take - 0.5) * 0.018, kind: '', open: false,
          });
          bank[name].push(b);
        }
      }
      const counters = {};
      return {
        get(name, velocity) {
          const takes = bank[name];
          if (!takes) return null;
          const take = (counters[name] = (counters[name] || 0) + 1) % 2;
          return takes[(velocity >= 0.65 ? 2 : 0) + take];
        },
      };
    },
  };
})(window.AK);
