'use strict';
// node tests/browser-keepup.cjs — успевает ли видеокарта (main.js, «Качество под видеокарту»). Видеокарта тут подставная и
// ведёт себя как встроенная Iris Xe ноутбука с экраном ×2, с которого пришла запись 31.12.2026: время кадра зависит от числа
// точек и света, нагревшись она рисует в полтора раза дольше, а кадр, который не успел, ждёт следующего обновления экрана.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

const FAKE = `(() => {
  const P = WebGL2RenderingContext.prototype, param = P.getParameter, ctx = HTMLCanvasElement.prototype.getContext;
  P.getParameter = function (x) { return x === 37446 ? 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)' : param.call(this, x); };
  HTMLCanvasElement.prototype.getContext = function (t, o) { return ctx.call(this, t, o && { ...o, failIfMajorPerformanceCaveat: false }); };
  let list = [], t = performance.now(), left = 0;
  window.requestAnimationFrame = fn => list.push(fn);
  window.cancelAnimationFrame = () => {};
  window.heat = 1; window.scene = 1; window.still = false;
  // Кадр: 1,5 мс постоянных, 4 мс на миллион точек, свет — 2,6 мс высокий и 1,6 средний (вдвое, если каждый кадр)
  window.cost = () => {
    const c = document.getElementById('gl'), q = AK.R.giOn ? (AK.GI.quality === 'high' ? 2.6 : AK.GI.quality === 'medium' ? 1.6 : 0.9) * (AK.R.giEvery > 1 ? 1 : 2) : 0;
    return heat * scene * (1.5 + 4 * c.width * c.height / 1e6 + q);
  };
  const HZ = 1000 / 60;
  // n обновлений экрана; что рисовалось дольше обновления, занимает и следующее
  window.run = n => {
    let late = 0, frames = 0;
    for (let i = 0; i < n; i++) {
      const ms = cost(), span = still ? HZ : Math.max(HZ, Math.ceil((ms * 0.98 + left) / HZ - 0.02) * HZ);
      left = still ? 0 : Math.max(0, ms + left - span);
      if (AK.R.gpu) AK.R.gpu.frame = ms;
      t += span; frames++; if (span > HZ * 1.5) late++;
      const q = list; list = []; for (const fn of q) fn(t);
    }
    return { late, frames, ...look() };
  };
  window.look = () => ({ w: document.getElementById('gl').width, light: AK.R.giOn ? AK.GI.quality : 'off', every: AK.R.giEvery, sky: AK.R.skyEvery, ms: +cost().toFixed(1) });
})()`;
const auto = "JSON.parse(localStorage.getItem('brick-tide.auto') || 'null')";

withBrowser('keepup', '/index.html', async ({ base, tab, evaluate, ready, sleep }) => {
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 1874, height: 922, deviceScaleFactor: 2, mobile: false });
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE });
  // Страница с начала; keep — с тем, что запомнилось; auto — что лежало в памяти от прежней версии
  const start = async (graphics, { keep = false, old = null } = {}) => {
    await evaluate(`${keep ? '' : 'localStorage.clear();'} localStorage.setItem('brick-tide.coached', 'true'); localStorage.setItem('brick-tide.settings', JSON.stringify({ graphics: '${graphics}' }));
      ${old ? `localStorage.setItem('brick-tide.auto', '${JSON.stringify(old)}');` : ''}`);
    await tab.send('Page.navigate', { url: base + '/index.html' });
    await sleep(100); await ready('/index.html');
    // Рисовать по-настоящему незачем: проверяем решения, а не картинку. Мяч стоит на ракетке
    await evaluate(`(() => { const { R, G } = AK; R.settle(); R.gpu = { frame: 0, gi: 0 }; R.warm = () => {}; AK.Draw.frame = () => {}; AK.Sky.frame = () => {}; G.update = () => {}; run(3); AK.Settings.onQuality(${keep}); AK.play('classic', { seed: 7, level: 1, score: 0, lives: 9 }); run(4); return R.weakGpu; })()`);
  };
  const run = n => evaluate(`run(${n})`), full = 1382;

  // Выбрано «высокое»: свет высокий, а точек столько, сколько тянет видеокарта, — и ни одного опоздавшего кадра
  await start('high');
  let r = await run(600);
  assert.equal(r.light, 'high'); assert.equal(r.every, 2);
  assert.ok(r.w >= full * 0.74 && r.w < full, 'чётче обычного экрана, но не вдвое: ' + r.w);
  assert.ok(r.ms < 16.7 * 0.75, 'с запасом: ' + r.ms); assert.equal(r.late, 0);
  assert.ok(r.sky > 0, 'живой фон остался');
  // Ноутбук нагрелся: кадр дольше в полтора раза. Пара секунд — и снова ровно
  await evaluate('heat = 1.55');
  await run(200);
  r = await run(600);
  assert.equal(r.late, 0, 'горячий: ' + JSON.stringify(r)); assert.ok(r.light !== 'off' && r.w >= full * 0.49);
  const hot = r.w;

  // Свежая видеокарта, которой хватает и на полную чёткость: поднимаемся до выбранного и там стоим
  await start('high');
  await evaluate('heat = 0.5');
  r = await run(1500);
  assert.equal(r.w, full, 'полная чёткость: ' + JSON.stringify(r)); assert.equal(r.late, 0);
  // Не вверх-вниз: ступень, где не успели, до конца игры закрыта
  await evaluate('heat = 1.2');
  await run(300);
  const low = (await run(5)).w;
  assert.ok(low < full);
  await evaluate('heat = 0.5');
  assert.ok((await run(2500)).w < full, 'на закрытую ступень не возвращаемся');

  // У босса и в бальном зале своё качество; вернулись к кирпичам — прежнее
  await start('high');
  const field = (await run(400)).w;
  await evaluate("AK.play('classic', { seed: 7, level: 4, score: 0, lives: 9 }); run(4); scene = 1.6");
  assert.ok(await evaluate('!!AK.G.boss'));
  await run(200);
  const boss = await run(300);
  assert.ok(boss.w < field && !boss.late, 'босс тяжелее: ' + JSON.stringify(boss));
  await evaluate("scene = 1; AK.play('classic', { seed: 7, level: 5, score: 0, lives: 9 })");
  assert.equal((await run(4)).w, field, 'у кирпичей чёткость прежняя, и сразу');
  await evaluate("scene = 1.6; AK.play('classic', { seed: 7, level: 8, score: 0, lives: 9 })");
  r = await run(4);
  assert.ok(await evaluate('!!AK.G.boss'));
  assert.equal(r.w, boss.w, 'и у следующего босса сразу то, что подобрано');

  // Помнится до следующего раза — и для выбранного вручную; другая графика начинает с начала
  assert.equal(await evaluate(`${auto}.for`), 'high');
  await start('high', { keep: true });
  assert.equal((await run(4)).w, field);
  await evaluate("AK.play('classic', { seed: 7, level: 4, score: 0, lives: 9 })");
  assert.equal((await run(4)).w, boss.w, 'босс — тоже');

  // «Авто» от прежней версии застряло без света — забываем; дальше свет есть и всё успевает
  await start('auto', { old: { v: 3, gpu: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)', sw: false, lvl: 6, ceil: 5 } });
  r = await run(4);
  assert.equal(r.light, 'medium');
  r = await run(1500);
  assert.ok(r.w >= full * 0.62 && r.light !== 'off' && !r.late, 'авто: ' + JSON.stringify(r));

  // Замера нет (Firefox, телефоны): выбранное вручную не трогаем
  await start('high');
  await evaluate('AK.R.gpu = null; AK.Settings.onQuality()');
  await evaluate('heat = 1.5');
  assert.equal((await run(900)).w, full, 'без замера — как выбрано');
  console.log('PASS keepup: чёткость под видеокарту, нагрев, босс отдельно, память, авто не застревает; ' + JSON.stringify({ field, boss: boss.w, hot }));
});
