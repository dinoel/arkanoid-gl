'use strict';
// Портреты рыбок-помощниц для карточки перед уровнем и для коллекции: art/fish.webp — семь клеток в ряд, порядок — как в
// ORDER (js/shoal.js). Рыбку рисует сама игра (js/fish.js), только без видеокарты (raster.cjs).
//   node tools/fish.cjs [файл] [ширина клетки]
const path = require('node:path');
const raster = require('./raster.cjs'), { R } = raster;
const { game, frames } = require('../tests/headless.cjs');
const [out = path.resolve(__dirname, '../art/fish.webp'), CW = 240] = process.argv.slice(2);
const cw = +CW, ch = Math.round(cw * 0.75);
const { W } = raster.sheet(cw, ch, 7);

const AK = game(4, { water: true, R }), G = AK.G, ORDER = AK.Shoal.ORDER;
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
  raster.clear();
  f.gold = role === 'keeper' ? 0.95 : 0.55; f.puff = role === 'puffer' ? 0.8 : 0; f.flare = 0; f.left = 0; f.bub = []; f.power = null;
  AK.Water.on = false;
  const aura = AK.Pals.aura; AK.Pals.aura = () => {}; const soft0 = R.soft; let halo = 0; R.soft = (...a) => { if (halo++ > 0) soft0(...a); }; // без свечения вокруг
  const z = (W / 104) * (role === 'fry' ? 0.94 : role === 'jet' || role === 'fire' ? 0.96 : 1);
  let cx = (f.q[0] + f.q[24]) / 2 - 4, cy = (f.q[1] + f.q[25]) / 2 - 1;
  if (role === 'fry') { cx -= 2; cy += 6; } else if (role === 'jet' || role === 'fire') cx += 8; else if (role === 'bubble') cy -= 4;
  raster.view(cx, cy, z);
  f.draw(() => {});
  if (role === 'fry') for (const [x, y, a] of [[8, 25, -0.2], [-24, 27, -0.05]]) AK.Pals.mini({ x: cx + x, y: cy + y - 6, a, ph: x }, 1.05, AK.Shoal.colors('fry'), 1);
  if (role === 'bubble') for (const [x, y, r] of [[42, -15, 8], [32, -27, 4], [47, -28, 2.6]]) AK.Pals.bubble({ x: cx + x, y: cy + y, r, t: 1, ph: 1, pop: 0, wob: 0 }, 1);
  if (role === 'jet') for (let i = 0; i < 8; i++) { R.color(0.5, 0.86, 1, 0.95 - i * 0.05); R.disc(f.x + 6 + i * 2.5, f.y + 1 - i * 1.6 + (i % 2 ? 1 : -1) * i * 0.18, 2.6 - i * 0.16); }
  if (role === 'fire') for (let i = 0; i < 8; i++) { R.color(1, 0.75 - i * 0.08, 0.15, 0.9 - i * 0.09, 0.4); R.soft(f.x + 7 + i * 2.6, f.y - i * 1.2, 7 - i * 0.55); }
  AK.Pals.aura = aura; R.soft = soft0; AK.Water.on = true;
  raster.cell(n);
});
raster.save(out, 0.86);
