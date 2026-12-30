'use strict';
// node tests/browser-pals.cjs — помощь рыбок (js/pals.js) в настоящем браузере: палец, тронувший рыбку на подаче,
// гладит её, а мяч остаётся на ракетке; у каждой силы — своя надпись вверху; мальки, пузыри, струи, шипы и прыжок
// рисуются без ошибок, звуки есть.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('pals', '/index.html', async ({ tab, evaluate, ready, sleep, out }) => {
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 1, mobile: true });
  await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await ready('/index.html');
  await evaluate("localStorage.setItem('brick-tide.coached', 'true'); localStorage.setItem('brick-tide.settings', JSON.stringify({ graphics: 'low', lang: 'en' }))");
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
  assert.deepEqual(await evaluate("['gulp', 'spit', 'slap', 'splash', 'power', 'jet', 'blow', 'pop', 'leap', 'bossHurt'].filter(n => typeof AK.A[n] !== 'function')"), [], 'звуки');

  // Игра стоит, шаги — по команде
  await evaluate(`(() => {
    const G = AK.G, draw = AK.Draw.frame, update = G.update, gl = document.getElementById('gl').getContext('webgl2');
    AK.Shoal.only = null; // рыбки без ролей, как на кораблях; с ролями — browser-shoal.cjs и shoal.test.cjs
    AK.play('classic', { seed: 7, level: 2, score: 0, lives: 3 });
    G.update = () => {}; AK.Draw.frame = () => {};
    window.run = n => { for (let i = 0; i < n; i++) update.call(G, 1 / 60); };
    window.shot = () => { draw(G.time); return gl.getError(); };
    run(150);
  })()`);
  const at = await evaluate(`(() => {
    const G = AK.G, f = G.fishes[0], r = document.getElementById('wrap').getBoundingClientRect(), k = r.width / 720;
    for (const o of G.fishes) { o.update = () => {}; }
    return { x: r.x + f.x * k, y: r.y + f.y * k, sky: r.y + 600 * k, state: G.state };
  })()`);
  assert.equal(at.state, 'serve');
  const tap = async (x, y) => {
    await tab.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await sleep(40);
    await tab.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(150);
    return evaluate('({ pet: AK.G.fishes[0].petted || 0, fire: !!AK.G.input.fire })');
  };
  assert.deepEqual(await tap(at.x, at.y), { pet: 1, fire: false }, 'погладили, мяч на месте');
  assert.deepEqual(await tap(at.x, at.sky), { pet: 1, fire: true }, 'мимо рыбки — обычный пуск'); // в небе: под водой может оказаться другая рыбка

  const seen = await evaluate(`(async () => {
    const G = AK.G, errors = [], names = [];
    let bubs = 0; // сколько пузырей было сразу: к концу проверки они могут и лопнуть
    for (const o of G.fishes) delete o.update;
    run(30);
    for (const type of ['fire', 'laser', 'expand', 'slow', 'multi', 'sticky']) {
      const top = G.fishes[0], side = G.fishes[1];
      for (const f of G.fishes) { f.left = 20; f.power = type; f.jetCd = f.bubCd = 0; }
      if (type === 'multi') { G.powerups.push({ test: true, type, x: 360, y: 930, vx: 0, vy: 0, a: 0, t: 0 }); side.power = null; }
      for (let i = 0; i < 60 || (type === 'multi' && !G.fry.length && i < 400) || (type === 'slow' && !bubs && i < 600); i++) {
        for (const b of G.balls) { b.x = 60; b.y = 330; b.vx = 0; b.vy = -1; b.bub = null; }
        G.powerups = G.powerups.filter(u => u.test); // случайный бонус из разбитого струёй кирпича сменил бы рыбке силу
        G.input.x = G.paddle.x = 560; // мяч стоит слева: рядом с ракеткой рыбка пузырей не пускает, а касание увело ракетку за рыбкой
        run(1);
        bubs = Math.max(bubs, G.bubs.length);
        if (i % 12 === 0) errors.push(shot());
      }
      names.push(AK.Pals.title(top));
    }
    return { errors: errors.filter(Boolean), names, fry: G.fry.length, bubs, squirts: G.fishes.reduce((n, f) => n + (f.squirts || 0), 0) };
  })()`);
  const text = JSON.stringify(seen);
  assert.deepEqual(seen.errors, [], text);
  assert.deepEqual(seen.names, ['FIRE FISH', 'JET FISH', 'PUFFER FISH', 'BUBBLE FISH', 'FISH', 'REMORA'], text);
  assert.ok(seen.fry === 3 && seen.bubs > 0 && seen.squirts > 0, text);

  // прыжок на босса
  const leap = await evaluate(`(() => {
    const G = AK.G, errors = [];
    AK.Boss.only = 'manta';
    AK.play('classic', { seed: 7, level: 12, score: 0, lives: 3 });
    run(330); G.input.fire = true; run(1); G.input.fire = false;
    G.boss.diveIn = 0.1;
    let air = 0, hits = 0;
    for (let i = 0; i < 900 && !hits; i++) {
      for (const b of G.balls) { b.x = 60; b.y = 330; b.vx = 0; b.vy = -1; }
      for (const f of G.fishes) f.left = 20;
      run(1);
      if (G.fishes.some(f => f.air) && air++ % 12 === 0) errors.push(shot());
      hits = G.fishes.reduce((n, f) => n + (f.leaps || 0), 0);
    }
    errors.push(shot());
    return { errors: errors.filter(Boolean), air, hits };
  })()`);
  const picture = await tab.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'pals.png'), Buffer.from(picture.data, 'base64'));
  assert.ok(leap.hits === 1 && leap.air > 10 && !leap.errors.length, JSON.stringify(leap));
  return { ...seen, ...leap };
});
