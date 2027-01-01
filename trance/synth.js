// Из генератора «Композитор транса: от ночи до рассвета» (автор — тот же, что у игры). Перенесено как есть: правки — в генераторе.
// Инструменты. Чистый расчёт без Web Audio: функция целиком уезжает в отдельный поток и отдаёт готовые куски по такту.
// Поэтому на ноту может приходиться хоть полсотни голосов, а звуковой поток телефона только проигрывает результат.
function SYN(sr) {
  const TAU = 2 * Math.PI, hz = m => 440 * 2 ** ((m - 69) / 12), cl = (x, a, b) => x < a ? a : x > b ? b : x, len = s => Math.max(1, Math.round(s * sr)), A = n => new Float32Array(n), two = n => [A(n), A(n)], cent = c => 2 ** (c / 1200);
  const rnd = seed => { let a = (seed * 2654435761) >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const peak = (...c) => { let m = 0; for (const x of c) for (let i = 0; i < x.length; i++) { const v = x[i] < 0 ? -x[i] : x[i]; if (v > m) m = v; } return m; }, norm = (c, to = 1) => { const g = to / (peak(...c) || 1); for (const x of c) for (let i = 0; i < x.length; i++) x[i] *= g; return c; }, mul = (x, g) => { for (let i = 0; i < x.length; i++) x[i] *= g; return x; };
  const noise = (n, r) => { const x = A(n); for (let i = 0; i < n; i++) x[i] = r() * 2 - 1; return x; };
  // фильтр переменных состояния: не разваливается при быстрых движениях среза. cut: число или функция времени
  function svf(x, type, cut, q = .707, n0 = 0, n1 = x.length) { let a = 0, b = 0, g = 0, a1 = 0, a2 = 0, a3 = 0; const k = 1 / q, fn = typeof cut === 'function', set = f => { g = Math.tan(Math.PI * Math.min(f, sr * .46) / sr); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }; if (!fn) set(cut); const t = type === 'lp' ? 0 : type === 'bp' ? 1 : 2; for (let i = n0; i < n1; i++) { if (fn && !(i & 31)) set(cut(i / sr)); const v0 = x[i], v3 = v0 - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; x[i] = t === 0 ? v2 : t === 1 ? v1 * k : v0 - k * v1 - v2; } return x; }
  const sat = (x, d) => { const g = 1 / Math.tanh(d); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * d) * g; return x; };
  // несколько игроков или генераторов на одну ноту: пила без ступенек на частотах, у каждого своя расстройка, вибрато, место в стерео. fr: общая кривая высоты
  function ens(L, R, i0, n, f, o) {
    const { v = 7, c = 12, w = .9, g = 1, vib = 0, rate = 5.4, drift = 0, fr = null, r, shape = 0 } = o, gg = g / Math.sqrt(v);
    for (let k = 0; k < v; k++) {
      const d = v > 1 ? k / (v - 1) * 2 - 1 : 0, det = Math.sign(d) * Math.abs(d) ** 1.25 * c + (r() - .5) * c * .12, pn = v > 1 ? (k & 1 ? 1 : -1) * (.35 + .65 * Math.abs(d)) * w : 0, gl = gg * Math.sqrt((1 - pn) / 2) * (1 - .22 * Math.abs(d)) * 1.2, gr = gg * Math.sqrt((1 + pn) / 2) * (1 - .22 * Math.abs(d)) * 1.2;
      let p = r(), vp = r() * TAU, dp = r() * TAU; const vr = TAU * rate * (.88 + .24 * r()) * 32 / sr, dr = TAU * (.13 + .2 * r()) * 32 / sr, vd = vib * (.7 + .6 * r()), base = f * cent(det) / sr; let dt = base;
      for (let i = 0; i < n; i++) {
        if (!(i & 31)) { dt = base; if (vd || drift) { vp += vr; dp += dr; const on = vd ? Math.min(1, Math.max(0, i / sr - .18) / .5) : 0; dt *= 1 + (vd * on * Math.sin(vp) + drift * Math.sin(dp)) * .000577623; } if (fr) dt *= fr[i >> 5]; }
        p += dt; if (p >= 1) p -= 1; let y;
        if (shape === 1) y = p < .25 ? 4 * p : p < .75 ? 2 - 4 * p : 4 * p - 4; else { y = 2 * p - 1; if (p < dt) { const x = p / dt; y -= x + x - x * x - 1; } else if (p > 1 - dt) { const x = (p - 1) / dt; y -= x * x + x + x + 1; } }
        L[i0 + i] += y * gl; R[i0 + i] += y * gr;
      }
    }
  }
  const sine = (x, i0, n, f, g, ph = 0) => { const d = TAU * f / sr; for (let i = 0; i < n; i++) x[i0 + i] += g * Math.sin(ph + d * i); };
  const fade = (x, a = 0, b = .004) => { const n = x.length, p = Math.round(a * sr), q = Math.round(b * sr); for (let i = 0; i < p; i++) x[i] *= i / p; for (let i = 0; i < q; i++) x[n - 1 - i] *= i / q; return x; };
  // хорус: две медленно плывущие задержки на канал
  function chorus(c, dep = .0024, mix = .5, rt = .31) { c.forEach((x, k) => { const y = x.slice(), n = x.length; let p = k * 1.7; const dp = TAU * rt / sr; for (let i = 0; i < n; i++) { p += dp; let s = 0; for (let j = 0; j < 2; j++) { const d = (.0085 + .004 * j + dep * Math.sin(p * (1 + .37 * j) + j * 2.1)) * sr, q = i - d; if (q > 0) { const a = q | 0, f = q - a; s += y[a] + (y[a + 1 < n ? a + 1 : a] - y[a]) * f; } } x[i] = y[i] * (1 - mix * .5) + s * mix * .5; } }); return c; }

  const INST = {
    // --- лид: одна певучая линия со скольжением, вибрато на долгих нотах и живой атакой
    lead(c) {
      const N = len(c.n * c.st + .7), out = two(N), r = rnd(c.seed || 11), tn = c.tn ?? .5; // tn: характер тембра этого трека, от мягкого к резкому
      const line = (ns, g, main) => {
        if (!ns.length) return; const L = A(N), R = A(N), nb = (N >> 5) + 1, fr = A(nb), am = A(N), cu = A(nb), f0 = hz(72); let cur = c.from && main ? c.from : ns[0].m, a = 0, k = -1, t0 = -9;
        const at = ns.map(x => len(x.s * c.st) - (x.s ? 0 : 0)), off = ns.map(x => len((x.s + x.d) * c.st)), sw = ns[0].sw;
        for (let i = 0; i < N; i++) {
          while (k + 1 < ns.length && i >= at[k + 1]) { k++; t0 = i; }
          const x = ns[Math.max(k, 0)], t = (i - t0) / sr, on = k >= 0 && i < off[k], v = x.v;
          let to, tau; if (!on) { to = 0; tau = .055; } else if (t < .003 && a > .3) { to = v * .35; tau = .0012; } else if (t < .022) { to = v * 1.06; tau = sw ? .05 : .0028; } else { to = v * .80; tau = .13; }
          a += (to - a) * (1 - Math.exp(-1 / (tau * sr))); am[i] = a;
          if (!(i & 31)) { const b = i >> 5; cur += (x.m - cur) * (1 - Math.exp(-32 / ((k > 0 && at[k] - off[k - 1] < c.st * sr * .6 ? .014 : .003) * sr))); const vd = Math.min(1, Math.max(0, t - .20) / .30) * (x.d > 2.4 ? 11 : 0); fr[b] = hz(cur + vd * Math.sin(TAU * 5.5 * t) / 100) / f0; cu[b] = (main ? 2700 + 1800 * tn : 3000) + 5200 * v + 6400 * Math.exp(-Math.max(0, t) / .07) * v + (x.hi ? 2200 : 0); }
        }
        const hi = ns.some(x => x.hi), o = { r, fr };
        ens(L, R, 0, N, f0, { ...o, v: 9, c: 12 + 10 * tn, w: .95, g: 1, drift: 2 }); if (main && tn > .6) { let p = 0; for (let i = 0; i < N; i++) { p += f0 * fr[i >> 5] / sr; if (p >= 1) p -= 1; const y = (p < .5 ? 1 : -1) * .5 * (tn - .5); L[i] += y; R[i] += y; } } ens(L, R, 0, N, f0 / 2, { ...o, v: 5, c: 10, w: .5, g: main ? .46 : .30 }); if (main) ens(L, R, 0, N, f0 * 2, { ...o, v: hi ? 7 : 5, c: 15, w: 1, g: hi ? .46 : .22 }); if (main) ens(L, R, 0, N, f0, { ...o, v: 1, c: 0, w: 0, g: .30, shape: 1 });
        const cf = t => cu[Math.min(nb - 1, t * sr >> 5)]; for (const [x, y] of [[L, out[0]], [R, out[1]]]) { for (let i = 0; i < N; i++) x[i] *= am[i]; svf(x, 'lp', cf, .9); sat(x, 1.15); for (let i = 0; i < N; i++) y[i] += x[i] * g; }
        if (main && !sw) for (let j = 0; j < ns.length; j++) { const p = at[j], m = len(.012); for (let i = 0; i < m && p + i < N; i++) { const e = ns[j].v * .10 * Math.exp(-i / sr / .0028); out[0][p + i] += (r() * 2 - 1) * e; out[1][p + i] += (r() * 2 - 1) * e; } } // короткий шорох в атаке
      };
      line(c.notes.filter(x => !x.h), .30, true); line(c.notes.filter(x => x.h), .30, false); return out;
    },
    // --- пэд: широкий тёплый аккорд, внутри всё время медленно движется
    pad(c) {
      const x = c.notes[0], d = x.d * c.st, N = len(d + 2.2), o = two(N), r = rnd(23 + x.ns[0]), at = Math.min(.55, d / 3);
      x.ns.forEach((m, i) => ens(o[0], o[1], 0, N, hz(m), { v: 5, c: 13, w: .95, g: (i ? .20 : .24) * (m > 72 ? .55 : 1), drift: 5, r })); chorus(o, .0026, .55, .27);
      o.forEach((y, k) => { svf(y, 'lp', t => 1500 + 700 * Math.sin(TAU * .11 * t + k * 1.5 + 1) + 500 * Math.min(1, t / 2), .8); svf(y, 'lp', 5200, .7); });
      const air = [noise(N, r), noise(N, r)]; air.forEach((y, k) => { svf(y, 'bp', t => 4200 + 1300 * Math.sin(TAU * .09 * t + k * 2), 1.1); for (let i = 0; i < N; i++) o[k][i] += y[i] * .012; });
      return env(o, at, d, .75, x.v);
    },
    // --- струнные: по шесть игроков на голос, у каждого своё вибрато, смычок шуршит, внутри ноты нарастание
    str(c) {
      const x = c.notes[0], d = x.d * c.st, N = len(d + 1.2), o = two(N), r = rnd(37 + x.ns[0]);
      x.ns.forEach((m, i) => ens(o[0], o[1], 0, N, hz(m), { v: 7, c: 9, w: .9, g: .30 * (i || x.ns.length < 2 ? 1 : .8), vib: 13, rate: 5.5, drift: 6, r }));
      o.forEach((y, k) => { const b = y.slice(), h = y.slice(), n = noise(N, r); svf(b, 'bp', 480, 1.2); svf(h, 'bp', 2700, 1.3); svf(n, 'bp', 3300, .9); svf(y, 'lp', t => 2300 + 1700 * Math.min(1, t / Math.max(.4, d * .7)), .75); for (let i = 0; i < N; i++) { y[i] = y[i] * .85 + b[i] * .55 + h[i] * .30 + n[i] * .010; } svf(y, 'hp', 170, .7); svf(y, 'lp', 7200, .7); });
      const O = env(o, Math.min(.30, d * .3), d, .42, x.v); O.forEach(y => { for (let i = 0; i < N; i++) y[i] *= .74 + .26 * Math.sin(Math.min(1, i / sr / d) * Math.PI * .62); }); return O;
    },
    // --- хор: голосовые связки (пила с вибрато у каждого певца) через резонансы рта на гласной «а», которая медленно раскрывается из «о»
    choir(c) {
      const x = c.notes[0], d = x.d * c.st, N = len(d + 1.8), o = two(N), r = rnd(53 + x.ns[0]);
      x.ns.forEach(m => { const s = two(N); ens(s[0], s[1], 0, N, hz(m), { v: 6, c: 15, w: .9, g: 1, vib: 24, rate: 5.2, drift: 9, r }); const hi = m > 67, F = hi ? [[800, 7, 1], [1180, 8, .62], [2850, 11, .30], [3800, 12, .16]] : [[660, 7, 1], [1080, 8, .60], [2650, 11, .30], [3100, 12, .18]];
        s.forEach((y, k) => { let q = 0, z = 0; for (let i = 0; i < N; i++) { q += .16 * (y[i] + (r() * 2 - 1) * .10 - q); z += .35 * (q - z); y[i] = z; } for (const [f, Q, g] of F) { const b = y.slice(); svf(b, 'bp', t => f * (.80 + .20 * Math.min(1, t / 1.1)) * (1 + .012 * Math.sin(t * 2.1 + k)), Q); const t = o[k], G = g * .62; for (let i = 0; i < N; i++) t[i] += b[i] * G; } for (let i = 0; i < N; i++) o[k][i] += y[i] * .06; }); });
      return env(o, Math.min(.65, d / 3), d, .60, x.v);
    },
    // --- рояль: у каждой струны ряд призвуков, чуть выше точных кратных, верхние гаснут быстрее; молоточек стучит, хоры струн слегка бьются
    piano(c) {
      const end = Math.max(...c.notes.map(x => x.s + x.d)), N = len(end * c.st + .7), o = two(N);
      for (const x of c.notes) { const s = string(x.m), i0 = len(x.s * c.st + (x.lh ? .004 : 0)), hold = x.d * c.st, n = Math.min(s[0].length, N - i0, len(hold + .5)), v = x.v ** 1.25, h = hold * sr, dk = 1 / (.13 * sr), br = .35 + .65 * x.v; let a = 0, b = 0; for (let i = 0; i < n; i++) { const e = i < h ? v : v * Math.exp(-(i - h) * dk); a += br * (s[0][i] - a); b += br * (s[1][i] - b); o[0][i0 + i] += a * e; o[1][i0 + i] += b * e; } }
      o.forEach(y => fade(y)); return o;
    },
    // --- щипок: яркая атака, фильтр захлопывается за десятую секунды
    pluck(c) { return plucks(c, { osc: 5, c: 11, g: .42, top: m => Math.min(11000, hz(m) * 15), low: m => hz(m) * 1.8, ft: .075, tau: .17, sq: .22, q: 1.3, tail: .8 }); },
    arp(c) { const t = c.tn ?? .5; return plucks(c, { osc: 4, c: 6 + 7 * t, g: .46 - .16 * t, au: 1, ft: .06 + .06 * t, tau: .060 + .055 * t, sq: .06 + .30 * (1 - t), q: 1.2 + 1.1 * (1 - t), tail: .6, pp: .45 }); },
    // --- бас: чистый низ в центре, над ним рычащая середина, сверху широкая кромка
    bass(c) {
      const N = len(c.n * c.st + .12), sub = A(N), mid = two(N), top = two(N), r = rnd(5);
      for (const x of c.notes) { const f = hz(x.m), i0 = len(x.s * c.st), d = x.d * c.st, n = Math.min(N - i0, len(d + .05)), br = c.au[Math.min(c.au.length - 1, Math.floor(x.s))], v = x.v; if (n < 9) continue; const e = i => { const t = i / sr; return (t < .003 ? t / .003 : 1) * (t < d ? 1 : Math.exp(-(t - d) / .009)); };
        const w = TAU * f / sr; for (let i = 0; i < n; i++) sub[i0 + i] += e(i) * v * (Math.sin(w * i) + .16 * Math.sin(2 * w * i)) * .60;
        const a = two(n), b = two(n); ens(a[0], a[1], 0, n, f, { v: 3, c: 7, w: .35, g: .62, r }); { let p = .25; const dt = f / sr; for (let i = 0; i < n; i++) { p += dt; if (p >= 1) p -= 1; const s = p < .5 ? .20 : -.20; a[0][i] += s; a[1][i] += s; } } ens(b[0], b[1], 0, n, f * 2, { v: 5, c: 16, w: 1, g: .34, r });
        for (let k = 0; k < 2; k++) { svf(a[k], 'lp', t => 210 + (500 + 3300 * br) * v * Math.exp(-t / (.045 + .05 * br)), 1.5); sat(a[k], 1.9); svf(a[k], 'hp', 105, .7); svf(b[k], 'lp', t => 700 + 5200 * br * Math.exp(-t / .06), 1); svf(b[k], 'hp', 420, .7); for (let i = 0; i < n; i++) { const q = e(i); mid[k][i0 + i] += a[k][i] * q * .46; top[k][i0 + i] += b[k][i] * q * v * .34; } } }
      for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) mid[k][i] += sub[i] + top[k][i]; return mid;
    },
    // --- эйсид: одна линия через нелинейный четырёхступенчатый фильтр с почти самовозбуждением, как в TB-303
    acid(c) {
      const N = len(c.n * c.st + .15), y = A(N), sq = c.sq; let p = 0, k = -1, t0 = 0, cur = hz(c.notes[0]?.m ?? 45), am = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, ac = 0, dc = 0; const ns = c.notes, at = ns.map(x => len(x.s * c.st)), off = ns.map(x => len((x.s + x.d) * c.st)), O2 = 1 / (sr * 2); let sl = false;
      for (let i = 0; i < N; i++) {
        while (k + 1 < ns.length && i >= at[k + 1]) { sl = k >= 0 && ns[k].to; k++; if (!sl) t0 = i; if (!sl) cur = hz(ns[k].m); } const x = ns[Math.max(0, k)]; if (!x) break; const t = (i - t0) / sr, on = k >= 0 && i < off[k];
        cur += (hz(x.m) - cur) * (1 - Math.exp(-1 / (.022 * sr))); am += ((on ? 1 : 0) - am) * (1 - Math.exp(-1 / ((on ? .0015 : .008) * sr))); ac += ((x.ac && on ? 1 : 0) - ac) * (1 - Math.exp(-1 / (.012 * sr)));
        const st = i / sr / c.st, a0 = c.au[Math.min(c.au.length - 1, st | 0)], a1 = c.au[Math.min(c.au.length - 1, (st | 0) + 1)], au = a0 + (a1 - a0) * (st - (st | 0)), e = Math.exp(-t / (x.ac ? .075 : .15)), fc = Math.min(11000, 150 * 2 ** (au * 3.7 + e * (1.5 + 1.3 * ac + .5 * au))), g = 1 - Math.exp(-TAU * fc * O2), res = 3.15 + .50 * au + .22 * ac, dt = cur / sr;
        p += dt; if (p >= 1) p -= 1; let w; if (sq) { w = p < .48 ? 1 : -1; } else { w = 2 * p - 1; if (p < dt) { const q = p / dt; w -= q + q - q * q - 1; } else if (p > 1 - dt) { const q = (p - 1) / dt; w -= q * q + q + q + 1; } }
        for (let o = 0; o < 2; o++) { const u = Math.tanh(w * .9 - res * s4); s1 += g * (u - Math.tanh(s1)); s2 += g * (Math.tanh(s1) - Math.tanh(s2)); s3 += g * (Math.tanh(s2) - Math.tanh(s3)); s4 += g * (Math.tanh(s3) - Math.tanh(s4)); }
        const z = s4 * am * (.75 + .45 * ac) * x.v; dc += .002 * (z - dc); y[i] = Math.tanh((z - dc) * 3.6) * .62;
      } svf(y, 'hp', 95, .7); fade(y); const w = y.slice(); { const q = len(.011); for (let i = w.length - 1; i >= q; i--) w[i] = y[i] * .72 + y[i - q] * .28; } return [y, w];
    },
    // --- аккорды через гейт: супер-соу играет без остановки, громкость и фильтр нарубают его в ритм
    gate(c) {
      const N = len(c.n * c.st + .4), o = two(N), r = rnd(71), g = A(N), sg = []; for (const x of c.notes) { const l = sg.at(-1), k = x.ns.join(); if (l && l.k === k) l.b = x.s + x.d; else sg.push({ k, ns: x.ns, a: x.s, b: x.s + x.d }); }
      for (const s of sg) { const i0 = len(s.a * c.st), n = Math.min(N - i0, len((s.b - s.a) * c.st + .3)); for (const m of s.ns) ens(o[0], o[1], i0, n, hz(m), { v: 6, c: 15, w: 1, g: .24, r }); }
      const ev = c.notes.map(x => [len(x.s * c.st), len((x.s + x.d) * c.st), x.v]); let k = -1, a = 0; const cu = A((N >> 5) + 1); for (let i = 0; i < N; i++) { while (k + 1 < ev.length && i >= ev[k + 1][0]) k++; const on = k >= 0 && i < ev[k][1], t = on ? (i - ev[k][0]) / sr : 0; a += ((on ? ev[k][2] * (.72 + .28 * Math.exp(-t / .05)) : 0) - a) * (1 - Math.exp(-1 / ((on ? .0018 : .011) * sr))); g[i] = a; if (!(i & 31)) cu[i >> 5] = 1300 + 6200 * (on ? Math.exp(-t / .085) : .1); }
      o.forEach(y => { svf(y, 'lp', t => cu[Math.min(cu.length - 1, t * sr >> 5)], 1.1); for (let i = 0; i < N; i++) y[i] *= g[i]; }); return o;
    }
  };
  // --- ударные такта одним куском: каждый удар берёт одну из нескольких записей, шейкер и хэты чуть запаздывают, как у живого барабанщика
  INST.kit = c => { const N = len(c.n * c.st + c.tail), o = two(N); for (const x of c.notes) { const b = drum(x.k, x.i), i0 = len(x.s * c.st + (x.t || 0)), rt = x.r || 1, B = b.length > 1 ? b : [b[0], b[0]], n = Math.min(N - i0, Math.floor((b[0].length - 2) / rt)); for (let k = 0; k < 2; k++) { const s = B[k], y = o[k]; if (rt === 1) for (let i = 0; i < n; i++) y[i0 + i] += s[i] * x.v; else for (let i = 0, p = 0; i < n; i++, p += rt) { const j = p | 0; y[i0 + i] += (s[j] + (s[j + 1] - s[j]) * (p - j)) * x.v; } } } o.forEach(y => fade(y, 0, .01)); return o; };
  const kits = new Map(), drum = (k, i) => { const q = k + (i ?? ''); let b = kits.get(q); if (!b) kits.set(q, b = DRUM[k](...(i == null ? [] : [i]))); return b; };
  // общая огибающая для долгих нот
  function env(o, a, hold, tau, v) { const n = o[0].length; for (const y of o) for (let i = 0; i < n; i++) { const t = i / sr, e = (t < a ? Math.sin(t / a * Math.PI / 2) ** 2 : 1) * (t < hold ? 1 : Math.exp(-(t - hold) / tau)) * Math.min(1, (n - i) / (sr * .06)); y[i] *= e * v; } return o; }
  function plucks(c, q) {
    const N = len(c.n * c.st + q.tail), o = two(N), r = rnd(91);
    c.notes.forEach((x, j) => { const f = hz(x.m), i0 = len(x.s * c.st), n = Math.min(N - i0, len(q.tail + .1)), a = two(n), au = q.au ? c.au[Math.min(c.au.length - 1, x.s | 0)] : 0, top = q.au ? 220 * 2 ** (au * 5.6 + .5) : q.top(x.m), low = q.au ? Math.max(f * .9, top * .22) : q.low(x.m); ens(a[0], a[1], 0, n, f, { v: q.osc, c: q.c, w: .85, g: q.g, r }); { let p = r(); const dt = f / sr; for (let i = 0; i < n; i++) { p += dt; if (p >= 1) p -= 1; const s = (p < .5 ? 1 : -1) * q.sq; a[0][i] += s; a[1][i] += s; } }
      const pn = q.pp ? (j & 1 ? 1 : -1) * q.pp : 0, G = [Math.sqrt((1 - pn) / 2) * 1.41, Math.sqrt((1 + pn) / 2) * 1.41], hold = Math.min(.06, x.d * c.st * .3); for (let k = 0; k < 2; k++) { svf(a[k], 'lp', t => low + (top - low) * Math.exp(-t / q.ft) * (.55 + .45 * x.v), q.q); svf(a[k], 'lp', t => 1.6 * low + (top - low) * Math.exp(-t / q.ft), .7); const y = o[k]; for (let i = 0; i < n; i++) { const t = i / sr; y[i0 + i] += a[k][i] * x.v * G[k] * (t < .002 ? t / .002 : t < hold ? 1 : Math.exp(-(t - hold) / q.tau)) * Math.min(1, (n - i) / 3000); } } }); return o;
  }
  const strs = new Map();
  function string(m) {
    let s = strs.get(m); if (s) return s; const r = rnd(m * 7 + 1), T1 = cl(10.5 * Math.exp(-(m - 48) * .036), 1.5, 12), N = len(Math.min(4.2, T1 * .9 + .6)), o = two(N), f = hz(m), B = 3.2e-4 * Math.exp((m - 60) * .052), K = Math.min(30, Math.floor(9500 / f)), hard = 2500 + 22 * (m - 40);
    for (let n = 1; n <= K; n++) { const fn = f * n * Math.sqrt(1 + B * n * n); if (fn > sr * .45) break; const a = Math.abs(Math.sin(Math.PI * n * .118)) / n ** .75 * Math.exp(-fn / hard) + (n === 1 ? .10 : 0), T = T1 / (1 + (fn / 1900) ** 1.15);
      for (const [g, tt, dt] of [[.74, T * .34, 1], [.34, T * 1.05, 1 + .00028 * (r() + .4)]]) { const w = TAU * fn * dt / sr, q = Math.exp(-6.908 / (tt * sr)), cr = q * Math.cos(w), ci = q * Math.sin(w), ph = r() * TAU, sp = (r() - .5) * 1.5, c1 = Math.cos(sp), s1 = Math.sin(sp), pl = 1 + (r() - .5) * .4 + (n < 4 ? .06 : 0), pr = 2 - pl; let x = a * g * Math.sin(ph) * .0 + a * g, y = 0; const L = o[0], R = o[1]; for (let i = 0; i < N; i++) { L[i] += y * pl; R[i] += (y * c1 + x * s1) * pr; const z = x * cr - y * ci; y = x * ci + y * cr; x = z; } } }
    const h = noise(len(.05), r), h2 = h.slice(); svf(h, 'bp', 1500 + 8 * m, .8); svf(h2, 'lp', 210, .9); const pk = peak(...o), z = len(.0022); for (const y of o) { for (let i = 0; i < N; i++) y[i] *= (i < z ? i / z : 1) * Math.min(1, (N - i) / 2000) / pk; for (let i = 0; i < h.length; i++) { const t = i / sr; y[i] += h[i] * .16 * Math.exp(-t / .006) + h2[i] * .9 * Math.exp(-t / .016); } } const e = rms(o, len(.5)); mul(o[0], .17 / e); mul(o[1], .17 / e); strs.set(m, o); return o;
  }
  const rms = (c, n) => { let s = 0; for (const x of c) for (let i = 0; i < Math.min(n, x.length); i++) s += x[i] * x[i]; return Math.sqrt(s / (c.length * Math.min(n, c[0].length))) || 1; };

  // ---------- ударные и эффекты
  // тарелка: десятки нестройных призвуков, каждый гаснет сам, и немного шума
  function metal(d, { n = 40, lo = 3200, hi = 14000, tau = .05, spread = .6, nz = .4, hp = 6000, a = .0006, seed = 1, bell = 0, choke = 0 }) { const r = rnd(seed), N = len(d), o = two(N); for (let k = 0; k < n; k++) { const f = lo * (hi / lo) ** ((k + r()) / n), tt = tau * (1 - spread * Math.log(f / lo) / Math.log(hi / lo)) * (.6 + .8 * r()), w = TAU * f / sr, q = Math.exp(-1 / (tt * sr)), cr = q * Math.cos(w), ci = q * Math.sin(w), sp = r() * 2.6, c1 = Math.cos(sp), s1 = Math.sin(sp), g = (.5 + r()) / Math.sqrt(n); let x = g * Math.cos(k * 2.4), y = g * Math.sin(k * 2.4); const L = o[0], R = o[1]; for (let i = 0; i < N; i++) { L[i] += y; R[i] += y * c1 + x * s1; const z = x * cr - y * ci; y = x * ci + y * cr; x = z; } }
    for (let j = 0; j < bell; j++) { const f = 2100 * [1, 1.483, 1.932, 2.546][j]; for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) o[k][i] += .14 * Math.sin(TAU * f * (1 + k * .0007) * i / sr) * Math.exp(-i / sr / (tau * 1.4)); }
    o.forEach(y => { const z = noise(N, r); for (let i = 0; i < N; i++) y[i] += z[i] * nz * Math.exp(-i / sr / (tau * .8)); svf(y, 'hp', hp, .8); svf(y, 'hp', hp * .8, .7); for (let i = 0; i < N; i++) { const t = i / sr; y[i] *= Math.min(1, t / a) * (choke && t > choke ? Math.exp(-(t - choke) / .012) : 1) * Math.min(1, (N - i) / 300); } }); return norm(o); }
  const DRUM = {
    // бочка настроена на тонику или квинту трека, чтобы хвост не спорил с басом
    kick(key = 9) { let m = 28 + ((key - 4) % 12 + 12) % 12; if (m > 34) m = 28 + ((key + 3) % 12 + 12) % 12; const f0 = hz(m), r = rnd(3), N = len(.42), y = A(N); let p = 0; for (let i = 0; i < N; i++) { const t = i / sr; p += (f0 + 105 * Math.exp(-t / .030) + 620 * Math.exp(-t / .0062) + 2600 * Math.exp(-t / .0013)) / sr; const a = (t < .085 ? 1 : Math.exp(-(t - .085) / .070)), b = Math.sin(TAU * p); y[i] = Math.tanh(2.3 * b * a) * 1.02; } const n = noise(len(.03), r); svf(n, 'hp', 2600, .8); for (let i = 0; i < n.length; i++) y[i] += n[i] * .42 * Math.exp(-i / sr / .0022) + .20 * Math.sin(TAU * 3600 * i / sr) * Math.exp(-i / sr / .0017); svf(y, 'lp', 12500, .7); fade(y, 0, .03); return norm([y]); },
    clap(k = 0) { const r = rnd(101 + k), N = len(.42), o = two(N), T = [0, .0095 + .002 * r(), .0195, .029 + .002 * r()]; o.forEach((y, c) => { const n = noise(N, r), b = n.slice(); svf(n, 'bp', 1250 + 120 * k, 1.1); svf(b, 'hp', 2400, .7); for (let i = 0; i < N; i++) { const t = i / sr; let e = 0; for (const d of T) { const u = t - d - c * .0007; if (u >= 0) e = Math.max(e, Math.exp(-u / .0052)); } if (t > .029) e = Math.max(e, .80 * Math.exp(-(t - .029) / .060) + .16 * Math.exp(-(t - .029) / .16)); y[i] = (n[i] * 1.5 + b[i] * .34) * e; } fade(y, 0, .03); svf(y, 'hp', 480, .7); }); return norm(o); },
    snare(k = 0) { const r = rnd(131 + k), N = len(.30), o = two(N); o.forEach((y, c) => { const n = noise(N, r), b = n.slice(); svf(n, 'hp', 1500, .7); svf(b, 'bp', 4200, .8); let p = 0; for (let i = 0; i < N; i++) { const t = i / sr; p += (192 + 150 * Math.exp(-t / .010)) / sr; y[i] = .62 * Math.sin(TAU * p) * Math.exp(-t / .055) + .22 * Math.sin(TAU * p * 1.72) * Math.exp(-t / .03) + (n[i] * .62 + b[i] * .5) * Math.exp(-t / .072); } fade(y, 0, .02); }); return norm(o); },
    hat: k => metal(.10, { n: 36, lo: 5200, hi: 15500, tau: .013 + .003 * k, nz: .75, hp: 7600, seed: 201 + k }), ohat: k => metal(.34, { n: 46, lo: 4200, hi: 15000, tau: .11, spread: .35, nz: .55, hp: 6600, seed: 221 + k, choke: .16 }), ride: k => metal(1.1, { n: 60, lo: 3000, hi: 14000, tau: .26, nz: .16, hp: 4200, bell: 3, seed: 241 + k }),
    crash: k => metal(3.2, { n: 110, lo: 1500, hi: 15500, tau: .95, spread: .72, nz: .42, hp: 1500, seed: 261 + k }), rev() { const c = metal(2.0, { n: 90, lo: 1500, hi: 15500, tau: .62, spread: .6, nz: .45, hp: 1500, seed: 271 }); c.forEach(x => { x.reverse(); fade(x, .3, .004); }); return norm(c); },
    psh(k = 0) { const r = rnd(301 + k), N = len(.13), o = two(N); o.forEach(y => { const n = noise(N, r); svf(n, 'bp', 7200 + 600 * k, .9); svf(n, 'hp', 4600, .7); for (let i = 0; i < N; i++) { const t = i / sr; y[i] = n[i] * Math.min(1, t / (.011 + .003 * k)) * Math.exp(-Math.max(0, t - .013) / .023); } fade(y, 0, .02); }); return norm(o); },
    ...Object.fromEntries([['plo', 196, .085], ['phi', 294, .058], ['tom', 98, .19]].map(([n, f, d]) => [n, () => { const r = rnd(f), N = len(d * 5), y = A(N), z = noise(N, r); svf(z, 'bp', f * 9, .8); let p = 0; for (let i = 0; i < N; i++) { const t = i / sr; p += f * (1 + (n === 'tom' ? .9 : .5) * Math.exp(-t / (n === 'tom' ? .035 : .010))) / sr; y[i] = Math.sin(TAU * p) * Math.exp(-t / d) + .28 * Math.sin(TAU * p * 1.594) * Math.exp(-t / d / .42) + .14 * Math.sin(TAU * p * 2.136) * Math.exp(-t / d / .3) + z[i] * .7 * Math.exp(-t / .006); } fade(y, 0, .02); return norm([n === 'tom' ? sat(y, 1.3) : y]); }])),
    boom() { const r = rnd(331), N = len(3.2), o = two(N); o.forEach((y, c) => { const n = noise(N, r), h = n.slice(); svf(n, 'lp', t => 160 + 1500 * Math.exp(-t / .12), .8); svf(h, 'bp', t => 700 + 2600 * Math.exp(-t / .2), .7); let p = 0; for (let i = 0; i < N; i++) { const t = i / sr; p += (31 + 62 * Math.exp(-t / .11)) / sr; y[i] = Math.tanh(1.5 * Math.sin(TAU * p) * Math.exp(-t / .62)) * .9 + n[i] * 1.5 * Math.exp(-t / .42) + h[i] * .34 * Math.exp(-t / .55); } fade(y, 0, .2); }); return norm(o); },
    noise() { const r = rnd(7); return [noise(len(2), r), noise(len(2), r)]; },
    // зал: первые отражения, потом плотный хвост; низ и середина держатся долго, верх гаснет раньше
    ir() { const r = rnd(351), D = 3.4, N = len(D), o = two(N); o.forEach((y, c) => { const bands = [[0, 320, 2.3, .8], [320, 1400, 2.9, 1], [1400, 4800, 2.1, .74], [4800, 14000, 1.05, .42]]; for (const [a, b, t60, g] of bands) { const n = noise(N, r); if (a) svf(n, 'hp', a, .7); svf(n, 'lp', b, .7); for (let i = 0; i < N; i++) { const t = i / sr; y[i] += n[i] * g * Math.exp(-6.9 * t / t60) * Math.min(1, Math.max(0, t - .014) / .05); } } mul(y, .55); for (let k = 0; k < 14; k++) { const t = .012 + .085 * ((k + r()) / 14) ** 1.3; y[len(t)] += (k & 1 ? -1 : 1) * 1.6 * Math.exp(-t / .055); } svf(y, 'hp', 190, .7); for (let i = 0; i < N; i++) y[i] *= Math.min(1, (N - i) / (sr * .4)); }); const e = Math.sqrt(o[0].reduce((s, v) => s + v * v, 0)); mul(o[0], 5.2 / e); mul(o[1], 5.2 / e); return o; },
    // взлёт перед дропом: шум ползёт вверх, супер-соу скользит на две октавы, дрожание учащается
    rise(m, d) { const r = rnd(371), N = len(d + .05), o = two(N), nb = (N >> 5) + 1, fr = A(nb), t2 = two(N); for (let b = 0; b < nb; b++) { const x = Math.min(1, b * 32 / sr / d); fr[b] = 2 ** (2 * Math.max(0, (x - .35) / .65) ** 1.6); } ens(t2[0], t2[1], 0, N, hz(m), { v: 7, c: 22, w: 1, g: .5, fr, r }); let ph = 0; o.forEach((y, k) => { const n = noise(N, r), w = n.slice(); svf(n, 'bp', t => 320 * 34 ** Math.min(1, t / d), 1.5); svf(w, 'hp', t => 900 * 7 ** Math.min(1, t / d), .8); svf(t2[k], 'lp', t => 500 * 18 ** Math.min(1, t / d), 1); svf(t2[k], 'hp', 260, .7); ph = 0; for (let i = 0; i < N; i++) { const x = Math.min(1, i / sr / d); ph += (2 + 14 * x * x) / sr; const tr = 1 - .45 * x * (.5 + .5 * Math.cos(TAU * ph)); y[i] = (n[i] * 1.3 * (.03 + .97 * x ** 1.7) + w[i] * .22 * x ** 3 + t2[k][i] * .34 * x ** 2.2) * tr; } fade(y, .02, .03); }); return norm(o, .9); },
    lift(m, d) { const r = rnd(373), N = len(d), o = two(N); o.forEach((y, k) => { const n = noise(N, r); svf(n, 'bp', t => 500 * 15 ** ((t / d) ** 1.2), 1.1); for (let i = 0; i < N; i++) { const x = i / N; y[i] = n[i] * x ** 2.1; } fade(y, .05, .012); }); return norm(o, .9); },
    down(m, d) { const r = rnd(377), N = len(d), o = two(N); o.forEach((y, k) => { const n = noise(N, r); svf(n, 'bp', t => 230 + 9500 * Math.exp(-t / (d * .26)), 1); for (let i = 0; i < N; i++) y[i] = n[i] * Math.exp(-i / sr / (d * .24)) * (1 + .3 * Math.sin(TAU * .8 * i / sr + k)); fade(y, .002, .1); }); return norm(o, .9); },
    // обратное эхо: первый аккорд дропа, вывернутый задом наперёд, втягивает в удар
    revv(ns, d) { const r = rnd(381), N = len(d), o = two(N), z = [noise(N, r), noise(N, r)]; ns.forEach(m => ens(o[0], o[1], 0, N, hz(m), { v: 7, c: 24, w: 1, g: .3, r, drift: 8 })); o.forEach((y, k) => { svf(y, 'lp', t => 500 + 7500 * (t / d) ** 2.4, .9); svf(y, 'hp', 240, .7); svf(z[k], 'bp', t => 900 + 5200 * (t / d) ** 2, 1); for (let i = 0; i < N; i++) { const x = i / N; y[i] = (y[i] + z[k][i] * .5) * x ** 3.2; } fade(y, .02, .008); }); return norm(o, .9); }
  };
  DRUM.sea = () => { const r = rnd(7), S = 16, N = len(S), cm = noise(N, r), W0 = Array.from({ length: 5 }, (_, i) => [(i + .15 + .6 * r()) * S / 5, 1.1 + 1.3 * r(), .5 + .5 * r()]), ch = [0, 1].map(k => { const n = noise(N, r), o = A(N), w = W0.map(([p, d, g]) => [p + (r() - .5) * .5, d, g * (.8 + .4 * r())]); for (let i = 0; i < N; i++) n[i] = n[i] * .7 + cm[i] * .7; let a = 0, b = 0, c = 0, h = 0, h2 = 0; for (let i = 0; i < N; i++) { const t = i / sr; let e = .07; for (const [p, d, g] of w) { let q = t - p; if (q < -S / 2) q += S; if (q > S / 2) q -= S; e += g * (q < 0 ? Math.exp(-((q / (d * .75)) ** 2)) : Math.exp(-q / d)); } const q1 = Math.min(1, e), f = .012 + .10 * q1; a += f * (n[i] - a); b += f * (a - b); c += .006 * (b - c); h += .32 * (n[i] - h); h2 += .10 * (h - h2); o[i] = (b - c) * e * (4.6 - 2.4 * q1) + (h - h2) * e * e * .15; } for (let g = 0; g < 34; g++) { const p = Math.floor(r() * N), f = 420 + 1500 * r(), d = .018 + .05 * r(), v = .012 + .05 * r() * r(); let ph = 0; for (let i = 0, m = len(d * 6); i < m; i++) { const t = i / sr; ph += f * (1 + 1.3 * t / d * .22) / sr; o[(p + i) % N] += Math.sin(2 * Math.PI * ph) * v * Math.min(1, t / .003) * Math.exp(-t / d); } } return o; }); let m = 0; for (const x of ch) for (const v of x) m = Math.max(m, Math.abs(v)); for (const x of ch) for (let i = 0; i < N; i++) x[i] *= .8 / m; return ch; }; // накаты разной силы и всплески у борта, кольцо на 16 секунд
  const BANK = [['crash', 0], ['crash', 1], ['rev'], ['boom'], ['ir'], ['sea']];
  return { BANK, INST, run: (kind, a) => INST[kind] ? INST[kind](a) : DRUM[kind](...a) };
}
if (typeof module !== 'undefined') module.exports = { SYN };
