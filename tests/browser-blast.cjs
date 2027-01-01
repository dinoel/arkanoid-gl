'use strict';
// node tests/browser-blast.cjs — взрывы (js/blast.js) в настоящем браузере: кадры загружаются, огонь виден и светит,
// без кадров вместо него пятно, после потери WebGL кадры возвращаются.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('blast', '/index.html', async ({ tab, evaluate, ready, sleep, out }) => {
  async function until(expr, what, ms = 15000) {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(40)) if (await evaluate(expr)) return;
    assert.fail(what);
  }
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 540, height: 720, deviceScaleFactor: 1, mobile: false });
  await ready('/index.html');
  await evaluate("localStorage.setItem('brick-tide.coached', 'true'); localStorage.setItem('brick-tide.settings', JSON.stringify({ graphics: 'low' }))");
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
  await until('AK.R.blastReady', 'кадры взрывов загружены');

  // Игра стоит, кадры — по команде. shot — средний цвет вокруг взрыва и далеко от него.
  await evaluate(`(() => {
    const G = AK.G, draw = AK.Draw.frame, update = G.update, gl = document.getElementById('gl').getContext('webgl2');
    AK.playPuzzle(5);
    G.update = () => {}; AK.Draw.frame = () => {};
    window.run = n => { for (let i = 0; i < n; i++) update.call(G, 1 / 60); };
    window.shot = () => {
      draw(G.time);
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, q = w / 720;
      const mean = (x, y, r) => {
        const s = Math.round(2 * r * q), b = new Uint8Array(s * s * 4), c = [0, 0, 0];
        gl.readPixels(Math.round((x - r) * q), Math.round(h - (y + r) * q), s, s, gl.RGBA, gl.UNSIGNED_BYTE, b);
        for (let i = 0; i < b.length; i++) if (i % 4 < 3) c[i % 4] += b[i] / (s * s);
        return c;
      };
      return { fire: mean(360, 560, 45), edge: mean(360, 560 + 110, 8), error: gl.getError() };
    };
  })()`);
  await sleep(100);
  const states = await evaluate(`(() => {
    run(90);
    const before = shot();
    AK.G.explQ.push({ x: 360, y: 560, t: 0.001 });
    run(4); const flash = shot();
    run(36);
    const quads = AK.G.blasts.filter(b => !b.col).length;
    AK.R.blastReady = false; const spot = shot(); AK.R.blastReady = true;
    const flame = shot();
    return { before, flash, flame, spot, quads };
  })()`);
  const picture = await tab.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'blast.png'), Buffer.from(picture.data, 'base64'));
  const later = await evaluate('run(60 * 5), { ...shot(), left: AK.G.blasts.length }');
  const text = JSON.stringify({ ...states, later });
  for (const s of [states.before, states.flash, states.flame, states.spot, later]) assert.equal(s.error, 0, text);
  const sum = c => c[0] + c[1] + c[2];
  assert.equal(states.quads, 1, text);
  assert.ok(sum(states.flash.fire) > sum(states.before.fire) + 200, 'вспышка: ' + text);
  assert.ok(states.flame.fire[0] > 120 && states.flame.fire[0] > 1.6 * states.flame.fire[2], 'пламя рыжее: ' + text);
  assert.ok(states.spot.fire[0] > states.before.fire[0] + 40, 'без кадров — пятно: ' + text);
  assert.ok(later.left === 0 && Math.abs(sum(later.fire) - sum(states.before.fire)) < 60, 'всё рассеялось: ' + text);

  // ---- Взрывной кирпич (charge.js): удар зажигает капсулу, она на месте, пока не рванёт ----
  const cap = await evaluate(`(() => {
    const G = AK.G, k = G.bricks.filter(b => b.alive && b.kind === 'explosive' && !b.motion)[0];
    const gl = document.getElementById('gl').getContext('webgl2'), q = gl.drawingBufferWidth / 720;
    const light = r => { // сколько света в квадрате вокруг кирпича
      shot();
      const s = Math.round(2 * r * q), b = new Uint8Array(s * s * 4);
      gl.readPixels(Math.round((k.x - r) * q), Math.round(gl.drawingBufferHeight - (k.y + r) * q), s, s, gl.RGBA, gl.UNSIGNED_BYTE, b);
      return b.reduce((a, v, i) => a + (i % 4 < 3 ? v : 0), 0) / (s * s);
    };
    // спокойная капсула пульсирует, и в случайный миг могла попасться на пике: берём среднее за пульсацию
    const N = 8, step = Math.round(AK.Charge.LOOP * 60 / N);
    let idle = 0;
    for (let i = 0; i < N; i++) { run(step); idle += light(12) / N; }
    G.destroyBrick(k, 0, -200, 400, false, 3, { x: k.x, y: k.y + 8 });
    const got = [];
    for (let i = 0; i < 90 && G.explQ.length; i++) { run(1); if (G.explQ.length && i % 6 === 0) got.push(light(12)); }
    AK.A.init?.(); AK.A.arm(0.8, 0); AK.A.arm(0.1, 0.5);
    return { idle, got, boom: G.blasts.length, error: gl.getError() };
  })()`);
  const lit = JSON.stringify(cap);
  assert.equal(cap.error, 0, lit);
  assert.ok(cap.idle > 100, 'ядро светится: ' + lit);
  assert.ok(cap.got.length > 2 && cap.got.at(-1) > cap.idle * 1.4 && cap.got.at(-1) > cap.got[0], 'разгорается к взрыву: ' + lit);
  assert.ok(cap.boom > 0, 'взорвалась: ' + lit);

  // ---- Потеря WebGL ----
  await evaluate("window.lose = document.getElementById('gl').getContext('webgl2').getExtension('WEBGL_lose_context'); lose.loseContext()");
  await until('!AK.R.ok', 'контекст пропал');
  await evaluate('lose.restoreContext()');
  await until('AK.R.ok && AK.R.blastReady', 'кадры взрывов снова у видеокарты');
  const again = await evaluate("AK.G.paused = false, AK.G.explQ.push({ x: 360, y: 560, t: 0.001 }), run(40), shot()");
  assert.ok(again.error === 0 && again.fire[0] > 120, 'огонь снова виден: ' + JSON.stringify(again));
  assert.equal(tab.events.length, 0, JSON.stringify(tab.events));
  console.log('PASS: explosion frames, fire, flash, fallback, armed charge, context loss.');
}).catch(e => { console.error(e); process.exitCode = 1; });
