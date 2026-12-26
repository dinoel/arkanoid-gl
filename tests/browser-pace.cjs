'use strict';
// node tests/browser-pace.cjs — ровный ход кадров (main.js, pace): время страницы тут подставное, обновления экрана идут так,
// как у настоящих телефонов. Игра должна сама перейти на кадр через обновление, если на экране 120 Гц не успевает, и не
// переходить, если успевает или экран сам сбавил частоту.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

// Обновления экрана выдаёт тест: tick(мс) — следующее через столько
const CLOCK = `(() => {
  let list = [], t = 0;
  window.requestAnimationFrame = fn => list.push(fn);
  window.cancelAnimationFrame = () => {};
  window.tick = ms => { t = t ? t + ms : performance.now(); const q = list; list = []; for (const fn of q) fn(t); return t; };
})()`;
// drive(n, how) — n обновлений; how(i, drawn) — сколько мс до следующего, drawn — рисовала ли игра в прошлом
const DRIVE = `(() => {
  const G = AK.G, step = G.update;
  let drawn = 0;
  window.dts = [];
  AK.Draw.frame = () => { drawn++; };
  G.update = function (dt) { dts.push(dt * 1000); for (const b of G.balls) Object.assign(b, { x: 300, y: 500, vx: 0, vy: -1 }); return step.call(this, dt); };
  window.drive = (n, how) => { dts.length = 0; let time = 0; for (let i = 0, was = 0; i < n; i++) { const ms = how(i, drawn > was); was = drawn; time += ms; tick(ms); } return { time, frames: dts.length, game: dts.reduce((a, b) => a + b, 0), dts: dts.slice(-20), pace: AK.R.pace, sky: AK.R.skyEvery }; };
  return true;
})()`;
const P = 1000 / 120, near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} и ${b}`);

withBrowser('pace', '/index.html', async ({ base, tab, evaluate, ready, sleep }) => {
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: true });
  await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
  const start = async (graphics, keep) => {
    await evaluate(`${keep ? '' : 'localStorage.clear();'} localStorage.setItem('brick-tide.coached', 'true'); localStorage.setItem('brick-tide.settings', JSON.stringify({ graphics: '${graphics}' }))`);
    await tab.send('Page.navigate', { url: base + '/index.html?record' });
    await sleep(100); await ready('/index.html');
    await evaluate(DRIVE);
    await evaluate("AK.R.warm = () => {}; AK.play('classic', { seed: 7, level: 5, score: 0, lives: 9 })");
    for (let i = 0; !await evaluate('(tick(16.7), dts.length > 2)'); i++) { assert.ok(i < 300, 'игра пошла'); await sleep(50); }
  };

  await start('high');
  // Экран 120 Гц, игра успевает: рисуем в каждом обновлении. Редкий сорванный кадр — не беда
  let r = await evaluate(`drive(1200, i => i % 40 ? ${P} : ${2 * P})`);
  assert.equal(r.pace, 0, 'успевает — 120'); assert.equal(r.frames, 1200);
  // Палец убрали — экран сам перешёл на 60, вернули — снова 120: качество и частота ни при чём
  r = await evaluate(`drive(1200, i => (i / 50 | 0) % 2 ? ${2 * P} : ${P})`);
  assert.equal(r.pace, 0, 'экран сам меняет частоту'); assert.equal(r.frames, 1200);

  // Не успевает: кадры через 1, 3, 1, 3 обновления. Мяч и тогда сдвигается поровну
  r = await evaluate(`drive(60, i => i % 2 ? ${3 * P} : ${P})`);
  assert.equal(r.pace, 0, 'сразу не решаем');
  for (const dt of r.dts) near(dt, 2 * P, 0.01, 'время игры ровное');
  r = await evaluate(`drive(400, i => i % 2 ? ${3 * P} : ${P})`);
  near(r.pace, 2 * P, 0.1, 'кадр через обновление');
  // Теперь обновления снова идут каждые 8 мс, а рисуем ровно через одно
  r = await evaluate(`drive(1200, () => ${P})`);
  assert.equal(r.frames, 600);
  for (const dt of r.dts) near(dt, 2 * P, 0.01, 'кадры ровные');
  near(r.game, r.time, 60, 'время игры не отстаёт');
  // на 60 и 90 Гц — в каждом
  assert.equal((await evaluate(`drive(300, () => ${2 * P})`)).frames, 300, '60 Гц');
  assert.ok((await evaluate('drive(300, () => 1000 / 90)')).frames >= 299, '90 Гц');
  // Запись игры видит те же кадры: пропуск — не остановка
  const s = await evaluate(`(() => { drive(1200, () => ${P}); const v = AK.Recorder.summary(); return { period: v.period, seconds: v.seconds, text: 0 }; })()`);
  assert.ok(s.seconds > 40, 'запись сложила всё время: ' + s.seconds);

  // Помнится до следующего запуска, а новый выбор графики начинает с начала
  await start('high', true);
  near(await evaluate('AK.R.pace'), 2 * P, 0.1, 'помнится');
  assert.equal((await evaluate(`drive(600, () => ${P})`)).frames, 300);
  await evaluate('AK.Settings.onQuality()');
  assert.equal((await evaluate(`drive(600, () => ${P})`)).frames, 600, 'графику выбрали заново');

  // Обычный экран, 60 Гц, и всё равно неровно: частоту делить некуда, встаёт живой фон
  await start('high');
  await evaluate('AK.R.weakGpu = true; AK.Settings.onQuality()');
  assert.ok((await evaluate(`drive(300, () => ${2 * P})`)).sky > 0);
  r = await evaluate(`drive(600, i => i % 4 ? ${2 * P} : ${4 * P})`);
  assert.deepEqual([r.pace, r.sky], [0, 0], 'фон стоит, частота та же');

  // Авто: сначала ровный ход, качество не трогаем
  await start('auto');
  await evaluate('AK.R.weakGpu = true; AK.R.software = false; AK.Settings.onQuality()');
  await evaluate(`drive(30, () => ${P})`);
  const look = "[AK.GI.quality, AK.R.giOn, AK.R.aa, document.getElementById('gl').width].join()", was = await evaluate(look);
  r = await evaluate(`drive(420, i => i % 2 ? ${3 * P} : ${P})`);
  near(r.pace, 2 * P, 0.1, 'авто: кадр через обновление');
  assert.equal(await evaluate(look), was, 'авто: картинка та же');
});
