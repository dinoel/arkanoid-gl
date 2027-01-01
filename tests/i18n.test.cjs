'use strict';
// Тексты: всё, что видит игрок, проходит через AK.T, и у каждой строки есть перевод на каждый язык.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { game } = require('./headless.cjs');
const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/ .*$/gm, '$1');

// Строки, которые показывают игроку: в AK.T(…) — все литералы, в уровнях — подписи, на странице — текст и атрибуты
function shown() {
  const all = new Set();
  const { AK } = { AK: game(1) };
  for (const lv of AK.Levels) for (const s of [lv.title, lv.name, lv.hint, lv.focus.win, ...Object.values(lv.say || {}).flat()]) all.add(s);
  for (const [name] of AK.Deals.SKY) all.add(name); // раздачи (deals.js) меняют и подписи
  for (const m of read('js/deals.js').matchAll(/\b(?:title|hint): '([^']+)'/g)) all.add(m[1]);
  for (const s of AK.LevelGen.gens.map(gen => AK.LevelGen.generate(5, 7, null, gen).title)) all.add(s);
  for (const kind of Object.keys(AK.Boss.KINDS)) { AK.Boss.only = kind; const { name, boss } = AK.LevelGen.generate(4, 7, null); all.add(name); if (boss.hint) all.add(boss.hint); }
  for (const s of AK.Seas.LIST) all.add(s.name);
  for (const make of Object.values(AK.Seas.HAND)) { const h = make({ q: 1, ball: 8, big: false, B: AK.LevelGen.bounds }); all.add(h.title); if (h.hint) all.add(h.hint); }
  all.add('Two Walls');
  for (const o of Object.values(AK.Shoal.ROLES)) all.add(o.name).add(o.own).add(o.strong);
  for (const o of [...Object.values(AK.Voyage.GIFTS), AK.Voyage.HEART]) all.add(o.name).add(o.own);
  for (const s of Object.values(AK.Voyage.PRICES)) all.add(s);
  for (const o of Object.values(AK.Fleet.KINDS)) all.add(o.name).add(o.hint); // корабли
  for (const o of AK.Badges.LIST) { all.add(o.name).add(o.how); if (o.tease) all.add(o.tease); }
  for (const s of [...AK.Badges.GROUPS, ...AK.Looks.NAMES]) all.add(s);
  for (const m of read('js/chart.js').matchAll(/\['[a-z]+', '([^']+)'\]/g)) all.add(m[1]); // подписи «что впереди»
  for (const f of fs.readdirSync(path.join(ROOT, 'js'))) {
    if (f === 'i18n.js') continue;
    const code = strip(read('js/' + f));
    // аргумент целиком, со скобками внутри
    for (const m of code.matchAll(/\b(?:T|T_|say)\(/g)) {
      let i = m.index + m[0].length, depth = 1;
      const from = i;
      for (; depth && i < code.length; i++) depth += code[i] === '(' ? 1 : code[i] === ')' ? -1 : 0;
      for (const q of code.slice(from, i).matchAll(/'([^']*[A-Za-z][^']*)'/g)) all.add(q[1]);
    }
  }
  for (const act of AK.Cavalry.ACTS) all.add(act.title).add(act.sub); // выходы «Морской кавалерии»
  // секреты этажей башни: короткая подсказка и подробная
  for (const m of read('js/tower.js').matchAll(/^ {6}(?:tip|help):.*$/gm)) for (const q of m[0].matchAll(/'([^']+)'/g)) all.add(q[1]);
  const html = read('index.html').replace(/<(style|script|svg)[\s\S]*?<\/\1>/g, '').replace(/^[\s\S]*<body>/, '');
  for (const m of html.matchAll(/>([^<]+)</g)) all.add(m[1].trim());
  for (const m of html.matchAll(/(?:aria-label|title|alt)="([^"]+)"/g)) all.add(m[1]);
  const panel = strip(read('js/settings.js'));
  for (const m of panel.matchAll(/label: '([^']+)'|choice\('([^']+)'|<h3>([^<]+)<|<span>([^<$]+)<|aria-label="([^"]+)"/g)) all.add(m.slice(1).find(Boolean));
  // служебное: не слова
  const skip = new Set(['', 'pill', 'puzzle', 'mine', 'over', 'classic', 'play', 'serve', 'switch', 'ship', 'boss', 'P', 'Brick Tide', '0', '1', '×', '🎬', 'cls', 'keys', 'hearts']);
  return [...all].filter(s => /[A-Za-z]/.test(s) && !skip.has(s));
}

test('у каждой строки есть перевод, а в словарях нет лишнего', () => {
  const AK = game(1), list = shown();
  assert.ok(list.length > 110, 'строки нашлись: ' + list.length);
  const words = ['SHIP', 'KEYS', 'SWITCH', 'HEARTS', 'BELLS', 'STARS', 'LAMPS', 'FLOOR', 'WAVE', 'GEODE', 'DISCO', 'WIDE', 'SLOW', 'LASER', 'FIRE', 'STICKY', 'auto', 'high', 'medium', 'low']; // собираются на ходу
  for (const [lang, dict] of Object.entries(AK.I18n.LANGS)) {
    assert.deepEqual([...list, ...words].filter(s => !(s in dict)), [], lang + ': нет перевода');
    assert.deepEqual(Object.keys(dict).filter(s => !list.includes(s) && !words.includes(s)), [], lang + ': больше не нужны');
    for (const [s, t] of Object.entries(dict)) {
      const holes = x => (x.match(/\{\d\}/g) || []).sort().join();
      assert.equal(holes(t), holes(s), `${lang}: подстановки в «${s}»`);
    }
  }
});

test('русских строк в коде нет: они только в словаре', () => {
  for (const f of ['index.html', ...fs.readdirSync(path.join(ROOT, 'js')).map(x => 'js/' + x)]) {
    if (f === 'js/i18n.js') continue;
    const code = strip(read(f)).replace(/<!--[\s\S]*?-->/g, '').replace(/data-live[^>]*>Русский/g, '');
    const bad = code.split('\n').filter(l => /[А-Яа-яЁё]/.test(l.replace(/\/\/.*$/, '').replace(/\/\*.*/, '')) && /['"`>][^'"`<]*[А-Яа-яЁё]/.test(l));
    assert.deepEqual(bad, [], f);
  }
});

test('язык: незнакомый — английский, подстановки и числа', () => {
  const { I18n, T } = game(1);
  assert.equal(T('LEVEL {0}', 3), 'LEVEL 3');
  I18n.use('ru');
  assert.equal(T('LEVEL {0}', 3), 'УРОВЕНЬ 3');
  assert.equal(T('no such text'), 'no such text');
  I18n.use('xx');
  assert.equal(I18n.lang, 'en');
});
