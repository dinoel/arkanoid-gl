'use strict';
// node tests/browser-poki.cjs — игра внутри портала Poki (SDK подставной, poki-mock.js): порядок событий, реклама,
// вторая попытка, продолжение с сохранённого уровня, окна 16:9, язык и отсутствие чужих запросов в сеть.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');
const PAGE = process.argv[2] || '/index.html'; // можно проверить и готовую сборку: /dist/poki/index.html
const sdk = fs.readFileSync(path.join(__dirname, 'poki-mock.js'), 'utf8') + "\npoki.lang = localStorage.getItem('test.lang');";

withBrowser('poki', PAGE, async ({ base, tab, evaluate, ready, sleep, out }) => {
  const size = (width, height) => tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const mouse = (type, x, y) => tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  const click = async (x, y) => { await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); await sleep(60); };
  const press = async id => click(...await evaluate(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`));
  const key = async code => { await evaluate(`for (const t of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(t, { code: '${code}', key: '${code}', bubbles: true, cancelable: true }))`); await sleep(60); };
  const shown = id => evaluate(`document.getElementById('${id}').checkVisibility({ visibilityProperty: true })`);
  const game = expr => evaluate(`AK.G.${expr}`);
  // События с прошлого раза; measure — отдельно
  let seen = 0;
  const log = async (measure = false) => {
    const all = await evaluate('poki.log'), fresh = all.slice(seen);
    seen = all.length;
    return fresh.filter(e => e.startsWith('measure') === measure).map(e => e.replace('measure ', ''));
  };
  async function until(expr, what, ms = 8000) {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(30)) if (await evaluate(expr)) return;
    assert.fail(what + ': ' + await evaluate(`JSON.stringify({ state: AK.G.state, paused: AK.G.paused, demo: AK.G.demo, lives: AK.G.lives, level: AK.G.level, t: AK.G.time, balls: AK.G.balls.map(b => [b.x | 0, b.y | 0, b.stuck, !!b.grip]),
      screen: overlay.dataset.screen, hidden: overlay.className, body: document.body.className, gl: AK.R.ok, now: performance.now() | 0, log: window.poki?.log.slice(-6) })`));
  }
  const still = () => evaluate('AK.Draw.frame = () => {}'); // рисунок здесь не нужен, а программный WebGL медленный

  await size(836, 470);
  await ready(PAGE); await still();

  // ---- Первый заход: сразу игра, но для Poki она начинается с первого нажатия ----
  await sleep(300);
  assert.deepEqual(await log(), ['init', 'loaded'], 'до первого нажатия игра не началась');
  assert.ok(await game('state') === 'serve' && !await shown('overlay') && await shown('pad'), 'на экране первый уровень и подсказка');
  await until('AK.G.levelTime > 1.5', 'уровень собран');
  await click(80, 300);
  assert.equal(await game('state'), 'play', 'щелчок сбоку от поля тоже пускает мяч');
  assert.deepEqual(await log(), ['start']);

  // ---- Пауза и реклама ----
  await key('KeyP');
  assert.deepEqual(await log(), ['stop']);
  await evaluate('poki.ad = 60000'); // закончим сами: по часам она на медленной машине кончалась раньше, чем нажата «пауза»
  await press('resume');
  await until('poki.showing', 'реклама пошла');
  const time = await game('levelTime');
  await sleep(150);
  await until("poki.showing && AK.A.ctx.state === 'suspended'", 'в рекламе звука нет'); // засыпает не сразу
  await key('KeyP'); await key('Space'); await click(400, 300);
  assert.equal(await game('levelTime'), time, 'игра стоит');
  assert.ok(await evaluate('poki.showing'), 'реклама ещё идёт');
  await evaluate('poki.skip()');
  await until('!AK.G.paused', 'после рекламы игра идёт');
  await until("AK.A.ctx.state === 'running'", 'звук вернулся');
  assert.deepEqual(await log(), ['commercial', 'commercial end', 'start']);
  await evaluate('poki.ad = 0');

  // ---- Звук пропал посреди игры (звонок, свёрнутая вкладка): игра будит его сама, без касания ----
  await evaluate('AK.A.ctx.suspend()');
  await until("AK.A.ctx.state === 'running'", 'звук проснулся сам');
  // телефон уверяет, что звук идёт, а часы его стоят
  await evaluate("(() => { const c = AK.A.ctx, s = c.suspend; window.naps = 0; Object.defineProperty(c, 'currentTime', { get: () => 5, configurable: true }); c.suspend = function () { naps++; return s.call(this); }; })()");
  await until('naps > 0', 'звук перезапущен');
  await evaluate('delete AK.A.ctx.currentTime; delete AK.A.ctx.suspend');
  await until("AK.A.ctx.state === 'running'", 'и снова идёт');

  // ---- Уровень пройден: перерыв, потом следующий ----
  await evaluate("for (const k of AK.G.bricks) k.alive = false");
  await until('AK.G.level === 2', 'следующий уровень', 15000);
  await sleep(100);
  const all = (await evaluate('poki.log')).slice(seen);
  assert.deepEqual(await log(), ['stop', 'commercial', 'commercial end', 'start']);
  assert.deepEqual(all.filter(e => e.startsWith('measure')), ['measure level 1 complete', 'measure level 2 start']);

  // ---- Конец игры и вторая попытка ----
  const die = async () => { // мяч — глубже, чем ныряет рыбка-вратарь: иначе она, бывает, спасает его
    await evaluate("Object.assign(AK.G, { lives: 1, state: 'play' }); Object.assign(AK.G.balls[0], { stuck: false, x: 60, y: 1100, vy: 500 })");
    // метка экрана остаётся и у скрытого меню, так что ждём, пока оно покажется: кадр на медленной машине идёт дольше секунды
    await until("overlay.dataset.screen === 'over' && !overlay.classList.contains('hidden')", 'игра окончена');
    await sleep(750);
  };
  await evaluate('AK.G.score = 5000');
  await die();
  assert.deepEqual(await log(), ['stop'], 'после конца игры рекламы нет');
  assert.deepEqual([await shown('gl'), await shown('hud'), await evaluate("overWhy.textContent")], [true, false, 'The last ball fell into the sea'], 'поле видно под надписями');
  const went = await game('time');
  await until(`AK.G.time > ${went} + 0.1`, 'и море на нём живёт');
  await evaluate('poki.watched = false');
  await press('revive');
  assert.ok(!await shown('revive') && await shown('again'), 'не досмотрел — награды нет, обычная кнопка на месте');
  await press('again');
  assert.deepEqual([await game('level'), await game('score'), await game('lives')], [2, 0, 3], 'тот же уровень заново');
  assert.deepEqual(await log(), ['rewarded', 'rewarded end', 'commercial', 'commercial end', 'start']);
  await evaluate('poki.watched = true; AK.G.score = 5000');
  await die(); await log();
  const box = id => evaluate(`(r => [r.top, r.width * r.height])(document.getElementById('${id}').getBoundingClientRect())`);
  const [plain, prize] = [await box('again'), await box('revive')];
  assert.ok(prize[0] >= plain[0] && prize[1] <= plain[1] + 1, 'кнопка с рекламой не крупнее обычной и не выше неё');
  await press('revive');
  assert.ok(await game('score') >= 5000 && await game('lives') === 2 && await game('state') === 'serve', 'продолжаем с тем же счётом');
  assert.deepEqual(await log(), ['rewarded', 'rewarded end', 'start']);
  await die();
  assert.ok(!await shown('revive'), 'вторая попытка — одна за игру');
  await log();
  await press('overMenu');
  assert.deepEqual(await log(), [], 'по дороге в меню рекламы нет');

  // ---- Следующий заход: меню и продолжение ----
  await tab.send('Page.reload'); await sleep(200); await ready(PAGE); await still(); seen = 0;
  assert.ok(await shown('goClassic') && !await shown('again'), 'меню');
  assert.equal(await evaluate("document.getElementById('bestClassic').textContent"), 'Level 2');
  await key('Space');
  assert.equal(await game('level'), 2, 'продолжили со второго уровня');
  assert.deepEqual(await log(), ['init', 'loaded', 'commercial', 'commercial end', 'start']);
  await key('Escape');
  await press('toMenu');
  assert.deepEqual(await log(), ['stop']);

  // ---- Страница вокруг игры не прокручивается ----
  const stopped = await evaluate(`[...['ArrowUp', 'ArrowDown', 'Space'].map(code => new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })), new WheelEvent('wheel', { bubbles: true, cancelable: true })]
    .map(e => { document.getElementById('gl').dispatchEvent(e); return e.defaultPrevented; })`);
  assert.deepEqual(stopped, [true, true, true, true]);
  await sleep(100); await log();

  // Конец игры: всё помещается в окно, а место, где упал мяч (--x, --y), ничем не закрыто
  const over = name => evaluate(`(() => {
    const at = v => parseFloat(getComputedStyle(overlay).getPropertyValue(v)), x = at('--x'), y = at('--y');
    const text = [overTitle, overWhy, overScore, overSub, overLeft].map(e => { const r = document.createRange(); r.selectNodeContents(e); return [e.id, r.getBoundingClientRect()]; });
    const all = [...text, ...[again, document.getElementById('revive'), overMenu].map(e => [e.id, e.getBoundingClientRect()])].filter(([, r]) => r.width);
    return { n: all.length, x, y, inside: x > 0 && x < innerWidth && y > 0 && y < innerHeight,
      out: all.filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map(([id]) => id),
      hide: all.filter(([, r]) => r.left < x + 16 && r.right > x - 16 && r.top < y + 14 && r.bottom > y - 14).map(([id]) => id) };
  })()`).then(r => { assert.ok(r.inside && r.n >= 7, name + ' ' + JSON.stringify(r)); assert.deepEqual([r.out, r.hide], [[], []], name + ' ' + JSON.stringify(r)); });

  // ---- Окна 16:9 ----
  for (const [w, h] of [[640, 360], [836, 470], [1031, 580], [1920, 1080]]) {
    await size(w, h); await sleep(60);
    await evaluate("AK.play('classic', { seed: 7, level: 3, score: 1234567, lives: 5 })"); await sleep(120);
    const r = await evaluate(`(() => {
      const box = id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
      const sky = box('sky'), gl = box('gl'), inside = b => b[0] >= 0 && b[1] >= 0 && b[2] <= innerWidth && b[3] <= innerHeight;
      return { full: sky[0] <= 0 && sky[1] <= 0 && sky[2] >= innerWidth && sky[3] >= innerHeight, field: (gl[3] - gl[1]) / innerHeight,
        hud: ['score', 'level', 'lives', 'pause'].filter(id => !inside(box(id)) || box(id)[2] > gl[0]),
        font: Math.min(...['score', 'levelLbl', 'lives'].map(id => parseFloat(getComputedStyle(document.getElementById(id)).fontSize))) };
    })()`);
    assert.ok(r.full && r.field > 0.98, `${w}×${h}: занят весь экран ` + JSON.stringify(r));
    assert.deepEqual(r.hud, [], `${w}×${h}: счёт в колонке рядом с полем`);
    assert.ok(r.font >= 12.9, `${w}×${h}: надписи не мельче 13 px, а ${r.font}`);
    await die();
    await over(`${w}×${h}: конец игры`);
  }
  for (const [w, h] of [[390, 844], [844, 390], [1000, 1400], [500, 520]]) { // окно повернули или сжали уже после конца
    await size(w, h); await sleep(150);
    await over(`${w}×${h}: конец игры`);
  }

  // ---- Язык портала ----
  await evaluate("localStorage.setItem('test.lang', 'ru')");
  await tab.send('Page.reload'); await sleep(200); await ready(PAGE); seen = 0;
  assert.match(await evaluate("document.getElementById('goClassic').textContent"), /ИГРАТЬ/);
  await evaluate("document.querySelector('#settings [data-v=en]').click()");
  assert.match(await evaluate("document.getElementById('goClassic').textContent"), /PLAY/, 'язык меняется на лету');

  // ---- Шейдеры ----
  // Сборка ужимает их текст (tools/poki-build.cjs): у живого корабля, глыбы и зала с шаром они должны собраться так же, как у самой игры
  await size(390, 844); const art = await evaluate(`(async () => { const wait = async f => { for (let i = 0; i < 300 && !f(); i++) await new Promise(r => setTimeout(r, 100)); return !!f(); }, out = {}, kind = AK.Fleet.kind;
    AK.Fleet.kind = () => 'hive'; AK.play('mine', { seed: 4, level: 1, score: 0, lives: 3 }); out.flesh = await wait(() => (AK.R.fleshArt(), AK.R.fleshReady)); AK.Fleet.kind = kind;
    for (const name of ['geode', 'disco']) { for (let i = AK.Levels.length; i-- > 0;) { AK.playPuzzle(i); if (AK.G[name]) break; } out[name] = !!AK.G[name] && await wait(() => (AK.R[name + 'Art'](), AK.R[name + 'Ready'])); } return out; })()`);
  assert.deepEqual(art, { flesh: true, geode: true, disco: true });

  const events = (await evaluate('poki.log')).filter(e => e === 'start' || e === 'stop');
  assert.ok(events.every((e, i) => e !== events[i - 1]), 'одно событие дважды подряд не уходит');
  assert.deepEqual([...new Set(tab.outside)], ['https://game-cdn.poki.com/scripts/v2/poki-sdk.js'], 'в сеть игра ходит только за SDK');
  assert.equal(tab.events.length, 0, JSON.stringify(tab.events));
  const shot = await tab.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'poki-menu.png'), Buffer.from(shot.data, 'base64'));
  console.log('PASS: Poki events, ads, second chance, saved level, 16:9 frames, language, no outside requests.');
}, { sdk }).catch(e => { console.error(e); process.exitCode = 1; });
