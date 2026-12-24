'use strict';
// node tests/browser-gear.cjs — машины (gear.js) и летающая тарелка (ufo.js) с настоящими рисованием и звуком: каждая проходит
// всё, что умеет, на разном качестве; выстрел из пушки пальцем; ссылки ?gear=… и сбитая тарелка в сохранённой игре.
// Правила проверяют gear.test.cjs и ufo.test.cjs, но без экрана.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('gear', '/index.html', async ({ tab, evaluate, ready, sleep }) => {
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 0.5, mobile: true });
  await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await ready('/index.html');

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
  for (const [graphics, every] of [['low', 10], ['high', 45]]) { // на высоком кадр долгий: видеокарты в проверке нет
    await evaluate(settings(graphics));
    await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
    await evaluate(setup(every));
    const t0 = Date.now();

    const lava = await evaluate(`(() => { const g = level(['lava']), G = AK.G; let crust = 0;
      run(1, away); smash(g.k);
      run(16, () => { away(); const d = g.drops.reduce((m, d) => (!m || d.y > m.y ? d : m), null); if (d && d.y > 500 && G.levelTime < 11) G.input.x = d.x; else G.input.x = 660; crust = Math.max(crust, G.paddle.crust); });
      return { crust, stones: G.stones.length }; })()`);
    assert.ok(lava.crust > 1, 'корка: ' + lava.crust);
    assert.ok(lava.stones > 0, 'камни на дне');

    const press = await evaluate("(() => { const g = level(['press']), n = g.bricks.length; run(11, away); return n - g.bricks.length; })()");
    assert.ok(press > 0, 'пресс толкнул ряд');

    const maker = await evaluate("(() => { const g = level(['maker']); run(12, away); const n = g.made.filter(k => k.alive).length; smash(g.k); run(1.5, away); return [n, g.made.filter(k => k.alive).length]; })()");
    assert.ok(maker[0] >= 4 && maker[1] === 0, 'принтер: ' + maker);

    const cannon = await evaluate(`(() => { const g = level(['cannon']), G = AK.G, b = G.balls[0];
      const put = () => Object.assign(b, { stuck: false, x: g.x, y: g.y + 90, vx: 0, vy: -500, pierce: 0 });
      put(); const got = run(1, () => g.ball === b); run(1.5); G.input.fire = true; run(0.1); const shot = !g.ball && g.cool > 0; run(1.2); return [got, shot]; })()`);
    assert.deepEqual(cannon, [true, true], 'пушка поймала и выстрелила');

    const ufo = await evaluate(`(() => { const G = AK.G; level([], true); const u = G.ufo, b = G.balls[0]; let mobs = 0;
      run(10, () => { away(); mobs = Math.max(mobs, G.mobs.length); });
      for (const type of ['jelly', 'urchin', 'trilo']) AK.Ufo.spawn(G, type, 360, 400);
      run(1.5, away); const m = AK.Ufo.spawn(G, 'jelly', 360, 600); // летает, так что мяч шлём под него, пока не попадёт
      run(3, () => { if (b.vy > -300 || b.y < m.y) Object.assign(b, { stuck: false, x: m.x, y: m.y + 60, vx: 0, vy: -500 }); return m.dead; }); run(0.3, away);
      G.mobs = []; // при толпе тарелка не прилетает
      run(40, () => { away(); if (u.phase === 'wait') u.wait = Math.min(u.wait, 0.5); return u.phase === 'hover'; });
      G.powerups = []; G.pw.fire = 0; // пойманный «огонь» сбил бы её и обычным мячом
      Object.assign(b, { x: u.x, y: u.y + 80, vx: 0, vy: -500 }); run(0.3); const shield = u.phase === 'hover';
      Object.assign(b, { x: u.x, y: u.y + 80, vx: 0, vy: -500, burn: 3 }); run(0.3); const down = u.phase === 'fall';
      run(14, away); return { mobs, shield, down, wrecks: G.wrecks.length }; })()`);
    assert.ok(ufo.mobs >= 2 && ufo.shield && ufo.down && ufo.wrecks === 1, JSON.stringify(ufo));

    const heard = await evaluate('[...heard]');
    for (const s of ['lava', 'forgeBreak', 'steam', 'pressHeat', 'pressGo', 'pressHit', 'crush', 'printer', 'printed', 'makerDie', 'cannonIn', 'cannonFire',
      'ufoCome', 'ufoHum', 'ufoShield', 'ufoGo', 'ufoDown', 'mobOut', 'mobDie']) assert.ok(heard.includes(s), graphics + ': слышно ' + s);
    console.log(graphics, Math.round((Date.now() - t0) / 1000) + ' s');
  }

  // Сбитая тарелка записана вместе с игрой и лежит на дне, когда игра продолжается
  await evaluate(`(() => { const G = AK.G; AK.Gear.only = null; AK.Ufo.soon = false; AK.play('classic', { seed: 7, level: 2, score: 0, lives: 3, wrecks: [[300, 0.2]] }); })()`);
  assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('brick-tide.run')).wrecks"), [[300, 0.2]]);
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
  const go = async () => { await evaluate("document.getElementById('goClassic').click()"); for (let i = 0; i < 100 && (await evaluate('AK.G.demo')); i++) await sleep(50); };
  await go();
  assert.deepEqual(await evaluate('[AK.G.level, AK.G.wrecks.length]'), [2, 1], 'продолжили — тарелка на месте');

  // По ссылке — сразу эта машина; поднял палец — выстрел
  await tab.send('Page.navigate', { url: (await evaluate('location.origin')) + '/index.html?gear=cannon' }); await sleep(300); await ready('/index.html');
  const run0 = await evaluate("localStorage.getItem('brick-tide.run')");
  await go();
  assert.deepEqual(await evaluate('[AK.G.level, ...AK.G.gears.map(g => g.type)]'), [5, 'cannon']);
  await evaluate("(() => { const G = AK.G, g = G.gears[0], b = G.balls[0]; G.state = 'play'; Object.assign(b, { stuck: false, grip: { x: g.x, y: g.y, hide: true } }); Object.assign(g, { ball: b, in: 0.5, ph: 0 }); })()");
  const touch = (type, x) => tab.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 600, id: 1 }] });
  await touch('touchStart', 200); await sleep(80);
  assert.ok(await evaluate('!!AK.G.gears[0].ball'), 'палец лёг — ещё держит');
  await touch('touchEnd');
  for (let i = 0; i < 40 && (await evaluate('!!AK.G.gears[0].ball')); i++) await sleep(50);
  assert.ok(await evaluate('!AK.G.gears[0].ball && AK.G.gears[0].cool > 0'), 'палец поднят — выстрел');
  assert.equal(await evaluate("localStorage.getItem('brick-tide.run')"), run0, 'по ссылке свой уровень игрока цел');
  assert.equal(tab.events.length, 0, JSON.stringify(tab.events).slice(0, 900));
  console.log('PASS: lava, press, printer, cannon, saucer and monsters drawn and heard on low and high; tap to fire; wrecks saved');
});
