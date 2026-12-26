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
  await evaluate("localStorage.clear()");
  assert.equal(tab.events.length, 0, JSON.stringify(tab.events).slice(0, 900));
  console.log('PASS: sea events, bricks from the sea and the edge shot drawn and heard on low and high');
});
