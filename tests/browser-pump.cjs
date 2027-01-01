'use strict';
// node tests/browser-pump.cjs — водомёт (js/pump.js, js/main.js) настоящими касаниями, мышью и клавишей: залп — по двойному тапу
// любым пальцем, двойному щелчку и стрелке вверх; одиночные касания, ведение пальцем и далёкие друг от друга тапы его не
// пускают; подсказка пропадает навсегда, когда игрок выстрелил. Заодно — что программа воды собралась и столб виден.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('pump', '/index.html', async ({ tab, evaluate, ready, sleep, out }) => {
  const start = async (width, height, mobile, graphics = 'low') => {
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await tab.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await ready('/index.html');
    await evaluate(`localStorage.clear(); localStorage.setItem('brick-tide.coached', 'true'); localStorage.setItem('brick-tide.settings', JSON.stringify({ graphics: '${graphics}', lang: 'en' }))`);
    await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
    await evaluate(`(() => {
      const G = AK.G, W = AK.Water, step = G.update;
      AK.play('classic', { seed: 7, level: 2, score: 0, lives: 3 }); AK.Ufo.step = () => {};
      // мяч висит в стороне, море — у отметки, пока не выстрелили
      window.w = 100; G.update = dt => { const b = G.balls[0]; if (b && G.state === 'play') Object.assign(b, { stuck: false, x: 60, y: 420, vx: 0, vy: -1 }); if (w && G.pump.phase === 'idle') W.level = W.levelT = 900 - w; step(dt); };
      window.put = v => { w = v; G.state = 'play'; G.lives = 3; Object.assign(G.pump, { phase: 'idle', t: 0, dry: 0 }); G.pump.nodes.length = 0; G.powerups.length = 0;
        const r = document.getElementById('wrap').getBoundingClientRect(); return { left: r.x, top: r.y, k: r.width / 720, shots: G.pump.shots }; };
      window.now = () => ({ phase: G.pump.phase, shots: G.pump.shots, x: G.paddle.x, nodes: G.pump.nodes.length, known: AK.Pump.known, saved: localStorage.getItem('brick-tide.cannon'), banner: document.getElementById('bannerTitle').textContent, sub: document.getElementById('bannerSub').textContent, up: +document.getElementById('banner').style.opacity });
    })()`);
    await sleep(2500);
  };
  let v;
  const X = x => v.left + x * v.k, Y = y => v.top + y * v.k;
  // Время касаний задаём сами: промежутки между ними не зависят от того, насколько занята машина
  let clock = 0;
  const wait = async ms => { clock += ms / 1000; await sleep(ms); }, fresh = () => { clock = Math.max(clock + 1, Date.now() / 1000); };
  const touch = (type, ...points) => tab.send('Input.dispatchTouchEvent', { type, timestamp: clock, touchPoints: points.map(([x, y, id = 1]) => ({ x: X(x), y: Y(y), id })) });
  const tap = async (x, y, ms = 40) => { await touch('touchStart', [x, y]); await wait(ms); await touch('touchEnd'); };
  const idle = async what => { await sleep(250); const s = await evaluate('now()'); assert.equal(s.shots, v.shots, what); };
  const fired = async what => { for (let i = 0; i < 20; i++) { const s = await evaluate('now()'); if (s.shots === v.shots + 1) return s; await sleep(40); } assert.fail('не выстрелил: ' + what); };

  const hint = async re => { for (let i = 0; i < 60; i++) { const s = await evaluate('now()'); if (s.banner === 'WATER CANNON READY!') { assert.match(s.sub, re); return s; } await sleep(100); } assert.fail('нет подсказки'); };

  // ---------- Телефон ----------
  await start(390, 760, true, 'high');
  v = await evaluate('put(100)');
  let s = await hint(/^Double tap/); assert.equal(s.known, false);
  fresh(); await tap(360, 930); await idle('один тап');
  fresh(); await tap(360, 930); await wait(500); await tap(360, 930); await idle('два тапа с перерывом');
  fresh(); await tap(120, 930); await wait(60); await tap(600, 930); await idle('тапы в разных местах');
  fresh(); await tap(360, 930, 420); await wait(60); await tap(360, 930); await idle('первое касание долгое — ракетку вели');
  // Снимаем геометрию обеих струй в одном настоящем кадре, когда столб уже поднялся выше сопел.
  await evaluate(`(() => {
    const { R, PumpGL, Pump, G } = AK, jet = R.jet;
    window.feeds = [];
    R.jet = (a, b, c, d) => {
      if (a[5] === PumpGL.FEED && G.pump.nodes.length > 8) {
        const x = (c[0] + d[0]) / 2, y = (c[1] + d[1]) / 2;
        feeds.push({ side: Math.sign((a[0] + b[0]) / 2 - G.paddle.x), x, y, stream: Pump.at(G.pump, y) });
        if (feeds.length === 2) R.jet = jet;
      }
      jet(a, b, c, d);
    };
  })()`);
  fresh(); await tap(360, 930); await wait(80); await tap(368, 936); s = await fired('двойной тап под полем'); assert.equal(s.phase, 'drink'); assert.equal(s.known, true); assert.equal(s.saved, 'true');
  // На программном WebGL три секунды могут пройти ещё во время набора воды. Ждём кадры самого залпа.
  const feeds = await evaluate(`(async () => {
    w = 0;
    for (let i = 0; i < 150 && feeds.length < 2 && AK.G.pump.phase !== 'idle'; i++) await new Promise(requestAnimationFrame);
    return feeds;
  })()`);
  assert.equal(feeds.length, 2, 'столб встал, в него бьют обе струи');
  await tab.send('Page.captureScreenshot', { format: 'png' }).then(r => fs.writeFileSync(path.join(out, 'pump-jet.png'), Buffer.from(r.data, 'base64')));
  assert.deepEqual(feeds.map(f => f.side).sort(), [-1, 1], 'по струе с каждого края');
  assert.equal(feeds[0].y, feeds[1].y, 'струи сходятся на одной высоте');
  for (const f of feeds) assert.ok(f.stream !== null && Math.abs(f.stream - f.x) < 0.01, 'обе струи попадают в ось столба');
  // первый палец ведёт ракетку, двойной тап — вторым (поднять один палец из двух отладчик не умеет — второй шлём сами)
  await sleep(2500); v = await evaluate('put(100)'); fresh(); await touch('touchStart', [300, 930]); await wait(500); await idle('один палец ведёт');
  const second = (...types) => evaluate(`for (const t of ${JSON.stringify(types)}) document.elementFromPoint(${X(520)}, ${Y(700)}).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 77, clientX: ${X(520)}, clientY: ${Y(700)} }))`);
  await second('pointerdown', 'pointerup'); await idle('один тап вторым пальцем'); await sleep(200);
  await second('pointerdown', 'pointerup', 'pointerdown', 'pointerup'); s = await fired('двойной тап вторым пальцем'); assert.ok(Math.abs(s.x - 300) < 12, 'ракетка осталась под первым: ' + s.x); await touch('touchEnd');
  // воды мало — залпа нет
  await sleep(400); v = await evaluate('put(60)'); await sleep(300); fresh(); await tap(360, 930); await wait(60); await tap(360, 930); await idle('ниже отметки');

  // ---------- Мышь и клавиша ----------
  await start(1100, 760, false);
  const mouse = (type, x, y) => tab.send('Input.dispatchMouseEvent', { type, timestamp: clock, x: X(x), y: Y(y), button: 'left', clickCount: 1 });
  const click = async (x, y) => { await mouse('mousePressed', x, y); await wait(30); await mouse('mouseReleased', x, y); };
  v = await evaluate('put(100)'); await hint(/^Double click or ↑/);
  fresh(); await click(360, 600); await idle('один щелчок');
  fresh(); await click(360, 600); await wait(70); await click(361, 601); await fired('двойной щелчок');
  await sleep(300); v = await evaluate('put(100)'); await sleep(200);
  const key = type => tab.send('Input.dispatchKeyEvent', { type, code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
  await key('keyDown'); await key('keyUp'); await fired('стрелка вверх');
  // на паузе молчит
  await sleep(300); v = await evaluate('put(100)'); await evaluate("dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' }))"); await sleep(150); await key('keyDown'); await key('keyUp'); await idle('пауза');
  console.log('PASS pump: двойной тап, второй палец, двойной щелчок и стрелка; одиночные и медленные касания молчат; подсказка до первого залпа');
});
