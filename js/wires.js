'use strict';
// Провода головоломок: от лампы к тому, чем она управляет, — чтобы связь было видно, а не приходилось угадывать.
// Провод провисает и чуть качается, по нему от лампы к механизму ползёт огонёк. Удар по лампе пускает сигнал: он бежит
// по проводу, и механизм срабатывает, только когда сигнал дошёл (k.pz.due в puzzle.js). Навёл луч на лампу — её провод
// и второе положение механизма светятся. Включается на уровне: wires: true.
(function (AK) {
  const { U, R } = AK, { clamp } = U;
  const N = 34, RUN = 0.36;             // точек в проводе; с — столько бежит сигнал
  const X = new Float32Array(N), Y = new Float32Array(N), SX = new Float32Array(N), SY = new Float32Array(N), A = new Float32Array(N), ONE = new Float32Array(N).fill(1), W = new Float32Array(N);
  const Wires = AK.Wires = { RUN };

  Wires.lay = G => {
    const out = [];
    for (const k of G.bricks) if (k.kind === 'switch' && k.pz?.fires) for (const to of G.bricks) if (to.pz?.group === k.pz.fires) out.push({ k, to, g: k.pz.fires, run: 9, on: 0 });
    return out;
  };
  Wires.fire = (G, g) => { for (const w of G.puzzle.wires) if (w.g === g) w.run = 0; };
  Wires.step = (G, dt) => {
    for (const w of G.puzzle.wires) {
      w.run += dt / RUN;
      if (w.run >= 1) w.on += ((AK.Puzzle.flipped(G, w.g) ? 1 : 0) - w.on) * (1 - Math.exp(-dt * 9));
    }
  };

  // Ось провода: вниз от лампы, провис — и снизу к оси механизма
  function route(w, t) {
    const { k, to } = w, s = Math.sign(to.x - k.x) || 1, dx = to.x - k.x, dy = to.y - k.y, q = 4 * Math.sin(t * 0.9 + k.x);
    const x0 = k.x, y0 = k.y + 15, x1 = k.x - s * 8 + q, y1 = k.y + dy * 0.62 + 90, x2 = to.x - dx * 0.5 + q, y2 = to.y + 120, x3 = to.x, y3 = to.y;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
      X[i] = a * x0 + b * x1 + c * x2 + d * x3; Y[i] = a * y0 + b * y1 + c * y2 + d * y3;
      SX[i] = X[i] + 3; SY[i] = Y[i] + 5;
    }
  }
  const at = (u, v) => { const f = clamp(u, 0, 1) * (N - 1), i = Math.min(N - 2, f | 0), e = f - i; return v[i] + (v[i + 1] - v[i]) * e; };
  const spark = (u, col, r, a) => { const x = at(u, X), y = at(u, Y); R.color(...col, 0.55 * a, 1); R.soft(x, y, r); R.color(1, 1, 1, 0.8 * a, 1); R.soft(x, y, r * 0.42); };

  Wires.draw = (G, wires, t) => {
    const aim = G.focus?.aim;
    R.lit(0);
    for (const w of wires) {
      if (!w.k.alive || !w.to.alive) continue;
      const col = AK.Puzzle.GROUP[w.g], hot = aim && aim.target === w.k ? 0.75 + 0.25 * Math.sin(t * 9) : 0, run = w.run;
      route(w, t);
      W.fill(6); R.color(0, 0, 0.02, 0.5); R.ribbon(SX, SY, W, ONE, N);        // тень на стене
      R.color(0.03, 0.045, 0.085, 1); R.thread(X, Y, ONE, 0, 1, N, 10);        // оплётка
      R.color(col[0] * 0.3 + 0.06, col[1] * 0.3 + 0.07, col[2] * 0.3 + 0.1, 1); R.thread(X, Y, ONE, 0, 1, N, 6.6);
      // жила: тусклая, пока лампа не горит; за сигналом светится
      for (let i = 0; i < N; i++) { const u = i / (N - 1); A[i] = clamp(Math.max(0.42 + 0.58 * w.on, hot, run < 1 && u < run ? 1 : 0), 0, 1); }
      R.color(...col, 0.95, 0.6); R.thread(X, Y, A, 0, 1, N, 3);
      if (w.on > 0.02 || hot) { W.fill(13); R.color(...col, 0.34 * Math.max(w.on, hot), 1); R.ribbon(X, Y, W, ONE, N); }
      // скобы, которыми он прихвачен к стене
      for (const u of [0.2, 0.42, 0.66]) { const x = at(u, X), y = at(u, Y); R.color(0.05, 0.04, 0.03, 0.9); R.disc(x, y, 6.4); R.color(0.74, 0.54, 0.28, 1); R.ring(x, y, 5.6, 0.36); }
      R.color(0.05, 0.07, 0.12, 1); R.disc(X[0], Y[0] - 2, 8); R.color(...col, 0.5 + 0.5 * w.on, 1); R.disc(X[0], Y[0] - 2, 4);
      if (run < 1) { spark(run, col, 40, 1); for (let j = 1; j < 5; j++) spark(run - j * 0.045, col, 22 - 3 * j, 0.7 - 0.13 * j); }
      else if (w.on > 0.5 || hot) for (let j = 0; j < 4; j++) spark((t * (hot ? 1.1 : 0.55) + j / 4) % 1, col, 15, 0.8);
      else spark((t * 0.42 + w.k.x * 0.003) % 1.5, col, 15, (t * 0.42 + w.k.x * 0.003) % 1.5 < 1 ? 0.65 : 0);
      if (hot) ghost(w.to, col, hot, t);
    }
  };
  // Куда механизм встанет: призрак на втором положении
  function ghost(k, col, hot, t) {
    if (!k.pz.turn) { R.color(...col, 0.4 * hot, 1); R.soft(k.x, k.y, 70); return; }
    const a = AK.Puzzle.angleOf(k, !(Math.abs(k.ang - k.bang) > 0.01)), h = -k.local[0], c = Math.cos(a), s = Math.sin(a), n = 12;
    for (let i = 0; i < n; i++) { const u = (i / (n - 1) - 0.5) * 2 * h; X[i] = k.x + u * c; Y[i] = k.y + u * s; W[i] = 13; A[i] = 1; }
    R.color(...col, 0.5 * hot, 1); R.ribbon(X, Y, W, A, n);
    R.color(1, 1, 1, 0.55 * hot, 1); R.thread(X, Y, ONE, 0, 1, n, 2.4);
    R.color(...col, 0.3 * hot, 1); R.soft(k.x, k.y, h * 1.5);
  }
})(window.AK);
