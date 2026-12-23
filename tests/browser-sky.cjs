'use strict';
// node tests/browser-sky.cjs — живой фон (js/sky.js): море и пламя движутся, скалы стоят; без видеокарты, при
// «уменьшить движение» и после потери WebGL на странице остаётся неподвижная картина.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('sky', '/index.html', async ({ tab, evaluate, ready, sleep, out }) => {
  async function until(expr, what, ms = 15000) {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(40)) if (await evaluate(expr)) return;
    assert.fail(what);
  }
  const living = () => evaluate("document.body.classList.contains('living')");
  const visible = id => evaluate(`getComputedStyle(document.getElementById('${id}')).visibility === 'visible'`);
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 400, deviceScaleFactor: 1, mobile: false });
  await ready('/index.html');
  await evaluate("localStorage.setItem('brick-tide.coached', 'true')"); // откроется меню
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');

  // ---- Рисует процессор: фон стоит ----
  assert.ok(await evaluate('AK.R.software'), 'в тесте видеокарты нет');
  await sleep(300);
  assert.ok(!await living() && await visible('sky') && !await visible('live'), 'без видеокарты — картина');

  // ---- Как с видеокартой ----
  await evaluate("AK.Sky.patient = true; AK.R.software = false; AK.Sky.init(document.getElementById('live'))");
  await until("document.body.classList.contains('living')", 'фон ожил');
  assert.ok(!await visible('sky') && await visible('live'));
  // средняя разница двух моментов в разных местах картины (доли ширины и высоты)
  const moved = await evaluate(`(() => {
    const c = document.createElement('canvas'); c.width = 800; c.height = 400;
    const gl = c.getContext('webgl2'), P = AK.Sky.painter(gl), clock = AK.Sky.time;
    const shot = t => { AK.Sky.time = () => t; P.draw(null, 800, 400, [0, 0, 1, 1], { up: true, fly: true });
      const b = new Uint8Array(800 * 400 * 4); gl.readPixels(0, 0, 800, 400, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    const a = shot(6), b = shot(7.5);
    AK.Sky.time = clock;
    const diff = ([x, y, w, h]) => {
      let s = 0, n = 0;
      for (let j = Math.round((1 - y - h) * 400); j < Math.round((1 - y) * 400); j++) for (let i = Math.round(x * 800); i < Math.round((x + w) * 800); i++)
        for (let k = 0; k < 3; k++) { s += Math.abs(a[(j * 800 + i) * 4 + k] - b[(j * 800 + i) * 4 + k]); n++; }
      return s / n;
    };
    return { sea: diff([0.3, 0.85, 0.4, 0.14]), flame: diff([0.77, 0.45, 0.02, 0.06]), aurora: diff([0.22, 0.05, 0.08, 0.06]), rock: diff([0.115, 0.6, 0.012, 0.05]), error: gl.getError() };
  })()`);
  assert.equal(moved.error, 0);
  assert.ok(moved.sea > 3 && moved.flame > 3 && moved.aurora > 2, 'море, пламя и сияние движутся: ' + JSON.stringify(moved));
  assert.ok(moved.rock < 0.5, 'скалы стоят: ' + JSON.stringify(moved));
  fs.writeFileSync(path.join(out, 'sky-menu.png'), Buffer.from((await tab.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

  // ---- Меню тормозит: сначала холст меньше, потом фон замирает ----
  const tired = await evaluate(`(() => {
    const S = AK.Sky, got = []; let t = performance.now(); S.patient = false;
    const run = ms => { for (let i = 0; i < 125; i++) S.frame(t += ms, { fps: 0.001 }); got.push(S.tired); };
    run(17); run(34); run(60); run(60);
    S.patient = true; S.tired = 0; return got;
  })()`);
  assert.deepEqual(tired, [0, 0, 1, 2]);

  // ---- В игре: та же панорама за полем ----
  // графика не «авто»: иначе она заметит, что рисует процессор, и остановит фон
  await evaluate("AK.S.graphics = 'high'; AK.R.skyEvery = 1; AK.play('classic', { seed: 7, level: 1, score: 0, lives: 3 })");
  await sleep(1500);
  assert.ok(await living(), 'по краям от поля фон живёт и в игре');
  assert.equal(await evaluate("AK.Draw.frame(AK.G.time), document.getElementById('gl').getContext('webgl2').getError()"), 0, 'поле рисуется без ошибок WebGL');

  // ---- Потеря WebGL ----
  await evaluate("window.lose = document.getElementById('live').getContext('webgl2').getExtension('WEBGL_lose_context'); lose.loseContext()");
  await until("!document.body.classList.contains('living')", 'вернулась картина');
  assert.ok(await visible('sky'));
  await evaluate('lose.restoreContext()');
  await until("document.body.classList.contains('living')", 'фон снова жив');

  // ---- Видеокарта не успевает: фон замирает, а после поворота экрана на его месте картина ----
  await evaluate('AK.R.skyEvery = 0'); await sleep(200);
  assert.ok(await living(), 'замер на последнем кадре');
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 1, mobile: false });
  await until("!document.body.classList.contains('living')", 'после поворота — картина');
  await evaluate('AK.R.skyEvery = 1');
  await until("document.body.classList.contains('living')", 'фон снова жив');

  // ---- «Уменьшить движение» в системе ----
  await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await until("!document.body.classList.contains('living')", 'просили меньше движения — фон стоит');
  assert.equal(tab.events.length, 0, JSON.stringify(tab.events));
  console.log('PASS: living backdrop moves, rocks stand still, field, lost context, slow GPU, reduced motion, no GPU.');
}).catch(e => { console.error(e); process.exitCode = 1; });
