'use strict';
// node tests/browser-strict.cjs — вся игра (PART=ships, body, seas или puzzles — часть) на «строгой» видеокарте. Здесь рисует процессор: синус у него точный, а степень и корень от чуть
// отрицательного числа сходят с рук. У телефонов не так: синус бывает −1,0005, pow от отрицательного — «не число» (NaN), и одна такая точка
// через свечение заливала чёрным весь экран (так было с «Инкубатором»). Тест подменяет sin, cos, pow и sqrt в каждом шейдере на телефонные,
// а «не число» красит пурпуром — и ищет пурпур на холсте: во всех морях, боях, головоломках и на всех кораблях. Бывает и настоящий пурпур (осколки
// малинового кирпича под прожектором), поэтому кадр с находкой рисуется ещё раз с зелёной меткой: «не число» позеленеет, осколок — нет.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

const PART = process.env.PART || '', part = name => !PART || PART === name;
const STRICT = `(() => {
  const P = WebGL2RenderingContext.prototype, source = P.shaderSource, NAN = 'uintBitsToFloat(0x7fc00000u)', K = '1.0005';
  const each = f => 'vec2 ' + f('vec2', ['x', 'y']) + ' vec3 ' + f('vec3', ['x', 'y', 'z']) + ' vec4 ' + f('vec4', ['x', 'y', 'z', 'w']);
  const HEAD = 'float xpow(float x, float y) { return x < 0.0 || (x == 0.0 && y <= 0.0) ? ' + NAN + ' : pow(x, y); } float xsqrt(float x) { return x < 0.0 ? ' + NAN + ' : sqrt(x); }'
    + each((t, c) => 'xpow(' + t + ' x, ' + t + ' y) { return ' + t + '(' + c.map(i => 'xpow(x.' + i + ', y.' + i + ')').join(', ') + '); }') + each((t, c) => 'xsqrt(' + t + ' x) { return ' + t + '(' + c.map(i => 'xsqrt(x.' + i + ')').join(', ') + '); }')
    + '\\n#define pow(x, y) xpow(x, y)\\n#define sqrt(x) xsqrt(x)\\n#define sin(x) (sin(x) * ' + K + ')\\n#define cos(x) (cos(x) * ' + K + ')\\n';
  window.strict = 0; window.green = 0; const use = P.useProgram, slot = new WeakMap();
  P.useProgram = function (p) { use.call(this, p); if (!p) return; if (!slot.has(p)) slot.set(p, this.getUniformLocation(p, 'u_green')); const at = slot.get(p); if (at) this.uniform1f(at, green); };
  P.shaderSource = function (s, t) {
    if (/out vec4 o;/.test(t) && t.includes('precision highp float;')) { strict++; if (/sabotage/.test(location.hash)) t = t.replace('pow(max(x, 1e-5), y)', 'pow(x, y)').replace('clamp(col, 0.0, 30.0)', 'col'); t = t.replace('precision highp float;', () => 'precision highp float;\\n' + HEAD).replace(/void main\\(\\)/, 'void xmain()') + '\\nuniform float u_green; void main() { xmain(); float all = o.r + o.g + o.b + o.a; if (isnan(all) || isinf(all)) o = u_green > 0.5 ? vec4(0.0, 50.0, 0.0, 1.0) : vec4(50.0, 0.0, 50.0, 1.0); }'; }
    return source.call(this, s, t);
  };
})()`;

withBrowser('strict' + PART, '/index.html', async ({ tab, evaluate, ready, sleep }) => {
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: STRICT });
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 270, height: 585, deviceScaleFactor: 1, mobile: true });
  await ready('/index.html');
  await evaluate("(() => { const L = localStorage; L.clear(); L.setItem('brick-tide.coached', 'true'); L.setItem('brick-tide.settings', JSON.stringify({ graphics: 'high', lang: 'ru' })); })()");
  const open = async hash => {
    await tab.send('Page.navigate', { url: new URL('/index.html?' + hash + '#' + hash, await evaluate('location.href')).href }); await sleep(300); await ready('/index.html');
    assert.ok(await evaluate('strict') > 12, 'шейдеры подменены');
    await evaluate(`(() => { const G = AK.G, up = G.update, draw = AK.Draw.frame; G.update = () => {}; AK.Draw.frame = () => {};
      window.sim = secs => { for (let i = 0; i < secs * 60; i++) { const b = G.balls[0], p = G.paddle; G.lives = 3; G.dry = 0; if (b) { if (b.stuck) G.input.fire = true; G.input.active = true; G.input.x = b.x; if (b.y > p.y - 30 && b.vy > 0 && !b.grip) Object.assign(b, { y: p.y - 50, vy: -Math.abs(b.vy) }); } up.call(G, 1 / 60); } };
      // сколько пурпурных точек, пока идут secs секунд; n — сколько кадров
      window.see = (secs, n = 3) => { const gl = document.getElementById('gl').getContext('webgl2'), W = gl.canvas.width, H = gl.canvas.height, px = new Uint8Array(W * H * 4), again = new Uint8Array(W * H * 4); let bad = 0, lit = 0; while (gl.getError());
        for (let k = 0; k < n; k++) { sim(secs / n); draw.call(AK.Draw, G.time); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); const odd = []; for (let i = 0; i < px.length; i += 4) { if (px[i] > 235 && px[i + 2] > 235 && px[i + 1] < 40) odd.push(i); if (px[i] + px[i + 1] + px[i + 2] > 60) lit++; }
          if (odd.length) { green = 1; draw.call(AK.Draw, G.time); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, again); green = 0; for (const i of odd) if (again[i + 1] > 150) bad++; } } return { bad, lit: lit / n / (W * H), error: gl.getError() }; }; })()`);
  };
  const fails = [], /* lit — не чёрный ли экран; в «Эхо» темно по замыслу */ check = async (what, secs, n) => { const r = await evaluate(`see(${secs}, ${n || 3})`); if (r.bad || r.error || r.lit < 0.04) fails.push(what + ' ' + JSON.stringify(r)); };
  const hive = async () => { await evaluate("AK.Fleet.kind = () => 'hive'; AK.play('mine', { seed: 9, level: 1, score: 0, lives: 3 })"); for (let i = 0; i < 200 && !await evaluate('AK.R.fleshArt(), AK.R.fleshReady'); i++) await sleep(100); };
  // сам тест ловит ту самую ошибку: возвращаем её нарочно
  if (part('ships')) { await open('sabotage'); await hive(); const r = await evaluate('see(3)'); assert.ok(r.bad > 50, 'прежняя ошибка видна: ' + JSON.stringify(r)); }
  await open('clean');

  if (part('ships')) for (const name of await evaluate('AK.Fleet.NAMES')) {
    await evaluate(`(() => { AK.Fleet.kind = () => '${name}'; AK.play('mine', { seed: 9, level: 1, score: 0, lives: 3 }); })()`);
    if (name === 'hive') await hive();
    await check('корабль ' + name, 6, 4); await evaluate('AK.G.mine.scroll = AK.G.T - 60 - AK.G.mine.hullTop'); await check('рубка ' + name, 1); await evaluate('AK.G.mine.scroll = AK.G.T + 10 - AK.G.mine.hullTop'); await check('бой ' + name, 3);
  }
  // части тела «Инкубатора»: свои стены, спазм, личинка на ране, лёгкие на вдохе и после удара (js/body.js)
  if (part('ships') || PART === 'body') { await hive(); for (let k = 0; k < 150 && !await evaluate('see(0.02, 1), AK.R.bodyWalls()'); k++) await sleep(100); assert.ok(await evaluate('AK.R.bodyWalls()'), 'стены тела приехали'); for (const zone of await evaluate("AK.Body.ZONES.slice(1)")) {
    await evaluate(`AK.Body.from = { ship: 'hive', zone: '${zone}' }; AK.play('mine', { seed: 4, level: 1, score: 0, lives: 3 }); AK.G.mine.scroll += 110`);
    await evaluate("(() => { const G = AK.G, o = G.mine.body; o.cramp.wait = 0; o.cramp.t = 1; for (const k of G.bricks) { if (k.alive && k.flesh && k.maxHp > 1) { AK.Flesh.hurt(G, k, k.x, k.y, 0, 1, { pan: () => 0, sfx() {}, crack() {} }); k.hp = k.maxHp - 1; } k.due = 0.4; k.healed = 1; } })()"); await check('тело: ' + zone, 5, 3);
    // и раны: сломана каждая вторая клетка, одна рана под плёнкой, одна пуповина сорвана (js/gore.js)
    await evaluate("(() => { const G = AK.G, m = G.mine; let n = 0; for (const k of G.bricks.slice()) if (k.alive && k.flesh && k.pod && !k.gun && !k.beam && n++ % 2) G.destroyBrick(k, 0, 60, 300); const q = m.pods.find(q => q.sore); if (q) for (let i = 0; i < 90; i++) AK.Gore.knit(q, q.x, q.y, 0.03); const o = m.pods.find(q => q.mode === 'hang' && q.beams.length > 1 && q.beams.every(b => b.alive)); if (o) G.destroyBrick(o.beams[0], 0, 0, 300); })()"); await check('раны: ' + zone, 4, 6);
    // органы сорвались: раны на стене, жилы, сосуды; потом всё это уходит под воду
    await evaluate("for (const q of AK.G.mine.pods.slice()) for (const k of q.beams) if (k.alive) AK.G.destroyBrick(k, 0, 0, 300)"); await check('раны на стене: ' + zone, 2.5, 5); if (!await evaluate('AK.G.mine.flesh.gore.scars.length')) fails.push('нет ран на стене: ' + zone); await evaluate('AK.G.mine.scroll += 330'); await check('раны под водой: ' + zone, 1, 2); }
    await evaluate('AK.Body.from = null'); }
  if (part('seas')) for (let level = 1; level < 41; level += 3) { await evaluate(`AK.play('classic', { seed: 7, level: ${level}, score: 0, lives: 3 })`); await check('уровень ' + level, 3); }
  if (part('seas')) for (const kind of await evaluate('Object.keys(AK.Boss.KINDS)')) { await evaluate(`AK.Boss.only = '${kind}'; AK.play('classic', { seed: 7, level: 4, score: 0, lives: 3 })`); await check('босс ' + kind, 9); }
  await evaluate('AK.Boss.only = null');
  if (part('puzzles')) for (let i = 0, n = await evaluate('AK.Levels.length'); i < n; i++) {
    await evaluate(`AK.playPuzzle(${i})`); const big = await evaluate("AK.G.geode ? 'geode' : AK.G.disco ? 'disco' : ''"); if (big) for (let k = 0; k < 300 && !await evaluate(`AK.R.${big}Art(), AK.R.${big}Ready`); k++) await sleep(100);
    await check('головоломка ' + (i + 1), 3);
  }
  assert.deepEqual(fails, []);
});
