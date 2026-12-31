'use strict';
// node tests/browser-badges.cjs — нашивки на экране (js/badges-ui.js) в настоящем браузере: страница помещается на любом
// экране, пустые места и намёки, новая нашивка ложится на место; плашка в игре не закрывает паузу и ждёт конца боя;
// ракетка за десять нашивок; то, что дают настройки и «Как играть». Сами правила — в badges.test.cjs.
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('badges', '/index.html', async ({ tab, evaluate, ready, sleep }) => {
  const size = async (width, height) => {
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await evaluate(`new Promise(done => { let n = 0; const next = () => (n++ > 200 || (innerWidth === ${width} && innerHeight === ${height}) ? requestAnimationFrame(() => done()) : requestAnimationFrame(next)); next(); })`);
  };
  const until = async (js, what) => { for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(100); } assert.fail(what); };
  const fresh = async (badges, { level = 0, lang = 'ru' } = {}) => {
    await evaluate(`(() => { const L = localStorage; L.clear(); L.setItem('brick-tide.coached', 'true'); L.setItem('brick-tide.settings', JSON.stringify({ graphics: 'low', lang: '${lang}' }));
      ${level ? `L.setItem('brick-tide.run', JSON.stringify({ seed: 7, level: ${level}, score: 500, lives: 3 }));` : ''}
      ${badges ? `L.setItem('brick-tide.badges', '${JSON.stringify(badges)}');` : ''} })()`);
    await tab.send('Page.reload'); await sleep(250); await ready('/index.html');
  };
  const click = id => evaluate(`document.getElementById('${id}').click()`);
  const text = id => evaluate(`document.getElementById('${id}').textContent`);
  const saved = () => evaluate("JSON.parse(localStorage.getItem('brick-tide.badges'))");
  // всегда день: с двух до четырёх ночи игра даёт ещё одну нашивку, и проверка зависела бы от часа
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: 'Date.prototype.getHours = () => 14' });
  await size(390, 760); await ready('/index.html');

  // Новичок: сорок пустых мест, у секретных — только форма и «???»; выбрано низкое качество — это уже нашивка
  await fresh(null);
  assert.equal(await text('badges'), 'Нашивки 1/40 +1');
  await evaluate('AK.Badges.load(null); AK.Patches.buttons()');
  assert.equal(await text('badges'), 'Нашивки 0/40');
  const all = await evaluate('AK.Badges.LIST.map(o => o.id)');
  // Пока страницу не открыли, картинки нашивок не грузятся — только лоскут ткани для плашки
  await sleep(500);
  assert.deepEqual(await evaluate("performance.getEntriesByType('resource').map(e => e.name).filter(n => /patch\\/|paddles/.test(n)).map(n => n.split('/').pop())"), ['cloth.webp']);
  for (const [lang, font] of [['ru', ''], ['ru', 'Verdana, "DejaVu Sans"'], ['en', 'Verdana, "DejaVu Sans"']]) {
    // low — тоже есть: иначе за выбранное качество прилетит новая, и замер застанет её в полёте
    await fresh({ have: [...all.slice(0, 23), 'low'], fresh: [], worn: 1, shown: 2 }, { lang });
    await evaluate(`document.getElementById('patches').style.fontFamily = ${JSON.stringify(font)}`);
    await click('badges');
    // открылась: ждём конца самой анимации, на медленной машине она идёт дольше своих 0,32 с
    await evaluate("Promise.all(document.getElementById('patches').getAnimations().map(a => a.finished)).then(() => new Promise(done => requestAnimationFrame(() => done())))");
    for (const [w, h] of [[390, 760], [360, 640], [320, 568], [760, 360], [667, 375], [1280, 800]]) {
      await size(w, h); await sleep(120);
      const page = await evaluate(`(() => {
        const d = document.getElementById('patches'), r = d.getBoundingClientRect(), box = e => e.getBoundingClientRect(), all = [...d.querySelectorAll('.place, .look, h3, .place b, .look b, #patchesClose')];
        const cells = [...d.querySelectorAll('.place')], x = box(document.getElementById('patchesClose'));
        return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, wide: d.scrollWidth - d.clientWidth, out: all.filter(e => box(e).right > r.right + 1 || box(e).left < r.left - 1).length,
          cut: all.filter(e => e.matches('b') && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent), cell: Math.min(...cells.map(e => box(e).width)), close: Math.min(x.width, x.height), n: cells.length, own: d.querySelectorAll('.place.own').length, looks: d.querySelectorAll('.look:not(.far)').length }; })()`), where = `${lang} ${w}×${h} ${font} ` + JSON.stringify(page);
      assert.ok(page.inside && page.wide <= 0 && !page.out && page.cell >= 62 && page.close >= 40, where);
      assert.deepEqual([page.n, page.own, page.looks, page.cut], [40, 24, 3, []], where);
    }
    await size(390, 760);
  }

  // Намёки: у обычной сразу имя и за что, у секретной — «???» и фраза; картинки все на месте
  await fresh({ have: ['splash', 'low'], fresh: [] }); await click('badges');
  const cell = id => `document.querySelectorAll('.place')[AK.Badges.LIST.filter(o => o.group === AK.Badges.BY['${id}'].group).indexOf(AK.Badges.BY['${id}']) + AK.Badges.GROUPS.slice(0, AK.Badges.GROUPS.indexOf(AK.Badges.BY['${id}'].group)).reduce((n, g) => n + AK.Badges.LIST.filter(o => o.group === g).length, 0)]`;
  const ask = id => evaluate(`(() => { const e = ${cell(id)}; e.scrollIntoView({ block: 'center' }); e.click(); const t = document.getElementById('patchTip'), r = t.getBoundingClientRect(); return [e.querySelector('b').textContent, t.classList.contains('on') ? t.textContent : '', r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight]; })()`);
  assert.deepEqual(await ask('tamer'), ['Укротитель змей', 'Победи первого босса', true]);
  assert.deepEqual(await ask('calm'), ['???', 'Море любит терпеливых', true]);
  assert.deepEqual(await ask('hour'), ['???', 'Суп стынет', true]);
  assert.deepEqual((await ask('hour'))[1], '', 'второе касание — убрать');
  await until("[...document.querySelectorAll('#patches img')].every(i => i.complete)", 'картинки загрузились');
  assert.equal(await evaluate("[...document.querySelectorAll('#patches img')].filter(i => !i.naturalWidth).length"), 0);
  await evaluate("document.querySelectorAll('.look')[2].click()");
  assert.equal(await text('patchTip'), 'Собери 20 нашивок');
  await click('patchesClose');
  assert.equal(await evaluate('AK.Patches.open'), false);

  // Новые нашивки ложатся на место, счётчик растёт, и в другой раз они уже не новые
  await fresh({ have: ['splash', 'low', 'tamer', 'calm'], fresh: ['tamer', 'calm'] });
  assert.equal(await text('badges'), 'Нашивки 4/40 +2');
  await click('badges');
  assert.deepEqual([await text('patchesCount'), await evaluate("document.querySelectorAll('.place.own').length")], ['2 из 40', 2]);
  await until("document.querySelectorAll('.place.own').length === 4", 'обе легли');
  assert.deepEqual([await text('patchesCount'), await evaluate(`${cell('calm')}.querySelector('b').textContent`)], ['4 из 40', 'Штиль']);
  assert.deepEqual((await saved()).fresh, []);
  await click('patchesClose'); await until("document.getElementById('badges').textContent === 'Нашивки 4/40'", 'новых больше нет');

  // В игре: плашка с десятой нашивкой, потом — с ракеткой, и она уже надета; пауза не закрыта ни на каком экране
  await fresh({ have: [...all.slice(0, 8), 'low'], fresh: [], worn: 0, shown: 0 }, { level: 3 });
  const on = "document.getElementById('patch').classList.contains('on')";
  const clear = where => evaluate(`(() => { const p = document.getElementById('patch').getBoundingClientRect(), q = document.getElementById('pause').getBoundingClientRect(); return p.right <= q.left || p.left >= q.right || p.bottom <= q.top || p.top >= q.bottom; })()`).then(ok => assert.ok(ok, 'пауза свободна ' + where));
  await evaluate("AK.play('classic', { seed: 7, level: 3, score: 0, lives: 3 }); AK.Badges.give('rod')");
  await until(on, 'плашка'); assert.equal(await evaluate("document.querySelector('#patch b').textContent"), 'Громоотвод');
  await sleep(700); // выехала
  for (const [w, h] of [[390, 760], [320, 568], [760, 360], [1280, 800]]) { await size(w, h); await clear(`${w}×${h}`); }
  await size(390, 760);
  await until("document.getElementById('patch').classList.contains('look')", 'плашка с ракеткой');
  assert.equal(await evaluate("document.querySelector('#patch b').textContent"), 'Старое дерево');
  await until('AK.Badges.worn === 1', 'надета'); assert.equal((await saved()).worn, 1);
  await until('!' + on, 'уехала');

  // У босса — после боя; на паузе — сразу
  await evaluate("AK.play('classic', { seed: 7, level: 4, score: 0, lives: 3 }); AK.Badges.give('pet')");
  await sleep(1500); assert.equal(await evaluate(on), false, 'идёт бой — ждёт');
  await evaluate("document.getElementById('pause').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))");
  await until('AK.G.paused', 'пауза'); await until(on, 'на паузе — можно');
  assert.ok((await text('pauseBadges')).startsWith('Нашивки 11/40'));
  await sleep(500); await click('pauseBadges'); await until('AK.Patches.open', 'страница с паузы');
  await evaluate("document.querySelectorAll('.look')[0].click()"); assert.equal((await saved()).worn, 0, 'обычная ракетка');
  await evaluate("document.querySelectorAll('.look')[1].click()"); assert.equal((await saved()).worn, 1);
  await evaluate("document.querySelectorAll('.look')[2].click()"); assert.equal((await saved()).worn, 1, 'двадцати ещё нет');
  await click('patchesClose'); assert.ok(await evaluate('AK.G.paused'), 'игра ждёт');

  // Настройки и «Как играть»
  await fresh({ have: ['splash', 'low'], fresh: [] });
  const choose = v => evaluate(`(() => { document.querySelector('button[data-v="${v}"]').click(); })()`);
  await choose('high'); await choose('en');
  assert.deepEqual((await saved()).have, ['splash', 'low', 'high', 'lang']);
  await click('guide'); await evaluate("(() => { const h = document.getElementById('help'); h.scrollTop = h.scrollHeight; })()"); await sleep(400);
  assert.ok(!(await saved()).have.includes('hero'), 'пролистал — не прочитал');
  await sleep(8000); await evaluate("(() => { const h = document.getElementById('help'); h.scrollTop = 0; })()"); await sleep(200); await evaluate("(() => { const h = document.getElementById('help'); h.scrollTop = h.scrollHeight; })()");
  await until("JSON.parse(localStorage.getItem('brick-tide.badges')).have.includes('hero')", 'дочитал');

  assert.equal(tab.events.length, 0, JSON.stringify(tab.events).slice(0, 900));
  console.log('PASS: patches page on six screens, hints, landing, the plate in play and on pause, paddles, settings');
});
