'use strict';
// Сцена для browser-gear.cjs и browser-crew.cjs: телефон, игра стоит, а шагает по команде из проверки. На каждом
// качестве — свой заход, в конце сверяется, все ли звуки прозвучали.
const assert = require('node:assert/strict');

// Игра стоит, шаги — по команде; снаружи — только что нажато
const setup = every => `(() => {
  const G = AK.G, draw = AK.Draw.frame, update = G.update, A = AK.A;
  G.update = () => {}; AK.Draw.frame = () => {};
  A.init();
  window.heard = new Set();
  for (const k of Object.keys(A)) if (typeof A[k] === 'function' && !['init', 'magnet', 'note', 'now', 'sleep'].includes(k)) { const f = A[k]; A[k] = (...a) => { heard.add(k); return f(...a); }; }
  window.run = (secs, each) => {
    for (let i = 0; i < secs * 60; i++) {
      if (each && each()) return true;
      G.lives = 6; G.dry = 0;
      update.call(G, 1 / 60);
      if (i % ${every} === 0) { draw(G.time); AK.UI.hud(0.1); }
    }
    return false;
  };
  window.away = () => { for (const b of G.balls) if (!b.grip) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 }); };
  window.level = (kinds, ufo) => {
    AK.Gear.only = kinds; AK.Ufo.soon = !!ufo;
    AK.play('classic', { seed: 7, level: 5, score: 0, lives: 6 });
    if (!ufo) G.ufo = null;
    run(1.2); G.state = 'play'; away();
    return G.gears[0];
  };
  window.smash = k => { k.hp = 1; G.destroyBrick(k, 0, 0, 400, false, 5, { x: k.x, y: k.y }); };
})()`;
const settings = g => `localStorage.setItem('brick-tide.coached', 'true'); localStorage.setItem('brick-tide.settings', JSON.stringify({ graphics: '${g}', lang: 'en' }))`;

module.exports = async function gearStage({ tab, evaluate, ready, sleep }, sounds, act) {
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 0.5, mobile: true });
  await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await ready('/index.html');
  for (const [graphics, every] of [['low', 10], ['high', 45]]) { // на высоком кадр долгий: видеокарты в проверке нет
    await evaluate(settings(graphics));
    await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
    await evaluate(setup(every));
    const t0 = Date.now();
    await act();
    const heard = await evaluate('[...heard]');
    for (const s of sounds) assert.ok(heard.includes(s), graphics + ': слышно ' + s);
    console.log(graphics, Math.round((Date.now() - t0) / 1000) + ' s');
  }
  await evaluate(settings('low')); // дальше картинку не проверяют, а на низком всё идёт быстрее
  // Нажать «играть» в меню и в карточке с рыбками, если она есть, и дождаться игры
  return async () => { await evaluate("document.getElementById('goClassic').click(); AK.Chart.play()"); for (let i = 0; i < 100 && (await evaluate('AK.G.demo')); i++) await sleep(50); };
};
