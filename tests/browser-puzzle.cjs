'use strict';
// node tests/browser-puzzle.cjs — головоломки в настоящем браузере: меню выбора на телефоне и компьютере, каждая из
// двадцати двух рисуется (все, где есть мяч, — вместе с прицелом) без ошибок WebGL, звуки колоколов играют, после победы предлагается следующая.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');

withBrowser('puzzle', '/index.html', async ({ base, tab, evaluate, ready, sleep, out }) => {
  const size = (width, height, mobile) => tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const key = async code => { for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, code, key: code.replace('Digit', '') }); };
  const click = id => evaluate(`document.getElementById('${id}').click()`);
  const picked = () => evaluate('[...puzzleList.children].indexOf(document.activeElement)');
  const shot = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await tab.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await ready('/index.html');
  await evaluate("localStorage.setItem('brick-tide.coached', 'true')"); // не в первый раз: открывается меню
  await tab.send('Page.navigate', { url: base + '/index.html' }); await sleep(100); await ready('/index.html');
  const count = await evaluate('AK.Levels.length');
  assert.equal(count, 23);

  // ---- Меню выбора ----
  // начатые глыба и шар — как после проигрыша
  await evaluate(`window.OPEN = () => { for (const [name, M, o] of [['geode', AK.Geode, { hp: '2'.repeat(AK.Geode.CELLS.length), skin: '1'.repeat(AK.Geode.CELLS.length), lobes: Array(AK.GeodeArt.lobes).fill([0, 0]), done: 0.5 }], ['disco', AK.Disco, { hp: '1'.repeat(AK.Disco.N), gold: 5, core: 0, done: 0.5 }]]) { const was = M.save; M.save = () => o; AK.UI[name](); M.save = was; } }`);
  await click('goPuzzle');
  // Шрифт у каждой системы свой, поэтому меню проверяем и с широким; начатая (башня — from, большие — open) — ещё и с «Продолжить»
  for (const [from, open] of [[null, 0], [{ floor: 2, gems: [] }, 0], [{ floor: 2, gems: [] }, 1], [{ floor: 2, gems: [] }, 3]]) for (const font of ['', 'Verdana, "DejaVu Sans"']) for (const lang of ['en', 'ru']) for (const [w, h, mobile, columns] of [[390, 844, true, 3], [360, 640, true, 3], [320, 568, true, 3], [844, 390, true, 6], [768, 1024, true, 6], [1280, 720, false, 6]]) {
    await click('closeLevels');
    await size(w, h, mobile);
    await evaluate(`AK.Tower.from = ${JSON.stringify(from)}; if (${open}) AK.UI.wave(6); if (${open} > 1) OPEN(); AK.I18n.use('${lang}'); puzzlePicker.style.fontFamily = ${JSON.stringify(font)}`);
    await click('goPuzzle');
    const r = await evaluate(`(() => {
      const box = e => e.getBoundingClientRect(), all = [...puzzleList.children], d = box(puzzlePicker);
      return { n: all.length, columns: all.filter(b => box(b).top === box(all[0]).top).length, inside: d.left >= 0 && d.right <= innerWidth && d.bottom <= innerHeight,
        last: (puzzleRoll.scrollTop = 1e5, box(all[all.length - 1]).bottom <= box(puzzleRoll).bottom + 1),
        bar: puzzleRoll.scrollHeight - puzzleRoll.clientHeight < 2 ? puzzleBar.hidden : !puzzleBar.hidden && Math.abs(box(puzzleBar.firstElementChild).height / box(puzzleBar).height - puzzleRoll.clientHeight / puzzleRoll.scrollHeight) < 0.02, wide: all.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent),
        icons: all.filter(b => !b.matches('.more') && !document.querySelector(b.querySelector('use').getAttribute('href'))).length, small: Math.min(...all.map(b => box(b).width)) };
    })()`);
    assert.deepEqual({ ...r, small: r.small > 80 }, { n: count + !!from + open, columns, inside: true, last: true, bar: true, wide: [], icons: 0, small: true }, `${lang} ${w}×${h} ${font} ${from ? 'башня начата' : ''} начато больших: ${open}: ` + JSON.stringify(r));
    if (w === 390 && !font) await shot('puzzle-picker-' + lang + (from ? '-from' : '') + (open ? '-open' + open : ''));
  }
  await click('closeLevels');
  await evaluate("AK.Tower.from = null; AK.I18n.use('en')");
  assert.equal(await evaluate("['geode', 'disco'].every(k => localStorage.getItem('brick-tide.' + k + '-left'))"), true);
  // начатая кавалерия: «Продолжить» ведёт на выход, до которого дошёл, а сама карточка — в начало
  assert.equal(await evaluate("localStorage.getItem('brick-tide.wave')"), '6');
  await click('goPuzzle');
  assert.equal(await evaluate("puzzleList.querySelector('.more').textContent"), 'CONTINUEWave 7');
  await evaluate("puzzleList.querySelector('.more').click()"); await sleep(300);
  assert.deepEqual(await evaluate('[AK.G.cav.n, AK.G.focus.clean]'), [5, false]);
  await click('pickLevel');
  await evaluate("puzzleList.querySelector('[data-i=\"20\"]').click()"); await sleep(300);
  assert.deepEqual(await evaluate('[AK.G.cav.n, AK.G.focus.clean]'), [-1, true]);
  await evaluate("for (const k of ['wave', 'geode-left', 'disco-left']) localStorage.removeItem('brick-tide.' + k)");
  await tab.send('Page.navigate', { url: base + '/index.html' }); await sleep(100); await ready('/index.html');
  await click('goPuzzle');
  assert.equal(await picked(), 0);
  const path4 = [];
  for (const code of ['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowLeft']) { await key(code); path4.push(await picked()); }
  assert.deepEqual(path4, [1, 7, 13, 18, 20, 22, 0, 22, 20, 18, 17], 'стрелки ходят по карточкам и с края на край, внизу — большие, по две в ряд');
  const seen = () => evaluate("(() => { const a = document.activeElement.getBoundingClientRect(), r = puzzleRoll.getBoundingClientRect(); return a.top >= r.top && a.bottom <= r.bottom; })()");
  assert.equal(await seen(), true, 'карточка под стрелкой всегда на виду');
  await click('closeLevels');
  // открывается на той головоломке, что выбирали последней; полосу можно тащить
  await size(390, 844, true);
  await evaluate("goPuzzle.click(); puzzleList.querySelector('[data-i=\"22\"]').click()"); await sleep(300);
  await click('pickLevel');
  assert.deepEqual([await picked(), await seen(), await evaluate('puzzleRoll.scrollTop > 300')], [22, true, true]);
  const grip = await evaluate("(() => { const r = puzzleBar.firstElementChild.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
  for (const [type, y] of [['mousePressed', grip.y], ['mouseMoved', grip.y - 100], ['mouseMoved', 0], ['mouseReleased', 0]]) await tab.send('Input.dispatchMouseEvent', { type, x: grip.x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  assert.equal(await evaluate('puzzleRoll.scrollTop'), 0, 'полосу дотащили до самого верха');
  await click('closeLevels');

  // ---- Каждая головоломка: рисуется, целится, считает ----
  await size(390, 520, true);
  const titles = [];
  for (let i = 0; i < count; i++) {
    const r = await evaluate(`(() => {
      const { G, Focus, Draw } = AK, gl = document.getElementById('gl').getContext('webgl2');
      while (gl.getError()) {}
      AK.playPuzzle(${i});
      for (let k = 0; k < 40; k++) G.update(1 / 60);
      const f = G.focus;
      if (G.cav) { G.input.held = true; for (let k = 0; k < 300; k++) G.update(1 / 60); } // вместо прицела — стрельба
      else { Focus.begin(G, 1); Focus.point(f.aim, f.gem?.x ?? 360, f.gem?.y ?? 330); }
      Draw.frame(0.5);
      const pixel = new Uint8Array(4), errors = [];
      gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      for (let e; (e = gl.getError());) errors.push(e);
      if (!G.cav) Focus.release(G);
      for (let k = 0; k < 60; k++) G.update(1 / 60);
      Draw.frame(1.5); G.input.held = false;
      return { title: G.lv.title, errors, stage: Focus.objective(G), done: Focus.progress(G, Focus.objective(G)) };
    })()`);
    assert.deepEqual(r.errors, [], r.title + ': ошибок WebGL нет');
    assert.match(r.done, /^(\d+\/\d+|\d+%|↗)$/, r.title);
    titles.push(r.title);
  }
  assert.equal(new Set(titles).size, count);

  // ---- Звуки и победа ----
  const sound = await evaluate(`(() => {
    AK.A.init();
    const root = AK.Music.majorRoot();
    AK.A.ring(4, 0, true); AK.A.ring(4, 0, false); AK.A.glint(0); AK.A.tune('jingle', 0.19); AK.A.tune('twinkle', 0.19);
    return { ready: AK.A.ready, root };
  })()`);
  assert.ok(sound.ready && sound.root >= 60 && sound.root <= 71, JSON.stringify(sound));
  const win = async i => {
    await evaluate(`(() => {
      AK.playPuzzle(${i});
      const { G } = AK;
      G.update(1 / 60);
      G.balls[0].stuck = false; G.state = 'play';
      for (const k of G.bricks) if (k.kind === 'heart') while (k.alive) G.destroyBrick(k, 0, 0, 1, true);
      for (let k = 0; k < 600 && document.getElementById('overlay').classList.contains('hidden'); k++) G.update(1 / 60);
    })()`);
    return evaluate("[overTitle.textContent, againText.textContent]");
  };
  assert.deepEqual(await win(4), ['EVERY RAY FOUND ITS MARK', 'NEXT PUZZLE']);
  assert.deepEqual(await win(11), ['THE KRAKEN GOES DOWN', 'NEXT PUZZLE']);
  assert.deepEqual(await win(17), ['JACKPOT', 'NEXT PUZZLE']);
  // ---- Башня: проиграл на втором этаже — предлагает продолжить с него, и в меню тоже; пройдена — начинать заново ----
  const tower = await evaluate(`(() => {
    AK.playPuzzle(18);
    const { G } = AK, T = G.tower, run = (secs, stop) => { for (let i = 0; i < secs * 60 && !stop(); i++) { for (const b of G.balls) Object.assign(b, { stuck: false, x: 690, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; G.update(1 / 60); } };
    run(5, () => T.m.bs.born); T.win(T.m.core);
    run(9, () => T.n === 1 && T.phase === 'play');
    AK.Draw.frame(G.time);
    G.lives = 1; for (const b of G.balls) { b.stuck = false; b.y = 1400; b.vy = 300; } G.state = 'play';
    for (let i = 0; i < 300 && document.getElementById('overlay').classList.contains('hidden'); i++) G.update(1 / 60);
    return [T.n, againText.textContent, againLevel.textContent];
  })()`);
  assert.deepEqual(tower, [1, 'CONTINUE', 'Floor 2']);
  await sleep(700);
  await click('again');
  await sleep(300);
  assert.equal(await evaluate('AK.G.tower.n'), 1, 'продолжает со второго этажа');
  await click('pickLevel');
  assert.deepEqual(await evaluate("[puzzleList.children.length, puzzleList.querySelector('.more').textContent, puzzleList.querySelector('.more').scrollWidth <= puzzleList.querySelector('.more').clientWidth + 1]"), [count + 1, 'CONTINUEFloor 2', true]);
  await shot('puzzle-picker-continue');
  await click('closeLevels');
  const done = await evaluate(`(() => {
    AK.Tower.from = { floor: 4, gems: [0, 1, 2, 3] }; AK.playPuzzle(18);
    const { G } = AK, T = G.tower, run = (secs, stop) => { for (let i = 0; i < secs * 60 && !stop(); i++) { for (const b of G.balls) Object.assign(b, { stuck: false, x: 690, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; G.update(1 / 60); } };
    run(5, () => T.m.bs.born); T.m.api.destroy(T.m.core, true); T.win(T.m.core);
    run(20, () => !document.getElementById('overlay').classList.contains('hidden'));
    return [overTitle.textContent, againText.textContent, overScore.textContent, localStorage.getItem('brick-tide.tower')];
  })()`);
  assert.deepEqual(done, ['THE CLOCK STRIKES TWELVE', 'NEXT PUZZLE', '★★☆', 'null'], 'башня пройдена: чекпойнт забыт');
  assert.deepEqual(await win(19), ['THE WHALE WAKES UP', 'NEXT PUZZLE']);
  // ---- «Морская кавалерия»: каждый выход рисуется, проигрыш говорит отчего, проигрыш и победа ----
  const parade = await evaluate(`(() => {
    AK.playPuzzle(20);
    const { G, Draw } = AK, c = G.cav, gl = document.getElementById('gl').getContext('webgl2'), errors = [], acts = [], shown = () => !document.getElementById('overlay').classList.contains('hidden');
    const why = by => { for (let i = 0; i < 600 && !shown(); i++) { G.lives = Math.min(G.lives, 1); if (by === 'lance') c.foes.push({ kind: 'lance', x: G.paddle.x, y: 850, vx: 0, vy: 330, t: 0, r: 8, up: false, through: 0, seen: new Set() }); G.update(1 / 60); } return [overTitle.textContent, overWhy.textContent, againText.textContent]; };
    for (let n = 0; n < 8; n++) {
      for (let i = 0; i < 600 && !(c.phase === 'fight' && c.n === n); i++) { G.lives = 3; G.update(1 / 60); }
      for (let i = 0; i < 420; i++) { G.lives = 3; G.update(1 / 60); if (i % 105 === 0) Draw.frame(i / 60); }
      for (let e; (e = gl.getError());) errors.push(e);
      acts.push(AK.Focus.progress(G, AK.Focus.objective(G))); if (n < 7) { c.units = []; c.more = null; }
    }
    const lost = why('lance');
    return { errors, acts, lost };
  })()`);
  assert.deepEqual(parade, { errors: [], acts: ['1/8', '2/8', '3/8', '4/8', '5/8', '6/8', '7/8', '8/8'], lost: ['GAME OVER', 'A lance hit the boat', 'CONTINUE'] });
  // «Продолжить» — с выхода, где проиграл; победил — всё забыто
  assert.deepEqual(await evaluate("[againLevel.textContent, localStorage.getItem('brick-tide.wave')]"), ['Wave 8', '7']);
  await sleep(800); await click('again'); await sleep(300);
  assert.deepEqual(await evaluate('[AK.G.cav.n, AK.Cavalry.from]'), [6, 7]);
  assert.deepEqual(await evaluate(`(() => {
    AK.Cavalry.from = 0; AK.playPuzzle(20); const { G } = AK; G.cav.phase = 'done';
    for (let k = 0; k < 900 && document.getElementById('overlay').classList.contains('hidden'); k++) G.update(1 / 60);
    return [overTitle.textContent, againText.textContent, overScore.textContent];
  })()`), ['THE PARADE IS OVER', 'NEXT PUZZLE', '★★☆']);
  // ---- «Жеода»: картинки приехали, глыба рисуется целой, треснувшей, падающей и с лавой, а конёк — всю дорогу до моря ----
  await evaluate('AK.playPuzzle(21); AK.R.geodeArt()');
  for (let i = 0; i < 100 && !await evaluate('AK.R.geodeReady && /Pearl/.test(starGem.textContent)'); i++) await sleep(100); // и картинки, и счёт на экране
  const stone = await evaluate(`(() => {
    const { G, Draw, Geode: Z } = AK, g = G.geode, gl = document.getElementById('gl').getContext('webgl2'), errors = [], shown = () => !document.getElementById('overlay').classList.contains('hidden');
    const run = secs => { for (let i = 0; i < secs * 60 && !shown(); i++) { G.lives = 3; for (const b of G.balls) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; G.update(1 / 60); if (i % 20 === 0) Draw.frame(i / 60); } for (let e; (e = gl.getError());) errors.push(e); };
    const kill = i => { while (g.cells[i].alive) G.destroyBrick(g.cells[i], 0, 0, 300); };
    while (gl.getError()) {}
    run(0.5);
    for (const c of Z.CELLS.filter(q => q.lobe === 6).slice(0, 4)) { kill(c.i); run(0.1); }
    G.destroyBrick(g.cells[Z.HOT[1]], 0, 0, 300); run(2.5);
    const spill = g.spill.length + g.falls.length;
    for (const c of Z.CELLS.filter(q => q.layer === 2)) if (Z.left(G) > 0) kill(c.i);
    run(14);
    return { ready: AK.R.geodeReady, errors, spill: spill > 0, gem: starGem.textContent.slice(2), end: [overTitle.textContent, againText.textContent, overScore.textContent.length] };
  })()`);
  assert.deepEqual(stone, { ready: true, errors: [], spill: true, gem: 'Pearl', end: ['THE SEAHORSE SWIMS FREE', 'NEXT PUZZLE', 3] });
  // ---- «Последний танец»: и с картинками зала, и без них рисуется всё — тишина, танец, дыры, бросок зеркал, завод, темнота, обвал, голый механизм, треснувшая шестерня, вылетевшая, рана сердца и финал; следующей головоломки нет ----
  await evaluate('AK.playPuzzle(22); AK.R.discoArt()');
  for (let i = 0; i < 150 && !await evaluate('AK.R.discoReady && /mirror/.test(starGem.textContent)'); i++) await sleep(100);
  for (const art of [false, true]) assert.deepEqual(await evaluate(`(() => {
    AK.playPuzzle(22); const { G, Draw, Disco: D } = AK, g = G.disco, gl = document.getElementById('gl').getContext('webgl2'), was = AK.R.discoReady, out = [], shown = () => !overlay.classList.contains('hidden');
    AK.R.discoReady = ${art}; while (gl.getError()) {}
    const run = secs => { for (let i = 0; i < secs * 60 && !shown(); i++) { G.lives = 3; for (const b of G.balls) if (!b.grip) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; G.update(1 / 60); if (i % 24 === 0) Draw.frame(i / 60); } };
    const shoot = a => { const b = G.balls[0], r = D.size(g) + b.r + 20, [cx, cy] = D.mid(g, 0.04); Object.assign(b, { stuck: false, x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), vx: -500 * Math.cos(a), vy: -500 * Math.sin(a) }); G.state = 'play'; for (let i = 0; i < 12 && !b.grip; i++) G.update(1 / 60); };
    const lose = left => { for (let i = 0; g.left > left; i++) { const k = i * 37 % D.N; if (k !== g.gold && g.hp[k]) { g.hp[k] = 0; g.left--; } } };
    const now = name => { Draw.frame(1); out.push([name, g.stage, gl.getError()]); };
    run(0.5); now('тишина'); shoot(0); run(0.6); now('танец'); g.next = 1e9; lose(130); run(0.5); now('дыры');
    const fling = n => { g.told.volley = 1; g.salvos = g.throws = 2; g.next = 1e8; g.fire = 0; run(2.9); hurled.push(g.volley.shots.filter(s => s.gone || s.over).length > 0 && g.plate > 0.9); now(n); g.volley = null; g.fire = 1e8; }, hurled = [];
    fling('бросок'); lose(130);
    g.now = { kind: 'breath', t: 0, n: 2 }; run(2.4); now('завод'); g.now = { kind: 'dark', t: 0 }; run(1.5); now('темнота');
    g.now = null; lose(80); g.next = g.t + 5; run(1.5); now('обвал'); while (g.at < 4) run(0.1); now('показ'); while (g.at < 6.5) run(0.1); now('сорвался'); run(3); now('механизм'); fling('зубья');
    const free = a => { const [x, y, z] = D.grip(g), [cx, cy] = D.mid(g); return Math.abs(z) > 30 || Math.cos(Math.atan2(y - cy, x - cx) - a) < 0.93; }, way = gear => { for (let a = 0; a < 6.28; a += 0.05) if (free(a) && [0, 0.05, 0.1].every(t => !!D.under(g, a, t, 8, D.RING) === gear)) return a; }, worn = () => g.gears.reduce((n, q) => n + q.hp, 0), hits = [];
    for (const q of g.gears) q.hp = Math.min(q.hp, 2); let was2 = worn(); shoot(way(true)); hits.push(was2 - worn()); now('трещина');
    for (const q of g.gears) q.hp = Math.min(q.hp, 1); was2 = g.loose.length; shoot(way(true)); run(0.4); hits.push(g.loose.length > was2); now('вылетела');
    g.core = 3; for (const q of g.gears) if (q.k < 2 && q.i % 2) q.hp = 0; run(0.1); shoot(way(false)); run(1.5); hits.push(g.core, g.gears.some(q => q.hp > 0 && q.move)); now('рана');
    g.core = 1; g.got = true; for (const q of g.gears) q.hp = 0; run(1); shoot(1); run(3); now('финал'); out.push(hits, hurled); run(12);
    AK.R.discoReady = was; return [out, was, overTitle.textContent, againText.textContent, overScore.textContent];
  })()`), [[['тишина', 'hush', 0], ['танец', 'dance', 0], ['дыры', 'dance', 0], ['бросок', 'dance', 0], ['завод', 'dance', 0], ['темнота', 'dance', 0], ['обвал', 'fall', 0], ['показ', 'fall', 0], ['сорвался', 'fall', 0], ['механизм', 'ring', 0], ['зубья', 'ring', 0], ['трещина', 'ring', 0], ['вылетела', 'ring', 0], ['рана', 'ring', 0], ['финал', 'ring', 0], [1, true, 2, true], [true, true]], true, 'THE LINER IS AFLOAT', 'TRY AGAIN', '★★★'], 'картинки: ' + art);
  await sleep(800);
  await click('overMenu');
  assert.match(await evaluate("document.getElementById('bestStars').textContent"), /^★ [1-9]\d?\/69$/);
  assert.equal(await evaluate("localStorage.getItem('brick-tide.wave')"), '0');
  // ---- Ссылка ?floor=3: список открыт, «Продолжить» ведёт на третий этаж, а сохранённый этаж не тронут ----
  await tab.send('Page.navigate', { url: base + '/index.html?floor=3' }); await sleep(200); await ready('/index.html');
  assert.deepEqual(await evaluate("[puzzlePicker.open, puzzleList.querySelector('.more').textContent, localStorage.getItem('brick-tide.tower')]"), [true, 'CONTINUEFloor 3', 'null']);
  await evaluate("puzzleList.querySelector('.more').click()"); await sleep(300);
  assert.deepEqual(await evaluate('[AK.G.tower.n, AK.G.boss.kind]'), [2, 'gorgon']);
  // ---- И ?wave=3 — кавалерия с третьего выхода ----
  await tab.send('Page.navigate', { url: base + '/index.html?wave=3' }); await sleep(200); await ready('/index.html');
  assert.deepEqual(await evaluate("[puzzlePicker.open, puzzleList.querySelector('.more').textContent, localStorage.getItem('brick-tide.wave')]"), [true, 'CONTINUEWave 3', '0']);
  await evaluate("puzzleList.querySelector('.more').click()"); await sleep(300);
  assert.equal(await evaluate('AK.G.cav.n'), 1);
  // ---- ?puzzle=geode — список открыт на жеоде ----
  await tab.send('Page.navigate', { url: base + '/index.html?puzzle=geode' }); await sleep(200); await ready('/index.html');
  assert.deepEqual(await evaluate('[puzzlePicker.open, document.activeElement.dataset.i]'), [true, '21']);
  await evaluate('document.activeElement.click()'); await sleep(300);
  assert.equal(await evaluate('!!AK.G.geode'), true);
  // Все восемь сюрпризов рисуются без ошибок видеокарты, с картинками и без них
  await evaluate('AK.R.geodeArt()');
  for (let i = 0; i < 100 && !await evaluate('AK.R.geodeReady'); i++) await sleep(100);
  for (const art of [true, false]) assert.deepEqual(await evaluate(`(() => {
    const { G, Draw, Geode: Z, GeodeTricks: X } = AK, gl = document.getElementById('gl').getContext('webgl2'), out = [], was = AK.R.geodeReady;
    AK.R.geodeReady = ${art}; while (gl.getError()) {}
    for (const kind of Object.keys(X.KIND)) {
      AK.playPuzzle(21); const g = G.geode;
      const run = secs => { for (let i = 0; i < secs * 60; i++) { G.lives = 3; for (const b of G.balls) if (!b.grip) Object.assign(b, { stuck: false, x: 40, y: 800, vx: 0, vy: -1 }); if (G.state === 'serve') G.state = 'play'; G.update(1 / 60); if (i % 24 === 0) Draw.frame(i / 60); } };
      const kill = i => { while (g.cells[i].alive) G.destroyBrick(g.cells[i], 0, 0, 300); };
      for (const c of Z.CELLS.filter(q => q.lobe === 4 && q.layer < 2).slice(0, 3)) kill(c.i);
      if (kind === 'ice') for (const c of Z.CELLS.filter(q => q.layer === 2).slice(0, 8)) kill(c.i);
      run(0.5); const began = X.play(G, kind); run(6);
      out.push([kind, began, gl.getError()]);
    }
    AK.R.geodeReady = was; return out;
  })()`), ['eel', 'raft', 'ink', 'fry', 'spring', 'ore', 'fall', 'ice'].map(k => [k, true, 0]), 'картинки: ' + art);
  // ---- Проиграл — «Продолжить» с той же глыбой: и сразу, и из списка головоломок ----
  await evaluate(`(() => { const { G } = AK; AK.playPuzzle(21); G.state = 'play'; for (const c of AK.Geode.CELLS.filter(q => q.lobe === 4).slice(0, 4)) while (G.geode.cells[c.i].alive) G.destroyBrick(G.geode.cells[c.i], 0, 0, 300);
    G.lives = 1; for (const b of G.balls) Object.assign(b, { stuck: false, x: 600, y: 990, vx: 0, vy: 500 });
    for (let i = 0; i < 1200 && overlay.classList.contains('hidden'); i++) { G.input.x = 100; G.update(1 / 60); } })()`);
  await sleep(900);
  const [txt, open, whole] = await evaluate("[againText.textContent, againLevel.textContent, JSON.parse(localStorage.getItem('brick-tide.geode-left')).hp]");
  assert.equal(txt, 'CONTINUE'); assert.match(open, /^Opened [1-9]\d? %$/); assert.match(whole, /0/);
  await click('again'); await sleep(300);
  const same = "AK.G.geode.cells.map(k => (k.alive ? k.hp : 0)).join('')";
  assert.equal(await evaluate(same), whole); assert.equal(await evaluate('AK.G.lives'), 3);
  await tab.send('Page.navigate', { url: base + '/index.html?puzzle=geode&trick=ore' }); await sleep(200); await ready('/index.html');
  assert.equal(await evaluate("puzzleList.querySelector('.more').textContent"), 'CONTINUE' + open);
  await evaluate("puzzleList.querySelector('.more').click()"); await sleep(300);
  assert.deepEqual(await evaluate(`[${same}, AK.GeodeTricks.first]`), [whole, 'ore']);
  // ---- И с тем же шаром; ?puzzle=disco — список открыт на нём ----
  await evaluate(`(() => { const { G, Disco: D } = AK; D.from = null; AK.playPuzzle(22); const g = G.disco; g.stage = 'dance'; for (let i = 0; i < 60; i++) if (i !== g.gold) { g.hp[i] = 0; g.left--; } g.next = 1e9; G.state = 'play';
    G.lives = 1; for (const b of G.balls) Object.assign(b, { stuck: false, x: 600, y: 990, vx: 0, vy: 500 });
    for (let i = 0; i < 1200 && overlay.classList.contains('hidden'); i++) { G.input.x = 100; G.update(1 / 60); } })()`);
  await sleep(900);
  const [again, globe] = await evaluate("[againText.textContent, JSON.parse(localStorage.getItem('brick-tide.disco-left')).hp]");
  assert.equal(again, 'CONTINUE'); assert.match(globe, /0/);
  await click('again'); await sleep(300);
  assert.equal(await evaluate("[...AK.G.disco.hp].join('')"), globe);
  await tab.send('Page.navigate', { url: base + '/index.html?puzzle=disco' }); await sleep(200); await ready('/index.html');
  assert.deepEqual(await evaluate('[puzzlePicker.open, document.activeElement.dataset.i]'), [true, '22']);
  await evaluate(`puzzleList.querySelector('[data-i="22"] + .more').click()`); await sleep(300);
  assert.equal(await evaluate("AK.G.disco && [...AK.G.disco.hp].join('')"), globe);
  // ---- Звёзды за глыбу и шар: победа их не стирает, проигрыш после победы — тоже, и после перезагрузки они на месте ----
  const again2 = async () => { await tab.send('Page.navigate', { url: base + '/index.html' }); await sleep(200); await ready('/index.html'); };
  const total = () => evaluate('Number(bestStars.textContent.match(/\\d+/)[0])');
  await evaluate("for (const k of ['geode', 'disco', 'geode-left', 'disco-left']) localStorage.removeItem('brick-tide.' + k)"); await again2();
  const before = await total();
  await evaluate(`(() => { const { G } = AK; for (const [i, id] of [[21, 'geode'], [22, 'disco']]) {
    AK.playPuzzle(i); if (i === 21) AK.UI.geode(G); else AK.UI.disco(G); // было и начатое
    G.focus.result = { id, stars: 2, strokes: 40 }; AK.UI.gameOver(1000, 1); } })()`);
  assert.equal(await total(), before + 4); await again2(); assert.equal(await total(), before + 4, 'победа и перезагрузка');
  await evaluate(`(() => { const { G } = AK; AK.playPuzzle(21); for (const c of AK.Geode.CELLS.filter(q => q.lobe === 4).slice(0, 4)) while (G.geode.cells[c.i].alive) G.destroyBrick(G.geode.cells[c.i], 0, 0, 300); AK.UI.geode(G); G.end = { why: '' }; AK.UI.gameOver(10, 1); })()`);
  await again2();
  assert.deepEqual([await total(), await evaluate("!!localStorage.getItem('brick-tide.geode-left') && !!AK.Geode.valid(JSON.parse(localStorage.getItem('brick-tide.geode-left')))")], [before + 4, true], 'проигрыш после победы');
  // Глыба, начатая до этого исправления, лежит под старым именем — переезжает на новое место и никуда не девается
  await evaluate("localStorage.setItem('brick-tide.geode', localStorage.getItem('brick-tide.geode-left')); localStorage.removeItem('brick-tide.geode-left')"); await again2();
  await click('goPuzzle');
  assert.match(await evaluate("puzzleList.querySelector('[data-i=\"21\"] + .more').textContent"), /^CONTINUEOpened/);
  assert.deepEqual(await evaluate("['geode', 'geode-left'].map(k => JSON.parse(localStorage.getItem('brick-tide.' + k))?.hp?.length > 0)"), [false, true]);
  assert.equal(tab.events.length, 0, JSON.stringify(tab.events));
  console.log('Puzzle browser test passed:', titles.join(', '));
}).catch(e => { console.error(e); process.exitCode = 1; });
