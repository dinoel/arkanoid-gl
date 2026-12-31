'use strict';
// node tests/browser-crew.cjs — летающая тарелка (ufo.js) и дела монстров (crew.js) с настоящими рисованием и звуком, на
// разном качестве; сбитая тарелка в сохранённой игре. Правила проверяют ufo.test.cjs и crew.test.cjs, но без экрана.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');
const gearStage = require('./gear-stage.cjs');

withBrowser('crew', '/index.html', async page => {
  const { tab, evaluate, ready, sleep } = page;
  const sounds = ['ufoCome', 'ufoHum', 'ufoShield', 'ufoGo', 'ufoHurt', 'ufoDown', 'mobOut', 'mobDie', 'mobSip', 'mobGive', 'guardOn', 'heal', 'bombHeat', 'bombDrop', 'bombKick', 'slam'];
  const go = await gearStage(page, sounds, async () => {
    const ufo = await evaluate(`(() => { const G = AK.G; level([], true); const u = G.ufo, b = G.balls[0]; let mobs = 0;
      run(10, () => { away(); mobs = Math.max(mobs, G.mobs.length); });
      for (const type of ['jelly', 'urchin', 'trilo']) AK.Ufo.spawn(G, type, 360, 400);
      run(1.5, away); const m = AK.Ufo.spawn(G, 'jelly', 360, 600); // летает, так что мяч шлём под него, пока не попадёт
      run(3, () => { if (b.vy > -300 || b.y < m.y) Object.assign(b, { stuck: false, x: m.x, y: m.y + 60, vx: 0, vy: -500 }); return m.dead; }); run(0.3, away);
      G.mobs = []; // при толпе тарелка не прилетает
      run(40, () => { away(); if (u.phase === 'wait') u.wait = Math.min(u.wait, 0.5); return u.phase === 'hover'; });
      G.powerups = []; G.pw.fire = b.heat = b.burn = 0; // пойманный «огонь» сбил бы щит и обычным мячом
      Object.assign(b, { x: u.x, y: u.y + 80, vx: 0, vy: -500 }); run(0.3); const shield = u.phase === 'hover' && !u.bare;
      Object.assign(b, { x: u.x, y: u.y + 80, vx: 0, vy: -500, burn: 3, seen: 1e9 }); run(0.5); const bare = u.bare > 0;
      Object.assign(b, { x: u.x, y: u.y + 80, vx: 0, vy: -500, burn: 0 }); run(0.3); const down = u.phase === 'fall';
      run(14, away); return { mobs, shield, bare, down, wrecks: G.wrecks.length }; })()`);
    assert.ok(ufo.mobs >= 2 && ufo.shield && ufo.bare && ufo.down && ufo.wrecks === 1, JSON.stringify(ufo));

    // чем заняты монстры (crew.js): медуза обирает кирпич и сдаёт золото тарелке, панцирник чинит, бомба ежа отбита вверх
    const crew = await evaluate(`(() => { const G = AK.G, out = {}; level([], true); const u = G.ufo; u.wait = 1e9; G.pw.fire = 0;
      const hire = type => { G.mobs = []; G.crew.m = null; const m = AK.Ufo.spawn(G, type, 360, 520); G.crew.rest = 0; return m; };
      const loot = G.loot.gold; hire('jelly'); G.powerups.push({ type: 'slow', x: 200, y: 200, vx: 0, vy: 0, a: 0, t: 0 });
      out.stole = run(14, () => { away(); return G.mobs[0].gold === 5; }); out.gave = run(12, () => { away(); return G.loot.gold === loot + 5; });
      run(3, () => { away(); return u.phase === 'wait'; }); u.wait = 1e9;
      for (const k of G.bricks) k.food = false;
      const j = hire('jelly'); G.powerups = [{ type: 'laser', x: 380, y: 330, vx: 0, vy: -90, a: 0, t: 0 }]; out.cap = run(4, () => { away(); return j.cap === 'laser'; }); run(0.6, away);
      for (const k of G.bricks) if (k.alive && k.maxHp - k.plus === 1) { k.maxHp = 3; k.plus = 0; k.hp = 1; k.cracks = [[-9, -3, 0, 4, 9, -2]]; }
      const t = hire('trilo'); run(12, () => { away(); return t.job && t.job.s === 'on'; }); const k = t.job.k; out.fixed = run(6, () => { away(); return k.fixed === 2; });
      t.cd = 0; G.lasers.push({ x: k.x, y: k.y + k.rad + 40 }); run(0.3, away); out.cover = t.hp === 1 && k.hp === 3;
      hire('urchin'); out.bomb = run(12, () => { away(); return G.shots.some(s => s.kind === 'bomb'); }); run(0.4, away);
      const n = G.bricks.filter(q => q.alive).length; G.mobs = []; AK.Crew.kick(G, G.shots[0], 0, -1); run(1.5, away); out.boom = G.bricks.filter(q => q.alive).length < n;
      for (const q of G.bricks) q.hp = 1;
      hire('urchin'); run(12, () => { away(); return G.shots.length; }); G.mobs = []; run(4, () => { away(); G.input.x = G.shots[0] && G.shots[0].x < 360 ? 640 : 80; return !G.shots.length; }); out.wet = !G.paddle.stun;
      return out; })()`);
    assert.deepEqual(crew, { stole: true, gave: true, cap: true, fixed: true, cover: true, bomb: true, boom: true, wet: true });
  });

  // Сбитая тарелка записана вместе с игрой и лежит на дне, когда игра продолжается
  await evaluate(`(() => { const G = AK.G; AK.Gear.only = null; AK.Ufo.soon = false; AK.play('classic', { seed: 7, level: 2, score: 0, lives: 3, wrecks: [[300, 0.2]] }); })()`);
  assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('brick-tide.run')).wrecks"), [[300, 0.2]]);
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
  await go();
  assert.deepEqual(await evaluate('[AK.G.level, AK.G.wrecks.length]'), [2, 1], 'продолжили — тарелка на месте');
  assert.equal(tab.events.length, 0, JSON.stringify(tab.events).slice(0, 900));
  console.log('PASS: saucer and monsters drawn and heard on low and high; wrecks saved');
});
