'use strict';
// node tests/browser-fork.cjs — выбор следующего корабля в настоящем браузере (js/fork.js): окно помещается на любом экране и на
// обоих языках, чертёж на карточке нарисован; после победы над боссом игра стоит, пока не выбрал, и приходит выбранный корабль.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('fork', '/index.html', async ({ tab, evaluate, ready, sleep }) => {
  const size = async (width, height) => {
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await evaluate(`new Promise(done => { let n = 0; const next = () => (n++ > 200 || (innerWidth === ${width} && innerHeight === ${height}) ? requestAnimationFrame(() => done()) : requestAnimationFrame(next)); next(); })`);
  };
  const open = async (lang, query = '') => {
    await evaluate(`(() => { const L = localStorage; L.clear(); L.setItem('brick-tide.coached', 'true'); L.setItem('brick-tide.settings', JSON.stringify({ graphics: 'low', lang: '${lang}' })); })()`);
    await tab.send('Page.navigate', { url: new URL('/index.html' + query, await evaluate('location.href')).href }); await sleep(250); await ready('/index.html');
  };
  const until = async (js, what) => { for (let i = 0; i < 100; i++) { if (await evaluate(js)) return; await sleep(100); } assert.fail(what); };
  await size(390, 760); await ready('/index.html');

  for (const lang of ['ru', 'en']) {
    await open(lang);
    for (const [w, h] of [[390, 760], [360, 640], [320, 568], [760, 360], [667, 375], [1280, 800]]) {
      await size(w, h);
      for (let i = 0; i < 7; i++) {
        const at = await evaluate(`(() => {
          const F = AK.Fleet, N = F.NAMES, card = name => { const tiers = F.plan(name, 5, 6); return { name, tiers, guns: 12, lives: 2, gifts: 2 }; }, d = document.getElementById('fork');
          d.style.animation = 'none'; AK.Fork.show([card(N[${i}]), card(N[(${i} + 1) % 7])], () => {});
          const r = d.getBoundingClientRect(), box = e => e.getBoundingClientRect(), all = [...d.querySelectorAll('b, span, h2, p, button, canvas')].filter(e => box(e).width), cards = [...d.querySelectorAll('button')].map(box);
          const o = { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, scroll: d.scrollHeight - d.clientHeight, wide: d.scrollWidth - d.clientWidth, n: cards.length, side: cards[0].right <= cards[1].left + 1,
            out: [...d.querySelectorAll('button')].reduce((n, b) => n + [...b.children].filter(e => box(e).left < box(b).left - 1 || box(e).right > box(b).right + 1 || box(e).bottom > box(b).bottom + 1).length, 0),
            font: Math.min(...all.map(e => parseFloat(getComputedStyle(e).fontSize))), art: [...d.querySelectorAll('canvas')].map(c => { const g = c.getContext('2d'), v = g.getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < v.length; i += 404) seen.add(v[i] + ',' + v[i + 1] + ',' + v[i + 2]); return seen.size; }), ratio: [...d.querySelectorAll('canvas')].map(c => box(c).width / box(c).height / (c.width / c.height)) };
          d.close(); return o;
        })()`), where = `${lang} ${w}×${h} ${i} ` + JSON.stringify(at);
        assert.ok(at.inside && at.wide <= 1 && !at.out && at.n === 2 && at.side, where);
        assert.ok(at.scroll <= (h < 600 ? 90 : 1), where); // на самых маленьких — чуть прокрутить
        assert.ok(at.font >= 9 && at.art.every(n => n > 20), where);
      }
    }
  }

  // Ссылка — с какого корабля начать; после босса игра ждёт выбора
  await size(390, 760); await open('ru', '?ship=ghost');
  await evaluate("AK.play('mine', { seed: 5, level: 1, score: 0, lives: 3 })");
  assert.equal(await evaluate('AK.G.mine.name'), 'ghost');
  await evaluate("(() => { const G = AK.G, m = G.mine; G.input.fire = true; m.phase = 'wreck'; m.order = []; window.keep = setInterval(() => { G.lives = 3; for (const b of G.balls) if (!b.stuck) Object.assign(b, { x: 30, y: 700, vx: 0, vy: -1 }); }, 15); })()");
  await until('AK.Fork.open', 'два корабля на горизонте');
  const at = () => evaluate('[AK.G.levelTime, AK.G.mine.phase, AK.Fork.open, AK.G.mine.ship]'), was = await at();
  for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80 });
  await sleep(400); assert.deepEqual(await at(), was); assert.deepEqual(was.slice(1), ['fork', true, 0]);
  const names = await evaluate("[...document.querySelectorAll('#forkCards b')].map(b => b.textContent)"); assert.equal(new Set(names).size, 2); assert.ok(names.every(n => /[а-яё]/i.test(n)), names.join());
  await evaluate("document.querySelectorAll('#forkCards button')[1].click()");
  await until("!AK.Fork.open && AK.G.mine.ship === 1 && AK.G.mine.phase !== 'fork'", 'поплыли');
  assert.equal(await evaluate('AK.T(AK.Fleet.KINDS[AK.G.mine.name].name)'), names[1]);
  await until("AK.G.mine.phase === 'ship'", 'корабль встал на место');
  assert.ok(await evaluate('AK.G.bricks.some(k => k.alive && k.ship === 1) && !AK.G.dark'));
  // «Назад» или Escape: окно закрыто без выбора — плывём к спокойному, а не стоим навсегда
  await evaluate("(() => { const m = AK.G.mine; m.phase = 'wreck'; m.order = []; })()"); await until('AK.Fork.open', 'снова выбор');
  const calm = await evaluate("document.querySelector('#forkCards b').textContent");
  for (let i = 0; i < 3 && await evaluate('AK.Fork.open'); i++) { for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300); }
  await until("!AK.Fork.open && !AK.G.paused && AK.G.mine.ship === 2", 'поплыли к спокойному');
  assert.equal(await evaluate('AK.T(AK.Fleet.KINDS[AK.G.mine.name].name)'), calm);
  console.log('PASS: two ships on the horizon fit six screens in two languages, the game waits, the chosen one arrives; closed without a choice, the calm one does.');
});
