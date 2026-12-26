'use strict';
// node tests/browser-record.cjs — запись игры с телефона (debug/recorder.js): кнопка в паузе, окно с итогом, файл, который
// читает tools/recording.cjs, видео поля; а без ?record на чужом адресе её нет вовсе.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');
const { read } = require('../tools/recording.cjs');

withBrowser('record', '/index.html', async ({ base, tab, evaluate, ready, sleep, out }) => {
  const shot = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await tab.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const until = async (expr, what, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(50)) if (await evaluate(expr)) return; assert.fail(what); };
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await ready('/index.html');
  assert.deepEqual(await evaluate("[!!AK.Recorder, document.querySelectorAll('[data-record]').length]"), [false, 0], 'на чужом адресе записи нет');

  await evaluate("localStorage.setItem('brick-tide.coached', 'true')");
  await tab.send('Page.navigate', { url: base + '/index.html?record' }); await sleep(100); await ready('/index.html');
  await evaluate("AK.play('classic'); AK.G.input.fire = true");
  await until('AK.Recorder.summary()', 'кадры пишутся');
  await evaluate("document.getElementById('pause').click(); document.querySelector('#pauseMenu [data-record]').click()");
  await until("document.getElementById('recorder').open", 'окно открылось');
  await sleep(200);
  const box = await evaluate("(() => { const d = document.getElementById('recorder').getBoundingClientRect(), small = [...document.querySelectorAll('#recorder button')].filter(b => b.offsetHeight < 44).length; return { inside: d.left >= 0 && d.right <= innerWidth && d.top >= 0 && d.bottom <= innerHeight, small, labels: [...document.querySelectorAll('#recorder button')].map(b => b.textContent) }; })()");
  assert.ok(box.inside && !box.small, JSON.stringify(box));
  assert.ok(box.labels.includes('Скачать файл'), box.labels.join());
  await shot('record');

  const file = await evaluate("AK.Recorder.file(AK.Recorder.summary()).then(async f => ({ name: f.name, text: await f.text() }))");
  assert.match(file.name, /^brick-tide-\d{4}-\d\d-\d\d-\d{4}\.txt$/);
  const { text, head, cols } = read(file.text), n = head.frames;
  assert.match(text, /Кадров в секунду/);
  assert.match(text, /^(Звук: \d+ Гц, буфер \d+ мс; |Звука не было)/m);
  assert.ok(n >= 60 && cols.t.length === n, 'кадры в файле: ' + n);
  for (let i = 1; i < n; i++) assert.ok(cols.t[i] > cols.t[i - 1], 'время идёт вперёд');
  for (let i = 0; i < n; i++) assert.ok(cols.water[i] <= cols.update[i] + 0.2 && cols.draw[i] > 0, 'часть не дольше целого');
  const span = cols.t[n - 1] - cols.t[0], sum = cols.raw.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(span - sum) < span * 0.1, `кадры складываются во время игры: ${span} и ${sum}`);
  const what = new Set(head.events.map(e => e[1]));
  for (const k of ['level', 'picture', 'pause']) assert.ok(what.has(k), 'событие ' + k);
  assert.ok(head.shots.length > 1 && head.shots[0].length === head.shot.length, 'снимки поля подписаны');

  // Видео: идёт само после закрытия окна и готово, когда окно открыли снова
  if (box.labels.some(b => b.startsWith('Снять видео'))) {
    await evaluate("[...document.querySelectorAll('#recorder button')].find(b => b.textContent.startsWith('Снять видео')).click(); document.getElementById('resume').click()");
    assert.equal(await evaluate('AK.Recorder.video'), 'on');
    await sleep(1500);
    await evaluate('AK.Recorder.open()');
    const film = await evaluate('({ size: AK.Recorder.video.size, type: AK.Recorder.video.type })');
    assert.ok(film.size > 2000 && /^video\//.test(film.type), JSON.stringify(film));
  }
  await evaluate("document.getElementById('recorder').close(); [...document.querySelectorAll('#recorder button')].find(b => b.textContent === 'Показывать кадры на экране').click()");
  await evaluate("AK.G.paused && document.getElementById('resume').click()");
  await until("/к\\/с/.test(document.getElementById('recordHud').textContent)", 'числа на экране');
});
