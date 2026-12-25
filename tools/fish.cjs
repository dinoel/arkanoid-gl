'use strict';
// Портреты рыбок-помощниц для карточки перед уровнем и для коллекции: art/fish.webp — семь клеток в ряд, порядок — как в
// ORDER (js/shoal.js). Рыбку рисует сама игра (js/fish.js), только вместо видеокарты — эта страница кода: треугольники
// с прозрачностью и сглаживанием.
//   node tools/fish.cjs [файл] [ширина клетки]
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { game, frames } = require('../tests/headless.cjs');
const [out = path.resolve(__dirname, '../art/fish.webp'), CW = 240] = process.argv.slice(2);
const cw = +CW, ch = Math.round(cw * 0.75), SS = 4, W = cw * SS, H = ch * SS;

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
function sprite(x, y, r, f) {
  const x0 = X(x), y0 = Y(y), q = r * z;
  for (let v = Math.max(0, Math.floor(y0 - q)); v <= Math.min(H - 1, y0 + q); v++) for (let u = Math.max(0, Math.floor(x0 - q)); u <= Math.min(W - 1, x0 + q); u++) {
    const k = f(Math.hypot(u + 0.5 - x0, v + 0.5 - y0) / q);
    if (k > 0) put((v * W + u) * 4, c1[0] * k, c1[1] * k, c1[2] * k, c1[3] * k);
  }
}
const pre = (r, g, b, a = 1, add = 0) => [r * a, g * a, b * a, a * (1 - add)];
const soft = d => (d < 1 ? (1 - d) ** 2 : 0), edge = d => Math.min(1, Math.max(0, (1 - d) * 40));
const R = {
  gi: false, lit() {}, fade() {}, color: (...a) => { c1 = pre(...a); }, color2: (...a) => { c2 = pre(...a); },
  tri: (a, b, c, d, e, f) => tri(P(a, b), P(c, d), P(e, f), c1, c1, c1),
  quad: (a, b, c, d, e, f, g, h) => quad(P(a, b), P(c, d), P(e, f), P(g, h), c1, c1, c1, c1),
  quadG: (a, b, c, d, e, f, g, h) => quad(P(a, b), P(c, d), P(e, f), P(g, h), c1, c1, c2, c2),
  quadM(xy, c, i, j, k, l) { const p = n => P(xy[n * 2], xy[n * 2 + 1]), q = n => pre(c[n * 4], c[n * 4 + 1], c[n * 4 + 2], c[n * 4 + 3]); quad(p(i), p(j), p(k), p(l), q(i), q(j), q(k), q(l)); },
  poly(v) { for (let i = 1; i < v.length / 2 - 1; i++) tri(P(v[0], v[1]), P(v[i * 2], v[i * 2 + 1]), P(v[i * 2 + 2], v[i * 2 + 3]), c1, c1, c1); },
  line(x0, y0, x1, y1, w) { const l = Math.hypot(x1 - x0, y1 - y0) || 1, a = (-(y1 - y0) / l) * w / 2, b = ((x1 - x0) / l) * w / 2; R.quad(x0 + a, y0 + b, x1 + a, y1 + b, x1 - a, y1 - b, x0 - a, y0 - b); },
  soft: (x, y, r) => sprite(x, y, r, soft), disc: (x, y, r) => sprite(x, y, r, edge), sphere: (x, y, r) => sprite(x, y, r, edge),
  ring: (x, y, r, t) => sprite(x, y, r, d => { const u = Math.min(1, Math.abs(d - 1 + t) / t); return 1 - u * u * (3 - 2 * u); }),
};

const AK = game(4, { water: true, R }), G = AK.G, ORDER = AK.Shoal.ORDER, sheet = Buffer.alloc(cw * ORDER.length * ch * 4);
ORDER.forEach((role, n) => {
  AK.Shoal.only = [role, role];
  G.newGame(4, false, 2, 'classic');
  const f = G.fishes.find(o => 'yaw' in o);
  // плывёт вправо, чуть вверх; хвост отогнут
  const drive = AK.Pals.drive;
  f.x = 200; AK.Pals.drive = o => ({ x: 700, y: o.y - 14, v: 130 });
  frames(G, 1.4, () => {
    G.state = 'play'; const b = G.balls[0]; b.stuck = false; Object.assign(b, { x: 60, y: 200, vx: 0, vy: -1 });
    Object.assign(f, { air: null, hold: null, food: 0, scare: 0, mode: null });
  });
  AK.Pals.drive = drive;
  buf = new Float32Array(W * H * 4);
  f.gold = role === 'keeper' ? 0.95 : 0.55; f.puff = role === 'puffer' ? 0.8 : 0; f.flare = 0; f.left = 0; f.bub = []; f.power = null;
  AK.Water.on = false;
  const aura = AK.Pals.aura; AK.Pals.aura = () => {}; const soft0 = R.soft; let halo = 0; R.soft = (...a) => { if (halo++ > 0) soft0(...a); }; // без свечения вокруг
  z = (W / 104) * (role === 'fry' ? 0.94 : role === 'jet' || role === 'fire' ? 0.96 : 1);
  cx = (f.q[0] + f.q[24]) / 2 - 4; cy = (f.q[1] + f.q[25]) / 2 - 1;
  if (role === 'fry') { cx -= 2; cy += 6; } else if (role === 'jet' || role === 'fire') cx += 8; else if (role === 'bubble') cy -= 4;
  f.draw(() => {});
  if (role === 'fry') for (const [x, y, a] of [[8, 25, -0.2], [-24, 27, -0.05]]) AK.Pals.mini({ x: cx + x, y: cy + y - 6, a, ph: x }, 1.05, AK.Shoal.colors('fry'), 1);
  if (role === 'bubble') for (const [x, y, r] of [[42, -15, 8], [32, -27, 4], [47, -28, 2.6]]) AK.Pals.bubble({ x: cx + x, y: cy + y, r, t: 1, ph: 1, pop: 0, wob: 0 }, 1);
  if (role === 'jet') for (let i = 0; i < 8; i++) { R.color(0.5, 0.86, 1, 0.95 - i * 0.05); R.disc(f.x + 6 + i * 2.5, f.y + 1 - i * 1.6 + (i % 2 ? 1 : -1) * i * 0.18, 2.6 - i * 0.16); }
  if (role === 'fire') for (let i = 0; i < 8; i++) { R.color(1, 0.75 - i * 0.08, 0.15, 0.9 - i * 0.09, 0.4); R.soft(f.x + 7 + i * 2.6, f.y - i * 1.2, 7 - i * 0.55); }
  AK.Pals.aura = aura; R.soft = soft0; AK.Water.on = true;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const s = [0, 0, 0, 0];
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) for (let k = 0, o = ((y * SS + j) * W + x * SS + i) * 4; k < 4; k++) s[k] += Math.min(1, buf[o + k]) / SS / SS;
    const o = (y * cw * ORDER.length + n * cw + x) * 4, a = Math.max(s[3], Math.min(1, Math.max(s[0], s[1], s[2]))); // свечению без подложки — своя прозрачность
    for (let k = 0; k < 3; k++) sheet[o + k] = a > 0 ? Math.round(255 * Math.min(1, s[k] / a)) : 0;
    sheet[o + 3] = Math.round(255 * a);
  }
});
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const url = await p.evaluate(({ s, w, h }) => {
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h;
    x.putImageData(new ImageData(Uint8ClampedArray.from(atob(s), q => q.charCodeAt(0)), w, h), 0, 0); return c.toDataURL('image/webp', 0.86);
  }, { s: sheet.toString('base64'), w: cw * ORDER.length, h: ch });
  await b.close();
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  console.log(`${cw * ORDER.length}×${ch}, ${(fs.statSync(out).size / 1024).toFixed(0)} КБ`);
})();
