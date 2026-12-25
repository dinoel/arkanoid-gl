'use strict';
// node tests/browser-gear.cjs — машины (gear.js, fan.js, bumper.js) с настоящими рисованием и звуком: каждая проделывает
// всё, что умеет, на разном качестве, и в головоломках тоже; выстрел из пушки пальцем; ссылки ?gear=….
// Правила проверяют gear.test.cjs и gear-puzzle.test.cjs, но без экрана. Тарелка и монстры — в browser-crew.cjs.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');
const gearStage = require('./gear-stage.cjs');

withBrowser('gear', '/index.html', async page => {
  const { tab, evaluate, ready, sleep } = page;
  const sounds = ['lava', 'forgeBreak', 'steam', 'pressHeat', 'pressGo', 'pressHit', 'crush', 'printer', 'printed', 'makerDie', 'cannonIn', 'cannonFire', 'whoosh', 'gust', 'bump', 'volt', 'jackpot'];
  const go = await gearStage(page, sounds, async () => {
    const lava = await evaluate(`(() => { const g = level(['lava']), G = AK.G; let crust = 0;
      run(1, away); smash(g.k);
      run(16, () => { away(); const d = g.drops.reduce((m, d) => (!m || d.y > m.y ? d : m), null); if (d && d.y > 500 && G.levelTime < 11) G.input.x = d.x; else G.input.x = g.x > 360 ? 60 : 660; crust = Math.max(crust, G.paddle.crust); }); // прочь от струи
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

    const fan = await evaluate(`(() => { const g = level(['fan']), G = AK.G, b = G.balls[0]; run(1.5, away);
      for (const k of G.bricks) if (!G.isFixed(k) && k.kind !== 'glass') { k.maxHp = 3; k.hp = 1; k.armor = null; }
      const n = G.bricks.filter(k => k.alive).length; AK.Gear.hit(G, g.k, b); run(2.6, away); const torn = n - G.bricks.filter(k => k.alive).length;
      run(5.5, away); Object.assign(b, { stuck: false, x: g.x + 200 * Math.cos(g.a), y: 760, vx: 0, vy: -540 }); run(0.5); return { torn, back: g.power > 0.5 }; })()`);
    assert.ok(fan.torn >= 3 && fan.back, 'вентилятор: ' + JSON.stringify(fan));

    const bumper = await evaluate(`(() => { level(['bumper']); const G = AK.G, b = G.balls[0], out = []; run(1, away);
      for (const g of G.gears) { Object.assign(b, { stuck: false, x: g.x, y: g.y + g.k.circle + b.r + 14, vx: 0, vy: -540 }); run(0.2); out.push(g.lit); }
      const k = G.bricks.find(k => k.alive && !G.isFixed(k)); b.volt = 3; AK.Bumper.zap(G, b, k); const arcs = G.arcs.length; run(1.6, away); return [...out, arcs > 0, G.gears.some(g => g.lit)]; })()`);
    assert.deepEqual(bumper, [true, true, true, true, false], 'бамперы');

    // те же машины в головоломках: лава по жёлобам, ряд сейфа, печать, щит
    const pz = await evaluate(`(() => { const G = AK.G, out = {}, open = i => { AK.playPuzzle(i); run(0.8); G.state = 'play'; away(); }, api = AK.Gear.api;
      const hit = f => AK.Puzzle.hit(G, G.bricks.find(k => k.kind === 'switch' && k.pz.fires === f), api, { precise: true }), hearts = () => G.bricks.filter(k => k.kind === 'heart' && k.alive).length;
      open(12); hit('a'); hit('c'); out.lava = run(6, () => { away(); return hearts() === 3; });
      open(13); hit('b'); run(0.6, away); out.safe = G.gears.map(g => g.n).join('');
      open(14); const g = G.gears[0]; smash(g.sheet[0].k); run(5.6, away); out.back = g.sheet[0].k.alive; smash(g.k); run(1.5, away); out.gone = g.sheet.every(o => !o.k.alive);
      open(17); const h = G.bricks.find(k => k.pz && k.pz.shield === 1), b = G.balls[0]; out.held = AK.Puzzle.shield(G, h, { volt: 0 }, api); b.volt = 2; run(0.4, away); out.open = !AK.Puzzle.shield(G, h, b, api); run(0.3, away);
      return out; })()`);
    assert.deepEqual(pz, { lava: true, safe: '111', back: true, gone: true, held: true, open: true });
  });

  for (const kind of ['fan', 'bumper']) {
    await tab.send('Page.navigate', { url: (await evaluate('location.origin')) + '/index.html?gear=' + kind }); await sleep(300); await ready('/index.html');
    await go();
    assert.ok(await evaluate(`AK.G.gears.length > 0 && AK.G.gears.every(g => g.type === '${kind}')`), 'ссылка ?gear=' + kind);
  }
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
  console.log('PASS: lava, press, printer, cannon, fan, bumpers and machine puzzles drawn and heard on low and high; tap to fire; links');
});
