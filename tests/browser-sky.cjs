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
  const SIZE = { width: 800, height: 400, deviceScaleFactor: 1, mobile: false };
  await tab.send('Emulation.setDeviceMetricsOverride', SIZE);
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

  // ---- Меню тормозит: сначала холст меньше, потом неподвижная картина ----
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

  // ---- Блеск кирпичей и приподнятые прожекторы ----
  // На обычном уровне картинка кирпичей меняется, но не разгорается, и на корабле блестят так же; у босса и в головоломке всё как было
  const gloss = await evaluate(`(() => {
    const G = AK.G, { R } = AK, gl = document.getElementById('gl').getContext('webgl2'), up = G.update, show = AK.Show.update, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, q = h >> 1, out = { start: R.shine };
    const look = on => { R.shine = on; for (let i = 0; i < 16; i++) AK.Draw.frame(5); const px = new Uint8Array(w * q * 4); gl.readPixels(0, h - q, w, q, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    const mean = a => { let s = 0; for (let i = 0; i < a.length; i++) if (i % 4 < 3) s += a[i]; return s / a.length / 0.75; };
    const lit = R.giOn; R.giOn = true; G.update = () => {}; AK.Show.update = () => {}; // рисует процессор, и свет игра выключила сама
    AK.play('classic', { seed: 7, level: 11, score: 0, lives: 3 }); for (let i = 0; i < 90; i++) up.call(G, 1 / 60);
    const a = look(false), b = look(true), c = look(true); let n = 0;
    for (let i = 0; i < a.length; i += 4) { if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; }
    const tilt = () => { AK.Draw.frame(5); return G.spots.filter(q => q.tilt > 0.2 && q.tilt < 0.8).length / G.spots.length; }; // сколько прожекторов приподнято
    out.up = [tilt()];
    Object.assign(out, { on: R.gloss, part: n / (w * q), more: mean(b) / mean(a), still: Math.abs(mean(c) / mean(b) - 1) });
    AK.play('classic', { seed: 7, level: 34, score: 0, lives: 3 }); out.up.push(tilt());
    AK.play('classic', { seed: 7, level: 4, score: 0, lives: 3 }); out.up.push(tilt()); out.boss = R.gloss;
    AK.playPuzzle(0); out.up.push(tilt()); out.puzzle = R.gloss;
    AK.play('mine'); for (let i = 0; i < 30; i++) up.call(G, 1 / 60); out.ship = [tilt(), R.gloss];
    R.shine = false; AK.play('classic', { seed: 7, level: 11, score: 0, lives: 3 }); out.up.push(tilt()); out.error = gl.getError();
    R.shine = true; R.giOn = lit; G.update = up; AK.Show.update = show; AK.play('classic', { seed: 7, level: 1, score: 0, lives: 3 }); return out;
  })()`);
  assert.ok(gloss.start, 'включено у всех, без ссылки');
  assert.ok(gloss.on && gloss.part > 0.02 && gloss.part < 0.5, 'кирпичи отражают свет: ' + JSON.stringify(gloss));
  assert.ok(gloss.more > 0.9 && gloss.more < 1.15 && gloss.still < 0.01, 'без засветки и мигания: ' + JSON.stringify(gloss));
  assert.deepEqual([gloss.boss, gloss.puzzle, gloss.error], [false, false, 0]);
  assert.deepEqual(gloss.ship, [1, true], 'на корабле — как на обычном уровне');
  assert.deepEqual(gloss.up, [1, 0, 0, 0, 0], 'прожекторы приподняты на обычном уровне, но не в темноте, не у босса, не в головоломке и не с ?shine=0');

  // ---- Луч прожектора ----
  // Выходит из всего стекла (32 px), а не из точки, и дальше расходится. Мерка — полоска 200 px на том же месте
  const ray = await evaluate(`(() => {
    const G = AK.G, { R, Lamps } = AK, gl = document.getElementById('gl').getContext('webgl2'), up = G.update, rays = Lamps.rays, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const look = draw => { Lamps.rays = () => { R.color(0.25, 0.25, 0.25, 1, 1); draw(); }; AK.Draw.frame(5); const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    G.update = () => {}; for (let i = 0; i < 12; i++) AK.Draw.frame(5);
    const plain = look(() => {}), beam = look(() => R.beam(300, 560, 0, 0.35, 700));
    const wide = x => { const mark = look(() => R.rect(x - 2, 460, 4, 200)), rows = new Uint32Array(w); let col = 0, n = 0, top = 0;
      const more = (a, i) => a[i + 1] - plain[i + 1];
      for (let i = 0; i < w * h; i++) if (more(mark, i * 4) > 24) rows[i % w]++;
      for (let i = 1; i < w; i++) if (rows[i] > rows[col]) col = i;
      for (let y = 0; y < h; y++) top = Math.max(top, more(beam, (y * w + col) * 4));
      for (let y = 0; y < h; y++) if (more(beam, (y * w + col) * 4) > top / 2) n++;
      return Math.round(n / rows[col] * 200); };
    const out = [wide(306), wide(330), wide(500)]; Lamps.rays = rays; G.update = up; return out;
  })()`);
  assert.ok(ray[0] > 24 && ray[0] < 40 && ray[1] > 24 && ray[2] > ray[1] + 15, 'луч начинается во всю ширину стекла и расходится: ' + ray);

  // ---- Потеря WebGL ----
  await evaluate("window.lose = document.getElementById('live').getContext('webgl2').getExtension('WEBGL_lose_context'); lose.loseContext()");
  await until("!document.body.classList.contains('living')", 'вернулась картина');
  assert.ok(await visible('sky'));
  await evaluate('lose.restoreContext()');
  await until("document.body.classList.contains('living')", 'фон снова жив');

  // ---- Видеокарта не успевает: живой фон замирает на последнем кадре, а если окно поменялось — картина ----
  await evaluate("(() => { const gl = document.getElementById('live').getContext('webgl2'), draw = gl.drawArrays; window.painted = 0; gl.drawArrays = function (...a) { painted++; return draw.apply(this, a); }; })()");
  await until('painted > 2', 'фон рисуется');
  await evaluate('AK.R.skyEvery = 0'); await sleep(300);
  await evaluate('painted = 0'); await sleep(700);
  assert.equal(await evaluate('painted'), 0, 'фон замер');
  assert.ok(await living(), 'и остался на экране');
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 1111, height: 700, deviceScaleFactor: 1, mobile: false });
  await until("!document.body.classList.contains('living')", 'картина вместо живого фона');
  await tab.send('Emulation.setDeviceMetricsOverride', SIZE);
  await evaluate('AK.R.skyEvery = 1');
  await until("document.body.classList.contains('living')", 'фон снова жив');

  // ---- «Уменьшить движение» в системе ----
  await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await until("!document.body.classList.contains('living')", 'просили меньше движения — фон стоит');

  // ---- Телефон, который с живым фоном не успевает: жертвует фоном, а не чёткостью и светом игры ----
  // Видеокарта здесь — «Apple GPU» без замера времени, как в Safari; кадры идут по команде tick, и тот, в котором
  // рисовали живой фон, опаздывает вдвое.
  await tab.send('Emulation.setEmulatedMedia', { features: [] });
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 3, mobile: true });
  await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    localStorage.removeItem('brick-tide.auto'); localStorage.removeItem('brick-tide.settings');
    const P = WebGL2RenderingContext.prototype, param = P.getParameter, ext = P.getExtension, ctx = HTMLCanvasElement.prototype.getContext;
    P.getParameter = function (x) { return x === 37446 ? 'Apple GPU' : param.call(this, x); };
    P.getExtension = function (n) { return /timer_query/.test(n) ? null : ext.call(this, n); };
    HTMLCanvasElement.prototype.getContext = function (t, o) { return ctx.call(this, t, o && { ...o, failIfMajorPerformanceCaveat: false }); };
    let queue = [], T = performance.now();
    window.requestAnimationFrame = f => queue.push(f);
    window.tick = n => { while (n--) { window.heavy = false; const q = queue; queue = []; for (const f of q) f(T); T += window.heavy ? 33.4 : 16.7; } };
  ` });
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
  await until('AK.Sky.ready', 'картинки загружены');
  const phone = await evaluate(`(() => {
    const { R } = AK, look = () => [document.getElementById('gl').width, R.giOn, R.skyEvery];
    let warm = 0;
    AK.G.update = () => {}; AK.Draw.frame = () => { if (R.warming) warm++; if (R.skyEvery) window.heavy = true; };
    R.settle(); tick(5);
    const living = document.body.classList.contains('living');
    AK.play('classic', { seed: 7, level: 1, score: 0, lives: 3 });
    const first = look(); tick(900);
    return { weak: R.weakGpu && !R.software, living, first, last: look(), warm, inPlay: document.body.classList.contains('living'), saved: localStorage.getItem('brick-tide.auto') };
  })()`);
  assert.ok(phone.weak && phone.living, 'на телефоне меню живое: ' + JSON.stringify(phone));
  assert.ok(phone.warm > 0 && phone.warm < 3, 'пока открыто меню, игра рисует кадр-два заранее: ' + phone.warm);
  assert.deepEqual([phone.first, phone.last], [[780, true, 3], [780, true, 0]], 'чёткость и свет те же, фон стоит');
  assert.ok(!phone.inPlay && !phone.saved, 'в игре на телефоне второй холст стоит, качество не понижали');

  assert.equal(tab.events.length, 0, JSON.stringify(tab.events));
  console.log('PASS: living backdrop moves, rocks stand still, field, lost context, slow GPU, reduced motion, no GPU, phone keeps its quality.');
}).catch(e => { console.error(e); process.exitCode = 1; });
