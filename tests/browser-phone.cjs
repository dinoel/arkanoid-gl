'use strict';
// node tests/browser-phone.cjs — the game as played on a phone: layout, touches, pause menu, turning the screen,
// a lost WebGL context, and browser shortcuts on a desktop (see browser-launch.cjs). Drawing is off where only
// the input matters: software WebGL renders a frame or two a second.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('phone', '/index.html', async ({ tab, evaluate, ready, sleep, out }) => {
  const size = (width, height) => tab.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: true,
    screenOrientation: width < height ? { type: 'portraitPrimary', angle: 0 } : { type: 'landscapePrimary', angle: 90 },
  });
  const touch = (type, ...points) => tab.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id = 1]) => ({ x, y, id })) });
  const tap = async (x, y) => { await touch('touchStart', [x, y]); await touch('touchEnd'); };
  const middle = id => evaluate(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const press = async id => { await tap(...await middle(id)); await sleep(80); };
  const shown = id => evaluate(`document.getElementById('${id}').checkVisibility({ visibilityProperty: true })`);
  const game = expr => evaluate(`AK.G.${expr}`);
  async function until(expr, what, ms = 8000) {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(40)) if (await evaluate(expr)) return;
    assert.fail(what);
  }

  await ready('/index.html');
  await size(390, 844);
  await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');

  // ---- Первый заход и место поля ----
  assert.ok(await game('state') === 'serve' && !await shown('overlay'), 'впервые — сразу игра, без меню');
  assert.ok(await shown('pad'), 'с подсказкой, что делать');
  await evaluate('window.draw = AK.Draw.frame; AK.Draw.frame = () => {}');
  await evaluate("AK.play('classic', { seed: 7, level: 1, score: 0, lives: 3 })");
  const box = await evaluate("(() => { const r = document.getElementById('wrap').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, w: innerWidth, h: innerHeight }; })()");
  assert.ok(box.top >= 10 && box.h - box.bottom > 200, 'поле прижато к верху, под ним место для пальца: ' + JSON.stringify(box));
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'ничего не торчит за экран');
  // сцена — во весь экран: сверху небо с тонкой строкой счёта, снизу вода до дна; картина дна загрузилась
  const scene = await evaluate(`(() => { const r = document.getElementById('gl').getBoundingClientRect(), h = document.getElementById('hud').getBoundingClientRect(), k = innerWidth / 720;
    return { gl: [r.left, r.top, r.right, r.bottom].map(Math.round), hud: h.height, ratio: document.getElementById('gl').height / document.getElementById('gl').width,
      top: AK.R.top * k + ${box.top}, floor: AK.Water.floor * k + ${box.top}, deep: AK.Deep.depth }; })()`);
  assert.deepEqual(scene.gl, [0, 0, 390, 844], 'холст закрывает экран');
  assert.ok(scene.hud >= 44 && scene.hud <= 60, 'счёт — одной строкой: ' + scene.hud);
  assert.ok(Math.abs(scene.top) < 1 && Math.abs(scene.floor - 844) < 1.5 && scene.deep > 300, 'небо до верха, дно у нижнего края: ' + JSON.stringify(scene));
  assert.ok(Math.abs(scene.ratio - 844 / 390) < 0.01, 'картинка не сплющена');
  await until('AK.R.reefReady()', 'картина дна загрузилась');
  const small = await evaluate(`['score', 'level', 'lives', 'combo', 'powers', 'bannerSub', 'padTip'].filter(id => parseFloat(getComputedStyle(document.getElementById(id)).fontSize) < 15)`);
  assert.deepEqual(small, [], 'надписи в игре не мельче 15 px');
  assert.ok(await game('balls[0].r') > 8 && await game('paddle.r') > 11, 'мяч и ракетка на телефоне крупные');
  // работы телефону поменьше: свет на маленьком экране — средний и при высокой графике, звук — с запасом в буфере, на
  // Android — в 32 кГц
  assert.deepEqual(await evaluate("(() => { AK.S.graphics = 'high'; AK.Settings.onQuality(); const q = AK.GI.quality; AK.S.graphics = 'auto'; AK.Settings.onQuality(); return [q, AK.R.giAvailable]; })()"), ['medium', true]);
  assert.deepEqual(await evaluate(`(() => {
    const ua = navigator.userAgent, was = window.AudioContext, asked = [];
    window.AudioContext = function (o) { asked.push(o); throw new Error('хватит'); };
    try { for (const s of ['Android 14; Mobile', 'iPhone OS 18_0']) { Object.defineProperty(navigator, 'userAgent', { value: s, configurable: true }); try { AK.A.init(); } catch (_) { /* звука тут не нужно */ } } }
    finally { window.AudioContext = was; delete navigator.userAgent; }
    return [ua === navigator.userAgent, AK.A.ctx ? 'уже играет' : asked.filter(Boolean).map(o => [o.sampleRate || 0, o.latencyHint])];
  })()`), [true, [[32000, 0.04], [0, 0.04]]]);
  // длинный счёт, комбо и запас жизней помещаются в строку
  await evaluate('void Object.assign(AK.G, { score: 1284500, combo: 28, lives: 5 })');
  // счёт обновится со следующим кадром, а он на медленной машине может идти дольше 0,2 с
  await until("document.getElementById('lives').textContent === '◆×5'", 'пять жизней — числом');
  const row = await evaluate(`['score', 'combo', 'level', 'lives', 'pause'].map(id => {
    const r = document.createRange(); r.selectNodeContents(document.getElementById(id));
    const b = r.getBoundingClientRect(); return [id, Math.round(b.left), Math.round(b.right)];
  })`);
  row.forEach(([id, left, right], i) => assert.ok(left >= (i ? row[i - 1][2] : 0) && right <= 390, id + ' на своём месте: ' + JSON.stringify(row)));
  await evaluate('void Object.assign(AK.G, { score: 0, combo: 0, lives: 3 })');

  // ---- Полный экран ----
  const full = () => evaluate('AK.Full.on');
  assert.ok(await evaluate('AK.Full.can && !AK.Full.want') && !await full(), 'сам по себе экран не разворачивается');
  await evaluate("document.getElementById('toMenu').click()"); await until("document.getElementById('fullBtn').checkVisibility()", 'значок в углу меню');
  assert.ok(await evaluate("(() => { const r = document.getElementById('fullBtn').getBoundingClientRect(); return r.width >= 48 && r.height >= 48 && r.right <= innerWidth && r.top >= 0; })()"), 'под палец');
  await press('fullBtn'); await until('AK.Full.on', 'развернулась по касанию');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('brick-tide.settings')).full"), true, 'выбор запомнен');
  await evaluate("AK.play('classic', { seed: 7, level: 1, score: 0, lives: 3 })");
  await evaluate('document.exitFullscreen()'); await until('!AK.Full.on && AK.G.paused', 'выбросило жестом — игра на паузе');
  await press('resume'); await until('AK.Full.on && !AK.Full.going && !AK.G.paused', 'продолжили — снова во весь экран');
  await press('pause'); await until('AK.G.paused', 'пауза'); await press('fullToggle'); await until('!AK.Full.on && !AK.Full.want', 'выключили строкой в паузе');
  assert.equal(await evaluate("document.getElementById('fullState').textContent"), await evaluate("AK.T('off')"));
  await press('resume'); await until('!AK.G.paused', 'играем дальше'); await sleep(500); assert.ok(!await full(), 'выключено — значит выключено');
  // на чужой странице полный экран даёт портал, а не мы
  assert.equal(await evaluate(`new Promise(done => { const f = document.createElement('iframe'); f.allow = 'fullscreen'; f.srcdoc = '<script>window.AK = { S: {}, Settings: {} }</scr' + 'ipt><script src="js/fullscreen.js"></scr' + 'ipt>';
    f.onload = () => { const can = [f.contentDocument.fullscreenEnabled, f.contentWindow.AK.Full.can]; f.remove(); done(can.join()); }; document.body.append(f); })`), 'true,false');
  await evaluate("AK.play('classic', { seed: 7, level: 1, score: 0, lives: 3 })");

  // ---- Палец под полем ----
  const y = Math.round((box.bottom + box.h) / 2);
  await until("AK.G.state === 'serve' && AK.G.levelTime >= 0 && AK.G.bricks.every(k => k.alive)", 'уровень собран');
  await sleep(1600);
  await touch('touchStart', [300, y]);
  await touch('touchMove', [98, y]);
  await until('Math.abs(AK.G.paddle.x - 98 / 390 * 720) < 25', 'ракетка пришла под палец');
  assert.equal(await game('state'), 'serve', 'палец, который ведёт ракетку, мяч не пускает');
  await touch('touchEnd');
  await until("AK.G.state === 'play'", 'отпустил палец — мяч полетел');
  await touch('touchStart', [195, y]); await sleep(300);
  assert.equal(await game('magnet'), 0, 'одним пальцем магнит не включается');
  await evaluate('Object.assign(AK.G.balls[0], { x: 360, y: 500, vx: 60, vy: -400 })');
  await touch('touchStart', [195, y], [60, y, 2]);
  await until('AK.G.magnet > 0.5', 'второй палец — магнит');
  await touch('touchEnd');

  // ---- Прицел: точка поля под пальцем не сбивается от того, что холст выше поля ----
  await evaluate('AK.playPuzzle(0)');
  await until("AK.G.state === 'serve' && AK.G.focus && AK.G.balls[0]", 'головоломка началась');
  await sleep(600);
  const at = await evaluate("(() => { const b = AK.G.balls[0]; window.pointed = null; const was = AK.Focus.point; AK.Focus.point = (aim, x, y) => { window.pointed = [x, y]; return was(aim, x, y); }; return [b.x, b.y]; })()");
  const px = 390 / 720;
  await touch('touchStart', [200 * px, box.top + 400 * px]); await sleep(150);
  const got = await evaluate('window.pointed');
  assert.ok(got && Math.abs(got[0] - 200) < 3 && Math.abs(got[1] - 400) < 3, 'прицел в точке под пальцем: ' + JSON.stringify([got, at]));
  await touch('touchEnd'); await sleep(100);
  await evaluate('AK.playPuzzle(0)'); await sleep(600);
  await touch('touchStart', [300, y]); await sleep(150);
  assert.ok(!await evaluate('!!AK.G.focus.aim'), 'касание дна прицел не включает');
  await touch('touchEnd');
  await evaluate("AK.play('classic', { seed: 7, level: 1, score: 0, lives: 3 })");
  await until("AK.G.state === 'serve' && AK.G.levelTime >= 0", 'снова обычный уровень');
  await sleep(1600);

  // ---- Пауза и меню ----
  await touch('touchStart', [195, y]);
  await touch('touchStart', [195, y], [...await middle('pause'), 2]); await sleep(80);
  await touch('touchEnd');
  assert.ok(await game('paused') && await shown('pauseMenu'), 'пауза вторым пальцем');
  const music = await evaluate('AK.A.musicOn');
  await press('musicToggle');
  assert.equal(await evaluate('AK.A.musicOn'), !music);
  await press('musicToggle');
  await press('pauseOptions');
  assert.ok(await shown('settings'), 'настройки из паузы');
  await press('closeSettings');
  await press('resume');
  assert.ok(!await game('paused') && !await shown('pauseMenu'), 'продолжили');
  await size(844, 390);
  await until('AK.G.paused', 'повернули телефон — пауза');
  assert.ok(await evaluate("document.body.classList.contains('wide')"), 'лёжа счёт сбоку');
  assert.deepEqual(await evaluate('[AK.Deep.depth, AK.Water.floor, AK.R.top, AK.R.bottom, AK.R.deep]'), [0, 960, 0, 960, false], 'и холст — ровно поле');

  // ---- Лёжа: палец сбоку от поля ведёт ракетку за собой, а не притягивает её к краю ----
  await press('resume');
  await evaluate("Object.assign(AK.G.balls[0], { x: 360, y: 500, vx: 60, vy: -400 })");
  // после пальца в портрете ракетка ещё доезжает до его места, на медленной машине — долго
  await until('Math.abs(AK.G.input.x - AK.G.paddle.x) < 0.5', 'ракетка доехала');
  const from = await game('paddle.x');
  await touch('touchStart', [780, 250]); await sleep(150);
  const now = await game('paddle.x');
  assert.ok(Math.abs(now - from) < 5, `от касания ракетка не прыгает: ${from} → ${now}`);
  await touch('touchMove', [760, 250]);
  await until(`AK.G.paddle.x < ${from - 20}`, 'повела влево');
  await touch('touchEnd');
  await press('pause');
  await evaluate('AK.G.score = 4321');
  await press('toMenu');
  assert.ok(await shown('overlay'), 'вышли в меню');
  assert.equal(await evaluate("localStorage.getItem('brick-tide.classicBest')"), '4321', 'рекорд сохранён');
  await tap(422, 380); await sleep(80);
  assert.ok(await shown('overlay'), 'касание мимо кнопок не начинает игру');

  // ---- Браузер отнял видеокарту ----
  await size(390, 844); await sleep(150);
  await press('goClassic');
  await evaluate("AK.Draw.frame = window.draw; window.lose = document.getElementById('gl').getContext('webgl2').getExtension('WEBGL_lose_context'); lose.loseContext()");
  await until("document.body.classList.contains('lost')", 'потеря замечена');
  assert.ok(await game('paused') && await shown('err') && !await shown('gl'), 'вместо белого экрана — сообщение и пауза');
  await evaluate('lose.restoreContext()');
  await until('AK.R.ok && !document.body.classList.contains("lost")', 'графика вернулась', 20000);
  await press('resume');
  await sleep(1000);
  const lit = await evaluate(`(() => {
    const gl = document.getElementById('gl').getContext('webgl2');
    AK.Draw.frame(1 / 60); // буфер экрана живёт только до конца кадра
    const px = new Uint8Array(4 * 64), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    let n = 0;
    for (let i = 0; i < 40; i++) {
      gl.readPixels(Math.floor(w * (0.1 + 0.02 * i)), Math.floor(h * 0.8), 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, px);
      n += px[0] + px[1] + px[2] > 30 && px[0] + px[1] + px[2] < 740;
    }
    return { n, error: gl.getError() };
  })()`);
  assert.equal(lit.error, 0, 'рисует без ошибок');
  assert.ok(lit.n > 10, 'на поле снова есть картинка: ' + lit.n);
  // дно вернулось вместе с видеокартой: у песка картина пёстрая, а не ровная тёмная вода
  await sleep(1000);
  const sand = await evaluate(`(() => {
    const gl = document.getElementById('gl').getContext('webgl2'), w = gl.drawingBufferWidth, px = new Uint8Array(4 * w), seen = new Set();
    AK.Draw.frame(1 / 60);
    gl.readPixels(0, Math.round(w * 0.12), w, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0; i < px.length; i += 4) seen.add((px[i] >> 4) * 256 + (px[i + 1] >> 4) * 16 + (px[i + 2] >> 4));
    return { colors: seen.size, error: gl.getError() };
  })()`);
  assert.ok(sand.colors > 25 && !sand.error, 'кораллы видны: ' + JSON.stringify(sand));
  const shot = await tab.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'phone-restored.png'), Buffer.from(shot.data, 'base64'));

  // ---- Клавиши ----
  await evaluate('AK.Draw.frame = () => {}');
  const state = () => evaluate('[AK.G.paused, AK.A.musicOn, AK.Settings.open].join()');
  const was = await state();
  await evaluate(`for (const code of ['KeyM', 'KeyP', 'KeyO']) dispatchEvent(new KeyboardEvent('keydown', { code, ctrlKey: true }))`);
  assert.equal(await state(), was, 'сочетания с Ctrl — для браузера');
  await evaluate("for (let i = 0; i < 6; i++) dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', repeat: i > 0 }))");
  assert.ok(await game('paused'), 'удержание P ставит паузу один раз');

  assert.equal(tab.events.length, 0, JSON.stringify(tab.events));
  console.log('PASS: phone layout, touches, magnet, pause menu, turning, lost context, shortcuts.');
}).catch(e => { console.error(e); process.exitCode = 1; });
