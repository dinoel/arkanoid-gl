'use strict';
// Рисует тем же кодом, что и игра, но без видеокарты: вместо js/renderer.js — треугольники с прозрачностью и сглаживанием
// на этой странице кода. Для картинок, которые игре нужны заранее: портреты рыбок (fish.cjs), виды ракетки (looks.cjs).
const fs = require('node:fs');
const { chromium } = require('playwright');
const SS = 4; // точек на точку картинки по каждой стороне
let cw, ch, W, H, sheet, count;

// Холст: цвет помножен на прозрачность, как в renderer.js; рисуем в координатах поля вокруг (cx, cy), z px на px поля
let buf, cx = 0, cy = 0, z = 1, c1 = [0, 0, 0, 0], c2 = [0, 0, 0, 0];
const X = x => (x - cx) * z + W / 2, Y = y => (y - cy) * z + H / 2;
function put(i, r, g, b, a) { const k = 1 - a; buf[i] = r + buf[i] * k; buf[i + 1] = g + buf[i + 1] * k; buf[i + 2] = b + buf[i + 2] * k; buf[i + 3] = a + buf[i + 3] * k; }
function tri(p, q, r, cp, cq, cr) {
  const [x0, y0] = p, [x1, y1] = q, [x2, y2] = r, d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(d) < 1e-6) return;
  const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2))), xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
  const ya = Math.max(0, Math.floor(Math.min(y0, y1, y2))), yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
  const own = (ax, ay) => (d > 0 ? ay < 0 || (ay === 0 && ax > 0) : ay > 0 || (ay === 0 && ax < 0)); // край — только одному из соседей
  const e = [own(x2 - x1, y2 - y1), own(x0 - x2, y0 - y2), own(x1 - x0, y1 - y0)];
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const u = x + 0.5, v = y + 0.5;
    const a = ((x1 - u) * (y2 - v) - (x2 - u) * (y1 - v)) / d, b = ((x2 - u) * (y0 - v) - (x0 - u) * (y2 - v)) / d, c = 1 - a - b;
    if (a < 0 || b < 0 || c < 0 || (a === 0 && !e[0]) || (b === 0 && !e[1]) || (c === 0 && !e[2])) continue;
    put((y * W + x) * 4, a * cp[0] + b * cq[0] + c * cr[0], a * cp[1] + b * cq[1] + c * cr[1], a * cp[2] + b * cq[2] + c * cr[2], a * cp[3] + b * cq[3] + c * cr[3]);
  }
}
const P = (x, y) => [X(x), Y(y)];
function quad(a, b, c, d, ca, cb, cc, cd) { tri(a, b, c, ca, cb, cc); tri(a, c, d, ca, cc, cd); }
// Шарик с тенью и бликом — как в шейдере
function ball(a, b, k, i) {
  const h = Math.sqrt(Math.max(0, 1 - a * a - b * b)), l = Math.hypot(0.45, 0.6, 0.7), d = Math.max(0, (-0.45 * a - 0.6 * b + 0.7 * h) / l);
  const s = Math.max(0, 2 * d * h - 0.7 / l) ** 28 * c1[3] * 1.1, m = 0.22 + 0.9 * d + (1 - h) ** 2.5 * 0.7;
  put(i, (c1[0] * m + s) * k, (c1[1] * m + s) * k, (c1[2] * m + s) * k, c1[3] * k);
}
function sprite(x, y, r, f, round) {
  const x0 = X(x), y0 = Y(y), q = r * z;
  for (let v = Math.max(0, Math.floor(y0 - q)); v <= Math.min(H - 1, y0 + q); v++) for (let u = Math.max(0, Math.floor(x0 - q)); u <= Math.min(W - 1, x0 + q); u++) {
    const a = (u + 0.5 - x0) / q, b = (v + 0.5 - y0) / q, k = f(Math.hypot(a, b));
    if (k > 0) { if (round) ball(a, b, k, (v * W + u) * 4); else put((v * W + u) * 4, c1[0] * k, c1[1] * k, c1[2] * k, c1[3] * k); }
  }
}
const pre = (r, g, b, a = 1, add = 0) => [r * a, g * a, b * a, a * (1 - add)];
const soft = d => (d < 1 ? (1 - d) ** 2 : 0), edge = d => Math.min(1, Math.max(0, (1 - d) * 40));
const R = {
  gi: false, lit() {}, fade() {}, push() {}, pop() {}, color: (...a) => { c1 = pre(...a); }, color2: (...a) => { c2 = pre(...a); },
  tri: (a, b, c, d, e, f) => tri(P(a, b), P(c, d), P(e, f), c1, c1, c1),
  quad: (a, b, c, d, e, f, g, h) => quad(P(a, b), P(c, d), P(e, f), P(g, h), c1, c1, c1, c1),
  quadG: (a, b, c, d, e, f, g, h) => quad(P(a, b), P(c, d), P(e, f), P(g, h), c1, c1, c2, c2),
mesh(xy, rgba, quads, n) {
    const p = i => P(xy[i * 2], xy[i * 2 + 1]), q = i => (rgba ? pre(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], rgba[i * 4 + 3]) : c1);
    for (let k = 0; k < n; k += 4) { const [a, b, c, d] = quads.slice(k, k + 4); quad(p(a), p(b), p(c), p(d), q(a), q(b), q(c), q(d)); }
  },
  poly(v) { for (let i = 1; i < v.length / 2 - 1; i++) tri(P(v[0], v[1]), P(v[i * 2], v[i * 2 + 1]), P(v[i * 2 + 2], v[i * 2 + 3]), c1, c1, c1); },
  line(x0, y0, x1, y1, w) { const l = Math.hypot(x1 - x0, y1 - y0) || 1, a = (-(y1 - y0) / l) * w / 2, b = ((x1 - x0) / l) * w / 2; R.quad(x0 + a, y0 + b, x1 + a, y1 + b, x1 - a, y1 - b, x0 - a, y0 - b); },
  soft: (x, y, r) => sprite(x, y, r, soft), disc: (x, y, r) => sprite(x, y, r, edge), sphere: (x, y, r) => sprite(x, y, r, edge, true),
  rect: (x, y, w, h) => R.quad(x, y, x + w, y, x + w, y + h, x, y + h), rectV: (x, y, w, h) => R.quadG(x, y, x + w, y, x + w, y + h, x, y + h),
  oval(x, y, ax, ay, bx, by) { const v = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); v.push(x + ax * c + bx * s, y + ay * c + by * s); } R.poly(v); },
  polyShade(v, x, y, lx, ly, k) {
    const m = v.length / 2, at = i => P(v[i * 2], v[i * 2 + 1]), hue = i => { const dx = v[i * 2] - x, dy = v[i * 2 + 1] - y, s = 1 + k * (dx * lx + dy * ly) / (Math.hypot(dx, dy) || 1); return [c1[0] * s, c1[1] * s, c1[2] * s, c1[3]]; };
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; tri(P(x, y), at(i), at(j), c2, hue(i), hue(j)); }
  },
  // лента: посередине — цвет с яркостью a[i], к краям сходит на нет
  ribbon(x, y, w, a, m) {
    const none = [0, 0, 0, 0], p = [];
    for (let i = 0; i < m; i++) {
      const e = i ? i - 1 : 0, q = i < m - 1 ? i + 1 : i, dx = x[q] - x[e], dy = y[q] - y[e], l = w[i] / (Math.hypot(dx, dy) || 1);
      p.push([P(x[i] - dy * l, y[i] + dx * l), P(x[i], y[i]), P(x[i] + dy * l, y[i] - dx * l), c1.map(c => c * a[i])]);
    }
    for (let i = 1; i < m; i++) for (const s of [0, 2]) quad(p[i - 1][s], p[i - 1][1], p[i][1], p[i][s], none, p[i - 1][3], p[i][3], none);
  },
  ring: (x, y, r, t) => sprite(x, y, r, d => { const u = Math.min(1, Math.abs(d - 1 + t) / t); return 1 - u * u * (3 - 2 * u); }),
};

module.exports = {
  R,
  // Картинка из n клеток w × h в ряд
  sheet(w, h, n) { cw = w; ch = h; count = n; W = cw * SS; H = ch * SS; sheet = Buffer.alloc(cw * n * ch * 4); return { W, H }; },
  // Чистый холст: точка поля (x, y) — в середине, zoom точек на px
  view(x, y, zoom) { cx = x; cy = y; z = zoom; },
  clear() { buf = new Float32Array(W * H * 4); },
  // Нарисованное — в клетку n
  cell(n) {
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const s = [0, 0, 0, 0];
      for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) for (let k = 0, o = ((y * SS + j) * W + x * SS + i) * 4; k < 4; k++) s[k] += Math.min(1, buf[o + k]) / SS / SS;
      const o = (y * cw * count + n * cw + x) * 4, a = Math.max(s[3], Math.min(1, Math.max(s[0], s[1], s[2]))); // свечению без подложки — своя прозрачность
      for (let k = 0; k < 3; k++) sheet[o + k] = a > 0 ? Math.round(255 * Math.min(1, s[k] / a)) : 0;
      sheet[o + 3] = Math.round(255 * a);
    }
  },
  async save(out, quality) {
    const b = await chromium.launch(), p = await b.newPage();
    const url = await p.evaluate(({ s, w, h, quality }) => {
      const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h;
      x.putImageData(new ImageData(Uint8ClampedArray.from(atob(s), q => q.charCodeAt(0)), w, h), 0, 0); return c.toDataURL('image/webp', quality);
    }, { s: sheet.toString('base64'), w: cw * count, h: ch, quality });
    await b.close();
    fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
    console.log(`${cw * count}×${ch}, ${(fs.statSync(out).size / 1024).toFixed(0)} КБ`);
  },
};
