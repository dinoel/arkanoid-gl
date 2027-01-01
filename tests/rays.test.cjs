'use strict';
// node --test tests/rays.test.cjs — лучи, прицелы и нити (rays.js): ни одной прямой линии, концы на месте, слабеющий
// луч рвётся на клочья, а не сжимается в спицу. Как это выглядит, показывает browser-boss.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

// Записывает ленты, нити и огоньки: точки, полуширину и яркость
function lab() {
  const log = { ribbons: [], threads: [], dots: [] }, copy = (a, n) => Array.from(a.slice(0, n));
  const R = {
    color() {}, soft() {}, disc() {},
    oval(x, y) { log.dots.push([x, y]); },
    ribbon(x, y, w, a, n) { log.ribbons.push({ x: copy(x, n), y: copy(y, n), w: copy(w, n), a: copy(a, n) }); },
    thread(x, y, a, from, step, n, w) { log.threads.push({ x: copy(x, n), y: copy(y, n), a: copy(a, n), w }); },
  };
  return { Rays: game(1, { R }).Rays, log };
}
// Насколько линия отходит от своей хорды, px
const bend = ({ x, y }) => {
  const n = x.length - 1, dx = x[n] - x[0], dy = y[n] - y[0], l = Math.hypot(dx, dy);
  return Math.max(...x.map((v, i) => Math.abs((v - x[0]) * dy - (y[i] - y[0]) * dx) / l));
};
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} ≠ ${b}`);
const TIMES = [0.1, 1.3, 4.7, 9.2, 20.5];

test('ни луч, ни марево, ни нить, ни кромка поля не бывают прямыми', () => {
  const { Rays, log } = lab(), col = [1, 0.5, 0.2];
  for (const t of TIMES) for (const [min, draw] of [
    [2, () => Rays.beam(360, 200, 360, 905, t, { col, w0: 26, amp: 9 })],
    [2, () => Rays.beam(360, 200, 360, 905, t, { col, w0: 26, amp: 9, power: 0.3 })],
    [1.5, () => Rays.haze(360, 200, 360, 905, t, { col, w: 40 })],
    [6, () => Rays.coil(360, 200, 360, 905, t, { col, w: 9 })],
    [1.5, () => Rays.cord(100, 300, 400, 500, t, { col })],
    [0.6, () => Rays.rim(15, 72, 15, 960, t, col, 1)],
  ]) {
    log.ribbons.length = log.threads.length = 0;
    draw();
    assert.ok(log.ribbons.length + log.threads.length > 0);
    for (const v of [...log.ribbons, ...log.threads]) assert.ok(bend(v) > min, `${draw} в ${t} с: ${bend(v).toFixed(2)} px`);
  }
});

test('луч и нить начинаются и кончаются там, где сказано', () => {
  const { Rays, log } = lab();
  for (const t of TIMES) {
    log.ribbons.length = 0;
    Rays.beam(120, 200, 500, 880, t, { col: [1, 1, 1], w0: 10 });
    Rays.cord(120, 200, 500, 880, t, { col: [1, 1, 1], sag: 20 });
    for (const { x, y } of log.ribbons) { near(x[0], 120, 0.01); near(y[0], 200, 0.01); near(x.at(-1), 500, 0.01); near(y.at(-1), 880, 0.01); }
  }
});

test('слабея, луч бледнеет и рвётся, но в спицу не сжимается', () => {
  const { Rays, log } = lab(), look = power => {
    let gaps = 0, thin = 1e9, sum = 0, n = 0;
    for (const t of TIMES) {
      log.ribbons.length = 0;
      Rays.beam(360, 200, 360, 905, t, { col: [1, 0.5, 0.1], w0: 26, power });
      const v = log.ribbons[1];
      v.a.slice(3, -3).forEach((a, i) => { n++; sum += a; if (a < 0.05) gaps++; else thin = Math.min(thin, v.w[i + 3]); });
    }
    return { gaps: gaps / n, thin, mean: sum / n };
  };
  const full = look(1), weak = look(0.35);
  assert.equal(full.gaps, 0, 'в полную силу луч сплошной');
  assert.ok(weak.gaps > 0.15, 'слабый — с просветами: ' + weak.gaps);
  assert.ok(weak.mean < full.mean * 0.75, 'и бледнее');
  assert.ok(weak.thin > full.thin * 0.5, 'но не тоньше половины: ' + weak.thin.toFixed(1) + ' из ' + full.thin.toFixed(1));
  log.ribbons.length = 0;
  Rays.beam(360, 200, 360, 905, 1, { col: [1, 1, 1], w0: 26, power: 0 });
  assert.equal(log.ribbons.length, 0, 'погасший не рисуется');
});

test('прицел — огоньки вдоль пути: не дальше шести px от него и не за концом', () => {
  const { Rays, log } = lab();
  for (const t of TIMES) {
    log.dots.length = 0;
    Rays.dots(200, 300, 200, 800, t, { col: [1, 1, 1], amp: 6 });
    assert.ok(log.dots.length > 15);
    for (const [x, y] of log.dots) { near(x, 200, 6.01); assert.ok(y >= 300 && y <= 800); }
    assert.ok(new Set(log.dots.map(([x]) => Math.round(x))).size > 3, 'идут волной');
  }
});
