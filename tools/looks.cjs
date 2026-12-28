'use strict';
// Виды ракетки для страницы нашивок: art/paddles.webp — клетки в ряд, порядок — как в NAMES (js/looks.js). Рисует сама
// игра, только без видеокарты (raster.cjs).
//   node tools/looks.cjs [файл] [ширина клетки]
const path = require('node:path');
const raster = require('./raster.cjs');
const { game } = require('../tests/headless.cjs');
const [out = path.resolve(__dirname, '../art/paddles.webp'), CW = 330] = process.argv.slice(2);
const cw = +CW, { Looks } = game(1, { R: raster.R });
const { W } = raster.sheet(cw, Math.round(cw * 0.32), Looks.NAMES.length);
raster.view(0, 0, W / 124);
Looks.NAMES.forEach((name, n) => {
  raster.clear();
  // без отсвета на воде: на ткани его не бывает
  const g = { paddle: { x: 0, y: 0, hw: 48, r: 11, flash: 0 }, balls: [{ x: -14, y: -90 }] }, soft = raster.R.soft;
  let first = true;
  raster.R.soft = (...a) => { if (!first) soft(...a); first = false; };
  Looks.draw(n, g, 1.35);
  raster.R.soft = soft;
  raster.cell(n);
});
raster.save(out, 0.88);
