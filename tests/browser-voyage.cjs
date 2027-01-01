'use strict';
// node tests/browser-voyage.cjs — дары моря и свой путь в настоящем браузере (js/voyage.js): окно помещается на любом экране
// и на обоих языках; взятое сохраняется, закрытое окно придёт снова; новый поход бывалого начинается с выбора моря, а
// раздумал — цел прежний; что с собой — видно на паузе.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('voyage', '/index.html', async ({ tab, evaluate, ready, sleep }) => {
  const size = async (width, height) => {
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await evaluate(`new Promise(done => { let n = 0; const next = () => (n++ > 200 || (innerWidth === ${width} && innerHeight === ${height}) ? requestAnimationFrame(() => done()) : requestAnimationFrame(next)); next(); })`);
  };
  const fresh = async (run, lang = 'ru', url = '/index.html') => {
    await evaluate(`(() => { const L = localStorage; L.clear(); L.setItem('brick-tide.coached', 'true');
      L.setItem('brick-tide.settings', JSON.stringify({ graphics: 'low', lang: '${lang}' }));
      ${run ? `L.setItem('brick-tide.run', '${JSON.stringify({ seed: 7, score: 500, lives: 3, ...run })}');` : ''} })()`);
    await tab.send('Page.navigate', { url: new URL(url, await evaluate('location.href')).href }); await sleep(250); await ready('/index.html');
  };
  const click = sel => evaluate(`document.querySelector('${sel}').click()`);
  const until = async (js, what) => { for (let i = 0; i < 80; i++) { if (await evaluate(js)) return; await sleep(100); } assert.fail(what); };
  const run = () => evaluate("JSON.parse(localStorage.getItem('brick-tide.run'))");
  const V = (gifts, route = null, due = 0) => ({ gifts, route, salt: 21, due });
  await size(390, 760); await ready('/index.html');

  // Новичок ни о каких дарах не знает
  await fresh(null);
  await click('#goClassic');
  await until('AK.G.level === 1 && !AK.G.demo', 'первый уровень');
  assert.equal(await evaluate('AK.Voyage.open'), false);

  // Самые длинные надписи на любом экране: по три дара из всех двенадцати, на своём пути — ещё и море
  for (const lang of ['ru', 'en']) {
    await fresh({ level: 5, voyage: V([], null, 5) }, lang);
    for (const [w, h] of [[390, 760], [360, 640], [320, 568], [760, 360], [667, 375], [1280, 800]]) for (const free of [false, true]) {
      await size(w, h);
      for (let part = 0; part < 4; part++) {
        const at = await evaluate(`(() => {
          const V = AK.Voyage, ids = Object.keys(V.GIFTS).slice(${part * 3}, ${part * 3 + 3}), real = V.offer, prices = Object.keys(V.PRICES), wide = [6, 2, 8];
          V.route = ${free ? '[1]' : 'null'}; V.due = 5;
          V.offer = () => ids.map((gift, i) => ({ gift, price: prices[(${part} * 3 + i) % prices.length], sea: ${free} ? wide[i] : undefined }));
          document.getElementById('gift').style.animation = 'none'; V.show(() => {}, () => {}); V.offer = real;
          const d = document.getElementById('gift'), r = d.getBoundingClientRect(), box = e => e.getBoundingClientRect(), all = [...d.querySelectorAll('b, span, em, h2, p, button')].filter(e => box(e).width);
          const o = { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, scroll: d.scrollHeight - d.clientHeight, wide: d.scrollWidth - d.clientWidth,
            out: all.filter(e => box(e).left < r.left || box(e).right > r.right + 1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').length,
            near: Math.min(...[...d.querySelectorAll('button')].filter(e => box(e).width).map(e => Math.min(box(e).width, box(e).height))), font: Math.min(...all.map(e => parseFloat(getComputedStyle(e).fontSize))),
            use: [...d.querySelectorAll('use')].filter(u => !document.querySelector(u.getAttribute('href'))).length };
          d.close(); return o;
        })()`), where = `${lang} ${w}×${h} ${free ? 'свой путь' : ''} ${part} ` + JSON.stringify(at);
        assert.ok(at.inside && at.wide <= 1 && !at.out && !at.use, where);
        assert.ok(at.scroll <= (h < 600 ? 80 : 1), where); // на самых маленьких — чуть прокрутить
        assert.ok(at.near >= 36 && at.font >= 9, where);
      }
    }
  }

  // Босс побеждён — выбор; «В меню» его не съедает: в следующий раз море предложит то же самое
  await size(390, 760);
  await fresh({ level: 4, voyage: V([]) });
  await click('#goClassic');
  await until('AK.G.level === 4 && !AK.G.demo && AK.G.boss', 'бой');
  await evaluate('AK.UI.levelDone(); AK.UI.levelDone()');
  assert.equal(await evaluate('AK.Voyage.open'), true);
  const names = () => evaluate("[...document.querySelectorAll('#giftCards b')].map(b => b.textContent)"), first = await names();
  assert.equal(first.length, 3);
  assert.equal((await run()).voyage.due, 5);
  await click('#giftMenu');
  await until("!document.getElementById('overlay').classList.contains('hidden')", 'меню');
  await fresh(await run()); await click('#goClassic');
  assert.deepEqual(await names(), first);
  await click('#giftCards button');
  await until('AK.Chart.open', 'потом карточка с рыбками'); await click('#chartGo');
  await until('!AK.Chart.open && AK.G.level === 5 && !AK.G.demo', 'играем');
  const kept = await run();
  assert.equal(kept.voyage.gifts.length, 1); assert.equal(kept.voyage.due, 0);
  await click('#pause');
  assert.equal(await evaluate("document.querySelectorAll('#pauseGifts li').length"), 1, 'на паузе видно, что с собой');

  // Без дара — жизнь
  await fresh({ level: 5, voyage: V([], null, 5) }); await click('#goClassic'); await click('#giftNone');
  await until('AK.Chart.open || (AK.G.level === 5 && !AK.G.demo)', 'дальше'); await evaluate('AK.Chart.open && AK.Chart.play()');
  await until('AK.G.level === 5 && !AK.G.demo', 'играем');
  assert.equal(await evaluate('AK.G.lives'), 4);

  // Бывалый начинает новый поход: сперва море. Раздумал — прежний поход цел
  await fresh({ level: 14, voyage: V([['core', 'swift']]) }); await click('#newGame');
  assert.equal(await evaluate("AK.Voyage.open && document.querySelectorAll('#giftCards em').length"), 3);
  await click('#giftMenu');
  assert.equal((await run()).level, 14);
  assert.deepEqual(await evaluate('[AK.Voyage.gifts.length, AK.Voyage.route]'), [1, null]);
  await click('#newGame');
  const sea = await evaluate('AK.Voyage.offer()[1].sea');
  await click('#giftCards button:nth-child(2)'); await until('AK.Chart.open', 'карточка'); await click('#chartGo');
  await until('AK.G.level === 1 && !AK.G.demo', 'играем');
  assert.equal(await evaluate('AK.G.sea.sea'), sea);
  assert.deepEqual((await run()).voyage.route, [sea]);
  console.log('PASS: the gifts fit six screens in two languages, are kept, come again if closed; a veteran picks the sea; the pause menu lists them.');
});
