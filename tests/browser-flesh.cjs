'use strict';
// node tests/browser-flesh.cjs — живой корабль в настоящем браузере (js/flesh-gl.js): его шейдеры собираются, лист плоти приезжает, корпус и
// органы нарисованы, мяч виден даже в плоти, и ошибок WebGL нет — на полной и на лёгкой графике, и пока картинки ещё нет.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('flesh', '/index.html', async ({ tab, evaluate, ready, sleep }) => {
  const until = async (js, what) => { for (let i = 0; i < 300; i++) { if (await evaluate(js)) return; await sleep(100); } assert.fail(what); };
  const open = async graphics => {
    await evaluate(`(() => { const L = localStorage; L.clear(); L.setItem('brick-tide.coached', 'true'); L.setItem('brick-tide.settings', JSON.stringify({ graphics: '${graphics}', lang: 'ru' })); })()`);
    await tab.send('Page.navigate', { url: new URL('/index.html?ship=hive', await evaluate('location.href')).href }); await sleep(250); await ready('/index.html');
    // игра стоит, кадры рисуем сами
    await evaluate(`(() => { const G = AK.G, up = G.update; G.update = () => {}; window.step = n => { for (let i = 0; i < n; i++) { const b = G.balls[0]; G.lives = 3; G.state = 'play'; if (!b.grip && !window.fly) Object.assign(b, { stuck: false, x: 40, y: 760, vx: 0, vy: -1 }); up(1 / 60); } };
      window.look = (x, y, w, h) => { const gl = document.getElementById('gl').getContext('webgl2'); while (gl.getError()); for (let i = 0; i < 3; i++) AK.Draw.frame(G.time += 0.02); const error = gl.getError(), W = gl.canvas.width, H = gl.canvas.height, k = W / 720, px = new Uint8Array(4 * Math.round(w * k) * Math.round(h * k));
        const [vx, vy, ox, oy] = AK.R.view(); const gx = (x * vx + ox + 1) / 2 * W, gy = ((y + h) * vy + oy + 1) / 2 * H; gl.readPixels(Math.round(gx), Math.round(gy), Math.round(w * k), Math.round(h * k), gl.RGBA, gl.UNSIGNED_BYTE, px);
        let r = 0, g = 0, b = 0, max = 0, sq = 0; const n = px.length / 4; for (let i = 0; i < n; i++) { const l = px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]; r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2]; sq += l * l; max = Math.max(max, l); } const mean = (r + g + b) / n; return { error, r: r / n, g: g / n, b: b / n, max, dev: Math.sqrt(Math.max(0, sq / n - mean * mean)) }; }; })()`);
    await evaluate("AK.play('mine', { seed: 9, level: 1, score: 0, lives: 3 })"); assert.equal(await evaluate('AK.G.mine.name'), 'hive');
  };
  await ready('/index.html');
  for (const graphics of ['low', 'high']) {
    await open(graphics);
    await evaluate('step(60); AK.G.mine.scroll += 200; step(5)'); const early = await evaluate('look(100, 200, 500, 200)'); assert.equal(early.error, 0, graphics + ', картинки ещё едут');
    await until('AK.R.fleshReady || (AK.Draw.frame(AK.G.time), false)', 'плоть приехала');
    const hull = await evaluate('(() => { const m = AK.G.mine; return look(60, m.bow + m.scroll - 120, 600, 90); })()'); assert.equal(hull.error, 0, graphics);
    assert.ok(hull.r > hull.b * 1.25 && hull.r > hull.g * 1.25, graphics + ', корпус — мясо: ' + JSON.stringify(hull)); assert.ok(hull.dev > 12, graphics + ', у него есть рельеф: ' + JSON.stringify(hull));
    // мяч у рта в зубах — его всё равно видно
    const at = await evaluate(`(() => { const G = AK.G, b = G.balls[0], all = () => G.mine.pods.flatMap(q => q.bricks).filter(k => k.alive && k.tissue === 'mouth'); for (let i = 0; i < 60 && !all().length; i++) { G.mine.scroll += 60; step(2); } const k = all()[0]; G.mine.scroll += 330 - k.y; step(1); window.fly = true;
      for (const q of G.bricks) if (q !== k && q.y > k.y && Math.abs(q.x - k.x) < q.rad + 60) q.alive = false; Object.assign(b, { stuck: false, x: k.x, y: k.y + k.ey + b.r + 2, vx: 20, vy: -640 });
      for (let i = 0; i < 40 && !(b.grip && b.grip.t > 0.3); i++) step(1); return { in: !!b.grip, x: b.x, y: b.y, r: b.r }; })()`); assert.ok(at.in, 'проглотил');
    const ball = await evaluate(`look(${at.x - at.r}, ${at.y - at.r}, ${at.r * 2}, ${at.r * 2})`); assert.equal(ball.error, 0); assert.ok(ball.max > 600, graphics + ', мяч во рту светится: ' + JSON.stringify(ball));
    // лопнул мешок, ракетка в слизи, пушка плюёт
    await evaluate("(() => { const G = AK.G, k = G.bricks.find(k => k.alive && (k.flesh === 'sac' || k.flesh === 'egg')); G.destroyBrick(k, 0, 0, 300); G.paddle.slime = 2; G.paddle.drips = [{ u: 0, l: 9, t: 0 }]; step(6); })()"); assert.equal((await evaluate('look(100, 200, 400, 400)')).error, 0);
    // бой: вместо глаза рубки — глазница
    await evaluate('(() => { const m = AK.G.mine; for (let i = 0; i < 60 && m.phase === "ship"; i++) { m.scroll = AK.G.T + 10 - m.hullTop; step(4); } step(30); })()'); assert.notEqual(await evaluate('AK.G.mine.phase'), 'ship'); assert.equal((await evaluate('look(100, 200, 400, 400)')).error, 0);
  }
  // другому кораблю программа плоти не нужна: рисует прежняя
  await evaluate("AK.Fleet.kind = () => 'freighter'; AK.play('mine', { seed: 9, level: 1, score: 0, lives: 3 }); step(60)"); assert.equal((await evaluate('look(100, 200, 400, 200)')).error, 0);
});
