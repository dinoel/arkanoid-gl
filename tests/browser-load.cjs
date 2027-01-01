'use strict';
// node tests/browser-load.cjs — большие уровни на компьютере, где видеокарта долго собирает программы (в Windows так и есть):
// драйвер тут подставной, каждую программу он «собирает» WAIT мс. Собираться должны не больше двух сразу и заранее, пока выбирают
// головоломку; не успели — на поле темно и игра стоит, а не белые точки вместо шара. Не приехали картинки — уровень нарисован просто.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

const WAIT = 250;
const DRIVER = `(() => {
  const P = WebGL2RenderingContext.prototype, { linkProgram, getProgramParameter, getExtension } = P, going = new Map();
  window.links = { n: 0, most: 0 };
  P.getExtension = function (name) { return name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : getExtension.call(this, name); };
  P.linkProgram = function (p) { links.n++; going.set(p, performance.now()); links.most = Math.max(links.most, going.size); return linkProgram.call(this, p); };
  P.getProgramParameter = function (p, k) {
    if (k === 0x91B1 && performance.now() - going.get(p) < ${WAIT}) return false;
    going.delete(p);
    return k === 0x91B1 || getProgramParameter.call(this, p, k);
  };
  // без видеокарты заранее ничего не собирают, а этот браузер — без неё
  const get = P.getParameter; P.getParameter = function (k) { const v = get.call(this, k); return typeof v === 'string' ? v.replace(/swiftshader|llvmpipe|softpipe/gi, 'Card') : v; };
})()`;
const STATE = "({ dark: getComputedStyle(veil).visibility === 'visible' && veil.classList.contains('on'), ready: AK.R.discoReady, time: AK.G.time, ...links, state: AK.G.state })";

withBrowser('load', '/index.html', async ({ base, tab, evaluate, ready, sleep }) => {
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: DRIVER });
  const until = async (what, code) => { for (let i = 0; !await evaluate(code); i++) { assert.ok(i < 300, what); await sleep(100); } };
  const open = async () => {
    await evaluate("localStorage.setItem('brick-tide.coached', 'true')");
    await tab.send('Page.navigate', { url: base + '/index.html' }); await sleep(300); await ready('/index.html');
    await until('главные программы собраны', 'AK.R.ok && AK.R.settle(false)');
    await evaluate('AK.R.software = false; Object.assign(links, { n: 0, most: 0 })');
  };

  // сразу на уровень: темно, пока не готово, и мяч не подать
  await open();
  await evaluate('AK.playPuzzle(22)'); await sleep(400);
  const wait = await evaluate(STATE);
  assert.ok(wait.dark && !wait.ready && wait.time === 0 && wait.n > 0, 'темно, игра стоит: ' + JSON.stringify(wait));
  await evaluate("dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }))");
  await until('зал готов и темнота растаяла', `(s => s.ready && !s.dark && s.time > 0)(${STATE})`);
  const lit = await evaluate(STATE);
  assert.ok(lit.most <= 2, 'сразу собиралось программ: ' + lit.most);
  assert.equal(lit.state, 'serve', 'пробел в темноте мяч не подал');

  // пока открыт список — собирается всё для обоих уровней, и на уровне собирать уже нечего
  await open();
  await evaluate("document.getElementById('goPuzzle').click()");
  await until('в меню собрано всё', '(() => { const k = links.n; if (k !== window.seen) { window.seen = k; window.at = performance.now(); } return k > 12 && performance.now() - at > 1500; })()');
  const { n, most } = await evaluate(STATE);
  assert.ok(most <= 2, 'и в меню — не больше двух сразу: ' + most);
  await evaluate('puzzlePicker.close(); AK.playPuzzle(22)');
  await until('зал готов', `(s => s.ready && !s.dark)(${STATE})`);
  assert.equal((await evaluate(STATE)).n, n, 'на уровне ничего не собиралось');

  // картинки не приехали: ждать нечего, шар рисуется простыми плитками
  await tab.send('Network.enable'); await tab.send('Network.setBlockedURLs', { urls: ['*/art/disco/*'] });
  await open();
  await evaluate('AK.playPuzzle(22)');
  await until('без картинок уровень идёт', `(s => !s.ready && !s.dark && s.time > 0.2)(${STATE})`);
  console.log('PASS: big levels on a slow shader compiler: two programs at a time, built while choosing, dark until ready, plain without pictures.');
});
