'use strict';
// node tests/browser-shoal.cjs — выбор рыбок в настоящем браузере (js/chart.js, js/shoal.js): у новичка карточки нет;
// после первого босса она показывается перед каждым уровнем, помещается на любом экране, пара меняется одним нажатием и
// запоминается; спасённая рыбка — новая; коллекция открывается из меню; у кого боссы уже позади, их рыбки на свободе;
// ссылка ?fish= даёт свою пару и ничего не портит.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('shoal', '/index.html', async ({ tab, evaluate, ready, sleep }) => {
  // Ждём, пока страница узнает о новом размере: resize приходит вместе с кадром, а он на медленной машине бывает нескоро
  const size = async (width, height) => {
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await evaluate(`new Promise(done => { let n = 0; const next = () => (n++ > 200 || (innerWidth === ${width} && innerHeight === ${height}) ? requestAnimationFrame(() => done()) : requestAnimationFrame(next)); next(); })`);
  };
  // graphics: low — без света кадры дешевле; run и shoal — сохранение игрока
  const fresh = async (level, shoal, url = '/index.html', lang = 'ru') => {
    await evaluate(`(() => { const L = localStorage; L.clear(); L.setItem('brick-tide.coached', 'true');
      L.setItem('brick-tide.settings', JSON.stringify({ graphics: 'low', lang: '${lang}' }));
      ${level ? `L.setItem('brick-tide.run', JSON.stringify({ seed: 7, level: ${level}, score: 500, lives: 3, voyage: { gifts: [], route: null, salt: 7, due: 0 } }));` : ''}
      ${shoal ? `L.setItem('brick-tide.shoal', '${JSON.stringify(shoal)}');` : ''} })()`);
    await tab.send('Page.navigate', { url: new URL(url, await evaluate('location.href')).href }); await sleep(250); await ready('/index.html');
  };
  const click = id => evaluate(`document.getElementById('${id}').click()`);
  const until = async (js, what) => { for (let i = 0; i < 80; i++) { if (await evaluate(js)) return; await sleep(100); } assert.fail(what); };
  const saved = () => evaluate("JSON.parse(localStorage.getItem('brick-tide.shoal'))");
  await size(390, 760);
  await ready('/index.html');

  // Первое море: рыбок две, выбирать не из чего
  await fresh(3);
  assert.equal(await evaluate("document.getElementById('fishes').textContent"), 'Рыбки 2/7');
  await click('goClassic');
  await until("AK.G.level === 3 && !AK.G.demo", 'уровень начался');
  assert.equal(await evaluate('AK.Chart.open'), false, 'карточки нет');

  // Боссы двух морей позади — их пленницы сразу в стае; карточка помещается везде, даже с самым длинным текстом
  await fresh(10);
  assert.deepEqual((await saved()).have, ['keeper', 'courier', 'bubble', 'jet']);
  // Шрифт у каждой системы свой, поэтому смотрим и с широким
  for (const [lang, font] of [['ru', ''], ['ru', 'Verdana, "DejaVu Sans"'], ['en', 'Verdana, "DejaVu Sans"']]) {
    await fresh(10, { have: ['keeper', 'courier', 'bubble', 'jet', 'puffer', 'fire', 'fry'], pick: ['bubble', 'puffer'] }, '/index.html', lang);
    await evaluate(`document.getElementById('chart').style.fontFamily = ${JSON.stringify(font)}`);
    for (const [w, h] of [[390, 760], [360, 640], [320, 568], [760, 360], [667, 375], [1280, 800]]) {
      await size(w, h); await sleep(120);
      if (!await evaluate('AK.Chart.open')) await click('goClassic');
      const card = await evaluate(`(() => {
        const d = document.getElementById('chart'), r = d.getBoundingClientRect(), box = e => e.getBoundingClientRect();
        const px = e => parseFloat(getComputedStyle(e).fontSize), all = [...d.querySelectorAll('b, span, em, h2, h3, button')].filter(e => box(e).width);
        const near = [...d.querySelectorAll('#chartSwap button, #chartGo, #chartMenu')].map(e => Math.min(box(e).width, box(e).height));
        return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, scroll: d.scrollHeight - d.clientHeight, out: all.filter(e => box(e).right > r.right + 1 || box(e).left < r.left - 1).length,
          cut: [...d.querySelectorAll('#chartSwap b')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent), near: Math.min(...near), font: Math.min(...all.filter(e => !e.style.fontSize).map(px)), name: Math.min(...all.map(px)), // имя в нижнем ряду на широком шрифте ужимается
          use: [...d.querySelectorAll('use')].filter(u => !document.querySelector(u.getAttribute('href'))).length };
      })()`), where = `${lang} ${w}×${h} ${font} ` + JSON.stringify(card);
      assert.ok(card.inside && card.scroll <= 1 && !card.out && !card.use, where);
      assert.deepEqual(card.cut, [], where);
      assert.ok(card.near >= 30 && card.font >= 9 && card.name >= 7, where);
    }
    await click('chartMenu');
    assert.equal(await evaluate("AK.Chart.open || document.getElementById('overlay').classList.contains('hidden')"), false, 'в меню');
  }

  // Нажать на рыбку — она в паре вместо той, что выбрана раньше; «Играть» — и обе на поле
  await size(390, 760);
  await fresh(6, { have: ['keeper', 'courier', 'bubble'], pick: ['keeper', 'courier'] });
  await click('goClassic');
  await evaluate("document.querySelector('#chartSwap button').click()");
  assert.deepEqual((await saved()).pick, ['courier', 'bubble']);
  assert.equal(await evaluate("[...document.querySelectorAll('#chartSwap button')].filter(b => !b.disabled).length"), 1);
  await click('chartGo');
  await until('!AK.Chart.open && AK.G.level === 6 && !AK.G.demo', 'играем');
  assert.deepEqual(await evaluate('AK.G.fishes.map(f => f.role)'), ['bubble', 'courier']);

  // Уровень пройден: карточка следующего, пройденное уже сохранено, пробел — «Играть»
  await evaluate('AK.UI.levelDone(); AK.UI.levelDone()');
  assert.ok(await evaluate("AK.Chart.open && document.querySelector('#chartPath .now').textContent === '7'"));
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('brick-tide.run')).level"), 7);
  await evaluate("document.activeElement.blur(); dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }))");
  await until('!AK.Chart.open && AK.G.level === 7', 'пробел — дальше');

  // Босс побеждён: рыбка новая, об этом сказано, и она сохранена
  await fresh(4);
  await click('goClassic');
  await until('AK.G.level === 4 && AK.G.cage', 'у босса пленница');
  await evaluate("AK.Shoal.add('bubble'); AK.UI.rescued('bubble'); AK.UI.levelDone()");
  await click('giftNone'); // за босса — дар моря (tests/browser-voyage.cjs), карточка — после него
  assert.deepEqual((await saved()).have, ['keeper', 'courier', 'bubble']);
  assert.deepEqual(await evaluate("[AK.Chart.open, document.getElementById('chartAsk').textContent, document.querySelectorAll('#chartSwap .fresh').length]"), [true, 'Новая рыбка! Нажми, чтобы взять её', 1]);
  await click('chartMenu');
  await until("!document.getElementById('overlay').classList.contains('hidden')", 'меню');
  assert.equal(await evaluate("document.getElementById('bestClassic').textContent"), 'Уровень 5');

  // Коллекция: семь рыбок, про неспасённых — кто их держит
  await click('fishes');
  for (const [w, h] of [[390, 760], [320, 568], [760, 360]]) {
    await size(w, h); await sleep(80);
    const a = await evaluate(`(() => { const d = document.getElementById('album'), li = [...d.querySelectorAll('li')];
      return { open: d.open, n: li.length, far: li.filter(e => e.classList.contains('far')).length, wide: d.scrollWidth - d.clientWidth, text: li[3].textContent }; })()`);
    assert.deepEqual({ ...a, wide: a.wide > 1 }, { open: true, n: 7, far: 4, wide: false, text: '???Её держит ПРИЗРАЧНЫЙ ГАЛЕОН, море 2' }, `${w}×${h}`);
  }
  await click('albumClose');

  // Ссылка на пару: без карточки, своя стая игрока не тронута
  await size(390, 760);
  await fresh(6, { have: ['keeper', 'courier', 'bubble'], pick: ['keeper', 'courier'] }, '/index.html?fish=jet,puffer');
  await click('goClassic');
  await until('AK.G.level === 6 && !AK.G.demo', 'играем по ссылке');
  assert.deepEqual(await evaluate('AK.G.fishes.map(f => f.role)'), ['puffer', 'jet']);
  assert.deepEqual(await saved(), { have: ['keeper', 'courier', 'bubble'], pick: ['keeper', 'courier'] });
  // Ссылка на уровень: рыбки пройденных боссов — на эту игру, а в сохранении всё как было
  await fresh(6, { have: ['keeper', 'courier', 'bubble'], pick: ['keeper', 'courier'] }, '/index.html?level=13');
  await click('goClassic');
  assert.ok(await evaluate("AK.Chart.open && document.querySelectorAll('#chartSwap button:not(:disabled)').length === 3"));
  assert.deepEqual((await saved()).have, ['keeper', 'courier', 'bubble']);
  console.log('PASS: card before a level on six screens, picking the pair, a rescued fish, the collection, links.');
});
