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
    assert.ok(hull.r > hull.b * 1.12 && hull.r > hull.g * 1.12, graphics + ', корпус — мясо (по нему ползают белые глисты): ' + JSON.stringify(hull)); assert.ok(hull.dev > 12, graphics + ', у него есть рельеф: ' + JSON.stringify(hull));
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
  // путешествие: у каждой части тела свои стены, глисты ползают, личинка вылезает, в лёгких темно — и ни одной ошибки WebGL
  await until('AK.R.bodyWalls() || (AK.Draw.frame(AK.G.time), false)', 'стены тела приехали'); const seen = {};
  for (const zone of ['stomach', 'brood', 'lungs', 'heart', 'brain']) {
    await evaluate(`AK.Body.from = { ship: 'hive', zone: '${zone}' }; AK.play('mine', { seed: 4, level: 1, score: 0, lives: 3 }); step(2); AK.G.mine.scroll += 110; step(${zone === 'lungs' ? 400 : 30})`); assert.equal(await evaluate('AK.G.mine.body.zone'), zone);
    if (zone === 'stomach') await evaluate('(() => { const c = AK.G.mine.body.cramp; c.wait = 0; c.t = 1; step(130); if (!(c.amp > 0.5)) throw new Error("нет спазма: " + c.phase); })()');
    if (zone === 'brood') await evaluate('(() => { const o = AK.G.mine.body; step(2); for (const k of o.eggs.slice(0, 3)) k.due = 0.3; step(40); if (!o.larvae.length) throw new Error("не вылупились"); })()');
    if (zone === 'heart') { // сломали половину сердца: на его месте мокрая красная рана, а не тёмный остов
      const at = await evaluate(`(() => { const G = AK.G, q = G.mine.pods.find(q => q.name === 'heart'), L = q.bricks.filter(k => k.alive && k.flesh && !k.gun).sort((a, b) => a.x - b.x).slice(0, 8); for (const k of L) G.destroyBrick(k, 0, 0, 300); step(90); const x = L.reduce((s, k) => s + k.bx, 0) / L.length - q.x, y = L.reduce((s, k) => s + k.by, 0) / L.length - q.y, p = AK.Gore.at(q, x, y); return { x: p[0], y: p[1] + G.mine.scroll, taps: q.sore.taps.length, wall: G.mine.flesh.gore.used }; })()`);
      const w = await evaluate(`look(${at.x - 34}, ${at.y - 34}, 68, 68)`); assert.equal(w.error, 0); assert.ok(at.taps > 0 && at.wall); assert.ok(w.r > w.g * 1.35 && w.r > w.b * 1.35 && w.r > 14, 'рана красная: ' + JSON.stringify(w)); assert.ok(w.dev > 8, 'и с рельефом: ' + JSON.stringify(w));
      // орган сорвался — на стене, где он висел, та же мокрая рана, а не чистая стена
      const was = await evaluate(`(() => { const q = AK.G.mine.pods.find(q => q.name === 'heart'); for (const k of q.beams) if (k.alive) AK.G.destroyBrick(k, 0, 0, 300); step(80); const o = AK.G.mine.flesh.gore.scars[0]; return o && { n: o.sore.cells.length, x: o.x + o.dx, y: o.y + o.dy + AK.G.mine.scroll, mode: q.mode, live: o.sore.slot }; })()`); assert.ok(was && was.n > 10 && was.mode !== 'hang', JSON.stringify(was));
      const h = await evaluate(`look(${was.x - 40}, ${was.y - 60}, 80, 80)`); assert.equal(h.error, 0); assert.ok(h.dev > 8 && h.r > h.g * 1.2, 'рана на стене: ' + JSON.stringify(h)); await evaluate('step(60)');
    }
    const s = seen[zone] = await evaluate('(() => { const m = AK.G.mine; return look(60, m.bow + m.scroll - 190, 600, 150); })()'); assert.equal(s.error, 0, zone); assert.ok(s.dev > 6, zone + ', у стены есть рельеф: ' + JSON.stringify(s)); assert.ok(await evaluate('AK.BodyDraw.test.worms.length > 10'));
  }
  assert.ok(seen.stomach.r > seen.stomach.b * 1.5 && seen.stomach.g > seen.stomach.b, 'желудок жёлто-бурый: ' + JSON.stringify(seen.stomach)); assert.ok(seen.brain.b > seen.brain.g, 'у мозга стены холодные: ' + JSON.stringify(seen.brain));
  assert.ok(seen.lungs.r + seen.lungs.g + seen.lungs.b < 0.8 * (seen.stomach.r + seen.stomach.g + seen.stomach.b), 'в лёгких темнее: ' + JSON.stringify(seen));
  await evaluate('AK.Body.from = null');
  // другому кораблю программа плоти не нужна: рисует прежняя
  await evaluate("AK.Fleet.kind = () => 'freighter'; AK.play('mine', { seed: 9, level: 1, score: 0, lives: 3 }); step(60)"); assert.equal((await evaluate('look(100, 200, 400, 200)')).error, 0);
  // ссылка на часть тела; проиграл — «Продолжить» с неё же
  await tab.send('Page.navigate', { url: new URL('/index.html?ship=hive&zone=brood', await evaluate('location.href')).href }); await sleep(250); await ready('/index.html'); const text = id => evaluate(`document.getElementById('${id}').textContent`);
  await evaluate("document.getElementById('goMine').click()"); await until("AK.G.mine && !AK.G.demo && AK.G.mine.body.zone === 'brood'", 'начали с кладки'); await evaluate("AK.G.lives = 1; for (const b of AK.G.balls) Object.assign(b, { stuck: false, x: 60, y: 1100, vx: 0, vy: 300 }); AK.G.state = 'play'");
  await until("document.getElementById('overlay').dataset.screen === 'over' && !document.getElementById('overlay').classList.contains('hidden')", 'игра кончилась'); assert.equal(await text('againText'), 'ПРОДОЛЖИТЬ'); assert.equal(await text('againLevel'), 'КЛАДКА'); await sleep(1600);
  await evaluate("document.getElementById('again').click()"); await until("AK.G.mine && AK.G.lives === 3 && AK.G.mine.body.zone === 'brood' && document.getElementById('overlay').classList.contains('hidden')", 'продолжили с кладки');
});
