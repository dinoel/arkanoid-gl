'use strict';
// node tests/browser-sticky.cjs — прицел липкой ракетки (js/sticky.js, js/main.js) настоящими касаниями, мышью и
// клавишами: полоса внизу ведёт ракетку, палец на поле целится, отпустил — мяч полетел туда; второй палец целится, пока
// летит другой мяч; мышь — зажать и навести; пробел со стрелками крутит луч.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('sticky', '/index.html', async ({ tab, evaluate, ready, sleep, out }) => {
  const start = async (width, height, mobile) => {
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await tab.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await ready('/index.html');
    await evaluate("localStorage.setItem('brick-tide.coached', 'true'); localStorage.setItem('brick-tide.settings', JSON.stringify({ graphics: 'low', lang: 'en' }))");
    await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
    await evaluate(`(() => {
      const G = AK.G;
      AK.Shoal.only = null; AK.play('classic', { seed: 7, level: 2, score: 0, lives: 3 }); AK.Ufo.step = () => {}; // без гостей: мяч летит один
      // мяч (или несколько) кладём на ракетку настоящим ударом; ещё один — в небе, если нужен
      window.grab = extra => {
        const b = G.balls[0], P = G.paddle;
        G.state = 'play'; G.balls.length = 1; G.pw.sticky = 14; G.event = null; G.powerups.length = 0;
        Object.assign(b, { stuck: false, held: false, sure: false, x: P.x, y: P.y - 50, vx: 0, vy: 500, w: 0, rise: false, straight: false });
        for (let i = 0; i < 60 && !b.stuck; i++) G.update(1 / 60);
        if (extra) G.balls.push({ ...b, stuck: false, held: false, ray: null, x: 360, y: 640, vx: 0, vy: -30, trail: [] });
        const r = document.getElementById('wrap').getBoundingClientRect(), k = r.width / 720;
        return { left: r.x, top: r.y, k, stuck: b.stuck, x: P.x };
      };
      window.now = () => { const b = G.balls[0]; return { stuck: b.stuck, x: G.paddle.x, to: G.input.x, a: b.stuck ? AK.Sticky.angle(G, b) : Math.atan2(b.vy, b.vx), bx: b.x, by: b.y, n: b.ray?.path?.length || 0, point: G.input.point, sticky: G.pw.sticky }; };
      // куда летит мяч сразу после пуска
      window.shots = []; const launch = AK.Sticky.free; AK.Sticky.free = b => { shots.push(Math.atan2(b.vy, b.vx)); launch(b); };
    })()`);
    await sleep(2500);
  };
  const near = (a, b, e, what) => assert.ok(Math.abs(a - b) < e, `${what}: ${a.toFixed(3)} и ${b.toFixed(3)}`);
  const shot = async () => { for (let i = 0; i < 40; i++) { const a = await evaluate('shots.length ? shots.pop() : null'); if (a !== null) return a; await sleep(50); } assert.fail('мяч не полетел'); };
  let v;
  const X = x => v.left + x * v.k, Y = y => v.top + y * v.k;

  // ---------- Телефон ----------
  await start(390, 760, true);
  const touch = (type, ...points) => tab.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id = 1]) => ({ x: X(x), y: Y(y), id })) });
  v = await evaluate('grab()'); assert.ok(v.stuck, 'прилип');
  // полоса под полем ведёт ракетку, луч идёт с того места, где лежит мяч
  await touch('touchStart', [360, 930]); await touch('touchMove', [250, 930]); await sleep(700);
  let s = await evaluate('now()'); assert.ok(s.stuck && !s.point && s.n >= 4, 'луч виден и без прицела'); near(s.x, 250, 12, 'ракетка под пальцем');
  // заехал пальцем на поле — ракетка стоит, луч смотрит на палец
  await touch('touchMove', [420, 500]); await sleep(300); s = await evaluate('now()');
  near(s.x, 250, 12, 'ракетка стоит'); near(s.a, Math.atan2(500 - s.by, 420 - s.bx), 0.04, 'луч на палец');
  await tab.send('Page.captureScreenshot', { format: 'png' }).then(r => fs.writeFileSync(path.join(out, 'sticky-aim.png'), Buffer.from(r.data, 'base64')));
  // вернулся на полосу — снова ведёт ракетку
  await touch('touchMove', [330, 930]); await sleep(500); s = await evaluate('now()'); assert.ok(s.stuck && !s.point); near(s.x, 330, 12, 'снова ведёт');
  await touch('touchMove', [200, 420]); await sleep(150); s = await evaluate('now()'); await touch('touchEnd');
  near(await shot(), s.a, 0.03, 'полетел по лучу'); assert.equal((await evaluate('now()')).stuck, false);
  // касание прямо поля: прицел, а не рывок ракетки
  v = await evaluate('grab()'); const px = (await evaluate('now()')).x;
  await touch('touchStart', [600, 480]); await sleep(120); s = await evaluate('now()'); assert.ok(s.stuck, 'ещё лежит'); near(s.x, px, 6, 'ракетка на месте');
  await touch('touchEnd'); near(await shot(), Math.atan2(480 - s.by, 600 - s.bx), 0.05, 'куда показали');
  // летит ещё один мяч: первый палец ведёт ракетку и на поле, целится второй
  v = await evaluate('grab(true)');
  await touch('touchStart', [360, 600, 1]); await touch('touchMove', [300, 600, 1]); await sleep(400); s = await evaluate('now()');
  assert.ok(s.stuck && !s.point); near(s.x, 300, 14, 'ведёт ракетку');
  await touch('touchStart', [300, 600, 1], [520, 400, 2]); await sleep(120); s = await evaluate('now()'); assert.ok(s.stuck, 'второй палец целится, а не пускает'); near(s.a, Math.atan2(400 - s.by, 520 - s.bx), 0.05, 'на второй палец');
  await touch('touchEnd'); near(await shot(), s.a, 0.05, 'пустил второй палец');
  // отпустил с полосы — летит, куда показывал луч
  v = await evaluate('grab()'); await touch('touchStart', [360, 930]); await sleep(300); s = await evaluate('now()'); await touch('touchEnd');
  near(await shot(), s.a, 0.06, 'с полосы');

  // ---------- Мышь и клавиши ----------
  await start(1100, 800, false);
  const mouse = (type, x, y, buttons = 0) => tab.send('Input.dispatchMouseEvent', { type, x: X(x), y: Y(y), button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  v = await evaluate('grab()');
  await mouse('mouseMoved', 300, 500); await sleep(600); s = await evaluate('now()'); near(s.x, 300, 12, 'мышь ведёт ракетку'); near(s.a, Math.atan2(500 - s.by, 300 - s.bx), 0.05, 'луч на курсор');
  await mouse('mousePressed', 300, 500, 1); await mouse('mouseMoved', 560, 460, 1); await sleep(300); s = await evaluate('now()');
  assert.ok(s.stuck, 'зажата — лежит'); near(s.x, 300, 12, 'зажата — ракетка стоит'); near(s.a, Math.atan2(460 - s.by, 560 - s.bx), 0.04, 'луч за курсором');
  await mouse('mouseReleased', 560, 460); near(await shot(), s.a, 0.04, 'отпустил — полетел');
  const key = (type, code, k) => tab.send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: code === 'Space' ? 32 : 37 });
  v = await evaluate('grab()'); await key('keyDown', 'ArrowLeft', 'ArrowLeft'); await sleep(120); await key('keyUp', 'ArrowLeft', 'ArrowLeft'); await sleep(400);
  s = await evaluate('now()'); assert.ok(!s.point, 'стрелки ведут ракетку, о мыши забыли'); const x0 = s.x;
  await key('keyDown', 'Space', ' '); await sleep(60); await key('keyDown', 'ArrowLeft', 'ArrowLeft'); await sleep(350); await key('keyUp', 'ArrowLeft', 'ArrowLeft'); const s2 = await evaluate('now()');
  assert.ok(s2.stuck && s2.a < s.a - 0.25, `пробел и стрелка крутят луч: ${s.a} ${s2.a}`); near(s2.x, x0, 6, 'ракетка стоит');
  await key('keyUp', 'Space', ' '); near(await shot(), s2.a, 0.04, 'отпустил пробел — полетел');
  console.log('PASS sticky: прицел пальцем, вторым пальцем, мышью и клавишами; мяч летит по лучу');
});
