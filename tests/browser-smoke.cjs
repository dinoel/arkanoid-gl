'use strict';
// node tests/browser-smoke.cjs — music renders, the soundtrack page, global illumination and the start of a game in a real
// browser (see browser-launch.cjs).
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('smoke', '/tests/audio-render.html', async ({ base, tab, evaluate, ready, sleep, out }) => {
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
  await ready('/tests/audio-render.html');
  const renders = [];
  for (const [name, o] of [['menu', {}], ['sea1', { stage: 3 }], ['sea5', { stage: 1 }], ['sea9', { stage: 3, x: 0.9, wav: true }], ['boss1', { x: 0.9, mad: true }], ['puzzle', {}], ['ships', { calm: 6 }], ['over', { sec: 18, tail: 1 }]]) {
    const r = await evaluate(`renderMusic('${name}', ${JSON.stringify(Object.assign({ sec: 14 }, o))})`);
    if (r.wav) { fs.writeFileSync(path.join(out, 'music-showcase.wav'), Buffer.from(r.wav, 'base64')); delete r.wav; }
    assert.equal(r.nonfinite, 0, name + ' finite samples');
    assert.ok(r.peak < 0.99 && r.peak > 0.05, `${name} peak ${r.peak}`);
    assert.ok(r.rms > 0.02 && r.rms < 0.25, `${name} RMS ${r.rms}`);
    assert.ok(Math.abs(r.dc) < 0.005, name + ' DC offset');
    assert.ok(r.stereo > 0.005, name + ' stereo field');
    // the music must stay warm: too much of 2 kHz and up hurts the ears on a phone speaker
    assert.ok(r.treble < -9.5, `${name} is too sharp: ${r.treble.toFixed(1)} dB of its loudness is above 2 kHz`);
    renders.push(r); console.log('Audio:', name, 'treble', r.treble.toFixed(1), 'peak', r.peak.toFixed(3), 'RMS', r.rms.toFixed(3), 'notes', r.allocated);
  }

  // страница, где музыку слушают отдельно от игры
  await tab.send('Page.navigate', { url: base + '/music.html' }); await ready('/music.html');
  assert.equal(await evaluate("document.querySelectorAll('[data-piece]').length"), 38);
  await evaluate("document.querySelector('[data-piece=hive-heart]').click()");
  for (let i = 0; i < 100 && await evaluate('!AK.Music.clock(AK.A.now())'); i++) await sleep(100);
  assert.equal(await evaluate("AK.Music.state().piece + ' ' + AK.Music.state().section"), 'hive heart', 'колыбельная живого корабля');
  await evaluate("document.querySelector('[data-piece=sea1]').click()");
  for (let i = 0; i < 100 && await evaluate('!AK.Music.clock(AK.A.now())'); i++) await sleep(100);
  assert.equal(await evaluate('AK.A.ctx.state'), 'running');
  assert.equal(await evaluate('AK.Music.state().piece'), 'sea1');
  await evaluate("document.getElementById('clear').click()");
  assert.equal(await evaluate('AK.Music.state().calm'), true);
  await evaluate("document.getElementById('play').click()"); await sleep(150);
  assert.equal(await evaluate('AK.Music.clock(AK.A.now())'), null, 'pause stops the clock');
  const labShot = await tab.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'music-lab.png'), Buffer.from(labShot.data, 'base64'));

  await evaluate("localStorage.setItem('brick-tide.coached', 'true')"); // не в первый раз: открывается меню
  await tab.send('Page.navigate', { url: base + '/index.html' }); await ready('/index.html');
  // Карту света проверяем независимо от автокачества (SwiftShader обычно отключает GI).
  // Меню останавливает отрисовку, поэтому между проходами не вмешивается игровой цикл.
  const light = await evaluate(`(() => {
    const { GI } = AK, gl = document.getElementById('gl').getContext('webgl2');
    const quality = GI.quality;
    GI.setQuality('low');
    const target = GI.light;
    GI.setQuality('low');
    const reused = GI.light === target;
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, GI.scene.fb);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    function sample(sky) {
      GI.compute(sky);
      const pixel = new Float32Array(4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, GI.light.fb);
      gl.readPixels(96, 128, 1, 1, gl.RGBA, gl.FLOAT, pixel);
      return Array.from(pixel);
    }
    const sky = sample([0.125, 0.25, 0.5]);
    // Диск в последнем слоте должен освещать точку так же, как в первом.
    const lamp = () => GI.addLight(116, 128, 4, 3, 0, 0, true);
    lamp();
    const first = sample([0, 0, 0]);
    GI.ns = 0;
    for (let i = 0; i < 15; i++) GI.addLight(-5000, -5000, 1, 0, 0, 0, false);
    lamp();
    const last = sample([0, 0, 0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, GI.scene.fb);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(103, 0, 5, GI.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
    const shadow = sample([0, 0, 0]);
    GI.ns = 0;
    GI.setQuality(quality);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { sky, first, last, shadow, reused, error: gl.getError() };
  })()`);
  assert.equal(light.error, 0, 'WebGL lighting passes');
  assert.ok(light.reused, 'unchanged quality reuses lighting buffers');
  assert.deepEqual(light.sky, [0.125, 0.25, 0.5, 1], 'unobstructed sky');
  assert.ok(light.first[0] > 0.05 && light.first[1] === 0, 'red disk illuminates the sample');
  assert.deepEqual(light.last, light.first, 'bit 15 in the light mask');
  assert.ok(light.shadow[0] < light.first[0] * 0.1, 'an opaque wall blocks the disk');
  assert.ok(await evaluate("Array.from(document.images).every(img => img.naturalWidth > 0)"), 'title and panorama loaded');
  assert.ok(await evaluate("document.getElementById('guide').click(); document.getElementById('help').open"), 'help opens');
  await evaluate("document.getElementById('help').close(); document.getElementById('goMine').click()");
  await sleep(100);
  assert.ok(await evaluate("!!AK.G.mine && !AK.G.demo"), 'shipwreck starts from the menu');
  // У лампы любого вида есть луч, и ни одно число в нём не потеряно: одно «не число» заливает чёрным весь кадр
  const rays = await evaluate(`Object.keys(AK.Lamps.KINDS).map(kind => { const spots = AK.Lamps.make(AK.G, 5).map(q => ({ ...q, kind })), list = [0, 0.8].flatMap(dark => { const was = AK.R.dark; AK.R.dark = dark; const l = AK.Lamps.lights({ spots }, 0.3).map(s => [s.x, s.y, s.r, s.ang, s.half, s.soft, s.gi, ...s.col]); AK.R.dark = was; return l; });
    return { kind, n: list.length, lamps: spots.length, ok: list.every(s => s.every(Number.isFinite)), half: list[0][4] }; })`);
  for (const r of rays) assert.ok(r.ok && r.n === 2 * r.lamps && r.half > 0.2 && r.half < 0.6, 'луч лампы ' + JSON.stringify(r));
  // Под программным WebGL страница после старта может подвиснуть на десятки секунд, и планировщик музыки
  // догоняет время не сразу: ждём, пока пойдут часы песни, и проверяем в тот же момент
  const game = await evaluate(`new Promise(resolve => {
    const M = AK.Music, G = AK.G, t0 = performance.now();
    (function poll() {
      const s = AK.A.ready ? M.state() : null, clock = s && s.piece === 'ships' ? M.clock(AK.A.now()) : null;
      if (!clock && performance.now() - t0 < 90000) { setTimeout(poll, 50); return; }
      G.combo = 12; G.pw.fire = 8; AK.UI.intensity();
      resolve({ ready: AK.A.ready, state: G.state, energy: M.state().play, piece: M.state().piece,
        clock, spots: G.spots.map(q => ({e:q.e, a:q.a, c:q.c})), glError: document.getElementById('err').textContent });
    })();
  })`);
  assert.ok(game.ready && game.clock && game.energy > 0.7, 'game audio and intensity ' + JSON.stringify([game.ready, game.piece, game.energy]));
  assert.ok(game.spots.length && game.spots.every(s => Number.isFinite(s.e) && Number.isFinite(s.a) && s.c.every(Number.isFinite)), 'finite animated spotlights');
  // Картинка прожекторов этого уровня дошла до видеокарты
  const art = await evaluate(`new Promise(resolve => { const t0 = performance.now(), src = AK.Lamps.KINDS[AK.G.spots[0].kind].art; (function poll() { if (!AK.R.spotReady && performance.now() - t0 < 60000) return void setTimeout(poll, 50); resolve({ src, ready: AK.R.spotReady, got: performance.getEntriesByType('resource').some(r => r.name.includes(src)) }); })(); })`);
  assert.ok(art.ready && art.got, 'spotlight picture ' + JSON.stringify(art));
  assert.equal(tab.events.length, 0, JSON.stringify(tab.events));
  const shot = await tab.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'game-lights.png'), Buffer.from(shot.data, 'base64'));
  fs.writeFileSync(path.join(out, 'music-validation.json'), JSON.stringify({ renders, game }, null, 2));
  console.log('PASS: eight offline renders, the soundtrack page, global illumination, game and light show.');
}).catch(e => { console.error(e); process.exitCode = 1; });
