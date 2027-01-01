'use strict';
// node tests/browser-events.cjs — события моря (events.js), кирпичи из воды (seas.js), удар краем (flow.js) с настоящими
// рисованием и звуком, на разном качестве. Правила проверяют events.test.cjs и flow.test.cjs, но без экрана.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');
const gearStage = require('./gear-stage.cjs');

withBrowser('events', '/index.html', async page => {
  const { base, tab, evaluate, ready, sleep } = page;
  const sounds = ['pop', 'gulp', 'crackle', 'thunder', 'chain', 'tide', 'whale', 'spout', 'wash', 'edge', 'jackpot'];
  const go = await gearStage(page, sounds, async () => {
    await evaluate(`(() => { window.sea = (kind, level = 14) => {
      AK.Gear.only = null; AK.Events.only = kind; AK.play('classic', { seed: 7, level, score: 0, lives: 6 });
      run(1.2); AK.G.state = 'play'; away(); return AK.G; }; })()`);
    for (const kind of ['bubbles', 'squall', 'tide', 'whale']) {
      const r = await evaluate(`(() => { const G = sea('${kind}'); const on = run(5, () => { away(); return G.event; }); const off = run(30, () => { away(); return !G.event; }); return [!!on, !!off, G.state]; })()`);
      assert.deepEqual(r, [true, true, 'play'], kind);
    }
    const chest = await evaluate(`(() => { const G = sea('chest', 22), b = G.balls[0]; run(5, () => { away(); return G.event; }); run(2, away); const e = G.event;
      const open = run(6, () => { if (b.vy >= 0 || b.y < e.y) Object.assign(b, { stuck: false, x: e.x, y: e.y + 80, vx: 0, vy: -500 }); return G.event !== e; }); run(1, away); return [open, G.food.length + G.gold > 0]; })()`);
    assert.deepEqual(chest, [true, true], 'сундук');
    // кирпичи из воды и удар краем
    const more = await evaluate(`(() => { const G = sea(null, 13), b = G.balls[0], q = G.paddle; let left = G.bricks.filter(k => !G.isFixed(k)).length;
      for (const k of G.bricks) if (!G.isFixed(k) && !k.gear && left > G.more.need) { k.alive = false; left--; }
      run(0.2, away); const n = G.more.fly.length; run(6, () => { away(); return !G.more.fly.length; });
      G.input.x = q.x = 300; Object.assign(b, { x: 300 + q.hw * 0.97, y: q.y - 60, vx: 0, vy: 420, w: 0 }); const keen = run(1, () => b.keen > 0); run(0.6);
      return [n > 5, !G.more.fly.length, keen]; })()`);
    assert.deepEqual(more, [true, true, true], 'кирпичи из воды, удар краем');
  });

  // Ссылка на событие ведёт на его уровень и там, где в игру ещё не играли
  await evaluate('localStorage.clear()');
  await tab.send('Page.navigate', { url: base + '/index.html?event=whale' }); await sleep(200); await ready('/index.html');
  assert.equal(await evaluate("document.getElementById('overlay').classList.contains('hidden')"), false, 'сперва меню');
  await go();
  assert.deepEqual(await evaluate('[AK.G.level, AK.Events.only]'), [14, 'whale'], 'ссылка ?event=whale');
  // Мяч видно и в фонтане кита, и у вспыхнувшего кирпича: белый, он сидит в тёмном кольце. Перепад светлоты (L*, 0–100)
  // между мячом и самым тёмным местом сразу за его краем — в каждом из восьми направлений, берём четвёртое с конца
  await evaluate(`(() => { const G = AK.G, up = G.update; G.lives = 6; G.state = 'play'; for (let i = 0; i < 900 && !(G.event && G.event.h > 0.98); i++) { for (const b of G.balls) Object.assign(b, { stuck: false, x: 690, y: 700, vx: 0, vy: -1 }); G.dry = 0; up.call(G, 1 / 60); }
    G.update = () => {}; G.balls.length = 1; G.popups.length = 0; G.balls[0].trail.length = 0; })()`);
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 2, mobile: true }); await sleep(300); // как на телефоне: вполовину мельче кольца не разглядеть
  const contrast = async (x, y) => {
    await evaluate(`(() => { Object.assign(AK.G.balls[0], { x: ${x}, y: ${y}, inW: false }); return new Promise(r => { let n = 5; const f = () => (--n ? requestAnimationFrame(f) : r()); f(); }); })()`);
    const { data } = await tab.send('Page.captureScreenshot', { format: 'png' });
    return evaluate(`(async () => {
      const im = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob()), g = new OffscreenCanvas(im.width, im.height).getContext('2d'); g.drawImage(im, 0, 0);
      const w = document.getElementById('wrap').getBoundingClientRect(), q = im.width / innerWidth, k = w.width / 720 * q, r = AK.G.balls[0].r * k, cx = w.left * q + ${x} * k, cy = w.top * q + ${y} * k;
      const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      const light = (a, d) => { const p = g.getImageData(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), 1, 1).data, Y = 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]); return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903 * Y; };
      const drop = []; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, far = []; for (let d = r; d < r * 2; d += 0.5) far.push(light(a, d)); drop.push(light(a, r * 0.4) - Math.min(...far)); }
      return drop.sort((a, b) => a - b)[3];
    })()`);
  };
  const [fx] = await evaluate('[AK.G.event.x0]'), calm = await contrast(360, 520), spout = await contrast(fx + 6, 620);
  // вспышка — под пятью разными кирпичами, что открыты снизу: один случайный бывает и сам светлый, и тёмный
  const hits = []; for (let j = 0; j < 5; j++) {
    const [bx, by] = await evaluate(`(() => { const all = AK.G.bricks.filter(k => k.alive).sort((a, b) => b.y - a.y), open = all.filter(k => !all.some(q => q !== k && Math.abs(q.x - k.x) < 50 && q.y > k.y && q.y < k.y + 60)), k = open[${j} % open.length];
      for (const q of all) q.flash = 0; k.flash = 0.95; return [k.x, k.y + 26]; })()`);
    hits.push(await contrast(bx, by));
  }
  hits.sort((a, b) => a - b);
  assert.ok(calm > 35 && spout > 30 && hits[2] > 35 && hits[0] > 20, `мяч видно: в чистом поле ${calm.toFixed()}, в фонтане ${spout.toFixed()}, у вспышек ${hits.map(h => h.toFixed())}`);
  console.log(`ball contrast: open ${calm.toFixed()}, whale spout ${spout.toFixed()}, brick flash ${hits[2].toFixed()}`);
  await evaluate("localStorage.clear()");
  assert.equal(tab.events.length, 0, JSON.stringify(tab.events).slice(0, 900));
  console.log('PASS: sea events, bricks from the sea and the edge shot drawn and heard on low and high');
});
