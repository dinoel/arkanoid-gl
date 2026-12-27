'use strict';
// node tests/browser-boss.cjs [часть, например 1/2] — каждый босс от сборки до гибели с настоящими рисованием и звуком: стреляет всем, что
// умеет, целый и разбитый. Логику боя проверяет boss.test.cjs, но без экрана: ошибка в рисовании снаряда там не видна.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('boss' + (process.argv[2] || '').replace(/^(.+)\/.*/, '-$1'), '/index.html', async ({ tab, evaluate, ready, sleep }) => {
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 0.5, mobile: true });
  await ready('/index.html');
  await evaluate("localStorage.setItem('brick-tide.coached', 'true'); localStorage.setItem('brick-tide.settings', JSON.stringify({ graphics: 'low', lang: 'en' }))");
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');

  // Игра стоит, шаги — по команде
  await evaluate(`(() => {
    const G = AK.G, draw = AK.Draw.frame, update = G.update;
    G.update = () => {}; AK.Draw.frame = () => {};
    AK.A.init();
    const shots = new Set();
    window.run = (secs, each, every = 6) => {
      for (let i = 0; i < secs * 60; i++) {
        if (each) each();
        G.lives = 6; G.dry = 0;
        update.call(G, 1 / 60);
        for (const s of G.shots) shots.add(s.kind);
        if (i % every === 0) { draw(G.time); AK.UI.hud(0.1); }
      }
    };
    window.duel = kind => {
      AK.Boss.only = kind;
      AK.play('classic', { seed: 7, level: 4, score: 0, lives: 6 });
      const bs = G.boss, c = bs.core, away = () => { for (const b of G.balls) if (!b.grip) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 }); };
      shots.clear();
      run(3.2, null, 30);
      G.state = 'play';
      const quick = () => { away(); bs.cool = Math.min(bs.cool, 0.4); };
      run(7, quick);                                       // целый
      const guards = G.escort.wave;                        // свита (escort.js) пришла; разбиваем её по одному кирпичу
      for (let i = 0; i < 30 && G.escort.list.length; i++) { const k = G.escort.list.find(k => k.alive && !k.ghost && !k.esc.fly); if (k) G.damageBrick(k, 1, k.x, k.y, 0, -500, 0.2, 0, 1, null); run(0.25, quick, 3); }
      for (const k of [...bs.parts]) if (k.alive && k.vital) G.destroyBrick(k, 0, 0, 300);
      run(5, quick);                                       // без рук
      for (const k of [...bs.parts]) if (k.alive && k !== c && k.kind !== 'steel' && bs.spare(k, 99)) G.destroyBrick(k, 0, 0, 300);
      if (!bs.worth && c.alive) c.hp = Math.min(c.hp, 2);
      run(6, quick);                                       // одно сердце
      if (c.alive) bs.api.destroy(c, true);
      run(3);                                              // рассыпается
      return { shots: [...shots], dying: bs.dying, over: G.state, guards };
    };
  })()`);
  // 1/2 — только первая половина боссов: на GitHub обе идут разом, иначе медленной машине не хватает пяти минут
  const [part, of] = (process.argv[2] || '1/1').split('/').map(Number), all = await evaluate('AK.Boss.order(1)');
  assert.equal(all.length, 10, all.join(' '));
  const seen = {}, mine = all.filter((_, i) => i % of === part - 1);
  for (const kind of mine) {
    seen[kind] = await evaluate(`duel('${kind}')`);
    assert.ok(seen[kind].dying, kind + ' повержен');
    assert.ok(seen[kind].guards > 0, kind + ' привёл свиту');
    assert.ok(seen[kind].shots.length > 0 || kind === 'gorgon', kind + ' стрелял');
  }
  assert.ok(mine.length >= 10 / of - 1, 'часть ' + process.argv[2]);

  // Сбой в одном кадре не останавливает игру
  await evaluate("(() => { let bad = 3; AK.Draw.frame = () => { window.frames_ = (window.frames_ || 0) + 1; if (bad-- > 0) throw new Error('кадр не нарисован'); }; })()");
  for (let i = 0; i < 100 && !(await evaluate('window.frames_ > 5')); i++) await sleep(100); // на слабой машине кадры редкие
  assert.ok(await evaluate('window.frames_ > 5'), 'после сбоя кадры идут дальше');
  assert.equal(tab.events.length, 3, JSON.stringify(tab.events).slice(0, 900));
  console.log('PASS: ' + (of > 1 ? mine.length + ' bosses' : 'every boss') + ' from assembly to defeat, all shots drawn and heard: ' + Object.entries(seen).map(([k, v]) => k + ' ' + v.shots.join('+')).join(', ') + '; a broken frame does not stop the game.');
});
