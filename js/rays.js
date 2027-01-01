'use strict';
// Свет и нити: лучи, прицелы, привязи. Всё это живое — вода, огонь, ток, — поэтому ни одна линия здесь не прямая:
// луч колышется и течёт, слабея, рвётся на клочья и гаснет, а не сужается в спицу; прицел — вереница огоньков
// по волне; нить провисает и дрожит. Концы стоят на месте, так что попадает луч туда же, куда и показывает.
(function (AK) {
  const { R, U } = AK;
  const { clamp, lerp } = U;
  const MAX = 64;
  const X = new Float32Array(MAX), Y = new Float32Array(MAX), W = new Float32Array(MAX), A = new Float32Array(MAX), S = new Float32Array(MAX);
  const FX = new Float32Array(MAX), FY = new Float32Array(MAX), FA = new Float32Array(MAX);
  const NX = new Float32Array(MAX), NY = new Float32Array(MAX);
  const Rays = AK.Rays = {};

  // Плавный шум −1…1: три волны несоизмеримой длины
  const wave = p => 0.52 * Math.sin(p) + 0.3 * Math.sin(p * 2.17 + 1.3) + 0.18 * Math.sin(p * 4.61 + 0.7);
  Rays.wave = wave;
  const hash = (i, j) => U.hash(i, j, 17);

  // Ось от (x0, y0) к (x1, y1) в n точках: волна размаха amp бежит от начала к концу, sag — провис вниз
  let n = 0, len = 0, ux = 0, uy = 1;
  function axis(x0, y0, x1, y1, { amp = 0, sag = 0, step = 22, run = 5, wl = 0.02, seed = 0, loose = false }, t) {
    const dx = x1 - x0, dy = y1 - y0;
    len = Math.hypot(dx, dy) || 1; ux = dx / len; uy = dy / len;
    n = clamp(Math.ceil(len / step) + 1, 4, MAX);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), s = u * len, hold = Math.min(1, u * 5, loose ? 1 : (1 - u) * 5), o = amp * hold * wave(s * wl - t * run + seed);
      X[i] = x0 + dx * u - uy * o; Y[i] = y0 + dy * u + ux * o + sag * 4 * u * (1 - u); S[i] = s;
      NX[i] = -uy; NY[i] = ux;
    }
  }

  // Вода, закрученная тем, кто разворачивается (U.swing): дуги бегут за хвостом по кругу вокруг него, лежащему в глубину;
  // (x, y) — середина круга, rx, ry — его полуоси на экране, w — полуширина струи
  Rays.swirl = (x, y, o, rx, ry, { col = [0.6, 0.95, 1], a = 0.6, w = 3 } = {}) => {
    const k = Math.min(1, Math.abs(o.yv) / 7) ** 1.5 * a, s = Math.sign(o.yv);
    if (k < 0.03) return;
    R.color(col[0], col[1], col[2], k, 0.8);
    for (let j = 0; j < 3; j++) {
      const q = 1 - 0.2 * j, m = 14, z = o.yt + Math.PI - s * 0.5 * j;
      for (let i = 0; i < m; i++) {
        const f = i / (m - 1), g = z - s * f * (2.2 - 0.3 * j);
        X[i] = x + Math.cos(g) * rx * q; Y[i] = y + Math.sin(g) * ry * q - ry * 0.9 * (j - 0.5); W[i] = w * (1 - 0.2 * j) * (1 - f) ** 0.7 * Math.min(1, f * 8 + 0.2) * (1 + 0.25 * Math.sin(g)); A[i] = (1 - f) * (0.8 + 0.2 * Math.sin(g));
      }
      R.ribbon(X, Y, W, A, m);
    }
  };
  // Смаз вращения: дуги на радиусах rs тянутся за поворотом. ang — угол, spin — скорость, рад/с
  Rays.whirl = (x, y, rs, ang, spin, { col, a = 0.5, w = 5 }) => {
    const k = clamp(Math.abs(spin) / 5 - 0.25, 0, 1), l = Math.min(1.9, Math.abs(spin) * 0.42), s = Math.sign(spin);
    if (k <= 0) return;
    R.color(col[0], col[1], col[2], a * k, 0.8);
    rs.forEach((r, j) => { for (let c = 0; c < 3; c++) {
      const m = 12, z = ang + j * 1.3 + c * 2.094;
      for (let i = 0; i < m; i++) { const f = i / (m - 1), g = z - s * l * f; X[i] = x + Math.cos(g) * r; Y[i] = y + Math.sin(g) * r; W[i] = w * Math.sin(Math.min(1, f * 5 + 0.15) * Math.PI / 2) * (1 - 0.6 * f); A[i] = 1 - f; }
      R.ribbon(X, Y, W, A, m);
    } });
  };

  // Луч. col — цвет, w0, w1 — полуширина в начале и в конце, a — яркость, power — сила 0…1: слабея, луч бледнеет и
  // рвётся на клочья, но в нитку не сжимается. hot — насколько бела сердцевина, strands — сколько прядей вьётся вокруг
  Rays.beam = (x0, y0, x1, y1, t, { col, w0, w1 = w0, a = 1, power = 1, amp = 3, hot = 0.8, strands = 3, seed = 0, step = 16, run = 7, wl = 0.02, rough = 0.2 }) => {
    if (power <= 0.02 || a <= 0) return;
    const weak = 1 - power, fat = 0.62 + 0.38 * power;
    axis(x0, y0, x1, y1, { amp: amp * (1 + 2.4 * weak), step, run, wl, seed }, t);
    const gap = (s, k) => clamp((0.5 + 0.5 * wave(s * 0.021 - t * 9 + k) + 1 - 2 * weak) / 0.6, 0, 1); // просветы между клочьями
    const lay = (m, k, r, g, b, al) => {
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), s = S[i];
        W[i] = lerp(w0, w1, u) * m * fat * (1 + rough * wave(s * 0.045 - t * 13 + k) + rough * 0.6 * wave(s * 0.11 - t * 21 - k));
        A[i] = gap(s, k * 0.3 + seed) * Math.min(1, u * 14 + 0.35, (1 - u) * 9 + 0.3) * (0.88 + 0.12 * wave(s * 0.06 - t * 17 + k));
      }
      R.color(r, g, b, al * a, 1); R.ribbon(X, Y, W, A, n);
    };
    const [r, g, b] = col, h = x => lerp(x, 1, hot);
    lay(2.3, 0, r, g, b, 0.3);
    lay(1.25, 2.1, r, g, b, 0.5);
    lay(0.72, 4.4, lerp(r, 1, hot * 0.5), lerp(g, 1, hot * 0.5), lerp(b, 1, hot * 0.5), 0.6);
    lay(0.34, 6.2, h(r), h(g), h(b), 0.9 * power);
    // пряди обвивают луч: то ярче, то совсем пропадают
    for (let j = 0; j < strands; j++) {
      const q = seed + j * 2.4, f = 0.02 + 0.005 * j;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), s = S[i], w = lerp(w0, w1, u) * (0.85 + 0.35 * weak + 0.2 * wave(s * 0.03 + q)), v = w * Math.sin(s * f - t * (8 + 2 * j) + q);
        FX[i] = X[i] + NX[i] * v; FY[i] = Y[i] + NY[i] * v;
        FA[i] = clamp(0.35 + 0.8 * wave(s * 0.03 - t * 11 + q * 3), 0, 1) * Math.min(1, u * 10, (1 - u) * 10);
      }
      R.color(h(r), h(g), h(b), 0.55 * a * Math.sqrt(power), 1); R.thread(FX, FY, FA, 0, 1, n, 1.3 + 0.7 * hash(j, 3));
    }
  };

  // Столб мерцающего воздуха: сюда сейчас ударит. w — полуширина, k — сила 0…1. Мягкий, без кромок; внутри — марево.
  // К концу он ярче, а с melt, наоборот, тает
  Rays.haze = (x0, y0, x1, y1, t, { col, w, w1 = w, k = 1, amp = 4, seed = 0, from = 0, melt = 0 }) => {
    axis(x0, y0, x1, y1, { amp, step: 20, run: 2.6, wl: 0.016, seed }, t);
    const lay = (m, al, q) => {
      for (let i = 0; i < n; i++) { const u = i / (n - 1); W[i] = lerp(w, w1, u) * m * (1 + 0.22 * wave(S[i] * 0.03 - t * 4 + q)); A[i] = (melt ? 1 - u * u : lerp(from, 1, u) * Math.min(1, (1 - u) * 12 + 0.4)) * Math.min(1, u * 8) * (0.72 + 0.28 * wave(S[i] * 0.024 - t * 6 + q)); }
      R.color(col[0], col[1], col[2], al * k, 1); R.ribbon(X, Y, W, A, n);
    };
    lay(1.5, 0.3, seed); lay(0.8, 0.3, seed + 3);
  };

  // Две пряди огоньков, закрученные друг вокруг друга, — луч, который ещё только собирается. w — радиус витка
  Rays.coil = (x0, y0, x1, y1, t, { col, w, a = 1, spin = 7, wl = 0.034, size = 1, seed = 0 }) => {
    axis(x0, y0, x1, y1, { amp: 2, step: 9, run: 2, seed }, t);
    for (const p of [0, Math.PI]) {
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), h = S[i] * wl - t * spin + p, z = 0.5 + 0.5 * Math.cos(h); // z — ближе к нам
        FX[i] = X[i] + NX[i] * w * Math.sin(h); FY[i] = Y[i] + NY[i] * w * Math.sin(h);
        FA[i] = (0.16 + 0.84 * z * z) * Math.min(1, u * 9, (1 - u) * 9 + 0.2);
        W[i] = (3 + 5 * z) * size;
      }
      R.color(col[0], col[1], col[2], 0.55 * a, 1); R.ribbon(FX, FY, W, FA, n);
      R.color(lerp(col[0], 1, 0.6), lerp(col[1], 1, 0.6), lerp(col[2], 1, 0.6), 0.8 * a, 1); R.thread(FX, FY, FA, 0, 1, n, 1.7 * size);
    }
  };

  // Прицел: огоньки бегут по лёгкой волне и к концу дальности far гаснут
  Rays.dots = (x0, y0, x1, y1, t, { col, a = 1, gap = 22, speed = 220, r = 2.4, amp = 4, seed = 0, far = false, from = 0 }) => {
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, ex = dx / d, ey = dy / d;
    for (let s = from + ((t * speed) % gap); s < d; s += gap) {
      const u = s / d, o = amp * Math.min(1, u * 5, (1 - u) * 5) * wave(s * 0.024 - t * 3 + seed), x = x0 + ex * s - ey * o, y = y0 + ey * s + ex * o;
      const k = a * (far ? 1 - u : 1) * Math.min(1, u * 8) * (0.75 + 0.25 * Math.sin(s * 0.07 - t * 9)), q = r * (far ? 1.2 - 0.5 * u : 1);
      R.color(col[0], col[1], col[2], 0.5 * k, 1); R.soft(x, y, q * 3.4);
      R.color(lerp(col[0], 1, 0.55), lerp(col[1], 1, 0.55), lerp(col[2], 1, 0.55), k, 1); R.oval(x, y, ex * q * 1.35, ey * q * 1.35, -ey * q * 0.8, ex * q * 0.8);
    }
  };

  // Нить между двумя телами: провисает на sag и дрожит, по ней пробегает свет
  Rays.cord = (x0, y0, x1, y1, t, { col, a = 1, w = 2, amp = 4, sag = 0, seed = 0, run = 2.4, glow = 5, gaps = 0 }) => {
    axis(x0, y0, x1, y1, { amp, sag, step: 9, run, wl: 0.021, seed }, t);
    for (let i = 0; i < n; i++) {
      const v = wave(S[i] * 0.03 - t * 4 + seed * 2);
      A[i] = gaps ? clamp((Math.sin(S[i] * 0.3) * 0.5 + 0.5 - gaps) * 4, 0, 1) : 0.72 + 0.28 * v; W[i] = glow * (1 + 0.25 * v);
    }
    if (glow) { R.color(col[0], col[1], col[2], 0.5 * a, 1); R.ribbon(X, Y, W, A, n); }
    R.color(lerp(col[0], 1, 0.5), lerp(col[1], 1, 0.5), lerp(col[2], 1, 0.5), a, 1); R.thread(X, Y, A, 0, 1, n, w);
  };

  // Дуга ряби поперёк потока: полуэллипс rx на ry, выпуклый вниз; phase сдвигает волну по кромке
  Rays.ripple = (x, y, rx, ry, w, t, seed = 0) => {
    const m = 13;
    for (let i = 0; i < m; i++) {
      const h = (i / (m - 1)) * Math.PI, q = 1 + 0.05 * wave(i * 0.9 + t * 5 + seed);
      FX[i] = x - Math.cos(h) * rx * q; FY[i] = y + Math.sin(h) * ry * q; FA[i] = Math.sin(h) ** 0.7;
    }
    R.thread(FX, FY, FA, 0, 1, m, w);
  };

  // Короткий сгусток летит по (dx, dy): капля света с хвостом, хвост виляет. l — длина, w — полуширина
  Rays.bolt = (x, y, dx, dy, t, { col, l, w, a = 1, hot = 0.85, seed = 0 }) => {
    n = 7;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), o = w * 0.75 * u * Math.sin(u * 5 - t * 34 + seed);
      X[i] = x - dx * l * u - dy * o; Y[i] = y - dy * l * u + dx * o;
      S[i] = Math.sqrt(Math.min(1, u * 5 + 0.12)) * (1 - u) ** 0.75; A[i] = (1 - u) ** 0.6;
    }
    A[n - 1] = 0;
    for (const [m, k, al] of [[2.7, 0, 0.45], [1.25, 0.4, 0.8], [0.55, 1, 1]]) {
      for (let i = 0; i < n; i++) W[i] = w * m * S[i] + 0.2;
      const h = hot * k;
      R.color(lerp(col[0], 1, h), lerp(col[1], 1, h), lerp(col[2], 1, h), al * a, 1); R.ribbon(X, Y, W, A, n);
    }
  };

  // Кромка поля: ток бежит по ней мелкой волной. Точки — вдоль отрезка, размах — полтора пикселя
  Rays.rim = (x0, y0, x1, y1, t, col, a, fade = 0) => {
    axis(x0, y0, x1, y1, { amp: 1.7, step: 16, run: 1.6, wl: 0.021, seed: x0 * 0.7 + y0 * 0.3 }, t);
    for (let i = 0; i < n; i++) { A[i] = (0.8 + 0.2 * wave(S[i] * 0.013 - t * 2.4 + x0)) * (fade ? 1 - i / (n - 1) : 1); W[i] = 4.5; }
    R.color(col[0], col[1], col[2], 0.3 * a, 1); R.ribbon(X, Y, W, A, n);
    R.color(col[0], col[1], col[2], a, 1); R.thread(X, Y, A, 0, 1, n, 1.5);
  };
})(window.AK);
